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

function mapPoint(state, x, date) {
  const title = date ? `<title>${shortDate(date)} · ${historyLabels[state]}</title>` : '';
  const dot = `<rect x="${x}" y="2" width="14" height="14" rx="7" class="heat-cell ${state}">${title}</rect>`;
  return state === 'partial'
    ? dot + `<path class="heat-partial" d="M${x + 7} 2A7 7 0 0 0 ${x + 7} 16Z"/>`
    : dot;
}

function heatCells(row, dates) {
  // Each weekday occupies a seventh of the available height. Keep its
  // symbols circular when larger labels make the chart taller than usual.
  const lines = Array.from({length:7}, () => []);
  for (let i = 0; i < row.days.length; i++) {
    const x = Math.floor(i / 7) * 24 + 5;
    lines[i % 7].push(mapPoint(row.days[i], x, dates[i]));
  }
  return lines.map((cells, i) =>
    `<svg y="${100 * i / 7}%" width="100%" height="${100 / 7}%" viewBox="0 0 288 18">${cells.join('')}</svg>`
  ).join('');
}

function heatSvg(row, index, dates) {
  const defer = index >= 4 && typeof IntersectionObserver === 'function';
  const summary = esc(row.name) + ' · ' + historyRowSummary(row);
  return `<svg class="heat-svg" role="img" aria-label="${summary}"${defer ? ' data-map-index="' + index + '"' : ''}>${defer ? '' : heatCells(row, dates)}</svg>`;
}

const monthUnavailable = state => state === 'rest' || state === 'inactive' || state === 'future';

function monthActionControl() {
  const diary = localStorage.getItem('monk.monthAction') === 'diary';
  return '<label class="month-action">Ao tocar no dia<select id="month-action">' +
    '<option value="edit">Corrigir aqui</option><option value="diary"' +
    (diary ? ' selected' : '') + '>Abrir Diário</option></select></label>';
}

function monthDayLabel(date, state) {
  return shortDate(date) + ' · ' + historyLabels[state];
}

function monthGrid(row, dates, labels, pad) {
  const name = esc(row.name);
  let last = row.days.length - 1;
  while (last >= 0 && monthUnavailable(row.days[last])) last--;
  const cells = row.days.map((state, i) => {
    const date = dates[i];
    const label = monthDayLabel(date,state);
    const attrs = monthUnavailable(state) ? ' disabled' : i === last ? ' tabindex="0"' : ' tabindex="-1"';
    return `<button type="button" class="month-day" data-act="monthDay:${date}:${row.id}" aria-label="${name} · ${label}" title="${label}"${attrs}${date === today ? ' aria-current="date"' : ''}><span class="history-cell ${state}">${i + 1}</span></button>`;
  }).join('');
  return `<div class="week-labels" aria-hidden="true">${labels}</div><div class="history-strip month-grid month-rows-${Math.ceil((pad + dates.length) / 7)}" role="group" aria-label="${name} · Use as setas para mudar de dia">${'<span></span>'.repeat(pad)}${cells}</div>`;
}

// Arrow keys stay within one habit. A missing date must never become editable.
function monthKeyTarget(buttons, index, key, start) {
  const moves = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7};
  if (Object.hasOwn(moves,key)) {
    const step = moves[key];
    for (let i = index + step; i >= 0 && i < buttons.length; i += step) {
      if (!buttons[i].disabled) return buttons[i];
    }
    return buttons[index];
  }
  if (key !== 'Home' && key !== 'End') return null;
  const date = buttons[index].dataset.act.split(':')[1];
  const first = index - (new Date(date + 'T12:00:00').getDay() - start + 7) % 7;
  const week = buttons.slice(Math.max(0,first), first + 7);
  return (key === 'Home' ? week : week.reverse()).find(b => !b.disabled);
}

function historyLegend(states) {
  return Object.entries(historyLabels).filter(([state]) => states.has(state)).map(([state, label]) =>
    `<span><i class="history-cell ${state}" aria-hidden="true"></i>${label}</span>`).join('');
}

// The overall screen also needs its lifetime aggregates. Fall back to render there.
function refreshMonthCell(id, date) {
  if (tab !== 'history' || historyMode !== 'month' || date.slice(0,7) !== historyDate.slice(0,7)) return false;
  const button = actionElement('monthDay:' + date + ':' + id);
  const summary = button?.closest('.stats-month')?.querySelector('.history-card-head small');
  const legend = $('#main .history-legend');
  if (!summary || !legend) return false;
  const period = Retiro.historyPeriod(historyDate,'month');
  const {rows} = Retiro.habitHistory(data, period, today);
  const row = rows.find(r => r.id === id);
  const state = row?.days[Number(date.slice(-2)) - 1];
  if (!state || monthUnavailable(state)) return false;
  const label = monthDayLabel(date,state);
  button.setAttribute('aria-label',row.name + ' · ' + label);
  button.title = label;
  button.firstElementChild.className = 'history-cell ' + state;
  summary.textContent = historyRowSummary(row);
  const states = new Set();
  for (const item of rows) for (const day of item.days) states.add(day);
  legend.innerHTML = historyLegend(states);
  return true;
}

function historyCards(period, layout) {
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  if (!rows.length) return '<p class="empty">Nenhum hábito ativo neste período.</p>';
  const states = new Set();
  const labels = orderedWeekdays().map(d => '<span>' + d + '</span>').join('');
  const pad = (new Date(period.start + 'T12:00:00').getDay() - weekStartDay() + 7) % 7;
  const cards = rows.map((row,index) => {
    for (const state of row.days) states.add(state);
    let chart;
    if (layout === 'heat') {
      chart = `<button type="button" class="stats-map" data-act="mapWeek:${row.id}" aria-haspopup="dialog"
        aria-label="Consultar semanas de ${esc(row.name)} · ${historyRowSummary(row)}"><span class="map-labels" aria-hidden="true">${labels}</span>${heatSvg(row, index, dates)}</button>`;
    } else {
      chart = monthGrid(row, dates, labels, pad);
    }
    const cat = symbol(row);
    return `<article data-habit="${row.id}" class="history-card stats-card stats-${layout}" ${appearanceAttributes(row, cat)}><div class="history-card-head"><span class="stats-symbol" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${habitGlyph(row)}</span><h2>${esc(row.name)}</h2>
      <small>${historyRowSummary(row)}</small></div>${chart}</article>`;
  }).join('');
  const control = layout === 'month' ? monthActionControl() : '';
  return `${control}<div class="history-cards">${cards}</div><div class="history-legend">${historyLegend(states)}</div>`;
}

function recentWeeks() {
  const start = Retiro.weekStart(today, weekStartDay());
  return {start:offset(start,-77), end:offset(start,6)};
}

// A single focus stop per habit, with a full-week alternative to tiny targets.
function mapWeekIndex(x, left, width) {
  if (x == null || width <= 0 || x < left) return 11;
  return Math.min(11, Math.floor((x - left) * 12 / width));
}

function openMapWeek(button, id, pointerX) {
  const {dates,rows} = Retiro.habitHistory(data, recentWeeks(), today);
  const row = rows.find(r => r.id === id);
  if (!row) return;
  const box = button.querySelector('.heat-svg').getBoundingClientRect();
  let week = mapWeekIndex(pointerX, box.left, box.width);
  button.focus({preventScroll:true});
  modal(row.name, 'map-week', `
    <div class="map-period">
      <button type="button" class="iconbtn" aria-label="Semana anterior">${icon('left')}</button>
      <strong aria-live="polite" aria-atomic="true"></strong>
      <button type="button" class="iconbtn" aria-label="Próxima semana">${icon('right')}</button>
    </div>
    <ul class="map-days stats-view" ${appearanceAttributes(row,symbol(row))}></ul>`);
  const form = $('#map-week');
  const [previous, next] = form.querySelectorAll('button');
  const labels = orderedWeekdays();
  function show(index) {
    week = Math.max(0, Math.min(index, 11));
    const first = week * 7;
    const end = dates[first + 6];
    const startYear = dates[first].slice(0,4);
    const endYear = end.slice(0,4);
    const start = shortDate(dates[first]) + (startYear === endYear ? '' : ' ' + startYear);
    form.querySelector('strong').textContent = start + ' – ' + shortDate(end) + ' ' + endYear;
    form.querySelector('ul').innerHTML = labels.map((name, i) => {
      const date = dates[first + i];
      const state = row.days[first + i];
      return `<li${date === today ? ' aria-current="date"' : ''}><time datetime="${date}">${name}, ${shortDate(date)}</time>
        <span><svg aria-hidden="true" viewBox="0 0 18 18">${mapPoint(state,2)}</svg>${historyLabels[state]}</span></li>`;
    }).join('');
    const focused = document.activeElement;
    previous.disabled = week === 0;
    next.disabled = week === 11;
    if (focused === previous && previous.disabled) next.focus({preventScroll:true});
    if (focused === next && next.disabled) previous.focus({preventScroll:true});
  }
  previous.onclick = () => show(week - 1);
  next.onclick = () => show(week + 1);
  show(week);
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
    ${showMonth ? periodControl(period, title) : '<p class="stats-note">' + shortDate(period.start) + ' – ' + shortDate(today) + ' · Selecione uma semana no mapa para consultar os dias.</p>'}
    ${historyCards(period, showMonth ? 'month' : 'heat')}`;
}
