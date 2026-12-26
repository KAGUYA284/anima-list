import { readValue, writeValue } from './vault.js';
import { createBackup, readBackup } from './data.js';
import { generateId } from './utils.js';

const BACKUP_KEY = 'anima-operation-backups';
export const MAX_OPERATION_BACKUPS = 3;

const manualKey = owner => 'anima-manual-saves:' + owner;

export function loadManualBackups(owner) {
    return owner ? loadOperationBackups(manualKey(owner)) : [];
}

export function saveManualBackup(owner, records) {
    if (!owner || !records.length) throw new Error('登录后才能为非空番剧库存档');
    const backup = createBackup(records);
    const entry = { id:generateId(), reason:'本机手动存档', createdAt:backup.exportedAt, backup };
    const saved = [entry, ...loadManualBackups(owner)].slice(0, MAX_OPERATION_BACKUPS);
    try { writeValue(manualKey(owner), saved); }
    catch { throw new Error('本机手动存档保存失败，请检查存储空间'); }
    return entry;
}

const SYNC_KEY = 'anima-sync-backups';
export function loadOperationBackups(key) {
    if (!key) return [...loadOperationBackups(BACKUP_KEY),...loadOperationBackups(SYNC_KEY)]
        .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    try {
        const saved = readValue(key);
        if (!Array.isArray(saved)) return [];
        return saved.filter(item => item && typeof item.id === 'string' && Array.isArray(item.backup?.records))
            .slice(0, MAX_OPERATION_BACKUPS);
    } catch { return []; }
}

/** 操作前仅保留最近三份非空记录，失败时让调用方停止覆盖。 */
export function saveOperationBackup(records, reason, routine = false) {
    if (!records.length) return true;
    try {
        const key = routine ? SYNC_KEY : BACKUP_KEY;
        const entry = { routine, id: generateId(), reason, createdAt: new Date().toISOString(), backup: createBackup(records) };
        const backups = [entry, ...loadOperationBackups(key)].slice(0, MAX_OPERATION_BACKUPS);
        writeValue(key, backups);
        return true;
    } catch (error) {
        console.error('[Backup] 操作前备份失败', error);
        globalThis.window?.dispatchEvent?.(new CustomEvent('backup-error'));
        return false;
    }
}

export function readOperationBackup(id, owner) {
    const entry = [...loadManualBackups(owner),...loadOperationBackups()].find(item => item.id === id);
    return entry ? readBackup(entry.backup).records : null;
}
