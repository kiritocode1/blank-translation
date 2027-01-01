import type { AppLocale, Translations } from 'blank-translation';
import { TranslationEditor } from 'blank-translation/editor';
import { T, TranslationProvider } from 'blank-translation/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { locales } from '../locales';
import { Inbox } from './inbox';
import './style.css';

const NAMES: Record<AppLocale, string> = {
  en: 'English',
  pl: 'Polski',
  ja: '日本語',
  ar: 'العربية',
};

const user = { name: 'Ada' };

function App({ initial }: { initial: Translations }) {
  const [translations, setTranslations] = useState(initial);
  const change = async (locale: string) => {
    const next = await locales.load(locale);
    show(next.locale);
    setTranslations(next);
  };
  return (
    <TranslationProvider translations={translations}>
      <main>
        <nav>
          {locales.locales.map((locale) => (
            <button key={locale} type="button" lang={locale} onClick={() => change(locale)}>
              {NAMES[locale]}
            </button>
          ))}
        </nav>
        <h1>
          <T>
            Good morning, <em>{user.name}</em>
          </T>
        </h1>
        <Inbox />
      </main>
      <TranslationEditor />
    </TranslationProvider>
  );
}

function show(locale: string) {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
}

const initial = await locales.load(navigator.language.split('-')[0]);
show(initial.locale);
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App initial={initial} />
    </StrictMode>,
  );
}
