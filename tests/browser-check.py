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
import re, tempfile, pathlib, time, sys, os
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

# Even spread, moderate negative: still The Big Spender (no single spend
# dominates, savings rate -0.2, above the GigaSpender line).
BIG_SPENDER_EVEN_CSV = """Date,Description,Debit,Credit
05/01/2026 09:12,Salary,,500000
06/01/2026 12:00,AMAZON ORDER,150000,
07/01/2026 12:00,AMAZON ORDER,150000,
08/01/2026 12:00,AMAZON ORDER,150000,
09/01/2026 12:00,AMAZON ORDER,150000,
"""

# One spend ate more than half the year: The Baller + GIGASPEND badge.
BALLER_CSV = """Date,Description,Debit,Credit
05/01/2026 09:12,Salary,,1000000
06/01/2026 12:00,AMAZON ORDER,350000,
07/01/2026 12:00,AMAZON ORDER,75000,
08/01/2026 12:00,AMAZON ORDER,75000,
09/01/2026 12:00,AMAZON ORDER,75000,
12/01/2026 12:00,AMAZON ORDER,75000,
"""

# Top 10 recipients: 12 people, one twice, plus airtime and betting
# that must never count as recipients.
TOP_RECIPIENTS_CSV = """Date,Description,Debit,Credit
05/01/2026 09:12,Salary,,2000000
06/01/2026 12:00,Transfer to Chidi Eze | OPay | 9011111111,120000,
07/01/2026 12:00,Transfer to Chidi Eze | OPay | 9011111111,30000,
08/01/2026 12:00,Transfer to Funke Ade,110000,
09/01/2026 12:00,Transfer to Tunde Bakare,100000,
12/01/2026 12:00,Airtime | 9011111111 | MTN,5000,
13/01/2026 12:00,Betting | 9011111111 | SPORTYBET,8000,
14/01/2026 12:00,Transfer to Ngozi Obi,90000,
15/01/2026 12:00,Transfer to Emeka Nwosu,80000,
16/01/2026 12:00,Transfer to Aisha Bello,70000,
19/01/2026 12:00,Transfer to Yusuf Danladi,60000,
20/01/2026 12:00,Transfer to Kemi Alao,50000,
21/01/2026 12:00,Transfer to Ibrahim Musa,40000,
22/01/2026 12:00,Transfer to Tolu Ajayi,30000,
23/01/2026 12:00,Transfer to Sade Ogun,20000,
26/01/2026 12:00,Transfer to Bola Adeyemi,10000,
"""

# A different imaginary bank: different header names, different column
# order, header on row 1, one Amount + Type column.
NORDBANK_CSV = """Posting Date,Details,Amount,Type
05-Jan-2026,Salary — NordCorp,850000,Credit
06-Jan-2026,ICA Supermarket,42500,Debit
07-Jan-2026,Netflix,15700,Debit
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
    # The privacy lecture was cut (Dec 3): the landing is short and gets
    # to the upload. Nothing preachy about the file staying on the phone.
    check("privacy lecture gone", "never leaves your phone" not in page.content().lower()
          and "we are not using your data" not in page.content().lower())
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
    # New slide, right after biggest spend: Top 10 recipients. The
    # sample has two: Adaeze Okafor (125,000 over 2 transfers) and Mama.
    next_slide(page)
    page.wait_for_selector("text=Top 10 people you sent money to", timeout=8000)
    time.sleep(1)
    body = page.inner_text("body")
    check("recipients slide shows Adaeze Okafor", "Adaeze Okafor" in body)
    check("recipients slide shows 125,000", "125,000" in body)
    check("recipients slide shows 2 transfers", "2 transfers" in body)
    check("recipients slide shows Mama", "Mama" in body)
    page.screenshot(path=str(SHOTS / "story-recipients-390.png"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)
    check("back on landing", "MONEYMOVES" in page.content())

    # Big spender via upload: spent 63% more than earned, so the
    # GigaSpender persona strictly replaces Big Spender by threshold.
    # Same driving mood either way.
    upload(page, BIG_SPENDER_CSV)
    page.wait_for_selector("text=Found 5 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    persona = page.evaluate("window.__mmPersona")
    mood = page.evaluate("window.__mmMood")
    check("big spender is now GigaSpender", persona == "The GigaSpender", persona or "")
    check("gigaspend mood is driving", mood == "driving", mood or "")
    check("moods differ (chill vs driving)", mood != "chill")
    page.screenshot(path=str(SHOTS / "story-gigaspend-390.png"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Even spread, moderate negative: The Big Spender still fires.
    upload(page, BIG_SPENDER_EVEN_CSV)
    page.wait_for_selector("text=Found 5 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("even spread is Big Spender", page.evaluate("window.__mmPersona") == "The Big Spender",
          page.evaluate("window.__mmPersona") or "")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Baller: one spend ate more than half the year, GIGASPEND badge on
    # the biggest-spend slide.
    upload(page, BALLER_CSV)
    page.wait_for_selector("text=Found 6 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("baller persona", page.evaluate("window.__mmPersona") == "The Baller",
          page.evaluate("window.__mmPersona") or "")
    for _ in range(5):
        next_slide(page)
    page.wait_for_selector("text=BIGGEST SINGLE SPEND", timeout=8000)
    time.sleep(2)
    check("biggest spend slide shows 350,000", "350,000" in page.inner_text("body"))
    check("gigaspend badge shows", "GIGASPEND" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Top 10 recipients: 12 people, one twice, airtime and betting that
    # must never count. Story is 13 slides with transfers; the slide
    # sits right after biggest spend.
    upload(page, TOP_RECIPIENTS_CSV)
    page.wait_for_selector("text=Found 16 transactions", timeout=5000)
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    check("recipients story has 13 slides", "1 / 13" in page.inner_text("body"))
    for _ in range(6):
        next_slide(page)
    page.wait_for_selector("text=Top 10 people you sent money to", timeout=8000)
    time.sleep(1)
    body = page.inner_text("body")
    check("recipients rank 1 is Chidi Eze", "1. Chidi Eze" in body)
    check("recipients rank 1 total 150,000", "150,000" in body)
    check("recipients rank 1 count 2", "2 transfers" in body)
    check("recipients rank 2 is Funke Ade", "2. Funke Ade" in body)
    check("recipients rank 10 is Tolu Ajayi", "10. Tolu Ajayi" in body)
    check("recipients 11th cut (Sade Ogun)", "Sade Ogun" not in body)
    check("recipients 12th cut (Bola Adeyemi)", "Bola Adeyemi" not in body)
    check("recipients exclude airtime and betting",
          "AIRTIME" not in body and "SPORTYBET" not in body)
    check("recipients ranked largest first",
          body.index("Chidi Eze") < body.index("Funke Ade") < body.index("Tolu Ajayi"))
    page.screenshot(path=str(SHOTS / "story-recipients-top10-390.png"))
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

    # OPay-shaped fixture: wrong stored dimension, header on row 7 under
    # a title block, internal transfers to set aside. Review must show
    # the 4 REAL transactions, the real totals and the set-aside line.
    opay_shaped = str(pathlib.Path(__file__).parent / "fixtures" / "opay-shaped-wrong-ref.xlsx")
    upload_file(page, opay_shaped)
    page.wait_for_selector("text=Found 4 transactions", timeout=8000)
    check("opay-shaped review row count", True)
    check("opay-shaped real totals", "₦700,000 in" in page.inner_text("body")
          and "₦195,000 out" in page.inner_text("body"))
    check("opay-shaped set-aside line", "4 internal transfers set aside" in page.inner_text("body"))
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # A different bank entirely (NordBank CSV): different header names,
    # different column order, one Amount + Type column.
    upload(page, NORDBANK_CSV)
    page.wait_for_selector("text=Found 3 transactions", timeout=5000)
    check("nordbank parses", True)
    check("nordbank totals", "₦850,000 in" in page.inner_text("body")
          and "₦58,200 out" in page.inner_text("body"))
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    # No "Transfer to" rows in NordBank: the Top 10 slide is skipped,
    # so the story stays 12 slides.
    check("no-transfer story has 12 slides", "1 / 12" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Two-sheet workbook: the sheet picker shows, wallet preselected,
    # picking savings swaps the review to that sheet's story.
    upload_file(page, "/tmp/mm-two-sheet.xlsx")
    page.wait_for_selector("text=Found 4 transactions", timeout=8000)
    check("two-sheet picker shows", "which story is this?" in page.content().lower())
    check("two-sheet wallet preselected", "Wallet Account Transactions" in page.content())
    page.click("text=Savings Account Transactions")
    time.sleep(0.5)
    page.wait_for_selector("text=Found 1 transactions", timeout=5000)
    check("two-sheet savings picked", "₦9,000 in" in page.inner_text("body"))
    check("two-sheet savings set-aside", "2 internal transfers set aside" in page.inner_text("body"))
    page.click("text=Play my 2026 story")
    page.wait_for_selector("text=YOUR YEAR", timeout=5000)
    time.sleep(1)
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Real statement, in place, only when MM_REAL_FILE points at it.
    # The path is never written into the repo: it names a real person.
    # Only row counts are asserted here — the amounts live in the
    # handoff, not in the repo. Raw totals and the savings sheet match
    # the verified ground truth exactly, and so do the wallet real
    # totals under the corrected rule (keywords + party-segment
    # first+last name + reference tail "frm/from {first}"): 8,381
    # wallet rows, 6,306 set aside, 2,075 real; 9 real savings rows.
    real_file = os.environ.get("MM_REAL_FILE")
    if real_file:
        upload_file(page, real_file)
        page.wait_for_selector("text=Found 2,075 transactions", timeout=30000)
        check("real wallet review rows", True)
        check("real wallet set-aside", "6,306 internal transfers set aside" in page.inner_text("body"))
        page.click("text=Savings Account Transactions")
        time.sleep(0.5)
        page.wait_for_selector("text=Found 9 transactions", timeout=5000)
        check("real savings review rows", True)
        page.click("text=Play my 2026 story")
        page.wait_for_selector("text=YOUR YEAR", timeout=5000)
        time.sleep(1)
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
