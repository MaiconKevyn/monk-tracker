'use strict';

// Shared Today controls, monthly calendar and twelve-week map for every theme.
function todayRing(list) {
  list = list.filter(h => !h.trackingOnly && !h.weeklyGoal);
  if (!list.length) return '<span>Sem metas previstas</span>';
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
    const badge = h.id ? habitBadge(h) : '';
    const [x, y] = point((start + end) / 2);
    const glyph = h.id && segments.length <= 10
      ? (badge ? `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" class="ring-badge">${esc(badge)}</text>` : `<svg x="${x-8}" y="${y-8}" width="16" height="16" viewBox="0 0 24 24" class="ring-glyph">${paths[cat]}</svg>`)
      : '';
    return `<g ${appearanceAttributes(h, cat)} stroke-linecap="${segments.length <= 8 ? 'round' : 'butt'}"><path class="ring-track" d="${arc}"/>
      ${ratio > 0 ? `<path class="ring-fill" d="${arc}" pathLength="1" stroke-dasharray="${ratio} 1"/>` : ''}${glyph}</g>`;
  }).join('');
  return `<div class="stats-ring"><svg viewBox="0 0 240 240" aria-hidden="true">${arcs}</svg>
    <div><strong>${pct}<small>%</small></strong><span>${done} de ${list.length} feitos</span></div></div>`;
}

function todayRow(h) {
  const done = h.total >= h.goal;
  const mode = Retiro.entryMode(h);
  const measured = mode === 'dose' || mode === 'count';
  const value = h.weeklyGoal ? weeklyLabel(h) : h.trackingOnly ? (done ? 'Registrado' : 'Sem ocorrência') :
    h.type === 'count' ? number(h.total) + ' / ' + number(h.goal) + ' ' + esc(h.unit) : done ? 'Feito' : 'Pendente';
  const label = mode === 'dose' ? 'Adicionar ' + number(h.doseMl ?? 500) + ' ml' :
    measured ? 'Corrigir total' : done ? 'Desmarcar' : 'Marcar';
  return `<li data-habit="${h.id}" ${appearanceAttributes(h, symbol(h))}>
    <span class="stats-symbol" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${habitGlyph(h)}</span>
    <span class="stats-name">${esc(h.name)}</span><span class="stats-value">${value}</span>
    <button type="button" class="today-action" data-act="todayEntry:${h.id}" title="${label}" aria-label="${label} · ${esc(h.name)} · ${value}" ${measured ? '' : 'aria-pressed="' + done + '"'}>${icon(mode === 'dose' ? 'plus' : measured ? 'pen' : 'check')}</button>
    ${h.trackingOnly ? '' : `<progress aria-label="Progresso de ${esc(h.name)}" value="${Math.min(h.weeklyDone ?? h.total,h.weeklyGoal ?? h.goal)}" max="${h.weeklyGoal ?? h.goal}"></progress>`}</li>`;
}

function refreshTodayRow(id,date) {
  if (tab !== 'history' || historyMode !== 'today' || date !== today || !document.createElement) return false;
  const row = $('.stats-list [data-habit="' + id + '"]');
  const list = habits(data,today);
  const habit = list.find(h => h.id === id);
  if (!row || !habit) return false;
  const focused = row.contains(document.activeElement);
  row.outerHTML = todayRow(habit);
  $('.today-chart').innerHTML = todayRing(list);
  if (focused) actionElement('todayEntry:' + id)?.focus({preventScroll:true});
  return true;
}

function todayStats() {
  const list = habits(data, today);
  if (!list.length) return '<div class="stats-empty"><p>Nenhum hábito para hoje.</p>' + btn('pick', 'Adicionar hábito', 'secondary', 'plus') + '</div>';
  return `<div class="stats-today"><div class="stats-figure"><p>${fmt(today, {weekday:'long', day:'numeric', month:'long'})}</p><div class="today-chart">${todayRing(list)}</div></div>
    <section><h2 class="stats-subtitle">Por hábito</h2><ul class="stats-list">${list.map(todayRow).join('')}</ul></section></div>`;
}

function periodControl(period, title) {
  return `<div class="history-period">${iconBtn('historyStep:previous', 'Período anterior', 'left')}
    <strong aria-live="polite">${title}</strong>
    <button type="button" class="iconbtn" data-act="historyStep:next" aria-label="Próximo período" ${period.next > today ? 'disabled' : ''}>${icon('right')}</button></div>`;
}

// Keep the summary and exact SVG geometry available before the cells enter view.
let mapObserver;
function disconnectMaps() {
  mapObserver?.disconnect();
  mapObserver = undefined;
}

function observeMaps() {
  const pending = document.querySelectorAll('svg[data-map-index]');
  if (!pending.length) return;
  const period = recentWeeks();
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  mapObserver = new IntersectionObserver((entries, observer) => {
    for (const {target,isIntersecting} of entries) {
      if (!isIntersecting || !target.isConnected) continue;
      const row = rows[Number(target.dataset.mapIndex)];
      target.innerHTML = heatCells(row, dates);
      target.removeAttribute('data-map-index');
      observer.unobserve(target);
    }
  }, {rootMargin:'600px 0px'});
  pending.forEach(svg => mapObserver.observe(svg));
}

function heatCells(row, dates) {
  const shapes = [];
  for (let i = 0; i < row.days.length; i++) {
    const state = row.days[i];
    const col = Math.floor(i / 7);
    const r = i % 7;
    const x = col * 24 + 5;
    const y = r * 18 + 2;
    shapes.push(`<rect x="${x}" y="${y}" width="14" height="14" rx="7" class="heat-cell ${state}"><title>${shortDate(dates[i])} · ${historyLabels[state]}</title></rect>`);
    if (state === 'partial') {
      shapes.push(`<path class="heat-partial" d="M${x + 7} ${y}A7 7 0 0 0 ${x + 7} ${y + 14}Z"/>`);
    }
  }
  return shapes.join('');
}

function heatSvg(row, index, dates) {
  const defer = index >= 4 && typeof IntersectionObserver === 'function';
  const summary = esc(row.name) + ' · ' + historyRowSummary(row);
  return `<svg class="heat-svg" viewBox="0 0 288 126" role="img" aria-label="${summary}"${defer ? ' data-map-index="' + index + '"' : ''}>${defer ? '' : heatCells(row, dates)}</svg>`;
}

function historyCards(period, layout) {
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  if (!rows.length) return '<p class="empty">Nenhum hábito ativo neste período.</p>';
  const states = new Set();
  const labels = orderedWeekdays().map(d => '<span>' + d + '</span>').join('');
  const dateLabels = layout === 'heat' ? null : dates.map(shortDate);
  const cards = rows.map((row,index) => {
    let chart;
    if (layout === 'heat') {
      for (const state of row.days) states.add(state);
      chart = `<div class="stats-map"><div class="map-labels" aria-hidden="true">${labels}</div>${heatSvg(row, index, dates)}</div>`;
    } else {
      const cells = row.days.map((state, i) => {
        states.add(state);
        const label = dateLabels[i] + ' · ' + historyLabels[state];
        if (layout === 'month') {
          const disabled = ['rest','inactive','future'].includes(state);
          return `<button type="button" class="month-day" data-act="monthDay:${dates[i]}:${row.id}" aria-label="${esc(row.name)} · ${label}" title="${label}" ${disabled ? 'disabled' : ''}><span class="history-cell ${state}">${Number(dates[i].slice(-2))}</span></button>`;
        }
        return `<span class="history-cell ${state}" role="img" aria-label="${label}" title="${label}">${layout === 'week' && state === 'done' ? icon('check') : ''}</span>`;
      }).join('');
      if (layout === 'month') {
        const pad = (new Date(period.start + 'T12:00:00').getDay() - weekStartDay() + 7) % 7;
        chart = '<div class="week-labels">' + labels + '</div><div class="history-strip month-grid">' + '<span></span>'.repeat(pad) + cells + '</div>';
      } else chart = (layout === 'week' ? `<div class="week-labels" aria-hidden="true">${labels}</div>` : '') + `<div class="history-strip">${cells}</div>`;
    }
    const cat = symbol(row);
    return `<article data-habit="${row.id}" class="history-card stats-card stats-${layout}" ${appearanceAttributes(row, cat)}><div class="history-card-head"><span class="stats-symbol" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${habitGlyph(row)}</span><h2>${esc(row.name)}</h2>
      <small>${historyRowSummary(row)}</small></div>${chart}</article>`;
  }).join('');
  const legend = Object.entries(historyLabels).filter(([state]) => states.has(state)).map(([state, label]) =>
    `<span><i class="history-cell ${state}" aria-hidden="true"></i>${label}</span>`).join('');
  return `<div class="history-cards">${cards}</div><div class="history-legend">${legend}</div>`;
}

function recentWeeks() {
  const start = Retiro.weekStart(today, weekStartDay());
  return {start:offset(start,-77), end:offset(start,6)};
}

function overallScreen() {
  const {current, best, done, eligible} = Retiro.overallStats(data, today);
  const days = n => number(n) + (n === 1 ? ' dia' : ' dias');
  const metrics = [['Sequência atual', days(current)], ['Melhor sequência', days(best)],
    ['Metas atingidas', number(done)], ['Taxa de conclusão', eligible ? Math.round(done * 100 / eligible) + '%' : '—']];
  const period = showMonth ? Retiro.historyPeriod(historyDate, 'month', weekStartDay()) : recentWeeks();
  const title = showMonth ? fmt(period.start, {month:'long', year:'numeric'}) : 'Últimas 12 semanas';
  return `<dl class="stats-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <p class="stats-note">A sequência conta dias seguidos com todas as metas atingidas.</p>
    <div class="stats-range"><h2 class="stats-subtitle">${showMonth ? 'Histórico mensal' : title}</h2>${btn('statsRange', showMonth ? 'Ver 12 semanas' : 'Consultar mês', 'text-button')}</div>
    ${showMonth ? periodControl(period, title) : '<p class="stats-note">' + shortDate(period.start) + ' – ' + shortDate(today) + '</p>'}
    ${historyCards(period, showMonth ? 'month' : 'heat')}`;
}
