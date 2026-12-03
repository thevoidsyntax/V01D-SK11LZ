// Measures accessibility facts from the rendered page. Returns plain data.
// The decisions live in a11y_rules.py. hook() runs before the page loads and
// records click listeners; scan() runs once; stop() runs after each Tab press.
({
  hook() {
    const clicks = new WeakSet();
    window.__a11yClicks = clicks;
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, ...rest) {
      if (this instanceof Element && /^(click|mousedown|pointerdown)$/.test(type)) clicks.add(this);
      return add.call(this, type, ...rest);
    };
  },

  visible(el) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  },

  label(el) {
    return (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 60);
  },

  ring(cs) {
    return {
      outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0,
      look: [cs.boxShadow, cs.borderTopColor, cs.borderTopWidth, cs.backgroundColor,
             cs.color, cs.textDecorationLine].join('|'),
    };
  },

  parse(c) {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    if (p.length < 3 || p.some(Number.isNaN)) return null;
    return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 };
  },

  // The opaque colour behind an element, or null when it cannot be measured
  // (gradient or image, partial transparency, opacity). Never guessed.
  background(el) {
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none' || parseFloat(cs.opacity) < 1) return null;
      const c = this.parse(cs.backgroundColor);
      if (!c) return null;
      if (c.a === 1) return c.rgb;
      if (c.a > 0) return null;
    }
    return [255, 255, 255];
  },

  contrast(all) {
    const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/;
    const texts = all.filter(el => !SKIP.test(el.tagName) && this.visible(el)
      && el.getBoundingClientRect().width > 1 && !el.closest('[disabled],[aria-disabled="true"]')
      && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
    const seen = new Set();
    const samples = [];
    let skipped = 0;
    for (const el of texts) {
      const cs = getComputedStyle(el);
      const fg = this.parse(cs.color);
      const bg = fg && this.background(el);
      if (!fg || fg.a < 1 || !bg) { skipped++; continue; }
      const size = parseFloat(cs.fontSize);
      const weight = parseInt(cs.fontWeight, 10) || 400;
      const key = [fg.rgb, bg, size, weight].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      samples.push({ tag: el.tagName.toLowerCase(), text: this.label(el), fg: fg.rgb, bg, size, weight });
    }
    return { textSamples: samples.slice(0, 200), contrastSkipped: skipped };
  },

  // WCAG 2.5.8: an undersized target passes when a 24px circle centred on it
  // touches no other target and no other undersized target's circle.
  smallTargets() {
    const TARGET = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],summary';
    const els = [...document.querySelectorAll(TARGET)].filter(el => this.visible(el) && !el.disabled).slice(0, 300);
    const rects = els.map(el => el.getBoundingClientRect());
    const inline = el => el.tagName === 'A' && getComputedStyle(el).display === 'inline'
      && [...el.parentElement.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    const centre = r => [r.left + r.width / 2, r.top + r.height / 2];
    const near = (c, o) => Math.hypot(Math.max(o.left - c[0], 0, c[0] - o.right), Math.max(o.top - c[1], 0, c[1] - o.bottom)) < 12;
    const under = rects.map(r => r.width < 24 || r.height < 24);
    const out = [];
    els.forEach((el, i) => {
      if (!under[i] || inline(el)) return;
      const c = centre(rects[i]);
      const crowded = rects.some((o, j) => j !== i && (near(c, o)
        || (under[j] && Math.hypot(c[0] - centre(o)[0], c[1] - centre(o)[1]) < 24)));
      if (crowded) out.push({ tag: el.tagName.toLowerCase(), text: this.label(el),
        w: Math.round(rects[i].width), h: Math.round(rects[i].height) });
    });
    return out.slice(0, 12);
  },

  scan() {
    const meta = document.querySelector('meta[name="viewport"]');
    const all = [...document.querySelectorAll('body *')];
    const focusable = all.filter(el => el.tabIndex >= 0 && !el.disabled && this.visible(el));
    this.rest = new Map(focusable.map(el => [el, this.ring(getComputedStyle(el)).look]));

    const positiveTabindex = all
      .filter(el => parseInt(el.getAttribute('tabindex'), 10) > 0)
      .map(el => ({ tag: el.tagName.toLowerCase(), value: el.tabIndex, text: this.label(el) }));

    const NATIVE = 'a[href],button,input,select,textarea,summary,label,[contenteditable]';
    const clicks = window.__a11yClicks || new WeakSet();
    const pointer = el => el && getComputedStyle(el).cursor === 'pointer';
    const clickNotFocusable = all
      .filter(el => this.visible(el) && el.tabIndex < 0 && !el.closest(NATIVE))
      .filter(el => el.hasAttribute('onclick') || clicks.has(el) || (pointer(el) && !pointer(el.parentElement)))
      .map(el => ({ tag: el.tagName.toLowerCase(), text: this.label(el) }));

    return {
      viewport: meta ? meta.getAttribute('content') || '' : '',
      focusable: focusable.length,
      positiveTabindex,
      clickNotFocusable: clickNotFocusable.slice(0, 12),
      ...this.contrast(all),
      smallTargets: this.smallTargets(),
    };
  },

  stop() {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    const now = this.ring(getComputedStyle(el));
    const rest = this.rest.get(el);
    const ring = now.outline || (rest !== undefined && rest !== now.look);

    const r = el.getBoundingClientRect();
    const points = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 2, r.top + 2],
                    [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]];
    const seen = points.some(([x, y]) => {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return hit && (hit === el || el.contains(hit));
    });

    return { id: this.key(el), tag: el.tagName.toLowerCase(), text: this.label(el), ring, obscured: !seen };
  },

  key(el) {
    if (!this.keys) { this.keys = new WeakMap(); this.next = 0; }
    if (!this.keys.has(el)) this.keys.set(el, ++this.next);
    return this.keys.get(el);
  },
})
