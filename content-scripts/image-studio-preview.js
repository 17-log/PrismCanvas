// Adds quick actions ("Continue here", "Use as ref", & "Open original chat") under generated images in the provider frame,
// and exposes image collection for the host side-by-side output comparator.
(function() {
  'use strict';

  const BAR_MARKER = 'data-prismcanvas-image-studio-bar';
  const ZOOM_MARKER = 'data-prismcanvas-image-studio-zoom';
  const ACTION_MARKER = 'data-prismcanvas-image-studio-open';
  const EXPAND_MARKER = 'data-prismcanvas-image-studio-expand';
  const REGEN_MARKER = 'data-prismcanvas-image-studio-regenerate';
  const CONTINUE_MARKER = 'data-prismcanvas-image-studio-continue';
  const USE_REF_MARKER = 'data-prismcanvas-image-studio-use-ref';
  const INTERACTIVE = 'button, a[href], [role="button"], [role="link"]';
  const USER_CONTENT = 'user-query, [data-turn="user"], [data-message-author-role="user"], [class~="group/user-message"], [data-user-message-bubble="true"]';
  const EXCLUDED_AREA = `${USER_CONTENT}, nav, aside, header, form, [role="navigation"], [role="menu"], [hidden], [aria-hidden="true"]`;
  const CHATGPT_REPLY = ':is([data-turn="assistant"], [data-message-author-role="assistant"], [data-response-body])';
  const CHATGPT_IMAGE = ':is([class~="group/imagegen-image"], [data-testid="generated-image-preview"], [class~="group/generated-image-preview"])';
  const PROVIDER_IMAGES = {
    chatgpt: [
      '[data-testid="generated-image-preview"] img',
      '[data-testid="generated-image-gallery"] img',
      '[class~="group/generated-image-preview"] img',
      'main [data-testid*="imagegen" i] img',
      'main [class*="imagegen" i] img',
      `main ${CHATGPT_IMAGE} img`,
      `${CHATGPT_REPLY} ${CHATGPT_IMAGE} img`,
      `${CHATGPT_REPLY} img[alt^="Generated image" i]`,
      `${CHATGPT_REPLY} img[alt^="生成的图像"]`,
      `${CHATGPT_REPLY} img[alt^="生成的图片"]`,
      `${CHATGPT_REPLY} img[alt^="已生成图像"]`,
      `${CHATGPT_REPLY} img[alt^="已生成的图"]`,
      `${CHATGPT_REPLY} img[src*="oaiusercontent.com"]`,
      `${CHATGPT_REPLY} img[src*="/backend-api/estuary/"]`,
      `${CHATGPT_REPLY} img[src*="/backend-api/files/"]`,
      `${CHATGPT_REPLY} img`
    ].join(', '),
    gemini: [
      'model-response generated-image img',
      'model-response single-image.generated-image img',
      'model-response single-image img',
      'model-response img[alt^="AI generated" i]',
      'model-response img[alt*="生成"]',
      'model-response img[src*="googleusercontent.com"]',
      'model-response img'
    ].join(', ')
  };
  const CONVERSATION_PATHS = {
    chatgpt: /^\/(?:(?:(?:g\/[^/]+|work|images)\/)?c\/[^/]+|images\/(?!create\/?$)[a-z0-9_-]{6,})\/?$/i,
    gemini: /^(?:\/u\/\d+)?\/app\/[^/]+\/?$/
  };

  let controller = null;
  let activeProvider = null;

  function isCurrentConversation(provider) {
    return CONVERSATION_PATHS[provider].test(window.location.pathname)
      && new URLSearchParams(window.location.search).get('temporary-chat') !== 'true';
  }

  function isLikelyGeneratedPreview(provider, image) {
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) return false;
    if (image.closest(EXCLUDED_AREA)) return false;

    const { width, height } = image.getBoundingClientRect();
    if (width < 120 || height < 120 || window.getComputedStyle(image).visibility !== 'visible') {
      return false;
    }

    // Explicit generated-image markers can pass with >= 120px rendered size.
    const explicit = provider === 'chatgpt'
      ? Boolean(image.closest(`${CHATGPT_IMAGE}, [data-testid="generated-image-gallery"]`) || /^(?:generated image|生成的图|已生成)/i.test(image.alt || ''))
      : Boolean(image.closest('generated-image, single-image.generated-image') || /ai generated|生成/i.test(image.alt || ''));
    if (explicit) {
      return true;
    }

    // Generic fallback for localized/restructured assistant images: require substantial resolution & dimensions
    // so avatars, favicons, badges, and small inline icons are never annotated.
    const rawSrc = image.getAttribute('src') || '';
    const srcForHint = rawSrc.startsWith('data:') ? rawSrc.slice(0, 48) : rawSrc;
    if (/favicon|avatar|profile|logo|icon|emoji/i.test(`${srcForHint} ${image.className || ''} ${image.alt || ''}`)) {
      return false;
    }
    return image.naturalWidth >= 256 && image.naturalHeight >= 256 && width >= 160 && height >= 160;
  }

  function isHorizontalOrClippedLayoutParent(parent, child) {
    if (!parent || parent === document.body) return false;
    if (parent.matches('figure, picture')) return true;
    const style = window.getComputedStyle(parent);
    const display = style.display || '';
    if (display === 'inline' || display === 'inline-block') {
      return true;
    }
    if (display === 'flex' || display === 'inline-flex') {
      const dir = style.flexDirection || 'row';
      if (!dir.startsWith('column')) return true;
    }
    if (display === 'grid' || display === 'inline-grid') {
      const autoFlow = style.gridAutoFlow || '';
      const cols = (style.gridTemplateColumns || '').trim();
      if (autoFlow.includes('column') || (cols && cols !== 'none' && cols.includes(' '))) {
        return true;
      }
    }
    const clips = style.overflowX === 'hidden' || style.overflowY === 'hidden' || style.overflowX === 'clip' || style.overflowY === 'clip';
    if (clips) {
      const childRect = child.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      if (style.aspectRatio !== 'auto' || (parentRect.height > 0 && parentRect.height <= childRect.height + 16)) {
        return true;
      }
    }
    return false;
  }

  const MESSAGE_ROOT_BOUNDARY = '[data-message-author-role="assistant"], [data-turn="assistant"], [data-response-body], model-response, article, main, body';

  function findActionAnchor(image) {
    // Prefer the outer generated-image gallery container first so the bar is never
    // placed inside a fixed-height overflow-hidden inner tile or side-by-side thumbnail flex row.
    let anchor = image.closest('[data-testid="generated-image-gallery"]')
      || image.closest(`generated-image, single-image, ${CHATGPT_IMAGE}, picture`)
      || image;

    // Climb past interactive controls AND horizontal flex/grid rows (e.g. ChatGPT's [main image + side thumbnails] row)
    // so inserting the action bar never squeezes the image horizontally or triggers layout oscillation.
    for (let guard = 0; guard < 8 && anchor.parentElement; guard += 1) {
      const parent = anchor.parentElement;
      if (parent.matches(MESSAGE_ROOT_BOUNDARY)) break;
      const interactiveAncestor = parent.closest(INTERACTIVE);
      if (interactiveAncestor && !interactiveAncestor.matches(MESSAGE_ROOT_BOUNDARY)) {
        anchor = interactiveAncestor;
        continue;
      }
      if (isHorizontalOrClippedLayoutParent(parent, anchor)) {
        anchor = parent;
        continue;
      }
      break;
    }
    return anchor;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('read-failed'));
      reader.readAsDataURL(blob);
    });
  }

  async function extractImagePayload(image) {
    const src = image.currentSrc || image.getAttribute('src') || '';
    const baseMeta = {
      width: image.naturalWidth || 0,
      height: image.naturalHeight || 0,
      alt: (image.alt || '').trim().slice(0, 120),
      conversationUrl: window.location.href
    };
    if (!src) return null;
    if (/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(src)) {
      const mimeMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,/i.exec(src);
      return { ...baseMeta, dataUrl: src, mimeType: mimeMatch ? mimeMatch[1] : 'image/png' };
    }
    // 1) Try same-session fetch (handles blob:https://chatgpt.com/... & CORS-permitted CDNs at full native bytes)
    if (!src.startsWith('data:')) {
      try {
        const response = await fetch(src, { credentials: 'include' });
        if (response.ok) {
          const blob = await response.blob();
          if (blob && blob.size > 0 && blob.size <= 20 * 1024 * 1024) {
            const dataUrl = await blobToDataUrl(blob);
            if (/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(dataUrl)) {
              return {
                ...baseMeta,
                dataUrl,
                mimeType: blob.type && blob.type.startsWith('image/') ? blob.type : 'image/png',
                size: blob.size
              };
            }
          }
        }
      } catch {
        // Fall through to canvas or host background fetch.
      }
    }
    // 2) Try untainted canvas copy
    try {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(image, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.startsWith('data:image/')) {
          return { ...baseMeta, dataUrl, mimeType: 'image/png' };
        }
      }
    } catch {
      // Cross-origin tainted canvas: hand off HTTPS URL to host extension background worker.
    }
    if (/^https?:\/\//i.test(src)) {
      return { ...baseMeta, imageUrl: src };
    }
    return null;
  }

  function findDistinctPreviewImages(provider) {
    const selector = PROVIDER_IMAGES[provider];
    if (!selector) return [];
    const previews = Array.from(document.querySelectorAll(selector))
      .filter(img => isLikelyGeneratedPreview(provider, img));
    const seenAnchors = new Set();
    const result = [];
    for (const image of previews) {
      const anchor = findActionAnchor(image);
      if (seenAnchors.has(anchor)) continue;
      seenAnchors.add(anchor);
      result.push({ image, anchor });
    }
    return result;
  }

  function triggerChatgptNativeImageEditor(image, anchor) {
    if (!image || !image.isConnected) return;
    // Do nothing if ChatGPT's native image dialog/editor is already open
    const existingDialog = document.querySelector('[role="dialog"]');
    if (existingDialog && existingDialog.querySelector('img')) {
      return;
    }
    const scope = anchor && anchor.isConnected ? anchor : image.parentElement;
    if (scope) {
      const buttons = Array.from(scope.querySelectorAll('button, [role="button"]')).filter(
        (el) => !el.closest(`[${BAR_MARKER}]`)
      );
      const editBtn = buttons.find((el) => {
        const txt = (el.textContent || '').trim();
        const aria = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
        return /^(?:编辑|编辑图像|编辑图片|edit|edit image)$/i.test(txt) ||
          /(?:编辑图像|编辑图片|^编辑$|\bedit image\b)/i.test(aria);
      });
      if (editBtn) {
        editBtn.click();
        return;
      }
    }
    const clickableWrap = image.closest('button, [role="button"]');
    if (clickableWrap && !clickableWrap.closest(`[${BAR_MARKER}]`)) {
      clickableWrap.click();
      return;
    }
    image.click();
  }

  function findPrecedingUserPrompt(image) {
    if (!image || !image.isConnected) return '';
    const turnSelector = 'user-query, [data-message-author-role="user"], [data-turn="user"], [class~="group/user-message"], [data-user-message-bubble="true"], article';
    const allNodes = Array.from(document.querySelectorAll(turnSelector));
    let latestPrompt = '';
    for (const node of allNodes) {
      if (node.contains(image)) continue;
      // node comes before image in document order
      if ((node.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING) === 0) continue;
      const isUser = node.matches('user-query, [data-message-author-role="user"], [data-turn="user"], [class~="group/user-message"], [data-user-message-bubble="true"]') ||
        Boolean(node.querySelector('[data-message-author-role="user"], [data-user-message-bubble="true"], user-query'));
      if (!isUser) continue;
      const bubble = node.querySelector('[data-user-message-bubble="true"], .query-text, .query-text-line, .whitespace-pre-wrap') || node;
      const clone = bubble.cloneNode(true);
      clone.querySelectorAll('button, [role="button"], .sr-only, .cdk-visually-hidden, [aria-hidden="true"], svg').forEach((el) => el.remove());
      const txt = (clone.innerText || clone.textContent || '')
        .replace(/^(?:你说|你說|you said)\s*[:：]?\s*/i, '')
        .trim();
      if (txt) latestPrompt = txt;
    }
    return latestPrompt;
  }

  function createController(provider, onOpen, onContinue, onUseAsRef, onExpand, onZoom, onRegenerate) {
    const actions = new Map();
    let zoomLabel = '放大看图';
    let openLabel = 'Open original chat';
    let expandLabel = provider === 'chatgpt' ? '大屏改图' : '大屏查看';
    let regenLabel = '重新生成';
    let continueLabel = 'Continue here';
    let useRefLabel = 'Use as ref';
    let useRefDoneLabel = 'Added ✓';
    let scanTimer = null;

    function openConversation(event) {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
        || !isCurrentConversation(provider)) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      onOpen(window.location.href);
    }

    async function zoomImageInWorkbench(event, image, button) {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (typeof onZoom !== 'function' || button.disabled) return;
      button.disabled = true;
      try {
        const payload = await extractImagePayload(image);
        if (payload) {
          onZoom(payload);
        }
      } finally {
        button.disabled = false;
      }
    }

    function expandPanelInWorkbench(event, image, anchor) {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      onExpand?.();
      window.setTimeout(() => {
        try {
          image?.scrollIntoView({ block: 'center', behavior: 'instant' });
          if (provider === 'chatgpt') {
            triggerChatgptNativeImageEditor(image, anchor);
          }
        } catch {
          // ignore
        }
      }, 90);
    }

    function regenerateInWorkbench(event, image, button) {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (typeof onRegenerate !== 'function' || button.disabled) return;
      button.disabled = true;
      const promptText = findPrecedingUserPrompt(image);
      onRegenerate({
        promptText,
        url: window.location.href
      });
      window.setTimeout(() => {
        button.disabled = false;
      }, 900);
    }

    function continueInWorkbench(event) {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      onContinue?.();
    }

    async function useImageAsReference(event, image, button) {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (typeof onUseAsRef !== 'function' || button.disabled) return;
      button.disabled = true;
      const originalText = useRefLabel;
      button.textContent = '…';
      try {
        const payload = await extractImagePayload(image);
        if (payload) {
          onUseAsRef(payload);
          button.dataset.state = 'done';
          button.textContent = useRefDoneLabel;
          window.setTimeout(() => {
            delete button.dataset.state;
            button.textContent = useRefLabel;
            button.disabled = false;
          }, 1200);
          return;
        }
      } catch {
        // Restore button on error
      }
      button.textContent = originalText;
      button.disabled = false;
    }

    const thrashGuard = new WeakMap(); // image -> { count, windowStart, locked }

    function isStillValidMountedImage(image) {
      if (!image || !image.isConnected || !image.naturalWidth || !image.naturalHeight) return false;
      if (image.closest(EXCLUDED_AREA)) return false;
      const style = window.getComputedStyle(image);
      return style.display !== 'none' && style.visibility === 'visible';
    }

    function recordMountCycle(image) {
      const now = Date.now();
      const prev = thrashGuard.get(image);
      if (!prev || now - prev.windowStart > 2500) {
        thrashGuard.set(image, { count: 1, windowStart: now, locked: false });
        return true;
      }
      prev.count += 1;
      if (prev.count > 3) {
        prev.locked = true;
        return false;
      }
      return !prev.locked;
    }

    function scan() {
      scanTimer = null;
      const canOpen = isCurrentConversation(provider);
      const distinct = findDistinctPreviewImages(provider);
      const kept = new Map(distinct.map(item => [item.image, item.anchor]));

      for (const [image, entry] of actions) {
        if (!kept.has(image)) {
          // Hysteresis: keep already-mounted bar stable during transient animations/resizes
          // unless the image was genuinely removed/hidden or replaced by another image on the same anchor.
          const currentAnchor = isStillValidMountedImage(image) ? findActionAnchor(image) : null;
          const anchorClaimedByOther = currentAnchor && Array.from(kept.values()).includes(currentAnchor);
          if (currentAnchor && entry.bar.isConnected && !anchorClaimedByOther) {
            kept.set(image, currentAnchor);
            continue;
          }
          entry.bar.remove();
          actions.delete(image);
        } else if (!entry.bar.isConnected) {
          actions.delete(image);
        }
      }

      for (const [image, anchor] of kept) {
        if (thrashGuard.get(image)?.locked) continue;
        let entry = actions.get(image);
        if (!entry) {
          if (!recordMountCycle(image)) continue;
          const bar = document.createElement('div');
          bar.setAttribute(BAR_MARKER, '');

          const zoomBtn = document.createElement('button');
          zoomBtn.type = 'button';
          zoomBtn.setAttribute(ZOOM_MARKER, '');
          zoomBtn.addEventListener('click', (event) => {
            void zoomImageInWorkbench(event, image, zoomBtn);
          });

          const expandBtn = document.createElement('button');
          expandBtn.type = 'button';
          expandBtn.setAttribute(EXPAND_MARKER, '');
          expandBtn.addEventListener('click', (event) => expandPanelInWorkbench(event, image, entry?.anchor || anchor));

          const regenBtn = document.createElement('button');
          regenBtn.type = 'button';
          regenBtn.setAttribute(REGEN_MARKER, '');
          regenBtn.addEventListener('click', (event) => regenerateInWorkbench(event, image, regenBtn));

          const continueBtn = document.createElement('button');
          continueBtn.type = 'button';
          continueBtn.setAttribute(CONTINUE_MARKER, '');
          continueBtn.addEventListener('click', continueInWorkbench);

          const useRefBtn = document.createElement('button');
          useRefBtn.type = 'button';
          useRefBtn.setAttribute(USE_REF_MARKER, '');
          useRefBtn.addEventListener('click', (event) => {
            void useImageAsReference(event, image, useRefBtn);
          });

          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.setAttribute(ACTION_MARKER, '');
          openBtn.addEventListener('click', openConversation);

          bar.append(zoomBtn, expandBtn, regenBtn, continueBtn, useRefBtn, openBtn);
          entry = { bar, zoomBtn, expandBtn, regenBtn, continueBtn, useRefBtn, openBtn, anchor: null };
          actions.set(image, entry);
        }
        if (entry.anchor !== anchor || entry.bar.parentElement !== anchor.parentElement) {
          anchor.after(entry.bar);
          entry.anchor = anchor;
        }
        entry.zoomBtn.hidden = typeof onZoom !== 'function';
        if (entry.zoomBtn.textContent !== zoomLabel) {
          entry.zoomBtn.textContent = zoomLabel;
        }
        // Only ChatGPT has a native interactive image canvas editor ("标注 / 移除背景 / 擦除");
        // on Gemini, stretching the chat webpage doesn't enlarge the image, so keep only "放大看图"!
        entry.expandBtn.hidden = provider !== 'chatgpt' || typeof onExpand !== 'function';
        if (entry.expandBtn.textContent !== expandLabel) {
          entry.expandBtn.textContent = expandLabel;
        }
        entry.regenBtn.hidden = typeof onRegenerate !== 'function';
        if (entry.regenBtn.textContent !== regenLabel) {
          entry.regenBtn.textContent = regenLabel;
        }
        entry.continueBtn.hidden = typeof onContinue !== 'function';
        if (entry.continueBtn.textContent !== continueLabel) {
          entry.continueBtn.textContent = continueLabel;
        }
        entry.useRefBtn.hidden = typeof onUseAsRef !== 'function';
        if (!entry.useRefBtn.disabled && entry.useRefBtn.dataset.state !== 'done' && entry.useRefBtn.textContent !== useRefLabel) {
          entry.useRefBtn.textContent = useRefLabel;
        }
        entry.openBtn.hidden = !canOpen;
        if (entry.openBtn.textContent !== openLabel) {
          entry.openBtn.textContent = openLabel;
        }
      }
    }

    function scheduleScan() {
      if (scanTimer === null) {
        scanTimer = window.setTimeout(scan, 120);
      }
    }

    function isOwnStudioNode(node) {
      return node instanceof Element && (node.hasAttribute(BAR_MARKER) || Boolean(node.closest(`[${BAR_MARKER}]`)));
    }

    new MutationObserver((mutations) => {
      const hasExternalChange = mutations.some((mutation) => {
        if (mutation.type === 'attributes') {
          return !isOwnStudioNode(mutation.target);
        }
        for (const node of mutation.addedNodes) {
          if (!isOwnStudioNode(node)) return true;
        }
        for (const node of mutation.removedNodes) {
          if (!isOwnStudioNode(node)) return true;
        }
        return false;
      });
      if (hasExternalChange) {
        scheduleScan();
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['alt', 'src', 'aria-hidden', 'hidden']
    });
    document.addEventListener('load', (event) => {
      if (event.target instanceof HTMLImageElement) {
        scheduleScan();
      }
    }, true);
    window.addEventListener('resize', scheduleScan);
    window.addEventListener('popstate', scheduleScan);
    window.navigation?.addEventListener('currententrychange', scheduleScan);

    return function updateLabels(labels) {
      if (typeof labels === 'string') {
        if (labels.trim()) openLabel = labels.trim().slice(0, 120);
      } else if (labels && typeof labels === 'object') {
        if (typeof labels.zoomLabel === 'string' && labels.zoomLabel.trim()) {
          zoomLabel = labels.zoomLabel.trim().slice(0, 120);
        }
        if (typeof labels.openLabel === 'string' && labels.openLabel.trim()) {
          openLabel = labels.openLabel.trim().slice(0, 120);
        }
        if (typeof labels.expandLabel === 'string' && labels.expandLabel.trim()) {
          expandLabel = labels.expandLabel.trim().slice(0, 120);
        }
        if (typeof labels.regenLabel === 'string' && labels.regenLabel.trim()) {
          regenLabel = labels.regenLabel.trim().slice(0, 120);
        }
        if (typeof labels.continueLabel === 'string' && labels.continueLabel.trim()) {
          continueLabel = labels.continueLabel.trim().slice(0, 120);
        }
        if (typeof labels.useRefLabel === 'string' && labels.useRefLabel.trim()) {
          useRefLabel = labels.useRefLabel.trim().slice(0, 120);
        }
        if (typeof labels.useRefDoneLabel === 'string' && labels.useRefDoneLabel.trim()) {
          useRefDoneLabel = labels.useRefDoneLabel.trim().slice(0, 120);
        }
      }
      scheduleScan();
    };
  }

  async function collectGeneratedImages(providerOverride = null, limit = 6) {
    const provider = providerOverride || activeProvider;
    if (!provider || !Object.hasOwn(PROVIDER_IMAGES, provider)) {
      return [];
    }
    const distinct = findDistinctPreviewImages(provider);
    // Newest images first
    const picked = distinct.slice(-Math.max(1, limit)).reverse();
    const out = [];
    for (const { image } of picked) {
      const payload = await extractImagePayload(image);
      if (payload) {
        out.push(payload);
      }
    }
    return out;
  }

  // This interface is used exclusively after the main content script has checked the
  // panel message origin and confirmed this is the top-level extension's own frame.
  window.PrismCanvasStudioPreview = Object.freeze({
    enable(provider, labels, onOpen, onContinue, onUseAsRef, onExpand, onZoom, onRegenerate) {
      if (!Object.hasOwn(PROVIDER_IMAGES, provider)) {
        return;
      }
      activeProvider = provider;
      controller ??= createController(provider, onOpen, onContinue, onUseAsRef, onExpand, onZoom, onRegenerate);
      controller(labels);
    },
    collect(providerOverride = null, limit = 6) {
      return collectGeneratedImages(providerOverride, limit);
    }
  });
})();
