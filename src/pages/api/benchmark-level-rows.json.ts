import type { APIRoute } from 'astro';
import { listLevels } from '../../lib/benchmark-level-leads';
import { getBenchmarkPageData } from '../../lib/benchmark-pages-data';

export const prerender = true;

/** Who leads each benchmark at any choice of reasoning levels. The Benchmarks list asks for it when a choice is neither of the two it holds. */
export const GET: APIRoute = async () =>
  new Response(JSON.stringify(listLevels(await getBenchmarkPageData())), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
