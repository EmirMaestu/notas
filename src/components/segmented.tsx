'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';

export interface SegmentItem {
  key: string;
  label: React.ReactNode;
  /** Con href es un link (modo de la vista); sin href, un botón. */
  href?: string;
  disabled?: boolean;
}

/** Elegir una entre pocas opciones: la pieza de atrás se desliza hasta la elegida (el primer dibujo no anima). */
export function Segmented({
  items, value, onChange, label, className = '',
}: {
  items: SegmentItem[]; value: string; onChange?: (key: string) => void; label: string; className?: string;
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
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, items.length]);
  // Recién después del primer dibujo con caja se habilita la transición.
  useLayoutEffect(() => {
    if (!box || animate) return;
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, [box, animate]);

  const Tag = items.some((i) => i.href) ? 'nav' : 'div';
  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement>} aria-label={label} role={Tag === 'div' ? 'radiogroup' : undefined}
      data-thumb={box ? '' : undefined} className={`pui-seg ${className}`}
    >
      {box && (
        <span
          aria-hidden="true" className={`pui-seg__thumb ${animate ? '' : 'transition-none'}`}
          style={{ '--_x': `${box.x}px`, '--_w': `${box.w}px` } as React.CSSProperties}
        />
      )}
      {items.map((item) => {
        const on = item.key === value;
        if (item.href) {
          return (
            <Link
              key={item.key} href={item.href} scroll={false} data-seg={item.key}
              aria-current={on ? 'page' : undefined} className="pui-seg__item"
            >
              {item.label}
            </Link>
          );
        }
        return (
          <button
            key={item.key} type="button" role="radio" aria-checked={on} data-seg={item.key} disabled={item.disabled}
            tabIndex={on || (!active && item === items[0]) ? 0 : -1} onClick={() => onChange?.(item.key)} className="pui-seg__item"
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
