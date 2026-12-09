import { Segmented, type SegmentItem } from './segmented';

export interface ModeOption { key: string; label: string; href: string }

/**
 * Encabezado único de todas las vistas: título Phudu que entra con cortina, el control de vista arriba a la derecha
 * y una línea mono con la fecha o la ubicación entre corchetes y las cifras.
 */
export function ViewHeader({
  title, meta, metaShort, stats, actions, modes, mode, modesLabel = 'Modo de la vista',
}: {
  title: React.ReactNode;
  /** «miércoles 09/12», «io › impe»… (va entre corchetes). */
  meta?: string;
  /** Versión corta para el celular («mié 09/12»). */
  metaShort?: string;
  /** «1 en curso», «2 de ayer»… La que tenga `late` va en rojo. `short` la reemplaza en el celular ('' la oculta). */
  stats?: { label: string; late?: boolean; short?: string }[];
  actions?: React.ReactNode;
  modes?: ModeOption[];
  mode?: string;
  modesLabel?: string;
}) {
  const shown = stats?.filter((s) => s.label) ?? [];
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1
          tabIndex={-1}
          className="flex min-w-0 items-center gap-3 overflow-hidden py-[.06em] font-display text-[clamp(44px,5.2vw,60px)] font-extrabold uppercase leading-[.85] outline-none"
        >
          <span key={typeof title === 'string' ? title : undefined} className="flex min-w-0 animate-title items-center gap-3">{title}</span>
        </h1>
        {(actions || modes) && (
          <div className="flex shrink-0 animate-fade-in items-center gap-2">
            {actions}
            {modes && (
              <Segmented
                label={modesLabel} value={mode ?? modes[0].key}
                items={modes.map((m): SegmentItem => ({ key: m.key, label: m.label, href: m.href }))}
              />
            )}
          </div>
        )}
      </div>
      {(meta || shown.length > 0) && (
        <p className="meta-10 flex flex-wrap items-baseline gap-x-1 gap-y-1 text-muted">
          {meta && (
            <span className="mr-3">
              [ {metaShort ? <><span className="max-md:hidden">{meta}</span><span className="md:hidden">{metaShort}</span></> : meta} ]
            </span>
          )}
          {shown.map((s, i) => (
            <span key={s.label} className={`${s.late ? 'font-bold text-danger' : ''} ${s.short === '' ? 'max-md:hidden' : ''}`}>
              {i > 0 && <span aria-hidden="true" className="text-muted"> · </span>}
              {s.short ? <><span className="max-md:hidden">{s.label}</span><span className="md:hidden">{s.short}</span></> : s.label}
            </span>
          ))}
        </p>
      )}
    </header>
  );
}
