/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { Store } from 'redux';
import { cookieCleanup, validateSettings } from './redux/Actions';
import createStore, { actions } from './redux/Store';
import { sanitizeState } from './redux/Migrate';
import { createBridgeServer } from './redux/StoreBridge';
import {
  checkIfProtected,
  setGlobalIcon,
} from './services/BrowserActionService';
import CleanupScheduler from './services/CleanupScheduler';
import ContextMenuEvents from './services/ContextMenuEvents';
import ContextualIdentitiesEvents from './services/ContextualIdentitiesEvents';
import CookieEvents from './services/CookieEvents';
import { cadLog, detectBrowser, getSetting } from './services/Libs';
import {
  notifyPopups,
  onPopupConnect,
  POPUP_PORT_PREFIX,
} from './services/PopupPortService';
import { getSession, setSession } from './services/SessionState';
import SettingService from './services/SettingService';
import StoreUser from './services/StoreUser';
import TabEvents from './services/TabEvents';
import { browserName, SettingID } from './typings/Enums';
import { ReduxAction, ReduxConstants } from './typings/ReduxConstants';

/**
 * Manifest V3 lifecycle: the background (service worker / event page) can be
 * suspended at any time and woken by any event, so
 *  - every listener below is registered synchronously, at the top level, and
 *    waits for `ready` (the restored store) before it does anything;
 *  - nothing that must survive a wake-up is kept only in memory (see
 *    SessionState.ts), and the once-per-browser-session work runs only when
 *    the `cadSessionStarted` flag in storage.session is missing.
 */
type AppStore = Store<State, ReduxAction>;

// Set once the store has been restored; only used by code that runs after `ready`.
let appStore: AppStore;

// Delay saving to disk to queue up actions
let delaySave = false;
const saveToStorage = () => {
  if (!delaySave) {
    delaySave = true;
    setTimeout(() => {
      delaySave = false;
      return browser.storage.local.set({
        state: JSON.stringify(appStore.getState()),
      });
    }, 1000);
  }
};

const parseState = (raw: unknown): Partial<State> => {
  try {
    return typeof raw === 'string' ? sanitizeState(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
};

const addCache = (store: AppStore, key: string, value: unknown) =>
  store.dispatch({
    payload: { key, value },
    type: ReduxConstants.ADD_CACHE,
  });

/** The part of start-up that must finish before the store is subscribed. */
const startSessionCache = async (store: AppStore) => {
  const mf = browser.runtime.getManifest();
  browser.action.setTitle({
    title: `${mf.name} ${mf.version} [STARTING UP...] (0)`,
  });
  store.dispatch({ type: ReduxConstants.ON_STARTUP });
  // Store the FF version in cache
  if (detectBrowser() === browserName.Firefox) {
    const browserInfo = await browser.runtime.getBrowserInfo();
    addCache(store, 'browserVersion', Number.parseInt(browserInfo.version));
    addCache(store, 'browserInfo', browserInfo);
  }
  // Store which browser environment in cache
  addCache(store, 'browserDetect', detectBrowser());
  // Store platform in cache
  const platformInfo = await browser.runtime.getPlatformInfo();
  addCache(store, 'platformInfo', platformInfo);
  addCache(store, 'platformOs', platformInfo.os);
};

const startSessionUI = async (store: AppStore) => {
  const mf = browser.runtime.getManifest();
  store.dispatch<any>(validateSettings());
  await setGlobalIcon(
    getSetting(store.getState(), SettingID.ACTIVE_MODE) as boolean,
  );
  await checkIfProtected(store.getState());
  // Menus and container names are rebuilt once per session, never per wake-up.
  await ContextMenuEvents.menuRebuild();
  await ContextualIdentitiesEvents.init();
  browser.action.setTitle({
    title: `${mf.name} ${mf.version} [READY] (0)`,
  });
};

const initialize = async (): Promise<AppStore> => {
  const [{ state: rawState }, sessionStarted] = await Promise.all([
    browser.storage.local.get('state'),
    getSession('cadSessionStarted'),
  ]);
  const store = createStore(parseState(rawState));
  const isNewSession = !sessionStarted;

  if (isNewSession) await startSessionCache(store);

  // This is important to initialize the Store for all classes that extend from this
  appStore = store;
  StoreUser.init(store);
  SettingService.init();
  store.subscribe(SettingService.onSettingsChange);
  store.subscribe(saveToStorage);

  await TabEvents.restore();
  if (isNewSession) {
    await startSessionUI(store);
    await setSession({ cadSessionStarted: true });
  }
  // A cleanup may have come due while the background was suspended.
  await CleanupScheduler.resume();

  cadLog(
    {
      msg: `background.initialize has been executed (new session: ${isNewSession})`,
      type: 'info',
    },
    getSetting(store.getState(), SettingID.DEBUG_MODE) as boolean,
  );
  return store;
};

const ready: Promise<AppStore> = initialize();
ready.catch((e) => {
  // eslint-disable-next-line no-console
  console.error('Cookie AutoDelete failed to start', e);
});

/** Wraps a listener so it runs only after the store has been restored. */
const gated =
  <A extends unknown[]>(fn: (...args: A) => unknown) =>
  (...args: A): void => {
    ready
      .then(() => fn(...args))
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.error('Cookie AutoDelete listener failed', e);
      });
  };

const greyCleanup = () => {
  if (getSetting(appStore.getState(), SettingID.ACTIVE_MODE)) {
    cadLog(
      {
        msg: `background.greyCleanup:  dispatching browser restart greyCleanup.`,
      },
      getSetting(appStore.getState(), SettingID.DEBUG_MODE) as boolean,
    );
    appStore.dispatch<any>(
      cookieCleanup({
        greyCleanup: true,
        ignoreOpenTabs: getSetting(
          appStore.getState(),
          SettingID.CLEAN_OPEN_TABS_STARTUP,
        ),
      }),
    );
  }
};

const onBrowserStartup = async () => {
  const state = appStore.getState();
  const debug = getSetting(state, SettingID.DEBUG_MODE) === true;
  if (getSetting(state, SettingID.ACTIVE_MODE) === true) {
    if (getSetting(state, SettingID.ENABLE_GREYLIST) === true) {
      let isFFSessionRestore = false;
      const startupTabs = await browser.tabs.query({ windowType: 'normal' });
      startupTabs.forEach((tab) => {
        if (tab.url === 'about:sessionrestore') isFFSessionRestore = true;
      });
      if (!isFFSessionRestore) {
        greyCleanup();
      } else {
        cadLog(
          {
            msg: 'Found a tab with [ about:sessionrestore ] in Firefox. Skipping Grey startup cleanup this time.',
            type: 'info',
          },
          debug,
        );
      }
    } else {
      cadLog(
        {
          msg: 'GreyList Cleanup setting is disabled.  Not cleaning cookies on startup.',
          type: 'info',
        },
        debug,
      );
    }
  }
  await checkIfProtected(appStore.getState());
};

const onInstalled = async (details: browser.runtime._OnInstalledDetails) => {
  await checkIfProtected(appStore.getState());
  switch (details.reason) {
    case 'install':
      await browser.runtime.openOptionsPage();
      break;
    case 'update':
      // Validate Settings to get new settings (if any).
      appStore.dispatch<any>(validateSettings());
      if (getSetting(appStore.getState(), SettingID.ENABLE_NEW_POPUP)) {
        await browser.runtime.openOptionsPage();
      }
      break;
    default:
      break;
  }
};

const onBridgeConnect = createBridgeServer(ready, actions);

// ---- Listeners: all registered synchronously, in the same turn as the script.
browser.runtime.onConnect.addListener((port) => {
  if (port.name.startsWith(POPUP_PORT_PREFIX)) {
    onPopupConnect(port);
  } else {
    onBridgeConnect(port);
  }
});
browser.runtime.onStartup.addListener(gated(onBrowserStartup));
browser.runtime.onInstalled.addListener(gated(onInstalled));

browser.tabs.onUpdated.addListener(gated(TabEvents.onDomainChange));
browser.tabs.onUpdated.addListener(gated(TabEvents.onTabDiscarded));
browser.tabs.onUpdated.addListener(gated(TabEvents.onTabUpdate));
browser.tabs.onRemoved.addListener(gated(TabEvents.onDomainChangeRemove));
browser.tabs.onRemoved.addListener(gated(TabEvents.cleanFromTabEvents));

// This should update the cookie badge count (and open popups) when cookies change.
browser.cookies.onChanged.addListener(
  gated((changeInfo: Parameters<typeof CookieEvents.onCookieChanged>[0]) => {
    notifyPopups(changeInfo);
    return CookieEvents.onCookieChanged(changeInfo);
  }),
);

browser.alarms.onAlarm.addListener(gated(CleanupScheduler.onAlarm));

// Not available on every platform (e.g. Firefox Android has no context menus
// and Chrome has no containers).
browser.contextMenus?.onClicked.addListener(
  gated(async (info: browser.menus.OnClickData, tab?: browser.tabs.Tab) => {
    const clickedTab =
      tab ??
      (await browser.tabs.query({ active: true, currentWindow: true }))[0];
    if (clickedTab)
      await ContextMenuEvents.onContextMenuClicked(info, clickedTab);
  }),
);
browser.contextualIdentities?.onCreated.addListener(
  gated(ContextualIdentitiesEvents.onContainerCreated),
);
browser.contextualIdentities?.onRemoved.addListener(
  gated(ContextualIdentitiesEvents.onContainerRemoved),
);
browser.contextualIdentities?.onUpdated.addListener(
  gated(ContextualIdentitiesEvents.onContainerUpdated),
);
