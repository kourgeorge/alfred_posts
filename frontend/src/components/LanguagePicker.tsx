import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { Icon } from './icons.js';
import { languages, locale, t } from '../i18n/i18n.js';
import type { Language } from '../i18n/i18n.js';

export function LanguagePicker({ onChange, onOpen, disabled = false }: { onChange: (language: Language) => void; onOpen?: () => void; disabled?: boolean }): ReactElement {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = locale();
  const label = t('Interface language');

  // Close when the click or focus moves outside the picker.
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('click', outside);
    document.addEventListener('focusin', outside);
    return () => { document.removeEventListener('click', outside); document.removeEventListener('focusin', outside); };
  }, [open]);

  const options = (): HTMLButtonElement[] => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
  const openMenu = (edge?: 'first' | 'last') => {
    if (disabled) return;
    onOpen?.();
    setOpen(true);
    // The menu is hidden until the next render, so wait for it before moving focus.
    setTimeout(() => {
      const list = options();
      (edge === 'first' ? list[0] : edge === 'last' ? list.at(-1) : list.find(o => o.getAttribute('aria-checked') === 'true'))?.focus({ preventScroll: true });
    }, 0);
  };
  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };

  const onKey = (event: KeyboardEvent) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); openMenu(event.key === 'ArrowDown' ? 'first' : 'last'); }
      return;
    }
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key === 'Tab') { close(); return; }
    const list = options();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = ({ ArrowDown: (index + 1) % list.length, ArrowUp: (index - 1 + list.length) % list.length, Home: 0, End: list.length - 1 } as Record<string, number>)[event.key];
    if (next !== undefined) { event.preventDefault(); list[next]?.focus({ preventScroll: true }); }
  };

  return (
    <div className="language-picker" ref={root} onKeyDown={onKey}>
      <button type="button" id="ui-language" ref={trigger} className="language-trigger" data-language="" value={current} disabled={disabled}
        aria-label={`${label}: ${languages[current]}`} aria-haspopup="menu" aria-expanded={open} aria-controls="language-menu"
        onClick={() => open ? close() : openMenu()}>
        <Icon name="globe" /><span className="language-current" lang={current} dir="auto">{languages[current]}</span>
        <span className="language-code" aria-hidden="true">{current.toUpperCase()}</span><Icon name="chevron" className="language-chevron" />
      </button>
      <div id="language-menu" className="language-menu" role="menu" aria-label={label} hidden={!open}>
        <p className="language-menu-label" aria-hidden="true">{label}</p>
        {(Object.entries(languages) as [Language, string][]).map(([code, name]) => (
          <button key={code} type="button" className="language-option" role="menuitemradio" aria-checked={code === current} tabIndex={-1}
            data-language-choice={code} onClick={() => { close(); if (code !== current) onChange(code); }}>
            <span lang={code} dir="auto">{name}</span><Icon name="check" />
          </button>
        ))}
      </div>
    </div>
  );
}
