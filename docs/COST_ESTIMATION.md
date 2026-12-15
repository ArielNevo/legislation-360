# Cost estimation — target $0/month

Supabase Free quotas (from Supabase's published plan data): 500 MB database, 5 GB egress, 50,000 MAU, 500,000 Edge Function invocations, Realtime 200 concurrent connections and 2 M messages, 1 GB storage. Free projects pause after 7 days without activity; no automatic backups. The Free plan does not charge; there is no card on the pilot.

Assumptions per active user per working day: 1 snapshot load (~0.35 MB at pilot size, up to 3.4 MB at 10k records), 30 writes, 30 Realtime messages received. 21 working days.

| | 20 users | 100 users | 500 users |
|---|---|---|---|
| Function invocations / month | ~13,000 | ~65,000 | ~330,000 (66% of quota) |
| Egress / month (pilot size) | ~0.2 GB | ~1 GB | ~4–5 GB (**near the 5 GB limit**) |
| Realtime concurrent | 20 | 100 | up to 500 (**over 200**) |
| Database | < 50 MB | < 100 MB | depends on records; 10k records + 100k audit = 44 MB |
| Monthly cost | **$0** | **$0** | **$0 only with changes**, else Pro ($25/project) |

Breakpoints and mitigations
- Realtime > 200 concurrent: fall back to refresh-on-focus for idle tabs (already implemented) or Pro.
- Egress near 5 GB: incremental sync instead of full snapshots (FUTURE_MIGRATION.md).
- Edge CPU 2 s per request: snapshot audit capped at 5,000 rows; measured p95 328 ms at 10k records.
- Inactivity pause: any sign-in within 7 days keeps it active; resume from the dashboard is free.

Never upgrade without explicit owner approval. Spend cap stays on.
