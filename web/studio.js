'use strict';

function studioWeekStrip() {
  const startDay = typeof weekStartDay === 'function' ? weekStartDay() : 1;
  const period = Retiro.historyPeriod(selected, 'week', startDay);
  const {dates, rows} = Retiro.habitHistory(data, period, today);
  const buttons = dates.map((d, i) => {
    const states = rows.map(row => row.days[i]).filter(state => state !== 'inactive' && state !== 'future' && state !== 'rest');
    let dot = '';
    if (states.length && states.every(state => state === 'done')) dot = 'done';
    else if (states.some(state => state === 'done' || state === 'partial')) dot = 'partial';
    else if (d === today) dot = 'today-ring';
    const complete = dot === 'done';
    const label = fmt(d, {dateStyle: 'full'}) + (complete ? ' · Todas as metas atingidas' : '');
    const ignite = complete && document.querySelector(`.st-strip [data-act="day:${d}"] .day-dot`);
    const mark = complete
      ? (typeof perfectMark === 'function' ? perfectMark(ignite) : `<span class="day-flame${ignite ? ' ignite' : ''}">${icon('flame')}</span>`)
      : `<i class="day-dot ${dot}"></i>`;
    return `<button type="button" class="st-day" aria-pressed="${d === selected}" data-act="day:${d}"
      ${d > today ? 'disabled' : ''} aria-label="${label}" title="${label}">
      <small>${fmt(d, {weekday: 'short'}).replace('.', '')}</small>
      <b>${Number(d.slice(-2))}</b>
      <span class="day-status" aria-hidden="true">${mark}</span></button>`;
  }).join('');
  const month = fmt(selected, {month: 'long', year: 'numeric'}).replace(' de ', ' ');
  return `<section class="st-strip st-clay" aria-label="Semana atual">
    <div class="st-strip-head">
      <button type="button" class="st-month-btn" data-act="calendar" aria-label="Escolher data · ${esc(month)}">${icon('calendar')}<span>${esc(month[0].toUpperCase() + month.slice(1))}</span></button>
      <div class="st-strip-nav">${iconBtn('week:-7', 'Semana anterior', 'left')}${period.next > today ? '<button type="button" class="iconbtn" disabled aria-label="Próxima semana">' + icon('right') + '</button>' : iconBtn('week:7', 'Próxima semana', 'right')}</div>
    </div>
    <div class="st-days">${buttons}</div>
  </section>`;
}

function studioHabit(h) {
  const mode = Retiro.entryMode(h);
  const measured = mode === 'dose' || mode === 'count';
  const done = h.total >= h.goal;
  const pct = Math.min(100, Math.round(100 * h.total / h.goal));
  const action = mode === 'dose' ? 'dose' : measured ? 'log' : 'toggle';
  const glyph = symbol(h);
  const amount = mode === 'dose' ? number(h.doseMl ?? 500) + ' ml' : '1 ' + h.unit;
  const desc = measured
    ? `${number(h.total)} / ${number(h.goal)} ${esc(h.unit)}`
    : done ? 'Concluído' : detail(h);
  const changeButton = (minus) => `<button type="button" data-act="${minus ? 'prismLess' : mode === 'dose' ? 'dose' : 'prismMore'}:${h.id}" aria-label="${minus ? 'Subtrair' : 'Adicionar'} ${esc(amount)} · ${esc(h.name)}" ${minus && !h.total ? 'disabled' : ''}>${minus ? '−' : '+'}</button>`;
  const center = done ? icon('check') : measured ? `${pct}%` : '';
  return `<article class="st-habit st-clay" data-habit="${h.id}" ${appearanceAttributes(h, glyph)} data-done="${done}">
    <button type="button" class="st-main" data-act="${action}:${h.id}" ${!measured ? 'aria-pressed="' + done + '"' : ''}>
      <span class="st-glyph symbol" aria-hidden="true">${typeof habitGlyph === 'function' ? habitGlyph(h) : icon(glyph)}</span>
      <span class="st-copy">
        <strong>${esc(h.name)}</strong>
        <small>${desc}</small>
        ${measured ? `<progress class="st-progress" aria-hidden="true" max="${h.goal}" value="${Math.min(h.total, h.goal)}"></progress>` : ''}
      </span>
      <span class="st-ring${measured ? ' measured' : ''}" aria-hidden="true">
        <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18.5"/>${pct > 0 ? `<circle class="st-arc" cx="22" cy="22" r="18.5" pathLength="100" stroke-dasharray="${pct} 100"/>` : ''}</svg>
        <b>${center}</b>
      </span>
    </button>
    ${measured ? `<div class="st-step">${changeButton(true)}${changeButton(false)}</div>` : ''}
  </article>`;
}

function studioDiary(list) {
  const layout = typeof diaryLayout === 'function' ? diaryLayout() : (localStorage.getItem('monk.studioLayout') || 'list');
  const current = selected === today;
  const hasRoutine = Retiro.routine(data, today).length > 0;
  const restDay = !list.length && Retiro.routine(data, selected).length > 0;
  const {fullGreeting, mantra} = typeof spaceGreeting === 'function'
    ? spaceGreeting()
    : {fullGreeting: new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite', mantra: ''};
  const dateCaption = fmt(selected, {weekday: 'long', day: 'numeric', month: 'long'});
  const formattedDate = dateCaption[0].toUpperCase() + dateCaption.slice(1);
  const doneCount = list.filter(h => h.total >= h.goal).length;
  const pct = list.length ? Math.round(100 * doneCount / list.length) : 0;
  const run = streak(data, today);
  const streakGlyph = typeof perfectDayIcon === 'function' ? perfectDayIcon() : 'flame';
  const views = typeof layoutButtons === 'function'
    ? layoutButtons('studioLayout', layout)
    : `<button type="button" data-act="studioLayout:list" aria-label="Lista" aria-pressed="${layout === 'list'}" title="Lista">${icon('habits')}</button><button type="button" data-act="studioLayout:grid" aria-label="Grade" aria-pressed="${layout === 'grid'}" title="Grade">${icon('widget')}</button><button type="button" data-act="studioLayout:compact" aria-label="Compacto" aria-pressed="${layout === 'compact'}" title="Compacto">${icon('compact')}</button>`;

  const heading = current ? 'Hábitos de hoje' : 'Hábitos de ' + fmt(selected, {day: 'numeric', month: 'short'});
  const editRoutineBtn = current && hasRoutine ? btn('routine', 'Editar rotina', 'text-button', 'pen') : '';
  const totalsBtn = list.some(correctable) ? btn('totals', 'Corrigir total', 'text-button', 'pen') : '';
  const body = list.length
    ? (typeof renderHabitCollection === 'function' ? renderHabitCollection(list, studioHabit, 'st-list', layout) : `<div class="st-list${layout === 'grid' ? ' is-grid' : layout === 'compact' ? ' is-compact' : ''}">${list.map(studioHabit).join('')}</div>`)
    : `<div class="st-empty st-clay"><p>${restDay ? 'Nenhuma meta prevista para este dia.' : current ? 'Sua rotina está pronta para começar.' : 'Nenhum hábito registrado neste dia.'}</p>${current ? btn('pick', 'Adicionar hábito', 'primary st-cta', 'plus') : ''}</div>`;

  return `<section class="st-diary">
    <header class="st-hero st-clay">
      <div class="st-hero-copy">
        <div class="st-hero-top">
          <span class="st-window-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="st-eyebrow">${esc(formattedDate)}</span>
          ${run > 0 ? `<span class="st-streak-badge" data-perfect="${streakGlyph}" aria-label="${run} ${run === 1 ? 'dia' : 'dias'} de sequência">${icon(streakGlyph)}<span>${run} ${run === 1 ? 'dia' : 'dias'}</span></span>` : ''}
        </div>
        <h1 tabindex="-1">${current ? esc(fullGreeting) : shortDate(selected)}</h1>
        ${current && mantra ? `<p class="space-mantra">${esc(mantra)}</p>` : ''}
        <p class="st-hero-sub">${list.length
          ? (doneCount === list.length ? 'Todas as metas de hoje foram concluídas.' : `${doneCount} de ${list.length} ${list.length === 1 ? 'hábito concluído' : 'hábitos concluídos'}`)
          : restDay ? 'Descanso programado.' : 'Comece adicionando seus hábitos diários.'}</p>
        <div class="st-hero-actions">
          ${current ? btn('pick', 'Adicionar', 'primary st-cta', 'plus') : btn('day:' + today, 'Voltar para hoje', 'primary st-cta', 'calendar')}
          ${current && list.length ? btn('voice', 'Falar', 'secondary st-pill-btn', 'mic') : ''}
          ${hasRoutine ? btn('routine', 'Rotina', 'secondary st-pill-btn', 'journal') : ''}
        </div>
      </div>
      <div class="st-hero-stage">
        <div class="st-aura-card" aria-label="Progresso diário: ${pct}% (${doneCount} de ${list.length})">
          <span class="st-aura-tag">${current ? 'Hoje' : 'Resumo'}</span>
          <div class="st-hero-ring">
            <svg viewBox="0 0 96 96" aria-hidden="true">
              <circle class="st-hero-track" cx="48" cy="48" r="39"/>
              ${pct > 0 ? `<circle class="st-hero-arc" cx="48" cy="48" r="39" pathLength="100" stroke-dasharray="${pct} 100"/>` : ''}
            </svg>
            <div class="st-hero-ring-label">
              <strong>${pct}<small>%</small></strong>
              <span>${doneCount}/${list.length}</span>
            </div>
          </div>
          <small class="st-aura-foot">${doneCount === list.length && list.length ? 'Dia completo' : 'Meta diária'}</small>
        </div>
        <div class="st-views" role="group" aria-label="Modo de visualização">
          ${views}
          ${iconBtn('calendar', 'Escolher dia', 'calendar')}
        </div>
      </div>
    </header>
    ${studioWeekStrip()}
    <div class="st-agenda">
      <h2>${heading}</h2>
      <span class="st-count-pill" aria-label="Hábitos concluídos">${doneCount}/${list.length}</span>
      ${current ? `<button type="button" class="st-add-badge" data-act="pick" aria-label="Adicionar hábito" title="Adicionar hábito">${icon('plus')}<span>Novo</span></button>` : ''}
    </div>
    ${typeof periodFilterBar === 'function' ? periodFilterBar(list) : ''}
    ${body}
    ${(editRoutineBtn || totalsBtn) ? `<div class="st-footer">${editRoutineBtn}${totalsBtn}</div>` : ''}
  </section>`;
}

function studioDailyBars(report) {
  const dayNames = typeof orderedWeekdays === 'function' ? orderedWeekdays() : weekdays;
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
    const label = `${dayNames[i]} (${shortDate(d)}): ${eligible ? Math.round(ratio * 100) + '%' : 'sem dados'}`;
    return {ratio, eligible, isToday, label, dayName: dayNames[i]};
  });

  const barW = 30;
  const gap = 38;
  const startX = 24;
  const maxH = 74;
  const baseY = 82;
  const totalW = startX * 2 + days.length * barW + (days.length - 1) * gap;

  const rects = days.map((item, i) => {
    const x = startX + i * (barW + gap);
    const fillH = item.eligible ? Math.max(10, Math.round(maxH * item.ratio)) : 0;
    const y = baseY - fillH;
    const full = item.eligible > 0 && item.ratio >= 0.999;
    return `<g class="st-bar-col${item.isToday ? ' is-today' : ''}${full ? ' is-full' : ''}">
      <title>${esc(item.label)}</title>
      <rect class="st-bar-track" x="${x}" y="${baseY - maxH}" width="${barW}" height="${maxH}" rx="12"/>
      ${fillH > 0 ? `<rect class="st-bar-fill" x="${x}" y="${y}" width="${barW}" height="${fillH}" rx="12"/>` : ''}
      <text class="st-bar-label" x="${x + barW / 2}" y="${baseY + 18}" text-anchor="middle">${item.dayName}</text>
    </g>`;
  }).join('');

  return `<div class="st-bars-wrap">
    <div class="st-bars-head"><span>Visão diária</span><small>Conclusão por dia</small></div>
    <svg class="st-bars-svg" viewBox="0 0 ${totalW} ${baseY + 26}" role="img" aria-label="Gráfico de conclusão diária da semana">
      <defs>
        <linearGradient id="st-bar-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3fa6f7"/>
          <stop offset="55%" stop-color="#4e7af6"/>
          <stop offset="100%" stop-color="#8b6ef6"/>
        </linearGradient>
        <linearGradient id="st-bar-full" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2f7cf6"/>
          <stop offset="100%" stop-color="#a27cf9"/>
        </linearGradient>
      </defs>
      ${rects}
    </svg>
  </div>`;
}

function studioWeek(period, switcher, expanded, comparing) {
  const startDay = typeof weekStartDay === 'function' ? weekStartDay() : 1;
  const report = Retiro.weekReport(data, period, today, true);
  const previous = Retiro.weekReport(data, Retiro.historyPeriod(period.previous, 'week', startDay), today);
  const perfect = report.perfect.filter(Boolean).length;
  const delta = report.percent === null || previous.percent === null ? null : report.percent - previous.percent;
  const deltaPill = delta === null
    ? ''
    : `<span class="st-delta" data-down="${delta < 0}" aria-label="Diferença de ${delta} pontos percentuais vs semana anterior">${delta > 0 ? '+' : ''}${delta} p.p.</span>`;
  const canCompare = report.eligible + previous.eligible > 0;

  return `<section class="mw st-week">
    ${weekHeader(period, switcher)}
    <div class="st-week-hero st-clay">
      <div class="st-week-top">
        <div class="st-week-ring-badge">${weekRing(report)}</div>
        <div class="st-week-copy">
          <h2>Resumo da semana</h2>
          <p><strong>${report.done} de ${report.eligible}</strong> metas concluídas</p>
          <small>${perfect} ${perfect === 1 ? 'dia completo' : 'dias completos'}${previous.eligible ? ` · Anterior: ${previous.percent}%` : ''}</small>
        </div>
        ${deltaPill}
      </div>
      ${report.rows.length ? studioDailyBars(report) : ''}
      <button class="st-compare-btn" type="button" data-act="compareWeeks" aria-expanded="${comparing && canCompare}" ${canCompare ? '' : 'disabled'}>${icon('chart')}${comparing ? 'Fechar comparação' : 'Comparar com semana anterior'}</button>
      ${comparing && canCompare ? orbitComparison(report, previous) : ''}
    </div>
    ${weekRows(report, expanded, 'Hábitos da semana', true)}
  </section>`;
}
