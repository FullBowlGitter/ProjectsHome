import { D, SCHEMA_VERSION, APP_VERSION, fileStamp, toast, deleteEntity as deleteRecord, snapshotDelete, pushUndo } from "./core.js";
import { save } from "./state.js";

let unsavedPanel=null,unsavedFocus=null,unsavedButtons=[],resolutionDepth=0,unsavedResolutionHandler=()=>{};
let deleteQueue=Promise.resolve(),confirmationPending=0;

export const setUnsavedResolutionHandler=handler=>{unsavedResolutionHandler=typeof handler==="function"?handler:()=>{}};

export const clearUnsaved=()=>{
  const previous=unsavedFocus;
  unsavedPanel?.remove();
  unsavedPanel=null;unsavedFocus=null;unsavedButtons=[];
  if(typeof document!=="undefined"&&document.body?.dataset)delete document.body.dataset.unsaved;
  if(previous?.isConnected&&typeof previous.focus==="function")previous.focus({preventScroll:true});
};

export const unsavedResolutionActive=()=>Boolean(unsavedPanel);

function trapUnsavedKey(event){
  if(event.key!=="Tab")return;
  const buttons=unsavedButtons.filter(button=>!button.disabled),first=buttons[0],last=buttons[buttons.length-1];
  if(!first){event.preventDefault();unsavedPanel?.focus();return}
  if(event.shiftKey&&(document.activeElement===first||document.activeElement===unsavedPanel)){event.preventDefault();last.focus()}
  else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===unsavedPanel)){event.preventDefault();first.focus()}
}

const containPendingInteraction=event=>{
  if(!event.isTrusted)return false;
  const type=event.type;
  if(type==="keydown"&&["Tab","Shift","Control","Alt","Meta"].includes(event.key))return false;
  if(["pointerdown","mousedown","touchstart"].includes(type)&&!event.target?.closest?.("button,input,select,textarea,summary,a,[role='button'],[data-a],[data-act]"))return false;
  if(!["pointerdown","mousedown","click","keydown","beforeinput","input","change","submit","touchstart","touchend","drop"].includes(type))return false;
  event.preventDefault?.();event.stopImmediatePropagation?.();
  if(["pointerdown","mousedown","touchstart","keydown"].includes(type))toast("Saving changes…","warn");
  return true;
};

export const containUnsavedInteraction=event=>{
  if(!unsavedPanel)return confirmationPending?containPendingInteraction(event):false;
  if(event.target&&(event.target===unsavedPanel||unsavedPanel.contains?.(event.target))){
    if(event.type==="keydown"){event.stopImmediatePropagation?.();trapUnsavedKey(event)}
    return false;
  }
  event.preventDefault?.();event.stopImmediatePropagation?.();
  if(event.type==="pointerdown"||event.type==="keydown")toast("Resolve the unsaved change before continuing.","warn");
  return true;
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
  const panel=document.createElement("section"),text=document.createElement("p"),actions=document.createElement("div");
  const retryButton=document.createElement("button"),exportButton=document.createElement("button"),reloadButton=document.createElement("button");
  panel.id="unsaved";panel.className="grp unsaved";panel.tabIndex=-1;panel.setAttribute("role","alertdialog");
  panel.setAttribute("aria-modal","true");panel.setAttribute("aria-labelledby","unsaved-message");
  text.id="unsaved-message";
  text.textContent=(message||"Unsaved changes are kept in memory.")+" Retry, export a backup, or reload before continuing.";
  actions.className="row";
  retryButton.type="button";retryButton.className="pri";retryButton.textContent="Retry save";
  retryButton.onclick=async()=>{
    resolutionDepth++;retryButton.disabled=true;exportButton.disabled=true;reloadButton.disabled=true;
    try{await retry()}finally{
      resolutionDepth--;retryButton.disabled=false;exportButton.disabled=false;reloadButton.disabled=false;
    }
  };
  exportButton.type="button";exportButton.textContent="Export backup";exportButton.onclick=exportUnsaved;
  reloadButton.type="button";reloadButton.textContent="Reload app";
  reloadButton.onclick=()=>{
    if(typeof globalThis.confirm!=="function"||globalThis.confirm("Reload and discard the unsaved change? Export a backup first if you need it."))globalThis.location.reload();
  };
  actions.append(retryButton,exportButton,reloadButton);panel.append(text,actions);
  panel.addEventListener("keydown",trapUnsavedKey);
  document.body.append(panel);document.body.dataset.unsaved="1";
  unsavedFocus=document.activeElement;unsavedPanel=panel;unsavedButtons=[retryButton,exportButton,reloadButton];retryButton.focus();
};

export const confirmSave=async(promise,options={})=>{
  confirmationPending++;
  try{
    const saved=await promise;
    if(saved){
      const resolved=unsavedResolutionActive();
      clearUnsaved();
      if(options.onSaved)await options.onSaved();
      if(resolved)await unsavedResolutionHandler();
      return true;
    }
    offerUnsaved(options.retry||(()=>persist(options)),options.message);
    return false;
  }finally{confirmationPending--}
};

export const persist=options=>confirmSave(save(),options);

export const persistWithCleanup=(cleanup,options={})=>{
  let mainSaved=false;
  const {cleanupMessage,onCommitted,onSettled,...confirmOptions}=options;
  confirmOptions.retry=()=>confirmSave(run(),confirmOptions);
  const run=async()=>{
    if(!mainSaved){
      if(!await save())return false;
      mainSaved=true;
      if(cleanupMessage)confirmOptions.message=cleanupMessage;
      if(onCommitted)await onCommitted();
    }
    const cleaned=await cleanup();
    if(onSettled)await onSettled(cleaned);
    return cleaned;
  };
  return confirmSave(run(),confirmOptions);
};

export const persistDelete=(type,id,options={})=>{
  const run=async()=>{
    if(unsavedPanel&&!resolutionDepth){
      toast("Retry, export, or reload before starting another change.","warn");
      return false;
    }
    const before=snapshotDelete(type,id);
    if(!deleteRecord(type,id))return false;
    return persist({ ...options, onSaved:async()=>{
      pushUndo(before);
      if(options.onSaved)await options.onSaved();
    } });
  };
  const result=deleteQueue.then(run);
  deleteQueue=result.catch(()=>{});
  return result;
};
