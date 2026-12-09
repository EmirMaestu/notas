import { MobileHeader } from '../mobile-header';
import { ViewHeader, type ModeOption } from '../view-header';

/** Ancho y márgenes de todas las vistas (el mismo molde para Hoy, listas, Plan, Revisión y Ajustes). */
export const FRAME = 'w-full max-w-[896px] px-4 pb-24 pt-5 md:px-12 md:pt-9';

/** Marco de las páginas que no son de tareas (Plan, Revisión, Hitos, Ajustes…): encabezado + contenido con scroll. */
export function PageFrame({
  title, meta, stats, actions, modes, mode, wide = false, children,
}: {
  title: string; meta?: string; stats?: { label: string; late?: boolean }[]; actions?: React.ReactNode;
  modes?: ModeOption[]; mode?: string; wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="flex h-full min-w-0 flex-col">
      <MobileHeader />
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className={`${FRAME} ${wide ? 'md:max-w-[1180px]' : ''}`}>
          <ViewHeader title={title} meta={meta} stats={stats} actions={actions} modes={modes} mode={mode} />
          <div className="mt-6 md:mt-7">{children}</div>
        </div>
      </div>
    </section>
  );
}
