"""Accessibility rules for a rendered page.

Pure, like taste_rules.py: the browser measures (a11y_probe.js and the tab walk
in check.py), this module decides. Each rule names the WCAG 2.2 criterion it
checks, so a finding can be argued with.
"""

import re

ZOOM_LOCK = re.compile(r"maximum-scale\s*=\s*1(\.0+)?\b|user-scalable\s*=\s*(no|0)\b", re.I)


def _f(out, rid, title, detail):
    out.append({"id": rid, "title": title, "detail": detail})


def _luminance(rgb):
    def lin(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(fg, bg):
    hi, lo = sorted((_luminance(fg), _luminance(bg)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def _needs(size, weight):
    """AA threshold: 3:1 for large text (24px, or 18.66px bold), 4.5:1 otherwise."""
    large = size >= 24 or (size >= 18.66 and weight >= 700)
    return 3.0 if large else 4.5


def evaluate(m):
    """Return one finding per issue found in the measurement dict."""
    out = []

    viewport = m.get("viewport") or ""
    if ZOOM_LOCK.search(viewport):
        _f(out, "A1", "zoom locked in the viewport meta (1.4.4)", repr(viewport))

    for t in m.get("positiveTabindex") or []:
        _f(out, "A2", "positive tabindex breaks the tab order (2.4.3)",
           f"{t.get('tag', 'el')} tabindex={t.get('value')}: {str(t.get('text', ''))[:40]!r}")

    for c in m.get("clickNotFocusable") or []:
        _f(out, "A3", "click target the keyboard cannot reach (2.1.1)",
           f"{c.get('tag', 'div')}: {str(c.get('text', ''))[:40]!r}")

    stops = m.get("focusStops") or []
    for s in stops:
        if not s.get("ring"):
            _f(out, "A4", "focus with no visible indicator (2.4.7)",
               f"{s.get('tag', 'el')}: {str(s.get('text', ''))[:40]!r}")
        if s.get("obscured"):
            _f(out, "A5", "focused element hidden behind other content (2.4.11)",
               f"{s.get('tag', 'el')}: {str(s.get('text', ''))[:40]!r}")

    if (m.get("focusable") or 0) > 0 and not stops:
        _f(out, "A6", "Tab never reaches a focusable element (2.1.1)",
           f"{m.get('focusable')} focusable element(s), 0 keyboard stops")

    for s in m.get("textSamples") or []:
        need = _needs(s.get("size", 16), s.get("weight", 400))
        ratio = contrast_ratio(s["fg"], s["bg"])
        if ratio < need:
            _f(out, "A7", "text contrast below AA (1.4.3)",
               f"{s.get('tag', 'el')}: {str(s.get('text', ''))[:40]!r} {ratio:.2f}:1, needs {need}:1")

    for t in m.get("smallTargets") or []:
        _f(out, "A8", "click target under 24x24 px with no spacing (2.5.8)",
           f"{t.get('tag', 'el')}: {str(t.get('text', ''))[:40]!r} {t.get('w')}x{t.get('h')}")

    return out
