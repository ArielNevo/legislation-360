import { useState } from 'react';
import { KEY_DATES } from '../../config/settings';
import { activeUnits, addDays, daysBetween } from '../../core/rules';
import { Card, fmtDate, PageHead } from '../kit';
import { useStore, useTables } from '../store';

const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];

export default function Timeline() {
  const { today } = useStore();
  const t = useTables();
  const [onlySlipped, setOnlySlipped] = useState(false);
  const start = '2026-11-01', end = '2027-03-15';
  const span = daysBetween(start, end);
  const pos = (d: string) => `${Math.max(0, Math.min(100, (daysBetween(start, d) / span) * 100))}%`;
  const units = activeUnits(t).filter((u) => !onlySlipped || t.milestones.some((m) => m.item_id === u.id && m.planned_current > m.planned_original && !m.actual));
  const months: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 32).slice(0, 8) + '01') months.push(d);
  return (
    <>
      <PageHead eyebrow="פריטים" title="לוח זמנים" lede={<>אבני הדרך של כל פריט מול היום ומול {KEY_DATES.tabling.label} (<span className="num">{fmtDate(KEY_DATES.tabling.date)}</span>). מעוין מקווקו = המועד המקורי של אבן דרך שנדחתה.</>} />
      <div className="toolbar"><button className="chip" aria-pressed={onlySlipped} onClick={() => setOnlySlipped((s) => !s)}>רק פריטים עם דחייה</button><span className="muted small">{units.length} פריטים</span></div>
      <Card>
        <div style={{ overflowX: 'auto' }}>
          <div className="gantt" role="table" aria-label="לוח זמנים של אבני דרך">
            <div className="g-head" role="row"><div className="g-name" role="columnheader">פריט</div>
              <div className="g-months" role="columnheader" aria-label="חודשים">{months.map((m) => <span key={m} style={{ insetInlineStart: pos(m) }}>{MONTHS[Number(m.slice(5, 7)) - 1]} {m.slice(2, 4)}</span>)}</div></div>
            {units.map((u) => {
              const ms = t.milestones.filter((m) => m.item_id === u.id);
              const first = ms.map((m) => m.planned_current).sort()[0] ?? start;
              const last = ms.map((m) => m.planned_current).sort().at(-1) ?? start;
              return (
                <div className="g-row" role="row" key={u.id}>
                  <div className="g-name" role="rowheader"><a href={`#/item/${u.id}/milestones`} title={u.title}>{u.title}</a></div>
                  <div className="g-lane" role="cell">
                    <div className="g-bar" style={{ insetInlineStart: pos(first), width: `calc(${pos(last)} - ${pos(first)})` }} />
                    {ms.map((m) => {
                      const slipped = m.planned_current > m.planned_original && !m.actual;
                      const label = `${m.label}: ${m.actual ? `הושלם ${fmtDate(m.actual)}` : `מתוכנן ${fmtDate(m.planned_current)}`}${slipped ? ` (במקור ${fmtDate(m.planned_original)})` : ''}`;
                      return (
                        <span key={m.id}>
                          {slipped && <span className="g-ghost" style={{ insetInlineStart: pos(m.planned_original) }} aria-hidden />}
                          <span className={`g-ms${m.actual ? ' done' : slipped ? ' slipped' : ''}`} style={{ insetInlineStart: pos(m.actual ?? m.planned_current) }} role="img" aria-label={label} title={label} tabIndex={0} />
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div className="g-row" aria-hidden style={{ border: 0, position: 'absolute', inset: 0, pointerEvents: 'none' }}>
              <div />
              <div style={{ position: 'relative' }}>
                <div className="g-today" style={{ insetInlineStart: pos(today) }} />
                <div className="g-key" style={{ insetInlineStart: pos(KEY_DATES.tabling.date) }} />
              </div>
            </div>
          </div>
        </div>
        <div className="legend">
          <span><i style={{ borderColor: 'var(--signal)' }} />היום (<span className="num">{fmtDate(today)}</span>)</span>
          <span><i style={{ borderColor: 'var(--ink)', borderTopStyle: 'dashed' }} />{KEY_DATES.tabling.label}</span>
          <span>◆ ירוק: הושלם · ◆ אדום: נדחה · ◇ מקווקו: המועד המקורי</span>
        </div>
      </Card>
    </>
  );
}
