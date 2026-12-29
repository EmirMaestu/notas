import { Segmented, type SegmentItem } from './segmented';

export interface ModeOption { key: string; label: string; href: string }

/** Encabezado único de todas las vistas: título, una línea con la fecha o la ubicación y las cifras, y las acciones a la derecha. */
export function ViewHeader({
  title, meta, stats, actions, modes, mode, modesLabel = 'Modo de la vista',
}: {
  title: React.ReactNode;
  /** «Miércoles 9 de diciembre», «io › IMPE»… */
  meta?: string;
  /** «1 en curso», «2 de ayer»… La que tenga `late` va en rojo; con `minor` se oculta en celular. */
  stats?: { label: string; late?: boolean; minor?: boolean }[];
  actions?: React.ReactNode;
  modes?: ModeOption[];
  mode?: string;
  modesLabel?: string;
}) {
  const shown = stats?.filter((s) => s.label) ?? [];
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 tabIndex={-1} className="pui-title pui-title--screen flex min-w-0 items-center gap-3 outline-none [overflow-wrap:anywhere]">{title}</h1>
        {(meta || shown.length > 0) && (
          <p className="mt-1 text-body-lg text-soft">
            {/* En el celular las cifras van en su propio renglón: así ninguno queda cortado en un punto. */}
            {meta && <span className="max-sm:block">{meta}</span>}
            {shown.map((s, i) => (
              <span key={s.label} className={s.minor ? 'max-sm:hidden' : ''}>
                {(i > 0 || meta) && <span aria-hidden="true" className={`text-muted ${i === 0 ? 'max-sm:hidden' : ''}`}> · </span>}
                <span className={`whitespace-nowrap ${s.late ? 'font-semibold text-danger' : ''}`}>{s.label}</span>
              </span>
            ))}
          </p>
        )}
      </div>
      {(actions || modes) && (
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {actions}
          {modes && (
            <Segmented
              label={modesLabel} value={mode ?? modes[0].key}
              items={modes.map((m): SegmentItem => ({ key: m.key, label: m.label, href: m.href }))}
            />
          )}
        </div>
      )}
    </header>
  );
}
