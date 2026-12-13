import type { LegislativeItem, Person, Role, TableName, Tables } from './types';

export const ROLE_LABELS: Record<Role, string> = {
  arrangements_lead: 'מתכלל חוק ההסדרים',
  drafting_lead: 'מתכלל הבניית החקיקה',
  referent: 'רפרנט',
  drafter: 'מבנה חקיקה',
  measurement_lead: 'אחראי מדידה',
  management: 'הנהלה',
  admin: 'מנהל מערכת',
  ministry_viewer: 'צופה משרדי',
  treasury: 'נציג/ת משרד האוצר',
};

/** The ministry viewer role exists in the model but is closed until a policy decision. */
export const MINISTRY_VIEWER_ENABLED = false;

const DRAFTING_FIELDS = new Set(['drafting_status', 'pages_total', 'pages_done', 'drafter_id']);
const MEASUREMENT_TABLES = new Set<TableName>(['measurement_gates', 'indicators', 'indicator_targets', 'observations', 'ex_post_reviews', 'measurement_cards', 'anchor_cards']);
const ITEM_CHILD_TABLES = new Set<TableName>(['tasks', 'coordination_requests', 'milestones', 'decisions_needed', 'documents', 'ai_suggestions']);
const ADMIN_TABLES = new Set<TableName>(['people', 'org_units', 'procedure_stages', 'cycles', 'lists', 'assignments', 'import_batches']);
/** Gate fields a referent may fill (gate 1 form). */
const GATE_FORM_FIELDS = new Set(['goal', 'proposed_indicator', 'tool_or_goal', 'data_source', 'measurement_owner_id', 'state', 'item_id', 'gate']);
/** What the owner of a task on someone else's item may change. */
const TASK_OWNER_FIELDS = new Set(['status']);
/** Booklet decisions: what the Treasury fills while the decision is still "received", and what the assigned referent updates. */
const TREASURY_DECISION_FIELDS = new Set(['cycle_id', 'number', 'title', 'booklet', 'page', 'kind', 'group', 'budget_linked', 'memo_date', 'pages_received']);
const REFERENT_DECISION_FIELDS = new Set(['stage', 'stage_log', 'pages_received', 'pages_submitted']);

/**
 * Creating a row: rules that are about the row as a whole. Field-level rules (canWrite) are checked
 * for every field the new row sets, so e.g. a gate cannot be created already "approved" by someone
 * who may not approve.
 */
export function canCreate(actor: Person, table: string, row: Record<string, unknown>, ctx: PermCtx): boolean {
  if (actor.active === false) return false;
  // SEC (F2): read-only roles never create; a new row must set at least one field the actor may write
  // (checked field by field in the Repository), so an empty create cannot slip past canWrite.
  if (actor.role === 'management' || actor.role === 'ministry_viewer') return false;
  if (!Object.keys(row).some((k) => !['id', 'version', 'created_at', 'updated_at', 'origin', 'deleted_at'].includes(k) && row[k] !== undefined)) return false;
  if (table === 'measurement_cards' && actor.role !== 'admin' && row.author_id !== actor.id) return false;
  if (table === 'legislative_items') return actor.role === 'arrangements_lead' || actor.role === 'admin';
  if (table === 'decisions') return actor.role === 'arrangements_lead' || actor.role === 'admin' || actor.role === 'treasury';
  if (table === 'anchor_cards') return actor.role === 'measurement_lead' || actor.role === 'admin';
  if (actor.role === 'treasury') return false;
  if (table === 'confirmations') return row.person_id === actor.id || actor.role === 'admin';
  void ctx;
  return true;
}

/** Read-only context the permission check needs: resolve an item and its cycle. */
export interface PermCtx {
  item(id?: string): LegislativeItem | undefined;
  cycleClosed(cycleId?: string): boolean;
  indicatorItem(indicatorId?: string): string | undefined;
  /** Author of a standalone measurement card (topic not tied to an item). */
  cardAuthor?(cardId?: string): string | undefined;
  indicatorCard?(indicatorId?: string): string | undefined;
}

export function ctxFromTables(t: Pick<Tables, 'legislative_items' | 'cycles' | 'indicators'> & Partial<Pick<Tables, 'measurement_cards'>>): PermCtx {
  return {
    item: (id) => t.legislative_items.find((i) => i.id === id),
    cycleClosed: (cid) => !!t.cycles.find((c) => c.id === cid)?.closed,
    indicatorItem: (iid) => t.indicators.find((i) => i.id === iid)?.item_id,
    cardAuthor: (cid) => t.measurement_cards?.find((c) => c.id === cid)?.author_id,
    indicatorCard: (iid) => t.indicators.find((i) => i.id === iid)?.card_id,
  };
}

/** The item a row belongs to (for resource-level checks). */
function itemIdOf(table: TableName, row: Record<string, unknown>, ctx: PermCtx): string | undefined {
  if (table === 'legislative_items') return row.id as string;
  if (table === 'indicator_targets' || table === 'observations') return ctx.indicatorItem(row.indicator_id as string);
  return row.item_id as string | undefined;
}

const isMine = (actor: Person, item?: LegislativeItem) =>
  !!item && (item.lead_referent_id === actor.id || item.drafter_id === actor.id);

/**
 * Server-side permission check, enforced inside the Repository on every write.
 * The UI may call the same function to hide buttons — that is convenience only.
 */
export function canWrite(
  actor: Person,
  table: string,
  field: string,
  row: Record<string, unknown>,
  newValue: unknown,
  ctx: PermCtx,
): boolean {
  const t = table as TableName;
  if (actor.active === false) return false;
  const itemId = itemIdOf(t, row, ctx);
  const item = itemId ? ctx.item(itemId) : undefined;

  // Closed cycle: positions, comments and statuses are locked; measurement goes on.
  if (item && ctx.cycleClosed(item.cycle_id) && !MEASUREMENT_TABLES.has(t) && actor.role !== 'admin') return false;

  switch (actor.role) {
    case 'admin':
      return true;
    case 'management':
      return false;
    case 'ministry_viewer':
      return MINISTRY_VIEWER_ENABLED && t === 'observations';
    case 'arrangements_lead':
      // cross-cutting editing in the cycle — but approving or returning a measurement gate belongs to the measurement lead
      if (t === 'measurement_gates' && (field === 'approver_id' || (field === 'state' && (newValue === 'approved' || newValue === 'returned')))) return false;
      if (ADMIN_TABLES.has(t) && t !== 'assignments' && t !== 'import_batches') return false;
      // The effectiveness card of a decision belongs to the CDO unit.
      if (t === 'anchor_cards') return false;
      return true;
    case 'treasury': {
      // Least privilege: booklet decisions only. Stage moves are checked again by canMove in validation
      // (the Treasury may only answer: "awaiting Treasury" → back to the referent).
      if (t !== 'decisions') return false;
      if (field === 'treasury_note' || field === 'stage' || field === 'stage_log') return true;
      return TREASURY_DECISION_FIELDS.has(field) && (row.stage === undefined || row.stage === 'received');
    }
    case 'measurement_lead':
      return MEASUREMENT_TABLES.has(t) || t === 'ai_suggestions';
    case 'drafting_lead':
      return (t === 'legislative_items' && DRAFTING_FIELDS.has(field)) || (t === 'assignments' && row.role === 'drafter');
    case 'drafter':
      if (t === 'confirmations') return item?.drafter_id === actor.id;
      return t === 'legislative_items' && (DRAFTING_FIELDS.has(field) || field === 'last_confirmed') && row.drafter_id === actor.id;
    case 'referent': {
      if (t === 'decisions') return row.referent_id === actor.id && REFERENT_DECISION_FIELDS.has(field);
      if (t === 'legislative_items')
        return row.lead_referent_id === actor.id && !DRAFTING_FIELDS.has(field) && field !== 'lead_referent_id' && field !== 'cycle_id';
      if (t === 'confirmations') return isMine(actor, item);
      if (t === 'measurement_gates') {
        if (!isMine(actor, item) || !GATE_FORM_FIELDS.has(field)) return false;
        if (field === 'state') return newValue === 'submitted' || newValue === 'not_started';
        return true;
      }
      if (t === 'measurement_cards' || t === 'indicators' || t === 'indicator_targets') {
        if (itemId) return isMine(actor, item);
        // SEC (F2): an author-less card is not "anyone's"; the author is set at creation (canCreate).
        if (t === 'measurement_cards') return row.author_id === actor.id;
        // standalone topic card: the card's author edits its indicators
        const cardId = t === 'indicators' ? (row.card_id as string | undefined) : ctx.indicatorCard?.(row.indicator_id as string);
        return !!cardId && ctx.cardAuthor?.(cardId) === actor.id;
      }
      if (t === 'tasks') return isMine(actor, item) || (row.owner_id === actor.id && TASK_OWNER_FIELDS.has(field));
      if (ITEM_CHILD_TABLES.has(t)) return isMine(actor, item);
      return false;
    }
  }
}

/** SEC (F3): deletion is a privileged action, never a field edit. Undo of one's own creation is handled by the Repository. */
export function canDelete(actor: Person): boolean {
  return actor.active !== false && (actor.role === 'admin' || actor.role === 'arrangements_lead');
}

export function canApproveGate(actor: Person) {
  return actor.role === 'measurement_lead' || actor.role === 'admin';
}

export function canSeeWorkload(role: Role) {
  return role === 'arrangements_lead' || role === 'drafting_lead' || role === 'management' || role === 'admin';
}

/** Which items a role can see (export follows the same scope). */
export function visibleItem(actor: Person, item: LegislativeItem): boolean {
  if (actor.role === 'ministry_viewer') return MINISTRY_VIEWER_ENABLED && item.lead_ministry === actor.unit;
  return true;
}
