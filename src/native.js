import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'

/**
 * Persistent key-value storage using Capacitor Preferences (native SharedPreferences/UserDefaults)
 * with graceful fallback to localStorage on web.
 */
export async function getStoredValue(key) {
  try {
    const { value } = await Preferences.get({ key });
    if (value !== null && value !== undefined) return value;
  } catch (_) {
    // Fallback below
  }
  try {
    return localStorage.getItem(key);
  } catch (_) {
    return null;
  }
}

export async function setStoredValue(key, value) {
  const stringVal = String(value);
  try {
    await Preferences.set({ key, value: stringVal });
  } catch (_) {
    // Ignore
  }
  try {
    localStorage.setItem(key, stringVal);
  } catch (_) {
    // Ignore
  }
}

/**
 * Native haptic feedback (no-op on unsupported web browsers).
 */
export async function hapticFlip() {
  if (!isNative) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch (_) {
    // Ignore
  }
}

export async function hapticDecision(outcome) {
  if (!isNative) return;
  try {
    await Haptics.notification({
      type: outcome === 'yes' ? NotificationType.Success : NotificationType.Warning
    });
  } catch (_) {
    // Ignore
  }
}

export async function hapticSelection() {
  if (!isNative) return;
  try {
    await Haptics.selectionChanged();
  } catch (_) {
    // Ignore
  }
}

/**
 * Sync native StatusBar appearance with the active light/dark theme.
 */
export async function syncStatusBar(theme) {
  if (!isNative) return;
  try {
    const isDark = theme === 'dark';
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    if (platform === 'android') {
      await StatusBar.setBackgroundColor({ color: isDark ? '#111214' : '#FAF8F5' });
    }
  } catch (_) {
    // Ignore on platforms where StatusBar API is unavailable
  }
}

/**
 * Hide native splash screen once initial UI is hydrated.
 */
export async function hideSplashScreen() {
  if (!isNative) return;
  try {
    await SplashScreen.hide();
  } catch (_) {
    // Ignore
  }
}
