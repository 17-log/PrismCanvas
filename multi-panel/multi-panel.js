/**
 * Multi-Panel AI Comparison - Main JavaScript
 *
 * This module implements the multi-panel AI comparison feature,
 * allowing users to compare responses from multiple AI providers side by side.
 */

import {
  DEFAULT_OPTIMIZER_SETTINGS,
  DIRECTOR_GROUPS,
  REFERENCE_ROLES,
  REFERENCE_ROLE_MAP,
  compileDirectSendPrompt,
  compileNaturalPromptLocally,
  compilePromptLocally,
  completePromptLocally,
  completePromptRealtime,
  countDirectorSelections,
  createEmptyDirectorState,
  detectStrictConsistencyRisk,
  getDirectorSummaryLabels,
  getRuntimeCustomDirectorOptions,
  hasActivePromptModifiers,
  loadOptimizerSettings,
  normalizeCustomDirectorOptions,
  normalizeStudioEndpointUrl,
  optimizePromptRealtime,
  optimizePromptWithDeepSeek,
  saveOptimizerSettings,
  setRuntimeCustomDirectorOptions,
  shouldTriggerRealtimeAutocomplete
} from '../modules/studio-prompt-optimizer.js';
import { createReferenceImageEditor } from '../modules/studio-image-editor.js';
import { createOutputComparator } from '../modules/studio-comparator.js';
import { createStudioBatchHistoryController } from '../modules/studio-batch-history.js';
import {
  getProviderById,
  getEnabledProviders,
  getProviderIcon,
  getTemporaryChatNormalUrl as getProviderTemporaryChatNormalUrl,
  getTemporaryChatUrl,
  isTemporaryChatSupportedProvider,
  isUrlDrivenTemporaryChatProvider,
  requiresTemporaryChatActivationRetry
} from '../modules/providers.js';
import {
  getProviderDescriptor,
  hasProviderDescriptor,
  listProviderDescriptors
} from '../modules/provider-registry.js';
import {
  CUSTOM_API_SECRETS_CHANNEL,
  getCustomApiKeyRecord,
  onCustomApiSecretChanged
} from '../modules/custom-api-secrets.js';
import {
  getCustomProviderOrigin,
  isCustomProviderId,
  loadCustomProviders,
  subscribeCustomProvidersChanged
} from '../modules/custom-providers.js';
import { createCustomApiHostBridge } from '../modules/custom-api-bridge.js';
import { createCustomSwRecoveryController } from '../modules/custom-sw-recovery.js';
import { GROK_WEBSOCKET_COOKIE_SYNC_ACTION } from '../modules/grok-websocket-cookies.js';
import { CHATGPT_FRAME_COOKIE_SYNC_ACTION } from '../modules/chatgpt-frame-cookies.js';
import {
  EMBEDDED_FRAME_COOKIE_SYNC_ACTION,
  hasPendingEmbeddedCookieCleanupForProvider,
  requiresEmbeddedFrameCookieSync
} from '../modules/embedded-frame-cookies.js';
import { OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION } from '../modules/optional-provider-access.js';
import {
  DEFAULT_GEMINI_ACCOUNT_INDEX,
  GEMINI_ACCOUNT_OPTIONS,
  extractGoogleAccountIndexFromUrl,
  getGeminiAccountOptionLabel,
  getGeminiProviderUrl,
  getGeminiTemporaryChatNormalUrl,
  normalizeGeminiAccountIndex,
  stripGoogleAccountPathPrefix,
  toGeminiAccountSelectValue
} from '../modules/gemini-account.js';
import {
  DEFAULT_GOOGLE_PROVIDER_MODE,
  GOOGLE_PROVIDER_MODE_AI,
  GOOGLE_PROVIDER_MODE_SEARCH,
  getGoogleProviderUrl,
  normalizeGoogleProviderMode
} from '../modules/google-mode.js';
import {
  getProviderFrameOrigins,
  findMessageSourcePanel,
  getProviderOpenUrl,
  isProviderAllowedUrl,
  isProviderCurrentUrl
} from '../modules/provider-open-url.js';
import { getSetting, saveSetting } from '../modules/settings.js';
import {
  LAYOUT_PANEL_COUNTS,
  getAutoAdjustedLayout,
  getAutoShrunkLayout
} from '../modules/layout-auto-adjust.js';
import { applyTheme } from '../modules/theme-manager.js';
import { t, initializeLanguage, translatePage, getTranslationLocale } from '../modules/i18n.js';
import {
  SNAPSHOT_MAX_PROMPT_LINES,
  SNAPSHOT_MAX_SUBLINE_LINES,
  composeSnapshot,
  formatProviderList,
  formatSnapshotSubline,
  getSnapshotFileName,
  getSnapshotFrameChromeHeight,
  normalizePromptText,
  toLanguageTag
} from '../modules/share-snapshot.js';
import {
  TAB_CAPTURE_ERRORS,
  TAB_CAPTURE_KINDS,
  TabCaptureError,
  openTabCaptureSource
} from '../modules/tab-capture.js';
import {
  SNAPSHOT_MODES,
  SnapshotCancelledError,
  SnapshotLayoutChangedError,
  captureCurrentView,
  captureFullAnswers
} from '../modules/snapshot-capture.js';
import { SHARE_SNAPSHOT_ACTION, getExecuteActionShortcut } from '../modules/share-trigger.js';
import {
  createBroadcastGate,
  createPanelActionResultWaiter,
  determinePanelMessageType,
  getPanelActionResultTimeoutMs
} from '../modules/panel-action-results.js';
import {
  MAX_ATTACHMENT_COUNT,
  MAX_DOCUMENT_COUNT,
  formatFileSize,
  getAttachmentBadge,
  isDocumentAttachment,
  isImageAttachment,
  prepareAttachmentsForOpenModeHandoff,
  validateAttachmentFile
} from '../modules/attachment-utils.js';
import {
  getAllPrompts,
  searchPrompts,
  recordPromptUsage,
  getRecentlyUsedPrompts,
  getFavoritePrompts,
  savePrompt,
  updatePrompt,
  deletePrompt,
  getPrompt
} from '../modules/prompt-manager.js';
import {
  applyPanelFitScale,
  createPanelFitState,
  getPanelFitScale,
  updatePanelFitState
} from '../modules/panel-fit.js';
import { setupPanelResize } from '../modules/panel-resize.js';
import {
  bindHorizontalWheelScroll,
  createHorizontalSliderRail,
  scrollItemIntoHorizontalView
} from '../modules/tab-slider-rail.js';
import {
  DEFAULT_POPUP_HEIGHT,
  DEFAULT_POPUP_WIDTH,
  HANDOFF_QUERY_PARAM,
  OpenModeSwitchUnsupportedError,
  PRESERVED_STATE_KEY,
  createHandoffStorageKey,
  generateHandoffToken,
  getHandoffTokenFromUrl,
  stripHandoffTokenFromUrl,
  switchTabOpenMode
} from '../modules/open-mode-switcher.js';
import { createPointerGuard, createPointerTracker } from '../modules/pointer-guard.js';


// ===== State Management =====
const chrome = globalThis.chrome;
let currentLayout = '1x3';
let panels = []; // Array of { id, providerId, iframe, state }
// Re-fits pages when their panel changes width (window, layout or drag).
const panelFitObserver = typeof ResizeObserver === 'function'
  ? new ResizeObserver((entries) => {
    entries.forEach(({ target }) => {
      const panel = panels.find(candidate => candidate.iframe?.parentElement === target);
      if (panel) {
        const nextWidth = target.clientWidth;
        if (typeof panel.lastFitObservedWidth === 'number' && Math.abs(nextWidth - panel.lastFitObservedWidth) < 1) {
          return;
        }
        panel.lastFitObservedWidth = nextWidth;
        updatePanelFit(panel);
      }
    });
  })
  : null;
let uploadedAttachments = []; // Array of { id, kind, name, type, ext, size, dataUrl?, originalDataUrl?, role?, annotated?, paddedRatio?, bytes?, textContent?, isPlainText?, badge?, badgeTone? }
let workspaceDirectorState = createEmptyDirectorState();
let workspaceOptimizerSettings = { ...DEFAULT_OPTIMIZER_SETTINGS };
let workspaceOptimizerMode = 'single'; // 'single' | 'variants'
let workspaceOptimizerLang = 'zh'; // 'zh' | 'en'
let workspaceOptimizerRunning = false;
let workspaceLastOptimizerResult = null;
let workspaceTabAutocompleteState = {
  draft: '',
  suffix: '',
  fullPrompt: '',
  mode: 'rewrite',
  source: 'local',
  model: '',
  providerLabel: '',
  needsApiKey: false,
  apiError: '',
  loading: false,
  timerId: null,
  seq: 0,
  dismissedDraft: '',
  undoOriginalDraft: '',
  undoReplacedText: ''
};
let workspaceReusableApiProviders = []; // Auto-discovered Custom API providers with stored keys in IndexedDB
const workspaceAutocompleteCache = new Map();
let workspaceFocusedPanelId = null;
let workspaceFocusComposerCollapsed = false;
let workspaceStageMode = 'balanced'; // 'compose' | 'balanced' | 'review'
let workspaceStageBeforeOptimizer = null;
let workspaceComposerCustomHeight = 0; // User-dragged height in balanced mode (0 = auto)
let workspaceComposeSplitHeight = 0; // Optional user-dragged height override while in compose stage
let workspaceRefEditor = null;
let workspaceComparator = null;
let workspaceBatchHistory = null;
let panelSelectorsRail = null;
let panelGridRail = null;
let activeRolePickerAttachmentId = null;
const pendingImageCollectWaiters = new Map(); // requestId -> { resolve, timer }
let pendingAttachments = 0;
let attachmentQueue = Promise.resolve();
let attachmentGeneration = 0;
const workspaceDelivery = new Map();
let lastWorkspaceSend = null;
let lastSentDraft = null;
const activeSendWaiters = new Set();
let activeBroadcastCancelled = false;
let draggedAttachmentId = null;
const broadcastGate = createBroadcastGate();
let fillActionRequestCounter = 0;
let loadingPanelIds = new Set(); // Track iframes still loading, used for focus protection
let newChatFocusRestoreTimerIds = [];
let focusRestoreGeneration = 0; // Bumped on every cancel so queued refocus frames are dropped
let isRestoringFocusAfterNewChat = false;
let sendFocusRestoreTimerIds = [];
let isRestoringFocusAfterSend = false;
let activeSendFocusRequestId = null;
let sendFocusRequestCounter = 0;
let sendFocusActivePanelIds = new Set();
let sendFocusFillingPanelIds = new Set(); // Panels still running the fill that started the restore
let sendFocusBusyDetectionTimeoutIds = new Map();
let sendFocusHardTimeoutIds = new Map();
let tempChatRetryTimerIds = new Map();
let tempChatCleanupTimerId = null;
let tempChatPendingPanelIds = new Set();
let tempChatDeactivationRetryTimerIds = new Map();
let tempChatDeactivationCleanupTimerId = null;
let tempChatDeactivationPendingPanelIds = new Set();
let tempChatButtonRestoreTimerId = null;
let isTemporaryChatModeEnabled = false;
let customApiHostBridge = null;
let customSwRecoveryController = null;
const pendingInPageModelWaiters = new Map();

function getResolvedHostTheme() {
  return isDarkThemeActive() ? 'dark' : 'light';
}

function getThemeAwareProviderIcon(provider) {
  return getProviderIcon(provider);
}

function isDarkThemeActive() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function getDropdownThemePalette() {
  if (isDarkThemeActive()) {
    return {
      menuBackground: '#2d2d2d',
      menuBorder: '#444',
      menuText: '#e0e0e0',
      itemHoverBackground: '#3a3a3a',
      selectedBackground: '#1a3a5a',
      selectedText: '#64b5f6'
    };
  }

  return {
    menuBackground: 'white',
    menuBorder: '#e0e0e0',
    menuText: '#333',
    itemHoverBackground: '#f5f5f5',
    selectedBackground: '#e3f2fd',
    selectedText: '#1976d2'
  };
}

function getLocalizedText(key, fallback, substitutions = null) {
  const message = t(key, substitutions);
  const fallbackValues = substitutions === null
    ? []
    : (Array.isArray(substitutions) ? substitutions : [substitutions]);
  const resolvedFallback = fallbackValues.reduce(
    (text, value, index) => text.replaceAll(`$${index + 1}`, value),
    fallback
  );
  return message && message !== key ? message : resolvedFallback;
}

function refreshThemeAwareProviderIcons() {
  document.querySelectorAll('img[data-provider-id]').forEach((img) => {
    const provider = getProviderById(img.dataset.providerId);
    if (!provider) return;
    img.src = getThemeAwareProviderIcon(provider);
  });
}
let currentGoogleProviderMode = DEFAULT_GOOGLE_PROVIDER_MODE;
let currentGeminiAccountIndex = DEFAULT_GEMINI_ACCOUNT_INDEX;
let pendingRestoredWorkspace = null;
let workspaceWrite = Promise.resolve();
let workspaceSaveScheduled = false;

// 提示词编辑器状态
let currentEditingPromptId = null;

// Open mode state
let isPopupWindow = false;   // Whether the current window is a popup window
let currentTabId = null;
let lastNormalWindowId = null;
let isTogglingOpenMode = false;
let tabAttachmentListenerRegistered = false;
let pendingTabAttachmentWindowId = null;

// Default panel configuration
const MAX_PANELS = 12;
const WORKSPACE_STORAGE_KEY = 'multiPanelWorkspace';
const WORKSPACE_WEB_PROVIDERS = ['chatgpt', 'gemini'];
const WORKSPACE_DELIVER = 'PRISMCANVAS_WORKSPACE_DELIVER';
const WORKSPACE_PROGRESS = 'PRISMCANVAS_WORKSPACE_PROGRESS';
const WORKSPACE_MODE_STATE = 'PRISMCANVAS_WORKSPACE_MODE_STATE';
const WORKSPACE_SET_MODE = 'PRISMCANVAS_WORKSPACE_SET_MODE';
const WORKSPACE_VERIFY = 'PRISMCANVAS_WORKSPACE_VERIFY';
const WORKSPACE_FRESH_DRAFT = 'PRISMCANVAS_WORKSPACE_FRESH_DRAFT';
const WORKSPACE_FRESH_STATE = 'PRISMCANVAS_WORKSPACE_FRESH_STATE';
const WORKSPACE_FRAME_READY_TIMEOUT_MS = 25000;
const WORKSPACE_LOADING_SLOW_HINT_MS = 8000;
const WORKSPACE_FRESH_DRAFT_TIMEOUT_MS = 14000;
const WORKSPACE_PRESETS = Object.freeze({
  dual: { providers: ['chatgpt', 'gemini'], layout: '1x2' },
  triple: { providers: ['chatgpt', 'chatgpt', 'gemini'], layout: '1x3' },
  quad: { providers: ['chatgpt', 'chatgpt', 'gemini', 'gemini'], layout: '2x2' }
});
const PANEL_LOAD_FOCUS_GRACE_MS = 3000;
let workspaceBatchPending = false;
let workspaceNativeFocusUntil = 0;
const PENDING_MULTI_PANEL_ACTION_KEY = 'pendingMultiPanelAction';
const SEND_FOCUS_RESTORE_DELAYS = [0, 80, 200, 400, 800, 1500, 2500, 4000, 6000, 8000, 10000, 12000];
const SEND_FOCUS_NO_BUSY_TIMEOUT_MS = 2000;
const SEND_FOCUS_HARD_TIMEOUT_MS = 90000;
const MULTI_PANEL_PROVIDER_STATUS_CONTEXT = 'multi-panel-provider-status';
const PRISMCANVAS_PROVIDER_BUSY = 'PRISMCANVAS_PROVIDER_BUSY';
const PRISMCANVAS_PROVIDER_IDLE = 'PRISMCANVAS_PROVIDER_IDLE';
const PRISMCANVAS_PROVIDER_USER_INTERACTION = 'PRISMCANVAS_PROVIDER_USER_INTERACTION';
const PRISMCANVAS_TEMP_CHAT_ENABLED = 'PRISMCANVAS_TEMP_CHAT_ENABLED';
const PRISMCANVAS_TEMP_CHAT_DISABLED = 'PRISMCANVAS_TEMP_CHAT_DISABLED';
const PRISMCANVAS_PROVIDER_LOCATION = 'PRISMCANVAS_PROVIDER_LOCATION';
const PRISMCANVAS_PAGE_WIDTH = 'PRISMCANVAS_PAGE_WIDTH';
const TEMP_CHAT_RETRY_DELAYS = [1200, 2500, 4000];
const CUSTOM_TEMP_CHAT_RETRY_DELAYS = [150, 800, 2000];
const TEMP_CHAT_OPERATION_TIMEOUT_MS = 5000;
let isInitialized = false;

function normalizeLayout(layout) {
  if (LAYOUT_PANEL_COUNTS[layout]) {
    return layout;
  }
  return '1x2';
}

function handleHostThemeChanged() {
  refreshThemeAwareProviderIcons();
  customApiHostBridge?.broadcastTheme(getResolvedHostTheme());
}

// ===== Initialization =====
async function init() {
  const entryUrl = new URL(location.href);
  if (entryUrl.searchParams.get('mode') === 'image-studio') {
    entryUrl.searchParams.delete('mode');
    history.replaceState(history.state, '', entryUrl);
  }
  document.addEventListener('prismcanvas:themechange', handleHostThemeChanged);
  await loadCustomProviders();
  await applyTheme();
  customApiHostBridge?.dispose();
  customApiHostBridge = createCustomApiHostBridge({
    getPanels: () => panels,
    getTheme: getResolvedHostTheme
  });
  customSwRecoveryController?.dispose();
  customSwRecoveryController = createCustomSwRecoveryController({
    getPanels: () => panels,
    isCustomWebProvider: (providerId) => isCustomWebProvider(providerId) || WORKSPACE_WEB_PROVIDERS.includes(providerId),
    getProviderOrigin: (providerId) => getCustomProviderOrigin(providerId) || getProviderFrameOrigins(providerId)[0] || null,
    syncAccess: async () => {
      await requestOptionalProviderAccessSync();
      await requestChatgptFrameCookieSync();
    },
    reloadPanel: (panel, targetUrl, options) => reloadPanelIframe(panel, targetUrl, options)
  });
  await initializeLanguage();
  document.documentElement.lang = getTranslationLocale().replaceAll('_', '-');
  translatePage();
  registerRuntimeMessageListener();
  registerStorageChangeListener();
  registerTabAttachmentListener();

  // Detect window type and load mode
  await detectWindowType();

  // Restore state if needed (after mode switch)
  await restoreStateIfNeeded();

  // Load saved settings
  await loadSettings();

  await setupPanelResize({
    grid: document.getElementById('panel-grid'),
    getLayout: () => currentLayout,
    storage: typeof chrome !== 'undefined' && chrome.storage?.local
      ? chrome.storage.local
      : { async get() { return {}; }, async set() {} },
    label: t('panelResizeHandle')
  });

  setupWorkspaceSliderRails();
  window.addEventListener('message', handleProviderStatusMessage);
  await initializePanels();

  // Setup event listeners
  setupEventListeners();
  setupShareSnapshot();
  updateTemporaryChatButtonState();
  focusUnifiedInput({ force: true });

  isInitialized = true;
  await handlePendingMultiPanelAction();
}

function focusUnifiedInput({ force = false } = {}) {
  if (typeof document === 'undefined' || workspaceStageMode === 'review') {
    return;
  }
  const inputTextarea = document.getElementById('unified-input');
  if (!inputTextarea || inputTextarea.offsetParent === null) {
    return;
  }

  const active = document.activeElement;
  const shouldFocus = force || !active || active.tagName === 'IFRAME' || active === document.body;
  if (!shouldFocus) {
    return;
  }

  // A click into a panel can cancel the protection before this frame runs.
  const generation = focusRestoreGeneration;
  requestAnimationFrame(() => {
    if (
      typeof document === 'undefined' ||
      generation !== focusRestoreGeneration ||
      (!force && !shouldPreserveUnifiedInputFocus())
    ) {
      return;
    }
    const currentActive = document.activeElement;
    if (
      !force &&
      currentActive &&
      currentActive.tagName !== 'IFRAME' &&
      currentActive !== document.body &&
      currentActive !== document.documentElement &&
      currentActive !== inputTextarea
    ) {
      return;
    }
    // The user moved on to a dialog or dropdown menu, e.g. to edit a snapshot title or pick a provider.
    if (isFocusInOpenModal() || isFocusInOpenDropdownMenu()) {
      return;
    }
    try {
      inputTextarea.focus({ preventScroll: true });
    } catch {
      inputTextarea.focus();
    }
  });
}

function isFocusInOpenModal() {
  const historyDrawer = document.getElementById('workspace-history-modal');
  if (historyDrawer && !historyDrawer.hidden) return true;
  const comparator = document.getElementById('workspace-comparator-modal');
  if (comparator && !comparator.hidden) return true;
  const modal = document.activeElement?.closest?.('.modal');
  return Boolean(modal) && modal.style.display !== 'none';
}

function isFocusInOpenDropdownMenu() {
  return Boolean(
    document.activeElement?.closest?.('.add-panel-menu, .provider-switcher-menu, .panel-overflow-menu, [role="menu"]')
  );
}

function shouldPreserveUnifiedInputFocus() {
  return Date.now() >= workspaceNativeFocusUntil &&
    (loadingPanelIds.size > 0 || isRestoringFocusAfterNewChat || isRestoringFocusAfterSend);
}

function isGoogleProvider(providerId) {
  return providerId === 'google';
}

function isGeminiProvider(providerId) {
  return providerId === 'gemini';
}

export function isSendFocusTrackedProvider(providerId) {
  return providerId === 'chatgpt' || providerId === 'aistudio';
}

function isCustomWebProvider(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  return Boolean(descriptor?.access === 'custom' && descriptor.customKind !== 'api');
}

function requiresOptionalProviderAccessSync(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  return descriptor?.access === 'optional' || descriptor?.access === 'custom';
}

async function requestOptionalProviderAccessSync() {
  if (!chrome?.runtime?.sendMessage) {
    return;
  }
  try {
    const response = await chrome.runtime.sendMessage({
      action: OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION
    });
    if (response && response.success === false) {
      console.warn('[Multi-Panel] Optional provider access sync failed:', response.error);
    }
  } catch (error) {
    console.warn('[Multi-Panel] Optional provider access sync failed:', error);
  }
}

// The service worker owns the forwarding rule and serializes updates to it;
// a failed sync must not block the panel from loading.
async function requestGrokWebSocketCookieSync() {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  try {
    const response = await chrome.runtime.sendMessage({ action: GROK_WEBSOCKET_COOKIE_SYNC_ACTION });
    if (!response?.success) {
      console.warn('[Multi-Panel] Grok WebSocket cookie sync failed:', response?.error);
    }
  } catch (error) {
    console.warn('[Multi-Panel] Grok WebSocket cookie sync failed:', error);
  }
}

async function requestChatgptFrameCookieSync() {
  if (!chrome?.runtime?.sendMessage) return;
  try {
    await chrome.runtime.sendMessage({ action: CHATGPT_FRAME_COOKIE_SYNC_ACTION });
  } catch (error) {
    console.warn('[Multi-Panel] ChatGPT frame cookie sync failed:', error);
  }
}

async function requestEmbeddedFrameCookieSync() {
  if (!chrome?.runtime?.sendMessage) {
    return null;
  }
  try {
    const response = await chrome.runtime.sendMessage({ action: EMBEDDED_FRAME_COOKIE_SYNC_ACTION });
    if (response && (response.success === false || response.ok === false)) {
      console.warn(
        '[Multi-Panel] Embedded frame cookie sync incomplete:',
        response.error || `pending cleanups: ${response.pendingCleanupCount || 0}`
      );
    }
    return response || null;
  } catch (error) {
    console.warn('[Multi-Panel] Embedded frame cookie sync failed:', error);
    return null;
  }
}

function getPanelGeminiAccountIndex(panel) {
  if (!panel || !isGeminiProvider(panel.providerId)) {
    return DEFAULT_GEMINI_ACCOUNT_INDEX;
  }
  return normalizeGeminiAccountIndex(
    panel.geminiAccountIndex !== undefined ? panel.geminiAccountIndex : currentGeminiAccountIndex
  );
}

function normalizeChatgptEntryMode(mode) {
  return mode === 'chat' ? 'chat' : 'images';
}

function getChatgptEntryUrl(mode) {
  return normalizeChatgptEntryMode(mode) === 'chat'
    ? 'https://chatgpt.com/'
    : 'https://chatgpt.com/images/';
}

function getTemporaryChatNormalUrl(providerId, panel = null) {
  if (providerId === 'chatgpt') {
    return getChatgptEntryUrl(panel?.chatgptEntryMode);
  }
  const geminiAccountIndex = panel ? getPanelGeminiAccountIndex(panel) : currentGeminiAccountIndex;
  if (isGeminiProvider(providerId) && geminiAccountIndex !== null) {
    return getGeminiTemporaryChatNormalUrl(geminiAccountIndex);
  }

  const configuredNormalUrl = getProviderTemporaryChatNormalUrl(providerId);
  if (configuredNormalUrl !== null) {
    return configuredNormalUrl;
  }

  const provider = getProviderById(providerId);
  if (!provider) {
    return '';
  }

  return isGoogleProvider(providerId)
    ? getGoogleProviderUrl(currentGoogleProviderMode)
    : provider.url;
}

function getPanelProviderMode(panel) {
  return isGoogleProvider(panel.providerId) ? currentGoogleProviderMode : null;
}

/**
 * Posts a message to a panel's provider page on each origin it may be on,
 * never to '*': a frame that navigated elsewhere receives nothing.
 */
function postToPanelFrame(panel, message) {
  const target = panel?.iframe?.contentWindow;
  if (!target) {
    return;
  }
  const payload = getProviderDescriptor(panel.providerId)?.access === 'custom'
    ? { ...message, providerId: panel.providerId }
    : message;
  // Post to every configured origin: a cached reported URL can outlive a
  // redirect (e.g. chatgpt.com <-> chat.openai.com), and the browser drops
  // copies whose target origin does not match the frame's current origin.
  getProviderFrameOrigins(panel.providerId).forEach((origin) => {
    target.postMessage(payload, origin);
  });
}

function enableWorkspacePreview(panel) {
  if (!WORKSPACE_WEB_PROVIDERS.includes(panel?.providerId)) return;
  postToPanelFrame(panel, {
    type: 'PRISMCANVAS_IMAGE_STUDIO_ENABLE',
    context: 'multi-panel',
    zoomLabel: getLocalizedText('workspaceZoomImage', '放大看图'),
    label: getLocalizedText('workspaceOpenInTab', 'Open in tab'),
    expandLabel: panel.providerId === 'chatgpt'
      ? getLocalizedText('workspaceExpandGptEdit', '大屏改图')
      : getLocalizedText('workspaceExpandImage', '大屏查看'),
    regenLabel: getLocalizedText('workspaceRegenerateImage', '重新生成'),
    continueLabel: getLocalizedText('workspaceContinueInWorkbench', 'Continue here'),
    useRefLabel: getLocalizedText('workspaceUseAsRef', 'Use as ref'),
    useRefDoneLabel: getLocalizedText('workspaceUseAsRefDone', 'Added ✓')
  });
}

function supportsInPageNewChat(providerId) {
  return getProviderDescriptor(providerId)?.capabilities?.inPageNewChat !== false;
}

function supportsImageUpload(providerId) {
  return getProviderDescriptor(providerId)?.capabilities?.imageUpload !== false;
}

function postNewChatToPanel(panel, { reloadUrl = null } = {}) {
  if (!panel || isPanelPendingCleanupBlocked(panel)) {
    return;
  }

  customApiHostBridge?.abortPanelStream(panel.id);

  if (!supportsInPageNewChat(panel.providerId)) {
    reloadPanelIframe(panel, reloadUrl || getProviderFrameUrl(panel.providerId, panel));
    return;
  }

  if (!panel.iframe || !panel.iframe.contentWindow) {
    return;
  }

  postToPanelFrame(panel, {
    type: 'NEW_CHAT',
    providerMode: getPanelProviderMode(panel),
    context: 'multi-panel'
  });
}

function getProviderFrameUrl(providerId, panelOrAccountIndex = undefined) {
  const provider = getProviderById(providerId);
  if (!provider) {
    return '';
  }

  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom' && descriptor.customKind === 'api') {
    const separator = provider.url.includes('?') ? '&' : '?';
    return `${provider.url}${separator}theme=${encodeURIComponent(getResolvedHostTheme())}`;
  }

  if (isTemporaryChatModeEnabled && isUrlDrivenTemporaryChatProvider(providerId)) {
    return getTemporaryChatUrl(providerId);
  }

  if (providerId === 'chatgpt') {
    const entryMode = panelOrAccountIndex && typeof panelOrAccountIndex === 'object'
      ? panelOrAccountIndex.chatgptEntryMode
      : 'images';
    return getChatgptEntryUrl(entryMode);
  }

  const geminiAccountIndex = panelOrAccountIndex && typeof panelOrAccountIndex === 'object'
    ? getPanelGeminiAccountIndex(panelOrAccountIndex)
    : (panelOrAccountIndex !== undefined
      ? normalizeGeminiAccountIndex(panelOrAccountIndex)
      : currentGeminiAccountIndex);
  if (isGeminiProvider(providerId) && geminiAccountIndex !== null) {
    return getGeminiProviderUrl(geminiAccountIndex);
  }

  return isGoogleProvider(providerId)
    ? getGoogleProviderUrl(currentGoogleProviderMode)
    : provider.url;
}

function createProviderIconImage(provider, className = '') {
  const img = document.createElement('img');
  img.setAttribute('src', getThemeAwareProviderIcon(provider));
  img.setAttribute('alt', provider.name);
  if (className) {
    img.className = className;
  }
  img.dataset.providerId = provider.id;
  return img;
}

function createIconButtonWithMarkup(className, title, staticIconMarkup) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.title = title;
  button.setAttribute('aria-label', title);
  button.innerHTML = staticIconMarkup;
  button.firstElementChild?.setAttribute('aria-hidden', 'true');
  return button;
}

function createGoogleModeSelectElement(mode = currentGoogleProviderMode) {
  const normalizedMode = normalizeGoogleProviderMode(mode);
  const select = document.createElement('select');
  select.className = 'panel-google-mode-select';
  select.title = 'Google mode';

  const aiOption = document.createElement('option');
  aiOption.value = GOOGLE_PROVIDER_MODE_AI;
  aiOption.textContent = 'AI Mode';
  if (normalizedMode === GOOGLE_PROVIDER_MODE_AI) {
    aiOption.selected = true;
  }

  const searchOption = document.createElement('option');
  searchOption.value = GOOGLE_PROVIDER_MODE_SEARCH;
  searchOption.textContent = 'Search';
  if (normalizedMode === GOOGLE_PROVIDER_MODE_SEARCH) {
    searchOption.selected = true;
  }

  select.append(aiOption, searchOption);
  select.value = normalizedMode;
  return select;
}

function fitPanelSelectWidth(select) {
  if (!(select instanceof HTMLSelectElement)) {
    return;
  }

  const selectedOption = select.options[select.selectedIndex];
  const text = selectedOption?.textContent || select.value || '';
  const sizingProbe = document.createElement('span');
  const computedStyle = window.getComputedStyle(select);

  sizingProbe.textContent = text;
  sizingProbe.style.position = 'absolute';
  sizingProbe.style.visibility = 'hidden';
  sizingProbe.style.whiteSpace = 'pre';
  sizingProbe.style.font = computedStyle.font;
  sizingProbe.style.fontSize = computedStyle.fontSize;
  sizingProbe.style.fontWeight = computedStyle.fontWeight;
  sizingProbe.style.letterSpacing = computedStyle.letterSpacing;

  document.body.appendChild(sizingProbe);
  const measuredWidth = Math.ceil(sizingProbe.getBoundingClientRect().width);
  sizingProbe.remove();

  const horizontalPadding = (parseFloat(computedStyle.paddingLeft) || 0) +
    (parseFloat(computedStyle.paddingRight) || 0);
  const horizontalBorder = (parseFloat(computedStyle.borderLeftWidth) || 0) +
    (parseFloat(computedStyle.borderRightWidth) || 0);
  const safetyAllowance = 6;

  select.style.width = `${Math.max(
    72,
    Math.ceil(measuredWidth + horizontalPadding + horizontalBorder + safetyAllowance)
  )}px`;
}

function createGeminiAccountSelectElement(accountIndex = currentGeminiAccountIndex) {
  const normalizedAccount = normalizeGeminiAccountIndex(accountIndex);
  const selectedValue = toGeminiAccountSelectValue(normalizedAccount);
  const select = document.createElement('select');
  select.className = 'panel-gemini-account-select';
  select.title = 'Google account (/u/0, /u/1, …)';

  const optionIndices = GEMINI_ACCOUNT_OPTIONS.includes(normalizedAccount)
    ? GEMINI_ACCOUNT_OPTIONS
    : [...GEMINI_ACCOUNT_OPTIONS, normalizedAccount];

  optionIndices.forEach((candidate) => {
    const option = document.createElement('option');
    const optionValue = toGeminiAccountSelectValue(candidate);
    option.value = optionValue;
    option.textContent = getGeminiAccountOptionLabel(candidate);
    if (optionValue === selectedValue) {
      option.selected = true;
    }
    select.appendChild(option);
  });

  select.value = selectedValue;
  return select;
}

function createChatgptEntryButtonElement(entryMode = 'images') {
  const normalized = normalizeChatgptEntryMode(entryMode);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'panel-chatgpt-entry-btn';
  applyChatgptEntryButtonUi(btn, normalized);
  return btn;
}

function applyChatgptEntryButtonUi(btn, entryMode) {
  if (!btn) return;
  const normalized = normalizeChatgptEntryMode(entryMode);
  const isImages = normalized === 'images';
  const label = isImages
    ? getLocalizedText('workspaceChatgptImagesMode', '图像')
    : getLocalizedText('workspaceChatgptChatMode', '对话');
  const title = isImages
    ? getLocalizedText('workspaceChatgptImagesModeTitle', '当前：ChatGPT 图像生图模式（保留左下角重新生成）；点击切换普通对话')
    : getLocalizedText('workspaceChatgptChatModeTitle', '当前：ChatGPT 普通对话模式；点击切回图像生图模式');
  btn.dataset.entryMode = normalized;
  btn.setAttribute('aria-pressed', String(isImages));
  btn.title = title;
  btn.setAttribute('aria-label', title);
  const svgIcon = isImages
    ? '<svg class="chatgpt-entry-svg" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2.2"/><circle cx="5.6" cy="6" r="1.1"/><path d="m2.6 11.8 3.4-3.1 2.5 2.2 2-1.8 3 2.7"/></svg>'
    : '<svg class="chatgpt-entry-svg" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.2h11a1.3 1.3 0 0 1 1.3 1.3v6a1.3 1.3 0 0 1-1.3 1.3H6.2l-3.2 2.4v-2.4h-.5a1.3 1.3 0 0 1-1.3-1.3v-6a1.3 1.3 0 0 1 1.3-1.3Z"/></svg>';
  btn.innerHTML = `${svgIcon}<span class="chatgpt-entry-label">${label}</span>`;
}

function syncPanelChatgptEntryControl(panel) {
  if (!panel || panel.providerId !== 'chatgpt') return;
  const btn = document.getElementById(panel.id)?.querySelector('.panel-chatgpt-entry-btn');
  if (btn) {
    applyChatgptEntryButtonUi(btn, panel.chatgptEntryMode);
  }
}

async function setPanelChatgptEntryMode(panel, nextMode, { reload = true } = {}) {
  if (!panel || panel.providerId !== 'chatgpt' || broadcastGate.isActive() || workspaceBatchPending) return;
  const normalized = normalizeChatgptEntryMode(nextMode);
  panel.chatgptEntryMode = normalized;
  panel.pendingImagesSidebarActivate = normalized === 'images';
  syncPanelChatgptEntryControl(panel);
  scheduleWorkspaceSave();
  if (reload) {
    if (!isPanelPendingCleanupBlocked(panel)) {
      setWorkspacePanelStatus(panel, 'preparing');
    }
    await Promise.race([
      snapshotPanelOutputsToHistory([panel]),
      new Promise((resolve) => setTimeout(resolve, 1200))
    ]);
    forgetWorkspaceConversation(panel);
    if (!isPanelPendingCleanupBlocked(panel)) {
      beginWorkspaceFreshChat(panel);
      panel.modeToApply = isTemporaryChatModeEnabled ? null : panel.nativeModePreference;
      reloadPanelIframe(panel, getProviderFrameUrl('chatgpt', panel));
    }
    showToast(
      normalized === 'images'
        ? `已将 ${getPanelLabel(panel)} 切换为「图像」生图模式（保留左下角重新生成）`
        : `已将 ${getPanelLabel(panel)} 切换为普通「对话」模式`
    );
  }
}

function populatePanelHeaderRight(
  headerRightEl,
  providerId,
  geminiAccountIndex = currentGeminiAccountIndex,
  chatgptEntryMode = 'images'
) {
  const children = [];
  if (WORKSPACE_WEB_PROVIDERS.includes(providerId)) {
    const mode = document.createElement('select');
    mode.className = 'workspace-native-mode';
    const title = getLocalizedText('workspaceNativeMode', 'Native page mode');
    mode.title = title;
    mode.setAttribute('aria-label', title);
    mode.append(
      new Option(getLocalizedText('workspaceModeLabel', 'Mode'), ''),
      new Option(providerId === 'gemini'
        ? getLocalizedText('workspaceGeminiChat', 'Chat')
        : getLocalizedText('workspaceChatGPTChat', 'Chat'), 'chat'),
      new Option(providerId === 'gemini'
        ? getLocalizedText('workspaceGeminiTask', 'Task')
        : getLocalizedText('workspaceChatGPTWork', 'Work'), 'alternate')
    );
    mode.options[0].disabled = true;
    mode.disabled = true;
    mode.hidden = true;
    children.push(mode);
  }
  if (providerId === 'chatgpt') {
    children.push(createChatgptEntryButtonElement(chatgptEntryMode));
  }
  if (isGoogleProvider(providerId)) {
    children.push(createGoogleModeSelectElement());
  } else if (isGeminiProvider(providerId)) {
    const accountBadge = document.createElement('button');
    accountBadge.type = 'button';
    accountBadge.className = 'panel-gemini-account-badge';
    accountBadge.title = getLocalizedText('workspaceGeminiAccountLabel', 'Google account');
    const normalized = normalizeGeminiAccountIndex(geminiAccountIndex);
    accountBadge.hidden = normalized === null;
    accountBadge.textContent = normalized !== null ? `u/${normalized}` : '';
    children.push(accountBadge);
  }
  const expandButton = document.createElement('button');
  expandButton.type = 'button';
  expandButton.className = 'panel-expand-btn';
  expandButton.setAttribute('aria-pressed', 'false');
  expandButton.title = getLocalizedText('workspaceBigScreenTitle', 'Expand this window to big screen');
  expandButton.innerHTML =
    '<svg class="panel-expand-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<polyline points="10 2 14 2 14 6"></polyline><polyline points="6 14 2 14 2 10"></polyline>' +
    '<line x1="14" y1="2" x2="9.5" y2="6.5"></line><line x1="2" y1="14" x2="6.5" y2="9.5"></line></svg>' +
    `<span class="panel-expand-label">${getLocalizedText('workspaceBigScreenShort', '大屏')}</span>`;
  children.push(expandButton);

  const continueButton = document.createElement('button');
  continueButton.type = 'button';
  continueButton.className = 'panel-only-target-btn';
  continueButton.textContent = getLocalizedText('workspaceContinueHere', 'Continue');
  continueButton.title = getLocalizedText('workspaceSendOnlyHere', 'Send only to this window');
  children.push(continueButton);
  children.push(createIconButtonWithMarkup(
    'panel-new-chat-btn',
    getLocalizedText('workspaceNewChat', 'New chat in this window'),
    '<span class="material-symbols-outlined">add_comment</span>'
  ));
  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.topLevelUrl !== null) {
    children.push(
      createIconButtonWithMarkup(
        'open-provider-top-level-btn',
        getLocalizedText('openProviderTopLevelTitle', 'Open in new tab'),
        '<span class="material-symbols-outlined">open_in_new</span>'
      )
    );
  }
  const moreBtn = createIconButtonWithMarkup(
    'panel-more-btn',
    getLocalizedText('workspacePanelMore', 'Window actions'),
    '<span class="workspace-more-icon" aria-hidden="true">···</span>'
  );
  moreBtn.setAttribute('aria-haspopup', 'menu');
  moreBtn.setAttribute('aria-expanded', 'false');
  children.push(moreBtn);
  const closeBtn = createIconButtonWithMarkup(
    'panel-close-btn',
    getLocalizedText('workspaceCloseWindow', 'Close $1', ['']),
    '<span class="material-symbols-outlined">close</span>'
  );
  children.push(closeBtn);
  headerRightEl.replaceChildren(...children);
}

function syncGoogleModeControls() {
  document.querySelectorAll('.panel-google-mode-select').forEach((select) => {
    if (select.value !== currentGoogleProviderMode) {
      select.value = currentGoogleProviderMode;
    }
    fitPanelSelectWidth(select);
  });
}

function syncPanelGeminiAccountControl(panel) {
  if (!panel || !isGeminiProvider(panel.providerId)) {
    return;
  }
  const panelEl = document.getElementById(panel.id);
  const accountIndex = getPanelGeminiAccountIndex(panel);
  const badge = panelEl?.querySelector('.panel-gemini-account-badge');
  if (badge) {
    badge.hidden = accountIndex === null;
    badge.textContent = accountIndex !== null ? `u/${accountIndex}` : '';
  }
  const select = panelEl?.querySelector('.panel-gemini-account-select');
  if (!select) {
    return;
  }

  const expectedValue = toGeminiAccountSelectValue(accountIndex);
  if (
    expectedValue !== '' &&
    !Array.from(select.options).some((opt) => opt.value === expectedValue)
  ) {
    const extraOption = document.createElement('option');
    extraOption.value = expectedValue;
    extraOption.textContent = getGeminiAccountOptionLabel(accountIndex);
    select.appendChild(extraOption);
  }
  if (select.value !== expectedValue) {
    select.value = expectedValue;
  }
  fitPanelSelectWidth(select);
}

function renderPanelLoadingContent(loadingEl, provider, messageText, explicitPanelId = null) {
  const icon = createProviderIconImage(provider, 'loading-icon');
  icon.alt = '';
  const textSpan = document.createElement('span');
  textSpan.className = 'loading-text';
  textSpan.setAttribute('role', 'status');
  textSpan.textContent = messageText;
  const targetPanelId = explicitPanelId || loadingEl.dataset?.panelId || loadingEl.closest?.('.panel-item')?.id || '';
  if (targetPanelId) {
    loadingEl.dataset.panelId = targetPanelId;
  }
  loadingEl.replaceChildren(icon, textSpan);
}

function showPanelLoadingState(panelEl, provider) {
  const loadingEl = panelEl.querySelector('.panel-loading');
  if (!loadingEl || !provider) {
    return;
  }

  delete loadingEl.dataset.blockedReason;
  loadingEl.classList.remove('hidden');
  renderPanelLoadingContent(loadingEl, provider, getLocalizedText('workspaceLoadingWindow', 'Loading $1…', [provider.name]));
}

function showPanelPendingCleanupBlockedState(panelEl, provider) {
  const loadingEl = panelEl?.querySelector('.panel-loading');
  if (!loadingEl || !provider) {
    return;
  }

  loadingEl.classList.remove('hidden');
  loadingEl.dataset.blockedReason = 'pending-cookie-cleanup';
  renderPanelLoadingContent(
    loadingEl,
    provider,
    `Failed to clear previous ${provider.name} session cookies. Refresh panel to retry.`
  );
}

function showWorkspaceSlowLoadHelper(panel) {
  if (panel.state !== 'loading' || isPanelPendingCleanupBlocked(panel)) return;
  const loadingEl = document.getElementById(panel.id)?.querySelector('.panel-loading');
  if (!loadingEl || loadingEl.querySelector('.panel-slow-helper')) return;

  const helper = document.createElement('div');
  helper.className = 'panel-slow-helper';
  const hint = document.createElement('span');
  hint.className = 'panel-load-detail';
  hint.textContent = getLocalizedText('workspaceLoadingSlowHint', 'Taking longer than usual? Open original page to check sign-in');
  const actions = document.createElement('div');
  actions.className = 'panel-load-actions';
  const open = document.createElement('button');
  open.type = 'button';
  open.textContent = getLocalizedText('workspaceOpenOriginalPage', 'Open original page');
  open.addEventListener('click', () => void openProviderTopLevel(panel));
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'panel-reload-action';
  reload.textContent = getLocalizedText('workspaceReloadWindow', 'Reload window');
  reload.addEventListener('click', () => void refreshPanel(panel));
  actions.append(open, reload);
  helper.append(hint, actions);
  loadingEl.append(helper);
}

function startPanelFrameLoad(panel) {
  clearTimeout(panel.frameLoadTimer);
  clearTimeout(panel.slowLoadTimer);
  panel.slowLoadTimer = null;
  if (panel.state === 'unavailable' && !panel.freshChatReset) setWorkspacePanelStatus(panel);
  panel.state = 'loading';
  panel.bridgeReady = false;
  loadingPanelIds.add(panel.id);
  if (WORKSPACE_WEB_PROVIDERS.includes(panel.providerId)) {
    panel.slowLoadTimer = setTimeout(() => showWorkspaceSlowLoadHelper(panel), WORKSPACE_LOADING_SLOW_HINT_MS);
    panel.frameLoadTimer = setTimeout(() => showWorkspaceFrameUnavailable(panel), WORKSPACE_FRAME_READY_TIMEOUT_MS);
  } else {
    panel.frameLoadTimer = null;
  }
}

function finishPanelFrameLoad(panel, loadingEl) {
  clearTimeout(panel.frameLoadTimer);
  clearTimeout(panel.slowLoadTimer);
  panel.slowLoadTimer = null;
  panel.state = 'ready';
  delete loadingEl.dataset.blockedReason;
  loadingEl.classList.add('hidden');
  if (isTemporaryChatModeEnabled && requiresTemporaryChatActivationRetry(panel.providerId)) {
    startTemporaryChatActivationForPanel(panel);
  } else if (!isTemporaryChatModeEnabled && tempChatDeactivationPendingPanelIds.has(panel.id)) {
    startTemporaryChatDeactivationForPanel(panel);
  }
  panel.frameLoadTimer = setTimeout(() => {
    panel.frameLoadTimer = null;
    loadingPanelIds.delete(panel.id);
  }, PANEL_LOAD_FOCUS_GRACE_MS);
}

function showWorkspaceFrameUnavailable(panel) {
  if (panel.state !== 'loading' || isPanelPendingCleanupBlocked(panel)) return;
  const loadingEl = document.getElementById(panel.id)?.querySelector('.panel-loading');
  const provider = getProviderById(panel.providerId);
  if (!loadingEl || !provider) return;

  clearTimeout(panel.frameLoadTimer);
  panel.frameLoadTimer = null;
  panel.state = 'unavailable';
  loadingPanelIds.delete(panel.id);
  loadingEl.classList.remove('hidden');
  loadingEl.dataset.blockedReason = 'workspace-frame-unavailable';
  renderPanelLoadingContent(loadingEl, provider, getLocalizedText(
    'workspaceFrameConnectionFailed', 'Could not connect to $1 in the workbench', [provider.name]
  ));

  const detail = document.createElement('p');
  detail.className = 'panel-load-detail';
  detail.textContent = getLocalizedText('workspaceFrameRecovery', 'Reload this window or open the original page to check its connection and sign-in.');
  const actions = document.createElement('div');
  actions.className = 'panel-load-actions';
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'panel-reload-action';
  refresh.disabled = broadcastGate.isActive();
  refresh.textContent = getLocalizedText('workspaceReloadWindow', 'Reload window');
  refresh.addEventListener('click', () => void refreshPanel(panel));
  const open = document.createElement('button');
  open.type = 'button';
  open.textContent = getLocalizedText('workspaceOpenOriginalPage', 'Open original page');
  open.addEventListener('click', () => void openProviderTopLevel(panel));
  actions.append(refresh, open);
  loadingEl.append(detail, actions);

  if (panel.freshChatReset) {
    finishWorkspaceFreshChat(panel, false, 'frame-unavailable');
  } else {
    setWorkspacePanelStatus(panel, 'failed', 'frame-unavailable');
  }
}

function isPanelPendingCleanupBlocked(panel) {
  return Boolean(panel && (panel.pendingCookieCleanupBlocked === true || panel.state === 'blocked'));
}

function shouldKeepPanelPendingCleanupBlocked(providerId, syncResult, { wasBlocked = false } = {}) {
  if (hasPendingEmbeddedCookieCleanupForProvider(providerId, syncResult)) {
    return true;
  }
  if (!wasBlocked) {
    return false;
  }
  return !syncResult || typeof syncResult !== 'object' || syncResult.ok !== true;
}

function setPanelPendingCleanupBlocked(panel, panelEl = document.getElementById(panel?.id)) {
  if (!panel) {
    return;
  }
  panel.pendingCookieCleanupBlocked = true;
  panel.state = 'blocked';
  clearTimeout(panel.frameLoadTimer);
  panel.frameLoadTimer = null;
  loadingPanelIds.delete(panel.id);
  if (panel.freshChatReset) finishWorkspaceFreshChat(panel, false, 'frame-unavailable');
  const provider = getProviderById(panel.providerId);
  if (panelEl && provider) {
    showPanelPendingCleanupBlockedState(panelEl, provider);
  }
}

function clearPanelPendingCleanupBlocked(panel) {
  if (!panel) {
    return;
  }
  panel.pendingCookieCleanupBlocked = false;
  if (panel.state === 'blocked') {
    panel.state = 'loading';
  }
}

function reloadPanelIframe(panel, overrideUrl = null, { isRecoveryReload = false } = {}) {
  customApiHostBridge?.abortPanelStream(panel.id);
  const panelEl = document.getElementById(panel.id);
  const provider = getProviderById(panel.providerId);
  if (!panelEl || !provider) {
    return;
  }

  if (isPanelPendingCleanupBlocked(panel)) {
    setPanelPendingCleanupBlocked(panel, panelEl);
    return;
  }

  const iframe = panelEl.querySelector('iframe');
  if (!iframe) {
    return;
  }

  const nextUrl = overrideUrl || getProviderFrameUrl(panel.providerId, panel);
  if (panel.freshChatReset?.documentId) beginWorkspaceFreshChat(panel);
  showPanelLoadingState(panelEl, provider);
  startPanelFrameLoad(panel);
  panel.currentUrl = null;
  panel.lastReportedAllowedUrl = null;
  updateWorkspaceOpenLabel(panel);
  panel.iframe = iframe;
  customSwRecoveryController?.notifyNavigationStart(panel, nextUrl, { isRecoveryReload });
  panel.nativeModeAvailable = false;
  panel.nativeMode = null;
  updateWorkspaceModeControl(panel);
  iframe.src = nextUrl;
}

function getSupportedConversationUrl(providerId, rawUrl) {
  if (!isProviderAllowedUrl(providerId, rawUrl)) return null;
  const url = new URL(rawUrl);
  if (url.username || url.password || url.port) return null;
  if (providerId === 'chatgpt' &&
      (/^\/(?:(?:g\/[^/]+|work|images)\/)?c\/[a-z0-9-]+\/?$/i.test(url.pathname) ||
       /^\/images\/(?!create\/?$)[a-z0-9_-]{4,}\/?$/i.test(url.pathname) ||
       /^\/codex\/(?:(?:tasks|c|s|runs)\/)?[a-z0-9_-]{3,}\/?$/i.test(url.pathname)) &&
      url.searchParams.get('temporary-chat') !== 'true') {
    return url.href;
  }
  if (providerId === 'gemini' &&
      /^(?:\/app\/(?!$)[a-z0-9_.-]+|\/gem\/[^/]+\/[a-z0-9_.-]+)\/?$/i.test(stripGoogleAccountPathPrefix(url.pathname))) {
    return url.href;
  }
  return null;
}

async function openProviderTopLevel(panel, conversationUrl = null) {
  const provider = getProviderById(panel?.providerId);
  if (!provider) {
    return;
  }

  const url = conversationUrl || getWorkspaceConversationUrl(panel.providerId, panel.currentUrl || panel.savedConversationUrl) || getProviderOpenUrl(
    provider,
    panel.currentUrl || panel.lastReportedAllowedUrl || null,
    getPanelProviderMode(panel),
    {
      geminiAccountIndex: getPanelGeminiAccountIndex(panel)
    }
  );

  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      await chrome.tabs.create({ url });
      return;
    }

    window.open(url, '_blank', 'noopener');
  } catch (error) {
    console.error('Failed to open provider tab:', error);
    showToast(getLocalizedText('workspaceOpenError', 'Could not open the original page.'));
  }
}

async function refreshPanel(panel) {
  if (broadcastGate.isActive() || !panels.includes(panel)) return;
  const targetProviderId = panel.providerId;
  if (targetProviderId === 'chatgpt') {
    await requestChatgptFrameCookieSync();
    if (panel.providerId !== targetProviderId || !panels.includes(panel)) return;
  }
  if (requiresEmbeddedFrameCookieSync(targetProviderId)) {
    const cookieSyncResult = await requestEmbeddedFrameCookieSync();
    if (panel.providerId !== targetProviderId || !panels.includes(panel)) return;
    const wasBlocked = isPanelPendingCleanupBlocked(panel);
    if (shouldKeepPanelPendingCleanupBlocked(targetProviderId, cookieSyncResult, { wasBlocked })) {
      setPanelPendingCleanupBlocked(panel);
      return;
    }
  }
  if (broadcastGate.isActive()) return;
  panel.autoNetworkRetried = false;
  clearPanelPendingCleanupBlocked(panel);
  if (panel.freshChatReset || panel.freshChatFailure) {
    startFreshChatForPanel(panel);
  } else {
    reloadPanelIframe(panel, panel.currentUrl || panel.savedConversationUrl);
  }
}

function bindPanelHeaderActions(panelId) {
  const panel = panels.find(p => p.id === panelId);
  const panelEl = document.getElementById(panelId);
  if (!panel || !panelEl) {
    return;
  }

  const openTopLevelBtn = panelEl.querySelector('.open-provider-top-level-btn');
  if (openTopLevelBtn) {
    openTopLevelBtn.addEventListener('click', () => {
      openProviderTopLevel(panel);
    });
  }

  const newChat = panelEl.querySelector('.panel-new-chat-btn');
  newChat?.addEventListener('click', async () => {
    if (broadcastGate.isActive() || workspaceBatchPending) return;
    if (!isPanelPendingCleanupBlocked(panel)) {
      setWorkspacePanelStatus(panel, 'preparing');
    }
    await Promise.race([
      snapshotPanelOutputsToHistory([panel]),
      new Promise((resolve) => setTimeout(resolve, 1200))
    ]);
    startFreshChatForPanel(panel);
    focusUnifiedInput({ force: true });
  });
  panelEl.querySelector('.panel-chatgpt-entry-btn')?.addEventListener('click', () => {
    const nextMode = normalizeChatgptEntryMode(panel.chatgptEntryMode) === 'chat' ? 'images' : 'chat';
    void setPanelChatgptEntryMode(panel, nextMode, { reload: true });
  });
  panelEl.querySelector('.panel-expand-btn')?.addEventListener('click', () => {
    togglePanelBigScreen(panel.id);
  });
  panelEl.querySelector('.panel-header')?.addEventListener('dblclick', (event) => {
    if (event.target instanceof Element && event.target.closest('button, select, input, a')) {
      return;
    }
    togglePanelBigScreen(panel.id);
  });
  panelEl.querySelector('.panel-only-target-btn')?.addEventListener('click', () => {
    const selected = panels.filter(candidate => candidate.selected);
    if (selected.length === 1 && selected[0] === panel && panels.length > 1) {
      selectWorkspaceTarget('all');
    } else {
      selectWorkspaceTarget(panel.id);
    }
  });
  const mode = panelEl.querySelector('.workspace-native-mode');
  mode?.addEventListener('change', () => {
    if (broadcastGate.isActive() || workspaceBatchPending || panel.freshChatReset || !panel.nativeModeAvailable) {
      updateWorkspaceModeControl(panel);
      return;
    }
    requestWorkspaceMode(panel, mode.value, true);
  });
  updateWorkspaceModeControl(panel);

  const moreBtn = panelEl.querySelector('.panel-more-btn');
  if (moreBtn) {
    moreBtn.addEventListener('click', () => showPanelOverflowMenu(panelId, moreBtn));
    moreBtn.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' && !document.querySelector('.panel-overflow-menu')) {
        event.preventDefault();
        showPanelOverflowMenu(panelId, moreBtn);
      }
    });
  }
  const closeBtn = panelEl.querySelector('.panel-close-btn');
  closeBtn?.addEventListener('click', () => removePanel(panelId));
  const geminiBadge = panelEl.querySelector('.panel-gemini-account-badge');
  geminiBadge?.addEventListener('click', () => {
    showPanelOverflowMenu(panelId, moreBtn || geminiBadge);
  });

  const googleModeSelect = panelEl.querySelector('.panel-google-mode-select');
  if (googleModeSelect) {
    fitPanelSelectWidth(googleModeSelect);
    googleModeSelect.addEventListener('click', (event) => {
      event.stopPropagation();
    });
    googleModeSelect.addEventListener('mousedown', (event) => {
      event.stopPropagation();
    });
    googleModeSelect.addEventListener('change', async (event) => {
      fitPanelSelectWidth(event.target);
      await updateGoogleProviderMode(event.target.value, { persist: true, reloadPanels: true });
    });
  }
}

async function updateGoogleProviderMode(mode, { persist = false, reloadPanels = false } = {}) {
  const normalizedMode = normalizeGoogleProviderMode(mode);
  const modeChanged = currentGoogleProviderMode !== normalizedMode;
  currentGoogleProviderMode = normalizedMode;
  syncGoogleModeControls();

  if (reloadPanels && modeChanged) {
    panels
      .filter(panel => isGoogleProvider(panel.providerId))
      .forEach(panel => reloadPanelIframe(panel));
  }

  if (persist) {
    await saveSetting('googleProviderMode', normalizedMode);
  }
}

async function updatePanelGeminiAccountIndex(
  panel,
  accountIndex,
  { persist = false, reloadPanel = false } = {}
) {
  const normalizedAccount = normalizeGeminiAccountIndex(accountIndex);
  const previousPanelAccount = getPanelGeminiAccountIndex(panel);
  const panelAccountChanged = previousPanelAccount !== normalizedAccount;

  if (panel && isGeminiProvider(panel.providerId)) {
    panel.geminiAccountIndex = normalizedAccount;
    syncPanelGeminiAccountControl(panel);
  }
  if (reloadPanel && panelAccountChanged && panel) {
    forgetWorkspaceConversation(panel);
    reloadPanelIframe(panel);
  }

  if (persist && panelAccountChanged) {
    scheduleWorkspaceSave();
  }
}

function registerStorageChangeListener() {
  if (!chrome?.storage?.onChanged?.addListener) {
    return;
  }

  subscribeCustomProvidersChanged((result) => {
    if (!result?.ok) {
      return;
    }

    const staleCustomPanelIds = panels
      .filter((panel) => isCustomProviderId(panel.providerId) && !hasProviderDescriptor(panel.providerId))
      .map((panel) => panel.id);
    for (const stalePanelId of staleCustomPanelIds) {
      removePanel(stalePanelId, { saveConfig: false });
    }
    if (staleCustomPanelIds.length) void saveProviderConfiguration();

    for (const panel of panels) {
      if (!isCustomProviderId(panel.providerId)) {
        continue;
      }
      const descriptor = getProviderDescriptor(panel.providerId);
      const provider = getProviderById(panel.providerId);
      const panelEl = document.getElementById(panel.id);
      if (!descriptor || !provider || !panelEl) {
        continue;
      }
      const headerLeft = panelEl.querySelector('.panel-header-left');
      const headerIcon = headerLeft?.querySelector('img');
      const headerName = headerLeft?.querySelector('.panel-title');
      if (headerIcon) {
        headerIcon.setAttribute('alt', provider.name);
      }
      if (headerLeft && headerName) {
        headerName.textContent = getPanelLabel(panel);
        syncPanelCustomOriginBadge(panelEl, headerLeft, headerName, panel.providerId);
      }
      if (isPanelPendingCleanupBlocked(panel)) {
        setPanelPendingCleanupBlocked(panel, panelEl);
      } else if (descriptor.customKind !== 'api' && panel.iframe) {
        const nextFrameUrl = getProviderFrameUrl(panel.providerId);
        if (panel.iframe.getAttribute('src') !== nextFrameUrl) {
          reloadPanelIframe(panel, nextFrameUrl);
        }
      }
    }

    customApiHostBridge?.syncPanelsMetadata();
    updatePanelSelectors();
    refreshThemeAwareProviderIcons();
    void refreshAvailableCustomApiProviders();

    if (document.querySelector('.add-panel-menu')) {
      dismissExistingDropdownMenus('.add-panel-menu');
      showAddPanelMenu().catch((error) => {
        console.error('Error refreshing add-panel menu:', error);
      });
    }
    if (document.querySelector('.provider-switcher-menu')) {
      dismissExistingDropdownMenus('.provider-switcher-menu');
    }
  });

  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync' && areaName !== 'local') {
      return;
    }

    if (changes.googleProviderMode?.newValue) {
      const nextMode = normalizeGoogleProviderMode(changes.googleProviderMode.newValue);
      if (nextMode === currentGoogleProviderMode) {
        syncGoogleModeControls();
      } else {
        updateGoogleProviderMode(nextMode, { reloadPanels: true }).catch((error) => {
          console.error('Error syncing Google provider mode:', error);
        });
      }
    }

    if ('geminiAccountIndex' in changes) {
      currentGeminiAccountIndex = normalizeGeminiAccountIndex(
        changes.geminiAccountIndex?.newValue
      );
    }
  });
}

function cancelUnifiedInputFocusRestore() {
  focusRestoreGeneration += 1;
  newChatFocusRestoreTimerIds.forEach(timerId => clearTimeout(timerId));
  newChatFocusRestoreTimerIds = [];
  isRestoringFocusAfterNewChat = false;
}

function cancelUnifiedInputFocusRestoreAfterSend() {
  focusRestoreGeneration += 1;
  sendFocusRestoreTimerIds.forEach(timerId => clearTimeout(timerId));
  sendFocusRestoreTimerIds = [];
  sendFocusBusyDetectionTimeoutIds.forEach(timerId => clearTimeout(timerId));
  sendFocusBusyDetectionTimeoutIds.clear();
  sendFocusHardTimeoutIds.forEach(timerId => clearTimeout(timerId));
  sendFocusHardTimeoutIds.clear();
  sendFocusActivePanelIds.clear();
  sendFocusFillingPanelIds.clear();
  activeSendFocusRequestId = null;
  isRestoringFocusAfterSend = false;
}

function setTemporaryChatButtonDisabled(disabled) {
  const temporaryChatBtn = document.getElementById('temporary-chat-btn');
  if (temporaryChatBtn) {
    temporaryChatBtn.disabled = disabled;
  }
}

function updateTemporaryChatButtonState() {
  const temporaryChatBtn = document.getElementById('temporary-chat-btn');
  if (!temporaryChatBtn) {
    return;
  }

  temporaryChatBtn.classList.toggle('active', isTemporaryChatModeEnabled);
  temporaryChatBtn.setAttribute('aria-pressed', isTemporaryChatModeEnabled ? 'true' : 'false');
}

function setTemporaryChatModeEnabled(enabled) {
  isTemporaryChatModeEnabled = Boolean(enabled);
  updateTemporaryChatButtonState();
}

function clearTemporaryChatButtonRestoreTimer() {
  if (typeof tempChatButtonRestoreTimerId === 'number') {
    clearTimeout(tempChatButtonRestoreTimerId);
  }
  tempChatButtonRestoreTimerId = null;
}

function scheduleTemporaryChatButtonRestore(delay = 1000) {
  clearTemporaryChatButtonRestoreTimer();
  tempChatButtonRestoreTimerId = setTimeout(() => {
    tempChatButtonRestoreTimerId = null;
    setTemporaryChatButtonDisabled(false);
  }, delay);
}

function clearTemporaryChatRetriesForPanel(panelId) {
  const timerIds = tempChatRetryTimerIds.get(panelId) || [];
  timerIds.forEach(timerId => clearTimeout(timerId));
  tempChatRetryTimerIds.delete(panelId);
}

function cancelTemporaryChatActivation({ restoreButton = true } = {}) {
  tempChatRetryTimerIds.forEach((timerIds) => {
    timerIds.forEach(timerId => clearTimeout(timerId));
  });
  tempChatRetryTimerIds.clear();
  tempChatPendingPanelIds.clear();
  clearTemporaryChatButtonRestoreTimer();

  if (typeof tempChatCleanupTimerId === 'number') {
    clearTimeout(tempChatCleanupTimerId);
  }
  tempChatCleanupTimerId = null;

  if (restoreButton) {
    setTemporaryChatButtonDisabled(false);
  }
}

function clearTemporaryChatDeactivationRetriesForPanel(panelId) {
  const timerIds = tempChatDeactivationRetryTimerIds.get(panelId) || [];
  timerIds.forEach(timerId => clearTimeout(timerId));
  tempChatDeactivationRetryTimerIds.delete(panelId);
}

function cancelTemporaryChatDeactivation() {
  tempChatDeactivationRetryTimerIds.forEach((timerIds) => {
    timerIds.forEach(timerId => clearTimeout(timerId));
  });
  tempChatDeactivationRetryTimerIds.clear();
  tempChatDeactivationPendingPanelIds.clear();

  if (typeof tempChatDeactivationCleanupTimerId === 'number') {
    clearTimeout(tempChatDeactivationCleanupTimerId);
  }
  tempChatDeactivationCleanupTimerId = null;
}

function startTemporaryChatDeactivationCycle() {
  cancelTemporaryChatDeactivation();
  tempChatDeactivationCleanupTimerId = setTimeout(() => {
    cancelTemporaryChatDeactivation();
  }, TEMP_CHAT_OPERATION_TIMEOUT_MS);
}

function startTemporaryChatDeactivationForPanel(panel) {
  if (
    !panel ||
    !isCustomWebProvider(panel.providerId) ||
    !tempChatDeactivationPendingPanelIds.has(panel.id) ||
    !panel.iframe ||
    !panel.iframe.contentWindow
  ) {
    return;
  }

  clearTemporaryChatDeactivationRetriesForPanel(panel.id);
  CUSTOM_TEMP_CHAT_RETRY_DELAYS.forEach(delay =>
    scheduleTemporaryChatDeactivationRetry(panel, delay)
  );
}

function startTemporaryChatActivationForPanel(panel) {
  if (!panel || !requiresTemporaryChatActivationRetry(panel.providerId) || !panel.iframe || !panel.iframe.contentWindow) {
    return;
  }

  clearTemporaryChatRetriesForPanel(panel.id);
  tempChatPendingPanelIds.add(panel.id);
  const retryDelays = isCustomWebProvider(panel.providerId)
    ? CUSTOM_TEMP_CHAT_RETRY_DELAYS
    : TEMP_CHAT_RETRY_DELAYS;
  retryDelays.forEach(delay => scheduleTemporaryChatRetry(panel, delay));
}

function startTemporaryChatActivationCycle() {
  cancelTemporaryChatActivation({ restoreButton: false });
  setTemporaryChatButtonDisabled(true);
  scheduleTemporaryChatButtonRestore();
  tempChatCleanupTimerId = setTimeout(() => {
    cancelTemporaryChatActivation();
  }, TEMP_CHAT_OPERATION_TIMEOUT_MS);
}

function startFreshChatForPanel(panel, options = {}) {
  const preferInPageNewChat = options.preferInPageNewChat === true;

  if (!panel || isPanelPendingCleanupBlocked(panel)) return;
  forgetWorkspaceConversation(panel);
  if (WORKSPACE_WEB_PROVIDERS.includes(panel.providerId) &&
      (!isTemporaryChatModeEnabled || isUrlDrivenTemporaryChatProvider(panel.providerId))) {
    beginWorkspaceFreshChat(panel);
    panel.modeToApply = isTemporaryChatModeEnabled ? null : panel.nativeModePreference;
    reloadPanelIframe(panel);
    return;
  }

  if (!supportsInPageNewChat(panel.providerId)) {
    reloadPanelIframe(panel, getProviderFrameUrl(panel.providerId, panel));
    return;
  }

  if (!isTemporaryChatModeEnabled) {
    postNewChatToPanel(panel);
    return;
  }

  if (requiresTemporaryChatActivationRetry(panel.providerId) && !isUrlDrivenTemporaryChatProvider(panel.providerId)) {
    postNewChatToPanel(panel);
    startTemporaryChatActivationForPanel(panel);
    return;
  }

  if (panel.providerId === 'grok' && preferInPageNewChat) {
    postNewChatToPanel(panel);
    startTemporaryChatActivationForPanel(panel);
    return;
  }

  if (isUrlDrivenTemporaryChatProvider(panel.providerId)) {
    reloadPanelIframe(panel, getTemporaryChatUrl(panel.providerId));
    return;
  }

  postNewChatToPanel(panel);
}

function isUnifiedInputOrNewChatControl(target) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(target.closest('#unified-input, #new-chat-btn, #temporary-chat-btn'));
}

function isUnifiedInputOrSendControl(target) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(target.closest('#unified-input, #send-all-btn'));
}

function restoreUnifiedInputFocusAfterNewChat() {
  cancelUnifiedInputFocusRestore();
  isRestoringFocusAfterNewChat = true;

  const restoreDelays = [0, 80, 200, 400, 800, 1000, 1200, 1500];
  restoreDelays.forEach((delay, index) => {
    const timerId = setTimeout(() => {
      if (!isRestoringFocusAfterNewChat) {
        return;
      }

      if (index === restoreDelays.length - 1) {
        cancelUnifiedInputFocusRestore();
      }

      focusUnifiedInput({ force: true });
    }, delay);

    newChatFocusRestoreTimerIds.push(timerId);
  });
}

function createSendFocusRequestId() {
  sendFocusRequestCounter += 1;
  return `send-focus-${Date.now()}-${sendFocusRequestCounter}`;
}

function clearSendFocusProviderTimeout(timeoutMap, panelId) {
  const timerId = timeoutMap.get(panelId);
  if (typeof timerId === 'number') {
    clearTimeout(timerId);
  }
  timeoutMap.delete(panelId);
}

function maybeStopSendFocusRestore() {
  if (sendFocusRestoreTimerIds.length > 0) {
    return;
  }

  if (sendFocusActivePanelIds.size > 0 || sendFocusFillingPanelIds.size > 0) {
    return;
  }

  cancelUnifiedInputFocusRestoreAfterSend();
}

function getSendFocusTrackedPanelsWithFrames() {
  return panels.filter(panel => (
    isSendFocusTrackedProvider(panel.providerId) &&
    panel.iframe &&
    panel.iframe.contentWindow
  ));
}

function scheduleChatgptBusyDetectionTimeout(panel, requestId) {
  clearSendFocusProviderTimeout(sendFocusBusyDetectionTimeoutIds, panel.id);

  const timerId = setTimeout(() => {
    if (activeSendFocusRequestId !== requestId) {
      return;
    }

    sendFocusBusyDetectionTimeoutIds.delete(panel.id);
  }, SEND_FOCUS_NO_BUSY_TIMEOUT_MS);

  sendFocusBusyDetectionTimeoutIds.set(panel.id, timerId);
}

function scheduleChatgptHardTimeout(panelId, requestId) {
  clearSendFocusProviderTimeout(sendFocusHardTimeoutIds, panelId);

  const timerId = setTimeout(() => {
    if (activeSendFocusRequestId !== requestId) {
      return;
    }

    console.warn('[Multi-Panel] Releasing send focus protection after ChatGPT hard timeout:', panelId);
    sendFocusActivePanelIds.delete(panelId);
    sendFocusHardTimeoutIds.delete(panelId);
    maybeStopSendFocusRestore();
  }, SEND_FOCUS_HARD_TIMEOUT_MS);

  sendFocusHardTimeoutIds.set(panelId, timerId);
}

function handleSendFocusProviderBusy(panel, requestId) {
  if (activeSendFocusRequestId !== requestId) {
    return;
  }

  clearSendFocusProviderTimeout(sendFocusBusyDetectionTimeoutIds, panel.id);
  sendFocusActivePanelIds.add(panel.id);
  isRestoringFocusAfterSend = true;
  scheduleChatgptHardTimeout(panel.id, requestId);
  focusUnifiedInput({ force: true });
}

function handleSendFocusProviderIdle(panel, requestId) {
  if (activeSendFocusRequestId !== requestId) {
    return;
  }

  clearSendFocusProviderTimeout(sendFocusBusyDetectionTimeoutIds, panel.id);
  clearSendFocusProviderTimeout(sendFocusHardTimeoutIds, panel.id);
  sendFocusActivePanelIds.delete(panel.id);
  maybeStopSendFocusRestore();
}

function restoreUnifiedInputFocusAfterSend(trackedPanels = [], requestId = createSendFocusRequestId()) {
  cancelUnifiedInputFocusRestoreAfterSend();
  isRestoringFocusAfterSend = true;
  activeSendFocusRequestId = requestId;

  trackedPanels.forEach(panel => scheduleChatgptBusyDetectionTimeout(panel, activeSendFocusRequestId));

  SEND_FOCUS_RESTORE_DELAYS.forEach((delay, index) => {
    const timerId = setTimeout(() => {
      if (!isRestoringFocusAfterSend || activeSendFocusRequestId !== requestId) {
        return;
      }

      if (index === SEND_FOCUS_RESTORE_DELAYS.length - 1) {
        sendFocusRestoreTimerIds = [];
        maybeStopSendFocusRestore();
      }

      // After the stop above, so a finished restore still gets this frame.
      focusUnifiedInput({ force: true });
    }, delay);

    sendFocusRestoreTimerIds.push(timerId);
  });

  return requestId;
}

function handleProviderStatusMessage(event) {
  const data = event?.data;
  if (!data || typeof data !== 'object') {
    return;
  }

  const isTempChatMessage =
    data.type === PRISMCANVAS_TEMP_CHAT_ENABLED || data.type === PRISMCANVAS_TEMP_CHAT_DISABLED;
  const isLocationMessage = data.type === PRISMCANVAS_PROVIDER_LOCATION;
  const isPageWidthMessage = data.type === PRISMCANVAS_PAGE_WIDTH;
  const unsolicited = data.type === 'PRISMCANVAS_IMAGE_STUDIO_READY' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_OPEN' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_ZOOM' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_EXPAND' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_REGENERATE' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_FORCE_IMAGES_RETRY' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_CONTINUE' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_USE_AS_REF' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_AUTO_SNAPSHOT' ||
    data.type === 'PRISMCANVAS_IMAGE_STUDIO_COLLECT_RESULT' ||
    data.type === 'PRISMCANVAS_INPAGE_MODEL_RESULT' ||
    data.type === WORKSPACE_MODE_STATE;
  if (data.context !== MULTI_PANEL_PROVIDER_STATUS_CONTEXT
    || (!data.requestId && !isTempChatMessage && !isLocationMessage && !isPageWidthMessage && !unsolicited)) {
    return;
  }

  const panel = findMessageSourcePanel(panels, event);
  if (!panel || data.provider !== panel.providerId) {
    return;
  }

  switch (data.type) {
    case 'PRISMCANVAS_IMAGE_STUDIO_READY': {
      if (!WORKSPACE_WEB_PROVIDERS.includes(panel.providerId) || isPanelPendingCleanupBlocked(panel) ||
          typeof data.documentId !== 'string' || !data.documentId || data.documentId === panel.bridgeDocumentId ||
          !isProviderAllowedUrl(panel.providerId, data.url)) return;
      if (panel.state === 'unavailable') {
        if (panel.freshChatFailure === 'frame-unavailable') beginWorkspaceFreshChat(panel);
        else setWorkspacePanelStatus(panel);
      }
      if (panel.freshChatFailure) {
        panel.freshChatFailure = null;
        if (!panel.freshChatReset) setWorkspacePanelStatus(panel);
      }
      panel.bridgeReady = true;
      panel.autoNetworkRetried = false;
      panel.bridgeDocumentId = data.documentId;
      finishPanelFrameLoad(panel, panel.iframe.parentElement.querySelector('.panel-loading'));
      enableWorkspacePreview(panel);
      if (panel.providerId === 'chatgpt' && panel.pendingImagesSidebarActivate) {
        panel.pendingImagesSidebarActivate = false;
        try {
          const parsedUrl = new URL(data.url);
          if ((parsedUrl.pathname || '/') === '/') {
            postToPanelFrame(panel, { type: 'PRISMCANVAS_CHATGPT_ACTIVATE_IMAGES', context: 'multi-panel' });
          }
        } catch {
          // Ignore URL parse error
        }
      }
      dispatchWorkspaceFreshReset(panel, data);
      verifyWorkspaceReceipt(panel, data.url);
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_ZOOM': {
      void handleZoomGeneratedImage(panel, data.payload);
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_EXPAND': {
      enterPanelBigScreen(panel.id);
      if (panel.providerId === 'chatgpt') {
        // Tuck away the workbench composer so ChatGPT's native image canvas & editing toolbar get 100% full-screen height!
        setFocusComposerCollapsed(true);
      }
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_REGENERATE': {
      void handleRegenerateGeneratedImage(panel, data.payload);
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_FORCE_IMAGES_RETRY': {
      void handleForceImagesModeRetry(panel, data.payload);
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_CONTINUE': {
      selectWorkspaceTarget(panel.id);
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_USE_AS_REF': {
      void handleUseGeneratedImageAsReference(panel, data.payload);
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_AUTO_SNAPSHOT': {
      void (async () => {
        const snapConvUrl = !isTemporaryChatModeEnabled
          ? getWorkspaceConversationUrl(panel.providerId, data.url)
          : null;
        if (snapConvUrl && !panel.freshChatReset && !panel.freshChatFailure) {
          panel.currentUrl = snapConvUrl;
          if (panel.savedConversationUrl !== snapConvUrl) {
            panel.savedConversationUrl = snapConvUrl;
            scheduleWorkspaceSave();
          }
          updateWorkspaceOpenLabel(panel);
        }
        const resolved = data.payload ? await resolveGeneratedImageDataUrl(data.payload) : null;
        const effectiveConvUrl = snapConvUrl || panel.currentUrl || panel.savedConversationUrl ||
          (!isTemporaryChatModeEnabled ? getWorkspaceConversationUrl(panel.providerId, resolved?.conversationUrl) : null) || '';
        if (effectiveConvUrl || resolved?.dataUrl) {
          await workspaceBatchHistory?.updateBatchPanelSession(panel.lastHistoryBatchId, panel.id, {
            conversationUrl: effectiveConvUrl,
            outputDataUrl: resolved?.dataUrl || ''
          });
        }
      })();
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_COLLECT_RESULT': {
      if (!isTemporaryChatModeEnabled && data.url && !panel.freshChatReset && !panel.freshChatFailure) {
        const liveConvUrl = getWorkspaceConversationUrl(panel.providerId, data.url);
        if (liveConvUrl) {
          panel.currentUrl = liveConvUrl;
          if (panel.savedConversationUrl !== liveConvUrl) {
            panel.savedConversationUrl = liveConvUrl;
            scheduleWorkspaceSave();
          }
          void workspaceBatchHistory?.updateBatchPanelSession(panel.lastHistoryBatchId, panel.id, {
            conversationUrl: liveConvUrl
          });
        }
      }
      const waiter = data.requestId ? pendingImageCollectWaiters.get(data.requestId) : null;
      if (waiter) {
        clearTimeout(waiter.timer);
        pendingImageCollectWaiters.delete(data.requestId);
        waiter.resolve(Array.isArray(data.images) ? data.images : []);
      }
      break;
    }
    case 'PRISMCANVAS_INPAGE_MODEL_RESULT': {
      const waiter = data.requestId ? pendingInPageModelWaiters.get(data.requestId) : null;
      if (waiter) {
        clearTimeout(waiter.timer);
        pendingInPageModelWaiters.delete(data.requestId);
        waiter.resolve({
          ok: Boolean(data.ok),
          matchedLabel: typeof data.matchedLabel === 'string' ? data.matchedLabel : '',
          reason: typeof data.reason === 'string' ? data.reason : ''
        });
      }
      break;
    }
    case 'PRISMCANVAS_IMAGE_STUDIO_OPEN': {
      if (!navigator.userActivation?.isActive || isTemporaryChatModeEnabled) return;
      const url = getSupportedConversationUrl(panel.providerId, data.url);
      if (!url) {
        showToast('此对话还没有可继续的链接，请等待或退出临时对话。');
        return;
      }
      void openProviderTopLevel(panel, url);
      break;
    }
    case PRISMCANVAS_PROVIDER_LOCATION:
      if (!isProviderAllowedUrl(panel.providerId, data.url)) {
        return;
      }
      if ((panel.freshChatReset || panel.freshChatFailure) && getSupportedConversationUrl(panel.providerId, data.url)) return;
      panel.lastReportedAllowedUrl = data.url;
      const previousUrl = panel.currentUrl;
      panel.currentUrl = isTemporaryChatModeEnabled ? null : getWorkspaceConversationUrl(panel.providerId, data.url);
      if ((panel.currentUrl || previousUrl) && panel.savedConversationUrl !== panel.currentUrl) {
        panel.savedConversationUrl = panel.currentUrl;
        scheduleWorkspaceSave();
      }
      if (panel.currentUrl) {
        void workspaceBatchHistory?.updateBatchPanelSession(panel.lastHistoryBatchId, panel.id, {
          conversationUrl: panel.currentUrl
        });
      }
      updateWorkspaceOpenLabel(panel);
      if (isGeminiProvider(panel.providerId)) {
        const reportedAccountIndex = extractGoogleAccountIndexFromUrl(data.url);
        if (
          reportedAccountIndex !== null &&
          reportedAccountIndex !== getPanelGeminiAccountIndex(panel)
        ) {
          void updatePanelGeminiAccountIndex(panel, reportedAccountIndex, {
            persist: true,
            reloadPanel: false
          });
        }
      }
      break;
    case WORKSPACE_MODE_STATE:
      if (panel.bridgeReady && WORKSPACE_WEB_PROVIDERS.includes(panel.providerId)) receiveWorkspaceMode(panel, data);
      break;
    case WORKSPACE_FRESH_STATE:
      if (panel.freshChatReset?.requestId === data.requestId && panel.freshChatReset.documentId === data.documentId &&
          panel.bridgeDocumentId === data.documentId) {
        const blocking = data.outcome === 'login-required';
        const ready = !blocking;
        finishWorkspaceFreshChat(panel, ready, blocking ? data.outcome : '');
      }
      break;
    case WORKSPACE_PROGRESS:
      receiveWorkspaceProgress(panel, data);
      break;
    case PRISMCANVAS_PAGE_WIDTH:
      if (!Number.isFinite(data.neededWidth) || data.neededWidth < 0) {
        return;
      }
      panel.pageNeededWidth = data.neededWidth;
      updatePanelFit(panel);
      break;
    case PRISMCANVAS_PROVIDER_BUSY:
      if (!isSendFocusTrackedProvider(panel.providerId)) {
        return;
      }
      handleSendFocusProviderBusy(panel, data.requestId);
      break;
    case PRISMCANVAS_PROVIDER_IDLE:
      if (!isSendFocusTrackedProvider(panel.providerId)) {
        return;
      }
      handleSendFocusProviderIdle(panel, data.requestId);
      break;
    case PRISMCANVAS_PROVIDER_USER_INTERACTION: {
      workspaceNativeFocusUntil = Date.now() + 5000;
      loadingPanelIds.delete(panel.id);
      cancelUnifiedInputFocusRestore();
      cancelUnifiedInputFocusRestoreAfterSend();
      // If an earlier focus-restore timer pulled focus onto unified-input just as
      // the user clicked inside the provider frame, return focus to the panel they chose.
      if (document.activeElement === document.getElementById('unified-input')) {
        panel.iframe.focus();
        postToPanelFrame(panel, {
          type: 'PRISMCANVAS_RESTORE_USER_FOCUS',
          context: 'multi-panel'
        });
      }
      break;
    }
    case PRISMCANVAS_TEMP_CHAT_ENABLED:
      if (!tempChatPendingPanelIds.has(panel.id)) {
        return;
      }
      clearTemporaryChatRetriesForPanel(panel.id);
      tempChatPendingPanelIds.delete(panel.id);
      break;
    case PRISMCANVAS_TEMP_CHAT_DISABLED:
      if (!tempChatDeactivationPendingPanelIds.has(panel.id)) {
        return;
      }
      clearTemporaryChatDeactivationRetriesForPanel(panel.id);
      tempChatDeactivationPendingPanelIds.delete(panel.id);
      break;
    default:
      break;
  }
}

async function getPendingMultiPanelAction() {
  try {
    const result = await chrome.storage.session.get(PENDING_MULTI_PANEL_ACTION_KEY);
    if (result && result[PENDING_MULTI_PANEL_ACTION_KEY]) {
      return result[PENDING_MULTI_PANEL_ACTION_KEY];
    }
  } catch (error) {
    // Ignore session storage errors
  }

  try {
    const result = await chrome.storage.local.get(PENDING_MULTI_PANEL_ACTION_KEY);
    return result ? result[PENDING_MULTI_PANEL_ACTION_KEY] : null;
  } catch (error) {
    return null;
  }
}

async function clearPendingMultiPanelAction() {
  try {
    await chrome.storage.session.remove(PENDING_MULTI_PANEL_ACTION_KEY);
  } catch (error) {
    // Ignore session storage errors
  }

  try {
    await chrome.storage.local.remove(PENDING_MULTI_PANEL_ACTION_KEY);
  } catch (error) {
    // Ignore local storage errors
  }
}

async function handlePendingMultiPanelAction() {
  const pendingAction = await getPendingMultiPanelAction();
  if (!pendingAction || !pendingAction.action) {
    return;
  }

  const handled = await handleMultiPanelAction(pendingAction.action, pendingAction.payload || {});
  if (handled) {
    await clearPendingMultiPanelAction();
  }
}

async function handleMultiPanelAction(action, payload = {}) {
  if (action === 'openPromptLibrary') {
    if (payload.selectedText) {
      applyPromptToInput(payload.selectedText);
    }
    openPromptModal();
    return true;
  }

  if (action === 'sendToPanel') {
    if (payload.selectedText) {
      applyPromptToInput(payload.selectedText);
    }
    return true;
  }

  if (action === 'switchProvider') {
    if (payload.providerId && panels.length > 0) {
      await switchPanelProvider(panels[0].id, payload.providerId);
    }
    if (payload.selectedText) {
      applyPromptToInput(payload.selectedText);
    }
    return true;
  }

  return false;
}

function registerRuntimeMessageListener() {
  if (!chrome?.runtime?.onMessage) return;

  chrome.runtime.onMessage.addListener((message) => {
    if (!message?.action || !isInitialized) {
      return;
    }

    if (message.action === SHARE_SNAPSHOT_ACTION) {
      handleShareSnapshotRequest(message.payload || {});
      return;
    }

    handleMultiPanelAction(message.action, message.payload || {}).then((handled) => {
      if (handled) {
        clearPendingMultiPanelAction();
      }
    });
  });
}

async function loadSettings() {
  try {
    const settings = typeof chrome !== 'undefined' && chrome.storage?.sync
      ? await chrome.storage.sync.get({
        googleProviderMode: DEFAULT_GOOGLE_PROVIDER_MODE,
        geminiAccountIndex: DEFAULT_GEMINI_ACCOUNT_INDEX
      })
      : {
        googleProviderMode: DEFAULT_GOOGLE_PROVIDER_MODE,
        geminiAccountIndex: DEFAULT_GEMINI_ACCOUNT_INDEX
      };

    currentLayout = '1x2';
    currentGoogleProviderMode = normalizeGoogleProviderMode(settings.googleProviderMode);
    currentGeminiAccountIndex = normalizeGeminiAccountIndex(settings.geminiAccountIndex);

    // Apply layout
    const panelGrid = document.getElementById('panel-grid');
    panelGrid.className = `layout-${currentLayout}`;
  } catch (error) {
    console.error('Error loading settings:', error);
  }
}

// ===== Open Mode Management =====
function registerTabAttachmentListener() {
  if (tabAttachmentListenerRegistered || !chrome?.tabs?.onAttached?.addListener) {
    return;
  }

  tabAttachmentListenerRegistered = true;
  chrome.tabs.onAttached.addListener((attachedTabId, attachInfo) => {
    if (currentTabId == null || attachedTabId !== currentTabId) {
      return;
    }

    if (isTogglingOpenMode) {
      pendingTabAttachmentWindowId = attachInfo?.newWindowId ?? Symbol('attached');
      return;
    }

    detectWindowType();
  });
}

async function detectWindowType() {
  if (typeof chrome === 'undefined' || !chrome.windows?.getCurrent) {
    updateToggleButton();
    return;
  }
  try {
    const [currentWindow, currentTab] = await Promise.all([
      chrome.windows.getCurrent(),
      typeof chrome?.tabs?.getCurrent === 'function'
        ? chrome.tabs.getCurrent().catch(() => null)
        : Promise.resolve(null)
    ]);

    isPopupWindow = currentWindow?.type === 'popup';
    if (currentTab?.id != null) {
      currentTabId = currentTab.id;
    }
    if (!isPopupWindow && currentWindow?.id != null) {
      lastNormalWindowId = currentWindow.id;
    }

    updateToggleButton();
  } catch (error) {
    console.error('Error detecting window type:', error);
  }
}

function updateToggleButton() {
  const btn = document.getElementById('toggle-open-mode-btn');
  if (!btn) return;

  const icon = btn.querySelector('.material-symbols-outlined');
  const text = btn.querySelector('.btn-text');

  if (isPopupWindow) {
    icon.textContent = 'tab';
    text.textContent = t('switchToTabMode') || 'Tab Mode';
    btn.title = t('switchToTabModeTitle') || 'Switch to Tab Mode';
  } else {
    icon.textContent = 'open_in_new';
    text.textContent = t('switchToPopupMode') || 'Popup Mode';
    btn.title = t('switchToPopupModeTitle') || 'Switch to Popup Mode';
  }
}

function collectCurrentState() {
  const handoff = prepareAttachmentsForOpenModeHandoff(uploadedAttachments);
  const state = {
    inputText: document.getElementById('unified-input')?.value || '',
    uploadedImages: handoff.preservedImages,
    ...(handoff.preservedAttachments.length > 0
      ? { uploadedAttachments: handoff.preservedAttachments }
      : {}),
    ...(handoff.omittedCount > 0
      ? { omittedAttachmentsCount: handoff.omittedCount }
      : {}),
    currentLayout: currentLayout,
    panels: panels.map(serializeWorkspacePanel),
    googleProviderMode: currentGoogleProviderMode,
    geminiAccountIndex: currentGeminiAccountIndex,
    timestamp: Date.now()
  };
  return state;
}

async function clearPreservedStateKey(storageKey) {
  const removals = [];
  if (typeof chrome?.storage?.session?.remove === 'function') {
    removals.push(chrome.storage.session.remove(storageKey));
  }
  if (typeof chrome?.storage?.local?.remove === 'function') {
    removals.push(chrome.storage.local.remove(storageKey));
  }
  await Promise.allSettled(removals);
}

async function fallbackRecreateForOpenMode(targetIsPopup) {
  const state = collectCurrentState();
  const handoffToken = generateHandoffToken();
  const storageKey = createHandoffStorageKey(handoffToken);

  try {
    await chrome.storage.session.set({
      [storageKey]: state
    });
  } catch (error) {
    console.error('Error saving state:', error);
    const lightweightState = {
      ...state,
      uploadedImages: [],
      uploadedAttachments: [],
      omittedAttachmentsCount: Math.max(
        state.omittedAttachmentsCount || 0,
        uploadedAttachments.length
      )
    };
    try {
      await chrome.storage.session.set({
        [storageKey]: lightweightState
      });
    } catch {
      await chrome.storage.local.set({
        [storageKey]: lightweightState
      });
    }
  }

  const targetUrl = new URL(chrome.runtime.getURL('multi-panel/multi-panel.html'));
  targetUrl.searchParams.set(HANDOFF_QUERY_PARAM, handoffToken);
  const multiPanelUrl = targetUrl.toString();
  const newMode = targetIsPopup ? 'popup' : 'tab';

  try {
    if (!targetIsPopup) {
      await chrome.tabs.create({ url: multiPanelUrl, active: true });
    } else {
      await chrome.windows.create({
        url: multiPanelUrl,
        type: 'popup',
        width: DEFAULT_POPUP_WIDTH,
        height: DEFAULT_POPUP_HEIGHT
      });
    }
  } catch (createError) {
    await clearPreservedStateKey(storageKey);
    throw createError;
  }

  try {
    await chrome.storage.sync.set({ openMode: newMode });
  } catch (storageError) {
    console.error('Error saving open mode setting:', storageError);
  }

  if (!targetIsPopup) {
    window.close();
  } else {
    const currentTab = typeof chrome?.tabs?.getCurrent === 'function'
      ? await chrome.tabs.getCurrent().catch(() => null)
      : null;
    if (currentTab?.id != null && typeof chrome?.tabs?.remove === 'function') {
      await chrome.tabs.remove(currentTab.id);
    } else {
      window.close();
    }
  }
}

export async function toggleOpenMode() {
  if (broadcastGate.isActive() || pendingAttachments > 0) return;
  if (isTogglingOpenMode) {
    return;
  }

  isTogglingOpenMode = true;
  pendingTabAttachmentWindowId = null;
  let expectedWindowId = null;
  try {
    try {
      const result = await switchTabOpenMode(chrome, {
        preferredNormalWindowId: lastNormalWindowId
      });

      expectedWindowId = result.windowId;
      isPopupWindow = result.isPopupWindow;
      currentTabId = result.tabId;
      if (result.previousNormalWindowId != null) {
        lastNormalWindowId = result.previousNormalWindowId;
      }

      updateToggleButton();

      try {
        await chrome.storage.sync.set({ openMode: result.mode });
      } catch (storageError) {
        console.error('Error saving open mode setting:', storageError);
      }

      return;
    } catch (reparentError) {
      if (reparentError instanceof OpenModeSwitchUnsupportedError) {
        console.warn('In-place mode switch unsupported, falling back to recreate:', reparentError);
        try {
          await fallbackRecreateForOpenMode(!isPopupWindow);
        } catch (fallbackError) {
          console.error('Fallback mode switch failed:', fallbackError);
          showToast(t('msgOpenModeSwitchFailed') || 'Unable to switch window mode right now. Please try again.');
        }
        return;
      }

      // Keep the live page and active chats intact when Chrome rejects a tab
      // or window edit transiently (for example while the user drags a tab).
      console.warn('In-place mode switch failed; preserving current session:', reparentError);
      showToast(t('msgOpenModeSwitchFailed') || 'Unable to switch window mode right now. Please try again.');
    }
  } finally {
    const observedWindowId = pendingTabAttachmentWindowId;
    pendingTabAttachmentWindowId = null;
    isTogglingOpenMode = false;

    if (
      observedWindowId != null &&
      (expectedWindowId == null || observedWindowId !== expectedWindowId)
    ) {
      await detectWindowType();
    }
  }
}

async function restoreStateIfNeeded() {
  try {
    const currentHref = typeof window !== 'undefined' ? window.location?.href : null;
    const handoffToken = getHandoffTokenFromUrl(currentHref);
    const storageKey = handoffToken
      ? createHandoffStorageKey(handoffToken)
      : PRESERVED_STATE_KEY;

    // Try session storage first, then local storage
    let result = typeof chrome?.storage?.session?.get === 'function'
      ? await chrome.storage.session.get(storageKey).catch(() => ({}))
      : {};
    if (!result?.[storageKey] && typeof chrome?.storage?.local?.get === 'function') {
      result = await chrome.storage.local.get(storageKey);
    }

    if (handoffToken) {
      const cleanedUrl = stripHandoffTokenFromUrl(currentHref);
      if (cleanedUrl && typeof window?.history?.replaceState === 'function') {
        try {
          window.history.replaceState(null, '', cleanedUrl);
        } catch {
          // Ignore History API restrictions in synthetic test environments.
        }
      }
    }

    const state = result?.[storageKey];
    if (state) {
      // Restore unified input text
      const input = document.getElementById('unified-input');
      if (input && state.inputText) {
        input.value = state.inputText;
        // Trigger resize to adjust textarea height
        resizeTextarea();
      }

      // Restore uploaded attachments (with legacy uploadedImages fallback)
      const restoredItems = Array.isArray(state.uploadedAttachments) && state.uploadedAttachments.length > 0
        ? state.uploadedAttachments
        : (Array.isArray(state.uploadedImages) ? state.uploadedImages : []);
      if (restoredItems.length > 0) {
        const encoder = new TextEncoder();
        uploadedAttachments = restoredItems.map(item => {
          if (item.kind === 'document' && typeof item.textContent === 'string' && !item.bytes) {
            const encoded = encoder.encode(item.textContent);
            return {
              ...item,
              bytes: encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength),
              size: item.size ?? encoded.byteLength
            };
          }
          return {
            kind: item.kind || 'image',
            ...item
          };
        });
        renderAttachmentPreviews();
      }
      if (state.omittedAttachmentsCount > 0) {
        showToast(
          getLocalizedText(
            'msgAttachmentsOmittedOnModeSwitch',
            'Large or binary documents were not preserved when switching view mode.'
          )
        );
      }

      if (Array.isArray(state.panels) && state.panels.length > 0) {
        pendingRestoredWorkspace = { layout: state.currentLayout, panels: state.panels };
      }

      if (state.googleProviderMode) {
        await chrome.storage.sync.set({
          googleProviderMode: normalizeGoogleProviderMode(state.googleProviderMode)
        });
      }

      if (state.geminiAccountIndex !== undefined) {
        await chrome.storage.sync.set({
          geminiAccountIndex: normalizeGeminiAccountIndex(state.geminiAccountIndex)
        });
      }

      await clearPreservedStateKey(storageKey);
    }
  } catch (error) {
    console.error('Error restoring state:', error);
  }
}

function serializeWorkspacePanel(panel) {
  // Never persist sticky 'alternate' ("工作/Codex") mode for ChatGPT across browser restarts
  // so fresh AI Image Studio sessions always open in normal ChatGPT image-generation Chat mode!
  const persistedMode = panel.providerId === 'chatgpt' && panel.nativeModePreference === 'alternate'
    ? 'chat'
    : panel.nativeModePreference;
  return {
    id: panel.id,
    providerId: panel.providerId,
    instanceNumber: panel.instanceNumber,
    ...(isGeminiProvider(panel.providerId) ? { geminiAccountIndex: getPanelGeminiAccountIndex(panel) } : {}),
    ...(panel.providerId === 'chatgpt' ? { chatgptEntryMode: normalizeChatgptEntryMode(panel.chatgptEntryMode) } : {}),
    ...(panel.savedConversationUrl ? { conversationUrl: panel.savedConversationUrl } : {}),
    ...(persistedMode ? { nativeModePreference: persistedMode } : {}),
    ...(panel.selected === false ? { selected: false } : {})
  };
}

function getWorkspaceConversationUrl(providerId, rawUrl) {
  if (WORKSPACE_WEB_PROVIDERS.includes(providerId)) {
    const allowed = getSupportedConversationUrl(providerId, rawUrl);
    if (!allowed) return null;
    const url = new URL(allowed);
    // Do not persist one-shot /codex/... task URLs as savedConversationUrl so reopening the studio
    // never traps a ChatGPT panel inside a completed Codex coding task!
    if (providerId === 'chatgpt' && /^\/codex\//i.test(url.pathname)) {
      return null;
    }
    if (providerId === 'gemini' && !/^\/u\/\d+\//.test(url.pathname)) {
      const authUser = url.searchParams.get('authuser');
      if (authUser !== null && /^\d+$/.test(authUser)) {
        return `${url.origin}/u/${authUser}${url.pathname}`;
      }
    }
    return `${url.origin}${url.pathname}`;
  }
  if (isGoogleProvider(providerId) || isCustomWebProvider(providerId) || !isProviderCurrentUrl(providerId, rawUrl)) return null;
  const url = new URL(rawUrl);
  return url.username || url.password || url.port ? null : url.href;
}

function formatVisiblePanelGridRange(gridEl) {
  if (!gridEl || panels.length === 0) return '';
  const gridRect = gridEl.getBoundingClientRect();
  if (gridRect.width <= 0) return `${panels.length}`;
  let firstVisible = 0;
  let lastVisible = 0;
  panels.forEach((panel, index) => {
    const el = document.getElementById(panel.id);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const visibleWidth = Math.min(rect.right, gridRect.right) - Math.max(rect.left, gridRect.left);
    if (visibleWidth > Math.min(80, rect.width * 0.35)) {
      if (!firstVisible) firstVisible = index + 1;
      lastVisible = index + 1;
    }
  });
  if (!firstVisible) return `${panels.length}`;
  return firstVisible === lastVisible
    ? `${firstVisible}/${panels.length}`
    : `${firstVisible}–${lastVisible}/${panels.length}`;
}

function setupWorkspaceSliderRails() {
  panelSelectorsRail?.destroy?.();
  panelGridRail?.destroy?.();

  panelSelectorsRail = createHorizontalSliderRail({
    rail: document.getElementById('panel-selectors-rail'),
    viewport: document.getElementById('panel-selectors-viewport'),
    scroller: document.getElementById('panel-selectors'),
    prevBtn: document.getElementById('panel-selectors-prev'),
    nextBtn: document.getElementById('panel-selectors-next'),
    sliderTrack: document.getElementById('panel-selectors-slider'),
    sliderThumb: document.getElementById('panel-selectors-thumb'),
    getStepPx: (el) => Math.max(180, Math.round(el.clientWidth * 0.72))
  });

  panelGridRail = createHorizontalSliderRail({
    rail: document.getElementById('panel-grid-rail'),
    scroller: document.getElementById('panel-grid'),
    prevBtn: document.getElementById('panel-grid-prev'),
    nextBtn: document.getElementById('panel-grid-next'),
    sliderTrack: document.getElementById('panel-grid-slider'),
    sliderThumb: document.getElementById('panel-grid-thumb'),
    rangeLabel: document.getElementById('panel-grid-range'),
    hideRailWhenFit: true,
    enableWheelOnRail: true,
    getStepPx: (gridEl) => {
      const firstItem = gridEl.querySelector('.panel-item');
      return firstItem
        ? Math.max(240, Math.round(firstItem.getBoundingClientRect().width + 8))
        : Math.max(300, Math.round(gridEl.clientWidth * 0.75));
    },
    formatRangeText: (gridEl) => formatVisiblePanelGridRange(gridEl)
  });

  bindHorizontalWheelScroll(document.getElementById('workspace-focus-tabs'));
  bindHorizontalWheelScroll(document.getElementById('workspace-peek-panels'));
}

function scrollPanelSelectorIntoView(panelId, { behavior = 'smooth' } = {}) {
  const scroller = document.getElementById('panel-selectors');
  if (!scroller || !panelId) return;
  const chip = [...scroller.querySelectorAll('.panel-selector')].find(
    (node) => node.dataset.panelId === panelId
  );
  if (chip) {
    panelSelectorsRail?.scrollToItem(chip, { behavior, padding: 10 });
  }
}

function scrollPanelColumnIntoView(panelId, { behavior = 'smooth' } = {}) {
  const grid = document.getElementById('panel-grid');
  const panelEl = panelId ? document.getElementById(panelId) : null;
  if (!grid || !panelEl) return;
  panelGridRail?.scrollToItem(panelEl, { behavior, padding: 8 });
}

function setPanelGridLayout(layout) {
  currentLayout = layout;
  document.getElementById('panel-grid').className = `layout-${layout}`;
  panelGridRail?.scheduleSync();
}

async function initializePanels() {
  try {
    const [local, legacy, enabled] = await Promise.all([
      typeof chrome !== 'undefined' && chrome.storage?.local
        ? chrome.storage.local.get(WORKSPACE_STORAGE_KEY).catch(() => ({}))
        : Promise.resolve({}),
      typeof chrome !== 'undefined' && chrome.storage?.sync
        ? chrome.storage.sync.get(['multiPanelProviders', 'multiPanelLayout', 'providerOrder']).catch(() => ({}))
        : Promise.resolve({}),
      getEnabledProviders()
    ]);
    const available = new Set(enabled.map(provider => provider.id));
    const workspace = pendingRestoredWorkspace || local[WORKSPACE_STORAGE_KEY];
    pendingRestoredWorkspace = null;

    const initialProviders = Array.isArray(legacy.multiPanelProviders) && legacy.multiPanelProviders.length
      ? legacy.multiPanelProviders : WORKSPACE_WEB_PROVIDERS;
    const layout = normalizeLayout(workspace?.layout || legacy.multiPanelLayout);
    const configured = Array.isArray(workspace?.panels)
      ? workspace.panels
      : initialProviders.map(providerId => ({ providerId }));
    const restored = configured.filter(panel => available.has(panel?.providerId)).slice(0, MAX_PANELS);
    if (restored.length === 0 && enabled.length > 0) {
      const order = Array.isArray(legacy.providerOrder) ? legacy.providerOrder : [];
      const fallback = order.find(id => available.has(id)) || enabled[0].id;
      restored.push({ providerId: fallback });
    }
    setPanelGridLayout(restored.length > LAYOUT_PANEL_COUNTS[layout] ? `1x${restored.length}` : layout);

    if (restored.some(panel => requiresOptionalProviderAccessSync(panel.providerId))) {
      await requestOptionalProviderAccessSync();
    }
    for (const entry of restored) {
      await addPanel(entry.providerId, { ...entry, saveConfig: false });
    }

    updatePanelSelectors();
    await saveProviderConfiguration();
  } catch (error) {
    console.error('Error initializing panels:', error);
  }
}

// ===== Panel Management =====

function setOriginBadgeText(badgeEl, origin) {
  if (!badgeEl.shadowRoot) {
    const shadow = badgeEl.attachShadow({ mode: 'open' });
    const bdiEl = document.createElement('bdi');
    bdiEl.dir = 'ltr';
    bdiEl.style.direction = 'ltr';
    bdiEl.style.unicodeBidi = 'isolate';
    bdiEl.appendChild(document.createElement('slot'));
    shadow.appendChild(bdiEl);
  }
  badgeEl.textContent = origin;
  badgeEl.title = origin;
}

function syncPanelCustomOriginBadge(panelEl, headerLeftEl, headerNameEl, providerId) {
  const customOrigin = getCustomProviderOrigin(providerId);
  const existingBadge = headerLeftEl.querySelector('.panel-origin-badge');

  if (!customOrigin) {
    delete panelEl.dataset.customProvider;
    headerNameEl.classList.remove('panel-provider-name');
    existingBadge?.remove();
    return;
  }

  panelEl.dataset.customProvider = 'true';
  headerNameEl.classList.add('panel-provider-name');

  const badgeEl = existingBadge || document.createElement('span');
  badgeEl.className = 'panel-origin-badge';
  setOriginBadgeText(badgeEl, customOrigin);
  if (!existingBadge) {
    headerLeftEl.appendChild(badgeEl);
  }
}

function appendMenuOriginBadgeIfCustom(itemEl, nameSpan, providerId) {
  const customOrigin = getCustomProviderOrigin(providerId);
  if (!customOrigin) {
    return;
  }

  itemEl.dataset.customProvider = 'true';
  nameSpan.className = 'menu-provider-name';
  const originBadgeEl = document.createElement('span');
  originBadgeEl.className = 'menu-origin-badge';
  setOriginBadgeText(originBadgeEl, customOrigin);
  itemEl.appendChild(originBadgeEl);
}

function getPanelInstanceNumber(providerId, preferred, excludeId) {
  const used = panels.filter(panel => panel.providerId === providerId && panel.id !== excludeId)
    .map(panel => panel.instanceNumber);
  if (Number.isSafeInteger(preferred) && preferred > 0 && !used.includes(preferred)) return preferred;
  return Math.max(0, ...used) + 1;
}

function getPanelLabel(panel) {
  const name = getProviderById(panel.providerId)?.name || panel.providerId;
  return `${name} ${panel.instanceNumber}`;
}

async function addPanel(providerId, {
  saveConfig = true, geminiAccountIndex, chatgptEntryMode, id, instanceNumber, conversationUrl, nativeModePreference, selected = true
} = {}) {
  if (saveConfig && broadcastGate.isActive()) return;
  // Sync before the capacity check so no await separates the check from the
  // panel being added.
  if (saveConfig && requiresOptionalProviderAccessSync(providerId)) {
    await requestOptionalProviderAccessSync();
  }
  if (providerId === 'grok') {
    await requestGrokWebSocketCookieSync();
  }
  if (providerId === 'chatgpt') {
    await requestChatgptFrameCookieSync();
  }
  let cookieSyncBlocked = false;
  if (requiresEmbeddedFrameCookieSync(providerId)) {
    const cookieSyncResult = await requestEmbeddedFrameCookieSync();
    cookieSyncBlocked = hasPendingEmbeddedCookieCleanupForProvider(providerId, cookieSyncResult);
  }

  if (saveConfig && broadcastGate.isActive()) return;
  if (panels.length >= MAX_PANELS) {
    showToast(`Maximum number of panels reached (${MAX_PANELS})`);
    return;
  }

  const provider = getProviderById(providerId);
  if (!provider) {
    console.error('Provider not found:', providerId);
    return;
  }

  // Everything from the capacity check to panels.push() below runs without
  // awaiting, so concurrent calls cannot both pass the check.
  const newPanelCount = panels.length + 1;
  if (newPanelCount > LAYOUT_PANEL_COUNTS[currentLayout]) {
    setPanelGridLayout(getAutoAdjustedLayout(currentLayout, newPanelCount) || `1x${newPanelCount}`);
  }

  const panelId = typeof id === 'string' && /^panel-[a-z0-9-]+$/.test(id) && !panels.some(panel => panel.id === id)
    ? id : `panel-${crypto.randomUUID()}`;
  const number = getPanelInstanceNumber(providerId, instanceNumber);
  const label = getPanelLabel({ providerId, instanceNumber: number });
  const restoredConversation = getWorkspaceConversationUrl(providerId, conversationUrl);
  const resolvedGeminiAccountIndex = isGeminiProvider(providerId)
    ? normalizeGeminiAccountIndex(
      geminiAccountIndex !== undefined ? geminiAccountIndex : currentGeminiAccountIndex
    )
    : DEFAULT_GEMINI_ACCOUNT_INDEX;
  const resolvedChatgptEntryMode = providerId === 'chatgpt'
    ? normalizeChatgptEntryMode(chatgptEntryMode)
    : 'images';

  const panelGrid = document.getElementById('panel-grid');

  // Create panel element
  const panelEl = document.createElement('div');
  panelEl.className = 'panel-item';
  panelEl.id = panelId;

  const headerEl = document.createElement('div');
  headerEl.className = 'panel-header';

  const headerLeftEl = document.createElement('div');
  headerLeftEl.className = 'panel-header-left';
  const headerToggleEl = document.createElement('button');
  headerToggleEl.type = 'button';
  headerToggleEl.className = 'panel-header-toggle';
  headerToggleEl.title = getLocalizedText('workspaceTargetWindow', 'Send to $1', [label]);
  const headerIconEl = createProviderIconImage(provider, 'provider-icon');
  const headerNameEl = document.createElement('span');
  headerNameEl.className = 'panel-title';
  headerNameEl.textContent = label;
  headerNameEl.title = label;
  headerToggleEl.append(headerIconEl, headerNameEl);
  headerToggleEl.addEventListener('click', () => {
    if (broadcastGate.isActive()) return;
    panel.selected = !panel.selected;
    updateWorkspaceTargetSelection();
    void saveProviderConfiguration();
  });
  headerToggleEl.addEventListener('dblclick', () => {
    if (broadcastGate.isActive()) return;
    selectWorkspaceTarget(panel.id);
  });
  headerLeftEl.append(headerToggleEl);
  const status = document.createElement('span');
  status.className = 'workspace-panel-status';
  status.setAttribute('role', 'status');
  status.hidden = true;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'workspace-retry-unknown';
  retry.textContent = getLocalizedText('workspaceRetrySingle', 'Retry');
  retry.title = getLocalizedText('workspaceRetrySingle', 'Retry');
  retry.hidden = true;
  retry.addEventListener('click', () => {
    const batch = lastWorkspaceSend;
    const delivery = batch?.results.get(panelId);
    if (retry.disabled || !batch?.attachments || workspaceDelivery.get(panelId) !== delivery) return;
    if (delivery?.state === 'failed') {
      void broadcastMessage(batch.text, true, panel, { retryBatch: batch });
      return;
    }
    if (delivery?.state === 'unknown') {
      void broadcastMessage(batch.text, true, panel, { retryBatch: batch, retryUnknown: true });
    }
  });
  headerLeftEl.append(status, retry);
  panelEl.dataset.selected = String(selected !== false);
  syncPanelCustomOriginBadge(panelEl, headerLeftEl, headerNameEl, providerId);

  const headerRightEl = document.createElement('div');
  headerRightEl.className = 'panel-header-right';
  populatePanelHeaderRight(headerRightEl, providerId, resolvedGeminiAccountIndex, resolvedChatgptEntryMode);

  headerEl.append(headerLeftEl, headerRightEl);

  const iframeContainerEl = document.createElement('div');
  iframeContainerEl.className = 'panel-iframe-container';

  const loadingEl = document.createElement('div');
  loadingEl.className = 'panel-loading';
  loadingEl.dataset.panelId = panelId;
  renderPanelLoadingContent(loadingEl, provider, getLocalizedText('workspaceLoadingWindow', 'Loading $1…', [label]), panelId);

  const iframe = document.createElement('iframe');
  iframe.title = label;
  const initialFrameUrl = restoredConversation || getProviderFrameUrl(providerId, {
    providerId,
    geminiAccountIndex: resolvedGeminiAccountIndex,
    chatgptEntryMode: resolvedChatgptEntryMode
  });
  iframe.setAttribute(
    'sandbox',
    'allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals'
  );
  iframe.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');

  // Add to panels array before setting src / mounting so load handlers always see panel state
  // Default fresh ChatGPT Image Studio panels to 'chat' ("聊天") mode rather than sticky 'alternate' ("工作/Codex")
  const initialModePref = providerId === 'chatgpt' && nativeModePreference === 'alternate'
    ? 'chat'
    : (isWorkspaceMode(nativeModePreference) ? nativeModePreference : (providerId === 'chatgpt' ? 'chat' : null));
  const panel = {
    id: panelId,
    providerId,
    geminiAccountIndex: resolvedGeminiAccountIndex,
    chatgptEntryMode: resolvedChatgptEntryMode,
    lastHistoryBatchId: null,
    iframe,
    instanceNumber: number,
    selected: selected !== false,
    userChoseAlternateMode: false,
    nativeModePreference: initialModePref,
    modeToApply: !restoredConversation && isWorkspaceMode(initialModePref) ? initialModePref : null,
    savedConversationUrl: restoredConversation,
    currentUrl: null,
    state: cookieSyncBlocked ? 'blocked' : 'loading',
    pendingCookieCleanupBlocked: cookieSyncBlocked,
    pageNeededWidth: 0,
    fit: createPanelFitState()
  };
  panels.push(panel);

  iframe.addEventListener('load', () => {
    if (!panels.includes(panel) || isPanelPendingCleanupBlocked(panel)) return;
    // For ChatGPT & Gemini, bridgeReady is normally established at document_start.
    // If iframe.onload fires and bridgeReady is still false (e.g. Service Worker cached
    // a framing-refusal response, auth redirect failed, or proxy/TLS reset loaded chrome-error://),
    // ping the frame, run SW CacheStorage recovery, and perform 1 automatic clean retry!
    if (WORKSPACE_WEB_PROVIDERS.includes(panel.providerId)) {
      if (panel.bridgeReady) return;
      setTimeout(() => {
        if (!panels.includes(panel) || isPanelPendingCleanupBlocked(panel) || panel.bridgeReady || panel.state !== 'loading') {
          return;
        }
        const retryWorkspaceLoadIfDead = () => {
          if (!panels.includes(panel) || isPanelPendingCleanupBlocked(panel) || panel.bridgeReady || panel.state !== 'loading') {
            return;
          }
          if (!panel.autoNetworkRetried) {
            panel.autoNetworkRetried = true;
            // If ChatGPT /images endpoint failed once (e.g. regional/proxy drop), gracefully fall back to root chat on auto-retry
            if (panel.providerId === 'chatgpt' && normalizeChatgptEntryMode(panel.chatgptEntryMode) === 'images' && !panel.savedConversationUrl) {
              panel.chatgptEntryMode = 'chat';
              syncPanelChatgptEntryControl(panel);
            }
            const fallbackUrl = panel.savedConversationUrl || getProviderFrameUrl(panel.providerId, panel);
            reloadPanelIframe(panel, fallbackUrl, { isRecoveryReload: true });
          }
        };
        if (customSwRecoveryController) {
          void customSwRecoveryController.handleFrameLoad(panel, { onSettled: retryWorkspaceLoadIfDead });
        } else {
          retryWorkspaceLoadIfDead();
        }
      }, 380);
      return;
    }
    const finishLoad = () => {
      if (panels.includes(panel) && !isPanelPendingCleanupBlocked(panel)) finishPanelFrameLoad(panel, loadingEl);
    };
    if (customSwRecoveryController && isCustomWebProvider(panel.providerId)) {
      void customSwRecoveryController.handleFrameLoad(panel, { onSettled: finishLoad });
      return;
    }
    finishLoad();
  });

  iframe.addEventListener('error', () => {
    if (!panels.includes(panel) || isPanelPendingCleanupBlocked(panel)) return;
    if (WORKSPACE_WEB_PROVIDERS.includes(panel.providerId)) {
      showWorkspaceFrameUnavailable(panel);
      return;
    }
    const currentProvider = getProviderById(panel.providerId) || provider;
    renderPanelLoadingContent(loadingEl, currentProvider, getLocalizedText('workspaceWindowLoadFailed', 'Could not load $1', [currentProvider.name]));
    loadingPanelIds.delete(panelId);
  });

  if (cookieSyncBlocked) {
    iframeContainerEl.append(loadingEl, iframe);
    panelEl.append(headerEl, iframeContainerEl);
    setPanelPendingCleanupBlocked(panel, panelEl);
  } else {
    customSwRecoveryController?.notifyNavigationStart(panel, initialFrameUrl);
    startPanelFrameLoad(panel);
    const concurrentChatgptLoads = providerId === 'chatgpt'
      ? panels.filter((p) => p !== panel && p.providerId === 'chatgpt' && p.state === 'loading').length
      : 0;
    if (concurrentChatgptLoads > 0 && !saveConfig) {
      iframeContainerEl.append(loadingEl, iframe);
      panelEl.append(headerEl, iframeContainerEl);
      setTimeout(() => {
        if (panels.includes(panel) && !isPanelPendingCleanupBlocked(panel) && !iframe.getAttribute('src')) {
          iframe.setAttribute('src', initialFrameUrl);
        }
      }, Math.min(540, concurrentChatgptLoads * 180));
    } else {
      iframe.setAttribute('src', initialFrameUrl);
      iframeContainerEl.append(loadingEl, iframe);
      panelEl.append(headerEl, iframeContainerEl);
    }
  }

  panelGrid.appendChild(panelEl);
  if (saveConfig) panelEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  if (saveConfig && !restoredConversation && !cookieSyncBlocked && WORKSPACE_WEB_PROVIDERS.includes(providerId)) beginWorkspaceFreshChat(panel);
  panelFitObserver?.observe(iframe.parentElement);
  bindPanelHeaderActions(panelId);
  updateWorkspaceOpenLabel(panel);

  // Save provider configuration
  if (saveConfig) {
    await saveProviderConfiguration();
  }

  // Update panel selectors to show logo and name
  updatePanelSelectors();
  if (saveConfig) {
    requestAnimationFrame(() => {
      scrollPanelSelectorIntoView(panel.id, { behavior: 'smooth' });
      scrollPanelColumnIntoView(panel.id, { behavior: 'smooth' });
      panelSelectorsRail?.sync();
      panelGridRail?.sync();
    });
  } else {
    panelSelectorsRail?.scheduleSync();
    panelGridRail?.scheduleSync();
  }
}

function removePanel(panelId, { saveConfig = true } = {}) {
  if (saveConfig && panels.length <= 1) return;
  const panelIndex = panels.findIndex(p => p.id === panelId);
  if (panelIndex === -1) return;

  const removingPanel = panels[panelIndex];
  // If a broadcast/upload is currently waiting on this panel, cancel ONLY this panel's waiter
  // so the user can always close a stuck or unwanted 5th+ window immediately without blocking!
  if (removingPanel?.iframe?.contentWindow) {
    try {
      postToPanelFrame(removingPanel, { type: WORKSPACE_CANCEL, context: 'multi-panel' });
    } catch {
      // Ignore detached frame errors
    }
  }
  for (const waiter of Array.from(activeSendWaiters)) {
    if (waiter.panelId === panelId) {
      waiter.cancel('cancelled');
      activeSendWaiters.delete(waiter);
    }
  }

  customApiHostBridge?.abortPanelStream(panelId);
  customSwRecoveryController?.notifyPanelRemoved(panelId);
  clearTemporaryChatRetriesForPanel(panelId);

  const fitContainer = panels[panelIndex].iframe?.parentElement;
  if (fitContainer) {
    panelFitObserver?.unobserve(fitContainer);
  }

  // Remove from DOM
  const panelEl = document.getElementById(panelId);
  if (panelEl) {
    panelEl.remove();
  }

  finishWorkspaceMode(panels[panelIndex], false);
  clearTimeout(panels[panelIndex].freshChatReset?.timer);
  clearTimeout(panels[panelIndex].frameLoadTimer);
  clearTimeout(panels[panelIndex].slowLoadTimer);
  panels.splice(panelIndex, 1);
  loadingPanelIds.delete(panelId);
  workspaceDelivery.delete(panelId);
  if (lastWorkspaceSend?.results.delete(panelId)) renderWorkspaceSendFeedback(lastWorkspaceSend);

  const shrunkLayout = getAutoShrunkLayout(currentLayout, panels.length);
  if (shrunkLayout) setPanelGridLayout(shrunkLayout);

  if (workspaceFocusedPanelId === panelId) {
    exitPanelBigScreen({ silent: true });
  } else if (workspaceFocusedPanelId) {
    renderWorkspaceFocusBar();
  }

  // Update selectors
  updatePanelSelectors();

  // Save configuration
  if (saveConfig) {
    saveProviderConfiguration();
  }
}

async function switchPanelProvider(panelId, newProviderId, { entryMode = null } = {}) {
  const panel = panels.find(p => p.id === panelId);
  if (!panel || broadcastGate.isActive()) return;
  if (panel.providerId === newProviderId) {
    if (newProviderId === 'chatgpt' && entryMode && normalizeChatgptEntryMode(panel.chatgptEntryMode) !== normalizeChatgptEntryMode(entryMode)) {
      await setPanelChatgptEntryMode(panel, normalizeChatgptEntryMode(entryMode), { reload: true });
    }
    return;
  }

  const provider = getProviderById(newProviderId);
  if (!provider) return;

  const panelEl = document.getElementById(panelId);
  if (!panelEl) return;

  customApiHostBridge?.abortPanelStream(panelId);

  if (isGoogleProvider(newProviderId)) {
    syncGoogleModeControls();
  }

  if (requiresOptionalProviderAccessSync(newProviderId)) {
    await requestOptionalProviderAccessSync();
  }

  if (newProviderId === 'grok') {
    await requestGrokWebSocketCookieSync();
  }
  if (newProviderId === 'chatgpt') {
    await requestChatgptFrameCookieSync();
  }
  const previousProviderId = panel.providerId;
  const wasBlockedForSameProvider =
    isPanelPendingCleanupBlocked(panel) && previousProviderId === newProviderId;
  let cookieSyncBlocked = false;
  if (requiresEmbeddedFrameCookieSync(newProviderId)) {
    const cookieSyncResult = await requestEmbeddedFrameCookieSync();
    cookieSyncBlocked = shouldKeepPanelPendingCleanupBlocked(newProviderId, cookieSyncResult, {
      wasBlocked: wasBlockedForSameProvider
    });
  }

  if (!panels.includes(panel) || panel.providerId !== previousProviderId || broadcastGate.isActive()) return;

  const nextGeminiAccountIndex = isGeminiProvider(newProviderId)
    ? currentGeminiAccountIndex
    : DEFAULT_GEMINI_ACCOUNT_INDEX;

  // Update panel header
  const headerLeft = panelEl.querySelector('.panel-header-left');
  const headerIcon = headerLeft.querySelector('img');
  const headerName = headerLeft.querySelector('.panel-title');
  const headerRight = panelEl.querySelector('.panel-header-right');
  headerIcon.setAttribute('src', getThemeAwareProviderIcon(provider));
  headerIcon.dataset.providerId = provider.id;
  headerIcon.setAttribute('alt', provider.name);
  syncPanelCustomOriginBadge(panelEl, headerLeft, headerName, newProviderId);
  const nextChatgptEntryMode = newProviderId === 'chatgpt' ? normalizeChatgptEntryMode(entryMode || 'images') : 'images';
  populatePanelHeaderRight(headerRight, newProviderId, nextGeminiAccountIndex, nextChatgptEntryMode);

  // Update iframe
  const iframe = panelEl.querySelector('iframe');

  // Update panel data
  finishWorkspaceMode(panel, false);
  clearTimeout(panel.freshChatReset?.timer);
  panel.freshChatReset = null;
  panel.freshChatFailure = null;
  panel.nativeMode = null;
  panel.nativeModeAvailable = false;
  panel.nativeModePreference = null;
  panel.modeToApply = null;
  panel.chatgptEntryMode = nextChatgptEntryMode;
  panel.providerId = newProviderId;
  panel.instanceNumber = getPanelInstanceNumber(newProviderId, undefined, panel.id);
  const nextLabel = getPanelLabel(panel);
  headerName.textContent = nextLabel;
  headerName.title = nextLabel;
  const headerToggle = headerLeft.querySelector('.panel-header-toggle');
  if (headerToggle) headerToggle.title = getLocalizedText('workspaceTargetWindow', 'Send to $1', [nextLabel]);
  iframe.title = nextLabel;
  panel.savedConversationUrl = null;
  workspaceDelivery.delete(panel.id);
  if (lastWorkspaceSend?.results.delete(panel.id)) renderWorkspaceSendFeedback(lastWorkspaceSend);
  setWorkspacePanelStatus(panel);
  panel.geminiAccountIndex = nextGeminiAccountIndex;
  panel.iframe = iframe;
  panel.currentUrl = null;
  panel.lastReportedAllowedUrl = null;
  panel.pageNeededWidth = 0;
  updatePanelFit(panel);
  bindPanelHeaderActions(panelId);
  if (cookieSyncBlocked) {
    if (iframe) {
      iframe.src = 'about:blank';
    }
    setPanelPendingCleanupBlocked(panel, panelEl);
  } else {
    clearPanelPendingCleanupBlocked(panel);
    reloadPanelIframe(panel);
  }

  // Update selectors and save
  updatePanelSelectors();
  await saveProviderConfiguration();
}

function updatePanelSelectors() {
  const container = document.getElementById('panel-selectors');
  const previousScrollLeft = container ? container.scrollLeft : 0;
  if (container) {
    container.dataset.dense = String(panels.length >= 5);
    container.dataset.compactToolbar = String(panels.length >= 4);
  }
  container.replaceChildren();

  for (const panel of panels) {
    const provider = getProviderById(panel.providerId);
    if (!provider) continue;

    const label = getPanelLabel(panel);
    const closeTitle = getLocalizedText('workspaceCloseWindow', 'Close $1', [label]);
    const headerCloseBtn = document.getElementById(panel.id)?.querySelector('.panel-close-btn');
    if (headerCloseBtn) {
      headerCloseBtn.disabled = panels.length <= 1;
      headerCloseBtn.title = closeTitle;
      headerCloseBtn.setAttribute('aria-label', closeTitle);
    }

    const selector = document.createElement('div');
    selector.className = 'panel-selector';
    selector.dataset.panelId = panel.id;
    const target = document.createElement('button');
    target.type = 'button';
    target.className = 'panel-target-btn';
    target.setAttribute('aria-pressed', String(panel.selected));
    target.title = getLocalizedText('workspaceTargetWindow', 'Send to $1', [label]);
    const name = document.createElement('span');
    name.className = 'workspace-window-name';
    name.textContent = label;
    const icon = createProviderIconImage(provider, 'provider-icon');
    icon.alt = '';
    const check = document.createElement('span');
    check.className = 'workspace-window-check';
    check.textContent = '✓';
    check.setAttribute('aria-hidden', 'true');
    const statusDot = document.createElement('span');
    statusDot.className = 'workspace-chip-dot';
    const currentStatus = document.getElementById(panel.id)?.querySelector('.workspace-panel-status')?.dataset.state || '';
    if (currentStatus) statusDot.dataset.state = currentStatus;
    statusDot.setAttribute('aria-hidden', 'true');
    target.append(check, icon, name, statusDot);
    target.addEventListener('click', () => {
      if (broadcastGate.isActive()) return;
      panel.selected = !panel.selected;
      updateWorkspaceTargetSelection();
      if (panel.selected) {
        scrollPanelSelectorIntoView(panel.id, { behavior: 'smooth' });
        scrollPanelColumnIntoView(panel.id, { behavior: 'smooth' });
      }
      void saveProviderConfiguration();
    });
    target.addEventListener('dblclick', () => {
      if (broadcastGate.isActive()) return;
      selectWorkspaceTarget(panel.id);
    });

    const remove = createIconButtonWithMarkup(
      'remove-panel',
      closeTitle,
      '<span class="material-symbols-outlined">close</span>'
    );
    remove.disabled = panels.length <= 1;
    remove.addEventListener('click', () => removePanel(panel.id));
    selector.append(target, remove);
    container.appendChild(selector);
  }
  if (container && previousScrollLeft > 0) {
    container.scrollLeft = previousScrollLeft;
  }
  document.getElementById('workspace-empty').hidden = panels.length !== 0;
  document.querySelectorAll('.panel-loading-close-btn').forEach((btn) => {
    btn.hidden = panels.length <= 1;
  });
  const options = document.getElementById('workspace-target-options');
  options.replaceChildren(...panels.map(panel => {
    const provider = getProviderById(panel.providerId);
    const panelTitle = getPanelLabel(panel);
    const row = document.createElement('div');
    row.className = 'workspace-target-row-wrap';
    const labelWrap = document.createElement('label');
    labelWrap.className = 'workspace-target-row';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.panelId = panel.id;
    const label = document.createElement('span');
    label.textContent = panelTitle;
    labelWrap.append(checkbox, label);
    if (provider) {
      const icon = createProviderIconImage(provider, 'workspace-target-icon');
      icon.alt = '';
      checkbox.after(icon);
    }
    checkbox.addEventListener('change', () => {
      if (broadcastGate.isActive()) return;
      panel.selected = checkbox.checked;
      updateWorkspaceTargetSelection();
      void saveProviderConfiguration();
    });
    row.appendChild(labelWrap);
    if (panels.length > 1) {
      const closeRowBtn = document.createElement('button');
      closeRowBtn.type = 'button';
      closeRowBtn.className = 'workspace-target-row-close';
      const closeTitle = getLocalizedText('workspaceCloseWindow', 'Close $1', [panelTitle]);
      closeRowBtn.title = closeTitle;
      closeRowBtn.setAttribute('aria-label', closeTitle);
      closeRowBtn.textContent = '×';
      closeRowBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        removePanel(panel.id);
      });
      row.appendChild(closeRowBtn);
    }
    return row;
  }));
  document.getElementById('unified-input').placeholder = getLocalizedText('workspacePrompt', 'Enter a prompt or add reference images…');
  updateWorkspaceTargetSelection();
  panelSelectorsRail?.sync();
  panelGridRail?.scheduleSync();
}

function updateWorkspaceTargetSelection() {
  const selected = panels.filter(panel => panel.selected);
  for (const panel of panels) {
    const element = document.getElementById(panel.id);
    element.dataset.selected = String(panel.selected);
    element.querySelector('.panel-only-target-btn').setAttribute('aria-pressed',
      String(selected.length === 1 && panel.selected));
  }
  document.querySelectorAll('.panel-selector').forEach(chip => {
    const panel = panels.find(candidate => candidate.id === chip.dataset.panelId);
    chip.querySelector('.panel-target-btn').setAttribute('aria-pressed', String(panel.selected));
  });

  const byId = new Map(panels.map(panel => [panel.id, panel]));
  document.querySelectorAll('#workspace-target-options input').forEach(checkbox => {
    checkbox.checked = byId.get(checkbox.dataset.panelId)?.selected === true;
  });
  const count = document.getElementById('workspace-window-count');
  count.hidden = panels.length === 0;
  count.textContent = `${selected.length}/${panels.length}`;
  count.title = getLocalizedText('workspaceSelectedWindowCount', '$1 of $2 windows selected', [
    String(selected.length), String(panels.length)
  ]);
  count.setAttribute('aria-label', count.title);
  const all = document.getElementById('workspace-target-all');
  all.checked = panels.length > 0 && selected.length === panels.length;
  all.indeterminate = selected.length > 0 && selected.length < panels.length;

  const isSolo = panels.length > 1 && selected.length === 1;
  const soloBar = document.getElementById('workspace-solo-bar');
  const soloText = document.getElementById('workspace-solo-text');
  const input = document.getElementById('unified-input');
  if (soloBar && soloText) {
    soloBar.hidden = !isSolo;
    if (isSolo) {
      soloText.textContent = getLocalizedText('workspaceSoloBanner', 'Solo chat: $1', [getPanelLabel(selected[0])]);
      const soloExpand = document.getElementById('workspace-solo-expand');
      if (soloExpand) {
        const isThisExpanded = workspaceFocusedPanelId === selected[0].id;
        soloExpand.textContent = isThisExpanded
          ? getLocalizedText('workspaceExitBigScreen', '返回分屏')
          : getLocalizedText('workspaceBigScreen', '大屏查看');
      }
    }
  }
  if (input) {
    input.placeholder = isSolo
      ? getLocalizedText('workspaceSoloPrompt', 'Continuing in $1…', [getPanelLabel(selected[0])])
      : getLocalizedText('workspacePrompt', 'Enter a prompt or add reference images…');
  }
  if (workspaceFocusedPanelId) {
    renderWorkspaceFocusBar();
  }
  if (workspaceStageMode === 'compose') {
    renderWorkspaceStagePeekPanels();
  }
  updateWorkspaceComposer();
}

function selectWorkspaceTarget(id) {
  if (broadcastGate.isActive()) {
    updateWorkspaceTargetSelection();
    return;
  }
  if (id !== 'all' && !panels.some(panel => panel.id === id)) return;
  for (const panel of panels) panel.selected = id === 'all' || panel.id === id;
  if (id !== 'all' && workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  }
  updateWorkspaceTargetSelection();
  void saveProviderConfiguration();
  if (id !== 'all') {
    scrollPanelSelectorIntoView(id, { behavior: 'smooth' });
    scrollPanelColumnIntoView(id, { behavior: 'smooth' });
  }
  if (workspaceStageMode !== 'review') {
    document.getElementById('unified-input').focus({ preventScroll: true });
  }
}

function setupWorkspaceSelectionControls() {
  for (const [triggerId, menuId, above, maxMenuW, alignLeft] of [
    ['workspace-target-toggle', 'workspace-target-menu', true, 256, false],
    ['workspace-batch-mode-btn', 'workspace-batch-mode-menu', false, 322, true],
    ['workspace-tools-btn', 'workspace-tools-menu', false, 252, false],
    ['composer-more-tools-btn', 'composer-more-tools-menu', true, 286, true]
  ]) {
    const anchor = document.getElementById(triggerId);
    const menu = document.getElementById(menuId);
    if (!anchor || !menu) continue;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(maxMenuW, window.innerWidth - 16);
      const preferredLeft = alignLeft ? rect.left : (rect.right - width);
      const aligned = Math.max(8, preferredLeft);
      menu.style.width = `${width}px`;
      menu.style.left = `${Math.min(window.innerWidth - width - 8, aligned)}px`;
      if (above) {
        menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
        menu.style.top = 'auto';
        menu.style.maxHeight = `${Math.max(72, rect.top - 14)}px`;
      } else {
        menu.style.top = `${rect.bottom + 6}px`;
        menu.style.bottom = 'auto';
        menu.style.maxHeight = `${Math.max(72, window.innerHeight - rect.bottom - 14)}px`;
      }
    };
    menu.addEventListener('beforetoggle', event => {
      anchor.setAttribute('aria-expanded', String(event.newState === 'open'));
      if (event.newState === 'open') {
        if (menuId === 'workspace-batch-mode-menu') {
          void refreshBatchExtraProvidersList();
          updateWorkspaceBatchMode();
        }
        position();
      }
    });
    anchor.setAttribute('aria-expanded', 'false');
    window.addEventListener('resize', () => { if (menu.matches(':popover-open')) position(); });
    new ResizeObserver(() => { if (menu.matches(':popover-open')) position(); }).observe(anchor);
  }
  const toolsMenu = document.getElementById('workspace-tools-menu');
  toolsMenu?.addEventListener('click', event => {
    if (event.target.closest('button') && toolsMenu.matches(':popover-open')) toolsMenu.hidePopover();
  });
  const composerMoreMenu = document.getElementById('composer-more-tools-menu');
  composerMoreMenu?.addEventListener('click', event => {
    const clickedBtn = event.target.closest('button');
    // Keep menu open only when toggling Tab AI on/off; close immediately for action triggers (配Key / 仅填入 / 历史 / 放大输入)
    if (clickedBtn && clickedBtn.id !== 'workspace-tab-autocomplete-toggle' && composerMoreMenu.matches(':popover-open')) {
      composerMoreMenu.hidePopover();
    }
  });
  document.getElementById('workspace-target-all').addEventListener('change', event => {
    if (broadcastGate.isActive()) return;
    for (const panel of panels) panel.selected = event.target.checked;
    updateWorkspaceTargetSelection();
    void saveProviderConfiguration();
  });
  document.querySelectorAll('.workspace-batch-choice').forEach(button => {
    button.addEventListener('click', () => void applyWorkspaceBatchMode(button.dataset.mode));
  });
  document.querySelectorAll('.batch-platform-chip[data-batch-provider]').forEach(button => {
    button.addEventListener('click', () => {
      void applyWorkspaceBatchPlatform(button.dataset.batchProvider, button.dataset.entryMode || null);
    });
  });
  document.querySelectorAll('.batch-platform-chip[data-batch-combo]').forEach(button => {
    button.addEventListener('click', () => {
      void applyWorkspaceBatchCombo(button.dataset.batchCombo);
    });
  });
  document.querySelectorAll('.batch-tier-chip[data-tier-provider]').forEach(button => {
    button.addEventListener('click', () => {
      void applyWorkspaceBatchInPageTier(button.dataset.tierProvider, button.dataset.tier);
    });
  });
}

function getBatchActionTargetPanels() {
  const selected = panels.filter(p => p.selected);
  return selected.length > 0 ? selected : [...panels];
}

async function refreshBatchExtraProvidersList() {
  const container = document.getElementById('workspace-batch-extra-providers');
  if (!container) return;
  try {
    const enabled = await getEnabledProviders();
    const extras = enabled.filter((p) => p.id !== 'chatgpt' && p.id !== 'gemini');
    container.replaceChildren();
    container.hidden = extras.length === 0;
    for (const provider of extras) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'batch-platform-chip batch-platform-chip--extra';
      chip.dataset.batchProvider = provider.id;
      chip.textContent = provider.name;
      chip.title = `将已选窗口全部切换为 ${provider.name}`;
      chip.disabled = broadcastGate.isActive() || workspaceBatchPending;
      chip.addEventListener('click', () => void applyWorkspaceBatchPlatform(provider.id));
      container.appendChild(chip);
    }
  } catch {
    container.hidden = true;
  }
}

async function applyWorkspaceBatchPlatform(providerId, entryMode = null) {
  const targets = getBatchActionTargetPanels();
  if (!providerId || broadcastGate.isActive() || workspaceBatchPending || targets.length === 0) return;
  const menu = document.getElementById('workspace-batch-mode-menu');
  if (menu?.matches(':popover-open')) menu.hidePopover();
  workspaceBatchPending = true;
  updateWorkspaceBatchMode();
  try {
    for (const panel of targets) {
      await switchPanelProvider(panel.id, providerId, { entryMode });
    }
    const providerName = getProviderById(providerId)?.name || providerId;
    const modeSuffix = providerId === 'chatgpt'
      ? (normalizeChatgptEntryMode(entryMode || 'images') === 'chat' ? '（对话）' : '（图像）')
      : '';
    showToast(`已将 ${targets.length} 个窗口批量切换为 ${providerName}${modeSuffix}`);
  } finally {
    workspaceBatchPending = false;
    updateWorkspaceComposer();
  }
}

async function applyWorkspaceBatchCombo(comboId) {
  if (comboId !== 'split-gpt-gemini' || broadcastGate.isActive() || workspaceBatchPending) return;
  const menu = document.getElementById('workspace-batch-mode-menu');
  if (menu?.matches(':popover-open')) menu.hidePopover();
  workspaceBatchPending = true;
  updateWorkspaceBatchMode();
  try {
    if (panels.length === 1) {
      const otherProvider = panels[0].providerId === 'chatgpt' ? 'gemini' : 'chatgpt';
      await addPanel(otherProvider);
    }
    const targets = getBatchActionTargetPanels();
    const gptCount = Math.ceil(targets.length / 2);
    for (let i = 0; i < targets.length; i += 1) {
      const desired = i < gptCount ? 'chatgpt' : 'gemini';
      await switchPanelProvider(targets[i].id, desired, { entryMode: 'images' });
    }
    showToast(`已将 ${targets.length} 个窗口按对半分配为 ChatGPT + Gemini`);
  } finally {
    workspaceBatchPending = false;
    updateWorkspaceComposer();
  }
}

function requestPanelInPageModelTier(panel, tier, timeoutMs = 2600) {
  if (!panel?.bridgeReady || !panel.iframe?.contentWindow) {
    return Promise.resolve({ ok: false, reason: 'not-ready' });
  }
  const requestId = `inpage-tier-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingInPageModelWaiters.delete(requestId);
      resolve({ ok: false, reason: 'timeout' });
    }, timeoutMs);
    pendingInPageModelWaiters.set(requestId, { timer, resolve });
    postToPanelFrame(panel, {
      type: 'PRISMCANVAS_SWITCH_INPAGE_MODEL',
      context: 'multi-panel',
      requestId,
      tier
    });
  });
}

async function applyWorkspaceBatchInPageTier(tierProvider, tier) {
  const targets = getBatchActionTargetPanels().filter((p) => p.providerId === tierProvider);
  if (!tierProvider || !tier || broadcastGate.isActive() || workspaceBatchPending || targets.length === 0) return;
  const menu = document.getElementById('workspace-batch-mode-menu');
  if (menu?.matches(':popover-open')) menu.hidePopover();
  workspaceBatchPending = true;
  updateWorkspaceBatchMode();
  try {
    const outcomes = await Promise.all(targets.map((panel) => requestPanelInPageModelTier(panel, tier)));
    const succeeded = outcomes.filter((o) => o?.ok);
    const labelSample = succeeded.find((o) => o.matchedLabel)?.matchedLabel || tier.toUpperCase();
    const providerLabel = getProviderById(tierProvider)?.name || tierProvider;
    if (succeeded.length === targets.length) {
      showToast(`已在 ${succeeded.length} 个 ${providerLabel} 窗口同步切换模型档位：${labelSample}`);
    } else if (succeeded.length > 0) {
      showToast(`已在 ${succeeded.length}/${targets.length} 个 ${providerLabel} 窗口切换为 ${labelSample}`);
    } else {
      showToast(`当前 ${providerLabel} 页面未检测到该模型档位选项，可在窗口内确认`);
    }
  } finally {
    workspaceBatchPending = false;
    updateWorkspaceComposer();
  }
}

function getWorkspaceBatchTargets() {
  return panels.filter(panel => panel.selected && panel.nativeModeAvailable &&
    !panel.nativeModeRequest && !panel.freshChatReset);
}

function updateWorkspaceBatchMode() {
  const actionTargets = getBatchActionTargetPanels();
  const anyModePanel = panels.some(panel => panel.nativeModeAvailable);
  const modeTargets = getWorkspaceBatchTargets();
  const button = document.getElementById('workspace-batch-mode-btn');
  if (!button) return;
  const hasActionChatgpt = actionTargets.some(panel => panel.providerId === 'chatgpt');
  const hasActionGemini = actionTargets.some(panel => panel.providerId === 'gemini');
  const hasModeChatgpt = modeTargets.some(panel => panel.providerId === 'chatgpt');
  const hasModeGemini = modeTargets.some(panel => panel.providerId === 'gemini');
  const busy = broadcastGate.isActive() || workspaceBatchPending;

  button.hidden = panels.length === 0;
  button.disabled = panels.length === 0 || busy;
  button.setAttribute('aria-busy', String(workspaceBatchPending));

  const scopeEl = document.getElementById('workspace-batch-scope');
  if (scopeEl) {
    scopeEl.textContent = getLocalizedText(
      'workspaceBatchScope', 'Apply to $1 selected windows', [String(actionTargets.length)]
    );
  }

  const gptTiersSec = document.getElementById('workspace-batch-gpt-tiers-section');
  if (gptTiersSec) gptTiersSec.hidden = !hasActionChatgpt;
  const gemTiersSec = document.getElementById('workspace-batch-gemini-tiers-section');
  if (gemTiersSec) gemTiersSec.hidden = !hasActionGemini;
  const nativeModesSec = document.getElementById('workspace-batch-native-modes-section');
  if (nativeModesSec) nativeModesSec.hidden = !anyModePanel;

  document.querySelectorAll('.batch-platform-chip, .batch-tier-chip').forEach((chip) => {
    if (!chip.classList.contains('workspace-batch-choice')) {
      chip.disabled = busy;
    }
  });

  const modeDisabled = !anyModePanel || busy || modeTargets.length === 0 ||
    panels.some(panel => panel.selected && (panel.nativeModeRequest || panel.freshChatReset));
  for (const choice of document.querySelectorAll('.workspace-batch-choice')) {
    const alternate = choice.dataset.mode === 'alternate';
    const chatgpt = alternate ? getLocalizedText('workspaceChatGPTWork', 'Work')
      : getLocalizedText('workspaceChatGPTChat', 'Chat');
    const gemini = alternate ? getLocalizedText('workspaceGeminiTask', 'Task')
      : getLocalizedText('workspaceGeminiChat', 'Chat');
    choice.disabled = modeDisabled;
    choice.textContent = hasModeChatgpt && hasModeGemini && chatgpt !== gemini ? `${chatgpt} / ${gemini}` : hasModeGemini ? gemini : chatgpt;
  }
}

async function applyWorkspaceBatchMode(mode) {
  const targets = getWorkspaceBatchTargets();
  if (!isWorkspaceMode(mode) || document.getElementById('workspace-batch-mode-btn').disabled || targets.length === 0) return;
  document.getElementById('workspace-batch-mode-menu').hidePopover();
  workspaceBatchPending = true;
  try {
    for (const panel of targets) {
      panel.userChoseAlternateMode = mode === 'alternate';
      panel.nativeModePreference = mode;
    }
    const applied = await Promise.all(targets.map(panel => requestWorkspaceMode(panel, mode, true)));
    const count = applied.filter(Boolean).length;
    const remaining = targets.length - count;
    showToast(remaining
      ? getLocalizedText('workspaceBatchPartial', 'Mode confirmed in $1 windows. Check the other $2.', [String(count), String(remaining)])
      : getLocalizedText('workspaceBatchDone', 'Mode confirmed in $1 windows.', [String(count)]));
  } finally {
    workspaceBatchPending = false;
    updateWorkspaceComposer();
  }
}

function isWorkspaceMode(value) {
  return value === 'chat' || value === 'alternate';
}

function updateWorkspaceModeControl(panel) {
  const control = document.getElementById(panel.id)?.querySelector('.workspace-native-mode');
  if (!control) return;
  control.hidden = !panel.nativeModeAvailable;
  control.value = panel.nativeMode || '';
  control.disabled = broadcastGate.isActive() || workspaceBatchPending || !panel.nativeModeAvailable ||
    Boolean(panel.nativeModeRequest || panel.freshChatReset);
  control.setAttribute('aria-busy', String(Boolean(panel.nativeModeRequest)));
  control.title = panel.nativeModeAvailable
    ? getLocalizedText('workspaceNativeMode', 'Native page mode')
    : getLocalizedText('workspaceModeUnavailable', 'The original page has no mode switch here.');
}

function finishWorkspaceMode(panel, confirmed) {
  const request = panel.nativeModeRequest;
  if (!request) return;
  clearTimeout(request.timer);
  panel.nativeModeRequest = null;
  request.resolve(confirmed);
  if (request.userInitiated && !confirmed) {
    showToast(getLocalizedText('workspaceModeUnconfirmed', 'Check the mode switch on the original page.'));
  }
}

function requestWorkspaceMode(panel, mode, userInitiated = false) {
  if (!isWorkspaceMode(mode) || panel.nativeModeRequest || !panel.nativeModeAvailable) return Promise.resolve(false);
  if (userInitiated) {
    panel.userChoseAlternateMode = mode === 'alternate';
    panel.nativeModePreference = mode;
  }
  if (panel.nativeMode === mode) {
    updateWorkspaceModeControl(panel);
    return Promise.resolve(true);
  }
  return new Promise(resolve => {
    panel.nativeModeRequest = { mode, resolve, userInitiated, timer: setTimeout(() => {
      finishWorkspaceMode(panel, false);
      updateWorkspaceComposer();
    }, 5500) };
    postToPanelFrame(panel, { type: WORKSPACE_SET_MODE, context: 'multi-panel', mode });
    updateWorkspaceComposer();
  });
}

function receiveWorkspaceMode(panel, data) {
  panel.nativeModeAvailable = data.available === true;
  panel.nativeMode = panel.nativeModeAvailable && isWorkspaceMode(data.mode) ? data.mode : null;
  if (panel.nativeModeRequest?.mode === panel.nativeMode) {
    finishWorkspaceMode(panel, true);
  }
  // If a ChatGPT panel opened into "工作" (Work) mode automatically via site cookie without user choosing it,
  // auto-switch it back to "聊天" (Chat) mode so multi-turn image generation & regeneration work properly!
  if (panel.providerId === 'chatgpt' && !panel.userChoseAlternateMode &&
      panel.nativeModeAvailable && panel.nativeMode === 'alternate' &&
      !panel.nativeModeRequest && !broadcastGate.isActive()) {
    panel.modeToApply = null;
    panel.nativeModePreference = 'chat';
    void requestWorkspaceMode(panel, 'chat', false);
    updateWorkspaceComposer();
    return;
  }
  if (panel.modeToApply && panel.nativeModeAvailable && !broadcastGate.isActive()) {
    const mode = panel.modeToApply;
    panel.modeToApply = null;
    requestWorkspaceMode(panel, mode);
  }
  if (!panel.nativeModeRequest && !panel.modeToApply && panel.nativeMode && panel.nativeMode !== panel.nativeModePreference) {
    if (!(panel.providerId === 'chatgpt' && panel.nativeMode === 'alternate' && !panel.userChoseAlternateMode)) {
      panel.nativeModePreference = panel.nativeMode;
      scheduleWorkspaceSave();
    }
  }
  updateWorkspaceComposer();
}

function scheduleWorkspaceSave() {
  if (workspaceSaveScheduled) return;
  workspaceSaveScheduled = true;
  queueMicrotask(() => {
    workspaceSaveScheduled = false;
    void saveProviderConfiguration();
  });
}

function saveProviderConfiguration() {
  if (panels.length === 0 || typeof chrome === 'undefined' || !chrome.storage?.local) {
    return Promise.resolve();
  }
  const state = { layout: currentLayout, panels: panels.map(serializeWorkspacePanel) };
  workspaceWrite = workspaceWrite
    .then(() => chrome.storage.local.set({ [WORKSPACE_STORAGE_KEY]: state }))
    .catch(error => console.error('Error saving workspace:', error));
  return workspaceWrite;
}

function toggleToolbar() {
  const toolbar = document.getElementById('toolbar');
  const expandBar = document.getElementById('toolbar-expand-bar');
  const toggleBtn = document.getElementById('toggle-toolbar-btn');

  const isCollapsed = toolbar.classList.toggle('collapsed');

  if (isCollapsed) {
    expandBar.classList.remove('hidden');
  } else {
    expandBar.classList.add('hidden');
  }
}

// ===== Message Broadcasting =====
function createFillActionRequestId() {
  fillActionRequestCounter += 1;
  return `fill-${Date.now()}-${fillActionRequestCounter}`;
}

function countAttachmentKinds(items = []) {
  let imageCount = 0;
  let documentCount = 0;
  for (const item of items) {
    if (isDocumentAttachment(item)) {
      documentCount += 1;
    } else {
      imageCount += 1;
    }
  }
  return { imageCount, documentCount };
}

function serializeAttachmentForMessage(att) {
  if (isDocumentAttachment(att)) {
    return {
      id: att.id,
      kind: 'document',
      name: att.name,
      type: att.type,
      ext: att.ext,
      size: att.size,
      isPlainText: Boolean(att.isPlainText),
      bytes: att.bytes,
      ...(typeof att.textContent === 'string' ? { textContent: att.textContent } : {})
    };
  }
  return {
    id: att.id,
    kind: 'image',
    dataUrl: att.dataUrl,
    name: att.name,
    type: att.type,
    ext: att.ext,
    size: att.size
  };
}

function serializeLegacyImagesForMessage(items = []) {
  return items
    .filter(isImageAttachment)
    .map(img => ({
      id: img.id,
      dataUrl: img.dataUrl,
      name: img.name,
      type: img.type
    }));
}

function beginWorkspaceFreshChat(panel) {
  clearTimeout(panel.freshChatReset?.timer);
  panel.freshChatFailure = null;
  panel.freshChatReset = {
    requestId: crypto.randomUUID(),
    previousDocumentId: panel.bridgeDocumentId
  };
  setWorkspacePanelStatus(panel, 'preparing');
  updateWorkspaceComposer();
}

function dispatchWorkspaceFreshReset(panel, data) {
  const reset = panel.freshChatReset;
  if (!reset || data.documentId === reset.previousDocumentId || data.documentId === reset.documentId) return;
  if (getSupportedConversationUrl(panel.providerId, data.url)) {
    finishWorkspaceFreshChat(panel, false, 'existing-conversation');
    return;
  }

  reset.documentId = data.documentId;
  if (!reset.timer) {
    reset.deadline = Date.now() + WORKSPACE_FRESH_DRAFT_TIMEOUT_MS;
    reset.timer = setTimeout(() => {
      if (panel.freshChatReset === reset) finishWorkspaceFreshChat(panel, false);
    }, WORKSPACE_FRESH_DRAFT_TIMEOUT_MS);
  }
  postToPanelFrame(panel, {
    type: WORKSPACE_FRESH_DRAFT,
    context: 'multi-panel',
    requestId: reset.requestId,
    documentId: reset.documentId,
    deadline: reset.deadline
  });
}

function finishWorkspaceFreshChat(panel, ready, reason = 'fresh-chat-unconfirmed') {
  clearTimeout(panel.freshChatReset?.timer);
  panel.freshChatReset = null;
  const isBlockingFailure = !ready && (reason === 'login-required' || reason === 'frame-unavailable');
  panel.freshChatFailure = isBlockingFailure ? reason : null;
  setWorkspacePanelStatus(panel, isBlockingFailure ? 'failed' : '', isBlockingFailure ? reason : '');
  updateWorkspaceComposer();
}

function forgetWorkspaceConversation(panel) {
  panel.currentUrl = null;
  panel.lastReportedAllowedUrl = null;
  panel.savedConversationUrl = null;
  workspaceDelivery.delete(panel.id);
  setWorkspacePanelStatus(panel);
  updateWorkspaceOpenLabel(panel);
  scheduleWorkspaceSave();
}

function updateWorkspaceOpenLabel(panel) {
  const button = document.getElementById(panel.id)?.querySelector('.open-provider-top-level-btn');
  if (!button) return;
  const label = (panel.currentUrl || panel.savedConversationUrl) && !isTemporaryChatModeEnabled
    ? getLocalizedText('workspaceContinueConversation', 'Continue in original chat')
    : getLocalizedText('openProviderTopLevelTitle', 'Open in new tab');
  button.title = label;
  button.setAttribute('aria-label', label);
}

function setWorkspacePanelStatus(panel, state = '', reason = '') {
  const element = document.getElementById(panel.id);
  const status = element?.querySelector('.workspace-panel-status');
  if (!status) return;
  const chipDots = document.querySelectorAll(
    `.panel-selector[data-panel-id="${panel.id}"] .workspace-chip-dot, .workspace-focus-tab[data-panel-id="${panel.id}"] .workspace-chip-dot, .workspace-peek-panel[data-panel-id="${panel.id}"] .workspace-chip-dot`
  );
  chipDots.forEach((chipDot) => {
    if (state) chipDot.dataset.state = state;
    else delete chipDot.dataset.state;
  });
  const retry = element.querySelector('.workspace-retry-unknown');
  if (retry) {
    const canRetryInline = (state === 'failed' || state === 'unknown') &&
      Boolean(lastWorkspaceSend?.attachments && lastWorkspaceSend.results.get(panel.id) === workspaceDelivery.get(panel.id));
    retry.hidden = !canRetryInline;
    retry.textContent = state === 'unknown'
      ? getLocalizedText('workspaceResendSingle', 'Resend')
      : getLocalizedText('workspaceRetrySingle', 'Retry');
    retry.title = state === 'unknown'
      ? getLocalizedText('workspaceRetryUnknown', 'Retry after checking')
      : getLocalizedText('workspaceRetrySingle', 'Retry');
  }
  const labels = {
    preparing: ['workspaceFreshChatPreparing', 'Preparing new chat'],
    uploading: ['workspaceUploading', 'Uploading'],
    filling: ['workspaceFilling', 'Filling'],
    sending: ['workspaceSending', 'Submitting'],
    filled: ['workspaceFilled', 'Filled'],
    submitted: ['workspaceSubmitted', 'Submitted'],
    forwarded: ['workspaceForwarded', 'Sent to page'],
    manual: ['workspaceManual', 'Send on page'],
    partial: ['workspacePartial', 'Some files skipped'],
    unknown: ['workspaceUnknown', 'Check original chat'],
    failed: ['workspaceFailed', 'Failed']
  };
  const reasons = {
    'login-required': ['workspaceLogin', 'Sign in on the original page'],
    'draft-conflict': ['workspaceDraftConflict', 'Review the draft and attachments on this page'],
    'draft-unverified': ['workspaceDraftUnverified', 'The draft on the page could not be verified. Check the editor and retry.'],
    'send-control-unavailable': ['workspaceSendControlUnavailable', 'The prompt is in this window. Use its send button or retry here.'],
    'type-not-accepted': ['workspaceFileUnsupported', 'This page rejected one or more attachments'],
    unsupported: ['workspaceFileUnsupported', 'This page rejected one or more attachments'],
    'control-not-found': ['workspacePageUnavailable', 'The input or send button is unavailable. Open or refresh the original page.'],
    'preview-timeout': ['workspaceUploadTimeout', 'The page did not confirm the upload.'],
    'attachment-pending': ['workspaceAttachmentPending', 'The page has not confirmed the attachment. Reload this window if the preview stays missing.'],
    'attachment-conflict': ['workspaceAttachmentConflict', 'Check the attachments on this page and remove any extra previews before retrying.'],
    'submission-unconfirmed': ['workspaceCheckBeforeRetry', 'Check the original chat before retrying.'],
    'submission-prompt-unconfirmed': ['workspacePromptUnconfirmed', 'A message appeared without the full prompt. Check the original chat before retrying.'],
    'submission-rejected': ['workspaceSubmissionRejected', 'The page reported that it could not send this request.'],
    'frame-unavailable': ['workspaceFrameRecovery', 'Reload this window or open the original page to check its connection and sign-in.'],
    'existing-conversation': ['workspaceFreshChatExisting', 'The original page returned to an existing chat. Try creating a new chat again.'],
    'fresh-chat-unconfirmed': ['workspaceFreshChatCheck', 'Check the original page and try opening a new chat again.'],
    cancelled: ['workspaceSendCancelled', 'Send cancelled'],
    'injection-error': ['workspacePageUnavailable', 'The input or send button is unavailable. Open or refresh the original page.']
  };
  status.hidden = !state;
  status.dataset.state = state;
  const label = reason === 'login-required' ? ['workspaceLoginShort', 'Sign in']
    : reason === 'frame-unavailable' ? ['workspaceFrameUnavailableShort', 'Page unavailable']
    : reason === 'existing-conversation' || reason === 'fresh-chat-unconfirmed'
      ? ['workspaceFreshChatUnavailable', 'New chat unavailable']
    : reason === 'attachment-pending' ? ['workspaceAttachmentPendingShort', 'Attachment pending']
    : reason === 'attachment-conflict' ? ['workspaceAttachmentConflictShort', 'Check attachments']
    : reason === 'submission-prompt-unconfirmed' ? ['workspacePromptUnconfirmedShort', 'Check prompt']
    : reason === 'cancelled' ? ['workspaceSendCancelled', 'Cancelled']
    : reason === 'send-control-unavailable' ? ['workspaceNotSent', 'Not sent'] : labels[state];
  status.textContent = label ? getLocalizedText(...label) : '';
  status.title = reasons[reason] ? getLocalizedText(...reasons[reason]) : status.textContent;
}

function clearWorkspaceSendStatus(status) {
  status.textContent = '';
  status.className = 'send-status';
  status.removeAttribute('title');
  delete status.dataset.draftKey;
}

function updateWorkspaceComposer() {
  const input = document.getElementById('unified-input');
  const send = document.getElementById('send-all-btn');
  const fill = document.getElementById('fill-input-btn');
  const target = document.getElementById('workspace-target-toggle');
  const retry = document.getElementById('workspace-retry-failed');
  const restore = document.getElementById('workspace-restore-draft');
  const cancelBtn = document.getElementById('workspace-cancel-send');
  const status = document.getElementById('send-status');
  const selected = panels.filter(panel => panel.selected);
  const busy = broadcastGate.isActive();
  const hasPayload = Boolean(input.value.trim() || uploadedAttachments.length);
  const count = String(selected.length);
  const draftKey = getWorkspaceDraftKey(input.value);
  const failedPanels = lastWorkspaceSend?.attachments
    ? selected.filter(panel => lastWorkspaceSend.results.get(panel.id)?.state === 'failed') : [];
  const targetLabel = selected.length === 0
    ? getLocalizedText('workspaceNoTargets', 'Choose windows')
    : selected.length === 1
      ? getPanelLabel(selected[0])
      : getLocalizedText('workspaceTargetCount', '$1 windows', [count]);
  input.readOnly = busy;
  send.disabled = busy || workspaceBatchPending || pendingAttachments > 0 || selected.length === 0 || !hasPayload ||
    selected.some(panel => panel.nativeModeRequest || panel.freshChatReset);
  target.disabled = busy || panels.length === 0;
  document.getElementById('workspace-target-label').textContent = selected.length > 0 && selected.length === panels.length
    ? getLocalizedText('workspaceAllWindows', 'All windows') : targetLabel;
  target.setAttribute('aria-label', getLocalizedText('workspaceTargetWindow', 'Send to $1', [targetLabel]));
  fill.disabled = send.disabled;
  if (cancelBtn) {
    cancelBtn.hidden = !busy;
    cancelBtn.disabled = !busy;
  }
  retry.hidden = busy || failedPanels.length === 0;
  retry.disabled = busy || workspaceBatchPending || failedPanels.some(panel => panel.nativeModeRequest || panel.freshChatReset);
  retry.title = getLocalizedText('workspaceRetryFailedCount', 'Retry $1 failed windows', [String(failedPanels.length)]);
  const restorable = lastWorkspaceSend?.attachments ? lastWorkspaceSend : lastSentDraft;
  restore.hidden = busy || !restorable || hasPayload;
  restore.disabled = busy || pendingAttachments > 0 || hasPayload;
  if (!busy && status.dataset.draftKey !== undefined && status.dataset.draftKey !== draftKey) {
    clearWorkspaceSendStatus(status);
  }
  send.querySelector('.btn-text').textContent = selected.length === 1
    ? getLocalizedText('workspaceContinueHere', 'Continue')
    : getLocalizedText('workspaceSendCount', 'Send · $1', [count]);
  send.title = targetLabel;
  send.setAttribute('aria-label', getLocalizedText('workspaceTargetWindow', 'Send to $1', [targetLabel]));
  fill.querySelector('.btn-text').textContent = getLocalizedText('workspaceFillOnly', 'Fill only');
  fill.title = fill.querySelector('.btn-text').textContent;
  target.title = pendingAttachments > 0 ? getLocalizedText('workspaceReadingFiles', 'Reading attachments…') : targetLabel;
  const optBtn = document.getElementById('workspace-optimize-btn');
  if (optBtn) {
    optBtn.disabled = busy || workspaceOptimizerRunning;
  }
  const dirBtn = document.getElementById('workspace-director-btn');
  if (dirBtn) {
    dirBtn.disabled = busy;
  }
  renderWorkspaceModifierHint();
  for (const panel of panels) {
    updateWorkspaceModeControl(panel);
    const retryInline = document.getElementById(panel.id)?.querySelector('.workspace-retry-unknown');
    if (!retryInline) continue;
    const result = lastWorkspaceSend?.results.get(panel.id);
    const showInline = !busy && Boolean(lastWorkspaceSend?.attachments) &&
      (result?.state === 'failed' || result?.state === 'unknown') &&
      workspaceDelivery.get(panel.id) === result;
    retryInline.hidden = !showInline;
    retryInline.disabled = busy || workspaceBatchPending || Boolean(panel.nativeModeRequest || panel.freshChatReset);
  }
  for (const button of document.querySelectorAll('.panel-reload-action')) button.disabled = busy;
  updateWorkspaceBatchMode();
  syncWorkspaceReviewDockSummary();
  document.getElementById('input-bar').setAttribute('aria-busy', String(busy || pendingAttachments > 0));
}

function receiveWorkspaceProgress(panel, data) {
  const delivery = workspaceDelivery.get(panel.id);
  if (!delivery || delivery.requestId !== data.requestId) return;
  if (data.phase === 'filling' && panel.workspaceRequestId === data.requestId && !delivery.clicked) {
    setWorkspacePanelStatus(panel, 'filling');
  } else if (data.phase === 'sending' && panel.workspaceRequestId === data.requestId) {
    delivery.clicked = true;
    delivery.startUrl = isProviderAllowedUrl(panel.providerId, data.url) ? data.url : null;
    delivery.clickedAt = Date.now();
    setWorkspacePanelStatus(panel, 'sending');
  } else if (data.phase === 'confirmed' && delivery.clicked) {
    delivery.confirmed = true;
    if (delivery.state !== 'unknown') return;
    delivery.state = 'submitted';
    setWorkspacePanelStatus(panel, 'submitted');
    if (lastWorkspaceSend?.results.get(panel.id) === delivery) {
      renderWorkspaceSendFeedback(lastWorkspaceSend);
      updateWorkspaceComposer();
    }
  }
}

function verifyWorkspaceReceipt(panel, url) {
  const delivery = workspaceDelivery.get(panel.id);
  if (!delivery?.clicked || delivery.confirmed || !delivery.startUrl || Date.now() - delivery.clickedAt > 60000 ||
      getSupportedConversationUrl(panel.providerId, delivery.startUrl) || !getSupportedConversationUrl(panel.providerId, url)) return;
  postToPanelFrame(panel, {
    type: WORKSPACE_VERIFY,
    context: 'multi-panel',
    requestId: delivery.requestId,
    text: delivery.text,
    startUrl: delivery.startUrl
  });
}

function renderWorkspaceSendFeedback(batch) {
  if (batch !== lastWorkspaceSend) return;
  const status = document.getElementById('send-status');
  const states = [...batch.results.values()].map(result => result.state);
  if (!states.length) {
    clearWorkspaceSendStatus(status);
    return;
  }

  const complete = states.filter(state => state === 'submitted' || state === 'forwarded').length;
  const working = states.includes('working');
  const groups = [
    [complete, 'workspaceDeliveryComplete', 'Done · $1'],
    [states.filter(state => state === 'failed').length, 'workspaceFailedCount', 'Failed · $1'],
    [states.filter(state => state === 'unknown').length, 'workspaceUnconfirmedCount', 'Check · $1'],
    [states.filter(state => state === 'manual' || state === 'partial').length, 'workspaceManualCount', 'On page · $1']
  ];
  const labels = groups.filter(([count]) => count > 0).map(([count, key, fallback]) =>
    getLocalizedText(key, fallback, [String(count)]));
  if (working) labels.push(getLocalizedText('workspaceWorking', 'Working…'));
  delete status.dataset.draftKey;
  status.textContent = labels.join('  ·  ');
  status.title = status.textContent;
  status.className = working ? 'send-status' : complete === states.length ? 'send-status success' : 'send-status partial';

  if (complete) rememberSnapshotPrompt(batch.text);
  if (complete === states.length) batch.attachments = null;
}

function getWorkspaceDraftKey(text, attachments = uploadedAttachments) {
  return JSON.stringify([text, attachments.map(item => item.id)]);
}

function cancelActiveBroadcast() {
  if (!broadcastGate.isActive()) return;
  activeBroadcastCancelled = true;
  for (const panel of panels) {
    if (WORKSPACE_WEB_PROVIDERS.includes(panel.providerId)) {
      postToPanelFrame(panel, { type: 'PRISMCANVAS_WORKSPACE_CANCEL', context: 'multi-panel' });
    }
  }
  for (const waiter of Array.from(activeSendWaiters)) {
    waiter.cancel('cancelled');
  }
  activeSendWaiters.clear();
  if (workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  }
  showToast(getLocalizedText('workspaceSendCancelled', 'Send cancelled'));
}

export async function broadcastMessage(text, autoSubmit = true, targetPanel = null, { retryBatch = null, retryUnknown = false, variantPrompts = null, skipDirectModifiers = false, overrideAttachments = null } = {}) {
  if (workspaceBatchPending || broadcastGate.isActive()) return;
  if (retryBatch && (retryBatch !== lastWorkspaceSend || !retryBatch.attachments)) return;
  if (!retryBatch && !overrideAttachments && pendingAttachments > 0) return;

  const attachments = retryBatch?.attachments ?? (Array.isArray(overrideAttachments) ? [...overrideAttachments] : [...uploadedAttachments]);
  const hasVariants = Array.isArray(variantPrompts) && variantPrompts.some(p => typeof p === 'string' && p.trim());
  const normalizedVariants = hasVariants
    ? variantPrompts.map(p => String(p || '').trim()).filter(Boolean)
    : null;
  const effectiveText = retryBatch
    ? retryBatch.text
    : normalizedVariants
      ? normalizedVariants[0]
      : skipDirectModifiers
        ? text
        : compileDirectSendPrompt(text, attachments, workspaceDirectorState);

  if (!effectiveText.trim() && !attachments.length) return;

  const selected = panels.filter(panel => targetPanel ? panel === targetPanel : panel.selected);
  if (!selected.length) return;

  const draftKey = normalizedVariants
    ? JSON.stringify(['variants', normalizedVariants, attachments.map(item => item.id)])
    : getWorkspaceDraftKey(effectiveText, attachments);
  const status = document.getElementById('send-status');
  const terminal = ['unknown', 'submitted', 'forwarded', 'manual', 'partial'];
  // Deliberate user submissions (`autoSubmit && !retryBatch`) ALWAYS start a fresh batch so users
  // can freely regenerate the same prompt ("复用上次 -> 发送" or "重新生成") as many times as they want!
  const reusable = !autoSubmit && Boolean(lastWorkspaceSend?.attachments && lastWorkspaceSend.key === draftKey);
  const batch = !autoSubmit ? null : retryBatch ||
    (reusable ? lastWorkspaceSend : {
      key: draftKey,
      text: effectiveText,
      rawText: text,
      attachments,
      panelTexts: normalizedVariants
        ? new Map(selected.map((p, idx) => [p.id, normalizedVariants[idx % normalizedVariants.length]]))
        : null,
      results: new Map()
    });
  const getDelivery = panel => batch ? batch.results.get(panel.id) : workspaceDelivery.get(panel.id);
  const sameDraft = panel => getDelivery(panel)?.key === draftKey;
  const targetPanels = selected.filter(panel => retryBatch
    ? getDelivery(panel)?.state === (retryUnknown ? 'unknown' : 'failed')
    : !autoSubmit || !sameDraft(panel) || !terminal.includes(getDelivery(panel).state));
  if (!targetPanels.length) {
    if (!retryBatch) {
      status.textContent = selected.some(panel => ['unknown', 'manual', 'partial'].includes(getDelivery(panel)?.state))
        ? getLocalizedText('workspaceCheckPanels', 'Check the status on each selected window.')
        : getLocalizedText('workspaceAlreadySent', 'Already sent to the selected windows.');
      status.title = status.textContent;
    }
    return;
  }
  const preparing = retryBatch ? targetPanels : selected;
  if (preparing.some(panel => panel.nativeModeRequest || panel.freshChatReset) || !broadcastGate.tryAcquire()) return;

  activeBroadcastCancelled = false;
  if (batch) {
    lastWorkspaceSend = batch;
    lastSentDraft = { text: batch.rawText ?? effectiveText, attachments: [...attachments] };
    delete status.dataset.draftKey;
    if (!retryBatch) {
      batch.historyId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const directorSnapshot = {
        frame: workspaceDirectorState.frame || null,
        lighting: workspaceDirectorState.lighting || null,
        guard: Array.isArray(workspaceDirectorState.guard) ? [...workspaceDirectorState.guard] : [],
        custom: Array.isArray(workspaceDirectorState.custom) ? [...workspaceDirectorState.custom] : [],
        labels: getDirectorSummaryLabels(workspaceDirectorState)
      };
      for (const p of targetPanels) {
        p.lastHistoryBatchId = batch.historyId;
      }
      void workspaceBatchHistory?.recordBatchStart({
        id: batch.historyId,
        rawText: text,
        compiledText: effectiveText,
        variantPrompts: normalizedVariants,
        directorState: directorSnapshot,
        attachments,
        panels: targetPanels.map((p, idx) => ({
          panelId: p.id,
          providerId: p.providerId,
          instanceNumber: p.instanceNumber,
          label: getPanelLabel(p),
          chatgptEntryMode: normalizeChatgptEntryMode(p.chatgptEntryMode),
          panelPrompt: batch.panelTexts?.get(p.id)
            ?? (normalizedVariants ? normalizedVariants[idx % normalizedVariants.length] : effectiveText),
          state: 'working',
          conversationUrl: p.currentUrl || p.savedConversationUrl || ''
        }))
      });
    }
  } else {
    status.dataset.draftKey = draftKey;
  }

  if (isAutoStageEnabled()) {
    if (autoSubmit) {
      workspaceStageBeforeOptimizer = null;
      setWorkspaceStage('review');
    } else if (workspaceStageMode === 'compose') {
      workspaceStageBeforeOptimizer = null;
      setWorkspaceStage('balanced');
    }
  }

  updateWorkspaceComposer();
  try {
    status.className = 'send-status';
    status.textContent = getLocalizedText('workspaceWorking', 'Working…');
    status.title = status.textContent;
    if (batch && !retryBatch && !overrideAttachments) clearWorkspaceComposerFields();
    const requestId = createFillActionRequestId();
    // Do NOT yank focus back to #unified-input while iframes are actively staging attachments
    // and injecting text; stealing focus mid-delivery breaks execCommand/composer sync in Chromium.
    cancelUnifiedInputFocusRestoreAfterSend();
    await Promise.all(targetPanels.map(async (panel, targetIndex) => {
      const panelText = batch?.panelTexts?.get(panel.id)
        ?? (normalizedVariants ? normalizedVariants[targetIndex % normalizedVariants.length] : effectiveText);
      const tracked = WORKSPACE_WEB_PROVIDERS.includes(panel.providerId);
      const canAttach = supportsImageUpload(panel.providerId);

      // ChatGPT's /images/ studio page is an image-only canvas; whenever the batch includes
      // non-image document/file attachments (.xlsx, .pdf, .docx, .pptx, .zip, .csv, etc.),
      // automatically switch any /images-mode ChatGPT panel to regular "对话" (https://chatgpt.com/)
      // BEFORE registering workspaceDelivery (since forgetWorkspaceConversation clears stale deliveries!).
      if (!panel.freshChatFailure && canAttach && panel.providerId === 'chatgpt' && attachments.some(isDocumentAttachment)) {
        const activeFrameUrl = panel.currentUrl || panel.iframe?.getAttribute('src') || '';
        const onImagesRoute = normalizeChatgptEntryMode(panel.chatgptEntryMode) === 'images' ||
          /^https:\/\/chatgpt\.com\/images(?:\/|$|\?)/i.test(activeFrameUrl);
        if (onImagesRoute) {
          panel.chatgptEntryMode = 'chat';
          panel.pendingImagesSidebarActivate = false;
          syncPanelChatgptEntryControl(panel);
          forgetWorkspaceConversation(panel);
          scheduleWorkspaceSave();
          reloadPanelIframe(panel, 'https://chatgpt.com/');
        }
      }

      const livePrevious = workspaceDelivery.get(panel.id);
      const previous = livePrevious?.key === draftKey &&
        (livePrevious === getDelivery(panel) || livePrevious.action === 'fill') ? livePrevious : null;
      const workspace = tracked ? { action: autoSubmit ? 'submit' : 'fill' } : null;
      const delivery = {
        key: draftKey, text: panelText, requestId, action: autoSubmit ? 'submit' : 'fill',
        state: 'working', clicked: false, succeededIds: []
      };
      workspaceDelivery.set(panel.id, delivery);
      if (batch) batch.results.set(panel.id, delivery);
      panel.workspaceRequestId = requestId;

      try {
        if (panel.freshChatFailure) {
          delivery.state = 'failed';
          setWorkspacePanelStatus(panel, 'failed', panel.freshChatFailure);
          return;
        }

        if (attachments.length && !canAttach) {
          delivery.state = 'failed';
          setWorkspacePanelStatus(panel, 'failed', 'unsupported');
          return;
        }

        if (tracked && !panel.bridgeReady) {
          const readyBy = Date.now() + WORKSPACE_FRAME_READY_TIMEOUT_MS;
          while (!panel.bridgeReady && panel.state === 'loading' && !activeBroadcastCancelled &&
              panels.includes(panel) && Date.now() < readyBy) {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          if (activeBroadcastCancelled) {
            delivery.state = 'failed';
            setWorkspacePanelStatus(panel, 'failed', 'cancelled');
            return;
          }
          if (!panel.bridgeReady) {
            delivery.state = 'failed';
            setWorkspacePanelStatus(panel, 'failed', 'frame-unavailable');
            return;
          }
        }

        setWorkspacePanelStatus(panel, attachments.length ? 'uploading' : autoSubmit ? 'sending' : 'filling');
        const legacyAttachments = !tracked && attachments.length > 0;
        const remaining = legacyAttachments && previous?.state === 'failed'
          ? attachments.filter(item => !previous.succeededIds.includes(item.id)) : attachments;
        const isLegacyRetry = legacyAttachments && Boolean(previous);
        const result = await sendToPanel(panel, panelText, remaining, autoSubmit && !legacyAttachments,
          requestId, isLegacyRetry, getPanelActionResultTimeoutMs(countAttachmentKinds(attachments)) + (tracked ? 36000 + attachments.length * 8000 : 0), {
            isFillAction: legacyAttachments,
            waitForActionResult: Boolean(workspace || legacyAttachments),
            workspace,
            fallbackAttachments: isLegacyRetry ? attachments : null
          });

        if (workspaceDelivery.get(panel.id) !== delivery) return;
        delivery.succeededIds = result.succeededAttachmentIds || [];
        if (delivery.confirmed) {
          delivery.state = 'submitted';
        } else if (result.reason === 'cancelled') {
          delivery.state = delivery.clicked ? 'unknown' : 'failed';
        } else if (result.reason === 'submission-rejected') {
          delivery.state = 'failed';
        } else if (result.reason === 'submission-unconfirmed' || result.reason === 'submission-prompt-unconfirmed' ||
            (!result.ok && delivery.clicked)) {
          delivery.state = 'unknown';
        } else if (result.skipped || result.skippedAttachments?.length) {
          delivery.state = tracked ? 'failed' : 'partial';
        } else if (!result.ok) {
          delivery.state = 'failed';
        } else if (legacyAttachments && autoSubmit) {
          delivery.state = 'manual';
        } else if (!autoSubmit) {
          delivery.state = 'filled';
        } else {
          delivery.state = tracked ? 'submitted' : 'forwarded';
        }
        const reason = delivery.state === 'unknown'
          ? (result.reason === 'submission-prompt-unconfirmed' ? result.reason : 'submission-unconfirmed')
          : (!attachments.length && result.reason === 'preview-timeout' ? 'control-not-found' : result.reason);
        setWorkspacePanelStatus(panel, delivery.state, reason);
      } catch (error) {
        console.error('Window delivery failed:', error);
        delivery.state = delivery.confirmed ? 'submitted' : delivery.clicked ? 'unknown' : 'failed';
        setWorkspacePanelStatus(panel, delivery.state, delivery.confirmed ? '' : delivery.clicked ? 'submission-unconfirmed' : 'injection-error');
      } finally {
        if (panel.workspaceRequestId === requestId) panel.workspaceRequestId = null;
        if (batch?.historyId) {
          void workspaceBatchHistory?.updateBatchPanelSession(batch.historyId, panel.id, {
            state: delivery.state,
            conversationUrl: panel.currentUrl || panel.savedConversationUrl || ''
          });
        }
        if (batch) renderWorkspaceSendFeedback(batch);
      }
    }));

    if (batch) {
      if (batch.historyId && !activeBroadcastCancelled) {
        const snapshotBatchId = batch.historyId;
        const snapshotTargets = [...targetPanels];
        setTimeout(() => {
          void snapshotPanelOutputsToHistory(snapshotTargets, snapshotBatchId);
        }, 1600);
      }
      // Restore focus gently once delivery has settled if no modal/menu is open.
      if (!activeBroadcastCancelled) {
        focusUnifiedInput({ force: false });
      }
      return;
    }
    const complete = selected.filter(panel => ['submitted', 'forwarded'].includes(getDelivery(panel)?.state) && sameDraft(panel)).length;
    const filled = selected.filter(panel => getDelivery(panel)?.state === 'filled' && sameDraft(panel)).length;
    if (complete) rememberSnapshotPrompt(text);
    if (filled === selected.length) {
      status.textContent = getLocalizedText('workspaceAllFilled', 'Filled · $1', [String(filled)]);
      status.className = 'send-status success';
    } else {
      const states = selected.filter(sameDraft).map(panel => getDelivery(panel).state);
      const groups = [
        [complete, 'workspaceDeliveryComplete', 'Done · $1'],
        [filled, 'workspaceAllFilled', 'Filled · $1'],
        [states.filter(state => state === 'failed').length, 'workspaceFailedCount', 'Failed · $1'],
        [states.filter(state => state === 'unknown').length, 'workspaceUnconfirmedCount', 'Check · $1'],
        [states.filter(state => state === 'partial' || state === 'manual').length, 'workspaceManualCount', 'On page · $1']
      ];
      status.textContent = groups.filter(([count]) => count > 0).map(([count, key, fallback]) =>
        getLocalizedText(key, fallback, [String(count)])
      ).join('  ·  ') || getLocalizedText('workspaceCheckPanels', 'Check the status on each selected window.');
      status.className = 'send-status partial';
    }
    status.title = status.textContent;
  } finally {
    activeBroadcastCancelled = false;
    activeSendWaiters.clear();
    broadcastGate.release();
    updateWorkspaceComposer();
  }
}

export async function sendToPanel(
  panel,
  text,
  attachments = [],
  autoSubmit = true,
  requestId = null,
  isRetry = false,
  timeoutMs = 8000,
  options = {}
) {
  if (!panel.iframe || !panel.iframe.contentWindow) {
    return {
      ok: false,
      panelId: panel.id,
      provider: panel.providerId,
      reason: 'control-not-found',
      succeededImageIds: [],
      succeededAttachmentIds: []
    };
  }

  const isFillAction = options.isFillAction === true;
  const workspace = options.workspace;
  const waitForActionResult = options.waitForActionResult === true;
  const fallbackAttachments = Array.isArray(options.fallbackAttachments) && options.fallbackAttachments.length > 0
    ? options.fallbackAttachments
    : (Array.isArray(options.fallbackImages) && options.fallbackImages.length > 0
      ? options.fallbackImages
      : null);
  const expectedAttachmentIds = (fallbackAttachments || attachments).map(att => att.id).filter(Boolean);
  const includeAttachmentProtocol = attachments.length > 0 || Boolean(fallbackAttachments);

  const waiter = waitForActionResult
    ? createPanelActionResultWaiter({
      target: window,
      panel,
      requestId,
      expectedImageIds: expectedAttachmentIds,
      ...(includeAttachmentProtocol ? { expectedAttachmentIds } : {}),
      action: workspace?.action || 'fill',
      timeoutMs
    })
    : null;

  try {
    const messageType = workspace ? WORKSPACE_DELIVER : determinePanelMessageType({ isFillAction });

    const attachmentsPayload = attachments.map(serializeAttachmentForMessage);
    const imagesPayload = workspace ? [] : serializeLegacyImagesForMessage(attachments);

    const fallbackAttachmentsPayload = waitForActionResult && fallbackAttachments
      ? fallbackAttachments.map(serializeAttachmentForMessage)
      : null;
    const fallbackImagesPayload = waitForActionResult && fallbackAttachments
      ? serializeLegacyImagesForMessage(fallbackAttachments)
      : null;

    postToPanelFrame(panel, {
      type: messageType,
      text,
      images: imagesPayload,
      ...(includeAttachmentProtocol ? { attachments: attachmentsPayload } : {}),
      ...(fallbackImagesPayload && fallbackImagesPayload.length > 0
        ? { fallbackImages: fallbackImagesPayload }
        : {}),
      ...(fallbackAttachmentsPayload ? { fallbackAttachments: fallbackAttachmentsPayload } : {}),
      autoSubmit,
      requestId,
      action: workspace?.action || (waitForActionResult ? 'fill' : undefined),
      ...(workspace ? { deadline: Date.now() + timeoutMs - 1500 } : {}),
      retry: waitForActionResult ? isRetry : undefined,
      providerMode: getPanelProviderMode(panel),
      context: 'multi-panel'
    });

    if (waiter) {
      waiter.panelId = panel.id;
      activeSendWaiters.add(waiter);
      try {
        return await waiter.promise;
      } finally {
        activeSendWaiters.delete(waiter);
      }
    }

    return {
      ok: true,
      panelId: panel.id,
      provider: panel.providerId,
      succeededImageIds: expectedAttachmentIds,
      ...(includeAttachmentProtocol ? { succeededAttachmentIds: expectedAttachmentIds } : {})
    };
  } catch (error) {
    console.error(`Error sending to ${panel.providerId}:`, error);
    waiter?.cancel('injection-error');
    return waiter
      ? await waiter.promise
      : {
        ok: false,
        panelId: panel.id,
        provider: panel.providerId,
        reason: 'injection-error',
        succeededImageIds: [],
        ...(includeAttachmentProtocol ? { succeededAttachmentIds: [] } : {})
      };
  }
}

function clearWorkspaceComposerFields() {
  document.getElementById('unified-input').value = '';
  clearPromptAutocomplete();
  resizeTextarea();
  clearAllAttachments();
}

function clearSharedDraft() {
  // Old attachment reads can finish after the user starts a new draft.
  attachmentGeneration += 1;
  pendingAttachments = 0;
  attachmentQueue = Promise.resolve();
  workspaceDelivery.clear();
  lastWorkspaceSend = null;
  lastSentDraft = null;
  clearWorkspaceSendStatus(document.getElementById('send-status'));
  clearWorkspaceComposerFields();
}

// Clear the shared draft and each panel's input.
function clearAllInputs() {
  if (broadcastGate.isActive() || pendingAttachments > 0) return;
  clearSharedDraft();

  // Send clear message to all panels
  panels.forEach(panel => {
    if (panel.iframe && panel.iframe.contentWindow) {
      postToPanelFrame(panel, {
        type: 'CLEAR_INPUT',
        clearImages: true,
        providerMode: getPanelProviderMode(panel),
        context: 'multi-panel'
      });
    }
  });
  showToast(getLocalizedText('workspaceInputsCleared', 'Inputs cleared'));
}

// ===== Share Snapshot =====

// Prompt shown above the shared panels: the last one PrismCanvas sent or filled.
let lastSnapshotPrompt = '';
let currentSnapshot = null;
let isCapturingSnapshot = false;
// Captures behind the open dialog, by mode; title edits re-compose these.
const snapshotCaptures = new Map();
let snapshotMode = SNAPSHOT_MODES.FULL;
// Mode the dialog opens in: the last one picked, kept across sessions.
let preferredSnapshotMode = SNAPSHOT_MODES.FULL;
let preferredSnapshotModePromise = null;
let isPreferredSnapshotModeChosen = false;
const SNAPSHOT_MODE_STORAGE_KEY = 'shareSnapshotMode';
// Captures started before giving up on a window that keeps changing size.
const SNAPSHOT_LAYOUT_ATTEMPTS = 3;
// Tab sharing from an earlier snapshot, kept so Chrome asks only once.
let keptSnapshotSource = null;
let snapshotAbortController = null;
// Where the pointer was last seen, so a tab-sharing capture knows whether
// Chrome may draw it into the frames.
const pointerTracker = createPointerTracker();
let lastSnapshotProgress = null;
let snapshotRenderTimer = null;
let snapshotRenderSequence = 0;
// Latest render of the share image, which exports wait for.
let snapshotRender = Promise.resolve();
let snapshotWordmarkPromise = null;
let snapshotHint = '';
let currentTabIdPromise = null;
const SNAPSHOT_TITLE_RENDER_DELAY_MS = 250;
// Set once captureVisibleTab worked in this tab. The activeTab grant then
// lasts for the life of the page, so the shortcut tip is no longer needed.
const SNAPSHOT_VISIBLE_TAB_FLAG = 'prismcanvas.snapshotVisibleTabCaptured';

function rememberSnapshotPrompt(text) {
  if (typeof text === 'string' && text.trim()) {
    lastSnapshotPrompt = text;
  }
}

function getSnapshotPrompt() {
  return lastSnapshotPrompt || document.getElementById('unified-input')?.value || '';
}

/** Resolves with the mode picked last, read from storage the first time. */
function loadPreferredSnapshotMode() {
  if (!preferredSnapshotModePromise) {
    preferredSnapshotModePromise = (chrome?.storage?.local
      ? chrome.storage.local.get(SNAPSHOT_MODE_STORAGE_KEY)
      : Promise.resolve({})
    )
      .then(result => {
        const mode = result?.[SNAPSHOT_MODE_STORAGE_KEY];
        // A mode picked on this page meanwhile wins over the stored one.
        if (!isPreferredSnapshotModeChosen && Object.values(SNAPSHOT_MODES).includes(mode)) {
          preferredSnapshotMode = mode;
        }
      })
      .catch(error => {
        console.warn('[Multi-Panel] Failed to load the snapshot mode:', error);
      });
  }
  return preferredSnapshotModePromise.then(() => preferredSnapshotMode);
}

function savePreferredSnapshotMode(mode) {
  isPreferredSnapshotModeChosen = true;
  if (mode === preferredSnapshotMode) return;
  preferredSnapshotMode = mode;
  chrome?.storage?.local?.set({ [SNAPSHOT_MODE_STORAGE_KEY]: mode }).catch(error => {
    console.warn('[Multi-Panel] Failed to save the snapshot mode:', error);
  });
}

function updateShareStreamStatus() {
  const status = document.getElementById('share-stream-status');
  if (status) status.hidden = !keptSnapshotSource?.isActive();
}

/** Sharing ended: from Stop, Chrome's own bar, or the shared tab going away. */
function handleSnapshotSharingEnded() {
  if (keptSnapshotSource && !keptSnapshotSource.isActive()) {
    keptSnapshotSource = null;
  }
  updateShareStreamStatus();
}

function stopSnapshotSharing() {
  keptSnapshotSource?.close();
  keptSnapshotSource = null;
  updateShareStreamStatus();
}

/**
 * Silent capture when this tab has the activeTab grant; otherwise the kept
 * tab sharing, or a new one that is then kept.
 */
async function openSnapshotSource() {
  const opened = await openTabCaptureSource({
    tabId: await getCurrentTabId(),
    keptSource: keptSnapshotSource,
    onEnded: handleSnapshotSharingEnded
  });
  if (opened.source.kind === TAB_CAPTURE_KINDS.DISPLAY_MEDIA) {
    keptSnapshotSource = opened.source;
  } else if (keptSnapshotSource) {
    // The grant lasts for the life of the page: sharing is no longer needed.
    stopSnapshotSharing();
  }
  updateShareStreamStatus();
  return opened;
}

function isStaleSnapshotSourceError(error) {
  return error instanceof TabCaptureError
    && (error.code === TAB_CAPTURE_ERRORS.ENDED || error.code === TAB_CAPTURE_ERRORS.WRONG_SURFACE);
}

/** Opens the capture source and gets it ready for a run. */
async function startSnapshotSource() {
  let opened = await openSnapshotSource();
  if (!opened.reused) return opened;
  try {
    await opened.source.start();
  } catch (error) {
    if (!isStaleSnapshotSourceError(error)) throw error;
    // Sharing ended since the last snapshot: ask again.
    stopSnapshotSharing();
    opened = await openSnapshotSource();
  }
  return opened;
}

function getCurrentTabId() {
  if (!currentTabIdPromise) {
    currentTabIdPromise = typeof chrome?.tabs?.getCurrent === 'function'
      ? Promise.resolve(chrome.tabs.getCurrent()).then(tab => tab?.id ?? null).catch(() => null)
      : Promise.resolve(null);
  }
  return currentTabIdPromise;
}

function getSnapshotWordmark() {
  return Promise.resolve(null);
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not encode the snapshot as PNG'));
      }
    }, 'image/png');
  });
}

function getSnapshotTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function getSnapshotPanels() {
  return panels.map(panel => ({
    id: panel.id,
    name: getPanelLabel(panel),
    iframe: panel.iframe,
    targetOrigins: getProviderFrameOrigins(panel.providerId),
    element: document.getElementById(panel.id),
    snapshotStitch: getProviderDescriptor(panel.providerId)?.capabilities?.snapshotStitch !== false
  })).filter(panel => panel.element && panel.iframe);
}

function isShareModalOpen() {
  const modal = document.getElementById('share-modal');
  return Boolean(modal) && modal.style.display !== 'none';
}

function releaseSnapshotCapture(capture) {
  if (!capture?.content) return;
  if (typeof capture.content.close === 'function') {
    capture.content.close();
  } else {
    // Free the stitched canvas right away; it can be large.
    capture.content.width = 0;
    capture.content.height = 0;
  }
}

function clearSnapshotCaptures() {
  snapshotCaptures.forEach(releaseSnapshotCapture);
  snapshotCaptures.clear();
}

function setSnapshotCapture(mode, capture, { replaceAll = false } = {}) {
  if (replaceAll) {
    clearSnapshotCaptures();
  } else {
    releaseSnapshotCapture(snapshotCaptures.get(mode));
  }
  snapshotCaptures.set(mode, capture);
}

function updateSnapshotProgress(progress) {
  const text = document.getElementById('snapshot-progress-text');
  const bar = document.getElementById('snapshot-progress-bar');
  if (!text || !bar) return;
  lastSnapshotProgress = progress;
  if (!progress) {
    text.textContent = t('shareProgressPreparing');
    bar.removeAttribute('value');
    return;
  }
  const total = Math.max(progress.step, progress.total);
  text.textContent = t('shareProgressStep', [String(progress.step), String(total)]);
  bar.max = total;
  bar.value = progress.step;
}

/** Asks the user to keep the pointer still while a frame waits for it. */
function showSnapshotPointerWait(waiting) {
  const text = document.getElementById('snapshot-progress-text');
  if (!text) return;
  if (waiting) {
    text.textContent = t('shareProgressHoldPointer');
  } else {
    updateSnapshotProgress(lastSnapshotProgress);
  }
}

function setSnapshotBusy(busy) {
  document.body.classList.toggle('snapshot-capturing', busy);
  const shareBtn = document.getElementById('share-snapshot-btn');
  if (shareBtn) shareBtn.disabled = busy;
  document.querySelectorAll('.share-mode-btn, #share-download-btn, #share-copy-btn, #share-title-input')
    .forEach(element => {
      element.disabled = busy;
    });
  const progress = document.getElementById('snapshot-progress');
  if (progress) progress.hidden = !busy;
  if (busy) updateSnapshotProgress(null);
}

function updateShareModeButtons() {
  document.querySelectorAll('.share-mode-btn').forEach(button => {
    button.setAttribute('aria-checked', String(button.dataset.mode === snapshotMode));
  });
}

async function updateSnapshotHint({ source, fallbackReason }) {
  if (source.kind === TAB_CAPTURE_KINDS.VISIBLE_TAB) {
    sessionStorage.setItem(SNAPSHOT_VISIBLE_TAB_FLAG, '1');
    snapshotHint = '';
    return;
  }
  snapshotHint = '';
  if (fallbackReason !== TAB_CAPTURE_ERRORS.PERMISSION || sessionStorage.getItem(SNAPSHOT_VISIBLE_TAB_FLAG)) {
    return;
  }
  // The toolbar icon and its shortcut do nothing while the setting is off.
  if ((await getSetting('keyboardShortcutEnabled')) === false) {
    return;
  }
  let shortcut = '';
  try {
    shortcut = getExecuteActionShortcut(await chrome.commands.getAll());
  } catch (error) {
    // Without the commands API, point at the toolbar icon instead
  }
  snapshotHint = shortcut ? t('shareShortcutHint', [shortcut]) : t('shareToolbarHint');
}

// Names the panels whose answer is not shown whole, both in the dialog and in the image.
function getSnapshotCutNotes(capture) {
  const locale = getSnapshotLocale();
  const notes = [];
  if (capture.truncated.length) {
    notes.push(t('shareTruncatedNote', [formatProviderList(capture.truncated, locale)]));
  }
  if (capture.interrupted.length) {
    notes.push(t('shareInterruptedNote', [formatProviderList(capture.interrupted, locale)]));
  }
  return notes;
}

function updateShareNotes() {
  const hint = document.getElementById('share-capture-hint');
  const hintText = document.getElementById('share-capture-hint-text');
  if (hint && hintText) {
    hintText.textContent = snapshotHint;
    hint.hidden = !snapshotHint;
  }

  const notes = document.getElementById('share-capture-notes');
  const capture = snapshotCaptures.get(snapshotMode);
  if (!notes) return;
  const lines = [];
  if (capture?.outOfView.length) {
    lines.push(t('shareOutOfViewNote', [formatProviderList(capture.outOfView, getSnapshotLocale())]));
  }
  if (capture?.currentViewOnly.length) {
    lines.push(t('shareCurrentViewOnly', [formatProviderList(capture.currentViewOnly, getSnapshotLocale())]));
  }
  if (capture) {
    lines.push(...getSnapshotCutNotes(capture));
  }
  notes.textContent = lines.join('\n');
  notes.hidden = lines.length === 0;
}

function getSnapshotLocale() {
  return toLanguageTag(getTranslationLocale());
}

function setCurrentSnapshot(blob) {
  const fileName = currentSnapshot?.fileName || getSnapshotFileName(new Date());
  releaseCurrentSnapshot();
  currentSnapshot = { blob, url: URL.createObjectURL(blob), fileName };
  document.getElementById('share-preview').src = currentSnapshot.url;
}

async function renderSnapshot() {
  const capture = snapshotCaptures.get(snapshotMode);
  if (!capture) return;
  const sequence = ++snapshotRenderSequence;
  const wordmark = capture.showWatermark ? await getSnapshotWordmark() : null;
  const locale = getSnapshotLocale();
  const names = capture.names;
  const canvas = document.createElement('canvas');
  composeSnapshot(canvas, {
    content: capture.content,
    scale: capture.scale,
    title: document.getElementById('share-title-input')?.value || '',
    theme: capture.theme,
    showWatermark: capture.showWatermark,
    wordmark,
    labelText: t('shareSnapshotPromptLabel'),
    sublineText: formatSnapshotSubline({
      providersText: names.length ? t('shareSnapshotSubline', [formatProviderList(names, locale)]) : '',
      date: capture.date,
      locale
    }),
    // The image has room for one line.
    noteText: getSnapshotCutNotes(capture).join(' · ')
  });
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;
  // A newer render (e.g. the next keystroke) wins.
  if (sequence !== snapshotRenderSequence) return;
  setCurrentSnapshot(blob);
  updateShareNotes();
}

/** Renders the share image now, instead of any render still scheduled. */
function startSnapshotRender() {
  clearTimeout(snapshotRenderTimer);
  snapshotRenderTimer = null;
  snapshotRender = renderSnapshot();
  return snapshotRender;
}

function scheduleSnapshotRender() {
  clearTimeout(snapshotRenderTimer);
  snapshotRenderTimer = setTimeout(() => {
    startSnapshotRender().catch(error => {
      console.warn('[Multi-Panel] Failed to update the snapshot:', error);
      showToast(t('shareCaptureFailed'));
    });
  }, SNAPSHOT_TITLE_RENDER_DELAY_MS);
}

/**
 * The share image as the dialog stands, e.g. with a title edit still waiting
 * for its render; null when the dialog was closed meanwhile. Rejects when
 * the latest render failed, rather than giving an older image.
 */
async function getUpToDateSnapshot() {
  if (snapshotRenderTimer !== null) {
    startSnapshotRender();
  }
  for (;;) {
    const render = snapshotRender;
    try {
      await render;
    } catch (error) {
      if (render === snapshotRender) throw error;
    }
    if (render === snapshotRender) return currentSnapshot;
  }
}

function releaseCurrentSnapshot() {
  if (currentSnapshot) {
    URL.revokeObjectURL(currentSnapshot.url);
    currentSnapshot = null;
  }
}

function openShareModal() {
  document.getElementById('share-modal').style.display = 'flex';
  updateShareModeButtons();
  updateShareStreamStatus();
}

/** Focus for the dialog once its buttons are enabled again. */
function focusShareModal({ wasOpen }) {
  if (!isShareModalOpen()) return;
  const modal = document.getElementById('share-modal');
  if (!wasOpen) {
    document.getElementById('share-copy-btn')?.focus();
  } else if (!modal.contains(document.activeElement)) {
    // The mode button that started the capture was disabled meanwhile.
    modal.querySelector('.share-mode-btn[aria-checked="true"]')?.focus();
  }
}

function closeShareModal() {
  const modal = document.getElementById('share-modal');
  if (!modal || modal.style.display === 'none') return;
  if (isCapturingSnapshot) return;
  modal.style.display = 'none';
  clearTimeout(snapshotRenderTimer);
  snapshotRenderTimer = null;
  snapshotRenderSequence += 1;
  document.getElementById('share-preview').removeAttribute('src');
  releaseCurrentSnapshot();
  clearSnapshotCaptures();
  snapshotHint = '';
  snapshotMode = preferredSnapshotMode;
}

function getCaptureErrorMessage(error) {
  if (error instanceof SnapshotCancelledError) return t('shareCaptureCancelled');
  if (error instanceof SnapshotLayoutChangedError) return t('shareCaptureLayoutChanged');
  if (error instanceof TabCaptureError) {
    if (error.code === TAB_CAPTURE_ERRORS.CANCELLED) return t('shareCaptureCancelled');
    if (error.code === TAB_CAPTURE_ERRORS.WRONG_SURFACE) return t('shareCaptureWrongSurface');
    if (error.code === TAB_CAPTURE_ERRORS.TAB_HIDDEN) return t('shareCaptureTabHidden');
  }
  return t('shareCaptureFailed');
}

function isSnapshotCancellation(error) {
  return error instanceof SnapshotCancelledError || error?.code === TAB_CAPTURE_ERRORS.CANCELLED;
}

/**
 * Captures the comparison in `mode` and shows it in the share dialog.
 * Must run straight from a user gesture: without the activeTab grant the
 * capture falls back to the Screen Capture API, which needs that gesture.
 * @param {string} mode - A SNAPSHOT_MODES value.
 * @param {object} [options]
 * @param {boolean} [options.refresh] - Drop the captures of other modes.
 */
async function captureSnapshot(mode, { refresh = false } = {}) {
  if (isCapturingSnapshot) return;
  isCapturingSnapshot = true;
  const controller = new AbortController();
  snapshotAbortController = controller;
  const wasOpen = isShareModalOpen();
  setSnapshotBusy(true);
  let source = null;
  let pointerGuard = null;
  try {
    const opened = await startSnapshotSource();
    source = opened.source;
    await updateSnapshotHint(opened);
    const hideCursor = source.kind === TAB_CAPTURE_KINDS.DISPLAY_MEDIA;
    document.documentElement.classList.toggle('snapshot-hide-cursor', hideCursor);
    const grid = document.getElementById('panel-grid');
    // CSS cannot hide the pointer from tab sharing: shield the panels and
    // take each frame once Chrome has stopped drawing it.
    pointerGuard = hideCursor
      ? createPointerGuard({ area: grid, tracker: pointerTracker, onWaitChange: showSnapshotPointerWait })
      : null;

    const theme = getSnapshotTheme();
    const showWatermark = (await getSetting('shareWatermarkEnabled')) !== false;
    const options = {
      source,
      grid,
      panels: getSnapshotPanels(),
      prompt: getSnapshotPrompt(),
      hideCursor,
      beforeGrab: (signal) => pointerGuard?.waitUntilStill(signal),
      signal: controller.signal,
      onProgress: updateSnapshotProgress
    };
    const capture = () => (mode === SNAPSHOT_MODES.FULL
      ? captureFullAnswers({
        ...options,
        // Room for the frame, with the longest headline the title can take.
        getChromeHeight: (scale) => getSnapshotFrameChromeHeight({
          contentWidth: Math.round(grid.getBoundingClientRect().width * scale),
          scale,
          theme,
          showWatermark,
          titleLineCount: SNAPSHOT_MAX_PROMPT_LINES,
          hasSubline: true,
          sublineLineCount: SNAPSHOT_MAX_SUBLINE_LINES,
          hasNote: true
        })
      })
      : captureCurrentView(options));
    let result = null;
    for (let attempt = 1; !result; attempt += 1) {
      try {
        result = await capture();
      } catch (error) {
        if (!(error instanceof SnapshotLayoutChangedError) || attempt >= SNAPSHOT_LAYOUT_ATTEMPTS) {
          throw error;
        }
        // The panels moved or changed size under the capture: measure them again.
        console.info('[Multi-Panel] Layout changed during the snapshot, starting over');
      }
    }
    console.info('[Multi-Panel] Snapshot alignment:', JSON.stringify(result.alignment));

    setSnapshotCapture(mode, { ...result, theme, showWatermark, date: new Date() }, { replaceAll: refresh || !wasOpen });
    snapshotMode = mode;
    savePreferredSnapshotMode(mode);
    if (!wasOpen) {
      document.getElementById('share-title-input').value = normalizePromptText(getSnapshotPrompt());
    }
    await startSnapshotRender();
    openShareModal();
  } catch (error) {
    if (isSnapshotCancellation(error)) {
      console.info('[Multi-Panel] Snapshot cancelled');
    } else {
      console.warn('[Multi-Panel] Failed to create snapshot:', error);
    }
    showToast(getCaptureErrorMessage(error));
  } finally {
    document.documentElement.classList.remove('snapshot-hide-cursor');
    pointerGuard?.dispose();
    if (source && source === keptSnapshotSource) {
      // Paused until the next snapshot.
      source.stop().catch(error => console.warn('[Multi-Panel] Failed to pause tab sharing:', error));
    } else {
      source?.close();
    }
    updateShareStreamStatus();
    snapshotAbortController = null;
    isCapturingSnapshot = false;
    setSnapshotBusy(false);
    updateShareModeButtons();
    focusShareModal({ wasOpen });
  }
}

function cancelSnapshotCapture() {
  snapshotAbortController?.abort();
}

async function shareComparisonSnapshot() {
  return captureSnapshot(await loadPreferredSnapshotMode(), { refresh: true });
}

function selectSnapshotMode(mode) {
  if (isCapturingSnapshot || !Object.values(SNAPSHOT_MODES).includes(mode)) return;
  if (snapshotCaptures.has(mode)) {
    if (mode !== snapshotMode) {
      snapshotMode = mode;
      savePreferredSnapshotMode(mode);
      updateShareModeButtons();
      startSnapshotRender().catch(error => console.warn('[Multi-Panel] Failed to show the snapshot:', error));
    }
    return;
  }
  captureSnapshot(mode);
}

/** The toolbar icon, its shortcut or the context menu was used on this page. */
async function handleShareSnapshotRequest(payload = {}) {
  if (payload.tabId !== await getCurrentTabId() || isCapturingSnapshot) {
    return;
  }
  captureSnapshot(isShareModalOpen() ? snapshotMode : await loadPreferredSnapshotMode(), { refresh: true });
}

async function downloadCurrentSnapshot() {
  if (!currentSnapshot) return;
  let snapshot;
  try {
    snapshot = await getUpToDateSnapshot();
  } catch (error) {
    console.warn('[Multi-Panel] Failed to update the snapshot:', error);
    showToast(t('shareCaptureFailed'));
    return;
  }
  if (!snapshot) return;
  const link = document.createElement('a');
  link.href = snapshot.url;
  link.download = snapshot.fileName;
  link.click();
}

async function copyCurrentSnapshot() {
  if (!currentSnapshot) return;
  try {
    // Written right away, while the click still allows it; the image follows
    // once a pending title edit is drawn.
    const blob = getUpToDateSnapshot().then((snapshot) => {
      if (!snapshot) throw new Error('The share dialog was closed');
      return snapshot.blob;
    });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showToast(t('shareCopied'));
  } catch (error) {
    console.warn('[Multi-Panel] Failed to copy snapshot:', error);
    showToast(t('shareCopyFailed'));
  }
}

function setupShareSnapshot() {
  const modal = document.getElementById('share-modal');
  document.getElementById('share-snapshot-btn')?.addEventListener('click', shareComparisonSnapshot);
  document.getElementById('close-share-modal')?.addEventListener('click', closeShareModal);
  document.getElementById('share-download-btn')?.addEventListener('click', downloadCurrentSnapshot);
  document.getElementById('share-copy-btn')?.addEventListener('click', copyCurrentSnapshot);
  document.getElementById('snapshot-cancel-btn')?.addEventListener('click', cancelSnapshotCapture);
  document.getElementById('share-stream-stop')?.addEventListener('click', () => {
    stopSnapshotSharing();
    document.getElementById('share-copy-btn')?.focus();
  });
  // Tab sharing ends with the page.
  window.addEventListener('pagehide', stopSnapshotSharing);
  document.getElementById('share-title-input')?.addEventListener('input', scheduleSnapshotRender);
  document.querySelectorAll('.share-mode-btn').forEach(button => {
    button.addEventListener('click', () => selectSnapshotMode(button.dataset.mode));
  });
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeShareModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (isCapturingSnapshot) {
      cancelSnapshotCapture();
    } else {
      closeShareModal();
    }
  });
  // Resolve early so the first shortcut press is matched without delay.
  getCurrentTabId();
  loadPreferredSnapshotMode().then(mode => {
    if (!isShareModalOpen()) snapshotMode = mode;
  });
}

// ===== Attachment Management (Images + Documents) =====

function showAttachmentValidationError(file, validationResult) {
  const fileName = file?.name || 'file';
  switch (validationResult?.errorCode) {
    case 'image-too-large':
      showToast('Image size must be less than 25MB');
      break;
    case 'document-too-large':
      showToast(getLocalizedText('msgDocumentTooLarge', 'Document size must be less than 50MB'));
      break;
    case 'total-size-exceeded':
      showToast(
        getLocalizedText('msgAttachmentTotalSizeExceeded', 'Total attachment size cannot exceed 100MB')
      );
      break;
    case 'max-count':
      showToast(
        getLocalizedText('msgAttachmentMaxCount', 'Maximum $1 attachments allowed', [
          String(MAX_ATTACHMENT_COUNT)
        ])
      );
      break;
    case 'max-document-count':
      showToast(
        getLocalizedText('msgDocumentMaxCount', 'Maximum $1 documents allowed', [
          String(MAX_DOCUMENT_COUNT)
        ])
      );
      break;
    case 'invalid-file-content':
      showToast(
        getLocalizedText(
          'msgAttachmentInvalidContent',
          'File content does not match its format: $1',
          [fileName]
        )
      );
      break;
    default:
      showToast(
        getLocalizedText('msgAttachmentUnsupportedType', 'Unsupported file type: $1', [fileName])
      );
      break;
  }
}

function normalizeAttachmentFileName(rawName) {
  if (typeof rawName !== 'string') return '';
  // Normalize macOS APFS NFD Unicode to NFC and collapse macOS screenshot narrow no-break spaces (\u202F)
  return rawName
    .normalize('NFC')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectImageMagicFormat(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mimeType: 'image/png', ext: '.png' };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: '.jpg' };
  }
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mimeType: 'image/webp', ext: '.webp' };
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { mimeType: 'image/gif', ext: '.gif' };
  }
  return null;
}

async function transcodeBlobToPngDataUrl(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bmp, 0, 0);
        const pngDataUrl = canvas.toDataURL('image/png');
        if (pngDataUrl && pngDataUrl.startsWith('data:image/png;base64,')) {
          return pngDataUrl;
        }
      } finally {
        bmp.close?.();
      }
    } catch {
      // Fall through to HTMLImageElement decode attempt
    }
  }
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode-failed'));
      el.src = objUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function replaceFileExt(name, newExt) {
  const clean = normalizeAttachmentFileName(name);
  if (!clean) return '';
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? `${clean.slice(0, dot)}${newExt}` : `${clean}${newExt}`;
}

function resolveUniqueAttachmentName(rawName, ext, existingItems = uploadedAttachments) {
  const used = new Set((existingItems || []).map(item => normalizeAttachmentFileName(item?.name || '').toLowerCase()));
  const fallbackExt = ext || '.png';
  const trimmed = normalizeAttachmentFileName(rawName);
  const isGenericPaste = !trimmed || /^image\.(?:png|jpe?g|webp|gif|tiff?|bmp|heic|heif)$/i.test(trimmed);
  if (isGenericPaste) {
    let idx = 1;
    while (used.has(`ref-${idx}${fallbackExt}`.toLowerCase())) idx += 1;
    return `ref-${idx}${fallbackExt}`;
  }
  if (!used.has(trimmed.toLowerCase())) {
    return trimmed;
  }
  const dot = trimmed.lastIndexOf('.');
  const stem = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const suffix = dot > 0 ? trimmed.slice(dot) : fallbackExt;
  let idx = 2;
  while (used.has(`${stem}_${idx}${suffix}`.toLowerCase())) idx += 1;
  return `${stem}_${idx}${suffix}`;
}

function queueAttachments(files) {
  if (files.length === 0 || broadcastGate.isActive()) return;
  if (workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  }
  const generation = attachmentGeneration;
  pendingAttachments += files.length;
  updateWorkspaceComposer();
  renderAttachmentPreviews();
  attachmentQueue = attachmentQueue.then(async () => {
    for (const file of files) {
      if (generation !== attachmentGeneration) break;
      try {
        await addAttachment(file, generation);
      } finally {
        if (generation === attachmentGeneration) {
          pendingAttachments -= 1;
          updateWorkspaceComposer();
          renderAttachmentPreviews();
        }
      }
    }
  });
}

async function addAttachment(file, generation) {
  try {
    const validation = await validateAttachmentFile(file, uploadedAttachments);
    if (generation !== attachmentGeneration) return false;
    if (!validation.ok) {
      showAttachmentValidationError(file, validation);
      return false;
    }

    const attachmentId = Date.now().toString() + '_' + Math.random().toString(36).slice(2, 11);

    if (validation.kind === 'image') {
      // Inspect real magic bytes & transcode macOS non-web formats (TIFF / HEIC / HEIF / BMP) to PNG
      // so ChatGPT's /backend-api/files uploader never rejects mismatched or Apple-native formats!
      const headerBuf = await file.slice(0, 16).arrayBuffer().catch(() => null);
      const magic = headerBuf ? detectImageMagicFormat(new Uint8Array(headerBuf)) : null;
      const needsTranscode = !magic && (
        /^image\/(?:tiff|x-tiff|bmp|x-ms-bmp|heic|heif)$/i.test(validation.mimeType || '') ||
        /^\.(?:tiff?|bmp|heic|heif)$/i.test(validation.ext || '')
      );

      let finalMime = magic ? magic.mimeType : validation.mimeType;
      let finalExt = magic
        ? (magic.mimeType === 'image/jpeg' && validation.ext === '.jpeg' ? '.jpeg' : magic.ext)
        : (validation.ext || (validation.mimeType === 'image/jpeg' ? '.jpg' : validation.mimeType === 'image/webp' ? '.webp' : '.png'));
      let finalRawName = normalizeAttachmentFileName(file.name);
      let dataUrl = '';
      let finalSize = validation.size;

      if (needsTranscode) {
        try {
          dataUrl = await transcodeBlobToPngDataUrl(file);
          finalMime = 'image/png';
          finalExt = '.png';
          if (finalRawName) finalRawName = replaceFileExt(finalRawName, '.png');
          finalSize = Math.round((dataUrl.length * 3) / 4);
        } catch {
          showToast('当前浏览器无法直接解码该 Mac HEIC/TIFF 图片，请先转为 PNG/JPG 或直接截图粘贴');
          return false;
        }
      } else {
        const imageBlob = file.type === finalMime ? file : file.slice(0, file.size, finalMime);
        dataUrl = await fileToDataUrl(imageBlob);
        if (magic && finalRawName) {
          const curExt = finalRawName.slice(finalRawName.lastIndexOf('.')).toLowerCase();
          if (curExt && curExt !== finalExt && !(magic.mimeType === 'image/jpeg' && (curExt === '.jpg' || curExt === '.jpeg'))) {
            finalRawName = replaceFileExt(finalRawName, finalExt);
          }
        }
      }

      if (generation !== attachmentGeneration) return false;
      uploadedAttachments.push({
        id: attachmentId,
        kind: 'image',
        name: resolveUniqueAttachmentName(finalRawName, finalExt, uploadedAttachments),
        type: finalMime,
        ext: finalExt,
        size: finalSize,
        dataUrl,
        originalDataUrl: dataUrl,
        role: 'none',
        annotated: false,
        paddedRatio: 'orig'
      });
    } else {
      uploadedAttachments.push({
        id: attachmentId,
        kind: 'document',
        name: resolveUniqueAttachmentName(file.name, validation.ext || '.txt', uploadedAttachments),
        type: validation.mimeType,
        ext: validation.ext,
        size: validation.size,
        isPlainText: validation.isPlainText,
        badge: validation.badge,
        badgeTone: validation.badgeTone,
        bytes: validation.bytes,
        ...(typeof validation.textContent === 'string'
          ? { textContent: validation.textContent }
          : {})
      });
    }

    updateWorkspaceComposer();
    renderAttachmentPreviews();
    return true;
  } catch (error) {
    if (generation !== attachmentGeneration) return false;
    console.error('Error adding attachment:', error);
    showToast('Failed to add attachment');
    return false;
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function removeAttachment(attachmentId) {
  if (broadcastGate.isActive()) return;
  uploadedAttachments = uploadedAttachments.filter(att => att.id !== attachmentId);
  updateWorkspaceComposer();
  renderAttachmentPreviews();
}

function clearAllAttachments() {
  uploadedAttachments = [];
  updateWorkspaceComposer();
  renderAttachmentPreviews();
}

function reorderAttachment(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId || broadcastGate.isActive()) return;
  const fromIdx = uploadedAttachments.findIndex(item => item.id === sourceId);
  const toIdx = uploadedAttachments.findIndex(item => item.id === targetId);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = uploadedAttachments.splice(fromIdx, 1);
  uploadedAttachments.splice(toIdx, 0, moved);
  updateWorkspaceComposer();
  renderAttachmentPreviews();
}

function renderAttachmentPreviews() {
  const container = document.getElementById('image-preview-container');
  if (!container) {
    return;
  }
  // Build nodes instead of markup: the extension CSP blocks inline handlers,
  // and file names must never be parsed as HTML.
  let imagePos = 0;
  const nodes = uploadedAttachments.map((attachment) => {
    if (isDocumentAttachment(attachment)) {
      return createDocumentPreviewChip(attachment);
    }
    imagePos += 1;
    return createImagePreviewItem(attachment, imagePos);
  });
  for (let i = 0; i < Math.min(pendingAttachments, 4); i += 1) {
    const skeleton = document.createElement('div');
    skeleton.className = 'image-preview-item image-preview-skeleton';
    skeleton.setAttribute('aria-hidden', 'true');
    nodes.push(skeleton);
  }
  container.replaceChildren(...nodes);
}

function createImagePreviewItem(img, position) {
  const item = document.createElement('div');
  item.className = 'image-preview-item';
  item.dataset.imageId = img.id;
  item.dataset.attachmentId = img.id;
  item.dataset.attachmentKind = 'image';
  item.draggable = true;

  item.addEventListener('dragstart', (event) => {
    if (broadcastGate.isActive()) {
      event.preventDefault();
      return;
    }
    draggedAttachmentId = img.id;
    item.classList.add('is-dragging');
    event.dataTransfer?.setData('text/plain', img.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  });
  item.addEventListener('dragend', () => {
    draggedAttachmentId = null;
    item.classList.remove('is-dragging');
    document.querySelectorAll('.image-preview-item.drag-target').forEach(el => el.classList.remove('drag-target'));
  });
  item.addEventListener('dragover', (event) => {
    if (!draggedAttachmentId || draggedAttachmentId === img.id) return;
    event.preventDefault();
    item.classList.add('drag-target');
  });
  item.addEventListener('dragleave', () => {
    item.classList.remove('drag-target');
  });
  item.addEventListener('drop', (event) => {
    item.classList.remove('drag-target');
    if (!draggedAttachmentId || draggedAttachmentId === img.id) return;
    event.preventDefault();
    event.stopPropagation();
    reorderAttachment(draggedAttachmentId, img.id);
    draggedAttachmentId = null;
  });

  const preview = document.createElement('img');
  preview.src = img.dataUrl;
  preview.alt = img.name;
  preview.draggable = false;

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'workspace-reference-open';
  const label = getLocalizedText('workspacePreviewAttachment', 'Preview $1', [img.name]);
  open.title = `${getLocalizedText('workspaceRefTag', '#$1', [String(position)])} · ${img.name}（点击预览 / 红笔标注 / 画幅垫底）`;
  open.setAttribute('aria-label', label);
  const number = document.createElement('span');
  number.className = 'workspace-reference-number';
  number.textContent = getLocalizedText('workspaceRefTag', '#$1', [String(position)]);
  number.setAttribute('aria-hidden', 'true');
  open.append(preview, number);

  if (img.annotated || (img.paddedRatio && img.paddedRatio !== 'orig')) {
    const editBadge = document.createElement('span');
    editBadge.className = 'workspace-reference-edit-badge';
    editBadge.textContent = img.annotated ? '已标注' : img.paddedRatio;
    editBadge.setAttribute('aria-hidden', 'true');
    open.append(editBadge);
  }

  open.addEventListener('click', () => {
    const titleText = `${getLocalizedText('workspaceRefTag', '#$1', [String(position)])} · ${img.name}`;
    const sizeText = formatFileSize(img.size);
    if (workspaceRefEditor) {
      void workspaceRefEditor.open(img, titleText, sizeText);
      return;
    }
    const dialog = document.getElementById('workspace-reference-preview');
    const largeImage = document.getElementById('workspace-reference-image');
    const metaEl = document.getElementById('workspace-reference-meta');
    document.getElementById('workspace-reference-name').textContent = titleText;
    if (metaEl) metaEl.textContent = sizeText;
    largeImage.src = img.dataUrl;
    largeImage.alt = img.name;
    dialog.showModal();
  });

  const roleSpec = REFERENCE_ROLE_MAP[img.role || 'none'] || REFERENCE_ROLE_MAP.none;
  const roleBtn = document.createElement('button');
  roleBtn.type = 'button';
  roleBtn.className = 'workspace-reference-role-btn';
  roleBtn.dataset.role = roleSpec.id;
  roleBtn.dataset.tone = roleSpec.tone;
  roleBtn.textContent = roleSpec.id === 'none' ? '选择角色 ▾' : `${roleSpec.label} ▾`;
  roleBtn.title = `${getLocalizedText('workspaceRefRoleMenuTitle', 'Assign reference role')}：${roleSpec.label}`;
  roleBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    openReferenceRoleMenu(img, roleBtn);
  });

  const removeLabel = getLocalizedText('ariaRemoveAttachment', 'Remove $1', [img.name]);
  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'remove-image';
  removeButton.title = removeLabel;
  removeButton.setAttribute('aria-label', removeLabel);
  // Constant markup (no user data), kept as markup so icon-name tooling can find it.
  removeButton.innerHTML = '<span class="material-symbols-outlined">close</span>';
  removeButton.addEventListener('click', () => removeAttachment(img.id));

  item.append(open, roleBtn, removeButton);
  return item;
}

function createDocumentPreviewChip(doc) {
  const badgeInfo = getAttachmentBadge(doc);
  const chip = document.createElement('div');
  chip.className = 'attachment-doc-chip';
  chip.dataset.attachmentId = doc.id;
  chip.dataset.attachmentKind = 'document';
  if (doc.ext) {
    chip.dataset.attachmentExt = doc.ext;
  }

  const badge = document.createElement('span');
  badge.className = `attachment-doc-badge attachment-doc-badge--${badgeInfo.tone}`;
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = badgeInfo.label;

  const meta = document.createElement('div');
  meta.className = 'attachment-doc-meta';

  const nameEl = document.createElement('span');
  nameEl.className = 'attachment-doc-name';
  nameEl.textContent = doc.name;
  nameEl.title = doc.name;

  const sizeEl = document.createElement('span');
  sizeEl.className = 'attachment-doc-size';
  sizeEl.textContent = formatFileSize(doc.size);

  meta.append(nameEl, sizeEl);

  const removeLabel = getLocalizedText('ariaRemoveAttachment', 'Remove $1', [doc.name]);
  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'attachment-doc-remove';
  removeButton.title = removeLabel;
  removeButton.setAttribute('aria-label', removeLabel);
  // Constant markup (no user data), kept as markup so icon-name tooling can find it.
  removeButton.innerHTML = '<span class="material-symbols-outlined">close</span>';
  removeButton.addEventListener('click', () => removeAttachment(doc.id));

  chip.append(badge, meta, removeButton);
  return chip;
}

// Create new chat for all panels
async function newChatAllProviders() {
  if (broadcastGate.isActive() || workspaceBatchPending) return;
  const newChatBtn = document.getElementById('new-chat-btn');

  // Disable button and mark preparing synchronously so UI/callers see immediate feedback
  newChatBtn.disabled = true;
  panels.forEach((panel) => {
    if (!isPanelPendingCleanupBlocked(panel) && WORKSPACE_WEB_PROVIDERS.includes(panel.providerId)) {
      setWorkspacePanelStatus(panel, 'preparing');
    }
  });
  await Promise.race([
    snapshotPanelOutputsToHistory(panels),
    new Promise((resolve) => setTimeout(resolve, 1200))
  ]);
  clearSharedDraft();

  if (isTemporaryChatModeEnabled) {
    startTemporaryChatActivationCycle();
  }

  panels.forEach(panel => {
    startFreshChatForPanel(panel, { preferInPageNewChat: true });
  });

  if (workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  }
  restoreUnifiedInputFocusAfterNewChat();
  showToast(getLocalizedText('workspaceStartingNewChats', 'Starting new chats…'));

  // Re-enable button
  setTimeout(() => {
    newChatBtn.disabled = false;
  }, 1000);
}

function scheduleTemporaryChatRetry(panel, delay) {
  const timerId = setTimeout(() => {
    if (!tempChatPendingPanelIds.has(panel.id) || !panel.iframe || !panel.iframe.contentWindow) {
      return;
    }

    focusUnifiedInput({ force: true });
    postToPanelFrame(panel, {
      type: 'ENABLE_TEMP_CHAT',
      providerMode: getPanelProviderMode(panel),
      context: 'multi-panel'
    });
  }, delay);

  const timerIds = tempChatRetryTimerIds.get(panel.id) || [];
  timerIds.push(timerId);
  tempChatRetryTimerIds.set(panel.id, timerIds);
}

function scheduleTemporaryChatDeactivationRetry(panel, delay) {
  const timerId = setTimeout(() => {
    if (
      isTemporaryChatModeEnabled ||
      !tempChatDeactivationPendingPanelIds.has(panel.id) ||
      !panel.iframe ||
      !panel.iframe.contentWindow
    ) {
      return;
    }

    focusUnifiedInput({ force: true });
    postToPanelFrame(panel, {
      type: 'DISABLE_TEMP_CHAT',
      providerMode: getPanelProviderMode(panel),
      context: 'multi-panel'
    });
  }, delay);

  const timerIds = tempChatDeactivationRetryTimerIds.get(panel.id) || [];
  timerIds.push(timerId);
  tempChatDeactivationRetryTimerIds.set(panel.id, timerIds);
}

async function temporaryChatAllProviders() {
  if (broadcastGate.isActive()) return;
  if (isTemporaryChatModeEnabled) {
    cancelTemporaryChatActivation({ restoreButton: false });
    startTemporaryChatDeactivationCycle();
    setTemporaryChatModeEnabled(false);
    setTemporaryChatButtonDisabled(true);

    panels.forEach(panel => {
      if (isPanelPendingCleanupBlocked(panel)) {
        return;
      }
      if (isTemporaryChatSupportedProvider(panel.providerId)) {
        if (isCustomWebProvider(panel.providerId)) {
          tempChatDeactivationPendingPanelIds.add(panel.id);
        }
        reloadPanelIframe(panel, getTemporaryChatNormalUrl(panel.providerId, panel));
        return;
      }

      postNewChatToPanel(panel, { reloadUrl: getTemporaryChatNormalUrl(panel.providerId, panel) });
    });

    restoreUnifiedInputFocusAfterNewChat();
    showToast('Temporary chat disabled');

    scheduleTemporaryChatButtonRestore();
    return;
  }

  cancelTemporaryChatDeactivation();
  setTemporaryChatModeEnabled(true);
  startTemporaryChatActivationCycle();

  panels.forEach(panel => {
    startFreshChatForPanel(panel);
  });

  restoreUnifiedInputFocusAfterNewChat();

  showToast('Temporary chat enabled where supported');
}

function updatePanelFit(panel) {
  const container = panel.iframe?.parentElement;
  if (!container) {
    return;
  }
  panel.fit = updatePanelFitState(panel.fit || createPanelFitState(), {
    available: container.clientWidth,
    needed: panel.pageNeededWidth || 0,
    now: performance.now()
  });
  applyPanelFitScale(panel.iframe, getPanelFitScale(panel.fit));
}

// ===== Layout Management =====
function setLayout(layout) {
  if (!LAYOUT_PANEL_COUNTS[layout] || LAYOUT_PANEL_COUNTS[layout] < panels.length || broadcastGate.isActive()) return;
  if (workspaceFocusedPanelId) exitPanelBigScreen({ silent: true });
  setPanelGridLayout(layout);
  void saveProviderConfiguration();
  closeLayoutModal();
}

async function applyWorkspacePreset(presetKey) {
  const preset = WORKSPACE_PRESETS[presetKey];
  if (!preset || broadcastGate.isActive()) return;
  if (workspaceFocusedPanelId) exitPanelBigScreen({ silent: true });
  closeLayoutModal();

  // Reuse existing windows of matching providers so active chats stay intact.
  const desiredCounts = new Map();
  for (const pid of preset.providers) {
    desiredCounts.set(pid, (desiredCounts.get(pid) || 0) + 1);
  }
  const keptCounts = new Map();
  const toRemove = [];
  for (const panel of panels) {
    const want = desiredCounts.get(panel.providerId) || 0;
    const have = keptCounts.get(panel.providerId) || 0;
    if (have < want) {
      keptCounts.set(panel.providerId, have + 1);
    } else {
      toRemove.push(panel.id);
    }
  }
  for (const id of toRemove) {
    removePanel(id, { saveConfig: false });
  }
  for (const [pid, want] of desiredCounts.entries()) {
    const have = keptCounts.get(pid) || 0;
    for (let i = have; i < want; i += 1) {
      await addPanel(pid, { saveConfig: false });
    }
  }
  for (const panel of panels) {
    panel.selected = true;
  }
  setPanelGridLayout(preset.layout);
  updatePanelSelectors();
  await saveProviderConfiguration();
  focusUnifiedInput({ force: true });
}

// ===== Prompt Library =====
let currentPromptFilter = 'recent'; // 'recent', 'favorites', 'all'
let currentCategoryFilter = '';
let selectedPromptForVariables = null;

async function loadPromptLibrary() {
  await loadCategoryFilter();
  await renderPromptList();
}

async function loadCategoryFilter() {
  const categorySelect = document.getElementById('prompt-category-filter');
  if (!categorySelect) return;

  try {
    const prompts = await getAllPrompts();
    const categories = [...new Set(prompts.map(p => p.category).filter(Boolean))];

    categorySelect.innerHTML = '<option value="">全部分类</option>' +
      categories.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
  } catch (error) {
    console.error('Error loading categories:', error);
  }
}

const STUDIO_STARTER_PROMPTS = [
  {
    title: '电商主图 · 纯白底商业棚拍（严保主体）',
    category: '主图棚拍',
    tags: ['白底', '主图', '保形'],
    content: '将图1中的产品作为唯一核心主体，置于干净纯白无缝商业影棚背景（#FFFFFF）中央，四周保留适度电商主图留白；采用大型柔光箱均匀主光配合细腻边缘轮廓补光，清晰还原产品真实材质与装配细节，底部保留自然柔和的物理接触阴影；严格保持原产品几何比例、零件结构与Logo文字不变。'
  },
  {
    title: '种草详情 · 自然窗光暖木台面实景',
    category: '生活实景',
    tags: ['种草', '窗光', '实景'],
    content: '将图1产品自然摆放在温润胡桃木桌面上，背景为浅景深虚化的现代质感空间，搭配极少量克制的{搭配道具}烘托氛围；侧逆向柔和自然窗光照射，形成通透光影层次与真实接触投影；严格锁定产品原有外形轮廓、比例与文字细节不变，拒绝AI塑料感。'
  },
  {
    title: '高反光金属/漆面 · 暗调高级质感大片',
    category: '质感大片',
    tags: ['暗调', '控反光', '高级感'],
    content: '采用深色低饱和高级商业影调拍摄图1产品，使用柔光旗板精准控制金属与亮面反射，勾勒干净利落的渐变高光与立体轮廓线条；微距级清晰展现表面纹理与工艺质感，真实承载面接触阴影与微弱倒影，严格保持参考图产品结构比例不变。'
  },
  {
    title: '产品改色 · 保留结构与Logo文字零变形',
    category: '局部改图',
    tags: ['改色', '保Logo', '一致性'],
    content: '严格保持图1产品的几何造型、零部件位置、背景构图与所有Logo/印刷文字完全不变，仅将产品的{目标部位}颜色与材质更换为{目标颜色材质}，确保新配色在原有光影角度下呈现真实自然的明暗过渡与物理反光。'
  },
  {
    title: '微距工艺特写 · 细节卖点放大展示',
    category: '细节卖点',
    tags: ['微距', '特写', '工艺'],
    content: '以85mm商业微距特写视角聚焦图1产品的核心工艺部位，f/2.8柔和浅景深突出表面精密材质纹理、接缝做工与金属光泽；专业影棚柔光照明，高光克制细腻，严格遵循参考图真实结构细节，禁止凭空增删零件。'
  }
];

async function seedStudioStarterPrompts() {
  for (const tpl of STUDIO_STARTER_PROMPTS) {
    await savePrompt(tpl);
  }
  currentPromptFilter = 'all';
  document.getElementById('prompt-recent-btn')?.classList.remove('active');
  document.getElementById('prompt-favorites-btn')?.classList.remove('active');
  await loadCategoryFilter();
  await renderPromptList();
  showToast('已导入 5 套视觉部常用生图提示词模板');
}

async function renderPromptList(searchQuery = '') {
  const promptList = document.getElementById('prompt-list-modal');

  try {
    let prompts;

    if (searchQuery) {
      prompts = await searchPrompts(searchQuery);
    } else if (currentPromptFilter === 'recent') {
      prompts = await getRecentlyUsedPrompts(20);
      // If no recent prompts, fall back to all
      if (prompts.length === 0) {
        prompts = await getAllPrompts();
      }
    } else if (currentPromptFilter === 'favorites') {
      prompts = await getFavoritePrompts();
    } else {
      prompts = await getAllPrompts();
    }

    // Apply category filter
    if (currentCategoryFilter) {
      prompts = prompts.filter(p => p.category === currentCategoryFilter);
    }

    if (prompts.length === 0) {
      promptList.innerHTML = `
        <div class="prompt-empty">
          <span class="material-symbols-outlined prompt-empty-icon">auto_awesome</span>
          <p class="prompt-empty-title">${searchQuery ? '未找到匹配的提示词模板' : '当前提示词库暂无模板'}</p>
          <p class="prompt-empty-sub">${searchQuery ? '请尝试更换关键词或切换全部分类' : '可一键导入视觉部常用电商生图模板，或新建你自己的常用配方'}</p>
          ${searchQuery ? '' : `
            <div class="prompt-empty-actions">
              <button type="button" id="seed-studio-prompts-btn" class="optimizer-primary-btn">导入视觉部常用生图模板</button>
              <button type="button" id="empty-new-prompt-btn" class="optimizer-mini-btn">新建空白模板</button>
            </div>
          `}
        </div>
      `;
      document.getElementById('seed-studio-prompts-btn')?.addEventListener('click', () => {
        void seedStudioStarterPrompts();
      });
      document.getElementById('empty-new-prompt-btn')?.addEventListener('click', () => {
        openPromptEditor();
      });
      return;
    }

    promptList.innerHTML = prompts.slice(0, 30).map(prompt => `
      <div class="prompt-item-modal" data-id="${prompt.id}">
        ${prompt.isFavorite ? '<div class="prompt-item-favorite"><span class="material-symbols-outlined filled">star</span></div>' : ''}
        <div class="prompt-item-modal-title">${escapeHtml(prompt.title)}</div>
        <div class="prompt-item-modal-preview">${escapeHtml(prompt.content.substring(0, 150))}${prompt.content.length > 150 ? '...' : ''}</div>
        <div class="prompt-item-meta-row">
          ${prompt.category ? `<span class="prompt-item-category">${escapeHtml(prompt.category)}</span>` : ''}
          ${prompt.variables && prompt.variables.length > 0 ? `
            <div class="prompt-item-variables">
              ${prompt.variables.slice(0, 3).map(v => `<span class="prompt-variable-tag">{${escapeHtml(v)}}</span>`).join('')}
              ${prompt.variables.length > 3 ? `<span class="prompt-variable-tag">+${prompt.variables.length - 3}</span>` : ''}
            </div>
          ` : ''}
        </div>
      </div>
    `).join('');

    // Add click handlers
    promptList.querySelectorAll('.prompt-item-modal').forEach(item => {
      item.addEventListener('click', async () => {
        const promptId = parseInt(item.dataset.id);
        const prompt = prompts.find(p => p.id === promptId);
        if (prompt) {
          await selectPrompt(prompt);
        }
      });
      
      // Double click to edit
      item.addEventListener('dblclick', async () => {
        const promptId = parseInt(item.dataset.id);
        openPromptEditor(promptId);
      });
    });
  } catch (error) {
    console.error('Error loading prompts:', error);
    promptList.innerHTML = '<div class="prompt-empty">Failed to load prompts</div>';
  }
}

async function selectPrompt(prompt) {
  // Record usage
  try {
    await recordPromptUsage(prompt.id);
  } catch (error) {
    console.error('Error recording prompt usage:', error);
  }

  // Check if prompt has variables
  if (prompt.variables && prompt.variables.length > 0) {
    selectedPromptForVariables = prompt;
    showVariableModal(prompt);
  } else {
    applyPromptToInput(prompt.content);
    closePromptModal();
  }
}

function showVariableModal(prompt) {
  const modal = document.getElementById('variable-modal');
  const inputsContainer = document.getElementById('variable-inputs');

  inputsContainer.innerHTML = prompt.variables.map(variable => `
    <div class="variable-input-group">
      <label for="var-${escapeHtml(variable)}">${escapeHtml(variable)}</label>
      <input type="text" id="var-${escapeHtml(variable)}" data-variable="${escapeHtml(variable)}" placeholder="Enter value for ${escapeHtml(variable)}">
    </div>
  `).join('');

  modal.style.display = 'flex';

  // Focus first input
  const firstInput = inputsContainer.querySelector('input');
  if (firstInput) {
    setTimeout(() => firstInput.focus(), 100);
  }
}

function applyVariables() {
  if (!selectedPromptForVariables) return;

  let content = selectedPromptForVariables.content;
  const inputs = document.querySelectorAll('#variable-inputs input');

  inputs.forEach(input => {
    const variable = input.dataset.variable;
    const value = input.value || `{${variable}}`;
    // Replace all occurrences of {variable}
    const regex = new RegExp(`\\{${variable}\\}`, 'g');
    content = content.replace(regex, value);
  });

  applyPromptToInput(content);
  closeVariableModal();
  closePromptModal();
  selectedPromptForVariables = null;
}

function applyPromptToInput(content) {
  if (broadcastGate.isActive()) return;
  const input = document.getElementById('unified-input');
  input.value = content;
  updateWorkspaceComposer();
  resizeTextarea();
  input.focus();
}

function closeVariableModal() {
  document.getElementById('variable-modal').style.display = 'none';
  selectedPromptForVariables = null;
}

async function searchPromptLibrary(query) {
  await renderPromptList(query);
}

// ===== Event Listeners =====
function setupEventListeners() {
  const layoutBtn = document.getElementById('layout-btn');
  if (!layoutBtn) return;

  // Layout button
  layoutBtn.addEventListener('click', openLayoutModal);
  document.getElementById('close-layout-modal')?.addEventListener('click', closeLayoutModal);

  // Layout options & quick presets
  document.querySelectorAll('.layout-option').forEach(btn => {
    btn.addEventListener('click', () => setLayout(btn.dataset.layout));
  });
  document.querySelectorAll('.workspace-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => void applyWorkspacePreset(btn.dataset.preset));
  });

  // Top count pill toggles select-all / restore-all
  document.getElementById('workspace-window-count')?.addEventListener('click', () => {
    if (broadcastGate.isActive() || panels.length === 0) return;
    const allSelected = panels.every(panel => panel.selected);
    for (const panel of panels) panel.selected = !allSelected;
    updateWorkspaceTargetSelection();
    void saveProviderConfiguration();
  });

  // Solo mode reset button
  document.getElementById('workspace-solo-reset')?.addEventListener('click', () => {
    selectWorkspaceTarget('all');
  });

  // Cancel active broadcast button
  document.getElementById('workspace-cancel-send')?.addEventListener('click', () => {
    cancelActiveBroadcast();
  });

  // Add panel button
  const addPanelBtn = document.getElementById('add-panel-btn');
  document.getElementById('workspace-empty-add').addEventListener('click', () => {
    if (document.getElementById('toolbar').classList.contains('collapsed')) toggleToolbar();
    void showAddPanelMenu();
  });
  if (addPanelBtn) {
    addPanelBtn.setAttribute('aria-haspopup', 'menu');
    addPanelBtn.setAttribute('aria-expanded', 'false');
    addPanelBtn.addEventListener('click', showAddPanelMenu);
    addPanelBtn.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' && !document.querySelector('.add-panel-menu')) {
        event.preventDefault();
        showAddPanelMenu();
      }
    });
  }

  // Toggle toolbar button and expand bar
  document.getElementById('toggle-toolbar-btn').addEventListener('click', toggleToolbar);
  document.getElementById('toolbar-expand-bar').addEventListener('click', toggleToolbar);

  // New Chat button
  const newChatBtn = document.getElementById('new-chat-btn');
  const preserveNewChatButtonFocus = (event) => {
    event.preventDefault();
  };
  newChatBtn.addEventListener('pointerdown', preserveNewChatButtonFocus);
  newChatBtn.addEventListener('mousedown', preserveNewChatButtonFocus);
  newChatBtn.addEventListener('click', newChatAllProviders);

  // Temporary Chat button
  const temporaryChatBtn = document.getElementById('temporary-chat-btn');
  const preserveTemporaryChatButtonFocus = (event) => {
    event.preventDefault();
  };
  temporaryChatBtn.addEventListener('pointerdown', preserveTemporaryChatButtonFocus);
  temporaryChatBtn.addEventListener('mousedown', preserveTemporaryChatButtonFocus);
  temporaryChatBtn.addEventListener('click', temporaryChatAllProviders);

  // Settings button
  document.getElementById('settings-btn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Toggle open mode button
  const toggleModeBtn = document.getElementById('toggle-open-mode-btn');
  if (toggleModeBtn) {
    toggleModeBtn.addEventListener('click', toggleOpenMode);
  }

  // Prompt library button
  document.getElementById('prompt-library-btn').addEventListener('click', openPromptModal);
  document.getElementById('close-prompt-modal').addEventListener('click', closePromptModal);

  // Unified attachment upload button (images + documents)
  const imageUploadBtn = document.getElementById('image-upload-btn');
  const imageFileInput = document.getElementById('image-file-input');
  const inputWrapper = document.querySelector('.input-container');

  imageUploadBtn.addEventListener('click', () => {
    if (!broadcastGate.isActive()) imageFileInput.click();
  });

  imageFileInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    queueAttachments(files);
    // Clear input to allow re-uploading the same file
    e.target.value = '';
  });

  // Drag and drop support (mixed images + documents)
  inputWrapper.addEventListener('dragover', event => {
    if (draggedAttachmentId) return;
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault();
    const busy = broadcastGate.isActive();
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    if (!busy) inputWrapper.classList.add('drag-over');
  });
  inputWrapper.addEventListener('dragleave', event => {
    if (!inputWrapper.contains(event.relatedTarget)) inputWrapper.classList.remove('drag-over');
  });
  inputWrapper.addEventListener('drop', event => {
    inputWrapper.classList.remove('drag-over');
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length === 0) return;
    event.preventDefault();
    queueAttachments(files);
  });

  const referenceDialog = document.getElementById('workspace-reference-preview');
  referenceDialog.addEventListener('click', event => {
    if (event.target === referenceDialog) referenceDialog.close();
  });
  referenceDialog.addEventListener('close', () => {
    document.getElementById('workspace-reference-image').removeAttribute('src');
  });

  // Prompt search
  const promptSearch = document.getElementById('prompt-search');
  let searchTimeout;
  promptSearch.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      const query = e.target.value.trim();
      if (query) {
        searchPromptLibrary(query);
      } else {
        renderPromptList();
      }
    }, 300);
  });

  // Prompt category filter
  const categoryFilter = document.getElementById('prompt-category-filter');
  if (categoryFilter) {
    categoryFilter.addEventListener('change', (e) => {
      currentCategoryFilter = e.target.value;
      renderPromptList();
    });
  }

  // Prompt filter buttons
  const favoritesBtn = document.getElementById('prompt-favorites-btn');
  if (favoritesBtn) {
    favoritesBtn.addEventListener('click', () => {
      currentPromptFilter = currentPromptFilter === 'favorites' ? 'all' : 'favorites';
      favoritesBtn.classList.toggle('active', currentPromptFilter === 'favorites');
      document.getElementById('prompt-recent-btn')?.classList.remove('active');
      renderPromptList();
    });
  }

  const recentBtn = document.getElementById('prompt-recent-btn');
  if (recentBtn) {
    recentBtn.addEventListener('click', () => {
      currentPromptFilter = currentPromptFilter === 'recent' ? 'all' : 'recent';
      recentBtn.classList.toggle('active', currentPromptFilter === 'recent');
      document.getElementById('prompt-favorites-btn')?.classList.remove('active');
      renderPromptList();
    });
  }

  // Variable modal
  document.getElementById('close-variable-modal')?.addEventListener('click', closeVariableModal);
  document.getElementById('cancel-variable-btn')?.addEventListener('click', closeVariableModal);
  document.getElementById('apply-variable-btn')?.addEventListener('click', applyVariables);

  // Variable modal outside click
  document.getElementById('variable-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'variable-modal') {
      closeVariableModal();
    }
  });

  // Clear All button
  document.getElementById('clear-all-btn').addEventListener('click', () => {
    clearAllInputs();
  });

  // Fill Input Boxes button (no auto-send)
  document.getElementById('fill-input-btn').addEventListener('click', () => {
    const input = document.getElementById('unified-input');
    broadcastMessage(input.value, false);
  });

  setupWorkspaceSelectionControls();
  initVisualStudioTools();
  document.getElementById('workspace-retry-failed').addEventListener('click', () => {
    const batch = lastWorkspaceSend;
    if (batch?.attachments) void broadcastMessage(batch.text, true, null, { retryBatch: batch });
  });
  document.getElementById('workspace-restore-draft').addEventListener('click', () => {
    const isIncompleteRetry = Boolean(lastWorkspaceSend?.attachments);
    const source = isIncompleteRetry ? lastWorkspaceSend : lastSentDraft;
    const input = document.getElementById('unified-input');
    if (!source || broadcastGate.isActive() || pendingAttachments || input.value.trim() || uploadedAttachments.length) return;
    input.value = source.text || '';
    uploadedAttachments = isIncompleteRetry
      ? [...(source.attachments || [])]
      : (source.attachments || []).map((att, idx) => ({
        ...att,
        id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 9)}`
      }));
    if (!isIncompleteRetry) {
      for (const [panelId, delivery] of workspaceDelivery.entries()) {
        if (delivery?.state === 'submitted' || delivery?.state === 'forwarded') {
          workspaceDelivery.delete(panelId);
        }
      }
    }
    if (workspaceStageMode === 'review') {
      setWorkspaceStage('balanced');
    }
    resizeTextarea();
    renderAttachmentPreviews();
    updateWorkspaceComposer();
    focusUnifiedInput({ force: true });
  });

  const sendAllBtn = document.getElementById('send-all-btn');
  const preserveSendAllButtonFocus = (event) => {
    event.preventDefault();
  };

  sendAllBtn.addEventListener('pointerdown', preserveSendAllButtonFocus);
  sendAllBtn.addEventListener('mousedown', preserveSendAllButtonFocus);

  // Send All button (fill + auto-send)
  sendAllBtn.addEventListener('click', () => {
    const input = document.getElementById('unified-input');
    void broadcastMessage(input.value, true);
  });

  // Input textarea + real-time Tab ghost-text autocomplete
  const inputTextarea = document.getElementById('unified-input');
  let isInputComposing = false;
  inputTextarea.addEventListener('input', () => {
    updateWorkspaceComposer();
    if (isInputComposing) {
      clearPromptAutocomplete();
      resizeTextarea();
      return;
    }
    handlePromptAutocompleteInput();
    resizeTextarea();
  });
  inputTextarea.addEventListener('scroll', () => {
    syncPromptGhostScroll();
  });
  inputTextarea.addEventListener('compositionstart', () => {
    isInputComposing = true;
    clearPromptAutocomplete();
  });
  inputTextarea.addEventListener('compositionend', () => {
    isInputComposing = false;
    handlePromptAutocompleteInput();
    resizeTextarea();
  });
  inputTextarea.addEventListener('keyup', () => {
    if (!isInputComposing) {
      syncPromptGhostCaretVisibility();
    }
  });
  inputTextarea.addEventListener('click', () => {
    syncPromptGhostCaretVisibility();
  });
  inputTextarea.addEventListener('focus', () => {
    syncPromptGhostCaretVisibility();
  });
  inputTextarea.addEventListener('blur', () => {
    const ghost = document.getElementById('workspace-prompt-ghost');
    if (ghost) ghost.hidden = true;
  });
  inputTextarea.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!isInputComposing && !e.isComposing) {
        if (hasActivePromptGhost()) {
          e.preventDefault();
          acceptPromptAutocomplete();
          return;
        }
        if (isTabAutocompleteEnabled() && inputTextarea.value.trim().length >= 2) {
          e.preventDefault();
          void triggerAndApplyPromptOptimizationOnTab();
          return;
        }
      }
    }
    if (e.key === 'Escape' && (hasActivePromptGhost() || workspaceTabAutocompleteState.loading)) {
      e.preventDefault();
      e.stopPropagation();
      dismissPromptAutocomplete();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (isInputComposing || e.isComposing) {
        return;
      }
      e.preventDefault();
      clearPromptAutocomplete();
      void broadcastMessage(inputTextarea.value);
    }
  });

  // Paste attachment support (anywhere on workbench outside modal text inputs)
  const handleWorkbenchPaste = (e) => {
    const target = e.target;
    if (target instanceof Element && target.closest('.modal') && target.matches('input, textarea')) {
      return;
    }
    const clipboardData = e.clipboardData;
    if (!clipboardData) {
      return;
    }
    const pastedFiles = [];
    const seen = new Set();
    const pushUnique = (file) => {
      if (!file) return;
      const key = `${file.name}:${file.size}:${file.type}`;
      if (!seen.has(key)) {
        seen.add(key);
        pastedFiles.push(file);
      }
    };

    for (const item of Array.from(clipboardData.items || [])) {
      if (item.kind === 'file') {
        pushUnique(item.getAsFile());
      }
    }
    for (const file of Array.from(clipboardData.files || [])) {
      pushUnique(file);
    }

    // macOS NSPasteboard often exposes BOTH a standard image/png (or jpeg/webp) AND a raw image/tiff
    // for a single Cmd+C image copy (Preview / Finder / WeChat / Keynote). Drop redundant TIFFs!
    const hasWebSafeRaster = pastedFiles.some((f) => /^image\/(?:png|jpe?g|webp|gif)$/i.test(f?.type || ''));
    const filteredFiles = hasWebSafeRaster
      ? pastedFiles.filter((f) => !/^image\/x?-?tiff$/i.test(f?.type || ''))
      : pastedFiles;

    if (filteredFiles.length === 0) {
      return;
    }

    e.preventDefault();
    queueAttachments(filteredFiles);
    focusUnifiedInput({ force: true });
  };
  document.addEventListener('paste', handleWorkbenchPaste);

  // Quick keyboard shortcuts: Alt+1..9 toggles solo window N, Alt+0 restores all windows, Alt+O opens prompt optimizer, Alt+I compose focus, Alt+V review focus, Esc exits Big Screen / Compose.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && (workspaceFocusedPanelId || workspaceStageMode === 'compose')) {
      const openComparator = !document.getElementById('workspace-comparator-modal')?.hidden;
      const openRefDialog = Boolean(document.getElementById('workspace-reference-preview')?.open);
      const openPopover = Boolean(document.querySelector('[popover]:popover-open'));
      const aiModalEl = document.getElementById('workspace-ai-config-modal');
      if (aiModalEl && aiModalEl.style.display === 'flex') {
        event.preventDefault();
        closeAiConfigModal();
        return;
      }
      const openModal = Boolean(document.querySelector('.modal[style*="flex"], .panel-overflow-menu, .provider-switcher-menu, .add-panel-menu'));
      if (!openComparator && !openRefDialog && !openPopover && !openModal && !hasActivePromptGhost()) {
        event.preventDefault();
        if (workspaceStageMode === 'compose') {
          workspaceStageBeforeOptimizer = null;
          setWorkspaceStage('balanced');
        } else if (workspaceFocusedPanelId) {
          exitPanelBigScreen();
        }
        return;
      }
    }
    if ((event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'o' || event.key === 'O')) ||
        ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && (event.key === 'o' || event.key === 'O'))) {
      event.preventDefault();
      void openAndRunWorkspaceOptimizer();
      return;
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (event.key === 'i' || event.key === 'I') {
        event.preventDefault();
        workspaceStageBeforeOptimizer = null;
        if (workspaceStageMode === 'compose') {
          setWorkspaceStage('balanced');
        } else {
          setWorkspaceStage('compose', { focusInput: true });
        }
        return;
      }
      if (event.key === 'v' || event.key === 'V') {
        event.preventDefault();
        workspaceStageBeforeOptimizer = null;
        setWorkspaceStage(workspaceStageMode === 'review' ? 'balanced' : 'review');
        return;
      }
      if (workspaceFocusedPanelId && (event.key === '[' || event.key === ']') && panels.length > 1) {
        event.preventDefault();
        const currentIdx = panels.findIndex(p => p.id === workspaceFocusedPanelId);
        if (currentIdx >= 0) {
          const delta = event.key === ']' ? 1 : -1;
          const nextPanel = panels[(currentIdx + delta + panels.length) % panels.length];
          if (nextPanel) enterPanelBigScreen(nextPanel.id);
        }
        return;
      }
      if (event.key === '0') {
        event.preventDefault();
        selectWorkspaceTarget('all');
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        const idx = Number(event.key) - 1;
        const target = panels[idx];
        if (target) {
          event.preventDefault();
          const selected = panels.filter(candidate => candidate.selected);
          if (selected.length === 1 && selected[0] === target && panels.length > 1) {
            selectWorkspaceTarget('all');
          } else {
            selectWorkspaceTarget(target.id);
          }
        }
      }
    }
  });

  // Prevent iframes from stealing focus from unified input during page load.
  // Also active during post-send and post-new-chat restore windows.
  inputTextarea.addEventListener('blur', () => {
    if (shouldPreserveUnifiedInputFocus()) {
      focusUnifiedInput();
    }
  });

  const cancelNewChatFocusRestoreOnUserIntent = (event) => {
    if (!isRestoringFocusAfterNewChat) {
      return;
    }

    if (isUnifiedInputOrNewChatControl(event.target)) {
      return;
    }

    cancelUnifiedInputFocusRestore();
  };

  document.addEventListener('pointerdown', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('mousedown', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('click', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('focusin', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('keydown', cancelNewChatFocusRestoreOnUserIntent, true);

  const cancelSendFocusRestoreOnUserIntent = (event) => {
    if (!isRestoringFocusAfterSend) {
      return;
    }

    if (isUnifiedInputOrSendControl(event.target)) {
      return;
    }

    cancelUnifiedInputFocusRestoreAfterSend();
  };

  document.addEventListener('pointerdown', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('mousedown', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('click', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('focusin', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('keydown', cancelSendFocusRestoreOnUserIntent, true);
  // Layout modal outside click
  document.getElementById('layout-modal').addEventListener('click', (e) => {
    if (e.target.id === 'layout-modal') {
      closeLayoutModal();
    }
  });

  // Prompt modal outside click
  document.getElementById('prompt-modal').addEventListener('click', (e) => {
    if (e.target.id === 'prompt-modal') {
      closePromptModal();
    }
  });

  // Prompt Editor Modal
  document.getElementById('close-prompt-editor')?.addEventListener('click', closePromptEditor);
  document.getElementById('cancel-prompt-editor')?.addEventListener('click', closePromptEditor);
  document.getElementById('save-prompt-btn')?.addEventListener('click', savePromptFromEditor);
  document.getElementById('delete-prompt-btn')?.addEventListener('click', deletePromptFromEditor);
  
  // New Prompt button
  document.getElementById('new-prompt-btn')?.addEventListener('click', () => openPromptEditor());

  // Prompt Editor Modal outside click
  document.getElementById('prompt-editor-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'prompt-editor-modal') {
      closePromptEditor();
    }
  });
}

function resizeTextarea() {
  const textarea = document.getElementById('unified-input');
  const ghost = document.getElementById('workspace-prompt-ghost');
  if (!textarea) return;
  const optOpen = !document.getElementById('workspace-optimizer-panel')?.hidden;
  const isStretched = document.body.dataset.composerStretched === 'true' && workspaceStageMode !== 'review';
  if (isStretched && !optOpen) {
    textarea.style.height = '100%';
    if (ghost && !ghost.hidden) {
      ghost.style.width = `${textarea.clientWidth}px`;
    }
    syncPromptGhostScroll();
    return;
  }
  const maxHeight = isStretched ? 150 : 148;
  textarea.style.height = 'auto';
  let ghostHeight = 0;
  if (ghost && !ghost.hidden) {
    ghost.style.width = `${textarea.clientWidth}px`;
    ghostHeight = ghost.scrollHeight;
  }
  textarea.style.height = Math.min(Math.max(textarea.scrollHeight, ghostHeight), maxHeight) + 'px';
  syncPromptGhostScroll();
}

// ===== Modal Functions =====
function openLayoutModal() {
  const modal = document.getElementById('layout-modal');
  modal.style.display = 'flex';

  document.querySelectorAll('.layout-option').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.layout === currentLayout);
    btn.disabled = LAYOUT_PANEL_COUNTS[btn.dataset.layout] < panels.length;
    btn.title = btn.disabled
      ? getLocalizedText('workspaceLayoutTooSmall', 'This layout cannot fit $1 open windows.', [String(panels.length)])
      : btn.dataset.layout;
  });
}

function closeLayoutModal() {
  document.getElementById('layout-modal').style.display = 'none';
}

function openPromptModal() {
  const modal = document.getElementById('prompt-modal');
  modal.style.display = 'flex';
  loadPromptLibrary();
}

function closePromptModal() {
  document.getElementById('prompt-modal').style.display = 'none';
  document.getElementById('prompt-search').value = '';
  // Reset filters to show all prompts on next open
  currentPromptFilter = 'all';
  currentCategoryFilter = '';
}

// ===== Provider Switcher =====
const OPTIONS_PAGE_PATH = 'options/options.html';
const CUSTOM_PROVIDER_SETTINGS_HASH = '#custom-provider-card';

function isOptionsPageUrl(candidateUrl, optionsBaseUrl) {
  return (
    typeof candidateUrl === 'string' &&
    (candidateUrl === optionsBaseUrl ||
      candidateUrl.startsWith(`${optionsBaseUrl}#`) ||
      candidateUrl.startsWith(`${optionsBaseUrl}?`))
  );
}

export async function openCustomProviderSettings() {
  const optionsBaseUrl = typeof chrome?.runtime?.getURL === 'function'
    ? chrome.runtime.getURL(OPTIONS_PAGE_PATH)
    : OPTIONS_PAGE_PATH;
  const targetUrl = `${optionsBaseUrl}${CUSTOM_PROVIDER_SETTINGS_HASH}`;

  if (typeof chrome?.tabs?.update === 'function') {
    let existingTab = null;

    if (typeof chrome?.runtime?.getContexts === 'function') {
      try {
        const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
        const match = Array.isArray(contexts)
          ? contexts.find(
              (ctx) =>
                ctx &&
                ctx.frameId === 0 &&
                typeof ctx.tabId === 'number' &&
                ctx.tabId >= 0 &&
                isOptionsPageUrl(ctx.documentUrl, optionsBaseUrl)
            )
          : null;
        if (match) {
          existingTab = {
            id: match.tabId,
            windowId: typeof match.windowId === 'number' && match.windowId >= 0 ? match.windowId : null
          };
        }
      } catch {
        existingTab = null;
      }
    }

    if (!existingTab && typeof chrome?.tabs?.query === 'function') {
      try {
        const queriedByUrl = await chrome.tabs.query({ url: `${optionsBaseUrl}*` });
        const matchedTab = Array.isArray(queriedByUrl)
          ? queriedByUrl.find(
              (tab) =>
                tab &&
                tab.id != null &&
                (typeof tab.url !== 'string' || isOptionsPageUrl(tab.url, optionsBaseUrl))
            )
          : null;
        if (matchedTab) {
          existingTab = { id: matchedTab.id, windowId: matchedTab.windowId ?? null };
        }
      } catch {
        existingTab = null;
      }
    }

    if (existingTab) {
      try {
        await chrome.tabs.update(existingTab.id, {
          url: targetUrl,
          active: true
        });
        if (existingTab.windowId != null && typeof chrome?.windows?.update === 'function') {
          try {
            await chrome.windows.update(existingTab.windowId, { focused: true });
          } catch {
            // Focusing the browser window is best-effort
          }
        }
        return;
      } catch {
        // Fall back to tabs.create or openOptionsPage below
      }
    }
  }

  if (typeof chrome?.tabs?.create === 'function') {
    const createdTab = await chrome.tabs.create({ url: targetUrl });
    if (createdTab?.windowId != null) {
      await chrome.windows?.update?.(createdTab.windowId, { focused: true }).catch(() => {});
    }
    return;
  }

  if (typeof chrome?.runtime?.openOptionsPage === 'function') {
    await chrome.runtime.openOptionsPage();
  }
}

function appendCustomAiMenuFooter(menu, onDismiss) {
  const divider = document.createElement('div');
  divider.className = 'menu-custom-ai-divider';
  divider.setAttribute('role', 'separator');

  const actionBtn = document.createElement('button');
  actionBtn.type = 'button';
  actionBtn.className = 'menu-custom-ai-action';
  actionBtn.setAttribute('role', 'menuitem');
  actionBtn.setAttribute('tabindex', '-1');

  const iconTemplate = document.createElement('template');
  iconTemplate.innerHTML = '<span class="material-symbols-outlined menu-custom-ai-icon" aria-hidden="true">add</span>';
  const iconEl = iconTemplate.content.firstElementChild;

  const textWrap = document.createElement('span');
  textWrap.className = 'menu-custom-ai-text';

  const labelSpan = document.createElement('span');
  labelSpan.className = 'menu-custom-ai-label';
  labelSpan.textContent = getLocalizedText(
    'menuAddCustomProvider',
    'Add custom AI / More providers…'
  );

  const hintSpan = document.createElement('span');
  hintSpan.className = 'menu-custom-ai-hint';
  hintSpan.textContent = getLocalizedText(
    'menuAddCustomProviderHint',
    'Perplexity, Poe, Ollama, API…'
  );

  textWrap.append(labelSpan, hintSpan);
  actionBtn.append(iconEl, textWrap);
  actionBtn.addEventListener('click', () => {
    onDismiss();
    void openCustomProviderSettings();
  });

  menu.append(divider, actionBtn);
}

function clampMenuHorizontalPosition(menu, anchorLeft) {
  if (typeof window === 'undefined' || !(window.innerWidth > 0)) {
    return;
  }
  const menuRect = menu.getBoundingClientRect();
  if (!(menuRect.width > 0)) {
    return;
  }
  if (anchorLeft + menuRect.width > window.innerWidth - 8) {
    const clampedLeft = Math.max(8, window.innerWidth - menuRect.width - 8);
    menu.style.left = `${clampedLeft}px`;
  }
}

function dismissExistingDropdownMenus(selector) {
  document.querySelectorAll(selector).forEach((existing) => {
    if (typeof existing._dismissMenu === 'function') {
      existing._dismissMenu({ restoreFocus: false });
    } else {
      existing.remove();
    }
  });
}

function bindDropdownMenuKeyboardNavigation(menu, triggerBtn, dismissMenu) {
  menu.setAttribute('role', 'menu');
  if (triggerBtn) {
    triggerBtn.setAttribute('aria-haspopup', 'menu');
    triggerBtn.setAttribute('aria-expanded', 'true');
  }

  const getEnabledMenuItems = () =>
    Array.from(menu.querySelectorAll('[role="menuitem"]')).filter(
      (el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true'
    );

  const focusMenuItem = (target) => {
    if (!target) return;
    target.focus?.({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest' });
  };

  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismissMenu({ restoreFocus: true });
      return;
    }

    if (event.key === 'Tab') {
      dismissMenu({ restoreFocus: false });
      return;
    }

    const items = getEnabledMenuItems();
    if (items.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const currentIdx = items.indexOf(document.activeElement);
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      focusMenuItem(items[nextIdx]);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const currentIdx = items.indexOf(document.activeElement);
      const prevIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
      focusMenuItem(items[prevIdx]);
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      focusMenuItem(items[0]);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      focusMenuItem(items[items.length - 1]);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      const activeItem = document.activeElement?.closest?.('[role="menuitem"]');
      if (activeItem && menu.contains(activeItem) && items.includes(activeItem)) {
        event.preventDefault();
        event.stopPropagation();
        activeItem.click();
      }
    }
  });

  const initialItems = getEnabledMenuItems();
  focusMenuItem(initialItems[0]);
}

function showPanelOverflowMenu(panelId, anchorBtn) {
  const panel = panels.find(p => p.id === panelId);
  if (!panel || !anchorBtn) return;

  const existing = document.querySelector(`.panel-overflow-menu[data-panel-id="${panelId}"]`);
  dismissExistingDropdownMenus('.panel-overflow-menu, .provider-switcher-menu, .add-panel-menu');
  if (existing) {
    return;
  }

  const menu = document.createElement('div');
  menu.className = 'panel-overflow-menu workspace-popover-menu';
  menu.dataset.panelId = panelId;

  let closeMenu = null;
  let closeMenuTimer = null;
  let dismissed = false;
  const dismissMenu = ({ restoreFocus = false } = {}) => {
    if (dismissed) return;
    dismissed = true;
    if (closeMenuTimer !== null) {
      clearTimeout(closeMenuTimer);
      closeMenuTimer = null;
    }
    if (closeMenu) {
      document.removeEventListener('click', closeMenu);
    }
    anchorBtn.setAttribute('aria-expanded', 'false');
    menu.remove();
    if (restoreFocus && anchorBtn.isConnected) {
      anchorBtn.focus?.({ preventScroll: true });
    }
  };
  menu._dismissMenu = dismissMenu;

  const addMenuItem = (iconName, labelText, onClick, { danger = false, disabled = false } = {}) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `panel-overflow-item${danger ? ' is-danger' : ''}`;
    btn.setAttribute('role', 'menuitem');
    btn.setAttribute('tabindex', '-1');
    btn.disabled = disabled;
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = iconName;
    const span = document.createElement('span');
    span.textContent = labelText;
    btn.append(icon, span);
    btn.addEventListener('click', () => {
      dismissMenu({ restoreFocus: false });
      onClick();
    });
    menu.appendChild(btn);
  };

  if (panel.providerId === 'chatgpt') {
    const isImages = normalizeChatgptEntryMode(panel.chatgptEntryMode) === 'images';
    addMenuItem(
      isImages ? 'add_comment' : 'photo_camera',
      isImages ? '切换为普通「对话」模式' : '切换为「图像」生图模式（保留重新生成）',
      () => void setPanelChatgptEntryMode(panel, isImages ? 'chat' : 'images', { reload: true }),
      { disabled: broadcastGate.isActive() || workspaceBatchPending }
    );
  }

  addMenuItem(
    'refresh',
    getLocalizedText('workspaceRefreshChat', 'Refresh this chat'),
    () => void refreshPanel(panel),
    { disabled: broadcastGate.isActive() }
  );

  const canDuplicate = panels.length < MAX_PANELS && getProviderDescriptor(panel.providerId)?.customKind !== 'api';
  if (canDuplicate) {
    addMenuItem(
      'content_copy',
      getLocalizedText('workspaceDuplicateWindow', 'Duplicate this window'),
      () => void addPanel(panel.providerId),
      { disabled: broadcastGate.isActive() }
    );
  }

  addMenuItem(
    'swap_horiz',
    getLocalizedText('workspaceSwitchSite', 'Switch site'),
    () => void showProviderSwitcher(panelId, anchorBtn),
    { disabled: broadcastGate.isActive() }
  );

  if (isGeminiProvider(panel.providerId)) {
    const divider = document.createElement('div');
    divider.className = 'menu-custom-ai-divider';
    divider.setAttribute('role', 'separator');
    const row = document.createElement('div');
    row.className = 'panel-overflow-account-row';
    const label = document.createElement('span');
    label.className = 'panel-overflow-account-label';
    label.textContent = getLocalizedText('workspaceGeminiAccountLabel', 'Google account');
    const accountSelect = createGeminiAccountSelectElement(getPanelGeminiAccountIndex(panel));
    accountSelect.disabled = broadcastGate.isActive();
    accountSelect.addEventListener('click', (event) => event.stopPropagation());
    accountSelect.addEventListener('change', async (event) => {
      const value = event.target.value;
      dismissMenu({ restoreFocus: false });
      await updatePanelGeminiAccountIndex(panel, value, { persist: true, reloadPanel: true });
    });
    row.append(label, accountSelect);
    menu.append(divider, row);
  }

  const closeDivider = document.createElement('div');
  closeDivider.className = 'menu-custom-ai-divider';
  closeDivider.setAttribute('role', 'separator');
  menu.appendChild(closeDivider);

  addMenuItem(
    'close',
    getLocalizedText('workspaceCloseWindow', 'Close $1', [getPanelLabel(panel)]),
    () => removePanel(panel.id),
    { danger: true, disabled: panels.length <= 1 }
  );

  const rect = anchorBtn.getBoundingClientRect();
  menu.style.top = `${rect.bottom + 4}px`;
  menu.style.left = '8px';
  document.body.appendChild(menu);
  const menuWidth = menu.getBoundingClientRect().width;
  const alignedLeft = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
  menu.style.left = `${alignedLeft}px`;
  bindDropdownMenuKeyboardNavigation(menu, anchorBtn, dismissMenu);

  closeMenu = (e) => {
    if (!menu.contains(e.target) && e.target !== anchorBtn) {
      dismissMenu({ restoreFocus: false });
    }
  };
  closeMenuTimer = setTimeout(() => {
    closeMenuTimer = null;
    document.addEventListener('click', closeMenu);
  }, 0);
}

async function showProviderSwitcher(panelId, fallbackAnchor = null) {
  const enabledProviders = await getEnabledProviders();
  const panel = panels.find(p => p.id === panelId);
  if (!panel) return;
  const palette = getDropdownThemePalette();

  dismissExistingDropdownMenus('.panel-overflow-menu, .provider-switcher-menu, .add-panel-menu');

  const panelEl = document.getElementById(panelId);
  const triggerBtn = fallbackAnchor || panelEl?.querySelector('.panel-more-btn, .switch-provider-btn') || null;
  if (!triggerBtn) return;

  // Create a simple dropdown menu
  const menu = document.createElement('div');
  menu.className = 'provider-switcher-menu';
  menu.style.cssText = `
    position: fixed;
    background: ${palette.menuBackground};
    border: 1px solid ${palette.menuBorder};
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    z-index: 1000;
    min-width: 160px;
    padding: 8px 0;
  `;

  enabledProviders.forEach(provider => {
    const isSelected = provider.id === panel.providerId;
    const item = document.createElement('div');
    item.className = 'provider-switcher-item';
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '-1');
    item.dataset.providerId = provider.id;
    item.style.cssText = `
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      cursor: pointer;
      font-size: 14px;
      color: ${isSelected ? palette.selectedText : palette.menuText};
      ${isSelected ? `background: ${palette.selectedBackground};` : ''}
    `;

    const icon = createProviderIconImage(provider);
    icon.style.cssText = 'width: 20px; height: 20px;';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = provider.name;

    item.append(icon, nameSpan);
    appendMenuOriginBadgeIfCustom(item, nameSpan, provider.id);
    menu.appendChild(item);
  });

  let closeMenu = null;
  let closeMenuTimer = null;
  let dismissed = false;
  const dismissMenu = ({ restoreFocus = false } = {}) => {
    if (dismissed) return;
    dismissed = true;
    if (closeMenuTimer !== null) {
      clearTimeout(closeMenuTimer);
      closeMenuTimer = null;
    }
    if (closeMenu) {
      document.removeEventListener('click', closeMenu);
    }
    triggerBtn.setAttribute('aria-expanded', 'false');
    menu.remove();
    if (restoreFocus && triggerBtn.isConnected) {
      triggerBtn.focus?.({ preventScroll: true });
    }
  };
  menu._dismissMenu = dismissMenu;

  appendCustomAiMenuFooter(menu, dismissMenu);

  // Position menu near the panel
  const rect = triggerBtn.getBoundingClientRect();
  menu.style.top = rect.bottom + 4 + 'px';
  menu.style.left = rect.left + 'px';

  // Handle item clicks and hover/focus states before initial focus
  menu.querySelectorAll('.provider-switcher-item').forEach(item => {
    const applyItemActiveStyle = () => {
      if (item.dataset.providerId === panel.providerId) {
        item.style.background = palette.selectedBackground;
        item.style.color = palette.selectedText;
        return;
      }
      item.style.background = palette.itemHoverBackground;
      item.style.color = palette.menuText;
    };
    const resetItemStyle = () => {
      if (item.dataset.providerId === panel.providerId) {
        item.style.background = palette.selectedBackground;
        item.style.color = palette.selectedText;
      } else {
        item.style.background = '';
        item.style.color = palette.menuText;
      }
    };

    item.addEventListener('click', () => {
      switchPanelProvider(panelId, item.dataset.providerId);
      dismissMenu({ restoreFocus: false });
    });
    item.addEventListener('mouseenter', applyItemActiveStyle);
    item.addEventListener('focus', applyItemActiveStyle);
    item.addEventListener('mouseleave', () => {
      if (document.activeElement !== item) {
        resetItemStyle();
      }
    });
    item.addEventListener('blur', resetItemStyle);
  });

  document.body.appendChild(menu);
  clampMenuHorizontalPosition(menu, rect.left);
  bindDropdownMenuKeyboardNavigation(menu, triggerBtn, dismissMenu);

  // Close on outside click
  closeMenu = (e) => {
    if (!menu.contains(e.target)) {
      dismissMenu({ restoreFocus: false });
    }
  };
  closeMenuTimer = setTimeout(() => {
    closeMenuTimer = null;
    document.addEventListener('click', closeMenu);
  }, 0);
}

async function showAddPanelMenu() {
  if (broadcastGate.isActive()) return;
  if (panels.length >= MAX_PANELS) {
    showToast(`Maximum number of panels reached (${MAX_PANELS})`);
    return;
  }

  const enabledProviders = await getEnabledProviders();
  const availableProviders = enabledProviders.filter(provider => getProviderDescriptor(provider.id)?.customKind !== 'api' ||
    !panels.some(panel => panel.providerId === provider.id));

  dismissExistingDropdownMenus('.add-panel-menu, .provider-switcher-menu');

  const btn = document.getElementById('add-panel-btn');
  const rect = btn.getBoundingClientRect();
  const palette = getDropdownThemePalette();

  const menu = document.createElement('div');
  menu.className = 'add-panel-menu';
  menu.style.cssText = `
    position: fixed;
    top: ${rect.bottom + 4}px;
    left: ${rect.left}px;
    background: ${palette.menuBackground};
    border: 1px solid ${palette.menuBorder};
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    z-index: 1000;
    min-width: 160px;
    padding: 8px 0;
  `;

  if (availableProviders.length === 0) {
    const emptyStatus = document.createElement('div');
    emptyStatus.className = 'menu-all-providers-open';
    emptyStatus.setAttribute('aria-disabled', 'true');
    emptyStatus.textContent = getLocalizedText(
      'workspaceNoProviders',
      'No providers available'
    );
    menu.appendChild(emptyStatus);
  } else {
    availableProviders.forEach(provider => {
      const item = document.createElement('div');
      item.className = 'add-panel-item';
      item.setAttribute('role', 'menuitem');
      item.setAttribute('tabindex', '-1');
      item.dataset.providerId = provider.id;
      item.style.cssText = `
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        cursor: pointer;
        font-size: 14px;
        color: ${palette.menuText};
      `;

      const icon = createProviderIconImage(provider);
      icon.style.cssText = 'width: 20px; height: 20px;';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = provider.name;

      item.append(icon, nameSpan);
      appendMenuOriginBadgeIfCustom(item, nameSpan, provider.id);
      menu.appendChild(item);
    });
  }

  let closeMenu = null;
  let closeMenuTimer = null;
  let dismissed = false;
  const dismissMenu = ({ restoreFocus = false } = {}) => {
    if (dismissed) return;
    dismissed = true;
    if (closeMenuTimer !== null) {
      clearTimeout(closeMenuTimer);
      closeMenuTimer = null;
    }
    if (closeMenu) {
      document.removeEventListener('click', closeMenu);
    }
    btn.setAttribute('aria-expanded', 'false');
    menu.remove();
    if (restoreFocus && btn.isConnected) {
      btn.focus?.({ preventScroll: true });
    }
  };
  menu._dismissMenu = dismissMenu;

  appendCustomAiMenuFooter(menu, dismissMenu);

  menu.querySelectorAll('.add-panel-item').forEach(item => {
    const applyItemActiveStyle = () => {
      item.style.background = palette.itemHoverBackground;
      item.style.color = palette.menuText;
    };
    const resetItemStyle = () => {
      item.style.background = '';
      item.style.color = palette.menuText;
    };

    item.addEventListener('click', () => {
      addPanel(item.dataset.providerId);
      dismissMenu({ restoreFocus: false });
    });
    item.addEventListener('mouseenter', applyItemActiveStyle);
    item.addEventListener('focus', applyItemActiveStyle);
    item.addEventListener('mouseleave', () => {
      if (document.activeElement !== item) {
        resetItemStyle();
      }
    });
    item.addEventListener('blur', resetItemStyle);
  });

  document.body.appendChild(menu);
  clampMenuHorizontalPosition(menu, rect.left);
  bindDropdownMenuKeyboardNavigation(menu, btn, dismissMenu);

  closeMenu = (e) => {
    if (!menu.contains(e.target)) {
      dismissMenu({ restoreFocus: false });
    }
  };
  closeMenuTimer = setTimeout(() => {
    closeMenuTimer = null;
    document.addEventListener('click', closeMenu);
  }, 0);
}

// ===== Utility Functions =====
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

let workspaceToastTimer;

function showToast(message) {
  let toast = document.getElementById('workspace-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'workspace-toast';
    toast.setAttribute('role', 'status');
    (document.getElementById('main-content') || document.body).appendChild(toast);
  }
  clearTimeout(workspaceToastTimer);
  toast.hidden = false;
  toast.textContent = message;
  workspaceToastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

// ===== Prompt Editor Functions =====

// 打开提示词编辑器（新增或编辑）
function openPromptEditor(promptId = null) {
  currentEditingPromptId = promptId;
  const modal = document.getElementById('prompt-editor-modal');
  const title = document.getElementById('prompt-editor-title');
  const deleteBtn = document.getElementById('delete-prompt-btn');

  if (promptId) {
    // 编辑模式
    title.textContent = '编辑提示词模板';
    deleteBtn.style.display = 'block';
    // 加载现有提示词数据
    loadPromptForEditing(promptId);
  } else {
    // 新增模式
    title.textContent = '新建提示词模板';
    deleteBtn.style.display = 'none';
    clearPromptEditor();
  }

  modal.style.display = 'flex';
}

// 加载提示词数据到编辑器
async function loadPromptForEditing(promptId) {
  try {
    const prompt = await getPrompt(promptId);
    if (prompt) {
      document.getElementById('prompt-title-input').value = prompt.title || '';
      document.getElementById('prompt-content-input').value = prompt.content || '';
      document.getElementById('prompt-category-input').value = prompt.category || '';
      document.getElementById('prompt-tags-input').value = prompt.tags ? prompt.tags.join(', ') : '';
    }
  } catch (error) {
    console.error('Error loading prompt for editing:', error);
    showToast('Failed to load prompt');
  }
}

// 清空编辑器
function clearPromptEditor() {
  document.getElementById('prompt-title-input').value = '';
  document.getElementById('prompt-content-input').value = '';
  document.getElementById('prompt-category-input').value = '';
  document.getElementById('prompt-tags-input').value = '';
}

// 关闭编辑器
function closePromptEditor() {
  document.getElementById('prompt-editor-modal').style.display = 'none';
  currentEditingPromptId = null;
}

// 保存提示词
async function savePromptFromEditor() {
  const title = document.getElementById('prompt-title-input').value.trim();
  const content = document.getElementById('prompt-content-input').value.trim();
  const category = document.getElementById('prompt-category-input').value.trim();
  const tagsStr = document.getElementById('prompt-tags-input').value.trim();

  if (!title || !content) {
    alert('Title and content are required');
    return;
  }

  const tags = tagsStr ? tagsStr.split(',').map(t => t.trim()).filter(Boolean) : [];

  const promptData = { title, content, category, tags };

  try {
    if (currentEditingPromptId) {
      await updatePrompt(currentEditingPromptId, promptData);
      showToast('Prompt updated successfully');
    } else {
      await savePrompt(promptData);
      showToast('Prompt saved successfully');
    }

    closePromptEditor();
    await renderPromptList();
  } catch (error) {
    console.error('Error saving prompt:', error);
    showToast('Failed to save prompt');
  }
}

// 删除提示词
async function deletePromptFromEditor() {
  if (!currentEditingPromptId) return;

  if (confirm('Are you sure you want to delete this prompt?')) {
    try {
      await deletePrompt(currentEditingPromptId);
      showToast('Prompt deleted');
      closePromptEditor();
      await renderPromptList();
    } catch (error) {
      console.error('Error deleting prompt:', error);
      showToast('Failed to delete prompt');
    }
  }
}

// ===== Visual Studio Tools: Prompt Optimizer (DeepSeek), Director Bar, Role Tags, Pre-Send Annotator & Output Comparator =====

function renderWorkspaceModifierHint() {
  const hint = document.getElementById('workspace-modifier-hint');
  const summaryEl = document.getElementById('workspace-modifier-summary');
  const badge = document.getElementById('workspace-director-badge');
  if (!hint || !summaryEl) return;

  const dirCount = countDirectorSelections(workspaceDirectorState);
  if (badge) {
    badge.hidden = dirCount === 0;
    badge.textContent = dirCount > 0 ? String(dirCount) : '';
  }

  const parts = [];
  const imageAtts = uploadedAttachments.filter(att => att && !isDocumentAttachment(att));
  imageAtts.forEach((img, idx) => {
    const roleSpec = REFERENCE_ROLE_MAP[img.role || 'none'];
    const tags = [];
    if (roleSpec && roleSpec.id !== 'none') tags.push(roleSpec.label);
    if (img.annotated) tags.push('红笔标注');
    if (img.paddedRatio && img.paddedRatio !== 'orig') tags.push(`${img.paddedRatio}垫底`);
    if (tags.length) parts.push(`图${idx + 1}:${tags.join('/')}`);
  });
  const dirLabels = getDirectorSummaryLabels(workspaceDirectorState);
  if (dirLabels.length) parts.push(...dirLabels);

  if (!parts.length) {
    hint.hidden = true;
    summaryEl.textContent = '';
    return;
  }
  hint.hidden = false;
  summaryEl.textContent = `发送/优化自动生效：${parts.join(' · ')}`;
}

function openReferenceRoleMenu(attachment, anchorBtn) {
  const menu = document.getElementById('workspace-role-menu');
  if (!menu || !anchorBtn) return;
  activeRolePickerAttachmentId = attachment.id;

  const heading = document.createElement('div');
  heading.className = 'workspace-role-heading';
  heading.textContent = getLocalizedText('workspaceRefRoleMenuTitle', 'Assign reference role');

  const items = REFERENCE_ROLES.map((role) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'workspace-role-choice';
    btn.dataset.tone = role.tone;
    btn.setAttribute('aria-pressed', String((attachment.role || 'none') === role.id));

    const labelSpan = document.createElement('span');
    labelSpan.className = 'workspace-role-choice-label';
    labelSpan.textContent = role.label;

    const descSpan = document.createElement('span');
    descSpan.className = 'workspace-role-choice-desc';
    descSpan.textContent = role.instruction || '不额外注入特定角色约束，按通用参考图处理';

    btn.append(labelSpan, descSpan);
    btn.addEventListener('click', () => {
      const target = uploadedAttachments.find(item => item.id === activeRolePickerAttachmentId);
      if (target) {
        target.role = role.id;
        workspaceAutocompleteCache.clear();
        renderAttachmentPreviews();
        updateWorkspaceComposer();
        if (document.getElementById('unified-input')?.value?.trim()) {
          workspaceTabAutocompleteState.dismissedDraft = '';
          schedulePromptAutocomplete();
        }
      }
      menu.hidePopover?.();
    });
    return btn;
  });

  menu.replaceChildren(heading, ...items);
  const rect = anchorBtn.getBoundingClientRect();
  const cardEl = anchorBtn.closest('.image-preview-item');
  const cardRect = cardEl ? cardEl.getBoundingClientRect() : rect;
  const width = Math.min(390, window.innerWidth - 24);
  menu.style.width = `${width}px`;
  menu.style.bottom = 'auto';
  menu.style.top = '12px';
  menu.style.left = '12px';
  menu.showPopover?.();

  // Place right beside the reference image card when space permits so the thumbnail is NEVER covered!
  const menuHeight = menu.offsetHeight || 340;
  let nextLeft;
  let nextTop;
  if (window.innerWidth - cardRect.right >= width + 20) {
    nextLeft = cardRect.right + 10;
    nextTop = Math.max(12, Math.min(window.innerHeight - menuHeight - 12, cardRect.top));
  } else {
    nextLeft = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left));
    if (window.innerHeight - rect.bottom >= menuHeight + 16) {
      nextTop = rect.bottom + 8;
    } else if (cardRect.top >= menuHeight + 16) {
      nextTop = cardRect.top - menuHeight - 8;
    } else {
      nextTop = Math.max(12, Math.min(window.innerHeight - menuHeight - 12, rect.bottom + 8));
    }
  }
  menu.style.left = `${Math.round(nextLeft)}px`;
  menu.style.top = `${Math.round(nextTop)}px`;
}

async function resolveGeneratedImageDataUrl(payload) {
  if (!payload) return null;
  if (typeof payload.dataUrl === 'string' && payload.dataUrl.startsWith('data:image/')) {
    return {
      dataUrl: payload.dataUrl,
      mimeType: payload.mimeType || 'image/png',
      size: payload.size || Math.round((payload.dataUrl.length * 3) / 4),
      width: payload.width || 0,
      height: payload.height || 0,
      alt: payload.alt || '',
      conversationUrl: payload.conversationUrl || ''
    };
  }
  if (typeof payload.imageUrl === 'string' && /^https?:\/\//i.test(payload.imageUrl)) {
    const res = await chrome.runtime.sendMessage({
      action: 'studioFetchImageAsDataUrl',
      url: payload.imageUrl
    });
    if (res?.success && res.dataUrl) {
      return {
        dataUrl: res.dataUrl,
        mimeType: res.mimeType || 'image/png',
        size: res.size || Math.round((res.dataUrl.length * 3) / 4),
        width: payload.width || 0,
        height: payload.height || 0,
        alt: payload.alt || '',
        conversationUrl: payload.conversationUrl || ''
      };
    }
  }
  return null;
}

async function handleUseGeneratedImageAsReference(panel, payload) {
  if (broadcastGate.isActive()) {
    showToast('当前正在发送中，请稍后再添加参考图');
    return;
  }
  if (uploadedAttachments.length >= MAX_ATTACHMENT_COUNT) {
    showToast(getLocalizedText('msgAttachmentMaxCount', 'Maximum $1 attachments allowed', [String(MAX_ATTACHMENT_COUNT)]));
    return;
  }
  const resolved = await resolveGeneratedImageDataUrl(payload);
  if (!resolved?.dataUrl) {
    showToast('未能提取该成品图，请先下载后再拖入参考图栏');
    return;
  }
  if (panel) {
    void workspaceBatchHistory?.updateBatchPanelSession(panel.lastHistoryBatchId, panel.id, {
      conversationUrl: panel.currentUrl || panel.savedConversationUrl || resolved.conversationUrl || '',
      outputDataUrl: resolved.dataUrl
    });
  }
  const panelLabel = panel ? getPanelLabel(panel) : 'AI';
  const ext = resolved.mimeType === 'image/jpeg' ? '.jpg' : resolved.mimeType === 'image/webp' ? '.webp' : '.png';
  const safeBase = panelLabel.replace(/[^\w\u4e00-\u9fa5-]+/g, '_').replace(/^_+|_+$/g, '') || 'generated';
  const uniqueName = resolveUniqueAttachmentName(`${safeBase}_ref${ext}`, ext, uploadedAttachments);
  uploadedAttachments.push({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    kind: 'image',
    name: uniqueName,
    type: resolved.mimeType,
    ext,
    size: resolved.size,
    dataUrl: resolved.dataUrl,
    originalDataUrl: resolved.dataUrl,
    role: 'none',
    annotated: false,
    paddedRatio: 'orig'
  });
  if (workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  }
  renderAttachmentPreviews();
  updateWorkspaceComposer();
  focusUnifiedInput({ force: false });
  showToast(getLocalizedText('workspaceAddedRefFromPanel', 'Added generated image from $1 as reference', [panelLabel]));
}

function collectGeneratedImagesFromPanel(panel, limit = 6) {
  if (!panel || !WORKSPACE_WEB_PROVIDERS.includes(panel.providerId) || !panel.bridgeReady) {
    return Promise.resolve([]);
  }
  const requestId = `collect_${panel.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingImageCollectWaiters.delete(requestId);
      resolve([]);
    }, 3500);
    pendingImageCollectWaiters.set(requestId, { resolve, timer });
    postToPanelFrame(panel, {
      type: 'PRISMCANVAS_IMAGE_STUDIO_COLLECT',
      context: 'multi-panel',
      requestId,
      limit
    });
  });
}

async function handleRegenerateGeneratedImage(panel, payload) {
  if (!panel || !panels.includes(panel)) return;
  if (broadcastGate.isActive() || workspaceBatchPending) {
    showToast('当前正在发送中，请稍候再试');
    return;
  }
  const turnPrompt = typeof payload?.promptText === 'string' ? payload.promptText.trim() : '';
  const fallbackText = typeof lastSentDraft?.text === 'string' ? lastSentDraft.text.trim() : '';
  const promptToSend = turnPrompt || fallbackText;
  // Re-attach lastSentDraft attachments if the prompt came from or matches the last sent generation
  const useLastAttachments = Array.isArray(lastSentDraft?.attachments) && lastSentDraft.attachments.length > 0 &&
    (!turnPrompt || !fallbackText || turnPrompt.includes(fallbackText) || fallbackText.includes(turnPrompt));
  const attachmentsToSend = useLastAttachments ? lastSentDraft.attachments : [];

  if (!promptToSend && attachmentsToSend.length === 0) {
    selectWorkspaceTarget(panel.id);
    if (workspaceStageMode === 'review') {
      setWorkspaceStage('balanced');
    }
    focusUnifiedInput({ force: true });
    showToast(`已选中 ${getPanelLabel(panel)}，请输入需求重新生成`);
    return;
  }

  showToast(`正在让 ${getPanelLabel(panel)} 重新生成…`);
  await broadcastMessage(promptToSend, true, panel, {
    skipDirectModifiers: Boolean(turnPrompt && (!fallbackText || turnPrompt !== fallbackText)),
    overrideAttachments: attachmentsToSend
  });
}

async function handleForceImagesModeRetry(panel, payload) {
  if (!panel || !panels.includes(panel) || panel.providerId !== 'chatgpt') return;
  if (broadcastGate.isActive() || workspaceBatchPending) {
    showToast('当前正在发送中，请稍候再试');
    return;
  }
  const turnPrompt = typeof payload?.promptText === 'string' ? payload.promptText.trim() : '';
  const fallbackText = typeof lastSentDraft?.text === 'string' ? lastSentDraft.text.trim() : '';
  const latestHistoryEntry = workspaceBatchHistory?.getEntries?.()?.[0] || null;
  const promptToSend = turnPrompt || fallbackText || (latestHistoryEntry?.rawText || latestHistoryEntry?.compiledText || '').trim();

  let attachmentsToSend = [];
  if (Array.isArray(lastSentDraft?.attachments) && lastSentDraft.attachments.length > 0 &&
      (!turnPrompt || !fallbackText || turnPrompt.includes(fallbackText) || fallbackText.includes(turnPrompt))) {
    attachmentsToSend = lastSentDraft.attachments;
  } else if (Array.isArray(latestHistoryEntry?.attachments) && latestHistoryEntry.attachments.length > 0) {
    const histText = (latestHistoryEntry.rawText || latestHistoryEntry.compiledText || '').trim();
    if (!turnPrompt || !histText || turnPrompt.includes(histText) || histText.includes(turnPrompt)) {
      attachmentsToSend = latestHistoryEntry.attachments;
    }
  }

  await setPanelChatgptEntryMode(panel, 'images', { reload: true });
  if (!promptToSend && attachmentsToSend.length === 0) {
    selectWorkspaceTarget(panel.id);
    if (workspaceStageMode === 'review') setWorkspaceStage('balanced');
    focusUnifiedInput({ force: true });
    return;
  }

  // Wait for https://chatgpt.com/images frame & fresh-chat preparation to become ready
  const deadline = Date.now() + 14000;
  while (Date.now() < deadline && panels.includes(panel)) {
    if (panel.bridgeReady && !panel.freshChatReset && panel.state !== 'loading') break;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  if (!panels.includes(panel) || !panel.bridgeReady || panel.freshChatReset) {
    showToast('已切换到 ChatGPT「图像」生图模式，页面就绪后可点击重发');
    return;
  }

  showToast(`已在 ${getPanelLabel(panel)}「图像」模式中重新发起生图…`);
  await broadcastMessage(promptToSend, true, panel, {
    skipDirectModifiers: Boolean(turnPrompt && (!fallbackText || turnPrompt !== fallbackText)),
    overrideAttachments: attachmentsToSend
  });
}

async function handleZoomGeneratedImage(panel, payload) {
  if (!workspaceComparator) return;
  const resolved = await resolveGeneratedImageDataUrl(payload);
  if (!resolved?.dataUrl) {
    showToast('未能读取该高清图片，请稍后重试或点击原网页查看');
    return;
  }
  if (panel) {
    void workspaceBatchHistory?.updateBatchPanelSession(panel.lastHistoryBatchId, panel.id, {
      conversationUrl: panel.currentUrl || panel.savedConversationUrl || resolved.conversationUrl || '',
      outputDataUrl: resolved.dataUrl
    });
  }
  const panelLabel = panel ? getPanelLabel(panel) : 'AI';
  workspaceComparator.openSingleImage({
    panelId: panel?.id || 'single',
    label: panelLabel,
    providerId: panel?.providerId || '',
    image: resolved,
    initialScale: 1
  });

  // Non-blocking background enrichment: load sibling windows' latest images so top switcher tabs appear seamlessly
  const candidates = panels.filter((p) => WORKSPACE_WEB_PROVIDERS.includes(p.providerId));
  if (candidates.length > 1) {
    void Promise.all(
      candidates.map(async (p) => {
        const rawImages = await collectGeneratedImagesFromPanel(p, 4);
        const imgs = [];
        for (const item of rawImages) {
          const fetched = await resolveGeneratedImageDataUrl(item);
          if (fetched?.dataUrl) imgs.push(fetched);
        }
        return {
          panelId: p.id,
          label: getPanelLabel(p),
          providerId: p.providerId,
          images: imgs
        };
      })
    ).then((siblingEntries) => {
      workspaceComparator?.mergeSiblingResults(siblingEntries, panel?.id, resolved);
    });
  }
}

async function openWorkspaceComparator() {
  if (!workspaceComparator) return;
  workspaceComparator.openLoading();
  const candidates = panels.filter(p => WORKSPACE_WEB_PROVIDERS.includes(p.providerId));
  const rawResults = await Promise.all(
    candidates.map(async (panel) => {
      const rawImages = await collectGeneratedImagesFromPanel(panel, 6);
      const resolved = [];
      for (const item of rawImages) {
        const fetched = await resolveGeneratedImageDataUrl(item);
        if (fetched?.dataUrl) {
          resolved.push(fetched);
        }
      }
      if (resolved[0]?.dataUrl) {
        void workspaceBatchHistory?.updateBatchPanelSession(panel.lastHistoryBatchId, panel.id, {
          conversationUrl: panel.currentUrl || panel.savedConversationUrl || resolved[0].conversationUrl || '',
          outputDataUrl: resolved[0].dataUrl
        });
      }
      return {
        panelId: panel.id,
        label: getPanelLabel(panel),
        providerId: panel.providerId,
        images: resolved
      };
    })
  );
  workspaceComparator.setResults(rawResults);
}

async function removeCustomDirectorOption(optionId) {
  const current = getRuntimeCustomDirectorOptions();
  const nextCustom = current.filter((item) => item.id !== optionId);
  if (workspaceDirectorState.frame === optionId) workspaceDirectorState.frame = null;
  if (workspaceDirectorState.lighting === optionId) workspaceDirectorState.lighting = null;
  workspaceDirectorState.guard = (workspaceDirectorState.guard || []).filter((id) => id !== optionId);
  workspaceDirectorState.custom = (workspaceDirectorState.custom || []).filter((id) => id !== optionId);
  workspaceOptimizerSettings = await saveOptimizerSettings({ customDirectorOptions: nextCustom });
  workspaceAutocompleteCache.clear();
  renderWorkspaceDirectorBar();
  renderWorkspaceModifierHint();
  showToast('已删除自定义导演参数');
}

function renderWorkspaceDirectorBar() {
  const container = document.getElementById('workspace-director-groups');
  if (!container) return;
  const customPool = getRuntimeCustomDirectorOptions();
  const groupsToRender = [
    ...DIRECTOR_GROUPS.map((g) => ({
      ...g,
      mergedOptions: [
        ...g.options.map((o) => ({ ...o, isCustom: false })),
        ...customPool.filter((c) => c.groupId === g.id)
      ]
    })),
    {
      id: 'custom',
      label: '自定义项',
      multi: true,
      mergedOptions: customPool.filter((c) => c.groupId === 'custom')
    }
  ];

  const rows = groupsToRender.map((group) => {
    const row = document.createElement('div');
    row.className = 'director-group-row';
    row.dataset.groupRow = group.id;

    const label = document.createElement('span');
    label.className = 'director-group-label';
    label.textContent = group.label;

    const chips = document.createElement('div');
    chips.className = 'director-chip-list';

    for (const opt of group.mergedOptions) {
      const stateBucket = Array.isArray(workspaceDirectorState[group.id])
        ? workspaceDirectorState[group.id]
        : [];
      const isSelected = group.multi
        ? stateBucket.includes(opt.id)
        : workspaceDirectorState[group.id] === opt.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = opt.isCustom ? 'director-chip is-custom' : 'director-chip';
      btn.dataset.group = group.id;
      btn.dataset.option = opt.id;
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.title = opt.promptZh || opt.label;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        if (group.multi) {
          if (!Array.isArray(workspaceDirectorState[group.id])) {
            workspaceDirectorState[group.id] = [];
          }
          const list = workspaceDirectorState[group.id];
          const idx = list.indexOf(opt.id);
          if (idx >= 0) list.splice(idx, 1);
          else list.push(opt.id);
        } else {
          workspaceDirectorState[group.id] = workspaceDirectorState[group.id] === opt.id ? null : opt.id;
        }
        workspaceAutocompleteCache.clear();
        renderWorkspaceDirectorBar();
        renderWorkspaceModifierHint();
        if (document.getElementById('unified-input')?.value?.trim()) {
          workspaceTabAutocompleteState.dismissedDraft = '';
          schedulePromptAutocomplete();
        }
      });

      if (opt.isCustom) {
        const wrap = document.createElement('span');
        wrap.className = 'director-chip-custom-wrap';
        if (isSelected) wrap.dataset.selected = 'true';
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'director-chip-remove';
        rmBtn.dataset.removeOption = opt.id;
        rmBtn.title = `删除「${opt.label}」`;
        rmBtn.setAttribute('aria-label', `删除自定义参数 ${opt.label}`);
        rmBtn.textContent = '×';
        rmBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          void removeCustomDirectorOption(opt.id);
        });
        wrap.append(btn, rmBtn);
        chips.appendChild(wrap);
      } else {
        chips.appendChild(btn);
      }
    }

    if (group.id === 'custom') {
      const quickAddBtn = document.createElement('button');
      quickAddBtn.type = 'button';
      quickAddBtn.className = 'director-chip director-chip-add-inline';
      quickAddBtn.textContent = group.mergedOptions.length > 0 ? '+ 新增' : '+ 添加自定义常用参数';
      quickAddBtn.title = '添加团队或个人常用的镜头、材质、品牌规范等自定义导演参数';
      quickAddBtn.addEventListener('click', () => {
        openCustomDirectorCreator('custom');
      });
      chips.appendChild(quickAddBtn);
    }

    row.append(label, chips);
    return row;
  });
  container.replaceChildren(...rows);
}

function openCustomDirectorCreator(defaultGroup = 'custom') {
  const form = document.getElementById('director-custom-form');
  const groupSel = document.getElementById('director-custom-group');
  const labelInput = document.getElementById('director-custom-label');
  const promptInput = document.getElementById('director-custom-prompt');
  if (!form || !labelInput) return;
  form.hidden = false;
  if (groupSel && defaultGroup) groupSel.value = defaultGroup;
  labelInput.focus();
}

async function submitCustomDirectorCreator() {
  const form = document.getElementById('director-custom-form');
  const groupSel = document.getElementById('director-custom-group');
  const labelInput = document.getElementById('director-custom-label');
  const promptInput = document.getElementById('director-custom-prompt');
  if (!labelInput) return;
  const label = labelInput.value.trim();
  if (!label) {
    labelInput.focus();
    showToast('请先输入自定义参数名称');
    return;
  }
  const promptZh = (promptInput?.value || '').trim() || label;
  const groupId = ['custom', 'frame', 'lighting', 'guard'].includes(groupSel?.value) ? groupSel.value : 'custom';
  const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nextCustom = normalizeCustomDirectorOptions([
    ...getRuntimeCustomDirectorOptions(),
    { id, groupId, label, promptZh, promptEn: promptZh }
  ]);
  setRuntimeCustomDirectorOptions(nextCustom);

  if (groupId === 'frame' || groupId === 'lighting') {
    workspaceDirectorState[groupId] = id;
  } else {
    if (!Array.isArray(workspaceDirectorState[groupId])) workspaceDirectorState[groupId] = [];
    if (!workspaceDirectorState[groupId].includes(id)) workspaceDirectorState[groupId].push(id);
  }

  workspaceOptimizerSettings = await saveOptimizerSettings({ customDirectorOptions: nextCustom });
  workspaceAutocompleteCache.clear();
  labelInput.value = '';
  if (promptInput) promptInput.value = '';
  if (form) form.hidden = true;
  renderWorkspaceDirectorBar();
  renderWorkspaceModifierHint();
  showToast(`已添加并启用导演参数「${label}」`);
}

function resolveEndpointLabel(rawEndpoint = '') {
  try {
    const host = new URL(normalizeStudioEndpointUrl(rawEndpoint)).hostname.toLowerCase();
        if (host.includes('generativelanguage.googleapis.com')) return 'Gemini官方';
    if (host.includes('deepseek')) return 'DeepSeek';
    if (host.includes('siliconflow')) return '硅基流动';
    if (host.includes('openrouter')) return 'OpenRouter';
    if (host === 'api.openai.com') return 'OpenAI';
    return host;
  } catch {
    return 'AI';
  }
}

function getEffectiveAiSettings() {
  const directKey = String(workspaceOptimizerSettings.apiKey || '').trim();
  if (directKey) {
    const endpoint = workspaceOptimizerSettings.endpoint || DEFAULT_OPTIMIZER_SETTINGS.endpoint;
    const model = workspaceOptimizerSettings.model || DEFAULT_OPTIMIZER_SETTINGS.model;
    return {
      ...workspaceOptimizerSettings,
      apiKey: directKey,
      endpoint,
      model,
      keySource: 'studio',
      providerLabel: resolveEndpointLabel(endpoint)
    };
  }
  if (workspaceReusableApiProviders.length > 0) {
    const preferredId = workspaceOptimizerSettings.preferredCustomProviderId || '';
    const reused = workspaceReusableApiProviders.find((p) => p.providerId === preferredId) || workspaceReusableApiProviders[0];
    return {
      ...workspaceOptimizerSettings,
      apiKey: reused.apiKey,
      endpoint: reused.endpointUrl,
      model: reused.model || DEFAULT_OPTIMIZER_SETTINGS.model,
      keySource: 'custom-provider',
      reusedProviderId: reused.providerId,
      providerLabel: reused.name || resolveEndpointLabel(reused.endpointUrl)
    };
  }
  return {
    ...workspaceOptimizerSettings,
    apiKey: '',
    keySource: 'none',
    providerLabel: ''
  };
}

async function refreshAvailableCustomApiProviders() {
  try {
    const descriptors = listProviderDescriptors().filter(
      (d) => d && d.access === 'custom' && d.customKind === 'api' && d.apiConfig?.endpointUrl
    );
    const records = await Promise.all(
      descriptors.map(async (d) => {
        try {
          const rec = await getCustomApiKeyRecord(d.id);
          if (!rec?.apiKey?.trim()) return null;
          return {
            providerId: d.id,
            name: d.name || d.apiConfig.model || '自定义 API',
            endpointUrl: d.apiConfig.endpointUrl,
            model: d.apiConfig.model || 'deepseek-chat',
            apiKey: rec.apiKey.trim()
          };
        } catch {
          return null;
        }
      })
    );
    workspaceReusableApiProviders = records.filter(Boolean);
  } catch {
    workspaceReusableApiProviders = [];
  }
  workspaceAutocompleteCache.clear();
  syncOptimizerEngineBadge();
  syncTabAutocompleteToggleUi();
  const aiModal = document.getElementById('workspace-ai-config-modal');
  if (aiModal && aiModal.style.display === 'flex') {
    renderAiConfigModalStatus();
  }
}

function syncOptimizerEngineBadge() {
  const badge = document.getElementById('optimizer-engine-badge');
  if (!badge) return;
  const effective = getEffectiveAiSettings();
  const hasKey = Boolean(effective.apiKey);
  badge.dataset.engine = hasKey ? 'deepseek' : 'local';
  if (!hasKey) {
    badge.textContent = '未配 AI Key（点击右侧配置 Flash）';
  } else if (effective.keySource === 'custom-provider') {
    badge.textContent = `复用 ${effective.providerLabel} · ${effective.model}`;
  } else {
    badge.textContent = `${effective.providerLabel} · ${effective.model}`;
  }
}

function populateOptimizerConfigFields() {
  const keyInput = document.getElementById('optimizer-api-key');
  const modelSelect = document.getElementById('optimizer-model-select');
  const modelCustom = document.getElementById('optimizer-model-custom');
  const endpointInput = document.getElementById('optimizer-endpoint');
  if (keyInput) keyInput.value = workspaceOptimizerSettings.apiKey || '';
  if (endpointInput) endpointInput.value = workspaceOptimizerSettings.endpoint || DEFAULT_OPTIMIZER_SETTINGS.endpoint;
  const savedModel = workspaceOptimizerSettings.model || DEFAULT_OPTIMIZER_SETTINGS.model;
  const presetModels = new Set([
    'gemini-3-flash-preview',
    'gemini-2.5-flash',
    'gemini-flash-latest',
    'deepseek-chat',
    'gpt-4o-mini'
  ]);
  if (modelSelect && modelCustom) {
    if (presetModels.has(savedModel)) {
      modelSelect.value = savedModel;
      modelCustom.hidden = true;
      modelCustom.value = '';
    } else {
      modelSelect.value = '__custom__';
      modelCustom.hidden = false;
      modelCustom.value = savedModel;
    }
  }
  syncOptimizerEngineBadge();
}

function renderOptimizerOutput(result) {
  workspaceLastOptimizerResult = result;
  const warningEl = document.getElementById('optimizer-warning');
  const singleView = document.getElementById('optimizer-single-view');
  const variantsView = document.getElementById('optimizer-variants-view');
  const errorEl = document.getElementById('optimizer-error');
  if (errorEl) errorEl.hidden = true;

  if (warningEl) {
    warningEl.hidden = !result.warning;
    warningEl.textContent = result.warning || '';
  }

  if (result.mode === 'variants') {
    if (singleView) singleView.hidden = true;
    if (variantsView) variantsView.hidden = false;
    const grid = document.getElementById('optimizer-variants-grid');
    if (grid) {
      const cards = (result.variants || []).map((variant, idx) => {
        const card = document.createElement('div');
        card.className = 'optimizer-variant-card';

        const head = document.createElement('div');
        head.className = 'optimizer-variant-head';
        const title = document.createElement('span');
        title.className = 'optimizer-variant-title';
        title.textContent = variant.title || `方案 ${String.fromCharCode(65 + idx)}`;
        const tag = document.createElement('span');
        tag.className = 'optimizer-variant-tag';
        tag.textContent = variant.tag || '方向';
        head.append(title, tag);

        const ta = document.createElement('textarea');
        ta.className = 'optimizer-variant-text';
        ta.rows = 4;
        ta.value = variant.prompt || '';
        ta.addEventListener('input', () => {
          variant.prompt = ta.value;
        });

        const foot = document.createElement('div');
        foot.className = 'optimizer-variant-foot';
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'optimizer-mini-btn';
        useBtn.textContent = '填入输入框';
        useBtn.addEventListener('click', () => {
          applyOptimizedPromptToComposer(ta.value, false);
        });
        const sendOneBtn = document.createElement('button');
        sendOneBtn.type = 'button';
        sendOneBtn.className = 'optimizer-mini-btn';
        sendOneBtn.textContent = '仅发此案';
        sendOneBtn.addEventListener('click', () => {
          applyOptimizedPromptToComposer(ta.value, true);
        });
        foot.append(useBtn, sendOneBtn);

        card.append(head, ta, foot);
        return card;
      });
      grid.replaceChildren(...cards);
    }
    const hint = document.getElementById('optimizer-variants-hint');
    if (hint) {
      const selectedCount = panels.filter(p => p.selected).length;
      const effective = getEffectiveAiSettings();
      hint.textContent = result.source === 'deepseek'
        ? `由 ${effective.providerLabel || 'AI'} (${result.model || effective.model}) 生成 · 将把 3 套方案分发给已选的 ${selectedCount} 个窗口`
        : `本地离线生成（点击「配Key」接入 AI 模型效果更佳）· 将分发给当前已选的 ${selectedCount} 个窗口`;
    }
    return;
  }

  if (variantsView) variantsView.hidden = true;
  if (singleView) singleView.hidden = false;
  const checklistEl = document.getElementById('optimizer-checklist');
  if (checklistEl) {
    const pills = (result.checklist || []).map((item) => {
      const span = document.createElement('span');
      span.className = 'optimizer-check-pill';
      span.textContent = `✓ ${item}`;
      return span;
    });
    checklistEl.replaceChildren(...pills);
  }
  const textarea = document.getElementById('optimizer-result-text');
  if (textarea) textarea.value = result.prompt || '';
  const sourceNote = document.getElementById('optimizer-source-note');
  if (sourceNote) {
    const effective = getEffectiveAiSettings();
    sourceNote.textContent = result.source === 'deepseek'
      ? `由 ${effective.providerLabel || 'AI'} (${result.model || effective.model || 'deepseek-chat'}) 生成，可直接微调后采纳`
      : '本地离线结构化结果 · 点击右上角「AI 接口配置」或底栏「配Key」即可开启大模型智能改写';
  }
}

function applyOptimizedPromptToComposer(optimizedText, sendImmediately = false) {
  const input = document.getElementById('unified-input');
  const panel = document.getElementById('workspace-optimizer-panel');
  if (!input) return;
  const cleaned = String(optimizedText || '').trim();
  if (!cleaned) return;
  clearPromptAutocomplete();
  input.value = cleaned;
  workspaceTabAutocompleteState.dismissedDraft = cleaned;
  resizeTextarea();
  updateWorkspaceComposer();
  if (sendImmediately) {
    closeWorkspaceOptimizerPanel({ restoreStage: false });
    void broadcastMessage(cleaned, true, null, { skipDirectModifiers: true });
  } else {
    closeWorkspaceOptimizerPanel({ restoreStage: true });
    focusUnifiedInput({ force: true });
  }
}

// ===== Real-Time AI Whole-Prompt Optimization & Inline Tab Autocomplete =====

function isTabAutocompleteEnabled() {
  return workspaceOptimizerSettings.tabAutocomplete !== false;
}

function getTabRealtimeMode() {
  return workspaceOptimizerSettings.tabMode === 'suffix' ? 'suffix' : 'rewrite';
}

function getAutocompleteContextKey(draft) {
  const effective = getEffectiveAiSettings();
  const hasKey = Boolean(effective.apiKey);
  const tabMode = getTabRealtimeMode();
  const roles = uploadedAttachments
    .filter((att) => att && !isDocumentAttachment(att))
    .map((att) => `${att.role || 'none'}:${att.annotated ? 1 : 0}:${att.paddedRatio || 'orig'}`)
    .join(',');
  const dir = `${workspaceDirectorState.frame || ''}|${workspaceDirectorState.lighting || ''}|${(workspaceDirectorState.guard || []).join(',')}|${(workspaceDirectorState.custom || []).join(',')}`;
  const modelTag = hasKey ? `${effective.endpoint}|${effective.model}` : 'local';
  return `${tabMode}|${hasKey ? 'ai' : 'loc'}|${modelTag}|${roles}|${dir}|${draft}`;
}

function isCaretAtTextareaEnd(textarea) {
  if (!textarea) return false;
  return textarea.selectionStart === textarea.value.length && textarea.selectionEnd === textarea.value.length;
}

function hasActivePromptGhost() {
  const textarea = document.getElementById('unified-input');
  if (!textarea || !isTabAutocompleteEnabled()) return false;
  if (textarea.value !== workspaceTabAutocompleteState.draft) return false;
  if (getTabRealtimeMode() === 'rewrite') {
    return Boolean(workspaceTabAutocompleteState.fullPrompt);
  }
  return Boolean(workspaceTabAutocompleteState.suffix && isCaretAtTextareaEnd(textarea));
}

function syncPromptGhostScroll() {
  const textarea = document.getElementById('unified-input');
  const ghost = document.getElementById('workspace-prompt-ghost');
  if (!textarea || !ghost || ghost.hidden) return;
  ghost.style.width = `${textarea.clientWidth}px`;
  ghost.scrollTop = textarea.scrollTop;
}

function renderPromptGhostOverlay() {
  const textarea = document.getElementById('unified-input');
  const ghost = document.getElementById('workspace-prompt-ghost');
  const pill = document.getElementById('workspace-autocomplete-pill');
  const engineEl = document.getElementById('workspace-autocomplete-engine');
  const acceptBtn = document.getElementById('workspace-autocomplete-accept');
  const dismissBtn = document.getElementById('workspace-autocomplete-dismiss');
  const rewriteCard = document.getElementById('workspace-realtime-opt-card');
  const rewriteSpinner = document.getElementById('workspace-realtime-opt-spinner');
  const rewriteSpark = document.getElementById('workspace-realtime-opt-spark');
  const rewriteBadge = document.getElementById('workspace-realtime-opt-badge');
  const rewriteCfgLink = document.getElementById('workspace-realtime-config-link');
  const rewriteActions = document.getElementById('workspace-realtime-opt-actions');
  const rewriteBody = document.getElementById('workspace-realtime-opt-body');
  const undoBar = document.getElementById('workspace-realtime-undo-bar');
  if (!textarea || !ghost) return;

  const mode = getTabRealtimeMode();
  const effective = getEffectiveAiSettings();

  // Undo bar after Tab whole-prompt replacement
  if (undoBar) {
    const canUndo = Boolean(
      workspaceTabAutocompleteState.undoOriginalDraft &&
      workspaceTabAutocompleteState.undoReplacedText &&
      textarea.value === workspaceTabAutocompleteState.undoReplacedText
    );
    undoBar.hidden = !canUndo;
  }

  if (mode === 'rewrite') {
    // Hide suffix ghost overlay & legacy pill in whole-prompt rewrite mode
    ghost.hidden = true;
    if (pill) {
      pill.hidden = true;
      pill.dataset.state = 'idle';
    }
    if (rewriteCard) {
      const hasRewrite = Boolean(
        isTabAutocompleteEnabled() &&
        workspaceTabAutocompleteState.fullPrompt &&
        textarea.value === workspaceTabAutocompleteState.draft
      );
      const isLoading = Boolean(isTabAutocompleteEnabled() && workspaceTabAutocompleteState.loading && !hasRewrite);
      rewriteCard.hidden = !hasRewrite && !isLoading;
      if (isLoading) {
        rewriteCard.dataset.state = 'loading';
        rewriteCard.dataset.source = 'ai';
        if (rewriteSpinner) rewriteSpinner.hidden = false;
        if (rewriteSpark) rewriteSpark.hidden = true;
        if (rewriteCfgLink) rewriteCfgLink.hidden = true;
        if (rewriteActions) rewriteActions.hidden = true;
        if (rewriteBadge) {
          rewriteBadge.textContent = `AI 正在实时优化提示词 · ${effective.providerLabel || 'AI'} (${effective.model})`;
        }
        if (rewriteBody) {
          rewriteBody.textContent = '正在结合你的输入意图、参考图与导演参数生成完整生图提示词，生成后按 Tab 键一键替换…';
        }
      } else if (hasRewrite) {
        const isAi = workspaceTabAutocompleteState.source === 'ai';
        rewriteCard.dataset.state = 'ready';
        rewriteCard.dataset.source = isAi ? 'ai' : 'local';
        if (rewriteSpinner) rewriteSpinner.hidden = true;
        if (rewriteSpark) rewriteSpark.hidden = false;
        if (rewriteActions) rewriteActions.hidden = false;
        if (isAi) {
          const pLabel = workspaceTabAutocompleteState.providerLabel || effective.providerLabel || 'AI';
          const mLabel = workspaceTabAutocompleteState.model || effective.model || '';
          if (rewriteBadge) {
            rewriteBadge.textContent = `AI 实时优化建议 · ${pLabel}${mLabel ? ` (${mLabel})` : ''}`;
          }
          if (rewriteCfgLink) rewriteCfgLink.hidden = true;
        } else if (workspaceTabAutocompleteState.apiError) {
          if (rewriteBadge) {
            rewriteBadge.textContent = `本地优化兜底（${workspaceTabAutocompleteState.apiError}）`;
          }
          if (rewriteCfgLink) {
            rewriteCfgLink.hidden = false;
            rewriteCfgLink.textContent = '检查 AI 接口配置';
          }
        } else {
          if (rewriteBadge) {
            rewriteBadge.textContent = '本地基础优化预览（尚未接入 AI 大模型）';
          }
          if (rewriteCfgLink) {
            rewriteCfgLink.hidden = false;
            rewriteCfgLink.textContent = '点此配 Key 开启 AI 大模型实时优化';
          }
        }
        if (rewriteBody) {
          rewriteBody.textContent = workspaceTabAutocompleteState.fullPrompt;
        }
      }
    }
    resizeTextarea();
    return;
  }

  // Suffix continuation mode
  if (rewriteCard) rewriteCard.hidden = true;
  const canShowGhost = Boolean(
    isTabAutocompleteEnabled() &&
    workspaceTabAutocompleteState.suffix &&
    textarea.value === workspaceTabAutocompleteState.draft &&
    isCaretAtTextareaEnd(textarea) &&
    document.activeElement === textarea
  );

  if (canShowGhost) {
    const prefixEl = ghost.querySelector('.ghost-prefix');
    const suffixEl = ghost.querySelector('.ghost-suffix');
    const kbdEl = ghost.querySelector('.ghost-kbd');
    if (prefixEl) prefixEl.textContent = textarea.value;
    if (suffixEl) suffixEl.textContent = workspaceTabAutocompleteState.suffix;
    if (kbdEl) kbdEl.hidden = false;
    ghost.hidden = false;
    ghost.style.width = `${textarea.clientWidth}px`;
    ghost.scrollTop = textarea.scrollTop;
  } else {
    ghost.hidden = true;
    const prefixEl = ghost.querySelector('.ghost-prefix');
    const suffixEl = ghost.querySelector('.ghost-suffix');
    const kbdEl = ghost.querySelector('.ghost-kbd');
    if (prefixEl) prefixEl.textContent = '';
    if (suffixEl) suffixEl.textContent = '';
    if (kbdEl) kbdEl.hidden = true;
  }

  if (pill) {
    const hasSuggestion = Boolean(
      isTabAutocompleteEnabled() &&
      workspaceTabAutocompleteState.suffix &&
      textarea.value === workspaceTabAutocompleteState.draft
    );
    const isLoading = Boolean(isTabAutocompleteEnabled() && workspaceTabAutocompleteState.loading && !hasSuggestion);
    pill.hidden = !hasSuggestion && !isLoading;
    pill.dataset.state = hasSuggestion ? 'ready' : (isLoading ? 'loading' : 'idle');
    if (engineEl) {
      if (isLoading) {
        engineEl.textContent = effective.apiKey ? `${effective.providerLabel || 'AI'} 续写中…` : '补全中…';
      } else if (hasSuggestion) {
        engineEl.textContent = workspaceTabAutocompleteState.source === 'deepseek' ? (effective.providerLabel || 'AI') : '本地续写';
      } else {
        engineEl.textContent = '';
      }
    }
    if (acceptBtn) acceptBtn.hidden = !hasSuggestion;
    if (dismissBtn) dismissBtn.hidden = !hasSuggestion;
  }

  resizeTextarea();
}

function syncPromptGhostCaretVisibility() {
  const textarea = document.getElementById('unified-input');
  if (!textarea) return;
  if (getTabRealtimeMode() === 'suffix' && !isCaretAtTextareaEnd(textarea)) {
    const ghost = document.getElementById('workspace-prompt-ghost');
    if (ghost) ghost.hidden = true;
    return;
  }
  renderPromptGhostOverlay();
}

function clearPromptAutocomplete({ keepDismissed = false, keepUndo = false } = {}) {
  if (workspaceTabAutocompleteState.timerId !== null) {
    clearTimeout(workspaceTabAutocompleteState.timerId);
    workspaceTabAutocompleteState.timerId = null;
  }
  workspaceTabAutocompleteState.seq += 1;
  workspaceTabAutocompleteState.draft = '';
  workspaceTabAutocompleteState.suffix = '';
  workspaceTabAutocompleteState.fullPrompt = '';
  workspaceTabAutocompleteState.needsApiKey = false;
  workspaceTabAutocompleteState.apiError = '';
  workspaceTabAutocompleteState.loading = false;
  if (!keepDismissed) {
    workspaceTabAutocompleteState.dismissedDraft = '';
  }
  if (!keepUndo) {
    workspaceTabAutocompleteState.undoOriginalDraft = '';
    workspaceTabAutocompleteState.undoReplacedText = '';
  }
  const ghost = document.getElementById('workspace-prompt-ghost');
  if (ghost) {
    ghost.hidden = true;
    const prefixEl = ghost.querySelector('.ghost-prefix');
    const suffixEl = ghost.querySelector('.ghost-suffix');
    const kbdEl = ghost.querySelector('.ghost-kbd');
    if (prefixEl) prefixEl.textContent = '';
    if (suffixEl) suffixEl.textContent = '';
    if (kbdEl) kbdEl.hidden = true;
  }
  const pill = document.getElementById('workspace-autocomplete-pill');
  if (pill) {
    pill.hidden = true;
    pill.dataset.state = 'idle';
  }
  const rewriteCard = document.getElementById('workspace-realtime-opt-card');
  if (rewriteCard) {
    rewriteCard.hidden = true;
    rewriteCard.dataset.state = 'idle';
  }
  const undoBar = document.getElementById('workspace-realtime-undo-bar');
  if (undoBar && !keepUndo) {
    undoBar.hidden = true;
  }
}

function dismissPromptAutocomplete() {
  const textarea = document.getElementById('unified-input');
  const current = textarea?.value || '';
  clearPromptAutocomplete({ keepDismissed: true, keepUndo: true });
  workspaceTabAutocompleteState.dismissedDraft = current;
  resizeTextarea();
}

function acceptPromptAutocomplete() {
  const textarea = document.getElementById('unified-input');
  if (!textarea) return;
  if (textarea.value !== workspaceTabAutocompleteState.draft) {
    clearPromptAutocomplete();
    return;
  }

  if (getTabRealtimeMode() === 'rewrite') {
    const fullPrompt = workspaceTabAutocompleteState.fullPrompt;
    if (!fullPrompt) return;
    const originalDraft = textarea.value;
    clearPromptAutocomplete({ keepDismissed: true, keepUndo: false });
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(0, textarea.value.length);
    let replacedViaExec = false;
    try {
      replacedViaExec = document.execCommand('insertText', false, fullPrompt);
    } catch {
      replacedViaExec = false;
    }
    if (!replacedViaExec) {
      textarea.value = fullPrompt;
    }
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    workspaceTabAutocompleteState.dismissedDraft = textarea.value;
    workspaceTabAutocompleteState.undoOriginalDraft = originalDraft;
    workspaceTabAutocompleteState.undoReplacedText = textarea.value;
    updateWorkspaceComposer();
    renderPromptGhostOverlay();
    resizeTextarea();
    return;
  }

  const suffix = workspaceTabAutocompleteState.suffix;
  if (!suffix) return;
  clearPromptAutocomplete({ keepDismissed: true });
  textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  let insertedViaExec = false;
  try {
    insertedViaExec = document.execCommand('insertText', false, suffix);
  } catch {
    insertedViaExec = false;
  }
  if (!insertedViaExec) {
    textarea.value += suffix;
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }
  workspaceTabAutocompleteState.dismissedDraft = textarea.value;
  updateWorkspaceComposer();
  resizeTextarea();
}

function undoPromptAutocomplete() {
  const textarea = document.getElementById('unified-input');
  const prev = workspaceTabAutocompleteState.undoOriginalDraft;
  if (!textarea || !prev) return;
  clearPromptAutocomplete({ keepDismissed: true, keepUndo: false });
  textarea.focus({ preventScroll: true });
  textarea.value = prev;
  textarea.setSelectionRange(prev.length, prev.length);
  workspaceTabAutocompleteState.dismissedDraft = prev;
  updateWorkspaceComposer();
  renderPromptGhostOverlay();
  resizeTextarea();
}

function schedulePromptAutocomplete({ immediate = false } = {}) {
  const textarea = document.getElementById('unified-input');
  const optPanel = document.getElementById('workspace-optimizer-panel');
  if (!textarea || !isTabAutocompleteEnabled() || (optPanel && !optPanel.hidden)) {
    clearPromptAutocomplete();
    return;
  }
  const effective = getEffectiveAiSettings();
  const hasAiKey = Boolean(effective.apiKey);
  // Pure AI only! When no API Key is configured, stay completely quiet while typing (zero fake hardcoded canned text!).
  if (!hasAiKey) {
    clearPromptAutocomplete({ keepDismissed: true, keepUndo: true });
    renderPromptGhostOverlay();
    return;
  }

  const draft = textarea.value;
  const mode = getTabRealtimeMode();
  const hasContext = uploadedAttachments.some((a) => a && !isDocumentAttachment(a)) || countDirectorSelections(workspaceDirectorState) > 0;
  if (!shouldTriggerRealtimeAutocomplete(draft, { hasContext, manualTab: false }) || draft === workspaceTabAutocompleteState.dismissedDraft) {
    clearPromptAutocomplete({ keepDismissed: true, keepUndo: true });
    renderPromptGhostOverlay();
    return;
  }
  if (mode === 'suffix' && !isCaretAtTextareaEnd(textarea)) {
    clearPromptAutocomplete({ keepDismissed: true });
    return;
  }

  if (workspaceTabAutocompleteState.timerId !== null) {
    clearTimeout(workspaceTabAutocompleteState.timerId);
    workspaceTabAutocompleteState.timerId = null;
  }
  const cacheKey = getAutocompleteContextKey(draft);
  if (workspaceAutocompleteCache.has(cacheKey)) {
    const cached = workspaceAutocompleteCache.get(cacheKey);
    workspaceTabAutocompleteState.draft = draft;
    workspaceTabAutocompleteState.mode = mode;
    workspaceTabAutocompleteState.suffix = cached.suffix || '';
    workspaceTabAutocompleteState.fullPrompt = cached.fullPrompt || '';
    workspaceTabAutocompleteState.source = cached.source || 'ai';
    workspaceTabAutocompleteState.model = cached.model || '';
    workspaceTabAutocompleteState.providerLabel = cached.providerLabel || '';
    workspaceTabAutocompleteState.needsApiKey = false;
    workspaceTabAutocompleteState.apiError = '';
    workspaceTabAutocompleteState.loading = false;
    renderPromptGhostOverlay();
    return;
  }

  const delayMs = immediate ? 20 : 420;
  const seq = ++workspaceTabAutocompleteState.seq;
  workspaceTabAutocompleteState.draft = draft;
  workspaceTabAutocompleteState.mode = mode;
  workspaceTabAutocompleteState.suffix = '';
  workspaceTabAutocompleteState.fullPrompt = '';
  workspaceTabAutocompleteState.apiError = '';
  workspaceTabAutocompleteState.loading = false;
  renderPromptGhostOverlay();

  workspaceTabAutocompleteState.timerId = setTimeout(async () => {
    workspaceTabAutocompleteState.timerId = null;
    if (seq !== workspaceTabAutocompleteState.seq) return;
    if (!isTabAutocompleteEnabled()) return;
    const liveTextarea = document.getElementById('unified-input');
    if (!liveTextarea || liveTextarea.value !== draft) return;
    if (mode === 'suffix' && !isCaretAtTextareaEnd(liveTextarea)) return;

    workspaceTabAutocompleteState.loading = true;
    renderPromptGhostOverlay();

    const result = mode === 'rewrite'
      ? await optimizePromptRealtime({
          draft,
          attachments: uploadedAttachments,
          directorState: workspaceDirectorState,
          settings: effective,
          manualTab: false
        })
      : await completePromptRealtime({
          draft,
          attachments: uploadedAttachments,
          directorState: workspaceDirectorState,
          settings: effective,
          manualTab: false
        });

    if (seq !== workspaceTabAutocompleteState.seq) return;
    workspaceTabAutocompleteState.loading = false;
    const afterTextarea = document.getElementById('unified-input');
    if (!afterTextarea || afterTextarea.value !== draft) {
      renderPromptGhostOverlay();
      return;
    }

    const entry = {
      suffix: String(result?.suffix || ''),
      fullPrompt: String(result?.fullPrompt || ''),
      source: result?.source || 'none',
      model: result?.model || effective.model || '',
      providerLabel: result?.providerLabel || effective.providerLabel || '',
      needsApiKey: false,
      apiError: result?.apiError || ''
    };
    if ((entry.fullPrompt || entry.suffix) && !entry.apiError) {
      if (workspaceAutocompleteCache.size >= 40) {
        const oldestKey = workspaceAutocompleteCache.keys().next().value;
        workspaceAutocompleteCache.delete(oldestKey);
      }
      workspaceAutocompleteCache.set(cacheKey, entry);
    }
    workspaceTabAutocompleteState.draft = draft;
    workspaceTabAutocompleteState.mode = mode;
    workspaceTabAutocompleteState.suffix = entry.suffix;
    workspaceTabAutocompleteState.fullPrompt = entry.fullPrompt;
    workspaceTabAutocompleteState.source = entry.source;
    workspaceTabAutocompleteState.model = entry.model;
    workspaceTabAutocompleteState.providerLabel = entry.providerLabel;
    workspaceTabAutocompleteState.needsApiKey = false;
    workspaceTabAutocompleteState.apiError = entry.apiError;
    renderPromptGhostOverlay();
  }, delayMs);
}

/**
 * Snappy on-demand Tab handler: if user finishes typing and immediately hits Tab before
 * the 420ms debounce or while AI is still generating, immediately run/finish the AI call
 * and replace #unified-input as soon as it arrives — never jump focus out of the box!
 */
async function triggerAndApplyPromptOptimizationOnTab() {
  const textarea = document.getElementById('unified-input');
  if (!textarea) return;
  const draft = textarea.value;
  if (draft.trim().length < 2) return;

  const effective = getEffectiveAiSettings();
  if (!effective.apiKey) {
    showToast('请先配置 AI 模型 Key（默认支持最新 Gemini Flash），即可按 Tab 实时智能优化提示词');
    openAiConfigModal();
    return;
  }

  if (workspaceTabAutocompleteState.timerId !== null) {
    clearTimeout(workspaceTabAutocompleteState.timerId);
    workspaceTabAutocompleteState.timerId = null;
  }

  const mode = getTabRealtimeMode();
  const cacheKey = getAutocompleteContextKey(draft);
  if (workspaceAutocompleteCache.has(cacheKey)) {
    const cached = workspaceAutocompleteCache.get(cacheKey);
    workspaceTabAutocompleteState.draft = draft;
    workspaceTabAutocompleteState.mode = mode;
    workspaceTabAutocompleteState.suffix = cached.suffix || '';
    workspaceTabAutocompleteState.fullPrompt = cached.fullPrompt || '';
    workspaceTabAutocompleteState.source = cached.source || 'ai';
    if (workspaceTabAutocompleteState.fullPrompt || workspaceTabAutocompleteState.suffix) {
      acceptPromptAutocomplete();
      return;
    }
  }

  const seq = ++workspaceTabAutocompleteState.seq;
  workspaceTabAutocompleteState.draft = draft;
  workspaceTabAutocompleteState.mode = mode;
  workspaceTabAutocompleteState.suffix = '';
  workspaceTabAutocompleteState.fullPrompt = '';
  workspaceTabAutocompleteState.loading = true;
  renderPromptGhostOverlay();

  const result = mode === 'rewrite'
    ? await optimizePromptRealtime({
        draft,
        attachments: uploadedAttachments,
        directorState: workspaceDirectorState,
        settings: effective,
        manualTab: true
      })
    : await completePromptRealtime({
        draft,
        attachments: uploadedAttachments,
        directorState: workspaceDirectorState,
        settings: effective,
        manualTab: true
      });

  if (seq !== workspaceTabAutocompleteState.seq) return;
  workspaceTabAutocompleteState.loading = false;

  const liveTextarea = document.getElementById('unified-input');
  if (!liveTextarea || liveTextarea.value !== draft) {
    renderPromptGhostOverlay();
    return;
  }

  if (result?.apiError) {
    showToast(`AI 优化调用失败：${result.apiError}`);
    renderPromptGhostOverlay();
    return;
  }

  workspaceTabAutocompleteState.draft = draft;
  workspaceTabAutocompleteState.mode = mode;
  workspaceTabAutocompleteState.suffix = String(result?.suffix || '');
  workspaceTabAutocompleteState.fullPrompt = String(result?.fullPrompt || '');
  workspaceTabAutocompleteState.source = result?.source || 'ai';
  workspaceTabAutocompleteState.model = result?.model || effective.model || '';
  workspaceTabAutocompleteState.providerLabel = result?.providerLabel || effective.providerLabel || '';
  if (workspaceTabAutocompleteState.fullPrompt || workspaceTabAutocompleteState.suffix) {
    workspaceAutocompleteCache.set(cacheKey, {
      suffix: workspaceTabAutocompleteState.suffix,
      fullPrompt: workspaceTabAutocompleteState.fullPrompt,
      source: workspaceTabAutocompleteState.source,
      model: workspaceTabAutocompleteState.model,
      providerLabel: workspaceTabAutocompleteState.providerLabel
    });
    acceptPromptAutocomplete();
  } else {
    renderPromptGhostOverlay();
  }
}

function handlePromptAutocompleteInput() {
  const textarea = document.getElementById('unified-input');
  if (!textarea || !isTabAutocompleteEnabled()) {
    clearPromptAutocomplete();
    return;
  }
  const nextVal = textarea.value;
  if (workspaceTabAutocompleteState.undoReplacedText && nextVal !== workspaceTabAutocompleteState.undoReplacedText) {
    workspaceTabAutocompleteState.undoOriginalDraft = '';
    workspaceTabAutocompleteState.undoReplacedText = '';
  }
  if (!nextVal.trim()) {
    clearPromptAutocomplete();
    return;
  }
  if (workspaceTabAutocompleteState.dismissedDraft && nextVal !== workspaceTabAutocompleteState.dismissedDraft) {
    workspaceTabAutocompleteState.dismissedDraft = '';
  }

  // In suffix mode, smoothly shrink active ghost suffix if user keeps typing along the suggested continuation!
  if (getTabRealtimeMode() === 'suffix') {
    const prevDraft = workspaceTabAutocompleteState.draft;
    const prevSuffix = workspaceTabAutocompleteState.suffix;
    if (prevSuffix && nextVal.startsWith(prevDraft) && nextVal.length > prevDraft.length && isCaretAtTextareaEnd(textarea)) {
      const delta = nextVal.slice(prevDraft.length);
      if (prevSuffix.startsWith(delta)) {
        workspaceTabAutocompleteState.draft = nextVal;
        workspaceTabAutocompleteState.suffix = prevSuffix.slice(delta.length);
        renderPromptGhostOverlay();
        if (!workspaceTabAutocompleteState.suffix) {
          workspaceTabAutocompleteState.dismissedDraft = nextVal;
        }
        return;
      }
    }
  }

  schedulePromptAutocomplete();
}

function syncTabAutocompleteToggleUi() {
  const toggleBtn = document.getElementById('workspace-tab-autocomplete-toggle');
  const toggleLabel = document.getElementById('workspace-tab-toggle-label');
  const cfgBtn = document.getElementById('workspace-tab-ai-config-btn');
  const cfgState = document.getElementById('workspace-tab-ai-state');
  const enabled = isTabAutocompleteEnabled();
  const mode = getTabRealtimeMode();
  const effective = getEffectiveAiSettings();
  const hasAi = Boolean(effective.apiKey);

  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(enabled));
    toggleBtn.classList.toggle('is-active', enabled);
  }
  if (toggleLabel) {
    toggleLabel.textContent = mode === 'suffix' ? 'Tab 续写' : 'Tab AI 优化';
  }
  if (cfgBtn) {
    cfgBtn.dataset.aiConnected = String(hasAi);
    cfgBtn.title = hasAi
      ? (effective.keySource === 'custom-provider'
          ? `已自动复用自定义渠道「${effective.providerLabel} (${effective.model})」· 点击切换或配置专属 Key`
          : `已连接 AI 接口「${effective.providerLabel} (${effective.model})」· 点击修改配置`)
      : '尚未配置 AI Key（当前仅用本地基础规则）· 点击一键配置 DeepSeek 或任意 OpenAI 兼容接口';
  }
  if (cfgState) {
    if (!hasAi) {
      cfgState.textContent = '配Key';
    } else if (effective.keySource === 'custom-provider') {
      cfgState.textContent = '已复用AI';
    } else {
      cfgState.textContent = 'AI已连';
    }
  }
  const moreToolsBtn = document.getElementById('composer-more-tools-btn');
  if (moreToolsBtn) {
    moreToolsBtn.dataset.aiConnected = String(hasAi);
    moreToolsBtn.dataset.tabAiEnabled = String(enabled);
  }
}

async function ensureOptionalEndpointPermission(rawEndpoint) {
  try {
    const normalized = normalizeStudioEndpointUrl(rawEndpoint);
    const parsed = new URL(normalized);
    if (
      parsed.hostname === 'api.deepseek.com' ||
      parsed.hostname === 'openrouter.ai' ||
      parsed.hostname === 'api.openai.com' ||
      parsed.hostname === 'generativelanguage.googleapis.com' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost'
    ) {
      return true;
    }
    if (!chrome?.permissions?.contains || !chrome?.permissions?.request) {
      return true;
    }
    const originPattern = `${parsed.origin}/*`;
    const already = await chrome.permissions.contains({ origins: [originPattern] }).catch(() => false);
    if (already) return true;
    return await chrome.permissions.request({ origins: [originPattern] }).catch(() => false);
  } catch {
    return false;
  }
}

async function fetchAiModelsInModal() {
  const epInput = document.getElementById('ai-modal-endpoint');
  const keyInput = document.getElementById('ai-modal-api-key');
  const modelInput = document.getElementById('ai-modal-model');
  const fetchBtn = document.getElementById('ai-modal-fetch-models-btn');
  const quickRow = document.getElementById('ai-model-quick-row');
  const testResult = document.getElementById('ai-modal-test-result');

  const typedKey = keyInput?.value?.trim() || '';
  const effective = getEffectiveAiSettings();
  const useReused = !typedKey && effective.keySource === 'custom-provider';
  const apiKey = typedKey || (useReused ? effective.apiKey : '');
  const endpoint = useReused
    ? effective.endpoint
    : (epInput?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.endpoint);

  if (!apiKey) {
    if (testResult) {
      testResult.hidden = false;
      testResult.dataset.ok = 'false';
      testResult.textContent = '请先填写 API Key 后再点击「拉取模型」。';
    }
    keyInput?.focus();
    return;
  }

  await ensureOptionalEndpointPermission(endpoint);
  if (fetchBtn) fetchBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({
      action: 'studioFetchModels',
      payload: { endpoint, apiKey }
    });
    if (res?.success && Array.isArray(res.models) && res.models.length > 0) {
      if (quickRow) {
        const hint = document.createElement('span');
        hint.className = 'ai-model-quick-hint';
        hint.textContent = `已拉取 ${res.models.length} 个模型（Flash 优先）：`;
        const chips = res.models.slice(0, 14).map((id) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ai-model-quick-chip';
          btn.dataset.model = id;
          btn.textContent = id;
          btn.addEventListener('click', () => {
            if (modelInput) modelInput.value = id;
          });
          return btn;
        });
        quickRow.replaceChildren(hint, ...chips);
      }
      if (modelInput && (!modelInput.value.trim() || modelInput.value === DEFAULT_OPTIMIZER_SETTINGS.model)) {
        const bestFlash = res.models.find((m) => /flash/i.test(m)) || res.models[0];
        if (bestFlash) modelInput.value = bestFlash;
      }
      if (testResult) {
        testResult.hidden = false;
        testResult.dataset.ok = 'true';
        testResult.textContent = `✓ 成功从接口拉取 ${res.models.length} 个可用模型，点击上方模型胶囊即可选用！`;
      }
    } else if (testResult) {
      testResult.hidden = false;
      testResult.dataset.ok = 'false';
      testResult.textContent = res?.error || '该接口暂未返回可用模型列表，可直接手动输入模型名（如 gemini-3-flash-preview 或 gemini-2.5-flash）。';
    }
  } finally {
    if (fetchBtn) fetchBtn.disabled = false;
  }
}

function renderAiConfigModalStatus() {
  const banner = document.getElementById('ai-modal-status-banner');
  const bannerText = document.getElementById('ai-modal-status-text');
  const reuseBox = document.getElementById('ai-modal-reuse-box');
  const reuseList = document.getElementById('ai-modal-reuse-list');
  const effective = getEffectiveAiSettings();

  if (banner && bannerText) {
    if (effective.keySource === 'studio') {
      banner.dataset.status = 'connected';
      bannerText.textContent = `已连接专属 AI 接口：${effective.providerLabel} · 模型 ${effective.model}（输入停顿自动实时整句优化）`;
    } else if (effective.keySource === 'custom-provider') {
      banner.dataset.status = 'reused';
      bannerText.textContent = `已自动复用插件内置「自定义 API 渠道」：${effective.providerLabel} · 模型 ${effective.model}（无需重复填 Key！）`;
    } else {
      banner.dataset.status = 'local';
      bannerText.textContent = '当前未配置 API Key · 填入 DeepSeek 或任意 OpenAI 协议中转站 Key 后，输入大白话停顿即可由 AI 实时优化整句提示词';
    }
  }

  if (reuseBox && reuseList) {
    if (workspaceReusableApiProviders.length === 0) {
      reuseBox.hidden = true;
      reuseList.replaceChildren();
    } else {
      reuseBox.hidden = false;
      const activeReuseId = effective.keySource === 'custom-provider'
        ? effective.reusedProviderId
        : (workspaceOptimizerSettings.preferredCustomProviderId || workspaceReusableApiProviders[0].providerId);
      const chips = workspaceReusableApiProviders.map((prov) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ai-reuse-provider-chip';
        const isChosen = !workspaceOptimizerSettings.apiKey?.trim() && prov.providerId === activeReuseId;
        btn.setAttribute('aria-pressed', String(isChosen));
        btn.textContent = `${isChosen ? '✓ 正在复用：' : '一键复用：'}${prov.name} (${prov.model})`;
        btn.addEventListener('click', async () => {
          const keyInput = document.getElementById('ai-modal-api-key');
          const epInput = document.getElementById('ai-modal-endpoint');
          const modelInput = document.getElementById('ai-modal-model');
          if (keyInput) keyInput.value = '';
          if (epInput) epInput.value = prov.endpointUrl;
          if (modelInput) modelInput.value = prov.model;
          workspaceOptimizerSettings = await saveOptimizerSettings({
            apiKey: '',
            preferredCustomProviderId: prov.providerId
          });
          workspaceAutocompleteCache.clear();
          populateOptimizerConfigFields();
          syncTabAutocompleteToggleUi();
          renderAiConfigModalStatus();
          showToast(`已切换为自动复用「${prov.name}」的 API Key`);
        });
        return btn;
      });
      reuseList.replaceChildren(...chips);
    }
  }
}

function syncAiModalModeRadios(mode) {
  const normalized = mode === 'suffix' ? 'suffix' : 'rewrite';
  document.querySelectorAll('#workspace-ai-config-modal .ai-modal-mode-btn').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.tabMode === normalized));
  });
}

function openAiConfigModal() {
  const modal = document.getElementById('workspace-ai-config-modal');
  if (!modal) return;
  const epInput = document.getElementById('ai-modal-endpoint');
  const keyInput = document.getElementById('ai-modal-api-key');
  const modelInput = document.getElementById('ai-modal-model');
  const testResult = document.getElementById('ai-modal-test-result');
  if (epInput) epInput.value = workspaceOptimizerSettings.endpoint || DEFAULT_OPTIMIZER_SETTINGS.endpoint;
  if (keyInput) {
    keyInput.type = 'password';
    keyInput.value = workspaceOptimizerSettings.apiKey || '';
  }
  if (modelInput) modelInput.value = workspaceOptimizerSettings.model || DEFAULT_OPTIMIZER_SETTINGS.model;
  if (testResult) testResult.hidden = true;
  syncAiModalModeRadios(getTabRealtimeMode());
  void refreshAvailableCustomApiProviders().then(() => {
    renderAiConfigModalStatus();
  });
  modal.style.display = 'flex';
  if (!keyInput?.value && workspaceReusableApiProviders.length === 0) {
    keyInput?.focus();
  }
}

function closeAiConfigModal() {
  const modal = document.getElementById('workspace-ai-config-modal');
  if (modal) modal.style.display = 'none';
}

async function testAiConfigConnection() {
  const epInput = document.getElementById('ai-modal-endpoint');
  const keyInput = document.getElementById('ai-modal-api-key');
  const modelInput = document.getElementById('ai-modal-model');
  const testBtn = document.getElementById('ai-modal-test-btn');
  const testResult = document.getElementById('ai-modal-test-result');
  if (!testResult) return;

  const typedKey = keyInput?.value?.trim() || '';
  const effective = getEffectiveAiSettings();
  const useReused = !typedKey && effective.keySource === 'custom-provider';
  const apiKey = typedKey || (useReused ? effective.apiKey : '');
  const endpoint = useReused
    ? effective.endpoint
    : (epInput?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.endpoint);
  const model = useReused
    ? effective.model
    : (modelInput?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.model);

  if (!apiKey) {
    testResult.hidden = false;
    testResult.dataset.ok = 'false';
    testResult.textContent = '请先输入 API Key（或在插件设置中添加带 Key 的自定义 API 渠道）后再测试。';
    keyInput?.focus();
    return;
  }

  await ensureOptionalEndpointPermission(endpoint);
  if (testBtn) testBtn.disabled = true;
  testResult.hidden = false;
  testResult.dataset.ok = 'true';
  testResult.textContent = `正在连接 ${resolveEndpointLabel(endpoint)} (${model}) 测试实时优化…`;

  try {
    const res = await optimizePromptRealtime({
      draft: '黑色金属桌面麦克风放胡桃木桌拍主图',
      attachments: [],
      directorState: createEmptyDirectorState(),
      settings: { endpoint, model, apiKey }
    });
    if (res.source === 'ai' && res.fullPrompt) {
      testResult.dataset.ok = 'true';
      const preview = res.fullPrompt.length > 96 ? `${res.fullPrompt.slice(0, 96)}…` : res.fullPrompt;
      testResult.textContent = `✓ 连接成功（${res.latencyMs || 0}ms · ${res.model || model}）！示例实时优化：「${preview}」`;
    } else {
      testResult.dataset.ok = 'false';
      testResult.textContent = `✗ 调用失败：${res.apiError || '未返回有效优化结果，请检查地址与模型名'}`;
    }
  } catch (err) {
    testResult.dataset.ok = 'false';
    testResult.textContent = `✗ 测试异常：${err?.message || String(err)}`;
  } finally {
    if (testBtn) testBtn.disabled = false;
  }
}

async function saveAiConfigFromModal() {
  const epInput = document.getElementById('ai-modal-endpoint');
  const keyInput = document.getElementById('ai-modal-api-key');
  const modelInput = document.getElementById('ai-modal-model');
  const selectedModeBtn = document.querySelector('#workspace-ai-config-modal .ai-modal-mode-btn[aria-checked="true"]');

  const apiKey = keyInput?.value?.trim() || '';
  const rawEndpoint = epInput?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.endpoint;
  const endpoint = normalizeStudioEndpointUrl(rawEndpoint);
  const model = modelInput?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.model;
  const tabMode = selectedModeBtn?.dataset?.tabMode === 'suffix' ? 'suffix' : 'rewrite';

  if (apiKey) {
    await ensureOptionalEndpointPermission(endpoint);
  }

  workspaceOptimizerSettings = await saveOptimizerSettings({
    endpoint,
    apiKey,
    model,
    tabMode,
    tabAutocomplete: true
  });
  workspaceAutocompleteCache.clear();
  populateOptimizerConfigFields();
  syncOptimizerEngineBadge();
  syncTabAutocompleteToggleUi();
  closeAiConfigModal();

  const effective = getEffectiveAiSettings();
  if (effective.apiKey) {
    showToast(`已启用 AI 实时${tabMode === 'rewrite' ? '整句优化' : '句尾续写'}（${effective.providerLabel} · ${effective.model}）`);
  } else {
    showToast('已保存设置（当前未填 Key，使用本地基础规则）');
  }

  const input = document.getElementById('unified-input');
  if (input) {
    input.focus({ preventScroll: true });
    if (input.value.trim()) {
      workspaceTabAutocompleteState.dismissedDraft = '';
      schedulePromptAutocomplete({ immediate: true });
    }
  }
}

// ===== Single-Window Big-Screen Focus Mode (Zero-Reload Expansion) =====

function setFocusComposerCollapsed(collapsed) {
  const next = Boolean(collapsed && workspaceFocusedPanelId);
  workspaceFocusComposerCollapsed = next;
  const inputBar = document.getElementById('input-bar');
  const expandBar = document.getElementById('workspace-composer-expand-bar');
  const toggleBtn = document.getElementById('workspace-focus-composer-btn');
  if (inputBar) inputBar.classList.toggle('is-focus-collapsed', next);
  if (expandBar) expandBar.hidden = !next;
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(next));
    toggleBtn.textContent = next
      ? getLocalizedText('workspaceShowComposer', '展开输入栏')
      : getLocalizedText('workspaceFocusHideComposer', '隐藏输入栏');
  }
}

function renderWorkspaceFocusBar() {
  const focusBar = document.getElementById('workspace-focus-bar');
  const tabsEl = document.getElementById('workspace-focus-tabs');
  const soloBtn = document.getElementById('workspace-focus-solo-btn');
  const grid = document.getElementById('panel-grid');
  if (!focusBar || !tabsEl || !grid) return;

  const activePanel = workspaceFocusedPanelId
    ? panels.find(p => p.id === workspaceFocusedPanelId)
    : null;

  if (!activePanel) {
    workspaceFocusedPanelId = null;
    delete grid.dataset.focusedPanel;
    focusBar.hidden = true;
    for (const panel of panels) {
      const el = document.getElementById(panel.id);
      if (!el) continue;
      delete el.dataset.expanded;
      const btn = el.querySelector('.panel-expand-btn');
      if (btn) {
        btn.setAttribute('aria-pressed', 'false');
        btn.title = getLocalizedText('workspaceBigScreenTitle', 'Expand this window to big screen');
        const lbl = btn.querySelector('.panel-expand-label');
        if (lbl) lbl.textContent = getLocalizedText('workspaceBigScreenShort', '大屏');
      }
    }
    setFocusComposerCollapsed(false);
    return;
  }

  grid.dataset.focusedPanel = activePanel.id;
  focusBar.hidden = false;

  for (const panel of panels) {
    const el = document.getElementById(panel.id);
    if (!el) continue;
    const isExpanded = panel.id === activePanel.id;
    if (isExpanded) el.dataset.expanded = 'true';
    else delete el.dataset.expanded;
    const btn = el.querySelector('.panel-expand-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', String(isExpanded));
      btn.title = isExpanded
        ? getLocalizedText('workspaceExitBigScreen', '返回分屏')
        : getLocalizedText('workspaceBigScreenTitle', 'Expand this window to big screen');
      const lbl = btn.querySelector('.panel-expand-label');
      if (lbl) {
        lbl.textContent = isExpanded
          ? getLocalizedText('workspaceExitBigScreen', '返回分屏')
          : getLocalizedText('workspaceBigScreenShort', '大屏');
      }
    }
  }

  const tabs = panels.map((panel) => {
    const provider = getProviderById(panel.providerId);
    const label = getPanelLabel(panel);
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'workspace-focus-tab';
    tab.setAttribute('role', 'tab');
    tab.dataset.panelId = panel.id;
    tab.setAttribute('aria-selected', String(panel.id === activePanel.id));
    if (provider) {
      const icon = createProviderIconImage(provider, 'workspace-focus-tab-icon');
      icon.alt = '';
      tab.appendChild(icon);
    }
    const name = document.createElement('span');
    name.textContent = label;
    const dot = document.createElement('span');
    dot.className = 'workspace-chip-dot';
    const currentStatus = document.getElementById(panel.id)?.querySelector('.workspace-panel-status')?.dataset.state || '';
    if (currentStatus) dot.dataset.state = currentStatus;
    dot.setAttribute('aria-hidden', 'true');
    tab.append(name, dot);
    tab.addEventListener('click', () => enterPanelBigScreen(panel.id));
    return tab;
  });
  tabsEl.replaceChildren(...tabs);

  if (soloBtn) {
    const selected = panels.filter(p => p.selected);
    const isSoloThis = selected.length === 1 && selected[0].id === activePanel.id;
    soloBtn.setAttribute('aria-pressed', String(isSoloThis));
    soloBtn.textContent = isSoloThis
      ? getLocalizedText('workspaceFocusSoloActive', '仅发此窗 ✓')
      : getLocalizedText('workspaceFocusSoloOnly', '仅发此窗');
  }
}

function enterPanelBigScreen(panelId) {
  const panel = panels.find(p => p.id === panelId);
  if (!panel) return;
  if (workspaceStageMode === 'compose') {
    workspaceStageBeforeOptimizer = null;
    setWorkspaceStage('review', { silent: true });
  }
  const switched = workspaceFocusedPanelId !== panelId;
  workspaceFocusedPanelId = panelId;
  renderWorkspaceFocusBar();
  const soloExpand = document.getElementById('workspace-solo-expand');
  const selected = panels.filter(p => p.selected);
  if (soloExpand && selected.length === 1) {
    soloExpand.textContent = workspaceFocusedPanelId === selected[0].id
      ? getLocalizedText('workspaceExitBigScreen', '返回分屏')
      : getLocalizedText('workspaceBigScreen', '大屏查看');
  }
  if (switched) {
    scrollPanelSelectorIntoView(panelId, { behavior: 'smooth' });
    const focusTabs = document.getElementById('workspace-focus-tabs');
    const activeFocusTab = focusTabs?.querySelector('[aria-selected="true"]');
    if (focusTabs && activeFocusTab) {
      scrollItemIntoHorizontalView(focusTabs, activeFocusTab, { behavior: 'smooth', padding: 8 });
    }
    panelSelectorsRail?.scheduleSync();
    panelGridRail?.scheduleSync();
    window.dispatchEvent(new Event('resize'));
  }
}

function exitPanelBigScreen({ silent = false } = {}) {
  if (!workspaceFocusedPanelId) return;
  const previousFocusedId = workspaceFocusedPanelId;
  workspaceFocusedPanelId = null;
  renderWorkspaceFocusBar();
  const soloExpand = document.getElementById('workspace-solo-expand');
  if (soloExpand) {
    soloExpand.textContent = getLocalizedText('workspaceBigScreen', '大屏查看');
  }
  if (!silent) {
    requestAnimationFrame(() => {
      scrollPanelColumnIntoView(previousFocusedId, { behavior: 'instant' });
      panelSelectorsRail?.sync();
      panelGridRail?.sync();
    });
    window.dispatchEvent(new Event('resize'));
  }
}

function togglePanelBigScreen(panelId) {
  if (workspaceFocusedPanelId === panelId) {
    exitPanelBigScreen();
  } else {
    enterPanelBigScreen(panelId);
  }
}

async function runWorkspacePromptOptimization() {
  if (workspaceOptimizerRunning) return;
  const input = document.getElementById('unified-input');
  const draft = input?.value || '';
  const loadingEl = document.getElementById('optimizer-loading');
  const loadingText = document.getElementById('optimizer-loading-text');
  const errorEl = document.getElementById('optimizer-error');
  const singleView = document.getElementById('optimizer-single-view');
  const variantsView = document.getElementById('optimizer-variants-view');
  const runBtn = document.getElementById('optimizer-run-btn');

  if (!draft.trim() && uploadedAttachments.length === 0 && !hasActivePromptModifiers(uploadedAttachments, workspaceDirectorState)) {
    if (errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = '请先输入一句大白话生图需求，或上传参考图 / 勾选导演参数后再优化。';
    }
    if (singleView) singleView.hidden = true;
    if (variantsView) variantsView.hidden = true;
    return;
  }

  workspaceOptimizerRunning = true;
  updateWorkspaceComposer();
  if (runBtn) runBtn.disabled = true;
  if (errorEl) errorEl.hidden = true;
  if (singleView) singleView.hidden = true;
  if (variantsView) variantsView.hidden = true;
  if (loadingEl) loadingEl.hidden = false;
  const effectiveCfg = getEffectiveAiSettings();
  if (loadingText) {
    const hasKey = Boolean(effectiveCfg.apiKey);
    loadingText.textContent = hasKey
      ? (workspaceOptimizerMode === 'variants'
          ? `正在调用 ${effectiveCfg.providerLabel || 'AI'} 生成 3 套差异化视觉方案…`
          : `正在调用 ${effectiveCfg.providerLabel || 'AI'} 按商业摄影规范精修提示词…`)
      : '正在按视觉摄影规范组装提示词…';
  }

  try {
    const result = await optimizePromptWithDeepSeek({
      draft,
      attachments: uploadedAttachments,
      directorState: workspaceDirectorState,
      mode: workspaceOptimizerMode,
      outputLang: workspaceOptimizerLang,
      settings: effectiveCfg
    });
    renderOptimizerOutput(result);
  } catch (error) {
    if (error?.code === 'NEEDS_API_KEY') {
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = '尚未配置 AI 模型 Key · 请在弹出的设置窗中填入 Key（默认推荐最新 Gemini Flash），即可使用真实大模型智能精修提示词！';
      }
      openAiConfigModal();
    } else {
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = `${error?.message || 'AI 优化请求失败，请检查接口地址与模型名'}`;
      }
    }
  } finally {
    workspaceOptimizerRunning = false;
    if (loadingEl) loadingEl.hidden = true;
    if (runBtn) runBtn.disabled = false;
    updateWorkspaceComposer();
  }
}

// ===== Adaptive Spatial Stage Mode (Compose Focus ⇄ Balanced ⇄ Review Outputs) =====

function isAutoStageEnabled() {
  return workspaceOptimizerSettings.autoStage !== false;
}

function syncAutoStageToggleUi() {
  const enabled = isAutoStageEnabled();
  const pill = document.getElementById('workspace-auto-stage-pill');
  const menuBtn = document.getElementById('workspace-auto-stage-menu-btn');
  if (pill) {
    pill.setAttribute('aria-pressed', String(enabled));
    pill.classList.toggle('is-active', enabled);
  }
  if (menuBtn) {
    menuBtn.setAttribute('aria-pressed', String(enabled));
  }
}

function renderWorkspaceStagePeekPanels() {
  const container = document.getElementById('workspace-peek-panels');
  if (!container) return;
  const chips = panels.map((panel) => {
    const provider = getProviderById(panel.providerId);
    const label = getPanelLabel(panel);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'workspace-peek-panel';
    chip.dataset.panelId = panel.id;
    chip.title = `展开查看 ${label}`;
    if (provider) {
      const icon = createProviderIconImage(provider, 'workspace-peek-panel-icon');
      icon.alt = '';
      chip.appendChild(icon);
    }
    const name = document.createElement('span');
    name.textContent = label;
    const dot = document.createElement('span');
    dot.className = 'workspace-chip-dot';
    const currentStatus = document.getElementById(panel.id)?.querySelector('.workspace-panel-status')?.dataset.state || '';
    if (currentStatus) dot.dataset.state = currentStatus;
    dot.setAttribute('aria-hidden', 'true');
    chip.append(name, dot);
    chip.addEventListener('click', () => {
      workspaceStageBeforeOptimizer = null;
      setWorkspaceStage('review');
    });
    return chip;
  });
  container.replaceChildren(...chips);
}

function syncWorkspaceReviewDockSummary() {
  const textEl = document.getElementById('workspace-review-dock-text');
  const metaEl = document.getElementById('workspace-review-dock-meta');
  const input = document.getElementById('unified-input');
  if (!textEl || !metaEl) return;
  const draft = (input?.value || '').trim();
  const selected = panels.filter(p => p.selected);
  const isSolo = panels.length > 1 && selected.length === 1;
  if (draft) {
    textEl.textContent = draft.length > 48 ? `${draft.slice(0, 48)}…` : draft;
    textEl.classList.add('has-draft');
  } else {
    textEl.textContent = isSolo
      ? getLocalizedText('workspaceSoloPrompt', 'Continuing in $1…', [getPanelLabel(selected[0])])
      : getLocalizedText('workspaceReviewDockPlaceholder', '继续输入下一轮需求，或拖入参考图…');
    textEl.classList.remove('has-draft');
  }
  const attCount = uploadedAttachments.length;
  const dirCount = countDirectorSelections(workspaceDirectorState);
  const metaParts = [];
  if (attCount > 0) metaParts.push(`${attCount} 图`);
  if (dirCount > 0) metaParts.push(`${dirCount} 参数`);
  metaEl.hidden = metaParts.length === 0;
  metaEl.textContent = metaParts.join(' · ');
}

function clampComposerSplitHeight(rawPx) {
  const minH = 148;
  const maxH = Math.max(240, window.innerHeight - 175);
  return Math.round(Math.min(maxH, Math.max(minH, rawPx)));
}

function applyComposerHeightState() {
  const inputBar = document.getElementById('input-bar');
  if (!inputBar) return;

  if (workspaceStageMode === 'review') {
    delete document.body.dataset.composerStretched;
    inputBar.style.removeProperty('--composer-target-height');
    inputBar.style.removeProperty('--composer-live-height');
    resizeTextarea();
    return;
  }

  if (workspaceStageMode === 'compose') {
    const optOpen = !document.getElementById('workspace-optimizer-panel')?.hidden;
    const defaultComposeRatio = optOpen ? 0.60 : 0.52;
    const desired = workspaceComposeSplitHeight > 0
      ? workspaceComposeSplitHeight
      : Math.round(window.innerHeight * defaultComposeRatio);
    const clamped = clampComposerSplitHeight(desired);
    document.body.dataset.composerStretched = 'true';
    inputBar.style.setProperty('--composer-target-height', `${clamped}px`);
    inputBar.style.setProperty('--composer-live-height', `${clamped}px`);
    resizeTextarea();
    return;
  }

  // Balanced stage: use custom dragged height if user stretched the splitter, otherwise natural content fit
  if (workspaceComposerCustomHeight > 0) {
    const clamped = clampComposerSplitHeight(workspaceComposerCustomHeight);
    document.body.dataset.composerStretched = 'true';
    inputBar.style.setProperty('--composer-target-height', `${clamped}px`);
    inputBar.style.setProperty('--composer-live-height', `${clamped}px`);
  } else {
    delete document.body.dataset.composerStretched;
    inputBar.style.removeProperty('--composer-target-height');
    inputBar.style.removeProperty('--composer-live-height');
  }
  resizeTextarea();
}

function setupComposerVerticalResize() {
  const splitter = document.getElementById('workspace-composer-splitter');
  const inputBar = document.getElementById('input-bar');
  if (!splitter || !inputBar) return;

  let dragState = null;

  splitter.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    const startH = inputBar.getBoundingClientRect().height;
    dragState = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH
    };
    splitter.classList.add('active');
    document.body.classList.add('composer-resizing');
  });

  splitter.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const deltaY = dragState.startY - e.clientY;
    if (workspaceStageMode === 'review' && deltaY > 10) {
      setWorkspaceStage('balanced', { silent: true });
    }
    if (workspaceStageMode === 'review') return;

    const nextH = clampComposerSplitHeight(dragState.startH + deltaY);
    if (workspaceStageMode === 'compose') {
      workspaceComposeSplitHeight = nextH;
    } else {
      workspaceComposerCustomHeight = nextH;
    }
    applyComposerHeightState();
  });

  const finishDrag = () => {
    if (!dragState) return;
    dragState = null;
    splitter.classList.remove('active');
    document.body.classList.remove('composer-resizing');
    if (workspaceComposerCustomHeight > 0) {
      void saveOptimizerSettings({ composerHeight: workspaceComposerCustomHeight });
    }
    window.dispatchEvent(new Event('resize'));
  };

  splitter.addEventListener('pointerup', finishDrag);
  splitter.addEventListener('pointercancel', finishDrag);
  splitter.addEventListener('lostpointercapture', finishDrag);

  splitter.addEventListener('dblclick', () => {
    workspaceComposerCustomHeight = 0;
    workspaceComposeSplitHeight = 0;
    if (workspaceStageMode === 'compose') {
      setWorkspaceStage('balanced');
    } else {
      applyComposerHeightState();
    }
    void saveOptimizerSettings({ composerHeight: 0 });
    showToast('已恢复默认上下分屏比例');
  });

  splitter.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowUp' ? 28 : e.key === 'ArrowDown' ? -28 : 0;
    if (!step) return;
    e.preventDefault();
    if (workspaceStageMode === 'review' && step > 0) {
      setWorkspaceStage('balanced', { silent: true });
    }
    const currentH = inputBar.getBoundingClientRect().height;
    const nextH = clampComposerSplitHeight(currentH + step);
    if (workspaceStageMode === 'compose') {
      workspaceComposeSplitHeight = nextH;
    } else {
      workspaceComposerCustomHeight = nextH;
      void saveOptimizerSettings({ composerHeight: workspaceComposerCustomHeight });
    }
    applyComposerHeightState();
  });

  window.addEventListener('resize', () => {
    if (document.body.dataset.composerStretched === 'true') {
      applyComposerHeightState();
    }
  });
}

function setWorkspaceStage(stage, { focusInput = false, silent = false } = {}) {
  const normalized = stage === 'compose' || stage === 'review' ? stage : 'balanced';
  const changed = workspaceStageMode !== normalized;
  workspaceStageMode = normalized;
  document.body.dataset.workspaceStage = normalized;

  document.querySelectorAll('#workspace-stage-switcher .workspace-stage-btn').forEach((btn) => {
    const active = btn.dataset.stage === normalized;
    btn.setAttribute('aria-selected', String(active));
    btn.classList.toggle('is-active', active);
  });

  // Top AI panels remain live & visible in the upper split during Compose mode (zero empty black void),
  // so the redundant top peek ribbon stays tucked away.
  const peekTop = document.getElementById('workspace-stage-peek-top');
  if (peekTop) {
    peekTop.hidden = true;
  }

  if (normalized === 'compose' && workspaceFocusComposerCollapsed) {
    setFocusComposerCollapsed(false);
  }

  const sizeBtn = document.getElementById('workspace-composer-size-btn');
  if (sizeBtn) {
    const icon = sizeBtn.querySelector('.material-symbols-outlined');
    const lbl = sizeBtn.querySelector('.btn-text');
    if (normalized === 'compose') {
      if (icon) icon.textContent = 'expand_more';
      if (lbl) lbl.textContent = getLocalizedText('workspaceCollapseCompose', '收起放大');
      sizeBtn.classList.add('is-active');
    } else {
      if (icon) icon.textContent = 'expand_less';
      if (lbl) lbl.textContent = getLocalizedText('workspaceExpandCompose', '放大输入');
      sizeBtn.classList.remove('is-active');
    }
  }

  if (normalized === 'review') {
    clearPromptAutocomplete();
  }
  syncWorkspaceReviewDockSummary();
  applyComposerHeightState();

  if (focusInput && normalized !== 'review') {
    const input = document.getElementById('unified-input');
    try {
      input?.focus({ preventScroll: true });
    } catch {
      input?.focus();
    }
    focusUnifiedInput({ force: true });
  }
  if (changed && !silent) {
    window.dispatchEvent(new Event('resize'));
  }
}

function closeWorkspaceOptimizerPanel({ restoreStage = true } = {}) {
  const panel = document.getElementById('workspace-optimizer-panel');
  if (panel) panel.hidden = true;
  if (restoreStage && workspaceStageBeforeOptimizer && workspaceStageMode === 'compose') {
    const prev = workspaceStageBeforeOptimizer;
    workspaceStageBeforeOptimizer = null;
    setWorkspaceStage(prev === 'review' ? 'balanced' : prev);
  } else {
    workspaceStageBeforeOptimizer = null;
    applyComposerHeightState();
  }
}

async function openAndRunWorkspaceOptimizer() {
  const panel = document.getElementById('workspace-optimizer-panel');
  if (!panel) return;
  clearPromptAutocomplete();
  panel.hidden = false;
  if (isAutoStageEnabled()) {
    if (workspaceStageMode !== 'compose') {
      workspaceStageBeforeOptimizer = workspaceStageMode;
      setWorkspaceStage('compose');
    } else {
      applyComposerHeightState();
    }
  } else if (workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  } else {
    applyComposerHeightState();
  }
  // Collapse director chips drawer when optimizer opens (active selections remain visible in 1-line modifier summary).
  const dirBar = document.getElementById('workspace-director-bar');
  const dirBtn = document.getElementById('workspace-director-btn');
  if (dirBar && !dirBar.hidden) {
    dirBar.hidden = true;
    dirBtn?.setAttribute('aria-expanded', 'false');
    dirBtn?.classList.remove('is-active');
  }
  await runWorkspacePromptOptimization();
}

function initVisualStudioTools() {
  // 1) Load optimizer settings, custom director chips & reusable Custom API provider keys
  void Promise.all([loadOptimizerSettings(), refreshAvailableCustomApiProviders()]).then(([saved]) => {
    workspaceOptimizerSettings = saved;
    workspaceOptimizerLang = saved.outputLang === 'en' ? 'en' : 'zh';
    workspaceComposerCustomHeight = Number(saved.composerHeight) > 0 ? Number(saved.composerHeight) : 0;
    document.querySelectorAll('.optimizer-lang-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.optLang === workspaceOptimizerLang));
    });
    populateOptimizerConfigFields();
    renderWorkspaceDirectorBar();
    syncTabAutocompleteToggleUi();
    syncAutoStageToggleUi();
    applyComposerHeightState();
  });

  onCustomApiSecretChanged(() => {
    void refreshAvailableCustomApiProviders();
  });
  if (typeof BroadcastChannel === 'function') {
    try {
      const secretCh = new BroadcastChannel(CUSTOM_API_SECRETS_CHANNEL);
      secretCh.addEventListener('message', () => {
        void refreshAvailableCustomApiProviders();
      });
    } catch {
      // Ignore BroadcastChannel restrictions
    }
  }

  // 1a) Adaptive Spatial Stage controls & Vertical Drag Splitter
  setupComposerVerticalResize();
  syncAutoStageToggleUi();
  setWorkspaceStage('balanced', { silent: true });
  document.querySelectorAll('#workspace-stage-switcher .workspace-stage-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.stage || 'balanced';
      workspaceStageBeforeOptimizer = null;
      setWorkspaceStage(next, { focusInput: next === 'compose' });
    });
  });
  document.getElementById('workspace-peek-expand-outputs')?.addEventListener('click', () => {
    workspaceStageBeforeOptimizer = null;
    setWorkspaceStage('balanced');
  });
  document.getElementById('workspace-composer-size-btn')?.addEventListener('click', () => {
    workspaceStageBeforeOptimizer = null;
    if (workspaceStageMode === 'compose') {
      setWorkspaceStage('balanced');
    } else {
      setWorkspaceStage('compose', { focusInput: true });
    }
  });
  document.getElementById('workspace-review-dock-trigger')?.addEventListener('click', () => {
    workspaceStageBeforeOptimizer = null;
    setWorkspaceStage('balanced', { focusInput: true });
  });
  document.getElementById('workspace-review-expand-btn')?.addEventListener('click', () => {
    workspaceStageBeforeOptimizer = null;
    setWorkspaceStage('balanced', { focusInput: true });
  });
  document.getElementById('workspace-review-compose-btn')?.addEventListener('click', () => {
    workspaceStageBeforeOptimizer = null;
    setWorkspaceStage('compose', { focusInput: true });
  });
  document.querySelector('#input-bar .input-wrapper')?.addEventListener('click', (e) => {
    if (e.target.closest('button, a, input, select, textarea, .image-preview-item, .attachment-doc-chip')) return;
    const input = document.getElementById('unified-input');
    try {
      input?.focus({ preventScroll: true });
    } catch {
      input?.focus();
    }
    focusUnifiedInput({ force: true });
  });
  const toggleAutoStage = async () => {
    const next = !isAutoStageEnabled();
    workspaceOptimizerSettings = await saveOptimizerSettings({ autoStage: next });
    syncAutoStageToggleUi();
    showToast(next ? '已开启自适应空间流转（优化放大输入 · 发送折叠看图）' : '已关闭自适应空间流转，保持当前分屏');
  };
  document.getElementById('workspace-auto-stage-pill')?.addEventListener('click', () => void toggleAutoStage());
  document.getElementById('workspace-auto-stage-menu-btn')?.addEventListener('click', () => void toggleAutoStage());

  // 1b) Real-time AI whole-prompt Tab optimization, Undo, Split Config Button & Modal
  syncTabAutocompleteToggleUi();
  document.getElementById('workspace-tab-autocomplete-toggle')?.addEventListener('click', async () => {
    const nextEnabled = !isTabAutocompleteEnabled();
    workspaceOptimizerSettings = await saveOptimizerSettings({ tabAutocomplete: nextEnabled });
    syncTabAutocompleteToggleUi();
    if (!nextEnabled) {
      clearPromptAutocomplete();
      showToast('已关闭实时 Tab AI 提示词优化');
    } else {
      const effective = getEffectiveAiSettings();
      showToast(effective.apiKey
        ? `已开启实时 Tab AI 优化（${effective.providerLabel} · ${effective.model}）`
        : '已开启实时 Tab 预览（点击右侧「配Key」可接入 AI 大模型实时改写）');
      const input = document.getElementById('unified-input');
      if (input && input.value.trim()) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
        workspaceTabAutocompleteState.dismissedDraft = '';
        schedulePromptAutocomplete({ immediate: true });
      }
    }
  });
  document.getElementById('workspace-tab-ai-config-btn')?.addEventListener('click', () => {
    openAiConfigModal();
  });
  document.getElementById('workspace-realtime-config-link')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openAiConfigModal();
  });
  for (const id of ['workspace-autocomplete-accept', 'workspace-realtime-accept', 'workspace-realtime-opt-body']) {
    const el = document.getElementById(id);
    el?.addEventListener('pointerdown', (e) => e.preventDefault());
    el?.addEventListener('mousedown', (e) => e.preventDefault());
    el?.addEventListener('click', () => acceptPromptAutocomplete());
  }
  for (const id of ['workspace-autocomplete-dismiss', 'workspace-realtime-dismiss']) {
    const el = document.getElementById(id);
    el?.addEventListener('pointerdown', (e) => e.preventDefault());
    el?.addEventListener('mousedown', (e) => e.preventDefault());
    el?.addEventListener('click', () => dismissPromptAutocomplete());
  }
  const undoBtn = document.getElementById('workspace-realtime-undo-btn');
  undoBtn?.addEventListener('pointerdown', (e) => e.preventDefault());
  undoBtn?.addEventListener('mousedown', (e) => e.preventDefault());
  undoBtn?.addEventListener('click', () => undoPromptAutocomplete());

  // AI Config Modal controls
  document.getElementById('ai-modal-close-btn')?.addEventListener('click', closeAiConfigModal);
  document.getElementById('workspace-ai-config-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'workspace-ai-config-modal') closeAiConfigModal();
  });
  document.getElementById('ai-modal-key-reveal')?.addEventListener('click', () => {
    const keyInput = document.getElementById('ai-modal-api-key');
    if (keyInput) keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
  });
  document.querySelectorAll('#workspace-ai-config-modal .ai-preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const epInput = document.getElementById('ai-modal-endpoint');
      const modelInput = document.getElementById('ai-modal-model');
      if (epInput && chip.dataset.endpoint) epInput.value = chip.dataset.endpoint;
      if (modelInput && chip.dataset.model) modelInput.value = chip.dataset.model;
      if (chip.dataset.focusEndpoint === 'true') {
        epInput?.focus();
        epInput?.select();
      } else {
        document.getElementById('ai-modal-api-key')?.focus();
      }
    });
  });
  document.querySelectorAll('#workspace-ai-config-modal .ai-model-quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const modelInput = document.getElementById('ai-modal-model');
      if (modelInput && chip.dataset.model) modelInput.value = chip.dataset.model;
    });
  });
  document.querySelectorAll('#workspace-ai-config-modal .ai-modal-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncAiModalModeRadios(btn.dataset.tabMode);
    });
  });
  document.getElementById('ai-modal-clear-btn')?.addEventListener('click', async () => {
    const keyInput = document.getElementById('ai-modal-api-key');
    if (keyInput) keyInput.value = '';
    workspaceOptimizerSettings = await saveOptimizerSettings({ apiKey: '' });
    workspaceAutocompleteCache.clear();
    populateOptimizerConfigFields();
    syncOptimizerEngineBadge();
    syncTabAutocompleteToggleUi();
    renderAiConfigModalStatus();
    const effective = getEffectiveAiSettings();
    showToast(effective.apiKey
      ? `已清空专属 Key，现自动复用「${effective.providerLabel}」`
      : '已清空专属 API Key');
  });
  document.getElementById('ai-modal-fetch-models-btn')?.addEventListener('click', () => {
    void fetchAiModelsInModal();
  });
  document.getElementById('ai-modal-test-btn')?.addEventListener('click', () => {
    void testAiConfigConnection();
  });
  document.getElementById('ai-modal-save-btn')?.addEventListener('click', () => {
    void saveAiConfigFromModal();
  });

  // 2) Director bar toggle & rendering
  renderWorkspaceDirectorBar();
  const dirBtn = document.getElementById('workspace-director-btn');
  const dirBar = document.getElementById('workspace-director-bar');
  dirBtn?.addEventListener('click', () => {
    if (!dirBar) return;
    const willOpen = dirBar.hidden;
    dirBar.hidden = !willOpen;
    dirBtn.setAttribute('aria-expanded', String(willOpen));
    dirBtn.classList.toggle('is-active', willOpen);
  });
  const clearAllModifiers = () => {
    workspaceDirectorState = createEmptyDirectorState();
    uploadedAttachments.forEach((att) => {
      if (att && !isDocumentAttachment(att)) att.role = 'none';
    });
    renderWorkspaceDirectorBar();
    renderAttachmentPreviews();
    renderWorkspaceModifierHint();
  };
  document.getElementById('workspace-director-clear')?.addEventListener('click', () => {
    workspaceDirectorState = createEmptyDirectorState();
    workspaceAutocompleteCache.clear();
    renderWorkspaceDirectorBar();
    renderWorkspaceModifierHint();
  });
  document.getElementById('director-add-custom-btn')?.addEventListener('click', () => {
    const form = document.getElementById('director-custom-form');
    if (form && !form.hidden) {
      form.hidden = true;
      return;
    }
    openCustomDirectorCreator('custom');
  });
  document.getElementById('director-custom-save')?.addEventListener('click', () => {
    void submitCustomDirectorCreator();
  });
  document.getElementById('director-custom-cancel')?.addEventListener('click', () => {
    const form = document.getElementById('director-custom-form');
    if (form) form.hidden = true;
  });
  for (const fieldId of ['director-custom-label', 'director-custom-prompt']) {
    document.getElementById(fieldId)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void submitCustomDirectorCreator();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const form = document.getElementById('director-custom-form');
        if (form) form.hidden = true;
      }
    });
  }
  document.getElementById('workspace-modifier-clear')?.addEventListener('click', clearAllModifiers);

  // 3) Prompt Optimizer controls
  const optPanel = document.getElementById('workspace-optimizer-panel');
  document.getElementById('workspace-optimize-btn')?.addEventListener('click', () => {
    if (optPanel && !optPanel.hidden && !workspaceOptimizerRunning) {
      closeWorkspaceOptimizerPanel({ restoreStage: true });
      return;
    }
    void openAndRunWorkspaceOptimizer();
  });
  document.getElementById('optimizer-close-btn')?.addEventListener('click', () => {
    closeWorkspaceOptimizerPanel({ restoreStage: true });
  });
  document.getElementById('optimizer-run-btn')?.addEventListener('click', () => {
    void runWorkspacePromptOptimization();
  });

  document.querySelectorAll('.optimizer-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextMode = tab.dataset.optMode === 'variants' ? 'variants' : 'single';
      if (nextMode === workspaceOptimizerMode) return;
      workspaceOptimizerMode = nextMode;
      document.querySelectorAll('.optimizer-tab').forEach((t) => {
        t.setAttribute('aria-selected', String(t.dataset.optMode === workspaceOptimizerMode));
      });
      void runWorkspacePromptOptimization();
    });
  });

  document.querySelectorAll('.optimizer-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextLang = btn.dataset.optLang === 'en' ? 'en' : 'zh';
      if (nextLang === workspaceOptimizerLang) return;
      workspaceOptimizerLang = nextLang;
      document.querySelectorAll('.optimizer-lang-btn').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.optLang === workspaceOptimizerLang));
      });
      void saveOptimizerSettings({ outputLang: nextLang }).then((s) => { workspaceOptimizerSettings = s; });
      void runWorkspacePromptOptimization();
    });
  });

  const cfgDrawer = document.getElementById('optimizer-config-drawer');
  const cfgToggle = document.getElementById('optimizer-config-toggle');
  cfgToggle?.addEventListener('click', () => {
    openAiConfigModal();
  });

  document.getElementById('optimizer-key-reveal')?.addEventListener('click', () => {
    const keyInput = document.getElementById('optimizer-api-key');
    if (keyInput) keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
  });

  const modelSelect = document.getElementById('optimizer-model-select');
  const modelCustom = document.getElementById('optimizer-model-custom');
  modelSelect?.addEventListener('change', () => {
    if (modelCustom) {
      modelCustom.hidden = modelSelect.value !== '__custom__';
      if (!modelCustom.hidden) modelCustom.focus();
    }
  });

  document.getElementById('optimizer-reset-deepseek')?.addEventListener('click', () => {
    const endpointInput = document.getElementById('optimizer-endpoint');
    if (endpointInput) endpointInput.value = DEFAULT_OPTIMIZER_SETTINGS.endpoint;
    if (modelSelect) modelSelect.value = DEFAULT_OPTIMIZER_SETTINGS.model;
    if (modelCustom) { modelCustom.hidden = true; modelCustom.value = ''; }
  });

  document.getElementById('optimizer-save-config')?.addEventListener('click', async () => {
    const apiKey = document.getElementById('optimizer-api-key')?.value?.trim() || '';
    const endpoint = document.getElementById('optimizer-endpoint')?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.endpoint;
    const chosenModel = modelSelect?.value === '__custom__'
      ? (modelCustom?.value?.trim() || DEFAULT_OPTIMIZER_SETTINGS.model)
      : (modelSelect?.value || DEFAULT_OPTIMIZER_SETTINGS.model);
    try {
      const parsed = new URL(endpoint);
      if (parsed.hostname !== 'api.deepseek.com' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost' && chrome?.permissions?.contains) {
        const originPattern = `${parsed.origin}/*`;
        const already = await chrome.permissions.contains({ origins: [originPattern] }).catch(() => false);
        if (!already) {
          await chrome.permissions.request({ origins: [originPattern] }).catch(() => false);
        }
      }
    } catch {
      // Invalid URL will be reported gracefully by optimizer call
    }
    workspaceOptimizerSettings = await saveOptimizerSettings({
      providerPreset: 'deepseek',
      apiKey,
      endpoint,
      model: chosenModel,
      outputLang: workspaceOptimizerLang
    });
    workspaceAutocompleteCache.clear();
    syncOptimizerEngineBadge();
    syncTabAutocompleteToggleUi();
    if (cfgDrawer) cfgDrawer.hidden = true;
    cfgToggle?.setAttribute('aria-expanded', 'false');
    const effective = getEffectiveAiSettings();
    showToast(effective.apiKey ? `已保存 AI 配置 (${effective.providerLabel} · ${effective.model})` : '已清空 API Key，将使用本地结构化优化');
    void runWorkspacePromptOptimization();
  });

  document.getElementById('optimizer-apply-btn')?.addEventListener('click', () => {
    const txt = document.getElementById('optimizer-result-text')?.value || '';
    applyOptimizedPromptToComposer(txt, false);
  });

  document.getElementById('optimizer-apply-send-btn')?.addEventListener('click', () => {
    const txt = document.getElementById('optimizer-result-text')?.value || '';
    applyOptimizedPromptToComposer(txt, true);
  });

  document.getElementById('optimizer-send-variants-btn')?.addEventListener('click', () => {
    const prompts = Array.from(document.querySelectorAll('#optimizer-variants-grid .optimizer-variant-text'))
      .map(el => el.value.trim())
      .filter(Boolean);
    if (!prompts.length) return;
    closeWorkspaceOptimizerPanel({ restoreStage: false });
    showToast(getLocalizedText('workspaceVariantsSent', 'Sent $1 prompt variants across selected windows', [String(prompts.length)]));
    void broadcastMessage(prompts[0], true, null, { variantPrompts: prompts, skipDirectModifiers: true });
  });

  // 4) Pre-send Lightweight Reference Image Editor (Red Pen / Red Box / Aspect-Ratio Padding)
  const refDialog = document.getElementById('workspace-reference-preview');
  const refImg = document.getElementById('workspace-reference-image');
  const refCanvas = document.getElementById('workspace-reference-canvas');
  if (refDialog && refImg && refCanvas) {
    workspaceRefEditor = createReferenceImageEditor({
      dialog: refDialog,
      imageEl: refImg,
      canvasEl: refCanvas,
      toolbarEl: document.getElementById('workspace-ref-editor-toolbar'),
      toggleEditBtn: document.getElementById('workspace-ref-edit-toggle'),
      metaEl: document.getElementById('workspace-reference-meta'),
      saveBtn: document.getElementById('ref-editor-save'),
      resetBtn: document.getElementById('ref-editor-reset'),
      undoBtn: document.getElementById('ref-editor-undo'),
      clearBtn: document.getElementById('ref-editor-clear'),
      toolButtons: Array.from(document.querySelectorAll('#workspace-ref-editor-toolbar .ref-tool-btn[data-tool]')),
      ratioButtons: Array.from(document.querySelectorAll('#workspace-ref-editor-toolbar .ref-ratio-btn[data-ratio]')),
      padColorButtons: Array.from(document.querySelectorAll('#workspace-ref-editor-toolbar .ref-pad-btn[data-pad-color]')),
      onSave: ({ attachmentId, dataUrl, size, annotated, paddedRatio, reset }) => {
        const target = uploadedAttachments.find(item => item.id === attachmentId);
        if (!target) return;
        if (!target.originalDataUrl) {
          target.originalDataUrl = target.dataUrl;
        }
        target.dataUrl = dataUrl;
        target.size = size || target.size;
        target.annotated = Boolean(annotated);
        target.paddedRatio = paddedRatio || 'orig';
        // Give the modified attachment a fresh id so broadcast deduplication treats it as updated
        target.id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        renderAttachmentPreviews();
        updateWorkspaceComposer();
        showToast(reset ? '已恢复原图' : '已保存标注/画幅修改到当前参考图');
      }
    });
  }

  // 5) Full-Screen Side-by-Side Output Comparator (Synced 2.2x Loupe & Batch Download)
  workspaceComparator = createOutputComparator({
    modal: document.getElementById('workspace-comparator-modal'),
    gridEl: document.getElementById('comparator-grid'),
    emptyEl: document.getElementById('comparator-empty'),
    statusEl: document.getElementById('comparator-status'),
    zoomBtn: document.getElementById('comparator-zoom-btn'),
    includePromptCheckbox: document.getElementById('comparator-include-prompt'),
    downloadSelectedBtn: document.getElementById('comparator-download-selected'),
    refreshBtn: document.getElementById('comparator-refresh-btn'),
    closeBtn: document.getElementById('comparator-close-btn'),
    onUseAsReference: (entry, image) => {
      const panel = panels.find(p => p.id === entry.panelId) || null;
      void handleUseGeneratedImageAsReference(panel, image);
    },
    onContinuePanel: (panelId) => {
      selectWorkspaceTarget(panelId);
    },
    onRefresh: () => {
      void openWorkspaceComparator();
    },
    getLatestPrompt: () => lastSentDraft?.text || lastWorkspaceSend?.text || document.getElementById('unified-input')?.value || ''
  });

  document.getElementById('workspace-compare-btn')?.addEventListener('click', () => {
    void openWorkspaceComparator();
  });

  // 6) Single-Window Big-Screen Focus Controls
  document.getElementById('workspace-focus-exit-btn')?.addEventListener('click', () => {
    exitPanelBigScreen();
  });
  document.getElementById('workspace-focus-solo-btn')?.addEventListener('click', () => {
    if (!workspaceFocusedPanelId) return;
    const selected = panels.filter(p => p.selected);
    if (selected.length === 1 && selected[0].id === workspaceFocusedPanelId && panels.length > 1) {
      selectWorkspaceTarget('all');
    } else {
      selectWorkspaceTarget(workspaceFocusedPanelId);
    }
  });
  document.getElementById('workspace-focus-composer-btn')?.addEventListener('click', () => {
    setFocusComposerCollapsed(!workspaceFocusComposerCollapsed);
  });
  document.getElementById('workspace-composer-expand-btn')?.addEventListener('click', () => {
    setFocusComposerCollapsed(false);
    if (workspaceStageMode === 'review') {
      setWorkspaceStage('balanced');
    }
    focusUnifiedInput({ force: true });
  });
  document.getElementById('workspace-composer-exit-focus-btn')?.addEventListener('click', () => {
    exitPanelBigScreen();
  });
  document.getElementById('workspace-solo-expand')?.addEventListener('click', () => {
    const selected = panels.filter(p => p.selected);
    if (selected.length === 1) {
      togglePanelBigScreen(selected[0].id);
    }
  });

  // 7) Persistent Batch & Multi-Window Session History Drawer (Alt+H)
  workspaceBatchHistory = createStudioBatchHistoryController({
    showToast,
    onLoadToComposer: (entry) => {
      loadHistoryBatchIntoComposer(entry);
    },
    onRestoreSessions: (entry) => {
      void restoreAllHistorySessions(entry);
    },
    onRestoreSinglePanelSession: (panelSlot, entry) => {
      void restoreSinglePanelHistorySession(panelSlot, entry);
    },
    onResendBatch: (entry) => {
      resendHistoryBatch(entry);
    },
    onOpenExternalUrl: (url) => {
      if (!url) return;
      if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
        void chrome.tabs.create({ url });
      } else {
        window.open(url, '_blank', 'noopener');
      }
    },
    collectExtraBackupData: async () => {
      const prompts = await getAllPrompts().catch(() => []);
      return {
        prompts,
        optimizerSettings: {
          ...workspaceOptimizerSettings,
          customDirectorOptions: getRuntimeCustomDirectorOptions()
        }
      };
    },
    restoreExtraBackupData: async (extra) => {
      if (!extra || typeof extra !== 'object') return '';
      const notes = [];
      if (Array.isArray(extra.prompts) && extra.prompts.length > 0) {
        const res = await importDefaultLibrary({ prompts: extra.prompts }).catch(() => null);
        if (res?.imported > 0) {
          notes.push(`恢复 ${res.imported} 条提示词模板`);
        }
      }
      if (extra.optimizerSettings && typeof extra.optimizerSettings === 'object') {
        const incomingOpts = normalizeCustomDirectorOptions(extra.optimizerSettings.customDirectorOptions || []);
        const existingOpts = getRuntimeCustomDirectorOptions();
        const mergedMap = new Map(existingOpts.map((item) => [item.id, item]));
        let addedChips = 0;
        for (const item of incomingOpts) {
          if (!mergedMap.has(item.id)) {
            mergedMap.set(item.id, item);
            addedChips += 1;
          }
        }
        const mergedCustom = [...mergedMap.values()];
        workspaceOptimizerSettings = await saveOptimizerSettings({
          ...workspaceOptimizerSettings,
          ...(extra.optimizerSettings.endpoint ? { endpoint: extra.optimizerSettings.endpoint } : {}),
          ...(extra.optimizerSettings.model ? { model: extra.optimizerSettings.model } : {}),
          ...(!workspaceOptimizerSettings.apiKey && extra.optimizerSettings.apiKey
            ? { apiKey: extra.optimizerSettings.apiKey }
            : {}),
          customDirectorOptions: mergedCustom
        });
        setRuntimeCustomDirectorOptions(mergedCustom);
        renderDirectorBar();
        syncOptimizerEngineBadge();
        syncTabAutocompleteToggleUi();
        if (addedChips > 0) {
          notes.push(`恢复 ${addedChips} 个自定义导演参数`);
        }
      }
      return notes.join('、');
    }
  });
  void workspaceBatchHistory.init();
  const versionPill = document.getElementById('app-version-pill');
  if (versionPill && typeof chrome !== 'undefined' && typeof chrome.runtime?.getManifest === 'function') {
    const rawVer = chrome.runtime.getManifest()?.version || '';
    if (rawVer) {
      versionPill.textContent = `v${rawVer}`;
    }
  }
  document.getElementById('workspace-history-btn')?.addEventListener('click', () => {
    workspaceBatchHistory?.toggle();
  });
  document.getElementById('composer-history-btn')?.addEventListener('click', () => {
    workspaceBatchHistory?.toggle();
  });
}

async function snapshotPanelOutputsToHistory(targetPanels = panels, explicitBatchId = null) {
  if (!workspaceBatchHistory) return;
  const candidates = (targetPanels || []).filter(
    (p) => p && panels.includes(p) && WORKSPACE_WEB_PROVIDERS.includes(p.providerId) && p.bridgeReady
  );
  if (candidates.length === 0) return;
  await Promise.all(
    candidates.map(async (panel) => {
      const batchId = explicitBatchId || panel.lastHistoryBatchId || workspaceBatchHistory.getLatestBatchId();
      if (!batchId) return;
      try {
        const rawImages = await collectGeneratedImagesFromPanel(panel, 1);
        const latest = rawImages?.[0] ? await resolveGeneratedImageDataUrl(rawImages[0]) : null;
        const convUrl = panel.currentUrl || panel.savedConversationUrl || latest?.conversationUrl || '';
        if (convUrl || latest?.dataUrl) {
          await workspaceBatchHistory.updateBatchPanelSession(batchId, panel.id, {
            conversationUrl: convUrl,
            outputDataUrl: latest?.dataUrl || ''
          });
        }
      } catch {
        // Best-effort history thumbnail snapshot
      }
    })
  );
}

function loadHistoryBatchIntoComposer(entry, { silentToast = false } = {}) {
  if (!entry) return false;
  if (broadcastGate.isActive()) {
    showToast('当前正在发送中，请稍候再载入历史批次');
    return false;
  }
  clearPromptAutocomplete();
  const input = document.getElementById('unified-input');
  const restoredText = (entry.rawText || entry.compiledText || '').trim();
  if (input) {
    input.value = restoredText;
    workspaceTabAutocompleteState.dismissedDraft = restoredText;
  }

  if (Array.isArray(entry.attachments)) {
    const now = Date.now();
    uploadedAttachments = entry.attachments
      .filter((att) => att && (
        att.dataUrl ||
        (att.kind === 'document' && (att.bytes || typeof att.textContent === 'string'))
      ))
      .slice(0, MAX_ATTACHMENT_COUNT)
      .map((att, idx) => ({
        id: `${now}_hist_${idx}_${Math.random().toString(36).slice(2, 8)}`,
        kind: att.kind || 'image',
        name: att.name || `history-ref-${idx + 1}.png`,
        type: att.type || (att.kind === 'document' ? 'application/octet-stream' : 'image/png'),
        ext: att.ext || (att.kind === 'document' ? '' : '.png'),
        size: att.size || (typeof att.dataUrl === 'string' ? Math.round((att.dataUrl.length * 3) / 4) : 0),
        badge: att.badge || '',
        badgeTone: att.badgeTone || '',
        dataUrl: att.dataUrl || '',
        originalDataUrl: att.dataUrl || '',
        role: att.role && REFERENCE_ROLE_MAP[att.role] ? att.role : 'none',
        annotated: false,
        paddedRatio: 'orig',
        ...(att.bytes ? { bytes: att.bytes } : {}),
        ...(typeof att.textContent === 'string' ? { textContent: att.textContent, isPlainText: true } : { isPlainText: Boolean(att.isPlainText) })
      }));
  } else {
    uploadedAttachments = [];
  }

  const nextDirector = createEmptyDirectorState();
  if (entry.directorState && typeof entry.directorState === 'object') {
    nextDirector.frame = entry.directorState.frame || null;
    nextDirector.lighting = entry.directorState.lighting || null;
    nextDirector.guard = Array.isArray(entry.directorState.guard) ? [...entry.directorState.guard] : [];
    nextDirector.custom = Array.isArray(entry.directorState.custom) ? [...entry.directorState.custom] : [];
  }
  workspaceDirectorState = nextDirector;

  for (const [panelId, delivery] of workspaceDelivery.entries()) {
    if (delivery && ['submitted', 'forwarded', 'filled'].includes(delivery.state)) {
      workspaceDelivery.delete(panelId);
    }
  }

  if (workspaceFocusComposerCollapsed) {
    setFocusComposerCollapsed(false);
  }
  if (workspaceStageMode === 'review') {
    setWorkspaceStage('balanced');
  }
  renderWorkspaceDirectorBar();
  renderAttachmentPreviews();
  renderWorkspaceModifierHint();
  resizeTextarea();
  updateWorkspaceComposer();
  focusUnifiedInput({ force: true });
  if (!silentToast) {
    showToast('已载入历史批次（含提示词、参考图角色锁定与导演参数），修改后可直接发送');
  }
  return true;
}

async function restoreSinglePanelHistorySession(
  panelSlot,
  entry,
  { usedPanelIds = null, focusComposer = true, toast = true } = {}
) {
  if (!panelSlot?.conversationUrl) return null;
  if (broadcastGate.isActive() || workspaceBatchPending) {
    if (toast) showToast('当前正在发送中，请稍候再恢复历史会话');
    return null;
  }

  const isAvailable = (p) => p && (!usedPanelIds || !usedPanelIds.has(p.id));
  let targetPanel = panels.find(
    (p) => isAvailable(p) && p.id === panelSlot.panelId && p.providerId === panelSlot.providerId
  );
  if (!targetPanel) {
    targetPanel = panels.find(
      (p) =>
        isAvailable(p) &&
        p.providerId === panelSlot.providerId &&
        p.instanceNumber === panelSlot.instanceNumber
    );
  }
  if (!targetPanel) {
    targetPanel = panels.find((p) => isAvailable(p) && p.providerId === panelSlot.providerId);
  }

  if (!targetPanel) {
    if (panels.length >= MAX_PANELS) {
      if (toast) showToast(`窗口数量已达上限 (${MAX_PANELS})，请先关闭一个窗口后再恢复`);
      return null;
    }
    await addPanel(panelSlot.providerId, {
      conversationUrl: panelSlot.conversationUrl,
      chatgptEntryMode: panelSlot.chatgptEntryMode || 'images',
      saveConfig: true
    });
    targetPanel = panels[panels.length - 1] || null;
    if (targetPanel) {
      targetPanel.lastHistoryBatchId = entry?.id || targetPanel.lastHistoryBatchId;
      usedPanelIds?.add(targetPanel.id);
    }
  } else {
    usedPanelIds?.add(targetPanel.id);
    await Promise.race([
      snapshotPanelOutputsToHistory([targetPanel]),
      new Promise((resolve) => setTimeout(resolve, 300))
    ]);
    clearTimeout(targetPanel.freshChatReset?.timer);
    targetPanel.freshChatReset = null;
    targetPanel.freshChatFailure = null;
    if (targetPanel.providerId === 'chatgpt' && panelSlot.chatgptEntryMode) {
      targetPanel.chatgptEntryMode = normalizeChatgptEntryMode(panelSlot.chatgptEntryMode);
      syncPanelChatgptEntryControl(targetPanel);
    }
    targetPanel.lastHistoryBatchId = entry?.id || targetPanel.lastHistoryBatchId;
    workspaceDelivery.delete(targetPanel.id);
    setWorkspacePanelStatus(targetPanel);
    reloadPanelIframe(targetPanel, panelSlot.conversationUrl);
    targetPanel.savedConversationUrl = panelSlot.conversationUrl;
    targetPanel.currentUrl = panelSlot.conversationUrl;
    updateWorkspaceOpenLabel(targetPanel);
    scheduleWorkspaceSave();
  }

  if (focusComposer && entry) {
    const input = document.getElementById('unified-input');
    if (input && !input.value.trim() && uploadedAttachments.length === 0) {
      loadHistoryBatchIntoComposer(entry, { silentToast: true });
    } else {
      if (workspaceStageMode === 'review') setWorkspaceStage('balanced');
      focusUnifiedInput({ force: true });
    }
  }
  if (toast && targetPanel) {
    showToast(`已将 ${getPanelLabel(targetPanel)} 切回历史会话，可继续多轮改图`);
  }
  return targetPanel;
}

async function restoreAllHistorySessions(entry) {
  if (!entry || !Array.isArray(entry.panels)) return;
  if (broadcastGate.isActive() || workspaceBatchPending) {
    showToast('当前正在发送中，请稍候再恢复历史会话');
    return;
  }
  const sessionSlots = entry.panels.filter((p) => Boolean(p?.conversationUrl));
  if (sessionSlots.length === 0) {
    loadHistoryBatchIntoComposer(entry);
    return;
  }
  await Promise.race([
    snapshotPanelOutputsToHistory(panels),
    new Promise((resolve) => setTimeout(resolve, 350))
  ]);
  const usedPanelIds = new Set();
  let restoredCount = 0;
  for (const slot of sessionSlots) {
    const restored = await restoreSinglePanelHistorySession(slot, entry, {
      usedPanelIds,
      focusComposer: false,
      toast: false
    });
    if (restored) restoredCount += 1;
  }
  const missingSlots = entry.panels.length - sessionSlots.length;
  loadHistoryBatchIntoComposer(entry, { silentToast: true });
  if (missingSlots > 0) {
    showToast(`已恢复 ${restoredCount} 个已记录会话（另有 ${missingSlots} 个旧窗口当时未保存会话链接，已载入提示词与参考图可直接发送）`);
  } else {
    showToast(`已恢复 ${restoredCount} 个窗口的历史会话，并载入当时的提示词与参考图`);
  }
}

function resendHistoryBatch(entry) {
  if (!entry) return;
  if (!loadHistoryBatchIntoComposer(entry, { silentToast: true })) return;
  if (Array.isArray(entry.variantPrompts) && entry.variantPrompts.length > 1) {
    void broadcastMessage(entry.variantPrompts[0], true, null, {
      variantPrompts: entry.variantPrompts,
      skipDirectModifiers: true
    });
    return;
  }
  const input = document.getElementById('unified-input');
  void broadcastMessage(input?.value || entry.rawText || entry.compiledText || '', true);
}

// Initialize on load
init();
