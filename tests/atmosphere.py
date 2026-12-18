"""Check per-world effects and motion on small screens."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,width,height):
    page=browser.new_page(viewport=dict(width=width,height=height),has_touch=True,
                          is_mobile=True,service_workers="block",reduced_motion="no-preference")
    page.set_default_timeout(8500)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.route("http*://**/*",route)
    page.goto("http://localhost/")
    page.evaluate("b=>{books=[b];saveBooks();render()}",BOOK)
    def enter():
        page.tap('[data-go="worldsBtn"]')
        expect(page.locator("#worldCards .realm-air")).to_have_count(0)
        page.tap('[data-key="himmel"]')
    enter()
    page.tap('[data-action="design"]')
    select=page.locator('[data-field="effect"]')
    slider=page.locator('[data-field="strength"]')
    expect(slider).to_be_disabled()
    for effect in ("fog","snow","leaves","magic","rain","storm","embers"):
        select.select_option(effect)
        mote=page.locator("#realmPreview .moving."+effect+" i").first
        expect(mote).to_have_css("animation-play-state","running")
        assert mote.evaluate("e=>getComputedStyle(e).animationName.startsWith('air-')")
    slider.fill("0")
    expect(mote).to_have_css("animation-play-state","paused")
    slider.fill("85")
    assert page.evaluate("realmEditor.scrollWidth<=realmEditor.clientWidth")
    page.tap("#realmSave")
    scene=page.locator("#worldPage .moving.embers")
    expect(scene).to_have_css("opacity","0.85")
    data=page.evaluate("WorldDesign.completeBackup()")
    assert data["seriesMeta"]["himmel"]["design"]["strength"]==85
    page.reload()
    enter()
    expect(scene).to_be_visible()
    page.tap('[data-action="design"]')
    expect(scene).to_have_count(0)
    page.emulate_media(reduced_motion="reduce")
    expect(mote).to_have_css("animation-name","none")
    select.select_option("none")
    expect(page.locator("#realmPreview .realm-air")).to_have_count(0)
    page.tap("#realmSave")
    expect(page.locator("#worldPage .realm-air")).to_have_count(0)
    assert not errors,errors
    page.close()
    print(width,"OK")


if __name__=="__main__":
    with sync_playwright() as p:
        if os.getenv("WEBKIT_PATH"):
            browser=p.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
        else:
            browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        for width,height in ((320,568),(390,844),(844,390)):
            check(browser,width,height)
        browser.close()
