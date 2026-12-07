// Store rating prompt state helper (local-only in chrome.storage.local).

export const RATING_PROMPT_STORAGE_KEY = 'ratingPrompt';
export const RATING_PROMPT_FIRST_THRESHOLD = 20;
export const RATING_PROMPT_LATER_INTERVAL = 50;
export const RATING_PROMPT_REVIEW_URL = '';

export const RATING_PROMPT_ACTIONS = Object.freeze({
  RATE: 'rate',
  LATER: 'later',
  NEVER: 'never'
});

export function createInitialRatingPromptState() {
  return {
    sendCount: 0,
    nextPromptAt: RATING_PROMPT_FIRST_THRESHOLD,
    dismissed: false
  };
}

function toCount(value, fallback) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

export function normalizeRatingPromptState(value) {
  const initial = createInitialRatingPromptState();
  if (!value || typeof value !== 'object') {
    return initial;
  }
  return {
    sendCount: toCount(value.sendCount, initial.sendCount),
    nextPromptAt: toCount(value.nextPromptAt, initial.nextPromptAt),
    dismissed: value.dismissed === true
  };
}

export function recordSuccessfulSend(state) {
  const current = normalizeRatingPromptState(state);
  return { ...current, sendCount: current.sendCount + 1 };
}

export function shouldShowRatingPrompt(state) {
  if (!RATING_PROMPT_REVIEW_URL) {
    return false;
  }
  const current = normalizeRatingPromptState(state);
  return !current.dismissed && current.sendCount >= current.nextPromptAt;
}

export function applyRatingPromptAction(state, action) {
  const current = normalizeRatingPromptState(state);
  switch (action) {
    case RATING_PROMPT_ACTIONS.RATE:
    case RATING_PROMPT_ACTIONS.NEVER:
      return { ...current, dismissed: true };
    case RATING_PROMPT_ACTIONS.LATER:
      return { ...current, nextPromptAt: current.sendCount + RATING_PROMPT_LATER_INTERVAL };
    default:
      throw new Error(`Unknown rating prompt action: ${action}`);
  }
}

export async function loadRatingPromptState(storage = chrome.storage.local) {
  const result = await storage.get(RATING_PROMPT_STORAGE_KEY);
  return normalizeRatingPromptState(result?.[RATING_PROMPT_STORAGE_KEY]);
}

async function updateRatingPromptState(storage, update) {
  const next = update(await loadRatingPromptState(storage));
  await storage.set({ [RATING_PROMPT_STORAGE_KEY]: next });
  return next;
}

export function countSuccessfulSend(storage = chrome.storage.local) {
  return updateRatingPromptState(storage, recordSuccessfulSend);
}

export function saveRatingPromptAction(action, storage = chrome.storage.local) {
  return updateRatingPromptState(storage, (state) => applyRatingPromptAction(state, action));
}
