/**
 * Which single OpenRouter route is cheapest, and which one is the lab's own. A route's input and output
 * price belong together: the lowest input price of one provider beside the lowest output price of another
 * is a price nobody can buy.
 */
import { catalogPricePerMillion } from '../../scripts/public-catalogs.mjs';

export type RouteEndpoint = {
  provider_name?: string; tag?: string; quantization?: string;
  /** "flex", "priority" or "ultrafast". Null on an ordinary route. */
  service_tier?: string | null;
  /** Below zero while OpenRouter has the route marked down for trouble. */
  status?: number | null;
  pricing?: Record<string, unknown>;
};
export type PricedRoute = { provider: string; quantization: string | null; input: number; output: number };
export type RouteChoice = { cheapest: PricedRoute | null; own: PricedRoute | null };

/** Labs whose OpenRouter name as a seller differs from their name as a maker. The rest use one name for both. */
const SELLS_AS: Record<string, string[]> = {
  'x-ai': ['xai'], google: ['google-ai-studio', 'google-vertex'], qwen: ['alibaba'], mistralai: ['mistral'],
  'meta-llama': ['meta'], amazon: ['amazon-nova', 'amazon-bedrock'], 'bytedance-seed': ['seed'], 'prime-intellect': ['primeintellect'],
};

/** Three input tokens for each output token, the mix Artificial Analysis uses for its blended price. */
export const blendedPrice = (route: Pick<PricedRoute, 'input' | 'output'>): number => (3 * route.input + route.output) / 4;

/** Ordinary, working routes with both prices. Spot capacity can be taken back mid-request, so it is not an ordinary route. */
const ordinary = (endpoint: RouteEndpoint): boolean =>
  !endpoint.service_tier && !/(^|\/)spot(\/|$)/.test(endpoint.tag ?? '') && (endpoint.status ?? 0) >= 0;

/** On a tie the lab's own route is the cheapest: nobody undercuts it. */
export function chooseRoutes(author: string, endpoints: RouteEndpoint[]): RouteChoice {
  const sellers = SELLS_AS[author] ?? [author];
  const routes = endpoints.filter(ordinary).flatMap((endpoint) => {
    const input = catalogPricePerMillion(endpoint.pricing?.prompt), output = catalogPricePerMillion(endpoint.pricing?.completion);
    const provider = endpoint.provider_name?.trim();
    if (!provider || !input || !output) return [];
    const quantization = endpoint.quantization && endpoint.quantization !== 'unknown' ? endpoint.quantization : null;
    return [{ own: sellers.includes((endpoint.tag ?? '').split('/')[0]), route: { provider, quantization, input, output } }];
  }).sort((a, b) => blendedPrice(a.route) - blendedPrice(b.route) || Number(b.own) - Number(a.own));
  return { cheapest: routes[0]?.route ?? null, own: routes.find((item) => item.own)?.route ?? null };
}
