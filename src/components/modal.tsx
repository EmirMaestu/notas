'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { iconButton } from './ui';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab da la vuelta adentro de `dialog`: el foco nunca pasa a lo que quedó tapado. */
export function trapTab(e: { key: string; shiftKey: boolean; preventDefault: () => void }, dialog: HTMLElement) {
  if (e.key !== 'Tab') return;
  const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (items.length === 0) return e.preventDefault();
  const first = items[0];
  const last = items[items.length - 1];
  if (!dialog.contains(document.activeElement)) {
    e.preventDefault();
    first.focus();
  } else if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/** Diálogos abiertos, del más viejo al más nuevo: solo el de arriba atiende Escape y Tab. */
const openDialogs: symbol[] = [];

/** Diálogo centrado en escritorio y hoja que sube desde abajo en celular. */
export function Modal({
  title, description, titleAdornment, onClose, children, footer, size = 'md', role = 'dialog',
}: {
  title: string;
  /** Una línea bajo el título: qué hace este diálogo. */
  description?: string;
  /** Algo antes del título (p. ej. el punto de color de la lista). */
  titleAdornment?: React.ReactNode;
  onClose: () => void;
  children?: React.ReactNode;
  /** Franja inferior con los botones. */
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  role?: 'dialog' | 'alertdialog';
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropPressed = useRef(false);
  // El elemento que ya tenía el foco al abrir (un `autoFocus` hijo): sobrevive al doble efecto de StrictMode en desarrollo.
  const initialFocus = useRef<HTMLElement | null>(null);
  // Se captura durante el render: un `autoFocus` hijo ya habrá movido el foco cuando corran los efectos.
  const [previous] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)));
  // Siempre la última versión de onClose, sin reinstalar los listeners ni volver a enfocar en cada render.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  // Foco: al abrir entra al diálogo, Tab queda atrapado adentro y al cerrar vuelve a donde estaba.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const token = Symbol('dialog');
    openDialogs.push(token);
    const isTop = () => openDialogs[openDialogs.length - 1] === token;
    if (dialog.contains(document.activeElement)) {
      initialFocus.current = document.activeElement as HTMLElement;
    } else if (initialFocus.current?.isConnected) {
      initialFocus.current.focus();
    } else {
      // Primero lo que hay para completar o decidir; la X queda última aunque esté arriba.
      const body = dialog.querySelector<HTMLElement>('[data-dialog-body]');
      // Un texto largo sin nada para tocar: se enfoca el contenido, así las flechas lo recorren.
      const scroller = body?.parentElement;
      if (body && scroller && !body.querySelector(FOCUSABLE) && scroller.scrollHeight > scroller.clientHeight) {
        scroller.tabIndex = 0;
        scroller.setAttribute('role', 'region');
        scroller.setAttribute('aria-labelledby', titleId);
        initialFocus.current = scroller;
        scroller.focus();
      } else {
        (body?.querySelector<HTMLElement>(FOCUSABLE) ?? dialog.querySelector<HTMLElement>('[data-dialog-footer]')?.querySelector<HTMLElement>(FOCUSABLE)
          ?? dialog.querySelector<HTMLElement>(FOCUSABLE))?.focus();
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return; // hay otro diálogo encima: que lo atienda él
      if (e.key === 'Escape') {
        e.preventDefault();
        return onCloseRef.current();
      }
      trapTab(e, dialog);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(token), 1);
      if (previous?.isConnected) previous.focus();
    };
  }, [previous, titleId]);

  // Bloquea el scroll del fondo mientras el diálogo está abierto.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Portal al body: dentro de la barra lateral (con transform) un `fixed` se posicionaría respecto de ella.
  return createPortal(
    <div className="layer">
      <div
        className="pui-scrim"
        onMouseDown={() => { backdropPressed.current = true; }}
        onClick={() => { if (backdropPressed.current) onClose(); }}
      />
      <div
        ref={dialogRef} role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
        onMouseDown={() => { backdropPressed.current = false; }}
        className={`pui-modal ${size === 'md' ? '' : `pui-modal--${size}`}`}
      >
        <span aria-hidden="true" className="pui-modal__grip" />
        <header className="pui-modal__head">
          <h2 id={titleId} className="pui-modal__title flex items-center gap-2.5">
            {titleAdornment}
            <span className="min-w-0 text-balance [overflow-wrap:anywhere]">{title}</span>
          </h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className={iconButton('md', 'pui-iconbtn--neutral')}>
            <X aria-hidden="true" />
          </button>
        </header>
        <div className="pui-modal__body relative">
          {description && <p id={descriptionId} className={`text-body-lg text-pretty text-soft ${children ? 'mb-5' : ''}`}>{description}</p>}
          {children && <div data-dialog-body>{children}</div>}
        </div>
        {footer && <div data-dialog-footer className="pui-modal__foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
