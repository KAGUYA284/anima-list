// Shared, fixed public endpoint for desktop, Android, and Vite.
export const PAGE_SIZE = 30;
export function followRequest(uid, type, page) {
    if (typeof uid !== 'string' || !/^[1-9]\d{0,19}$/.test(uid) || ![1,2].includes(type)
        || !Number.isInteger(page) || page < 1 || page > 1000) throw new Error('无效的追番请求');
    const query = new URLSearchParams({ vmid:uid, type, follow_status:0, pn:page, ps:PAGE_SIZE });
    return {
        url: 'https://api.bilibili.com/x/space/bangumi/follow/list?' + query,
        headers: { Accept:'application/json', Referer:`https://space.bilibili.com/${uid}/bangumi` },
    };
}

export function mediaUrl(id) {
    if (typeof id !== 'string' || !/^[1-9]\d{0,19}$/.test(id)) throw new Error('无效的媒体编号');
    return 'https://www.bilibili.com/bangumi/media/md' + id + '/';
}

export async function fetchMediaPage(request, id) {
    const response = await request(mediaUrl(id), {
        credentials:'omit', redirect:'error', signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('B 站媒体页请求失败：' + response.status);
    return response.text();
}

export async function fetchFollowPage(request, uid, type, page) {
    const { url, headers } = followRequest(uid, type, page);
    const res = await request(url, {
        headers, credentials:'omit', redirect:'error', signal:AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error('B 站请求失败：' + res.status);
    return res.json();
}
