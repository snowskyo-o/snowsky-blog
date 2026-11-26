'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');

const IMAGE_EXTENSIONS = new Set(['.avif', '.gif', '.jpeg', '.jpg', '.png', '.webp']);
const ROOT_DIR = path.resolve(__dirname, '..');

function pad(value) {
  return String(value).padStart(2, '0');
}

function localTimestamp(date) {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const absoluteOffset = Math.abs(offset);
  const timezone = `${sign}${pad(Math.floor(absoluteOffset / 60))}:${pad(absoluteOffset % 60)}`;

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${timezone}`;
}

function batchIdFor(date, existingIds) {
  const base = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  let candidate = base;
  let suffix = 1;

  while (existingIds.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function normalizeTags(tags) {
  const values = Array.isArray(tags) ? tags : String(tags || '').split(/[,，]/);
  return [...new Set(values.map((tag) => String(tag).trim()).filter(Boolean))];
}

function encodePath(relativePath) {
  return relativePath.split(path.sep).map((part) => encodeURIComponent(part)).join('/');
}

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function findImages(inputDir) {
  const entries = await fs.readdir(inputDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

async function readManifest(manifestPath) {
  try {
    const data = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    if (data.version !== 1 || !Array.isArray(data.batches)) {
      throw new Error('gallery-data.json 的版本或批次结构无效。');
    }
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, batches: [] };
    throw error;
  }
}

async function importBatch({ rootDir, inputDir, description, tags, createdAt = new Date() }) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedInput = path.resolve(inputDir);
  const sourceImagesDir = path.join(resolvedRoot, 'source', 'img', 'gallery');
  if (isWithin(sourceImagesDir, resolvedInput)) {
    throw new Error('请从图库素材目录之外选择待导入文件夹。');
  }

  const names = await findImages(resolvedInput);
  if (!names.length) {
    throw new Error('所选文件夹中没有受支持的图片（JPG、PNG、WebP、GIF 或 AVIF）。');
  }

  const manifestPath = path.join(resolvedRoot, 'source', 'gallery', 'gallery-data.json');
  const manifest = await readManifest(manifestPath);
  const existingIds = new Set(manifest.batches.map((batch) => batch.id));
  const id = batchIdFor(createdAt, existingIds);
  const year = String(createdAt.getFullYear());
  const month = pad(createdAt.getMonth() + 1);
  const destination = path.join(sourceImagesDir, year, month, id);
  const temporaryManifest = `${manifestPath}.${process.pid}.tmp`;
  const images = names.map((name) => ({
    src: encodePath(path.join('..', 'img', 'gallery', year, month, id, name)),
    alt: path.parse(name).name.replace(/[_-]+/g, ' ').trim() || '图片'
  }));
  const batch = {
    id,
    createdAt: localTimestamp(createdAt),
    description: String(description || '').trim(),
    tags: normalizeTags(tags),
    images
  };

  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.mkdir(destination);

  try {
    for (const name of names) {
      await fs.copyFile(
        path.join(resolvedInput, name),
        path.join(destination, name),
        constants.COPYFILE_EXCL
      );
    }

    manifest.batches.unshift(batch);
    await fs.writeFile(temporaryManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    await fs.rename(temporaryManifest, manifestPath);
    return batch;
  } catch (error) {
    await fs.rm(destination, { recursive: true, force: true });
    await fs.rm(temporaryManifest, { force: true });
    throw error;
  }
}

async function main() {
  const terminal = readline.createInterface({ input: stdin, output: stdout });

  try {
    const inputArgument = process.argv[2];
    const inputValue = inputArgument || await terminal.question('待导入图片所在文件夹路径：');
    if (!inputValue.trim()) throw new Error('必须提供图片文件夹路径。');

    const inputDir = path.resolve(process.cwd(), inputValue.trim().replace(/^"(.*)"$/, '$1'));
    const names = await findImages(inputDir);
    if (!names.length) {
      throw new Error('文件夹中没有受支持的图片（JPG、PNG、WebP、GIF 或 AVIF）。');
    }

    console.log(`找到 ${names.length} 张图片：`);
    names.forEach((name) => console.log(`  - ${name}`));

    const description = await terminal.question('本批图片的描述（可留空）：');
    const tags = await terminal.question('本批图片的标签（用逗号分隔，可留空）：');
    const confirmation = await terminal.question('确认复制到博客图片集？[y/N] ');
    if (!/^y(es)?$/i.test(confirmation.trim())) {
      console.log('已取消；没有导入图片。');
      return;
    }

    const batch = await importBatch({
      rootDir: ROOT_DIR,
      inputDir,
      description,
      tags,
      createdAt: new Date()
    });

    console.log(`已导入 ${batch.images.length} 张图片，批次时间：${batch.createdAt}`);
    console.log(`素材目录：source/img/gallery/${batch.createdAt.slice(0, 4)}/${batch.createdAt.slice(5, 7)}/${batch.id}`);
    console.log('运行 npm run build 预览；提交并部署后，图片集会更新。原文件夹中的图片不会被移动或删除。');
  } catch (error) {
    console.error(`图片导入失败：${error.message}`);
    process.exitCode = 1;
  } finally {
    terminal.close();
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  importBatch,
  localTimestamp,
  normalizeTags
};
