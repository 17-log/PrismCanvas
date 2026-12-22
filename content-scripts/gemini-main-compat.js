/**
 * Gemini Neon / Carbon / Hydrogen MAIN-World Compatibility Bridge for PrismCanvas
 *
 * Runs at `document_start` in `"world": "MAIN"` on `gemini.google.com` frames:
 * 1. Suppresses native OS file picker dialogs during automated "+" / upload-menu probing
 *    while capturing off-DOM `<input type="file">` elements created by Google's `xap-uploader`
 *    so files can be assigned directly in the MAIN world.
 * 2. Synchronizes text drafts across Quill (`__quill.setText`), Gemini Neon's
 *    `rich-textarea` / `div.textarea[role="textbox"]` (`contenteditable="true"` or
 *    `"plaintext-only"`), and `<textarea>` controls so Angular's internal signals/FormControls
 *    immediately enable the Send button even in unfocused iframes.
 * 3. Executes MAIN-world file uploads (`input` / `paste` / `drop` with native `window.File`
 *    & `window.DataTransfer`) and submit triggers (`click` / `Enter`).
 */
(function () {
  'use strict';

  if (window.__PRISMCANVAS_GEMINI_MAIN_COMPAT__) return;
  window.__PRISMCANVAS_GEMINI_MAIN_COMPAT__ = true;

  const BRIDGE_EVENT = '__prismcanvas_gemini_main_bridge__';
  const LOCATION_CHANGE_EVENT = '__prismcanvas_location_change__';
  const BRIDGE_REQ_ATTR = 'data-prismcanvas-gemini-bridge-req';
  const BRIDGE_RES_ATTR = 'data-prismcanvas-gemini-bridge-res';

  // Forward MAIN-world Angular router pushState/replaceState transitions to the isolated content script in 0ms
  for (const methodName of ['pushState', 'replaceState']) {
    const original = window.history?.[methodName];
    if (typeof original === 'function') {
      try {
        window.history[methodName] = function (...args) {
          const res = original.apply(this, args);
          try {
            window.dispatchEvent(new window.CustomEvent(LOCATION_CHANGE_EVENT));
          } catch {
            // Ignore event dispatch errors
          }
          return res;
        };
      } catch {
        // Ignore read-only history properties
      }
    }
  }

  const GEMINI_EXCLUDED_ANCESTOR =
    'user-query, model-response, nav, aside, header, mat-sidenav, bard-sidenav, side-navigation, [inert]';

  let suppressFileDialogUntil = 0;
  let pendingInterceptedFiles = null;
  let interceptedInputHandled = false;

  const origInputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function (...args) {
    if (this && this.type === 'file' && Date.now() < suppressFileDialogUntil) {
      if (pendingInterceptedFiles && !interceptedInputHandled) {
        try {
          const filesToAssign = pendingInterceptedFiles;
          pendingInterceptedFiles = null;
          interceptedInputHandled = true;
          this.files = filesToAssign;
          this.dispatchEvent(new window.Event('input', { bubbles: true, composed: true }));
          this.dispatchEvent(new window.Event('change', { bubbles: true, composed: true }));
        } catch {
          // Ignore file assignment failure on restricted input
        }
      }
      return undefined;
    }
    return origInputClick.apply(this, args);
  };

  function queryAllDeep(selector, root = document) {
    const out = [];
    try {
      out.push(...root.querySelectorAll(selector));
    } catch {
      return out;
    }
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) {
        out.push(...queryAllDeep(selector, el.shadowRoot));
      }
    }
    return out;
  }

  function isUsableMainEditor(el) {
    if (!el || el.disabled || el.readOnly || el.hidden) return false;
    if (
      el.getAttribute?.('aria-hidden') === 'true' ||
      el.getAttribute?.('aria-disabled') === 'true' ||
      el.getAttribute?.('contenteditable') === 'false' ||
      el.closest?.(GEMINI_EXCLUDED_ANCESTOR)
    ) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  }

  function resolveMainWorldGeminiEditor(target) {
    if (
      target &&
      target !== document.documentElement &&
      target !== document.body &&
      (target.matches?.('textarea, input') || target.isContentEditable || target.getAttribute?.('contenteditable'))
    ) {
      return target;
    }
    const selectors = [
      'rich-textarea .ql-editor',
      '.ql-editor',
      'rich-textarea .textarea[role="textbox"]',
      'input-container .textarea[role="textbox"]',
      'input-area-v2 .textarea[role="textbox"]',
      '.input-area-container .textarea[role="textbox"]',
      'div.textarea[role="textbox"][contenteditable]',
      'rich-textarea [contenteditable]:not([contenteditable="false"])',
      'input-container [role="textbox"][contenteditable]:not([contenteditable="false"])',
      'input-area-v2 [role="textbox"][contenteditable]:not([contenteditable="false"])',
      '.text-input-field [contenteditable]:not([contenteditable="false"])',
      'rich-textarea textarea',
      'input-container textarea',
      'input-area-v2 textarea',
      '.input-area-container textarea'
    ];
    for (const sel of selectors) {
      const matches = queryAllDeep(sel);
      const found = matches.find(isUsableMainEditor);
      if (found) return found;
    }
    return null;
  }

  function findQuillInstance(editor) {
    let node = editor;
    for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
      if (node.__quill && typeof node.__quill.setText === 'function') {
        return node.__quill;
      }
      if (typeof window.Quill?.find === 'function') {
        try {
          const q = window.Quill.find(node);
          if (q && typeof q.setText === 'function') return q;
        } catch {
          // Ignore Quill lookup errors
        }
      }
    }
    return null;
  }

  function readMainEditorText(editor) {
    if (!editor) return '';
    if (editor.matches?.('textarea, input')) {
      return String(editor.value || '').replace(/\r\n?/g, '\n').trim();
    }
    return String(editor.innerText ?? editor.textContent ?? '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\r\n?/g, '\n')
      .trim();
  }

  function safeFocusIfAlreadyInFrame(el, allowFocus = true) {
    if (!allowFocus || !el || typeof el.focus !== 'function') return false;
    try {
      const isTop = window.top === window;
      const hasFocus = typeof document.hasFocus === 'function' ? document.hasFocus() : false;
      if (!isTop && !hasFocus) {
        return false;
      }
      el.focus({ preventScroll: true });
      return true;
    } catch {
      return false;
    }
  }

  function writeMainWorldGeminiText(target, rawText, options = {}) {
    const allowFocus = options?.focus !== false;
    const text = String(rawText ?? '');
    const expected = text.replace(/\r\n?/g, '\n').trim();
    const editor = resolveMainWorldGeminiEditor(target);
    if (!editor) {
      return { ok: false, reason: 'editor-not-found' };
    }

    // 1) Native <textarea> or <input>
    if (editor.matches?.('textarea, input')) {
      const proto = editor.tagName === 'INPUT'
        ? window.HTMLInputElement.prototype
        : window.HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      safeFocusIfAlreadyInFrame(editor, allowFocus);
      try {
        editor.dispatchEvent(new window.InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: expected ? 'insertReplacementText' : 'deleteContentBackward',
          data: expected ? text : null
        }));
      } catch {
        // Ignore unsupported beforeinput
      }
      if (setter) setter.call(editor, text);
      else editor.value = text;
      if (editor._valueTracker && typeof editor._valueTracker.setValue === 'function') {
        try {
          editor._valueTracker.setValue(expected ? '' : '__cleared__');
        } catch {
          // Ignore
        }
      }
      editor.dispatchEvent(new window.InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: expected ? 'insertText' : 'deleteContentBackward',
        data: expected ? text : null
      }));
      editor.dispatchEvent(new window.Event('change', { bubbles: true, composed: true }));
      return { ok: true, method: 'textarea-setter' };
    }

    // 2) Live Quill instance in MAIN world (`quill.setText` fires genuine `'user'` delta change!)
    const quill = findQuillInstance(editor);
    if (quill) {
      try {
        quill.setText(text ? `${text}\n` : '', 'user');
        editor.dispatchEvent(new window.InputEvent('input', {
          bubbles: true,
          composed: true,
          inputType: expected ? 'insertText' : 'deleteContentBackward',
          data: expected ? text : null
        }));
        if (readMainEditorText(editor) === expected) {
          return { ok: true, method: 'quill-api' };
        }
      } catch {
        // Fall through to Selection / DOM methods
      }
    }

    // 3) Rich-text or plaintext-only contenteditable (`div.textarea[role="textbox"]` / `.ql-editor`)
    const focusedInFrame = safeFocusIfAlreadyInFrame(editor, allowFocus);

    const selectAll = () => {
      try {
        const sel = window.getSelection();
        if (!sel) return false;
        const range = document.createRange();
        range.selectNodeContents(editor);
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      } catch {
        return false;
      }
    };

    // Clear existing content first
    if (readMainEditorText(editor)) {
      selectAll();
      try {
        editor.dispatchEvent(new window.InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: 'deleteContentBackward',
          data: null
        }));
        document.execCommand('delete', false, null);
      } catch {
        // Ignore
      }
      if (readMainEditorText(editor)) {
        const isPlain = (editor.getAttribute('contenteditable') || '').toLowerCase() === 'plaintext-only';
        if (isPlain) {
          editor.textContent = '';
        } else {
          editor.innerHTML = '<p><br></p>';
        }
        editor.dispatchEvent(new window.InputEvent('input', {
          bubbles: true,
          composed: true,
          inputType: 'deleteContentBackward',
          data: null
        }));
      }
    }

    if (!expected) {
      editor.dispatchEvent(new window.Event('change', { bubbles: true, composed: true }));
      return { ok: true, method: 'cleared' };
    }

    // Try atomic execCommand('insertText') when frame has active selection
    let execOk = false;
    if (focusedInFrame) {
      selectAll();
      try {
        execOk = document.execCommand('insertText', false, text);
      } catch {
        execOk = false;
      }
    }
    if (execOk && readMainEditorText(editor) === expected) {
      editor.dispatchEvent(new window.Event('change', { bubbles: true, composed: true }));
      return { ok: true, method: 'execCommand' };
    }

    // Unfocused iframe fallback: write clean DOM nodes + dispatch MAIN-world beforeinput/input/change
    const isPlainOnly = (editor.getAttribute('contenteditable') || '').toLowerCase() === 'plaintext-only';
    try {
      editor.dispatchEvent(new window.InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        composed: true,
        inputType: 'insertText',
        data: text
      }));
    } catch {
      // Ignore
    }

    if (readMainEditorText(editor) !== expected) {
      if (isPlainOnly) {
        editor.textContent = text;
      } else {
        const lines = text.replace(/\r\n?/g, '\n').split('\n');
        const nodes = lines.map((line) => {
          const p = document.createElement('p');
          if (line) p.appendChild(document.createTextNode(line));
          else p.appendChild(document.createElement('br'));
          return p;
        });
        editor.replaceChildren(...nodes);
      }
      editor.dispatchEvent(new window.InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: text
      }));
    }
    editor.dispatchEvent(new window.Event('change', { bubbles: true, composed: true }));
    return { ok: readMainEditorText(editor) === expected, method: 'dom-sync' };
  }

  function decodeBase64ToUint8Array(base64) {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function getComposerRoot(editor) {
    const el = editor || resolveMainWorldGeminiEditor(null);
    return (
      el?.closest?.('input-container') ||
      el?.closest?.('input-area-v2') ||
      el?.closest?.('.input-area-container') ||
      el?.closest?.('rich-textarea')?.parentElement?.parentElement ||
      el?.closest?.('.input-area, [class*="input-area"], form') ||
      queryAllDeep('input-container, input-area-v2, .input-area-container')[0] ||
      el?.parentElement ||
      null
    );
  }

  function triggerMainWorldGeminiUpload(target, payload = {}) {
    const mode = String(payload.mode || 'auto');
    if (mode === 'suppress-picker') {
      suppressFileDialogUntil = Math.max(suppressFileDialogUntil, Date.now() + Number(payload.durationMs || 1800));
      return { ok: true, method: 'suppress-picker' };
    }

    if (mode === 'check-intercept') {
      return { ok: interceptedInputHandled, intercepted: interceptedInputHandled };
    }

    const base64 = String(payload.base64 || '');
    if (!base64) return { ok: false, reason: 'empty-base64' };
    const fileName = String(payload.name || 'attachment.bin');
    const mimeType = String(payload.type || 'application/octet-stream');
    const bytes = decodeBase64ToUint8Array(base64);
    const file = new window.File([bytes], fileName, {
      type: mimeType,
      lastModified: Date.now()
    });
    const dt = new window.DataTransfer();
    dt.items.add(file);

    suppressFileDialogUntil = Math.max(suppressFileDialogUntil, Date.now() + 2200);

    if (mode === 'arm-intercept') {
      pendingInterceptedFiles = dt.files;
      interceptedInputHandled = false;
      setTimeout(() => {
        if (pendingInterceptedFiles === dt.files) {
          pendingInterceptedFiles = null;
        }
      }, 2200);
      return { ok: true, method: 'armed' };
    }

    if (mode === 'input') {
      const input = target?.matches?.('input[type="file"]')
        ? target
        : queryAllDeep('input.hidden-file-input[type="file"], input[type="file"]').find(
            (el) => !el.disabled && !el.closest?.(GEMINI_EXCLUDED_ANCESTOR)
          );
      if (input) {
        input.files = dt.files;
        input.dispatchEvent(new window.Event('input', { bubbles: true, composed: true }));
        input.dispatchEvent(new window.Event('change', { bubbles: true, composed: true }));
        return { ok: true, method: 'main-input' };
      }
      return { ok: false, reason: 'no-file-input' };
    }

    if (mode === 'paste') {
      const editor = resolveMainWorldGeminiEditor(target);
      if (editor) {
        safeFocusIfAlreadyInFrame(editor, true);
        const pasteEvt = new window.ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          composed: true,
          clipboardData: dt
        });
        editor.dispatchEvent(pasteEvt);
        return { ok: true, method: 'main-paste', defaultPrevented: pasteEvt.defaultPrevented };
      }
      return { ok: false, reason: 'no-editor' };
    }

    if (mode === 'drop') {
      const dropTarget = (target && target !== document.documentElement)
        ? target
        : (
          queryAllDeep('div.xap-uploader-dropzone[file-drop-zone], [file-drop-zone]')[0] ||
          getComposerRoot(null) ||
          resolveMainWorldGeminiEditor(null)
        );
      if (dropTarget) {
        let dropConsumed = false;
        for (const type of ['dragenter', 'dragover', 'drop']) {
          const dragEvt = new window.DragEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            dataTransfer: dt
          });
          dropTarget.dispatchEvent(dragEvt);
          if (type === 'drop') dropConsumed = dragEvt.defaultPrevented;
        }
        return { ok: true, method: 'main-drop', defaultPrevented: dropConsumed };
      }
      return { ok: false, reason: 'no-drop-target' };
    }

    return { ok: false, reason: 'unsupported-mode' };
  }

  function triggerMainWorldGeminiSubmit(target, payload = {}) {
    const mode = String(payload.mode || 'auto');
    if (mode !== 'enter-only' && target?.matches?.('button, [role="button"]') && !target.disabled) {
      target.click();
      return { ok: true, method: 'button-click' };
    }

    const editor = resolveMainWorldGeminiEditor(target);
    if (mode !== 'enter-only') {
      const root = getComposerRoot(editor) || document;
      const sendSelectors = [
        'button[aria-label="Send message"]',
        'button[aria-label="发送消息"]',
        'button[aria-label="发送"]',
        'button[aria-label="提交"]',
        'button[aria-label="傳送訊息"]',
        'button[aria-label="傳送"]',
        'button[data-test-id="send-button"]',
        'button[data-testid="send-button"]',
        'gem-icon-button.send-button button',
        'button.send-button',
        'button.submit-button',
        'button[mattooltip="Send message"]',
        'button[mattooltip="发送消息"]',
        'button[mattooltip="发送"]'
      ];
      for (const sel of sendSelectors) {
        const btn = queryAllDeep(sel, root).find(
          (b) =>
            !b.disabled &&
            b.getAttribute('aria-disabled') !== 'true' &&
            !b.classList.contains('disabled') &&
            b.getClientRects().length > 0 &&
            !/stop|cancel|voice|microphone|upload|attach|add|停止|取消|语音|麦克风|上传|添加/i.test(
              b.getAttribute('aria-label') || ''
            )
        );
        if (btn) {
          btn.click();
          return { ok: true, method: 'found-send-click' };
        }
      }
    }

    if (editor) {
      safeFocusIfAlreadyInFrame(editor, true);
      const keyInit = {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
        composed: true
      };
      const kd = new window.KeyboardEvent('keydown', keyInit);
      editor.dispatchEvent(kd);
      if (!kd.defaultPrevented) {
        editor.dispatchEvent(new window.KeyboardEvent('keypress', keyInit));
      }
      editor.dispatchEvent(new window.KeyboardEvent('keyup', keyInit));
      return { ok: true, method: 'enter-key', defaultPrevented: kd.defaultPrevented };
    }

    return { ok: false, reason: 'no-submit-target' };
  }

  window.addEventListener(BRIDGE_EVENT, (event) => {
    const target = event?.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    const raw = target.getAttribute(BRIDGE_REQ_ATTR);
    if (!raw) return;
    let response = { ok: false, reason: 'unhandled' };
    try {
      const payload = JSON.parse(raw);
      if (payload?.op === 'write-text') {
        response = writeMainWorldGeminiText(target, payload.text ?? '', { focus: payload.focus !== false });
      } else if (payload?.op === 'upload-file') {
        response = triggerMainWorldGeminiUpload(target, payload);
      } else if (payload?.op === 'submit') {
        response = triggerMainWorldGeminiSubmit(target, payload);
      }
    } catch (err) {
      response = { ok: false, reason: String(err?.message || err) };
    }
    try {
      target.setAttribute(BRIDGE_RES_ATTR, JSON.stringify(response));
    } catch {
      // Ignore attribute errors
    }
  }, true);
})();
