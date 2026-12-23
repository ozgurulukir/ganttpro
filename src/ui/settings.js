/* Settings panel, zoom, stats, dark mode, baseline, versions. */
import { D } from '../render/deps.js';
import { esc } from '../core/format.js';
import { openOverlay, closeOverlay } from './overlay.js';
import { t } from '../i18n/index.js';
import { logAudit, renderAuditLog } from '../data/audit.js';

export function onSettingBarDatesChange() {
  const { setShowBarDates, render } = D;
  setShowBarDates(document.getElementById('settingBarDates').checked);
  render();
}

export function onSettingBaselineChange() {
  const { setShowBaseline, render } = D;
  setShowBaseline(document.getElementById('settingBaseline').checked);
  render();
}

// 設定基準線：快照所有任務目前的日期，之後排程變動時可比對偏差
export function setBaseline() {
  const {
    tasks,
    curProj,
    isReadOnly,
    TODAY_STR,
    showStatus,
    render,
    saveToLS,
    saveToCloud,
    currentUser
  } = D;
  const p = curProj();
  if (!p || isReadOnly) return;
  const dates = {};
  tasks.forEach(t => {
    if (t.type === 'task' && t.start && t.end) dates[t.id] = { s: t.start, e: t.end };
    else if (t.type === 'milestone' && t.date) dates[t.id] = { d: t.date };
  });
  p.baseline = { setAt: TODAY_STR, dates };
  showStatus(t('settings.baselineSet', { date: TODAY_STR }));
  render();
  D.persist();
}

export function toggleSettings() {
  const panel = document.getElementById('settingsPanel');
  const btn = document.getElementById('settingsBtn');
  const isOpen = panel.classList.toggle('open');
  if (btn) btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

export function toggleExportMenu() {
  const panel = document.getElementById('exportPanel');
  const btn = document.getElementById('exportToggleBtn');
  const isOpen = panel.classList.toggle('open');
  if (btn) btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

export function closeExportMenu() {
  closeOverlay('exportPanel');
  const btn = document.getElementById('exportToggleBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

// Click-outside listeners (module-load wiring)
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const w = document.getElementById('exportWrap');
    if (w && !w.contains(e.target)) closeExportMenu();
  });
}

export function closeSettings() {
  closeOverlay('settingsPanel');
  const btn = document.getElementById('settingsBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const wrap = document.getElementById('settingsWrap');
    if (wrap && !wrap.contains(e.target)) closeSettings();
  });
}

export function applyZoom(factor) {
  const {
    CHART_START,
    PPD,
    PPDS,
    dateToX,
    toStr,
    parseDate,
    formatDate,
    updateChartStart,
    render
  } = D;
  const cs = document.getElementById('chartScroll');
  // Anchor: keep the left-edge calendar date fixed so content doesn't jump off-screen
  const anchorDate = formatDate(parseDate(toStr(CHART_START)) + Math.round(cs.scrollLeft / PPD));
  D.setPPD(Math.max(2, Math.min(80, Math.round(PPD * factor))));
  document.querySelectorAll('#viewBtns .btn').forEach(b => {
    const active = PPDS[b.dataset.v] === D.PPD;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  updateChartStart(); // recompute CHART_START padding for new PPD
  render();
  requestAnimationFrame(() => {
    cs.scrollLeft = Math.max(0, dateToX(anchorDate));
  });
}
export function zoomIn() {
  applyZoom(1.4);
}
export function zoomOut() {
  applyZoom(1 / 1.4);
}

export function fitToFrame() {
  const { CHART_END, CHART_START, PPDS, updateChartStart, render } = D;
  const cs = document.getElementById('chartScroll');
  const viewW = cs.clientWidth - 4;
  const totalDays = (CHART_END - CHART_START) / 86400000 + 1;
  D.setPPD(Math.max(2, Math.min(80, viewW / totalDays)));
  document.querySelectorAll('#viewBtns .btn').forEach(b => {
    const active = PPDS[b.dataset.v] === D.PPD;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  updateChartStart();
  render();
  requestAnimationFrame(() => {
    cs.scrollLeft = 0;
  });
}

export function scrollToToday() {
  const { dateToX, TODAY_STR } = D;
  const cs = document.getElementById('chartScroll');
  const x = Math.max(0, dateToX(TODAY_STR) - cs.clientWidth / 3);
  cs.scrollTo({ left: x, behavior: 'smooth' });
}

export function updateStats() {
  const { tasks } = D;
  const t = tasks.filter(x => x.type === 'task');
  const m = tasks.filter(x => x.type === 'milestone');
  document.getElementById('sDone').textContent = t.filter(x => x.done).length;
  document.getElementById('sPending').textContent = t.filter(x => !x.done).length;
  document.getElementById('sMilestone').textContent = m.length;
}

export function updateDarkBtnUI(isDark) {
  const darkBtn = document.getElementById('darkBtn');
  if (!darkBtn) return;
  darkBtn.textContent = isDark ? '☀️' : '🌙';
  const label = isDark ? t('toolbar.lightMode') : t('toolbar.darkMode');
  darkBtn.title = label;
  if (darkBtn.setAttribute) darkBtn.setAttribute('aria-label', label);
}

export function toggleDark() {
  const { setIsDark } = D;
  const newDark = !D.isDark;
  setIsDark(newDark);
  document.body.classList.toggle('dark', newDark);
  updateDarkBtnUI(newDark);
}

export function curVersions() {
  const { curProj } = D;
  const p = curProj();
  if (!p.versions) p.versions = [];
  return p.versions;
}

export function openVersionPanel() {
  openOverlay('verPanel', 'verBackdrop');
  renderVersionList();
  setupVerTabs();
  setTimeout(() => document.getElementById('verNameInput').focus(), 200);
}

function setupVerTabs() {
  const tabs = document.querySelectorAll('#verTabs .ver-tab');
  const verList = document.getElementById('verList');
  const verCreate = document.querySelector('.ver-create');
  const auditContent = document.getElementById('auditContent');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      if (tab.dataset.tab === 'audit') {
        verList.style.display = 'none';
        if (verCreate) verCreate.style.display = 'none';
        auditContent.style.display = 'block';
        renderAuditLog(auditContent);
      } else {
        verList.style.display = '';
        if (verCreate) verCreate.style.display = '';
        auditContent.style.display = 'none';
      }
    });
  });
}

export function closeVersionPanel() {
  closeOverlay('verPanel', 'verBackdrop');
}

export function createVersion() {
  const { tasks, render, showStatus } = D;
  const inp = document.getElementById('verNameInput');
  const name = inp.value.trim();
  if (!name) {
    inp.focus();
    return;
  }
  const v = {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    name,
    createdAt: new Date().toISOString(),
    taskCount: tasks.filter(t => t.type === 'task').length,
    snapshot: JSON.parse(JSON.stringify(tasks))
  };
  curVersions().unshift(v);
  inp.value = '';
  renderVersionList();
  render();
  D.persist();
  logAudit('versionCreated', name);
  showStatus(t('settings.versionCreated', { name }));
}

// Version IDs may be UUID strings (new versions) or legacy numbers; normalize
// to string so DOM dataset strings and persisted numeric IDs both match.
const sameVersionId = (a, b) => String(a) === String(b);

export function restoreVersion(vId) {
  const { loadTasksFromSnapshot, render, showStatus } = D;
  const v = curVersions().find(v => sameVersionId(v.id, vId));
  if (!v) return;
  if (!confirm(t('settings.restoreConfirm', { name: v.name }))) return;
  loadTasksFromSnapshot(v.snapshot);
  render();
  D.persist();
  logAudit('versionRestored', v.name);
  closeVersionPanel();
  showStatus(t('settings.restored', { name: v.name }));
}

export function deleteVersion(vId) {
  const { curProj, render } = D;
  const vs = curVersions();
  const v = vs.find(v => sameVersionId(v.id, vId));
  if (!v) return;
  if (!confirm(t('settings.deleteVersionConfirm', { name: v.name }))) return;
  // Mutate in place so any reference to the versions array stays in sync.
  vs.splice(0, vs.length, ...vs.filter(v => !sameVersionId(v.id, vId)));
  renderVersionList();
  render();
  D.persist();
}

export function renderVersionList() {
  const el = document.getElementById('verList');
  const vs = curVersions();
  if (vs.length === 0) {
    el.innerHTML = `<div class="ver-empty">${t('settings.noVersions')}</div>`;
    return;
  }
  el.innerHTML = '';
  vs.forEach(v => {
    const d = new Date(v.createdAt);
    const dateStr = d.toLocaleString('en-US', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    const item = document.createElement('div');
    item.className = 'ver-item';
    item.innerHTML = `
      <div class="ver-item-name">${esc(v.name)}</div>
      <div class="ver-item-meta">${esc(dateStr)} · ${esc(v.taskCount)} ${esc(t('settings.tasksUnit'))}</div>
      <div class="ver-item-actions">
        <button class="ver-btn ver-btn-restore" data-action="restore-version" data-id="${esc(v.id)}">${esc(t('settings.restore'))}</button>
        <button class="ver-btn ver-btn-del" data-action="delete-version" data-id="${esc(v.id)}">${esc(t('settings.delete'))}</button>
      </div>
    `;
    el.appendChild(item);
  });
}
