const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const cleanPhoneForDial=v=>{
  const cleaned=String(v??"").trim().replace(/[\s()\-.]/g,"");
  return/^[a-z][a-z0-9+.-]*:/i.test(cleaned)?"":cleaned;
};
const cleanEmailForMailto=v=>{
  const cleaned=String(v??"").trim().replace(/\s+/g,"");
  return/^[a-z][a-z0-9+.-]*:/i.test(cleaned)?"":cleaned;
};
const cleanAddressForMaps=v=>String(v??"").trim();
const SCHEMA_VERSION=4;
const K="perkylate-mvp-v1";
const DEF={theme:"System",palette:"Indigo Brew",fx:"Full",weekStart:"Monday",holidayRegion:"NSW",homeFlow:"Off",defKind:"Event",defGroup:"Anytime",defPrio:"Important",energy:"Any",wakeMin:3,look:"30",taskGroup:"Project",taskSort:"Priority",qa1:"areas",qa2:"projects",qa3:"routines",schemaVersion:SCHEMA_VERSION};
let D={areas:[],events:[],habits:[],tasks:[],projects:[],workouts:[],routines:[],people:[],groups:[],places:[],recipes:[],notes:[],days:{},rels:[],relTypes:[],relRules:[],settings:{...DEF}};

const UNDO_STACK=[];
let undoRestore=()=>{};
const setUndoRestore=fn=>{undoRestore=fn};
const pushUndo=(snapshot=structuredClone(D))=>{UNDO_STACK.push(snapshot);if(UNDO_STACK.length>10)UNDO_STACK.shift()};
const collectionKind=value=>Array.isArray(value)?"array":value&&typeof value==="object"?"object":"";
const snapshotCollection=key=>{
  if(!collectionKind(D[key]))throw new TypeError("Unknown collection: "+key);
  return{key,snapshot:structuredClone(D[key])};
};
const CASCADE_DELETE_TYPES=new Set(["people","projects","areas","places","groups","relTypes","events","routines"]);
const savedFiltersReference=id=>Object.values(D.settings?.lv||{}).some(state=>state&&state.f&&typeof state.f==="object"&&Object.values(state.f).some(value=>Array.isArray(value)?value.includes(id):value===id));
const snapshotDelete=(type,id)=>{
  const hasChildren=type==="tasks"&&D.tasks.some(task=>task.parentTask===id);
  return CASCADE_DELETE_TYPES.has(type)||hasChildren||savedFiltersReference(id)?structuredClone(D):snapshotCollection(type);
};
const clearUndo=()=>{UNDO_STACK.length=0};
const undoDepth=()=>UNDO_STACK.length;
const popUndo=()=>{
  const s=UNDO_STACK.pop();if(!s)return false;
  if(s&&typeof s.key==="string"&&Object.keys(s).length===2){
    const kind=collectionKind(D[s.key]);
    if(!kind||collectionKind(s.snapshot)!==kind)return false;
    D[s.key]=structuredClone(s.snapshot);invalidateGraph();invalidateSets();
  }else setD(structuredClone(s));
  undoRestore();return true;
};
const runUndoableAction=async(action,collection,message)=>{
  let before=snapshotCollection(collection);
  const result=await action(()=>{before=snapshotCollection(collection)});
  if(result){pushUndo(before);toast(typeof result==="string"?result:message,1)}
  return result;
};

const normStore=e=>e&&typeof e==="object"?(e.data&&typeof e.data==="object"?e:{savedAt:0,data:e}):null;
const pickStoreEntry=(idbE,lsE)=>idbE&&lsE?(lsE.savedAt>idbE.savedAt?lsE:idbE):(idbE||lsE);

let toastTimer;
function toast(m,undo){
  const t=$("#toast");t.textContent=m;t.classList.add("on");t.style.pointerEvents=undo?"auto":"";
  if(undo){const b=document.createElement("button");b.type="button";b.className="sm";b.textContent="Undo";b.style.marginLeft="10px";
    b.onclick=()=>{if(popUndo())t.classList.remove("on")};t.append(b)}
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("on"),undo?5000:2700);
}


const p2=n=>String(n).padStart(2,"0");
const ymd=d=>d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate());
const pd=s=>{const[a,b,c]=s.split("-").map(Number);return new Date(a,b-1,c)};
const today=()=>ymd(new Date());
const fmt=s=>{if(!s)return"";const[a,b,c]=s.split("-");return c+"/"+b+"/"+a};
const add=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ymd(d)};
const diffDays=(a,b)=>Math.round((pd(b)-pd(a))/864e5);
const dname=s=>pd(s).toLocaleDateString("en-AU",{weekday:"long",day:"numeric",month:"long"});
const j=(...a)=>a.filter(Boolean).join(" · ");
const ws=()=>D.settings.weekStart==="Sunday"?0:1;
const weekStart=s=>{const dt=pd(s);return add(s,-((dt.getDay()-ws()+7)%7))};
const prevMo=ym=>{const[y,m]=ym.split("-").map(Number);const d=new Date(y,m-2,1);return d.getFullYear()+"-"+p2(d.getMonth()+1)};
const ageOn=(p,s)=>{if(!p.birthday||p.byk==="Unknown")return"";const a=+s.slice(0,4)-+p.birthday.slice(0,4);return a>0?String(a):""};
const birthdayKeyForYear=(birthday,year)=>{
  const key=String(birthday||"").slice(5),leap=year%4===0&&(year%100!==0||year%400===0);
  return key==="02-29"&&!leap?"02-28":key;
};
const ageNow=p=>{if(!p.birthday||p.byk==="Unknown")return"";const t=today(),year=+t.slice(0,4);let a=year-+p.birthday.slice(0,4);if(t.slice(5)<birthdayKeyForYear(p.birthday,year))a--;return a>=0?String(a):""};

const normRepeat=value=>String(value||"None").trim().toLowerCase();
function starts(e,s){
  if(!e.date||s<e.date||(e.until&&s>e.until))return false;
  const r=normRepeat(e.repeat);
  if(r==="none")return s===e.date;
  const a=pd(e.date),b=pd(s);
  if(r==="daily")return true;
  if(r==="weekly")return Math.round((b-a)/864e5)%7===0;
  if(r==="monthly"){const last=new Date(b.getFullYear(),b.getMonth()+1,0).getDate();return b.getDate()===Math.min(a.getDate(),last)}
  if(r==="yearly")return b.getMonth()===a.getMonth()&&b.getDate()===Math.min(a.getDate(),new Date(b.getFullYear(),b.getMonth()+1,0).getDate());
  return false;
}
function occurs(e,s){
  const n=e.edate&&e.edate>e.date?Math.round((pd(e.edate)-pd(e.date))/864e5):0;
  for(let k=0;k<=n;k++)if(starts(e,add(s,-k)))return true;
  return false;
}
const birthdayEvent=(p,s)=>({id:p.id,_t:"people",title:p.me?"My birthday":(p.nickname||p.name)+"’s birthday",kind:"Birthday",date:s,sub:ageOn(p,s)?"Turns "+ageOn(p,s):""});
const birthdayMaps=new Map();
const birthdayMap=year=>{
  if(birthdayMaps.has(year))return birthdayMaps.get(year);
  const m={};D.people.filter(p=>p.birthday).forEach(p=>{const key=birthdayKeyForYear(p.birthday,year);(m[key]||(m[key]=[])).push(p)});
  birthdayMaps.set(year,m);return m;
};
const eventsOn=s=>[
  ...D.events.filter(e=>!e.parked&&occurs(e,s)),
  ...(birthdayMap(+s.slice(0,4))[s.slice(5)]||[]).map(p=>birthdayEvent(p,s))
].sort((a,b)=>(a.time||"").localeCompare(b.time||""));
const eventsForDates=dates=>{
  const out=Object.fromEntries(dates.map(s=>[s,[]])),years=[...new Set(dates.map(s=>+s.slice(0,4)))],birthdays=Object.fromEntries(years.map(y=>[y,birthdayMap(y)]));
  D.events.filter(e=>!e.parked).forEach(e=>dates.forEach(s=>{if(occurs(e,s))out[s].push(e)}));
  dates.forEach(s=>{(birthdays[+s.slice(0,4)][s.slice(5)]||[]).forEach(p=>out[s].push(birthdayEvent(p,s)));out[s].sort((a,b)=>(a.time||"").localeCompare(b.time||""))});
  return out;
};
/* Day types (Australian state/territory public holidays + user overrides) */
const DT=["Work day","Weekend","Holiday","Day off"],DS={"Work day":"w","Weekend":"e","Holiday":"h","Day off":"o"},HC={};
function pubHol(y){
  const region=D.settings.holidayRegion||"NSW",cacheKey=region+":"+y;
  if(HC[cacheKey])return HC[cacheKey];
  const H=HC[cacheKey]={},at=(m,n)=>new Date(y,m,n),rel=(x,n)=>{x=new Date(x);x.setDate(x.getDate()+n);return x},
  mon=(x,k)=>{x=new Date(x);while(x.getDay()!==1)x.setDate(x.getDate()+1);return rel(x,k||0)},
  put=(x,n)=>{H[ymd(x)]=n},fix=(x,n,sub)=>{put(x,n);if(x.getDay()%6===0)put(sub,n+" (additional day)")};
  fix(at(0,1),"New Year’s Day",mon(at(0,1)));fix(at(0,26),"Australia Day",mon(at(0,26)));
  put(at(3,25),"Anzac Day");fix(at(11,25),"Christmas Day",at(11,27));fix(at(11,26),region==="SA"?"Proclamation Day":"Boxing Day",at(11,28));
  const lastMon=month=>{const x=new Date(y,month+1,0);while(x.getDay()!==1)x.setDate(x.getDate()-1);return x};
  const kings=region==="QLD"?mon(at(9,1)):region==="WA"?lastMon(8):mon(at(5,1),7);
  const labour=({NSW:mon(at(9,1)),VIC:mon(at(2,1),7),QLD:mon(at(4,1)),WA:mon(at(2,1)),SA:mon(at(9,1)),TAS:mon(at(2,1),7),ACT:mon(at(9,1)),NT:mon(at(4,1))})[region]||mon(at(9,1));
  put(kings,"King’s Birthday");put(labour,region==="TAS"?"Eight Hours Day":region==="NT"?"May Day":"Labour Day");
  if(region==="VIC"){const cup=at(10,1);while(cup.getDay()!==2)cup.setDate(cup.getDate()+1);put(cup,"Melbourne Cup Day")};
  if(region==="WA")put(mon(at(5,1)),"Western Australia Day");
  if(region==="NT")put(mon(at(7,1)),"Picnic Day");
  if(region==="TAS")put(mon(at(10,1)),"Recreation Day (northern Tasmania)");
  if(region==="ACT"){put(mon(at(2,1),7),"Canberra Day");put(mon(at(4,27)),"Reconciliation Day");}
  const a=y%19,b=Math.floor(y/100),c=y%100,g=Math.floor((b-Math.floor((b+8)/25)+1)/3),h=(19*a+b-Math.floor(b/4)-g+15)%30,l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114,E=at(Math.floor(n/31)-1,n%31+1);
  put(rel(E,-2),"Good Friday");put(rel(E,-1),"Easter Saturday");put(E,"Easter Sunday");put(rel(E,1),"Easter Monday");
  return H;
}
function dayType(s,events=null){
  if(D.days[s])return{t:D.days[s],why:"set by you"};
  const h=pubHol(+s.slice(0,4))[s];if(h)return{t:"Holiday",why:h};
  const ev=(events||D.events.filter(e=>occurs(e,s))).filter(e=>!e.parked),hv=ev.find(e=>e.kind==="Holiday");
  if(hv)return{t:"Holiday",why:hv.title};
  const w=pd(s).getDay();if(w===0||w===6)return{t:"Weekend",why:""};
  const off=ev.find(e=>e.kind==="Vacation"||e.kind==="Day off");
  return off?{t:"Day off",why:off.title}:{t:"Work day",why:""};
}


/* ---------------- PRIORITIES, COLOURS & EVENT CONFIG ---------------- */
const PRIO_LIST=["Essential","Important","Optional","Misc"];
const PRIO_INFO={
  Essential:{ord:0,col:"var(--p-ess)",hex:"#dc2626",desc:"Non-negotiable tasks. If these don’t get done, something breaks or a major goal fails."},
  Important:{ord:1,col:"var(--p-imp)",hex:"#d97706",desc:"High-value tasks that move your goals forward, but won’t cause an immediate crisis if delayed by a day or two."},
  Optional:{ord:2,col:"var(--p-opt)",hex:"#2563eb",desc:"“Nice-to-have” tasks or improvements that add polish, comfort, or extra value once the core work is finished."},
  Misc:{ord:3,col:"var(--p-msc)",hex:"#6b7280",desc:"Low-stakes errands, random ideas, or admin tasks that have no real impact on your main goals."}
};
const normPrio=p=>PRIO_INFO[p]?p:p==="High"?"Essential":p==="Low"?"Optional":"Important";
const PROJ_COLS=[["#5b4bdb","Indigo"],["#ec4899","Rose"],["#f97316","Orange"],["#eab308","Gold"],["#22c55e","Emerald"],["#14b8a6","Teal"],["#3b82f6","Blue"],["#8b5cf6","Violet"],["#64748b","Slate"]];
const GRP_KINDS=["Sports team","Family group","Friendship group","Colleagues","Household","Club / Community","Other"];

const EK={Event:["📌","#4f7cff",7],Meeting:["👥","#8b5cf6",3],Appointment:["🩺","#14b8a6",7],Social:["🎉","#ec4899",7],Travel:["✈️","#f97316",14],Vacation:["🏖️","#22c55e",14],"Day off":["🛋️","#64748b",7],Holiday:["🌟","#ef4444",14],Birthday:["🎂","#eab308",14]};
const ICONS=[["","Default for the type"],...["🎂 Cake","🍽️ Meal","☕ Coffee","🎉 Party","👥 People","💼 Work","🩺 Health","🏃 Run","🏋️ Gym","🎬 Film","🎵 Music","🛒 Shopping","🚗 Drive","✈️ Flight","🏖️ Beach","🏠 Home","📞 Call","🎓 Study","🐾 Pets","🔧 Fix","❤️ Date","🌟 Star","📌 Pin"].map(x=>[x.split(" ")[0],x])];
const LEADS=[["","Default for the type"],["0","Don’t show"],["1","1 day before"],["3","3 days before"],["7","1 week before"],["14","2 weeks before"],["30","1 month before"]];
const GR=["Morning","Afternoon","Evening","Anytime"];

/* ---------------- ENTITY SCHEMAS ---------------- */
const T=(k,l,t,o,d)=>({k,l,t,o,d});
const byText=k=>(a,b)=>String(a[k]||"").localeCompare(String(b[k]||""));
const refName=(t,id,pre="")=>{const r=(D[t]||[]).find(x=>x.id===id);return r?(pre?pre+" ":"")+S[t].ti(r):""};
const parseTags=v=>Array.isArray(v)?v.filter(Boolean):String(v||"").split(",").map(x=>x.trim().replace(/^#/,"")).filter(Boolean);
const parseQuickInput=(value,projects=D.projects,base=today(),options={})=>{
  const tags=[];let priority="",date="",project="",projectTitle="";
  const allowed=token=>!options.tokens||options.tokens.includes(token);
  const normalized=s=>String(s??"").toLowerCase().replace(/[\p{P}\p{S}\s]/gu,"");
  const quickDate=token=>{
    const key=token.toLowerCase();
    if(key==="today")return base;
    if(key==="tomorrow")return add(base,1);
    const days={sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6};
    if(key in days)return add(base,(days[key]-pd(base).getDay()+7)%7);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(key))return"";
    return ymd(pd(key))===key?key:"";
  };
  const title=String(value??"").replace(/(^|\s)(#[\p{L}\p{N}_-]+|![\p{L}\p{N}_-]+|@[\p{L}\p{N}_-]+|\+[\p{L}\p{N}_-]+)/gu,(match,prefix,token)=>{
    const type={"#":"tags","!":"priority","@":"date","+":"project"}[token[0]];
    if(!allowed(type))return match;
    let consumed=true;
    if(token[0]==="#"){
      const tag=token.slice(1);if(!tags.some(x=>x.toLowerCase()===tag.toLowerCase()))tags.push(tag);
    }else if(token[0]==="!"){
      const key=token.slice(1).toLowerCase(),aliases={essential:0,important:1,optional:2,misc:3,"1":0,"2":1,"3":2,"4":3};
      if(key in aliases)priority=PRIO_LIST[aliases[key]];else consumed=false;
    }else if(token[0]==="@"){
      const parsed=quickDate(token.slice(1));if(parsed)date=parsed;else consumed=false;
    }else{
      const query=normalized(token.slice(1)),active=(projects||[]).filter(x=>x&&x.status==="Active");
      const match=query&&(active.find(x=>normalized(x.title)===query)||active.find(x=>normalized(x.title).startsWith(query))||active.find(x=>normalized(x.title).includes(query)));
      if(match){project=match.id;projectTitle=match.title}else consumed=false;
    }
    return consumed?prefix:match;
  }).trim().replace(/\s+/g," ");
  return{title,tags,priority,date,project,projectTitle};
};
const formatAmount=n=>String(Math.round((n+Number.EPSILON)*100)/100);
const scaleQuantity=(q,factor=1)=>{if(q===null||q===undefined||q==="")return"";const n=Number(q);return Number.isFinite(n)?formatAmount(n*factor):q};
const recipeChecklist=(r,factor=1)=>(r.ingr||[]).map(i=>({done:false,t:[scaleQuantity(i.q,factor),i.u,i.t].filter(Boolean).join(" ")})).filter(x=>x.t);
const csvCell=value=>{const text=String(value??"");return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text};
const fitnessCSV=sets=>["date,exercise,reps,weight_kg,volume_kg",...(sets||[]).map(s=>[s.d,s.n,s.r,s.w,formatAmount((+s.r||0)*(+s.w||0))].map(csvCell).join(","))].join("\r\n")+"\r\n";
const recipesMarkdown=recipes=>(recipes||[]).map(r=>{
  const clean=value=>String(value??"").replace(/\r/g,"").trim(),lines=[`# ${clean(r.title)||"Untitled recipe"}`,""];
  const meta=[r.mealType,r.cuisine,r.serves?"Serves "+r.serves:"",r.prepTime?"Prep "+r.prepTime+" min":"",r.cookTime?"Cook "+r.cookTime+" min":"",r.dietary].filter(Boolean);
  if(meta.length)lines.push(meta.join(" · "),"");
  if(clean(r.source))lines.push("Source: "+clean(r.source),"");
  lines.push("## Ingredients","");
  const ingredients=r.ingr||[],rows=ingredients.map(i=>[i.q,i.u,i.t].map(clean).filter(Boolean).join(" ")).filter(Boolean);
  if(rows.length)rows.forEach(row=>lines.push("- "+row));
  else lines.push("- No ingredients listed");
  lines.push("","## Method","",clean(r.method)||"No method provided.","");
  return lines.join("\n");
}).join("\n---\n\n");
const tasksMarkdown=tasks=>{const list=tasks||[];return list.length?list.map(k=>{const title=String(k.title??"").trim().replace(/\s+/g," ")||"Untitled task";return`- [${k.done?"x":" "}] ${title}${k.due?" (due "+k.due+")":""}`}).join("\n")+"\n":""};
const allTags=()=>[...new Set(["tasks","events","projects","notes"].flatMap(k=>(D[k]||[]).flatMap(r=>parseTags(r.tags))))].sort((a,b)=>a.localeCompare(b));
const isLiveTask=(k,projectsById)=>{
  const project=projectsById?projectsById.get(k.project):D.projects.find(x=>x.id===k.project);
  return!k.done&&!k.parked&&!k.dropped&&(project||{status:"Active"}).status==="Active";
};

const S={
  events:{l:"Event",pl:"Events",req:["title","date"],init:()=>({people:[]}),
    chk:o=>o.edate&&o.edate<o.date?"The end date is before the start date.":(!o.edate||o.edate===o.date)&&o.time&&o.etime&&o.etime<o.time?"The end time is before the start time.":"",
    f:[
      T("title","Title","text"),
      T("kind","Type","select",["Event","Meeting","Appointment","Social","Travel","Vacation","Day off","Holiday"],()=>D.settings.defKind),
      T("date","Start date","date",0,today),
      T("time","Start time (blank for all day)","time"),
      T("edate","End date (optional, can be a later day)","date"),
      T("etime","End time (optional)","time"),
      T("icon","Icon","select",ICONS),
      T("lead","Show under Upcoming","select",LEADS),
      T("home","Show under Today on Home","select",["Yes","No"],"Yes"),
      T("repeat","Repeats","select",["None","Daily","Weekly","Monthly","Yearly"]),
      T("until","Repeat until (optional)","date"),
      T("place","Location","ref","places"),
      T("people","People","mref","people"),
      T("tags","Tags (comma-separated)","tags"),
      T("url","Link / meeting URL (optional)","text"),
      T("parked","Put in the parking lot","toggle",0,false),
      T("notes","Notes","area")
    ],
    ti:r=>r.title,
    su:r=>{
      const m=r.edate&&r.edate!==r.date;
      const ppl=(r.people||[]).map(id=>pn(id)).filter(x=>x&&x!=="?");
      return j(
        r.sub,
        r.kind&&r.kind!=="Event"?r.kind:"",
        m?(r.time||"")+" "+fmt(r.date)+" to "+(r.etime||"")+" "+fmt(r.edate):r.time?r.time+(r.etime?"–"+r.etime:""):"All day",
        r.repeat&&r.repeat!=="None"?"repeats "+r.repeat.toLowerCase():"",
        r.lead==="0"?"hidden from upcoming":"",
        refName("places",r.place,"at"),
        ppl.length?"with "+ppl.join(", "):""
      );
    }
  },
  tasks:{l:"Task",pl:"Tasks",req:["title"],init:()=>({done:false,priority:D.settings.defPrio||"Important",tags:[],people:[],showFromStart:false,places:[],checklist:[],parentTask:""}),
    chk:(o,id)=>{
      if(o.start&&o.due&&o.start>o.due)return"Suggested start date is after the due date.";
      if(o.parentTask){
        if(o.parentTask===id)return"A task cannot be its own parent.";
        let ancestor=o.parentTask,depth=0;
        while(ancestor&&depth<100){
          if(ancestor===id)return"A task cannot be its own ancestor.";
          ancestor=D.tasks.find(t=>t.id===ancestor)?.parentTask;
          depth++;
        }
      }
      return"";
    },
    f:[
      T("title","Task","text"),
      T("description","Description","area"),
      T("priority","Priority","prio",0,()=>D.settings.defPrio||"Important"),
      T("energy","Energy needed","select",["Not set","Quick win","Low energy","Deep focus"],"Not set"),
      T("next","Do next (shows under Now)","toggle",0,false),
      T("parked","Parked (hide from Home and Calendar)","toggle",0,false),
      T("area","Area","ref+","areas"),
      T("places","Locations","mref","places"),
      T("checklist","Checklist","checks"),
      T("project","Project","ref+","projects"),
      T("parentTask","Parent task (optional)","ref","tasks"),
      T("start","Suggested start date (optional)","date"),
      T("showFromStart","Show on Home from start date","toggle",0,false),
      T("due","Due date (optional)","date"),
      T("repeat","Repeats","select",["None","Daily","Weekly","Monthly","Yearly"],"None"),
      T("tags","Tags (comma-separated)","tags"),
      T("event","Linked event (optional)","ref","events"),
      T("people","Linked people (optional)","mref","people"),
      T("notes","Notes","area")
    ],
    ti:r=>r.title,
    su:r=>{
      const t=today(),ov=!r.done&&r.due&&r.due<t;
      const dt=r.due?(ov?"Due "+fmt(r.due)+" ("+diffDays(r.due,t)+"d late)":"Due "+fmt(r.due)):"";
      const st=r.start?"Start "+fmt(r.start)+(r.showFromStart?" (Home)":""):"";
      const cl=r.checklist||[];
      return j(dt,st,refName("events",r.event,"for"),r.energy&&r.energy!=="Not set"?r.energy:"",cl.length?cl.filter(x=>x.done).length+"/"+cl.length+" steps":"",refName("areas",r.area,"in"),r.repeat&&r.repeat!=="None"?"↻ "+r.repeat:"",(r.places||[]).map(id=>refName("places",id,"at")).filter(Boolean).join(", "));
    }
  },
  projects:{l:"Project",pl:"Projects",req:["title"],init:()=>({status:"Active",color:"#5b4bdb"}),sort:byText("title"),
    f:[
      T("title","Project name","text"),
      T("logo","Logo emoji","text"),
      T("img","Or a logo image","img"),
      T("goals","Goals: what does done look like?","area"),
      T("start","Start date","date"),
      T("people","People","mref","people"),
      T("groups","Groups","mref","groups"),
      T("tags","Tags","tags"),
      T("milestones","Milestones","checks"),
      T("area","Area","ref+","areas"),
      T("status","Status","select",["Active","Parking lot","Completed","Archived"],"Active"),
      T("color","Colour","select",PROJ_COLS,"#5b4bdb"),
      T("targetDate","Due date","date"),
      T("notes","Notes","area")
    ],
    ti:r=>(r.logo?r.logo+" ":"")+r.title,
    su:r=>{
      const cnt=D.tasks.filter(k=>k.project===r.id&&!k.done).length;
      const nx=sortTasks(D.tasks.filter(k=>k.project===r.id&&!k.done),"Priority")[0],ms=r.milestones||[];
      return j(r.status||"Active",nx?"Next: "+nx.title:"",ms.length?ms.filter(m=>m.done).length+" of "+ms.length+" milestones":"",cnt?cnt+" open task"+(cnt>1?"s":""):"No open tasks",r.targetDate?"Due "+fmt(r.targetDate):"");
    }
  },
  areas:{l:"Area",pl:"Areas",req:["title"],init:()=>({}),sort:byText("title"),
    f:[T("title","Area (an ongoing responsibility)","text"),T("logo","Logo emoji","text"),T("checklist","Routine checklist","checks"),T("reset","Untick the checklist","select",["Never","Daily","Weekly","Monthly"],"Never"),T("people","People","mref","people"),T("notes","Notes","area")],
    ti:r=>(r.logo?r.logo+" ":"")+r.title,
    su:r=>{const n=D.tasks.filter(k=>isLiveTask(k)&&k.area===r.id).length,c=r.checklist||[];return j(n+" open task"+(n==1?"":"s"),r.reset&&r.reset!=="Never"?"resets "+r.reset.toLowerCase():"",c.length?c.filter(x=>x.done).length+"/"+c.length+" routine":"")}
  },
  habits:{l:"Habit",pl:"Habits",req:["title"],init:()=>({log:[]}),
    f:[
      T("title","Habit","text"),
      T("area","Area","ref","areas"),
      T("freq","How often","select",["Daily","Weekly","Monthly"]),
      T("target","Goal per week or month","number",0,3),
      T("days","Weekly: which days","days"),
      T("mdays","Monthly: which dates (e.g. 1, 15)","text"),
      T("gap","Weekly or monthly: days off in between","select",["0","1","2","3","5","7","14"],"0"),
      T("group","Time of day","select",GR,()=>D.settings.defGroup),
      T("cue","Trigger / cue (optional)","text"),
      T("notes","Notes","area")
    ],
    ti:r=>r.title,su:r=>r.cue||""
  },
  notes:{l:"Note",pl:"Notes",req:["body"],init:()=>({status:"Unprocessed",pinned:"No",tags:[]}),sort:(a,b)=>((b.pinned==="Yes")-(a.pinned==="Yes"))||String(b.created_at||"").localeCompare(String(a.created_at||"")),
    f:[
      T("title","Title (optional)","text"),
      T("body","Note","area"),
      T("category","Category","select",[["","General"],"Idea","Journal","Reference","Meeting","List","Quote"]),
      T("tags","Tags (comma-separated)","tags"),
      T("status","Status","select",["Unprocessed","Processed"],"Unprocessed"),
      T("pinned","Pinned","select",["No","Yes"],"No")
    ],
    ti:r=>(r.pinned==="Yes"?"📌 ":"")+(r.title||r.body.split("\n")[0].slice(0,80)),
    su:r=>j(r.status||"Unprocessed",r.category,parseTags(r.tags).map(x=>"#"+x).join(" "),r.created_at&&Number.isFinite(Date.parse(r.created_at))?fmt(ymd(new Date(r.created_at))):"")
  },
  workouts:{l:"Workout entry",pl:"Fitness log",req:["exercise"],init:()=>({kind:"Strength"}),sort:(a,b)=>(b.date||"").localeCompare(a.date||""),
    f:[
      T("exercise","Exercise / activity","text"),
      T("kind","Activity type","select",["Strength","Cardio","Mobility / Stretch","Sport","Walk / Run","Class","Other"],"Strength"),
      T("date","Date","date",0,today),
      T("sets","Sets","number"),
      T("reps","Reps","number"),
      T("weight","Weight (kg)","number"),
      T("duration","Duration (mins)","number"),
      T("distance","Distance (km)","number"),
      T("rpe","Effort","select",[["","Not set"],"Easy","Moderate","Hard","Max effort"]),
      T("notes","Notes","area")
    ],
    ti:r=>r.exercise,
    su:r=>j(fmt(r.date),r.kind,r.session?r.session.length+" exercises, "+r.sets+" sets":(r.sets&&r.reps?r.sets+" × "+r.reps:""),r.weight?r.weight+" kg":"",r.duration?r.duration+" min":"",r.distance?r.distance+" km":"",r.rpe)
  },
  people:{l:"Person",pl:"People",req:["name"],init:()=>({groups:[],contacts:[],quotes:[]}),sort:byText("name"),
    f:[
      T("name","Name","text"),
      T("nickname","Nickname (optional)","text"),
      T("birthday","Birthday (pick any year if unknown)","date"),
      T("byk","Birth year","select",["Known","Unknown"]),
      T("groups","Groups","mref+","groups"),
      T("contacts","Contact methods","contacts"),
      T("quotes","Memorable quotes","quotes"),
      T("company","Company / organisation (optional)","text"),
      T("notes","Notes","area")
    ],
    ti:r=>r.nickname?`${r.name} “${r.nickname}”`:r.name,
    su:r=>{
      const c=graph()[r.id+"|me"];
      const gs=(r.groups||[]).map(id=>D.groups.find(g=>g.id===id)?.name).filter(Boolean);
      const phone=(Array.isArray(r.contacts)?r.contacts:[]).find(x=>x&&x.kind==="phone"&&String(x.value??"").trim())?.value||"";
      return j(
        r.me?"You":c?rname(c.t,r):"",
        gs.length?gs.join(", "):"",
        r.birthday?"🎂 "+fmt(r.birthday).slice(0,5)+(ageNow(r)?" (age "+ageNow(r)+")":""):"",
        r.company,phone
      );
    }
  },
  groups:{l:"Group",pl:"Groups",req:["name"],init:()=>({kind:"Friendship group",color:"#5b4bdb"}),sort:byText("name"),
    f:[
      T("name","Group name","text"),
      T("kind","Group type","select",GRP_KINDS,"Friendship group"),
      T("color","Colour","select",PROJ_COLS,"#5b4bdb"),
      T("notes","Notes","area")
    ],
    ti:r=>r.name,
    su:r=>{
      const mem=D.people.filter(p=>(p.groups||[]).includes(r.id));
      return j(r.kind,mem.length?mem.length+" member"+(mem.length>1?"s":"")+" ("+mem.slice(0,3).map(p=>p.me?"You":p.nickname||p.name).join(", ")+(mem.length>3?"…":"")+")":"No members yet");
    }
  },
  relTypes:{l:"Relation type",pl:"Relation types",req:["name"],init:()=>({}),sort:byText("name"),
    f:[T("name","Name (neutral)","text"),T("mode","Kind","select",["Directed","Mutual","Group"]),T("inverse","Opposite, for directed types","ref","relTypes"),T("desc","Description","area")],
    ti:r=>r.name,su:r=>j(r.mode,r.desc)
  },
  relRules:{l:"Inheritance rule",pl:"Inheritance rules",req:["a","b","c"],init:()=>({}),sort:(a,b)=>S.relRules.ti(a).localeCompare(S.relRules.ti(b)),
    f:[T("a","If X is this of Y","ref","relTypes"),T("b","and Y is this of Z","ref","relTypes"),T("c","then X is this of Z","ref","relTypes")],
    ti:r=>tn(r.a)+" then "+tn(r.b)+" gives "+tn(r.c),
    su:r=>"If X is the "+tn(r.a).toLowerCase()+" of Y and Y is the "+tn(r.b).toLowerCase()+" of Z, then X is the "+tn(r.c).toLowerCase()+" of Z"
  },
  places:{l:"Location",pl:"Locations",req:["name"],init:()=>({contacts:[]}),sort:byText("name"),
    f:[
      T("name","Name","text"),
      T("category","Category","select",[["","Not set"],"Home","Work","Cafe / Restaurant","Shop","Park / Outdoors","Gym / Sport","Health","Friend / Family","Travel","Other"]),
      T("contacts","Contact methods","contacts"),
      T("suburb","Suburb / City","text"),
      T("url","Website / Maps link (optional)","text"),
      T("notes","Notes","area")
    ],
    ti:r=>r.name,su:r=>{
      const address=(Array.isArray(r.contacts)?r.contacts:[]).find(x=>x&&x.kind==="address"&&String(x.value??"").trim())?.value||"";
      return j(r.category,address,r.suburb);
    }
  },
  recipes:{l:"Recipe",pl:"Recipes",req:["title"],init:()=>({}),sort:byText("title"),
    f:[
      T("title","Recipe","text"),
      T("mealType","Meal type","select",[["","Not set"],"Breakfast","Lunch","Main meal","Snack","Dessert","Side","Drink"]),
      T("cuisine","Cuisine / style (optional)","text"),
      T("serves","Serves","number"),
      T("prepTime","Prep time (mins)","number"),
      T("cookTime","Cook time (mins)","number"),
      T("dietary","Dietary / tags (optional)","text"),
      T("source","Source / URL (optional)","text"),
      T("ingr","Ingredients","ingr"),
      T("method","Method","area")
    ],
    ti:r=>r.title,
    su:r=>{
      const tot=(Number(r.prepTime)||0)+(Number(r.cookTime)||0);
      return j(r.mealType,r.cuisine,r.serves?"Serves "+r.serves:"",tot?tot+" min":"",r.dietary);
    }
  }
};


/* ---------------- RELATIONSHIPS & DATA MIGRATION ---------------- */
const RT=[
  ["parent","Parent","child","Directed","Is a parent of the other person."],
  ["child","Child","parent","Directed","Is a child of the other person."],
  ["sibling","Sibling","sibling","Mutual","Shares both parents with the other person."],
  ["halfsib","Half-sibling","halfsib","Mutual","Shares one parent with the other person."],
  ["spouse","Spouse","spouse","Mutual","Married to the other person."],
  ["partner","Partner","partner","Mutual","In a relationship with the other person."],
  ["grandparent","Grandparent","grandchild","Directed","Parent of the other person’s parent."],
  ["grandchild","Grandchild","grandparent","Directed","Child of the other person’s child."],
  ["auncle","Aunt or uncle","nibling","Directed","Sibling of the other person’s parent."],
  ["nibling","Niece or nephew","auncle","Directed","Child of the other person’s sibling."],
  ["cousin","Cousin","cousin","Mutual","Child of the other person’s aunt or uncle."],
  ["parentinlaw","Parent-in-law","childinlaw","Directed","Parent of the other person’s spouse."],
  ["childinlaw","Child-in-law","parentinlaw","Directed","Spouse of the other person’s child."],
  ["friend","Friend","friend","Mutual","A friend."]
];
const RR=[["parent","parent","grandparent"],["child","child","grandchild"],["child","sibling","nibling"],["child","halfsib","nibling"],["sibling","parent","auncle"],["halfsib","parent","auncle"],["child","auncle","cousin"],["child","parent","sibling"],["sibling","sibling","sibling"],["parent","sibling","parent"],["parent","spouse","parentinlaw"],["spouse","child","childinlaw"]];
const rt=id=>D.relTypes.find(x=>x.id===id),tn=id=>rt(id)?rt(id).name:"?";
const inv=id=>{const t=rt(id);return t&&t.mode==="Directed"&&t.inverse?t.inverse:id};
const pn=id=>{const q=D.people.find(x=>x.id===id);return q?(q.me?"you":q.nickname||q.name):"?"};
const rname=id=>{const t=rt(id);return t?t.name:id};

function graph(){
  if(G)return G;
  const E={},ex=new Set(),put=(a,b,t,s)=>{E[a+"|"+b]={a,b,t,s}};
  D.rels.filter(r=>!r.grp).forEach(r=>{ex.add(r.a+"|"+r.b);ex.add(r.b+"|"+r.a);if(r.type){put(r.a,r.b,r.type,"you");put(r.b,r.a,inv(r.type),"you")}});
  for(let n=0;n<3;n++){
    let ch=0;const L=Object.values(E),bySourceType=new Map();
    L.forEach(y=>{const key=y.a+"|"+y.t,list=bySourceType.get(key)||[];list.push(y);bySourceType.set(key,list)});
    D.relRules.forEach(u=>L.forEach(x=>{
      if(x.t!==u.a)return;
      (bySourceType.get(x.b+"|"+u.b)||[]).forEach(y=>{
        if(x.a===y.b)return;const k=x.a+"|"+y.b;if(ex.has(k)||E[k])return;
        put(x.a,y.b,u.c,"inherited");put(y.b,x.a,inv(u.c),"inherited");ch++;
      });
    }));
    if(!ch)break;
  }
  return G=E;
}
const clr=(a,b)=>{D.rels=D.rels.filter(r=>r.grp||!((r.a===a&&r.b===b)||(r.a===b&&r.b===a)));invalidateGraph()};

/* ---------------- HABIT STATS & STREAKS ---------------- */
const habFreq=h=>h.freq||(Number(h.target)===7||!h.target?"Daily":"Weekly");
function habStat(h){
  const t=today(),dt=pd(t),log=h.log||[],f=habFreq(h),tgt=f==="Daily"?7:Math.max(1,Number(h.target)||1),mo=f==="Monthly";
  const from=mo?t.slice(0,8)+"01":weekStart(t),len=mo?new Date(dt.getFullYear(),dt.getMonth()+1,0).getDate():7;
  const el=Math.round((dt-pd(from))/864e5),done=log.filter(x=>x>=from&&x<=t).length,exp=Math.floor(tgt*el/len);
  const n=done===0?"not started":done>=exp?"on track":"behind";
  return{c:done===0?"var(--grey)":done>=exp?"var(--g)":"var(--am)",n,txt:f==="Daily"?done+" of 7 days this week":done+" of "+tgt+(mo?" this month":" this week")};
}
function habStreak(h){
  const log=[...new Set(h.log||[])].sort(),rest=[...new Set(h.rest||[])];
  const f=habFreq(h);
  const tgt=f==="Daily"?1:Math.max(1,Number(h.target)||1);
  if(!log.length)return{cur:0,best:0,unit:f==="Daily"?"d":f==="Weekly"?"w":"m",total:0};
  const t=today();
  if(f==="Daily"){
    const lg=new Set(log),set=new Set([...log,...rest]);
    let cur=0,d=set.has(t)?t:set.has(add(t,-1))?add(t,-1):null;
    while(d&&set.has(d)){if(lg.has(d))cur++;d=add(d,-1)}
    const timeline=[...new Set([...log,...rest])].sort();let best=0,run=0,prev=null;
    timeline.forEach(d=>{if(!prev||diffDays(prev,d)!==1)run=0;if(lg.has(d)){run++;if(run>best)best=run}prev=d});
    return{cur,best,unit:"d",total:log.length};
  }
  const weekly=f==="Weekly",keyFor=d=>weekly?weekStart(d):d.slice(0,7),previous=key=>weekly?add(key,-7):prevMo(key),periods=new Map();
  const period=key=>{if(!periods.has(key))periods.set(key,{done:new Set(),days:new Set()});return periods.get(key)};
  log.forEach(d=>{const p=period(keyFor(d));p.done.add(d);p.days.add(d)});rest.forEach(d=>{period(keyFor(d)).days.add(d)});
  const qualified=p=>!!p&&p.days.size>=tgt,current=keyFor(t);
  let cur=0,key=qualified(periods.get(current))?current:previous(current);const visited=new Set();
  while(qualified(periods.get(key))&&!visited.has(key)){
    visited.add(key);if(periods.get(key).done.size>0)cur++;key=previous(key);
  }
  let best=0,run=0,prev=null;
  [...periods.keys()].sort().forEach(k=>{
    const p=periods.get(k);if(prev&&previous(k)!==prev)run=0;
    if(!qualified(p))run=0;else if(p.done.size>0){run++;if(run>best)best=run}
    prev=k;
  });
  return{cur,best,unit:weekly?"w":"m",total:log.length};
}
function px7Bar(h){
  const t=today(),set=new Set(h.log||[]);
  let out='<div class="px7" aria-label="Last 7 days">';
  for(let i=6;i>=0;i--){
    const d=add(t,-i);
    out+=`<i class="${set.has(d)?"on":""} ${i===0?"td":""}" title="${fmt(d)}"></i>`;
  }
  return out+"</div>";
}


const APP_VERSION="v41";
const WIP=4;

const cnt=x=>["tasks","habits","projects","events","notes","people","areas","groups","places","recipes","workouts","routines"].reduce((s,k)=>s+(Array.isArray(x[k])?x[k].length:0),0);

function nextDue(d,rep){
  if(typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d))return"";
  const q=pd(d);if(Number.isNaN(q.getTime())||ymd(q)!==d)return"";
  const r=normRepeat(rep);if(!["daily","weekly","monthly","yearly"].includes(r))return"";
  const t=today();
  if(r==="daily"||r==="weekly"){
    const step=r==="daily"?1:7,intervals=Math.max(1,Math.floor(diffDays(d,t)/step)+1);
    return add(d,intervals*step);
  }
  const step=r==="monthly"?1:12,monthDelta=(+t.slice(0,4)-q.getFullYear())*12+(+t.slice(5,7)-1-q.getMonth());
  const atInterval=n=>{
    const m=new Date(q.getFullYear(),q.getMonth()+n*step,1);
    m.setDate(Math.min(q.getDate(),new Date(m.getFullYear(),m.getMonth()+1,0).getDate()));
    return ymd(m);
  };
  const n=Math.max(1,Math.floor(monthDelta/step));let x=atInterval(n);
  if(x<=t)x=atInterval(n+1);
  return x;
}

const taskProjectsOn=(k,s)=>{const repeat=normRepeat(k.repeat);return!!(k.due&&repeat!=="none"&&starts({...k,date:k.due,until:k.until,repeat},s))};

function deleteEntity(type,id){
  if(id==="me"||!Array.isArray(D[type]))return false;
  if(["people","rels","relTypes","relRules"].includes(type))invalidateGraph();
  if(["workouts","routines"].includes(type))invalidateSets();
  D[type]=D[type].filter(x=>x.id!==id);
  const now=new Date().toISOString();
  const clearRef=(arr,key)=>(arr||[]).forEach(x=>{
    let changed=false;
    if(Array.isArray(x[key])){
      const filtered=x[key].filter(v=>v!==id);
      if(filtered.length!==x[key].length){x[key]=filtered;changed=true}
    }else if(x[key]===id){x[key]="";changed=true}
    if(changed)x.updated_at=now;
  });
  const pruneSavedFilters=()=>Object.values(D.settings?.lv||{}).forEach(st=>{
    if(!st||!st.f||typeof st.f!=="object")return;
    Object.keys(st.f).forEach(key=>{
      const value=st.f[key];
      if(Array.isArray(value)&&value.includes(id))st.f[key]=value.filter(v=>v!==id);
      else if(value===id)st.f[key]="";
    });
  });
  if(type==="tasks")clearRef(D.tasks,"parentTask");
  else if(type==="people"){
    D.rels=D.rels.filter(x=>x.a!==id&&x.b!==id);
    ["tasks","events","projects","areas"].forEach(k=>clearRef(D[k],"people"));
  }else if(type==="projects"){
    clearRef(D.tasks,"project");taskFilt=taskFilt.filter(x=>x!=="p:"+id);
  }else if(type==="events")clearRef(D.tasks,"event");
  else if(type==="groups"){clearRef(D.people,"groups");clearRef(D.projects,"groups")}
  else if(type==="areas")["tasks","projects","habits"].forEach(k=>clearRef(D[k],"area"));
  else if(type==="places"){
    clearRef(D.tasks,"places");clearRef(D.events,"place");taskFilt=taskFilt.filter(x=>x!=="l:"+id);
  }else if(type==="routines")clearRef(D.workouts,"routine");
  else if(type==="relTypes"){
    D.rels=D.rels.filter(r=>r.type!==id);
    D.relRules=D.relRules.filter(u=>u.a!==id&&u.b!==id&&u.c!==id);
    D.relTypes.forEach(t=>{if(t.inverse===id){t.inverse="";t.updated_at=now}});
  }
  pruneSavedFilters();
  return true;
}

const fresh=o=>{const d={areas:[],events:[],habits:[],tasks:[],projects:[],workouts:[],routines:[],people:[],groups:[],places:[],recipes:[],notes:[],days:{},rels:[],relTypes:[],relRules:[],settings:{...DEF},...o};d.settings={...DEF,...d.settings};return d};

const dedupeMergeValues=a=>[...new Map(a.map(x=>[JSON.stringify(x),x])).values()].sort((x,y)=>String(x.d||x).localeCompare(String(y.d||y)));
const setMergeValue=(target,field,value)=>{
  if(field==="__proto__")Object.defineProperty(target,field,{value,writable:true,enumerable:true,configurable:true});
  else target[field]=value;
};
const displayName=(collection,item)=>{
  if(collection==="days")return String(item);
  if(collection==="rels")return`Relationship: ${item?.a||"?"}→${item?.b||"?"}`;
  if(item&&S[collection]?.ti)return S[collection].ti(item);
  return item?.title||item?.name||item?.id||"Item";
};
function diffMerge(L,I){
  const result={added:[],updated:[],unchanged:[],logMerged:[]};
  Object.keys(I).forEach(k=>{
    if(k==="settings")return;
    if(k==="days"){
      const localDays=L.days||{};
      Object.keys(I.days||{}).forEach(d=>{
        const display=d+": "+displayName(k,I.days[d]);
        if(!localDays[d])result.added.push({collection:k,key:d,item:I.days[d],display});
        else result.unchanged.push({collection:k,key:d,item:I.days[d],existing:localDays[d],conflict:localDays[d]!==I.days[d],skipped:true,display});
      });
      return;
    }
    if(!Array.isArray(I[k]))return;
    const localArray=L[k]||[];
    I[k].forEach(it=>{
      const mine=it&&it.id?localArray.find(x=>x.id===it.id):localArray.find(x=>JSON.stringify(x)===JSON.stringify(it));
      if(!mine){result.added.push({collection:k,item:it,display:displayName(k,it)});return}
      if(!it.id){result.unchanged.push({collection:k,item:it});return}
      const newer=(it.updated_at||"")>(mine.updated_at||""),union=k==="habits"||k==="routines",logChanges={};
      if(union){
        for(const field of ["log","rest"]){
          const existing=Array.isArray(mine[field])?mine[field]:[],incoming=Array.isArray(it[field])?it[field]:[];
          let to;
          if(existing.length||incoming.length)to=dedupeMergeValues([...existing,...incoming]);
          else to=newer&&Object.hasOwn(it,field)?it[field]:mine[field];
          if(JSON.stringify(to)!==JSON.stringify(mine[field]))setMergeValue(logChanges,field,{from:mine[field],to});
        }
      }
      if(newer){
        const changes={...logChanges};
        Object.keys(it).forEach(field=>{
          if(union&&(field==="log"||field==="rest"))return;
          if(JSON.stringify(it[field])!==JSON.stringify(mine[field]))setMergeValue(changes,field,{from:mine[field],to:it[field]});
        });
        if(Object.keys(changes).length)result.updated.push({collection:k,item:it,existing:mine,changes,display:displayName(k,it)});
        else result.unchanged.push({collection:k,item:it});
      }else{
        const fields=Object.keys(logChanges);
        if(fields.length)result.logMerged.push({collection:k,item:mine,existing:mine,fields,changes:logChanges,display:displayName(k,mine)});
        else result.unchanged.push({collection:k,item:it});
      }
    });
  });
  return result;
}

function mergeData(L,I){
  let added=0,updated=0;
  const graphChanged=["people","rels","relTypes","relRules"].some(k=>Array.isArray(I[k])&&I[k].length),setsChanged=["workouts","routines"].some(k=>Array.isArray(I[k])&&I[k].length);
  Object.keys(I).forEach(k=>{
    if(k==="settings")return; // Local device settings are intentionally retained during merge.
    if(k==="days"){L.days=L.days||{};Object.keys(I.days||{}).forEach(d=>{if(!L.days[d]){L.days[d]=I.days[d];added++}});return}
    if(!Array.isArray(I[k]))return;
    L[k]=L[k]||[];
    I[k].forEach(it=>{
      const mine=it&&it.id?L[k].find(x=>x.id===it.id):L[k].find(x=>JSON.stringify(x)===JSON.stringify(it));
      if(!mine){L[k].push(it);added++;return}
      if(!it.id)return;
      const keep=(k==="habits"||k==="routines")?["log","rest"].map(f=>[f,Array.isArray(mine[f])?mine[f]:[]]):[];
      if((it.updated_at||"")>(mine.updated_at||"")){Object.keys(it).forEach(field=>setMergeValue(mine,field,it[field]));updated++}
      keep.forEach(([f,v])=>{const incoming=Array.isArray(it[f])?it[f]:[];if(v.length||incoming.length)mine[f]=dedupeMergeValues([...v,...incoming])});
    });
  });
  if(graphChanged)invalidateGraph();if(setsChanged)invalidateSets();
  return{added,updated};
}

function resetAreas(){
  const t=today(),wk=weekStart(t);let ch=false;
  D.areas.forEach(a=>{
    const k={Daily:t,Weekly:wk,Monthly:t.slice(0,7)}[a.reset];if(!k||a.rk===k)return;
    if(a.rk)(a.checklist||[]).forEach(x=>x.done=false);
    a.rk=k;ch=true;
  });
  return ch;
}

function sortTasks(list,by){
  return [...list].sort((a,b)=>{
    if(by==="Priority"){
      const d=PRIO_INFO[normPrio(a.priority)].ord-PRIO_INFO[normPrio(b.priority)].ord;
      return d||((a.due||"9")<(b.due||"9")?-1:(a.due||"9")>(b.due||"9")?1:a.title.localeCompare(b.title));
    }
    if(by==="Due date")return (a.due||"9").localeCompare(b.due||"9")||(PRIO_INFO[normPrio(a.priority)].ord-PRIO_INFO[normPrio(b.priority)].ord);
    if(by==="Start date")return (a.start||"9").localeCompare(b.start||"9")||(PRIO_INFO[normPrio(a.priority)].ord-PRIO_INFO[normPrio(b.priority)].ord);
    if(by==="Title")return a.title.localeCompare(b.title);
    if(by==="Project"){
      const pa=D.projects.find(x=>x.id===a.project)?.title||"zzz",pb=D.projects.find(x=>x.id===b.project)?.title||"zzz";
      return pa.localeCompare(pb)||(PRIO_INFO[normPrio(a.priority)].ord-PRIO_INFO[normPrio(b.priority)].ord);
    }
    return (b.created_at||"").localeCompare(a.created_at||"");
  });
}


const isDaily=h=>habFreq(h)==="Daily";
function habDue(h){
  const t=today();
  if(isDaily(h))return{show:true};
  const mo=h.freq==="Monthly",gap=Number(h.gap)||0,log=[...new Set(h.log||[])].sort();
  const last=log.filter(d=>d<t).pop(),ready=last?add(last,gap+1):"";
  const days=mo?String(h.mdays||"").split(/\D+/).map(Number).filter(Boolean):(h.days||[]);
  let due;
  if(days.length){
    const made=h.created_at?ymd(new Date(h.created_at)):t;
    let d=add(t,-62),owed=[],early=false;if(made>d)d=made;
    for(;d<=t;d=add(d,1)){
      if(days.includes(mo?pd(d).getDate():pd(d).getDay())){
        if(early)early=false;else owed=[...owed,d].slice(-days.length);
      }
      if(d<t&&(log.includes(d)||(h.rest||[]).includes(d))){if(owed.length)owed.shift();else early=true}
    }
    if(!owed.length)return{show:false};
    due=owed[0]>ready?owed[0]:ready;
  }else{
    const every=Math.max(gap+1,Math.floor((mo?30:7)/(Number(h.target)||1)));
    due=last?add(last,every):t;
  }
  return{show:due<=t,late:due<t};
}
const habitScheduledOn=(h,s)=>{
  if((h.rest||[]).includes(s))return false;
  const d=pd(s),f=habFreq(h);
  if(f==="Weekly")return(h.days||[]).map(Number).includes(d.getDay());
  if(f==="Monthly")return String(h.mdays||"").split(/\D+/).map(Number).filter(Boolean).includes(d.getDate());
  return false;
};
const onHome=h=>(h.log||[]).includes(today())||(!(h.rest||[]).includes(today())&&habDue(h).show);

const PLANS={Blank:[],"Full body":["Squat","Bench press","Bent-over row","Overhead press","Romanian deadlift"],Push:["Bench press","Overhead press","Incline dumbbell press","Triceps pushdown"],Pull:["Deadlift","Lat pulldown","Seated row","Biceps curl"],Legs:["Squat","Leg press","Romanian deadlift","Calf raise"]};
let setsCache=null;
const invalidateSets=()=>{setsCache=null};
const allSets=()=>{
  if(setsCache)return setsCache;
  const out=[];
  D.workouts.forEach(w=>{
    (w.session||[]).forEach(e=>(e.sets||[]).forEach(s=>out.push({n:e.n,r:+s.r||0,w:+s.w||0,d:w.date||""})));
    if(!w.session&&w.exercise&&+w.weight>0&&+w.reps>0){
      const sets=+w.sets,count=Number.isFinite(sets)?Math.max(1,Math.floor(sets)):1;
      for(let i=0;i<count;i++)out.push({n:w.exercise,r:+w.reps,w:+w.weight,d:w.date||""});
    }
  });
  (D.routines||[]).forEach(x=>(x.log||[]).forEach(l=>l.ex.forEach(e=>{const ss=e.sets&&e.sets.length?e.sets:Array.from({length:+e.s||1},()=>e);ss.forEach(s=>out.push({n:e.n,r:+s.r||0,w:+s.w||0,d:l.d||""}))})));
  return setsCache=out.filter(s=>s.w>0&&s.r>0);
};
const sessionVolume=ents=>(ents||[]).reduce((sum,e)=>sum+(e.sets||[]).reduce((n,s)=>n+(+s.r||0)*(+s.w||0),0),0);
const prsOf=n=>{const m={};allSets().filter(s=>s.n===n).forEach(s=>{if(!m[s.r]||s.w>m[s.r].w)m[s.r]={w:s.w,d:s.d}});return m};
const exNames=()=>[...new Set(allSets().map(s=>s.n))].sort();
const lastSets=n=>{const e=allSets().filter(s=>s.n===n).sort((a,b)=>a.d.localeCompare(b.d));return e.length?e.filter(s=>s.d===e[e.length-1].d):null};
const prLine=(n,max)=>{const m=prsOf(n),k=Object.keys(m).map(Number).sort((a,b)=>a-b);return k.slice(0,max||99).map(q=>q+" × "+m[q].w+" kg").join(" · ")};

function icsEscape(value){return String(value||"").replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;")}
// Relationship graph cache (invalidated on save)
let G=null;
const invalidateGraph=()=>{G=null;birthdayMaps.clear()};
// Task list filter state (shared with deleteEntity)
let taskFilt=[];
const setTaskFilt=v=>{taskFilt=v};
const setD=v=>{D=v;invalidateGraph();invalidateSets()};
// Pure iCalendar line builder (download handled in views)
const foldICSLine=line=>{
  const encoder=new TextEncoder();let out="",current="",octets=0,limit=75;
  for(const char of String(line)){
    const size=encoder.encode(char).length;
    if(octets+size>limit){out+=current+"\r\n ";current="";octets=0;limit=74}
    current+=char;octets+=size;
  }
  return out+current;
};
function buildICSLines(filter={}){
  const options=filter&&typeof filter==="object"?filter:{},eventIds=Array.isArray(options.eventIds)&&options.eventIds.length?options.eventIds:null,kinds=Array.isArray(options.kinds)&&options.kinds.length?options.kinds:null,dateFrom=typeof options.dateFrom==="string"?options.dateFrom:"",dateTo=typeof options.dateTo==="string"?options.dateTo:"";
  const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Perkylate//Personal Calendar//EN","CALSCALE:GREGORIAN"];
  const addEvent=(uid,title,start,extra=[],startTime="",end="",endTime="")=>{
    if(!start)return;
    const dt=(date,time)=>date.replace(/-/g,"")+(time?"T"+time.replace(/:/g,"")+"00":"");
    const startLine=startTime?"DTSTART:"+dt(start,startTime):"DTSTART;VALUE=DATE:"+dt(start,"");
    const endLine=end?(startTime?"DTEND:"+dt(end,endTime||"23:59"):"DTEND;VALUE=DATE:"+dt(end,"")):"";
    lines.push("BEGIN:VEVENT","UID:"+uid+"@perkylate","DTSTAMP:"+stamp,startLine,...(endLine?[endLine]:[]),"SUMMARY:"+icsEscape(title),...extra,"END:VEVENT");
  };
  D.events.filter(e=>{
    if(e.parked)return false;
    if(eventIds&&!eventIds.includes(e.id))return false;
    if(dateFrom&&e.date<dateFrom)return false;
    if(dateTo&&e.date>dateTo)return false;
    if(kinds&&!kinds.includes(e.kind||"Event"))return false;
    return true;
  }).forEach(e=>{
    const extra=[];
    const repeat=normRepeat(e.repeat);
    if(repeat!=="none"){
      const freq=({daily:"DAILY",weekly:"WEEKLY",monthly:"MONTHLY",yearly:"YEARLY"})[repeat];
      if(freq){
        // RFC 5545: UNTIL must match DTSTART value type — date for all-day, floating local time otherwise
        const until=e.until?(e.time?e.until.replace(/-/g,"")+"T235959":e.until.replace(/-/g,"")):"";
        extra.push("RRULE:FREQ="+freq+(until?";UNTIL="+until:""));
      }
    }
    if(e.notes)extra.push("DESCRIPTION:"+icsEscape(e.notes));
    if(e.place){const p=D.places.find(x=>x.id===e.place);if(p?.name)extra.push("LOCATION:"+icsEscape(p.name))}
    // RFC 5545: all-day DTEND is exclusive, so add one day; timed events keep their end
    const end=e.time?(e.edate||(e.etime?e.date:"")):add(e.edate||e.date,1);
    addEvent(e.id,e.title,e.date,extra,e.time||"",end,e.etime||"");
  });
  if(options.includeBirthdays!==false&&!eventIds)D.people.filter(p=>p.birthday).forEach(p=>addEvent("birthday-"+p.id,(p.nickname||p.name)+" birthday",p.birthday,["RRULE:FREQ=YEARLY"]));
  lines.push("END:VCALENDAR");
  return lines.map(foldICSLine);
}
function buildSingleEventICS(eventId){return buildICSLines({eventIds:[eventId],includeBirthdays:false})}


export { $, esc, K, DEF, D, normStore, pickStoreEntry, toast, p2, ymd, pd, today, fmt, add, diffDays, dname, ws, weekStart, starts, occurs, eventsOn, eventsForDates, DT, DS, pubHol, dayType, PRIO_LIST, PRIO_INFO, normPrio, EK, GR, byText, parseTags, parseQuickInput, scaleQuantity, recipeChecklist, fitnessCSV, recipesMarkdown, tasksMarkdown, allTags, S, SCHEMA_VERSION, cleanPhoneForDial, cleanEmailForMailto, cleanAddressForMaps, RT, RR, pn, rname, graph, clr, habFreq, habStat, habStreak, px7Bar, APP_VERSION, WIP, cnt, nextDue, taskProjectsOn, deleteEntity, fresh, mergeData, diffMerge, resetAreas, sortTasks, isLiveTask, isDaily, habDue, habitScheduledOn, onHome, PLANS, allSets, invalidateSets, sessionVolume, prsOf, exNames, lastSets, prLine, invalidateGraph, taskFilt, setTaskFilt, setD, snapshotCollection, snapshotDelete, buildICSLines, buildSingleEventICS, undoDepth, pushUndo, popUndo, runUndoableAction, clearUndo, setUndoRestore };
