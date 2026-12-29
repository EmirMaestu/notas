const ROWS: [string, number][] = [['62%', 36], ['45%', 50], ['72%', 28], ['54%', 44], ['38%', 36]];
const BONE = 'pui-skel';

export function TaskListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando tareas" className="flex flex-col pt-6">
      <div className={`${BONE} mb-3 ml-3 h-4! w-28`} />
      {ROWS.map(([width, end], i) => (
        <div key={i} className="flex h-14 items-center gap-3 px-3">
          <span className={`${BONE} h-[22px]! w-[22px] shrink-0 rounded-full!`} />
          <span className={`${BONE} h-3.5! flex-1`} style={{ maxWidth: width }} />
          <span className={`${BONE} ml-auto h-3.5! shrink-0`} style={{ width: end }} />
        </div>
      ))}
    </div>
  );
}

/** Columna de lista mientras carga una vista (título, agregado rápido y filas). */
export function WorkspaceSkeleton() {
  return (
    <div className="h-full overflow-hidden">
      <div className="mx-auto w-full max-w-[880px] px-4 pt-20 lg:px-10 lg:pt-9">
        <div className="pui-skel pui-skel--title w-40!" />
        <div className={`${BONE} mt-3 h-4! w-56`} />
        <div className="pui-skel mt-6 h-13! rounded-card! max-lg:hidden" />
        <TaskListSkeleton />
      </div>
    </div>
  );
}
