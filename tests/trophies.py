"""Achievements from existing books, sessions and journal, title backup and rollback."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,width,height):
    page=browser.new_page(viewport=dict(width=width,height=height),has_touch=True,
                          is_mobile=width<940,timezone_id="Europe/Zurich",service_workers="block")
    page.set_default_timeout(9000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.route("**/*",route)
    page.goto("http://localhost/")
    page.add_style_tag(content=":root{--safe-top:47px;--safe-bottom:34px}")
    def enter():
        if width<940:
            page.tap('[data-go="menu"]')
        page.tap("#trophyBtn")
        assert page.evaluate("vault.scrollWidth<=vault.clientWidth")
    enter()
    expect(page.locator("#vaultList button")).to_have_count(27)
    expect(page.locator("#vaultList .won")).to_have_count(0)
    page.tap('[data-award="night-1"]')
    expect(page.locator("#awardName")).to_have_text("Geheimer Erfolg")
    expect(page.locator("#wearTitle")).to_have_count(0)
    page.tap("#awardClose")
    page.tap("#vaultClose")
    data={"books":[dict(BOOK,id=str(i),pages=1100,status="read" if i<9 else "reading") for i in range(10)]
          +[dict(BOOK,id="wish",status="wishlist")],
          "readingJournal":{i:{"finishedAt":"2024-02-29"} for i in ["0","9","wish"]},
          "readingSessions":{"entries":[dict(id=str(i),bookId="0",durationMs=7200000,
              startedAt=f"2024-03-0{i}T20:30Z",endedAt=f"2024-03-0{i}T23:30Z") for i in (1,2,3)]}}
    restore="""raw=>{const d=normalizeBackupObject(raw);
      return WorldDesign.restore(d,"replace",collectionImportPlan(d,"replace"))}"""
    assert page.evaluate(restore,data)
    enter()
    page.tap('[data-state="won"]')
    for key in ("books-10","night-1","giant-3","streak-3","marathon-120"):
        expect(page.locator(f'[data-award="{key}"]')).to_be_visible()
    page.tap('[data-award="giant-3"]')
    page.tap("#wearTitle")
    expect(page.locator("#vaultProfile h3")).to_have_text("Titanenbezwinger")
    page.tap('[data-state="next"]')
    expect(page.locator('[data-award="books-50"]')).to_contain_text("10 / 50")
    page.tap("#vaultClose")
    backup=page.evaluate("WorldDesign.completeBackup()")
    assert backup["settings"]["readerTitle"]=="giant-3"
    page.reload()
    enter()
    expect(page.locator("#vaultProfile h3")).to_have_text("Titanenbezwinger")
    page.tap('[data-award="giant-3"]')
    page.tap("#wearTitle")
    expect(page.locator("#vaultProfile h3")).to_have_text("Leser")
    page.tap("#vaultClose")
    assert page.evaluate(restore,backup)
    enter()
    expect(page.locator("#vaultProfile h3")).to_have_text("Titanenbezwinger")
    assert not errors,errors
    page.close()
    print(width,"OK")


if __name__=="__main__":
    with sync_playwright() as p:
        if os.getenv("WEBKIT_PATH"):
            browser=p.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
        else:
            browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        for w,h in ((390,844),(320,568),(844,390),(1200,900)):
            check(browser,w,h)
        browser.close()
