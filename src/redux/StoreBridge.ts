/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

/**
 * Shares the background's Redux store with the popup and settings pages over
 * a runtime port (a replacement for the vendored redux-webext).
 *
 * - The background pushes the full state whenever the state object changes.
 * - The UI sends actions over the same port; the background maps an action
 *   type to the action creator registered in Store.ts and dispatches that.
 * - The background can be suspended in Manifest V3, which closes the port. The
 *   UI reconnects (waking the background) and queues actions until then.
 */
import type { Store } from 'redux';
import type { ReduxAction } from '../typings/ReduxConstants';

export const CONNECTION_NAME = 'cad-store';

export type BridgeAction = { type: string; payload?: unknown };
type ToBackground = { type: 'dispatch'; action: BridgeAction };
type ToUI = { type: 'state'; data: State };
type ActionCreators = { [type: string]: (payload: any) => unknown };
type AppStore = Store<State, ReduxAction>;

/** Dispatches the action creator registered for an action sent by the UI. */
export const dispatchFromUI = (
  store: AppStore,
  actions: ActionCreators,
  action: BridgeAction,
): void => {
  const { type, ...rest } = action;
  const creator = actions[type];
  if (!creator) {
    // eslint-disable-next-line no-console
    console.error(`Background actions do not contain an action for "${type}"`);
    return;
  }
  // Actions without any data are called without a payload; a missing payload
  // on an action that has other data becomes an empty object (redux-webext behavior).
  const payload =
    Object.keys(rest).length > 0
      ? rest.payload === undefined
        ? {}
        : rest.payload
      : undefined;
  store.dispatch(creator(payload) as ReduxAction);
};

/**
 * Background side. Returns the onConnect handler. Register it synchronously at
 * start-up; it waits for the store, so no message or connection is missed.
 */
export const createBridgeServer =
  (ready: Promise<AppStore>, actions: ActionCreators) =>
  (port: browser.runtime.Port): void => {
    if (port.name !== CONNECTION_NAME) return;
    let closed = false;
    let unsubscribe: (() => void) | undefined;
    let last: State | undefined;

    const push = (store: AppStore) => {
      const state = store.getState();
      if (state === last) return;
      last = state;
      port.postMessage({ type: 'state', data: state } satisfies ToUI);
    };

    port.onMessage.addListener((raw) => {
      const msg = raw as ToBackground;
      if (msg?.type !== 'dispatch') return;
      void ready.then((store) => dispatchFromUI(store, actions, msg.action));
    });
    port.onDisconnect.addListener(() => {
      closed = true;
      unsubscribe?.();
      unsubscribe = undefined;
    });
    void ready.then((store) => {
      if (closed) return;
      push(store);
      unsubscribe = store.subscribe(() => push(store));
    });
  };

export interface UIStore {
  dispatch: (action: BridgeAction) => BridgeAction;
  getState: () => State;
  subscribe: (listener: () => void) => () => void;
}

const MAX_BACKOFF_MS = 4000;

/**
 * UI side. Resolves with a Redux-like store once the first state arrived.
 */
export const createUIStore = (): Promise<UIStore> =>
  new Promise((resolve) => {
    let state: State | undefined;
    let port: browser.runtime.Port | undefined;
    let attempts = 0;
    let resolved = false;
    const listeners = new Set<() => void>();
    const queue: ToBackground[] = [];

    const send = (message: ToBackground) => {
      if (port) {
        try {
          port.postMessage(message);
          return;
        } catch {
          // The port closed under us; fall through and queue for reconnect.
        }
      }
      queue.push(message);
    };

    const store: UIStore = {
      dispatch: (action) => {
        send({ type: 'dispatch', action });
        return action;
      },
      getState: () => state as State,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };

    const connect = () => {
      const current = browser.runtime.connect({ name: CONNECTION_NAME });
      port = current;
      current.onMessage.addListener((raw) => {
        const msg = raw as ToUI;
        if (msg?.type !== 'state') return;
        state = msg.data;
        attempts = 0;
        if (!resolved) {
          resolved = true;
          resolve(store);
        }
        listeners.forEach((listener) => listener());
      });
      current.onDisconnect.addListener(() => {
        if (port === current) port = undefined;
        const delay = Math.min(250 * 2 ** attempts, MAX_BACKOFF_MS);
        attempts += 1;
        setTimeout(connect, delay);
      });
      queue.splice(0).forEach(send);
    };

    connect();
  });
