// Full-Viewport Side-by-Side Output Comparator + Single-Image Deep Zoom Inspector (1x - 8x Wheel & Drag Pan)

function triggerBrowserDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  triggerBrowserDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeFileSegment(value) {
  return String(value || 'output')
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'output';
}

function formatTimestampCompact(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function createOutputComparator({
  modal,
  gridEl,
  emptyEl,
  statusEl,
  zoomBtn,
  includePromptCheckbox,
  downloadSelectedBtn,
  refreshBtn,
  closeBtn,
  onUseAsReference,
  onContinuePanel,
  onRefresh,
  getLatestPrompt
}) {
  let entries = []; // [{ panelId, label, providerId, images: [...], index: 0, selected: false, cardScale: 1, cardPanX: 0, cardPanY: 0 }]
  let syncZoomEnabled = false;
  let syncZoomScale = 3.2;
  let syncZoomOrigin = { x: 50, y: 50 };

  // Single-Image Deep Detail Inspector state (1x - 8x wheel + drag pan + same-spot model switch)
  let inspectorEntryIdx = -1;
  let inspectorScale = 1;
  let inspectorPan = { x: 0, y: 0 };
  let inspectorEl = null;
  let directLightboxMode = false; // true when opened directly via "放大看图" under a generated image

  function ensureInspectorContainer() {
    if (inspectorEl || !gridEl?.parentElement) return inspectorEl;
    inspectorEl = document.createElement('section');
    inspectorEl.id = 'comparator-inspector';
    inspectorEl.className = 'comparator-inspector';
    inspectorEl.hidden = true;
    gridEl.parentElement.insertBefore(inspectorEl, gridEl);
    return inspectorEl;
  }

  function getEntriesWithImages() {
    return entries.filter((item) => item.images.length > 0);
  }

  function applyCardTransform(stage, entry) {
    const img = stage?.querySelector('.comparator-stage-img');
    const badge = stage?.querySelector('.comparator-card-zoom-pill');
    if (!img) return;

    if (syncZoomEnabled) {
      img.style.transformOrigin = `${syncZoomOrigin.x}% ${syncZoomOrigin.y}%`;
      img.style.transform = `scale(${syncZoomScale})`;
      stage.dataset.cardZoomed = 'true';
      if (badge) {
        badge.hidden = false;
        badge.textContent = `联动 ${syncZoomScale.toFixed(1)}x`;
      }
      return;
    }

    const scale = clamp(entry.cardScale || 1, 1, 8);
    if (scale > 1.02) {
      img.style.transformOrigin = '50% 50%';
      img.style.transform = `translate(${Math.round(entry.cardPanX || 0)}px, ${Math.round(entry.cardPanY || 0)}px) scale(${Number(scale.toFixed(2))})`;
      stage.dataset.cardZoomed = 'true';
      if (badge) {
        badge.hidden = false;
        badge.textContent = `${Math.round(scale * 100)}% · 双击复位`;
      }
    } else {
      entry.cardScale = 1;
      entry.cardPanX = 0;
      entry.cardPanY = 0;
      img.style.transformOrigin = '50% 50%';
      img.style.transform = 'scale(1)';
      delete stage.dataset.cardZoomed;
      if (badge) badge.hidden = true;
    }
  }

  function syncZoomStyles() {
    zoomBtn?.setAttribute('aria-pressed', String(syncZoomEnabled));
    zoomBtn?.classList.toggle('is-active', syncZoomEnabled);
    const zoomLabel = zoomBtn?.querySelector('span');
    if (zoomLabel) {
      zoomLabel.textContent = syncZoomEnabled ? `同步放大 ${syncZoomScale.toFixed(1)}x (开启)` : '同步联动放大';
    }
    gridEl?.classList.toggle('is-zoomed', syncZoomEnabled);
    const withImages = getEntriesWithImages();
    gridEl?.querySelectorAll('.comparator-stage').forEach((stage, i) => {
      const entry = withImages[i];
      if (entry) applyCardTransform(stage, entry);
    });
  }

  function updateFooterState() {
    const selectedEntries = entries.filter((item) => item.selected && item.images[item.index]?.dataUrl);
    if (downloadSelectedBtn) {
      downloadSelectedBtn.disabled = selectedEntries.length === 0;
      const labelEl = downloadSelectedBtn.querySelector('.btn-text');
      if (labelEl) {
        labelEl.textContent = selectedEntries.length > 0
          ? `下载选中图 (${selectedEntries.length})`
          : '下载选中图';
      }
    }
    if (statusEl) {
      const withImages = getEntriesWithImages();
      if (inspectorEntryIdx >= 0 && withImages[inspectorEntryIdx]) {
        statusEl.textContent = `单图高清看细节 · 滚轮 100%~800% 无级放大 · 按住左键拖拽平移 · 左右键切换窗口同位置对比`;
      } else {
        statusEl.textContent = withImages.length > 0
          ? `共 ${withImages.length} 个窗口成品图 · 支持单图滚轮无级放大 (最高 800%) 或点击「单图放大」全屏细看`
          : '暂未检测到已生成的成品图';
      }
    }
  }

  function downloadEntry(entry, batchStamp = formatTimestampCompact()) {
    const img = entry.images[entry.index];
    if (!img?.dataUrl) return false;
    const ext = /^data:image\/jpeg/i.test(img.dataUrl)
      ? 'jpg'
      : /^data:image\/webp/i.test(img.dataUrl)
        ? 'webp'
        : 'png';
    const baseName = `prismcanvas_${sanitizeFileSegment(entry.label)}_${batchStamp}`;
    triggerBrowserDownload(img.dataUrl, `${baseName}.${ext}`);
    if (includePromptCheckbox?.checked) {
      const prompt = getLatestPrompt?.() || '';
      const meta = [
        `窗口: ${entry.label}`,
        `尺寸: ${img.width || '?'} × ${img.height || '?'}`,
        img.conversationUrl ? `会话链接: ${img.conversationUrl}` : '',
        `时间: ${new Date().toLocaleString('zh-CN')}`,
        '',
        '提示词:',
        prompt || '（未记录到本次工作台统一发送提示词）'
      ].filter((line) => line !== null).join('\n');
      setTimeout(() => downloadTextFile(meta, `${baseName}_prompt.txt`), 120);
    }
    return true;
  }

  function openSingleInspector(idx, initialScale = 2.5) {
    const withImages = getEntriesWithImages();
    if (!withImages[idx]) return;
    inspectorEntryIdx = idx;
    inspectorScale = clamp(initialScale, 1, 8);
    inspectorPan = { x: 0, y: 0 };
    render();
  }

  function closeSingleInspector() {
    if (inspectorEntryIdx < 0) return;
    inspectorEntryIdx = -1;
    inspectorScale = 1;
    inspectorPan = { x: 0, y: 0 };
    render();
  }

  function renderSingleInspector(withImages) {
    const host = ensureInspectorContainer();
    if (!host) return;
    const activeEntry = withImages[inspectorEntryIdx];
    if (!activeEntry) {
      inspectorEntryIdx = -1;
      host.hidden = true;
      if (gridEl) gridEl.hidden = false;
      return;
    }

    if (gridEl) gridEl.hidden = true;
    host.hidden = false;
    const current = activeEntry.images[activeEntry.index] || activeEntry.images[0];

    const bar = document.createElement('div');
    bar.className = 'comparator-inspector-bar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'comparator-inspector-left';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.id = 'comparator-inspector-back';
    backBtn.className = 'comparator-action-btn comparator-inspector-back-btn';
    backBtn.textContent = directLightboxMode ? '✕ 关闭大图 (Esc)' : '← 返回并排对比';
    backBtn.addEventListener('click', () => {
      if (directLightboxMode) {
        close();
      } else {
        closeSingleInspector();
      }
    });

    leftGroup.appendChild(backBtn);

    if (directLightboxMode && withImages.length > 1) {
      const toGridBtn = document.createElement('button');
      toGridBtn.type = 'button';
      toGridBtn.className = 'comparator-action-btn';
      toGridBtn.textContent = '并排对比全部窗口';
      toGridBtn.addEventListener('click', () => {
        directLightboxMode = false;
        closeSingleInspector();
      });
      leftGroup.appendChild(toGridBtn);
    }

    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'comparator-inspector-tabs';
    withImages.forEach((entry, i) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'comparator-inspector-tab';
      tab.setAttribute('aria-selected', String(i === inspectorEntryIdx));
      tab.textContent = entry.label;
      tab.addEventListener('click', () => {
        // Keep exact zoom & pan so user can compare identical region across models!
        inspectorEntryIdx = i;
        renderSingleInspector(withImages);
        updateFooterState();
      });
      tabsWrap.appendChild(tab);
    });
    leftGroup.appendChild(tabsWrap);
    requestAnimationFrame(() => {
      const activeTab = tabsWrap.querySelector('.comparator-inspector-tab[aria-selected="true"]');
      activeTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });

    const zoomGroup = document.createElement('div');
    zoomGroup.className = 'comparator-inspector-zoom-controls';

    const setScale = (nextScale, resetPanIfOne = true) => {
      inspectorScale = clamp(nextScale, 1, 8);
      if (inspectorScale <= 1.02 && resetPanIfOne) {
        inspectorScale = 1;
        inspectorPan = { x: 0, y: 0 };
      }
      applyInspectorTransform();
    };

    const minusBtn = document.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'comparator-zoom-step-btn';
    minusBtn.textContent = '−';
    minusBtn.title = '缩小';
    minusBtn.addEventListener('click', () => setScale(inspectorScale / 1.35));

    const scaleBadge = document.createElement('span');
    scaleBadge.id = 'comparator-inspector-scale';
    scaleBadge.className = 'comparator-inspector-scale-badge';
    scaleBadge.textContent = `${Math.round(inspectorScale * 100)}%`;

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'comparator-zoom-step-btn';
    plusBtn.textContent = '+';
    plusBtn.title = '放大';
    plusBtn.addEventListener('click', () => setScale(inspectorScale * 1.35));

    zoomGroup.append(minusBtn, scaleBadge, plusBtn);

    for (const preset of [1, 2, 4, 6, 8]) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'comparator-zoom-preset-btn';
      pBtn.dataset.zoomPreset = String(preset);
      pBtn.textContent = preset === 1 ? '适屏 1x' : `${preset}x`;
      pBtn.addEventListener('click', () => {
        if (preset === 1) inspectorPan = { x: 0, y: 0 };
        setScale(preset);
      });
      zoomGroup.appendChild(pBtn);
    }

    const rightGroup = document.createElement('div');
    rightGroup.className = 'comparator-inspector-right';

    const useRefBtn = document.createElement('button');
    useRefBtn.type = 'button';
    useRefBtn.className = 'comparator-action-btn comparator-action-ref';
    useRefBtn.textContent = '设为参考图';
    useRefBtn.addEventListener('click', () => {
      onUseAsReference?.(activeEntry, current);
      close();
    });

    const soloBtn = document.createElement('button');
    soloBtn.type = 'button';
    soloBtn.className = 'comparator-action-btn comparator-action-solo';
    soloBtn.textContent = '在此续聊';
    soloBtn.addEventListener('click', () => {
      onContinuePanel?.(activeEntry.panelId);
      close();
    });

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'comparator-action-btn';
    dlBtn.textContent = '下载原图';
    dlBtn.addEventListener('click', () => downloadEntry(activeEntry));

    rightGroup.append(useRefBtn, soloBtn, dlBtn);
    bar.append(leftGroup, zoomGroup, rightGroup);

    const canvasWrap = document.createElement('div');
    canvasWrap.id = 'comparator-inspector-stage';
    canvasWrap.className = 'comparator-inspector-stage';

    const imgEl = document.createElement('img');
    imgEl.id = 'comparator-inspector-img';
    imgEl.className = 'comparator-inspector-img';
    imgEl.src = current.dataUrl;
    imgEl.alt = current.alt || activeEntry.label;
    imgEl.draggable = false;
    canvasWrap.appendChild(imgEl);

    function applyInspectorTransform() {
      imgEl.style.transform = `translate(${Math.round(inspectorPan.x)}px, ${Math.round(inspectorPan.y)}px) scale(${Number(inspectorScale.toFixed(3))})`;
      scaleBadge.textContent = `${Math.round(inspectorScale * 100)}%`;
      canvasWrap.dataset.zoomed = String(inspectorScale > 1.02);
      zoomGroup.querySelectorAll('.comparator-zoom-preset-btn').forEach((b) => {
        b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.zoomPreset) - inspectorScale) < 0.12));
      });
    }

    canvasWrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvasWrap.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);
      const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
      const nextScale = clamp(inspectorScale * factor, 1, 8);
      const ratio = nextScale / inspectorScale;
      if (nextScale <= 1.02) {
        inspectorScale = 1;
        inspectorPan = { x: 0, y: 0 };
      } else {
        inspectorPan = {
          x: cx - (cx - inspectorPan.x) * ratio,
          y: cy - (cy - inspectorPan.y) * ratio
        };
        inspectorScale = nextScale;
      }
      applyInspectorTransform();
    }, { passive: false });

    let dragStart = null;
    canvasWrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      canvasWrap.setPointerCapture(e.pointerId);
      dragStart = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: inspectorPan.x,
        panY: inspectorPan.y
      };
      canvasWrap.classList.add('is-panning');
    });
    canvasWrap.addEventListener('pointermove', (e) => {
      if (!dragStart) return;
      inspectorPan = {
        x: dragStart.panX + (e.clientX - dragStart.startX),
        y: dragStart.panY + (e.clientY - dragStart.startY)
      };
      applyInspectorTransform();
    });
    const endPan = () => {
      if (!dragStart) return;
      dragStart = null;
      canvasWrap.classList.remove('is-panning');
    };
    canvasWrap.addEventListener('pointerup', endPan);
    canvasWrap.addEventListener('pointercancel', endPan);
    canvasWrap.addEventListener('dblclick', (e) => {
      if (inspectorScale > 1.15) {
        inspectorPan = { x: 0, y: 0 };
        setScale(1);
      } else {
        const rect = canvasWrap.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        inspectorPan = { x: -cx * 2.5, y: -cy * 2.5 };
        setScale(3.5, false);
      }
    });

    host.replaceChildren(bar, canvasWrap);
    applyInspectorTransform();
  }

  function render() {
    const withImages = getEntriesWithImages();
    if (emptyEl) emptyEl.hidden = withImages.length > 0;
    if (!gridEl) return;

    const host = ensureInspectorContainer();
    if (inspectorEntryIdx >= 0 && withImages[inspectorEntryIdx]) {
      renderSingleInspector(withImages);
      updateFooterState();
      return;
    }
    if (host) host.hidden = true;
    gridEl.hidden = false;

    const count = withImages.length;
    gridEl.dataset.columns = count <= 4 ? String(Math.max(1, count)) : 'many';
    gridEl.dataset.rows = count > 3 ? 'multi' : 'single';
    gridEl.dataset.count = String(count);
    const cards = withImages.map((entry, idx) => {
      const current = entry.images[entry.index] || entry.images[0];
      const card = document.createElement('article');
      card.className = 'comparator-card';
      card.dataset.selected = String(Boolean(entry.selected));

      const header = document.createElement('header');
      header.className = 'comparator-card-header';

      const selectLabel = document.createElement('label');
      selectLabel.className = 'comparator-select-toggle';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(entry.selected);
      checkbox.addEventListener('change', () => {
        entry.selected = checkbox.checked;
        card.dataset.selected = String(entry.selected);
        updateFooterState();
      });
      const titleSpan = document.createElement('span');
      titleSpan.className = 'comparator-card-title';
      titleSpan.textContent = entry.label;
      selectLabel.append(checkbox, titleSpan);

      const metaGroup = document.createElement('div');
      metaGroup.className = 'comparator-card-meta';
      const dimSpan = document.createElement('span');
      dimSpan.className = 'comparator-card-dims';
      dimSpan.textContent = current.width && current.height ? `${current.width} × ${current.height}` : '';
      metaGroup.appendChild(dimSpan);

      if (entry.images.length > 1) {
        const stepper = document.createElement('div');
        stepper.className = 'comparator-stepper';
        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.textContent = '‹';
        prevBtn.title = '上一张';
        prevBtn.disabled = entry.index <= 0;
        prevBtn.addEventListener('click', () => {
          entry.index = Math.max(0, entry.index - 1);
          entry.cardScale = 1;
          entry.cardPanX = 0;
          entry.cardPanY = 0;
          render();
        });
        const idxSpan = document.createElement('span');
        idxSpan.textContent = `${entry.index + 1}/${entry.images.length}`;
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.textContent = '›';
        nextBtn.title = '下一张';
        nextBtn.disabled = entry.index >= entry.images.length - 1;
        nextBtn.addEventListener('click', () => {
          entry.index = Math.min(entry.images.length - 1, entry.index + 1);
          entry.cardScale = 1;
          entry.cardPanX = 0;
          entry.cardPanY = 0;
          render();
        });
        stepper.append(prevBtn, idxSpan, nextBtn);
        metaGroup.appendChild(stepper);
      }

      const inspectHdrBtn = document.createElement('button');
      inspectHdrBtn.type = 'button';
      inspectHdrBtn.className = 'comparator-single-zoom-btn';
      inspectHdrBtn.textContent = '单图放大';
      inspectHdrBtn.title = '单独全屏放大这张图（支持 100%~800% 滚轮深看细节）';
      inspectHdrBtn.addEventListener('click', () => openSingleInspector(idx, 2.5));
      metaGroup.appendChild(inspectHdrBtn);

      header.append(selectLabel, metaGroup);

      const stage = document.createElement('div');
      stage.className = 'comparator-stage';
      const imgEl = document.createElement('img');
      imgEl.className = 'comparator-stage-img';
      imgEl.src = current.dataUrl;
      imgEl.alt = current.alt || entry.label;
      imgEl.draggable = false;

      const zoomPill = document.createElement('button');
      zoomPill.type = 'button';
      zoomPill.className = 'comparator-card-zoom-pill';
      zoomPill.hidden = true;
      zoomPill.title = '点击复位单图缩放';
      zoomPill.addEventListener('click', (e) => {
        e.stopPropagation();
        if (syncZoomEnabled) {
          syncZoomEnabled = false;
          syncZoomStyles();
          updateFooterState();
          return;
        }
        entry.cardScale = 1;
        entry.cardPanX = 0;
        entry.cardPanY = 0;
        applyCardTransform(stage, entry);
      });

      stage.append(imgEl, zoomPill);

      // Independent per-card wheel zoom (1x -> 8x) OR synced wheel zoom!
      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
        if (syncZoomEnabled) {
          syncZoomScale = clamp(syncZoomScale * factor, 1.4, 8);
          syncZoomStyles();
          return;
        }
        const rect = stage.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        const prevScale = entry.cardScale || 1;
        const nextScale = clamp(prevScale * factor, 1, 8);
        const ratio = nextScale / prevScale;
        if (nextScale <= 1.02) {
          entry.cardScale = 1;
          entry.cardPanX = 0;
          entry.cardPanY = 0;
        } else {
          entry.cardPanX = cx - (cx - (entry.cardPanX || 0)) * ratio;
          entry.cardPanY = cy - (cy - (entry.cardPanY || 0)) * ratio;
          entry.cardScale = nextScale;
        }
        applyCardTransform(stage, entry);
      }, { passive: false });

      let cardDrag = null;
      stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        if (!syncZoomEnabled && (entry.cardScale || 1) > 1.02) {
          e.preventDefault();
          stage.setPointerCapture(e.pointerId);
          cardDrag = {
            startX: e.clientX,
            startY: e.clientY,
            panX: entry.cardPanX || 0,
            panY: entry.cardPanY || 0,
            moved: false
          };
          stage.classList.add('is-panning');
        }
      });

      stage.addEventListener('pointermove', (e) => {
        if (syncZoomEnabled) {
          const rect = stage.getBoundingClientRect();
          syncZoomOrigin = {
            x: clamp(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100, 0, 100),
            y: clamp(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100, 0, 100)
          };
          syncZoomStyles();
          return;
        }
        if (cardDrag) {
          const dx = e.clientX - cardDrag.startX;
          const dy = e.clientY - cardDrag.startY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) cardDrag.moved = true;
          entry.cardPanX = cardDrag.panX + dx;
          entry.cardPanY = cardDrag.panY + dy;
          applyCardTransform(stage, entry);
        }
      });

      const finishCardDrag = () => {
        if (!cardDrag) return;
        cardDrag = null;
        stage.classList.remove('is-panning');
      };
      stage.addEventListener('pointerup', finishCardDrag);
      stage.addEventListener('pointercancel', finishCardDrag);

      stage.addEventListener('dblclick', (e) => {
        if (e.target.closest('button')) return;
        if (!syncZoomEnabled && (entry.cardScale || 1) > 1.02) {
          entry.cardScale = 1;
          entry.cardPanX = 0;
          entry.cardPanY = 0;
          applyCardTransform(stage, entry);
          return;
        }
        openSingleInspector(idx, 3.0);
      });

      stage.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        if (syncZoomEnabled) {
          syncZoomEnabled = false;
          syncZoomStyles();
          updateFooterState();
          return;
        }
        if ((entry.cardScale || 1) <= 1.02) {
          openSingleInspector(idx, 2.5);
        }
      });

      const footer = document.createElement('footer');
      footer.className = 'comparator-card-actions';

      const detailBtn = document.createElement('button');
      detailBtn.type = 'button';
      detailBtn.className = 'comparator-action-btn comparator-action-inspect';
      detailBtn.textContent = '细节放大';
      detailBtn.title = '单图全屏 100%~800% 放大看细节';
      detailBtn.addEventListener('click', () => openSingleInspector(idx, 2.5));

      const useRefBtn = document.createElement('button');
      useRefBtn.type = 'button';
      useRefBtn.className = 'comparator-action-btn comparator-action-ref';
      useRefBtn.textContent = '设为参考图';
      useRefBtn.addEventListener('click', () => {
        onUseAsReference?.(entry, current);
        close();
      });

      const continueBtn = document.createElement('button');
      continueBtn.type = 'button';
      continueBtn.className = 'comparator-action-btn comparator-action-solo';
      continueBtn.textContent = '在此续聊';
      continueBtn.addEventListener('click', () => {
        onContinuePanel?.(entry.panelId);
        close();
      });

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'comparator-action-btn';
      dlBtn.textContent = '下载';
      dlBtn.addEventListener('click', () => {
        downloadEntry(entry);
      });

      footer.append(detailBtn, useRefBtn, continueBtn, dlBtn);
      card.append(header, stage, footer);
      return card;
    });

    gridEl.replaceChildren(...cards);
    syncZoomStyles();
    updateFooterState();
  }

  function close() {
    syncZoomEnabled = false;
    directLightboxMode = false;
    inspectorEntryIdx = -1;
    inspectorScale = 1;
    inspectorPan = { x: 0, y: 0 };
    syncZoomStyles();
    if (inspectorEl) inspectorEl.hidden = true;
    if (gridEl) gridEl.hidden = false;
    if (modal) modal.hidden = true;
  }

  zoomBtn?.addEventListener('click', () => {
    if (inspectorEntryIdx >= 0) {
      closeSingleInspector();
    }
    syncZoomEnabled = !syncZoomEnabled;
    syncZoomStyles();
    updateFooterState();
  });

  downloadSelectedBtn?.addEventListener('click', () => {
    const selectedEntries = entries.filter((item) => item.selected && item.images[item.index]?.dataUrl);
    const stamp = formatTimestampCompact();
    selectedEntries.forEach((entry, i) => {
      setTimeout(() => downloadEntry(entry, `${stamp}_${i + 1}`), i * 260);
    });
  });

  refreshBtn?.addEventListener('click', () => {
    inspectorEntryIdx = -1;
    onRefresh?.();
  });

  closeBtn?.addEventListener('click', close);
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });

  document.addEventListener('keydown', (event) => {
    if (!modal || modal.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (inspectorEntryIdx >= 0 && !directLightboxMode) {
        closeSingleInspector();
      } else {
        close();
      }
      return;
    }
    if (inspectorEntryIdx >= 0) {
      const withImages = getEntriesWithImages();
      if (event.key === 'ArrowLeft' && withImages.length > 1) {
        event.preventDefault();
        inspectorEntryIdx = (inspectorEntryIdx - 1 + withImages.length) % withImages.length;
        renderSingleInspector(withImages);
        updateFooterState();
      } else if (event.key === 'ArrowRight' && withImages.length > 1) {
        event.preventDefault();
        inspectorEntryIdx = (inspectorEntryIdx + 1) % withImages.length;
        renderSingleInspector(withImages);
        updateFooterState();
      }
      return;
    }
    if ((event.key === 'z' || event.key === 'Z') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      syncZoomEnabled = !syncZoomEnabled;
      syncZoomStyles();
      updateFooterState();
    }
  });

  return {
    openLoading() {
      syncZoomEnabled = false;
      directLightboxMode = false;
      inspectorEntryIdx = -1;
      entries = [];
      if (modal) modal.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      if (inspectorEl) inspectorEl.hidden = true;
      if (gridEl) {
        gridEl.hidden = false;
        gridEl.replaceChildren();
      }
      if (statusEl) statusEl.textContent = '正在抓取各窗口最新成品图…';
      if (downloadSelectedBtn) downloadSelectedBtn.disabled = true;
    },
    setResults(nextEntries) {
      directLightboxMode = false;
      entries = (nextEntries || []).map((item) => ({
        ...item,
        index: 0,
        selected: false,
        cardScale: 1,
        cardPanX: 0,
        cardPanY: 0
      }));
      render();
    },
    openSingleImage({ panelId, label, providerId, image, initialScale = 1 }) {
      if (!image?.dataUrl) return;
      syncZoomEnabled = false;
      directLightboxMode = true;
      entries = [{
        panelId,
        label,
        providerId,
        images: [image],
        index: 0,
        selected: false,
        cardScale: 1,
        cardPanX: 0,
        cardPanY: 0
      }];
      inspectorEntryIdx = 0;
      inspectorScale = clamp(initialScale, 1, 8);
      inspectorPan = { x: 0, y: 0 };
      if (modal) modal.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      render();
    },
    mergeSiblingResults(nextEntries, focusPanelId, pinnedImage = null) {
      if (!modal || modal.hidden || inspectorEntryIdx < 0) return;
      const merged = (nextEntries || [])
        .map((item) => {
          const imgs = Array.isArray(item.images) ? [...item.images] : [];
          if (item.panelId === focusPanelId && pinnedImage?.dataUrl) {
            const exists = imgs.some((im) => im.dataUrl === pinnedImage.dataUrl);
            if (!exists) imgs.unshift(pinnedImage);
          }
          return {
            ...item,
            images: imgs,
            index: 0,
            selected: false,
            cardScale: 1,
            cardPanX: 0,
            cardPanY: 0
          };
        })
        .filter((item) => item.images.length > 0);
      if (!merged.length) return;
      entries = merged;
      const foundIdx = merged.findIndex((item) => item.panelId === focusPanelId);
      inspectorEntryIdx = foundIdx >= 0 ? foundIdx : 0;
      if (pinnedImage?.dataUrl && merged[inspectorEntryIdx]) {
        const imgIdx = merged[inspectorEntryIdx].images.findIndex((im) => im.dataUrl === pinnedImage.dataUrl);
        if (imgIdx >= 0) merged[inspectorEntryIdx].index = imgIdx;
      }
      renderSingleInspector(entries);
      updateFooterState();
    },
    close
  };
}
