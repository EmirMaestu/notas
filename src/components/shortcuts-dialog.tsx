'use client';

import { Modal } from './modal';

const GROUPS: [string, [string[], string][]][] = [
  ['En cualquier lado', [
    [['⌘', 'K'], 'Buscar o ir a cualquier vista'],
    [['N'], 'Agregar una tarea'],
    [['?'], 'Ver estos atajos'],
    [['Esc'], 'Cerrar lo que esté abierto'],
  ]],
  ['Sobre una tarea de la lista', [
    [['↑', '↓'], 'Moverse entre tareas'],
    [['Enter'], 'Abrir el detalle'],
    [['Espacio'], 'Completar (o volver a abrir)'],
    [['H'], 'Traer a hoy o sacarla de hoy'],
    [['1', '2', '3', '4'], 'Prioridad alta, media, baja o ninguna'],
    [['E'], 'Editar el título'],
    [['Supr'], 'Mandar a la papelera'],
  ]],
];

/** Ayuda de atajos de teclado (tecla ? o desde Ajustes). */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Atajos de teclado" description="En Windows y Linux, usá Ctrl en lugar de ⌘." onClose={onClose}>
      <div className="flex flex-col gap-6">
        {GROUPS.map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-1 text-label text-soft">{title}</h3>
            <dl>
              {rows.map(([keys, label]) => (
                <div key={label} className="flex min-h-11 items-center justify-between gap-4 border-b border-line last:border-0">
                  <dt className="text-body">{label}</dt>
                  <dd className="flex shrink-0 gap-1">{keys.map((k) => <kbd key={k} className="pui-kbd">{k}</kbd>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section>
          <h3 className="mb-1 text-label text-soft">Al escribir una tarea</h3>
          <p className="text-body text-pretty text-soft">
            La fecha, la prioridad y las etiquetas se entienden solas: <span className="token">mañana</span>, <span className="token">viernes</span>,{' '}
            <span className="token">15/3</span>, <span className="token">!alta</span>, <span className="token">#casa</span>, <span className="token">cada semana</span>.
          </p>
        </section>
      </div>
    </Modal>
  );
}
