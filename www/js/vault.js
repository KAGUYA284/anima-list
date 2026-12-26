// IndexedDB owns the library and backups. A short-lived local journal bridges
// synchronous UI actions and asynchronous commits, including closing mid-write.
const journal = 'anima-v14-pending';
const active = 'anima-v14-ready';
let db;
let values = new Map();
let pending = new Map();
let revision = 0;

function commit(entries) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('values', 'readwrite');
        const store = tx.objectStore('values');
        for (const [key, value] of entries) {
            if (value === null) store.delete(key);
            else store.put(value, key);
        }
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = resolve;
    });
}

export async function initializeVault(initial) {
    if (!globalThis.indexedDB && !localStorage.getItem(active)) return;
    db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('anima-list-records', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('values');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    values = await new Promise((resolve, reject) => {
        const tx = db.transaction('values');
        const store = tx.objectStore('values');
        const keys = store.getAllKeys();
        const data = store.getAll();
        tx.oncomplete = () => resolve(new Map(keys.result.map((k,i) => [k,data.result[i]])));
        tx.onabort = () => reject(tx.error);
    });
    const recovery = new Map(JSON.parse(localStorage.getItem(journal) || '[]'));
    if (!values.has('order')) {
        if (localStorage.getItem(active)) throw new Error('未找到原有番剧库');
        const records = libraryEntries(initial);
        await commit(records);
        values = new Map(records);
    }
    if (recovery.size) {
        await commit(recovery);
        for (const [k,v] of recovery) values.set(k,v);
        localStorage.removeItem(journal);
    }
    localStorage.setItem(active, '1');
    db.onversionchange = () => db.close();
}

function libraryEntries(records) {
    const entries = new Map([['order',records.map(a => a.id)]]);
    for (const record of records) entries.set('item:' + record.id, record);
    if (entries.size !== records.length + 1) throw new Error('番剧记录 ID 重复');
    return entries;
}

export function vaultLibrary() {
    if (!db) return null;
    return values.get('order').map(id => {
        const item = values.get('item:' + id);
        if (!item) throw new Error('番剧库缺少记录');
        return item;
    });
}

function write(entries) {
    const changes = new Map(pending);
    for (const [k,v] of entries) changes.set(k,v);
    localStorage.setItem(journal, JSON.stringify([...changes]));
    pending = changes;
    for (const [k,v] of entries) {
        if (v === null) values.delete(k);
        else values.set(k,v);
    }
    const token = ++revision;
    commit(changes).then(() => {
        if (token !== revision) return;
        pending.clear();
        localStorage.removeItem(journal);
    }).catch(() => globalThis.window?.dispatchEvent(new CustomEvent('storage-error')));
}

export function writeLibrary(records) {
    if (!db) return false;
    const entries = libraryEntries(records);
    for (const id of values.get('order')) {
        const key = 'item:' + id;
        if (!entries.has(key)) entries.set(key,null);
        else if (entries.get(key) === values.get(key)) entries.delete(key);
    }
    write(entries);
    return true;
}

export function readValue(key) {
    if (db && values.has(key)) return values.get(key);
    return JSON.parse(localStorage.getItem(key) || 'null');
}

export function writeValue(key, value) {
    if (db) write([[key,value]]);
    else localStorage.setItem(key, JSON.stringify(value));
}
