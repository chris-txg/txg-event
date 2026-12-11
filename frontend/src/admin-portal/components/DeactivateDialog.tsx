import { ConfirmDialog } from './ConfirmDialog';

export function DeactivateDialog({ name, pending, error, cancel, confirm }: { name: string; pending: boolean; error: Error | null; cancel: () => void; confirm: () => void }) {
  return <ConfirmDialog title={`Deactivate ${name}?`}
    description="The account will no longer be able to sign in. Its profile and related records will be retained. You can activate it again later."
    confirmLabel="Deactivate account" pendingLabel="Deactivating…" pending={pending} error={error} cancel={cancel} confirm={confirm} />;
}
