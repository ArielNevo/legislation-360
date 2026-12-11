import { aiEnabled, ENGINE, pendingSuggestions } from '../../core/ai';
import type { AISuggestion } from '../../core/types';
import { Card, Empty, fmtDate, Icon, PageHead, StatusBadge } from '../kit';
import { useStore, useTables, useWrite } from '../store';

const KIND: Record<AISuggestion['kind'], string> = { task_from_note: 'משימה מסיכום דיון', column_mapping: 'מיפוי עמודות', indicator_proposal: 'מדד מוצע', morning_brief: 'תדריך' };

export default function AIQueue() {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const pending = pendingSuggestions(t);
  const decided = t.ai_suggestions.filter((s) => s.status !== 'pending').slice(-10).reverse();
  const title = (id?: string) => t.legislative_items.find((i) => i.id === id)?.title ?? '—';
  const approve = (s: AISuggestion) => write(() => {
    if (s.kind === 'task_from_note') {
      const p = s.payload as { title: string; owner_id?: string; due: string };
      repo.create('tasks', { item_id: s.item_id!, title: p.title, owner_id: p.owner_id ?? me.id, due: p.due, status: 'open', source: 'ai_suggestion' }, me, 'ai_suggestion');
    }
    repo.update('ai_suggestions', s.id, { status: 'approved', decided_by: me.id }, s.version, me);
  }, 'ההצעה אושרה ונכנסה לנתונים');
  const reject = (s: AISuggestion) => write(() => repo.update('ai_suggestions', s.id, { status: 'rejected', decided_by: me.id }, s.version, me), 'ההצעה נדחתה');
  return (
    <>
      <PageHead eyebrow="נתונים" title="הצעות לאישור" lede={<>הצעות של מנוע ההצעות ({ENGINE}). בהדגמה זה מנוע כללים מקומי, דטרמיניסטי, שלא שולח דבר החוצה. שום הצעה לא נכנסת לנתונים בלי אישור של אדם, וכל אישור נרשם ביומן השינויים.</>} />
      {!aiEnabled() && <Card className="flat"><p style={{ margin: 0 }}><Icon name="alert" /> המנוע כבוי במתג ההפסקה (מסך הניהול). הצעות קיימות עדיין ניתנות לאישור או לדחייה.</p></Card>}
      <Card title={`ממתינות (${pending.length})`}>
        {pending.length === 0 ? <Empty title="אין הצעות ממתינות">אפשר ליצור הצעות מסיכום דיון בעמוד <a href="#/intake">קליטת נתונים</a>.</Empty> : (
          <ul className="list">{pending.map((s) => (
            <li key={s.id}>
              <span className="badge tone-info"><Icon name="sparkle" size={14} />{KIND[s.kind]}</span>
              <div className="grow"><b>{String((s.payload as { title?: string }).title ?? s.kind)}</b>
                <div className="meta"><a href={`#/item/${s.item_id}`}>{title(s.item_id)}</a>{(s.payload as { due?: string }).due && <> · עד <span className="num">{fmtDate(String((s.payload as { due?: string }).due))}</span></>}</div>
                <div className="meta">נימוק: {s.rationale}</div></div>
              <div className="row"><button className="sm" onClick={() => approve(s)}>אישור</button><button className="ghost sm" onClick={() => reject(s)}>דחייה</button></div>
            </li>
          ))}</ul>
        )}
      </Card>
      {decided.length > 0 && <Card title="הוחלטו לאחרונה"><ul className="list">{decided.map((s) => (
        <li key={s.id}><StatusBadge domain="task" value={s.status === 'approved' ? 'done' : 'blocked'} label={s.status === 'approved' ? 'אושרה' : 'נדחתה'} /><div className="grow">{String((s.payload as { title?: string }).title ?? s.kind)}<div className="meta">{t.people.find((p) => p.id === s.decided_by)?.name}</div></div></li>
      ))}</ul></Card>}
    </>
  );
}
