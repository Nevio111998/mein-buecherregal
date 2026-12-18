// Keep large image data out of the book store. Only immutable image keys live in seriesMeta.
window.WorldDesign=(()=>{
  const effects={embers:[16,5],fog:[3,17],storm:[16,.95],snow:[20,7],leaves:[9,8],magic:[14,6],rain:[22,.9]};
  const slots=["background","crest"];
  const color=v=>/^#[a-f0-9]{6}$/i.test(v)?v:"";
  const range=(value,min,max,fallback)=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
  function clean(raw){
    const d=raw||{};
    const result={
      effect:typeof d.effect==="string"&&Object.hasOwn(effects,d.effect)?d.effect:"none",
      strength:range(d.strength,0,100,60),main:color(d.main),accent:color(d.accent),motto:String(d.motto||"").slice(0,100),
      x:range(d.x,0,100,50),y:range(d.y,0,100,50),zoom:range(d.zoom,100,250,100),light:range(d.light,20,150,95)};
    for(const slot of slots) if(/^[a-f0-9]{64}$/.test(d[slot])) result[slot]=d[slot];
    return result;
  }
  function keys(meta){
    const ids=new Set();
    for(const entry of Object.values(meta||{})){
      const d=clean(entry?.design);
      for(const slot of slots) if(d[slot]) ids.add(d[slot]);
    }
    return ids;
  }
  function store(mode,run){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open("bookshelf-world-art",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("images");
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error("Bildspeicher blockiert."));
      request.onsuccess=()=>{
        const db=request.result;
        try{
          const tx=db.transaction("images",mode), table=tx.objectStore("images");
          let value;
          tx.oncomplete=()=>resolve(value);
          tx.onabort=()=>reject(tx.error||new Error("Bild konnte nicht gespeichert werden."));
          value=run(table);
        }catch(err){reject(err)}
        finally{db.close()}
      };
    });
  }
  async function read(ids){
    if(!ids.size)return {};
    const requests=await store("readonly",table=>[...ids].map(id=>[id,table.get(id)]));
    return Object.fromEntries(requests.map(([id,r])=>[id,r.result]));
  }
  async function digest(data){
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data));
    return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
  }
  async function write(images){
    if(!images.length)return;
    await store("readwrite",table=>{for(const [id,data] of images)table.put(data,id)});
  }
  async function prune(old){
    const used=keys(loadJsonStorage(SERIES_META_KEY,{}));
    const unused=[...old].filter(id=>!used.has(id));
    if(unused.length)await store("readwrite",table=>unused.forEach(id=>table.delete(id)));
  }
  async function completeBackup(){
    const backup=currentBackupObject();
    const ids=keys(backup.seriesMeta);
    const images=await read(ids);
    if([...ids].some(id=>!images[id]))throw new Error("Ein Weltenbild fehlt. Bitte ersetze oder entferne es vor dem Export.");
    return {...backup,schemaVersion:11,worldImages:images};
  }
  async function restore(data,mode,plan){
    const old=keys(loadJsonStorage(SERIES_META_KEY,{}));
    const incoming=[];
    try{
      for(const id of keys(data.seriesMeta)){
        const value=data.worldImages?.[id];
        if(typeof value!=="string" || value.length>4000000 ||
           !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value) ||
           await digest(value)!==id) throw new Error("Das Backup enthält ein fehlendes oder beschädigtes Weltenbild.");
        incoming.push([id,value]);
      }
      await write(incoming);
    }catch(err){alert(err.message||"Bildimport fehlgeschlagen.");return false}
    const ok=commitImportV13(data,mode,plan);
    prune(new Set([...old,...incoming.map(([id])=>id)])).catch(()=>{});
    return ok;
  }
  async function compress(file,slot){
    const url=URL.createObjectURL(file),img=new Image();
    try{
      img.src=url;
      await img.decode();
      const crest=slot==="crest", limit=crest?400:1600;
      const ratio=Math.min(1,limit/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
      const ctx=canvas.getContext("2d");
      if(!crest){ctx.fillStyle="#171310";ctx.fillRect(0,0,canvas.width,canvas.height)}
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const result=canvas.toDataURL(crest?"image/png":"image/jpeg",.83);
      canvas.width=canvas.height=1;
      if(!result.startsWith("data:image/")||result.length>4000000)throw new Error();
      return result;
    }finally{URL.revokeObjectURL(url)}
  }
  function palette(el,d){
    for(const key of ["main","accent"]){
      el.style.removeProperty("--realm-"+key);
      if(d[key])el.style.setProperty("--realm-"+key,d[key]);
    }
    const hex=d.accent;
    if(hex){
      const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      el.style.setProperty("--realm-ink",r*.2126+g*.7152+b*.0722>.18?"#080808":"#fff");
    }else el.style.removeProperty("--realm-ink");
  }
  function position(el,d){
    const art=el.querySelector(".realm-bg")||el.querySelector(".atlas-art");
    if(!art)return;
    const pos=d.x+"% "+d.y+"%";
    art.style.objectPosition=pos;
    art.style.transformOrigin=pos;
    art.style.transform="scale("+d.zoom/100+")";
    art.style.filter="brightness("+d.light+"%)";
  }
  // Animate only the visible banner. The gallery may contain hundreds of worlds.
  const visible=new WeakSet();
  function syncMotion(){
    const modal=document.querySelector("dialog[open]:not(#worlds):not(#realmEditor)");
    for(const layer of document.querySelectorAll(".realm-air")){
      const active=editor.open?editor:$("worlds");
      layer.classList.toggle("moving",!document.hidden&&!modal&&active.open&&
        active.contains(layer)&&visible.has(layer));
    }
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting)visible.add(target);
      else visible.delete(target);
    }
    syncMotion();
  });
  const dialogs=new MutationObserver(syncMotion);
  dialogs.observe(document.body,{attributes:true,subtree:true,attributeFilter:["open"]});
  document.addEventListener("visibilitychange",syncMotion);
  function atmosphere(el,d){
    if(!el.closest("#worldPage,#realmPreview")||d.effect==="none")return;
    const layer=document.createElement("span");
    layer.className="realm-air "+d.effect;
    layer.setAttribute("aria-hidden","true");
    layer.style.opacity=d.strength/100;
    layer.classList.toggle("hidden-air",!d.strength);
    const [count,seconds]=effects[d.effect];
    for(let i=0;i<count;i++){
      const mote=document.createElement("i");
      const duration=seconds*(.8+(i*17%11)/23);
      mote.style.left=(i*61.8+7)%100+"%";
      mote.style.setProperty("--still",(i*37+13)%94+"%");
      mote.style.animationDuration=duration+"s";
      mote.style.animationDelay=-duration*((i*37+13)%100)/100+"s";
      mote.style.setProperty("--size",(.55+(i*7%9)/12).toFixed(2));
      layer.append(mote);
    }
    if(d.effect==="storm"){
      layer.insertAdjacentHTML("beforeend",'<svg viewBox="0 0 120 150" aria-hidden="true"><path d="M76 -2L51 38 62 36 35 80 48 76 14 144 58 68 44 72 71 30 60 32Z M54 52L78 69 74 70 99 106 71 71 75 69Z"/></svg>');
    }
    el.append(layer);
    observer.observe(layer);
  }
  function paint(el,d,images){
    palette(el,d);
    for(const slot of slots){
      const src=images[d[slot]];
      if(!src)continue;
      const img=new Image();
      img.alt="";
      img.className=slot==="crest"?"realm-crest":"realm-bg";
      img.src=src;
      el.append(img);
    }
    if(d.motto){
      const motto=document.createElement("span");
      motto.className="realm-motto";
      motto.textContent=d.motto;
      el.querySelector("strong").after(motto);
    }
    position(el,d);
    atmosphere(el,d);
  }
  async function decorate(root,worlds){
    const cards=[...root.querySelectorAll(".atlas-scene")];
    const pairs=cards.map(el=>[el,worlds.get(el.dataset.realm)?.design]).filter(([,d])=>d);
    const ids=new Set(pairs.flatMap(([,d])=>slots.map(s=>d[s]).filter(Boolean)));
    let images={};
    try{images=await read(ids)}catch{}
    for(const [el,d] of pairs){
      if(!el.isConnected)continue;
      paint(el,d,images);
      if(slots.some(s=>d[s]&&!images[d[s]]))el.querySelector(".atlas-label").textContent="Bild nicht verfügbar";
    }
  }
  const editor=$("realmEditor");
  let state=null;
  function level(d){
    const off=d.effect==="none";
    editor.querySelector('[data-field="strength"]').disabled=off;
    $("realmLevel").textContent=off?"":d.strength+" %";
  }
  function preview(){
    const {world,draft,images,banner}=state;
    const root=$("realmPreview");
    level(draft);
    root.innerHTML=banner(world,"div");
    paint(root.firstElementChild,draft,images);
    for(const slot of slots)$("remove-"+slot).hidden=!draft[slot];
  }
  function controls(){
    const {draft}=state;
    for(const input of editor.querySelectorAll("[data-field]")){
      const key=input.dataset.field;
      input.value=draft[key]||(key==="main"?"#292139":key==="accent"?"#e5bf79":key==="motto"?"":draft[key]);
    }
    preview();
  }
  function busy(on){
    editor.querySelector("fieldset").disabled=on;
    $("realmSave").disabled=on;
    $("realmReset").disabled=on;
    $("realmCancel").disabled=on;
  }
  function edit(world,banner){
    const session=state={world,banner,draft:clean(world.design),images:{}};
    $("realmError").textContent="";
    controls();
    editor.showModal();
    editor.querySelector(".realm-scroll").scrollTop=0;
    const ids=keys({item:{design:session.draft}});
    if(!ids.size)return;
    busy(true);
    read(ids).then(images=>{
      if(state!==session)return;
      session.images=images;
      if([...ids].some(id=>!images[id]))$("realmError").textContent="Ein Bild fehlt. Bitte neu auswählen oder entfernen.";
      preview();
    }).catch(()=>{$("realmError").textContent="Bildspeicher nicht verfügbar."})
      .finally(()=>{if(state===session)busy(false)});
  }
  editor.oninput=e=>{
    const field=e.target.dataset.field;
    if(!field||!state)return;
    const d=state.draft;
    d[field]=e.target.type==="range"?e.target.valueAsNumber:e.target.value;
    const scene=$("realmPreview").firstElementChild;
    if(field==="strength"){
      level(d);
      const air=scene.querySelector(".realm-air");
      if(air){air.style.opacity=d.strength/100;air.classList.toggle("hidden-air",!d.strength)}
    }
    else if(field==="motto"||field==="effect")preview();
    else if(e.target.type==="range")position(scene,d);
    else palette(scene,d);
  };
  editor.onchange=async e=>{
    const slot=e.target.dataset.slot, file=e.target.files?.[0];
    if(!slot||!file)return;
    const session=state;
    e.target.value="";
    busy(true);
    $("realmError").textContent="Bild wird vorbereitet …";
    try{
      const src=await compress(file,slot);
      const id=await digest(src);
      if(state!==session)return;
      session.images[id]=src;
      session.draft[slot]=id;
      $("realmError").textContent="";
      preview();
    }catch{$("realmError").textContent="Bild konnte nicht geladen werden. Versuche ein JPG oder PNG."}
    finally{if(state===session)busy(false)}
  };
  editor.onclick=e=>{
    const slot=e.target.dataset.remove;
    if(slot){delete state.draft[slot];preview()}
  };
  $("realmReset").onclick=()=>{state.draft=clean();controls();$("realmError").textContent=""};
  $("realmCancel").onclick=()=>editor.close();
  editor.oncancel=e=>{if($("realmSave").disabled)e.preventDefault()};
  editor.onclose=()=>{state=null;$("realmPreview").replaceChildren();busy(false)};
  $("realmSave").onclick=async()=>{
    const {world,draft,images}=state;
    busy(true);
    try{
      const used=keys({item:{design:draft}});
      if([...used].some(id=>!images[id]))throw new Error();
      await write([...used].map(id=>[id,images[id]]));
      const meta=loadJsonStorage(SERIES_META_KEY,{});
      const before=keys(meta);
      const entry={...meta[world.key]};
      if(JSON.stringify(draft)===JSON.stringify(clean()))delete entry.design;
      else entry.design=clean(draft);
      saveJsonStorage(SERIES_META_KEY,{...meta,[world.key]:entry});
      prune(before).catch(()=>{});
      markLibraryChanged();
      editor.close();
    }catch{$("realmError").textContent="Speichern fehlgeschlagen. Prüfe deine Bilder und den freien Gerätespeicher."}
    finally{busy(false)}
  };
  return {clean,decorate,palette,edit,completeBackup,restore};
})();
