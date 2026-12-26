import { APP_VERSION, SCHEMA_VERSION, SYNC_API_URL } from './constants.js';
import { readBackup } from './data.js';
import { secureTokenStorage } from './secure-storage.js';
import { replaceAnimeList, state } from './store.js';
import { readValue, writeValue } from './vault.js';
import { compareLibraries } from './sync-merge.js';
import { bindOwner, syncDataStorage } from './sync-storage.js';
import { decideSyncAction, hasSyncableAnimeList, hasSyncableSnapshot } from './sync-core.js';
import { saveManualBackup, saveOperationBackup } from './backups.js';

const AUTH_USER_KEY = 'ANIMA_AUTH_USER';
let syncStatus = { phase: 'idle', message: '尚未同步', lastSyncedAt: 0, conflict: null, protection: null };
let autoSyncTimer = null;
let localChangeVersion = 0;
let operationTail = Promise.resolve();
const pendingOperations = new Map();

export class SyncConflictError extends Error {
    constructor(remote, localSnapshot) {
        super('SYNC_CONFLICT');
        this.name = 'SyncConflictError';
        this.remote = remote;
        this.localSnapshot = localSnapshot;
    }
}

export function getSyncStatus() { return syncStatus; }
export function getStoredUser() {
    try { return JSON.parse(localStorage.getItem(AUTH_USER_KEY) || 'null'); } catch { return null; }
}

function setStatus(updates) {
    syncStatus = { ...syncStatus, ...updates };
    window.dispatchEvent(new CustomEvent('sync-state-changed', { detail: syncStatus }));
}

export function normalizeSyncApiUrl(value) {
    const raw = String(value || '').trim().replace(/\/+$/, '');
    if (!raw) return '';
    try {
        const url = new URL(raw);
        if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return url.href.replace(/\/+$/, '');
    } catch { /* invalid URL */ }
    throw new Error('同步服务地址必须使用 HTTPS（本机开发地址除外）');
}

async function apiRequest(path, options = {}) {
    const base = normalizeSyncApiUrl(SYNC_API_URL);
    const token = await secureTokenStorage.getToken();
    const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    const attempts = options.method === 'GET' || !options.method ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            const desktopFetch = globalThis.animaListDesktop?.syncFetch;
            if (desktopFetch) {
                const result = await desktopFetch(`${base}${path}`, { method: options.method || 'GET', headers, body: options.body || '' });
                response = { status: result.status, ok: result.ok, json: async () => JSON.parse(result.body) };
            } else response = await fetch(`${base}${path}`, { ...options, headers });
            break;
        }
        catch (error) {
            if (attempt + 1 >= attempts) throw error;
            await new Promise(resolve => setTimeout(resolve, 350));
        }
    }
    let payload = null;
    try { payload = await response.json(); } catch { /* handled below */ }
    if (response.status === 401) {
        await logout();
        throw new Error('登录状态已失效，请重新登录');
    }
    if (!response.ok) {
        if (path === '/api/sync/manual') {
            if (response.status === 404) throw new Error('云端未启用手动存档，请更新 Worker 和 D1');
            if (response.status === 409) throw new Error('其他设备已更新手动存档，请重新确认');
        }
        if (response.status === 409 && payload?.error?.code === 'SYNC_CONFLICT') {
            throw new SyncConflictError(payload.remote, createLocalSnapshot());
        }
        throw new Error(payload?.error?.message || `云同步请求失败（${response.status}）`);
    }
    return payload?.data;
}

export async function register(email, password) {
    return apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export async function login(email, password) {
    const data = await apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    const owner = localStorage.getItem('anima-library-owner');
    if (owner !== data.user.id && state.animeList.length && !globalThis.confirm('将本机 ' + state.animeList.length + ' 部番剧与 ' + data.user.email + ' 关联？如需保留独立书库，请取消并先导出本地记录。')) throw new Error('未关联本机书库');
    if (pendingOperations.size) throw new Error('正在同步，请稍后再切换账号');
    if (!(await secureTokenStorage.setToken(data.accessToken))) throw new Error('当前设备安全凭据存储不可用');
    bindOwner(data.user.id, state.animeList.length);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
    setStatus({ phase: 'idle', message: '已登录，等待同步', conflict: null, protection: null });
    return data.user;
}

export async function logout() {
    clearTimeout(autoSyncTimer);
    const old = getStoredUser();
    if (old && !localStorage.getItem('anima-library-owner')) localStorage.setItem('anima-library-owner',old.id);
    await secureTokenStorage.removeToken();
    localStorage.removeItem(AUTH_USER_KEY);
    setStatus({ phase: 'idle', message: '尚未登录', conflict: null, protection: null });
}

export function createLocalSnapshot() {
    // 可重新获取的资料保留在本机，云端额度用于观看进度和笔记。
    return {
        schemaVersion: SCHEMA_VERSION,
        records: state.animeList.map(({ metadata: _metadata, ...record }) => JSON.parse(JSON.stringify(record))),
    };
}

function captureLocal() {
    return { snapshot: createLocalSnapshot(), records: state.animeList, version: localChangeVersion };
}

function localChanged(captured) {
    return captured.version !== localChangeVersion || (captured.records !== state.animeList
        && JSON.stringify(captured.snapshot) !== JSON.stringify(createLocalSnapshot()));
}

function runOperation(key, operation, { manual = false } = {}) {
    if (pendingOperations.has(key)) return pendingOperations.get(key);
    const pending = operationTail.then(operation).catch(error => {
        if (manual) throw error; // Manual saves never change the automatic conflict panel.
        if (error instanceof SyncConflictError) {
            setStatus({ phase: 'conflict', message: '检测到多设备修改冲突，请查看最新云端数据后选择', conflict: error, protection: null });
        } else if (error.protection) {
            setStatus({ phase: 'protected', message: error.message, conflict: null, protection: error.protection });
        } else {
            setStatus({ phase: 'error', message: error.message || '同步失败', conflict: null, protection: null });
        }
        throw error;
    });
    pendingOperations.set(key, pending);
    operationTail = pending.catch(() => {});
    const cleanup = () => { if (pendingOperations.get(key) === pending) pendingOperations.delete(key); };
    pending.then(cleanup, cleanup);
    return pending;
}

function protectedError(message, protection) {
    const error = new Error(message);
    error.protection = protection;
    return error;
}

async function requireLogin() {
    if (!getStoredUser() || !(await secureTokenStorage.getToken())) throw new Error('请先登录云同步账号');
}

function finishSync(message) {
    setStatus({ phase: 'success', message, lastSyncedAt: Date.now(), conflict: null, protection: null });
}

async function hashSnapshot(snapshot) {
    const canonicalize = value => {
        if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
        if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
        return JSON.stringify(value);
    };
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalize(snapshot)));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function baseKey() { return 'sync-base:' + getStoredUser()?.id; }
function remember(revision, snapshot) {
    writeValue(baseKey(), { revision, records:snapshot.records });
    syncDataStorage.setRevision(revision);
}
function commonBase() {
    const base = readValue(baseKey());
    return base?.revision === syncDataStorage.getRevision() ? base.records : null;
}
export function conflictPreview(conflict, choices) {
    return compareLibraries(commonBase(),conflict.localSnapshot.records,conflict.remote.snapshot.records,choices);
}
export function snapshotBytes(snapshot = createLocalSnapshot()) {
    return new TextEncoder().encode(JSON.stringify(snapshot)).byteLength;
}

async function upload(captured, baseRevision, previousRemote = null, routine = false, merging = false) {
    if (snapshotBytes(captured.snapshot) > 1048576) throw new Error('记录超出 1 MiB 云端上限，请先导出本地 JSON');
    const owner = getStoredUser()?.id;
    if (hasSyncableSnapshot(previousRemote?.snapshot)) {
        const { records } = readBackup(previousRemote.snapshot);
        if (!saveOperationBackup(records, '覆盖云端前', routine)) throw new Error('操作前备份保存失败，已停止覆盖云端');
    }
    const data = await apiRequest('/api/sync', {
        method: 'PUT',
        body: JSON.stringify({
            snapshot: captured.snapshot, dataVersion: SCHEMA_VERSION, appVersion: APP_VERSION, baseRevision,
            clientUpdatedAt: syncDataStorage.getClientUpdatedAt() || Date.now(),
        }),
    });
    if (owner !== getStoredUser()?.id) throw new Error('账号已切换，请重新同步');
    if (merging) return data;
    remember(data.revision, captured.snapshot);
    const changedDuringUpload = localChanged(captured);
    syncDataStorage.setDirty(changedDuringUpload);
    syncDataStorage.setLastHash(data.dataHash);
    if (changedDuringUpload) scheduleAutoSync();
    return data;
}

function recordsWithLocalMetadata(remote) {
    const { records, errors } = readBackup(remote.snapshot);
    if (errors.length || !records.length) throw new Error('云端记录不完整，已暂停覆盖');
    const byBangumiId = new Map(state.animeList.filter(record => record.bgmId).map(record => [record.bgmId, record]));
    const byId = new Map(state.animeList.map(record => [record.id, record]));
    for (const record of records) {
        const local = byBangumiId.get(record.bgmId) || byId.get(record.id);
        if (local && local.bgmId === record.bgmId && local.metadata
            && Object.values(local.metadata).some(value => typeof value === 'string' ? Boolean(value) : Object.keys(value || {}).length > 0)) {
            record.metadata = local.metadata;
        }
    }
    return records;
}

function applyRemote(remote, routine = false, skipBackup = false) {
    const records = recordsWithLocalMetadata(remote);
    if (!replaceAnimeList(records, { markDirty: false, backupReason: skipBackup ? '' : '云端覆盖前', routine })) throw new Error('云端数据无法写入本地，请检查自动备份和存储空间');
    remember(remote.revision, remote.snapshot);
    syncDataStorage.setDirty(false);
    syncDataStorage.setDataVersion(remote.dataVersion || SCHEMA_VERSION);
    syncDataStorage.setLastHash(remote.dataHash || '');
}

const manualPath = '/api/sync/manual';
export function manualBusy() {
    return pendingOperations.has('manual-save') || pendingOperations.has('manual-restore');
}

function checkManualOwner(owner) {
    if (!owner || owner !== getStoredUser()?.id) throw new Error('账号已切换，已停止手动存档操作');
}

export function saveManualArchive(confirmOverwrite) {
    const owner = getStoredUser()?.id;
    const records = state.animeList;
    const snapshot = createLocalSnapshot();
    return runOperation('manual-save', async () => {
        checkManualOwner(owner);
        if (!hasSyncableSnapshot(snapshot)) throw new Error('本地番剧列表为空，不可手动存档');
        const saved = saveManualBackup(owner, records);
        try {
            if (!navigator.onLine) throw new Error('当前离线');
            if (snapshotBytes(snapshot) > 1048576) throw new Error('记录超出云端 1 MiB 限制');
            await requireLogin();
            const previous = await apiRequest(manualPath);
            checkManualOwner(owner);
            if (!Number.isSafeInteger(previous?.revision)) throw new Error('无法读取手动存档版本');
            if (previous.revision && !confirmOverwrite?.(previous)) {
                return {cloud:false, message:'已保存本机手动存档，云端存档未替换'};
            }
            const result = await apiRequest(manualPath, {
                method:'PUT', body:JSON.stringify({
                    snapshot, dataVersion:SCHEMA_VERSION, appVersion:APP_VERSION, baseRevision:previous.revision,
                    clientUpdatedAt:Date.parse(saved.createdAt),
                }),
            });
            checkManualOwner(owner);
            if (result?.revision !== previous.revision + 1) throw new Error('未收到云端确认');
            return {cloud:true, message:'本机和云端手动存档已保存'};
        } catch (error) {
            return {cloud:false, message:'仅保存了本机手动存档：' + error.message};
        }
    }, {manual:true});
}

export function restoreManualArchive(confirmRestore) {
    const owner = getStoredUser()?.id;
    return runOperation('manual-restore', async () => {
        checkManualOwner(owner);
        await requireLogin();
        if (!navigator.onLine) throw new Error('当前离线，可使用本机手动存档');
        const before = captureLocal();
        const remote = await apiRequest(manualPath);
        checkManualOwner(owner);
        if (!hasSyncableSnapshot(remote?.snapshot)) throw new Error('当前账号暂无云端手动存档');
        if (localChanged(before)) throw new Error('读取期间本机记录有变化，请重新确认恢复');
        const records = recordsWithLocalMetadata(remote);
        if (!confirmRestore?.(remote)) return false;
        // Treat an explicit restore as a local edit, not as an automatic cloud revision.
        if (!replaceAnimeList(records, {backupReason:'恢复云端手动存档前'})) throw new Error('备份或恢复失败，请检查本机存储空间');
        return true;
    }, {manual:true});
}

export function syncNow() {
    return runOperation('sync', performSync);
}

async function performSync() {
    await requireLogin();
    if (!hasSyncableAnimeList(state.animeList)) {
        setStatus({ phase: 'protected', message: '本地番剧列表为空，不可同步', conflict: null, protection: 'local' });
        return { action: 'blocked-empty' };
    }
    if (!navigator.onLine) { setStatus({ phase: 'offline', message: '当前离线，联网后自动同步' }); return { action: 'offline' }; }
    setStatus({ phase: 'syncing', message: '正在检查云端数据…', conflict: null, protection: null });
    const remote = await apiRequest('/api/sync', { method: 'GET' });
    if (!hasSyncableSnapshot(remote.snapshot)) {
        setStatus({ phase: 'protected', message: '云端数据为空，不可同步', conflict: null, protection: 'remote' });
        return { action: 'blocked-empty-remote', remote };
    }
    let captured;
    let localHash;
    do {
        captured = captureLocal();
        localHash = await hashSnapshot(captured.snapshot);
    } while (localChanged(captured));
    if (!hasSyncableSnapshot(captured.snapshot)) {
        setStatus({ phase: 'protected', message: '本地番剧列表为空，不可同步', conflict: null, protection: 'local' });
        return { action: 'blocked-empty' };
    }
    if (!getStoredUser()) throw new Error('已退出登录');
    const action = decideSyncAction({
        remoteRevision: Number(remote.revision) || 0,
        localRevision: syncDataStorage.getRevision(),
        localDirty: syncDataStorage.isDirty(),
        localCount: state.animeList.length,
        remoteHash: remote.dataHash || '', localHash,
    });
    if (action === 'upload') await upload(captured, Number(remote.revision) || 0, remote, true);
    else if (action === 'download') applyRemote(remote, true);
    else if (action === 'accept-equal') {
        remember(remote.revision, remote.snapshot);
        syncDataStorage.setDirty(false);
        syncDataStorage.setLastHash(remote.dataHash || localHash);
    } else if (action === 'conflict') {
        const conflict = new SyncConflictError(remote, captured.snapshot);
        const base = commonBase();
        if (!base || Number(remote.revision) <= syncDataStorage.getRevision()) throw conflict;
        const plan = conflictPreview(conflict);
        if (plan.unresolved || !plan.records.length) throw conflict;
        await commitMerge(conflict,plan.records);
        return { action:'merged' };
    }
    finishSync(action === 'none' ? '本地与云端已一致' : (syncDataStorage.isDirty() ? '本次同步完成，新修改将继续同步' : '同步完成'));
    return { action, remote };
}

export function initializeCloud() {
    return runOperation('initialize', async () => {
        await requireLogin();
        if (!hasSyncableAnimeList(state.animeList)) throw protectedError('本地番剧列表为空，不能初始化云端', 'local');
        if (!navigator.onLine) throw new Error('当前离线，请联网后初始化云端');
        setStatus({ phase: 'syncing', message: '正在检查并初始化云端…', conflict: null, protection: null });
        const remote = await apiRequest('/api/sync', { method: 'GET' });
        if (hasSyncableSnapshot(remote.snapshot)) throw protectedError('云端已有番剧，请使用普通同步或从云端恢复', 'remote-existing');
        const captured = captureLocal();
        if (!hasSyncableSnapshot(captured.snapshot)) throw protectedError('本地番剧列表为空，不能初始化云端', 'local');
        await upload(captured, Number(remote.revision) || 0);
        finishSync(syncDataStorage.isDirty() ? '云端初始化完成，新修改将继续同步' : '云端初始化完成');
        return { action: 'initialize' };
    });
}

export function restoreFromCloud() {
    return runOperation('restore', async () => {
        await requireLogin();
        if (!navigator.onLine) throw new Error('当前离线，请联网后从云端恢复');
        setStatus({ phase: 'syncing', message: '正在从云端恢复…', conflict: null, protection: null });
        const captured = captureLocal();
        const remote = await apiRequest('/api/sync', { method: 'GET' });
        if (!hasSyncableSnapshot(remote.snapshot)) throw protectedError('云端数据为空，无法恢复', 'remote');
        if (localChanged(captured)) throw new Error('恢复期间本地记录已修改，请重新确认从云端恢复');
        applyRemote(remote);
        finishSync('已从云端恢复');
        return { action: 'restore', remote };
    });
}

async function commitMerge(conflict, records) {
    if (!records.length || !state.animeList.length) throw new Error('不能合并为空列表');
    if (new Set(records.map(r=>r.id)).size !== records.length) throw new Error('作品关联存在冲突，请先核对条目');
    if (JSON.stringify(createLocalSnapshot()) !== JSON.stringify(conflict.localSnapshot)) throw new SyncConflictError(conflict.remote, createLocalSnapshot());
    if (!saveOperationBackup(state.animeList, '合并本地前')) throw new Error('无法保存合并前备份');
    const captured = captureLocal();
    const snapshot = {schemaVersion:SCHEMA_VERSION,records:records.map(({metadata,...r})=>r)};
    const result = await upload({...captured,snapshot},conflict.remote.revision,conflict.remote,false,true);
    if (localChanged(captured)) {
        // Do not let a subsequent automatic upload undo a remote edit.
        writeValue(baseKey(), null);
        syncDataStorage.setRevision(0);
        syncDataStorage.setDirty(true);
        throw new SyncConflictError({...result,snapshot},createLocalSnapshot());
    }
    applyRemote({...result,snapshot},false,true);
    finishSync('已合并两端修改');
}
export function resolveMerge(choices) {
    const conflict = syncStatus.conflict;
    return runOperation('merge',async () => {
        await requireLogin();
        if (!conflict || conflict !== syncStatus.conflict) throw new Error('请重新预览');
        const plan = conflictPreview(conflict,choices);
        if (plan.unresolved) throw conflict;
        await commitMerge(conflict,plan.records);
    });
}

export function resolveConflict(choice, conflict = syncStatus.conflict) {
    return runOperation(`resolve-${choice}`, () => performResolveConflict(choice, conflict));
}

async function performResolveConflict(choice, conflict) {
    await requireLogin();
    if (!(conflict instanceof SyncConflictError)) throw new Error('没有待处理的同步冲突');
    if (!hasSyncableSnapshot(conflict.remote?.snapshot)) {
        setStatus({ phase: 'protected', message: '云端数据为空，不可同步', conflict: null, protection: 'remote' });
        throw new Error('云端数据为空，不可同步');
    }
    if (choice === 'remote') {
        const captured = captureLocal();
        const latest = await apiRequest('/api/sync', { method: 'GET' });
        if (!hasSyncableSnapshot(latest.snapshot)) throw protectedError('云端数据为空，不可同步', 'remote');
        if (Number(latest.revision) !== Number(conflict.remote.revision)) throw new SyncConflictError(latest, createLocalSnapshot());
        if (localChanged(captured)) throw new SyncConflictError(latest, createLocalSnapshot());
        applyRemote(latest);
        finishSync('已使用云端数据');
        return;
    }
    if (choice === 'local') {
        if (!hasSyncableAnimeList(state.animeList)) throw new Error('本地番剧列表为空，不能覆盖云端数据');
        await upload(captureLocal(), Number(conflict.remote.revision) || 0, conflict.remote);
        finishSync(syncDataStorage.isDirty() ? '已使用本地数据，新修改将继续同步' : '已确认使用本地数据覆盖云端');
        return;
    }
    throw new Error('未知冲突处理方式');
}

export function scheduleAutoSync() {
    clearTimeout(autoSyncTimer);
    if (!getStoredUser() || syncStatus.phase === 'conflict') return;
    autoSyncTimer = setTimeout(() => {
        if (syncStatus.phase !== 'conflict' && !['edit','add'].includes(state.currentPage)) syncNow().catch(() => {});
    }, 1500);
}

window.addEventListener('anime-data-dirty', () => { localChangeVersion += 1; scheduleAutoSync(); });
window.addEventListener('online', scheduleAutoSync);
window.addEventListener('offline', () => setStatus({ phase: 'offline', message: '当前离线，联网后自动同步' }));
