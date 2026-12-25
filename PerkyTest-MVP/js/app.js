import { D, today, resetAreas, deleteEntity, taskFilt, setTaskFilt, $, toast } from "./core.js";
import { loadLocalFallback, initialiseStorage, setAfterInit, BAD, save } from "./state.js";
import { recovery, tryClose, msRow, addIng, setLogo, fxResize, initTheme, applyTheme, updateFab, WAKE, wakeOn, ask } from "./ui.js";
import { render, globalSearch, capture, A, UNDO, pushUndo, SW, swMake, swReset, openG, lvState, selOf, goTab, fabGo, addRecord, sub } from "./views.js";

function isEditableTarget(el) { return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName); }

export function init() {
  /* ---------------- Global error recovery ---------------- */
  window.addEventListener("error", e => recovery(e.message || "An unexpected error stopped the app."));
  window.addEventListener("unhandledrejection", e => recovery(String(e.reason && e.reason.message || e.reason || "An unexpected error stopped the app.")));
  window.addEventListener("resize", fxResize);

  /* ---------------- Unified keyboard dispatcher (AUD-019) ---------------- */
  document.addEventListener("keydown", async e => {
    const sheetEl = document.querySelector(".sheet");
    // 1. Dialog Tab focus trap
    if (e.key === "Tab" && !$("#askov") && !$("#rec") && sheetEl) {
      const f = [...sheetEl.querySelectorAll('input:not([type=hidden]):not([disabled]),textarea,select,button,summary,[tabindex="0"]')].filter(x => x.offsetParent !== null && !x.hidden);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1 || (i === -1 && !sheetEl.contains(document.activeElement)))) { e.preventDefault(); f[0].focus(); }
      return;
    }
    // 2. Reorder checklist rows with grip arrows
    const g = e.target.closest && e.target.closest(".grip");
    if (g && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault(); const row = g.closest(".row");
      if (e.key === "ArrowUp" && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
      if (e.key === "ArrowDown" && row.nextElementSibling) row.nextElementSibling.after(row);
      g.focus(); return;
    }
    // 3. Enter adds a checklist row in forms
    if (e.key === "Enter" && !e.isComposing && e.target.closest) {
      const row = e.target.closest("[data-cl]>.row");
      if (row && e.target.type !== "checkbox") {
        e.preventDefault();
        row.insertAdjacentHTML("afterend", msRow({}));
        row.nextElementSibling.querySelector("input:not([type=checkbox])").focus();
        return;
      }
    }
    // 4. Delete key on cards + Space/Enter on checklist items
    const card = e.target.closest(".it[data-a=\"edit\"]");
    if (card && e.key === "Delete" && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
      if (card.dataset.derived || card.dataset.id === "me") return;
      e.preventDefault();
      if (await ask("Delete this item?", { ok: "Delete" })) {
        pushUndo();
        if (deleteEntity(card.dataset.type, card.dataset.id)) { save(); render(); toast("Deleted", 1); }
      }
      return;
    }
    const cl = e.target.closest(".clr,[data-cl] .clr");
    if (cl && (e.key === " " || e.key === "Enter")) { e.preventDefault(); cl.click(); return; }
    // 5. Sheet save shortcut
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && sheetEl) {
      const saveBtn = sheetEl.querySelector("#sv,#qs");
      if (saveBtn) { e.preventDefault(); saveBtn.click(); return; }
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // 6. Escape closes the sheet
    if (e.key === "Escape" && sheetEl) { tryClose(); return; }
    // 7. Global shortcuts
    if (isEditableTarget(document.activeElement) || sheetEl) return;
    if (e.key === "/") { e.preventDefault(); globalSearch(); }
    else if (e.key === "c") { e.preventDefault(); capture(); }
  });

  /* ---------------- Drag reorder via grip pointer events ---------------- */
  document.addEventListener("pointerdown", e => {
    const g = e.target.closest && e.target.closest(".grip"); if (!g) return;
    e.preventDefault();
    const row = g.closest(".row"), box = row.parentNode;
    row.classList.add("drag"); g.setPointerCapture(e.pointerId);
    const mv = ev => { const after = [...box.children].filter(x => x !== row).find(s => { const q = s.getBoundingClientRect(); return ev.clientY < q.top + q.height / 2; }); after ? box.insertBefore(row, after) : box.append(row) };
    const up = () => { row.classList.remove("drag"); g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up) };
    g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
  });

  /* ---------------- Swipe to delete ---------------- */
  document.addEventListener("touchstart", e => {
    const row = e.target.closest('.it[data-a="edit"],.clr');
    if (SW.el && row !== SW.el && !e.target.closest(".swdel")) swReset();
    if (!row || row.dataset.derived || e.target.closest("button,input,select,textarea,summary,a")) { SW.cur = null; return; }
    const t = e.touches[0]; SW.cur = row; SW.x = t.clientX; SW.y = t.clientY; SW.dx = 0; SW.on = "maybe";
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (!SW.cur || !SW.on) return;
    const t = e.touches[0], dx = t.clientX - SW.x, dy = t.clientY - SW.y;
    if (SW.on === "maybe") {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { SW.on = false; return; }
      if (dx > 14 && dx > Math.abs(dy)) { SW.on = true; swMake(SW.cur); } else return;
    }
    SW.dx = Math.max(0, Math.min(dx, 96)); SW.cur.style.transition = "none"; SW.cur.style.transform = "translateX(" + SW.dx + "px)";
  }, { passive: true });
  document.addEventListener("touchend", () => {
    if (SW.on === true && SW.cur) {
      SW.moved = true; setTimeout(() => { SW.moved = false }, 350);
      const open = SW.dx > 56; SW.cur.style.transition = "transform .15s"; SW.cur.style.transform = open ? "translateX(96px)" : ""; SW.el = open ? SW.cur : null;
    }
    SW.on = false;
  });
  document.addEventListener("click", e => { if (SW.moved) { e.stopPropagation(); e.preventDefault(); SW.moved = false; } }, true);

  /* ---------------- Details open state ---------------- */
  document.addEventListener("toggle", e => { const g = e.target.dataset.g; if (g) e.target.open ? openG.add(g) : openG.delete(g); }, true);

  /* ---------------- Visibility / wake lock (merged listeners, AUD-019) ---------------- */
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (resetAreas()) { save(); render(); }
    if (WAKE.min && Date.now() < WAKE.until) wakeOn();
  });
  document.addEventListener("pointerdown", () => { if (WAKE.min) { WAKE.until = Date.now() + WAKE.min * 60000; wakeOn(); } }, true);

  /* ---------------- Delegated form actions (replaces inline onclick, AUD-019) ---------------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act;
    if (act === "add-ing") addIng(b);
    else if (act === "add-check") b.previousElementSibling.insertAdjacentHTML("beforeend", msRow({}));
    else if (act === "remove-row") b.parentNode.remove();
  });
  document.addEventListener("change", e => { const i = e.target.closest("[data-act='logo-file']"); if (i) setLogo(i); });

  /* ---------------- Main / nav / fab wiring ---------------- */
  $("#main").addEventListener("change", e => {
    const t = e.target; if (!t.dataset) return;
    if (t.dataset.lv && sub) { const st = lvState(); if (t.dataset.lv === "g") st.g = t.value; else { st.f = st.f || {}; st.f[t.dataset.lv.slice(2)] = t.value } save(); render(); return; }
    const k = t.dataset.set; if (k) { D.settings[k] = t.value; save(); if (["theme", "palette"].includes(k)) applyTheme(); render(); }
  });
  $("#main").addEventListener("click", e => {
    const tf = e.target.closest("[data-tfv]");
    if (tf) { e.stopPropagation(); const v = tf.dataset.tfv; setTaskFilt(v === "" ? [] : taskFilt.includes(v) ? taskFilt.filter(x => x !== v) : [...taskFilt, v]); render(); return; }
    const lv = e.target.closest("[data-lvf]");
    if (lv) { e.stopPropagation(); const st = lvState(); st.f = st.f || {}; const cur = selOf(st.f[lv.dataset.lv]), v = lv.dataset.tv; st.f[lv.dataset.lv] = v === "" ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v]; save(); render(); return; }
    const t = e.target.closest("[data-a]");
    if (t && A[t.dataset.a]) { e.stopPropagation(); const u = UNDO[t.dataset.a]; if (u) pushUndo(); A[t.dataset.a](t.dataset, t); if (u) setTimeout(() => { if (!$("#toast").classList.contains("on")) toast(u, 1) }, 30); }
  });
  $("#nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; goTab(b.dataset.t); });
  $("#fab").addEventListener("click", fabGo);
  $("#main").addEventListener("keydown", e => {
    if (e.target.id === "qa" && e.key === "Enter" && e.target.value.trim()) {
      const value = e.target.value.trim();
      addRecord("tasks", { title: value, priority: D.settings.defPrio, due: today(), people: [], tags: [], done: false });
      render(); $("#qa")?.focus(); toast("Added for today"); return;
    }
    if (e.key === "Enter" || e.key === " ") {
      const it = e.target.closest && e.target.closest(".it[data-a]");
      if (it && e.target === it) { e.preventDefault(); it.click(); }
    }
  });

  /* ---------------- PWA: pixel-art coffee icon & manifest ---------------- */
  (() => {
    const c = document.createElement("canvas"); c.width = c.height = 180; const x = c.getContext("2d");
    const px = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a * 12, b * 12, w * 12, h * 12) };
    px("#2a2470", 0, 0, 15, 15); px("#a89cff", 6, 3, 1, 2); px("#a89cff", 8, 2, 1, 2);
    px("#e6eeea", 4, 6, 7, 6); px("#e6eeea", 11, 7, 2, 1); px("#e6eeea", 12, 8, 1, 2); px("#e6eeea", 11, 10, 2, 1);
    px("#7a4e2d", 5, 6, 5, 1); px("#ffe57f", 3, 12, 10, 1);
    const url = c.toDataURL("image/png"), h = document.head;
    const i = document.createElement("link"); i.rel = "apple-touch-icon"; i.href = url; h.append(i);
    try { const m = document.createElement("link"); m.rel = "manifest"; m.href = URL.createObjectURL(new Blob([JSON.stringify({ name: "Perkylate", short_name: "Perkylate", start_url: location.href.split("#")[0], display: "standalone", background_color: "#0e0d1a", theme_color: "#0e0d1a", icons: [{ src: url, sizes: "180x180", type: "image/png" }] })], { type: "application/manifest+json" })); h.append(m) } catch (e) { console.warn("A non-fatal operation failed.", e); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  })();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost"))
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("Service worker registration failed.", e)));

  /* ---------------- Bootstrap ---------------- */
  loadLocalFallback();
  setAfterInit(() => { applyTheme(); updateFab(); render(); });
  initTheme();
  if (BAD !== null) { applyTheme(); updateFab(); render(); recovery("Your saved data could not be read. A copy of it has been kept.", BAD); }
  else initialiseStorage();
}

if (typeof window !== "undefined") init();
