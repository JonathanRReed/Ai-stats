import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { EXPLORER_SOURCE_LABELS, type ExplorerModel } from '../../lib/compare-series';
import { compareCatalogScope, familySelectionState, groupCompareFamilies, type CompareFamily, type FamilyBrowseSort } from '../../lib/compare-families';
import { COMPARE_FAMILY_PAGE_SIZE, compareFamilyPage } from '../../lib/compare-family-pages';
import { labFamilyColor } from '../../lib/family-color';
import { providerIcon } from '../../lib/provider-icons';
import { reasoningLabel } from '../../lib/compare-family-lines';
import type { ComparePreset } from '../../lib/compare-presets';
import type { ModelMeasures } from '../../lib/compare-delivery';
import { formatChartNumber } from '../../lib/compare-geometry';
import { formatUsd } from '../../lib/measure-format';
import { TASK_TIME } from '../../lib/compare-task-time';
import { taskTime } from '../../lib/task-format';
import { displayName } from '../../lib/model-name-parts';
import { standsFirst } from '../../lib/standing-level';

export type ComparePickerPreview = {
  browseCount: number;
  browseOrder: readonly string[] | null;
  browseBasis: string;
  hasUnlabelled: boolean;
  unverifiedMembership: boolean;
};

type Props = {
  preview?: ComparePickerPreview;
  models: ExplorerModel[];
  /** Index, cost and time per task, and speed by record id, for current Artificial Analysis records. */
  measures?: ReadonlyMap<string, ModelMeasures>;
  /** Max records this view leaves out: they neither speak for a family nor come along when it is added. */
  leftOut?: ReadonlySet<string>;
  selected: string[];
  suggestedIds: string[];
  includeHistory: boolean;
  chart: string;
  metricId: string;
  onHistory: (value: boolean) => void;
  reasoningEfforts: string[];
  onReasoning: (value: string) => void;
  onToggle: (id: string) => void;
  onToggleFamily: (ids: string[], checked: boolean) => void;
  onReset: () => void;
  /** Present after a clear, to put the cleared selection back. */
  onUndoClear?: () => void;
  onSuggested: () => void;
  presets: ComparePreset[];
  onPreset: (preset: ComparePreset) => void;
  query: string;
  onQuery: (value: string) => void;
  selectionNotice?: string;
  /** Ranked family keys for the active view; null/undefined means no honest ranking exists here. */
  browseOrder?: readonly string[] | null;
  browseBasis?: string;
  browseSort?: FamilyBrowseSort;
  onBrowseSort?: (value: FamilyBrowseSort) => void;
};

/** The level alone tells this record from its siblings, so the family name need not repeat on every line. */
const hasOwnLevel = (records: ExplorerModel[], model: ExplorerModel) => Boolean(model.reasoning) && model.reasoning !== 'unknown'
  && records.filter(other => other.reasoning === model.reasoning).length === 1;
const sameIds = (a: string[], b: string[]) => a.length === b.length && new Set([...a, ...b]).size === a.length;
const shown = (value: number | null | undefined, format: (value: number) => string) => value === null || value === undefined ? '–' : format(value);
/** The three numbers of one record, in the columns the list head names. `timed`: what a task takes in time, not in dollars. */
const numbers = (measure: ModelMeasures | undefined, timed: boolean) => <>
  <b>{shown(measure?.intelligence, formatChartNumber)}</b>
  <span>{timed ? shown(measure?.seconds, value => taskTime(value)!) : shown(measure?.cost, formatUsd)}</span>
  <span>{shown(measure?.speed, value => formatChartNumber(Math.round(value)))}</span>
</>;
const reasoningLevels = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'persistent', 'unknown'];

function ModelSelector({
  preview,
  models,
  measures,
  leftOut,
  selected,
  suggestedIds,
  includeHistory,
  chart,
  metricId,
  onHistory,
  reasoningEfforts,
  onReasoning,
  onToggle,
  onToggleFamily,
  onReset,
  onUndoClear,
  onSuggested,
  presets,
  onPreset,
  query,
  onQuery,
  selectionNotice,
  browseOrder,
  browseBasis,
  browseSort: requestedSort,
  onBrowseSort,
}: Props) {
  const resultsId = useId();
  const timed = chart === TASK_TIME;
  const [page, setPage] = useState(0);
  // Sort choice is owned by the explorer so the desktop rail and the mobile dialog agree;
  // an uncontrolled selector (tests, other pages) keeps local state.
  const [localSort, setLocalSort] = useState<FamilyBrowseSort>('recommend');
  const chosenSort = requestedSort ?? localSort;
  const setBrowseSort = (value: FamilyBrowseSort) => { if (onBrowseSort) onBrowseSort(value); else setLocalSort(value); };
  const rankingAvailable = Boolean(browseOrder);
  // Never claim "Recommended" while showing an alphabetical list.
  const browseSort: FamilyBrowseSort = rankingAvailable ? chosenSort : 'alpha';
  const resultsRef = useRef<HTMLDivElement>(null);
  const [allCatalog, setAllCatalog] = useState(false);
  const selectedKey = JSON.stringify(selected);
  const suggestedKey = JSON.stringify(suggestedIds);
  const stableSelected = useMemo(() => selected, [selectedKey]);
  const stableSuggestedIds = useMemo(() => suggestedIds, [suggestedKey]);
  const selectedSet = useMemo(() => new Set(stableSelected), [stableSelected]);
  const searchable = useMemo(
    () => compareCatalogScope(models, chart, metricId, stableSelected, allCatalog).filter(
      model => includeHistory || model.current !== false || selectedSet.has(model.id),
    ),
    [models, chart, metricId, stableSelected, allCatalog, includeHistory, selectedSet],
  );
  const orderOptions = useMemo(
    () => ({ sort: browseSort, browseOrder }),
    [browseSort, browseOrder],
  );
  const groups = useMemo(
    () => groupCompareFamilies(searchable, stableSelected, query, stableSuggestedIds, orderOptions),
    [searchable, stableSelected, query, stableSuggestedIds, orderOptions],
  );
  const allGroups = useMemo(
    () => groupCompareFamilies(searchable, stableSelected, '', stableSuggestedIds, orderOptions),
    [searchable, stableSelected, stableSuggestedIds, orderOptions],
  );
  const hasQuery = query.trim().length > 0;
  const chosen = allGroups.filter(group => group.selectedIds.length > 0);
  const suggested = groups.filter(group => group.selectedIds.length === 0 && group.suggested);
  const more = groups.filter(group => group.selectedIds.length === 0 && !group.suggested);
  const matches = hasQuery ? groups : more;
  const { page: currentPage, pageCount: matchedPages, items: shownMatches } = compareFamilyPage(matches, page, COMPARE_FAMILY_PAGE_SIZE);
  const browseCount = preview?.browseCount ?? more.length;
  const pageCount = preview ? Math.max(1, Math.ceil(browseCount / COMPARE_FAMILY_PAGE_SIZE)) : matchedPages;
  const hasUnlabelled = preview?.hasUnlabelled ?? searchable.some(model => model.source === 'aa' && (model.reasoning ?? 'unknown') === 'unknown');
  const hasAa = searchable.some(model => model.source === 'aa');

  useEffect(() => {
    setPage(0);
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [query, allCatalog, chart, metricId, browseSort]);

  const atLimit = selected.length >= 100;
  const groupRow = (group: CompareFamily) => {
    const addingCount = group.records.filter(model => !selectedSet.has(model.id) && !leftOut?.has(model.id)).length;
    const selectionState = familySelectionState(group, leftOut);
    const wouldExceedLimit = selectionState !== true && selected.length + addingCount > 100;
    const mark = providerIcon(group.provider, group.family);
    // A family is shown by its strongest record, with what that record costs and how fast it runs.
    const best = group.records.filter(model => !leftOut?.has(model.id))
      .flatMap(model => { const measure = measures?.get(model.id); return measure ? [{ ...measure, score: measure.intelligence, level: model.reasoning }] : []; })
      .sort(standsFirst)[0];
    const nameCounts = new Map<string, number>();
    group.records.forEach(model => nameCounts.set(model.name, (nameCounts.get(model.name) ?? 0) + 1));

    return (
      <div className="family-entry" key={group.key} data-family={group.family}>
        <button
          type="button"
          role="checkbox"
          aria-checked={selectionState}
          className="family-row"
          disabled={selectionState !== true && wouldExceedLimit}
          title={wouldExceedLimit ? 'This family would exceed the 100-record selection limit' : `${group.provider} · ${EXPLORER_SOURCE_LABELS[group.source]}`}
          data-selected={group.selectedIds.length > 0}
          onClick={() => onToggleFamily(group.records.map(model => model.id), selectionState !== true)}
        >
          <span
            className="family-color-dot"
            style={{ '--family-color': labFamilyColor(group.family, group.provider) } as React.CSSProperties}
            aria-hidden="true"
          />
          {mark
            ? <img className={`family-mark${mark.mono ? ' is-mono' : ''}`} src={mark.src} alt="" width="14" height="14" loading="lazy" decoding="async" />
            : <span className="family-mark" aria-hidden="true" />}
          <strong>{group.family}</strong>
          {best ? numbers(best, timed) : <small>{group.source === 'aa' ? group.provider : EXPLORER_SOURCE_LABELS[group.source]}</small>}
        </button>
        {group.records.length > 1
          ? <details className="family-variants">
            <summary aria-label={`Choose exact ${group.family} variants, ${group.selectedIds.length} of ${group.records.length} selected`}></summary>
            <div className="family-variant-list">
              {group.records.map(model => (
                <label key={model.id} className="family-variant">
                  <input
                    type="checkbox"
                    checked={selectedSet.has(model.id)}
                    disabled={!selectedSet.has(model.id) && atLimit}
                    aria-label={nameCounts.get(model.name)! > 1
                      ? `Select ${displayName(model.name)}, ${group.provider}, ${EXPLORER_SOURCE_LABELS[group.source]}, record ${model.sourceModelId ?? model.id}`
                      : undefined}
                    onChange={() => onToggle(model.id)}
                  />
                  <strong title={`${displayName(model.name)} · ${model.sourceModelId ?? model.id}`}>
                    {!hasOwnLevel(group.records, model) ? displayName(model.name) : model.reasoning === 'none' ? 'Reasoning off' : reasoningLabel(model.reasoning)}
                    {model.current === false ? ' · Historical' : ''}
                  </strong>
                  {measures?.has(model.id) ? numbers(measures.get(model.id), timed) : null}
                </label>
              ))}
            </div>
          </details>
          : null}
      </div>
    );
  };

  return (
    <aside className="model-selector family-rail" aria-label="Model families">
      <header className="family-rail-heading">
        <h2>Models</h2>
        <span aria-live="polite">{selected.length} / 100 records{atLimit ? ' · limit reached' : ''}</span>
      </header>
      <div className="family-browser-toolbar">
        <label className="family-search-label" htmlFor={`${resultsId}-search`}>
          <span className="sr-only">Search models</span>
          <input
            id={`${resultsId}-search`}
            type="search"
            placeholder="Search a model or lab"
            value={query}
            onChange={event => onQuery(event.target.value)}
            aria-controls={resultsId}
          />
        </label>
        <details className="family-filter-options">
          <summary>Filters{includeHistory || allCatalog || reasoningEfforts.length ? ' · on' : ''}</summary>
          <div>
            {hasAa
              ? <fieldset className="reasoning-filters">
                <legend>Reasoning levels</legend>
                <button type="button" aria-pressed={!reasoningEfforts.length} onClick={() => onReasoning('all')}>All</button>
                {reasoningLevels
                  .filter(level => level !== 'unknown' || hasUnlabelled)
                  .map(level => (
                    <button
                      type="button"
                      key={level}
                      aria-pressed={reasoningEfforts.includes(level)}
                      onClick={() => onReasoning(level)}
                    >
                      {level === 'unknown' ? 'Unlabelled' : reasoningLabel(level)}
                    </button>
                  ))}
              </fieldset>
              : null}
            <label className="family-search-label" htmlFor={`${resultsId}-sort`}>
              Browse order
              <select
                id={`${resultsId}-sort`}
                value={browseSort}
                aria-describedby={browseBasis ? `${resultsId}-sort-basis` : undefined}
                onChange={event => setBrowseSort(event.target.value as FamilyBrowseSort)}
              >
                <option value="recommend" disabled={!rankingAvailable}>{rankingAvailable ? 'Recommended' : 'Recommended (unavailable here)'}</option>
                <option value="alpha">Alphabetical</option>
              </select>
            </label>
            {browseBasis
              ? <p className="browse-order-basis" id={`${resultsId}-sort-basis`} title={browseSort === 'alpha' && rankingAvailable ? undefined : browseBasis}>{browseSort === 'alpha' && rankingAvailable ? 'Alphabetical order.' : `${browseBasis.split(/ \(|, |\. /)[0].replace(/\.$/, '')}.`}</p>
              : null}
            <label className="family-search-label" htmlFor={`${resultsId}-scope`}>
              Browse records
              <select
                id={`${resultsId}-scope`}
                value={allCatalog ? 'all' : 'chart'}
                onChange={event => setAllCatalog(event.target.value === 'all')}
              >
                <option value="chart">Chart data</option>
                <option value="all">All catalog sources</option>
              </select>
            </label>
            <label className="history-toggle">
              <input type="checkbox" checked={includeHistory} onChange={event => onHistory(event.target.checked)} />
              Include historical records
            </label>
          </div>
        </details>
      </div>
      {measures?.size ? <div className="family-columns" aria-hidden="true"><span>Model</span><b>Index</b><span>{timed ? 'Time' : 'Per task'}</span><span>Tok/s</span></div> : null}
      <div className="family-results-scroll" ref={resultsRef} id={resultsId}>
        {hasQuery
          ? <section className="family-section" aria-label="Search results">
            <h3 role="status">{groups.length} {groups.length === 1 ? 'family' : 'families'} matching “{query}”</h3>
            {shownMatches.length
              ? shownMatches.map(groupRow)
              : <p className="family-empty">No matching models in this view. Try another name or change the source filter.</p>}
          </section>
          : <>
            {chosen.length
              ? <section className="family-section" aria-label="Selected families">
                <h3>Shown <span>{chosen.length}</span></h3>
                {chosen.map(groupRow)}
              </section>
              : null}
            {suggested.length
              ? <section className="family-section" aria-label="Suggested families">
                <h3>Suggested <span>{suggested.length}</span></h3>
                {suggested.map(groupRow)}
              </section>
              : null}
            {shownMatches.length
              ? <section className="family-section" aria-label="Browse families">
                <h3>More models <span>{browseCount}</span></h3>
                {shownMatches.map(groupRow)}
              </section>
              : null}
          </>}
      </div>
      {pageCount > 1
        ? <nav className="family-pagination" aria-label="Model result pages">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => { setPage(currentPage - 1); if (resultsRef.current) resultsRef.current.scrollTop = 0; }}
          >Previous</button>
          <span>{currentPage + 1} / {pageCount}</span>
          <button
            type="button"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => { setPage(currentPage + 1); if (resultsRef.current) resultsRef.current.scrollTop = 0; }}
          >Next</button>
        </nav>
        : null}
      {atLimit
        ? <p className="family-cap-notice" role="status">Selection limit reached. Remove a record before adding another.</p>
        : null}
      <footer className="family-rail-footer">
        {!selected.length && onUndoClear
          ? <button type="button" onClick={onUndoClear}>Undo clear</button>
          : <button type="button" onClick={onReset} disabled={!selected.length}>Clear</button>}
        {suggestedIds.length
          ? <button type="button" className="rail-action" onClick={onSuggested} disabled={sameIds(selected, suggestedIds)}>Reset</button>
          : null}
        {presets.length
          ? <details className="rail-presets">
            <summary>Ready-made sets</summary>
            <div>{presets.map(preset => (
              <button type="button" key={preset.id} title={preset.description} onClick={() => onPreset(preset)}>
                {preset.label}
              </button>
            ))}</div>
          </details>
          : null}
      </footer>
      {selectionNotice ? <p className="family-selection-notice" role="status">{selectionNotice}</p> : null}
    </aside>
  );
}

export default memo(ModelSelector);
