import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import branding from './branding.json';

const $ = (selector) => document.querySelector(selector);
const elements = {
  loginView: $('#login-view'), workspace: $('#workspace'), loginForm: $('#login-form'), password: $('#password'),
  loginMessage: $('#login-message'), connection: $('#connection'), settingsButton: $('#settings-button'),
  settingsDialog: $('#settings-dialog'), apiUrl: $('#api-url'), testApi: $('#test-api'), saveSettings: $('#save-settings'),
  settingsMessage: $('#settings-message'), logout: $('#logout-button'), date: $('#batch-date'), time: $('#batch-time'),
  description: $('#description'), descriptionCount: $('#description-count'), tagInput: $('#tag-input'), tags: $('#tags'),
  addMore: $('#add-more'),
  fileInput: $('#file-input'), dropZone: $('#drop-zone'), photoList: $('#photo-list'), photoTotal: $('#photo-total'),
  publishButton: $('#publish-button'), publishSummary: $('#publish-summary'), publishMessage: $('#publish-message'),
  draftStatus: $('#draft-status'), photoTemplate: $('#photo-template'), appVersion: $('#app-version'),
  updateStatus: $('#update-status'), updateButton: $('#update-button'), tokenExpiry: $('#token-expiry'),
  tokenWarning: $('#token-warning')
};

const state = {
  apiUrl: localStorage.getItem('galleryApiUrl') || '',
  token: sessionStorage.getItem('gallerySession') || '',
  tags: [], photos: [], publishing: false, batchId: '', appVersion: '0.1.0',
  availableUpdate: null, githubTokenExpiresAt: ''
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

function renderTokenExpiry() {
  const days = daysUntil(state.githubTokenExpiresAt);
  elements.tokenExpiry.classList.remove('warning', 'danger');
  elements.tokenWarning.classList.add('hidden');
  if (days === null) {
    elements.tokenExpiry.textContent = '尚未配置到期日期';
    return;
  }
  if (days < 0) {
    elements.tokenExpiry.textContent = `已于 ${state.githubTokenExpiresAt} 过期`;
    elements.tokenExpiry.classList.add('danger');
    elements.tokenWarning.textContent = `GitHub Token 已于 ${state.githubTokenExpiresAt} 过期，请尽快在 Worker Secrets 中替换。`;
    elements.tokenWarning.classList.remove('hidden');
  } else {
    elements.tokenExpiry.textContent = `${state.githubTokenExpiresAt} 到期 · 剩余 ${days} 天`;
    if (days <= 7) elements.tokenExpiry.classList.add('danger');
    else if (days <= 60) elements.tokenExpiry.classList.add('warning');
    if (days <= 60) {
      elements.tokenWarning.textContent = `GitHub Token 将于 ${state.githubTokenExpiresAt} 到期（剩余 ${days} 天），请提前准备新 Token。`;
      elements.tokenWarning.classList.remove('hidden');
    }
  }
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

async function checkForUpdates(showResult = true) {
  if (!normalizedApiUrl()) {
    if (showResult) elements.updateStatus.textContent = '请先保存 Worker API 地址';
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
      elements.updateStatus.textContent = `发现 ${result.version} · 点击后由系统确认安装`;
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
      elements.updateStatus.textContent = `发现 ${update.version} · ${update.body || '准备就绪'}`;
    }
  } catch (error) {
    if (showResult) elements.updateStatus.textContent = `检查失败：${error.message}`;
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
      elements.updateStatus.textContent = '正在打开 APK 下载地址…';
      await openUrl(available.url);
      elements.updateStatus.textContent = '下载完成后，请允许系统安装此更新';
    } else {
      await available.update.downloadAndInstall(updateProgressText);
      elements.updateStatus.textContent = '安装完成，正在重启…';
      await relaunch();
    }
  } catch (error) {
    elements.updateStatus.textContent = `更新失败：${error.message}`;
  } finally {
    elements.updateButton.disabled = false;
  }
}

async function api(path, options = {}) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(`${normalizedApiUrl()}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') logout();
    throw new Error(data.error || `请求失败（${response.status}）`);
  }
  return data;
}

async function checkConnection(showMessage = false) {
  if (!normalizedApiUrl()) {
    elements.connection.className = 'connection offline';
    elements.connection.querySelector('span').textContent = '尚未配置';
    if (showMessage) setMessage(elements.settingsMessage, '请先填写 Worker API 地址');
    return false;
  }
  try {
    const result = await api('/health');
    state.githubTokenExpiresAt = result.githubTokenExpiresAt || '';
    renderTokenExpiry();
    elements.connection.className = 'connection online';
    elements.connection.querySelector('span').textContent = '服务正常';
    if (showMessage) setMessage(elements.settingsMessage, `连接成功 · ${result.service}`, true);
    return true;
  } catch (error) {
    elements.connection.className = 'connection offline';
    elements.connection.querySelector('span').textContent = '连接失败';
    if (showMessage) setMessage(elements.settingsMessage, error.message);
    return false;
  }
}

function showWorkspace() {
  elements.loginView.classList.toggle('hidden', Boolean(state.token));
  elements.workspace.classList.toggle('hidden', !state.token);
}

function logout() {
  state.token = '';
  sessionStorage.removeItem('gallerySession');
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
}

function addTag(value) {
  const tag = value.trim();
  if (!tag || state.tags.includes(tag) || state.tags.length >= 20) return;
  state.tags.push(tag.slice(0, 24));
  elements.tagInput.value = '';
  renderTags(); saveDraft();
}

function updateSummary() {
  const count = state.photos.length;
  elements.photoTotal.textContent = `${count} 张`;
  elements.publishSummary.textContent = count ? `准备发布 ${count} 张照片` : '尚未选择照片';
  elements.publishButton.disabled = !count || state.publishing || !elements.date.value || !elements.time.value;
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
    elements.draftStatus.textContent = '草稿已保存在这台设备';
  } catch { elements.draftStatus.textContent = '草稿暂时无法保存'; }
}

let saveTimer;
function saveDraft() {
  clearTimeout(saveTimer);
  elements.draftStatus.textContent = '正在保存草稿…';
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
      reject(new Error(`七牛上传失败（${request.status}）${detail ? `：${detail}` : ''}`));
    });
    request.addEventListener('error', () => reject(new Error('七牛上传网络连接失败')));
    request.addEventListener('timeout', () => reject(new Error('七牛上传等待超时，请检查代理后重试')));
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
    setMessage(elements.publishMessage, `发布成功${result.deployment?.commit ? ` · ${result.deployment.commit.slice(0, 7)}` : ''}`, true);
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
  if (!normalizedApiUrl()) { elements.settingsDialog.showModal(); setMessage(elements.settingsMessage, '先填写 Worker API 地址'); return; }
  setMessage(elements.loginMessage, '正在登录…', true);
  try {
    const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ password: elements.password.value }) });
    state.token = result.token; sessionStorage.setItem('gallerySession', state.token); elements.password.value = ''; setMessage(elements.loginMessage); showWorkspace();
    setTimeout(() => checkForUpdates(false), 800);
  } catch (error) { setMessage(elements.loginMessage, error.message); }
});

elements.settingsButton.addEventListener('click', () => { elements.apiUrl.value = state.apiUrl; setMessage(elements.settingsMessage); renderTokenExpiry(); elements.settingsDialog.showModal(); });
elements.testApi.addEventListener('click', () => { state.apiUrl = elements.apiUrl.value; checkConnection(true); });
elements.saveSettings.addEventListener('click', async () => {
  state.apiUrl = elements.apiUrl.value.trim(); localStorage.setItem('galleryApiUrl', state.apiUrl);
  if (await checkConnection(true)) setTimeout(() => elements.settingsDialog.close(), 500);
});
elements.logout.addEventListener('click', logout);
elements.updateButton.addEventListener('click', installAvailableUpdate);
elements.description.addEventListener('input', () => { elements.descriptionCount.textContent = elements.description.value.length; saveDraft(); });
[elements.date, elements.time].forEach((input) => input.addEventListener('change', () => { state.batchId = ''; updateSummary(); saveDraft(); }));
elements.tagInput.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addTag(elements.tagInput.value); } });
elements.tagInput.addEventListener('blur', () => addTag(elements.tagInput.value));
elements.dropZone.addEventListener('click', () => elements.fileInput.click());
elements.addMore.addEventListener('click', () => elements.fileInput.click());
elements.fileInput.addEventListener('change', () => { addFiles(elements.fileInput.files); elements.fileInput.value = ''; });
['dragenter', 'dragover'].forEach((name) => elements.dropZone.addEventListener(name, (event) => { event.preventDefault(); elements.dropZone.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((name) => elements.dropZone.addEventListener(name, (event) => { event.preventDefault(); elements.dropZone.classList.remove('dragging'); }));
elements.dropZone.addEventListener('drop', (event) => addFiles(event.dataTransfer.files));
elements.publishButton.addEventListener('click', publish);

const now = localDateTimeParts(); elements.date.value = now.date; elements.time.value = now.time;
elements.apiUrl.value = state.apiUrl; showWorkspace(); restoreDraft(); loadAppVersion();
checkConnection().then((online) => {
  if (online && state.token) setTimeout(() => checkForUpdates(false), 800);
});
