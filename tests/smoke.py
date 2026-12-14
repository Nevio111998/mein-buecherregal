"""Run with Python Playwright and Chromium: python tests/smoke.py"""
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BOOK = dict(id="b1", title="Sterne", series="Himmel", volume=1,
            status="reading", pages=400, currentPage=120, author="Test")
EVENT = dict(id="e1", title="Reise", series="Himmel", sourceBookId="b1", spoiler=True)


def route(request):
    url = urlsplit(request.request.url)
    path = ROOT / (url.path.split("/")[-1] or "index.html")
    if url.hostname == "localhost" and path.is_file():
        request.fulfill(path=path)
    else:
        request.abort()


def check(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 844}, service_workers="block")
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("dialog", lambda dialog: dialog.dismiss())
    page.route("**/*", route)
    page.goto("http://localhost/")
    page.set_default_timeout(3000)
    expect(page.locator("#readingNow")).to_be_hidden()
    restore = """([raw, mode]) => {
      const data = normalizeBackupObject(raw);
      return commitImportV13(data,mode,collectionImportPlan(data,mode));
    }"""
    assert page.evaluate(restore, [{"books":[BOOK],"worldTimeline":{"entries":[EVENT]}}, "replace"])
    page.reload()
    expect(page.locator("#readingNow h2")).to_have_text("Sterne")
    assert page.locator("#library .shelf").first.bounding_box()["y"] < 844
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("#continueBook")
    expect(page.locator("#rsBook")).to_have_value("b1")
    page.keyboard.press("Escape")
    if width <= 940:
        page.click('[data-go="menu"]')
    else:
        page.click("#toggleRail")
        expect(page.locator("#rail")).to_be_hidden()
        page.click("#toggleRail")
    page.click("#appearanceBtn")
    expect(page.locator("#appearance")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#drawer")).to_be_hidden()
    page.click("#overviewToggleBtn")
    expect(page.locator("#overviewToggleBtn")).to_have_attribute("aria-expanded", "true")
    page.click("#overviewToggleBtn")
    page.click("#libraryModeBtn")
    expect(page.locator("#libraryModeStage")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#libraryModeStage")).to_be_hidden()
    backup = page.evaluate("currentBackupObject()")
    assert backup["worldTimeline"]["entries"][0]["sourceBookId"] == "b1"
    assert page.evaluate(restore, [backup, "replace"])
    assert page.evaluate(restore, [backup, "merge"])
    assert page.evaluate(restore, [[BOOK], "replace"])
    page.reload()
    saved = page.evaluate("currentBackupObject()")
    assert saved["books"] == [BOOK]
    assert saved["worldTimeline"] == backup["worldTimeline"]
    for invalid in [{"books":[BOOK, BOOK]}, {"books":[],"schemaVersion":999}]:
        assert page.evaluate("""raw => {
          try { normalizeBackupObject(raw); return false } catch { return true }
        }""", invalid)
    assert not errors, errors
    page.close()
    print(width, "OK")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        for size in (1440, 1024, 768, 390, 320):
            check(browser, size)
        browser.close()
