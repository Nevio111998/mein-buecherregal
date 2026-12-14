"""Exercise navigation, spoiler boundaries and persistence in a test library."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser, width):
    page=browser.new_page(viewport={"width":width,"height":844}, has_touch=True,
                          is_mobile=width<900, service_workers="block")
    page.set_default_timeout(3500)
    errors=[]
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*",route)
    page.goto("http://localhost/")
    page.add_style_tag(content=":root{--safe-top:47px;--safe-bottom:34px}")
    def enter():
        page.tap('[data-go="worldsBtn"]' if width<940 else '#worldsBtn')
    enter()
    expect(page.locator("#worldCards")).to_contain_text("erste Welt")
    page.tap("#worldClose")
    data=dict(books=[
        dict(BOOK,id="wish",series="Askir",status="wishlist"),
        dict(BOOK,id="b10",title="Finale",volume=10,series="Red Rising",status="wishlist"),
        dict(BOOK,id="b2",title="Zweiter Band",volume=2,series="Red Rising"),
        dict(BOOK,id="b1",title="Erster Band",volume=1,series="Red Rising",status="read"),
        dict(BOOK,id="b3",series="Die Nacht & das Meer",status="read"),
        dict(BOOK,id="b4",series="",status="read")],
        seriesMeta={"red rising":{"manualTotal":12}},
        worldbuilding={"entries":[{"id":"l","title":"Geheim","series":"Red Rising","spoiler":True}]},
        worldTimeline={"entries":[{"id":"e","title":"Geheim","series":"Red Rising","spoiler":True}]},
        characterNetwork={"characters":[{"id":"c","name":"Geheim","series":"Red Rising","spoiler":True}]})
    restore="""raw=>{const data=normalizeBackupObject(raw);
      return commitImportV13(data,"replace",collectionImportPlan(data,"replace"))}"""
    assert page.evaluate(restore,data)
    enter()
    cards=page.locator("#worldCards button")
    expect(cards).to_have_count(3)
    expect(cards.first).to_have_attribute("data-key","red rising")
    page.fill("#worldQuery","RISING")
    expect(cards).to_have_count(1)
    cards.first.tap()
    expect(page.locator("#worldPage .atlas-scene")).to_have_attribute("data-theme-id","orbit")
    expect(page.locator(".atlas-book strong")).to_have_text(["Erster Band","Zweiter Band","Finale"])
    expect(page.locator(".atlas-portals strong")).to_have_text(["1","1","1"])
    expect(page.locator("#worldPage")).not_to_contain_text("Geheim")
    expect(page.locator("#worldPage .atlas-summary")).to_contain_text("1 von 2")
    assert page.evaluate("worldScroll.scrollWidth<=worldScroll.clientWidth")
    page.select_option("#worldTheme","sea")
    expect(page.locator("#worldPage .atlas-scene")).to_have_attribute("data-theme-id","sea")
    for action,selector,value,close in [
        ("resume","#rsBook","b2","#rsClose"),
        ("lore","#wbSeriesFilter","red rising","#wbClose"),
        ("network","#cnSeriesSelect","Red Rising","#cnClose"),
        ("timeline","#wtSeries","Red Rising","#wtClose")]:
        page.tap(f'#worldPage [data-action="{action}"]')
        expect(page.locator(selector)).to_have_value(value)
        page.tap(close)
        expect(page.locator("#worldTheme")).to_have_value("sea")
    page.tap('[data-action="manage"]')
    page.tap('#seriesDialog [data-world]')
    expect(page.locator("#seriesDialog")).to_be_hidden()
    expect(page.locator("#worldTheme")).to_have_value("sea")
    page.tap('.atlas-book[data-id="b2"]')
    expect(page.locator("#detailsDialog")).to_have_attribute("data-phase","open")
    expect(page.locator(".folio-right-title")).to_have_text("Zweiter Band")
    page.tap("#detailsCloseBtn")
    expect(page.locator("#detailsDialog")).to_be_hidden()
    page.tap("#worldBack")
    expect(cards).to_have_count(1)
    page.tap("#worldClose")
    saved=page.evaluate("currentBackupObject()")
    assert saved["seriesMeta"]["red rising"]==dict(manualTotal=12,landscape="sea")
    assert page.evaluate(restore,saved)
    page.reload()
    page.tap('#library [data-book-id="b2"]')
    expect(page.locator("#detailsDialog")).to_have_attribute("data-phase","open")
    page.tap('[data-folio-action="world"]')
    expect(page.locator("#worldTheme")).to_have_value("sea")
    assert not errors,errors
    page.close()
    print(width,"OK",flush=True)


if __name__=="__main__":
    with sync_playwright() as p:
        if os.getenv("WEBKIT_PATH"):
            browser=p.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
            check(browser,390)
        else:
            browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
            for width in (320,390,1440):
                check(browser,width)
        browser.close()
