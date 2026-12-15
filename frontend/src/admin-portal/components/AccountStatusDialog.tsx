import { ConfirmDialog } from './ConfirmDialog';

export function AccountStatusDialog({ name, active, pending, error, cancel, confirm }: {
  name: string;
  active: boolean;
  pending: boolean;
  error: Error | null;
  cancel: () => void;
  confirm: () => void;
}) {
  return <ConfirmDialog
    title={`${active ? 'Activate' : 'Deactivate'} ${name}?`}
    description={active
      ? 'This will allow the account holder to sign in again.'
      : 'This will block sign-in for the account. Its profile and related records will be retained.'}
    confirmLabel={active ? 'Activate account' : 'Deactivate account'}
    pendingLabel={active ? 'Activating…' : 'Deactivating…'}
    pending={pending}
    error={error}
    cancel={cancel}
    confirm={confirm}
    destructive={!active}
  />;
}
