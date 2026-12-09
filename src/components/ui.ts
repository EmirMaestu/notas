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
