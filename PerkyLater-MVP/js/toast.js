import { popUndo } from "./undo.js";

let toastTimer;

export function toast(message, undo) {
  const element = document.querySelector("#toast");
  element.textContent = message;
  element.classList.add("on");
  element.style.pointerEvents = undo ? "auto" : "";
  if (undo) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sm";
    button.textContent = "Undo";
    button.style.marginLeft = "10px";
    button.onclick = async () => {
      if (button.disabled) return false;
      button.disabled = true;
      try {
        const restored = await popUndo();
        if (restored) element.classList.remove("on");
        return restored;
      } finally { button.disabled = false; }
    };
    element.append(button);
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("on"), undo ? 5000 : 2700);
}
