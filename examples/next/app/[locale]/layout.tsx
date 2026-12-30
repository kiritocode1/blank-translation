import { TranslationEditor } from 'blank-translation/editor';
import { getT, TranslationProvider } from 'blank-translation/server';
import { notFound } from 'next/navigation';
import { locales } from '../../locales';
import './style.css';

export const generateStaticParams = () => locales.locales.map((locale) => ({ locale }));

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Team inbox') };
}

export default async function RootLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!locales.has(locale)) notFound();
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <TranslationProvider>
          {children}
          <TranslationEditor />
        </TranslationProvider>
      </body>
    </html>
  );
}
