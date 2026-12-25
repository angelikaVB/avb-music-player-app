// AVB Player on a computer: "AVB Music Player.exe" serves this page at localhost:47812 and does for it
// what the phone app's Android side does (launcher\Desktop.cs) - the computer's songs in All music,
// saving, deleting (to the Recycle Bin), renaming, showing a file in its folder.  This gives it the
// same functions as the phone (window.AVBAndroid), so app.js runs the same on both.  Anywhere else
// (the phone, the web page) it does nothing.
(function () {
  if (!(["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "47812")) return;
  // the phone answers at once, so these do too (a short synchronous request to the program next door)
  const call = (name, ...args) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/__bridge/" + name, false);
    x.setRequestHeader("Content-Type", "application/json");
    x.send(JSON.stringify(args));
    if (x.status !== 200) throw new Error(name + " failed");
    return JSON.parse(x.responseText).r;
  };
  // the same without holding the page: the list of a whole computer can take the disk a minute, and the page
  // (its buttons, a song being opened) stood still for all of it (2026-12-15)
  const callLater = async (name, ...args) => {
    const x = await fetch("/__bridge/" + name, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args) });
    if (!x.ok) throw new Error(name + " failed");
    return (await x.json()).r;
  };
  // About one connection in 250 to the program next door fails (ERR_CONNECTION_TIMED_OUT, measured 2026-12-25), and a cut
  // takes a hundred: one in three broke halfway.  So saving asks again; a piece says where it belongs (at), so one that
  // did arrive is not written twice.
  const again = f => { for (let n = 1; ; n++) try { return f(); } catch (e) { if (n === 6) throw e; } };
  const at = {};
  const savePiece = async (id, b64) => {
    const from = at[id] || 0;
    for (let n = 1; ; n++) try {
      const ok = await callLater("saveChunk", id, b64, from);
      if (ok) at[id] = from + b64.length / 4 * 3 - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
      return ok;
    } catch (e) { if (n === 6) throw e; await new Promise(r => setTimeout(r, 100 * n)); }
  };
  const saveEnd = (id, show) => { delete at[id]; return again(() => call("saveEnd", id, !!show)); };
  let changes = 0;                       // deletes and renames so far: a list asked for before one is out of date
  const later = f => setTimeout(f, 0);
  const none = () => { };
  window.AVBAndroid = {
    platform: () => "desktop",
    // the songs
    // the whole computer; of files that are the very same, the one a favorite, playlist or note is on is the one shown
    listMusic: () => call("listMusic", window.avbKeepIds ? window.avbKeepIds() : ""),
    listMusicLater: async () => {
      for (;;) { const n = changes, r = await callLater("listMusic", window.avbKeepIds ? window.avbKeepIds() : ""); if (n === changes) return r; }
    },
    songEntry: id => callLater("entry", id),
    scanning: () => call("scanning"),
    listRecordings: () => call("listRecordings"),
    albumArt: () => "",
    takePending: () => "[]",
    // saving: copies and cuts to Downloads, recordings to Music\AVB Player Recordings
    saveBegin: (name, mime, where) => again(() => call("saveBegin", name, mime, where || "downloads")),
    saveChunk: savePiece,                // a promise here, true/false at once on the phone: await it
    saveEnd: id => saveEnd(id),
    // delete (to the Recycle Bin) and rename: the answers come back the way the phone sends them
    deletePhone: (ids, token) => later(() => { let ok = false; try { ok = !!call("deleteFiles", ids); changes++; } catch (_) { } window.avbDeleted && window.avbDeleted(token, ok); }),
    renamePhone: (id, name, token) => later(() => { let r = ""; try { r = call("rename", id, name) || ""; changes++; } catch (_) { } window.avbRenamed && window.avbRenamed(token, r); }),
    canManageMedia: () => true,          // a computer asks nothing more than the app's own question
    askManageMedia: () => true,
    // share = show the file in File Explorer
    shareMedia: id => call("reveal", id),
    shareMediaMany: ids => call("reveal", ids),
    shareBegin: (name, mime) => again(() => call("saveBegin", name, mime, "downloads")),
    shareEnd: id => saveEnd(id, true),
    shareApp: link => { try { navigator.clipboard.writeText(link); } catch (_) { } },
    // Settings
    addToHome: () => !!call("addToHome"),
    askDefault: () => call("askDefault"),
    version: () => call("version"),
    versionCode: () => call("versionCode"),
    updatedAgo: () => -1,
    // the computer's copy updates with its folder: the newest version is always the one running
    updateCheck: () => later(() => window.avbUpdateInfo && window.avbUpdateInfo(JSON.stringify({ code: window.AVBAndroid.versionCode(), name: window.AVBAndroid.version(), url: "" }))),
    updateInstall: () => "bad",
    openInstallSettings: none,
    // playing: the computer's media keys go through the browser's own media session
    mediaFocus: () => true, mediaState: none, mediaArt: none, playing: none, inCall: () => false,
  };
})();
