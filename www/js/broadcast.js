// Dates here are local broadcast days; 25:30 belongs to the next calendar day.
export function dayKey(date = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function shift(day, count) {
    const date = new Date(day);
    date.setDate(date.getDate() + count);
    return date;
}

function daysBetween(a, b) {
    return Math.round((b - a) / 86400000);
}

export function broadcast(record, now = new Date()) {
    const first = new Date(record.airDate + 'T00:00:00');
    const weekday = Number(record.updateWeekDay);
    const [hours, minutes] = (record.updateTime || '00:00').split(':').map(Number);
    const instant = date => {
        const time = new Date(date);
        time.setHours(hours, minutes, 0, 0);
        return time;
    };
    const today = dayKey(now);
    const total = Number(record.totalEpisodes) || 0;
    if (!Number.isFinite(+first)) {
        const nominal = shift(now, hours >= 24 ? -1 : 0);
        const slot = weekday && (nominal.getDay() || 7) === weekday ? instant(nominal) : null;
        return { aired: null, behind: 0, slot, unknown: true };
    }
    const second = shift(first, weekday ? ((weekday - first.getDay() + 7) % 7 || 7) : 7);
    const exceptions = new Set(record.skipDates || []);
    const episodeAt = n => {
        let day = n === 1 ? first : shift(second, (n - 2) * 7);
        for (const key of [...exceptions].sort()) {
            const skip = new Date(key + 'T00:00:00');
            if (skip >= second && skip <= day && skip.getDay() === second.getDay()) day = shift(day, 7);
        }
        return instant(day);
    };
    const final = total ? episodeAt(total) : null;
    const nominal = shift(now, hours >= 24 ? -1 : 0);
    nominal.setHours(0, 0, 0, 0);
    let aired = 0;
    const end = total || Math.max(2, Math.ceil(daysBetween(first, now) / 7) + 3);
    let hi = end;
    while (aired < hi) {
        const mid = Math.ceil((aired + hi) / 2);
        if (episodeAt(mid) <= now) aired = mid;
        else hi = mid - 1;
    }
    const last = aired ? episodeAt(aired) : null;
    const next = total && aired >= total ? null : episodeAt(aired + 1);
    const slot = [last, next].find(d => d && dayKey(d) === today) || null;
    const week = shift(nominal,-((nominal.getDay()+6)%7));
    const scheduled = shift(week,(second.getDay()+6)%7);
    const skipped = scheduled >= second && (!final || scheduled <= final) && exceptions.has(dayKey(scheduled));
    return { aired, behind: Math.max(0, aired - (record.currentEpisode || 0)), slot, last, next, final, skipped };
}

export const PICK_SCOPES = {
    aired: '已播待看', completed: '二刷（已看完）', binge: '补番', chasing: '追番', want: '想看',
};

export function todayCategory(info, now) {
    if (info.skipped) return '本周休播';
    if (info.unknown) return '时间待定';
    if (info.behind) return '已播待看';
    if (info.next && dayKey(info.next) === dayKey(now) && info.next > now) return '即将放送';
    return info.aired ? '已追平' : '等待首播';
}

export function pickPool(records, scope = 'aired', now = new Date()) {
    return records.filter(item => {
        if (scope === 'completed' || scope === 'want') return item.status === scope;
        if (item.status !== 'watching' && item.status !== 'want') return false;
        if (scope === 'binge' || scope === 'chasing') return item.type === scope;
        return item.type !== 'binge' && todayCategory(broadcast(item, now), now) === '已播待看';
    });
}

export function protectManual(record, updates) {
    const result = { ...updates };
    for (const key of record.locks || []) {
        result[key] = record[key];
        if (key === 'updateTime') result.updatePeriod = record.updatePeriod;
    }
    return result;
}
