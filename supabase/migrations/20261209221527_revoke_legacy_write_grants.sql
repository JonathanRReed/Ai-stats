-- Applied to Ai-dex on 2026-12-09 as version 20261209221527 (the revoke statement only).
-- Before the change, all seven relations had the same grants:
-- {postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}
-- No client depended on them: none of the tables has a write policy for anon or authenticated.
revoke insert, update, delete, truncate, references, trigger on table
  public.aa_fetches, public.aa_models, public.epoch_benchmark_runs,
  public.epoch_benchmarks, public.epoch_data_files, public.epoch_models, public.models_public
from anon, authenticated;

-- Verify after applying. Expect zero rows, including grants inherited from other roles.
select r.role_name, c.oid::regclass as relation, p.privilege
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
cross join (values ('anon'), ('authenticated')) r(role_name)
cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(privilege)
where n.nspname = 'public'
  and c.relname in ('aa_fetches', 'aa_models', 'epoch_benchmark_runs', 'epoch_benchmarks',
    'epoch_data_files', 'epoch_models', 'models_public')
  and pg_catalog.has_table_privilege(r.role_name, c.oid, p.privilege)
order by r.role_name, relation, p.privilege;

-- Rollback to the reviewed grants:
-- grant insert, update, delete, truncate, references, trigger on table
--   public.aa_fetches, public.aa_models, public.epoch_benchmark_runs,
--   public.epoch_benchmarks, public.epoch_data_files, public.epoch_models, public.models_public
-- to anon, authenticated;
