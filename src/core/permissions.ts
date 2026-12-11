import type { Person, Role, TableName } from './types';

const DRAFTING_FIELDS = new Set(['drafting_status', 'pages_total', 'pages_done', 'drafter_id']);
const MEASUREMENT_TABLES = new Set<TableName>(['measurement_gates', 'indicators', 'indicator_targets', 'observations', 'ex_post_reviews']);

export const ROLE_LABELS: Record<Role, string> = {
  arrangements_lead: 'מתכלל חוק ההסדרים',
  drafting_lead: 'מתכלל הבניית החקיקה',
  referent: 'רפרנט',
  drafter: 'מבנה חקיקה',
  measurement_lead: 'אחראי מדידה',
  management: 'הנהלה',
  admin: 'מנהל מערכת',
  ministry_viewer: 'צופה משרדי',
};

/** The ministry viewer role exists in the model but is closed until a policy decision. */
export const MINISTRY_VIEWER_ENABLED = false;

/**
 * Server-side permission check. The UI may hide buttons using the same function,
 * but that is convenience only — the Repository enforces it on every write.
 */
export function canWrite(
  actor: Person,
  table: string,
  field: string,
  row: Record<string, unknown>,
  newValue?: unknown,
): boolean {
  const t = table as TableName;
  switch (actor.role) {
    case 'admin':
    case 'arrangements_lead':
      return true;
    case 'management':
      return false;
    case 'ministry_viewer':
      return MINISTRY_VIEWER_ENABLED && t === 'observations';
    case 'measurement_lead':
      return MEASUREMENT_TABLES.has(t);
    case 'drafting_lead':
      return t === 'legislative_items' && DRAFTING_FIELDS.has(field);
    case 'drafter':
      return t === 'legislative_items' && DRAFTING_FIELDS.has(field) && row.drafter_id === actor.id;
    case 'referent': {
      if (t === 'legislative_items') return row.lead_referent_id === actor.id && !DRAFTING_FIELDS.has(field) && field !== 'lead_referent_id';
      if (t === 'measurement_gates') {
        // referent fills gate fields and submits, but cannot approve or return
        if (field === 'approver_id') return false;
        if (field === 'state') return newValue === 'submitted' || newValue === undefined;
        return true;
      }
      return ['tasks', 'coordination_requests', 'milestones', 'decisions_needed'].includes(t);
    }
  }
}

export function canApproveGate(actor: Person) {
  return actor.role === 'measurement_lead' || actor.role === 'admin';
}

export function canSeeWorkload(role: Role) {
  return role === 'arrangements_lead' || role === 'drafting_lead' || role === 'management' || role === 'admin';
}
