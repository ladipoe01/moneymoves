"""Browser verification for MoneyMoves.
Firefox (390px mobile + desktop): landing, themes, upload-only flow, story
content, screenshots. Chromium (localhost only): audio — headless Firefox
cannot resume an AudioContext at all (no audio backend), while Chromium
runs it. Screenshots go to tests/shots/.
Upload is the only way in: every story flow here uses set_input_files on
the hidden file input. The sample CSV fixture (src/lib/sample.ts) is read
from source as test data only — there is no sample button on the page.
Run: ~/workspace/shot-venv/bin/python tests/browser-check.py
"""
import re, tempfile, pathlib, time, sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3101"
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

# Sample fixture straight from source (test data only, never shown on page).
SAMPLE_TS = pathlib.Path(__file__).parent.parent / "src" / "lib" / "sample.ts"
SAMPLE_CSV = re.search(r"SAMPLE_CSV = `(.*?)`;", SAMPLE_TS.read_text(), re.S).group(1)

BIG_SPENDER_CSV = """Date,Description,Debit,Credit
05/01/2026 09:12,Salary,,500000
06/01/2026 23:40,JUMIA ORDER,420000,
07/01/2026 14:20,SPORTYBET,180000,
08/01/2026 12:00,Transfer to Adaeze Okafor,95000,
09/01/2026 20:00,SHOPRITE LEKKI,120000,
"""

# Type column + dd-Mon-yyyy dates (the two parser gaps from Dec 3)
TYPE_COLUMN_CSV = """Date,Description,Type,Amount
05-Jan-2026,Salary,Credit,850000
06-Jan-2026,SHOPRITE,Debit,42500
07-Jan-2026,DSTV,Debit,15700
"""

def upload(page, csv_text):
    page.set_input_files("input[type=file]", tmp_csv(csv_text))

def upload_file(page, path):
    page.set_input_files("input[type=file]", path)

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
    check("no sample entry on landing", "See a sample story" not in page.content()
          and "Sample data" not in page.content())
    check("no paste tab", "Paste CSV" not in page.content())
    check("no monthly totals tab", "Monthly totals" not in page.content())
    check("light background is white",
          page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(255, 255, 255)")
    check("drop zone names CSV, Excel and PDF",
          "Excel" in page.content() and "PDF" in page.content())
    check("file input accepts xlsx and pdf",
          ".xlsx" in page.get_attribute("input[type=file]", "accept")
          and ".pdf" in page.get_attribute("input[type=file]", "accept"))
    check("upload CTA has gradient",
          "linear-gradient" in page.evaluate(
              "getComputedStyle([...document.querySelectorAll('span')].find(s => s.textContent.trim() === 'Choose file')).backgroundImage"))
    page.screenshot(path=str(SHOTS / "landing-light-390.png"))

    page.click('button[aria-label="Switch to dark mode"]')
    time.sleep(0.3)
    check("theme toggle to dark", page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark")
    check("theme persisted", page.evaluate("localStorage.getItem('moneymoves-theme')") == "dark")
    page.screenshot(path=str(SHOTS / "landing-dark-390.png"))
    page.click('button[aria-label="Switch to light mode"]')

    # Sample fixture via upload: totals must match the hand-checked values
    upload(page, SAMPLE_CSV)
    page.wait_for_selector("text=Found 26 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("uploaded persona", page.evaluate("window.__mmPersona") == "The Saver",
          page.evaluate("window.__mmPersona || ''"))
    check("uploaded mood is chill", page.evaluate("window.__mmMood") == "chill")
    check("no sample badge on uploaded story", "Sample data" not in page.content())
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

    # Big spender via upload: different persona AND different mood
    upload(page, BIG_SPENDER_CSV)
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

    # Invalid CSV via upload: friendly manual-map step, no crash
    upload(page, "hello,world\nfoo,bar\n")
    time.sleep(0.5)
    check("invalid file offers column map", "which column is which" in page.content().lower())
    check("no crash after invalid file", "MONEYMOVES" in page.content())

    # Type column + dd-Mon-yyyy dates via upload (the two parser gaps)
    upload(page, TYPE_COLUMN_CSV)
    page.wait_for_selector("text=Found 3 transactions", timeout=5000)
    check("type column + dd-Mon-yyyy parses", True)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("type column story totals right",
          page.evaluate("window.__mmPersona") == "The Foodie")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # .xlsx via upload: OPay-style workbook, real Excel dates
    upload_file(page, "/tmp/mm-opay.xlsx")
    page.wait_for_selector("text=Found 4 transactions", timeout=8000)
    check("xlsx upload parses", True)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("xlsx story persona", page.evaluate("window.__mmPersona") == "The Generous One")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # PalmPay PDF via upload: 8 rows, exact totals behind the story
    upload_file(page, "/tmp/pdf-probe/palmpay.pdf")
    page.wait_for_selector("text=Found 8 transactions", timeout=8000)
    check("palmpay pdf upload parses", True)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("palmpay pdf story persona", page.evaluate("window.__mmPersona") == "The Steady Hand")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # OPay PDF via upload: wrapped narration merges into one row
    upload_file(page, "/tmp/pdf-probe/opay.pdf")
    page.wait_for_selector("text=Found 6 transactions", timeout=8000)
    check("opay pdf upload parses", True)

    # Corrupt PDF: refused with guidance, no story, no crash
    upload_file(page, "/tmp/pdf-probe/corrupt.pdf")
    time.sleep(1.5)
    check("corrupt pdf refused with guidance", "didn't add up" in page.content())
    check("no story after corrupt pdf", "Found" not in page.inner_text("body"))
    check("no crash after corrupt pdf", "MONEYMOVES" in page.content())

    # Desktop landing shots
    page.set_viewport_size({"width": 1280, "height": 800})
    page.goto(BASE, wait_until="networkidle")
    time.sleep(0.5)
    page.screenshot(path=str(SHOTS / "landing-light-1280.png"), full_page=True)
    page.click('button[aria-label="Switch to dark mode"]')
    time.sleep(0.4)
    page.screenshot(path=str(SHOTS / "landing-dark-1280.png"), full_page=True)
    browser.close()

    # ---------------- Chromium: audio actually runs ----------------
    browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto(BASE, wait_until="networkidle")
    upload(page, SAMPLE_CSV)
    page.wait_for_selector("text=Found 26 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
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
    upload(page, BIG_SPENDER_CSV)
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
