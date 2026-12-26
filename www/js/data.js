import { APP_VERSION, SCHEMA_VERSION, STATUS_CONFIG, TYPE_CONFIG } from './constants.js';
import { generateId, safeImageUrl } from './utils.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UPDATE_TIME_PATTERN = /^(?:[01]\d|2\d):[0-5]\d$/;
const UPDATE_PERIODS = new Set(['上午', '下午', '晚间', '深夜']);

function cleanString(value, maxLength = 50000) {
    return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function cleanDate(value) {
    const date = cleanString(value, 10);
    if (!DATE_PATTERN.test(date)) return '';
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return '';
    const [year, month, day] = date.split('-').map(Number);
    return parsed.getFullYear() === year
        && parsed.getMonth() + 1 === month
        && parsed.getDate() === day
        ? date
        : '';
}

function cleanTimestamp(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export function labels(value) {
    const items = Array.isArray(value) ? value : String(value || '').split(/[,，、;；\n]/);
    return [...new Set(items.map(s => cleanString(s, 120).trim()).filter(Boolean))].slice(0, 100);
}

export const LOCK_FIELDS = ['title', 'totalEpisodes', 'airDate', 'updateWeekDay', 'updateTime'];

export function normalizeAnimeMetadata(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const staff = {};
    for (const key of ['originalWork', 'director', 'assistantDirector', 'seriesComposition', 'characterDesign', 'animationCharacterDesign', 'animationStudio']) {
        const text = cleanString(value.staff?.[key], 2000).trim();
        if (text) staff[key] = text;
    }
    return {
        summary: cleanString(value.summary),
        coverUrl: safeImageUrl(value.coverUrl),
        thumbnailUrl: safeImageUrl(value.thumbnailUrl),
        staff,
        aliases: labels(value.aliases),
        actors: labels(value.actors),
        related: Array.isArray(value.related) ? value.related.slice(0, 100)
            .filter(x => x && /^\d+$/.test(x.id) && typeof x.title === 'string')
            .map(x => ({ id: String(x.id), title: cleanString(x.title, 300), relation: cleanString(x.relation, 30) })) : [],
        updatedAt: cleanTimestamp(value.updatedAt),
        bangumiUpdatedAt: cleanTimestamp(value.bangumiUpdatedAt),
        yucUpdatedAt: cleanTimestamp(value.yucUpdatedAt),
    };
}

function cleanEpisodeNotes(value, totalEpisodes) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const result = {};
    for (const [episode, noteValue] of Object.entries(value)) {
        const number = Number(episode);
        if (!Number.isInteger(number) || number < 1 || number > totalEpisodes) continue;
        if (!noteValue || typeof noteValue !== 'object') continue;
        const note = cleanString(noteValue.note, 10000).trim();
        const rating = Math.min(5, Math.max(0, Number(noteValue.rating) || 0));
        const watchedAt = cleanTimestamp(noteValue.watchedAt);
        const tags = labels(noteValue.tags);
        if (note || rating || watchedAt || tags.length) result[number] = { note, rating, ...(tags.length ? { tags } : {}), ...(watchedAt ? { watchedAt } : {}) };
    }
    return result;
}

export function watchRound(value) {
    const totalEpisodes = Math.min(10000, Math.max(0, Math.trunc(Number(value.totalEpisodes) || 0)));
    return {
        currentEpisode: Math.min(totalEpisodes || 10000, Math.max(0, Math.trunc(Number(value.currentEpisode) || 0))),
        totalEpisodes,
        startDate: cleanDate(value.startDate),
        completedDate: cleanDate(value.completedDate),
        rating: Math.min(5, Math.max(0, Number(value.rating) || 0)),
        review: cleanString(value.review),
        episodeNotes: cleanEpisodeNotes(value.episodeNotes, totalEpisodes || 10000),
    };
}

export function normalizeAnimeRecord(value, { requireTitle = true } = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('记录不是对象');
    }
    const title = cleanString(value.title, 300).trim();
    if (requireTitle && !title) throw new Error('缺少番剧名称');

    const round = watchRound(value);
    const { currentEpisode } = round;
    const type = Object.hasOwn(TYPE_CONFIG, value.type) ? value.type : 'chasing';
    const status = Object.hasOwn(STATUS_CONFIG, value.status) ? value.status : (currentEpisode ? 'watching' : 'want');
    const bgmId = /^\d+$/.test(String(value.bgmId || '')) ? String(value.bgmId) : '';
    const now = new Date().toISOString();

    return {
        id: cleanString(value.id, 100).trim() || generateId(),
        title,
        ...round,
        status,
        history: Array.isArray(value.history) ? value.history.filter(r => r && typeof r === 'object').map(watchRound) : [],
        tags: labels(value.tags),
        folders: labels(value.folders),
        aliases: labels(value.aliases),
        series: cleanString(value.series, 200).trim(),
        tagColor: /^#[a-f0-9]{6}$/i.test(value.tagColor) ? value.tagColor : '',
        planDate: cleanDate(value.planDate),
        skipDates: labels(value.skipDates).map(cleanDate).filter(Boolean).sort(),
        locks: labels(value.locks).filter(field => LOCK_FIELDS.includes(field)),
        airDate: cleanDate(value.airDate),
        type,
        updateWeekDay: type === 'chasing' ? Math.min(7, Math.max(0, Number(value.updateWeekDay) || 0)) : '',
        updateTime: type === 'chasing' && UPDATE_TIME_PATTERN.test(cleanString(value.updateTime, 5))
            ? cleanString(value.updateTime, 5)
            : '',
        updatePeriod: type === 'chasing' && UPDATE_PERIODS.has(cleanString(value.updatePeriod, 2))
            ? cleanString(value.updatePeriod, 2)
            : '',
        bgmId,
        biliSeasonId: /^[1-9]\d{0,19}$/.test(String(value.biliSeasonId || '')) ? String(value.biliSeasonId) : '',
        titleJp: cleanString(value.titleJp, 300).trim(),
        yucKey: cleanString(value.yucKey, 700).trim(),
        metadata: normalizeAnimeMetadata(value.metadata),
        createdAt: cleanString(value.createdAt, 40) || now,
        updatedAt: cleanString(value.updatedAt, 40) || now,
    };
}

export function readBackup(input) {
    const source = Array.isArray(input) ? input : input?.records;
    if (!Array.isArray(source)) throw new Error('备份格式错误：应为记录数组或带 records 的备份对象');

    const records = [];
    const errors = [];
    source.forEach((item, index) => {
        try {
            records.push(normalizeAnimeRecord(item));
        } catch (error) {
            errors.push(`第 ${index + 1} 条：${error.message}`);
        }
    });
    if (source.length > 0 && records.length === 0) throw new Error(`没有可导入记录。${errors.slice(0, 3).join('；')}`);
    return { records, errors };
}

export function normalizeStoredRecords(input) {
    try {
        return readBackup(input).records;
    } catch {
        return [];
    }
}

export function createBackup(records) {
    return {
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        appVersion: APP_VERSION,
        records: records.map(record => normalizeAnimeRecord(record)),
    };
}
