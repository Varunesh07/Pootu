/**
 * Pure Android lifecycle and hardware/gesture back-button navigation logic.
 * Zero React or Capacitor imports — directly unit-testable in Node/Vitest.
 */

/**
 * Determine the action to take when Android hardware/gesture Back is pressed.
 * Priority order:
 *   1. Close open modal/dialog
 *   2. Close mobile navigation drawer
 *   3. Cancel active entry editor (with dirty-check prompt if needed)
 *   4. Leave Settings back to vault
 *   5. Return from mobile Detail view to List view
 *   6. Minimize app (never exit silently leaving state messy)
 *
 * @param {{
 *   hasOpenModal?: boolean,
 *   drawerOpen?: boolean,
 *   isEditing?: boolean,
 *   activeView?: 'vault'|'settings',
 *   isMobileDetailActive?: boolean,
 * }} state
 * @returns {'close_modal'|'close_drawer'|'cancel_editor'|'leave_settings'|'back_to_list'|'minimize_app'}
 */
export function resolveAndroidBackAction(state = {}) {
  if (state.hasOpenModal) return 'close_modal';
  if (state.drawerOpen) return 'close_drawer';
  if (state.isEditing) return 'cancel_editor';
  if (state.activeView === 'settings') return 'leave_settings';
  if (state.isMobileDetailActive) return 'back_to_list';
  return 'minimize_app';
}

/**
 * Create a handler for Capacitor `appStateChange` events.
 * Locks immediately when app leaves foreground (`isActive: false`) while unlocked,
 * EXCEPT when `isSuppressed()` is true (active SAF picker, Share sheet, or BiometricPrompt).
 *
 * @param {{
 *   isUnlocked: () => boolean,
 *   isSuppressed: () => boolean,
 *   onLock: (reason: 'background') => void,
 * }} deps
 */
export function createBackgroundLockHandler({ isUnlocked, isSuppressed, onLock }) {
  return function handleAppStateChange(event) {
    if (!event || event.isActive !== false) {
      return { locked: false, reason: 'still_active' };
    }
    if (!isUnlocked()) {
      return { locked: false, reason: 'already_locked' };
    }
    if (isSuppressed()) {
      return { locked: false, reason: 'suppressed' };
    }
    onLock('background');
    return { locked: true, reason: 'background' };
  };
}
