'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numberFormat = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 3});
const number = v => numberFormat.format(v);
const dateFormatters = new Map();
const formattedDates = new Map();
function fmt(d, options) {
  const optKey = JSON.stringify(options || {});
  const cacheKey = d + '|' + optKey;
  const hit = formattedDates.get(cacheKey);
  if (hit !== undefined) return hit;
  let formatter = dateFormatters.get(optKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('pt-BR', {...options, timeZone: 'UTC'});
    dateFormatters.set(optKey, formatter);
  }
  const value = formatter.format(new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12)));
  if (formattedDates.size > 600) formattedDates.clear();
  formattedDates.set(cacheKey, value);
  return value;
}
const {merge, change, day, offset, habits, streak} = Retiro;

const presets = [
  ['agua', 'Beber água', 'count', 3, 'L', 'water', 'dose', 500],
  ['leitura', 'Ler um livro', 'count', 10, 'páginas', 'book', 'target'],
  ['academia', 'Ir à academia', 'check', 1, 'vez', 'fitness', 'check'],
  ['dieta', 'Seguir a dieta', 'check', 1, 'vez', 'utensils', 'check'],
  ['caminhada', 'Caminhar', 'count', 30, 'min', 'sun', 'target'],
  ['meditar', 'Meditar', 'count', 10, 'min', 'meditate', 'target'],
  ['jogos', 'Dia sem videogame', 'avoid', 1, 'dia', 'pause', 'avoid'],
  ['ingles', 'Estudar inglês', 'count', 30, 'min', 'study', 'count'],
  ['escrever', 'Escrever no diário', 'check', 1, 'vez', 'journal', 'check']
];

const nav = [
  ['diary', 'Diário', 'home'],
  ['history', 'Estatísticas', 'chart'],
  ['settings', 'Ajustes', 'settings']
];

const newId = () => crypto.randomUUID();
const device = localStorage.retiroDevice || (localStorage.retiroDevice = newId());
const diaryStorage = createDiaryStorage(localStorage, window.AndroidRetiro, merge, saved => {
  updateDiaryNotice($('#snapshot-notice'), saved);
});

function readDiary() {
  const source = diaryStorage.read();
  const local = source.diary;
  recoveryState = source.recovery;
  if (recoveryState) return local;
  const recovery = window.AndroidRetiro?.widgetRecovery?.() ?? '{}';
  let diary;
  try {
    diary = recovery === '{}' ? local : merge(local, JSON.parse(recovery));
    const pending = JSON.parse(window.AndroidRetiro?.widgetTaps?.() ?? '[]');
    if (!Array.isArray(pending)) throw Error();
    if (pending.length) Retiro.applyWidgetTaps(diary,device,pending);
  } catch {
    recoveryState = {raw:source.original(),widget:true};
    return local;
  }
  if (source.consolidate || recovery !== '{}') {
    try {
      if (recovery !== '{}' && JSON.stringify(diary) === source.raw) AndroidRetiro.confirmWidgetRecovery(recovery);
      diaryStorage.persist(diary);
    } catch {
      recoveryState = {raw:source.original()};
    }
  }
  return diary;
}
let data, recoveryState, pair;
try {
  data = readDiary();
} catch {
  recoveryState = {raw:localStorage.retiroData ?? '{}'};
  data = merge({});
}
if (window.MacRetiro?.needsRecovery?.()) {
  recoveryState = {...recoveryState,native:true};
}
try { pair = JSON.parse(localStorage.retiroPair || 'null'); }
catch { pair = null; }
let today = day(), selected = today, tab = 'diary', timer, syncJob, androidCallback;
const savedStatsTab = localStorage.getItem('monk.statsTab');
let historyMode = ['week', 'month', 'overall'].includes(savedStatsTab) ? savedStatsTab : 'today';
let showMonth = false;
let calendarOpen = localStorage.getItem('monk.calendarOpen') === 'true';
let monthOrigin;
let historyDate = today;
let expandedWeekHabit = null;
let comparingWeeks = false;
let activePeriodFilter = 'all';
let syncStatus = '', pairingInfo;
const dialog = $('#dialog');
const isMac = Boolean(window.MacRetiro);
const isAndroid = Boolean(window.AndroidRetiro);
document.documentElement.dataset.platform = isMac ? 'mac' : window.AndroidRetiro ? 'android' : 'web';
let modalOrigin;

function normalizeText(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function inferIcon(name, type = 'check', id = '') {
  const preset = presets.find(p => p[0] === id);
  if (preset) return preset[5];
  if (type === 'avoid') return 'pause';
  const n = normalizeText(name);
  if (/\b(agua|hidrata|beber|copo|cha)\b/.test(n)) return 'water';
  if (/\b(ler|leitura|livro|pagina)/.test(n)) return 'book';
  if (/\b(academia|treino|treina|musculacao|correr|corrida|bike|pedal|natacao|flexao|esporte)/.test(n)) return 'fitness';
  if (/\b(dieta|alimentacao|refeicao|refeicoes)\b/.test(n)) return 'utensils';
  if (/\b(caminha|andar|parque|sol|passeio|passos)/.test(n)) return 'sun';
  if (/\b(medita|respir|yoga|along|calma|silencio|oracao)/.test(n)) return 'meditate';
  if (/\b(ingles|estuda|curso|codigo|program|aula|idioma|faculdade)/.test(n)) return 'study';
  if (/\b(diario|escrev|anotar|journal|gratidao)/.test(n)) return 'journal';
  if (/\b(dormir|sono|acordar|noite|descans)/.test(n)) return 'moon';
  if (/\b(sem |evitar|parar|zero )/.test(n)) return 'pause';
  return 'spark';
}

function symbol(h) {
  if (Object.hasOwn(Retiro.habitIcons, h.appearance?.icon)) return h.appearance.icon;
  if (h.icon && Retiro.validIcons.includes(h.icon)) return h.icon;
  return inferIcon(h.name, h.type, h.id);
}

function habitBadge(h) {
  const b = h?.appearance?.badge;
  return Retiro.validBadge(b) ? b.trim() : '';
}

function habitGlyph(h) {
  const b = habitBadge(h);
  return b ? `<span class="habit-badge" aria-hidden="true">${esc(b)}</span>` : icon(symbol(h));
}

function appearanceAttributes(h, glyph) {
  const color = h?.appearance?.color;
  return 'data-cat="' + glyph + '"' + (Object.hasOwn(Retiro.habitColors, color) ? ' data-habit-color="' + color + '"' : '');
}

const quickBadges = ['🔥', '💧', '📚', '🏋️', '🧘', '🎸', '🐶', '💊', '💻', '🌱', '☕', '🎯'];

function appearanceChoices(appearance) {
  const choices = (name, catalog, selected) => Object.entries(catalog).map(([key, label]) => {
    const swatch = name === 'color';
    const glyph = swatch ? '<i aria-hidden="true"></i>' : icon(key || 'refresh');
    return `<label class="habit-choice" title="${label}" ${swatch && key ? 'data-habit-color="' + key + '"' : ''}>
      <input type="radio" name="${name}" value="${key}" aria-label="${label}" ${key === selected ? 'checked' : ''}>
      <span>${glyph}</span></label>`;
  }).join('');
  const group = (name, title, catalog, auto) => {
    const selected = Object.hasOwn(catalog, appearance[name]) ? appearance[name] : '';
    const search = name === 'icon' ? '<input data-icon-search type="search" aria-label="Buscar ícone" placeholder="Buscar ícone" autocomplete="off" enterkeyhint="done">' : '';
    return `<fieldset><legend>${title} · <output data-choice-label="${name}">${catalog[selected] || auto}</output></legend>
      ${search}<div class="habit-choices">${choices(name, {'':auto, ...catalog}, selected)}</div>
      ${search ? '<small data-no-icons role="status" hidden>Nenhum ícone encontrado.</small>' : ''}</fieldset>`;
  };
  return group('icon', 'Ícone', Retiro.habitIcons, 'Automático') + group('color', 'Cor', Retiro.habitColors, 'Automática');
}

function appearancePicker(appearance = {}, baseIcon = 'spark', deferChoices = false) {
  const badge = Retiro.validBadge(appearance?.badge) ? appearance.badge.trim() : '';
  const badgeField = `<fieldset class="badge-field"><legend>Emoji ou monograma · <output data-choice-label="badge">${badge ? esc(badge) : 'Desativado'}</output></legend>
    <div class="badge-input-row"><input name="badge" maxlength="16" value="${esc(badge)}" placeholder="Ex.: 🎸, 🐶, AB" autocomplete="off" aria-label="Emoji ou monograma (até 2 caracteres)">
    <button type="button" class="secondary badge-clear" data-clear-badge aria-label="Limpar emoji ou monograma"${badge ? '' : ' hidden'}>Limpar</button></div>
    <div class="badge-chips">${quickBadges.map(b => `<button type="button" class="chip badge-chip" data-pick-badge="${esc(b)}" aria-pressed="${badge === b}">${esc(b)}</button>`).join('')}</div></fieldset>`;
  const glyph = Object.hasOwn(Retiro.habitIcons, appearance.icon) ? appearance.icon : baseIcon;
  const previewGlyph = badge ? `<span class="habit-badge" aria-hidden="true">${esc(badge)}</span>` : icon(glyph);
  return `<details class="habit-appearance"><summary>Ícone, emoji e cor <span class="habit-preview" ${appearanceAttributes({appearance}, glyph)}>${previewGlyph}</span></summary>` +
    badgeField + (deferChoices ? '' : appearanceChoices(appearance)) + '</details>';
}

function readAppearance(form) {
  const appearance = {};
  for (const [name, catalog] of [['icon', Retiro.habitIcons], ['color', Retiro.habitColors]]) {
    const value = form?.elements[name]?.value;
    if (Object.hasOwn(catalog, value)) appearance[name] = value;
  }
  const rawBadge = form?.elements.namedItem?.('badge')?.value;
  if (Retiro.validBadge(rawBadge)) appearance.badge = rawBadge.trim();
  return appearance;
}

function applyAppearance(habit, form) {
  const appearance = readAppearance(form);
  if (Object.keys(appearance).length) habit.appearance = appearance;
  const period = form?.elements.namedItem?.('period')?.value;
  if (Object.hasOwn(Retiro.habitPeriods, period)) habit.period = period;
  return habit;
}

function currentSpace() {
  return Retiro.spaceProfile(data);
}
function weekStartDay() {
  return currentSpace().weekStart;
}
function orderedWeekdays() {
  return weekStartDay() === 0 ? ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] : ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
}
function orderedWeekdayNumbers() {
  return weekStartDay() === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
}
function perfectDayIcon() {
  return currentSpace().perfectIcon;
}
function perfectMark(ignite = false) {
  const kind = perfectDayIcon();
  return `<span class="day-flame${ignite ? ' ignite' : ''}" data-perfect="${kind}">${icon(kind)}</span>`;
}
function spaceGreeting({name, mantra} = currentSpace()) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  return {greeting, fullGreeting: name ? `${greeting}, ${name}` : greeting, name, mantra};
}
function diaryLayout() {
  return window.getMonkLayout ? window.getMonkLayout() : (localStorage.getItem('monk.layout') || 'list');
}
function sortDiaryItems(list) {
  if (!window.getMonkCompletedBottom?.()) return list;
  const pending = [], done = [];
  for (const h of list) (h.total >= h.goal ? done : pending).push(h);
  return [...pending, ...done];
}
function layoutButtons(action, current) {
  return [
    ['list', 'Lista', 'habits'],
    ['grid', 'Grade', 'widget'],
    ['compact', 'Compacto', 'compact']
  ].map(([id, label, glyph]) =>
    `<button type="button" data-act="${action}:${id}" aria-label="${label}" aria-pressed="${current === id}" title="${label}">${icon(glyph)}</button>`
  ).join('');
}
const periodMeta = {
  morning: ['Manhã', 'sun'],
  afternoon: ['Tarde', 'clock'],
  evening: ['Noite', 'moon'],
  any: ['Qualquer hora', 'compass']
};
function habitPeriodKey(h) {
  return h?.period && Object.hasOwn(Retiro.habitPeriods, h.period) ? h.period : 'any';
}
function hasPeriodGroups(list) {
  return list.some(h => h?.period && Object.hasOwn(Retiro.habitPeriods, h.period));
}
function periodFilterBar(list) {
  if (!hasPeriodGroups(list)) { activePeriodFilter = 'all'; return ''; }
  const present = ['morning', 'afternoon', 'evening', 'any'].filter(k => list.some(h => habitPeriodKey(h) === k));
  if (activePeriodFilter !== 'all' && !present.includes(activePeriodFilter)) activePeriodFilter = 'all';
  const pills = [['all', 'Todos', ''], ...present.map(k => [k, periodMeta[k][0], periodMeta[k][1]])];
  return `<div class="period-filter" role="group" aria-label="Filtrar por período do dia">${pills.map(([k, label, glyph]) =>
    `<button type="button" class="chip period-pill" data-act="periodFilter:${k}" aria-pressed="${activePeriodFilter === k}" title="${label}">${glyph ? icon(glyph) : ''}<span>${k === 'any' ? 'Livre' : label}</span></button>`
  ).join('')}</div>`;
}
function periodProgress(items) {
  const {done,total} = Retiro.goalProgress(items);
  if (!total) return '';
  return `<small><progress max="${total}" value="${done}" aria-label="Metas diárias concluídas"></progress>${done} de ${total}</small>`;
}
function renderHabitCollection(list, renderCard, listClass, layout) {
  const layoutClass = layout === 'grid' ? ' is-grid' : layout === 'compact' ? ' is-compact' : '';
  if (!hasPeriodGroups(list)) {
    return `<div class="${listClass}${layoutClass}">${sortDiaryItems(list).map(renderCard).join('')}</div>`;
  }
  const order = ['morning', 'afternoon', 'evening', 'any'];
  const buckets = new Map(order.map(k => [k, []]));
  for (const h of list) buckets.get(habitPeriodKey(h)).push(h);
  return `<div class="period-groups">${order.map(k => {
    const items = buckets.get(k);
    if (!items || !items.length) return '';
    const [label, glyph] = periodMeta[k];
    return `<section class="period-group" data-period="${k}" ${activePeriodFilter !== 'all' && activePeriodFilter !== k ? 'hidden' : ''}><h3 class="period-head">${icon(glyph)}<span>${label}</span>${periodProgress(items)}</h3><div class="${listClass}${layoutClass}">${sortDiaryItems(items).map(renderCard).join('')}</div></section>`;
  }).join('')}</div>`;
}
function periodField(selectedPeriod = '') {
  const options = [['', 'Qualquer hora'], ...Object.entries(Retiro.habitPeriods)];
  return `<label>Período do dia<select name="period">${options.map(([k, label]) =>
    `<option value="${k}"${selectedPeriod === k ? ' selected' : ''}>${label}</option>`
  ).join('')}</select></label>`;
}

function habitEffectKind(h) {
  return symbol(h);
}
window.habitEffectKind = habitEffectKind;

function toast(message) {
  $('#notice').textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => $('#notice').textContent = '', 3300);
}

class DiarySaveError extends Error {}

// Stop the current operation before any success feedback or sync is scheduled.
function handleDiaryError(error) {
  if (!(error instanceof DiarySaveError)) throw error;
  showSaveError('Não foi possível salvar. Confira o espaço livre no aparelho e tente novamente.');
}

function showSaveError(message) {
  const panel = document.querySelector('dialog[open]');
  if (!panel) { toast(message); return; }
  let alert = panel.querySelector('.save-error');
  if (!alert) {
    alert = document.createElement('p');
    alert.className = 'save-error';
    alert.setAttribute('role','alert');
    const submit = panel.querySelector('#habit-form button[type="submit"], #restore-diary button.primary, #pause-form button.primary, #archive-form button.primary, #month-check button.primary, #log-form button.primary');
    if (submit) submit.before(alert);
    else (panel.querySelector('form') || panel).append(alert);
  }
  alert.textContent = message;
  alert.scrollIntoView({block:'nearest'});
}

function store(next, reminder, edits) {
  if (recoveryState) throw Error('Restaure seu diário antes de registrar.');

  try {
    const commit = () => diaryStorage.persist(next, edits);
    if (reminder) MonkReminders.save(reminder.form, reminder.id, commit);
    else commit();
  }
  catch (cause) { throw new DiarySaveError('Falha ao salvar o diário', {cause}); }
  data = next;
  updateWidgets();
}

function widgetShortLabel(name) {
  const clean = String(name || '').trim()
    .replace(/^(beber|ir [aà]s?|ler um(?:a)?|seguir a|fazer|estudar|escrever no|praticar)\s+/i, '')
    .replace(/^dia\s+/i, '');
  // The widget fits names to its actual width. A fixed UTF-16 cut can split emoji.
  return clean.replace(/^[a-zà-öø-ÿ]/, c => c.toUpperCase()) || String(name || '').trim();
}

let lastCalendar;
let widgetRefreshPending = false;
function updateWidgets(accepted = []) {
  if (recoveryState) return;
  const date = day();
  if (window.MacRetiro?.scheduleReminders && window.MonkReminders) {
    const jobs = MonkReminders.calendar(data,new Date());
    const active = Retiro.habits(data,date).filter(h => h.total < h.goal && MonkReminders.timeFor(h.id) &&
      (!h.weeklyGoal || h.weeklyDone < h.weeklyGoal)).map(h => 'monk.' + h.id + '.' + date);
    const signature = JSON.stringify({jobs,active});
    if (signature !== lastCalendar) {
      lastCalendar = signature;
      void MacRetiro.scheduleReminders({jobs,active}).catch(() => {
        lastCalendar = null;
        if (jobs.length) toast('Não foi possível agendar os lembretes.');
      });
    }
  }
  if (!window.AndroidRetiro?.widgetSnapshots) return;
  // A widget failure must not interrupt rendering or sync after a durable diary write.
  try {
    publishAndroidWidgets(date, accepted);
    widgetRefreshPending = false;
  } catch (error) {
    if (!widgetRefreshPending) console.warn('Falha ao atualizar widgets.', error?.name);
    widgetRefreshPending = true;
  }
}

function publishAndroidWidgets(date, accepted) {
  const palette = getComputedStyle(document.documentElement);
  function widgetAppearance(habit) {
    const color = habit.appearance?.color;
    const badge = habitBadge(habit);
    return {
      icon: symbol(habit),
      ...(badge ? {badge} : {}),
      ...(Object.hasOwn(Retiro.habitColors, color) ? {
        lightColor: palette.getPropertyValue('--habit-' + color + '-light').trim(),
        darkColor: palette.getPropertyValue('--habit-' + color + '-dark').trim()
      } : {})
    };
  }

  const roster = Retiro.routine(data,date);
  const {diaryWeek,waterWeek} = widgetWeek(roster,date);
  const tomorrow = offset(date,1);
  const future = roster.some(h => data['habit/' + h.id + '/' + tomorrow])
    ? widgetWeek(Retiro.routine(data,tomorrow),tomorrow) : null;

  function widgetWeek(roster,date) {
    const items = sortDiaryItems(roster).map(h => {
      const mode = Retiro.entryMode(h);
      const reminder = window.MonkReminders?.timeFor(h.id);
      return {
        id: h.id, name: h.name, mode, unit: h.unit, total: h.total, goal: h.goal,
        ...(h.pausedUntil ? {pausedUntil:h.pausedUntil} : {}),
        ...(h.weeklyGoal ? {weeklyGoal:h.weeklyGoal,weeklyDone:h.weeklyDone,weekEnd:Retiro.historyPeriod(date,'week',weekStartDay()).end} : {}),
        ...(reminder ? {reminder} : {}),
        trackingOnly: !!h.trackingOnly, done: h.total >= h.goal, doseMl: mode === 'dose' ? (h.doseMl ?? 500) : 0,
        amount: mode === 'dose' ? Retiro.doseAmount(h) : h.goal,
        ...widgetAppearance(h)
      };
    });
    const waterWeek = [], diaryWeek = [];
    for (let weekday = 0; weekday < 7; weekday++) {
      const due = roster.filter(h => !h.weekdays || h.weekdays.includes(weekday));
      const ids = new Set(due.map(h => h.id));
      const list = items.filter(item => ids.has(item.id));
      const goals = Retiro.goalProgress(due);
      diaryWeek.push({date, items: list, completed: goals.done, totalCount: goals.total});
      const water = due.find(h => h.id === 'agua' && Retiro.entryMode(h) === 'dose')
        || due.find(h => Retiro.entryMode(h) === 'dose');
      waterWeek.push(water ? {date, id:water.id, name:water.name, unit:water.unit, total:water.total,
        pausedUntil:water.pausedUntil, goal:water.goal, doseMl:water.doseMl ?? 500, amount:Retiro.doseAmount(water)} : {});
    }
    return {diaryWeek,waterWeek};
  }
  const period = Retiro.historyPeriod(date, 'week', weekStartDay());
  const report = Retiro.weekReport(data, period, date, false);
  const byId = new Map(report.rows.map(r => [r.id, r]));
  const rosterById = new Map(roster.map(h => [h.id, h]));
  const activeIds = roster.map(h => h.id);
  const orderedRows = [
    ...activeIds.map(id => byId.get(id)).filter(Boolean),
    ...report.rows.filter(r => !activeIds.includes(r.id))
  ].filter(row => !rosterById.get(row.id)?.trackingOnly && (row.eligible || row.recorded === undefined)).slice(0, 4);
  const rings = {
    date,
    weekStart: period.start,
    weekEnd: period.end,
    weekDone: report.done,
    weekEligible: report.eligible,
    items: orderedRows.map(r => {
      const current = rosterById.get(r.id);
      const total = r.weeklyGoal || r.eligible + (current ? r.days.filter(state => state === 'future').length : 0);
      return {
        id: r.id,
        name: r.name,
        label: widgetShortLabel(r.name),
        ...widgetAppearance(r),
        done: r.weeklyGoal ? r.weeklyDone : r.done,
        active: Boolean(current),
        scheduled: current ? (current.weeklyGoal || current.weekdays?.length || 7) : 0,
        total
      };
    })
  };
  const records = {};
  for (const tap of accepted) {
    const key = tap.uncheck ? 'log/' + tap.id + '/' + tap.day : tap.key;
    records[key] = data[key];
  }
  const snapshot = (week,next) => JSON.stringify(next ? {week,from:tomorrow,next} : {week});
  AndroidRetiro.widgetSnapshots(snapshot(diaryWeek,future?.diaryWeek),snapshot(waterWeek,future?.waterWeek),
    JSON.stringify(rings), JSON.stringify(accepted.map(t => t.key)), JSON.stringify(records));
}

function importWidgetTaps(refreshSnapshot) {
  if (!window.AndroidRetiro?.widgetTaps) return;
  const taps = JSON.parse(AndroidRetiro.widgetTaps());
  if (!taps.length && !refreshSnapshot && !widgetRefreshPending) return;
  const next = Retiro.applyWidgetTaps(data, device, taps);
  if (next !== data) {
    diaryStorage.persist(next);
    data = next;
    queueCloud();
    render();
  }
  updateWidgets(taps);
}

function habitColorHex(h) {
  const color = h?.appearance?.color;
  if (!Object.hasOwn(Retiro.habitColors, color)) return '';
  const dark = document.documentElement.dataset.theme === 'dark';
  return getComputedStyle(document.documentElement).getPropertyValue('--habit-' + color + (dark ? '-dark' : '-light')).trim();
}

function tomorrowHabitKey(id) {
  return 'habit/' + id + '/' + offset(today,1);
}

// An incompatible unit change can already define tomorrow's habit. Commit both
// definitions together so a failed save cannot leave a one-day status change.
function saveHabitStatus(id, current, update) {
  function applyStatus(habit) {
    if (update) return {...habit, ...update};
    const {pausedUntil, archived, id:ignored, ...restored} = habit;
    return restored;
  }
  const tomorrow = tomorrowHabitKey(id);
  const scheduled = data[tomorrow]?.value;
  let next = change(data, device, 'habit/' + id + '/' + today, applyStatus(current));
  if (scheduled) next = change(next, device, tomorrow, applyStatus(scheduled));
  store(next);
  queueCloud();
  render();
  scheduleLocalSync();
}

function write(key, value, reminderForm) {
  const [kind, id, date] = key.split('/');
  const habitId = kind === 'voice' ? value.id : id;
  const beforeList = ['log', 'voice'].includes(kind) ? habits(data, date) : [];
  const habit = beforeList.find(h => h.id === habitId) || null;
  const beforeGoals = Retiro.goalProgress(beforeList);
  let storedValue = value;
  if (habit && kind === 'log') {
    const seen = editingSeen ?? Retiro.contributions(data, id, date, habit.unit);
    storedValue = Object.keys(seen).length || habit.type === 'count'
      ? {total:value,seen,unit:habit.unit} : value;
  }
  const edits = kind === 'log' || kind === 'voice' ? {} : undefined;
  const next = change(data, device, key, storedValue, edits);
  store(next, reminderForm && {form:reminderForm,id}, edits);
  if (kind === 'log') editingSeen = undefined;
  queueCloud();
  if (!habit || pendingRefresh || !(refreshDiaryCard(habitId,date) || refreshTodayRow(habitId,date) || refreshMonthCell(habitId,date))) render();
  scheduleLocalSync();

  if (habit) {
    const afterList = habits(data, date);
    const updated = afterList.find(h => h.id === habitId);
    const afterGoals = Retiro.goalProgress(afterList);
    const target = $('#voice-dialog').open ? $('#voice-status') : $('[data-habit="' + habitId + '"] :is(.symbol,.stats-symbol)');
    const effectKind = habitEffectKind(habit);
    const color = habitColorHex(habit);

    if (!habit.trackingOnly && !habit.weeklyGoal && habit.total < habit.goal && updated && updated.total >= habit.goal) {
      const completedAll = afterGoals.done === afterGoals.total && beforeGoals.done < beforeGoals.total;
      MonkFeedback.complete(target, {habitKind: effectKind, allDone: completedAll, color});
      if (kind === 'log') toast(completedAll ? 'Rotina do dia 100% concluída!' : 'Meta atingida · ' + habit.name);
    } else if (updated && updated.total < habit.total) {
      MonkFeedback.clear?.();
      toast(correctable(updated) ? updated.name + ' · ' + number(updated.total) + ' ' + updated.unit
        : 'Desmarcado · ' + updated.name);
    } else if (updated && updated.total > habit.total) {
      MonkFeedback.progress?.(target, {habitKind: effectKind, color});
    }
  }
}

// Only the affected card and the visible progress indicators need new DOM nodes.
function refreshDiaryCard(id, date) {
  if (tab !== 'diary' || date !== selected || !document.createElement) return false;
  const card = $('#main article[data-habit="' + id + '"]');
  if (!card?.parentElement) return false;
  const list = habits(data, date);
  const habit = list.find(h => h.id === id);
  if (!habit) return false;
  const group = card.closest('.period-group');
  const siblings = group ? list.filter(h => habitPeriodKey(h) === group.dataset.period) : list;
  const parent = card.parentElement;
  const focus = [...card.querySelectorAll('button')].indexOf(document.activeElement);
  const builders = {glass:glassHabit, studio:studioHabit, prism:prismHabit};
  const template = document.createElement('template');
  template.innerHTML = builders[document.documentElement.dataset.style](habit);
  const replacement = template.content.firstElementChild;
  card.replaceWith(replacement);
  if (window.getMonkCompletedBottom?.()) {
    const ordered = sortDiaryItems(siblings);
    const after = ordered[ordered.indexOf(habit) + 1];
    const next = after ? parent.querySelector('[data-habit="' + after.id + '"]') : null;
    if (replacement.nextElementSibling !== next) parent.insertBefore(replacement,next);
  }
  if (focus >= 0) {
    const buttons = replacement.querySelectorAll('button');
    (buttons[focus]?.disabled ? buttons[0] : buttons[focus])?.focus({preventScroll:true});
  }
  const {done,total} = Retiro.goalProgress(list);
  const progress = $('.pr-agenda > span, .gl-count-pill, .st-count-pill');
  if (progress) progress.textContent = total ? done + '/' + total : 'Sem metas';
  const groupCount = group?.querySelector('.period-head small');
  if (groupCount) {
    const goals = Retiro.goalProgress(siblings);
    groupCount.querySelector('progress').value = goals.done;
    groupCount.lastChild.textContent = goals.done + ' de ' + goals.total;
  }
  const hero = $('.gl-hero, .st-hero');
  if (hero) {
    // The badge may appear or disappear when the daily streak changes.
    const pct = total ? Math.round(done * 100 / total) : 0;
    const run = streak(data, today);
    const prefix = hero.matches('.gl-hero') ? 'gl' : 'st';
    const badge = hero.querySelector('.' + prefix + '-streak-badge');
    const key = perfectDayIcon();
    const label = run + (run === 1 ? ' dia' : ' dias');
    if (!run) badge?.remove();
    else if (badge) {
      badge.querySelector('span').textContent = label;
      badge.setAttribute('aria-label', label + ' de sequência');
    } else hero.querySelector('.' + prefix + '-hero-top').insertAdjacentHTML('beforeend',
      `<span class="${prefix}-streak-badge" data-perfect="${key}" aria-label="${label} de sequência">${icon(key)}<span>${label}</span></span>`);
    const ring = hero.querySelector('.' + prefix + '-hero-ring');
    if (ring) {
      ring.setAttribute('aria-label','Progresso diário: ' + pct + '%');
      ring.querySelector('strong').textContent = pct + '%';
      const svg = ring.querySelector('svg');
      svg.querySelector('.' + prefix + '-hero-arc')?.remove();
      if (pct) svg.insertAdjacentHTML('beforeend', `<circle class="${prefix}-hero-arc" cx="48" cy="48" r="39" pathLength="100" stroke-dasharray="${pct} 100"/>`);
    }
  }
  const strip = $('#diary-week');
  if (strip) {
    const partial = list.some(h => !h.weeklyGoal && !h.trackingOnly && h.total > 0 && h.total < h.goal);
    template.innerHTML = diaryDayButton(strip.dataset.weekStyle, date, done, total, partial);
    strip.querySelector('[data-act="day:' + date + '"]')?.replaceWith(template.content.firstElementChild);
  }
  return true;
}

function detail(h) {
  if (h.trackingOnly) return h.total ? 'Ocorrência registrada' : 'Registrar ocorrência';
  if (h.type === 'avoid') return 'Evitar durante o dia';
  return h.type === 'check' ? 'Uma vez ao dia' : number(h.goal) + ' ' + esc(h.unit) + ' por dia';
}

function btn(action, label, css = 'secondary', glyph = '', accessibleName = '') {
  return '<button type="button" class="' + css + '" data-act="' + esc(action) + '"' + (accessibleName ? ' aria-label="' + esc(accessibleName) + '"' : '') + '>' + (glyph ? icon(glyph) : '') + label + '</button>';
}

function iconBtn(action, label, glyph, css = 'iconbtn') {
  return '<button type="button" class="' + css + '" data-act="' + esc(action) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon(glyph) + '</button>';
}

function header(title, action = '') {
  return '<div class="top"><h1 tabindex="-1">' + title + '</h1>' + action + '</div>';
}

function optionCard(action, label, glyph, description = '', habit) {
  return `<button type="button" class="option-card" data-act="${esc(action)}" ${appearanceAttributes(habit, glyph)}>
    <span class="option-symbol">${habit ? habitGlyph(habit) : icon(glyph)}</span><span><strong>${esc(label)}</strong>
    ${description ? '<small>' + esc(description) + '</small>' : ''}</span>${icon('right')}</button>`;
}

function presetHabit([id, name, type, goal, unit, icon, mode, doseMl]) {
  const habit = {name, type, goal, unit, icon};
  if (type === 'count') habit.mode = mode;
  if (doseMl) habit.doseMl = doseMl;
  return {id,habit};
}

function quickMeasurement(name) {
  // Read mixed durations before looking for a single unit, including compact 1h30.
  const duration = name.match(/(?<![\d.,])([+−-]?\s*\d+)\s*(?:h|horas?)\s*(?:e\s+)?(\d+)\s*(?:min(?:utos?)?)?\b/i);
  const quantity = duration || name.match(/([+−-]?\s*\d+(?:[.,]\d+)*)\s*(ml|l|litros?|min(?:utos?)?|h|horas?|km|m|páginas?|paginas?|pág|vez(?:es)?|passos?|repetições|repeticoes)\b/i);
  if (!quantity) return null;
  const raw = quantity[1].replace(/\s/g,'');
  const grouped = !duration && /^(passos?|repeti|vez|p[aá]g)/i.test(quantity[2]) && /^[1-9]\d{0,2}(?:\.\d{3})+$/.test(raw);
  const amount = Number(grouped ? raw.replaceAll('.', '') : raw.replace(',', '.'));
  if (duration && Number(duration[2]) >= 60) return {error:'Use de 0 a 59 minutos depois das horas. Ex.: 1h30.'};
  const goal = duration ? amount * 60 + Number(duration[2]) : amount;
  if (amount < 0 || !Number.isFinite(goal) || goal < 0.001 || goal > 1000000 || Math.round(goal * 1000) / 1000 !== goal)
    return {error:'Use uma meta de 0,001 a 1.000.000 com até três casas decimais.'};
  let unit = duration ? 'min' : quantity[2].toLowerCase();
  if (/^l(itros?)?$/.test(unit)) unit = 'L';
  else if (/^min/.test(unit)) unit = 'min';
  else if (/^p[aá]g/.test(unit)) unit = 'páginas';
  else if (/^rep/.test(unit)) unit = 'repetições';
  return {goal, unit};
}

function parseQuickHabit(raw) {
  const name = raw.trim();
  const norm = normalizeText(name);
  const preset = presets.find(p => normalizeText(p[1]) === norm || norm === p[0]);
  if (preset) return presetHabit(preset);
  const id = newId();
  if (/^(sem |evitar |parar de )/.test(norm))
    return {id, habit:{name, type:'avoid', goal:1, unit:'dia', icon:'pause'}};
  const icon = inferIcon(name);
  const measure = quickMeasurement(name);
  if (measure?.error) return measure;
  if (measure || (icon === 'water' && /\bagua\b/.test(norm))) {
    const {goal,unit} = measure || {goal:3,unit:'L'};
    const water = icon === 'water' && Retiro.volumeScale(unit) > 0;
    const habit = {name, type:'count', goal, unit, icon, mode:water ? 'dose' : 'count'};
    if (water) habit.doseMl = 500;
    return {id,habit};
  }
  return {id, habit:{name, type:'check', goal:1, unit:'vez', icon}};
}

function diaryWeekNavigation(period) {
  const backToToday = selected === today ? '' : iconBtn('diaryToday', 'Voltar para hoje', 'calendarToday');
  const previous = period.start <= '1000-01-01'
    ? '<button type="button" class="iconbtn" disabled aria-label="Semana anterior">' + icon('left') + '</button>'
    : iconBtn('week:-7', 'Semana anterior', 'left');
  const next = period.next > today
    ? '<button type="button" class="iconbtn" disabled aria-label="Próxima semana">' + icon('right') + '</button>'
    : iconBtn('week:7', 'Próxima semana', 'right');
  return backToToday + previous + next;
}

function selectDiaryDay(date, focusDay = false) {
  if (!Retiro.validDay(date)) return;
  selected = date > today ? today : date;
  if (dialog.open && $('#phone-calendar')) {
    modalOrigin = 'day:' + selected;
    dialog.close();
  }
  render(focusDay ? 'day:' + selected : null);
}

function phoneCalendar() {
  const run = streak(data, selected);
  const sequence = run ? '<p class="sub">' + run + (run === 1 ? ' dia de sequência' : ' dias de sequência') + '</p>' : '';
  modal('Escolher dia', 'phone-calendar', '<label>Ir para a data<input type="date" id="history-date" min="1000-01-01" max="' +
    today + '" value="' + selected + '"></label>' + sequence +
    (selected !== today ? btn('day:' + today, 'Voltar para hoje', 'secondary') : ''));
}

function frequencyFields(h) {
  const labels = orderedWeekdays();
  const nums = orderedWeekdayNumbers();
  return '<label>Frequência<select name="frequency"><option value="daily">Todos os dias</option><option value="custom"' +
    (h?.weekdays ? ' selected' : '') + '>Escolher dias</option><option value="tracking"' +
    (h?.trackingOnly ? ' selected' : '') + '>Apenas registrar (sem meta)</option><option value="weekly"' +
    (h?.weeklyGoal ? ' selected' : '') + '>Meta semanal flexível</option></select></label>' +
    '<label data-weekly' + (h?.weeklyGoal ? '' : ' hidden') + '>Dias distintos por semana<select name="weeklyGoal">' +
    [1,2,3,4,5,6,7].map(n => '<option' + ((h?.weeklyGoal || 3) === n ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select><small>Um dia conta ao atingir a meta. O alvo é fixo mesmo em semanas parciais. Não altera a sequência diária.</small></label>' +
    '<fieldset class="routine-days"' + (h?.weekdays ? '' : ' hidden') + '><legend>Dias da semana</legend><div>' +
    labels.map((label, i) => {
      const d = nums[i];
      return '<label><input type="checkbox" name="weekday" value="' + d + '"' +
        (!h?.weekdays || h.weekdays.includes(d) ? ' checked' : '') + '><span>' + label + '</span></label>';
    }).join('') + '</div></fieldset>';
}

function readFrequency(form) {
  if (!form) return {};
  const frequency = form.elements.frequency.value;
  if (frequency === 'weekly') return {weeklyGoal:Number(form.elements.weeklyGoal.value)};
  if (frequency === 'tracking') return {trackingOnly: true};
  if (frequency !== 'custom') return {};
  const days = new FormData(form).getAll('weekday').map(Number);
  if (!days.length) {
    fieldError(form.querySelector('[name="weekday"]'), 'Escolha pelo menos um dia.');
    return null;
  }
  return days.length < 7 ? {weekdays: days} : {};
}

function withFrequency(habit, frequency) {
  const result = {...habit};
  delete result.weekdays;
  delete result.weeklyGoal;
  delete result.trackingOnly;
  if (frequency.trackingOnly) {
    // Reuse the binary check register so existing logs, widgets and sync still work.
    Object.assign(result, {type:'check', goal:1});
    delete result.mode;
    delete result.doseMl;
  }
  return Object.assign(result, frequency);
}

function suggestions(limit = 3) {
  const known = [...Retiro.routine(data,today), ...Retiro.archived(data,today)];
  const ids = new Set(known.map(h => h.id));
  const names = new Set(known.map(h => normalizeText(h.name.trim())));
  const choices = presets.filter(([id,name]) => !ids.has(id) && !names.has(normalizeText(name))).slice(0,limit);
  if (!choices.length) return '';
  const buttons = choices.map(([id,name,type,goal,unit,glyph]) => {
    const detail = type === 'count' ? number(goal) + ' ' + unit : '';
    const label = name + (detail ? ' · ' + detail : '');
    return btn('preset:' + id, '<strong>' + name + '</strong>' +
      (detail ? '<small>' + detail + '</small>' : ''), 'quick-preset', glyph, 'Adicionar ' + label);
  });
  return '<div class="quick-suggestions" role="group" aria-label="Sugestões de hábitos">' + buttons.join('') + '</div>';
}

function addHabitDialog() {
  const ideas = suggestions(presets.length);
  modal('Adicionar hábito', 'quick-add-form',
    '<label>Novo hábito<input autofocus name="quick" maxlength="80" placeholder="Ex.: Ler 10 páginas" autocomplete="off" aria-describedby="interpretation"></label>' +
    '<div id="interpretation" aria-live="polite"></div><button class="primary" type="submit" disabled>Adicionar</button>' +
    (ideas ? '<section class="quick-ideas"><h3>Adicionar com um toque</h3>' + ideas + '</section>' : '') +
    '<details class="quick-options"><summary>Período, frequência e aparência</summary>' +
    periodField('') + frequencyFields() + appearancePicker({}, 'spark', true) + '</details>' +
    btn('new', 'Mais opções', 'text-button', 'pen'));
  const form = $('#quick-add-form');
  // Most additions never open the icon and color catalog. Mount it once per form.
  const picker = form.querySelector('.habit-appearance');
  picker.addEventListener('toggle', function loadChoices() {
    if (!picker.open) return;
    picker.insertAdjacentHTML('beforeend', appearanceChoices({}));
    picker.removeEventListener('toggle', loadChoices);
  });
  if (form.querySelectorAll('.quick-preset').length <= 3) form.querySelector('.quick-options').open = true;
  form.elements.quick.focus();
}

function quickHabit(form) {
  const result = parseQuickHabit(form.elements.quick.value);
  if (result.error) return result;
  const choice = form.elements.quickMode?.value || form.dataset.chosenMode;
  if (choice && ['count','target'].includes(result.habit.mode)) result.habit.mode = choice;
  return result;
}

function validateBadge(form) {
  const field = form.elements.namedItem('badge');
  const value = field?.value.trim();
  if (!value || Retiro.validBadge(value)) return true;
  for (const details of form.querySelectorAll('details')) if (details.contains(field)) details.open = true;
  fieldError(field, 'Use 1 emoji ou até 2 caracteres (sem símbolos especiais).');
  return false;
}

function matchingHabit({id,habit}) {
  const name = normalizeText(habit.name);
  const same = h => h.id === id || normalizeText(h.name.trim()) === name;
  return Retiro.routine(data,today).find(same) || Retiro.archived(data,today).find(same);
}

function openExisting(existing,form,frequency) {
  if (existing.archived || !Retiro.definition(data,existing.id,today)) {
    editRoutine();
    toast('Esse hábito está arquivado. Toque nele para reativar.');
    return;
  }
  const draft = form.elements.frequency.value === 'daily' ? {...existing} : withFrequency(existing, frequency);
  const period = form.elements.period.value;
  if (Object.hasOwn(Retiro.habitPeriods, period)) draft.period = period;
  draft.appearance = {...existing.appearance, ...readAppearance(form)};
  edit(draft);
}

function previewQuick(form) {
  const input = form.elements.quick.value.trim();
  const result = $('#interpretation');
  const ideas = form.querySelector('.quick-ideas');
  if (ideas && ideas.hidden !== Boolean(input)) ideas.hidden = Boolean(input);
  const options = form.querySelector('.quick-options');
  if (input && !options.open) {
    options.dataset.automatic = 'true';
    options.open = true;
  } else if (!input && options.dataset.automatic) {
    options.open = false;
    delete options.dataset.automatic;
  }
  const submit = form.querySelector('[type=submit]');
  if (submit.disabled !== !input) submit.disabled = !input;
  if (!input) {
    delete form.dataset.chosenMode;
    result.textContent = '';
    return;
  }
  const {habit,error} = parseQuickHabit(input);
  if (error) { result.textContent = error; return; }
  const mode = form.dataset.chosenMode || habit.mode;
  const tracking = form.elements.frequency.value === 'tracking';
  if (tracking || habit.type !== 'count') {
    const hint = tracking ? 'Apenas registrar · sem meta' : habit.type === 'avoid' ? 'Evitar no dia' : 'Marcar como feito';
    if (result.textContent !== hint) result.textContent = hint;
  } else {
    const target = 'Meta de ' + number(habit.goal) + ' ' + esc(habit.unit);
    result.innerHTML = habit.mode === 'dose' ? target + ' · doses de ' + habit.doseMl + ' ml' :
      '<fieldset class="quick-mode"><legend>' + target + '</legend>' +
      [['count','Somar ' + esc(habit.unit)],['target','Marcar como feito']].map(([id,label]) =>
        '<label><input type="radio" name="quickMode" value="' + id + '"' + (mode === id ? ' checked' : '') + '>' + label + '</label>').join('') + '</fieldset>';
  }
}
document.addEventListener('input', event => {
  if (event.target.name === 'quickMode') event.target.form.dataset.chosenMode = event.target.value;
  if (event.target.name === 'quick') previewQuick(event.target.form);
});

function spaceSummary() {
  const s = currentSpace();
  const parts = [];
  if (s.name) parts.push(s.name);
  parts.push(Retiro.perfectIcons[s.perfectIcon] || 'Chama');
  parts.push(s.weekStart === 0 ? 'Semana no domingo' : 'Semana na segunda');
  return parts.join(' · ');
}

function updateSpacePreview(form) {
  const name = form.elements.spaceName.value.trim();
  const mantra = form.elements.mantra.value.trim();
  const preview = form.querySelector('.space-preview');
  preview.hidden = !name && !mantra;
  preview.querySelector('strong').textContent = spaceGreeting({name, mantra}).fullGreeting;
  preview.querySelector('p').textContent = mantra;
}

function spaceDialog() {
  const s = currentSpace();
  const choices = Object.entries(Retiro.perfectIcons).map(([key, label]) =>
    `<label class="habit-choice" title="${label}" data-perfect="${key}">
      <input type="radio" name="perfectIcon" value="${key}" aria-label="${label}" ${key === s.perfectIcon ? 'checked' : ''}>
      <span>${icon(key)}</span></label>`
  ).join('');
  modal('Meu espaço', 'space-form',
    '<label>Seu nome<input name="spaceName" maxlength="40" value="' + esc(s.name) + '" placeholder="Ex.: Maicon" autocomplete="off"></label>' +
    '<label>Mantra ou frase pessoal<input name="mantra" maxlength="120" value="' + esc(s.mantra) + '" placeholder="Ex.: Um passo por dia, sem pressa." autocomplete="off"></label>' +
    '<div class="space-preview" hidden><small>Prévia do Diário</small><strong></strong><p></p></div>' +
    '<fieldset class="perfect-icon-picker"><legend>Ícone de dia perfeito · <output data-choice-label="perfectIcon">' + esc(Retiro.perfectIcons[s.perfectIcon]) + '</output></legend>' +
    '<div class="habit-choices">' + choices + '</div></fieldset>' +
    '<label>Início da semana<select name="weekStart"><option value="1"' + (s.weekStart === 1 ? ' selected' : '') + '>Segunda-feira</option>' +
    '<option value="0"' + (s.weekStart === 0 ? ' selected' : '') + '>Domingo</option></select></label>' +
    save);
  updateSpacePreview($('#space-form'));
}

function feedbackSummary() {
  const sound = localStorage.getItem('monk.sound') === 'on';
  const volume = localStorage.getItem('monk.volume') ?? '40';
  const effects = localStorage.getItem('monk.effects') !== 'off';
  return (sound ? 'Volume ' + volume + '%' : 'Som desligado') + ' · Efeitos ' + (effects ? 'ligados' : 'desligados');
}

function appInfo() {
  let version;
  try { version = (window.MacRetiro || window.AndroidRetiro)?.appVersion?.(); }
  catch { /* Settings remain usable without package metadata. */ }
  const label = typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version)
    ? '<span class="app-version">Versão ' + esc(version) + '</span>' : '';
  return '<footer class="app-info"><span class="brandmark"><img src="assets/monkey.png" width="27" height="24" alt=""></span>' +
    '<div><span class="app-name">Monk Habit Tracker</span>' + label + '</div></footer>';
}

function settingsScreen() {
  const style = {prism:'Prisma', glass:'Glass', studio:'Studio'}[document.documentElement.dataset.style];
  const layout = {list:'Lista',grid:'Grade',compact:'Compacto'}[diaryLayout()];
  const mode = {light:'Claro',dark:'Escuro'}[localStorage.getItem('monk.theme')] || 'Sistema';
  return header('Ajustes') + '<div class="diary-settings">' +
    optionCard('appearance', 'Aparência', 'sun', style + ' · ' + mode + ' · ' + layout) +
    optionCard('feedback', 'Sons e efeitos', 'headphones', feedbackSummary()) +
    optionCard('space', 'Meu espaço', perfectDayIcon(), spaceSummary()) +
    (window.AndroidRetiro?.canPinWidget?.() ? optionCard('widgets', 'Widgets', 'widget', 'Atalhos na tela inicial') : '') +
    optionCard('pairing', 'Sincronização e backup', 'sync', 'Vincular, exportar ou restaurar o diário') + '</div>' + appInfo();
}

function editRoutine() {
  const roster = Retiro.routine(data, today);
  const labels = orderedWeekdays();
  const nums = orderedWeekdayNumbers();
  const options = roster.map((h, i) => {
    const move = (action, label, arrow, disabled) =>
      `<button type="button" class="iconbtn" data-act="${action}:${h.id}" aria-label="${label} · ${esc(h.name)}" ${disabled ? 'disabled' : ''}>${arrow}</button>`;
    const frequency = Retiro.paused(h,today) ? 'Pausado até ' + shortDate(h.pausedUntil) : h.weeklyGoal ? h.weeklyGoal + ' dias por semana' : h.trackingOnly ? 'Apenas registrar (sem meta)' : h.weekdays ? labels.filter((_, d) => h.weekdays.includes(nums[d])).join(' · ') : 'Todos os dias';
    const periodLabel = h.period && Retiro.habitPeriods[h.period] ? Retiro.habitPeriods[h.period] + ' · ' : '';
    return `<div class="routine-row">${optionCard('edit:' + h.id, h.name, symbol(h), periodLabel + frequency, h)}
      ${move('moveUp','Mover para cima','↑',i === 0)}${move('moveDown','Mover para baixo','↓',i === roster.length - 1)}</div>`;
  }).join('');
  const archived = Retiro.archived(data,today);
  const restore = archived.map(h => optionCard('unarchive:' + h.id,h.name,symbol(h),'Reativar hoje',h)).join('');
  const search = roster.length + archived.length >= 6
    ? '<input type="search" id="routine-search" aria-label="Buscar hábito" placeholder="Buscar hábito" autocomplete="off"><output id="routine-result" role="status"></output>' : '';
  modal('Editar rotina', 'routine-editor', search + options + (restore ? '<h3>Arquivados</h3>' + restore : '') +
    btn('pick', 'Adicionar hábito', 'secondary', 'plus'));
  const field = $('#routine-search');
  if (!field) return;
  const rows = [...field.form.querySelectorAll('.option-card')].map(button => ({
    row:button.closest('.routine-row') || button, name:normalizeText(button.querySelector('strong').textContent)
  }));
  field.addEventListener('input', () => {
    const query = normalizeText(field.value.trim());
    field.form.classList.toggle('searching', Boolean(query));
    let count = 0;
    for (const {row,name} of rows) {
      row.hidden = !name.includes(query);
      if (!row.hidden) count++;
    }
    const heading = field.form.querySelector('h3');
    if (heading) heading.hidden = !field.form.querySelector('[data-act^="unarchive:"]:not([hidden])');
    $('#routine-result').textContent = !query ? '' : !count ? 'Nenhum hábito encontrado. Tente outro nome.' :
      count === 1 ? '1 hábito' : count + ' hábitos';
  });
  field.form.addEventListener('submit', e => {
    e.preventDefault();
    const visible = rows.filter(item => !item.row.hidden);
    if (visible.length === 1) visible[0].row.querySelector('[data-act^="edit:"]')?.click();
  });
}

function correctable(h) {
  return ['count','dose'].includes(Retiro.entryMode(h));
}

function diary() {
  const list = habits(data, selected);
  if (document.documentElement.dataset.style === 'glass') return glassDiary(list);
  if (document.documentElement.dataset.style === 'studio') return studioDiary(list);
  return prismDiary(list);
}

const historyLabels = {
  weekly: 'Dia da meta semanal', weeklyPartial: 'Progresso parcial da meta semanal',
  recorded: 'Ocorrência registrada', optional: 'Sem ocorrência',
  done: 'Meta atingida', empty: 'Sem registro', partial: 'Meta parcial',
  rest: 'Descanso programado', inactive: 'Hábito inativo', future: 'Dia futuro'
};

const shortDateFormat = new Intl.DateTimeFormat('pt-BR', {day:'numeric', month:'short', timeZone:'UTC'});
const shortDateCache = new Map();
const shortDate = d => {
  let hit = shortDateCache.get(d);
  if (hit === undefined) {
    hit = shortDateFormat.format(new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12))).replace(' de ', ' ').replace('.', '');
    if (shortDateCache.size > 600) shortDateCache.clear();
    shortDateCache.set(d, hit);
  }
  return hit;
};
const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function historyScreen() {
  const switcher = [['today','Hoje'], ['week','Semana'], ['month','Mês'], ['overall','Geral']].map(([mode, label]) =>
    `<button type="button" data-act="historyMode:${mode}" aria-pressed="${mode === historyMode}">${label}</button>`).join('');
  let content;
  if (historyMode === 'today') content = todayStats();
  else if (historyMode === 'month') {
    const month = Retiro.historyPeriod(historyDate,'month',weekStartDay());
    content = periodControl(month,fmt(month.start,{month:'long',year:'numeric'})) + historyCards(month,'month');
  } else if (historyMode === 'overall') content = overallScreen();
  else {
    const period = Retiro.historyPeriod(historyDate, 'week', weekStartDay());
    const style = document.documentElement.dataset.style;
    if (style === 'glass') content = glassWeek(period, switcher, expandedWeekHabit, comparingWeeks);
    else if (style === 'studio') content = studioWeek(period, switcher, expandedWeekHabit, comparingWeeks);
    else content = prismWeek(period, switcher, expandedWeekHabit, comparingWeeks);
  }
  return header('Estatísticas') + `<section class="history-view stats-view"><div class="history-mode" role="group" aria-label="Período das estatísticas">${switcher}</div>${content}</section>`;
}

let cloud, linkedCode, cloudJob, cloudLast = 0, cloudMessage = '', cloudChanged = false;
let pendingRestore;
function cloudStatus(message) {
  cloudMessage = message;
  const element = $('#cloud-status');
  if (element) element.textContent = message;
}
function cloudControls() {
  const form = cloud ? '<button class="secondary" data-act="cloudSync">Sincronizar agora com a nuvem</button> <button class="secondary" data-act="cloudCode">Mostrar código de recuperação</button>' :
    '<form id="cloud-link"><label>Código de recuperação<input name="recovery" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><button class="primary">Vincular este aparelho</button></form>';
  return '<section class="config"><h2>Diário no Supabase</h2><p>' +
    (cloud ? 'Aparelho vinculado. Os registros também ficam salvos aqui para uso sem internet.' :
      'Use o mesmo código no Galaxy e no Mac. Ao vincular, os históricos dos aparelhos serão reunidos.') +
    '</p>' + form + '<p id="cloud-status" class="status" role="status">' + esc(cloudMessage) + '</p></section>' +
    '<section class="config"><h2>Cópia do histórico</h2><p>Guarde o arquivo JSON em um lugar privado. Ele contém seus hábitos e registros e pode ser restaurado em outro aparelho.</p>' +
    '<button class="secondary" data-act="exportDiary">Exportar cópia</button> <button class="secondary" data-act="importDiary">Restaurar arquivo</button></section>';
}
let cloudTimer, localTimer, localSnapshot, localRevision='', localFailures=0, cloudFailures=0;
const syncMetrics = {local:[],cloud:[]};
window.monkSyncMetrics = syncMetrics;
function recordExchange(channel,start,revision,sent,received) {
  const samples=syncMetrics[channel];
  samples.push({ms:Math.round(Date.now()-start),revision,sent,received});
  if (samples.length>50) samples.shift();
}
function updateDiaryNotice(button, hidden, label) {
  if (hidden === button.hidden && (hidden || !label || label === button.textContent)) return;
  const moveFocus = hidden && button === document.activeElement;
  if (label && !hidden && label !== button.textContent) button.textContent = label;
  button.hidden = hidden;
  if (moveFocus) {
    const next = $('.diary-notices button:not([hidden])') || $('#main h1');
    next?.focus({preventScroll:true});
  }
}

function syncNotice() {
  const el=$('#sync-notice');
  if (!el) return;
  const failed=cloudFailures>=2 || localFailures>=2;
  const pending=(cloud && cloudFailures && cloudChanged) || (localFailures && localSnapshot !== data && (pair || isMac));
  updateDiaryNotice(el, !(failed || pending) || tab!=='diary' || !!recoveryState,
    failed ? 'Sincronização pendente · Tentar novamente' : 'Salvo aqui · Envio pendente');
}
function scheduleLocalSync() {
  clearTimeout(localTimer);
  if (isMac || pair) localTimer=setTimeout(()=>void sync(),250);
}
async function syncCloud(force = false) {
  if (recoveryState || !cloud || cloudJob || (!force && Date.now() - cloudLast < 60000)) return;
  cloudLast = Date.now();
  cloudChanged = false;
  const snapshot = data;
  const started=Date.now();
  cloudJob = cloud.sync(snapshot);
  let success = false;
  try {
    const incoming = await cloudJob;
    const next = incoming===snapshot ? data : merge(data, incoming);
    if (next!==data && Object.keys(next).some(k => next[k] !== data[k])) {
      store(next);
      if (tab !== 'sync') refreshAfterDialog();
      if (isMac || pair) scheduleLocalSync();
    }
    const stamp = new Date().toLocaleString('pt-BR');
    localStorage.setItem('monk.cloudConfirmed', stamp);
    cloudStatus('Sincronizado em ' + stamp + '.');
    success = true;
    cloudFailures=0;
    if (cloud.stats) recordExchange('cloud',started,cloud.stats.revision,cloud.stats.sent,cloud.stats.received);
  } catch {
    cloudFailures++;
    cloudChanged = true;
    cloudStatus('Salvo neste aparelho. Aguardando nova tentativa com o Supabase.' +
      (localStorage.getItem('monk.cloudConfirmed') ? ' Última confirmação em ' + localStorage.getItem('monk.cloudConfirmed') + '.' : ''));
  } finally {
    cloudJob = null;
    syncNotice();
    if (cloudChanged && success) queueCloud();
  }
}
function queueCloud() {
  cloudChanged = true;
  clearTimeout(cloudTimer);
  if (cloud && !cloudJob) cloudTimer=setTimeout(()=>void syncCloud(true),350);
}
async function initCloud() {
  if (recoveryState) return;
  const saved = localStorage.getItem('monk.cloudCode') || await window.MacRetiro?.cloudCode?.();
  if (saved) {
    cloud = await MonkCloud.open(saved, merge);
    linkedCode = saved.trim();
    if (tab === 'sync') render();
    await syncCloud(true);
  }
}
function readBackup(raw) {
  if (typeof raw !== 'string') return;
  try {
    const restored = merge(JSON.parse(raw));
    const count = Object.keys(restored).length;
    if (!count) throw Error();
    pendingRestore = restored;
    modal('Restaurar histórico', 'restore-diary',
      '<p><strong>' + number(count) + (count === 1 ? ' registro' : ' registros') + ' no arquivo</strong></p>' +
      '<p>O Monk combina o arquivo com este diário e mantém a versão mais recente de cada registro.</p>' +
      '<button class="primary">Restaurar histórico</button>');
  } catch { toast('Arquivo inválido ou vazio. Seu diário foi preservado.'); }
}
window.monkBackupResult = (kind, value) => {
  if (kind === 'import') readBackup(value);
  else toast(kind === 'saved' ? 'Cópia do histórico exportada.' : 'Não foi possível acessar o arquivo.');
};
function recoveryScreen() {
  $('nav').innerHTML='';
  const local = isMac ? btn('latestBackup','Usar última cópia válida','primary') :
    isAndroid && Object.keys(data).length ? btn('deviceBackup','Usar cópia do aparelho','primary') : '';
  $('#main').innerHTML = header('Recuperar diário') +
    '<section class="config diary-recovery"><p role="alert">Não foi possível ler o diário. A sincronização está pausada. Seus dados originais foram preservados.</p>' +
    '<div class="recovery-actions">' + local +
    btn('importDiary',local ? 'Escolher outro arquivo' : 'Escolher arquivo de backup',local ? 'secondary' : 'primary') +
    btn('exportDiary','Exportar original','secondary') + '</div></section>';
}
async function backupAction(exporting) {
  if (isMac) {
    try {
      if (exporting) {
        if (await MacRetiro.exportDiary(recoveryState ? recoveryState.raw : JSON.stringify(data),!!recoveryState)) toast('Cópia do histórico exportada.');
      } else readBackup(await MacRetiro.importDiary());
    } catch { toast('Não foi possível acessar o arquivo.'); }
  } else if (isAndroid) {
    if (exporting) AndroidRetiro.exportDiary(recoveryState?.raw ?? JSON.stringify(data));
    else AndroidRetiro.importDiary();
  }
}
function connection() {
  const heading = header('Sincronizar', btn('backSettings','Ajustes','text-button','left'));
  return heading + cloudControls() + localConnection();
}

function localConnection() {
  const state = '<p id="sync-state" class="status" role="status">' + esc(syncStatus) + '</p>';
  if (isMac) {
    const info = pairingInfo;
    const ips = (info?.addresses || []).filter(ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
    return `<section class="config"><h2>Conectar seu Galaxy</h2>
      <p>Conecte os aparelhos ao mesmo Wi-Fi. No Galaxy, abra Sincronizar e informe os dados deste Mac.</p>
      <dl class="pair-values"><dt>Endereço do Mac</dt><dd><code>${esc(info ? ips.join(' ou ') || 'Conecte o Mac ao Wi-Fi' : 'Buscando endereço…')}</code></dd>
      <dt>Código de pareamento</dt><dd><code>${esc(info?.secret || 'Aguardando código…')}</code></dd></dl>
      <p class="sub">Mantenha o Monk aberto no Mac durante a sincronização.</p>
      ${info?.error ? '<p class="status" role="alert">' + esc(info.error) + '</p>' : ''}${state}</section>`;
  }
  return '<section class="config"><h2>Conectar ao Mac</h2><p>Na mesma rede Wi-Fi, abra Sincronizar no Mac e insira os dados abaixo.</p><form id="pair-form"><label>Endereço do Mac<input name="host" placeholder="192.168.1.10" autocomplete="off" spellcheck="false" maxlength="15" required value="' + esc(pair?.host || '') + '"></label><label>Código de pareamento<input name="code" type="password" autocomplete="off" required maxlength="32" value="' + esc(pair?.code || '') + '"></label><div class="pair-actions"><button class="primary">Sincronizar agora</button></div></form>' + state + '</section>';
}

function toggleWeekHabitRow(previousId, nextId) {
  if (previousId) {
    const prevBtn = actionElement('weekHabit:' + previousId);
    if (prevBtn) {
      prevBtn.setAttribute('aria-expanded', 'false');
      prevBtn.removeAttribute('aria-controls');
      prevBtn.closest('.mw-row')?.querySelector('.mw-detail')?.remove();
    }
  }
  if (!nextId) return true;
  const nextBtn = actionElement('weekHabit:' + nextId);
  const rowEl = nextBtn?.closest('.mw-row');
  if (!nextBtn || !rowEl) return false;
  const period = Retiro.historyPeriod(historyDate, 'week', weekStartDay());
  const report = Retiro.weekReport(data, period, today, true);
  const row = report.rows.find(r => r.id === nextId);
  if (!row) return false;
  nextBtn.setAttribute('aria-expanded', 'true');
  nextBtn.setAttribute('aria-controls', 'week-detail-' + nextId);
  rowEl.querySelector('.mw-detail')?.remove();
  rowEl.insertAdjacentHTML('beforeend', weekHabitDetail(row, report.dates));
  nextBtn.scrollIntoView?.({block:'nearest'});
  return true;
}

function actionElement(action) {
  return action ? document.querySelector('[data-act="' + CSS.escape(action) + '"]') : null;
}

// Cloud updates and day changes can affect more than the edited card.
let pendingRefresh = false;
function refreshAfterDialog() {
  if (dialog.open) pendingRefresh = true;
  else render();
}

function render(focusAction = null) {
  pendingRefresh = false;
  disconnectMaps();
  if (recoveryState) {recoveryScreen();return;}
  syncNotice();
  const focused = document.activeElement;
  const restore = focusAction || ($('#main').contains(focused) ? focused.dataset.act : null);
  const wasHeading = focused.matches('h1');
  if (!$('nav').childElementCount) {
    $('nav').innerHTML = nav.map(([id, name, glyph], i) =>
      `<button type="button" data-act="nav:${id}" title="${name}${isMac ? ' · ⌘' + (i + 1) : ''}">${icon(glyph)}<span>${name}</span></button>`
    ).join('');
  }
  for (const item of $('nav').children) {
    if (item.dataset.act === 'nav:' + (tab === 'sync' ? 'settings' : tab)) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  $('#main').innerHTML = tab === 'diary' ? diary() : tab === 'history' ? historyScreen() : tab === 'settings' ? settingsScreen() : connection();
  if (tab === 'history' && historyMode === 'overall' && !showMonth) observeMaps();
  if (tab === 'diary' && selected === today && !Retiro.routine(data,today).length && !Retiro.archived(data,today).length) {
    $('#main > section')?.classList?.add('first-use');
    const empty = $('#main .empty, #main .gl-empty p, #main .st-empty p');
    if (empty) empty.textContent = 'Escolha uma sugestão ou toque em + para criar seu primeiro hábito.';
    $('#main').insertAdjacentHTML('beforeend', suggestions());
  }
  if (tab === 'diary') {
    const add = $('#main [data-act="pick"]');
    if (add) {
      add.title = isMac ? 'Adicionar hábito · ⌘N' : 'Adicionar hábito · Ctrl+N';
      add.setAttribute('aria-keyshortcuts',isMac ? 'Meta+n' : 'Control+n');
    }
    const voice = $('#main [data-act="voice"]');
    if (voice) {
      voice.title = isMac ? 'Falar · ⌘J para digitar' : 'Falar · Ctrl+J para digitar';
    }
    const routine = $('#main [data-act="routine"]');
    if (routine) {
      routine.title = isMac ? 'Editar rotina (⌘K)' : 'Editar rotina (Ctrl+K)';
      routine.setAttribute('aria-keyshortcuts',isMac ? 'Meta+k' : 'Control+k');
    }
  }
  if (tab === 'diary' && monthOrigin)
    $('#main').insertAdjacentHTML('afterbegin', btn('returnMonth','Voltar ao mês','text-button','left'));
  if (restore && !dialog.open) {
    const replacement = actionElement(restore) ||
      (restore.startsWith('week:') && actionElement('day:' + selected));
    (replacement && !replacement.disabled ? replacement : $('nav [aria-current]')).focus({preventScroll: true});
  }
  if (wasHeading) $('#main h1').focus({preventScroll: true});
  if (focused.id === 'history-date') $('#history-date')?.focus({preventScroll: true});
}

function fieldError(input, message) {
  input.setCustomValidity(message);
  input.reportValidity();
  input.focus();
}

function updateAppearancePreview(form) {
  const preview = form?.querySelector('.habit-preview');
  if (!preview) return;
  const appearance = readAppearance(form);
  const name = form.elements.namedItem('quick')?.value || form.elements.namedItem('name')?.value;
  const type = form.elements.namedItem('type')?.value;
  const base = form.id === 'habit-form' && editingBaseIcon;
  const glyph = appearance.icon || base || (type === 'dose' ? 'water' : inferIcon(name, type));
  const identity = JSON.stringify([glyph,appearance.badge,appearance.color]);
  if (preview.dataset.identity === identity && form.elements.quick && document.activeElement === form.elements.quick) return;
  preview.dataset.identity = identity;
  preview.innerHTML = appearance.badge ? `<span class="habit-badge" aria-hidden="true">${esc(appearance.badge)}</span>` : icon(glyph);
  if (appearance.color) preview.dataset.habitColor = appearance.color;
  else delete preview.dataset.habitColor;
  const badgeOut = form.querySelector('[data-choice-label="badge"]');
  if (badgeOut) badgeOut.textContent = appearance.badge || 'Desativado';
  const clearBtn = form.querySelector('[data-clear-badge]');
  if (clearBtn) clearBtn.hidden = !form.elements.namedItem('badge')?.value?.trim();
  for (const chip of form.querySelectorAll('[data-pick-badge]')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.pickBadge === appearance.badge));
  }
}

dialog.addEventListener('keydown', e => {
  if ($('#map-week') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    $('#map-week .map-period ' + (e.key === 'ArrowLeft' ? 'button:first-child' : 'button:last-child')).click();
    return;
  }
  if (e.key === 'Enter' && e.target.matches('[data-icon-search]') && !e.isComposing) {
    e.preventDefault();
    e.target.closest('fieldset').querySelector('.habit-choice:not([hidden]) input')?.focus();
  }
});

dialog.addEventListener('input', e => {
  if (e.target.matches('[data-icon-search]')) {
    const group = e.target.closest('fieldset');
    const query = normalizeText(e.target.value.trim());
    const choices = group.querySelectorAll('.habit-choice');
    for (const choice of choices) choice.hidden = !normalizeText(choice.title).includes(query);
    group.querySelector('[data-no-icons]').hidden = Boolean(group.querySelector('.habit-choice:not([hidden])'));
    return;
  }
  if (e.target.id === 'routine-search') return;
  const form = e.target.form;
  for (const field of form?.elements || []) field.setCustomValidity?.('');
  if (form?.id === 'space-form') updateSpacePreview(form);
  else updateAppearancePreview(form);
});

function modal(title, form, body) {
  if (form !== 'restore-diary') pendingRestore = null;
  if (!dialog.open) {
    MonkFeedback.clear?.();
    modalOrigin = document.activeElement.dataset.act;
  }
  $('#panel').innerHTML = '<div class="modal-head"><h2 id="modal-title">' + esc(title) + '</h2>' + iconBtn('close', 'Fechar', 'close') + '</div><form id="' + form + '">' + body + '</form>';
  if (!dialog.open) dialog.showModal();
  if (form === 'archive-form') dialog.querySelector('form [data-act="close"]').focus();
}

dialog.addEventListener('close', () => {
  // A newer dialog may already be open when the queued close event arrives.
  if (dialog.open) return;
  pendingRestore = null;
  if (pendingRefresh) render();
  const target = actionElement(modalOrigin) || $('nav [aria-current]');
  target?.focus({preventScroll: true});
});

const save = '<button class="primary" type="submit">Salvar</button>';
let editingId, editingSeen, editingBaseIcon, editingDate, editingUnit, editingLog;

function edit(h, draft) {
  const creating = !h;
  h ??= draft;
  editingId = h?.id || newId();
  const currentType = h?.type ? Retiro.entryMode(h) : 'check';
  editingBaseIcon = h?.icon;
  const types = [['check','Check diário'], ['dose','Água / doses'], ['target','Meta diária'],
    ['count','Quantidade diária'], ['avoid','Evitar no dia']];
  const goalChips = [
    ['10', 'páginas', '10 pág'],
    ['30', 'min', '30 min'],
    ['3', 'L', '3 L'],
    ['15', 'min', '15 min'],
    ['5', 'km', '5 km']
  ];
  modal(
    creating ? 'Criar hábito' : 'Editar hábito',
    'habit-form',
    '<label>Nome<input autofocus required maxlength="80" name="name" value="' + esc(h?.name || '') + '" placeholder="Ex.: Caminhar no parque"></label>' +
    periodField(h?.period || '') +
    frequencyFields(h) +
    '<label>Como registrar<select name="type">' + types.map(([v, label]) =>
      '<option value="' + v + '"' + (currentType === v ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
    '<div data-count><div class="goal-row"><label>Meta diária<input type="number" min="0.001" max="1000000" step="0.001" name="goal" required value="' + (h?.goal || 10) + '"></label>' +
    '<label>Unidade<input maxlength="24" name="unit" required value="' + esc(h?.unit || '') + '" placeholder="páginas, L, min…"></label></div>' +
    '<div class="goal-presets">' + goalChips.map(([g, u, txt]) =>
      '<button type="button" class="chip" data-goal-preset="' + g + '|' + u + '">' + txt + '</button>'
    ).join('') + '</div></div>' +
    '<label data-dose>Volume por toque (ml)<input type="number" name="doseMl" min="1" max="1000000" step="1" required value="' + (h?.doseMl ?? 500) + '"></label>' +
    (window.MonkReminders?.fields(editingId) || '') +
    appearancePicker(h?.appearance, h?.icon || 'spark') +
    save + (!creating ? (Retiro.paused(h,today) ? btn('resume:' + h.id, 'Retomar hoje', 'secondary') :
      btn('pause:' + h.id, 'Pausar até…', 'secondary')) + btn('archive:' + h.id, 'Arquivar hábito', 'text-button') : '')
  );
  typeFields(false);
  const form = $('#habit-form');
  const input = !creating && !form.elements.goal.disabled ? form.elements.goal : form.elements.name;
  input.focus();
  input.select();
}

function typeFields(suggestDefaults = true) {
  const form = $('#habit-form');
  if (!form) return;
  const tracking = form.elements.frequency.value === 'tracking';
  const typeLabel = form.elements.type.closest('label');
  typeLabel.style.display = tracking ? 'none' : '';
  form.elements.type.disabled = tracking;
  const val = tracking ? 'check' : form.elements.type.value;
  const dose = val === 'dose';
  const show = ['count', 'target', 'dose'].includes(val);
  const doseLabel = form.querySelector('[data-dose]');
  doseLabel.hidden = !dose;
  doseLabel.style.display = dose ? '' : 'none';
  form.elements.doseMl.disabled = !dose;
  if (dose && suggestDefaults) {
    if (!form.elements.unit.value || !Retiro.volumeScale(form.elements.unit.value)) form.elements.unit.value = 'L';
    if (Number(form.elements.goal.value) === 10 || !form.elements.goal.value) form.elements.goal.value = 3;
  }
  form.querySelectorAll('[data-count]').forEach(block => {
    block.style.display = show ? 'grid' : 'none';
    block.style.gap = '8px';
    block.querySelectorAll('input').forEach(inp => inp.disabled = !show);
  });
}

function openMonthDay(button, date) {
  const viewingMonth = historyMode === 'month' || (historyMode === 'overall' && showMonth);
  if (tab !== 'history' || !viewingMonth || !Retiro.validDay(date) ||
      date > today || date.slice(0,7) !== historyDate.slice(0,7)) return;
  const id = button.dataset.act.split(':')[2];
  const habit = habits(data,date).find(h => h.id === id);
  if (!habit) return;
  if ($('#month-action')?.value === 'diary') {
    monthOrigin = button.dataset.act;
    selected = date;
    activePeriodFilter = 'all';
    void navigate('diary');
    const target = $('#main [data-habit="' + id + '"] button');
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'center'});
    return;
  }
  if (habit.type === 'count') {
    openTotal(habit,date);
  } else {
    const done = habit.total >= habit.goal;
    const action = habit.trackingOnly ? (done ? 'Remover ocorrência' : 'Registrar ocorrência') :
      done ? 'Desmarcar' : 'Marcar como feito';
    const status = habit.trackingOnly ? (done ? 'Ocorrência registrada' : 'Sem ocorrência') :
      done ? 'Meta atingida' : 'Sem registro';
    modal(habit.name, 'month-check', '<p>' + fmt(date, {weekday:'long', day:'numeric', month:'long',year:'numeric'}) +
      ' · ' + status + '</p><button class="primary" type="submit">' + action + '</button>' + btn('close','Cancelar'));
    const form = $('#month-check');
    form.addEventListener('submit', e => {
      e.preventDefault();
      e.stopPropagation();
      if (!form.isConnected || !dialog.open) return;
      const current = habits(data,date).find(h => h.id === id);
      if (!current || date > today || current.type !== habit.type || current.goal !== habit.goal ||
          current.unit !== habit.unit || current.total !== habit.total || current.trackingOnly !== habit.trackingOnly) {
        dialog.close();
        render();
        toast('O registro mudou. Confira o dia antes de tentar novamente.');
        return;
      }
      try {
        registerHabit(current,date,'toggle');
        dialog.close();
      } catch (error) { handleDiaryError(error); }
    });
  }
  modalOrigin = button.dataset.act;
}

function openTotal(current, date = selected) {
  const id = current.id;
  editingId = id;
  editingDate = date;
  editingUnit = current.unit;
  editingLog = data['log/' + id + '/' + date];
  editingSeen = Retiro.contributions(data, id, editingDate, editingUnit);
  modal(current.name, 'log-form', '<label>Total do dia em ' + esc(current.unit) + '<input type="number" name="total" min="0" max="1000000" step="0.001" autofocus required value="' + current.total + '"></label><p class="sub">Meta de ' + number(current.goal) + ' ' + esc(current.unit) + ' em ' + fmt(date, {day: 'numeric', month: 'long'}) + '.</p>' + save);
  $('#log-form input').select();
}

function registerHabit(current, date, action) {
  const {id,name,unit,total,goal} = current;
  if (action === 'log' || action === 'count') return openTotal(current,date);
  editingSeen = undefined;
  if (action !== 'dose') {
    write('log/' + id + '/' + date, total >= goal ? 0 : goal);
    return;
  }
  const amount = Retiro.doseAmount(current);
  if (amount + total > 1000000) { toast('Limite diário atingido.'); return; }
  write('voice/' + newId() + '/' + date, {id, unit, amount, cancelled:false});
  toast(name + ' · ' + number(total + amount) + ' de ' + number(goal) + ' ' + unit + (total + amount >= goal ? ' · Meta atingida' : ''));
}

async function navigate(id) {
  if (recoveryState) return;
  const changed = tab !== id;
  tab = id;
  render();
  window.scrollTo(0, 0);
  if (changed) {
    const title = $('#main h1');
    title.tabIndex = -1;
    title.focus({preventScroll: true});
    MonkFeedback.enter($('#main'));
  }
  if (id === 'sync' && window.MacRetiro) {
    try { pairingInfo = await MacRetiro.pairing(); }
    catch { pairingInfo = {error: 'Não foi possível obter os dados. Abra Sincronizar novamente.'}; }
    // Pairing can finish after the user has started typing a recovery code.
    if (tab === 'sync') {
      const section = $('#sync-state')?.closest('section');
      if (section) section.outerHTML = localConnection();
    }
  }
}

// Choose the gesture from its initial direction and commit it on release.
function enableHabitHold(main) {
  let press = null;
  let suppressClick = false;

  function cancel() {
    if (!press) return;
    cancelAnimationFrame(press.frame);
    press.card.classList.remove('habit-holding', 'habit-moving');
    press.target?.classList.remove('habit-drop-before', 'habit-drop-after');
    press.preview?.remove();
    const id = press.id;
    press = null;
    if (main.hasPointerCapture(id)) main.releasePointerCapture(id);
  }

  function updateTarget() {
    const {card, cards, x, y, preview} = press;
    preview.style.transform = `translate(${x + 12}px, ${y - 32}px)`;
    const hit = document.elementFromPoint(x, y)?.closest('[data-habit]');
    const target = cards.includes(hit) && hit !== card ? hit : null;
    if (target === press.target) return;
    press.target?.classList.remove('habit-drop-before', 'habit-drop-after');
    press.target = target;
    target?.classList.add(cards.indexOf(card) < cards.indexOf(target) ? 'habit-drop-after' : 'habit-drop-before');
  }

  function scrollWhileDragging() {
    if (!press?.preview) return;
    if (!press.card.isConnected) return cancel();
    const navTop = $('nav').getBoundingClientRect().top;
    const bottom = getComputedStyle($('nav')).position === 'fixed' && navTop > 0 ? navTop : innerHeight;
    const step = press.y < 48 ? -10 : press.y > bottom - 48 ? 10 : 0;
    if (step) {
      window.scrollBy(0, step);
      updateTarget();
    }
    press.frame = requestAnimationFrame(scrollWhileDragging);
  }

  function editDistanceReached(x, y) {
    const dx = x - press.startX;
    const threshold = Math.min(52, Math.max(16, innerWidth - press.startX - 4));
    return dx >= threshold && dx > Math.abs(y - press.startY);
  }

  function startDrag(editing) {
    suppressClick = true;
    main.setPointerCapture(press.id);
    press.editing = editing;
    press.card.classList.add('habit-moving');
    const preview = document.createElement('div');
    preview.className = 'habit-drag-label';
    preview.setAttribute('aria-hidden', 'true');
    preview.textContent = press.card.querySelector('strong, .stats-name, h2, .mw-name b, th')?.textContent;
    document.body.append(preview);
    press.preview = preview;
    if (!editing) scrollWhileDragging();
  }

  document.addEventListener('pointerdown', event => {
    cancel();
    suppressClick = false;
    if (!event.isPrimary || event.button !== 0) return;
    const card = event.target.closest('[data-habit]');
    if (!card || !main.contains(card)) return;
    const cards = [...card.parentElement.children].filter(el => el.hasAttribute('data-habit') &&
      (!window.getMonkCompletedBottom?.() || el.dataset.done === card.dataset.done));
    if (event.target.closest('.today-action, [data-act^="prismLess:"], [data-act^="prismMore:"], .gl-step, .st-step, .pr-step')) return;
    const handle = event.target.closest('[data-reorder-handle]');
    press = {id:event.pointerId, x:event.clientX, y:event.clientY, startX:event.clientX, startY:event.clientY,
      heldAt:performance.now() + 350, card, cards, handle};
    card.classList.add('habit-holding');
  }, true);

  document.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId) return;
    press.x = event.clientX;
    press.y = event.clientY;
    if (!press.preview) {
      const dx = press.x - press.startX, dy = press.y - press.startY;
      if (Math.hypot(dx, dy) <= 8) return;
      suppressClick = true;
      const held = performance.now() >= press.heldAt;
      const editing = held && dx > Math.abs(dy) * 1.2;
      if (!editing && ((!held && !press.handle) || press.cards.length < 2)) return cancel();
      startDrag(editing);
    }
    if (press.editing) {
      const label = press.preview;
      label.textContent = editDistanceReached(press.x, press.y) ? 'Solte para editar' : 'Arraste para a direita';
      label.style.transform = `translate(${Math.min(press.x + 12, innerWidth - label.offsetWidth - 4)}px, ${Math.max(4, press.y - 42)}px)`;
    } else {
      updateTarget();
    }
  }, true);
  // Let an ordinary swipe scroll natively. Once the hold is ready, keep the
  // WebView from claiming the first touchmove and cancelling our pointer.
  main.addEventListener('touchmove', event => {
    if (event.cancelable && press && (press.preview || performance.now() >= press.heldAt || press.handle)) event.preventDefault();
  }, {passive:false});
  document.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    // A stationary touch can still produce a normal click after the hold delay.
    const openEditor = press.editing && editDistanceReached(event.clientX, event.clientY);
    if (press.preview && !press.editing) {
      press.x = event.clientX;
      press.y = event.clientY;
      updateTarget();
    }
    const {card, cards, target} = press;
    cancel();
    if (!card.isConnected || document.hidden || document.querySelector('dialog[open]')) return;
    if (openEditor) {
      const habit = Retiro.routine(data, day()).find(h => h.id === card.dataset.habit);
      if (habit) edit(habit);
      else toast('Este hábito foi arquivado.');
      return;
    }
    if (!target) return;
    const ids = cards.map(el => el.dataset.habit);
    const from = cards.indexOf(card), to = cards.indexOf(target);
    ids.splice(to, 0, ...ids.splice(from, 1));
    try { write('routineOrder', Retiro.reorderedRoutine(data, ids)); }
    catch (error) { handleDiaryError(error); return; }
    toast('Ordem dos hábitos salva.');
  }, true);
  for (const type of ['pointercancel', 'lostpointercapture']) {
    document.addEventListener(type, event => {
      if (press?.id === event.pointerId && (type === 'pointercancel' || event.target === main)) cancel();
    }, true);
  }
  window.addEventListener('scroll', () => { if (!press?.preview) cancel(); }, true);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') cancel(); });
  main.addEventListener('contextmenu', event => {
    if (press?.card.contains(event.target) || press?.preview) event.preventDefault();
  });
  // Some WebViews send a compatibility click after the editor already has focus.
  document.addEventListener('click', event => {
    if (suppressClick && event.detail > 0) {
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}
enableHabitHold($('#main'));

$('#main').addEventListener('focusin', event => {
  const day = event.target.closest('.month-day');
  if (!day || day.disabled || day.tabIndex === 0) return;
  const old = day.parentElement.querySelector('[tabindex="0"]');
  if (old) old.tabIndex = -1;
  day.tabIndex = 0;
});

$('#main').addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const cell = event.target.closest('.month-day');
  if (cell) {
    const buttons = Array.from(cell.parentElement.querySelectorAll('.month-day'));
    const next = monthKeyTarget(buttons, buttons.indexOf(cell), event.key, weekStartDay());
    if (next) {
      event.preventDefault();
      next.focus();
    }
    return;
  }
  const button = event.target.closest('[data-week-style] button[data-act^="day:"]');
  if (!button) return;
  const date = button.dataset.act.slice(4);
  const next = diaryDayForKey(date, event.key, weekStartDay(), today);
  if (!next) return;
  event.preventDefault();
  if (next !== selected) selectDiaryDay(next, true);
  else actionElement('day:' + selected)?.focus();
});

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey ||
      !(event.ctrlKey || event.metaKey) || event.shiftKey || tab !== 'diary' || recoveryState ||
      document.querySelector('dialog[open]') || event.target.closest('input,textarea,select,[contenteditable]')) return;
  if (event.key.toLowerCase() === 'n' && actionElement('pick')) {
    event.preventDefault();
    actionElement('pick').focus({preventScroll:true});
    addHabitDialog();
    return;
  }
  if (event.key.toLowerCase() === 'j' && actionElement('voice')) {
    event.preventDefault();
    openVoice(false, true);
    return;
  }
  if (event.key.toLowerCase() !== 'k' || !actionElement('routine')) return;
  event.preventDefault();
  editRoutine();
  $('#routine-search')?.focus();
});

document.addEventListener('click', e => {
  try { handleAction(e); }
  catch (error) { handleDiaryError(error); }
});

function handleAction(e) {
  const pickBadge = e.target.closest('[data-pick-badge]');
  if (pickBadge) {
    const form = pickBadge.closest('form');
    const inp = form?.elements.namedItem('badge');
    if (inp) {
      inp.value = pickBadge.dataset.pickBadge;
      inp.setCustomValidity('');
      updateAppearancePreview(form);
      MonkFeedback.preview?.(pickBadge, 'spark');
    }
    return;
  }
  const clearBadge = e.target.closest('[data-clear-badge]');
  if (clearBadge) {
    const form = clearBadge.closest('form');
    const inp = form?.elements.namedItem('badge');
    if (inp) {
      inp.value = '';
      inp.setCustomValidity('');
      updateAppearancePreview(form);
    }
    return;
  }
  const goalPreset = e.target.closest('[data-goal-preset]');
  if (goalPreset) {
    const form = $('#habit-form');
    if (form) {
      const [g, u] = goalPreset.dataset.goalPreset.split('|');
      form.elements.goal.value = g;
      form.elements.unit.value = u;
    }
    return;
  }

  const button = e.target.closest('[data-act]');
  if (!button) return;
  const [action, id] = button.dataset.act.split(':');
  if (action === 'mapWeek') {
    if (tab === 'history' && historyMode === 'overall' && !showMonth) {
      openMapWeek(button, id, e.detail ? e.clientX : null);
    }
    return;
  }
  if (action === 'weekEntry') {
    const date = button.dataset.act.split(':')[2];
    const period = Retiro.historyPeriod(historyDate,'week',weekStartDay());
    if (tab !== 'history' || historyMode !== 'week' || expandedWeekHabit !== id ||
        !Retiro.validDay(date) || date > today || date < period.start || date > period.end) return;
    const habit = habits(data,date).find(h => h.id === id);
    if (!habit) return;
    if (habit.type === 'count') {
      openTotal(habit,date);
      modalOrigin = button.dataset.act;
    } else {
      registerHabit(habit,date,Retiro.entryMode(habit));
      actionElement(button.dataset.act)?.focus({preventScroll:true});
    }
    return;
  }
  if (action === 'todayEntry') {
    // Never use the last date selected in the diary for a Today action.
    if (day() !== today) { refresh(); return; }
    const habit = habits(data,today).find(h => h.id === id);
    if (habit) registerHabit(habit, today, Retiro.entryMode(habit));
    return;
  }
  const current = ['log', 'toggle', 'dose', 'prismLess', 'prismMore'].includes(action) ? habits(data, selected).find(h => h.id === id) : null;

  if (action === 'retrySnapshot') {
    diaryStorage.retry(data);
    toast($('#snapshot-notice').hidden ? 'Cópia local atualizada.' : 'Confira o espaço livre e tente novamente.');
    return;
  }
  if (action === 'deviceBackup') {
    readBackup(JSON.stringify(data));
    return;
  }
  if (action === 'latestBackup') {
    void MacRetiro.latestBackup().then(raw=>raw ? readBackup(raw) : toast('Nenhuma cópia local válida. Escolha um arquivo.'))
      .catch(()=>toast('Não foi possível abrir a cópia.'));
    return;
  }
  if (action === 'retrySync') { void sync(); void syncCloud(true); return; }
  if (action === 'diaryLayout') {
    window.setMonkLayout?.(id);
    return;
  }
  if (action === 'prismLayout') {
    localStorage.setItem('monk.prismLayout', id);
    window.setMonkLayout?.(id);
    return;
  }
  if (action === 'glassLayout') {
    localStorage.setItem('monk.glassLayout', id);
    window.setMonkLayout?.(id);
    return;
  }
  if (action === 'studioLayout') {
    localStorage.setItem('monk.studioLayout', id);
    window.setMonkLayout?.(id);
    return;
  }
  if (action === 'periodFilter') {
    if (activePeriodFilter === id) return;
    MonkFeedback.clear?.();
    activePeriodFilter = id || 'all';
    for (const pill of button.parentElement.children) pill.setAttribute('aria-pressed', String(pill === button));
    for (const group of document.querySelectorAll('.period-group'))
      group.hidden = activePeriodFilter !== 'all' && group.dataset.period !== activePeriodFilter;
    return;
  }
  if ((action === 'prismLess' || action === 'prismMore') && current && correctable(current)) {
    const step = Retiro.entryMode(current) === 'dose' ? Retiro.doseAmount(current) : 1;
    const amount = action === 'prismLess' ? -Math.min(current.total, step) : Math.min(1000000-current.total,step);
    if (!amount) return;
    editingSeen = undefined;
    write('voice/' + newId() + '/' + selected, {id,unit:current.unit,amount,cancelled:false});
    return;
  }
  if (action === 'monthDay') {
    openMonthDay(button,id);
    return;
  }
  if (action === 'returnMonth') {
    const origin = monthOrigin;
    monthOrigin = null;
    void navigate('history');
    actionElement(origin)?.focus();
    return;
  }
  if (action === 'weekDensity') {
    setWeekDensity(button);
    return;
  }
  if (action === 'compareWeeks') {
    comparingWeeks = !comparingWeeks;
    render();
    return;
  }
  if (action === 'weekHabit') {
    const previous = expandedWeekHabit;
    expandedWeekHabit = expandedWeekHabit === id ? null : id;
    if (!toggleWeekHabitRow(previous, expandedWeekHabit)) render();
    return;
  }
  if (['historyMode', 'historyStep', 'statsRange'].includes(action)) {
    expandedWeekHabit = null;
    comparingWeeks = false;
    if (action === 'historyMode') {
      historyMode = id;
      localStorage.setItem('monk.statsTab', id);
      historyDate = today;
      showMonth = false;
    } else if (action === 'statsRange') {
      showMonth = !showMonth;
      historyDate = today;
    } else {
      const period = Retiro.historyPeriod(historyDate, historyMode, weekStartDay());
      historyDate = period[id];
      if (today >= historyDate && today <= Retiro.historyPeriod(historyDate, historyMode, weekStartDay()).end) historyDate = today;
    }
    render();
    const replacement = document.querySelector('[data-act="' + button.dataset.act + '"]');
    (replacement.disabled ? document.querySelector('[data-act="historyStep:previous"]') : replacement).focus({preventScroll: true});
    return;
  }
  if (action === 'calendar') phoneCalendar();
  if (action === 'pick') addHabitDialog();
  if (action === 'space') spaceDialog();
  if (action === 'routine') editRoutine();
  if (action === 'moveUp' || action === 'moveDown') {
    const ids = Retiro.routine(data, today).map(h => h.id);
    const from = ids.indexOf(id), to = from + (action === 'moveUp' ? -1 : 1);
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[to], ids[from]] = [ids[from], ids[to]];
    write('routineOrder', Retiro.reorderedRoutine(data, ids));
    editRoutine();
    const moved = dialog.querySelector('[data-act="' + action + ':' + id + '"]');
    (moved.disabled ? dialog.querySelector('[data-act="edit:' + id + '"]') : moved).focus();
  }
  if (action === 'totals') {
    const options = habits(data, selected).filter(correctable);
    if (options.length === 1) openTotal(options[0]);
    else modal('Corrigir total', 'choose-total', options.map(h => optionCard('log:' + h.id, h.name, symbol(h), '', h)).join(''));
  }
  if (action === 'cloudCode' && linkedCode) {
    modal('Código de recuperação', 'show-cloud-code',
      '<label>Use este código no outro aparelho<input name="code" readonly autocomplete="off"></label>' +
      '<p>Quem tiver este código poderá ler e alterar seu diário.</p>' + btn('close', 'Fechar'));
    const field = $('#show-cloud-code').elements.code;
    field.value = linkedCode; field.focus(); field.select();
  }
  if (action === 'cloudSync') void syncCloud(true);
  if (action === 'exportDiary' || action === 'importDiary') void backupAction(action === 'exportDiary');
  if (action === 'backSettings') { void navigate('settings'); actionElement('pairing')?.focus(); return; }
  if (action === 'pairing') {dialog.close(); void navigate('sync');}
  if (['appearance', 'feedback', 'widgets'].includes(action)) {
    dialog.close();
    window.openMonkAppearance(action);
    return;
  }
  if (action === 'voice') void openVoice();
  if (action === 'nav') { monthOrigin = null; void navigate(id); }
  if (action === 'diaryToday') {
    if (day() !== today) refresh();
    selectDiaryDay(today, true);
    return;
  }
  if (action === 'day' || action === 'week') {
    const date = action === 'day' ? id : offset(selected, Number(id));
    selectDiaryDay(date < '1000-01-01' ? '1000-01-01' : date);
    return;
  }
  if (action === 'new') {
    const quick = $('#quick-add-form');
    const name = quick?.elements.quick.value.trim();
    const frequency = readFrequency(quick);
    if (!frequency) return;
    if (quick && !validateBadge(quick)) return;
    const parsed = name ? quickHabit(quick) : {habit:{}};
    if (parsed.error) { fieldError(quick.elements.quick, parsed.error); return; }
    const draft = applyAppearance(withFrequency(parsed.habit, frequency), quick);
    const existing = name && matchingHabit(parsed);
    if (existing) { openExisting(existing, quick, frequency); return; }
    edit(null, {...draft,id:parsed.id});
  }
  if (action === 'edit') edit(Retiro.routine(data, today).find(h => h.id === id));
  if (action === 'close') dialog.close();
  if (action === 'diaryWeek' || action === 'toggleCalendar') {
    calendarOpen = !calendarOpen;
    localStorage.setItem('monk.calendarOpen',String(calendarOpen));
    render();
  }
  if (action === 'preset') {
    if (Retiro.definition(data,id,today) || Retiro.archived(data,today).some(h => h.id === id)) { editRoutine(); return; }
    const {habit:record} = presetHabit(presets.find(p => p[0] === id));
    const {name,icon:glyph} = record;
    const form = button.closest('#quick-add-form');
    if (form && !validateBadge(form)) return;
    const frequency = readFrequency(form);
    if (!frequency) return;
    write('habit/' + id + '/' + today, applyAppearance(withFrequency(record, frequency), form));
    const addedRow = $('[data-habit="' + id + '"] .symbol');
    if (addedRow) MonkFeedback.progress?.(addedRow, {habitKind: glyph});
    if (dialog.open) dialog.close();
    toast('Hábito adicionado · ' + name);
  }
  if (current && ['toggle','dose','log'].includes(action)) registerHabit(current, selected, action);
  if (action === 'pause') {
    const message = data[tomorrowHabitKey(id)]?.value
      ? 'De hoje até a data escolhida, a pausa não afeta a taxa nem a sequência. O histórico e a mudança agendada para amanhã ficam salvos.'
      : 'A partir de hoje, os dias de pausa não contam na taxa nem na sequência. Os registros ficam guardados. A rotina volta no dia seguinte à data escolhida.';
    modal('Pausar hábito', 'pause-form', '<p>' + message + '</p>' +
      '<label>Pausar até (inclusive)<input name="until" type="date" required min="' + today + '" value="' + offset(today,6) + '"></label>' +
      '<button class="primary">Confirmar pausa</button>' + btn('close','Cancelar'));
  }
  if (action === 'unarchive' || action === 'resume') {
    const source = action === 'resume' ? Retiro.definition(data,id,today) : Retiro.archived(data,today).find(h => h.id === id);
    if (!source) return;
    saveHabitStatus(id, source);
    dialog.close();
    toast('Hábito retomado · ' + source.name);
  }
  if (action === 'archive') {
    const message = data[tomorrowHabitKey(id)]?.value
      ? 'Sai da rotina. Histórico e mudança agendada para amanhã ficam salvos.'
      : 'O hábito sairá da rotina de hoje em diante. Os registros de dias anteriores continuam no diário.';
    modal('Arquivar hábito?', 'archive-form', '<p>' + message + '</p>' +
      '<button class="primary">Arquivar</button>' + btn('close', 'Cancelar'));
  }
}

document.addEventListener('change', e => {
  if (e.target.id === 'month-action') {
    try { localStorage.setItem('monk.monthAction',e.target.value); }
    catch {
      e.target.value = localStorage.getItem('monk.monthAction') === 'diary' ? 'diary' : 'edit';
      toast('Não foi possível salvar a escolha neste aparelho.');
    }
    return;
  }
  if (e.target.name === 'notify') void MonkReminders.toggle(e.target);
  if (e.target.matches('.habit-choice input')) {
    const form = e.target.form;
    if (e.target.name === 'icon') {
      const badgeInp = form?.elements.namedItem?.('badge');
      if (badgeInp && badgeInp.value) badgeInp.value = '';
      updateAppearancePreview(form);
      if (e.target.value) MonkFeedback.preview?.(e.target.closest('label'), e.target.value);
    } else if (e.target.name === 'color') {
      updateAppearancePreview(form);
      if (e.target.value) MonkFeedback.preview?.(e.target.closest('label'), 'spark');
    } else if (e.target.name === 'perfectIcon') {
      MonkFeedback.preview?.(e.target.closest('label'), 'spark');
    }
    const out = form?.querySelector('[data-choice-label="' + e.target.name + '"]');
    if (out) out.textContent = e.target.getAttribute('aria-label');
  }
  if (e.target.matches('select[name="frequency"]')) {
    if (e.target.form.id === 'habit-form') typeFields(false);
    e.target.form.querySelector('[data-weekly]').hidden = e.target.value !== 'weekly';
    if (e.target.form.id === 'quick-add-form') previewQuick(e.target.form);
    e.target.form.querySelector('.routine-days').hidden = e.target.value !== 'custom';
  }
  if (e.target.matches('#habit-form select[name="type"]')) {
    typeFields();
  }
  if (e.target.id === 'history-date' && e.target.value && e.target.validity.valid) selectDiaryDay(e.target.value, true);
});

document.addEventListener('submit', e => {
  void submitForm(e).catch(handleDiaryError);
});

async function submitForm(e) {
  const f = e.target;
  if (f.id === 'voice-quick-form' || f.id === 'routine-editor') return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f));

  if (f.id === 'cloud-link') {
    const button = f.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const code = v.recovery.trim();
      const candidate = await MonkCloud.open(code, merge);
      await candidate.verify();
      localStorage.setItem('monk.cloudCode', code);
      linkedCode = code;
      cloud = candidate;
      if (tab === 'sync') render();
      await syncCloud(true);
    } catch (err) {
      cloudStatus(err.message.includes('recuperação') ? err.message : 'Confira a conexão e tente vincular novamente.');
    } finally { button.disabled = false; }
    return;
  }
  if (f.id === 'restore-diary' && pendingRestore) {
    if (recoveryState) {
      const button=f.querySelector('button');
      if (button.disabled) return;
      button.disabled=true;
      try {
        let restored=merge(data,pendingRestore);
        if (recoveryState.raw!=null) localStorage.setItem('monk.original.'+Date.now(),recoveryState.raw);
        if (recoveryState.widget && !AndroidRetiro.isolateWidgetData()) throw Error('Falha ao preservar a fila.');
        if (isMac) restored=merge(await MacRetiro.restoreDiary(restored));
        if (recoveryState.snapshot && !AndroidRetiro.isolateDiarySnapshot()) throw Error('Falha ao preservar a cópia.');
        diaryStorage.persist(restored);
        data=restored;
        recoveryState=null;
        importWidgetTaps(true);
        if (isMac) updateWidgets();
        void initCloud().catch(()=>cloudStatus('Confira o código de recuperação.'));
      } catch {
        button.disabled=false;
        showSaveError('Não foi possível restaurar o diário. Volte para exportar o original e confira o espaço livre.');
        return;
      }
    } else store(merge(data, pendingRestore));
    pendingRestore = null;
    dialog.close(); render(); void sync(); queueCloud();
    toast('Histórico restaurado.');
    return;
  }
  if (f.id === 'space-form') {
    const next = {
      perfectIcon: Object.hasOwn(Retiro.perfectIcons, v.perfectIcon) ? v.perfectIcon : 'flame',
      weekStart: v.weekStart === '0' ? 0 : 1
    };
    const sName = String(v.spaceName || '').trim();
    const sMantra = String(v.mantra || '').trim();
    if (sName) next.name = sName;
    if (sMantra) next.mantra = sMantra;
    write('space', next);
    dialog.close();
    toast('Espaço atualizado');
    return;
  }

  if ((f.id === 'quick-add-form' || f.id === 'habit-form') && !validateBadge(f)) return;

  if (f.id === 'quick-add-form') {
    const raw = String(v.quick || '').trim();
    if (!raw) { f.elements.quick.focus(); return; }
    const frequency = readFrequency(f);
    if (!frequency) return;
    const parsed = quickHabit(f);
    if (parsed.error) { fieldError(f.elements.quick,parsed.error); return; }
    const {id,habit} = parsed;
    const existing = matchingHabit(parsed);
    if (existing) { openExisting(existing,f,frequency); return; }
    const created = applyAppearance(withFrequency(habit, frequency), f);
    write('habit/' + id + '/' + today, created);
    const addedRow = $('[data-habit="' + id + '"] .symbol');
    if (addedRow) MonkFeedback.progress?.(addedRow, {habitKind: habit.icon || 'spark', color: habitColorHex(created)});
    if (dialog.open) dialog.close();
    toast('Hábito adicionado · ' + habit.name);
    return;
  }

  if (f.id === 'pair-form') {
    const candidate = {host: v.host.trim(), code: v.code.toLowerCase().replace(/[-\s]/g, '')};
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(candidate.host) || candidate.host.split('.').some(x => Number(x) > 255)) {
      status('Informe um endereço IPv4 válido.');
      f.elements.host.focus();
      return;
    }
    if (!/^[0-9a-f]{24}$/.test(candidate.code)) {
      status('Informe os 24 caracteres do código exibido no Mac.');
      f.elements.code.focus();
      return;
    }
    const submit = f.querySelector('button');
    if (submit.disabled) return;
    submit.disabled = true;
    submit.textContent = 'Sincronizando…';
    f.setAttribute('aria-busy', 'true');
    if (syncJob) await syncJob;
    status('Conectando ao Mac…');
    if (await sync(candidate)) {
      pair = candidate;
      localStorage.retiroPair = JSON.stringify(pair);
      toast('Galaxy e Mac sincronizados');
    }
    submit.disabled = false;
    submit.textContent = 'Sincronizar agora';
    f.removeAttribute('aria-busy');
    return;
  }

  if (v.name !== undefined && !v.name.trim()) { fieldError(f.elements.name, 'Escreva um nome.'); return; }
  if (f.id === 'habit-form') {
    if (f.elements.notify?.checked && f.elements.reminder.disabled) {
      f.querySelector('.reminder small').textContent = 'Confirme a permissão ou desmarque o lembrete para salvar.';
      f.elements.notify.focus();
      return;
    }
    const frequency = readFrequency(f);
    if (!frequency) return;
    const measured = ['target', 'count', 'dose'].includes(v.type);
    if (measured && !v.unit.trim()) { fieldError(f.elements.unit, 'Informe a unidade da meta.'); return; }
    if (v.type === 'dose' && !Retiro.volumeScale(v.unit)) { fieldError(f.elements.unit, 'Para água, use L ou ml como unidade da meta.'); return; }
    const habit = {
      name: v.name.trim(),
      type: measured ? 'count' : v.type,
      goal: measured ? Number(v.goal) : 1,
      unit: measured ? v.unit.trim() : v.type === 'avoid' ? 'dia' : 'vez',
      icon: editingBaseIcon || (v.type === 'dose' ? 'water' : inferIcon(v.name, v.type))
    };
    if (frequency.trackingOnly) {
      // Keep same-day voice entries associated with their original unit.
      habit.unit = Retiro.routine(data, today).find(h => h.id === editingId)?.unit || 'vez';
    }
    if (measured) habit.mode = v.type;
    if (v.type === 'dose') habit.doseMl = Number(v.doseMl);
    const old = Retiro.definition(data,editingId,today);
    const next = applyAppearance(withFrequency(habit,frequency),f);
    if (old?.pausedUntil && Retiro.paused(old,today)) next.pausedUntil=old.pausedUntil;
    if (old && old.unit !== next.unit && Retiro.convert(1,old.unit,next.unit) !== null) next.convertVolume=true;
    else if (old?.convertVolume && old.unit===next.unit) next.convertVolume=true;
    if (old && old.unit !== next.unit && Retiro.convert(1,old.unit,next.unit) === null) {
      if (!window.confirm('As unidades são diferentes. Manter os registros de hoje e aplicar a mudança amanhã?')) return;
      write(tomorrowHabitKey(editingId),next,f);
      toast('Mudança agendada para amanhã.');
    } else {
      write('habit/' + editingId + '/' + today,next,f);
    }
  }
  if (f.id === 'log-form') {
    const current = habits(data,editingDate).find(h => h.id === editingId);
    if (!current || current.type !== 'count' || current.unit !== editingUnit) {
      dialog.close();
      render();
      toast('A configuração mudou. Confira o hábito e ajuste o total novamente.');
      return;
    }
    const key = 'log/' + editingId + '/' + editingDate;
    if (data[key] !== editingLog) {
      dialog.close();
      render();
      toast('O registro mudou. Confira o dia antes de tentar novamente.');
      return;
    }
    write(key, Number(v.total));
  }
  if (f.id === 'archive-form' || f.id === 'pause-form') {
    const previous = Retiro.definition(data,editingId,today);
    const update = f.id === 'archive-form' ? {archived:true} : {pausedUntil:v.until};
    saveHabitStatus(editingId, previous, update);
  }
  dialog.close();
}

window.dismissRetiro = () => {
  if ($('#voice-dialog').open) { $('#voice-dialog').close(); return true; }
  if ($('#appearance').open) { window.dismissMonkAppearance(); return true; }
  if (dialog.open) { dialog.close(); return true; }
  if (tab !== 'diary') { void navigate(tab === 'sync' ? 'settings' : 'diary'); return true; }
  return false;
};

window.finishAndroidSync = value => { if (androidCallback) androidCallback(value); };
function runAndroid(candidate, payload) {
  return new Promise((resolve, reject) => {
    androidCallback = value => {
      androidCallback = null;
      try { if (!value) throw Error(); resolve(JSON.parse(value)); } catch (e) { reject(e); }
    };
    AndroidRetiro.sync(candidate.host, candidate.code, JSON.stringify(payload));
  });
}

function status(s) {
  syncStatus = s;
  const el = $('#sync-state');
  if (el && el.textContent !== s) el.textContent = s;
}

function sync(candidate = pair) {
  if (recoveryState) return Promise.resolve(false);
  if (syncJob) return syncJob;
  if (isMac && !window.MacRetiro.exchange && !window.MacRetiro.sync) return Promise.resolve(false);
  if (!isMac && (!isAndroid || !candidate)) return Promise.resolve(false);
  const snapshot=data;
  const revision=candidate===pair ? localRevision : '';
  const payload=revision && localSnapshot===data ? null : data;
  const started=Date.now();
  syncJob = (async () => {
    try {
      const result=isMac
        ? MacRetiro.exchange ? await MacRetiro.exchange(payload,revision) : {data:await MacRetiro.sync(snapshot)}
        : await runAndroid(candidate,{data:payload,revision});
      if (!result || (result.data==null && !result.revision)) throw Error('Resposta inválida');
      const received=result.data;
      const next=received ? merge(data,received) : data;
      const concurrent=data!==snapshot;
      if (next!==data && Object.keys(next).some(k=>next[k]!==data[k])) {
        store(next);
        queueCloud();
        if (tab!=='sync') render();
      }
      localRevision=result.revision || '';
      localSnapshot=concurrent ? snapshot : data;
      const bytes=map=>map ? new TextEncoder().encode(JSON.stringify(map)).length : 0;
      recordExchange('local',started,localRevision,bytes(payload),bytes(received));
      localFailures=0;
      const time=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
      status((isMac?'Diário salvo no Mac às ':'Última sincronização às ')+time+'.');
      return true;
    } catch {
      localFailures++;
      status(isMac?'Falha ao salvar a cópia do Mac. Tentaremos novamente.':'Salvo no celular. Confira a rede, o código e se o Monk Habit Tracker está aberto no Mac.');
      return false;
    } finally {
      syncJob=null;
      syncNotice();
      if (snapshot!==data && localSnapshot!==data) scheduleLocalSync();
    }
  })();
  return syncJob;
}

function refresh() {
  if (recoveryState || document.hidden) return;
  const next = day();
  if (isMac && (!widgetInitialized || today !== next)) updateWidgets();
  importWidgetTaps(next !== today || !widgetInitialized);
  widgetInitialized = true;
  if (next !== today) {
    if (selected === today) selected = next;
    if (historyDate === today) historyDate = next;
    today = next;
    refreshAfterDialog();
  }
  void sync();
  void syncCloud();
}

window.MacRetiro?.onNavigate?.(destination => {
  if (document.querySelector('dialog[open]')) return;
  if (destination === 'appearance') window.openMonkAppearance();
  else if (destination === 'sync') void navigate('sync');
  else if (nav.some(([id]) => id === destination)) void navigate(destination);
});

window.MacRetiro?.onReminder?.(event => {
  if (recoveryState || !Retiro.validDay(event.day)) return;
  const next = MonkReminders.complete(data,device,event.id,event.day,event.session);
  if (next !== data) {
    store(next);
    queueCloud();
    scheduleLocalSync();
    render();
    toast('Hábito concluído pelo lembrete.');
  }
  MacRetiro.ackReminder(event.session);
});
let widgetInitialized = false;
$('#appearance').addEventListener('close', () => {
  if (tab === 'settings') {
    render();
    actionElement($('#appearance').dataset.origin)?.focus({preventScroll:true});
  }
});
window.addEventListener('monk-style-change', () => { if (tab === 'diary' || tab === 'history') render(); });
window.addEventListener('monk-prefs-change', () => { updateWidgets(); if (tab === 'diary') render(); });
render();
refresh();
setInterval(refresh, 5000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (localSnapshot!==data) void sync();
    if (cloudChanged) void syncCloud(true);
  } else refresh();
});

void initCloud().catch(() => cloudStatus('Confira o código de recuperação nos Ajustes.'));
window.addEventListener('online', () => {void sync();void syncCloud(true);});
