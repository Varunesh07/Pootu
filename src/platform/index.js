/**
 * Platform adapter selector.
 * Future Android support can add a Capacitor adapter here without touching src/core/ or src/vault/.
 */

import { createElectronAdapter } from './electronAdapter.js';
import { createWebFallbackAdapter } from './webFallbackAdapter.js';

let cachedAdapter = null;

/**
 * Resolve the active platform adapter singleton.
 */
export function getPlatformAdapter() {
  if (cachedAdapter) return cachedAdapter;
  if (typeof window !== 'undefined' && window.pootuAPI) {
    cachedAdapter = createElectronAdapter(window.pootuAPI);
  } else {
    cachedAdapter = createWebFallbackAdapter();
  }
  return cachedAdapter;
}
