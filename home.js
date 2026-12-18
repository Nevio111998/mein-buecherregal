window.Home=(()=>{
  const view=$("homeView"),content=$("homeContent"),pref=$("homeDefault");
  const key="shelf_start_home";
  let chosen="",featured,shownDay,offset=0;
  const sky=`<svg class="home-sky" aria-hidden="true" viewBox="0 0 480 260" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="homeDusk" x2="0" y2="1">
        <stop stop-color="#101c35"/><stop offset=".51" stop-color="#805675"/><stop offset=".75" stop-color="#f4a86b"/><stop offset="1" stop-color="#2e1d31"/>
      </linearGradient>
      <radialGradient id="homeMoon"><stop stop-color="#ffd58e" stop-opacity=".56"/><stop offset="1" stop-color="#ffe7ae" stop-opacity="0"/></radialGradient>
      <pattern id="homeStars" width="99" height="71" patternUnits="userSpaceOnUse">
        <path stroke="#fff0c4" d="M23 20h1m38 13h1m27 25h1M43 57h.7M4 34h1M76 5h.6"/>
      </pattern>
    </defs>
    <path fill="url(#homeDusk)" d="M0 0H480V260H0z"/>
    <path fill="url(#homeStars)" d="M0 0H480V134H0z"/>
    <circle cx="411" cy="63" r="86" fill="url(#homeMoon)"/>
    <circle cx="411" cy="63" r="28" fill="#ffe7b4"/>
    <path fill="#513c58" d="M0 153L180 84L242 165L324 111L351 134L383 119L461 166L480 144V260H0Z"/>
    <path fill="#32273f" d="M0 102L166 176L250 132L356 191L462 128L480 136V260H0Z"/>
    <path fill="#1e1b31" d="M0 198L277 157L357 188L385 148L408 145V112H404L414 92L423 112H420V126H429V91H425L437 55L449 91H445V121H452V105H449L457 82L466 105H463V136L480 124V260H0Z"/>
    <path fill="#ffc478" d="M435 99h3v8h-3zM413 119h2v5h-2zM456 111h2v6h-2zM439 128h3v6h-3z"/>
    <path fill="#0c1420" d="M0 173L134 201L278 218L371 208L480 151V260H0Z"/>
  </svg>`;
  function cover(b){
    return '<button class="home-jacket" data-details="'+esc(b.id)+'" aria-label="'+esc(b.title)+' öffnen"><span>'+esc(b.title)+'</span>'+
      (b.cover?'<img alt="" src="'+esc(b.cover)+'">':'')+'</button>';
  }
  const stamp=b=>Date.parse(b.updatedAt||b.createdAt)||0;
  function hero(owned,sessions,active){
    const recent=new Map();
    for(const s of sessions)recent.set(s.bookId,Math.max(recent.get(s.bookId)||0,Date.parse(s.endedAt)));
    const rank=b=>recent.get(String(b.id))||0;
    const reading=owned.filter(b=>b.status==="reading").sort((a,b)=>rank(b)-rank(a)||stamp(b)-stamp(a));
    const underway=active&&owned.find(b=>String(b.id)===active.bookId);
    const unread=sortBooksSmart(owned.filter(b=>b.status==="unread"));
    const b=featured=underway||reading.find(b=>String(b.id)===chosen)||reading[0]||unread[0];
    if(active&&!underway)return '<small>OFFENE SESSION</small><h2>'+esc(active.bookTitle||"Lese-Session")+'</h2><button class="home-action" data-open="readingSessionsBtn">Zur Session</button>';
    if(!b)return '<small>DEINE BIBLIOTHEK</small><h2>'+(owned.length?"Zeit für ein neues Kapitel":"Dein erstes Buch")+'</h2><button class="home-action" data-open="addBtn">Buch hinzufügen</button>';
    const pages=Number(b.pages)||0,page=Number(b.currentPage)||0;
    const progress=pages>0?'<div class="home-progress"><i style="width:'+readingPercent(b)+'%"></i></div><div>Seite '+page+' von '+pages+' · '+readingPercent(b)+' %</div>':page?'Seite '+page:'';
    const selector=!active&&reading.length>1?'<select id="homeChoose" aria-label="Aktuelles Buch wechseln">'+reading.map(r=>'<option value="'+esc(r.id)+'" '+(r===b?'selected':'')+'>'+(r===b?"Buch wechseln · ":"")+esc(r.title)+'</option>').join("")+'</select>':'';
    return '<div class="home-book">'+cover(b)+'<div><small>'+(active?"OFFENE SESSION":reading.length?"GERADE AM LESEN":"AUS DEINEM REGAL")+'</small><h2>'+esc(b.title)+'</h2>'+
      '<div>'+esc(b.author)+'</div>'+progress+'</div></div><div class="home-actions"><button id="homeRead" class="home-action">'+
      (active?"Zur Session":reading.length?"Weiterlesen":"Lesen starten")+' ›</button>'+
      (b.series?'<button id="homeWorld">Zur Welt</button>':'')+'</div>'+selector;
  }
  function week(entries,now){
    const buckets=new Map();
    for(let i=6;i>=0;i--){
      const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i);
      buckets.set(d.toDateString(),{d,ms:0});
    }
    for(const s of entries){
      const bucket=buckets.get(new Date(s.endedAt).toDateString());
      if(bucket)bucket.ms+=s.durationMs;
    }
    const days=[...buckets.values()],max=Math.max(1,...days.map(d=>d.ms));
    const total=days.reduce((n,d)=>n+d.ms,0),min=Math.round(total/60000);
    const time=total&&min===0?"&lt;1 min":min>=60?Math.floor(min/60)+" h "+min%60+" min":min+" min";
    return '<button class="home-week" data-open="journalBtn"><span><strong>'+time+'</strong> in 7 Tagen<small>Chronik ›</small></span><span class="home-bars">'+days.map(({d,ms},i)=>
      '<span title="'+Math.round(ms/60000)+' min"><i style="height:'+(3+ms/max*29)+'px"></i>'+(i===6?"Heute":["So","Mo","Di","Mi","Do","Fr","Sa"][d.getDay()])+'</span>').join("")+'</span></button>';
  }
  function refresh(){
    if(view.hidden)return;
    const now=new Date(),owned=books.filter(b=>b.status!=="wishlist");
    shownDay=now.toDateString();
    const sessions=ReadingSessions.memorySnapshot();
    const {level,title}=readerSummary(sessions.entries);
    const favorites=owned.filter(b=>b.favorite).sort((a,b)=>stamp(b)-stamp(a));
    const picks=favorites.length?favorites:owned.slice().sort((a,b)=>stamp(b)-stamp(a));
    const stats=[["owned",owned.length,"Im Regal"],["read",owned.filter(b=>b.status==="read").length,"Gelesen"],["unread",owned.filter(b=>b.status==="unread").length,"Ungelesen"]];
    content.innerHTML='<section class="home-hero">'+sky+hero(owned,sessions.entries,sessions.active)+'</section>'+
      '<div class="home-stats">'+stats.map(([id,n,label])=>'<button data-status="'+id+'"><strong>'+n+'</strong>'+label+'</button>').join("")+'</div>'+
      '<div class="home-row">'+week(sessions.entries,now)+
      '<button class="home-awards" data-open="trophyBtn"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 7h24v7q0 15-12 16-12-1-12-16zM12 11H5q0 12 11 12M36 11h7q0 12-11 12M24 30v9M16 41h16M24 11l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z"/></svg><strong>Level '+level+'</strong><span>Trophäen ›</span></button></div>'+
      (picks.length?'<section class="home-picks"><h2>'+(favorites.length?"Deine Favoriten":"Zuletzt bearbeitet")+'</h2><div>'+picks.slice(0,5).map(cover).join("")+'</div></section>':"");
    if(title){
      const badge=document.createElement("small");
      badge.className="home-title";
      badge.textContent=title.name;
      content.querySelector(".home-awards strong").after(badge);
    }
    $("homeBackup").hidden=$("backupDue").hidden;
  }
  content.addEventListener("error",e=>{if(e.target.tagName==="IMG")e.target.remove()},true);
  content.onchange=e=>{if(e.target.id==="homeChoose"){chosen=e.target.value;refresh();$("homeChoose")?.focus({preventScroll:true})}};
  function display(home){
    view.hidden=!home;
    document.body.classList.toggle("at-home",home);
    $("homeShelf").hidden=!home;
    $("libraryModeBtn").hidden=home;
    for(const b of document.querySelectorAll('#dock [data-go="shelves"],#dock [data-go="homeBtn"]')){
      if((b.dataset.go==="homeBtn")===home)b.setAttribute("aria-current","page");
      else b.removeAttribute("aria-current");
    }
    if(home)refresh();
  }
  function leave(){
    if(view.hidden)return false;
    display(false);
    window.scrollTo(0,offset);
    return true;
  }
  $("homeBtn").onclick=()=>{
    if(immersiveActive)return;
    if(view.hidden)offset=scrollY;
    display(true);window.scrollTo(0,0);
  };
  $("homeShelf").onclick=leave;
  $("homeBackup").onclick=()=>$("moreExportBtn").click();
  content.onclick=e=>{
    const btn=e.target.closest("button");
    if(!btn)return;
    const {details,status,open}=btn.dataset;
    if(details)openDetails(details,e);
    else if(open)$(open).click();
    else if(btn.id==="homeRead")ReadingSessions.open(featured.id);
    else if(btn.id==="homeWorld")Worlds.open(featured.series);
    else if(status){
      leave();
      $("filter").value=status;$("search").value="";$("groupBy").value="none";
      render();window.scrollTo(0,0);
    }
  };
  for(const id of ["collectionsBtn","decorBtn"])$(id).addEventListener("click",leave,true);
  document.addEventListener("close",e=>{
    if(e.target.id!=="drawer"&&!document.querySelector("dialog[open]"))refresh();
  },true);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
  window.addEventListener("focus",()=>{if(shownDay!==new Date().toDateString())refresh()});
  pref.checked=localStorage.getItem(key)==="1";
  pref.onchange=()=>{
    try{localStorage.setItem(key,pref.checked?"1":"0")}
    catch{pref.checked=!pref.checked;alert("Startansicht konnte nicht gespeichert werden.")}
  };
  display(pref.checked);
  return {leave};
})();
