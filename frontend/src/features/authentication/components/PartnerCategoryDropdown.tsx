import { useEffect, useId, useRef, useState, type RefCallback } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { PartnerCategory } from '@/features/authentication/types/auth.types';

type Props = {
  categories: PartnerCategory[];
  categoryLabel: string;
  value: string[];
  onChange: (value: string[]) => void;
  labelledBy: string;
  describedBy?: string;
  name?: string;
  inputRef?: RefCallback<HTMLInputElement>;
  onBlur?: () => void;
  invalid?: boolean;
};

export function PartnerCategoryDropdown({
  categories, categoryLabel, value, onChange, labelledBy, describedBy, name, inputRef, onBlur, invalid = false,
}: Props) {
  const optionsId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdown = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const selected = categories.filter(category => value.includes(category.id));
  const query = search.trim().toLowerCase();
  const visible = categories.filter(category => category.name.toLowerCase().includes(query));

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !dropdown.current?.contains(event.target)) {
        setOpen(false);
        setSearch('');
      }
    }

    document.addEventListener('pointerdown', handleOutsideClick);
    return () => document.removeEventListener('pointerdown', handleOutsideClick);
  }, [open]);

  function closeDropdown() {
    setOpen(false);
    setSearch('');
    searchInput.current?.focus();
  }

  return <div ref={dropdown} className="space-y-2"
    onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      onBlur?.();
      if (event.relatedTarget) {
        setOpen(false);
        setSearch('');
      }
    }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      closeDropdown();
    }}>
    <div className="relative">
      <div data-invalid={invalid}
        className="flex min-h-11 items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 text-[#421827] focus-within:outline-2 focus-within:outline-[#762D46] data-[invalid=true]:border-rose-500">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-stone-500" />
        <input
          type="search"
          name={name}
          ref={element => { searchInput.current = element; inputRef?.(element); }}
          aria-labelledby={labelledBy}
          aria-controls={optionsId}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          placeholder={`Search ${categoryLabel}`}
          value={search}
          onClick={() => setOpen(true)}
          onChange={event => { setSearch(event.target.value); setOpen(true); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'ArrowDown')) return;
            event.preventDefault();
            setOpen(true);
          }}
          className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none sm:text-sm"
        />
        <span aria-live="polite" className="shrink-0 text-xs text-stone-600">
          {selected.length > 0 && `${selected.length} selected`}
        </span>
        <button
          type="button"
          aria-label={`${open ? 'Hide' : 'Show'} ${categoryLabel}`}
          aria-expanded={open}
          aria-controls={optionsId}
          onClick={() => { if (open) closeDropdown(); else setOpen(true); }}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg hover:bg-[#F4E5EA] focus-visible:outline-2 focus-visible:outline-[#762D46]"
        >
          <ChevronDown aria-hidden="true" className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <div id={optionsId} hidden={!open}
        className="mt-1 rounded-xl border border-stone-200 bg-white shadow-lg sm:absolute sm:inset-x-0 sm:top-full sm:z-20">
        <div className="max-h-48 space-y-1 overflow-y-auto overscroll-contain p-2 [scrollbar-color:var(--brand-burgundy)_var(--brand-blush)] [scrollbar-width:thin]">
          {visible.map(category => <label key={category.id}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-[#421827] hover:bg-[#FBF7F8] focus-within:bg-[#FBF7F8] has-checked:bg-[#F4E5EA]">
            <input
              type="checkbox"
              checked={value.includes(category.id)}
              onChange={event => onChange(event.currentTarget.checked
                ? [...value, category.id]
                : value.filter(id => id !== category.id))}
              className="h-4 w-4 shrink-0 accent-[#762D46]"
            />
            {category.name}
          </label>)}
          {!visible.length && <p role="status" className="px-2 py-3 text-sm text-stone-600">No {categoryLabel} match your search.</p>}
        </div>
        <div className="flex justify-end border-t border-stone-100 p-2">
          <Button type="button" size="sm" onClick={closeDropdown}>Done</Button>
        </div>
      </div>
    </div>
    {selected.length > 0 && <ul aria-label={`Selected ${categoryLabel}`} className="flex flex-wrap gap-2">
      {selected.map(category => <li key={category.id}>
        <button
          type="button"
          aria-label={`Remove ${category.name}`}
          onClick={() => {
            onChange(value.filter(id => id !== category.id));
            searchInput.current?.focus();
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#F4E5EA] px-3 py-1 text-left text-xs font-medium text-[#421827] hover:bg-[#EAD0D9] focus-visible:outline-2 focus-visible:outline-[#762D46]"
        >
          {category.name}
          <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        </button>
      </li>)}
    </ul>}
  </div>;
}
