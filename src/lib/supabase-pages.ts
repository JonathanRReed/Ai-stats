export const SUPABASE_PAGE_SIZE = 1000;

// Postgres "query_canceled". On this project it means a read ran past the anon
// role's 3 second statement timeout. The refresh job hits it when it reads a table
// seconds after its own bulk publish, while the database is still busy with that.
const STATEMENT_TIMEOUT = '57014';

// Waits before each retry of one page. Three retries, 17 seconds at most, then the
// timeout is thrown as it was. Every other error is thrown on the first attempt.
export const PAGE_RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 10000];

export type SupabasePageResult<T> = {
  data: T[] | null;
  error: { message?: string; code?: string } | null;
};

type FetchAllPagesOptions = {
  sleep?: (ms: number) => Promise<void>;
  warn?: (message: string) => void;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const fetchAllPages = async <T>(
  makeQuery: (from: number, to: number) => PromiseLike<SupabasePageResult<T>>,
  { sleep = wait, warn = console.warn }: FetchAllPagesOptions = {},
): Promise<T[]> => {
  const rows: T[] = [];
  for (let from = 0; ; from += SUPABASE_PAGE_SIZE) {
    const to = from + SUPABASE_PAGE_SIZE - 1;
    let result = await makeQuery(from, to);
    for (let retry = 0; result.error?.code === STATEMENT_TIMEOUT && retry < PAGE_RETRY_DELAYS_MS.length; retry += 1) {
      const delay = PAGE_RETRY_DELAYS_MS[retry];
      warn(`[supabase] page read hit the statement timeout; retry ${retry + 1} of ${PAGE_RETRY_DELAYS_MS.length} in ${delay} ms`);
      await sleep(delay);
      result = await makeQuery(from, to);
    }
    if (result.error) throw result.error;

    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) break;
  }
  return rows;
};
