(() => {
  const root = document.getElementById('gallery-page');
  if (!root) return;

  const countElement = document.getElementById('gallery-count');
  const filtersElement = document.getElementById('gallery-filters');
  const timelineElement = document.getElementById('gallery-timeline');
  const statusElement = document.getElementById('gallery-status');
  const dialog = document.getElementById('gallery-lightbox');
  const lightboxImage = document.getElementById('gallery-lightbox-image');
  const lightboxDescription = document.getElementById('gallery-lightbox-description');
  const lightboxDate = document.getElementById('gallery-lightbox-date');
  const lightboxTags = document.getElementById('gallery-lightbox-tags');
  const previousButton = document.getElementById('gallery-previous');
  const nextButton = document.getElementById('gallery-next');
  let activePhotos = [];
  let activePhotoIndex = 0;
  let selectedTag = '';

  function element(tagName, className, text) {
    const node = document.createElement(tagName);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function getYearMonth(date) {
    return date.slice(0, 7);
  }

  function getMonthLabel(yearMonth) {
    const parts = yearMonth.split('-');
    return `${parts[0]} 年 ${Number(parts[1])} 月`;
  }

  function getDateLabel(date) {
    return date.slice(0, 10).replace(/-/g, '.');
  }

  function createTag(label, className) {
    return element('span', className || 'gallery-tag', label);
  }

  function updateLightbox() {
    const photo = activePhotos[activePhotoIndex];
    if (!photo) return;

    lightboxImage.src = photo.image.src;
    lightboxImage.alt = photo.image.alt;
    lightboxDescription.textContent = photo.batch.description || photo.image.alt;
    lightboxDate.textContent = getDateLabel(photo.batch.createdAt);
    lightboxTags.replaceChildren();

    photo.batch.tags.forEach((tag) => {
      lightboxTags.append(createTag(tag, 'gallery-tag'));
    });

    previousButton.disabled = activePhotos.length < 2;
    nextButton.disabled = activePhotos.length < 2;
  }

  function openLightbox(photos, index) {
    activePhotos = photos;
    activePhotoIndex = index;
    updateLightbox();
    dialog.showModal();
  }

  function appendBatch(monthElement, batch, photos) {
    const batchElement = element('section', 'gallery-batch');
    const metadata = element('header', 'gallery-batch-metadata');
    const time = element('time', 'gallery-batch-date', getDateLabel(batch.createdAt));
    time.dateTime = batch.createdAt;
    metadata.append(time);

    if (batch.description) {
      metadata.append(element('p', 'gallery-batch-description', batch.description));
    }

    if (batch.tags.length) {
      const tags = element('div', 'gallery-batch-tags');
      batch.tags.forEach((tag) => tags.append(createTag(tag)));
      metadata.append(tags);
    }

    const wall = element('div', 'gallery-wall');
    const batchPhotos = batch.images.map((image) => ({ batch, image }));

    batchPhotos.forEach((photo, index) => {
      const button = element('button', 'gallery-photo');
      button.type = 'button';
      button.setAttribute('aria-label', `查看大图：${photo.image.alt}`);

      const image = element('img');
      image.src = photo.image.src;
      image.alt = photo.image.alt;
      image.loading = 'lazy';
      image.decoding = 'async';
      button.append(image);
      button.addEventListener('click', () => openLightbox(batchPhotos, index));
      wall.append(button);
      photos.push(photo);
    });

    batchElement.append(metadata, wall);
    monthElement.append(batchElement);
  }

  function renderGallery(batches) {
    const visibleBatches = batches.filter((batch) => (
      !selectedTag || batch.tags.includes(selectedTag)
    ));
    const photoCount = visibleBatches.reduce((total, batch) => total + batch.images.length, 0);
    countElement.textContent = `${photoCount} 张图片 · ${visibleBatches.length} 批记录`;
    timelineElement.replaceChildren();

    if (!visibleBatches.length) {
      timelineElement.append(element(
        'p',
        'gallery-empty',
        selectedTag ? '这个标签下暂时没有图片。' : '还没有图片。导入一批图片后，它们会按年月显示在这里。'
      ));
      return;
    }

    const years = new Map();
    visibleBatches.forEach((batch) => {
      const yearMonth = getYearMonth(batch.createdAt);
      const year = yearMonth.slice(0, 4);
      if (!years.has(year)) years.set(year, new Map());
      const months = years.get(year);
      if (!months.has(yearMonth)) months.set(yearMonth, []);
      months.get(yearMonth).push(batch);
    });

    const visiblePhotos = [];
    years.forEach((months, year) => {
      const yearSection = element('section', 'gallery-year');
      yearSection.append(element('h2', 'gallery-year-heading', year));

      months.forEach((monthBatches, yearMonth) => {
        const monthSection = element('section', 'gallery-month');
        monthSection.append(element('h3', 'gallery-month-heading', getMonthLabel(yearMonth)));
        monthBatches.forEach((batch) => appendBatch(monthSection, batch, visiblePhotos));
        yearSection.append(monthSection);
      });

      timelineElement.append(yearSection);
    });

    activePhotos = visiblePhotos;
  }

  function renderFilters(batches, render) {
    const tags = [...new Set(batches.flatMap((batch) => batch.tags))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    filtersElement.replaceChildren();
    if (!tags.length) return;

    const choices = ['', ...tags];
    choices.forEach((tag) => {
      const button = element('button', 'gallery-filter', tag || '全部');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(tag === selectedTag));
      button.addEventListener('click', () => {
        selectedTag = tag;
        filtersElement.querySelectorAll('.gallery-filter').forEach((filter) => {
          filter.setAttribute('aria-pressed', String(filter.textContent === (tag || '全部')));
        });
        render();
      });
      filtersElement.append(button);
    });
  }

  async function loadGallery() {
    try {
      const response = await fetch('./gallery-data.json');
      if (!response.ok) throw new Error(`图片清单加载失败（HTTP ${response.status}）`);

      const data = await response.json();
      if (!data || data.version !== 1 || !Array.isArray(data.batches)) {
        throw new Error('图片清单格式无效，请检查 gallery-data.json。');
      }

      const batches = data.batches
        .filter((batch) => (
          batch
          && typeof batch.createdAt === 'string'
          && /^\d{4}-\d{2}-\d{2}T/.test(batch.createdAt)
          && Array.isArray(batch.images)
        ))
        .map((batch) => ({
          ...batch,
          description: typeof batch.description === 'string' ? batch.description : '',
          tags: Array.isArray(batch.tags) ? batch.tags.filter((tag) => typeof tag === 'string') : [],
          images: batch.images.filter((image) => (
            image && typeof image.src === 'string' && typeof image.alt === 'string'
          ))
        }))
        .filter((batch) => batch.images.length)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const render = () => renderGallery(batches);
      renderFilters(batches, render);
      render();
      statusElement.textContent = '';
    } catch (error) {
      statusElement.textContent = '图片集暂时无法加载，请稍后重试。';
      console.error(error);
    }
  }

  document.getElementById('gallery-close').addEventListener('click', () => dialog.close());
  previousButton.addEventListener('click', () => {
    if (activePhotos.length < 2) return;
    activePhotoIndex = (activePhotoIndex - 1 + activePhotos.length) % activePhotos.length;
    updateLightbox();
  });
  nextButton.addEventListener('click', () => {
    if (activePhotos.length < 2) return;
    activePhotoIndex = (activePhotoIndex + 1) % activePhotos.length;
    updateLightbox();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' && activePhotos.length > 1) previousButton.click();
    if (event.key === 'ArrowRight' && activePhotos.length > 1) nextButton.click();
  });

  loadGallery();
})();
