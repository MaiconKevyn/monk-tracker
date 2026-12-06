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
  ['dieta', 'Seguir a dieta', 'check', 1, 'vez', 'utensils', 'check'],
  ['caminhada', 'Caminhar', 'count', 30, 'min', 'sun', 'target'],
  ['meditar', 'Meditar', 'count', 10, 'min', 'meditate', 'target'],
  ['jogos', 'Dia sem videogame', 'avoid', 1, 'dia', 'pause', 'avoid'],
  ['ingles', 'Estudar inglês', 'count', 30, 'min', 'study', 'count'],
  ['escrever', 'Escrever no diário', 'check', 1, 'vez', 'journal', 'check']
];

const iconCatalog = [
  ['water', 'Água'], ['book', 'Leitura'], ['fitness', 'Treino'], ['sun', 'Caminhada'],
  ['meditate', 'Meditar'], ['study', 'Estudo'], ['journal', 'Diário'], ['pause', 'Evitar'],
  ['utensils', 'Alimentação'], ['moon', 'Sono'], ['spark', 'Foco']
];

const nav = [
  ['diary', 'Diário', 'home'],
  ['history', 'Estatísticas', 'chart'],
  ['settings', 'Ajustes', 'settings']
];

const newId = () => crypto.randomUUID();
const device = localStorage.retiroDevice || (localStorage.retiroDevice = newId());
let data = merge(JSON.parse(localStorage.retiroData || '{}'));
let pair = JSON.parse(localStorage.retiroPair || 'null');
let today = day(), selected = today, tab = 'diary', timer, syncJob, androidCallback;
const savedStatsTab = localStorage.getItem('monk.statsTab');
let historyMode = ['week', 'overall'].includes(savedStatsTab) ? savedStatsTab : 'today';
let showMonth = false;
let calendarOpen = false;
let historyDate = today;
let expandedWeekHabit = null;
let comparingWeeks = false;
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
  if (!window.AndroidRetiro) return;
  const roster = Retiro.routine(data, date);
  const quickWeek = [], waterWeek = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const list = roster.filter(h => !h.weekdays || h.weekdays.includes(weekday));
    const items = list.slice(0, 3).map(h => {
      const mode = Retiro.entryMode(h);
      return {
        id: h.id, name: h.name, mode, unit: h.unit, total: h.total, goal: h.goal,
        done: h.total >= h.goal, doseMl: mode === 'dose' ? (h.doseMl ?? 500) : 0,
        amount: mode === 'dose' ? Retiro.doseAmount(h) : h.goal
      };
    });
    quickWeek.push({date, items, completed: list.filter(h => h.total >= h.goal).length, totalCount: list.length});
    const water = list.find(h => Retiro.entryMode(h) === 'dose');
    waterWeek.push(water ? {
      date, id:water.id, name:water.name, unit:water.unit, total:water.total, goal:water.goal,
      doseMl:water.doseMl ?? 500, amount:Retiro.doseAmount(water)
    } : {});
  }
  AndroidRetiro.quickSnapshot?.(JSON.stringify({week:quickWeek}), JSON.stringify(acceptedQuick));
  AndroidRetiro.waterSnapshot?.(JSON.stringify({week:waterWeek}), JSON.stringify(acceptedWater));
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
  const beforeChallenge = ['log', 'voice'].includes(kind) && date === today ? Retiro.challengeProgress(data, today) : null;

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
    const afterChallenge = beforeChallenge?.active ? Retiro.challengeProgress(data, today) : null;
    const ignitedToday = Boolean(beforeChallenge?.active && !beforeChallenge.todayDone && afterChallenge?.todayDone && !afterChallenge.broken);
    const target = $('#voice-dialog').open ? $('#voice-status') : $('[data-habit="' + habitId + '"] .symbol');
    const effectKind = habitEffectKind(habit);

    if (habit.total < habit.goal && updated && updated.total >= habit.goal) {
      const completedAll = (nowAllDone && !wasAllDone) || ignitedToday;
      MonkFeedback.complete(target, {habitKind: effectKind, allDone: completedAll});
      if (ignitedToday) {
        MonkFeedback.ignite?.($('.ch-flame-head') || $('.challenge-card'), {
          conquered: afterChallenge.phase === 'conquered',
          level: afterChallenge.flameLevel
        });
      }
      if (kind === 'log') {
        if (ignitedToday && afterChallenge.phase === 'conquered') {
          toast('🏆 Fronteira Conquistada! Todos os ' + afterChallenge.totalDays + ' dias concluídos!');
        } else if (ignitedToday) {
          toast('🔥 Dia ' + afterChallenge.currentDay + ' aceso! Chama: ' + afterChallenge.flameLabel);
        } else {
          toast(completedAll ? 'Rotina do dia 100% concluída!' : 'Meta atingida · ' + habit.name);
        }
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

function optionCard(action, label, glyph, description = '') {
  return `<button type="button" class="option-card" data-act="${esc(action)}" data-cat="${glyph}">
    <span class="option-symbol">${icon(glyph)}</span><span><strong>${esc(label)}</strong>
    ${description ? '<small>' + esc(description) + '</small>' : ''}</span>${icon('right')}</button>`;
}

function dailyCard(h, pactMeta = null, isMonk = false) {
  const mode = Retiro.entryMode(h);
  const dose = mode === 'dose';
  const done = h.total >= h.goal;
  const glyph = symbol(h);
  const total = number(h.total) + ' de ' + number(h.goal) + ' ' + esc(h.unit);
  const target = mode === 'dose' || mode === 'count' ? total : detail(h);
  const amount = '+' + number(h.doseMl ?? 500) + ' ml';
  const inPact = !pactMeta || !pactMeta.pactSet || pactMeta.pactSet.has(h.id);
  const isSpotlight = Boolean(pactMeta?.spotlightLast && inPact && !done);
  const cue = isSpotlight ? `<em class="daily-flame-cue"> · Falta este para acender o Dia ${pactMeta.currentDay}!</em>` : '';
  if (isMonk) {
    const compactProgress = (mode === 'dose' || mode === 'count')
      ? `${number(h.total)} / ${number(h.goal)} ${esc(h.unit)}`
      : (mode === 'target' ? `${number(h.goal)} ${esc(h.unit)}` : (h.type === 'avoid' ? 'Evitar hoje' : 'Hoje'));
    const rightControl = done
      ? `<span class="monk-check-badge is-done" aria-hidden="true">${icon('check')}</span>`
      : dose
        ? `<span class="monk-dose-pill" aria-hidden="true">${amount}</span>`
        : `<span class="monk-check-badge" aria-hidden="true"></span>`;
    return `<button type="button" class="daily-card monk-card" data-cat="${glyph}" data-habit="${h.id}"
      data-act="${dose ? 'dose' : 'toggle'}:${h.id}" ${dose ? '' : 'aria-pressed="' + done + '"'} data-done="${done}">
      <span class="monk-icon symbol" aria-hidden="true">${icon(glyph)}</span>
      <span class="monk-copy"><strong>${esc(h.name)}</strong><span class="monk-meta">${done ? '<span class="monk-done-txt"> · ✓ Feito</span>' : `<span class="monk-pending-txt"> · ${compactProgress}</span>`}</span></span>
      ${rightControl}</button>`;
  }
  return `<button type="button" class="daily-card" data-cat="${glyph}" data-habit="${h.id}"
    data-act="${dose ? 'dose' : 'toggle'}:${h.id}" ${dose ? '' : 'aria-pressed="' + done + '"'} data-done="${done}"${isSpotlight ? ' data-spotlight="last"' : ''}>
    <span class="daily-check" aria-hidden="true">${done ? icon('check') : ''}</span>
    <span class="daily-tile"><span class="daily-copy"><strong>${esc(h.name)}</strong>
      <small>${target}${dose ? ' · ' + amount : ''}${cue}</small></span>
      <span class="daily-symbol symbol" aria-hidden="true">${isSpotlight ? icon('flame') : icon(glyph)}</span></span></button>`;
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

function week() {
  const period = Retiro.historyPeriod(selected, 'week');
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  const buttons = dates.map((d, i) => {
    const states = rows.map(row => row.days[i]).filter(state => state !== 'inactive' && state !== 'future' && state !== 'rest');
    let dot = '';
    if (states.length && states.every(state => state === 'done')) dot = 'done';
    else if (states.some(state => state === 'done' || state === 'partial')) dot = 'partial';
    else if (d === today) dot = 'today-ring';
    const complete = dot === 'done';
    const label = fmt(d, {dateStyle:'full'}) + (complete ? ' · Todas as metas atingidas' : '');
    // A visible day just changed. Opening or revisiting a completed week stays quiet.
    const ignite = complete && document.querySelector(`.diary-calendar [data-act="day:${d}"] .day-dot`);
    const mark = complete
      ? `<span class="day-flame${ignite ? ' ignite' : ''}">${icon('flame')}</span>`
      : `<i class="day-dot ${dot}"></i>`;
    return `<button type="button" class="day" aria-pressed="${d === selected}" data-act="day:${d}"
      ${d > today ? 'disabled' : ''} aria-label="${label}" title="${label}">
      <b>${Number(d.slice(-2))}</b><small>${fmt(d, {weekday:'short'}).replace('.', '')}</small>
      <span class="day-status" aria-hidden="true">${mark}</span></button>`;
  }).join('');
  const month = fmt(selected, {month:'long', year:'numeric'}).replace(' de ', ' ');
  return '<section class="diary-calendar"><div class="calendar-head"><h1 tabindex="-1">' +
    btn('calendar', esc(month[0].toUpperCase() + month.slice(1)), 'calendar-month', 'calendar', 'Escolher data · ' + month) +
    '</h1>' + iconBtn('week:-7', 'Semana anterior', 'left') +
    (period.next > today ? '<button type="button" class="iconbtn" disabled aria-label="Próxima semana">' + icon('right') + '</button>' : iconBtn('week:7', 'Próxima semana', 'right')) +
    '</div><div class="days">' + buttons + '</div></section>';
}

function phoneCalendar() {
  const run = streak(data, selected);
  const sequence = run ? '<p class="sub">' + run + (run === 1 ? ' dia de sequência' : ' dias de sequência') + '</p>' : '';
  modal('Escolher dia', 'phone-calendar', '<label>Ir para a data<input type="date" id="history-date" max="' +
    today + '" value="' + selected + '"></label>' + sequence +
    (selected !== today ? btn('day:' + today, 'Voltar para hoje', 'secondary') : ''));
}

function addHabitDialog() {
  const known = new Set(Retiro.routine(data, today).map(h => h.id));
  const options = presets.filter(p => !known.has(p[0])).map(([id, name, , , , glyph]) =>
    optionCard('preset:' + id, name, glyph)).join('');
  modal('Adicionar hábito', 'quick-add-form',
    '<label>Novo hábito<input name="quick" maxlength="80" placeholder="Ex.: Ler 10 páginas" autocomplete="off"></label>' +
    '<button class="primary" type="submit">Adicionar</button>' +
    (options ? '<details><summary>Escolher uma sugestão</summary><div class="phone-options">' + options + '</div></details>' : '') +
    btn('new', 'Personalizar meta', 'text-button', 'pen'));
}

function settingsScreen() {
  const ch = Retiro.challengeProgress(data, today);
  const focusDesc = ch.active
    ? `${ch.name} · ${ch.phase === 'conquered' ? 'Conquistado!' : ch.broken ? 'Chama apagada' : `Dia ${ch.currentDay}/${ch.totalDays} (${ch.percent}%)`}`
    : 'Definir linha do tempo e pacto de foco';
  return header('Ajustes') + '<div class="diary-settings">' + optionCard('appearance', 'Aparência', 'sun') +
    optionCard('focus', 'Desafio Modo Monge', 'flame', focusDesc) +
    optionCard('pairing', isMac ? 'Sincronizar com o Android' : 'Sincronizar com o Mac', 'sync') + '</div>';
}

function editRoutine() {
  const roster = Retiro.routine(data, today);
  const options = roster.map((h, i) => {
    const move = (action, label, arrow, disabled) =>
      `<button type="button" class="iconbtn" data-act="${action}:${h.id}" aria-label="${label} · ${esc(h.name)}" ${disabled ? 'disabled' : ''}>${arrow}</button>`;
    const frequency = h.weekdays ? weekdays.filter((_, d) => h.weekdays.includes((d + 1) % 7)).join(' · ') : 'Todos os dias';
    return `<div class="routine-row">${optionCard('edit:' + h.id, h.name, symbol(h), frequency)}
      ${move('moveUp','Mover para cima','↑',i === 0)}${move('moveDown','Mover para baixo','↓',i === roster.length - 1)}</div>`;
  }).join('');
  modal('Editar rotina', 'routine-editor', options || btn('pick', 'Adicionar hábito', 'secondary', 'plus'));
}

function correctable(h) {
  return ['count','dose'].includes(Retiro.entryMode(h));
}

function diary() {
  const list = habits(data, selected);
  const current = selected === today;
  const ch = Retiro.challengeProgress(data, today);
  if (document.documentElement.dataset.style === 'prism') return prismDiary(list, ch);
  if (document.documentElement.dataset.style === 'glass') return glassDiary(list, ch);
  const hasChallenge = ch.active;
  const pactSet = hasChallenge && ch.pactIds?.length ? new Set(ch.pactIds) : null;
  const pactActiveOnSelected = pactSet ? list.some(h => pactSet.has(h.id)) : false;
  const pactMeta = hasChallenge && current && !ch.broken ? {
    pactSet: pactActiveOnSelected ? pactSet : null,
    spotlightLast: ch.todayRemainingHabits === 1,
    currentDay: ch.currentDay || 1
  } : null;
  const isMonk = document.documentElement.dataset.style === 'monk';
  const finished = list.filter(h => h.total >= h.goal).length;
  const heading = current ? (hasChallenge ? 'Missões de hoje' : 'Hábitos de hoje') : 'Hábitos de ' + fmt(selected, {day:'numeric', month:'short'});
  const shortcut = current
    ? (list.length ? (isMonk ? `<button type="button" class="monk-voice-pill" data-act="voice" aria-label="Falar hábito">${icon('mic')}<span>Falar hábito</span></button>` : iconBtn('voice', 'Registrar por voz', 'mic')) : '')
    : btn('day:' + today, 'Voltar para hoje', 'secondary diary-today-btn');
  const add = btn('pick', 'Adicionar', 'secondary diary-add', 'plus', 'Adicionar hábito');
  const monkFooterAdd = isMonk && current && list.length ? btn('pick', 'Adicionar hábito', 'text-button', 'plus') : '';
  const editRoutineButton = current && Retiro.routine(data, today).length ? btn('routine', 'Editar rotina', 'text-button', 'pen') : '';
  const totals = list.some(correctable) ? btn('totals', 'Corrigir total', 'text-button', 'pen') : '';
  const cards = list.length ? '<div class="daily-cards">' + list.map(h => dailyCard(h, pactMeta, isMonk)).join('') + '</div>'
    : '<div class="stats-empty"><p>' + (current ? (Retiro.routine(data, today).length ? 'Dia de descanso programado.' : 'Qual missão você quer colocar no seu pacto?') : 'Nenhum hábito neste dia.') + '</p>' +
      (current ? btn('pick', 'Adicionar hábito', 'primary', 'plus') : '') + '</div>';
  const showCalendar = !hasChallenge || calendarOpen || !current;
  const challengeSection = window.MonkChallenge
    ? MonkChallenge.render(data, today, {selected, calendarOpen: showCalendar})
    : '';
  const topBlock = hasChallenge
    ? `${challengeSection}${showCalendar ? '<div class="calendar-drawer">' + week() + '</div>' : ''}`
    : `${week()}${challengeSection}`;
  const countPair = hasChallenge && current ? `${ch.todayDoneCount}/${ch.todayTotalCount}` : `${finished}/${list.length}`;
  const countLabel = `(${countPair})`;
  const agendaHead = isMonk
    ? `<div class="agenda-head monk-agenda-head"><h2>${heading}${list.length ? ` <span class="monk-count">(${countPair})</span>` : ''}</h2><div class="agenda-actions">${shortcut}</div></div>`
    : `<div class="agenda-head"><h2>${heading}</h2>${list.length ? '<small aria-label="Hábitos concluídos">' + countLabel + '</small>' : ''}<div class="agenda-actions">${shortcut}${current && list.length ? add : ''}</div></div>`;
  return `<div class="daily-view${hasChallenge ? ' has-challenge' : ''}${isMonk ? ' is-monk-ui' : ''}">${topBlock}<section class="daily-agenda">${agendaHead}${cards}
    <div class="daily-footer">${monkFooterAdd}${editRoutineButton}${totals}</div></section></div>`;
}

const historyLabels = {
  done: 'Meta atingida', empty: 'Sem registro', partial: 'Meta parcial',
  rest: 'Descanso programado', inactive: 'Hábito inativo', future: 'Dia futuro'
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
    return `<g data-cat="${cat}" stroke-linecap="${segments.length <= 8 ? 'round' : 'butt'}"><path class="ring-track" d="${arc}"/>
      ${ratio > 0 ? `<path class="ring-fill" d="${arc}" pathLength="1" stroke-dasharray="${ratio} 1"/>` : ''}${glyph}</g>`;
  }).join('');
  return `<div class="stats-ring"><svg viewBox="0 0 240 240" aria-hidden="true">${arcs}</svg>
    <div><strong>${pct}<small>%</small></strong><span>${done} de ${list.length} feitos</span></div></div>`;
}

function todayStats() {
  const list = habits(data, today);
  if (!list.length) return '<div class="stats-empty"><p>Nenhum hábito para hoje.</p>' + btn('pick', 'Adicionar hábito', 'secondary', 'plus') + '</div>';
  const items = list.map(h => {
    const cat = symbol(h);
    const value = h.type === 'count' ? number(h.total) + ' / ' + number(h.goal) + ' ' + esc(h.unit)
      : h.total >= h.goal ? 'Feito' : 'Pendente';
    return `<li data-cat="${cat}"><span class="stats-symbol">${icon(cat)}</span>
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
    return `<article class="history-card stats-card stats-${layout}" data-cat="${cat}"><div class="history-card-head"><span class="stats-symbol">${icon(cat)}</span><h2>${esc(row.name)}</h2>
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
    if (document.documentElement.dataset.style === 'prism') return prismWeek(period, switcher, expandedWeekHabit);
    if (document.documentElement.dataset.style === 'glass') return glassWeek(period, switcher, expandedWeekHabit, comparingWeeks);
    if (document.documentElement.dataset.style === 'orbit') {
      return orbitWeekScreen(period, switcher, expandedWeekHabit, comparingWeeks);
    }
    if (['pixel', 'monk'].includes(document.documentElement.dataset.style)) {
      return monkWeekScreen(period, switcher, expandedWeekHabit);
    }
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

function render() {
  const focused = document.activeElement;
  const restore = $('#main').contains(focused) ? focused.dataset.act : null;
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
    h ? 'Editar hábito' : 'Criar hábito',
    'habit-form',
    '<label>Nome<input autofocus required maxlength="80" name="name" value="' + esc(h?.name || '') + '" placeholder="Ex.: Caminhar no parque"></label>' +
    '<label>Frequência<select name="frequency"><option value="daily">Todos os dias</option><option value="custom"' +
    (h?.weekdays ? ' selected' : '') + '>Escolher dias</option></select></label>' +
    '<fieldset class="routine-days"' + (h?.weekdays ? '' : ' hidden') + '><legend>Dias da semana</legend><div>' +
    weekdays.map((label, i) => {
      const d = (i + 1) % 7;
      return '<label><input type="checkbox" name="weekday" value="' + d + '"' +
        (!h?.weekdays || h.weekdays.includes(d) ? ' checked' : '') + '><span>' + label + '</span></label>';
    }).join('') + '</div></fieldset>' +
    '<label>Como registrar<select name="type">' + types.map(([v, label]) =>
      '<option value="' + v + '"' + (currentType === v ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
    '<div data-count><div class="goal-row"><label>Meta diária<input type="number" min="0.001" max="1000000" step="0.001" name="goal" required value="' + (h?.goal || 10) + '"></label>' +
    '<label>Unidade<input maxlength="24" name="unit" required value="' + esc(h?.unit || '') + '" placeholder="páginas, L, min…"></label></div>' +
    '<div class="goal-presets">' + goalChips.map(([g, u, txt]) =>
      '<button type="button" class="chip" data-goal-preset="' + g + '|' + u + '">' + txt + '</button>'
    ).join('') + '</div></div>' +
    '<label data-dose>Volume por toque (ml)<input type="number" name="doseMl" min="1" max="1000000" step="1" required value="' + (h?.doseMl ?? 500) + '"></label>' +
    '<details><summary>Ícone e efeito visual</summary>' +
    '<input type="hidden" name="icon" value="' + esc(currentIcon) + '">' +
    '<div class="icon-picker">' + iconCatalog.map(([key, label]) =>
      '<button type="button" class="icon-pick" data-pick-icon="' + key + '" aria-pressed="' + (currentIcon === key) + '" aria-label="' + label + '" title="' + label + '">' + icon(key) + '</button>'
    ).join('') + '</div></details>' +
    save + (h ? btn('archive:' + h.id, 'Arquivar hábito', 'text-button') : '')
  );
  typeFields(false);
}

function typeFields(suggestDefaults = true) {
  const form = $('#habit-form');
  if (!form) return;
  const val = form.elements.type.value;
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

function spanBetween(start, end) {
  if (!start || !end || end < start) return 0;
  return Math.round((Date.parse(end + 'T12:00:00') - Date.parse(start + 'T12:00:00')) / 86400000) + 1;
}

function updateFocusPreview(form) {
  if (!form) return;
  const s = form.elements.start.value;
  const e = form.elements.end.value;
  const span = spanBetween(s, e);
  const preview = form.querySelector('#pact-timeline-preview');
  if (preview) {
    preview.innerHTML = span > 0
      ? `${icon('calendar')}<span>Linha do tempo: <strong>${esc(shortDate(s))} → ${esc(shortDate(e))}</strong> (${span} ${span === 1 ? 'dia' : 'dias seguidos'})</span>`
      : '<span>Escolha uma data final igual ou posterior ao início.</span>';
  }
  form.querySelectorAll('[data-challenge-days]').forEach(btnEl => {
    btnEl.setAttribute('aria-pressed', String(Number(btnEl.dataset.challengeDays) === span));
  });
  const submitBtn = form.querySelector('#pact-submit');
  if (submitBtn && !submitBtn.dataset.editing && span > 0) {
    submitBtn.innerHTML = `${icon('flame')} Iniciar Desafio de ${span} ${span === 1 ? 'Dia' : 'Dias'}`;
  }
}

function focusModal(initialDays = null) {
  const f = data.focus?.value;
  const defaultSpan = initialDays || (f ? spanBetween(f.start, f.end) : 10) || 10;
  const startVal = initialDays ? today : (f?.start || today);
  const endVal = initialDays ? offset(today, Math.max(0, initialDays - 1)) : (f?.end || offset(startVal, Math.max(0, defaultSpan - 1)));
  const currentRule = f?.rule === 'strict' ? 'strict' : (f ? 'traverse' : 'strict');
  const defaultName = initialDays ? `${initialDays} Dias Modo Monge` : (f?.name || '10 Dias Modo Monge');

  const durationChips = (window.MonkChallenge?.PRESETS || [
    {days: 7, name: '7 Dias Modo Monge', tag: 'Semana'},
    {days: 10, name: '10 Dias Modo Monge', tag: 'Fronteira'},
    {days: 14, name: '14 Dias Modo Monge', tag: 'Quinzena'},
    {days: 21, name: '21 Dias Modo Monge', tag: 'Hábito'},
    {days: 30, name: '30 Dias Modo Monge', tag: 'Imersão'}
  ]).map(p => `<button type="button" class="chip pact-dur-chip" data-challenge-days="${p.days}" data-challenge-name="${esc(p.name)}" aria-pressed="${p.days === defaultSpan}">${p.days} dias</button>`).join('');

  const activeHabits = Retiro.routine(data, today);
  const selectedHabitSet = f?.habits?.length ? new Set(f.habits) : null;
  let pactListHtml;
  if (activeHabits.length) {
    pactListHtml = '<div class="pact-habits">' + activeHabits.map(h => {
      const checked = !selectedHabitSet || selectedHabitSet.has(h.id);
      return `<label class="pact-habit-item"><input type="checkbox" name="pactHabit" value="${esc(h.id)}"${checked ? ' checked' : ''}>
        <span class="pact-habit-glyph">${icon(symbol(h))}</span>
        <span class="pact-habit-copy"><strong>${esc(h.name)}</strong><small>${detail(h)}</small></span></label>`;
    }).join('') + '</div>';
  } else {
    const starterIds = ['agua', 'leitura', 'meditar', 'academia', 'dieta'];
    const defaultChecked = new Set(['agua', 'leitura', 'meditar']);
    pactListHtml = '<p class="sub pact-starter-hint">Escolha as missões diárias para iniciar seu pacto:</p><div class="pact-habits">' +
      presets.filter(p => starterIds.includes(p[0])).map(([id, pName, type, goal, unit, glyph]) => {
        const desc = type === 'avoid' ? 'Evitar durante o dia' : type === 'check' ? 'Uma vez ao dia' : `${goal} ${unit} por dia`;
        return `<label class="pact-habit-item"><input type="checkbox" name="starterHabit" value="${esc(id)}"${defaultChecked.has(id) ? ' checked' : ''}>
          <span class="pact-habit-glyph">${icon(glyph)}</span>
          <span class="pact-habit-copy"><strong>${esc(pName)}</strong><small>${esc(desc)}</small></span></label>`;
      }).join('') + '</div>';
  }

  const ruleCards = `<div class="pact-rules" role="group" aria-label="Regra de falha do desafio">
    <input type="hidden" name="rule" value="${currentRule}">
    <button type="button" class="type-card pact-rule-card" data-pick-rule="strict" aria-pressed="${currentRule === 'strict'}">
      ${icon('shield')}<span><strong>Modo Raiz</strong><small>Falhou 1 dia, a chama apaga e recomeça do Dia 1</small></span>
    </button>
    <button type="button" class="type-card pact-rule-card" data-pick-rule="traverse" aria-pressed="${currentRule === 'traverse'}">
      ${icon('compass')}<span><strong>Modo Travessia</strong><small>Se falhar, a chama pausa e avança nos dias 100%</small></span>
    </button>
  </div>`;

  const secondaryActions = f && !initialDays
    ? `<div class="pact-secondary-actions">${btn('restartChallenge', 'Recomeçar do Dia 1', 'secondary', 'refresh')}${btn('endChallenge', 'Encerrar desafio', 'text-button')}</div>`
    : '';

  modal(f && !initialDays ? 'Configurar Desafio Monge' : 'Novo Desafio Monge', 'focus-form',
    '<p class="sub pact-lead">Defina sua fronteira e mantenha foco total todos os dias até o marco final.</p>' +
    '<label>Missão<input name="name" maxlength="80" required autofocus value="' + esc(defaultName) + '" placeholder="Ex.: 10 Dias Modo Monge"></label>' +
    '<div><span class="field-label">Linha do tempo</span><div class="challenge-presets">' + durationChips + '</div></div>' +
    '<div id="pact-timeline-preview" class="pact-timeline-preview"></div>' +
    '<details class="pact-custom-dates"><summary>Ajustar datas manualmente</summary><div class="goal-row"><label>Início<input type="date" name="start" required value="' + startVal + '"></label>' +
    '<label>Fronteira final<input type="date" name="end" required value="' + endVal + '"></label></div></details>' +
    '<div><span class="field-label">Regra do desafio</span>' + ruleCards + '</div>' +
    '<div><span class="field-label">Hábitos do Pacto (todos obrigatórios por dia)</span>' + pactListHtml + '</div>' +
    `<button id="pact-submit" class="primary pact-submit-btn" type="submit"${f && !initialDays ? ' data-editing="1"' : ''}>${icon('flame')} ${f && !initialDays ? 'Salvar Desafio' : `Iniciar Desafio de ${defaultSpan} Dias`}</button>` +
    secondaryActions
  );
  updateFocusPreview($('#focus-form'));
}

function openTotal(current) {
  const id = current.id;
  editingId = id;
  editingSeen = Retiro.contributions(data, id, selected, current.unit);
  modal(current.name, 'log-form', '<label>Total do dia em ' + esc(current.unit) + '<input type="number" name="total" min="0" max="1000000" step="0.001" autofocus required value="' + current.total + '"></label><p class="sub">Meta de ' + number(current.goal) + ' ' + esc(current.unit) + ' em ' + fmt(selected, {day: 'numeric', month: 'long'}) + '.</p>' + save);
  $('#log-form input').select();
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

  const pickRule = e.target.closest('[data-pick-rule]');
  if (pickRule) {
    const form = $('#focus-form');
    if (form) {
      form.elements.rule.value = pickRule.dataset.pickRule;
      form.querySelectorAll('[data-pick-rule]').forEach(b => b.setAttribute('aria-pressed', String(b === pickRule)));
    }
    return;
  }

  const challengePreset = e.target.closest('[data-challenge-days]');
  if (challengePreset) {
    const form = $('#focus-form');
    if (form) {
      const daysCount = Number(challengePreset.dataset.challengeDays);
      const startDate = form.elements.start.value || today;
      form.elements.end.value = offset(startDate, Math.max(0, daysCount - 1));
      if (!form.elements.name.value || /modo monge/i.test(form.elements.name.value)) {
        form.elements.name.value = challengePreset.dataset.challengeName || (daysCount + ' Dias Modo Monge');
      }
      updateFocusPreview(form);
    }
    return;
  }

  const button = e.target.closest('[data-act]');
  if (!button) return;
  const [action, id] = button.dataset.act.split(':');
  const current = ['log', 'toggle', 'dose', 'prismLess', 'prismMore'].includes(action) ? habits(data, selected).find(h => h.id === id) : null;

  if (action === 'prismLayout') {
    localStorage.setItem('monk.prismLayout', id);
    render();
    return;
  }
  if (action === 'glassLayout') {
    localStorage.setItem('monk.glassLayout', id);
    render();
    return;
  }
  if ((action === 'prismLess' || action === 'prismMore') && current && correctable(current)) {
    const step = Retiro.entryMode(current) === 'dose' ? Retiro.doseAmount(current) : 1;
    const total = Math.round((current.total + (action === 'prismLess' ? -step : step)) * 1000) / 1000;
    editingSeen = undefined;
    write('log/' + id + '/' + selected, Math.max(0, Math.min(1000000, total)));
    return;
  }
  if (action === 'compareWeeks') {
    comparingWeeks = !comparingWeeks;
    render();
    return;
  }
  if (action === 'weekHabit') {
    expandedWeekHabit = expandedWeekHabit === id ? null : id;
    render();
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
  if (action === 'pick') addHabitDialog();
  if (action === 'routine') editRoutine();
  if (action === 'moveUp' || action === 'moveDown') {
    const ids = Retiro.routine(data, today).map(h => h.id);
    const from = ids.indexOf(id), to = from + (action === 'moveUp' ? -1 : 1);
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[to], ids[from]] = [ids[from], ids[to]];
    write('routineOrder', ids);
    editRoutine();
    const moved = dialog.querySelector('[data-act="' + action + ':' + id + '"]');
    (moved.disabled ? dialog.querySelector('[data-act="edit:' + id + '"]') : moved).focus();
  }
  if (action === 'totals') {
    const options = habits(data, selected).filter(correctable);
    if (options.length === 1) openTotal(options[0]);
    else modal('Corrigir total', 'choose-total', options.map(h => optionCard('log:' + h.id, h.name, symbol(h))).join(''));
  }
  if (action === 'pairing') {dialog.close(); void navigate('sync');}
  if (action === 'appearance') {dialog.close(); window.openMonkAppearance();}
  if (action === 'voice') void openVoice();
  if (action === 'nav') void navigate(id);
  if (action === 'day' || action === 'week') {
    selected = action === 'day' ? id : offset(selected, Number(id));
    if (selected > today) selected = today;
    if (dialog.open && $('#phone-calendar')) dialog.close();
    render();
  }
  if (action === 'new') edit();
  if (action === 'edit') edit(Retiro.routine(data, today).find(h => h.id === id));
  if (action === 'close') dialog.close();
  if (action === 'focus') focusModal();
  if (action === 'toggleCalendar') {
    if (selected !== today) {
      selected = today;
      calendarOpen = false;
    } else {
      calendarOpen = !calendarOpen;
    }
    render();
  }
  if (action === 'startChallenge') {
    const daysCount = Math.max(1, Number(id) || 10);
    focusModal(daysCount);
  }
  if (action === 'restartChallenge') {
    const prev = data.focus?.value;
    const span = prev ? Math.max(1, spanBetween(prev.start, prev.end)) : 10;
    const nextFocus = {
      name: prev?.name || (span + ' Dias Modo Monge'),
      start: today,
      end: offset(today, span - 1),
      rule: prev?.rule === 'strict' ? 'strict' : 'traverse'
    };
    if (Array.isArray(prev?.habits) && prev.habits.length) nextFocus.habits = prev.habits;
    selected = today;
    calendarOpen = false;
    if (dialog.open) dialog.close();
    write('focus', nextFocus);
    MonkFeedback.ignite?.($('.challenge-card'));
    toast('🔥 Desafio reacendido do Dia 1!');
  }
  if (action === 'endChallenge') {
    if (dialog.open) dialog.close();
    write('focus', null);
    toast('Desafio encerrado. Seus registros continuam no diário.');
  }
  if (action === 'preset') {
    const [, name, type, goal, unit, glyph, mode, doseMl] = presets.find(p => p[0] === id);
    const record = {name, type, goal, unit, icon: glyph};
    if (['target', 'dose', 'count'].includes(mode)) record.mode = mode;
    if (doseMl) record.doseMl = doseMl;
    write('habit/' + id + '/' + today, record);
    const addedRow = $('[data-habit="' + id + '"] .symbol');
    if (addedRow) MonkFeedback.progress?.(addedRow, {habitKind: glyph});
    if (dialog.open) dialog.close();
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
  if (action === 'log' && current) openTotal(current);
  if (action === 'archive') {
    modal('Arquivar hábito?', 'archive-form', '<p>O hábito sairá da rotina de hoje em diante. Os registros de dias anteriores continuam no diário.</p><button class="primary">Arquivar</button>' + btn('close', 'Cancelar'));
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('#habit-form select[name="frequency"]')) {
    e.target.form.querySelector('.routine-days').hidden = e.target.value !== 'custom';
  }
  if (e.target.matches('#habit-form select[name="type"]')) {
    typeFields();
    if (e.target.value === 'dose') $('#habit-form [data-pick-icon="water"]')?.click();
    if (e.target.value === 'avoid') $('#habit-form [data-pick-icon="pause"]')?.click();
  }
  if (e.target.matches('#focus-form input[name="start"], #focus-form input[name="end"]')) {
    updateFocusPreview($('#focus-form'));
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
    const existing = Retiro.routine(data, today).find(h => h.id === id);
    if (existing) { edit(existing); return; }
    write('habit/' + id + '/' + today, habit);
    const addedRow = $('[data-habit="' + id + '"] .symbol');
    if (addedRow) MonkFeedback.progress?.(addedRow, {habitKind: habit.icon || 'spark'});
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
  if (f.id === 'focus-form') {
    if (v.end < v.start) { fieldError(f.elements.end, 'Escolha um fim igual ou posterior ao início.'); return; }
    const span = spanBetween(v.start, v.end);
    if (span < 1 || span > 366) { fieldError(f.elements.end, 'Escolha uma duração de até 366 dias.'); return; }

    const formData = new FormData(f);
    const starterChecked = formData.getAll('starterHabit').map(String);
    const pactChecked = formData.getAll('pactHabit').map(String);
    const activeHabits = Retiro.routine(data, today);

    if (activeHabits.length > 0 && pactChecked.length === 0) {
      const firstBox = f.querySelector('input[name="pactHabit"]');
      if (firstBox) fieldError(firstBox, 'Selecione ao menos 1 hábito para o pacto.');
      return;
    }

    let nextData = data;
    if (!activeHabits.length && starterChecked.length) {
      for (const sid of starterChecked) {
        const found = presets.find(p => p[0] === sid);
        if (!found) continue;
        const [, pName, type, goal, unit, glyph, mode, doseMl] = found;
        const record = {name: pName, type, goal, unit, icon: glyph};
        if (['target', 'dose', 'count'].includes(mode)) record.mode = mode;
        if (doseMl) record.doseMl = doseMl;
        nextData = change(nextData, device, 'habit/' + sid + '/' + today, record);
      }
    }

    const focusRecord = {
      name: v.name.trim(),
      start: v.start,
      end: v.end,
      rule: v.rule === 'strict' ? 'strict' : 'traverse'
    };
    if (activeHabits.length > 0 && pactChecked.length < activeHabits.length) {
      focusRecord.habits = pactChecked;
    }
    nextData = change(nextData, device, 'focus', focusRecord);
    selected = today;
    calendarOpen = false;
    store(nextData);
    dialog.close();
    if (tab !== 'diary') tab = 'diary';
    render();
    void sync();
    MonkFeedback.ignite?.($('.challenge-card'));
    toast('🔥 Desafio em andamento · ' + focusRecord.name);
    return;
  }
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
    if (v.frequency === 'custom') {
      const days = new FormData(f).getAll('weekday').map(Number);
      if (!days.length) { fieldError(f.querySelector('[name="weekday"]'), 'Escolha pelo menos um dia.'); return; }
      if (days.length < 7) habit.weekdays = days;
    }
    if (measured) habit.mode = v.type;
    if (v.type === 'dose') habit.doseMl = Number(v.doseMl);
    write('habit/' + editingId + '/' + today, habit);
  }
  if (f.id === 'log-form') write('log/' + editingId + '/' + selected, Number(v.total));
  if (f.id === 'archive-form') write('habit/' + editingId + '/' + today, null);
  dialog.close();
});

window.dismissRetiro = () => {
  if ($('#voice-dialog').open) { $('#voice-dialog').close(); return true; }
  if ($('#appearance').open) { $('#appearance').close(); return true; }
  if (dialog.open) { dialog.close(); return true; }
  if (tab !== 'diary') { void navigate(tab === 'sync' ? 'settings' : 'diary'); return true; }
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
  if (destination === 'appearance') window.openMonkAppearance();
  else if (destination === 'sync') void navigate('sync');
  else if (nav.some(([id]) => id === destination)) void navigate(destination);
});

let widgetInitialized = false;
window.addEventListener('monk-style-change', () => { if (tab === 'diary' || tab === 'history') render(); });
render();
refresh();
setInterval(refresh, 5000);
document.addEventListener('visibilitychange', refresh);
