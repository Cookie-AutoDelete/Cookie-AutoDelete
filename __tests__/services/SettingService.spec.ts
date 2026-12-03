/**
 * Copyright (c) 2022 CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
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

import { when } from 'jest-when';
import { Store } from 'redux';
import { initialState } from '../../src/redux/State';
// tslint:disable-next-line: import-name
import createStore from '../../src/redux/Store';
import * as BrowserActionService from '../../src/services/BrowserActionService';
import ContextualIdentitiesEvents from '../../src/services/ContextualIdentitiesEvents';
import SettingService from '../../src/services/SettingService';
import StoreUser from '../../src/services/StoreUser';
import { ReduxAction } from '../../src/typings/ReduxConstants';
import {
  clearExpressionsUI,
  resetSettings,
  updateSetting,
} from '../../src/redux/Actions';
import { SettingID } from '../../src/typings/Enums';

const spyBrowserActions: JestSpyObject =
  global.generateSpies(BrowserActionService);

jest.requireActual('../../src/services/StoreUser');
const store: Store<State, ReduxAction> = createStore(initialState);
StoreUser.init(store);

class TestStore extends StoreUser {
  public static changeSetting(
    name: SettingID,
    value: string | boolean | number,
  ) {
    StoreUser.store.dispatch(updateSetting({ name, value }));
  }

  public static changeLists(lists: StoreIdToExpressionList) {
    StoreUser.store.dispatch(clearExpressionsUI(lists));
  }

  public static resetSetting() {
    StoreUser.store.dispatch(resetSettings());
  }
}

class TestSettingService extends SettingService {
  public static getIsInitialized() {
    return SettingService.isInitialized;
  }

  public static getTestCurrent() {
    return SettingService.current;
  }

  public static setIsInitialized(value: boolean) {
    SettingService.isInitialized = value;
  }
}

const defaultTab: browser.tabs.Tab = {
  active: true,
  cookieStoreId: 'firefox-container-5',
  hidden: false,
  highlighted: false,
  incognito: false,
  id: 1,
  index: 0,
  isArticle: false,
  isInReaderMode: false,
  lastAccessed: 12345678,
  pinned: false,
  url: 'https://domain.com',
  windowId: 1,
};

describe('SettingService', () => {
  beforeEach(() => {
    when(global.browser.runtime.getManifest)
      .calledWith()
      .mockReturnValue({ version: '0.12.34' });
    when(global.browser.contextualIdentities.query)
      .calledWith({})
      .mockResolvedValue([] as never);
    when(global.browser.tabs.query)
      .calledWith({ windowType: 'normal' })
      .mockResolvedValue([] as never);
    when(global.browser.contextMenus.update)
      .calledWith(expect.anything(), expect.anything())
      .mockResolvedValue(null as never);
  });

  afterEach(() => {
    TestStore.resetSetting();
  });

  describe('init()', () => {
    it('should fetch settings from store state', () => {
      SettingService.init();
      expect(TestSettingService.getIsInitialized()).toEqual(true);
      expect(TestSettingService.getTestCurrent()).toEqual(
        initialState.settings,
      );
    });
  });
  describe('onSettingsChange()', () => {
    when(global.browser.tabs.query)
      .calledWith({ active: true, windowType: 'normal' })
      .mockResolvedValue([
        defaultTab,
        { ...defaultTab, url: 'https://example.com' },
      ] as never);
    it('should init if not yet initialized', async () => {
      TestSettingService.setIsInitialized(false);
      expect(TestSettingService.getIsInitialized()).toEqual(false);
      await SettingService.onSettingsChange();
      expect(TestSettingService.getIsInitialized()).toEqual(true);
    });
    it('should do nothing if the settings did not change', async () => {
      await SettingService.onSettingsChange();
      global.browser.action.setIcon.mockClear();
      spyBrowserActions.checkIfProtected.mockClear();
      await SettingService.onSettingsChange();
      expect(spyBrowserActions.checkIfProtected).not.toHaveBeenCalled();
    });
    it('should still refresh the icon when only the lists changed', async () => {
      await SettingService.onSettingsChange();
      spyBrowserActions.checkIfProtected.mockClear();
      TestStore.changeLists({ default: [] } as StoreIdToExpressionList);
      await SettingService.onSettingsChange();
      expect(spyBrowserActions.checkIfProtected).toHaveBeenCalledTimes(1);
    });
    it('should initialize ContextualIdentities if recently enabled', async () => {
      const spy = jest.spyOn(ContextualIdentitiesEvents, 'init');
      TestStore.changeSetting(SettingID.CONTEXTUAL_IDENTITIES, true);
      await SettingService.onSettingsChange();
      expect(spy).toHaveBeenCalledTimes(1);
    });
    it('should de-init ContextualIdentities if recently disabled', async () => {
      const spy = jest.spyOn(ContextualIdentitiesEvents, 'deInit');
      TestStore.changeSetting(SettingID.CONTEXTUAL_IDENTITIES, false);
      await SettingService.onSettingsChange();
      expect(spy).toHaveBeenCalledTimes(1);
    });
    it('should clean that site data if it was recently enabled', async () => {
      TestStore.changeSetting(SettingID.CLEANUP_CACHE, true);
      await SettingService.onSettingsChange();
      expect(global.browser.browsingData.remove).toHaveBeenCalledTimes(1);
    });
    it('should NOT clean that site data if it was recently enabled and clean site data on enable is false', async () => {
      TestStore.changeSetting(SettingID.SITEDATA_EMPTY_ON_ENABLE, false);
      await SettingService.onSettingsChange();
      TestStore.changeSetting(SettingID.CLEANUP_CACHE, true);
      await SettingService.onSettingsChange();
      expect(global.browser.browsingData.remove).not.toHaveBeenCalled();
    });
    it('should enable global icon if active mode was recently enabled', async () => {
      TestStore.changeSetting(SettingID.ACTIVE_MODE, true);
      await SettingService.onSettingsChange();
      expect(spyBrowserActions.setGlobalIcon).toHaveBeenCalledWith(true);
    });
    it('should make global icon greyscale and cancel the pending cleanup if active mode was recently disabled', async () => {
      TestStore.changeSetting(SettingID.ACTIVE_MODE, false);
      await SettingService.onSettingsChange();
      expect(global.browser.alarms.clear).toHaveBeenCalledTimes(1);
      expect(global.browser.storage.session.remove).toHaveBeenCalledWith(
        'pendingCleanupAt',
      );
      expect(spyBrowserActions.setGlobalIcon).toHaveBeenCalledWith(false);
    });
    it('should clear contextMenus if recently disabled', async () => {
      TestStore.changeSetting(SettingID.CONTEXT_MENUS, false);
      await SettingService.onSettingsChange();
      expect(global.browser.contextMenus.removeAll).toHaveBeenCalledTimes(1);
      expect(global.browser.contextMenus.create).not.toHaveBeenCalled();
    });
    it('should init contextMenu items if recently enabled', async () => {
      TestStore.changeSetting(SettingID.CONTEXT_MENUS, true);
      await SettingService.onSettingsChange();
      expect(global.browser.contextMenus.removeAll).toHaveBeenCalledTimes(1);
      expect(global.browser.contextMenus.create).toHaveBeenCalled();
    });
  });
});
