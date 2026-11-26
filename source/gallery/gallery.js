(() => {
  const root = document.getElementById('gallery-page');
  if (!root) return;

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
  const daysPerPage = 3;
  const expandedYears = new Map();
  const expandedMonths = new Map();
  const paginationCleanups = new Set();
  const descriptionObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => {
      entries.forEach((entry) => updateDescriptionAlignment(entry.target));
    })
    : null;

  function element(tagName, className, text) {
    const node = document.createElement(tagName);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function updateDescriptionAlignment(description) {
    description.classList.remove('is-short');
    const lineHeight = Number.parseFloat(getComputedStyle(description).lineHeight);
    if (Number.isFinite(lineHeight) && description.getBoundingClientRect().height <= lineHeight * 1.25) {
      description.classList.add('is-short');
    }
  }

  function getYearMonth(date) {
    return date.slice(0, 7);
  }

  function getMonthLabel(yearMonth) {
    const parts = yearMonth.split('-');
    return `${Number(parts[1])} 月`;
  }

  function getDateLabel(date) {
    return date.slice(0, 10).replace(/-/g, '.');
  }

  function getBatchLabel(batch) {
    const date = getDateLabel(batch.createdAt);
    return batch.dayBatchCount > 1
      ? `${date} · 批次 ${batch.dayBatchNumber}`
      : date;
  }

  function numberDailyBatches(batches) {
    const totals = new Map();
    batches.forEach((batch) => {
      const day = batch.createdAt.slice(0, 10);
      totals.set(day, (totals.get(day) || 0) + 1);
    });

    const positions = new Map();
    return batches.map((batch) => {
      const day = batch.createdAt.slice(0, 10);
      const dayBatchNumber = (positions.get(day) || 0) + 1;
      positions.set(day, dayBatchNumber);
      return {
        ...batch,
        dayBatchCount: totals.get(day),
        dayBatchNumber
      };
    });
  }

  function getPhotoCount(batches) {
    return batches.reduce((total, batch) => total + batch.images.length, 0);
  }

  function getBatchNumberLabel(number) {
    return String(number).padStart(2, '0');
  }

  function createFoldSummary(className, label, count) {
    const summary = element('summary', className);
    summary.append(
      element('span', `${className}-label`, label),
      element('span', 'gallery-fold-count', `${count} 张`)
    );
    return summary;
  }

  function createTag(label, className) {
    const tag = element('span', className || 'gallery-tag', label);
    if (!className || className === 'gallery-tag') {
      const palette = ['#d47c8c', '#718fb2', '#70a08a', '#b58a5d', '#8d7ab8', '#c27658'];
      let hash = 0;
      for (const character of label) hash = ((hash * 31) + character.codePointAt(0)) >>> 0;
      tag.style.setProperty('--gallery-tag-color', palette[hash % palette.length]);
    }
    return tag;
  }

  function updateLightbox() {
    const photo = activePhotos[activePhotoIndex];
    if (!photo) return;

    lightboxImage.src = photo.image.src;
    lightboxImage.alt = photo.image.alt;
    lightboxDescription.textContent = photo.batch.description || photo.image.alt;
    lightboxDate.textContent = getBatchLabel(photo.batch);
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

  function appendBatch(dayElement, batch, showBatchNumber) {
    const batchElement = element('section', 'gallery-batch');
    const metadata = element('header', 'gallery-batch-metadata');
    const metadataContent = element('div', 'gallery-batch-content');
    if (showBatchNumber) {
      const batchIndex = element(
        'span',
        'gallery-batch-index',
        getBatchNumberLabel(batch.dayBatchNumber)
      );
      batchIndex.setAttribute('aria-label', `批次 ${batch.dayBatchNumber}`);
      batchIndex.title = `批次 ${batch.dayBatchNumber}`;
      metadata.append(batchIndex);
      metadata.classList.add('has-batch-index');
    }

    if (batch.description) {
      const description = element('p', 'gallery-batch-description', batch.description);
      metadataContent.append(description);
      if (descriptionObserver) {
        descriptionObserver.observe(description);
      } else {
        requestAnimationFrame(() => updateDescriptionAlignment(description));
      }
    }

    if (batch.tags.length) {
      const tags = element('div', 'gallery-batch-tags');
      batch.tags.forEach((tag) => tags.append(createTag(tag)));
      metadataContent.append(tags);
    }
    if (metadataContent.childElementCount) metadata.append(metadataContent);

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
    });

    batchElement.append(metadata, wall);
    dayElement.append(batchElement);
  }

  function appendDay(container, day, dayBatches) {
    const dayElement = element('section', 'gallery-day');
    const heading = element('time', 'gallery-day-heading', getDateLabel(day));
    heading.dateTime = day;
    dayElement.append(heading);
    dayBatches.forEach((batch) => appendBatch(dayElement, batch, batch.dayBatchCount > 1));
    container.append(dayElement);
  }

  function appendDays(monthElement, batches) {
    const days = new Map();
    batches.forEach((batch) => {
      const day = batch.createdAt.slice(0, 10);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(batch);
    });

    const entries = [...days.entries()];
    const daysContainer = element('div', 'gallery-days');
    const loadMoreButton = element('button', 'gallery-load-more', '↓ 查看更早日期');
    loadMoreButton.type = 'button';
    let nextDayIndex = 0;
    let isAppending = false;
    let scrollFrame = 0;

    const cleanup = () => {
      window.removeEventListener('scroll', onScroll);
      paginationCleanups.delete(cleanup);
    };

    const appendNextDays = () => {
      if (isAppending || nextDayIndex >= entries.length) return;
      isAppending = true;
      entries.slice(nextDayIndex, nextDayIndex + daysPerPage).forEach(([day, dayBatches]) => {
        appendDay(daysContainer, day, dayBatches);
      });
      nextDayIndex += daysPerPage;

      if (nextDayIndex >= entries.length) {
        loadMoreButton.remove();
        cleanup();
      }
      setTimeout(() => {
        isAppending = false;
      }, 250);
    };

    const onScroll = () => {
      if (scrollFrame || !monthElement.open || !loadMoreButton.isConnected) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        if (loadMoreButton.getBoundingClientRect().top <= window.innerHeight + 320) {
          appendNextDays();
        }
      });
    };

    loadMoreButton.addEventListener('click', appendNextDays);
    monthElement.append(daysContainer, loadMoreButton);
    appendNextDays();
    if (entries.length > daysPerPage) {
      paginationCleanups.add(cleanup);
      window.addEventListener('scroll', onScroll, { passive: true });
    }
  }

  function renderGallery(batches) {
    paginationCleanups.forEach((cleanup) => cleanup());
    descriptionObserver?.disconnect();
    const visibleBatches = batches.filter((batch) => (
      !selectedTag || batch.tags.includes(selectedTag)
    ));
    timelineElement.replaceChildren();

    if (!visibleBatches.length) {
      timelineElement.append(element(
        'p',
        'gallery-empty',
        selectedTag ? '这个标签下暂时没有图片。' : '还没有图片。导入图片后，它们会按年月显示在这里。'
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

    [...years.entries()].forEach(([year, months], yearIndex) => {
      const yearSection = element('details', 'gallery-year');
      const yearBatches = [...months.values()].flat();
      const yearIsOpen = expandedYears.has(year)
        ? expandedYears.get(year)
        : yearIndex === 0;
      expandedYears.set(year, yearIsOpen);
      yearSection.open = yearIsOpen;
      yearSection.append(createFoldSummary(
        'gallery-year-heading',
        `${year} 年`,
        getPhotoCount(yearBatches)
      ));

      const monthSections = [];
      [...months.entries()].forEach(([yearMonth, monthBatches], monthIndex) => {
        const monthSection = element('details', 'gallery-month');
        const monthIsOpen = expandedMonths.has(yearMonth)
          ? expandedMonths.get(yearMonth)
          : yearIndex === 0 && monthIndex === 0;
        expandedMonths.set(yearMonth, monthIsOpen);
        monthSection.open = monthIsOpen;
        monthSection.append(createFoldSummary(
          'gallery-month-heading',
          getMonthLabel(yearMonth),
          getPhotoCount(monthBatches)
        ));

        let hasRenderedBatches = false;
        const renderBatches = () => {
          if (hasRenderedBatches) return;
          appendDays(monthSection, monthBatches);
          hasRenderedBatches = true;
        };

        monthSection.addEventListener('toggle', () => {
          expandedMonths.set(yearMonth, monthSection.open);
          if (monthSection.open && yearSection.open) renderBatches();
        });
        monthSections.push({ element: monthSection, renderBatches });
        yearSection.append(monthSection);
      });

      const renderExpandedMonths = () => {
        monthSections.forEach((month) => {
          if (month.element.open) month.renderBatches();
        });
      };
      yearSection.addEventListener('toggle', () => {
        expandedYears.set(year, yearSection.open);
        if (yearSection.open) renderExpandedMonths();
      });
      if (yearSection.open) renderExpandedMonths();
      timelineElement.append(yearSection);
    });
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

      const batches = numberDailyBatches(data.batches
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
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));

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
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key === 'ArrowLeft' && activePhotos.length > 1) previousButton.click();
    if (event.key === 'ArrowRight' && activePhotos.length > 1) nextButton.click();
  });

  loadGallery();
})();
