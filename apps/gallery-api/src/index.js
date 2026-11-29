import { appendGalleryBatch, deleteGalleryBatch, isNewerVersion, latestGalleryRelease, listGalleryBatches, readReleaseSignature, releaseAssetResponse, selectReleaseAsset, updateGalleryBatch } from './github.js';
import { createQiniuToken, createSession, verifyPassword, verifySession } from './security.js';

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const BODY_LIMITS = { login: 4 * 1024, uploadToken: 8 * 1024, batch: 256 * 1024 };
const PROTECTED_ROUTES = new Set(['/auth/login', '/uploads/token', '/batches']);
const NO_STORE = 'no-store';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function allowedOrigins(env) {
  return String(env.ADMIN_APP_ORIGIN || '').split(',').map((item) => item.trim()).filter(Boolean);
}

function isAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  return Boolean(origin && allowedOrigins(env).includes(origin));
}

function corsHeaders(request, env) {
  const headers = {
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Max-Age': '3600',
    Vary: 'Origin'
  };
  const origin = request.headers.get('Origin');
  if (origin && allowedOrigins(env).includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function securityHeaders(cacheControl = NO_STORE) {
  return {
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Strict-Transport-Security': 'max-age=31536000',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  };
}

function responseHeaders(request, env, cacheControl = NO_STORE, initial = {}) {
  return { ...initial, ...corsHeaders(request, env), ...securityHeaders(cacheControl) };
}

function json(request, env, body, status = 200, cacheControl = NO_STORE) {
  return new Response(JSON.stringify(body), {
    status,
    headers: responseHeaders(request, env, cacheControl, { 'Content-Type': 'application/json; charset=utf-8' })
  });
}

function empty(request, env, status = 204, cacheControl = NO_STORE) {
  return new Response(null, { status, headers: responseHeaders(request, env, cacheControl) });
}

function secureResponse(request, env, response, cacheControl = NO_STORE) {
  const headers = new Headers(response.headers);
  Object.entries(responseHeaders(request, env, cacheControl)).forEach(([name, value]) => headers.set(name, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function requireAllowedOrigin(request, env, pathname) {
  const isProtected = PROTECTED_ROUTES.has(pathname) || pathname.startsWith('/batches/');
  if (isProtected && !isAllowedOrigin(request, env)) {
    throw new HttpError(403, '请求来源不受信任');
  }
}

function safeFilename(filename) {
  const extension = String(filename).toLowerCase().match(/\.(jpe?g|png|webp|gif|avif)$/)?.[0] || '';
  return `${crypto.randomUUID()}${extension === '.jpeg' ? '.jpg' : extension}`;
}

function validBatchId(value) {
  return /^\d{8}-\d{6}(?:-[a-z0-9]+)?$/i.test(String(value || ''));
}

function sessionToken(request) {
  return request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || '';
}

async function authenticated(request, env) {
  return verifySession(sessionToken(request), env.SESSION_SECRET);
}

async function readJson(request, maxBytes) {
  if (!request.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
    throw new HttpError(415, '请求必须使用 JSON');
  }
  const declaredLength = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new HttpError(413, '请求内容过大');
  const body = await request.arrayBuffer();
  if (body.byteLength > maxBytes) throw new HttpError(413, '请求内容过大');
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new HttpError(400, 'JSON 格式无效');
  }
}

async function enforceRateLimit(binding, key) {
  if (!binding?.limit) throw new Error('限流服务未配置');
  const result = await binding.limit({ key });
  if (!result?.success) throw new HttpError(429, '请求过于频繁，请稍后重试');
}

function loginRateKey(request) {
  return `login:${request.headers.get('CF-Connecting-IP') || 'unknown'}`;
}

async function handleLogin(request, env) {
  await enforceRateLimit(env.LOGIN_RATE_LIMITER, loginRateKey(request));
  const { password = '' } = await readJson(request, BODY_LIMITS.login);
  if (typeof password !== 'string' || password.length > 256 || !await verifyPassword(password, env.ADMIN_PASSWORD_HASH)) {
    return json(request, env, { error: '密码不正确' }, 401);
  }
  return json(request, env, { token: await createSession(env.SESSION_SECRET), expiresIn: 604800 });
}

async function handleUploadToken(request, env) {
  await enforceRateLimit(env.UPLOAD_RATE_LIMITER, 'gallery-admin');
  const input = await readJson(request, BODY_LIMITS.uploadToken);
  if (!validBatchId(input.batchId)) return json(request, env, { error: '批次编号格式无效' }, 400);
  if (!ALLOWED_TYPES.has(input.mime)) return json(request, env, { error: '不支持这种图片格式' }, 400);
  if (!Number.isFinite(input.size) || input.size <= 0 || input.size > MAX_FILE_SIZE) {
    return json(request, env, { error: '单张图片必须小于 25MB' }, 400);
  }
  const year = input.batchId.slice(0, 4);
  const month = input.batchId.slice(4, 6);
  const key = `gallery/${year}/${month}/${input.batchId}/${safeFilename(input.filename)}`;
  const deadline = Math.floor(Date.now() / 1000) + 10 * 60;
  const token = await createQiniuToken(env.QINIU_ACCESS_KEY, env.QINIU_SECRET_KEY, {
    scope: `${env.QINIU_BUCKET}:${key}`,
    deadline,
    insertOnly: 1,
    fsizeLimit: MAX_FILE_SIZE,
    mimeLimit: 'image/jpeg;image/png;image/webp;image/gif;image/avif',
    returnBody: '{"key":"$(key)","hash":"$(etag)"}'
  });
  return json(request, env, {
    token,
    key,
    uploadUrl: env.QINIU_UPLOAD_URL || 'https://upload.qiniup.com',
    publicUrl: `${String(env.QINIU_DOMAIN).replace(/\/$/, '')}/${key}`,
    expiresAt: deadline
  });
}

async function handleCreateBatch(request, env) {
  await enforceRateLimit(env.BATCH_RATE_LIMITER, 'gallery-admin');
  const input = await readJson(request, BODY_LIMITS.batch);
  if (!validBatchId(input.id) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(input.createdAt || '')) {
    return json(request, env, { error: '批次时间格式无效' }, 400);
  }
  const images = Array.isArray(input.images) ? input.images : [];
  if (!images.length || images.length > 100) return json(request, env, { error: '每批需要 1–100 张图片' }, 400);
  const domain = String(env.QINIU_DOMAIN || '').replace(/\/$/, '');
  if (!images.every((image) => typeof image.src === 'string' && image.src.startsWith(`${domain}/gallery/`) && typeof image.alt === 'string')) {
    return json(request, env, { error: '图片地址不属于配置的七牛空间' }, 400);
  }
  const batch = {
    id: input.id,
    createdAt: input.createdAt,
    description: String(input.description || '').trim().slice(0, 2000),
    tags: [...new Set((Array.isArray(input.tags) ? input.tags : []).map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 20),
    images: images.map((image) => ({ src: image.src, alt: String(image.alt).trim().slice(0, 200) || '图片' }))
  };
  const result = await appendGalleryBatch(env, batch);
  return json(request, env, { batch, deployment: result }, 201);
}

async function handleListBatches(request, env) {
  const batches = await listGalleryBatches(env);
  return json(request, env, { batches }, 200);
}

async function handleUpdateBatch(request, env, id) {
  if (!validBatchId(id)) return json(request, env, { error: '批次编号格式无效' }, 400);
  await enforceRateLimit(env.BATCH_RATE_LIMITER, 'gallery-admin');
  const input = await readJson(request, BODY_LIMITS.batch);
  const patch = {};
  if (input.createdAt !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(input.createdAt || '')) {
      return json(request, env, { error: '批次时间格式无效' }, 400);
    }
    patch.createdAt = input.createdAt;
  }
  if (input.description !== undefined) {
    patch.description = String(input.description || '').trim().slice(0, 2000);
  }
  if (input.tags !== undefined) {
    patch.tags = [...new Set((Array.isArray(input.tags) ? input.tags : []).map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 20);
  }
  if (input.images !== undefined) {
    const images = Array.isArray(input.images) ? input.images : [];
    if (images.length > 100) return json(request, env, { error: '每批最多 100 张图片' }, 400);
    const domain = String(env.QINIU_DOMAIN || '').replace(/\/$/, '');
    if (!images.every((image) => typeof image.src === 'string' && image.src.startsWith(`${domain}/gallery/`) && typeof image.alt === 'string')) {
      return json(request, env, { error: '图片地址不属于配置的七牛空间' }, 400);
    }
    patch.images = images.map((image) => ({ src: image.src, alt: String(image.alt).trim().slice(0, 200) || '图片' }));
  }
  const result = await updateGalleryBatch(env, id, patch);
  if (!result) return json(request, env, { error: '未找到对应图片批次' }, 404);
  return json(request, env, result, 200);
}

async function handleDeleteBatch(request, env, id) {
  if (!validBatchId(id)) return json(request, env, { error: '批次编号格式无效' }, 400);
  await enforceRateLimit(env.BATCH_RATE_LIMITER, 'gallery-admin');
  const result = await deleteGalleryBatch(env, id);
  if (!result) return json(request, env, { error: '未找到对应图片批次' }, 404);
  return json(request, env, result, 200);
}

async function handleLatestUpdate(request, env, platform, arch, currentVersion) {
  const release = await latestGalleryRelease(env);
  if (!isNewerVersion(release.version, currentVersion)) return empty(request, env, 204, 'public, max-age=60');
  const selected = selectReleaseAsset(release, platform, arch);
  if (!selected) return json(request, env, { error: `暂未提供 ${platform}-${arch} 安装包` }, 404);
  const origin = new URL(request.url).origin;
  const body = {
    version: release.version,
    notes: release.body || '',
    pub_date: release.published_at || release.created_at,
    url: `${origin}/updates/assets/${selected.installer.id}`
  };
  if (selected.signature) body.signature = await readReleaseSignature(env, selected.signature);
  return json(request, env, body, 200, 'public, max-age=60');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === 'OPTIONS') {
        if (!isAllowedOrigin(request, env)) throw new HttpError(403, '请求来源不受信任');
        return empty(request, env);
      }
      requireAllowedOrigin(request, env, url.pathname);
      if (request.method === 'GET' && url.pathname === '/health') {
        return json(request, env, {
          ok: true,
          service: 'snowsky-gallery-api',
          time: new Date().toISOString(),
          githubTokenExpiresAt: env.GITHUB_TOKEN_EXPIRES_AT || null
        }, 200, 'no-cache');
      }
      const latestUpdate = url.pathname.match(/^\/updates\/latest\/(windows|android)\/(x86_64|aarch64)\/(\d+\.\d+\.\d+)$/);
      if (request.method === 'GET' && latestUpdate) return await handleLatestUpdate(request, env, latestUpdate[1], latestUpdate[2], latestUpdate[3]);
      const updateAsset = url.pathname.match(/^\/updates\/assets\/(\d+)$/);
      if (request.method === 'GET' && updateAsset) {
        const response = await releaseAssetResponse(env, updateAsset[1]);
        return response ? secureResponse(request, env, response) : json(request, env, { error: '安装包不存在' }, 404);
      }
      if (request.method === 'POST' && url.pathname === '/auth/login') return await handleLogin(request, env);
      if (!await authenticated(request, env)) return json(request, env, { error: '登录已失效，请重新登录' }, 401);
      if (request.method === 'POST' && url.pathname === '/uploads/token') return await handleUploadToken(request, env);
      if (request.method === 'GET' && url.pathname === '/batches') return await handleListBatches(request, env);
      if (request.method === 'POST' && url.pathname === '/batches') return await handleCreateBatch(request, env);
      const batchMatch = url.pathname.match(/^\/batches\/([^/]+)$/);
      if (batchMatch && request.method === 'PATCH') return await handleUpdateBatch(request, env, decodeURIComponent(batchMatch[1]));
      if (batchMatch && request.method === 'DELETE') return await handleDeleteBatch(request, env, decodeURIComponent(batchMatch[1]));
      return json(request, env, { error: '接口不存在' }, 404);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : '服务器处理失败';
      return json(request, env, { error: message }, status);
    }
  }
};
