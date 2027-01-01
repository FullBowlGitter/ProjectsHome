const root = document.documentElement;
const themeColour = document.querySelector('meta[name="theme-color"]');
const appearance = document.querySelector("#appearance");
const appearanceStatus = document.querySelector("#appearance-status");
const preferenceKey = `${root.dataset.appId}:appearance`;
const systemAppearance = matchMedia("(prefers-color-scheme: dark)");

function applyAppearance(value) {
  root.dataset.appearance = value;
  themeColour.content = getComputedStyle(root).backgroundColor;
}

try {
  const preference = localStorage.getItem(preferenceKey);
  if (preference === "light" || preference === "dark") appearance.value = preference;
} catch {
  appearanceStatus.textContent = "The saved appearance could not be read.";
}

applyAppearance(appearance.value);
systemAppearance.addEventListener("change", () => applyAppearance(appearance.value));
appearance.addEventListener("change", () => {
  applyAppearance(appearance.value);
  try {
    localStorage.setItem(preferenceKey, appearance.value);
    appearanceStatus.textContent = "";
  } catch {
    appearanceStatus.textContent = "Appearance changed but could not be saved.";
  }
});

const preview = document.querySelector("#preview");
const motif = document.querySelector(".motif");
const previewStatus = document.querySelector("#preview-status");
if (preview && motif && previewStatus) {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const stopPreview = () => motif.classList.remove("playing");
  preview.addEventListener("click", () => {
    if (!document.hidden && !reduceMotion.matches) motif.classList.add("playing");
    previewStatus.textContent = reduceMotion.matches
      ? "Motif shown without motion."
      : "Motif previewed.";
  });
  motif.addEventListener("animationend", stopPreview);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPreview();
  });
  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) stopPreview();
  });
}

const offlineStatus = document.querySelector("#offline-status");
const workers = navigator.serviceWorker;

function checkCache(controller) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (ready) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(ready);
    };
    const timer = setTimeout(() => finish(false), 4000);
    channel.port1.onmessage = (event) => finish(event.data?.ready === true);
    try {
      controller.postMessage("check-offline", [channel.port2]);
    } catch {
      finish(false);
    }
  });
}

async function refreshOfflineStatus() {
  const controller = workers.controller;
  if (!controller) {
    offlineStatus.textContent = "Offline setup is pending. If it does not finish, reload while online.";
    return;
  }
  const ready = await checkCache(controller);
  if (controller !== workers.controller) return;
  offlineStatus.textContent = ready
    ? "Ready for offline use."
    : "Offline files could not be verified. Reopen while online.";
}

if (workers) {
  workers.addEventListener("controllerchange", refreshOfflineStatus);
  try {
    const registration = await workers.register("./sw.js", { updateViaCache: "none" });
    const watchInstallation = () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "redundant" && !workers.controller) {
          offlineStatus.textContent = "Offline setup failed. Reload while online.";
        }
      });
    };
    registration.addEventListener("updatefound", watchInstallation);
    watchInstallation();
    await refreshOfflineStatus();
  } catch {
    offlineStatus.textContent = "Offline setup is unavailable. Check the connection and reopen the app.";
  }
} else {
  offlineStatus.textContent = "Offline setup requires a supported browser and a secure connection.";
}
