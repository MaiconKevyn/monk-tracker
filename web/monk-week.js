'use strict';

function weekHabitDetail(row, dates) {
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
    return `<div><small>${shortDate(dates[i])}</small>${chart}<span>${amount}</span></div>`;
  }).join('');
  return `<div class="mw-detail" id="week-detail-${row.id}"><b>${heading}</b>${bars}</div>`;
}

function weekHabitRow(row, dates, expanded) {
  const cat = symbol(row);
  const marks = row.days.map((state, i) => {
    const label = shortDate(dates[i]) + ' · ' + historyLabels[state];
    const glyph = {done:'✓', partial:'◐', empty:'', future:'·', rest:'–', inactive:'–'}[state];
    return `<span class="mw-day"><span class="mw-check is-${state}" role="img" title="${label}" aria-label="${label}">${glyph}</span></span>`;
  }).join('');
  return `<article class="mw-row" ${appearanceAttributes(row, cat)}><button class="mw-grid" type="button" data-act="weekHabit:${row.id}"
    aria-expanded="${expanded}" ${expanded ? 'aria-controls="week-detail-' + row.id + '"' : ''}>
    <span class="mw-name"><span class="mw-icon">${typeof habitGlyph === 'function' ? habitGlyph(row) : icon(cat)}</span><span><b>${esc(row.name)}</b><small>${row.done}/${row.eligible} dias</small></span></span>
    ${marks}<span class="mw-percent">${row.eligible ? Math.round(100 * row.done / row.eligible) + '%' : '—'}</span></button>
    ${expanded ? weekHabitDetail(row, dates) : ''}</article>`;
}

function weekRing(week) {
  return `<div class="mw-ring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/>
    <circle class="mw-arc" cx="24" cy="24" r="20" pathLength="100" stroke-dasharray="${week.percent ?? 0} 100"/></svg>
    <b>${week.percent === null ? '—' : week.percent + '%'}</b></div>`;
}

function weekHeader(period, switcher) {
  const first = period.start.slice(0, 7) === period.end.slice(0, 7)
    ? String(Number(period.start.slice(-2))) : shortDate(period.start);
  const dates = first + ' – ' + shortDate(period.end);
  return `<header class="mw-head"><h1 tabindex="-1">Estatísticas</h1>${periodControl(period, dates)}</header>
    <div class="mw-tabs" role="group" aria-label="Período das estatísticas">${switcher}</div>`;
}

function weekRows(week, expanded, title = 'Hábitos', compact = false) {
  const dayNames = typeof orderedWeekdays === 'function' ? orderedWeekdays() : weekdays;
  return week.rows.length ? `<div class="mw-grid mw-labels"><h2>${title}</h2>${dayNames.map(d => '<small title="' + d + '">' + (compact ? d[0] : d) + '</small>').join('')}<span></span></div>
    <div class="mw-list">${week.rows.map(row => weekHabitRow(row, week.dates, row.id === expanded)).join('')}</div>` :
    '<p class="mw-empty">Nenhum hábito ativo nesta semana.</p>';
}

function monkWeekScreen(period, switcher, expanded) {
  const startDay = typeof weekStartDay === 'function' ? weekStartDay() : 1;
  const dayNames = typeof orderedWeekdays === 'function' ? orderedWeekdays() : weekdays;
  const week = Retiro.weekReport(data, period, today, true);
  const previous = Retiro.weekReport(data, Retiro.historyPeriod(period.previous, 'week', startDay), today);
  const count = week.perfect.filter(Boolean).length;
  const perfectText = count === 1 ? '1 dia perfeito' : count + ' dias perfeitos';
  const pGlyph = typeof perfectDayIcon === 'function' ? perfectDayIcon() : 'flame';
  const pBadge = `<span class="mw-perfect-icon" data-perfect="${pGlyph}" aria-hidden="true">${icon(pGlyph)}</span>`;
  const stones = dayNames.map((name, i) => {
    const lit = week.perfect[i];
    const label = shortDate(week.dates[i]) + (lit ? ' · Dia perfeito' : '');
    return `<span class="mw-stone${lit ? ' is-lit' : ''}" aria-label="${label}" title="${label}">${lit ? pBadge : ''}${name}</span>`;
  }).join('');
  const priorText = previous.eligible ? previous.done + ' de ' + previous.eligible + ' (' + previous.percent + '%)' : 'Sem registros';
  return `<section class="mw">
    <div class="mw-hero"><div class="mw-brand"><img src="assets/monkey.png" alt="">Monk <small>Habit Tracker</small></div>
    <div class="mw-title"><b>Modo Monge</b><span>${pBadge} ${perfectText}</span></div><div class="mw-trail">${stones}</div></div>
    <div class="mw-body">${weekHeader(period, switcher)}
    <div class="mw-summary">${weekRing(week)}
    <div><b>Nesta semana</b><span>${week.done} de ${week.eligible} metas</span><small>${pBadge} ${perfectText}</small></div>
    <div><b>Semana anterior</b><span>${priorText}</span></div></div>
    ${weekRows(week, expanded)}</div></section>`;
}

function orbitProgressBar(label, report) {
  const value = report.percent;
  return `<div class="ow-bar"><span>${label}</span>
    <progress aria-label="${label}" max="100" value="${value ?? 0}"></progress>
    <strong>${value === null ? '—' : value + '%'}</strong></div>`;
}

function orbitComparison(week, previous) {
  const prior = new Map(previous.rows.map(row => [row.id, row]));
  const current = new Map(week.rows.map(row => [row.id, row]));
  const habits = new Map([...prior, ...current]);
  const score = row => row ? row.done + '/' + row.eligible : '—';
  return `<table class="ow-table" id="orbit-comparison"><caption>Conclusões por hábito</caption>
    <thead><tr><th>Hábito</th><th>Anterior</th><th>Esta semana</th></tr></thead>
    <tbody>${Array.from(habits.values()).sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map(row => `<tr><th scope="row">${esc(row.name)}</th><td>${score(prior.get(row.id))}</td><td>${score(current.get(row.id))}</td></tr>`).join('')}</tbody></table>`;
}

function orbitWeekScreen(period, switcher, expanded, comparing) {
  const startDay = typeof weekStartDay === 'function' ? weekStartDay() : 1;
  const week = Retiro.weekReport(data, period, today, true);
  const previous = Retiro.weekReport(data, Retiro.historyPeriod(period.previous, 'week', startDay), today);
  const perfect = week.perfect.filter(Boolean).length;
  const delta = week.percent === null || previous.percent === null ? null : week.percent - previous.percent;
  const difference = delta === null ? '' : `<span class="ow-delta" data-down="${delta < 0}" aria-label="Diferença de ${delta} pontos percentuais">${delta > 0 ? '+' : ''}${delta} p.p.</span>`;
  const canCompare = week.eligible + previous.eligible > 0;
  return `<section class="mw orbit-week">
    <div class="ow-brand"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 26C8 22 9 14 16 5c7 9 8 17 0 21ZM15 26C7 26 3 20 2 13c4 0 7 1 10 4m5 9c8 0 12-6 13-13-4 0-7 1-10 4"/></svg> Monk</div>
    ${weekHeader(period, switcher)}
    <div class="ow-summary"><div class="ow-intro">${weekRing(week)}
      <div class="ow-copy"><h2>Resumo da semana</h2><p>${week.done} de ${week.eligible} metas concluídas</p>
      <p>${perfect} ${perfect === 1 ? 'dia' : 'dias'} com todos os hábitos</p></div>${difference}</div>
      ${orbitProgressBar('Esta semana', week)}${orbitProgressBar('Anterior', previous)}
      <button class="ow-compare" type="button" data-act="compareWeeks" aria-expanded="${comparing && canCompare}" ${canCompare ? '' : 'disabled'}>${icon('chart')}${comparing ? 'Fechar comparação' : 'Comparar'}</button>
      ${comparing && canCompare ? orbitComparison(week, previous) : ''}</div>
    ${weekRows(week, expanded, 'Hábitos da semana', true)}</section>`;
}
