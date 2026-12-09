-- LLM Chess reviewed aliases for the Ai-dex project.
--
-- Applied to the Ai-dex project on 2026-12-09. Rerun it in the SQL editor to restore the rows.
-- It adds the `llm-chess` source row and 74 reviewed aliases. Until it runs, no model
-- page shows a LLM Chess score.
--
-- Source reviewed: LLM Chess elo_refined.csv and model_metadata.js fetched 2026-12-09 (172 rated players, leaving out local builds and token-budget runs). Model names and settings come from the publisher metadata, not from name suffixes.
-- 74 rows matched an AI Stats row. 98 had no AI Stats row with the same name
-- and setting and are left unbound.
--
-- Each alias key is the snapshot record's systemId: llm-chess:refined:<Player>.
-- Each row was matched on the AI Stats display name and its reasoning setting, not on
-- slug suffixes. A base slug often carries the top setting (gpt-6-astra is Max,
-- gemini-4-argon is High). AI Stats rows that share a slug with another row
-- (muse-spark-1-3 and four others) are left out because the binding ignores them.
--
-- The script stops without writing if any AI Stats row below was renamed or removed.
-- It is safe to run twice: existing rows are kept.

begin;

insert into public.intelligence_sources(source_key,display_name,description,homepage_url,license_name)
values ('llm-chess','LLM Chess','Experimental. Refined Elo from models playing chess.','https://maxim-saplin.github.io/llm_chess/','Apache-2.0')
on conflict(source_key) do nothing;

create temporary table reviewed_alias(
 aa_slug text not null,aa_name text not null,source_model_key text not null unique,
 source_model_name text not null,provenance text not null
) on commit drop;

insert into reviewed_alias(aa_slug,aa_name,source_model_key,source_model_name,provenance) values
 ('grok-4-7-high','Grok 4.7 (High)','llm-chess:refined:grok-4.7-high','grok-4.7-high','Reviewed 2026-12-09. LLM Chess "grok-4.7-high" and AI Stats "Grok 4.7 (High)" have the same model name and reasoning setting.'),
 ('gpt-5-medium','GPT-5 (Medium)','llm-chess:refined:gpt-5-medium','gpt-5-medium','Reviewed 2026-12-09. LLM Chess "gpt-5-medium" and AI Stats "GPT-5 (Medium)" have the same model name and reasoning setting.'),
 ('gpt-5-mini','GPT-5 mini (High)','llm-chess:refined:gpt-5-mini-high','gpt-5-mini-high','Reviewed 2026-12-09. LLM Chess "gpt-5-mini-high" and AI Stats "GPT-5 mini (High)" have the same model name and reasoning setting.'),
 ('gemini-4-argon','Gemini 4 Argon (High)','llm-chess:refined:gemini-4-argon-high','gemini-4-argon-high','Reviewed 2026-12-09. LLM Chess "gemini-4-argon-high" and AI Stats "Gemini 4 Argon (High)" have the same model name and reasoning setting.'),
 ('gemini-3-5-flash-medium','Gemini 3.5 Flash (Medium)','llm-chess:refined:gemini-3.5-flash-medium','gemini-3.5-flash-medium','Reviewed 2026-12-09. LLM Chess "gemini-3.5-flash-medium" and AI Stats "Gemini 3.5 Flash (Medium)" have the same model name and reasoning setting.'),
 ('gpt-6-astra-high','GPT-6 Astra (High)','llm-chess:refined:gpt-6-astra-high','gpt-6-astra-high','Reviewed 2026-12-09. LLM Chess "gpt-6-astra-high" and AI Stats "GPT-6 Astra (High)" have the same model name and reasoning setting.'),
 ('gpt-5-4-low','GPT-5.4 (Low)','llm-chess:refined:gpt-5.4-low','gpt-5.4-low','Reviewed 2026-12-09. LLM Chess "gpt-5.4-low" and AI Stats "GPT-5.4 (Low)" have the same model name and reasoning setting.'),
 ('claude-sonnet-5-5-high','Claude Sonnet 5.5 (High, Default Fallback)','llm-chess:refined:claude-sonnet-5-5-high','claude-sonnet-5-5-high','Reviewed 2026-12-09. LLM Chess "claude-sonnet-5-5-high" and AI Stats "Claude Sonnet 5.5 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('gpt-5-6-terra-medium','GPT-5.6 Terra (Medium)','llm-chess:refined:gpt-5.6-terra-medium','gpt-5.6-terra-medium','Reviewed 2026-12-09. LLM Chess "gpt-5.6-terra-medium" and AI Stats "GPT-5.6 Terra (Medium)" have the same model name and reasoning setting.'),
 ('gpt-6-2-astra-high','GPT-6.2 Astra (High)','llm-chess:refined:gpt-6.2-astra-high','gpt-6.2-astra-high','Reviewed 2026-12-09. LLM Chess "gpt-6.2-astra-high" and AI Stats "GPT-6.2 Astra (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-terra-high','GPT-6.1 Terra (High)','llm-chess:refined:gpt-6.1-terra-high','gpt-6.1-terra-high','Reviewed 2026-12-09. LLM Chess "gpt-6.1-terra-high" and AI Stats "GPT-6.1 Terra (High)" have the same model name and reasoning setting.'),
 ('claude-opus-4-5','Claude Opus 4.5 (Non-reasoning)','llm-chess:refined:claude-opus-4-5','claude-opus-4-5','Reviewed 2026-12-09. LLM Chess "claude-opus-4-5" and AI Stats "Claude Opus 4.5 (Non-reasoning)" have the same model name and reasoning setting.'),
 ('gpt-5-nano','GPT-5 nano (High)','llm-chess:refined:gpt-5-nano-high','gpt-5-nano-high','Reviewed 2026-12-09. LLM Chess "gpt-5-nano-high" and AI Stats "GPT-5 nano (High)" have the same model name and reasoning setting.'),
 ('gpt-6-luna-xhigh','GPT-6 Luna (Xhigh)','llm-chess:refined:gpt-6-luna-xhigh','gpt-6-luna-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-6-luna-xhigh" and AI Stats "GPT-6 Luna (Xhigh)" have the same model name and reasoning setting.'),
 ('gpt-5-2-medium','GPT-5.2 (Medium)','llm-chess:refined:gpt-5.2-medium','gpt-5.2-medium','Reviewed 2026-12-09. LLM Chess "gpt-5.2-medium" and AI Stats "GPT-5.2 (Medium)" have the same model name and reasoning setting.'),
 ('claude-opus-5-5-high','Claude Opus 5.5 (High, Default Fallback)','llm-chess:refined:claude-opus-5-5-high','claude-opus-5-5-high','Reviewed 2026-12-09. LLM Chess "claude-opus-5-5-high" and AI Stats "Claude Opus 5.5 (High, Default Fallback)" have the same model name and reasoning setting.'),
 ('gpt-4-1-mini','GPT-4.1 mini','llm-chess:refined:gpt-4.1-mini','gpt-4.1-mini','Reviewed 2026-12-09. LLM Chess "gpt-4.1-mini" and AI Stats "GPT-4.1 mini" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('gpt-oss-20b','gpt-oss-20b (High)','llm-chess:refined:gpt-oss-20b-high','gpt-oss-20b-high','Reviewed 2026-12-09. LLM Chess "gpt-oss-20b-high" and AI Stats "gpt-oss-20b (High)" have the same model name and reasoning setting.'),
 ('gpt-5-6-sol-high','GPT-5.6 Sol (High)','llm-chess:refined:gpt-5.6-sol-high','gpt-5.6-sol-high','Reviewed 2026-12-09. LLM Chess "gpt-5.6-sol-high" and AI Stats "GPT-5.6 Sol (High)" have the same model name and reasoning setting.'),
 ('grok-4-1-fast','Grok 4.1 Fast (Non-reasoning)','llm-chess:refined:grok-4-1-fast-non-reasoning','grok-4-1-fast-non-reasoning','Reviewed 2026-12-09. LLM Chess "grok-4-1-fast-non-reasoning" and AI Stats "Grok 4.1 Fast (Non-reasoning)" have the same model name and reasoning setting.'),
 ('gpt-5-6-luna-xhigh','GPT-5.6 Luna (Xhigh)','llm-chess:refined:gpt-5.6-luna-xhigh','gpt-5.6-luna-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-5.6-luna-xhigh" and AI Stats "GPT-5.6 Luna (Xhigh)" have the same model name and reasoning setting.'),
 ('gpt-5-low','GPT-5 (Low)','llm-chess:refined:gpt-5-low','gpt-5-low','Reviewed 2026-12-09. LLM Chess "gpt-5-low" and AI Stats "GPT-5 (Low)" have the same model name and reasoning setting.'),
 ('gemini-4-neon-high','Gemini 4 Neon (High)','llm-chess:refined:gemini-4-neon-high','gemini-4-neon-high','Reviewed 2026-12-09. LLM Chess "gemini-4-neon-high" and AI Stats "Gemini 4 Neon (High)" have the same model name and reasoning setting.'),
 ('deepseek-v3-2','DeepSeek V3.2 (Non-reasoning)','llm-chess:refined:deepseek-V3.2_non-reasoning','deepseek-V3.2_non-reasoning','Reviewed 2026-12-09. LLM Chess "deepseek-V3.2_non-reasoning" and AI Stats "DeepSeek V3.2 (Non-reasoning)" have the same model name and reasoning setting.'),
 ('gemini-4-hydrogen-high','Gemini 4 Hydrogen (High)','llm-chess:refined:gemini-4-hydrogen-high','gemini-4-hydrogen-high','Reviewed 2026-12-09. LLM Chess "gemini-4-hydrogen-high" and AI Stats "Gemini 4 Hydrogen (High)" have the same model name and reasoning setting.'),
 ('gpt-6-2-sol-high','GPT-6.2 Sol (High)','llm-chess:refined:gpt-6.2-sol-high','gpt-6.2-sol-high','Reviewed 2026-12-09. LLM Chess "gpt-6.2-sol-high" and AI Stats "GPT-6.2 Sol (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-sol-high','GPT-6.1 Sol (High)','llm-chess:refined:gpt-6.1-sol-high','gpt-6.1-sol-high','Reviewed 2026-12-09. LLM Chess "gpt-6.1-sol-high" and AI Stats "GPT-6.1 Sol (High)" have the same model name and reasoning setting.'),
 ('gemini-3-8-flash-medium','Gemini 3.8 Flash (Medium)','llm-chess:refined:gemini-3.8-flash-medium','gemini-3.8-flash-medium','Reviewed 2026-12-09. LLM Chess "gemini-3.8-flash-medium" and AI Stats "Gemini 3.8 Flash (Medium)" have the same model name and reasoning setting.'),
 ('gpt-5-mini-medium','GPT-5 mini (Medium)','llm-chess:refined:gpt-5-mini-medium','gpt-5-mini-medium','Reviewed 2026-12-09. LLM Chess "gpt-5-mini-medium" and AI Stats "GPT-5 mini (Medium)" have the same model name and reasoning setting.'),
 ('gpt-5-1-codex-mini','GPT-5.1 Codex mini (High)','llm-chess:refined:gpt-5.1-codex-mini-high','gpt-5.1-codex-mini-high','Reviewed 2026-12-09. LLM Chess "gpt-5.1-codex-mini-high" and AI Stats "GPT-5.1 Codex mini (High)" have the same model name and reasoning setting.'),
 ('gpt-oss-120b-low','gpt-oss-120b (Low)','llm-chess:refined:gpt-oss-120b-low','gpt-oss-120b-low','Reviewed 2026-12-09. LLM Chess "gpt-oss-120b-low" and AI Stats "gpt-oss-120b (Low)" have the same model name and reasoning setting.'),
 ('gemini-3-7-flash','Gemini 3.7 Flash (High)','llm-chess:refined:gemini-3.7-flash-high','gemini-3.7-flash-high','Reviewed 2026-12-09. LLM Chess "gemini-3.7-flash-high" and AI Stats "Gemini 3.7 Flash (High)" have the same model name and reasoning setting.'),
 ('gpt-6-sol-high','GPT-6 Sol (High)','llm-chess:refined:gpt-6-sol-high','gpt-6-sol-high','Reviewed 2026-12-09. LLM Chess "gpt-6-sol-high" and AI Stats "GPT-6 Sol (High)" have the same model name and reasoning setting.'),
 ('gpt-6-luna-high','GPT-6 Luna (High)','llm-chess:refined:gpt-6-luna-high','gpt-6-luna-high','Reviewed 2026-12-09. LLM Chess "gpt-6-luna-high" and AI Stats "GPT-6 Luna (High)" have the same model name and reasoning setting.'),
 ('gpt-5-5-medium','GPT-5.5 (Medium)','llm-chess:refined:gpt-5.5-medium','gpt-5.5-medium','Reviewed 2026-12-09. LLM Chess "gpt-5.5-medium" and AI Stats "GPT-5.5 (Medium)" have the same model name and reasoning setting.'),
 ('gpt-oss-120b','gpt-oss-120b (High)','llm-chess:refined:gpt-oss-120b-high','gpt-oss-120b-high','Reviewed 2026-12-09. LLM Chess "gpt-oss-120b-high" and AI Stats "gpt-oss-120b (High)" have the same model name and reasoning setting.'),
 ('gpt-oss-20b-low','gpt-oss-20b (Low)','llm-chess:refined:gpt-oss-20b-low','gpt-oss-20b-low','Reviewed 2026-12-09. LLM Chess "gpt-oss-20b-low" and AI Stats "gpt-oss-20b (Low)" have the same model name and reasoning setting.'),
 ('gemini-3-6-flash','Gemini 3.6 Flash (High)','llm-chess:refined:gemini-3.6-flash-high','gemini-3.6-flash-high','Reviewed 2026-12-09. LLM Chess "gemini-3.6-flash-high" and AI Stats "Gemini 3.6 Flash (High)" have the same model name and reasoning setting.'),
 ('gpt-5-6-terra-high','GPT-5.6 Terra (High)','llm-chess:refined:gpt-5.6-terra-high','gpt-5.6-terra-high','Reviewed 2026-12-09. LLM Chess "gpt-5.6-terra-high" and AI Stats "GPT-5.6 Terra (High)" have the same model name and reasoning setting.'),
 ('gpt-5-6-terra-xhigh','GPT-5.6 Terra (Xhigh)','llm-chess:refined:gpt-5.6-terra-xhigh','gpt-5.6-terra-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-5.6-terra-xhigh" and AI Stats "GPT-5.6 Terra (Xhigh)" have the same model name and reasoning setting.'),
 ('claude-opus-5-high','Claude Opus 5 (High)','llm-chess:refined:claude-opus-5_adaptive-thinking-high','claude-opus-5_adaptive-thinking-high','Reviewed 2026-12-09. LLM Chess "claude-opus-5_adaptive-thinking-high" and AI Stats "Claude Opus 5 (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-sol-xhigh','GPT-6.1 Sol (Xhigh)','llm-chess:refined:gpt-6.1-sol-xhigh','gpt-6.1-sol-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-6.1-sol-xhigh" and AI Stats "GPT-6.1 Sol (Xhigh)" have the same model name and reasoning setting.'),
 ('qwen4-35b-a3b','Qwen4 35B A3B (Xhigh)','llm-chess:refined:qwen4-35b-a3b-xhigh','qwen4-35b-a3b-xhigh','Reviewed 2026-12-09. LLM Chess "qwen4-35b-a3b-xhigh" and AI Stats "Qwen4 35B A3B (Xhigh)" have the same model name and reasoning setting.'),
 ('grok-4-6','Grok 4.6 (High)','llm-chess:refined:grok-4.6-high','grok-4.6-high','Reviewed 2026-12-09. LLM Chess "grok-4.6-high" and AI Stats "Grok 4.6 (High)" have the same model name and reasoning setting.'),
 ('grok-4-3','Grok 4.3 (High)','llm-chess:refined:grok-4.3-high','grok-4.3-high','Reviewed 2026-12-09. LLM Chess "grok-4.3-high" and AI Stats "Grok 4.3 (High)" have the same model name and reasoning setting.'),
 ('gpt-5-6-sol-xhigh','GPT-5.6 Sol (Xhigh)','llm-chess:refined:gpt-5.6-sol-xhigh','gpt-5.6-sol-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-5.6-sol-xhigh" and AI Stats "GPT-5.6 Sol (Xhigh)" have the same model name and reasoning setting.'),
 ('gemini-3-8-flash','Gemini 3.8 Flash (High)','llm-chess:refined:gemini-3.8-flash-high','gemini-3.8-flash-high','Reviewed 2026-12-09. LLM Chess "gemini-3.8-flash-high" and AI Stats "Gemini 3.8 Flash (High)" have the same model name and reasoning setting.'),
 ('gpt-6-1-terra-xhigh','GPT-6.1 Terra (Xhigh)','llm-chess:refined:gpt-6.1-terra-xhigh','gpt-6.1-terra-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-6.1-terra-xhigh" and AI Stats "GPT-6.1 Terra (Xhigh)" have the same model name and reasoning setting.'),
 ('gpt-5-6-luna-medium','GPT-5.6 Luna (Medium)','llm-chess:refined:gpt-5.6-luna-medium','gpt-5.6-luna-medium','Reviewed 2026-12-09. LLM Chess "gpt-5.6-luna-medium" and AI Stats "GPT-5.6 Luna (Medium)" have the same model name and reasoning setting.'),
 ('claude-haiku-5-5-high','Claude Haiku 5.5 (High)','llm-chess:refined:claude-haiku-5-5-high','claude-haiku-5-5-high','Reviewed 2026-12-09. LLM Chess "claude-haiku-5-5-high" and AI Stats "Claude Haiku 5.5 (High)" have the same model name and reasoning setting.'),
 ('gpt-6-astra-xhigh','GPT-6 Astra (Xhigh)','llm-chess:refined:gpt-6-astra-xhigh','gpt-6-astra-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-6-astra-xhigh" and AI Stats "GPT-6 Astra (Xhigh)" have the same model name and reasoning setting.'),
 ('gpt-5-6-luna-high','GPT-5.6 Luna (High)','llm-chess:refined:gpt-5.6-luna-high','gpt-5.6-luna-high','Reviewed 2026-12-09. LLM Chess "gpt-5.6-luna-high" and AI Stats "GPT-5.6 Luna (High)" have the same model name and reasoning setting.'),
 ('gpt-5-5-high','GPT-5.5 (High)','llm-chess:refined:gpt-5.5-high','gpt-5.5-high','Reviewed 2026-12-09. LLM Chess "gpt-5.5-high" and AI Stats "GPT-5.5 (High)" have the same model name and reasoning setting.'),
 ('gemini-3-pro','Gemini 3 Pro Preview (High)','llm-chess:refined:gemini-3-pro-preview-high','gemini-3-pro-preview-high','Reviewed 2026-12-09. LLM Chess "gemini-3-pro-preview-high" and AI Stats "Gemini 3 Pro Preview (High)" have the same model name and reasoning setting.'),
 ('gpt-5-nano-medium','GPT-5 nano (Medium)','llm-chess:refined:gpt-5-nano-medium','gpt-5-nano-medium','Reviewed 2026-12-09. LLM Chess "gpt-5-nano-medium" and AI Stats "GPT-5 nano (Medium)" have the same model name and reasoning setting.'),
 ('gpt-6-2-sol-xhigh','GPT-6.2 Sol (Xhigh)','llm-chess:refined:gpt-6.2-sol-xhigh','gpt-6.2-sol-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-6.2-sol-xhigh" and AI Stats "GPT-6.2 Sol (Xhigh)" have the same model name and reasoning setting.'),
 ('gpt-5-6-sol-medium','GPT-5.6 Sol (Medium)','llm-chess:refined:gpt-5.6-sol-medium','gpt-5.6-sol-medium','Reviewed 2026-12-09. LLM Chess "gpt-5.6-sol-medium" and AI Stats "GPT-5.6 Sol (Medium)" have the same model name and reasoning setting.'),
 ('grok-4-fast','Grok 4 Fast (Non-reasoning)','llm-chess:refined:grok-4-fast-non-reasoning','grok-4-fast-non-reasoning','Reviewed 2026-12-09. LLM Chess "grok-4-fast-non-reasoning" and AI Stats "Grok 4 Fast (Non-reasoning)" have the same model name and reasoning setting.'),
 ('muse-ember-xhigh','Muse Ember (Xhigh)','llm-chess:refined:muse-ember-xhigh','muse-ember-xhigh','Reviewed 2026-12-09. LLM Chess "muse-ember-xhigh" and AI Stats "Muse Ember (Xhigh)" have the same model name and reasoning setting.'),
 ('gpt-4-1','GPT-4.1','llm-chess:refined:gpt-4.1','gpt-4.1','Reviewed 2026-12-09. LLM Chess "gpt-4.1" and AI Stats "GPT-4.1" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('o4-mini','o4-mini (High)','llm-chess:refined:o4-mini-high','o4-mini-high','Reviewed 2026-12-09. LLM Chess "o4-mini-high" and AI Stats "o4-mini (High)" have the same model name and reasoning setting.'),
 ('gpt-4o-mini','GPT-4o mini','llm-chess:refined:gpt-4o-mini','gpt-4o-mini','Reviewed 2026-12-09. LLM Chess "gpt-4o-mini" and AI Stats "GPT-4o mini" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('gpt-4-turbo','GPT-4 Turbo','llm-chess:refined:gpt-4-turbo','gpt-4-turbo','Reviewed 2026-12-09. LLM Chess "gpt-4-turbo" and AI Stats "GPT-4 Turbo" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('claude-3-7-sonnet','Claude 3.7 Sonnet (Non-reasoning)','llm-chess:refined:claude-3-7-sonnet','claude-3-7-sonnet','Reviewed 2026-12-09. LLM Chess "claude-3-7-sonnet" and AI Stats "Claude 3.7 Sonnet (Non-reasoning)" have the same model name and reasoning setting.'),
 ('claude-3-5-haiku','Claude 3.5 Haiku','llm-chess:refined:claude-3-5-haiku','claude-3-5-haiku','Reviewed 2026-12-09. LLM Chess "claude-3-5-haiku" and AI Stats "Claude 3.5 Haiku" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('o3-mini-high','o3-mini (High)','llm-chess:refined:o3-mini-high','o3-mini-high','Reviewed 2026-12-09. LLM Chess "o3-mini-high" and AI Stats "o3-mini (High)" have the same model name and reasoning setting.'),
 ('claude-3-sonnet','Claude 3 Sonnet','llm-chess:refined:claude-3-sonnet','claude-3-sonnet','Reviewed 2026-12-09. LLM Chess "claude-3-sonnet" and AI Stats "Claude 3 Sonnet" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('gemini-2-5-pro','Gemini 2.5 Pro','llm-chess:refined:gemini-2.5-pro','gemini-2.5-pro','Reviewed 2026-12-09. LLM Chess "gemini-2.5-pro" and AI Stats "Gemini 2.5 Pro" have the same model name. Neither source records a reasoning setting, and AI Stats has one row for this model.'),
 ('deepseek-v3-0324','DeepSeek V3 0324','llm-chess:refined:deepseek-v3-0324','deepseek-v3-0324','Reviewed 2026-12-09. LLM Chess "deepseek-v3-0324" and AI Stats "DeepSeek V3 0324" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('gpt-4','GPT-4','llm-chess:refined:gpt-4','gpt-4','Reviewed 2026-12-09. LLM Chess "gpt-4" and AI Stats "GPT-4" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('o1-preview','o1-preview','llm-chess:refined:o1-preview','o1-preview','Reviewed 2026-12-09. LLM Chess "o1-preview" and AI Stats "o1-preview" have the same model name. Neither source records a reasoning setting, and AI Stats has one row for this model.'),
 ('o1-mini','o1-mini','llm-chess:refined:o1-mini','o1-mini','Reviewed 2026-12-09. LLM Chess "o1-mini" and AI Stats "o1-mini" have the same model name. Neither source records a reasoning setting, and AI Stats has one row for this model.'),
 ('claude-3-opus','Claude 3 Opus','llm-chess:refined:claude-3-opus','claude-3-opus','Reviewed 2026-12-09. LLM Chess "claude-3-opus" and AI Stats "Claude 3 Opus" have the same model name. LLM Chess records reasoning off, and AI Stats has one row for this model with no reasoning setting.'),
 ('gpt-6-sol-xhigh','GPT-6 Sol (Xhigh)','llm-chess:refined:gpt-6-sol-xhigh','gpt-6-sol-xhigh','Reviewed 2026-12-09. LLM Chess "gpt-6-sol-xhigh" and AI Stats "GPT-6 Sol (Xhigh)" have the same model name and reasoning setting.');

do $$
declare
 expected constant integer := 74;
 resolved integer;
 models integer;
begin
 select count(*),count(distinct native.canonical_model_id) into resolved,models
 from reviewed_alias r
 join public.model_aliases native on native.source_model_key=r.aa_slug and native.source_model_name=r.aa_name
  and native.match_method='source_native' and native.confidence=1
 join public.intelligence_sources aa on aa.id=native.intelligence_source_id and aa.source_key='artificial-analysis';
 if resolved<>expected or models<>expected then
  raise exception 'llm-chess aliases: expected % AI Stats rows, found % rows and % distinct models',expected,resolved,models;
 end if;
end $$;

insert into public.model_aliases(canonical_model_id,intelligence_source_id,source_model_key,source_model_name,match_method,provenance,confidence)
select native.canonical_model_id,target.id,r.source_model_key,r.source_model_name,'explicit_cross_source',r.provenance,1
from reviewed_alias r
join public.model_aliases native on native.source_model_key=r.aa_slug and native.source_model_name=r.aa_name
 and native.match_method='source_native' and native.confidence=1
join public.intelligence_sources aa on aa.id=native.intelligence_source_id and aa.source_key='artificial-analysis'
cross join (select id from public.intelligence_sources where source_key='llm-chess') target
on conflict(intelligence_source_id,source_model_key) do nothing;

-- Expect 74 aliases on 74 distinct models.
select count(*) as aliases,count(distinct alias.canonical_model_id) as models
from public.model_aliases alias
join public.intelligence_sources source on source.id=alias.intelligence_source_id
where source.source_key='llm-chess' and alias.match_method='explicit_cross_source';

commit;
