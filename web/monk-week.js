'use strict';

function historyRowSummary(row) {
  if (row.weeklyGoal) {
    const n = row.weeklyDone || 0;
    const result = row.days.length === 7 ? Math.min(n,row.weeklyGoal) + '/' + row.weeklyGoal + ' dias' + (n > row.weeklyGoal ? ' (+' + (n-row.weeklyGoal) + ')' : n === row.weeklyGoal ? ' ✓' : '') :
      n + (n === 1 ? ' dia da meta semanal' : ' dias da meta semanal');
    return row.eligible ? result + ' · ' + row.done + '/' + row.eligible + ' diários' : result;
  }
  const goals = row.done + '/' + row.eligible + ' dias';
  if (row.recorded === undefined) return goals;
  const occurrences = row.recorded + (row.recorded === 1 ? ' dia com registro' : ' dias com registro');
  return row.eligible ? goals + ' com meta · ' + occurrences : occurrences;
}

function weekHabitDetail(row, dates, dayNames = orderedWeekdays()) {
  const samples = row.details.filter(Boolean);
  const quantities = samples.length && samples.every(s => s.type === 'count' && s.unit === samples[0].unit);
  const heading = quantities
    ? 'Total da semana · ' + number(samples.reduce((sum, s) => sum + s.total, 0)) + ' ' + esc(samples[0].unit)
    : 'Registros da semana';
  const entries = row.days.map((state, i) => {
    const date = dates[i];
    const label = dayNames[i] + ' ' + shortDate(date);
    const stamp = '<time datetime="' + date + '">' + label + '</time>';
    if (state === 'inactive' || state === 'rest' || state === 'future') {
      return '<div class="mw-entry">' + stamp + '<span>' + historyLabels[state] + '</span></div>';
    }
    const sample = row.details[i];
    const count = sample?.type === 'count';
    const done = ['done','weekly','recorded'].includes(state);
    const text = count ? number(sample.total) + ' / ' + number(sample.goal) + ' ' + esc(sample.unit) : historyLabels[state];
    const action = count ? 'Editar' : done ? 'Desmarcar' : 'Marcar';
    const bar = count ? '<progress aria-hidden="true" max="' + sample.goal + '" value="' + Math.min(sample.total,sample.goal) + '"></progress>' : '';
    return `<button type="button" class="mw-entry" data-act="weekEntry:${row.id}:${date}"
      aria-label="${action} · ${esc(row.name)} · ${label} · ${text}">${stamp}
      <span class="mw-value"><span>${text}</span>${bar}</span><span class="mw-action">${action}</span></button>`;
  }).join('');
  return `<div class="mw-detail" id="week-detail-${row.id}"><b>${heading}</b>${entries}</div>`;
}

const weekMarks = {weekly:'✓', weeklyPartial:'◐', recorded:'●', optional:'', done:'✓', partial:'◐', empty:'', future:'·', rest:'–', inactive:'–'};

function weekHabitRow(row, dates, labels, dayNames, expanded, compact) {
  const cat = symbol(row);
  const marks = row.days.map((state, i) => {
    const label = labels[i] + ' · ' + historyLabels[state];
    const mark = `<span class="mw-check is-${state}" role="img" title="${label}" aria-label="${label}">${weekMarks[state]}</span>`;
    return compact ? mark : `<span class="mw-day"><small aria-hidden="true">${dayNames[i]}</small>${mark}</span>`;
  }).join('');
  const percent = row.eligible ? Math.round(100 * row.done / row.eligible) + '%' : '';
  return `<article class="mw-row" data-habit="${row.id}" ${appearanceAttributes(row, cat)}><button class="mw-grid" type="button" data-act="weekHabit:${row.id}"
    aria-expanded="${expanded}" ${expanded ? 'aria-controls="week-detail-' + row.id + '"' : ''}>
    <span class="mw-name"><span class="mw-icon" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${typeof habitGlyph === 'function' ? habitGlyph(row) : icon(cat)}</span><span><b>${esc(row.name)}</b><small>${historyRowSummary(row)}</small></span></span>
    ${marks}<span class="mw-percent">${percent}${icon('right')}</span></button>
    ${expanded ? weekHabitDetail(row, dates, dayNames) : ''}</article>`;
}

function weekRing(week) {
  return `<div class="mw-ring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/>
    <circle class="mw-arc" cx="24" cy="24" r="20" pathLength="100" stroke-dasharray="${week.percent ?? 0} 100"/></svg>
    <b>${week.percent === null ? '—' : week.percent + '%'}</b></div>`;
}

function weekHeader(period) {
  const first = period.start.slice(0, 7) === period.end.slice(0, 7)
    ? String(Number(period.start.slice(-2))) : shortDate(period.start);
  const dates = first + ' – ' + shortDate(period.end) + ' · ' + period.end.slice(0, 4);
  return periodControl(period, dates);
}

function setWeekDensity(button) {
  const compact = button.getAttribute('aria-pressed') !== 'true';
  try { localStorage.setItem('monk.weekDensity', compact ? 'compact' : 'regular'); }
  catch { toast('Sem espaço para salvar a preferência de visualização.'); return; }
  render('weekDensity');
}

function weekRows(week, expanded, title = 'Hábitos') {
  const dayNames = typeof orderedWeekdays === 'function' ? orderedWeekdays() : weekdays;
  const dateLabels = week.dates.map((d,i) => dayNames[i] + ' ' + shortDate(d));
  const flexible = week.rows.filter(row => row.weeklyGoal);
  const summary = flexible.length ? '<p class="weekly-summary">Metas semanais atingidas · ' +
    flexible.filter(row => row.weeklyDone >= row.weeklyGoal).length + ' de ' + flexible.length + '</p>' : '';
  const compact = localStorage.getItem('monk.weekDensity') !== 'regular';
  return week.rows.length ? `${summary}<div class="mw-section${compact ? ' is-dense' : ''}">
    <div class="mw-tools"><h2>${title}</h2>
      <button type="button" data-act="weekDensity" aria-pressed="${compact}">${icon('compact')}Compacto</button>
    </div>
    <div class="mw-grid mw-labels"><span></span>${dayNames.map((d,i) => '<small>' + d + '<b>' + Number(week.dates[i].slice(-2)) + '</b></small>').join('')}<span></span></div>
    <div class="mw-list">${week.rows.map(row => weekHabitRow(row, week.dates, dateLabels, dayNames, row.id === expanded, compact)).join('')}</div></div>` :
    '<p class="mw-empty">Nenhum hábito ativo nesta semana.</p>';
}

function orbitComparison(week, previous, range) {
  const prior = new Map(previous.rows.map(row => [row.id, row]));
  const current = new Map(week.rows.map(row => [row.id, row]));
  const habits = new Map([...prior, ...current]);
  const score = row => row && (row.eligible || row.weeklyGoal || row.recorded !== undefined) ? historyRowSummary(row) : 'Sem dados';
  return `<table class="ow-table" id="orbit-comparison"><caption>Conclusões por hábito</caption>
    <thead><tr><th>Hábito</th><th scope="col">Anterior<small>${range(previous)}</small></th><th scope="col">Selecionada<small>${range(week)}</small></th></tr></thead>
    <tbody>${Retiro.inRoutineOrder(data, [...habits.values()])
      .map(row => `<tr data-habit="${row.id}"><th scope="row" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${esc(row.name)}</th><td>${score(prior.get(row.id))}</td><td>${score(current.get(row.id))}</td></tr>`).join('')}</tbody></table>`;
}

function doseTotalButton(h) {
  if (Retiro.entryMode(h) !== 'dose') return '';
  const amount = number(h.total) + ' ' + esc(h.unit);
  return `<button type="button" class="dose-total" data-act="log:${h.id}" aria-label="Corrigir total de ${esc(h.name)} · ${amount}">${amount}${icon('pen')}</button>`;
}

function habitSubtitle(h,description) {
  if (!h.weeklyGoal) return '<small>' + description + '</small>';
  const amount = h.type === 'count' ? '<small>' + description + '</small>' : '';
  return amount + '<small class="weekly-label">' + weeklyLabel(h) + '</small>';
}

function weeklyLabel(h) {
  const days = h.weeklyDone || 0;
  const extra = days > h.weeklyGoal ? ' (+' + (days - h.weeklyGoal) + ')' : '';
  return Math.min(days,h.weeklyGoal) + ' de ' + h.weeklyGoal + ' nesta semana' + extra;
}

function comparableWeeks(period,startDay) {
  const prior = Retiro.historyPeriod(period.previous,'week',startDay);
  const end = today < period.end ? today : period.end;
  return {
    report: Retiro.weekReport(data,period,end,true),
    previous: Retiro.weekReport(data,prior,Retiro.offset(end,-7))
  };
}

function comparisonControl(report,previous,comparing,prefix) {
  const end = report.dates.findLastIndex(d => d <= today);
  const range = r => {
    const first = r.dates[0], last = r.dates[end];
    if (end <= 0) return shortDate(first);
    return (first.slice(0,7) === last.slice(0,7) ? Number(first.slice(-2)) : shortDate(first)) + ' – ' + shortDate(last);
  };
  const metric = r => r.percent === null ? 'Sem dados' : r.percent + '%';
  const summary = `<p class="week-range">Metas diárias · ${range(report)} · ${metric(report)}<br>Anterior · ${range(previous)} · ${metric(previous)}</p>`;
  return `<button class="${prefix}-compare-btn" type="button" data-act="compareWeeks" aria-expanded="${!!comparing}">${icon('chart')}${comparing ? 'Fechar comparação' : 'Comparar com semana anterior'}</button>
    ${comparing ? summary + (report.rows.length || previous.rows.length ? orbitComparison(report,previous,range) : '') : ''}`;
}

function barHeight(ratio,maxHeight) {
  return Math.max(0,Math.min(1,ratio || 0)) * maxHeight;
}

function dailyProgress(report) {
  const names = typeof orderedWeekdays === 'function' ? orderedWeekdays() : weekdays;
  return report.dates.map((d,i) => {
    const states = report.rows.map(row => row.days[i]).filter(Retiro.isGoalDay);
    const eligible = states.length;
    const ratio = eligible ? states.filter(s => s === 'done').length / eligible : 0;
    const status = d > today ? 'dia futuro' : eligible ? Math.round(ratio * 100) + '%' : 'sem dados';
    const label = names[i] + ' (' + shortDate(d) + '): ' + status;
    return {ratio,eligible,isToday:d === today,label,dayName:names[i]};
  });
}

// Text lives outside the SVG so that phone scaling never shrinks the day names.
function weekDailyBars(report, prefix, gradients = '') {
  const days = dailyProgress(report);
  const radius = prefix === 'st' ? 12 : 10;
  const bars = days.map((item, i) => {
    const x = i * 68 + 19;
    const height = barHeight(item.ratio,74);
    const state = (item.eligible ? '' : ' no-data') + (item.isToday ? ' is-today' : '') +
      (item.eligible && item.ratio === 1 ? ' is-full' : '');
    return `<g class="${prefix}-bar-col${state}"><title>${esc(item.label)}</title>
      <rect class="${prefix}-bar-track" x="${x}" y="4" width="30" height="74" rx="${radius}"/>
      ${height ? `<rect class="${prefix}-bar-fill" x="${x}" y="${78-height}" width="30" height="${height}" rx="${radius}"/>` : ''}
    </g>`;
  }).join('');
  const labels = days.map(d => `<span class="${d.isToday ? 'is-today' : ''}">${d.dayName}</span>`).join('');
  return `<div class="${prefix}-bars-wrap">
    <div class="${prefix}-bars-head"><span>Conclusão por dia</span></div>
    <div class="mw-plot" role="img" aria-label="${esc(days.map(d => d.label).join('. '))}">
      <svg class="${prefix}-bars-svg" viewBox="0 0 476 82" aria-hidden="true">${gradients}${bars}</svg>
      <div class="mw-axis" aria-hidden="true">${labels}</div>
    </div>
  </div>`;
}

// Only day buttons consume these keys. Unmodified Tab and Enter retain their native behavior.
function diaryDayForKey(date, key, startDay, today) {
  let next;
  switch (key) {
    case 'ArrowLeft': next = Retiro.offset(date, -1); break;
    case 'ArrowRight': next = Retiro.offset(date, 1); break;
    case 'ArrowUp': next = Retiro.offset(date, -7); break;
    case 'ArrowDown': next = Retiro.offset(date, 7); break;
    case 'Home': next = Retiro.weekStart(date, startDay); break;
    case 'End': next = Retiro.offset(Retiro.weekStart(date, startDay), 6); break;
    default: return null;
  }
  if (next < '1000-01-01') return '1000-01-01';
  return next > today ? today : next;
}

function diaryDayButton(style, d, done, total, partial) {
  const prism = style === 'pr';
  const prefix = prism ? '' : style + '-';
  const complete = done > 0 && done === total;
  const progress = complete ? ' · Todas as metas atingidas' :
    (done || partial) ? ' · Progresso parcial · ' + done + ' de ' + total + ' metas atingidas' : '';
  const label = fmt(d, {dateStyle:'full'}) + progress;
  // Only animate a transition from a visible dot to a completed day.
  const ignite = complete && document.querySelector(`#diary-week [data-act="day:${d}"] .day-dot`);
  const mark = complete ? perfectMark(ignite) : `<i class="day-dot ${(done || partial) ? 'partial' : d === today ? 'today-ring' : ''}"></i>`;
  const weekday = `<small>${fmt(d, {weekday:'short'}).replace('.', '')}</small>`;
  const number = `<b>${Number(d.slice(-2))}</b>`;
  return `<button type="button" class="${prefix}day" aria-pressed="${d === selected}" data-act="day:${d}"
    ${d === today ? 'aria-current="date"' : ''} ${d > today || d < '1000-01-01' ? 'disabled' : ''} aria-label="${label}" title="${label}">
    ${prism ? number + weekday : weekday + number}
    <span class="day-status" aria-hidden="true">${mark}</span></button>`;
}

function diaryWeekStrip(style) {
  const prism = style === 'pr';
  const prefix = prism ? '' : style + '-';
  const panel = prism ? 'diary-calendar' : style === 'gl' ? 'gl-strip gl-panel' : 'st-strip st-clay';
  const period = Retiro.historyPeriod(selected, 'week', weekStartDay());
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  const buttons = dates.map((d, i) => {
    const states = rows.map(row => row.days[i]).filter(Retiro.isGoalDay);
    const done = states.filter(state => state === 'done').length;
    return diaryDayButton(style, d, done, states.length, states.includes('partial'));
  }).join('');
  const month = fmt(selected, {month:'long', year:'numeric'}).replace(' de ', ' ');
  const title = month[0].toUpperCase() + month.slice(1);
  const short = title.slice(0, 3) + ' ' + selected.slice(0, 4);
  return `<section id="diary-week" data-week-style="${style}" class="${panel}" aria-label="Semana de ${fmt(period.start, {dateStyle:'long'})}">
    <div class="${prism ? 'calendar-head' : prefix + 'strip-head'}">
      <button type="button" class="${prism ? 'calendar-month' : prefix + 'month-btn'}" data-act="calendar" aria-label="Escolher data · ${month}" aria-haspopup="dialog">
        ${icon('calendar')}<span class="month-long">${title}</span><span class="month-short">${short}</span>
      </button>
      <div class="week-arrows">${diaryWeekNavigation(period)}</div>
    </div>
    <div class="${prefix}days">${buttons}</div>
  </section>`;
}
