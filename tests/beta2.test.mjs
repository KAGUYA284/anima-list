import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { followRequest, mediaUrl } from '../electron/bilibili.mjs';
import { parseBiliMedia, parseBiliJson, parseUid, readBiliFollows, uniqueBiliRecords } from '../www/js/bilibili.js';
import { pickBiliSubject, resolveBiliSubject } from '../www/js/bili-match.js';
import { detailOrder } from '../www/js/detail-order.js';
import { loadSettings } from '../www/js/storage.js';
import { normalizeAnimeRecord, createBackup } from '../www/js/data.js';
import { applyImportedEnrichment, fillMissingAnimeFields } from '../www/js/import-enrichment.js';
import { loadOperationBackups } from '../www/js/backups.js';
import { newer } from '../www/js/updates.js';
import * as store from '../www/js/store.js';

const row = (title, follow_status, season_id, extra = {}) => ({ title, follow_status, season_id, ...extra });
const page = (list,total = list.length) => ({ code:0, data:{ list,total } });

test('哔哩哔哩：仅接受 UID/空间地址，固定端点，不附加用户链接中的参数', () => {
    const uid = parseUid('https://space.bilibili.com/12345/bangumi?from=space');
    assert.equal(uid,'12345');
    assert.equal(parseUid(' 12345 '),uid);
    assert.equal(parseUid(' UID：12345 '),uid);
    assert.equal(parseUid('uid : 12345'),uid);
    assert.throws(() => parseUid('UID：12345abc'));
    assert.equal(parseBiliJson(JSON.stringify([row('作品（仅限港澳台地区）',1,1),row('作品',1,2)]))[0].title,'作品');
    assert.equal(parseBiliJson(JSON.stringify([row('作品 (僅限港澳台地區)',1,1)]))[0].title,'作品');
    assert.throws(() => parseUid('https://example.org/12345'));
    assert.throws(() => followRequest('1&uid=3',1,1));
    assert.throws(() => followRequest(uid,3,1));
    assert.throws(() => followRequest(uid,1,-1));
    const request = followRequest(uid,1,2);
    assert.equal(request.url,'https://api.bilibili.com/x/space/bangumi/follow/list?vmid=12345&type=1&follow_status=0&pn=2&ps=30');
    assert.equal(request.headers.Referer,'https://space.bilibili.com/12345/bangumi');
});

test('哔哩哔哩：分页、筛选影视动画、状态去重，不把最新集当进度', async () => {
    const calls = [];
    const list = await readBiliFollows('12345',{ request: async (uid, kind, n) => {
        calls.push([kind,n]);
        if (kind === 2) return page([row('电影',3,8,{styles:['动画','奇幻']}),row('真人',3,9,{styles:['动作']})]);
        if (n === 2) return page([row('未看',1,1),row('完结',3,4,{new_ep:{index_show:'全24话'}})],31);
        return page([row(' 未看 ',1,1),row('在看',2,2,{progress:'看到第 8 话',total_count:12}),
            row('未知',2,3,{new_ep:{index:9}}),row('无效',0,5)],31);
    }});
    assert.deepEqual(calls,[[1,1],[1,2],[2,1]]);
    assert.deepEqual(list.map(a => [a.title,a.status,a.currentEpisode]), [
        ['未看','want',0],['在看','watching',8],['未知','watching',0],['完结','completed',24],['电影','completed',0],
    ]);
    assert.equal(list[0].bgmId,'');
    assert.equal(createBackup(list).records[0].biliSeasonId,'1');
    assert.equal(uniqueBiliRecords(list,[{title:'改名',biliSeasonId:'1'},{aliases:['电影']}]).length,3);
    const movie = list.at(-1);
    const enriched = fillMissingAnimeFields(movie,{subject:{id:9,total_episodes:1}});
    assert.equal(applyImportedEnrichment(movie,enriched).currentEpisode,1);
    assert.equal(applyImportedEnrichment({...movie,status:'watching'},enriched).currentEpisode,0);
});

test('哔哩哔哩：隐私限制、异常页和取消操作时不提交部分列表', async () => {
    await assert.rejects(readBiliFollows('1',{request:async () => ({code:53013})}),/未公开/);
    await assert.rejects(readBiliFollows('1',{request:async (_uid,t) => t === 1 ? page([row('首批',1,1)]) : {code:-412}}),/限制访问/);
    assert.deepEqual(await readBiliFollows('1',{cancelled:()=>true}),[]);
    assert.throws(() => parseBiliJson('{"records":[]}'));
    assert.equal(parseBiliJson(JSON.stringify(page([row('A &amp; B',2,1)])))[0].title,'A & B');
});

test('详情排序去重、补齐缺省模块，并区分 beta 序号', () => {
    assert.deepEqual(detailOrder(['episodes','bad','episodes']),['episodes',...detailOrder().filter(n=>n!=='episodes')]);
    assert.deepEqual(detailOrder(null),detailOrder());
    assert.equal(newer('v1.4beta2','1.4beta'),true);
    assert.equal(newer('v1.4.0-beta.2'),false);
    assert.equal(newer('v1.4beta3'),false);
    assert.equal(newer('v1.4beta4'),false);
});

async function withUi(run) {
    const dom = new JSDOM(readFileSync(new URL('../www/index.html',import.meta.url),'utf8'), { url:'https://localhost' });
    const {window} = dom;
    const {document} = window;
    const before = store.state;
    const globals = { window, document, fetch:async () => new Response('{}'), localStorage:window.localStorage, CustomEvent:window.CustomEvent, Event:window.Event };
    if (!globalThis.navigator) globals.navigator = window.navigator;
    const old = Object.fromEntries(Object.keys(globals).map(key => [key,globalThis[key]]));
    Object.assign(globalThis,globals);
    try {
        const {render} = await import('../www/js/renderer/index.js');
        store.setRenderer(render);
        store.setState({currentPage:'settings',animeList:[],settings:{...store.DEFAULT_SETTINGS},pickedId:null});
        await run(s => document.querySelector(s), window);
    } finally {
        store.setRenderer(()=>{});
        store.setState(before,{render:false});
        dom.window.close();
        Object.assign(globalThis,old);
        if (globals.navigator) delete globalThis.navigator;
    }
}

test('详情导航：新作品置顶，更新进度不重置，返回保留原卡片位置', () => withUi(async (get,window) => {
    const root = document.documentElement;
    let offset = 1350;
    const rect = window.HTMLElement.prototype.getBoundingClientRect;
    window.HTMLElement.prototype.getBoundingClientRect = function () {
        return this.matches('.anime-card[data-id="a"]') ? {top:offset-root.scrollTop} : rect.call(this);
    };
    const animeList = ['a','b'].map(id => normalizeAnimeRecord({
        id,title:'作品'+id,airDate:'2018-01-01',type:'binge',currentEpisode:1,totalEpisodes:12,
    }));
    store.setState({animeList,currentPage:'list',searchQuery:'作品',filter:'all',
        settings:{...store.DEFAULT_SETTINGS,showAnimeDetails:false}});
    root.scrollTop = 1080;
    get('.anime-card[data-id="a"]').click();
    assert.equal(root.scrollTop,0);
    root.scrollTop = 380;
    get('#progressPlus').click();
    assert.equal(root.scrollTop,380);
    store.setState({currentAnimeId:'b'});
    assert.equal(root.scrollTop,0);
    offset += 110;
    root.scrollTop = 220;
    get('#backToList').click();
    assert.equal(get('.anime-card[data-id="a"]').getBoundingClientRect().top,270);
    assert.equal(store.state.searchQuery,'作品');
    get('.anime-card[data-id="a"]').click();
    store.setState({currentPage:'list',currentAnimeId:null,animeList:animeList.slice(1)});
    assert.equal(root.scrollTop,1190);
}));

test('设置：云端操作名称和资料更新的左右布局', () => withUi(async get => {
    localStorage.setItem('ANIMA_AUTH_USER', JSON.stringify({id:'demo',email:'demo@example.org'}));
    store.setState({currentPage:'settings'});
    assert.equal(get('[data-api]'),null);
    assert.equal(get('.operation-backups').open,false);
    get('.operation-backups summary').click();
    assert.equal(get('.operation-backups').open,true);
    for (const button of document.querySelectorAll('.settings-info-button')) {
        const note = document.getElementById(button.getAttribute('aria-controls'));
        assert.ok(note.hidden);
        button.click();
        assert.equal(button.getAttribute('aria-expanded'),'true');
        assert.equal(note.hidden,false);
        button.click();
        assert.ok(note.hidden);
    }
    assert.ok(get('#syncNote').hidden && get('#manualNote').hidden && get('#autoNote').hidden);
    assert.equal(get('#manualRestoreBtn').textContent,'恢复手动存档');
    assert.equal(get('#syncLogoutBtn').textContent,'退出登录');
    assert.doesNotMatch(get('.settings-page').textContent,/不含封面和资料/);
    const row = get('#refreshAnimeMetadataBtn').closest('.settings-row');
    assert.equal(row.querySelector('.settings-label').textContent,'更新番剧信息');
    assert.equal(row.querySelectorAll('button').length,1);
}));

test('开屏：移动与桌面默认图、空列表、上传校验、番剧封面离线保存、恢复默认', () => withUi(async (get,window) => {
    const {defaultSplash,displayStartup} = await import('../www/js/splash.js');
    assert.match(defaultSplash('android',false),/start-android/);
    assert.match(defaultSplash('web',true),/start-android/);
    window.animaListDesktop = {};
    assert.match(defaultSplash('web',true),/start-pc/);
    const {IDBFactory} = await import('fake-indexeddb');
    const old = {indexedDB:globalThis.indexedDB,createImageBitmap:globalThis.createImageBitmap};
    globalThis.indexedDB = new IDBFactory();
    globalThis.createImageBitmap = async () => ({width:1200,height:1600,close(){}});
    window.HTMLCanvasElement.prototype.getContext = () => ({drawImage(){}});
    window.HTMLCanvasElement.prototype.toBlob = cb => cb(new Blob(['picture'],{type:'image/webp'}));
    const open = () => get('#splashSettings').click();
    const frame = get('#splashScreen');
    try {
        open();
        get('[data-library]').click();
        assert.match(get('[data-empty]').textContent,/番剧库为空/);
        const input = get('.splash-editor [type=file]');
        Object.defineProperty(input,'files',{value:[new Blob(['text'],{type:'text/plain'})],configurable:true});
        await input.onchange();
        assert.ok(get('[data-save]').disabled);
        Object.defineProperty(input,'files',{value:[new Blob(['photo'],{type:'image/png'})]});
        await input.onchange();
        await get('[data-save]').onclick();
        await displayStartup(frame);
        assert.match(frame.querySelector('img').src,/^blob:/);
        const record = normalizeAnimeRecord({title:'封面测试',id:'cover',metadata:{coverUrl:'https://lain.bgm.tv/pic/cover/l/example.jpg'}});
        store.setState({animeList:[record]});
        globalThis.fetch = async () => new Response(new Uint8Array([255,216,255,224]),{headers:{'content-type':'image/jpeg'}});
        open();
        get('[data-library]').click();
        const select = get('[data-picker] select');
        select.value = 'cover';
        await select.onchange();
        assert.match(get('.splash-editor [role=status]').textContent,/封面测试/);
        await get('[data-save]').onclick();
        globalThis.fetch = async () => {throw Error('offline');};
        await displayStartup(frame);
        assert.match(frame.querySelector('img').src,/^blob:/);
        open();
        await get('[data-reset]').onclick();
        await get('[data-save]').onclick();
        await displayStartup(frame);
        assert.match(frame.querySelector('img').src,/start-pc/);
    } finally { Object.assign(globalThis,old); }
}));

test('JSON 导入：取消或全未匹配不落库，只在确认后保存已匹配作品和集评', () => withUi(async get => {
    const subject = {id:876523,type:2,name:'原作',name_cn:'新作',date:'2018-01-01',total_episodes:12,summary:'测试简介'};
    globalThis.fetch = async url => {
        if (url.includes('/search/subjects')) return Response.json({data:[]});
        return Response.json(url.endsWith('/876523') ? subject : []);
    };
    const miss = {id:'no',title:'没有匹配的条目'};
    const item = {id:'yes',title:'新作',bgmId:'876523',currentEpisode:3,episodeNotes:{3:{note:'喜欢'}}};
    function paste(rows) {
        get('#pasteTextarea').value = JSON.stringify(rows);
        get('#pasteConfirmBtn').click();
    }
    paste([item]);
    get('[data-dismiss]').click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(get('[data-import-apply]'),null);
    paste([miss]);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(get('.import-skipped').textContent,/未匹配/);
    get('[data-dismiss]').click();
    paste([item,miss]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(store.state.animeList.length,0);
    assert.equal(loadOperationBackups().length,0);
    get('[data-import-apply]').click();
    assert.equal(store.state.animeList.length,1);
    assert.equal(store.state.animeList[0].metadata.summary,'测试简介');
    assert.equal(store.state.animeList[0].episodeNotes[3].note,'喜欢');
}));

test('界面：今日仅从想看中抽取，换一部不重复，返回保留结果；详情排序与隐藏', () => withUi(async get => {
    const rows = ['甲','乙','丙'].map((title,i) => normalizeAnimeRecord({
        id:title,title,airDate:'2018-01-01',type:'binge',status:i === 2 ? 'watching':'want',metadata:{ actors:['声优一'] },
    }));
    get('.detail-order summary').click();
    get('[data-section=progress] [data-move="-1"]').click();
    assert.equal(loadSettings().detailOrder[5],'progress');
    assert.ok(get('.detail-order').open);
    store.setState({currentPage:'today'});
    assert.ok(get('#randomWatch').disabled);
    store.setState({animeList:rows});
    assert.equal(get('#pickScope').value,'aired');
    assert.ok(get('#randomWatch').disabled);
    get('#pickScope').value='want';
    get('#pickScope').onchange({target:get('#pickScope')});
    get('#randomWatch').click();
    const first = get('.today-pick [data-open]').dataset.open;
    get('#randomWatch').click();
    const picked = get('.today-pick [data-open]').dataset.open;
    assert.notEqual(first,picked);
    assert.deepEqual([first,picked].sort(),['甲','乙'].sort());
    get('.today-pick [data-open]').click();
    const order = [...document.querySelectorAll('[data-detail-section]')].map(el=>el.dataset.detailSection);
    assert.deepEqual(order,loadSettings().detailOrder);
    get('#actorDetail [data-credit]').click();
    assert.equal(document.querySelectorAll('[data-work]').length,3);
    get('[data-dismiss]').click();
    get('#backToList').click();
    assert.equal(store.state.currentPage,'today');
    assert.equal(get('.today-pick [data-open]').dataset.open,picked);
    assert.equal(store.state.animeList[0].status,'want');
    get('[data-hub=settings]').click();
    get('#resetDetailOrder').click();
    assert.deepEqual(loadSettings().detailOrder,detailOrder());
    get('[data-anime-details="false"]').click();
    store.setState({currentPage:'detail',currentAnimeId:'甲'});
    assert.equal(get('#actorDetail'),null);
    assert.equal(get('#yucDetail'),null);
    assert.ok(get('#episodeNotesSection'));
}));

test('界面：制作公司按独立名称跳转到作品，从统计页进入可返回', () => withUi(async get => {
    globalThis.fetch = async () => new Response(JSON.stringify([{id:81,relation:'动画制作',name:'Studio A'}]));
    const animeList = ['Studio A × Studio B','Studio A','Studio AB'].map((animationStudio,i) =>
        normalizeAnimeRecord({title:'作品'+i, id:String(i),bgmId:i===0?'461122':'',airDate:'2018-01-01',metadata:{staff:{animationStudio}}}));
    store.setState({animeList,currentPage:'stats'});
    get('[data-name="Studio A"]').click();
    assert.equal(document.querySelectorAll('[data-work]').length,2);
    assert.ok(get('a.credit-link').href.includes('Studio%20A'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(get('a.credit-link').href,'https://bgm.tv/person/81');
    get('[data-work="1"]').click();
    assert.equal(get('.detail-title').textContent,'作品1');
    get('#backToList').click();
    assert.equal(store.state.currentPage,'stats');
}));

async function waitForReview(get) {
    for (let i=0; i<100 && !get('[data-finish]'); i++) await new Promise(r=>setTimeout(r,10));
    assert.ok(get('[data-finish]'));
}

test('媒体页只读 JSON 原名，拒绝错误编号、脚本和不匹配的季度', () => {
    assert.throws(()=>mediaUrl('12/../a'));
    assert.equal(mediaUrl('8892'),'https://www.bilibili.com/bangumi/media/md8892/');
    const html = '<script>window.__INITIAL_STATE__={"mediaInfo":{"media_id":8892,"season_id":21542,"origin_name":"原名","alias":"别名","publish":{"pub_date":"2018-01-11"}}};(function(){throw Error()})()</script>';
    assert.deepEqual(parseBiliMedia(html,'8892','21542'),{origin:'原名',airDate:'2018-01-11',aliases:['别名']});
    assert.equal(parseBiliMedia(html,'8892','123'),null);
    assert.equal(parseBiliMedia(html,'123','21542'),null);
    assert.equal(parseBiliMedia('<script>window.__INITIAL_STATE__={x:bad()};</script>','8892'),null);
});

test('B 站：发布日期唯一媒体映射优先，未命中按原名、中文、简繁依次匹配', () => withUi(async (_,window) => {
    const read = async id => ({id});
    const resolve = record => resolveBiliSubject(record,read,()=>false);
    const calls = [];
    window.animaListDesktop = {fetchBiliMedia:async id=>{
        calls.push(id);
        return 'window.__INITIAL_STATE__={"mediaInfo":{"media_id":122,"origin_name":"日本語"}};</script>';
    }};
    globalThis.fetch = async (url,options) => {
        if (url.includes('jsdelivr')) return Response.json(url.endsWith('/2014/07.json') ? [
            {sites:[{site:'bilibili',id:'121'},{site:'bangumi',id:'777'}],title:'译名'}] : []);
        const keyword = JSON.parse(options.body).keyword;
        calls.push(keyword);
        return Response.json({data:['日本語','孤独摇滚！'].includes(keyword) ? [{id:888,type:2,name:keyword}] : []});
    };
    const [a,b,c] = parseBiliJson(JSON.stringify([
        row('别名',1,21,{media_id:121,publish:{release_date:'2014-07-01',pub_time:'2026-12-01 00:00:00'}}),
        row('别名',1,22,{media_id:122}),row('孤獨搖滾！',1,23),
    ]));
    assert.equal((await resolve(a)).id,'777');
    assert.deepEqual(calls,[]);
    assert.equal((await resolve(b)).id,888);
    assert.deepEqual(calls,['122','日本語']);
    assert.equal((await resolve(c)).id,888);
    assert.deepEqual(calls.slice(2),['孤獨搖滾！','孤独摇滚！']);
    const one = {id:1,type:2,name:'作品',date:'2018-01-01'};
    assert.equal(pickBiliSubject([one],'作品',{title:'作品 第二季'}),null);
    assert.equal(pickBiliSubject([one],'作品',{title:'作品',airDate:'2024-01-01'}),null);
    assert.equal(pickBiliSubject([one,{...one,id:2}],'作品',{title:'作品'}),null);
}));

test('手动核对：返回整批取消，改关键词选择条目后保存原追番进度和别名', () => withUi(async get => {
    const {openBiliImport} = await import('../www/js/events/bilibili.js');
    const subject = {id:876529,type:2,name:'原題',name_cn:'正式译名',date:'2017-04-06',eps:12};
    globalThis.fetch = async (url,opts) => {
        if (url.includes('/search/subjects')) return Response.json({data:JSON.parse(opts.body).keyword === '新关键词' ? [subject] : []});
        return Response.json(url.endsWith('/876529') ? subject : []);
    };
    function begin() {
        openBiliImport();
        get('.bili-paste textarea').value = JSON.stringify([row('旧译名',2,88,{progress:'看到第 5 话'})]);
        get('[data-parse]').click();
        return get('[data-apply]').onclick();
    }
    const cancelled = begin();
    await waitForReview(get);
    get('[data-dismiss]').click();
    await cancelled;
    assert.equal(store.state.animeList.length,0);
    const pending = begin();
    await waitForReview(get);
    get('[data-search] input').value = '新关键词';
    await get('[data-search]').onsubmit({preventDefault(){}});
    await get('[data-subject="876529"]').onclick();
    assert.equal(store.state.animeList.length,0);
    get('[data-finish]').click();
    await pending;
    const [added] = store.state.animeList;
    assert.equal(added.bgmId,'876529');
    assert.equal(added.title,'正式译名');
    assert.ok(added.aliases.includes('旧译名'));
    assert.equal(added.currentEpisode,5);
}));

test('界面：B 站导入按组和单部选择，取消无写入，确认备份且保护本地进度、集评', () => withUi(async (get,window) => {
    const original = normalizeAnimeRecord({title:'本地',currentEpisode:7,episodeNotes:{7:{note:'保留'}}});
    store.setState({animeList:[original]});
    window.animaListDesktop = { fetchBiliPage:async (_,type) => page(type===1 ? [
        row('本地',1,1),row('跳过整组',1,2),row('选择',2,3),row('不选',2,4),
    ] : []) };
    async function preview() {
        get('#settingsImportBtn').click();
        get('#importBiliChoice').click();
        const form = get('[data-bili-form]');
        form.querySelector('input').value='123';
        await form.onsubmit({preventDefault(){}});
    }
    await preview();
    assert.equal(document.querySelectorAll('[data-record]').length,3);
    get('[data-dismiss]').click();
    assert.deepEqual(store.state.animeList,[original]);
    await preview();
    get('[data-group]').click();
    get('.bili-group:last-child label:last-child input').click();
    assert.match(get('[data-apply]').textContent,/1 部/);
    const {openBiliImport} = await import('../www/js/events/bilibili.js');
    get('[data-dismiss]').click();
    const subject = {id:876521, type:2, name:'原名', name_cn:'选择',date:'2018-01-01',total_episodes:12,summary:'简介'};
    const searched = [];
    let release;
    const waitForDetail = new Promise(resolve => { release=resolve; });
    globalThis.fetch = async (url, options) => {
        if (url.includes('/search/subjects')) {
            const keyword = JSON.parse(options.body).keyword;
            searched.push(keyword);
            return Response.json({data:keyword === '选择' ? [subject] : []});
        }
        if (url.endsWith('/876521')) { await waitForDetail; return Response.json(subject); }
        if (url.endsWith('/characters')) return Response.json([{actors:[{name:'声优甲'}]}]);
        return Response.json([]);
    };
    openBiliImport();
    get('.bili-paste textarea').value = JSON.stringify([row('本地',1,1),row('选择（仅限港澳台地区）',2,3),row('未匹配',2,4),row('不选',2,5)]);
    await get('[data-parse]').onclick();
    get('.bili-group label:last-child input').click();
    const pending = get('[data-apply]').onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(store.state.animeList,[original]);
    assert.ok(get('progress'));
    release();
    await waitForReview(get);
    assert.equal(store.state.animeList.length,1);
    get('[data-finish]').click();
    await pending;
    assert.deepEqual(searched.sort(),['选择','未匹配'].sort());
    assert.equal(store.state.animeList.length,2);
    const saved = store.state.animeList[1];
    assert.equal(saved.title,'选择');
    assert.equal(saved.bgmId,'876521');
    assert.equal(saved.metadata.summary,'简介');
    assert.equal(saved.totalEpisodes,12);
    assert.deepEqual(saved.metadata.actors,['声优甲']);
    assert.equal(saved.status,'watching');
    assert.deepEqual(store.state.animeList[0],original);
    assert.match(get('.import-skipped').textContent,/未匹配/);
    get('[data-dismiss]').click();
    assert.equal(loadOperationBackups()[0].backup.records[0].episodeNotes[7].note,'保留');
    assert.ok(!window.localStorage.getItem('anime-tracker-settings')?.includes('123'));
}));

test('界面：异步加载多个声优后顺序保持，人物跳转使用对应编号', () => withUi(async get => {
    globalThis.fetch = async url => new Response(JSON.stringify(
        url.endsWith('/characters') ? [{name:'角色',actors:[{name:'甲',id:91},{name:'乙',id:92}]}]
        : url.endsWith('/subjects') ? [] : {id:456123,name:'示例',summary:'简介'}));
    const item = normalizeAnimeRecord({title:'示例',id:'sample',bgmId:'456123',airDate:'2018-01-01'});
    store.updateSettings({detailOrder:['actors','progress']},{render:false});
    store.setState({animeList:[item],currentPage:'detail',currentAnimeId:'sample'});
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(get('.detail-header + [data-detail-section=actors]'));
    get('[data-name=乙]').click();
    assert.equal(get('a.credit-link').href,'https://bgm.tv/person/92');
    assert.equal(get('[data-work]').dataset.work,'sample');
    get('[data-dismiss]').click();
}));
test('界面：未知时间留在详情中；未进观看档案，撤销提示可用叉号关闭', () => withUi(async get => {
    const {showToast} = await import('../www/js/utils.js');
    const item = normalizeAnimeRecord({title:'样例',currentEpisode:2,episodeNotes:{
        1:{note:'待补日期'},2:{note:'可查询',watchedAt:'2026-01-02T00:00:00.000Z'},
    }});
    store.setState({animeList:[item],currentPage:'archive',logFilter:{}});
    assert.match(get('#logRows').textContent,/可查询/);
    assert.doesNotMatch(get('#logRows').textContent,/待补日期|时间未知/);
    assert.equal(createBackup([item]).records[0].episodeNotes[1].note,'待补日期');
    let action;
    showToast('删除',{duration:5,actionLabel:'撤销',onAction:()=>{action='undo';},onDismiss:()=>{action='close';}});
    get('.toast-close').click();
    assert.equal(action,'close');
    assert.equal(get('.toast'),null);
    assert.ok(get('#importBiliChoice svg'));
}));

test('统计只按本地观看日，热力图点击后按同一天过滤档案', () => withUi(async get => {
    const watchedAt = new Date(2026,3,1,0,15).toISOString();
    const item = normalizeAnimeRecord({title:'春季补番',airDate:'2025-01-01',currentEpisode:2,rating:5,
        episodeNotes:{1:{watchedAt,note:'看过'}}});
    store.setState({animeList:[item],currentPage:'stats',statsMonth:'2026-04'});
    assert.equal(get('#statsAir'),null);
    assert.match(get('.hub-page').textContent,/2026-04 · 1 集/);
    assert.match(get('.hub-page').textContent,/最高均分季度 · 2026 · 春/);
    get('[data-calendar="2026-04-01"]').click();
    assert.equal(get('#logDay').value,'2026-04-01');
    assert.match(get('#logRows').textContent,/看过/);
}));

test('季度更新只刷新番剧库最新有效季度，忽略未分类、往年和前一季', () => withUi(async get => {
    const animeList = ['2017-10-01','2018-01-01','2018-04-01','2018-05-02',''].map((airDate,i) =>
        normalizeAnimeRecord({title:'季度'+i,id:String(i),bgmId:String(98200+i),airDate,status:'want',totalEpisodes:16}));
    store.setState({animeList});
    const calls = [];
    globalThis.fetch = async url => {
        const id = url.match(/\/subjects\/(\d+)$/)?.[1];
        if (!id) return Response.json([]);
        calls.push(id);
        return Response.json({id:Number(id),name:'新资料',date:'2018-04-02',eps:12,total_episodes:16});
    };
    assert.match(get('.metadata-scope').textContent,/2018年春季 · 2 部/);
    get('#latestQuarterOnly').click();
    assert.equal(loadSettings().latestQuarterOnly,true);
    await get('#refreshAnimeMetadataBtn').onclick();
    assert.deepEqual(calls.sort(),['98202','98203']);
    assert.deepEqual(store.state.animeList.map(a=>a.totalEpisodes),[16,16,12,12,16]);
    store.setState({animeList:animeList.slice(-1)});
    await get('#refreshAnimeMetadataBtn').onclick();
    assert.equal(calls.length,2);
    assert.match(get('#metadataProgress').textContent,/暂无已归类/);
}));

test('后台获取跳过已有资料；全量更新重查全库，跨页保留进度并按季度复用', () => withUi(async get => {
    const {metadataStatus} = await import('../www/js/metadata-job.js');
    const rows = Array.from({length:12},(_,i) => normalizeAnimeRecord({
        title:'作品'+(87000+i),id:String(i),bgmId:String(87000+i),type:'binge',airDate:'2025-04-02',
        totalEpisodes:12,metadata:i ? {} : {summary:'已有资料'},
    }));
    store.setState({animeList:rows,settings:{...store.DEFAULT_SETTINGS,showAnimeDetails:false}});
    const urls = [];
    let release;
    const blocked = new Promise(resolve=>{release=resolve;});
    globalThis.fetch = async url => {
        urls.push(url);
        await blocked;
        if (url.includes('yuc.wiki')) return new Response('');
        if (url.includes('/yuc/season')) return Response.json({
            records:rows.map(x=>({title:x.title,staff:{animationStudio:'动画工房'}})),
        });
        if (url.includes('/characters')) return Response.json([{actors:[{name:'演员'}]}]);
        const id = url.match(/\/subjects\/(\d+)$/)?.[1];
        if (id) return Response.json({id:Number(id),name:'作品'+id,summary:'新资料',date:'2025-04-02'});
        return Response.json([]);
    };
    const filling = get('#getAnimeMetadataBtn').onclick();
    assert.equal(metadataStatus().busy,true);
    assert.ok(get('#refreshAnimeMetadataBtn').disabled);
    store.setState({currentPage:'archive'});
    store.updateAnime('1',{currentEpisode:3,review:'期间写入'});
    store.setState({currentPage:'settings'});
    assert.match(get('#metadataProgress').textContent,/0\/11/);
    release();
    await filling;
    assert.equal(urls.some(url=>url.includes('87000')),false);
    assert.equal(urls.filter(url=>url.includes('/yuc/season')).length,1);
    assert.equal(store.state.animeList[0].metadata.summary,'已有资料');
    const changed = store.state.animeList[1];
    assert.equal(changed.currentEpisode,3);
    assert.equal(changed.review,'期间写入');
    assert.deepEqual(changed.metadata.actors,['演员']);
    assert.equal(changed.metadata.staff.animationStudio,'动画工房');
    urls.length=0;
    await get('#getAnimeMetadataBtn').onclick();
    assert.equal(urls.length,0);
    const updating = get('#refreshAnimeMetadataBtn').onclick();
    store.setState({animeList:store.state.animeList.slice(0,-1),currentPage:'archive'});
    await updating;
    assert.equal(store.state.currentPage,'archive');
    assert.equal(store.state.animeList.length,11);
    assert.equal(store.state.animeList[0].metadata.summary,'新资料');
    assert.equal(urls.filter(url=>/\/subjects\/\d+$/.test(url)).length,12);
    assert.equal(urls.filter(url=>url.includes('/characters')).length,12);
    assert.equal(urls.filter(url=>url.includes('/yuc/season')).length,1);
    assert.equal(urls.filter(url=>url.includes('yuc.wiki')).length,1);
    assert.equal(metadataStatus().busy,false);
}));
