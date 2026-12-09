import { MobileHeader } from '../mobile-header';
import { ViewHeader } from '../view-header';

/** Marco de las páginas de planificación (Novedades, Hitos, Línea de tiempo…): afiche + contenido con scroll. */
export function PageFrame({
  title, meta, stats, actions, wide = false, children,
}: {
  title: string; meta?: string; stats?: { label: string; late?: boolean }[]; actions?: React.ReactNode; wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="flex h-full min-w-0 flex-col">
      <MobileHeader title={title} subtitle={meta} />
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto w-full px-3 pb-16 md:px-10 md:pt-11 ${wide ? 'max-w-[1280px]' : 'max-w-[960px]'}`}>
          <div className="mb-10 hidden md:block"><ViewHeader title={title} meta={meta} stats={stats} actions={actions} /></div>
          {actions && <div className="mb-4 flex justify-end md:hidden">{actions}</div>}
          {children}
        </div>
      </div>
    </section>
  );
}
