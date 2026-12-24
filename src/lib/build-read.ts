/** Share a prepared result across prerender callers. Development prepares it again; steady-reads.ts shares the read itself. */
export function memoizeBuildRead<T>(
  load: () => Promise<T>,
  isUsable: (value: T) => boolean = value => value !== null,
): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => {
    if (!import.meta.env.PROD) return load();
    return cached ??= load().then(value => {
      if (!isUsable(value)) cached = undefined;
      return value;
    }).catch(error => {
      cached = undefined;
      throw error;
    });
  };
}
