import { SCHEMA_VERSION, K, DEF, D, replaceD, fresh, APP_VERSION, WIP } from "./model.js";
import { DT, DS, PRIO_LIST, PRIO_INFO, normPrio, PROJ_COLS, GRP_KINDS, EK, ICONS, LEADS, GR } from "./constants.js";
import { p2, ymd, pd, today, fmt, add, diffDays, dname, j, ws, weekStart } from "./dates.js";
import { cleanPhoneForDial, cleanEmailForMailto, cleanAddressForMaps } from "./contact-utils.js";
import { scaleQuantity, recipeChecklist, fitnessCSV, recipesMarkdown, tasksMarkdown } from "./exporters.js";
import { starts, occurs, nextDue, taskProjectsOn } from "./recurrence.js";
import { parseTags, allTags } from "./tags.js";
import { parseQuickInput } from "./quick-input.js";
import { ageNow, eventsOn, eventsForDates } from "./events.js";
import { pubHol, dayType } from "./calendar.js";
import { habFreq, habStat, habStreak, px7Bar, isDaily, habDue, habitScheduledOn, onHome } from "./habits.js";
import { PLANS, allSets, sessionVolume, prsOf, exNames, lastSets, prLine } from "./fitness.js";
import { RT, RR, tn, pn, rname, graph, clr } from "./relationships.js";
import { buildICSLines, buildSingleEventICS } from "./ics.js";
import { resetAreas } from "./areas.js";
import { invalidateGraph, invalidateSets, invalidateAll } from "./cache.js";

const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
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


/* ---------------- ENTITY SCHEMAS ---------------- */
const T=(k,l,t,o,d)=>({k,l,t,o,d});
const byText=k=>(a,b)=>String(a[k]||"").localeCompare(String(b[k]||""));
const refName=(t,id,pre="")=>{const r=(D[t]||[]).find(x=>x.id===id);return r?(pre?pre+" ":"")+S[t].ti(r):""};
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


const cnt=x=>["tasks","habits","projects","events","notes","people","areas","groups","places","recipes","workouts","routines"].reduce((s,k)=>s+(Array.isArray(x[k])?x[k].length:0),0);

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


let taskFilt=[];
const setTaskFilt=v=>{taskFilt=v};
const setD=v=>{replaceD(v);invalidateAll()};

export { $, esc, K, DEF, D, normStore, pickStoreEntry, toast, p2, ymd, pd, today, fmt, add, diffDays, dname, ws, weekStart, starts, occurs, eventsOn, eventsForDates, DT, DS, pubHol, dayType, PRIO_LIST, PRIO_INFO, normPrio, EK, GR, byText, parseTags, parseQuickInput, scaleQuantity, recipeChecklist, fitnessCSV, recipesMarkdown, tasksMarkdown, allTags, S, SCHEMA_VERSION, cleanPhoneForDial, cleanEmailForMailto, cleanAddressForMaps, RT, RR, pn, rname, graph, clr, habFreq, habStat, habStreak, px7Bar, APP_VERSION, WIP, cnt, nextDue, taskProjectsOn, deleteEntity, fresh, mergeData, diffMerge, resetAreas, sortTasks, isLiveTask, isDaily, habDue, habitScheduledOn, onHome, PLANS, allSets, invalidateSets, sessionVolume, prsOf, exNames, lastSets, prLine, invalidateGraph, taskFilt, setTaskFilt, setD, snapshotCollection, snapshotDelete, buildICSLines, buildSingleEventICS, undoDepth, pushUndo, popUndo, runUndoableAction, clearUndo, setUndoRestore };
