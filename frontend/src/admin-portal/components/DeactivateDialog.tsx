import { useEffect, useId, useRef } from 'react';
import s from '../styles/portal.module.css';

export function DeactivateDialog({ name, pending, error, cancel, confirm }: { name: string; pending: boolean; error: Error | null; cancel: () => void; confirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { if (dialog?.open) dialog.close(); }; }, []);
  return <dialog className={s.dialog} ref={ref} aria-labelledby={title} onCancel={event => { event.preventDefault(); if (!pending) cancel(); }}><h2 id={title}>Deactivate {name}?</h2><p>The account will no longer be able to sign in. Its profile and related records will be retained. You can activate it again later.</p>{error && <div className={s.error} role="alert">{error.message}</div>}<div className={s.actions}><button type="button" className={s.dangerButton} disabled={pending} onClick={confirm}>{pending ? 'Deactivating...' : 'Deactivate account'}</button><button type="button" className={s.secondaryButton} disabled={pending} onClick={cancel} autoFocus>Cancel</button></div></dialog>;
}
