import { redirect } from 'next/navigation';
import { safeRedirect } from '@/lib/safe-redirect';

/** El alta es parte del ingreso con Google; la ruta queda por los enlaces viejos. */
export default async function RegistroPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  redirect(next ? `/login?next=${encodeURIComponent(safeRedirect(next))}` : '/login');
}
