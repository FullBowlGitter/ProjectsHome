import { esc } from "./core.js";
import { cleanPhoneForDial, cleanEmailForMailto, cleanAddressForMaps } from "./contact-utils.js";

export const action = (href, label) => `<a class="sm action-link" href="${esc(href)}">${esc(label)}</a>`;
export const mapHref = query => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);

const contactAction = (contact, mapHint = "") => {
  if (!contact || typeof contact !== "object") return "";
  const raw = String(contact.value ?? ""), label = String(contact.label || "").trim();
  if (contact.kind === "phone") {
    const value = cleanPhoneForDial(raw);
    return value ? action("tel:" + value, `📞 ${label || "Call"}: ${raw}`) : "";
  }
  if (contact.kind === "email") {
    const value = cleanEmailForMailto(raw);
    return value ? action("mailto:" + value, `✉️ ${label || "Email"}: ${raw}`) : "";
  }
  if (contact.kind === "address") {
    const query = cleanAddressForMaps([cleanAddressForMaps(raw), cleanAddressForMaps(mapHint)].filter(Boolean).join(", "));
    return query ? action(mapHref(query), `📍 ${label || "Maps"}: ${raw}`) : "";
  }
  return "";
};

export const contactActions = (record, mapHint = "", kinds = ["phone", "email", "address"]) => (Array.isArray(record.contacts) ? record.contacts : [])
  .filter(contact => contact && kinds.includes(contact.kind))
  .map(contact => contactAction(contact, mapHint))
  .filter(Boolean);

export const contactFormValue = element => [...element.querySelectorAll(".contact-row")].map(row => ({
  id: row.dataset.cid || crypto.randomUUID(),
  kind: row.querySelector('[data-c="kind"]').value,
  label: row.querySelector('[data-c="label"]').value.trim(),
  value: row.querySelector('[data-c="value"]').value.trim(),
})).filter(contact => contact.value);

export const quoteFormValue = element => [...element.querySelectorAll(".quote-row")].map(row => ({
  id: row.dataset.qid || crypto.randomUUID(),
  text: row.querySelector('[data-q="text"]').value,
  context: row.querySelector('[data-q="context"]').value,
})).filter(quote => quote.text.trim());

export const peopleQuoteItems = record => (Array.isArray(record?.quotes) ? record.quotes : [])
  .filter(quote => quote && typeof quote === "object" && String(quote.text ?? "").trim())
  .map(quote => `<div class="quote-display"><div>${esc(quote.text)}</div>${String(quote.context ?? "").trim() ? `<small class="quote-context">${esc(quote.context)}</small>` : ""}</div>`);

export const safeImageSrc = value => {
  const source = String(value ?? "");
  return /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z\d+/=]*$/i.test(source) ? source : "";
};

export const detailHeading = (type, record, title) => {
  const image = safeImageSrc(record.img);
  return `${type === "projects" && image ? `<img class="detail-logo" alt="" width="48" height="48" src="${esc(image)}">` : ""}${esc(title)}`;
};
