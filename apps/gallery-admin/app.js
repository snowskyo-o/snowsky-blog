import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { openUrl } from '@tauri-apps/plugin-opener';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import '@fontsource/barlow-condensed/300.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import branding from './branding.json';

const $ = (selector) => document.querySelector(selector);
const elements = {
  loginView: $('#login-view'), workspace: $('#workspace'), loginForm: $('#login-form'), password: $('#password'),
  avatarButton: $('#avatar-button'), avatarMenu: $('#avatar-menu'), menuDivider: $('#menu-divider'),
  mobileAvatarBtn: $('#mobile-avatar-btn'), mobileAvatarMenu: $('#mobile-avatar-menu'),
  mobileMenuDivider: $('#mobile-menu-divider'), mobileSettingsBtn: $('#mobile-settings-btn'), mobileLogoutBtn: $('#mobile-logout-btn'),
  loginMessage: $('#login-message'), connection: $('#connection'), settingsButton: $('#settings-button'),
  settingsDialog: $('#settings-dialog'), apiUrl: $('#api-url'), testApi: $('#test-api'), saveSettings: $('#save-settings'),
  settingsMessage: $('#settings-message'), logout: $('#logout-button'), date: $('#batch-date'), time: $('#batch-time'),
  description: $('#description'), descriptionCount: $('#description-count'), tagInput: $('#tag-input'), tags: $('#tags'),
  recentTags: $('#recent-tags'), addMore: $('#add-more'),
  fileInput: $('#file-input'), dropZone: $('#drop-zone'), photoList: $('#photo-list'), photoTotal: $('#photo-total'),
  publishButton: $('#publish-button'), publishSummary: $('#publish-summary'), publishMessage: $('#publish-message'),
  photoTemplate: $('#photo-template'), appVersion: $('#app-version'),
  updateStatus: $('#update-status'), updateButton: $('#update-button'), tokenExpiry: $('#token-expiry'),
  tokenWarning: $('#token-warning'),
  navPublish: $('#nav-publish'), navHistory: $('#nav-history'),
  historyView: $('#history-view'), historyList: $('#history-list'), historyTotal: $('#history-total'),
  historyEmpty: $('#history-empty'), historyRefresh: $('#history-refresh'), historyCardTemplate: $('#history-card-template'),
  editView: $('#edit-view'), editBack: $('#edit-back'),
  editPhotoList: $('#edit-photo-list'), editPhotoTotal: $('#edit-photo-total'), editPhotoTemplate: $('#edit-photo-template'),
  editAddMore: $('#edit-add-more'), editFileInput: $('#edit-file-input'),
  editDeleteBatch: $('#edit-delete-batch'), editDate: $('#edit-date'), editTags: $('#edit-tags'), editTagInput: $('#edit-tag-input'),
  editDescription: $('#edit-description'), editDescriptionCount: $('#edit-description-count'),
  editSaveButton: $('#edit-save-button'), editSaveSummary: $('#edit-save-summary')
};

function loadSavedSession() {
  try {
    const saved = JSON.parse(localStorage.getItem('gallerySession') || 'null');
    if (saved?.token && Number(saved.expiresAt) > Date.now()) return saved.token;
  } catch { /* ignore invalid cache */ }
  localStorage.removeItem('gallerySession');
  return '';
}

function saveSession(token, expiresIn = 604800) {
  localStorage.setItem('gallerySession', JSON.stringify({ token, expiresAt: Date.now() + Number(expiresIn) * 1000 }));
}

const state = {
  apiUrl: localStorage.getItem('galleryApiUrl') || '',
  token: loadSavedSession(),
  tags: [], photos: [], publishing: false, batchId: '', appVersion: '0.1.0',
  availableUpdate: null, dateMode: 'now', connectionStatus: 'pending', githubTokenExpiresAt: localStorage.getItem('galleryTokenExpiresAt') || '',
  viewMode: 'publish', historyBatches: null, historyLoading: false,
  editingBatch: null, editingOriginal: null, editSaving: false
};

document.title = branding.windowTitle;
document.querySelector('.brand strong').textContent = branding.brandName;
document.querySelector('.brand small').textContent = branding.brandCaption;

function setMessage(element, message = '', success = false) {
  element.textContent = message;
  element.classList.toggle('success', success);
}

function normalizedApiUrl() {
  return state.apiUrl.trim().replace(/\/+$/, '');
}

function isAndroid() {
  return /Android/i.test(navigator.userAgent);
}

function daysUntil(dateText) {
  if (!dateText) return null;
  const expires = new Date(`${dateText}T23:59:59+08:00`);
  return Math.ceil((expires.getTime() - Date.now()) / 86400000);
}

const preview = import.meta.env.DEV ? (new URLSearchParams(location.search).get('preview') || '').split(',').filter(Boolean) : [];
const previewDays = { warning: 45, danger: 5, expired: -3 };

function tokenStatus() {
  const days = daysUntil(state.githubTokenExpiresAt);
  if (days === null) return { days, level: null };
  if (days < 0) return { days, level: 'expired' };
  if (days <= 7) return { days, level: 'danger' };
  if (days <= 60) return { days, level: 'warning' };
  return { days, level: 'ok' };
}

function refreshBadge() {
  const level = tokenStatus().level;
  const urgent = level === 'danger' || level === 'expired';
  const badge = Boolean(state.availableUpdate) || urgent;
  elements.avatarButton.classList.toggle('has-update', badge);
  elements.settingsButton.classList.toggle('has-update', badge);
  elements.mobileAvatarBtn?.classList.toggle('has-update', badge);
  elements.mobileSettingsBtn?.classList.toggle('has-update', badge);
  elements.avatarButton.title = state.availableUpdate ? '发现新版本' : urgent ? '发布授权需要续期' : '打开菜单';
}

function renderTokenExpiry() {
  const { days, level } = tokenStatus();
  elements.tokenExpiry.classList.remove('warning', 'danger');
  if (days === null) elements.tokenExpiry.textContent = '连接服务后显示';
  else if (level === 'expired') { elements.tokenExpiry.textContent = `已于 ${state.githubTokenExpiresAt} 过期`; elements.tokenExpiry.classList.add('danger'); }
  else {
    elements.tokenExpiry.textContent = `${state.githubTokenExpiresAt} 到期 · 剩余 ${days} 天`;
    if (level === 'danger') elements.tokenExpiry.classList.add('danger');
    else if (level === 'warning') elements.tokenExpiry.classList.add('warning');
  }
  refreshBadge();
  maybeShowTokenNotice();
}

let noticeShown = false;
let noticeTimer = null;
function showFloatingNotice(titleText, bodyText, variant = 'warning') {
  const box = elements.tokenWarning;
  const title = document.createElement('strong');
  const text = document.createElement('small');
  title.textContent = titleText;
  text.textContent = bodyText;
  box.replaceChildren(title, text);
  box.className = `token-warning ${variant}`;
  requestAnimationFrame(() => box.classList.add('show'));
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => box.classList.remove('show'), 4500);
}

function showTokenToast(level, days = tokenStatus().days) {
  if (level === 'expired') showFloatingNotice('发布授权已过期', `已于 ${state.githubTokenExpiresAt} 过期，请续期后再发布。`, 'danger');
  else showFloatingNotice('发布授权即将到期', `将于 ${state.githubTokenExpiresAt} 到期，剩余 ${days} 天，请提前续期。`, level === 'warning' ? 'warning' : 'danger');
}

function maybeShowTokenNotice() {
  const { days, level } = tokenStatus();
  if (noticeShown || !state.token || !['warning', 'danger', 'expired'].includes(level)) return;
  noticeShown = true;
  showTokenToast(level, days);
}
async function loadAppVersion() {
  try { state.appVersion = await getVersion(); } catch { /* Browser preview. */ }
  elements.appVersion.textContent = `当前版本 · ${state.appVersion}`;
}

function updateProgressText(event) {
  if (event.event === 'Started') elements.updateStatus.textContent = '开始下载更新…';
  if (event.event === 'Progress') elements.updateStatus.textContent = '正在下载更新…';
  if (event.event === 'Finished') elements.updateStatus.textContent = '下载完成，正在安装…';
}

const UPDATE_INTERVAL_MS = 45 * 60 * 1000;

function markUpdateAvailable() { refreshBadge(); }

async function autoCheckForUpdates(force = false) {
  if (!state.token || !normalizedApiUrl()) return;
  const last = Number(localStorage.getItem('galleryLastUpdateCheck') || 0);
  if (!force && Date.now() - last < UPDATE_INTERVAL_MS) return;
  await checkForUpdates(false);
}

async function checkForUpdates(showResult = true) {
  if (!normalizedApiUrl()) {
    if (showResult) elements.updateStatus.textContent = '请先填写服务地址';
    return;
  }
  if (state.appVersion === '0.1.0') await loadAppVersion();
  elements.updateButton.disabled = true;
  elements.updateStatus.textContent = '正在检查新版本…';
  try {
    if (isAndroid()) {
      const response = await fetch(`${normalizedApiUrl()}/updates/latest/android/aarch64/${state.appVersion}`);
      localStorage.setItem('galleryLastUpdateCheck', String(Date.now()));
      if (response.status === 204) {
        state.availableUpdate = null;
        elements.updateButton.textContent = '检查更新';
        elements.updateStatus.textContent = '已经是最新版本';
        return;
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `检查失败（${response.status}）`);
      state.availableUpdate = { kind: 'android', ...result };
      elements.updateButton.textContent = '下载更新';
      elements.updateStatus.textContent = `发现 ${result.version}`;
    } else {
      const update = await check();
      localStorage.setItem('galleryLastUpdateCheck', String(Date.now()));
      if (!update) {
        state.availableUpdate = null;
        elements.updateButton.textContent = '检查更新';
        elements.updateStatus.textContent = '已经是最新版本';
        return;
      }
      state.availableUpdate = { kind: 'desktop', update };
      elements.updateButton.textContent = '安装更新';
      elements.updateStatus.textContent = `发现 ${update.version}`;
    }
  } catch (error) {
    const detail = error?.message || String(error || '未知错误');
    if (showResult) elements.updateStatus.textContent = `检查失败：${detail}`;
    else elements.updateStatus.textContent = '暂未检查更新';
  } finally {
    refreshBadge();
    elements.updateButton.disabled = false;
  }
}

async function installAvailableUpdate() {
  const available = state.availableUpdate;
  if (!available) return checkForUpdates(true);
  elements.updateButton.disabled = true;
  try {
    if (available.kind === 'android') {
      elements.updateStatus.textContent = '正在打开下载页面…';
      await openUrl(available.url);
      elements.updateStatus.textContent = '下载完成后，请允许系统安装此更新';
    } else {
      await available.update.downloadAndInstall(updateProgressText);
      elements.updateStatus.textContent = '安装完成，正在重启…';
      await relaunch();
    }
  } catch (error) {
    const detail = error?.message || String(error || '未知错误');
    elements.updateStatus.textContent = `更新失败：${detail}`;
  } finally {
    elements.updateButton.disabled = false;
  }
}

async function api(path, options = {}) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  let response;
  try {
    response = await fetch(`${normalizedApiUrl()}${path}`, { ...options, headers });
  } catch (error) {
    if (!preview.length && path !== '/health') markConnectionLost();
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') logout();
    throw new Error(data.error || `请求失败（${response.status}）`);
  }
  return data;
}

function updateActionAvailability() {
  const offline = state.connectionStatus === 'offline';
  const loginButton = elements.loginForm?.querySelector('button[type="submit"]');
  if (loginButton) {
    loginButton.disabled = offline;
    const hint = loginButton.querySelector('small');
    if (hint) hint.textContent = offline ? '网络未连接，等待恢复…' : 'ENTER PRIVATE STUDIO';
  }
  updateSummary();
}

function setConnectionState(status, label) {
  state.connectionStatus = status;
  elements.connection.className = `connection ${status}`;
  elements.connection.title = label;
  elements.connection.setAttribute('aria-label', label);
  updateActionAvailability();
}

function markConnectionLost() {
  if (state.connectionStatus !== 'offline') setConnectionState('offline', '连接断开，等待恢复');
  scheduleReconnect();
}

let lastHealthCheckAt = 0;
async function checkConnection(showMessage = false) {
  lastHealthCheckAt = Date.now();
  if (!normalizedApiUrl()) {
    setConnectionState('offline', '尚未配置');
    if (showMessage) setMessage(elements.settingsMessage, '请先填写服务地址');
    return false;
  }
  try {
    const result = await api('/health');
    if (!preview.length) {
      state.githubTokenExpiresAt = result.githubTokenExpiresAt || '';
      if (state.githubTokenExpiresAt) localStorage.setItem('galleryTokenExpiresAt', state.githubTokenExpiresAt); else localStorage.removeItem('galleryTokenExpiresAt');
    }
    renderTokenExpiry();
    setConnectionState('online', '服务正常');
    if (showMessage) setMessage(elements.settingsMessage, `连接成功 · ${result.service}`, true);
    return true;
  } catch (error) {
    setConnectionState('offline', '连接失败');
    if (showMessage) setMessage(elements.settingsMessage, error.message);
    return false;
  }
}

function showWorkspace() {
  const authed = Boolean(state.token);
  document.documentElement.classList.toggle('authed', authed);
  elements.loginView.classList.toggle('hidden', authed);
  elements.workspace.classList.toggle('hidden', !authed || state.viewMode !== 'publish');
  elements.historyView?.classList.toggle('hidden', !authed || state.viewMode !== 'history');
  elements.editView?.classList.toggle('hidden', !authed || state.viewMode !== 'edit');
  elements.navPublish?.classList.toggle('active', state.viewMode === 'publish');
  elements.navHistory?.classList.toggle('active', state.viewMode !== 'publish');
  elements.logout.classList.toggle('hidden', !authed);
  elements.menuDivider.classList.toggle('hidden', !authed);
  elements.mobileLogoutBtn?.classList.toggle('hidden', !authed);
  elements.mobileMenuDivider?.classList.toggle('hidden', !authed);
}

function logout() {
  state.token = '';
  localStorage.removeItem('gallerySession');
  showWorkspace();
}

function localDateTimeParts(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  };
}

function createdAtValue() {
  const local = new Date(`${elements.date.value}T${elements.time.value || '00:00:00'}`);
  const offset = -local.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const pad = (value) => String(value).padStart(2, '0');
  const time = elements.time.value.length === 5 ? `${elements.time.value}:00` : elements.time.value;
  return `${elements.date.value}T${time}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

function syncNow() {
  if (state.batchId) return;
  const today = localDateTimeParts().date;
  if (elements.date.value !== today) elements.date.value = today;
}

function setDateMode(mode) {
  state.dateMode = mode;
  document.querySelector('#mode-now').classList.toggle('active', mode === 'now');
  document.querySelector('#mode-custom').classList.toggle('active', mode === 'custom');
  document.querySelector('#custom-date').classList.toggle('hidden', mode !== 'custom');
  if (mode === 'now') syncNow();
  updateSummary();
}

function batchId() {
  if (!state.batchId) {
    const timestamp = `${elements.date.value.replaceAll('-', '')}-${elements.time.value.replaceAll(':', '').padEnd(6, '0')}`;
    state.batchId = `${timestamp}-${crypto.randomUUID().slice(0, 4)}`;
  }
  return state.batchId;
}

function bytes(value) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function fileAlt(filename) {
  return filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || '图片';
}

function getRecentTags() {
  try {
    const list = JSON.parse(localStorage.getItem('galleryRecentTags') || '[]');
    if (Array.isArray(list) && list.length) return list.filter((t) => typeof t === 'string' && t.trim());
  } catch { /* ignore */ }
  return preview.includes('tags') ? ['生活切片', '夏日', '街拍', '胶片', '周末'] : [];
}

function rememberTags(tags) {
  if (preview.length) return;
  const merged = [...new Set([...tags, ...getRecentTags()])].slice(0, 8);
  localStorage.setItem('galleryRecentTags', JSON.stringify(merged));
}

function renderRecentTags() {
  if (!elements.recentTags) return;
  const available = getRecentTags().filter((tag) => !state.tags.includes(tag));
  elements.recentTags.replaceChildren(...available.map((tag) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-tag';
    btn.textContent = `＋ ${tag}`;
    btn.addEventListener('click', () => addTag(tag));
    return btn;
  }));
}

function renderTags() {
  elements.tags.replaceChildren(...state.tags.map((tag) => {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.append(document.createTextNode(tag));
    const remove = document.createElement('button');
    remove.type = 'button'; remove.textContent = '×'; remove.ariaLabel = `移除标签 ${tag}`;
    remove.addEventListener('click', () => { state.tags = state.tags.filter((item) => item !== tag); renderTags(); saveDraft(); });
    chip.append(remove);
    return chip;
  }));
  renderRecentTags();
}

function addTag(value) {
  const tag = value.trim();
  if (!tag || state.tags.includes(tag) || state.tags.length >= 20) return;
  const clean = tag.slice(0, 24);
  state.tags.push(clean);
  rememberTags([clean]);
  elements.tagInput.value = '';
  renderTags(); saveDraft();
}

function updateSummary() {
  const count = state.photos.length;
  const offline = state.connectionStatus === 'offline';
  elements.photoTotal.textContent = String(count).padStart(2, '0');
  elements.publishSummary.textContent = offline ? '网络未连接，等待恢复…' : count ? `准备发布 ${count} 张照片` : '尚未选择照片';
  elements.publishButton.disabled = !count || state.publishing || !elements.date.value || offline;
}

function revokePhoto(photo) {
  if (photo.preview) URL.revokeObjectURL(photo.preview);
}

function renderPhotos() {
  elements.photoList.replaceChildren(...state.photos.map((photo, index) => {
    const item = elements.photoTemplate.content.firstElementChild.cloneNode(true);
    item.dataset.id = photo.id;
    item.classList.toggle('uploading', photo.status === 'uploading');
    item.classList.toggle('uploaded', photo.status === 'uploaded');
    item.classList.toggle('failed', photo.status === 'failed');
    item.querySelector('img').src = photo.preview;
    item.querySelector('.photo-order').textContent = String(index + 1).padStart(2, '0');
    const alt = item.querySelector('.photo-alt');
    alt.value = photo.alt;
    alt.addEventListener('input', () => { photo.alt = alt.value; saveDraft(); });
    const statusText = photo.status === 'uploaded' ? ' · 已上传' : photo.status === 'failed' ? ` · 失败：${photo.error || '请重试'}` : photo.status === 'uploading' ? ' · 上传中' : ' · 等待上传';
    item.querySelector('.photo-meta').textContent = `${photo.file.name} · ${bytes(photo.file.size)}${statusText}`;
    item.querySelector('.progress-track span').style.width = `${photo.progress || 0}%`;
    item.querySelector('.move-up').disabled = index === 0 || state.publishing;
    item.querySelector('.move-down').disabled = index === state.photos.length - 1 || state.publishing;
    item.querySelector('.move-up').addEventListener('click', () => movePhoto(index, -1));
    item.querySelector('.move-down').addEventListener('click', () => movePhoto(index, 1));
    item.querySelector('.remove').disabled = state.publishing;
    item.querySelector('.remove').addEventListener('click', () => {
      revokePhoto(photo); state.photos.splice(index, 1); renderPhotos(); saveDraft();
    });
    return item;
  }));
  updateSummary();
  requestAnimationFrame(updatePhotoScrollNav);
}

function createMascotScroller(list, navSelector, trackSelector, mascotSelector, getCount) {
  let direction = 1;
  const update = () => {
    const nav = document.querySelector(navSelector);
    const track = document.querySelector(trackSelector);
    const mascot = document.querySelector(mascotSelector);
    if (!nav || !track || !mascot || !list) return;
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    const show = getCount() > 0 && maxScroll > 4;
    nav.classList.toggle('hidden', !show);
    if (!show) return;
    const maxOffset = Math.max(0, track.clientHeight - mascot.offsetHeight);
    const ratio = Math.min(1, Math.max(0, list.scrollTop / maxScroll));
    mascot.style.transform = `translateY(${Math.round(ratio * maxOffset)}px)`;
    if (list.scrollTop <= 2) direction = 1;
    else if (list.scrollTop >= maxScroll - 2) direction = -1;
  };
  const track = document.querySelector(trackSelector);
  const mascot = document.querySelector(mascotSelector);
  let dragStartY = 0;
  let dragStartScroll = 0;
  let dragMoved = false;
  let dragging = false;

  mascot?.addEventListener('pointerdown', (event) => {
    if (!track || !list) return;
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    if (maxScroll <= 4) return;
    dragging = true;
    dragMoved = false;
    dragStartY = event.clientY;
    dragStartScroll = list.scrollTop;
    mascot.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  mascot?.addEventListener('pointermove', (event) => {
    if (!dragging || !track || !list) return;
    const dy = event.clientY - dragStartY;
    if (Math.abs(dy) > 4) {
      dragMoved = true;
      mascot.classList.add('dragging');
      list.style.scrollBehavior = 'auto';
    }
    if (!dragMoved) return;
    const maxOffset = Math.max(1, track.clientHeight - mascot.offsetHeight);
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    list.scrollTop = Math.min(maxScroll, Math.max(0, dragStartScroll + (dy / maxOffset) * maxScroll));
  });
  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    mascot?.classList.remove('dragging');
    if (list) list.style.scrollBehavior = '';
    if (!dragMoved && list) {
      const step = Math.max(160, Math.round(list.clientHeight * 0.62));
      list.scrollBy({ top: direction * step, behavior: 'smooth' });
    }
    if (mascot?.hasPointerCapture(event.pointerId)) mascot.releasePointerCapture(event.pointerId);
  };
  mascot?.addEventListener('pointerup', endDrag);
  mascot?.addEventListener('pointercancel', endDrag);
  track?.addEventListener('click', (event) => {
    if (event.target.closest(mascotSelector) || !mascot || !list) return;
    const maxOffset = Math.max(1, track.clientHeight - mascot.offsetHeight);
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    if (maxScroll <= 4) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientY - rect.top - mascot.offsetHeight / 2) / maxOffset));
    list.scrollTo({ top: ratio * maxScroll, behavior: 'smooth' });
  });
  document.querySelector(navSelector)?.addEventListener('wheel', (event) => {
    if (!list) return;
    event.preventDefault();
    list.scrollTop += event.deltaY;
  }, { passive: false });
  list?.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  return update;
}

const updatePhotoScrollNav = createMascotScroller(
  elements.photoList, '#photo-scroll-nav', '#photo-scroll-track', '#photo-scroll-mascot', () => state.photos.length
);
const updateEditScrollNav = createMascotScroller(
  elements.editPhotoList, '#edit-scroll-nav', '#edit-scroll-track', '#edit-scroll-mascot', () => state.editingBatch?.images?.length || 0
);
const updateHistoryScrollNav = createMascotScroller(
  elements.historyList, '#history-scroll-nav', '#history-scroll-track', '#history-scroll-mascot', () => state.historyBatches?.length || 0
);

function movePhoto(index, direction) {
  const target = index + direction;
  if (target < 0 || target >= state.photos.length) return;
  [state.photos[index], state.photos[target]] = [state.photos[target], state.photos[index]];
  renderPhotos(); saveDraft();
}

function addFiles(fileList) {
  const supported = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
  const files = [...fileList].filter((file) => supported.has(file.type) && file.size <= 25 * 1024 * 1024);
  const remaining = Math.max(0, 100 - state.photos.length);
  files.slice(0, remaining).forEach((file) => state.photos.push({
    id: crypto.randomUUID(), file, preview: URL.createObjectURL(file), alt: fileAlt(file.name), progress: 0, status: 'pending', src: '', error: ''
  }));
  renderPhotos(); saveDraft();
  if (files.length !== fileList.length) setMessage(elements.publishMessage, '部分文件因格式不支持或超过 25MB，未被加入。');
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('snowsky-gallery-admin', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function persistDraft() {
  try {
    const db = await openDatabase();
    const transaction = db.transaction('drafts', 'readwrite');
    transaction.objectStore('drafts').put({
      batchId: state.batchId, date: elements.date.value, time: elements.time.value, description: elements.description.value, tags: state.tags,
      photos: state.photos.map(({ id, file, alt, src, status }) => ({ id, file, alt, src, status: status === 'uploaded' ? status : 'pending' }))
    }, 'current');
    await new Promise((resolve, reject) => { transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error); });
    db.close();
  } catch { /* 草稿写入失败时静默忽略 */ }
}

let saveTimer;
function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistDraft, 350);
}

async function restoreDraft() {
  try {
    const db = await openDatabase();
    const transaction = db.transaction('drafts', 'readonly');
    const request = transaction.objectStore('drafts').get('current');
    const draft = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    db.close();
    if (!draft) return;
    elements.date.value = draft.date || elements.date.value;
    elements.time.value = draft.time || elements.time.value;
    state.batchId = draft.batchId || '';
    elements.description.value = draft.description || '';
    elements.descriptionCount.textContent = elements.description.value.length;
    state.tags = draft.tags || [];
    state.photos = (draft.photos || []).map((photo) => ({ ...photo, preview: URL.createObjectURL(photo.file), progress: photo.status === 'uploaded' ? 100 : 0 }));
    renderTags(); renderPhotos();
  } catch { /* IndexedDB may be unavailable in private mode. */ }
}

async function clearDraft() {
  const db = await openDatabase();
  const transaction = db.transaction('drafts', 'readwrite');
  transaction.objectStore('drafts').delete('current');
  db.close();
}

function uploadToQiniu(photo, credentials) {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    data.append('token', credentials.token); data.append('key', credentials.key); data.append('file', photo.file);
    const request = new XMLHttpRequest();
    request.timeout = 120000;
    request.open('POST', credentials.uploadUrl);
    request.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable) return;
      photo.progress = Math.round(event.loaded / event.total * 100);
      const item = elements.photoList.querySelector(`[data-id="${photo.id}"]`);
      if (item) item.querySelector('.progress-track span').style.width = `${photo.progress}%`;
    });
    request.addEventListener('load', () => {
      if (request.status >= 200 && request.status < 300) return resolve(credentials.publicUrl);
      let detail = '';
      try { detail = JSON.parse(request.responseText).error || ''; } catch { detail = request.responseText?.slice(0, 120) || ''; }
      reject(new Error(`图片上传失败（${request.status}）${detail ? `：${detail}` : ''}`));
    });
    request.addEventListener('error', () => { if (!preview.length) markConnectionLost(); reject(new Error('图片上传时网络连接失败')); });
    request.addEventListener('timeout', () => { if (!preview.length) markConnectionLost(); reject(new Error('图片上传超时，请检查网络后重试')); });
    request.send(data);
  });
}

async function publish() {
  if (!state.photos.length || state.publishing) return;
  state.publishing = true; updateSummary(); setMessage(elements.publishMessage, '正在准备上传…', true);
  const id = batchId();
  try {
    for (let index = 0; index < state.photos.length; index += 1) {
      const photo = state.photos[index];
      if (photo.status === 'uploaded' && photo.src) continue;
      photo.status = 'uploading'; photo.progress = 1; photo.error = ''; renderPhotos();
      setMessage(elements.publishMessage, `正在上传第 ${index + 1} / ${state.photos.length} 张…`, true);
      const credentials = await api('/uploads/token', {
        method: 'POST', body: JSON.stringify({ batchId: id, filename: photo.file.name, mime: photo.file.type, size: photo.file.size })
      });
      photo.src = await uploadToQiniu(photo, credentials);
      photo.status = 'uploaded'; photo.progress = 100; renderPhotos(); await persistDraft();
    }
    setMessage(elements.publishMessage, '照片上传完成，正在更新博客…', true);
    const result = await api('/batches', {
      method: 'POST',
      body: JSON.stringify({
        id, createdAt: createdAtValue(), description: elements.description.value, tags: state.tags,
        images: state.photos.map((photo) => ({ src: photo.src, alt: photo.alt || '图片' }))
      })
    });
    if (result.batch && Array.isArray(state.historyBatches)) {
      state.historyBatches = [result.batch, ...state.historyBatches.filter((item) => item.id !== result.batch.id)]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }
    const commit = result.deployment?.commit ? result.deployment.commit.slice(0, 7) : '';
    setMessage(elements.publishMessage);
    showFloatingNotice('发布成功', commit ? `批次 ${commit} 已同步到图片集` : '照片已同步到图片集', 'success');
    elements.workspace.classList.remove('show-details');
    state.photos.forEach(revokePhoto); state.photos = []; state.tags = []; state.batchId = ''; elements.description.value = '';
    elements.descriptionCount.textContent = '0'; renderTags(); renderPhotos(); await clearDraft();
  } catch (error) {
    const failed = state.photos.find((photo) => photo.status === 'uploading');
    if (failed) { failed.status = 'failed'; failed.error = error.message; renderPhotos(); }
    setMessage(elements.publishMessage, error.message);
    await persistDraft();
  } finally {
    state.publishing = false; updateSummary();
  }
}

elements.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!normalizedApiUrl()) { elements.settingsDialog.showModal(); setMessage(elements.settingsMessage, '请先填写服务地址'); return; }
  setMessage(elements.loginMessage, '正在登录…', true);
  try {
    const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ password: elements.password.value }) });
    noticeShown = false; state.token = result.token; saveSession(state.token, result.expiresIn); elements.password.value = ''; setMessage(elements.loginMessage); showWorkspace();
    setTimeout(() => autoCheckForUpdates(), 800); updateCheckedAfterOnline = true;
  } catch (error) { setMessage(elements.loginMessage, error.message); }
});

function setMenuOpen(open) {
  elements.avatarMenu.classList.toggle('open', open);
  elements.avatarMenu.querySelector('.menu-items')?.setAttribute('aria-hidden', String(!open));
  elements.avatarButton.setAttribute('aria-expanded', String(open));
  const chevron = document.querySelector('#menu-chevron');
  if (chevron) chevron.title = open ? '收起菜单' : '展开菜单';
}

function isMobileLayout() {
  return window.innerWidth <= 780;
}

function setMobileMenuOpen(open) {
  if (!elements.mobileAvatarMenu) return;
  elements.mobileAvatarMenu.classList.toggle('open', open);
  elements.mobileAvatarMenu.querySelector('.menu-items')?.setAttribute('aria-hidden', String(!open));
  elements.mobileAvatarBtn?.setAttribute('aria-expanded', String(open));
}

function toggleMenu(event) {
  event.stopPropagation();
  setMenuOpen(!elements.avatarMenu.classList.contains('open'));
}

function toggleMobileMenu(event) {
  event.stopPropagation();
  setMobileMenuOpen(!elements.mobileAvatarMenu.classList.contains('open'));
}

elements.avatarButton.addEventListener('click', toggleMenu);
document.querySelector('#menu-chevron')?.addEventListener('click', toggleMenu);
elements.mobileAvatarBtn?.addEventListener('click', toggleMobileMenu);
document.querySelector('#mobile-menu-chevron')?.addEventListener('click', toggleMobileMenu);
elements.mobileSettingsBtn?.addEventListener('click', () => { setMobileMenuOpen(false); elements.settingsButton.click(); });
elements.mobileLogoutBtn?.addEventListener('click', () => { setMobileMenuOpen(false); logout(); });
document.querySelector('#mobile-login-settings')?.addEventListener('click', () => elements.settingsButton.click());
document.addEventListener('click', (event) => {
  if (elements.mobileAvatarMenu?.classList.contains('open') && !event.target.closest('.mobile-avatar-wrap')) setMobileMenuOpen(false);
});

let touchStartX = 0;
let touchStartY = 0;
let touchStartTarget = null;
let historyRightTarget = 'publish';
document.addEventListener('touchstart', (event) => {
  if (!isMobileLayout() || event.touches.length !== 1) return;
  const tag = event.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') { touchStartX = 0; touchStartTarget = null; return; }
  touchStartX = event.touches[0].clientX;
  touchStartY = event.touches[0].clientY;
  touchStartTarget = event.target;
}, { passive: true });
document.addEventListener('touchend', (event) => {
  if (!isMobileLayout() || !touchStartX || event.changedTouches.length !== 1) return;
  const dx = event.changedTouches[0].clientX - touchStartX;
  const dy = event.changedTouches[0].clientY - touchStartY;
  const startTarget = touchStartTarget;
  touchStartX = 0;
  touchStartTarget = null;
  if (state.token && (state.viewMode === 'publish' || state.viewMode === 'edit') && Math.abs(dy) >= 48 && Math.abs(dy) > Math.abs(dx) * 1.3) {
    const container = state.viewMode === 'publish' ? elements.workspace : elements.editView;
    const details = container?.querySelector('.details-panel');
    if (dy < 0 && !container?.classList.contains('show-details')) {
      container?.classList.add('show-details');
    } else if (dy > 0 && container?.classList.contains('show-details') && (!details || details.scrollTop <= 4)) {
      container?.classList.remove('show-details');
    }
    return;
  }
  if (state.token && Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(dy) * 1.35) {
    if (state.viewMode === 'publish' && dx < 0 && !startTarget?.closest('#photo-list')) {
      setViewMode('history');
    } else if (state.viewMode === 'history' && dx > 0) {
      if (startTarget?.closest('.history-card.swiped')) return;
      setViewMode('publish');
    } else if (state.viewMode === 'history' && dx < 0) {
      if (startTarget?.closest('.history-card') || !state.editingBatch) return;
      setViewMode('edit');
    } else if (state.viewMode === 'edit' && dx > 0 && !startTarget?.closest('#edit-photo-list')) {
      setViewMode('history');
    }
  }
}, { passive: true });
document.querySelector('#mobile-to-details')?.addEventListener('click', () => elements.workspace.classList.add('show-details'));
document.querySelector('#mobile-to-photos')?.addEventListener('click', () => elements.workspace.classList.remove('show-details'));
document.querySelector('#edit-to-details')?.addEventListener('click', () => elements.editView?.classList.add('show-details'));
document.querySelector('#edit-to-photos')?.addEventListener('click', () => elements.editView?.classList.remove('show-details'));

function thumbUrl(src, width = 480) {
  if (!/^https:\/\//i.test(src) || /\.gif(?:$|\?)/i.test(src) || /(?:\?|&)imageView2\//i.test(src)) return src;
  try {
    if (!new URL(src).pathname.startsWith('/gallery/')) return src;
    return `${src}${src.includes('?') ? '&' : '?'}imageView2/2/w/${width}/q/78/format/webp/ignore-error/1`;
  } catch {
    return src;
  }
}

const expandedHistoryYears = new Set();
const expandedHistoryMonths = new Set();

function setViewMode(mode) {
  state.viewMode = mode;
  showWorkspace();
  if (mode === 'history') {
    if (!state.historyBatches) loadHistoryBatches();
    else renderHistory();
    requestAnimationFrame(updateHistoryScrollNav);
  } else if (mode === 'edit') {
    requestAnimationFrame(updateEditScrollNav);
  }
}

async function loadHistoryBatches(force = false) {
  if (state.historyLoading) return;
  if (preview.length) { renderHistory(); return; }
  if (!force && state.historyBatches) { renderHistory(); return; }
  state.historyLoading = true;
  if (elements.historyRefresh) elements.historyRefresh.disabled = true;
  try {
    const result = await api('/batches');
    state.historyBatches = Array.isArray(result.batches) ? result.batches : [];
    renderHistory();
  } catch (error) {
    showFloatingNotice('读取失败', error?.message || String(error || '无法读取历史批次'), 'danger');
  } finally {
    state.historyLoading = false;
    if (elements.historyRefresh) elements.historyRefresh.disabled = false;
  }
}

function createHistoryCard(batch, dayTotals, dayIndex) {
  const card = elements.historyCardTemplate.content.firstElementChild.cloneNode(true);
  const cover = card.querySelector('.history-cover');
  const coverImg = cover.querySelector('img');
  const countBadge = cover.querySelector('.history-count');
  const imgs = batch.images || [];
  coverImg.src = thumbUrl(imgs[0]?.src || '', 320);
  countBadge.textContent = `${imgs.length} 张`;

  if (imgs.length > 1) {
    let coverIndex = 0;
    let hoverTimer = null;
    const showCover = (idx, active = true) => {
      coverIndex = (idx + imgs.length) % imgs.length;
      coverImg.src = thumbUrl(imgs[coverIndex].src, 320);
      countBadge.textContent = active ? `${coverIndex + 1}/${imgs.length}` : `${imgs.length} 张`;
    };
    const startAuto = () => {
      clearInterval(hoverTimer);
      hoverTimer = setInterval(() => showCover(coverIndex + 1, true), 1100);
    };
    cover.addEventListener('mouseenter', () => {
      countBadge.textContent = `${coverIndex + 1}/${imgs.length}`;
      startAuto();
    });
    cover.addEventListener('mouseleave', () => {
      clearInterval(hoverTimer);
      hoverTimer = null;
      showCover(0, false);
    });
    cover.addEventListener('wheel', (event) => {
      event.preventDefault();
      event.stopPropagation();
      showCover(coverIndex + (event.deltaY >= 0 ? 1 : -1), true);
      startAuto();
    }, { passive: false });
    let tapStartX = 0;
    let tapStartY = 0;
    let coverTouchAt = 0;
    cover.addEventListener('touchstart', (event) => {
      if (!isMobileLayout() || event.touches.length !== 1) return;
      tapStartX = event.touches[0].clientX;
      tapStartY = event.touches[0].clientY;
    }, { passive: true });
    cover.addEventListener('touchend', (event) => {
      if (!isMobileLayout() || event.changedTouches.length !== 1) return;
      const dx = event.changedTouches[0].clientX - tapStartX;
      const dy = event.changedTouches[0].clientY - tapStartY;
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && !card.classList.contains('swiped')) {
        coverTouchAt = Date.now();
        event.stopPropagation();
        showCover(coverIndex + 1, true);
      }
    }, { passive: true });
    cover.addEventListener('click', (event) => {
      if (!isMobileLayout() || card.classList.contains('swiped')) return;
      if (Date.now() - coverTouchAt < 500) return;
      event.stopPropagation();
      showCover(coverIndex + 1, true);
    });
  }
  const raw = String(batch.createdAt || '');
  const day = raw.slice(0, 10);
  const seq = (dayIndex.get(day) || 0) + 1;
  dayIndex.set(day, seq);
  const dayPrefix = dayTotals.get(day) > 1 ? ` · #${String(seq).padStart(2, '0')}` : '';
  card.querySelector('.history-date').textContent = `${day.replace(/-/g, '.')}${dayPrefix}`;
  card.querySelector('.history-desc').textContent = batch.description || '暂无描述';
  const tagsEl = card.querySelector('.history-tags');
  (batch.tags || []).slice(0, 3).forEach((tag) => {
    const span = document.createElement('span');
    span.className = 'history-tag';
    span.textContent = `#${tag}`;
    tagsEl.appendChild(span);
  });
  card.querySelector('.history-btn.edit').addEventListener('click', () => openEditBatch(batch.id));
  const bindConfirmDelete = (btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.textContent = '确认';
        setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.textContent = '删除'; } }, 3000);
        return;
      }
      deleteBatchById(batch.id);
    });
  };
  bindConfirmDelete(card.querySelector('.history-btn.delete'));
  bindConfirmDelete(card.querySelector('.history-swipe-delete'));

  let cardStartX = 0;
  let cardStartY = 0;
  let cardMoved = false;
  let lastTapAt = 0;
  const inner = card.querySelector('.history-card-inner');
  inner.addEventListener('touchstart', (event) => {
    if (!isMobileLayout() || event.touches.length !== 1) return;
    cardStartX = event.touches[0].clientX;
    cardStartY = event.touches[0].clientY;
    cardMoved = false;
  }, { passive: true });
  inner.addEventListener('touchmove', (event) => {
    if (!isMobileLayout() || !cardStartX || event.touches.length !== 1) return;
    const dx = event.touches[0].clientX - cardStartX;
    const dy = event.touches[0].clientY - cardStartY;
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) cardMoved = true;
  }, { passive: true });
  inner.addEventListener('touchend', (event) => {
    if (!isMobileLayout() || !cardStartX || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - cardStartX;
    const dy = event.changedTouches[0].clientY - cardStartY;
    cardStartX = 0;
    if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        elements.historyList.querySelectorAll('.history-card.swiped').forEach((el) => { if (el !== card) el.classList.remove('swiped'); });
        card.classList.add('swiped');
      } else {
        card.classList.remove('swiped');
      }
      return;
    }
    if (!cardMoved) {
      if (card.classList.contains('swiped')) { card.classList.remove('swiped'); return; }
      if (event.target.closest('.history-cover')) return;
      const now = Date.now();
      if (now - lastTapAt < 320) {
        lastTapAt = 0;
        openEditBatch(batch.id);
      } else {
        lastTapAt = now;
      }
    }
  }, { passive: true });
  inner.addEventListener('dblclick', (event) => {
    if (isMobileLayout() && !card.classList.contains('swiped') && !event.target.closest('.history-cover')) openEditBatch(batch.id);
  });
  return card;
}

function renderHistory() {
  const batches = state.historyBatches || [];
  const batchPhotoCount = (batch) => (Array.isArray(batch?.images) ? batch.images.length : 0);
  const totalPhotos = batches.reduce((sum, b) => sum + batchPhotoCount(b), 0);
  if (elements.historyTotal) elements.historyTotal.textContent = String(totalPhotos).padStart(2, '0');
  elements.historyEmpty?.classList.toggle('hidden', batches.length > 0);
  if (!elements.historyList || !elements.historyCardTemplate) return;
  if (!batches.length) {
    elements.historyList.replaceChildren();
    requestAnimationFrame(updateHistoryScrollNav);
    return;
  }

  if (!expandedHistoryYears.size) expandedHistoryYears.add(String(batches[0].createdAt || '').slice(0, 4));
  if (!expandedHistoryMonths.size) expandedHistoryMonths.add(String(batches[0].createdAt || '').slice(0, 7));

  const dayTotals = new Map();
  const years = new Map();
  batches.forEach((b) => {
    const raw = String(b.createdAt || '');
    const day = raw.slice(0, 10);
    const year = raw.slice(0, 4);
    const month = raw.slice(0, 7);
    dayTotals.set(day, (dayTotals.get(day) || 0) + 1);
    if (!years.has(year)) years.set(year, new Map());
    const months = years.get(year);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(b);
  });

  const dayIndex = new Map();
  elements.historyList.replaceChildren(...[...years.entries()].map(([year, months]) => {
    const yearDetails = document.createElement('details');
    yearDetails.className = 'history-year';
    yearDetails.open = expandedHistoryYears.has(year);
    const yearCount = [...months.values()].reduce(
      (sum, list) => sum + list.reduce((batchSum, b) => batchSum + batchPhotoCount(b), 0),
      0
    );
    const yearSummary = document.createElement('summary');
    yearSummary.className = 'history-year-summary';
    yearSummary.innerHTML = `<span class="history-year-label">${year} 年<span class="history-group-count">${String(yearCount).padStart(2, '0')}</span></span>`;
    yearDetails.appendChild(yearSummary);
    yearDetails.addEventListener('toggle', () => {
      if (yearDetails.open) expandedHistoryYears.add(year);
      else expandedHistoryYears.delete(year);
      requestAnimationFrame(updateHistoryScrollNav);
    });

    months.forEach((monthBatches, yearMonth) => {
      const monthDetails = document.createElement('details');
      monthDetails.className = 'history-month';
      monthDetails.open = expandedHistoryMonths.has(yearMonth);
      const monthNum = Number(yearMonth.slice(5, 7));
      const monthCount = monthBatches.reduce((sum, b) => sum + batchPhotoCount(b), 0);
      const monthSummary = document.createElement('summary');
      monthSummary.className = 'history-month-summary';
      monthSummary.innerHTML = `<span class="history-month-label">${monthNum} 月<span class="history-group-count">${String(monthCount).padStart(2, '0')}</span></span>`;
      const grid = document.createElement('div');
      grid.className = 'history-month-grid';
      const populateGrid = () => {
        if (grid.childElementCount) return;
        grid.replaceChildren(...monthBatches.map((batch) => createHistoryCard(batch, dayTotals, dayIndex)));
      };
      if (monthDetails.open) populateGrid();
      monthDetails.addEventListener('toggle', () => {
        if (monthDetails.open) {
          expandedHistoryMonths.add(yearMonth);
          populateGrid();
        } else {
          expandedHistoryMonths.delete(yearMonth);
        }
        requestAnimationFrame(updateHistoryScrollNav);
      });
      monthDetails.append(monthSummary, grid);
      yearDetails.appendChild(monthDetails);
    });
    return yearDetails;
  }));
  requestAnimationFrame(updateHistoryScrollNav);
}

function isEditDirty() {
  if (!state.editingBatch || !state.editingOriginal) return false;
  return JSON.stringify(state.editingBatch) !== JSON.stringify(state.editingOriginal);
}

function updateEditSummary() {
  const b = state.editingBatch;
  if (!b) return;
  if (elements.editPhotoTotal) elements.editPhotoTotal.textContent = String(b.images.length).padStart(2, '0');
  if (elements.editDescriptionCount) elements.editDescriptionCount.textContent = String(b.description.length);
  const dirty = isEditDirty();
  if (elements.editSaveButton) elements.editSaveButton.disabled = state.editSaving || !dirty;
  if (elements.editSaveSummary) {
    if (state.editSaving) elements.editSaveSummary.textContent = '正在同步修改…';
    else if (!b.images.length) elements.editSaveSummary.textContent = '保存将删除整批照片';
    else if (dirty) elements.editSaveSummary.textContent = `保留 ${b.images.length} 张 · 点击同步到博客`;
    else elements.editSaveSummary.textContent = '暂无改动';
  }
}

function renderEditTags() {
  if (!elements.editTags || !state.editingBatch) return;
  elements.editTags.replaceChildren(...state.editingBatch.tags.map((tag, index) => {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.textContent = tag;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '×';
    btn.setAttribute('aria-label', `删除标签 ${tag}`);
    btn.addEventListener('click', () => {
      state.editingBatch.tags.splice(index, 1);
      renderEditTags();
      updateEditSummary();
    });
    chip.appendChild(btn);
    return chip;
  }));
}

function renderEditPhotos() {
  if (!elements.editPhotoList || !elements.editPhotoTemplate || !state.editingBatch) return;
  elements.editPhotoList.replaceChildren(...state.editingBatch.images.map((image, index) => {
    const item = elements.editPhotoTemplate.content.firstElementChild.cloneNode(true);
    item.querySelector('img').src = image.preview || thumbUrl(image.src, 480);
    item.querySelector('.photo-order').textContent = String(index + 1).padStart(2, '0');
    const alt = item.querySelector('.photo-alt');
    alt.value = image.alt || '';
    alt.addEventListener('input', () => {
      image.alt = alt.value;
      updateEditSummary();
    });
    item.querySelector('.remove').addEventListener('click', () => {
      if (image.preview?.startsWith('blob:')) URL.revokeObjectURL(image.preview);
      state.editingBatch.images.splice(index, 1);
      renderEditPhotos();
      updateEditSummary();
    });
    return item;
  }));
  requestAnimationFrame(updateEditScrollNav);
}

function addEditFiles(fileList) {
  if (!state.editingBatch || state.editSaving) return;
  const supported = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
  const files = [...fileList].filter((file) => supported.has(file.type) && file.size <= 25 * 1024 * 1024);
  const remaining = Math.max(0, 100 - state.editingBatch.images.length);
  files.slice(0, remaining).forEach((file) => state.editingBatch.images.push({
    file, preview: URL.createObjectURL(file), alt: fileAlt(file.name), src: '', isNew: true
  }));
  renderEditPhotos();
  updateEditSummary();
}

function openEditBatch(id) {
  const source = (state.historyBatches || []).find((item) => item.id === id);
  if (!source) return;
  state.editingOriginal = structuredClone(source);
  state.editingBatch = structuredClone(source);
  elements.editView?.classList.remove('show-details');
  if (elements.editDate) elements.editDate.value = String(source.createdAt || '').slice(0, 10);
  if (elements.editDescription) elements.editDescription.value = source.description || '';
  renderEditTags();
  renderEditPhotos();
  updateEditSummary();
  setViewMode('edit');
}

async function saveEditBatch() {
  const b = state.editingBatch;
  if (!b || state.editSaving || !isEditDirty()) return;
  const origDate = String(state.editingOriginal.createdAt || '');
  const timeSuffix = origDate.slice(10) || 'T12:00:00+08:00';
  const nextCreatedAt = `${elements.editDate.value}${timeSuffix}`;
  state.editSaving = true;
  updateEditSummary();
  try {
    if (preview.length) {
      if (!b.images.length) {
        state.historyBatches = state.historyBatches.filter((item) => item.id !== b.id);
        showFloatingNotice('批次已删除', '演示模式已同步移除', 'success');
      } else {
        const cleanImages = b.images.map((img) => ({ src: img.src || img.preview, alt: img.alt || '图片' }));
        const updated = { ...b, createdAt: nextCreatedAt, images: cleanImages };
        const idx = state.historyBatches.findIndex((item) => item.id === b.id);
        if (idx !== -1) state.historyBatches[idx] = updated;
        state.historyBatches.sort((a, b2) => String(b2.createdAt || '').localeCompare(String(a.createdAt || '')));
        showFloatingNotice('修改已同步', '演示模式已保存更新', 'success');
      }
      state.editingBatch = null;
      state.editingOriginal = null;
      historyRightTarget = 'publish';
      setViewMode('history');
      return;
    }
    const pendingUploads = b.images.filter((img) => img.isNew && img.file && !img.src);
    for (let i = 0; i < pendingUploads.length; i += 1) {
      const img = pendingUploads[i];
      if (elements.editSaveSummary) elements.editSaveSummary.textContent = `正在上传新增第 ${i + 1} / ${pendingUploads.length} 张…`;
      const credentials = await api('/uploads/token', {
        method: 'POST', body: JSON.stringify({ batchId: b.id, filename: img.file.name, mime: img.file.type, size: img.file.size })
      });
      img.src = await uploadToQiniu({ file: img.file }, credentials);
      delete img.isNew;
    }
    const cleanImages = b.images.map((img) => ({ src: img.src, alt: String(img.alt || '').trim().slice(0, 200) || '图片' }));
    const result = await api(`/batches/${encodeURIComponent(b.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        createdAt: nextCreatedAt,
        description: b.description,
        tags: b.tags,
        images: cleanImages
      })
    });
    if (result.deleted) {
      state.historyBatches = (state.historyBatches || []).filter((item) => item.id !== b.id);
      showFloatingNotice('批次已删除', '照片已从博客图片集移除', 'success');
    } else if (result.batch) {
      const idx = (state.historyBatches || []).findIndex((item) => item.id === b.id);
      if (idx !== -1) state.historyBatches[idx] = result.batch;
      state.historyBatches?.sort((a, b2) => String(b2.createdAt || '').localeCompare(String(a.createdAt || '')));
      showFloatingNotice('修改已同步', '已提交到博客图片集', 'success');
    }
    state.editingBatch = null;
    state.editingOriginal = null;
    historyRightTarget = 'publish';
    setViewMode('history');
  } catch (error) {
    showFloatingNotice('保存失败', error?.message || String(error || '请稍后重试'), 'danger');
  } finally {
    state.editSaving = false;
    updateEditSummary();
  }
}

async function deleteBatchById(id) {
  try {
    if (!preview.length) {
      await api(`/batches/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    state.historyBatches = (state.historyBatches || []).filter((item) => item.id !== id);
    showFloatingNotice('批次已删除', '已从博客图片集移除', 'success');
    if (state.viewMode === 'edit') {
      state.editingBatch = null;
      state.editingOriginal = null;
      historyRightTarget = 'publish';
      setViewMode('history');
    } else renderHistory();
  } catch (error) {
    showFloatingNotice('删除失败', error?.message || String(error || '请稍后重试'), 'danger');
  }
}

elements.navPublish?.addEventListener('click', () => { historyRightTarget = 'publish'; setViewMode('publish'); });
elements.navHistory?.addEventListener('click', () => { historyRightTarget = 'publish'; setViewMode('history'); });
elements.historyRefresh?.addEventListener('click', () => loadHistoryBatches(true));
elements.editBack?.addEventListener('click', () => { historyRightTarget = 'publish'; setViewMode('history'); });
elements.editAddMore?.addEventListener('click', () => elements.editFileInput?.click());
elements.editFileInput?.addEventListener('change', () => { addEditFiles(elements.editFileInput.files); elements.editFileInput.value = ''; });
elements.editDate?.addEventListener('change', () => {
  if (!state.editingBatch) return;
  const timeSuffix = String(state.editingOriginal?.createdAt || '').slice(10) || 'T12:00:00+08:00';
  state.editingBatch.createdAt = `${elements.editDate.value}${timeSuffix}`;
  updateEditSummary();
});
elements.editDescription?.addEventListener('input', () => {
  if (!state.editingBatch) return;
  state.editingBatch.description = elements.editDescription.value;
  updateEditSummary();
});
elements.editTagInput?.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ',' || event.key === '，') && state.editingBatch) {
    event.preventDefault();
    const val = elements.editTagInput.value.trim().slice(0, 24);
    elements.editTagInput.value = '';
    if (val && !state.editingBatch.tags.includes(val) && state.editingBatch.tags.length < 20) {
      state.editingBatch.tags.push(val);
      renderEditTags();
      updateEditSummary();
    }
  }
});
elements.editSaveButton?.addEventListener('click', saveEditBatch);
elements.editDeleteBatch?.addEventListener('click', () => {
  if (!state.editingBatch) return;
  const btn = elements.editDeleteBatch;
  if (btn.dataset.confirm !== '1') {
    btn.dataset.confirm = '1';
    btn.textContent = '确定删除';
    setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.textContent = '删除整批'; } }, 3000);
    return;
  }
  btn.dataset.confirm = '';
  btn.textContent = '删除整批';
  deleteBatchById(state.editingBatch.id);
});
document.addEventListener('click', (event) => {
  if (elements.avatarMenu.classList.contains('open') && !event.target.closest('.avatar-menu-wrap')) setMenuOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && elements.avatarMenu.classList.contains('open')) setMenuOpen(false);
});
elements.settingsButton.addEventListener('click', () => { setMenuOpen(false); elements.apiUrl.value = state.apiUrl; setMessage(elements.settingsMessage); renderTokenExpiry(); elements.settingsDialog.showModal(); });
elements.testApi.addEventListener('click', () => { state.apiUrl = elements.apiUrl.value; checkConnection(true); });
elements.saveSettings.addEventListener('click', async () => {
  state.apiUrl = elements.apiUrl.value.trim(); localStorage.setItem('galleryApiUrl', state.apiUrl);
  if (await checkConnection(true)) setTimeout(() => elements.settingsDialog.close(), 500);
});
elements.logout.addEventListener('click', () => { setMenuOpen(false); logout(); });
elements.updateButton.addEventListener('click', installAvailableUpdate);
elements.description.addEventListener('input', () => { elements.descriptionCount.textContent = elements.description.value.length; saveDraft(); });
[elements.date].forEach((input) => input.addEventListener('change', () => { state.batchId = ''; updateSummary(); saveDraft(); }));
elements.tagInput.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addTag(elements.tagInput.value); } });
elements.tagInput.addEventListener('blur', () => addTag(elements.tagInput.value));
elements.dropZone.addEventListener('click', () => elements.fileInput.click());
elements.addMore.addEventListener('click', () => elements.fileInput.click());
elements.fileInput.addEventListener('change', () => { addFiles(elements.fileInput.files); elements.fileInput.value = ''; });
['dragenter', 'dragover'].forEach((name) => elements.dropZone.addEventListener(name, (event) => { event.preventDefault(); elements.dropZone.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((name) => elements.dropZone.addEventListener(name, (event) => { event.preventDefault(); elements.dropZone.classList.remove('dragging'); }));
elements.dropZone.addEventListener('drop', (event) => addFiles(event.dataTransfer.files));
elements.publishButton.addEventListener('click', publish);
document.querySelector('#mode-now').addEventListener('click', () => setDateMode('now'));
document.querySelector('#mode-custom').addEventListener('click', () => setDateMode('custom'));

const now = localDateTimeParts(); elements.date.value = now.date; elements.time.value = now.time;
elements.apiUrl.value = state.apiUrl; showWorkspace(); if (!preview.length) restoreDraft(); loadAppVersion();
let updateCheckedAfterOnline = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let reconnecting = false;

function stopReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
}

function scheduleReconnect() {
  if (preview.length || document.hidden || !normalizedApiUrl() || state.connectionStatus !== 'offline') return;
  if (reconnectTimer) return;
  const delay = reconnectAttempts < 20 ? 3000 : 10000;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    reconnectAttempts += 1;
    autoReconnect();
  }, delay);
}

async function autoReconnect() {
  if (reconnecting || !normalizedApiUrl() || preview.length) return;
  reconnecting = true;
  stopReconnect();
  try {
    const online = await checkConnection();
    if (online) {
      reconnectAttempts = 0;
      if (state.token && !updateCheckedAfterOnline) {
        updateCheckedAfterOnline = true;
        setTimeout(() => autoCheckForUpdates(true), 800);
      }
    } else {
      scheduleReconnect();
    }
  } finally {
    reconnecting = false;
  }
}

window.addEventListener('offline', () => { if (!preview.length) markConnectionLost(); });
window.addEventListener('online', () => { if (!preview.length) autoReconnect(); });
window.addEventListener('focus', () => {
  if (preview.length) return;
  if (state.connectionStatus === 'offline' || Date.now() - lastHealthCheckAt > 5000) autoReconnect();
});
document.addEventListener('visibilitychange', () => {
  if (preview.length) return;
  if (document.hidden) { stopReconnect(); return; }
  if (state.connectionStatus === 'offline' || Date.now() - lastHealthCheckAt > 5000) autoReconnect();
});

if (!isAndroid() && '__TAURI_INTERNALS__' in window && !preview.length) {
  let lastSystemProxy = null;
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const proxyEnabled = await invoke('get_system_proxy_enabled');
      if (proxyEnabled === null) return;
      if (lastSystemProxy !== null && proxyEnabled !== lastSystemProxy) autoReconnect();
      lastSystemProxy = proxyEnabled;
    } catch { /* ignore */ }
  }, 2000);
}
document.documentElement.classList.toggle('desktop-window', !isAndroid() && ('__TAURI_INTERNALS__' in window || import.meta.env.DEV));
document.querySelector('#win-min')?.addEventListener('click', () => { try { getCurrentWindow().minimize(); } catch { /* 浏览器预览忽略 */ } });
document.querySelector('#win-close')?.addEventListener('click', () => { try { getCurrentWindow().close(); } catch { /* 浏览器预览忽略 */ } });
if (!preview.length) autoReconnect();
setInterval(() => { if (elements.connection.classList.contains('online')) autoCheckForUpdates(); }, UPDATE_INTERVAL_MS);

if (preview.length) {
  state.token = 'preview';
  const makeSvg = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300"><rect width="240" height="300" fill="${c}"/><circle cx="120" cy="130" r="44" fill="#fff" opacity=".35"/></svg>`)}`;
  state.historyBatches = [
    {
      id: '20261127-110752-019c',
      createdAt: '2026-11-27T11:07:52+08:00',
      description: '周五午后路边的光影，顺手拍了几张留念。',
      tags: ['日常', '光影'],
      images: ['#b9adff', '#ffcd5d', '#ff8cb3', '#69c8a7', '#9bb7ff', '#f4a261'].map((c, i) => ({
        src: makeSvg(c), alt: `路边光影 0${i + 1}`
      }))
    },
    {
      id: '20261127-184510-7b21',
      createdAt: '2026-11-27T18:45:10+08:00',
      description: '秒速5厘米樱花电车截图合集。',
      tags: ['秒5'],
      images: ['#ff8cb3', '#c7b8ff', '#ffd97d'].map((c, i) => ({
        src: makeSvg(c), alt: `秒速5厘米 0${i + 1}`
      }))
    },
    {
      id: '20261114-152000-4a12',
      createdAt: '2026-11-14T15:20:00+08:00',
      description: '银杏落叶铺满街道的下午。',
      tags: ['日常', '秋色'],
      images: ['#ffcd5d', '#f4a261', '#ffd97d', '#f7b781'].map((c, i) => ({
        src: makeSvg(c), alt: `银杏秋色 0${i + 1}`
      }))
    },
    {
      id: '20261022-193000-9c31',
      createdAt: '2026-10-22T19:30:00+08:00',
      description: '晚自习回来的路灯和微风。',
      tags: ['日常'],
      images: ['#9bb7ff', '#b9adff', '#b0c7ff'].map((c, i) => ({
        src: makeSvg(c), alt: `夜色路灯 0${i + 1}`
      }))
    },
    {
      id: '20261015-101200-2d44',
      createdAt: '2026-10-15T10:12:00+08:00',
      description: '新收集的一组动漫头像备用。',
      tags: ['头像', 'ZZZ'],
      images: ['#ffa6c5', '#c7b8ff', '#83d4b8', '#ffcd5d', '#9bb7ff'].map((c, i) => ({
        src: makeSvg(c), alt: `ZZZ头像 0${i + 1}`
      }))
    },
    {
      id: '20261003-164000-8e55',
      createdAt: '2026-10-03T16:40:00+08:00',
      description: '国庆假期海边日落随拍。',
      tags: ['风景', '日落'],
      images: ['#f7b781', '#ff8cb3', '#ffcd5d'].map((c, i) => ({
        src: makeSvg(c), alt: `海边日落 0${i + 1}`
      }))
    },
    {
      id: '20260930-221922-51ec',
      createdAt: '2026-09-30T22:19:22+08:00',
      description: '头像图片备选集。',
      tags: ['头像'],
      images: ['#69c8a7', '#9bb7ff', '#f4a261', '#ffa6c5'].map((c, i) => ({
        src: makeSvg(c), alt: `头像 0${i + 1}`
      }))
    },
    {
      id: '20260918-094500-3e10',
      createdAt: '2026-09-18T09:45:00+08:00',
      description: '秋季晴空与晚霞记录。',
      tags: ['日常', '风景'],
      images: ['#f7b781', '#b0c7ff'].map((c, i) => ({
        src: makeSvg(c), alt: `晚霞 0${i + 1}`
      }))
    },
    {
      id: '20260809-141500-6f77',
      createdAt: '2026-08-09T14:15:00+08:00',
      description: '盛夏的云朵与冰镇汽水。',
      tags: ['夏日', '日常'],
      images: ['#83d4b8', '#b0c7ff', '#ffd97d'].map((c, i) => ({
        src: makeSvg(c), alt: `盛夏云朵 0${i + 1}`
      }))
    },
    {
      id: '20251224-203000-1a88',
      createdAt: '2025-12-24T20:30:00+08:00',
      description: '去年冬夜的圣诞树与街景。',
      tags: ['冬日', '纪念'],
      images: ['#69c8a7', '#ff8cb3', '#ffcd5d', '#b9adff'].map((c, i) => ({
        src: makeSvg(c), alt: `冬夜街景 0${i + 1}`
      }))
    }
  ];
  const mode = preview.find((item) => item in previewDays);
  if (mode) { const d = new Date(Date.now() + previewDays[mode] * 86400000); state.githubTokenExpiresAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  if (preview.includes('update')) state.availableUpdate = { kind: 'preview' };
  if (preview.includes('online')) setConnectionState('online', '服务正常');
  else if (preview.includes('offline')) setConnectionState('offline', '连接失败');
  if (preview.includes('photos')) {
    const colors = ['#b9adff', '#ffcd5d', '#ff8cb3', '#69c8a7', '#9bb7ff', '#f4a261', '#c7b8ff', '#ffd97d', '#ffa6c5', '#83d4b8', '#b0c7ff', '#f7b781'];
    state.photos = colors.map((c, i) => {
      const num = String(i + 1).padStart(2, '0');
      const dataUrl = makeSvg(c);
      return {
        id: `preview-${i + 1}`, file: { name: `photo-${num}.jpg`, size: 1200000 + i * 300000 }, name: `photo-${num}.jpg`, alt: `示例照片 ${num}`, size: 1200000 + i * 300000,
        preview: dataUrl, src: dataUrl, status: 'pending', progress: 0, error: ''
      };
    });
    renderPhotos();
  }
  if (preview.includes('history')) setViewMode('history');
  else if (preview.includes('edit')) openEditBatch(state.historyBatches[0].id);
  else showWorkspace();
  renderTokenExpiry(); renderRecentTags();
  if (preview.includes('dialog')) showTokenToast('expired');
  if (preview.includes('published')) showFloatingNotice('发布成功', '批次 acbe561 已同步到图片集', 'success');
}
document.addEventListener('paste', (event) => {
  if (!state.token || state.publishing) return;
  const files = Array.from(event.clipboardData?.items || [])
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter(Boolean);
  if (files.length) {
    event.preventDefault();
    addFiles(files);
  }
});
renderRecentTags();
elements.date.addEventListener('click', () => { try { elements.date.showPicker(); } catch { /* 浏览器不支持时使用原生输入 */ } });
