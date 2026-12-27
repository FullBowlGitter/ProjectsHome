import { D, resetAreas, deleteEntity, taskFilt, setTaskFilt, parseQuickInput, pushUndo, popUndo, runUndoableAction, snapshotDelete, SCHEMA_VERSION, $, toast } from "./core.js";
import { loadLocalFallback, initialiseStorage, setAfterInit, setSyncHandlers, BAD, save } from "./state.js";
import { recovery, markSheetDirty, msRow, addIng, contactRow, quoteRow, setLogo, clearLogo, fxResize, initTheme, applyTheme, updateFab, WAKE, wakeOn, ask } from "./ui.js";
import { render, globalSearch, capture, A, UNDO, UNDO_COLLECTIONS, SW, swMake, swReset, syncGroupOpen, lvState, toggleListFilterTarget, goTab, fabGo, addRecord, currentSub, openEntity } from "./views.js";

function isEditableTarget(el) { return !!el&&(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)||el.isContentEditable); }
export function modalSurfaceOpen(sheetEl){return !!(sheetEl||$("#askov")||$("#rec"))}
export async function runAction(name,data,el){
  const action=A[name];if(!action)return false;
  const message=UNDO[name],collection=UNDO_COLLECTIONS[name];
  if(message&&collection)return runUndoableAction(snapshot=>action(data,el,ask,snapshot),collection,message);
  return action(data,el);
}
export function handleGlobalUndo(e,sheetEl){
  if(!(e.metaKey||e.ctrlKey)||e.shiftKey||e.altKey||e.key?.toLowerCase()!=="z"||modalSurfaceOpen(sheetEl)||isEditableTarget(e.target)||isEditableTarget(document.activeElement))return false;
  e.preventDefault();popUndo();return true;
}
export function addQuickTask(value){
  const parsed=parseQuickInput(value);
  if(!parsed.title)return false;
  addRecord("tasks",{title:parsed.title,priority:parsed.priority||D.settings.defPrio,due:parsed.date,project:parsed.project,people:[],tags:parsed.tags,done:false});
  return true;
}

export function handleCardNavigation(e,navigate){
  if(e.defaultPrevented)return false;
  const b=e.target?.closest?.("[data-nav-type]");
  if(!b||!b.dataset.navType||!b.dataset.navId||typeof navigate!=="function")return false;
  e.stopPropagation();
  navigate(b.dataset.navType,b.dataset.navId);
  return true;
}

export function handleChecklistAddKey(e){
  if(e.key!=="Enter"||e.isComposing)return false;
  const input=e.target?.closest?.(".cl-add-input");
  if(!input)return false;
  const button=input.closest(".cl")?.querySelector('[data-a="cladd"]');
  if(!button)return false;
  e.preventDefault();
  button.click();
  return true;
}

export function addQuote(button){
  button.previousElementSibling.insertAdjacentHTML("beforeend",quoteRow({}));
  markSheetDirty();
}

export function syncSchemaAllowed(remote){
  const remoteVersion=Number(remote?.data?.settings?.schemaVersion??1),localVersion=Number(D.settings.schemaVersion??SCHEMA_VERSION);
  if(!Number.isInteger(remoteVersion)||remoteVersion<1){toast("Another tab saved data with an invalid schema version.");return false}
  if(remoteVersion===localVersion)return true;
  toast(remoteVersion>localVersion?"Another tab uses a newer Perkylate version. Reload this tab to sync safely.":"Another tab uses an older Perkylate version. Update or reload that tab before syncing.");
  return false;
}
export function syncSheetAllowed(openSheet){
  if(openSheet?.dataset.dirty){toast("Another tab saved. Save or close this sheet before reloading.");return false}
  if(openSheet?.dataset.tag==="merge-preview"){toast("Another tab saved. Close the merge preview before reloading so its diff does not become stale.");return false}
  return true;
}

function init() {
  /* ---------------- Global error recovery ---------------- */
  window.addEventListener("error", e => recovery(e.message || "An unexpected error stopped the app."));
  window.addEventListener("unhandledrejection", e => recovery(String(e.reason && e.reason.message || e.reason || "An unexpected error stopped the app.")));
  window.addEventListener("resize", fxResize);

  /* ---------------- Unified keyboard dispatcher (AUD-019) ---------------- */
  document.addEventListener("keydown", async e => {
    const sheetEl = document.querySelector(".sheet");
    // 1. Reorder checklist rows with grip arrows
    const g = e.target.closest && e.target.closest(".grip");
    if (g && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault(); const row = g.closest(".row");let moved=false;
      if (e.key === "ArrowUp" && row.previousElementSibling) {row.parentNode.insertBefore(row, row.previousElementSibling);moved=true}
      if (e.key === "ArrowDown" && row.nextElementSibling) {row.nextElementSibling.after(row);moved=true}
      if(moved)markSheetDirty();
      g.focus(); return;
    }
    if (handleChecklistAddKey(e)) return;
    // 3. Enter adds a checklist row in forms
    if (e.key === "Enter" && !e.isComposing && e.target.closest) {
      const row = e.target.closest("[data-cl]>.row");
      if (row && e.target.type !== "checkbox") {
        e.preventDefault();
        row.insertAdjacentHTML("afterend", msRow({}));
        markSheetDirty();
        row.nextElementSibling.querySelector("input:not([type=checkbox])").focus();
        return;
      }
    }
    // 4. Delete key on cards + Space/Enter on checklist items
    const card = e.target.closest(".it[data-card=\"edit\"]");
    if (card && e.key === "Delete" && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
      if (card.dataset.derived || card.dataset.id === "me") return;
      e.preventDefault();
      if (await ask("Delete this item?", { ok: "Delete" })) {
        const before = snapshotDelete(card.dataset.type,card.dataset.id);
        if (deleteEntity(card.dataset.type, card.dataset.id)) { pushUndo(before); save(); render(); toast("Deleted", 1); }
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
    if (handleGlobalUndo(e,sheetEl)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // 6. Global shortcuts
    if (isEditableTarget(document.activeElement) || modalSurfaceOpen(sheetEl)) return;
    if (e.key === "/") { e.preventDefault(); globalSearch(); }
    else if (e.key === "c") { e.preventDefault(); capture(); }
  });

  /* ---------------- Drag reorder via grip pointer events ---------------- */
  document.addEventListener("pointerdown", e => {
    const g = e.target.closest && e.target.closest(".grip"); if (!g) return;
    e.preventDefault();
    const row = g.closest(".row"), box = row.parentNode, initialOrder=[...box.children];
    row.classList.add("drag"); g.setPointerCapture(e.pointerId);
    const mv = ev => { const after = [...box.children].filter(x => x !== row).find(s => { const q = s.getBoundingClientRect(); return ev.clientY < q.top + q.height / 2; }); after ? box.insertBefore(row, after) : box.append(row) };
    const up = () => { row.classList.remove("drag"); g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);if(initialOrder.length!==box.children.length||initialOrder.some((x,i)=>box.children[i]!==x))markSheetDirty() };
    g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
  });

  /* ---------------- Swipe to delete ---------------- */
  document.addEventListener("touchstart", e => {
    const row = e.target.closest('.it[data-card="edit"],.clr');
    const control = e.target.closest("button,input,select,textarea,summary,a");
    if (SW.el && row !== SW.el && !e.target.closest(".swdel")) swReset();
    if (!row || row.dataset.derived || (control && !control.classList.contains("card-open"))) { SW.cur = null; return; }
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
  document.addEventListener("toggle", e => syncGroupOpen(e.target), true);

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
    else if (act === "add-check") {b.previousElementSibling.insertAdjacentHTML("beforeend", msRow({}));markSheetDirty()}
    else if (act === "add-contact") {b.previousElementSibling.insertAdjacentHTML("beforeend", contactRow({}));markSheetDirty()}
    else if (act === "add-quote") addQuote(b);
    else if (act === "remove-row") {b.parentNode.remove();markSheetDirty()}
    else if (act === "clear-logo") clearLogo(b);
  });
  document.addEventListener("change", e => { const i = e.target.closest("[data-act='logo-file']"); if (i) setLogo(i); });

  /* ---------------- Main / nav / fab wiring ---------------- */
  document.addEventListener("click", e => handleCardNavigation(e,openEntity), true);
  $("#main").addEventListener("change", e => {
    const t = e.target; if (!t.dataset) return;
    if (t.dataset.lv && currentSub()) { const st = lvState(); if (t.dataset.lv === "g") st.g = t.value; else { st.f = st.f || {}; st.f[t.dataset.lv.slice(2)] = t.value } save(); render(); return; }
    const k = t.dataset.set; if (k) { D.settings[k] = t.value; save(); if (["theme", "palette"].includes(k)) applyTheme(); render(); }
  });
  $("#main").addEventListener("click", async e => {
    const tf = e.target.closest("[data-tfv]");
    if (tf) { e.stopPropagation(); const v = tf.dataset.tfv; setTaskFilt(v === "" ? [] : taskFilt.includes(v) ? taskFilt.filter(x => x !== v) : [...taskFilt, v]); render(); return; }
    const lv = e.target.closest("[data-lvf]");
    if (lv) { e.stopPropagation();toggleListFilterTarget(lvState(),lv);save();render();return; }
    const t = e.target.closest("[data-a]");
    if (t && A[t.dataset.a]) {
      e.stopPropagation();
      await runAction(t.dataset.a,t.dataset,t);
    }
  });
  $("#nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; goTab(b.dataset.t); });
  $("#fab").addEventListener("click", fabGo);
  $("#main").addEventListener("keydown", e => {
    if (e.target.id === "qa" && e.key === "Enter" && e.target.value.trim()) {
      e.preventDefault();
      if (!addQuickTask(e.target.value.trim())) { toast("Add a title as well as tokens"); return; }
      render(); $("#qa")?.focus(); toast("Added to Inbox"); return;
    }
    if (e.key === "Enter" || e.key === " ") {
      const it = e.target.closest && e.target.closest(".it[data-a]:not(button)");
      if (it && e.target === it) { e.preventDefault(); it.click(); }
    }
  });

  /* ---------------- PWA ---------------- */
  // Static manifest.webmanifest and icons are linked in index.html; sw.js precaches them.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost"))
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("Service worker registration failed.", e)));

  /* ---------------- Bootstrap ---------------- */
  setSyncHandlers(
    remote => {
      if (!syncSchemaAllowed(remote)) return false;
      const openSheet = document.querySelector(".sheet");
      return syncSheetAllowed(openSheet);
    },
    () => { applyTheme(); updateFab(); render(); },
  );
  loadLocalFallback();
  setAfterInit(() => { applyTheme(); updateFab(); render(); });
  initTheme();
  if (BAD !== null) { applyTheme(); updateFab(); render(); recovery("Your saved data could not be read. A copy of it has been kept.", BAD); }
  else initialiseStorage();
}

if (typeof window !== "undefined") init();
