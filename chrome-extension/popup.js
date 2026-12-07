(() => {
  const activeBadge = document.getElementById("popup-active-badge");
  const speciesGrid = document.getElementById("popup-species-grid");
  const googleToggle = document.getElementById("google-theme-toggle");
  const syncChromeBtn = document.getElementById("sync-chrome-btn");
  const syncStatus = document.getElementById("sync-status");
  const openNewtabBtn = document.getElementById("open-newtab-btn");

  const SPECIES = [
    { key: "butterflies", label: "Butterfly", color: "#38bdf8", hotkey: "1" },
    { key: "koi",         label: "Koi",       color: "#fb923c", hotkey: "2" },
    { key: "jellyfish",   label: "Jellyfish", color: "#f472b6", hotkey: "3" },
    { key: "dragonflies", label: "Dragonfly", color: "#4ade80", hotkey: "4" },
    { key: "frogs",       label: "Frog",      color: "#84cc16", hotkey: "5" },
    { key: "cranes",      label: "Crane",     color: "#f8fafc", hotkey: "6" },
    { key: "crabs",       label: "Crab",      color: "#f87171", hotkey: "7" },
    { key: "manta",       label: "Manta",     color: "#818cf8", hotkey: "8" }
  ];

  let currentAnimal = "koi";

  function updateBadge(animalKey) {
    const meta = SPECIES.find(s => s.key === animalKey) || SPECIES[1];
    if (activeBadge) {
      activeBadge.textContent = meta.label;
      activeBadge.style.backgroundColor = `${meta.color}22`;
      activeBadge.style.borderColor = `${meta.color}55`;
      activeBadge.style.color = meta.color;
      activeBadge.style.boxShadow = `0 0 10px ${meta.color}33`;
    }
  }

  function renderGrid() {
    if (!speciesGrid) return;
    speciesGrid.innerHTML = "";

    SPECIES.forEach(s => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `grid-card ${s.key === currentAnimal ? "active" : ""}`;
      card.style.setProperty("--species-color", s.color);

      card.innerHTML = `
        <span class="card-dot" style="background-color: ${s.color}; box-shadow: 0 0 8px ${s.color};"></span>
        <span>${s.label}</span>
        <span class="card-key">${s.hotkey}</span>
      `;

      card.addEventListener("click", async () => {
        currentAnimal = s.key;
        updateBadge(s.key);
        renderGrid();

        if (window.AsciiAnimalsStorage && chrome?.storage) {
          await window.AsciiAnimalsStorage.set({ "ascii_animal_theme": s.key });
        }
      });

      speciesGrid.appendChild(card);
    });
  }

  // Options: Google homepage toggle
  googleToggle?.addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    if (window.AsciiAnimalsStorage && chrome?.storage) {
      await window.AsciiAnimalsStorage.set({ "google_theme_enabled": enabled });
    }
  });

  function showSyncStatus(text, tone = "") {
    if (!syncStatus) return;
    syncStatus.textContent = text;
    syncStatus.classList.remove("hidden", "error", "success");
    if (tone) syncStatus.classList.add(tone);
  }

  syncChromeBtn?.addEventListener("click", async () => {
    if (!window.AsciiAnimalsStorage) return;
    syncChromeBtn.disabled = true;

    try {
      let count = 0;
      if (chrome?.topSites?.get) {
        const sites = await new Promise(resolve => {
          chrome.topSites.get(items => resolve(Array.isArray(items) ? items : []));
        });
        count = Math.min(sites.length, 9);
      }

      await window.AsciiAnimalsStorage.set({
        hidden_top_sites: [],
        edited_top_sites: {},
        added_shortcuts: []
      });

      showSyncStatus(`Synced ${count} Chrome sites`, "success");
    } catch (_) {
      showSyncStatus("Could not read Chrome top sites", "error");
    } finally {
      syncChromeBtn.disabled = false;
    }
  });

  // Open New Tab
  openNewtabBtn?.addEventListener("click", () => {
    if (chrome?.tabs?.create) {
      chrome.tabs.create({});
    } else {
      window.open("newtab.html", "_blank");
    }
  });

  // Load saved state
  async function init() {
    try {
      if (window.AsciiAnimalsStorage && chrome?.storage) {
        const data = await window.AsciiAnimalsStorage.get(["ascii_animal_theme", "google_theme_enabled"]);
        if (data.ascii_animal_theme) {
          currentAnimal = data.ascii_animal_theme;
        }
        if (typeof data.google_theme_enabled === "boolean" && googleToggle) {
          googleToggle.checked = data.google_theme_enabled;
        }
      }
    } catch (_) {}

    updateBadge(currentAnimal);
    renderGrid();
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync" && area !== "local") return;
      if (changes.ascii_animal_theme?.newValue && changes.ascii_animal_theme.newValue !== currentAnimal) {
        currentAnimal = changes.ascii_animal_theme.newValue;
        updateBadge(currentAnimal);
        renderGrid();
      }
      if (typeof changes.google_theme_enabled?.newValue === "boolean" && googleToggle) {
        googleToggle.checked = changes.google_theme_enabled.newValue;
      }
    });
  }

  init();
})();
