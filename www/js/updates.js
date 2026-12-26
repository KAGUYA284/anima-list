import { APP_VERSION } from './constants.js';
import { dayKey, broadcast } from './broadcast.js';

export function versionParts(tag) {
    const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-?(beta)(?:\.?(\d+))?)?$/i.exec(tag);
    return match && [+match[1],+match[2],Number(match[3]||0),match[4]?0:1,Number(match[5]||0)];
}
export function newer(tag, local = APP_VERSION) {
    const a = versionParts(tag);
    const b = versionParts(local);
    if (!a || !b) return false;
    const index = a.findIndex((n,i)=>n !== b[i]);
    return index >= 0 && a[index] > b[index];
}

export async function checkRelease(target) {
    const repo = 'KAGUYA284/anima-list';
    target.textContent = '正在检查 GitHub Releases…';
    try {
        const response = await fetch('https://api.github.com/repos/' + repo + '/releases', { signal:AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('unavailable');
        const release = (await response.json()).find(r => !r.draft && newer(r.tag_name));
        target.textContent = release ? '发现新版本 ' + release.tag_name + '。' : '当前未发现新版本。';
    } catch {
        target.textContent = '暂时无法读取发布信息。私有仓库请登录 GitHub 后查看。';
    }
    const link = document.createElement('a');
    link.href = 'https://github.com/' + repo + '/releases';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '查看发布页';
    target.append(link);
}

export function notifyDue(state, now = new Date()) {
    if (!state.settings.desktopAlerts || !globalThis.animaListDesktop || globalThis.Notification?.permission !== 'granted') return;
    const today = dayKey(now);
    const seen = new Set(JSON.parse(localStorage.getItem('anima-alerts') || '[]').filter(k => k.startsWith(today)));
    for (const item of state.animeList) {
        if (!['want','watching'].includes(item.status)) continue;
        const key = today + ':' + item.id;
        if (seen.has(key)) continue;
        if (item.type === 'chasing') {
            const {slot, behind} = broadcast(item, now);
            if (!slot || slot > now || !behind || !item.updateTime) continue;
        } else if (item.planDate !== today) continue;
        new Notification(item.type === 'chasing' ? '预计已放送' : '今日补番计划', { body:item.title, tag:key });
        seen.add(key);
    }
    localStorage.setItem('anima-alerts',JSON.stringify([...seen]));
}
