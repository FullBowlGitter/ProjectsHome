import { D, resetAreas, taskFilt, setTaskFilt, $, toast, SCHEMA_VERSION } from "./core.js";
import { loadLocalFallback, initialiseStorage, setAfterInit, setSyncHandlers, setConflictHandler, resumeSync, BAD, badPreserved, badSchema } from "./state.js";
import { recovery, markSheetDirty, msRow, addIng, contactRow, setLogo, clearLogo, fxResize, initTheme, applyTheme, updateFab, WAKE, wakeOn, ask } from "./ui.js";
import { render, globalSearch, capture, A, SW, swMake, swReset, lvState, goTab, fabGo, currentSub, openEntity, refreshEditorSheets } from "./views.js";
import { syncGroupOpen } from "./view-utils.js";
import { toggleListFilterTarget } from "./filters.js";
import { isEditableTarget, modalSurfaceOpen, runAction, handleGlobalUndo, addQuickTask, handleCardNavigation, handleChecklistAddKey, addQuote, syncSchemaAllowed, syncSheetAllowed, serviceWorkerAllowed, watchForAppUpdates } from "./app-helpers.js";
import { confirmSave, persist, persistDelete, containUnsavedInteraction, unsavedResolutionActive, setUnsavedResolutionHandler } from "./persistence.js";
import { requestPersistentStorage } from "./data-view.js";

function init() {
  for(const type of ["pointerdown","mousedown","click","keydown","beforeinput","input","change","submit","touchstart","touchmove","touchend","drop"])
    document.addEventListener(type,containUnsavedInteraction,{capture:true,passive:false});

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
      if (card.dataset.saving === "1") return;
      card.dataset.saving = "1";
      try {
        if (await ask("Delete this item?", { ok: "Delete" })) await persistDelete(card.dataset.type, card.dataset.id, { onSaved: () => { render(); toast("Deleted", 1); } });
      } finally { delete card.dataset.saving; }
      return;
    }
    const cl = e.target.closest(".clr,[data-cl] .clr");
    if (cl && (e.key === " " || e.key === "Enter")) { e.preventDefault(); cl.click(); return; }
    // 5. Sheet save shortcut
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && sheetEl) {
      const saveBtn = sheetEl.querySelector("#sv,#qs");
      if (saveBtn) { e.preventDefault(); saveBtn.click(); return; }
    }
    if (await handleGlobalUndo(e,sheetEl)) return;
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
  document.addEventListener("click", e => { if (!SW.moved) return; SW.moved = false; if (SW.cur && SW.cur.contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);

  /* ---------------- Details open state ---------------- */
  document.addEventListener("toggle", e => syncGroupOpen(e.target), true);

  /* ---------------- Visibility / wake lock (merged listeners, AUD-019) ---------------- */
  let visibilityPending=false;
  const handleVisibility=async()=>{
    if(document.hidden)return;
    if(unsavedResolutionActive()){visibilityPending=true;return}
    visibilityPending=false;
    const resume=()=>{if (WAKE.min && Date.now() < WAKE.until) wakeOn();resumeSync()};
    if (resetAreas()) {
      await persist({onSaved:()=>{render();resume()}});
      return;
    }
    resume();
  };
  document.addEventListener("visibilitychange",handleVisibility);
  setUnsavedResolutionHandler(async()=>{
    if(!visibilityPending||document.hidden)return;
    visibilityPending=false;
    await handleVisibility();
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
  $("#main").addEventListener("change", async e => {
    const t = e.target; if (!t.dataset||t.dataset.saving==="1") return;
    if (t.dataset.lv && currentSub()) {
      const st = lvState(); if (t.dataset.lv === "g") st.g = t.value; else { st.f = st.f || {}; st.f[t.dataset.lv.slice(2)] = t.value }
      t.dataset.saving="1";t.disabled=true;
      const saved=await persist({onSaved:render});
      if(!saved){delete t.dataset.saving;t.disabled=false}
      return saved;
    }
    const k = t.dataset.set; if (k) {
      D.settings[k] = t.value;t.dataset.saving="1";t.disabled=true;
      const saved=await persist({onSaved:()=>{if (["theme", "palette"].includes(k)) applyTheme();render()}});
      if(!saved){delete t.dataset.saving;t.disabled=false}
      return saved;
    }
    return false;
  });
  $("#main").addEventListener("click", async e => {
    const tf = e.target.closest("[data-tfv]");
    if (tf) { e.stopPropagation(); const v = tf.dataset.tfv; setTaskFilt(v === "" ? [] : taskFilt.includes(v) ? taskFilt.filter(x => x !== v) : [...taskFilt, v]); render(); return; }
    const lv = e.target.closest("[data-lvf]");
    if (lv) {
      e.stopPropagation();
      if(lv.dataset.saving==="1")return false;
      toggleListFilterTarget(lvState(),lv);lv.dataset.saving="1";lv.disabled=true;
      const saved=await persist({onSaved:render});
      if(!saved){delete lv.dataset.saving;lv.disabled=false}
      return saved;
    }
    const t = e.target.closest("[data-a]");
    if (t && A[t.dataset.a]) {
      e.stopPropagation();
      await runAction(t.dataset.a,t.dataset,t);
    }
  });
  $("#nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; goTab(b.dataset.t); });
  $("#fab").addEventListener("click", fabGo);
  $("#main").addEventListener("keydown", async e => {
    if (e.target.id === "qa" && e.key === "Enter" && e.target.value.trim()) {
      e.preventDefault();
      const input=e.target;
      const submit=async()=>{
        const previousId=input.dataset.unsavedId||"",id=previousId||crypto.randomUUID(),mutation=addQuickTask(input.value.trim(),id);
        if(!mutation){toast("Add a title as well as tokens");return false}
        input.dataset.unsavedId=id;input.disabled=true;
        const options={onSaved:()=>{
          delete input.dataset.unsavedId;
          render();$("#qa")?.focus();toast("Added to Inbox");
        }};
        options.retry=submit;
        const saved=await confirmSave(mutation,options);
        if(!saved)input.disabled=false;
        return saved;
      };
      await submit();return;
    }
    if (e.key === "Enter" || e.key === " ") {
      const it = e.target.closest && e.target.closest(".it[data-a]:not(button)");
      if (it && e.target === it) { e.preventDefault(); it.click(); }
    }
  });

  /* ---------------- PWA ---------------- */
  // Static manifest.webmanifest and icons are linked in index.html; sw.js precaches them.
  requestPersistentStorage();
  if ("serviceWorker" in navigator && serviceWorkerAllowed(location)) {
    watchForAppUpdates(navigator.serviceWorker, () => toast("PerkyLater was updated in the background. Reload to use the latest version.", null, { label: "Reload", onClick: () => location.reload() }));
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("Service worker registration failed.", e)));
  }

  /* ---------------- Bootstrap ---------------- */
  setConflictHandler(async details => {
    const choice = await ask(`Another tab made ${details.conflicts.length} conflicting change${details.conflicts.length === 1 ? "" : "s"}. A recovery copy was saved on this device. Keep your version or use the other tab's version?`, { ok: "Keep mine", alt: "Use theirs" });
    if (choice === true) return "local";
    if (choice === "alt") return "remote";
    recovery("Concurrent changes were preserved. Save a recovery copy before retrying or reloading.", JSON.stringify(details, null, 2));
    return null;
  });
  setSyncHandlers(
    remote => {
      if (!syncSchemaAllowed(remote)) return false;
      const openSheet = document.querySelector(".sheet");
      return syncSheetAllowed(openSheet);
    },
    () => { refreshEditorSheets(); applyTheme(); updateFab(); render(); },
  );
  loadLocalFallback();
  setAfterInit(() => { applyTheme(); updateFab(); render(); });
  initTheme();
  initialiseStorage().then(() => {
    if (BAD === null) return;
    applyTheme(); updateFab(); render();
    if (badSchema !== null) {
      recovery(`This data uses schema ${badSchema}, but this app supports schema ${SCHEMA_VERSION} and earlier. Update PerkyLater before opening or syncing it. ${badPreserved ? "A copy of it has been kept." : "A durable recovery copy could not be written; use Save a backup file first."}`, BAD, false);
      return;
    }
    recovery(badPreserved
      ? "Your saved data could not be read. A copy of it has been kept."
      : "Your saved data could not be read and a durable recovery copy could not be written. Use Save a backup file before restoring or wiping.", BAD);
  });
}

if (typeof window !== "undefined") init();
