'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { importBatch } = require('../tools/import-gallery');

test('imports a batch with one timestamp, description, and shared tags', async (context) => {
  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'snowsky-gallery-'));
  context.after(() => fs.rm(temporaryRoot, { recursive: true, force: true }));

  const rootDir = path.join(temporaryRoot, 'blog');
  const inputDir = path.join(temporaryRoot, 'incoming');
  await fs.mkdir(path.join(rootDir, 'source', 'gallery'), { recursive: true });
  await fs.mkdir(inputDir);
  await fs.writeFile(path.join(inputDir, '第一张.jpg'), Buffer.from('image-one'));
  await fs.writeFile(path.join(inputDir, 'second.webp'), Buffer.from('image-two'));
  await fs.writeFile(path.join(inputDir, 'notes.txt'), 'not an image');

  const createdAt = new Date(2026, 10, 26, 10, 2, 0);
  const batch = await importBatch({
    rootDir,
    inputDir,
    description: '一起记录这个项目阶段',
    tags: ['项目', '过程记录', '项目'],
    createdAt
  });

  assert.equal(batch.images.length, 2);
  assert.equal(batch.description, '一起记录这个项目阶段');
  assert.deepEqual(batch.tags, ['项目', '过程记录']);
  assert.match(batch.createdAt, /^2026-11-26T10:02:00/);
  assert.ok(batch.images.every((image) => image.src.startsWith('../img/gallery/2026/11/')));
  assert.ok(batch.images.some((image) => image.src.includes('%E7%AC%AC%E4%B8%80%E5%BC%A0.jpg')));
  assert.equal(await fs.readFile(path.join(inputDir, '第一张.jpg'), 'utf8'), 'image-one');

  const manifest = JSON.parse(await fs.readFile(
    path.join(rootDir, 'source', 'gallery', 'gallery-data.json'),
    'utf8'
  ));
  assert.equal(manifest.batches.length, 1);
  assert.equal(manifest.batches[0].createdAt, batch.createdAt);
  assert.equal(manifest.batches[0].images.length, 2);
});
