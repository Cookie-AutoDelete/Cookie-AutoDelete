/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

/**
 * Settings that were removed in 4.0.0. They only existed to carry the
 * "clean localStorage" option over from versions before 3.5.0.
 */
export const OBSOLETE_SETTINGS: readonly string[] = [
  'localstorageCleanup',
  'greyCleanLocalstorage',
  'whiteCleanLocalstorage',
];

export const isObsoleteSetting = (name: string): boolean =>
  OBSOLETE_SETTINGS.includes(name);

/**
 * Cleans up stored state from older versions so the rest of the code can
 * ignore it: the obsolete settings and the per-expression `cleanLocalStorage`
 * flag are dropped. Everything else is kept exactly as stored.
 */
export const sanitizeState = (raw: Partial<State>): Partial<State> => {
  const state = { ...raw };
  if (state.settings) {
    state.settings = Object.fromEntries(
      Object.entries(state.settings).filter(
        ([name]) => !isObsoleteSetting(name),
      ),
    ) as State['settings'];
  }
  if (state.lists) {
    state.lists = Object.fromEntries(
      Object.entries(state.lists).map(([storeId, expressions]) => [
        storeId,
        expressions.map((expression) => {
          if (!('cleanLocalStorage' in expression)) return expression;
          const copy: { [key: string]: unknown } = { ...expression };
          delete copy.cleanLocalStorage;
          return copy as unknown as Expression;
        }),
      ]),
    );
  }
  return state;
};
