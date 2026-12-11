// Behaviour-defining values live here, readable in one place.
import type { ExceptionKind } from '../core/rules';

/** "Today" in the demo is fixed — never the system clock. */
export const DEMO_TODAY = '2026-12-11';

/** Cross-cycle target dates used by the dashboard and the timeline. */
export const KEY_DATES = {
  tabling: { date: '2027-02-15', label: 'הנחה על שולחן הכנסת' },
  budget: { date: '2027-06-01', label: 'אישור התקציב' },
};

export type Severity = 'critical' | 'warning' | 'info';
export const SEVERITY_ORDER: Record<Severity | 'none', number> = { critical: 3, warning: 2, info: 1, none: 0 };

/** Exception severity — initial proposal, open to calibration (TODO: לאשר עם מתכלל ההסדרים). */
export const EXCEPTION_SEVERITY: Record<ExceptionKind, Severity> = {
  open_dispute_overdue: 'critical',
  milestone_slipped: 'critical',
  gate1_missing: 'critical',
  gate2_missing: 'critical',
  no_lead_referent: 'critical',
  task_blocking_overdue: 'critical',
  coordination_no_response: 'warning',
  pages_behind: 'warning',
  drafting_unassigned: 'warning',
  gate_returned: 'warning',
  task_overdue: 'warning',
  not_confirmed: 'info',
  observation_due: 'info',
  baseline_missing: 'info',
  limitations_missing: 'info',
};

/** Thresholds */
export const THRESHOLDS = {
  /** pages remaining above which an item in drafting is "behind" */
  pagesBehind: 15,
  /** slip (days) colouring in the timeline: ≤0 on time, ≤ warn → orange, > warn → red */
  slipWarnDays: 7,
  /** observation request window: opens N days before a measurement point, stays open M days after */
  observationLeadDays: 30,
  observationGraceDays: 60,
  /** share of critical items above which the severity model needs calibration */
  criticalShareAlarm: 0.3,
  /** "Remember me" session length for the access gate */
  sessionHours: 12,
  /** telemetry ring buffer size */
  telemetryMax: 5000,
  /** rows in the dashboard's "decide today" list: critical first, then warnings, oldest first */
  decideTodayMax: 8,
  /** "this week" horizon (days) for grouping tasks in My Work */
  weekDays: 7,
};

/** Measurement schedule (CDO measurement concept): interim review at 24 months, full ex-post at 36 months,
 *  and for a temporary provision a mandatory evaluation 6 months before expiry. */
export const MEASUREMENT_SCHEDULE = {
  pointsMonths: [12, 24, 36],
  interimMonths: 24,
  expostMonths: 36,
  temporaryLeadMonths: 6,
};

/** AI is off-line in the demo: a deterministic rule engine produces suggestions; a human approves each. */
export const AI_DEFAULT_ENABLED = true;

/** Roles whose dashboard badge counts every critical unit. Other roles see only units they lead, draft or own an exception in. */
export const GLOBAL_VIEW_ROLES: readonly string[] = ['arrangements_lead', 'drafting_lead', 'management', 'admin', 'measurement_lead'];
