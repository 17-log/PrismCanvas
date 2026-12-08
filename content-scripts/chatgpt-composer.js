// Shared lookup for ChatGPT's main & Codex/Work composers, used by every ChatGPT content script.
// Loaded before the other ChatGPT scripts (see manifest.json), so they can read
// window.PrismCanvasChatgptComposer when they need the composer, container, or send control.

(function() {
  'use strict';

  // Ordered from most specific (ChatGPT 6.x markdown/ProseMirror/Lexical & mobile composers)
  // to Codex / Work mode ("我们要构建什么？" / "随心输入") task editors and generic main editors.
  const EDITOR_SELECTORS = Object.freeze([
    'form[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"]',
    '[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"]',
    '[data-composer-markdown][contenteditable="true"]',
    'form[data-mobile-composer] textarea[data-mobile-composer-prompt]',
    '[data-mobile-composer] textarea[data-mobile-composer-prompt]',
    '#mobile-composer-prompt',
    '#prompt-textarea[contenteditable="true"]',
    'textarea#prompt-textarea',
    '#prompt-textarea',
    '[data-testid="composer-input"][contenteditable="true"]',
    'textarea[data-testid="composer-input"]',
    '[data-testid*="codex"] [contenteditable="true"]',
    '[data-testid*="codex"] textarea:not([readonly]):not([disabled])',
    'main .ProseMirror[contenteditable="true"]',
    '[role="main"] .ProseMirror[contenteditable="true"]',
    'main [data-lexical-editor="true"][contenteditable="true"]',
    '[role="main"] [data-lexical-editor="true"][contenteditable="true"]',
    'main .cm-content[contenteditable="true"]',
    '[role="main"] .cm-content[contenteditable="true"]',
    'main [contenteditable="true"][role="textbox"]',
    '[role="main"] [contenteditable="true"][role="textbox"]',
    'main textarea:not([readonly]):not([disabled])',
    '[role="main"] textarea:not([readonly]):not([disabled])'
  ]);

  const EDITOR_SELECTOR = EDITOR_SELECTORS.join(', ');
  const FALLBACK_EDITOR_SELECTOR =
    'textarea:not([readonly]):not([disabled]), [contenteditable="true"][role="textbox"], .ProseMirror[contenteditable="true"], [data-lexical-editor="true"][contenteditable="true"], .cm-content[contenteditable="true"], [contenteditable="true"]';
  const TURN_OR_GALLERY_BOUNDARY =
    '[data-message-author-role], [data-turn], [data-user-message-bubble], [class~="group/user-message"], [data-response-body], [data-testid^="conversation-turn-"], [data-testid="generated-image-gallery"], [data-testid="generated-image-preview"], [data-testid*="image-library"], [data-testid*="media-grid"], [data-prismcanvas-image-studio-bar], [data-prismcanvas-missing-image-bar], article, figure';
  const EXCLUDED_EDITOR_AREA =
    `nav, aside, header, [role="navigation"], [data-testid*="sidebar"], ${TURN_OR_GALLERY_BOUNDARY}`;
  const CONTROL_SELECTOR = 'button, [role="button"], input[type="submit"]';
  const SEND_ID = /(?:^|[-_])(?:send|submit|run|create|generate)(?:[-_](?:prompt|message|task|image|button|btn))?$/i;
  const SEND_LABEL =
    /^(?:send(?: (?:message|prompt|to (?:chatgpt|codex)))?|submit(?: (?:message|prompt|task))?|create(?: (?:an? )?image)?|generate(?: (?:an? )?image)?|ask(?: (?:chatgpt|codex))?|run(?: task)?|start(?: task)?|create task|发送(?:消息|提示(?:词)?|给\s*chatgpt)?|傳送(?:訊息|提示(?:詞)?)?|提交(?:消息|提示|任务|任務)?|创建(?:新)?(?:图像|图片)?|生成(?:新)?(?:图像|图片)?|开始(?:构建|任务)|開始(?:構建|任務)|运行(?:任务)?|送信|メッセージを送信|보내기|enviar|envoyer|senden|invia|отправить)(?:\s*\((?:enter|return|回车|換行)\))?$/i;
  const NON_SEND_LABEL =
    /stop|cancel|voice|audio|speech|microphone|mic\b|dictat|listen|record|attach(?:ment)?|upload|add files?|plus|model|mode|cloud|branch|repo|environment|search|new chat|regenerate|try again|停止|取消|语音|語音|音频|麦克风|麥克風|听写|聽寫|录音|錄音|附件|上传|上傳|添加|模型|模式|云端|雲端|分支|仓库|倉庫|搜索|新聊天|新建|重新生成|重试/i;
  const NON_SEND_TESTID =
    /stop|cancel|voice|audio|speech|mic|dictat|attach|upload|plus|model|mode|branch|repo|env|new-chat|sidebar|close|clear|regenerate/i;
  const OTHER_CONTROL_AREA = `nav, aside, [role="navigation"], [role="menu"], [role="listbox"], ${TURN_OR_GALLERY_BOUNDARY}`;
  const COMPOSER_BOUNDARY = 'main, [role="main"], body, nav, header, aside';

  function isRendered(element, { minWidth = 16, minHeight = 12 } = {}) {
    if (!element || !element.isConnected) return false;
    if (element.closest('[hidden], [inert], [aria-hidden="true"], .sr-only, .visually-hidden')) return false;
    const rects = element.getClientRects();
    if (!rects || !rects.length) return false;
    const style = getComputedStyle(element);
    if (style.visibility !== 'visible' || style.display === 'none' || Number.parseFloat(style.opacity || '1') === 0) {
      return false;
    }
    const rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null;
    if (rect && (rect.width > 0 || rect.height > 0)) {
      if (rect.width < minWidth || rect.height < minHeight) {
        return false;
      }
    }
    return true;
  }

  function isEditableCandidate(element) {
    if (!element) return false;
    const tag = element.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      if (element.disabled || element.readOnly) return false;
      if (tag === 'INPUT' && !/^(?:text|search|)$/i.test(element.type || '')) return false;
      return true;
    }
    if (element.getAttribute('contenteditable') === 'false' || element.getAttribute('aria-disabled') === 'true') {
      return false;
    }
    if (element.isContentEditable || element.getAttribute('contenteditable') === 'true' || element.getAttribute('contenteditable') === '') {
      return true;
    }
    // Wrapper div#prompt-textarea holding an inner contenteditable child
    return false;
  }

  function resolveEditableNode(element) {
    if (!element) return null;
    if (isEditableCandidate(element)) return element;
    const inner = element.querySelector?.('[contenteditable="true"], textarea:not([readonly]):not([disabled])');
    return inner && isEditableCandidate(inner) ? inner : null;
  }

  function findFallbackEditor() {
    const candidates = [];
    for (const raw of document.querySelectorAll(FALLBACK_EDITOR_SELECTOR)) {
      const el = resolveEditableNode(raw);
      if (!el || el.closest(EXCLUDED_EDITOR_AREA)) continue;
      if (!isRendered(el, { minWidth: 60, minHeight: 12 })) continue;
      const rect = el.getBoundingClientRect?.();
      candidates.push({
        el,
        inForm: Boolean(el.closest('form, [data-chatgpt-composer], [data-composer], [data-testid*="composer"]')),
        top: rect ? rect.top : 0,
        width: rect ? rect.width : 0
      });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      if (a.inForm !== b.inForm) return a.inForm ? -1 : 1;
      if (Math.abs(a.top - b.top) > 40) return b.top - a.top;
      return b.width - a.width;
    });
    return candidates[0].el;
  }

  function isEditor(element) {
    if (!element) return false;
    if (element.matches?.(EDITOR_SELECTOR) && isEditableCandidate(element)) return true;
    return element === findEditor();
  }

  // ChatGPT can keep more than one composer in the DOM (or switch between Chat and Codex),
  // so prefer a visibly rendered editable node over hidden/backing nodes.
  function findEditor() {
    let firstEditable = null;
    for (const selector of EDITOR_SELECTORS) {
      for (const raw of document.querySelectorAll(selector)) {
        const element = resolveEditableNode(raw);
        if (!element || element.closest(EXCLUDED_EDITOR_AREA)) continue;
        if (isRendered(element, { minWidth: 40, minHeight: 12 })) {
          return element;
        }
        firstEditable = firstEditable || element;
      }
    }
    const fallback = findFallbackEditor();
    return fallback || firstEditable;
  }

  function findForm(editor = findEditor()) {
    return editor?.form || editor?.closest?.('form') || null;
  }

  // Modern ChatGPT 6.x and Codex/Work mode may wrap the composer in a <div> instead of <form>.
  function findComposerContainer(editor = findEditor()) {
    if (!editor) return null;
    const explicit = editor.form || editor.closest?.(
      'form, [data-chatgpt-composer], [data-mobile-composer], [data-composer], [data-testid*="composer"]'
    );
    if (explicit) return explicit;

    let bestWithButtons = null;
    let outermostSafe = editor.parentElement || editor;
    let scope = editor.parentElement;
    for (let level = 0; scope && level < 9 && !scope.matches(COMPOSER_BOUNDARY); level += 1, scope = scope.parentElement) {
      if (scope.querySelector(TURN_OR_GALLERY_BOUNDARY)) break;
      const otherEditors = [...scope.querySelectorAll(FALLBACK_EDITOR_SELECTOR)]
        .filter(other => other !== editor && !editor.contains(other) && !other.contains(editor) &&
          isRendered(other, { minWidth: 40, minHeight: 12 }));
      if (otherEditors.length > 0) break;
      outermostSafe = scope;
      if (!bestWithButtons && scope.querySelector('button, [role="button"], input[type="submit"], input[type="file"]')) {
        bestWithButtons = scope;
      } else if (bestWithButtons && level <= 6 && scope.querySelectorAll('button, [role="button"]').length >=
          bestWithButtons.querySelectorAll('button, [role="button"]').length) {
        // Expand up to the full rounded composer shell (which includes the bottom action row),
        // never climbing into a tall transcript wrapper.
        const rect = scope.getBoundingClientRect?.();
        if (!rect || rect.height <= 320) {
          bestWithButtons = scope;
        }
      }
    }
    return bestWithButtons || outermostSafe;
  }

  function getControlLabels(control) {
    return [
      control.getAttribute('aria-label'),
      control.getAttribute('title'),
      control.getAttribute('data-tooltip'),
      control.value,
      control.textContent
    ]
      .filter(value => typeof value === 'string' && value)
      .map(value => value.replace(/\s+/g, ' ').trim());
  }

  function editorHasContentOrAttachments(editor, container) {
    if (!editor) return false;
    const rawText = editor.matches?.('textarea, input')
      ? (editor.value || '')
      : (editor.innerText || editor.textContent || '');
    const cleaned = rawText.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (cleaned.length > 0) return true;
    if (!container) return false;
    return Boolean(
      container.querySelector('[class*="composer-attachment"], [data-testid*="attachment"], img[src^="blob:"], img[src^="data:image/"]')
    );
  }

  function isControlEnabled(control) {
    if (!control) return false;
    if (control.disabled || control.matches?.(':disabled')) return false;
    if (control.getAttribute('aria-disabled') === 'true' || control.getAttribute('data-disabled') === 'true') {
      return false;
    }
    return true;
  }

  function findSendButton(editor = findEditor()) {
    if (!isRendered(editor, { minWidth: 40, minHeight: 12 })) return null;
    const form = findForm(editor);
    const container = findComposerContainer(editor);

    const usable = control => {
      if (!control.matches(CONTROL_SELECTOR) || !isRendered(control, { minWidth: 16, minHeight: 16 })) return false;
      const owner = control.form || control.closest('form');
      if (form && owner && owner !== form) return false;
      const area = control.closest(OTHER_CONTROL_AREA);
      if (area && !area.contains(editor)) return false;
      const testIdAndId = `${control.dataset?.testid || ''} ${control.id || ''}`;
      if (NON_SEND_TESTID.test(testIdAndId)) return false;
      if (getControlLabels(control).some(label => NON_SEND_LABEL.test(label))) return false;
      return true;
    };

    const findNamedSend = controls =>
      controls.find(control =>
        [control.dataset?.testid, control.id].some(value => SEND_ID.test(value || ''))
      ) ||
      controls.find(control =>
        !control.hasAttribute('aria-haspopup') &&
        getControlLabels(control).some(label => SEND_LABEL.test(label))
      );

    const containerControls = [];
    const seen = new Set();
    const pushControls = root => {
      if (!root) return;
      const rawList = root.elements ? [...root.elements, ...root.querySelectorAll(CONTROL_SELECTOR)] : [...root.querySelectorAll(CONTROL_SELECTOR)];
      for (const item of rawList) {
        if (!seen.has(item) && usable(item)) {
          seen.add(item);
          containerControls.push(item);
        }
      }
    };
    pushControls(form);
    pushControls(container);

    // Tier 1 & 2: Explicit data-testid / id or localized Send/Submit aria-label/text
    const namedInContainer = findNamedSend(containerControls);
    if (namedInContainer) return namedInContainer;

    // Walk up a few extra ancestor levels in case the send control sits beside the composer box
    let scope = (container || form || editor).parentElement;
    for (let level = 0; scope && level < 5 && !scope.matches(COMPOSER_BOUNDARY); level += 1, scope = scope.parentElement) {
      if ([...scope.querySelectorAll(EDITOR_SELECTOR)].some(other => other !== editor && isRendered(other, { minWidth: 40, minHeight: 12 }))) {
        break;
      }
      const candidate = findNamedSend([...scope.querySelectorAll(CONTROL_SELECTOR)].filter(usable));
      if (candidate) return candidate;
    }

    // Tier 3: Unique enabled [type="submit"] button in the composer
    const submitters = containerControls.filter(control =>
      control.matches('[type="submit"]') && !control.hasAttribute('aria-haspopup')
    );
    if (submitters.length === 1) return submitters[0];
    const enabledSubmitter = submitters.find(isControlEnabled);
    if (enabledSubmitter) return enabledSubmitter;

    // Tier 4: Structural primary send button fallback (e.g. ChatGPT 6.x / Codex rightmost circular ↑ icon button)
    // Only engages when the editor already holds draft text or attachments (so idle voice mode is never clicked).
    if (container && editorHasContentOrAttachments(editor, container)) {
      const containerRect = container.getBoundingClientRect?.();
      const iconActionCandidates = containerControls.filter(control => {
        if (!isControlEnabled(control)) return false;
        if (control.hasAttribute('aria-haspopup') || control.getAttribute('aria-expanded') === 'true') return false;
        // Skip buttons with multi-word text labels (like "6.2 Astra 高" or "云端") unless they matched SEND_LABEL above
        const visibleText = (control.textContent || '').replace(/\s+/g, ' ').trim();
        if (visibleText.length > 0 && !SEND_LABEL.test(visibleText)) return false;
        if (!control.querySelector('svg')) return false;
        if (containerRect && containerRect.width > 120) {
          const rect = control.getBoundingClientRect?.();
          if (rect && rect.right < containerRect.left + containerRect.width * 0.45) {
            return false; // Left-side "+" / attach / tool trigger
          }
        }
        return true;
      });

      if (iconActionCandidates.length > 0) {
        // Score candidates: strongly prefer high-contrast filled circular button & rightmost position
        iconActionCandidates.sort((a, b) => {
          const styleA = getComputedStyle(a);
          const styleB = getComputedStyle(b);
          const bgA = styleA.backgroundColor || '';
          const bgB = styleB.backgroundColor || '';
          const filledA = bgA !== 'transparent' && bgA !== 'rgba(0, 0, 0, 0)' ? 1 : 0;
          const filledB = bgB !== 'transparent' && bgB !== 'rgba(0, 0, 0, 0)' ? 1 : 0;
          if (filledA !== filledB) return filledB - filledA;
          const rectA = a.getBoundingClientRect?.() || { right: 0, bottom: 0 };
          const rectB = b.getBoundingClientRect?.() || { right: 0, bottom: 0 };
          return rectB.right - rectA.right;
        });
        return iconActionCandidates[0];
      }
    }

    return null;
  }

  window.PrismCanvasChatgptComposer = Object.freeze({
    EDITOR_SELECTORS,
    isEditor,
    findEditor,
    findForm,
    findComposerContainer,
    findSendButton
  });
})();
