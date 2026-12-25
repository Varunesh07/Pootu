/**
 * Configurable inactivity auto-lock controller.
 * - Supports 1 / 5 / 15 / 30 min (default 5 min) or 0 (Never).
 * - Resets timer on throttled user activity events while unlocked.
 * - Defers locking while native Open/Save dialogs are active (`isSuppressed()`),
 *   re-checking cleanly shortly afterwards without dropping the lock.
 */

export const ACTIVITY_EVENTS = Object.freeze(['pointerdown', 'keydown']);
export const DEFAULT_THROTTLE_MS = 1000;
export const SUPPRESSED_RECHECK_MS = 2000;

/**
 * Create a testable inactivity auto-lock controller.
 * @param {{
 *   timeoutMinutes: number,
 *   onLock: () => void,
 *   isSuppressed?: () => boolean,
 *   throttleMs?: number,
 *   recheckMs?: number,
 * }} options
 */
export function createAutoLockController({
  timeoutMinutes,
  onLock,
  isSuppressed = () => false,
  throttleMs = DEFAULT_THROTTLE_MS,
  recheckMs = SUPPRESSED_RECHECK_MS,
}) {
  let timer = null;
  let lastResetAt = 0;
  let active = false;
  let currentMinutes = Number(timeoutMinutes);

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(delayMs) {
    clearTimer();
    if (!active || !Number.isFinite(currentMinutes) || currentMinutes <= 0) {
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (!active) return;
      if (isSuppressed()) {
        // Keep waiting safely while an OS file dialog is open
        schedule(recheckMs);
        return;
      }
      active = false;
      onLock();
    }, delayMs);
  }

  function start() {
    active = true;
    lastResetAt = Date.now();
    if (currentMinutes > 0) {
      schedule(currentMinutes * 60 * 1000);
    } else {
      clearTimer();
    }
  }

  function stop() {
    active = false;
    clearTimer();
  }

  function recordActivity(now = Date.now()) {
    if (!active || currentMinutes <= 0) return false;
    if (now - lastResetAt < throttleMs) return false;
    lastResetAt = now;
    schedule(currentMinutes * 60 * 1000);
    return true;
  }

  function setTimeoutMinutes(minutes) {
    currentMinutes = Number(minutes);
    if (!active) return;
    if (currentMinutes > 0) {
      lastResetAt = Date.now();
      schedule(currentMinutes * 60 * 1000);
    } else {
      clearTimer();
    }
  }

  return {
    start,
    stop,
    recordActivity,
    setTimeoutMinutes,
    isActive: () => active,
  };
}
