-- MathArena BrokenArXiv reviewed aliases for the Ai-dex project.
--
-- Applied to the Ai-dex project on 2026-12-09. Rerun it in the SQL editor to restore the rows.
-- It adds the `matharena-brokenarxiv` source row and 9 reviewed aliases. Until it runs, no model
-- page shows a MathArena BrokenArXiv score.
--
-- Source reviewed: MathArena BrokenArXiv overall table fetched 2026-12-09 (12 scored models).
-- 9 rows matched an AI Stats row. 3 had no AI Stats row with the same name
-- and setting and are left unbound.
--
-- Each alias key is the snapshot record's systemId: matharena-brokenarxiv:overall:<data-config>.
-- Each row was matched on the AI Stats display name and its reasoning setting, not on
-- slug suffixes. A base slug often carries the top setting (gpt-6-astra is Max,
-- gemini-4-argon is High). AI Stats rows that share a slug with another row
-- (muse-spark-1-3 and four others) are left out because the binding ignores them.
--
-- The script stops without writing if any AI Stats row below was renamed or removed.
-- It is safe to run twice: existing rows are kept.

begin;

insert into public.intelligence_sources(source_key,display_name,description,homepage_url,license_name)
values ('matharena-brokenarxiv','MathArena BrokenArXiv','Experimental. Accuracy on false statements from arXiv papers that a model should refuse to prove.','https://matharena.ai/?comp=overall--brokenarxiv',null)
on conflict(source_key) do nothing;

create temporary table reviewed_alias(
 aa_slug text not null,aa_name text not null,source_model_key text not null unique,
 source_model_name text not null,provenance text not null
) on commit drop;

insert into reviewed_alias(aa_slug,aa_name,source_model_key,source_model_name,provenance) values
 ('gpt-6-2-astra','GPT-6.2 Astra (Max)','matharena-brokenarxiv:overall:openai/gpt-62-astra','GPT-6.2 Astra, max','Reviewed 2026-12-09. MathArena BrokenArXiv "GPT-6.2 Astra, max" and AI Stats "GPT-6.2 Astra (Max)" have the same model name and reasoning setting.'),
 ('gpt-6-2-sol','GPT-6.2 Sol (Max)','matharena-brokenarxiv:overall:openai/gpt-62-sol','GPT-6.2 Sol, max','Reviewed 2026-12-09. MathArena BrokenArXiv "GPT-6.2 Sol, max" and AI Stats "GPT-6.2 Sol (Max)" have the same model name and reasoning setting.'),
 ('gemini-4-neon-high','Gemini 4 Neon (High)','matharena-brokenarxiv:overall:gemini/gemini-4-neon-high','Gemini 4 Neon, high','Reviewed 2026-12-09. MathArena BrokenArXiv "Gemini 4 Neon, high" and AI Stats "Gemini 4 Neon (High)" have the same model name and reasoning setting.'),
 ('gemini-4-carbon','Gemini 4 Carbon (High)','matharena-brokenarxiv:overall:gemini/gemini-4-carbon','Gemini 4 Carbon, high','Reviewed 2026-12-09. MathArena BrokenArXiv "Gemini 4 Carbon, high" and AI Stats "Gemini 4 Carbon (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-sol','GPT-6.1 Sol (Max)','matharena-brokenarxiv:overall:openai/gpt-61-sol','GPT-6.1 Sol, max','Reviewed 2026-12-09. MathArena BrokenArXiv "GPT-6.1 Sol, max" and AI Stats "GPT-6.1 Sol (Max)" have the same model name and reasoning setting.'),
 ('claude-opus-5-5-high','Claude Opus 5.5 (High, Default Fallback)','matharena-brokenarxiv:overall:anthropic/opus_55_high','Claude-Opus-5.5, high','Reviewed 2026-12-09. MathArena BrokenArXiv "Claude-Opus-5.5, high" and AI Stats "Claude Opus 5.5 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('qwen4-max','Qwen4 Max','matharena-brokenarxiv:overall:qwen/qwen4_max','Qwen4 Max','Reviewed 2026-12-09. MathArena BrokenArXiv "Qwen4 Max" and AI Stats "Qwen4 Max" have the same model name. Neither source records a reasoning setting, and AI Stats has one row for this model.'),
 ('gemini-4-argon','Gemini 4 Argon (High)','matharena-brokenarxiv:overall:gemini/gemini-4-argon','Gemini 4 Argon, high','Reviewed 2026-12-09. MathArena BrokenArXiv "Gemini 4 Argon, high" and AI Stats "Gemini 4 Argon (High)" have the same model name and reasoning setting.'),
 ('muse-spark-open','Muse Spark Open (Xhigh)','matharena-brokenarxiv:overall:meta/muse_spark_open','Muse Spark Open, xhigh','Reviewed 2026-12-09. MathArena BrokenArXiv "Muse Spark Open, xhigh" and AI Stats "Muse Spark Open (Xhigh)" have the same model name and reasoning setting.');

do $$
declare
 expected constant integer := 9;
 resolved integer;
 models integer;
begin
 select count(*),count(distinct native.canonical_model_id) into resolved,models
 from reviewed_alias r
 join public.model_aliases native on native.source_model_key=r.aa_slug and native.source_model_name=r.aa_name
  and native.match_method='source_native' and native.confidence=1
 join public.intelligence_sources aa on aa.id=native.intelligence_source_id and aa.source_key='artificial-analysis';
 if resolved<>expected or models<>expected then
  raise exception 'matharena-brokenarxiv aliases: expected % AI Stats rows, found % rows and % distinct models',expected,resolved,models;
 end if;
end $$;

insert into public.model_aliases(canonical_model_id,intelligence_source_id,source_model_key,source_model_name,match_method,provenance,confidence)
select native.canonical_model_id,target.id,r.source_model_key,r.source_model_name,'explicit_cross_source',r.provenance,1
from reviewed_alias r
join public.model_aliases native on native.source_model_key=r.aa_slug and native.source_model_name=r.aa_name
 and native.match_method='source_native' and native.confidence=1
join public.intelligence_sources aa on aa.id=native.intelligence_source_id and aa.source_key='artificial-analysis'
cross join (select id from public.intelligence_sources where source_key='matharena-brokenarxiv') target
on conflict(intelligence_source_id,source_model_key) do nothing;

-- Expect 9 aliases on 9 distinct models.
select count(*) as aliases,count(distinct alias.canonical_model_id) as models
from public.model_aliases alias
join public.intelligence_sources source on source.id=alias.intelligence_source_id
where source.source_key='matharena-brokenarxiv' and alias.match_method='explicit_cross_source';

commit;
