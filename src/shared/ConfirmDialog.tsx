import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAppLocale } from '../app/AppState';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const locale = useAppLocale();

  const confirm = useCallback<ConfirmFn>((options) => {
    const normalized: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      setPending({ ...normalized, resolve });
    });
  }, []);

  const close = useCallback((accepted: boolean) => {
    setPending((current) => {
      current?.resolve(accepted);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return undefined;
    confirmBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, close]);

  const defaultTitle = locale === 'en' ? 'Confirm action' : locale === 'es' ? 'Confirmar acción' : 'Confirmar ação';
  const defaultCancel = locale === 'en' ? 'Cancel' : locale === 'es' ? 'Cancelar' : 'Cancelar';
  const defaultConfirm = locale === 'en' ? 'Confirm' : locale === 'es' ? 'Confirmar' : 'Confirmar';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending ? (
        <div
          className="confirm-backdrop"
          role="presentation"
          onClick={() => close(false)}
        >
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-desc"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="confirm-dialog-title">{pending.title ?? defaultTitle}</h2>
            <p id="confirm-dialog-desc">{pending.message}</p>
            <div className="confirm-dialog-actions">
              <button type="button" className="ghost-button" onClick={() => close(false)}>
                {pending.cancelLabel ?? defaultCancel}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                className={pending.danger ? 'danger' : 'ok'}
                onClick={() => close(true)}
              >
                {pending.confirmLabel ?? defaultConfirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    return async (options) =>
      window.confirm(typeof options === 'string' ? options : options.message);
  }
  return ctx;
}
