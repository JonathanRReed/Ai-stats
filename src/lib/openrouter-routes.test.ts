import { expect, test } from 'bun:test';
import { chooseRoutes, type RouteEndpoint } from './openrouter-routes';

const endpoint = (provider: string, prompt: number | null, completion: number | null, more: RouteEndpoint = {}): RouteEndpoint => ({
  provider_name: provider, tag: provider.toLowerCase(), quantization: 'unknown', service_tier: null, status: 0,
  pricing: { prompt: prompt === null ? null : String(prompt / 1e6), completion: completion === null ? null : String(completion / 1e6) }, ...more,
});

test('both prices come from one route, never the lowest input of one seller and the lowest output of another', () => {
  const { cheapest, own } = chooseRoutes('lab', [endpoint('Lab', 1, 4), endpoint('Wafer', 0.01, 5.8), endpoint('Infra', 0.6, 1.8, { quantization: 'fp4' })]);
  expect(cheapest).toEqual({ provider: 'Infra', quantization: 'fp4', input: 0.6, output: 1.8 });
  expect(own).toEqual({ provider: 'Lab', quantization: null, input: 1, output: 4 });
});

test('priced tiers, spot capacity, marked-down routes and half prices are not ordinary routes', () => {
  const { cheapest } = chooseRoutes('lab', [
    endpoint('Lab', 1, 4), endpoint('Flex', 0.1, 0.1, { service_tier: 'flex' }), endpoint('Spot', 0.1, 0.1, { tag: 'host/spot' }),
    endpoint('Down', 0.1, 0.1, { status: -2 }), endpoint('Half', 0.1, null),
  ]);
  expect(cheapest?.provider).toBe('Lab');
});

test('a seller that only matches the lab does not count as cheaper', () => {
  expect(chooseRoutes('lab', [endpoint('Host', 2, 6), endpoint('Lab', 2, 6)]).cheapest?.provider).toBe('Lab');
});

test('a lab that sells under another name is still its own seller, and a model its lab does not sell has none', () => {
  expect(chooseRoutes('x-ai', [endpoint('xAI', 2, 6)]).own?.provider).toBe('xAI');
  expect(chooseRoutes('google', [endpoint('Google', 2, 6, { tag: 'google-vertex/global' })]).own?.provider).toBe('Google');
  expect(chooseRoutes('lab', [endpoint('Host', 2, 6)]).own).toBeNull();
  expect(chooseRoutes('lab', [])).toEqual({ cheapest: null, own: null });
});
