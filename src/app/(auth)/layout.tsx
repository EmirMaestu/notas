import { Check } from 'lucide-react';
import { BrandMark } from '@/components/brand';

const SAMPLE: [string, string, boolean][] = [
  ['Confirmar la reunión del jueves', 'Hoy, 10:00', true],
  ['Mandar el presupuesto', 'Hoy', false],
  ['Pagar el monotributo', 'Mañana', false],
];

/** Ingreso: en pantallas anchas, la mitad bosque muestra qué hace Notas; en el celular queda solo el formulario. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="pui-auth">
      <aside className="pui-auth__brand">
        <span className="flex items-center gap-3 text-heading"><BrandMark size={36} lime />Notas</span>
        <p className="pui-display">Tus tareas, tuyas y de la IA</p>
        <ul aria-hidden="true" className="flex max-w-md flex-col gap-2">
          {SAMPLE.map(([title, when, done], i) => (
            <li key={title} className="stagger flex items-center gap-3 rounded-card bg-fog px-4 py-3" style={{ '--i': i + 2 } as React.CSSProperties}>
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${done ? 'bg-accent text-[var(--pui-on-accent)]' : 'border-2 border-line-strong'}`}>
                {done && <Check size={15} strokeWidth={3} />}
              </span>
              <span className={`min-w-0 flex-1 truncate text-body-lg font-medium ${done ? 'text-muted line-through' : ''}`}>{title}</span>
              <span className="shrink-0 text-body text-muted">{when}</span>
            </li>
          ))}
        </ul>
      </aside>
      <main className="pui-auth__main">{children}</main>
    </div>
  );
}
