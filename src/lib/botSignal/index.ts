import { assessVisit } from './assessVisit.ts';
import { allSectionsInABlink } from './rules/allSectionsInABlink.ts';
import { clickBurst } from './rules/clickBurst.ts';
import { contactClickWithoutView } from './rules/contactClickWithoutView.ts';
import { datacenterCity } from './rules/datacenterCity.ts';
import { desktopOsOnMobileViewport } from './rules/desktopOsOnMobileViewport.ts';
import { formSubmitWithoutStart } from './rules/formSubmitWithoutStart.ts';
import { instantFirstInteraction } from './rules/instantFirstInteraction.ts';
import { interactionWithoutScroll } from './rules/interactionWithoutScroll.ts';
import { linuxChromeArrivedDirectly } from './rules/linuxChromeArrivedDirectly.ts';
import { missingBrowserLanguage } from './rules/missingBrowserLanguage.ts';
import type { BotAssessment, BotLikelihood, BotRule, SignalVisit } from './types.ts';

export type {
  BotAssessment,
  BotLikelihood,
  BotRule,
  SignalEvent,
  SignalVisit,
  VisitFacts,
} from './types.ts';

export const botRules: readonly BotRule[] = [
  contactClickWithoutView,
  interactionWithoutScroll,
  formSubmitWithoutStart,
  instantFirstInteraction,
  allSectionsInABlink,
  clickBurst,
  datacenterCity,
  missingBrowserLanguage,
  desktopOsOnMobileViewport,
  linuxChromeArrivedDirectly,
];

export const assessBotVisit = (visit: SignalVisit): BotAssessment => assessVisit(visit, botRules);

export const botLikelihoodLabels: Record<BotLikelihood, string> = {
  likely: 'Likely a bot',
  possible: 'Possible bot',
  unlikely: 'No bot signals',
};
