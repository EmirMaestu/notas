/** Estado vacío: qué va a aparecer acá y, si hay algo para hacer, el botón. */
export function EmptyState({
  icon, title, children, action, className = '',
}: {
  /** Ícono de lucide. */
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`pui-empty animate-fade-in ${className}`}>
      <span aria-hidden="true" className="pui-empty__icon">{icon}</span>
      <h2 className="pui-empty__title">{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className="pui-empty__actions">{action}</div>}
    </div>
  );
}

/** Aviso corto de «nada por acá» dentro de una sección chica. */
export function EmptyNote({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <p className={`rounded-card bg-sunken px-4 py-3.5 text-body text-soft ${className}`}>{children}</p>;
}
