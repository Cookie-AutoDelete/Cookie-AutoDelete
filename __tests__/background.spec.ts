/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import { when } from 'jest-when';
import { SettingID } from '../src/typings/Enums';

/**
 * The MV3 background can be suspended and woken at any time. These tests load
 * the real entry point (as a new script execution, like a wake-up) and check
 * what runs on a new browser session versus on a plain wake.
 */

const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

const loadBackground = async (opts: {
  sessionStarted: boolean;
  state?: unknown;
  pendingCleanupAt?: number;
}) => {
  global.browser.storage.local.get.mockResolvedValue(
    opts.state ? { state: JSON.stringify(opts.state) } : {},
  );
  global.browser.storage.session.get.mockImplementation(async (key: string) => {
    if (key === 'cadSessionStarted') {
      return opts.sessionStarted ? { cadSessionStarted: true } : {};
    }
    if (key === 'pendingCleanupAt' && opts.pendingCleanupAt !== undefined) {
      return { pendingCleanupAt: opts.pendingCleanupAt };
    }
    return {};
  });
  global.browser.storage.session.set.mockResolvedValue(undefined);
  global.browser.storage.session.remove.mockResolvedValue(undefined);
  global.browser.runtime.getURL.mockReturnValue('chrome-extension://abc/');
  global.browser.runtime.getManifest.mockReturnValue({
    name: 'CAD',
    version: '4.0.0',
  });
  global.browser.runtime.getPlatformInfo.mockResolvedValue({
    arch: 'x86-64',
    os: 'win',
  });
  when(global.browser.tabs.query)
    .calledWith(expect.anything())
    .mockResolvedValue([] as never);
  global.browser.contextMenus.removeAll.mockResolvedValue(undefined);
  global.browser.alarms.clear.mockResolvedValue(true);
  jest.isolateModules(() => {
    require('../src/background');
  });
  await flush();
};

const titles = () =>
  global.browser.action.setTitle.mock.calls.map(
    ([details]: [{ title: string }]) => details.title,
  );

describe('background (MV3 lifecycle)', () => {
  it('should register every listener synchronously, before the store is ready', () => {
    // Nothing resolves yet: storage.local.get never answers.
    global.browser.storage.local.get.mockReturnValue(
      new Promise(() => undefined),
    );
    global.browser.storage.session.get.mockReturnValue(
      new Promise(() => undefined),
    );
    jest.isolateModules(() => {
      require('../src/background');
    });
    expect(global.browser.runtime.onConnect.addListener).toHaveBeenCalled();
    expect(global.browser.runtime.onStartup.addListener).toHaveBeenCalled();
    expect(global.browser.runtime.onInstalled.addListener).toHaveBeenCalled();
    expect(global.browser.tabs.onUpdated.addListener).toHaveBeenCalled();
    expect(global.browser.tabs.onRemoved.addListener).toHaveBeenCalled();
    expect(global.browser.cookies.onChanged.addListener).toHaveBeenCalled();
    expect(global.browser.alarms.onAlarm.addListener).toHaveBeenCalled();
    expect(
      global.browser.contextMenus.onClicked.addListener,
    ).toHaveBeenCalled();
    expect(
      global.browser.contextualIdentities.onCreated.addListener,
    ).toHaveBeenCalled();
  });

  it('should hold listener work until the store was restored', async () => {
    let release: (v: unknown) => void = () => undefined;
    global.browser.storage.local.get.mockReturnValue(
      new Promise((r) => {
        release = r;
      }),
    );
    global.browser.storage.session.get.mockResolvedValue({});
    global.browser.runtime.getURL.mockReturnValue('chrome-extension://abc/');
    global.browser.runtime.getManifest.mockReturnValue({
      name: 'CAD',
      version: '4',
    });
    global.browser.runtime.getPlatformInfo.mockResolvedValue({ os: 'win' });
    when(global.browser.tabs.query)
      .calledWith(expect.anything())
      .mockResolvedValue([] as never);
    jest.isolateModules(() => {
      require('../src/background');
    });
    const onRemoved =
      global.browser.tabs.onRemoved.addListener.mock.calls[0][0];
    onRemoved(1, { isWindowClosing: false, windowId: 1 });
    await flush();
    // Store restore has not finished, so the listener did nothing yet.
    expect(global.browser.tabs.query).not.toHaveBeenCalled();
    release({});
    await flush();
  });

  describe('new browser session (no cadSessionStarted flag)', () => {
    it('should run the start-up work once and remember the session', async () => {
      await loadBackground({ sessionStarted: false });
      expect(titles().some((t: string) => t.includes('STARTING UP'))).toBe(
        true,
      );
      expect(titles().some((t: string) => t.includes('READY'))).toBe(true);
      expect(global.browser.contextMenus.removeAll).toHaveBeenCalledTimes(1);
      expect(global.browser.runtime.getPlatformInfo).toHaveBeenCalledTimes(1);
      expect(global.browser.storage.session.set).toHaveBeenCalledWith({
        cadSessionStarted: true,
      });
    });
  });

  describe('wake-up (session already started)', () => {
    it('should not repeat start-up work: no counter reset, no menu rebuild', async () => {
      await loadBackground({ sessionStarted: true });
      expect(titles()).toEqual([]);
      expect(global.browser.contextMenus.removeAll).not.toHaveBeenCalled();
      expect(global.browser.runtime.getPlatformInfo).not.toHaveBeenCalled();
      expect(global.browser.storage.session.set).not.toHaveBeenCalledWith({
        cadSessionStarted: true,
      });
    });

    it('should run a cleanup that came due while the background was suspended', async () => {
      const { initialState } = require('../src/redux/State');
      const state = JSON.parse(JSON.stringify(initialState));
      state.settings[SettingID.ACTIVE_MODE].value = true;
      await loadBackground({
        pendingCleanupAt: Date.now() - 1000,
        sessionStarted: true,
        state,
      });
      expect(global.browser.storage.session.remove).toHaveBeenCalledWith(
        'pendingCleanupAt',
      );
      expect(global.browser.alarms.clear).toHaveBeenCalledWith(
        'activeModeAlarm',
      );
    });
  });
});
