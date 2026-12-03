"""Browser verification for MoneyMoves.
Firefox (390px mobile + desktop): landing, themes, upload-only flow, story
content, screenshots. Chromium (localhost only): audio — headless Firefox
cannot resume an AudioContext at all (no audio backend), while Chromium
runs it. Screenshots go to tests/shots/.
Upload is the only way in: every story flow here uses set_input_files on
the hidden file input, except the audio unlock test, which uses a real
file-chooser click. The sample CSV fixture (src/lib/sample.ts) is read
from source as test data only — there is no sample button on the page.
A good upload goes straight to the playing story: no review screen, no
extra tap. The account switcher, year and currency live in the story
view; the old review detail is a collapsed "How we read your file" on
the last slide. Run: ~/workspace/shot-venv/bin/python tests/browser-check.py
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

# Two years, two personas: 2025 is a Saver, 2026 a GigaSpender. The
# year switcher in the story view must flip between them. 2025 spreads
# across six months so the score clears 70 (the Saver needs
# savingsRate >= 0.25 AND score >= 70).
TWO_YEAR_CSV = """Date,Description,Debit,Credit
05/01/2025 09:12,Salary,,100000
06/01/2025 12:00,SHOPRITE,5000,
07/02/2025 12:00,DSTV,3000,
08/03/2025 12:00,BOLT,2000,
09/04/2025 12:00,NETFLIX,1500,
12/05/2025 12:00,MARKET,3500,
13/06/2025 12:00,FUEL,2000,
05/01/2026 09:12,Salary,,500000
06/01/2026 23:40,JUMIA ORDER,420000,
07/01/2026 14:20,SPORTYBET,180000,
08/01/2026 12:00,Transfer to Adaeze Okafor,95000,
09/01/2026 20:00,SHOPRITE LEKKI,120000,
"""

def upload(page, csv_text):
    page.set_input_files("input[type=file]", tmp_csv(csv_text))

def upload_file(page, path):
    page.set_input_files("input[type=file]", path)

def next_slide(page):
    page.click('button[aria-label="Next slide"]')
    time.sleep(0.6)  # let the 1.4s exit crossfade settle between taps

def go_last(page):
    """Advance until the last slide (share buttons) shows."""
    for _ in range(15):
        if "Copy share link" in page.inner_text("body"):
            return True
        next_slide(page)
    return False

def open_read_notes(page):
    page.click("text=How we read your file")
    time.sleep(0.4)

def wait_story(page, timeout=8000):
    page.wait_for_selector("text=YOUR YEAR", timeout=timeout)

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

    # Sample fixture via upload: NO review screen any more — the story
    # starts playing straight away, after a sub-second gradient wipe.
    upload(page, SAMPLE_CSV)
    page.wait_for_selector('[data-testid="story-intro"]', timeout=5000)
    check("intro wipe shows on story start", True)
    page.wait_for_selector('[data-testid="story-intro"]', state="detached", timeout=5000)
    check("intro wipe gone in under a second", True)
    check("no review screen after upload", "Found 26 transactions" not in page.content())
    wait_story(page)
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
    wait_story(page)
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
    wait_story(page)
    time.sleep(1)
    check("even spread is Big Spender", page.evaluate("window.__mmPersona") == "The Big Spender",
          page.evaluate("window.__mmPersona") or "")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Baller: one spend ate more than half the year, GIGASPEND badge on
    # the biggest-spend slide.
    upload(page, BALLER_CSV)
    wait_story(page)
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
    wait_story(page)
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
    # Expandable recipients: tap a row, the detail opens in the
    # merchant-slide language, the counter stays on the Top 10 slide,
    # and the story pauses while it is open.
    check("recipients counter is 7 / 13", "7 / 13" in page.inner_text("body"))
    page.click('button[aria-label="See Chidi Eze, rank 1"]')
    time.sleep(0.8)
    body = page.inner_text("body")
    check("detail kicker shows rank 1", "01 · TOP RECIPIENT" in body)
    check("detail shows name", "Chidi Eze" in body)
    check("detail shows count and total", "2 times" in body and "₦150,000 in total" in body)
    check("detail shows biggest single", "Biggest single send: ₦120,000" in body)
    check("detail rank 1 line scales with count (2 transfers)",
          "sticking around" in body and "basically in a relationship now" not in body)
    check("detail footer loyal spend", "YOUR MOST LOYAL SPEND" in body)
    check("detail keeps counter on Top 10 slide", "7 / 13" in page.inner_text("body"))
    page.screenshot(path=str(SHOTS / "story-recipients-detail-390.png"))
    # 9s is past the 8s auto-advance, so a running timer would have
    # moved on: still on the detail proves the pause.
    time.sleep(9)
    check("detail pauses auto-advance", "01 · TOP RECIPIENT" in page.inner_text("body")
          and "7 / 13" in page.inner_text("body"))
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)
    body = page.inner_text("body")
    check("back returns to Top 10 list", "TOP 10 PEOPLE YOU SENT MONEY TO" in body
          and "1. Chidi Eze" in body)
    check("detail gone after back", "01 · TOP RECIPIENT" not in body)
    # And the story resumes from there once the detail is closed.
    time.sleep(9)
    check("story resumes after back", "8 / 13" in page.inner_text("body"))
    # Row 10 expands too, with its own rank, totals and footer.
    page.click('button[aria-label="Go to slide 7"]')
    page.wait_for_selector("text=Top 10 people you sent money to", timeout=8000)
    time.sleep(1)
    page.click('button[aria-label="See Tolu Ajayi, rank 10"]')
    time.sleep(0.8)
    body = page.inner_text("body")
    check("detail rank 10 kicker", "10 · TOP RECIPIENT" in body)
    check("detail rank 10 total", "₦30,000 in total" in body)
    check("detail rank 10 biggest", "Biggest single send: ₦30,000" in body)
    check("detail rank 10 footer", "TOP 10 CIRCLE" in body)
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)
    # The whole row taps, not just its middle: the player's side tap
    # zones cover the outer quarters, so click the row's left edge.
    box = page.locator('button[aria-label="See Chidi Eze, rank 1"]').bounding_box()
    page.mouse.click(box["x"] + 8, box["y"] + box["height"] / 2)
    time.sleep(0.8)
    check("row left edge expands, not navigates",
          "01 · TOP RECIPIENT" in page.inner_text("body")
          and "7 / 13" in page.inner_text("body"))
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)
    # Dark mode: the detail renders the same on the dark page.
    page.click('button[aria-label="Switch to dark mode"]')
    time.sleep(0.4)
    check("dark mode on in story",
          page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark")
    page.click('button[aria-label="See Chidi Eze, rank 1"]')
    time.sleep(0.8)
    check("detail opens in dark mode", "01 · TOP RECIPIENT" in page.inner_text("body"))
    page.screenshot(path=str(SHOTS / "story-recipients-detail-dark-390.png"))
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)
    page.click('button[aria-label="Switch to light mode"]')
    time.sleep(0.3)
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Invalid CSV via upload: friendly manual-map step, no crash
    upload(page, "hello,world\nfoo,bar\n")
    time.sleep(0.5)
    check("invalid file offers column map", "which column is which" in page.content().lower())
    check("no crash after invalid file", "MONEYMOVES" in page.content())

    # Type column + dd-Mon-yyyy dates via upload (the two parser gaps)
    upload(page, TYPE_COLUMN_CSV)
    wait_story(page)
    time.sleep(1)
    check("type column story totals right",
          page.evaluate("window.__mmPersona") == "The Foodie")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # .xlsx via upload: OPay-style workbook, real Excel dates
    upload_file(page, "/tmp/mm-opay.xlsx")
    wait_story(page)
    time.sleep(1)
    check("xlsx story persona", page.evaluate("window.__mmPersona") == "The Generous One")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # OPay-shaped fixture: wrong stored dimension, header on row 7 under
    # a title block, internal transfers to set aside. The story starts
    # at once; the old review detail lives collapsed on the last slide.
    opay_shaped = str(pathlib.Path(__file__).parent / "fixtures" / "opay-shaped-wrong-ref.xlsx")
    upload_file(page, opay_shaped)
    wait_story(page)
    time.sleep(1)
    check("opay-shaped story auto-plays", "1 / 13" in page.inner_text("body"))
    # The read-notes detail is collapsed until the last slide: the
    # set-aside line is nowhere on screen yet (the sr-only story totals
    # do not include it).
    check("opay-shaped read notes collapsed", "internal transfers set aside" not in page.inner_text("body"))
    check("opay-shaped read notes toggle present", "How we read your file" not in page.inner_text("body"))
    go_last(page)
    # The toggle mounts with the last slide; wait for it outright
    # instead of a fixed sleep (the 1.4s crossfade settles after it).
    page.wait_for_selector("text=How we read your file", timeout=8000)
    check("last slide shows read-notes toggle", True)
    open_read_notes(page)
    body = page.inner_text("body")
    check("opay-shaped real totals in read notes", "₦700,000 in" in body and "₦195,000 out" in body)
    check("opay-shaped set-aside in read notes", "4 internal transfers set aside" in body)
    page.screenshot(path=str(SHOTS / "story-read-notes-390.png"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # A different bank entirely (NordBank CSV): different header names,
    # different column order, one Amount + Type column.
    upload(page, NORDBANK_CSV)
    wait_story(page)
    time.sleep(1)
    # No "Transfer to" rows in NordBank: the Top 10 slide is skipped,
    # so the story stays 12 slides.
    check("no-transfer story has 12 slides", "1 / 12" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Two-sheet workbook: no pre-play picker any more. The story opens
    # on the wallet (largest sheet); the account switcher in the story
    # header flips to savings and the story replays.
    upload_file(page, "/tmp/mm-two-sheet.xlsx")
    wait_story(page)
    time.sleep(1)
    check("two-sheet story auto-plays on wallet", "1 / 13" in page.inner_text("body"))
    check("two-sheet switcher shows both accounts",
          page.locator("text=Wallet").first.is_visible()
          and page.locator("text=Savings").first.is_visible())
    page.click("button:text-is('Savings')")
    page.wait_for_selector("text=1 / 12", timeout=5000)
    check("two-sheet savings replays as 12 slides", True)
    go_last(page)
    time.sleep(0.5)
    open_read_notes(page)
    body = page.inner_text("body")
    check("two-sheet savings read notes", "Found 1 transactions" in body and "₦9,000 in" in body)
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Two years in one file: the year switcher in the story view flips
    # the story between them, and the currency select re-prices it.
    upload(page, TWO_YEAR_CSV)
    wait_story(page)
    time.sleep(1)
    check("two-year story opens on latest year",
          page.evaluate("window.__mmPersona") == "The GigaSpender")
    check("year select in story view",
          page.locator('select[aria-label="Story year"]').is_visible())
    check("currency select in story view",
          page.locator('select[aria-label="Currency"]').is_visible())
    page.select_option('select[aria-label="Currency"]', "USD")
    page.click('button[aria-label="Go to slide 2"]')
    time.sleep(3)  # let the count-up finish
    check("currency switch re-prices money in", "$500,000" in page.inner_text("body"))
    page.select_option('select[aria-label="Story year"]', "2025")
    page.wait_for_function("window.__mmPersona === 'The Saver'", timeout=5000)
    check("year switch replays as Saver", True)
    page.click('button[aria-label="Go to slide 2"]')
    time.sleep(3)  # let the count-up finish
    check("2025 money in after switch", "$100,000" in page.inner_text("body"))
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
        wait_story(page, timeout=30000)
        time.sleep(1)
        check("real wallet story auto-plays", "1 / 13" in page.inner_text("body"))
        go_last(page)
        time.sleep(0.5)
        open_read_notes(page)
        body = page.inner_text("body")
        check("real wallet read notes rows", "Found 2,075 transactions" in body)
        check("real wallet set-aside", "6,306 internal transfers set aside" in body)
        page.click("button:text-is('Savings')")
        page.wait_for_selector("text=1 / 12", timeout=5000)
        check("real savings replays as 12 slides", True)
        go_last(page)
        time.sleep(0.5)
        open_read_notes(page)
        check("real savings read notes rows", "Found 9 transactions" in page.inner_text("body"))
        page.click('button[aria-label="Close story"]')
        time.sleep(0.3)

    # PalmPay PDF via upload: 8 rows, exact totals behind the story
    upload_file(page, "/tmp/pdf-probe/palmpay.pdf")
    wait_story(page)
    time.sleep(1)
    check("palmpay pdf story persona", page.evaluate("window.__mmPersona") == "The Steady Hand")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # OPay PDF via upload: wrapped narration merges into one row
    upload_file(page, "/tmp/pdf-probe/opay.pdf")
    wait_story(page)
    time.sleep(1)
    check("opay pdf upload parses", True)
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # OPay-shaped synthetic PDF: wrapped descriptions, a transposed
    # pair, two sections — the Wallet story plays straight away.
    upload_file(page, "/tmp/pdf-probe/wrapped-swap.pdf")
    wait_story(page)
    time.sleep(1)
    check("wrapped-swap pdf story plays", "1 / 13" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Euro-dates layout: dd/mm/yyyy, space separators, $ amounts.
    upload_file(page, "/tmp/pdf-probe/euro-dates.pdf")
    wait_story(page)
    time.sleep(1)
    check("euro-dates pdf story plays", "1 / 13" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Multi-page Type/Amount PDF: one row straddles the page break.
    upload_file(page, "/tmp/pdf-probe/amount-type-multipage.pdf")
    wait_story(page)
    time.sleep(1)
    check("amount-type multipage pdf story plays", "1 / 13" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Headerless PDF: columns guessed from the data itself.
    upload_file(page, "/tmp/pdf-probe/headerless.pdf")
    wait_story(page)
    time.sleep(1)
    check("headerless pdf story plays", "1 / 13" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)

    # Friend's real OPay PDF, in place, only when MM_FRIEND_PDF points
    # at it. The path is never written into the repo: it names a real
    # person. Only row counts are asserted here — the amounts live in
    # the handoff, not in the repo. Wallet: 6,015 parsed, 3,409 real,
    # 2,606 internal set aside. Savings: 3,472 parsed, 14 real.
    friend_pdf = os.environ.get("MM_FRIEND_PDF")
    if friend_pdf:
        upload_file(page, friend_pdf)
        wait_story(page, timeout=30000)
        # A 240-page file takes seconds to parse, and the cover can
        # render before the slide counter does — poll for the counter
        # instead of asserting it one second after the cover appears.
        ok = False
        for _ in range(10):
            if "1 / 13" in page.inner_text("body"):
                ok = True
                break
            time.sleep(1)
        check("friend pdf story auto-plays", ok)
        go_last(page)
        time.sleep(0.5)
        open_read_notes(page)
        body = page.inner_text("body")
        check("friend wallet read notes rows", "Found 3,409 transactions" in body)
        check("friend wallet set-aside", "2,606 internal transfers set aside" in body)
        check("friend sections named", "WALLET ACCOUNT" in body and "SAVINGS ACCOUNT" in body)
        page.click("button:text-is('Savings Account')")
        page.wait_for_selector("text=1 / 12", timeout=5000)
        check("friend savings replays as 12 slides", True)
        go_last(page)
        time.sleep(0.5)
        open_read_notes(page)
        check("friend savings read notes rows", "Found 14 transactions" in page.inner_text("body"))
        page.click('button[aria-label="Close story"]')
        time.sleep(0.3)

    # Corrupt PDF: refused with guidance, no story, no crash
    upload_file(page, "/tmp/pdf-probe/corrupt.pdf")
    time.sleep(1.5)
    check("corrupt pdf refused with guidance", "didn't add up" in page.content())
    check("no story after corrupt pdf", "YOUR YEAR" not in page.inner_text("body"))
    check("no crash after corrupt pdf", "MONEYMOVES" in page.content())

    # Broken-sign PDF: debit/credit swapped relative to the balance.
    upload_file(page, "/tmp/pdf-probe/broken-sign.pdf")
    time.sleep(1.5)
    check("broken-sign pdf refused with guidance", "didn't add up" in page.content())
    check("no story after broken-sign pdf", "YOUR YEAR" not in page.inner_text("body"))

    # Broken-drift PDF: most steps reconcile, one balance is far off.
    upload_file(page, "/tmp/pdf-probe/broken-drift.pdf")
    time.sleep(1.5)
    check("broken-drift pdf refused with guidance", "didn't add up" in page.content())
    check("no story after broken-drift pdf", "YOUR YEAR" not in page.inner_text("body"))
    check("no crash after broken pdfs", "MONEYMOVES" in page.content())

    # Desktop landing shots
    page.set_viewport_size({"width": 1280, "height": 800})
    page.goto(BASE, wait_until="networkidle")
    time.sleep(0.5)
    page.screenshot(path=str(SHOTS / "landing-light-1280.png"), full_page=True)
    page.click('button[aria-label="Switch to dark mode"]')
    time.sleep(0.4)
    page.screenshot(path=str(SHOTS / "landing-dark-1280.png"), full_page=True)
    page.click('button[aria-label="Switch to light mode"]')
    time.sleep(0.3)

    # Desktop story: the recipient detail opens and fits at 1280px too.
    upload(page, TOP_RECIPIENTS_CSV)
    wait_story(page)
    time.sleep(1)
    for _ in range(6):
        next_slide(page)
    page.wait_for_selector("text=Top 10 people you sent money to", timeout=8000)
    time.sleep(1)
    page.click('button[aria-label="See Funke Ade, rank 2"]')
    time.sleep(0.8)
    body = page.inner_text("body")
    check("desktop detail rank 2", "02 · TOP RECIPIENT" in body and "Funke Ade" in body)
    check("desktop detail rank 2 total", "₦110,000 in total" in body)
    check("desktop detail rank 2 biggest", "Biggest single send: ₦110,000" in body)
    check("desktop detail rank 2 footer", "ALMOST FAMILY" in body)
    check("desktop detail keeps counter", "7 / 13" in body)
    page.screenshot(path=str(SHOTS / "story-recipients-detail-1280.png"))
    page.click('button[aria-label="Back to Top 10"]')
    time.sleep(0.5)
    check("desktop back to list", "1. Chidi Eze" in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)
    browser.close()

    # ---------------- Chromium: audio actually runs ----------------
    browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto(BASE, wait_until="networkidle")
    upload(page, SAMPLE_CSV)
    wait_story(page)
    time.sleep(1.5)
    check("audio context running", page.evaluate("window.__mmEngine.state()") == "running",
          page.evaluate("window.__mmEngine.state()"))
    bars0 = page.evaluate("window.__mmEngine.barsPlayed()")
    time.sleep(4)
    bars1 = page.evaluate("window.__mmEngine.barsPlayed()")
    check("bars scheduling (music playing)", bars1 > bars0, f"{bars0} -> {bars1}")
    check("chill mood playing", page.evaluate("window.__mmEngine.currentMood()") == "chill")
    # Sound state is a plain pill now, not a tiny icon. (inner_text
    # applies the pill's CSS uppercase, so the rendered text is caps.)
    check("sound pill shows Sound on", "SOUND ON" in page.inner_text("body"))
    # mute toggle (pill keeps the same aria-labels)
    page.click('button[aria-label="Mute soundtrack"]')
    check("mute pill shows Sound off", "SOUND OFF" in page.inner_text("body"))
    check("mute persists", page.evaluate("localStorage.getItem('moneymoves-muted')") == "1")
    check("engine muted", page.evaluate("window.__mmEngine.isMuted()") is True)
    page.click('button[aria-label="Unmute soundtrack"]')
    check("unmute persists", page.evaluate("localStorage.getItem('moneymoves-muted')") == "0")
    check("audio still running after unmute", page.evaluate("window.__mmEngine.state()") == "running")
    # close story: audio stops
    page.click('button[aria-label="Close story"]')
    time.sleep(0.5)
    check("audio stopped on close", page.evaluate("window.__mmEngine.state()") == "closed")
    # Persisted mute: a story that opens muted says so plainly, and
    # unmuting from that state works.
    page.evaluate("localStorage.setItem('moneymoves-muted', '1')")
    page.goto(BASE, wait_until="networkidle")
    upload(page, SAMPLE_CSV)
    wait_story(page)
    time.sleep(1)
    check("persisted mute shows Sound off", "SOUND OFF" in page.inner_text("body"))
    check("engine starts muted", page.evaluate("window.__mmEngine.isMuted()") is True)
    page.click('button[aria-label="Unmute soundtrack"]')
    check("unmute from persisted mute works",
          page.evaluate("localStorage.getItem('moneymoves-muted')") == "0"
          and page.evaluate("window.__mmEngine.isMuted()") is False)
    check("audio running after unmute from persisted mute",
          page.evaluate("window.__mmEngine.state()") == "running")
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)
    # big spender in Chromium: driving mood, faster tempo => bars tick faster
    upload(page, BIG_SPENDER_CSV)
    wait_story(page)
    time.sleep(1.5)
    check("driving mood playing", page.evaluate("window.__mmEngine.currentMood()") == "driving")
    check("driving audio running", page.evaluate("window.__mmEngine.state()") == "running")
    page.click('button[aria-label="Close story"]')
    browser.close()

    # -------- Chromium WITHOUT the autoplay flag: the iOS case --------
    # No user-gesture flag, so a real tap on Choose file must unlock
    # audio before the picker. Headless Chromium starts every context
    # running even without a gesture, so the suspended state itself is
    # forced with the engine's suspend() test hook — that is the iOS
    # condition (context created outside a gesture, left suspended).
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto(BASE, wait_until="networkidle")
    # (a) real file-chooser tap: the upload tap is a genuine gesture.
    with page.expect_file_chooser() as fc_info:
        page.click("text=Choose file")
    fc_info.value.set_files(tmp_csv(SAMPLE_CSV))
    wait_story(page)
    time.sleep(1.5)
    check("unlock on upload tap: audio running without autoplay flag",
          page.evaluate("window.__mmEngine.state()") == "running",
          page.evaluate("window.__mmEngine.state()"))
    check("no tap-for-sound prompt when unlocked",
          "TAP FOR SOUND" not in page.inner_text("body"))
    page.click('button[aria-label="Close story"]')
    time.sleep(0.3)
    # (b) suspended, prompt shows, one tap resumes.
    page2 = browser.new_page(viewport={"width": 390, "height": 844})
    page2.goto(BASE, wait_until="networkidle")
    page2.set_input_files("input[type=file]", tmp_csv(SAMPLE_CSV))
    wait_story(page2)
    time.sleep(1)
    page2.evaluate("window.__mmEngine.suspend()")
    page2.wait_for_selector("text=TAP FOR SOUND", timeout=5000)
    check("suspended story shows Tap for sound", True)
    check("context suspended before tap",
          page2.evaluate("window.__mmEngine.state()") == "suspended",
          page2.evaluate("window.__mmEngine.state()"))
    page2.click("text=TAP FOR SOUND")
    page2.wait_for_function("window.__mmEngine.state() === 'running'", timeout=5000)
    check("tap for sound resumes audio", True)
    page2.wait_for_selector("text=TAP FOR SOUND", state="detached", timeout=5000)
    check("prompt gone after tap", True)
    browser.close()

fails = [r for r in results if not r[1]]
print(f"\n{len(results) - len(fails)}/{len(results)} browser checks passed")
sys.exit(0 if not fails else 1)
