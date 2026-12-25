import { $, esc, K, DEF, D, normStore, pickStoreEntry, toastTimer, toast, p2, ymd, pd, today, fmt, add, diffDays, dname, j, ws, weekStart, prevMo, ageOn, ageNow, starts, occurs, eventsOn, DT, DS, HC, pubHol, dayType, PRIO_LIST, PRIO_INFO, normPrio, PROJ_COLS, GRP_KINDS, EK, ICONS, LEADS, GR, T, byText, refName, parseTags, allTags, S, RT, RR, rt, tn, inv, pn, rname, graph, clr, habFreq, habStat, habStreak, px7Bar, APP_VERSION, WIP, cnt, nextDue, deleteEntity, fresh, mergeData, resetAreas, sortTasks, isDaily, habDue, onHome, PLANS, allSets, invalidateSets, prsOf, exNames, lastSets, prLine, icsEscape, G, invalidateGraph, taskFilt, setTaskFilt, setD, buildICSLines } from "./core.js";

function loadLocalFallback(){
  try{const s=localStorage.getItem(K);if(s)try{const p=JSON.parse(s);Object.assign(D,p&&p.data&&typeof p.data==="object"?p.data:p)}catch(e){BAD=s;console.warn("Saved application data could not be parsed.",e);try{localStorage.setItem(K+"-corrupt",s)}catch(err){console.warn("Could not preserve corrupt data marker.",err)}}}catch(e){console.warn("Local storage could not be read.",e)}
}
let perkDB=null,idbReady=false,idbFailed=false;
let BAD=null;
let afterInit=null;
const setAfterInit=fn=>{afterInit=fn};
const setBAD=v=>{BAD=v};
const openPerkDB=()=>new Promise((resolve,reject)=>{
  if(!("indexedDB" in window)){reject(new Error("IndexedDB unavailable"));return}
  const req=indexedDB.open("perkylate-storage",1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("state"))req.result.createObjectStore("state")};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error("IndexedDB open failed"));
});
const idbGet=key=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readonly"),q=tx.objectStore("state").get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
const idbPut=(key,value)=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readwrite");tx.objectStore("state").put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
// Stored entries are envelopes {savedAt, data}; legacy raw state records count as oldest.

let saveChain=Promise.resolve();
const save=()=>{
  if(BAD!==null){toast("Saving is paused until you restore or wipe the corrupt data.");return}
  const entry={savedAt:Date.now(),data:D};
  if(idbReady){saveChain=saveChain.then(()=>idbPut("app",entry)).catch(e=>{console.warn("IndexedDB save failed; retaining a local backup.",e);try{localStorage.setItem(K,JSON.stringify(entry))}catch(err){console.warn("Local backup also failed.",err);toast("Could not save. Device storage is full or blocked.")}});return}
  try{localStorage.setItem(K,JSON.stringify(entry))}catch(e){console.warn("Local storage save failed.",e);toast("Could not save. Storage is full or blocked.")}
};
async function initialiseStorage(){
  if(BAD!==null)return;
  try{
    perkDB=await openPerkDB();
    const idbE=normStore(await idbGet("app"));
    let lsE=null;try{lsE=normStore(JSON.parse(localStorage.getItem(K)||"null"))}catch(e){}
    const winner=pickStoreEntry(idbE,lsE);
    if(winner)Object.assign(D,winner.data);
    await idbPut("app",{savedAt:Date.now(),data:D});
    idbReady=true;
    await loadBeforeImport();
    try{localStorage.removeItem(K)}catch(e){console.warn("Could not remove migrated local data.",e)}
  }catch(e){idbFailed=true;console.warn("IndexedDB unavailable; using local storage.",e)}
  seed();
  if(afterInit)afterInit();
  if(idbFailed&&navigator.storage?.estimate){navigator.storage.estimate().then(x=>console.info("Storage estimate",x)).catch(e=>console.warn("Storage estimate unavailable.",e))}
}

function seed(){
  ["areas","events","habits","tasks","projects","workouts","routines","people","groups","places","recipes","notes","rels","relTypes","relRules"].forEach(k=>{if(!Array.isArray(D[k]))D[k]=[]});
  if(!D.days||typeof D.days!=="object")D.days={};
  D.settings={...DEF,...D.settings};
  Object.values(D.settings.lv||{}).forEach(st=>{if(st&&st.f&&typeof st.f==="object")delete st.f.undefined});
  D.areas.forEach(a=>{if(!a.title&&a.name){a.title=a.name;delete a.name}});
  if(!D.settings.seeded){
    D.relTypes=RT.map(([id,name,fn,mn,inverse,mode,desc])=>({id,name,fn,mn,inverse,mode,desc}));
    D.relRules=RR.map(([a,b,c],i)=>({id:"rule"+i,a,b,c}));
    D.settings.seeded=1;
  } else {
    RT.filter(x=>x[5]==="Group").forEach(([id,name,fn,mn,inverse,mode,desc])=>{
      if(!D.relTypes.some(t=>t.id===id))D.relTypes.push({id,name,fn,mn,inverse,mode,desc});
    });
  }
  resetAreas();
  D.recipes.forEach(r=>{if(!r.ingr&&r.ingredients)r.ingr=r.ingredients.split(/\n+/).map(s=>s.trim()).filter(Boolean).map(t=>({t,q:"",u:""}))});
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
        g={id:crypto.randomUUID(),name:r.grp,kind:kindMap[r.type]||"Other",color:"#5b4bdb",notes:"",created_at:now,updated_at:now};
        D.groups.push(g);
      }
      const p=D.people.find(x=>x.id===r.a);
      if(p&&!p.groups.includes(g.id))p.groups.push(g.id);
    });
    D.rels=D.rels.filter(r=>!r.grp);
  }
  invalidateGraph();invalidateSets();save();
}


function setRel(a,b,type){clr(a,b);const now=new Date().toISOString();D.rels.push({id:crypto.randomUUID(),a,b,type:type==="-"?"":type,created_at:now,updated_at:now});save()}
function delRel(a,b){clr(a,b);save()}

let beforeImport=null;
const hasPrev=()=>!!beforeImport;
const saveBeforeImport=async()=>{beforeImport={savedAt:Date.now(),data:structuredClone(D)};if(idbReady){try{await idbPut("before-import",beforeImport)}catch(e){console.warn("Could not save pre-import snapshot",e)}}else{try{localStorage.setItem(K+"-before-import",JSON.stringify(beforeImport))}catch(e){console.warn("Could not save pre-import snapshot",e)}}};
const loadBeforeImport=async()=>{if(idbReady)try{beforeImport=normStore(await idbGet("before-import"))}catch(e){}if(!beforeImport)try{beforeImport=normStore(JSON.parse(localStorage.getItem(K+"-before-import")||"null"))}catch(e){}};
const getBeforeImport=async()=>{
  if(beforeImport)return structuredClone(beforeImport.data);
  if(idbReady)try{const e=normStore(await idbGet("before-import"));if(e){beforeImport=e;return structuredClone(e.data)}}catch(e){}
  try{const e=normStore(JSON.parse(localStorage.getItem(K+"-before-import")||"null"));if(e){beforeImport=e;return structuredClone(e.data)}}catch(e){}
  return null;
};
const clearBeforeImport=()=>{beforeImport=null;if(idbReady)try{const tx=perkDB.transaction("state","readwrite");tx.objectStore("state").delete("before-import")}catch(e){}try{localStorage.removeItem(K+"-before-import")}catch(e){}};

export { loadLocalFallback, perkDB, BAD, afterInit, setAfterInit, setBAD, openPerkDB, idbGet, idbPut, saveChain, save, initialiseStorage, seed, setRel, delRel, hasPrev, saveBeforeImport, loadBeforeImport, getBeforeImport, clearBeforeImport };
