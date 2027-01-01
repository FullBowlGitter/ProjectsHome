import { $, esc, K, D, toast, p2, pd, today, fileStamp, fmt, add, diffDays, dname, ws, starts, eventsOn, eventsForDates, DT, DS, dayType, PRIO_LIST, PRIO_INFO, normPrio, EK, eventKind, GR, byText, parseTags, recipeChecklist, fitnessCSV, recipesMarkdown, tasksMarkdown, S, SCHEMA_VERSION, cleanAddressForMaps, pn, rname, graph, habStat, habStreak, px7Bar, APP_VERSION, WIP, cnt, nextDue, taskProjectsOn, fresh, mergeData, diffMerge, sortTasks, isDaily, habDue, habitScheduledOn, onHome, PLANS, allSets, invalidateSets, sessionVolume, prsOf, exNames, prLine, invalidateGraph, taskFilt, setD, runUndoableAction, snapshotCollection, buildICSLines, buildSingleEventICS, pushUndo, clearUndo, setUndoRestore } from "./core.js";
import { setBAD, seed, setRel, delRel, saveBeforeImport, getBeforeImport, clearRecoveryData, perkDB } from "./state.js";
import { ask, PX, burstEl, field, markSheetDirty, checkProjectWip, isSheetDirty, confirmSheetDiscard, tryClose, sheet, closeSheet, updateFab, COND, wireFormHelpers, wakeSet, wakeSupported, applyTheme, setOnSheetClose, setBeforeSheetClose } from "./ui.js";
import { readBackupFile, backupLinkStatus, linkBackupFile, saveLinkedBackup, unlinkBackupFile, isValidBackup } from "./backup.js";
import { quickPreview, addCapturedRecord } from "./capture.js";
import { confirmSave, persist, persistDelete, persistWithCleanup, clearUnsaved } from "./persistence.js";
import { reviewTrends, exerciseTrends } from "./trends.js";
import { action, mapHref, contactActions, contactFormValue, quoteFormValue, peopleQuoteItems, detailHeading, safeImageSrc } from "./entity-view.js";
import { recipeCard, scaleRecipe } from "./recipe-view.js";
import { buildWorkoutForm, exerciseHistory } from "./workout.js";
import { createRestTimer, prepareRestCue } from "./rest-timer.js";
import { globalSearchText } from "./search.js";
import { dataView } from "./data-view.js";
import { parseICS, validExportDate } from "./ics.js";
import { openG, openC, taskQ, setTaskQ } from "./view-state.js";
import { filterCards, filterRenderedSearch, captureFocus, restoreFocus } from "./view-utils.js";
import { buildViewIndexes, setRenderIndexes, live, isInbox } from "./view-indexes.js";
import { evIc, sec, editButton, safeColor } from "./card-utils.js";
import { taskCard } from "./task-card.js";
import { groupTasks, taskViewTasks, currentTaskExportList } from "./task-view.js";
import { dayFlow } from "./day-flow.js";
import { MORNING_ENERGY_LEVELS, MORNING_OVERDUE_ACTIONS, morningStepModel } from "./morning-brew.js";
import { syncGroupMembership } from "./relationships.js";

let morningBrewRefresh=null;
const openEditors=new Set(),staleEditorMessage="This record changed or was removed in another tab. Close this sheet and reopen it before saving.";
const editorRevision=record=>JSON.stringify(record);
const trackEditor=(sh,type,id)=>{
  if(!id)return null;
  const record=D[type]?.find(item=>item.id===id);
  if(!record)return null;
  const entry={sheet:sh,type,id,revision:editorRevision(record)};
  openEditors.add(entry);
  sh.editorEntry=entry;
  sh.editorCleanup=()=>{openEditors.delete(entry);if(sh.editorEntry===entry)delete sh.editorEntry};
  return entry;
};
const stampEditor=(entry,record)=>{if(entry)entry.revision=editorRevision(record)};
const markStaleEditor=entry=>{
  if(!entry||entry.sheet.dataset.stale==="1")return;
  const sh=entry.sheet;
  sh.dataset.stale="1";
  sh.querySelectorAll("#sv,#dl,#rd,#wdel,#ap,#wkw").forEach(control=>control.disabled=true);
  const content=sh.firstElementChild;
  if(content&&!content.querySelector?.("#stale-editor")){
    const warning=document.createElement("p");
    warning.id="stale-editor";warning.className="err";warning.setAttribute("role","alert");warning.textContent=staleEditorMessage;
    if(content.prepend)content.prepend(warning);
    else content.insertAdjacentHTML?.("afterbegin",`<p id="stale-editor" class="err" role="alert">${esc(staleEditorMessage)}</p>`);
  }
  toast(staleEditorMessage,"warn");
};
const checkEditor=entry=>{
  if(!entry)return null;
  const record=D[entry.type]?.find(item=>item.id===entry.id);
  if(record&&editorRevision(record)===entry.revision)return record;
  markStaleEditor(entry);
  return null;
};
const refreshEditorSheets=()=>{
  for(const entry of [...openEditors]){
    if(entry.sheet.isConnected===false){openEditors.delete(entry);continue}
    const record=D[entry.type]?.find(item=>item.id===entry.id);
    if(!record||editorRevision(record)!==entry.revision)markStaleEditor(entry);
  }
};
setUndoRestore(()=>persist({onSaved:()=>{
  render();
  const sh=$(".sheet");
  if(sh?.dataset.tag==="hist"&&sh.dataset.histId&&sh.dataset.histYm)habHistSheet(sh.dataset.histId,sh.dataset.histYm,true);
  if(sh?.dataset.tag==="morning-brew")morningBrewRefresh?.();
}}));

const selOf=x=>Array.isArray(x)?x:(x?[x]:[]);
const msel=(f,opts,sel)=>{
  const key="f:"+sub+":"+f.k,labelId="filter_"+f.k+"_lbl";
  return `<div><span class="lbl2" id="${esc(labelId)}">${esc(f.l)}</span><details class="dd multi" data-g="${esc(key)}" ${openG.has(key)?"open":""}><summary aria-labelledby="${esc(labelId)}">${esc(sel.length?sel.map(v=>flab(f,v)).join(", "):"All")}</summary><div class="mchips"><button type="button" class="mchip ${sel.length?"":"on"}" data-lvf="${f.k}" data-tv="">All</button>${opts.map(([v,l])=>`<button type="button" class="mchip ${sel.includes(v)?"on":""}" data-lvf="${f.k}" data-tv="${esc(v)}">${esc(l)}</button>`).join("")}</div></details></div>`;
};
const seenG=new Set();
const DEFG={projects:"status",people:"groups",recipes:"mealType",workouts:"date",notes:"status",places:"category"};
const REFT=["ref","ref+","mref","mref+"];
const gFields=sc=>sc.f.filter(f=>["select",...REFT,"date"].includes(f.t)&&!/^(title|notes)$/.test(f.k));
const fFields=sc=>sc.f.filter(f=>["select",...REFT].includes(f.t)).slice(0,4);
const monthName=v=>new Date(v+"-01T00:00").toLocaleDateString("en-AU",{month:"long",year:"numeric"});
const filterOpts=f=>REFT.includes(f.t)?D[f.o].map(e=>[e.id,S[f.o].ti(e)]):(f.o||[]).map(x=>Array.isArray(x)?x:[x,x]).filter(x=>x[0]!=="");
const fval=(r,f)=>{const v=r[f.k];if(f.t==="mref"||f.t==="mref+")return v||[];if(f.t==="date")return v?[String(v).slice(0,7)]:[];return v?[v]:[]};
const flab=(f,v)=>{if(f.t==="date")return monthName(v);if(REFT.includes(f.t)){const e=D[f.o].find(x=>x.id===v);return e?S[f.o].ti(e):"Unknown"}const o=(f.o||[]).map(x=>Array.isArray(x)?x:[x,x]).find(x=>x[0]===v);return o?o[1]:v};
const lvState=()=>{D.settings.lv=D.settings.lv||{};return D.settings.lv[sub]=D.settings.lv[sub]||{}};
const SW={cur:null,el:null,x:0,y:0,dx:0,on:false,moved:false};

function swReset(){if(SW.el){SW.el.style.transition="transform .15s";SW.el.style.transform=""}SW.el=null}
function swMake(row){
  if(row.parentNode.classList.contains("swrap"))return;
  const w=document.createElement("div"),b=document.createElement("button"),k=row.dataset.a==="tchk";
  w.className="swrap";b.type="button";b.className="swdel";b.textContent="Delete";b.setAttribute("aria-label","Delete");
  const info={k:k?"chk":"ent",type:row.dataset.type,id:row.dataset.id,i:row.dataset.i};if(info.k==="ent"&&info.id==="me"){b.disabled=true;return;}
  b.onclick=async()=>{
    if(info.k==="ent"&&!["tasks","notes","habits"].includes(info.type)&&!(await ask("Delete this "+(S[info.type]?.l||"item").toLowerCase()+"?",{ok:"Delete"})))return false;
    if(info.k==="chk"){
      const task=D.tasks.find(x=>x.id===info.id);if(!task||!Array.isArray(task.checklist))return false;
      const before=snapshotCollection("tasks");task.checklist.splice(+info.i,1);task.updated_at=new Date().toISOString();
      return persist({onSaved:()=>{pushUndo(before);render();toast("Deleted",1)}});
    }
    if(!Array.isArray(D[info.type])||!D[info.type].some(x=>x.id===info.id))return false;
    return persistDelete(info.type,info.id,{onSaved:()=>{render();toast("Deleted",1)}});
  };
  row.before(w);w.append(b,row);
}

const DEST=[["today","Home"],["cal","Calendar"],["tasks","Tasks"],["habits","Habits"],["more","More"],["areas","Areas"],["projects","Projects"],["people","People"],["notes","Notes"],["routines","Fitness routines"],["workouts","Fitness log"],["review","Weekly review"],["recipes","Recipes"],["groups","Groups"],["places","Places"],["settings","Settings"]];
function quickGo(d){
  if(!DEST.some(x=>x[0]===d))d="settings";
  if(["today","cal","tasks","habits","more"].includes(d)){tab=d;sub=null}else{tab="more";sub=d}
  listQ="";render();$("#main").scrollTop=0;
}
const VIEW_ENTITY_MAP={tasks:"tasks",habits:"habits",cal:"events",projects:"projects",people:"people",areas:"areas",groups:"groups",places:"places",recipes:"recipes",notes:"notes",routines:"routines",workouts:"workouts"};
const currentEntityType=()=>{
  const type=tab==="more"&&sub?VIEW_ENTITY_MAP[sub]:VIEW_ENTITY_MAP[tab];
  return type&&S[type]?type:null;
};
const createLabel=type=>{
  const label=S[type].l.toLowerCase();
  return `Create ${/^[aeiou]/.test(label)?"an":"a"} ${label}`;
};
let fabMenuAbort=null;
function fabMenu(){
  const old=$("#fabmenu");
  if(fabMenuAbort)fabMenuAbort.abort();
  if(old){old.remove();fabMenuAbort=null;updateFab();$("#fab")?.focus({preventScroll:true});return}
  const s=D.settings,m=document.createElement("div"),lab=d=>(DEST.find(x=>x[0]===d)||[0,d])[1];
  const close=restoreFocus=>{const open=m.isConnected;m.remove();fabMenuAbort?.abort();fabMenuAbort=null;updateFab();if(restoreFocus&&open)$("#fab")?.focus({preventScroll:true})};
  const type=currentEntityType(),create=type?`<button type="button" role="menuitem" data-new="${type}">${esc(createLabel(type))}</button>`:"";
  m.id="fabmenu";m.setAttribute("role","menu");m.setAttribute("aria-label","Quick actions");
  m.innerHTML=create+`<button type="button" role="menuitem" data-note="1">⚡ Quick note</button>`+[s.qa1,s.qa2,s.qa3].map(d=>`<button type="button" role="menuitem" data-go="${esc(d)}">${esc(lab(d))}</button>`).join("");
  m.onclick=e=>{const b=e.target.closest("button");if(!b)return;e.stopPropagation();close(true);if(b.dataset.new)A.new({type:b.dataset.new});else b.dataset.note?capture():quickGo(b.dataset.go)};
  document.body.append(m);updateFab();
  fabMenuAbort=new AbortController();const signal=fabMenuAbort.signal;
  document.addEventListener("perkylater:modalopen",()=>close(false),{signal});
  document.addEventListener("click",e=>{if(m.isConnected&&!e.target.closest("#fabmenu,#fab"))close()},{signal});
  document.addEventListener("keydown",e=>{
    if(!m.isConnected)return;
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close(true);return}
    if((e.key!=="ArrowDown"&&e.key!=="ArrowUp")||!m.contains(document.activeElement))return;
    const items=[...m.querySelectorAll('[role="menuitem"]:not([disabled])')];if(!items.length)return;
    e.preventDefault();const i=items.indexOf(document.activeElement),delta=e.key==="ArrowDown"?1:-1;
    const next=i===-1?(delta===1?0:items.length-1):(i+delta+items.length)%items.length;
    items[next].focus({preventScroll:true});
  },{signal});
  m.querySelector("button")?.focus({preventScroll:true});
}

const backupNudge=()=>{
  const l=D.settings.lastBackup,n=l?diffDays(l,today()):99;
  return n<14?"":`<div class="grp"><b>Back up your data</b><p class="mute">${l?"Last backup was "+n+" days ago.":"You haven't backed up yet."}</p><div class="row"><button type="button" class="pri" data-a="dljson">Download .json</button><button type="button" data-a="sub" data-k="data">Open Backup</button></div></div>`;
};

const homeAreas=()=>D.areas.filter(a=>(a.checklist||[]).length).map(a=>{
  const c=a.checklist,n=c.filter(x=>x.done).length,key="a:"+a.id;
  return `<details class="grp" data-g="${esc(key)}" ${openG.has(key)?"open":""}><summary><span>${esc(S.areas.ti(a))}</span><span>${n}/${c.length}</span></summary>${c.map((x,i)=>`<button type="button" class="it" data-a="achk" data-id="${esc(a.id)}" data-i="${i}"><span class="tx"><b>${x.done?"☑":"☐"} ${esc(x.t)}</b></span></button>`).join("")}</details>`;
}).join("");
function validationControl(el){
  if(!el)return null;
  if(el.type==="hidden"||el.hidden){
    const dd=el.closest("details.dd");
    if(dd)return dd.querySelector("summary")||dd.querySelector("button")||el;
    if(el.type==="hidden")return document.querySelector(`[data-pgrid="${el.id}"] .pbtn`)||el;
  }
  if(el.matches("input,select,textarea,button,[tabindex='0']"))return el;
  return el.querySelector("input:not([type=hidden]),select,textarea,button,[tabindex='0']")||el;
}
function clearValidationError(sh,key){
  const id="err_"+key;
  sh.querySelectorAll(".err").forEach(e=>{if(e.id===id)e.remove()});
  sh.querySelectorAll("[aria-describedby]").forEach(el=>{
    const current=el.getAttribute("aria-describedby").split(/\s+/).filter(Boolean);
    if(!current.includes(id))return;
    const ids=current.filter(x=>x!==id);
    if(ids.length)el.setAttribute("aria-describedby",ids.join(" "));else el.removeAttribute("aria-describedby");
    el.removeAttribute("aria-invalid");
  });
}
const DETAIL_TYPES=new Set(["people","projects","areas","events","places"]);
const entityLink=(t,x)=>`<button type="button" class="it" data-linked-type="${esc(t)}" data-linked-id="${esc(x.id)}"><span class="tx"><b>${esc(S[t].ti(x))}</b><small>${esc(S[t].su(x))}</small></span></button>`;
function openEntity(type,id,options={}){
  if(id&&(!Array.isArray(D[type])||!D[type].some(x=>x.id===id)))return false;
  const{mode="",pre=null,confirmed=false}=options;let navigation=options.navigation||null;
  const cur=document.querySelector(".sheet");
  if(!navigation&&!confirmed&&isSheetDirty(cur))return confirmSheetDiscard().then(ok=>ok?openEntity(type,id,{...options,confirmed:true}):false);
  const parent=!navigation&&cur?.sheetContext;
  if(parent)navigation={type:"push",entry:{title:parent.title,reopen:nav=>openEntity(parent.type,parent.id,{mode:parent.mode,pre:parent.pre,navigation:nav,confirmed:true})}};
  if(mode==="edit"){edit(type,id,pre,navigation);return true}
  if(id&&DETAIL_TYPES.has(type)){detailSheet(type,id,navigation);return true}
  edit(type,id,pre,navigation);return true;
}
function edit(type,id,pre,navigation=null){
  if(type==="workouts"&&id){
    const w=D.workouts.find(x=>x.id===id);
    if(w&&w.session){workoutSheet(w.routine||null,id);return}
  }
  const sc=S[type];
  let r=id?D[type].find(x=>x.id===id):{...(pre||{})},saveId=id||"",promotionId="";
  let extra="";
  if(type==="tasks"&&id){
    const linked=D.people.filter(p=>Array.isArray(r.people)&&r.people.includes(p.id));
    if(linked.length)extra+=`<h3>Linked people</h3>`+linked.map(p=>entityLink("people",p)).join("");
  }
  if(type==="people"){
    extra+=relFields(id);
    const links=id?contactActions(r,"",["phone","email"]):[];
    if(links.length)extra+=`<div class="row">${links.join("")}</div>`;
    if(id){
      const linked=D.tasks.filter(k=>!k.done&&(k.people||[]).includes(id));
      if(linked.length)extra+=`<h3>Linked open tasks (${linked.length})</h3>`+linked.map(k=>`<button type="button" class="it" data-jt="${esc(k.id)}"><span class="tx"><b>${esc(k.title)}</b><small>${esc(S.tasks.su(k))}</small></span></button>`).join("");
    }
  }
  if(type==="habits"&&id){
    const st=habStreak(r);
    extra+=`<div class="row"><button type="button" id="hh">📅 Edit history (${st.total} logged · ${st.cur}${st.unit} streak)</button></div>`;
  }
  if(type==="notes"&&id){
    extra+=`<div class="row"><button type="button" class="sm" id="n2t">→ Convert to task</button><button type="button" class="sm" id="n2e">→ Convert to event</button></div>`;
  }
  if(type==="places"&&id){
    const links=contactActions(r,r.suburb||"");
    if(links.length)extra+=`<div class="row">${links.join("")}</div>`;
    const l=D.tasks.filter(k=>live(k)&&(k.places||[]).includes(id));
    extra+=`<h3>Open tasks here</h3>`+(l.map(k=>`<button type="button" class="it" data-jt="${esc(k.id)}"><span class="tx"><b>${esc(k.title)}</b></span></button>`).join("")||`<p class="mute">None yet.</p>`)+`<div class="row"><button type="button" class="sm" id="plt">Add task here</button></div>`;
  }
  if(type==="projects"&&id){
    const l=sortTasks(D.tasks.filter(k=>!k.done&&k.project===id),"Priority");
    extra+=`<h3>Open tasks, next action first</h3>`+l.map(k=>`<button type="button" class="it" data-jt="${esc(k.id)}"><span class="tx"><b>${esc(k.title)}</b></span></button>`).join("")+`<div class="row"><button type="button" class="sm" id="pt">Add task</button></div>`;
  }
  if(type==="areas"&&id){
    const ts=D.tasks.filter(k=>live(k)&&k.area===id),ps=D.projects.filter(x=>x.area===id&&x.status==="Active").length,hs=D.habits.filter(h=>h.area===id).length;
    extra+=`<h3>Linked</h3><p class="mute">${ps} active project${ps==1?"":"s"}, ${hs} habit${hs==1?"":"s"}, ${ts.length} open task${ts.length==1?"":"s"}</p>`+ts.map(k=>`<button type="button" class="it" data-jt="${esc(k.id)}"><span class="tx"><b>${esc(k.title)}</b></span></button>`).join("")+`<div class="row"><button type="button" class="sm" id="ap">Promote to project</button></div>`;
  }
  if(type==="events"&&id){
    extra+=`<div class="row"><button type="button" class="sm" id="icsone">Export .ics</button></div>`;
    const linked=D.tasks.filter(k=>!k.done&&k.event===id);
    if(linked.length)extra+=`<h3>Linked open tasks (${linked.length})</h3>`+linked.map(k=>`<button type="button" class="it" data-jt="${esc(k.id)}"><span class="tx"><b>${esc(k.title)}</b><small>${esc(S.tasks.su(k))}</small></span></button>`).join("");
  }
  if(type==="groups"){
    const mem=id?D.people.filter(p=>(p.groups||[]).includes(id)):[];
    extra+=`<label>Members in this group<div class="mchips" id="grp_mem">${D.people.map(p=>`<button type="button" class="mchip ${mem.some(m=>m.id===p.id)?"on":""}" data-mid="${esc(p.id)}">${esc(p.me?"You":p.nickname||p.name)}</button>`).join("")}</div></label>`;
  }

  sheet(`<h2>${id?"Edit":"New"} ${sc.l.toLowerCase()}</h2>${sc.f.map(f=>{const h=field(f,r[f.k],sc.req.includes(f.k)),c=COND[type+"."+f.k];return c?`<div data-cond="${c[0]}" data-in="${c[1]}">${h}</div>`:h}).join("")}${extra}<div class="row"><button type="button" class="pri" id="sv">Save</button><button type="button" id="cn">Cancel</button>${id&&id!=="me"?'<button type="button" class="dng" id="dl">Delete</button>':""}</div>`,"edit",false,navigation);
  const sh=$(".sheet");
  sh.sheetContext={type,id:id||null,mode:"edit",pre:pre||null,title:id?sc.ti(r):"New "+sc.l.toLowerCase()};
  const editorEntry=trackEditor(sh,type,id);
  wireFormHelpers(sh);
  const clearOnEdit=e=>{
    const target=e.target,tag=target.closest("[data-tagpick]"),dd=target.closest("[data-dd-for],[data-dd-multi]");
    const fieldEl=target.id?.startsWith("f_")?target:target.closest("[id^='f_']")||target.closest("[data-pgrid]")||dd||tag;
    const fieldId=fieldEl?.id||fieldEl?.dataset.pgrid||fieldEl?.dataset.ddFor||fieldEl?.dataset.ddMulti||fieldEl?.dataset.tagpick;
    if(!fieldId?.startsWith("f_"))return;
    const key=fieldId.slice(2);if(!sc.req.includes(key))return;
    let valid=true;
    if(fieldEl.matches("input,select,textarea"))valid=fieldEl.type==="checkbox"?fieldEl.checked:!!fieldEl.value.trim();
    else if(fieldEl.matches("[data-dd-for]"))valid=!!fieldEl.querySelector("select")?.value;
    else if(fieldEl.matches("[data-dd-multi]"))valid=!!fieldEl.querySelector(".mchip.on[data-mid]");
    else if(fieldEl.matches("[data-mref]"))valid=!!fieldEl.querySelector(".mchip.on[data-mid]");
    else if(fieldEl.matches("[data-pgrid]"))valid=!!sh.querySelector("#"+fieldId)?.value;
    else if(fieldEl.getAttribute("role")==="switch")valid=fieldEl.getAttribute("aria-checked")==="true";
    if(valid)clearValidationError(sh,key);
  };
  sh.addEventListener("input",clearOnEdit);sh.addEventListener("change",clearOnEdit);
  sh.querySelectorAll("[data-linked-type]").forEach(b=>b.onclick=()=>openEntity(b.dataset.linkedType,b.dataset.linkedId));
  sh.querySelectorAll("[data-jt]").forEach(x=>x.onclick=()=>openEntity("tasks",x.dataset.jt));
  if($("#grp_mem"))$("#grp_mem").addEventListener("click",e=>{const b=e.target.closest(".mchip[data-mid]");if(b){b.classList.toggle("on");markSheetDirty()}});
  $("#cn").onclick=tryClose;
  const saveEntity=async()=>{
    if(sh.dataset.saving==="1")return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    const o={};
    if(type==="projects"){
      const status=await checkProjectWip($("#f_status").value,id||saveId);
      if(status===null)return;
      $("#f_status").value=status;
    }
    sc.f.forEach(f=>{
      const el=$("#f_"+f.k);
      if(f.t==="ingr")o[f.k]=[...el.querySelectorAll(".ing")].map(x=>({t:x.querySelector("[data-i=t]").value.trim(),q:x.querySelector("[data-i=q]").value,u:x.querySelector("[data-i=u]").value})).filter(x=>x.t);
      else if(f.t==="contacts")o[f.k]=contactFormValue(el);
      else if(f.t==="quotes")o[f.k]=quoteFormValue(el);
      else if(f.t==="checks")o[f.k]=[...el.children].map(x=>({done:x.children[1].checked,t:x.children[2].value.trim()})).filter(x=>x.t);
      else if(f.t==="days")o[f.k]=[...el.querySelectorAll(":checked")].map(c=>+c.value);
      else if(f.t==="toggle")o[f.k]=el.classList.contains("on");
      else if(f.t==="tags")o[f.k]=parseTags(el.value);
      else if(f.t==="mref"||f.t==="mref+")o[f.k]=[...el.querySelectorAll(".mchip.on[data-mid]")].map(b=>b.dataset.mid);
      else o[f.k]=el.value.trim();
    });
    const mf=sc.f.filter(f=>sc.req.includes(f.k)&&(!o[f.k]||(Array.isArray(o[f.k])&&!o[f.k].length)));
    if(mf.length){
      const sh=document.querySelector(".sheet");
      sc.f.forEach(f=>clearValidationError(sh,f.k));
      mf.forEach(f=>{
        const el=$("#f_"+f.k),box=el.closest(".lab,label,.inl-row,.togrow")||el.parentNode,m=document.createElement("small"),control=validationControl(el),errorId="err_"+f.k;
        m.id=errorId;m.className="err";m.setAttribute("role","alert");m.textContent="Add "+f.l.toLowerCase();
        if(control){const described=control.getAttribute("aria-describedby");control.setAttribute("aria-describedby",described?described+" "+errorId:errorId);control.setAttribute("aria-invalid","true")}
        box.append(m);
      });
      sh.querySelector(".err")?.scrollIntoView({block:"center",behavior:"smooth"});
      const fc=validationControl($("#f_"+mf[0].k));if(fc?.focus)fc.focus({preventScroll:true});
      return;
    }
    const er=sc.chk&&sc.chk(o,id||saveId);if(er)return toast(er);
    const now=new Date().toISOString(),nid=saveId||id||crypto.randomUUID(),fromNote=r?._fromNote;
    if(id){
      r=editorEntry?checkEditor(editorEntry):D[type].find(x=>x.id===id);
      if(!r){if(!editorEntry)toast("This record no longer exists. Close this sheet before retrying.");return false}
      Object.assign(r,o,{updated_at:now});
    }else{
      r=D[type].find(x=>x.id===nid);
      if(r)Object.assign(r,o,{updated_at:now});
      else{r={id:nid,...sc.init(),...o,created_at:now,updated_at:now};D[type].push(r)}
    }
    stampEditor(editorEntry,r);
    saveId=nid;
    if(type==="people"&&$("#f__rel")){const q=$("#f__rel"),v=q.value;if(v!==q.dataset.was){if(v)setRel(nid,"me",v,false);else delRel(nid,"me",false)}}
    if(type==="groups"&&$("#grp_mem")){
      const chosen=new Set([...$("#grp_mem").querySelectorAll(".mchip.on[data-mid]")].map(b=>b.dataset.mid));
      syncGroupMembership(nid,chosen,now);
    }
    if(fromNote){const n=D.notes.find(x=>x.id===fromNote);if(n){n.status="Processed";n.updated_at=now}}
    if(["people","events","rels","relTypes","relRules"].includes(type))invalidateGraph();
    if(["workouts","routines"].includes(type))invalidateSets();
    const button=$("#sv"),cancel=$("#cn"),remove=$("#dl");
    sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;if(remove)remove.disabled=true;
    const options={onSaved:()=>{
      delete sh.dataset.saving;
      if(document.querySelector(".sheet")===sh)closeSheet();
      render();
    }};
    options.retry=()=>document.querySelector(".sheet")===sh?saveEntity():persist(options);
    const saved=await persist(options);
    if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false;if(remove)remove.disabled=false}
    return saved;
  };
  $("#sv").onclick=saveEntity;
  if($("#dl"))$("#dl").onclick=async()=>{
    if(sh.dataset.saving==="1")return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    if(!await ask("Delete this "+sc.l.toLowerCase()+"?"))return false;
    if(!checkEditor(editorEntry))return false;
    const button=$("#sv"),cancel=$("#cn"),remove=$("#dl");
    sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;remove.disabled=true;
    const options={onSaved:()=>{
      delete sh.dataset.saving;
      if(document.querySelector(".sheet")===sh)closeSheet();
      render();toast(sc.l+" deleted",1);
    }};
    const saved=await persistDelete(type,id,options);
    if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false;remove.disabled=false}
    return saved;
  };
  if($("#rl"))$("#rl").onclick=()=>relSheet(id);
  if($("#ap")){
    const promote=async()=>{
      if(sh.dataset.saving==="1")return false;
      if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
      const a=checkEditor(editorEntry);if(!a)return false;
      const full=D.projects.filter(x=>x.status==="Active"&&x.id!==promotionId).length>=WIP,n=new Date().toISOString(),nid=promotionId||crypto.randomUUID(),button=$("#ap"),cancel=$("#cn"),saveButton=$("#sv"),remove=$("#dl");
      const project={id:nid,...S.projects.init(),title:a.title,logo:a.logo||"",area:id,status:full?"Parking lot":"Active",created_at:n,updated_at:n},existing=D.projects.find(x=>x.id===nid);
      if(existing)Object.assign(existing,project,{created_at:existing.created_at});else D.projects.push(project);
      promotionId=nid;sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;saveButton.disabled=true;if(remove)remove.disabled=true;
      const options={onSaved:()=>{
        delete sh.dataset.saving;
        if(document.querySelector(".sheet")===sh)closeSheet();
        render();toast(full?"Created in the parking lot: "+WIP+" projects are already active":"Project created");
      }};
      options.retry=()=>persist(options);
      const saved=await persist(options);
      if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false;saveButton.disabled=false;if(remove)remove.disabled=false}
      return saved;
    };
    $("#ap").onclick=promote;
  }
  if($("#plt"))$("#plt").onclick=()=>openEntity("tasks",null,{pre:{places:[id]}});
  if($("#pt"))$("#pt").onclick=()=>openEntity("tasks",null,{pre:{project:id}});
  if($("#hh"))$("#hh").onclick=()=>habHistSheet(id,today().slice(0,7));
  if($("#icsone"))$("#icsone").onclick=()=>exportSingleEventICS(id);
  const conversionSource=()=>{
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return null}
    return editorEntry?checkEditor(editorEntry):r;
  };
  if($("#n2t"))$("#n2t").onclick=()=>{const n=conversionSource();if(n)openEntity("tasks",null,{pre:{title:n.title||n.body.split("\n")[0].slice(0,80),notes:n.body,tags:parseTags(n.tags),_fromNote:n.id}})};
  if($("#n2e"))$("#n2e").onclick=()=>{const n=conversionSource();if(n)openEntity("events",null,{pre:{title:n.title||n.body.split("\n")[0].slice(0,80),notes:n.body,date:today(),_fromNote:n.id}})};
}


function detailSheet(type,id,navigation=null){
  const r=D[type]?.find(x=>x.id===id);if(!r)return false;
  const sc=S[type],title=sc.ti(r),actions=[],pre=type==="people"?{people:[id]}:type==="projects"?{project:id}:type==="areas"?{area:id}:type==="places"?{places:[id]}:type==="events"?{event:id}:{};
  const link=entityLink;
  const section=(title,items)=>items.length?`<h3>${title}</h3>${items.join("")}`:"";
  if(type==="people"){
    actions.push(...contactActions(r));
    actions.push(`<button type="button" class="sm" id="drel">Relationships</button>`);
  }
  if(type==="places"){
    const url=cleanAddressForMaps(r.url),suburb=cleanAddressForMaps(r.suburb);
    if(url)actions.push(action(/^https?:\/\//i.test(url)?url:mapHref(url),"Website / Maps"));
    actions.push(...contactActions(r,suburb));
    const hasAddress=(Array.isArray(r.contacts)?r.contacts:[]).some(c=>c&&c.kind==="address"&&cleanAddressForMaps(c.value));
    if(!url&&!hasAddress&&suburb)actions.push(action(mapHref(suburb),"📍 Maps"));
  }
  if(type==="events"&&r.url&&/^https?:\/\//i.test(r.url))actions.push(action(r.url,"Open link"));
  if(type==="events")actions.push(`<button type="button" class="sm" id="icsone">Export .ics</button>`);
  actions.push(`<button type="button" class="sm pri" id="dadd">+ Add task</button>`);
  const linkedTasks=D.tasks.filter(k=>!k.done&&(type==="people"?(k.people||[]).includes(id):type==="projects"?k.project===id:type==="areas"?k.area===id:type==="events"?k.event===id:type==="places"?(k.places||[]).includes(id):false));
  const linkedEvents=type==="people"?D.events.filter(e=>(e.people||[]).includes(id)):type==="places"?D.events.filter(e=>e.place===id):[];
  const relationships=type==="people"?Object.values(graph()).filter(e=>e.a===id):[];
  const relatedProjects=type==="areas"?D.projects.filter(p=>p.area===id):[];
  const relatedHabits=type==="areas"?D.habits.filter(h=>h.area===id):[];
  const parent=type==="projects"&&r.area?D.areas.find(a=>a.id===r.area):type==="events"&&r.place?D.places.find(p=>p.id===r.place):null;
  const parentType=type==="projects"?"areas":"places",note=r.notes||r.goals||r.body;
  const relationshipLinks=relationships.map(e=>{
    const other=D.people.find(p=>p.id===e.b);if(!other)return"";
    return `<button type="button" class="it" data-linked-type="people" data-linked-id="${esc(other.id)}"><span class="tx"><b>${esc(rname(e.t,r))} · ${esc(pn(other.id))}</b><small>${e.s==="you"?"Set by you":"Inherited"}</small></span></button>`;
  }).filter(Boolean);
  sheet(`<div class="hd"><h2>${detailHeading(type,r,title)}</h2><button type="button" class="sm pri" id="de">Edit</button></div><p class="mute">${esc(sc.su(r))}</p><div class="row">${actions.join("")}</div>${note?`<h3>Notes</h3><p class="pre-wrap">${esc(note)}</p>`:""}${type==="people"?section("Memorable quotes",peopleQuoteItems(r)):""}${section("Open tasks",linkedTasks.map(k=>link("tasks",k)))}${section("Linked events",linkedEvents.map(e=>link("events",e)))}${section("Relationships",relationshipLinks)}${section("Projects",relatedProjects.map(p=>link("projects",p)))}${section("Habits",relatedHabits.map(h=>link("habits",h)))}${parent?section(parentType==="areas"?"Area":"Location",[link(parentType,parent)]):""}<div class="row"><button type="button" id="dc">Close</button></div>`,"detail",false,navigation);
  const sh=$(".sheet");
  sh.sheetContext={type,id,mode:"detail",pre:null,title};
  $("#de").onclick=()=>openEntity(type,id,{mode:"edit"});
  $("#dc").onclick=closeSheet;
  if($("#drel"))$("#drel").onclick=()=>relSheet(id);
  $("#dadd").onclick=()=>openEntity("tasks",null,{pre});
  if($("#icsone"))$("#icsone").onclick=()=>exportSingleEventICS(id);
  sh.querySelectorAll("[data-linked-type]").forEach(b=>b.onclick=()=>openEntity(b.dataset.linkedType,b.dataset.linkedId));
  return true;
}

/* ---------------- HABIT HISTORY CALENDAR SHEET ---------------- */
function monthGrid(y,m,cell){
  const first=new Date(y,m-1,1),off=(first.getDay()-ws()+7)%7,days=new Date(y,m,0).getDate();
  let g=(ws()?"MTWTFSS":"SMTWTFS").split("").map(d=>`<i>${d}</i>`).join("");
  for(let i=0;i<off;i++)g+="<u></u>";
  for(let d=1;d<=days;d++)g+=cell(y,m,d);
  return g;
}
function habHistSheet(id,ym,inPlace=false){
  const h=D.habits.find(x=>x.id===id);if(!h)return;
  const t=today(),set=new Set(h.log||[]),st=habStreak(h);
  const[y,m]=ym.split("-").map(Number),first=new Date(y,m-1,1);
  const g=monthGrid(y,m,(y,m,d)=>{
    const s=y+"-"+p2(m)+"-"+p2(d),fut=s>t,on=set.has(s);
    return `<button type="button" class="d ${on?"hdone":""} ${s===t?"now":""} ${fut?"fut":""}" ${fut?"disabled":""} data-hd="${s}">${d}</button>`;
  });
  sheet(`
    <h2>${esc(h.title)}</h2>
    <p class="mute margin-0">Tap any past or present day to toggle completion.</p>
    <div class="stat3">
      <div class="stat"><b>${st.cur}${st.unit}</b><small>Streak</small></div>
      <div class="stat"><b>${st.best}${st.unit}</b><small>Best</small></div>
      <div class="stat"><b>${st.total}</b><small>Total</small></div>
    </div>
    <div class="hd mb-8">
      <button type="button" class="sm" id="hprev">‹</button>
      <b>${first.toLocaleDateString("en-AU",{month:"long",year:"numeric"})}</b>
      <button type="button" class="sm" id="hnext">›</button>
    </div>
    <div class="grid">${g}</div>
    <div class="row">
      <button type="button" class="pri" id="hdn">Done</button>
      <button type="button" id="hed">Edit habit</button>
    </div>
  `,"hist",inPlace);
  const sh=$(".sheet");
  sh.dataset.histId=id;sh.dataset.histYm=ym;
  sh.querySelectorAll("[data-hd]").forEach(b=>b.onclick=()=>runUndoableAction(async(snapshot,complete)=>{
    const habit=D.habits.find(x=>x.id===id);if(!habit)return false;
    const d=b.dataset.hd;
    if(!Array.isArray(habit.log))habit.log=[];
    const i=habit.log.indexOf(d),added=i<0;
    if(added)habit.log.push(d);else habit.log.splice(i,1);
    habit.updated_at=new Date().toISOString();
    const result=added?"Habit day completed":"Habit day reopened";
    const saved=await persist({onSaved:()=>{
      if(added&&b.isConnected)burstEl(b,["#1fa463","#5ef2a4","#ffe57f"],12);
      render();if(document.querySelector(".sheet")===sh)habHistSheet(id,ym,true);complete(result);
    }});
    return saved?result:false;
  },"habits","Habit history updated"));
  $("#hprev").onclick=()=>{const n=new Date(y,m-2,1);habHistSheet(id,n.getFullYear()+"-"+p2(n.getMonth()+1),true)};
  $("#hnext").onclick=()=>{const n=new Date(y,m,1);habHistSheet(id,n.getFullYear()+"-"+p2(n.getMonth()+1),true)};
  $("#hdn").onclick=closeSheet;
  $("#hed").onclick=()=>edit("habits",id);
}

/* ---------------- RELATIONSHIPS SHEETS ---------------- */
function relFields(id){
  if(id==="me")return "";
  const c=id?graph()[id+"|me"]:null;
  return `<label>Relation to you${c&&c.s!=="you"?" (currently inherited)":""}<select id="f__rel" data-was="${esc(c?c.t:"")}"><option value="">Not set</option>${D.relTypes.filter(t=>t.mode!=="Group").map(t=>`<option value="${esc(t.id)}" ${c&&c.t===t.id?"selected":""}>${esc(t.name)}</option>`).join("")}</select></label>${id?`<div class="row"><button type="button" id="rl">Relationships with others</button></div>`:`<p class="mute">Save first, then add 1-to-1 relationships with other people.</p>`}`;
}
function relSheet(pid){
  const q=D.people.find(x=>x.id===pid),E=graph();
  const rows=Object.values(E).filter(e=>e.a===pid).map(e=>`<button type="button" class="it" data-o="${esc(e.b)}"><span class="tx"><b>${esc(rname(e.t,q))} ${e.b==="me"?"to":"of"} ${esc(pn(e.b))}</b><small>${e.s==="you"?"Set by you":"Inherited"}</small></span></button>`).join("");
  const gr=(q.groups||[]).map(gid=>D.groups.find(g=>g.id===gid)).filter(Boolean).map(g=>{
    const m=D.people.filter(p=>p.id!==pid&&(p.groups||[]).includes(g.id)).map(p=>p.me?"you":p.nickname||p.name);
    return `<button type="button" class="it" data-jg="${esc(g.id)}"><span class="tx"><b>${esc(g.kind)}: ${esc(g.name)}</b><small>${m.length?"With "+esc(m.join(", ")):"No one else yet"}</small></span></button>`;
  }).join("");
  sheet(`<h2>${q.me?"Your":esc(q.nickname||q.name)+"’s"} relationships</h2>${rows+gr||`<p class="mute">Nothing yet. Add a relationship below.</p>`}<p class="mute">Tap a relationship to change it. Manage groups on the person’s profile or tap a group above.</p><div class="row"><button type="button" class="pri" id="ra">Add relationship</button><button type="button" id="rb">Back</button></div>`,"rel",true);
  document.querySelectorAll("[data-o]").forEach(x=>x.onclick=()=>relEdit(pid,x.dataset.o));
  document.querySelectorAll("[data-jg]").forEach(x=>x.onclick=()=>edit("groups",x.dataset.jg));
  $("#ra").onclick=()=>relEdit(pid,"");
  $("#rb").onclick=()=>openEntity("people",pid);
}
function relEdit(pid,oid){
  const q=D.people.find(x=>x.id===pid),cur=oid?graph()[pid+"|"+oid]:null;
  const opts=D.relTypes.filter(t=>t.mode!=="Group").map(t=>`<option value="${esc(t.id)}" ${cur&&cur.t===t.id?"selected":""}>${esc(rname(t.id,q))}</option>`).join("");
  sheet(`<h2>${oid?"Change":"Add"} relationship</h2>${oid?`<p class="mute">${esc(q.me?"You":q.name)} and ${esc(pn(oid))}</p>`:`<label>Other person<select id="ro"><option value="">Choose person</option>${D.people.filter(x=>x.id!==pid).map(x=>`<option value="${esc(x.id)}">${esc(x.me?"You":S.people.ti(x))}</option>`).join("")}</select></label>`}<label>${q.me?"You are":esc(q.name)+" is"} the…<select id="rt"><option value="">Choose a type</option>${opts}<option value="-">Not related (hide inherited link)</option></select></label><div class="row"><button type="button" class="pri" id="rs">Save</button><button type="button" id="rc">Cancel</button>${cur&&cur.s==="you"?`<button type="button" class="dng" id="rd">Remove my setting</button>`:""}</div>${cur&&cur.s!=="you"?`<p class="mute">This link is inherited. Saving a choice replaces it for this pair only.</p>`:""}`,"rel",true);
  $("#rc").onclick=()=>relSheet(pid);
  $("#rs").onclick=async()=>{
    const sh=$(".sheet");if(sh.dataset.saving==="1")return false;
    const o=oid||$("#ro").value,t=$("#rt").value;
    if(!t)return toast("Choose a type");
    if(!o)return toast("Choose the other person");
    const saveButton=$("#rs"),cancel=$("#rc"),remove=$("#rd");
    sh.dataset.saving="1";saveButton.disabled=true;cancel.disabled=true;if(remove)remove.disabled=true;
    const options={onSaved:()=>{delete sh.dataset.saving;if(document.querySelector(".sheet")===sh)relSheet(pid);else render()}};
    const saved=await confirmSave(setRel(pid,o,t),options);
    if(!saved){delete sh.dataset.saving;saveButton.disabled=false;cancel.disabled=false;if(remove)remove.disabled=false}
    return saved;
  };
  if($("#rd"))$("#rd").onclick=async()=>{
    const sh=$(".sheet");if(sh.dataset.saving==="1")return false;
    const saveButton=$("#rs"),cancel=$("#rc"),remove=$("#rd");
    sh.dataset.saving="1";saveButton.disabled=true;cancel.disabled=true;remove.disabled=true;
    const options={onSaved:()=>{delete sh.dataset.saving;if(document.querySelector(".sheet")===sh)relSheet(pid);else render()}};
    const saved=await confirmSave(delRel(pid,oid),options);
    if(!saved){delete sh.dataset.saving;saveButton.disabled=false;cancel.disabled=false;remove.disabled=false}
    return saved;
  };
}


/* ---------------- VIEWS & RENDERING ---------------- */
let tab="today",sub=null,sel=today(),cm=today().slice(0,7);
const currentSub=()=>sub;
let calOverlay=false;
let listQ="";
const empty=(t)=>`<div class="empty-box">${PX.empty(46)}<p>No ${t.toLowerCase()} yet. Tap Add to create one.</p></div>`;
const hd=(t,type,extra="")=>`<div class="hd"><h1>${t}</h1><div class="hd-r">${extra}<button type="button" class="pri sm" data-a="new" data-type="${type}">+ Add</button></div></div>`;
const greet=()=>{const h=new Date().getHours();return h<12?"Good morning":h<18?"Good afternoon":"Good evening"};

function upcoming(){
  const t=today(),out=[],look=[7,14,30,60].includes(+D.settings.look)?+D.settings.look:30,dates=Array.from({length:look},(_,i)=>add(t,i+1)),indexed=eventsForDates(dates);
  dates.forEach((s,idx)=>{
    const i=idx+1;
    indexed[s].forEach(e=>{
      const k=eventKind(e.kind);
      const lead=(e.lead!==undefined&&e.lead!=="")?Number(e.lead):k[2];
      if(lead<=0)return;
      if((e._t||starts(e,s))&&lead>=i)out.push({e,s,i});
    });
  });
  return out;
}
const upRow=({e,s,i})=>`<div class="it" data-card="edit" data-type="${esc(e._t||"events")}" data-id="${esc(e.id)}">${editButton(e._t||"events",e.id,`${evIc(e)}<span class="tx"><b>${esc(e.title)}</b><small>${i===1?"Tomorrow":pd(s).toLocaleDateString("en-AU",{weekday:"short",day:"numeric",month:"short"})+", in "+i+" days"}${e.time?", "+esc(e.time):""}${e.sub?", "+esc(e.sub):""}</small></span>`)}</div>`;
const dots=(s,list=eventsOn(s))=>{const k=[...new Set(list.map(e=>e.kind||"Event"))].slice(0,3);return k.length?`<em>${k.map(x=>`<s style="--c:${eventKind(x)[1]}"></s>`).join("")}</em>`:""};
const item=(type,r,pre="",cls="")=>{
  const search=[S[type].ti(r),S[type].su(r),r.notes||"",r.body||"",(r.ingr||[]).map(x=>x.t).join(" ")].filter(Boolean).join(" ").toLowerCase();
  const image=safeImageSrc(r.img),icon=pre||(type==="events"?evIc(r):image?`<img alt="" width="36" height="36" src="${esc(image)}">`:"");
  return `<div class="it ${esc(cls)}" data-search="${esc(search)}" data-card="edit" ${r._t?"data-derived=\"1\" ":""}data-type="${esc(r._t||type)}" data-id="${esc(r.id)}">${editButton(r._t||type,r.id,`${icon}<span class="tx"><b>${esc(S[type].ti(r))}</b><small>${esc(S[type].su(r))}</small></span>`,!!r._t)}</div>`;
}

function habitCard(h){
  const on=(h.log||[]).includes(today()),s=habStat(h),st=habStreak(h),hot=st.cur>=7;
  return `<div class="it" data-card="edit" data-type="habits" data-id="${esc(h.id)}">
    <button type="button" class="ck ${on?"on":""}" data-a="hab" data-id="${esc(h.id)}" aria-label="${on?"Unlog":"Log"} ${esc(h.title)} today"></button>
    <div class="card-body">
      ${editButton("habits",h.id,`<span class="tx"><b>${esc(h.title)}</b>${!on&&habDue(h).late?`<small class="ess">⚑ Missed, still to do</small>`:""}<small>${s.txt}, ${s.n}${h.cue?" · "+esc(h.cue):""}</small></span>`)}
      ${isDaily(h)?px7Bar(h):""}
    </div>
    <div class="h-end">
      ${st.cur>0?`<span class="pill streak ${hot?"hot":""}" title="Current streak: ${st.cur}${st.unit}">${PX.flame(12,hot)} ${st.cur}${st.unit}</span>`:""}
      <button type="button" class="h-btn" data-a="hhist" data-id="${esc(h.id)}" aria-label="Edit history">${PX.hist(15)}</button>
      <button type="button" class="h-btn" data-a="hrest" data-id="${esc(h.id)}" aria-label="Rest day" title="Rest day: keeps the streak">${(h.rest||[]).includes(today())?"😴✓":"😴"}</button>
      <span class="dot ${s.n==="on track"?"on-track":s.n==="behind"?"behind":"not-started"}" title="${s.n}"></span>
    </div>
  </div>`;
}

const homeHabits=()=>GR.map(g=>{
  const l=D.habits.filter(h=>(h.group||"Anytime")===g&&onHome(h));
  if(!l.length)return"";
  const n=l.filter(h=>(h.log||[]).includes(today())).length,m=l.filter(h=>!(h.log||[]).includes(today())&&habDue(h).late).length;
  return `<details class="grp" data-g="${g}" ${openG.has(g)?"open":""}><summary><span>${g} habits</span><span>${m?`<span class="ess">⚑ ${m} </span>`:""}${n}/${l.length}</span></summary>${l.map(habitCard).join("")}</details>`;
}).join("");
const habGroups=()=>GR.map(g=>sec(g==="Anytime"?"Habits":g+" habits",D.habits.filter(h=>(h.group||"Anytime")===g).map(habitCard).join(""))).join("");

function perkMeter(t){
  const open=D.tasks.filter(k=>live(k)&&((k.due&&k.due<=t)||(k.showFromStart&&k.start&&k.start<=t)));
  const tDone=D.tasks.filter(k=>k.done&&k.doneOn===t).length,tTot=open.length+tDone;
  const hDone=D.habits.filter(h=>(h.log||[]).includes(t)).length,hTot=D.habits.filter(h=>onHome(h,t)).length;
  const done=tDone+hDone,tot=tTot+hTot;
  if(!tot)return "";
  const pct=Math.round(done/tot*100),lit=Math.round(done/tot*12),full=done===tot;
  let segs="";for(let i=0;i<12;i++)segs+=`<i class="${i<lit?(full?"full":"on"):""}"></i>`;
  return `<div class="perk-bar"><div class="perk-hd"><span>⚡ DAILY PERK</span><span>${done}/${tot} (${pct}%)${full?" ★":""}</span></div><div class="perk-seg">${segs}</div></div>`;
}

const settingsView=()=>{
  const s=D.settings,SETS=[
    ["theme","Appearance",["System","Light","Dark"]],
    ["palette","Colour palette",["Indigo Brew","Matcha Cafe","Sunset Arcade","Midnight Mocha","Solarized"]],
    ["fx","Pixel particle effects",["Full","Off"]],
    ["weekStart","Week starts on",["Monday","Sunday"]],["homeFlow","Day Flow on Home",["Off","On"]],["holidayRegion","Public holiday region",["NSW","VIC","QLD","WA","SA","TAS","ACT","NT"]],
    ["defPrio","Default task priority",PRIO_LIST],
    ["defKind","Default event type",Object.keys(EK).filter(k=>k!=="Birthday")],
    ["defGroup","Default habit time of day",GR],
    ["look","Coming up looks ahead",[["7","1 week"],["14","2 weeks"],["30","1 month"],["60","2 months"]]],
    ["qa1","Quick add shortcut 1",DEST],["qa2","Quick add shortcut 2",DEST],["qa3","Quick add shortcut 3",DEST]
  ];
  return `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">‹ More</button></div><h1>Settings</h1>`+SETS.map(([k,l,o])=>`<label>${l}<select data-set="${k}">${o.map(x=>{const[v,t]=Array.isArray(x)?x:[x,x];return `<option value="${esc(v)}" ${String(s[k])===v?"selected":""}>${esc(t)}</option>`}).join("")}</select></label>`).join("")+`<p class="mute mt-14">System follows your phone. Public holidays use the selected Australian state or territory calendar, including common state observances. Regional show days and local holidays can be added as events of type Holiday.</p>`;
};


const exList=()=>`<datalist id="exl">${[...new Set([...Object.values(PLANS).flat(),...exNames()])].map(n=>`<option value="${esc(n)}">`).join("")}</datalist>`;
function routineSheet(id,run){
  if(run)return workoutSheet(id);
  D.routines=D.routines||[];
  let x=D.routines.find(q=>q.id===id)||{title:"",notes:"",ex:[]},saveId=id||"";
  const row=e=>`<div class="rx grp"><label>Exercise<input data-k="n" list="exl" value="${esc(e.n)}"></label><div class="bar-row">${[["s","Sets"],["r","Reps"],["w","kg"]].map(([k,l])=>`<label>${l}<input data-k="${k}" type="number" inputmode="decimal" step="any" value="${esc(e[k]??"")}"></label>`).join("")}</div><label>Note<input data-k="note" placeholder="Seat height, tempo, cues" value="${esc(e.note||"")}"></label><button type="button" class="sm" data-act="remove-row">Remove</button></div>`;
  sheet(`<h2>${id?"Edit fitness routine":"New fitness routine"}</h2>
    <label>Name<input id="rn" value="${esc(x.title)}"></label>
    ${id?"":`<label>Start from<select id="rp">${Object.keys(PLANS).map(k=>`<option>${k}</option>`).join("")}</select></label>`}
    <label>Routine notes<textarea id="rnt">${esc(x.notes||"")}</textarea></label>${exList()}
    <div id="rows">${x.ex.map(row).join("")}</div>
    <div class="row"><button type="button" id="ra">Add exercise</button></div>
    <div class="row"><button type="button" class="pri" id="sv">Save</button><button type="button" id="cx">Cancel</button>${id?`<button type="button" class="dng" id="rd">Delete</button>`:""}</div>`);
  const sh=$(".sheet"),rows=$("#rows"),editorEntry=trackEditor(sh,"routines",id);
  $("#ra").onclick=()=>{rows.insertAdjacentHTML("beforeend",row({n:"",s:3,r:10,w:""}));markSheetDirty()};
  $("#cx").onclick=tryClose;
  if($("#rp"))$("#rp").onchange=e=>{rows.innerHTML=PLANS[e.target.value].map(n=>row({n,s:3,r:10,w:""})).join("");if(!$("#rn").value)$("#rn").value=e.target.value};
  if($("#rd"))$("#rd").onclick=async()=>{
    const button=$("#sv"),cancel=$("#cx"),remove=$("#rd");
    if(sh.dataset.saving==="1"||document.querySelector(".sheet")!==sh)return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    if(!await ask("Delete this fitness routine? Logged workouts stay in your fitness log."))return false;
    if(sh.dataset.saving==="1"||document.querySelector(".sheet")!==sh)return false;
    if(!checkEditor(editorEntry))return false;
    sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;remove.disabled=true;
    const options={onSaved:()=>{
      delete sh.dataset.saving;
      if(document.querySelector(".sheet")===sh)closeSheet();
      render();toast("Routine deleted",1);
    }};
    const saved=await persistDelete("routines",id,options);
    if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false;remove.disabled=false}
    return saved;
  };
  const saveRoutine=async()=>{
    if(sh.dataset.saving==="1")return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    const title=$("#rn").value.trim();if(!title)return toast("Add a name");
    const ex=[...rows.querySelectorAll(".rx")].map(el=>{const o={};el.querySelectorAll("[data-k]").forEach(i=>o[i.dataset.k]=i.value.trim());return o}).filter(o=>o.n);
    const now=new Date().toISOString(),nid=saveId||id||crypto.randomUUID();
    if(id){
      x=editorEntry?checkEditor(editorEntry):D.routines.find(q=>q.id===nid);
      if(!x){if(!editorEntry)toast("This routine no longer exists. Close this sheet before retrying.");return false}
    }else{
      x=D.routines.find(q=>q.id===nid);
      if(saveId&&!x)return toast("This routine no longer exists. Close this sheet before retrying.");
    }
    if(x)Object.assign(x,{title,notes:$("#rnt").value.trim(),ex,updated_at:now});
    else{x={id:nid,title,notes:$("#rnt").value.trim(),ex,created_at:now,updated_at:now};D.routines.push(x)}
    stampEditor(editorEntry,x);
    saveId=nid;invalidateSets();
    const button=$("#sv"),cancel=$("#cx"),remove=$("#rd");
    sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;if(remove)remove.disabled=true;
    const options={onSaved:()=>{
      delete sh.dataset.saving;
      if(document.querySelector(".sheet")===sh)closeSheet();
      render();toast("Fitness routine saved");
    }};
    options.retry=()=>document.querySelector(".sheet")===sh?saveRoutine():persist(options);
    const saved=await persist(options);
    if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false;if(remove)remove.disabled=false}
    return saved;
  };
  $("#sv").onclick=saveRoutine;
}
function workoutSheet(rid,sessionId=null){
  let existing=sessionId?D.workouts.find(q=>q.id===sessionId):null,saveId=sessionId||"";
  const hadExisting=!!existing,routine=D.routines.find(q=>q.id===rid);
  const form=buildWorkoutForm(existing,routine);if(!form)return;
  const{x,model,title}=form;
  const mins=D.settings.wakeMin??3;
  sheet(`<h2>${existing?"Edit":"Log"} ${esc(title)} <span id="wvolume" class="pill mono"></span></h2><p class="mute">Changes here affect this logged workout only, not the routine.</p>
    <label>Date<input type="date" id="wd" value="${esc(existing?.date||today())}"></label>
    ${x.notes?`<p class="mute">${esc(x.notes)}</p>`:""}
    <label>Keep the screen on<select id="wkw">${[[0,"Off"],[3,"3 minutes after my last tap"],[10,"10 minutes after my last tap"],[30,"30 minutes after my last tap"]].map(([v,l])=>`<option value="${v}" ${+mins===v?"selected":""}>${l}</option>`).join("")}</select></label>${exList()}
    <div id="wk"></div>
    <label>Notes for this workout<textarea id="wn">${esc(existing?.notes||"")}</textarea></label><div class="row"><button type="button" class="sm" data-rest="60">Rest 60s</button><button type="button" class="sm" data-rest="90">Rest 90s</button><button type="button" class="sm" data-rest="120">Rest 120s</button><button type="button" class="sm" id="rest-add">+30s</button><button type="button" class="sm" id="rest-stop">Stop</button><span id="rest-clock" class="mute" aria-live="polite"></span></div>
    <div class="row"><button type="button" class="pri" id="sv">${existing?"Save changes":"Finish workout"}</button><button type="button" id="cx">Cancel</button>${existing?'<button type="button" class="dng" id="wdel">Delete</button>':""}</div>`);
  const sh=$(".sheet"),editorEntry=trackEditor(sh,sessionId?"workouts":"routines",sessionId||rid);
  const restTimer=createRestTimer({
    onTick:left=>{const out=$("#rest-clock");if(out)out.textContent="Rest: "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0")},
    onComplete:()=>{const out=$("#rest-clock");if(out)out.textContent="Rest complete"},
    prepareCue:prepareRestCue,
  });
  setOnSheetClose(()=>restTimer.stop());
  const startRest=seconds=>restTimer.start(seconds);
  $("#rest-add").onclick=()=>restTimer.add(30);
  $("#rest-stop").onclick=()=>{restTimer.stop();const out=$("#rest-clock");if(out)out.textContent="Rest stopped"};
  const box=$("#wk");
  const grab=()=>box.querySelectorAll("[data-i]").forEach(c=>{const e=model[+c.dataset.i];c.querySelectorAll("[data-f]").forEach(el=>{const f=el.dataset.f;if(f==="n"||f==="note")e[f]=el.value;else e.sets[+el.dataset.j][f]=el.value})});
  const updateVolume=()=>{const el=$("#wvolume");if(el)el.textContent="Volume: "+sessionVolume(model).toLocaleString("en-AU",{maximumFractionDigits:2})+" kg"};
  const draw=()=>{box.innerHTML=model.map((e,i)=>{
    const bests=prLine(e.n,4);
    return `<div class="grp" data-i="${i}"><label>Exercise<input data-f="n" list="exl" value="${esc(e.n)}"></label>
    ${e.plan?`<p class="mute">Routine note: ${esc(e.plan)}</p>`:""}${bests?`<p class="mute">Bests: ${esc(bests)}</p>`:""}
    ${e.sets.map((s,j)=>`<div class="bar-row"><span class="set-label">Set ${j+1}</span><label class="set-field"><input data-f="r" data-j="${j}" aria-label="Set ${j+1} reps" type="number" inputmode="decimal" placeholder="reps" value="${esc(s.r??"")}"></label><label class="set-field"><input data-f="w" data-j="${j}" aria-label="Set ${j+1} weight in kg" type="number" inputmode="decimal" step="any" placeholder="kg" value="${esc(s.w??"")}"></label><button type="button" class="sm" data-rs="${i}:${j}" aria-label="Remove set ${j+1}">✕</button></div>`).join("")}
    <label>Note for today<input data-f="note" value="${esc(e.note)}"></label>
    <div class="row"><button type="button" class="sm" data-as="${i}">Add set</button><button type="button" class="sm" data-rx="${i}">Remove exercise</button></div></div>`;
  }).join("")+`<div class="row"><button type="button" id="wx">Add exercise</button></div>`;
    updateVolume();
  };
  draw();
  box.addEventListener("input",()=>{grab();updateVolume()});
  document.querySelector(".sheet").addEventListener("click",e=>{const timer=e.target.closest("[data-rest]");if(timer){startRest(+timer.dataset.rest);return}});
  box.onclick=e=>{
    const b=e.target.closest("button");if(!b)return;grab();let changed=false;
    if(b.dataset.as!==undefined){const m=model[+b.dataset.as],l=m.sets[m.sets.length-1]||{};m.sets.push({r:l.r,w:l.w});changed=true}
    else if(b.dataset.rs){const[i,j]=b.dataset.rs.split(":").map(Number);model[i].sets.splice(j,1);changed=true}
    else if(b.dataset.rx!==undefined){model.splice(+b.dataset.rx,1);changed=true}
    else if(b.id==="wx"){model.push({n:"",plan:"",note:"",sets:[{r:"",w:""}]});changed=true}
    draw();if(changed)markSheetDirty();
  };
  const saveWake=async()=>{
    if(sh.dataset.saving==="1")return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    const select=$("#wkw"),controls=[select,$("#sv"),$("#cx"),$("#wdel")].filter(Boolean);
    if(!wakeSupported()&&+select.value){toast("This device can't keep the screen on from the app");return false}
    D.settings.wakeMin=+select.value;sh.dataset.saving="1";controls.forEach(x=>x.disabled=true);
    const options={onSaved:()=>{
      delete sh.dataset.saving;controls.forEach(x=>x.disabled=false);wakeSet(D.settings.wakeMin);
    }};
    options.retry=()=>document.querySelector(".sheet")===sh?saveWake():persist(options);
    const saved=await persist(options);
    if(!saved){delete sh.dataset.saving;controls.forEach(x=>x.disabled=false)}
    return saved;
  };
  $("#wkw").onchange=saveWake;
  wakeSet(mins);
  $("#cx").onclick=tryClose;
  const saveWorkout=async()=>{
    if(sh.dataset.saving==="1")return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    grab();
    const ents=model.filter(e=>e.n.trim()).map(e=>({n:e.n.trim(),note:e.note.trim(),sets:e.sets.filter(s=>+s.r||+s.w).map(s=>({r:s.r,w:s.w}))})).filter(e=>e.sets.length);
    if(!ents.length)return toast("Add reps or weight for at least one set");
    const now=new Date().toISOString(),wdate=$("#wd").value||today(),nid=saveId||sessionId||crypto.randomUUID();
    let source;
    if(sessionId){
      existing=editorEntry?checkEditor(editorEntry):D.workouts.find(q=>q.id===nid);
      if(!existing){if(!editorEntry)toast("This workout changed elsewhere. Close this sheet and reopen it.","warn");return false}
      source=existing;
    }else{
      source=editorEntry?checkEditor(editorEntry):D.routines.find(q=>q.id===rid);
      if(!source){if(!editorEntry)toast("This workout changed elsewhere. Close this sheet and reopen it.","warn");return false}
      existing=D.workouts.find(q=>q.id===nid);
      if(saveId&&!existing){toast("This workout changed elsewhere. Close this sheet and reopen it.","warn");return false}
    }
    const values={exercise:title,date:wdate,notes:$("#wn").value.trim(),session:ents,sets:ents.reduce((a,e)=>a+e.sets.length,0),updated_at:now};
    if(existing)Object.assign(existing,values);
    else{
      existing={id:nid,...S.workouts.init(),...values,routine:source.id,created_at:now};
      D.workouts.push(existing);
    }
    stampEditor(editorEntry,source);
    saveId=nid;invalidateSets();
    const controls=[$("#sv"),$("#cx"),$("#wdel"),$("#wkw")].filter(Boolean);
    sh.dataset.saving="1";controls.forEach(control=>control.disabled=true);
    const options={sheet:sh,message:"Unsaved workout changes are kept in this sheet. Retry or export a backup before closing."};
    options.retry=()=>document.querySelector(".sheet")===sh?saveWorkout():persist(options);
    options.onSaved=()=>{
      delete sh.dataset.saving;
      if(document.querySelector(".sheet")===sh)closeSheet();
      render();toast(hadExisting?"Workout updated":"Workout saved to your fitness log");
    };
    const saved=await persist(options);
    if(!saved){delete sh.dataset.saving;controls.forEach(control=>control.disabled=false)}
    return saved;
  };
  $("#sv").onclick=saveWorkout;
  if(existing)$("#wdel").onclick=async()=>{
    const controls=[$("#sv"),$("#cx"),$("#wdel"),$("#wkw")].filter(Boolean),id=existing.id;
    if(sh.dataset.saving==="1"||document.querySelector(".sheet")!==sh)return false;
    if(sh.dataset.stale==="1"){toast(staleEditorMessage,"warn");return false}
    if(!await ask("Delete this workout entry?"))return false;
    if(sh.dataset.saving==="1"||document.querySelector(".sheet")!==sh)return false;
    if(!checkEditor(editorEntry))return false;
    sh.dataset.saving="1";controls.forEach(control=>control.disabled=true);
    const saved=await persistDelete("workouts",id,{sheet:sh,message:"Workout deletion is not saved. Retry or export a backup before closing.",onSaved:()=>{
      delete sh.dataset.saving;
      if(document.querySelector(".sheet")===sh)closeSheet();
      invalidateSets();render();toast("Workout deleted",1);
    }});
    if(!saved){delete sh.dataset.saving;controls.forEach(control=>control.disabled=false)}
    return saved;
  };
}
function exerciseSheet(n){
  const m=prsOf(n),ks=Object.keys(m).map(Number).sort((a,b)=>a-b),history=exerciseHistory(D.workouts,D.routines,n);
  sheet(`<h2>${esc(n)}</h2>${sec("4-week trends",exerciseTrends(n))}<h3>Heaviest weight at each rep count</h3>
    ${ks.map(q=>`<div class="it"><div class="tx"><b>${q} rep${q==1?"":"s"}: ${m[q].w} kg</b><small>${esc(fmt(m[q].d))}</small></div></div>`).join("")||`<p class="mute">Nothing logged yet.</p>`}
    <h3>History</h3>${history.map(row=>{
      const content=`<span class="tx"><b>${esc(fmt(row.date))}</b><small>${row.sets.map(set=>set.r+" × "+set.w+" kg").join(" · ")}</small></span>`;
      return row.id?`<button type="button" class="it" data-workout-id="${esc(row.id)}" data-routine-id="${esc(row.routine)}">${content}</button>`:`<div class="it">${content}</div>`;
    }).join("")||`<p class="mute">Nothing logged yet.</p>`}
    <div class="row"><button type="button" id="cx">Close</button></div>`);
  document.querySelector(".sheet").querySelectorAll("[data-workout-id]").forEach(button=>button.onclick=()=>workoutSheet(button.dataset.routineId||null,button.dataset.workoutId));
  $("#cx").onclick=closeSheet;
}
const reviewView=()=>{
  const t=today(),open=D.tasks.filter(live),ib=open.filter(isInbox),ov=open.filter(k=>k.due&&k.due<t),
    old=open.filter(k=>!isInbox(k)&&Date.now()-new Date(k.updated_at||k.created_at)>14*864e5),
    ac=D.projects.filter(x=>x.status==="Active"),pk=D.projects.filter(x=>x.status==="Parking lot");
  const trio=k=>`<div class="it">${editButton("tasks",k.id,`<span class="tx"><b>${esc(k.title)}</b></span>`)}<button type="button" class="sm" data-a="tog" data-id="${esc(k.id)}">Done</button><button type="button" class="sm" data-a="snooze" data-id="${esc(k.id)}">+1w</button>${[["do","Do"],["park","Park"],["drop","Drop"]].map(([v,l])=>`<button type="button" class="sm" data-a="tstale" data-id="${esc(k.id)}" data-v="${v}">${l}</button>`).join("")}</div>`;
  const none=`<p class="mute">Nothing here.</p>`;
  return `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">Back</button><h1>Weekly review</h1></div>`+
    sec("4-week trends",reviewTrends(t))+
    sec("Inbox ("+ib.length+")",ib.map(trio).join("")||none)+sec("Overdue ("+ov.length+")",ov.map(trio).join("")||none)+
    sec("Untouched for 14 days ("+old.length+")",old.map(trio).join("")||none)+
    sec("Active projects ("+ac.length+" of "+WIP+")",ac.map(x=>item("projects",x)).join("")||none)+
    sec("Parking lot ("+pk.length+")",pk.map(x=>`<div class="it"><div class="tx"><b>${esc(S.projects.ti(x))}</b></div><button type="button" class="sm" data-a="pact" data-id="${esc(x.id)}">Activate</button></div>`).join("")||none)+
    sec("Habits missed",D.habits.filter(h=>!(h.log||[]).includes(t)&&!isDaily(h)&&habDue(h).late).map(habitCard).join("")||none);
};
const routinesView=()=>{
  const sets=allSets(),prByName=new Map();sets.forEach(s=>{const m=prByName.get(s.n)||{};if(!m[s.r]||s.w>m[s.r].w)m[s.r]={w:s.w,d:s.d};prByName.set(s.n,m)});
  const names=[...prByName.keys()].sort();
  return `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">Back</button><h1>Fitness routines</h1><button type="button" class="sm" data-a="rt">New</button></div>`+
    ((D.routines||[]).map(x=>{const l=D.workouts.filter(w=>w.routine===x.id).sort((a,b)=>(b.date||"").localeCompare(a.date||""))[0];return `<section class="grp"><h3>${esc(x.title)}</h3><p class="mute">${x.ex.length} exercises${l?", last done "+esc(fmt(l.date)):""}</p><div class="row mb-8"><button type="button" class="pri" data-a="rt" data-id="${esc(x.id)}" data-run="1">Start</button><button type="button" data-a="rt" data-id="${esc(x.id)}">Edit</button></div></section>`}).join("")||`<div class="empty-box"><p>No fitness routines yet. Tap New to build one.</p></div>`)+
    `<div class="row my-10"><button type="button" data-a="sub" data-k="workouts">Open fitness log</button></div>`+
    sec("Personal bests",names.map(n=>{const m=prByName.get(n)||{},ks=Object.keys(m).map(Number).sort((a,b)=>a-b);return `<button type="button" class="it" data-a="exh" data-n="${esc(n)}"><span class="tx"><b>${esc(n)}</b><small>${esc(ks.slice(0,3).map(q=>q+" × "+m[q].w+" kg").join(" · "))}</small></span></button>`}).join(""));
};


const views={
  today(){
    const t=today(),ev=eventsOn(t),dt=dayType(t),unp=D.notes.filter(n=>n.status!=="Processed").length;
    const hr=new Date().getHours(),sky=(hr>=6&&hr<18)?PX.sun(24):PX.moon(24);
    const open=sortTasks(D.tasks.filter(live),"Priority");
    const late=open.filter(k=>k.due&&k.due<t);
    const now=open.filter(k=>k.due===t);
    const started=open.filter(k=>k.showFromStart&&k.start&&k.start<=t&&(!k.due||k.due>t));
    const flow=D.settings.homeFlow==="On"?dayFlow(t,ev,open):"";
    const body=
      flow+
      sec("Today",ev.filter(e=>e.home!=="No").map(e=>item("events",e)).join(""))+
      sec("Overdue tasks",late.map(k=>taskCard(k,true)).join(""),"var(--p-ess)")+
      sec("Tasks due today",now.map(k=>taskCard(k,true)).join(""),"var(--p-imp)")+
      sec("Started & active tasks",started.map(k=>taskCard(k,true)).join(""),"var(--p-opt)")+
      sec("Coming up",upcoming().map(upRow).join(""))+
      homeHabits()+homeAreas()+backupNudge();
    return `<div class="hero">
      ${sky}
      <div class="hero-top">
        <div>
          <small>${dname(t)}</small>
          <h1>${greet()}</h1>
          <div class="hero-act">
            <button type="button" class="chip" data-a="dtype" data-d="${t}">${esc(dt.t)}${dt.why?", "+esc(dt.why):""}</button>
            ${D.settings.lastTriage!==t?`<button type="button" class="chip" data-a="triage">☕ Plan my day</button>`:""}
          </div>
        </div>
        <div class="hero-art">
          <div class="mug-wrap">${PX.cup(38)}</div>
          <button type="button" class="search-btn" data-a="gsearch" aria-label="Search everything">${PX.search(16)}</button>
        </div>
      </div>
      ${perkMeter(t)}
    </div>
    ${unp?`<button type="button" class="it lnk" data-a="notes"><b>${unp} unprocessed note${unp>1?"s":""}</b><span>›</span></button>`:""}`+
    (body.replace(/<[^>]*>/g,"").trim()?body:`<div class="empty-box">${PX.empty(46)}<p>Nothing scheduled yet. Add an event, task or habit to brew your day.</p></div>`)+
    `<div class="row"><button type="button" data-a="cap">⚡ Quick capture</button><button type="button" data-a="new" data-type="events" data-date="${t}">+ Event</button><button type="button" data-a="new" data-type="tasks">+ Task</button></div>`;
  },
  cal(){
    const[y,m]=cm.split("-").map(Number),first=new Date(y,m-1,1);
    const days=new Date(y,m,0).getDate(),dates=Array.from({length:days},(_,i)=>y+"-"+p2(m)+"-"+p2(i+1)),monthEvents=eventsForDates(dates);
    const projectedTasks=calOverlay?Object.fromEntries(dates.map(s=>[s,D.tasks.filter(k=>live(k)&&taskProjectsOn(k,s))])):{},projectedHabits=calOverlay?Object.fromEntries(dates.map(s=>[s,D.habits.filter(h=>habitScheduledOn(h,s))])):{};
    const taskDueDates=new Set(D.tasks.filter(k=>!k.done&&k.due).map(k=>k.due));
    const g=monthGrid(y,m,(y,m,d)=>{
      const s=y+"-"+p2(m)+"-"+p2(d);
      return `<button type="button" class="d t-${DS[dayType(s,monthEvents[s]||[]).t]} ${s===sel?"sel":""} ${s===today()?"now":""}" data-a="day" data-d="${s}">${d}${taskDueDates.has(s)?'<span class="tdot"></span>':""}${calOverlay&&(projectedTasks[s]?.length||projectedHabits[s]?.length)?'<span class="tdot scheduled" title="Scheduled tasks and habits"></span>':""}${dots(s,monthEvents[s]||[])}</button>`;
    });
    const ev=monthEvents[sel]||eventsOn(sel),dueTasks=D.tasks.filter(k=>!k.done&&k.due===sel),selectedDay=dayType(sel,monthEvents[sel]);
    const parkedEvents=D.events.filter(e=>e.parked).sort((a,b)=>(a.date||"").localeCompare(b.date||""));
    const isNow=cm===today().slice(0,7)&&sel===today();
    return `<div class="hd">
      <button type="button" class="sm" data-a="ics">Export .ics</button>
      <button type="button" class="sm" data-a="mo" data-n="-1" aria-label="Previous month">‹</button>
      <div class="calendar-title"><h1>${first.toLocaleDateString("en-AU",{month:"long",year:"numeric"})}</h1>${!isNow?`<button type="button" class="chip calendar-today" data-a="gotoday">Jump to today</button>`:""}</div>
      <button type="button" class="sm" data-a="mo" data-n="1" aria-label="Next month">›</button>
    </div>
    <div class="row calendar-overlay-row"><button type="button" class="chip ${calOverlay?"pri":""}" data-a="caloverlay" aria-pressed="${calOverlay}">Show scheduled habits &amp; future repeats</button><button type="button" class="chip" data-a="ulics">Import .ics</button><input type="file" id="icsimpf" accept=".ics,text/calendar"></div>
    <div class="grid">${g}</div>
    <h3>${dname(sel)}</h3>
    <p class="calendar-day-type"><button type="button" class="chip" data-a="dtype" data-d="${sel}">${esc(selectedDay.t)}${selectedDay.why?", "+esc(selectedDay.why):""}</button></p>
    ${ev.map(e=>item("events",e)).join("")||'<p class="mute">No events on this day.</p>'}
    ${parkedEvents.length?sec("Parked events",parkedEvents.map(e=>item("events",e)).join("")):""}
    ${dueTasks.length?sec("Tasks due on this day",dueTasks.map(taskCard).join("")):""}
    ${calOverlay&&(projectedTasks[sel]||[]).length?sec("Projected recurring tasks",projectedTasks[sel].map(k=>item("tasks",k)).join("")):""}
    ${calOverlay&&(projectedHabits[sel]||[]).length?sec("Scheduled habits",projectedHabits[sel].map(h=>item("habits",h)).join("")):""}
    <div class="row"><button type="button" class="pri flex-1" data-a="new" data-type="events" data-date="${sel}">+ Event on day</button><button type="button" class="flex-1" data-a="new" data-type="tasks" data-due="${sel}">+ Task due</button></div>`;
  },
  tasks(){
    const t=today(),{allOpen,list}=taskViewTasks(),ovCnt=allOpen.filter(k=>k.due&&k.due<t).length;
    const gb=D.settings.taskGroup||"Project",sb=D.settings.taskSort||"Priority";
    const sorted=sortTasks(list,sb),groups=groupTasks(sorted,gb);
    const dn=D.tasks.filter(k=>k.done);
    const opt=(v,l,c)=>`<option value="${esc(v)}" ${v===c?"selected":""}>${esc(l)}</option>`;
    const calm=taskFilt.length===0&&!taskQ.trim();
    const tOpts=[["inbox","Inbox ("+allOpen.filter(isInbox).length+")"],["overdue","Overdue ("+ovCnt+")"],["today","Today and active"],["parked","Parking lot"],["dropped","Dropped"],...D.projects.filter(x=>x.status!=="Archived").map(x=>["p:"+x.id,x.title]),...D.places.filter(pl=>allOpen.some(k=>(k.places||[]).includes(pl.id))).map(pl=>["l:"+pl.id,"📍 "+pl.name])];
    const tShow=`<div><span class="lbl2" id="task-filter_lbl">Show</span><details class="dd multi" data-g="tf" ${openG.has("tf")?"open":""}><summary aria-labelledby="task-filter_lbl">${esc(taskFilt.length?tOpts.filter(o=>taskFilt.includes(o[0])).map(o=>o[1].replace(/ \(\d+\)$/,"")).join(", "):"All ("+allOpen.length+")")}</summary><div class="mchips"><button type="button" class="mchip ${taskFilt.length?"":"on"}" data-tfv="">All (${allOpen.length})</button>${tOpts.map(([v,l])=>`<button type="button" class="mchip ${taskFilt.includes(v)?"on":""}" data-tfv="${esc(v)}">${esc(l)}</button>`).join("")}</div></details></div>`;
    const en=D.settings.energy||"Any",stale=calm?allOpen.filter(k=>Date.now()-new Date(k.updated_at||k.created_at)>14*864e5).slice(0,5):[];
    const next=calm?sortTasks(allOpen.filter(k=>(en==="Any"||k.energy===en)&&(k.next||(k.due&&k.due<=t)||(k.showFromStart&&k.start&&k.start<=t))),"Priority").sort((a,b)=>!!b.next-!!a.next).slice(0,3):[];
    const body=!list.length?(allOpen.length?`<div class="empty-box"><p>No tasks match this filter.</p></div>`:empty("tasks"))
      :groups.map(g=>{
        if(!g.t)return g.items.map(taskCard).join("");
        const key="t:"+gb+g.t;
        return `<details class="grp" data-g="${esc(key)}" ${taskFilt.length||openG.has(key)?"open":""}><summary><span>${esc(g.t)}</span><span>${g.items.length}</span></summary>${g.items.map(taskCard).join("")}</details>`;
      }).join("");
    return hd("Tasks","tasks")+
      `<input id="qa" class="full-width" placeholder="Add a task: #tag !priority @date +Project" enterkeyhint="done">`+
      `<div id="qapreview" class="quick-preview" aria-live="polite">${quickPreview("")}</div>`+
      `<div class="row my-10">${["Any","Quick win","Low energy","Deep focus"].map(v=>`<button type="button" class="sm ${v===en?"pri":""}" data-a="ten" data-v="${v}">${v}</button>`).join("")}</div>`+
      (calm?sec("Now (up to 3)",next.map(taskCard).join("")||`<p class="mute">Nothing flagged for this energy. Switch "Do next" on for a task, or check the Inbox.</p>`):"")+
      (stale.length?sec("Untouched for 14 days",stale.map(k=>`<div class="it"><div class="tx"><b>${esc(k.title)}</b></div>${[["do","Do"],["park","Park"],["drop","Drop"]].map(([v,l])=>`<button type="button" class="sm" data-a="tstale" data-id="${esc(k.id)}" data-v="${v}">${l}</button>`).join("")}</div>`).join("")):"")+
      `<div class="bar mt-14">
        <div class="sbox"><span class="sic">${PX.search(15)}</span><input id="tq" type="search" placeholder="Search tasks" value="${esc(taskQ)}"></div>
        <div class="lvbar">
          ${tShow}
          <label>Group<select data-set="taskGroup">${["Priority","Project","Due date","Start date","Tag","Person","Location","Event","None"].map(x=>opt(x,x,gb)).join("")}</select></label>
          <label>Sort<select data-set="taskSort">${["Priority","Due date","Start date","Title","Project","Newest"].map(x=>opt(x,x,sb)).join("")}</select></label>
        </div>
      </div>`+`<div id="task-results">`+body+`<p class="mute" data-search-empty hidden>No matching tasks.</p>`+
      (dn.length?`<details class="grp" id="task-completed"><summary><span>Completed</span><span>${dn.length}</span></summary>${dn.map(taskCard).join("")}</details>`:"")+`</div>`;
  },
  habits(){
    return hd("Habits","habits")+(D.habits.length?'<p class="mute mt-0">Tap the calendar icon on any habit to edit historical days. Flame shows your current streak.</p>'+habGroups():empty("habits"));
  },
  more(){
    if(sub==="review")return reviewView();
    if(sub==="routines")return routinesView();
    if(sub==="data")return dataView();
    if(sub==="settings")return settingsView();
    if(!sub){
      const items=[
        ["notes","Notes","📝",D.notes.filter(n=>n.status!=="Processed").length+" unprocessed"],
        ["projects","Projects","📁",D.projects.filter(p=>p.status==="Active").length+" active"],
        ["people","People","👤",D.people.length+" people"],
        ["areas","Areas","🧭",D.areas.length+" areas"],
        ["groups","Groups","👥",D.groups.length+" groups"],
        ["review","Weekly review","🗓️",D.tasks.filter(isInbox).length+" in inbox"],
        ["routines","Fitness routines","💪",(D.routines||[]).length+" saved"],
        ["workouts","Fitness log","🏋️",D.workouts.length+" entries"],
        ["places","Locations","📍",D.places.length+" places"],
        ["recipes","Recipes","🍳",D.recipes.length+" recipes"],
        ["relTypes","Relation types","🔗",D.relTypes.length+" types"],
        ["relRules","Inheritance rules","🧬",D.relRules.length+" rules"],
        ["settings","Settings","⚙️",D.settings.palette+" · "+D.settings.theme],
        ["data","Backup and data","💾","Export & restore"]
      ];
      return `<div class="hd"><h1>More</h1></div>`+items.map(([k,l,ic,st])=>`<button type="button" class="it lnk" data-a="sub" data-k="${k}"><span class="more-link"><span class="ic more-icon">${ic}</span><span class="tx"><b>${l}</b><small>${esc(st)}</small></span></span><span>›</span></button>`).join("");
    }
    const sc=S[sub];
    let list=[...D[sub]].sort(sc.sort||byText("title"));
    const st=lvState(),gOpts=gFields(sc),fOpts=fFields(sc);
    Object.entries(st.f||{}).forEach(([k,v])=>{const f=sc.f.find(x=>x.k===k),s=selOf(v);if(s.length&&f)list=list.filter(r=>fval(r,f).some(x=>s.includes(x)))});
    const defaultGroup=gOpts.some(f=>f.k===DEFG[sub])?DEFG[sub]:"";
    const g0=st.g===""||st.g==="none"||gOpts.some(f=>f.k===st.g)?st.g:defaultGroup,gk=g0==="none"?"":g0;
    const row=r=>sub==="recipes"?recipeCard(r,openG):item(sub,r,sub==="projects"||sub==="groups"?`<span class="ic collection-icon" style="--c:${esc(safeColor(r.color))}">${sub==="projects"?"📁":"👥"}</span>`:"");
    let body="";
    if(!gk)body=list.map(row).join("");
    else{
      const gf=sc.f.find(f=>f.k===gk),m=new Map();
      list.forEach(r=>{const vs=fval(r,gf);(vs.length?vs:[""]).forEach(v=>{if(!m.has(v))m.set(v,[]);m.get(v).push(r)})});
      const order=gf.t==="select"?(gf.o||[]).map(x=>Array.isArray(x)?x[0]:x):null;
      const keys=[...m.keys()].sort((a,b)=>a===""?1:b===""?-1:order?order.indexOf(a)-order.indexOf(b):gf.t==="date"?b.localeCompare(a):flab(gf,a).localeCompare(flab(gf,b)));
      body=keys.map(v=>{
        const key="l:"+sub+":"+gk+":"+v,items=m.get(v);
        if(!seenG.has(key)){seenG.add(key);if(!(sub==="projects"&&["Completed","Archived"].includes(v)))openG.add(key)}
        return `<details class="grp" data-g="${esc(key)}" ${openG.has(key)?"open":""}><summary><span>${esc(v===""?"None":flab(gf,v))}</span><span>${items.length}</span></summary>${items.map(row).join("")}</details>`;
      }).join("");
    }
    const toolbar=(gOpts.length||fOpts.length)&&D[sub].length>1?`<div class="lvbar">${gOpts.length?`<label>Group<select data-lv="g">${[["none","None"],...gOpts.map(f=>[f.k,f.l])].map(([k,l])=>`<option value="${k}" ${(gk||"none")===k?"selected":""}>${esc(l)}</option>`).join("")}</select></label>`:""}${fOpts.map(f=>msel(f,filterOpts(f),selOf(st.f&&st.f[f.k]))).join("")}</div>`:"";
    return `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">‹ More</button><button type="button" class="pri sm" data-a="new" data-type="${sub}">+ Add</button></div>
    <h1 class="mb-10">${sc.pl}</h1>
    ${D[sub].length>3?`<div class="sbox mb-10"><span class="sic">${PX.search(15)}</span><input id="lq" type="search" placeholder="Filter ${sc.pl.toLowerCase()}…" value="${esc(listQ)}"></div>`:""}
    ${toolbar}`+
    (body||(D[sub].length?`<div class="empty-box"><p>No matching ${sc.pl.toLowerCase()}.</p></div>`:empty(sc.pl)));
  }
};

function renderNav(){
  const tabs=[["today","Home",PX.home(22)],["cal","Calendar",PX.cal(22)],["tasks","Tasks",PX.tasks(22)],["habits","Habits",PX.habits(22)],["more","More",PX.more(22)]],nav=$("#nav"),existing=[...nav.querySelectorAll("button[data-t]")];
  if(existing.length===tabs.length){existing.forEach((b,i)=>b.classList.toggle("on",tabs[i][0]===tab));return}
  nav.innerHTML=tabs.map(([t,l,ic])=>`<button type="button" data-t="${t}" class="${t===tab?"on":""}">${ic}${l}</button>`).join("");
}

let renderTab=null,renderSub=null,backupStatusGeneration=0;
function render(){
  const m=$("#main"),nav=$("#nav"),st=m.scrollTop,same=renderTab===tab&&renderSub===sub,focus=captureFocus(m),navFocus=captureFocus(nav);
  renderNav();restoreFocus(nav,navFocus);
  renderTab=tab;renderSub=sub;
  document.title="PerkyLater · "+tab[0].toUpperCase()+tab.slice(1);
  m.dataset.tab=tab;m.dataset.sub=sub||"";
  setRenderIndexes(buildViewIndexes());
  try{m.innerHTML=views[tab]()}finally{setRenderIndexes(null)}
  if($("#storage-estimate")&&navigator.storage?.estimate)navigator.storage.estimate().then(x=>{const e=$("#storage-estimate");if(e){const used=x.usage||0,quota=x.quota||0;e.textContent="Device storage: "+(used/1048576).toFixed(1)+" MB used of "+(quota/1048576).toFixed(0)+" MB available (browser estimate)."}}).catch(e=>console.warn("Storage estimate unavailable.",e));
  if(tab==="cal"){
    const k=[...m.children],gi=k.map(e=>e.matches(".grid")).lastIndexOf(true);
    if(gi>=0){const w=document.createElement("div"),L=document.createElement("div"),R=document.createElement("div");w.className="cal2";L.className="colL";R.className="colR";L.append(...k.slice(0,gi+1));R.append(...k.slice(gi+1));w.append(L,R);m.append(w)}
  }
  if(same){m.scrollTop=st;restoreFocus(m,focus)}
  const tq=$("#tq");
  if(tq){tq.addEventListener("input",e=>{setTaskQ(e.target.value);filterRenderedSearch(e.target,$("#task-results"))});filterRenderedSearch(tq,$("#task-results"))}
  const qa=$("#qa");
  if(qa){const preview=()=>{$("#qapreview").innerHTML=quickPreview(qa.value)};qa.addEventListener("input",preview);preview()}
  const lq=$("#lq");
  if(lq){const apply=()=>filterCards($("#main"),listQ.trim().toLowerCase(),'.it[data-search]');lq.addEventListener("input",e=>{listQ=e.target.value;apply()});apply()}
  const imp=$("#impf");
  if(imp)imp.onchange=e=>readBackupFile(e.target,result=>{
    if($("#bk"))$("#bk").value=result;
    A.restore();
  });
  const icsImp=$("#icsimpf");
  if(icsImp)icsImp.onchange=e=>readBackupFile(e.target,importCalendar);
  if($("#backup-link-status")){
    const generation=++backupStatusGeneration;
    backupLinkStatus({db:perkDB}).then(result=>{
      if(generation!==backupStatusGeneration)return;
      const output=$("#backup-link-status");if(!output)return;
      output.textContent=result.error?"Linked file status is unavailable. Download and Import remain available.":result.name?"Linked file: "+result.name+(result.permission==="granted"?"":" (permission required)"):"No file linked. Link a local backup file for one-tap saves.";
    });
  }
}


/* ---------------- GLOBAL SEARCH ---------------- */
function globalSearch(){
  sheet(`<h2>Search PerkyLater</h2><div class="sbox"><span class="sic">${PX.search(15)}</span><input id="gsq" type="search" placeholder="Tasks, events, people, nicknames, recipes…"></div><div id="gsr"><p class="mute">Start typing to search across everything.</p></div><div class="row"><button type="button" id="cn">Close</button></div>`,"search");
  $("#cn").onclick=closeSheet;
  const run=()=>{
    const q=$("#gsq").value.trim().toLowerCase(),out=$("#gsr");
    if(!q){out.innerHTML=`<p class="mute">Start typing to search across everything.</p>`;return}
    const types=["tasks","events","people","projects","areas","groups","habits","notes","recipes","places","workouts","routines"],hits=[];
    types.forEach(t=>D[t].forEach(r=>{
      if(globalSearchText(t,r).includes(q))hits.push({t,r});
    }));
    out.innerHTML=hits.length?hits.slice(0,25).map(({t,r})=>`<button type="button" class="it" data-gt="${esc(t)}" data-gi="${esc(r.id)}"><span class="tx"><b>${esc(t==="routines"?r.title:S[t].ti(r))}</b><small>${t==="routines"?"Fitness routine":S[t].l} · ${esc(t==="routines"?(r.ex||[]).map(x=>x.n).join(", "):S[t].su(r))}</small></span></button>`).join(""):`<p class="mute">No matches for “${esc(q)}”.</p>`;
    out.querySelectorAll("[data-gt]").forEach(x=>x.onclick=()=>x.dataset.gt==="routines"?routineSheet(x.dataset.gi):openEntity(x.dataset.gt,x.dataset.gi));
  };
  $("#gsq").addEventListener("input",run);
  $("#gsq").focus();
}


/* ---------------- QUICK CAPTURE & ACTIONS ---------------- */
let qk="Note",qp="Important";
function capture(){qk="Note";qp=normPrio(D.settings.defPrio);
  sheet(`<h2>⚡ Quick capture</h2>
    <div class="row" role="group" aria-label="Capture type"><button type="button" class="sm pri" data-q="Note">Note</button><button type="button" class="sm" data-q="Task">Task</button><button type="button" class="sm" data-q="Event">Event</button></div>
    <textarea id="qx" rows="3" placeholder="What is on your mind?"></textarea>
    <div id="qxpreview" class="quick-preview" aria-live="polite">${quickPreview("",qk)}</div>
    <div id="qpbox" ${qk==="Task"?"":"hidden"}>
      <div class="pgrid" role="group" aria-label="Task priority">${PRIO_LIST.map(p=>`<button type="button" class="pbtn ${qp===p?"on":""}" data-pv="${p}" aria-pressed="${qp===p}">${p}</button>`).join("")}</div>
    </div>
    <p class="mute" id="qh"></p>
    <div class="row"><button type="button" class="pri" id="qs">Save</button><button type="button" id="cn">Cancel</button></div>`,"cap");
  let captureId=null;
  const discardAttempt=()=>{
    if(!captureId)return;
    for(const type of ["tasks","events","notes"]){
      const records=D[type];
      for(let i=records.length-1;i>=0;i--)if(records[i].id===captureId)records.splice(i,1);
    }
    captureId=null;clearUnsaved();
  };
  setOnSheetClose(discardAttempt);
  const hint=()=>{
    $("#qh").textContent={Note:"Saved as an unprocessed note.",Task:"Saved to your Inbox. Add details later, or not at all.",Event:"Saved as an all-day event today."}[qk];
    $("#qpbox").hidden=qk!=="Task";
  };
  hint();
  const preview=()=>{$("#qxpreview").innerHTML=quickPreview($("#qx").value,qk)};
  $("#qx").addEventListener("input",preview);preview();
  document.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{
    qk=b.dataset.q;markSheetDirty();
    document.querySelectorAll("[data-q]").forEach(x=>x.className="sm "+(x.dataset.q===qk?"pri":""));
    hint();preview();$("#qx").focus();
  });
  document.querySelectorAll("#qpbox .pbtn").forEach(b=>b.onclick=()=>{
    qp=b.dataset.pv;markSheetDirty();
    document.querySelectorAll("#qpbox .pbtn").forEach(x=>{const on=x.dataset.pv===qp;x.classList.toggle("on",on);x.setAttribute("aria-pressed",String(on))});
    hint();
  });
  $("#cn").onclick=tryClose;
  const saveCapture=async()=>{
    const sh=$(".sheet");
    if(sh?.dataset.saving==="1")return false;
    const v=$("#qx").value.trim();if(!v)return toast("Type something first");
    const previousId=captureId,id=previousId||crypto.randomUUID(),button=$("#qs"),cancel=$("#cn");
    captureId=id;
    const mutation=addCapturedRecord(qk,v,qp,id);
    if(!mutation){captureId=previousId;return toast("Add a title as well as tokens")}
    sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;
    document.querySelectorAll("[data-q]").forEach(b=>b.disabled=true);
    const options={onSaved:()=>{
      captureId=null;delete sh.dataset.saving;
      if(button.isConnected)burstEl(button,["#5b4bdb","#8f5cf0","#ffe57f"],14);
      if(document.querySelector(".sheet")===sh)closeSheet();
      render();toast("Saved as "+qk.toLowerCase());
    }};
    options.retry=()=>document.querySelector(".sheet")===sh?saveCapture():persist(options);
    const saved=await confirmSave(mutation,options);
    if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false}
    return saved;
  };
  $("#qs").onclick=saveCapture;
  $("#qx").focus();
}

function dayEdit(s){
  const t=dayType(s);
  sheet(`<h2>${dname(s)}</h2><p class="mute">Currently ${esc(t.t.toLowerCase())}${t.why?" ("+esc(t.why)+")":""}.</p><label>Day type<select id="dt"><option value="">Automatic</option>${DT.map(o=>`<option ${D.days[s]===o?"selected":""}>${o}</option>`).join("")}</select></label><div class="row"><button type="button" class="pri" id="sv">Save</button><button type="button" id="cn">Cancel</button></div>`,"day");
  const sh=$(".sheet");
  $("#cn").onclick=tryClose;
  $("#sv").onclick=async()=>{
    if(sh.dataset.saving==="1")return false;
    const v=$("#dt").value;
    if(v&&!DT.includes(v))return toast("Choose a valid day type");
    if(v===(D.days[s]||"")){closeSheet();return true}
    return runUndoableAction(async(snapshot,complete)=>{
      if(v)D.days[s]=v;else delete D.days[s];
      const result=v?"Day type updated":"Day override cleared",button=$("#sv"),cancel=$("#cn");
      sh.dataset.saving="1";button.disabled=true;cancel.disabled=true;
      const saved=await persist({onSaved:()=>{delete sh.dataset.saving;if(document.querySelector(".sheet")===sh)closeSheet();render();complete(result)}});
      if(!saved){delete sh.dataset.saving;button.disabled=false;cancel.disabled=false}
      return saved?result:false;
    },"days","Day type updated");
  };
}

const UNDO={tog:"Task updated",tunpark:"Task restored",hab:"Habit updated",hrest:"Rest day updated",tstale:"Task moved",achk:"Checklist updated",chk2task:"Checklist item converted to task",tchk:"Checklist updated",cladd:"Checklist item added",pact:"Project activated",snooze:"Task snoozed",trtoday:"Task moved to today",trnext:"Do next updated",groceries:"Ingredients added to Tasks"};
const UNDO_COLLECTIONS={tog:"tasks",tunpark:"tasks",tstale:"tasks",hab:"habits",hrest:"habits",achk:"areas",chk2task:"tasks",tchk:"tasks",cladd:"tasks",pact:"projects",snooze:"tasks",trtoday:"tasks",trnext:"tasks",groceries:"tasks"};
const checklistIndex=value=>{
  if(!["string","number"].includes(typeof value))return-1;
  const index=Number(value);
  return Number.isSafeInteger(index)&&index>=0&&String(index)===String(value)?index:-1;
};
const persistRender=async(result=true,complete=null)=>{
  const saved=await persist({onSaved:()=>{
    render();
    if(complete)complete(result);
  }});
  return saved?result:false;
};

const backupPayload=()=>({app:"perkylater-mvp",schema_version:SCHEMA_VERSION,app_version:APP_VERSION,exported_at:new Date().toISOString(),data:D});
const downloadText=(content,type,filename)=>{
  const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
};
function exportSingleEventICS(eventId){
  const lines=buildSingleEventICS(eventId);
  if(!lines.includes("BEGIN:VEVENT"))return toast("No exportable event was found");
  downloadText(lines.join("\r\n")+"\r\n","text/calendar;charset=utf-8","perkylater-event.ics");toast("Event export downloaded");
}
function exportCalendarSheet(){
  const saved=D.settings.icsExport||{},kinds=Object.keys(EK).filter(k=>k!=="Birthday");
  const state={dateFrom:saved.dateFrom??"",dateTo:saved.dateTo??"",kinds:Array.isArray(saved.kinds)?[...new Set(saved.kinds.filter(k=>kinds.includes(k)))]:[],includeBirthdays:saved.includeBirthdays!==false},validDates=()=>{
    const valid=[state.dateFrom,state.dateTo].every(value=>value===""||validExportDate(value));
    if(!valid)toast("Re-enter or clear the calendar export dates");
    return valid;
  },inputDate=value=>validExportDate(value)?value:"",summary=()=>state.kinds.length?state.kinds.join(", "):"All";
  sheet(`<h2>Export calendar</h2><p class="mute">Recurring events are filtered by their start date, not by occurrences in the selected range. Birthdays are controlled separately.</p><div class="lab"><label for="ics-from">From date</label><input type="date" id="ics-from" value="${esc(inputDate(state.dateFrom))}"></div><div class="lab"><label for="ics-to">To date</label><input type="date" id="ics-to" value="${esc(inputDate(state.dateTo))}"></div><div class="lab"><span class="lbl2" id="ics-kinds-label">Event types</span><details class="dd multi"><summary id="ics-kinds-summary" aria-labelledby="ics-kinds-label">${esc(summary())}</summary><div class="mchips ics-kinds"><button type="button" class="mchip ${state.kinds.length?"":"on"}" data-ics-kind="" data-tv="" aria-pressed="${!state.kinds.length}">All</button>${kinds.map(k=>`<button type="button" class="mchip ${state.kinds.includes(k)?"on":""}" data-ics-kind="${esc(k)}" data-tv="${esc(k)}" aria-pressed="${state.kinds.includes(k)}">${esc(k)}</button>`).join("")}</div></details></div><label><input type="checkbox" id="ics-birthdays" ${state.includeBirthdays?"checked":""}> Include birthdays</label><div class="row"><button type="button" class="pri" id="ics-download">Export .ics</button><button type="button" id="ics-cancel">Cancel</button></div>`,"ics-export");
  const sh=$(".sheet"),savePreferences=async()=>{
    if(sh.dataset.saving==="1"||!validDates())return false;
    D.settings.icsExport={dateFrom:state.dateFrom,dateTo:state.dateTo,kinds:[...state.kinds],includeBirthdays:state.includeBirthdays};
    const controls=[...sh.querySelectorAll("input,button")];
    sh.dataset.saving="1";sh.dataset.dirty="1";controls.forEach(control=>control.disabled=true);
    const options={sheet:sh,message:"Calendar export preferences are not saved. Retry or export a backup before closing.",onSaved:()=>{
      delete sh.dataset.saving;delete sh.dataset.dirty;controls.forEach(control=>control.disabled=false);
    }};
    options.retry=()=>document.querySelector(".sheet")===sh?savePreferences():persist(options);
    const saved=await persist(options);
    if(!saved){delete sh.dataset.saving;controls.forEach(control=>control.disabled=false)}
    return saved;
  },syncKinds=()=>{
    sh.querySelectorAll("[data-ics-kind]").forEach(b=>{const value=b.dataset.icsKind,selected=value?state.kinds.includes(value):!state.kinds.length;b.classList.toggle("on",selected);b.setAttribute("aria-pressed",String(selected))});
    $("#ics-kinds-summary").textContent=summary();
  };
  sh.addEventListener("change",async e=>{
    const target=e.target;
    if(target.id==="ics-from")state.dateFrom=target.value;
    else if(target.id==="ics-to")state.dateTo=target.value;
    else if(target.id==="ics-birthdays")state.includeBirthdays=target.checked;
    else return;
    await savePreferences();
  });
  sh.querySelectorAll("[data-ics-kind]").forEach(b=>b.onclick=async()=>{
    if(sh.dataset.saving==="1")return false;
    const value=b.dataset.icsKind;
    if(value)state.kinds=state.kinds.includes(value)?state.kinds.filter(k=>k!==value):[...state.kinds,value];
    else state.kinds=[];
    syncKinds();
    return savePreferences();
  });
  $("#ics-cancel").onclick=tryClose;
  $("#ics-download").onclick=async()=>{
    if(sh.dataset.saving==="1"||!validDates())return false;
    state.dateFrom=$("#ics-from").value;state.dateTo=$("#ics-to").value;state.includeBirthdays=$("#ics-birthdays").checked;
    if(!validDates())return false;
    if(state.dateFrom&&state.dateTo&&state.dateFrom>state.dateTo)return toast("From date must be on or before to date");
    if(!await savePreferences())return false;
    const lines=buildICSLines({dateFrom:state.dateFrom,dateTo:state.dateTo,kinds:[...state.kinds],includeBirthdays:state.includeBirthdays});
    if(!lines.includes("BEGIN:VEVENT"))return toast("No events match these filters");
    downloadText(lines.join("\r\n")+"\r\n","text/calendar;charset=utf-8","perkylater-calendar.ics");
    if(document.querySelector(".sheet")===sh)closeSheet();
    toast("Calendar export downloaded");
    return true;
  };
}
const recoveryCopyError="Could not create a recovery copy. Nothing was changed.";
function mergePreviewSheet(o){
  const diff=diffMerge(D,o),previewValue=value=>{
    const text=JSON.stringify(value);
    return text===undefined?String(value):text;
  },section=(title,items,showChanges=false)=>{
    const rows=items.slice(0,20).map(entry=>`<li><strong>${esc(entry.display)}</strong> <span class="mute">${esc(entry.collection)}</span>${showChanges?Object.entries(entry.changes||{}).map(([field,change])=>`<div class="mute">${esc(field)}: ${esc(previewValue(change.from))} → ${esc(previewValue(change.to))}</div>`).join(""):""}</li>`).join("");
    return `<section><h3>${title} (${items.length})</h3>${rows?`<ul>${rows}</ul>`:'<p class="mute">None</p>'}${items.length>20?`<p class="mute">…and ${items.length-20} more</p>`:""}</section>`;
  };
  sheet(`<h2>Preview merge</h2><p class="mute">Review the changes before merging this backup.</p>${section("Added",diff.added)}${section("Updated",diff.updated,true)}${section("Log Merged",diff.logMerged,true)}<p class="mute">${diff.unchanged.length} unchanged. Merge does not delete records.</p><div class="row"><button type="button" class="pri" id="sv">Confirm merge</button><button type="button" id="cn">Cancel</button></div>`,"merge-preview");
  const sheetEl=document.querySelector(".sheet"),confirm=$("#sv"),cancel=$("#cn");
  let confirming=false,merged=false,result;
  cancel.onclick=closeSheet;
  confirm.onclick=async()=>{
    if(confirming)return false;
    confirming=true;sheetEl.dataset.saving="1";
    confirm.disabled=true;cancel.disabled=true;
    if(!merged){
      const copied=await saveBeforeImport();
      if(document.querySelector(".sheet")!==sheetEl)return false;
      if(!copied){
        confirming=false;delete sheetEl.dataset.saving;
        confirm.disabled=false;cancel.disabled=false;
        toast(recoveryCopyError);
        return false;
      }
      result=mergeData(D,o);seed();merged=true;
    }
    const saved=await persist({sheet:sheetEl,message:"Merged data is not saved. Retry or export a backup before closing.",onSaved:()=>{
      delete sheetEl.dataset.saving;
      applyTheme();
      if(document.querySelector(".sheet")===sheetEl)closeSheet();
      render();toast("Merged: "+result.added+" added, "+result.updated+" updated");
    }});
    if(!saved){confirming=false;delete sheetEl.dataset.saving;confirm.disabled=false;cancel.disabled=false}
    return saved;
  };
}

function importCalendar(text){
  let parsed;
  try{parsed=parseICS(text)}
  catch{return toast("That file is not a valid iCalendar calendar")}
  const skippedMessage=()=>parsed.skipped+" invalid or unsupported calendar event"+(parsed.skipped===1?" was":"s were")+" skipped";
  if(!parsed.events.length)return toast(parsed.skipped?skippedMessage():"No valid events were found in that calendar");
  const candidate={events:parsed.events,places:parsed.places};
  if(!isValidBackup(candidate))return toast("That calendar contains unsupported event data");
  mergePreviewSheet(candidate);
  if(parsed.skipped)toast(skippedMessage());
  return true;
}

function morningBrewSheet(){
  const date=today();if(D.settings.lastTriage===date)return false;
  let step=1,open=true,finishing=false;
  const complete=async message=>{
    if(!open||finishing)return false;
    const sheetEl=document.querySelector(".sheet"),controls=[...sheetEl.querySelectorAll("button,input,select,textarea")];
    finishing=true;sheetEl.dataset.saving="1";sheetEl.dataset.dirty="1";controls.forEach(control=>control.disabled=true);
    D.settings.lastTriage=date;
    const options={sheet:sheetEl,message:"Morning Brew status is not saved. Retry or export a backup before closing.",onSaved:()=>{
      delete sheetEl.dataset.saving;
      const ownsSheet=document.querySelector(".sheet")===sheetEl;
      if(ownsSheet&&message){const finish=sheetEl.querySelector("#triage-finish");if(finish)burstEl(finish,["#f97316","#eab308","#22c55e","#3b82f6","#ec4899"],18)}
      if(ownsSheet)closeSheet();
      render();
      if(ownsSheet)document.querySelector('[data-a="cap"]')?.focus({preventScroll:true});
      if(message)toast(message);
    }};
    options.retry=()=>document.querySelector(".sheet")===sheetEl?complete(message):persist(options);
    const saved=await persist(options);
    if(!saved){finishing=false;delete sheetEl.dataset.saving;controls.forEach(control=>control.disabled=false)}
    return saved;
  };
  const draw=()=>{
    if(!open||finishing)return;
    const model=morningStepModel(step,date);
    sheet(model.html,"morning-brew",true);
    if(step===1)model.tasks.forEach((task,index)=>MORNING_OVERDUE_ACTIONS.forEach((name,actionIndex)=>{
      const button=$(`#triage-action-${index}-${actionIndex}`);if(!button)return;
      button.onclick=async()=>{
        const data=name==="tstale"?{id:task.id,v:"park"}:{id:task.id};let drawn=false;
        await runUndoableAction((snapshot,complete)=>A[name](data,null,null,snapshot,result=>{
          const outcome=complete(result);
          if(outcome&&!drawn){drawn=true;if(step===1)draw()}
          return outcome;
        }),UNDO_COLLECTIONS[name],UNDO[name]);
      };
    }));
    if(step===2){
      model.tasks.forEach((task,index)=>{
        const button=$(`#triage-next-${index}`);if(!button)return;
        button.onclick=async()=>{
          let drawn=false;
          await runUndoableAction((snapshot,complete)=>A.trnext({id:task.id},null,null,snapshot,result=>{
            const outcome=complete(result);
            if(outcome&&!drawn){drawn=true;if(step===2)draw()}
            return outcome;
          }),"tasks",UNDO.trnext);
        };
      });
      MORNING_ENERGY_LEVELS.forEach((value,index)=>{
        const button=$(`#triage-energy-${index}`);if(!button)return;
        button.onclick=async()=>{
          let drawn=false;
          await A.ten({v:value},null,result=>{
            if(result&&!drawn){drawn=true;if(step===2)draw()}
            return result;
          });
        };
      });
    }
    const dismiss=$("#triage-dismiss");if(dismiss)dismiss.onclick=()=>complete();
    const back=$("#triage-back");if(back)back.onclick=()=>{if(finishing)return;step=Math.max(1,step-1);draw()};
    const next=$("#triage-next");if(next)next.onclick=()=>{
      if(finishing)return;
      if(step===2&&model.selected>3){toast(`Remove ${model.selected-3} Do next ${model.selected-3===1?"priority":"priorities"} to continue`);return}
      step=Math.min(3,step+1);draw();
    };
    const finish=$("#triage-finish");if(finish)finish.onclick=()=>complete("Your day is ready");
  };
  draw();
  morningBrewRefresh=draw;
  setBeforeSheetClose(()=>complete());
  setOnSheetClose(()=>{
    open=false;finishing=false;
    if(morningBrewRefresh===draw)morningBrewRefresh=null;
    if(D.settings.lastTriage===today())return;
    D.settings.lastTriage=today();
    return persist({onSaved:()=>{
      render();
      if(!document.querySelector(".sheet"))document.querySelector('[data-a="cap"]')?.focus({preventScroll:true});
    }});
  });
  return true;
}


const A={
  ics:exportCalendarSheet,
  triage:()=>morningBrewSheet(),
  cap:capture,
  gsearch:globalSearch,
  dtype:d=>dayEdit(d.d),
  notes:()=>{tab="more";sub="notes";listQ="";render()},
  edit:d=>openEntity(d.type,d.id),
  new:d=>edit(d.type,null,d.date?{date:d.date}:d.due?{due:d.due}:null),
  tog:async(d,el,confirm,snapshot,complete)=>{
    const k=D.tasks.find(x=>x.id===d.id);if(!k)return false;
    k.done=!k.done;k.updated_at=new Date().toISOString();k.doneOn=k.done?today():"";
    const completed=k.done;let result=true;
    if(k.done&&k.repeat&&k.repeat!=="None"&&k.due&&!k.spawned){
      const n=nextDue(k.due,k.repeat);
      if(n){
        const off=k.start?Math.round((pd(k.due)-pd(k.start))/864e5):0,now=new Date().toISOString();
        const c=structuredClone(k);
        Object.assign(c,{id:crypto.randomUUID(),done:false,spawned:false,parentTask:"",due:n,start:k.start?add(n,-off):k.start,created_at:now,updated_at:now});
        (c.checklist||[]).forEach(x=>x.done=false);c.doneOn="";
        k.spawned=true;D.tasks.push(c);result="Repeats: next due "+fmt(n);
      }
    }
    const saved=await persist({onSaved:()=>{
      if(completed)burstEl(el,[PRIO_INFO[normPrio(k.priority)].hex,"#ffe57f","#ffffff"],18);
      render();if(complete)complete(result);
    }});
    return saved?result:false;
  },
  hrest:async(d,el,confirm,snapshot,complete)=>{const h=D.habits.find(x=>x.id===d.id),t=today();if(!h)return false;h.rest=h.rest||[];const i=h.rest.indexOf(t);i<0?h.rest.push(t):h.rest.splice(i,1);h.updated_at=new Date().toISOString();return persistRender(true,complete)},
  pact:async(d,el,confirm=ask,snapshot=()=>{},complete)=>{let x=D.projects.find(q=>q.id===d.id);if(!x)return false;const status=await checkProjectWip("Active",x.id,confirm,x.status);if(status===null)return false;x=D.projects.find(q=>q.id===d.id);if(!x||x.status===status)return false;snapshot();x.status=status;x.updated_at=new Date().toISOString();return persistRender(status==="Active"?true:"Project moved to Parking lot",complete)},
  hab:async(d,el,confirm,snapshot,complete)=>{
    const h=D.habits.find(x=>x.id===d.id),t=today();if(!h)return false;
    let message=true,added=false,big=false;
    h.log=h.log||[];const i=h.log.indexOf(t);
    if(i<0){
      added=true;h.log.push(t);
      const st=habStreak(h);big=[3,7,14,21,30,50,100].includes(st.cur);
      if(big)message=`🔥 ${st.cur}${st.unit} streak on ${h.title}!`;
    } else h.log.splice(i,1);
    h.updated_at=new Date().toISOString();
    const saved=await persist({onSaved:()=>{
      if(added)burstEl(el,big?["#f97316","#eab308","#22c55e","#3b82f6","#ec4899"]:["#1fa463","#5ef2a4","#ffe57f"],big?28:16);
      render();if(complete)complete(message);
    }});
    return saved?message:false;
  },
  hhist:d=>habHistSheet(d.id,today().slice(0,7)),
  day:d=>{sel=d.d;render()},
  gotoday:()=>{sel=today();cm=today().slice(0,7);render()},
  caloverlay:()=>{calOverlay=!calOverlay;render()},
  mo:d=>{const[y,m]=cm.split("-").map(Number),n=new Date(y,m-1+Number(d.n),1);cm=n.getFullYear()+"-"+p2(n.getMonth()+1);render()},
  sub:d=>{sub=d.k||null;listQ="";render();$("#main").scrollTop=0},
  rt:d=>routineSheet(d.id,d.run),
  achk:async(d,el,confirm,snapshot,complete)=>{const area=D.areas.find(q=>q.id===d.id),x=area?.checklist?.[+d.i];if(!x)return false;x.done=!x.done;area.updated_at=new Date().toISOString();return persistRender(true,complete)},
  tcl:d=>{openC.has(d.id)?openC.delete(d.id):openC.add(d.id);render()},
  chk2task:async(d,el,confirm,snapshot,complete)=>{
    const parent=D.tasks.find(q=>q.id===d.id);
    if(!parent||!Array.isArray(parent.checklist))return false;
    const index=checklistIndex(d.i);
    if(index<0)return false;
    const item=parent.checklist[index],title=String(item?.t??"").trim();
    if(!item||!title)return false;
    const now=new Date().toISOString(),child={
      id:crypto.randomUUID(),...S.tasks.init(),title,
      project:parent.project||"",area:parent.area||"",
      people:Array.isArray(parent.people)?[...parent.people]:[],
      places:Array.isArray(parent.places)?[...parent.places]:[],
      tags:parseTags(parent.tags),parentTask:parent.id,checklist:[],created_at:now,updated_at:now
    };
    parent.checklist.splice(index,1);parent.updated_at=now;D.tasks.push(child);
    return persistRender(true,complete);
  },
  tchk:async(d,el,confirm,snapshot,complete)=>{
    const parent=D.tasks.find(q=>q.id===d.id);
    if(!parent||!Array.isArray(parent.checklist))return false;
    const index=checklistIndex(d.i),x=parent.checklist[index];
    if(index<0||!x)return false;
    x.done=!x.done;parent.updated_at=new Date().toISOString();return persistRender(true,complete);
  },
  cladd:async(d,el,confirm,snapshot,complete)=>{
    const k=D.tasks.find(x=>x.id===d?.id);
    if(!k)return false;
    const input=el?.closest?.(".cl")?.querySelector(".cl-add-input");
    if(!input)return false;
    const text=String(input.value??"").trim();
    if(!text||(k.checklist&&!Array.isArray(k.checklist)))return false;
    k.checklist=k.checklist||[];
    k.checklist.push({done:false,t:text});
    k.updated_at=new Date().toISOString();
    return persistRender(true,complete);
  },
  exh:d=>exerciseSheet(d.n),
  rscale:d=>{scaleRecipe(d.id,d.v);render()},
  groceries:async(d,el,confirm,snapshot,complete)=>{
    const r=D.recipes.find(x=>x.id===d.id);if(!r)return false;
    const items=recipeChecklist(r,scaleRecipe(r.id));if(!items.length){toast("Add ingredients first");return false}
    const title="Groceries: "+r.title,now=new Date().toISOString();
    const task=D.tasks.find(k=>!k.done&&["groceries",title.toLowerCase()].includes(String(k.title||"").trim().toLowerCase()));
    if(task){
      task.checklist=task.checklist||[];
      const seen=new Set(task.checklist.map(x=>x.t)),additions=items.filter(x=>!seen.has(x.t));
      if(!additions.length){toast("Ingredients already added");return false}
      task.checklist.push(...additions);task.updated_at=now;
    }else D.tasks.push({id:crypto.randomUUID(),...S.tasks.init(),title,done:false,priority:normPrio(D.settings.defPrio),tags:["groceries"],people:[],checklist:items,created_at:now,updated_at:now});
    return persistRender(true,complete);
  },
  ten:async(d,el,complete)=>{D.settings.energy=d.v;return persistRender(true,complete)},
  trtoday:async(d,el,confirm,snapshot,complete)=>{const k=D.tasks.find(x=>x.id===d.id&&live(x));if(!k||k.due===today())return false;k.due=today();k.updated_at=new Date().toISOString();return persistRender("Task moved to today",complete)},
  trnext:async(d,el,confirm,snapshot,complete)=>{
    const k=D.tasks.find(x=>x.id===d.id&&live(x));if(!k)return false;
    if(!k.next&&D.tasks.filter(x=>live(x)&&x.next).length>=3){toast("Choose up to 3 Do next priorities");return false}
    k.next=!k.next;k.updated_at=new Date().toISOString();return persistRender(k.next?"Added to Do next":"Removed from Do next",complete);
  },
  snooze:async(d,el,confirm,snapshot,complete)=>{const k=D.tasks.find(x=>x.id===d.id);if(!k)return false;const base=k.due||today();if(typeof base!=="string"||add(base,0)!==base){toast("Set a valid due date before snoozing");return false}k.due=add(base,7);k.updated_at=new Date().toISOString();return persistRender("Snoozed 1 week",complete)},
  tstale:async(d,el,confirm,snapshot,complete)=>{const k=D.tasks.find(x=>x.id===d.id);if(!k)return false;if(d.v==="do"){if(!k.next&&D.tasks.filter(x=>live(x)&&x.next).length>=3){toast("Choose up to 3 Do next priorities");return false}k.next=true}else if(d.v==="park")k.parked=true;else k.dropped=true;k.updated_at=new Date().toISOString();return persistRender(true,complete)},
  tunpark:async(d,el,confirm,snapshot,complete)=>{const k=D.tasks.find(x=>x.id===d.id);if(!k||(!k.parked&&!k.dropped))return false;k.parked=false;k.dropped=false;k.updated_at=new Date().toISOString();return persistRender(true,complete)},
  fitnesscsv:()=>{const sets=allSets();if(!sets.length)return toast("No fitness sets to export");downloadText(fitnessCSV(sets),"text/csv;charset=utf-8","perkylater-fitness-"+today()+".csv");toast("Fitness CSV downloaded")},
  recipesmd:()=>{if(!D.recipes.length)return toast("No recipes to export");downloadText(recipesMarkdown(D.recipes),"text/markdown;charset=utf-8","perkylater-recipes-"+today()+".md");toast("Recipes Markdown downloaded")},
  tasksmd:()=>{const tasks=currentTaskExportList();if(!tasks.length)return toast("No tasks match this filter");downloadText(tasksMarkdown(tasks),"text/markdown;charset=utf-8","perkylater-tasks-"+today()+".md");toast("Tasks Markdown downloaded")},
  dljson:async()=>{
    D.settings.lastBackup=today();
    return persist({onSaved:()=>{
      const blob=new Blob([JSON.stringify(backupPayload(),null,2)],{type:"application/json"});
      const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="perkylater-backup-"+fileStamp()+".json";a.click();
      if(tab==="today"&&!sub)render();
      setTimeout(()=>URL.revokeObjectURL(a.href),1500);
      toast("Backup file downloaded");
    }});
  },
  linkbackup:async()=>{
    const result=await linkBackupFile({db:perkDB});
    if(result.status==="linked"){toast("Backup file linked: "+result.name);render()}
    else if(result.status==="denied")toast("Permission was not granted. You can still use Download .json.");
    else if(result.status==="unsupported")toast("Linked files are not supported here. Use Download .json and Import .json file instead.");
    else if(result.status==="error")toast("Could not link that file. Use Download .json instead.");
  },
  savebackup:async()=>{
    const result=await saveLinkedBackup(backupPayload(),{db:perkDB});
    if(result.status==="saved"){D.settings.lastBackup=today();return persist({onSaved:()=>toast("Backup saved to "+result.name)})}
    else if(result.status==="missing")toast("Link a local backup file first, or use Download .json.");
    else if(result.status==="denied")toast("Permission was not granted. Use Download .json instead.");
    else if(result.status==="error")toast("Could not save the linked file. Use Download .json instead.");
  },
  unlinkbackup:async()=>{
    const result=await unlinkBackupFile({db:perkDB});
    if(result.status==="unlinked"){toast("Linked backup file removed");render()}
    else toast("Could not unlink that file. Your backup data has not changed.");
  },
  uljson:()=>$("#impf").click(),
  ulics:()=>$("#icsimpf").click(),
  genbk:()=>{const b=$("#bk");b.value=JSON.stringify(backupPayload());toast("Text backup generated")},
  copy:()=>{
    const b=$("#bk");
    if(!b.value.trim())return toast("Generate or paste a backup first");
    const fallback=()=>{b.select();toast("Select the text and copy it")};
    if(typeof navigator.clipboard?.writeText!=="function"){fallback();return}
    navigator.clipboard.writeText(b.value).then(()=>toast("Backup copied"),fallback);
  },
  restore:async()=>{
    let o;
    try{
      const parsed=JSON.parse($("#bk").value),importVersion=Number(parsed.schema_version??1);
      if(!Number.isInteger(importVersion)||importVersion<1)throw 0;
      if(importVersion>SCHEMA_VERSION)return toast("This backup is from a newer version of PerkyLater and cannot be imported.");
      o=parsed.data||parsed;if(!isValidBackup(o))throw 0
    }
    catch{return toast("That text is not a valid backup")}
    const mode=await ask("This backup has "+cnt(o)+" items (tasks, habits, projects, events, notes and people) and you have "+cnt(D)+". How should it be imported? Merge keeps your data and adds or updates items from the backup. Replace swaps everything for the backup.",{ok:"Merge",alt:"Replace"});
    if(!mode)return;
    if(mode==="alt"){
      if(!await ask("Replace everything on this device? You have "+cnt(D)+" items and the backup has "+cnt(o)+". Anything that isn't in the backup will be lost.",{ok:"Continue"}))return;
      const w=await ask("Last check. Type REPLACE to swap all your data for the backup.",{input:true,ok:"Replace everything"});
      if(!w||w.trim().toUpperCase()!=="REPLACE")return toast("Nothing was changed");
      if(!await saveBeforeImport())return toast(recoveryCopyError);
      setD(fresh(o));setBAD(null);seed();
      return persist({onSaved:()=>{
        clearUndo();try{localStorage.removeItem(K+"-corrupt")}catch(e){console.warn("Could not clear corrupt backup marker",e)}
        applyTheme();render();toast("Backup restored. Your previous data was kept as a safety copy.");
      }});
    }else mergePreviewSheet(o);
  },
  prev:async()=>{
    const o=await getBeforeImport();
    if(!o||typeof o!=="object")return toast("No earlier copy was found");
    if(!await ask("Restore the data you had before the last import? What is on this device now will be swapped out, and kept as a new safety copy.",{ok:"Restore"}))return;
    if(!await saveBeforeImport())return toast(recoveryCopyError);
    setD(fresh(o));seed();
    return persist({onSaved:()=>{clearUndo();applyTheme();render();toast("Previous data restored")}});
  },
  wipe:async()=>{
    if(!await ask("Delete all PerkyLater data on this device? This cannot be undone."))return false;
    setD(fresh({}));setBAD(null);seed();
    return persistWithCleanup(clearRecoveryData,{
      message:"Wipe has not been confirmed. Retry or export a backup before reloading.",
      cleanupMessage:"App data was reset, but some recovery copies could not be deleted. Retry cleanup or reload to review the preserved copies.",
      onCommitted:()=>clearUndo(),
      onSettled:()=>{applyTheme();render()},
      onSaved:()=>toast("All data deleted"),
    });
  }
};


const fabGo=async()=>{
  const sh=document.querySelector(".sheet");
  if(sh){if(sh.dataset.tag!=="cap"){if(await tryClose())capture()}else tryClose();return}
  fabMenu();
};
const goTab=t=>{tab=t;sub=null;listQ="";render();const m=document.querySelector("#main");if(m)m.scrollTop=0};


export { lvState, SW, swReset, swMake, views, render, globalSearch, capture, UNDO, UNDO_COLLECTIONS, A, fabGo, goTab, currentSub, openEntity, importCalendar, refreshEditorSheets };
