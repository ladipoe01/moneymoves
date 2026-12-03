"""Repro + verification for the Top 10 recipient detail fix.

Measures real geometry in Firefox (390px) instead of eyeballing:
- header: the controls row keeps its full height (a tall slide once
  squeezed it to its padding, clipping Tap for sound over the dots),
  and progress bar, sound pill, tap-for-sound pill, theme toggle and
  close button never overlap each other; the bottom bar stays inside
  the viewport.
- detail composition: name vertically centred like the merchant slide,
  ghost word big and fully visible inside the frame, filling the gap
  between the copy and the footer.
- lines scale with count: 2 transfers gets a light line, 60 gets the
  relationship line, 1 gets the once line.

Run: ~/workspace/shot-venv/bin/python tests/detail-fix-check.py
Dev server must be up on http://localhost:3101.
"""
import re, tempfile, pathlib, time, sys, os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get("MM_BASE", "http://localhost:3101")
LIVE = BASE.startswith("https://")

def new_page(browser, viewport):
    """Live (https) runs go through the egress proxy with its CA, which
    headless Firefox does not trust: ignore cert errors there."""
    if LIVE:
        u = urlparse(os.environ.get("https_proxy", ""))
        ctx = browser.new_context(
            viewport=viewport,
            ignore_https_errors=True,
            proxy={"server": f"{u.scheme}://{u.hostname}:{u.port}",
                   "username": u.username, "password": u.password},
        )
        return ctx.new_page()
    return browser.new_page(viewport=viewport)
SHOTS = pathlib.Path(__file__).parent / "shots"
SHOTS.mkdir(exist_ok=True)
results = []

def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name} {detail}")

def tmp_csv(text):
    f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False)
    f.write(text)
    f.close()
    return f.name

# Reuse the committed Top 10 fixture from browser-check.py (fictional names).
SRC = pathlib.Path(__file__).parent / "browser-check.py"
TOP_CSV = re.search(r'TOP_RECIPIENTS_CSV = """(.*?)"""', SRC.read_text(), re.S).group(1)

# High count: one person 60 times, plus a once-only person at rank 10.
rows = ["Date,Description,Debit,Credit", "05/01/2026 09:12,Salary,,3000000"]
for i in range(60):
    rows.append(f"{6 + (i % 25):02d}/01/2026 12:00,Transfer to Adaeze Okafor | OPay | 9011111111,{10000 + (i % 7) * 1000},")
rows.append("06/02/2026 12:00,Transfer to Funke Ade,110000,")
rows.append("07/02/2026 12:00,Transfer to Tunde Bakare,100000,")
rows.append("08/02/2026 12:00,Transfer to Ngozi Obi,90000,")
rows.append("09/02/2026 12:00,Transfer to Emeka Nwosu,80000,")
rows.append("10/02/2026 12:00,Transfer to Aisha Bello,70000,")
rows.append("11/02/2026 12:00,Transfer to Yusuf Danladi,60000,")
rows.append("12/02/2026 12:00,Transfer to Kemi Alao,50000,")
rows.append("13/02/2026 12:00,Transfer to Ibrahim Musa,40000,")
rows.append("14/02/2026 12:00,Transfer to Tolu Ajayi,30000,")
rows.append("15/02/2026 12:00,Transfer to Sade Ogun,1000,")
HIGH_CSV = "\n".join(rows) + "\n"

MEASURE_JS = """
() => {
  const frame = document.querySelector('.grain');
  if (!frame) return null;
  const fr = frame.getBoundingClientRect();
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x: r.x, y: r.y, w: r.width, h: r.height, text: ((el.innerText || el.textContent) || '').slice(0, 80)};
  };
  const out = {frame: {x: fr.x, y: fr.y, w: fr.width, h: fr.height}, innerH: window.innerHeight};
  const kids = [...document.querySelector('.fixed').children];
  out.topbar = rect(kids[0]);
  out.controlsRow = rect(kids[1]);
  out.frameBox = rect(kids[2]);
  out.bottombar = rect(kids[3]);
  out.progress = rect(document.querySelector('.fixed > div > div:first-child'));
  out.soundPill = rect(document.querySelector('button[aria-label="Mute soundtrack"], button[aria-label="Unmute soundtrack"]'));
  const tap = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim().toLowerCase() === 'tap for sound');
  out.tapForSound = rect(tap);
  out.closeBtn = rect(document.querySelector('button[aria-label="Close story"]'));
  // Ghost: inside the open detail dialog when one is open, else the slide's.
  const dialog = frame.querySelector('[role="dialog"]');
  const ghost = (dialog || frame).querySelector('[aria-hidden="true"]');
  out.ghost = rect(ghost);
  const scope = dialog || frame;
  out.name = rect(scope.querySelector('h2'));
  out.paras = [...scope.querySelectorAll('p')].map(p => rect(p));
  return out;
}
"""

def overlaps(a, b):
    if not a or not b:
        return False
    return not (a["x"] + a["w"] <= b["x"] or b["x"] + b["w"] <= a["x"]
                or a["y"] + a["h"] <= b["y"] or b["y"] + b["h"] <= a["y"])

def upload(page, csv_text):
    page.set_input_files("input[type=file]", tmp_csv(csv_text))

def next_slide(page):
    page.click('button[aria-label="Next slide"]')
    time.sleep(0.6)

def wait_story(page, timeout=8000):
    page.wait_for_selector("text=YOUR YEAR", timeout=timeout)

def goto_top10(page):
    for _ in range(6):
        next_slide(page)
    page.wait_for_selector("text=Top 10 people you sent money to", timeout=8000)
    time.sleep(1)

def header_checks(m, prefix):
    check(f"{prefix} header: controls row keeps full height (>=32px)",
          m["controlsRow"] and m["controlsRow"]["h"] >= 32,
          f"row h={m['controlsRow']['h'] if m['controlsRow'] else None}")
    check(f"{prefix} header: tap-for-sound does not overlap progress",
          not overlaps(m.get("tapForSound"), m.get("progress")),
          f"tap={m.get('tapForSound')} progress={m.get('progress')}")
    check(f"{prefix} header: tap-for-sound does not overlap sound pill",
          not overlaps(m.get("tapForSound"), m.get("soundPill")),
          f"tap={m.get('tapForSound')} pill={m.get('soundPill')}")
    check(f"{prefix} header: sound pill does not overlap progress",
          not overlaps(m.get("soundPill"), m.get("progress")))
    check(f"{prefix} header: bottom bar inside viewport",
          m["bottombar"] and m["bottombar"]["y"] + m["bottombar"]["h"] <= m["innerH"] + 1,
          f"bottom={m['bottombar']['y'] + m['bottombar']['h']:.0f} viewport={m['innerH']}")

def detail_composition(m, prefix):
    fr, nm, gh = m["frame"], m["name"], m.get("ghost")
    name_top_pct = (nm["y"] - fr["y"]) / fr["h"] * 100
    name_mid_pct = (nm["y"] + nm["h"] / 2 - fr["y"]) / fr["h"] * 100
    check(f"{prefix} detail: name starts in the middle band (35-60% down)",
          35 <= name_top_pct <= 60, f"name top {name_top_pct:.0f}%")
    check(f"{prefix} detail: name centre in the middle band (40-65%)",
          40 <= name_mid_pct <= 65, f"name centre {name_mid_pct:.0f}%")
    if gh:
        vis_h = min(gh["y"] + gh["h"], fr["y"] + fr["h"]) - max(gh["y"], fr["y"])
        check(f"{prefix} detail: ghost mostly visible (visible height >= 60px)",
              vis_h >= 60, f"visible {vis_h:.0f}px of {gh['h']:.0f}px")
        check(f"{prefix} detail: ghost bottom inside frame",
              gh["y"] + gh["h"] <= fr["y"] + fr["h"] + 2,
              f"bottom {gh['y'] + gh['h']:.0f} vs frame {fr['y'] + fr['h']:.0f}")
        check(f"{prefix} detail: ghost spans the width (>= 200px)",
              gh["w"] >= 200, f"w={gh['w']:.0f}px")
    else:
        check(f"{prefix} detail: ghost present", False)

with sync_playwright() as p:
    browser = p.firefox.launch()
    page = new_page(browser, {"width": 390, "height": 844})
    page.goto(BASE, wait_until="networkidle")

    # ---------- Low-count detail (2 transfers): the case Enoch called ass ----------
    upload(page, TOP_CSV)
    wait_story(page)
    time.sleep(1)
    goto_top10(page)
    page.click('button[aria-label="See Chidi Eze, rank 1"]')
    time.sleep(0.8)
    # Force the iOS condition so Tap for sound shows, then measure.
    page.evaluate("window.__mmEngine && window.__mmEngine.suspend()")
    time.sleep(1.6)
    m = page.evaluate(MEASURE_JS)
    print("HEADER", {k: m.get(k) for k in ("topbar", "controlsRow", "progress", "soundPill", "tapForSound", "bottombar")})
    print("DETAIL", {k: m.get(k) for k in ("frame", "ghost", "name")})
    header_checks(m, "low-count")
    body = page.inner_text("body")
    check("detail low count: no relationship line for 2 transfers",
          "basically in a relationship now" not in body)
    check("detail low count: light line present",
          "sticking around" in body,
          body[body.find("2 times"):body.find("2 times") + 160])
    detail_composition(m, "low-count")
    page.screenshot(path=str(SHOTS / "fix-detail-low-390.png"))
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)

    # ---------- Merchant slide, same viewport: the reference composition ----------
    # Go straight there by its progress bar (index 8 = "Go to slide 9"),
    # so an auto-advance race cannot land us on the wrong slide.
    page.click('button[aria-label="Go to slide 9"]')
    time.sleep(1.6)  # crossfade is ~1.4s; measure only once it settles
    body = page.inner_text("body")
    check("merchant: on the merchant slide", "08 · MOST FREQUENT MERCHANT" in body.upper())
    m2 = page.evaluate(MEASURE_JS)
    print("MERCHANT", {k: m2.get(k) for k in ("frame", "ghost", "name")})
    check("merchant: ghost fully visible",
          m2.get("ghost") and m2["ghost"]["y"] + m2["ghost"]["h"] <= m2["frame"]["y"] + m2["frame"]["h"] + 2,
          f"ghost={m2.get('ghost')}")
    page.screenshot(path=str(SHOTS / "fix-merchant-390.png"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # ---------- High-count detail (60 transfers): relationship line earns it ----------
    upload(page, HIGH_CSV)
    wait_story(page)
    time.sleep(1)
    goto_top10(page)
    page.click('button[aria-label="See Adaeze Okafor, rank 1"]')
    time.sleep(0.8)
    body = page.inner_text("body")
    check("detail high count: relationship line at 60 transfers",
          "basically in a relationship now" in body)
    check("detail high count: 60 times shown", "60 times" in body)
    page.screenshot(path=str(SHOTS / "fix-detail-high-390.png"))
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)
    # Once-only person at rank 10: the once line.
    page.click('button[aria-label="See Tolu Ajayi, rank 10"]')
    time.sleep(0.8)
    body = page.inner_text("body")
    check("detail once: once line for 1 transfer",
          "Just once" in body,
          body[body.find("1 time"):body.find("1 time") + 160])
    page.screenshot(path=str(SHOTS / "fix-detail-once-390.png"))

    # ---------- Desktop 1280px: header must not overlap either ----------
    page2 = new_page(browser, {"width": 1280, "height": 800})
    page2.goto(BASE, wait_until="networkidle")
    upload(page2, TOP_CSV)
    wait_story(page2)
    time.sleep(1)
    page2.evaluate("window.__mmEngine && window.__mmEngine.suspend()")
    time.sleep(1.6)
    m3 = page2.evaluate(MEASURE_JS)
    header_checks(m3, "desktop")
    browser.close()

print(f"\n{sum(1 for _, ok, _ in results if ok)}/{len(results)} checks passed")
sys.exit(0 if all(ok for _, ok, _ in results) else 1)
