import { K, DEF, D, normStore, pickStoreEntry, toast, normPrio, parseTags, SCHEMA_VERSION, RT, RR, clr, resetAreas, invalidateSets, invalidateGraph, setD, fresh, clearUndo } from "./core.js";
import { invalidateTags } from "./tags.js";

let lsDirty=false;
function loadLocalFallback(){
  try{
    const s=localStorage.getItem(K);
    if(s){
      lsDirty=true;
      try{const p=JSON.parse(s);setD(fresh(p&&p.data&&typeof p.data==="object"?p.data:p))}
      catch(e){BAD=s;console.warn("Saved application data could not be parsed.",e);try{localStorage.setItem(K+"-corrupt",s)}catch(err){console.warn("Could not preserve corrupt data marker.",err)}}
    }
  }catch(e){console.warn("Local storage could not be read.",e)}
}
let perkDB=null,idbReady=false,idbFailed=false;
let BAD=null;
let afterInit=null;
const setAfterInit=fn=>{afterInit=fn};
const setBAD=v=>{BAD=v};
const openPerkDB=()=>new Promise((resolve,reject)=>{
  if(!("indexedDB" in window)){reject(new Error("IndexedDB unavailable"));return}
  const req=indexedDB.open("perkylater-storage",1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("state"))req.result.createObjectStore("state")};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error("IndexedDB open failed"));
});
const idbGet=key=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readonly"),q=tx.objectStore("state").get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
const idbPut=(key,value)=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readwrite");tx.objectStore("state").put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
// Stored entries are envelopes {savedAt, data}; legacy raw state records count as oldest.

let saveChain=Promise.resolve(),syncChain=Promise.resolve(),syncChannel=null,saveVersion=0;
const senderId=crypto.randomUUID();
let syncBefore=()=>true,syncAfter=()=>{};
const setSyncHandlers=(before,after)=>{syncBefore=before||(()=>true);syncAfter=after||(()=>{})};
const postSaved=savedAt=>{if(!syncChannel)return;try{syncChannel.postMessage({type:"saved",savedAt,senderId})}catch(e){console.warn("Could not notify other tabs.",e)}};
const storedApp=async()=>{
  let idbE=null,lsE=null;
  if(idbReady)try{idbE=normStore(await idbGet("app"))}catch(e){console.warn("Could not read IndexedDB during sync; trying the local backup.",e)}
  try{lsE=normStore(JSON.parse(localStorage.getItem(K)||"null"))}catch(e){console.warn("Could not read local data during sync.",e)}
  return pickStoreEntry(idbE,lsE);
};
const applyRemote=async()=>{
  while(true){
    const version=saveVersion,remote=await storedApp();
    if(!remote||!remote.data||typeof remote.data!=="object"||Array.isArray(remote.data))return false;
    if(!await syncBefore(remote))return false;
    const saved=await saveChain;
    if(saved===false)return false;
    if(version!==saveVersion)continue;
    setD(fresh(remote.data));clearUndo();await syncAfter(remote);return true;
  }
};
const receiveSync=message=>{
  if(!message||message.type!=="saved"||typeof message.senderId!=="string"||message.senderId===senderId||!Number.isFinite(message.savedAt))return Promise.resolve(false);
  syncChain=syncChain.then(()=>saveChain).then(()=>applyRemote()).catch(e=>{console.warn("Could not apply another tab's saved data.",e);return false});
  return syncChain;
};
const startSync=()=>{
  if(syncChannel||typeof window==="undefined"||!("BroadcastChannel" in window))return syncChannel;
  try{
    syncChannel=new BroadcastChannel("perkylater-sync");
    syncChannel.onmessage=e=>receiveSync(e.data);
  }catch(e){syncChannel=null;console.warn("Cross-tab synchronisation is unavailable.",e)}
  return syncChannel;
};
const clearLocalFallback=()=>{
  if(!lsDirty)return;
  try{localStorage.removeItem(K);lsDirty=false}catch(e){console.warn("Could not remove the recovered local backup.",e)}
};
const save=(options={})=>{
  invalidateTags();
  saveVersion++;
  if(BAD!==null){toast("Saving is paused until you restore or wipe the corrupt data.");return Promise.resolve(false)}
  const entry={savedAt:Date.now(),data:structuredClone(D)},notify=()=>{if(!options.silent)postSaved(entry.savedAt)};
  if(idbReady){
    saveChain=saveChain.then(async()=>{await idbPut("app",entry);clearLocalFallback();notify();return true}).catch(e=>{console.warn("IndexedDB save failed; retaining a local backup.",e);try{localStorage.setItem(K,JSON.stringify(entry));lsDirty=true;notify();return true}catch(err){console.warn("Local backup also failed.",err);toast("Could not save. Device storage is full or blocked.");return false}});
    return saveChain;
  }
  try{localStorage.setItem(K,JSON.stringify(entry));lsDirty=true;notify();return Promise.resolve(true)}catch(e){console.warn("Local storage save failed.",e);toast("Could not save. Storage is full or blocked.");return Promise.resolve(false)}
};
async function initialiseStorage(){
  if(BAD!==null)return;
  let persist=false;
  try{
    perkDB=await openPerkDB();
    const idbE=normStore(await idbGet("app"));
    let lsE=null;
    try{lsE=normStore(JSON.parse(localStorage.getItem(K)||"null"))}catch(e){console.warn("Could not read local data during startup.",e)}
    if(lsE)lsDirty=true;
    const winner=pickStoreEntry(idbE,lsE);
    if(winner){
      const hydrated=fresh(winner.data);
      persist=winner===lsE||!idbE||JSON.stringify(hydrated)!==JSON.stringify(winner.data);
      setD(hydrated);
      if(winner===idbE&&lsE)clearLocalFallback();
    }else persist=true;
    idbReady=true;
  }catch(e){idbFailed=true;console.warn("IndexedDB unavailable; using local storage.",e)}
  await loadBeforeImport();
  const changed=seed();
  if(persist||changed)await save({silent:true});
  startSync();
  if(afterInit)afterInit();
  if(idbFailed&&navigator.storage?.estimate){navigator.storage.estimate().then(x=>console.info("Storage estimate",x)).catch(e=>console.warn("Storage estimate unavailable.",e))}
}

function seed(){
  const before=JSON.stringify(D);
  ["areas","events","habits","tasks","projects","workouts","routines","people","groups","places","recipes","notes","rels","relTypes","relRules"].forEach(k=>{if(!Array.isArray(D[k]))D[k]=[]});
  if(!D.days||typeof D.days!=="object")D.days={};
  D.settings={...DEF,...D.settings};
  Object.values(D.settings.lv||{}).forEach(st=>{if(st&&st.f&&typeof st.f==="object")delete st.f.undefined});
  D.areas.forEach(a=>{if(!a.title&&a.name){a.title=a.name;delete a.name}});
  if(!D.settings.seeded){
    D.relTypes=RT.map(([id,name,inverse,mode,desc])=>({id,name,inverse,mode,desc}));
    D.relRules=RR.map(([a,b,c],i)=>({id:"rule"+i,a,b,c}));
    D.settings.seeded=1;
  }
  resetAreas();
  D.recipes.forEach(r=>{
    if(!Array.isArray(r.ingr)&&typeof r.ingredients==="string")r.ingr=r.ingredients.split(/\n+/).map(s=>s.trim()).filter(Boolean).map(t=>({t,q:"",u:""}));
    if(Object.hasOwn(r,"ingredients"))delete r.ingredients;
  });
  D.projects.forEach(x=>{if(x.status==="On hold")x.status="Parking lot"});
  if(!D.people.some(q=>q.id==="me"))D.people.unshift({id:"me",name:"Me",me:true,groups:[]});
  D.tasks.forEach(k=>{
    k.priority=normPrio(k.priority);
    if(!Array.isArray(k.tags))k.tags=parseTags(k.tags);
    if(!Array.isArray(k.people))k.people=k.people?[k.people]:[];
  });
  D.people.forEach(p=>{if(!Array.isArray(p.groups))p.groups=[]});
  D.events.forEach(e=>{if(!Array.isArray(e.people))e.people=[]});
  const legacyGrps=D.rels.filter(r=>r.grp);
  if(legacyGrps.length){
    legacyGrps.forEach(r=>{
      const kindMap={colleague:"Colleagues",household:"Household",sportsteam:"Sports team",familygroup:"Family group",friendgroup:"Friendship group",clubgroup:"Club / Community"};
      let g=D.groups.find(x=>x.name.toLowerCase()===r.grp.toLowerCase());
      if(!g){
        const now=new Date().toISOString();
        g={id:crypto.randomUUID(),name:r.grp,kind:Object.hasOwn(kindMap,r.type)?kindMap[r.type]:"Other",color:"#5b4bdb",notes:"",created_at:now,updated_at:now};
        D.groups.push(g);
      }
      const p=D.people.find(x=>x.id===r.a);
      if(p&&!p.groups.includes(g.id))p.groups.push(g.id);
    });
    D.rels=D.rels.filter(r=>!r.grp);
  }
  [...D.people,...D.places].forEach(record=>{
    if(record.contacts&&(!Array.isArray(record.contacts)||record.contacts.length))return;
    const fields=[["phone","phone","Phone"],["email","email","Email"],["address","address","Address"]];
    const hasValue=([key])=>!!String(record[key]??"").trim();
    const contacts=fields.filter(hasValue).map(([key,kind,label])=>({id:crypto.randomUUID(),kind,label,value:record[key]}));
    if(contacts.length){
      record.contacts=contacts;
      fields.forEach(([key])=>delete record[key]);
    }
  });
  D.settings.schemaVersion=SCHEMA_VERSION;
  invalidateGraph();invalidateSets();
  return JSON.stringify(D)!==before;
}


function setRel(a,b,type){clr(a,b);const now=new Date().toISOString();D.rels.push({id:crypto.randomUUID(),a,b,type:type==="-"?"":type,created_at:now,updated_at:now});save()}
function delRel(a,b){clr(a,b);save()}

let beforeImport=null;
const hasPrev=()=>!!beforeImport;
const saveBeforeImport=async()=>{beforeImport={savedAt:Date.now(),data:structuredClone(D)};if(idbReady){try{await idbPut("before-import",beforeImport)}catch(e){console.warn("Could not save pre-import snapshot",e)}}else{try{localStorage.setItem(K+"-before-import",JSON.stringify(beforeImport))}catch(e){console.warn("Could not save pre-import snapshot",e)}}};
const loadBeforeImport=async()=>{if(idbReady)try{beforeImport=normStore(await idbGet("before-import"))}catch(e){console.warn("Could not load the IndexedDB pre-import snapshot.",e)}if(!beforeImport)try{beforeImport=normStore(JSON.parse(localStorage.getItem(K+"-before-import")||"null"))}catch(e){console.warn("Could not load the local pre-import snapshot.",e)}};
const getBeforeImport=async()=>{
  if(beforeImport)return structuredClone(beforeImport.data);
  if(idbReady)try{const e=normStore(await idbGet("before-import"));if(e){beforeImport=e;return structuredClone(e.data)}}catch(e){console.warn("Could not read the IndexedDB pre-import snapshot.",e)}
  try{const e=normStore(JSON.parse(localStorage.getItem(K+"-before-import")||"null"));if(e){beforeImport=e;return structuredClone(e.data)}}catch(e){console.warn("Could not read the local pre-import snapshot.",e)}
  return null;
};
const clearBeforeImport=()=>{beforeImport=null;if(idbReady)try{const tx=perkDB.transaction("state","readwrite");tx.objectStore("state").delete("before-import");tx.onerror=()=>console.warn("Could not clear the IndexedDB pre-import snapshot.",tx.error);tx.onabort=()=>console.warn("Clearing the IndexedDB pre-import snapshot was aborted.",tx.error)}catch(e){console.warn("Could not clear the IndexedDB pre-import snapshot.",e)}try{localStorage.removeItem(K+"-before-import")}catch(e){console.warn("Could not clear the local pre-import snapshot.",e)}};

export { loadLocalFallback, perkDB, BAD, setAfterInit, setBAD, setSyncHandlers, startSync, save, initialiseStorage, seed, setRel, delRel, hasPrev, saveBeforeImport, getBeforeImport, clearBeforeImport };
