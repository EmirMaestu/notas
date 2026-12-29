import {
  Bell, CalendarDays, CalendarRange, CircleCheck, Goal, Inbox, LayoutTemplate, ListChecks, Sun, Trash2, UserCheck, type LucideIcon,
} from 'lucide-react';

export interface NavCounts {
  inbox: number;
  today: number;
  review: number;
  notices: number;
  assigned: number;
}

export interface NavEntry {
  href: string;
  label: string;
  icon: LucideIcon;
  count?: keyof NavCounts;
  /** Cómo se lee la cantidad: [una, varias]. */
  unit?: [string, string];
  /** Otras rutas que también lo marcan como activo. */
  match?: string[];
}

/** Las vistas de todos los días: arriba en la barra lateral y (las tres primeras) en la barra de abajo del celular. */
export const MAIN_NAV: NavEntry[] = [
  { href: '/app/today', label: 'Hoy', icon: Sun, count: 'today', unit: ['pendiente', 'pendientes'] },
  { href: '/app/inbox', label: 'Bandeja', icon: Inbox, count: 'inbox', unit: ['pendiente', 'pendientes'] },
  { href: '/app/plan', label: 'Plan', icon: CalendarRange, match: ['/app/timeline', '/app/calendar'] },
  { href: '/app/review', label: 'Revisión', icon: ListChecks, count: 'review', unit: ['para revisar', 'para revisar'] },
  { href: '/app/notices', label: 'Novedades', icon: Bell, count: 'notices', unit: ['sin leer', 'sin leer'] },
];

/** Lo que se usa cada tanto, plegado bajo «Más». */
export const MORE_NAV: NavEntry[] = [
  { href: '/app/assigned', label: 'Asignadas a mí', icon: UserCheck, count: 'assigned', unit: ['pendiente', 'pendientes'] },
  { href: '/app/next7', label: 'Próximos 7 días', icon: CalendarDays },
  { href: '/app/milestones', label: 'Hitos', icon: Goal },
  { href: '/app/templates', label: 'Plantillas', icon: LayoutTemplate },
  { href: '/app/completed', label: 'Completadas', icon: CircleCheck },
  { href: '/app/trash', label: 'Papelera', icon: Trash2 },
];

export function isActive(entry: NavEntry, pathname: string): boolean {
  return pathname === entry.href || Boolean(entry.match?.includes(pathname));
}

export function countLabel(n: number): string {
  return n > 99 ? '99+' : String(n);
}
