import { searchBangumi } from './api.js';
import { readBiliMedia } from './bilibili.js';
import { mainEpisodeCount } from './core.js';
import { findBiliMapping, titleKey } from './identity.js';
import { yucSeasonFromDate } from './yuc.js';

let simplify;
async function simplifiedTitle(title) {
    if (!simplify) {
        const { Converter } = await import('opencc-js/t2cn');
        simplify = Converter({from:'tw', to:'cn'});
    }
    return simplify(title);
}

function matchKey(text) {
    return titleKey(text).replaceAll('与','和');
}

// 不单凭相近标题或相同首播时间合并。正片数只能辅助区分同名条目。
export function pickBiliSubject(results, keyword, record) {
    const key = matchKey(keyword);
    if (!key) return null;
    const season = matchKey(record.title).match(/season(\d+)/)?.[1];
    const candidates = [];
    for (const item of results) {
        if (!item.id || item.type !== 2) continue;
        const names = [item.name,item.name_cn].map(matchKey);
        if (!names.includes(key)) continue;
        const other = names.join(' ').match(/season(\d+)/)?.[1];
        if (season && (other ? season !== other : Number(season) > 1 && !record.airDate)) continue;
        const days = Math.abs(Date.parse(record.airDate) - Date.parse(item.date)) / 86400000;
        if (days > 45) continue;
        const sameLength = record.totalEpisodes && record.totalEpisodes === mainEpisodeCount(item);
        candidates.push({item, score:(days <= 1 ? 4 : days <= 45 ? 2 : 0) + (sameLength ? 1 : 0)});
    }
    candidates.sort((a,b) => b.score - a.score);
    return candidates.length && candidates[0].score !== candidates[1]?.score ? candidates[0].item : null;
}

export async function resolveBiliSubject(record, readSubject, cancelled) {
    const {biliMediaId, biliSeasonId} = record;
    const mapping = date => findBiliMapping(biliMediaId, yucSeasonFromDate(date));
    let mapped = biliMediaId && record.airDate ? await mapping(record.airDate) : null;
    let media;
    if (biliMediaId && !mapped && !cancelled()) {
        media = await readBiliMedia(biliMediaId,biliSeasonId).catch(() => null);
        if (media?.airDate && media.airDate !== record.airDate) mapped = await mapping(media.airDate);
    }
    if (cancelled()) return null;
    if (mapped) {
        const subject = await readSubject(mapped.bgmId).catch(() => null);
        if (subject) return subject;
    }

    const dated = {...record,airDate:media?.airDate || record.airDate};
    const tried = new Set();
    const search = async keyword => {
        if (!keyword || tried.has(keyword) || cancelled()) return null;
        tried.add(keyword);
        const match = pickBiliSubject(await searchBangumi(keyword), keyword, dated);
        if (!match || cancelled()) return null;
        return readSubject(match.id);
    };
    const aliases = [...new Set([record.title,...record.aliases,...(media?.aliases || []),...(mapped?.aliases || [])])].slice(0,4);
    for (const keyword of [media?.origin,record.titleJp,mapped?.titleJp,...aliases]) {
        const subject = await search(keyword);
        if (subject) return subject;
    }
    for (const name of aliases) {
        if (cancelled()) break;
        const simple = await simplifiedTitle(name);
        const normalized = simple.normalize('NFKC').replace(/\s+/g,' ').trim();
        for (const keyword of [simple,normalized,simple.replaceAll('与','和'),simple.replaceAll('和','与')]) {
            const subject = await search(keyword);
            if (subject) return subject;
        }
    }
    return null;
}
