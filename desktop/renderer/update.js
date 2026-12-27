'use strict';

/**
 * 更新弹窗交互逻辑（运行在隔离的沙箱渲染进程中，只通过 piilUpdate API 与主进程通信）
 * - force_update === false：立即更新 / 暂不更新（关闭弹窗，正常进入）
 * - force_update === true ：立即更新 / 退出应用（不可关闭、ESC 与遮罩无效）
 */

(function () {
  const api = window.piilUpdate;

  const els = {
    versionName: document.getElementById('versionName'),
    currentVersion: document.getElementById('currentVersion'),
    latestVersion: document.getElementById('latestVersion'),
    changelog: document.getElementById('changelog'),
    forceBanner: document.getElementById('forceBanner'),
    hint: document.getElementById('hint'),
    laterBtn: document.getElementById('laterBtn'),
    updateBtn: document.getElementById('updateBtn'),
  };

  let info = null;

  function splitChangelogLine(line) {
    const match = line.match(/^(\d+\s*[.、)）]|[-*•])\s*(.+)$/);
    if (match) {
      const index = match[1].replace(/[、)）]/g, '.').replace(/^([-*•])$/, '•');
      return { index, text: match[2] };
    }
    return { index: '', text: line };
  }

  function renderChangelog(changelog) {
    els.changelog.replaceChildren();
    const lines = String(changelog || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'changelog-empty';
      empty.textContent = '本次更新暂无详细说明。';
      els.changelog.appendChild(empty);
      return;
    }

    for (const line of lines) {
      const { index, text } = splitChangelogLine(line);
      const row = document.createElement('div');
      row.className = 'changelog-line';

      if (index) {
        const indexEl = document.createElement('span');
        indexEl.className = 'changelog-index';
        indexEl.textContent = index;
        row.appendChild(indexEl);
      }

      const textEl = document.createElement('span');
      textEl.className = 'changelog-text';
      textEl.textContent = text;
      row.appendChild(textEl);
      els.changelog.appendChild(row);
    }
  }

  function setHint(text, type) {
    els.hint.textContent = text;
    els.hint.classList.toggle('hint-success', type === 'success');
    els.hint.classList.toggle('hint-error', type === 'error');
  }

  async function handleUpdateClick() {
    els.updateBtn.disabled = true;
    try {
      const result = await api.openDownload();
      if (result && result.ok) {
        els.updateBtn.textContent = '重新打开下载页';
        if (info && info.forceUpdate) {
          setHint('已在系统浏览器打开下载页面。安装完成后请重新安装并启动新版本。', 'success');
        } else {
          setHint('已在系统浏览器打开下载页面。安装完成后请重新启动 Piil。', 'success');
        }
      } else {
        setHint('无法打开下载页面，请手动访问 https://www.pinkoc.top 下载最新版本。', 'error');
      }
    } catch (err) {
      setHint('打开下载页面时出现问题，请稍后重试或访问 https://www.pinkoc.top。', 'error');
    } finally {
      els.updateBtn.disabled = false;
    }
  }

  function handleLaterClick() {
    if (info && info.forceUpdate) {
      api.quit();
    } else {
      api.later();
    }
  }

  async function init() {
    if (!api) {
      setHint('请在 Piil 客户端内使用更新弹窗。', 'error');
      els.updateBtn.disabled = true;
      els.laterBtn.disabled = true;
      return;
    }

    try {
      info = await api.getInfo();
    } catch (err) {
      info = null;
    }

    if (!info) {
      setHint('未获取到更新信息。', 'error');
      els.updateBtn.disabled = true;
      els.laterBtn.disabled = true;
      return;
    }

    const force = info.forceUpdate === true;
    document.body.classList.toggle('is-force', force);

    els.versionName.textContent = info.versionName || `Piil ${info.version}`;
    els.currentVersion.textContent = `v${info.currentVersion}`;
    els.latestVersion.textContent = `v${info.version}`;
    renderChangelog(info.changelog);

    els.forceBanner.hidden = !force;
    els.laterBtn.textContent = force ? '退出应用' : '暂不更新';
    els.updateBtn.textContent = '立即更新';
    setHint(
      force
        ? '必须完成更新后才能继续使用，点击“立即更新”将在系统浏览器中打开下载页面。'
        : '下载完成后请重新安装并启动新版本。',
      ''
    );

    // 强制更新：右上角无关区域一律不响应关闭；ESC 由主进程拦截
    document.addEventListener('keydown', (event) => {
      if (!force && event.key === 'Escape') {
        event.preventDefault();
        handleLaterClick();
      }
    });
  }

  els.updateBtn.addEventListener('click', handleUpdateClick);
  els.laterBtn.addEventListener('click', handleLaterClick);

  init();
})();
