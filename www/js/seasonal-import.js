import { mainEpisodeCount } from './core.js';
import { findMatch } from './identity.js';
import { mergeLibraryMetadata } from './library-cache.js';
import { getBangumiSubjectFetchedAt, getYucAnimeFetchedAt } from './api.js';

export function normalizeSeasonalTitle(value) {
    return String(value || '').normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '').toLocaleLowerCase('zh-CN');
}

export function getSeasonalRecordKey(record, season) {
    const title = normalizeSeasonalTitle(record?.titleJp || record?.titleCn || record?.title);
    return /^\d{4}(01|04|07|10)$/.test(String(season || '')) && title ? `${season}:${title}` : '';
}

export function seasonalAnimeAssociation(record, subject, season) {
    return {
        yucKey: getSeasonalRecordKey(record, season),
        titleJp: subject?.name || record?.titleJp || '',
    };
}

export function findExistingSeasonalAnime(animeList, record, subject = null, season = '') {
    const bgmId = String(subject?.id || record?.bgmId || '');
    const yucKey = getSeasonalRecordKey(record, season);
    return findMatch(animeList || [], {
        ...record, bgmId, yucKey, airDate: subject?.date || record?.schedule?.airDate,
        aliases: [subject?.name, subject?.name_cn, ...record?.aliases || []],
    }) || null;
}

export function buildSeasonalAnime(record, subject, season) {
    const schedule = record?.schedule || {};
    const title = subject?.name_cn || subject?.name || record?.titleCn || record?.title || record?.titleJp || '';
    return {
        title,
        totalEpisodes: mainEpisodeCount(subject),
        currentEpisode: 0,
        status: 'want',
        type: 'chasing',
        airDate: subject?.date || schedule.airDate || '',
        updateWeekDay: schedule.updateWeekDay || '',
        updateTime: schedule.updateTime || '',
        updatePeriod: schedule.updatePeriod || '',
        bgmId: subject?.id ? String(subject.id) : '',
        ...seasonalAnimeAssociation(record, subject, season),
        metadata: mergeLibraryMetadata({}, {
            subject, aliases: record?.aliases,
            yuc: record,
            bangumiUpdatedAt: getBangumiSubjectFetchedAt(subject?.id),
            yucUpdatedAt: getYucAnimeFetchedAt(record),
        }),
    };
}
