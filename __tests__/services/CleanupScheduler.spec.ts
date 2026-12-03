/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import { Store } from 'redux';
import * as Actions from '../../src/redux/Actions';
import { initialState } from '../../src/redux/State';
import createStore from '../../src/redux/Store';
import CleanupScheduler, {
  CLEANUP_ALARM,
} from '../../src/services/CleanupScheduler';
import StoreUser from '../../src/services/StoreUser';
import { SettingID } from '../../src/typings/Enums';
import { ReduxAction } from '../../src/typings/ReduxConstants';

const store: Store<State, ReduxAction> = createStore(initialState);
StoreUser.init(store);

class TestStore extends StoreUser {
  public static changeSetting(
    name: SettingID,
    value: string | boolean | number,
  ) {
    StoreUser.store.dispatch(Actions.updateSetting({ name, value }));
  }
  public static resetSetting() {
    StoreUser.store.dispatch(Actions.resetSettings());
  }
}

// storage.session behaves like a real storage area for these tests.
const fakeSession = () => {
  const data: { [key: string]: unknown } = {};
  global.browser.storage.session.get.mockImplementation(async (key: string) =>
    key in data ? { [key]: data[key] } : {},
  );
  global.browser.storage.session.set.mockImplementation(
    async (items: { [key: string]: unknown }) => {
      Object.assign(data, items);
    },
  );
  global.browser.storage.session.remove.mockImplementation(
    async (key: string) => {
      delete data[key];
    },
  );
  return data;
};

describe('CleanupScheduler', () => {
  let session: { [key: string]: unknown };
  let cleanup: jest.SpyInstance;

  beforeEach(async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    session = fakeSession();
    global.browser.alarms.create.mockResolvedValue(undefined);
    global.browser.alarms.clear.mockResolvedValue(true);
    cleanup = jest
      .spyOn(Actions, 'cookieCleanup')
      .mockReturnValue({ type: 'NOOP' } as never);
    TestStore.changeSetting(SettingID.ACTIVE_MODE, true);
    TestStore.changeSetting(SettingID.CLEAN_DELAY, 15);
  });

  afterEach(async () => {
    await CleanupScheduler.cancel();
    TestStore.resetSetting();
    cleanup.mockRestore();
    jest.useRealTimers();
  });

  it('should store the due time, create a fallback alarm and clean when the timer fires', async () => {
    await CleanupScheduler.schedule();
    expect(await CleanupScheduler.isPending()).toBe(true);
    expect(session.pendingCleanupAt).toBe(1_000_000 + 15_000);
    expect(global.browser.alarms.create).toHaveBeenCalledWith(CLEANUP_ALARM, {
      when: 1_015_000,
    });
    await jest.advanceTimersByTimeAsync(14_999);
    expect(cleanup).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(await CleanupScheduler.isPending()).toBe(false);
    expect(global.browser.alarms.clear).toHaveBeenCalledWith(CLEANUP_ALARM);
  });

  it('should ignore further requests while one is pending (first trigger wins)', async () => {
    await CleanupScheduler.schedule();
    await jest.advanceTimersByTimeAsync(10_000);
    await CleanupScheduler.schedule();
    expect(global.browser.alarms.create).toHaveBeenCalledTimes(1);
    expect(session.pendingCleanupAt).toBe(1_015_000);
  });

  it('should clean once when the alarm fires first, and not again for the timer', async () => {
    await CleanupScheduler.schedule();
    await CleanupScheduler.onAlarm({
      name: CLEANUP_ALARM,
      scheduledTime: 1_015_000,
    });
    expect(cleanup).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(20_000);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('should ignore alarms that are not its own', async () => {
    await CleanupScheduler.schedule();
    await CleanupScheduler.onAlarm({ name: 'other', scheduledTime: 0 });
    expect(cleanup).not.toHaveBeenCalled();
  });

  it('should not clean if active mode was turned off meanwhile, but still clear the pending state', async () => {
    await CleanupScheduler.schedule();
    TestStore.changeSetting(SettingID.ACTIVE_MODE, false);
    await jest.advanceTimersByTimeAsync(15_000);
    expect(cleanup).not.toHaveBeenCalled();
    expect(await CleanupScheduler.isPending()).toBe(false);
  });

  it('should drop a pending cleanup on cancel', async () => {
    await CleanupScheduler.schedule();
    await CleanupScheduler.cancel();
    await jest.advanceTimersByTimeAsync(20_000);
    expect(cleanup).not.toHaveBeenCalled();
    expect(await CleanupScheduler.isPending()).toBe(false);
    expect(global.browser.alarms.clear).toHaveBeenCalledWith(CLEANUP_ALARM);
  });

  describe('resume (after the background was suspended)', () => {
    it('should do nothing if nothing is pending', async () => {
      await CleanupScheduler.resume();
      expect(cleanup).not.toHaveBeenCalled();
    });

    it('should run an overdue cleanup', async () => {
      session.pendingCleanupAt = 999_000;
      await CleanupScheduler.resume();
      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(await CleanupScheduler.isPending()).toBe(false);
    });

    it('should re-arm the timer for the remaining time', async () => {
      session.pendingCleanupAt = 1_005_000;
      await CleanupScheduler.resume();
      expect(cleanup).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(5_000);
      expect(cleanup).toHaveBeenCalledTimes(1);
    });
  });

  it('should use half a second when the delay setting is not a positive number', async () => {
    TestStore.changeSetting(SettingID.CLEAN_DELAY, 0);
    await CleanupScheduler.schedule();
    expect(session.pendingCleanupAt).toBe(1_000_500);
  });
});
