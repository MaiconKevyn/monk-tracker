// Registers hold dated habit definitions, entries, and routine order.
// Logical clocks order offline edits independently of the time zones of the devices.
(function (root) {
  const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
  const idPattern = /^[a-zA-Z0-9-]{1,64}$/;
  const text = (v, n) => typeof v === 'string' && v.trim().length > 0 && v.length <= n;
  const amount = v => Number.isFinite(v) && v >= 0 && v <= 1000000;
  const validIcons = ['water','book','fitness','sun','meditate','journal','pause','study','moon','spark','leaf','utensils'];
  const habitIcons = {
    water:'Água', book:'Leitura', fitness:'Treino', sun:'Sol', utensils:'Alimentação', meditate:'Meditação',
    study:'Estudo', journal:'Diário', pause:'Pausa', moon:'Sono', leaf:'Natureza', spark:'Foco',
    music:'Música', heart:'Saúde', coffee:'Café', bike:'Bicicleta', code:'Programação', wallet:'Finanças',
    home:'Casa', pen:'Escrita', mic:'Voz', compass:'Exploração', shield:'Proteção', calendar:'Planejamento',
    shoe:'Corrida', swim:'Natação', mountain:'Trilha', ball:'Basquete',
    tennis:'Tênis', stretch:'Alongamento', apple:'Fruta', carrot:'Legumes',
    fish:'Peixe', pill:'Medicamento', tooth:'Higiene bucal', bed:'Descanso',
    shower:'Banho', brain:'Memória', globe:'Idiomas', laptop:'Computador',
    briefcase:'Trabalho', target:'Objetivo', clock:'Pontualidade', headphones:'Escuta',
    camera:'Fotografia', brush:'Pintura', scissors:'Artesanato', plant:'Jardinagem',
    paw:'Pet', broom:'Limpeza', people:'Convívio', phone:'Celular'
  };
  const habitColors = {blue:'Azul', teal:'Turquesa', green:'Verde', amber:'Âmbar', orange:'Laranja',
    rose:'Rosa', violet:'Violeta', slate:'Ardósia',
    red:'Vermelho', coral:'Coral', gold:'Dourado', lime:'Lima', mint:'Menta',
    sky:'Celeste', indigo:'Índigo', plum:'Ameixa', cocoa:'Cacau', graphite:'Grafite'};
  const habitPeriods = {morning:'Manhã', afternoon:'Tarde', evening:'Noite'};
  const perfectIcons = {flame:'Chama', star:'Estrela', crown:'Coroa', lotus:'Lótus', heart:'Coração', spark:'Brilho'};
  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('pt-BR', {granularity:'grapheme'}) : null;
  function validBadge(v) {
    if (typeof v !== 'string') return false;
    const t = v.trim();
    if (!t || t.length > 16 || /[\x00-\x1f<>"'&]/.test(t)) return false;
    const count = segmenter ? [...segmenter.segment(t)].length : [...t].length;
    return count >= 1 && count <= 2;
  }
  const spaceKeys = new Set(['name', 'mantra', 'perfectIcon', 'weekStart']);

  function valid(key, record) {
    if (!record || !Number.isSafeInteger(record.n) || record.n < 1 || !idPattern.test(record.device)) return false;
    const parts = key.split('/');
    const v = record.value;
    if (key === 'routineOrder') return Array.isArray(v) && new Set(v).size === v.length &&
      v.every(id => typeof id === 'string' && idPattern.test(id));
    if (key === 'space') return Boolean(v && typeof v === 'object' && !Array.isArray(v) &&
      Object.keys(v).every(k => spaceKeys.has(k)) &&
      (v.name === undefined || text(v.name, 40)) &&
      (v.mantra === undefined || text(v.mantra, 120)) &&
      (v.perfectIcon === undefined || Object.hasOwn(perfectIcons, v.perfectIcon)) &&
      (v.weekStart === undefined || v.weekStart === 0 || v.weekStart === 1));
    if (parts.length !== 3 || !idPattern.test(parts[1]) || !dayPattern.test(parts[2])) return false;
    if (parts[0] === 'voice') return v && typeof v.id === 'string' && idPattern.test(v.id) &&
      text(v.unit,24) && amount(v.amount) && v.amount > 0 && typeof v.cancelled === 'boolean' && (v.floor===undefined || v.floor===true);
    if (parts[0] === 'log') return amount(v) || (v && amount(v.total) && v.seen &&
      typeof v.seen === 'object' && !Array.isArray(v.seen) &&
      Object.entries(v.seen).every(([id,n])=>idPattern.test(id) && amount(n)));
    return parts[0] === 'habit' && (v === null || (v && text(v.name, 80) && text(v.unit, 24) &&
      ['count','check','avoid'].includes(v.type) && amount(v.goal) && v.goal > 0 &&
      (v.trackingOnly === undefined || (v.trackingOnly === true && v.type === 'check' && v.goal === 1 && !v.weekdays)) &&
      (v.weekdays === undefined || (Array.isArray(v.weekdays) && v.weekdays.length > 0 &&
        new Set(v.weekdays).size === v.weekdays.length && v.weekdays.every(d => Number.isInteger(d) && d >= 0 && d < 7))) &&
      (v.period === undefined || Object.hasOwn(habitPeriods, v.period)) &&
      (v.mode===undefined || ['target','dose','count'].includes(v.mode)) &&
      (v.icon===undefined || validIcons.includes(v.icon)) &&
      (v.appearance===undefined || (v.appearance && typeof v.appearance==='object' && !Array.isArray(v.appearance) &&
        [v.appearance.icon, v.appearance.color].every(id => id===undefined || (typeof id==='string' && idPattern.test(id))) &&
        (v.appearance.badge === undefined || validBadge(v.appearance.badge)))) &&
      (v.mode!=='dose' || (volumeScale(v.unit)>0 && amount(v.doseMl) && v.doseMl>0))));
  }
  function merge(...maps) {
    const result = Object.create(null);
    for (const map of maps) {
      if (!map || Array.isArray(map) || typeof map !== 'object') throw Error('Dados inválidos');
      for (const [key, rec] of Object.entries(map)) {
        // A pre-0.18 client can still sync its retired challenge register.
        if (key === 'focus') continue;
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
  const cache = new WeakMap();
  function cached(map, key, compute) {
    if (!map || typeof map !== 'object') return compute();
    let store = cache.get(map);
    if (!store) cache.set(map, store = new Map());
    if (store.has(key)) return store.get(key);
    const value = compute();
    store.set(key, value);
    return value;
  }
  function day(date = new Date()) {
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  }
  function dayOfWeek(d) {
    return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();
  }
  function offset(d, delta) {
    const date = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + delta));
    return date.getUTCFullYear() + '-' + String(date.getUTCMonth()+1).padStart(2,'0') + '-' + String(date.getUTCDate()).padStart(2,'0');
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
  // Collect active voice events once per day for all habits in the report.
  function indexVoice(byHabit, session, event) {
    if (event.cancelled) return;
    if (!byHabit.has(event.id)) byHabit.set(event.id, []);
    byHabit.get(event.id).push([session, event]);
  }
  function dailyTotal(map,id,date,h,byHabit) {
    const base=map['log/'+id+'/'+date]?.value ?? 0;
    const seen=base.seen || {};
    let total=base.total ?? base;
    let floor=0;
    for(const [session,event] of byHabit?.get(id) || []){
      if(event.unit !== h.unit) continue;
      if(event.floor){
        if(!Object.hasOwn(seen,session)) floor=Math.max(floor,event.amount);
      } else total+=event.amount;
    }
    for(const [session,n] of Object.entries(seen)){
      if(!map['voice/'+session+'/'+date]?.value.floor) total-=n;
    }
    const value = Math.max(floor, 0, Math.round(total * 1000) / 1000);
    return h.trackingOnly ? Number(value > 0) : Math.min(h.type === 'count' ? 1000000 : 1, value);
  }
  function applyWidgetTaps(map, device, taps) {
    let next = map;
    // If the app exited after saving but before acknowledging, later events from
    // the same batch may already exist. A preceding uncheck must not cancel them.
    const remaining = new Set(taps.map(t => t.key.split('/')[1]));
    for (const tap of taps) {
      remaining.delete(tap.key.split('/')[1]);
      if (tap.uncheck) {
        const seen = contributions(next, tap.id, tap.day, tap.unit);
        for (const session of Object.keys(seen)) if (remaining.has(session)) delete seen[session];
        const key = 'log/' + tap.id + '/' + tap.day;
        const value = Object.keys(seen).length ? {total: 0, seen} : 0;
        if (JSON.stringify(next[key]?.value) !== JSON.stringify(value)) next = change(next, device, key, value);
      } else if (!next[tap.key]) {
        const entry = {id: tap.id, unit: tap.unit, amount: tap.amount, cancelled: false};
        if (tap.floor) entry.floor = true;
        next = change(next, device, tap.key, entry);
      }
    }
    return next;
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
    return !habit.trackingOnly && (!habit.weekdays || habit.weekdays.includes(weekday));
  }
  function goalProgress(list) {
    const goals = list.filter(h => !h.trackingOnly);
    return {done: goals.filter(h => h.total >= h.goal).length, total: goals.length};
  }
  function isGoalDay(state) {
    return state === 'done' || state === 'partial' || state === 'empty';
  }
  function inRoutineOrder(map, rows) {
    const ranks = new Map((map.routineOrder?.value || []).map((id, i) => [id, i]));
    return rows.sort((a,b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity)
      || a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id));
  }

  // Only replace slots belonging to this view. Other days, periods and archived
  // habits keep their positions even on the first drag of an alphabetical list.
  function reorderedRoutine(map, visibleIds) {
    const names = new Map();
    for (const [key, record] of Object.entries(map)) {
      if (!key.startsWith('habit/') || !record.value) continue;
      const [, id, date] = key.split('/');
      if (!names.has(id) || names.get(id).date < date) names.set(id, {id, date, name:record.value.name});
    }
    const saved = map.routineOrder?.value || [];
    const order = new Set([...saved, ...inRoutineOrder(map, [...names.values()]).map(h => h.id)]);
    const visible = new Set(visibleIds);
    let next = 0;
    return [...order].map(id => visible.has(id) ? visibleIds[next++] : id);
  }
  function routine(map, date) {
    return cached(map, 'routine:' + date, () => {
      const definitions = new Map();
      const voices = new Map(), definitionKeys = [];
      const suffix = '/' + date;
      for (const key of Object.keys(map)) {
        if (key.startsWith('habit/')) definitionKeys.push(key);
        else if (key.startsWith('voice/') && key.endsWith(suffix)) {
          indexVoice(voices, key.split('/')[1], map[key].value);
        }
      }
      for (const key of definitionKeys.sort()) {
        const [,id,start] = key.split('/');
        if (start <= date) definitions.set(id, map[key].value);
      }
      return inRoutineOrder(map, [...definitions].filter(([,h]) => h).map(([id,h]) => ({
        ...h, id, total: dailyTotal(map,id,date,h,voices)
      })));
    });
  }
  function habits(map, date) {
    return cached(map, 'habits:' + date, () => {
      const weekday = dayOfWeek(date);
      return routine(map, date).filter(h => h.trackingOnly || scheduled(h, weekday));
    });
  }
  function weekStart(date, startDay = 1) {
    const weekday = dayOfWeek(date);
    return offset(date, startDay === 0 ? -weekday : -((weekday + 6) % 7));
  }
  function historyPeriod(date, mode, startDay = 1) {
    if (mode === 'week') {
      const start = weekStart(date, startDay);
      return {start, end: offset(start, 6), previous: offset(start, -7), next: offset(start, 7)};
    }
    const start = date.slice(0, 7) + '-01';
    const next = offset(start, 32).slice(0, 7) + '-01';
    return {start, end: offset(next, -1), previous: offset(start, -1).slice(0, 7) + '-01', next};
  }
  function spaceProfile(map) {
    const raw = map?.space?.value || {};
    return {
      name: raw.name || '',
      mantra: raw.mantra || '',
      perfectIcon: Object.hasOwn(perfectIcons, raw.perfectIcon) ? raw.perfectIcon : 'flame',
      weekStart: raw.weekStart === 0 ? 0 : 1
    };
  }
  function habitHistory(map, period, today, withDetails = false) {
    const key = 'hist:' + period.start + ':' + period.end + ':' + today + ':' + (withDetails ? 1 : 0);
    return cached(map, key, () => {
      const dates = [];
      for (let d = period.start; d <= period.end; d = offset(d, 1)) dates.push(d);
      const active = new Map(), changes = new Map(), voices = new Map(), rows = new Map();
      // Only scan the journal once. Keep the last definition before the period
      // and apply later changes on the day they actually took effect.
      for (const [entryKey, record] of Object.entries(map)) {
        const [kind, id, date] = entryKey.split('/');
        if (!date || date > period.end || date > today) continue;
        if (kind === 'habit' && date < period.start) {
          if (!active.has(id) || active.get(id).date < date) active.set(id, {date, habit:record.value});
        } else if (date >= period.start && kind === 'habit') {
          if (!changes.has(date)) changes.set(date, []);
          changes.get(date).push([id, {date, habit:record.value}]);
        } else if (kind === 'voice' && date >= period.start) {
          if (!voices.has(date)) voices.set(date, new Map());
          indexVoice(voices.get(date), id, record.value);
        }
      }
      dates.forEach((date, index) => {
        if (date > today) return;
        for (const [id, version] of changes.get(date) || []) active.set(id, version);
        const weekday = dayOfWeek(date);
        for (const [id, {habit}] of active) {
          if (!habit) continue;
          if (!rows.has(id)) rows.set(id, {id, days: dates.map(d => d > today ? 'future' : 'inactive'), done:0, eligible:0});
          const row = rows.get(id);
          row.name = habit.name;
          row.type = habit.type;
          row.icon = habit.icon;
          row.appearance = habit.appearance;
          if (withDetails) row.details ??= Array(dates.length).fill(null);
          if (habit.trackingOnly) {
            const recorded = dailyTotal(map, id, date, habit, voices.get(date)) > 0;
            row.days[index] = recorded ? 'recorded' : 'optional';
            row.recorded = (row.recorded || 0) + Number(recorded);
            continue;
          }
          if (!scheduled(habit, weekday)) {
            row.days[index] = 'rest';
            continue;
          }
          const total = dailyTotal(map, id, date, habit, voices.get(date));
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
          if (date > today && !scheduled(h, dayOfWeek(date))) row.days[i] = 'rest';
        });
      }
      return {dates, rows:inRoutineOrder(map, [...rows.values()])};
    });
  }
  function weekReport(map, period, today, withDetails = false) {
    const key = 'week:' + period.start + ':' + period.end + ':' + today + ':' + (withDetails ? 1 : 0);
    return cached(map, key, () => {
      const {rows, dates} = habitHistory(map, period, today, withDetails);
      const eligible = rows.reduce((sum, row) => sum + row.eligible, 0);
      const done = rows.reduce((sum, row) => sum + row.done, 0);
      const perfect = dates.map((date, i) => {
        const active = rows.filter(row => isGoalDay(row.days[i]));
        return active.length > 0 && active.every(row => row.days[i] === 'done');
      });
      return {dates, rows, done, eligible, perfect, percent:eligible ? Math.round(100 * done / eligible) : null};
    });
  }
  function overallStats(map, today) {
    return cached(map, 'overall:' + today, () => {
      const events = new Map();
      for (const [key, record] of Object.entries(map)) {
        const [kind, id, date] = key.split('/');
        if (!date || date > today) continue;
        if (!events.has(date)) events.set(date, {definitions: [], voices: new Map(), loggedIds: new Set()});
        const event = events.get(date);
        if (kind === 'habit') event.definitions.push([id, record.value]);
        else {
          if (kind === 'voice') indexVoice(event.voices, id, record.value);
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
        const weekday = dayOfWeek(date);
        let finished = 0;
        for (const id of event.loggedIds) {
          const h = active.get(id);
          if (h && scheduled(h, weekday) && dailyTotal(map, id, date, h, event.voices) >= h.goal) finished++;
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
    });
  }
  function streak(map, date) {
    return overallStats(map, date).current;
  }
  const api = {goalProgress, isGoalDay, merge, change, applyWidgetTaps, day, offset, routine, reorderedRoutine, inRoutineOrder, habits, streak, contributions, entryMode, doseAmount, volumeScale, weekStart, historyPeriod, habitHistory, weekReport, overallStats, spaceProfile, validIcons, habitIcons, habitColors, habitPeriods, perfectIcons, validBadge};
  root.Retiro = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
