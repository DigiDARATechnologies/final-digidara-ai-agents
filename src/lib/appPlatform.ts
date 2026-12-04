export type AppPlatform = "android" | "ios" | "desktop";

/** Which phone this is, from the browser's user agent. iPads that report a Mac
 *  user agent are told apart by their touch screen. */
export function detectPlatform(userAgent: string, maxTouchPoints = 0): AppPlatform {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return "desktop";
}
