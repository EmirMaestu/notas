import Link from 'next/link';

export interface ModeOption { key: string; label: string; href: string }

/** Encabezado de una vista en escritorio, tipo afiche: título Phudu, metadatos mono y selector de modo. */
export function ViewHeader({
  title, meta, stats, actions, modes, mode,
}: {
  title: React.ReactNode;
  /** «[ MIÉRCOLES 09/12 ]» o similar. */
  meta?: string;
  /** Cifras en mono («7 PENDIENTES», «1 VENCIDA»). La que tenga `late` va en rojo. */
  stats?: { label: string; late?: boolean }[];
  actions?: React.ReactNode;
  modes?: ModeOption[];
  mode?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1
          tabIndex={-1}
          className="flex min-w-0 items-center gap-3 font-display text-[clamp(44px,6vw,76px)] font-extrabold uppercase leading-[.82] tracking-[-0.01em] outline-none"
        >
          {title}
        </h1>
        {(meta || stats?.length) && (
          <p className="patio-meta mt-3 flex flex-wrap gap-x-4 gap-y-1 text-muted">
            {meta && <span className="text-fg">[ {meta} ]</span>}
            {stats?.map((s) => <span key={s.label} className={s.late ? 'font-bold text-danger' : ''}>{s.label}</span>)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {actions}
        {modes && (
          <nav aria-label="Modo de la vista" className="flex rounded-full border border-fg bg-fg p-[3px]">
            {modes.map((m) => (
              <Link
                key={m.key} href={m.href} scroll={false} aria-current={m.key === mode ? 'page' : undefined}
                className={`rounded-full px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[.14em] transition-colors duration-120 ${m.key === mode ? 'bg-neon text-ink' : 'text-bg hover:text-neon'}`}
              >
                {m.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
