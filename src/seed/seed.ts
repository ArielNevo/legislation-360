// Fictional demo data only. All names and topics are invented. No real ministry data.
import type {
  AnchorCard, AnchorEntry, Assignment, CoordinationRequest, Decision, DecisionNeeded, Indicator, IndicatorTarget, LegislativeItem, MeasurementCard,
  DecisionStage, MeasurementGate, Milestone, Observation, Person, ProcedureStage, Role, Row, Tables, Task,
} from '../core/types';
import { DEMO_TODAY } from '../config/settings';
import { defaultScenarios } from '../core/measurement';
import { addDays } from '../core/rules';

export { DEMO_TODAY };
export const SEED_VERSION = 6; // v6: every demo person has a distinct name. v5: booklet decisions process (stages, SLA, pages), Treasury users, anchor cards
const TS = '2026-11-01T08:00:00.000Z';
const row = (id: string, created = TS): Row => ({ id, version: 1, created_at: created, updated_at: created });

// Deterministic PRNG so seed and tests are stable.
let s = 42;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];

const FIRST = ['נועה', 'יואב', 'מאיה', 'איתי', 'שירה', 'עומר', 'תמר', 'דניאל', 'הדס', 'אורי', 'ליאת', 'גיא', 'רוני', 'נדב', 'יעל', 'עידו', 'מיכל', 'אסף', 'ענבל', 'רועי'];
const LAST = ['אלמוג', 'ברקן', 'גפני', 'דרור', 'הרפז', 'ורד', 'זיו', 'חרמון', 'טל', 'ינאי', 'כרמי', 'לבנון', 'מורג', 'נחשון', 'סהר', 'עפרוני', 'פלג', 'צור', 'קדם', 'רביב'];
const UNITS = ['ייעוץ וחקיקה – כלכלי', 'ייעוץ וחקיקה – פלילי', 'ייעוץ וחקיקה – מנהלי', 'ייעוץ וחקיקה – אזרחי', 'יחידת ה-CDO', 'הבניית חקיקה'];
export const PARTIES = ['אגף התקציבים', 'רשות התחרות', 'משרד הכלכלה', 'הרשות להגנת הפרטיות', 'מנהל התכנון', 'רשות המסים', 'משרד הבריאות'];

function makePeople(): Person[] {
  const roles: [Role, number][] = [
    ['arrangements_lead', 2], ['drafting_lead', 1], ['referent', 34], ['drafter', 12],
    ['measurement_lead', 3], ['management', 4], ['admin', 2], ['ministry_viewer', 2], ['treasury', 2],
  ];
  const out: Person[] = [];
  let n = 0;
  for (const [role, count] of roles)
    for (let i = 0; i < count; i++, n++)
      out.push({ ...row(`p${String(n + 1).padStart(2, '0')}`), name: `${FIRST[n % 20]} ${LAST[(n * 7 + Math.floor(n / 20) * 3) % 20]}`, role, unit: role === 'drafter' ? UNITS[5] : role === 'measurement_lead' ? UNITS[4] : role === 'treasury' ? 'משרד האוצר – אגף התקציבים (דמה)' : pick(UNITS.slice(0, 4)), active: true });
  return out; // 62 people (p61–p62: Treasury)
}

const STAGES: [string, ProcedureStage['group']][] = [
  ['החלטה בחוברת המחליטים', 'decision'], ['תיאום ראשוני', 'coordination'], ['הפצת תזכיר', 'coordination'],
  ['ועד"ש', 'coordination'], ['הבניה', 'drafting'], ['דיון אצל היועמ"שית', 'drafting'], ['נוסח סופי', 'drafting'],
  ['אישור ממשלה', 'knesset'], ['הנחה על שולחן הכנסת', 'knesset'], ['קריאה ראשונה', 'knesset'],
  ['דיון בוועדה', 'knesset'], ['קריאה שנייה ושלישית', 'knesset'], ['תחילה', 'in_force'],
];

const TOPICS = [
  'רפורמה בייבוא מוצרי חלב', 'הסדרת שוק הפיקדונות הדיגיטליים', 'דיגיטציה בשירותי הממשלה', 'קיצור הליכי רישוי עסקים',
  'תחרות בשוק התחבורה הציבורית', 'התייעלות ברשות המסים', 'אגרות בתי משפט', 'הסדרת השכרת דירות לטווח קצר',
  'שוק האנרגיה המתחדשת', 'הפחתת רגולציה בייבוא מזון', 'מאגרי מידע ממשלתיים פתוחים', 'קנסות מנהליים בתעבורה',
  'תמריצי מחקר ופיתוח', 'הסדר חוב רשויות מקומיות', 'שוק התקשורת הסלולרית', 'פיקוח על תוכניות חיסכון',
  'הליכי תכנון ובנייה', 'מכרזי מים ותשתיות', 'תעריפי חניה עירונית', 'אכיפה פלילית בעבירות כלכליות',
  'רישוי מקצועות בריאות', 'שוק הביטוח הסיעודי', 'הסדרת פסולת אריזות', 'רכש ממשלתי מרכזי',
  'מיסוי דירות מגורים', 'שוק הבנקאות הקמעונאית', 'תמיכה בעסקים קטנים',
];
const MINISTRIES = ['משרד האוצר', 'משרד הכלכלה', 'משרד התחבורה', 'משרד הבריאות', 'משרד הפנים', 'משרד המשפטים'];

/**
 * Process data of a booklet decision (fictional). Dates are offsets from DEMO_TODAY so the demo always shows
 * a mix: just received, open rounds, overdue, due soon, waiting for the Treasury, a second round, done.
 */
const PROCESS: { log: [DecisionStage, number][]; memo: number }[] = [
  { memo: -3, log: [['received', -2]] },
  { memo: -6, log: [['received', -5], ['distributed', -2]] },
  { memo: -11, log: [['received', -10], ['distributed', -7]] },
  { memo: -5, log: [['received', -4], ['distributed', -3]] },
  { memo: -15, log: [['received', -14], ['distributed', -12], ['awaiting_treasury', -9]] },
  { memo: -21, log: [['received', -20], ['distributed', -18], ['awaiting_treasury', -13], ['distributed', -4]] },
  { memo: -23, log: [['received', -22], ['distributed', -20], ['awaiting_treasury', -16], ['distributed', -8], ['awaiting_treasury', -6]] },
  { memo: -31, log: [['received', -30], ['distributed', -28], ['awaiting_treasury', -25], ['done', -15]] },
  { memo: -36, log: [['received', -35], ['distributed', -33], ['awaiting_treasury', -30], ['distributed', -24], ['awaiting_treasury', -21], ['done', -12]] },
  { memo: -12, log: [['received', -11], ['distributed', -6], ['awaiting_treasury', -3]] },
];
const BOOKLETS = ['חוברת א׳ — שינויים מבניים', 'חוברת ב׳ — התייעלות והתאמות תקציב'];
function decisionProcess(i: number, ref: Person[]): Partial<Decision> {
  const p = PROCESS[(i * 3) % PROCESS.length];
  const at = (d: number) => addDays(DEMO_TODAY, d);
  const stage_log = p.log.map(([stage, d]) => ({ stage, date: at(d) }));
  const done = stage_log.at(-1)!.stage === 'done';
  const received = 4 + ((i * 7) % 22);
  return {
    booklet: BOOKLETS[i % 2],
    complexity: (['policy', 'medium', 'high'] as const)[(i * 2 + (i > 13 ? 1 : 0)) % 3],
    stage: stage_log.at(-1)!.stage,
    stage_log,
    memo_date: at(p.memo),
    referent_id: stage_log.length > 1 || i % 2 ? ref[i % 8].id : undefined, // the first 8 referents (shown in the demo role switcher)
    pages_received: received,
    pages_submitted: done ? Math.max(2, received - 1 - (i % 5)) : undefined,
  };
}

function makeItems(people: Person[]) {
  const ref = people.filter((p) => p.role === 'referent');
  const dr = people.filter((p) => p.role === 'drafter');
  const decisions: Decision[] = [];
  const items: LegislativeItem[] = [];
  TOPICS.forEach((title, i) => {
    const id = `it${String(i + 1).padStart(2, '0')}`;
    decisions.push({ ...row(`dec${i + 1}`), cycle_id: 'cy2027', number: `${i + 1}`, title, page: 3 + i * 2, kind: i % 3 ? 'program' : 'efficiency', group: i % 2 ? 'fiscal' : 'structural', budget_linked: i % 4 !== 0, ...decisionProcess(i, ref) });
    const stage = Math.min(11, Math.floor(rnd() * 11) + 1);
    const pages = 8 + Math.floor(rnd() * 30);
    items.push({
      ...row(id), cycle_id: 'cy2027', decision_id: `dec${i + 1}`, title,
      legislation_type: pick<LegislativeItem['legislation_type']>(['primary', 'amendment', 'amendment', 'temporary']),
      amended_laws: [`חוק ${pick(['החברות', 'המים', 'רישוי עסקים', 'התקשורת', 'מס הכנסה', 'התכנון והבנייה'])}`],
      policy_status: pick<LegislativeItem['policy_status']>(['approved', 'approved', 'changed', 'draft']),
      coordination_status: stage < 2 ? 'not_started' : pick<LegislativeItem['coordination_status']>(['in_progress', 'in_progress', 'in_progress', 'dispute', 'agreed', 'agreed']),
      drafting_status: stage < 5 ? (i % 5 === 0 ? 'not_assigned' : 'assigned') : pick<LegislativeItem['drafting_status']>(['drafting', 'review', 'done']),
      stage_id: `st${String(stage).padStart(2, '0')}`,
      pages_total: pages, pages_done: stage < 5 ? 0 : Math.floor(pages * Math.min(1, (stage - 4) / 4)),
      lead_referent_id: i === 6 || i === 17 ? undefined : ref[i % ref.length].id,
      drafter_id: i % 5 === 0 && stage < 5 ? undefined : dr[i % dr.length].id,
      criminal_aspect: i % 6 === 1 || title.includes('פלילית'),
      last_confirmed: i % 3 ? DEMO_TODAY : '2026-12-09',
      lead_ministry: MINISTRIES[i % MINISTRIES.length],
    });
  });
  // Split chapter: digitization → two signs (sub-items)
  items.push(
    { ...items[2], ...row('it30'), parent_id: 'it03', title: 'סימן א׳: דיוור דיגיטלי', pages_total: 9, pages_done: 3, lead_referent_id: ref[5].id },
    { ...items[2], ...row('it31'), parent_id: 'it03', title: 'סימן ב׳: מאגר ביומטרי', pages_total: 14, pages_done: 2, lead_referent_id: ref[6].id, criminal_aspect: true },
  );
  return { decisions, items };
}

const ind = (id: string, item_id: string, code: string, name: string, type: Indicator['type'], baseline: number, targets: number[], higher: boolean, unit: string, extra: Partial<Indicator> = {}): Indicator => ({
  ...row(id), item_id, name, code, definition: `${name} – כלל האוכלוסייה הרלוונטית (דמה)`, rationale: 'מוצמד למטרת הפרק',
  type, formula: 'מונה ÷ מכנה', unit, data_source: 'נתוני המשרד המוביל (דמה)', collection_method: 'מנהלי, רבעוני', data_quality: 'בינונית – מבוסס נתונים מנהליים',
  data_quality_level: 'medium', baseline, baseline_date: '2024-01-01', baseline_source: 'דוח המשרד המוביל (דמה)', targets, thresholds: { green: targets[1], yellow: (baseline + targets[1]) / 2, red: baseline },
  frequency: 'רבעוני', breakdowns: ['אזור', 'גודל עסק'], owner: 'משרד מוביל – אגף כלכלה', limitations: 'השפעות מאקרו עשויות להטות',
  updated: '2026-10-01', balancing_indicator: 'איכות השירות', goodhart_risk: 'שיפור המדד על חשבון איכות', legal_basis: 'סעיף 4', core: true, higher_is_better: higher, ...extra,
});

/** Three laws already in force, each designed to fall in a different diagnosis cell. */
function makeEnacted(people: Person[]) {
  const ref = people.filter((p) => p.role === 'referent');
  const cyc = 'cy2025';
  const base = (id: string, title: string, commencement: string, extra: Partial<LegislativeItem> = {}): LegislativeItem => ({
    ...row(id), cycle_id: cyc, decision_id: `dec_${id}`, title, legislation_type: 'amendment', amended_laws: ['חוק לדוגמה'],
    policy_status: 'approved', coordination_status: 'agreed', drafting_status: 'done', stage_id: 'st13',
    pages_total: 20, pages_done: 20, lead_referent_id: ref[10].id, criminal_aspect: false, commencement_date: commencement, lead_ministry: 'משרד הכלכלה', ...extra,
  });
  const items = [
    base('law1', 'פתיחת שוק מוצרי החלב לתחרות (דמה)', '2024-07-01', { knesset_committee: 'ועדת הכלכלה' }),
    base('law2', 'קיצור זמני המתנה לרישיון עסק (דמה)', '2024-10-01', { knesset_committee: 'ועדת הפנים' }),
    base('law3', 'הוראת שעה: הנחה באגרות לעסקים קטנים (דמה)', '2025-01-01', { legislation_type: 'temporary', expiry_date: '2027-12-31', knesset_committee: 'ועדת הכספים' }),
  ];
  const decisions: Decision[] = items.map((it, i) => ({ ...row(it.decision_id), cycle_id: cyc, number: `${40 + i}`, title: it.title, page: 10 + i, kind: 'program', group: 'structural', budget_linked: true }));
  const indicators: Indicator[] = [
    // law1: tool achieved, goal achieved → works
    ind('i1a', 'law1', 'IND-DRY-001', 'מספר רישיונות ייבוא שהונפקו', 'output', 3, [10, 15, 18, 20], true, 'רישיונות', { data_source: 'רשות המסים – מערכת שער עולמי (דמה)', balancing_indicator: 'שיעור רישיונות שלא נוצלו' }),
    ind('i1b', 'law1', 'IND-DRY-002', 'מדד מחירי מוצרי חלב', 'outcome', 100, [97, 94, 92, 90], false, 'נקודות מדד', { data_source: 'הלמ"ס – מדד המחירים לצרכן, סעיף חלב (דמה)', balancing_indicator: 'מגוון המוצרים על המדף' }),
    // law2: tool achieved, goal not achieved → logic problem
    ind('i2a', 'law2', 'IND-LIC-001', 'שיעור בקשות שטופלו במסלול המקוצר', 'process', 0, [40, 60, 70, 80], true, '%', { data_source: 'מערכת רישוי עסקים ארצית (דמה)', balancing_indicator: 'שיעור רישיונות שבוטלו בשנה הראשונה' }),
    ind('i2b', 'law2', 'IND-LIC-002', 'ימי המתנה חציוניים לרישיון', 'outcome', 120, [90, 70, 60, 50], false, 'ימים', { data_source: 'מערכת רישוי עסקים ארצית (דמה)', balancing_indicator: 'אחוזון 90 של זמן ההמתנה' }),
    // law3: tool not achieved, goal not achieved → implementation problem
    ind('i3a', 'law3', 'IND-FEE-001', 'עסקים שקיבלו את ההנחה', 'output', 0, [5000, 9000, 12000, 12000], true, 'עסקים', { data_source: 'רשות התאגידים – מערכת אגרות (דמה)', balancing_indicator: 'שיעור הנחות שניתנו לעסקים לא זכאים' }),
    ind('i3b', 'law3', 'IND-FEE-002', 'שיעור עסקים קטנים חדשים ששרדו שנתיים', 'impact', 55, [57, 60, 62, 62], true, '%', { data_source: 'הלמ"ס – דמוגרפיה של עסקים (דמה)', balancing_indicator: 'מספר עסקים חדשים שנפתחו' }),
  ];
  const ob = (id: string, indicator_id: string, date: string, value: number): Observation =>
    ({ ...row(id), indicator_id, date, value, source: 'דיווח משרד מוביל (דמה)', entered_by: 'p50' });
  const observations: Observation[] = [
    ob('o1', 'i1a', '2025-07-01', 12), ob('o2', 'i1a', '2026-07-01', 17),
    ob('o3', 'i1b', '2025-07-01', 96), ob('o4', 'i1b', '2026-07-01', 93),
    ob('o5', 'i2a', '2025-10-01', 45), ob('o6', 'i2a', '2026-10-01', 64),
    ob('o7', 'i2b', '2025-10-01', 118), ob('o8', 'i2b', '2026-10-01', 115),
    ob('o9', 'i3a', '2026-01-01', 1800), ob('o10', 'i3b', '2026-01-01', 54),
  ];
  return { items, decisions, indicators, observations };
}

/** A complete example card built with the wizard, attached to the dairy reform (gate 2 draft). */
function exampleCard(): MeasurementCard {
  return {
    ...row('mc1'), item_id: 'it01', title: 'כרטיס מדידה: רפורמה בייבוא מוצרי חלב (דמה)', activity_type: 'amendment', status: 'attached', author_id: 'p50',
    identification: { title: 'רפורמה בייבוא מוצרי חלב (דמה)', identifier: 'פרק בחוק ההסדרים 2027–2028', ministry: 'משרד הכלכלה', partners: 'משרד החקלאות, רשות המסים, רשות התחרות', committee: 'ועדת הכלכלה', related: 'חוק תכנון משק החלב (דמה)', population: 'צרכני מוצרי חלב; יבואנים; רפתנים', cofog: '04.2 חקלאות', commencement: '2027-07-01' },
    problem: 'מחירי מוצרי החלב גבוהים מהממוצע ב-OECD והשוק ריכוזי.',
    problem_numbers: ['מחיר סל מוצרי חלב גבוה ב-28% מממוצע OECD (דמה)', '3 יצרנים מחזיקים 85% מהשוק (דמה)', 'מכס של 40% על גבינות קשות (דמה)'],
    goals: ['הורדת מחירי מוצרי החלב לצרכן', 'הגדלת מספר המתחרים בשוק'],
    chain: { inputs: 'צוות ייעודי ברשות המסים; מערכת רישוי ממוחשבת', activities: 'הפחתת מכסים בהדרגה; רישוי ייבוא מקוון', outputs: 'רישיונות ייבוא שהונפקו; כמויות מיובאות', outcomes: 'ירידת מחירים; גידול במספר המתחרים', impact: 'הפחתת יוקר המחיה; שוק תחרותי' },
    assumptions: ['אם המכס יופחת, אז היבוא יגדל ← המחירים ירדו', 'אם יינתנו רישיונות במהירות, אז ייכנסו יבואנים חדשים ← הריכוזיות תפחת', 'אם היבואנים לא יעבירו את ההוזלה לצרכן, ייתכן שהמחיר לא ירד (הנחה שלילית)'],
    proportionality: { scale: 'deep', population: 'light', temporary: 'light', ministries: 'deep', novelty: 'medium', risk: 'medium' },
    monitoring: { evaluator: 'יחידת ה-CDO עם גוף מחקר חיצוני', counterfactual: 'DiD', infrastructure: 'שדה "ארץ מקור" במערכת המכס', knesset_reporting: true, public_dashboard: true },
    roi: { costs: [{ label: 'עלות יישום ישירה', amount: 12_000_000, kind: 'budget' }, { label: 'פיקוח ואכיפה', amount: 4_000_000, kind: 'budget' }], annual_benefit: 9_000_000, social_value_5y: 60_000_000, attribution: 0.6 },
  };
}

export function buildSeed(): Tables {
  s = 42;
  const people = makePeople();
  const { decisions, items } = makeItems(people);
  const enacted = makeEnacted(people);
  const allItems = [...items, ...enacted.items];
  const ml = people.filter((p) => p.role === 'measurement_lead');

  const procedure_stages: ProcedureStage[] = STAGES.map(([name, group], i) => ({ ...row(`st${String(i + 1).padStart(2, '0')}`), order: i + 1, name, group }));
  const measurement_gates: MeasurementGate[] = [];
  const milestones: Milestone[] = [];
  const coordination_requests: CoordinationRequest[] = [];
  const decisions_needed: DecisionNeeded[] = [];
  const tasks: Task[] = [];
  const assignments: Assignment[] = [];

  allItems.forEach((it, i) => {
    const stage = Number(it.stage_id.slice(2));
    const enactedItem = !!it.commencement_date;
    if (it.lead_referent_id) assignments.push({ ...row(`as_l_${it.id}`), item_id: it.id, person_id: it.lead_referent_id, role: 'lead_referent' });
    if (it.drafter_id) assignments.push({ ...row(`as_d_${it.id}`), item_id: it.id, person_id: it.drafter_id, role: 'drafter' });
    const g1State: MeasurementGate['state'] = enactedItem || stage > 4 ? 'approved' : stage >= 3 ? pick(['approved', 'approved', 'submitted', 'returned']) : pick(['not_started', 'submitted']);
    measurement_gates.push({
      ...row(`g1_${it.id}`), item_id: it.id, gate: 1, state: g1State,
      goal: stage > 1 || g1State !== 'not_started' ? `לשפר את ${it.title.split(' ').slice(-2).join(' ')}` : undefined,
      proposed_indicator: stage > 1 || g1State !== 'not_started' ? 'מדד תוצאה מרכזי' : undefined, tool_or_goal: 'goal',
      data_source: stage > 1 || g1State !== 'not_started' ? 'נתוני המשרד המוביל' : undefined, measurement_owner_id: ml[i % ml.length].id,
      reason: g1State === 'returned' ? 'מקור הנתונים אינו מאפשר ערך בסיס' : undefined, date: g1State === 'returned' || g1State === 'approved' ? '2026-12-02' : undefined,
      approver_id: g1State === 'approved' ? ml[i % ml.length].id : undefined,
    });
    measurement_gates.push({
      ...row(`g2_${it.id}`), item_id: it.id, gate: 2,
      state: enactedItem || stage > 9 ? 'approved' : stage >= 8 ? pick(['submitted', 'approved', 'approved']) : 'not_started',
    });
    if (enactedItem) return;
    const base = `2027-0${1 + (i % 2)}-${10 + (i % 15)}`;
    milestones.push(
      { ...row(`ms1_${it.id}`), item_id: it.id, label: 'הפצת תזכיר', planned_original: '2026-11-20', planned_current: i % 6 === 0 && stage <= 3 ? '2026-12-04' : '2026-11-20', actual: stage > 3 ? '2026-11-21' : undefined },
      { ...row(`ms2_${it.id}`), item_id: it.id, label: 'ועד"ש', planned_original: '2026-12-15', planned_current: i % 7 === 1 && stage <= 4 ? '2026-12-29' : '2026-12-15', actual: stage > 4 ? '2026-12-10' : undefined },
      { ...row(`ms3_${it.id}`), item_id: it.id, label: 'הנחה על שולחן הכנסת', planned_original: base, planned_current: i % 9 === 4 ? '2027-02-12' : base, actual: stage > 9 ? '2026-12-08' : undefined },
    );
    for (let k = 0; k < 2 + (i % 3); k++) {
      const st = pick<CoordinationRequest['status']>(['pending', 'agreed', 'agreed', 'agreed', 'objects', 'no_response', 'pending']);
      coordination_requests.push({ ...row(`cr${i}_${k}`, `2026-11-${String(10 + k).padStart(2, '0')}T09:00:00.000Z`), item_id: it.id, party: PARTIES[(i + k) % PARTIES.length], role: k === 0 ? 'approver' : pick(['consulted', 'informed', 'approver']), status: st, position: st === 'objects' ? 'מתנגדים לנוסח סעיף ההגדרות' : st === 'agreed' ? 'אין הערות' : undefined, decision_due: st === 'objects' ? '2026-12-20' : undefined });
    }
    if (it.coordination_status === 'dispute')
      decisions_needed.push({ ...row(`dn_${it.id}`), item_id: it.id, issue: 'היקף תחולת ההסדר על גופים קיימים', involved: [PARTIES[i % 7], 'ייעוץ וחקיקה'], due: i % 3 === 0 ? '2026-12-05' : '2026-12-20' });
    const owner = it.lead_referent_id ?? 'p01';
    tasks.push(
      { ...row(`tk1_${it.id}`), item_id: it.id, title: 'אוצר יעדכנו על שם כותרת הפרק', owner_id: owner, due: i % 5 === 0 ? '2026-12-08' : i % 4 === 1 ? DEMO_TODAY : '2026-12-16', status: 'open', source: 'manual' },
      { ...row(`tk2_${it.id}`), item_id: it.id, title: 'השלמת דברי הסבר', owner_id: owner, due: i % 8 === 3 ? '2026-12-09' : '2026-12-24', status: i % 9 === 0 ? 'blocked' : 'open', source: 'manual', blocks_milestone_id: i % 8 === 3 ? `ms3_${it.id}` : undefined },
    );
  });

  // Active-item indicators drafted for gate 2 (dairy reform via the example card) — one has a missing baseline.
  const activeInds: Indicator[] = [
    ind('ia1', 'it01', 'IND-MLK-001', 'רישיונות ייבוא שהונפקו', 'output', 4, [12, 18, 22, 25], true, 'רישיונות', { card_id: 'mc1', data_source: 'רשות המסים – מערכת שער עולמי (דמה)', balancing_indicator: 'שיעור רישיונות שלא נוצלו', baseline_date: '2026-06-30' }),
    ind('ia2', 'it01', 'IND-MLK-002', 'מחיר סל מוצרי חלב', 'outcome', 100, [97, 94, 92, 90], false, 'נקודות מדד', { card_id: 'mc1', data_source: 'הלמ"ס – מדד המחירים לצרכן (דמה)', balancing_indicator: 'מגוון המוצרים על המדף', baseline_date: '2026-06-30' }),
    ind('ia3', 'it01', 'IND-MLK-003', 'נתח השוק של שלושת היצרנים הגדולים', 'impact', 85, [82, 78, 74, 70], false, '%', { card_id: 'mc1', core: false, data_source: 'רשות התחרות – סקר שוק שנתי (דמה)', balancing_indicator: '' }),
    ind('ia4', 'it05', 'IND-BUS-001', 'מספר מפעילי תחבורה ציבורית', 'output', 0, [6, 7, 8, 9], true, 'מפעילים', { baseline: { missing: 'not_done' }, baseline_date: undefined, baseline_source: undefined, thresholds: { green: NaN, yellow: NaN, red: NaN }, limitations: '', data_source: 'משרד התחבורה – רישיונות קווים (דמה)' }),
  ];
  const allInds = [...enacted.indicators, ...activeInds];
  const indicator_targets: IndicatorTarget[] = allInds.flatMap((x) => {
    const b = typeof x.baseline === 'number' ? x.baseline : undefined;
    return defaultScenarios(b, x.targets).map((sc) => ({ ...row(`tg_${x.id}_${sc.year}`), indicator_id: x.id, ...sc }));
  });

  return {
    cycles: [
      { ...row('cy2025'), name: 'חוק ההסדרים 2025', budget_years: [2025], target_dates: [], closed: true,
        benchmark: { days_before_tabling: 66, active: 26, critical: 9, confirm_rate: 61, pages_remaining: 512, gate1_rate: 0, synthetic: true } },
      { ...row('cy2027'), name: 'חוק ההסדרים 2027–2028', budget_years: [2027, 2028], target_dates: [{ label: 'הנחה על שולחן הכנסת', date: '2027-02-15' }, { label: 'אישור התקציב', date: '2027-06-01' }], closed: false },
    ],
    people,
    org_units: UNITS.map((u, i) => ({ ...row(`ou${i + 1}`), name: u, kind: i < 4 ? 'legal_domain' : 'unit' })),
    decisions: [...decisions, ...enacted.decisions],
    legislative_items: allItems,
    assignments,
    procedure_stages,
    milestones,
    coordination_requests,
    decisions_needed,
    tasks,
    documents: [
      { ...row('doc1'), item_id: 'it01', kind: 'memo', title: 'תזכיר החוק (קישור לדוגמה)', url: 'https://example.org/memo' },
      { ...row('doc2'), item_id: 'it01', kind: 'explanatory', title: 'דברי הסבר (קישור לדוגמה)', url: 'https://example.org/explanatory' },
    ],
    knesset_links: [{ ...row('kn1'), item_id: 'law1', bill_id: 'דמה-0001', committee: 'ועדת הכלכלה', last_sync: '2026-12-10' }],
    measurement_gates,
    indicators: allInds,
    indicator_targets,
    observations: enacted.observations,
    ex_post_reviews: [],
    measurement_cards: [exampleCard()],
    anchor_cards: demoAnchorCards(people),
    ai_suggestions: [],
    import_batches: [],
    confirmations: [],
    lists: [
      ...['primary', 'amendment', 'temporary', 'regulations', 'gov_decision', 'national_program'].map((v, i) => ({ ...row(`ls_t${i}`), list: 'legislation_type', value: v, label: v, order: i })),
    ],
  };
}

/** Demo effectiveness cards ("four anchors with guards"). All values are fictional (דמה) and show the guards at work. */
function demoAnchorCards(people: Person[]): AnchorCard[] {
  const author = people.find((p) => p.role === 'measurement_lead')!.id;
  const A = (indicator: string, x: Partial<AnchorEntry> = {}): AnchorEntry => ({ indicator, ...x });
  return [
    { ...row('ac1'), decision_id: 'dec4', mechanism: 'regulation', recipient: 'בעלי עסקים המבקשים רישיון (דמה)', author_id: author, updated: '2026-12-08', gate_done: 8, gate_total: 10, gate_second: 'הפעלת מערכת הרישוי המקוונת ב-12 מתוך 15 רשויות (דמה)',
      anchors: {
        service: A('אחוז החלטות רישוי שניתנו בתוך המועד הסטטוטורי (דמה)', { source: 'מערכת רישוי עסקים – משרד הפנים (דמה)', baseline: '61% (2025, דמה)', target: '90%', score: 3, certainty: 'B', leading: 'זמן חציוני להחלטה (ימים)', balancing: 'שיעור דחיות בשל "תיק לא שלם"', balancing_status: 'green' }),
        impact: A('ימי המתנה חציוניים עד פתיחת עסק (דמה)', { source: 'מערכת רישוי עסקים (דמה)', baseline: '118 ימים (דמה)', target: '60 ימים', score: 3, certainty: 'B', leading: 'אחוזון 90 של זמן ההמתנה', balancing: 'פערים בין רשויות חזקות לחלשות', balancing_status: 'yellow' }),
        economic: A('יחס תועלת לעלות מצטבר ל-5 שנים (דמה)', { source: 'מודל כלכלי – אגף הכלכלן הראשי (דמה)', baseline: 'יש למדוד', target: '2.5:1', score: 3, certainty: 'B', leading: 'עלות ציות ממוצעת לעסק', balancing: 'עלות האכיפה לרשות', balancing_status: 'green' }),
        policy: A('שינוי בשיעור העסקים הפועלים ללא רישיון (ITS) (דמה)', { source: 'סקר עסקים – הלמ"ס (דמה)', baseline: '23% (דמה)', target: '15%', score: 2, certainty: 'B', leading: 'מספר עסקים חדשים שנרשמו', balancing: 'אירועי בטיחות בעסקים שקיבלו רישוי מזורז', balancing_status: 'green' }),
      },
      public_indicators: [
        { question: 'כמה זמן לוקח לקבל רישיון עסק?', indicator: 'מספר הימים שעוברים מהבקשה ועד הרישיון (חציון)', source: 'מערכת רישוי עסקים (דמה)' },
        { question: 'האם המדינה עומדת בזמנים שהחוק קבע?', indicator: 'אחוז הבקשות שקיבלו תשובה בזמן', source: 'מערכת רישוי עסקים (דמה)' },
        { question: 'האם יש פחות עסקים בלי רישיון?', indicator: 'שיעור העסקים שפועלים בלי רישיון', source: 'סקר עסקים (דמה)' },
      ] },
    { ...row('ac2'), decision_id: 'dec12', mechanism: 'deterrence', recipient: 'הולכי רגל ונהגים בכבישים (דמה)', author_id: author, updated: '2026-12-09', gate_done: 9, gate_total: 12, gate_second: 'מצלמות אכיפה פעילות: 80% מהתכנון (דמה)',
      anchors: {
        service: A('אחוז דוחות מנהליים שהופקו בתוך 30 יום מהעבירה (דמה)', { source: 'מערכת האכיפה – משטרת ישראל (דמה)', baseline: '72% (דמה)', target: '95%', score: 3, certainty: 'A', leading: 'זמן מהעבירה לדוח', balancing: 'שיעור ביטולי דוחות בערעור', balancing_status: 'green' }),
        impact: A('הרוגים ופצועים קשה ל-100 אלף תושבים (דמה)', { source: 'הלמ"ס – תאונות דרכים (דמה)', baseline: '31.2 (דמה)', target: '27', score: 2, certainty: 'B', leading: 'תאונות עם נפגעים בצמתים מאוכפים', balancing: 'זליגת תאונות לכבישים לא מאוכפים', balancing_status: 'yellow' }),
        economic: A('עלות ליחידת תוצאה: ₪ לתאונה שנמנעה (דמה)', { source: 'מודל כלכלי (דמה)', baseline: 'אומדן, דרוש אימות', score: 2, certainty: 'C', balancing: 'הכנסות קנסות מול עלות התפעול' }),
        policy: A('שינוי בשיעור הנהיגה במהירות מופרזת מול מגמת הבסיס (דמה)', { source: 'מדידות מהירות – הרשות הלאומית לבטיחות בדרכים (דמה)', baseline: '18% (דמה)', target: '12%', score: 1, certainty: 'B', leading: 'מהירות ממוצעת במקטעים מאוכפים', balancing: 'פערי אכיפה בין יישובים', balancing_status: 'red',
          explain_axis: 'גיאוגרפיה', explain_method: 'DiD — הפרש בהפרשים', explain_finding: 'הירידה מרוכזת במרכז; בפריפריה אין שינוי כי רוב המצלמות טרם הוצבו (דמה).', explain_decision: 'להקדים את הצבת המצלמות בפריפריה ולמדוד שוב בעוד רבעון.' }),
      },
      public_indicators: [
        { question: 'האם הכבישים בטוחים יותר?', indicator: 'מספר ההרוגים והפצועים קשה ל-100 אלף תושבים', source: 'הלמ"ס (דמה)' },
        { question: 'האם נהגים נוהגים לאט יותר?', indicator: 'אחוז הנהגים שנוהגים מעל המהירות המותרת', source: 'מדידות מהירות (דמה)' },
        { question: 'האם הציבור מרגיש שהאכיפה הוגנת?', indicator: 'שיעור הסבורים שהאכיפה הוגנת', source: 'סקר ציבור חוזר (דמה)', survey: true },
      ] },
    { ...row('ac3'), decision_id: 'dec3', mechanism: 'procedure', recipient: 'האזרח הפונה לשירות דיגיטלי (דמה)', author_id: author, updated: '2026-12-02', gate_done: 6, gate_total: 10, gate_second: 'שירותים שהוסבו לדיגיטל: 14 מתוך 40 (דמה)',
      anchors: {
        service: A('אחוז הבקשות המקוונות שטופלו בתוך המועד שנקבע (דמה)', { source: 'מערך הדיגיטל הלאומי (דמה)', baseline: '55% (דמה)', target: '90%', score: 2, certainty: 'B', balancing: 'שיעור פניות חוזרות באותו עניין', balancing_status: 'green' }),
        impact: A('זמן שהאזרח משקיע עד קבלת השירות (דמה)', { source: 'מערך הדיגיטל הלאומי (דמה)', baseline: '3.4 שעות (דמה)', target: '1 שעה', score: 3, certainty: 'C', balancing: 'פער בשימוש בין אוכלוסיות (הדרה דיגיטלית)', balancing_status: 'yellow' }),
        economic: A('חיסכון בעלות טיפול לבקשה (דמה)', { source: 'יש למדוד', baseline: 'יש למדוד', certainty: 'D' }),
        policy: A('שיעור השירותים הממשלתיים הזמינים מקצה לקצה ברשת (דמה)', { source: 'מערך הדיגיטל הלאומי (דמה)', baseline: '22% (דמה)', target: '70%', score: 3, certainty: 'B', balancing: 'תקלות ואבטחת מידע בשירותים שהוסבו', balancing_status: 'green' }),
      },
      public_indicators: [
        { question: 'האם אפשר לקבל את השירות בלי להגיע למשרד?', indicator: 'אחוז השירותים שאפשר לקבל ברשת מההתחלה עד הסוף', source: 'מערך הדיגיטל הלאומי (דמה)' },
      ] },
    { ...row('ac4'), decision_id: 'dec1', mechanism: 'regulation', author_id: author, updated: '2026-11-28', gate_done: 0, gate_total: 0,
      anchors: {
        service: A('אחוז רישיונות ייבוא שהונפקו בתוך 14 יום (דמה)', { source: 'רשות המסים – שער עולמי (דמה)', baseline: 'יש למדוד' }),
        impact: A(''),
        economic: A('מחיר סל מוצרי חלב מול מדד המחירים (דמה)', { source: 'הלמ"ס (דמה)', baseline: 'יש למדוד' }),
        policy: A(''),
      },
      public_indicators: [] },
  ];
}
