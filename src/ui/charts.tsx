// Lightweight SVG charts (no chart library). Every chart: labelled axes with nice ticks, keyboard-reachable
// tooltips, a legend that uses line style as well as colour, and a data table fallback.
import { useId, useState, type ReactNode } from 'react';
import { isMissing, type Indicator, type IndicatorTarget, type Observation } from '../core/types';
import { measurementYear, targetsFor } from '../core/rules';
import { fmtNum } from './kit';

export interface Series { label: string; color: string; values: (number | undefined)[]; dash?: string; width?: number; dots?: boolean; pointLabels?: 'above' | 'below' }
export interface RefLine { label: string; value: number; color: string; dash?: string }

function niceTicks(min: number, max: number, count = 5) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

export function LineChart({ x, series, refs = [], unit = '', height = 260, title, xTitle, desc, markX }: {
  x: string[]; series: Series[]; refs?: RefLine[]; unit?: string; height?: number; title: string; xTitle?: string; desc?: string; markX?: { index: number; label: string };
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, L = 56, R = 18, T = 22, B = xTitle ? 48 : 34;
  const vals = [...series.flatMap((s) => s.values.filter((v): v is number => v !== undefined)), ...refs.map((r) => r.value)];
  const ticks = niceTicks(Math.min(...vals, vals.length ? Infinity : 0), Math.max(...vals, vals.length ? -Infinity : 1));
  const y0 = ticks[0], y1 = ticks.at(-1)!;
  const px = (i: number) => L + (x.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (x.length - 1));
  const py = (v: number) => T + (H - T - B) * (1 - (v - y0) / (y1 - y0 || 1));
  const fmt = (v: number) => `${fmtNum(v, 1)}${unit && unit.length <= 2 ? unit : ''}`;
  const step = Math.ceil(x.length / 8);
  return (
    <figure style={{ margin: 0, position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}-t ${id}-d`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          let best = 0; x.forEach((_, i) => { if (Math.abs(px(i) - rel) < Math.abs(px(best) - rel)) best = i; });
          setHover(best);
        }}>
        <title id={`${id}-t`}>{title}</title>
        <desc id={`${id}-d`}>{desc ?? `${series.map((s) => s.label).join(', ')} לאורך ${x.length} נקודות`}</desc>
        <g className="grid">{ticks.map((v) => <line key={v} x1={L} x2={W - R} y1={py(v)} y2={py(v)} />)}</g>
        <g>{ticks.map((v) => <text key={v} x={L - 8} y={py(v) + 4} textAnchor="end" className="num">{fmtNum(v, 1)}</text>)}</g>
        {unit && <text x={L - 8} y={T - 8} textAnchor="end">{unit}</text>}
        <g>{x.map((l, i) => (i % step === 0 || i === x.length - 1) && <text key={i} x={px(i)} y={H - B + 18} textAnchor="middle">{l}</text>)}</g>
        {xTitle && <text x={(W + L) / 2} y={H - 6} textAnchor="middle">{xTitle}</text>}
        {markX && <g><line x1={px(markX.index)} x2={px(markX.index)} y1={T} y2={H - B} stroke="var(--signal)" strokeWidth={2} /><text x={px(markX.index)} y={T - 6} textAnchor="middle" style={{ fill: 'var(--signal-2)' }}>{markX.label}</text></g>}
        {refs.map((r) => (
          <g key={r.label}>
            <line x1={L} x2={W - R} y1={py(r.value)} y2={py(r.value)} stroke={r.color} strokeWidth={2} strokeDasharray={r.dash ?? '10 5'} />
            <text x={W - R} y={py(r.value) - 6} textAnchor="end" style={{ fill: r.color, fontWeight: 600 }}>{r.label}</text>
          </g>
        ))}
        {series.map((s) => {
          const pts = s.values.map((v, i) => (v === undefined ? null : [px(i), py(v)] as const)).filter(Boolean) as [number, number][];
          return (
            <g key={s.label}>
              <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.5} strokeDasharray={s.dash} strokeLinejoin="round" />
              {s.dots !== false && s.values.map((v, i) => v !== undefined && (
                <g key={i}>
                  <circle cx={px(i)} cy={py(v)} r={hover === i ? 6 : 4} fill={s.color} />
                  {s.pointLabels && <text x={px(i)} y={py(v) + (s.pointLabels === 'above' ? -10 : 18)} textAnchor="middle" style={{ fill: s.color, fontSize: 11 }} className="num">{fmtNum(v, 1)}</text>}
                </g>
              ))}
            </g>
          );
        })}
        {hover !== null && <line x1={px(hover)} x2={px(hover)} y1={T} y2={H - B} stroke="var(--line-2)" />}
        {/* keyboard: one focusable target per x */}
        {x.map((l, i) => (
          <rect key={i} x={px(i) - 10} y={T} width={20} height={H - T - B} fill="transparent" tabIndex={0} role="img"
            aria-label={`${l}: ${series.map((s) => `${s.label} ${s.values[i] === undefined ? 'אין נתון' : fmt(s.values[i]!)}`).join(', ')}`}
            onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
        ))}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ insetInlineStart: `${Math.min(70, Math.max(5, 100 - (px(hover) / W) * 100))}%`, top: 8 }} aria-hidden>
          <b>{x[hover]}</b>
          {series.map((s) => <div key={s.label}><span style={{ color: s.color === 'var(--ink)' ? '#fff' : s.color, filter: 'brightness(1.6)' }}>●</span> {s.label}: <span className="num">{s.values[hover] === undefined ? '—' : fmt(s.values[hover]!)}</span></div>)}
          {refs.map((r) => <div key={r.label}>{r.label}</div>)}
        </div>
      )}
      <figcaption className="legend">
        {series.map((s) => <span key={s.label}><i style={{ borderColor: s.color, borderTopStyle: s.dash ? 'dashed' : 'solid' }} />{s.label}</span>)}
        {refs.map((r) => <span key={r.label}><i style={{ borderColor: r.color, borderTopStyle: 'dashed' }} />{r.label}</span>)}
      </figcaption>
      <details className="data-table">
        <summary>הצגת הנתונים כטבלה</summary>
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table className="t"><thead><tr><th scope="col">נקודה</th>{series.map((s) => <th key={s.label} scope="col">{s.label}</th>)}</tr></thead>
            <tbody>{x.map((l, i) => <tr key={i}><th scope="row">{l}</th>{series.map((s) => <td key={s.label} className="num">{s.values[i] === undefined ? '—' : fmtNum(s.values[i], 1)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/**
 * Scenario chart per the CDO measurement concept: three lines in every chart —
 * success (dark green, solid + dots), failure (dark red, dashed + dots), target (orange wide-dashed horizontal),
 * plus actual observations when the law is in force. Caption: Baseline | target | failure.
 */
export function ScenarioChart({ ind, targets, obs = [], commencement }: { ind: Indicator; targets: IndicatorTarget[]; obs?: Observation[]; commencement?: string }) {
  const tg = targetsFor(ind, targets);
  const base = isMissing(ind.baseline) ? undefined : (ind.baseline as number);
  const finalTarget = tg.at(-1)?.target;
  const actual: (number | undefined)[] = [base, undefined, undefined, undefined, undefined];
  if (commencement) for (const o of obs.filter((o) => o.indicator_id === ind.id && !o.deleted_at)) {
    const y = measurementYear(commencement, o.date); // same year mapping as the diagnosis
    actual[y] = o.value;
  }
  const hasActual = actual.slice(1).some((v) => v !== undefined);
  const series: Series[] = [
    { label: 'תרחיש הצלחה', color: 'var(--success-line)', values: [base, ...tg.map((x) => x.success)], pointLabels: 'above' },
    { label: 'תרחיש כישלון', color: 'var(--failure-line)', dash: '7 5', values: [base, ...tg.map((x) => x.failure)], pointLabels: 'below' },
  ];
  if (hasActual) series.push({ label: 'בפועל', color: 'var(--ink)', values: actual, width: 3 });
  const unitShort = ind.unit === '%' ? '%' : '';
  return (
    <div>
      <LineChart title={`תרחישים: ${ind.name}`} x={['Baseline', 'שנה 1', 'שנה 2', 'שנה 3', 'שנה 4']} series={series}
        refs={finalTarget !== undefined ? [{ label: `קו יעד: ${fmtNum(finalTarget, 1)}${unitShort}`, value: finalTarget, color: 'var(--target-line)', dash: '12 5' }] : []}
        unit={ind.unit} height={250} />
      <p className="caption">
        Baseline: {base === undefined ? 'יש למדוד (קווי התרחיש מעוגנים זמנית ביעד שנה 1 — הנחה; יש לאמת אחרי מדידת הבסיס)' : `${fmtNum(base, 1)} ${ind.unit}`} | יעד: {finalTarget === undefined ? '—' : `${fmtNum(finalTarget, 1)} ${ind.unit}`} | כישלון: {tg.at(-1)?.failure === undefined ? '—' : `${fmtNum(tg.at(-1)!.failure, 1)} ${ind.unit}`}
        {' · '}{ind.higher_is_better ? 'כיוון רצוי: עלייה' : 'כיוון רצוי: ירידה'}
      </p>
    </div>
  );
}

/** Horizontal bars with links (for concentration / workload / exception types). */
export function HBars({ rows, max, unit = '' }: { rows: { label: ReactNode; value: number; href?: string; tone?: 'critical' | 'late'; note?: string }[]; max?: number; unit?: string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbar">
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'contents' }}>
          <span>{r.href ? <a href={r.href}>{r.label}</a> : r.label}{r.note && <span className="muted small"> · {r.note}</span>}</span>
          <span className="track" aria-hidden><i className={r.tone} style={{ width: `${(r.value / m) * 100}%` }} /></span>
          <span className="num">{fmtNum(r.value)}{unit}</span>
        </div>
      ))}
    </div>
  );
}
