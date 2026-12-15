-- Local / pilot reference data only. No users, no e-mails, no passwords, no business records.
-- Business demo data (fictional) is loaded by scripts/seed-demo.mjs from src/seed/seed.ts.
insert into app.organizations (id, name, allowed_roles) values
  ('moj', 'משרד המשפטים (דמה)', array['arrangements_lead','drafting_lead','referent','drafter','measurement_lead','management','admin']),
  ('treasury', 'משרד האוצר – אגף התקציבים (דמה)', array['treasury']),
  ('ministry_other', 'משרד ממשלתי אחר (דמה)', array['ministry_viewer'])
on conflict (id) do nothing;
