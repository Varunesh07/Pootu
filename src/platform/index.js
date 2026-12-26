/**
 * Platform adapter selector.
 * Routes Windows Desktop (Electron), Android (Capacitor 7), or Browser Fallback.
 */

import { createElectronAdapter } from './electronAdapter.js';
import { createCapacitorAdapter, isCapacitorNativeAndroid } from './capacitorAdapter.js';
import { createWebFallbackAdapter } from './webFallbackAdapter.js';

let cachedAdapter = null;

/**
 * Resolve the active platform adapter singleton.
 */
export function getPlatformAdapter() {
  if (cachedAdapter) return cachedAdapter;
  if (typeof window !== 'undefined' && window.pootuAPI) {
    cachedAdapter = createElectronAdapter(window.pootuAPI);
  } else if (isCapacitorNativeAndroid()) {
    cachedAdapter = createCapacitorAdapter();
  } else {
    cachedAdapter = createWebFallbackAdapter();
  }
  return cachedAdapter;
}
