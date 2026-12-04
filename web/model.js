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
    if (key === 'focus') return v && text(v.name, 80) && dayPattern.test(v.start) && dayPattern.test(v.end) && v.start <= v.end;
    if (parts.length !== 3 || !idPattern.test(parts[1]) || !dayPattern.test(parts[2])) return false;
    if (parts[0] === 'voice') return v && typeof v.id === 'string' && idPattern.test(v.id) &&
      text(v.unit,24) && amount(v.amount) && v.amount > 0 && typeof v.cancelled === 'boolean' && (v.floor===undefined || v.floor===true);
    if (parts[0] === 'log') return amount(v) || (v && amount(v.total) && v.seen &&
      typeof v.seen === 'object' && !Array.isArray(v.seen) &&
      Object.entries(v.seen).every(([id,n])=>idPattern.test(id) && amount(n)));
    return parts[0] === 'habit' && (v === null || (v && text(v.name, 80) && text(v.unit, 24) &&
      ['count','check','avoid'].includes(v.type) && amount(v.goal) && v.goal > 0 &&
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
  function habits(map, date) {
    const definitions = new Map();
    for (const key of Object.keys(map).sort()) {
      const [kind,id,start] = key.split('/');
      if (kind === 'habit' && start <= date) definitions.set(id, map[key].value);
    }
    return [...definitions].filter(([,h]) => h).map(([id,h]) => ({
      ...h, id, total: dailyTotal(map,id,date,h)
    })).sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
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
  function habitHistory(map, period, today) {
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
      for (const [id, {habit}] of active) {
        if (!habit) continue;
        if (!rows.has(id)) rows.set(id, {id, days: dates.map(d => d > today ? 'future' : 'inactive'), done:0, eligible:0});
        const row = rows.get(id);
        row.name = habit.name;
        row.type = habit.type;
        row.icon = habit.icon;
        const total = dailyTotal(logs.get(date) || {}, id, date, habit);
        row.days[index] = total >= habit.goal ? 'done' : total > 0 ? 'partial' : 'empty';
        row.eligible++;
        if (total >= habit.goal) row.done++;
      }
    });
    return {dates, rows:[...rows.values()].sort((a,b) => a.name.localeCompare(b.name,'pt-BR'))};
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
    let done = 0, eligible = 0, run = 0, best = 0, lastFull;
    dates.forEach((date, i) => {
      const event = events.get(date);
      for (const [id, habit] of event.definitions) {
        if (habit) active.set(id, habit);
        else active.delete(id);
      }
      // The active roster stays the same until the next dated event.
      const next = dates[i + 1] || offset(today, 1);
      eligible += active.size * Math.round((Date.parse(next) - Date.parse(date)) / 86400000);
      let finished = 0;
      for (const id of event.loggedIds) {
        const h = active.get(id);
        if (h && dailyTotal(event.logs, id, date, h) >= h.goal) finished++;
      }
      done += finished;
      if (active.size && active.size === finished) {
        run = lastFull === offset(date, -1) ? run + 1 : 1;
        best = Math.max(best, run);
        lastFull = date;
      }
    });
    const current = lastFull && lastFull >= offset(today, -1) ? run : 0;
    return {done, eligible, current, best};
  }
  function streak(map, date) {
    function finished(d) {
      const list = habits(map, d);
      return list.length > 0 && list.every(h => h.total >= h.goal);
    }
    let cursor = finished(date) ? date : offset(date, -1);
    let count = 0;
    while (finished(cursor)) {
      count++;
      cursor = offset(cursor, -1);
    }
    return count;
  }
  const api = {merge, change, day, offset, habits, streak, contributions, entryMode, doseAmount, volumeScale, weekStart, historyPeriod, habitHistory, overallStats, validIcons};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Retiro = api;
})(globalThis);
