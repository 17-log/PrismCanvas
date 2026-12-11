// ChatGPT Cross-Origin Iframe & React 19 / Lexical / ProseMirror / Codex MAIN-World Bridge (document_start)
// 1. Disables `window.showOpenFilePicker` inside cross-origin subframes so clicking
//    ChatGPT's native "+" -> "Upload from computer" on macOS/Windows uses standard
//    `<input type="file">` instead of throwing a cross-origin SecurityError.
// 2. Exposes a synchronous DOM-attribute bridge (`__prismcanvas_main_bridge__`) so isolated
//    content scripts can write text, paste files, and submit forms in ChatGPT's genuine
//    MAIN world (updating React 19 `_valueTracker`, Lexical/ProseMirror ClipboardEvent,
//    and Codex task inputs reliably without cross-world CustomEvent.detail null loss).
(function () {
  'use strict';

  const BRIDGE_EVENT = '__prismcanvas_main_bridge__';
  const BRIDGE_REQ_ATTR = 'data-prismcanvas-bridge-req';
  const BRIDGE_RES_ATTR = 'data-prismcanvas-bridge-res';

  let isSubframe = false;
  try {
    isSubframe = window.self !== window.top;
  } catch {
    isSubframe = true;
  }

  if (isSubframe) {
    // Remove File System Access picker in cross-origin iframes (blocked by Chromium security policy)
    // so react-dropzone / ChatGPT falls back cleanly to <input type="file"> just like Safari on macOS.
    try {
      if ('showOpenFilePicker' in window) {
        delete window.showOpenFilePicker;
      }
      if (window.Window && 'showOpenFilePicker' in window.Window.prototype) {
        delete window.Window.prototype.showOpenFilePicker;
      }
    } catch {
      try {
        Object.defineProperty(window, 'showOpenFilePicker', {
          configurable: true,
          writable: true,
          value: undefined
        });
      } catch {
        // Ignore if non-configurable
      }
    }

    // Prevent GPU VRAM tile / discarded WebGL backbuffer rainbow static ("彩色花屏噪点")
    // inside ChatGPT's /images interactive <canvas> editor on virtualized VDI cloud desktops
    // or pending-update Chromium GPU processes by defaulting 2D canvases to CPU RAM backing
    // (`willReadFrequently: true`) and WebGL canvases to `preserveDrawingBuffer: true`.
    const patchCanvasGetContext = (Proto) => {
      if (!Proto || typeof Proto.getContext !== 'function') return;
      const nativeGetContext = Proto.getContext;
      try {
        Object.defineProperty(Proto, 'getContext', {
          configurable: true,
          writable: true,
          value: function patchedGetContext(contextType, contextAttributes) {
            if (contextType === '2d') {
              const base = contextAttributes && typeof contextAttributes === 'object' ? contextAttributes : {};
              return nativeGetContext.call(this, contextType, { willReadFrequently: true, ...base });
            }
            if (contextType === 'webgl' || contextType === 'webgl2' || contextType === 'experimental-webgl') {
              const base = contextAttributes && typeof contextAttributes === 'object' ? contextAttributes : {};
              return nativeGetContext.call(this, contextType, { preserveDrawingBuffer: true, ...base });
            }
            return nativeGetContext.apply(this, arguments);
          }
        });
      } catch {
        // Ignore if environment freezes Canvas prototype
      }
    };
    patchCanvasGetContext(window.HTMLCanvasElement?.prototype);
    patchCanvasGetContext(window.OffscreenCanvas?.prototype);
  }

  function decodeBase64ToUint8Array(base64) {
    const bin = window.atob(base64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function setReactFormControlValue(element, nextValue) {
    const tag = element.tagName;
    const proto = tag === 'TEXTAREA'
      ? window.HTMLTextAreaElement?.prototype
      : window.HTMLInputElement?.prototype;
    const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    const previousValue = element.value;
    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(element, nextValue);
    } else {
      element.value = nextValue;
    }
    // Reset React 16-19 MAIN-world _valueTracker so React sees the state transition!
    const tracker = element._valueTracker;
    if (tracker && typeof tracker.setValue === 'function') {
      tracker.setValue(previousValue);
    }
    element.dispatchEvent(new window.InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: nextValue ? 'insertText' : 'deleteContentBackward',
      data: nextValue || null
    }));
    element.dispatchEvent(new window.Event('change', { bubbles: true }));
    return true;
  }

  function readRichEditorPlainText(editor) {
    if (!editor) return '';
    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      return (editor.value || '').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ').replace(/\r\n?/g, '\n').trim();
    }
    return (editor.innerText || editor.textContent || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/\r\n?/g, '\n')
      .trim();
  }

  function writeMainWorldEditorText(editor, text) {
    if (!editor) return { ok: false, reason: 'no-editor' };
    const normalizedExpected = String(text || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/\r\n?/g, '\n')
      .trim();

    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      if (document.hasFocus()) {
        try {
          editor.focus?.({ preventScroll: true });
        } catch {
          // Ignore focus restriction
        }
      }
      setReactFormControlValue(editor, normalizedExpected ? text : '');
      return { ok: true, method: 'react-value-setter' };
    }

    // Contenteditable (ProseMirror / Lexical [data-composer-markdown] / CodeMirror .cm-content)
    // Only call .focus() when this subframe already holds focus (respects focus-without-user-activation policy in Edge/Chrome),
    // BUT ALWAYS place a valid DOM Selection range inside `editor` so Turn-2+ unfocused ProseMirror/Lexical paste succeeds!
    if (document.hasFocus()) {
      try {
        editor.focus?.({ preventScroll: true });
      } catch {
        // Ignore focus restriction
      }
    }
    const selectAllEditorContents = () => {
      try {
        const sel = window.getSelection?.();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(editor);
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(new window.Event('selectionchange'));
        }
      } catch {
        // Ignore selection restrictions
      }
    };
    selectAllEditorContents();

    // Clear existing content first when requested text is empty
    if (!normalizedExpected) {
      let cleared = false;
      if (document.hasFocus()) {
        try {
          cleared = document.execCommand('delete', false, null);
        } catch {
          cleared = false;
        }
      }
      if (!cleared || readRichEditorPlainText(editor)) {
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        editor.replaceChildren(p);
        editor.dispatchEvent(new window.InputEvent('input', {
          bubbles: true,
          composed: true,
          inputType: 'deleteContentBackward',
          data: null
        }));
      }
      return { ok: true, method: 'clear' };
    }

    // Strategy A: Genuine MAIN-world DataTransfer + ClipboardEvent('paste')
    try {
      if (readRichEditorPlainText(editor)) {
        if (document.hasFocus()) {
          try {
            document.execCommand('delete', false, null);
          } catch {
            // Ignore
          }
        }
        if (readRichEditorPlainText(editor)) {
          const p = document.createElement('p');
          p.appendChild(document.createElement('br'));
          editor.replaceChildren(p);
        }
        selectAllEditorContents();
      }
      const dt = new window.DataTransfer();
      dt.setData('text/plain', text);
      const pasteEvent = new window.ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        composed: true,
        clipboardData: dt
      });
      editor.dispatchEvent(pasteEvent);
      if (readRichEditorPlainText(editor) === normalizedExpected) {
        return { ok: true, method: 'main-paste', defaultPrevented: pasteEvent.defaultPrevented };
      }
      // If editor consumed paste asynchronously (e.g. Lexical microtask), let caller poll briefly ONLY if editor was touched,
      // otherwise continue immediately to Strategy B / D so an unfocused no-op preventDefault never leaves Turn 2 empty!
    } catch {
      // Continue to Strategy B
    }

    // Strategy B: Cancelable InputEvent('beforeinput') for Lexical / Slate / modern editors
    try {
      selectAllEditorContents();
      const beforeInput = new window.InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        composed: true,
        inputType: 'insertText',
        data: text
      });
      editor.dispatchEvent(beforeInput);
      if (readRichEditorPlainText(editor) === normalizedExpected) {
        return { ok: true, method: 'main-beforeinput', defaultPrevented: beforeInput.defaultPrevented };
      }
    } catch {
      // Continue to Strategy C
    }

    // Strategy C: Native execCommand('insertText') when frame holds focus
    if (document.hasFocus()) {
      try {
        selectAllEditorContents();
        if (document.execCommand('insertText', false, text) && readRichEditorPlainText(editor) === normalizedExpected) {
          return { ok: true, method: 'execCommand' };
        }
      } catch {
        // Continue to Strategy D
      }
    }

    // Strategy D: Structured <p> block replacement + InputEvent
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    const nodes = lines.map((line) => {
      const p = document.createElement('p');
      if (line) p.appendChild(document.createTextNode(line));
      else p.appendChild(document.createElement('br'));
      return p;
    });
    editor.replaceChildren(...nodes);
    editor.dispatchEvent(new window.InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: 'insertText',
      data: text
    }));
    editor.dispatchEvent(new window.Event('change', { bubbles: true }));
    return { ok: true, method: 'dom-blocks' };
  }

  function triggerMainWorldSubmit(target, payload = {}) {
    const mode = payload.mode || 'auto';
    if (target && target.matches?.('button, [role="button"], input[type="submit"]') && mode !== 'enter-only') {
      try {
        const rect = target.getBoundingClientRect?.() || { left: 0, top: 0, width: 10, height: 10 };
        const clientX = rect.left + rect.width / 2;
        const clientY = rect.top + rect.height / 2;
        const mouseInit = { bubbles: true, cancelable: true, composed: true, view: window, clientX, clientY, button: 0 };
        if (typeof window.PointerEvent === 'function') {
          target.dispatchEvent(new window.PointerEvent('pointerdown', { ...mouseInit, pointerId: 1, isPrimary: true, buttons: 1 }));
        }
        target.dispatchEvent(new window.MouseEvent('mousedown', { ...mouseInit, buttons: 1 }));
        if (typeof window.PointerEvent === 'function') {
          target.dispatchEvent(new window.PointerEvent('pointerup', { ...mouseInit, pointerId: 1, isPrimary: true, buttons: 0 }));
        }
        target.dispatchEvent(new window.MouseEvent('mouseup', { ...mouseInit, buttons: 0 }));
        target.click();
        return { ok: true, method: 'button-click' };
      } catch {
        // Fall through to form/enter
      }
    }

    const editor = target && !target.matches?.('button, [role="button"], input[type="submit"]')
      ? target
      : document.querySelector('[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"], #prompt-textarea, main textarea:not([readonly]):not([disabled]), main [contenteditable="true"]');

    const form = editor?.form || editor?.closest?.('form') || target?.closest?.('form') || null;
    if (form && mode === 'request-submit' && typeof form.requestSubmit === 'function') {
      try {
        form.requestSubmit();
        return { ok: true, method: 'form-requestSubmit' };
      } catch {
        // Fall through to Enter key
      }
    }

    if (editor) {
      if (document.hasFocus()) {
        try {
          editor.focus?.({ preventScroll: true });
        } catch {
          // Ignore
        }
      }
      const keyInit = {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
        composed: true,
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false
      };
      const kd = new window.KeyboardEvent('keydown', keyInit);
      editor.dispatchEvent(kd);
      if (!kd.defaultPrevented) {
        editor.dispatchEvent(new window.KeyboardEvent('keypress', keyInit));
      }
      editor.dispatchEvent(new window.KeyboardEvent('keyup', keyInit));
      if (!kd.defaultPrevented && form && typeof form.requestSubmit === 'function') {
        try {
          form.requestSubmit();
          return { ok: true, method: 'enter-plus-requestSubmit' };
        } catch {
          // Ignore
        }
      }
      return { ok: true, method: 'enter-key', defaultPrevented: kd.defaultPrevented };
    }

    return { ok: false, reason: 'no-submit-target' };
  }

  function mainInputAcceptsFile(input, fileName, mimeType) {
    if (!input || input.disabled) return false;
    const accept = String(input.getAttribute('accept') || '').trim().toLowerCase();
    if (!accept) return true;
    const tokens = accept.split(',').map((t) => t.trim()).filter(Boolean);
    if (tokens.length === 0 || tokens.includes('*/*')) return true;
    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx > 0 ? fileName.slice(dotIdx).toLowerCase() : '';
    const mime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    return tokens.some((token) => {
      if (token.startsWith('.')) return Boolean(ext && token === ext);
      if (token.endsWith('/*')) return Boolean(mime && mime.startsWith(token.slice(0, -1)));
      return Boolean(mime && token.split(';')[0].trim() === mime);
    });
  }

  function pickMainWorldFileInput(target, fileName, mimeType) {
    if (target?.matches?.('input[type="file"]') && !target.disabled) {
      return target;
    }
    const selectors = [
      '[data-chatgpt-composer] input[type="file"]:not([capture])',
      'form input[type="file"]:not([capture])',
      'input[type="file"]:not([capture])'
    ];
    const seen = new Set();
    const candidates = [];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (!seen.has(el) && !el.disabled) {
          seen.add(el);
          candidates.push(el);
        }
      }
    }
    const matched = candidates.find((el) => mainInputAcceptsFile(el, fileName, mimeType));
    if (matched) return matched;
    // Never force a non-image document into an image-only <input accept="image/*">
    if (!String(mimeType || '').toLowerCase().startsWith('image/')) {
      return null;
    }
    return candidates[0] || null;
  }

  function triggerMainWorldUpload(target, payload = {}) {
    const base64 = String(payload.base64 || '');
    if (!base64) return { ok: false, reason: 'empty-base64' };
    const fileName = String(payload.name || 'attachment.bin');
    const mimeType = String(payload.type || 'application/octet-stream');
    const mode = String(payload.mode || 'auto');
    const bytes = decodeBase64ToUint8Array(base64);
    const file = new window.File([bytes], fileName, {
      type: mimeType,
      lastModified: Date.now()
    });
    const dt = new window.DataTransfer();
    dt.items.add(file);

    if (mode === 'input' || mode === 'auto') {
      const input = pickMainWorldFileInput(target, fileName, mimeType);
      if (input) {
        input.files = dt.files;
        input.dispatchEvent(new window.Event('change', { bubbles: true }));
        if (mode === 'input') return { ok: true, method: 'main-input' };
      }
    }

    if (mode === 'paste' || mode === 'auto') {
      const editor = (target && !target.matches?.('input[type="file"]') && target !== document.documentElement)
        ? target
        : (
          document.querySelector('[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"]') ||
          document.querySelector('#prompt-textarea') ||
          document.querySelector('main [contenteditable="true"], main textarea:not([readonly]):not([disabled])') ||
          document.querySelector('[contenteditable="true"]')
        );
      if (editor) {
        const pasteEvt = new window.ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          composed: true,
          clipboardData: dt
        });
        editor.dispatchEvent(pasteEvt);
        if (mode === 'paste') {
          return { ok: true, method: 'main-paste', defaultPrevented: pasteEvt.defaultPrevented };
        }
      }
    }

    if (mode === 'drop' || mode === 'auto') {
      const dropTarget = (target && !target.matches?.('input[type="file"]') && target !== document.documentElement)
        ? target
        : (
          document.querySelector('[data-dropzone], [data-testid*="dropzone"], [data-testid*="file-drop"]') ||
          document.querySelector('[data-chatgpt-composer]') ||
          document.querySelector('form') ||
          document.querySelector('main')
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
          if (type === 'drop') {
            dropConsumed = dragEvt.defaultPrevented;
          }
        }
        return { ok: true, method: 'main-drop', defaultPrevented: dropConsumed };
      }
    }

    return { ok: false, reason: 'no-upload-target' };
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
        response = writeMainWorldEditorText(target, payload.text ?? '');
      } else if (payload?.op === 'submit') {
        response = triggerMainWorldSubmit(target, payload);
      } else if (payload?.op === 'upload-file') {
        response = triggerMainWorldUpload(target, payload);
      }
    } catch (err) {
      response = { ok: false, reason: String(err?.message || err) };
    }
    try {
      target.setAttribute(BRIDGE_RES_ATTR, JSON.stringify(response));
    } catch {
      // Ignore attribute serialization errors
    }
  }, true);
})();
