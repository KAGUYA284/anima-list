// ============================================================
// 事件处理 · 设置页 - Anime Tracker
// ============================================================

import { clearAnimeList, restoreLocalBackup, setState, state, updateSettings } from '../store.js';
import { SYNC_PASSWORD_MAX_LENGTH, SYNC_PASSWORD_MIN_LENGTH } from '../constants.js';
import { showToast } from '../utils.js';
import { readOperationBackup, loadManualBackups } from '../backups.js';
import { resolveMerge } from '../sync-service.js';
import { compareLibraries } from '../sync-merge.js';
import { checkRelease } from '../updates.js';
import { doExportFile, buildExportFilter } from './io.js';
import { shouldRenderSyncConflictPanel } from '../sync-core.js';
import { metadataStatus, startMetadataJob } from '../metadata-job.js';
import { openUserGuide } from '../user-guide.js';
import {
    getStoredUser, manualBusy, saveManualArchive, restoreManualArchive,
    getSyncStatus, initializeCloud, login, logout, register, resolveConflict, restoreFromCloud, syncNow,
} from '../sync-service.js';

import { renderBackupRows, renderOrderRows } from '../renderer/settings.js';
import { detailOrder } from '../detail-order.js';

/** 绑定设置页事件 */
export function attachSettingsEvents() {
    const rows = document.getElementById('detailOrder');
    const saveOrder = order => {
        updateSettings({ detailOrder: order }, { render: false });
        rows.innerHTML = renderOrderRows();
    };
    rows.onclick = e => {
        const button = e.target.closest('[data-move]');
        if (!button || button.disabled) return;
        const order = detailOrder(state.settings.detailOrder);
        const i = order.indexOf(button.closest('li').dataset.section);
        const j = i + Number(button.dataset.move);
        [order[i], order[j]] = [order[j], order[i]];
        saveOrder(order);
        const moved = rows.children[j];
        const next = moved.querySelector('[data-move="' + button.dataset.move + '"]');
        (next.disabled ? moved.querySelector('button:enabled') : next).focus();
    };
    document.getElementById('resetDetailOrder').onclick = () => saveOrder(detailOrder());
    document.querySelectorAll('[data-home]').forEach(el => el.onclick = () => updateSettings({homePage:el.dataset.home}));
    document.getElementById('checkUpdate').onclick = () => checkRelease(document.getElementById('releaseHint'));
    const alerts = document.getElementById('desktopAlerts');
    if (alerts) alerts.onclick = async () => {
        if (!state.settings.desktopAlerts && (!window.Notification || await Notification.requestPermission() !== 'granted')) return showToast('请在系统设置中允许通知');
        updateSettings({desktopAlerts:!state.settings.desktopAlerts});
    };

    document.getElementById('applyMerge')?.addEventListener('click',async () => {
        const choices = [...document.querySelectorAll('[data-merge]')].map(el => [el.dataset.merge,el.value]);
        if (choices.some(([,v])=>!v)) return showToast('请先选完所有冲突项');
        try { await resolveMerge(Object.fromEntries(choices)); showToast('两端修改已合并'); }
        catch (error) { showToast(error.message); }
    });
    document.getElementById('openUserGuideBtn')?.addEventListener('click', () => openUserGuide());
    if (window.__animaSyncSettingsHandler) window.removeEventListener('sync-state-changed', window.__animaSyncSettingsHandler);
    window.__animaSyncSettingsHandler = event => {
        if (state.currentPage !== 'settings') return;
        const phase = event.detail?.phase || 'idle';
        if (phase === 'protected' || phase === 'conflict' || shouldRenderSyncConflictPanel(phase, document.getElementById('syncConflictPanel'))) {
            setState({});
            return;
        }
        const status = document.getElementById('syncStatusText');
        if (status) {
            status.textContent = event.detail?.message || '';
            status.className = `sync-status sync-status-${phase}`;
        }
        const busy = phase === 'syncing';
        updateManualControls();
        const initializeButton = document.getElementById('syncInitializeBtn');
        if (initializeButton) initializeButton.disabled = busy || !state.animeList.length;
        const restoreButton = document.getElementById('syncRestoreBtn');
        if (restoreButton) restoreButton.disabled = busy;
    };
    window.addEventListener('sync-state-changed', window.__animaSyncSettingsHandler);

    // 返回按钮
    document.getElementById('backFromSettings').addEventListener('click', () => {
        setState({ currentPage: 'list' });
    });

    // 列表样式切换
    document.querySelectorAll('.toggle-btn[data-style]').forEach(btn => {
        btn.addEventListener('click', () => {
            const style = btn.dataset.style;
            if (style !== state.settings.listStyle) {
                updateSettings({ listStyle: style });
            }
        });
    });

    // 深色模式切换
    document.querySelectorAll('.toggle-btn[data-dark]').forEach(btn => {
        btn.addEventListener('click', () => {
            const isDark = btn.dataset.dark === 'true';
            if (isDark !== state.settings.darkMode) {
                updateSettings({ darkMode: isDark });
            }
        });
    });

    // API 接口选择切换
    document.querySelectorAll('.toggle-btn[data-api]').forEach(btn => {
        btn.addEventListener('click', () => {
            const endpoint = btn.dataset.api;
            if (endpoint !== state.settings.apiEndpoint) {
                updateSettings({ apiEndpoint: endpoint });
            }
        });
    });

    document.querySelectorAll('.toggle-btn[data-list-order]').forEach(btn => {
        btn.addEventListener('click', () => {
            const listOrder = btn.dataset.listOrder === 'update' ? 'update' : 'time';
            if (listOrder !== state.settings.listOrder) updateSettings({ listOrder });
        });
    });
    document.querySelectorAll('.toggle-btn[data-update-order-start]').forEach(btn => {
        btn.addEventListener('click', () => {
            const updateOrderStart = btn.dataset.updateOrderStart === 'today' ? 'today' : 'yesterday';
            if (updateOrderStart !== state.settings.updateOrderStart) updateSettings({ updateOrderStart });
        });
    });
    document.getElementById('listOrderInfoBtn')?.addEventListener('click', event => {
        const help = document.getElementById('listOrderHelp');
        if (!help) return;
        help.hidden = !help.hidden;
        event.currentTarget.setAttribute('aria-expanded', String(!help.hidden));
    });

    document.querySelectorAll('.toggle-btn[data-anime-details]').forEach(btn => {
        btn.addEventListener('click', () => {
            const showAnimeDetails = btn.dataset.animeDetails === 'true';
            if (showAnimeDetails !== state.settings.showAnimeDetails) updateSettings({ showAnimeDetails });
        });
    });

    document.querySelectorAll('[data-startup-setting]').forEach(button => {
        button.addEventListener('click', () => {
            const key = button.dataset.startupSetting;
            if (key === 'startupToday' || key === 'startupYesterday') updateSettings({ [key]: button.dataset.enabled === 'true' });
        });
    });
    document.querySelector('.settings-page').addEventListener('click',event => {
        const button = event.target.closest('[data-restore-backup],[data-download-backup]');
        if (!button) return;
        const owner = getStoredUser()?.id;
        const id = button.dataset.restoreBackup || button.dataset.downloadBackup;
        const records = readOperationBackup(id, owner);
        if (!records) return showToast('存档已更新，请重新进入设置');
        if (button.dataset.downloadBackup) return void doExportFile(records);
        const preview = compareLibraries(null,state.animeList,records).differences;
        const changes = preview.slice(0,10).map(d => d.title + ' · ' + (d.field === '单端记录' ? (d.left ? '移除' : '新增') : d.field));
        if (!confirm('恢复后共 ' + records.length + ' 部，差异 ' + preview.length + ' 项。将保存恢复前备份，确定替换吗？\n' + changes.join('\n'))) return;
        if (restoreLocalBackup(id,owner)) showToast('已恢复存档');
        else showToast('存档恢复失败，当前数据已保留');
    });

    // 导出按钮
    const settingsExportBtn = document.getElementById('settingsExportBtn');
    const exportFilterModal = document.getElementById('exportFilterModal');
    if (settingsExportBtn && exportFilterModal) {
        settingsExportBtn.addEventListener('click', () => {
            buildExportFilter();
            exportFilterModal.style.display = 'block';
        });
    }

    // 导入按钮 — 触发文件选择
    const settingsImportBtn = document.getElementById('settingsImportBtn');
    const fileInput = document.getElementById('importFileInput');
    if (settingsImportBtn && fileInput) {
        settingsImportBtn.addEventListener('click', () => {
            // 先显示导入方式选择
            const pasteModal = document.getElementById('pasteModal');
            if (pasteModal) {
                document.getElementById('importSelectView').style.display = 'block';
                document.getElementById('importPasteView').style.display = 'none';
                document.getElementById('importSelectActions').style.display = 'block';
                pasteModal.style.display = 'block';
            }
        });
    }

    const scope = document.getElementById('latestQuarterOnly');
    scope.onchange = () => {
        updateSettings({latestQuarterOnly:scope.checked}, {render:false});
        document.getElementById('refreshAnimeMetadataBtn').textContent = scope.checked ? '更新本季' : '更新全部';
    };
    if (window.__animaMetadataHandler) window.removeEventListener('metadata-progress',window.__animaMetadataHandler);
    window.__animaMetadataHandler = () => {
        const progress = document.getElementById('metadataProgress');
        if (!progress) return;
        const {busy,text} = metadataStatus();
        progress.textContent = text;
        scope.disabled = busy;
        document.querySelectorAll('[data-metadata-job]').forEach(btn => { btn.disabled = busy || !state.animeList.length; });
    };
    window.addEventListener('metadata-progress',window.__animaMetadataHandler);
    window.__animaMetadataHandler();
    document.querySelectorAll('[data-metadata-job]').forEach(button => {
        button.onclick = () => startMetadataJob(button.dataset.metadataJob).then(message => showToast(message));
    });

    document.getElementById('clearAnimeListBtn')?.addEventListener('click', () => {
        if (!state.animeList.length) return;
        if (!confirm(`确定要清空全部 ${state.animeList.length} 部番剧吗？清空前会自动备份，可在数据管理中恢复。`)) return;
        if (clearAnimeList()) showToast('已清空所有番剧');
    });

    const credentials = () => ({
        email: document.getElementById('syncEmail')?.value.trim() || '',
        password: document.getElementById('syncPassword')?.value || '',
    });
    document.getElementById('syncRegisterBtn')?.addEventListener('click', async event => {
        const button = event.currentTarget;
        const { email, password } = credentials();
        if (password.length < SYNC_PASSWORD_MIN_LENGTH || password.length > SYNC_PASSWORD_MAX_LENGTH) {
            showToast(`密码必须为 ${SYNC_PASSWORD_MIN_LENGTH}–${SYNC_PASSWORD_MAX_LENGTH} 个字符`);
            return;
        }
        button.disabled = true;
        try { await register(email, password); showToast('注册成功，请使用该账号登录'); }
        catch (error) { showToast(error.message); }
        finally { if (document.contains(button)) button.disabled = false; }
    });
    document.getElementById('syncLoginBtn')?.addEventListener('click', async event => {
        const button = event.currentTarget;
        const { email, password } = credentials();
        button.disabled = true;
        try { await login(email, password); setState({}); setTimeout(() => syncNow().catch(() => {}), 0); }
        catch (error) { showToast(error.message); if (document.contains(button)) button.disabled = false; }
    });
    document.getElementById('syncLogoutBtn')?.addEventListener('click', async () => {
        await logout();
        setState({});
    });
    function updateManualControls() {
        const saving = manualBusy();
        const busy = saving || getSyncStatus().phase === 'syncing';
        for (const id of ['syncNowBtn','manualRestoreBtn','syncLogoutBtn']) {
            const control = document.getElementById(id);
            if (control) control.disabled = id === 'syncLogoutBtn' ? saving : busy || (id === 'syncNowBtn' && !state.animeList.length);
        }
    }
    async function manualAction(restore) {
        const describe = remote => new Date(remote.serverUpdatedAt).toLocaleString('zh-CN') + ' · ' + remote.snapshot.records.length + ' 部';
        const status = document.getElementById('manualStatus');
        status.textContent = restore ? '正在读取云端手动存档…' : '正在保存手动存档…';
        let message;
        try {
            const action = restore
                ? restoreManualArchive(remote => confirm(`恢复手动存档（${describe(remote)}）？当前记录会先备份，恢复结果将参与自动同步。`))
                : saveManualArchive(remote => confirm(`本机手动存档已保存。是否替换云端手动存档（${describe(remote)}）？取消会保留原云端存档。`));
            updateManualControls();
            const result = await action;
            message = restore ? (result ? '已恢复云端手动存档' : '已取消恢复') : result.message;
        } catch (error) { message = error.message; }
        updateManualControls();
        const rows = document.getElementById('manualBackups');
        if (rows) rows.innerHTML = renderBackupRows(loadManualBackups(getStoredUser()?.id), true);
        const note = document.getElementById('manualStatus');
        if (note) note.textContent = message;
        showToast(message, {duration:4000});
    }
    document.getElementById('syncNowBtn')?.addEventListener('click', () => manualAction(false));
    document.getElementById('manualRestoreBtn')?.addEventListener('click', () => manualAction(true));
    document.getElementById('syncInitializeBtn')?.addEventListener('click', async event => {
        if (!confirm(`将当前 ${state.animeList.length} 部番剧上传到空白云端，确定初始化吗？云端已有记录时会停止。`)) return;
        const button = event.currentTarget;
        button.disabled = true;
        try { await initializeCloud(); showToast('云端初始化完成'); setState({}); }
        catch (error) { showToast(error.message); }
        finally { if (document.contains(button)) button.disabled = false; }
    });
    document.getElementById('syncRestoreBtn')?.addEventListener('click', async event => {
        const message = state.animeList.length ? '从云端恢复会替换本地列表，当前记录将先自动备份，确定继续吗？' : '确定从云端恢复番剧列表到当前设备吗？';
        if (!confirm(message)) return;
        const button = event.currentTarget;
        button.disabled = true;
        try { await restoreFromCloud(); showToast('已从云端恢复'); setState({}); }
        catch (error) { showToast(error.message); }
        finally { if (document.contains(button)) button.disabled = false; }
    });
    document.getElementById('syncUseRemoteBtn')?.addEventListener('click', async () => {
        if (!confirm('使用云端数据将替换当前设备的本地番剧列表，确定继续吗？')) return;
        try { await resolveConflict('remote'); showToast('已使用云端数据'); }
        catch (error) { showToast(error.message); }
    });
    document.getElementById('syncUseLocalBtn')?.addEventListener('click', async () => {
        if (!state.animeList.length) { showToast('本地番剧列表为空，不能覆盖云端数据'); return; }
        if (!confirm('确定使用当前设备的数据覆盖最新云端快照吗？')) return;
        try { await resolveConflict('local'); showToast('已使用本地数据覆盖云端'); }
        catch (error) { showToast(error.message); }
    });
    document.getElementById('syncExportConflictBtn')?.addEventListener('click', () => {
        const conflict = getSyncStatus().conflict;
        if (!conflict) return;
        const textarea = document.getElementById('exportResultTextarea');
        const modal = document.getElementById('exportResultModal');
        if (textarea && modal) {
            textarea.value = JSON.stringify({ exportedAt: new Date().toISOString(), local: conflict.localSnapshot, remote: conflict.remote }, null, 2);
            modal.style.display = 'block';
            showToast('已生成双方 JSON；可复制后取消同步');
        }
    });
}
