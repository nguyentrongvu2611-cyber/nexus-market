import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const ToastContext = createContext(null);

let idCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type, message, details) => {
      const id = ++idCounter;
      setToasts((prev) => [...prev, { id, type, message, details }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss]
  );

  const api = useMemo(
    () => ({
      success: (msg) => push('success', msg),
      error: (msg, details) => push('error', msg, details),
      info: (msg) => push('info', msg),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed top-4 right-4 z-[300] flex flex-col gap-2 max-w-md">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="alert"
            className={`rounded-xl shadow-lg px-4 py-3 text-sm border backdrop-blur-sm transition-all ${
              t.type === 'error'
                ? 'bg-red-50/95 border-red-200 text-red-800'
                : t.type === 'success'
                ? 'bg-emerald-50/95 border-emerald-200 text-emerald-800'
                : 'bg-blue-50/95 border-blue-200 text-blue-800'
            }`}
          >
            <div className="flex justify-between gap-3">
              <span className="font-medium">{t.message}</span>
              <button
                onClick={() => dismiss(t.id)}
                className="opacity-60 hover:opacity-100 font-bold"
              >
                ×
              </button>
            </div>
            {t.details && (
              <div className="mt-1 text-xs opacity-80 font-mono break-all">
                {typeof t.details === 'string'
                  ? t.details
                  : JSON.stringify(t.details)}
              </div>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}