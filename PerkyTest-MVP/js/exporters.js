const formatAmount = value => String(Math.round((value + Number.EPSILON) * 100) / 100);

export const scaleQuantity = (quantity, factor = 1) => {
  if (quantity === null || quantity === undefined || quantity === "") return "";
  const numeric = Number(quantity);
  return Number.isFinite(numeric) ? formatAmount(numeric * factor) : quantity;
};

export const recipeChecklist = (recipe, factor = 1) => (recipe.ingr || [])
  .map(ingredient => ({
    done: false,
    t: [scaleQuantity(ingredient.q, factor), ingredient.u, ingredient.t].filter(Boolean).join(" "),
  }))
  .filter(item => item.t);

const csvCell = value => {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[\s]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};

export const fitnessCSV = sets => [
  "date,exercise,reps,weight_kg,volume_kg",
  ...(sets || []).map(set => [set.d, set.n, set.r, set.w, formatAmount((+set.r || 0) * (+set.w || 0))].map(csvCell).join(",")),
].join("\r\n") + "\r\n";

export const recipesMarkdown = recipes => (recipes || []).map(recipe => {
  const clean = value => String(value ?? "").replace(/\r/g, "").trim();
  const lines = [`# ${clean(recipe.title) || "Untitled recipe"}`, ""];
  const meta = [recipe.mealType, recipe.cuisine, recipe.serves ? "Serves " + recipe.serves : "", recipe.prepTime ? "Prep " + recipe.prepTime + " min" : "", recipe.cookTime ? "Cook " + recipe.cookTime + " min" : "", recipe.dietary].filter(Boolean);
  if (meta.length) lines.push(meta.join(" · "), "");
  if (clean(recipe.source)) lines.push("Source: " + clean(recipe.source), "");
  lines.push("## Ingredients", "");
  const rows = (recipe.ingr || []).map(ingredient => [ingredient.q, ingredient.u, ingredient.t].map(clean).filter(Boolean).join(" ")).filter(Boolean);
  if (rows.length) rows.forEach(row => lines.push("- " + row));
  else lines.push("- No ingredients listed");
  lines.push("", "## Method", "", clean(recipe.method) || "No method provided.", "");
  return lines.join("\n");
}).join("\n---\n\n");

export const tasksMarkdown = tasks => {
  const list = tasks || [];
  return list.length ? list.map(task => {
    const title = String(task.title ?? "").trim().replace(/\s+/g, " ") || "Untitled task";
    return `- [${task.done ? "x" : " "}] ${title}${task.due ? " (due " + task.due + ")" : ""}`;
  }).join("\n") + "\n" : "";
};
