'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { EmptyLine } from '@/components/empty-state';

/** Error al cargar una vista (la barra lateral queda): «Probá de nuevo» vuelve a pedir los datos. */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6">
      <EmptyLine className="w-full max-w-[520px]">No pudimos cargar tus tareas · revisá la conexión</EmptyLine>
      <button
        type="button" disabled={pending}
        onClick={() => startTransition(() => { router.refresh(); reset(); })}
        className="patio-btn patio-btn-solid h-9 px-5 text-[11px]"
      >
        Probá de nuevo
      </button>
    </div>
  );
}
