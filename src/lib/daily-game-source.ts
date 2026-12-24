/** The games' data as this build sees it. The page and the deal writer both start here, so they agree. */
import { buildGameData, GAME_POOL_SIZE } from './daily-game-data';
import type { GameData } from './daily-game';
import { getModelCatalogData } from './model-catalog-data';

export async function loadGameData(pagePaths: Map<string, string> = new Map()): Promise<GameData> {
  const catalog = await getModelCatalogData();
  const epochDates = catalog.epoch.epochModels.flatMap((model) => model.release_date ? [{ name: model.model_name ?? model.model_version, date: model.release_date.slice(0, 10) }] : []);
  return buildGameData(catalog.records, catalog.aaModels, pagePaths, GAME_POOL_SIZE, epochDates);
}
