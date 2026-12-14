"""Touch, motion and focus regression checks for the book dialog."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser, width, height, motion, cover):
    page = browser.new_page(viewport={"width": width, "height": height},
                            is_mobile=True, has_touch=True, service_workers="block",
                            reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("**/*", route)
    page.set_default_timeout(3000)
    page.goto("http://localhost/")
    page.add_style_tag(content=":root{--safe-top:47px;--safe-bottom:34px}" if height > width
                       else ":root{--safe-left:47px;--safe-right:47px;--safe-bottom:21px}")
    book = dict(BOOK, title="A Tale of Blood and Darkness", cover=cover, rating=5,
                description="Ein langer Klappentext. " * 80, notes="Notizen")
    page.evaluate("b => {books=[b];render()}", book)
    card = page.locator("#library .cover-mode")
    dialog = page.locator("#detailsDialog")
    action = lambda key: page.locator(f'[data-folio-action="{key}"]')
    if motion == "no-preference":
        card.tap()
        page.tap("#detailsCloseBtn")
        expect(dialog).to_be_hidden()
        expect(card).to_be_visible()
    card.tap()
    expect(dialog).to_have_attribute("data-phase", "open")
    expect(page.locator(".folio-right-title")).to_have_text(book["title"])
    expect(page.locator(".folio-progress-head")).to_contain_text("30 %")
    assert page.locator("#detailsBody").evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert page.locator("#detailsCloseBtn").bounding_box()["y"] >= (47 if height > width else 0)
    if height > width:
        for key in ("session","edit","favorite","journal"):
            box = action(key).bounding_box()
            assert box["height"] >= 44 and box["y"]+box["height"] <= height-34, box
    page.tap(".phone-excerpt summary")
    action("favorite").tap()
    expect(action("favorite")).to_have_attribute("aria-pressed","true")
    expect(page.locator(".phone-excerpt p")).to_be_visible()
    action("session").tap()
    expect(page.locator("#rsBook")).to_have_value(BOOK["id"])
    page.tap("#rsClose")
    action("journal").tap()
    expect(page.locator("#journalEntryDialog")).to_be_visible()
    page.tap("#journalEntryClose")
    action("edit").tap()
    expect(page.locator("#title")).to_have_value(book["title"])
    page.tap('[data-close="editDialog"].icon-btn')
    expect(dialog).to_be_hidden()
    card.tap()
    expect(dialog).to_have_attribute("data-phase", "open")
    page.tap("#detailsCloseBtn")
    expect(dialog).to_be_hidden()
    expect(card).to_be_visible()
    expect(page.locator("#folioFlightLayer > *")).to_have_count(0)
    assert not errors, errors
    page.close()
    print(width, motion, "OK")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        check(browser, 320, 568, "reduce", "")
        check(browser, 390, 844, "no-preference", "icon.svg")
        check(browser, 844, 390, "no-preference", "missing.jpg")
        browser.close()
