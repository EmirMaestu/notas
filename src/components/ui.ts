/**
 * Clases del kit de Patio (src/patio-ui) que más se repiten.
 * Los componentes las piden por nombre: el aspecto se cambia en un solo lugar.
 */
export type ButtonVariant =
  /** Acción principal de la vista: verde lima. Una sola por pantalla. */
  | 'primary'
  /** Acción que acompaña: fondo bruma. */
  | 'secondary'
  /** Con borde: la pareja de la principal (Cancelar). */
  | 'outline'
  /** Neutro, para barras y filas. */
  | 'neutral'
  /** Sin fondo hasta pasar el mouse. */
  | 'ghost'
  /** Confirmar algo que borra. */
  | 'danger'
  /** Ofrecer algo que borra, sin gritar. */
  | 'danger-soft';
export type ControlSize = 'sm' | 'md' | 'lg';

const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(' ');

export function button(variant: ButtonVariant = 'secondary', size: ControlSize = 'md', extra = ''): string {
  return join('pui-btn', `pui-btn--${variant}`, size !== 'md' && `pui-btn--${size}`, extra);
}

/** Botón redondo de un solo ícono: siempre con `aria-label`. */
export function iconButton(size: ControlSize = 'md', extra = ''): string {
  return join('pui-iconbtn', size !== 'md' && `pui-iconbtn--${size}`, extra);
}

/** Campo de texto o fecha a lo ancho. */
export const field = 'pui-input';
/** Lista desplegable a lo ancho. */
export const selectField = 'pui-input pui-select';
/** Etiqueta arriba del campo. */
export const fieldLabel = 'flex flex-col gap-1.5 text-label text-fg';
/** Texto de ayuda bajo un campo o un título. */
export const hintText = 'text-caption text-muted';
