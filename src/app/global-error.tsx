'use client';

import './globals.css';
import { button } from '@/components/ui';

/** Último recurso: falló hasta el marco de la app, así que trae su propio <html>. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es" data-theme="auto">
      <body>
        <title>Algo falló · Notas</title>
        <main role="alert" className="flex min-h-dvh items-center justify-center p-6">
          <div className="pui-empty pui-empty--error">
            <h1 className="pui-empty__title">Notas no pudo abrirse</h1>
            <p>Probá de nuevo. Si sigue igual, volvé en unos minutos: tus tareas están guardadas.</p>
            <div className="pui-empty__actions">
              <button type="button" onClick={reset} className={button('primary')}>Reintentar</button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
