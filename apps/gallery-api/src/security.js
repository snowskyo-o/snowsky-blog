const encoder = new TextEncoder();

export function base64Url(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function qiniuBase64Url(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  // Qiniu's upload-token format keeps standard Base64 padding characters.
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_');
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export async function hmac(algorithm, secret, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}

export async function createSession(secret, ttlSeconds = 7 * 24 * 60 * 60) {
  const payload = base64Url(encoder.encode(JSON.stringify({
    sub: 'gallery-admin',
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  })));
  const signature = base64Url(await hmac('SHA-256', secret, payload));
  return `${payload}.${signature}`;
}

export async function verifySession(token, secret) {
  if (!token || !secret) return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return false;
  const expected = base64Url(await hmac('SHA-256', secret, payload));
  if (signature.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < signature.length; index += 1) {
    mismatch |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  if (mismatch !== 0) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(decodeBase64Url(payload)));
    return data.sub === 'gallery-admin' && Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export async function verifyPassword(password, storedHash) {
  const [scheme, iterationsText, salt, expected] = String(storedHash || '').split('$');
  const iterations = Number(iterationsText);
  if (scheme !== 'pbkdf2' || !Number.isInteger(iterations) || iterations !== 100000 || !salt || !expected) {
    return false;
  }
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const derived = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt: encoder.encode(salt),
    iterations
  }, material, 256));
  const actual = base64Url(derived);
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) {
    mismatch |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function createQiniuToken(accessKey, secretKey, policy) {
  const encodedPolicy = qiniuBase64Url(encoder.encode(JSON.stringify(policy)));
  const signature = qiniuBase64Url(await hmac('SHA-1', secretKey, encodedPolicy));
  return `${accessKey}:${signature}:${encodedPolicy}`;
}
