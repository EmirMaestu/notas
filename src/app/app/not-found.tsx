import { SearchX } from 'lucide-react';
import Link from 'next/link';
import { button } from '@/components/ui';

/** Lista, vista o tarea que ya no está o que no compartieron con vos (la barra lateral queda). */
export default function AppNotFound() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="pui-empty">
        <span aria-hidden="true" className="pui-empty__icon"><SearchX /></span>
        <h1 className="pui-empty__title">No encontramos lo que buscabas</h1>
        <p>Puede que lo hayan borrado o que ya no lo compartan con vos.</p>
        <div className="pui-empty__actions"><Link href="/app/today" className={button('primary')}>Ir a Hoy</Link></div>
      </div>
    </div>
  );
}
