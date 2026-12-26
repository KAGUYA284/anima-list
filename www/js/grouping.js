// ============================================================
// 纯函数 · 年/季分组、筛选与导入合并 - Anime Tracker
// ------------------------------------------------------------
// 无 DOM / 无副作用，便于 Node 单元测试。
// ============================================================

import { QUARTER_ORDER } from './constants.js';
import { findMatch } from './identity.js';
import { generateId } from './utils.js';
import { broadcast } from './broadcast.js';
import { classifySeason } from './core.js';

function toLocalDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function parseLocalDate(dateString) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) return null;
    const date = new Date(`${dateString}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeNow(now) {
    const date = now instanceof Date ? new Date(now) : new Date(now);
    return Number.isNaN(date.getTime()) ? new Date() : date;
}

/**
 * 计算记录当前应显示的季度。
 *
 * - 追番：仅“在看”会随播出进度跨季，并停在末集播出的季度；
 *   已看完、搁置、想看等状态均按首播季度归档。
 * - 补番：“在看”随系统时间跨季，“已看完”按看完日期归档；
 *   其他状态按首播季度归档。
 */
export function getAnimeGroup(anime, now = new Date()) {
    const currentDate = normalizeNow(now);
    const quarter = /^(\d{4})(01|04|07|10):/.exec(anime.yucKey || '');
    const airDate = anime.airDate || (quarter ? quarter[1] + '-' + quarter[2] + '-01' : '');

    if (anime.type === 'binge') {
        if (anime.status === 'watching') {
            return classifySeason(toLocalDateString(currentDate), 'binge');
        }
        if (anime.status === 'completed') {
            return classifySeason(anime.completedDate || anime.startDate || airDate, 'binge');
        }
        return classifySeason(airDate || anime.startDate, 'binge');
    }

    if (anime.status !== 'watching') {
        return classifySeason(airDate, 'chasing');
    }

    const premiere = parseLocalDate(airDate);
    if (!premiere) return classifySeason('', 'chasing');

    if (!anime.airDate) return classifySeason(airDate, 'chasing');
    const lastEpisode = broadcast(anime, currentDate).final || currentDate;

    const activeDate = currentDate < premiere
        ? premiere
        : currentDate > lastEpisode ? lastEpisode : currentDate;
    return classifySeason(toLocalDateString(activeDate), 'chasing');
}

/** 构建年/季分组 */
export function buildGroups(animeList, now = new Date()) {
    const groups = {};
    animeList.forEach(anime => {
        const { year, quarter } = getAnimeGroup(anime, now);
        if (!groups[year]) groups[year] = {};
        if (!groups[year][quarter]) groups[year][quarter] = [];
        groups[year][quarter].push(anime);
    });
    return groups;
}

/** 与番剧库的年/季分组一致，忽略“未分类”。 */
export function latestLibraryQuarter(records, now = new Date()) {
    const groups = buildGroups(records, now);
    const year = Object.keys(groups).filter(key => /^\d{4}$/.test(key)).sort().at(-1);
    const quarter = year && QUARTER_ORDER.find(q => q && groups[year][q]?.length);
    return quarter ? { label:year + '年' + quarter + '季', records:groups[year][quarter] } : null;
}

/** 根据 map 筛选数据 */
export function buildFilteredData(map, animeList) {
    const selected = [];
    const groups = buildGroups(animeList);
    for (const [year, yearInfo] of Object.entries(map)) {
        if (!groups[year]) continue;
        for (const [quarter, checked] of Object.entries(yearInfo.quarters)) {
            if (checked && groups[year][quarter]) {
                for (const anime of groups[year][quarter]) {
                    selected.push(anime);
                }
            }
        }
    }
    return selected;
}

/**
 * 合并导入记录。only-new 不改已有条目，keep-local 仅补空资料，use-import 覆盖同条目。
 * @returns {{ merged: object[], localCount: number, importedCount: number }}
 */
export function mergeImport(localList, importedRecords, mode = 'use-import') {
    const merged = [...localList];
    const appliedRecords = [];
    let addedCount = 0;
    let matchedCount = 0;
    for (let imported of importedRecords) {
        const index = merged.indexOf(findMatch(merged, imported));
        if (index < 0) {
            if (imported.id && merged.some(r => r.id === imported.id)) imported = { ...imported, id: generateId() };
            merged.push(imported);
            appliedRecords.push(imported);
            addedCount += 1;
            continue;
        }
        matchedCount += 1;
        if (mode === 'only-new') continue;
        const local = merged[index];
        let next;
        if (mode === 'keep-local') {
            next = { ...local };
            for (const field of ['bgmId', 'titleJp', 'yucKey', 'biliSeasonId', 'airDate', 'updateWeekDay', 'updateTime', 'updatePeriod']) {
                if (!next.locks?.includes(field) && !next[field] && imported[field]) next[field] = imported[field];
            }
            if (!next.totalEpisodes && !next.locks?.includes('totalEpisodes') && imported.totalEpisodes) {
                next.totalEpisodes = Math.max(imported.totalEpisodes, next.currentEpisode || 0, ...Object.keys(next.episodeNotes || {}).map(Number));
            }
            const localMeta = local.metadata || {};
            const remoteMeta = imported.metadata || {};
            next.metadata = { ...remoteMeta, ...localMeta, staff: { ...remoteMeta.staff, ...localMeta.staff } };
            for (const field of ['actors','related','aliases']) {
                if (!localMeta[field]?.length && remoteMeta[field]?.length) next.metadata[field] = remoteMeta[field];
            }
            for (const field of ['summary', 'coverUrl', 'thumbnailUrl', 'updatedAt', 'bangumiUpdatedAt', 'yucUpdatedAt']) {
                if (!localMeta[field] && remoteMeta[field]) next.metadata[field] = remoteMeta[field];
            }
        } else next = { ...imported, ...(local.id ? { id: local.id } : {}) };
        merged[index] = next;
        appliedRecords.push(next);
    }
    return {
        merged,
        localCount: localList.length,
        importedCount: importedRecords.length,
        addedCount,
        matchedCount,
        appliedRecords,
    };
}
