# The daily games' saved puzzles

`src/data/daily-deals.json` holds one deal per UTC day for the games at `/play`. The 6-hourly refresh adds missing days, up to 3 ahead, and never changes a saved one. The rule is at the top of `src/lib/daily-deals.ts`.

## Replacing a wrong puzzle

Fix the number at its source first. The command deals the day again from current data, so it can only be as right as the data is.

```sh
bun scripts/replace-daily-deal.mjs 2026-12-30 "Kimi K3.2 was listed at a tenth of its price"
```

It needs `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY`, takes one date at a time, and refuses:

- a day that has started, at 00:00 UTC, or starts within 2 hours
- a day that isn't saved, or that current data deals exactly the same way
- to run at all when `CI` or `GITHUB_ACTIONS` is set

Commit both files it writes: the deals, and `docs/operations/daily-deal-replacements.json`, which logs the date, the time, the reason, and the old and new deals. The new deal has to be merged and live before the day starts, because a page opened earlier keeps the deal it loaded until it's reloaded.
