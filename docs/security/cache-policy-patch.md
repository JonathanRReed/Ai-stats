# HTTP cache policy patch

Astro 7.4.14 requires http-cache-semantics 4.3.0 or later in the 4.x line. The checked-in Bun patch keeps the project's restrictions on stale cache reuse. The upstream release already rejects wildcard members when matching Vary fields.

`bun run audit` verifies the exact package version, patch mapping, patch SHA-256, every installed module copy and resolved entrypoint. It runs the installed-package regression tests and requires an empty Bun audit result. GitHub withdrew the original advisory on October 28, 2026, so the audit has no advisory exception. [Advisory record](https://github.com/advisories/GHSA-ch52-4w7c-c8xp).

## October 9, 2026 hardening and upstream review

The local patch also normalizes Cache-Control directive names when parsing and
restoring serialized policies. Mixed-case `Private`, `No-Store`, `No-Cache`,
`Must-Revalidate`, `Proxy-Revalidate`, and `S-Maxage` must enforce the same local
restrictions as their lowercase forms. Arguments retain their original case.
Wildcard members in `Vary`, including surrounding whitespace or other list
members, block reuse, stale fallback, and positive TTL. See [RFC 9111 sections
4.1 and 5.2](https://www.rfc-editor.org/rfc/rfc9111.html).

Upstream 4.3.0 was published October 4 by the existing npm maintainer. Its
published `index.js` was verified byte-for-byte against official repository
commit `b1d4bd682fbab0252985de45219f4e7497c0067c`; the package has no install
scripts. It still fails 8 of this repository's 10 pre-existing cache-policy
regressions, so it does not replace this project's stricter local policy.
The maintainer closed and disputed the original proposed CVE fix in
[upstream PR 58](https://github.com/kornelski/http-cache-semantics/pull/58).
The tests exercise the library in isolation.

The October 9 lockfile update pinned the smallest qualified upstream fixes for
`postcss-selector-parser`, `sharp`, `smol-toml` and `source-map-js`. The December 9
update removed the overrides for `postcss-selector-parser`, `sharp` and
`source-map-js` because the dependency ranges now resolve past them (7.2.1, 0.35.6
and 1.3.0). The `smol-toml` override stays in `package.json`, pinned to 1.9.1.

`smol-toml` 1.9.0 repairs the reported complexity issue but accepts malformed
extra exponent signs such as `1e++2`; the signed
[1.9.1 release](https://github.com/squirrelchat/smol-toml/releases/tag/v1.9.1)
repairs that regression. `scripts/dependency-security-compatibility.test.ts`
checks the version floors (the `smol-toml` 1.9.1 floor excludes the release that
accepts `1e++2`), malformed source-map offsets, and the loaded librsvg version.
