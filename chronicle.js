// Derived views only. Session time belongs to the local end date, as in ReadingSessions.
const Chronicle=(()=>{
  const months="Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split(" ");
  const pad=n=>String(n).padStart(2,"0");
  const dateKey=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join("-");
  const duration=ms=>{
    if(ms>0&&ms<30000)return "<1 min";
    const n=Math.round(ms/60000);
    return n<60?n+" min":Math.floor(n/60)+" h"+(n%60?" "+n%60+" min":"");
  };
  let year,month,selected,days,byId;
  const dialog=$("journalDialog");
  $("yearMonth").replaceChildren(...months.map((m,i)=>new Option(m,i)));
  function panel(id){
    for(const btn of $("yearNav").children){
      const on=btn.dataset.panel===id;
      btn.setAttribute("aria-pressed",on);
      $(btn.dataset.panel).hidden=!on;
    }
    $("journalYearSelect").hidden=id==="yearEntries";
    if(id==="yearStats")ReadingStats.render(year,days);
    if(id==="yearEntries")renderJournalEntries();
    if(id==="yearReview")renderJournalBooks(year);
    dialog.scrollTop=0;
  }
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    panel("yearCalendar");
    for(const id of ["journalYearBooks","journalEntries","journalMissingDates","yearCovers"])$(id).replaceChildren();
    days=byId=null;
    year=undefined;
  });
  $("yearNav").onclick=e=>{if(e.target.dataset.panel)panel(e.target.dataset.panel)};
  function years(existing){
    const missing=books.filter(b=>b.status==="read"&&!journalEntry(b.id)?.finishedAt).length;
    $("yearMissing").hidden=!missing;
    $("yearMissing").textContent=missing===1?"1 Buch ohne Abschlussdatum ergänzen ›":missing+" Bücher ohne Abschlussdatum ergänzen ›";
    const years=new Set(existing);
    days=new Map();
    byId=new Map(books.map(b=>[String(b.id),b]));
    for(const s of ReadingSessions.memorySnapshot().entries){
      const d=new Date(s.endedAt),key=dateKey(d);
      years.add(d.getFullYear());
      const day=getDay(key);
      day.ms+=s.durationMs;
      day.sessions.push(s);
    }
    return [...years].sort((a,b)=>b-a);
  }
  function getDay(key){
    if(!days.has(key))days.set(key,{key,ms:0,sessions:[],finished:[]});
    return days.get(key);
  }
  function pickDay(key){
    selected=key;
    for(const btn of $("yearGrid").querySelectorAll("button"))btn.setAttribute("aria-pressed",btn.dataset.day===key);
    const d=days.get(key);
    const items=new Map();
    function item(id,title,detail){
      if(!items.has(id))items.set(id,{title,details:[]});
      items.get(id).details.push(detail);
    }
    for(const r of d?.finished||[])item(r.id,r.book.title,"◆ Beendet");
    for(const s of d?.sessions||[]){
      const pages=s.pagesFrom!=null&&s.pagesTo!=null?" · S. "+s.pagesFrom+"–"+s.pagesTo:"";
      item(s.bookId,byId.get(s.bookId)?.title||s.bookTitle,duration(s.durationMs)+pages);
    }
    $("yearDay").innerHTML='<h3>'+Number(key.slice(-2))+'. '+months[month]+(d?.ms?' · '+duration(d.ms):'')+'</h3>'+
      ([...items].map(([id,v])=>{
        const content='<strong>'+esc(v.title||"Ohne Titel")+'</strong><span>'+esc(v.details.join(" · "))+'</span>';
        return byId.has(id)?'<button data-journal-open-book="'+esc(id)+'">'+content+'</button>':'<div>'+content+'</div>';
      }).join("")||'<p>Keine Session und kein Abschluss an diesem Tag.</p>');
  }
  function calendar(m,preferred){
    month=m;
    $("yearMonth").value=m;
    $("yearPrev").disabled=m===0;
    $("yearNext").disabled=m===11;
    const prefix=year+"-"+pad(m+1)+"-",today=dateKey(new Date());
    const first=(new Date(year,m,1).getDay()+6)%7;
    const count=new Date(year,m+1,0).getDate();
    let html=["Mo","Di","Mi","Do","Fr","Sa","So"].map(x=>"<span>"+x+"</span>").join("");
    const milestones=[];
    let ms=0,active=0,finished=0,latest;
    for(let i=1;i<=count;i++){
      const key=prefix+pad(i),d=days.get(key);
      const level=!d?.ms?0:d.ms<=900000?1:d.ms<=2700000?2:3;
      if(d){
        latest=key;
        ms+=d.ms;
        if(d.ms)active++;
        finished+=d.finished.length;
        for(const r of d.finished)milestones.push('<button data-jump="'+key+'"><time>'+i+'. '+months[m].slice(0,3)+'</time>'+esc(r.book.title)+'</button>');
      }
      const label=i+". "+months[m]+(d?.ms?", "+duration(d.ms):"")+(d?.finished.length?", beendet "+d.finished.length:"");
      html+='<button data-day="'+key+'" data-level="'+level+'" aria-label="'+esc(label)+'"'+
        (i===1?' style="grid-column:'+(first+1)+'"':'')+(key===today?' aria-current="date"':'')+'>'+i+
        (d?.finished.length?'<b>◆</b>':'')+'</button>';
    }
    $("monthBooks").innerHTML=finished?"<h3>Im "+months[m]+" beendet</h3>"+milestones.join(""):"";
    $("yearGrid").innerHTML=html;
    $("yearTotals").innerHTML=[[duration(ms),"Lesezeit"],[active,"Lesetage"],[finished,"Beendet"]]
      .map(([n,label])=>'<div><strong>'+n+'</strong>'+label+'</div>').join("");
    pickDay(preferred||latest||(today.startsWith(prefix)?today:prefix+"01"));
  }
  $("monthBooks").onclick=e=>{
    const key=e.target.closest("button")?.dataset.jump;
    if(!key)return;
    pickDay(key);
    $("yearDay").scrollIntoView({block:"center"});
    $("yearDay").querySelector("button")?.focus({preventScroll:true});
  };
  $("yearGrid").onclick=e=>{
    const key=e.target.closest("button")?.dataset.day;
    if(key)pickDay(key);
  };
  $("yearPrev").onclick=()=>calendar(month-1);
  $("yearNext").onclick=()=>calendar(month+1);
  $("yearMonth").onchange=e=>calendar(Number(e.target.value));
  $("yearPeak").onclick=$("journalMonths").onclick=e=>{
    const m=e.target.closest("button")?.dataset.month;
    if(m!==undefined){panel("yearCalendar");calendar(Number(m));$("yearMonth").focus({preventScroll:true})}
  };
  function render(y,rows){
    const same=y===year;
    year=y;
    for(const row of rows)getDay(row.entry.finishedAt).finished.push(row);
    if(!$("yearStats").hidden)ReadingStats.render(year,days);
    const dates=[...days.keys()].filter(k=>k.startsWith(year+"-")).sort();
    const active=dates.map(k=>days.get(k)).filter(d=>d.ms);
    const last=dates.at(-1);
    const now=new Date();
    calendar(same?month:last?Number(last.slice(5,7))-1:year===now.getFullYear()?now.getMonth():0,same?selected:null);
    const monthly=Array(12).fill(0);
    let total=0,run=0,best=0,prev,peak,longest;
    for(const day of active){
      // UTC ordinals avoid 23/25-hour gaps at daylight saving changes.
      const ordinal=Date.parse(day.key)/86400000;
      run=ordinal===prev+1?run+1:1;
      best=Math.max(best,run);
      prev=ordinal;
      total+=day.ms;
      monthly[Number(day.key.slice(5,7))-1]+=day.ms;
      if(!peak||day.ms>peak.ms)peak=day;
      for(const s of day.sessions)if(!longest||s.durationMs>longest.durationMs)longest=s;
    }
    const largest=rows.reduce((b,r)=>pagesForBook(r.book)>pagesForBook(b)?r.book:b,null);
    $("yearHighlight").textContent=active.length?duration(total)+" an "+active.length+(active.length===1?" Lesetag":" Lesetagen"):"Noch keine gespeicherte Session";
    const winner=monthly.indexOf(Math.max(...monthly));
    $("yearPeak").hidden=!total;
    $("yearPeak").dataset.month=winner;
    $("yearPeak").textContent="Meiste Lesezeit im "+months[winner]+" · "+duration(monthly[winner])+" ›";
    // Prefer the highest rated completed titles. Images remain decorative.
    $("yearCovers").replaceChildren(...rows.filter(r=>r.book.cover)
      .sort((a,b)=>Number(b.book.rating||0)-Number(a.book.rating||0)).slice(0,3)
      .map(({book},i)=>{
        const cover=new Image();
        cover.alt="";
        cover.onerror=()=>cover.remove();
        cover.src=book.cover;
        cover.style.setProperty("--tilt",[5,-10,15][i]+"deg");
        return cover;
      }));
    const records=[];
    if(peak){
      records.push(["Längste Leseserie",best+(best===1?" Tag":" Tage"),"in diesem Jahr"],
        ["Stärkster Lesetag",duration(peak.ms),formatDateCH(peak.key)],
        ["Längste Session",duration(longest.durationMs),byId.get(longest.bookId)?.title||longest.bookTitle]);
    }
    if(largest)records.push(["Dickstes Buch",pagesForBook(largest)+" Seiten",largest.title]);
    $("yearRecords").innerHTML=records.map(([label,value,detail])=>'<div>'+label+'<strong>'+esc(value)+'</strong><span>'+esc(detail)+'</span></div>').join("")||
      "<p>Speichere eine Session oder trage den Abschluss eines Buchs mit Seitenzahl ein.</p>";
  }
  $("yearMissing").onclick=()=>{
    panel("yearEntries");
    $("journalMissingDates").parentElement.scrollIntoView({block:"start"});
  };
  return {years,render};
})();
