import {
    getBangumiSubject, getBangumiSubjectFetchedAt, getYucAnimeFetchedAt,
    searchBangumi, selectBangumiMatch, getRelated, getBangumiCharacters,
} from './api.js';
import { mainEpisodeCount } from './core.js';
import { mapQuarter } from './identity.js';
import { getYucSeasonList, matchYucAnime, yucSeasonFromDate, yucSeasonStartDate } from './yuc.js';
import { protectManual } from './broadcast.js';
import { normalizeAnimeRecord } from './data.js';
import { getLibraryMetadata, mergeLibraryMetadata } from './library-cache.js';

const REMOTE_FIELDS = [
    'title', 'titleJp', 'totalEpisodes', 'airDate', 'updateWeekDay', 'updateTime', 'updatePeriod', 'bgmId',
];

export function mergeRemoteAnimeMetadata(record, { subject = null, yuc = null } = {}) {
    const schedule = yuc?.schedule || {};
    const remoteEpisodes = mainEpisodeCount(subject);
    const highestNotedEpisode = Math.max(0, ...Object.keys(record.episodeNotes || {}).map(Number).filter(Number.isFinite));
    const totalEpisodes = remoteEpisodes > 0
        ? Math.max(remoteEpisodes, Number(record.currentEpisode) || 0, highestNotedEpisode, 1)
        : record.totalEpisodes;
    const candidate = normalizeAnimeRecord(protectManual(record, {
        ...record,
        title: subject?.name_cn || subject?.name || record.title,
        titleJp: subject?.name || record.titleJp || '',
        bgmId: subject?.id ? String(subject.id) : record.bgmId,
        totalEpisodes,
        airDate: schedule.airDate || subject?.date || record.airDate,
        updateWeekDay: record.type === 'chasing'
            ? schedule.updateWeekDay || record.updateWeekDay
            : record.updateWeekDay,
        updateTime: record.type === 'chasing'
            ? schedule.updateTime || record.updateTime
            : record.updateTime,
        updatePeriod: record.type === 'chasing'
            ? schedule.updatePeriod || record.updatePeriod
            : record.updatePeriod,
        metadata: mergeLibraryMetadata(record, {
            subject, yuc,
            bangumiUpdatedAt: getBangumiSubjectFetchedAt(subject?.id),
            yucUpdatedAt: getYucAnimeFetchedAt(yuc),
        }),
    }));
    const modified = REMOTE_FIELDS.some(field => candidate[field] !== record[field]);
    const changed = modified
        || JSON.stringify(candidate.metadata) !== JSON.stringify(getLibraryMetadata(record));
    return changed
        ? normalizeAnimeRecord({ ...candidate, updatedAt: modified ? new Date().toISOString() : record.updatedAt })
        : record;
}

export function applyRefreshedMetadata(current, refreshed) {
    if (!refreshed || (current.bgmId && refreshed.bgmId && current.bgmId !== refreshed.bgmId)) return current;
    const updates = Object.fromEntries(REMOTE_FIELDS.map(field => [field, refreshed[field]]));
    const currentMetadata = getLibraryMetadata(current);
    const refreshedMetadata = getLibraryMetadata(refreshed);
    const metadata = { ...currentMetadata, staff: { ...currentMetadata.staff } };
    if (refreshedMetadata.bangumiUpdatedAt && refreshedMetadata.bangumiUpdatedAt >= (currentMetadata.bangumiUpdatedAt || '')) {
        for (const field of ['summary', 'coverUrl', 'thumbnailUrl', 'bangumiUpdatedAt', 'aliases']) {
            if (refreshedMetadata[field]) metadata[field] = refreshedMetadata[field];
        }
    }
    if (refreshedMetadata.yucUpdatedAt && refreshedMetadata.yucUpdatedAt >= (currentMetadata.yucUpdatedAt || '')) {
        metadata.staff = { ...metadata.staff, ...refreshedMetadata.staff };
        metadata.yucUpdatedAt = refreshedMetadata.yucUpdatedAt;
    }
    if (refreshedMetadata.updatedAt && refreshedMetadata.updatedAt >= (currentMetadata.updatedAt || '')) metadata.updatedAt = refreshedMetadata.updatedAt;
    for (const key of ['actors','related','aliases']) {
        if (refreshedMetadata[key]?.length) metadata[key] = refreshedMetadata[key];
    }
    updates.metadata = metadata;
    const highestNotedEpisode = Math.max(0, ...Object.keys(current.episodeNotes || {}).map(Number).filter(Number.isFinite));
    if (updates.totalEpisodes) updates.totalEpisodes = Math.max(Number(updates.totalEpisodes) || 0, Number(current.currentEpisode) || 0, highestNotedEpisode);
    Object.assign(updates, protectManual(current, updates));
    const modified = REMOTE_FIELDS.some(field => updates[field] !== current[field]);
    const changed = modified
        || JSON.stringify(metadata) !== JSON.stringify(currentMetadata);
    return changed
        ? normalizeAnimeRecord({ ...current, ...updates, updatedAt: modified ? refreshed.updatedAt : current.updatedAt })
        : current;
}

export function hasSavedMetadata(record) {
    const m = getLibraryMetadata(record);
    return Boolean(m.updatedAt || m.bangumiUpdatedAt || m.yucUpdatedAt || m.summary || m.coverUrl ||
        m.thumbnailUrl || m.actors?.length || m.related?.length || Object.values(m.staff || {}).some(Boolean));
}

export function seasonalLookup(forceRefresh) {
    // All workers in one refresh share the season, including the fallback and failed requests.
    const pages = new Map();
    return season => {
        if (!pages.has(season)) {
            pages.set(season, getYucSeasonList(season, {forceRefresh}).catch(() => []));
        }
        return pages.get(season);
    };
}

export async function refreshAnimeMetadata(record, includeDetails = false, forceRefresh = true, lookup = seasonalLookup(forceRefresh), verifiedSubject = null) {
    let id = record.bgmId;
    let match;
    if (!id) {
        const subjects = await searchBangumi(record.title).catch(() => []);
        match = selectBangumiMatch(subjects, { title: record.title, titleJp:record.titleJp, airDate: record.airDate });
        id = match?.id;
    }
    const options = { forceRefresh, persist:false };
    const details = id && includeDetails;
    const cast = details ? getBangumiCharacters(id, options).catch(() => null) : null;
    const related = details ? getRelated(id, options).catch(() => null) : null;
    const needYuc = record.type === 'chasing' || includeDetails;
    const date = record.airDate || match?.date || yucSeasonStartDate(record.yucKey?.slice(0,6));
    const initialSeason = date ? yucSeasonFromDate(date) : '';
    if (needYuc && initialSeason) lookup(initialSeason);
    const initialMap = details && initialSeason ? mapQuarter([{...record,bgmId:String(id)}],initialSeason) : null;
    const subject = verifiedSubject || (id ? await getBangumiSubject(id, options).catch(() => match) : null);
    const airDate = subject?.date || date;
    const season = yucSeasonFromDate(airDate);
    const [entries, links, characters, mappings] = await Promise.all([
        needYuc ? lookup(season) : [],
        related, cast,
        season === initialSeason && initialMap ? initialMap :
            details && airDate ? mapQuarter([{ ...record, bgmId:String(id) }],season) : [],
    ]);
    const yuc = matchYucAnime(entries, [record.title, subject?.name_cn, subject?.name, record.titleJp]);
    if (!subject && !yuc && !links?.length && !characters?.length) throw new Error('未匹配到番剧资料');
    const updated = mergeRemoteAnimeMetadata(record, { subject, yuc });
    if (!details) return updated;
    const actors = characters?.flatMap(c => (c.actors || []).map(actor => actor.name));
    return normalizeAnimeRecord({...updated, metadata:mergeLibraryMetadata(updated,{
        related:links,actors,aliases:mappings[0]?.aliases,
    })});
}

export async function refreshAnimeMetadataList(records, { concurrency = 3, onProgress, includeDetails = false, forceRefresh = true } = {}) {
    const lookup = seasonalLookup(forceRefresh);
    const result = [...records];
    let cursor = 0;
    let completed = 0;
    let updatedCount = 0;
    let failedCount = 0;
    const worker = async () => {
        while (cursor < result.length) {
            const index = cursor++;
            try {
                const refreshed = await refreshAnimeMetadata(result[index],includeDetails,forceRefresh,lookup);
                if (refreshed !== result[index]) updatedCount += 1;
                result[index] = refreshed;
            } catch (error) {
                failedCount += 1;
                console.warn(`[Metadata] 无法更新《${result[index].title}》`, error);
            } finally {
                completed += 1;
                onProgress?.(completed, result.length, records[index], result[index]);
            }
        }
    };
    const workerCount = Math.max(1, Math.min(Number(concurrency) || 1, result.length));
    await Promise.all(Array.from({ length: workerCount }, worker));
    return { records: result, updatedCount, failedCount };
}
