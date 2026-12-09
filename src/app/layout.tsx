import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import { THEME_COOKIE, parseTheme } from '@/lib/theme';
import './globals.css';

// Tipografías de Patio Apps: Phudu (títulos), Geist (lectura) y Geist Mono (metadatos, IDs, fechas).
// Van en el repo (OFL, subset latino, variables): el build no depende de Google Fonts, que desde el servidor
// puede devolver URLs sin extensión y romper next/font/google.
const phudu = localFont({ src: './fonts/phudu-latin.woff2', variable: '--font-phudu', weight: '600 800', display: 'swap' });
const geist = localFont({
  src: './fonts/geist-latin.woff2', variable: '--font-geist', weight: '400 700', display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});
const geistMono = localFont({
  src: './fonts/geist-mono-latin.woff2', variable: '--font-geist-mono', weight: '400 700', display: 'swap',
  fallback: ['ui-monospace', 'monospace'],
});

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
