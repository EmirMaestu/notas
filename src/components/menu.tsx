'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/lib/use-media-query';
import { EmojiText } from './icons';

export interface MenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  /** Atajo de teclado o dato corto, a la derecha. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Opción de un grupo: marca la elegida. */
  checked?: boolean;
  /** Línea arriba, para separar grupos. */
  separator?: boolean;
  onSelect?: () => void;
  /** Con `items` abre un segundo nivel en el mismo lugar. */
  items?: MenuItem[];
}

export interface MenuTriggerProps {
  ref: React.Ref<HTMLButtonElement>;
  onClick: (e: React.MouseEvent) => void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
}

const MARGIN = 8;
const GAP = 6;

/**
 * Menú de acciones. En escritorio flota junto al botón que lo abre; en celular es una hoja que sube desde abajo.
 * `items` se arma recién al abrir. Teclado: flechas, Inicio y Fin recorren, Esc vuelve o cierra, Tab cierra.
 */
export function Menu({
  label, title, items, trigger, align = 'start', open: controlled, onOpenChange,
}: {
  /** Nombre accesible del menú. */
  label: string;
  /** Encabezado visible en la hoja del celular (por ejemplo, el título de la tarea). */
  title?: string;
  items: () => MenuItem[];
  trigger: (props: MenuTriggerProps) => React.ReactNode;
  align?: 'start' | 'end';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const anchor = useRef<HTMLButtonElement>(null);
  const setOpen = useCallback((next: boolean) => { setOwn(next); onOpenChange?.(next); }, [onOpenChange]);
  const close = useCallback((focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) anchor.current?.focus({ preventScroll: true });
  }, [setOpen]);

  return (
    <>
      {trigger({
        ref: anchor, 'aria-haspopup': 'menu', 'aria-expanded': open,
        onClick: (e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open); },
      })}
      {open && <MenuPanel label={label} title={title} items={items()} anchor={anchor} align={align} onClose={close} />}
    </>
  );
}

function MenuPanel({
  label, title, items, anchor, align, onClose,
}: {
  label: string; title?: string; items: MenuItem[]; anchor: React.RefObject<HTMLButtonElement | null>;
  align: 'start' | 'end'; onClose: (focusTrigger: boolean) => void;
}) {
  const sheet = useMediaQuery('(max-width: 639.98px)');
  const panel = useRef<HTMLDivElement>(null);
  // El segundo nivel se guarda por clave: si la lista se vuelve a armar mientras está abierto, sigue ahí.
  const [subKey, setSubKey] = useState<string | null>(null);
  // Dónde estaba el botón al abrir: si un scroll lo mueve, el menú quedaría flotando lejos y se cierra.
  const anchorTop = useRef<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const parent = subKey ? items.find((i) => i.key === subKey) : undefined;
  const shown = parent?.items ?? items;

  useLayoutEffect(() => {
    if (sheet) return;
    const el = panel.current;
    const a = anchor.current?.getBoundingClientRect();
    if (!el || !a) return;
    anchorTop.current = a.top;
    const { offsetWidth: w, offsetHeight: h } = el;
    const left = Math.max(MARGIN, Math.min(align === 'end' ? a.right - w : a.left, window.innerWidth - w - MARGIN));
    const below = a.bottom + GAP;
    const fits = below + h <= window.innerHeight - MARGIN;
    const top = fits ? below : Math.max(MARGIN, a.top - GAP - h >= MARGIN ? a.top - GAP - h : window.innerHeight - h - MARGIN);
    setPos({ left, top });
  }, [anchor, align, sheet, subKey, shown.length]);

  // El foco entra a la opción elegida o a la primera; al cambiar de nivel, también.
  useEffect(() => {
    const el = panel.current;
    (el?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]') ?? el?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])'))
      ?.focus({ preventScroll: true });
  }, [subKey, sheet]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (sheet) return; // en celular el fondo tapa todo y se cierra con su propio clic
      const target = e.target as Node;
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return;
      onClose(false);
    };
    const onScroll = (e: Event) => {
      if (sheet || (e.target instanceof Node && panel.current?.contains(e.target))) return;
      // El aviso de un scroll anterior puede llegar recién abierto el menú, con el botón ya quieto: ese no cuenta.
      const top = anchor.current?.getBoundingClientRect().top;
      if (top === undefined || anchorTop.current === null || Math.abs(top - anchorTop.current) > 1) onClose(false);
    };
    const onResize = () => { if (!sheet) onClose(false); };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [anchor, onClose, sheet]);

  function onKeyDown(e: React.KeyboardEvent) {
    // Los atajos de la fila o del detalle que está debajo no se enteran de lo que se tipea acá.
    e.stopPropagation();
    const options = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])];
    const at = options.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); options[(i + options.length) % options.length]?.focus(); };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(-1);
    else if (e.key === 'Escape' || (e.key === 'ArrowLeft' && subKey)) {
      e.preventDefault();
      if (subKey) setSubKey(null);
      else onClose(true);
    } else if (e.key === 'ArrowRight') {
      const item = shown[at];
      if (!subKey && item?.items) { e.preventDefault(); setSubKey(item.key); }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onClose(true);
    }
  }

  const options = (
    <>
      {parent && (
        <button type="button" onClick={() => setSubKey(null)} className="pui-option mb-1 font-semibold!">
          <ChevronLeft aria-hidden="true" />
          {parent.label}
        </button>
      )}
      {shown.map((item) => (
        <div key={item.key} role="none">
          {item.separator && <div role="separator" className="pui-menu__sep" />}
          <button
            type="button" role={item.checked === undefined ? 'menuitem' : 'menuitemradio'} disabled={item.disabled} tabIndex={-1}
            aria-checked={item.checked} aria-haspopup={item.items ? 'menu' : undefined}
            className={`pui-option ${item.danger ? 'pui-option--danger' : ''}`}
            onClick={() => {
              if (item.items) { setSubKey(item.key); return; }
              onClose(true);
              item.onSelect?.();
            }}
          >
            {item.icon && <span aria-hidden="true" className="menu-icon">{item.icon}</span>}
            <span className="pui-option__body truncate">{item.label}</span>
            {item.hint && !(sheet && item.hint.length === 1) && <span aria-hidden="true" className="pui-option__end">{item.hint}</span>}
            {item.items && <ChevronRight aria-hidden="true" className="-ml-1.5 text-muted!" />}
          </button>
        </div>
      ))}
    </>
  );
  const name = parent?.label ?? label;

  // Portal: una fila con `overflow: hidden` recortaría el menú.
  return createPortal(
    sheet ? (
      <div className="layer">
        <div className="pui-scrim" onClick={() => onClose(false)} />
        <div ref={panel} role="menu" aria-label={name} onKeyDown={onKeyDown} className="pui-modal">
          <span aria-hidden="true" className="pui-modal__grip" />
          {title && !parent && <p className="truncate px-5 pb-1 pt-4 text-heading"><EmojiText>{title}</EmojiText></p>}
          <div className="pui-modal__body px-2! pt-2!">{options}</div>
        </div>
      </div>
    ) : (
      <div
        ref={panel} role="menu" aria-label={name} onKeyDown={onKeyDown} className="pui-menu menu-float"
        // Mientras se mide va transparente, no con visibility: lo oculto no puede recibir el foco.
        style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, opacity: pos ? undefined : 0 }}
      >
        {options}
      </div>
    ),
    document.body,
  );
}
