/// <reference types="bun" />

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRIMARY_NAV, PROJECT_NAV } from "../src/lib/site-nav";

const source = readFileSync("src/components/Header.astro", "utf8");

const zIndexFor = (selector: string, startAt = 0): number => {
  const selectorIndex = source.indexOf(selector, startAt);
  const blockEnd = source.indexOf("}", selectorIndex);
  const block = source.slice(selectorIndex, blockEnd);
  const value = block.match(/z-index:\s*(\d+)/)?.[1];
  if (!value) throw new Error(`Missing z-index for ${selector}`);
  return Number(value);
};

test("the open mobile menu button stays above its dismiss overlay", () => {
  const overlayZIndex = zIndexFor(".mobile-nav-overlay {");
  const mobileMediaIndex = source.indexOf("@media (max-width: 900px)");
  expect(mobileMediaIndex).toBeGreaterThan(-1);
  const controlsZIndex = zIndexFor(".mobile-controls {", mobileMediaIndex);

  expect(controlsZIndex).toBeGreaterThan(overlayZIndex);
});

test("the mobile navigation keeps the primary links in the same order as desktop", () => {
  // Both menus render from the same lists in src/lib/site-nav.ts, primary first.
  const desktopIndex = source.indexOf('aria-label="Primary"');
  const mobileNavIndex = source.indexOf('<nav id="mobile-nav"');
  expect(source.indexOf("primaryLinks.map", desktopIndex)).toBeLessThan(mobileNavIndex);
  const mobilePrimary = source.indexOf("primaryLinks.map", mobileNavIndex);
  const mobileSecondary = source.indexOf("moreLinks.map", mobileNavIndex);
  const mobileProject = source.indexOf("projectLinks.map", mobileNavIndex);
  expect(mobilePrimary).toBeGreaterThan(mobileNavIndex);
  expect(mobileSecondary).toBeGreaterThan(mobilePrimary);
  expect(mobileProject).toBeGreaterThan(mobileSecondary);

  expect(PRIMARY_NAV.map((link) => link.label)).toEqual(["Stats", "Explore", "Compare", "Models", "Benchmarks", "Labs", "Play"]);
  expect(PROJECT_NAV.map((link) => link.label)).toEqual(["About", "Contact"]);

  expect(source).toContain('nav id="mobile-nav" class="mobile-nav" inert');
  expect(source).toContain('tabindex="-1"');
});

// As a deferred file it came after the first paint, and on a slow phone the first tap on the menu was lost.
test("the header's script is in the page, ahead of the mark the first paint waits for", () => {
  const script = source.indexOf("<script is:inline set:html={headerScript + earlyTaps} />");
  expect(script).toBeGreaterThan(source.indexOf("</header>"));
  expect(script).toBeLessThan(source.indexOf('id="header-end"'));
});

// Safari does not focus a tapped button, so closing search had nothing to hand focus back to and it went to the page.
test("a search button has the focus when it opens search, even where a tap does not focus it", () => {
  const listeners: Record<string, (event: { target: unknown }) => void> = {}, body = {}, header = { classList: { toggle() {} }, querySelectorAll: () => [], querySelector: () => null };
  const page = { body, activeElement: body as unknown, documentElement: { dataset: {} }, getElementById: () => null, querySelector: () => header, addEventListener: (type: string, run: (event: { target: unknown }) => void) => { listeners[type] = run; } };
  const view = Object.assign(new EventTarget(), { scrollY: 0 });
  new Function("document", "window", readFileSync("scripts/static-js/header.js", "utf8"))(page, view);
  const button = { closest: () => button, getAttribute: () => "", focus: () => { page.activeElement = button; } };
  let focused: unknown;
  view.addEventListener("ai-stats:open-model-search", () => { focused = page.activeElement; });
  listeners.click({ target: button });
  expect(focused).toBe(button);
  const field = page.activeElement = {};
  listeners.click({ target: button });
  expect(focused).toBe(field);
});

// It was 88% solid with a blur. The build dropped the blur for Chrome and Firefox, and the page could be read behind the menu.
test("the header is solid, so nothing that scrolls under it shows", () => {
  const rule = readFileSync("src/styles/ecosystem.css", "utf8").match(/\.eco-header \{[^}]*\}/)![0];
  expect(rule).toContain("background: var(--surface-0);");
});

test("a header button does not scroll the page when it takes focus", () => {
  // Layout.astro gives everything with an id some room above it for section links.
  expect(source).toMatch(/\.header \[id\] \{\s*scroll-margin-top: 0;/);
});
