/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import {
  notifyPopups,
  onPopupConnect,
  POPUP_PORT_PREFIX,
} from '../../src/services/PopupPortService';

const fakePort = (name: string) => {
  const disconnectListeners: (() => void)[] = [];
  return {
    disconnectListeners,
    name,
    onDisconnect: {
      addListener: (l: () => void) => disconnectListeners.push(l),
    },
    onMessage: { addListener: jest.fn() },
    postMessage: jest.fn(),
  };
};

const change = (domain: string) =>
  ({ cookie: { domain } }) as { cookie: browser.cookies.Cookie };

describe('PopupPortService', () => {
  it('should ignore ports that are not from the popup', () => {
    const port = fakePort('something-else');
    onPopupConnect(port as never);
    expect(port.postMessage).not.toHaveBeenCalled();
    notifyPopups(change('example.com'));
    expect(port.postMessage).not.toHaveBeenCalled();
  });

  it('should tell a new popup to refresh right away', () => {
    const port = fakePort(`${POPUP_PORT_PREFIX}example.com,default`);
    onPopupConnect(port as never);
    expect(port.postMessage).toHaveBeenCalledWith({ cookieUpdated: true });
    port.disconnectListeners.forEach((l) => l());
  });

  it('should notify popups of the same site only', () => {
    const same = fakePort(`${POPUP_PORT_PREFIX}www.example.com,default`);
    const other = fakePort(`${POPUP_PORT_PREFIX}another.org,default`);
    onPopupConnect(same as never);
    onPopupConnect(other as never);
    same.postMessage.mockClear();
    other.postMessage.mockClear();
    notifyPopups(change('.example.com'));
    expect(same.postMessage).toHaveBeenCalledWith({ cookieUpdated: true });
    expect(other.postMessage).not.toHaveBeenCalled();
    same.disconnectListeners.forEach((l) => l());
    other.disconnectListeners.forEach((l) => l());
  });

  it('should stop notifying a popup once it disconnected', () => {
    const port = fakePort(`${POPUP_PORT_PREFIX}example.com,default`);
    onPopupConnect(port as never);
    port.postMessage.mockClear();
    port.disconnectListeners.forEach((l) => l());
    notifyPopups(change('example.com'));
    expect(port.postMessage).not.toHaveBeenCalled();
  });
});
