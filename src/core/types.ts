// Domain types for Legislation 360. Table names follow DATA_MODEL conventions.

/** Three distinct "missing" states (rule 4). */
export type MissingKind = 'unknown' | 'not_relevant' | 'not_done';
export type Missing = { missing: MissingKind };
export type Maybe<T> = T | Missing;
export const isMissing = (v: unknown): v is Missing =>
  typeof v === 'object' && v !== null && 'missing' in v;
export const MISSING_LABEL: Record<MissingKind, string> = { unknown: 'לא ידוע', not_relevant: 'לא רלוונטי', not_done: 'יש למדוד' };

/** A value that came from a file keeps its original text and source (rule 5). */
export interface Origin { original: string; source: string; batch: string; suspicious?: string }

/** Every row carries a stable id, version and timestamps; deletes are soft (rules 1–3). */
export interface Row {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  origin?: Record<string, Origin>;
}

export type Role =
  | 'arrangements_lead' | 'drafting_lead' | 'referent' | 'drafter'
  | 'measurement_lead' | 'management' | 'admin' | 'ministry_viewer' | 'treasury';

export interface Cycle extends Row {
  name: string;
  budget_years: number[];
  target_dates: { label: string; date: string }[];
  closed: boolean;
  /** Synthetic benchmark of the previous cycle at the same distance from tabling (demo data). */
  benchmark?: { days_before_tabling: number; active: number; critical: number; confirm_rate: number; pages_remaining: number; gate1_rate: number; synthetic: true };
}

export interface Person extends Row { name: string; role: Role; unit: string; active?: boolean }

export interface OrgUnit extends Row { name: string; kind: 'unit' | 'department' | 'legal_domain' }

/** Where a booklet decision stands in the Legal Counsel & Legislation (ייעוץ וחקיקה) process. */
export type DecisionStage = 'received' | 'distributed' | 'awaiting_treasury' | 'done';
export type DecisionComplexity = 'policy' | 'medium' | 'high';
/** One move in the decision's process. The log is append-only: time in each stage is computed from it. */
export interface StageEntry { stage: DecisionStage; date: string; by?: string }

export interface Decision extends Row {
  cycle_id: string;
  number: string; // topic number from the booklet: a field, not a key
  title: string;
  /** Booklet (חוברת) the decision appears in, and its page there. */
  booklet?: string;
  page: number;
  /** Track: efficiency = התייעלות פיסקלית · program = תוכנית כלכלית. */
  kind: 'program' | 'efficiency';
  group: 'structural' | 'fiscal';
  budget_linked: boolean;
  complexity?: DecisionComplexity;
  stage?: DecisionStage;
  stage_log?: StageEntry[];
  /** SLA: the date the Treasury distributed the memo (תאריך הפצת התזכיר). Distribution to referents is in stage_log. */
  memo_date?: string;
  referent_id?: string;
  /** Effectiveness of the legal work: pages as distributed to ייעוץ וחקיקה vs pages submitted to the government. */
  pages_received?: number;
  pages_submitted?: number;
  treasury_note?: string;
}

export type PolicyStatus = 'draft' | 'approved' | 'changed' | 'dropped';
export type CoordinationStatus = 'not_started' | 'in_progress' | 'dispute' | 'agreed';
export type DraftingStatus = 'not_assigned' | 'assigned' | 'drafting' | 'review' | 'done';
export type LegislationType = 'primary' | 'amendment' | 'temporary' | 'regulations' | 'gov_decision' | 'national_program';

export interface LegislativeItem extends Row {
  cycle_id: string;
  decision_id: string;
  parent_id?: string; // sign (סימן) under a chapter
  title: string;
  legislation_type: LegislationType;
  amended_laws: string[];
  policy_status: PolicyStatus;
  coordination_status: CoordinationStatus;
  drafting_status: DraftingStatus;
  stage_id: string; // procedure_stages.id
  pages_total: number;
  pages_done: number;
  lead_referent_id?: string;
  drafter_id?: string;
  commencement_date?: string;
  expiry_date?: string; // temporary provision
  criminal_aspect: boolean;
  last_confirmed?: string;
  lead_ministry?: string;
  knesset_committee?: string;
}

export interface Assignment extends Row { item_id: string; person_id: string; role: 'lead_referent' | 'referent' | 'drafter' | 'measurement_owner' }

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
  decision_due?: string;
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
  blocks_milestone_id?: string;
  source?: 'manual' | 'ai_suggestion' | 'import';
}

export interface DocumentLink extends Row { item_id: string; kind: 'memo' | 'draft' | 'explanatory'; title: string; url: string }

export interface KnessetLink extends Row { item_id: string; bill_id?: string; committee?: string; split_from?: string; last_sync?: string }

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
/** CDO measurement concept: tool = inputs, process, outputs; goal = outcomes and impact; efficiency stands apart. */
export const TOOL_TYPES: IndicatorType[] = ['input', 'process', 'output'];
export const GOAL_TYPES: IndicatorType[] = ['outcome', 'impact'];
export const INDICATOR_ORDER: IndicatorType[] = ['input', 'process', 'output', 'outcome', 'impact', 'efficiency'];
export type Axis = 'tool' | 'goal' | 'efficiency';
export const axisOf = (t: IndicatorType): Axis => (TOOL_TYPES.includes(t) ? 'tool' : GOAL_TYPES.includes(t) ? 'goal' : 'efficiency');

/** The 20-field indicator card. */
export interface Indicator extends Row {
  item_id?: string; // a card may also belong to a standalone topic (measurement_cards)
  card_id?: string;
  name: string; // 1
  code: string; // 2
  definition: string; // 3
  rationale: string; // 4
  type: IndicatorType; // 5
  formula: string; // 6
  unit: string; // 7
  data_source: string; // 8
  collection_method: string; // 9
  data_quality: string; // 10 (level + reasoning)
  data_quality_level?: 'high' | 'medium' | 'low';
  baseline: Maybe<number>; // 11
  baseline_date?: string;
  baseline_source?: string;
  targets: number[]; // 12 (years 1–4)
  thresholds: { green: number; yellow: number; red: number }; // 13
  frequency: string; // 14
  breakdowns: string[]; // 15
  owner: string; // 16
  limitations: string; // 17 (mandatory)
  updated: string; // 18
  balancing_indicator: string; // 19 (counter-metric, Goodhart)
  legal_basis: string; // 20
  goodhart_risk?: string;
  core: boolean;
  higher_is_better: boolean;
}

/** Scenario trajectories per year (success / failure) and the annual target. */
export interface IndicatorTarget extends Row {
  indicator_id: string;
  year: number; // 1..4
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
  diagnosis?: string;
}

/** A measurement card built with the wizard — for a legislative item or any other topic. */
export interface MeasurementCard extends Row {
  item_id?: string;
  title: string;
  activity_type: LegislationType;
  status: 'draft' | 'ready' | 'attached';
  identification: Record<string, string>; // part A (13 fields)
  problem: string; // part B
  problem_numbers: string[]; // ≥ 3 quantified facts
  goals: string[];
  chain: { inputs: string; activities: string; outputs: string; outcomes: string; impact: string };
  assumptions: string[]; // "if X then Y → Z", 3–5, incl. one negative
  proportionality: Record<string, 'light' | 'medium' | 'deep'>; // part D
  monitoring: { evaluator: string; counterfactual: string; infrastructure: string; knesset_reporting: boolean; public_dashboard: boolean };
  roi: { costs: { label: string; amount: number; kind: 'budget' | 'external' }[]; annual_benefit: number; social_value_5y: number; attribution: number };
  author_id: string;
}

/** Four anchors with guards (CDO, Nov 2026): the managerial effectiveness card of a booklet decision. */
export type AnchorKey = 'service' | 'impact' | 'economic' | 'policy';
export type Mechanism = 'procedure' | 'deterrence' | 'allocation' | 'regulation';
export type Certainty = 'A' | 'B' | 'C' | 'D';
export type GaugeStatus = 'green' | 'yellow' | 'red' | 'unknown';
export interface AnchorEntry {
  indicator: string; // the anchor indicator (one per anchor)
  source?: string; // single source of truth
  baseline?: string; // value + date, or "יש למדוד"
  target?: string;
  score?: 0 | 1 | 2 | 3 | 4 | null; // null / missing = טרם נמדד (not zero)
  certainty?: Certainty;
  leading?: string; // tree: leading indicator under the anchor
  balancing?: string; // tree: balancing gauge under the anchor
  balancing_status?: GaugeStatus;
  explain_axis?: string; // explanation card (required for a score of 0 or 1)
  explain_method?: string;
  explain_finding?: string;
  explain_decision?: string;
}
export interface PublicIndicator { question: string; indicator: string; source: string; /** a repeated public survey series (public prism) */ survey?: boolean }
export interface AnchorCard extends Row {
  decision_id: string;
  mechanism: Mechanism;
  recipient?: string;
  anchors: Record<AnchorKey, AnchorEntry>;
  /** Implementation gate: statutory milestones done / set (indicator י-1) and a second gate indicator (י-2). */
  gate_done: number;
  gate_total: number;
  gate_second?: string;
  public_indicators: PublicIndicator[];
  author_id: string;
  updated?: string;
}

export interface AISuggestion extends Row {
  kind: 'task_from_note' | 'column_mapping' | 'indicator_proposal' | 'morning_brief';
  item_id?: string;
  payload: Record<string, unknown>;
  rationale: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by?: string;
  engine: string;
}

export interface ImportBatch extends Row {
  file_name: string;
  kind: 'items_legacy' | 'items_csv' | 'observations_csv';
  rows: number;
  errors: number;
  decisions: { row: number; action: 'approved' | 'rejected' | 'pending' }[];
  by: string;
}

export interface Confirmation extends Row { item_id: string; person_id: string; date: string }

export interface ListValue extends Row { list: string; value: string; label: string; order: number }

export interface AuditEntry {
  id: string;
  at: string;
  actor_id: string;
  table: string;
  row_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  via: 'direct' | 'import' | 'ai_suggestion' | 'sync' | 'undo' | 'delete';
}

export interface Tables {
  cycles: Cycle[];
  people: Person[];
  org_units: OrgUnit[];
  decisions: Decision[];
  legislative_items: LegislativeItem[];
  assignments: Assignment[];
  procedure_stages: ProcedureStage[];
  milestones: Milestone[];
  coordination_requests: CoordinationRequest[];
  decisions_needed: DecisionNeeded[];
  tasks: Task[];
  documents: DocumentLink[];
  knesset_links: KnessetLink[];
  measurement_gates: MeasurementGate[];
  indicators: Indicator[];
  indicator_targets: IndicatorTarget[];
  observations: Observation[];
  ex_post_reviews: ExPostReview[];
  measurement_cards: MeasurementCard[];
  anchor_cards: AnchorCard[];
  ai_suggestions: AISuggestion[];
  import_batches: ImportBatch[];
  confirmations: Confirmation[];
  lists: ListValue[];
}
export type TableName = keyof Tables;
export const TABLE_NAMES: TableName[] = [
  'cycles', 'people', 'org_units', 'decisions', 'legislative_items', 'assignments', 'procedure_stages', 'milestones',
  'coordination_requests', 'decisions_needed', 'tasks', 'documents', 'knesset_links', 'measurement_gates', 'indicators',
  'indicator_targets', 'observations', 'ex_post_reviews', 'measurement_cards', 'anchor_cards', 'ai_suggestions', 'import_batches',
  'confirmations', 'lists',
];
