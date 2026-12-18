(()=>{
  const vault=$("vault"),detail=$("vaultDetail");
  const tiers=["Gewöhnlich","Selten","Episch","Legendär"],points=[10,25,50,100];
  const symbols={
    book:"M24 37Q15 31 5 33V11Q15 9 24 15Q33 9 43 11V33Q33 31 24 37V15M10 17L18 19M30 19L38 17M10 23L18 25M30 25L38 23",
    tower:"M9 40H39M13 40L16 19L11 14V7H17V12H21V7H27V12H31V7H37V14L32 19L35 40M16 19H32M21 40V31Q24 25 27 31V40",
    crown:"M9 32L5 13L16 22L24 6L32 22L43 13L39 32ZM10 37H38M24 21V26",
    star:"M24 4L29 18L44 24L29 30L24 44L19 30L4 24L19 18ZM9 9L13 13M35 35L39 39M9 39L13 35M35 13L39 9",
    flame:"M24 42C3 41 5 20 16 13Q15 20 21 22Q30 14 23 4C44 15 47 40 24 42ZM24 42Q15 35 26 26Q32 36 24 42",
    sand:"M10 5H38M10 43H38M14 5Q13 17 24 24Q35 31 34 43M34 5Q35 17 24 24Q13 31 14 43M18 14H30M18 38L24 33L30 38",
    quill:"M6 42L33 15M13 35Q5 11 42 6L38 19L31 20L35 23Q29 33 13 35ZM24 41H41",
    moon:"M33 37A18 18 0 1 1 21 6A17 17 0 0 0 33 37ZM33 7V21M26 14H40M39 24V30M36 27H42",
    lock:"M13 21H35V39H13ZM17 21V15A7 7 0 0 1 31 15V21M24 28V32"
  };
  function medal(icon,tier){
    return '<svg class="sigil" viewBox="0 0 72 78" aria-hidden="true"><path fill="currentColor" opacity=".62" d="M18 44L11 77L26 69L33 77L36 48L39 77L46 69L61 77L54 44Z"/><path fill="#14221e" stroke="currentColor" stroke-width="2" d="M36 2L54 7L67 20V48L54 61L36 66L18 61L5 48V20L18 7Z"/><circle cx="36" cy="34" r="27" stroke="currentColor" fill="none" stroke-dasharray="2 3"/><path transform="translate(12 10)" d="'+symbols[icon]+'" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'+
      Array.from({length:tier+1},(_,i)=>'<path fill="currentColor" d="M'+(36+7*i-tier*3.5)+' 59l3 3-3 3-3-3Z"/>').join("")+'</svg>';
  }
  function calculate(sessions=ReadingSessions.memorySnapshot().entries){
    const owned=books.filter(b=>b.status!=="wishlist");
    const read=owned.filter(b=>b.status==="read"||journalEntry(b.id)?.finishedAt);
    const counts=new Map();
    let maxSeries=0;
    for(const b of read){
      const key=seriesKey(b.series||"");
      if(!key)continue;
      counts.set(key,(counts.get(key)||0)+1);
      maxSeries=Math.max(maxSeries,counts.get(key));
    }
    const days=new Set();
    let time=0,marathon=0,night=0;
    for(const s of sessions){
      const d=new Date(s.endedAt);
      days.add(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
      time+=s.durationMs;
      marathon=Math.max(marathon,s.durationMs);
      if(d.getHours()<4)night++;
    }
    let best=0,run=0,last;
    for(const day of [...days].sort((a,b)=>a-b)){
      run=day===last+1?run+1:1;
      best=Math.max(best,run);
      last=day;
    }
    const stats={
      books:read.length,pages:read.reduce((n,b)=>n+pagesForBook(b),0),
      series:maxSeries,worlds:counts.size,days:days.size,streak:best,
      hours:Math.floor(time/3600000),night,marathon:Math.floor(marathon/60000),
      quotes:owned.filter(b=>journalEntry(b.id)?.favoriteQuote?.trim()).length,
      reviews:owned.filter(b=>journalEntry(b.id)?.review?.trim()).length,
      giant:read.filter(b=>pagesForBook(b)>=1000).length
    };
    const list=[];
    function group(key,icon,unit,goals,hint){
      for(const [tier,goal,name] of goals){
        const value=stats[key];
        list.push({id:key+"-"+goal,icon,unit,name,tier,goal,value,won:value>=goal,hint});
      }
    }
    group("books","book","gelesene Bücher",[[0,1,"Erstes Kapitel"],[1,10,"Bücherjäger"],[2,50,"Bibliothekar"],[3,100,"Herr der Regale"],[3,250,"Hüter der Ewigkeit"]]);
    group("pages","tower","Seiten in gelesenen Büchern",[[0,1000,"Blätterwanderer"],[1,10000,"Seitenritter"],[2,50000,"Turmwächter"],[3,100000,"Archivar der Unendlichkeit"]]);
    group("series","crown","gelesene Bücher derselben Reihe",[[1,3,"Trilogieheld"],[2,7,"Sagenhüter"],[3,12,"König der Sagen"]]);
    group("worlds","star","Reihen mit gelesenem Band",[[0,2,"Grenzgänger"],[2,10,"Weltenwanderer"]]);
    group("days","sand","Tage mit Lese-Session",[[0,1,"Zeitreisender"],[2,50,"Chronist"]]);
    group("streak","flame","Lesetage in Folge",[[0,3,"Funke"],[1,7,"Flammenhüter"],[3,30,"Ewige Flamme"]]);
    group("hours","sand","volle Lesestunden",[[1,10,"Stundensammler"],[3,100,"Meister der Zeit"]]);
    group("reviews","quill","Bücher mit Rezension",[[0,1,"Federkiel"],[2,10,"Literaturkritiker"]]);
    group("quotes","quill","Bücher mit Lieblingszitat",[[1,5,"Wortschatzhüter"]]);
    group("night","moon","Session mit Ende zwischen 0 und 4 Uhr",[[1,1,"Nachtwache"]],"Manche Geschichten enden erst nach Mitternacht.");
    group("marathon","flame","Minuten in einer Session",[[2,120,"Im Bann der Seiten"]],"Verlier dich für ein paar Stunden in einem Buch.");
    group("giant","tower","gelesene Bücher mit je mindestens 1’000 Seiten",[[3,3,"Titanenbezwinger"]],"Drei gewaltige Bände warten auf dich.");
    return list;
  }
  window.readerAwards=calculate;
  let list=[],filter="all",current;
  const num=n=>n.toLocaleString("de-CH");
  const secret=a=>a.hint&&!a.won;
  const bar=percent=>'<span class="award-bar"><i style="width:'+percent+'%"></i></span>';
  function summary(all){
    const unlocked=all.filter(a=>a.won);
    const xp=unlocked.reduce((sum,a)=>sum+points[a.tier],0);
    const title=unlocked.find(a=>a.id===localStorage.getItem(READER_TITLE_KEY));
    return {unlocked,xp,title,level:1+Math.floor(xp/100)};
  }
  window.readerSummary=sessions=>summary(calculate(sessions));
  function profile(){
    const {unlocked,xp,title,level}=summary(list);
    const done=unlocked.length===list.length;
    $("vaultProfile").innerHTML=medal(title?.icon||"crown",title?.tier??0)+
      '<div><small>LEVEL '+level+'  ·  '+num(xp)+' EP</small><h3>'+(title?.name||"Leser")+'</h3>'+
      bar(done?100:xp%100)+'<span>'+unlocked.length+' / '+list.length+' erreicht'+(done?' · Vollständig':' · '+(100-xp%100)+' EP bis Level '+(2+Math.floor(xp/100)))+'</span></div>';
  }
  function show(){
    for(const b of $("vaultFilters").children)b.setAttribute("aria-pressed",b.dataset.state===filter);
    const cards=list.filter(a=>filter==="all"||a.won===(filter==="won"));
    if(filter==="next")cards.sort((a,b)=>Number(!!a.hint)-Number(!!b.hint)||b.value/b.goal-a.value/a.goal);
    $("vaultList").innerHTML=cards.map(a=>{
      const hidden=secret(a);
      return '<button data-award="'+a.id+'" data-tier="'+a.tier+'" class="'+(a.won?"won":"locked")+'">'+
        medal(hidden?"lock":a.icon,a.tier)+'<small>'+tiers[a.tier]+'</small><strong>'+(hidden?"Geheim":a.name)+'</strong>'+
        (hidden?'<span>Hinweis ansehen</span>':a.won?'<span>✓ Erreicht · '+points[a.tier]+' EP</span>':bar(a.value/a.goal*100)+'<span>'+num(a.value)+' / '+num(a.goal)+' '+a.unit+'</span>')+'</button>';
    }).join("")||'<p>'+(filter==="won"?"Noch keine Trophäen. Unter «Offen» findest du deine nächsten Ziele.":"Alle Trophäen erreicht!")+'</p>';
  }
  function inspect(a){
    current=a;
    const hidden=secret(a),active=localStorage.getItem(READER_TITLE_KEY)===a.id;
    detail.dataset.tier=a.tier;
    detail.innerHTML='<button id="awardClose" aria-label="Schliessen">×</button>'+medal(hidden?"lock":a.icon,a.tier)+
      '<small>'+tiers[a.tier]+' · '+points[a.tier]+' EP</small><h2 id="awardName">'+(hidden?"Geheimer Erfolg":a.name)+'</h2><p>'+
      (hidden?a.hint:num(a.goal)+' '+a.unit+'</p>'+bar(Math.min(100,a.value/a.goal*100))+'<p>'+(a.won?"✓ Erreicht":"Fortschritt")+' · '+num(a.value)+' / '+num(a.goal))+'</p>'+
      (a.won?'<button id="wearTitle">'+(active?"Titel ablegen":"Als Titel tragen")+'</button>':'');
    const reward=Atelier.rewards.find(r=>r.award===a.id);
    if(reward){
      const text=document.createElement("p");
      text.textContent=(a.won?"Für dein Regal freigeschaltet · ":"Regal-Belohnung · ")+reward.label;
      detail.append(text);
    }
    detail.showModal();
  }
  $("trophyBtn").onclick=()=>{
    list=calculate();filter="all";profile();show();vault.showModal();
    vault.querySelector(".vault-body").scrollTop=0;
  };
  $("vaultClose").onclick=()=>vault.close();
  $("vaultFilters").onclick=e=>{if(e.target.dataset.state){filter=e.target.dataset.state;show()}};
  $("vaultList").onclick=e=>{
    const id=e.target.closest("button")?.dataset.award;
    if(id)inspect(list.find(a=>a.id===id));
  };
  detail.onclick=e=>{
    if(e.target.id==="awardClose")detail.close();
    if(e.target.id==="wearTitle"&&current.won){
      try{
        const id=current.id;
        localStorage.setItem(READER_TITLE_KEY,localStorage.getItem(READER_TITLE_KEY)===id?"":id);
        markLibraryChanged();
      }catch{alert("Der Titel konnte nicht gespeichert werden.");return}
      detail.close();profile();vault.querySelector(".vault-body").scrollTop=0;
    }
  };
})();
