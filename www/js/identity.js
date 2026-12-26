import { pinyin } from 'pinyin-pro';

export function titleKey(value) {
    return String(value || '').normalize('NFKC').toLowerCase()
        .replace(/第\s*([一二三四五六七八九十]|\d+)\s*[季期]|season\s*(\d+)|(\d+)(?:st|nd|rd|th)\s*season/g,
            (_, n, s, ordinal) => 'season' + (s || ordinal || Number(n) || '零一二三四五六七八九十'.indexOf(n)))
        .replace(/[\p{P}\p{S}\s]/gu, '');
}

export function names(a) {
    return [a.title, a.titleJp, a.titleCn, ...a.aliases || [], ...a.metadata?.aliases || []].filter(Boolean);
}

export function findMatch(list, item) {
    const sameId = item.bgmId && list.find(r => String(r.bgmId) === String(item.bgmId));
    if (sameId) return sameId;
    const available = list.filter(r => !item.bgmId || !r.bgmId);
    const linked = available.find(r => (item.id && r.id === item.id) || (item.yucKey && item.yucKey === r.yucKey)
        || (item.biliSeasonId && item.biliSeasonId === r.biliSeasonId));
    if (linked) return linked;
    const titles = names(item).map(titleKey).filter(Boolean);
    const matches = available.filter(r => {
        if (item.airDate && r.airDate && Math.abs(Date.parse(item.airDate) - Date.parse(r.airDate)) > 86400000 * 45) return false;
        return names(r).some(name => titles.includes(titleKey(name)));
    });
    return matches.length === 1 ? matches[0] : null;
}

const pronunciation = new Map();
export function matchesSearch(item, term) {
    const normalize = s => titleKey(s).replaceAll('与', '和')
        .replace(/[ァ-ヶ]/g, k => String.fromCharCode(k.charCodeAt(0) - 96));
    const query = normalize(term);
    return [...names(item), item.series, ...item.tags || [], ...item.folders || [],
        ...item.metadata?.actors || [], ...Object.values(item.metadata?.staff || {})].filter(Boolean).some(name => {
        if (normalize(name).includes(query)) return true;
        if (!/^[a-z0-9]+$/.test(query)) return false;
        if (!pronunciation.has(name)) {
            const syllables = pinyin(name, { toneType: 'none', type: 'array' });
            const variants = [syllables];
            if (name.includes('和')) variants.push(pinyin(name.replaceAll('和','与'), {toneType:'none',type:'array'}));
            pronunciation.set(name, variants.flatMap(v => [titleKey(v.join('')), titleKey(v.map(s => s[0]).join(''))]));
        }
        return pronunciation.get(name).some(x => x.includes(query));
    });
}

// bangumi-data (CC BY 4.0): use only unique title mappings within the selected quarter.
const months = new Map();
async function monthData(year, month) {
    const path = year + '/' + String(month).padStart(2, '0') + '.json';
    if (!months.has(path)) months.set(path, (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
            const response = await fetch('https://cdn.jsdelivr.net/gh/bangumi-data/bangumi-data@master/data/items/' + path, { signal: controller.signal });
            if (!response.ok) return [];
            const rows = await response.json();
            return rows.flatMap(row => {
                const id = row.sites?.find(s => s.site === 'bangumi')?.id;
                if (!/^\d+$/.test(id)) return [];
                const mediaIds = row.sites.filter(site => site.site === 'bilibili').map(site => String(site.id));
                return [{ bgmId: String(id), mediaIds, titleJp: row.title, aliases: Object.values(row.titleTranslate || {}).flat(), broadcast: row.broadcast }];
            });
        } catch { return []; }
        finally { clearTimeout(timer); }
    })());
    return months.get(path);
}

async function quarterData(season) {
    return (await Promise.all([0,1,2].map(n => monthData(season.slice(0,4), Number(season.slice(4)) + n)))).flat();
}

export async function findBiliMapping(mediaId, season) {
    if (!mediaId || !/^\d{4}(01|04|07|10)$/.test(season)) return null;
    const hits = (await quarterData(season)).filter(row => row.mediaIds.includes(mediaId));
    return new Set(hits.map(row => row.bgmId)).size === 1 ? hits[0] : null;
}

export async function mapQuarter(records, season) {
    if (!/^\d{4}(01|04|07|10)$/.test(season)) return records;
    const rows = await quarterData(season);
    return records.map(item => {
        const found = findMatch(rows, item);
        if (!found) return item;
        const time = /^R\/([^/]+)\/P7D/.exec(found.broadcast || '')?.[1];
        const date = new Date(time);
        const auxiliary = Number.isFinite(+date) ? date.toLocaleTimeString('zh-CN', { hour12:false, hour:'2-digit', minute:'2-digit' }) : '';
        return { ...item, bgmId: found.bgmId, aliases: found.aliases, auxiliary };
    });
}
