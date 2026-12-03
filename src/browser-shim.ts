/* istanbul ignore file: build-time shim, injected by tools/build.mjs */

/**
 * esbuild `inject` target: every free reference to the global `browser` in the
 * bundles resolves to this export. Firefox provides the promise-based API as
 * `browser`; Chrome (MV3) provides the same promise-based API as `chrome`.
 */
type WebExtApi = typeof browser;
const g = globalThis as unknown as { browser?: WebExtApi; chrome?: WebExtApi };
const api = (g.browser ?? g.chrome) as WebExtApi;

export { api as browser };
