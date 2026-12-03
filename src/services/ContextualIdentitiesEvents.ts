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

import StoreUser from './StoreUser';
import { removeListUI } from '../redux/Actions';
import contextualIdentitiesChangeInfo = browser.contextualIdentities.contextualIdentitiesChangeInfo;
import { cadLog, getSetting } from './Libs';
import { ReduxConstants } from '../typings/ReduxConstants';
import { SettingID } from '../typings/Enums';

export default class ContextualIdentitiesEvents extends StoreUser {
  /**
   * Populates the cache with the mapped Container ID to Name.
   * The container listeners are registered at start-up (background.ts) and
   * check the setting themselves, so there is nothing to add/remove here.
   */
  public static async init(): Promise<void> {
    if (
      !browser.contextualIdentities ||
      !(getSetting(
        StoreUser.store.getState(),
        SettingID.CONTEXTUAL_IDENTITIES,
      ) as boolean)
    )
      return;
    await ContextualIdentitiesEvents.cacheCookieStoreIdNames();
  }

  /**
   * Attempts to 'un-define' existing containers in the cache.
   */
  public static async deInit(): Promise<void> {
    if (!browser.contextualIdentities) return;
    const existingContainers = await browser.contextualIdentities.query({});
    for (const ci of existingContainers) {
      StoreUser.store.dispatch({
        payload: {
          key: ci.cookieStoreId,
          value: undefined,
        },
        type: ReduxConstants.ADD_CACHE,
      });
    }
    cadLog(
      {
        msg: `ContextualIdentitiesEvents.deInit:  Container cache has been cleared.`,
      },
      getSetting(StoreUser.store.getState(), SettingID.DEBUG_MODE) as boolean,
    );
  }

  /**
   * This will add the new container mapping to the cache.
   * @param changeInfo The ContextualIdentity object that was created.
   */
  public static onContainerCreated(
    changeInfo: contextualIdentitiesChangeInfo,
  ): void {
    if (
      !getSetting(StoreUser.store.getState(), SettingID.CONTEXTUAL_IDENTITIES)
    )
      return;
    StoreUser.store.dispatch({
      payload: {
        key: changeInfo.contextualIdentity.cookieStoreId,
        value: changeInfo.contextualIdentity.name,
      },
      type: ReduxConstants.ADD_CACHE,
    });
  }

  /**
   * This should remove the related cookieStoreId/container when removed in Firefox.
   * @param changeInfo The ContextualIdentity Object that was removed.
   */
  public static onContainerRemoved(
    changeInfo: contextualIdentitiesChangeInfo,
  ): void {
    if (
      !getSetting(StoreUser.store.getState(), SettingID.CONTEXTUAL_IDENTITIES)
    )
      return;
    // Only remove expression list id if setting is enabled.
    if (
      getSetting(
        StoreUser.store.getState(),
        SettingID.CONTEXTUAL_IDENTITIES_AUTOREMOVE,
      )
    ) {
      StoreUser.store.dispatch(
        removeListUI(changeInfo.contextualIdentity.cookieStoreId),
      );
    }

    StoreUser.store.dispatch({
      payload: {
        key: changeInfo.contextualIdentity.cookieStoreId,
        value: undefined,
      },
      type: ReduxConstants.ADD_CACHE,
    });
  }

  /**
   * This should update the cache if a container was updated in Firefox.
   * @param changeInfo The ContextualIdentity Object that was updated.
   */
  public static onContainerUpdated(
    changeInfo: contextualIdentitiesChangeInfo,
  ): void {
    if (
      !getSetting(StoreUser.store.getState(), SettingID.CONTEXTUAL_IDENTITIES)
    )
      return;
    const cache = StoreUser.store.getState().cache;
    if (
      cache[changeInfo.contextualIdentity.cookieStoreId] &&
      cache[changeInfo.contextualIdentity.cookieStoreId] !==
        changeInfo.contextualIdentity.name
    ) {
      StoreUser.store.dispatch({
        payload: {
          key: changeInfo.contextualIdentity.cookieStoreId,
          value: changeInfo.contextualIdentity.name,
        },
        type: ReduxConstants.ADD_CACHE,
      });
    }
  }

  // Map the cookieStoreId to their actual names and store in cache
  public static async cacheCookieStoreIdNames(): Promise<void> {
    const contextualIdentitiesObjects =
      await browser.contextualIdentities.query({});
    StoreUser.store.dispatch({
      payload: {
        key: 'default',
        value: 'Default',
      },
      type: ReduxConstants.ADD_CACHE,
    });
    StoreUser.store.dispatch({
      payload: {
        key: 'firefox-default',
        value: 'Default',
      },
      type: ReduxConstants.ADD_CACHE,
    });
    StoreUser.store.dispatch({
      payload: {
        key: 'firefox-private',
        value: 'Private',
      },
      type: ReduxConstants.ADD_CACHE,
    });
    contextualIdentitiesObjects.forEach((object) =>
      StoreUser.store.dispatch({
        payload: {
          key: object.cookieStoreId,
          value: object.name,
        },
        type: ReduxConstants.ADD_CACHE,
      }),
    );
  }
}
