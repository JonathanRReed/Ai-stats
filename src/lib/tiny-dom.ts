/**
 * Test support: enough of a page for the scripts that run inline, so a test can run one as the visitor's browser gets
 * it, with nothing else in scope. Reads well-formed HTML, and selectors made of tags, #id, .class, [attribute], :is(),
 * :not(), spaces and commas.
 */
type Listener = (event: { type: string; target: unknown }) => void;
const VOID = new Set(['input', 'path', 'line', 'circle']);
const dashed = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
/** Splits on a separator that stands outside brackets. */
const split = (text: string, at: RegExp) => {
  const parts = ['']; let depth = 0;
  for (const letter of text.trim()) {
    if (/[([]/.test(letter)) depth += 1; else if (/[)\]]/.test(letter)) depth -= 1;
    if (!depth && at.test(letter)) parts.push(''); else parts[parts.length - 1] += letter;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
};

export class TinyText { parent: TinyElement | null = null; constructor(public textContent: string) {} cloneNode() { return new TinyText(this.textContent); } }
type TinyNode = TinyElement | TinyText;
export class TinyElement {
  parent: TinyElement | null = null; childNodes: TinyNode[] = []; attributes = new Map<string, string>(); heard: [string, Listener][] = [];
  content?: TinyElement; checked = false; offsetParent = {};
  constructor(public tag: string) { if (tag === 'template') this.content = new TinyElement('fragment'); }
  dataset = new Proxy({} as Record<string, string | undefined>, {
    get: (_, name: string) => this.attributes.get(`data-${dashed(name)}`), has: (_, name: string) => this.attributes.has(`data-${dashed(name)}`),
    set: (_, name: string, value) => { this.attributes.set(`data-${dashed(name)}`, String(value)); return true; }, deleteProperty: (_, name: string) => { this.attributes.delete(`data-${dashed(name)}`); return true; },
  });
  style = { setProperty: (name: string, value: string) => { this.attributes.set('style', `${this.attributes.get('style') ?? ''}${name}:${value};`); } };
  classList = { toggle: (name: string, on: boolean) => { const names = this.className.split(' ').filter((item) => item && item !== name); this.className = (on ? [...names, name] : names).join(' '); } };
  get className() { return this.attributes.get('class') ?? ''; } set className(value) { this.attributes.set('class', value); }
  get hidden() { return this.attributes.has('hidden'); } set hidden(on) { if (on) this.attributes.set('hidden', ''); else this.attributes.delete('hidden'); }
  get value() { return this.attributes.get('value'); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
  toggleAttribute(name: string, on: boolean) { if (on) this.attributes.set(name, ''); else this.attributes.delete(name); }
  get children() { return this.childNodes.filter((node): node is TinyElement => node instanceof TinyElement); }
  get parentElement() { return this.parent; } get firstChild() { return this.childNodes[0]; }
  get nextSibling(): TinyNode | null { return this.parent?.childNodes[this.parent.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.childNodes.map((node) => node.textContent).join(''); } set textContent(text: string) { this.replaceChildren(text); }
  set innerHTML(html: string) { (this.content ?? this).replaceChildren(...parse(html).childNodes); }
  append(...nodes: (TinyNode | string)[]) { for (const item of nodes) { const node = typeof item === 'string' ? new TinyText(item) : item; node.parent?.drop(node); node.parent = this; this.childNodes.push(node); } }
  drop(node: TinyNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parent = null; }
  remove() { this.parent?.drop(this); }
  before(node: TinyElement) { node.parent?.drop(node); node.parent = this.parent; this.parent!.childNodes.splice(this.parent!.childNodes.indexOf(this), 0, node); }
  replaceWith(node: TinyElement) { this.before(node); this.remove(); }
  replaceChildren(...nodes: (TinyNode | string)[]) { for (const node of [...this.childNodes]) this.drop(node); this.append(...nodes); }
  cloneNode(): TinyElement { const copy = new TinyElement(this.tag); copy.attributes = new Map(this.attributes); copy.append(...this.childNodes.map((node) => node.cloneNode())); copy.content?.append(...this.content!.childNodes.map((node) => node.cloneNode())); return copy; }
  all(): TinyElement[] { return this.children.flatMap((child) => [child, ...child.all()]); }
  matches(selector: string): boolean {
    return split(selector, /,/).some((one) => {
      const steps = split(one.replace(/\s*>\s*/g, ' '), / /), own = steps.pop()!;
      const parts = own.match(/:(?:is|not)\((?:[^()]|\([^()]*\))*\)|\[[^\]]+\]|[.#]?[\w-]+/g) ?? [];
      const fits = parts.every((part) => {
        if (part[0] === ':') return this.matches(part.slice(part.indexOf('(') + 1, -1)) === part.startsWith(':is');
        if (part[0] === '.') return this.className.split(' ').includes(part.slice(1));
        if (part[0] === '#') return this.getAttribute('id') === part.slice(1);
        if (part[0] !== '[') return this.tag === part;
        const [, name, value] = part.match(/^\[([\w-]+)(?:="?(.*?)"?)?\]$/)!;
        return this.attributes.has(name) && (value === undefined || this.getAttribute(name) === value);
      });
      return fits && (!steps.length || Boolean(this.parent?.closest(steps.join(' '))));
    });
  }
  closest(selector: string): TinyElement | null { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
  querySelectorAll(selector: string) { return this.all().filter((element) => element.matches(selector)); }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }
  addEventListener(type: string, run: Listener) { this.heard.push([type, run]); }
  dispatchEvent(event: { type: string }) { for (const [type, run] of this.heard) if (type === event.type) run({ type, target: this }); return true; }
  focus() {}
}

export function parse(html: string): TinyElement {
  const root = new TinyElement('fragment'), open = [root];
  const text = (value: string) => value.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
  for (const [, end, tag, attributes = '', words] of html.matchAll(/<(\/?)([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    const into = open[open.length - 1].content ?? open[open.length - 1];
    if (words) { if (words.trim()) into.append(text(words)); continue; }
    if (end) { open.pop(); continue; }
    const element = new TinyElement(tag);
    for (const [, name, value = ''] of attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) element.attributes.set(name, text(value));
    into.append(element);
    if (!VOID.has(tag)) open.push(element);
  }
  return root;
}

/** Runs a finished script on a page. It sees the page, the few named things, and what every browser has. */
export function runInline(script: string, page: TinyElement, choice: { off: string[]; html?: Record<string, string> }, extra: Record<string, unknown> = {}) {
  const heard: [string, Listener][] = [], listen = (type: string, run: Listener) => { heard.push([type, run]); };
  const documentElement = new TinyElement('html');
  Object.assign(documentElement.dataset, choice.html);
  const document = {
    readyState: 'complete', documentElement, addEventListener: listen, querySelector: (selector: string) => page.querySelector(selector), querySelectorAll: (selector: string) => page.querySelectorAll(selector),
    createElement: (tag: string) => new TinyElement(tag), createElementNS: (_: string, tag: string) => new TinyElement(tag), importNode: (node: TinyElement) => node.cloneNode(),
  };
  const window: Record<string, unknown> = { levelsOff: () => choice.off, ...extra };
  const scope = { document, window, addEventListener: listen, ...window };
  new Function(...Object.keys(scope), `"use strict";${script}`)(...Object.values(scope));
  return { document, documentElement, window, send: (type: string, target?: TinyElement) => { for (const [name, run] of heard) if (name === type) run({ type, target }); } };
}
