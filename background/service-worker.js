import { notifyMessage } from '../modules/messaging.js';
import { t, initializeLanguage } from '../modules/i18n.js';
import {
  CUSTOM_PROVIDERS_STORAGE_KEY,
  loadCustomProviders
} from '../modules/custom-providers.js';
import { migrateEnabledProvidersOnUpdate } from '../modules/provider-defaults.js';
import { SHARE_SNAPSHOT_ACTION, isMultiPanelTab } from '../modules/share-trigger.js';
import { removeDeprecatedClaudeModelMode } from '../modules/settings.js';
import {
  OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION,
  reconcileOptionalProviderAccess
} from '../modules/optional-provider-access.js';
import {
  EMBEDDED_FRAME_COOKIE_SYNC_ACTION,
  createEmbeddedFrameCookieReconcileScheduler,
  isEmbeddedFrameTopLevelCookieChange,
  reconcileEmbeddedFrameCookies
} from '../modules/embedded-frame-cookies.js';
import {
  GROK_WEBSOCKET_COOKIE_SYNC_ACTION,
  createGrokWebSocketCookieReconcileScheduler,
  handleGrokTabNavigationComplete,
  handleGrokTabNavigationStart,
  handleGrokTabRemoved,
  handleMultiPanelSyncRequest,
  isGrokWebSocketCookieChange,
  isMultiPanelTopFrameSender,
  reconcileGrokWebSocketCookies
} from '../modules/grok-websocket-cookies.js';
import {
  CHATGPT_FRAME_COOKIE_SYNC_ACTION,
  createChatgptFrameCookieReconcileScheduler,
  handleChatgptTabNavigationStart,
  isChatgptFrameCookieChange,
  reconcileChatgptFrameCookies
} from '../modules/chatgpt-frame-cookies.js';

// Install event - setup context menus
const DEFAULT_SHORTCUT_SETTING = { keyboardShortcutEnabled: true };
const DEFAULT_OPEN_MODE = { openMode: 'tab' };
let keyboardShortcutEnabled = true;
let openMode = 'tab';
const PENDING_MULTI_PANEL_ACTION_KEY = 'pendingMultiPanelAction';
const PAGE_EXTRACTOR_SCRIPTS = [
  'libs/Readability.js',
  'content-scripts/page-content-extractor.js'
];

async function loadShortcutSetting() {
  try {
    const result = await chrome.storage.sync.get(DEFAULT_SHORTCUT_SETTING);
    keyboardShortcutEnabled = result.keyboardShortcutEnabled;
  } catch (error) {
    // Fallback to default if storage unavailable
    keyboardShortcutEnabled = true;
  }
}

async function loadOpenModeSetting() {
  try {
    const result = await chrome.storage.sync.get(DEFAULT_OPEN_MODE);
    openMode = result.openMode || 'tab';
  } catch (error) {
    // Fallback to default if storage unavailable
    openMode = 'tab';
  }
}

async function setPendingMultiPanelAction(action, payload = {}) {
  const pendingAction = {
    action,
    payload,
    createdAt: Date.now()
  };

  try {
    await chrome.storage.session.set({ [PENDING_MULTI_PANEL_ACTION_KEY]: pendingAction });
    return;
  } catch (error) {
    // Fallback to local storage if session storage is unavailable
  }

  try {
    await chrome.storage.local.set({ [PENDING_MULTI_PANEL_ACTION_KEY]: pendingAction });
  } catch (error) {
    // Ignore storage errors
  }
}

// 新增：打开 Multi-Panel 的函数（支持标签页和弹出窗口两种模式）
async function openMultiPanel() {
  const multiPanelUrl = chrome.runtime.getURL('multi-panel/multi-panel.html');

  if (openMode === 'popup') {
    // 弹出窗口模式：查找现有窗口或创建新窗口
    const windows = await chrome.windows.getAll({ populate: true });
    for (const win of windows) {
      for (const tab of win.tabs || []) {
        if (tab.url === multiPanelUrl) {
          // 已有窗口，聚焦它
          await chrome.windows.update(win.id, { focused: true });
          return;
        }
      }
    }

    // 创建新弹出窗口
    await chrome.windows.create({
      url: multiPanelUrl,
      type: 'popup',
      width: 1400,
      height: 900
    });
  } else {
    // 标签页模式：始终创建新标签页
    await chrome.tabs.create({
      url: multiPanelUrl,
      active: true
    });
  }
}

async function migrateProviderSettingsForUpdate(details) {
  if (details?.reason !== 'update') {
    return;
  }

  try {
    await loadCustomProviders();
    const currentSettings = await chrome.storage.sync.get({
      enabledProviders: null,
      providerOrder: null
    });
    const migratedSettings = migrateEnabledProvidersOnUpdate(
      currentSettings.enabledProviders,
      currentSettings.providerOrder
    );

    if (migratedSettings) {
      await chrome.storage.sync.set(migratedSettings);
    }
  } catch (error) {
    // Ignore storage errors during best-effort settings migration
  }
}

let optionalProviderReconcileQueue = Promise.resolve();

function scheduleOptionalProviderReconcile() {
  optionalProviderReconcileQueue = optionalProviderReconcileQueue
    .then(() => reconcileOptionalProviderAccess())
    .catch((error) => {
      console.error('[Background] Optional provider reconciliation queue failed:', error);
    });

  return optionalProviderReconcileQueue;
}

const scheduleGrokWebSocketCookieReconcile = createGrokWebSocketCookieReconcileScheduler(
  reconcileGrokWebSocketCookies,
  (error) => {
    console.error('[Background] Failed to synchronize Grok WebSocket cookies:', error);
  }
);

const scheduleChatgptFrameCookieReconcile = createChatgptFrameCookieReconcileScheduler(
  reconcileChatgptFrameCookies,
  (error) => {
    console.error('[Background] Failed to synchronize ChatGPT frame cookies:', error);
  }
);

const scheduleEmbeddedFrameCookieReconcile = createEmbeddedFrameCookieReconcileScheduler(
  reconcileEmbeddedFrameCookies,
  (error) => {
    console.error('[Background] Failed to synchronize embedded frame cookies:', error);
  }
);

chrome.runtime.onInstalled.addListener(async (details) => {
  await migrateProviderSettingsForUpdate(details);
  if (details?.reason === 'update') {
    await removeDeprecatedClaudeModelMode();
  }
  await scheduleOptionalProviderReconcile();
  await scheduleEmbeddedFrameCookieReconcile();
  await scheduleGrokWebSocketCookieReconcile();
  await scheduleChatgptFrameCookieReconcile();
  await createContextMenus();
  await loadShortcutSetting();
  await loadOpenModeSetting();
  if (details?.reason === 'update') {
    try {
      const multiPanelUrl = chrome.runtime.getURL('multi-panel/multi-panel.html');
      const openTabs = await chrome.tabs.query({ url: multiPanelUrl });
      for (const tab of openTabs) {
        if (typeof tab?.id === 'number') {
          await chrome.tabs.reload(tab.id);
        }
      }
    } catch {
      // Best-effort refresh of open workbench tabs after extension reload/update
    }
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await scheduleOptionalProviderReconcile();
  await scheduleEmbeddedFrameCookieReconcile();
  await scheduleGrokWebSocketCookieReconcile();
  await scheduleChatgptFrameCookieReconcile();
  await loadShortcutSetting();
  await loadOpenModeSetting();
});

// Create/update context menus
async function createContextMenus() {
  // Remove all existing menus
  await chrome.contextMenus.removeAll();

  // Initialize language before creating menus
  await initializeLanguage();

  // Create main context menu item
  chrome.contextMenus.create({
    id: 'open-smarter-panel',
    title: t('contextMenuSendTo'),
    contexts: ['page', 'selection', 'link']
  });
}

// Listen for settings changes and update context menus
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (changes.language) {
    createContextMenus();
  }

  // 新增：监听 openMode 变化
  if (namespace === 'sync' && changes.openMode) {
    openMode = changes.openMode.newValue || 'tab';
  }

  if (namespace === 'sync' && changes.enabledProviders) {
    scheduleOptionalProviderReconcile().then(() => {
      scheduleEmbeddedFrameCookieReconcile();
    });
    scheduleGrokWebSocketCookieReconcile();
    scheduleChatgptFrameCookieReconcile();
  }

  if (namespace === 'local' && changes[CUSTOM_PROVIDERS_STORAGE_KEY]) {
    scheduleOptionalProviderReconcile().then(() => {
      scheduleEmbeddedFrameCookieReconcile();
    });
  }
});

if (chrome.cookies?.onChanged) {
  chrome.cookies.onChanged.addListener((changeInfo) => {
    if (isGrokWebSocketCookieChange(changeInfo)) {
      scheduleGrokWebSocketCookieReconcile();
    }
    if (isChatgptFrameCookieChange(changeInfo)) {
      scheduleChatgptFrameCookieReconcile();
    }
    if (isEmbeddedFrameTopLevelCookieChange(changeInfo)) {
      scheduleEmbeddedFrameCookieReconcile();
    }
  });
}

if (chrome.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo?.status === 'loading') {
      handleGrokTabNavigationStart(tabId).catch((error) => {
        console.error('[Background] Failed to drop navigating tab from Grok cookie rule:', error);
        scheduleGrokWebSocketCookieReconcile();
      });
      handleChatgptTabNavigationStart(tabId).catch(() => {
        scheduleChatgptFrameCookieReconcile();
      });
    } else if (changeInfo?.status === 'complete') {
      if (handleGrokTabNavigationComplete(tabId)) {
        scheduleGrokWebSocketCookieReconcile();
      }
      scheduleChatgptFrameCookieReconcile();
    }
  });
}

if (chrome.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener((tabId) => {
    scheduleChatgptFrameCookieReconcile();
    handleGrokTabRemoved(tabId)
      .then((inRule) => {
        if (inRule) {
          scheduleGrokWebSocketCookieReconcile();
        }
      })
      .catch((error) => {
        console.error('[Background] Failed to handle closed Grok tab:', error);
      });
  });
}

if (chrome.permissions?.onAdded) {
  chrome.permissions.onAdded.addListener(() => {
    scheduleOptionalProviderReconcile().then(() => {
      scheduleEmbeddedFrameCookieReconcile();
    });
  });
}

if (chrome.permissions?.onRemoved) {
  chrome.permissions.onRemoved.addListener(() => {
    scheduleOptionalProviderReconcile().then(() => {
      scheduleEmbeddedFrameCookieReconcile();
    });
  });
}

async function formatSelectedTextWithSource(info) {
  const settings = await chrome.storage.sync.get({ sourceUrlPlacement: 'none' });
  const placement = settings.sourceUrlPlacement;

  if (placement === 'none') {
    return info.selectionText;
  }
  if (placement === 'beginning') {
    return `Source: ${info.pageUrl}\n\n${info.selectionText}`;
  }
  return `${info.selectionText}\n\nSource: ${info.pageUrl}`;
}

async function getContentFromContext(info, tab) {
  if (info.selectionText) {
    return formatSelectedTextWithSource(info);
  }

  try {
    await ensurePageExtractorInjected(tab);

    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'extractPageContent'
    });

    if (response && response.success) {
      return response.content;
    }
  } catch (error) {
    // Content script not ready or extraction failed
  }

  return '';
}

function canInjectIntoTab(tab) {
  if (!tab || tab.id === undefined || tab.id === null || !tab.url) {
    return false;
  }
  return tab.url.startsWith('http://') || tab.url.startsWith('https://');
}

async function ensurePageExtractorInjected(tab) {
  if (!canInjectIntoTab(tab)) {
    return;
  }

  await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: false },
    files: PAGE_EXTRACTOR_SCRIPTS
  });
}

function dispatchToMultiPanel(action, payload) {
  setTimeout(() => {
    setPendingMultiPanelAction(action, payload);
    notifyMessage({
      action,
      payload
    }).catch(() => {
      // Multi-Panel may not be ready yet, silently ignore
    });
  }, 500);
}

/**
 * On the Multi-Panel page itself, invoking the extension shares a snapshot
 * of it: this gesture is what grants activeTab for a silent capture.
 * @returns {Promise<boolean>} Whether the page was asked to share.
 */
async function requestShareSnapshotOnMultiPanel(tab) {
  if (!(await isMultiPanelTab(tab))) {
    return false;
  }
  notifyMessage({
    action: SHARE_SNAPSHOT_ACTION,
    payload: { tabId: tab.id }
  }).catch(() => {
    // The page may still be loading; the user can invoke it again
  });
  return true;
}

// Context menu click handler - opens Multi-Panel and sends message
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (!tab) {
      return;
    }

    if (await requestShareSnapshotOnMultiPanel(tab)) {
      return;
    }

    // 先打开 Multi-Panel 窗口
    await openMultiPanel();

    if (info.menuItemId === 'open-smarter-panel') {
      const contentToSend = await getContentFromContext(info, tab);
      dispatchToMultiPanel('sendToPanel', { selectedText: contentToSend });
    }
  } catch (error) {
    // Silently handle context menu errors
  }
});

// Handle action clicks (toolbar button) - opens Multi-Panel
chrome.action.onClicked.addListener(async (tab) => {
  if (!keyboardShortcutEnabled) {
    return;
  }

  if (await requestShareSnapshotOnMultiPanel(tab)) {
    return;
  }

  await openMultiPanel();
});

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace !== 'sync') return;

  if (changes.keyboardShortcutEnabled) {
    keyboardShortcutEnabled = changes.keyboardShortcutEnabled.newValue !== false;
  }
});

// Listen for version check requests
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'fetchLatestCommit') {
    // Handle version check request from options page
    handleFetchLatestCommit().then(sendResponse);
    return true; // Keep channel open for async response
  }

  if (message.action === OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION) {
    if (sender?.id !== chrome.runtime?.id) {
      sendResponse({
        success: false,
        error: 'Optional provider access sync is only available to extension pages'
      });
      return false;
    }

    scheduleOptionalProviderReconcile()
      .then(() => scheduleEmbeddedFrameCookieReconcile())
      .then(
        () => sendResponse({ success: true }),
        (error) => sendResponse({ success: false, error: error?.message || String(error) })
      );
    return true;
  }

  if (message.action === EMBEDDED_FRAME_COOKIE_SYNC_ACTION) {
    if (!isMultiPanelTopFrameSender(sender)) {
      sendResponse({
        success: false,
        error: 'Embedded frame cookie sync is only available to the Multi-Panel page'
      });
      return false;
    }

    scheduleEmbeddedFrameCookieReconcile().then(sendResponse);
    return true;
  }

  if (message.action === GROK_WEBSOCKET_COOKIE_SYNC_ACTION) {
    if (!isMultiPanelTopFrameSender(sender)) {
      sendResponse({ success: false, error: 'Grok cookie sync is only available to the Multi-Panel page' });
      return false;
    }

    handleMultiPanelSyncRequest(sender.tab.id);
    scheduleGrokWebSocketCookieReconcile({ upgradeConsentCookies: true }).then(sendResponse);
    return true;
  }

  if (message.action === CHATGPT_FRAME_COOKIE_SYNC_ACTION) {
    if (!isMultiPanelTopFrameSender(sender)) {
      sendResponse({ success: false, error: 'ChatGPT cookie sync is only available to the Multi-Panel page' });
      return false;
    }

    handleMultiPanelSyncRequest(sender.tab.id);
    scheduleChatgptFrameCookieReconcile().then(sendResponse);
    return true;
  }

  if (message.action === 'studioFetchImageAsDataUrl') {
    if (sender?.id !== chrome.runtime?.id) {
      sendResponse({ success: false, error: 'Unauthorized sender' });
      return false;
    }
    handleStudioFetchImageAsDataUrl(message.url).then(sendResponse);
    return true;
  }

  if (message.action === 'studioOptimizePrompt') {
    if (sender?.id !== chrome.runtime?.id) {
      sendResponse({ success: false, error: 'Unauthorized sender' });
      return false;
    }
    handleStudioOptimizePrompt(message.payload).then(sendResponse);
    return true;
  }

  if (message.action === 'studioFetchModels') {
    if (sender?.id !== chrome.runtime?.id) {
      sendResponse({ success: false, error: 'Unauthorized sender' });
      return false;
    }
    handleStudioFetchModels(message.payload).then(sendResponse);
    return true;
  }

  return false;
});

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function handleStudioFetchImageAsDataUrl(rawUrl) {
  try {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      return { success: false, error: '无效的图片地址' };
    }
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { success: false, error: '仅支持 HTTP(S) 图片链接' };
    }
    const allowedHost = /(?:^|\.)(?:googleusercontent\.com|oaiusercontent\.com|chatgpt\.com|openai\.com|gemini\.google\.com|gstatic\.com)$/i.test(parsed.hostname);
    if (!allowedHost) {
      return { success: false, error: '不支持的图片来源域名' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    let response;
    try {
      response = await fetch(parsed.toString(), {
        credentials: 'include',
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      return { success: false, error: `图片拉取失败 (HTTP ${response.status})` };
    }
    const contentType = (response.headers.get('content-type') || 'image/png').split(';')[0].trim().toLowerCase();
    const mimeType = contentType.startsWith('image/') ? contentType : 'image/png';
    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength === 0) {
      return { success: false, error: '返回图片为空' };
    }
    if (buffer.byteLength > 20 * 1024 * 1024) {
      return { success: false, error: '图片超过 20MB 上限' };
    }
    const base64 = arrayBufferToBase64(buffer);
    return {
      success: true,
      dataUrl: `data:${mimeType};base64,${base64}`,
      mimeType,
      size: buffer.byteLength
    };
  } catch (error) {
    return { success: false, error: error?.name === 'AbortError' ? '拉取图片超时' : (error?.message || String(error)) };
  }
}

function normalizeStudioChatCompletionsUrl(rawEndpoint) {
  const fallback = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  const trimmed = typeof rawEndpoint === 'string' && rawEndpoint.trim() ? rawEndpoint.trim() : fallback;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('API 地址必须以 https:// 或 http:// 开头');
  }
  parsed.hash = '';
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath) {
    if (parsed.hostname === 'generativelanguage.googleapis.com') {
      parsed.pathname = '/v1beta/openai/chat/completions';
    } else if (parsed.hostname === 'api.deepseek.com') {
      parsed.pathname = '/chat/completions';
    } else {
      parsed.pathname = '/v1/chat/completions';
    }
  } else if (cleanPath.endsWith('/chat/completions')) {
    parsed.pathname = cleanPath;
  } else {
    parsed.pathname = `${cleanPath}/chat/completions`;
  }
  return parsed;
}

async function handleStudioFetchModels(payload = {}) {
  try {
    const parsed = normalizeStudioChatCompletionsUrl(payload.endpoint);
    const apiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
    if (!apiKey) {
      return { success: false, error: '请先填写 API Key 再拉取模型列表' };
    }
    parsed.pathname = parsed.pathname.replace(/\/chat\/completions$/, '/models');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let response;
    try {
      response = await fetch(parsed.toString(), {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${apiKey}` },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const msg = data?.error?.message || `HTTP ${response.status}`;
      return { success: false, error: `拉取模型失败：${msg}` };
    }
    const rawIds = Array.isArray(data?.data)
      ? data.data.map((m) => String(m?.id || '').trim()).filter(Boolean)
      : [];
    // Prioritize latest Gemini Flash & text chat models, exclude pure embedding/image/tts models
    const filtered = rawIds.filter((id) => !/(embedding|tts|whisper|moderation|dall-e|gpt-image|imagen)/i.test(id));
    const scoreModel = (id) => {
      const lower = id.toLowerCase();
      if (lower.includes('gemini-3') && lower.includes('flash')) return 100;
      if (lower.includes('gemini-2.5-flash')) return 95;
      if (lower.includes('gemini') && lower.includes('flash')) return 90;
      if (lower.includes('flash')) return 80;
      if (lower.includes('deepseek-chat') || lower.includes('deepseek-v3')) return 70;
      if (lower.includes('gpt-4o-mini') || lower.includes('gpt-4.1-mini')) return 65;
      return 10;
    };
    filtered.sort((a, b) => scoreModel(b) - scoreModel(a) || a.localeCompare(b));
    return { success: true, models: filtered.slice(0, 36) };
  } catch (err) {
    return { success: false, error: err?.name === 'AbortError' ? '拉取模型超时' : (err?.message || String(err)) };
  }
}

async function handleStudioOptimizePrompt(payload = {}) {
  try {
    let parsed;
    try {
      parsed = normalizeStudioChatCompletionsUrl(payload.endpoint);
    } catch (urlErr) {
      return { success: false, error: urlErr?.message || 'API 地址格式无效，请检查后重试' };
    }
    const providerTitle = parsed.hostname === 'api.deepseek.com'
      ? 'DeepSeek'
      : parsed.hostname === 'generativelanguage.googleapis.com'
        ? 'Gemini API'
        : `AI 接口 (${parsed.hostname})`;
    const apiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
    if (!apiKey) {
      return { success: false, error: '请先填写 API Key' };
    }
    let activeModel = typeof payload.model === 'string' && payload.model.trim()
      ? payload.model.trim()
      : 'gemini-3-flash-preview';
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    if (!messages.length) {
      return { success: false, error: '优化请求内容为空' };
    }

    const buildRequestBody = (targetModel, useJsonFormat) => {
      const b = {
        model: targetModel,
        messages,
        stream: false
      };
      if (!/reasoner/i.test(targetModel)) {
        b.temperature = typeof payload.temperature === 'number' ? payload.temperature : 0.65;
      }
      if (typeof payload.maxTokens === 'number' && Number.isFinite(payload.maxTokens)) {
        b.max_tokens = Math.max(32, Math.min(4096, Math.round(payload.maxTokens)));
      }
      if (useJsonFormat && !/reasoner/i.test(targetModel)) {
        b.response_format = { type: 'json_object' };
      }
      return b;
    };

    const timeoutMs = typeof payload.timeoutMs === 'number' && Number.isFinite(payload.timeoutMs)
      ? Math.max(4000, Math.min(45000, Math.round(payload.timeoutMs)))
      : 35000;

    const sendOnce = async (targetModel, useJsonFormat) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(parsed.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify(buildRequestBody(targetModel, useJsonFormat)),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }
    };

    const wantJson = Boolean(payload.jsonMode);
    let response = await sendOnce(activeModel, wantJson);
    let rawText = await response.text();

    // Auto-fallback from gemini-3-flash-preview -> gemini-2.5-flash -> gemini-2.0-flash if a relay doesn't host v3 preview yet
    if (!response.ok && (response.status === 400 || response.status === 404) && /^gemini-3-flash/i.test(activeModel) &&
        /model|not[\s_-]*found|does not exist|not supported|unavailable|无可用渠道/i.test(rawText)) {
      for (const fallbackModel of ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash']) {
        response = await sendOnce(fallbackModel, wantJson);
        rawText = await response.text();
        if (response.ok) {
          activeModel = fallbackModel;
          break;
        }
      }
    }

    // Some OpenAI-compatible relay models reject response_format: json_object with 400; retry cleanly without it
    if (!response.ok && response.status === 400 && wantJson && /response_format|json_object/i.test(rawText)) {
      response = await sendOnce(activeModel, false);
      rawText = await response.text();
    }

    let data = null;
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }

    if (!response.ok) {
      const apiErr = data?.error?.message || data?.message || rawText.slice(0, 180);
      if (response.status === 401) {
        return { success: false, error: `${providerTitle} API Key 无效或已过期，请检查配置。` };
      }
      if (response.status === 402) {
        return { success: false, error: `${providerTitle} 账户余额不足，请充值或切换接口。` };
      }
      if (response.status === 429) {
        return { success: false, error: `${providerTitle} 请求过于频繁或触发限流，请稍后再试。` };
      }
      return { success: false, error: `${providerTitle} 请求失败 (${response.status})：${apiErr || '未知错误'}` };
    }

    const msgObj = data?.choices?.[0]?.message;
    const rawContent = typeof msgObj?.content === 'string'
      ? msgObj.content
      : Array.isArray(msgObj?.content)
        ? msgObj.content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('')
        : '';
    if (!rawContent.trim()) {
      return { success: false, error: `${providerTitle} 返回内容为空，请重试。` };
    }
    return { success: true, content: rawContent, model: data?.model || activeModel, resolvedEndpoint: parsed.toString() };
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { success: false, error: 'AI 接口响应超时，请检查网络或切换更快模型。' };
    }
    return { success: false, error: `网络请求失败：${error?.message || String(error)}` };
  }
}

// Handle version check by fetching latest commit from GitHub API
async function handleFetchLatestCommit() {
  const manifest = chrome.runtime.getManifest();
  return {
    success: true,
    data: {
      sha: manifest.version,
      shortSha: `v${manifest.version}`,
      date: new Date().toISOString(),
      message: 'PrismCanvas Local Build'
    }
  };
}

// Listen for keyboard shortcuts - simplified for Multi-Panel mode
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!keyboardShortcutEnabled) {
    return;
  }

  if (command === 'open-prompt-library') {
    // Open Multi-Panel
    await setPendingMultiPanelAction('openPromptLibrary', {});
    await openMultiPanel();

    // If it's prompt library command, also send message to open it
    setTimeout(() => {
      notifyMessage({
        action: 'openPromptLibrary',
        payload: {}
      }).catch(() => {
        // Multi-Panel may not be ready yet, ignore error
      });
    }, 500);
  } else if (command === 'toggle-focus') {
    // In Multi-Panel mode, toggle-focus just opens/focuses the Multi-Panel
    await openMultiPanel();
  }
});
