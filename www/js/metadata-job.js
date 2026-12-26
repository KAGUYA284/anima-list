import { applyRefreshedMetadata, hasSavedMetadata, refreshAnimeMetadataList } from './metadata-refresh.js';
import { latestLibraryQuarter } from './grouping.js';
import { replaceAnimeList, state } from './store.js';

let running = null;
let status = { busy:false, text:'' };

export function metadataStatus() { return status; }

function report(busy, text) {
    status = { busy, text };
    window.dispatchEvent(new CustomEvent('metadata-progress'));
}

// Persist completed records incrementally without replacing an open form or detail view.
export function startMetadataJob(mode) {
    if (running) return running;
    const forceRefresh = mode === 'update';
    const limited = forceRefresh && state.settings.latestQuarterOnly;
    const quarter = limited ? latestLibraryQuarter(state.animeList) : null;
    if (limited && !quarter) {
        report(false, '暂无已归类到季度的番剧');
        return Promise.resolve(status.text);
    }
    const initial = quarter?.records || state.animeList.filter(record => forceRefresh || !hasSavedMetadata(record));
    const skip = forceRefresh ? 0 : state.animeList.length - initial.length;
    const label = quarter ? '更新' + quarter.label : forceRefresh ? '更新' : '获取';
    const skipped = skip ? `，跳过已有资料 ${skip} 部` : '';
    if (!initial.length) {
        report(false, skip ? '所有番剧都已有资料，无需获取' : '番剧库为空');
        return Promise.resolve(status.text);
    }
    const owner = localStorage.getItem('anima-library-owner');
    let saved = 0;
    let saveFailed = 0;
    const batch = new Map();
    function flush() {
        if (!batch.size) return;
        const current = state.animeList;
        let count = 0;
        const latest = current.map(item => {
            const entry = batch.get(item.id);
            if (!entry || entry.original.bgmId !== item.bgmId || entry.original.title !== item.title) return item;
            const next = applyRefreshedMetadata(item,entry.refreshed);
            if (next !== item) count++;
            return next;
        });
        batch.clear();
        if (!count) return;
        if (localStorage.getItem('anima-library-owner') !== owner) { saveFailed += count; return; }
        const markDirty = latest.some((item,i) => item.updatedAt !== current[i].updatedAt);
        if (replaceAnimeList(latest,{markDirty,render:false})) saved += count;
        else saveFailed += count;
    }
    report(true, `正在${label} 0/${initial.length}${skipped}`);
    running = refreshAnimeMetadataList(initial, {
        includeDetails:true, forceRefresh,
        onProgress(done,total,original,refreshed) {
            if (refreshed !== original) batch.set(original.id,{original,refreshed});
            if (done % 5 === 0 || done === total) flush();
            report(true, `正在${label} ${done}/${total}${skipped}`);
        },
    }).then(result => {
        const failed = result.failedCount + saveFailed;
        report(false, `${label}完成：${initial.length} 部，已保存变化 ${saved} 部${skipped}${failed ? '，失败 ' + failed + ' 部' : ''}`);
        return status.text;
    }).catch(error => {
        report(false, label + '中断：' + error.message);
        return status.text;
    }).finally(() => { running = null; });
    return running;
}
