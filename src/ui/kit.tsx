// Shared UI primitives. Statuses always render as icon + word via statusDef (never colour alone).
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { statusDef, type IconName, type StatusDomain } from '../config/statuses';
import { GLOSSARY } from '../config/glossary';
import type { Severity } from '../config/settings';

/* ---------- icons: 24-grid, 1.75 stroke ---------- */
const PATHS: Record<string, string> = {
  block: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.6 5.6l12.8 12.8',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  dots: 'M6 12h.01M12 12h.01M18 12h.01',
  check: 'M5 12.5 10 17 19 7',
  circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z',
  info: 'M12 11v6M12 7.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  alert: 'M12 9v4M12 16.5h.01M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z',
  arrow: 'M15 6l-6 6 6 6',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  minus: 'M6 12h12',
  return: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  home: 'M4 11 12 4l8 7M6 9.5V20h12V9.5',
  inbox: 'M4 13h4l2 3h4l2-3h4M5 5h14l1 8v6H4v-6l1-8Z',
  filter: 'M4 6h16M7 12h10M10 18h4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  pen: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  calendar: 'M4 7h16v13H4zM4 11h16M8 3v4M16 3v4',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  gavel: 'M14 4l6 6M11 7l6 6M8 10l6-6M5 21l7-7M3 21h8',
  book: 'M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4V4ZM5 16a4 4 0 0 1 4-4h10',
  ruler: 'M3 17 17 3l4 4L7 21l-4-4ZM7 13l2 2M10 10l2 2M13 7l2 2',
  wand: 'M5 19 15 9M14 4v2M19 9h2M17.5 5.5 19 4M10 4l.5 1.5M19 14l1.5.5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM19 12l2-1-1-3-2 .2-1.3-1.3L17 5l-3-1-1 2h-2L10 4 7 5l.3 2L6 8.2 4 8l-1 3 2 1v0l-2 1 1 3 2-.2 1.3 1.3L7 19l3 1 1-2h2l1 2 3-1-.3-2 1.3-1.3 2 .2 1-3-2-1Z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6',
  x: 'M6 6l12 12M18 6 6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  play: 'M8 5v14l11-7L8 5Z',
  sort: 'M8 10l4-4 4 4M8 14l4 4 4-4',
  up: 'M8 14l4-4 4 4', down: 'M8 10l4 4 4-4',
  chat: 'M4 5h16v11H9l-5 4V5Z',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6l1-7Z',
};
export type AnyIcon = IconName | keyof typeof PATHS;
export const Icon = ({ name, size = 18, label }: { name: AnyIcon; size?: number; label?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
    <path d={PATHS[name] ?? PATHS.circle} />
  </svg>
);

export const Logo = ({ lg }: { lg?: boolean }) => <span className={`logo-tiles${lg ? ' lg' : ''}`} aria-hidden><i /><i /><i /><i /></span>;

/* ---------- status ---------- */
export function StatusBadge({ domain, value, label }: { domain: StatusDomain; value: string | undefined; label?: string }) {
  const d = statusDef(domain, value);
  return <span className={`badge tone-${d.tone}`}><Icon name={d.icon} size={14} />{label ?? d.label}</span>;
}
const SEV_LABEL: Record<Severity | 'none', string> = { critical: 'קריטי', warning: 'אזהרה', info: 'לידיעה', none: 'תקין' };
export const SeverityTag = ({ s }: { s: Severity | 'none' }) => <StatusBadge domain="severity" value={s} label={SEV_LABEL[s]} />;
export const sevLabel = (s: Severity | 'none') => SEV_LABEL[s];

/* ---------- glossary term ---------- */
export function Term({ k, children }: { k: string; children?: ReactNode }) {
  const g = GLOSSARY[k];
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', close); document.addEventListener('pointerdown', close);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close); };
  }, [open]);
  if (!g) return <>{children}</>;
  return (
    <span className="term" ref={ref} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="term-btn" aria-expanded={open} aria-describedby={open ? id : undefined} onClick={() => setOpen((o) => !o)}>
        {children ?? g.term}
      </button>
      {open && <span role="tooltip" id={id} className="term-pop"><b>{g.term}</b>{g.def}{g.todo && <><br /><em>הגדרה בטיוטה, ממתינה לאישור</em></>} <a href={`#/glossary#${k}`}>במילון</a></span>}
    </span>
  );
}

/* ---------- layout ---------- */
export function PageHead({ eyebrow, title, lede, children }: { eyebrow?: string; title: string; lede?: ReactNode; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · Legislation 360`; }, [title]);
  return (
    <header className="page-h rise">
      <div style={{ flex: 1, minWidth: 260 }}>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 id="page-title" tabIndex={-1}>{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
      {children && <div className="row">{children}</div>}
    </header>
  );
}
export function Card({ title, sub, aside, children, id, className = '' }: { title?: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <section className={`card ${className}`} id={id} aria-labelledby={title && id ? `${id}-h` : undefined}>
      {(title || aside) && <div className="card-h">{title && <h2 id={id ? `${id}-h` : undefined}>{title}</h2>}{aside}{sub && <div className="sub">{sub}</div>}</div>}
      {children}
    </section>
  );
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><b>{title}</b>{children}</div>;

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: [T, string][]; value: T; onChange: (t: T) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, a, input')?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('keydown', k); prev?.focus(); };
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer rise" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="drawer-h"><h2>{title}</h2><button className="ghost icon-only" onClick={onClose} aria-label="סגירה"><Icon name="x" /></button></div>
        <div className="drawer-b">{children}</div>
      </div>
    </>
  );
}

/** Modal dialog with a form. Replaces window.prompt for reasons and inputs. */
export function Modal({ title, onClose, onSubmit, submitLabel = 'שמירה', children, danger }: {
  title: string; onClose: () => void; onSubmit: () => void | boolean; submitLabel?: string; children: ReactNode; danger?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal?.();
    return () => { d.close?.(); if (opener?.isConnected) opener.focus(); else document.getElementById('page-title')?.focus(); };
  }, []);
  return (
    <dialog className="modal" ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-labelledby="modal-title">
      <form className="modal-b" onSubmit={(e) => { e.preventDefault(); if (onSubmit() !== false) onClose(); }}>
        <h2 id="modal-title">{title}</h2>
        {children}
        <div className="row end">
          <button type="button" className="ghost" onClick={onClose}>ביטול</button>
          <button type="submit" className={danger ? 'danger' : ''}>{submitLabel}</button>
        </div>
      </form>
    </dialog>
  );
}

export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className={`field${error ? ' err' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
      {error && <span className="errmsg" role="alert">{error}</span>}
    </label>
  );
}

/* ---------- formatting ---------- */
export const fmtDate = (d?: string) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '—');
export const fmtNum = (n: number | undefined, digits = 0) => (n === undefined || !Number.isFinite(n) ? '—' : n.toLocaleString('he-IL', { maximumFractionDigits: digits }));
/** Hebrew number agreement for days: "יום אחד", "יומיים", "5 ימים". */
export const daysText = (n: number) => (n === 1 ? 'יום אחד' : n === 2 ? 'יומיים' : `${n} ימים`);
export const workDaysText = (n: number) => (n === 0 ? 'באותו יום' : n === 1 ? 'יום עבודה אחד' : n === 2 ? 'שני ימי עבודה' : `${n} ימי עבודה`);
export const daysHe = (n: number) => (n === 1 || n === 2 ? <>{daysText(n)}</> : <><span className="num">{n}</span> ימים</>);
export const Num = ({ children }: { children: ReactNode }) => <span className="num">{children}</span>;
export const ItemLink = ({ id, title, anchor }: { id: string; title: string; anchor?: string }) => (
  <a href={`#/item/${id}${anchor ? `/${anchor}` : ''}`}>{title}</a>
);
export const Bar = ({ value, max, label }: { value: number; max: number; label: string }) => (
  <div className="bar" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}><i style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>
);

export function downloadFile(name: string, content: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' + content : content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const toCSV = (rows: (string | number | undefined)[][]) =>
  // Formula-injection guard: a text cell starting with = + - @ (or tab / CR) is prefixed with ' so spreadsheets show it as text.
  rows.map((r) => r.map((c) => { const raw = String(c ?? ''); const s = typeof c === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
