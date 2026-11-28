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
  tokenWarning: $('#token-warning')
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
  availableUpdate: null, dateMode: 'now', connectionStatus: 'pending', githubTokenExpiresAt: localStorage.getItem('galleryTokenExpiresAt') || ''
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
  elements.updateButton.disabled = true;
  elements.updateStatus.textContent = '正在检查新版本…';
  try {
    if (isAndroid()) {
      const response = await fetch(`${normalizedApiUrl()}/updates/latest/android/aarch64/${state.appVersion}`);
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
  document.documentElement.classList.toggle('authed', Boolean(state.token));
  elements.loginView.classList.toggle('hidden', Boolean(state.token));
  elements.workspace.classList.toggle('hidden', !state.token);
  elements.logout.classList.toggle('hidden', !state.token);
  elements.menuDivider.classList.toggle('hidden', !state.token);
  elements.mobileLogoutBtn?.classList.toggle('hidden', !state.token);
  elements.mobileMenuDivider?.classList.toggle('hidden', !state.token);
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

let mascotDirection = 1;
function updatePhotoScrollNav() {
  const nav = document.querySelector('#photo-scroll-nav');
  const track = document.querySelector('#photo-scroll-track');
  const mascot = document.querySelector('#photo-scroll-mascot');
  if (!nav || !track || !mascot || !elements.photoList) return;
  const list = elements.photoList;
  const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
  const show = state.photos.length > 0 && maxScroll > 4;
  nav.classList.toggle('hidden', !show);
  if (!show) return;
  const maxOffset = Math.max(0, track.clientHeight - mascot.offsetHeight);
  const ratio = Math.min(1, Math.max(0, list.scrollTop / maxScroll));
  mascot.style.transform = `translateY(${Math.round(ratio * maxOffset)}px)`;
  if (list.scrollTop <= 2) mascotDirection = 1;
  else if (list.scrollTop >= maxScroll - 2) mascotDirection = -1;
}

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
document.addEventListener('touchstart', (event) => {
  if (!isMobileLayout() || event.touches.length !== 1) return;
  const tag = event.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') { touchStartX = 0; return; }
  touchStartX = event.touches[0].clientX;
  touchStartY = event.touches[0].clientY;
}, { passive: true });
document.addEventListener('touchend', (event) => {
  if (!isMobileLayout() || !touchStartX || event.changedTouches.length !== 1) return;
  const dx = event.changedTouches[0].clientX - touchStartX;
  const dy = event.changedTouches[0].clientY - touchStartY;
  touchStartX = 0;
  if (state.token && Math.abs(dy) >= 48 && Math.abs(dy) > Math.abs(dx) * 1.3) {
    const details = document.querySelector('.details-panel');
    if (dy < 0 && !elements.workspace.classList.contains('show-details')) {
      elements.workspace.classList.add('show-details');
    } else if (dy > 0 && elements.workspace.classList.contains('show-details') && (!details || details.scrollTop <= 4)) {
      elements.workspace.classList.remove('show-details');
    }
  }
}, { passive: true });
document.querySelector('#mobile-to-details')?.addEventListener('click', () => elements.workspace.classList.add('show-details'));
document.querySelector('#mobile-to-photos')?.addEventListener('click', () => elements.workspace.classList.remove('show-details'));
{
  const track = document.querySelector('#photo-scroll-track');
  const mascot = document.querySelector('#photo-scroll-mascot');
  let dragStartY = 0;
  let dragStartScroll = 0;
  let dragMoved = false;
  let draggingMascot = false;

  mascot?.addEventListener('pointerdown', (event) => {
    const list = elements.photoList;
    if (!track || !list) return;
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    if (maxScroll <= 4) return;
    draggingMascot = true;
    dragMoved = false;
    dragStartY = event.clientY;
    dragStartScroll = list.scrollTop;
    mascot.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  mascot?.addEventListener('pointermove', (event) => {
    if (!draggingMascot || !track || !elements.photoList) return;
    const dy = event.clientY - dragStartY;
    if (Math.abs(dy) > 4) {
      dragMoved = true;
      mascot.classList.add('dragging');
      elements.photoList.style.scrollBehavior = 'auto';
    }
    if (!dragMoved) return;
    const list = elements.photoList;
    const maxOffset = Math.max(1, track.clientHeight - mascot.offsetHeight);
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    list.scrollTop = Math.min(maxScroll, Math.max(0, dragStartScroll + (dy / maxOffset) * maxScroll));
  });

  const endMascotDrag = (event) => {
    if (!draggingMascot) return;
    draggingMascot = false;
    mascot?.classList.remove('dragging');
    if (elements.photoList) elements.photoList.style.scrollBehavior = '';
    if (!dragMoved && elements.photoList) {
      const step = Math.max(160, Math.round(elements.photoList.clientHeight * 0.62));
      elements.photoList.scrollBy({ top: mascotDirection * step, behavior: 'smooth' });
    }
    if (mascot?.hasPointerCapture(event.pointerId)) mascot.releasePointerCapture(event.pointerId);
  };
  mascot?.addEventListener('pointerup', endMascotDrag);
  mascot?.addEventListener('pointercancel', endMascotDrag);

  track?.addEventListener('click', (event) => {
    if (event.target.closest('#photo-scroll-mascot') || !mascot || !elements.photoList) return;
    const list = elements.photoList;
    const maxOffset = Math.max(1, track.clientHeight - mascot.offsetHeight);
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    if (maxScroll <= 4) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientY - rect.top - mascot.offsetHeight / 2) / maxOffset));
    list.scrollTo({ top: ratio * maxScroll, behavior: 'smooth' });
  });

  document.querySelector('#photo-scroll-nav')?.addEventListener('wheel', (event) => {
    if (!elements.photoList) return;
    event.preventDefault();
    elements.photoList.scrollTop += event.deltaY;
  }, { passive: false });
}
elements.photoList.addEventListener('scroll', updatePhotoScrollNav, { passive: true });
window.addEventListener('resize', updatePhotoScrollNav);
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
        setTimeout(() => autoCheckForUpdates(), 800);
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
  const mode = preview.find((item) => item in previewDays);
  if (mode) { const d = new Date(Date.now() + previewDays[mode] * 86400000); state.githubTokenExpiresAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  if (preview.includes('update')) state.availableUpdate = { kind: 'preview' };
  if (preview.includes('online')) setConnectionState('online', '服务正常');
  else if (preview.includes('offline')) setConnectionState('offline', '连接失败');
  if (preview.includes('photos')) {
    const colors = ['#b9adff', '#ffcd5d', '#ff8cb3', '#69c8a7', '#9bb7ff', '#f4a261', '#c7b8ff', '#ffd97d', '#ffa6c5', '#83d4b8', '#b0c7ff', '#f7b781'];
    state.photos = colors.map((c, i) => {
      const num = String(i + 1).padStart(2, '0');
      const dataUrl = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300"><rect width="240" height="300" fill="${c}"/><circle cx="120" cy="130" r="44" fill="#fff" opacity=".35"/></svg>`)}`;
      return {
        id: `preview-${i + 1}`, file: { name: `photo-${num}.jpg`, size: 1200000 + i * 300000 }, name: `photo-${num}.jpg`, alt: `示例照片 ${num}`, size: 1200000 + i * 300000,
        preview: dataUrl, src: dataUrl, status: 'pending', progress: 0, error: ''
      };
    });
    renderPhotos();
  }
  showWorkspace(); renderTokenExpiry(); renderRecentTags();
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
