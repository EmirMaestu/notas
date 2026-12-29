'use client';

import { Ban } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { ICON_CATALOG } from '@/lib/emoji';
import { ICONS } from './icons';

const OPTIONS: { key: string | null; label: string }[] = [{ key: null, label: 'Sin icono' }, ...ICON_CATALOG];

/** Grilla para elegir el icono de una lista o carpeta. Con teclado: flechas para moverse, como en cualquier grupo de opciones. */
export function IconPicker({ value, onChange, color }: { value: string | null; onChange: (key: string | null) => void; color?: string | null }) {
  const labelId = useId();
  const grid = useRef<HTMLDivElement>(null);
  const selected = Math.max(0, OPTIONS.findIndex((o) => o.key === value));

  // El elegido puede haber quedado abajo del recorte: se lo trae a la vista sin mover el diálogo.
  useEffect(() => {
    const box = grid.current;
    const el = box?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (box && el) box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (selected + step + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next].key);
    grid.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-2.5">
      <span id={labelId} className="text-label">
        Icono <span className="font-normal text-muted">· {OPTIONS[selected].label}</span>
      </span>
      <div
        ref={grid} role="radiogroup" aria-labelledby={labelId} onKeyDown={onKeyDown} className="icon-grid"
        style={color ? ({ '--list-color': color } as React.CSSProperties) : undefined}
      >
        {OPTIONS.map(({ key, label }, i) => {
          const Icon = key === null ? Ban : ICONS[key as keyof typeof ICONS];
          return (
            <button
              key={key ?? 'none'} type="button" role="radio" aria-checked={i === selected} aria-label={label} title={label}
              tabIndex={i === selected ? 0 : -1} onClick={() => onChange(key)} className="icon-option"
            >
              <Icon size={20} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
