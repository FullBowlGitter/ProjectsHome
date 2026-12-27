import { $, esc, K, D, toast, p2, pd, today, fmt, add, diffDays, dname, ws, weekStart, starts, eventsOn, eventsForDates, DT, DS, dayType, PRIO_LIST, PRIO_INFO, normPrio, EK, GR, byText, parseTags, parseQuickInput, scaleQuantity, recipeChecklist, fitnessCSV, recipesMarkdown, tasksMarkdown, S, SCHEMA_VERSION, cleanPhoneForDial, cleanEmailForMailto, cleanAddressForMaps, pn, rname, graph, habStat, habStreak, px7Bar, APP_VERSION, WIP, cnt, nextDue, taskProjectsOn, deleteEntity, fresh, mergeData, diffMerge, sortTasks, isLiveTask, isDaily, habDue, habitScheduledOn, onHome, PLANS, allSets, invalidateSets, sessionVolume, prsOf, exNames, lastSets, prLine, invalidateGraph, taskFilt, setD, runUndoableAction, snapshotCollection, snapshotDelete, buildICSLines, buildSingleEventICS, pushUndo, clearUndo, setUndoRestore } from "./core.js";
import { setBAD, save, seed, setRel, delRel, hasPrev, saveBeforeImport, getBeforeImport, clearBeforeImport } from "./state.js";
import { ask, PX, burstEl, field, markSheetDirty, checkProjectWip, isSheetDirty, confirmSheetDiscard, tryClose, sheet, closeSheet, updateFab, COND, wireFormHelpers, wakeSet, applyTheme, setOnSheetClose } from "./ui.js";
import { readBackupFile } from "./backup.js";

setUndoRestore(()=>{
  save();render();
  const sh=$(".sheet");
  if(sh?.dataset.tag==="hist"&&sh.dataset.histId&&sh.dataset.histYm)habHistSheet(sh.dataset.histId,sh.dataset.histYm,true);
});

const selOf=x=>Array.isArray(x)?x:(x?[x]:[]);
const toggleListFilter=(st,key,value)=>{if(!key)return;st.f=st.f||{};const cur=selOf(st.f[key]);st.f[key]=value===""?[]:cur.includes(value)?cur.filter(x=>x!==value):[...cur,value];return st.f[key]};
const toggleListFilterTarget=(st,target)=>toggleListFilter(st,target?.dataset?.lvf,target?.dataset?.tv);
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
    if(info.k==="ent"&&!["tasks","notes","habits"].includes(info.type)&&!(await ask("Delete this "+(S[info.type]?.l||"item").toLowerCase()+"?",{ok:"Delete"})))return;
    let before;
    if(info.k==="chk"){
      const task=D.tasks.find(x=>x.id===info.id);if(!task||!Array.isArray(task.checklist))return;
      before=snapshotCollection("tasks");task.checklist.splice(+info.i,1);
    }else{
      if(!Array.isArray(D[info.type])||!D[info.type].some(x=>x.id===info.id))return;
      before=snapshotDelete(info.type,info.id);if(!deleteEntity(info.type,info.id))return;
    }
    pushUndo(before);save();render();toast("Deleted",1);
  };
  row.before(w);w.append(b,row);
}

const DEST=[["today","Home"],["cal","Calendar"],["tasks","Tasks"],["habits","Habits"],["more","More"],["areas","Areas"],["projects","Projects"],["people","People"],["notes","Notes"],["routines","Fitness routines"],["workouts","Fitness log"],["review","Weekly review"],["recipes","Recipes"],["groups","Groups"],["places","Places"],["settings","Settings"]];
function quickGo(d){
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
  m.innerHTML=create+`<button type="button" role="menuitem" data-note="1">⚡ Quick note</button>`+[s.qa1,s.qa2,s.qa3].map(d=>`<button type="button" role="menuitem" data-go="${d}">${esc(lab(d))}</button>`).join("");
  m.onclick=e=>{const b=e.target.closest("button");if(!b)return;e.stopPropagation();close(true);if(b.dataset.new)A.new({type:b.dataset.new});else b.dataset.note?capture():quickGo(b.dataset.go)};
  document.body.append(m);updateFab();
  fabMenuAbort=new AbortController();const signal=fabMenuAbort.signal;
  document.addEventListener("perkylate:modalopen",()=>close(false),{signal});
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

const openC=new Set();
const backupNudge=()=>{
  const l=D.settings.lastBackup,n=l?diffDays(l,today()):99;
  return n<14?"":`<div class="grp"><b>Back up your data</b><p class="mute">${l?"Last backup was "+n+" days ago.":"You haven't backed up yet."} Open More, then Backup and data.</p></div>`;
};

const homeAreas=()=>D.areas.filter(a=>(a.checklist||[]).length).map(a=>{
  const c=a.checklist,n=c.filter(x=>x.done).length,key="a:"+a.id;
  return `<details class="grp" data-g="${key}" ${openG.has(key)?"open":""}><summary><span>${esc(S.areas.ti(a))}</span><span>${n}/${c.length}</span></summary>${c.map((x,i)=>`<button type="button" class="it" data-a="achk" data-id="${a.id}" data-i="${i}"><span class="tx"><b>${x.done?"☑":"☐"} ${esc(x.t)}</b></span></button>`).join("")}</details>`;
}).join("");
let renderIndexes=null;
const indexById=records=>{const map=new Map();records.forEach(x=>{if(!map.has(x.id))map.set(x.id,x)});return map};
const buildViewIndexes=()=>{
  const tasks=indexById(D.tasks),childMap=new Map();
  D.tasks.forEach(t=>{
    if(t.parentTask){
      if(!childMap.has(t.parentTask))childMap.set(t.parentTask,[]);
      childMap.get(t.parentTask).push(t);
    }
  });
  return{projects:indexById(D.projects),events:indexById(D.events),people:indexById(D.people),places:indexById(D.places),tasks,childMap};
};
const viewIndexes=()=>renderIndexes||buildViewIndexes();
const live=k=>isLiveTask(k,renderIndexes?.projects||indexById(D.projects));
const isInbox=k=>live(k)&&!k.project&&!k.area&&!k.due&&!k.start&&!k.next;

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
const action=(href,label)=>`<a class="sm action-link" href="${esc(href)}">${esc(label)}</a>`;
const mapHref=query=>"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(query);
const contactAction=(c,mapHint="")=>{
  if(!c||typeof c!=="object")return"";
  const raw=String(c.value??""),label=String(c.label||"").trim();
  if(c.kind==="phone"){
    const value=cleanPhoneForDial(raw);if(!value)return"";
    return action("tel:"+value,`📞 ${label||"Call"}: ${raw}`);
  }
  if(c.kind==="email"){
    const value=cleanEmailForMailto(raw);if(!value)return"";
    return action("mailto:"+value,`✉️ ${label||"Email"}: ${raw}`);
  }
  if(c.kind==="address"){
    const query=cleanAddressForMaps([cleanAddressForMaps(raw),cleanAddressForMaps(mapHint)].filter(Boolean).join(", "));if(!query)return"";
    return action(mapHref(query),`📍 ${label||"Maps"}: ${raw}`);
  }
  return"";
};
const contactActions=(r,mapHint="",kinds=["phone","email","address"])=>(Array.isArray(r.contacts)?r.contacts:[]).filter(c=>c&&kinds.includes(c.kind)).map(c=>contactAction(c,mapHint)).filter(Boolean);
const contactFormValue=el=>[...el.querySelectorAll(".contact-row")].map(row=>({
  id:row.dataset.cid||crypto.randomUUID(),
  kind:row.querySelector('[data-c="kind"]').value,
  label:row.querySelector('[data-c="label"]').value.trim(),
  value:row.querySelector('[data-c="value"]').value.trim()
})).filter(x=>x.value);
const quoteFormValue=el=>[...el.querySelectorAll(".quote-row")].map(row=>({
  id:row.dataset.qid||crypto.randomUUID(),
  text:row.querySelector('[data-q="text"]').value,
  context:row.querySelector('[data-q="context"]').value
})).filter(x=>x.text.trim());
const peopleQuoteItems=r=>(Array.isArray(r?.quotes)?r.quotes:[]).filter(q=>q&&typeof q==="object"&&String(q.text??"").trim()).map(q=>`<div class="quote-display"><div>${esc(q.text)}</div>${String(q.context??"").trim()?`<small class="quote-context">${esc(q.context)}</small>`:""}</div>`);

const DETAIL_TYPES=new Set(["people","projects","areas","events","places"]);
const entityLink=(t,x)=>`<button type="button" class="it" data-linked-type="${t}" data-linked-id="${esc(x.id)}"><span class="tx"><b>${esc(S[t].ti(x))}</b><small>${esc(S[t].su(x))}</small></span></button>`;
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
  const sc=S[type],r=id?D[type].find(x=>x.id===id):{...(pre||{})};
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
      if(linked.length)extra+=`<h3>Linked open tasks (${linked.length})</h3>`+linked.map(k=>`<button type="button" class="it" data-jt="${k.id}"><span class="tx"><b>${esc(k.title)}</b><small>${esc(S.tasks.su(k))}</small></span></button>`).join("");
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
    extra+=`<h3>Open tasks here</h3>`+(l.map(k=>`<button type="button" class="it" data-jt="${k.id}"><span class="tx"><b>${esc(k.title)}</b></span></button>`).join("")||`<p class="mute">None yet.</p>`)+`<div class="row"><button type="button" class="sm" id="plt">Add task here</button></div>`;
  }
  if(type==="projects"&&id){
    const l=sortTasks(D.tasks.filter(k=>!k.done&&k.project===id),"Priority");
    extra+=`<h3>Open tasks, next action first</h3>`+l.map(k=>`<button type="button" class="it" data-jt="${k.id}"><span class="tx"><b>${esc(k.title)}</b></span></button>`).join("")+`<div class="row"><button type="button" class="sm" id="pt">Add task</button></div>`;
  }
  if(type==="areas"&&id){
    const ts=D.tasks.filter(k=>live(k)&&k.area===id),ps=D.projects.filter(x=>x.area===id&&x.status==="Active").length,hs=D.habits.filter(h=>h.area===id).length;
    extra+=`<h3>Linked</h3><p class="mute">${ps} active project${ps==1?"":"s"}, ${hs} habit${hs==1?"":"s"}, ${ts.length} open task${ts.length==1?"":"s"}</p>`+ts.map(k=>`<button type="button" class="it" data-jt="${k.id}"><span class="tx"><b>${esc(k.title)}</b></span></button>`).join("")+`<div class="row"><button type="button" class="sm" id="ap">Promote to project</button></div>`;
  }
  if(type==="events"&&id){
    extra+=`<div class="row"><button type="button" class="sm" id="icsone">Export .ics</button></div>`;
    const linked=D.tasks.filter(k=>!k.done&&k.event===id);
    if(linked.length)extra+=`<h3>Linked open tasks (${linked.length})</h3>`+linked.map(k=>`<button type="button" class="it" data-jt="${k.id}"><span class="tx"><b>${esc(k.title)}</b><small>${esc(S.tasks.su(k))}</small></span></button>`).join("");
  }
  if(type==="groups"){
    const mem=id?D.people.filter(p=>(p.groups||[]).includes(id)):[];
    extra+=`<label>Members in this group<div class="mchips" id="grp_mem">${D.people.map(p=>`<button type="button" class="mchip ${mem.some(m=>m.id===p.id)?"on":""}" data-mid="${p.id}">${esc(p.me?"You":p.nickname||p.name)}</button>`).join("")}</div></label>`;
  }

  sheet(`<h2>${id?"Edit":"New"} ${sc.l.toLowerCase()}</h2>${sc.f.map(f=>{const h=field(f,r[f.k],sc.req.includes(f.k)),c=COND[type+"."+f.k];return c?`<div data-cond="${c[0]}" data-in="${c[1]}">${h}</div>`:h}).join("")}${extra}<div class="row"><button type="button" class="pri" id="sv">Save</button><button type="button" id="cn">Cancel</button>${id&&id!=="me"?'<button type="button" class="dng" id="dl">Delete</button>':""}</div>`,"edit",false,navigation);
  const sh=$(".sheet");
  sh.sheetContext={type,id:id||null,mode:"edit",pre:pre||null,title:id?sc.ti(r):"New "+sc.l.toLowerCase()};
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
  $("#sv").onclick=async()=>{
    const o={};
    if(type==="projects"){
      const status=await checkProjectWip($("#f_status").value,id);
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
    const er=sc.chk&&sc.chk(o,id);if(er)return toast(er);
    const now=new Date().toISOString(),nid=id||crypto.randomUUID();
    if(id)Object.assign(r,o,{updated_at:now});
    else D[type].push({id:nid,...sc.init(),...o,created_at:now,updated_at:now});
    if(type==="people"&&$("#f__rel")){const q=$("#f__rel"),v=q.value;if(v!==q.dataset.was){if(v)setRel(nid,"me",v);else delRel(nid,"me")}}
    if(type==="groups"&&$("#grp_mem")){
      const chosen=new Set([...$("#grp_mem").querySelectorAll(".mchip.on[data-mid]")].map(b=>b.dataset.mid));
      D.people.forEach(p=>{
        p.groups=p.groups||[];
        const has=p.groups.includes(nid);
        if(chosen.has(p.id)&&!has)p.groups.push(nid);
        else if(!chosen.has(p.id)&&has)p.groups=p.groups.filter(x=>x!==nid);
      });
    }
    if(r._fromNote){const n=D.notes.find(x=>x.id===r._fromNote);if(n){n.status="Processed";n.updated_at=now}}
    if(["people","rels","relTypes","relRules"].includes(type))invalidateGraph();
    if(["workouts","routines"].includes(type))invalidateSets();
    save();closeSheet();render();
  };
  if($("#dl"))$("#dl").onclick=async()=>{
    if(await ask("Delete this "+sc.l.toLowerCase()+"?")){const before=snapshotDelete(type,id);if(deleteEntity(type,id)){pushUndo(before);save();closeSheet();render();toast(sc.l+" deleted",1)}
    }
  };
  if($("#rl"))$("#rl").onclick=()=>relSheet(id);
  if($("#ap"))$("#ap").onclick=()=>{const a=D.areas.find(x=>x.id===id),full=D.projects.filter(x=>x.status==="Active").length>=WIP,n=new Date().toISOString();D.projects.push({id:crypto.randomUUID(),...S.projects.init(),title:a.title,logo:a.logo||"",area:id,status:full?"Parking lot":"Active",created_at:n,updated_at:n});save();closeSheet();render();toast(full?"Created in the parking lot: "+WIP+" projects are already active":"Project created")};
  if($("#plt"))$("#plt").onclick=()=>openEntity("tasks",null,{pre:{places:[id]}});
  if($("#pt"))$("#pt").onclick=()=>openEntity("tasks",null,{pre:{project:id}});
  if($("#hh"))$("#hh").onclick=()=>habHistSheet(id,today().slice(0,7));
  if($("#icsone"))$("#icsone").onclick=()=>exportSingleEventICS(id);
  if($("#n2t"))$("#n2t").onclick=()=>openEntity("tasks",null,{pre:{title:r.title||r.body.split("\n")[0].slice(0,80),notes:r.body,tags:parseTags(r.tags),_fromNote:r.id}});
  if($("#n2e"))$("#n2e").onclick=()=>openEntity("events",null,{pre:{title:r.title||r.body.split("\n")[0].slice(0,80),notes:r.body,date:today(),_fromNote:r.id}});
}


const detailHeading=(type,r,title)=>`${type==="projects"&&r.img?`<img class="detail-logo" alt="" width="48" height="48" src="${esc(r.img)}">`:""}${esc(title)}`;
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
  sh.querySelectorAll("[data-hd]").forEach(b=>b.onclick=()=>runUndoableAction(()=>{
    const habit=D.habits.find(x=>x.id===id);if(!habit)return false;
    const d=b.dataset.hd;
    if(!Array.isArray(habit.log))habit.log=[];
    const i=habit.log.indexOf(d),added=i<0;
    if(added){habit.log.push(d);burstEl(b,["#1fa463","#5ef2a4","#ffe57f"],12)}
    else habit.log.splice(i,1);
    habit.updated_at=new Date().toISOString();
    save();render();habHistSheet(id,ym,true);
    return added?"Habit day completed":"Habit day reopened";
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
  return `<label>Relation to you${c&&c.s!=="you"?" (currently inherited)":""}<select id="f__rel" data-was="${c?c.t:""}"><option value="">Not set</option>${D.relTypes.filter(t=>t.mode!=="Group").map(t=>`<option value="${t.id}" ${c&&c.t===t.id?"selected":""}>${esc(t.name)}</option>`).join("")}</select></label>${id?`<div class="row"><button type="button" id="rl">Relationships with others</button></div>`:`<p class="mute">Save first, then add 1-to-1 relationships with other people.</p>`}`;
}
function relSheet(pid){
  const q=D.people.find(x=>x.id===pid),E=graph();
  const rows=Object.values(E).filter(e=>e.a===pid).map(e=>`<button type="button" class="it" data-o="${e.b}"><span class="tx"><b>${esc(rname(e.t,q))} ${e.b==="me"?"to":"of"} ${esc(pn(e.b))}</b><small>${e.s==="you"?"Set by you":"Inherited"}</small></span></button>`).join("");
  const gr=(q.groups||[]).map(gid=>D.groups.find(g=>g.id===gid)).filter(Boolean).map(g=>{
    const m=D.people.filter(p=>p.id!==pid&&(p.groups||[]).includes(g.id)).map(p=>p.me?"you":p.nickname||p.name);
    return `<button type="button" class="it" data-jg="${g.id}"><span class="tx"><b>${esc(g.kind)}: ${esc(g.name)}</b><small>${m.length?"With "+esc(m.join(", ")):"No one else yet"}</small></span></button>`;
  }).join("");
  sheet(`<h2>${q.me?"Your":esc(q.nickname||q.name)+"’s"} relationships</h2>${rows+gr||`<p class="mute">Nothing yet. Add a relationship below.</p>`}<p class="mute">Tap a relationship to change it. Manage groups on the person’s profile or tap a group above.</p><div class="row"><button type="button" class="pri" id="ra">Add relationship</button><button type="button" id="rb">Back</button></div>`,"rel",true);
  document.querySelectorAll("[data-o]").forEach(x=>x.onclick=()=>relEdit(pid,x.dataset.o));
  document.querySelectorAll("[data-jg]").forEach(x=>x.onclick=()=>edit("groups",x.dataset.jg));
  $("#ra").onclick=()=>relEdit(pid,"");
  $("#rb").onclick=()=>openEntity("people",pid);
}
function relEdit(pid,oid){
  const q=D.people.find(x=>x.id===pid),cur=oid?graph()[pid+"|"+oid]:null;
  const opts=D.relTypes.filter(t=>t.mode!=="Group").map(t=>`<option value="${t.id}" ${cur&&cur.t===t.id?"selected":""}>${esc(rname(t.id,q))}</option>`).join("");
  sheet(`<h2>${oid?"Change":"Add"} relationship</h2>${oid?`<p class="mute">${esc(q.me?"You":q.name)} and ${esc(pn(oid))}</p>`:`<label>Other person<select id="ro"><option value="">Choose person</option>${D.people.filter(x=>x.id!==pid).map(x=>`<option value="${x.id}">${esc(x.me?"You":S.people.ti(x))}</option>`).join("")}</select></label>`}<label>${q.me?"You are":esc(q.name)+" is"} the…<select id="rt"><option value="">Choose a type</option>${opts}<option value="-">Not related (hide inherited link)</option></select></label><div class="row"><button type="button" class="pri" id="rs">Save</button><button type="button" id="rc">Cancel</button>${cur&&cur.s==="you"?`<button type="button" class="dng" id="rd">Remove my setting</button>`:""}</div>${cur&&cur.s!=="you"?`<p class="mute">This link is inherited. Saving a choice replaces it for this pair only.</p>`:""}`,"rel",true);
  $("#rc").onclick=()=>relSheet(pid);
  $("#rs").onclick=()=>{
    const o=oid||$("#ro").value,t=$("#rt").value;
    if(!t)return toast("Choose a type");
    if(!o)return toast("Choose the other person");
    setRel(pid,o,t);relSheet(pid);
  };
  if($("#rd"))$("#rd").onclick=()=>{delRel(pid,oid);relSheet(pid)};
}


/* ---------------- VIEWS & RENDERING ---------------- */
let tab="today",sub=null,sel=today(),cm=today().slice(0,7);
const currentSub=()=>sub;
let calOverlay=false;
let taskQ="",listQ="";
const setTaskQ=v=>{taskQ=v};

const empty=(t)=>`<div class="empty-box">${PX.empty(46)}<p>No ${t.toLowerCase()} yet. Tap Add to create one.</p></div>`;
const hd=(t,type,extra="")=>`<div class="hd"><h1>${t}</h1><div class="hd-r">${extra}<button type="button" class="pri sm" data-a="new" data-type="${type}">+ Add</button></div></div>`;
const evIc=r=>{const k=EK[r.kind]||EK.Event;return `<span class="ic" style="--c:${k[1]}">${r.icon||k[0]}</span>`};
const greet=()=>{const h=new Date().getHours();return h<12?"Good morning":h<18?"Good afternoon":"Good evening"};
const sec=(t,h,col="")=>h?`<section class="grp"${col?` style="--gc:${col}"`:""}><h3>${t}</h3>${h}</section>`:"";

function upcoming(){
  const t=today(),out=[],look=+D.settings.look||30,dates=Array.from({length:look},(_,i)=>add(t,i+1)),indexed=eventsForDates(dates);
  dates.forEach((s,idx)=>{
    const i=idx+1;
    indexed[s].forEach(e=>{
      const k=EK[e.kind||"Event"]||EK.Event;
      const lead=(e.lead!==undefined&&e.lead!=="")?Number(e.lead):k[2];
      if(lead<=0)return;
      if((e._t||starts(e,s))&&lead>=i)out.push({e,s,i});
    });
  });
  return out;
}
const editButton=(type,id,body,derived=false)=>`<button type="button" class="card-open" data-a="edit" data-type="${esc(type)}" data-id="${esc(id)}"${derived?' data-derived="1"':""}>${body}</button>`;
const navPill=(type,id,cls,body,color="")=>`<button type="button" class="pill pill-link ${cls}" data-nav-type="${esc(type)}" data-nav-id="${esc(id)}"${color?` style="--c:${esc(color)}"`:""}>${body}</button>`;
const upRow=({e,s,i})=>`<div class="it" data-card="edit" data-type="${e._t||"events"}" data-id="${e.id}">${editButton(e._t||"events",e.id,`${evIc(e)}<span class="tx"><b>${esc(e.title)}</b><small>${i===1?"Tomorrow":pd(s).toLocaleDateString("en-AU",{weekday:"short",day:"numeric",month:"short"})+", in "+i+" days"}${e.time?", "+e.time:""}${e.sub?", "+e.sub:""}</small></span>`)}</div>`;
const dots=(s,list=eventsOn(s))=>{const k=[...new Set(list.map(e=>e.kind||"Event"))].slice(0,3);return k.length?`<em>${k.map(x=>`<s style="--c:${(EK[x]||EK.Event)[1]}"></s>`).join("")}</em>`:""};
const item=(type,r,pre="",cls="")=>{
  const search=[S[type].ti(r),S[type].su(r),r.notes||"",r.body||"",(r.ingr||[]).map(x=>x.t).join(" ")].filter(Boolean).join(" ").toLowerCase();
  const icon=pre||(type==="events"?evIc(r):r.img?`<img alt="" width="36" height="36" src="${esc(r.img)}">`:"");
  return `<div class="it ${cls}" data-search="${esc(search)}" data-card="edit" ${r._t?"data-derived=\"1\" ":""}data-type="${r._t||type}" data-id="${r.id}">${editButton(r._t||type,r.id,`${icon}<span class="tx"><b>${esc(S[type].ti(r))}</b><small>${esc(S[type].su(r))}</small></span>`,!!r._t)}</div>`;
}

const taskSearchText=(k,idx=viewIndexes())=>{
  const proj=k.project?idx.projects.get(k.project):null,ev=k.event?idx.events.get(k.event):null;
  const ppl=(k.people||[]).map(id=>idx.people.get(id)).filter(Boolean),tags=parseTags(k.tags),cl=k.checklist||[];
  return[k.title,k.notes,k.description,k.priority,proj?.title,ev?.title,ppl.map(x=>x.nickname||x.name).join(" "),(k.places||[]).map(id=>idx.places.get(id)?.name||"").join(" "),tags.join(" "),cl.map(x=>x.t).join(" ")].filter(Boolean).join(" ").toLowerCase();
};

function taskCard(k,compact){
  const t=today(),p=normPrio(k.priority),ov=!k.done&&k.due&&k.due<t,idx=viewIndexes();
  const proj=k.project?idx.projects.get(k.project):null;
  const ev=k.event?idx.events.get(k.event):null;
  const parent=k.parentTask?idx.tasks.get(k.parentTask):null;
  const children=idx.childMap.get(k.id)||[];
  const ppl=(k.people||[]).map(id=>idx.people.get(id)).filter(Boolean);
  const tags=parseTags(k.tags);
  const pills=[];
  if(ov)pills.push(`<span class="pill ov">${PX.flag(11)} OVERDUE · ${diffDays(k.due,t)}d</span>`);
  pills.push(`<span class="pill p-${p}">${p}</span>`);
  if(proj)pills.push(navPill("projects",proj.id,"proj",esc(proj.title),proj.color||"var(--acc)"));
  if(k.due&&!ov)pills.push(`<span class="pill mono">Due ${fmt(k.due)}</span>`);
  if(k.start)pills.push(`<span class="pill tag">Start ${fmt(k.start)}${k.showFromStart?" · Home":""}</span>`);
  if(ev)pills.push(navPill("events",ev.id,"tag",`📅 ${esc(ev.title)}`));
  (k.places||[]).map(id=>idx.places.get(id)).filter(Boolean).forEach(x=>pills.push(navPill("places",x.id,"tag",`📍 ${esc(x.name)}`)));
  ppl.forEach(x=>pills.push(navPill("people",x.id,"tag",`👤 ${esc(x.me?"You":x.nickname||x.name)}`)));
  tags.forEach(x=>pills.push(`<span class="pill tag">#${esc(x)}</span>`));
  const mini=k.due?[`<span class="pill ${ov?"ov":"mono"}">${ov?PX.flag(11)+" ":""}Due ${fmt(k.due)}</span>`]:[],shown=compact===true?mini:pills;
  const cl=k.checklist||[],cd=cl.filter(x=>x.done).length,oc=openC.has(k.id);
  const searchText=taskSearchText(k,idx);
  return `<div class="it ${k.done?"done":""} ${ov?"overdue":""}" data-search="${esc(searchText)}" data-card="edit" data-type="tasks" data-id="${k.id}">
    <button type="button" class="ck ${k.done?"on":""}" data-p="${p}" data-a="tog" data-id="${k.id}" aria-label="Mark ${esc(k.title)} ${k.done?"not done":"done"}"></button>
    <div class="card-body">
      ${editButton("tasks",k.id,`<span class="tx"><b>${esc(k.title)}</b></span>`)}
      ${shown.length?`<div class="card-pills">${shown.join("")}</div>`:""}
      ${parent?`<div class="card-pills task-parent"><span class="mute">Parent task:</span>${navPill("tasks",parent.id,"tag",esc(parent.title))}</div>`:""}
      ${children.length?`<div class="card-pills task-children"><span class="mute">Child tasks:</span>${children.map(c=>navPill("tasks",c.id,"tag",esc(c.title))).join("")}</div>`:""}
      ${k.parked||k.dropped?`<div class="clrow"><button type="button" class="sm" data-a="tunpark" data-id="${k.id}">Restore</button></div>`:""}
      ${cl.length?`<div class="clrow"><span class="pill ${cd===cl.length?"done":"tag"}">☑ ${cd}/${cl.length}</span><button type="button" class="sm cltog" data-a="tcl" data-id="${k.id}" aria-expanded="${oc}">${oc?"Hide":"Show"} checklist ${oc?"▴":"▾"}</button></div>`:""}
      ${cl.length&&oc?`<div class="cl">${cd===cl.length?`<p class="mute">All done.</p>`:cl.map((x,i)=>x.done?"":`<div class="clr-row"><div class="clr" data-a="tchk" data-id="${esc(k.id)}" data-i="${i}" role="checkbox" tabindex="0" aria-checked="${!!x.done}"><span class="cb ${x.done?"on":""}"></span><span class="clr-text">${esc(x.t)}</span></div><button type="button" class="chk-convert" data-a="chk2task" data-id="${esc(k.id)}" data-i="${i}" aria-label="Convert ${esc(x.t)} to task" title="Convert to task">Convert</button></div>`).join("")}<div class="cl-add-row"><input type="text" class="cl-add-input" data-cl-add="${esc(k.id)}" aria-label="Add checklist item" placeholder="Add checklist item"><button type="button" class="sm cl-add-button" data-a="cladd" data-id="${esc(k.id)}" aria-label="Add checklist item">+</button></div></div>`:""}
    </div>
  </div>`;
}


function groupTasks(list,by){
  const idx=viewIndexes();
  if(by==="None")return[{t:"",c:"",items:list}];
  const t=today(),map=new Map(),put=(k,c,item)=>{if(!map.has(k))map.set(k,{t:k,c,items:[]});map.get(k).items.push(item)};
  if(by==="Location"){
    list.forEach(k=>{const ps=(k.places||[]).map(id=>idx.places.get(id)).filter(Boolean);if(!ps.length)put("No location","var(--mute)",k);else ps.forEach(x=>put(x.name,"var(--acc)",k))});
    return [...map.values()].sort((a,b)=>a.t==="No location"?1:b.t==="No location"?-1:a.t.localeCompare(b.t));
  }
  if(by==="Priority"){
    PRIO_LIST.forEach(p=>map.set(p,{t:p,c:PRIO_INFO[p].col,items:[]}));
    list.forEach(k=>map.get(normPrio(k.priority)).items.push(k));
    return [...map.values()].filter(g=>g.items.length);
  }
  if(by==="Due date"){
    ["Overdue","Today","Next 7 days","Later","No due date"].forEach(k=>map.set(k,{t:k,c:k==="Overdue"?"var(--p-ess)":k==="Today"?"var(--p-imp)":"var(--acc)",items:[]}));
    const w7=add(t,7);
    list.forEach(k=>{
      const g=!k.due?"No due date":k.due<t?"Overdue":k.due===t?"Today":k.due<=w7?"Next 7 days":"Later";
      map.get(g).items.push(k);
    });
    return [...map.values()].filter(g=>g.items.length);
  }
  if(by==="Start date"){
    ["Ready now","Upcoming start","No start date"].forEach(k=>map.set(k,{t:k,c:k==="Ready now"?"var(--g)":"var(--acc)",items:[]}));
    list.forEach(k=>{
      const g=!k.start?"No start date":k.start<=t?"Ready now":"Upcoming start";
      map.get(g).items.push(k);
    });
    return [...map.values()].filter(g=>g.items.length);
  }
  if(by==="Project"){
    list.forEach(k=>{
      const pr=idx.projects.get(k.project);
      put(pr?pr.title:"No project",pr?pr.color:"var(--grey)",k);
    });
    return [...map.values()].sort((a,b)=>a.t==="No project"?1:b.t==="No project"?-1:a.t.localeCompare(b.t));
  }
  if(by==="Tag"){
    list.forEach(k=>{
      const ts=parseTags(k.tags);
      if(!ts.length)put("Untagged","var(--grey)",k);
      else ts.forEach(x=>put("#"+x,"var(--acc)",k));
    });
    return [...map.values()].sort((a,b)=>a.t==="Untagged"?1:b.t==="Untagged"?-1:a.t.localeCompare(b.t));
  }
  if(by==="Person"){
    list.forEach(k=>{
      const ps=(k.people||[]).map(id=>idx.people.get(id)).filter(Boolean);
      if(!ps.length)put("Unassigned","var(--grey)",k);
      else ps.forEach(p=>put(p.me?"You":S.people.ti(p),"var(--acc)",k));
    });
    return [...map.values()].sort((a,b)=>a.t==="Unassigned"?1:b.t==="Unassigned"?-1:a.t.localeCompare(b.t));
  }
  if(by==="Event"){
    list.forEach(k=>{
      const ev=idx.events.get(k.event);
      put(ev?ev.title:"No linked event",ev?(EK[ev.kind]||EK.Event)[1]:"var(--grey)",k);
    });
    return [...map.values()].sort((a,b)=>a.t==="No linked event"?1:b.t==="No linked event"?-1:a.t.localeCompare(b.t));
  }
  return[{t:"",c:"",items:list}];
}

function habitCard(h){
  const on=(h.log||[]).includes(today()),s=habStat(h),st=habStreak(h),hot=st.cur>=7;
  return `<div class="it" data-card="edit" data-type="habits" data-id="${h.id}">
    <button type="button" class="ck ${on?"on":""}" data-a="hab" data-id="${h.id}" aria-label="${on?"Unlog":"Log"} ${esc(h.title)} today"></button>
    <div class="card-body">
      ${editButton("habits",h.id,`<span class="tx"><b>${esc(h.title)}</b>${!on&&habDue(h).late?`<small class="ess">⚑ Missed, still to do</small>`:""}<small>${s.txt}, ${s.n}${h.cue?" · "+esc(h.cue):""}</small></span>`)}
      ${isDaily(h)?px7Bar(h):""}
    </div>
    <div class="h-end">
      ${st.cur>0?`<span class="pill streak ${hot?"hot":""}" title="Current streak: ${st.cur}${st.unit}">${PX.flame(12,hot)} ${st.cur}${st.unit}</span>`:""}
      <button type="button" class="h-btn" data-a="hhist" data-id="${h.id}" aria-label="Edit history">${PX.hist(15)}</button>
      <button type="button" class="h-btn" data-a="hrest" data-id="${h.id}" aria-label="Rest day" title="Rest day: keeps the streak">${(h.rest||[]).includes(today())?"😴✓":"😴"}</button>
      <span class="dot ${s.n==="on track"?"on-track":s.n==="behind"?"behind":"not-started"}" title="${s.n}"></span>
    </div>
  </div>`;
}

const openG=new Set();
const groupOpenState=(key,open)=>{
  if(open===undefined)return openG.has(key);
  if(open)openG.add(key);else openG.delete(key);
  return openG.has(key);
};

const homeHabits=()=>GR.map(g=>{
  const l=D.habits.filter(h=>(h.group||"Anytime")===g&&onHome(h));
  if(!l.length)return"";
  const n=l.filter(h=>(h.log||[]).includes(today())).length,m=l.filter(h=>!(h.log||[]).includes(today())&&habDue(h).late).length;
  return `<details class="grp" data-g="${g}" ${openG.has(g)?"open":""}><summary><span>${g} habits</span><span>${m?`<span class="ess">⚑ ${m} </span>`:""}${n}/${l.length}</span></summary>${l.map(habitCard).join("")}</details>`;
}).join("");
const habGroups=()=>GR.map(g=>sec(g==="Anytime"?"Habits":g+" habits",D.habits.filter(h=>(h.group||"Anytime")===g).map(habitCard).join(""))).join("");

const recipeScale=new Map();
const recipeSearchText=r=>[r.title,r.mealType,r.cuisine,r.dietary,(r.ingr||[]).map(x=>[x.t,x.q,x.u].filter(Boolean).join(" ")).join(" "),r.method].filter(Boolean).join(" ").toLowerCase();
const recipeCard=r=>{
  const tot=(Number(r.prepTime)||0)+(Number(r.cookTime)||0),scale=recipeScale.get(r.id)||1,items=recipeChecklist(r,scale),open=openG.has("recipe:"+r.id);
  const pills=[r.mealType&&`<span class="pill">${esc(r.mealType)}</span>`,r.cuisine&&`<span class="pill tag">${esc(r.cuisine)}</span>`,r.serves&&`<span class="pill tag">Serves ${esc(r.serves)}</span>`,tot&&`<span class="pill mono">${tot} min</span>`,r.dietary&&`<span class="pill tag">${esc(r.dietary)}</span>`].filter(Boolean).join("");
  const isUrl=r.source&&/^https?:\/\//i.test(r.source);
  return `<details class="it" data-search="${esc(recipeSearchText(r))}" data-g="recipe:${esc(r.id)}" ${open?"open":""}><summary><b>${esc(r.title)}</b>${pills?`<div class="meta">${pills}</div>`:""}</summary>${r.prepTime||r.cookTime?`<p><small>Prep ${r.prepTime||0}m · Cook ${r.cookTime||0}m</small></p>`:""}${r.source?`<p><small>Source: ${isUrl?`<a class="sm action-link" href="${esc(r.source)}" target="_blank" rel="noopener">${esc(r.source)}</a>`:esc(r.source)}</small></p>`:""}${items.length?`<h3>Ingredients</h3><ul>${items.map(x=>`<li>${esc(x.t)}</li>`).join("")}</ul>`:""}${r.method?`<h3>Method</h3><p class="pre-wrap">${esc(r.method)}</p>`:""}<div class="row recipe-tools"><button type="button" class="sm" data-a="rscale" data-id="${esc(r.id)}" data-v="-1" aria-label="Decrease serving multiplier">−</button><span class="pill mono">${scale}×${r.serves?` · ${esc(scaleQuantity(r.serves,scale))} servings`:""}</span><button type="button" class="sm" data-a="rscale" data-id="${esc(r.id)}" data-v="1" aria-label="Increase serving multiplier">+</button><button type="button" class="sm pri" data-a="groceries" data-id="${esc(r.id)}">Add ingredients to Tasks</button><button type="button" class="sm" data-a="edit" data-type="recipes" data-id="${esc(r.id)}">Edit recipe</button></div></details>`;
};

function perkMeter(t){
  const open=D.tasks.filter(k=>live(k)&&((k.due&&k.due<=t)||(k.showFromStart&&k.start&&k.start<=t)));
  const tDone=D.tasks.filter(k=>k.done&&k.doneOn===t).length,tTot=open.length+tDone;
  const hDone=D.habits.filter(h=>(h.log||[]).includes(t)).length,hTot=D.habits.filter(onHome).length;
  const done=tDone+hDone,tot=tTot+hTot;
  if(!tot)return "";
  const pct=Math.round(done/tot*100),lit=Math.round(done/tot*12),full=done===tot;
  let segs="";for(let i=0;i<12;i++)segs+=`<i class="${i<lit?(full?"full":"on"):""}"></i>`;
  return `<div class="perk-bar"><div class="perk-hd"><span>⚡ DAILY PERK</span><span>${done}/${tot} (${pct}%)${full?" ★":""}</span></div><div class="perk-seg">${segs}</div></div>`;
}

const dataView=()=>`<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">‹ More</button></div><h1>Backup and data</h1><p class="mute">Everything is stored on this device only. Export a JSON file or copy a backup before clearing Safari data.</p><div class="row my-12"><button type="button" class="pri" data-a="dljson">Download .json</button><button type="button" data-a="uljson">Import .json file</button><input type="file" id="impf" accept=".json,application/json"></div><h3>Selective exports</h3><div class="row"><button type="button" data-a="fitnesscsv">Fitness .csv</button><button type="button" data-a="recipesmd">Recipes .md</button><button type="button" data-a="tasksmd">Tasks .md (current filter)</button></div><textarea id="bk" rows="7" spellcheck="false" placeholder="Paste a backup here to restore, or generate a text backup."></textarea><div class="row"><button type="button" data-a="genbk">Generate text backup</button><button type="button" data-a="copy">Copy backup</button><button type="button" data-a="restore">Restore from text</button></div>${hasPrev()?`<button type="button" class="wide" data-a="prev">Restore data from before the last import</button>`:""}<button type="button" class="dng wide" data-a="wipe">Delete all data</button><p id="storage-estimate" class="mute">Checking device storage…</p><p class="mute mt-14">Perkylate ${APP_VERSION} · screen ${screen.width}x${screen.height}, app ${innerWidth}x${innerHeight}</p>`;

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
  const x=D.routines.find(q=>q.id===id)||{title:"",notes:"",ex:[]};
  const row=e=>`<div class="rx grp"><label>Exercise<input data-k="n" list="exl" value="${esc(e.n)}"></label><div class="bar-row">${[["s","Sets"],["r","Reps"],["w","kg"]].map(([k,l])=>`<label>${l}<input data-k="${k}" type="number" inputmode="decimal" step="any" value="${esc(e[k]??"")}"></label>`).join("")}</div><label>Note<input data-k="note" placeholder="Seat height, tempo, cues" value="${esc(e.note||"")}"></label><button type="button" class="sm" data-act="remove-row">Remove</button></div>`;
  sheet(`<h2>${id?"Edit fitness routine":"New fitness routine"}</h2>
    <label>Name<input id="rn" value="${esc(x.title)}"></label>
    ${id?"":`<label>Start from<select id="rp">${Object.keys(PLANS).map(k=>`<option>${k}</option>`).join("")}</select></label>`}
    <label>Routine notes<textarea id="rnt">${esc(x.notes||"")}</textarea></label>${exList()}
    <div id="rows">${x.ex.map(row).join("")}</div>
    <div class="row"><button type="button" id="ra">Add exercise</button></div>
    <div class="row"><button type="button" class="pri" id="sv">Save</button><button type="button" id="cx">Cancel</button>${id?`<button type="button" class="dng" id="rd">Delete</button>`:""}</div>`);
  const rows=$("#rows");
  $("#ra").onclick=()=>{rows.insertAdjacentHTML("beforeend",row({n:"",s:3,r:10,w:""}));markSheetDirty()};
  $("#cx").onclick=tryClose;
  if($("#rp"))$("#rp").onchange=e=>{rows.innerHTML=PLANS[e.target.value].map(n=>row({n,s:3,r:10,w:""})).join("");if(!$("#rn").value)$("#rn").value=e.target.value};
  if($("#rd"))$("#rd").onclick=async()=>{if(await ask("Delete this fitness routine? Logged workouts stay in your fitness log.")){const before=snapshotDelete("routines",id);if(deleteEntity("routines",id)){pushUndo(before);save();closeSheet();render();toast("Routine deleted",1)}}};
  $("#sv").onclick=()=>{
    const title=$("#rn").value.trim();if(!title)return toast("Add a name");
    const ex=[...rows.querySelectorAll(".rx")].map(el=>{const o={};el.querySelectorAll("[data-k]").forEach(i=>o[i.dataset.k]=i.value.trim());return o}).filter(o=>o.n);
    Object.assign(x,{title,notes:$("#rnt").value.trim(),ex});
    if(!id){x.id=crypto.randomUUID();D.routines.push(x)}
    invalidateSets();save();closeSheet();render();toast("Fitness routine saved");
  };
}
const buildWorkoutForm=(existing,routine)=>{
  const x=existing?(routine||{title:existing.exercise,notes:"",ex:existing.session||[]}):routine;
  if(!x)return null;
  const model=(existing?(existing.session||[]):x.ex).map(e=>({n:e.n,plan:existing?((routine?.ex||[]).find(rx=>rx.n===e.n)?.note||""):(e.note||""),note:existing?(e.note||""):"",sets:(e.sets||(lastSets(e.n)||Array.from({length:Math.max(1,+e.s||1)},()=>({r:e.r,w:e.w})))).map(s=>({r:s.r,w:s.w}))}));
  return{x,model,title:existing?existing.exercise:x.title};
};
function workoutSheet(rid,sessionId=null){
  const existing=sessionId?D.workouts.find(q=>q.id===sessionId):null;
  const routine=D.routines.find(q=>q.id===rid);
  const form=buildWorkoutForm(existing,routine);if(!form)return;
  const{x,model,title}=form;
  const mins=D.settings.wakeMin??3;
  sheet(`<h2>${existing?"Edit":"Log"} ${esc(title)} <span id="wvolume" class="pill mono"></span></h2><p class="mute">Changes here affect this logged workout only, not the routine.</p>
    <label>Date<input type="date" id="wd" value="${existing?.date||today()}"></label>
    ${x.notes?`<p class="mute">${esc(x.notes)}</p>`:""}
    <label>Keep the screen on<select id="wkw">${[[0,"Off"],[3,"3 minutes after my last tap"],[10,"10 minutes after my last tap"],[30,"30 minutes after my last tap"]].map(([v,l])=>`<option value="${v}" ${+mins===v?"selected":""}>${l}</option>`).join("")}</select></label>${exList()}
    <div id="wk"></div>
    <label>Notes for this workout<textarea id="wn">${esc(existing?.notes||"")}</textarea></label><div class="row"><button type="button" class="sm" data-rest="60">Rest 60s</button><button type="button" class="sm" data-rest="90">Rest 90s</button><button type="button" class="sm" data-rest="120">Rest 120s</button><span id="rest-clock" class="mute" aria-live="polite"></span></div>
    <div class="row"><button type="button" class="pri" id="sv">${existing?"Save changes":"Finish workout"}</button><button type="button" id="cx">Cancel</button>${existing?'<button type="button" class="dng" id="wdel">Delete</button>':""}</div>`);
  let restInterval=null;
  const stopRest=()=>{if(restInterval)clearInterval(restInterval);restInterval=null};
  setOnSheetClose(stopRest);
  const startRest=seconds=>{stopRest();let left=seconds;const out=$("#rest-clock");const tick=()=>{if(out)out.textContent="Rest: "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0");if(left<=0){stopRest();if(out)out.textContent="Rest complete"}left--};tick();restInterval=setInterval(tick,1000)};
  const box=$("#wk");
  const grab=()=>box.querySelectorAll("[data-i]").forEach(c=>{const e=model[+c.dataset.i];c.querySelectorAll("[data-f]").forEach(el=>{const f=el.dataset.f;if(f==="n"||f==="note")e[f]=el.value;else e.sets[+el.dataset.j][f]=el.value})});
  const updateVolume=()=>{const el=$("#wvolume");if(el)el.textContent="Volume: "+sessionVolume(model).toLocaleString("en-AU",{maximumFractionDigits:2})+" kg"};
  const draw=()=>{box.innerHTML=model.map((e,i)=>{
    const bests=prLine(e.n,4);
    return `<div class="grp" data-i="${i}"><label>Exercise<input data-f="n" list="exl" value="${esc(e.n)}"></label>
    ${e.plan?`<p class="mute">Routine note: ${esc(e.plan)}</p>`:""}${bests?`<p class="mute">Bests: ${bests}</p>`:""}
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
  $("#wkw").onchange=e=>{D.settings.wakeMin=+e.target.value;save();wakeSet(e.target.value)};
  wakeSet(mins);
  $("#cx").onclick=tryClose;
  $("#sv").onclick=()=>{
    grab();
    const ents=model.filter(e=>e.n.trim()).map(e=>({n:e.n.trim(),note:e.note.trim(),sets:e.sets.filter(s=>+s.r||+s.w).map(s=>({r:s.r,w:s.w}))})).filter(e=>e.sets.length);
    if(!ents.length)return toast("Add reps or weight for at least one set");
    const t=new Date().toISOString(),wdate=$("#wd").value||today();
    if(existing)Object.assign(existing,{exercise:title,date:wdate,notes:$("#wn").value.trim(),session:ents,sets:ents.reduce((a,e)=>a+e.sets.length,0),updated_at:t});else D.workouts.push({id:crypto.randomUUID(),...S.workouts.init(),exercise:title,date:wdate,routine:x.id,notes:$("#wn").value.trim(),session:ents,sets:ents.reduce((a,e)=>a+e.sets.length,0),created_at:t,updated_at:t});
    invalidateSets();save();closeSheet();render();toast(existing?"Workout updated":"Workout saved to your fitness log");
  };
  if(existing)$("#wdel").onclick=async()=>{if(await ask("Delete this workout entry?")){const before=snapshotDelete("workouts",existing.id);if(deleteEntity("workouts",existing.id)){pushUndo(before);save();closeSheet();render();toast("Workout deleted",1)}}};
}
const trendWeeks=end=>{const current=weekStart(end);return Array.from({length:4},(_,i)=>add(current,-21+i*7))};
const trendLabel=start=>pd(start).toLocaleDateString("en-AU",{day:"numeric",month:"short"});
const reviewTrendData=(tasks,habits,weeks)=>weeks.map(start=>{
  const end=add(start,6),days=Array.from({length:7},(_,i)=>add(start,i));
  const rates=days.map(day=>{
    const due=habits.filter(h=>{
      if((h.rest||[]).includes(day))return false;
      if(isDaily(h)||habitScheduledOn(h,day))return true;
      const unscheduled=!(h.days||[]).length&&!String(h.mdays||"").split(/\D+/).map(Number).filter(Boolean).length;
      return unscheduled;
    });
    return due.length?due.filter(h=>(h.log||[]).includes(day)).length/due.length:null;
  }).filter(x=>x!==null);
  return{start,label:trendLabel(start),tasks:tasks.filter(k=>k.doneOn&&k.doneOn>=start&&k.doneOn<=end).length,habits:rates.length?Math.round(rates.reduce((sum,x)=>sum+x,0)/rates.length*100):0};
});
const exerciseTrendData=(sets,name,weeks)=>weeks.map(start=>{
  const end=add(start,6),entries=(sets||[]).filter(s=>s.n===name&&s.d>=start&&s.d<=end);
  const volume=entries.reduce((sum,s)=>(sum+(+s.r||0)*(+s.w||0)),0),e1rm=entries.reduce((best,s)=>Math.max(best,(+s.w||0)*(1+(+s.r||0)/30)),0);
  return{start,label:trendLabel(start),volume:Math.round(volume*100)/100,e1rm:Math.round(e1rm*10)/10};
});
const trendSVG=(label,rows,key,format)=>{
  const max=Math.max(1,...rows.map(x=>+x[key]||0));
  const bars=rows.map((r,i)=>{
    const value=+r[key]||0,height=value?Math.max(2,Math.round(value/max*40)):0,x=8+i*68,y=60-height;
    return`<rect class="trend-bar" x="${x}" y="${y}" width="44" height="${height}" rx="3"><title>${esc(r.label)}: ${esc(format(value))}</title></rect><text class="trend-value" x="${x+22}" y="${Math.max(9,y-4)}" text-anchor="middle">${esc(format(value))}</text><text class="trend-label" x="${x+22}" y="76" text-anchor="middle">${esc(r.label)}</text>`;
  }).join("");
  return`<figure class="trend"><figcaption>${esc(label)}</figcaption><svg viewBox="0 0 280 82" role="img" aria-label="${esc(label)}"><line class="trend-base" x1="4" y1="61" x2="276" y2="61"/>${bars}</svg></figure>`;
};
const reviewTrends=t=>{
  const rows=reviewTrendData(D.tasks,D.habits,trendWeeks(t));
  return`<div class="trend-grid">${trendSVG("Tasks completed",rows,"tasks",String)}${trendSVG("Average daily habit completion",rows,"habits",x=>x+"%")}</div>`;
};
const exerciseTrends=n=>{
  const rows=exerciseTrendData(allSets(),n,trendWeeks(today()));
  return`<div class="trend-grid">${trendSVG("Volume",rows,"volume",x=>x+" kg")}${trendSVG("Estimated 1RM",rows,"e1rm",x=>x+" kg")}</div>`;
};

function exerciseSheet(n){
  const m=prsOf(n),ks=Object.keys(m).map(Number).sort((a,b)=>a-b),by={};
  allSets().filter(s=>s.n===n).forEach(s=>(by[s.d]=by[s.d]||[]).push(s));
  sheet(`<h2>${esc(n)}</h2>${sec("4-week trends",exerciseTrends(n))}<h3>Heaviest weight at each rep count</h3>
    ${ks.map(q=>`<div class="it"><div class="tx"><b>${q} rep${q==1?"":"s"}: ${m[q].w} kg</b><small>${fmt(m[q].d)}</small></div></div>`).join("")||`<p class="mute">Nothing logged yet.</p>`}
    <h3>History</h3>${Object.keys(by).sort().reverse().map(d=>`<div class="it"><div class="tx"><b>${fmt(d)}</b><small>${by[d].map(s=>s.r+" × "+s.w+" kg").join(" · ")}</small></div></div>`).join("")}
    <div class="row"><button type="button" id="cx">Close</button></div>`);
  $("#cx").onclick=closeSheet;
}
const reviewView=()=>{
  const t=today(),open=D.tasks.filter(live),ib=open.filter(isInbox),ov=open.filter(k=>k.due&&k.due<t),
    old=open.filter(k=>!isInbox(k)&&Date.now()-new Date(k.updated_at||k.created_at)>14*864e5),
    ac=D.projects.filter(x=>x.status==="Active"),pk=D.projects.filter(x=>x.status==="Parking lot");
  const trio=k=>`<div class="it">${editButton("tasks",k.id,`<span class="tx"><b>${esc(k.title)}</b></span>`)}<button type="button" class="sm" data-a="tog" data-id="${k.id}">Done</button><button type="button" class="sm" data-a="snooze" data-id="${k.id}">+1w</button>${[["do","Do"],["park","Park"],["drop","Drop"]].map(([v,l])=>`<button type="button" class="sm" data-a="tstale" data-id="${k.id}" data-v="${v}">${l}</button>`).join("")}</div>`;
  const none=`<p class="mute">Nothing here.</p>`;
  return `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">Back</button><h1>Weekly review</h1></div>`+
    sec("4-week trends",reviewTrends(t))+
    sec("Inbox ("+ib.length+")",ib.map(trio).join("")||none)+sec("Overdue ("+ov.length+")",ov.map(trio).join("")||none)+
    sec("Untouched for 14 days ("+old.length+")",old.map(trio).join("")||none)+
    sec("Active projects ("+ac.length+" of "+WIP+")",ac.map(x=>item("projects",x)).join("")||none)+
    sec("Parking lot ("+pk.length+")",pk.map(x=>`<div class="it"><div class="tx"><b>${esc(S.projects.ti(x))}</b></div><button type="button" class="sm" data-a="pact" data-id="${x.id}">Activate</button></div>`).join("")||none)+
    sec("Habits missed",D.habits.filter(h=>!(h.log||[]).includes(t)&&!isDaily(h)&&habDue(h).late).map(habitCard).join("")||none);
};
const routinesView=()=>{
  const sets=allSets(),prByName=new Map();sets.forEach(s=>{const m=prByName.get(s.n)||{};if(!m[s.r]||s.w>m[s.r].w)m[s.r]={w:s.w,d:s.d};prByName.set(s.n,m)});
  const names=[...prByName.keys()].sort();
  return `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">Back</button><h1>Fitness routines</h1><button type="button" class="sm" data-a="rt">New</button></div>`+
    ((D.routines||[]).map(x=>{const l=D.workouts.filter(w=>w.routine===x.id).sort((a,b)=>b.date.localeCompare(a.date))[0];return `<section class="grp"><h3>${esc(x.title)}</h3><p class="mute">${x.ex.length} exercises${l?", last done "+fmt(l.date):""}</p><div class="row mb-8"><button type="button" class="pri" data-a="rt" data-id="${x.id}" data-run="1">Start</button><button type="button" data-a="rt" data-id="${x.id}">Edit</button></div></section>`}).join("")||`<div class="empty-box"><p>No fitness routines yet. Tap New to build one.</p></div>`)+
    `<div class="row my-10"><button type="button" data-a="sub" data-k="workouts">Open fitness log</button></div>`+
    sec("Personal bests",names.map(n=>{const m=prByName.get(n)||{},ks=Object.keys(m).map(Number).sort((a,b)=>a-b);return `<button type="button" class="it" data-a="exh" data-n="${esc(n)}"><span class="tx"><b>${esc(n)}</b><small>${esc(ks.slice(0,3).map(q=>q+" × "+m[q].w+" kg").join(" · "))}</small></span></button>`}).join(""));
};

const dayFlowCard=(x,t)=>{
  const body=`<span class="tx"><b>${esc(x.time)} · ${esc(x.label)}</b><small>${esc(x.kind)}</small></span>`,open=editButton(x.type,x.id,body);
  if(x.type==="events"||x.type==="people")return`<div class="it day-flow-item">${open}</div>`;
  const done=x.type==="habits"?(x.record.log||[]).includes(t):!!x.record.done,action=x.type==="habits"?"hab":"tog";
  return`<div class="it day-flow-item ${done?"done":""}"><button type="button" class="ck ${done?"on":""}" data-a="${action}" data-id="${esc(x.id)}"${x.priority?` data-p="${esc(x.priority)}"`:""} aria-label="Mark ${esc(x.label)} ${done?"not done":"done"}"></button>${open}</div>`;
};
const dayFlow=(t,ev,open)=>{
  const rows=[
    ...ev.filter(e=>!e.time).map(e=>({id:e.id,type:e._t||"events",time:"All day",label:e.title,kind:e.kind||"Event",order:0,record:e})),
    ...open.filter(k=>k.due===t).map(k=>({id:k.id,type:"tasks",time:"Due today",label:k.title,kind:"Task",order:1,record:k,priority:normPrio(k.priority)})),
    ...ev.filter(e=>e.time).map(e=>({id:e.id,type:e._t||"events",time:e.time,label:e.title,kind:e.kind||"Event",order:2,record:e})),
    ...D.habits.filter(h=>onHome(h)).map(h=>({id:h.id,type:"habits",time:({Morning:"08:00",Afternoon:"14:00",Evening:"19:00",Anytime:"12:00"})[h.group||"Anytime"],label:h.title,kind:"Habit",order:2,record:h})),
  ].sort((a,b)=>a.order-b.order||a.time.localeCompare(b.time)||a.label.localeCompare(b.label));
  return sec("Day Flow",rows.map(x=>dayFlowCard(x,t)).join("")||'<p class="mute">No events, tasks, or habits for today.</p>');
};

const taskFilterMatch=(k,tk,t,includeCompleted=false)=>{
  const candidate=includeCompleted?{...k,done:false}:k;
  if(tk==="inbox")return isInbox(candidate);
  if(tk==="parked")return(includeCompleted||!k.done)&&!k.dropped&&(k.parked||!live({...candidate,parked:false}));
  if(tk==="dropped")return!!k.dropped;
  if(!live(candidate))return false;
  if(tk==="overdue")return!!(k.due&&k.due<t);
  if(tk==="today")return k.due===t||!!(k.showFromStart&&k.start&&k.start<=t);
  if(tk.startsWith("p:"))return k.project===tk.slice(2);
  if(tk.startsWith("l:"))return(k.places||[]).includes(tk.slice(2));
  return false;
};
const taskViewTasks=()=>{
  const t=today(),allOpen=D.tasks.filter(live);let list=allOpen;
  if(taskFilt.length){
    const seen=new Set(),out=[];
    taskFilt.forEach(tk=>D.tasks.filter(k=>taskFilterMatch(k,tk,t)).forEach(k=>{if(!seen.has(k.id)){seen.add(k.id);out.push(k)}}));
    list=out;
  }
  return{allOpen,list};
};
const currentTaskExportList=()=>{
  const t=today(),{list}=taskViewTasks(),q=taskQ.trim().toLowerCase(),idx=q?viewIndexes():null,matches=k=>!q||taskSearchText(k,idx).includes(q);
  const visible=list.filter(matches),completed=D.tasks.filter(k=>k.done&&matches(k)&&(!taskFilt.length||taskFilt.some(tk=>taskFilterMatch(k,tk,t,true)))),seen=new Set();
  return[...sortTasks(visible,D.settings.taskSort||"Priority"),...completed].filter(k=>{const key=k.id||k;if(seen.has(key))return false;seen.add(key);return true});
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
            <button type="button" class="chip" data-a="dtype" data-d="${t}">${dt.t}${dt.why?", "+esc(dt.why):""}</button>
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
    <div class="row calendar-overlay-row"><button type="button" class="chip ${calOverlay?"pri":""}" data-a="caloverlay" aria-pressed="${calOverlay}">Show scheduled habits &amp; future repeats</button></div>
    <div class="grid">${g}</div>
    <h3>${dname(sel)}</h3>
    <p class="calendar-day-type"><button type="button" class="chip" data-a="dtype" data-d="${sel}">${selectedDay.t}${selectedDay.why?", "+esc(selectedDay.why):""}</button></p>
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
        return `<details class="grp" data-g="${esc(key)}" ${taskFilt.length||openG.has(key)?"open":""}><summary><span>${g.t}</span><span>${g.items.length}</span></summary>${g.items.map(taskCard).join("")}</details>`;
      }).join("");
    return hd("Tasks","tasks")+
      `<input id="qa" class="full-width" placeholder="Add a task: #tag !priority @date +Project" enterkeyhint="done">`+
      `<div id="qapreview" class="quick-preview" aria-live="polite">${quickPreview("")}</div>`+
      `<div class="row my-10">${["Any","Quick win","Low energy","Deep focus"].map(v=>`<button type="button" class="sm ${v===en?"pri":""}" data-a="ten" data-v="${v}">${v}</button>`).join("")}</div>`+
      (calm?sec("Now (up to 3)",next.map(taskCard).join("")||`<p class="mute">Nothing flagged for this energy. Switch "Do next" on for a task, or check the Inbox.</p>`):"")+
      (stale.length?sec("Untouched for 14 days",stale.map(k=>`<div class="it"><div class="tx"><b>${esc(k.title)}</b></div>${[["do","Do"],["park","Park"],["drop","Drop"]].map(([v,l])=>`<button type="button" class="sm" data-a="tstale" data-id="${k.id}" data-v="${v}">${l}</button>`).join("")}</div>`).join("")):"")+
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
    const g0=st.g===undefined?(gOpts.some(f=>f.k===DEFG[sub])?DEFG[sub]:""):st.g,gk=g0==="none"?"":g0;
    const row=r=>sub==="recipes"?recipeCard(r):item(sub,r,sub==="projects"||sub==="groups"?`<span class="ic collection-icon" style="--c:${r.color||"var(--acc)"}">${sub==="projects"?"📁":"👥"}</span>`:"");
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

const searchGroupOpen=new WeakMap(),searchToggleCounts=new WeakMap();
const setSearchGroupOpen=(group,open)=>{
  if(group.open===open)return;
  searchToggleCounts.set(group,(searchToggleCounts.get(group)||0)+1);
  group.open=open;
};
function syncGroupOpen(target){
  const pending=searchToggleCounts.get(target)||0;
  if(pending){if(pending===1)searchToggleCounts.delete(target);else searchToggleCounts.set(target,pending-1);return}
  const g=target.dataset?.g;if(g)target.open?openG.add(g):openG.delete(g);
}
function filterCards(root,q,sel){
  const cards=[...root.querySelectorAll(sel)];
  cards.forEach(card=>{card.hidden=!!q&&!((card.dataset.search||card.textContent).toLowerCase().includes(q))});
  root.querySelectorAll("details.grp").forEach(group=>{
    const rows=[...group.querySelectorAll(":scope > "+sel)],match=rows.some(row=>!row.hidden);
    if(rows.length)group.hidden=!!q&&!match;
    if(q&&match&&!group.hidden){
      if(!searchGroupOpen.has(group)){
        const key=group.dataset.g;
        searchGroupOpen.set(group,{open:group.open,listed:key?openG.has(key):false});
      }
      setSearchGroupOpen(group,true);
    }else if(!q&&searchGroupOpen.has(group)){
      const state=searchGroupOpen.get(group),key=group.dataset.g;
      setSearchGroupOpen(group,state.open);searchGroupOpen.delete(group);
      if(key){if(state.listed)openG.add(key);else openG.delete(key)}
    }
  });
  const visible=cards.filter(card=>!card.hidden&&!card.closest("details.grp[hidden]")).length,empty=root.querySelector("[data-search-empty]");
  if(empty)empty.hidden=!q||visible>0;
  return visible;
}
function filterRenderedSearch(input,selector){
  const q=(input.value||"").trim().toLowerCase(),root=$(selector);if(!root)return;
  filterCards(root,q,'.it[data-search]');
  const completed=root.querySelector('#task-completed');
  if(completed){const rows=[...completed.querySelectorAll('.it[data-search]')],shown=rows.filter(x=>!x.hidden).length;completed.hidden=!!q&&!shown;const count=completed.querySelector('summary span:last-child');if(count)count.textContent=shown;}
}
let renderTab=null,renderSub=null;
const focusKeys=["a","id","i","n","type","k","v","d","t","set","tfv","lvf","tv","clAdd"];
const FOCUSABLE='button,input,select,textarea,summary,a[href],[role="checkbox"],[tabindex="0"]';
function captureFocus(m){
  const el=document.activeElement;if(!el||!m.contains(el))return null;
  const keys=focusKeys.filter(k=>el.dataset[k]!=null).map(k=>[k,el.dataset[k]]),card=el.closest(".it[data-id]");
  if(!keys.length&&!card)return null;
  return{keys,cardId:card?.dataset.id||null,cardType:card?.dataset.type||null,cardIndex:card?[...m.querySelectorAll(".it")].indexOf(card):-1};
}
function restoreFocus(m,state){
  if(!state)return;
  let el=state.keys.length?[...m.querySelectorAll(FOCUSABLE)].find(x=>state.keys.every(([k,v])=>x.dataset[k]===v)):null;
  if(!el&&state.cardId){
    const card=[...m.querySelectorAll(".it[data-id]")].find(x=>x.dataset.id===state.cardId&&(!state.cardType||x.dataset.type===state.cardType));
    el=card?.querySelector("button,[role='checkbox'],[tabindex='0']")||card;
  }
  if(!el&&state.cardIndex>=0){const cards=[...m.querySelectorAll(".it")],card=cards[Math.min(state.cardIndex,cards.length-1)];el=card?.querySelector("button,[role='checkbox'],[tabindex='0']")||card}
  if(el){if(!el.matches("button,input,select,textarea,[tabindex='0']"))el.tabIndex=0;el.focus({preventScroll:true})}
}
function render(){
  const m=$("#main"),nav=$("#nav"),st=m.scrollTop,same=renderTab===tab&&renderSub===sub,focus=captureFocus(m),navFocus=captureFocus(nav);
  renderNav();restoreFocus(nav,navFocus);
  renderTab=tab;renderSub=sub;
  document.title="Perkylate · "+tab[0].toUpperCase()+tab.slice(1);
  m.dataset.tab=tab;m.dataset.sub=sub||"";
  renderIndexes=buildViewIndexes();
  try{m.innerHTML=views[tab]()}finally{renderIndexes=null}
  if($("#storage-estimate")&&navigator.storage?.estimate)navigator.storage.estimate().then(x=>{const e=$("#storage-estimate");if(e){const used=x.usage||0,quota=x.quota||0;e.textContent="Device storage: "+(used/1048576).toFixed(1)+" MB used of "+(quota/1048576).toFixed(0)+" MB available (browser estimate)."}}).catch(e=>console.warn("Storage estimate unavailable.",e));
  if(tab==="cal"){
    const k=[...m.children],gi=k.map(e=>e.matches(".grid")).lastIndexOf(true);
    if(gi>=0){const w=document.createElement("div"),L=document.createElement("div"),R=document.createElement("div");w.className="cal2";L.className="colL";R.className="colR";L.append(...k.slice(0,gi+1));R.append(...k.slice(gi+1));w.append(L,R);m.append(w)}
  }
  if(same){m.scrollTop=st;restoreFocus(m,focus)}
  const tq=$("#tq");
  if(tq){tq.addEventListener("input",e=>{setTaskQ(e.target.value);filterRenderedSearch(e.target,"#task-results")});filterRenderedSearch(tq,"#task-results")}
  const qa=$("#qa");
  if(qa){const preview=()=>{$("#qapreview").innerHTML=quickPreview(qa.value)};qa.addEventListener("input",preview);preview()}
  const lq=$("#lq");
  if(lq){const apply=()=>filterCards($("#main"),listQ.trim().toLowerCase(),'.it[data-search]');lq.addEventListener("input",e=>{listQ=e.target.value;apply()});apply()}
  const imp=$("#impf");
  if(imp)imp.onchange=e=>readBackupFile(e.target,result=>{
    if($("#bk"))$("#bk").value=result;
    A.restore();
  });
}


/* ---------------- GLOBAL SEARCH ---------------- */
const globalSearchText=(t,r)=>{
  const title=t==="routines"?r.title:S[t].ti(r),summary=t==="routines"?(r.ex||[]).map(x=>x.n).join(" "):S[t].su(r);
  const contacts=(Array.isArray(r.contacts)?r.contacts:[]).map(c=>[c?.label,c?.value].filter(Boolean).join(" ")).join(" ");
  const quotes=t==="people"?(Array.isArray(r.quotes)?r.quotes:[]).map(q=>[q?.text,q?.context].filter(Boolean).join(" ")).join(" "):"";
  return [title,summary,r.nickname,r.notes,r.body,(r.ingr||[]).map(x=>x.t).join(" "),(r.checklist||[]).map(x=>x.t).join(" "),parseTags(r.tags).join(" "),contacts,quotes].filter(Boolean).join(" ").toLowerCase();
};
function globalSearch(){
  sheet(`<h2>Search Perkylate</h2><div class="sbox"><span class="sic">${PX.search(15)}</span><input id="gsq" type="search" placeholder="Tasks, events, people, nicknames, recipes…"></div><div id="gsr"><p class="mute">Start typing to search across everything.</p></div><div class="row"><button type="button" id="cn">Close</button></div>`,"search");
  $("#cn").onclick=closeSheet;
  const run=()=>{
    const q=$("#gsq").value.trim().toLowerCase(),out=$("#gsr");
    if(!q){out.innerHTML=`<p class="mute">Start typing to search across everything.</p>`;return}
    const types=["tasks","events","people","projects","areas","groups","habits","notes","recipes","places","workouts","routines"],hits=[];
    types.forEach(t=>D[t].forEach(r=>{
      if(globalSearchText(t,r).includes(q))hits.push({t,r});
    }));
    out.innerHTML=hits.length?hits.slice(0,25).map(({t,r})=>`<button type="button" class="it" data-gt="${t}" data-gi="${r.id}"><span class="tx"><b>${esc(t==="routines"?r.title:S[t].ti(r))}</b><small>${t==="routines"?"Fitness routine":S[t].l} · ${esc(t==="routines"?(r.ex||[]).map(x=>x.n).join(", "):S[t].su(r))}</small></span></button>`).join(""):`<p class="mute">No matches for “${esc(q)}”.</p>`;
    out.querySelectorAll("[data-gt]").forEach(x=>x.onclick=()=>x.dataset.gt==="routines"?routineSheet(x.dataset.gi):openEntity(x.dataset.gt,x.dataset.gi));
  };
  $("#gsq").addEventListener("input",run);
  setTimeout(()=>$("#gsq").focus(),60);
}


/* ---------------- QUICK CAPTURE & ACTIONS ---------------- */
let qk="Note",qp="Important";
const addRecord=(type,o)=>{const n=new Date().toISOString();D[type].push({id:crypto.randomUUID(),created_at:n,updated_at:n,...o});save()};
const quickPreview=(value,kind="Task")=>{
  const options=kind==="Event"?{tokens:["tags","date"]}:kind==="Note"?{tokens:["tags"]}:{};
  const parsed=parseQuickInput(value,D.projects,today(),options),pills=[
    ...parsed.tags.map(x=>"#"+x),
    ...(parsed.priority?["!"+parsed.priority.toLowerCase()]:[]),
    ...(parsed.date?["@"+parsed.date]:[]),
    ...(parsed.project?["+"+parsed.projectTitle]:[]),
  ],hint=kind==="Note"?"Try #tag":kind==="Event"?"Try #tag @tomorrow":"Try #tag !important @tomorrow +Project";
  return pills.length?`<div class="mchips">${pills.map(x=>`<span class="pill tag">${esc(x)}</span>`).join("")}</div>`:`<span class="mute">${hint}</span>`;
};
const addCapturedRecord=(kind,value,priority)=>{
  const text=String(value??"").trim();if(!text)return false;
  const options=kind==="Event"?{tokens:["tags","date"]}:kind==="Note"?{tokens:["tags"]}:{};
  const parsed=parseQuickInput(text,D.projects,today(),options);
  if(kind==="Note"){addRecord("notes",{body:text,status:"Unprocessed",pinned:"No",tags:parsed.tags});return true}
  if(!parsed.title)return false;
  if(kind==="Task")addRecord("tasks",{title:parsed.title,done:false,priority:parsed.priority||priority,due:parsed.date,project:parsed.project,tags:parsed.tags,people:[],showFromStart:false});
  else addRecord("events",{title:parsed.title,kind:"Event",date:parsed.date||today(),repeat:"None",people:[],tags:parsed.tags});
  return true;
};
function capture(){qk="Note";qp=D.settings.defPrio||"Important";
  sheet(`<h2>⚡ Quick capture</h2>
    <div class="row" role="group" aria-label="Capture type"><button type="button" class="sm pri" data-q="Note">Note</button><button type="button" class="sm" data-q="Task">Task</button><button type="button" class="sm" data-q="Event">Event</button></div>
    <textarea id="qx" rows="3" placeholder="What is on your mind?"></textarea>
    <div id="qxpreview" class="quick-preview" aria-live="polite">${quickPreview("",qk)}</div>
    <div id="qpbox" ${qk==="Task"?"":"hidden"}>
      <div class="pgrid" role="group" aria-label="Task priority">${PRIO_LIST.map(p=>`<button type="button" class="pbtn ${qp===p?"on":""}" data-pv="${p}" aria-pressed="${qp===p}">${p}</button>`).join("")}</div>
    </div>
    <p class="mute" id="qh"></p>
    <div class="row"><button type="button" class="pri" id="qs">Save</button><button type="button" id="cn">Cancel</button></div>`,"cap");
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
  $("#qs").onclick=()=>{
    const v=$("#qx").value.trim();if(!v)return toast("Type something first");
    if(!addCapturedRecord(qk,v,qp))return toast("Add a title as well as tokens");
    burstEl($("#qs"),["#5b4bdb","#8f5cf0","#ffe57f"],14);
    closeSheet();render();toast("Saved as "+qk.toLowerCase());
  };
  setTimeout(()=>$("#qx").focus(),60);
}

function dayEdit(s){
  const t=dayType(s);
  sheet(`<h2>${dname(s)}</h2><p class="mute">Currently ${t.t.toLowerCase()}${t.why?" ("+esc(t.why)+")":""}.</p><label>Day type<select id="dt"><option value="">Automatic</option>${DT.map(o=>`<option ${D.days[s]===o?"selected":""}>${o}</option>`).join("")}</select></label><div class="row"><button type="button" class="pri" id="sv">Save</button><button type="button" id="cn">Cancel</button></div>`,"day");
  $("#cn").onclick=tryClose;
  $("#sv").onclick=()=>{
    const v=$("#dt").value;
    if(v&&!DT.includes(v))return toast("Choose a valid day type");
    if(v===(D.days[s]||"")){closeSheet();return}
    return runUndoableAction(()=>{
      if(v)D.days[s]=v;else delete D.days[s];
      save();closeSheet();render();
      return v?"Day type updated":"Day override cleared";
    },"days","Day type updated");
  };
}

const UNDO={tog:"Task updated",tunpark:"Task restored",hab:"Habit updated",hrest:"Rest day updated",tstale:"Task moved",achk:"Checklist updated",chk2task:"Checklist item converted to task",tchk:"Checklist updated",cladd:"Checklist item added",pact:"Project activated",snooze:"Task snoozed",groceries:"Ingredients added to Tasks"};
const UNDO_COLLECTIONS={tog:"tasks",tunpark:"tasks",tstale:"tasks",hab:"habits",hrest:"habits",achk:"areas",chk2task:"tasks",tchk:"tasks",cladd:"tasks",pact:"projects",snooze:"tasks",groceries:"tasks"};
const checklistIndex=value=>{
  if(!["string","number"].includes(typeof value))return-1;
  const index=Number(value);
  return Number.isSafeInteger(index)&&index>=0&&String(index)===String(value)?index:-1;
};

const backupPayload=()=>({app:"perkylate-mvp",schema_version:SCHEMA_VERSION,app_version:APP_VERSION,exported_at:new Date().toISOString(),data:D});
const downloadText=(content,type,filename)=>{
  const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
};
function exportSingleEventICS(eventId){
  const lines=buildSingleEventICS(eventId);
  if(!lines.includes("BEGIN:VEVENT"))return toast("No exportable event was found");
  downloadText(lines.join("\r\n")+"\r\n","text/calendar;charset=utf-8","perkylate-event.ics");toast("Event export downloaded");
}
function exportCalendarSheet(){
  const saved=D.settings.icsExport||{},kinds=Object.keys(EK).filter(k=>k!=="Birthday");
  const state={dateFrom:typeof saved.dateFrom==="string"?saved.dateFrom:"",dateTo:typeof saved.dateTo==="string"?saved.dateTo:"",kinds:Array.isArray(saved.kinds)?[...new Set(saved.kinds.filter(k=>kinds.includes(k)))]:[],includeBirthdays:saved.includeBirthdays!==false},summary=()=>state.kinds.length?state.kinds.join(", "):"All";
  sheet(`<h2>Export calendar</h2><p class="mute">Recurring events are filtered by their start date, not by occurrences in the selected range. Birthdays are controlled separately.</p><div class="lab"><label for="ics-from">From date</label><input type="date" id="ics-from" value="${esc(state.dateFrom)}"></div><div class="lab"><label for="ics-to">To date</label><input type="date" id="ics-to" value="${esc(state.dateTo)}"></div><div class="lab"><span class="lbl2" id="ics-kinds-label">Event types</span><details class="dd multi"><summary id="ics-kinds-summary" aria-labelledby="ics-kinds-label">${esc(summary())}</summary><div class="mchips ics-kinds"><button type="button" class="mchip ${state.kinds.length?"":"on"}" data-ics-kind="" data-tv="" aria-pressed="${!state.kinds.length}">All</button>${kinds.map(k=>`<button type="button" class="mchip ${state.kinds.includes(k)?"on":""}" data-ics-kind="${esc(k)}" data-tv="${esc(k)}" aria-pressed="${state.kinds.includes(k)}">${esc(k)}</button>`).join("")}</div></details></div><label><input type="checkbox" id="ics-birthdays" ${state.includeBirthdays?"checked":""}> Include birthdays</label><div class="row"><button type="button" class="pri" id="ics-download">Export .ics</button><button type="button" id="ics-cancel">Cancel</button></div>`,"ics-export");
  const sh=$(".sheet"),persist=()=>{
    D.settings.icsExport={dateFrom:state.dateFrom,dateTo:state.dateTo,kinds:[...state.kinds],includeBirthdays:state.includeBirthdays};
    save();delete sh.dataset.dirty;
  },syncKinds=()=>{
    sh.querySelectorAll("[data-ics-kind]").forEach(b=>{const value=b.dataset.icsKind,selected=value?state.kinds.includes(value):!state.kinds.length;b.classList.toggle("on",selected);b.setAttribute("aria-pressed",String(selected))});
    $("#ics-kinds-summary").textContent=summary();
  };
  sh.addEventListener("change",e=>{
    const target=e.target;
    if(target.id==="ics-from")state.dateFrom=target.value;
    else if(target.id==="ics-to")state.dateTo=target.value;
    else if(target.id==="ics-birthdays")state.includeBirthdays=target.checked;
    else return;
    persist();
  });
  sh.querySelectorAll("[data-ics-kind]").forEach(b=>b.onclick=()=>{
    const value=b.dataset.icsKind;
    if(value)state.kinds=state.kinds.includes(value)?state.kinds.filter(k=>k!==value):[...state.kinds,value];
    else state.kinds=[];
    persist();syncKinds();
  });
  $("#ics-cancel").onclick=tryClose;
  $("#ics-download").onclick=()=>{
    state.dateFrom=$("#ics-from").value;state.dateTo=$("#ics-to").value;state.includeBirthdays=$("#ics-birthdays").checked;
    if(state.dateFrom&&state.dateTo&&state.dateFrom>state.dateTo)return toast("From date must be on or before to date");
    persist();
    const lines=buildICSLines({dateFrom:state.dateFrom,dateTo:state.dateTo,kinds:[...state.kinds],includeBirthdays:state.includeBirthdays});
    if(!lines.includes("BEGIN:VEVENT"))return toast("No events match these filters");
    downloadText(lines.join("\r\n")+"\r\n","text/calendar;charset=utf-8","perkylate-calendar.ics");closeSheet();toast("Calendar export downloaded");
  };
}
function mergePreviewSheet(o){
  const diff=diffMerge(D,o),previewValue=value=>{
    const text=JSON.stringify(value);
    return text===undefined?String(value):text;
  },section=(title,items,showChanges=false)=>{
    const rows=items.slice(0,20).map(entry=>`<li><strong>${esc(entry.display)}</strong> <span class="mute">${esc(entry.collection)}</span>${showChanges?Object.entries(entry.changes||{}).map(([field,change])=>`<div class="mute">${esc(field)}: ${esc(previewValue(change.from))} → ${esc(previewValue(change.to))}</div>`).join(""):""}</li>`).join("");
    return `<section><h3>${title} (${items.length})</h3>${rows?`<ul>${rows}</ul>`:'<p class="mute">None</p>'}${items.length>20?`<p class="mute">…and ${items.length-20} more</p>`:""}</section>`;
  };
  sheet(`<h2>Preview merge</h2><p class="mute">Review the changes before merging this backup.</p>${section("Added",diff.added)}${section("Updated",diff.updated,true)}${section("Log Merged",diff.logMerged,true)}<p class="mute">${diff.unchanged.length} unchanged. Merge does not delete records.</p><div class="row"><button type="button" class="pri" id="sv">Confirm merge</button><button type="button" id="cn">Cancel</button></div>`,"merge-preview");
  const sheetEl=document.querySelector(".sheet");
  let confirming=false;
  $("#cn").onclick=closeSheet;
  $("#sv").onclick=async()=>{
    if(confirming)return;
    confirming=true;
    $("#sv").disabled=true;
    $("#cn").disabled=true;
    await saveBeforeImport();
    if(document.querySelector(".sheet")!==sheetEl)return;
    const r=mergeData(D,o);
    seed();applyTheme();save();closeSheet();render();toast("Merged: "+r.added+" added, "+r.updated+" updated");
  };
}


const A={
  ics:exportCalendarSheet,
  cap:capture,
  gsearch:globalSearch,
  dtype:d=>dayEdit(d.d),
  notes:()=>{tab="more";sub="notes";listQ="";render()},
  edit:d=>openEntity(d.type,d.id),
  new:d=>edit(d.type,null,d.date?{date:d.date}:d.due?{due:d.due}:null),
  tog:(d,el)=>{
    const k=D.tasks.find(x=>x.id===d.id);if(!k)return false;
    k.done=!k.done;k.updated_at=new Date().toISOString();k.doneOn=k.done?today():"";
    if(k.done)burstEl(el,[PRIO_INFO[normPrio(k.priority)].hex,"#ffe57f","#ffffff"],18);
    if(k.done&&k.repeat&&k.repeat!=="None"&&k.due&&!k.spawned){
      const n=nextDue(k.due,k.repeat);
      if(n){
        const off=k.start?Math.round((pd(k.due)-pd(k.start))/864e5):0,now=new Date().toISOString();
        const c=structuredClone(k);
        Object.assign(c,{id:crypto.randomUUID(),done:false,spawned:false,parentTask:"",due:n,start:k.start?add(n,-off):k.start,created_at:now,updated_at:now});
        (c.checklist||[]).forEach(x=>x.done=false);c.doneOn="";
        k.spawned=true;D.tasks.push(c);
        save();render();return "Repeats: next due "+fmt(n);
      }
    }
    save();render();return true;
  },
  hrest:d=>{const h=D.habits.find(x=>x.id===d.id),t=today();if(!h)return false;h.rest=h.rest||[];const i=h.rest.indexOf(t);i<0?h.rest.push(t):h.rest.splice(i,1);save();render();return true},
  pact:async(d,el,confirm=ask,snapshot=()=>{})=>{let x=D.projects.find(q=>q.id===d.id);if(!x)return false;const status=await checkProjectWip("Active",x.id,confirm,x.status);if(status===null)return false;x=D.projects.find(q=>q.id===d.id);if(!x||x.status===status)return false;snapshot();x.status=status;x.updated_at=new Date().toISOString();save();render();return status==="Active"?true:"Project moved to Parking lot"},
  hab:(d,el)=>{
    const h=D.habits.find(x=>x.id===d.id),t=today();if(!h)return false;
    let message=true;
    h.log=h.log||[];const i=h.log.indexOf(t);
    if(i<0){
      h.log.push(t);
      const st=habStreak(h);
      const big=[3,7,14,21,30,50,100].includes(st.cur);
      burstEl(el,big?["#f97316","#eab308","#22c55e","#3b82f6","#ec4899"]:["#1fa463","#5ef2a4","#ffe57f"],big?28:16);
      if(big)message=`🔥 ${st.cur}${st.unit} streak on ${h.title}!`;
    } else h.log.splice(i,1);
    h.updated_at=new Date().toISOString();
    save();render();return message;
  },
  hhist:d=>habHistSheet(d.id,today().slice(0,7)),
  day:d=>{sel=d.d;render()},
  gotoday:()=>{sel=today();cm=today().slice(0,7);render()},
  caloverlay:()=>{calOverlay=!calOverlay;render()},
  mo:d=>{const[y,m]=cm.split("-").map(Number),n=new Date(y,m-1+Number(d.n),1);cm=n.getFullYear()+"-"+p2(n.getMonth()+1);render()},
  sub:d=>{sub=d.k||null;listQ="";render();$("#main").scrollTop=0},
  rt:d=>routineSheet(d.id,d.run),
  achk:d=>{const x=D.areas.find(q=>q.id===d.id)?.checklist?.[+d.i];if(!x)return false;x.done=!x.done;save();render();return true},
  tcl:d=>{openC.has(d.id)?openC.delete(d.id):openC.add(d.id);render()},
  chk2task:d=>{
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
    save();render();return true;
  },
  tchk:d=>{
    const parent=D.tasks.find(q=>q.id===d.id);
    if(!parent||!Array.isArray(parent.checklist))return false;
    const index=checklistIndex(d.i),x=parent.checklist[index];
    if(index<0||!x)return false;
    x.done=!x.done;save();render();return true;
  },
  cladd:(d,el)=>{
    const k=D.tasks.find(x=>x.id===d?.id);
    if(!k)return false;
    const input=el?.closest?.(".cl")?.querySelector(".cl-add-input");
    if(!input)return false;
    const text=String(input.value??"").trim();
    if(!text||(k.checklist&&!Array.isArray(k.checklist)))return false;
    k.checklist=k.checklist||[];
    k.checklist.push({done:false,t:text});
    k.updated_at=new Date().toISOString();
    save();render();return true;
  },
  exh:d=>exerciseSheet(d.n),
  rscale:d=>{const current=recipeScale.get(d.id)||1,next=Math.max(.25,Math.min(8,Math.round((current+Number(d.v)*.25)*100)/100));recipeScale.set(d.id,next);render()},
  groceries:d=>{
    const r=D.recipes.find(x=>x.id===d.id);if(!r)return false;
    const items=recipeChecklist(r,recipeScale.get(r.id)||1);if(!items.length){toast("Add ingredients first");return false}
    const title="Groceries: "+r.title,now=new Date().toISOString();
    const task=D.tasks.find(k=>!k.done&&["groceries",title.toLowerCase()].includes(String(k.title||"").trim().toLowerCase()));
    if(task){
      task.checklist=task.checklist||[];
      const seen=new Set(task.checklist.map(x=>x.t)),additions=items.filter(x=>!seen.has(x.t));
      if(!additions.length){toast("Ingredients already added");return false}
      task.checklist.push(...additions);task.updated_at=now;
    }else D.tasks.push({id:crypto.randomUUID(),...S.tasks.init(),title,done:false,priority:D.settings.defPrio||"Important",tags:["groceries"],people:[],checklist:items,created_at:now,updated_at:now});
    save();render();return true;
  },
  ten:d=>{D.settings.energy=d.v;save();render()},
  snooze:d=>{const k=D.tasks.find(x=>x.id===d.id);if(!k)return false;const base=k.due||today();if(typeof base!=="string"||add(base,0)!==base){toast("Set a valid due date before snoozing");return false}k.due=add(base,7);k.updated_at=new Date().toISOString();save();render();return "Snoozed 1 week"},
  tstale:d=>{const k=D.tasks.find(x=>x.id===d.id);if(!k)return false;if(d.v==="do")k.next=true;else if(d.v==="park")k.parked=true;else k.dropped=true;k.updated_at=new Date().toISOString();save();render();return true},
  tunpark:d=>{const k=D.tasks.find(x=>x.id===d.id);if(!k||(!k.parked&&!k.dropped))return false;k.parked=false;k.dropped=false;k.updated_at=new Date().toISOString();save();render();return true},
  fitnesscsv:()=>{const sets=allSets();if(!sets.length)return toast("No fitness sets to export");downloadText(fitnessCSV(sets),"text/csv;charset=utf-8","perkylate-fitness-"+today()+".csv");toast("Fitness CSV downloaded")},
  recipesmd:()=>{if(!D.recipes.length)return toast("No recipes to export");downloadText(recipesMarkdown(D.recipes),"text/markdown;charset=utf-8","perkylate-recipes-"+today()+".md");toast("Recipes Markdown downloaded")},
  tasksmd:()=>{const tasks=currentTaskExportList();if(!tasks.length)return toast("No tasks match this filter");downloadText(tasksMarkdown(tasks),"text/markdown;charset=utf-8","perkylate-tasks-"+today()+".md");toast("Tasks Markdown downloaded")},
  dljson:()=>{
    const blob=new Blob([JSON.stringify(backupPayload(),null,2)],{type:"application/json"});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="perkylate-backup-"+today()+".json";a.click();D.settings.lastBackup=today();save();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
    toast("Backup file downloaded");
  },
  uljson:()=>$("#impf").click(),
  genbk:()=>{const b=$("#bk");b.value=JSON.stringify(backupPayload());toast("Text backup generated")},
  copy:()=>{const b=$("#bk");if(!b.value.trim())return toast("Generate or paste a backup first");navigator.clipboard.writeText(b.value).then(()=>toast("Backup copied"),()=>{b.select();toast("Select the text and copy it")})},
  restore:async()=>{
    let o;
    try{
      const parsed=JSON.parse($("#bk").value),importVersion=Number(parsed.schema_version??1);
      if(!Number.isInteger(importVersion)||importVersion<1)throw 0;
      if(importVersion>SCHEMA_VERSION)return toast("This backup is from a newer version of Perkylate and cannot be imported.");
      o=parsed.data||parsed;if(!o||typeof o!=="object"||!Array.isArray(o.events||[]))throw 0
    }
    catch{return toast("That text is not a valid backup")}
    const mode=await ask("This backup has "+cnt(o)+" items (tasks, habits, projects, events, notes and people) and you have "+cnt(D)+". How should it be imported? Merge keeps your data and adds or updates items from the backup. Replace swaps everything for the backup.",{ok:"Merge",alt:"Replace"});
    if(!mode)return;
    if(mode==="alt"){
      if(!await ask("Replace everything on this device? You have "+cnt(D)+" items and the backup has "+cnt(o)+". Anything that isn't in the backup will be lost.",{ok:"Continue"}))return;
      const w=await ask("Last check. Type REPLACE to swap all your data for the backup.",{input:true,ok:"Replace everything"});
      if(!w||w.trim().toUpperCase()!=="REPLACE")return toast("Nothing was changed");
      await saveBeforeImport();
      setD(fresh(o));clearUndo();setBAD(null);try{localStorage.removeItem(K+"-corrupt")}catch(e){console.warn("Could not clear corrupt backup marker",e)}
      seed();applyTheme();save();render();toast("Backup restored. Your previous data was kept as a safety copy.");
    }else mergePreviewSheet(o);
  },
  prev:async()=>{
    const o=await getBeforeImport();
    if(!o||typeof o!=="object")return toast("No earlier copy was found");
    if(!await ask("Restore the data you had before the last import? What is on this device now will be swapped out, and kept as a new safety copy.",{ok:"Restore"}))return;
    await saveBeforeImport();
    setD(fresh(o));clearUndo();seed();applyTheme();save();render();toast("Previous data restored");
  },
  wipe:async()=>{
    if(await ask("Delete all Perkylate data on this device? This cannot be undone.")){
      setD(fresh({}));clearUndo();setBAD(null);clearBeforeImport();try{localStorage.removeItem(K+"-corrupt")}catch(e){console.warn("Could not clear recovery data",e)}
      seed();applyTheme();save();render();toast("All data deleted");
    }
  }
};


const fabGo=async()=>{
  const sh=document.querySelector(".sheet");
  if(sh){if(sh.dataset.tag!=="cap"){if(await tryClose())capture()}else tryClose();return}
  fabMenu();
};
const goTab=t=>{tab=t;sub=null;listQ="";render();const m=document.querySelector("#main");if(m)m.scrollTop=0};


export { toggleListFilter, toggleListFilterTarget, msel, lvState, SW, swReset, swMake, fabMenu, setTaskQ, taskCard, groupTasks, groupOpenState, recipeCard, recipeSearchText, dataView, detailHeading, contactActions, contactFormValue, quoteFormValue, peopleQuoteItems, globalSearchText, dayFlow, quickPreview, buildWorkoutForm, reviewTrendData, exerciseTrendData, reviewTrends, exerciseTrends, reviewView, currentTaskExportList, views, captureFocus, restoreFocus, filterCards, syncGroupOpen, render, globalSearch, addRecord, addCapturedRecord, capture, UNDO, UNDO_COLLECTIONS, A, fabGo, goTab, currentSub, openEntity };
