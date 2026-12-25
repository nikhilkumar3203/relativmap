/**
 * Zero-dependency minimal DOM + Canvas 2D test harness for UI mounting and
 * event-lifecycle integration tests under `node --test` (Termux / offline CI safe).
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function parseAttributes(rawAttrStr) {
  const attrs = new Map();
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(rawAttrStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs.set(key, val);
  }
  return attrs;
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function makeCanvas2dContext() {
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    save() {},
    restore() {},
    setTransform() {},
    scale() {},
    translate() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fill() {},
    stroke() {},
    clip() {},
    fillText() {},
    strokeText() {},
    setLineDash() {},
    drawImage() {},
    measureText(txt) {
      const m = String(this.font || '').match(/([\d.]+)px/);
      const px = m ? Number(m[1]) : 12;
      const mono = String(this.font || '').includes('monospace');
      return { width: String(txt ?? '').length * px * (mono ? 0.62 : 0.56) };
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
}

class MockClassList {
  constructor(el) {
    this.el = el;
  }
  _set() {
    return new Set(String(this.el._className || '').split(/\s+/).filter(Boolean));
  }
  _commit(set) {
    this.el._className = Array.from(set).join(' ');
  }
  add(...names) {
    const s = this._set();
    for (const n of names) if (n) s.add(n);
    this._commit(s);
  }
  remove(...names) {
    const s = this._set();
    for (const n of names) s.delete(n);
    this._commit(s);
  }
  toggle(name, force) {
    const s = this._set();
    const next = force !== undefined ? Boolean(force) : !s.has(name);
    if (next) s.add(name);
    else s.delete(name);
    this._commit(s);
    return next;
  }
  contains(name) {
    return this._set().has(name);
  }
}

export class MockElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || 'div').toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentElement = null;
    this.children = [];
    this.style = {};
    this._attrs = new Map();
    this._className = '';
    this.classList = new MockClassList(this);
    this._listeners = new Map();
    this._text = '';
    this.value = '';
    this.disabled = false;
    this.open = false;
    this.scrollTop = 0;
    this.files = [];

    this.dataset = new Proxy(
      {},
      {
        get: (_, prop) => {
          const attr = `data-${String(prop).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
          return this._attrs.get(attr);
        },
        set: (_, prop, val) => {
          const attr = `data-${String(prop).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
          this._attrs.set(attr, String(val));
          return true;
        },
      },
    );
  }

  get id() {
    return this._attrs.get('id') ?? '';
  }
  set id(v) {
    this._attrs.set('id', String(v));
  }
  get className() {
    return this._className;
  }
  set className(v) {
    this._className = String(v ?? '');
    this._attrs.set('class', this._className);
  }
  get textContent() {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v ?? '');
  }
  get innerText() {
    return this.textContent;
  }
  set innerText(v) {
    this.textContent = v;
  }
  get innerHTML() {
    return this.textContent;
  }
  set innerHTML(html) {
    this.children = [];
    this._text = '';
    if (!html) return;
    parseFragmentInto(this, String(html), this.ownerDocument);
    if (this.tagName === 'SELECT') {
      const opts = this.querySelectorAll('option');
      const selected = opts.find((o) => o._attrs.has('selected')) ?? opts[0];
      if (selected) this.value = selected.value;
    }
  }

  setAttribute(name, val) {
    const k = String(name).toLowerCase();
    const s = String(val ?? '');
    this._attrs.set(k, s);
    if (k === 'class') this._className = s;
    if (k === 'value') this.value = s;
  }
  getAttribute(name) {
    const k = String(name).toLowerCase();
    if (k === 'class') return this._className;
    return this._attrs.has(k) ? this._attrs.get(k) : null;
  }
  hasAttribute(name) {
    return this._attrs.has(String(name).toLowerCase());
  }

  append(...nodes) {
    for (const n of nodes) {
      if (typeof n === 'string') {
        this._text += n;
      } else if (n) {
        n.parentElement = this;
        this.children.push(n);
      }
    }
  }
  appendChild(node) {
    if (node) {
      node.parentElement = this;
      this.children.push(node);
    }
    return node;
  }
  removeChild(node) {
    const idx = this.children.indexOf(node);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      node.parentElement = null;
    }
    return node;
  }
  remove() {
    this.parentElement?.removeChild(this);
  }
  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const arr = this._listeners.get(type);
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  }
  getListenerCount(type) {
    return this._listeners.get(type)?.length ?? 0;
  }
  dispatchEvent(event) {
    const evt = {
      type: event?.type ?? event,
      target: event?.target ?? this,
      currentTarget: this,
      key: event?.key,
      clientX: event?.clientX ?? 0,
      clientY: event?.clientY ?? 0,
      pointerId: event?.pointerId ?? 1,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
      ...event,
    };
    const arr = [...(this._listeners.get(evt.type) ?? [])];
    for (const fn of arr) {
      fn.call(this, evt);
    }
    return !evt.defaultPrevented;
  }
  click() {
    this.dispatchEvent({ type: 'click', target: this });
  }
  focus() {}
  scrollIntoView() {}
  setPointerCapture() {}
  releasePointerCapture() {}
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.dispatchEvent({ type: 'close' });
  }
  getContext() {
    return makeCanvas2dContext();
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 640, height: 380, right: 640, bottom: 380 };
  }
  toBlob(cb) {
    cb(new Blob(['PNG'], { type: 'image/png' }));
  }

  matches(selector) {
    return selector
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .some((part) => matchChain(this, part));
  }
  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (el) => {
      for (const ch of el.children) {
        if (ch.matches(selector)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function matchSimple(el, token) {
  let rem = token.trim();
  if (!rem) return false;
  const tagMatch = rem.match(/^([a-zA-Z0-9_-]+)/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[1].toUpperCase()) return false;
    rem = rem.slice(tagMatch[1].length);
  }
  while (rem.length > 0) {
    if (rem.startsWith('#')) {
      const m = rem.match(/^#([a-zA-Z0-9_-]+)/);
      if (!m || el.id !== m[1]) return false;
      rem = rem.slice(m[0].length);
    } else if (rem.startsWith('.')) {
      const m = rem.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !el.classList.contains(m[1])) return false;
      rem = rem.slice(m[0].length);
    } else if (rem.startsWith('[')) {
      const m = rem.match(/^\[([^\]]+)\]/);
      if (!m) return false;
      const expr = m[1];
      const eq = expr.indexOf('=');
      if (eq < 0) {
        if (!el.hasAttribute(expr.trim())) return false;
      } else {
        const key = expr.slice(0, eq).trim().toLowerCase();
        const want = expr.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
        if ((el.getAttribute(key) ?? '') !== want) return false;
      }
      rem = rem.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function matchChain(el, chain) {
  const parts = chain.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return false;
  if (!matchSimple(el, parts[parts.length - 1])) return false;
  let cur = el.parentElement;
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    while (cur && !matchSimple(cur, parts[i])) {
      cur = cur.parentElement;
    }
    if (!cur) return false;
    cur = cur.parentElement;
  }
  return true;
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&harr;/g, '↔')
    .replace(/&rarr;/g, '→')
    .replace(/&minus;/g, '−');
}

function parseFragmentInto(root, html, doc) {
  const stack = [root];
  const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+[^<>]*?)?)(\/?)\s*>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(html)) !== null) {
    const cur = stack[stack.length - 1];
    if (m[1]) {
      const closeTag = m[1].toUpperCase();
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tagName === closeTag) {
          stack.length = i;
          break;
        }
      }
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const el = new MockElement(tag, doc);
      const attrs = parseAttributes(m[3] || '');
      for (const [k, v] of attrs.entries()) {
        el.setAttribute(k, decodeEntities(v));
      }
      if (tag === 'option' && !attrs.has('value')) {
        el._implicitValue = true;
      }
      cur.appendChild(el);
      if (!m[4] && !VOID_TAGS.has(tag)) {
        stack.push(el);
      }
    } else if (m[5]) {
      const txt = decodeEntities(m[5]);
      if (cur._implicitValue) {
        cur.value += txt;
      }
      cur._text += txt;
    }
  }
}

export function loadOfflineGeoGlobals(rootDir) {
  const ctx = { window: {}, globalThis: {}, self: {}, Math };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(rootDir, 'vendor/d3-array.min.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(rootDir, 'vendor/d3-geo.min.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(rootDir, 'vendor/topojson-client.min.js'), 'utf8'), ctx);
  return { d3: ctx.d3, topojson: ctx.topojson };
}

export function createMockDocument() {
  const listeners = new Map();
  const doc = {
    body: null,
    createElement: (tag) => new MockElement(tag, doc),
    getElementById(id) {
      return this.body.querySelector(`#${id}`);
    },
    querySelector(sel) {
      return this.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      return this.body.querySelectorAll(sel);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatchEvent(event) {
      const evt = {
        type: event?.type ?? event,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        ...event,
      };
      for (const fn of [...(listeners.get(evt.type) ?? [])]) {
        fn.call(doc, evt);
      }
      return !evt.defaultPrevented;
    },
  };
  doc.body = new MockElement('body', doc);
  return doc;
}

export async function withMockDom({ rootDir, windowProps = {}, storage = null } = {}, fn) {
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    localStorage: globalThis.localStorage,
    devicePixelRatio: globalThis.devicePixelRatio,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    d3: globalThis.d3,
    topojson: globalThis.topojson,
  };

  const memStorage = storage ?? (() => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    };
  })();

  const doc = createMockDocument();
  const win = {
    document: doc,
    localStorage: memStorage,
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    removeEventListener() {},
    ...windowProps,
  };

  const geo = rootDir ? loadOfflineGeoGlobals(rootDir) : {};
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.localStorage = memStorage;
  globalThis.devicePixelRatio = 1;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  if (geo.d3) globalThis.d3 = geo.d3;
  if (geo.topojson) globalThis.topojson = geo.topojson;

  try {
    return await fn({ document: doc, window: win, localStorage: memStorage });
  } finally {
    globalThis.window = prev.window;
    globalThis.document = prev.document;
    globalThis.localStorage = prev.localStorage;
    globalThis.devicePixelRatio = prev.devicePixelRatio;
    globalThis.requestAnimationFrame = prev.requestAnimationFrame;
    globalThis.cancelAnimationFrame = prev.cancelAnimationFrame;
    globalThis.d3 = prev.d3;
    globalThis.topojson = prev.topojson;
  }
}
