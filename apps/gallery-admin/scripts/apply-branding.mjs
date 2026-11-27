import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const branding = JSON.parse(await readFile(path.join(root, 'branding.json'), 'utf8'));
const tauriPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const tauri = JSON.parse(await readFile(tauriPath, 'utf8'));

tauri.productName = branding.productName;
tauri.app.windows.forEach((window) => { window.title = branding.windowTitle; });
tauri.bundle.shortDescription = branding.shortDescription;
tauri.bundle.longDescription = branding.longDescription;
await writeFile(tauriPath, `${JSON.stringify(tauri, null, 2)}\n`);

const stringsPath = path.join(root, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
const escapedName = branding.productName.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
await writeFile(stringsPath, `<resources>\n    <string name="app_name">"${escapedName}"</string>\n    <string name="main_activity_title">"${escapedName}"</string>\n</resources>\n`);

if (process.argv.includes('--icons')) {
  const result = spawnSync('npx', ['tauri', 'icon', branding.iconSource], { cwd: root, stdio: 'inherit', shell: true });
  if (result.status !== 0) process.exit(result.status || 1);
}

console.log(`Branding applied: ${branding.productName}`);
