import { redirect } from 'next/navigation';

/** La línea de tiempo ahora es Plan (4 semanas). */
export default function TimelinePage() {
  redirect('/app/plan');
}
