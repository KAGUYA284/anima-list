import {
    getBangumiSubject, getBangumiSubjectFetchedAt, getYucAnimeFetchedAt,
    searchBangumi, selectBangumiMatch,
} from './api.js';
import { refreshAnimeMetadata, seasonalLookup } from './metadata-refresh.js';
import { resolveBiliSubject } from './bili-match.js';
import { mainEpisodeCount } from './core.js';
import { names, titleKey } from './identity.js';
import { protectManual } from './broadcast.js';
import { normalizeAnimeRecord } from './data.js';
import { mergeLibraryMetadata } from './library-cache.js';

export function fillMissingAnimeFields(record, { subject = null, yuc = null } = {}) {
    const schedule = yuc?.schedule || {};
    const remoteEpisodes = mainEpisodeCount(subject);
    const includesExtras = remoteEpisodes > 0 && record.totalEpisodes === Number(subject?.total_episodes)
        && remoteEpisodes < record.totalEpisodes;
    const completedBili = record.biliSeasonId && record.status === 'completed' && !record.totalEpisodes && !record.currentEpisode
        && !record.locks?.includes('totalEpisodes');
    return normalizeAnimeRecord(protectManual(record, {
        ...record,
        bgmId: record.bgmId || (subject?.id ? String(subject.id) : ''),
        titleJp: record.titleJp || subject?.name || '',
        currentEpisode: completedBili && remoteEpisodes > 0 ? remoteEpisodes : record.currentEpisode,
        totalEpisodes: includesExtras || (record.totalEpisodes <= 1 && remoteEpisodes > record.totalEpisodes)
            ? Math.max(record.currentEpisode || 0, remoteEpisodes, ...Object.keys(record.episodeNotes || {}).map(Number))
            : record.totalEpisodes,
        airDate: record.airDate || schedule.airDate || subject?.date || '',
        updateWeekDay: record.type === 'chasing'
            ? record.updateWeekDay || schedule.updateWeekDay || ''
            : record.updateWeekDay,
        updateTime: record.type === 'chasing'
            ? record.updateTime || schedule.updateTime || ''
            : record.updateTime,
        updatePeriod: record.type === 'chasing'
            ? record.updatePeriod || schedule.updatePeriod || ''
            : record.updatePeriod,
        metadata: mergeLibraryMetadata(record, {
            subject, yuc,
            bangumiUpdatedAt: getBangumiSubjectFetchedAt(subject?.id),
            yucUpdatedAt: getYucAnimeFetchedAt(yuc),
        }),
    }));
}

/** 补全结束时以当前记录为准，保留期间新增的观看记录和本地资料。 */
export function applyImportedEnrichment(current, candidate) {
    if (current.bgmId && candidate.bgmId && current.bgmId !== candidate.bgmId) return current;
    const metadata = { ...candidate.metadata, ...current.metadata, staff: { ...candidate.metadata?.staff, ...current.metadata?.staff } };
    for (const key of ['summary', 'coverUrl', 'thumbnailUrl', 'updatedAt', 'bangumiUpdatedAt', 'yucUpdatedAt']) {
        if (!metadata[key] && candidate.metadata?.[key]) metadata[key] = candidate.metadata[key];
    }
    for (const key of ['actors','aliases','related']) {
        if (!metadata[key]?.length && candidate.metadata?.[key]?.length) metadata[key] = candidate.metadata[key];
    }
    return fillMissingAnimeFields({ ...current, metadata }, {
        subject: { id: candidate.bgmId, name: candidate.titleJp, eps: candidate.totalEpisodes, date: candidate.airDate },
        yuc: { schedule: candidate },
    });
}

async function resolveSubject(record) {
    let id = record.bgmId;
    if (!id) {
        const keywords = [...new Set([record.titleJp,...names(record)].filter(Boolean))].slice(0,4);
        for (const keyword of keywords) {
            const results = await searchBangumi(keyword);
            const match = selectBangumiMatch(results, {
                title:record.title, titleJp:record.titleJp, titleCn:keyword, airDate:record.airDate,
            });
            if (!match?.id) continue;
            // A substring alone can be a sequel, film or recap, not the selected series.
            const aliases = [match.name,match.name_cn].map(titleKey).filter(Boolean);
            if (!keywords.some(name => aliases.includes(titleKey(name))) && !(record.airDate && record.airDate === match.date)) continue;
            id = String(match.id);
            break;
        }
    }
    return readSubject(id);
}

async function readSubject(id) {
    if (!id) return null;
    const subject = await getBangumiSubject(id,{persist:false});
    if (!subject || String(subject.id) !== String(id) || subject.type !== 2 ||
        !(subject.name?.trim() || subject.name_cn?.trim())) return null;
    return subject;
}

export async function enrichImportedAnime(record, { lookup = seasonalLookup(false), bili = false, cancelled = () => false } = {}) {
    const subject = bili && !record.bgmId
        ? await resolveBiliSubject(record,readSubject,cancelled)
        : await resolveSubject(record);
    if (!subject || cancelled()) return null;
    // B 站已看完条目的进度由总集数推算，先按正片数填入，避免把附加条目当作已看进度。
    const eps = mainEpisodeCount(subject);
    const source = bili && record.status === 'completed' && eps
        ? {...record, currentEpisode:eps, totalEpisodes:eps} : record;
    const linked = fillMissingAnimeFields(source,{subject});
    const refreshed = await refreshAnimeMetadata(linked,true,false,lookup,subject);
    if (!bili) return applyImportedEnrichment(linked,refreshed);
    return normalizeAnimeRecord({
        ...refreshed,
        currentEpisode:record.status === 'completed' && refreshed.totalEpisodes
            ? refreshed.totalEpisodes : refreshed.currentEpisode,
        aliases:[...record.aliases,...(record.title === refreshed.title ? [] : [record.title])],
    });
}

// Stage results in source order. Nothing is written to the library until all workers finish.
export async function enrichImportedAnimeList(records, {
    bili = false, cancelled = () => false, onProgress = () => {},
} = {}) {
    const lookup = seasonalLookup(false);
    const staged = new Array(records.length);
    let cursor = 0;
    let done = 0;
    async function worker() {
        while (!cancelled() && cursor < records.length) {
            const index = cursor++;
            try {
                staged[index] = await enrichImportedAnime(records[index], {lookup,bili,cancelled});
            } catch {
                staged[index] = undefined;
            }
            if (!cancelled()) onProgress(++done,records.length);
        }
    }
    await Promise.all(Array.from({length:Math.min(3,records.length)}, worker));
    if (cancelled()) return null;
    const seen = new Set();
    const matched = [];
    const skipped = [];
    for (const [i, item] of staged.entries()) {
        const reason = !item ? (item === null ? '未匹配' : '资料读取失败') : seen.has(item.bgmId) ? '重复条目' : '';
        if (reason) skipped.push({title:records[i].title,reason, ...(bili && !item ? {record:records[i]} : {})});
        else {
            seen.add(item.bgmId);
            matched.push(item);
        }
    }
    return {matched, skipped};
}
