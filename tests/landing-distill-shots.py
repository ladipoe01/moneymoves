"""Landing distill shots: 390px + 1280px, light + dark. Writes to tests/shots/."""
import time, pathlib
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3101"
SHOTS = pathlib.Path("tests/shots")
SHOTS.mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.firefox.launch()
    for width, height, tag in [(390, 844, "390"), (1280, 900, "1280")]:
        page = browser.new_page(viewport={"width": width, "height": height})
        page.goto(BASE, wait_until="networkidle")
        assert "MONEYMOVES" in page.content(), "landing did not load"
        page.screenshot(path=str(SHOTS / f"landing-distill-light-{tag}.png"))
        page.click('button[aria-label="Switch to dark mode"]')
        time.sleep(0.4)
        assert page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark"
        page.screenshot(path=str(SHOTS / f"landing-distill-dark-{tag}.png"))
        page.close()
        print(f"done {tag} light+dark")
    browser.close()
print("all four landing shots saved")
