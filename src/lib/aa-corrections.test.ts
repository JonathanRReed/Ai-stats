import { expect, test } from "bun:test";
import { correctAaRecord, DISPUTED_RELEASES } from "./aa-corrections";

test("one lab under two creator names becomes one lab, and nothing measured moves", () => {
  const row = { slug: "grok-voice", creator_name: "xAI", aa_intelligence_index: 41, source_metadata: { release_date: "2025-12-17" } };
  expect(correctAaRecord(row)).toEqual({ ...row, creator_name: "SpaceXAI" });
  expect(correctAaRecord({ slug: "phi-3-medium", creator_name: "Microsoft Azure" }).creator_name).toBe("Microsoft");
  expect(correctAaRecord({ slug: "other", creator_name: "OpenAI" })).toEqual({ slug: "other", creator_name: "OpenAI" });
  expect(correctAaRecord({ slug: "nobody", creator_name: null }).creator_name).toBeNull();
});

test("a release date is replaced only with the lab's own date, which travels with its link", () => {
  const nova = correctAaRecord({ slug: "nova-2-0-lite-reasoning-low", creator_name: "Amazon", source_metadata: { release_date: "2025-10-29", tier: "free" } });
  expect(nova.source_metadata).toMatchObject({ release_date: "2025-12-02", tier: "free" });
  expect((nova.source_metadata as Record<string, unknown>).release_date_source).toMatch(/^https:\/\//);
  // Near names keep their own dates.
  for (const slug of ["gpt-3-5-turbo-0613", "nova-lite", "reflection-beam-2-0-pre-rl-checkpoint", "gpt-5-2"]) {
    const row = { slug, creator_name: "Lab", source_metadata: { release_date: "2024-01-01" } };
    expect(correctAaRecord(row)).toEqual(row);
  }
});

test("every release left out says why", () => {
  for (const item of DISPUTED_RELEASES) expect(item.why).toMatch(/20\d\d/);
});
