    const STORAGE_KEY = "my_bookshelf_v1";
    const BOOK_API_KEY = "my_bookshelf_book_api_v1";
    const VIEW_MODE_KEY = "my_bookshelf_view_mode_v1";
    const SERIES_META_KEY = "my_bookshelf_series_meta_v1";

    const DEFAULT_BOOK_API_URL = "https://mein-buecherregal-api.neviodipalma.workers.dev";
    const LAST_BACKUP_KEY = "my_bookshelf_last_backup_v1";
    const CHANGES_SINCE_BACKUP_KEY = "my_bookshelf_changes_since_backup_v1";
    const BACKUP_REMINDER_DAYS = 30;
    const BACKUP_REMINDER_CHANGES = 20;
    const THEME_KEY = "my_bookshelf_theme_v1";
    const DENSITY_KEY = "my_bookshelf_density_v1";
    const AMBIENT_KEY = "my_bookshelf_ambient_v1";
    const OVERVIEW_COLLAPSED_KEY = "my_bookshelf_overview_collapsed_v1";
    const READING_JOURNAL_KEY = "my_bookshelf_reading_journal_v1";
    const SHELF_DECOR_KEY = "my_bookshelf_shelf_decor_v1";
    let books = loadBooks();
    let readingJournal = loadReadingJournalV14();
    let shelfDecor = loadShelfDecorV151();
    let currentStream = null;
    let scanTimer = null;
    let zxingScanControls = null;
    let scanHandlingResult = false;

    const $ = id => document.getElementById(id);

    function loadBooks(){
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); }
      catch { return []; }
    }


    function uid(){
      return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    }

    function esc(s=""){
      return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function statusLabel(s){
      return ({
        unread:"Ungelesen",
        reading:"Lese ich",
        read:"Gelesen",
        wishlist:"Wunschliste"
      })[s] || s;
    }


    function normalizeForSort(s=""){
      return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
    }


    function currentViewMode(){
      return localStorage.getItem(VIEW_MODE_KEY) || "covers";
    }

    function applyViewToggleUi(){
      const mode = currentViewMode();
      document.querySelectorAll("#viewToggle [data-view]").forEach(btn=>{
        btn.classList.toggle("active", btn.dataset.view === mode);
      });
    }


    function loadJsonStorage(key, fallback={}){
      try{
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      }catch{
        return fallback;
      }
    }

    function saveJsonStorage(key, value){
      localStorage.setItem(key, JSON.stringify(value));
    }

    function seriesKey(name=""){
      return normalizeForSort(name);
    }

    function cleanTags(v){
      if(Array.isArray(v)) return [...new Set(v.map(x=>String(x).trim()).filter(Boolean))];
      return [...new Set(String(v||"").split(",").map(x=>x.trim()).filter(Boolean))];
    }

    function readingPercent(b){
      const pages = Number(b.pages||0);
      const current = Number(b.currentPage||0);
      if(pages>0) return Math.max(0,Math.min(100,Math.round((current/pages)*100)));
      return b.status==="read" ? 100 : 0;
    }

    function checkDuplicate(){
      if(!$("duplicateWarning")) return;
      const currentId = $("bookId").value || "";
      const isbn = $("isbn").value.replace(/[^0-9Xx]/g,"");
      const title = normalizeForSort($("title").value);
      const author = normalizeForSort($("author").value);
      const dup = books.find(b=>{
        if(b.id===currentId) return false;
        const bi = String(b.isbn||"").replace(/[^0-9Xx]/g,"");
        if(isbn && bi && isbn===bi) return true;
        return title && author &&
          normalizeForSort(b.title||"")===title &&
          normalizeForSort(b.author||"")===author;
      });
      if(dup){
        $("duplicateWarning").classList.add("show");
        $("duplicateWarning").innerHTML = `⚠ Bereits vorhanden: <strong>${esc(dup.title)}</strong>${dup.volume ? ` · Band ${esc(dup.volume)}` : ""}`;
      }else{
        $("duplicateWarning").classList.remove("show");
        $("duplicateWarning").textContent = "";
      }
    }

    function renderShelves(){
      const q = $("search").value.trim().toLowerCase();
      const f = $("filter").value;
      const groupBy = $("groupBy").value;
      const viewMode = currentViewMode();

      const filters = Number(f!=="all") + Number(groupBy!=="none");
      $("filterToggle").querySelector("span").textContent = filters ? "Filter · "+filters : "Filter";
      $("filterToggle").classList.toggle("filtered", !!filters);
      renderDashboard();
      renderSeriesInsights();

      const filtered = sortBooksSmart(books.filter(b => {
        const hay = [b.title,b.author,b.series,b.genre,b.isbn].join(" ").toLowerCase();
        const filterOk =
          f==="all" ||
          (f==="favorites" ? !!b.favorite : b.status===f);
        return (!q || hay.includes(q)) && filterOk;
      }));

      const total = books.length;
      const read = books.filter(b=>b.status==="read").length;
      const reading = books.filter(b=>b.status==="reading").length;
      const wishlist = books.filter(b=>b.status==="wishlist").length;
      const favorites = books.filter(b=>!!b.favorite).length;
      const owned = books.filter(b=>b.status!=="wishlist").length;
      const pct = owned ? Math.round((read/owned)*100) : 0;

      $("stats").innerHTML = `
        <div class="stat"><strong>${total}</strong> Bücher</div>
        <div class="stat"><strong>${read}</strong> gelesen</div>
        <div class="stat"><strong>${reading}</strong> aktuell</div>
        ${wishlist ? `<div class="stat"><strong>${wishlist}</strong> Wunschliste</div>` : ``}
        ${favorites ? `<div class="stat"><strong>${favorites}</strong> ★</div>` : ``}
        <div class="progress-wrap">
          <div class="progress"><span style="width:${pct}%"></span></div>
          <div class="stat"><strong>${pct}%</strong> gelesen</div>
        </div>
      `;

      applyViewToggleUi();
      renderCollectionViewToolbar();
      if(groupBy==="collections"){
        renderCollectionLibrary(q,f,viewMode);
        return;
      }

      if(!filtered.length && books.length){
        $("library").innerHTML = '<div class="empty">Keine Treffer.<br><button class="btn secondary" id="clearSearch">Suche und Filter zurücksetzen</button></div>';
        $("clearSearch").onclick = () => {
          $("search").value = "";
          $("filter").value = "all";
          $("groupBy").value = "none";
          render();
          $("filterToggle").focus({preventScroll:true});
        };
        return;
      }
      if(!filtered.length){
        $("library").innerHTML = `<div class="empty">Noch keine passenden Bücher im Regal.<br><br><button class="btn primary" onclick="openNew()">＋ Erstes Buch hinzufügen</button></div>`;
        return;
      }

      const groups = {};
      filtered.forEach(b => {
        let key = "Meine Bücher";
        if(groupBy==="series") key = b.series || "Ohne Reihe";
        if(groupBy==="genre") key = b.genre || "Ohne Genre";
        if(groupBy==="author") key = b.author || "Ohne Autor";
        if(groupBy==="status") key = statusLabel(b.status || "unread");
        (groups[key] ||= []).push(b);
      });

      $("library").innerHTML = Object.entries(groups).map(([name, arr]) => {
        const authors=[...new Set(arr.map(b=>String(b.author||"").trim()).filter(Boolean))];
        const genres=[...new Set(arr.map(b=>String(b.genre||"").trim()).filter(Boolean))];

        let plaqueSub="";
        if(groupBy==="series"){
          const authorText=authors.length===1 ? authors[0] : authors.length>1 ? `${authors[0]} + weitere` : "";
          const genreText=genres.length===1 ? genres[0] : genres.length>1 ? genres.slice(0,2).join(" · ") : "";
          plaqueSub=[authorText,genreText].filter(Boolean).join(" · ");
        }else if(groupBy==="author"){
          plaqueSub=genres.length ? genres.slice(0,2).join(" · ") : `${arr.length} Bücher`;
        }else if(groupBy==="genre"){
          plaqueSub=authors.length===1 ? authors[0] : `${arr.length} Bücher`;
        }else{
          const wishes = arr.filter(b=>b.status==="wishlist").length;
          plaqueSub = wishes && wishes < arr.length
            ? `${arr.length-wishes} im Regal · ${wishes} Wünsche`
            : `${arr.length} ${arr.length===1 ? "Buch" : "Bücher"}`;

        }

        return `
          <section class="shelf">
            <div class="shelf-support left" aria-hidden="true"></div>
            <div class="shelf-support right" aria-hidden="true"></div>
            <div class="shelf-top-trim" aria-hidden="true"></div>
            ${renderShelfDecorV151(shelfTargetIdV151(groupBy,name))}

            <div class="shelf-plaque">
              <div class="plaque-ornament left">◆</div>
              <div class="plaque-content">
                <div class="plaque-title">${esc(name)}</div>
                ${plaqueSub ? `<div class="plaque-sub">${esc(plaqueSub)}</div>` : ``}
              </div>
              <div class="plaque-ornament right">◆</div>
            </div>

            <div class="shelf-head">
              
              <div class="sort-note">Sortierung: Reihe → Band → Autor → Titel</div>
            </div>

            <div class="books ${viewMode === "spines" ? "bookshelf-mode" : ""}">
              ${arr.map(b => viewMode === "spines" ? spineCard(b) : bookCard(b)).join("")}
            </div>
          </section>
        `;
      }).join("");
    }

    function stableHash(seed=""){
      let h = 2166136261;
      for(const ch of String(seed)){
        h ^= ch.charCodeAt(0);
        h = Math.imul(h, 16777619);
      }
      return Math.abs(h >>> 0);
    }

    function spineColor(seed=""){
      const hash = stableHash(seed);
      const hue = hash % 360;
      const sat = 42 + (hash % 22);
      const light = 28 + (hash % 10);
      return `linear-gradient(180deg,
        hsl(${hue} ${sat}% ${light+14}%),
        hsl(${(hue + 8) % 360} ${sat+4}% ${light+6}%),
        hsl(${(hue + 18) % 360} ${sat+8}% ${light}%)
      )`;
    }

    function spineDimensions(b){
      const h = stableHash((b.isbn||"") + (b.title||""));
      const height = 164 + (h % 34);      // 164–197
      const width = 48 + ((h >> 5) % 24); // 48–71
      const len = String(b.title||"").length;
      const titleSize = len > 38 ? 10 : len > 26 ? 11 : len > 17 ? 12 : 13;
      return {height,width,titleSize};
    }

    function shortSpineTitle(title=""){
      let t = String(title)
        .replace(/\s*:\s*(Roman|A Novel|Novel|Thriller|Fantasy-Roman)\s*$/i,"")
        .trim();

      // Prefer the main title before long catalogue subtitles.
      const parts = t.split(/\s*:\s*/);
      if(parts[0] && parts[0].length >= 4) t = parts[0];

      return t;
    }

    function spineCard(b){
      const d = spineDimensions(b);
      const bg = spineColor((b.series || "") + "|" + (b.author || ""));
      const coverStyle = b.cover
        ? `background-image:url('${esc(b.cover)}')`
        : "";
      const footer = b.volume
        ? `<span class="spine-band-num">Band ${esc(b.volume)}</span>${esc(b.series || "")}`
        : esc(b.series || b.author || "");

      return `
        <button class="book" data-book-id="${esc(b.id)}" onclick="openDetails('${b.id}', event)" title="${esc(b.title)}">
          <div class="spine"
               style="--spine-h:${d.height}px;--spine-w:${d.width}px;--title-size:${d.titleSize}px;--fallback-bg:${bg}">
            ${b.cover
              ? `<div class="spine-cover-art" style="${coverStyle}"></div>`
              : `<div class="spine-no-cover"></div>`}
            ${b.favorite ? `<span class="favorite-star">★</span>` : ``}
            <span class="spine-status-dot ${esc(b.status || "unread")}"></span>
            <div class="spine-label">
              <div class="spine-author-top">${esc(b.author || "")}</div>
              <div class="spine-title-v">${esc(shortSpineTitle(b.title || "Buch"))}</div>
              <div class="spine-footer">${footer}</div>
            </div>
          </div>
        </button>
      `;
    }

    function bookCard(b){
      const title = esc(b.title || "Ohne Titel");
      const status = b.status || "unread";
      const tone = [162,207,346,27,262,191][stableHash(b.series || b.title || "") % 6];
      const progress = status==="reading" && Number(b.pages)>0 ? readingPercent(b) : null;
      return `
        <button class="book cover-mode" data-book-id="${esc(b.id)}" data-status="${esc(status)}" onclick="openDetails(this.dataset.bookId, event)">
          <div class="cover" style="--tone:${tone}">
            <div class="binding" aria-hidden="true">
              <span>✧</span><strong>${title}</strong><small>${esc(b.author || "")}</small>
            </div>
            ${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}
            ${b.favorite ? '<span class="favorite-star" aria-label="Favorit">★</span>' : ""}
          </div>
          <div class="book-title">${title}</div>
          <div class="book-author">${esc(b.author || "Unbekannt")}</div>
          <div class="book-state">${esc(statusLabel(status))}${progress===null ? "" : " · "+progress+" %"}</div>
        </button>
      `;
    }

    function openNew(){
      stopScan();
      $("editTitle").textContent = "Buch hinzufügen";
      $("bookForm").reset();
      $("bookId").value = "";
      $("deleteBtn").style.display = "none";
      $("status").value = "unread";
      $("rating").value = "0";
      $("favorite").value = "false";
      $("publishedYear").value = "";
      $("pages").value = "";
      $("currentPage").value = "";
      $("rereads").value = "0";
      $("location").value = "";
      $("tags").value = "";
      $("purchasePriority").value = "";
      $("targetPrice").value = "";
      $("retailer").value = "";
      $("coverPhotoStatus").textContent = "";
      $("duplicateWarning").classList.remove("show");
      $("scanStatus").textContent = "Du kannst den Barcode auf der Buchrückseite scannen oder die ISBN unten eingeben.";
      $("editDialog").showModal();
    }

    function toggleFavorite(id){
      const b = books.find(x=>String(x.id)===String(id));
      if(!b) return;
      const showing=$("detailsDialog").open && String(currentDetailBookId)===String(id);
      b.favorite = !b.favorite;
      b.updatedAt = new Date().toISOString();
      saveBooks();
      if(showing) folioRefreshDetails(b);
    }

    function openEdit(id){
      stopScan();
      const b = books.find(x=>x.id===id);
      if(!b) return;
      $("editTitle").textContent = "Buch bearbeiten";
      ["bookId","isbn","title","author","series","volume","genre","status","rating","cover","notes"].forEach(k=>{
        const src = k==="bookId" ? b.id : (b[k] ?? "");
        $(k).value = src;
      });
      $("favorite").value = b.favorite ? "true" : "false";
      $("publishedYear").value = b.publishedYear || "";
      $("pages").value = b.pages || "";
      $("currentPage").value = b.currentPage || "";
      $("rereads").value = b.rereads || 0;
      $("location").value = b.location || "";
      $("tags").value = cleanTags(b.tags || []).join(", ");
      checkDuplicate();
      $("deleteBtn").style.display = "inline-block";
      if($("detailsDialog").open) folioCloseNow(false);
      $("editDialog").showModal();
    }

    /* =====================================================
       V12.3 — cinematic book motion and persistent spread
       Presentation only. No changes to the book/storage schema.
       ===================================================== */
    let currentDetailBookId = null;
    let detailAnimationRunning = false;
    const folioMotion = {
      phase:"idle", token:0, animations:new Set(), origin:null,
      focus:null, returning:false
    };
    const FOLIO_TIMING = Object.freeze({
      pull:120, extract:480, unfold:490, page:270,
      fold:360, return:430
    });

    function prefersReducedMotion(){
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    function folioMotionEnabled(){
      return !prefersReducedMotion() && !!Element.prototype.animate;
    }
    function folioCurrent(token){
      return token===folioMotion.token && $("detailsDialog").open;
    }
    function folioSetPhase(phase){
      folioMotion.phase=phase;
      detailAnimationRunning=phase!=="idle" && phase!=="open";
      const book=$("folioBook");
      if(book){
        book.dataset.phase=phase;
        book.querySelectorAll(".folio-page-scroll").forEach(el=>el.inert=phase!=="open");
      }
      $("detailsDialog").dataset.phase=phase;
    }
    function folioAnnounce(message){
      $("folioStatus").textContent=message;
    }
    function folioCancelAnimations(){
      for(const animation of [...folioMotion.animations]){
        try{animation.cancel()}catch{}
      }
      folioMotion.animations.clear();
    }
    async function folioAnimate(element,frames,options,token){
      if(!folioMotionEnabled() || !element || !folioCurrent(token)) return false;
      let animation,deadline;
      try{
        animation=element.animate(frames,options);
        folioMotion.animations.add(animation);
        // A suspended or interrupted WebKit animation can outlive its dialog.
        // Always release the interaction lock, even without a finish signal.
        const completed=await Promise.race([
          animation.finished.then(()=>true),
          new Promise(resolve=>{
            deadline=setTimeout(()=>resolve(false),options.duration+(options.delay||0)+160);
          })
        ]);
        if(!completed){
          animation.cancel();
          return false;
        }
      }catch{return false}
      finally{
        clearTimeout(deadline);
        if(animation) folioMotion.animations.delete(animation);
      }
      return folioCurrent(token);
    }
    function folioRect(element){
      if(!element || !element.isConnected) return null;
      const r=element.getBoundingClientRect();
      if(!r.width || !r.height) return null;
      return {left:r.left,top:r.top,width:r.width,height:r.height,
        cx:r.left+r.width/2,cy:r.top+r.height/2};
    }
    function folioVisible(rect){
      return !!rect && rect.right!==0 && rect.left<innerWidth &&
        rect.top<innerHeight && rect.top+rect.height>0 && rect.left+rect.width>0;
    }
    function findBookElement(id){
      const candidates=[...document.querySelectorAll("#library [data-book-id]")]
        .filter(el=>el.dataset.bookId===String(id));
      return candidates.find(el=>{
        const r=folioRect(el);
        return r && r.top<innerHeight && r.top+r.height>0 && r.left<innerWidth && r.left+r.width>0;
      }) || candidates[0] || null;
    }
    function folioVisual(button){
      return button?.querySelector(".spine,.cover") || button || null;
    }
    function folioCaptureOrigin(id,event){
      const candidate=event?.currentTarget;
      const button=candidate instanceof Element && candidate.matches("[data-book-id]")
        ? candidate : findBookElement(id);
      const visual=folioVisual(button);
      const rect=folioRect(visual);
      if(!button || !rect || !folioVisible(rect)) return null;
      return {id:String(id),button,visual,rect,isSpine:!!visual.classList.contains("spine")};
    }
    function folioHideOrigin(origin){
      if(origin?.button?.isConnected) origin.button.classList.add("book-detail-opening");
    }
    function folioRestoreOrigin(){
      const origin=folioMotion.origin;
      if(origin?.button) origin.button.classList.remove("book-detail-opening");
      if(origin){
        document.querySelectorAll("#library [data-book-id]").forEach(el=>{
          if(el.dataset.bookId===origin.id) el.classList.remove("book-detail-opening");
        });
      }
      folioMotion.origin=null;
    }
    function folioCleanFlight(){
      $("folioFlightLayer").replaceChildren();
    }
    function folioCoverMedia(b,extraClass=""){
      const title=esc(b.title||"Buch");
      if(b.cover){
        return `<img class="${extraClass}" src="${esc(b.cover)}" alt="" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><div class="folio-cover-fallback" hidden>${title}</div>`;
      }
      return `<div class="folio-cover-fallback">${title}</div>`;
    }
    function folioSnapshot(visual,rect){
      if(!visual || !rect) return null;
      const wrap=document.createElement("div");
      wrap.className="folio-flight-snapshot";
      Object.assign(wrap.style,{
        left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`
      });
      const clone=visual.cloneNode(true);
      clone.querySelectorAll("[id],[onclick]").forEach(el=>{
        el.removeAttribute("id");el.removeAttribute("onclick");
      });
      clone.removeAttribute("id");clone.removeAttribute("onclick");
      clone.removeAttribute("data-book-id");
      clone.classList.remove("book-detail-opening","reveal-in");
      clone.style.animation="none";
      clone.style.transform="none";
      wrap.appendChild(clone);
      $("folioFlightLayer").appendChild(wrap);
      return wrap;
    }
    function folioFlightBook(b,rect){
      const el=document.createElement("div");
      el.className="folio-flight-book";
      Object.assign(el.style,{
        left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`
      });
      el.innerHTML=`<div class="folio-flight-front">${folioCoverMedia(b)}</div>`;
      $("folioFlightLayer").appendChild(el);
      return el;
    }
    function folioFlightTransform(from,to,spine){
      const scale=from.height/to.height;
      const ratio=Math.min(1,Math.max(.08,from.width/(to.width*scale)));
      const angle=spine ? Math.acos(ratio)*180/Math.PI : 0;
      return {
        dx:from.cx-to.cx,dy:from.cy-to.cy,scale,
        angle:Math.min(82,angle)
      };
    }
    function folioTransform(dx,dy,scale,angle=0,tilt=0){
      return `translate3d(${dx}px,${dy}px,0) scale(${scale}) rotateY(${angle}deg) rotateZ(${tilt}deg)`;
    }
    function folioClosedTransform(){
      return matchMedia("(max-width:700px)").matches ? "none" : "translateX(-25%) scale(.76)";
    }
    function folioBookCoverRect(){
      return folioRect(document.querySelector("#folioBook .folio-cover-front"));
    }
    function folioSetWindowVisible(visible){
      const windowEl=$("folioWindow");
      // The window persists between books, unlike the temporary flight element.
      windowEl.getAnimations?.().forEach(animation=>animation.cancel());
      windowEl.hidden=false;
      windowEl.style.visibility=visible?"visible":"hidden";
      windowEl.inert=!visible;
      if(visible) windowEl.removeAttribute("aria-hidden");
      else windowEl.setAttribute("aria-hidden","true");
    }
    function folioCloseNow(restoreFocus=true){
      folioMotion.token++;
      folioCancelAnimations();
      folioCleanFlight();
      folioRestoreOrigin();
      const dialog=$("detailsDialog");
      releasePhoneSheet();
      if(dialog.open) dialog.close();
      $("folioWindow").style.opacity="";
      $("folioWindow").hidden=true;
      $("folioWindow").getAnimations?.().forEach(animation=>animation.cancel());
      $("folioWindow").style.visibility="";
      $("folioWindow").removeAttribute("aria-hidden");
      $("folioWindow").inert=false;
      $("detailsBody").replaceChildren();
      currentDetailBookId=null;
      folioSetPhase("idle");
      const focus=folioMotion.focus;
      folioMotion.focus=null;
      if(restoreFocus){
        const target=focus?.isConnected ? focus : $("libraryModeBtn");
        if(target?.isConnected && !target.closest("[hidden]")){
          try{target.focus({preventScroll:true})}catch{}
        }
      }
    }
    function folioInfo(label,value){
      if(value===undefined || value===null || value==="") return "";
      return `<div class="folio-meta-item"><div class="k">${esc(label)}</div><div class="v">${esc(value)}</div></div>`;
    }
    function renderLuxuryDetails(b){
      const title=esc(b.title||"Ohne Titel");
      const author=esc(b.author||"Autor unbekannt");
      const tags=cleanTags(b.tags||[]);
      const progress=b.status==="read" && !Number(b.currentPage) ? 100 : readingPercent(b);
      const rating=Math.max(0,Math.min(5,Math.round(Number(b.rating)||0)));
      const stars=rating ? "★".repeat(rating)+"☆".repeat(5-rating) : "";
      const excerpt=String(b.description||"").trim();
      const info=[
        folioInfo("Lesestatus",statusLabel(b.status||"unread")),
        folioInfo("Reihe",b.series ? `${b.series}${b.volume ? " · Band "+b.volume : ""}` : ""),
        folioInfo("Genre",b.genre||""),folioInfo("Standort",b.location||""),
        folioInfo("Erscheinungsjahr",b.publishedYear||""),folioInfo("Seiten",b.pages||""),
        folioInfo("Re-Reads",b.rereads||""),folioInfo("ISBN",b.isbn||"")
      ].filter(Boolean).join("");
      return `
        <div class="folio-book" id="folioBook" data-phase="closed">
          <div class="folio-page folio-page-left">
            <div class="folio-page-scroll"><div class="folio-left-content">
              <div class="folio-page-kicker">✦ &nbsp; Aus deiner Bibliothek &nbsp; ✦</div>
              <div class="folio-bookplate">${folioCoverMedia(b)}</div>
              <h3 class="folio-left-title">${title}</h3>
              <div class="folio-left-author">${author}</div>
              <div class="folio-left-rule"></div>
              <div class="folio-left-meta">${b.series ? esc(b.series) : "Deine Sammlung"}${b.volume ? ` · Band ${esc(b.volume)}` : ""}${b.genre ? ` · ${esc(b.genre)}` : ""}</div>
              ${excerpt ? `<p class="folio-left-excerpt">${esc(excerpt)}</p>` : `<p class="folio-left-excerpt is-empty">Ein Buch aus deiner persönlichen Sammlung.</p>`}
              <div class="folio-page-number">I</div>
            </div></div>
          </div>
          <div class="folio-page folio-page-right">
            <div class="folio-page-scroll"><div class="folio-right-content">
              <div class="folio-summary">
                <div class="folio-bookplate phone-jacket">${folioCoverMedia(b)}</div>
                <div>
                  <div class="folio-right-kicker">${esc(statusLabel(b.status || "unread"))}</div>
                  <h3 class="folio-right-title">${title}</h3>
                  <div class="folio-right-author">${author}</div>
                  ${b.series ? `<div class="folio-series">${esc(b.series)}${b.volume ? " · Band "+esc(b.volume) : ""}</div>` : ""}
                  ${stars ? `<div class="folio-stars" aria-label="${rating} von 5 Sternen">${stars}</div>` : ""}
                </div>
              </div>
              ${(b.pages||b.currentPage) ? `<div class="folio-progress">
                <div class="folio-progress-head"><strong>Seite ${esc(b.currentPage || (b.status==="read" ? b.pages : 0))}${b.pages ? " von "+esc(b.pages) : ""}</strong>${b.pages ? `<span>${progress} %</span>` : ""}</div>
                ${b.pages ? `<div class="folio-progress-track"><span style="width:${progress}%"></span></div>` : ""}
              </div>` : ""}
              <div class="folio-actions folio-primary">
                <button type="button" data-folio-action="session">Lese-Session</button>
                <button type="button" data-folio-action="edit">Bearbeiten</button>
                <button type="button" data-folio-action="journal">Journal</button>
                <button type="button" data-folio-action="favorite" aria-pressed="${!!b.favorite}">${b.favorite ? "★ Favorit" : "☆ Favorit"}</button>
              </div>
              ${excerpt ? `<details class="phone-excerpt"><summary>Klappentext</summary><p>${esc(excerpt)}</p></details>` : ""}
              <div class="folio-section-title">Sammlung &amp; Welt</div>
              <div class="folio-actions folio-links">
                ${String(b.series||"").trim() ? '<button type="button" data-folio-action="world">Welt öffnen</button>' : ""}
                <button type="button" data-folio-action="collection">Zu Sammlung</button>
                ${b.series ? `<button type="button" data-folio-action="series">Reihe öffnen</button>` : ""}
                <button type="button" data-folio-action="worldbuilding">Reihen-Chronik</button>
                <button type="button" data-folio-action="characterNetwork">Charakter-Netz</button>
                <button type="button" data-folio-action="worldTimeline">Ereignis-Chronik</button>
              </div>
              <div class="folio-section-title">Buchdaten</div>
              <div class="folio-tags">
                ${b.volume ? `<span class="folio-tag">Band ${esc(b.volume)}</span>` : ""}
                ${b.genre ? `<span class="folio-tag">${esc(b.genre)}</span>` : ""}
                ${b.favorite ? `<span class="folio-tag">★ Favorit</span>` : ""}
                ${tags.map(t=>`<span class="folio-tag">${esc(t)}</span>`).join("")}
              </div>
              ${info ? `<div class="folio-meta-grid">${info}</div>` : ""}
              ${b.notes ? `<div class="folio-notes"><strong>Deine Notizen</strong>${esc(b.notes)}</div>` : ""}
              <div class="folio-page-number">II</div>
            </div></div>
          </div>
          <div class="folio-gutter" aria-hidden="true"></div>
          <div class="folio-hinged-cover" aria-hidden="true">
            <div class="folio-cover-face folio-cover-front">${folioCoverMedia(b)}</div>
            <div class="folio-cover-face folio-cover-inside">
              <div class="folio-inside-seal">✦</div>
              <div class="folio-page-kicker">Bibliotheks-Edition</div>
              <div class="folio-inside-rule"></div>
              <div class="folio-inside-title">${title}</div>
              <div class="folio-inside-author">${author}</div>
              <div class="folio-inside-rule"></div>
            </div>
          </div>
          <div class="folio-turn-leaf" aria-hidden="true">
            <div class="folio-turn-face"></div><div class="folio-turn-face back"></div>
          </div>
        </div>`;
    }
    async function folioExtract(b,origin,token){
      if(!origin || !folioMotionEnabled()) return;
      const to=folioBookCoverRect();
      if(!to) return;
      const from=origin.rect;
      const layer=$("folioFlightLayer");
      folioCleanFlight();
      folioHideOrigin(origin);
      const snapshot=folioSnapshot(origin.visual,from);
      const flight=folioFlightBook(b,to);
      const t=folioFlightTransform(from,to,origin.isSpine);
      const start=folioTransform(t.dx,t.dy,t.scale,t.angle);
      flight.style.transform=start;
      flight.style.opacity="0";
      const pull=snapshot ? folioAnimate(snapshot,[
        {transform:"translate3d(0,0,0) scale(1)",opacity:1,filter:"brightness(1)"},
        {transform:"translate3d(0,-9px,0) scale(1.055) rotateZ(-1deg)",opacity:1,filter:"brightness(1.1)"},
        {transform:"translate3d(-16px,-15px,0) scale(1.08) rotateZ(-2deg)",opacity:0,filter:"brightness(1.12)"}
      ],{duration:FOLIO_TIMING.pull+390,easing:"cubic-bezier(.22,.75,.26,1)",fill:"forwards"},token) : Promise.resolve(true);
      const cover=folioAnimate(flight,[
        {transform:start,opacity:0,filter:"brightness(.83)",offset:0},
        {transform:folioTransform(t.dx*.90,t.dy*.91,t.scale*1.04,t.angle*.92,-2),opacity:1,filter:"brightness(1.05)",offset:.18},
        {transform:folioTransform(t.dx*.42,t.dy*.45,t.scale+(1-t.scale)*.58,t.angle*.35,-1.5),opacity:1,filter:"brightness(1.08)",offset:.55},
        {transform:folioTransform(0,0,1,0),opacity:1,filter:"brightness(1)",offset:1}
      ],{duration:FOLIO_TIMING.extract,delay:50,easing:"cubic-bezier(.22,.68,.18,1)",fill:"forwards"},token);
      await Promise.all([pull,cover]);
      if(!folioCurrent(token)) return;
      folioCleanFlight();
    }
    async function folioTurnPage(token){
      if(!folioCurrent(token) || !folioMotionEnabled()) return;
      const leaf=$("folioBook").querySelector(".folio-turn-leaf");
      leaf.style.visibility="visible";
      const frames=[
        {transform:"rotateY(0deg) translateZ(0)",opacity:0,offset:0},
        {transform:"rotateY(-8deg) translateZ(0)",opacity:1,offset:.12},
        {transform:"rotateY(-88deg) translateZ(18px) rotateZ(-1deg)",opacity:1,offset:.55},
        {transform:"rotateY(-178deg) translateZ(1px)",opacity:1,offset:.94},
        {transform:"rotateY(-180deg)",opacity:0,offset:1}
      ];
      await folioAnimate(leaf,frames,{duration:FOLIO_TIMING.page,easing:"cubic-bezier(.2,.7,.26,1)",fill:"forwards"},token);
      leaf.style.visibility="hidden";
      if(folioCurrent(token)) folioAnnounce("Das Buch ist aufgeschlagen.");
    }
    async function folioOpenBook(token){
      if(!folioCurrent(token)) return;
      const book=$("folioBook"),cover=book.querySelector(".folio-hinged-cover");
      const mobile=matchMedia("(max-width:700px)").matches;
      if(!folioMotionEnabled()){
        folioSetPhase("open");
        return;
      }
      const closed=folioClosedTransform();
      folioSetPhase("opening");
      const unfold=folioAnimate(book,[
        {transform:closed},{transform:"none"}
      ],{duration:FOLIO_TIMING.unfold*.78,easing:"cubic-bezier(.2,.72,.18,1)",fill:"forwards"},token);
      const hinge=folioAnimate(cover,[
        {transform:"rotateY(0deg)",offset:0},
        {transform:"rotateY(-34deg) translateZ(8px)",offset:.25},
        {transform:"rotateY(-103deg) translateZ(17px)",offset:.65},
        {transform:`rotateY(${mobile?-145:-180}deg)`,offset:1}
      ],{duration:FOLIO_TIMING.unfold,easing:"cubic-bezier(.27,.72,.2,1)",fill:"forwards"},token);
      await Promise.all([unfold,hinge]);
      if(!folioCurrent(token)) return;
      folioSetPhase("turning");
      await folioTurnPage(token);
      if(folioCurrent(token)) folioSetPhase("open");
    }
    async function folioCloseBook(token){
      if(!folioCurrent(token)) return;
      const book=$("folioBook"),cover=book.querySelector(".folio-hinged-cover");
      if(!folioMotionEnabled()){
        folioSetPhase("closed");return;
      }
      const mobile=matchMedia("(max-width:700px)").matches;
      folioSetPhase("closing");
      // Both pages remain mounted. The hard cover closes over them.
      const hinge=folioAnimate(cover,[
        {transform:`rotateY(${mobile?-145:-180}deg)`,offset:0},
        {transform:"rotateY(-100deg) translateZ(14px)",offset:.35},
        {transform:"rotateY(-28deg) translateZ(5px)",offset:.76},
        {transform:"rotateY(0deg)",offset:1}
      ],{duration:FOLIO_TIMING.fold,easing:"cubic-bezier(.42,.05,.3,1)",fill:"forwards"},token);
      const fold=folioAnimate(book,[
        {transform:"none"},{transform:folioClosedTransform()}
      ],{duration:FOLIO_TIMING.fold,easing:"cubic-bezier(.42,.05,.3,1)",fill:"forwards"},token);
      await Promise.all([hinge,fold]);
      if(folioCurrent(token)) folioSetPhase("closed");
    }
    async function folioReturn(b,token){
      if(!folioCurrent(token)) return;
      const original=folioMotion.origin;
      const button=findBookElement(b.id);
      const visual=folioVisual(button);
      const to=folioRect(visual);
      const from=folioBookCoverRect();
      if(!original || !to || !from || !folioVisible(to) || !folioMotionEnabled()) return;
      folioCleanFlight();
      folioHideOrigin({button});
      const flight=folioFlightBook(b,from);
      const snapshot=folioSnapshot(visual,to);
      const t=folioFlightTransform(to,from,!!visual.classList.contains("spine"));
      const end=folioTransform(t.dx,t.dy,t.scale,t.angle);
      const travel=folioAnimate(flight,[
        {transform:folioTransform(0,0,1,0),opacity:1,offset:0},
        {transform:folioTransform(t.dx*.43,t.dy*.45,1+(t.scale-1)*.48,t.angle*.3,1.5),opacity:1,offset:.45},
        {transform:folioTransform(t.dx*.84,t.dy*.88,t.scale*1.05,t.angle*.86,1),opacity:1,offset:.82},
        {transform:end,opacity:0,offset:1}
      ],{duration:FOLIO_TIMING.return,easing:"cubic-bezier(.42,.05,.3,1)",fill:"forwards"},token);
      const settle=snapshot ? folioAnimate(snapshot,[
        {transform:"translate3d(-13px,-12px,0) scale(1.08) rotateZ(-1deg)",opacity:0,offset:0},
        {transform:"translate3d(-9px,-8px,0) scale(1.045) rotateZ(-.5deg)",opacity:0,offset:.66},
        {transform:"translate3d(0,0,0) scale(1)",opacity:1,offset:1}
      ],{duration:FOLIO_TIMING.return,easing:"cubic-bezier(.42,.05,.3,1)",fill:"forwards"},token) : Promise.resolve(true);
      await Promise.all([travel,settle]);
      if(folioCurrent(token)) folioCleanFlight();
    }
    function phoneFolio(){
      return matchMedia("(max-width:700px), (max-width:940px) and (max-height:500px)").matches;
    }
    // Keep the jacket, paper and controls on one composited mobile surface.
    function movePhoneSheet(token,back=false){
      if(prefersReducedMotion() || document.hidden) return;
      const panel=$("folioWindow");
      const source=folioMotion.origin?.rect;
      const x=source ? (source.cx-innerWidth/2)*.5 : 0;
      const y=source ? (source.cy-innerHeight/2)*.5 : 45;
      const duration=back ? 220 : 320;
      return new Promise(resolve=>{
        let frame,timeout,previous=null,elapsed=0;
        const motion={cancel:finish};
        function finish(){
          cancelAnimationFrame(frame);
          clearTimeout(timeout);
          folioMotion.animations.delete(motion);
          panel.style.transform="";
          panel.style.opacity="";
          resolve();
        }
        function draw(amount){
          panel.style.transform=`translate3d(${x*amount}px,${y*amount}px,0) scale(${1-.28*amount})`;
          panel.style.opacity=String(1-amount);
        }
        function tick(time){
          if(!folioCurrent(token) || document.hidden) return finish();
          // Do not charge first paint or a long layout stall to the transition.
          if(previous!==null) elapsed+=Math.min(40,Math.max(0,time-previous));
          previous=time;
          if(elapsed>=duration) return finish();
          const t=elapsed/duration;
          const eased=t*t*(3-2*t);
          draw(back ? eased : 1-eased);
          frame=requestAnimationFrame(tick);
        }
        folioMotion.animations.add(motion);
        draw(back ? 0 : 1);
        timeout=setTimeout(finish,back ? 550 : 950);
        frame=requestAnimationFrame(tick);
      });
    }
    function folioRefreshDetails(b){
      if(!$('detailsDialog').open || currentDetailBookId!==b.id) return;
      const expanded=$("detailsBody").querySelector(".phone-excerpt")?.open;
      const pageOffset=$("detailsBody").scrollTop;
      const oldScroll=$("folioBook")?.querySelector(".folio-page-right .folio-page-scroll")?.scrollTop||0;
      $("detailsBody").innerHTML=renderLuxuryDetails(b);
      folioSetPhase("open");
      const excerpt=$("detailsBody").querySelector(".phone-excerpt");
      if(excerpt) excerpt.open=!!expanded;
      $("detailsBody").scrollTop=pageOffset;
      const right=$("folioBook").querySelector(".folio-page-right .folio-page-scroll");
      if(right) right.scrollTop=oldScroll;
      const fresh=findBookElement(b.id);
      if(fresh){
        if(folioMotion.origin) folioMotion.origin.button=fresh;
        if(!phoneFolio()) folioHideOrigin({button:fresh});
      }
    }
    // Native modal entry makes WebKit invalidate every card in a large shelf.
    // Keep the phone sheet above the shelf, but below any nested native dialogs.
    function presentFolio(dialog){
      if(!phoneFolio() || document.querySelector("dialog[open]")){
        dialog.showModal();
        return;
      }
      dialog.setAttribute("aria-modal","true");
      dialog.show();
    }
    function releasePhoneSheet(){
      $("detailsDialog").removeAttribute("aria-modal");
    }
    function phoneSheetOnTop(){
      return $("detailsDialog").hasAttribute("aria-modal") &&
        !document.querySelector("dialog[open]:not(#detailsDialog)");
    }
    document.addEventListener("focusin",event=>{
      if(phoneSheetOnTop() && !$("detailsDialog").contains(event.target)){
        $("detailsDialog").focus({preventScroll:true});
      }
    });
    document.addEventListener("keydown",event=>{
      if(!phoneSheetOnTop()) return;
      if(event.key==="Escape"){
        event.preventDefault();
        event.stopImmediatePropagation();
        closeDetailsAnimated();
      }else if(event.key==="Tab"){
        const controls=[...$("detailsDialog").querySelectorAll("button:not(:disabled),summary")]
          .filter(el=>!el.closest("[inert]") && el.getClientRects().length);
        const first=controls[0],last=controls.at(-1);
        if(!first || event.target===$("detailsDialog") ||
           event.target===(event.shiftKey ? first : last)){
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus({preventScroll:true});
        }
      }
    },true);
    async function openDetails(id,event=null){
      const b=books.find(x=>String(x.id)===String(id));
      if(!b) return;
      const dialog=$("detailsDialog");
      if(dialog.open){
        if(currentDetailBookId===b.id && folioMotion.phase==="open") return;
        folioCloseNow(false);
      }
      const token=++folioMotion.token;
      folioMotion.focus=document.activeElement;
      folioMotion.origin=folioCaptureOrigin(b.id,event);
      currentDetailBookId=b.id;
      folioSetPhase("extracting");
      $("detailsBody").innerHTML=renderLuxuryDetails(b);
      $("folioBook").dataset.phase="closed";
      $("folioHeading").textContent=b.title||"Buchdetails";
      folioSetWindowVisible(false);
      if(!dialog.open) presentFolio(dialog);
      $("detailsBody").scrollTop=0;
      dialog.focus({preventScroll:true});
      folioAnnounce("Das Buch wird aus dem Regal gezogen.");
      try{
        if(phoneFolio()){
          folioSetWindowVisible(true);
          folioSetPhase("opening");
          await movePhoneSheet(token);
          if(!folioCurrent(token)) return;
          folioSetPhase("open");
          folioAnnounce("Buchdetails geöffnet.");
          $("detailsCloseBtn").focus({preventScroll:true});
          return;
        }
        await folioExtract(b,folioMotion.origin,token);
        if(!folioCurrent(token)) return;
        folioSetWindowVisible(true);
        folioSetPhase("opening");
        await folioOpenBook(token);
        if(!folioCurrent(token)) return;
        folioSetPhase("open");
        $("detailsCloseBtn").focus({preventScroll:true});
      }catch(err){
        if(!folioCurrent(token)) return;
        folioCleanFlight();
        folioSetWindowVisible(true);
        folioSetPhase("open");
        $("detailsCloseBtn").focus({preventScroll:true});
        console.warn("Buchanimation übersprungen:",err);
      }
    }
    async function closeDetailsAnimated(){
      const dialog=$("detailsDialog");
      if(!dialog.open) return;
      if(folioMotion.phase!=="open"){
        folioCloseNow();return;
      }
      const token=++folioMotion.token;
      const b=books.find(x=>x.id===currentDetailBookId);
      folioSetPhase("closing");
      folioAnnounce("Das Buch wird geschlossen und zurückgelegt.");
      try{
        if(phoneFolio()){
          await movePhoneSheet(token,true);
          if(folioCurrent(token)) folioCloseNow();
          return;
        }
        await folioCloseBook(token);
        if(!folioCurrent(token)) return;
        folioSetPhase("returning");
        folioSetWindowVisible(false);
        if(b) await folioReturn(b,token);
        if(folioCurrent(token)) folioCloseNow();
      }catch(err){
        if(folioCurrent(token)) folioCloseNow();
        console.warn("Rückanimation übersprungen:",err);
      }
    }

    function fillBookData(data, sourceLabel){
      if(!data) return false;
      $("title").value = data.title || $("title").value;
      $("author").value = data.author || $("author").value;
      $("cover").value = data.cover || $("cover").value;
      if(data.genre && !$("genre").value) $("genre").value = data.genre;
      if(data.series && !$("series").value) $("series").value = data.series;
      if(data.volume && !$("volume").value) $("volume").value = data.volume;
      if(data.publishedYear && !$("publishedYear").value) $("publishedYear").value = data.publishedYear;
      if(data.pages && !$("pages").value) $("pages").value = data.pages;
      if(data.isbn && !$("isbn").value) $("isbn").value = data.isbn;
      $("scanStatus").textContent = `Buch gefunden über ${sourceLabel} ✓`;
      checkDuplicate();
      return true;
    }


    function normText(s=""){
      return String(s)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g,"")
        .replace(/[^a-z0-9]+/g," ")
        .trim();
    }

    function tokenScore(a="", b=""){
      const A = new Set(normText(a).split(/\s+/).filter(Boolean));
      const B = new Set(normText(b).split(/\s+/).filter(Boolean));
      if(!A.size || !B.size) return 0;
      let overlap = 0;
      A.forEach(x => { if(B.has(x)) overlap++; });
      return overlap / Math.max(A.size, B.size);
    }

    function getBookApiUrl(){
      return (localStorage.getItem(BOOK_API_KEY) || DEFAULT_BOOK_API_URL)
        .trim()
        .replace(/\/+$/,"");
    }

    async function lookupViaBookApi(params){
      const base = getBookApiUrl();
      if(!base) return null;

      try{
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k,v]) => {
          if(v) qs.set(k, v);
        });
        const res = await fetch(`${base}/lookup?${qs.toString()}`, {
          headers: {"Accept":"application/json"}
        });
        if(!res.ok) return null;
        const data = await res.json();
        if(!data?.ok || !data?.book) return null;
        return data;
      }catch{
        return null;
      }
    }

    async function lookupOpenLibraryByISBN(isbn){
      try{
        const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&format=json&jscmd=data`);
        if(!res.ok) return null;
        const data = await res.json();
        const b = data[`ISBN:${isbn}`];
        if(!b) return null;
        return {
          isbn,
          title: b.title || "",
          author: (b.authors || []).map(a=>a.name).join(", "),
          cover: (b.cover && (b.cover.large || b.cover.medium || b.cover.small)) || `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`,
          genre: (b.subjects || [])[0]?.name || ""
        };
      }catch{
        return null;
      }
    }

    async function lookupGoogleBooks(query, wantedTitle="", wantedAuthor=""){
      try{
        const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=20`);
        if(!res.ok) return null;
        const data = await res.json();
        const items = data.items || [];
        if(!items.length) return null;

        const scored = items.map(item => {
          const v = item.volumeInfo || {};
          const title = v.title || "";
          const author = (v.authors || []).join(", ");
          let score = 0;

          if(wantedTitle){
            score += tokenScore(wantedTitle, title) * 70;
            if(normText(title) === normText(wantedTitle)) score += 30;
          }
          if(wantedAuthor){
            score += tokenScore(wantedAuthor, author) * 25;
          }
          if(v.imageLinks) score += 8;
          if(v.authors?.length) score += 4;
          return {item, score};
        }).sort((a,b)=>b.score-a.score);

        const item = (wantedTitle ? scored[0]?.item : (items.find(x => x.volumeInfo?.imageLinks && x.volumeInfo?.authors?.length) || items[0]));
        if(!item) return null;

        const v = item.volumeInfo || {};
        const ids = v.industryIdentifiers || [];
        const isbn13 = ids.find(x=>x.type==="ISBN_13")?.identifier;
        const isbn10 = ids.find(x=>x.type==="ISBN_10")?.identifier;

        let cover = v.imageLinks?.extraLarge || v.imageLinks?.large || v.imageLinks?.medium ||
                    v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || "";
        cover = cover.replace(/^http:/, "https:").replace(/zoom=\d+/, "zoom=2");

        return {
          isbn: isbn13 || isbn10 || "",
          title: v.title || "",
          author: (v.authors || []).join(", "),
          cover,
          genre: (v.categories || [])[0] || ""
        };
      }catch{
        return null;
      }
    }

    async function lookupOpenLibraryByTitle(title, author=""){
      try{
        const params = new URLSearchParams({title});
        if(author) params.set("author", author);
        params.set("limit", "20");
        const res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`);
        if(!res.ok) return null;
        const data = await res.json();
        const docs = data.docs || [];
        if(!docs.length) return null;

        const scored = docs.map(d => {
          let score = tokenScore(title, d.title || "") * 70;
          if(author) score += tokenScore(author, (d.author_name || []).join(", ")) * 25;
          if(d.cover_i) score += 8;
          return {d, score};
        }).sort((a,b)=>b.score-a.score);

        const d = scored[0]?.d;
        if(!d) return null;
        return {
          isbn: (d.isbn || [])[0] || "",
          title: d.title || "",
          author: (d.author_name || []).join(", "),
          cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : "",
          genre: (d.subject || [])[0] || ""
        };
      }catch{
        return null;
      }
    }

    async function lookupISBN(){
      const isbn = $("isbn").value.replace(/[^0-9Xx]/g,"");
      if(!isbn){
        $("scanStatus").textContent = "Bitte zuerst eine ISBN eingeben oder scannen.";
        return;
      }

      const apiUrl = getBookApiUrl();
      if(apiUrl){
        $("scanStatus").textContent = "Suche in externen Bibliothekskatalogen …";
        const external = await lookupViaBookApi({isbn});
        if(external){
          fillBookData(external.book, external.source || "externer Buchdatenbank");
          return;
        }
      }

      $("scanStatus").textContent = apiUrl
        ? "Kein Katalogtreffer. Suche zusätzlich bei Open Library …"
        : "K10plus ist noch nicht verbunden. Suche bei Open Library …";

      const ol = await lookupOpenLibraryByISBN(isbn);
      if(ol){
        fillBookData(ol, "Open Library");
        return;
      }

      $("scanStatus").textContent = "Suche zusätzlich bei Google Books …";
      const gb = await lookupGoogleBooks(`isbn:${isbn}`);
      if(gb){
        if(!gb.isbn) gb.isbn = isbn;
        fillBookData(gb, "Google Books");
        return;
      }

      const title = $("title").value.trim();
      if(title){
        await lookupByTitle();
        return;
      }

      $("scanStatus").textContent = apiUrl
        ? "Kein Treffer in den verbundenen externen Katalogen. Versuche Titel + Autor."
        : "Kein Treffer. Verbinde unter ⚙ Datenquelle zuerst die K10plus-Suche oder versuche Titel + Autor.";
    }

    async function lookupByTitle(){
      const title = $("title").value.trim();
      const author = $("author").value.trim();

      if(!title){
        $("scanStatus").textContent = "Bitte zuerst den Buchtitel eingeben.";
        $("title").focus();
        return;
      }

      const apiUrl = getBookApiUrl();
      if(apiUrl){
        $("scanStatus").textContent = "Suche Titel und Autor in externen Bibliothekskatalogen …";
        const external = await lookupViaBookApi({isbn: $("isbn").value, title, author});
        if(external && tokenScore(title, external.book.title || "") >= 0.30){
          fillBookData(external.book, external.source || "externer Buchdatenbank");
          return;
        }
      }

      const queries = [
        author ? `${title} ${author}` : title,
        author ? `intitle:${title} inauthor:${author}` : `intitle:${title}`
      ];

      for(let i=0;i<queries.length;i++){
        $("scanStatus").textContent = `Google Books: Suchvariante ${i+1}/${queries.length} …`;
        const result = await lookupGoogleBooks(queries[i], title, author);
        if(result && tokenScore(title, result.title) >= 0.40){
          fillBookData(result, "Google Books");
          return;
        }
      }

      $("scanStatus").textContent = "Suche zusätzlich bei Open Library …";
      const ol = await lookupOpenLibraryByTitle(title, author);
      if(ol && tokenScore(title, ol.title) >= 0.30){
        fillBookData(ol, "Open Library");
        return;
      }

      $("scanStatus").textContent =
        "Kein Treffer in den verbundenen externen Buchdatenbanken.";
    }

    function zxingResultText(result){
      if(!result) return "";
      try{
        if(typeof result.getText === "function") return result.getText() || "";
      }catch{}
      return result.text || result.rawValue || String(result || "");
    }

    async function startZxingSingleScan(){
      if(!window.ZXingBrowser?.BrowserMultiFormatReader){
        $("scanStatus").textContent =
          "Safari unterstützt den nativen Scanner nicht und der Fallback konnte nicht geladen werden. Prüfe deine Internetverbindung.";
        return;
      }

      try{
        scanHandlingResult = false;
        const reader = new ZXingBrowser.BrowserMultiFormatReader(undefined,{
          delayBetweenScanAttempts:350,
          delayBetweenScanSuccess:1000
        });

        $("video").style.display = "block";
        $("scanStatus").textContent = "Kamera wird gestartet …";

        zxingScanControls = await reader.decodeFromVideoDevice(
          undefined,
          $("video"),
          async (result)=>{
            if(!result || scanHandlingResult) return;

            const raw = zxingResultText(result);
            const value = raw.replace(/\D/g,"");

            if(!/^\d{10,13}$/.test(value)) return;

            scanHandlingResult = true;
            $("isbn").value = value;
            $("scanStatus").textContent = `ISBN ${value} erkannt ✓`;

            stopScan();
            await lookupISBN();
            scanHandlingResult = false;
          }
        );

        $("scanStatus").textContent = "Kamera aktiv. Halte den ISBN-Barcode ruhig ins Bild …";
      }catch(err){
        $("scanStatus").textContent =
          "Kamerazugriff nicht möglich. Erlaube den Kamerazugriff für diese Website und versuche es erneut.";
      }
    }

    async function startScan(){
      stopScan();

      if(!navigator.mediaDevices?.getUserMedia){
        $("scanStatus").textContent =
          "Kamera wird in diesem Browser nicht unterstützt. Bitte ISBN manuell eingeben.";
        return;
      }

      // Safari/iOS does not expose BarcodeDetector reliably.
      // Use it when available; otherwise fall back to ZXing.
      if(!("BarcodeDetector" in window)){
        $("scanStatus").textContent = "Safari erkannt – starte kompatiblen Scanner …";
        await startZxingSingleScan();
        return;
      }

      let detector;
      try{
        const formats = await BarcodeDetector.getSupportedFormats();
        const preferred = ["ean_13","ean_8","upc_a","upc_e"].filter(x=>formats.includes(x));
        detector = new BarcodeDetector({formats: preferred.length ? preferred : formats});
      }catch{
        $("scanStatus").textContent = "Nativer Scanner nicht verfügbar – starte kompatiblen Scanner …";
        await startZxingSingleScan();
        return;
      }

      try{
        currentStream = await navigator.mediaDevices.getUserMedia({
          video:{facingMode:{ideal:"environment"}, width:{ideal:1920}, height:{ideal:1080}},
          audio:false
        });
        $("video").srcObject = currentStream;
        $("video").style.display = "block";
        await $("video").play();
        $("scanStatus").textContent = "Halte den ISBN-Barcode ruhig ins Bild …";

        scanTimer = setInterval(async ()=>{
          try{
            const codes = await detector.detect($("video"));
            const hit = codes.find(c => /^\d{10,13}$/.test((c.rawValue||"").replace(/\D/g,"")));
            if(hit){
              const value = hit.rawValue.replace(/\D/g,"");
              $("isbn").value = value;
              $("scanStatus").textContent = `ISBN ${value} erkannt ✓`;
              stopScan();
              await lookupISBN();
            }
          }catch{}
        }, 500);
      }catch{
        // If native camera startup fails for detector reasons, try ZXing too.
        $("scanStatus").textContent = "Nativer Scan fehlgeschlagen – versuche kompatiblen Scanner …";
        await startZxingSingleScan();
      }
    }

    function stopScan(){
      if(scanTimer) clearInterval(scanTimer);
      scanTimer = null;

      try{
        if(zxingScanControls) zxingScanControls.stop();
      }catch{}
      zxingScanControls = null;

      if(currentStream){
        currentStream.getTracks().forEach(t=>t.stop());
        currentStream = null;
      }

      if($("video")){
        try{
          const stream = $("video").srcObject;
          if(stream?.getTracks) stream.getTracks().forEach(t=>t.stop());
        }catch{}
        $("video").style.display = "none";
        $("video").srcObject = null;
      }
    }

    $("bookForm").addEventListener("submit", e=>{
      e.preventDefault();
      const obj = {
        id: $("bookId").value || uid(),
        isbn: $("isbn").value.trim(),
        title: $("title").value.trim(),
        author: $("author").value.trim(),
        series: $("series").value.trim(),
        volume: $("volume").value.trim(),
        genre: $("genre").value.trim(),
        status: $("status").value,
        rating: Number($("rating").value || 0),
        favorite: $("favorite").value === "true",
        publishedYear: Number($("publishedYear").value || 0) || "",
        pages: Number($("pages").value || 0) || "",
        currentPage: Number($("currentPage").value || 0) || "",
        rereads: Number($("rereads").value || 0) || 0,
        location: $("location").value.trim(),
        tags: cleanTags($("tags").value),
        purchasePriority: $("purchasePriority").value,
        targetPrice: $("targetPrice").value.trim(),
        retailer: $("retailer").value.trim(),
        cover: $("cover").value.trim(),
        notes: $("notes").value.trim(),
        updatedAt: new Date().toISOString()
      };
      if(obj.pages && obj.currentPage >= obj.pages){
        obj.currentPage = obj.pages;
        obj.status = "read";
      }
      const ix = books.findIndex(b=>b.id===obj.id);
      if(ix>=0) books[ix]=obj; else books.unshift(obj);
      saveBooks();
      stopScan();
      $("editDialog").close();
    });

    $("deleteBtn").addEventListener("click", ()=>{
      const id = $("bookId").value;
      if(id && confirm("Dieses Buch wirklich löschen?")){
        books = books.filter(b=>b.id!==id);
        saveBooks();
        stopScan();
        $("editDialog").close();
      }
    });


    /* =====================================================
       V9.2 FINAL SERIES LOGIC
       - no external series checking
       - possession and reading status are separate
       - Band is only used for ordering/display
       ===================================================== */

    function volumeSortTuple(v){
      const s = String(v ?? "").trim().toLowerCase();
      if(!s) return [Number.POSITIVE_INFINITY];

      const nums = [...s.matchAll(/\d+(?:[.,]\d+)?/g)]
        .map(m=>Number(m[0].replace(",",".")))
        .filter(Number.isFinite);

      if(!nums.length) return [Number.POSITIVE_INFINITY];

      // "5 Teil 2" -> [5,2], "5.2" -> [5.2]
      return nums;
    }

    function compareVolumeLabels(a,b){
      const A = volumeSortTuple(a);
      const B = volumeSortTuple(b);
      const len = Math.max(A.length,B.length);
      for(let i=0;i<len;i++){
        const av = A[i] ?? 0;
        const bv = B[i] ?? 0;
        if(av !== bv) return av-bv;
      }
      return String(a||"").localeCompare(String(b||""),"de",{numeric:true,sensitivity:"base"});
    }

    function sortBooksSmart(arr){
      return [...arr].sort((a,b)=>{
        const sa=normalizeForSort(a.series||"");
        const sb=normalizeForSort(b.series||"");
        if(!!sa !== !!sb) return sa ? -1 : 1;
        if(sa !== sb) return sa.localeCompare(sb,"de");

        const vc = compareVolumeLabels(a.volume,b.volume);
        if(vc !== 0) return vc;

        const aa=normalizeForSort(a.author||"");
        const ab=normalizeForSort(b.author||"");
        if(aa !== ab) return aa.localeCompare(ab,"de");

        return normalizeForSort(a.title||"").localeCompare(
          normalizeForSort(b.title||""),"de"
        );
      });
    }

    function getSeriesGroups(){
      const groups={};

      // Wishlist books are not physically in the shelf and therefore
      // do not count toward series completeness.
      books.filter(b=>b.series && b.status!=="wishlist").forEach(b=>{
        const key=seriesKey(b.series);
        if(!groups[key]) groups[key]={name:b.series,books:[]};
        groups[key].books.push(b);
      });

      Object.values(groups).forEach(g=>g.books=sortBooksSmart(g.books));
      return groups;
    }

    function manualSeriesTotal(seriesName){
      const meta=loadJsonStorage(SERIES_META_KEY,{});
      const m=meta[seriesKey(seriesName)]||{};

      // Prefer new manualTotal. Preserve old manually stored V9 values.
      const direct=Number(m.manualTotal||0);
      if(direct>0) return direct;

      if(m.source==="manuell"){
        const legacy=Number(m.totalVolumes||0);
        if(legacy>0) return legacy;
      }

      return 0;
    }

    function isSeriesIgnored(seriesName){
      const meta=loadJsonStorage(SERIES_META_KEY,{});
      return !!meta[seriesKey(seriesName)]?.ignored;
    }

    function getManualSeriesInfo(g){
      const ownedBooks=g.books.filter(b=>b.status!=="wishlist");
      const owned=ownedBooks.length;
      const total=manualSeriesTotal(g.name);

      const read=ownedBooks.filter(b=>b.status==="read").length;
      const reading=ownedBooks.filter(b=>b.status==="reading").length;
      const unread=ownedBooks.filter(b=>b.status==="unread").length;

      let state="unknown";
      let stateClass="series-owned-unknown";
      let stateText="Gesamtzahl noch nicht festgelegt";
      let missing=0;

      if(total>0){
        if(owned===total){
          state="complete";
          stateClass="series-owned-complete";
          stateText="✓ Vollständig im Regal";
        }else if(owned<total){
          missing=total-owned;
          state="incomplete";
          stateClass="series-owned-incomplete";
          stateText=`Noch ${missing} ${missing===1 ? "Buch" : "Bücher"} fehlen im Regal`;
        }else{
          state="over";
          stateClass="series-owned-warning";
          stateText=`${owned} Bücher im Regal, aber Gesamtzahl ist ${total} – Gesamtzahl prüfen`;
        }
      }

      const shelfPct=total>0 ? Math.min(100,Math.round(owned/total*100)) : 100;
      const readPct=owned>0 ? Math.round(read/owned*100) : 0;

      return {
        ownedBooks,owned,total,read,reading,unread,
        missing,state,stateClass,stateText,shelfPct,readPct
      };
    }

    function qualifiedSeriesGroups(){
      return Object.values(getSeriesGroups())
        .filter(g=>{
          if(isSeriesIgnored(g.name)) return false;
          const total=manualSeriesTotal(g.name);

          // A real row needs at least 2 physical books, or a manually
          // configured total. This removes "Trading"/"Mindset"-style
          // accidental categories with no meaningful shelf collection.
          return g.books.length>=2 || total>0;
        })
        .sort((a,b)=>a.name.localeCompare(b.name,"de"));
    }

    function renderDashboard(){
      const ownedBooksList=books.filter(b=>b.status!=="wishlist");
      const read=ownedBooksList.filter(b=>b.status==="read").length;
      const reading=ownedBooksList.filter(b=>b.status==="reading").length;
      const unread=ownedBooksList.filter(b=>b.status==="unread").length;
      const wish=books.filter(b=>b.status==="wishlist").length;
      const fav=books.filter(b=>!!b.favorite).length;
      const rereads=ownedBooksList.reduce((s,b)=>s+Number(b.rereads||0),0);

      const groups=qualifiedSeriesGroups();
      const complete=groups.filter(g=>getManualSeriesInfo(g).state==="complete").length;
      const incomplete=groups.filter(g=>getManualSeriesInfo(g).state==="incomplete").length;
      const unknown=groups.filter(g=>getManualSeriesInfo(g).state==="unknown").length;
      const check=groups.filter(g=>getManualSeriesInfo(g).state==="over").length;

      const pct=ownedBooksList.length
        ? Math.round(read/ownedBooksList.length*100)
        : 0;

      $("dashboard").innerHTML=`
        <div class="dash-card"><div class="k">Bibliothek</div><div class="v">${books.length}</div><div class="s">${ownedBooksList.length} im Besitz · ${wish} Wunschliste</div></div>
        <div class="dash-card"><div class="k">Gelesen</div><div class="v">${pct}%</div><div class="s">${read} gelesen · ${reading} aktuell · ${unread} ungelesen</div></div>
        <div class="dash-card"><div class="k">Reihen</div><div class="v">${groups.length}</div><div class="s">${complete} vollständig · ${incomplete} unvollständig · ${unknown} ohne Gesamtzahl${check ? ` · ${check} prüfen` : ""}</div></div>
        <div class="dash-card"><div class="k">Favoriten</div><div class="v">${fav}</div><div class="s">deine Highlights</div></div>
        <div class="dash-card"><div class="k">Re-Reads</div><div class="v">${rereads}</div><div class="s">zusätzliche Lesedurchgänge</div></div>
        <div class="dash-card"><div class="k">Offen</div><div class="v">${Math.max(0,ownedBooksList.length-read)}</div><div class="s">ungelesen oder aktuell</div></div>
      `;
    }

    function renderSeriesInsights(){
      const groups=qualifiedSeriesGroups();

      if(!groups.length){
        $("seriesInsights").innerHTML=
          `<div class="empty">Noch keine manuell verwaltbare Buchreihe vorhanden.</div>`;
        return;
      }

      $("seriesInsights").innerHTML=groups.map(g=>{
        const info=getManualSeriesInfo(g);
        const encoded=encodeURIComponent(g.name);

        const countText=info.total
          ? `${info.owned} / ${info.total} Bücher im Regal`
          : `${info.owned} Bücher im Regal`;

        const readParts=[`${info.read} / ${info.owned} gelesen`];
        if(info.reading) readParts.push(`${info.reading} aktuell`);
        if(info.unread) readParts.push(`${info.unread} ungelesen`);

        return `
          <div class="series-card"
               onclick="openSeriesDetails(decodeURIComponent('${encoded}'))">
            <h3>${esc(g.name)}</h3>
            <div class="meta">${countText}</div>

            <div class="series-progress">
              <span style="width:${info.shelfPct}%"></span>
            </div>

            <div class="${info.stateClass}" style="font-size:11px;font-weight:800;margin-top:6px">
              ${esc(info.stateText)}
            </div>

            <div class="series-read-row">
              <div class="series-read-text">
                <span>${esc(readParts.join(" · "))}</span>
                <span>${info.readPct}%</span>
              </div>
              <div class="series-read-bar">
                <span style="width:${info.readPct}%"></span>
              </div>
            </div>
          </div>`;
      }).join("");
    }

    function setSeriesTotal(seriesName,total){
      const meta=loadJsonStorage(SERIES_META_KEY,{});
      const key=seriesKey(seriesName);
      const n=Math.max(0,Number(total||0));

      meta[key]={
        ...(meta[key]||{}),
        manualTotal:n,
        totalVolumes:n,
        source:"manuell"
      };

      // Old external series information is deliberately ignored/cleared.
      delete meta[key].remoteVolumes;
      delete meta[key].remoteTitles;
      delete meta[key].externalConfidence;
      delete meta[key].checkedAt;

      saveJsonStorage(SERIES_META_KEY,meta);
      renderDashboard();
      renderSeriesInsights();
      openSeriesDetails(seriesName,true);
    }

    function setSeriesIgnored(seriesName,ignored){
      const meta=loadJsonStorage(SERIES_META_KEY,{});
      const key=seriesKey(seriesName);
      meta[key]={...(meta[key]||{}),ignored:!!ignored};
      saveJsonStorage(SERIES_META_KEY,meta);

      renderDashboard();
      renderSeriesInsights();

      if($("seriesDialog").open) $("seriesDialog").close();
    }

    function openSeriesDetails(seriesName,refreshOnly=false){
      const g=getSeriesGroups()[seriesKey(seriesName)];
      if(!g) return;

      const info=getManualSeriesInfo(g);
      const encoded=encodeURIComponent(seriesName);

      const bookCards=info.ownedBooks.map((b,index)=>{
        const progress=readingPercent(b);
        const band=String(b.volume||"").trim();

        return `
          <div class="series-volume">
            <div class="num">
              ${band ? `Band ${esc(band)}` : `Buch ${index+1}`}
              · ${esc(statusLabel(b.status))}
            </div>
            <div class="ttl">${esc(b.title)}</div>
            <div class="sub">
              ${b.status==="read"
                ? "✓ gelesen"
                : b.status==="reading"
                  ? `Lese ich gerade${progress ? ` · ${progress}%` : ""}`
                  : "noch ungelesen"}
            </div>
          </div>`;
      }).join("");

      const missingText=info.total && info.owned<info.total
        ? `<div class="manual-series-note">
             Dir fehlen noch <strong>${info.total-info.owned}</strong>
             ${info.total-info.owned===1 ? "Buch" : "Bücher"} dieser von dir definierten Reihe.
             Welche Bände das sind, bestimmst du selbst über das Feld „Band“ bei den Büchern.
           </div>`
        : "";

      $("seriesDetailsBody").innerHTML=`
        <h3 style="font-family:Georgia,serif;font-size:26px;margin:0">${esc(seriesName)}</h3>

        <p style="color:var(--muted);margin:6px 0 0">
          ${info.owned} Bücher im Regal · ${info.read} gelesen ·
          ${info.reading} aktuell · ${info.unread} ungelesen
        </p>

        <div class="${info.stateClass}" style="font-size:13px;font-weight:900;margin-top:10px">
          ${esc(info.stateText)}
        </div>

        <div class="series-config">
          <div class="field">
            <label>Wie viele Bücher/Bände gehören für dich insgesamt zu dieser Reihe?</label>
            <input id="seriesTotalOverride"
                   type="number"
                   min="0"
                   value="${info.total||""}"
                   placeholder="z. B. 8">
          </div>
          <div class="field">
            <label>Hinweis</label>
            <div style="padding-top:9px;color:var(--muted);font-size:11px;line-height:1.4">
              Diese Zahl wird nur von dir festgelegt. Externe Datenbanken verändern sie nicht.
            </div>
          </div>
        </div>

        <div class="modal-actions" style="justify-content:flex-start">
          <button class="btn primary" type="button" data-world="${esc(seriesName)}"
                  onclick="window.Worlds.open(this.dataset.world)">Welt öffnen</button>
          <button class="btn secondary" type="button"
                  onclick="setSeriesTotal(decodeURIComponent('${encoded}'),$('seriesTotalOverride').value)">
            Gesamtzahl speichern
          </button>
          <button class="btn secondary" type="button"
                  onclick="setSeriesIgnored(decodeURIComponent('${encoded}'),true)">
            Nicht als Reihe behandeln
          </button>
          <button class="btn secondary" type="button"
                  onclick="window.Worldbuilding.open({series:decodeURIComponent('${encoded}')})">
            🜁 Reihen-Chronik öffnen
          </button>
          <button class="btn secondary" type="button"
                  onclick="window.CharacterNetwork.open({series:decodeURIComponent('${encoded}')})">
            ♞ Charakter-Netz öffnen
          </button>
          <button class="btn secondary" type="button"
                  onclick="window.WorldTimeline.open({series:decodeURIComponent('${encoded}')})">
            ⌛ Ereignis-Chronik öffnen
          </button>
        </div>

        ${missingText}

        <div class="series-detail-grid">${bookCards}</div>
      `;

      if(!refreshOnly && !$("seriesDialog").open){
        $("seriesDialog").showModal();
      }
    }






    /* =====================================================
       VERSION 10 - COMFORT FEATURES
       ===================================================== */

    let quickStream = null;
    let quickTimer = null;
    let quickDetector = null;
    let quickZxingControls = null;
    let quickZxingReader = null;
    let quickBusy = false;
    let quickLastIsbn = "";
    let quickLastAt = 0;

    function downloadBlob(content,type,filename){
      const blob = content instanceof Blob ? content : new Blob([content],{type});
      const a=document.createElement("a");
      a.href=URL.createObjectURL(blob);
      a.download=filename;
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }

    async function exportJsonBackup(){
      let backup;
      try{backup=await WorldDesign.completeBackup()}
      catch(err){alert(err.message||"Weltenbilder konnten nicht gesichert werden.");return}
      downloadBlob(JSON.stringify(backup,null,2),"application/json",`mein-buecherregal-backup-${backup.exportedAt.slice(0,10)}.json`);
      setBackupState(backup.exportedAt);
    }

    function csvCell(v){
      const s=Array.isArray(v) ? v.join(", ") : String(v ?? "");
      return `"${s.replace(/"/g,'""')}"`;
    }

    function exportCsv(){
      const headers=[
        "Titel","Autor","Reihe","Band","Status","Bewertung","ISBN","Genre",
        "Erscheinungsjahr","Seiten","Aktuelle Seite","Re-Reads","Standort",
        "Tags","Favorit","Kaufpriorität","Wunschpreis","Händler"
      ];

      const rows=sortBooksSmart(books).map(b=>[
        b.title,b.author,b.series,b.volume,statusLabel(b.status),b.rating||"",
        b.isbn,b.genre,b.publishedYear,b.pages,b.currentPage,b.rereads||0,
        b.location,b.tags||[],b.favorite?"Ja":"Nein",b.purchasePriority||"",
        b.targetPrice||"",b.retailer||""
      ]);

      const csv="\ufeff"+[headers,...rows].map(r=>r.map(csvCell).join(";")).join("\r\n");
      downloadBlob(csv,"text/csv;charset=utf-8",`mein-buecherregal-${new Date().toISOString().slice(0,10)}.csv`);
    }

    function printLibrary(){
      const rows=sortBooksSmart(books).filter(b=>b.status!=="wishlist");
      const w=window.open("","_blank");
      if(!w){
        alert("Der Browser hat das Druckfenster blockiert.");
        return;
      }

      const grouped={};
      rows.forEach(b=>{
        const key=b.series||"Ohne Reihe";
        (grouped[key] ||= []).push(b);
      });

      const body=Object.entries(grouped).map(([series,arr])=>`
        <section>
          <h2>${esc(series)}</h2>
          <table>
            <thead><tr><th>Band</th><th>Titel</th><th>Autor</th><th>Status</th><th>Bewertung</th><th>Standort</th></tr></thead>
            <tbody>
              ${arr.map(b=>`
                <tr>
                  <td>${esc(b.volume||"")}</td>
                  <td>${esc(b.title||"")}</td>
                  <td>${esc(b.author||"")}</td>
                  <td>${esc(statusLabel(b.status))}</td>
                  <td>${b.rating ? "★".repeat(Number(b.rating)) : ""}</td>
                  <td>${esc(b.location||"")}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </section>`).join("");

      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Mein Bücherregal</title>
        <style>
          body{font-family:Arial,sans-serif;color:#111;margin:28px}
          h1{font-size:28px}h2{font-size:18px;margin-top:28px;border-bottom:1px solid #aaa;padding-bottom:5px}
          .meta{color:#555;margin-bottom:20px}
          table{width:100%;border-collapse:collapse;font-size:11px}
          th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}
          th{background:#f4f4f4}
          @media print{body{margin:10mm}section{break-inside:avoid}}
        
    @media(max-width:700px){
      /* V15.6 mobile shelf cleanup */
      .shelf{padding:92px 12px 28px !important;}
      .shelf-plaque{top:12px; width:calc(100% - 104px); min-width:0; max-width:none; padding:8px 10px 7px;}
      .plaque-title{font-size:13px;}
      .plaque-sub{font-size:8px; letter-spacing:.09em;}
      .shelf-decor-item{width:46px; height:70px;}
      .shelf-decor-left{top:20px; left:12px;}
      .shelf-decor-right{top:20px; right:12px;}
      .shelf-decor-center{display:none !important;}
      .books{grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px 12px; padding-top:6px;}
      .book{min-width:0;}
      .shelf-support{top:16px; bottom:16px;}
      .shelf-decor-center:hover{transform:none;}
    }

</style></head><body>
        <h1>Mein Bücherregal</h1>
        <div class="meta">${rows.length} Bücher · erstellt am ${new Date().toLocaleDateString("de-CH")}</div>
        ${body}
        <script>window.onload=()=>window.print();<\/script>
        </body></html>`);
      w.document.close();
    }

    async function compressCoverImage(file){
      return new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onerror=reject;
        reader.onload=()=>{
          const img=new Image();
          img.onerror=reject;
          img.onload=()=>{
            const maxW=700,maxH=1050;
            const scale=Math.min(1,maxW/img.width,maxH/img.height);
            const w=Math.max(1,Math.round(img.width*scale));
            const h=Math.max(1,Math.round(img.height*scale));
            const canvas=document.createElement("canvas");
            canvas.width=w;canvas.height=h;
            const ctx=canvas.getContext("2d");
            ctx.drawImage(img,0,0,w,h);

            let quality=.82;
            let data=canvas.toDataURL("image/jpeg",quality);

            // Keep localStorage usage under control for occasional manual covers.
            while(data.length>300000 && quality>.48){
              quality-=.08;
              data=canvas.toDataURL("image/jpeg",quality);
            }
            resolve(data);
          };
          img.src=reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    function findDuplicateByIsbn(isbn){
      const clean=String(isbn||"").replace(/[^0-9Xx]/g,"");
      if(!clean) return null;
      return books.find(b=>String(b.isbn||"").replace(/[^0-9Xx]/g,"")===clean) || null;
    }

    async function lookupBookForQuickScan(isbn){
      let result=null;

      const external=await lookupViaBookApi({isbn});
      if(external?.book) return {book:external.book,source:external.source||"externer Katalog"};

      const ol=await lookupOpenLibraryByISBN(isbn);
      if(ol) return {book:ol,source:"Open Library"};

      const gb=await lookupGoogleBooks(`isbn:${isbn}`);
      if(gb) return {book:gb,source:"Google Books"};

      return null;
    }

    function addQuickLog(book,state,message){
      const box=$("quickScanLog");
      const cover=book?.cover
        ? `<img src="${esc(book.cover)}" alt="">`
        : `<div class="quick-log-cover">kein Cover</div>`;

      box.insertAdjacentHTML("afterbegin",`
        <div class="quick-log-item">
          ${cover}
          <div>
            <div class="quick-log-title">${esc(book?.title||"Unbekanntes Buch")}</div>
            <div class="quick-log-meta">${esc(book?.author||"")}${book?.isbn ? ` · ${esc(book.isbn)}` : ""}</div>
          </div>
          <div class="quick-log-state ${state}">${esc(message)}</div>
        </div>`);
    }

    async function processQuickIsbn(rawIsbn){
      const isbn=String(rawIsbn||"").replace(/[^0-9Xx]/g,"");
      if(!isbn || isbn.length<10 || quickBusy) return;

      const now=Date.now();
      if(isbn===quickLastIsbn && now-quickLastAt<4000) return;
      quickLastIsbn=isbn;quickLastAt=now;
      quickBusy=true;
      $("quickScanStatus").textContent=`Suche ISBN ${isbn} …`;

      try{
        const duplicate=findDuplicateByIsbn(isbn);
        if(duplicate){
          addQuickLog(duplicate,"duplicate","Schon vorhanden");
          $("quickScanStatus").textContent="Bereit für das nächste Buch.";
          return;
        }

        const result=await lookupBookForQuickScan(isbn);
        if(!result?.book){
          addQuickLog({title:`ISBN ${isbn}`,isbn},"error","Nicht gefunden");
          $("quickScanStatus").textContent="Nicht gefunden. Nächstes Buch scannen oder später manuell anlegen.";
          return;
        }

        const b=result.book;
        const obj={
          id:uid(),
          isbn:isbn,
          title:b.title||`ISBN ${isbn}`,
          author:b.author||"",
          series:b.series||"",
          volume:b.volume||"",
          genre:b.genre||"",
          status:$("quickStatus").value,
          rating:0,
          favorite:false,
          publishedYear:b.publishedYear||"",
          pages:b.pages||"",
          currentPage:"",
          rereads:0,
          location:$("quickLocation").value.trim(),
          tags:[],
          purchasePriority:"",
          targetPrice:"",
          retailer:"",
          cover:b.cover||"",
          notes:"",
          updatedAt:new Date().toISOString()
        };

        books.unshift(obj);
        saveBooks();
        addQuickLog(obj,"ok",`Gespeichert · ${result.source}`);
        $("quickScanStatus").textContent="Gespeichert ✓ Bereit für das nächste Buch.";
      }catch(err){
        addQuickLog({title:`ISBN ${isbn}`,isbn},"error","Fehler");
        $("quickScanStatus").textContent="Fehler bei der Suche. Du kannst weiterscannen.";
      }finally{
        quickBusy=false;
        $("quickIsbn").value="";
      }
    }

    async function startZxingQuickScan(){
      if(!window.ZXingBrowser?.BrowserMultiFormatReader){
        $("quickScanStatus").textContent =
          "Safari unterstützt den nativen Scanner nicht und der kompatible Scanner konnte nicht geladen werden. Prüfe deine Internetverbindung.";
        return;
      }

      try{
        quickZxingReader = new ZXingBrowser.BrowserMultiFormatReader(undefined,{
          delayBetweenScanAttempts:350,
          delayBetweenScanSuccess:1200
        });

        $("quickVideo").style.display = "block";
        $("quickScanStatus").textContent = "Kamera wird gestartet …";

        quickZxingControls = await quickZxingReader.decodeFromVideoDevice(
          undefined,
          $("quickVideo"),
          (result)=>{
            if(!result || quickBusy) return;
            const raw = zxingResultText(result);
            const isbn = raw.replace(/\D/g,"");
            if(/^\d{10,13}$/.test(isbn)){
              processQuickIsbn(isbn);
            }
          }
        );

        $("quickScanStatus").textContent =
          "Kamera aktiv ✓ Halte einen ISBN-Barcode ins Bild. Nach dem Speichern direkt das nächste Buch scannen.";
      }catch(err){
        $("quickScanStatus").textContent =
          "Kamerazugriff nicht möglich. Erlaube Safari den Kamerazugriff für diese Website.";
      }
    }

    async function startQuickScan(){
      stopQuickScan();

      if(!navigator.mediaDevices?.getUserMedia){
        $("quickScanStatus").textContent =
          "Kamera wird nicht unterstützt. Nutze die manuelle ISBN-Eingabe.";
        return;
      }

      // iPhone/Safari: use ZXing because BarcodeDetector is not normally available.
      if(!("BarcodeDetector" in window)){
        $("quickScanStatus").textContent = "Safari erkannt – starte kompatiblen Schnellscanner …";
        await startZxingQuickScan();
        return;
      }

      try{
        const formats=await BarcodeDetector.getSupportedFormats();
        const preferred=["ean_13","ean_8","upc_a","upc_e"].filter(x=>formats.includes(x));
        quickDetector=new BarcodeDetector({formats:preferred.length?preferred:formats});

        quickStream=await navigator.mediaDevices.getUserMedia({
          video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},
          audio:false
        });

        $("quickVideo").srcObject=quickStream;
        $("quickVideo").style.display="block";
        await $("quickVideo").play();
        $("quickScanStatus").textContent="Kamera aktiv. Barcode ins Bild halten.";

        quickTimer=setInterval(async()=>{
          if(quickBusy) return;
          try{
            const codes=await quickDetector.detect($("quickVideo"));
            const hit=codes.find(c=>/^\d{10,13}$/.test((c.rawValue||"").replace(/\D/g,"")));
            if(hit) processQuickIsbn(hit.rawValue);
          }catch{}
        },650);
      }catch{
        $("quickScanStatus").textContent =
          "Nativer Scanner nicht verfügbar – starte kompatiblen Schnellscanner …";
        await startZxingQuickScan();
      }
    }

    function stopQuickScan(){
      if(quickTimer) clearInterval(quickTimer);
      quickTimer=null;
      quickDetector=null;

      try{
        if(quickZxingControls) quickZxingControls.stop();
      }catch{}
      quickZxingControls=null;
      quickZxingReader=null;

      if(quickStream){
        quickStream.getTracks().forEach(t=>t.stop());
        quickStream=null;
      }

      if($("quickVideo")){
        try{
          const stream=$("quickVideo").srcObject;
          if(stream?.getTracks) stream.getTracks().forEach(t=>t.stop());
        }catch{}
        $("quickVideo").srcObject=null;
        $("quickVideo").style.display="none";
      }
    }

    function randomUnreadBook(){
      const candidates=books.filter(b=>b.status==="unread");
      const body=$("randomBookBody");

      if(!candidates.length){
        body.innerHTML=`<div class="random-empty">Du hast aktuell kein ungelesenes Buch im Regal. Luxusproblem. 😄</div>`;
        return;
      }

      const b=candidates[Math.floor(Math.random()*candidates.length)];
      body.innerHTML=`
        <div class="random-pick">
          <div>
            ${b.cover
              ? `<img src="${esc(b.cover)}" alt="">`
              : `<div class="cover"><div class="fallback">${esc(b.title)}</div></div>`}
          </div>
          <div>
            <div style="color:var(--gold);font-size:11px;font-weight:900;margin-bottom:8px">DEIN NÄCHSTES BUCH</div>
            <h3>${esc(b.title)}</h3>
            <div style="color:var(--muted);margin-top:7px">${esc(b.author||"")}</div>
            ${b.series ? `<div class="pillrow"><span class="pill">${esc(b.series)}${b.volume ? ` · Band ${esc(b.volume)}` : ""}</span></div>` : ""}
            ${b.genre ? `<div class="tag-list"><span class="tag-chip">${esc(b.genre)}</span></div>` : ""}
            <div class="modal-actions" style="justify-content:flex-start">
              <button class="btn primary" onclick="$('randomDialog').close();openDetails('${b.id}')">Buch öffnen</button>
            </div>
          </div>
        </div>`;
    }

    function priorityOrder(v){
      return ({high:0,medium:1,low:2,"":3})[v] ?? 3;
    }

    function priorityLabel(v){
      return ({high:"Hohe Priorität",medium:"Mittlere Priorität",low:"Niedrige Priorität"})[v] || "Keine Priorität";
    }

    function renderWishlist(){
      const items=books.filter(b=>b.status==="wishlist").sort((a,b)=>{
        const pc=priorityOrder(a.purchasePriority)-priorityOrder(b.purchasePriority);
        if(pc!==0) return pc;
        return normalizeForSort(a.title).localeCompare(normalizeForSort(b.title),"de");
      });

      if(!items.length){
        $("wishlistBody").innerHTML=`<div class="random-empty">Deine Wunschliste ist leer.</div>`;
        return;
      }

      $("wishlistBody").innerHTML=`
        <div class="wishlist-list">
          ${items.map(b=>`
            <div class="wishlist-item">
              ${b.cover
                ? `<img src="${esc(b.cover)}" alt="">`
                : `<div class="wishlist-cover">kein Cover</div>`}
              <div>
                <div class="wishlist-title">${esc(b.title)}</div>
                <div class="wishlist-meta">${esc(b.author||"")}${b.series ? ` · ${esc(b.series)}${b.volume ? ` Band ${esc(b.volume)}` : ""}` : ""}</div>
                <span class="priority ${esc(b.purchasePriority||"")}">${esc(priorityLabel(b.purchasePriority||""))}</span>
                ${b.targetPrice ? `<div class="wishlist-meta">Wunschpreis: ${esc(b.targetPrice)}</div>` : ""}
                ${b.retailer ? `<div class="wishlist-meta">Händler: ${esc(b.retailer)}</div>` : ""}
              </div>
              <div>
                <button class="mini-btn" onclick="$('wishlistDialog').close();openEdit('${b.id}')">Bearbeiten</button>
              </div>
            </div>`).join("")}
        </div>`;
    }

    // More robust save: local cover photos can make localStorage larger.
    function saveBooks(){
      try{
        localStorage.setItem(STORAGE_KEY,JSON.stringify(books));
      }catch(err){
        alert("Der lokale Speicher ist voll. Exportiere zuerst ein Backup oder entferne einige lokal fotografierte Cover.");
        throw err;
      }
      markLibraryChanged();
      applyViewToggleUi();
      render();
    }



    /* =====================================================
       VERSION 11 - COMFORT + EPIC VISUALS
       ===================================================== */

    function getTheme(){
      return localStorage.getItem(THEME_KEY) || "library";
    }

    function getDensity(){
      return localStorage.getItem(DENSITY_KEY) || "comfort";
    }

    function ambientEnabled(){
      const raw = localStorage.getItem(AMBIENT_KEY);
      return raw === null ? true : raw === "1";
    }

    function themeColorFor(theme){
      return ({
        library:"#1f1a17",
        midnight:"#121827",
        emerald:"#15211a",
        crimson:"#231516"
      })[theme] || "#1f1a17";
    }

    function applyThemeUi(){
      const theme = getTheme();
      const density = getDensity();
      const ambient = ambientEnabled();

      document.body.classList.remove("theme-library","theme-midnight","theme-emerald","theme-crimson");
      document.body.classList.add(`theme-${theme}`);
      document.body.classList.toggle("density-compact", density === "compact");
      document.body.classList.toggle("density-comfort", density !== "compact");
      document.body.classList.toggle("ambient-on", ambient);

    document.querySelectorAll("#themeToggle [data-theme]").forEach(btn=>{
        btn.classList.toggle("active", btn.dataset.theme === theme);
      });
      document.querySelectorAll("#densityToggle [data-density]").forEach(btn=>{
        btn.classList.toggle("active", btn.dataset.density === density);
      });

      if($("ambientToggle")) $("ambientToggle").checked = ambient;

      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if(themeMeta) themeMeta.setAttribute("content", themeColorFor(theme));
    }

    function overviewCollapsed(){
      return localStorage.getItem(OVERVIEW_COLLAPSED_KEY) !== "0";
    }

    function applyOverviewUi(){
      const shell = document.querySelector(".overview-shell");
      const btn = $("overviewToggleBtn");
      if(!shell || !btn) return;

      const collapsed = overviewCollapsed();
      shell.classList.toggle("collapsed", collapsed);
      btn.setAttribute("aria-expanded", String(!collapsed));
      const content=$("overviewContent");
      if(content) content.inert=collapsed;
      btn.textContent = collapsed ? "Überblick ▾" : "Schliessen ▴";
    }

    function toggleOverview(){
      localStorage.setItem(OVERVIEW_COLLAPSED_KEY, overviewCollapsed() ? "0" : "1");
      applyOverviewUi();
    }

    function spotlightCardHtml(kind, book, metaHtml="", actionHtml=""){
      const cover = book?.cover
        ? `<div class="spotlight-cover"><img src="${esc(book.cover)}" alt=""></div>`
        : `<div class="spotlight-cover"><div class="spotlight-fallback">${esc(book?.title || "Noch nichts hier")}</div></div>`;

      const title = book?.title || (kind === "reading" ? "Du liest gerade nichts" : kind === "next" ? "Kein ungelesenes Buch gefunden" : "Noch kein Lieblingsstück");
      const author = book?.author ? `<div class="spotlight-meta">${esc(book.author)}</div>` : ``;

      const overline = ({
        reading:"Aktuelles Kapitel",
        next:"Nächstes Abenteuer",
        favorite:"Lieblingsstück"
      })[kind] || "Spotlight";

      return `
        <div class="spotlight-card reveal-in">
          ${cover}
          <div>
            <div class="spotlight-overline">${overline}</div>
            <h3 class="spotlight-title">${esc(title)}</h3>
            ${author}
            ${metaHtml ? `<div class="spotlight-meta">${metaHtml}</div>` : ``}
            ${actionHtml ? `<div class="spotlight-actions">${actionHtml}</div>` : ``}
          </div>
        </div>`;
    }

    function renderFeaturedStrip(){
      const container = $("featuredStrip");
      if(!container) return;

      const reading = books.find(b=>b.status==="reading") || null;
      $("totals").textContent = books.filter(b=>b.status!=="wishlist").length + " im Regal · " + books.filter(b=>b.status==="read").length + " gelesen";
      const now = $("readingNow");
      now.hidden = !reading;
      const jacket = $("readingCover");
      jacket.hidden = true;
      if(reading?.cover){
        jacket.onerror = () => { jacket.hidden = true; };
        jacket.src = reading.cover;
        jacket.hidden = false;
      }else jacket.removeAttribute("src");
      if(reading){
        now.querySelector("h2").textContent = reading.title;
        now.querySelector("span").textContent = [reading.author, reading.pages ? "Seite " + (reading.currentPage||0) + " von " + reading.pages : ""].filter(Boolean).join(" · ");
        now.style.setProperty("--progress", readingPercent(reading)+"%");
        $("continueBook").onclick = ()=>window.ReadingSessions.open(reading.id);
      }
      const unread = sortBooksSmart(books.filter(b=>b.status==="unread"))[0] || null;
      const favorite = books.find(b=>b.favorite) || sortBooksSmart(books.filter(b=>b.status==="read" && Number(b.rating||0)>=4))[0] || null;

      const readingProgress = reading
        ? (reading.pages && reading.currentPage
            ? `${reading.currentPage} / ${reading.pages} Seiten · ${readingPercent(reading)}%`
            : `Status: ${statusLabel(reading.status)}`)
        : `Nutze „Buch hinzufügen“ oder ändere ein Buch auf „Lese ich gerade“.`;

      const nextMeta = unread
        ? `${unread.series ? `${esc(unread.series)}${unread.volume ? ` · Band ${esc(unread.volume)}` : ""} · ` : ""}${unread.genre ? `${esc(unread.genre)} · ` : ""}bereit zum Start`
        : `Alle Bücher sind gelesen oder aktuell in Bearbeitung.`;

      const favMeta = favorite
        ? `${favorite.series ? `${esc(favorite.series)}${favorite.volume ? ` · Band ${esc(favorite.volume)}` : ""} · ` : ""}${favorite.rating ? "★".repeat(Number(favorite.rating)) : "ohne Bewertung"}`
        : `Markiere Bücher als Favorit oder gib eine starke Bewertung ab.`;

      container.innerHTML = [
        spotlightCardHtml(
          "reading",
          reading,
          readingProgress,
          reading
            ? `<button class="spotlight-mini" onclick="openDetails('${reading.id}')">Buch öffnen</button>`
            : `<button class="spotlight-mini" onclick="openNew()">Buch auswählen</button>`
        ),
        spotlightCardHtml(
          "next",
          unread,
          nextMeta,
          unread
            ? `<button class="spotlight-mini" onclick="openDetails('${unread.id}')">Ansehen</button>
               <button class="spotlight-mini" onclick="randomUnreadBook();$('randomDialog').showModal()">Zufällig wählen</button>`
            : `<button class="spotlight-mini" onclick="$('wishlistDialog').showModal();renderWishlist()">Wunschliste öffnen</button>`
        ),
        spotlightCardHtml(
          "favorite",
          favorite,
          favMeta,
          favorite
            ? `<button class="spotlight-mini" onclick="openDetails('${favorite.id}')">Buch öffnen</button>`
            : `<button class="spotlight-mini" onclick="$('filter').value='read';render()">Gelesene Bücher ansehen</button>`
        )
      ].join("");
    }

    function applyRevealAnimations(){
      [
        ...document.querySelectorAll(".dash-card"),
        ...document.querySelectorAll(".series-card"),
        ...document.querySelectorAll(".shelf"),
        ...document.querySelectorAll(".book")
      ].forEach((el, idx)=>{
        el.style.setProperty("--i", String(idx % 14));
        el.classList.add("reveal-in");
      });
    }

    function updateCinematicParallax(){
      // Keep the wood stationary while swiping through a large library.
      if(window.matchMedia("(max-width: 940px)").matches) return;
      if(!ambientEnabled() || window.matchMedia("(prefers-reduced-motion: reduce)").matches){
        document.querySelectorAll(".shelf").forEach(el=>el.style.backgroundPosition="");
        for(const selector of [".lamp-left",".lamp-right",".deco-left",".deco-right",".glyph-one",".glyph-two"]){
          const el=document.querySelector(selector);
          if(el) el.style.transform="";
        }
        return;
      }
      const y = window.scrollY || window.pageYOffset || 0;

      document.querySelectorAll(".shelf").forEach((el, idx)=>{
        const drift = ((y * 0.035) + (idx * 5)) % 36;
        el.style.backgroundPosition = `${drift}px 0px, 0 0, 0 0`;
      });

      const lampLeft = document.querySelector(".lamp-left");
      const lampRight = document.querySelector(".lamp-right");
      const decoLeft = document.querySelector(".deco-left");
      const decoRight = document.querySelector(".deco-right");
      const glyphOne = document.querySelector(".glyph-one");
      const glyphTwo = document.querySelector(".glyph-two");

      if(lampLeft) lampLeft.style.transform = `translate3d(0, ${Math.min(24, y * 0.03)}px, 0)`;
      if(lampRight) lampRight.style.transform = `translate3d(0, ${Math.min(28, y * 0.025)}px, 0)`;
      if(decoLeft) decoLeft.style.transform = `translate3d(0, ${Math.min(18, y * -0.012)}px, 0)`;
      if(decoRight) decoRight.style.transform = `translate3d(0, ${Math.min(20, y * -0.015)}px, 0) scaleX(-1)`;
      if(glyphOne) glyphOne.style.transform = `translate3d(0, ${Math.min(40, y * 0.018)}px, 0) rotate(${y * 0.01}deg)`;
      if(glyphTwo) glyphTwo.style.transform = `translate3d(0, ${Math.min(46, y * 0.014)}px, 0) rotate(${y * -0.008}deg)`;
    }

    function initCinematicParallax(){
      if(window.__bookshelfParallaxInit) return;
      window.__bookshelfParallaxInit = true;

      let ticking = false;
      const onScroll = ()=>{
        if(ticking) return;
        ticking = true;
        requestAnimationFrame(()=>{
          updateCinematicParallax();
          ticking = false;
        });
      };

      window.addEventListener("scroll", onScroll, {passive:true});
      window.addEventListener("resize", onScroll);
      onScroll();
    }





    /* =====================================================
       V12 — isolated presentation mode, no library writes
       ===================================================== */
    const LIBRARY_LIGHT_KEY="my_bookshelf_library_light_v1";
    let immersiveActive=false;
    let immersiveView="covers";
    let immersivePrevious=null;
    let immersiveShelfIndex=0;
    let immersiveOwnsFullscreen=false;
    let immersiveScrollTick=false;
    let immersiveNavigationLockUntil=0;
    const immersiveReducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");

    const __normalCurrentViewMode=currentViewMode;
    currentViewMode=function(){
      return immersiveActive ? immersiveView : __normalCurrentViewMode();
    };

    const __normalApplyViewToggleUi=applyViewToggleUi;
    applyViewToggleUi=function(){
      __normalApplyViewToggleUi();
      document.querySelectorAll("[data-library-view]").forEach(btn=>{
        btn.setAttribute("aria-pressed",String(btn.dataset.libraryView===currentViewMode()));
      });
    };

    function libraryModeShelves(){
      return [...document.querySelectorAll("#library > .shelf")];
    }

    function libraryModeAnnouncement(message){
      $("libraryModeStatus").textContent=message;
    }

    function libraryModeMeasure(){
      if(!immersiveActive) return;
      const bar=$("libraryModeBar");
      document.documentElement.style.setProperty("--library-bar-height",`${bar.getBoundingClientRect().height+20}px`);
    }

    function libraryModeUpdateNavigation(){
      const shelves=libraryModeShelves();
      const select=$("libraryModeShelf");
      const oldValue=select.value;
      select.replaceChildren();

      if(!shelves.length){
        select.add(new Option("Keine Regale vorhanden",""));
        select.disabled=true;
        $("libraryModePrev").disabled=true;
        $("libraryModeNext").disabled=true;
        return;
      }

      shelves.forEach((shelf,index)=>{
        const name=shelf.querySelector(".plaque-title")?.textContent?.trim() ||
                   shelf.querySelector(".shelf-title")?.textContent?.trim() ||
                   `Regal ${index+1}`;
        select.add(new Option(`${index+1}. ${name}`,String(index)));
      });
      immersiveShelfIndex=Math.min(Math.max(0,immersiveShelfIndex),shelves.length-1);
      select.value=String(immersiveShelfIndex);
      select.disabled=false;
      $("libraryModePrev").disabled=immersiveShelfIndex===0;
      $("libraryModeNext").disabled=immersiveShelfIndex===shelves.length-1;
    }

    function libraryModeUpdateCurrentShelf(){
      if(!immersiveActive) return;
      if(performance.now()<immersiveNavigationLockUntil) return;
      const shelves=libraryModeShelves();
      if(!shelves.length) return;

      const top=$("libraryModeBar").getBoundingClientRect().height+18;
      let best=0;
      for(let i=0;i<shelves.length;i++){
        if(shelves[i].getBoundingClientRect().top<=top+8) best=i;
      }
      const bottomGap=document.documentElement.scrollHeight-(window.scrollY+window.innerHeight);
      if(window.scrollY>10 && bottomGap<5) best=shelves.length-1;
      if(best!==immersiveShelfIndex){
        immersiveShelfIndex=best;
        $("libraryModeShelf").value=String(best);
        $("libraryModePrev").disabled=best===0;
        $("libraryModeNext").disabled=best===shelves.length-1;
      }
    }

    function libraryModeGoTo(index){
      const shelves=libraryModeShelves();
      if(!shelves.length) return;
      immersiveShelfIndex=Math.min(Math.max(0,index),shelves.length-1);
      immersiveNavigationLockUntil=performance.now()+(immersiveReducedMotion.matches?80:550);
      libraryModeUpdateNavigation();
      shelves[immersiveShelfIndex].scrollIntoView({
        behavior:immersiveReducedMotion.matches?"auto":"smooth",
        block:"start"
      });
    }

    function libraryModeSetLight(value){
      const light=["warm","moonlight","off"].includes(value)?value:"warm";
      $("libraryModeLight").value=light;
      document.body.dataset.libraryLight=light;
      localStorage.setItem(LIBRARY_LIGHT_KEY,light);
    }

    function libraryModeUpdateFullscreen(){
      const btn=$("libraryModeFullscreen");
      const active=document.fullscreenElement===document.documentElement;
      btn.textContent=active?"↙ Vollbild beenden":"⛶ Vollbild";
      btn.setAttribute("aria-pressed",String(active));
      if(!document.fullscreenEnabled || !document.documentElement.requestFullscreen){
        btn.disabled=true;
        btn.title="Dein Browser unterstützt diesen Vollbildmodus nicht. Die Bibliotheksansicht funktioniert trotzdem.";
      }else{
        btn.disabled=false;
        btn.title="";
      }
    }

    async function libraryModeToggleFullscreen(){
      if(!document.fullscreenEnabled || !document.documentElement.requestFullscreen){
        libraryModeAnnouncement("Vollbild wird von diesem Browser nicht unterstützt. Der Bibliotheksmodus bleibt verfügbar.");
        return;
      }
      try{
        if(document.fullscreenElement){
          await document.exitFullscreen();
          immersiveOwnsFullscreen=false;
        }else{
          await document.documentElement.requestFullscreen();
          immersiveOwnsFullscreen=true;
        }
      }catch{
        libraryModeAnnouncement("Der Browser konnte den Vollbildmodus nicht starten.");
      }
      libraryModeUpdateFullscreen();
    }

    function libraryModeRenderState(){
      if(!immersiveActive) return;
      const owned=books.filter(b=>b.status!=="wishlist").length;
      const series=new Set(books.filter(b=>b.series&&b.status!=="wishlist").map(b=>seriesKey(b.series))).size;
      const collectionMode=$("groupBy").value==="collections";
      $("libraryModeCount").textContent=`${owned} Bücher`;
      $("libraryModeIntro").textContent=collectionMode?`${collections.length} Ausstellungen · ${owned} Bücher · deine persönliche Auswahl`:`${owned} Bücher · ${series} Reihen · eine Bibliothek voller Geschichten`;
      applyViewToggleUi();
      libraryModeMeasure();
      libraryModeUpdateNavigation();
      libraryModeUpdateFullscreen();
    }

    function enterLibraryMode(){
      if(immersiveActive) return;
      if([...document.querySelectorAll("dialog")].some(d=>d.open)) return;

      immersivePrevious={
        search:$("search").value,
        filter:$("filter").value,
        groupBy:$("groupBy").value,
        collectionId:activeCollectionId,
        scrollY:window.scrollY,
        focus:document.activeElement
      };
      immersiveView=__normalCurrentViewMode();
      immersiveShelfIndex=0;
      immersiveActive=true;

      $("search").value="";
      $("filter").value="all";
      $("groupBy").value=immersivePrevious.groupBy==="collections"?"collections":"series";
      if($("groupBy").value==="collections"&&!collectionFind(activeCollectionId)) activeCollectionId="all";
      $("libraryModeSource").value=$("groupBy").value;
      document.body.classList.add("immersive");
      $("libraryModeBar").hidden=false;
      $("libraryModeStage").hidden=false;
      libraryModeSetLight(localStorage.getItem(LIBRARY_LIGHT_KEY)||"warm");
      render();
      libraryModeRenderState();
      window.scrollTo({top:0,behavior:"auto"});
      $("libraryModeExit").focus({preventScroll:true});
      libraryModeAnnouncement("Bibliotheksmodus geöffnet. Mit den Pfeiltasten kannst du zwischen den Regalen wechseln.");
    }

    function exitLibraryMode(){
      if(!immersiveActive) return;
      immersiveActive=false;

      if(immersiveOwnsFullscreen && document.fullscreenElement){
        document.exitFullscreen().catch(()=>{});
      }
      immersiveOwnsFullscreen=false;
      document.body.classList.remove("immersive");
      document.body.removeAttribute("data-library-light");
      $("libraryModeBar").hidden=true;
      $("libraryModeStage").hidden=true;
      document.documentElement.style.removeProperty("--library-bar-height");

      const previous=immersivePrevious;
      immersivePrevious=null;
      if(previous){
        $("search").value=previous.search;
        $("filter").value=previous.filter;
        $("groupBy").value=previous.groupBy;
        activeCollectionId=previous.collectionId||"all";
      }
      render();
      requestAnimationFrame(()=>{
        window.scrollTo({top:previous?.scrollY||0,behavior:"auto"});
        const focus=previous?.focus;
        if(focus?.isConnected) focus.focus({preventScroll:true});
        else $("libraryModeBtn").focus({preventScroll:true});
      });
    }

    function render(){
      renderShelves();
      renderFeaturedStrip();
      requestAnimationFrame(()=>{
        applyThemeUi();
        applyOverviewUi();
        applyRevealAnimations();
        updateCinematicParallax();
      });
      if(immersiveActive){
        libraryModeRenderState();
        requestAnimationFrame(libraryModeMeasure);
      }
    }

    $("libraryModeBtn").addEventListener("click",enterLibraryMode);
    $("libraryModeExit").addEventListener("click",exitLibraryMode);
    $("libraryModePrev").addEventListener("click",()=>libraryModeGoTo(immersiveShelfIndex-1));
    $("libraryModeNext").addEventListener("click",()=>libraryModeGoTo(immersiveShelfIndex+1));
    $("libraryModeShelf").addEventListener("change",e=>libraryModeGoTo(Number(e.target.value)||0));
    $("libraryModeSource").addEventListener("change",e=>{
      $("groupBy").value=e.target.value==="collections"?"collections":"series";
      if($("groupBy").value==="collections") activeCollectionId="all";
      immersiveShelfIndex=0;
      render();
      libraryModeGoTo(0);
    });
    document.querySelectorAll("[data-library-view]").forEach(btn=>{
      btn.addEventListener("click",()=>{
        immersiveView=btn.dataset.libraryView;
        render();
      });
    });
    $("libraryModeLight").addEventListener("change",e=>libraryModeSetLight(e.target.value));
    $("libraryModeFullscreen").addEventListener("click",libraryModeToggleFullscreen);
    document.addEventListener("fullscreenchange",()=>{
      if(!document.fullscreenElement) immersiveOwnsFullscreen=false;
      libraryModeUpdateFullscreen();
      if(immersiveActive) requestAnimationFrame(libraryModeMeasure);
    });
    document.addEventListener("keydown",e=>{
      if(!immersiveActive || [...document.querySelectorAll("dialog")].some(d=>d.open)) return;
      const tag=document.activeElement?.tagName;
      if(e.key==="Escape"){e.preventDefault();exitLibraryMode();return}
      if(["INPUT","SELECT","TEXTAREA"].includes(tag)) return;
      if(e.key==="ArrowRight" || e.key==="ArrowLeft"){
        e.preventDefault();
        libraryModeGoTo(immersiveShelfIndex+(e.key==="ArrowRight"?1:-1));
      }
    });
    window.addEventListener("scroll",()=>{
      if(!immersiveActive || immersiveScrollTick) return;
      immersiveScrollTick=true;
      requestAnimationFrame(()=>{
        libraryModeUpdateCurrentShelf();
        immersiveScrollTick=false;
      });
    },{passive:true});
    window.addEventListener("resize",()=>{
      if(immersiveActive) requestAnimationFrame(libraryModeMeasure);
    });

    $("overviewToggleBtn").addEventListener("click",toggleOverview);

    document.querySelectorAll("#themeToggle [data-theme]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        localStorage.setItem(THEME_KEY, btn.dataset.theme);
        applyThemeUi();
      });
    });

    document.querySelectorAll("#densityToggle [data-density]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        localStorage.setItem(DENSITY_KEY, btn.dataset.density);
        applyThemeUi();
        render();
      });
    });

    $("ambientToggle").addEventListener("change", ()=>{
      localStorage.setItem(AMBIENT_KEY, $("ambientToggle").checked ? "1" : "0");
      applyThemeUi();
    });

    $("quickScanBtn").addEventListener("click",()=>{
      $("quickScanLog").innerHTML="";
      $("quickScanStatus").textContent="Bereit.";
      $("quickScanDialog").showModal();
    });

    $("randomBtn").addEventListener("click",()=>{
      randomUnreadBook();
      $("randomDialog").showModal();
    });

    $("wishlistBtn").addEventListener("click",()=>{
      renderWishlist();
      $("wishlistDialog").showModal();
    });

    $("moreExportBtn").addEventListener("click",()=>{
      $("exportDialog").showModal();
      renderSecurityStatus();
    });

    $("startQuickScanBtn").addEventListener("click",startQuickScan);
    $("stopQuickScanBtn").addEventListener("click",stopQuickScan);
    $("quickAddIsbnBtn").addEventListener("click",()=>processQuickIsbn($("quickIsbn").value));
    $("quickIsbn").addEventListener("keydown",e=>{
      if(e.key==="Enter"){
        e.preventDefault();
        processQuickIsbn($("quickIsbn").value);
      }
    });

    $("rerollBtn").addEventListener("click",randomUnreadBook);

    $("exportJsonBtn").addEventListener("click",exportJsonBackup);
    $("exportCsvBtn").addEventListener("click",exportCsv);
    $("printLibraryBtn").addEventListener("click",printLibrary);
    $("importJsonBtn").addEventListener("click",()=>$("importFile").click());
    $("persistStorageBtn").addEventListener("click",requestPersistentStorage);
    $("replaceImportBtn").addEventListener("click",async()=>{
      let snapshot;
      try{snapshot=await WorldDesign.completeBackup()}
      catch(err){alert(err.message||"Sicherheitskopie nicht möglich.");return}
      downloadBlob(JSON.stringify(snapshot,null,2),"application/json",`mein-buecherregal-vor-import-${snapshot.exportedAt.replace(/[:.]/g,"-")}.json`);
      if(confirm("Eine Sicherheitskopie deiner aktuellen Bücher und Sammlungen wurde zum Download angeboten. Hast du die Datei in Dateien/iCloud gesichert oder möchtest du den Import trotzdem fortsetzen? Mit Abbrechen bleibt alles unverändert.")) restoreBackupReplace();
    });
    $("mergeImportBtn").addEventListener("click",restoreBackupMerge);

    $("coverUploadBtn").addEventListener("click",()=>$("coverUploadFile").click());
    $("coverPhotoBtn").addEventListener("click",()=>$("coverPhotoFile").click());
    $("removeCoverBtn").addEventListener("click",()=>{
      $("cover").value="";
      $("coverPhotoStatus").textContent="Cover entfernt.";
    });

    async function handleCoverFileChange(e){
      const file=e.target.files?.[0];
      if(!file) return;

      $("coverPhotoStatus").textContent="Bild wird komprimiert …";
      try{
        const data=await compressCoverImage(file);
        $("cover").value=data;
        $("coverPhotoStatus").innerHTML=`Cover übernommen ✓ – zum Behalten das Buch speichern.<br><img class="cover-photo-preview" src="${data}" alt="Cover-Vorschau">`;
      }catch{
        $("coverPhotoStatus").textContent="Bild konnte nicht verarbeitet werden.";
      }finally{
        e.target.value="";
      }
    }
    $("coverUploadFile").addEventListener("change",handleCoverFileChange);
    $("coverPhotoFile").addEventListener("change",handleCoverFileChange);

    document.addEventListener("visibilitychange",()=>{
      if(!document.hidden || !$("detailsDialog").open || !phoneFolio()) return;
      if(folioMotion.phase==="closing") folioCloseNow(false);
      else if(folioMotion.phase==="opening") folioCancelAnimations();
    });
    $("detailsCloseBtn").addEventListener("click",closeDetailsAnimated);
    $("detailsDialog").addEventListener("cancel",e=>{
      e.preventDefault();
      closeDetailsAnimated();
    });
    $("detailsDialog").addEventListener("close",()=>{
      if(!$("detailsDialog").open && folioMotion.phase!=="idle") folioCloseNow(false);
    });
    $("detailsBody").addEventListener("click",e=>{
      const button=e.target.closest("[data-folio-action]");
      if(!button || folioMotion.phase!=="open") return;
      const b=books.find(x=>x.id===currentDetailBookId);
      if(!b) return;
      switch(button.dataset.folioAction){
        case "world":
          folioCloseNow(false);
          window.Worlds.open(b.series);
          break;
        case "collection": openAddToCollection(b.id); break;
        case "journal": openJournalEntry(b.id); break;
        case "worldbuilding": window.Worldbuilding.open(b.id); break;
        case "characterNetwork": window.CharacterNetwork.open(b.series?{series:b.series}:b.id); break;
        case "worldTimeline": window.WorldTimeline.open({bookId:b.id}); break;
        case "session": window.ReadingSessions.open(b.id); break;
        case "edit": openEdit(b.id); break;
        case "favorite": toggleFavorite(b.id); break;
        case "series":
          if(b.series){folioCloseNow(false);openSeriesDetails(b.series)}
          break;
      }
    });

    $("addBtn").addEventListener("click", openNew);
    $("lookupBtn").addEventListener("click", lookupISBN);
    $("titleLookupBtn").addEventListener("click", lookupByTitle);
    $("scanBtn").addEventListener("click", startScan);
    document.querySelectorAll("#viewToggle [data-view]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        localStorage.setItem(VIEW_MODE_KEY, btn.dataset.view);
        applyViewToggleUi();
    render();
      });
    });

    ["isbn","title","author"].forEach(id=>{
      $(id).addEventListener("input",checkDuplicate);
      $(id).addEventListener("change",checkDuplicate);
    });


    $("search").addEventListener("input", render);
    $("filter").addEventListener("change", render);
    $("groupBy").addEventListener("change", render);

    document.querySelectorAll("[data-close]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        stopScan();
        if(btn.dataset.close==="quickScanDialog") stopQuickScan();
        $(btn.dataset.close).close();
      });
    });

    $("sourceBtn").addEventListener("click", ()=>{
      const custom=(localStorage.getItem(BOOK_API_KEY)||"").trim();
      $("bookApiUrl").value = custom || DEFAULT_BOOK_API_URL;
      $("sourceStatus").textContent = custom
        ? "Eigene Datenquelle ist gespeichert."
        : "Standard-Datenquelle ist aktiv ✓ Du musst hier normalerweise nichts ändern.";
      $("sourceDialog").showModal();
    });

    $("saveSourceBtn").addEventListener("click", ()=>{
      const value = $("bookApiUrl").value.trim().replace(/\/+$/,"");

      if(!value || value===DEFAULT_BOOK_API_URL){
        localStorage.removeItem(BOOK_API_KEY);
        $("bookApiUrl").value=DEFAULT_BOOK_API_URL;
        $("sourceStatus").textContent="Standard-Datenquelle ist aktiv ✓";
      }else{
        localStorage.setItem(BOOK_API_KEY,value);
        $("sourceStatus").textContent="Eigene Datenquelle gespeichert ✓";
      }
    });

    $("testSourceBtn").addEventListener("click", async ()=>{
      const value = $("bookApiUrl").value.trim().replace(/\/+$/,"");
      if(!value){
        $("sourceStatus").textContent = "Bitte zuerst die Worker-URL einfügen.";
        return;
      }
      $("sourceStatus").textContent = "Teste Verbindung …";
      try{
        const res = await fetch(`${value}/health`, {headers:{"Accept":"application/json"}});
        const data = await res.json();
        if(res.ok && data?.ok){
          if(value===DEFAULT_BOOK_API_URL) localStorage.removeItem(BOOK_API_KEY);
          else localStorage.setItem(BOOK_API_KEY,value);
          $("sourceStatus").textContent = value===DEFAULT_BOOK_API_URL
            ? "Standard-Datenquelle funktioniert ✓"
            : "Verbindung funktioniert ✓";
        }else{
          $("sourceStatus").textContent = "Worker antwortet, aber nicht wie erwartet.";
        }
      }catch{
        $("sourceStatus").textContent = "Keine Verbindung. Prüfe die Worker-URL.";
      }
    });

    $("importFile").addEventListener("change", async e=>{
      const file=e.target.files?.[0];
      if(!file) return;

      try{
        const raw=JSON.parse(await file.text());
        pendingImportBackup=normalizeBackupObject(raw);
        renderImportPreview();
        $("importPreviewDialog").showModal();
      }catch(err){
        pendingImportBackup=null;
        alert(err?.message||"Diese Datei ist kein gültiges Bücherregal-Backup.");
      }finally{
        e.target.value="";
      }
    });

    window.addEventListener("beforeunload", ()=>{
      stopScan();
      stopQuickScan();
    });

    if("serviceWorker" in navigator){
      window.addEventListener("load", ()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
    }





    /* =====================================================
       V13 — Curated collections. Membership is by stable book ID.
       No book or manual-series metadata is copied into this store.
       ===================================================== */
    const COLLECTIONS_KEY = "my_bookshelf_collections_v1";
    const COLLECTIONS_CHOICE_KEY = "my_bookshelf_collection_choice_v1";
    const COLLECTION_STYLES = ["brass","walnut","midnight","emerald"];
    const COLLECTION_STYLE_NAMES = {brass:"Messing",walnut:"Dunkles Holz",midnight:"Midnight",emerald:"Emerald"};
    const COLLECTIONS_MAX = 500;
    let collections = loadCollectionsV13();
    let activeCollectionId = localStorage.getItem(COLLECTIONS_CHOICE_KEY)||"all";
    let collectionDraft = null;
    let collectionDraftDirty = false;
    let collectionPickerBookId = null;
    let collectionEditorReturn = null;
    let collectionManagerFocus = null;

    function collectionUniqueIds(values){
      return [...new Set((Array.isArray(values)?values:[]).filter(x=>typeof x==="string" && x.trim()).map(x=>x.trim()))];
    }
    function normalizeCollectionsV13(value,strict=false){
      if(!Array.isArray(value)){
        if(strict) throw new Error("Die Sammlungen müssen eine Liste sein.");
        return [];
      }
      if(value.length>COLLECTIONS_MAX) throw new Error("Das Backup enthält zu viele Sammlungen.");
      const ids=new Set();
      return value.map((c,i)=>{
        if(!c || typeof c!=="object" || Array.isArray(c)) throw new Error(`Sammlung ${i+1} ist ungültig.`);
        if(strict && (!Array.isArray(c.bookIds) || typeof c.title!=="string" || typeof c.id!=="string" || !c.id.trim())) throw new Error(`Sammlung ${i+1} ist unvollständig.`);
        const id=typeof c.id==="string" && c.id.trim()?c.id.trim():uid();
        if(ids.has(id)) throw new Error("Doppelte Sammlungs-ID im Backup.");
        ids.add(id);
        const title=String(c.title||"Unbenannte Sammlung").trim().slice(0,120);
        return {
          id,title:title||"Unbenannte Sammlung",
          description:String(c.description||"").slice(0,2000),
          style:COLLECTION_STYLES.includes(c.style)?c.style:"brass",
          bookIds:collectionUniqueIds(c.bookIds),
          coverId:typeof c.coverId==="string"?c.coverId:"",
          createdAt:typeof c.createdAt==="string"?c.createdAt:new Date().toISOString(),
          updatedAt:typeof c.updatedAt==="string"?c.updatedAt:new Date().toISOString()
        };
      });
    }
    function loadCollectionsV13(){
      const raw=localStorage.getItem(COLLECTIONS_KEY);
      if(!raw) return [];
      try{return normalizeCollectionsV13(JSON.parse(raw))}
      catch(err){
        console.warn("Sammlungen konnten nicht gelesen werden. Die gespeicherten Daten bleiben unverändert.",err);
        return [];
      }
    }
    function collectionFind(id){return collections.find(c=>c.id===id)||null}
    function collectionBook(id){return books.find(b=>String(b.id)===String(id))||null}
    function collectionBooks(c){return c.bookIds.map(collectionBook).filter(Boolean)}
    function collectionMissing(c){return c.bookIds.filter(id=>!collectionBook(id))}
    function collectionStyle(c){return COLLECTION_STYLES.includes(c?.style)?c.style:"brass"}
    function collectionCover(c){return collectionBook(c.coverId)?.cover||collectionBooks(c).find(b=>b.cover)?.cover||""}
    function collectionBookKey(b){
      const isbn=String(b?.isbn||"").replace(/[^0-9Xx]/g,"").toLowerCase();
      if(isbn) return `isbn:${isbn}`;
      const title=normalizeForSort(b?.title||"");
      const author=normalizeForSort(b?.author||"");
      return title||author?`text:${title}|${author}`:"";
    }
    function collectionSaveAll(next,{refresh=true}={}){
      const normalized=normalizeCollectionsV13(next,true);
      try{localStorage.setItem(COLLECTIONS_KEY,JSON.stringify(normalized))}
      catch(err){
        alert("Die Sammlungen konnten nicht gespeichert werden. Prüfe den verfügbaren Gerätespeicher und erstelle ein Backup.");
        return false;
      }
      collections=normalized;
      if(activeCollectionId!=="all"&&!collectionFind(activeCollectionId)){
        activeCollectionId="all";
        localStorage.setItem(COLLECTIONS_CHOICE_KEY,"all");
      }
      try{markLibraryChanged()}catch(err){console.warn("Backup-Zähler konnte nicht aktualisiert werden.",err)}
      if(refresh){
        render();
        if($("collectionsDialog").open) renderCollectionsManager();
      }
      return true;
    }
    function collectionSetStatus(message){
      const el=$("collectionStatus");
      if(el) el.textContent=message||"";
    }
    function collectionImage(b,klass="collection-tile-cover"){
      return b?.cover
        ? `<img class="${klass}" src="${esc(b.cover)}" alt="" loading="lazy" onerror="this.replaceWith(document.createTextNode('📖'))">`
        : `<span class="${klass} collection-no-cover" aria-hidden="true">${esc((b?.title||"Buch").slice(0,32))}</span>`;
    }
    function collectionCard(c,index){
      const items=collectionBooks(c);
      const showcase=[...items];
      const coverIndex=showcase.findIndex(b=>b.id===c.coverId);
      if(coverIndex>0) showcase.unshift(showcase.splice(coverIndex,1)[0]);
      return `<article class="collection-tile" data-collection-style="${collectionStyle(c)}" style="--collection-index:${index}">
        <div class="collection-tile-art" aria-hidden="true">
          <span class="collection-tile-aura"></span>
          ${showcase.slice(0,3).map((b,i)=>`<div class="collection-tile-book" style="--tile-index:${i}">${collectionImage(b)}</div>`).join("")||'<div class="collection-tile-empty">✦</div>'}
          <span class="collection-tile-plate">✦ &nbsp; COLLECTION Nº ${String(index+1).padStart(2,"0")} &nbsp; ✦</span>
        </div>
        <div class="collection-tile-copy">
          <div class="collection-tile-kicker">DEINE AUSSTELLUNG</div>
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.description||"Eine persönliche Auswahl aus deiner Bibliothek.")}</p>
          <div class="collection-tile-foot"><span>${items.length} ${items.length===1?"Buch":"Bücher"}</span><span>${esc(COLLECTION_STYLE_NAMES[collectionStyle(c)])}</span></div>
          <div class="collection-tile-actions">
            <button class="btn primary" type="button" data-collection-open="${esc(c.id)}">Ausstellung öffnen</button>
            <button class="btn secondary" type="button" data-collection-edit="${esc(c.id)}" aria-label="${esc(c.title)} bearbeiten">Bearbeiten</button>
          </div>
        </div>
      </article>`;
    }
    function renderCollectionsManager(){
      const count=collections.length;
      $("collectionsManagerCount").textContent=`${count} ${count===1?"Sammlung":"Sammlungen"} · ${new Set(collections.flatMap(c=>c.bookIds)).size} einzigartige Buchverweise`;
      $("collectionsManagerList").innerHTML=collections.length
        ? collections.map(collectionCard).join("")
        : `<div class="collection-empty"><div class="collection-empty-symbol">✦</div><h3>Deine erste Ausstellung wartet</h3><p>Stelle eine persönliche Auswahl zusammen – zum Beispiel deine Top 10, Dark Fantasy oder Bücher für das nächste Leseabenteuer.</p><button class="btn primary" type="button" data-collection-new>Erste Sammlung erstellen</button></div>`;
    }
    function openCollectionsManager(){
      if(immersiveActive){
        // The presentation is read-only; return to the normal management surface.
        exitLibraryMode();
      }
      const dialog=$("collectionsDialog");
      if(dialog.open) return;
      collectionManagerFocus=document.activeElement;
      renderCollectionsManager();
      dialog.showModal();
      $("collectionsManagerNew").focus({preventScroll:true});
    }
    function closeCollectionsManager(){
      const dialog=$("collectionsDialog");
      if(dialog.open) dialog.close();
      if(collectionManagerFocus?.isConnected) collectionManagerFocus.focus({preventScroll:true});
      collectionManagerFocus=null;
    }
    function showCollection(id="all"){
      if($("collectionsDialog").open) $("collectionsDialog").close();
      if($("collectionEditorDialog").open) $("collectionEditorDialog").close();
      if($("addToCollectionDialog").open) $("addToCollectionDialog").close();
      activeCollectionId=collectionFind(id)?id:"all";
      localStorage.setItem(COLLECTIONS_CHOICE_KEY,activeCollectionId);
      $("search").value="";
      $("filter").value="all";
      $("groupBy").value="collections";
      render();
      requestAnimationFrame(()=>{
        const target=activeCollectionId==="all"?$("collectionView"):document.querySelector(`#library [data-collection-id="${CSS.escape(activeCollectionId)}"]`);
        target?.scrollIntoView({behavior:"auto",block:"start"});
      });
    }
    function renderCollectionViewToolbar(){
      const visible=$("groupBy").value==="collections";
      const panel=$("collectionView");
      panel.hidden=!visible;
      if(!visible) return;
      if(activeCollectionId!=="all"&&!collectionFind(activeCollectionId)) activeCollectionId="all";
      const select=$("collectionSelect");
      const options=[{id:"all",title:"Alle Ausstellungsregale"},...collections.map(c=>({id:c.id,title:c.title}))];
      if(select.options.length!==options.length||options.some((o,i)=>select.options[i]?.value!==o.id||select.options[i]?.text!==o.title)){
        select.replaceChildren(...options.map(o=>new Option(o.title,o.id)));
      }
      select.value=activeCollectionId;
      const selected=collectionFind(activeCollectionId);
      $("collectionViewHeading").textContent=selected?selected.title:"Deine Ausstellungen";
      $("collectionViewDescription").textContent=selected
        ? selected.description||"Eine persönliche Auswahl aus deiner Bibliothek."
        : "Kuratierte Regale, eigene Reihenfolge und deine Lieblingsbücher – unabhängig von der automatischen Reihenübersicht.";
      $("collectionViewCount").textContent=selected
        ? `${collectionBooks(selected).length} Bücher · ${collections.length} Sammlungen`
        : `${collections.length} ${collections.length===1?"Sammlung":"Sammlungen"}`;
      $("collectionViewEdit").hidden=!selected;
      $("collectionViewEdit").dataset.collectionEdit=selected?.id||"";
      $("collectionViewCards").hidden=!!selected||immersiveActive;
      if(!selected&&!immersiveActive){
        $("collectionViewCards").innerHTML=collections.map(collectionCard).join("");
      }
    }
    function collectionShelf(c,arr,viewMode){
      const counts=collectionBooks(c).length;
      const missing=collectionMissing(c).length;
      const accentLabel=c.style==="walnut"?"Dunkles Holz":c.style==="midnight"?"Midnight":c.style==="emerald"?"Emerald":"Messing";
      return `<section class="shelf collection-exhibit" data-collection-id="${esc(c.id)}" data-collection-style="${collectionStyle(c)}">
        <div class="shelf-support left" aria-hidden="true"></div><div class="shelf-support right" aria-hidden="true"></div><div class="shelf-top-trim" aria-hidden="true"></div>
        ${renderShelfDecorV151(collectionTargetIdV151(c.id))}
        <div class="shelf-plaque"><div class="plaque-ornament left">◆</div><div class="plaque-content"><div class="plaque-title">${esc(c.title)}</div><div class="plaque-sub">${esc(c.description||`${counts} ${counts===1?"Buch":"Bücher"} · ${accentLabel}`)}</div></div><div class="plaque-ornament right">◆</div></div>
        <div class="shelf-head"><div class="collection-shelf-label">✦ &nbsp; ${counts} ${counts===1?"Buch":"Bücher"} · ${esc(accentLabel)}</div><div class="collection-shelf-actions">${!immersiveActive?`<button class="collection-shelf-edit" type="button" data-collection-edit="${esc(c.id)}">Ausstellung bearbeiten</button>`:""}</div></div>
        ${missing?`<div class="collection-missing-note">${missing} Buchverweise sind momentan nicht vorhanden. Du kannst sie im Editor entfernen oder über ein Backup wiederherstellen.</div>`:""}
        <div class="books ${viewMode==="spines"?"bookshelf-mode":""}">${arr.map(b=>viewMode==="spines"?spineCard(b):bookCard(b)).join("")||`<div class="collection-shelf-empty">${counts?"Keine Bücher entsprechen dem aktuellen Filter.":"Dieses Regal ist noch leer. Füge im Editor Bücher hinzu."}</div>`}</div>
      </section>`;
    }
    function renderCollectionLibrary(q,f,viewMode){
      const items=activeCollectionId==="all"?collections:collections.filter(c=>c.id===activeCollectionId);
      const matches=b=>{
        const hay=[b.title,b.author,b.series,b.genre,b.isbn].join(" ").toLowerCase();
        return (!q||hay.includes(q))&&(f==="all"||(f==="favorites"?!!b.favorite:b.status===f));
      };
      $("library").innerHTML=items.length
        ? items.map(c=>collectionShelf(c,collectionBooks(c).filter(matches),viewMode)).join("")
        : `<div class="collection-empty"><div class="collection-empty-symbol">✦</div><h3>Noch keine Ausstellungsregale</h3><p>Erstelle eine Sammlung und wähle deine vorhandenen Bücher aus. Die Originale bleiben in ihrer gewohnten Bibliothek.</p><button class="btn primary" type="button" data-collection-new>Sammlung erstellen</button></div>`;
    }
    function newCollectionDraft(initialBookId=""){
      const now=new Date().toISOString();
      return {id:uid(),title:"",description:"",style:"brass",bookIds:initialBookId?[String(initialBookId)]:[],coverId:"",createdAt:now,updatedAt:now};
    }
    function openCollectionEditor(id=null,initialBookId=""){
      const existing=id?collectionFind(id):null;
      if(id&&!existing) return;
      if($("collectionsDialog").open) $("collectionsDialog").close();
      collectionEditorReturn=collectionManagerFocus;
      collectionDraft=existing?JSON.parse(JSON.stringify(existing)):newCollectionDraft(initialBookId);
      collectionDraftDirty=false;
      $("collectionEditorHeading").textContent=existing?"Ausstellung bearbeiten":"Neue Ausstellung";
      $("collectionName").value=existing?.title||"";
      $("collectionDescription").value=existing?.description||"";
      $("collectionStyle").value=collectionStyle(collectionDraft);
      $("collectionBookSearch").value="";
      $("collectionCoverSelect").value="";
      $("collectionEditorDelete").hidden=!existing;
      $("collectionEditorError").textContent="";
      renderCollectionDraft();
      $("collectionEditorDialog").showModal();
      $("collectionName").focus({preventScroll:true});
    }
    function collectionDraftSync(){
      if(!collectionDraft) return;
      collectionDraft.title=$("collectionName").value;
      collectionDraft.description=$("collectionDescription").value;
      collectionDraft.style=$("collectionStyle").value;
      collectionDraftDirty=true;
    }
    function renderCollectionDraft(){
      if(!collectionDraft) return;
      const ids=collectionDraft.bookIds;
      const selected=ids.map(collectionBook);
      const coverSelect=$("collectionCoverSelect");
      const previous=collectionDraft.coverId;
      coverSelect.replaceChildren(new Option("Automatisch: erstes verfügbares Cover",""),...selected.filter(Boolean).map(b=>new Option(`${b.title||"Ohne Titel"} · ${b.author||""}`,String(b.id))));
      if(!ids.includes(previous)) collectionDraft.coverId="";
      coverSelect.value=collectionDraft.coverId;
      $("collectionSelectedCount").textContent=`${selected.filter(Boolean).length} ausgewählt`;
      $("collectionSelectedList").innerHTML=ids.length?ids.map((id,i)=>{
        const b=collectionBook(id);
        return `<div class="collection-selected-row" data-selected-id="${esc(id)}"><div class="collection-selected-index">${i+1}</div>${b?collectionImage(b,"collection-row-cover"):"<span class='collection-row-cover collection-no-cover'>?</span>"}<div class="collection-row-text"><strong>${esc(b?.title||"Buch nicht vorhanden")}</strong><span>${esc(b?.author||"Dieser Verweis kann entfernt werden.")}</span></div><div class="collection-reorder"><button type="button" data-collection-move="up" data-book-id="${esc(id)}" ${i===0?"disabled":""} aria-label="${esc(b?.title||"Buch")} nach oben">↑</button><button type="button" data-collection-move="down" data-book-id="${esc(id)}" ${i===ids.length-1?"disabled":""} aria-label="${esc(b?.title||"Buch")} nach unten">↓</button><button type="button" data-collection-remove="${esc(id)}" aria-label="${esc(b?.title||"Buch")} aus Sammlung entfernen">×</button></div></div>`;
      }).join(""):`<div class="collection-picker-empty">Noch keine Bücher ausgewählt. Suche unten nach Titeln oder Autoren.</div>`;
      renderCollectionCandidates();
    }
    function renderCollectionCandidates(){
      if(!collectionDraft) return;
      const q=normalizeForSort($("collectionBookSearch").value);
      const selected=new Set(collectionDraft.bookIds);
      const candidates=sortBooksSmart(books).filter(b=>!q||normalizeForSort([b.title,b.author,b.series,b.isbn].join(" ")).includes(q));
      $("collectionCandidateCount").textContent=`${candidates.length} Treffer`;
      $("collectionCandidateList").innerHTML=candidates.length?candidates.map(b=>{
        const id=String(b.id);
        return `<label class="collection-candidate-row">${collectionImage(b,"collection-row-cover")}<span class="collection-row-text"><strong>${esc(b.title||"Ohne Titel")}</strong><span>${esc(b.author||"Autor unbekannt")}${b.series?` · ${esc(b.series)}`:""}${b.volume?` · Band ${esc(b.volume)}`:""}</span><small>${esc(statusLabel(b.status||"unread"))}</small></span><input type="checkbox" data-collection-pick="${esc(id)}" ${selected.has(id)?"checked":""} aria-label="${esc(b.title||"Buch")} auswählen"></label>`;
      }).join(""):`<div class="collection-picker-empty">Keine passenden Bücher gefunden.</div>`;
    }
    function collectionMove(id,direction){
      const ids=collectionDraft?.bookIds;
      if(!ids) return;
      const i=ids.indexOf(id);
      const to=i+(direction==="up"?-1:1);
      if(i<0||to<0||to>=ids.length) return;
      [ids[i],ids[to]]=[ids[to],ids[i]];
      collectionDraftDirty=true;
      renderCollectionDraft();
    }
    function collectionEditorClose(force=false){
      if(!force&&collectionDraftDirty&&!confirm("Ungespeicherte Änderungen an dieser Sammlung verwerfen?")) return false;
      $("collectionEditorDialog").close();
      collectionDraft=null;
      collectionDraftDirty=false;
      return true;
    }
    function collectionEditorSave(){
      if(!collectionDraft) return;
      collectionDraftSync();
      const title=collectionDraft.title.trim();
      if(!title){$("collectionEditorError").textContent="Bitte gib der Sammlung einen Namen.";$("collectionName").focus();return}
      if(title.length>120){$("collectionEditorError").textContent="Der Name darf höchstens 120 Zeichen lang sein.";return}
      const next={...collectionDraft,title,description:collectionDraft.description.trim(),bookIds:collectionUniqueIds(collectionDraft.bookIds),updatedAt:new Date().toISOString()};
      const existing=collections.findIndex(c=>c.id===next.id);
      const updated=collections.map(c=>({...c,bookIds:[...c.bookIds]}));
      if(existing>=0) updated[existing]=next;else updated.push(next);
      if(!collectionSaveAll(updated,{refresh:false})) return;
      collectionDraftDirty=false;
      collectionEditorClose(true);
      if(collectionPickerBookId && next.bookIds.includes(collectionPickerBookId)){
        collectionPickerBookId=null;
      }
      render();
      renderCollectionsManager();
      $("collectionsDialog").showModal();
      collectionSetStatus(`„${next.title}“ wurde gespeichert.`);
    }
    function collectionEditorDelete(){
      if(!collectionDraft||!collectionFind(collectionDraft.id)) return;
      const c=collectionFind(collectionDraft.id);
      if(!confirm(`Sammlung „${c.title}“ wirklich löschen? Die Bücher selbst bleiben erhalten.`)) return;
      const updated=collections.filter(x=>x.id!==c.id);
      if(!collectionSaveAll(updated,{refresh:false})) return;
      collectionDraftDirty=false;
      collectionEditorClose(true);
      render();renderCollectionsManager();
      $("collectionsDialog").showModal();
      collectionSetStatus("Sammlung gelöscht. Deine Bücher wurden nicht gelöscht.");
    }
    function openAddToCollection(bookId){
      const b=collectionBook(bookId);
      if(!b) return;
      collectionPickerBookId=String(bookId);
      $("addToCollectionTitle").textContent=b.title||"Buch";
      $("addToCollectionIntro").textContent="Wähle aus, in welchen Sammlungen dieses Buch erscheinen soll. Die Änderung betrifft nur die Ausstellungsregale.";
      $("addToCollectionError").textContent="";
      renderAddToCollectionList();
      const dialog=$("addToCollectionDialog");
      if(!dialog.open) dialog.showModal();
    }
    function renderAddToCollectionList(){
      const id=collectionPickerBookId;
      $("addToCollectionList").innerHTML=collections.length?collections.map(c=>{
        const checked=c.bookIds.includes(id);
        return `<label class="collection-quick-row"><span class="collection-quick-icon">✦</span><span><strong>${esc(c.title)}</strong><small>${collectionBooks(c).length} Bücher</small></span><input type="checkbox" data-collection-quick="${esc(c.id)}" ${checked?"checked":""}></label>`;
      }).join(""):`<div class="collection-picker-empty">Du hast noch keine Sammlungen. Erstelle deine erste Ausstellung.</div>`;
    }
    function saveAddToCollection(){
      const id=collectionPickerBookId;
      if(!id||!collectionBook(id)) return;
      const desired=new Set([...$("addToCollectionList").querySelectorAll("[data-collection-quick]:checked")].map(el=>el.dataset.collectionQuick));
      const updated=collections.map(c=>{
        const bookIds=[...c.bookIds];
        if(desired.has(c.id)&&!bookIds.includes(id)) bookIds.push(id);
        if(!desired.has(c.id)){
          const ix=bookIds.indexOf(id);
          if(ix>=0) bookIds.splice(ix,1);
        }
        return {...c,bookIds,updatedAt:JSON.stringify(bookIds)===JSON.stringify(c.bookIds)?c.updatedAt:new Date().toISOString()};
      });
      // An unchanged choice is not a new library modification.
      if(updated.every((c,i)=>JSON.stringify(c.bookIds)===JSON.stringify(collections[i].bookIds))){$("addToCollectionDialog").close();return}
      if(!collectionSaveAll(updated)) return;
      $("addToCollectionDialog").close();
      const b=collectionBook(id);
      if(b&&$("detailsDialog").open&&currentDetailBookId===b.id&&folioMotion.phase==="open") folioRefreshDetails(b);
    }
    function collectionNewFromBook(){
      const id=collectionPickerBookId;
      $("addToCollectionDialog").close();
      if($("detailsDialog").open) folioCloseNow(false);
      openCollectionEditor(null,id);
    }
    function collectionOpenEditorFromUi(id){
      if(!collectionFind(id)) return;
      if(immersiveActive) exitLibraryMode();
      openCollectionEditor(id);
    }
    function collectionActionClick(e){
      const el=e.target.closest("[data-collection-open],[data-collection-edit],[data-collection-new]");
      if(!el) return;
      if(el.hasAttribute("data-collection-new")){openCollectionEditor();return}
      if(el.hasAttribute("data-collection-open")){showCollection(el.dataset.collectionOpen);return}
      if(el.hasAttribute("data-collection-edit")) collectionOpenEditorFromUi(el.dataset.collectionEdit);
    }
    document.addEventListener("click",collectionActionClick);
    $("collectionsBtn").addEventListener("click",openCollectionsManager);
    $("collectionsManagerClose").addEventListener("click",closeCollectionsManager);
    $("collectionsManagerNew").addEventListener("click",()=>openCollectionEditor());
    $("collectionsDialog").addEventListener("cancel",e=>{e.preventDefault();closeCollectionsManager()});
    $("collectionsDialog").addEventListener("close",()=>{
      if(!$("collectionEditorDialog").open&&!$("addToCollectionDialog").open&&collectionManagerFocus?.isConnected)collectionManagerFocus.focus({preventScroll:true});
    });
    $("collectionViewManage").addEventListener("click",openCollectionsManager);
    $("collectionSelect").addEventListener("change",e=>{activeCollectionId=e.target.value;localStorage.setItem(COLLECTIONS_CHOICE_KEY,activeCollectionId);render()});
    $("groupBy").addEventListener("change",()=>{
      if($("groupBy").value==="collections"&&!immersiveActive){
        requestAnimationFrame(()=>$("collectionView").scrollIntoView({behavior:"auto",block:"start"}));
      }
    });
    $("collectionEditorClose").addEventListener("click",()=>collectionEditorClose());
    $("collectionEditorCancel").addEventListener("click",()=>collectionEditorClose());
    $("collectionEditorDialog").addEventListener("cancel",e=>{e.preventDefault();collectionEditorClose()});
    $("collectionEditorForm").addEventListener("submit",e=>{e.preventDefault();collectionEditorSave()});
    $("collectionEditorDelete").addEventListener("click",collectionEditorDelete);
    ["collectionName","collectionDescription","collectionStyle"].forEach(id=>$(id).addEventListener("input",collectionDraftSync));
    $("collectionCoverSelect").addEventListener("change",e=>{if(collectionDraft){collectionDraft.coverId=e.target.value;collectionDraftDirty=true}});
    $("collectionBookSearch").addEventListener("input",renderCollectionCandidates);
    $("collectionCandidateList").addEventListener("change",e=>{
      const input=e.target.closest("[data-collection-pick]");
      if(!input||!collectionDraft) return;
      const id=input.dataset.collectionPick;
      if(input.checked&&!collectionDraft.bookIds.includes(id))collectionDraft.bookIds.push(id);
      if(!input.checked){collectionDraft.bookIds=collectionDraft.bookIds.filter(x=>x!==id);if(collectionDraft.coverId===id)collectionDraft.coverId=""}
      collectionDraftDirty=true;renderCollectionDraft();
    });
    $("collectionSelectedList").addEventListener("click",e=>{
      const move=e.target.closest("[data-collection-move]");
      if(move){collectionMove(move.dataset.bookId,move.dataset.collectionMove);return}
      const remove=e.target.closest("[data-collection-remove]");
      if(remove&&collectionDraft){collectionDraft.bookIds=collectionDraft.bookIds.filter(x=>x!==remove.dataset.collectionRemove);collectionDraftDirty=true;renderCollectionDraft()}
    });
    $("addToCollectionClose").addEventListener("click",()=>$("addToCollectionDialog").close());
    $("addToCollectionCancel").addEventListener("click",()=>$("addToCollectionDialog").close());
    $("addToCollectionSave").addEventListener("click",saveAddToCollection);
    $("addToCollectionNew").addEventListener("click",collectionNewFromBook);
    $("addToCollectionDialog").addEventListener("cancel",e=>{e.preventDefault();$("addToCollectionDialog").close()});

/* =====================================================
   V15.6 — Epische Fantasy-Deko II
   ===================================================== */
const DECOR_OPTIONS_V151 = [
  {id:"",label:"Keine Deko"},
  {id:"plant",label:"Mystische Pflanze"},
  {id:"candle",label:"Messing-Kerze"},
  {id:"sword",label:"Relikt-Schwert"},
  {id:"shield",label:"Wappenschild"},
  {id:"helmet",label:"Ritterhelm"},
  {id:"vase",label:"Antike Vase"},
  {id:"hourglass",label:"Sanduhr"},
  {id:"owl",label:"Eulenfigur"},
  {id:"crystal",label:"Arkaner Kristall"},
  {id:"dragon",label:"Legendär · Drachenstatue"},
  {id:"knight",label:"Legendär · Ritterwächter"},
  {id:"torch",label:"Legendär · Runenfackel"},
  {id:"crown",label:"Legendär · Königskrone"}
];

function decorIdsV151(){
  return new Set(DECOR_OPTIONS_V151.map(x=>x.id));
}

function normalizeShelfDecorV151(value){
  const source = value && typeof value==="object" && !Array.isArray(value)
    ? (value.targets && typeof value.targets==="object" && !Array.isArray(value.targets) ? value.targets : value)
    : {};
  const allowed=decorIdsV151();
  const targets={};

  Object.entries(source).forEach(([target,entry])=>{
    if(!target || !entry || typeof entry!=="object" || Array.isArray(entry)) return;
    const clean={
      left:allowed.has(String(entry.left||"")) ? String(entry.left||"") : "",
      center:"",
      right:allowed.has(String(entry.right||"")) ? String(entry.right||"") : ""
    };
    if(clean.left || clean.right) targets[String(target)]=clean;
  });

  return {targets};
}

function loadShelfDecorV151(){
  try{return normalizeShelfDecorV151(JSON.parse(localStorage.getItem(SHELF_DECOR_KEY)||"{}"));}
  catch(err){console.warn("Regal-Deko konnte nicht geladen werden.",err);return {targets:{}};}
}

function shelfDecorSnapshotV151(){ return JSON.parse(JSON.stringify(shelfDecor||{targets:{}})); }

function saveShelfDecorV151(){
  shelfDecor=normalizeShelfDecorV151(shelfDecor);
  try{ localStorage.setItem(SHELF_DECOR_KEY,JSON.stringify(shelfDecor)); }
  catch(err){ alert("Die Regal-Deko konnte nicht gespeichert werden. Bitte erstelle ein Backup und prüfe den Speicher."); throw err; }
  markLibraryChanged();
  render();
}

function decorOptionByIdV151(id){ return DECOR_OPTIONS_V151.find(x=>x.id===id) || DECOR_OPTIONS_V151[0]; }
function decorItemOptionsHtmlV151(selected=""){ return DECOR_OPTIONS_V151.map(o=>`<option value="${esc(o.id)}" ${selected===o.id?"selected":""}>${esc(o.label)}</option>`).join(""); }
function shelfTargetIdV151(groupBy,name){ return `shelf:${groupBy}:${name}`; }
function collectionTargetIdV151(id){ return `collection:${id}`; }
function shelfTargetLabelV151(groupBy,name){ const labelMap={series:"Reihe",genre:"Genre",author:"Autor",status:"Status",none:"Regal"}; return `${labelMap[groupBy]||"Regal"} · ${name}`; }

function decorTargetsV151(){
  const groupBy=$("groupBy")?.value || "series";
  if(groupBy==="collections") return collections.map(c=>({id:collectionTargetIdV151(c.id),label:`Ausstellung · ${c.title}`}));
  const names=new Set();
  books.forEach(b=>{
    let key="Meine Bücher";
    if(groupBy==="series") key=b.series||"Ohne Reihe";
    if(groupBy==="genre") key=b.genre||"Ohne Genre";
    if(groupBy==="author") key=b.author||"Ohne Autor";
    if(groupBy==="status") key=statusLabel(b.status||"unread");
    names.add(key);
  });
  return [...names].sort((a,b)=>normalizeForSort(a).localeCompare(normalizeForSort(b),"de")).map(name=>({id:shelfTargetIdV151(groupBy,name),label:shelfTargetLabelV151(groupBy,name)}));
}

function shelfDecorEntryV151(targetId){
  const root=shelfDecor?.targets||{};
  return root[targetId] ? {left:root[targetId].left||"",center:"",right:root[targetId].right||""} : {left:"",center:"",right:""};
}

function decorSvgV153(id,mode="shelf"){
  const size = mode==="preview" ? "preview" : "shelf";
  switch(id){
    case "plant": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="29" y="67" width="22" height="9" rx="2" fill="#6d4024"/><path d="M31 68h18l-2 8H33z" fill="#8c5b34"/><path d="M40 68c-4-10-5-21-2-32" stroke="#6ea65b" stroke-width="2.4" stroke-linecap="round"/><path d="M40 68c4-10 5-21 2-32" stroke="#4f8542" stroke-width="2.4" stroke-linecap="round"/><path d="M38 50c-12-3-16-14-10-21 8 1 14 7 16 17" fill="#609d4f"/><path d="M43 48c13-4 17-14 11-22-9 2-15 8-17 18" fill="#74b763"/><path d="M39 42c-8-8-7-18 1-24 6 7 7 15 2 24" fill="#88ca78"/><circle cx="57" cy="25" r="2" fill="#bde59f" opacity=".65"/></svg>`;
    case "candle": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><ellipse cx="40" cy="72" rx="15" ry="5" fill="#5b341e"/><path d="M32 71h16l-3 7H35z" fill="#8a5a35"/><rect x="37" y="43" width="6" height="28" rx="2" fill="#ece1c6"/><rect x="36" y="40" width="8" height="5" rx="2" fill="#f7efda"/><path class="decor-glow-amber" d="M40 36c8 0 14 5 14 13 0 1-28 1-28 0 0-8 6-13 14-13z" fill="rgba(255,188,95,.24)"/><path class="decor-flame" d="M40 24c4 5 6 9 6 13 0 4-3 8-6 8s-6-4-6-8c0-3 2-8 6-13z" fill="#ffcc6f"/><path class="decor-flame" d="M40 28c2 3 3 5 3 8 0 2-1 4-3 4s-3-2-3-4c0-2 1-5 3-8z" fill="#fff2b1"/></svg>`;
    case "sword": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="28" y="72" width="24" height="4" rx="2" fill="#795135"/><rect x="38" y="22" width="4" height="40" rx="2" fill="#c4d0d9" transform="rotate(18 40 42)"/><path d="M38 19l4-8 4 8-4 4z" fill="#dbe5ee" transform="rotate(18 42 19)"/><rect x="35" y="57" width="12" height="4" rx="2" fill="#d0a865" transform="rotate(18 41 59)"/><rect x="38" y="60" width="4" height="13" rx="2" fill="#80542d" transform="rotate(18 40 66)"/><path d="M32 46c8 3 12 8 16 16" stroke="#6b3f20" stroke-width="2" opacity=".45"/></svg>`;
    case "shield": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="38" y="58" width="4" height="16" rx="2" fill="#7d532f"/><path d="M40 22l18 7v15c0 11-8 18-18 24-10-6-18-13-18-24V29z" fill="#7a2d24" stroke="#d8b171" stroke-width="2"/><path d="M40 28l11 4v10c0 7-4 12-11 17-7-5-11-10-11-17V32z" fill="#95382e" opacity=".85"/><circle cx="40" cy="44" r="6" fill="#e0bb74"/><path d="M40 35l2.2 5.2 5.6.5-4.2 3.6 1.3 5.4L40 47l-4.9 2.7 1.3-5.4-4.2-3.6 5.6-.5z" fill="#f7e4a7"/></svg>`;
    case "helmet": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="38" y="62" width="4" height="12" rx="2" fill="#765137"/><path d="M16 50c0-13 10-24 24-24s24 11 24 24v2c-3 1-6 2-10 3l-3 8H29l-3-8c-4-1-7-2-10-3z" fill="#9aa7b4"/><path d="M22 49c0-10 8-18 18-18s18 8 18 18" fill="none" stroke="#dce6ef" stroke-width="3" opacity=".55"/><rect x="35" y="47" width="10" height="12" rx="2" fill="#39424c"/><rect x="32" y="46" width="4" height="12" rx="2" fill="#b6c3d1"/><rect x="44" y="46" width="4" height="12" rx="2" fill="#b6c3d1"/><path d="M40 22l4 7h-8z" fill="#d7b26f"/></svg>`;
    case "vase": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><path d="M31 28h18c0 8-4 9-4 15 0 6 6 10 6 18 0 7-5 12-11 12s-11-5-11-12c0-8 6-12 6-18 0-6-4-7-4-15z" fill="#8c5c36" stroke="#d7b26f" stroke-width="1.6"/><path d="M34 26h12v4H34z" fill="#e5c07d"/><path d="M40 27c0 0-4-8-3-13 4 2 5 5 6 11" stroke="#6ea65b" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M41 24c4-6 7-7 12-6-2 5-6 7-11 10" stroke="#7fc975" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M39 24c-4-5-7-6-11-5 1 4 5 7 10 9" stroke="#5e964d" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
    case "hourglass": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="26" y="22" width="28" height="4" rx="2" fill="#8d6039"/><rect x="26" y="66" width="28" height="4" rx="2" fill="#8d6039"/><rect x="30" y="22" width="4" height="48" rx="2" fill="#d9b679"/><rect x="46" y="22" width="4" height="48" rx="2" fill="#d9b679"/><path d="M34 28h12c0 8-6 11-6 18s6 9 6 18H34c0-9 6-11 6-18s-6-10-6-18z" fill="rgba(189,225,239,.18)" stroke="#bed5df" stroke-width="1.6"/><path d="M36 33h8c0 4-2 6-4 8-2-2-4-4-4-8z" fill="#dfbf76"/><path d="M36 58h8c0-4-2-6-4-8-2 2-4 4-4 8z" fill="#c89a4d"/><circle cx="40" cy="47" r="1.4" fill="#f0d08e"/></svg>`;
    case "owl": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="30" y="68" width="20" height="5" rx="2" fill="#7a5332"/><path d="M40 24c14 0 19 10 19 22 0 13-7 22-19 22s-19-9-19-22c0-12 5-22 19-22z" fill="#7e6247"/><path d="M30 28l5 6-10 2z" fill="#8e7051"/><path d="M50 28l-5 6 10 2z" fill="#8e7051"/><circle cx="33" cy="44" r="8" fill="#ecdfbf"/><circle cx="47" cy="44" r="8" fill="#ecdfbf"/><circle cx="33" cy="44" r="3.5" fill="#202428"/><circle cx="47" cy="44" r="3.5" fill="#202428"/><path d="M40 47l4 5h-8z" fill="#d6a259"/><path d="M32 56c4 5 12 5 16 0" stroke="#d6c8a6" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
    case "crystal": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="29" y="68" width="22" height="7" rx="2" fill="#6f4730"/><path class="decor-glow-arcane" d="M40 24c16 0 22 10 22 22 0 1-44 1-44 0 0-12 6-22 22-22z" fill="rgba(140,120,255,.18)"/><path class="decor-crystal-core" d="M40 18l12 16-5 28H33l-5-28z" fill="#99d8ff"/><path d="M40 18l5 16-5 28-5-28z" fill="#d5f0ff" opacity=".7"/><path d="M28 36l10-10-4 18-8 4z" fill="#7d60d7" opacity=".7"/><path d="M52 36l-10-10 4 18 8 4z" fill="#6e48db" opacity=".72"/><path d="M40 18l12 16-5 28H33l-5-28z" fill="none" stroke="#d8ecff" stroke-width="1.5"/></svg>`;
    case "dragon": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="25" y="69" width="30" height="7" rx="3" fill="#6f4730"/><path class="decor-glow-amber" d="M40 26c16 0 24 10 24 22 0 1-48 1-48 0 0-12 8-22 24-22z" fill="rgba(255,172,82,.10)"/><path d="M22 67c4-10 10-17 18-21l6-14 8 9c8 3 12 10 12 18 0 6-3 10-8 12-4 1-10 1-18 1-8 0-14-2-18-5 0-5 0-9 0-12 0-3 0-6 0-8z" fill="#675448"/><path d="M25 60c5-12 15-17 28-15-2 6-7 10-14 13 8-1 15 1 21 5-6 5-16 8-31 8-2-4-3-7-4-11z" fill="#786355" opacity=".92"/><path d="M35 39l9-11 7 8-5 10z" fill="#8a7468"/><path d="M50 37c7 2 12 7 14 13-6-1-11-4-15-9z" fill="#8f7869"/><path d="M31 52c5-6 10-8 17-7-1 5-4 8-9 11z" fill="#3a2f2b" opacity=".5"/><circle cx="46" cy="43" r="2.1" fill="#e7c671"/><circle cx="46" cy="43" r="1" fill="#241b15"/><path d="M38 49c4 1 8 1 12 0" stroke="#d3b06c" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    case "knight": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="28" y="69" width="24" height="7" rx="3" fill="#7a5332"/><path class="decor-glow-amber" d="M40 28c11 0 16 8 16 16 0 1-32 1-32 0 0-8 5-16 16-16z" fill="rgba(255,210,126,.10)"/><path d="M40 17l5 9h-10z" fill="#d7b26f"/><path d="M24 54c0-13 7-25 16-25s16 12 16 25v2l-7 2-4 11H35l-4-11-7-2z" fill="#9aa7b4"/><path d="M28 54c3-7 7-10 12-10s9 3 12 10" fill="none" stroke="#dde7f0" stroke-width="2.4" opacity=".65"/><rect x="35" y="45" width="10" height="13" rx="2" fill="#39424c"/><rect x="26" y="58" width="9" height="4" rx="2" fill="#c49b5c"/><rect x="45" y="58" width="9" height="4" rx="2" fill="#c49b5c"/><rect x="39" y="58" width="2.8" height="15" rx="2" fill="#80542d"/><rect x="38" y="35" width="4" height="13" rx="2" fill="#cbd5de"/></svg>`;
    case "torch": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="31" y="66" width="18" height="9" rx="3" fill="#6e452e"/><path class="decor-glow-amber" d="M40 28c12 0 20 8 20 18 0 1-40 1-40 0 0-10 8-18 20-18z" fill="rgba(255,171,72,.16)"/><path d="M40 64l-7-4 7-22 7 22z" fill="#8d6039"/><path class="decor-glow-amber" d="M40 30c10 0 17 7 17 16 0 1-34 1-34 0 0-9 7-16 17-16z" fill="rgba(255,191,106,.22)"/><path class="decor-flame" d="M40 18c5 5 8 11 8 16 0 5-4 10-8 10s-8-5-8-10c0-4 3-10 8-16z" fill="#ffc86f"/><path class="decor-flame" d="M40 23c2 3 4 6 4 10 0 3-2 5-4 5s-4-2-4-5c0-3 2-7 4-10z" fill="#fff1b2"/></svg>`;
    case "crown": return `<svg class="shelf-decor-svg decor-svg-${size}" viewBox="0 0 80 92" aria-hidden="true"><ellipse cx="40" cy="82" rx="18" ry="4" fill="rgba(0,0,0,.28)"/><rect x="29" y="68" width="22" height="7" rx="2" fill="#74482f"/><path class="decor-glow-amber" d="M40 34c13 0 19 7 19 14 0 1-38 1-38 0 0-7 6-14 19-14z" fill="rgba(250,216,118,.12)"/><path d="M26 63h28l-2 8H28z" fill="#cda25d"/><path d="M28 62l4-18 8 9 8-13 4 22z" fill="#e0bb74" stroke="#f1d48a" stroke-width="1.4"/><circle cx="32" cy="48" r="2.2" fill="#8ed8ff"/><circle cx="40" cy="53" r="2.2" fill="#ff8fa3"/><circle cx="48" cy="44" r="2.2" fill="#9ef1ba"/></svg>`;
    default: return "";
  }
}

function decorExtraClassV156(id){
  const classes=[];
  if(["dragon","knight","torch","crown"].includes(id)) classes.push("decor-legendary");
  if(["torch","candle"].includes(id)) classes.push("decor-fire");
  if(["crystal","crown","dragon"].includes(id)) classes.push("decor-arcane");
  return classes.join(" ");
}

function renderDecorPreviewV151(){
  const slots=[["left",decorOptionByIdV151($("decorLeft").value)],["right",decorOptionByIdV151($("decorRight").value)]];
  $("decorPreview").innerHTML=slots.map(([pos,item])=> item.id ? `<div class="decor-preview-item ${pos} ${esc(decorExtraClassV156(item.id))}"><span class="preview-art" title="${esc(item.label)}">${decorSvgV153(item.id,"preview")}</span></div>` : "").join("");
}

function syncDecorFormV151(){
  const entry=shelfDecorEntryV151($("decorTargetSelect").value);
  $("decorLeft").innerHTML=decorItemOptionsHtmlV151(entry.left);
  $("decorRight").innerHTML=decorItemOptionsHtmlV151(entry.right);
  $("decorStatus").textContent="";
  renderDecorPreviewV151();
}

function renderDecorTargetsV151(preferred=""){
  const targets=decorTargetsV151();
  const select=$("decorTargetSelect");
  select.replaceChildren(...targets.map(t=>new Option(t.label,t.id)));
  if(!targets.length){
    select.replaceChildren(new Option("Noch keine Regale vorhanden",""));
    $("decorLeft").innerHTML=decorItemOptionsHtmlV151("");
    $("decorRight").innerHTML=decorItemOptionsHtmlV151("");
    renderDecorPreviewV151();
    return;
  }
  select.value=targets.some(t=>t.id===preferred) ? preferred : targets[0].id;
  syncDecorFormV151();
}

function openDecorDialog(targetId=""){
  if(immersiveActive) exitLibraryMode();
  renderDecorTargetsV151(targetId);
  $("decorDialog").showModal();
  $("decorTargetSelect").focus({preventScroll:true});
}
function closeDecorDialog(){ if($("decorDialog").open) $("decorDialog").close(); }

function saveDecorSelectionV151(){
  const target=$("decorTargetSelect").value;
  if(!target){ $("decorStatus").textContent="Es ist noch kein Regal auswählbar."; return; }
  const entry={left:$("decorLeft").value,center:"",right:$("decorRight").value};
  shelfDecor=shelfDecor||{targets:{}}; shelfDecor.targets=shelfDecor.targets||{};
  if(entry.left || entry.right) shelfDecor.targets[target]=entry; else delete shelfDecor.targets[target];
  saveShelfDecorV151();
  $("decorStatus").textContent="Fantasy-Deko gespeichert ✓";
  if($("decorDialog").open) renderDecorTargetsV151(target);
}

function clearDecorSelectionV151(){
  const target=$("decorTargetSelect").value;
  if(!target) return;
  shelfDecor=shelfDecor||{targets:{}};
  delete (shelfDecor.targets||{})[target];
  saveShelfDecorV151();
  $("decorStatus").textContent="Dekoration entfernt.";
  if($("decorDialog").open) renderDecorTargetsV151(target);
}

function renderShelfDecorV151(targetId){
  const entry=shelfDecorEntryV151(targetId);
  const slots=[["shelf-decor-left",entry.left],["shelf-decor-right",entry.right]];
  const items=slots.map(([cls,id])=>{ const item=decorOptionByIdV151(id); return item.id ? `<div class="shelf-decor-item ${cls} decor-type-${esc(item.id)} ${esc(decorExtraClassV156(item.id))}" title="${esc(item.label)}" aria-hidden="true"><span class="shelf-decor-art">${decorSvgV153(item.id,"shelf")}</span></div>` : ""; }).join("");
  return `<div class="shelf-decor-layer">${items}</div>`;
}

$("decorBtn").addEventListener("click",()=>openDecorDialog());
$("decorClose").addEventListener("click",closeDecorDialog);
$("decorCancel").addEventListener("click",closeDecorDialog);
$("decorDialog").addEventListener("cancel",e=>{e.preventDefault();closeDecorDialog()});
$("decorTargetSelect").addEventListener("change",syncDecorFormV151);
$("decorLeft").addEventListener("change",renderDecorPreviewV151);
$("decorRight").addEventListener("change",renderDecorPreviewV151);
$("decorClearBtn").addEventListener("click",clearDecorSelectionV151);
$("decorForm").addEventListener("submit",e=>{ e.preventDefault(); saveDecorSelectionV151(); });

    /* =====================================================
       V14 — Lesejournal & Jahresrückblick
       ===================================================== */
    const JOURNAL_FORMAT_LABELS = {paper:"Papierbuch",ebook:"E-Book",audio:"Hörbuch",mixed:"Gemischt"};
    const JOURNAL_MOOD_LABELS = {epic:"Episch",dark:"Düster",emotional:"Emotional",clever:"Clever",cozy:"Gemütlich",slow:"Zäh"};
    let journalEntryBookId = null;
    let journalReturnFocus = null;

    function normalizeDateString(value){
      const s=String(value||"").trim();
      if(!s) return "";
      const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if(!m) return "";
      const d=new Date(`${s}T00:00:00`);
      return Number.isNaN(d.getTime()) ? "" : s;
    }

    function normalizeReadingJournalV14(value,strict=false){
      if(value===null || value===undefined || value==="") return {};
      if(typeof value!=="object" || Array.isArray(value)){
        if(strict) throw new Error("Das Lesejournal muss ein Objekt sein.");
        return {};
      }
      const out={};
      for(const [rawId,rawEntry] of Object.entries(value)){
        const id=String(rawId||"").trim();
        if(!id) continue;
        if(!rawEntry || typeof rawEntry!=="object" || Array.isArray(rawEntry)){
          if(strict) throw new Error(`Journal-Eintrag für ${id} ist ungültig.`);
          continue;
        }
        const entry={
          startedAt:normalizeDateString(rawEntry.startedAt),
          finishedAt:normalizeDateString(rawEntry.finishedAt),
          format:["paper","ebook","audio","mixed"].includes(rawEntry.format)?rawEntry.format:"",
          mood:["epic","dark","emotional","clever","cozy","slow"].includes(rawEntry.mood)?rawEntry.mood:"",
          review:String(rawEntry.review||"").slice(0,5000),
          favoriteQuote:String(rawEntry.favoriteQuote||"").slice(0,1500),
          favoriteScene:String(rawEntry.favoriteScene||"").slice(0,2000),
          privateNotes:String(rawEntry.privateNotes||"").slice(0,5000),
          updatedAt:typeof rawEntry.updatedAt==="string"?rawEntry.updatedAt:new Date().toISOString()
        };
        if(entry.startedAt||entry.finishedAt||entry.format||entry.mood||entry.review||entry.favoriteQuote||entry.favoriteScene||entry.privateNotes){
          out[id]=entry;
        }
      }
      return out;
    }

    function loadReadingJournalV14(){
      try{return normalizeReadingJournalV14(JSON.parse(localStorage.getItem(READING_JOURNAL_KEY)||"{}"))}
      catch(err){
        console.warn("Lesejournal konnte nicht gelesen werden. Die gespeicherten Daten bleiben unverändert.",err);
        return {};
      }
    }

    function readingJournalSnapshotV14(){
      return JSON.parse(JSON.stringify(readingJournal||{}));
    }

    function journalEntry(id){
      return (readingJournal||{})[String(id)] || null;
    }

    function journalHasContent(entry){
      return !!(entry&&(entry.startedAt||entry.finishedAt||entry.format||entry.mood||entry.review||entry.favoriteQuote||entry.favoriteScene||entry.privateNotes));
    }

    function journalBookCoverHtml(b,klass="journal-row-cover"){
      return b?.cover
        ? `<img loading="lazy" src="${esc(b.cover)}" alt="" onerror="this.hidden=true">`
        : `<span class="${klass}">${esc((b?.title||"Buch").slice(0,28))}</span>`;
    }

    function saveReadingJournalV14(){
      try{
        localStorage.setItem(READING_JOURNAL_KEY,JSON.stringify(readingJournal||{}));
      }catch(err){
        alert("Das Lesejournal konnte nicht gespeichert werden. Prüfe den Speicher oder erstelle ein Backup.");
        throw err;
      }
      markLibraryChanged();
      render();
      if($("journalDialog")?.open) renderJournalDashboard();
    }

    function journalImportPlanV14(data,plan,mode){
      if(!data.hasReadingJournal){
        return mode==="replace" ? readingJournalSnapshotV14() : readingJournalSnapshotV14();
      }
      const result = mode==="merge" ? readingJournalSnapshotV14() : {};
      const validIds=new Set(plan.books.map(b=>String(b.id)));
      for(const [oldId,entry] of Object.entries(data.readingJournal||{})){
        const newId=String(plan.idMap?.get(oldId)||oldId);
        if(!validIds.has(newId)) continue;
        if(mode==="merge" && result[newId] && journalHasContent(result[newId])) continue;
        result[newId]={...entry,updatedAt:entry.updatedAt||new Date().toISOString()};
      }
      return normalizeReadingJournalV14(result);
    }

    function journalYears(){
      const years=new Set([new Date().getFullYear()]);
      Object.values(readingJournal||{}).forEach(e=>{
        if(e.finishedAt) years.add(Number(e.finishedAt.slice(0,4)));
        if(e.startedAt) years.add(Number(e.startedAt.slice(0,4)));
      });
      return [...years].filter(Number.isFinite).sort((a,b)=>b-a);
    }

    function journalBookRows(){
      const byId=new Map(books.map(b=>[String(b.id),b]));
      return Object.entries(readingJournal||{})
        .map(([id,entry])=>({book:byId.get(id),entry,id}))
        .filter(x=>x.book&&journalHasContent(x.entry));
    }

    function finishedRowsForYear(year){
      return journalBookRows()
        .filter(x=>x.entry.finishedAt && Number(x.entry.finishedAt.slice(0,4))===Number(year))
        .sort((a,b)=>String(a.entry.finishedAt).localeCompare(String(b.entry.finishedAt)));
    }

    function pagesForBook(b){
      const n=Number(String(b?.pages||"").replace(/[^\d]/g,""));
      return Number.isFinite(n) && n>0 ? n : 0;
    }

    function formatDateCH(value){
      if(!value) return "kein Datum";
      const d=new Date(`${value}T00:00:00`);
      return Number.isNaN(d.getTime()) ? "kein Datum" : d.toLocaleDateString("de-CH");
    }

    function journalRowMeta(book,entry){
      const bits=[];
      if(entry.finishedAt) bits.push(`Beendet: ${formatDateCH(entry.finishedAt)}`);
      else if(entry.startedAt) bits.push(`Gestartet: ${formatDateCH(entry.startedAt)}`);
      if(book.series) bits.push(`${book.series}${book.volume?` · Band ${book.volume}`:""}`);
      if(book.genre) bits.push(book.genre);
      if(entry.format) bits.push(JOURNAL_FORMAT_LABELS[entry.format]||entry.format);
      if(entry.mood) bits.push(JOURNAL_MOOD_LABELS[entry.mood]||entry.mood);
      return bits.join(" · ");
    }

    function journalBookRow({book,entry,id},extra=""){
      const review=entry.review||entry.favoriteScene||entry.privateNotes||entry.favoriteQuote||"";
      return `<div class="journal-book-row">
        ${journalBookCoverHtml(book)}
        <div>
          <div class="journal-row-title">${esc(book.title||"Ohne Titel")}</div>
          <div class="journal-row-meta">${esc(book.author||"Autor unbekannt")}${journalRowMeta(book,entry)?` · ${esc(journalRowMeta(book,entry))}`:""}</div>
          ${review?`<div class="journal-row-review">${esc(review)}</div>`:""}
          ${extra}
        </div>
        <div class="journal-row-actions">
          <button class="journal-mini-btn" type="button" data-journal-open-book="${esc(id)}">Journal</button>
          <button class="journal-mini-btn" type="button" data-journal-details="${esc(id)}">Buch öffnen</button>
        </div>
      </div>`;
    }

    function renderJournalDashboard(){
      const years=Chronicle.years(journalYears());
      const select=$("journalYearSelect");
      const previous=select.value || String(years[0]);
      select.replaceChildren(...years.map(y=>new Option(String(y),String(y))));
      select.value=years.includes(Number(previous)) ? previous : String(years[0]);
      const year=Number(select.value);

      const rows=finishedRowsForYear(year);
      Chronicle.render(year,rows);
      const totalBooks=rows.length;
      const pages=rows.reduce((sum,x)=>sum+pagesForBook(x.book),0);
      const authors=new Set(rows.map(x=>x.book.author).filter(Boolean));
      const genres=new Map();
      rows.forEach(x=>{
        const g=x.book.genre||"Ohne Genre";
        genres.set(g,(genres.get(g)||0)+1);
      });
      const topGenre=[...genres.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||"–";
      const rated=rows.filter(x=>Number(x.book.rating||0)>0);
      const avgRating=rated.length ? (rated.reduce((s,x)=>s+Number(x.book.rating||0),0)/rated.length).toFixed(1) : "–";
      const quotes=rows.filter(x=>x.entry.favoriteQuote).length;

      $("journalYearTitle").textContent=`${year}`;
      const knownPages=rows.filter(r=>pagesForBook(r.book)).length;
      $("journalYearSubtitle").textContent=totalBooks
        ? `${totalBooks===1?"1 abgeschlossenes Buch":totalBooks+" abgeschlossene Bücher"}${pages?" · "+(knownPages<totalBooks?"mind. ":"")+pages+" Seiten":""}${authors.size?" · "+authors.size+(authors.size===1?" Autor":" Autoren"):""}`
        : "Noch keine Bücher mit Abschlussdatum in diesem Jahr.";

      $("journalStats").innerHTML=[
        ["Bücher gelesen",totalBooks,"mit Abschlussdatum"],
        ["Buchseiten",pages||"–","bekannter Umfang der Abschlüsse"],
        ["Autoren",authors.size,"einzigartige Autoren"],
        ["Ø Bewertung",avgRating,rated.length?`${rated.length} bewertete Bücher`:"noch keine Ratings"],
        ["Top-Genre",topGenre,topGenre==="–"?"noch offen":"meistgelesenes Genre"],
        ["Zitate",quotes,"gespeicherte Lieblingszitate"]
      ].map(([k,v,s])=>`<div class="journal-stat-card"><span>${esc(k)}</span><strong>${esc(v)}</strong><small>${esc(s)}</small></div>`).join("");

      const months=Array.from({length:12},()=>0);
      rows.forEach(x=>{months[Math.max(0,Math.min(11,Number(x.entry.finishedAt.slice(5,7))-1))]++});
      const max=Math.max(1,...months);
      const labels=["Jan","Feb","Mär","Apr","Mai","Jun","Jul","Aug","Sep","Okt","Nov","Dez"];
      $("journalMonths").innerHTML=months.map((n,i)=>`<button type="button" data-month="${i}" class="journal-month"><div class="journal-month-bar" style="height:${Math.max(6,Math.round((n/max)*72))}px;opacity:${n?1:.24}"></div><strong>${n}</strong><span>${labels[i]}</span></button>`).join("");

      if(!$("yearReview").hidden)renderJournalBooks(year,rows);
      if(!$("yearEntries").hidden)renderJournalEntries();
    }

    function renderJournalBooks(year,rows=finishedRowsForYear(year)){
      $("journalYearBooks").innerHTML=rows.length
        ? rows.slice().reverse().map(r=>journalBookRow(r)).join("")
        : `<div class="journal-empty">Noch kein Abschlussdatum für ${year}. Öffne ein Buch und trage im Journal „Beendet am“ ein.</div>`;

    }

    function renderJournalEntries(){
      const all=journalBookRows().sort((a,b)=>String(b.entry.updatedAt||"").localeCompare(String(a.entry.updatedAt||"")));
      $("journalEntries").innerHTML=all.length
        ? all.map(r=>journalBookRow(r)).join("")
        : `<div class="journal-empty">Noch keine Journal-Einträge. Öffne ein Buch und klicke auf „📖 Journal“.</div>`;

      const missing=sortBooksSmart(books.filter(b=>b.status==="read" && !journalEntry(b.id)?.finishedAt));
      $("journalMissingDates").innerHTML=missing.length
        ? missing.map(b=>journalBookRow({book:b,entry:journalEntry(b.id)||{},id:b.id},`<div class="journal-row-review">Dieses Buch ist als gelesen markiert, hat aber noch kein Abschlussdatum.</div>`)).join("")
        : `<div class="journal-empty">Sauber: Alle als gelesen markierten Bücher haben ein Abschlussdatum oder es gibt keine offenen Fälle.</div>`;
    }

    function openJournalDashboard(){
      if(immersiveActive) exitLibraryMode();
      renderJournalDashboard();
      $("journalDialog").showModal();
      $("journalDialog").scrollTop=0;
      $("journalClose").focus({preventScroll:true});
    }

    function closeJournalDashboard(){
      if($("journalDialog").open) $("journalDialog").close();
    }

    function fillJournalEntryForm(bookId){
      const b=books.find(x=>String(x.id)===String(bookId));
      if(!b) return false;
      const entry=journalEntry(bookId)||{};
      $("journalEntryHeading").textContent="Journal · " + (b.title||"Buch");
      $("journalEntryBook").innerHTML=`${journalBookCoverHtml(b)}<div><h3>${esc(b.title||"Ohne Titel")}</h3><p>${esc(b.author||"Autor unbekannt")}${b.series?` · ${esc(b.series)}${b.volume?` · Band ${esc(b.volume)}`:""}`:""}${b.genre?` · ${esc(b.genre)}`:""}</p></div>`;
      $("journalStartedAt").value=entry.startedAt||"";
      $("journalFinishedAt").value=entry.finishedAt||"";
      $("journalFormat").value=entry.format||"";
      $("journalMood").value=entry.mood||"";
      $("journalReview").value=entry.review||"";
      $("journalFavoriteQuote").value=entry.favoriteQuote||"";
      $("journalFavoriteScene").value=entry.favoriteScene||"";
      $("journalPrivateNotes").value=entry.privateNotes||"";
      $("journalEntryDelete").hidden=!journalHasContent(entry);
      $("journalEntryStatus").textContent="";
      return true;
    }

    function openJournalEntry(bookId){
      const b=books.find(x=>String(x.id)===String(bookId));
      if(!b) return;
      journalEntryBookId=String(bookId);
      journalReturnFocus=document.activeElement;
      fillJournalEntryForm(bookId);
      $("journalEntryDialog").showModal();
      $("journalStartedAt").focus({preventScroll:true});
    }

    function closeJournalEntry(){
      if($("journalEntryDialog").open) $("journalEntryDialog").close();
      if(journalReturnFocus?.isConnected) journalReturnFocus.focus({preventScroll:true});
      journalReturnFocus=null;
      journalEntryBookId=null;
    }

    function saveJournalEntry(){
      const id=journalEntryBookId;
      const b=books.find(x=>String(x.id)===String(id));
      if(!id||!b) return;
      const entry={
        startedAt:normalizeDateString($("journalStartedAt").value),
        finishedAt:normalizeDateString($("journalFinishedAt").value),
        format:$("journalFormat").value,
        mood:$("journalMood").value,
        review:$("journalReview").value.trim().slice(0,5000),
        favoriteQuote:$("journalFavoriteQuote").value.trim().slice(0,1500),
        favoriteScene:$("journalFavoriteScene").value.trim().slice(0,2000),
        privateNotes:$("journalPrivateNotes").value.trim().slice(0,5000),
        updatedAt:new Date().toISOString()
      };
      if(entry.startedAt && entry.finishedAt && entry.startedAt>entry.finishedAt){
        $("journalEntryStatus").textContent="Das Startdatum liegt nach dem Abschlussdatum. Bitte korrigieren.";
        return;
      }
      if(journalHasContent(entry)) readingJournal[id]=entry;
      else delete readingJournal[id];

      if(entry.finishedAt && b.status!=="read"){
        b.status="read";
        b.updatedAt=new Date().toISOString();
        try{localStorage.setItem(STORAGE_KEY,JSON.stringify(books))}
        catch(err){alert("Buchstatus konnte nicht gespeichert werden.");return}
      }

      saveReadingJournalV14();
      if($("detailsDialog").open && String(currentDetailBookId)===String(id) && folioMotion.phase==="open"){
        folioRefreshDetails(b);
      }
      $("journalEntryStatus").textContent="Journal gespeichert ✓";
      $("journalEntryDelete").hidden=false;
      renderJournalDashboard();
    }

    function deleteJournalEntry(){
      const id=journalEntryBookId;
      if(!id||!journalEntry(id)) return;
      if(!confirm("Diesen Journal-Eintrag löschen? Das Buch selbst bleibt erhalten.")) return;
      delete readingJournal[id];
      saveReadingJournalV14();
      closeJournalEntry();
      if($("journalDialog").open) renderJournalDashboard();
    }

    document.addEventListener("click",e=>{
      const open=e.target.closest("[data-journal-open-book]");
      if(open){openJournalEntry(open.dataset.journalOpenBook);return}
      const details=e.target.closest("[data-journal-details]");
      if(details){closeJournalDashboard();openDetails(details.dataset.journalDetails);return}
    });
    $("journalBtn").addEventListener("click",openJournalDashboard);
    $("journalClose").addEventListener("click",closeJournalDashboard);
    $("journalDialog").addEventListener("cancel",e=>{e.preventDefault();closeJournalDashboard()});
    $("journalYearSelect").addEventListener("change",renderJournalDashboard);
    $("journalEntryClose").addEventListener("click",closeJournalEntry);
    $("journalEntryCancel").addEventListener("click",closeJournalEntry);
    $("journalEntryDialog").addEventListener("cancel",e=>{e.preventDefault();closeJournalEntry()});
    $("journalEntryDelete").addEventListener("click",deleteJournalEntry);
    $("journalEntryForm").addEventListener("submit",e=>{
      e.preventDefault();
      saveJournalEntry();
    });


    initCinematicParallax();
    applyThemeUi();
    applyOverviewUi();
    applyViewToggleUi();
    render();
    renderBackupReminder();
