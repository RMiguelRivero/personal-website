/**
 * Coarse browser and OS families from a user-agent string, for /api/collect. No versions and no
 * device models: each family is shared by millions of people, so it adds almost nothing that
 * could single anyone out. Order matters, because most user agents name several engines.
 */

export type BrowserFamily =
  | 'Chrome'
  | 'Safari'
  | 'Firefox'
  | 'Edge'
  | 'Samsung'
  | 'LinkedIn'
  | 'Other';
export type OsFamily = 'Windows' | 'macOS' | 'iOS' | 'Android' | 'Linux' | 'ChromeOS' | 'Other';

export const browserFamily = (ua: string): BrowserFamily => {
  // LinkedIn's in-app browser (iOS and Android), where many recruiters open profile links. Its
  // user agent otherwise looks like Safari or Chrome, so check it first. LinkedIn's crawler
  // ("LinkedInBot") never gets here: /api/collect drops bots before parsing.
  if (/\bLinkedInApp\b/.test(ua)) return 'LinkedIn';
  // Edge, Samsung Internet and Opera all say "Chrome" too, so check them first.
  if (/\bEdg(e|A|iOS)?\//.test(ua)) return 'Edge';
  if (/\bSamsungBrowser\//.test(ua)) return 'Samsung';
  if (/\b(OPR|Opera|YaBrowser|Vivaldi)\//.test(ua)) return 'Other';
  if (/\b(Firefox|FxiOS)\//.test(ua)) return 'Firefox';
  // CriOS is Chrome on iPhone and iPad.
  if (/\b(Chrome|CriOS|Chromium)\//.test(ua)) return 'Chrome';
  if (/\bVersion\/[\d.]+.*\bSafari\//.test(ua)) return 'Safari';
  return 'Other';
};

export const osFamily = (ua: string): OsFamily => {
  // iPhone user agents also say "like Mac OS X", and Android ones say "Linux".
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return 'iOS';
  if (/\bAndroid\b/.test(ua)) return 'Android';
  if (/\bCrOS\b/.test(ua)) return 'ChromeOS';
  if (/\bWindows\b/.test(ua)) return 'Windows';
  // iPads in desktop mode report themselves as a Mac, so they count as macOS.
  if (/\bMac OS X\b|\bMacintosh\b/.test(ua)) return 'macOS';
  if (/\bLinux\b/.test(ua)) return 'Linux';
  return 'Other';
};
