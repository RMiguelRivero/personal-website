import type { BotRule } from '../types.ts';

const DESKTOP_SYSTEMS = ['Windows', 'macOS', 'Linux', 'ChromeOS'];

export const desktopOsOnMobileViewport: BotRule = {
  id: 'desktop-os-on-mobile-viewport',
  strength: 'weak',
  reason:
    'It reported a desktop operating system but a phone-sized screen. Automation often pairs a desktop user agent with a small default viewport.',
  test: ({ facts }) =>
    facts !== null &&
    facts.os !== null &&
    DESKTOP_SYSTEMS.includes(facts.os) &&
    facts.device === 'mobile',
};
