import { redirect } from 'next/navigation';

/** El calendario ahora es Plan en modo semana. */
export default function CalendarPage() {
  redirect('/app/plan?m=semana');
}
