"""Browser verification for MoneyMoves.
Firefox (390px mobile + desktop): landing, themes, parsing, story content,
screenshots. Chromium (localhost only): audio — headless Firefox cannot
resume an AudioContext at all (no audio backend), while Chromium runs it.
Screenshots go to tests/shots/.
Run: ~/workspace/shot-venv/bin/python tests/browser-check.py
"""
import time, pathlib, sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3101"
SHOTS = pathlib.Path(__file__).parent / "shots"
SHOTS.mkdir(exist_ok=True)
results = []

def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name} {detail}")

BIG_SPENDER_CSV = """Date,Description,Debit,Credit
05/01/2026 09:12,Salary,,500000
06/01/2026 23:40,JUMIA ORDER,420000,
07/01/2026 14:20,SPORTYBET,180000,
08/01/2026 12:00,Transfer to Adaeze Okafor,95000,
09/01/2026 20:00,SHOPRITE LEKKI,120000,
"""

def next_slide(page):
    page.click('button[aria-label="Next slide"]')
    time.sleep(0.6)  # let the 1.4s exit crossfade settle between taps

with sync_playwright() as p:
    # ---------------- Firefox: layout, parsing, story content ----------------
    browser = p.firefox.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto(BASE, wait_until="networkidle")
    check("landing loads", "MONEYMOVES" in page.content())
    check("privacy line present", "never leaves your phone" in page.content().lower())
    check("sample labelled on landing", "Sample data" in page.content())
    page.screenshot(path=str(SHOTS / "landing-light-390.png"))

    page.click('button[aria-label="Switch to dark mode"]')
    time.sleep(0.3)
    check("theme toggle to dark", page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark")
    check("theme persisted", page.evaluate("localStorage.getItem('moneymoves-theme')") == "dark")
    page.screenshot(path=str(SHOTS / "landing-dark-390.png"))
    page.click('button[aria-label="Switch to light mode"]')

    page.click("text=See a sample story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("sample persona", page.evaluate("window.__mmPersona") == "The Saver",
          page.evaluate("window.__mmPersona || ''"))
    check("sample mood is chill", page.evaluate("window.__mmMood") == "chill")
    check("sample badge on story", "Sample data" in page.content())
    page.screenshot(path=str(SHOTS / "story-cover-light-390.png"))
    for _ in range(5):
        next_slide(page)
    page.wait_for_selector("text=BIGGEST SINGLE SPEND", timeout=8000)
    time.sleep(2)  # let the count-up finish
    check("biggest spend slide shows 142,000", "142,000" in page.inner_text("body"))
    page.screenshot(path=str(SHOTS / "story-biggest-390.png"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)
    check("back on landing", "MONEYMOVES" in page.content())

    # Big spender via paste: different persona AND different mood
    page.click("text=Paste CSV")
    page.fill("textarea", BIG_SPENDER_CSV)
    page.click("text=Parse pasted statement")
    page.wait_for_selector("text=Found 5 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    persona = page.evaluate("window.__mmPersona")
    mood = page.evaluate("window.__mmMood")
    check("big spender persona", persona == "The Big Spender", persona or "")
    check("big spender mood is driving", mood == "driving", mood or "")
    check("moods differ (chill vs driving)", mood != "chill")
    page.screenshot(path=str(SHOTS / "story-bigspender-390.png"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Invalid CSV: friendly manual-map step, no crash
    page.click("text=Paste CSV")
    page.fill("textarea", "hello,world\nfoo,bar\n")
    page.click("text=Parse pasted statement")
    time.sleep(0.5)
    check("invalid file offers column map", "which column is which" in page.content().lower())
    check("no crash after invalid file", "MONEYMOVES" in page.content())

    # Monthly totals fallback
    page.click("text=Monthly totals")
    page.fill("input[placeholder='In'] >> nth=0", "500000")
    page.fill("input[placeholder='Out'] >> nth=0", "300000")
    page.click("text=Build my story from totals")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    next_slide(page)
    time.sleep(1.5)
    check("monthly story plays", "500,000" in page.inner_text("body"))
    page.screenshot(path=str(SHOTS / "story-monthly-390.png"))
    page.click('button[aria-label="Close story"]')

    # Desktop landing shot
    page.set_viewport_size({"width": 1280, "height": 800})
    page.goto(BASE, wait_until="networkidle")
    time.sleep(0.5)
    page.screenshot(path=str(SHOTS / "landing-light-1280.png"), full_page=True)
    browser.close()

    # ---------------- Chromium: audio actually runs ----------------
    browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto(BASE, wait_until="networkidle")
    page.click("text=See a sample story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1.5)
    check("audio context running", page.evaluate("window.__mmEngine.state()") == "running",
          page.evaluate("window.__mmEngine.state()"))
    bars0 = page.evaluate("window.__mmEngine.barsPlayed()")
    time.sleep(4)
    bars1 = page.evaluate("window.__mmEngine.barsPlayed()")
    check("bars scheduling (music playing)", bars1 > bars0, f"{bars0} -> {bars1}")
    check("chill mood playing", page.evaluate("window.__mmEngine.currentMood()") == "chill")
    # mute toggle
    page.click('button[aria-label="Mute soundtrack"]')
    check("mute persists", page.evaluate("localStorage.getItem('moneymoves-muted')") == "1")
    check("engine muted", page.evaluate("window.__mmEngine.isMuted()") is True)
    page.click('button[aria-label="Unmute soundtrack"]')
    check("unmute persists", page.evaluate("localStorage.getItem('moneymoves-muted')") == "0")
    check("audio still running after unmute", page.evaluate("window.__mmEngine.state()") == "running")
    # close story: audio stops
    page.click('button[aria-label="Close story"]')
    time.sleep(0.5)
    check("audio stopped on close", page.evaluate("window.__mmEngine.state()") == "closed")
    # big spender in Chromium: driving mood, faster tempo => bars tick faster
    page.click("text=Paste CSV")
    page.fill("textarea", BIG_SPENDER_CSV)
    page.click("text=Parse pasted statement")
    page.wait_for_selector("text=Found 5 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1.5)
    check("driving mood playing", page.evaluate("window.__mmEngine.currentMood()") == "driving")
    check("driving audio running", page.evaluate("window.__mmEngine.state()") == "running")
    page.click('button[aria-label="Close story"]')
    browser.close()

fails = [r for r in results if not r[1]]
print(f"\n{len(results) - len(fails)}/{len(results)} browser checks passed")
sys.exit(0 if not fails else 1)
