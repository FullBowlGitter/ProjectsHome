export const SCHEMA_VERSION = 4;
export const K = "perkylater-mvp-v1";
export const APP_VERSION = "0.1.0";
export const WIP = 4;

export const DEF = {
  theme: "System", palette: "Indigo Brew", fx: "Full", weekStart: "Monday",
  holidayRegion: "NSW", homeFlow: "Off", defKind: "Event", defGroup: "Anytime",
  defPrio: "Important", energy: "Any", wakeMin: 3, look: "30",
  taskGroup: "Project", taskSort: "Priority", qa1: "areas", qa2: "projects",
  qa3: "routines", schemaVersion: SCHEMA_VERSION,
};

export let D = {
  areas: [], events: [], habits: [], tasks: [], projects: [], workouts: [],
  routines: [], people: [], groups: [], places: [], recipes: [], notes: [],
  days: {}, rels: [], relTypes: [], relRules: [], settings: { ...DEF },
};

export const replaceD = value => { D = value; };

export const fresh = (input = {}) => {
  const data = {
    areas: [], events: [], habits: [], tasks: [], projects: [], workouts: [],
    routines: [], people: [], groups: [], places: [], recipes: [], notes: [],
    days: {}, rels: [], relTypes: [], relRules: [], settings: { ...DEF }, ...input,
  };
  data.settings = { ...DEF, ...data.settings };
  return data;
};
