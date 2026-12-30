import { K, DEF, D, normStore, pickStoreEntry, toast, normPrio, parseTags, SCHEMA_VERSION, RT, RR, clr, resetAreas, invalidateSets, invalidateGraph, setD, fresh, clearUndo } from "./core.js";
import { invalidateTags } from "./tags.js";
import { mergeSnapshots, syncEqual } from "./sync-merge.js";
import { isValidBackup } from "./backup.js";

let lsDirty=false;
function loadLocalFallback(){
  let raw;
  try{raw=localStorage.getItem(K)}catch(e){console.warn("Local storage could not be read.",e);return}
  if(raw===null)return;
  lsDirty=true;
  try{
    const entry=parseLocalEntry(raw);
    if(entry)setD(fresh(entry.data));
  }catch(e){
    const error=e instanceof StoredDataError?e:new StoredDataError("local",raw,e);
    console.warn("Saved application data could not be read.",error);
    preserveCorrupt(error);
  }
}
let perkDB=null,idbReady=false,idbFailed=false,storageInitialised=false;
let BAD=null,badPreserved=false,badSchema=null;
let afterInit=null;
const setAfterInit=fn=>{afterInit=fn};
const setBAD=v=>{BAD=v;if(v===null){badPreserved=false;badSchema=null}};
const openPerkDB=()=>new Promise((resolve,reject)=>{
  if(!("indexedDB" in window)){reject(new Error("IndexedDB unavailable"));return}
  const req=indexedDB.open("perkylater-storage",1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("state"))req.result.createObjectStore("state")};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error("IndexedDB open failed"));
});
const idbGet=key=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readonly"),q=tx.objectStore("state").get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
const idbPut=(key,value)=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readwrite");tx.objectStore("state").put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
const idbDelete=key=>new Promise((resolve,reject)=>{const tx=perkDB.transaction("state","readwrite");tx.objectStore("state").delete(key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error("IndexedDB delete failed"));tx.onabort=()=>reject(tx.error||new Error("IndexedDB delete was aborted"))});
const copy=value=>structuredClone(value);
const revisionOf=entry=>Number.isSafeInteger(entry?.revision)&&entry.revision>=0?entry.revision:0;
const savedAtOf=entry=>Number.isFinite(entry?.savedAt)?entry.savedAt:0;

class StoredDataError extends Error {
  constructor(backend,raw,cause){super("Invalid stored application data",{cause});this.name="StoredDataError";this.backend=backend;this.raw=raw}
}
class SchemaVersionError extends StoredDataError {
  constructor(backend,raw,version){super(backend,raw,new Error("Newer schema versions require an app update"));this.name="SchemaVersionError";this.schemaVersion=version}
}

const rawText=value=>typeof value==="string"?value:JSON.stringify(value)??String(value);
const parseStoreEntry=(value,backend,raw=value)=>{
  if(value===null||value===undefined)return null;
  try{
    if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("The stored record is not an object");
    const enveloped=["data","savedAt","revision"].some(key=>Object.hasOwn(value,key));
    const entry=enveloped?value:{savedAt:0,revision:0,data:value};
    if(!entry.data||typeof entry.data!=="object"||Array.isArray(entry.data))throw new Error("The stored envelope has invalid data");
    if(enveloped&&!Number.isFinite(entry.savedAt))throw new Error("The stored envelope has an invalid timestamp");
    if(enveloped&&entry.revision!==undefined&&(!Number.isSafeInteger(entry.revision)||entry.revision<0))throw new Error("The stored envelope has an invalid revision");
    if(!isValidBackup(entry.data))throw new Error("The stored application data is malformed");
    const schemaVersion=Number(entry.data.settings?.schemaVersion??1);
    if(schemaVersion>SCHEMA_VERSION)throw new SchemaVersionError(backend,raw,schemaVersion);
    return entry;
  }catch(e){throw e instanceof StoredDataError?e:new StoredDataError(backend,raw,e)}
};
const parseLocalEntry=raw=>{
  if(raw===null)return null;
  let value;
  try{value=JSON.parse(raw)}catch(e){throw new StoredDataError("local",raw,e)}
  return parseStoreEntry(value,"local",raw);
};
const preserveCorrupt=async error=>{
  const first=BAD===null;
  if(first){BAD=rawText(error.raw);badPreserved=false;badSchema=error instanceof SchemaVersionError?error.schemaVersion:null}
  let preserved=false;
  if(error.backend==="idb"&&perkDB)try{await idbPut("app-corrupt",error.raw);preserved=true}catch(e){console.warn("Could not preserve corrupt IndexedDB data.",e)}
  else if(error.backend==="local")try{localStorage.setItem(K+"-corrupt",error.raw);preserved=true}catch(e){console.warn("Could not preserve corrupt local data.",e)}
  badPreserved=first?preserved:badPreserved&&preserved;
  return preserved;
};
const savePauseMessage=()=>badSchema!==null
  ?`Saving is paused. Update PerkyLater to open data using schema ${badSchema}.`
  :"Saving is paused until you restore or wipe the corrupt data.";

let saveChain=Promise.resolve(),syncChain=Promise.resolve(),syncChannel=null,saveVersion=0,savePending=0;
let baseData=null,baseRevision=0,baseSavedAt=0,currentRevision=0;
const senderId=crypto.randomUUID();
let syncBefore=()=>true,syncAfter=()=>{},conflictHandler=null;
const setSyncHandlers=(before,after)=>{syncBefore=before||(()=>true);syncAfter=after||(()=>{})};
const setConflictHandler=handler=>{conflictHandler=handler||null};
const postSaved=entry=>{if(!syncChannel)return;try{syncChannel.postMessage({type:"saved",savedAt:entry.savedAt,revision:entry.revision,senderId})}catch(e){console.warn("Could not notify other tabs.",e)}};

class SyncConflict extends Error {
  constructor(details){super("Concurrent changes require resolution");this.details=details}
}

const conflictDetails=(baseSnapshot,local,remote,remoteRevision,conflicts)=>({
  savedAt:Date.now(),baseRevision:baseSnapshot.revision,remoteRevision,
  base:copy(baseSnapshot.data),local:copy(local),remote:copy(remote),conflicts:copy(conflicts),
});

const prepareEntry=(current,localSnapshot,baseSnapshot,resolution)=>{
  let remote=current,remoteRevision=revisionOf(remote);
  if(remote&&remoteRevision===0&&baseSnapshot.revision>0&&savedAtOf(remote)>baseSnapshot.savedAt)remoteRevision=baseSnapshot.revision+1;
  if(remote&&(remoteRevision<baseSnapshot.revision||remoteRevision===baseSnapshot.revision&&savedAtOf(remote)<baseSnapshot.savedAt)){remote=null;remoteRevision=baseSnapshot.revision}
  if(!remote)remoteRevision=baseSnapshot.revision;
  const remoteData=remote&&remote.data&&typeof remote.data==="object"&&!Array.isArray(remote.data)?remote.data:baseSnapshot.data;
  const resolver=resolution?detail=>({resolved:true,value:detail[resolution]}):null;
  const merged=mergeSnapshots(baseSnapshot.data,localSnapshot,remoteData,resolver);
  if(merged.conflicts.length&&!resolution)return{details:conflictDetails(baseSnapshot,localSnapshot,remoteData,remoteRevision,merged.conflicts)};
  const revision=Math.max(currentRevision,remoteRevision,baseSnapshot.revision)+1;
  const data=JSON.parse(JSON.stringify(merged.data));
  return{entry:{savedAt:Date.now(),revision,data},data,revision};
};

const idbSave=(localSnapshot,baseSnapshot,resolution)=>new Promise((resolve,reject)=>{
  let result=null,error=null,settled=false;
  const tx=perkDB.transaction("state","readwrite"),store=tx.objectStore("state"),request=store.get("app");
  const fail=cause=>{
    if(settled)return;
    settled=true;reject(cause);
    try{tx.abort?.()}catch{}
  };
  tx.oncomplete=()=>{if(settled)return;settled=true;if(error)reject(error);else resolve(result)};
  tx.onerror=()=>fail(tx.error||new Error("IndexedDB save failed"));
  tx.onabort=()=>fail(error||tx.error||new Error("IndexedDB save was aborted"));
  request.onerror=()=>fail(request.error||new Error("IndexedDB read failed"));
  request.onsuccess=()=>{
    if(settled)return;
    try{
      let localEntry=null;
      try{localEntry=parseLocalEntry(localStorage.getItem(K))}catch(cause){if(cause instanceof StoredDataError)throw cause;console.warn("Could not read local data during save.",cause)}
      const current=pickStoreEntry(parseStoreEntry(request.result,"idb"),localEntry);
      const prepared=prepareEntry(current,localSnapshot,baseSnapshot,resolution);
      if(prepared.details){error=new SyncConflict(prepared.details);fail(error);return}
      result={...prepared,storage:"idb",localEntry:localEntry?copy(localEntry):null};
      store.put(result.entry,"app");
    }catch(cause){error=cause;fail(cause)}
  };
});

const localSave=(localSnapshot,baseSnapshot,resolution)=>{
  const current=parseLocalEntry(localStorage.getItem(K));
  const prepared=prepareEntry(current,localSnapshot,baseSnapshot,resolution);
  if(prepared.details)throw new SyncConflict(prepared.details);
  localStorage.setItem(K,JSON.stringify(prepared.entry));lsDirty=true;
  const verified=normStore(JSON.parse(localStorage.getItem(K)||"null"));
  if(!verified||revisionOf(verified)!==prepared.revision||!syncEqual(verified.data,prepared.data)){
    const details=conflictDetails(baseSnapshot,prepared.data,verified?.data,revisionOf(verified),[{path:[],base:copy(baseSnapshot.data),local:copy(prepared.data),remote:copy(verified?.data)}]);
    throw new SyncConflict(details);
  }
  return{...prepared,storage:"local"};
};

const withSaveLock=callback=>{
  const locks=globalThis.navigator?.locks;
  return locks&&typeof locks.request==="function"?locks.request("perkylater-save",{mode:"exclusive"},callback):callback();
};

const preserveConflict=async details=>{
  let preserved=false;
  if(idbReady)try{await idbPut("sync-conflict",details);preserved=true}catch(e){console.warn("Could not preserve the IndexedDB sync conflict.",e)}
  try{localStorage.setItem(K+"-sync-conflict",JSON.stringify(details));preserved=true}catch(e){console.warn("Could not preserve the local sync conflict.",e)}
  if(!preserved)throw new Error("Could not preserve concurrent changes");
};

const resolveConflict=async(details,options)=>{
  await preserveConflict(details);
  if(options.silent||!conflictHandler){toast("Concurrent changes were preserved and need review before saving.");return null}
  const choice=await conflictHandler(details);
  return choice==="local"||choice==="remote"?choice:null;
};

const clearLocalFallback=(expectedEntry,check=false)=>{
  if(!lsDirty)return true;
  if(check&&typeof globalThis.navigator?.locks?.request!=="function")return false;
  try{
    if(check){
      const current=parseLocalEntry(localStorage.getItem(K));
      if(current===null){lsDirty=false;return true}
      if(expectedEntry===null||!syncEqual(current,expectedEntry))return false;
    }
    localStorage.removeItem(K);lsDirty=false;return true;
  }catch(e){
    if(e instanceof StoredDataError)preserveCorrupt(e);else console.warn("Could not remove the recovered local backup.",e);
    return false;
  }
};

const acceptOutcome=(outcome,localSnapshot,options)=>{
  let working=outcome.data;
  const mergedRemote=!syncEqual(outcome.data,localSnapshot);
  const finalize=()=>{
    baseData=copy(outcome.data);baseRevision=outcome.revision;baseSavedAt=outcome.entry.savedAt;currentRevision=Math.max(currentRevision,outcome.revision);
    if(outcome.storage==="idb"){
      if(!clearLocalFallback(outcome.localEntry,true)&&BAD===null)queueSync();
    }else lsDirty=true;
    setD(fresh(copy(working)));
    if(!options.silent)postSaved(outcome.entry);
    if(mergedRemote&&options.renderOnMerge!==false)return syncAfter(outcome.entry);
  };
  if(!syncEqual(D,localSnapshot)){
    const later=mergeSnapshots(localSnapshot,D,outcome.data);
    if(later.conflicts.length){
      const snapshot={data:localSnapshot,revision:Math.max(0,outcome.revision-1),savedAt:baseSavedAt};
      return preserveConflict(conflictDetails(snapshot,D,outcome.data,outcome.revision,later.conflicts)).then(()=>{
        toast("Later unsaved changes were preserved and need review.");working=D;return finalize();
      },e=>{
        working=D;return Promise.resolve(finalize()).then(()=>{throw e});
      });
    }
    working=later.data;
  }
  return finalize();
};

const commitWithStorage=async(storage,localSnapshot,baseSnapshot,options)=>{
  let resolution=null;
  for(let attempt=0;attempt<3;attempt++){
    try{
      await withSaveLock(async()=>{
        const outcome=await(storage==="idb"?idbSave(localSnapshot,baseSnapshot,resolution):localSave(localSnapshot,baseSnapshot,resolution));
        try{await acceptOutcome(outcome,localSnapshot,options)}catch(e){e.committed=true;throw e}
      });
    }catch(e){
      if(e instanceof StoredDataError){await preserveCorrupt(e);toast(savePauseMessage());return false}
      if(e.committed)throw e;
      if(!(e instanceof SyncConflict))throw e;
      try{resolution=await resolveConflict(e.details,options)}catch(resolutionError){
        console.warn("Could not preserve or resolve concurrent changes.",resolutionError);
        toast("Concurrent changes could not be resolved. Your local changes remain in this tab; export a backup before retrying.");
        return false;
      }
      if(!resolution)return false;
      continue;
    }
    return true;
  }
  toast("Concurrent changes kept arriving. Your recovery copies were preserved; please retry.");
  return false;
};

const storedApp=async()=>{
  let idbE=null,lsE=null,invalid=null;
  if(idbReady)try{idbE=parseStoreEntry(await idbGet("app"),"idb")}catch(e){
    if(e instanceof StoredDataError){invalid=e;await preserveCorrupt(e)}else console.warn("Could not read IndexedDB during sync; trying the local backup.",e)
  }
  try{lsE=parseLocalEntry(localStorage.getItem(K))}catch(e){
    if(e instanceof StoredDataError){invalid||=e;await preserveCorrupt(e)}else console.warn("Could not read local data during sync.",e)
  }
  return invalid?null:pickStoreEntry(idbE,lsE);
};
const effectiveRevision=entry=>{
  const revision=revisionOf(entry);
  return revision===0&&baseRevision>0&&savedAtOf(entry)>baseSavedAt?baseRevision+1:revision;
};
const applyRemote=async()=>{
  while(true){
    if(BAD!==null)return false;
    const version=saveVersion,remote=await storedApp();
    if(!remote||!remote.data||typeof remote.data!=="object"||Array.isArray(remote.data))return false;
    const remoteRevision=effectiveRevision(remote);
    if(baseData&&(remoteRevision<baseRevision||remoteRevision===baseRevision&&savedAtOf(remote)<=baseSavedAt))return false;
    if(!await syncBefore(remote))return false;
    const saved=await saveChain;
    if(saved===false)return false;
    if(version!==saveVersion)continue;
    const localSnapshot=copy(D),baseSnapshot={data:copy(baseData||D),revision:baseRevision,savedAt:baseSavedAt};
    if(syncEqual(localSnapshot,baseSnapshot.data)){
      setD(fresh(copy(remote.data)));
      baseData=copy(remote.data);baseRevision=remoteRevision;baseSavedAt=savedAtOf(remote);currentRevision=Math.max(currentRevision,remoteRevision);
      clearUndo();await syncAfter(remote);return true;
    }
    const savedLocal=await save({renderOnMerge:false});
    if(!savedLocal)return false;
    clearUndo();await syncAfter(remote);return true;
  }
};
const queueSync=()=>{
  syncChain=syncChain.then(()=>saveChain).then(()=>applyRemote()).catch(async e=>{
    if(e instanceof StoredDataError)await preserveCorrupt(e);
    console.warn("Could not apply another tab's saved data.",e);return false;
  });
  return syncChain;
};
const receiveSync=message=>{
  if(!message||message.type!=="saved"||typeof message.senderId!=="string"||message.senderId===senderId||!Number.isFinite(message.savedAt)||message.revision!==undefined&&(!Number.isSafeInteger(message.revision)||message.revision<0))return Promise.resolve(false);
  return queueSync();
};
const resumeSync=()=>storageInitialised&&BAD===null?queueSync():Promise.resolve(false);
const startSync=()=>{
  if(syncChannel||typeof window==="undefined"||!("BroadcastChannel" in window))return syncChannel;
  try{
    syncChannel=new BroadcastChannel("perkylater-sync");
    syncChannel.onmessage=e=>receiveSync(e.data);
  }catch(e){syncChannel=null;console.warn("Cross-tab synchronisation is unavailable.",e)}
  return syncChannel;
};

const save=(options={})=>{
  invalidateTags();
  saveVersion++;
  if(BAD!==null){toast(savePauseMessage());return Promise.resolve(false)}
  const localSnapshot=copy(D),baseSnapshot={data:copy(baseData||D),revision:baseRevision,savedAt:baseSavedAt};
  savePending++;
  const finish=promise=>{
    saveChain=promise.catch(e=>{console.warn("Could not save application data.",e);toast("Could not save. Device storage is full or blocked.");return false});
    return saveChain.finally(()=>{savePending--});
  };
  if(!idbReady&&savePending===1&&!globalThis.navigator?.locks){
    try{
      const outcome=localSave(localSnapshot,baseSnapshot,null);
      const acceptance=acceptOutcome(outcome,localSnapshot,options);
      if(acceptance&&typeof acceptance.then==="function")return finish(Promise.resolve(acceptance).then(()=>true));
      savePending--;
      saveChain=Promise.resolve(true);
      return saveChain;
    }catch(e){
      if(e instanceof StoredDataError){
        preserveCorrupt(e);toast(savePauseMessage());
        return finish(Promise.resolve(false));
      }
      if(!(e instanceof SyncConflict)){
        console.warn("Local storage save failed.",e);toast("Could not save. Device storage is full or blocked.");
        return finish(Promise.resolve(false));
      }
    }
  }
  const operation=async()=>{
    if(idbReady){
      try{return await commitWithStorage("idb",localSnapshot,baseSnapshot,options)}
      catch(e){if(e.committed)throw e;console.warn("IndexedDB save failed; retaining a local backup.",e)}
    }
    try{return await commitWithStorage("local",localSnapshot,baseSnapshot,options)}
    catch(e){console.warn("Local storage save failed.",e);toast("Could not save. Device storage is full or blocked.");return false}
  };
  return finish(saveChain.then(operation));
};
async function initialiseStorage(){
  if(BAD!==null){
    try{
      perkDB=await openPerkDB();
      parseStoreEntry(await idbGet("app"),"idb");
    }catch(e){
      if(e instanceof StoredDataError)await preserveCorrupt(e);
      else console.warn("IndexedDB could not be inspected during corruption recovery.",e);
    }
    return;
  }
  let persist=false,idbE=null,lsE=null,idbAvailable=false,retainLocal=false;
  try{
    perkDB=await openPerkDB();
    idbE=parseStoreEntry(await idbGet("app"),"idb");
    idbAvailable=true;
  }catch(e){
    if(e instanceof StoredDataError){await preserveCorrupt(e);return}
    idbFailed=true;console.warn("IndexedDB unavailable; using local storage.",e);
  }
  try{lsE=parseLocalEntry(localStorage.getItem(K))}catch(e){
    if(e instanceof StoredDataError){await preserveCorrupt(e);return}
    console.warn("Could not read local data during startup.",e);
  }
  if(lsE)lsDirty=true;
  const winner=pickStoreEntry(idbAvailable?idbE:null,lsE);
  if(winner){
    const hydrated=fresh(winner.data);
    persist=idbAvailable&&(winner===lsE||!idbE||JSON.stringify(hydrated)!==JSON.stringify(winner.data));
    setD(hydrated);
    baseData=copy(winner.data);baseRevision=revisionOf(winner);baseSavedAt=savedAtOf(winner);currentRevision=baseRevision;
    if(idbAvailable&&winner===idbE&&lsE)retainLocal=await withSaveLock(()=>!clearLocalFallback(lsE,true));
  }else persist=true;
  if(BAD!==null)return;
  idbReady=idbAvailable;
  await loadBeforeImport();
  const changed=seed();
  if(persist||changed)await save({silent:true,renderOnMerge:false});
  else if(baseData)baseData=copy(D);
  if(BAD!==null)return;
  storageInitialised=true;
  startSync();
  if(retainLocal)await queueSync();
  if(BAD!==null)return;
  if(afterInit)afterInit();
  if(idbFailed&&navigator.storage?.estimate){navigator.storage.estimate().then(x=>console.info("Storage estimate",x)).catch(e=>console.warn("Storage estimate unavailable.",e))}
}

function seed(){
  const schemaVersion=Number(D.settings?.schemaVersion??1);
  if(!Number.isInteger(schemaVersion)||schemaVersion<1||schemaVersion>SCHEMA_VERSION)throw new RangeError("Unsupported PerkyLater schema version: "+schemaVersion);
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


function setRel(a,b,type,persist=true){clr(a,b);const now=new Date().toISOString();D.rels.push({id:crypto.randomUUID(),a,b,type:type==="-"?"":type,created_at:now,updated_at:now});return persist?save():true}
function delRel(a,b,persist=true){clr(a,b);return persist?save():true}

let beforeImport=null;
const hasPrev=()=>!!beforeImport;
const readBeforeImport=async()=>{
  let idbE=null,lsE=null;
  if(perkDB)try{idbE=parseStoreEntry(await idbGet("before-import"),"idb")}catch(e){console.warn("Could not load the IndexedDB pre-import snapshot.",e)}
  try{
    const raw=localStorage.getItem(K+"-before-import");
    lsE=parseStoreEntry(raw===null?null:JSON.parse(raw),"local",raw);
  }catch(e){console.warn("Could not load the local pre-import snapshot.",e)}
  return pickStoreEntry(idbE,lsE);
};
const saveBeforeImport=async()=>{
  let snapshot;
  try{snapshot={savedAt:Math.max(Date.now(),(beforeImport?.savedAt||0)+1),data:copy(D)}}catch(e){console.warn("Could not copy data before import.",e);return false}
  if(idbReady){
    try{await idbPut("before-import",snapshot);beforeImport=snapshot;return true}
    catch(e){console.warn("Could not save the IndexedDB pre-import snapshot; trying local storage.",e)}
  }
  try{
    const raw=JSON.stringify(snapshot);
    localStorage.setItem(K+"-before-import",raw);
    if(localStorage.getItem(K+"-before-import")!==raw)throw new Error("The local pre-import snapshot could not be verified");
    beforeImport=snapshot;
    return true;
  }catch(e){console.warn("Could not save the local pre-import snapshot.",e);return false}
};
const loadBeforeImport=async()=>{beforeImport=await readBeforeImport()};
const getBeforeImport=async()=>{
  if(!beforeImport)beforeImport=await readBeforeImport();
  return beforeImport?copy(beforeImport.data):null;
};
const clearStoredKey=async(key,localKey)=>{
  let idbClean=true,localClean=true;
  if(perkDB)try{
    await idbDelete(key);
    idbClean=(await idbGet(key))===undefined;
  }catch(e){console.warn("Could not verify IndexedDB recovery cleanup for "+key+".",e);idbClean=false}
  try{
    localStorage.removeItem(localKey);
    localClean=localStorage.getItem(localKey)===null;
  }catch(e){console.warn("Could not verify local recovery cleanup for "+localKey+".",e);localClean=false}
  return idbClean&&localClean;
};
const clearBeforeImport=async()=>{
  const cleaned=await clearStoredKey("before-import",K+"-before-import");
  beforeImport=await readBeforeImport();
  return cleaned;
};
const clearRecoveryData=async()=>{
  const results=await Promise.all([
    clearBeforeImport(),
    clearStoredKey("app-corrupt",K+"-corrupt"),
    clearStoredKey("sync-conflict",K+"-sync-conflict"),
  ]);
  beforeImport=await readBeforeImport();
  return results.every(Boolean);
};
const clearAllData=async()=>{
  const results=await Promise.all([clearStoredKey("app",K),clearRecoveryData()]);
  return results.every(Boolean);
};

export { loadLocalFallback, perkDB, BAD, badPreserved, badSchema, setAfterInit, setBAD, setSyncHandlers, setConflictHandler, startSync, resumeSync, save, initialiseStorage, seed, setRel, delRel, hasPrev, saveBeforeImport, getBeforeImport, clearBeforeImport, clearRecoveryData, clearAllData };
