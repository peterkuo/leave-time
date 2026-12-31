'use strict';

const el = id => document.getElementById(id);
const LANG_KEY = 'leave-time.language';
const STATE_KEY = 'leave-time.state.v1';
const SCHEMA_VERSION = 1;

const languageSelect = el('language');
const helpDialog = el('helpDialog');
const toastEl = el('toast');
const toastTextEl = el('toastText');
const toastUndoBtn = el('toastUndo');
const timelineList = el('timelineList');

let toastTimer = 0;
let undoHandler = null;
let countdownActive = false;
let countdownTimer = 0;
let countdownMode = 'plan'; // 'plan' | 'sim'
let countdownPaused = false;
let simStartedAt = 0;
let simPausedAccumMs = 0;
let simPauseStartMs = 0;
let simOffsetSec = 0;
let soundEnabled = true;
let lastChimeKey = '';
let audioCtx = null;
let draggedIndex = -1;
let pendingSharedPlan = null;
let customStageCounter = 1;

// Global error escape hatch so users never hit a dead screen.
function showErrorEscape() {
  const banner = el('errorFallback');
  if (banner) banner.hidden = false;
}
window.addEventListener('error', showErrorEscape);
window.addEventListener('unhandledrejection', showErrorEscape);

let langChoice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try {
  langChoice ||= matchLanguage(localStorage.getItem(LANG_KEY));
} catch {}

function currentLang() {
  return langChoice || detectLanguage(navigator.languages, navigator.language);
}

function t(key, vars) {
  const dict = messages[currentLang()] || messages.en;
  let str = Object.hasOwn(dict, key) ? dict[key] : (messages.en[key] ?? key);
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll('{' + k + '}', String(v));
    }
  }
  return str;
}

function showToast(message, options = {}) {
  if (!toastEl || !toastTextEl) return;
  clearTimeout(toastTimer);
  toastTextEl.textContent = String(message ?? '');
  if (typeof options.onUndo === 'function' && toastUndoBtn) {
    undoHandler = options.onUndo;
    toastUndoBtn.hidden = false;
    toastUndoBtn.textContent = t('undo');
  } else if (toastUndoBtn) {
    undoHandler = null;
    toastUndoBtn.hidden = true;
  }
  if (typeof toastEl.showPopover === 'function') {
    try { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch {}
    try { toastEl.showPopover(); } catch {}
  }
  toastEl.classList.add('show');
  const duration = typeof options.durationMs === 'number'
    ? options.durationMs
    : (undoHandler ? 4500 : 1800);
  toastTimer = setTimeout(hideToast, duration);
}

function hideToast() {
  clearTimeout(toastTimer);
  toastEl?.classList.remove('show');
  if (toastEl && typeof toastEl.hidePopover === 'function') {
    try { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch {}
  }
  if (toastUndoBtn) toastUndoBtn.hidden = true;
  undoHandler = null;
}

toastUndoBtn.onclick = () => {
  const fn = undoHandler;
  hideToast();
  if (fn) fn();
};

function clonePreset(presetId) {
  const preset = PRESET_TEMPLATES[presetId] || PRESET_TEMPLATES.work;
  return {
    schemaVersion: SCHEMA_VERSION,
    preset: preset.id,
    arrival: preset.arrival,
    dayMode: 'auto',
    sound: true,
    stages: preset.stages.map(s => ({ ...s, customLabel: '' }))
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return clonePreset('work');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return clonePreset('work');
    const arrival = typeof parsed.arrival === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(parsed.arrival)
      ? parsed.arrival
      : '09:00';
    const dayMode = ['auto', 'today', 'tomorrow'].includes(parsed.dayMode) ? parsed.dayMode : 'auto';
    const preset = typeof parsed.preset === 'string' && PRESET_TEMPLATES[parsed.preset] ? parsed.preset : '';
    const stages = Array.isArray(parsed.stages) && parsed.stages.length > 0
      ? parsed.stages.slice(0, MAX_STAGES).map((s, i) => ({
          id: typeof s?.id === 'string' ? s.id.slice(0, 32) : 's' + (i + 1),
          labelKey: typeof s?.labelKey === 'string' ? s.labelKey : '',
          customLabel: typeof s?.customLabel === 'string' ? s.customLabel.slice(0, 48) : '',
          minutes: clampMinutes(s?.minutes),
          kind: s?.kind === 'transit' || s?.kind === 'buffer' ? s.kind : 'home'
        }))
      : clonePreset('work').stages;
    return {
      schemaVersion: SCHEMA_VERSION,
      preset,
      arrival,
      dayMode,
      sound: parsed.sound !== false,
      stages
    };
  } catch {
    return clonePreset('work');
  }
}

let state = loadState();
soundEnabled = state.sound !== false;
let isPreviewingShared = false;
let savedBeforePreview = null;

function saveState() {
  if (isPreviewingShared) return;
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      preset: state.preset,
      arrival: state.arrival,
      dayMode: state.dayMode,
      sound: soundEnabled,
      stages: state.stages
    }));
  } catch {}
}

function getStageLabel(stage) {
  if (stage.customLabel) return stage.customLabel;
  if (stage.labelKey && Object.hasOwn(messages.en, stage.labelKey)) return t(stage.labelKey);
  return t('stageNewDefault');
}

function formatDurationShort(totalSeconds) {
  const sec = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function formatDiffMinutes(mins) {
  const abs = Math.abs(Math.round(mins));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function formatDateLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function kindLabel(kind) {
  if (kind === 'transit') return t('kindTransit');
  if (kind === 'buffer') return t('kindBuffer');
  return t('kindHome');
}

function nextKind(kind) {
  if (kind === 'home') return 'transit';
  if (kind === 'transit') return 'buffer';
  return 'home';
}

function updateVersionAndLinks() {
  const code = currentLang();
  const beta = messages[code]?.betaBadge || 'Beta';
  el('version').textContent = `${RELEASE} · ${beta}`;
  const fb = el('feedback');
  if (fb) {
    const params = new URLSearchParams({ app: 'leave-time', v: RELEASE, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }
  const other = el('otherApps');
  if (other) {
    other.setAttribute('aria-label', t('otherAppsAria'));
  }
}

function populateLanguages() {
  languageSelect.replaceChildren();
  languageSelect.add(new Option('', 'auto'));
  for (const [code, dict] of Object.entries(messages)) {
    languageSelect.add(new Option(dict.name, code));
  }
}

function translateStatic() {
  const code = currentLang();
  const dict = messages[code] || messages.en;
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = dict.appName;
  if (languageSelect.options[0]) languageSelect.options[0].textContent = dict.auto;
  languageSelect.value = langChoice || 'auto';
  for (const id of ['language', 'help', 'close']) {
    const node = el(id);
    if (node) node.setAttribute('aria-label', dict[id]);
  }
  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (Object.hasOwn(dict, key)) node.textContent = dict[key];
  }
  updateVersionAndLinks();
}

function updateDayButtons() {
  for (const btn of document.querySelectorAll('.seg-btn')) {
    const active = btn.dataset.day === state.dayMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function updatePresetButtons() {
  for (const btn of document.querySelectorAll('.preset-btn')) {
    const active = !isPreviewingShared && btn.dataset.preset === state.preset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function renderSummary(schedule) {
  el('arrivalInput').value = schedule.arrivalClock;
  el('leaveClock').textContent = schedule.leave.clock;
  el('wakeClock').textContent = schedule.wake.clock;

  const leaveDayTag = el('leaveDayTag');
  if (schedule.leave.dayOffset < 0) {
    leaveDayTag.textContent = t('prevDay');
    leaveDayTag.hidden = false;
  } else {
    leaveDayTag.hidden = true;
  }

  const wakeDayTag = el('wakeDayTag');
  if (schedule.wake.dayOffset < 0) {
    wakeDayTag.textContent = t('prevDay');
    wakeDayTag.hidden = false;
  } else {
    wakeDayTag.hidden = true;
  }

  const now = new Date();
  const arrivalDate = resolveArrivalDate(schedule.arrivalClock, state.dayMode, now);
  el('icsDateHint').textContent = t('icsDateLabel', { date: formatDateLocal(arrivalDate) });

  const wakeDate = new Date(arrivalDate.getTime() + (schedule.wakeTotal - schedule.arrivalTotal) * 60000);
  const leaveDate = new Date(arrivalDate.getTime() + (schedule.leaveTotal - schedule.arrivalTotal) * 60000);

  const statusNote = el('statusNote');
  const diffWake = (wakeDate.getTime() - now.getTime()) / 60000;
  const diffLeave = (leaveDate.getTime() - now.getTime()) / 60000;
  const diffArrive = (arrivalDate.getTime() - now.getTime()) / 60000;
  statusNote.classList.remove('warn');

  if (diffWake >= 1) {
    statusNote.textContent = t('countdownToWake', { time: formatDiffMinutes(diffWake) });
  } else if (diffLeave >= 1) {
    statusNote.textContent = t('pastWakeWarning', { time: formatDiffMinutes(diffLeave) });
    statusNote.classList.add('warn');
  } else if (diffArrive >= 1) {
    statusNote.textContent = t('pastLeaveWarning');
    statusNote.classList.add('warn');
  } else {
    statusNote.textContent = t('countdownToArrive', { time: formatDiffMinutes(Math.max(0, diffArrive)) });
  }

  el('totalNote').textContent = t('totalSummary', {
    total: schedule.totalMinutes,
    home: schedule.homeMinutes,
    out: schedule.transitMinutes
  });
  el('totalChip').textContent = t('totalChip', { n: schedule.totalMinutes });
}

function makeSvgIcon(pathMarkup, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = pathMarkup;
  return svg;
}

function createMarkerRow(label, clock, isArrive = false) {
  const li = document.createElement('li');
  li.className = 'timeline-marker' + (isArrive ? ' arrive' : '');
  const span = document.createElement('span');
  span.textContent = `${label} · ${clock}`;
  li.append(span);
  return li;
}

function reorderStages(fromIdx, toIdx) {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= state.stages.length || toIdx >= state.stages.length) return;
  const [moved] = state.stages.splice(fromIdx, 1);
  state.stages.splice(toIdx, 0, moved);
  state.preset = '';
  saveState();
  render();
}

function removeStage(idx) {
  if (state.stages.length <= 1) return;
  const removed = state.stages[idx];
  const label = getStageLabel(removed);
  const prevPreset = state.preset;
  state.stages.splice(idx, 1);
  state.preset = '';
  saveState();
  render();
  showToast(t('removedToast', { name: label }), {
    onUndo: () => {
      state.stages.splice(Math.min(idx, state.stages.length), 0, removed);
      state.preset = prevPreset;
      saveState();
      render();
    }
  });
}

function updateStageMinutes(idx, nextMinutes) {
  const stage = state.stages[idx];
  if (!stage) return;
  const clamped = clampMinutes(nextMinutes);
  stage.minutes = clamped;
  state.preset = '';
  saveState();
  // Lightweight update for slider drag smoothness without rebuilding inputs.
  const schedule = computeSchedule(state.arrival, state.stages);
  renderSummary(schedule);
  updatePresetButtons();
  const rows = timelineList.querySelectorAll('.stage-row');
  schedule.timeline.forEach((item, i) => {
    const row = rows[i];
    if (!row) return;
    const startEl = row.querySelector('.stage-start');
    const dayEl = row.querySelector('.stage-day');
    if (startEl) startEl.textContent = item.start.clock;
    if (dayEl) {
      dayEl.textContent = item.start.dayOffset < 0 ? t('prevDay') : '';
      dayEl.hidden = item.start.dayOffset >= 0;
    }
    if (i === idx) {
      const num = row.querySelector('.min-input');
      const slider = row.querySelector('.min-slider');
      if (num && document.activeElement !== num) num.value = String(clamped);
      if (slider && document.activeElement !== slider) slider.value = String(Math.min(180, clamped));
    }
  });
  const leaveMarker = timelineList.querySelector('.timeline-marker:not(.arrive) span');
  if (leaveMarker) leaveMarker.textContent = `${t('leaveMarker')} · ${schedule.leave.clock}`;
  const arriveMarker = timelineList.querySelector('.timeline-marker.arrive span');
  if (arriveMarker) arriveMarker.textContent = `${t('arriveMarker')} · ${schedule.arrival.clock}`;
}

function renderTimeline(schedule, activeStageIdx = -1) {
  timelineList.replaceChildren();
  const leaveIdx = schedule.leaveIndex;

  if (leaveIdx === 0 && schedule.timeline.length > 0) {
    timelineList.append(createMarkerRow(t('leaveMarker'), schedule.leave.clock, false));
  }

  schedule.timeline.forEach((item, idx) => {
    if (idx > 0 && idx === leaveIdx) {
      timelineList.append(createMarkerRow(t('leaveMarker'), schedule.leave.clock, false));
    }

    const li = document.createElement('li');
    li.className = 'stage-row' + (idx === activeStageIdx ? ' is-active' : '');
    li.dataset.kind = item.kind;
    li.dataset.index = String(idx);

    const timeCol = document.createElement('div');
    timeCol.className = 'stage-time-col';
    const startClock = document.createElement('span');
    startClock.className = 'stage-start';
    startClock.dir = 'ltr';
    startClock.textContent = item.start.clock;
    const dayEl = document.createElement('span');
    dayEl.className = 'stage-day';
    dayEl.textContent = item.start.dayOffset < 0 ? t('prevDay') : '';
    dayEl.hidden = item.start.dayOffset >= 0;
    timeCol.append(startClock, dayEl);

    const body = document.createElement('div');
    body.className = 'stage-body';

    const topRow = document.createElement('div');
    topRow.className = 'stage-top';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'stage-name-input';
    nameInput.value = getStageLabel(item);
    nameInput.maxLength = 48;
    nameInput.setAttribute('aria-label', t('stageNameAria'));
    nameInput.addEventListener('change', () => {
      const cleaned = nameInput.value.trim().slice(0, 48);
      state.stages[idx].customLabel = cleaned;
      if (cleaned) state.stages[idx].labelKey = '';
      state.preset = '';
      saveState();
      updatePresetButtons();
    });

    const kindBtn = document.createElement('button');
    kindBtn.type = 'button';
    kindBtn.className = 'kind-chip';
    kindBtn.textContent = kindLabel(item.kind);
    kindBtn.setAttribute('aria-label', t('kindToggleAria'));
    kindBtn.onclick = () => {
      state.stages[idx].kind = nextKind(state.stages[idx].kind);
      state.preset = '';
      saveState();
      render();
    };

    topRow.append(nameInput, kindBtn);

    const ctrlRow = document.createElement('div');
    ctrlRow.className = 'stage-controls';

    const stepGroup = document.createElement('div');
    stepGroup.className = 'step-group';

    const decBtn = document.createElement('button');
    decBtn.type = 'button';
    decBtn.className = 'step-btn';
    decBtn.dir = 'ltr';
    decBtn.textContent = '−5';
    decBtn.setAttribute('aria-label', t('dec5Aria'));
    decBtn.onclick = () => updateStageMinutes(idx, state.stages[idx].minutes - 5);

    const minInput = document.createElement('input');
    minInput.type = 'number';
    minInput.className = 'min-input';
    minInput.min = '0';
    minInput.max = String(MAX_STAGE_MINUTES);
    minInput.step = '1';
    minInput.value = String(item.minutes);
    minInput.setAttribute('aria-label', t('minutesAria'));
    minInput.addEventListener('input', () => {
      const val = Number(minInput.value);
      if (Number.isFinite(val)) updateStageMinutes(idx, val);
    });
    minInput.addEventListener('change', () => {
      minInput.value = String(state.stages[idx].minutes);
    });

    const unit = document.createElement('span');
    unit.className = 'min-unit';
    unit.textContent = t('unitMin');

    const incBtn = document.createElement('button');
    incBtn.type = 'button';
    incBtn.className = 'step-btn';
    incBtn.dir = 'ltr';
    incBtn.textContent = '+5';
    incBtn.setAttribute('aria-label', t('inc5Aria'));
    incBtn.onclick = () => updateStageMinutes(idx, state.stages[idx].minutes + 5);

    stepGroup.append(decBtn, minInput, unit, incBtn);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'min-slider';
    slider.min = '0';
    slider.max = String(Math.max(120, Math.min(240, item.minutes + 30)));
    slider.step = '5';
    slider.value = String(Math.min(240, item.minutes));
    slider.setAttribute('aria-label', t('minutesAria'));
    slider.addEventListener('input', () => {
      updateStageMinutes(idx, Number(slider.value));
    });

    const tools = document.createElement('div');
    tools.className = 'row-tools';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'tool-btn';
    upBtn.disabled = idx === 0;
    upBtn.setAttribute('aria-label', t('moveUpAria'));
    upBtn.append(makeSvgIcon('<path d="M6 15l6-6 6 6"/>', 17));
    upBtn.onclick = () => reorderStages(idx, idx - 1);

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'tool-btn';
    downBtn.disabled = idx === schedule.timeline.length - 1;
    downBtn.setAttribute('aria-label', t('moveDownAria'));
    downBtn.append(makeSvgIcon('<path d="M6 9l6 6 6-6"/>', 17));
    downBtn.onclick = () => reorderStages(idx, idx + 1);

    const dragBtn = document.createElement('button');
    dragBtn.type = 'button';
    dragBtn.className = 'tool-btn drag-handle';
    dragBtn.setAttribute('aria-label', t('dragAria'));
    dragBtn.draggable = true;
    dragBtn.append(makeSvgIcon('<circle cx="9" cy="6" r=".8" fill="currentColor"/><circle cx="15" cy="6" r=".8" fill="currentColor"/><circle cx="9" cy="12" r=".8" fill="currentColor"/><circle cx="15" cy="12" r=".8" fill="currentColor"/><circle cx="9" cy="18" r=".8" fill="currentColor"/><circle cx="15" cy="18" r=".8" fill="currentColor"/>', 17));
    dragBtn.addEventListener('dragstart', e => {
      draggedIndex = idx;
      li.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      }
    });
    dragBtn.addEventListener('dragend', () => {
      draggedIndex = -1;
      for (const r of timelineList.querySelectorAll('.stage-row')) {
        r.classList.remove('is-dragging', 'drag-over');
      }
    });

    // Pointer-based reordering support for touch devices.
    dragBtn.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      draggedIndex = idx;
      li.classList.add('is-dragging');
      const onMove = ev => {
        const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.stage-row');
        for (const r of timelineList.querySelectorAll('.stage-row')) r.classList.remove('drag-over');
        if (target && target !== li) target.classList.add('drag-over');
      };
      const onUp = ev => {
        dragBtn.removeEventListener('pointermove', onMove);
        dragBtn.removeEventListener('pointerup', onUp);
        dragBtn.removeEventListener('pointercancel', onUp);
        const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.stage-row');
        const targetIdx = target ? Number(target.dataset.index) : -1;
        for (const r of timelineList.querySelectorAll('.stage-row')) r.classList.remove('is-dragging', 'drag-over');
        const from = draggedIndex;
        draggedIndex = -1;
        if (targetIdx >= 0 && targetIdx !== from) reorderStages(from, targetIdx);
      };
      dragBtn.setPointerCapture(e.pointerId);
      dragBtn.addEventListener('pointermove', onMove);
      dragBtn.addEventListener('pointerup', onUp);
      dragBtn.addEventListener('pointercancel', onUp);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'tool-btn remove-btn';
    removeBtn.disabled = schedule.timeline.length <= 1;
    removeBtn.setAttribute('aria-label', t('removeStageAria'));
    removeBtn.append(makeSvgIcon('<path d="M6 6l12 12M18 6L6 18"/>', 16));
    removeBtn.onclick = () => removeStage(idx);

    tools.append(upBtn, downBtn, dragBtn, removeBtn);

    li.addEventListener('dragover', e => {
      if (draggedIndex < 0 || draggedIndex === idx) return;
      e.preventDefault();
      li.classList.add('drag-over');
    });
    li.addEventListener('dragleave', () => {
      li.classList.remove('drag-over');
    });
    li.addEventListener('drop', e => {
      if (draggedIndex < 0 || draggedIndex === idx) return;
      e.preventDefault();
      const from = draggedIndex;
      draggedIndex = -1;
      li.classList.remove('drag-over');
      reorderStages(from, idx);
    });

    ctrlRow.append(stepGroup, slider, tools);
    body.append(topRow, ctrlRow);
    li.append(timeCol, body);
    timelineList.append(li);
  });

  if (leaveIdx === schedule.timeline.length && schedule.timeline.length > 0) {
    timelineList.append(createMarkerRow(t('leaveMarker'), schedule.leave.clock, false));
  }
  timelineList.append(createMarkerRow(t('arriveMarker'), schedule.arrival.clock, true));
}

function getActiveCountdownInfo(schedule) {
  const now = new Date();
  if (countdownMode === 'sim') {
    const elapsedMs = countdownPaused
      ? (simPauseStartMs - simStartedAt - simPausedAccumMs)
      : (Date.now() - simStartedAt - simPausedAccumMs);
    const elapsedSec = Math.max(0, elapsedMs / 1000) + simOffsetSec;
    const totalSec = schedule.totalMinutes * 60;
    if (elapsedSec >= totalSec) {
      return { phase: 'done', stageIndex: -1, remainingSec: 0, progress: 1, nextText: t('cdDoneHint') };
    }
    let acc = 0;
    for (let i = 0; i < schedule.timeline.length; i++) {
      const stage = schedule.timeline[i];
      const dur = stage.minutes * 60;
      if (elapsedSec < acc + dur) {
        const stageElapsed = elapsedSec - acc;
        const nextStage = schedule.timeline[i + 1];
        let nextText = t('cdNextArrive', { time: schedule.arrival.clock });
        if (nextStage) {
          if (i + 1 === schedule.leaveIndex) {
            nextText = t('cdNextLeave', { time: schedule.leave.clock });
          } else {
            nextText = t('cdNext', { name: getStageLabel(nextStage), time: nextStage.start.clock });
          }
        }
        return {
          phase: stage.kind === 'home' ? 'home' : 'out',
          stageIndex: i,
          stageLabel: getStageLabel(stage),
          remainingSec: acc + dur - elapsedSec,
          progress: dur > 0 ? stageElapsed / dur : 1,
          nextText
        };
      }
      acc += dur;
    }
    return { phase: 'done', stageIndex: -1, remainingSec: 0, progress: 1, nextText: t('cdDoneHint') };
  }

  // Real-clock plan mode
  const arrivalDate = resolveArrivalDate(schedule.arrivalClock, state.dayMode, now);
  const wakeDate = new Date(arrivalDate.getTime() + (schedule.wakeTotal - schedule.arrivalTotal) * 60000);
  const nowMs = now.getTime();
  if (nowMs < wakeDate.getTime()) {
    const remSec = (wakeDate.getTime() - nowMs) / 1000;
    const first = schedule.timeline[0];
    return {
      phase: 'wait',
      stageIndex: -1,
      stageLabel: first ? getStageLabel(first) : t('wakeUpLabel'),
      remainingSec: remSec,
      progress: 0,
      nextText: t('cdNext', { name: t('wakeUpLabel'), time: schedule.wake.clock })
    };
  }
  if (nowMs >= arrivalDate.getTime()) {
    return { phase: 'done', stageIndex: -1, remainingSec: 0, progress: 1, nextText: t('cdDoneHint') };
  }
  for (let i = 0; i < schedule.timeline.length; i++) {
    const stage = schedule.timeline[i];
    const startMs = arrivalDate.getTime() + (stage.startTotal - schedule.arrivalTotal) * 60000;
    const endMs = arrivalDate.getTime() + (stage.endTotal - schedule.arrivalTotal) * 60000;
    if (nowMs >= startMs && nowMs < endMs) {
      const nextStage = schedule.timeline[i + 1];
      let nextText = t('cdNextArrive', { time: schedule.arrival.clock });
      if (nextStage) {
        if (i + 1 === schedule.leaveIndex) {
          nextText = t('cdNextLeave', { time: schedule.leave.clock });
        } else {
          nextText = t('cdNext', { name: getStageLabel(nextStage), time: nextStage.start.clock });
        }
      }
      return {
        phase: stage.kind === 'home' ? 'home' : 'out',
        stageIndex: i,
        stageLabel: getStageLabel(stage),
        remainingSec: (endMs - nowMs) / 1000,
        progress: (nowMs - startMs) / Math.max(1, endMs - startMs),
        nextText
      };
    }
  }
  return { phase: 'done', stageIndex: -1, remainingSec: 0, progress: 1, nextText: t('cdDoneHint') };
}

function playGentleChime() {
  if (!soundEnabled) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.48);
  } catch {}
}

function releaseAudio() {
  if (!audioCtx) return;
  try { audioCtx.suspend().catch(() => {}); } catch {}
}

function updateCountdownUI() {
  const panel = el('countdownPanel');
  panel.hidden = !countdownActive;
  if (!countdownActive) return;

  const schedule = computeSchedule(state.arrival, state.stages);
  const info = getActiveCountdownInfo(schedule);

  const phaseMap = {
    wait: 'cdPhaseWait',
    home: 'cdPhaseHome',
    out: 'cdPhaseOut',
    done: 'cdPhaseDone'
  };
  el('cdPhase').textContent = t(phaseMap[info.phase] || 'cdPhaseHome');
  el('cdStageName').textContent = info.phase === 'done' ? t('cdPhaseDone') : info.stageLabel;
  el('cdTimer').textContent = formatDurationShort(info.remainingSec);
  el('cdProgressFill').style.width = `${Math.max(0, Math.min(100, info.progress * 100)).toFixed(1)}%`;
  el('cdNext').textContent = info.nextText;
  el('cdModeBtn').textContent = countdownMode === 'plan' ? t('cdModeSim') : t('cdModePlan');
  el('cdPause').disabled = countdownMode === 'plan' || info.phase === 'done';
  el('cdPause').textContent = countdownPaused ? t('cdResume') : t('cdPause');
  el('cdSkip').disabled = countdownMode === 'plan' || info.phase === 'done';
  el('cdSound').textContent = soundEnabled ? t('cdSoundOn') : t('cdSoundOff');
  el('cdSound').setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');

  const chimeKey = `${info.phase}:${info.stageIndex}`;
  if (lastChimeKey && chimeKey !== lastChimeKey && !countdownPaused) {
    playGentleChime();
  }
  lastChimeKey = chimeKey;

  for (const row of timelineList.querySelectorAll('.stage-row')) {
    row.classList.toggle('is-active', Number(row.dataset.index) === info.stageIndex);
  }
}

function startCountdown(mode) {
  countdownActive = true;
  countdownMode = mode || 'plan';
  countdownPaused = false;
  simStartedAt = Date.now();
  simPausedAccumMs = 0;
  simPauseStartMs = 0;
  simOffsetSec = 0;
  lastChimeKey = '';
  clearInterval(countdownTimer);
  countdownTimer = setInterval(updateCountdownUI, 500);
  updateCountdownUI();
  el('countdownPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function stopCountdown() {
  countdownActive = false;
  countdownPaused = false;
  lastChimeKey = '';
  clearInterval(countdownTimer);
  countdownTimer = 0;
  releaseAudio();
  el('countdownPanel').hidden = true;
  for (const row of timelineList.querySelectorAll('.stage-row')) {
    row.classList.remove('is-active');
  }
}

function exportIcsFile() {
  const schedule = computeSchedule(state.arrival, state.stages);
  const ics = buildIcs(schedule, {
    dayMode: state.dayMode,
    getLabel: getStageLabel,
    strings: {
      wake: t('wakeUpLabel'),
      leave: t('leaveByLabel'),
      arrival: t('arrivalLabel'),
      calName: t('appName')
    }
  });
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `leave-time-${schedule.arrivalClock.replace(':', '')}.ics`);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast(t('icsDone'));
}

async function shareCurrentPlan() {
  const schedule = computeSchedule(state.arrival, state.stages);
  const hash = encodePlanHash(state.arrival, state.stages, getStageLabel);
  const baseUrl = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/leave-time/'
    : (location.origin + location.pathname);
  const shareUrl = baseUrl + hash;
  const summary = [
    t('shareHeader', { arrival: schedule.arrival.clock }),
    t('shareLineWake', { time: schedule.wake.clock + (schedule.wake.dayOffset < 0 ? ' (' + t('prevDay') + ')' : '') }),
    t('shareLineLeave', { time: schedule.leave.clock + (schedule.leave.dayOffset < 0 ? ' (' + t('prevDay') + ')' : '') }),
    t('shareLineTotal', { total: schedule.totalMinutes }),
    shareUrl
  ].join('\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: t('appName'), text: summary });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(summary);
      showToast(t('shareCopied'));
      return;
    } catch {}
  }
  try {
    const area = document.createElement('textarea');
    area.value = summary;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    showToast(ok ? t('shareCopied') : t('shareFailed'));
  } catch {
    showToast(t('shareFailed'));
  }
}

function render() {
  const schedule = computeSchedule(state.arrival, state.stages);
  const activeIdx = countdownActive ? getActiveCountdownInfo(schedule).stageIndex : -1;
  updateDayButtons();
  updatePresetButtons();
  renderSummary(schedule);
  renderTimeline(schedule, activeIdx);
  if (countdownActive) updateCountdownUI();
  el('sharedBanner').hidden = !isPreviewingShared;
}

// Check incoming URL hash plan on load without silently overwriting saved data.
function inspectIncomingHash() {
  const decoded = decodePlanHash(location.hash);
  if (!decoded) return;
  pendingSharedPlan = decoded;
  savedBeforePreview = JSON.parse(JSON.stringify(state));
  state = {
    schemaVersion: SCHEMA_VERSION,
    preset: '',
    arrival: decoded.arrival,
    dayMode: state.dayMode,
    sound: soundEnabled,
    stages: decoded.stages || state.stages
  };
  isPreviewingShared = true;
}

// Event bindings
el('help').onclick = () => helpDialog.showModal();

languageSelect.onchange = () => {
  langChoice = matchLanguage(languageSelect.value);
  try {
    if (langChoice) localStorage.setItem(LANG_KEY, langChoice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translateStatic();
  render();
};

window.addEventListener('languagechange', () => {
  if (!langChoice) {
    translateStatic();
    render();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const tag = document.activeElement?.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !helpDialog.open) {
      event.preventDefault();
      helpDialog.showModal();
    }
  }
});

el('arrivalInput').addEventListener('input', e => {
  const val = e.target.value;
  if (/^([01]\d|2[0-3]):([0-5]\d)$/.test(val)) {
    state.arrival = val;
    saveState();
    render();
  }
});

for (const btn of document.querySelectorAll('.seg-btn')) {
  btn.onclick = () => {
    state.dayMode = btn.dataset.day;
    saveState();
    render();
  };
}

for (const btn of document.querySelectorAll('.preset-btn')) {
  btn.onclick = () => {
    isPreviewingShared = false;
    pendingSharedPlan = null;
    savedBeforePreview = null;
    const presetId = btn.dataset.preset;
    const next = clonePreset(presetId);
    next.sound = soundEnabled;
    state = next;
    saveState();
    if (location.protocol !== 'file:' && location.hash) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    render();
  };
}

el('addStage').onclick = () => {
  if (state.stages.length >= MAX_STAGES) return;
  const newStage = {
    id: 'custom-' + (customStageCounter++),
    labelKey: '',
    customLabel: t('stageNewDefault'),
    minutes: 10,
    kind: 'home'
  };
  const insertAt = Math.min(state.stages.length, Math.max(0, state.stages.findIndex(s => s.kind !== 'home')));
  const targetIdx = insertAt === -1 ? state.stages.length : insertAt;
  state.stages.splice(targetIdx, 0, newStage);
  state.preset = '';
  saveState();
  render();
  const input = timelineList.querySelector(`.stage-row[data-index="${targetIdx}"] .stage-name-input`);
  input?.focus();
  input?.select();
};

el('exportIcs').onclick = exportIcsFile;
el('startCountdown').onclick = () => {
  if (countdownActive) stopCountdown();
  else startCountdown('plan');
};
el('sharePlan').onclick = shareCurrentPlan;

el('resetPlan').onclick = () => {
  const backup = JSON.parse(JSON.stringify(state));
  isPreviewingShared = false;
  pendingSharedPlan = null;
  savedBeforePreview = null;
  stopCountdown();
  state = clonePreset('work');
  state.sound = soundEnabled;
  saveState();
  render();
  showToast(t('resetToast'), {
    onUndo: () => {
      state = backup;
      saveState();
      render();
    }
  });
};

el('sharedApply').onclick = () => {
  isPreviewingShared = false;
  pendingSharedPlan = null;
  savedBeforePreview = null;
  saveState();
  if (location.protocol !== 'file:' && location.hash) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  render();
};

el('sharedDismiss').onclick = () => {
  if (savedBeforePreview) state = savedBeforePreview;
  isPreviewingShared = false;
  pendingSharedPlan = null;
  savedBeforePreview = null;
  if (location.protocol !== 'file:' && location.hash) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  render();
};

el('cdModeBtn').onclick = () => {
  startCountdown(countdownMode === 'plan' ? 'sim' : 'plan');
};

el('cdPause').onclick = () => {
  if (countdownMode !== 'sim') return;
  if (!countdownPaused) {
    countdownPaused = true;
    simPauseStartMs = Date.now();
  } else {
    countdownPaused = false;
    simPausedAccumMs += Date.now() - simPauseStartMs;
    simPauseStartMs = 0;
  }
  updateCountdownUI();
};

el('cdSkip').onclick = () => {
  if (countdownMode !== 'sim') return;
  const schedule = computeSchedule(state.arrival, state.stages);
  const info = getActiveCountdownInfo(schedule);
  if (info.stageIndex < 0) return;
  const targetStage = schedule.timeline[info.stageIndex];
  const endOffsetSec = schedule.timeline
    .slice(0, info.stageIndex + 1)
    .reduce((sum, s) => sum + s.minutes * 60, 0);
  const elapsedMs = countdownPaused
    ? (simPauseStartMs - simStartedAt - simPausedAccumMs)
    : (Date.now() - simStartedAt - simPausedAccumMs);
  simOffsetSec = Math.max(0, endOffsetSec - elapsedMs / 1000);
  if (targetStage) lastChimeKey = '';
  updateCountdownUI();
};

el('cdSound').onclick = () => {
  soundEnabled = !soundEnabled;
  state.sound = soundEnabled;
  saveState();
  if (soundEnabled) playGentleChime();
  else releaseAudio();
  updateCountdownUI();
};

el('cdStop').onclick = stopCountdown;

el('errorReset').onclick = () => {
  try { localStorage.removeItem(STATE_KEY); } catch {}
  isPreviewingShared = false;
  pendingSharedPlan = null;
  savedBeforePreview = null;
  stopCountdown();
  state = clonePreset('work');
  soundEnabled = true;
  el('errorFallback').hidden = true;
  translateStatic();
  render();
};

window.addEventListener('beforeunload', () => {
  clearInterval(countdownTimer);
  clearTimeout(toastTimer);
  if (audioCtx) {
    try { audioCtx.close().catch(() => {}); } catch {}
  }
});

// Refresh relative countdown hint once per minute when idle.
const minuteTicker = setInterval(() => {
  if (!countdownActive && document.visibilityState === 'visible') {
    renderSummary(computeSchedule(state.arrival, state.stages));
  }
}, 30000);
window.addEventListener('pagehide', () => clearInterval(minuteTicker));

populateLanguages();
inspectIncomingHash();
translateStatic();
render();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
