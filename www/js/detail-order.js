export const DETAIL_SECTIONS = {
    collection: '标签、计划与重看',
    series: '系列与关联作品',
    summary: '封面与简介',
    actors: '角色与声优',
    staff: '制作信息',
    info: '基本信息',
    progress: '观看进度',
    status: '观看状态',
    episodes: '集数记录',
    review: '观后感',
};

export function detailOrder(saved) {
    const known = Object.keys(DETAIL_SECTIONS);
    const valid = Array.isArray(saved) ? saved.filter(key => known.includes(key)) : [];
    return [...new Set([...valid, ...known])];
}
