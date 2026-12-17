import type { BotRule } from '../types.ts';

export const missingBrowserLanguage: BotRule = {
  id: 'missing-browser-language',
  strength: 'weak',
  reason:
    'Its browser sent no preferred language. Every ordinary browser sends one; headless setups often do not.',
  test: ({ facts }) => facts !== null && facts.browserLang === null,
};
