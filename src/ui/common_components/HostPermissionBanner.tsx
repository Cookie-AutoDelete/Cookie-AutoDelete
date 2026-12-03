/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */
import { useEffect, useState } from 'react';

const ALL_URLS = { origins: ['<all_urls>'] };

/**
 * Firefox lets users turn off the site access that Manifest V3 extensions are
 * installed with. Without it cookies can't be read or deleted, so say so and
 * offer to ask for it again (the request needs this click as a user gesture).
 */
export default function HostPermissionBanner() {
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    browser.permissions
      .contains(ALL_URLS)
      .then((granted) => {
        if (active) setMissing(!granted);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!missing) return null;
  return (
    <div className="alert alert-warning m-2" role="alert">
      <div>{browser.i18n.getMessage('hostPermissionMissingText')}</div>
      <button
        className="btn btn-sm btn-warning mt-2"
        type="button"
        onClick={() => {
          browser.permissions
            .request(ALL_URLS)
            .then((granted) => setMissing(!granted))
            .catch(() => undefined);
        }}
      >
        {browser.i18n.getMessage('hostPermissionGrantText')}
      </button>
    </div>
  );
}
