const APP_VERSION = "24.0";
const GOALS_KEY="my_bookshelf_year_goals_v1";
function cleanGoals(raw){
  const result={};
  for(const [year,goals] of Object.entries(raw||{})){
    if(!/^[1-9][0-9]{3}$/.test(year))continue;
    for(const field of ["finished","pages","hours"]){
      const n=goals?.[field];
      if(Number.isInteger(n)&&n>0&&n<=999999)(result[year]??={})[field]=n;
    }
  }
  return result;
}
function readingGoals(){return cleanGoals(loadJsonStorage(GOALS_KEY,{}))}
const READER_TITLE_KEY="my_bookshelf_reader_title_v1";
document.querySelectorAll("[data-app-version]").forEach(el => {
  el.textContent = "V" + APP_VERSION;
});
    /* =====================================================
       VERSION 10.3 - DATA SAFETY
       ===================================================== */

    let pendingImportBackup = null;

    function readIntStorage(key, fallback=0){
      const n=Number(localStorage.getItem(key));
      return Number.isFinite(n) ? n : fallback;
    }

    function markLibraryChanged(){
      const current=readIntStorage(CHANGES_SINCE_BACKUP_KEY,0);
      localStorage.setItem(CHANGES_SINCE_BACKUP_KEY,String(current+1));
      renderBackupReminder();
    }

    function setBackupState(dateIso=new Date().toISOString()){
      localStorage.setItem(LAST_BACKUP_KEY,dateIso);
      localStorage.setItem(CHANGES_SINCE_BACKUP_KEY,"0");
      renderBackupReminder();
      renderSecurityStatus();
    }

    function backupAgeDays(){
      const raw=localStorage.getItem(LAST_BACKUP_KEY);
      if(!raw) return null;
      const t=new Date(raw).getTime();
      if(!Number.isFinite(t)) return null;
      return Math.floor((Date.now()-t)/86400000);
    }

    function backupNeeded(){
      const age=backupAgeDays();
      const changes=readIntStorage(CHANGES_SINCE_BACKUP_KEY,0);
      return age===null || age>=BACKUP_REMINDER_DAYS || changes>=BACKUP_REMINDER_CHANGES;
    }

    function formatBackupDate(value){
      if(!value) return "Noch nie";
      const d=new Date(value);
      if(Number.isNaN(d.getTime())) return "Unbekannt";
      return d.toLocaleString("de-CH",{
        day:"2-digit",month:"2-digit",year:"numeric",
        hour:"2-digit",minute:"2-digit"
      });
    }

    function renderBackupReminder(){
      const box=$("backupReminder");
      if(!box) return;

      const last=localStorage.getItem(LAST_BACKUP_KEY);
      const age=backupAgeDays();
      const changes=readIntStorage(CHANGES_SINCE_BACKUP_KEY,0);

      $("backupDue").hidden = !books.length || !backupNeeded();
      if(!backupNeeded() || !books.length){
        box.innerHTML="";
        return;
      }

      let reason="";
      if(!last) reason="Du hast auf diesem Gerät noch kein vollständiges JSON-Backup erstellt.";
      else if(changes>=BACKUP_REMINDER_CHANGES) reason=`Seit dem letzten Backup gab es ${changes} Änderungen.`;
      else if(age!==null && age>=BACKUP_REMINDER_DAYS) reason=`Dein letztes Backup ist ${age} Tage alt.`;
      else reason="Ein neues Backup ist empfehlenswert.";

      box.innerHTML=`
        <div class="backup-reminder">
          <div>
            <strong>🔒 Backup empfohlen</strong><br>
            ${esc(reason)}
          </div>
          <button class="btn secondary" type="button" onclick="$('exportDialog').showModal();renderSecurityStatus()">
            Backup öffnen
          </button>
        </div>`;
    }

    async function renderSecurityStatus(){
      if(!$("securityBookCount")) return;

      const last=localStorage.getItem(LAST_BACKUP_KEY);
      const changes=readIntStorage(CHANGES_SINCE_BACKUP_KEY,0);

      $("securityBookCount").textContent=`${books.length} Bücher`;
      $("securityCollectionCount").textContent=`${collections.length} Sammlungen`;
      $("securityLastBackup").textContent=formatBackupDate(last);
      $("securityChanges").textContent=String(changes);

      let persistenceText="Browserabhängig";
      try{
        if(navigator.storage?.persisted){
          const persisted=await navigator.storage.persisted();
          persistenceText=persisted ? "✓ geschützt" : "Best Effort";
        }
      }catch{}
      $("securityPersistence").textContent=persistenceText;

      $("securityMessage").textContent=backupNeeded()
        ? "Ein neues JSON-Backup ist empfehlenswert. Am sichersten speicherst du die Datei in iCloud Drive."
        : "Deine lokale Sammlung ist gespeichert und dein Backup-Stand ist aktuell.";
    }

    async function requestPersistentStorage(){
      const out=$("securityMessage");

      if(!navigator.storage?.persist){
        out.textContent=
          "Dieser Browser bietet keine direkte Anforderung für geschützten Webspeicher. Dein JSON-Backup bleibt deshalb besonders wichtig.";
        return;
      }

      try{
        const already=navigator.storage.persisted
          ? await navigator.storage.persisted()
          : false;

        if(already){
          out.textContent="Der Browser behandelt die Daten dieser App bereits als persistent ✓";
          renderSecurityStatus();
          return;
        }

        const granted=await navigator.storage.persist();
        out.textContent=granted
          ? "Persistenter Speicher wurde aktiviert ✓"
          : "Der Browser hat persistenten Speicher nicht zugesagt. Die App funktioniert trotzdem; behalte regelmäßige JSON-Backups.";
        renderSecurityStatus();
      }catch{
        out.textContent=
          "Persistenter Speicher konnte nicht angefordert werden. Die App funktioniert trotzdem; dein JSON-Backup ist die sichere Rückfallebene.";
      }
    }

    function currentBackupObject(){
      return {
        exportedAt:new Date().toISOString(),app:"Mein Bücherregal",version:APP_VERSION,schemaVersion:10,
        books,seriesMeta:loadJsonStorage(SERIES_META_KEY,{}),collections:collections.map(c=>({...c,bookIds:[...c.bookIds]})),readingJournal:readingJournalSnapshotV14(),readingSessions:window.ReadingSessions.backup(),worldbuilding:window.Worldbuilding.backup(),characterNetwork:window.CharacterNetwork.backup(),worldTimeline:window.WorldTimeline.backup(),
        settings:{
          bookApiUrl:getBookApiUrl(),viewMode:localStorage.getItem(VIEW_MODE_KEY)||"covers",
          theme:getTheme(),density:getDensity(),ambient:ambientEnabled(),
          overviewCollapsed:overviewCollapsed(),libraryLight:localStorage.getItem(LIBRARY_LIGHT_KEY)||"warm",
          readingGoals:readingGoals(),
          readerTitle:localStorage.getItem(READER_TITLE_KEY)||"",
          shelfDecor:shelfDecorSnapshotV151()
        }
      };
    }

    function normalizeBackupObject(data){
      const legacy=Array.isArray(data);
      const obj=legacy?{books:data}:data;
      if(!obj||typeof obj!=="object"||!Array.isArray(obj.books)) throw new Error("Diese Datei enthält keine gültige Bücherliste.");
      if(Number(obj.schemaVersion||1)>11) throw new Error("Das Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.");
      if(obj.books.length>100000) throw new Error("Das Backup enthält zu viele Bücher.");
      const seenIds=new Set();
      const incoming=obj.books.map((b,i)=>{
        if(!b||typeof b!=="object"||Array.isArray(b)) throw new Error(`Buch ${i+1} ist kein gültiger Datensatz.`);
        const id=String(b.id||uid());
        if(seenIds.has(id)) throw new Error("Das Backup enthält doppelte Buch-IDs. Bitte prüfe die Datei, bevor du sie importierst.");
        seenIds.add(id);
        return {...b,id};
      });
      const hasCollections=Object.prototype.hasOwnProperty.call(obj,"collections");
      const hasReadingJournal=Object.prototype.hasOwnProperty.call(obj,"readingJournal");
      const hasReadingSessions=Object.prototype.hasOwnProperty.call(obj,"readingSessions");
      const hasWorldbuilding=Object.prototype.hasOwnProperty.call(obj,"worldbuilding");
      const hasCharacterNetwork=Object.prototype.hasOwnProperty.call(obj,"characterNetwork");
      const hasWorldTimeline=Object.prototype.hasOwnProperty.call(obj,"worldTimeline");
      const meta=obj.seriesMeta;
      return {
        exportedAt:typeof obj.exportedAt==="string"?obj.exportedAt:null,
        app:obj.app||"Mein Bücherregal",version:String(obj.version||"älteres Backup"),schemaVersion:obj.schemaVersion||1,
        books:incoming,seriesMeta:meta&&typeof meta==="object"&&!Array.isArray(meta)?meta:{},
        worldImages:obj.worldImages,
        hasSeriesMeta:Object.prototype.hasOwnProperty.call(obj,"seriesMeta"),
        collections:hasCollections?normalizeCollectionsV13(obj.collections,true):null,
        hasCollections,
        readingJournal:hasReadingJournal?normalizeReadingJournalV14(obj.readingJournal,true):null,
        hasReadingJournal,
        readingSessions:hasReadingSessions?window.ReadingSessions.normalizeBackup(obj.readingSessions):null,
        hasReadingSessions,
        worldbuilding:hasWorldbuilding?window.Worldbuilding.normalizeBackup(obj.worldbuilding,incoming):null,
        hasWorldbuilding,
        characterNetwork:hasCharacterNetwork?window.CharacterNetwork.normalizeBackup(obj.characterNetwork):null,
        hasCharacterNetwork,
        worldTimeline:hasWorldTimeline?window.WorldTimeline.normalizeBackup(obj.worldTimeline):null,
        hasWorldTimeline,
        settings:obj.settings&&typeof obj.settings==="object"&&!Array.isArray(obj.settings)?obj.settings:{}
      };
    }

    function backupBookKey(b){
      const isbn=String(b?.isbn||"").replace(/[^0-9Xx]/g,"").toLowerCase();
      if(isbn) return `isbn:${isbn}`;

      const title=normalizeForSort(b?.title||"");
      const author=normalizeForSort(b?.author||"");
      if(title || author) return `text:${title}|${author}`;

      return `id:${b?.id||""}`;
    }

    function countMergeNewBooks(incoming){
      const keys=new Set(books.map(backupBookKey));
      let count=0;
      for(const b of incoming){
        const key=backupBookKey(b);
        if(!keys.has(key)){
          keys.add(key);
          count++;
        }
      }
      return count;
    }

    function renderImportPreview(){
      const data=pendingImportBackup;if(!data)return;
      const merge=collectionImportPlan(data,"merge");
      const source=data.settings?.bookApiUrl||"nicht im Backup enthalten";
      $("importPreviewBody").innerHTML=`<div class="import-summary">
        <div><span>Backup vom</span><strong>${esc(formatBackupDate(data.exportedAt))}</strong></div>
        <div><span>Backup-Version</span><strong>${esc(data.version)}</strong></div>
        <div><span>Bücher im Backup</span><strong>${data.books.length}</strong></div>
        <div><span>Aktuell auf Gerät</span><strong>${books.length}</strong></div>
        <div><span>Beim Zusammenführen neu</span><strong>${merge.added}</strong></div>
        <div><span>Sammlungen im Backup</span><strong>${data.hasCollections?data.collections.length:"Nicht enthalten"}</strong></div>
        <div><span>Sammlungen aktuell</span><strong>${collections.length}</strong></div>
        <div><span>Journal-Einträge im Backup</span><strong>${data.hasReadingJournal?Object.keys(data.readingJournal).length:"Nicht enthalten"}</strong></div>
        <div><span>Journal-Einträge aktuell</span><strong>${Object.keys(readingJournal||{}).length}</strong></div>
        <div><span>Lese-Sessions im Backup</span><strong>${data.hasReadingSessions?data.readingSessions.entries.length:"Nicht enthalten"}</strong></div>
        <div><span>Lese-Sessions aktuell</span><strong>${window.ReadingSessions.count()}</strong></div>
        <div><span>Welt-Einträge im Backup</span><strong>${data.hasWorldbuilding?data.worldbuilding.entries.length:"Nicht enthalten"}</strong></div>
        <div><span>Welt-Einträge aktuell</span><strong>${window.Worldbuilding.count()}</strong></div>
        <div><span>Ereignisse im Backup</span><strong>${data.hasWorldTimeline?data.worldTimeline.entries.length:"Nicht enthalten"}</strong></div>
        <div><span>Ereignisse aktuell</span><strong>${window.WorldTimeline.count()}</strong></div>
        <div><span>Charakter-Netz im Backup</span><strong>${data.hasCharacterNetwork?data.characterNetwork.characters.length+" Figuren / "+data.characterNetwork.relationships.length+" Beziehungen":"Nicht enthalten"}</strong></div>
        <div><span>Charakter-Netz aktuell</span><strong>${window.CharacterNetwork.countCharacters()} Figuren / ${window.CharacterNetwork.countRelationships()} Beziehungen</strong></div>
        <div><span>Datenquelle</span><strong>${esc(source===DEFAULT_BOOK_API_URL?"Standard-Datenquelle":source)}</strong></div>
      </div><div class="import-warning">${data.hasCollections?"Ersetzen stellt auch die Sammlungen aus dieser Datei wieder her. Zusammenführen behält deine vorhandenen Sammlungen und ergänzt neue sowie fehlende Buchverweise.":"Dieses ältere Backup enthält keine Sammlungen. Bestehende Sammlungen werden deshalb bei beiden Importarten beibehalten."}<br><br>Vor einem Ersetzen wird eine Sicherheitskopie der aktuellen Sammlung angeboten. Speichere sie bitte zuerst ausserhalb der App.</div>`;
    }

    function applyImportedSettings(settings={}, replace=false){
      const source=String(settings.bookApiUrl||"").trim().replace(/\/+$/,"");

      if(replace){
        if(source && source!==DEFAULT_BOOK_API_URL) localStorage.setItem(BOOK_API_KEY,source);
        else localStorage.removeItem(BOOK_API_KEY);

        if(settings.viewMode){
          localStorage.setItem(VIEW_MODE_KEY,settings.viewMode);
        }
      }else{
        if(!localStorage.getItem(BOOK_API_KEY) && source && source!==DEFAULT_BOOK_API_URL){
          localStorage.setItem(BOOK_API_KEY,source);
        }
      }
    }

    async function restoreBackupReplace(){
      if(!pendingImportBackup)return;
      const data=pendingImportBackup;
      const plan=collectionImportPlan(data,"replace");
      if(!confirm(`Aktuelle Sammlung (${books.length} Bücher) durch ${plan.books.length} Bücher aus dem Backup ersetzen? ${data.hasCollections?"Auch die Sammlungen werden ersetzt.":"Die vorhandenen Sammlungen bleiben erhalten."} ${data.hasReadingSessions?" Auch der Session-Verlauf wird ersetzt.":" Ältere Backups ohne Sessions behalten deinen vorhandenen Session-Verlauf."} Bitte bestätige erst, wenn du eine Sicherheitskopie der aktuellen Daten gespeichert hast.`))return;
      if(await WorldDesign.restore(data,"replace",plan))alert(`${books.length} Bücher wurden wiederhergestellt. ${collections.length} Sammlungen sind verfügbar.`);
    }

    async function restoreBackupMerge(){
      if(!pendingImportBackup)return;
      const data=pendingImportBackup;
      const plan=collectionImportPlan(data,"merge");
      if(!confirm(`${plan.added} neue Bücher und ${plan.collectionAdded} neue Sammlungen hinzufügen? Vorhandene Buchdaten bleiben unverändert; Sammlungsmitgliedschaften werden ergänzt.`))return;
      if(await WorldDesign.restore(data,"merge",plan))alert(`${plan.added} neue Bücher und ${plan.collectionAdded} neue Sammlungen hinzugefügt. Vorhandene Bücher wurden nicht überschrieben.`);
    }

    /* =====================================================
       V13 — Safe backup envelopes and collection-aware import
       ===================================================== */


    function collectionImportPlan(data,mode){
      const incoming=data.books;
      const plannedBooks=mode==="replace"?[]:books.map(b=>({...b}));
      const idSet=new Set(plannedBooks.map(b=>String(b.id)));
      const keyMap=new Map();
      const idMap=new Map();
      const identity=(b)=>collectionBookKey(b);
      for(const b of plannedBooks){const key=identity(b);if(key&&!keyMap.has(key))keyMap.set(key,String(b.id))}
      let added=0,skipped=0;
      for(const b of incoming){
        const oldId=String(b.id);
        const key=identity(b);
        let destination="";
        if(mode==="merge"){
          const sameId=plannedBooks.find(x=>String(x.id)===oldId);
          if(sameId&&(!key||identity(sameId)===key))destination=oldId;
          else if(key&&keyMap.has(key))destination=keyMap.get(key);
        }
        if(destination){skipped++;idMap.set(oldId,destination);continue}
        let id=oldId;
        while(!id||idSet.has(id))id=uid();
        const copy={...b,id};
        plannedBooks.push(copy);idSet.add(id);
        if(key&&!keyMap.has(key))keyMap.set(key,id);
        idMap.set(oldId,id);added++;
      }
      const incomingCollections=data.hasCollections?data.collections.map(c=>({
        ...c,bookIds:collectionUniqueIds(c.bookIds.map(id=>idMap.get(id)||id)),
        coverId:idMap.get(c.coverId)||c.coverId
      })):null;
      let plannedCollections;
      let collectionAdded=0,collectionUpdated=0;
      if(mode==="replace"){
        // Older backups cannot restore collections. Keep existing curated choices,
        // matching their old books to incoming editions when identities agree.
        const oldToNew=new Map();
        for(const oldBook of books){
          const key=identity(oldBook);
          if(key&&keyMap.has(key))oldToNew.set(String(oldBook.id),keyMap.get(key));
          else if(plannedBooks.some(b=>String(b.id)===String(oldBook.id)))oldToNew.set(String(oldBook.id),String(oldBook.id));
        }
        plannedCollections=incomingCollections===null?collections.map(c=>({...c,
          bookIds:collectionUniqueIds(c.bookIds.map(id=>oldToNew.get(id)||id)),
          coverId:oldToNew.get(c.coverId)||c.coverId
        })):incomingCollections;
      }else{
        plannedCollections=collections.map(c=>({...c,bookIds:[...c.bookIds]}));
        for(const c of incomingCollections||[]){
          const ix=plannedCollections.findIndex(x=>x.id===c.id);
          if(ix>=0){
            const current=plannedCollections[ix];
            plannedCollections[ix]={...current,bookIds:collectionUniqueIds([...current.bookIds,...c.bookIds]),coverId:current.coverId||c.coverId};
            collectionUpdated++;
          }else{
            const conflict=plannedCollections.some(x=>x.id===c.id);
            plannedCollections.push({...c,id:conflict?uid():c.id});collectionAdded++;
          }
        }
      }
      return {books:plannedBooks,collections:normalizeCollectionsV13(plannedCollections,true),idMap,added,skipped,collectionAdded,collectionUpdated};
    }
    function backupSnapshotV13(){
      return {
        readingSessions:window.ReadingSessions.memorySnapshot(),
        worldbuilding:window.Worldbuilding.memorySnapshot(),
        characterNetwork:window.CharacterNetwork.memorySnapshot(),
        worldTimeline:window.WorldTimeline.memorySnapshot(),
        books,collections,readingJournal:JSON.parse(JSON.stringify(readingJournal||{})),seriesMeta:loadJsonStorage(SERIES_META_KEY,{}),
        settings:currentBackupObject().settings,
        lastBackup:localStorage.getItem(LAST_BACKUP_KEY),changes:localStorage.getItem(CHANGES_SINCE_BACKUP_KEY)
      };
    }
    function restoreImportedSettingsV13(settings,mode){
      if(settings.readingGoals && typeof settings.readingGoals==="object"){
        const incoming=cleanGoals(settings.readingGoals);
        if(mode==="merge"){
          for(const [year,local] of Object.entries(readingGoals()))incoming[year]={...incoming[year],...local};
        }
        localStorage.setItem(GOALS_KEY,JSON.stringify(incoming));
      }
      if(mode!=="replace") return;
      if(typeof settings.readerTitle==="string" && /^[a-z0-9-]{0,40}$/.test(settings.readerTitle))localStorage.setItem(READER_TITLE_KEY,settings.readerTitle);
      if(Object.prototype.hasOwnProperty.call(settings,"bookApiUrl")){
        const source=String(settings.bookApiUrl||"").trim().replace(/\/+$/g,"");
        if(source&&source!==DEFAULT_BOOK_API_URL&&/^https?:\/\//i.test(source))localStorage.setItem(BOOK_API_KEY,source);
        else if(!source||source===DEFAULT_BOOK_API_URL)localStorage.removeItem(BOOK_API_KEY);
      }
      const set=(key,value,allowed)=>{if(allowed.includes(value))localStorage.setItem(key,value)};
      set(VIEW_MODE_KEY,settings.viewMode,["covers","spines"]);
      set(THEME_KEY,settings.theme,["library","midnight","emerald","crimson"]);
      set(DENSITY_KEY,settings.density,["comfort","compact"]);
      if(typeof settings.ambient==="boolean")localStorage.setItem(AMBIENT_KEY,settings.ambient?"1":"0");
      if(typeof settings.overviewCollapsed==="boolean")localStorage.setItem(OVERVIEW_COLLAPSED_KEY,settings.overviewCollapsed?"1":"0");
      set(LIBRARY_LIGHT_KEY,settings.libraryLight,["warm","moonlight","off"]);
      if(Object.prototype.hasOwnProperty.call(settings,"shelfDecor")){
        const normalized=normalizeShelfDecorV151(settings.shelfDecor);
        localStorage.setItem(SHELF_DECOR_KEY,JSON.stringify(normalized));
        shelfDecor=normalized;
      }
    }
    function commitImportV13(data,mode,plan){
      const old=backupSnapshotV13();
      const meta=mode==="replace"?(data.hasSeriesMeta?data.seriesMeta:old.seriesMeta):{...data.seriesMeta,...old.seriesMeta};
      // Retain custom designs when restoring a pre-editor backup. Local choices win on merge.
      for(const [key,entry] of Object.entries(old.seriesMeta)){
        if(mode==="merge" && !entry?.design && data.seriesMeta[key]?.design){
          meta[key]={...entry,design:data.seriesMeta[key].design};
        }else if(mode==="replace" && data.schemaVersion<11 && entry?.design){
          meta[key]={...meta[key],design:entry.design};
        }
      }
      const plannedJournal=journalImportPlanV14(data,plan,mode);
      let plannedSessions;
      try{plannedSessions=window.ReadingSessions.planImport(data,mode,plan)}
      catch(err){alert(err.message);return false}
      let plannedWorldbuilding;
      try{plannedWorldbuilding=window.Worldbuilding.planImport(data,mode,plan)}
      catch(err){alert(err.message);return false}
      let plannedCharacterNetwork;
      try{plannedCharacterNetwork=window.CharacterNetwork.planImport(data,mode,plan)}
      catch(err){alert(err.message);return false}
      let plannedTimeline;
      try{plannedTimeline=window.WorldTimeline.planImport(data,mode,plan,plannedCharacterNetwork)}
      catch(err){alert(err.message);return false}
      const changes=mode==="replace"?0:readIntStorage(CHANGES_SINCE_BACKUP_KEY,0)+Math.max(1,plan.added+plan.collectionAdded+plan.collectionUpdated);
      const previous={
        goals:localStorage.getItem(GOALS_KEY),
        title:localStorage.getItem(READER_TITLE_KEY),
        books:localStorage.getItem(STORAGE_KEY),collections:localStorage.getItem(COLLECTIONS_KEY),seriesMeta:localStorage.getItem(SERIES_META_KEY),
        source:localStorage.getItem(BOOK_API_KEY),view:localStorage.getItem(VIEW_MODE_KEY),theme:localStorage.getItem(THEME_KEY),density:localStorage.getItem(DENSITY_KEY),ambient:localStorage.getItem(AMBIENT_KEY),overview:localStorage.getItem(OVERVIEW_COLLAPSED_KEY),light:localStorage.getItem(LIBRARY_LIGHT_KEY),journal:localStorage.getItem(READING_JOURNAL_KEY),decor:localStorage.getItem(SHELF_DECOR_KEY),sessions:localStorage.getItem("my_bookshelf_reading_sessions_v1"),activeSession:localStorage.getItem("my_bookshelf_active_reading_session_v1"),worldbuilding:localStorage.getItem("my_bookshelf_worldbuilding_v1"),characterNetwork:localStorage.getItem("my_bookshelf_character_network_v1"),worldTimeline:localStorage.getItem("my_bookshelf_world_timeline_v1"),last:localStorage.getItem(LAST_BACKUP_KEY),changes:localStorage.getItem(CHANGES_SINCE_BACKUP_KEY)
      };
      const restoreRaw=(key,value)=>{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value)};
      try{
        // The canonical book store is the largest write. Do it before modifying any settings.
        localStorage.setItem(STORAGE_KEY,JSON.stringify(plan.books));
        localStorage.setItem(COLLECTIONS_KEY,JSON.stringify(plan.collections));
        localStorage.setItem(READING_JOURNAL_KEY,JSON.stringify(plannedJournal));
        localStorage.setItem("my_bookshelf_reading_sessions_v1",JSON.stringify(plannedSessions.entries));
        if(plannedSessions.active)localStorage.setItem("my_bookshelf_active_reading_session_v1",JSON.stringify(plannedSessions.active));
        else localStorage.removeItem("my_bookshelf_active_reading_session_v1");
        localStorage.setItem("my_bookshelf_worldbuilding_v1",JSON.stringify(plannedWorldbuilding.entries));
        localStorage.setItem("my_bookshelf_character_network_v1",JSON.stringify({characters:plannedCharacterNetwork.characters,relationships:plannedCharacterNetwork.relationships}));
        localStorage.setItem("my_bookshelf_world_timeline_v1",JSON.stringify(plannedTimeline));
        localStorage.setItem(SERIES_META_KEY,JSON.stringify(meta));
        restoreImportedSettingsV13(data.settings,mode);
        if(mode==="replace")localStorage.setItem(LAST_BACKUP_KEY,data.exportedAt||new Date().toISOString());
        localStorage.setItem(CHANGES_SINCE_BACKUP_KEY,String(changes));
      }catch(err){
        for(const [key,value] of [
          [STORAGE_KEY,previous.books],[COLLECTIONS_KEY,previous.collections],[SERIES_META_KEY,previous.seriesMeta],
          [BOOK_API_KEY,previous.source],[VIEW_MODE_KEY,previous.view],[THEME_KEY,previous.theme],[DENSITY_KEY,previous.density],
          [AMBIENT_KEY,previous.ambient],[OVERVIEW_COLLAPSED_KEY,previous.overview],[LIBRARY_LIGHT_KEY,previous.light],
          [GOALS_KEY,previous.goals],[READER_TITLE_KEY,previous.title],[READING_JOURNAL_KEY,previous.journal],[SHELF_DECOR_KEY,previous.decor],["my_bookshelf_reading_sessions_v1",previous.sessions],["my_bookshelf_active_reading_session_v1",previous.activeSession],["my_bookshelf_worldbuilding_v1",previous.worldbuilding],["my_bookshelf_character_network_v1",previous.characterNetwork],["my_bookshelf_world_timeline_v1",previous.worldTimeline],[LAST_BACKUP_KEY,previous.last],[CHANGES_SINCE_BACKUP_KEY,previous.changes]
        ]){try{restoreRaw(key,value)}catch(rollbackErr){console.error("Rollback fehlgeschlagen:",key,rollbackErr)}}
        books=old.books;collections=old.collections;readingJournal=old.readingJournal||{};shelfDecor=loadShelfDecorV151();window.ReadingSessions.restoreMemory(old.readingSessions);window.Worldbuilding.restoreMemory(old.worldbuilding);window.CharacterNetwork.restoreMemory(old.characterNetwork);window.WorldTimeline.restoreMemory(old.worldTimeline);
        alert("Der Import konnte nicht vollständig gespeichert werden. Die bisherigen Daten wurden nach Möglichkeit wiederhergestellt. Bitte lösche keine Website-Daten und behalte deine Backup-Datei.");
        return false;
      }
      books=plan.books;collections=plan.collections;readingJournal=plannedJournal;shelfDecor=loadShelfDecorV151();window.ReadingSessions.applyImported(plannedSessions);window.Worldbuilding.applyImported(plannedWorldbuilding);window.CharacterNetwork.applyImported(plannedCharacterNetwork);window.WorldTimeline.applyImported(plannedTimeline);
      activeCollectionId="all";
      localStorage.setItem(COLLECTIONS_CHOICE_KEY,"all");
      pendingImportBackup=null;
      $("importPreviewDialog").close();$("exportDialog").close();
      applyThemeUi();applyOverviewUi();applyViewToggleUi();render();renderBackupReminder();
      return true;
    }
