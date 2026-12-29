import { avatarTone, initials } from '@/lib/initials';

/**
 * Círculo con las iniciales y un tono estable por persona (hash del id → 1 de 6).
 * Decorativo: quien lo usa agrega el texto accesible. `ring` lo separa del fondo en una pila.
 */
export function Avatar({
  person, size = 24, ring = false,
}: { person: { id?: string; name: string; email: string }; size?: number; ring?: boolean }) {
  return (
    <span
      title={person.name || person.email} aria-hidden="true"
      className="pui-avatar" data-tint={avatarTone(person.id ?? person.email)}
      style={{ '--_s': `${size}px`, boxShadow: ring ? '0 0 0 2px var(--bg)' : undefined } as React.CSSProperties}
    >
      {initials(person)}
    </span>
  );
}
