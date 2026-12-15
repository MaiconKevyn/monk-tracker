'use strict';

// The two copies use the same logical clocks as sync. A crash between publishing
// a new base and removing its journal leaves redundant, replayable registers.
(function (root) {
  const BASE = 'retiroData';
  const PACKED = 'gzip:';
  const JOURNAL = 'monk.diaryChanges';
  const LARGE_DIARY = 128 * 1024;
  const MAX_JOURNAL = 16 * 1024;

  function create(storage, bridge, merge, reportSnapshot) {
    let baseLength = 0;
    let pending = {};
    let needsSnapshot = false;

    function mirror(text, partial) {
      if (!bridge?.saveDiarySnapshot) return;
      try {
        needsSnapshot = !(partial ? bridge.saveDiaryChanges(text) : bridge.saveDiarySnapshot(text));
      } catch {
        needsSnapshot = true;
      }
      reportSnapshot(!needsSnapshot);
    }

    function writeBase(text) {
      // Preserve both copies. Only the WebView copy can be compressed, and
      // setItem replaces the previous base atomically even at quota.
      try {
        storage.setItem(BASE, text);
      } catch (error) {
        if (error.name !== 'QuotaExceededError' || !bridge?.packDiary || !bridge.unpackDiary) throw error;
        const encoded = bridge.packDiary(text);
        if (!encoded || encoded.length + PACKED.length >= text.length) throw error;
        storage.setItem(BASE, PACKED + encoded);
      }
    }

    function persist(diary, edits) {
      if (edits && baseLength >= LARGE_DIARY && !needsSnapshot &&
          (!bridge || (bridge.saveDiaryChanges && bridge.readDiaryChanges))) {
        const next = {...pending, ...edits};
        const text = JSON.stringify(next);
        if (text.length <= MAX_JOURNAL) {
          try {
            storage.setItem(JOURNAL, text);
            pending = next;
            mirror(text, true);
            return;
          } catch (error) {
            // At quota, replacing the base can still fit. Keep both old keys
            // untouched until the new base is committed.
            if (error.name !== 'QuotaExceededError') throw error;
          }
        }
      }
      const text = JSON.stringify(diary);
      writeBase(text);
      baseLength = text.length;
      pending = {};
      // A failed cleanup cannot undo a committed base. Old revisions are
      // harmless on replay and will be replaced by the next successful write.
      try { storage.removeItem(JOURNAL); } catch { /* Already consolidated. */ }
      mirror(text, false);
    }

    function read() {
      const stored = storage.retiroData ?? '{}';
      let raw = stored;
      if (stored.startsWith(PACKED)) {
        // On failure keep the unreadable original for the recovery screen.
        try { raw = bridge?.unpackDiary?.(stored.slice(PACKED.length)) || stored; }
        catch { /* The native copy can still be read independently. */ }
      }
      const changes = storage.getItem(JOURNAL) ?? '{}';
      const backup = bridge?.readDiarySnapshot ? bridge.readDiarySnapshot() : '{}';
      const extra = bridge?.readDiaryChanges ? bridge.readDiaryChanges() : '{}';
      const same = raw === backup && changes === extra;
      baseLength = raw.length;
      const original = () => changes === '{}' ? raw : JSON.stringify({base:raw,changes});
      const sources = same ? [raw, changes] : [raw, changes, backup, extra];
      let diary, recovery, retired;
      try {
        const maps = sources.map(text => JSON.parse(text));
        diary = merge(...maps);
        retired = Object.hasOwn(maps[0], 'focus');
        pending = maps[1];
        if (raw === '{}' && backup === '{}' && (changes !== '{}' || extra !== '{}')) {
          recovery = {raw:original(), snapshot:extra !== '{}'};
        }
      } catch {
        // Only the explicit recovery screen can replace a damaged file. Keep
        // intact fragments available even when just one journal is unreadable.
        const valid = [];
        recovery = {raw:original(), snapshot:same};
        sources.forEach((text, index) => {
          try { valid.push(merge(JSON.parse(text))); }
          catch { if (index >= 2) recovery.snapshot = true; }
        });
        diary = merge(...valid);
      }
      return {
        diary, recovery, raw, original,
        consolidate: !recovery && (retired || (!!bridge?.saveDiarySnapshot && !same))
      };
    }

    return {read, persist, retry:diary => mirror(JSON.stringify(diary), false)};
  }

  if (typeof module !== 'undefined') module.exports = create;
  else root.createDiaryStorage = create;
})(globalThis);
