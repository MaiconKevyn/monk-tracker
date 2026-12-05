'use strict';

function weekHabitDetail(row, dates) {
  const samples = row.details.filter(Boolean);
  const quantities = samples.every(s => s.type === 'count' && s.unit === samples[0].unit);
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
    return `<div><small>${shortDate(dates[i])}</small>${chart}<span>${amount}</span></div>`;
  }).join('');
  return `<div class="mw-detail" id="week-detail-${row.id}"><b>${heading}</b>${bars}</div>`;
}

function weekHabitRow(row, dates, expanded) {
  const cat = symbol(row);
  const marks = row.days.map((state, i) => {
    const label = shortDate(dates[i]) + ' · ' + historyLabels[state];
    const glyph = {done:'✓', partial:'◐', empty:'', future:'·', inactive:'–'}[state];
    return `<span class="mw-day"><span class="mw-check is-${state}" role="img" title="${label}" aria-label="${label}">${glyph}</span></span>`;
  }).join('');
  return `<article class="mw-row" data-cat="${cat}"><button class="mw-grid" type="button" data-act="weekHabit:${row.id}"
    aria-expanded="${expanded}" ${expanded ? 'aria-controls="week-detail-' + row.id + '"' : ''}>
    <span class="mw-name"><span class="mw-icon">${icon(cat)}</span><span><b>${esc(row.name)}</b><small>${row.done}/${row.eligible} dias</small></span></span>
    ${marks}<span class="mw-percent">${Math.round(100 * row.done / row.eligible)}%</span></button>
    ${expanded ? weekHabitDetail(row, dates) : ''}</article>`;
}

function monkWeekScreen(period, switcher, expanded) {
  const week = Retiro.weekReport(data, period, today, true);
  const previous = Retiro.weekReport(data, Retiro.historyPeriod(period.previous, 'week'), today);
  const count = week.perfect.filter(Boolean).length;
  const perfectText = count === 1 ? '1 dia perfeito' : count + ' dias perfeitos';
  const dates = shortDate(period.start) + ' – ' + shortDate(period.end);
  const stones = weekdays.map((name, i) => {
    const lit = week.perfect[i];
    const label = shortDate(week.dates[i]) + (lit ? ' · Dia perfeito' : '');
    return `<span class="mw-stone${lit ? ' is-lit' : ''}" aria-label="${label}" title="${label}">${lit ? '<i aria-hidden="true">🔥</i>' : ''}${name}</span>`;
  }).join('');
  const priorText = previous.eligible ? previous.done + ' de ' + previous.eligible + ' (' + previous.percent + '%)' : 'Sem registros';
  return `<section class="mw">
    <div class="mw-hero"><div class="mw-brand"><img src="assets/monkey.png" alt="">Monk <small>Habit Tracker</small></div>
    <div class="mw-title"><b>Modo Monge</b><span>🔥 ${perfectText}</span></div><div class="mw-trail">${stones}</div></div>
    <div class="mw-body"><header class="mw-head"><h1 tabindex="-1">Estatísticas</h1>${periodControl(period, dates)}</header>
    <div class="mw-tabs" role="group" aria-label="Período das estatísticas">${switcher}</div>
    <div class="mw-summary"><div class="mw-ring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/>
    <circle class="mw-arc" cx="24" cy="24" r="20" pathLength="100" stroke-dasharray="${week.percent ?? 0} 100"/></svg>
    <b>${week.percent === null ? '—' : week.percent + '%'}</b></div>
    <div><b>Nesta semana</b><span>${week.done} de ${week.eligible} metas</span><small>🔥 ${perfectText}</small></div>
    <div><b>Semana anterior</b><span>${priorText}</span></div></div>
    ${week.rows.length ? `<div class="mw-grid mw-labels"><h2>Hábitos</h2>${weekdays.map(d => '<small>' + d + '</small>').join('')}<span></span></div>
    <div class="mw-list">${week.rows.map(row => weekHabitRow(row, week.dates, row.id === expanded)).join('')}</div>` :
    '<p class="mw-empty">Nenhum hábito ativo nesta semana.</p>'}</div></section>`;
}
