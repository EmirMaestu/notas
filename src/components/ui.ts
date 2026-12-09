/** Clases del sistema de diseño (Patio). Cada uso agrega alto, padding horizontal y tamaño de letra. */
export const btn = {
  /** Primario: píldora tinta; al pasar, neón con texto tinta. */
  primary:
    'inline-flex items-center justify-center gap-2 rounded-full border border-fg bg-fg font-bold text-bg transition-colors duration-120 hover:bg-neon hover:text-ink disabled:pointer-events-none disabled:opacity-50',
  /** Secundario: píldora con borde tinta. */
  secondary:
    'inline-flex items-center justify-center gap-2 rounded-full border border-fg bg-surface font-semibold text-fg transition-colors duration-120 hover:bg-hover disabled:pointer-events-none disabled:opacity-50',
  /** Peligro lleno (confirmaciones). */
  danger:
    'inline-flex items-center justify-center gap-2 rounded-full bg-danger font-bold text-white transition-[filter] duration-120 hover:brightness-95 disabled:pointer-events-none disabled:opacity-50',
  /** Peligro fantasma («Mandar a la papelera», «Borrar lista»). */
  ghostDanger:
    'inline-flex items-center gap-[7px] rounded-full font-semibold text-danger transition-colors duration-120 hover:bg-danger-bg disabled:pointer-events-none disabled:opacity-50',
  /** Botón de ícono (X, ←, menú). */
  icon:
    'inline-flex shrink-0 items-center justify-center text-muted transition-colors duration-120 hover:bg-hover hover:text-fg',
};

/**
 * Campo de texto/select: borde tinta suave, foco con sombra dura. Agregar alto, fondo y
 * `font-normal` (dentro de un <label> en 600 el input heredaría el peso). Sin color de texto: hereda `--fg`.
 */
export const field =
  'w-full rounded-input border border-line px-3 text-body outline-none transition-[border-color,box-shadow] duration-120 placeholder:text-muted focus:border-fg focus:shadow-[3px_3px_0_var(--shadow-color)] focus-visible:outline-none aria-[invalid=true]:border-danger disabled:bg-hover disabled:opacity-55';

/** Rótulo de sección dentro de paneles: mono, mayúsculas, tracking amplio. */
export const sectionLabel = 'font-mono text-[10px] font-medium uppercase tracking-[.12em] text-muted';

/** Píldora de Ajustes (select, hora): borde tinta, sube 1 px al pasar. Lleva el control nativo encima o adentro. */
export const pill =
  'relative inline-flex h-8 max-w-full items-center gap-1 rounded-full border border-fg pl-3.5 pr-3 text-[13px] transition-[transform,background-color] duration-200 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-translate-y-px hover:bg-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-fg';
