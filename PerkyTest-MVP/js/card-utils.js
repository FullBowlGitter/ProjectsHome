import { esc, eventKind } from "./core.js";

export const evIc = record => {
  const kind = eventKind(record.kind);
  return `<span class="ic" style="--c:${esc(kind[1])}">${esc(record.icon || kind[0])}</span>`;
};

export const safeColor = (value, fallback = "var(--acc)") => {
  const color = String(value ?? "");
  return /^(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|var\(--[a-z\d-]+\))$/i.test(color) ? color : fallback;
};

export const sec = (title, html, color = "") => html ? `<section class="grp"${color ? ` style="--gc:${esc(safeColor(color))}"` : ""}><h3>${esc(title)}</h3>${html}</section>` : "";

export const editButton = (type, id, body, derived = false) => `<button type="button" class="card-open" data-a="edit" data-type="${esc(type)}" data-id="${esc(id)}"${derived ? ' data-derived="1"' : ""}>${body}</button>`;

export const navPill = (type, id, className, body, color = "") => `<button type="button" class="pill pill-link ${esc(className)}" data-nav-type="${esc(type)}" data-nav-id="${esc(id)}"${color ? ` style="--c:${esc(safeColor(color))}"` : ""}>${body}</button>`;
