# ADR 0004 — Realtime on a metadata-only change feed

Status: accepted · 2026-12-15

Context. Users must see others' changes without polling, but Realtime on business tables would bypass the core's field-level filtering.

Decision. `l360_apply` inserts into `public.change_feed` only the table name. RLS lets a reader see an event only for tables visible to their role. On an event the client re-reads its own filtered snapshot from the Edge Function (skipped while it has unsaved writes). Focus/online also trigger a refresh.

Consequences. + no data leaks through Realtime; Free limits (200 concurrent, 2 M messages) are ample for the pilot. − a refresh per event costs one function call and some egress; incremental sync is the next step.
