const ReadingStats=(()=>{
  const hour=3600000;
  const fmt=n=>n.toLocaleString("de-CH",{maximumFractionDigits:1});
  const months="Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split(" ");
  const key=(year,m)=>year+"-"+String(m+1).padStart(2,"0");
  const today=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
  const time=ms=>{
    const mins=Math.round(ms/60000);
    if(ms && !mins)return "&lt;1 min";
    return mins<60?mins+" min":fmt(Math.floor(mins/60))+" h"+(mins%60?" "+mins%60+" min":"");
  };
  const speed=s=>s.timed?fmt(s.pages*hour/s.timed):"–";
  const period=$("statPeriod"),goalYear=$("goalYear"),form=$("goalForm");
  const labels={finished:"Bücher",pages:"Seiten",hours:"Stunden"};
  let year,totals,pace,bookId;
  function bucket(id){
    if(!totals.has(id))totals.set(id,{ms:0,pages:0,timed:0,finished:0,count:0});
    return totals.get(id);
  }
  function aggregate(days,now){
    totals=new Map();
    pace=new Map();
    const dayIndex=today(now);
    for(const [date,day] of days){
      const buckets=[bucket(Number(date.slice(0,4))),bucket(date.slice(0,7))];
      const age=dayIndex-Date.parse(date)/86400000;
      for(const b of buckets)b.ms+=day.ms;
      for(const s of day.sessions){
        if(s.pagesFrom==null||s.pagesTo==null||s.pagesTo<=s.pagesFrom)continue;
        const delta=s.pagesTo-s.pagesFrom;
        for(const b of buckets){
          b.pages+=delta;
          b.timed+=s.durationMs;
          b.count++;
        }
        if(age<0||age>=28)continue;
        if(!pace.has(s.bookId))pace.set(s.bookId,{pages:0,timed:0,days:new Set(),span:0});
        const p=pace.get(s.bookId);
        p.pages+=delta;
        p.timed+=s.durationMs;
        p.days.add(date);
        p.span=Math.max(p.span,age+1);
      }
    }
    for(const {entry} of journalBookRows()){
      if(!entry.finishedAt)continue;
      bucket(Number(entry.finishedAt.slice(0,4))).finished++;
      bucket(entry.finishedAt.slice(0,7)).finished++;
    }
  }
  function forecast(){
    const list=books.filter(b=>b.status==="reading");
    const root=$("statForecast");
    root.hidden=!list.length;
    if(!list.length)return;
    const b=list.find(b=>String(b.id)===bookId)||list[0];
    const p=pace.get(String(b.id));
    const remaining=Number(b.pages)-Number(b.currentPage||0);
    let description="Trage die Gesamtseitenzahl im Buch ein.";
    if(Number(b.pages)>0){
      if(remaining<=0)description="Letzte Seite erreicht.";
      else if(!p||p.days.size<2)description="Für eine Prognose brauchst du an zwei verschiedenen Tagen innerhalb der letzten 28 Tage Sessions mit Seitenfortschritt.";
      else{
        // Start the window on the first recorded day, counting rest days as well.
        const days=Math.ceil(remaining*p.span/p.pages);
        const end=new Date();
        end.setDate(end.getDate()+days);
        description='<strong id="statEnd">Ca. '+end.toLocaleDateString("de-CH",{day:"numeric",month:"long",year:"numeric"})+'</strong>'+
          fmt(remaining)+' Seiten übrig · etwa '+time(remaining*p.timed/p.pages)+' Lesezeit'+
          '<p>'+fmt(p.pages/p.span)+' Seiten pro Kalendertag über '+p.span+' Tage, inklusive Lesepausen. Grundlage sind deine letzten vier Wochen mit diesem Buch.</p>';
      }
    }
    root.innerHTML='<h3>Wann bist du fertig?</h3>'+
      (list.length===1?'<h4>'+esc(b.title)+'</h4>':'<select id="forecastBook" aria-label="Buch für Prognose">'+list.map(r=>'<option value="'+esc(r.id)+'" '+(r===b?"selected":"")+'>'+esc(r.title)+'</option>').join("")+'</select>')+
      '<div>'+description+'</div>';
    if($("forecastBook"))$("forecastBook").onchange=e=>{bookId=e.target.value;forecast();$("forecastBook").focus({preventScroll:true})};
  }
  function goals(){
    const y=Number(goalYear.value),saved=readingGoals()[y]||{},s=bucket(y);
    const values={finished:s.finished,pages:s.pages,hours:s.ms/hour};
    $("goalFeedback").textContent="";
    $("goalProgress").innerHTML=Object.entries(labels).map(([field,label])=>{
      const goal=saved[field],n=values[field];
      form.elements[field].value=goal||"";
      if(!goal)return "";
      const value=field==="hours"?time(s.ms):fmt(n);
      return '<div class="stat-goal"><span>'+label+(n>=goal?" ✓":"")+'</span><b>'+value+' / '+fmt(goal)+(field==="hours"?" h":"")+'</b></div>'+
        '<progress aria-label="'+label+'" value="'+Math.min(n,goal)+'" max="'+goal+'"></progress>';
    }).join("")||'<p>Wie viel möchtest du '+y+' lesen?</p>';
    $("goalEditor").open=!Object.keys(saved).length;
  }
  goalYear.onchange=goals;
  form.onsubmit=e=>{
    e.preventDefault();
    const all=readingGoals(),y=goalYear.value;
    all[y]=Object.fromEntries(Object.keys(labels).map(k=>[k,form.elements[k].valueAsNumber]));
    try{localStorage.setItem(GOALS_KEY,JSON.stringify(cleanGoals(all)))}
    catch{$("goalFeedback").textContent="Speichern fehlgeschlagen. Bitte prüfe den Gerätespeicher.";return}
    markLibraryChanged();goals();
    $("goalFeedback").textContent="Ziele für "+y+" gespeichert.";
  };
  function compare(){
    const m=Number(period.value);
    const pair=m<0?[year,year-1]:[key(year,m),key(m?year:year-1,(m+11)%12)];
    const names=m<0?pair:[months[m].slice(0,3)+" "+year,months[(m+11)%12].slice(0,3)+" "+(m?year:year-1)];
    const [a,b]=pair.map(bucket);
    const rows=[["Bücher",s=>s.finished],["Seiten",s=>fmt(s.pages)],["Lesezeit",s=>time(s.ms)],["Seiten/h",speed]];
    $("statCompare").innerHTML='<table><thead><tr><th></th><th>'+names[0]+'</th><th>'+names[1]+'</th></tr></thead><tbody>'+
      rows.map(([name,get])=>'<tr><th scope="row">'+name+'</th><td>'+get(a)+'</td><td>'+get(b)+'</td></tr>').join("")+
      '</tbody></table><p>Alle bisher erfassten Werte je Zeitraum. Laufende Monate und Jahre sind noch unvollständig.</p>';
  }
  period.replaceChildren(...["Ganzes Jahr",...months].map((m,i)=>new Option(m,i-1)));
  period.onchange=compare;
  function ranking(rows,key,label){
    const groups=new Map();
    for(const {book} of rows){
      const name=String(book[key]||"").trim().replace(/\s+/g," ");
      if(!name)continue;
      const id=name.toLowerCase();
      if(!groups.has(id))groups.set(id,{name,n:0});
      groups.get(id).n++;
    }
    const top=[...groups.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,"de")).slice(0,5);
    return '<section class="stat-card"><h3>'+label+'</h3>'+(top.map(({name,n})=>
      '<div class="stat-rank"><span>'+esc(name)+'</span><b>'+n+'</b></div><i style="width:'+100*n/top[0].n+'%"></i>').join("")||
      '<p>Keine Angaben bei abgeschlossenen Büchern.</p>')+'</section>';
  }
  function render(y,days){
    const now=new Date(),current=now.getFullYear(),next=current+1;
    year=y;
    aggregate(days,now);
    const s=bucket(y),rows=finishedRowsForYear(y);
    $("statSummary").innerHTML='<small>LESETEMPO · '+y+'</small><h3>'+speed(s)+' <span>Seiten pro Stunde</span></h3>'+
      '<div>'+fmt(s.pages)+' Seiten · '+time(s.ms)+' Lesezeit · '+s.finished+(s.finished===1?' Buch':' Bücher')+'</div><p>'+
      (s.count?'Tempo aus '+s.count+' '+(s.count===1?'Session':'Sessions')+' mit Seitenfortschritt.':'Für dein Tempo brauchst du Sessions mit Start- und Endseite.')+
      ' Seiten zählen aus Sessions, Bücher nach Abschlussdatum.</p>';
    forecast();
    const years=new Set([y,current,next,...Object.keys(readingGoals()).map(Number)]);
    goalYear.replaceChildren(...[...years].sort((a,b)=>b-a).map(v=>new Option(v,v)));
    goalYear.value=now.getMonth()===11&&y===current&&!readingGoals()[y]?next:y;
    goals();compare();
    $("statRanks").innerHTML=ranking(rows,"author","Top-Autoren · "+y)+ranking(rows,"genre","Top-Genres · "+y);
  }
  return {render};
})();
