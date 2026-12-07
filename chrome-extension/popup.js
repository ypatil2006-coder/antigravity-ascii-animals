(() => {
  const activeBadge = document.getElementById("popup-active-badge");
  const speciesGrid = document.getElementById("popup-species-grid");
  const googleToggle = document.getElementById("google-theme-toggle");
  const syncChromeBtn = document.getElementById("sync-chrome-btn");
  const syncStatus = document.getElementById("sync-status");
  const importPrefsInput = document.getElementById("import-prefs-input");
  const importPrefsBtn = document.getElementById("import-prefs-btn");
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
    if (!window.AsciiAnimalsStorage?.syncChromeShortcuts) return;
    syncChromeBtn.disabled = true;
    showSyncStatus("Syncing shortcuts from Chrome…");

    const res = await window.AsciiAnimalsStorage.syncChromeShortcuts();
    syncChromeBtn.disabled = false;

    if (res.ok) {
      importPrefsBtn?.classList.add("hidden");
      showSyncStatus(`Synced ${res.shortcuts.length} shortcuts (${res.profile})`, "success");
    } else {
      importPrefsBtn?.classList.remove("hidden");
      showSyncStatus("Run ./install-sync.sh for 1-click sync or import file below.", "error");
    }
  });

  importPrefsBtn?.addEventListener("click", () => {
    importPrefsInput?.click();
  });

  importPrefsInput?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = parsed?.custom_links?.list;
      if (!Array.isArray(rawList)) {
        showSyncStatus("No custom_links found in selected file.", "error");
        return;
      }
      const shortcuts = window.AsciiAnimalsStorage.normalizeShortcutsList(rawList);
      await window.AsciiAnimalsStorage.set({
        chrome_synced_shortcuts: shortcuts,
        chrome_shortcuts_dirty: false
      });
      importPrefsBtn?.classList.add("hidden");
      showSyncStatus(`Imported ${shortcuts.length} Chrome shortcuts`, "success");
    } catch (_) {
      showSyncStatus("Could not parse Preferences JSON file.", "error");
    } finally {
      importPrefsInput.value = "";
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
