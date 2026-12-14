"""Touch checks with simulated phone safe areas. Run with python tests/mobile.py."""
from smoke import os, sync_playwright, expect, route


def check(browser, width, height, top, bottom, side):
    page = browser.new_page(viewport={"width": width, "height": height},
                            is_mobile=True, has_touch=True, service_workers="block")
    page.route("**/*", route)
    page.goto("http://localhost/")
    page.set_default_timeout(2500)
    page.add_style_tag(content=f":root{{--safe-top:{top}px;--safe-bottom:{bottom}px;"
                               f"--safe-left:{side}px;--safe-right:{side}px}}")

    def safe(selector):
        box = page.locator(selector).bounding_box()
        assert box and box["y"] >= top and box["y"] + box["height"] <= height-bottom, (selector, box)
        assert box["x"] >= side and box["x"] + box["width"] <= width-side, (selector, box)
        return box

    title = safe(".mast h1")
    safe(".mast .release")
    version = "V" + page.evaluate("APP_VERSION")
    expect(page.locator(".mast .release")).to_have_text(version)
    expect(page.locator("#appVersion")).to_have_text(version)
    button = safe("#addBtn")
    assert button["width"] >= 44 and button["height"] >= 44
    assert abs(title["y"] + title["height"]/2 - button["y"] - button["height"]/2) < 2
    page.tap("#addBtn")
    expect(page.locator("#editDialog")).to_be_visible()
    close = '[data-close="editDialog"].icon-btn'
    safe(close)
    page.tap(close)
    safe('[data-go="menu"]')
    page.tap('[data-go="menu"]')
    safe("#closeRail")
    page.tap("#closeRail")
    expect(page.locator("#drawer")).to_be_hidden()
    page.close()
    print(width, height, "OK")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        for dims in [(390,844,47,34,0), (393,852,59,34,0), (375,812,44,34,0),
                     (320,568,20,0,0), (430,932,0,0,0), (844,390,0,21,47)]:
            check(browser, *dims)
        browser.close()
