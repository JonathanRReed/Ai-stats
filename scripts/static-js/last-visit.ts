/**
 * Fills "Since your last visit" on Home for a returning visitor. The build bundles this into src/generated/last-visit.js,
 * and LastVisitStrip.astro writes it into the page right after the strip. It has to run there, before the first paint:
 * from a file it ran seconds later on a slow phone, and pushed the chart down while it was being read.
 */
import {LAST_VISIT_SESSION_KEY, LAST_VISIT_STORAGE_KEY, resolveVisitStorage, updatesSinceLastVisit, type VisitPayload} from "../../src/lib/last-visit";

// A release day is the source's own. When we first saw a model is our reading, so it gets the day it was in US Pacific time (formatDay).
const dayFormat = (timeZone: string) => new Intl.DateTimeFormat("en-US", {month: "short", day: "numeric", timeZone});
const releaseDay = dayFormat("UTC"), seenDay = dayFormat("America/Los_Angeles");
const visitFormat = new Intl.DateTimeFormat("en-US", {month: "short", day: "numeric", year: "numeric"});

const read = (storage: () => Storage, key: string): string | null => {
  try { return storage().getItem(key); } catch { return null; }
};
const write = (storage: () => Storage, key: string, value: string) => {
  try { storage().setItem(key, value); } catch { /* Storage full or blocked: the strip simply stays hidden next time. */ }
};
const storageAvailable = () => {
  try { return typeof window.localStorage?.getItem === "function"; } catch { return false; }
};

const setup = (root: HTMLElement | null) => {
  if (!root || !storageAvailable()) return;
  const now = Date.now();
  const state = resolveVisitStorage(read(() => localStorage, LAST_VISIT_STORAGE_KEY), read(() => sessionStorage, LAST_VISIT_SESSION_KEY), now);
  write(() => localStorage, LAST_VISIT_STORAGE_KEY, state.stored);
  write(() => sessionStorage, LAST_VISIT_SESSION_KEY, state.session);
  if (state.baseline === null) return;

  let payload: VisitPayload;
  try {
    payload = JSON.parse(document.getElementById("last-visit-data")?.textContent ?? "") as VisitPayload;
  } catch { return; }
  if (!payload || !Array.isArray(payload.candidates)) return;
  // Three rows on a phone keep the first chart on screen. The "more in all models" link covers the rest.
  const limit = window.matchMedia("(max-width: 600px)").matches ? 3 : undefined;
  const {items, total, complete} = updatesSinceLastVisit(payload, state.baseline, limit);
  if (!items.length) return;

  const list = root.querySelector("[data-last-visit-list]");
  const dateLabel = root.querySelector("[data-last-visit-date]");
  const more = root.querySelector<HTMLAnchorElement>("[data-last-visit-more]");
  if (!list) return;
  if (dateLabel) dateLabel.textContent = ` on ${visitFormat.format(new Date(state.baseline))}`;
  list.replaceChildren(...items.map((item) => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    link.href = item.href;
    const name = document.createElement("span");
    name.className = "last-visit-name";
    name.textContent = item.name;
    const meta = document.createElement("span");
    meta.className = "last-visit-meta";
    const time = document.createElement("time");
    time.dateTime = item.date;
    time.textContent = item.reason === "released" ? releaseDay.format(new Date(`${item.date}T00:00:00Z`)) : seenDay.format(new Date(item.date));
    meta.append(`${item.provider} · ${item.reason === "released" ? "Released" : "First observed"} `, time);
    link.append(name, meta);
    li.append(link);
    return li;
  }));
  const hiddenCount = total - items.length;
  if (more && (hiddenCount > 0 || !complete)) {
    more.textContent = complete ? `${hiddenCount} more in all models` : "More in all models";
    more.hidden = false;
  }
  root.hidden = false;
};

setup(document.querySelector<HTMLElement>("[data-last-visit]"));
