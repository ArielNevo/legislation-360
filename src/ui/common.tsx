import type { ReactNode } from 'react';
import { tone } from './labels';

export const Badge = ({ s, label }: { s: string; label: string }) => (
  <span className={`badge ${tone(s)}`}>{label}</span>
);

export const Section = ({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) => (
  <section className="panel">
    <header className="panel-h"><h2>{title}</h2>{aside}</header>
    {children}
  </section>
);

export function nav(path: string) {
  location.hash = path;
}

export const ItemLink = ({ id, title }: { id: string; title: string }) => (
  <a href={`#/item/${id}`} className="link">{title}</a>
);
