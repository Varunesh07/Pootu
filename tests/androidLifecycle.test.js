import { describe, it, expect, vi } from 'vitest';
import {
  createBackgroundLockHandler,
  resolveAndroidBackAction,
} from '../src/app/androidLifecycle.js';

describe('Android lifecycle & back-button navigation', () => {
  it('locks immediately on appStateChange(false) when unlocked and not suppressed', () => {
    const onLock = vi.fn();
    let unlocked = true;
    let suppressed = false;

    const handler = createBackgroundLockHandler({
      isUnlocked: () => unlocked,
      isSuppressed: () => suppressed,
      onLock,
    });

    // Active event must not lock
    expect(handler({ isActive: true })).toEqual({ locked: false, reason: 'still_active' });
    expect(onLock).not.toHaveBeenCalled();

    // Suppressed during SAF picker / Share sheet / BiometricPrompt must not lock
    suppressed = true;
    expect(handler({ isActive: false })).toEqual({ locked: false, reason: 'suppressed' });
    expect(onLock).not.toHaveBeenCalled();

    // Real background event locks immediately
    suppressed = false;
    expect(handler({ isActive: false })).toEqual({ locked: true, reason: 'background' });
    expect(onLock).toHaveBeenCalledWith('background');

    // Already locked ignores duplicate background events
    unlocked = false;
    expect(handler({ isActive: false })).toEqual({ locked: false, reason: 'already_locked' });
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('resolves Android hardware back button actions in exact priority order', () => {
    expect(
      resolveAndroidBackAction({
        hasOpenModal: true,
        drawerOpen: true,
        isEditing: true,
        activeView: 'settings',
        isMobileDetailActive: true,
      })
    ).toBe('close_modal');

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        drawerOpen: true,
        isEditing: true,
        activeView: 'settings',
        isMobileDetailActive: true,
      })
    ).toBe('close_drawer');

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        drawerOpen: false,
        isEditing: true,
        activeView: 'vault',
        isMobileDetailActive: true,
      })
    ).toBe('cancel_editor');

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        drawerOpen: false,
        isEditing: false,
        activeView: 'settings',
        isMobileDetailActive: true,
      })
    ).toBe('leave_settings');

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        drawerOpen: false,
        isEditing: false,
        activeView: 'vault',
        isMobileDetailActive: true,
      })
    ).toBe('back_to_list');

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        drawerOpen: false,
        isEditing: false,
        activeView: 'vault',
        isMobileDetailActive: false,
      })
    ).toBe('minimize_app');
  });
});
