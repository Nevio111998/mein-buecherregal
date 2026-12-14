"""Verify actual cover motion, interruption and lost completion callbacks."""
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
        const cover=document.querySelector('.folio-flight-book');
        if(cover) samples[folioMotion.phase]?.push(cover.getBoundingClientRect().top);
        requestAnimationFrame(sample);
      }
      sample();
    }""")
    card.tap()
    expect(dialog).to_have_attribute("data-phase","open")
    p.tap("#detailsCloseBtn")
    restored()
    samples=p.evaluate("samples")
    for phase,direction in (("opening",-1),("closing",1)):
        frames=samples[phase]
        assert len(frames)>=3 and direction*(frames[-1]-frames[0])>60, samples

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

    # Simulate a browser that never settles the animation's finished promise.
    p.evaluate("""() => {
      const native=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const a=native.apply(this,args);
        Object.defineProperty(a,'finished',{value:new Promise(()=>{})});
        return a;
      };
    }""")
    card.tap()
    expect(dialog).to_have_attribute("data-phase","open",timeout=1500)
    p.tap("#detailsCloseBtn")
    restored()
    assert not errors, errors
    print("Cover motion and recovery OK")
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        check(browser)
        browser.close()
