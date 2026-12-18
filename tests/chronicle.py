"""Local calendar boundaries, session totals and journal navigation."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,w,h):
    page=browser.new_page(viewport=dict(width=w,height=h),is_mobile=w<940,has_touch=True,
                          timezone_id="Europe/Zurich",service_workers="block")
    page.set_default_timeout(7500)
    errors=[]
    page.on("pageerror",lambda exc:errors.append(str(exc)))
    page.route("**/*",route)
    page.goto("http://localhost/")
    def enter():
        if w<940:
            page.tap('[data-go="menu"]')
        page.tap("#journalBtn")
    def fits():
        assert page.evaluate("journalDialog.scrollWidth<=journalDialog.clientWidth")
    enter()
    expect(page.locator("#yearDay")).to_contain_text("Keine Session")
    page.tap("#journalClose")
    sessions=[]
    for i,(end,mins) in enumerate([("2022-12-31T23:30",20),("2024-02-28T10:10",15),
            ("2024-02-29T09:10",30),("2024-02-29T15:10",20),("2024-03-01T11:10",10)]):
        sessions.append(dict(id=str(i),bookId="b1",startedAt=end[:10]+"T08:00Z",
                             endedAt=end+"Z",durationMs=mins*60000,pagesFrom=2,pagesTo=12))
    page.evaluate("""([b,s])=>{
      books=[b,...Array.from({length:14},(_,i)=>({...b,id:"old"+i}))];saveBooks();
      localStorage.setItem('my_bookshelf_reading_sessions_v1',JSON.stringify(s));
      localStorage.setItem(READING_JOURNAL_KEY,JSON.stringify({b1:{finishedAt:'2024-02-29'}}));
    }""",[dict(BOOK,cover="icon.svg",title="Das dunkle Zeitalter",series="Red Rising",status="read"),sessions])
    page.reload()
    enter()
    page.select_option("#journalYearSelect","2024")
    page.tap("#yearPrev")
    expect(page.locator("#yearGrid button")).to_have_count(29)
    expect(page.locator('[data-day="2024-02-29"]')).to_have_attribute("data-level","3")
    expect(page.locator("#yearTotals")).to_contain_text("1 h 5 min")
    expect(page.locator("#yearDay")).to_contain_text("Beendet")
    fits()
    page.tap('[data-day="2024-02-01"]')
    page.tap("#monthBooks button")
    expect(page.locator("#yearDay")).to_contain_text("29. Februar")
    page.tap("#yearDay button")
    expect(page.locator("#journalEntryDialog")).to_be_visible()
    page.tap("#journalEntryClose")
    page.tap('[data-panel="yearReview"]')
    expect(page.locator("#yearRecords")).to_contain_text("3 Tage")
    expect(page.locator("#yearHighlight")).to_contain_text("1 h 15 min")
    fits()
    expect(page.locator("#yearCovers img")).to_have_count(1)
    page.tap("#yearPeak")
    expect(page.locator("#yearMonth")).to_have_value("1")
    page.tap('[data-panel="yearReview"]')
    page.tap('[data-month="1"]')
    expect(page.locator("#yearMonth")).to_have_value("1")
    page.select_option("#journalYearSelect","2023")
    expect(page.locator("#yearDay")).to_contain_text("1. Januar")
    expect(page.locator("#yearTotals")).to_contain_text("20 min")
    page.tap("#yearMissing")
    expect(page.locator("#journalMissingDates .journal-book-row")).to_have_count(14)
    expect(page.locator("#journalEntries")).to_contain_text("Das dunkle Zeitalter")
    fits()
    assert not errors,errors
    page.close()
    print(w,"OK")


if __name__=="__main__":
    with sync_playwright() as p:
        if os.getenv("WEBKIT_PATH"):
            browser=p.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
        else:
            browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        for width,height in ((390,844),(320,568),(844,390),(1200,900)):
            check(browser,width,height)
        browser.close()
