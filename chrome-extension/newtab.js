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

  let engine = null;
  let currentAnimal = "koi";
  let isMenuOpen = false;
  let isUiVisible = true;
  let cachedTopSites = [];
  let hiddenUrls = new Set();
  let showAllSites = true;

  const MAX_COMPACT = 5;
  const MAX_EXPANDED = 10;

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

    if (chrome?.storage?.local) {
      chrome.storage.local.set({ ascii_animal_theme: animalKey });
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
  });

  // 4. Chrome Real Top-Sites Shortcuts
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

  function renderTopSites() {
    if (!topSitesGrid) return;
    topSitesGrid.innerHTML = "";

    const visible = cachedTopSites.filter(s => s?.url && !hiddenUrls.has(s.url));
    if (visible.length === 0) return;

    const limit = showAllSites ? MAX_EXPANDED : MAX_COMPACT;
    const shown = visible.slice(0, limit);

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

      const dismissBtn = document.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.className = "site-dismiss";
      dismissBtn.title = "Remove shortcut";
      dismissBtn.setAttribute("aria-label", `Remove ${label}`);
      dismissBtn.textContent = "×";
      dismissBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        hiddenUrls.add(site.url);
        chrome?.storage?.local?.set({ hidden_top_sites: Array.from(hiddenUrls) });
        renderTopSites();
      });

      tile.appendChild(circle);
      tile.appendChild(titleEl);
      tile.appendChild(dismissBtn);
      topSitesGrid.appendChild(tile);
    });

    if (visible.length > MAX_COMPACT) {
      const toggleRow = document.createElement("div");
      toggleRow.className = "show-toggle-row";

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "site-tile";
      toggleBtn.innerHTML = `
        <div class="site-icon-circle">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            ${showAllSites
              ? '<polyline points="18 15 12 9 6 15"></polyline>'
              : '<polyline points="6 9 12 15 18 9"></polyline>'}
          </svg>
        </div>
        <span class="site-title">${showAllSites ? "Show less" : "Show more"}</span>
      `;
      toggleBtn.addEventListener("click", () => {
        showAllSites = !showAllSites;
        chrome?.storage?.local?.set({ show_all_top_sites: showAllSites });
        renderTopSites();
      });

      toggleRow.appendChild(toggleBtn);
      topSitesGrid.appendChild(toggleRow);
    }
  }

  function loadTopSites() {
    if (!chrome?.topSites?.get) return;
    chrome.topSites.get((sites) => {
      cachedTopSites = Array.isArray(sites) ? sites : [];
      renderTopSites();
    });
  }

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
    if (target && target.closest("#theme-dropdown-btn, #theme-dropdown-menu, .search-box, .site-tile, .ntp-nav-link, a, button, input")) {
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
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) {
      return;
    }

    if (e.key === "Escape") {
      closeMenu();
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
      if (chrome?.storage?.local) {
        const res = await chrome.storage.local.get([
          "ascii_animal_theme",
          "hidden_top_sites",
          "show_all_top_sites"
        ]);
        if (res?.ascii_animal_theme) {
          savedAnimal = res.ascii_animal_theme;
        }
        if (Array.isArray(res?.hidden_top_sites)) {
          hiddenUrls = new Set(res.hidden_top_sites);
        }
        if (typeof res?.show_all_top_sites === "boolean") {
          showAllSites = res.show_all_top_sites;
        }
      } else {
        const local = localStorage.getItem("ascii_animal_theme");
        if (local) savedAnimal = local;
      }
    } catch (_) {}

    initEngine(savedAnimal);
    populateMenu();
    loadTopSites();
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.ascii_animal_theme) {
        const newAnimal = changes.ascii_animal_theme.newValue;
        if (newAnimal && newAnimal !== currentAnimal) {
          setSpecies(newAnimal);
        }
      }
    });
  }

  loadInitialState();
})();
