'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';

export interface SegmentItem {
  key: string;
  label: React.ReactNode;
  /** Con href es un link (modo de la vista); sin href, un botón. */
  href?: string;
  /** Color del bloque activo (por defecto neón). */
  activeBg?: string;
  activeFg?: string;
  disabled?: boolean;
}

/**
 * Selector de píldoras de Patio con un bloque activo que se desliza de una opción a otra (con rebote).
 * El primer dibujo no anima; los cambios sí.
 */
export function Segmented({
  items, value, onChange, label, size = 'md', className = '',
}: {
  items: SegmentItem[]; value: string; onChange?: (key: string) => void; label: string;
  size?: 'md' | 'lg'; className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  const [animate, setAnimate] = useState(false);
  const active = items.find((i) => i.key === value);

  useLayoutEffect(() => {
    const root = ref.current;
    const el = root?.querySelector<HTMLElement>(`[data-seg="${CSS.escape(value)}"]`);
    if (!root || !el) { setBox(null); return; }
    const measure = () => setBox({ x: el.offsetLeft, w: el.offsetWidth });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [value, items.length]);
  // Recién después del primer dibujo con caja se habilita la transición.
  useLayoutEffect(() => {
    if (!box || animate) return;
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, [box, animate]);

  const pad = size === 'lg' ? 'px-3 py-[9px]' : 'px-3 py-[7px]';
  const Tag = items.some((i) => i.href) ? 'nav' : 'div';
  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement>}
      aria-label={label}
      role={Tag === 'div' ? 'radiogroup' : undefined}
      className={`relative isolate flex w-fit shrink-0 gap-0.5 rounded-full border border-fg p-[3px] font-mono text-[10px] font-bold uppercase leading-none tracking-[.12em] ${className}`}
    >
      {box && (
        <span
          aria-hidden="true"
          className={`absolute inset-y-[3px] left-0 -z-10 rounded-full ${animate ? 'transition-[transform,width,background-color] duration-[420ms] ease-[cubic-bezier(.3,1.25,.5,1)]' : ''}`}
          style={{ transform: `translateX(${box.x}px)`, width: box.w, background: active?.activeBg ?? 'var(--neon)' }}
        />
      )}
      {items.map((item) => {
        const on = item.key === value;
        const cls = `relative whitespace-nowrap rounded-full uppercase tracking-[.12em] ${pad} transition-colors duration-200 ${on ? '' : 'hover:bg-hover'} disabled:opacity-40`;
        const style = on ? { color: item.activeFg ?? 'var(--ink)' } : undefined;
        if (item.href) {
          return (
            <Link
              key={item.key} href={item.href} scroll={false} data-seg={item.key} aria-current={on ? 'page' : undefined}
              className={cls} style={style}
            >
              {item.label}
            </Link>
          );
        }
        return (
          <button
            key={item.key} type="button" role="radio" aria-checked={on} data-seg={item.key} disabled={item.disabled}
            tabIndex={on || (!active && item === items[0]) ? 0 : -1}
            onClick={() => onChange?.(item.key)} className={cls} style={style}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              const enabled = items.filter((i) => !i.disabled);
              const at = enabled.findIndex((i) => i.key === item.key);
              const next = enabled[(at + (e.key === 'ArrowRight' ? 1 : enabled.length - 1)) % enabled.length];
              onChange?.(next.key);
              ref.current?.querySelector<HTMLElement>(`[data-seg="${CSS.escape(next.key)}"]`)?.focus();
            }}
          >
            {item.label}
          </button>
        );
      })}
    </Tag>
  );
}
