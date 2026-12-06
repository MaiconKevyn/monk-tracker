'use strict';

function glassWeekStrip() {
  const period = Retiro.historyPeriod(selected, 'week');
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  const buttons = dates.map((d, i) => {
    const states = rows.map(row => row.days[i]).filter(state => state !== 'inactive' && state !== 'future' && state !== 'rest');
    let dot = '';
    if (states.length && states.every(state => state === 'done')) dot = 'done';
    else if (states.some(state => state === 'done' || state === 'partial')) dot = 'partial';
    else if (d === today) dot = 'today-ring';
    const complete = dot === 'done';
    const label = fmt(d, {dateStyle: 'full'}) + (complete ? ' · Todas as metas atingidas' : '');
    const ignite = complete && document.querySelector(`.gl-strip [data-act="day:${d}"] .day-dot`);
    const mark = complete
      ? `<span class="day-flame${ignite ? ' ignite' : ''}">${icon('flame')}</span>`
      : `<i class="day-dot ${dot}"></i>`;
    return `<button type="button" class="gl-day" aria-pressed="${d === selected}" data-act="day:${d}"
      ${d > today ? 'disabled' : ''} aria-label="${label}" title="${label}">
      <small>${fmt(d, {weekday: 'short'}).replace('.', '')}</small>
      <b>${Number(d.slice(-2))}</b>
      <span class="day-status" aria-hidden="true">${mark}</span></button>`;
  }).join('');
  const month = fmt(selected, {month: 'long', year: 'numeric'}).replace(' de ', ' ');
  return `<section class="gl-strip gl-panel" aria-label="Semana atual">
    <div class="gl-strip-head">
      <button type="button" class="gl-month-btn" data-act="calendar" aria-label="Escolher data · ${esc(month)}">${icon('calendar')}<span>${esc(month[0].toUpperCase() + month.slice(1))}</span></button>
      <div class="gl-strip-nav">${iconBtn('week:-7', 'Semana anterior', 'left')}${period.next > today ? '<button type="button" class="iconbtn" disabled aria-label="Próxima semana">' + icon('right') + '</button>' : iconBtn('week:7', 'Próxima semana', 'right')}</div>
    </div>
    <div class="gl-days">${buttons}</div>
  </section>`;
}

function glassHabit(h, pactMeta = null) {
  const mode = Retiro.entryMode(h);
  const measured = mode === 'dose' || mode === 'count';
  const done = h.total >= h.goal;
  const pct = Math.min(100, Math.round(100 * h.total / h.goal));
  const action = mode === 'dose' ? 'dose' : measured ? 'log' : 'toggle';
  const glyph = symbol(h);
  const amount = mode === 'dose' ? number(h.doseMl ?? 500) + ' ml' : '1 ' + h.unit;
  const inPact = !pactMeta || !pactMeta.pactSet || pactMeta.pactSet.has(h.id);
  const isSpotlight = Boolean(pactMeta?.spotlightLast && inPact && !done);
  const desc = measured
    ? `${number(h.total)} / ${number(h.goal)} ${esc(h.unit)}`
    : done ? 'Concluído' : detail(h);
  const spotlightCue = isSpotlight ? ` · Falta este para o Dia ${pactMeta.currentDay}` : '';
  const changeButton = (minus) => `<button type="button" data-act="${minus ? 'prismLess' : mode === 'dose' ? 'dose' : 'prismMore'}:${h.id}" aria-label="${minus ? 'Subtrair' : 'Adicionar'} ${esc(amount)} · ${esc(h.name)}" ${minus && !h.total ? 'disabled' : ''}>${minus ? '−' : '+'}</button>`;
  const center = done ? icon('check') : measured ? `${pct}%` : '';
  return `<article class="gl-habit gl-panel" data-habit="${h.id}" data-cat="${glyph}" data-done="${done}"${isSpotlight ? ' data-spotlight="last"' : ''}>
    <button type="button" class="gl-main" data-act="${action}:${h.id}" ${!measured ? 'aria-pressed="' + done + '"' : ''}>
      <span class="gl-glyph symbol" aria-hidden="true">${isSpotlight ? icon('flame') : icon(glyph)}</span>
      <span class="gl-copy">
        <strong>${esc(h.name)}</strong>
        <small>${desc}${spotlightCue}</small>
        ${measured ? `<progress class="gl-progress" aria-hidden="true" max="${h.goal}" value="${Math.min(h.total, h.goal)}"></progress>` : ''}
      </span>
      <span class="gl-ring${measured ? ' measured' : ''}" aria-hidden="true">
        <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/>${pct > 0 ? `<circle class="gl-arc" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="${pct} 100"/>` : ''}</svg>
        <b>${center}</b>
      </span>
    </button>
    ${measured ? `<div class="gl-step">${changeButton(true)}${changeButton(false)}</div>` : ''}
  </article>`;
}

function glassDiary(list, ch) {
  const grid = localStorage.getItem('monk.glassLayout') === 'grid';
  const current = selected === today;
  const hasRoutine = Retiro.routine(data, today).length > 0;
  const restDay = !list.length && Retiro.routine(data, selected).length > 0;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const dateCaption = fmt(selected, {weekday: 'long', day: 'numeric', month: 'long'});
  const formattedDate = dateCaption[0].toUpperCase() + dateCaption.slice(1);
  const doneCount = list.filter(h => h.total >= h.goal).length;
  const pct = list.length ? Math.round(100 * doneCount / list.length) : 0;
  const run = streak(data, today);
  const viewButton = (id, label, glyph, active) =>
    `<button type="button" data-act="glassLayout:${id}" aria-label="${label}" aria-pressed="${active}" title="${label}">${icon(glyph)}</button>`;

  const hasChallenge = ch.active;
  const pactSet = hasChallenge && ch.pactIds?.length ? new Set(ch.pactIds) : null;
  const pactActiveOnSelected = pactSet ? list.some(h => pactSet.has(h.id)) : false;
  const pactMeta = hasChallenge && current && !ch.broken ? {
    pactSet: pactActiveOnSelected ? pactSet : null,
    spotlightLast: ch.todayRemainingHabits === 1,
    currentDay: ch.currentDay || 1
  } : null;

  const showCalendar = !hasChallenge || calendarOpen || !current;
  const challengeSection = window.MonkChallenge && hasChallenge
    ? MonkChallenge.render(data, today, {style: 'glass', calendarOpen: showCalendar})
    : '';
  const heading = current ? (hasChallenge ? 'Missões de hoje' : 'Hábitos de hoje') : 'Hábitos de ' + fmt(selected, {day: 'numeric', month: 'short'});
  const editRoutineBtn = current && hasRoutine ? btn('routine', 'Editar rotina', 'text-button', 'pen') : '';
  const totalsBtn = list.some(correctable) ? btn('totals', 'Corrigir total', 'text-button', 'pen') : '';

  return `<section class="gl-diary">
    <header class="gl-hero gl-panel">
      <div class="gl-hero-copy">
        <div class="gl-hero-top">
          <span class="gl-eyebrow">${esc(formattedDate)}</span>
          ${run > 0 ? `<span class="gl-streak-badge" aria-label="${run} ${run === 1 ? 'dia' : 'dias'} de sequência">${icon('flame')}<span>${run} ${run === 1 ? 'dia' : 'dias'}</span></span>` : ''}
        </div>
        <h1 tabindex="-1">${current ? greeting : shortDate(selected)}</h1>
        <p class="gl-hero-sub">${list.length
          ? (doneCount === list.length ? 'Todas as metas de hoje foram concluídas.' : `${doneCount} de ${list.length} ${list.length === 1 ? 'hábito concluído' : 'hábitos concluídos'}`)
          : restDay ? 'Descanso programado.' : 'Comece adicionando seus hábitos diários.'}</p>
        <div class="gl-hero-actions">
          ${btn('focus', hasChallenge ? 'Desafio' : 'Novo desafio', 'secondary gl-pill-btn', 'flame')}
          ${current && list.length ? btn('voice', 'Falar', 'secondary gl-pill-btn', 'mic') : ''}
          ${hasRoutine ? btn('routine', 'Rotina', 'secondary gl-pill-btn', 'journal') : ''}
          ${!current ? btn('day:' + today, 'Hoje', 'primary gl-pill-btn', 'calendar') : ''}
        </div>
      </div>
      <div class="gl-hero-metric" aria-label="Progresso diário: ${pct}% (${doneCount} de ${list.length})">
        <div class="gl-hero-ring">
          <svg viewBox="0 0 96 96" aria-hidden="true">
            <circle class="gl-hero-track" cx="48" cy="48" r="40"/>
            ${pct > 0 ? `<circle class="gl-hero-arc" cx="48" cy="48" r="40" pathLength="100" stroke-dasharray="${pct} 100"/>` : ''}
          </svg>
          <div class="gl-hero-ring-label">
            <strong>${pct}<small>%</small></strong>
            <span>${doneCount}/${list.length}</span>
          </div>
        </div>
        <div class="gl-views" role="group" aria-label="Modo de visualização">
          ${viewButton('list', 'Lista', 'habits', !grid)}
          ${viewButton('grid', 'Grade', 'widget', grid)}
          ${iconBtn('calendar', 'Escolher dia', 'calendar')}
        </div>
      </div>
    </header>
    ${challengeSection}
    ${showCalendar ? glassWeekStrip() : ''}
    <div class="gl-agenda">
      <h2>${heading}</h2>
      <span class="gl-count-pill" aria-label="Hábitos concluídos">${doneCount}/${list.length}</span>
      ${current ? `<button type="button" class="gl-add-btn primary" data-act="pick" aria-label="Adicionar hábito">${icon('plus')}<span>Adicionar</span></button>` : ''}
    </div>
    ${list.length
      ? `<div class="gl-list${grid ? ' is-grid' : ''}">${list.map(h => glassHabit(h, pactMeta)).join('')}</div>`
      : `<div class="gl-empty gl-panel"><p>${restDay ? 'Nenhuma meta prevista para este dia.' : current ? 'Sua rotina está pronta para começar.' : 'Nenhum hábito registrado neste dia.'}</p>${current ? btn('pick', 'Adicionar hábito', 'primary', 'plus') : ''}</div>`}
    ${(editRoutineBtn || totalsBtn) ? `<div class="gl-footer">${editRoutineBtn}${totalsBtn}</div>` : ''}
  </section>`;
}

function glassDailyBars(report) {
  const days = report.dates.map((d, i) => {
    let eligible = 0;
    let done = 0;
    for (const row of report.rows) {
      const state = row.days[i];
      if (state === 'inactive' || state === 'future') continue;
      eligible++;
      if (state === 'done') done += 1;
      else if (state === 'partial') done += 0.5;
    }
    const ratio = eligible ? done / eligible : 0;
    const isToday = d === today;
    const label = `${weekdays[i]} (${shortDate(d)}): ${eligible ? Math.round(ratio * 100) + '%' : 'sem dados'}`;
    return {ratio, eligible, isToday, label, dayName: weekdays[i]};
  });

  const barW = 30;
  const gap = 38;
  const startX = 24;
  const maxH = 74;
  const baseY = 82;
  const totalW = startX * 2 + days.length * barW + (days.length - 1) * gap;

  const rects = days.map((item, i) => {
    const x = startX + i * (barW + gap);
    const fillH = item.eligible ? Math.max(8, Math.round(maxH * item.ratio)) : 0;
    const y = baseY - fillH;
    const full = item.eligible > 0 && item.ratio >= 0.999;
    return `<g class="gl-bar-col${item.isToday ? ' is-today' : ''}${full ? ' is-full' : ''}">
      <title>${esc(item.label)}</title>
      <rect class="gl-bar-track" x="${x}" y="${baseY - maxH}" width="${barW}" height="${maxH}" rx="10"/>
      ${fillH > 0 ? `<rect class="gl-bar-fill" x="${x}" y="${y}" width="${barW}" height="${fillH}" rx="10"/>` : ''}
      <text class="gl-bar-label" x="${x + barW / 2}" y="${baseY + 18}" text-anchor="middle">${item.dayName}</text>
    </g>`;
  }).join('');

  return `<div class="gl-bars-wrap">
    <div class="gl-bars-head"><span>Visão diária</span><small>Conclusão por dia</small></div>
    <svg class="gl-bars-svg" viewBox="0 0 ${totalW} ${baseY + 26}" role="img" aria-label="Gráfico de conclusão diária da semana">${rects}</svg>
  </div>`;
}

function glassWeek(period, switcher, expanded, comparing) {
  const report = Retiro.weekReport(data, period, today, true);
  const previous = Retiro.weekReport(data, Retiro.historyPeriod(period.previous, 'week'), today);
  const perfect = report.perfect.filter(Boolean).length;
  const delta = report.percent === null || previous.percent === null ? null : report.percent - previous.percent;
  const deltaPill = delta === null
    ? ''
    : `<span class="gl-delta" data-down="${delta < 0}" aria-label="Diferença de ${delta} pontos percentuais vs semana anterior">${delta > 0 ? '+' : ''}${delta} p.p.</span>`;
  const canCompare = report.eligible + previous.eligible > 0;

  return `<section class="mw gl-week">
    ${weekHeader(period, switcher)}
    <div class="gl-week-hero gl-panel">
      <div class="gl-week-top">
        ${weekRing(report)}
        <div class="gl-week-copy">
          <h2>Resumo da semana</h2>
          <p><strong>${report.done} de ${report.eligible}</strong> metas concluídas</p>
          <small>${perfect} ${perfect === 1 ? 'dia completo' : 'dias completos'}${previous.eligible ? ` · Anterior: ${previous.percent}%` : ''}</small>
        </div>
        ${deltaPill}
      </div>
      ${report.rows.length ? glassDailyBars(report) : ''}
      <button class="gl-compare-btn" type="button" data-act="compareWeeks" aria-expanded="${comparing && canCompare}" ${canCompare ? '' : 'disabled'}>${icon('chart')}${comparing ? 'Fechar comparação' : 'Comparar com semana anterior'}</button>
      ${comparing && canCompare ? orbitComparison(report, previous) : ''}
    </div>
    ${weekRows(report, expanded, 'Hábitos da semana', true)}
  </section>`;
}
