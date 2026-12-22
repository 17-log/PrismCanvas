// Studio Batch & Multi-Window Session History Controller (IndexedDB Persistent)
// Records every single/batch generation (prompt, A/B/C variants, director chips,
// role-locked reference images, per-window conversation URLs, and output thumbnails)
// so creators can freely click "New Chat" and trace back any earlier batch to edit,
// restore live multi-window sessions, or re-run in one click.

const DB_NAME = 'PrismCanvasBatchHistoryDB';
const DB_VERSION = 2;
const STORE_NAME = 'batches';
const META_STORE_NAME = 'meta';
const AUTO_BACKUP_META_KEY = 'autoBackupFileHandle';
const LOCAL_MIRROR_KEY = 'PRISMCANVAS_HISTORY_MIRROR_V1';
const CLOUD_INDEX_KEY = 'PRISMCANVAS_HISTORY_CLOUD_INDEX_V1';
const MAX_BATCH_ENTRIES = 60;

const ROLE_LABELS = {
  subject: '主体锁定',
  scene: '场景参考',
  lighting: '光影风格',
  material: '材质色卡',
  layout: '构图排版',
  style: '风格迁移'
};

function openHistoryDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB?.open) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(META_STORE_NAME)) {
        db.createObjectStore(META_STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open BatchHistoryDB'));
  });
}

async function compressDataUrl(dataUrl, { maxEdge = 360, quality = 0.82, preserveAlpha = false } = {}) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return '';
  }
  // SVG or already tiny images need no re-encoding
  if (dataUrl.startsWith('data:image/svg+xml') || dataUrl.length <= 28000) {
    return dataUrl;
  }
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = dataUrl;
    });
    const w = img.naturalWidth || img.width || 1;
    const h = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    if (scale >= 1 && dataUrl.length <= 450000) {
      return dataUrl;
    }
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outMime = preserveAlpha && dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/webp';
    const encoded = canvas.toDataURL(outMime, quality);
    return encoded.length < dataUrl.length ? encoded : dataUrl;
  } catch {
    return dataUrl;
  }
}

function formatHistoryTimestamp(ts) {
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const timeStr = `${hh}:${mm}`;
  if (diffSec < 60) return `刚刚 · ${timeStr}`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前 · ${timeStr}`;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return `今天 ${timeStr}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return `昨天 ${timeStr}`;
  }
  return `${d.getMonth() + 1}月${d.getDate()}日 ${timeStr}`;
}

function cloneDirectorState(state) {
  if (!state || typeof state !== 'object') return null;
  const clone = {
    frame: typeof state.frame === 'string' && state.frame ? state.frame : null,
    lighting: typeof state.lighting === 'string' && state.lighting ? state.lighting : null,
    guard: Array.isArray(state.guard)
      ? [...state.guard]
      : (Array.isArray(state.guards) ? [...state.guards] : []),
    custom: Array.isArray(state.custom)
      ? [...state.custom]
      : (Array.isArray(state.customSelected) ? [...state.customSelected] : []),
    labels: Array.isArray(state.labels) ? [...state.labels] : []
  };
  return clone;
}

function uint8ToBase64(input) {
  if (!input) return '';
  let bytes = null;
  if (input instanceof Uint8Array) {
    bytes = input;
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (!bytes || bytes.byteLength === 0) return '';
  const chunkSize = 0x4000;
  let binary = '';
  for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return typeof btoa === 'function' ? btoa(binary) : '';
}

function base64ToUint8(b64) {
  if (typeof b64 !== 'string' || !b64 || typeof atob !== 'function') return null;
  try {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function serializeEntryForPortable(entry, { maxBinaryAttachmentBytes = 12 * 1024 * 1024, includeFullImages = true } = {}) {
  if (!entry || typeof entry !== 'object') return null;
  return {
    id: String(entry.id || ''),
    createdAt: Number(entry.createdAt) || Date.now(),
    updatedAt: Number(entry.updatedAt) || Number(entry.createdAt) || Date.now(),
    starred: Boolean(entry.starred),
    rawText: String(entry.rawText || ''),
    compiledText: String(entry.compiledText || ''),
    variantPrompts: Array.isArray(entry.variantPrompts) && entry.variantPrompts.length ? [...entry.variantPrompts] : null,
    directorState: cloneDirectorState(entry.directorState),
    attachments: Array.isArray(entry.attachments)
      ? entry.attachments.map((att) => {
        if (!att) return null;
        const rawBytes = att.bytes;
        const byteLen = rawBytes?.byteLength || att.size || 0;
        const bytesBase64 = rawBytes && byteLen <= maxBinaryAttachmentBytes
          ? uint8ToBase64(rawBytes)
          : (typeof att.bytesBase64 === 'string' && byteLen <= maxBinaryAttachmentBytes ? att.bytesBase64 : '');
        return {
          id: att.id || '',
          kind: att.kind || 'image',
          name: att.name || '',
          type: att.type || 'image/png',
          ext: att.ext || '',
          size: att.size || 0,
          role: att.role || '',
          badge: att.badge || '',
          badgeTone: att.badgeTone || '',
          dataUrl: includeFullImages ? (att.dataUrl || '') : (att.thumbDataUrl || ''),
          thumbDataUrl: att.thumbDataUrl || '',
          ...(bytesBase64 ? { bytesBase64 } : {}),
          ...(typeof att.textContent === 'string' ? { textContent: att.textContent, isPlainText: true } : {})
        };
      }).filter(Boolean)
      : [],
    panels: Array.isArray(entry.panels)
      ? entry.panels.map((p) => ({
        panelId: p?.panelId || '',
        providerId: p?.providerId || '',
        instanceNumber: Number(p?.instanceNumber) || 1,
        label: p?.label || p?.providerId || '',
        chatgptEntryMode: p?.chatgptEntryMode || 'images',
        panelPrompt: p?.panelPrompt || '',
        state: p?.state || 'submitted',
        conversationUrl: p?.conversationUrl || '',
        outputThumb: p?.outputThumb || ''
      }))
      : []
  };
}

function deserializeEntryFromPortable(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  return {
    id: String(raw.id),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now(),
    starred: Boolean(raw.starred),
    rawText: String(raw.rawText || ''),
    compiledText: String(raw.compiledText || ''),
    variantPrompts: Array.isArray(raw.variantPrompts) && raw.variantPrompts.length ? [...raw.variantPrompts] : null,
    directorState: cloneDirectorState(raw.directorState),
    attachments: Array.isArray(raw.attachments)
      ? raw.attachments.map((att, idx) => {
        if (!att || typeof att !== 'object') return null;
        const decodedBytes = att.bytes instanceof Uint8Array
          ? att.bytes
          : (typeof att.bytesBase64 === 'string' && att.bytesBase64 ? base64ToUint8(att.bytesBase64) : null);
        return {
          id: att.id || `att-${Date.now()}-${idx}`,
          kind: att.kind || 'image',
          name: att.name || `reference-${idx + 1}.png`,
          type: att.type || 'image/png',
          ext: att.ext || '.png',
          size: Number(att.size) || decodedBytes?.byteLength || 0,
          role: att.role || '',
          badge: att.badge || '',
          badgeTone: att.badgeTone || '',
          dataUrl: typeof att.dataUrl === 'string' ? att.dataUrl : '',
          thumbDataUrl: typeof att.thumbDataUrl === 'string' ? att.thumbDataUrl : '',
          ...(decodedBytes ? { bytes: decodedBytes } : {}),
          ...(typeof att.textContent === 'string' ? { textContent: att.textContent, isPlainText: true } : {})
        };
      }).filter(Boolean)
      : [],
    panels: Array.isArray(raw.panels)
      ? raw.panels.map((p) => ({
        panelId: p?.panelId || '',
        providerId: p?.providerId || '',
        instanceNumber: Number(p?.instanceNumber) || 1,
        label: p?.label || p?.providerId || '',
        chatgptEntryMode: p?.chatgptEntryMode || 'images',
        panelPrompt: p?.panelPrompt || '',
        state: p?.state || 'submitted',
        conversationUrl: p?.conversationUrl || '',
        outputThumb: p?.outputThumb || ''
      }))
      : []
  };
}

export function createStudioBatchHistoryController({
  onLoadToComposer,
  onRestoreSessions,
  onResendBatch,
  onRestoreSinglePanelSession,
  onOpenExternalUrl,
  collectExtraBackupData,
  restoreExtraBackupData,
  showToast
} = {}) {
  let dbPromise = null;
  const memoryFallback = new Map();
  let cachedList = [];
  let activeFilter = 'all'; // 'all' | 'starred' | 'with-refs' | 'with-sessions'
  let searchQuery = '';
  let latestBatchId = null;
  let mirrorSyncTimer = null;
  let autoBackupWriteTimer = null;
  let autoBackupHandle = null;
  let autoBackupState = 'off'; // 'off' | 'active' | 'prompt'

  function getDb() {
    if (!dbPromise) {
      dbPromise = openHistoryDb().catch(() => null);
    }
    return dbPromise;
  }

  async function readAllFromStore() {
    const db = await getDb();
    if (!db) {
      return [...memoryFallback.values()].sort((a, b) => b.createdAt - a.createdAt);
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = Array.isArray(req.result) ? req.result : [];
          items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          resolve(items);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async function writeEntryToStore(entry) {
    if (!entry?.id) return;
    memoryFallback.set(entry.id, entry);
    const db = await getDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async function deleteEntryFromStore(id) {
    memoryFallback.delete(id);
    const db = await getDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async function pruneOverflowEntries() {
    const all = await readAllFromStore();
    if (all.length <= MAX_BATCH_ENTRIES) {
      cachedList = all;
      return;
    }
    const unstarred = all.filter((item) => !item.starred);
    const excessCount = all.length - MAX_BATCH_ENTRIES;
    const toRemove = unstarred.slice(-excessCount);
    for (const old of toRemove) {
      await deleteEntryFromStore(old.id);
    }
    cachedList = await readAllFromStore();
  }

  function updateCountBadges() {
    const count = cachedList.length;
    for (const id of ['workspace-history-count', 'composer-history-count']) {
      const badge = document.getElementById(id);
      if (!badge) continue;
      badge.hidden = count === 0;
      badge.textContent = count > 99 ? '99+' : String(count);
    }
  }

  function getModalEl() {
    return document.getElementById('workspace-history-modal');
  }

  function isOpen() {
    const modal = getModalEl();
    return Boolean(modal && !modal.hidden);
  }

  function matchesFilterAndSearch(item) {
    if (activeFilter === 'starred' && !item.starred) return false;
    if (activeFilter === 'with-refs' && (!Array.isArray(item.attachments) || item.attachments.length === 0)) {
      return false;
    }
    if (activeFilter === 'with-sessions' && !(item.panels || []).some((p) => Boolean(p.conversationUrl))) {
      return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const hay = [
        item.rawText || '',
        item.compiledText || '',
        ...(item.variantPrompts || []),
        ...(item.directorState?.labels || []),
        ...(item.panels || []).map((p) => p.label || p.providerId || ''),
        ...(item.attachments || []).map((a) => a.name || '')
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function renderDrawerList() {
    const listEl = document.getElementById('history-drawer-list');
    const emptyEl = document.getElementById('history-drawer-empty');
    const summaryEl = document.getElementById('history-drawer-summary');
    if (!listEl || !emptyEl) return;

    const filtered = cachedList.filter(matchesFilterAndSearch);
    if (summaryEl) {
      summaryEl.textContent = cachedList.length === 0
        ? '自动记录每次单窗或批量生图的提示词、参考图与各窗口会话链接'
        : `共保存 ${cachedList.length} 批创作记录${filtered.length !== cachedList.length ? `（当前筛选 ${filtered.length} 批）` : ''}`;
    }

    listEl.replaceChildren();
    if (filtered.length === 0) {
      emptyEl.hidden = false;
      const emptyMsg = emptyEl.querySelector('.history-empty-title');
      if (emptyMsg) {
        emptyMsg.textContent = cachedList.length === 0
          ? '暂无历史创作批次'
          : '没有匹配当前筛选条件的历史记录';
      }
      return;
    }
    emptyEl.hidden = true;

    for (const item of filtered) {
      const card = document.createElement('article');
      card.className = 'history-batch-card';
      card.dataset.batchId = item.id;
      if (item.starred) card.classList.add('is-starred');

      // 1) Top Meta Row
      const head = document.createElement('div');
      head.className = 'history-card-head';

      const metaLeft = document.createElement('div');
      metaLeft.className = 'history-card-meta';

      const timeSpan = document.createElement('span');
      timeSpan.className = 'history-card-time';
      timeSpan.textContent = formatHistoryTimestamp(item.createdAt);
      metaLeft.appendChild(timeSpan);

      const panelCount = Array.isArray(item.panels) ? item.panels.length : 0;
      const modePill = document.createElement('span');
      modePill.className = 'history-card-badge';
      if (Array.isArray(item.variantPrompts) && item.variantPrompts.length > 1) {
        modePill.textContent = `A/B/C ${item.variantPrompts.length}方案并发`;
        modePill.dataset.variant = 'abc';
      } else if (panelCount > 1) {
        modePill.textContent = `${panelCount} 窗口批量`;
      } else if (panelCount === 1) {
        modePill.textContent = item.panels[0].label || '单窗口';
      } else {
        modePill.textContent = '生图记录';
      }
      metaLeft.appendChild(modePill);

      const sessionCount = (item.panels || []).filter((p) => Boolean(p.conversationUrl)).length;
      if (sessionCount > 0) {
        const sessBadge = document.createElement('span');
        sessBadge.className = 'history-card-badge is-session';
        sessBadge.textContent = `可回溯 ${sessionCount} 个会话`;
        metaLeft.appendChild(sessBadge);
      }

      const headActions = document.createElement('div');
      headActions.className = 'history-card-icon-actions';

      const starBtn = document.createElement('button');
      starBtn.type = 'button';
      starBtn.className = 'history-icon-btn history-star-btn';
      starBtn.setAttribute('aria-pressed', String(Boolean(item.starred)));
      starBtn.title = item.starred ? '取消收藏' : '收藏此批次（防止自动清理）';
      starBtn.innerHTML = item.starred
        ? '<svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><polygon points="8 1.7 9.9 5.6 14.2 6.2 11.1 9.2 11.8 13.5 8 11.5 4.2 13.5 4.9 9.2 1.8 6.2 6.1 5.6"/></svg>'
        : '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><polygon points="8 1.7 9.9 5.6 14.2 6.2 11.1 9.2 11.8 13.5 8 11.5 4.2 13.5 4.9 9.2 1.8 6.2 6.1 5.6"/></svg>';
      starBtn.addEventListener('click', () => {
        void toggleStar(item.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'history-icon-btn history-delete-btn';
      delBtn.title = '删除此条记录';
      delBtn.innerHTML = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="2.5 4 13.5 4"/><path d="M5.5 4V2.7a.9.9 0 0 1 .9-.9h3.2a.9.9 0 0 1 .9.9V4m1.5 0-.6 9.1a1.2 1.2 0 0 1-1.2 1.1H5.8a1.2 1.2 0 0 1-1.2-1.1L4 4"/></svg>';
      delBtn.addEventListener('click', () => {
        void removeBatch(item.id);
      });

      headActions.append(starBtn, delBtn);
      head.append(metaLeft, headActions);
      card.appendChild(head);

      // 2) Prompt Text + Director Chips Summary
      const promptBox = document.createElement('div');
      promptBox.className = 'history-card-prompt';
      const displayPrompt = (item.rawText || item.compiledText || '').trim() || '（仅发送参考图）';
      promptBox.textContent = displayPrompt;
      promptBox.title = '点击可将此提示词与参考图载入底部输入框进行修改';
      promptBox.addEventListener('click', () => {
        handleLoadForEdit(item);
      });
      card.appendChild(promptBox);

      if (Array.isArray(item.directorState?.labels) && item.directorState.labels.length > 0) {
        const dirRow = document.createElement('div');
        dirRow.className = 'history-director-tags';
        for (const lbl of item.directorState.labels) {
          const chip = document.createElement('span');
          chip.className = 'history-director-tag';
          chip.textContent = lbl;
          dirRow.appendChild(chip);
        }
        card.appendChild(dirRow);
      }

      // 3) Visual Assets Row: Reference Images -> Output Thumbnails & Window Session Pills
      const hasRefs = Array.isArray(item.attachments) && item.attachments.length > 0;
      const hasOutputs = (item.panels || []).some((p) => Boolean(p.outputThumb));
      if (hasRefs || hasOutputs) {
        const mediaRow = document.createElement('div');
        mediaRow.className = 'history-media-row';

        if (hasRefs) {
          const refGroup = document.createElement('div');
          refGroup.className = 'history-thumb-group';
          const groupLabel = document.createElement('span');
          groupLabel.className = 'history-thumb-group-label';
          groupLabel.textContent = item.attachments.some((a) => a?.kind === 'document')
            ? `参考图与附件 (${item.attachments.length})`
            : `参考图 (${item.attachments.length})`;
          refGroup.appendChild(groupLabel);

          const strip = document.createElement('div');
          strip.className = 'history-thumb-strip';
          item.attachments.forEach((att, idx) => {
            const tile = document.createElement('div');
            tile.className = 'history-thumb-tile';
            tile.title = att.name || '';
            const isDoc = att.kind === 'document';
            if (!isDoc && (att.thumbDataUrl || att.dataUrl)) {
              const img = document.createElement('img');
              img.src = att.thumbDataUrl || att.dataUrl;
              img.alt = att.name || `图${idx + 1}`;
              tile.appendChild(img);
            } else if (isDoc) {
              const docBadge = document.createElement('div');
              docBadge.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;padding-bottom:14px;font-size:12px;font-weight:800;letter-spacing:0.04em;color:var(--workspace-primary,#0284c7);';
              docBadge.textContent = att.badge || (att.ext ? att.ext.replace(/^\./, '').slice(0, 4).toUpperCase() : 'FILE');
              tile.appendChild(docBadge);
            }
            const tag = document.createElement('span');
            tag.className = 'history-thumb-tag';
            if (isDoc) {
              tag.textContent = att.name || `附件${idx + 1}`;
            } else {
              const roleTxt = att.role && ROLE_LABELS[att.role] ? ` · ${ROLE_LABELS[att.role]}` : '';
              tag.textContent = `图${idx + 1}${roleTxt}`;
            }
            tile.appendChild(tag);
            strip.appendChild(tile);
          });
          refGroup.appendChild(strip);
          mediaRow.appendChild(refGroup);
        }

        if (hasOutputs) {
          const outGroup = document.createElement('div');
          outGroup.className = 'history-thumb-group is-outputs';
          const groupLabel = document.createElement('span');
          groupLabel.className = 'history-thumb-group-label';
          groupLabel.textContent = '生成画面快照';
          outGroup.appendChild(groupLabel);

          const strip = document.createElement('div');
          strip.className = 'history-thumb-strip';
          for (const p of item.panels || []) {
            if (!p.outputThumb) continue;
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'history-thumb-tile is-output-btn';
            tile.title = p.conversationUrl
              ? `点击在 ${p.label} 中恢复该历史会话`
              : `${p.label} 生成快照`;
            const img = document.createElement('img');
            img.src = p.outputThumb;
            img.alt = p.label || '';
            const tag = document.createElement('span');
            tag.className = 'history-thumb-tag';
            tag.textContent = p.label || p.providerId;
            tile.append(img, tag);
            if (p.conversationUrl) {
              tile.addEventListener('click', () => {
                onRestoreSinglePanelSession?.(p, item);
                close();
              });
            }
            strip.appendChild(tile);
          }
          outGroup.appendChild(strip);
          mediaRow.appendChild(outGroup);
        }

        card.appendChild(mediaRow);
      }

      // 4) Per-Window Session Pills (click to jump individual window back or open in new tab)
      if (Array.isArray(item.panels) && item.panels.length > 0) {
        const sessionsRow = document.createElement('div');
        sessionsRow.className = 'history-sessions-row';
        for (const p of item.panels) {
          const pillWrap = document.createElement('div');
          pillWrap.className = 'history-session-pill';
          if (p.conversationUrl) {
            pillWrap.classList.add('has-url');
            const restoreOneBtn = document.createElement('button');
            restoreOneBtn.type = 'button';
            restoreOneBtn.className = 'history-session-main';
            restoreOneBtn.title = `将窗口切回该历史会话：${p.conversationUrl}`;
            restoreOneBtn.textContent = `↺ ${p.label || p.providerId}`;
            restoreOneBtn.addEventListener('click', () => {
              onRestoreSinglePanelSession?.(p, item);
              close();
            });

            const extBtn = document.createElement('button');
            extBtn.type = 'button';
            extBtn.className = 'history-session-ext';
            extBtn.title = '在新标签页打开该历史会话';
            extBtn.textContent = '↗';
            extBtn.addEventListener('click', () => {
              onOpenExternalUrl?.(p.conversationUrl);
            });
            pillWrap.append(restoreOneBtn, extBtn);
          } else {
            const labelSpan = document.createElement('span');
            labelSpan.className = 'history-session-plain';
            labelSpan.textContent = p.label || p.providerId;
            pillWrap.appendChild(labelSpan);
          }
          sessionsRow.appendChild(pillWrap);
        }
        card.appendChild(sessionsRow);
      }

      // 5) Footer Action Buttons: [载入改词] [恢复全部会话续聊] [直接重发]
      const footer = document.createElement('div');
      footer.className = 'history-card-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'history-action-btn is-primary';
      editBtn.dataset.historyAction = 'edit';
      editBtn.innerHTML = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.4 2.3a1.5 1.5 0 0 1 2.1 2.1L5.4 12.5l-3 .8.8-3 8.2-8Z"/></svg><span>载入改词</span>';
      editBtn.title = '将该批次的提示词、参考图（含角色锁定）与导演参数载入底部输入框，方便修改后再发';
      editBtn.addEventListener('click', () => {
        handleLoadForEdit(item);
      });
      footer.appendChild(editBtn);

      if (sessionCount > 0) {
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'history-action-btn is-restore';
        restoreBtn.dataset.historyAction = 'restore-sessions';
        restoreBtn.innerHTML = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 8a5.4 5.4 0 1 0 1.6-3.8L2.6 5.6"/><polyline points="2.6 2.6 2.6 5.6 5.6 5.6"/></svg><span>恢复会话续聊</span>';
        restoreBtn.title = '将分屏窗口一键切回当时的历史会话页面，同时把提示词载入输入框以便继续微调';
        restoreBtn.addEventListener('click', () => {
          onRestoreSessions?.(item);
          close();
        });
        footer.appendChild(restoreBtn);
      }

      const resendBtn = document.createElement('button');
      resendBtn.type = 'button';
      resendBtn.className = 'history-action-btn';
      resendBtn.dataset.historyAction = 'resend';
      resendBtn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">send</span><span>直接重发</span>';
      resendBtn.title = '直接将此批次（含参考图与参数）重新并发发送到当前已选窗口';
      resendBtn.addEventListener('click', () => {
        close();
        onResendBatch?.(item);
      });
      footer.appendChild(resendBtn);

      card.appendChild(footer);
      listEl.appendChild(card);
    }
  }

  function handleLoadForEdit(item) {
    close();
    onLoadToComposer?.(item);
  }

  async function toggleStar(batchId) {
    const target = cachedList.find((item) => item.id === batchId);
    if (!target) return;
    target.starred = !target.starred;
    target.updatedAt = Date.now();
    await writeEntryToStore(target);
    schedulePersistenceSync();
    renderDrawerList();
  }

  async function removeBatch(batchId) {
    await deleteEntryFromStore(batchId);
    cachedList = cachedList.filter((item) => item.id !== batchId);
    if (latestBatchId === batchId) {
      latestBatchId = cachedList[0]?.id || null;
    }
    updateCountBadges();
    schedulePersistenceSync();
    renderDrawerList();
  }

  async function clearUnstarredHistory() {
    const keep = cachedList.filter((item) => item.starred);
    const remove = cachedList.filter((item) => !item.starred);
    for (const item of remove) {
      await deleteEntryFromStore(item.id);
    }
    cachedList = keep;
    latestBatchId = cachedList[0]?.id || null;
    updateCountBadges();
    schedulePersistenceSync();
    renderDrawerList();
    showToast?.(keep.length > 0 ? `已清理未收藏历史（保留 ${keep.length} 条收藏记录）` : '已清空历史记录');
  }

  async function recordBatchStart({
    id = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    rawText = '',
    compiledText = '',
    variantPrompts = null,
    directorState = null,
    attachments = [],
    panels = []
  } = {}) {
    const serializedAttachments = [];
    for (const att of attachments || []) {
      if (!att) continue;
      const isImage = att.kind !== 'document' && typeof att.dataUrl === 'string' && att.dataUrl.startsWith('data:image/');
      const fullDataUrl = isImage
        ? await compressDataUrl(att.dataUrl, { maxEdge: 1280, quality: 0.9, preserveAlpha: true })
        : '';
      const thumbDataUrl = isImage
        ? await compressDataUrl(fullDataUrl || att.dataUrl, { maxEdge: 200, quality: 0.78, preserveAlpha: false })
        : '';
      serializedAttachments.push({
        id: att.id || `att-${Date.now()}-${serializedAttachments.length}`,
        kind: att.kind || 'image',
        name: att.name || `reference-${serializedAttachments.length + 1}.png`,
        type: att.type || 'image/png',
        ext: att.ext || '.png',
        size: att.size || 0,
        role: att.role || '',
        badge: att.badge || '',
        badgeTone: att.badgeTone || '',
        dataUrl: fullDataUrl,
        thumbDataUrl,
        ...(!isImage && att.bytes && (att.size || 0) <= 12 * 1024 * 1024 ? { bytes: att.bytes } : {}),
        ...(typeof att.textContent === 'string' ? { textContent: att.textContent, isPlainText: true } : {})
      });
    }

    const entry = {
      id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      starred: false,
      rawText: String(rawText || ''),
      compiledText: String(compiledText || ''),
      variantPrompts: Array.isArray(variantPrompts) && variantPrompts.length ? [...variantPrompts] : null,
      directorState: cloneDirectorState(directorState),
      attachments: serializedAttachments,
      panels: (panels || []).map((p) => ({
        panelId: p.panelId || p.id || '',
        providerId: p.providerId || '',
        instanceNumber: p.instanceNumber || 1,
        label: p.label || p.providerId || '',
        chatgptEntryMode: p.chatgptEntryMode || 'images',
        panelPrompt: p.panelPrompt || '',
        state: p.state || 'working',
        conversationUrl: p.conversationUrl || '',
        outputThumb: p.outputThumb || ''
      }))
    };

    latestBatchId = entry.id;
    cachedList = [entry, ...cachedList.filter((item) => item.id !== entry.id)];
    updateCountBadges();
    await writeEntryToStore(entry);
    await pruneOverflowEntries();
    updateCountBadges();
    schedulePersistenceSync();
    if (isOpen()) renderDrawerList();
    return entry.id;
  }

  async function updateBatchPanelSession(batchId, panelId, patch = {}) {
    if (!panelId) return;
    let entry = batchId ? cachedList.find((item) => item.id === batchId) : null;
    if (!entry) {
      entry = cachedList.find((item) => (item.panels || []).some((p) => p.panelId === panelId)) || null;
    }
    if (!entry) return;
    const panelSlot = (entry.panels || []).find((p) => p.panelId === panelId);
    if (!panelSlot) return;

    let changed = false;
    if (typeof patch.state === 'string' && patch.state && panelSlot.state !== patch.state) {
      panelSlot.state = patch.state;
      changed = true;
    }
    if (typeof patch.conversationUrl === 'string' && patch.conversationUrl &&
        panelSlot.conversationUrl !== patch.conversationUrl) {
      panelSlot.conversationUrl = patch.conversationUrl;
      changed = true;
    }
    if (typeof patch.outputDataUrl === 'string' && patch.outputDataUrl.startsWith('data:image/')) {
      const thumb = await compressDataUrl(patch.outputDataUrl, { maxEdge: 340, quality: 0.8 });
      if (thumb && panelSlot.outputThumb !== thumb) {
        panelSlot.outputThumb = thumb;
        changed = true;
      }
    }
    if (!changed) return;
    entry.updatedAt = Date.now();
    await writeEntryToStore(entry);
    schedulePersistenceSync();
    if (isOpen()) renderDrawerList();
  }

  async function readMetaValue(key) {
    const db = await getDb();
    if (!db || !db.objectStoreNames.contains(META_STORE_NAME)) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(META_STORE_NAME, 'readonly');
        const req = tx.objectStore(META_STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result?.value ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function writeMetaValue(key, value) {
    const db = await getDb();
    if (!db || !db.objectStoreNames.contains(META_STORE_NAME)) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(META_STORE_NAME, 'readwrite');
        tx.objectStore(META_STORE_NAME).put({ key, value, updatedAt: Date.now() });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  function updateAutoBackupStatusUi() {
    const wrap = document.getElementById('history-backup-status');
    const txt = document.getElementById('history-backup-status-text');
    const btn = document.getElementById('history-autosync-btn');
    if (!wrap || !txt) return;
    const fileName = autoBackupHandle?.name || '';
    wrap.dataset.autosync = autoBackupState;
    if (autoBackupState === 'active' && fileName) {
      txt.textContent = `自动备份中：${fileName}`;
      if (btn) btn.textContent = '更换备份文件';
    } else if (autoBackupState === 'prompt' && fileName) {
      txt.textContent = `点击恢复自动备份：${fileName}`;
      if (btn) btn.textContent = '继续自动备份';
    } else {
      txt.textContent = '双重存储防丢已开启';
      if (btn) btn.textContent = '自动备份';
    }
  }

  async function syncBrowserMirrorsNow() {
    if (mirrorSyncTimer) {
      clearTimeout(mirrorSyncTimer);
      mirrorSyncTimer = null;
    }
    const chromeStorage = globalThis.chrome?.storage;
    if (!chromeStorage) return;

    // 1) Full/compact mirror in chrome.storage.local (protected by unlimitedStorage)
    if (chromeStorage.local) {
      try {
        const portable = cachedList
          .slice(0, MAX_BATCH_ENTRIES)
          .map((item) => serializeEntryForPortable(item, { maxBinaryAttachmentBytes: 3 * 1024 * 1024, includeFullImages: true }))
          .filter(Boolean);
        await chromeStorage.local.set({
          [LOCAL_MIRROR_KEY]: {
            version: 1,
            updatedAt: Date.now(),
            batches: portable
          }
        });
      } catch {
        // Fallback to thumbnail-only local mirror if huge binary hit any platform edge limit
        try {
          const lightPortable = cachedList
            .slice(0, 40)
            .map((item) => serializeEntryForPortable(item, { maxBinaryAttachmentBytes: 0, includeFullImages: false }))
            .filter(Boolean);
          await chromeStorage.local.set({
            [LOCAL_MIRROR_KEY]: {
              version: 1,
              updatedAt: Date.now(),
              batches: lightPortable
            }
          });
        } catch {
          // Ignore storage errors
        }
      }
    }

    // 2) Lightweight cloud session/prompt index in chrome.storage.sync (< 7KB quota-safe)
    if (chromeStorage.sync) {
      try {
        const cloudItems = [];
        const encoder = typeof TextEncoder === 'function' ? new TextEncoder() : null;
        for (const item of cachedList.slice(0, 12)) {
          const compact = {
            id: item.id,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            starred: Boolean(item.starred),
            rawText: String(item.rawText || '').slice(0, 260),
            compiledText: String(item.compiledText || '').slice(0, 260),
            directorState: item.directorState ? { labels: (item.directorState.labels || []).slice(0, 6) } : null,
            panels: (item.panels || []).slice(0, 6).map((p) => ({
              panelId: p.panelId || '',
              providerId: p.providerId || '',
              instanceNumber: p.instanceNumber || 1,
              label: p.label || '',
              chatgptEntryMode: p.chatgptEntryMode || 'images',
              conversationUrl: p.conversationUrl || ''
            }))
          };
          cloudItems.push(compact);
          const candidateJson = JSON.stringify({ version: 1, batches: cloudItems });
          const byteSize = encoder ? encoder.encode(candidateJson).length : candidateJson.length * 2;
          if (byteSize > 7000) {
            cloudItems.pop();
            break;
          }
        }
        await chromeStorage.sync.set({
          [CLOUD_INDEX_KEY]: {
            version: 1,
            updatedAt: Date.now(),
            batches: cloudItems
          }
        });
      } catch {
        // Ignore cloud sync quota/offline errors
      }
    }
  }

  async function buildBackupPayload() {
    let extra = null;
    try {
      extra = (await collectExtraBackupData?.()) || null;
    } catch {
      extra = null;
    }
    return {
      schema: 'prismcanvas-studio-backup',
      version: 1,
      exportedAt: Date.now(),
      batches: cachedList.map((item) => serializeEntryForPortable(item)).filter(Boolean),
      ...(extra ? { extra } : {})
    };
  }

  async function writeAutoBackupFileNow() {
    if (autoBackupWriteTimer) {
      clearTimeout(autoBackupWriteTimer);
      autoBackupWriteTimer = null;
    }
    if (!autoBackupHandle || typeof autoBackupHandle.createWritable !== 'function') return false;
    try {
      if (typeof autoBackupHandle.queryPermission === 'function') {
        const perm = await autoBackupHandle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          autoBackupState = 'prompt';
          updateAutoBackupStatusUi();
          return false;
        }
      }
      const payload = await buildBackupPayload();
      const writable = await autoBackupHandle.createWritable();
      await writable.write(JSON.stringify(payload, null, 2));
      await writable.close();
      autoBackupState = 'active';
      updateAutoBackupStatusUi();
      return true;
    } catch {
      return false;
    }
  }

  function schedulePersistenceSync({ mirrorOnly = false } = {}) {
    if (mirrorSyncTimer) clearTimeout(mirrorSyncTimer);
    mirrorSyncTimer = setTimeout(() => {
      void syncBrowserMirrorsNow();
    }, 180);

    if (!mirrorOnly && autoBackupHandle) {
      if (autoBackupWriteTimer) clearTimeout(autoBackupWriteTimer);
      autoBackupWriteTimer = setTimeout(() => {
        void writeAutoBackupFileNow();
      }, 480);
    }
  }

  async function bindAutoBackupFile() {
    if (autoBackupHandle && autoBackupState === 'prompt' && typeof autoBackupHandle.requestPermission === 'function') {
      try {
        const perm = await autoBackupHandle.requestPermission({ mode: 'readwrite' });
        if (perm === 'granted') {
          autoBackupState = 'active';
          updateAutoBackupStatusUi();
          await writeAutoBackupFileNow();
          showToast?.(`已恢复本地自动备份：${autoBackupHandle.name}`);
          return true;
        }
      } catch {
        // Fall through to picker
      }
    }
    if (typeof window === 'undefined' || typeof window.showSaveFilePicker !== 'function') {
      await exportBackupToFile();
      return false;
    }
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: 'PrismCanvas-历史自动备份.json',
        types: [
          {
            description: 'PrismCanvas 历史与配置备份 (.json)',
            accept: { 'application/json': ['.json'] }
          }
        ]
      });
      autoBackupHandle = handle;
      autoBackupState = 'active';
      await writeMetaValue(AUTO_BACKUP_META_KEY, handle);
      updateAutoBackupStatusUi();
      await writeAutoBackupFileNow();
      showToast?.(`已开启本地自动备份：${handle.name}`);
      return true;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast?.('关联自动备份文件失败，已为您切换为普通导出');
        await exportBackupToFile();
      }
      return false;
    }
  }

  async function exportBackupToFile() {
    const payload = await buildBackupPayload();
    const jsonText = JSON.stringify(payload, null, 2);
    const d = new Date();
    const dateTag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const filename = `PrismCanvas-Backup-${dateTag}.json`;
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast?.(`已导出 ${payload.batches.length} 批历史记录与工作台配置`);
    return payload;
  }

  async function importBackupPayload(payload, { silentToast = false } = {}) {
    const rawBatches = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.batches) ? payload.batches : null);
    if (!rawBatches) {
      throw new Error('备份文件格式无效：未找到历史批次数据');
    }

    const byId = new Map(cachedList.map((item) => [item.id, item]));
    let newlyAdded = 0;
    let mergedUpdated = 0;

    for (const raw of rawBatches) {
      const incoming = deserializeEntryFromPortable(raw);
      if (!incoming) continue;
      const existing = byId.get(incoming.id);
      if (!existing) {
        byId.set(incoming.id, incoming);
        await writeEntryToStore(incoming);
        newlyAdded += 1;
      } else {
        const merged = {
          ...existing,
          ...incoming,
          starred: Boolean(existing.starred || incoming.starred),
          updatedAt: Math.max(existing.updatedAt || 0, incoming.updatedAt || 0),
          attachments: (existing.attachments?.length >= incoming.attachments?.length &&
            existing.attachments?.some((a) => a.dataUrl || a.bytes))
            ? existing.attachments
            : incoming.attachments,
          panels: (incoming.panels?.length ? incoming.panels : existing.panels || []).map((incP, idx) => {
            const exP = (existing.panels || []).find((p) => p.panelId === incP.panelId) || existing.panels?.[idx];
            return {
              ...exP,
              ...incP,
              conversationUrl: incP.conversationUrl || exP?.conversationUrl || '',
              outputThumb: incP.outputThumb || exP?.outputThumb || ''
            };
          })
        };
        byId.set(merged.id, merged);
        await writeEntryToStore(merged);
        mergedUpdated += 1;
      }
    }

    cachedList = [...byId.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    await pruneOverflowEntries();
    latestBatchId = cachedList[0]?.id || null;
    updateCountBadges();
    if (isOpen()) renderDrawerList();

    let extraSummary = '';
    if (payload && typeof payload === 'object' && payload.extra && typeof restoreExtraBackupData === 'function') {
      try {
        extraSummary = (await restoreExtraBackupData(payload.extra)) || '';
      } catch {
        extraSummary = '';
      }
    }

    await syncBrowserMirrorsNow();
    if (autoBackupHandle && autoBackupState === 'active') {
      void writeAutoBackupFileNow();
    }

    if (!silentToast) {
      const msg = newlyAdded > 0
        ? `已成功导入恢复 ${newlyAdded} 批历史记录${mergedUpdated > 0 ? `（更新 ${mergedUpdated} 批）` : ''}${extraSummary ? `，${extraSummary}` : ''}`
        : `已同步核对 ${mergedUpdated} 批历史记录${extraSummary ? `，${extraSummary}` : ''}`;
      showToast?.(msg);
    }

    return { total: cachedList.length, newlyAdded, mergedUpdated };
  }

  async function importBackupFromText(jsonText, options = {}) {
    const parsed = JSON.parse(String(jsonText || '').trim());
    return importBackupPayload(parsed, options);
  }

  async function trySelfHealFromBrowserMirrors() {
    const chromeStorage = globalThis.chrome?.storage;
    if (!chromeStorage) return false;
    try {
      if (chromeStorage.local) {
        const localRes = await chromeStorage.local.get(LOCAL_MIRROR_KEY);
        const mirrorBatches = localRes?.[LOCAL_MIRROR_KEY]?.batches;
        if (Array.isArray(mirrorBatches) && mirrorBatches.length > 0) {
          await importBackupPayload({ batches: mirrorBatches }, { silentToast: true });
          return true;
        }
      }
      if (chromeStorage.sync) {
        const syncRes = await chromeStorage.sync.get(CLOUD_INDEX_KEY);
        const cloudBatches = syncRes?.[CLOUD_INDEX_KEY]?.batches;
        if (Array.isArray(cloudBatches) && cloudBatches.length > 0) {
          await importBackupPayload({ batches: cloudBatches }, { silentToast: true });
          return true;
        }
      }
    } catch {
      // Ignore self-heal errors
    }
    return false;
  }

  function open() {
    const modal = getModalEl();
    if (!modal) return;
    modal.hidden = false;
    renderDrawerList();
    const searchInput = document.getElementById('history-search-input');
    searchInput?.focus?.({ preventScroll: true });
  }

  function close() {
    const modal = getModalEl();
    if (!modal || modal.hidden) return;
    modal.hidden = true;
  }

  function toggle() {
    if (isOpen()) close();
    else open();
  }

  async function init() {
    cachedList = await readAllFromStore();
    if (cachedList.length === 0) {
      await trySelfHealFromBrowserMirrors();
    } else {
      schedulePersistenceSync({ mirrorOnly: true });
    }
    latestBatchId = cachedList[0]?.id || null;
    updateCountBadges();

    // Restore saved FileSystemFileHandle status if previously configured
    const savedHandle = await readMetaValue(AUTO_BACKUP_META_KEY);
    if (savedHandle && typeof savedHandle.queryPermission === 'function') {
      autoBackupHandle = savedHandle;
      try {
        const perm = await savedHandle.queryPermission({ mode: 'readwrite' });
        autoBackupState = perm === 'granted' ? 'active' : 'prompt';
      } catch {
        autoBackupState = 'prompt';
      }
    }
    updateAutoBackupStatusUi();

    const modal = getModalEl();
    if (!modal) return;

    document.getElementById('history-close-btn')?.addEventListener('click', close);
    modal.querySelector('.history-drawer-backdrop')?.addEventListener('click', close);
    document.getElementById('history-clear-btn')?.addEventListener('click', () => {
      void clearUnstarredHistory();
    });
    document.getElementById('history-autosync-btn')?.addEventListener('click', () => {
      void bindAutoBackupFile();
    });
    document.getElementById('history-export-btn')?.addEventListener('click', () => {
      void exportBackupToFile();
    });
    const importFileInput = document.getElementById('history-import-file');
    const triggerImportDialog = () => {
      if (!importFileInput) return;
      importFileInput.value = '';
      importFileInput.click();
    };
    document.getElementById('history-import-btn')?.addEventListener('click', triggerImportDialog);
    document.getElementById('history-empty-import-btn')?.addEventListener('click', triggerImportDialog);
    importFileInput?.addEventListener('change', async () => {
      const file = importFileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        await importBackupFromText(text);
      } catch (err) {
        showToast?.(`导入备份失败：${err?.message || '文件格式不正确'}`);
      } finally {
        importFileInput.value = '';
      }
    });

    const searchInput = document.getElementById('history-search-input');
    searchInput?.addEventListener('input', () => {
      searchQuery = (searchInput.value || '').trim();
      renderDrawerList();
    });

    modal.querySelectorAll('.history-filter-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        activeFilter = tab.dataset.filter || 'all';
        modal.querySelectorAll('.history-filter-tab').forEach((el) => {
          el.setAttribute('aria-selected', String(el === tab));
        });
        renderDrawerList();
      });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isOpen()) {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
          (event.code === 'KeyH' || event.key?.toLowerCase() === 'h')) {
        event.preventDefault();
        toggle();
      }
    });
  }

  return {
    init,
    open,
    close,
    toggle,
    isOpen,
    getLatestBatchId: () => latestBatchId,
    getEntries: () => [...cachedList],
    recordBatchStart,
    updateBatchPanelSession,
    buildBackupPayload,
    exportBackupToFile,
    importBackupPayload,
    importBackupFromText,
    flushMirrors: syncBrowserMirrorsNow
  };
}
