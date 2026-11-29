(() => {
  const root = document.getElementById('gallery-page');
  if (!root) return;

  const filtersElement = document.getElementById('gallery-filters');
  const timelineElement = document.getElementById('gallery-timeline');
  const statusElement = document.getElementById('gallery-status');
  const dialog = document.getElementById('gallery-lightbox');
  const lightboxImage = document.getElementById('gallery-lightbox-image');
  const lightboxCounter = document.getElementById('gallery-lightbox-counter');
  const previousButton = document.getElementById('gallery-previous');
  const nextButton = document.getElementById('gallery-next');
  let activePhotos = [];
  let activePhotoIndex = 0;

  function supportsQiniuTransform(src) {
    if (!/^https:\/\//i.test(src) || /\.gif(?:$|\?)/i.test(src) || /(?:\?|&)imageView2\//i.test(src)) return false;
    try { return new URL(src).pathname.startsWith('/gallery/'); } catch { return false; }
  }

  function optimizedImageUrl(src, variant = 'wall', requestedWidth = 0) {
    if (!supportsQiniuTransform(src)) return src;
    const separator = src.includes('?') ? '&' : '?';
    if (variant === 'lightbox') return `${src}${separator}imageView2/2/w/2560/q/88/format/webp/ignore-error/1`;
    const width = requestedWidth || (window.innerWidth <= 640 ? 720 : 1200);
    return `${src}${separator}imageView2/2/w/${width}/q/80/format/webp/ignore-error/1`;
  }
  let selectedTag = '';
  const initialDayCount = 3;
  const dayLoadBatchSize = 10;
  const timelineRevealScrollTop = 120;
  const expandedYears = new Map();
  const expandedMonths = new Map();
  const paginationCleanups = new Set();
  const monthControllers = new Map();
  const timelinePreferenceKey = 'gallery-timeline-enabled';
  let timelineEnabled = localStorage.getItem(timelinePreferenceKey) !== 'false';
  let activeMonthController = null;
  let miniTimeline = null;
  let miniTimelineLabel = null;
  let miniTimelineDates = null;
  let activeTimelineDay = '';
  let timelineToggle = null;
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

    const primarySrc = optimizedImageUrl(photo.image.src, 'lightbox');
    const fallbackSrc = photo.image.src;
    let triedFallback = false;

    lightboxImage.classList.add('is-loading');
    lightboxImage.onload = () => lightboxImage.classList.remove('is-loading');
    lightboxImage.onerror = () => {
      if (!triedFallback && fallbackSrc && lightboxImage.src !== fallbackSrc) {
        triedFallback = true;
        lightboxImage.src = fallbackSrc;
        return;
      }
      lightboxImage.classList.remove('is-loading');
    };
    lightboxImage.src = primarySrc;
    lightboxImage.alt = photo.image.alt;
    if (lightboxImage.complete) lightboxImage.classList.remove('is-loading');
    lightboxCounter.textContent = `${activePhotoIndex + 1} / ${activePhotos.length}`;

    previousButton.disabled = activePhotos.length < 2;
    nextButton.disabled = activePhotos.length < 2;

    if (activePhotos.length > 1) {
      const previousIndex = (activePhotoIndex - 1 + activePhotos.length) % activePhotos.length;
      const nextIndex = (activePhotoIndex + 1) % activePhotos.length;
      [previousIndex, nextIndex].forEach((index) => {
        const preload = new Image();
        preload.src = optimizedImageUrl(activePhotos[index].image.src, 'lightbox');
      });
    }
  }

  function openLightbox(photos, index) {
    activePhotos = photos;
    activePhotoIndex = index;
    updateLightbox();
    dialog.showModal();
    document.documentElement.classList.add('gallery-lightbox-open');
    dialog.querySelector('.gallery-lightbox-stage')?.focus({ preventScroll: true });
  }

  function createPhotoTile(photo, dayIndex, dayPhotos, isOverflowTile, onExpand) {
    const button = element(
      'button',
      isOverflowTile ? 'gallery-photo gallery-photo-more' : 'gallery-photo'
    );
    button.type = 'button';
    button.setAttribute(
      'aria-label',
      isOverflowTile
        ? `展开当天剩余 ${dayPhotos.length - 8} 张图片`
        : `查看大图：${photo.image.alt}`
    );

    const image = element('img');
    image.src = optimizedImageUrl(photo.image.src, 'wall');
    if (supportsQiniuTransform(photo.image.src)) {
      image.srcset = `${optimizedImageUrl(photo.image.src, 'wall', 720)} 720w, ${optimizedImageUrl(photo.image.src, 'wall', 1200)} 1200w`;
      image.sizes = '(max-width: 640px) 46vw, (max-width: 1200px) 30vw, 280px';
    }
    image.alt = photo.image.alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    button.append(image);
    if (isOverflowTile) {
      const moreLabel = element('span', 'gallery-photo-more-label', `+${dayPhotos.length - 8} 张`);
      button.append(moreLabel);
      const handleExpand = () => {
        button.classList.remove('gallery-photo-more');
        moreLabel.remove();
        button.setAttribute('aria-label', `查看大图：${photo.image.alt}`);
        button.removeEventListener('click', handleExpand);
        button.addEventListener('click', () => openLightbox(dayPhotos, dayIndex));
        onExpand?.();
      };
      button.addEventListener('click', handleExpand);
    } else {
      button.addEventListener('click', () => openLightbox(dayPhotos, dayIndex));
    }
    return button;
  }

  function createBatchSection(batch, showBatchNumber, indexedPhotos, dayPhotos, onExpand) {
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
    indexedPhotos.forEach(({ photo, dayIndex }) => {
      const isOverflowTile = dayPhotos.length > 8 && dayIndex === 7;
      wall.append(createPhotoTile(photo, dayIndex, dayPhotos, isOverflowTile, onExpand));
    });

    batchElement.append(metadata, wall);
    return { batchElement, wall };
  }

  function appendDay(container, day, dayBatches) {
    const dayElement = element('section', 'gallery-day');
    dayElement.id = `gallery-day-${day}`;
    const heading = element('time', 'gallery-day-heading', getDateLabel(day));
    heading.dateTime = day;
    dayElement.append(heading);
    const dayPhotos = dayBatches.flatMap((batch) => (
      batch.images.map((image) => ({ batch, image }))
    ));

    const overflowExpanders = [];
    const expandAll = () => {
      overflowExpanders.splice(0).forEach((expand) => expand());
    };

    let photoOffset = 0;
    dayBatches.forEach((batch) => {
      const batchPhotos = batch.images.map((image) => ({ batch, image }));
      const indexedPhotos = batchPhotos.map((photo, index) => ({
        photo,
        dayIndex: photoOffset + index
      }));
      photoOffset += batch.images.length;
      if (!indexedPhotos.length) return;

      const visiblePhotos = dayPhotos.length > 8
        ? indexedPhotos.filter((item) => item.dayIndex < 8)
        : indexedPhotos;
      const hiddenPhotos = dayPhotos.length > 8
        ? indexedPhotos.filter((item) => item.dayIndex >= 8)
        : [];

      if (visiblePhotos.length) {
        const { batchElement, wall } = createBatchSection(
          batch,
          batch.dayBatchCount > 1,
          visiblePhotos,
          dayPhotos,
          expandAll
        );
        dayElement.append(batchElement);
        if (hiddenPhotos.length) {
          overflowExpanders.push(() => {
            hiddenPhotos.forEach(({ photo, dayIndex }) => {
              wall.append(createPhotoTile(photo, dayIndex, dayPhotos, false));
            });
          });
        }
      } else if (hiddenPhotos.length) {
        overflowExpanders.push(() => {
          const { batchElement } = createBatchSection(
            batch,
            batch.dayBatchCount > 1,
            hiddenPhotos,
            dayPhotos
          );
          dayElement.append(batchElement);
        });
      }
    });
    container.append(dayElement);
    return dayElement;
  }

  function appendDays(monthElement, batches, yearMonth) {
    const days = new Map();
    batches.forEach((batch) => {
      const day = batch.createdAt.slice(0, 10);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(batch);
    });

    const entries = [...days.entries()];
    const daysContainer = element('div', 'gallery-days');
    let nextDayIndex = 0;
    let loadObserver = null;

    const cleanup = () => {
      loadObserver?.disconnect();
      paginationCleanups.delete(cleanup);
    };

    const observeLoadTrigger = () => {
      loadObserver?.disconnect();
      if (nextDayIndex >= entries.length) {
        cleanup();
        return;
      }
      if (typeof IntersectionObserver !== 'function') {
        appendNextDays(entries.length - nextDayIndex);
        return;
      }

      const renderedDays = daysContainer.querySelectorAll('.gallery-day');
      const trigger = renderedDays[Math.max(0, renderedDays.length - 2)];
      if (!trigger) return;
      loadObserver = new IntersectionObserver((observedEntries) => {
        if (!monthElement.open || !observedEntries.some((entry) => entry.isIntersecting)) return;
        loadObserver.disconnect();
        appendNextDays(dayLoadBatchSize);
      }, { rootMargin: '0px 0px 320px 0px' });
      loadObserver.observe(trigger);
    };

    const appendNextDays = (count) => {
      if (nextDayIndex >= entries.length) return;
      entries.slice(nextDayIndex, nextDayIndex + count).forEach(([day, dayBatches]) => {
        appendDay(daysContainer, day, dayBatches);
      });
      nextDayIndex = Math.min(nextDayIndex + count, entries.length);
      requestAnimationFrame(() => {
        observeLoadTrigger();
        updateMiniTimelineFromScroll();
      });
    };

    const controller = {
      yearMonth,
      monthElement,
      entries,
      daysContainer,
      ensureDay(day) {
        const dayIndex = entries.findIndex(([entryDay]) => entryDay === day);
        if (dayIndex < 0) return null;
        while (nextDayIndex <= dayIndex) {
          appendNextDays(Math.max(dayLoadBatchSize, dayIndex - nextDayIndex + 1));
        }
        return document.getElementById(`gallery-day-${day}`);
      },
      cleanup
    };

    monthControllers.set(yearMonth, controller);
    paginationCleanups.add(cleanup);
    monthElement.append(daysContainer);
    appendNextDays(initialDayCount);
    return controller;
  }

  function updateTimelineToggle() {
    if (!timelineToggle) return;
    timelineToggle.classList.toggle('is-disabled', !timelineEnabled);
    timelineToggle.setAttribute('aria-pressed', String(timelineEnabled));
    timelineToggle.setAttribute('aria-label', timelineEnabled ? '隐藏图片集时间轴' : '显示图片集时间轴');
    timelineToggle.title = timelineEnabled ? '隐藏图片集时间轴' : '显示图片集时间轴';
  }

  function setTimelineEnabled(enabled) {
    timelineEnabled = enabled;
    localStorage.setItem(timelinePreferenceKey, String(enabled));
    updateTimelineToggle();
    if (!enabled) {
      if (miniTimeline) miniTimeline.hidden = true;
      activeMonthController = null;
      return;
    }
    requestAnimationFrame(updateMiniTimelineFromScroll);
  }

  function ensureTimelineToggle() {
    if (timelineToggle) return;
    const settings = document.getElementById('rightside-config-hide');
    if (!settings) return;

    timelineToggle = element('button', 'gallery-timeline-toggle');
    timelineToggle.id = 'gallery-timeline-toggle';
    timelineToggle.type = 'button';
    timelineToggle.append(element('span', 'gallery-timeline-toggle-icon'));
    timelineToggle.addEventListener('click', () => setTimelineEnabled(!timelineEnabled));

    const themeToggle = document.getElementById('darkmode');
    settings.insertBefore(timelineToggle, themeToggle || null);
    updateTimelineToggle();
  }

  function ensureMiniTimeline() {
    if (miniTimeline) return;
    miniTimeline = element('nav', 'gallery-mini-timeline');
    miniTimeline.setAttribute('aria-label', '当前月份日期导航');
    miniTimeline.hidden = true;

    const topButton = element('button', 'gallery-mini-top');
    topButton.type = 'button';
    topButton.append(element('span', 'gallery-mini-arrow', '↑'));
    miniTimelineLabel = element('span', 'gallery-mini-label');
    topButton.append(miniTimelineLabel);
    topButton.addEventListener('click', () => {
      activeMonthController?.monthElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    miniTimelineDates = element('div', 'gallery-mini-dates');
    const collapseButton = element('button', 'gallery-mini-collapse', '收起本月');
    collapseButton.type = 'button';
    collapseButton.addEventListener('click', () => {
      if (!activeMonthController) return;
      activeMonthController.monthElement.open = false;
      activeMonthController.monthElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      requestAnimationFrame(updateMiniTimelineFromScroll);
    });

    miniTimeline.append(topButton, miniTimelineDates, collapseButton);
    root.append(miniTimeline);
    window.addEventListener('scroll', scheduleMiniTimelineUpdate, { passive: true });
    window.addEventListener('resize', scheduleMiniTimelineUpdate, { passive: true });
  }

  let miniTimelineFrame = 0;
  function scheduleMiniTimelineUpdate() {
    if (miniTimelineFrame) return;
    miniTimelineFrame = requestAnimationFrame(() => {
      miniTimelineFrame = 0;
      updateMiniTimelineFromScroll();
    });
  }

  function showMiniTimelineFor(controller) {
    if (!timelineEnabled) return;
    ensureMiniTimeline();
    if (activeMonthController === controller && miniTimelineDates.childElementCount) return;
    activeMonthController = controller;
    activeTimelineDay = '';
    const [year, month] = controller.yearMonth.split('-');
    miniTimelineLabel.textContent = `${year} · ${Number(month)} 月`;
    miniTimelineDates.replaceChildren();

    controller.entries.forEach(([day]) => {
      const button = element('button', 'gallery-mini-date', day.slice(5).replace('-', '.'));
      button.type = 'button';
      button.dataset.day = day;
      button.addEventListener('click', () => {
        controller.monthElement.open = true;
        const dayElement = controller.ensureDay(day);
        requestAnimationFrame(() => {
          dayElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
      miniTimelineDates.append(button);
    });
    miniTimeline.hidden = false;
  }

  function updateMiniTimelineFromScroll() {
    if (!timelineEnabled) {
      if (miniTimeline) miniTimeline.hidden = true;
      activeMonthController = null;
      activeTimelineDay = '';
      return;
    }
    ensureMiniTimeline();
    if (window.scrollY < timelineRevealScrollTop) {
      miniTimeline.hidden = true;
      activeMonthController = null;
      activeTimelineDay = '';
      return;
    }
    const controllers = [...monthControllers.values()].filter((controller) => (
      controller.monthElement.open && controller.monthElement.isConnected
    ));
    if (!controllers.length || window.innerWidth < 1200) {
      miniTimeline.hidden = true;
      activeMonthController = null;
      return;
    }

    const anchor = Math.min(180, window.innerHeight * 0.3);
    let controller = controllers.find((candidate) => {
      const rect = candidate.monthElement.getBoundingClientRect();
      return rect.top <= anchor && rect.bottom > anchor;
    });
    if (!controller) {
      controller = controllers
        .filter((candidate) => candidate.monthElement.getBoundingClientRect().bottom > anchor)
        .sort((a, b) => (
          Math.abs(a.monthElement.getBoundingClientRect().top - anchor)
          - Math.abs(b.monthElement.getBoundingClientRect().top - anchor)
        ))[0];
    }
    if (!controller) {
      miniTimeline.hidden = true;
      activeMonthController = null;
      return;
    }

    showMiniTimelineFor(controller);
    const renderedDays = [...controller.daysContainer.querySelectorAll('.gallery-day')];
    let activeDay = renderedDays[0]?.querySelector('.gallery-day-heading')?.dateTime || '';
    renderedDays.forEach((dayElement) => {
      if (dayElement.getBoundingClientRect().top <= anchor) {
        activeDay = dayElement.querySelector('.gallery-day-heading')?.dateTime || activeDay;
      }
    });
    const dateButtons = [...miniTimelineDates.querySelectorAll('.gallery-mini-date')];
    let activeButton = null;
    dateButtons.forEach((button) => {
      const isActive = button.dataset.day === activeDay;
      button.classList.toggle('is-active', isActive);
      if (isActive) {
        button.setAttribute('aria-current', 'date');
        activeButton = button;
      }
      else button.removeAttribute('aria-current');
    });
    if (activeButton && activeTimelineDay !== activeDay) {
      activeTimelineDay = activeDay;
      const targetTop = activeButton.offsetTop
        - ((miniTimelineDates.clientHeight - activeButton.offsetHeight) / 2);
      miniTimelineDates.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    }
  }

  function renderGallery(batches) {
    paginationCleanups.forEach((cleanup) => cleanup());
    descriptionObserver?.disconnect();
    monthControllers.clear();
    activeMonthController = null;
    activeTimelineDay = '';
    if (miniTimeline) miniTimeline.hidden = true;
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
          appendDays(monthSection, monthBatches, yearMonth);
          hasRenderedBatches = true;
        };

        monthSection.addEventListener('toggle', () => {
          expandedMonths.set(yearMonth, monthSection.open);
          if (monthSection.open && yearSection.open) renderBatches();
          requestAnimationFrame(updateMiniTimelineFromScroll);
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
        requestAnimationFrame(updateMiniTimelineFromScroll);
      });
      if (yearSection.open) renderExpandedMonths();
      timelineElement.append(yearSection);
    });
    requestAnimationFrame(updateMiniTimelineFromScroll);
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
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('gallery-lightbox-open');
  });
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
    if (event.target === dialog || event.target.classList.contains('gallery-lightbox-stage')) {
      dialog.close();
    }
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

  ensureTimelineToggle();
  loadGallery();
})();
