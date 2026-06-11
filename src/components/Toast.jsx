import { createContext, useCallback, useContext, useState } from "react";

// Quiet confirmations: a small, non-blocking acknowledgement — never a full screen.
const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);

  const show = useCallback((message) => {
    setToast({ message, id: Date.now() });
    setTimeout(() => setToast(null), 2200);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div className="fixed left-1/2 bottom-24 z-50 -translate-x-1/2">
          <div className="rounded-full bg-ink px-4 py-2 text-sm text-paper shadow-lg">
            {toast.message}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
