/** Único estado vacío: una línea mono dentro de un recuadro punteado, sin botón ni ilustración. */
export function EmptyLine({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`meta-10 grid min-h-11 animate-fade-in place-items-center border border-dashed border-line px-4 py-3 text-center leading-[1.5] text-muted ${className}`}>
      {children}
    </p>
  );
}
