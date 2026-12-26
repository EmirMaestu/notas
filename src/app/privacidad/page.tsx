import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Privacidad · Notas' };

// Página pública que Google exige para publicar el ingreso. Si cambia qué se guarda o a quién se manda, actualizarla.
const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: 'Qué guardamos',
    items: [
      'De Google, solo tu nombre, tu email y el identificador de tu cuenta. No pedimos acceso a tu correo, tu calendario ni tus archivos, y nunca vemos tu contraseña de Google.',
      'Lo que cargás en Notas: listas, tareas, comentarios, etiquetas y tus preferencias.',
      'Si activás los avisos, los datos que tu navegador da para poder enviártelos.',
    ],
  },
  {
    title: 'Para qué lo usamos',
    items: [
      'Para que puedas entrar, ver tus tareas en cualquier dispositivo y recibir los avisos que elijas.',
      'No vendemos tus datos, no mostramos publicidad y no usamos herramientas de seguimiento.',
      'Las cookies son solo las necesarias para mantener tu sesión y recordar el tema claro u oscuro. Tu dirección IP se usa para limitar los intentos de ingreso.',
    ],
  },
  {
    title: 'Con quién se comparte',
    items: [
      'Con las personas que invites a una lista: ven sus tareas, tu nombre y tu email.',
      'Con las aplicaciones de IA que vos conectes: pueden leer y modificar tus tareas hasta que las desconectes en Configuración.',
      'Si usás «Desglosar con IA», el texto de esa tarea puede enviarse a Anthropic para armar la propuesta.',
      'Los avisos pasan por el servicio de notificaciones de tu navegador.',
    ],
  },
  {
    title: 'Cuánto tiempo y cómo borrarlo',
    items: [
      'Tus datos se guardan mientras tengas la cuenta. Las tareas que mandás a la papelera se borran a los 30 días.',
      'Hacemos copias de seguridad diarias, que se conservan alrededor de 14 días.',
      'Para pedir una copia de tus datos o que borremos tu cuenta, escribí al correo de contacto que muestra Google al entrar con tu cuenta (tocá «Notas» en esa pantalla).',
    ],
  },
];

export default function PrivacidadPage() {
  return (
    <main className="flex min-h-dvh justify-center bg-sidebar p-4 sm:py-10">
      <article className="flex h-fit w-full max-w-[640px] flex-col gap-6 rounded-dialog border border-line bg-surface p-6 sm:p-8">
        <Link href="/login" className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
          <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
          Volver a Notas
        </Link>
        <div>
          <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em]">Política de privacidad</h1>
          <p className="mt-1 text-body-sm text-muted">Notas es un gestor de tareas. Última actualización: 26 de diciembre de 2026.</p>
        </div>
        {SECTIONS.map((section) => (
          <section key={section.title} className="flex flex-col gap-2">
            <h2 className="text-[15px] font-bold">{section.title}</h2>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-[1.55] text-pretty">
              {section.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        ))}
      </article>
    </main>
  );
}
