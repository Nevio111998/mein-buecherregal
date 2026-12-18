"""Optional launch view, sessions, detail navigation and shelf filters."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser,w,h):
    page=browser.new_page(viewport=dict(width=w,height=h),has_touch=True,is_mobile=w<940,
                          service_workers="block",timezone_id="Europe/Zurich")
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(8000)
    page.route("**/*",route)
    page.goto("http://localhost/")
    start='[data-go="homeBtn"]' if w<940 else "#homeBtn"
    shelf='[data-go="shelves"]' if w<940 else "#homeShelf"
    expect(page.locator("#homeView")).to_be_hidden()
    page.tap(start)
    expect(page.locator("#homeView")).to_contain_text("Buch hinzufügen")
    page.check("#homeDefault")
    page.evaluate("""data=>{
      books=data;saveBooks();
      const end=Date.now();
      localStorage.setItem("my_bookshelf_reading_sessions_v1",JSON.stringify([{
        id:"s1",bookId:"b2",startedAt:new Date(end-1200000),endedAt:new Date(end),durationMs:1200000
      }]));
    }""",[BOOK,dict(BOOK,id="b2",title="Das dunkle Zeitalter",series="Red Rising"),
          dict(BOOK,id="b3",status="read",favorite=True,cover="icon.svg"),
          dict(BOOK,id="b4",status="wishlist",favorite=True)])
    page.reload()
    page.add_style_tag(content=":root{--safe-top:47px;--safe-bottom:34px}")
    expect(page.locator(".home-hero h2")).to_have_text("Das dunkle Zeitalter")
    expect(page.locator(".home-week")).to_contain_text("20 min")
    expect(page.locator(".home-awards")).to_contain_text("Level 1")
    expect(page.locator("#homeView .home-picks button")).to_have_count(1)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    if w<940:
        assert page.evaluate("[...dock.children].every(b=>b.offsetWidth>=44 && b.offsetHeight>=44 && b.getBoundingClientRect().bottom<=innerHeight-34)")
    page.tap("#homeWorld")
    expect(page.locator("#worldPage")).to_contain_text("Red Rising")
    page.tap("#worldClose")
    page.select_option("#homeChoose","b1")
    page.tap("#homeRead")
    expect(page.locator("#rsBook")).to_have_value("b1")
    page.tap("#rsClose")
    page.tap(".home-picks button")
    expect(page.locator("#detailsDialog")).to_be_visible()
    page.tap("#detailsCloseBtn")
    expect(page.locator("#detailsDialog")).to_be_hidden()
    page.tap('.home-stats [data-status=owned]')
    expect(page.locator("#library .book")).to_have_count(3)
    page.tap(start)
    page.uncheck("#homeDefault")
    page.tap(shelf)
    expect(page.locator("#library")).to_be_visible()
    page.reload()
    expect(page.locator("#homeView")).to_be_hidden()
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
