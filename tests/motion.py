"""Verify mobile sheet motion, interruption and lost completion callbacks."""
from smoke import os, sync_playwright, expect, route, BOOK


def check(browser):
    p = browser.new_page(viewport={"width":390,"height":844}, is_mobile=True,
                         has_touch=True, service_workers="block")
    p.route("**/*", route)
    p.set_default_timeout(2200)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.goto("http://localhost/")
    p.evaluate("""b=>{
      books=Array.from({length:130},(_,i)=>({...b,id:String(i),volume:i+1}));
      render();
    }""", dict(BOOK, cover="icon.svg", description="Eine Geschichte. " * 200))
    card = p.locator(".book.cover-mode").first
    dialog = p.locator("#detailsDialog")

    def restored():
        expect(dialog).to_be_hidden(timeout=1500)
        expect(card).to_be_visible()
        expect(p.locator(".book-detail-opening,#folioFlightLayer > *")).to_have_count(0)
        assert p.evaluate("folioMotion.phase==='idle' && !folioMotion.animations.size")

    p.evaluate("""() => {
      window.samples={opening:[],closing:[]};
      function sample(){
        const panel=document.getElementById('folioWindow');
        if(panel.style.opacity!=="0") samples[folioMotion.phase]?.push(panel.getBoundingClientRect().width);
        requestAnimationFrame(sample);
      }
      sample();
    }""")
    card.tap()
    expect(dialog).to_have_attribute("data-phase","open")
    p.tap("#detailsCloseBtn")
    restored()
    samples=p.evaluate("samples")
    for phase,direction in (("opening",1),("closing",-1)):
        frames=samples[phase]
        assert len(set(frames))>=3 and max(frames)-min(frames)>45, samples
        assert direction*(frames.index(max(frames))-frames.index(min(frames)))>0, samples

    # Escape and nested controls must release keyboard focus back to the shelf.
    card.tap()
    expect(dialog).to_have_attribute("data-phase","open")
    p.keyboard.press("Shift+Tab")
    assert p.evaluate("document.activeElement.closest('#detailsDialog')!==null")
    p.keyboard.press("Escape")
    restored()

    # Interrupt before the first frame, then reopen the same book.
    p.evaluate("""() => {
      document.querySelector('.cover-mode').click();
      document.querySelector('#detailsCloseBtn').click();
    }""")
    restored()
    card.tap()
    expect(dialog).to_have_attribute("data-phase","open")
    p.tap(".phone-excerpt summary")
    p.evaluate("document.querySelector('#detailsBody').scrollTop=600")
    p.tap("#detailsCloseBtn")
    restored()

    # Drop animation frame callbacks and verify that the timeout releases the UI.
    p.evaluate("""() => {
      window.withoutFrames = action=>{
        const native=window.requestAnimationFrame;
        window.requestAnimationFrame=()=>0;
        try {action()} finally {window.requestAnimationFrame=native}
      };
      withoutFrames(()=>document.querySelector('.cover-mode').click());
    }""")
    expect(dialog).to_have_attribute("data-phase","open",timeout=2000)
    p.evaluate("withoutFrames(()=>document.querySelector('#detailsCloseBtn').click())")
    restored()
    assert not errors, errors
    print("Sheet motion and recovery OK")
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        if os.getenv("WEBKIT_PATH"):
            browser=pw.webkit.launch(executable_path=os.environ["WEBKIT_PATH"])
        else:
            browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        check(browser)
        browser.close()
