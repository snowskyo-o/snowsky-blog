---
title: 图片集
date: 2026-11-24
aside: false
top_img: false
comments: false
---

<div class="gallery-page" id="gallery-page">
  <header class="gallery-intro">
    <p class="gallery-eyebrow">SNOWSKY'S VISUAL JOURNAL</p>
    <h1>图片集</h1>
    <p>项目作品、制作过程与灵感片段。</p>
    <p class="gallery-count" id="gallery-count" aria-live="polite">正在读取图片集…</p>
  </header>
  <nav class="gallery-filters" id="gallery-filters" aria-label="按标签筛选"></nav>
  <div class="gallery-timeline" id="gallery-timeline"></div>
  <p class="gallery-status" id="gallery-status" role="status"></p>
</div>

<dialog class="gallery-lightbox" id="gallery-lightbox" aria-label="图片预览">
  <button class="gallery-lightbox-close" id="gallery-close" type="button" aria-label="关闭图片预览">×</button>
  <div class="gallery-lightbox-stage">
    <button class="gallery-lightbox-nav" id="gallery-previous" type="button" aria-label="上一张">‹</button>
    <img id="gallery-lightbox-image" alt="">
    <button class="gallery-lightbox-nav" id="gallery-next" type="button" aria-label="下一张">›</button>
  </div>
  <div class="gallery-lightbox-caption">
    <p id="gallery-lightbox-description"></p>
    <time id="gallery-lightbox-date"></time>
    <div class="gallery-lightbox-tags" id="gallery-lightbox-tags"></div>
  </div>
</dialog>

<script src="./gallery.js" defer></script>
