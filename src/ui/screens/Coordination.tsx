import { useState } from 'react';
import { activeUnits } from '../../core/rules';
import type { LegislativeItem } from '../../core/types';
import { HBars } from '../charts';
import { Card, Drawer, Empty, fmtDate, PageHead, StatusBadge, Term } from '../kit';
import { useStore, useTables } from '../store';
import { hashParams } from './Items';

export default function Coordination() {
  const { today } = useStore();
  const t = useTables();
  const [party, setParty] = useState(hashParams().get('party') ?? '');
  const [onlyBlocks, setOnlyBlocks] = useState(false);
  const [panel, setPanel] = useState<LegislativeItem | null>(null);
  const units = activeUnits(t);
  const ids = new Set(units.map((u) => u.id));
  const crs = t.coordination_requests.filter((c) => ids.has(c.item_id) || t.legislative_items.find((i) => i.id === c.item_id && !i.commencement_date));
  const isBlock = (c: (typeof crs)[number]) => c.role === 'approver' && (c.status === 'objects' || c.status === 'no_response');
  const parties = [...new Set(crs.map((c) => c.party))].sort();
  const summary = parties.map((p) => {
    const mine = crs.filter((c) => c.party === p);
    return { party: p, total: mine.length, objects: mine.filter((c) => c.status === 'objects').length, noresp: mine.filter((c) => c.status === 'no_response').length, agreed: mine.filter((c) => c.status === 'agreed').length };
  }).sort((a, b) => b.objects + b.noresp - (a.objects + a.noresp));
  const items = t.legislative_items.filter((i) => !i.commencement_date && crs.some((c) => c.item_id === i.id && (!party || c.party === party) && (!onlyBlocks || isBlock(c))));
  const dns = t.decisions_needed.filter((d) => !d.resolution).sort((a, b) => a.due.localeCompare(b.due));
  const title = (id: string) => t.legislative_items.find((i) => i.id === id)?.title ?? id;

  return (
    <>
      <PageHead eyebrow="היום" title="תיאומים" lede={<>מי מאשר, מי מתנגד ומי לא הגיב. <Term k="approver">גורם מאשר</Term> שמתנגד או לא מגיב חוסם את הפריט.</>} />
      <div className="grid c2">
        <Card title="לפי גורם" sub="מתנגד · לא הגיב · מסכים">
          <HBars rows={summary.slice(0, 8).map((s) => ({ label: s.party, value: s.objects + s.noresp, tone: s.objects ? 'critical' as const : 'late' as const, note: `${s.objects} מתנגד · ${s.noresp} לא הגיב · ${s.agreed} מסכים`, href: `#/coordination?party=${encodeURIComponent(s.party)}` }))} />
        </Card>
        <Card title={<Term k="decision_needed">ממתינים להכרעה</Term>} sub={`${dns.length} מחלוקות פתוחות · הוותיקות קודם`}>
          {dns.length === 0 ? <Empty title="אין מחלוקות פתוחות" /> : (
            <ul className="list">{dns.slice(0, 8).map((d) => (
              <li key={d.id}>{d.due < today ? <StatusBadge domain="task" value="blocked" label="עבר המועד" /> : <StatusBadge domain="task" value="open" label="ממתין" />}
                <div className="grow"><a href={`#/item/${d.item_id}/coordination`}>{title(d.item_id)}</a><div className="meta">{d.issue} · עד <span className="num">{fmtDate(d.due)}</span></div></div></li>
            ))}</ul>
          )}
        </Card>
      </div>
      <div className="toolbar">
        <label className="sr-only" htmlFor="party">גורם</label>
        <select id="party" value={party} onChange={(e) => setParty(e.target.value)}><option value="">כל הגורמים</option>{parties.map((p) => <option key={p}>{p}</option>)}</select>
        <button className="chip" aria-pressed={onlyBlocks} onClick={() => setOnlyBlocks((b) => !b)}>רק חסימות של גורם מאשר</button>
        <span className="muted small" aria-live="polite">{items.length} פריטים</span>
      </div>
      <div className="table-wrap">
        <table className="t stack">
          <thead><tr><th scope="col">פריט</th><th scope="col">מאשרים</th><th scope="col">חסימות</th><th scope="col">תיאום</th><th scope="col"><span className="sr-only">פרטים</span></th></tr></thead>
          <tbody>{items.map((i) => {
            const mine = crs.filter((c) => c.item_id === i.id);
            const blocks = mine.filter(isBlock);
            return (
              <tr key={i.id}>
                <td className="title-cell"><a href={`#/item/${i.id}/coordination`}>{i.title}</a></td>
                <td data-label="מאשרים">{mine.filter((c) => c.role === 'approver').map((c) => c.party).join(', ') || '—'}</td>
                <td data-label="חסימות">{blocks.length ? blocks.map((c) => <div key={c.id}><StatusBadge domain="cr_status" value={c.status} label={`${c.party}: ${c.status === 'objects' ? 'מתנגד' : 'לא הגיב'}`} /></div>) : <span className="muted">אין</span>}</td>
                <td data-label="תיאום"><StatusBadge domain="coordination" value={i.coordination_status} /></td>
                <td><button className="quiet sm" onClick={() => setPanel(i)}>כל הגורמים</button></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {panel && (
        <Drawer title={panel.title} onClose={() => setPanel(null)}>
          <ul className="list">{crs.filter((c) => c.item_id === panel.id).map((c) => (
            <li key={c.id}><StatusBadge domain="cr_status" value={c.status} /><div className="grow"><div>{c.party} · <StatusBadge domain="cr_role" value={c.role} /></div>{c.position && <div className="meta">{c.position}</div>}</div></li>
          ))}</ul>
          <a className="btn ghost" href={`#/item/${panel.id}/coordination`}>לדף הפריט</a>
        </Drawer>
      )}
    </>
  );
}
