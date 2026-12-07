(() => {
  const HOST_NAME = "com.asciianimals.sync";
  const syncArea = typeof chrome !== "undefined" ? chrome?.storage?.sync : null;
  const localArea = typeof chrome !== "undefined" ? chrome?.storage?.local : null;

  async function get(keys) {
    if (!syncArea && !localArea) return {};
    if (!syncArea) return (await localArea.get(keys)) || {};

    const syncData = (await syncArea.get(keys)) || {};
    const missing = keys.filter(k => syncData[k] === undefined);
    if (missing.length > 0 && localArea) {
      const localData = (await localArea.get(missing)) || {};
      const toMigrate = {};
      for (const k of missing) {
        if (localData[k] !== undefined) {
          syncData[k] = localData[k];
          toMigrate[k] = localData[k];
        }
      }
      if (Object.keys(toMigrate).length > 0) {
        syncArea.set(toMigrate).catch(() => {});
      }
    }
    return syncData;
  }

  async function set(items) {
    if (syncArea) {
      try {
        await syncArea.set(items);
        return;
      } catch (_) {}
    }
    if (localArea) {
      await localArea.set(items);
    }
  }

  function normalizeShortcutsList(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length && out.length < 10; i++) {
      const raw = list[i];
      const url = typeof raw?.url === "string" ? raw.url.trim() : "";
      if (!url) continue;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
        const title = (typeof raw?.title === "string" ? raw.title.trim() : "") || parsed.hostname.replace(/^www\./, "");
        out.push({
          id: `chrome-${i}`,
          title,
          url: parsed.href
        });
      } catch (_) {}
    }
    return out;
  }

  async function syncChromeShortcuts() {
    if (typeof chrome === "undefined" || !chrome?.runtime?.sendNativeMessage) {
      return { ok: false, error: "Native messaging unavailable" };
    }
    try {
      const resp = await chrome.runtime.sendNativeMessage(HOST_NAME, { action: "get_shortcuts" });
      if (!resp || !resp.ok) {
        return { ok: false, error: resp?.error || "Sync failed" };
      }
      const shortcuts = normalizeShortcutsList(resp.shortcuts);
      await set({
        chrome_synced_shortcuts: shortcuts,
        chrome_shortcuts_dirty: false
      });
      return { ok: true, profile: resp.profile || "Default", shortcuts };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  window.AsciiAnimalsStorage = {
    get,
    set,
    normalizeShortcutsList,
    syncChromeShortcuts
  };
})();
