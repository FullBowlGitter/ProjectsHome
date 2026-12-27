import { esc, EK } from "./core.js";

export const evIc = record => {
  const kind = EK[record.kind] || EK.Event;
  return `<span class="ic" style="--c:${esc(kind[1])}">${esc(record.icon || kind[0])}</span>`;
};

export const sec = (title, html, color = "") => html ? `<section class="grp"${color ? ` style="--gc:${color}"` : ""}><h3>${title}</h3>${html}</section>` : "";

export const editButton = (type, id, body, derived = false) => `<button type="button" class="card-open" data-a="edit" data-type="${esc(type)}" data-id="${esc(id)}"${derived ? ' data-derived="1"' : ""}>${body}</button>`;

export const navPill = (type, id, className, body, color = "") => `<button type="button" class="pill pill-link ${className}" data-nav-type="${esc(type)}" data-nav-id="${esc(id)}"${color ? ` style="--c:${esc(color)}"` : ""}>${body}</button>`;
