// Studio Batch & Multi-Window Session History Controller (IndexedDB Persistent)
// Records every single/batch generation (prompt, A/B/C variants, director chips,
// role-locked reference images, per-window conversation URLs, and output thumbnails)
// so creators can freely click "New Chat" and trace back any earlier batch to edit,
// restore live multi-window sessions, or re-run in one click.

const DB_NAME = 'PrismCanvasBatchHistoryDB';
const DB_VERSION = 1;
const STORE_NAME = 'batches';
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

export function createStudioBatchHistoryController({
  onLoadToComposer,
  onRestoreSessions,
  onResendBatch,
  onRestoreSinglePanelSession,
  onOpenExternalUrl,
  showToast
} = {}) {
  let dbPromise = null;
  const memoryFallback = new Map();
  let cachedList = [];
  let activeFilter = 'all'; // 'all' | 'starred' | 'with-refs' | 'with-sessions'
  let searchQuery = '';
  let latestBatchId = null;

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
    renderDrawerList();
  }

  async function removeBatch(batchId) {
    await deleteEntryFromStore(batchId);
    cachedList = cachedList.filter((item) => item.id !== batchId);
    if (latestBatchId === batchId) {
      latestBatchId = cachedList[0]?.id || null;
    }
    updateCountBadges();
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
    if (isOpen()) renderDrawerList();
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
    latestBatchId = cachedList[0]?.id || null;
    updateCountBadges();

    const modal = getModalEl();
    if (!modal) return;

    document.getElementById('history-close-btn')?.addEventListener('click', close);
    modal.querySelector('.history-drawer-backdrop')?.addEventListener('click', close);
    document.getElementById('history-clear-btn')?.addEventListener('click', () => {
      void clearUnstarredHistory();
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
    updateBatchPanelSession
  };
}
