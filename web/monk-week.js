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

function weekHabitDetail(row, dateLabels) {
  const samples = row.details.filter(Boolean);
  const quantities = samples.length > 0 && samples.every(s => s.type === 'count' && s.unit === samples[0].unit);
  const total = samples.reduce((sum, s) => sum + s.total, 0);
  const maximum = Math.max(1, ...samples.map(s => Math.max(s.total, s.goal)));
  const heading = quantities ? 'Total da semana · ' + number(total) + ' ' + esc(samples[0].unit) : 'Registros da semana';
  const bars = row.days.map((state, i) => {
    const sample = row.details[i];
    const amount = sample?.type === 'count' ? number(sample.total) + ' / ' + number(sample.goal) + ' ' + esc(sample.unit) : historyLabels[state];
    let chart = '';
    if (quantities && sample) {
      const height = 36 * sample.total / maximum;
      const target = 38 - 36 * sample.goal / maximum;
      chart = `<svg viewBox="0 0 24 40" aria-hidden="true"><rect x="5" y="${38-height}" width="14" height="${height}" rx="2"/>
        <path d="M0 ${target}h24" stroke-dasharray="2 2"/></svg>`;
    }
    return `<div><small>${dateLabels[i]}</small>${chart}<span>${amount}</span></div>`;
  }).join('');
  return `<div class="mw-detail" id="week-detail-${row.id}"><b>${heading}</b>${bars}</div>`;
}

function weekHabitRow(row, dateLabels, expanded) {
  const cat = symbol(row);
  const marks = row.days.map((state, i) => {
    const label = dateLabels[i] + ' · ' + historyLabels[state];
    const glyph = {weekly:'✓', weeklyPartial:'◐', recorded:'●', optional:'', done:'✓', partial:'◐', empty:'', future:'·', rest:'–', inactive:'–'}[state];
    return `<span class="mw-day"><span class="mw-check is-${state}" role="img" title="${label}" aria-label="${label}">${glyph}</span></span>`;
  }).join('');
  return `<article class="mw-row" data-habit="${row.id}" ${appearanceAttributes(row, cat)}><button class="mw-grid" type="button" data-act="weekHabit:${row.id}"
    aria-expanded="${expanded}" ${expanded ? 'aria-controls="week-detail-' + row.id + '"' : ''}>
    <span class="mw-name"><span class="mw-icon" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${typeof habitGlyph === 'function' ? habitGlyph(row) : icon(cat)}</span><span><b>${esc(row.name)}</b><small>${historyRowSummary(row)}</small></span></span>
    ${marks}<span class="mw-percent">${row.eligible ? Math.round(100 * row.done / row.eligible) + '%' : '—'}</span></button>
    ${expanded ? weekHabitDetail(row, dateLabels) : ''}</article>`;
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

function weekRows(week, expanded, title = 'Hábitos', compact = false) {
  const dayNames = typeof orderedWeekdays === 'function' ? orderedWeekdays() : weekdays;
  const dateLabels = week.dates.map(shortDate);
  const flexible = week.rows.filter(row => row.weeklyGoal);
  const summary = flexible.length ? '<p class="weekly-summary">Metas semanais atingidas · ' +
    flexible.filter(row => row.weeklyDone >= row.weeklyGoal).length + ' de ' + flexible.length + '</p>' : '';
  return week.rows.length ? `${summary}<div class="mw-grid mw-labels"><h2>${title}</h2>${dayNames.map(d => '<small title="' + d + '">' + (compact ? d[0] : d) + '</small>').join('')}<span></span></div>
    <div class="mw-list">${week.rows.map(row => weekHabitRow(row, dateLabels, row.id === expanded)).join('')}</div>` :
    '<p class="mw-empty">Nenhum hábito ativo nesta semana.</p>';
}

function orbitComparison(week, previous) {
  const prior = new Map(previous.rows.map(row => [row.id, row]));
  const current = new Map(week.rows.map(row => [row.id, row]));
  const habits = new Map([...prior, ...current]);
  const score = row => row && (row.eligible || row.weeklyGoal || row.recorded !== undefined) ? historyRowSummary(row) : 'Sem dados';
  return `<table class="ow-table" id="orbit-comparison"><caption>Conclusões por hábito</caption>
    <thead><tr><th>Hábito</th><th>Anterior</th><th>Esta semana</th></tr></thead>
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
  const range = r => shortDate(r.dates[0]) + ' – ' + shortDate(r.dates[end]);
  const metric = r => r.percent === null ? 'Sem dados' : r.percent + '%';
  const summary = `<p class="week-range">Metas diárias · ${range(report)} · ${metric(report)}<br>Anterior · ${range(previous)} · ${metric(previous)}</p>`;
  return `<button class="${prefix}-compare-btn" type="button" data-act="compareWeeks" aria-expanded="${!!comparing}">${icon('chart')}${comparing ? 'Fechar comparação' : 'Comparar com semana anterior'}</button>
    ${comparing ? summary + (report.rows.length || previous.rows.length ? orbitComparison(report,previous) : '') : ''}`;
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
