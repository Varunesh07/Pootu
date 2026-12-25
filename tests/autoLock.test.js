import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createAutoLockController } from '../src/app/autoLock.js';

describe('inactivity auto-lock controller', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('locks automatically after configured timeout and resets on throttled activity', () => {
    const onLock = vi.fn();
    const ctrl = createAutoLockController({
      timeoutMinutes: 5,
      onLock,
      throttleMs: 1000,
    });

    ctrl.start();
    expect(ctrl.isActive()).toBe(true);

    // Advance 4 minutes -> still unlocked
    vi.advanceTimersByTime(4 * 60 * 1000);
    expect(onLock).not.toHaveBeenCalled();

    // User activity resets 5-minute countdown
    expect(ctrl.recordActivity(Date.now())).toBe(true);
    // Throttled duplicate activity within 1s ignored
    expect(ctrl.recordActivity(Date.now() + 200)).toBe(false);

    // 4 more minutes -> still unlocked
    vi.advanceTimersByTime(4 * 60 * 1000);
    expect(onLock).not.toHaveBeenCalled();

    // Final minute -> auto-locks
    vi.advanceTimersByTime(60 * 1000);
    expect(onLock).toHaveBeenCalledTimes(1);
    expect(ctrl.isActive()).toBe(false);
  });

  it('suppresses auto-lock while a native dialog is open and locks once closed', () => {
    const onLock = vi.fn();
    let dialogOpen = true;
    const ctrl = createAutoLockController({
      timeoutMinutes: 1,
      onLock,
      isSuppressed: () => dialogOpen,
      recheckMs: 2000,
    });

    ctrl.start();
    vi.advanceTimersByTime(60 * 1000);
    expect(onLock).not.toHaveBeenCalled();

    // Still suppressed after several rechecks
    vi.advanceTimersByTime(10 * 1000);
    expect(onLock).not.toHaveBeenCalled();

    // Dialog closes -> next recheck triggers lock
    dialogOpen = false;
    vi.advanceTimersByTime(2500);
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('does not lock when timeout is set to 0 (Never) and responds to runtime timeout changes', () => {
    const onLock = vi.fn();
    const ctrl = createAutoLockController({ timeoutMinutes: 0, onLock });
    ctrl.start();

    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(onLock).not.toHaveBeenCalled();

    ctrl.setTimeoutMinutes(1);
    vi.advanceTimersByTime(60 * 1000);
    expect(onLock).toHaveBeenCalledTimes(1);
  });
});
