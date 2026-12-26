import { normalizeAnimeRecord } from './data.js';

const keys = {
    biliSeasonId:'哔哩哔哩季度 ID',title:'名称',currentEpisode:'进度',status:'状态',type:'类型',rating:'评分',review:'感想',
    airDate:'首播日',startDate:'开始日',completedDate:'完成日',totalEpisodes:'总集数',locks:'锁定项',
    folders:'收藏夹',series:'系列',tags:'标签',aliases:'译名',skipDates:'休播日',planDate:'补番计划',
    updateWeekDay:'星期',updateTime:'更新时间',updatePeriod:'时段',history:'观看轮次',note:'集评',watchedAt:'观看时间',
};
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const recordKey = a => a.bgmId ? 'bgm:'+a.bgmId : 'id:'+a.id;
function comparable(item) {
    if (!item) return undefined;
    const {metadata,updatedAt,createdAt,id,...fields} = normalizeAnimeRecord(item);
    return fields;
}
function index(list) {
    const map = new Map();
    for (const item of list) {
        const key = recordKey(item);
        if (map.has(key)) throw new Error('存在重复条目，请先核对《' + item.title + '》');
        map.set(key,item);
    }
    return map;
}

export function compareLibraries(base, local, remote, choices = {}) {
    const before = index(base || []);
    const here = index(local);
    const there = index(remote);
    const differences = [];
    const records = [];
    for (const id of new Set([...here.keys(),...there.keys()])) {
        const left = here.get(id);
        const right = there.get(id);
        const initial = before.get(id);
        const title = (left || right).title;
        const a = comparable(left);
        const b = comparable(right);
        const start = comparable(initial);
        function pick(field, original, l, r, indivisible = false) {
            if (equal(l,r)) return l;
            const key = String(differences.length);
            const auto = !indivisible && base && equal(l,original) ? 'remote'
                : !indivisible && base && equal(r,original) ? 'local' : '';
            const selected = auto || choices[key];
            differences.push({key, title, field, left:l, right:r, auto, selected});
            return selected === 'remote' ? r : l;
        }
        if (!left || !right) {
            const result = pick(initial ? '删除 / 保留' : '单端记录', start, a, b);
            if (result) records.push(left || right);
            continue;
        }
        if (equal(a,b)) { records.push(left); continue; }
        // A new round changes the meaning of every episode number.
        if (!equal(a.history,b.history) || a.currentEpisode > (b.totalEpisodes || Infinity) || b.currentEpisode > (a.totalEpisodes || Infinity)) {
            records.push(pick('观看轮次或集数范围',start,a,b) === a ? left : right);
            continue;
        }
        const next = { ...left, episodeNotes:{} };
        for (const field of Object.keys(a)) {
            if (field === 'episodeNotes') continue;
            next[field] = pick(keys[field] || field,start?.[field],a[field],b[field]);
        }
        for (const ep of new Set([...Object.keys(a.episodeNotes),...Object.keys(b.episodeNotes)])) {
            const l = a.episodeNotes[ep];
            const r = b.episodeNotes[ep];
            const old = start?.episodeNotes[ep];
            const label = '第' + ep + '集 · ';
            if (old && (!l || !r)) {
                const note = pick(label+'删除 / 保留',old,l,r);
                if (note) next.episodeNotes[ep] = note;
                continue;
            }
            const entry = {};
            for (const k of ['note','rating','watchedAt','tags']) {
                const blank = k === 'rating' ? 0 : k === 'tags' ? [] : '';
                entry[k] = pick(label+(keys[k] || k),old?.[k] || blank,l?.[k] || blank,r?.[k] || blank);
            }
            next.episodeNotes[ep] = entry;
        }
        if (next.totalEpisodes && Object.keys(next.episodeNotes).some(n => Number(n) > next.totalEpisodes)) {
            next.totalEpisodes = Math.max(...Object.keys(next.episodeNotes).map(Number));
        }
        if (next.currentEpisode < next.totalEpisodes && next.status === 'completed') {
            next.status = 'watching';
            next.completedDate = '';
        }
        records.push(normalizeAnimeRecord({...next,updatedAt:new Date().toISOString()}));
    }
    return { records, differences, unresolved:differences.filter(x=>!x.selected).length };
}

export function summarize(value) {
    if (value == null) return '未保留';
    if (typeof value !== 'object') return String(value) || '空';
    if (value.title) return value.title + ' · ' + value.currentEpisode + '/' + (value.totalEpisodes || '?') + ' · ' + value.rating + '星 · ' + (value.history.length+1) + '轮';
    return JSON.stringify(value);
}
