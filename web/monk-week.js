'use strict';

function historyRowSummary(row) {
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
    const glyph = {recorded:'●', optional:'', done:'✓', partial:'◐', empty:'', future:'·', rest:'–', inactive:'–'}[state];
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
  return week.rows.length ? `<div class="mw-grid mw-labels"><h2>${title}</h2>${dayNames.map(d => '<small title="' + d + '">' + (compact ? d[0] : d) + '</small>').join('')}<span></span></div>
    <div class="mw-list">${week.rows.map(row => weekHabitRow(row, dateLabels, row.id === expanded)).join('')}</div>` :
    '<p class="mw-empty">Nenhum hábito ativo nesta semana.</p>';
}

function orbitComparison(week, previous) {
  const prior = new Map(previous.rows.map(row => [row.id, row]));
  const current = new Map(week.rows.map(row => [row.id, row]));
  const habits = new Map([...prior, ...current]);
  const score = row => row ? historyRowSummary(row) : '—';
  return `<table class="ow-table" id="orbit-comparison"><caption>Conclusões por hábito</caption>
    <thead><tr><th>Hábito</th><th>Anterior</th><th>Esta semana</th></tr></thead>
    <tbody>${Retiro.inRoutineOrder(data, [...habits.values()])
      .map(row => `<tr data-habit="${row.id}"><th scope="row" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${esc(row.name)}</th><td>${score(prior.get(row.id))}</td><td>${score(current.get(row.id))}</td></tr>`).join('')}</tbody></table>`;
}
