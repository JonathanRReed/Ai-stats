import type { APIRoute } from 'astro';
import {
  AA_MODEL_SELECT_COLUMNS,
  enrichModelsWithPublicCatalogData,
  getVerifiedCatalogBindings,
  getPublicCatalogModels,
  normalizeAaModelsForDisplay,
  supabase,
  type AaModel,
} from '../../lib/supabase';
import { SUPABASE_PAGE_SIZE } from '../../lib/supabase-pages';
import { toModelDrawerPayload } from '../../lib/model-api';
import { aaEvaluationKey, isAaAdditionalMetric } from '../../lib/aa-metrics';

const SEARCH_MAX_LENGTH = 80;
const BENCHMARK_COLUMNS = new Set<keyof AaModel>([
  'mmlu_pro',
  'gpqa',
  'hle',
  'aime',
  'livecodebench',
  'scicode',
  'math_500',
  'aa_intelligence_index',
  'aa_coding_index',
  'aa_math_index',
]);

const sanitizeSearchTerm = (value: string | null): string => {
  return (value ?? '')
    .trim()
    .replace(/[%_*]/g, '')
    .slice(0, SEARCH_MAX_LENGTH);
};

export const GET: APIRoute = async ({ url }) => {
  const searchParams = url.searchParams;
  const search = sanitizeSearchTerm(searchParams.get('search'));
  const benchmark = searchParams.get('benchmark');

  try {
    if (!supabase) {
      throw new Error('Supabase client unavailable');
    }

    let query = supabase
      .from('aa_models')
      .select(AA_MODEL_SELECT_COLUMNS.join(','))
      .order('aa_intelligence_index', { ascending: false, nullsFirst: false })
      // The same first page the site's own loader asks for, so a build reads it once.
      .range(0, SUPABASE_PAGE_SIZE - 1);

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    if (benchmark && BENCHMARK_COLUMNS.has(benchmark as keyof AaModel)) {
      query = query.not(benchmark, 'is', null);
    } else if (benchmark && isAaAdditionalMetric(benchmark)) {
      query = query.not('evaluations->>' + aaEvaluationKey(benchmark), 'is', null);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }

    const publicCatalogs = await getPublicCatalogModels();
    const base=normalizeAaModelsForDisplay((data??[]) as unknown as AaModel[]);
    const models=enrichModelsWithPublicCatalogData(base,publicCatalogs,await getVerifiedCatalogBindings(base));
    const filteredModels = models.map(toModelDrawerPayload);

    return new Response(JSON.stringify(filteredModels), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control':
          'public, max-age=60, s-maxage=900, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    console.error('Error fetching models:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch models' }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }
};
