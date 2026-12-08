import { DEFAULT_PROVIDER_IDS } from './provider-defaults.js';
import {
  getExtensionTopDomains,
  getMultiPanelTabIds
} from './grok-websocket-cookies.js';

export const CHATGPT_PROVIDER_ID = 'chatgpt';
export const CHATGPT_COOKIE_URL = 'https://chatgpt.com/';
export const CHATGPT_DOMAIN = 'chatgpt.com';
export const OAIUSERCONTENT_COOKIE_URL = 'https://files.oaiusercontent.com/';
export const OAIUSERCONTENT_DOMAIN = 'oaiusercontent.com';

export const CHATGPT_FRAME_COOKIE_RULE_ID = 2002;
export const OAIUSERCONTENT_FRAME_COOKIE_RULE_ID = 2003;
export const CHATGPT_FRAME_COOKIE_SYNC_ACTION = 'syncChatgptFrameCookies';

let appliedChatgptRuleTabIds = null;

function isValidTabId(tabId) {
  return Number.isInteger(tabId) && tabId >= 0;
}

function normalizeTabIds(tabIds) {
  return [...new Set((Array.isArray(tabIds) ? tabIds : []).filter(isValidTabId))].sort((a, b) => a - b);
}

export function isChatgptMediaCookieDomain(domain) {
  if (typeof domain !== 'string' || domain.length === 0) return false;
  const normalized = domain.replace(/^\.+/, '').toLowerCase();
  return (
    normalized === CHATGPT_DOMAIN ||
    normalized.endsWith(`.${CHATGPT_DOMAIN}`) ||
    normalized === OAIUSERCONTENT_DOMAIN ||
    normalized.endsWith(`.${OAIUSERCONTENT_DOMAIN}`)
  );
}

function isForwardedRootCookie(cookie) {
  if (
    !cookie ||
    typeof cookie.name !== 'string' ||
    cookie.name.length === 0 ||
    typeof cookie.value !== 'string' ||
    cookie.sameSite === 'no_restriction' ||
    cookie.partitionKey
  ) {
    return false;
  }
  const cookiePath = cookie.path || '/';
  if (cookiePath !== '/') {
    return false;
  }
  if (typeof cookie.expirationDate === 'number' && cookie.expirationDate * 1000 <= Date.now()) {
    return false;
  }
  return true;
}

export function formatForwardedCookieHeader(cookies) {
  if (!Array.isArray(cookies)) return '';
  const seen = new Set();
  const pairs = [];
  for (const cookie of cookies) {
    if (!isForwardedRootCookie(cookie) || seen.has(cookie.name)) continue;
    seen.add(cookie.name);
    pairs.push(`${cookie.name}=${cookie.value}`);
  }
  return pairs.join('; ');
}

export function isChatgptFrameCookieChange(changeInfo) {
  const cookie = changeInfo?.cookie;
  return isChatgptMediaCookieDomain(cookie?.domain) && Boolean(
    cookie &&
    typeof cookie.name === 'string' &&
    cookie.name.length > 0 &&
    !cookie.partitionKey
  );
}

function createDomainFrameCookieRule(ruleId, requestDomain, cookieHeaderValue, tabIds, topDomains) {
  const extHost = typeof chrome !== 'undefined' && typeof chrome?.runtime?.id === 'string' && chrome.runtime.id
    ? [chrome.runtime.id]
    : [];
  return {
    id: ruleId,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        {
          header: 'Cookie',
          operation: 'append',
          value: cookieHeaderValue
        }
      ]
    },
    condition: {
      requestDomains: [requestDomain],
      initiatorDomains: ['chatgpt.com', 'chat.openai.com', 'oaiusercontent.com', ...extHost],
      ...(Array.isArray(topDomains) && topDomains.length > 0 ? { topDomains: [...topDomains] } : {}),
      resourceTypes: ['sub_frame', 'image', 'xmlhttprequest', 'media'],
      tabIds: normalizeTabIds(tabIds)
    }
  };
}

export async function handleChatgptTabNavigationStart(tabId) {
  if (!isValidTabId(tabId)) return false;
  if (
    typeof chrome === 'undefined' ||
    !chrome.declarativeNetRequest?.getSessionRules ||
    !chrome.declarativeNetRequest?.updateSessionRules
  ) {
    return false;
  }
  if (appliedChatgptRuleTabIds && !appliedChatgptRuleTabIds.includes(tabId)) {
    return false;
  }
  const sessionRules = await chrome.declarativeNetRequest.getSessionRules();
  const managed = sessionRules.filter(
    ({ id }) => id === CHATGPT_FRAME_COOKIE_RULE_ID || id === OAIUSERCONTENT_FRAME_COOKIE_RULE_ID
  );
  if (managed.length === 0) {
    appliedChatgptRuleTabIds = [];
    return false;
  }
  const touchesTab = managed.some((r) => normalizeTabIds(r?.condition?.tabIds).includes(tabId));
  if (!touchesTab) return false;

  const addRules = [];
  let remaining = [];
  for (const rule of managed) {
    const nextTabs = normalizeTabIds(rule?.condition?.tabIds).filter((id) => id !== tabId);
    remaining = nextTabs;
    if (nextTabs.length > 0) {
      addRules.push({
        ...rule,
        condition: { ...rule.condition, tabIds: nextTabs }
      });
    }
  }
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [CHATGPT_FRAME_COOKIE_RULE_ID, OAIUSERCONTENT_FRAME_COOKIE_RULE_ID],
    addRules
  });
  appliedChatgptRuleTabIds = remaining;
  return true;
}

export async function reconcileChatgptFrameCookies() {
  if (
    typeof chrome === 'undefined' ||
    !chrome.declarativeNetRequest?.getSessionRules ||
    !chrome.declarativeNetRequest?.updateSessionRules
  ) {
    return;
  }

  const settings = await chrome.storage.sync.get({
    enabledProviders: DEFAULT_PROVIDER_IDS
  });
  const enabledProviderIds = Array.isArray(settings.enabledProviders)
    ? settings.enabledProviders
    : DEFAULT_PROVIDER_IDS;
  const chatgptEnabled = enabledProviderIds.includes(CHATGPT_PROVIDER_ID);
  const tabIds = chatgptEnabled ? await getMultiPanelTabIds() : [];
  const active = chatgptEnabled && tabIds.length > 0;

  let chatgptHeader = '';
  let oaiContentHeader = '';
  if (active && chrome.cookies?.getAll) {
    const [chatgptCookies, oaiCookies] = await Promise.all([
      chrome.cookies.getAll({ url: CHATGPT_COOKIE_URL }).catch(() => []),
      chrome.cookies.getAll({ url: OAIUSERCONTENT_COOKIE_URL }).catch(() => [])
    ]);
    chatgptHeader = formatForwardedCookieHeader(chatgptCookies);
    oaiContentHeader = formatForwardedCookieHeader(oaiCookies);
  }

  const topDomains = getExtensionTopDomains();
  const desiredRules = [];
  if (chatgptHeader) {
    desiredRules.push(
      createDomainFrameCookieRule(CHATGPT_FRAME_COOKIE_RULE_ID, CHATGPT_DOMAIN, chatgptHeader, tabIds, topDomains)
    );
  }
  if (oaiContentHeader) {
    desiredRules.push(
      createDomainFrameCookieRule(
        OAIUSERCONTENT_FRAME_COOKIE_RULE_ID,
        OAIUSERCONTENT_DOMAIN,
        oaiContentHeader,
        tabIds,
        topDomains
      )
    );
  }

  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [CHATGPT_FRAME_COOKIE_RULE_ID, OAIUSERCONTENT_FRAME_COOKIE_RULE_ID],
    addRules: desiredRules
  });
  appliedChatgptRuleTabIds = desiredRules.length > 0 ? normalizeTabIds(tabIds) : [];
}

export function createChatgptFrameCookieReconcileScheduler(reconcile, onError = () => {}) {
  let tail = Promise.resolve();
  let pendingRun = null;

  return function scheduleReconcile() {
    if (pendingRun) return pendingRun;
    pendingRun = tail
      .then(() => {
        pendingRun = null;
        return reconcile();
      })
      .then(
        () => ({ success: true }),
        (error) => {
          onError(error);
          return { success: false, error: error?.message || String(error) };
        }
      );
    tail = pendingRun;
    return pendingRun;
  };
}
