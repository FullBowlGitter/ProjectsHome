import { S, parseTags } from "./core.js";

export const globalSearchText = (type, record) => {
  const title = type === "routines" ? record.title : S[type].ti(record);
  const summary = type === "routines" ? (record.ex || []).map(exercise => exercise.n).join(" ") : S[type].su(record);
  const contacts = (Array.isArray(record.contacts) ? record.contacts : []).map(contact => [contact?.label, contact?.value].filter(Boolean).join(" ")).join(" ");
  const quotes = type === "people" ? (Array.isArray(record.quotes) ? record.quotes : []).map(quote => [quote?.text, quote?.context].filter(Boolean).join(" ")).join(" ") : "";
  return [title, summary, record.nickname, record.notes, record.body, (record.ingr || []).map(ingredient => ingredient.t).join(" "), (record.checklist || []).map(item => item.t).join(" "), parseTags(record.tags).join(" "), contacts, quotes].filter(Boolean).join(" ").toLowerCase();
};
