import { $, esc, K, D, toast, today, fmt, PRIO_LIST, PRIO_INFO, normPrio, byText, parseTags, allTags, S, fresh, setD, WIP } from "./core.js";
import { BAD, setBAD, initialiseStorage, resumeSync, clearAllData } from "./state.js";
import { safeImageSrc } from "./entity-view.js";
import { persist } from "./persistence.js";

const DIALOG_FOCUSABLE='input:not([type="hidden"]):not([disabled]),textarea:not([disabled]),select:not([disabled]),button:not([disabled]),summary,a[href],[tabindex="0"]';
const LAYER={sheet:5,recovery:99,modal:100};
const modalOpened=()=>document.dispatchEvent?.(new Event("perkylater:modalopen"));
const logicalFocus=el=>el?.closest?.("#fabmenu")?$("#fab"):el;
const dialogFocusable=d=>[...d.querySelectorAll(DIALOG_FOCUSABLE)].filter(x=>!x.hidden&&x.offsetParent!==null);
const dialogZ=d=>Number(d.style?.zIndex)||(d.classList?.contains("sheet")?LAYER.sheet:0);
const stackDialog=(d,base)=>{
  const z=Math.max(base,...[...document.querySelectorAll("#askov,#rec,.sheet")].filter(x=>x!==d).map(x=>dialogZ(x)+1));
  d.style.zIndex=String(z);
};
const topDialog=()=>[...document.querySelectorAll("#askov,#rec,.sheet")].reduce((top,d)=>!top||dialogZ(d)>=dialogZ(top)?d:top,null);
function attachDialogTrap(dialogEl,onEscape){
  const keyHandler=e=>{
    if(topDialog()!==dialogEl)return;
    if(e.key==="Escape"){
      const dropdown=e.target?.closest?.("details.dd[open]");
      e.preventDefault();e.stopPropagation();
      if(dropdown){dropdown.open=false;const summary=dropdown.querySelector("summary");if(summary?.hasAttribute("aria-expanded"))summary.setAttribute("aria-expanded","false");summary?.focus({preventScroll:true});return}
      if(onEscape)onEscape();return;
    }
    if(e.key!=="Tab")return;
    const f=dialogFocusable(dialogEl);
    if(!f.length){e.preventDefault();e.stopPropagation();dialogEl.focus({preventScroll:true});return}
    const i=f.indexOf(document.activeElement);
    if(i===-1){e.preventDefault();e.stopPropagation();(e.shiftKey?f[f.length-1]:f[0]).focus();return}
    if(e.shiftKey&&i===0){e.preventDefault();e.stopPropagation();f[f.length-1].focus()}
    else if(!e.shiftKey&&i===f.length-1){e.preventDefault();e.stopPropagation();f[0].focus()}
  };
  document.addEventListener("keydown",keyHandler,true);
  return()=>document.removeEventListener("keydown",keyHandler,true);
}
function ask(msg,o={}){
  return new Promise(res=>{
    const d=document.createElement("div");
    d.id="askov";d.className="dialog-layer";d.setAttribute("role","alertdialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-label","Confirmation");d.tabIndex=-1;
    d.innerHTML=`<div class="grp ask-card"><p class="ask-message">${esc(msg)}</p>${o.input?`<input id="aq" class="ask-input">`:""}<div class="row"><button type="button" class="pri" id="ay">${o.ok||(/^(Delete|Replace)/.test(msg)?msg.split(" ")[0]:"OK")}</button>${o.alt?`<button type="button" id="aa">${o.alt}</button>`:""}<button type="button" id="an">Cancel</button></div></div>`;
    const previous=logicalFocus(document.activeElement);
    modalOpened();document.body.append(d);stackDialog(d,LAYER.modal);
    const q=d.querySelector("#aq");
    let detach=()=>{};
    const end=v=>{detach();d.remove();if(previous&&previous.isConnected)previous.focus({preventScroll:true});res(v)};
    detach=attachDialogTrap(d,()=>end(o.input?null:false));
    d.querySelector("#ay").onclick=()=>end(o.input?q.value:true);
    if(o.alt)d.querySelector("#aa").onclick=()=>end("alt");
    d.querySelector("#an").onclick=()=>end(o.input?null:false);
    if(q){q.setAttribute("aria-label",msg);q.focus();q.onkeydown=e=>{if(e.key==="Enter")d.querySelector("#ay").click()}}else d.querySelector("#ay").focus();
  });
}
function recovery(msg,raw,allowWipe=BAD!==null){
  if(document.getElementById("rec"))return;
  const corrupt=allowWipe;
  const b=document.createElement("div"),previous=logicalFocus(document.activeElement);
  b.id="rec";b.className="dialog-layer";b.tabIndex=-1;
  b.setAttribute("role","alertdialog");b.setAttribute("aria-modal","true");b.setAttribute("aria-labelledby","rec-title");b.setAttribute("aria-describedby","rec-message");
  b.innerHTML=`<h2 id="rec-title">Something went wrong</h2><p id="rec-message">${esc(msg)}</p><p>Your data is still on this device. Save a copy before doing anything else.</p><button type="button" class="recovery-action" id="rx">Save a backup file</button>${corrupt?`<button type="button" class="recovery-action" id="rk">Discard corrupt data and start fresh</button>`:""}<button type="button" class="recovery-action" id="rr">Reload</button><button type="button" class="recovery-action" id="rd">Dismiss</button>`;
  modalOpened();document.body.append(b);stackDialog(b,LAYER.recovery);
  let detach=()=>{};
  const close=()=>{detach();b.remove();if(previous&&previous.isConnected)previous.focus({preventScroll:true})};
  detach=attachDialogTrap(b,close);
  b.querySelector("#rx").onclick=()=>{const u=URL.createObjectURL(new Blob([raw??localStorage.getItem(K)??JSON.stringify(D)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="perkylater-recovery.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)};
  if(corrupt){
    const button=b.querySelector("#rk");
    button.onclick=async()=>{
      if(button.disabled)return false;
      button.disabled=true;
      if(!await ask("Discard all saved data and start fresh? This cannot be undone.",{ok:"Discard"})){button.disabled=false;return false}
      const controls=[...b.querySelectorAll("button")];controls.forEach(control=>control.disabled=true);
      let cleaned=false;
      try{cleaned=await clearAllData()}catch(e){console.warn("Could not verify data cleanup.",e)}
      if(!cleaned){controls.forEach(control=>control.disabled=false);toast("Some data could not be deleted or verified. Retry or save a backup before reloading.");return false}
      setBAD(null);setD(fresh({}));close();await initialiseStorage();return true;
    };
  }
  b.querySelector("#rr").onclick=()=>location.reload();
  b.querySelector("#rd").onclick=close;
  b.querySelector("#rd").focus({preventScroll:true});
}

/* ---------------- PIXEL ART SVG LIBRARY ---------------- */
const pxSvg=(w,h,body,sz=18,cls="")=>`<svg class="px ${cls}" width="${sz}" height="${Math.round(sz*h/w)}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
const PX={
  cup:(sz=40)=>pxSvg(16,16,`<g class="steam" fill="#fff"><rect x="5" y="1" width="1" height="2"/><rect x="6" y="0" width="1" height="1"/><rect x="9" y="1" width="1" height="2"/><rect x="10" y="0" width="1" height="1"/></g><rect x="3" y="5" width="8" height="7" fill="#fff"/><rect x="4" y="5" width="6" height="1" fill="#8b5a2b"/><rect x="4" y="6" width="1" height="4" fill="#d9d6ff"/><rect x="11" y="6" width="2" height="1" fill="#fff"/><rect x="12" y="7" width="1" height="2" fill="#fff"/><rect x="11" y="9" width="2" height="1" fill="#fff"/><rect x="2" y="12" width="10" height="1" fill="#ffe57f"/><rect x="4" y="13" width="6" height="1" fill="#d4b84e"/>`,sz),
  sun:(sz=24)=>pxSvg(12,12,`<rect x="4" y="4" width="4" height="4" fill="#ffe57f"/><rect x="5" y="5" width="2" height="2" fill="#fff7cc"/><rect x="5" y="1" width="2" height="2" fill="#ffe57f"/><rect x="5" y="9" width="2" height="2" fill="#ffe57f"/><rect x="1" y="5" width="2" height="2" fill="#ffe57f"/><rect x="9" y="5" width="2" height="2" fill="#ffe57f"/><rect x="2" y="2" width="1" height="1" fill="#ffe57f"/><rect x="9" y="2" width="1" height="1" fill="#ffe57f"/><rect x="2" y="9" width="1" height="1" fill="#ffe57f"/><rect x="9" y="9" width="1" height="1" fill="#ffe57f"/>`,sz,"sky-px"),
  moon:(sz=24)=>pxSvg(12,12,`<rect x="5" y="2" width="4" height="1" fill="#ffe57f"/><rect x="4" y="3" width="3" height="1" fill="#ffe57f"/><rect x="3" y="4" width="3" height="4" fill="#ffe57f"/><rect x="4" y="8" width="3" height="1" fill="#ffe57f"/><rect x="5" y="9" width="4" height="1" fill="#ffe57f"/><rect x="9" y="3" width="1" height="1" fill="#fff"/><rect x="10" y="6" width="1" height="1" fill="#fff"/><rect x="1" y="2" width="1" height="1" fill="#fff"/>`,sz,"sky-px"),
  home:(sz=22)=>pxSvg(16,16,`<path fill="currentColor" d="M7 2h2v1h2v1h2v2h1v1h-2v6H9V9H7v4H4V7H2V6h1V4h2V3h2z"/>`,sz),
  cal:(sz=22)=>pxSvg(16,16,`<path fill="currentColor" d="M4 2h2v2h4V2h2v2h2v10H2V4h2V2zm0 5v5h8V7H4zm1 1h2v2H5V8zm4 0h2v2H9V8z"/>`,sz),
  tasks:(sz=22)=>pxSvg(16,16,`<path fill="currentColor" d="M3 2h10v12H3V2zm2 2v8h6V4H5zm1 3h1v1h1V7h1V6h1v2H9v1H8v1H7V9H6V7z"/>`,sz),
  habits:(sz=22)=>pxSvg(16,16,`<path fill="currentColor" d="M8 1h1v2h1v1h1v2h1v4h-1v2H9v1H6v-1H4v-2H3V7h1V5h1v2h1V5h1V3h1V1zm-1 7v3h2V9H8V8H7z"/>`,sz),
  more:(sz=22)=>pxSvg(16,16,`<path fill="currentColor" d="M2 6h3v3H2zm5 0h3v3H7zm5 0h3v3h-3z"/>`,sz),
  plus:(sz=24)=>pxSvg(12,12,`<path fill="#fff" d="M5 1h2v4h4v2H7v4H5V7H1V5h4z"/>`,sz),
  bolt:(sz=24)=>pxSvg(12,12,`<path fill="#ffe57f" d="M6 1h3v2H8v2h3v2H9v1H8v1H7v1H6v1H4V9h1V7H2V5h2V3h2z"/>`,sz),
  flag:(sz=13)=>pxSvg(12,12,`<rect x="2" y="1" width="2" height="10" fill="currentColor"/><rect x="4" y="1" width="6" height="2" fill="currentColor"/><rect x="4" y="3" width="5" height="2" fill="currentColor"/><rect x="4" y="5" width="3" height="1" fill="currentColor"/>`,sz),
  flame:(sz=13,hot=false)=>pxSvg(12,12,`<path fill="${hot?"#f59e0b":"#f97316"}" d="M6 1h1v2h1v1h1v2h1v3H9v2H4V9H3V6h1V4h1v2h1V4h1V2H6z"/><path fill="${hot?"#fef08a":"#fde047"}" d="M5 6h2v3H5z"/>`,sz),
  hist:(sz=16)=>pxSvg(12,12,`<path fill="currentColor" d="M2 2h2V1h1v1h2V1h1v1h2v8H2V2zm1 3v4h6V5H3zm1 1h1v1H4V6zm2 0h1v1H6V6zm2 0h1v1H8V6z"/>`,sz),
  search:(sz=16)=>pxSvg(12,12,`<path fill="currentColor" d="M4 1h4v1h1v4H8v1H4V6H3V2h1V1zm1 1v4h2V2H5zm3 6h1v1h1v1h1v1H9v-1H8V9H7V8h1z"/>`,sz),
  empty:(sz=44)=>pxSvg(16,16,`<rect x="3" y="6" width="8" height="6" fill="var(--soft)"/><rect x="3" y="6" width="8" height="1" fill="var(--acc)"/><rect x="11" y="7" width="2" height="1" fill="var(--acc)"/><rect x="12" y="8" width="1" height="2" fill="var(--acc)"/><rect x="11" y="10" width="2" height="1" fill="var(--acc)"/><rect x="2" y="12" width="10" height="1" fill="var(--line)"/><rect x="5" y="3" width="1" height="1" fill="var(--mute)"/><rect x="8" y="2" width="1" height="1" fill="var(--mute)"/><rect x="11" y="4" width="1" height="1" fill="var(--acc)"/>`,sz)
};

/* ---------------- PIXEL PARTICLE BURST ENGINE ---------------- */
const FX={pts:[],raf:0};

let fxWidth=0,fxHeight=0;
const fxResize=()=>{fxWidth=0;fxHeight=0};

function sparkBurst(x,y,col,count=16){
  if(D.settings.fx==="Off"||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const c=$("#fx"),ctx=c.getContext("2d");
  if(!ctx)return;
  if(fxWidth!==innerWidth||fxHeight!==innerHeight){c.width=innerWidth*devicePixelRatio;c.height=innerHeight*devicePixelRatio;fxWidth=innerWidth;fxHeight=innerHeight;ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0)}
  const cols=Array.isArray(col)?col:[col,"#ffe57f","#ffffff"];
  for(let i=0;i<count;i++){
    const a=Math.random()*Math.PI*2,sp=1.8+Math.random()*4.4;
    FX.pts.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-2.2,sz:4+Math.floor(Math.random()*4),c:cols[i%cols.length],life:1,dec:.022+Math.random()*.018});
  }
  if(!FX.raf)FX.raf=requestAnimationFrame(fxLoop);
}
function fxLoop(){
  const c=$("#fx"),ctx=c.getContext("2d");
  ctx.clearRect(0,0,innerWidth,innerHeight);
  for(let i=FX.pts.length-1;i>=0;i--){
    const p=FX.pts[i];
    p.x+=p.vx;p.y+=p.vy;p.vy+=.18;p.vx*=.98;p.life-=p.dec;
    if(p.life<=0){FX.pts.splice(i,1);continue}
    ctx.globalAlpha=Math.max(0,p.life);
    ctx.fillStyle=p.c;
    ctx.fillRect(Math.round(p.x),Math.round(p.y),p.sz,p.sz);
  }
  ctx.globalAlpha=1;
  if(FX.pts.length)FX.raf=requestAnimationFrame(fxLoop);
  else FX.raf=0;
}
function burstEl(el,col,count=16){
  if(!el)return;
  const r=el.getBoundingClientRect();
  sparkBurst(r.left+r.width/2,r.top+r.height/2,col,count);
}


/* ---------------- FORM SHEET ENGINE ---------------- */
function field(f,v,isRequired=false){
  const id="f_"+f.k,label=f.l+(isRequired?' <span class="req" aria-hidden="true">*</span>':""),requirement=isRequired?`<small class="req field-requirement" id="${id}_req">Required</small>`:"",required=isRequired?" required":"",describedBy=isRequired?` aria-describedby="${id}_req"`:"";let val=v!=null?v:(typeof f.d==="function"?f.d():f.d);
  if(f.t==="prio"){
    const cur=normPrio(val);
    return `<div class="lab"><input type="hidden" id="${id}" value="${cur}"><fieldset class="pgrid" data-pgrid="${id}"><legend>${label}</legend>${PRIO_LIST.map(p=>`<button type="button" class="pbtn ${cur===p?"on":""}" data-pv="${p}" aria-pressed="${cur===p}"><span class="pdot"></span>${p}</button>`).join("")}</fieldset><div class="pdesc" id="${id}_d" data-p="${cur}">${esc(PRIO_INFO[cur].desc)}</div></div>`;
  }
  if(f.t==="ingr"){const du=val&&val.length?(val[val.length-1].u||""):"";return `<div class="lab"><span class="lbl" id="${id}_lbl">${label}</span><label>Default unit for new ingredients<select id="iu">${UNITS.map(u=>`<option value="${u}" ${u===du?"selected":""}>${u||"(count, e.g. 3 cans)"}</option>`).join("")}</select></label><div id="${id}" role="group" aria-labelledby="${id}_lbl">${(val||[]).map(m=>ingRow(m,du)).join("")}</div><button type="button" class="sm" data-act="add-ing">Add ingredient</button></div>`}
  if(f.t==="checks")return `<div class="lab"><span class="lbl" id="${id}_lbl">${label}</span><div id="${id}" data-cl="1" role="group" aria-labelledby="${id}_lbl">${(val||[]).map(msRow).join("")}</div><button type="button" class="sm" data-act="add-check">Add item</button></div>`;
  if(f.t==="contacts")return `<div class="lab"><span class="lbl" id="${id}_lbl">${label}</span><datalist id="contact-label-options">${["Personal","Work","Home","Mobile","City Office","Other"].map(x=>`<option value="${x}"></option>`).join("")}</datalist><div id="${id}" role="group" aria-labelledby="${id}_lbl">${(Array.isArray(val)?val:[]).map(m=>contactRow(m)).join("")}</div><button type="button" class="sm" data-act="add-contact">Add contact method</button></div>`;
  if(f.t==="quotes")return `<div class="lab"><span class="lbl" id="${id}_lbl">${label}</span><div id="${id}" role="group" aria-labelledby="${id}_lbl">${(Array.isArray(val)?val:[]).map(m=>quoteRow(m)).join("")}</div><button type="button" class="sm" data-act="add-quote">Add quote</button></div>`;
  if(f.t==="img"){
    const image=safeImageSrc(val);
    return `<div class="lab"><label for="${id}_file">${label}</label><input type="hidden" id="${id}" value="${esc(image)}"><img class="logo-preview" alt="" width="48" height="48" ${image?`src="${esc(image)}"`:"hidden"}><div class="row"><input type="file" id="${id}_file" accept="image/*" data-act="logo-file"><button type="button" class="sm" data-act="clear-logo" ${image?"":"hidden"}>Clear image</button></div></div>`;
  }
  if(f.t==="days")return `<fieldset class="lab"><legend>${label}</legend><div id="${id}" class="row">${[1,2,3,4,5,6,0].map(n=>`<label><input type="checkbox" value="${n}" ${(val||[]).includes(n)?"checked":""}> ${"Sun Mon Tue Wed Thu Fri Sat".split(" ")[n]}</label>`).join("")}</div></fieldset>`;
  if(f.t==="toggle"){
    const on=!!val;
    return `<div class="togrow"><div><span id="${id}_label">${label}</span><small>${HELP[f.k]||""}</small></div><button type="button" class="sw ${on?"on":""}" id="${id}" data-tog="${id}" role="switch" aria-labelledby="${id}_label" aria-checked="${on}"></button></div>`;
  }
  if(f.t==="tags"){
    const arr=parseTags(val),ex=allTags();
    return `<div class="lab"><label for="${id}">${label}</label><input id="${id}" type="text" placeholder="e.g. home, errands, deep-work" value="${esc(arr.join(", "))}">${ex.length?`<div class="mchips" data-tagpick="${id}">${ex.map(t=>`<button type="button" class="mchip ${arr.includes(t)?"on":""}" data-tv="${esc(t)}" aria-pressed="${arr.includes(t)}">#${esc(t)}</button>`).join("")}</div>`:""}</div>`;
  }
  if(f.t==="mref"||f.t==="mref+"){
    const selSet=new Set(Array.isArray(val)?val:[]);
    const list=[...D[f.o]].sort(S[f.o].sort||byText("name"));
    const name=r=>f.o==="people"&&r.me?"You":S[f.o].ti(r);
    const selected=list.filter(r=>selSet.has(r.id)).map(name);
    const chips=list.map(r=>`<button type="button" class="mchip ${selSet.has(r.id)?"on":""}" data-mid="${esc(r.id)}" aria-pressed="${selSet.has(r.id)}">${esc(name(r))}</button>`).join("");
    return `<div class="lab"><span class="lbl" id="${id}_lbl">${label}</span><details class="dd multi" data-dd-multi="${id}"><summary aria-labelledby="${id}_lbl">${esc(selected.join(", ")||"Choose")}</summary><input type="search" placeholder="Search" aria-label="Search ${esc(f.o)}"><div class="mchips" id="${id}" data-mref="${f.o}">${chips||`<small class="mute">None yet.</small>`}${f.t==="mref+"?`<button type="button" class="mchip" data-qadd="${f.o}" data-for="${id}">+ New ${S[f.o].l.toLowerCase()}</button>`:""}</div></details></div>`;
  }
  if(val==null)val="";
  let i;
  if(f.t==="area")i=`<textarea id="${id}" rows="4"${required}${describedBy}>${esc(val)}</textarea>`;
  else if(f.t==="select")i=`<select id="${id}"${required}${describedBy}>${f.o.map(o=>{const[ov,ol]=Array.isArray(o)?o:[o,o];return `<option value="${esc(ov)}" ${String(ov)===String(val)?"selected":""}>${esc(ol)}</option>`}).join("")}</select>`;
  else if(f.t==="ref"||f.t==="ref+"){
    const list=[...D[f.o]].sort(S[f.o].sort||((a,b)=>String(S[f.o].ti(a)).localeCompare(String(S[f.o].ti(b)))));
    const choices=[["","None"],...list.map(r=>[r.id,S[f.o].ti(r)+(f.o==="events"&&r.date?" ("+fmt(r.date)+")":"")])];
    const selected=choices.find(x=>x[0]===val);
    const customRequired=isRequired?` role="combobox" aria-required="true" aria-expanded="false" aria-controls="${id}_options"${describedBy}`:"",listbox=isRequired?` id="${id}_options" role="listbox" aria-labelledby="${id}_lbl"`:"";
    const dd=`<details class="dd single" data-dd-for="${id}"><summary aria-labelledby="${id}_lbl"${customRequired}>${esc(selected?selected[1]:"Choose")}</summary><input type="search" placeholder="Search" aria-label="Search options"><div class="mchips"${listbox}>${choices.map(([value,text])=>`<button type="button" class="mchip ${value===val?"on":""}" data-dd-value="${esc(value)}" ${isRequired?`role="option" aria-selected="${value===val}"`:`aria-pressed="${value===val}"`}>${esc(text)}</button>`).join("")}</div><select id="${id}" data-find hidden>${choices.map(([value,text])=>`<option value="${esc(value)}" ${value===val?"selected":""}>${esc(text)}</option>`).join("")}</select></details>`;
    if(f.t==="ref+")return `<div class="inl-row"><span class="lbl" id="${id}_lbl">${label}</span><div class="ctl">${dd}<button type="button" class="sm" data-qadd="${f.o}" data-for="${id}">+ New</button></div>${requirement}</div>`;
    return `<div class="lab"><span class="lbl" id="${id}_lbl">${label}</span>${dd}${requirement}</div>`;
  }
  else if(f.t==="date"||f.t==="time")i=`<div class="ctl"><input id="${id}" type="${f.t}" value="${esc(val)}"${required}${describedBy}><button type="button" class="sm" data-clear="${id}" aria-label="Clear this value" ${val?"":"hidden"}>Clear</button></div>`;
  else i=`<input id="${id}" type="${f.t}" ${f.t==="number"?'inputmode="decimal" step="any"':""} value="${esc(val)}"${required}${describedBy}>`;
  if(f.t==="date"||f.t==="time")return `<div class="lab"><label for="${id}">${label}</label>${i}${requirement}</div>`;
  if(isRequired)return `<div class="lab"><label for="${id}">${label}</label>${i}${requirement}</div>`;
  return `<label>${label}${i}</label>`;
}

async function checkProjectWip(status,id="",confirm=ask,currentStatus=""){
  if(status!=="Active"||D.projects.filter(x=>x.status==="Active"&&x.id!==id).length<WIP)return status;
  if(currentStatus==="Parking lot")return await confirm("You already have "+WIP+" active projects. Activate this one anyway?",{ok:"Activate"})?"Active":null;
  const choice=await confirm("You already have "+WIP+" active projects. Move this one to the parking lot so your focus stays small?",{ok:"Parking lot",alt:"Keep active"});
  return choice==="alt"?"Active":choice?"Parking lot":null;
}
const READ_ONLY_SHEETS=new Set(["search","detail","hist","merge-preview"]);
const isSheetDirty=s=>!!s&&!READ_ONLY_SHEETS.has(s.dataset.tag)&&s.dataset.dirty==="1";
function markSheetDirty(s=document.querySelector(".sheet")){
  if(s&&!READ_ONLY_SHEETS.has(s.dataset.tag))s.dataset.dirty="1";
}
function markSheetEdited(s,e){
  if(e.target.type!=="search")markSheetDirty(s);
}
const sheetStack=[];
const sheetHistoryDepth=()=>sheetStack.length;
function confirmSheetDiscard(){
  const s=document.querySelector(".sheet");
  if(s?.dataset.saving==="1"){toast("Saving changes…");return Promise.resolve(false)}
  return isSheetDirty(s)?ask("Discard your changes?",{ok:"Discard"}):true;
}
async function tryClose(){
  const confirmation=confirmSheetDiscard();
  if(confirmation!==true&&!await confirmation)return false;
  if(beforeSheetClose&&!await beforeSheetClose())return false;
  if(document.querySelector(".sheet"))await closeSheet();
  return true;
}
async function trySheetBack(){
  const confirmation=confirmSheetDiscard();
  if(confirmation!==true&&!await confirmation)return false;
  if(beforeSheetClose&&!await beforeSheetClose())return false;
  const parent=sheetStack.pop();
  if(!parent){if(document.querySelector(".sheet"))await closeSheet();return true}
  if(await parent.reopen({type:"pop"})===false){if(document.querySelector(".sheet"))await closeSheet();return true}
  return true;
}
function sheetBackMarkup(){
  const parent=sheetStack.at(-1);
  return parent?`<div class="row sheet-nav"><button type="button" class="sm sheet-back" data-sheet-back>‹ Back to ${esc(parent.title)}</button></div>`:"";
}
function wireSheetBack(s){
  const b=s.querySelector("[data-sheet-back]");if(b)b.onclick=trySheetBack;
}
function syncSheetTitle(s){
  const title=s.querySelector("h2");
  if(title){if(!title.id)title.id="sheet-title";s.setAttribute("aria-labelledby",title.id)}
  else s.removeAttribute("aria-labelledby");
}
function sheet(h,tag="",inPlace=false,navigation=null){
  const cur=document.querySelector(".sheet");
  if(inPlace&&cur&&cur.dataset.tag===tag){
    const active=document.activeElement,hadFocus=cur.contains(active)&&active!==cur,focusId=active?.id||"";
    cur.firstElementChild.innerHTML=sheetBackMarkup()+h;
    syncSheetTitle(cur);wireSheetBack(cur);
    if(hadFocus&&!cur.contains(active)){
      const replacement=focusId?[...cur.querySelectorAll("[id]")].find(x=>x.id===focusId):null;
      const target=replacement||dialogFocusable(cur)[0]||cur.firstElementChild;
      if(target)target.focus({preventScroll:true});
    }
    return;
  }
  if(!cur)lastFocus=logicalFocus(document.activeElement);
  closeSheet(false,true);
  if(!cur)sheetStack.length=0;
  else if(navigation?.type==="push"&&navigation.entry)sheetStack.push(navigation.entry);
  else if(navigation?.type!=="pop")sheetStack.length=0;
  const s=document.createElement("div");
  s.className="sheet";s.dataset.tag=tag;
  s.setAttribute("role","dialog");s.setAttribute("aria-modal","true");
  s.innerHTML="<div>"+sheetBackMarkup()+h+"</div>";
  syncSheetTitle(s);wireSheetBack(s);
  s.onclick=e=>{if(e.target===s)tryClose()};
  s.addEventListener("input",e=>markSheetEdited(s,e));
  s.addEventListener("change",e=>markSheetEdited(s,e));
  modalOpened();document.body.append(s);stackDialog(s,LAYER.sheet);
  document.body.classList.add("sh");
  updateFab();
  sheetTrapCleanup=attachDialogTrap(s,tryClose);
  s.firstElementChild.tabIndex=-1;s.firstElementChild.focus({preventScroll:true});
}
let lastFocus=null,onSheetClose=null,beforeSheetClose=null,sheetTrapCleanup=null;
function closeSheet(restoreFocus=true,preserveStack=false){wakeStop();
  if(!preserveStack)sheetStack.length=0;
  if(sheetTrapCleanup){sheetTrapCleanup();sheetTrapCleanup=null}
  let closing;
  beforeSheetClose=null;
  if(onSheetClose){closing=onSheetClose();onSheetClose=null}
  const s=document.querySelector(".sheet");
  if(s?.editorCleanup){s.editorCleanup();s.editorCleanup=null}
  if(s)s.remove();
  document.body.classList.remove("sh");
  updateFab();
  if(restoreFocus&&lastFocus){if(document.contains(lastFocus))lastFocus.focus({preventScroll:true});lastFocus=null}
  if(s&&!preserveStack)resumeSync();
  return closing;
}
function updateFab(){
  const f=$("#fab"),sh=document.body.classList.contains("sh"),menu=$("#fabmenu");
  f.innerHTML=sh?PX.bolt(26):PX.plus(24);
  f.setAttribute("aria-label",sh?"Quick capture":"Quick menu");
  f.setAttribute("aria-hidden",String(sh));f.tabIndex=sh?-1:0;
  if(!sh&&menu){f.setAttribute("aria-controls","fabmenu");f.setAttribute("aria-expanded","true")}
  else{f.removeAttribute("aria-controls");f.removeAttribute("aria-expanded")}
  if(sh)f.removeAttribute("aria-haspopup");else f.setAttribute("aria-haspopup","menu");
}


const UNITS=["","mL","L","g","kg","tsp","tbsp","cups"];
const CONTACT_KINDS=[["phone","Phone"],["email","Email"],["address","Address"]];
const contactValueType=kind=>({phone:"tel",email:"email",address:"text"}[kind]||"text");
const contactRow=(m={})=>{
  m=m&&typeof m==="object"?m:{};
  const kind=CONTACT_KINDS.some(([k])=>k===m.kind)?m.kind:"phone";
  return `<div class="row contact-row" data-cid="${esc(m.id||"")}"><span class="grip" role="button" tabindex="0" aria-label="Reorder contact method">⠿</span><select data-c="kind" aria-label="Contact method kind">${CONTACT_KINDS.map(([value,label])=>`<option value="${value}" ${kind===value?"selected":""}>${label}</option>`).join("")}</select><input data-c="label" list="contact-label-options" aria-label="Contact label" placeholder="Label" value="${esc(m.label||"")}"><input data-c="value" type="${contactValueType(kind)}" aria-label="Contact method value" placeholder="Value" value="${esc(m.value??"")}"><button type="button" class="sm" aria-label="Remove contact method" data-act="remove-row">✕</button></div>`;
};
const quoteRow=(m={})=>{
  m=m&&typeof m==="object"?m:{};
  return `<div class="row quote-row" data-qid="${esc(m.id||"")}"><span class="grip" role="button" tabindex="0" aria-label="Reorder quote">⠿</span><input data-q="text" aria-label="Quote text" placeholder="Quote" value="${esc(m.text||"")}"><input data-q="context" aria-label="Quote context" placeholder="Context (optional)" value="${esc(m.context||"")}"><button type="button" class="sm" aria-label="Remove quote" data-act="remove-row">✕</button></div>`;
};
const syncContactRow=row=>{
  const kind=row.querySelector('[data-c="kind"]'),value=row.querySelector('[data-c="value"]');
  if(kind&&value)value.type=contactValueType(kind.value);
};
const ingRow=(m,du)=>`<div class="row ing"><input data-i="t" aria-label="Ingredient name" placeholder="Ingredient" value="${esc(m.t||"")}"><input data-i="q" aria-label="Quantity" type="number" inputmode="decimal" step="any" placeholder="Qty" value="${esc(m.q??"")}"><select data-i="u" aria-label="Unit">${UNITS.map(u=>`<option value="${u}" ${(m.u??du)===u?"selected":""}>${u||"(count)"}</option>`).join("")}</select><button type="button" class="sm" aria-label="Remove ingredient" data-act="remove-row">✕</button></div>`;
function addIng(b){b.previousElementSibling.insertAdjacentHTML("beforeend",ingRow({},b.parentNode.querySelector("#iu").value));markSheetDirty()}

const HELP={showFromStart:"Shows on Home once the start date is reached.",next:"Puts it on your Now list so you see it first.",parked:"Hides it from Home, Calendar, and calendar export until you bring it back."};

const COND={"habits.days":["freq","Weekly"],"habits.mdays":["freq","Monthly"],"habits.gap":["freq","Weekly,Monthly"],"habits.target":["freq","Weekly,Monthly"],"tasks.showFromStart":["start","*"],"tasks.repeat":["due","*"]};
const ap=()=>document.querySelectorAll("[data-cond]").forEach(d=>{const e=$("#f_"+d.dataset.cond),v=e?e.value:"";d.hidden=d.dataset.in==="*"?!v:!d.dataset.in.split(",").includes(v)});

function dropdowns(c){
  c.querySelectorAll("details.dd[data-dd-for]").forEach(d=>{
    const sel=d.querySelector("select"),sumEl=d.querySelector("summary"),q=d.querySelector("input[type=search]");
    const options=()=>[...d.querySelectorAll("[data-dd-value]")].filter(x=>!x.hidden);
    const syncExpanded=()=>{if(sumEl.hasAttribute("aria-expanded"))sumEl.setAttribute("aria-expanded",String(d.open))};
    const setOpen=open=>{d.open=open;syncExpanded()};
    const sum=()=>{
      sumEl.textContent=sel.selectedOptions[0]?.text||"Choose";
      d.querySelectorAll("[data-dd-value]").forEach(x=>{const on=x.dataset.ddValue===sel.value;x.classList.toggle("on",on);x.setAttribute(x.getAttribute("role")==="option"?"aria-selected":"aria-pressed",String(on))});
    };
    d.addEventListener("click",e=>{
      const b=e.target.closest("[data-dd-value]");if(!b)return;
      sel.value=b.dataset.ddValue;sum();setOpen(false);sumEl.focus({preventScroll:true});sel.dispatchEvent(new Event("change",{bubbles:true}));
    });
    d.addEventListener("toggle",syncExpanded);
    sumEl.addEventListener("keydown",e=>{
      if(sumEl.getAttribute("role")!=="combobox"||(e.key!=="ArrowDown"&&e.key!=="ArrowUp"))return;
      e.preventDefault();setOpen(true);const items=options(),selected=items.find(x=>x.getAttribute("aria-selected")==="true");
      (selected||items[e.key==="ArrowDown"?0:items.length-1])?.focus();
    });
    d.addEventListener("keydown",e=>{
      const current=e.target.closest?.("[data-dd-value]");if(!current)return;
      const items=options(),index=items.indexOf(current);let next=null;
      if(e.key==="ArrowDown")next=items[(index+1)%items.length];
      else if(e.key==="ArrowUp")next=items[(index-1+items.length)%items.length];
      else if(e.key==="Home")next=items[0];
      else if(e.key==="End")next=items[items.length-1];
      else if(e.key==="Escape"){e.preventDefault();setOpen(false);sumEl.focus({preventScroll:true});return}
      if(next){e.preventDefault();next.focus()}
    });
    sel.addEventListener("change",sum);
    if(q)q.addEventListener("input",()=>{const v=q.value.toLowerCase();d.querySelectorAll("[data-dd-value]").forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(v))});
    sum();
  });
  c.querySelectorAll("details.dd[data-dd-multi]").forEach(d=>{
    const box=d.querySelector(".mchips"),sumEl=d.querySelector("summary"),q=d.querySelector("input[type=search]");
    const sum=()=>{const selected=[...box.querySelectorAll(".mchip.on[data-mid]")];sumEl.textContent=selected.length?selected.map(b=>b.textContent).join(", "):"Choose"};
    box.addEventListener("click",e=>{
      const b=e.target.closest(".mchip[data-mid]");
      if(b){b.classList.toggle("on");b.setAttribute("aria-pressed",String(b.classList.contains("on")));markSheetDirty()}
      sum();
    });
    box.addEventListener("change",sum);
    if(q)q.addEventListener("input",()=>{const v=q.value.toLowerCase();box.querySelectorAll(".mchip:not([data-qadd])").forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(v))});
    sum();
  });
  c.querySelectorAll("[data-clear]").forEach(b=>{
    const i=[...c.querySelectorAll("input")].find(x=>x.id===b.dataset.clear);if(!i)return;
    const sync=()=>{b.hidden=!i.value};
    b.onclick=()=>{i.value="";sync();i.dispatchEvent(new Event("input",{bubbles:true}));i.dispatchEvent(new Event("change",{bubbles:true}))};
    i.addEventListener("input",sync);i.addEventListener("change",sync);sync();
  });
}

const msRow=m=>`<div class="row check-row"><span class="grip" role="button" tabindex="0" aria-label="Drag to reorder">⠿</span><input type="checkbox" aria-label="Checklist item completed" ${m.done?"checked":""}><input type="text" class="check-text" aria-label="Checklist item text" placeholder="Item" value="${esc(m.t||"")}"><button type="button" class="sm" aria-label="Remove item" data-act="remove-row">✕</button></div>`;
function clearLogo(button){
  const box=button.closest(".lab")||button.parentNode,hidden=box.querySelector("[type=hidden]"),img=box.querySelector("img"),file=box.querySelector("[type=file]");
  if(hidden)hidden.value="";if(img){img.removeAttribute("src");img.hidden=true}if(file)file.value="";button.hidden=true;markSheetDirty();
}
function setLogo(inp){
  const f=inp.files[0];if(!f)return;
  const url=URL.createObjectURL(f),im=new Image();
  im.onload=()=>{try{
    if(!im.width||!im.height)throw new Error("Empty image");
    const cv=document.createElement("canvas");cv.width=cv.height=96;const k=Math.min(96/im.width,96/im.height),w=im.width*k,h=im.height*k;
    cv.getContext("2d").drawImage(im,(96-w)/2,(96-h)/2,w,h);
    const webp=cv.toDataURL("image/webp",.82),data=webp.startsWith("data:image/webp")?webp:cv.toDataURL("image/png");
    const box=inp.closest(".lab")||inp.parentNode,hidden=box.querySelector("[type=hidden]"),img=box.querySelector("img"),clear=box.querySelector("[data-act='clear-logo']");
    hidden.value=data;img.src=data;img.hidden=false;if(clear)clear.hidden=false;markSheetDirty();
  }catch{toast("Could not process that image")}finally{URL.revokeObjectURL(url)}};
  im.onerror=()=>{URL.revokeObjectURL(url);toast("Could not load that image")};
  im.src=url;
}

function wireFormHelpers(container,prompt=ask,confirm=ask){
  dropdowns(container);ap();
  container.querySelectorAll(".contact-row").forEach(syncContactRow);
  container.addEventListener("change",e=>{
    const row=e.target.closest?.(".contact-row");
    if(row&&e.target.matches?.('[data-c="kind"]'))syncContactRow(row);
  });
  container.querySelectorAll("[data-pgrid]").forEach(g=>{
    const id=g.dataset.pgrid,inp=$("#"+id),desc=$("#"+id+"_d");
    g.querySelectorAll(".pbtn").forEach(b=>b.onclick=()=>{
      const pv=b.dataset.pv;inp.value=pv;
      g.querySelectorAll(".pbtn").forEach(x=>{const on=x.dataset.pv===pv;x.classList.toggle("on",on);x.setAttribute("aria-pressed",String(on))});
      desc.textContent=PRIO_INFO[pv].desc;desc.dataset.p=pv;
      markSheetDirty();
    });
  });
  container.querySelectorAll("[data-tog]").forEach(b=>b.onclick=()=>{
    const on=!b.classList.contains("on");
    b.classList.toggle("on",on);b.setAttribute("role","switch");b.setAttribute("aria-checked",String(on));
    if(on&&b.id==="f_showFromStart"&&$("#f_start")&&!$("#f_start").value)$("#f_start").value=today();
    markSheetDirty();
  });
  container.querySelectorAll("[data-tagpick]").forEach(box=>{
    const inp=$("#"+box.dataset.tagpick);
    box.querySelectorAll("[data-tv]").forEach(b=>b.onclick=()=>{
      const t=b.dataset.tv,cur=parseTags(inp.value);
      const i=cur.indexOf(t);
      if(i<0)cur.push(t);else cur.splice(i,1);
      inp.value=cur.join(", ");
      b.classList.toggle("on",i<0);b.setAttribute("aria-pressed",String(i<0));
      markSheetDirty();
    });
  });
  container.querySelectorAll("[data-qadd]").forEach(b=>b.onclick=async()=>{
    if(b.dataset.saving==="1")return false;
    const targetType=b.dataset.qadd,forId=b.dataset.for,sh=document.querySelector(".sheet");
    b.dataset.saving="1";b.disabled=true;
    try{
      const nm=await prompt("New "+S[targetType].l.toLowerCase()+" name:",{input:true});
      if(!nm||!nm.trim())return false;
      const now=new Date().toISOString(),nid=b.dataset.unsavedId||crypto.randomUUID();
      b.dataset.unsavedId=nid;
      const rec={id:nid,...S[targetType].init(),created_at:now,updated_at:now};
      if(targetType==="projects"){
        rec.status=await checkProjectWip(rec.status,nid,confirm);
        if(rec.status===null)return false;
      }
      rec[S[targetType].req[0]||"name"]=nm.trim();
      const existing=D[targetType].find(x=>x.id===nid);
      if(existing)Object.assign(existing,rec,{created_at:existing.created_at});
      else D[targetType].push(rec);
      if(sh)sh.dataset.saving="1";
      const options={onSaved:()=>{
        delete b.dataset.unsavedId;
        const el=document.querySelector(".sheet")===sh?$("#"+forId):null,savedRecord=D[targetType].find(x=>x.id===nid)||rec;
        if(el){
          if(el.tagName==="SELECT"){
            const opt=document.createElement("option");opt.value=nid;opt.textContent=nm.trim();opt.selected=true;
            const dd=el.closest("details.dd[data-dd-for]");
            if(dd){
              dd.querySelectorAll("[data-dd-value]").forEach(x=>{x.classList.remove("on");x.setAttribute("aria-pressed","false")});
              const btn=document.createElement("button");btn.type="button";btn.className="mchip on";btn.dataset.ddValue=nid;btn.textContent=nm.trim();btn.setAttribute("aria-pressed","true");
              dd.querySelector(".mchips").append(btn);dd.open=false;
            }
            el.append(opt);el.dispatchEvent(new Event("change",{bubbles:true}));
          } else {
            el.querySelectorAll(".mute").forEach(x=>x.remove());
            const btn=document.createElement("button");btn.type="button";btn.className="mchip on";btn.dataset.mid=nid;btn.textContent=nm.trim();btn.setAttribute("aria-pressed","true");
            el.insertBefore(btn,b);el.dispatchEvent(new Event("change",{bubbles:true}));
          }
          if(document.querySelector(".sheet")===sh)markSheetDirty();
        }
        toast(S[targetType].l+(savedRecord.status==="Parking lot"?" created in Parking lot":" created"));
      }};
      const retry=async()=>{
        if(sh)sh.dataset.saving="1";
        try{return await persist(options)}finally{if(sh)delete sh.dataset.saving}
      };
      options.retry=retry;
      return await retry();
    }finally{
      if(sh)delete sh.dataset.saving;
      delete b.dataset.saving;b.disabled=false;
    }
  });
  if(container.querySelector("[data-cond]"))["change","input","click"].forEach(n=>container.addEventListener(n,ap));
}


const WAKE={min:0,lock:null,until:0,t:null,pending:false};
const wakeSupported = () => typeof navigator !== "undefined" && "wakeLock" in navigator;
function wakeSchedule(){
  clearTimeout(WAKE.t);
  if(!WAKE.lock)return;
  const lock=WAKE.lock;
  WAKE.t=setTimeout(()=>{if(WAKE.lock===lock)lock.release()},Math.max(0,WAKE.until-Date.now()));
}
async function wakeOn(){
  if(!WAKE.min||document.hidden)return;
  if(!wakeSupported()){WAKE.min=0;return}
  if(WAKE.lock){wakeSchedule();return}
  if(WAKE.pending)return;
  WAKE.pending=true;
  try{
    const lock=await navigator.wakeLock.request("screen");
    if(!WAKE.min||document.hidden){await lock.release();return}
    WAKE.lock=lock;
    lock.addEventListener("release",()=>{if(WAKE.lock===lock)WAKE.lock=null});
    wakeSchedule();
  }catch(e){console.warn("A non-fatal operation failed.",e)}
  finally{WAKE.pending=false}
}
function wakeSet(min){
  const mins=+min;
  if(!mins){wakeStop();return}
  if(!wakeSupported()){wakeStop();return toast("This device can't keep the screen on from the app")}
  WAKE.min=mins;
  WAKE.until=Date.now()+WAKE.min*60000;wakeOn();
}
function wakeStop(){clearTimeout(WAKE.t);WAKE.min=0;if(WAKE.lock)WAKE.lock.release();WAKE.lock=null}

/* ---------------- APPEARANCE & THEME ---------------- */
let mq=null;
const applyTheme=()=>{
  if(!mq)mq=matchMedia("(prefers-color-scheme: dark)");
  const t=D.settings.theme;
  document.documentElement.classList.toggle("dk",t==="Dark"||(t==="System"&&mq.matches));
  document.documentElement.dataset.pal=D.settings.palette||"Indigo Brew";
};


const setOnSheetClose=fn=>{onSheetClose=fn};
const setBeforeSheetClose=fn=>{beforeSheetClose=fn};

const initTheme=()=>{if(!mq)mq=matchMedia("(prefers-color-scheme: dark)");mq.addEventListener("change",applyTheme);applyTheme()};


export { ask, recovery, attachDialogTrap, stackDialog, PX, fxResize, burstEl, field, markSheetDirty, checkProjectWip, markSheetEdited, isSheetDirty, confirmSheetDiscard, sheetHistoryDepth, tryClose, sheet, closeSheet, updateFab, ingRow, addIng, contactRow, quoteRow, COND, msRow, setLogo, clearLogo, wireFormHelpers, WAKE, wakeOn, wakeSet, wakeStop, wakeSupported, applyTheme, setOnSheetClose, setBeforeSheetClose, initTheme };
