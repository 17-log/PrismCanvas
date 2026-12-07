// Shared lookup for ChatGPT's main composer, used by every ChatGPT content script.
// Loaded before the other ChatGPT scripts (see manifest.json), so they can read
// window.PrismCanvasChatgptComposer when they need the composer.

(function() {
  'use strict';

  // Current desktop composer first, narrow/mobile Octane composer second, and
  // `#prompt-textarea` last for legacy layouts still served to some accounts.
  const EDITOR_SELECTORS = Object.freeze([
    'form[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"]',
    'form[data-mobile-composer] textarea[data-mobile-composer-prompt]',
    '#mobile-composer-prompt',
    '#prompt-textarea'
  ]);

  const EDITOR_SELECTOR = EDITOR_SELECTORS.join(', ');
  const CONTROL_SELECTOR = 'button, [role="button"], input[type="submit"]';
  const SEND_ID = /^(?:(?:fruitjuice|composer|prompt|chat|mobile|work)[-_])*(?:send|submit)(?:[-_](?:prompt|message))?(?:[-_]button)?$/i;
  const SEND_LABEL = /^(?:send(?: (?:message|prompt))?|submit(?: (?:message|prompt))?|发送(?:消息|提示(?:词)?)?|傳送(?:訊息|提示(?:詞)?)?|提交(?:消息|提示)?|送信|メッセージを送信)(?:\s*\((?:enter|return|回车|換行)\))?$/i;
  const NON_SEND_LABEL = /stop|cancel|voice|microphone|attach(?:ment)?|停止|取消|语音|語音|麦克风|麥克風|附件/i;
  const OTHER_CONTROL_AREA = 'nav, aside, [role="menu"], [data-message-author-role], [data-turn]';
  const COMPOSER_BOUNDARY = 'main, [role="main"], body, nav, header, aside';

  function isRendered(element) {
    return Boolean(element?.getClientRects().length && !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
      getComputedStyle(element).visibility === 'visible');
  }

  function isEditor(element) {
    return Boolean(element?.matches?.(EDITOR_SELECTOR));
  }

  // ChatGPT can keep more than one composer in the DOM (for example per
  // placement), so prefer a rendered one over whichever comes first.
  function findEditor() {
    let firstMatch = null;
    for (const selector of EDITOR_SELECTORS) {
      for (const element of document.querySelectorAll(selector)) {
        if (isRendered(element)) {
          return element;
        }
        firstMatch = firstMatch || element;
      }
    }
    return firstMatch;
  }

  function findForm(editor = findEditor()) {
    return editor?.form || editor?.closest('form') || null;
  }

  function getControlLabels(control) {
    return [control.getAttribute('aria-label'), control.getAttribute('title'), control.value, control.textContent]
      .filter(value => typeof value === 'string' && value).map(value => value.replace(/\s+/g, ' ').trim());
  }

  function findSendButton(editor = findEditor()) {
    if (!isRendered(editor)) return null;
    const form = findForm(editor);
    const usable = control => {
      if (!control.matches(CONTROL_SELECTOR) || !isRendered(control)) return false;
      const owner = control.form || control.closest('form');
      if (owner && owner !== form) return false;
      const area = control.closest(OTHER_CONTROL_AREA);
      return (!area || area.contains(editor)) && !getControlLabels(control).some(label => NON_SEND_LABEL.test(label));
    };

    const formControls = form
      ? [...new Set([...form.elements, ...form.querySelectorAll(CONTROL_SELECTOR)])].filter(usable)
      : [];
    const findNamedSend = controls => controls.find(control =>
      [control.dataset.testid, control.id].some(value => SEND_ID.test(value || ''))) ||
      controls.find(control => getControlLabels(control).some(label => SEND_LABEL.test(label)));

    // form.elements includes controls connected with the form attribute.
    const ownedSend = findNamedSend(formControls);
    if (ownedSend) return ownedSend;

    // Some layouts render the send control beside the editor form. Stop before
    // leaving the composer or reaching a container shared by two editors.
    let scope = (form || editor).parentElement;
    for (let level = 0; scope && level < 4 && !scope.matches(COMPOSER_BOUNDARY); level += 1, scope = scope.parentElement) {
      if ([...scope.querySelectorAll(EDITOR_SELECTOR)].some(other => other !== editor && isRendered(other))) break;
      const candidate = findNamedSend([...scope.querySelectorAll(CONTROL_SELECTOR)].filter(usable));
      if (candidate) return candidate;
    }

    const submitters = formControls.filter(control => control.form === form && control.matches('[type="submit"]'));
    return submitters.length === 1 ? submitters[0] : null;
  }

  window.PrismCanvasChatgptComposer = Object.freeze({
    EDITOR_SELECTORS,
    isEditor,
    findEditor,
    findForm,
    findSendButton
  });
})();
