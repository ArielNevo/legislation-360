import { useMemo, useState } from 'react';
import { canSeeWorkload } from '../../core/permissions';
import { activeUnits, findExceptions } from '../../core/rules';
import { STATUS } from '../../config/statuses';
import { HBars } from '../charts';
import { Bar, Card, PageHead, StatusBadge } from '../kit';
import { useStore, useTables } from '../store';
import { QuickEdit } from './Items';
import type { LegislativeItem } from '../../core/types';

export default function Drafting() {
  const { me, today } = useStore();
  const t = useTables();
  const hits = useMemo(() => findExceptions(t, today), [t, today]);
  const [edit, setEdit] = useState<LegislativeItem | null>(null);
  const units = activeUnits(t).filter((u) => (me.role === 'drafter' ? u.drafter_id === me.id : true));
  const drafters = t.people.filter((p) => p.role === 'drafter');
  const remaining = units.reduce((a, u) => a + u.pages_total - u.pages_done, 0);
  const total = units.reduce((a, u) => a + u.pages_total, 0);
  const cols = Object.entries(STATUS.drafting);
  return (
    <>
      <PageHead eyebrow="פריטים" title="הבניית חקיקה" lede={`${remaining} עמודים נותרו מתוך ${total}. לוח לפי סטטוס הבניה; עריכה מהירה בכל כרטיס.`} />
      <div className="grid c2">
        <Card title="התקדמות כוללת"><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Bar value={total - remaining} max={total} label="עמודים שהובנו" /><span className="num">{total - remaining}/{total}</span></div>
          <p className="small muted" style={{ marginTop: 8 }}>{units.filter((u) => !u.drafter_id).length} פריטים בלי מבנה משויך · {hits.filter((h) => h.kind === 'pages_behind').length} פריטים עם עמודים רבים מול המועד</p></Card>
        {canSeeWorkload(me.role) && <Card title="עומס מבנים" sub="עמודים שנותרו אצל כל מבנה">
          <HBars rows={drafters.map((d) => ({ label: d.name, value: units.filter((u) => u.drafter_id === d.id).reduce((a, u) => a + u.pages_total - u.pages_done, 0) })).filter((r) => r.value).sort((a, b) => b.value - a.value).slice(0, 8)} unit=" עמ׳" />
        </Card>}
      </div>
      <div className="grid c4">
        {cols.map(([k, def]) => {
          const list = units.filter((u) => u.drafting_status === k);
          return (
            <section key={k} className="card flat" aria-label={`${def.label}: ${list.length}`}>
              <div className="card-h"><h3><StatusBadge domain="drafting" value={k} /></h3><span className="num muted">{list.length}</span></div>
              <ul className="list">{list.map((u) => (
                <li key={u.id}><div className="grow"><a href={`#/item/${u.id}`}>{u.title}</a>
                  <div className="meta" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Bar value={u.pages_done} max={u.pages_total} label="עמודים" /><span className="num">{u.pages_done}/{u.pages_total}</span></div>
                  <div className="meta">{t.people.find((p) => p.id === u.drafter_id)?.name ?? 'אין מבנה'}</div></div>
                  <button className="quiet sm" onClick={() => setEdit(u)} aria-label={`עריכה מהירה: ${u.title}`}>עריכה</button></li>
              ))}</ul>
            </section>
          );
        })}
      </div>
      {edit && <QuickEdit item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
