/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import { cadLog, extractMainDomain } from './Libs';

export const POPUP_PORT_PREFIX = 'popupCAD_';

// Open popup ports. They die with the background, and the popup reconnects.
const ports: browser.runtime.Port[] = [];

/**
 * A popup connects with a port named popupCAD_<hostname>,<storeId> so the
 * background can tell it when cookies of that site change.
 */
export const onPopupConnect = (port: browser.runtime.Port): void => {
  if (!port.name.startsWith(POPUP_PORT_PREFIX)) return;
  port.onMessage.addListener((m) => {
    cadLog(
      {
        msg: 'Received unexpected message from CAD Popup',
        type: 'warn',
        x: JSON.stringify(m),
      },
      true,
    );
  });
  port.onDisconnect.addListener(() => {
    const i = ports.indexOf(port);
    if (i !== -1) ports.splice(i, 1);
  });
  ports.push(port);
  port.postMessage({ cookieUpdated: true });
};

export const notifyPopups = (changeInfo: {
  cookie: browser.cookies.Cookie;
}): void => {
  if (ports.length === 0) return;
  const cookieDomain = changeInfo.cookie.domain;
  const mainDomain = extractMainDomain(cookieDomain);
  ports.forEach((p) => {
    const hostname = p.name.slice(POPUP_PORT_PREFIX.length).split(',')[0];
    if (hostname.endsWith(cookieDomain) || hostname.endsWith(mainDomain)) {
      p.postMessage({ cookieUpdated: true });
    }
  });
};
