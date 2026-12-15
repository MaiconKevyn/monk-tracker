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

  const validDay = d => typeof d === 'string' && dayPattern.test(d) && d >= '1000-01-01' && offset(d, 0) === d;
  const signedAmount = n => typeof n === 'number' && amount(Math.abs(n));

  function validRegisterDay(date, verifiedDays) {
    if (verifiedDays?.has(date)) return true;
    if (!validDay(date)) return false;
    verifiedDays?.add(date);
    return true;
  }

  function valid(key, record, verifiedDays) {
    if (!record || !Number.isSafeInteger(record.n) || record.n < 1 || !idPattern.test(record.device)) return false;
    const v = record.value;
    // Numeric daily totals dominate large backups. Validate the same ID and
    // date without allocating an array for every dated register.
    if (amount(v) && key.startsWith('log/')) {
      const separator = key.length - 11; // slash followed by YYYY-MM-DD
      return key[separator] === '/' && idPattern.test(key.slice(4, separator)) &&
        validRegisterDay(key.slice(separator + 1), verifiedDays);
    }
    const parts = key.split('/');
    if (key === 'schema') return v === 2;
    if (key === 'routineOrder') return Array.isArray(v) && new Set(v).size === v.length &&
      v.every(id => typeof id === 'string' && idPattern.test(id));
    if (key === 'space') return Boolean(v && typeof v === 'object' && !Array.isArray(v) &&
      Object.keys(v).every(k => spaceKeys.has(k)) &&
      (v.name === undefined || text(v.name, 40)) &&
      (v.mantra === undefined || text(v.mantra, 120)) &&
      (v.perfectIcon === undefined || Object.hasOwn(perfectIcons, v.perfectIcon)) &&
      (v.weekStart === undefined || v.weekStart === 0 || v.weekStart === 1));
    if (parts.length !== 3 || !idPattern.test(parts[1])) return false;
    if (!validRegisterDay(parts[2], verifiedDays)) return false;
    if (parts[0] === 'voice') return v && typeof v.id === 'string' && idPattern.test(v.id) &&
      (v.afterFloor === undefined || (Array.isArray(v.afterFloor) && v.afterFloor.every(s => typeof s === 'string' && idPattern.test(s)))) &&
      text(v.unit,24) && signedAmount(v.amount) && v.amount !== 0 && (!v.floor || v.amount > 0) && typeof v.cancelled === 'boolean' && (v.floor===undefined || v.floor===true);
    if (parts[0] === 'log') return amount(v) || (v && amount(v.total) && (v.unit === undefined || text(v.unit,24)) && v.seen &&
      typeof v.seen === 'object' && !Array.isArray(v.seen) &&
      Object.entries(v.seen).every(([id,n])=>idPattern.test(id) && signedAmount(n)));
    return parts[0] === 'habit' && (v === null || (v && text(v.name, 80) && text(v.unit, 24) &&
      ['count','check','avoid'].includes(v.type) && amount(v.goal) && v.goal > 0 &&
      (v.weeklyGoal === undefined || (Number.isInteger(v.weeklyGoal) && v.weeklyGoal >= 1 && v.weeklyGoal <= 7 && !v.trackingOnly && !v.weekdays)) &&
      (v.pausedUntil === undefined || validDay(v.pausedUntil)) &&
      (v.convertVolume === undefined || v.convertVolume === true) &&
      (v.archived === undefined || v.archived === true) &&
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
  // Only locally produced, immutable maps inherit indexes. Every external map
  // still crosses the validation boundary in merge, including restored files.
  const indexes = new WeakMap();
  function buildIndex(map, keys = Object.keys(map), clock = 0) {
    const index = {clock, definitions:[], voices:new Map(), past:new Map()};
    for (const key of keys) {
      const record = map[key];
      index.clock = Math.max(record.n, index.clock);
      if (key.startsWith('habit/')) index.definitions.push(key);
      if (key.startsWith('voice/')) {
        const [,session,date] = key.split('/');
        if (!index.voices.has(date)) index.voices.set(date, new Map());
        indexVoice(index.voices.get(date),session,record.value);
      }
    }
    index.definitions.sort();
    indexes.set(map,index);
    return index;
  }
  const indexOf = map => indexes.get(map) || buildIndex(map);
  function registerKeys(map) {
    if (!map || Array.isArray(map) || typeof map !== 'object') throw Error('Dados inválidos');
    return Object.keys(map);
  }
  function wins(rec, old) {
    return !old || rec.n > old.n || (rec.n === old.n && rec.device > old.device);
  }
  function merge(...maps) {
    const result = Object.create(null);
    // Many habits share each date. Validate its calendar arithmetic once per import.
    const verifiedDays = new Set();
    let clock = 0;
    // Collect each indexed key once. Build from the winning revisions only
    // after reconciling all sources, without revisiting every daily log.
    const indexed = [];
    for (const map of maps) {
      for (const key of registerKeys(map)) {
        const rec = map[key];
        // A pre-0.18 client can still sync its retired challenge register.
        if (key === 'focus') continue;
        if (!valid(key, rec, verifiedDays)) throw Error('Registro inválido');
        const old = result[key];
        clock = Math.max(clock, rec.n);
        if (!old && (key.startsWith('habit/') || key.startsWith('voice/'))) indexed.push(key);
        if (wins(rec, old)) result[key] = rec;
      }
    }
    buildIndex(result, indexed, clock);
    return result;
  }
  // The app's local map is immutable. Validate every incoming register, even
  // when an older revision will lose. Copy the base only on the first win.
  async function prepareRestore(current, incoming, checkpoint) {
    if (!indexes.has(current)) current = merge(current);
    const keys = registerKeys(incoming);
    const verifiedDays = new Set();
    let diary = current, edits = Object.create(null);
    let count = 0, added = 0, updated = 0;
    for (let i = 0; i < keys.length; i++) {
      if (checkpoint && i % 4096 === 0 && !await checkpoint()) return null;
      const key = keys[i];
      if (key === 'focus') continue;
      const rec = incoming[key];
      if (!valid(key, rec, verifiedDays)) throw Error('Registro inválido');
      count++;
      if (!wins(rec, current[key])) continue;
      if (diary === current) diary = {__proto__:null, ...current};
      if (current[key]) updated++;
      else added++;
      diary[key] = rec;
      // Large imports use a full snapshot. The storage layer still enforces
      // its byte budget for small edits, including any pending journal.
      if (added + updated <= 128) edits[key] = rec;
      else edits = null;
    }
    if (diary !== current) buildIndex(diary);
    return {diary, edits, count, added, updated};
  }
  function change(map, device, key, value, edits) {
    if (!indexes.has(map)) map = merge(map);
    const [kind,id,date] = key.split('/');
    if (kind === 'voice' && value && !value.cancelled && !value.floor && !map[key]) {
      const group = indexOf(map).voices.get(date)?.get(value.id);
      const logKey = 'log/' + value.id + '/' + date;
      const base = map[logKey]?.value;
      // A voice/widget completion establishes a minimum only up to that moment.
      // Later steps must be able to go above or below it, including after replay.
      const floors = group?.filter(([session,event]) => event.floor && !Object.hasOwn(base?.seen || {},session));
      if (floors?.length) value = {...value,afterFloor:floors.map(([session]) => session)};
      // Concurrent decrements can leave a negative raw balance behind the zero
      // shown to the user. Settle only the observed events before the next add.
      if (value.amount > 0 && (group?.some(([,v]) => v.amount < 0) || base?.seen)) {
        const h = definition(map,value.id,date);
        if (h && dailyTotal(map,value.id,date,h,indexOf(map).voices.get(date),true) < 0) {
          map = change(map,device,logKey,{total:0,unit:h.unit,seen:contributions(map,value.id,date,h.unit)},edits);
        }
      }
    }
    // Older clients reject unknown keys atomically. They keep their last valid
    // copy instead of treating an archived or weekly habit as an active daily one.
    if (!map.schema && ((kind === 'habit' && (value?.pausedUntil || value?.archived || value?.weeklyGoal || value?.convertVolume)) ||
        (kind === 'voice' && (value?.amount < 0 || value?.afterFloor)))) {
      map = change(map,device,'schema',2,edits);
    }
    const index = indexes.get(map);
    // Untagged corrections in a 0.33 diary use the definition in force
    // before this edit. Keep that unit through later merges and conversions.
    if (kind === 'habit' && value && volumeScale(value.unit)) {
      const logKey = 'log/' + id + '/' + date;
      const base = map[logKey]?.value;
      if (base !== undefined && !base.unit) {
        const old = definition(map,id,date);
        if (old && old.unit !== value.unit && volumeScale(old.unit)) {
          map = change(map,device,logKey,{total:base.total ?? base,seen:base.seen || {},unit:old.unit},edits);
        }
      }
    }
    const record = {n:indexOf(map).clock+1,device,value};
    if (!valid(key,record)) throw Error('Registro inválido');
    const result = {__proto__:null, ...map, [key]:record};
    const next = {...index,clock:record.n, past:new Map()};
    if (kind === 'habit' && !map[key]) next.definitions = [...index.definitions,key].sort();
    if (kind === 'voice') {
      next.voices = new Map(index.voices);
      const group = new Map(index.voices.get(date));
      const previousId = map[key]?.value.id;
      for (const habit of new Set([previousId,value.id])) {
        if (habit) group.set(habit,(group.get(habit) || []).filter(([session]) => session !== id));
      }
      indexVoice(group,id,value);
      next.voices.set(date,group);
    }
    for (const [end,stats] of index.past) if (!date || date > end) next.past.set(end,stats);
    // Schema upgrades and counter corrections can add registers recursively.
    if (edits) edits[key] = record;
    indexes.set(result,next);
    return result;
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
    return String(date.getUTCFullYear()).padStart(4, '0') + '-' + String(date.getUTCMonth()+1).padStart(2,'0') + '-' + String(date.getUTCDate()).padStart(2,'0');
  }
  function convert(n, from, to) {
    if (!from || from === to) return n;
    const a = volumeScale(from), b = volumeScale(to);
    return a && b ? n * a / b : null;
  }
  function contributions(map,id,date,unit) {
    const found=Object.create(null);
    const h=definition(map,id,date);
    const volume=h && (entryMode({...h,id}) === 'dose' || h.convertVolume);
    for (const [session,event] of indexOf(map).voices.get(date)?.get(id) || []) {
      if (!volume && event.unit !== unit) continue;
      const converted = convert(event.amount,event.unit,unit);
      if (converted !== null) found[session] = converted;
    }
    return found;
  }
  // Collect active voice events once per day for all habits in the report.
  function indexVoice(byHabit, session, event) {
    if (event.cancelled) return;
    if (!byHabit.has(event.id)) byHabit.set(event.id, []);
    byHabit.get(event.id).push([session, event]);
  }
  function dailyTotal(map,id,date,h,byHabit,raw=false) {
    const base=map['log/'+id+'/'+date]?.value ?? 0;
    const seen=base.seen || {};
    const volume = entryMode({...h,id}) === 'dose' || h.convertVolume;
    const scale = volume ? volumeScale(h.unit) || 1 : 1;
    const factor = source => !source || source === h.unit ? scale : volume ? volumeScale(source) : 0;
    let total=(base.total ?? base) * factor(base.unit);
    let floor=-Infinity;
    for(const [session,event] of byHabit?.get(id) || []){
      const amount = event.amount * factor(event.unit);
      if(event.floor){
        if (Object.hasOwn(seen,session) || !amount) continue;
        let later = 0;
        for (const [other,step] of byHabit.get(id)) {
          if (!Object.hasOwn(seen,other) && step.afterFloor?.includes(session)) later += step.amount * factor(step.unit);
        }
        floor = Math.max(floor,amount + later);
      } else total+=amount;
    }
    for(const [session,n] of Object.entries(seen)){
      if(!map['voice/'+session+'/'+date]?.value.floor) total-=n * factor(base.unit);
    }
    total /= scale;
    floor /= scale;
    const balance = Math.round(Math.max(floor,total) * 1000) / 1000;
    if (raw) return balance;
    const value = Math.max(0,balance);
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
  function paused(habit, date) {
    return !!habit.pausedUntil && date <= habit.pausedUntil;
  }
  function scheduled(habit, weekday, date) {
    return !habit.trackingOnly && !habit.weeklyGoal && !paused(habit,date) && (!habit.weekdays || habit.weekdays.includes(weekday));
  }
  function goalProgress(list) {
    const goals = list.filter(h => !h.trackingOnly && !h.weeklyGoal);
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
  function definition(map,id,date) {
    const prefix = 'habit/' + id + '/';
    const keys = indexOf(map).definitions;
    for (let i=keys.length-1;i>=0;i--) {
      if (keys[i].startsWith(prefix) && keys[i] <= prefix+date) return map[keys[i]].value;
    }
    return null;
  }
  function archived(map,date) {
    const inactive = new Map(), previous = new Map();
    for (const key of indexOf(map).definitions) {
      const [,id,start] = key.split('/');
      if (start > date) continue;
      const h = map[key].value;
      if (h) previous.set(id,h);
      if (h && !h.archived) inactive.delete(id);
      else if (previous.has(id)) inactive.set(id,{...previous.get(id),id});
    }
    return inRoutineOrder(map,[...inactive.values()]);
  }
  function routine(map, date) {
    return cached(map, 'routine:' + date, () => {
      const definitions = new Map();
      const {voices,definitions:keys} = indexOf(map);
      for (const key of keys) {
        const [,id,start] = key.split('/');
        if (start <= date) definitions.set(id,map[key].value);
      }
      return inRoutineOrder(map,[...definitions].filter(([,h]) => h && !h.archived).map(([id,h]) => {
        const item = {...h,id,total:dailyTotal(map,id,date,h,voices.get(date))};
        if (h.weeklyGoal) {
          const period = historyPeriod(date,'week',spaceProfile(map).weekStart);
          const row = habitHistory(map,period,date).rows.find(r => r.id===id);
          item.weeklyDone = row?.weeklyDone || 0;
        }
        return item;
      }));
    });
  }
  function habits(map, date) {
    return cached(map, 'habits:' + date, () => {
      const weekday = dayOfWeek(date);
      return routine(map, date).filter(h => !paused(h,date) &&
        (h.trackingOnly || h.weeklyGoal || scheduled(h, weekday, date)));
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
      const active = new Map(), changes = new Map(), rows = new Map();
      const {voices,definitions} = indexOf(map);
      for (const entryKey of definitions) {
        const [, id, date] = entryKey.split('/');
        if (date > period.end || date > today) continue;
        const habit = map[entryKey].value;
        if (date < period.start) active.set(id,{date,habit});
        else {
          if (!changes.has(date)) changes.set(date, []);
          changes.get(date).push([id, {date, habit}]);
        }
      }
      dates.forEach((date, index) => {
        if (date > today) return;
        for (const [id, version] of changes.get(date) || []) active.set(id, version);
        const weekday = dayOfWeek(date);
        for (const [id, {habit}] of active) {
          if (!habit || habit.archived) continue;
          if (!rows.has(id)) rows.set(id, {id, days: dates.map(d => d > today ? 'future' : 'inactive'), done:0, eligible:0});
          const row = rows.get(id);
          row.name = habit.name;
          row.type = habit.type;
          row.icon = habit.icon;
          row.appearance = habit.appearance;
          if (withDetails) row.details ??= Array(dates.length).fill(null);
          if (paused(habit,date)) {
            row.days[index]='rest';
            continue;
          }
          if (habit.weeklyGoal) {
            const total = dailyTotal(map,id,date,habit,voices.get(date));
            const done = total >= habit.goal;
            row.weeklyGoal = habit.weeklyGoal;
            row.weeklyDone = (row.weeklyDone || 0) + Number(done);
            row.days[index] = done ? 'weekly' : total > 0 ? 'weeklyPartial' : 'optional';
            if (withDetails) row.details[index] = {total, goal:habit.goal, unit:habit.unit, type:habit.type};
            continue;
          }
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
        if (!h || h.archived) continue;
        dates.forEach((date, i) => {
          if (date > today && (paused(h,date) || (h.weekdays && !scheduled(h, dayOfWeek(date), date)))) row.days[i] = 'rest';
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
  // A local check only invalidates the changed day and later dates. Keep
  // yesterday's closed-day aggregate, never a snapshot of the whole journal.
  function closedStats(map,end) {
    const index = indexOf(map);
    if (index.past.has(end)) return index.past.get(end);
    const events = new Map();
    function on(date) {
      if (!events.has(date)) events.set(date,{definitions:[],loggedIds:new Set()});
      return events.get(date);
    }
    for (const key of Object.keys(map)) {
      const [kind,id,date] = key.split('/');
      if (!date || date>end) continue;
      const v = map[key].value;
      if (kind==='habit') {
        on(date).definitions.push([id,v]);
        if (v?.pausedUntil && v.pausedUntil >= date && v.pausedUntil < end) on(offset(v.pausedUntil,1));
      } else on(date).loggedIds.add(kind==='voice'?v.id:id);
    }
    const active = new Map(), dates=[...events.keys()].sort();
    let done=0, eligible=0, current=0, best=0;
    dates.forEach((date,i)=>{
      const event=events.get(date);
      for(const [id,h] of event.definitions) {
        if (h && !h.archived) active.set(id,h);
        else active.delete(id);
      }
      if(!active.size){current=0;return;}
      const due=Array(7).fill(0);
      for(const h of active.values()) for(let d=0;d<7;d++) if(scheduled(h,d,date)) due[d]++;
      const weekday=dayOfWeek(date);
      let finished=0;
      for(const id of event.loggedIds) {
        const h=active.get(id);
        if(h && scheduled(h,weekday,date) && dailyTotal(map,id,date,h,index.voices.get(date))>=h.goal) finished++;
      }
      done+=finished;
      const next=dates[i+1] || offset(end,1);
      const span=Math.round((Date.parse(next)-Date.parse(date))/86400000);
      eligible+=Math.floor(span/7)*due.reduce((sum,n)=>sum+n,0);
      for(let d=0;d<span%7;d++) eligible+=due[(weekday+d)%7];
      if(due[weekday]) {
        if(finished===due[weekday]) best=Math.max(best,++current);
        else current=0;
      }
      for(let d=1;d<Math.min(span,8);d++) if(due[(weekday+d)%7]) current=0;
    });
    const result={done,eligible,current,best};
    index.past.set(end,result);
    return result;
  }
  function overallStats(map, today) {
    return cached(map, 'overall:' + today, () => {
      const before=closedStats(map,offset(today,-1));
      const goals=goalProgress(habits(map,today));
      const current=routine(map,today).length ? before.current+Number(goals.total>0 && goals.done===goals.total) : 0;
      return {done:before.done+goals.done,eligible:before.eligible+goals.total,current,best:Math.max(before.best,current)};
    });
  }
  function streak(map, date) {
    return overallStats(map, date).current;
  }
  const api = {archived,definition,paused,convert,validDay,goalProgress, isGoalDay, merge, prepareRestore, change, applyWidgetTaps, day, offset, routine, reorderedRoutine, inRoutineOrder, habits, streak, contributions, entryMode, doseAmount, volumeScale, weekStart, historyPeriod, habitHistory, weekReport, overallStats, spaceProfile, validIcons, habitIcons, habitColors, habitPeriods, perfectIcons, validBadge};
  root.Retiro = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
