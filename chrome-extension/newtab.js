(() => {
  const canvas = document.getElementById("ascii-canvas");
  const searchForm = document.getElementById("search-form");
  const searchInput = document.getElementById("search-input");
  const topSitesGrid = document.getElementById("top-sites-grid");
  const dropdownBtn = document.getElementById("theme-dropdown-btn");
  const dropdownMenu = document.getElementById("theme-dropdown-menu");
  const speciesList = document.getElementById("species-list");
  const activeDot = document.getElementById("active-species-dot");
  const activeLabel = document.getElementById("active-species-label");
  const chevron = dropdownBtn?.querySelector(".chevron");
  const uiContainer = document.getElementById("ui-container");
  const modalBackdrop = document.getElementById("shortcut-modal-backdrop");
  const modalTitle = document.getElementById("shortcut-modal-title");
  const modalForm = document.getElementById("shortcut-modal-form");
  const modalNameInput = document.getElementById("shortcut-name-input");
  const modalUrlInput = document.getElementById("shortcut-url-input");
  const modalUrlError = document.getElementById("shortcut-url-error");
  const modalCancelBtn = document.getElementById("shortcut-cancel-btn");
  const modalDoneBtn = document.getElementById("shortcut-done-btn");
  const snackbar = document.getElementById("ntp-snackbar");
  const snackbarMsg = document.getElementById("ntp-snackbar-msg");
  const snackbarUndoBtn = document.getElementById("ntp-snackbar-undo");
  const snackbarRestoreBtn = document.getElementById("ntp-snackbar-restore");

  let engine = null;
  let currentAnimal = "koi";
  let isMenuOpen = false;
  let isUiVisible = true;
  let cachedTopSites = [];
  let hiddenUrls = new Set();
  let editedTopSites = {};
  let addedShortcuts = [];
  let chromeSyncedShortcuts = null;
  let chromeShortcutsDirty = false;
  let openShortcutMenuEl = null;
  let openShortcutMoreBtn = null;
  let editingTarget = null;
  let lastSnapshot = null;
  let snackbarTimer = null;

  const MAX_SHORTCUTS = 10;
  const MAX_AUTO_TOPSITES = 9;

  const SPECIES = window.SPECIES_CONFIG || [
    { key: "butterflies", label: "Butterfly", color: "#38bdf8", hotkey: "1" },
    { key: "koi",         label: "Koi",       color: "#fb923c", hotkey: "2" },
    { key: "jellyfish",   label: "Jellyfish", color: "#f472b6", hotkey: "3" },
    { key: "dragonflies", label: "Dragonfly", color: "#4ade80", hotkey: "4" },
    { key: "frogs",       label: "Frog",      color: "#84cc16", hotkey: "5" },
    { key: "cranes",      label: "Crane",     color: "#f8fafc", hotkey: "6" },
    { key: "crabs",       label: "Crab",      color: "#f87171", hotkey: "7" },
    { key: "manta",       label: "Manta",     color: "#818cf8", hotkey: "8" }
  ];

  // 1. Initialize Canvas & Engine
  function initEngine(animalKey) {
    if (!canvas || !window.AnimalEngine) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    currentAnimal = animalKey;
    engine = new window.AnimalEngine(canvas, {
      animal: animalKey,
      theme: "dark"
    });

    window.addEventListener("resize", () => {
      if (canvas && engine) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        engine.resize();
      }
    });

    updateDropdownUI(animalKey);
  }

  // 2. Switch Species
  function setSpecies(animalKey) {
    if (!SPECIES.some(s => s.key === animalKey)) return;
    currentAnimal = animalKey;

    if (engine) {
      engine.setAnimal(animalKey);
    }
    updateDropdownUI(animalKey);

    if (window.AsciiAnimalsStorage && chrome?.storage) {
      window.AsciiAnimalsStorage.set({ ascii_animal_theme: animalKey });
    } else {
      localStorage.setItem("ascii_animal_theme", animalKey);
    }
  }

  function updateDropdownUI(animalKey) {
    const meta = SPECIES.find(s => s.key === animalKey) || SPECIES[1];
    if (activeDot) {
      activeDot.style.backgroundColor = meta.color;
    }
    if (activeLabel) {
      activeLabel.textContent = meta.label;
    }

    const items = speciesList?.querySelectorAll(".species-item");
    items?.forEach(btn => {
      const key = btn.getAttribute("data-key");
      btn.classList.toggle("active", key === animalKey);
    });
  }

  // 3. Build Species Dropdown Menu
  function populateMenu() {
    if (!speciesList) return;
    speciesList.innerHTML = "";

    SPECIES.forEach(s => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `species-item ${s.key === currentAnimal ? "active" : ""}`;
      btn.setAttribute("data-key", s.key);

      btn.innerHTML = `
        <span class="species-dot" style="background-color: ${s.color};"></span>
        <span>${s.label}</span>
        <span class="species-hotkey">${s.hotkey}</span>
      `;

      btn.addEventListener("click", () => {
        setSpecies(s.key);
        closeMenu();
      });

      speciesList.appendChild(btn);
    });
  }

  function toggleMenu() {
    isMenuOpen = !isMenuOpen;
    dropdownMenu?.classList.toggle("hidden", !isMenuOpen);
    chevron?.classList.toggle("open", isMenuOpen);
  }

  function closeMenu() {
    isMenuOpen = false;
    dropdownMenu?.classList.add("hidden");
    chevron?.classList.remove("open");
  }

  dropdownBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMenu();
  });

  window.addEventListener("click", (e) => {
    if (isMenuOpen && !dropdownMenu?.contains(e.target) && e.target !== dropdownBtn) {
      closeMenu();
    }
    if (openShortcutMenuEl && !openShortcutMenuEl.contains(e.target) && e.target !== openShortcutMoreBtn) {
      closeShortcutMenu();
    }
  });

  // 4. Chrome Real Top-Sites & Chrome-Style Shortcuts
  function formatSiteLabel(site) {
    if (site.title && site.title.trim()) {
      return site.title.trim();
    }
    try {
      return new URL(site.url).hostname.replace(/^www\./, "");
    } catch (_) {
      return site.url;
    }
  }

  function getMonogram(label) {
    const match = label.match(/[a-zA-Z0-9]/);
    return match ? match[0].toUpperCase() : "•";
  }

  function getFaviconUrl(pageUrl) {
    if (chrome?.runtime?.getURL) {
      return chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(pageUrl)}&size=32`);
    }
    return "";
  }

  function normalizeAndValidateUrl(raw) {
    const trimmed = (raw || "").trim();
    if (!trimmed || /\s/.test(trimmed)) {
      return { valid: false, url: "" };
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
      return { valid: false, url: "" };
    }
    const candidate = /^https?:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) {
        return { valid: false, url: "" };
      }
      return { valid: true, url: parsed.href };
    } catch (_) {
      return { valid: false, url: "" };
    }
  }

  function saveShortcutState() {
    const payload = {
      hidden_top_sites: Array.from(hiddenUrls),
      edited_top_sites: editedTopSites,
      added_shortcuts: addedShortcuts,
      chrome_synced_shortcuts: chromeSyncedShortcuts,
      chrome_shortcuts_dirty: chromeShortcutsDirty
    };
    if (window.AsciiAnimalsStorage && chrome?.storage) {
      window.AsciiAnimalsStorage.set(payload);
    } else {
      try {
        localStorage.setItem("ntp_shortcut_state", JSON.stringify(payload));
      } catch (_) {}
    }
  }

  function takeSnapshot() {
    return {
      hiddenUrls: Array.from(hiddenUrls),
      editedTopSites: { ...editedTopSites },
      addedShortcuts: addedShortcuts.map(item => ({ ...item })),
      chromeSyncedShortcuts: Array.isArray(chromeSyncedShortcuts)
        ? chromeSyncedShortcuts.map(item => ({ ...item }))
        : null,
      chromeShortcutsDirty
    };
  }

  function restoreSnapshot(snap) {
    if (!snap) return;
    hiddenUrls = new Set(snap.hiddenUrls || []);
    editedTopSites = { ...(snap.editedTopSites || {}) };
    addedShortcuts = (snap.addedShortcuts || []).map(item => ({ ...item }));
    chromeSyncedShortcuts = Array.isArray(snap.chromeSyncedShortcuts)
      ? snap.chromeSyncedShortcuts.map(item => ({ ...item }))
      : null;
    chromeShortcutsDirty = Boolean(snap.chromeShortcutsDirty);
    saveShortcutState();
    renderTopSites();
  }

  function hideSnackbar() {
    if (snackbarTimer) {
      clearTimeout(snackbarTimer);
      snackbarTimer = null;
    }
    snackbar?.classList.add("hidden");
  }

  function showSnackbar(message, snapshot) {
    lastSnapshot = snapshot;
    if (snackbarMsg) snackbarMsg.textContent = message;
    snackbar?.classList.remove("hidden");
    if (snackbarTimer) clearTimeout(snackbarTimer);
    snackbarTimer = setTimeout(() => {
      snackbar?.classList.add("hidden");
      snackbarTimer = null;
    }, 6000);
  }

  function closeShortcutMenu() {
    if (openShortcutMenuEl) {
      openShortcutMenuEl.remove();
      openShortcutMenuEl = null;
    }
    if (openShortcutMoreBtn) {
      openShortcutMoreBtn.setAttribute("aria-expanded", "false");
      openShortcutMoreBtn = null;
    }
  }

  function isModalOpen() {
    return Boolean(modalBackdrop && !modalBackdrop.classList.contains("hidden"));
  }

  function updateModalValidation(showError = false) {
    const { valid } = normalizeAndValidateUrl(modalUrlInput?.value);
    if (modalDoneBtn) {
      modalDoneBtn.disabled = !valid;
    }
    const shouldShowError = showError && !valid;
    modalUrlInput?.classList.toggle("invalid", shouldShowError);
    modalUrlError?.classList.toggle("hidden", !shouldShowError);
    return valid;
  }

  function openShortcutModal(mode, item = null) {
    closeShortcutMenu();
    editingTarget = mode === "edit" ? item : null;

    if (modalTitle) {
      modalTitle.textContent = mode === "edit" ? "Edit shortcut" : "Add shortcut";
    }
    if (modalNameInput) {
      modalNameInput.value = mode === "edit" && item ? (item.title || "") : "";
    }
    if (modalUrlInput) {
      modalUrlInput.value = mode === "edit" && item ? (item.url || "") : "";
      modalUrlInput.classList.remove("invalid");
    }
    modalUrlError?.classList.add("hidden");
    updateModalValidation(false);

    modalBackdrop?.classList.remove("hidden");
    requestAnimationFrame(() => modalNameInput?.focus());
  }

  function closeShortcutModal() {
    modalBackdrop?.classList.add("hidden");
    editingTarget = null;
  }

  function removeShortcutItem(item) {
    closeShortcutMenu();
    const snap = takeSnapshot();
    if (item.source === "synced" && Array.isArray(chromeSyncedShortcuts)) {
      chromeSyncedShortcuts = chromeSyncedShortcuts.filter(s => s.id !== item.id);
      chromeShortcutsDirty = true;
    } else if (item.source === "added") {
      addedShortcuts = addedShortcuts.filter(s => s.id !== item.id);
    } else {
      hiddenUrls.add(item.originalUrl);
      delete editedTopSites[item.originalUrl];
    }
    saveShortcutState();
    renderTopSites();
    showSnackbar("Shortcut removed", snap);
  }

  function getResolvedShortcuts() {
    if (Array.isArray(chromeSyncedShortcuts)) {
      return chromeSyncedShortcuts.slice(0, MAX_SHORTCUTS).map(s => ({
        source: "synced",
        id: s.id,
        title: s.title,
        url: s.url
      }));
    }

    const addedUrlSet = new Set(addedShortcuts.map(s => s.url));
    const autoTopSites = cachedTopSites
      .slice(0, MAX_AUTO_TOPSITES)
      .filter(s => s?.url && !hiddenUrls.has(s.url))
      .map(s => {
        const override = editedTopSites[s.url];
        return {
          source: "topsite",
          originalUrl: s.url,
          title: override?.title ?? s.title ?? "",
          url: override?.url ?? s.url
        };
      })
      .filter(s => !addedUrlSet.has(s.url));

    const maxTopCount = Math.max(0, MAX_SHORTCUTS - addedShortcuts.length);
    const customItems = addedShortcuts.map(s => ({
      source: "added",
      id: s.id,
      title: s.title,
      url: s.url
    }));

    return [...autoTopSites.slice(0, maxTopCount), ...customItems].slice(0, MAX_SHORTCUTS);
  }

  function renderTopSites() {
    if (!topSitesGrid) return;
    closeShortcutMenu();
    topSitesGrid.innerHTML = "";

    const shown = getResolvedShortcuts();

    shown.forEach(site => {
      const label = formatSiteLabel(site);

      const tile = document.createElement("a");
      tile.className = "site-tile";
      tile.href = site.url;
      tile.title = label;

      const circle = document.createElement("div");
      circle.className = "site-icon-circle";

      const faviconSrc = getFaviconUrl(site.url);
      if (faviconSrc) {
        const img = document.createElement("img");
        img.className = "site-favicon";
        img.alt = "";
        img.src = faviconSrc;
        img.addEventListener("error", () => {
          circle.innerHTML = "";
          const fallback = document.createElement("span");
          fallback.className = "site-monogram";
          fallback.textContent = getMonogram(label);
          circle.appendChild(fallback);
        });
        circle.appendChild(img);
      } else {
        const fallback = document.createElement("span");
        fallback.className = "site-monogram";
        fallback.textContent = getMonogram(label);
        circle.appendChild(fallback);
      }

      const titleEl = document.createElement("span");
      titleEl.className = "site-title";
      titleEl.textContent = label;

      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "site-more-btn";
      moreBtn.title = "More actions";
      moreBtn.setAttribute("aria-label", `More actions for ${label}`);
      moreBtn.setAttribute("aria-haspopup", "menu");
      moreBtn.setAttribute("aria-expanded", "false");
      moreBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.8"></circle>
          <circle cx="12" cy="12" r="1.8"></circle>
          <circle cx="12" cy="19" r="1.8"></circle>
        </svg>
      `;

      moreBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (openShortcutMoreBtn === moreBtn) {
          closeShortcutMenu();
          return;
        }
        closeShortcutMenu();

        const menu = document.createElement("div");
        menu.className = "shortcut-menu";
        menu.setAttribute("role", "menu");

        const editItem = document.createElement("button");
        editItem.type = "button";
        editItem.className = "shortcut-menu-item";
        editItem.setAttribute("role", "menuitem");
        editItem.textContent = "Edit shortcut";
        editItem.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          openShortcutModal("edit", { ...site, title: label });
        });

        const removeItem = document.createElement("button");
        removeItem.type = "button";
        removeItem.className = "shortcut-menu-item";
        removeItem.setAttribute("role", "menuitem");
        removeItem.textContent = "Remove";
        removeItem.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          removeShortcutItem(site);
        });

        menu.appendChild(editItem);
        menu.appendChild(removeItem);
        tile.appendChild(menu);

        moreBtn.setAttribute("aria-expanded", "true");
        openShortcutMenuEl = menu;
        openShortcutMoreBtn = moreBtn;
      });

      tile.appendChild(circle);
      tile.appendChild(titleEl);
      tile.appendChild(moreBtn);
      topSitesGrid.appendChild(tile);
    });

    if (shown.length < MAX_SHORTCUTS) {
      const addTile = document.createElement("button");
      addTile.type = "button";
      addTile.className = "site-tile add-shortcut-tile";
      addTile.setAttribute("aria-label", "Add shortcut");
      addTile.innerHTML = `
        <div class="site-icon-circle">
          <svg class="add-shortcut-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
        <span class="site-title">Add shortcut</span>
      `;
      addTile.addEventListener("click", () => {
        openShortcutModal("add");
      });
      topSitesGrid.appendChild(addTile);
    }
  }

  function loadTopSites() {
    if (!chrome?.topSites?.get) {
      renderTopSites();
      return;
    }
    chrome.topSites.get((sites) => {
      cachedTopSites = Array.isArray(sites) ? sites : [];
      renderTopSites();
    });
  }

  async function syncFromChromeIfClean() {
    if (chromeShortcutsDirty || isModalOpen() || openShortcutMenuEl) return false;
    if (!window.AsciiAnimalsStorage?.syncChromeShortcuts) return false;
    const res = await window.AsciiAnimalsStorage.syncChromeShortcuts();
    if (res.ok && res.shortcuts.length > 0) {
      const next = res.shortcuts;
      const changed =
        !Array.isArray(chromeSyncedShortcuts) ||
        next.length !== chromeSyncedShortcuts.length ||
        next.some((s, i) => s.url !== chromeSyncedShortcuts[i]?.url || s.title !== chromeSyncedShortcuts[i]?.title);
      chromeSyncedShortcuts = next;
      if (changed) {
        renderTopSites();
      }
      return true;
    }
    return false;
  }

  function refreshTopSitesIfChanged() {
    if (Array.isArray(chromeSyncedShortcuts)) {
      syncFromChromeIfClean();
      return;
    }
    if (!chrome?.topSites?.get || isModalOpen() || openShortcutMenuEl) return;
    chrome.topSites.get((sites) => {
      const next = Array.isArray(sites) ? sites : [];
      const changed =
        next.length !== cachedTopSites.length ||
        next.some((s, i) => s?.url !== cachedTopSites[i]?.url || s?.title !== cachedTopSites[i]?.title);
      if (changed) {
        cachedTopSites = next;
        renderTopSites();
      }
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      refreshTopSitesIfChanged();
    }
  });
  window.addEventListener("focus", refreshTopSitesIfChanged);

  modalUrlInput?.addEventListener("input", () => updateModalValidation(false));
  modalCancelBtn?.addEventListener("click", closeShortcutModal);
  modalBackdrop?.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) {
      closeShortcutModal();
    }
  });

  modalForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const { valid, url } = normalizeAndValidateUrl(modalUrlInput?.value);
    if (!valid) {
      updateModalValidation(true);
      modalUrlInput?.focus();
      return;
    }

    const rawName = (modalNameInput?.value || "").trim();
    const finalTitle = rawName || formatSiteLabel({ url });

    if (editingTarget) {
      if (editingTarget.source === "synced" && Array.isArray(chromeSyncedShortcuts)) {
        chromeSyncedShortcuts = chromeSyncedShortcuts.map(item =>
          item.id === editingTarget.id ? { ...item, title: finalTitle, url } : item
        );
        chromeShortcutsDirty = true;
      } else if (editingTarget.source === "added") {
        addedShortcuts = addedShortcuts.map(item =>
          item.id === editingTarget.id ? { ...item, title: finalTitle, url } : item
        );
      } else {
        editedTopSites[editingTarget.originalUrl] = { title: finalTitle, url };
      }
    } else if (Array.isArray(chromeSyncedShortcuts)) {
      chromeSyncedShortcuts.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: finalTitle,
        url
      });
      chromeShortcutsDirty = true;
    } else {
      addedShortcuts.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: finalTitle,
        url
      });
    }

    saveShortcutState();
    closeShortcutModal();
    renderTopSites();
  });

  snackbarUndoBtn?.addEventListener("click", () => {
    const snap = lastSnapshot;
    lastSnapshot = null;
    hideSnackbar();
    restoreSnapshot(snap);
  });

  snackbarRestoreBtn?.addEventListener("click", async () => {
    lastSnapshot = null;
    hideSnackbar();
    hiddenUrls = new Set();
    editedTopSites = {};
    addedShortcuts = [];
    chromeShortcutsDirty = false;
    if (Array.isArray(chromeSyncedShortcuts) && await syncFromChromeIfClean()) {
      return;
    }
    chromeSyncedShortcuts = null;
    saveShortcutState();
    renderTopSites();
  });

  // 5. Search Submissions
  searchForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const query = searchInput?.value?.trim();
    if (!query) return;

    const urlPattern = /^(https?:\/\/)?([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/.*)?$/;
    if (urlPattern.test(query)) {
      const url = query.startsWith("http") ? query : `https://${query}`;
      window.location.href = url;
    } else {
      window.location.href = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    }
  });

  // 6. Interactive Startle on Canvas Click
  window.addEventListener("pointerdown", (e) => {
    if (!engine) return;
    const target = e.target;
    if (target && target.closest("#theme-dropdown-btn, #theme-dropdown-menu, .search-box, .site-tile, .ntp-nav-link, #shortcut-modal, .shortcut-menu, .ntp-snackbar, a, button, input")) {
      return;
    }
    const rect = canvas?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    engine.flock?.startle(x, y);
  });

  // 7. Keyboard Shortcuts (1-8 for species, H for UI toggle)
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (isModalOpen()) {
        closeShortcutModal();
        return;
      }
      closeShortcutMenu();
      closeMenu();
      return;
    }

    if (isModalOpen()) {
      return;
    }

    const tag = e.target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) {
      return;
    }

    if (e.key.toLowerCase() === "h") {
      isUiVisible = !isUiVisible;
      uiContainer?.classList.toggle("hidden-ui", !isUiVisible);
      return;
    }

    const keyMap = {
      "1": "butterflies",
      "2": "koi",
      "3": "jellyfish",
      "4": "dragonflies",
      "5": "frogs",
      "6": "cranes",
      "7": "crabs",
      "8": "manta"
    };

    if (keyMap[e.key]) {
      setSpecies(keyMap[e.key]);
    }
  });

  // 8. Storage Sync: Load saved animal & topSites preferences
  async function loadInitialState() {
    let savedAnimal = "koi";
    try {
      if (window.AsciiAnimalsStorage && chrome?.storage) {
        const res = await window.AsciiAnimalsStorage.get([
          "ascii_animal_theme",
          "hidden_top_sites",
          "edited_top_sites",
          "added_shortcuts",
          "chrome_synced_shortcuts",
          "chrome_shortcuts_dirty"
        ]);
        if (res?.ascii_animal_theme) {
          savedAnimal = res.ascii_animal_theme;
        }
        if (Array.isArray(res?.hidden_top_sites)) {
          hiddenUrls = new Set(res.hidden_top_sites);
        }
        if (res?.edited_top_sites && typeof res.edited_top_sites === "object") {
          editedTopSites = res.edited_top_sites;
        }
        if (Array.isArray(res?.added_shortcuts)) {
          addedShortcuts = res.added_shortcuts;
        }
        if (Array.isArray(res?.chrome_synced_shortcuts)) {
          chromeSyncedShortcuts = res.chrome_synced_shortcuts;
        }
        if (typeof res?.chrome_shortcuts_dirty === "boolean") {
          chromeShortcutsDirty = res.chrome_shortcuts_dirty;
        }
      } else {
        const local = localStorage.getItem("ascii_animal_theme");
        if (local) savedAnimal = local;
        const rawShortcuts = localStorage.getItem("ntp_shortcut_state");
        if (rawShortcuts) {
          const parsed = JSON.parse(rawShortcuts);
          if (Array.isArray(parsed?.hidden_top_sites)) {
            hiddenUrls = new Set(parsed.hidden_top_sites);
          }
          if (parsed?.edited_top_sites && typeof parsed.edited_top_sites === "object") {
            editedTopSites = parsed.edited_top_sites;
          }
          if (Array.isArray(parsed?.added_shortcuts)) {
            addedShortcuts = parsed.added_shortcuts;
          }
          if (Array.isArray(parsed?.chrome_synced_shortcuts)) {
            chromeSyncedShortcuts = parsed.chrome_synced_shortcuts;
          }
          if (typeof parsed?.chrome_shortcuts_dirty === "boolean") {
            chromeShortcutsDirty = parsed.chrome_shortcuts_dirty;
          }
        }
      }
    } catch (_) {}

    initEngine(savedAnimal);
    populateMenu();
    loadTopSites();
    syncFromChromeIfClean();
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync" && area !== "local") return;
      if (changes.ascii_animal_theme) {
        const newAnimal = changes.ascii_animal_theme.newValue;
        if (newAnimal && newAnimal !== currentAnimal) {
          setSpecies(newAnimal);
        }
      }
      let shortcutsChanged = false;
      if (changes.hidden_top_sites && Array.isArray(changes.hidden_top_sites.newValue)) {
        hiddenUrls = new Set(changes.hidden_top_sites.newValue);
        shortcutsChanged = true;
      }
      if (changes.edited_top_sites && typeof changes.edited_top_sites.newValue === "object") {
        editedTopSites = changes.edited_top_sites.newValue || {};
        shortcutsChanged = true;
      }
      if (changes.added_shortcuts && Array.isArray(changes.added_shortcuts.newValue)) {
        addedShortcuts = changes.added_shortcuts.newValue;
        shortcutsChanged = true;
      }
      if ("chrome_synced_shortcuts" in changes) {
        chromeSyncedShortcuts = Array.isArray(changes.chrome_synced_shortcuts.newValue)
          ? changes.chrome_synced_shortcuts.newValue
          : null;
        shortcutsChanged = true;
      }
      if (typeof changes.chrome_shortcuts_dirty?.newValue === "boolean") {
        chromeShortcutsDirty = changes.chrome_shortcuts_dirty.newValue;
      }
      if (shortcutsChanged) {
        renderTopSites();
      }
    });
  }

  loadInitialState();
})();
