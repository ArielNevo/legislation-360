import type { Indicator, Observation } from '../core/types';
import { isMissing } from '../core/types';
import { addMonths } from '../core/rules';

/** Success / failure / target lines year by year, with actual observations plotted on the same chart. */
export function ScenarioChart({ ind, obs, start }: { ind: Indicator; obs: Observation[]; start: string }) {
  const base = isMissing(ind.baseline) ? undefined : ind.baseline;
  const years = [0, 1, 2, 3, 4];
  const target = years.map((y) => (y === 0 ? base : ind.targets[y - 1]));
  const delta = (v?: number) => (v === undefined || base === undefined ? undefined : v - base);
  const success = target.map((v) => (v === undefined || base === undefined ? undefined : base + delta(v)! * 1.25));
  const failure = target.map(() => base);
  const actual = obs.map((o) => ({ x: (Date.parse(o.date) - Date.parse(start)) / (365 * 86_400_000), y: o.value }));
  const all = [...target, ...success, ...actual.map((a) => a.y)].filter((v): v is number => v !== undefined);
  if (!all.length) return <p className="muted">אין ערך בסיס או יעדים – לא ניתן לשרטט תרחישים.</p>;
  const min = Math.min(...all), max = Math.max(...all), pad = (max - min) * 0.12 || 1;
  const W = 520, H = 180, L = 16, R = 50, T = 12, B = 26;
  const sx = (x: number) => W - R - (x / 4) * (W - L - R); // RTL: year 0 on the right
  const sy = (y: number) => T + (1 - (y - (min - pad)) / (max - min + 2 * pad)) * (H - T - B);
  const line = (vals: (number | undefined)[]) =>
    vals.map((v, i) => (v === undefined ? '' : `${i === 0 ? 'M' : 'L'}${sx(i)},${sy(v)}`)).join(' ');
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`גרף תרחישים: ${ind.name}`}>
        {years.map((y) => <g key={y}><line x1={sx(y)} x2={sx(y)} y1={T} y2={H - B} className="grid" />
          <text x={sx(y)} y={H - 8} textAnchor="middle" className="axis">{y === 0 ? 'בסיס' : `שנה ${y}`}</text></g>)}
        {[min, max].map((v) => <text key={v} x={W - R + 22} y={sy(v) + 4} textAnchor="middle" className="axis">{Math.round(v * 10) / 10}</text>)}
        <path d={line(success)} className="s-success" />
        <path d={line(failure)} className="s-failure" />
        <path d={line(target)} className="s-target" />
        {actual.map((a, i) => <circle key={i} cx={sx(Math.min(4, a.x))} cy={sy(a.y)} r={5} className="s-actual" />)}
      </svg>
      <figcaption>
        <span className="lg success">— קו הצלחה</span><span className="lg target">— קו יעד</span>
        <span className="lg failure">- - קו כישלון (ללא שינוי)</span><span className="lg actual">● בפועל</span>
        <span className="muted"> · {ind.unit} · {addMonths(start, 0).slice(0, 4)}</span>
      </figcaption>
    </figure>
  );
}
