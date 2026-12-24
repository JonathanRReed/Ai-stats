/** The model rows Models and each lab's page list, built once per build. */
import { getModelCatalogData } from './model-catalog-data';
import { getModelPageRecords } from './model-pages-data';
import { buildModelRows, type ModelRow } from './model-list';

async function load(): Promise<{ rows: ModelRow[]; aaPagesReadAt: string | null }> {
  const [records, catalog] = await Promise.all([getModelPageRecords(), getModelCatalogData()]);
  const extras = new Map(catalog.records.filter((model) => model.source === 'aa')
    .map((model) => [model.id, { taskCost: model.aaTaskCost ?? null, releaseDate: model.releaseDate ?? null }]));
  return { rows: buildModelRows(records, extras), aaPagesReadAt: catalog.aaPagesReadAt };
}
let cached: ReturnType<typeof load> | undefined;
export const getModelRows = (): ReturnType<typeof load> => (cached ??= load().catch((error) => { cached = undefined; throw error; }));
