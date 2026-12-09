import { expect, test } from "bun:test";
import { opensModelSearchOnSlash, type ShortcutEvent } from "./model-search-shortcut";

const press = (overrides: Partial<ShortcutEvent> = {}): ShortcutEvent => ({
  key: "/", metaKey: false, ctrlKey: false, altKey: false, isComposing: false, target: { tagName: "BODY" }, ...overrides,
});

test("a bare slash outside any field opens model search", () => {
  expect(opensModelSearchOnSlash(press(), false)).toBe(true);
  expect(opensModelSearchOnSlash(press({ target: null }), false)).toBe(true);
});

test("a slash typed into a field stays a slash", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"]) {
    expect(opensModelSearchOnSlash(press({ target: { tagName } }), false)).toBe(false);
  }
  expect(opensModelSearchOnSlash(press({ target: { tagName: "DIV", isContentEditable: true } }), false)).toBe(false);
  expect(opensModelSearchOnSlash(press({ target: { tagName: "DIV", getAttribute: () => "textbox" } }), false)).toBe(false);
});

test("modifiers, composition, other keys and open dialogs never open it", () => {
  expect(opensModelSearchOnSlash(press({ metaKey: true }), false)).toBe(false);
  expect(opensModelSearchOnSlash(press({ ctrlKey: true }), false)).toBe(false);
  expect(opensModelSearchOnSlash(press({ altKey: true }), false)).toBe(false);
  expect(opensModelSearchOnSlash(press({ isComposing: true }), false)).toBe(false);
  expect(opensModelSearchOnSlash(press({ key: "k" }), false)).toBe(false);
  expect(opensModelSearchOnSlash(press(), true)).toBe(false);
});
