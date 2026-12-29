import { MapPinOff } from 'lucide-react';
import Link from 'next/link';
import { button } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="pui-empty">
        <span aria-hidden="true" className="pui-empty__icon"><MapPinOff /></span>
        <h1 className="pui-empty__title">Esta página no existe</h1>
        <p>Puede que el enlace esté mal escrito o que la hayan movido.</p>
        <div className="pui-empty__actions"><Link href="/" className={button('primary')}>Ir a Notas</Link></div>
      </div>
    </main>
  );
}
