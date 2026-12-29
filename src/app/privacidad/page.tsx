import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { button } from '@/components/ui';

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
    <main className="mx-auto w-full max-w-[680px] px-4 pb-20 pt-6 sm:px-6 sm:pt-12">
      <Link href="/login" className={button('ghost', 'sm', '-ml-3')}>
        <ArrowLeft aria-hidden="true" />
        Volver a Notas
      </Link>
      <h1 className="pui-title pui-title--screen mt-6">Política de privacidad</h1>
      <p className="mt-2 text-body-lg text-soft">Notas es un gestor de tareas. Última actualización: 26 de diciembre de 2026.</p>
      <div className="mt-10 flex flex-col gap-10">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h2 className="text-title">{section.title}</h2>
            <ul className="mt-3 flex list-disc flex-col gap-2.5 pl-5 text-body-lg text-pretty text-soft marker:text-accent">
              {section.items.map((item) => <li key={item} className="pl-1">{item}</li>)}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
