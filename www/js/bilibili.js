import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { followRequest, mediaUrl, PAGE_SIZE } from '../../electron/bilibili.mjs';
import { normalizeAnimeRecord } from './data.js';
import { names, titleKey } from './identity.js';

export function parseUid(value) {
    const raw = String(value || '').trim().replace(/^uid\s*[:：]\s*(?=\d+$)/i, '');
    const uid = raw.match(/^(?:https?:\/\/)?space\.bilibili\.com\/(\d+)(?:[/?#].*)?$/i)?.[1] || raw;
    if (!/^[1-9]\d{0,19}$/.test(uid)) throw new Error('请输入数字、UID：数字或 space.bilibili.com 个人空间链接。');
    return uid;
}

async function requestPage(uid, type, page) {
    const { url, headers } = followRequest(uid, type, page);
    try {
        if (window.animaListDesktop?.fetchBiliPage) return await window.animaListDesktop.fetchBiliPage(uid, type, page);
        if (Capacitor.isNativePlatform()) {
            const res = await CapacitorHttp.get({ url, headers, connectTimeout:15000, readTimeout:15000, responseType:'json' });
            if (res.status !== 200) throw new Error();
            return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        }
        const res = await fetch('./bili/' + uid + '/' + type + '/' + page, {
            headers:{ 'X-Anima-List':'1' }, credentials:'omit', signal:AbortSignal.timeout(20000),
        });
        if (!res.ok) throw new Error();
        return await res.json();
    } catch {
        throw new Error('未能连接哔哩哔哩，请稍后重试。网页版请使用配套启动器，或粘贴追番 JSON。');
    }
}

// 只解析媒体页的 JSON 状态，绝不执行网页脚本。
export function parseBiliMedia(html, id, seasonId) {
    const json = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*(?=\(function|<\/script>)/)?.[1];
    if (!json) return null;
    let info;
    try { info = JSON.parse(json).mediaInfo; } catch { return null; }
    if (String(info?.media_id) !== id || (seasonId && info.season_id && String(info.season_id) !== seasonId)) return null;
    const origin = typeof info.origin_name === 'string' ? info.origin_name.trim() : '';
    return {
        origin,
        airDate: /^\d{4}-\d{2}-\d{2}$/.test(info.publish?.pub_date) ? info.publish.pub_date : '',
        aliases: [info.title,info.alias].filter(x => typeof x === 'string').flatMap(s=>s.split(/[;；、|]/)).map(s=>s.trim()).filter(Boolean),
    };
}

export async function readBiliMedia(id, seasonId) {
    const url = mediaUrl(id);
    let html;
    if (window.animaListDesktop?.fetchBiliMedia) {
        html = await window.animaListDesktop.fetchBiliMedia(id);
    } else if (Capacitor.isNativePlatform()) {
        const res = await CapacitorHttp.get({url,connectTimeout:10000,readTimeout:10000,responseType:'text',disableRedirects:true});
        if (res.status !== 200) return null;
        html = res.data;
    } else {
        const res = await fetch('./bili/media/' + id, {
            headers:{'X-Anima-List':'1'}, credentials:'omit', signal:AbortSignal.timeout(15000),
        });
        if (!res.ok) return null;
        html = await res.text();
    }
    return parseBiliMedia(html, id, seasonId);
}

function count(raw) {
    return /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : 0;
}

function fromFollow(item, type) {
    const status = ['','want','watching','completed'][Number(item?.follow_status)];
    if (!status || typeof item?.title !== 'string') return;
    if (type === 2 && ![item.styles].flat().some(s => String(s?.name || s).includes('动画'))) return;
    const entities = { amp:'&', lt:'<', gt:'>', quot:'"', '#39':"'", nbsp:' ' };
    const title = item.title.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, code) => entities[code])
        .replace(/[（(]\s*[僅仅]限\s*港澳[台臺]\s*地[区區]\s*[）)]/g,'')
        .replace(/\s+/g,' ').trim();
    if (!title) return;
    const total = count(item.total_count) || count(/全\s*(\d+)\s*[集话]/.exec(item.new_ep?.index_show || '')?.[1]);
    // new_ep.index is the release schedule, not the user's watched position.
    const progress = String(item.progress?.index || item.progress || '');
    const seen = count(/(?:第|看到|看至|已看)\s*(\d+)\s*[话集]/.exec(progress)?.[1]) || count(item.progress?.index);
    const cover = typeof item.cover === 'string' ? item.cover.replace(/^(?:http:)?\/\//,'https://') : '';
    const image = /^https:\/\/[\w.-]+\.hdslb\.com\//i.test(cover) ? cover : '';
    const record = normalizeAnimeRecord({
        airDate:item.publish?.release_date || item.publish?.pub_date || item.publish?.pub_time,
        titleJp:item.origin_name || item.jp_title,
        aliases:item.alias,
        title, status, biliSeasonId: item.season_id, type:'chasing',
        totalEpisodes:total, currentEpisode:status === 'want' ? 0 : status === 'completed' && total ? total : seen,
        metadata: { coverUrl:image, thumbnailUrl:image, summary:item.evaluate },
    });
    // media_id 仅用于本轮匹配；保存记录仍用 season_id 和 Bangumi ID。
    if (/^[1-9]\d{0,19}$/.test(item.media_id)) record.biliMediaId = String(item.media_id);
    return record;
}

function unpack(payload) {
    if (payload?.code === 53013 || payload?.code === -404 || (payload?.code === 0 && !payload.data)) {
        throw new Error('用户不存在或追番列表未公开。请核对 UID 和空间隐私设置。');
    }
    if (payload?.code === -400) throw new Error('UID 无效或哔哩哔哩不接受此请求。');
    if ([-412,-352,-509].includes(payload?.code)) throw new Error('哔哩哔哩暂时限制访问，请稍后再试。');
    if (payload?.code !== 0 || !Array.isArray(payload.data?.list)) {
        throw new Error(String(payload?.message || '无法识别追番列表，请检查 JSON 格式。').slice(0,150));
    }
    return payload.data;
}

export function uniqueBiliRecords(records, local = []) {
    const ids = new Set();
    const titles = new Set();
    function remember(item) {
        if (item.biliSeasonId) ids.add(item.biliSeasonId);
        for (const name of names(item)) {
            const key = titleKey(name);
            if (key) titles.add(key);
        }
    }
    local.forEach(remember);
    return records.filter(item => {
        if (ids.has(item.biliSeasonId)) return false;
        // 不同媒体编号可能是同名的不同季度，交由匹配后的 Bangumi ID 去重。
        if (!item.biliMediaId && titles.has(titleKey(item.title))) return false;
        remember(item);
        return true;
    });
}

export function parseBiliJson(raw) {
    const payload = JSON.parse(raw);
    const list = Array.isArray(payload) ? payload : unpack(payload).list;
    const records = list.map(item => fromFollow(item, 1)).filter(Boolean);
    if (list.length && !records.length) throw new Error('未找到带有追番状态的番剧。请使用 B 站追番列表 JSON。');
    return uniqueBiliRecords(records);
}

export async function readBiliFollows(value, { request = requestPage, progress = () => {}, cancelled = () => false } = {}) {
    const uid = parseUid(value);
    const records = [];
    for (const type of [1,2]) {
        for (let page = 1; ; page++) {
            if (cancelled()) return [];
            progress(type, page);
            const { list, total } = unpack(await request(uid,type,page));
            if (!list.length) break;
            for (const item of list) {
                const record = fromFollow(item, type);
                if (record) records.push(record);
            }
            if (!total || page * PAGE_SIZE >= Number(total)) break;
        }
    }
    return uniqueBiliRecords(records);
}
