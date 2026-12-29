'use client';

import { CircleAlert, CircleCheck, Sparkles, Trash2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { EmojiText } from './icons';

/** ok: salió bien · trash: fue a la papelera · ai: lo hizo una IA · error: no se pudo. */
export type ToastTone = 'ok' | 'trash' | 'ai' | 'error';

export interface ToastInput {
  tone: ToastTone;
  message: string;
  action?: { label: string; onClick: () => void };
  /** ms; por defecto 4 s, 6 s si ofrece algo para hacer y 8 s si es un error. */
  duration?: number;
}

interface ToastState extends ToastInput {
  id: number;
}

const ICONS = { ok: CircleCheck, trash: Trash2, ai: Sparkles, error: CircleAlert } as const;

const ToastContext = createContext<(toast: ToastInput) => void>(() => {});

/** Muestra un aviso (reemplaza al que hubiera). */
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const nextId = useRef(0);
  const show = useCallback((input: ToastInput) => setToast({ ...input, id: ++nextId.current }), []);
  const dismiss = useCallback(() => setToast(null), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="pui-toaster">
        {toast && <Toast key={toast.id} toast={toast} onDone={dismiss} />}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  const duration = toast.duration ?? (toast.tone === 'error' ? 8000 : toast.action ? 6000 : 4000);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(duration);

  useEffect(() => {
    if (paused) return;
    const startedAt = Date.now();
    const timer = setTimeout(onDone, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - startedAt;
    };
  }, [paused, onDone]);

  const Icon = ICONS[toast.tone];
  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      className={`pui-toast ${toast.tone === 'error' ? 'pui-toast--danger' : ''}`}
    >
      <Icon aria-hidden="true" />
      <span className="pui-toast__text line-clamp-3 py-0! [margin-block:.25rem]"><EmojiText>{toast.message}</EmojiText></span>
      {toast.action && (
        <button type="button" onClick={() => { toast.action!.onClick(); onDone(); }} className="pui-toast__action">
          {toast.action.label}
        </button>
      )}
      <button type="button" onClick={onDone} aria-label="Cerrar aviso" className="pui-iconbtn pui-iconbtn--sm toast-close">
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
