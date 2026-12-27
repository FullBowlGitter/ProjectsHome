import { D } from "./model.js";

export const RT = [
  ["parent", "Parent", "child", "Directed", "Is a parent of the other person."],
  ["child", "Child", "parent", "Directed", "Is a child of the other person."],
  ["sibling", "Sibling", "sibling", "Mutual", "Shares both parents with the other person."],
  ["halfsib", "Half-sibling", "halfsib", "Mutual", "Shares one parent with the other person."],
  ["spouse", "Spouse", "spouse", "Mutual", "Married to the other person."],
  ["partner", "Partner", "partner", "Mutual", "In a relationship with the other person."],
  ["grandparent", "Grandparent", "grandchild", "Directed", "Parent of the other person’s parent."],
  ["grandchild", "Grandchild", "grandparent", "Directed", "Child of the other person’s child."],
  ["auncle", "Aunt or uncle", "nibling", "Directed", "Sibling of the other person’s parent."],
  ["nibling", "Niece or nephew", "auncle", "Directed", "Child of the other person’s sibling."],
  ["cousin", "Cousin", "cousin", "Mutual", "Child of the other person’s aunt or uncle."],
  ["parentinlaw", "Parent-in-law", "childinlaw", "Directed", "Parent of the other person’s spouse."],
  ["childinlaw", "Child-in-law", "parentinlaw", "Directed", "Spouse of the other person’s child."],
  ["friend", "Friend", "friend", "Mutual", "A friend."],
];
export const RR = [["parent", "parent", "grandparent"], ["child", "child", "grandchild"], ["child", "sibling", "nibling"], ["child", "halfsib", "nibling"], ["sibling", "parent", "auncle"], ["halfsib", "parent", "auncle"], ["child", "auncle", "cousin"], ["child", "parent", "sibling"], ["sibling", "sibling", "sibling"], ["parent", "sibling", "parent"], ["parent", "spouse", "parentinlaw"], ["spouse", "child", "childinlaw"]];

const rt = id => D.relTypes.find(type => type.id === id);
export const tn = id => rt(id) ? rt(id).name : "?";
const inv = id => {
  const type = rt(id);
  return type && type.mode === "Directed" && type.inverse ? type.inverse : id;
};
export const pn = id => {
  const person = D.people.find(candidate => candidate.id === id);
  return person ? (person.me ? "you" : person.nickname || person.name) : "?";
};
export const rname = id => {
  const type = rt(id);
  return type ? type.name : id;
};

let graphCache = null;
export const invalidateRelationships = () => { graphCache = null; };

export function graph() {
  if (graphCache) return graphCache;
  const output = {}, existing = new Set();
  const put = (a, b, type, source) => { output[a + "|" + b] = { a, b, t: type, s: source }; };
  D.rels.filter(relation => !relation.grp).forEach(relation => {
    existing.add(relation.a + "|" + relation.b);
    existing.add(relation.b + "|" + relation.a);
    if (relation.type) {
      put(relation.a, relation.b, relation.type, "you");
      put(relation.b, relation.a, inv(relation.type), "you");
    }
  });
  for (let depth = 0; depth < 3; depth++) {
    let changed = 0;
    const links = Object.values(output), bySourceType = new Map();
    links.forEach(link => {
      const key = link.a + "|" + link.t, list = bySourceType.get(key) || [];
      list.push(link);
      bySourceType.set(key, list);
    });
    D.relRules.forEach(rule => links.forEach(link => {
      if (link.t !== rule.a) return;
      (bySourceType.get(link.b + "|" + rule.b) || []).forEach(other => {
        if (link.a === other.b) return;
        const key = link.a + "|" + other.b;
        if (existing.has(key) || output[key]) return;
        put(link.a, other.b, rule.c, "inherited");
        put(other.b, link.a, inv(rule.c), "inherited");
        changed++;
      });
    }));
    if (!changed) break;
  }
  return graphCache = output;
}

export const clr = (a, b) => {
  D.rels = D.rels.filter(relation => relation.grp || !((relation.a === a && relation.b === b) || (relation.a === b && relation.b === a)));
  invalidateRelationships();
};

export function syncGroupMembership(groupId, selectedIds, timestamp) {
  const chosen = selectedIds instanceof Set ? selectedIds : new Set(selectedIds);
  D.people.forEach(person => {
    const groups = Array.isArray(person.groups) ? person.groups : [], had = groups.includes(groupId), wanted = chosen.has(person.id);
    if (Array.isArray(person.groups) && had === wanted) return;
    person.groups = wanted ? [...groups, groupId] : groups.filter(id => id !== groupId);
    person.updated_at = timestamp;
  });
}
