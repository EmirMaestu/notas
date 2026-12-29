'use client';

/** Interruptor: se guarda al tocarlo. Es un checkbox nativo, así que anda con teclado y lectores de pantalla. */
export function Switch({ label, checked, onChange, disabled }: {
  /** Nombre accesible. */
  label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean;
}) {
  return (
    <input
      type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)}
      className="pui-switch"
    />
  );
}
