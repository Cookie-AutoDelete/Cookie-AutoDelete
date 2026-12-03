# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Cookie AutoDelete (CAD): a Firefox/Chrome WebExtension that deletes cookies and other site data (localStorage, IndexedDB, cache, plugin data, service workers) for sites whose tabs have closed, unless a whitelist/greylist expression protects them. TypeScript + React 19 + Redux 5, bundled with esbuild. The default branch is `3.X.X-Branch`.

`extension/manifest.json` is **Manifest V3** and holds only what both browsers share. `tools/build.mjs` adds the per-browser parts: Chrome gets `background.service_worker` and `minimum_chrome_version`; Firefox gets `background.scripts`, the `contextualIdentities` permission and `browser_specific_settings` (gecko id, `strict_min_version`, `data_collection_permissions`). Minimums are Chrome 130 and Firefox 140.

**The background can be suspended at any time** (service worker in Chrome, event page in Firefox). Nothing that must survive a wake-up may live only in memory. See "Background lifecycle".

## Commands

```bash
npm install            # node_modules is not checked in; install before anything else (Node >= 22.12, see .nvmrc)
npm run dev            # tools/build.mjs --watch -> dist/chrome and dist/firefox (unminified, source maps)
npm run compile        # one-off production build into dist/
npm run build          # typecheck + production build + builds/*.zip and *.xpi
npm run analyze        # bundle size breakdown
npm run typecheck      # tsc --noEmit for src and for __tests__
npm test               # jest --coverage
npm run lint           # eslint . (src, tests and tools)
npm run test-all       # typecheck + test + lint (CI runs these, then the build and web-ext lint)

npx jest __tests__/services/Libs.spec.ts                    # single test file
npx jest -t "getStoreId"                                    # tests matching a name
npx jest __tests__/services/Libs.spec.ts --coverage=false   # faster, skips coverage
```

To load the unpacked extension, run `dev` or `compile`, then load `dist/firefox/manifest.json` in Firefox at `about:debugging`, or the `dist/chrome/` folder in Chrome (Developer Mode, then Load unpacked).

Formatting is Prettier: single quotes, trailing commas, 2 spaces (`.prettierrc`). ESLint 10 uses a flat config (`eslint.config.mjs`) with typescript-eslint, `@eslint-react` and `eslint-plugin-react-hooks`. TypeScript is on 6.x because typescript-eslint and ts-jest do not support 7 yet.

## Build

`tools/build.mjs` is the whole build (esbuild JS API, no webpack):

- `background` is one self-contained IIFE (`bundles/background.js`) with no code splitting. The build fails if it pulls in React, FontAwesome, Bootstrap or anything under `src/ui/`, because it must run without a DOM.
- `popup` and `settings` are ESM with splitting. The HTML pages load them with `<script type="module">`; chunk names are hashed, so nothing hard-codes them.
- `src/ui/styles.css` imports Bootstrap 5, and PurgeCSS cuts it to what `src/**/*.{ts,tsx}` and `extension/**/*.html` use. A class that is only built at runtime must go in `CSS_SAFELIST` in `build.mjs`.
- `src/browser-shim.ts` is injected into every bundle: `browser` is `globalThis.browser ?? chrome`. There is no `webextension-polyfill`; the Chrome APIs used here all return Promises.
- Output goes to `dist/chrome` and `dist/firefox` (gitignored). `--zip` also writes `builds/Cookie-AutoDelete_<tag>_{Chrome.zip,Firefox.zip,Firefox.xpi}`.
- The manifest `version` is taken from `package.json`. When `GITHUB_REF` is a `vX.Y.Z` tag, the build fails unless the tag equals that version.
- Nothing in `extension/manifest.json` is rewritten in place.

## Architecture

### Background lifecycle (`src/background.ts`)

- All listeners are registered **synchronously at the top level**. Each is wrapped in `gated(...)`, which waits for the `ready` promise (the restored store) before it runs. Do not add a listener inside an async function or after an `await`; the browser would not wake the background for it.
- `initialize()` restores the Redux state from `browser.storage.local` key `state` (a JSON string, passed through `sanitizeState` in `src/redux/Migrate.ts`), builds the store, subscribes `SettingService` and the debounced (1 s) save, and restores `TabEvents.tabToDomain`.
- A `cadSessionStarted` flag in `storage.session` tells a **new browser session** (or a reload/update of the extension) from a plain **wake-up**. Only a new session dispatches `ON_STARTUP` (which resets the session counter), refreshes `cache` (browser, platform), sets the icon and titles, rebuilds the context menus and fills the container cache. A wake only restores state.
- `src/services/SessionState.ts` is the typed wrapper around `storage.session` (`cadSessionStarted`, `pendingCleanupAt`, `tabToDomain`).
- Context menus survive suspension. `ContextMenuEvents.menuRebuild()` runs once per session and when the setting is turned on; every item, including separators, needs an `id`.
- Container (`contextualIdentities`) listeners are registered at start-up like the others and ignore events while the containers setting is off.
- There is no `window`, `document`, `localStorage` or `Image` in the background. Page-side work (clearing localStorage of a tab) goes through `browser.scripting.executeScript`.
- Browser detection is `Libs.detectBrowser()` (extension URL scheme `moz-extension:` / `chrome-extension:`), stored in `state.cache.browserDetect`. Read it through `isChrome`, `isFirefox`, `isFirefoxAndroid`, `isFirefoxNotAndroid` in `Libs.ts`.

### Cleanup delay (`src/services/CleanupScheduler.ts`)

`TabEvents.cleanFromTabEvents` asks `CleanupScheduler.schedule()`. The first request stores `pendingCleanupAt` in `storage.session`, creates a fallback `browser.alarms` entry and sets a `setTimeout` for the exact delay. Later requests while one is pending are ignored. The timer, the alarm and `resume()` (called by `initialize()` after a wake) all end in `run()`, which clears both and dispatches `cookieCleanup` once. Turning automatic cleaning off calls `cancel()`.

### Background-owned Redux store shared over a port

- `src/redux/Store.ts` builds the plain store (`legacy_createStore` + `redux-thunk`) and exports the `actions` map.
- `src/redux/StoreBridge.ts` replaces the old `redux-webext`. The background side (`createBridgeServer`) answers ports named `cad-store`: it posts the full state when it connects and whenever the state object changes, and it routes `{type:'dispatch', action}` to the creator registered in `actions`, passing `undefined` when the action carries no data. The UI side (`createUIStore`) resolves on the first state, reconnects with a short backoff when the background was suspended, and queues dispatches meanwhile.
- **A new action the UI dispatches must be added to the `actions` map in `Store.ts`**, or the background logs an error and ignores it.
- UI components dispatch the plain `*UI` action creators from `src/redux/Actions.ts` (e.g. `addExpressionUI`). The background thunk of the same type (e.g. `addExpression`) does the real work: sanitizing `storeId`, applying container defaults, and calling `checkIfProtected`.
- State shape (`State` in `src/typings/Global.d.ts`): `lists` (expressions keyed by storeId), `settings` (keyed by `SettingID`), `activityLog`, the deleted-cookie counters, and `cache` (runtime-only facts such as `browserDetect`, `platformOs`, and container names keyed by cookieStoreId).
- The popup also opens a `runtime.connect` port named `popupCAD_<hostname>,<storeId>` (`src/services/PopupPortService.ts`). The background uses it to push `cookieUpdated` messages so the popup refreshes its cookie count; the popup reconnects when the port drops.

### Types and enums

`src/typings/Global.d.ts` and `Cleanup.d.ts` declare global **types** (`State`, `Expression`, ...), used without imports. The enums (`SettingID`, `ListType`, `SiteDataType`, `browserName`, `ReasonKeep`, `ReasonClean`, `OpenTabStatus`, `EventListenerAction`) are ordinary `export enum`s in `src/typings/Enums.ts` and **must be imported**, as must `src/typings/ReduxConstants.ts`. (esbuild and `isolatedModules` cannot use ambient `const enum`s.)

### Services (`src/services/`)

- Event handlers are classes with only static members that extend `StoreUser`, and they read `StoreUser.store`. Examples: `TabEvents`, `CookieEvents`, `ContextMenuEvents`, `ContextualIdentitiesEvents`, `SettingService`, `CleanupScheduler`. `background.ts` calls `StoreUser.init(store)` before any of them run. Static class methods are not enumerable, so `global.generateSpies(Class)` does not spy on them; use `jest.spyOn(Class, 'method')`.
- `Libs.ts` holds pure helpers, most of them unit-tested.
- `BrowserActionService.ts` manages the icon, badge and title (`browser.action`).

### Cleanup flow

1. A tab is removed, changes domain, or is discarded. `TabEvents.cleanFromTabEvents` calls `CleanupScheduler.schedule()`.
2. After `CLEAN_DELAY` seconds the scheduler dispatches the `cookieCleanup` thunk.
3. The thunk calls `CleanupService.cleanCookiesOperation`. That function goes through every cookie store (default, private, Firefox containers) and runs `isSafeToClean` on each cookie. A cookie is kept if its domain has an open tab in the same store, or if it matches a WHITE expression (or a GREY one outside startup/grey cleanup). Otherwise it is deleted.
4. After cookies, `otherBrowsingDataCleanup` removes site data through the `browsingData` API (not on Firefox for Android).
5. The thunk records an activity log entry, updates the counters, and shows notifications.
6. On browser startup, `greyCleanup: true` also clears greylisted sites.

### Expressions (`Libs.ts`)

- Each expression is a glob: `*.example.com` matches the apex domain and its subdomains, and `/.../` is a raw regex. IP addresses and CIDR ranges are matched with `ipaddr.js`. Compiled patterns are cached in `getExpressionRegExp`.
- Lists are keyed by the storeId that `getStoreId()` returns: `default`, `private`, or `firefox-container-N`. Always sanitize a raw cookieStoreId through `getStoreId()`.
- Lists are sorted WHITE before GREY, then alphabetically, and the first match wins.
- The special expressions `_Default:WHITE` and `_Default:GREY` hold each container's default options for new expressions.

### Marker cookie for site data

If site-data cleanup is enabled and a site has set no cookies, `TabEvents.getAllCookieActions` sets a cookie named `CADCOOKIENAME` (`CookieAutoDeleteBrowsingDataCleanup`). The cookie pass then finds the domain and its site data gets cleaned. Cookie counts, the popup and activity results filter this cookie out.

### Adding a setting

1. Add the id to `SettingID` in `src/typings/Enums.ts`.
2. Add its default to `initialState` in `src/redux/State.ts`. `validateSettings()` (in `Actions.ts`, run at a new session, on update and after every settings change) adds missing settings to users' stored state. It also forces some settings off where they can't work: containers on Chrome, and several options on Firefox Android.
3. Put side effects of a setting change in `SettingService.onSettingsChange`, which subscribes to the store and returns early unless the `settings` object changed.
4. To drop a setting later, add its id to `OBSOLETE_SETTINGS` in `src/redux/Migrate.ts` so stored state and imported exports lose it.

### UI (`src/ui/`)

- React class and function components connected with `react-redux`, styled with Bootstrap 5 (CSS only; no Bootstrap JS or jQuery), with icons registered in `font-awesome-imports.tsx`.
- Collapsible parts (the popup's cleaning options, the activity log accordion) are driven by React state.
- `HostPermissionBanner` shows when Firefox users turned off the site access of the extension and offers `permissions.request`.
- Settings page release notes are in `src/ui/settings/ReleaseNotes.json` (the page shows the first 5).

## Localization

User-facing strings use `browser.i18n.getMessage(key)`. **Edit only `extension/_locales/en/messages.json`.** Crowdin syncs the other locales (`crowdin.yml`) and commits them with `[ci skip]`. CI also skips branches named `l10n_*`. `__tests__/assets.spec.ts` checks that every key and icon the source names exists.

## Tests

- Jest 30 with `ts-jest` (transpile only; `npm run typecheck` is the type gate) in the `node` environment. `__tests__/setup.js` mocks the WebExtension API as `global.browser` (also aliased as `global.chrome`) built from `jest.fn()`s, with a separate set of mocks per event and per storage area. **If code calls a `browser.*` function or event that is not listed in `setup.js`'s `apis` table, add it there.**
- Use `jest-when` to give return values to mocked browser calls. `global.generateSpies(module)` spies on every export of a module.
- Dates: `__tests__/dateMock.ts` (`advanceTo`, `clear`) wraps Jest's fake timers.
- `setup.js` replaces `console.*` with mocks, so test output is hidden. To print while debugging a test, use `console._log` and the other originals that `setup.js` keeps.
- `__tests__/background.spec.ts` loads the real entry point to check the new-session versus wake-up behavior; `StoreBridge.spec.ts` runs the UI store and the background server against each other over fake ports.
- Tests choose a browser by setting `state.cache.browserDetect`.
- Coverage is collected from all of `src/`. Files that are mostly glue opt out with `/* istanbul ignore file */`. React components have no tests apart from helpers extracted into `UILibs` and `ActivityTable.returnReasonMessages`.
