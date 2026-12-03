/**
 * Copyright (c) 2020-2022 Kenneth Tran and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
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

import CleanupScheduler from './CleanupScheduler';
import StoreUser from './StoreUser';
import ContextualIdentitiesEvents from './ContextualIdentitiesEvents';
import { validateSettings } from '../redux/Actions';
import { cadLog, siteDataToBrowser, SITEDATATYPES } from './Libs';
import { checkIfProtected, setGlobalIcon } from './BrowserActionService';
import ContextMenuEvents from './ContextMenuEvents';
import { SettingID } from '../typings/Enums';

export default class SettingService extends StoreUser {
  public static init(): void {
    SettingService.current = StoreUser.store.getState().settings;
    SettingService.currentLists = StoreUser.store.getState().lists;
    SettingService.isInitialized = true;
  }

  public static async onSettingsChange(): Promise<void> {
    if (!SettingService.isInitialized) {
      SettingService.init();
    }
    const previous = SettingService.current;
    const { lists, settings } = StoreUser.store.getState();
    const listsChanged = lists !== SettingService.currentLists;
    SettingService.currentLists = lists;
    // Most state changes (cookie counters, activity log, ...) touch neither.
    if (settings === previous) {
      // A changed list (also by a reset or an import) can change the icon.
      if (listsChanged) await checkIfProtected(StoreUser.store.getState());
      return;
    }
    SettingService.current = settings;

    // Container Mode Changes
    if (SettingService.hasNewValue(previous, SettingID.CONTEXTUAL_IDENTITIES)) {
      if (SettingService.getCurrent(SettingID.CONTEXTUAL_IDENTITIES)) {
        await ContextualIdentitiesEvents.init();
      } else {
        await ContextualIdentitiesEvents.deInit();
      }
    }

    // BrowsingData Settings Check
    for (const siteData of SITEDATATYPES) {
      const sd = `${siteDataToBrowser(siteData)}Cleanup`;
      if (
        (previous[sd] === undefined || !previous[sd].value) &&
        SettingService.current[sd].value
      ) {
        if (
          SettingService.getCurrent(SettingID.SITEDATA_EMPTY_ON_ENABLE) ===
          false
        ) {
          cadLog(
            {
              msg: `${siteData} setting activated, but Empty Site Data on Enable is false. Existing site data kept.`,
              type: 'info',
            },
            SettingService.getCurrent(SettingID.DEBUG_MODE) as boolean,
          );
          continue;
        }
        await browser.browsingData.remove(
          { since: 0 },
          { [siteDataToBrowser(siteData)]: true },
        );
        cadLog(
          {
            msg: `${siteData} setting activated.  All previous ${siteData} has been cleared for a clean slate.`,
            type: 'info',
          },
          SettingService.getCurrent(SettingID.DEBUG_MODE) as boolean,
        );
      }
    }

    // Active Mode (Automatic Cleanup) changes
    if (SettingService.hasNewValue(previous, SettingID.ACTIVE_MODE)) {
      const active = SettingService.getCurrent(
        SettingID.ACTIVE_MODE,
      ) as boolean;
      if (!active) {
        await CleanupScheduler.cancel();
      }
      await setGlobalIcon(active);
      ContextMenuEvents.updateMenuItemCheckbox(
        ContextMenuEvents.MenuID.ACTIVE_MODE,
        active,
      );
    }

    // Context Menu Changes
    if (SettingService.hasNewValue(previous, SettingID.CONTEXT_MENUS)) {
      if (SettingService.getCurrent(SettingID.CONTEXT_MENUS)) {
        await ContextMenuEvents.menuRebuild();
      } else {
        await ContextMenuEvents.menuClear();
      }
    }

    await checkIfProtected(StoreUser.store.getState());

    // Validate Settings Again
    StoreUser.store.dispatch<any>(validateSettings());
  }

  private static getCurrent(s: SettingID): boolean | number | string {
    return SettingService.current[s].value;
  }

  private static hasNewValue(p: MapToSettingObject, s: SettingID): boolean {
    return p[s].value !== SettingService.current[s].value;
  }

  protected static current: MapToSettingObject;
  protected static currentLists: StoreIdToExpressionList | undefined;
  protected static isInitialized = false;
}
