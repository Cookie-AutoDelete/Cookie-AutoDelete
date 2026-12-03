/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import { cookieCleanup } from '../redux/Actions';
import { SettingID } from '../typings/Enums';
import { getSetting } from './Libs';
import { getSession, removeSession, setSession } from './SessionState';
import StoreUser from './StoreUser';

export const CLEANUP_ALARM = 'activeModeAlarm';
// Libs.sleep never waited less than this, and neither do we.
const MIN_DELAY_MS = 250;
// setTimeout stores its delay as a signed 32-bit integer.
const MAX_DELAY_MS = 2147483500;

/**
 * Runs the delayed automatic cleanup. The first request starts the delay and
 * further requests during the delay are ignored (they do not extend it).
 *
 * The due time lives in storage.session and an alarm is the fallback, so the
 * cleanup still happens if the background is suspended during the delay. A
 * plain timer handles the common case (short delays) with exact timing.
 */
export default class CleanupScheduler extends StoreUser {
  /** True if a cleanup has been requested and has not run yet. */
  public static async isPending(): Promise<boolean> {
    return (await getSession('pendingCleanupAt')) !== undefined;
  }

  public static async schedule(): Promise<void> {
    if (CleanupScheduler.scheduling) return;
    CleanupScheduler.scheduling = true;
    try {
      if (await CleanupScheduler.isPending()) return;
      const seconds = parseInt(
        getSetting(StoreUser.store.getState(), SettingID.CLEAN_DELAY) as string,
        10,
      );
      const delayMs = Math.max(
        (seconds > 0 ? seconds : 0.5) * 1000,
        MIN_DELAY_MS,
      );
      const when = Date.now() + delayMs;
      await setSession({ pendingCleanupAt: when });
      await browser.alarms.create(CLEANUP_ALARM, { when });
      CleanupScheduler.arm(delayMs);
    } finally {
      CleanupScheduler.scheduling = false;
    }
  }

  /** Runs the pending cleanup now (timer, alarm and start-up all end up here). */
  public static async run(): Promise<void> {
    if (CleanupScheduler.running) return;
    CleanupScheduler.running = true;
    try {
      CleanupScheduler.disarm();
      // Whichever of timer/alarm fires second finds nothing pending.
      if (!(await CleanupScheduler.isPending())) return;
      await removeSession('pendingCleanupAt');
      await browser.alarms.clear(CLEANUP_ALARM);
      if (getSetting(StoreUser.store.getState(), SettingID.ACTIVE_MODE)) {
        StoreUser.store.dispatch<any>(
          cookieCleanup({
            greyCleanup: false,
            ignoreOpenTabs: false,
          }),
        );
      }
    } finally {
      CleanupScheduler.running = false;
    }
  }

  /** Drops a pending cleanup, e.g. when automatic cleaning is turned off. */
  public static async cancel(): Promise<void> {
    CleanupScheduler.disarm();
    await removeSession('pendingCleanupAt');
    await browser.alarms.clear(CLEANUP_ALARM);
  }

  public static async onAlarm(alarm: browser.alarms.Alarm): Promise<void> {
    if (alarm.name === CLEANUP_ALARM) await CleanupScheduler.run();
  }

  /** After a wake-up: run an overdue cleanup, or re-arm the timer for the rest. */
  public static async resume(): Promise<void> {
    const when = await getSession('pendingCleanupAt');
    if (when === undefined) return;
    const remaining = when - Date.now();
    if (remaining <= 0) {
      await CleanupScheduler.run();
    } else {
      CleanupScheduler.arm(remaining);
    }
  }

  private static arm(delayMs: number): void {
    CleanupScheduler.disarm();
    CleanupScheduler.timer = setTimeout(
      () => void CleanupScheduler.run(),
      Math.min(delayMs, MAX_DELAY_MS),
    );
  }

  private static disarm(): void {
    if (CleanupScheduler.timer !== undefined) {
      clearTimeout(CleanupScheduler.timer);
      CleanupScheduler.timer = undefined;
    }
  }

  private static running = false;
  private static scheduling = false;
  private static timer: ReturnType<typeof setTimeout> | undefined;
}
