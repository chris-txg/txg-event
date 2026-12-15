import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, Eye, KeyRound, Pencil, UserRoundCheck, UserRoundX } from 'lucide-react';
import { resourceEditUrl, resourceUrl } from '../config';
import type { ResourceKey, ResourceRow } from '../types';
import s from '../styles/portal.module.css';

const enabledMenuItems = '[role="menuitem"]:not(:disabled)';

export function RowActionsMenu({ name, disabled, children }: {
  name: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const close = () => menu.current?.hidePopover();
  function place() {
    const anchor = trigger.current?.getBoundingClientRect();
    if (!anchor) return;
    const width = 200, height = menu.current?.scrollHeight || 180;
    const below = anchor.bottom + 6;
    setPosition({ left: Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8)), top: Math.max(8, below + height > window.innerHeight ? anchor.top - height - 6 : below) });
  }
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.type === 'scroll' && event.target instanceof Node && menu.current?.contains(event.target)) return;
      menu.current?.hidePopover();
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => { window.removeEventListener('scroll', dismiss, true); window.removeEventListener('resize', dismiss); };
  }, [open]);
  return <>
    <button ref={trigger} type="button" className={s.actionsTrigger} disabled={disabled} aria-label={`Actions for ${name}`} aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id}
      onClick={() => { focusLast.current = false; place(); }}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); focusLast.current = event.key === 'ArrowUp'; place(); menu.current?.showPopover(); } }}>Actions<ChevronDown size={14} /></button>
    <div ref={menu} id={id} popover="auto" role="menu" aria-label={`Actions for ${name}`} className={s.actionMenu} style={position}
      onToggle={event => { const expanded = event.newState === 'open'; setOpen(expanded); if (expanded) { place(); const items = menu.current?.querySelectorAll<HTMLElement>(enabledMenuItems); if (items?.length) items[focusLast.current ? items.length - 1 : 0].focus({ preventScroll: true }); } }}
      onClickCapture={event => { if (event.target instanceof Element && event.target.closest(enabledMenuItems)) close(); }}
      onKeyDown={event => {
        if (event.key === 'Tab') { close(); return; }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const items = Array.from(menu.current?.querySelectorAll<HTMLElement>(enabledMenuItems) ?? []);
        const current = items.indexOf(document.activeElement as HTMLElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
        items[next]?.focus();
      }}>
      {children}
    </div>
  </>;
}

export function RowActions({ resource, row, pending, changeStatus }: {
  resource: ResourceKey;
  row: ResourceRow;
  pending: boolean;
  changeStatus: (active: boolean) => void;
}) {
  const nextActive = !row.is_active;
  const StatusIcon = nextActive ? UserRoundCheck : UserRoundX;
  return <RowActionsMenu name={row.name}>
    <Link role="menuitem" tabIndex={-1} href={resourceUrl(resource, row.id)}><Eye size={15} />View</Link>
    {row.editable && <><Link role="menuitem" tabIndex={-1} href={resourceEditUrl(resource, row.id)}><Pencil size={15} />Edit</Link><Link role="menuitem" tabIndex={-1} href={`${resourceUrl(resource, row.id)}/password`}><KeyRound size={15} />Change password</Link></>}
    {row.editable && (
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className={row.is_active ? s.actionMenuDanger : undefined}
        disabled={pending || !row.can_change_status}
        onClick={() => changeStatus(nextActive)}
      >
        <StatusIcon size={15} aria-hidden="true" />
        {nextActive ? 'Active' : 'Inactive'}
      </button>
    )}
  </RowActionsMenu>;
}
