/**
 * UI strings for every locale. Resume content itself lives in
 * src/data/resume.<locale>.json — this file only covers interface copy.
 */
export const languages = { en: 'English', es: 'Español' } as const;
export type Lang = keyof typeof languages;
export const defaultLang = 'en' satisfies Lang;

/** BCP 47 tags for Intl, <html lang>, og:locale and hreflang. */
export const localeTags: Record<Lang, { bcp47: string; og: string }> = {
  en: { bcp47: 'en-GB', og: 'en_GB' },
  es: { bcp47: 'es', og: 'es_ES' },
};

const en = {
  skip: 'Skip to content',
  'nav.label': 'Primary',
  'nav.experience': 'Experience',
  'nav.skills': 'Skills',
  'nav.contact': 'Contact',
  'nav.top': 'back to top',
  'nav.backToTop': 'Back to top',
  'theme.dark': 'Dark',
  'snow.toggle': 'Snow',
  'lang.switch': 'Language',
  'nav.menu': 'Menu',

  'section.experience': 'Experience',
  'section.skills': 'Skills',
  'section.contact': 'Contact',

  'date.present': 'Present',
  'contact.lede':
    "Have a project, role or idea in mind? Drop me a line and I'll get back to you within a couple of days.",
  'contact.preferEmail': 'Prefer email?',
  'contact.name': 'Name',
  'contact.email': 'Email',
  'contact.message': 'Message',
  'contact.send': 'Send message',
  'contact.sending': 'Sending…',
  'contact.success': 'Thanks! Your message is on its way.',
  'contact.error.network': 'Network error. Please try again.',
  'contact.error.not_configured': 'The contact form is not configured yet.',
  'contact.error.rate_limited': 'Too many messages. Please try again later.',
  'contact.error.invalid_body': 'Invalid request. Please try again.',
  'contact.error.invalid_name': 'Please enter your name.',
  'contact.error.invalid_email': 'Please enter a valid email address.',
  'contact.error.invalid_message': 'Message must be between 10 and 5000 characters.',
  'contact.error.send_failed': 'Could not send your message. Please try again later.',
  'contact.sentNotice': 'Thanks! Your message has been sent.',
  'contact.hiddenField': 'Leave this field empty',

  'footer.built': 'Built with Astro · Deployed on Vercel',

  'tile.about': 'About',
  'tile.highlights': 'Recent highlights · {company}',
  'tile.highlightsGeneric': 'Recent highlights',
  'tile.stack': 'Stack',
  'tile.industries': "Where I've worked",
  'tile.focus': 'What I do',
  'tile.ai': 'Working with AI',
  'tile.location': 'Based in Spain',
  'tile.clockFallback': 'Madrid time',
  'tile.degree': '{studyType} {area}',
  'tile.education': 'Education',
  'tile.languages': 'Languages',
  'contact.cta': "Let's talk →",
  'cv.short': 'CV',
  'cv.download': 'Download CV (PDF)',
  'cv.menu': 'Download CV',
  'cv.link': 'CV (PDF)',
  'experience.caption': '{n} companies · {start} → today',

  'error.label': 'Error',
  'error.requested': 'Requested',
  'error.home': 'Back to the resume',

  'notFound.title': 'Page not found',
  'notFound.heading': 'This page took a different career path.',
  'notFound.body':
    "The link may be old, or the address has a typo. Everything I've worked on is on the resume.",
  'notFound.contactLabel': 'Expected something here?',
  'notFound.contact': 'Let me know',

  'serverError.title': 'Server error',
  'serverError.heading': 'Something broke on my side.',
  'serverError.body':
    "The server hit an error while building this page. It's not you. Try again in a moment.",
  'serverError.retryLabel': 'Probably a hiccup',
  'serverError.retry': 'Try again',
} as const;

export type UIKey = keyof typeof en;

const es: Record<UIKey, string> = {
  skip: 'Saltar al contenido',
  'nav.label': 'Principal',
  'nav.experience': 'Experiencia',
  'nav.skills': 'Habilidades',
  'nav.contact': 'Contacto',
  'nav.top': 'volver arriba',
  'nav.backToTop': 'Volver arriba',
  'theme.dark': 'Oscuro',
  'snow.toggle': 'Nieve',
  'lang.switch': 'Idioma',
  'nav.menu': 'Menú',

  'section.experience': 'Experiencia',
  'section.skills': 'Habilidades',
  'section.contact': 'Contacto',

  'date.present': 'Actualidad',
  'contact.lede':
    '¿Tienes un proyecto, un puesto o una idea en mente? Escríbeme y te responderé en un par de días.',
  'contact.preferEmail': '¿Prefieres el email?',
  'contact.name': 'Nombre',
  'contact.email': 'Email',
  'contact.message': 'Mensaje',
  'contact.send': 'Enviar mensaje',
  'contact.sending': 'Enviando…',
  'contact.success': '¡Gracias! Tu mensaje está en camino.',
  'contact.error.network': 'Error de red. Inténtalo de nuevo.',
  'contact.error.not_configured': 'El formulario de contacto aún no está configurado.',
  'contact.error.rate_limited': 'Demasiados mensajes. Inténtalo más tarde.',
  'contact.error.invalid_body': 'Solicitud no válida. Inténtalo de nuevo.',
  'contact.error.invalid_name': 'Introduce tu nombre.',
  'contact.error.invalid_email': 'Introduce un email válido.',
  'contact.error.invalid_message': 'El mensaje debe tener entre 10 y 5000 caracteres.',
  'contact.error.send_failed': 'No se pudo enviar tu mensaje. Inténtalo más tarde.',
  'contact.sentNotice': '¡Gracias! Tu mensaje se ha enviado.',
  'contact.hiddenField': 'Deja este campo vacío',

  'footer.built': 'Hecho con Astro · Desplegado en Vercel',

  'tile.about': 'Sobre mí',
  'tile.highlights': 'Lo más destacado · {company}',
  'tile.highlightsGeneric': 'Lo más destacado',
  'tile.stack': 'Stack',
  'tile.industries': 'Dónde he trabajado',
  'tile.focus': 'Qué hago',
  'tile.ai': 'Trabajando con IA',
  'tile.location': 'Desde España',
  'tile.clockFallback': 'Hora de Madrid',
  'tile.degree': '{studyType} en {area}',
  'tile.education': 'Formación',
  'tile.languages': 'Idiomas',
  'contact.cta': 'Hablemos →',
  'cv.short': 'CV',
  'cv.download': 'Descargar CV (PDF)',
  'cv.menu': 'Descargar CV',
  'cv.link': 'CV (PDF)',
  'experience.caption': '{n} empresas · {start} → hoy',

  'error.label': 'Error',
  'error.requested': 'Solicitado',
  'error.home': 'Volver al currículum',

  'notFound.title': 'Página no encontrada',
  'notFound.heading': 'Esta página cambió de rumbo profesional.',
  'notFound.body':
    'Puede que el enlace sea antiguo o que la dirección tenga una errata. Todo mi trabajo está en el currículum.',
  'notFound.contactLabel': '¿Esperabas encontrar algo aquí?',
  'notFound.contact': 'Avísame',

  'serverError.title': 'Error del servidor',
  'serverError.heading': 'Algo se ha roto por mi parte.',
  'serverError.body':
    'El servidor ha fallado al generar esta página. No es culpa tuya. Inténtalo de nuevo en un momento.',
  'serverError.retryLabel': 'Seguramente algo puntual',
  'serverError.retry': 'Reintentar',
};

export const ui: Record<Lang, Record<UIKey, string>> = { en, es };

export const isLang = (value: unknown): value is Lang =>
  typeof value === 'string' && value in languages;

/** Replace `{key}` tokens in a UI template with the given values. Unknown tokens are left as-is. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (token, key: string) =>
    key in values ? String(values[key]) : token,
  );

export const useTranslations =
  (lang: Lang) =>
  (key: UIKey): string =>
    ui[lang][key] ?? ui[defaultLang][key];

/** Resolve the current locale from Astro.currentLocale (falls back to default). */
const getLang = (current: string | undefined): Lang => (isLang(current) ? current : defaultLang);

/** One call per component: the resolved locale and its translator, from Astro.currentLocale. */
export const i18n = (current: string | undefined) => {
  const lang = getLang(current);
  return { lang, t: useTranslations(lang) };
};
