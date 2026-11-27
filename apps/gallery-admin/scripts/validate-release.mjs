import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (relativePath) => JSON.parse(await readFile(path.join(root, relativePath), 'utf8'));
const errors = [];

const pkg = await readJson('package.json');
const lock = await readJson('package-lock.json');
const tauri = await readJson('src-tauri/tauri.conf.json');
const branding = await readJson('branding.json');
const cargo = await readFile(path.join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
const strings = await readFile(path.join(root, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
const cargoVersion = cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const versions = [pkg.version, lock.version, lock.packages?.['']?.version, tauri.version, cargoVersion];

if (new Set(versions).size !== 1 || versions.some((value) => !value)) {
  errors.push(`版本号不一致：package/lock/tauri/cargo = ${versions.join(' / ')}`);
}
if (tauri.productName !== branding.productName || tauri.app?.windows?.[0]?.title !== branding.windowTitle) {
  errors.push('品牌配置尚未应用，请运行 npm run branding:apply');
}
if (!strings.includes(branding.productName)) errors.push('Android 应用名称尚未同步，请运行 npm run branding:apply');
if (!tauri.plugins?.updater?.pubkey || !tauri.plugins?.updater?.endpoints?.length) {
  errors.push('Windows 在线更新公钥或端点尚未配置');
}

for (const relativePath of ['icon.svg', 'src-tauri/icons/icon.ico', 'src-tauri/icons/icon.png']) {
  try { await access(path.join(root, relativePath)); } catch { errors.push(`缺少图标文件：${relativePath}`); }
}

const tag = process.argv[2];
if (tag && tag !== `gallery-v${pkg.version}`) {
  errors.push(`标签 ${tag} 与应用版本 ${pkg.version} 不匹配，应使用 gallery-v${pkg.version}`);
}

if (errors.length) {
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}
console.log(`发布配置校验通过：gallery-v${pkg.version}`);
