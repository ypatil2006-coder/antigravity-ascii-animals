(() => {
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

  window.AsciiAnimalsStorage = { get, set };
})();
