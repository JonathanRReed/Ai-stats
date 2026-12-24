import { formatPoints } from '../lib/format-utils';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { labFamilyColor } from '../lib/family-color';
import { Command as CommandPrimitive } from 'cmdk';
import { Command, CommandDialog, CommandGroup, CommandInput, CommandList } from '@/components/ui/command';
import { readModelSearchIndex, type ModelSearchEntry } from '@/lib/model-search-index';
import { matchModelSearch } from '@/lib/model-search-match';
import { closestFamilies } from '@/lib/closest-families';
import { groupFamilies, hasModelPage, type ModelFamily } from '@/lib/model-search-families';
import { forgetViewedModels, readViewedModels } from '@/lib/viewed-models';
import { opensModelSearchOnSlash } from '@/lib/model-search-shortcut';
import { readMatchupSearchIndex, resolveVersusQuery, type MatchupSearchIndex } from '@/lib/head-to-head-search';

import { SECTION_NAV, PROJECT_NAV, POLICY_NAV } from '../lib/site-nav';

const destinations = [...SECTION_NAV, ...PROJECT_NAV, ...POLICY_NAV];
const MAX_PAGES = 12;
const MAX_RECORDS = 6;
const LOAD_TIMEOUT_MS = 20_000;

type SearchRequest = { query: string };
type SearchWindow = Window & { __aiStatsSearchRequest?: SearchRequest };

const score = (value: number | null) => (value === null ? null : formatPoints(value));

const labKey = (lab: string) => lab ? <span className="lab-key" style={{ '--lab': labFamilyColor('', lab) } as React.CSSProperties} aria-hidden="true" /> : null;

/**
 * Jump to any model from anywhere on the site.
 *
 * One row per model family, with its reasoning levels as options inside it, so a family with five
 * levels takes one row and the level is never cut off. Up and down move between families, left and
 * right between levels. The index is fetched once, on first open.
 */
export default function ModelSearchPalette() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ModelSearchEntry[]>([]);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [selected, setSelected] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [opening, setOpening] = useState<{ url: string; name: string } | null>(null);
  const requested = useRef(false);
  // "x vs y" lookups use a second, optional index; the palette works without it.
  const [matchups, setMatchups] = useState<MatchupSearchIndex | null>(null);
  const matchupsRequested = useRef(false);
  const isOpen = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const newTab = useRef(false);
  const changeOpen = useCallback((next: boolean) => {
    if (next && !isOpen.current) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setRecent(readViewedModels());
      setOpening(null);
    }
    isOpen.current = next;
    setOpen(next);
  }, []);

  const load = useCallback(async () => {
    if (requested.current) return;
    requested.current = true;
    setState('loading');
    try {
      const response = await fetch('/api/model-index.json', { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
      if (!response.ok) throw new Error(String(response.status));
      const data: unknown = await response.json();
      setEntries(readModelSearchIndex(data));
      setState('ready');
    } catch {
      requested.current = false;
      setState('error');
    }
  }, []);

  const loadMatchups = useCallback(async () => {
    if (matchupsRequested.current) return;
    matchupsRequested.current = true;
    try {
      const response = await fetch('/matchups.json', { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
      if (!response.ok) throw new Error(String(response.status));
      setMatchups(readMatchupSearchIndex(await response.json()));
    } catch {
      matchupsRequested.current = false;
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        changeOpen(!isOpen.current);
        return;
      }
      const dialogOpen = isOpen.current || document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]') !== null;
      if (opensModelSearchOnSlash(event, dialogOpen)) {
        event.preventDefault();
        changeOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    const openWith = (asked: SearchRequest) => {
      delete (window as SearchWindow).__aiStatsSearchRequest;
      if (asked.query) setQuery(asked.query);
      changeOpen(true);
    };
    const onOpen = (event: Event) => openWith((event as CustomEvent<SearchRequest>).detail ?? { query: '' });
    const onWarm = () => void load();
    window.addEventListener('ai-stats:open-model-search', onOpen);
    window.addEventListener('ai-stats:warm-model-search', onWarm);
    // A search button pressed while this island was still loading.
    const early = (window as SearchWindow).__aiStatsSearchRequest;
    if (early) openWith(early);
    // Back from a result restores the page from memory, with the palette still "opening" it.
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) { setOpening(null); changeOpen(false); } };
    window.addEventListener('pageshow', onShow);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('ai-stats:open-model-search', onOpen);
      window.removeEventListener('ai-stats:warm-model-search', onWarm);
      window.removeEventListener('pageshow', onShow);
    };
  }, [changeOpen, load]);

  useEffect(() => {
    if (!open) return;
    void load();
    void loadMatchups();
    // The last search is still there; selecting it lets the next keystroke replace it.
    const frame = requestAnimationFrame(() => inputRef.current?.select());
    return () => cancelAnimationFrame(frame);
  }, [open, load, loadMatchups]);

  const versus = useMemo(() => resolveVersusQuery(query, matchups), [query, matchups]);

  // Typo matching scans every entry, so results trail a fast typist instead of blocking the input.
  const searched = useDeferredValue(query);
  const trimmed = searched.trim();
  const links = trimmed.length >= 2 ? destinations.filter(link => link.label.toLowerCase().startsWith(trimmed.toLowerCase())) : [];
  const everyPage = useMemo(
    () => groupFamilies(entries.filter(hasModelPage)).pages.sort((a, b) => (b.best ?? -1) - (a.best ?? -1)),
    [entries],
  );
  const found = useMemo(
    () => (trimmed ? groupFamilies(matchModelSearch(entries, trimmed, entries.length)) : null),
    [entries, trimmed],
  );
  const allPages = found ? found.pages : everyPage;
  const pages = allPages.slice(0, MAX_PAGES);
  const records = found ? found.records.slice(0, MAX_RECORDS) : [];
  // With no model page for the words as typed, offer the closest names, even if another source matched.
  const noPage = !links.length && Boolean(found) && !found!.pages.length;
  const nothing = noPage && !found!.records.length;
  const near = useMemo(() => (noPage && state === 'ready' ? closestFamilies(everyPage, trimmed) : []), [noPage, state, everyPage, trimmed]);
  const recentEntries = useMemo(() => {
    if (trimmed) return [];
    const byUrl = new Map(entries.map((entry) => [entry.u, entry]));
    return recent.flatMap((url) => byUrl.get(url) ?? []);
  }, [entries, recent, trimmed]);

  // Rows as they appear: up and down step between rows, left and right inside one.
  const rows: string[][] = [
    ...(versus ? [[`versus:${versus.url}`]] : []),
    ...links.map(link => [`page:${link.href}`]),
    ...recentEntries.map((entry) => [`recent:${entry.u}`]),
    ...near.map((family) => [`near:${family.variants[0].entry.u}`]),
    ...[...pages, ...records].map((family) => family.variants.map((variant) => variant.entry.u)),
  ];
  const firstValue = rows[0]?.[0] ?? '';
  const signature = `${firstValue}|${trimmed}|${rows.length}`;
  useEffect(() => {
    setSelected(firstValue);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [signature]);

  const reveal = () => requestAnimationFrame(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[cmdk-item][data-selected="true"]');
    if (!list || !item) return;
    if (item.getAttribute('data-value') === firstValue) list.scrollTop = 0;
    else (item.closest<HTMLElement>('.ms-family') ?? item).scrollIntoView({ block: 'nearest' });
  });

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') { newTab.current = event.metaKey || event.ctrlKey; return; }
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
    const row = rows.findIndex((values) => values.includes(selected));
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = rows[Math.min(rows.length - 1, Math.max(0, row + (event.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { setSelected(next[0]); reveal(); }
      return;
    }
    if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || row < 0) return;
    // The arrows stay with the text cursor until it sits at the end of the search.
    const input = inputRef.current;
    if (!input || input.selectionStart !== input.value.length) return;
    const at = rows[row].indexOf(selected);
    const next = rows[row][at + (event.key === 'ArrowRight' ? 1 : -1)];
    if (next) { event.preventDefault(); setSelected(next); reveal(); }
  };

  const go = (url: string, name: string) => {
    if (newTab.current) { newTab.current = false; window.open(url, '_blank', 'noopener'); return; }
    if (url === window.location.pathname + window.location.search) { changeOpen(false); return; }
    setOpening({ url, name });
    window.location.assign(url);
  };

  const item = (value: string, url: string, name: string, className: string, children: React.ReactNode) => (
    <CommandPrimitive.Item
      key={value}
      value={value}
      data-slot="command-item"
      data-opening={opening?.url === url || undefined}
      className={className}
      onSelect={() => go(url, name)}
      onPointerDown={(event) => { newTab.current = event.metaKey || event.ctrlKey; }}
    >
      {children}
    </CommandPrimitive.Item>
  );

  const familyRow = (family: ModelFamily) => {
    const meta = [family.lab, family.shared, family.source].filter(Boolean).join(' · ');
    const [best] = family.variants;
    if (family.variants.length === 1) {
      return item(best.entry.u, best.entry.u, best.entry.n, 'ms-row ms-family', <>
        <span className="ms-name">{family.family}{best.tag ? <span className="ms-level">{best.tag}</span> : null}<span className="ms-meta">{labKey(family.lab)}{meta}</span></span>
        <span className="ms-score">{score(best.entry.i)}</span>
      </>);
    }
    return (
      <div key={family.key} className="ms-family ms-multi" role="group" aria-label={`${family.family}, ${meta}`}>
        {/* A click on the name opens the best level; the keyboard lands on it first anyway. */}
        <a className="ms-name" href={best.entry.u} tabIndex={-1} aria-hidden="true">{family.family}<span className="ms-meta">{labKey(family.lab)}{meta}</span></a>
        <div className="ms-levels">
          {family.variants.map(({ entry, tag }) => item(entry.u, entry.u, entry.n, 'ms-chip', <>
            <span className="sr-only">{family.family}, </span>
            <span>{tag}</span>
            {entry.i === null ? null : <span className="ms-score"><span className="sr-only">AA Index </span>{score(entry.i)}</span>}
          </>))}
        </div>
      </div>
    );
  };

  const heading = (title: string, column?: string) => (
    <span className="ms-heading"><span>{title}</span>{column ? <span>{column}</span> : null}</span>
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={changeOpen}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target = opener.current?.isConnected && opener.current !== document.body
          ? opener.current : document.getElementById('model-search-open');
        target?.focus();
      }}
      title="Find a model"
      description="Search models, labs and pages. Up and down choose a result, left and right choose a reasoning level, Enter opens it."
      // Opened many times a day from the keyboard, so it appears with no animation.
      className="ms-dialog data-open:animate-none data-closed:animate-none"
    >
      {/* This CommandDialog supplies only the dialog shell, so the cmdk
          provider has to be added here. Filtering is done above and capped,
          so cmdk's own scoring is switched off. */}
      <Command shouldFilter={false} value={selected} onValueChange={setSelected} onKeyDown={onKeyDown}>
        <div className="ms-search">
          <CommandInput
            ref={inputRef}
            aria-label="Search models, labs or pages"
            placeholder="Search models, labs or pages…"
            value={query}
            onValueChange={setQuery}
          />
          <button type="button" className="ms-close" onClick={() => changeOpen(false)}>Close</button>
        </div>
        <CommandList ref={listRef} className="ms-list">
          {(state === 'loading' || state === 'idle') && (
            <div className="ms-loading" role="status">
              <span className="sr-only">Loading models…</span>
              {[68, 52, 74, 46, 61, 57].map((width) => <span key={width} aria-hidden="true" style={{ width: `${width}%` }} />)}
            </div>
          )}
          {state === 'error' && (
            <div className="ms-empty" role="alert">
              <p>The model list didn’t load.</p>
              <button type="button" className="ms-action" onClick={() => void load()}>Try again</button>
              <a className="ms-action" href="/models">Browse all models</a>
            </div>
          )}
          {versus && (
            <CommandGroup heading={heading(versus.kind === 'matchup' ? 'Compare' : 'Explore')}>
              {item(`versus:${versus.url}`, versus.url, versus.label, 'ms-row', (
                <span className="ms-name">{versus.label}<span className="ms-meta">
                  {versus.kind === 'matchup' ? 'Head to head page' : 'No head to head page. Opens the chart with both.'}
                </span></span>
              ))}
            </CommandGroup>
          )}
          {links.length > 0 && (
            <CommandGroup heading={heading('Pages')}>
              {links.map(link => item(`page:${link.href}`, link.href, link.label, 'ms-row', <span className="ms-name">{link.label}</span>))}
            </CommandGroup>
          )}
          {state === 'ready' && recentEntries.length > 0 && (
            <CommandGroup heading={(
              <span className="ms-heading">
                <span>Recently viewed</span>
                <button type="button" className="ms-clear" onClick={() => { forgetViewedModels(); setRecent([]); inputRef.current?.focus(); }}>Clear</button>
              </span>
            )}>
              {recentEntries.map((entry) => item(`recent:${entry.u}`, entry.u, entry.n, 'ms-row', <>
                <span className="ms-name">{entry.n}<span className="ms-meta">{labKey(entry.p.split(' · ')[0])}{entry.p.split(' · ')[0]}</span></span>
                <span className="ms-score">{score(entry.i)}</span>
              </>))}
            </CommandGroup>
          )}
          {state === 'ready' && noPage && !versus && (nothing || near.length > 0) && (
            <div className="ms-empty" role="status">
              <p>No {nothing ? 'model or lab' : 'model page'} matches “{trimmed}”.</p>
              {near.length ? null : <>
                <button type="button" className="ms-action" onClick={() => { setQuery(''); inputRef.current?.focus(); }}>Clear search</button>
                <a className="ms-action" href="/models">Browse all models</a>
              </>}
            </div>
          )}
          {near.length > 0 && (
            <CommandGroup heading={heading('Closest names', 'AA Index')}>
              {near.map((family) => item(`near:${family.variants[0].entry.u}`, family.variants[0].entry.u, family.variants[0].entry.n, 'ms-row', <>
                <span className="ms-name">{family.family}<span className="ms-meta">{labKey(family.lab)}{family.lab}</span></span>
                <span className="ms-score">{score(family.best)}</span>
              </>))}
            </CommandGroup>
          )}
          {pages.length > 0 && (
            <CommandGroup heading={heading(found ? 'Models' : 'Highest AA Index', 'AA Index')}>
              {pages.map(familyRow)}
            </CommandGroup>
          )}
          {records.length > 0 && (
            <CommandGroup heading={heading('Other sources, open in Explore')}>
              {records.map(familyRow)}
            </CommandGroup>
          )}
        </CommandList>
        <div className="ms-foot">
          <p role="status">
            {opening ? `Opening ${opening.name}…`
              : found && allPages.length > pages.length ? `${pages.length} of ${allPages.length} models. Type more to narrow.`
              : state === 'ready' && !found ? `${everyPage.length} models` : ''}
          </p>
          <p className="ms-keys" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> model <kbd>←</kbd><kbd>→</kbd> level <kbd>↵</kbd> open <kbd>esc</kbd> close</p>
        </div>
      </Command>
    </CommandDialog>
  );
}
