// ============================================================
// 渲染层 · 设置页 - Anime Tracker
// ============================================================

import { APP_VERSION, SYNC_PASSWORD_MAX_LENGTH, SYNC_PASSWORD_MIN_LENGTH } from '../constants.js';
import { latestLibraryQuarter } from '../grouping.js';
import { state } from '../store.js';
import { summarize } from '../sync-merge.js';
import { conflictPreview, manualBusy, snapshotBytes, getStoredUser, getSyncStatus } from '../sync-service.js';
import { escHtml } from '../utils.js';
import { loadManualBackups, loadOperationBackups } from '../backups.js';

import { DETAIL_SECTIONS, detailOrder } from '../detail-order.js';

function info(id, label) {
    return `<button type="button" class="settings-info-button" aria-label="查看${label}说明" aria-controls="${id}" aria-expanded="false">i</button>`;
}

function note(id, html) {
    return `<div class="settings-order-help" id="${id}" hidden>${html}</div>`;
}

export function renderOrderRows() {
    const order = detailOrder(state.settings.detailOrder);
    return order.map((key, i) => `<li data-section="${key}">
        <span>${i+1}. ${DETAIL_SECTIONS[key]}</span>
        <button type="button" data-move="-1" aria-label="上移${DETAIL_SECTIONS[key]}" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-move="1" aria-label="下移${DETAIL_SECTIONS[key]}" ${i === order.length-1 ? 'disabled' : ''}>↓</button>
    </li>`).join('');
}

function formatSyncTime(value) {
    const timestamp = Number(value);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return '暂无记录';
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? '暂无记录' : date.toLocaleString('zh-CN', { hour12: false });
}

export function renderBackupRows(backups, manual = false) {
    return backups.map(backup => `<div class="backup-row">
        <div><span>${backup.routine ? '日常同步 · ' : ''}${escHtml(backup.reason)}</span>
        <small>${escHtml(formatSyncTime(Date.parse(backup.createdAt)))} · ${backup.backup.records.length} 部</small></div>
        <button class="btn btn-secondary" data-download-backup="${escHtml(backup.id)}">导出</button>
        <button class="btn btn-secondary" data-restore-backup="${escHtml(backup.id)}">恢复</button>
    </div>`).join('') || `<p class="settings-hint">暂无${manual ? '本机手动存档' : '自动备份'}</p>`;
}

/** 渲染设置页 */
export function renderSettingsPage() {
    const latest = latestLibraryQuarter(state.animeList);
    const currentStyle = state.settings.listStyle;
    const isDark = state.settings.darkMode;
    const showAnimeDetails = state.settings.showAnimeDetails;
    const listOrder = state.settings.listOrder;
    const updateOrderStart = state.settings.updateOrderStart === 'today' ? 'today' : 'yesterday';
    const syncUser = getStoredUser();
    const syncStatus = getSyncStatus();
    const localSyncUnavailable = state.animeList.length === 0;
    const remoteSyncUnavailable = syncStatus.protection === 'remote';
    const syncUnavailable = localSyncUnavailable || remoteSyncUnavailable;
    const syncUnavailableMessage = remoteSyncUnavailable ? '云端数据为空，不可同步' : '本地番剧列表为空，暂不可同步';
    const remoteSyncTime = formatSyncTime(syncStatus.conflict?.remote?.serverUpdatedAt);
    const backups = loadOperationBackups();
    const busyManual = manualBusy();
    const syncBusy = syncStatus.phase === 'syncing';
    return `
        <header class="header">
            <div class="header-content">
                <button class="btn btn-secondary" id="backFromSettings">
                    ← 返回
                </button>
                <span class="header-title" style="font-size:1.125rem;">设置</span>
                <div style="width:2.5rem;"></div>
            </div>
        </header>

        <div class="settings-page">
            <div class="settings-section">
                <h2 class="settings-section-title">列表显示</h2>
                <div class="settings-row"><span class="settings-label">启动页面</span><div class="settings-toggle">
                    <button class="toggle-btn ${state.settings.homePage !== 'today'?'active':''}" data-home="list">番剧库</button>
                    <button class="toggle-btn ${state.settings.homePage === 'today'?'active':''}" data-home="today">今日</button>
                </div></div>
                ${window.animaListDesktop ? `<div class="settings-row"><span class="settings-label">运行时桌面放送提醒</span>
                    <button class="btn btn-secondary" id="desktopAlerts">${state.settings.desktopAlerts ? '关闭' : '开启'}</button></div>` : ''}
                <div class="settings-row">
                    <span class="settings-label">列表样式</span>
                    <div class="settings-toggle">
                        <button class="toggle-btn ${currentStyle === 'text' ? 'active' : ''}" data-style="text">
                            仅文字
                        </button>
                        <button class="toggle-btn ${currentStyle === 'cover' ? 'active' : ''}" data-style="cover">
                            封面模式
                        </button>
                    </div>
                </div>
            </div>

            <div class="settings-section">
                <h2 class="settings-section-title">外观</h2>
                <div class="settings-row">
                    <span class="settings-label">开屏界面</span>
                    <button class="btn btn-secondary" id="splashSettings">自定义开屏</button>
                </div>
                <div class="settings-row">
                    <span class="settings-label">深色模式</span>
                    <div class="settings-toggle">
                        <button class="toggle-btn ${!isDark ? 'active' : ''}" data-dark="false">
                            浅色
                        </button>
                        <button class="toggle-btn ${isDark ? 'active' : ''}" data-dark="true">
                            深色
                        </button>
                    </div>
                </div>
            </div>

            <div class="settings-section">
                <h2 class="settings-section-title">番剧信息</h2>
                <div class="settings-row">
                    <span class="settings-label">显示番剧具体信息</span>
                    <div class="settings-toggle">
                        <button class="toggle-btn ${showAnimeDetails ? 'active' : ''}" data-anime-details="true">
                            开启
                        </button>
                        <button class="toggle-btn ${!showAnimeDetails ? 'active' : ''}" data-anime-details="false">
                            关闭
                        </button>
                    </div>
                </div>
                <details class="detail-order">
                    <summary class="settings-label">详情页展示顺序</summary>
                    <div class="detail-help">排列模块 ${info('orderNote','排列模块')}</div>
                    ${note('orderNote','用 ↑ ↓ 移动模块，调整后自动保存。标题固定在顶部，没有资料的模块会自动隐藏。')}
                    <ol id="detailOrder">${renderOrderRows()}</ol>
                    <button class="btn btn-secondary" id="resetDetailOrder">恢复默认顺序</button>
                </details>
                <div class="settings-row settings-row-wrap">
                    <span class="settings-label settings-label-with-help">
                        展示次序
                        <button class="settings-info-button" id="listOrderInfoBtn" type="button" aria-expanded="false" aria-controls="listOrderHelp" title="查看排序方法">i</button>
                    </span>
                    <div class="settings-toggle">
                        <button class="toggle-btn ${listOrder === 'update' ? 'active' : ''}" data-list-order="update">更新次序</button>
                        <button class="toggle-btn ${listOrder !== 'update' ? 'active' : ''}" data-list-order="time">时间次序</button>
                    </div>
                    <div class="settings-order-help" id="listOrderHelp" hidden>
                        <strong>更新次序：</strong>按所选起点倒序展示最近更新日。周三选择“当天为准”时依次显示周三、周二、周一、周日；选择“昨天为准”时依次显示周二、周一、周日。同一天优先显示较晚的时段和更新时间。<br>
                        <strong>时间次序：</strong>保持原有周一至周日的固定顺序。
                    </div>
                </div>
                ${listOrder === 'update' ? `
                    <div class="settings-row settings-row-wrap">
                        <span class="settings-label">更新次序起点</span>
                        <div class="settings-toggle">
                            <button class="toggle-btn ${updateOrderStart === 'today' ? 'active' : ''}" data-update-order-start="today">当天为准</button>
                            <button class="toggle-btn ${updateOrderStart === 'yesterday' ? 'active' : ''}" data-update-order-start="yesterday">昨天为准</button>
                        </div>
                    </div>
                ` : ''}
            </div>

            <div class="settings-section">
                <h2 class="settings-section-title">启动提醒 ${info('startupNote','启动提醒')}</h2>
                ${note('startupNote','可同时开启；全部关闭时，启动不弹出追番提醒。')}
                <div class="settings-row">
                    <span class="settings-label">显示当日更新</span>
                    <div class="settings-toggle">
                        <button class="toggle-btn ${state.settings.startupToday !== false ? 'active' : ''}" data-startup-setting="startupToday" data-enabled="true">开启</button>
                        <button class="toggle-btn ${state.settings.startupToday === false ? 'active' : ''}" data-startup-setting="startupToday" data-enabled="false">关闭</button>
                    </div>
                </div>
                <div class="settings-row">
                    <span class="settings-label">显示昨日更新</span>
                    <div class="settings-toggle">
                        <button class="toggle-btn ${state.settings.startupYesterday ? 'active' : ''}" data-startup-setting="startupYesterday" data-enabled="true">开启</button>
                        <button class="toggle-btn ${!state.settings.startupYesterday ? 'active' : ''}" data-startup-setting="startupYesterday" data-enabled="false">关闭</button>
                    </div>
                </div>
            </div>

            <div class="settings-section">
                <h2 class="settings-section-title">云同步 ${info('syncNote','云同步')}</h2>
                ${note('syncNote', '本机待同步内容体积：' + (snapshotBytes()/1024).toFixed(1) + ' / 1024 KiB。登录凭据仅保存在当前设备。')}
                <div class="sync-settings-stack">
                    ${syncUser ? `
                        <div class="settings-row">
                            <span class="settings-label">当前账号</span>
                            <span class="sync-account-email">${escHtml(syncUser.email || '已登录账号')}</span>
                        </div>
                        <h3 class="settings-section-title">手动存档 ${info('manualNote','手动存档')}</h3>
                        ${note('manualNote','手动存档独立于自动同步。当前账号在本机保留最近 3 份，云端保留最新 1 份。')}
                        <div class="sync-actions">
                            <button class="btn btn-primary" id="syncNowBtn" ${localSyncUnavailable || busyManual || syncBusy ? 'disabled' : ''}>手动存档</button>
                            <button class="btn btn-secondary" id="manualRestoreBtn" ${busyManual || syncBusy ? 'disabled' : ''}>恢复手动存档</button>
                            <button class="btn btn-secondary" id="syncLogoutBtn" ${busyManual ? 'disabled' : ''}>退出登录</button>
                        </div>
                        <p class="settings-hint" id="manualStatus" role="status"></p>
                        <div id="manualBackups">${renderBackupRows(loadManualBackups(syncUser.id), true)}</div>
                        <h3 class="settings-section-title">自动同步 ${info('autoNote','初始化云端与恢复')}</h3>
                        ${note('autoNote','初始化仅在自动同步区为空时上传本地记录；恢复时先备份非空的本地列表。')}
                        <div class="sync-status sync-status-${escHtml(syncStatus.phase)}" id="syncStatusText">${escHtml(syncStatus.message)}</div>
                        ${syncUnavailable ? `<div class="sync-status sync-status-protected">${syncUnavailableMessage}</div>` : ''}
                        <div class="sync-actions">
                            <button class="btn btn-secondary" id="syncInitializeBtn" ${localSyncUnavailable || syncBusy ? 'disabled' : ''}>初始化云端</button>
                            <button class="btn btn-secondary" id="syncRestoreBtn" ${syncBusy ? 'disabled' : ''}>恢复自动同步记录</button>
                        </div>
                    ` : `
                        <label class="sync-field"><span class="settings-label">邮箱</span><input class="form-input" id="syncEmail" type="email" autocomplete="username" maxlength="254"></label>
                        <label class="sync-field"><span class="settings-label">密码</span><input class="form-input" id="syncPassword" type="password" autocomplete="current-password" minlength="${SYNC_PASSWORD_MIN_LENGTH}" maxlength="${SYNC_PASSWORD_MAX_LENGTH}" placeholder="${SYNC_PASSWORD_MIN_LENGTH}–${SYNC_PASSWORD_MAX_LENGTH} 个字符"></label>
                        <div class="sync-actions">
                            <button class="btn btn-primary" id="syncLoginBtn">登录</button>
                            <button class="btn btn-secondary" id="syncRegisterBtn">注册</button>
                        </div>
                        <div class="sync-status" id="syncStatusText"></div>
                    `}
                    ${syncStatus.phase === 'conflict' ? `
                        <div class="sync-conflict-panel" id="syncConflictPanel">
                            <strong>检测到多设备修改冲突</strong> ${info('conflictNote','冲突处理')}
                            ${note('conflictNote','可分别选择有冲突的内容，也可整体使用一端。未建立共同记录时请逐项核对。')}
                            ${mergePanel(syncStatus.conflict)}
                            <p class="sync-conflict-time">云端上次同步时间：${escHtml(remoteSyncTime)}</p>
                            <div class="sync-actions">
                                <button class="btn btn-secondary" id="syncUseRemoteBtn">使用云端</button>
                                <button class="btn btn-secondary" id="syncUseLocalBtn" ${syncUnavailable ? `disabled title="${syncUnavailableMessage}"` : ''}>使用本地</button>
                                <button class="btn btn-secondary" id="syncExportConflictBtn">导出双方 JSON</button>
                            </div>
                        </div>
                    ` : ''}
                </div>
            </div>

            <div class="settings-section">
                <h2 class="settings-section-title">数据管理 ${info('metadataNote','资料更新')}</h2>
                ${note('metadataNote','获取缺失始终检查全库；更新会重查所选范围。可离开设置，任务会在应用内继续。')}
                <div class="settings-row">
                    <span class="settings-label">导出数据</span>
                    <button class="btn btn-secondary" id="settingsExportBtn">选择导出</button>
                </div>
                <div class="settings-row">
                    <span class="settings-label">导入数据</span>
                    <button class="btn btn-secondary" id="settingsImportBtn">选择导入</button>
                </div>
                <div class="settings-row">
                    <span class="settings-label">一键获取所有番剧信息</span>
                    <button class="btn btn-secondary" id="getAnimeMetadataBtn" data-metadata-job="missing">获取缺失</button>
                </div>
                <div class="settings-row">
                    <span class="settings-label">更新番剧信息</span>
                    <button class="btn btn-secondary" id="refreshAnimeMetadataBtn" data-metadata-job="update">${state.settings.latestQuarterOnly ? '更新本季' : '更新全部'}</button>
                </div>
                <label class="settings-hint metadata-scope">
                    <input id="latestQuarterOnly" type="checkbox" ${state.settings.latestQuarterOnly ? 'checked' : ''}>
                    仅更新最新一个季度（${latest ? latest.label + ' · ' + latest.records.length + ' 部' : '暂无已分类番剧'}）
                </label>
                <p class="settings-hint" id="metadataProgress" role="status"></p>
                <div class="settings-row">
                    <span class="settings-label">清空所有番剧</span>
                    <button class="btn btn-danger-outline" id="clearAnimeListBtn" ${state.animeList.length ? '' : 'disabled'}>清空全部</button>
                </div>
                <details class="operation-backups">
                    <summary class="settings-section-title">自动备份（${backups.length}）</summary>
                    <div class="detail-help">备份规则 ${info('backupNote','自动备份')}</div>
                    ${note('backupNote','重要操作和日常同步各保留 3 份。导入、清空和云端覆盖前保存，可恢复进度、评分及感想。')}
                    ${renderBackupRows(backups)}
                </details>
            </div>

            <div class="settings-section">
                <h2 class="settings-section-title">关于 ${info('aboutNote','资料来源')}</h2>
                <div class="settings-row">
                    <span class="settings-label">版本</span>
                    <span>v${APP_VERSION}</span><button class="btn btn-secondary" id="checkUpdate">检查更新</button>
                </div>
                <p class="settings-order-help" id="aboutNote" hidden>别名与条目映射：<a href="https://github.com/bangumi-data/bangumi-data" target="_blank" rel="noopener noreferrer">bangumi-data</a>（CC BY 4.0）</p>
                <div class="settings-hint" id="releaseHint">
                </div>
            </div>
            <div class="settings-section">
                <div class="settings-row">
                    <span class="settings-label">使用说明</span>
                    <button class="btn btn-secondary" id="openUserGuideBtn">查看说明</button>
                </div>
            </div>
        </div>
    `;
}
function mergePanel(conflict) {
    try {
        const plan = conflictPreview(conflict);
        return `<details open><summary>差异 ${plan.differences.length} 项 · 需选择 ${plan.unresolved} 项</summary>
            <div class="merge-items">${plan.differences.map(d=>`<div class="merge-row">
                <strong>${escHtml(d.title)} · ${escHtml(d.field)}</strong>
                <p>本地：${escHtml(summarize(d.left))}</p><p>云端：${escHtml(summarize(d.right))}</p>
                ${d.auto ? (d.auto === 'local'?'自动保留本地':'自动保留云端') : `<select class="form-input" data-merge="${d.key}"><option value="">请选择</option><option value="local">保留本地</option><option value="remote">保留云端</option></select>`}
            </div>`).join('')}</div>
            <button id="applyMerge" class="btn btn-primary">确认合并</button></details>`;
    } catch (error) { return escHtml(error.message); }
}
