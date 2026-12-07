// Lightweight Pre-Send Reference Image Annotator & Aspect-Ratio Padder
// Runs non-destructively inside #workspace-reference-preview dialog.

const ASPECT_RATIOS = Object.freeze([
  { id: 'orig', label: '原比例', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 }
]);

const PAD_COLORS = Object.freeze([
  { id: '#ffffff', label: '纯白底' },
  { id: '#f3f4f6', label: '浅灰底' },
  { id: '#111318', label: '深黑底' }
]);

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败'));
    img.src = src;
  });
}

function estimateDataUrlBytes(dataUrl) {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const b64Len = dataUrl.length - comma - 1;
  return Math.round((b64Len * 3) / 4);
}

export function createReferenceImageEditor({
  dialog,
  imageEl,
  canvasEl,
  toolbarEl,
  toggleEditBtn,
  metaEl,
  saveBtn,
  resetBtn,
  undoBtn,
  clearBtn,
  toolButtons,
  ratioButtons,
  padColorButtons,
  onSave
}) {
  let currentAttachment = null;
  let sourceImage = null;
  let editMode = false;
  let activeTool = 'brush'; // 'brush' | 'rect'
  let activeRatio = 'orig';
  let activePadColor = '#ffffff';
  let shapes = []; // { type: 'brush', points: [{x,y}] } | { type: 'rect', x1, y1, x2, y2 }
  let draftShape = null;
  let isDrawing = false;

  function computeTargetCanvasDimensions(natW, natH, ratioId) {
    const spec = ASPECT_RATIOS.find((item) => item.id === ratioId);
    if (!spec || !spec.ratio) {
      return { width: natW, height: natH, drawX: 0, drawY: 0, drawW: natW, drawH: natH };
    }
    const targetRatio = spec.ratio;
    const srcRatio = natW / natH;
    let width = natW;
    let height = natH;
    if (srcRatio > targetRatio) {
      // Source is wider than target -> expand height
      height = Math.round(natW / targetRatio);
    } else if (srcRatio < targetRatio) {
      // Source is taller than target -> expand width
      width = Math.round(natH * targetRatio);
    }
    // Keep max dimension reasonable (<= 2048px) so PNG export stays snappy and well under upload limits
    const maxDim = Math.max(width, height);
    const scale = maxDim > 2048 ? 2048 / maxDim : 1;
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));
    const drawW = Math.max(1, Math.round(natW * scale));
    const drawH = Math.max(1, Math.round(natH * scale));
    return {
      width: outW,
      height: outH,
      drawX: Math.round((outW - drawW) / 2),
      drawY: Math.round((outH - drawH) / 2),
      drawW,
      drawH
    };
  }

  function renderCanvas() {
    if (!sourceImage || !canvasEl) return;
    const dims = computeTargetCanvasDimensions(sourceImage.naturalWidth, sourceImage.naturalHeight, activeRatio);
    canvasEl.width = dims.width;
    canvasEl.height = dims.height;
    // Ensure small crops/icons still present a comfortable drawing surface in CSS pixels
    const longest = Math.max(dims.width, dims.height);
    if (longest > 0 && longest < 380) {
      const displayScale = 380 / longest;
      canvasEl.style.width = `${Math.round(dims.width * displayScale)}px`;
      canvasEl.style.height = `${Math.round(dims.height * displayScale)}px`;
    } else {
      canvasEl.style.width = '';
      canvasEl.style.height = '';
    }

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dims.width, dims.height);

    if (activeRatio !== 'orig') {
      ctx.fillStyle = activePadColor;
      ctx.fillRect(0, 0, dims.width, dims.height);
    }
    ctx.drawImage(sourceImage, dims.drawX, dims.drawY, dims.drawW, dims.drawH);

    const strokeScale = Math.max(3, Math.round(Math.min(dims.width, dims.height) * 0.008));
    const allShapes = draftShape ? [...shapes, draftShape] : shapes;
    for (const shape of allShapes) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (shape.type === 'brush' && shape.points.length > 0) {
        const drawPath = () => {
          ctx.beginPath();
          ctx.moveTo(shape.points[0].x * dims.width, shape.points[0].y * dims.height);
          for (let i = 1; i < shape.points.length; i += 1) {
            ctx.lineTo(shape.points[i].x * dims.width, shape.points[i].y * dims.height);
          }
          if (shape.points.length === 1) {
            ctx.lineTo(shape.points[0].x * dims.width + 0.1, shape.points[0].y * dims.height + 0.1);
          }
          ctx.stroke();
        };
        // Subtle white outer halo so red stroke stays visible on dark surfaces
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = strokeScale + 4;
        drawPath();
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = strokeScale;
        drawPath();
      } else if (shape.type === 'rect') {
        const x = Math.min(shape.x1, shape.x2) * dims.width;
        const y = Math.min(shape.y1, shape.y2) * dims.height;
        const w = Math.abs(shape.x2 - shape.x1) * dims.width;
        const h = Math.abs(shape.y2 - shape.y1) * dims.height;
        ctx.fillStyle = 'rgba(255, 59, 48, 0.12)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = strokeScale + 3;
        ctx.strokeRect(x, y, w, h);
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = strokeScale;
        ctx.strokeRect(x, y, w, h);
      }
      ctx.restore();
    }

    if (metaEl) {
      const ratioTag = activeRatio !== 'orig' ? ` · ${activeRatio}` : '';
      const markTag = shapes.length ? ` · ${shapes.length}处标注` : '';
      metaEl.textContent = `${dims.width} × ${dims.height}${ratioTag}${markTag}`;
    }
    syncControlStates();
  }

  function syncControlStates() {
    if (toolbarEl) toolbarEl.hidden = !editMode;
    if (imageEl) imageEl.hidden = editMode;
    if (canvasEl) canvasEl.hidden = !editMode;
    if (toggleEditBtn) {
      toggleEditBtn.setAttribute('aria-pressed', String(editMode));
      toggleEditBtn.classList.toggle('is-active', editMode);
    }
    if (undoBtn) undoBtn.disabled = shapes.length === 0;
    if (clearBtn) clearBtn.disabled = shapes.length === 0;
    if (resetBtn) {
      const hasOrigin = Boolean(currentAttachment?.originalDataUrl && currentAttachment.originalDataUrl !== currentAttachment.dataUrl);
      const hasPending = shapes.length > 0 || activeRatio !== 'orig';
      resetBtn.disabled = !hasOrigin && !hasPending;
    }
    toolButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === activeTool));
    });
    ratioButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.ratio === activeRatio));
    });
    padColorButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.padColor === activePadColor));
      btn.disabled = activeRatio === 'orig';
    });
  }

  function getNormalizedPointer(event) {
    const rect = canvasEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  }

  canvasEl?.addEventListener('pointerdown', (event) => {
    if (!editMode || event.button !== 0) return;
    event.preventDefault();
    canvasEl.setPointerCapture?.(event.pointerId);
    isDrawing = true;
    const pt = getNormalizedPointer(event);
    if (activeTool === 'brush') {
      draftShape = { type: 'brush', points: [pt] };
    } else {
      draftShape = { type: 'rect', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    }
    renderCanvas();
  });

  canvasEl?.addEventListener('pointermove', (event) => {
    if (!isDrawing || !draftShape) return;
    event.preventDefault();
    const pt = getNormalizedPointer(event);
    if (draftShape.type === 'brush') {
      const last = draftShape.points[draftShape.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.004) {
        draftShape.points.push(pt);
        renderCanvas();
      }
    } else {
      draftShape.x2 = pt.x;
      draftShape.y2 = pt.y;
      renderCanvas();
    }
  });

  const finishStroke = () => {
    if (!isDrawing || !draftShape) return;
    isDrawing = false;
    const validRect = draftShape.type === 'rect' &&
      (Math.abs(draftShape.x2 - draftShape.x1) > 0.01 || Math.abs(draftShape.y2 - draftShape.y1) > 0.01);
    if (draftShape.type === 'brush' || validRect) {
      shapes.push(draftShape);
    }
    draftShape = null;
    renderCanvas();
  };
  canvasEl?.addEventListener('pointerup', finishStroke);
  canvasEl?.addEventListener('pointercancel', finishStroke);

  toggleEditBtn?.addEventListener('click', () => {
    if (!sourceImage) return;
    editMode = !editMode;
    if (editMode) renderCanvas();
    else syncControlStates();
  });

  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTool = btn.dataset.tool || 'brush';
      syncControlStates();
    });
  });

  ratioButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeRatio = btn.dataset.ratio || 'orig';
      renderCanvas();
    });
  });

  padColorButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activePadColor = btn.dataset.padColor || '#ffffff';
      renderCanvas();
    });
  });

  undoBtn?.addEventListener('click', () => {
    if (shapes.length > 0) {
      shapes.pop();
      renderCanvas();
    }
  });

  clearBtn?.addEventListener('click', () => {
    shapes = [];
    renderCanvas();
  });

  resetBtn?.addEventListener('click', async () => {
    if (!currentAttachment) return;
    shapes = [];
    activeRatio = 'orig';
    const origUrl = currentAttachment.originalDataUrl || currentAttachment.dataUrl;
    sourceImage = await loadImageElement(origUrl);
    if (currentAttachment.originalDataUrl && currentAttachment.originalDataUrl !== currentAttachment.dataUrl) {
      onSave?.({
        attachmentId: currentAttachment.id,
        dataUrl: origUrl,
        size: estimateDataUrlBytes(origUrl),
        annotated: false,
        paddedRatio: 'orig',
        reset: true
      });
      imageEl.src = origUrl;
    }
    renderCanvas();
  });

  saveBtn?.addEventListener('click', () => {
    if (!currentAttachment || !sourceImage || !canvasEl) return;
    renderCanvas();
    const outDataUrl = canvasEl.toDataURL('image/png');
    const outSize = estimateDataUrlBytes(outDataUrl);
    const hasEdits = shapes.length > 0 || activeRatio !== 'orig';
    onSave?.({
      attachmentId: currentAttachment.id,
      dataUrl: outDataUrl,
      size: outSize,
      annotated: shapes.length > 0,
      paddedRatio: activeRatio,
      modified: hasEdits
    });
    dialog.close();
  });

  return {
    async open(attachment, titleText, metaText, { startInEditMode = false } = {}) {
      currentAttachment = attachment;
      shapes = [];
      draftShape = null;
      isDrawing = false;
      activeTool = 'brush';
      activeRatio = attachment.paddedRatio || 'orig';
      activePadColor = '#ffffff';
      editMode = Boolean(startInEditMode);

      const titleEl = document.getElementById('workspace-reference-name');
      if (titleEl) titleEl.textContent = titleText;
      if (metaEl) metaEl.textContent = metaText;
      imageEl.src = attachment.dataUrl;
      imageEl.alt = attachment.name;

      // Load original untouched pixels for clean re-padding/re-editing when available
      const baseSrc = attachment.originalDataUrl || attachment.dataUrl;
      sourceImage = await loadImageElement(baseSrc).catch(() => null);
      if (!editMode && sourceImage && metaEl) {
        metaEl.textContent = `${imageEl.naturalWidth || sourceImage.naturalWidth} × ${imageEl.naturalHeight || sourceImage.naturalHeight} · ${metaText}`;
      }
      if (editMode && sourceImage) {
        renderCanvas();
      } else {
        syncControlStates();
      }
      dialog.showModal();
    }
  };
}
