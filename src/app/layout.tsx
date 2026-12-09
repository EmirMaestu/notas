import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Phudu } from 'next/font/google';
import { cookies } from 'next/headers';
import { THEME_COOKIE, parseTheme } from '@/lib/theme';
import './globals.css';

// Tipografías de Patio Apps: Phudu (títulos), Geist (lectura) y Geist Mono (metadatos, IDs, fechas).
const phudu = Phudu({ variable: '--font-phudu', subsets: ['latin'], weight: ['600', '700', '800'], display: 'swap' });
const geist = Geist({ variable: '--font-geist', subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });

// Los íconos (favicon.ico, icon.svg, apple-icon.png) y el manifest salen de los archivos de src/app.
export const metadata: Metadata = {
  title: 'Notas',
  description: 'Tus tareas, tuyas y de la IA',
  applicationName: 'Notas',
  appleWebApp: { capable: true, title: 'Notas', statusBarStyle: 'default' },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F4F3EB' },
    { media: '(prefers-color-scheme: dark)', color: '#0F1513' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // El tema manual llega en la cookie: se resuelve en el servidor para no parpadear al cargar.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html
      lang="es" data-theme={theme === 'system' ? undefined : theme}
      className={`${phudu.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
