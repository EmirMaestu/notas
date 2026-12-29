/** El ícono de Notas: la tilde del kit de Patio (src/patio-ui/iconos.json) en su baldosa bosque. Decorativo: el nombre va al lado. */
export function BrandMark({ size = 36, lime = false }: { size?: number; /** Baldosa lima, para fondos bosque. */ lime?: boolean }) {
  return (
    <span aria-hidden="true" className={`pui-appmark ${lime ? 'pui-appmark--lime' : ''}`} style={{ '--_s': `${size}px` } as React.CSSProperties}>
      <svg viewBox="0 0 48 48" fill="currentColor"><path d={MARK} /></svg>
    </span>
  );
}

const MARK = 'M16.27 22.28L20.64 26.65L31.54 13.82Q33.84 11.12 36.54 13.42Q37.89 14.57 37.99 15.82Q38.09 17.07 36.95 18.42L23.55 34.17Q23.46 34.28 23.36 34.38Q20.85 36.89 18.34 34.38L11.25 27.29Q8.75 24.79 11.25 22.28Q12.51 21.03 13.76 21.03Q15.01 21.03 16.27 22.28Z';
