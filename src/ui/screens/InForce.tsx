import { diagnoseItem, DIAGNOSIS_LABELS, measurementSchedule } from '../../core/rules';
import { INDICATOR_ORDER } from '../../core/types';
import { Card, fmtDate, PageHead, StatusBadge, Term } from '../kit';
import { IndicatorCard } from '../measure';
import { useStore, useTables } from '../store';

export default function InForce() {
  const { today } = useStore();
  const t = useTables();
  const laws = t.legislative_items.filter((i) => i.commencement_date && !i.parent_id);
  return (
    <>
      <PageHead eyebrow="מדידה" title="חוקים שנכנסו לתוקף" lede={<>לכל חוק: נקודות המדידה, מה קרה במדדי הכלי ובמדדי היעד, ו<Term k="diagnosis">האבחנה</Term> שנגזרת מהם. האבחנה מחושבת, והמסקנה הסופית נרשמת בבדיקה בדיעבד.</>} />
      {laws.map((l) => {
        const d = diagnoseItem(t, l);
        const inds = t.indicators.filter((i) => i.item_id === l.id).sort((a, b) => INDICATOR_ORDER.indexOf(a.type) - INDICATOR_ORDER.indexOf(b.type));
        const sched = measurementSchedule(l.commencement_date!, l.expiry_date);
        return (
          <Card key={l.id} id={l.id} title={<a href={`#/item/${l.id}/expost`} style={{ color: 'inherit' }}>{l.title}</a>} aside={<StatusBadge domain="diagnosis" value={d.diagnosis} />}
            sub={<>בתוקף מ-<span className="num">{fmtDate(l.commencement_date)}</span>{l.expiry_date && <> · הוראת שעה, פוקעת ב-<span className="num">{fmtDate(l.expiry_date)}</span></>} · {DIAGNOSIS_LABELS[d.diagnosis]}</>}>
            <div className="chips" style={{ marginBottom: 14 }} aria-label="נקודות מדידה">
              {sched.map((p) => <span key={p.date} className={`badge tone-${p.date < today ? 'done' : 'idle'}`}>{p.label} · <span className="num">{fmtDate(p.date)}</span></span>)}
            </div>
            <div className="grid c2">{inds.map((i) => <IndicatorCard key={i.id} ind={i} commencement={l.commencement_date} compact />)}</div>
          </Card>
        );
      })}
    </>
  );
}
