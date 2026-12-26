'use strict';

// Pure calculation, template presets, URL share codec, and RFC 5545 .ics export helpers.
// Safe to run in both browser and Node.js unit tests.

const MAX_STAGE_MINUTES = 720;
const MAX_STAGES = 20;
const MINUTES_PER_DAY = 1440;

const STAGE_KINDS = Object.freeze({
  HOME: 'home',
  TRANSIT: 'transit',
  BUFFER: 'buffer'
});

const PRESET_TEMPLATES = Object.freeze({
  work: {
    id: 'work',
    arrival: '09:00',
    stages: [
      { id: 'snooze', labelKey: 'stageSnooze', minutes: 10, kind: 'home' },
      { id: 'wash', labelKey: 'stageWash', minutes: 20, kind: 'home' },
      { id: 'breakfast', labelKey: 'stageBreakfast', minutes: 15, kind: 'home' },
      { id: 'pack', labelKey: 'stagePack', minutes: 5, kind: 'home' },
      { id: 'commute', labelKey: 'stageCommute', minutes: 35, kind: 'transit' },
      { id: 'buffer', labelKey: 'stageBuffer', minutes: 10, kind: 'buffer' }
    ]
  },
  hsr: {
    id: 'hsr',
    arrival: '10:30',
    stages: [
      { id: 'snooze', labelKey: 'stageSnooze', minutes: 5, kind: 'home' },
      { id: 'wash', labelKey: 'stageWash', minutes: 20, kind: 'home' },
      { id: 'breakfast', labelKey: 'stageBreakfast', minutes: 15, kind: 'home' },
      { id: 'pack', labelKey: 'stagePack', minutes: 10, kind: 'home' },
      { id: 'commute', labelKey: 'stageCommuteStation', minutes: 35, kind: 'transit' },
      { id: 'buffer', labelKey: 'stageBufferPlatform', minutes: 20, kind: 'buffer' }
    ]
  },
  flight: {
    id: 'flight',
    arrival: '10:00',
    stages: [
      { id: 'snooze', labelKey: 'stageSnooze', minutes: 5, kind: 'home' },
      { id: 'wash', labelKey: 'stageWash', minutes: 25, kind: 'home' },
      { id: 'breakfast', labelKey: 'stageBreakfast', minutes: 15, kind: 'home' },
      { id: 'pack', labelKey: 'stagePackLuggage', minutes: 15, kind: 'home' },
      { id: 'commute', labelKey: 'stageCommuteAirport', minutes: 60, kind: 'transit' },
      { id: 'buffer', labelKey: 'stageBufferCheckin', minutes: 150, kind: 'buffer' }
    ]
  },
  date: {
    id: 'date',
    arrival: '18:30',
    stages: [
      { id: 'wash', labelKey: 'stageFreshenUp', minutes: 35, kind: 'home' },
      { id: 'pack', labelKey: 'stagePack', minutes: 10, kind: 'home' },
      { id: 'commute', labelKey: 'stageCommute', minutes: 30, kind: 'transit' },
      { id: 'buffer', labelKey: 'stageBuffer', minutes: 15, kind: 'buffer' }
    ]
  }
});

function parseClockMinutes(clock) {
  if (typeof clock !== 'string') return 9 * 60;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock.trim());
  if (!match) return 9 * 60;
  return Number(match[1]) * 60 + Number(match[2]);
}

function clampMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_STAGE_MINUTES, n));
}

function formatClock(totalMinutes) {
  const dayOffset = Math.floor(totalMinutes / MINUTES_PER_DAY);
  const minuteOfDay = ((totalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
  const mm = String(minuteOfDay % 60).padStart(2, '0');
  return { clock: hh + ':' + mm, dayOffset, minuteOfDay };
}

function sanitizeKind(kind) {
  return kind === 'transit' || kind === 'buffer' ? kind : 'home';
}

function sanitizeLabel(label) {
  return String(label ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
}

function normalizeStage(stage, index) {
  const rawId = typeof stage?.id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(stage.id)
    ? stage.id
    : 's' + (index + 1);
  const labelKey = typeof stage?.labelKey === 'string' && /^stage[A-Za-z0-9]{1,32}$/.test(stage.labelKey)
    ? stage.labelKey
    : '';
  const customLabel = sanitizeLabel(stage?.customLabel ?? stage?.label ?? '');
  return {
    id: rawId,
    labelKey,
    customLabel,
    minutes: clampMinutes(stage?.minutes),
    kind: sanitizeKind(stage?.kind)
  };
}

function findLeaveSplitIndex(stages) {
  // First transit or buffer stage marks the moment you step out the door.
  const firstOut = stages.findIndex(s => s.kind === 'transit' || s.kind === 'buffer');
  return firstOut === -1 ? stages.length : firstOut;
}

function computeSchedule(arrivalClock, rawStages) {
  const arrivalTotal = parseClockMinutes(arrivalClock);
  const stages = (Array.isArray(rawStages) ? rawStages : []).slice(0, MAX_STAGES).map(normalizeStage);
  const totalMinutes = stages.reduce((sum, s) => sum + s.minutes, 0);
  const wakeTotal = arrivalTotal - totalMinutes;
  const leaveIndex = findLeaveSplitIndex(stages);
  const homeMinutes = stages.slice(0, leaveIndex).reduce((sum, s) => sum + s.minutes, 0);
  const transitMinutes = stages.slice(leaveIndex).reduce((sum, s) => sum + s.minutes, 0);
  const leaveTotal = wakeTotal + homeMinutes;

  let cursor = wakeTotal;
  const timeline = stages.map((stage, index) => {
    const startTotal = cursor;
    const endTotal = cursor + stage.minutes;
    cursor = endTotal;
    return {
      ...stage,
      index,
      startTotal,
      endTotal,
      start: formatClock(startTotal),
      end: formatClock(endTotal),
      isDeparturePoint: index === leaveIndex
    };
  });

  return {
    arrivalClock: formatClock(arrivalTotal).clock,
    arrivalTotal,
    arrival: formatClock(arrivalTotal),
    wakeTotal,
    wake: formatClock(wakeTotal),
    leaveTotal,
    leave: formatClock(leaveTotal),
    leaveIndex,
    totalMinutes,
    homeMinutes,
    transitMinutes,
    timeline
  };
}

function resolveArrivalDate(arrivalClock, dayMode, nowDate = new Date()) {
  const base = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const mins = parseClockMinutes(arrivalClock);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  let offset = 0;
  if (dayMode === 'tomorrow') {
    offset = 1;
  } else if (dayMode === 'auto') {
    const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
    if (candidate.getTime() <= nowDate.getTime()) offset = 1;
  }
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, h, m, 0, 0);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsLocal(date) {
  return (
    date.getFullYear() +
    pad2(date.getMonth() + 1) +
    pad2(date.getDate()) +
    'T' +
    pad2(date.getHours()) +
    pad2(date.getMinutes()) +
    '00'
  );
}

function formatIcsUtcStamp(date) {
  return (
    date.getUTCFullYear() +
    pad2(date.getUTCMonth() + 1) +
    pad2(date.getUTCDate()) +
    'T' +
    pad2(date.getUTCHours()) +
    pad2(date.getUTCMinutes()) +
    pad2(date.getUTCSeconds()) +
    'Z'
  );
}

function escapeIcsText(text) {
  return String(text ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\n');
}

function foldIcsLine(line) {
  // RFC 5545 line folding at 75 octets using UTF-8 byte lengths.
  const maxBytes = 75;
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const byteLen = str => encoder ? encoder.encode(str).length : str.length;
  if (byteLen(line) <= maxBytes) return line;
  const parts = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const chBytes = byteLen(ch);
    const limit = parts.length === 0 ? maxBytes : maxBytes - 1;
    if (current && size + chBytes > limit) {
      parts.push(current);
      current = ch;
      size = chBytes;
    } else {
      current += ch;
      size += chBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

function buildIcs(schedule, options = {}) {
  const nowDate = options.now instanceof Date ? options.now : new Date();
  const dayMode = options.dayMode || 'auto';
  const getLabel = typeof options.getLabel === 'function'
    ? options.getLabel
    : (stage => stage.customLabel || stage.labelKey || stage.id);
  const strings = options.strings || {};
  const wakeLabel = strings.wake || 'Wake up';
  const leaveLabel = strings.leave || 'Leave home';
  const arrivalLabel = strings.arrival || 'Arrive';
  const prodName = strings.calName || 'Leave Time';

  const arrivalDate = resolveArrivalDate(schedule.arrivalClock, dayMode, nowDate);
  const atMinutesFromArrival = total => new Date(arrivalDate.getTime() + (total - schedule.arrivalTotal) * 60000);
  const stamp = formatIcsUtcStamp(nowDate);
  const uidBase = formatIcsUtcStamp(arrivalDate) + '-' + Math.abs(schedule.totalMinutes);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TaiOne//Leave Time//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:' + escapeIcsText(prodName)
  ];

  const pushEvent = (uidSuffix, summary, startDate, endDate, description, alarms) => {
    lines.push('BEGIN:VEVENT');
    lines.push('UID:leave-time-' + uidBase + '-' + uidSuffix + '@taione.local');
    lines.push('DTSTAMP:' + stamp);
    lines.push('DTSTART:' + formatIcsLocal(startDate));
    lines.push('DTEND:' + formatIcsLocal(endDate));
    lines.push('SUMMARY:' + escapeIcsText(summary));
    if (description) lines.push('DESCRIPTION:' + escapeIcsText(description));
    for (const minsBefore of alarms) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:' + escapeIcsText(summary));
      lines.push('TRIGGER:' + (minsBefore === 0 ? 'PT0M' : '-PT' + minsBefore + 'M'));
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  };

  // Summary milestone events for reliable alarms
  const wakeDate = atMinutesFromArrival(schedule.wakeTotal);
  const leaveDate = atMinutesFromArrival(schedule.leaveTotal);
  const descLines = schedule.timeline.map(s => `${s.start.clock}–${s.end.clock} ${getLabel(s)} (${s.minutes}m)`);
  const fullDesc = descLines.join('\n');

  pushEvent('wake', `${wakeLabel} (${schedule.wake.clock})`, wakeDate, new Date(wakeDate.getTime() + 5 * 60000), fullDesc, [0]);
  if (schedule.leaveTotal !== schedule.wakeTotal) {
    pushEvent('leave', `${leaveLabel} (${schedule.leave.clock})`, leaveDate, new Date(leaveDate.getTime() + 5 * 60000), fullDesc, [10, 0]);
  }
  pushEvent('arrive', `${arrivalLabel} (${schedule.arrival.clock})`, arrivalDate, new Date(arrivalDate.getTime() + 15 * 60000), fullDesc, [0]);

  // Individual stage blocks
  for (const stage of schedule.timeline) {
    if (stage.minutes <= 0) continue;
    const sDate = atMinutesFromArrival(stage.startTotal);
    const eDate = atMinutesFromArrival(stage.endTotal);
    pushEvent('stage-' + (stage.index + 1), getLabel(stage), sDate, eDate, '', []);
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

function encodePlanHash(arrivalClock, stages, getLabel) {
  const params = new URLSearchParams();
  params.set('at', formatClock(parseClockMinutes(arrivalClock)).clock);
  // Compact format: name~minutes~kind separated by '|'
  const encoded = (Array.isArray(stages) ? stages : []).slice(0, MAX_STAGES).map(s => {
    const label = sanitizeLabel(typeof getLabel === 'function' ? getLabel(s) : (s.customLabel || s.labelKey || ''))
      .replaceAll('~', ' ')
      .replaceAll('|', ' ');
    return `${label}~${clampMinutes(s.minutes)}~${sanitizeKind(s.kind)[0]}`;
  }).join('|');
  if (encoded) params.set('p', encoded);
  return '#' + params.toString();
}

function decodePlanHash(hashString) {
  if (typeof hashString !== 'string' || !hashString.startsWith('#')) return null;
  const raw = hashString.slice(1);
  if (!raw || raw.length > 2000) return null;
  const params = new URLSearchParams(raw);
  const at = params.get('at');
  if (!at || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(at)) return null;
  const planStr = params.get('p');
  if (!planStr) return { arrival: at, stages: null };
  const kindMap = { h: 'home', t: 'transit', b: 'buffer' };
  const stages = [];
  for (const [idx, token] of planStr.split('|').slice(0, MAX_STAGES).entries()) {
    const parts = token.split('~');
    if (parts.length < 2) continue;
    const mins = clampMinutes(parts[1]);
    const label = sanitizeLabel(parts[0]);
    const kind = kindMap[parts[2]] || 'home';
    if (!label && mins === 0) continue;
    stages.push({
      id: 'shared-' + (idx + 1),
      labelKey: '',
      customLabel: label || ('Stage ' + (idx + 1)),
      minutes: mins,
      kind
    });
  }
  return stages.length ? { arrival: at, stages } : null;
}

if (typeof module !== 'undefined') {
  module.exports = {
    MAX_STAGE_MINUTES,
    MAX_STAGES,
    MINUTES_PER_DAY,
    STAGE_KINDS,
    PRESET_TEMPLATES,
    parseClockMinutes,
    clampMinutes,
    formatClock,
    computeSchedule,
    resolveArrivalDate,
    formatIcsLocal,
    escapeIcsText,
    foldIcsLine,
    buildIcs,
    encodePlanHash,
    decodePlanHash
  };
}
