/// <reference types="bun" />

import { expect, test } from "bun:test";
import { modelNameParts } from "./model-name-parts";
import type { AaModel, EpochBenchmarkRun } from "./supabase";
import {
  buildModelJsonLd,
  buildModelPageRecord,
  buildModelPageRecords,
  matchEpochRuns,
  modelPageSlug,
  modelRecordToText,
  formatEpochScore,
} from "./model-pages";

const NO_FACTS = { results: [], taskCostUsd: null, releaseDate: null };
const model = (overrides: Partial<AaModel>): AaModel =>
  ({
    id: "id-1",
    name: "Test Model 1",
    slug: "test-model-1",
    creator_id: null,
    creator_name: "Test Labs",
    creator_slug: "test-labs",
    evaluations: null,
    aa_intelligence_index: 42.5,
    aa_coding_index: 40,
    aa_math_index: 50,
    mmlu_pro: 0.81,
    gpqa: 0.7,
    hle: null,
    livecodebench: null,
    scicode: null,
    math_500: null,
    aime: null,
    pricing: null,
    price_1m_blended_3_to_1: 2.5,
    price_1m_input_tokens: 1,
    price_1m_output_tokens: 7,
    median_output_tokens_per_second: 88.4,
    median_time_to_first_token_seconds: 0.42,
    median_time_to_first_answer_token: null,
    first_seen: "2026-06-01T00:00:00+00:00",
    last_seen: "2026-09-04T00:00:06+00:00",
    ...overrides,
  }) as AaModel;

test("slugs come from the AA slug and fall back to the name", () => {
  expect(modelPageSlug({ slug: "gpt-6-astra", name: "GPT-6 Astra", id: "x" })).toBe("gpt-6-astra");
  expect(modelPageSlug({ slug: null, name: "Claude Fable 5.1 (Max Effort)", id: "x" })).toBe("claude-fable-5-1-max-effort");
  expect(modelPageSlug({ slug: null, name: null, id: "9b16-6bf3" })).toBe("9b16-6bf3");
});

test('Epoch score formatting preserves units, zero, missing values, and small nonzero values',()=>{
 expect(formatEpochScore(0.5,'native')).toBe('0.5');
 expect(formatEpochScore(0.5,'percent')).toBe('0.5%');
 expect(formatEpochScore(0.5,'fraction')).toBe('50%');
 expect(formatEpochScore(0,'native')).toBe('0');
 expect(formatEpochScore(null,'native')).toBe('Not available');
 expect(formatEpochScore(0.000004,'percent')).toBe('0.000004%');
});

test("colliding slugs get a numeric suffix instead of overwriting a page", () => {
  const records = buildModelPageRecords([
    model({ id: "a", slug: "same" }),
    model({ id: "b", slug: "same" }),
    model({ id: "c", slug: "Same" }),
  ]);
  expect(records.map((record) => record.slug)).toEqual(["same", "same-2", "same-3"]);
  expect(records[1].path).toBe("/models/same-2");
});

test("the record carries the receipt, the sibling routes, and only real values", () => {
  const [record] = buildModelPageRecords(
    [
      model({
        openrouter_id: "test-labs/test-model-1",
        openrouter_context_length: 200000,
        hf_model_id: "test-labs/test-model-1",
        litellm_model_id: "test-model-1",
        litellm_supports_function_calling: true,
      }),
    ],
    {
      verifiedBindings:{"id-1":{polibench:"test-labs/test-model-1"}},
      poliBench: {
        models: [
          {
            modelSlug: "test-labs/test-model-1",
            label: "Test Model 1",
            status: "completed",
            evidenceLabel: "Live operational model-output evidence",
            completionRate: 99.1,
            robustness: 91.2,
            lastRunFinishedAt: Date.UTC(2026, 7, 30),
          },
        ],
      } as never,
    },
  );

  expect(record.url).toBe("https://aistats.jonathanrreed.com/models/test-model-1");
  expect(record.lastSeenDate).toBe("2026-09-04");
  expect(record.pricing.find((m) => m.key === "price_1m_input_tokens")?.value).toBe(1);
  expect(record.benchmarks.find((m) => m.key === "hle")?.value).toBeNull();
  expect(record.catalog.capabilities).toContain("Tool calls");
  expect(record.routes.promptInfo).toBe("https://prompt-info.helloworldfirm.com/?model=test-labs%2Ftest-model-1");
  expect(record.routes.poliBench).toBe("https://polibench.jonathanrreed.com/v1/models/test-labs/test-model-1/");
  expect(record.routes.aiDragRace).toContain("provider=openrouter");
  expect(record.poliBench?.url).toBe("https://polibench.jonathanrreed.com/v1/models/test-labs/test-model-1/");
  expect(record.aliases.map((alias) => alias.sourceKey)).toEqual([
    "artificial_analysis",
    "openrouter",
    "huggingface",
    "litellm",
    "polibench",
  ]);
});

test("Epoch runs require explicitly verified native versions", () => {
  const runs = matchEpochRuns(
    { name: "Test Model 1", slug: "test-model-1" },
    [
      { id: "r1", model_version: "test-model-1", benchmark_id: "b1", score: 0.55, score_unit:'fraction', benchmark_version:'2026-1', conditions:{shots:5,format:'diff'}, release_date: null, organization: null, country: null, stderr: 0.02, source_name: "Epoch AI", source_link: "https://epoch.ai/x" },
      { id: "r2", model_version: "Other", benchmark_id: "b1", score: 0.9, release_date: null, organization: null, country: null, stderr: null },
    ],
    [{ id: "b1", slug: "gpqa_diamond", name: "GPQA Diamond", description: null, source: null }],
    ["test-model-1"],
  );
  expect(runs).toHaveLength(1);
  expect(runs[0]).toMatchObject({ benchmark: "GPQA Diamond", score: 0.55, stderr: 0.02, scoreUnit:'fraction', benchmarkVersion:'2026-1', conditions:{shots:5,format:'diff'}, sourceLink: "https://epoch.ai/x" });
});

test('Epoch score payload parsing rejects booleans and whitespace-as-zero',()=>{
 const runs=matchEpochRuns({name:'Test',slug:'test'},[
  {id:'bool',model_version:'test',benchmark_id:'b',score:true as unknown as number,release_date:null,organization:null,country:null,stderr:' ' as unknown as number},
  {id:'numeric',model_version:'test',benchmark_id:'b',score:'0.7' as unknown as number,release_date:null,organization:null,country:null,stderr:null,score_unit:'percent'},
 ],[{id:'b',slug:'b',name:'B',description:null,source:null}],['test']);
 expect(runs.map(run=>[run.score,run.stderr])).toEqual([[null,null],[.7,null]]);
});

test("VPCT runs link to Epoch's published benchmark when the creator site is unavailable", () => {
  const runs = matchEpochRuns(
    { name: "Test Model 1", slug: "test-model-1" },
    [{
      id: "vpct-run",
      model_version: "Test Model 1",
      benchmark_id: "vpct",
      score: 0.6,
      release_date: null,
      organization: null,
      country: null,
      stderr: null,
      source_name: "VPCT",
      source_link: "https://cbrower.dev/vpct",
    }],
    [{ id: "vpct", slug: "vpct_external", name: "VPCT", description: null, source: null }],
    ["Test Model 1"],
  );
  expect(runs[0]).toMatchObject({
    benchmark: "VPCT",
    score: 0.6,
    sourceName: "Epoch AI VPCT benchmark",
    sourceLink: "https://epoch.ai/benchmarks/vpct",
  });

  const mmluRuns = matchEpochRuns(
    { name: "Inflection-1", slug: "inflection-1" },
    [{
      id: "mmlu-run",
      model_version: "Inflection-1",
      benchmark_id: "mmlu_external",
      score: 0.727,
      release_date: null,
      organization: "Inflection AI",
      country: null,
      stderr: null,
      source_name: "Inflection-1",
      source_link: "https://inflection.ai/blog/inflection-1",
    }],
    [{ id: "mmlu_external", slug: "mmlu_external", name: "MMLU", description: null, source: null }],
    ["Inflection-1"],
  );
  expect(mmluRuns[0]).toMatchObject({
    benchmark: "MMLU",
    score: 0.727,
    sourceName: "Inflection-1",
    sourceLink: null,
  });
});

test("the JSON-LD graph exposes a Dataset with a download and measured variables", () => {
  const [record] = buildModelPageRecords([model({ openrouter_id: "test-labs/test-model-1" })]);
  const graph = buildModelJsonLd(record, NO_FACTS);
  const dataset = graph.find((node) => node["@type"] === "Dataset") as Record<string, unknown>;
  const modelEntity = graph.find((node) => node["@id"] === `${record.url}#model`) as Record<string, unknown>;

  expect(dataset.dateModified).toBe("2026-09-04");
  expect(dataset.temporalCoverage).toBe("2026-06-01/2026-09-04");
  expect(dataset.creator).toEqual({ "@id": "https://jonathanrreed.com/about/#person" });
  expect(dataset.includedInDataCatalog).toMatchObject({
    "@type": "DataCatalog",
    name: "AI Stats",
    url: "https://aistats.jonathanrreed.com/",
  });
  expect(dataset.license).toBe("https://aistats.jonathanrreed.com/about#data-use");
  expect((dataset.distribution as Array<{ contentUrl: string }>)[0].contentUrl).toBe(
    "https://aistats.jonathanrreed.com/api/model-pages/test-model-1.json",
  );
  const measured = dataset.variableMeasured as Array<{ propertyID: string; value: number }>;
  expect(measured.some((entry) => entry.propertyID === "hle")).toBe(false);
  expect(measured.find((entry) => entry.propertyID === "median_output_tokens_per_second")?.value).toBe(88.4);
  expect(modelEntity["@type"]).toBe("Thing");
  expect(modelEntity.sameAs).toEqual(["https://openrouter.ai/test-labs/test-model-1"]);
  expect(graph.some((node) => node["@type"] === "SoftwareApplication")).toBe(false);
  expect(graph.some((node) => node["@type"] === "BreadcrumbList")).toBe(true);
});

test("the markup and the text list the page's results and its cost per task, and leave out what is missing", () => {
  const [record] = buildModelPageRecords([model({ aa_task_seconds: 90 } as Partial<AaModel>)]);
  const shown = { slug: "bench", name: "Bench 2", fullName: null, value: 61.5, unit: "percent" as const, score: "61.5%", level: modelNameParts("Test Model 1 (High)"), agent: null, place: 3, of: 40, experimental: false,
    source: { host: "bench.example", url: "https://bench.example/scores", date: null } };
  const facts = { results: [shown, { ...shown, slug: "other", name: "Other", level: null, place: null, source: null }] as never, taskCostUsd: 0.42, releaseDate: null };
  const dataset = buildModelJsonLd(record, facts).find((node) => node["@type"] === "Dataset") as { variableMeasured: { propertyID: string }[]; isBasedOn: string[] };
  const measured = (key: string) => dataset.variableMeasured.find(({ propertyID }) => propertyID === key);
  expect(measured("bench")).toMatchObject({ name: "Bench 2", value: 61.5, unitText: "percent", description: "Level: High. Source: bench.example" });
  expect(measured("aa_task_cost")).toMatchObject({ value: 0.42, unitText: "USD" });
  expect(dataset.isBasedOn).toContain("https://bench.example/scores");
  const text = modelRecordToText(record, facts);
  expect(text).toContain("- Per Index task (Artificial Analysis): $0.42, 1.5 min\n");
  expect(text).toContain("- Benchmark results: Bench 2 61.5% (High, rank 3 of 40), Other 61.5% (level not stated)\n");
  expect(modelRecordToText(record, NO_FACTS)).not.toMatch(/Per Index task .*(null|n\/a)|Benchmark results/);
});

test("the text form is compact and names its sources", () => {
  const [record] = buildModelPageRecords([model({})]);
  const text = modelRecordToText(record, NO_FACTS);
  expect(text).toContain("### Test Model 1 (Test Labs)");
  expect(text).toContain("input $1.00, output $7.00");
  expect(text).toContain("MMLU-Pro 81.0%");
  expect(text).toContain("Observed: first 2026-06-01, last 2026-09-04");
});



test('matching names alone do not attach Epoch runs to an AA receipt',()=>{
 const runs=matchEpochRuns({name:'Same',slug:'same'},[{id:'r',model_version:'same',benchmark_id:'b',score:1,release_date:null,organization:null,country:null,stderr:null}],[]);
 expect(runs).toEqual([]);
});
test('measured zero token prices survive the model receipt',()=>{
 const [record]=buildModelPageRecords([model({price_1m_input_tokens:0,price_1m_output_tokens:0,price_1m_blended_3_to_1:0})]);
 expect(record.pricing.slice(0,3).map(item=>item.value)).toEqual([0,0,0]);
});

test('an OpenRouter name match does not authorize a PoliBench association',()=>{
 const [record]=buildModelPageRecords([model({openrouter_id:'lab/a'})],{poliBench:{models:[{modelSlug:'lab/a',label:'A',status:'completed'}]} as never});
 expect(record.poliBench).toBeNull();
});

test("experimental scores require an explicit binding for the source and system", () => {
  const astra = model({ id: "astra-high", slug: "gpt-6-2-astra-high", name: "GPT-6.2 Astra (High)" });
  const systemId = "gobench:track-1:gpt6.2-astra-high-api-multi";
  const goBench: EpochBenchmarkRun = {
    id: systemId, model_version: systemId,
    benchmark_id: "publisher_gobench_track_1", benchmark_slug: "publisher_gobench_track_1",
    source_key: "gobench", source_name: "GoBench", source_link: "https://rolandgao.com/blog/gobench/",
    score: 2493.135, score_metric: "Elo", score_unit: "native",
    conditions: { reasoningEffort: "High" },
    uncertainty: { kind: "ci95", low: 2357.54, high: 2628.73 }, samples: { count: 30, unit: "games" },
    country: null, organization: "OpenAI", release_date: null, stderr: null,
  };
  const build = (context: Parameters<typeof buildModelPageRecord>[2]) =>
    buildModelPageRecord(astra, astra.slug!, { publisherRuns: [goBench], ...context });
  const context = { verifiedBindings: { [astra.id]: { gobench: systemId } } };
  const bound = build(context);
  expect(bound).toMatchObject({ schema: "ai-stats-model-page.v1", experimentalRuns: [{
    benchmark: "GoBench", benchmarkSlug: "publisher_gobench_track_1", setting: "High", metric: "Elo",
    score: 2493.135, unit: "native", low: 2357.54, high: 2628.73, games: 30, sourceLink: goBench.source_link,
  }] });
  expect(modelRecordToText(bound, NO_FACTS)).toContain("- Experimental scores, not used in rankings: GoBench 2,493 Elo (High, 95% range 2,358 to 2,629, 30 games)");
  expect(build({}).experimentalRuns).toEqual([]);
  expect(build({ verifiedBindings: { [astra.id]: { gobench: "gpt-6.2-astra" } } }).experimentalRuns).toEqual([]);
  expect(build({
    publisherRuns: [{ ...goBench, source_key: "epoch-ai" }],
    verifiedBindings: { [astra.id]: { "epoch-ai": systemId } },
  }).experimentalRuns).toEqual([]);
});

test('a quantization OpenRouter calls "unknown" is a missing value, not a format',()=>{
 const quantizations=(values:string[])=>buildModelPageRecords([model({openrouter_endpoint_quantizations:values} as Partial<AaModel>)])[0].catalog.quantizations;
 expect(quantizations(['unknown','fp8','Unknown'])).toEqual(['fp8']);
 expect(quantizations(['unknown'])).toEqual([]);
});
test('the text form names both context lengths when the sources disagree, and one when they agree',()=>{
 const text=(aa:number,router:number)=>modelRecordToText(buildModelPageRecords([model({aa_context_window:aa,openrouter_context_length:router})])[0], NO_FACTS);
 expect(text(1048576,262144)).toContain('- Context length (Artificial Analysis): 1,048,576 tokens\n- Context length (OpenRouter): 262,144 tokens');
 expect(text(192000,192000)).toContain('- Context length (Artificial Analysis and OpenRouter): 192,000 tokens');
});
