import { openG } from "./view-state.js";

export const groupOpenState = (key, open) => {
  if (open === undefined) return openG.has(key);
  if (open) openG.add(key);
  else openG.delete(key);
  return openG.has(key);
};

const searchGroupOpen = new WeakMap(), searchToggleCounts = new WeakMap();
const setSearchGroupOpen = (group, open) => {
  if (group.open === open) return;
  searchToggleCounts.set(group, (searchToggleCounts.get(group) || 0) + 1);
  group.open = open;
};

export function syncGroupOpen(target) {
  const pending = searchToggleCounts.get(target) || 0;
  if (pending) {
    if (pending === 1) searchToggleCounts.delete(target);
    else searchToggleCounts.set(target, pending - 1);
    return;
  }
  const key = target.dataset?.g;
  if (key) target.open ? openG.add(key) : openG.delete(key);
}

export function filterRenderedSearch(input, root) {
  if (!root) return;
  const query = (input.value || "").trim().toLowerCase();
  filterCards(root, query, ".it[data-search]");
  const completed = root.querySelector("#task-completed");
  if (completed) {
    const rows = [...completed.querySelectorAll(".it[data-search]")], shown = rows.filter(row => !row.hidden).length;
    completed.hidden = !!query && !shown;
    const count = completed.querySelector("summary span:last-child");
    if (count) count.textContent = shown;
  }
}

export function filterCards(root, query, selector) {
  const cards = [...root.querySelectorAll(selector)];
  cards.forEach(card => { card.hidden = !!query && !((card.dataset.search || card.textContent).toLowerCase().includes(query)); });
  root.querySelectorAll("details.grp").forEach(group => {
    const rows = [...group.querySelectorAll(":scope > " + selector)], match = rows.some(row => !row.hidden);
    if (rows.length) group.hidden = !!query && !match;
    if (query && match && !group.hidden) {
      if (!searchGroupOpen.has(group)) {
        const key = group.dataset.g;
        searchGroupOpen.set(group, { open: group.open, listed: key ? openG.has(key) : false });
      }
      setSearchGroupOpen(group, true);
    } else if (!query && searchGroupOpen.has(group)) {
      const state = searchGroupOpen.get(group), key = group.dataset.g;
      setSearchGroupOpen(group, state.open);
      searchGroupOpen.delete(group);
      if (key) { if (state.listed) openG.add(key); else openG.delete(key); }
    }
  });
  const visible = cards.filter(card => !card.hidden && !card.closest("details.grp[hidden]")).length, empty = root.querySelector("[data-search-empty]");
  if (empty) empty.hidden = !query || visible > 0;
  return visible;
}

const focusKeys = ["a", "id", "i", "n", "type", "k", "v", "d", "t", "set", "tfv", "lvf", "tv", "clAdd"];
const FOCUSABLE = 'button,input,select,textarea,summary,a[href],[role="checkbox"],[tabindex="0"]';

export function captureFocus(container) {
  const element = document.activeElement;
  if (!element || !container.contains(element)) return null;
  const keys = focusKeys.filter(key => element.dataset[key] != null).map(key => [key, element.dataset[key]]), card = element.closest(".it[data-id]");
  if (!keys.length && !card) return null;
  return { keys, cardId: card?.dataset.id || null, cardType: card?.dataset.type || null, cardIndex: card ? [...container.querySelectorAll(".it")].indexOf(card) : -1 };
}

export function restoreFocus(container, state) {
  if (!state) return;
  let element = state.keys.length ? [...container.querySelectorAll(FOCUSABLE)].find(candidate => state.keys.every(([key, value]) => candidate.dataset[key] === value)) : null;
  if (!element && state.cardId) {
    const card = [...container.querySelectorAll(".it[data-id]")].find(candidate => candidate.dataset.id === state.cardId && (!state.cardType || candidate.dataset.type === state.cardType));
    element = card?.querySelector("button,[role='checkbox'],[tabindex='0']") || card;
  }
  if (!element && state.cardIndex >= 0) {
    const cards = [...container.querySelectorAll(".it")], card = cards[Math.min(state.cardIndex, cards.length - 1)];
    element = card?.querySelector("button,[role='checkbox'],[tabindex='0']") || card;
  }
  if (element) {
    if (!element.matches("button,input,select,textarea,[tabindex='0']")) element.tabIndex = 0;
    element.focus({ preventScroll: true });
  }
}
