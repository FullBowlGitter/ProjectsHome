import { D, SCHEMA_VERSION, APP_VERSION, fileStamp, toast, deleteEntity as deleteRecord, snapshotDelete, pushUndo } from "./core.js";
import { save } from "./state.js";

let unsavedPanel=null;

export const clearUnsaved=()=>{
  unsavedPanel?.remove();
  unsavedPanel=null;
  if(typeof document!=="undefined"&&document.body?.dataset)delete document.body.dataset.unsaved;
};

const exportUnsaved=()=>{
  const payload={app:"perkylater-mvp",schema_version:SCHEMA_VERSION,app_version:APP_VERSION,exported_at:new Date().toISOString(),data:D};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="perkylater-unsaved-"+fileStamp()+".json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  toast("Backup with unsaved changes downloaded");
};

const offerUnsaved=(retry,message)=>{
  clearUnsaved();
  if(typeof document==="undefined"||!document.body)return;
  const panel=document.createElement("section"),text=document.createElement("p"),actions=document.createElement("div"),retryButton=document.createElement("button"),exportButton=document.createElement("button");
  panel.id="unsaved";panel.className="grp unsaved";panel.setAttribute("role","alert");
  text.textContent=message||"Unsaved changes are kept in memory. Retry or export a backup before reloading.";
  actions.className="row";
  retryButton.type="button";retryButton.className="pri";retryButton.textContent="Retry save";
  retryButton.onclick=async()=>{
    retryButton.disabled=true;
    try{await retry()}finally{retryButton.disabled=false}
  };
  exportButton.type="button";exportButton.textContent="Export backup";exportButton.onclick=exportUnsaved;
  actions.append(retryButton,exportButton);panel.append(text,actions);document.body.append(panel);
  document.body.dataset.unsaved="1";
  unsavedPanel=panel;
};

export const confirmSave=async(promise,options={})=>{
  const saved=await promise;
  if(saved){
    clearUnsaved();
    if(options.onSaved)await options.onSaved();
    return true;
  }
  offerUnsaved(options.retry||(()=>persist(options)),options.message);
  return false;
};

export const persist=options=>confirmSave(save(),options);

export const persistDelete=async(type,id,options={})=>{
  const before=snapshotDelete(type,id);
  if(!deleteRecord(type,id))return false;
  return persist({ ...options, onSaved:async()=>{
    pushUndo(before);
    if(options.onSaved)await options.onSaved();
  } });
};
