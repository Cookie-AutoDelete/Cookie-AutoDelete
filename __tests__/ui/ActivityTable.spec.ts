/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import { returnReasonMessages } from '../../src/ui/common_components/ActivityTable';
import { OpenTabStatus, ReasonClean } from '../../src/typings/Enums';

const cleanReason = (reason: ReasonClean): CleanReasonObject =>
  ({
    cached: false,
    cleanCookie: true,
    cookie: { hostname: 'sub.example.com', mainDomain: 'example.com' },
    openTabStatus: OpenTabStatus.TabsWasNotIgnored,
    reason,
  }) as unknown as CleanReasonObject;

describe('returnReasonMessages', () => {
  beforeEach(() => {
    global.browser.i18n.getMessage.mockImplementation(
      (key: string, args?: string[]) => `${key}:${(args ?? []).join('|')}`,
    );
  });
  afterEach(() => {
    global.browser.i18n.getMessage.mockReset();
  });

  it.each([
    ReasonClean.CADSiteDataCookie,
    ReasonClean.CADSiteDataCookieRestart,
    ReasonClean.ExpiredCookie,
    ReasonClean.ExpiredCookieRestart,
    ReasonClean.NoMatchedExpression,
    ReasonClean.StartupNoMatchedExpression,
  ])('should describe %s with the hostname', (reason) => {
    expect(returnReasonMessages(cleanReason(reason))).toBe(
      `${reason}:sub.example.com`,
    );
  });
});
