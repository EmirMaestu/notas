import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { MobileHeader } from '../mobile-header';
import { button, iconButton } from '../ui';
import { ViewHeader, type ModeOption } from '../view-header';

/** Marco de las páginas que no son de tareas (Plan, Revisión, Hitos, Ajustes…): el mismo ancho y márgenes que Hoy y las listas. */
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
        <div className={`mx-auto w-full px-4 pb-12 pt-3 sm:px-6 lg:px-10 lg:pt-9 ${wide ? 'max-w-[1280px]' : 'max-w-[880px]'}`}>
          <ViewHeader title={title} meta={meta} stats={stats} actions={actions} modes={modes} mode={mode} />
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </section>
  );
}

/** Ir de un período a otro: flechas, el rango y, si no es el actual, el botón para volver. */
export function PeriodNav({ label, prev, next, home, prevLabel, nextLabel }: {
  label: string; prev: string; next: string; prevLabel: string; nextLabel: string;
  /** Volver al período actual (no se muestra si ya se está ahí). */
  home?: { href: string; label: string };
}) {
  return (
    <nav aria-label="Semanas" className="flex flex-wrap items-center gap-2">
      <div className="pui-period -ml-3">
        <Link href={prev} aria-label={prevLabel} className={iconButton('md')}><ChevronLeft aria-hidden="true" /></Link>
        <span className="pui-period__label">{label}</span>
        <Link href={next} aria-label={nextLabel} className={iconButton('md')}><ChevronRight aria-hidden="true" /></Link>
      </div>
      {home && <Link href={home.href} className={button('neutral', 'sm')}>{home.label}</Link>}
    </nav>
  );
}
