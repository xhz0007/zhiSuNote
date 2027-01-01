/**
 * Cross-platform UI helpers: display the correct modifier key for the OS
 * the browser is running on (⌘ on macOS, Ctrl on Windows / Linux).
 */
export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export const IS_MAC = isMacPlatform();

export function shortcutLabel(key: string): string {
  return IS_MAC ? `⌘${key}` : `Ctrl+${key}`;
}
