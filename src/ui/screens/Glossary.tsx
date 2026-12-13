import { useEffect, useState } from 'react';
import { GLOSSARY } from '../../config/glossary';
import { Card, PageHead } from '../kit';

export default function Glossary() {
  const [q, setQ] = useState('');
  const groups = ['הליך', 'החלטות', 'תפקידים', 'מדידה', 'מערכת'] as const;
  useEffect(() => {
    const id = location.hash.split('#')[2];
    if (id) requestAnimationFrame(() => document.getElementById(`g-${id}`)?.scrollIntoView({ block: 'center' }));
  }, []);
  const entries = Object.entries(GLOSSARY).filter(([, g]) => !q || g.term.includes(q) || g.def.includes(q));
  return (
    <>
      <PageHead eyebrow="עזרה" title="מילון מונחים" lede="כל מונח עם קו מנוקד במערכת מוסבר כאן. הגדרה שעוד לא אושרה מסומנת TODO: לאשר." />
      <div className="toolbar"><label className="sr-only" htmlFor="gq">חיפוש מונח</label><input id="gq" type="search" placeholder="חיפוש מונח" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="grid c2">
        {groups.map((gr) => {
          const list = entries.filter(([, g]) => g.group === gr);
          if (!list.length) return null;
          return (
            <Card key={gr} title={gr}>
              <dl style={{ margin: 0 }}>{list.map(([k, g]) => (
                <div key={k} id={`g-${k}`} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                  <dt style={{ fontFamily: 'var(--serif)', fontWeight: 700, fontSize: 18 }}>{g.term}{g.todo && <span className="badge tone-late" style={{ marginInlineStart: 8 }}>TODO: לאשר</span>}</dt>
                  <dd style={{ margin: '4px 0 0' }}>{g.def}</dd>
                </div>
              ))}</dl>
            </Card>
          );
        })}
      </div>
    </>
  );
}
