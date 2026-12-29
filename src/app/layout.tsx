import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { THEME_COOKIE, parseTheme } from '@/lib/theme';
// Inter va en el repo (OFL, variable): el build no depende de Google Fonts. Se importa desde acá para que se resuelvan sus rutas.
import '../patio-ui/css/fonts.css';
import './globals.css';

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
  // Usa toda la pantalla en iPhone; las barras respetan env(safe-area-inset-*).
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#11140f' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // El tema manual llega en la cookie: se resuelve en el servidor para no parpadear al cargar.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="es" data-theme={theme === 'system' ? 'auto' : theme}>
      <body>{children}</body>
    </html>
  );
}
