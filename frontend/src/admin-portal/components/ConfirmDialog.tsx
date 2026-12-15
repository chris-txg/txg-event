import { useEffect, useId, useRef } from 'react';
import s from '../styles/portal.module.css';

export function ConfirmDialog({ title, description, confirmLabel, pendingLabel, pending, error, cancel, confirm, destructive = true }: {
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  error: Error | null;
  cancel: () => void;
  confirm: () => void;
  destructive?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return <dialog className={s.dialog} ref={ref} aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); if (!pending) cancel(); }}>
    <h2 id={titleId}>{title}</h2>
    <p id={descriptionId}>{description}</p>
    {error && <div className={s.error} role="alert">{error.message}</div>}
    <div className={s.actions}>
      <button type="button" className={destructive ? s.dangerButton : s.primaryButton} disabled={pending} onClick={confirm}>{pending ? pendingLabel : confirmLabel}</button>
      <button type="button" className={s.secondaryButton} disabled={pending} onClick={cancel} autoFocus>Cancel</button>
    </div>
  </dialog>;
}
