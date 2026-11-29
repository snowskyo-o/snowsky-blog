function encodeBase64Unicode(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function decodeBase64Unicode(value) {
  const binary = atob(value.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}

function githubHeaders(env, accept = 'application/vnd.github+json') {
  return {
    Accept: accept,
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'snowsky-gallery-api'
  };
}

function releaseRepository(env) {
  return env.GITHUB_RELEASE_REPO || env.GITHUB_REPO;
}

function releaseVersion(tag) {
  const match = String(tag || '').match(/(?:^|-)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/);
  return match?.[1] || '';
}

function versionParts(version) {
  return String(version || '').replace(/^v/, '').split(/[.-]/).slice(0, 3).map((part) => Number(part) || 0);
}

export function isNewerVersion(candidate, current) {
  const next = versionParts(candidate);
  const installed = versionParts(current);
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  return false;
}

export async function latestGalleryRelease(env) {
  const endpoint = `https://api.github.com/repos/${env.GITHUB_OWNER}/${releaseRepository(env)}/releases?per_page=30`;
  const response = await fetch(endpoint, { headers: githubHeaders(env) });
  if (!response.ok) throw new Error(`读取应用版本失败（GitHub ${response.status}）`);
  const releases = await response.json();
  const release = releases.find((item) => /^gallery-v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(item.tag_name));
  if (!release) throw new Error('没有找到 gallery-vx.y.z 格式的应用 Release');
  const version = releaseVersion(release.tag_name);
  return { ...release, version };
}

export function selectReleaseAsset(release, platform, arch) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  if (platform === 'windows' && arch === 'x86_64') {
    const installer = assets.find((asset) => /(?:x64|x86_64).*setup\.exe$/i.test(asset.name));
    const signature = installer && assets.find((asset) => asset.name === `${installer.name}.sig`);
    return installer && signature ? { installer, signature } : null;
  }
  if (platform === 'android' && arch === 'aarch64') {
    const installer =
      assets.find((asset) => /^AnileVlog\.apk$/i.test(asset.name)) ||
      assets.find((asset) => /android.*arm64.*\.apk$/i.test(asset.name));
    return installer ? { installer } : null;
  }
  return null;
}

export async function readReleaseSignature(env, asset) {
  const response = await fetch(asset.url, { headers: githubHeaders(env, 'application/octet-stream') });
  if (!response.ok) throw new Error(`读取更新签名失败（GitHub ${response.status}）`);
  return (await response.text()).trim();
}

export async function releaseAssetResponse(env, assetId) {
  const release = await latestGalleryRelease(env);
  const asset = (release.assets || []).find((item) => String(item.id) === String(assetId));
  if (!asset || !/\.(?:apk|exe)$/i.test(asset.name)) return null;
  const response = await fetch(asset.url, {
    headers: githubHeaders(env, 'application/octet-stream'),
    redirect: 'manual'
  });
  const location = response.headers.get('Location');
  if (location) return Response.redirect(location, 302);
  if (!response.ok) throw new Error(`下载安装包失败（GitHub ${response.status}）`);
  const headers = new Headers({
    'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${asset.name.replace(/["\\]/g, '_')}"`
  });
  const contentLength = response.headers.get('Content-Length');
  if (contentLength) headers.set('Content-Length', contentLength);
  return new Response(response.body, {
    status: 200,
    headers
  });
}

async function readGalleryManifest(env) {
  const path = env.GALLERY_DATA_PATH || 'source/gallery/gallery-data.json';
  const endpoint = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${path}`;
  const query = `${endpoint}?ref=${encodeURIComponent(env.GITHUB_BRANCH || 'main')}`;
  const currentResponse = await fetch(query, { headers: githubHeaders(env) });
  if (!currentResponse.ok) throw new Error(`读取图片集失败（GitHub ${currentResponse.status}）`);
  const current = await currentResponse.json();
  const manifest = JSON.parse(decodeBase64Unicode(current.content));
  if (manifest.version !== 1 || !Array.isArray(manifest.batches)) throw new Error('图片集数据格式无效');
  return { endpoint, sha: current.sha, manifest };
}

async function writeGalleryManifest(env, endpoint, manifest, sha, message) {
  const updateResponse = await fetch(endpoint, {
    method: 'PUT',
    headers: { ...githubHeaders(env), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      content: encodeBase64Unicode(`${JSON.stringify(manifest, null, 2)}\n`),
      sha,
      branch: env.GITHUB_BRANCH || 'main'
    })
  });
  if (!updateResponse.ok) {
    const detail = await updateResponse.json().catch(() => ({}));
    throw new Error(detail.message || `更新图片集失败（GitHub ${updateResponse.status}）`);
  }
  const updated = await updateResponse.json();
  return { commit: updated.commit?.sha, url: updated.commit?.html_url };
}

function sortBatchesDesc(batches) {
  batches.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export async function listGalleryBatches(env) {
  const { manifest } = await readGalleryManifest(env);
  const batches = [...manifest.batches];
  sortBatchesDesc(batches);
  return batches;
}

export async function appendGalleryBatch(env, batch) {
  const { endpoint, sha, manifest } = await readGalleryManifest(env);
  if (manifest.batches.some((item) => item.id === batch.id)) throw new Error('该批次已存在，请勿重复提交');
  manifest.batches.unshift(batch);
  sortBatchesDesc(manifest.batches);
  return writeGalleryManifest(env, endpoint, manifest, sha, `content: 添加图片批次 ${batch.id}`);
}

export async function updateGalleryBatch(env, id, patch) {
  const { endpoint, sha, manifest } = await readGalleryManifest(env);
  const index = manifest.batches.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const current = manifest.batches[index];
  const nextImages = patch.images !== undefined ? patch.images : current.images;
  if (!nextImages.length) {
    manifest.batches.splice(index, 1);
    const deployment = await writeGalleryManifest(env, endpoint, manifest, sha, `content: 删除图片批次 ${id}`);
    return { deleted: true, batch: null, deployment };
  }
  const nextBatch = {
    ...current,
    ...(patch.createdAt !== undefined ? { createdAt: patch.createdAt } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
    images: nextImages
  };
  manifest.batches[index] = nextBatch;
  sortBatchesDesc(manifest.batches);
  const deployment = await writeGalleryManifest(env, endpoint, manifest, sha, `content: 更新图片批次 ${id}`);
  return { deleted: false, batch: nextBatch, deployment };
}

export async function deleteGalleryBatch(env, id) {
  const { endpoint, sha, manifest } = await readGalleryManifest(env);
  const index = manifest.batches.findIndex((item) => item.id === id);
  if (index === -1) return null;
  manifest.batches.splice(index, 1);
  const deployment = await writeGalleryManifest(env, endpoint, manifest, sha, `content: 删除图片批次 ${id}`);
  return { deletedId: id, deployment };
}
