// The browser retains encrypted scripts and settings only. WAVs stay in this tab.
window.audioLibrary = (() => {
  const auth = window.studioSession;
  const entries = new Map();
  const volatile = new Set();
  const encoder = new TextEncoder();
  let opening, access, loaded, epoch = 0;

  function database() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('ava-audio', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('scripts');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = null; };
        resolve(db);
      };
      request.onblocked = request.onerror = () => reject(Error('Storage unavailable.'));
    }).catch(error => { opening = null; throw error; });
    return opening;
  }

  async function transaction(mode, operation) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('scripts', mode);
      const result = operation(tx.objectStore('scripts'));
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(tx.error || Error('Could not access the library.'));
    });
  }

  async function unlock() {
    if (!await auth.ready(false)) throw Error('Sign in to open saved scripts.');
    if (!access) access = auth.request('audio-library').then(({material}) =>
      crypto.subtle.importKey('raw', Uint8Array.from(atob(material), c => c.charCodeAt(0)),
        'AES-GCM', false, ['encrypt', 'decrypt'])
    ).catch(error => { access = null; throw error; });
    return access;
  }

  function check(version) {
    if (version !== epoch || !auth.signedIn) throw Error('Sign in to open saved scripts.');
  }

  async function load(version) {
    const key = await unlock();
    const records = await transaction('readonly', store => store.getAll());
    let unreadable = 0;
    for (const {id, iv, data} of records) {
      try {
        const bytes = await crypto.subtle.decrypt({name:'AES-GCM', iv, additionalData:encoder.encode(id)}, key, data);
        const item = JSON.parse(new TextDecoder().decode(bytes));
        if (item.id === id && version === epoch && !volatile.has(id)) entries.set(id, item);
      } catch { unreadable++; } // Never remove unreadable or other-owner records.
    }
    check(version);
    return unreadable;
  }

  async function list() {
    const version = epoch;
    let warning = '';
    try {
      if (!loaded) loaded = load(version).catch(error => { loaded = null; throw error; });
      if (await loaded) warning = 'Some saved scripts could not be opened.';
    } catch {
      warning = 'Browser storage unavailable. New scripts stay in this tab.';
    }
    check(version);
    return {items:[...entries.values()].sort((a,b) => b.created - a.created), warning};
  }

  async function save(project) {
    const version = epoch;
    check(version);
    // Persist only the approved script, never media, command history or credentials.
    const {id, title, mode, text, turns, cast, voice, speed, duration, created} = project;
    const record = structuredClone({id, title, mode, text, turns, cast, voice, speed, duration, created});
    let persisted = false;
    try {
      const key = await unlock();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:encoder.encode(id)},
        key, encoder.encode(JSON.stringify(record)));
      check(version);
      await transaction('readwrite', store => store.put({id, iv, data}, id));
      persisted = true;
    } catch { /* The tab can keep working if private browsing or quota blocks storage. */ }
    check(version);
    entries.set(id, record);
    if (!persisted) volatile.add(id);
    return persisted;
  }

  async function remove(id) {
    if (!entries.has(id)) return;
    check(epoch);
    if (!volatile.has(id)) await transaction('readwrite', store => store.delete(id));
    entries.delete(id);
    volatile.delete(id);
  }

  function reset() {
    epoch++;
    entries.clear();
    volatile.clear();
    loaded = access = null;
  }
  window.addEventListener('studio-session', ({detail}) => {
    if (!detail.signedIn && detail.wasSignedIn) reset();
  });
  return {list, save, remove, get hasVolatile() { return volatile.size > 0; }};
})();
