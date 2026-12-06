// A register is a single habit definition on a date, a daily total, or the focus period.
// Logical clocks order offline edits independently of the time zones of the devices.
(function (root) {
  const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
  const idPattern = /^[a-zA-Z0-9-]{1,64}$/;
  const text = (v, n) => typeof v === 'string' && v.trim().length > 0 && v.length <= n;
  const amount = v => Number.isFinite(v) && v >= 0 && v <= 1000000;
  const validIcons = ['water','book','fitness','sun','meditate','journal','pause','study','moon','spark','leaf','utensils'];
  function valid(key, record) {
    if (!record || !Number.isSafeInteger(record.n) || record.n < 1 || !idPattern.test(record.device)) return false;
    const parts = key.split('/');
    const v = record.value;
    if (key === 'routineOrder') return Array.isArray(v) && new Set(v).size === v.length &&
      v.every(id => typeof id === 'string' && idPattern.test(id));
    if (key === 'focus') {
      if (v === null) return true;
      if (!v || !text(v.name, 80) || !dayPattern.test(v.start) || !dayPattern.test(v.end) || v.start > v.end) return false;
      const span = Math.round((Date.parse(v.end + 'T12:00:00') - Date.parse(v.start + 'T12:00:00')) / 86400000) + 1;
      if (!Number.isFinite(span) || span < 1 || span > 366) return false;
      if (v.rule !== undefined && !['strict', 'traverse'].includes(v.rule)) return false;
      if (v.habits !== undefined && (!Array.isArray(v.habits) || v.habits.length > 40 || !v.habits.every(id => idPattern.test(id)))) return false;
      return true;
    }
    if (parts.length !== 3 || !idPattern.test(parts[1]) || !dayPattern.test(parts[2])) return false;
    if (parts[0] === 'voice') return v && typeof v.id === 'string' && idPattern.test(v.id) &&
      text(v.unit,24) && amount(v.amount) && v.amount > 0 && typeof v.cancelled === 'boolean' && (v.floor===undefined || v.floor===true);
    if (parts[0] === 'log') return amount(v) || (v && amount(v.total) && v.seen &&
      typeof v.seen === 'object' && !Array.isArray(v.seen) &&
      Object.entries(v.seen).every(([id,n])=>idPattern.test(id) && amount(n)));
    return parts[0] === 'habit' && (v === null || (v && text(v.name, 80) && text(v.unit, 24) &&
      ['count','check','avoid'].includes(v.type) && amount(v.goal) && v.goal > 0 &&
      (v.weekdays === undefined || (Array.isArray(v.weekdays) && v.weekdays.length > 0 &&
        new Set(v.weekdays).size === v.weekdays.length && v.weekdays.every(d => Number.isInteger(d) && d >= 0 && d < 7))) &&
      (v.mode===undefined || ['target','dose','count'].includes(v.mode)) &&
      (v.icon===undefined || validIcons.includes(v.icon)) &&
      (v.mode!=='dose' || (volumeScale(v.unit)>0 && amount(v.doseMl) && v.doseMl>0))));
  }
  function merge(...maps) {
    const result = Object.create(null);
    for (const map of maps) {
      if (!map || Array.isArray(map) || typeof map !== 'object') throw Error('Dados inválidos');
      for (const [key, rec] of Object.entries(map)) {
        if (!valid(key, rec)) throw Error('Registro inválido');
        const old = result[key];
        if (!old || rec.n > old.n || (rec.n === old.n && rec.device > old.device)) result[key] = rec;
      }
    }
    return result;
  }
  function change(map, device, key, value) {
    const n = Object.values(map).reduce((max, r) => Math.max(max, r.n), 0) + 1;
    return merge(map, { [key]: { n, device, value } });
  }
  function day(date = new Date()) {
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  }
  function offset(d, delta) {
    const date = new Date(d + 'T12:00:00');
    date.setDate(date.getDate() + delta);
    return day(date);
  }
  function contributions(map,id,date,unit) {
    const found=Object.create(null);
    for (const [key,rec] of Object.entries(map)) {
      const [kind,session,when]=key.split('/');
      if(kind==='voice' && when===date && rec.value.id===id && rec.value.unit===unit && !rec.value.cancelled)
        found[session]=rec.value.amount;
    }
    return found;
  }
  function dailyTotal(map,id,date,h) {
    const base=map['log/'+id+'/'+date]?.value ?? 0;
    const current=contributions(map,id,date,h.unit);
    const seen=base.seen || {};
    let total=base.total ?? base;
    let floor=0;
    for(const [session,n] of Object.entries(current)){
      if(map['voice/'+session+'/'+date].value.floor){
        if(!Object.hasOwn(seen,session)) floor=Math.max(floor,n);
      } else total+=n;
    }
    for(const [session,n] of Object.entries(seen)){
      if(!map['voice/'+session+'/'+date]?.value.floor) total-=n;
    }
    return Math.min(h.type==='count'?1000000:1,Math.max(floor,0,Math.round(total*1000)/1000));
  }
  function volumeScale(unit) {
    const name=String(unit).trim().toLowerCase();
    if(['l','litro','litros'].includes(name)) return 1000;
    return ['ml','mililitro','mililitros'].includes(name)?1:0;
  }
  function entryMode(h) {
    if(h.type!=='count') return h.type;
    if(h.mode) return h.mode;
    if(h.id==='agua' && volumeScale(h.unit)) return 'dose';
    if(h.id==='leitura' || h.id==='caminhada') return 'target';
    return 'count';
  }
  function doseAmount(h){
    return (h.doseMl ?? 500)/volumeScale(h.unit);
  }
  function scheduled(habit, weekday) {
    return !habit.weekdays || habit.weekdays.includes(weekday);
  }
  function routine(map, date) {
    const definitions = new Map();
    for (const key of Object.keys(map).sort()) {
      const [kind,id,start] = key.split('/');
      if (kind === 'habit' && start <= date) definitions.set(id, map[key].value);
    }
    const ranks = new Map((map.routineOrder?.value || []).map((id, i) => [id, i]));
    return [...definitions].filter(([,h]) => h).map(([id,h]) => ({
      ...h, id, total: dailyTotal(map,id,date,h)
    })).sort((a,b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity) || a.name.localeCompare(b.name,'pt-BR'));
  }
  function habits(map, date) {
    const weekday = new Date(date + 'T12:00:00').getDay();
    return routine(map, date).filter(h => scheduled(h, weekday));
  }
  function weekStart(date) {
    const weekday = new Date(date + 'T12:00:00').getDay();
    return offset(date, -((weekday + 6) % 7));
  }
  function historyPeriod(date, mode) {
    if (mode === 'week') {
      const start = weekStart(date);
      return {start, end: offset(start, 6), previous: offset(start, -7), next: offset(start, 7)};
    }
    const start = date.slice(0, 7) + '-01';
    const next = offset(start, 32).slice(0, 7) + '-01';
    return {start, end: offset(next, -1), previous: offset(start, -1).slice(0, 7) + '-01', next};
  }
  function habitHistory(map, period, today, withDetails = false) {
    const dates = [];
    for (let d = period.start; d <= period.end; d = offset(d, 1)) dates.push(d);
    const active = new Map(), changes = new Map(), logs = new Map(), rows = new Map();
    // Only scan the journal once. Keep the last definition before the period
    // and apply later changes on the day they actually took effect.
    for (const [key, record] of Object.entries(map)) {
      const [kind, id, date] = key.split('/');
      if (!date || date > period.end || date > today) continue;
      if (kind === 'habit' && date < period.start) {
        if (!active.has(id) || active.get(id).date < date) active.set(id, {date, habit:record.value});
      } else if (date >= period.start && kind === 'habit') {
        if (!changes.has(date)) changes.set(date, []);
        changes.get(date).push([id, {date, habit:record.value}]);
      } else if (date >= period.start) {
        if (!logs.has(date)) logs.set(date, Object.create(null));
        logs.get(date)[key] = record;
      }
    }
    dates.forEach((date, index) => {
      if (date > today) return;
      for (const [id, version] of changes.get(date) || []) active.set(id, version);
      const weekday = new Date(date + 'T12:00:00').getDay();
      for (const [id, {habit}] of active) {
        if (!habit) continue;
        if (!rows.has(id)) rows.set(id, {id, days: dates.map(d => d > today ? 'future' : 'inactive'), done:0, eligible:0});
        const row = rows.get(id);
        row.name = habit.name;
        row.type = habit.type;
        row.icon = habit.icon;
        if (withDetails) row.details ??= Array(dates.length).fill(null);
        if (!scheduled(habit, weekday)) {
          row.days[index] = 'rest';
          continue;
        }
        const total = dailyTotal(logs.get(date) || {}, id, date, habit);
        if (withDetails) {
          row.details[index] = {total, goal:habit.goal, unit:habit.unit, type:habit.type};
        }
        row.days[index] = total >= habit.goal ? 'done' : total > 0 ? 'partial' : 'empty';
        row.eligible++;
        if (total >= habit.goal) row.done++;
      }
    });
    // Upcoming days are predictions from the latest known definition.
    for (const row of rows.values()) {
      const h = active.get(row.id)?.habit;
      if (!h?.weekdays) continue;
      dates.forEach((date, i) => {
        if (date > today && !scheduled(h, new Date(date + 'T12:00:00').getDay())) row.days[i] = 'rest';
      });
    }
    return {dates, rows:[...rows.values()].sort((a,b) => a.name.localeCompare(b.name,'pt-BR'))};
  }
  function weekReport(map, period, today, withDetails = false) {
    const {rows, dates} = habitHistory(map, period, today, withDetails);
    const eligible = rows.reduce((sum, row) => sum + row.eligible, 0);
    const done = rows.reduce((sum, row) => sum + row.done, 0);
    const perfect = dates.map((date, i) => {
      const active = rows.filter(row => row.days[i] !== 'inactive' && row.days[i] !== 'future' && row.days[i] !== 'rest');
      return active.length > 0 && active.every(row => row.days[i] === 'done');
    });
    return {dates, rows, done, eligible, perfect, percent:eligible ? Math.round(100 * done / eligible) : null};
  }
  function overallStats(map, today) {
    const events = new Map();
    for (const [key, record] of Object.entries(map)) {
      const [kind, id, date] = key.split('/');
      if (!date || date > today) continue;
      if (!events.has(date)) events.set(date, {definitions: [], logs: {}, loggedIds: new Set()});
      const event = events.get(date);
      if (kind === 'habit') event.definitions.push([id, record.value]);
      else {
        event.logs[key] = record;
        event.loggedIds.add(kind === 'voice' ? record.value.id : id);
      }
    }
    const active = new Map();
    const dates = [...events.keys()].sort();
    let done = 0, eligible = 0, current = 0, best = 0;
    dates.forEach((date, i) => {
      const event = events.get(date);
      for (const [id, habit] of event.definitions) {
        if (habit) active.set(id, habit);
        else active.delete(id);
      }
      if (!active.size) { current = 0; return; }
      const due = Array(7).fill(0);
      for (const habit of active.values()) {
        for (let d = 0; d < 7; d++) if (scheduled(habit, d)) due[d]++;
      }
      const weekday = new Date(date + 'T12:00:00').getDay();
      let finished = 0;
      for (const id of event.loggedIds) {
        const h = active.get(id);
        if (h && scheduled(h, weekday) && dailyTotal(event.logs, id, date, h) >= h.goal) finished++;
      }
      done += finished;
      const next = dates[i + 1] || offset(today, 1);
      const span = Math.round((Date.parse(next) - Date.parse(date)) / 86400000);
      eligible += Math.floor(span / 7) * due.reduce((sum, n) => sum + n, 0);
      for (let d = 0; d < span % 7; d++) eligible += due[(weekday + d) % 7];
      if (due[weekday] > 0) {
        if (finished === due[weekday]) best = Math.max(best, ++current);
        else if (date < today) current = 0;
      }
      // Between journal events there are no completions. Only planned days break a run.
      const gap = span - (dates[i + 1] ? 0 : 1);
      for (let d = 1; d < Math.min(gap, 8); d++) if (due[(weekday + d) % 7]) current = 0;
    });
    return {done, eligible, current, best};
  }
  function streak(map, date) {
    return overallStats(map, date).current;
  }
  function pactRoster(map, date, pactIds) {
    const all = routine(map, date);
    if (!pactIds?.length) return all;
    return all.filter(h => pactIds.includes(h.id));
  }
  function pactHabits(map, date, pactIds) {
    const weekday = new Date(date + 'T12:00:00').getDay();
    return pactRoster(map, date, pactIds).filter(h => scheduled(h, weekday));
  }
  function challengeProgress(map, today) {
    const focus = map.focus?.value || null;
    if (!focus) {
      const list = habits(map, today);
      const doneToday = list.filter(h => h.total >= h.goal).length;
      const todayFuelPct = list.length ? Math.round(100 * doneToday / list.length) : 0;
      return {
        active: false, phase: 'none', rule: 'traverse', broken: false, frozen: false,
        failedOnDay: null, failedDate: null, streakBeforeBreak: 0,
        name: 'Modo Monge', start: null, end: null, pactIds: null,
        totalDays: 0, currentDay: 0, conqueredDays: 0, effectiveConquered: 0,
        remainingDays: 0, remainingToConquer: 0, percent: 0,
        flameLevel: 0, flameState: 'idle', flameLabel: 'Pronto para iniciar',
        todayDoneCount: doneToday, todayTotalCount: list.length,
        todayRemainingHabits: Math.max(0, list.length - doneToday),
        todayFuelPct, todayDone: list.length > 0 && doneToday === list.length,
        days: []
      };
    }
    const {name, start, end} = focus;
    const rule = focus.rule === 'strict' ? 'strict' : 'traverse';
    const pactIds = Array.isArray(focus.habits) && focus.habits.length ? focus.habits : null;
    const days = [];
    let cursor = start;
    let guard = 0;
    while (cursor <= end && guard < 366) {
      const roster = pactRoster(map, cursor, pactIds);
      const weekday = new Date(cursor + 'T12:00:00').getDay();
      const list = roster.filter(h => scheduled(h, weekday));
      const doneCount = list.filter(h => h.total >= h.goal).length;
      const totalCount = list.length;
      const allDone = totalCount > 0 && doneCount === totalCount;
      const anyDone = doneCount > 0 || list.some(h => h.total > 0);
      let status;
      if (roster.length && !list.length) status = 'rest';
      else if (cursor > today) status = 'future';
      else if (allDone) status = 'done';
      else if (cursor === today) status = anyDone ? 'today-partial' : 'today';
      else status = anyDone ? 'partial' : 'missed';
      const fuelPct = totalCount > 0 ? Math.round(100 * doneCount / totalCount) : 0;
      days.push({
        date: cursor, dayNumber: days.length + 1, status, doneCount, totalCount,
        fuelPct, flameScale: 0, isFrontierHead: false, extinguished: false
      });
      cursor = offset(cursor, 1);
      guard++;
    }
    const totalDays = days.length || 1;
    const plannedDays = days.filter(d => d.status !== 'rest').length;
    const rawPhase = today < start ? 'upcoming' : today > end ? 'finished' : 'active';
    const firstFailure = rule === 'strict' ? days.find(d => d.date < today && d.status !== 'done' && d.status !== 'rest') : null;
    const broken = Boolean(firstFailure);
    const failedOnDay = firstFailure ? firstFailure.dayNumber : null;
    const failedDate = firstFailure ? firstFailure.date : null;
    const streakBeforeBreak = firstFailure ? Math.max(0, days.filter(d => d.date < firstFailure.date && d.status === 'done').length) : 0;

    const conqueredDays = days.filter(d => d.status === 'done').length;
    const effectiveConquered = broken ? 0 : conqueredDays;
    const conquered = !broken && effectiveConquered === plannedDays && plannedDays > 0 && today >= end;

    let rank = 0;
    let lastLitIdx = -1;
    days.forEach((d, idx) => {
      if (broken) {
        if (d.dayNumber < failedOnDay && d.status === 'done') d.flameScale = 18;
        if (d.dayNumber >= failedOnDay) d.extinguished = true;
      } else if (d.status === 'done') {
        rank++;
        const ratio = rank / plannedDays;
        d.flameScale = Math.round((0.26 + 0.74 * Math.pow(ratio, 0.85)) * 100);
        lastLitIdx = idx;
      }
    });
    if (lastLitIdx >= 0) days[lastLitIdx].isFrontierHead = true;

    const phase = broken ? 'broken' : conquered ? 'conquered' : rawPhase;
    const todayIdx = days.findIndex(d => d.date === today);
    const currentDay = rawPhase === 'upcoming' ? 0 : rawPhase === 'finished' ? totalDays : (todayIdx + 1);
    const todayList = pactHabits(map, today, pactIds);
    const todayDoneCount = todayList.filter(h => h.total >= h.goal).length;
    const todayTotalCount = todayList.length;
    const todayDone = todayTotalCount > 0 && todayDoneCount === todayTotalCount;
    const todayRemainingHabits = Math.max(0, todayTotalCount - todayDoneCount);
    const todayFuelPct = todayTotalCount > 0 ? Math.round(100 * todayDoneCount / todayTotalCount) : 0;

    const remainingDays = conquered || rawPhase === 'finished' ? 0
      : rawPhase === 'upcoming' ? totalDays
      : Math.max(0, totalDays - currentDay + (todayDone ? 0 : 1));
    const remainingToConquer = conquered ? 0 : Math.max(0, plannedDays - effectiveConquered);
    const percent = broken ? 0 : plannedDays ? Math.round(100 * effectiveConquered / plannedDays) : 0;

    const yesterdayEntry = todayIdx > 0 ? days[todayIdx - 1] : null;
    const frozen = rule === 'traverse' && !conquered && !todayDone && Boolean(yesterdayEntry && !['done','rest'].includes(yesterdayEntry.status) && days[todayIdx].status !== 'rest');

    let flameLevel = 0;
    let flameState = 'kindling';
    let flameLabel = todayFuelPct > 0 ? 'Aquecendo a Brasa' : 'Centelha Inicial';
    if (broken) {
      flameLevel = 0;
      flameState = 'extinguished';
      flameLabel = 'Chama Apagada · Dia ' + failedOnDay;
    } else if (conquered) {
      flameLevel = 4;
      flameState = 'master';
      flameLabel = 'Chama Mestre · Fronteira Conquistada!';
    } else if (frozen && effectiveConquered > 0) {
      flameLevel = percent >= 60 ? 2 : 1;
      flameState = 'frozen';
      flameLabel = 'Chama Pausada · Retome Hoje';
    } else if (percent >= 60) {
      flameLevel = 3;
      flameState = 'blaze';
      flameLabel = 'Labareda Intensa';
    } else if (percent >= 30) {
      flameLevel = 2;
      flameState = 'bonfire';
      flameLabel = 'Fogueira Firme';
    } else if (effectiveConquered >= 1) {
      flameLevel = 1;
      flameState = 'spark';
      flameLabel = 'Brasa Acesa';
    }

    return {
      active: true, phase, rule, broken, frozen,
      failedOnDay, failedDate, streakBeforeBreak,
      name, start, end, pactIds, totalDays, plannedDays, currentDay,
      conqueredDays, effectiveConquered, remainingDays, remainingToConquer,
      percent, flameLevel, flameState, flameLabel,
      todayDoneCount, todayTotalCount, todayRemainingHabits, todayFuelPct, todayDone,
      days
    };
  }
  const api = {merge, change, day, offset, routine, habits, pactHabits, streak, contributions, entryMode, doseAmount, volumeScale, weekStart, historyPeriod, habitHistory, weekReport, overallStats, validIcons, challengeProgress};
  root.Retiro = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
