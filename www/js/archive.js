import { studios } from './credits.js';
import { dayKey } from './broadcast.js';
import { STATUS_CONFIG } from './constants.js';

export const rounds = item => [...item.history || [], item];

export function watchLog(list) {
    const rows = [];
    for (const item of list) rounds(item).forEach((round, index) => {
        for (let ep = 1; ep <= round.currentEpisode; ep++) {
            const info = round.episodeNotes?.[ep] || {};
            rows.push({ item, index, ep, ...info, date: info.watchedAt ? dayKey(new Date(info.watchedAt)) : '' });
        }
    });
    return rows.sort((a,b) => (b.watchedAt || '').localeCompare(a.watchedAt || ''));
}

export function calendarStats(list, log, month) {
    const counts = new Map();
    for (const row of log) {
        const key = row.date;
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    let streak = 0;
    let longest = 0;
    let prev;
    for (const date of [...counts.keys()].sort()) {
        const current = Date.parse(date);
        streak = current - prev === 86400000 ? streak + 1 : 1;
        longest = Math.max(longest, streak);
        prev = current;
    }
    const monthCount = [...counts].reduce((sum,[day,n]) => sum + (day.startsWith(month) ? n : 0), 0);
    const rated = list.flatMap(rounds).filter(r => r.rating);
    return { counts, longest, monthCount, stars: log.filter(r => r.rating === 5).length,
        rating: rated.length ? (rated.reduce((s,r) => s + r.rating,0) / rated.length).toFixed(2) : '—' };
}

export function ranking(list, key, average = false) {
    const groups = new Map();
    for (const item of list) {
        const values = key === 'actors' ? item.metadata?.actors || [] : studios(item.metadata?.staff?.[key]);
        for (const name of new Set(values.map(s => s.trim()).filter(Boolean))) {
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(item);
        }
    }
    return [...groups].map(([name,items]) => {
        const rated = items.filter(r => r.rating);
        return { name, count: items.length, score: rated.length ? rated.reduce((n,r) => n+r.rating,0)/rated.length : 0 };
    }).filter(r => !average || r.score).sort((a,b) => average ? b.score-a.score : b.count-a.count);
}

export function readableExport(list, options = {}) {
    const { markdown, reviews = true, episodes = true, ratings = true, dates = true } = options;
    const star = n => ratings && n ? ' ' + '★'.repeat(Math.round(n)) : '';
    const plain = text => markdown ? String(text).replace(/[\\`*_{}[\]<>#|!~]/g, '\\$&') : text;
    const lines = [markdown ? '# Anima List' : 'Anima List'];
    list.forEach((item, i) => {
        lines.push('', (markdown ? '## ' : (i+1) + '. ') + plain(item.title) + ' · ' + STATUS_CONFIG[item.status].label);
        rounds(item).forEach((r, index) => {
            lines.push('第' + (index+1) + '次观看 · ' + r.currentEpisode + '/' + (r.totalEpisodes || '?') + star(r.rating));
            if (dates && (r.startDate || r.completedDate)) lines.push([r.startDate, r.completedDate].filter(Boolean).join(' 至 '));
            if (reviews && r.review) lines.push(plain(r.review));
            if (episodes) for (const [ep, entry] of Object.entries(r.episodeNotes || {})) {
                if (Number(ep) > r.currentEpisode) continue;
                const time = dates && entry.watchedAt ? ' · ' + new Date(entry.watchedAt).toLocaleString('zh-CN') : '';
                lines.push((markdown ? '- ' : '  ') + '第' + ep + '集' + star(entry.rating) + time + (entry.note ? '  ' + plain(entry.note) : ''));
            }
        });
    });
    return lines.join(markdown ? '  \n' : '\n');
}
