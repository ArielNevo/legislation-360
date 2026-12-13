import { useMemo } from 'react';
import { ROLE_LABELS, canApproveGate } from '../../core/permissions';
import { activeUnits, daysBetween, EXCEPTION_ACTION, EXCEPTION_LABELS, findExceptions } from '../../core/rules';
import { THRESHOLDS } from '../../config/settings';
import { pendingSuggestions } from '../../core/ai';
import { currentStage, rounds } from '../../core/decisions';
import { cardStatus } from '../../core/anchors';
import { DECISION_SLA } from '../../config/decisions';
import type { LegislativeItem, Person } from '../../core/types';
import type { Repository } from '../../core/repository';
import { Card, daysText, Empty, fmtDate, Icon, ItemLink, PageHead, SeverityTag, StatusBadge, Term } from '../kit';
import { useStore, useTables, useWrite } from '../store';

/** Confirm "the information is current" for a set of items (one audited change per item + a confirmation row). */
export function confirmItems(repo: Repository, me: Person, items: LegislativeItem[], today: string) {
  for (const it of items) {
    const cur = repo.get('legislative_items', it.id)!;
    repo.update('legislative_items', it.id, { last_confirmed: today }, cur.version, me);
    repo.create('confirmations', { item_id: it.id, person_id: me.id, date: today }, me);
  }
}

const TASK_GROUPS = [
  { key: 'overdue', label: 'באיחור' }, { key: 'today', label: 'היום' }, { key: 'week', label: 'השבוע' }, { key: 'later', label: 'בהמשך' },
] as const;
const taskGroup = (due: string, today: string) => {
  const d = daysBetween(today, due);
  return d < 0 ? 'overdue' : d === 0 ? 'today' : d <= THRESHOLDS.weekDays ? 'week' : 'later';
};

export function MyWork() {
  const { me, today, repo, log } = useStore();
  const t = useTables();
  const write = useWrite();
  const hits = useMemo(() => findExceptions(t, today), [t, today]);
  const mine = hits.filter((h) => h.owner_id === me.id);
  const units = activeUnits(t);
  const myItems = units.filter((i) => i.lead_referent_id === me.id || i.drafter_id === me.id);
  const unconfirmed = myItems.filter((i) => i.last_confirmed !== today);
  const tasks = t.tasks.filter((k) => k.owner_id === me.id && k.status !== 'done').sort((a, b) => a.due.localeCompare(b.due));
  const item = (id: string) => t.legislative_items.find((i) => i.id === id);
  const gatesToReview = canApproveGate(me) ? t.measurement_gates.filter((g) => g.state === 'submitted') : [];
  const myDecisions = t.decisions.filter((d) => !d.deleted_at && d.referent_id === me.id && currentStage(d) === 'distributed')
    .map((d) => ({ d, r: rounds(d, today).at(-1)! })).filter((x) => x.r && !x.r.responded).sort((a, b) => a.r.due.localeCompare(b.r.due));
  const cardsTodo = me.role === 'measurement_lead' ? t.decisions.filter((d) => !d.deleted_at && cardStatus(t.anchor_cards.find((c) => c.decision_id === d.id && !c.deleted_at)).state !== 'complete').length : 0;
  const aiPending = me.role === 'measurement_lead' || me.role === 'arrangements_lead' || me.role === 'admin' ? pendingSuggestions(t).length : 0;

  return (
    <>
      <PageHead eyebrow={ROLE_LABELS[me.role]} title={`העבודה של ${me.name.split(' ')[0]}`}
        lede={`${mine.length} חריגים אצלך · ${tasks.length} משימות פתוחות · ${unconfirmed.length} פריטים לאשרור היום`} />

      {myDecisions.length > 0 && (
        <Card id="my-decisions" title="החלטות שהופצו אליך להערות" sub={`סבב ראשון: ${DECISION_SLA.round1Days} ימים למענה, סבבים הבאים: ${DECISION_SLA.round2Days} ימים (ימים קלנדריים)`} aside={<a className="btn ghost sm" href="#/decisions?scope=mine">לכל ההחלטות שלי</a>}>
          <ul className="list">
            {myDecisions.map(({ d, r }) => (
              <li key={d.id}>
                <StatusBadge domain="sla" value={r.status} label={r.daysLeft! < 0 ? `באיחור של ${daysText(-r.daysLeft!)}` : r.daysLeft === 0 ? 'המענה היום' : r.daysLeft === 1 ? 'נותר יום אחד' : `נותרו ${daysText(r.daysLeft!)}`} />
                <div className="grow"><a href={`#/decision/${d.id}`}>{d.number}. {d.title}</a><div className="meta">סבב {r.n} · הופץ {fmtDate(r.distributed)} · מועד מענה {fmtDate(r.due)}</div></div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {cardsTodo > 0 && (
        <Card id="my-cards" title="כרטיסי מדידה לטיפול" sub={`${cardsTodo} החלטות בחוברת עדיין בלי כרטיס שלם`} aside={<a className="btn ghost sm" href="#/cards">לכרטיסי המדידה</a>}>
          <p className="small muted">ברשימה מופיע לכל החלטה הצעד הבא: פתיחת כרטיס, הגדרת מדדים או כרטיס הסבר לציון אדום.</p>
        </Card>
      )}

      {myItems.length > 0 && (
        <Card id="confirm" title={<><Term k="confirm">אשרור</Term> יומי</>} sub="סמנו שהמידע בפריטים שלכם עדכני. אפשר לבטל מיד מההודעה."
          aside={unconfirmed.length > 0 && <button onClick={() => write(() => { confirmItems(repo, me, unconfirmed, today); log('mine', 'confirm', String(unconfirmed.length)); }, `אושררו ${unconfirmed.length} פריטים`)}><Icon name="check" />אשרור כל {unconfirmed.length} הפריטים</button>}>
          <ul className="list">
            {myItems.map((it) => (
              <li key={it.id}>
                <StatusBadge domain="confirm" value={it.last_confirmed === today ? 'today' : 'stale'} label={it.last_confirmed === today ? 'אושרר היום' : `אושרר ב-${fmtDate(it.last_confirmed)}`} />
                <div className="grow"><ItemLink id={it.id} title={it.title} /><div className="meta">{it.lead_referent_id === me.id ? 'רפרנט מוביל' : 'מבנה'} · <StatusBadge domain="coordination" value={it.coordination_status} /></div></div>
                {it.last_confirmed !== today && <button className="ghost sm" onClick={() => write(() => { confirmItems(repo, me, [it], today); log('mine', 'confirm', '1'); }, 'הפריט אושרר')}>אשרור</button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid c2">
        <Card id="exceptions" title="חריגים אצלי" sub="ממוינים לפי חומרה ואז לפי ותק">
          {mine.length === 0 ? <Empty title="אין חריגים אצלך">יום שקט. אפשר לעבור על הפריטים שלך או על התיאומים.</Empty> : (
            <ul className="list">
              {mine.slice(0, 20).map((h, i) => (
                <li key={i}>
                  <SeverityTag s={h.severity} />
                  <div className="grow">
                    <a href={`#/item/${h.item_id}/${h.anchor}`} onClick={() => log('mine', 'exception_open', `${h.kind}:${h.item_id}`)}>{item(h.item_id)?.title}</a>
                    <div className="meta">{EXCEPTION_LABELS[h.kind]}{h.detail ? ` · ${h.detail}` : ''} · מאז <span className="num">{fmtDate(h.since)}</span></div>
                    <div className="meta"><b>לפעולה:</b> {EXCEPTION_ACTION[h.kind]}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {mine.length > 20 && <p className="muted small">ועוד {mine.length - 20} חריגים — ראו ב<a href="#/items">כל הפריטים</a>.</p>}
        </Card>

        <Card id="tasks" title="המשימות שלי">
          {tasks.length === 0 ? <Empty title="אין משימות פתוחות" /> : TASK_GROUPS.map((g) => {
            const group = tasks.filter((k) => taskGroup(k.due, today) === g.key);
            return group.length === 0 ? null : (
            <section key={g.key} aria-label={g.label}>
            <h3 className="small" style={{ margin: '10px 0 4px' }}>{g.label} <span className="num muted">({group.length})</span></h3>
            <ul className="list">
              {group.map((k) => (
                <li key={k.id}>
                  <StatusBadge domain="task" value={k.due < today ? 'overdue' : k.status} label={k.due < today ? 'באיחור' : undefined} />
                  <div className="grow">
                    <div>{k.title}</div>
                    <div className="meta"><ItemLink id={k.item_id} title={item(k.item_id)?.title ?? ''} anchor="tasks" /> · עד <span className="num">{fmtDate(k.due)}</span>{k.blocks_milestone_id && <> · <b>חוסמת אבן דרך</b></>}</div>
                  </div>
                  <button className="ghost sm" onClick={() => write(() => { repo.update('tasks', k.id, { status: 'done' }, k.version, me); log('mine', 'exception_closed', `${k.blocks_milestone_id ? 'task_blocking_overdue' : 'task_overdue'}:${k.item_id}`); }, 'המשימה סומנה כבוצעה')}><Icon name="check" size={16} />בוצעה</button>
                </li>
              ))}
            </ul>
            </section>
            );
          })}
        </Card>

        {gatesToReview.length > 0 && (
          <Card id="gates" title="שערי מדידה שממתינים לאישורך" aside={<a href="#/effectiveness">לכל השערים</a>}>
            <ul className="list">
              {gatesToReview.map((g) => (
                <li key={g.id}><StatusBadge domain="gate" value={g.state} /><div className="grow"><ItemLink id={g.item_id} title={item(g.item_id)?.title ?? ''} anchor="gates" /><div className="meta">שער {g.gate}</div></div></li>
              ))}
            </ul>
          </Card>
        )}
        {aiPending > 0 && (
          <Card title="הצעות שממתינות לאישור" aside={<a href="#/ai">לתור ההצעות</a>}>
            <p style={{ margin: 0 }}>{aiPending} הצעות של מנוע הכללים (משימות מסיכומי דיון, מדדים מוצעים). שום הצעה לא נכנסת לנתונים בלי אישור.</p>
          </Card>
        )}
      </div>
    </>
  );
}
