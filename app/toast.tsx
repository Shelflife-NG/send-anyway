"use client";
import { createContext, useCallback, useContext, useRef, useState } from "react";

type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastContext = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [drag, setDrag] = useState(0);
  const timer = useRef<number | null>(null);
  const startX = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setDrag(0);
    setToast(null);
  }, []);

  const push = useCallback((text: string, kind: Toast["kind"] = "info") => {
    if (timer.current) window.clearTimeout(timer.current);
    setDrag(0);
    setToast({ id: Date.now() + Math.random(), kind, text });
    timer.current = window.setTimeout(dismiss, 4000);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={push}>
      {children}
      {toast && (
        <div className="toast-stack" role="status" aria-live="polite">
          <button
            key={toast.id}
            type="button"
            className={`toast toast-${toast.kind}`}
            style={{ transform: `translateX(${drag}px)`, opacity: Math.max(0.25, 1 - Math.abs(drag) / 180) }}
            onClick={dismiss}
            onPointerDown={(event) => { startX.current = event.clientX; }}
            onPointerMove={(event) => { if (startX.current !== null) setDrag(event.clientX - startX.current); }}
            onPointerUp={() => { if (Math.abs(drag) > 64) dismiss(); else { setDrag(0); startX.current = null; } }}
            onPointerCancel={() => { setDrag(0); startX.current = null; }}
            aria-label={`${toast.text} Tap to dismiss.`}
          >
            <span>{toast.kind === "ok" ? "✓" : toast.kind === "err" ? "!" : "i"}</span>
            <p>{toast.text}</p>
            <span className="toast-close" aria-hidden="true">×</span>
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
