import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Los e2e usan otro distDir para no pisar el .next del servidor de desarrollo.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  output: 'standalone',
  poweredByHeader: false,
  // El runtime lee las migraciones de ./drizzle; .data es la base local de desarrollo y no debe viajar.
  outputFileTracingIncludes: { '*': ['./drizzle/**/*'] },
  outputFileTracingExcludes: { '*': ['./.data/**/*'] },
  serverExternalPackages: ['@electric-sql/pglite', 'web-push'],
  // Nadie puede embeber la app en un iframe (protege el botón "Permitir" del consentimiento OAuth).
  async headers() {
    // same-origin y no no-referrer: con no-referrer el navegador manda «Origin: null» en los formularios enviados
    // antes de que cargue el JS, y la acción del consentimiento OAuth fallaba. A otros sitios no va nada igual.
    const noLeak = [{ key: 'Referrer-Policy', value: 'same-origin' }];
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        ],
      },
      // Estas URLs llevan en la query client_id, state, code_challenge o ?next=: no deben filtrarse por Referer.
      { source: '/oauth/:path*', headers: noLeak },
      { source: '/login', headers: noLeak },
      { source: '/auth/:path*', headers: noLeak },
      { source: '/registro', headers: noLeak },
      { source: '/auth/:path*', headers: noLeak },
      // Service worker: siempre fresco (con updateViaCache: 'none' el navegador revalida sw.js en cada chequeo).
      // Scope "/": sw.js está en la raíz, así que no hace falta Service-Worker-Allowed.
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;
