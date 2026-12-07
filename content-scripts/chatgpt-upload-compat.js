// ChatGPT Cross-Origin Iframe Upload Compatibility (MAIN world, document_start)
// 1. Disables `window.showOpenFilePicker` inside cross-origin subframes so clicking
//    ChatGPT's native "+" -> "Upload from computer" on macOS/Windows uses standard
//    `<input type="file">` instead of throwing a cross-origin SecurityError.
// 2. Exposes a same-document MAIN-world File/DataTransfer bridge so programmatic
//    uploads construct genuine MAIN-world `window.File` & `ClipboardEvent` instances
//    for React 19 / ProseMirror without isolated-world prototype mismatches.
(function () {
  'use strict';

  let isSubframe = false;
  try {
    isSubframe = window.self !== window.top;
  } catch {
    isSubframe = true;
  }
  if (!isSubframe) {
    return;
  }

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

  // MAIN-world upload bridge for isolated content script fallback
  window.addEventListener('__prismcanvas_main_upload__', (event) => {
    const detail = event?.detail;
    if (!detail || !(detail.buffer instanceof ArrayBuffer)) {
      return;
    }
    try {
      const fileName = String(detail.name || 'image.png');
      const mimeType = String(detail.type || 'image/png');
      const mode = String(detail.mode || 'auto');
      const file = new window.File([detail.buffer], fileName, {
        type: mimeType,
        lastModified: Date.now()
      });
      const dt = new window.DataTransfer();
      dt.items.add(file);

      if (mode === 'input' || mode === 'auto') {
        const form = document.querySelector('form[data-chatgpt-composer]') ||
          document.querySelector('#prompt-textarea')?.closest('form');
        const input = (form || document).querySelector(
          'input[type="file"][data-testid="file-upload-input"]:not([capture]), input[type="file"]:not([capture])'
        );
        if (input) {
          input.files = dt.files;
          input.dispatchEvent(new window.Event('change', { bubbles: true }));
          if (mode === 'input') return;
        }
      }

      if (mode === 'paste' || mode === 'auto') {
        const editor = document.querySelector('form[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"]') ||
          document.querySelector('#prompt-textarea') ||
          document.querySelector('[contenteditable="true"]');
        if (editor) {
          const pasteEvt = new window.ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            composed: true,
            clipboardData: dt
          });
          editor.dispatchEvent(pasteEvt);
        }
      }
    } catch (err) {
      console.warn('[PrismCanvas] MAIN-world upload fallback error:', err);
    }
  });
})();
