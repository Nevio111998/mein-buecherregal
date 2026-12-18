const Atelier=(()=>{
  const styles={"":"Original",obsidian:"Obsidian",tide:"Mondsee",moss:"Waldtempel",wine:"Rubinrot"};
  const rewards=[
    {id:"wolf",label:"Goldwolf",award:"books-10"},
    {id:"shards",label:"Sturmkristalle",award:"series-3"},
    {id:"orrery",label:"Sternenuhr",award:"worlds-10"},
    {id:"phoenix",label:"Phönix",award:"streak-7"},
    {id:"fort",label:"Himmelsburg",award:"books-100"}
  ];
  const art={
    wolf:'<path fill="#9c5c24" d="M9 10L31 24H49L71 10L65 41L71 51L56 55L40 76L24 55L9 51L15 41Z"/><path fill="#f3b844" d="M9 10L27 33L15 41ZM71 10L53 33L65 41ZM13 47L27 30L40 21L53 30L67 47L51 42L40 68L29 42Z"/><path fill="#ffe293" d="M16 17L32 26L40 21L48 26L64 17L49 37L40 57L31 37ZM13 47L27 46L35 63ZM67 47L53 46L45 63Z"/><path fill="#42231b" d="M20 36L33 41L34 46L26 43ZM60 36L47 41L46 46L54 43ZM33 57H47L40 65Z"/><path fill="#fff3bb" d="M40 22L44 34L40 52L36 34Z"/>',
    shards:'<path fill="#2676b2" d="M20 73L5 40L13 24L29 38L39 5L52 29L50 47L66 25L76 40L60 73Z"/><path fill="#76e4ff" d="M39 5L42 32L27 43ZM42 32L52 29L40 73ZM13 24L16 44L5 40ZM16 44L28 40L32 73ZM66 25L61 47L50 49L44 71L76 40Z"/><path fill="#ebffff" d="M39 5L52 29L42 32ZM13 24L28 40L16 44ZM66 25L76 40L61 47ZM27 43L42 32L36 38L39 73Z"/>',
    orrery:'<g stroke="#ffcf73" fill="none"><circle cx="40" cy="38" r="29" stroke-width="3"/><ellipse cx="40" cy="38" rx="37" ry="11" transform="rotate(-32 40 38)" stroke-width="3"/><ellipse cx="40" cy="38" rx="14" ry="30" transform="rotate(-20 40 38)" stroke-width="2"/></g><circle fill="#8ae9fe" cx="40" cy="38" r="9"/><circle fill="#fff0c2" cx="12" cy="51" r="5"/><path stroke="#c98641" stroke-width="7" d="M40 67V76"/>',
    phoenix:'<path fill="#ed6536" d="M40 76L28 55L10 45L19 43L5 27L14 29L4 5L33 32L40 23L53 24L44 31L47 38L76 6L66 29L75 27L61 43L70 45L52 55Z"/><path fill="#ffb534" d="M7 10L34 38L40 31L46 38L73 10L56 41L69 34L48 54L40 76L32 54L11 34L24 41Z"/><path fill="#fff2a6" d="M19 34L40 49L61 34L45 55L40 69L35 55Z"/>',
    fort:'<path fill="#aaaac6" d="M6 72V39H22V51H29V25H51V51H58V39H74V72Z"/><path fill="#f5e5c3" d="M6 39H14V72H6ZM29 25H40V72H29ZM58 39H66V72H58Z"/><path fill="#6c79cc" d="M2 39L14 15L26 39ZM24 25L40 1L56 25ZM54 39L66 15L78 39Z"/><path fill="#263056" d="M34 72V59Q40 49 46 59V72ZM37 34H43V44H37ZM11 46H16V54H11ZM64 46H69V54H64Z"/>'
  };
  function svg(id,size){
    return '<svg class="shelf-decor-svg decor-svg-'+size+'" viewBox="0 0 80 92" aria-hidden="true">'+art[id]+'<path fill="#905025" d="M14 72H66L71 82H9Z"/><path stroke="#ffda85" stroke-width="3" d="M14 73H66M9 82H71"/></svg>';
  }
  const clean=id=>typeof id==="string"&&Object.hasOwn(styles,id)?id:"";
  const finish=id=>clean(shelfDecor.targets[id]?.finish);
  const el=id=>document.getElementById(id);
  const dialog=el("decorDialog"),target=el("decorTargetSelect");
  let draft,side,awards;
  function draw(){
    const name=target.selectedOptions[0].textContent.replace(/^[^·]+· /,"");
    const preview=el("decorPreview");
    preview.dataset.finish=draft.finish;
    preview.innerHTML=decorSvgV153(draft.left,"preview")+"<strong>"+esc(name)+"</strong>"+decorSvgV153(draft.right,"preview");
    for(const btn of el("studioStyles").children)btn.setAttribute("aria-pressed",btn.dataset.finish===draft.finish);
    for(const btn of el("studioSide").children)btn.setAttribute("aria-pressed",btn.dataset.side===side);
    for(const btn of el("studioItems").children)btn.setAttribute("aria-pressed",btn.dataset.item===draft[side]);
    el("decorStatus").textContent="";
  }
  function load(){
    draft={...shelfDecorEntryV151(target.value),finish:finish(target.value)};
    side="left";
    el("studioScroll").scrollTop=0;
    draw();
  }
  function open(preferred){
    const targets=decorTargetsV151();
    target.replaceChildren(...targets.map(t=>new Option(t.label,t.id)));
    if(!targets.length)target.add(new Option("Noch kein Regal vorhanden",""));
    if(targets.some(t=>t.id===preferred))target.value=preferred;
    el("studioSave").disabled=!targets.length;
    awards=new Map(readerAwards().map(a=>[a.id,a]));
    el("studioStyles").innerHTML=Object.entries(styles).map(([id,name])=>
      '<button type="button" data-finish="'+id+'"><i></i>'+name+'</button>').join("");
    el("studioItems").innerHTML=[DECOR_OPTIONS_V151[0],...rewards,...DECOR_OPTIONS_V151.slice(1).filter(o=>!o.award)].map(o=>{
      const goal=awards.get(o.award);
      const locked=goal&&!goal.won;
      return '<button type="button" data-item="'+o.id+'" data-locked="'+!!locked+'">'+
        (o.id?decorSvgV153(o.id,"preview"):'<b>×</b>')+esc(o.label.replace("Legendär · ",""))+
        (goal?'<small>'+(locked?'Gesperrt · ':'✓ ')+goal.name+'</small>':'')+'</button>';
    }).join("");
    load();
    dialog.showModal();
    dialog.scrollTop=0;
  }
  target.onchange=load;
  el("studioStyles").onclick=e=>{
    const btn=e.target.closest("button");
    if(btn){draft.finish=btn.dataset.finish;draw()}
  };
  el("studioSide").onclick=e=>{
    if(e.target.dataset.side){side=e.target.dataset.side;draw()}
  };
  el("studioItems").onclick=e=>{
    const btn=e.target.closest("button");
    if(!btn)return;
    const item=decorOptionByIdV151(btn.dataset.item),goal=awards.get(item.award);
    if(goal&&!goal.won){
      el("decorStatus").textContent=goal.name+" · "+goal.value+" / "+goal.goal+" "+goal.unit;
      return;
    }
    draft[side]=item.id;
    draw();
  };
  el("decorClearBtn").onclick=()=>{draft={left:"",right:"",finish:""};draw();el("decorStatus").textContent="Zum Zurücksetzen speichern."};
  el("decorCancel").onclick=el("decorClose").onclick=()=>dialog.close();
  el("decorForm").onsubmit=e=>{
    e.preventDefault();
    if(!target.value)return;
    const previous=shelfDecor;
    const targets={...previous.targets};
    if(draft.left||draft.right||draft.finish)targets[target.value]=draft;
    else delete targets[target.value];
    shelfDecor={targets};
    try{saveShelfDecorV151()}catch(err){shelfDecor=previous;throw err}
    el("decorStatus").textContent="Gespeichert ✓";
  };
  return {art,svg,rewards,open,finish,clean};
})();
