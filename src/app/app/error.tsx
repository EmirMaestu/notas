'use client';

import { CloudOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { button } from '@/components/ui';

/** Error al cargar una vista (la barra lateral queda): «Reintentar» vuelve a pedir los datos. */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="alert" className="flex h-full items-center justify-center p-6">
      <div className="pui-empty pui-empty--error">
        <span aria-hidden="true" className="pui-empty__icon"><CloudOff /></span>
        <h1 className="pui-empty__title">No pudimos cargar esta pantalla</h1>
        <p>Revisá tu conexión y probá de nuevo. Tus tareas están guardadas.</p>
        <div className="pui-empty__actions">
          <button
            type="button" disabled={pending} aria-busy={pending} className={button('primary')}
            onClick={() => startTransition(() => { router.refresh(); reset(); })}
          >
            Reintentar
          </button>
        </div>
      </div>
    </div>
  );
}
