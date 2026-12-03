/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

/**
 * Small typed wrapper around storage.session. The background can be suspended
 * at any time in Manifest V3, so anything that must outlive a wake-up (but not
 * a browser restart or an extension reload) lives here instead of in memory.
 */
export interface SessionData {
  /** Set once the per-session start-up work has run. */
  cadSessionStarted: boolean;
  /** Epoch ms at which the delayed automatic cleanup is due. */
  pendingCleanupAt: number;
  /** tabId -> main domain, used to detect domain changes. */
  tabToDomain: { [tabId: number]: string };
}

export const getSession = async <K extends keyof SessionData>(
  key: K,
): Promise<SessionData[K] | undefined> => {
  const result = await browser.storage.session.get(key);
  return result?.[key] as SessionData[K] | undefined;
};

export const setSession = async (
  items: Partial<SessionData>,
): Promise<void> => {
  await browser.storage.session.set(items);
};

export const removeSession = async (
  keys: keyof SessionData | (keyof SessionData)[],
): Promise<void> => {
  await browser.storage.session.remove(keys);
};
