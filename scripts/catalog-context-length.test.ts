import { expect, test } from "bun:test";
import { normalizeCatalog } from "./public-catalogs.mjs";

test("a context length of zero is a missing value, not a limit of zero", () => {
  const model = (id: string, context_length: number | null) => ({ id, name: id, context_length, pricing: { prompt: "0", completion: "0" }, top_provider: { context_length, max_completion_tokens: 0 } });
  const rows = normalizeCatalog("openrouter", { data: [model("lab/image", 0), model("lab/text", 128000), model("lab/none", null)] }) as Array<{ id: string; context_length: number | null; top_provider: { context_length: number | null } }>;
  const byId = new Map(rows.map((row) => [row.id, row]));
  expect(byId.get("lab/image")!.context_length).toBeNull();
  expect(byId.get("lab/image")!.top_provider.context_length).toBeNull();
  expect(byId.get("lab/text")!.context_length).toBe(128000);
  expect(byId.get("lab/none")!.context_length).toBeNull();
});
