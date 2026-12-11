import { useMemo } from 'react';
import { computeAll, METRICS } from '../../config/metrics';
import { Card, PageHead } from '../kit';
import { useStore, useTables } from '../store';

const DIR = { up: 'עלייה טובה', down: 'ירידה טובה', neutral: 'ניטרלי' };

export default function Metrics() {
  const { today } = useStore();
  const t = useTables();
  const vals = useMemo(() => computeAll(t, today), [t, today]);
  return (
    <>
      <PageHead eyebrow="עזרה" title="מילון מדדים" lede="כל מספר בלוח הבקרה מוגדר כאן: מה הוא סופר, הנוסחה, הכיוון הרצוי, מי אחראי ומתי מתעדכן. הערכים מחושבים עכשיו מהנתונים." />
      <div className="grid c2">
        {METRICS.map((m) => (
          <Card key={m.id} id={`m-${m.id}`} title={m.name} aside={<span className="num" style={{ fontSize: 22, fontFamily: 'var(--serif)', fontWeight: 900 }}>{vals[m.id].display ?? vals[m.id].value}{m.unit === '%' && !vals[m.id].display ? '%' : ''}</span>}>
            <p>{m.definition}</p>
            <dl className="kv small">
              <dt>נוסחה</dt><dd><code className="mono" style={{ direction: 'ltr' }}>{m.formula}</code></dd>
              <dt>יחידה</dt><dd>{m.unit}</dd>
              <dt>כיוון</dt><dd>{DIR[m.good]}</dd>
              <dt>אחראי</dt><dd>{m.owner}</dd>
              <dt>תדירות</dt><dd>{m.frequency}</dd>
              <dt>פריטים מאחורי המספר</dt><dd>{vals[m.id].ids.length ? <a href={`#/items?scope=all`}>{vals[m.id].ids.length} פריטים</a> : '—'}</dd>
            </dl>
          </Card>
        ))}
      </div>
    </>
  );
}
