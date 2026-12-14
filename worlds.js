/* The atlas is a view of the existing books, never a second copy of the library. */
(() => {
  const dialog=$("worlds"), list=$("worldCards"), page=$("worldPage");
  const scroller=$("worldScroll"), query=$("worldQuery");
  const themes={
    orbit:"Roter Planet", peaks:"Sturmgipfel", forest:"Nebelwald",
    sea:"Inseltempel", keep:"Mondfestung"
  };
  let current="", listOffset=0, worlds=new Map();

  function themeFor(key,choice){
    if(Object.hasOwn(themes,choice)) return choice;
    if(/red rising|rot(er|e) aufstand/.test(key)) return "orbit";
    if(/sturmlicht|stormlight/.test(key)) return "peaks";
    if(/mistborn|nebelgeboren/.test(key)) return "forest";
    if(/percy jackson|helden des olymp/.test(key)) return "sea";
    if(/askir|vampir|rad der zeit/.test(key)) return "keep";
    return Object.keys(themes)[stableHash(key)%5];
  }

  // Small, local panoramas scale with the card. No remote assets or story data.
  function landscape(theme){
    const stars=Array.from({length:44},(_,i)=>
      `<circle cx="${(i*97+13)%480}" cy="${(i*i*13+7)%106}" r="${i%7===0?1.3:.65}"/>`).join("");
    const sun='<circle cx="364" cy="76" r="48" fill="currentColor"/>';
    const mountains='<path fill="var(--far)" d="M0 135 65 100 97 114 171 74 226 117 270 101 294 114 354 84 389 105 452 68 480 81V200H0Z"/>';
    const ground='<path fill="var(--near)" d="M0 130 85 122 155 150 235 157 305 142 345 117 402 110 480 138V200H0Z"/>';
    const tree='<path d="M0 0 -8 21 -4 19 -14 34 -8 31 -19 49 -2 46 -2 60 2 60 2 46 19 49 8 31 14 34 4 19 8 21Z"/>';
    let art="";
    if(theme==="orbit"){
      art=`<g transform="rotate(-22 366 80)">
        <ellipse cx="366" cy="80" rx="120" ry="19" fill="none" stroke="currentColor"/>
        <circle cx="366" cy="80" r="64" fill="#e76b40"/>
        <path d="M316 40Q366 68 428 65Q447 152 350 142Q288 121 316 40" fill="#942b2b"/>
        <path d="M300 74Q363 117 433 74M318 101Q348 119 419 98" fill="none" stroke="#732531" stroke-width="6"/>
        <path d="M246 80a120 19 0 0 0 240 0" fill="none" stroke="#ffda99" stroke-width="3"/>
        </g><circle cx="268" cy="31" r="8" fill="currentColor"/>${ground}`;
    }else if(theme==="sea"){
      art=sun+mountains+`<path fill="#216677" d="M0 122H480V200H0Z"/>
        <path stroke="#eaba7e" stroke-width="2" d="M295 130h116m-98 7h83m-70 9h48m-59 7h84"/>
        <path fill="var(--near)" d="M223 171 294 142 352 124 430 124 480 97V200H223Z"/>
        <path fill="var(--near)" d="M331 82 383 60 438 82Z M337 85H432V91H337Z M330 120H441V127H330Z"/>
        <path stroke="var(--near)" stroke-width="8" d="M345 89v33m20-33v33m20-33v33m20-33v33m20-33v33"/>`;
    }else if(theme==="peaks"){
      art=`<path d="M342 0 308 50 335 44 297 107 350 36 323 42Z" fill="currentColor"/>
        ${mountains}<path fill="var(--near)" d="M0 141 192 121 278 153 373 38 408 95 430 70 480 110V200H0Z"/>
        <path fill="#b6d3ee" d="M373 38 338 81 362 67 353 91 374 61 397 79Z M430 70 414 89 428 82 449 88Z"/>`;
    }else if(theme==="forest"){
      art=sun+mountains;
      for(let i=0;i<20;i++){
        art+=`<g fill="${i<10?"var(--far)":"var(--near)"}" transform="translate(${i*73%495} ${28+(i*53)%80}) scale(${1.3+i%4*.3})">${tree}</g>`;
      }
      art+='<path d="M0 118Q165 83 340 129T500 106V200H0Z" fill="#cadcca" opacity=".25"/>';
    }else{
      art=sun+mountains+ground+`<path fill="var(--near)" d="M316 138V81H311L326 53 341 81H336V94H349V56H344L361 24 378 56H373V81H389V70H384L400 45 416 70H411V132Z"/>
        <path stroke="currentColor" stroke-width="3" d="M326 89v7m34-29v9m40 9v9m-41 10v14"/>
        <path fill="var(--near)" d="M361 32V8l23 5-21 6Z"/>`;
    }
    return `<svg class="atlas-art" viewBox="0 0 480 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><g fill="#fff6cf" opacity=".8">${stars}</g>${art}</svg>`;
  }

  function collect(){
    const meta=loadJsonStorage(SERIES_META_KEY,{});
    worlds=new Map();
    for(const b of books){
      const name=String(b.series||"").trim(), key=seriesKey(name);
      if(!key) continue;
      if(!worlds.has(key)) worlds.set(key,{name,key,design:meta[key]?.design ? WorldDesign.clean(meta[key].design) : null,items:[],theme:themeFor(key,meta[key]?.landscape)});
      worlds.get(key).items.push(b);
    }
    for(const w of worlds.values()){
      w.items=sortBooksSmart(w.items);
      w.owned=w.items.filter(b=>b.status!=="wishlist");
      w.read=w.owned.filter(b=>b.status==="read").length;
      w.active=w.owned.find(b=>b.status==="reading");
      w.author=[...new Set(w.items.map(b=>b.author).filter(Boolean))].join(" · ");
    }
  }
  function banner(w,tag){
    const progress=w.owned.length ? Math.round(w.read/w.owned.length*100) : 0;
    const summary=w.owned.length ? `${w.read} von ${w.owned.length} gelesen` : "Auf der Wunschliste";
    return `<${tag} class="atlas-scene" data-realm="${esc(w.key)}" data-theme-id="${w.theme}" ${tag==="button"?`data-key="${esc(w.key)}"`:""}>
      ${landscape(w.theme)}
      <span class="atlas-label">${w.active?"Wird gelesen":esc(w.author||"Buchreihe")}</span>
      <strong>${esc(w.name)}</strong>
      <span class="atlas-summary">${summary}</span>
      <span class="atlas-line"><i style="width:${progress}%"></i></span>
    </${tag}>`;
  }
  function gallery(){
    const q=seriesKey(query.value);
    const rows=[...worlds.values()].filter(w=>seriesKey(w.name+" "+w.author).includes(q))
      .sort((a,b)=>Number(!!b.active)-Number(!!a.active)||a.name.localeCompare(b.name,"de"));
    list.innerHTML=rows.map(w=>banner(w,"button")).join("")||
      `<p>${worlds.size?"Keine passende Welt gefunden.":"Trage bei einem Buch unter „Bearbeiten“ eine Reihe ein. Daraus entsteht hier automatisch deine erste Welt."}</p>`;
    WorldDesign.decorate(list,worlds);
  }
  function bookRow(b){
    const art=b.cover?`<img src="${esc(b.cover)}" loading="lazy" alt="" onerror="this.remove()">`:"";
    const state=statusLabel(b.status||"unread");
    return `<button class="atlas-book" data-id="${esc(b.id)}">
      <span class="atlas-cover" aria-hidden="true">✧${art}</span><span>
        <small>${b.volume?"Band "+esc(b.volume)+" · ":""}${esc(state)}</small>
        <strong>${esc(b.title||"Ohne Titel")}</strong>
        ${b.status==="reading"&&b.pages?`<small>Seite ${esc(b.currentPage||0)} von ${esc(b.pages)}</small>`:""}
      </span><span aria-hidden="true">›</span></button>`;
  }
  function detail(w){
    const people=CharacterNetwork.backup().characters.filter(c=>seriesKey(c.series)===w.key);
    const counts=[Worldbuilding.countForSeries(w.name),people.length,WorldTimeline.countForSeries(w.name)];
    page.innerHTML=banner(w,"div")+`
      <div class="atlas-tools"><button data-action="design">Welt gestalten</button>
        <select id="worldTheme" aria-label="Landschaft">${Object.entries(themes).map(([id,label])=>`<option value="${id}" ${id===w.theme?"selected":""}>${label}</option>`).join("")}</select>
      </div>
      <div id="worldMessage" role="status"></div>
      ${w.active?`<button class="atlas-resume" data-action="resume">Weiterlesen · ${esc(w.active.title)}</button>`:""}
      <div class="atlas-portals">
        ${["Reihen-Chronik","Charakter-Netz","Ereignisse"].map((label,i)=>
          `<button data-action="${["lore","network","timeline"][i]}" ${i===1&&!w.owned.length&&!people.length?"disabled":""}>
            <strong>${counts[i]}</strong>${label}</button>`).join("")}
      </div>
      ${!w.owned.length&&!people.length?"<p>Das Charakter-Netz wird mit dem ersten Band im Regal verfügbar.</p>":""}
      <div class="atlas-heading"><h3>Bände</h3>${w.owned.length?'<button data-action="manage">Reihe verwalten</button>':""}</div>
      <div class="atlas-books">${w.items.map(bookRow).join("")}</div>`;
    WorldDesign.palette(page,w.design||{});
    WorldDesign.decorate(page,worlds);
    if(w.design?.background)$("worldTheme").hidden=true;
  }
  function show(key){
    const w=worlds.get(key);
    current=w ? key : "";
    $("worldIndex").hidden=!!w;
    page.hidden=!w;
    $("worldBack").hidden=!w;
    $("worldTitle").textContent=w?"Welt":"Meine Welten";
    if(w) detail(w); else gallery();
    scroller.scrollTop=w?0:listOffset;
  }
  function open(series=""){
    if($("seriesDialog").open) $("seriesDialog").close();
    collect();
    if(!dialog.open){
      listOffset=0;
      query.value="";
      dialog.showModal();
    }
    show(seriesKey(series));
    (current?$("worldBack"):$("worldClose")).focus({preventScroll:true});
  }
  $("worldsBtn").addEventListener("click",()=>open());
  $("worldClose").onclick=()=>dialog.close();
  function back(){
    const key=current;
    show("");
    [...list.children].find(el=>el.dataset.key===key)?.focus({preventScroll:true});
  }
  $("worldBack").onclick=back;
  dialog.addEventListener("cancel",e=>{if(current){e.preventDefault();back()}});
  query.oninput=gallery;
  list.onclick=e=>{
    const btn=e.target.closest("[data-key]");
    if(!btn)return;
    listOffset=scroller.scrollTop;
    show(btn.dataset.key);
    $("worldBack").focus({preventScroll:true});
  };
  page.onchange=e=>{
    if(e.target.id!=="worldTheme") return;
    const w=worlds.get(current), value=e.target.value;
    if(!w||!Object.hasOwn(themes,value)) return;
    const meta=loadJsonStorage(SERIES_META_KEY,{});
    try{
      saveJsonStorage(SERIES_META_KEY,{...meta,[current]:{...meta[current],landscape:value}});
    }catch{
      e.target.value=w.theme;
      $("worldMessage").textContent="Landschaft konnte nicht gespeichert werden.";
      return;
    }
    w.theme=value;
    page.querySelector(".atlas-scene").outerHTML=banner(w,"div");
    WorldDesign.decorate(page,worlds);
    markLibraryChanged();
  };
  page.onclick=e=>{
    const btn=e.target.closest("button"), w=worlds.get(current);
    if(!btn||!w)return;
    if(btn.hasAttribute("data-id")){openDetails(btn.dataset.id);return}
    switch(btn.dataset.action){
      case "design": WorldDesign.edit(w,banner);break;
      case "resume": ReadingSessions.open(w.active.id);break;
      case "manage": openSeriesDetails(w.name);break;
      case "network": {
        const exact=CharacterNetwork.backup().characters.find(c=>seriesKey(c.series)===w.key);
        CharacterNetwork.open({series:exact?.series||w.owned.at(-1)?.series});
        break;
      }
      case "lore": Worldbuilding.open({series:w.name});break;
      case "timeline": WorldTimeline.open({series:w.name});break;
    }
  };
  dialog.addEventListener("close",()=>{
    if(!dialog.open){
      page.replaceChildren();
      list.replaceChildren();
      worlds.clear();
    }
  });
  // Refresh counts after editing another module without losing the reader's place.
  document.addEventListener("close",e=>{
    if(!dialog.open||e.target===dialog||document.querySelector("dialog[open]:not(#worlds)")) return;
    const top=scroller.scrollTop;
    const focused=document.activeElement;
    collect();
    show(current);
    scroller.scrollTop=top;
    if(focused?.matches(".atlas-book,button[data-action]")){
      const replacement=[...page.querySelectorAll("button")].find(btn=>
        focused.dataset.id ? btn.dataset.id===focused.dataset.id : btn.dataset.action===focused.dataset.action);
      replacement?.focus({preventScroll:true});
    }
  },true);
  window.Worlds={open};
})();
