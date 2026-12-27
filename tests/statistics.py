"""Weighted pace, projection, annual goals and comparison across January."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,w,h):
    page=browser.new_page(viewport=dict(width=w,height=h),is_mobile=w<940,has_touch=True,
                          timezone_id="Europe/Zurich",service_workers="block")
    page.clock.set_fixed_time("2026-12-26T14:00:00Z")
    page.set_default_timeout(8500)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.route("**/*",route)
    page.goto("http://localhost/")
    def enter():
        if w<940:
            page.tap('[data-go="menu"]')
        page.tap("#journalBtn")
        page.tap('[data-panel="yearStats"]')
    enter()
    expect(page.locator("#statSummary")).to_contain_text("–")
    expect(page.locator("#statForecast")).to_be_hidden()
    page.tap("#journalClose")
    sessions=[]
    for i,(date,mins,end) in enumerate([("2025-12-31",15,10),("2026-12-24",30,20),
                                         ("2026-12-26",90,40),("2026-12-25",60,None)]):
        sessions.append(dict(id=str(i),bookId="b1",startedAt=date+"T08:00Z",endedAt=date+"T10:00Z",
                             durationMs=mins*60000,pagesFrom=0,pagesTo=end))
    data=dict(books=[dict(BOOK,pages=200,currentPage=60),dict(BOOK,id="b2"),
                     dict(BOOK,id="b3",author="Pierce Brown",genre="Fantasy",status="read")],
              readingJournal={"b3":{"finishedAt":"2026-01-01"}},readingSessions={"entries":sessions})
    restore="""raw=>{const d=normalizeBackupObject(raw);
      return WorldDesign.restore(d,"replace",collectionImportPlan(d,"replace"))}"""
    assert page.evaluate(restore,data)
    enter()
    expect(page.locator("#statSummary h3")).to_contain_text("30 Seiten")
    expect(page.locator("#statSummary")).to_contain_text("60 Seiten · 3 h Lesezeit")
    expect(page.locator("#statEnd")).to_contain_text("2. Januar 2027")
    page.select_option("#forecastBook","b2")
    expect(page.locator("#statForecast")).to_contain_text("zwei verschiedenen Tagen")
    expect(page.locator("#goalYear")).to_have_value("2027")
    for k,n in [("finished","24"),("pages","6000"),("hours","120")]:
        page.fill(f'#goalForm [name="{k}"]',n)
    page.tap("#goalForm button")
    expect(page.locator("#goalProgress progress")).to_have_count(3)
    page.select_option("#statPeriod","0")
    expect(page.locator("#statCompare")).to_contain_text("Dez 2025")
    expect(page.locator("#statCompare tbody tr").nth(1).locator("td").last).to_have_text("10")
    expect(page.locator("#statRanks")).to_contain_text("Pierce Brown")
    expect(page.locator("#statRanks")).to_contain_text("Fantasy")
    assert page.evaluate("journalDialog.scrollWidth<=journalDialog.clientWidth")
    page.tap("#journalClose")
    backup=page.evaluate("WorldDesign.completeBackup()")
    assert backup["settings"]["readingGoals"]["2027"]==dict(finished=24,pages=6000,hours=120)
    page.evaluate("localStorage.removeItem(GOALS_KEY)")
    assert page.evaluate(restore,backup)
    page.reload()
    enter()
    expect(page.locator("#goalProgress")).to_contain_text("120 h")
    page.select_option("#journalYearSelect","2025")
    expect(page.locator("#statSummary h3")).to_contain_text("40 Seiten")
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
