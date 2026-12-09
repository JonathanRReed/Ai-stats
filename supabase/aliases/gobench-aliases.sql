-- GoBench reviewed aliases for the Ai-dex project.
--
-- Applied to the Ai-dex project on 2026-12-09. Rerun it in the SQL editor to restore the rows.
-- It adds the `gobench` source row and 31 reviewed aliases. Until it runs, no model
-- page shows a GoBench score.
--
-- Source reviewed: GoBench track 1, ratings as of 2026-12-05, players with 14 or more scored games (36 players).
-- 31 rows matched an AI Stats row. 5 had no AI Stats row with the same name
-- and setting and are left unbound.
--
-- Each alias key is the snapshot record's systemId: gobench:track-1:<player>.
-- Each row was matched on the AI Stats display name and its reasoning setting, not on
-- slug suffixes. A base slug often carries the top setting (gpt-6-astra is Max,
-- gemini-4-argon is High). AI Stats rows that share a slug with another row
-- (muse-spark-1-3 and four others) are left out because the binding ignores them.
--
-- The script stops without writing if any AI Stats row below was renamed or removed.
-- It is safe to run twice: existing rows are kept.

begin;

insert into public.intelligence_sources(source_key,display_name,description,homepage_url,license_name)
values ('gobench','GoBench','Experimental. Elo from models playing Go through a multi-turn API (track 1).','https://rolandgao.com/blog/gobench/','MIT')
on conflict(source_key) do nothing;

create temporary table reviewed_alias(
 aa_slug text not null,aa_name text not null,source_model_key text not null unique,
 source_model_name text not null,provenance text not null
) on commit drop;

insert into reviewed_alias(aa_slug,aa_name,source_model_key,source_model_name,provenance) values
 ('gpt-6-astra','GPT-6 Astra (Max)','gobench:track-1:gpt6-astra-max-api-multi','GPT-6 Astra, Max','Reviewed 2026-12-09. GoBench "GPT-6 Astra, Max" and AI Stats "GPT-6 Astra (Max)" have the same model name and reasoning setting.'),
 ('claude-fable-5-2-high','Claude Fable 5.2 (High, Default Fallback)','gobench:track-1:fable-5.2-high-api-multi','Claude Fable 5.2, High','Reviewed 2026-12-09. GoBench "Claude Fable 5.2, High" and AI Stats "Claude Fable 5.2 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('gpt-6-2-astra-high','GPT-6.2 Astra (High)','gobench:track-1:gpt6.2-astra-high-api-multi','GPT-6.2 Astra, High','Reviewed 2026-12-09. GoBench "GPT-6.2 Astra, High" and AI Stats "GPT-6.2 Astra (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-sol','GPT-6.1 Sol (Max)','gobench:track-1:gpt6.1-sol-max-api-multi','GPT-6.1 Sol, Max','Reviewed 2026-12-09. GoBench "GPT-6.1 Sol, Max" and AI Stats "GPT-6.1 Sol (Max)" have the same model name and reasoning setting.'),
 ('gpt-6-2-astra-xhigh','GPT-6.2 Astra (Xhigh)','gobench:track-1:gpt6.2-astra-xhigh-api-multi','GPT-6.2 Astra, Extra high','Reviewed 2026-12-09. GoBench "GPT-6.2 Astra, Extra high" and AI Stats "GPT-6.2 Astra (Xhigh)" have the same model name and reasoning setting.'),
 ('gemini-4-argon','Gemini 4 Argon (High)','gobench:track-1:gemini-4-argon-high-api-multi','Gemini 4 Argon, High','Reviewed 2026-12-09. GoBench "Gemini 4 Argon, High" and AI Stats "Gemini 4 Argon (High)" have the same model name and reasoning setting.'),
 ('gpt-6-astra-low','GPT-6 Astra (Low)','gobench:track-1:gpt6-astra-low-api-multi','GPT-6 Astra, Low','Reviewed 2026-12-09. GoBench "GPT-6 Astra, Low" and AI Stats "GPT-6 Astra (Low)" have the same model name and reasoning setting.'),
 ('claude-opus-5-5-high','Claude Opus 5.5 (High, Default Fallback)','gobench:track-1:claude-opus-5-5-high-api-multi','Claude Opus 5.5, High','Reviewed 2026-12-09. GoBench "Claude Opus 5.5, High" and AI Stats "Claude Opus 5.5 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('claude-fable-5-1','Claude Fable 5.1 (Max, Default Fallback)','gobench:track-1:fable-5.1-max-api-multi','Claude Fable 5.1, Max','Reviewed 2026-12-09. GoBench "Claude Fable 5.1, Max" and AI Stats "Claude Fable 5.1 (Max, Default Fallback)" have the same model name and reasoning setting.'),
 ('claude-opus-5','Claude Opus 5 (Max)','gobench:track-1:opus-5-max-api-multi','Claude Opus 5, Max','Reviewed 2026-12-09. GoBench "Claude Opus 5, Max" and AI Stats "Claude Opus 5 (Max)" have the same model name and reasoning setting.'),
 ('gpt-6-astra-high','GPT-6 Astra (High)','gobench:track-1:gpt6-astra-high-api-multi','GPT-6 Astra, High','Reviewed 2026-12-09. GoBench "GPT-6 Astra, High" and AI Stats "GPT-6 Astra (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-sol-high','GPT-6.1 Sol (High)','gobench:track-1:gpt6.1-sol-high-api-multi','GPT-6.1 Sol, High','Reviewed 2026-12-09. GoBench "GPT-6.1 Sol, High" and AI Stats "GPT-6.1 Sol (High)" have the same model name and reasoning setting.'),
 ('claude-fable-5-1-high','Claude Fable 5.1 (High, Default Fallback)','gobench:track-1:fable-5.1-high-api-multi','Claude Fable 5.1, High','Reviewed 2026-12-09. GoBench "Claude Fable 5.1, High" and AI Stats "Claude Fable 5.1 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('claude-sonnet-5-5-high','Claude Sonnet 5.5 (High, Default Fallback)','gobench:track-1:claude-sonnet-5-5-high-api-multi','Claude Sonnet 5.5, High','Reviewed 2026-12-09. GoBench "Claude Sonnet 5.5, High" and AI Stats "Claude Sonnet 5.5 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('claude-opus-5-high','Claude Opus 5 (High)','gobench:track-1:opus-5-high-api-multi2','Claude Opus 5, High','Reviewed 2026-12-09. GoBench "Claude Opus 5, High" and AI Stats "Claude Opus 5 (High)" have the same model name and reasoning setting.'),
 ('gpt-6-sol','GPT-6 Sol (Max)','gobench:track-1:gpt6-sol-max-api-multi','GPT-6 Sol, Max','Reviewed 2026-12-09. GoBench "GPT-6 Sol, Max" and AI Stats "GPT-6 Sol (Max)" have the same model name and reasoning setting.'),
 ('gpt-5-6-sol','GPT-5.6 Sol (Max)','gobench:track-1:gpt5.6-sol-max-api-multi','GPT-5.6 Sol, Max','Reviewed 2026-12-09. GoBench "GPT-5.6 Sol, Max" and AI Stats "GPT-5.6 Sol (Max)" have the same model name and reasoning setting.'),
 ('gemini-4-neon-low','Gemini 4 Neon (Low)','gobench:track-1:gemini-4-neon-low-api-multi2','gemini-4-neon, Low','Reviewed 2026-12-09. GoBench "gemini-4-neon, Low" and AI Stats "Gemini 4 Neon (Low)" have the same model name and reasoning setting.'),
 ('gpt-5-6-sol-high','GPT-5.6 Sol (High)','gobench:track-1:gpt5.6-sol-high-api-multi4','GPT-5.6 Sol, High','Reviewed 2026-12-09. GoBench "GPT-5.6 Sol, High" and AI Stats "GPT-5.6 Sol (High)" have the same model name and reasoning setting.'),
 ('deepseek-v4-1-flash','DeepSeek V4.1 Flash (Max)','gobench:track-1:DeepSeek-V4.1-Flash-max-api-multi','DeepSeek V4.1 Flash, Max','Reviewed 2026-12-09. GoBench "DeepSeek V4.1 Flash, Max" and AI Stats "DeepSeek V4.1 Flash (Max)" have the same model name and reasoning setting.'),
 ('deepseek-v4-1-flash-1017','DeepSeek V4.1 Flash 1017 (Max)','gobench:track-1:DeepSeek-V4.1-Flash-1017-max-api-multi','DeepSeek-V4.1-Flash-1017, Max','Reviewed 2026-12-09. GoBench "DeepSeek-V4.1-Flash-1017, Max" and AI Stats "DeepSeek V4.1 Flash 1017 (Max)" have the same model name and reasoning setting.'),
 ('gemini-3-8-flash','Gemini 3.8 Flash (High)','gobench:track-1:gemini-3.8-flash-high-api-multi','Gemini 3.8 Flash, High','Reviewed 2026-12-09. GoBench "Gemini 3.8 Flash, High" and AI Stats "Gemini 3.8 Flash (High)" have the same model name and reasoning setting.'),
 ('gpt-6-sol-high','GPT-6 Sol (High)','gobench:track-1:gpt6-sol-high-api-multi2','GPT-6 Sol, High','Reviewed 2026-12-09. GoBench "GPT-6 Sol, High" and AI Stats "GPT-6 Sol (High)" have the same model name and reasoning setting.'),
 ('deepseek-v4-flash','DeepSeek V4 Flash 0731 (Max)','gobench:track-1:DeepSeek-V4-Flash-0731-max-api-multi','DeepSeek V4 Flash 0731, Max','Reviewed 2026-12-09. GoBench "DeepSeek V4 Flash 0731, Max" and AI Stats "DeepSeek V4 Flash 0731 (Max)" have the same model name and reasoning setting.'),
 ('gemini-3-6-flash','Gemini 3.6 Flash (High)','gobench:track-1:gemini-3.6-flash-high-api-multi','Gemini 3.6 Flash, High','Reviewed 2026-12-09. GoBench "Gemini 3.6 Flash, High" and AI Stats "Gemini 3.6 Flash (High)" have the same model name and reasoning setting.'),
 ('gpt-6-luna','GPT-6 Luna (Max)','gobench:track-1:gpt6-luna-max-api-multi','GPT-6 Luna, Max','Reviewed 2026-12-09. GoBench "GPT-6 Luna, Max" and AI Stats "GPT-6 Luna (Max)" have the same model name and reasoning setting.'),
 ('gpt-5-6-luna-high','GPT-5.6 Luna (High)','gobench:track-1:gpt5.6-luna-high-api-multi','GPT-5.6 Luna, High','Reviewed 2026-12-09. GoBench "GPT-5.6 Luna, High" and AI Stats "GPT-5.6 Luna (High)" have the same model name and reasoning setting.'),
 ('gpt-5-6-luna','GPT-5.6 Luna (Max)','gobench:track-1:gpt5.6-luna-max-api-multi','GPT-5.6 Luna, Max','Reviewed 2026-12-09. GoBench "GPT-5.6 Luna, Max" and AI Stats "GPT-5.6 Luna (Max)" have the same model name and reasoning setting.'),
 ('grok-4-6-xhigh','Grok 4.6 (Xhigh)','gobench:track-1:grok-4.6-xhigh-api-multi','Grok 4.6, Extra high','Reviewed 2026-12-09. GoBench "Grok 4.6, Extra high" and AI Stats "Grok 4.6 (Xhigh)" have the same model name and reasoning setting.'),
 ('grok-4-6','Grok 4.6 (High)','gobench:track-1:grok-4.6-high-api-multi2','Grok 4.6, High','Reviewed 2026-12-09. GoBench "Grok 4.6, High" and AI Stats "Grok 4.6 (High)" have the same model name and reasoning setting.'),
 ('gpt-6-luna-high','GPT-6 Luna (High)','gobench:track-1:gpt6-luna-high-api-multi2','GPT-6 Luna, High','Reviewed 2026-12-09. GoBench "GPT-6 Luna, High" and AI Stats "GPT-6 Luna (High)" have the same model name and reasoning setting.');

do $$
declare
 expected constant integer := 31;
 resolved integer;
 models integer;
begin
 select count(*),count(distinct native.canonical_model_id) into resolved,models
 from reviewed_alias r
 join public.model_aliases native on native.source_model_key=r.aa_slug and native.source_model_name=r.aa_name
  and native.match_method='source_native' and native.confidence=1
 join public.intelligence_sources aa on aa.id=native.intelligence_source_id and aa.source_key='artificial-analysis';
 if resolved<>expected or models<>expected then
  raise exception 'gobench aliases: expected % AI Stats rows, found % rows and % distinct models',expected,resolved,models;
 end if;
end $$;

insert into public.model_aliases(canonical_model_id,intelligence_source_id,source_model_key,source_model_name,match_method,provenance,confidence)
select native.canonical_model_id,target.id,r.source_model_key,r.source_model_name,'explicit_cross_source',r.provenance,1
from reviewed_alias r
join public.model_aliases native on native.source_model_key=r.aa_slug and native.source_model_name=r.aa_name
 and native.match_method='source_native' and native.confidence=1
join public.intelligence_sources aa on aa.id=native.intelligence_source_id and aa.source_key='artificial-analysis'
cross join (select id from public.intelligence_sources where source_key='gobench') target
on conflict(intelligence_source_id,source_model_key) do nothing;

-- Expect 31 aliases on 31 distinct models.
select count(*) as aliases,count(distinct alias.canonical_model_id) as models
from public.model_aliases alias
join public.intelligence_sources source on source.id=alias.intelligence_source_id
where source.source_key='gobench' and alias.match_method='explicit_cross_source';

commit;
