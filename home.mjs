const root = document.documentElement;
const themeColour = document.querySelector('meta[name="theme-color"]');
const appearance = document.querySelector("#appearance");
const appearanceStatus = document.querySelector("#appearance-status");
const preferenceKey = "projectshome:appearance";

function applyAppearance() {
  root.dataset.appearance = appearance.value;
  themeColour.content = getComputedStyle(root).backgroundColor;
}

try {
  const preference = localStorage.getItem(preferenceKey);
  if (preference === "light" || preference === "dark") appearance.value = preference;
} catch {
  appearanceStatus.textContent = "The saved appearance could not be read.";
}

applyAppearance();
document.querySelector("#settings").hidden = false;
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyAppearance);
appearance.addEventListener("change", () => {
  applyAppearance();
  try {
    localStorage.setItem(preferenceKey, appearance.value);
    appearanceStatus.textContent = "";
  } catch {
    appearanceStatus.textContent = "Appearance changed but could not be saved.";
  }
});

const search = document.querySelector("#query");
const results = document.querySelector("#project-results");
const projects = [...document.querySelectorAll("#projects > li")];

function filterProjects() {
  const query = search.value.trim().toLowerCase();
  let visible = 0;
  for (const project of projects) {
    const link = project.querySelector("a");
    const searchable = `${project.textContent} ${link.getAttribute("href")}`.toLowerCase();
    project.hidden = !searchable.includes(query);
    if (!project.hidden) visible++;
  }
  results.textContent = visible
    ? `Showing ${visible} of ${projects.length} projects.`
    : "No matching projects. Try a different search or clear the field.";
}

document.querySelector("#project-search").hidden = false;
search.addEventListener("input", filterProjects);
filterProjects();
