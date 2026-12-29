import { Clock } from 'lucide-react';

const createdDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

function formatCreationDate(date: Date) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const createdDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const daysAgo = (today - createdDay) / 86_400_000;

  if (daysAgo === 0) return 'Today';
  if (daysAgo === 1) return 'Yesterday';
  if (daysAgo > 1 && daysAgo < 7) return `${daysAgo} days ago`;
  return createdDate.format(date);
}

export function EventCreatedDate({ createdAt }: { createdAt?: string | null }) {
  if (!createdAt) return null;

  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;

  return (
    <p className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-burgundy px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Created <time dateTime={createdAt} title={createdDate.format(date)}>
        {formatCreationDate(date)}
      </time></span>
    </p>
  );
}
