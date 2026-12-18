"""Shelf styles, V20 compatibility, reward gating and backup round trip."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,w,h):
    page=browser.new_page(viewport=dict(width=w,height=h),has_touch=True,is_mobile=w<940,
                          service_workers="block")
    page.set_default_timeout(8500)
    errors=[]
    page.on("pageerror",lambda exc: errors.append(str(exc)))
    page.route("**/*",route)
    page.goto("http://localhost/")
    page.evaluate("""b=>{
      books=Array.from({length:10},(_,i)=>({...b,id:String(i),status:"read",series:i<9?"Askir":"Mistborn"}));
      saveBooks();
      localStorage.setItem(SHELF_DECOR_KEY,JSON.stringify({targets:{"shelf:none:Meine Bücher":{left:"owl",right:""}}}));
    }""",BOOK)
    page.reload()
    page.add_style_tag(content=":root{--safe-top:47px;--safe-bottom:34px}")
    expect(page.locator("#library .decor-type-owl")).to_have_count(1)
    def enter():
        if w<940:
            page.tap('[data-go=menu]')
        page.tap('#decorBtn')
        assert page.evaluate('decorDialog.scrollWidth<=decorDialog.clientWidth && studioScroll.clientHeight>44')
    enter()
    page.tap('[data-item=fort]')
    expect(page.locator('#decorStatus')).to_contain_text("10 / 100")
    expect(page.locator('[data-item=owl]')).to_have_attribute("aria-pressed","true")
    page.tap('#decorCancel')
    page.evaluate('groupBy.value="series";render()')
    enter()
    page.select_option('#decorTargetSelect','shelf:series:Askir')
    for selector in ['#studioStyles [data-finish=tide]','[data-item=wolf]','[data-side=right]','[data-item=shards]','#studioSave']:
        page.tap(selector)
    expect(page.locator("#decorStatus")).to_contain_text("Gespeichert")
    page.tap("#decorClose")
    shelf=page.locator("#library .shelf[data-finish=tide]")
    expect(shelf).to_have_count(1)
    expect(shelf.locator(".decor-type-wolf")).to_have_count(1)
    expect(shelf.locator(".decor-type-shards")).to_have_count(1)
    backup=page.evaluate("WorldDesign.completeBackup()")
    page.reload()
    page.evaluate('groupBy.value="series";render()')
    expect(shelf).to_have_count(1)
    enter()
    page.tap('#decorClearBtn')
    page.tap('#decorCancel')
    expect(shelf).to_have_count(1)
    enter()
    page.tap('#decorClearBtn')
    page.tap('#studioSave')
    page.tap('#decorClose')
    expect(shelf).to_have_count(0)
    assert page.evaluate("""raw=>{const d=normalizeBackupObject(raw);
      return WorldDesign.restore(d,"replace",collectionImportPlan(d,"replace"))}""",backup)
    assert page.evaluate("shelfDecorSnapshotV151()")==backup["settings"]["shelfDecor"]
    assert not errors,errors
    page.close()
    print(w,"OK")


if __name__=="__main__":
    with sync_playwright() as p:
        if os.getenv("WEBKIT_PATH"):
            browser=p.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
        else:
            browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        for w,h in ((390,844),(320,568),(844,390),(1200,900)):
            check(browser,w,h)
        browser.close()
