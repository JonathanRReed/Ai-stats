/** Share a successful read across prerender callers. Leave development reads live. */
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
