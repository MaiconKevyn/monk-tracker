'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = v => v.toLocaleString('pt-BR', {maximumFractionDigits: 3});
const fmt = (d, options) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', options);
const {merge, change, day, offset, habits, streak} = Retiro;

const presets = [
  ['agua', 'Beber água', 'count', 3, 'L', 'water', 'dose', 500],
  ['leitura', 'Ler um livro', 'count', 10, 'páginas', 'book', 'target'],
  ['academia', 'Ir à academia', 'check', 1, 'vez', 'fitness', 'check'],
  ['caminhada', 'Caminhar', 'count', 30, 'min', 'sun', 'target'],
  ['meditar', 'Meditar', 'count', 10, 'min', 'meditate', 'target'],
  ['jogos', 'Dia sem videogame', 'avoid', 1, 'dia', 'pause', 'avoid'],
  ['ingles', 'Estudar inglês', 'count', 30, 'min', 'study', 'count'],
  ['escrever', 'Escrever no diário', 'check', 1, 'vez', 'journal', 'check']
];

const iconCatalog = [
  ['water', 'Água'], ['book', 'Leitura'], ['fitness', 'Treino'], ['sun', 'Caminhada'],
  ['meditate', 'Meditar'], ['study', 'Estudo'], ['journal', 'Diário'], ['pause', 'Evitar'],
  ['moon', 'Sono'], ['spark', 'Foco']
];

const nav = [
  ['diary', 'Diário', 'journal'],
  ['habits', 'Hábitos', 'habits'],
  ['history', 'Estatísticas', 'chart'],
  ['sync', 'Sincronizar', 'sync']
];

const newId = () => crypto.randomUUID();
const device = localStorage.retiroDevice || (localStorage.retiroDevice = newId());
let data = merge(JSON.parse(localStorage.retiroData || '{}'));
let pair = JSON.parse(localStorage.retiroPair || 'null');
let today = day(), selected = today, tab = 'diary', timer, syncJob, androidCallback;
const savedStatsTab = localStorage.getItem('monk.statsTab');
let historyMode = ['week', 'overall'].includes(savedStatsTab) ? savedStatsTab : 'today';
let showMonth = false;
let historyDate = today;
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
  if (/\b(caminha|andar|parque|sol|passeio|passos)/.test(n)) return 'sun';
  if (/\b(medita|respir|yoga|along|calma|silencio|oracao)/.test(n)) return 'meditate';
  if (/\b(ingles|estuda|curso|codigo|program|aula|idioma|faculdade)/.test(n)) return 'study';
  if (/\b(diario|escrev|anotar|journal|gratidao)/.test(n)) return 'journal';
  if (/\b(dormir|sono|acordar|noite|descans)/.test(n)) return 'moon';
  if (/\b(sem |evitar|parar|zero )/.test(n)) return 'pause';
  return 'spark';
}

function symbol(h) {
  if (h.icon && Retiro.validIcons.includes(h.icon)) return h.icon;
  return inferIcon(h.name, h.type, h.id);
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

function store(next) {
  localStorage.setItem('retiroData', JSON.stringify(next));
  data = next;
  updateWidgets();
}

function updateWidgets(acceptedWater = [], acceptedQuick = []) {
  const date = day();
  const list = habits(data, date);
  if (window.AndroidRetiro?.waterSnapshot) {
    const doses = list.filter(h => Retiro.entryMode(h) === 'dose');
    const h = doses.find(x => x.id === 'agua') || doses[0];
    const snapshot = h ? {
      id: h.id, unit: h.unit, name: h.name, date, total: h.total, goal: h.goal,
      doseMl: h.doseMl ?? 500, amount: Retiro.doseAmount(h)
    } : {};
    AndroidRetiro.waterSnapshot(JSON.stringify(snapshot), JSON.stringify(acceptedWater));
  }
  if (window.AndroidRetiro?.quickSnapshot) {
    const completed = list.filter(h => h.total >= h.goal).length;
    // Prioritize uncompleted habits first, then completed, up to 3 rows for widget
    const ordered = [...list.filter(h => h.total < h.goal), ...list.filter(h => h.total >= h.goal)].slice(0, 3);
    const items = ordered.map(h => {
      const mode = Retiro.entryMode(h);
      return {
        id: h.id, name: h.name, mode, unit: h.unit, total: h.total, goal: h.goal,
        done: h.total >= h.goal,
        doseMl: mode === 'dose' ? (h.doseMl ?? 500) : 0,
        amount: mode === 'dose' ? Retiro.doseAmount(h) : h.goal
      };
    });
    const quick = {date, completed, totalCount: list.length, items};
    AndroidRetiro.quickSnapshot(JSON.stringify(quick), JSON.stringify(acceptedQuick));
  }
}

function importWidgetTaps(refreshSnapshot) {
  let acceptedWater = [], acceptedQuick = [];
  let next = data;
  if (window.AndroidRetiro?.waterTaps) {
    const taps = JSON.parse(AndroidRetiro.waterTaps());
    for (const {key, id, amount, unit} of taps) {
      if (!next[key]) next = change(next, device, key, {id, unit, amount, cancelled: false});
    }
    acceptedWater = taps.map(t => t.key);
  }
  if (window.AndroidRetiro?.quickTaps) {
    const taps = JSON.parse(AndroidRetiro.quickTaps());
    for (const {key, id, amount, unit, floor} of taps) {
      if (!next[key]) {
        const entry = {id, unit, amount, cancelled: false};
        if (floor) entry.floor = true;
        next = change(next, device, key, entry);
      }
    }
    acceptedQuick = taps.map(t => t.key);
  }
  if (!acceptedWater.length && !acceptedQuick.length && !refreshSnapshot) return;
  if (next !== data) {
    localStorage.setItem('retiroData', JSON.stringify(next));
    data = next;
    render();
  }
  updateWidgets(acceptedWater, acceptedQuick);
}

function write(key, value) {
  const [kind, id, date] = key.split('/');
  const habitId = kind === 'voice' ? value.id : id;
  const beforeList = ['log', 'voice'].includes(kind) ? habits(data, date) : [];
  const habit = beforeList.find(h => h.id === habitId) || null;
  const wasAllDone = beforeList.length > 0 && beforeList.every(h => h.total >= h.goal);

  let storedValue = value;
  if (habit && kind === 'log') {
    const seen = editingSeen ?? Retiro.contributions(data, id, date, habit.unit);
    storedValue = Object.keys(seen).length ? {total: value, seen} : value;
    editingSeen = undefined;
  }
  store(change(data, device, key, storedValue));
  render();
  void sync();

  if (habit) {
    const afterList = habits(data, date);
    const updated = afterList.find(h => h.id === habitId);
    const nowAllDone = afterList.length > 0 && afterList.every(h => h.total >= h.goal);
    const target = $('#voice-dialog').open ? $('#voice-status') : $('[data-habit="' + habitId + '"] .symbol');
    const effectKind = habitEffectKind(habit);

    if (habit.total < habit.goal && updated && updated.total >= habit.goal) {
      MonkFeedback.complete(target, {habitKind: effectKind, allDone: nowAllDone && !wasAllDone});
      if (kind === 'log') {
        toast(nowAllDone && !wasAllDone ? 'Rotina do dia 100% concluída!' : 'Meta atingida · ' + habit.name);
      }
    } else if (updated && updated.total > habit.total) {
      MonkFeedback.progress?.(target, {habitKind: effectKind});
    }
  }
}

function detail(h) {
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

function habitRows(list, manage) {
  return '<div class="list">' + list.map(h => {
    const checked = h.total >= h.goal;
    const mode = Retiro.entryMode(h);
    const cat = symbol(h);
    let info = manage || mode === 'target'
      ? detail(h)
      : h.type === 'count' ? number(h.total) + ' / ' + number(h.goal) + ' ' + esc(h.unit) : detail(h);
    if (!manage && (mode === 'dose' || mode === 'count')) {
      const label = 'Corrigir o total de ' + h.name;
      info = btn('log:' + h.id, info, 'water-total', '', label);
    }

    const symAct = manage ? 'edit:' + h.id : (mode === 'dose' ? 'dose:' + h.id : 'toggle:' + h.id);
    const symBtn = '<button type="button" class="symbol" data-cat="' + esc(cat) + '" data-act="' + esc(symAct) + '" aria-label="' + esc(manage ? 'Editar ' + h.name : (mode === 'dose' ? 'Somar dose de ' + h.name : 'Marcar ' + h.name)) + '">' + icon(cat) + '</button>';

    let action;
    if (manage) {
      action = iconBtn('edit:' + h.id, 'Editar ' + h.name, 'pen');
    } else if (mode === 'dose') {
      action = btn('dose:' + h.id, '+' + number(h.doseMl ?? 500) + ' ml', checked ? 'secondary row-pill done' : 'secondary row-pill', checked ? 'check' : '', 'Adicionar ' + number(h.doseMl ?? 500) + ' ml a ' + h.name);
    } else if (mode === 'count') {
      action = '<div class="row-actions">' +
        '<button type="button" class="secondary row-pill ' + (checked ? 'done' : '') + '" data-act="toggle:' + h.id + '" aria-label="Marcar ' + esc(h.name) + '" aria-pressed="' + checked + '">' + icon(checked ? 'check' : 'plus') + (checked ? 'Feito' : 'Concluir') + '</button>' +
        (isAndroid ? '' : iconBtn('log:' + h.id, 'Informar quantidade de ' + h.name, 'pen', 'iconbtn row-quick-inc')) +
        '</div>';
    } else {
      action = '<button type="button" class="secondary row-pill ' + (checked ? 'done' : '') + '" data-act="toggle:' + h.id + '" aria-label="Marcar ' + esc(h.name) + '" aria-pressed="' + checked + '">' + icon(checked ? 'check' : 'plus') + (checked ? 'Feito' : 'Marcar') + '</button>';
    }

    return '<div class="row' + (!manage && checked ? ' is-done' : '') + '" data-habit="' + h.id + '">' +
      (isAndroid ? '<span class="symbol" aria-hidden="true">' + icon(cat) + '</span>' : symBtn) +
      '<div class="detail"><strong>' + esc(h.name) + '</strong><small>' + info + '</small>' +
      (!manage && (mode === 'count' || mode === 'dose')
        ? '<progress class="progressLine" aria-label="Progresso" max="' + h.goal + '" value="' + Math.min(h.total, h.goal) + '"></progress>'
        : '') +
      '</div>' + action + '</div>';
  }).join('') + '</div>';
}

// Parse smart 1-line quick-add input like "Ler 15 páginas", "Beber água", "Caminhar 30 min", "Meditar"
function parseQuickHabit(raw) {
  const name = raw.trim();
  const norm = normalizeText(name);
  // Match known preset name directly
  const exactPreset = presets.find(p => normalizeText(p[1]) === norm || norm === p[0]);
  if (exactPreset) {
    const [id, pName, type, goal, unit, glyph, mode, doseMl] = exactPreset;
    const obj = {name: pName, type, goal, unit, icon: glyph};
    if (mode === 'dose' || mode === 'target' || mode === 'count') obj.mode = mode;
    if (doseMl) obj.doseMl = doseMl;
    return {id, habit: obj};
  }
  const iconName = inferIcon(name);
  if (/^(sem |evitar |parar de )/.test(norm)) {
    return {id: newId(), habit: {name, type: 'avoid', goal: 1, unit: 'dia', icon: 'pause'}};
  }
  // Check for embedded goal + unit like "Ler 15 páginas" or "Correr 5 km" or "Água 3 L"
  const m = name.match(/(\d+(?:[.,]\d+)?)\s*(ml|l|litros?|min(?:utos?)?|h|horas?|km|m|páginas?|paginas?|pág\.?|vezes?)\b/i);
  if (m) {
    const goal = Number(m[1].replace(',', '.'));
    let unit = m[2];
    if (/^l(itros?)?$/i.test(unit)) unit = 'L';
    else if (/^min/i.test(unit)) unit = 'min';
    else if (/^p[aá]g/i.test(unit)) unit = 'páginas';
    if (goal > 0 && goal <= 1000000) {
      const isWater = iconName === 'water' && Retiro.volumeScale(unit) > 0;
      const habit = {name, type: 'count', goal, unit, icon: iconName, mode: isWater ? 'dose' : 'target'};
      if (isWater) habit.doseMl = 500;
      return {id: newId(), habit};
    }
  }
  if (iconName === 'water' && /\bagua\b/.test(norm)) {
    return {id: newId(), habit: {name, type: 'count', goal: 3, unit: 'L', icon: 'water', mode: 'dose', doseMl: 500}};
  }
  return {id: newId(), habit: {name, type: 'check', goal: 1, unit: 'vez', icon: iconName}};
}

function quickAddBar(showAllChips = false) {
  const existing = new Set(habits(data, today).map(h => h.id));
  const remaining = presets.filter(p => !existing.has(p[0]));
  const visible = showAllChips ? remaining : remaining.slice(0, 4);
  const chips = visible.length
    ? '<div class="quick-chips"><span class="quick-chips-label">1 toque:</span>' +
      visible.map(([id, name, , , , glyph]) =>
        '<button type="button" class="chip" data-act="preset:' + id + '">' + icon(glyph) + esc(name) + '</button>'
      ).join('') + '</div>'
    : '';
  return `<div class="quick-add">
    <form class="quick-add-form" id="quick-add-form">
      <input name="quick" maxlength="80" autocomplete="off" placeholder="Novo hábito rápido (ex.: Ler 15 páginas, Meditar…)" aria-label="Adicionar hábito rápido">
      <button type="submit" class="primary">${icon('plus')}Adicionar</button>
    </form>
    ${chips}
    ${btn('new', 'Personalizar meta e ícone…', 'text-button quick-add-more', 'pen')}
  </div>`;
}

function suggestions() {
  const existing = new Set(habits(data, today).map(h => h.id));
  const remaining = presets.filter(p => !existing.has(p[0]));
  if (!remaining.length) return '';
  return '<div class="section-head"><h2>Explorar hábitos</h2><small>1 toque para adicionar</small></div><div class="library">' + remaining.map(([id, name, type, goal, unit, glyph]) =>
    '<button type="button" class="suggestion" data-act="preset:' + id + '">' + icon(glyph) + '<span><strong>' + esc(name) + '</strong><small>' + detail({type, goal, unit}) + '</small></span>' + icon('plus') + '</button>'
  ).join('') + '</div>';
}

function dayCompletionState(d) {
  if (d > today) return '';
  const list = habits(data, d);
  if (!list.length) return '';
  const done = list.filter(h => h.total >= h.goal).length;
  if (done === list.length) return 'done';
  if (done > 0 || list.some(h => h.total > 0)) return 'partial';
  return d === today ? 'today-ring' : '';
}

function week() {
  const monday = Retiro.weekStart(selected);
  const buttons = Array.from({length: 7}, (_, i) => {
    const d = offset(monday, i);
    const dot = dayCompletionState(d);
    return '<button type="button" class="day" aria-pressed="' + (d === selected) + '" data-act="day:' + d + '" ' + (d > today ? 'disabled' : '') + ' aria-label="' + fmt(d, {dateStyle: 'full'}) + '">' +
      '<small>' + fmt(d, {weekday: 'short'}).replace('.', '') + '</small>' +
      '<b>' + Number(d.slice(-2)) + '</b>' +
      '<i class="day-dot ' + dot + '" aria-hidden="true"></i></button>';
  }).join('');
  return '<div class="week"><div class="week-tools"><strong>' + fmt(monday, {day: 'numeric', month: 'short'}) + ' – ' + fmt(offset(monday, 6), {day: 'numeric', month: 'short'}) + '</strong>' + iconBtn('week:-7', 'Semana anterior', 'left') +
    (offset(monday, 7) > today ? '<button type="button" class="iconbtn" disabled aria-label="Próxima semana">' + icon('right') + '</button>' : iconBtn('week:7', 'Próxima semana', 'right')) + '</div><div class="days">' + buttons + '</div></div>';
}

function hero(list, run) {
  const f = data.focus?.value, completed = list.filter(h => h.total >= h.goal).length;
  const progress = list.length ? Math.round(100 * completed / list.length) : 0;
  const short = d => fmt(d, {day: 'numeric', month: 'short'});
  const phase = !f ? 'Período de foco' : selected < f.start ? 'Próximo ciclo' : selected > f.end ? 'Ciclo concluído' : 'Ciclo em andamento';
  const diff = (a, b) => Math.round((Date.parse(b + 'T12:00Z') - Date.parse(a + 'T12:00Z')) / 86400000);
  const dates = f ? ((selected >= f.start && selected <= f.end) ? 'Dia ' + (diff(f.start, selected) + 1) + ' de ' + (diff(f.start, f.end) + 1) + ' · ' : '') + short(f.start) + ' a ' + short(f.end) : 'Escolha uma intenção e por quantos dias quer mantê-la.';
  const streakPill = run ? `<span class="streak-pill">${icon('flame')}${run} ${run === 1 ? 'dia' : 'dias'}</span>` : '';
  return `<section class="hero">
    <div class="cycle">
      <div class="hero-badges"><p class="eyebrow">${esc(phase)}</p>${streakPill}</div>
      <h2>${esc(f?.name || 'Modo monge')}</h2>
      <p class="cycle-dates">${esc(dates)}</p>
      ${btn('focus', f ? 'Editar ciclo' : 'Definir meu ciclo', 'cycle-button', 'pen')}
    </div>
    <div class="scene" aria-hidden="true"></div>
    <div class="metric"><label for="daily-progress">Progresso do dia</label>
      <progress id="daily-progress" max="100" value="${progress}"></progress><b>${progress}%</b>
    </div>
  </section>`;
}

function phoneDiary(list) {
  const currentDay = selected === today;
  const calendar = iconBtn('calendar', 'Escolher dia', 'calendar', 'phone-date');
  const heading = '<p class="phone-date-label">' + fmt(selected, {weekday:'long', day:'numeric', month:'long'}) + '</p>' +
    header(currentDay ? 'Hoje' : 'Diário', calendar);
  if (!list.length) {
    if (!currentDay) return heading + '<p class="empty">Nenhum hábito programado para este dia.</p>' + btn('day:' + today, 'Voltar para hoje');
    return heading + '<section class="phone-empty"><div class="scene" aria-hidden="true"></div><h2>Seu primeiro hábito</h2>' +
      '<p>Escolha o que você quer acompanhar.</p>' + btn('pick', 'Adicionar hábito', 'primary', 'plus') + '</section>';
  }
  const finished = list.filter(h => h.total >= h.goal).length;
  const cycle = data.focus?.value;
  const inCycle = cycle && cycle.start <= selected && selected <= cycle.end;
  const summary = '<div class="phone-progress"><div><small>' + (inCycle ? esc(cycle.name) : 'Progresso do dia') +
    '</small><strong>' + finished + ' de ' + list.length + ' feitos</strong><progress aria-label="Hábitos concluídos" value="' +
    finished + '" max="' + list.length + '"></progress></div><div class="scene" aria-hidden="true"></div></div>';
  const voice = currentDay ? btn('voice', 'Falar', 'secondary phone-voice', 'mic', 'Registrar hábitos por voz') :
    btn('day:' + today, 'Hoje', 'secondary');
  return heading + summary + '<section><div class="section-head phone-section"><h2>Minha rotina</h2>' + voice +
    '</div>' + habitRows(list, false) + '</section>';
}

function phoneCalendar() {
  const run = streak(data, selected);
  const sequence = run ? '<p class="sub">' + run + (run === 1 ? ' dia de sequência' : ' dias de sequência') + '</p>' : '';
  modal('Escolher dia', 'phone-calendar', week() + '<label>Ir para a data<input type="date" id="history-date" max="' +
    today + '" value="' + selected + '"></label>' + sequence +
    (selected !== today ? btn('day:' + today, 'Voltar para hoje', 'secondary') : ''));
}

function phonePicker() {
  const known = new Set(habits(data, today).map(h => h.id));
  const options = presets.filter(p => !known.has(p[0])).map(([id, name, , , , glyph]) =>
    btn('preset:' + id, esc(name), 'phone-option', glyph)).join('');
  modal('Adicionar hábito', 'quick-add-form',
    '<label>Novo hábito<input name="quick" maxlength="80" placeholder="Ex.: Ler 10 páginas" autocomplete="off"></label>' +
    '<button class="primary" type="submit">Adicionar</button>' +
    (options ? '<details><summary>Escolher uma sugestão</summary><div class="phone-options">' + options + '</div></details>' : '') +
    btn('new', 'Personalizar meta', 'text-button', 'pen'));
}

function phoneSettings() {
  modal('Ajustes', 'phone-settings', btn('appearance', 'Aparência', 'phone-option', 'sun') +
    btn('focus', 'Ciclo de foco', 'phone-option', 'leaf') + btn('pairing', 'Sincronizar com o Mac', 'phone-option', 'sync'));
}

function diary() {
  const list = habits(data, selected);
  if (isAndroid) return phoneDiary(list);
  const run = streak(data, selected);
  const finished = list.length && list.every(h => h.total >= h.goal);
  const achievement = run ? '<p class="streak">' + icon('flame') + (finished ? 'Rotina concluída · ' : '') + run + (run === 1 ? ' dia de sequência' : ' dias de sequência') + '</p>' : '';
  const toolbar = list.length && selected === today
    ? '<div class="routine-toolbar">' + btn('voice', 'Falar hábito', 'secondary voice-trigger', 'mic', 'Registrar hábitos por voz') + '</div>'
    : '';
  return header('Diário de foco', '<label class="date-control">' + icon('calendar') + '<span>' + fmt(selected, {day: '2-digit', month: '2-digit', year: 'numeric'}) + '</span><input type="date" id="history-date" aria-label="Data do diário" max="' + today + '" value="' + selected + '"></label>') +
    '<div class="diary-layout' + (!list.length && selected === today ? ' first-use' : '') + '"><section class="diary-cycle" aria-label="Ciclo e calendário">' + hero(list, run) + week() + achievement + '</section>' +
    '<section class="diary-routine"><div class="section-head"><div><p class="eyebrow">' + fmt(selected, {weekday: 'long', day: 'numeric', month: 'long'}) + '</p><h2>Hábitos do dia</h2></div><small>' + list.filter(h => h.total >= h.goal).length + ' de ' + list.length + ' feitos</small></div>' +
    toolbar +
    (list.length ? habitRows(list, false) : '<p class="empty">' + (selected === today ? 'Adicione seu primeiro hábito em 1 toque abaixo.' : 'Nenhum hábito programado para esta data.') + '</p>') +
    (selected === today ? quickAddBar(!list.length) : '') +
    '</section></div>';
}

function manage() {
  const list = habits(data, today);
  if (isAndroid) return header('Hábitos', btn('pick', 'Adicionar', 'secondary', 'plus')) +
    (list.length ? habitRows(list, true) : '<p class="empty">Sua rotina começa com o primeiro hábito.</p>');
  return header('Meus hábitos', btn('new', 'Criar hábito', 'primary', 'plus')) +
    '<div class="manage-layout"><section><div class="section-head"><h2>Minha rotina</h2><small>' + list.length + ' ativos</small></div>' +
    (list.length ? habitRows(list, true) : '<p class="empty">Adicione uma sugestão ao lado ou crie seu próprio hábito abaixo.</p>') +
    quickAddBar(false) +
    '</section><section>' + suggestions() + '</section></div>';
}

const historyLabels = {
  done: 'Meta atingida', empty: 'Sem registro', partial: 'Meta parcial',
  inactive: 'Hábito inativo', future: 'Dia futuro'
};

const shortDate = d => fmt(d, {day:'numeric', month:'short'}).replace(' de ', ' ').replace('.', '');
const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function todayRing(list) {
  const done = list.filter(h => h.total >= h.goal).length;
  const pct = Math.round(100 * done / list.length);
  // For a large routine, a single completion arc stays legible at phone size.
  const segments = list.length > 18 ? [{total:done, goal:list.length}] : list;
  const step = 2 * Math.PI / segments.length;
  const point = angle => [120 + 92 * Math.sin(angle), 120 - 92 * Math.cos(angle)];
  const arcs = segments.map((h, i) => {
    const gap = segments.length <= 8 ? .16 : Math.min(.075, step * .11);
    const start = i * step + gap, end = (i + 1) * step - gap;
    const arc = 'M' + point(start).join(' ') + ' A92 92 0 ' + (end - start > Math.PI ? 1 : 0) + ' 1 ' + point(end).join(' ');
    const ratio = Math.min(1, h.total / h.goal);
    const cat = h.id ? symbol(h) : 'spark';
    const [x, y] = point((start + end) / 2);
    const glyph = h.id && segments.length <= 10 ? `<svg x="${x-8}" y="${y-8}" width="16" height="16" viewBox="0 0 24 24" class="ring-glyph">${paths[cat]}</svg>` : '';
    return `<g data-hue="${cat}" stroke-linecap="${segments.length <= 8 ? 'round' : 'butt'}"><path class="ring-track" d="${arc}"/>
      ${ratio > 0 ? `<path class="ring-fill" d="${arc}" pathLength="1" stroke-dasharray="${ratio} 1"/>` : ''}${glyph}</g>`;
  }).join('');
  return `<div class="stats-ring"><svg viewBox="0 0 240 240" aria-hidden="true">${arcs}</svg>
    <div><strong>${pct}<small>%</small></strong><span>${done} de ${list.length} feitos</span></div></div>`;
}

function todayStats() {
  const list = habits(data, today);
  if (!list.length) return '<div class="stats-empty"><p>Nenhum hábito para hoje.</p>' + btn('nav:habits', 'Escolher hábitos', 'secondary') + '</div>';
  const items = list.map(h => {
    const cat = symbol(h);
    const value = h.type === 'count' ? number(h.total) + ' / ' + number(h.goal) + ' ' + esc(h.unit)
      : h.total >= h.goal ? 'Feito' : 'Pendente';
    return `<li data-hue="${cat}"><span class="stats-symbol">${icon(cat)}</span>
      <span class="stats-name">${esc(h.name)}</span><span class="stats-value">${value}</span>
      <progress aria-label="Progresso de ${esc(h.name)}" value="${Math.min(h.total,h.goal)}" max="${h.goal}"></progress></li>`;
  }).join('');
  return `<div class="stats-today"><div class="stats-figure"><p>${fmt(today, {weekday:'long', day:'numeric', month:'long'})}</p>${todayRing(list)}</div>
    <section><h2 class="stats-subtitle">Por hábito</h2><ul class="stats-list">${items}</ul></section></div>`;
}

function periodControl(period, title) {
  return `<div class="history-period">${iconBtn('historyStep:previous', 'Período anterior', 'left')}
    <strong aria-live="polite">${title}</strong>
    <button type="button" class="iconbtn" data-act="historyStep:next" aria-label="Próximo período" ${period.next > today ? 'disabled' : ''}>${icon('right')}</button></div>`;
}

function historyCards(period, layout) {
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  if (!rows.length) return '<p class="empty">Nenhum hábito ativo neste período.</p>';
  const states = new Set();
  const labels = weekdays.map(d => '<span>' + d + '</span>').join('');
  const cards = rows.map(row => {
    const cells = row.days.map((state, i) => {
      states.add(state);
      const label = shortDate(dates[i]) + ' · ' + historyLabels[state];
      return `<span class="history-cell ${state}" role="img" aria-label="${label}" title="${label}">${layout === 'week' && state === 'done' ? icon('check') : ''}</span>`;
    }).join('');
    const cat = symbol(row);
    const chart = layout === 'heat' ? `<div class="stats-map"><div class="map-labels" aria-hidden="true">${labels}</div><div class="heat-grid">${cells}</div></div>`
      : (layout === 'week' ? `<div class="week-labels" aria-hidden="true">${labels}</div>` : '') + `<div class="history-strip">${cells}</div>`;
    return `<article class="history-card stats-card stats-${layout}" data-hue="${cat}"><div class="history-card-head"><span class="stats-symbol">${icon(cat)}</span><h2>${esc(row.name)}</h2>
      <small aria-label="${row.done} de ${row.eligible} dias com meta atingida">${row.done}/${row.eligible} dias</small></div>${chart}</article>`;
  }).join('');
  const legend = Object.entries(historyLabels).filter(([state]) => states.has(state)).map(([state, label]) =>
    `<span><i class="history-cell ${state}" aria-hidden="true"></i>${label}</span>`).join('');
  return `<div class="history-cards">${cards}</div><div class="history-legend">${legend}</div>`;
}

function overallScreen() {
  const {current, best, done, eligible} = Retiro.overallStats(data, today);
  const days = n => number(n) + (n === 1 ? ' dia' : ' dias');
  const metrics = [['Sequência atual', days(current)], ['Melhor sequência', days(best)],
    ['Metas atingidas', number(done)], ['Taxa de conclusão', eligible ? Math.round(done * 100 / eligible) + '%' : '—']];
  const period = showMonth ? Retiro.historyPeriod(historyDate, 'month') : {
    start:offset(Retiro.weekStart(today), -77), end:offset(Retiro.weekStart(today), 6)
  };
  const title = showMonth ? fmt(period.start, {month:'long', year:'numeric'}) : 'Últimas 12 semanas';
  return `<dl class="stats-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <p class="stats-note">A sequência conta dias seguidos com todas as metas atingidas.</p>
    <div class="stats-range"><h2 class="stats-subtitle">${showMonth ? 'Histórico mensal' : title}</h2>${btn('statsRange', showMonth ? 'Ver 12 semanas' : 'Consultar mês', 'text-button')}</div>
    ${showMonth ? periodControl(period, title) : '<p class="stats-note">' + shortDate(period.start) + ' – ' + shortDate(today) + '</p>'}
    ${historyCards(period, showMonth ? 'month' : 'heat')}`;
}

function historyScreen() {
  const switcher = [['today','Hoje'], ['week','Semana'], ['overall','Geral']].map(([mode, label]) =>
    `<button type="button" data-act="historyMode:${mode}" aria-pressed="${mode === historyMode}">${label}</button>`).join('');
  let content;
  if (historyMode === 'today') content = todayStats();
  else if (historyMode === 'overall') content = overallScreen();
  else {
    const period = Retiro.historyPeriod(historyDate, 'week');
    content = periodControl(period, shortDate(period.start) + ' – ' + shortDate(period.end) + ' · ' + period.end.slice(0,4)) + historyCards(period,'week');
  }
  return header('Estatísticas') + `<section class="history-view stats-view"><div class="history-mode" role="group" aria-label="Período das estatísticas">${switcher}</div>${content}</section>`;
}

function connection() {
  const state = '<p id="sync-state" class="status" role="status">' + esc(syncStatus) + '</p>';
  if (isMac) {
    const info = pairingInfo;
    const ips = (info?.addresses || []).filter(ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
    return header('Sincronizar') + `<section class="config"><h2>Conectar seu Galaxy</h2>
      <p>Conecte os aparelhos ao mesmo Wi-Fi. No Galaxy, abra Sincronizar e informe os dados deste Mac.</p>
      <dl class="pair-values"><dt>Endereço do Mac</dt><dd><code>${esc(info ? ips.join(' ou ') || 'Conecte o Mac ao Wi-Fi' : 'Buscando endereço…')}</code></dd>
      <dt>Código de pareamento</dt><dd><code>${esc(info?.secret || 'Aguardando código…')}</code></dd></dl>
      <p class="sub">Mantenha o Monk aberto no Mac durante a sincronização.</p>
      ${info?.error ? '<p class="status" role="alert">' + esc(info.error) + '</p>' : ''}${state}</section>`;
  }
  return header('Sincronizar') + '<section class="config"><h2>Conectar ao Mac</h2><p>Na mesma rede Wi-Fi, abra Sincronizar no Mac e insira os dados abaixo.</p><form id="pair-form"><label>Endereço do Mac<input name="host" placeholder="192.168.1.10" autocomplete="off" spellcheck="false" maxlength="15" required value="' + esc(pair?.host || '') + '"></label><label>Código de pareamento<input name="code" type="password" autocomplete="off" required maxlength="32" value="' + esc(pair?.code || '') + '"></label><div class="pair-actions"><button class="primary">Sincronizar agora</button></div></form>' + state + '</section>';
}

function actionElement(action) {
  return action ? document.querySelector('[data-act="' + CSS.escape(action) + '"]') : null;
}

function updateFab() {
  const fab = $('#fab-voice');
  if (!fab) return;
  const list = habits(data, today);
  fab.hidden = isAndroid || !(tab === 'diary' && selected === today && list.length > 0);
}

function render() {
  const focused = document.activeElement;
  const restore = $('#main').contains(focused) ? focused.dataset.act : null;
  const wasHeading = focused.matches('h1');
  if (!$('nav').childElementCount) {
    if (isAndroid) $('#phone-settings-button').innerHTML = icon('settings');
    $('nav').innerHTML = nav.filter(([id]) => !isAndroid || id !== 'sync').map(([id, name, glyph], i) =>
      `<button type="button" data-act="nav:${id}" title="${name}${isMac ? ' · ⌘' + (i + 1) : ''}">${icon(glyph)}<span>${name}</span></button>`
    ).join('');
  }
  for (const item of $('nav').children) {
    if (item.dataset.act === 'nav:' + tab) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  $('#main').innerHTML = tab === 'diary' ? diary() : tab === 'habits' ? manage() : tab === 'history' ? historyScreen() : connection();
  updateFab();
  if (restore && !dialog.open) {
    const replacement = actionElement(restore);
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

dialog.addEventListener('input', e => {
  for (const field of e.target.form?.elements || []) field.setCustomValidity?.('');
});

function modal(title, form, body) {
  if (!dialog.open) modalOrigin = document.activeElement.dataset.act;
  $('#panel').innerHTML = '<div class="modal-head"><h2 id="modal-title">' + esc(title) + '</h2>' + iconBtn('close', 'Fechar', 'close') + '</div><form id="' + form + '">' + body + '</form>';
  if (!dialog.open) dialog.showModal();
  if (form === 'archive-form') dialog.querySelector('form [data-act="close"]').focus();
}

dialog.addEventListener('close', () => {
  const target = actionElement(modalOrigin) || $('nav [aria-current]');
  target?.focus({preventScroll: true});
});

const save = '<button class="primary" type="submit">Salvar</button>';
let editingId, editingSeen;

function edit(h) {
  editingId = h?.id || newId();
  const currentType = h ? Retiro.entryMode(h) : 'check';
  const currentIcon = h ? symbol(h) : 'spark';
  const typeCards = [
    ['check', 'Check diário', '1 toque para marcar', 'check'],
    ['dose', 'Água / Doses', 'Somar +500 ml', 'water'],
    ['target', 'Meta diária', 'Ex.: 10 pág, 30 min', 'book'],
    ['avoid', 'Evitar no dia', 'Ex.: sem jogos', 'pause']
  ];
  const goalChips = [
    ['10', 'páginas', '10 pág'],
    ['30', 'min', '30 min'],
    ['3', 'L', '3 L'],
    ['15', 'min', '15 min'],
    ['5', 'km', '5 km']
  ];
  modal(
    h ? 'Editar hábito' : 'Criar hábito',
    'habit-form',
    '<label>Nome<input autofocus required maxlength="80" name="name" value="' + esc(h?.name || '') + '" placeholder="Ex.: Caminhar no parque"></label>' +
    (isAndroid ? '<label>Como registrar<select name="type">' +
      [...typeCards, ['count', 'Quantidade diária']].map(([v,label]) =>
        '<option value="' + v + '"' + (currentType === v ? ' selected' : '') + '>' + label + '</option>').join('') +
      '</select></label>' : '<div><span class="field-label">Como registrar</span>' +
    '<input type="hidden" name="type" value="' + esc(currentType === 'count' ? 'target' : currentType) + '">' +
    '<div class="type-grid">' + typeCards.map(([v, label, sub, glyph]) =>
      '<button type="button" class="type-card" data-pick-type="' + v + '" aria-pressed="' + ((currentType === 'count' ? 'target' : currentType) === v) + '">' + icon(glyph) + '<span>' + label + '<small>' + sub + '</small></span></button>'
    ).join('') + '</div></div>') +
    '<div data-count><div class="goal-row"><label>Meta diária<input type="number" min="0.001" max="1000000" step="0.001" name="goal" required value="' + (h?.goal || 10) + '"></label>' +
    '<label>Unidade<input maxlength="24" name="unit" required value="' + esc(h?.unit || '') + '" placeholder="páginas, L, min…"></label></div>' +
    '<div class="goal-presets">' + goalChips.map(([g, u, txt]) =>
      '<button type="button" class="chip" data-goal-preset="' + g + '|' + u + '">' + txt + '</button>'
    ).join('') + '</div></div>' +
    '<label data-dose>Volume por toque (ml)<input type="number" name="doseMl" min="1" max="1000000" step="1" required value="' + (h?.doseMl ?? 500) + '"></label>' +
    (isAndroid ? '<details><summary>Ícone e efeito visual</summary>' : '<div><span class="field-label">Ícone e efeito visual</span>') +
    '<input type="hidden" name="icon" value="' + esc(currentIcon) + '">' +
    '<div class="icon-picker">' + iconCatalog.map(([key, label]) =>
      '<button type="button" class="icon-pick" data-pick-icon="' + key + '" aria-pressed="' + (currentIcon === key) + '" aria-label="' + label + '" title="' + label + '">' + icon(key) + '</button>'
    ).join('') + '</div>' + (isAndroid ? '</details>' : '</div>') +
    save + (h ? btn('archive:' + h.id, 'Arquivar hábito', 'text-button') : '')
  );
  typeFields();
}

function typeFields() {
  const form = $('#habit-form');
  if (!form) return;
  const val = form.elements.type.value;
  const dose = val === 'dose';
  const show = ['count', 'target', 'dose'].includes(val);
  const doseLabel = form.querySelector('[data-dose]');
  doseLabel.hidden = !dose;
  doseLabel.style.display = dose ? '' : 'none';
  form.elements.doseMl.disabled = !dose;
  if (dose) {
    if (!form.elements.unit.value || !Retiro.volumeScale(form.elements.unit.value)) form.elements.unit.value = 'L';
    if (Number(form.elements.goal.value) === 10 || !form.elements.goal.value) form.elements.goal.value = 3;
  }
  form.querySelectorAll('[data-count]').forEach(block => {
    block.style.display = show ? 'grid' : 'none';
    block.style.gap = '8px';
    block.querySelectorAll('input').forEach(inp => inp.disabled = !show);
  });
}

function focusModal() {
  const f = data.focus?.value;
  modal('Período de foco', 'focus-form', '<label>Intenção do ciclo<input name="name" maxlength="80" required autofocus value="' + esc(f?.name || 'Modo monge') + '"></label><label>Primeiro dia<input type="date" name="start" required value="' + (f?.start || today) + '"></label><label>Último dia<input type="date" name="end" required value="' + (f?.end || offset(today, 29)) + '"></label>' + save);
}

async function navigate(id) {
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
    if (tab === 'sync') render();
  }
}

document.addEventListener('click', e => {
  // Handle 1-tap pickers inside habit creation modal
  const pickType = e.target.closest('[data-pick-type]');
  if (pickType) {
    const form = $('#habit-form');
    if (form) {
      form.elements.type.value = pickType.dataset.pickType;
      form.querySelectorAll('[data-pick-type]').forEach(b => b.setAttribute('aria-pressed', String(b === pickType)));
      if (pickType.dataset.pickType === 'dose') {
        const waterBtn = form.querySelector('[data-pick-icon="water"]');
        waterBtn?.click();
      } else if (pickType.dataset.pickType === 'avoid') {
        const pauseBtn = form.querySelector('[data-pick-icon="pause"]');
        pauseBtn?.click();
      }
      typeFields();
    }
    return;
  }
  const pickIcon = e.target.closest('[data-pick-icon]');
  if (pickIcon) {
    const form = $('#habit-form');
    if (form) {
      form.elements.icon.value = pickIcon.dataset.pickIcon;
      form.querySelectorAll('[data-pick-icon]').forEach(b => b.setAttribute('aria-pressed', String(b === pickIcon)));
      MonkFeedback.preview?.(pickIcon, pickIcon.dataset.pickIcon);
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
  const current = ['log', 'toggle', 'dose'].includes(action) ? habits(data, selected).find(h => h.id === id) : null;

  if (['historyMode', 'historyStep', 'statsRange'].includes(action)) {
    if (action === 'historyMode') {
      historyMode = id;
      localStorage.setItem('monk.statsTab', id);
      historyDate = today;
      showMonth = false;
    } else if (action === 'statsRange') {
      showMonth = !showMonth;
      historyDate = today;
    } else {
      const period = Retiro.historyPeriod(historyDate, historyMode);
      historyDate = period[id];
      if (today >= historyDate && today <= Retiro.historyPeriod(historyDate, historyMode).end) historyDate = today;
    }
    render();
    const replacement = document.querySelector('[data-act="' + button.dataset.act + '"]');
    (replacement.disabled ? document.querySelector('[data-act="historyStep:previous"]') : replacement).focus({preventScroll: true});
    return;
  }
  if (action === 'calendar') phoneCalendar();
  if (action === 'pick') phonePicker();
  if (action === 'settings') phoneSettings();
  if (action === 'pairing') {dialog.close(); void navigate('sync');}
  if (action === 'appearance') {dialog.close(); $('#open-appearance').click();}
  if (action === 'voice') void openVoice();
  if (action === 'nav') void navigate(id);
  if (action === 'day' || action === 'week') {
    selected = action === 'day' ? id : offset(selected, Number(id));
    if (selected > today) selected = today;
    if (dialog.open && $('#phone-calendar')) {
      if (action === 'day') dialog.close();
      else phoneCalendar();
    }
    render();
  }
  if (action === 'new') edit();
  if (action === 'edit') edit(habits(data, today).find(h => h.id === id));
  if (action === 'close') dialog.close();
  if (action === 'focus') focusModal();
  if (action === 'preset') {
    const [, name, type, goal, unit, glyph, mode, doseMl] = presets.find(p => p[0] === id);
    const record = {name, type, goal, unit, icon: glyph};
    if (['target', 'dose', 'count'].includes(mode)) record.mode = mode;
    if (doseMl) record.doseMl = doseMl;
    write('habit/' + id + '/' + today, record);
    const addedRow = $('[data-habit="' + id + '"] .symbol');
    if (addedRow) MonkFeedback.progress?.(addedRow, {habitKind: glyph});
    if (isAndroid && dialog.open) dialog.close();
    toast('Hábito adicionado · ' + name);
  }
  if (action === 'toggle') editingSeen = undefined;
  if (action === 'toggle' && current) write('log/' + id + '/' + selected, current.total >= current.goal ? 0 : current.goal);
  if (action === 'dose' && current && Retiro.entryMode(current) === 'dose') {
    const amount = Retiro.doseAmount(current);
    if (amount + current.total > 1000000) { toast('Limite diário atingido.'); return; }
    write('voice/' + newId() + '/' + selected, {id, unit: current.unit, amount, cancelled: false});
    toast(current.name + ' · ' + number(current.total + amount) + ' de ' + number(current.goal) + ' ' + current.unit + (current.total + amount >= current.goal ? ' · Meta atingida' : ''));
  }
  if (action === 'log' && current) {
    editingId = id;
    editingSeen = Retiro.contributions(data, id, selected, current.unit);
    modal(current.name, 'log-form', '<label>Total do dia em ' + esc(current.unit) + '<input type="number" name="total" min="0" max="1000000" step="0.001" autofocus required value="' + current.total + '"></label><p class="sub">Meta de ' + number(current.goal) + ' ' + esc(current.unit) + ' em ' + fmt(selected, {day: 'numeric', month: 'long'}) + '.</p>' + save);
    $('#log-form input').select();
  }
  if (action === 'archive') {
    modal('Arquivar hábito?', 'archive-form', '<p>O hábito sairá da rotina de hoje em diante. Os registros de dias anteriores continuam no diário.</p><button class="primary">Arquivar</button>' + btn('close', 'Cancelar'));
  }
});

document.addEventListener('change', e => {
  if (isAndroid && e.target.matches('#habit-form select[name="type"]')) {
    typeFields();
    if (e.target.value === 'dose') $('#habit-form [data-pick-icon="water"]')?.click();
  }
  if (e.target.id === 'history-date' && e.target.value && e.target.value <= today) { selected = e.target.value; if ($('#phone-calendar') && dialog.open) dialog.close(); render(); }
});

document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'voice-quick-form') return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f));

  if (f.id === 'quick-add-form') {
    const raw = String(v.quick || '').trim();
    if (!raw) { f.elements.quick.focus(); return; }
    const {id, habit} = parseQuickHabit(raw);
    write('habit/' + id + '/' + today, habit);
    const addedRow = $('[data-habit="' + id + '"] .symbol');
    if (addedRow) MonkFeedback.progress?.(addedRow, {habitKind: habit.icon || 'spark'});
    if (isAndroid && dialog.open) dialog.close();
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
  if (f.id === 'focus-form' && v.end < v.start) { fieldError(f.elements.end, 'Escolha um fim igual ou posterior ao início.'); return; }
  if (f.id === 'habit-form') {
    const measured = ['target', 'count', 'dose'].includes(v.type);
    if (measured && !v.unit.trim()) { fieldError(f.elements.unit, 'Informe a unidade da meta.'); return; }
    if (v.type === 'dose' && !Retiro.volumeScale(v.unit)) { fieldError(f.elements.unit, 'Para água, use L ou ml como unidade da meta.'); return; }
    const habit = {
      name: v.name.trim(),
      type: measured ? 'count' : v.type,
      goal: measured ? Number(v.goal) : 1,
      unit: measured ? v.unit.trim() : v.type === 'avoid' ? 'dia' : 'vez',
      icon: Retiro.validIcons.includes(v.icon) ? v.icon : inferIcon(v.name, v.type)
    };
    if (measured) habit.mode = v.type;
    if (v.type === 'dose') habit.doseMl = Number(v.doseMl);
    write('habit/' + editingId + '/' + today, habit);
  }
  if (f.id === 'log-form') write('log/' + editingId + '/' + selected, Number(v.total));
  if (f.id === 'focus-form') write('focus', {name: v.name.trim(), start: v.start, end: v.end});
  if (f.id === 'archive-form') write('habit/' + editingId + '/' + today, null);
  dialog.close();
});

window.dismissRetiro = () => {
  if ($('#voice-dialog').open) { $('#voice-dialog').close(); return true; }
  if ($('#appearance').open) { $('#appearance').close(); return true; }
  if (dialog.open) { dialog.close(); return true; }
  if (tab !== 'diary') { void navigate('diary'); return true; }
  return false;
};

window.finishAndroidSync = value => { if (androidCallback) androidCallback(value); };
function runAndroid(candidate) {
  return new Promise((resolve, reject) => {
    androidCallback = value => {
      androidCallback = null;
      try { if (!value) throw Error(); resolve(JSON.parse(value)); } catch (e) { reject(e); }
    };
    AndroidRetiro.sync(candidate.host, candidate.code, JSON.stringify(data));
  });
}

function status(s) {
  syncStatus = s;
  const el = $('#sync-state');
  if (el && el.textContent !== s) el.textContent = s;
}

function sync(candidate = pair) {
  if (syncJob) return syncJob;
  if (!window.MacRetiro && (!window.AndroidRetiro || !candidate)) return Promise.resolve(false);
  syncJob = (async () => {
    try {
      const received = window.MacRetiro ? await MacRetiro.sync(data) : await runAndroid(candidate);
      const next = merge(data, received);
      if (JSON.stringify(next) !== JSON.stringify(data)) { store(next); if (tab !== 'sync') render(); }
      const time = new Date().toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
      status((window.MacRetiro ? 'Diário salvo no Mac às ' : 'Última sincronização às ') + time + '.');
      return true;
    } catch {
      status(window.MacRetiro ? 'Falha ao salvar a cópia do Mac. Tentaremos novamente.' : 'Salvo no celular. Confira a rede, o código e se o Monk Habit Tracker está aberto no Mac.');
      return false;
    } finally { syncJob = null; }
  })();
  return syncJob;
}

function refresh() {
  if (document.hidden) return;
  const next = day();
  importWidgetTaps(next !== today || !widgetInitialized);
  widgetInitialized = true;
  if (next !== today) {
    if (selected === today) selected = next;
    if (historyDate === today) historyDate = next;
    today = next;
    if (!dialog.open) render();
  }
  void sync();
}

window.MacRetiro?.onNavigate?.(destination => {
  if (document.querySelector('dialog[open]')) return;
  if (destination === 'appearance') $('#open-appearance').click();
  else if (nav.some(([id]) => id === destination)) void navigate(destination);
});

let widgetInitialized = false;
render();
refresh();
setInterval(refresh, 5000);
document.addEventListener('visibilitychange', refresh);
