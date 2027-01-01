import { popUndo } from "./undo.js";

let toastTimer, toastGeneration = 0, returnFocus = null, toastFocusOut = null;
const logicalFocus = element => element?.closest?.("#fabmenu") ? document.querySelector("#fab") : element;
const clearToastFocusOut = () => {
  if (toastFocusOut) toastFocusOut.action.removeEventListener("focusout", toastFocusOut.handler);
  toastFocusOut = null;
};

export function toast(message, kind, actionSpec) {
  const warn = kind === "warn";
  const undo = warn ? null : kind;
  const custom = actionSpec && typeof actionSpec === "object" && typeof actionSpec.onClick === "function" ? actionSpec : null;
  const element = document.querySelector("#toast");
  if (!element) return;
  const region = document.querySelector("#toast-region") || element;
  const action = document.querySelector("#toast-action");
  const generation = ++toastGeneration;
  const active = logicalFocus(document.activeElement);
  const replacingFocusedToast = region.contains?.(document.activeElement) || false;
  if (!region.contains?.(active)) returnFocus = active;
  clearTimeout(toastTimer);
  clearToastFocusOut();
  const restoreFocus = () => {
    const fallback = document.querySelector("#fab");
    const target = returnFocus?.isConnected && returnFocus !== document.body && returnFocus !== document.documentElement ? returnFocus : fallback;
    target?.focus?.({ preventScroll: true });
  };
  const dismiss = (force, focusWasInside = region.contains?.(document.activeElement) || false) => {
    if (generation !== toastGeneration) return false;
    if (!force && action?.contains?.(document.activeElement)) { toastTimer = null; return false; }
    clearTimeout(toastTimer);
    clearToastFocusOut();
    toastTimer = null;
    region.classList.remove("on");
    region.style.pointerEvents = "";
    region.hidden = true;
    if (action) {
      action.hidden = true;
      for (const child of action.children || []) child.disabled = true;
      action.replaceChildren();
    }
    element.textContent = "";
    if (focusWasInside) restoreFocus();
    return true;
  };
  const schedule = () => {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dismiss(false), (undo || custom || warn) ? 5000 : 2700);
  };
  element.textContent = message;
  region.hidden = false;
  region.classList.add("on");
  region.style.pointerEvents = (undo || custom) && action ? "auto" : "";
  if (action) {
    for (const child of action.children || []) child.disabled = true;
    action.replaceChildren();
    action.hidden = !(undo || custom);
    const onFocusOut = event => {
      if (generation !== toastGeneration || action.contains(event.relatedTarget)) return;
      if (event.relatedTarget) { schedule(); return; }
      queueMicrotask(() => {
        if (generation === toastGeneration && !action.contains(document.activeElement)) schedule();
      });
    };
    toastFocusOut = { action, handler: onFocusOut };
    action.addEventListener("focusout", onFocusOut);
  }
  if ((undo || custom) && action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sm";
    button.style.marginLeft = "10px";
    button.setAttribute("aria-describedby", "toast");
    if (custom) {
      button.textContent = custom.label || "OK";
      button.onclick = () => {
        if (button.disabled || generation !== toastGeneration) return false;
        const focusWasInside = region.contains(document.activeElement);
        button.disabled = true;
        dismiss(true, focusWasInside);
        return custom.onClick();
      };
    } else {
      button.textContent = "Undo";
      button.onclick = async () => {
        if (button.disabled || generation !== toastGeneration) return false;
        const focusWasInside = region.contains(document.activeElement);
        button.disabled = true;
        const restoration = popUndo();
        dismiss(true, focusWasInside);
        try { return await restoration; }
        catch (error) {
          console.error("Undo restoration failed.", error);
          if (generation === toastGeneration) toast("Could not restore the last change.");
          return false;
        }
      };
    }
    action.append(button);
  }
  schedule();
  if (replacingFocusedToast) restoreFocus();
}
