import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version || '')) {
  console.error('用法：npm run version:set -- 0.2.0');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packagePath = path.join(root, 'package.json');
const packageLockPath = path.join(root, 'package-lock.json');
const tauriPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const cargoPath = path.join(root, 'src-tauri', 'Cargo.toml');

for (const filePath of [packagePath, packageLockPath]) {
  const value = JSON.parse(await readFile(filePath, 'utf8'));
  value.version = version;
  if (value.packages?.['']) value.packages[''].version = version;
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

const tauri = JSON.parse(await readFile(tauriPath, 'utf8'));
tauri.version = version;
await writeFile(tauriPath, `${JSON.stringify(tauri, null, 2)}\n`);

const cargo = await readFile(cargoPath, 'utf8');
await writeFile(cargoPath, cargo.replace(/^(version\s*=\s*")[^"]+("\s*)$/m, `$1${version}$2`));

console.log(`应用版本已统一更新为 ${version}`);
