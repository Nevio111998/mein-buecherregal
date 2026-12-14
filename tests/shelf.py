"""Phone shelf regression tests. Run with python tests/shelf.py."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 844}, is_mobile=True,
                            has_touch=True, service_workers="block", reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", route)
    page.set_default_timeout(3500)
    page.goto("http://localhost/")
    books = [dict(BOOK, id=str(i), volume=i+1, title=f"Das Geheimnis der Sterne {i+1}",
                  status="read" if i < 90 else "reading" if i==90 else "unread" if i < 98 else "wishlist")
             for i in range(130)]
    books[0].update(favorite=True, cover="/icon.svg")
    books[1].update(cover="/missing.jpg")
    page.evaluate("""items => {
        localStorage.setItem('my_bookshelf_v1',JSON.stringify(items));
        localStorage.setItem('my_bookshelf_theme_v1','emerald');
    }""", books)
    page.reload()
    page.add_style_tag(content=":root{--safe-top:59px;--safe-bottom:34px}")
    cards = page.locator("#library .cover-mode")
    expect(cards).to_have_count(130)
    expect(page.locator(".plaque-sub")).to_have_text("98 im Regal · 32 Wünsche")
    expect(page.locator("#filter")).to_be_hidden()
    expect(cards.first.locator(".cover img")).to_be_visible()
    expect(cards.nth(1).locator(".cover img")).to_have_count(0)
    expect(cards.nth(1).locator(".binding")).to_be_visible()
    assert cards.first.bounding_box()["y"] == cards.nth(1).bounding_box()["y"]
    assert cards.first.bounding_box()["y"] < 500
    page.tap("#filterToggle")
    page.select_option("#filter","reading")
    expect(cards).to_have_count(1)
    expect(cards.first.locator(".book-state")).to_contain_text("30 %")
    page.tap('[data-view="spines"]')
    expect(page.locator("#library .spine")).to_be_visible()
    page.tap('[data-view="covers"]')
    page.tap("#filterToggle")
    page.fill("#search", "xxxyyy")
    page.tap("#clearSearch")
    expect(cards).to_have_count(130)
    page.tap('[data-go="menu"]')
    page.tap("#appearanceBtn")
    page.tap('[data-density="compact"]')
    page.tap("#appearance .icon-btn")
    assert cards.first.bounding_box()["y"] == cards.nth(2).bounding_box()["y"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    cards.first.tap()
    expect(page.locator("#detailsDialog")).to_be_visible()
    assert not errors, errors
    page.close()
    print(width, "OK")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        for width in (320, 390, 430):
            check(browser, width)
        browser.close()
