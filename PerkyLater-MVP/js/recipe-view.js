import { esc, scaleQuantity, recipeChecklist } from "./core.js";

const recipeScale = new Map(), defaultOpenGroups = new Set();

export const recipeSearchText = recipe => [recipe.title, recipe.mealType, recipe.cuisine, recipe.dietary, (recipe.ingr || []).map(ingredient => [ingredient.t, ingredient.q, ingredient.u].filter(Boolean).join(" ")).join(" "), recipe.method].filter(Boolean).join(" ").toLowerCase();

export const recipeCard = (recipe, openGroups = defaultOpenGroups) => {
  const total = (Number(recipe.prepTime) || 0) + (Number(recipe.cookTime) || 0);
  const scale = recipeScale.get(recipe.id) || 1, items = recipeChecklist(recipe, scale), open = openGroups.has("recipe:" + recipe.id);
  const pills = [recipe.mealType && `<span class="pill">${esc(recipe.mealType)}</span>`, recipe.cuisine && `<span class="pill tag">${esc(recipe.cuisine)}</span>`, recipe.serves && `<span class="pill tag">Serves ${esc(recipe.serves)}</span>`, total && `<span class="pill mono">${total} min</span>`, recipe.dietary && `<span class="pill tag">${esc(recipe.dietary)}</span>`].filter(Boolean).join("");
  const isUrl = recipe.source && /^https?:\/\//i.test(recipe.source);
  return `<details class="it" data-search="${esc(recipeSearchText(recipe))}" data-g="recipe:${esc(recipe.id)}" ${open ? "open" : ""}><summary><b>${esc(recipe.title)}</b>${pills ? `<div class="meta">${pills}</div>` : ""}</summary>${recipe.prepTime || recipe.cookTime ? `<p><small>Prep ${esc(recipe.prepTime || 0)}m · Cook ${esc(recipe.cookTime || 0)}m</small></p>` : ""}${recipe.source ? `<p><small>Source: ${isUrl ? `<a class="sm action-link" href="${esc(recipe.source)}" target="_blank" rel="noopener">${esc(recipe.source)}</a>` : esc(recipe.source)}</small></p>` : ""}${items.length ? `<h3>Ingredients</h3><ul>${items.map(item => `<li>${esc(item.t)}</li>`).join("")}</ul>` : ""}${recipe.method ? `<h3>Method</h3><p class="pre-wrap">${esc(recipe.method)}</p>` : ""}<div class="row recipe-tools"><button type="button" class="sm" data-a="rscale" data-id="${esc(recipe.id)}" data-v="-1" aria-label="Decrease serving multiplier">−</button><span class="pill mono">${scale}×${recipe.serves ? ` · ${esc(scaleQuantity(recipe.serves, scale))} servings` : ""}</span><button type="button" class="sm" data-a="rscale" data-id="${esc(recipe.id)}" data-v="1" aria-label="Increase serving multiplier">+</button><button type="button" class="sm pri" data-a="groceries" data-id="${esc(recipe.id)}">Add ingredients to Tasks</button><button type="button" class="sm" data-a="edit" data-type="recipes" data-id="${esc(recipe.id)}">Edit recipe</button></div></details>`;
};

export const scaleRecipe = (id, delta = 0) => {
  const current = recipeScale.get(id) || 1;
  const next = Math.max(.25, Math.min(8, Math.round((current + Number(delta) * .25) * 100) / 100));
  recipeScale.set(id, next);
  return next;
};
