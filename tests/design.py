"""Mobile world artwork, persistence and backup round trip."""
import json
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,width):
    page=browser.new_page(viewport={"width":width,"height":780},has_touch=True,
                          is_mobile=True,service_workers="block")
    page.set_default_timeout(4500)
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.route("http*://**/*",route)
    page.goto("http://localhost/")
    restore="""raw=>{const d=normalizeBackupObject(raw);
      return WorldDesign.restore(d,"replace",collectionImportPlan(d,"replace"))}"""
    legacy={"books":[dict(BOOK,id="a",series="Askir")],"seriesMeta":{"askir":{"manualTotal":5}}}
    assert page.evaluate(restore,legacy)
    def enter():
        page.add_style_tag(content=":root{--safe-top:47px;--safe-bottom:34px}")
        page.tap('[data-go="worldsBtn"]')
        page.tap('[data-key="askir"]')
    enter()
    fixture=page.screenshot()
    page.tap('[data-action="design"]')
    for slot,css in (("background","bg"),("crest","crest")):
        page.set_input_files(f'input[data-slot="{slot}"]',dict(name="test.png",mimeType="image/png",buffer=fixture))
        expect(page.locator("#realmPreview .realm-"+css)).to_be_visible()
    for field,value in dict(zoom="145",x="20",light="65",main="#293123",accent="#cccc33",motto="Licht & Schatten").items():
        page.locator(f'[data-field="{field}"]').fill(value)
    assert page.evaluate("realmEditor.scrollWidth<=realmEditor.clientWidth")
    page.tap("#realmSave")
    expect(page.locator("#worldPage .realm-bg")).to_be_visible()
    page.reload()
    enter()
    expect(page.locator("#worldPage .realm-crest")).to_be_visible()
    expect(page.locator("#worldPage .realm-motto")).to_have_text("Licht & Schatten")
    assert page.locator("#worldPage .realm-bg").evaluate("el=>el.style.transform")=="scale(1.45)"
    with page.expect_download() as info:
        page.evaluate("exportJsonBackup()")
    backup=json.loads(info.value.path().read_text())
    assert backup["schemaVersion"]==11 and len(backup["worldImages"])==2
    assert backup["seriesMeta"]["askir"]["manualTotal"]==5
    for action in ("Cancel","Save"):
        page.tap('[data-action="design"]')
        page.tap("#realmReset")
        page.tap("#realm"+action)
        expect(page.locator("#worldPage .realm-bg")).to_have_count(int(action=="Cancel"))
    assert not page.evaluate("WorldDesign.completeBackup()").get("worldImages")
    assert page.evaluate(restore,backup)
    assert page.evaluate(restore,legacy)
    assert page.evaluate("WorldDesign.completeBackup()")["worldImages"]==backup["worldImages"]
    assert not page.evaluate(restore,{**backup,"worldImages":{}})
    assert not errors,errors
    page.close()
    print(width,"OK")


if __name__=="__main__":
    with sync_playwright() as p:
        if os.getenv("WEBKIT_PATH"):
            browser=p.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
        else:
            browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        for width in (320,390):
            check(browser,width)
        browser.close()
