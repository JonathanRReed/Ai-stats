/// <reference types="bun" />

import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { readDashboardSources } from "../src/lib/dashboard-source-files";

// Dashboard.astro was split: section markup, server data prep, client script and global CSS now live in these files.
const modelBrowserSource = readFileSync("src/components/dashboard/ModelBrowserSection.astro", "utf8");
const dashboardClientSource = readFileSync("src/components/dashboard/client/dashboard-client.ts", "utf8");
const allDashboardSource = readDashboardSources();
const readPendingSource = (path: string): string =>
  existsSync(path) ? readFileSync(path, "utf8") : "";
const workbenchSource = readPendingSource("src/components/TaskWorkbench.astro");
const latestModelsSource = readPendingSource("src/components/LatestModelsStrip.astro");
const sourceHealthSource = readPendingSource("src/components/SourceHealthStrip.astro");
const overviewSource = readPendingSource("src/components/IntelligenceOverview.astro");
const overviewExplorerSource = readPendingSource("src/components/compare/OverviewExplorer.tsx");

test("the source health strip exposes source dates and data mode labels", () => {
  expect(sourceHealthSource).toContain('aria-label="When each source was last read"');
  expect(sourceHealthSource).toContain("Last observed");
  expect(sourceHealthSource).toContain("Coverage");
  expect(sourceHealthSource).toContain("Status");
  expect(sourceHealthSource).toContain("Retrieved");
  expect(sourceHealthSource).toContain("Published");
  expect(sourceHealthSource).toContain("PUBLIC_SNAPSHOT_NAMES");
  expect(sourceHealthSource).toContain("openrouter-usage");
  expect(sourceHealthSource).toContain("receipt.sameSnapshot");
  expect(sourceHealthSource).toContain("Data sources");
  expect(sourceHealthSource).toContain("Artificial Analysis");
  expect(sourceHealthSource).toContain("Epoch AI");
  expect(sourceHealthSource).toContain("SimpleBench");
  expect(sourceHealthSource).toContain("PoliBench");
  expect(sourceHealthSource).toContain("data-source-status");
});

test("the intelligence plot supports keyboard and touch inspection and the complete evidence table", () => {
  // The reading is on the point itself, so the point carries its values as its name and no live region repeats them.
  const chart = readPendingSource("src/components/compare/ComparisonChart.tsx");
  expect(chart).toContain("aria-label={ariaLabel}");
  expect(chart).toContain("pointAfterKey");
  expect(chart).toContain('aria-label="Visible model families"');
  expect(overviewExplorerSource).toContain("Exact data,");
  expect(overviewExplorerSource).toContain("onPin");
  expect(overviewExplorerSource).not.toContain(".slice(0, 12)");
});

test("the homepage components preserve non-color state labels and reduced-motion behavior", () => {
  expect(workbenchSource).toContain('data-shortlist-state={initialCandidates.length ? "ready" : "empty"}');
  expect(workbenchSource).toContain('root.dataset.shortlistState = isEmpty ? "empty" : ranked.length < 3 ? "partial" : "ready"');
  expect(workbenchSource).toContain('data-shortlist-state="empty"');
  expect(sourceHealthSource).toContain("status-label");
  expect(workbenchSource + sourceHealthSource + overviewSource).toContain(
    "prefers-reduced-motion: reduce",
  );
});

test("compact model styles do not leave a media block open",()=>{
 const style=latestModelsSource.split('<style>')[1].split('</style>')[0];
 let depth=0;
 for(const char of style){if(char==='{')depth++;if(char==='}')depth--;expect(depth).toBeGreaterThanOrEqual(0);}
 expect(depth).toBe(0);
});

test('catalog sort names its default and keeps missing measurements distinct from zero',()=>{
 const card=readFileSync('src/components/ModelCard.astro','utf8');
 expect(modelBrowserSource).toContain('<option value="intelligence">AA Intelligence Index</option>');
 expect(dashboardClientSource).toContain('compareOptionalMetricValues(a.dataset[attr], b.dataset[attr], direction)');
 expect(allDashboardSource).not.toContain('Number(a.dataset[attr]) || 0');
 expect(allDashboardSource).not.toContain('Number(model.price_1m_input_tokens) || 0');
 for(const source of [modelBrowserSource,card]){
  expect(source).toContain('data-intelligence=');
  expect(source).not.toContain('Number(model.price_1m_input_tokens) || 0');
 }
});

test('first-paint preloads and closed disclosures skip off-screen work', () => {
  const usageSource = readFileSync('src/components/OpenRouterUsage.tsx', 'utf8');
  const layoutSource = readFileSync('src/components/Layout.astro', 'utf8');
  expect(usageSource).toContain('loading="lazy" decoding="async"');
  // Data for a closed or far-down section comes as a file when it is needed, not inside every visitor's page.
  expect(workbenchSource).toContain('data-models={dataUrl}');
  expect(workbenchSource).not.toContain('application/json');
  expect(readFileSync('src/components/Dashboard.astro', 'utf8')).not.toContain('client:');
  // The five faces come in one stylesheet (font-ranges.test.ts). A preload would fetch a face twice.
  expect(layoutSource).not.toContain('as="font"');
});

test('the box around the header on Home does not scroll by itself, so the header stays on screen', () => {
  const shell = readFileSync('src/components/dashboard/styles/shell.css', 'utf8').match(/\.site-shell \{[^}]*\}/)?.[0] ?? '';
  expect(shell).toContain('overflow-x: clip;');
  expect(shell).not.toMatch(/overflow(-[xy])?: *(hidden|auto|scroll)/);
});
