// Domain types for Legislation 360. Table names follow DATA_MODEL conventions.

/** Three distinct "missing" states (rule 4). */
export type Missing = { missing: 'unknown' | 'not_relevant' | 'not_done' };
export type Maybe<T> = T | Missing;
export const isMissing = (v: unknown): v is Missing =>
  typeof v === 'object' && v !== null && 'missing' in v;

/** Every row carries a stable id, version and timestamps; deletes are soft (rules 1–3). */
export interface Row {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
}

export type Role =
  | 'arrangements_lead' // מתכלל חוק ההסדרים
  | 'drafting_lead' // מתכלל הבניית החקיקה
  | 'referent' // רפרנט
  | 'drafter' // מבנה חקיקה
  | 'measurement_lead' // אחראי מדידה
  | 'management' // הנהלה
  | 'admin' // מנהל מערכת
  | 'ministry_viewer'; // צופה משרדי (future, closed by default)

export interface Cycle extends Row {
  name: string;
  budget_years: number[];
  target_dates: { label: string; date: string }[];
  closed: boolean;
}

export interface Person extends Row {
  name: string;
  role: Role;
  unit: string;
}

export interface Decision extends Row {
  cycle_id: string;
  number: string; // topic number from the booklet: a field, not a key
  title: string;
  page: number;
  kind: 'program' | 'efficiency';
  group: 'structural' | 'fiscal';
  budget_linked: boolean;
}

export type PolicyStatus = 'draft' | 'approved' | 'changed' | 'dropped';
export type CoordinationStatus = 'not_started' | 'in_progress' | 'dispute' | 'agreed';
export type DraftingStatus = 'not_assigned' | 'assigned' | 'drafting' | 'review' | 'done';
export type LegalStatus = string; // procedure_stages.id

export interface LegislativeItem extends Row {
  cycle_id: string;
  decision_id: string;
  parent_id?: string; // sign (סימן) under a chapter
  title: string;
  legislation_type: 'primary' | 'amendment' | 'temporary' | 'regulations';
  amended_laws: string[];
  policy_status: PolicyStatus;
  coordination_status: CoordinationStatus;
  drafting_status: DraftingStatus;
  stage_id: LegalStatus;
  pages_total: number;
  pages_done: number;
  lead_referent_id?: string;
  drafter_id?: string;
  commencement_date?: string;
  expiry_date?: string; // temporary provision
  criminal_aspect: boolean;
  last_confirmed?: string;
}

export interface ProcedureStage extends Row {
  order: number;
  name: string;
  group: 'decision' | 'coordination' | 'drafting' | 'knesset' | 'in_force';
}

export interface Milestone extends Row {
  item_id: string;
  label: string;
  planned_original: string;
  planned_current: string;
  actual?: string;
}

export interface CoordinationRequest extends Row {
  item_id: string;
  party: string;
  role: 'approver' | 'consulted' | 'informed';
  status: 'pending' | 'agreed' | 'objects' | 'no_response';
  position?: string;
}

export interface DecisionNeeded extends Row {
  item_id: string;
  issue: string;
  involved: string[];
  due: string;
  resolution?: string;
}

export interface Task extends Row {
  item_id: string;
  title: string;
  owner_id: string;
  due: string;
  status: 'open' | 'done' | 'blocked';
}

export type GateState = 'not_started' | 'submitted' | 'approved' | 'returned';

export interface MeasurementGate extends Row {
  item_id: string;
  gate: 1 | 2;
  state: GateState;
  approver_id?: string;
  date?: string;
  reason?: string;
  // Gate 1 five fields
  goal?: string;
  proposed_indicator?: string;
  tool_or_goal?: 'tool' | 'goal';
  data_source?: string;
  measurement_owner_id?: string;
}

export type IndicatorType = 'input' | 'process' | 'output' | 'outcome' | 'impact' | 'efficiency';
export const TOOL_TYPES: IndicatorType[] = ['input', 'process', 'output'];

/** The 20-field indicator card. */
export interface Indicator extends Row {
  item_id: string;
  name: string; // 1
  code: string; // 2
  definition: string; // 3
  rationale: string; // 4
  type: IndicatorType; // 5
  formula: string; // 6
  unit: string; // 7
  data_source: string; // 8
  collection_method: string; // 9
  data_quality: string; // 10
  baseline: Maybe<number>; // 11
  baseline_date?: string;
  targets: number[]; // 12 (years 1–4)
  thresholds: { green: number; yellow: number; red: number }; // 13
  frequency: string; // 14
  breakdowns: string[]; // 15
  owner: string; // 16
  limitations: string; // 17 (mandatory)
  updated: string; // 18
  balancing_indicator: string; // 19
  legal_basis: string; // 20
  core: boolean;
  higher_is_better: boolean;
}

export interface IndicatorTarget extends Row {
  indicator_id: string;
  year: number;
  target: number;
  success: number;
  failure: number;
}

export interface Observation extends Row {
  indicator_id: string;
  date: string;
  value: number;
  source: string;
  entered_by: string;
}

export type ExPostConclusion = 'achieved' | 'partial' | 'not_achieved' | 'undetermined';

export interface ExPostReview extends Row {
  item_id: string;
  date: string;
  conclusion: ExPostConclusion;
  recommendation: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor_id: string;
  table: string;
  row_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  via: 'direct' | 'import' | 'ai_suggestion' | 'sync';
}

export interface Tables {
  cycles: Cycle[];
  people: Person[];
  decisions: Decision[];
  legislative_items: LegislativeItem[];
  procedure_stages: ProcedureStage[];
  milestones: Milestone[];
  coordination_requests: CoordinationRequest[];
  decisions_needed: DecisionNeeded[];
  tasks: Task[];
  measurement_gates: MeasurementGate[];
  indicators: Indicator[];
  indicator_targets: IndicatorTarget[];
  observations: Observation[];
  ex_post_reviews: ExPostReview[];
}
export type TableName = keyof Tables;
