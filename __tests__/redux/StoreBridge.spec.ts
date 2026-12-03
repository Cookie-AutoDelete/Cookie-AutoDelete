/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import { Store } from 'redux';
import { initialState } from '../../src/redux/State';
import { resetSettings, updateSetting } from '../../src/redux/Actions';
import createStore, { actions as realActions } from '../../src/redux/Store';
import {
  CONNECTION_NAME,
  createBridgeServer,
  createUIStore,
  dispatchFromUI,
} from '../../src/redux/StoreBridge';
import { SettingID } from '../../src/typings/Enums';
import { ReduxAction } from '../../src/typings/ReduxConstants';

type Listener = (message: unknown) => void;

/** Two linked fake ports: what one side posts, the other side receives. */
const createPortPair = (name = CONNECTION_NAME) => {
  const make = () => ({
    disconnectListeners: [] as (() => void)[],
    messageListeners: [] as Listener[],
  });
  const a = make();
  const b = make();
  const port = (self: typeof a, other: typeof a) => ({
    name,
    disconnect: jest.fn(() => {
      self.disconnectListeners.forEach((l) => l());
      other.disconnectListeners.forEach((l) => l());
    }),
    onDisconnect: {
      addListener: (l: () => void) => self.disconnectListeners.push(l),
    },
    onMessage: { addListener: (l: Listener) => self.messageListeners.push(l) },
    postMessage: jest.fn((m: unknown) =>
      other.messageListeners.forEach((l) => l(m)),
    ),
  });
  return { background: port(a, b), ui: port(b, a) };
};

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('StoreBridge', () => {
  let store: Store<State, ReduxAction>;
  const creator = jest.fn((payload: unknown) => ({
    payload,
    type: 'TEST_ACTION',
  }));
  const actions = { TEST_ACTION: creator };

  beforeEach(() => {
    store = createStore(initialState);
    jest.useRealTimers();
  });

  describe('dispatchFromUI', () => {
    it('should dispatch the result of the registered action creator', () => {
      const dispatch = jest.spyOn(store, 'dispatch');
      dispatchFromUI(store, actions, {
        payload: { a: 1 },
        type: 'TEST_ACTION',
      });
      expect(creator).toHaveBeenCalledWith({ a: 1 });
      expect(dispatch).toHaveBeenCalledWith({
        payload: { a: 1 },
        type: 'TEST_ACTION',
      });
    });

    it('should call the creator without a payload for actions without data', () => {
      dispatchFromUI(store, actions, { type: 'TEST_ACTION' });
      expect(creator).toHaveBeenCalledWith(undefined);
    });

    it('should log an error and dispatch nothing for an unknown action', () => {
      const dispatch = jest.spyOn(store, 'dispatch');
      dispatchFromUI(store, actions, { type: 'NOPE' });
      expect(dispatch).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining('NOPE'),
      );
    });
  });

  describe('createBridgeServer', () => {
    it('should ignore ports that are not for the store', () => {
      const { background } = createPortPair('popupCAD_x');
      createBridgeServer(Promise.resolve(store), actions)(background as never);
      expect(background.postMessage).not.toHaveBeenCalled();
    });

    it('should send the state when connected and again only when it changes', async () => {
      const { background, ui } = createPortPair();
      const received: State[] = [];
      ui.onMessage.addListener((m) =>
        received.push((m as { data: State }).data),
      );
      createBridgeServer(Promise.resolve(store), actions)(background as never);
      await flush();
      expect(received).toHaveLength(1);

      // A dispatch that leaves the state untouched is not sent again.
      store.dispatch({ type: 'UNKNOWN_NOOP' } as never);
      expect(received).toHaveLength(1);

      store.dispatch({
        payload: { key: 'k', value: 'v' },
        type: 'ADD_CACHE',
      } as never);
      expect(received).toHaveLength(2);
      expect(received[1].cache.k).toBe('v');
    });

    it('should stop sending state after the port disconnected', async () => {
      const { background } = createPortPair();
      createBridgeServer(Promise.resolve(store), actions)(background as never);
      await flush();
      background.postMessage.mockClear();
      background.disconnect();
      store.dispatch({
        payload: { key: 'k', value: 'v' },
        type: 'ADD_CACHE',
      } as never);
      expect(background.postMessage).not.toHaveBeenCalled();
    });

    it('should wait for the store before handling dispatches', async () => {
      const { background, ui } = createPortPair();
      let resolveStore: (s: Store<State, ReduxAction>) => void = () =>
        undefined;
      const ready = new Promise<Store<State, ReduxAction>>((r) => {
        resolveStore = r;
      });
      createBridgeServer(ready, actions)(background as never);
      ui.postMessage({ action: { type: 'TEST_ACTION' }, type: 'dispatch' });
      expect(creator).not.toHaveBeenCalled();
      resolveStore(store);
      await flush();
      expect(creator).toHaveBeenCalledTimes(1);
    });
  });

  describe('createUIStore', () => {
    it('should resolve with the first state and forward dispatches to the background', async () => {
      const { background, ui } = createPortPair();
      global.browser.runtime.connect.mockReturnValue(ui);
      createBridgeServer(Promise.resolve(store), actions)(background as never);
      const uiStore = await createUIStore();
      expect(uiStore.getState()).toEqual(store.getState());

      const listener = jest.fn();
      uiStore.subscribe(listener);
      uiStore.dispatch({ payload: { x: 1 }, type: 'TEST_ACTION' });
      await flush();
      expect(creator).toHaveBeenCalledWith({ x: 1 });
    });

    it('should notify subscribers when new state arrives', async () => {
      const { background, ui } = createPortPair();
      global.browser.runtime.connect.mockReturnValue(ui);
      createBridgeServer(Promise.resolve(store), actions)(background as never);
      const uiStore = await createUIStore();
      const listener = jest.fn();
      const unsubscribe = uiStore.subscribe(listener);
      store.dispatch({
        payload: { key: 'k', value: 'v' },
        type: 'ADD_CACHE',
      } as never);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(uiStore.getState().cache.k).toBe('v');
      unsubscribe();
      store.dispatch({
        payload: { key: 'k', value: 'w' },
        type: 'ADD_CACHE',
      } as never);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('should reconnect after the background went away and send queued dispatches', async () => {
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] as never });
      const first = createPortPair();
      const second = createPortPair();
      global.browser.runtime.connect
        .mockReturnValueOnce(first.ui)
        .mockReturnValueOnce(second.ui);
      createBridgeServer(
        Promise.resolve(store),
        actions,
      )(first.background as never);
      const uiStore = await createUIStore();

      // The background is suspended: the port closes.
      first.background.disconnect();
      uiStore.dispatch({ payload: { queued: true }, type: 'TEST_ACTION' });
      expect(creator).not.toHaveBeenCalled();

      // The UI reconnects after a short backoff and flushes its queue.
      createBridgeServer(
        Promise.resolve(store),
        actions,
      )(second.background as never);
      await jest.advanceTimersByTimeAsync(300);
      await flush();
      expect(global.browser.runtime.connect).toHaveBeenCalledTimes(2);
      expect(creator).toHaveBeenCalledWith({ queued: true });
    });
  });

  describe('with the real action map (UI -> background round trip)', () => {
    const setup = async () => {
      const { background, ui } = createPortPair();
      global.browser.runtime.connect.mockReturnValue(ui);
      createBridgeServer(
        Promise.resolve(store),
        realActions,
      )(background as never);
      return createUIStore();
    };

    it('should apply a settings change sent from the UI and send the new state back', async () => {
      const uiStore = await setup();
      const value = uiStore.getState().settings[SettingID.CLEAN_DELAY].value;
      uiStore.dispatch(
        updateSetting({ name: SettingID.CLEAN_DELAY, value: 99 }),
      );
      await flush();
      expect(store.getState().settings[SettingID.CLEAN_DELAY].value).toBe(99);
      expect(uiStore.getState().settings[SettingID.CLEAN_DELAY].value).toBe(99);
      expect(value).not.toBe(99);
    });

    it('should run actions that carry no payload', async () => {
      const uiStore = await setup();
      uiStore.dispatch(
        updateSetting({ name: SettingID.CLEAN_DELAY, value: 77 }),
      );
      await flush();
      expect(store.getState().settings[SettingID.CLEAN_DELAY].value).toBe(77);
      uiStore.dispatch(resetSettings());
      await flush();
      expect(store.getState().settings[SettingID.CLEAN_DELAY].value).toBe(
        initialState.settings[SettingID.CLEAN_DELAY].value,
      );
    });
  });
});
