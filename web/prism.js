'use strict';

function prismHabit(h) {
  const mode = Retiro.entryMode(h);
  const measured = mode === 'dose' || mode === 'count';
  const done = h.total >= h.goal;
  const pct = Math.min(100, Math.round(100 * h.total / h.goal));
  const action = mode === 'dose' ? 'dose' : measured ? 'log' : 'toggle';
  const glyph = symbol(h);
  const amount = mode === 'dose' ? number(h.doseMl ?? 500) + ' ml' : '1 ' + h.unit;
  const desc = mode === 'dose' ? 'Meta de ' + number(h.goal) + ' ' + esc(h.unit) : measured ? number(h.total) + ' / ' + number(h.goal) + ' ' + esc(h.unit) :
    done && !h.trackingOnly ? 'Concluído' : detail(h);
  const changeButton = (minus) => `<button type="button" data-act="${minus ? 'prismLess' : mode === 'dose' ? 'dose' : 'prismMore'}:${h.id}" aria-label="${minus ? 'Subtrair' : 'Adicionar'} ${esc(amount)} · ${esc(h.name)}" ${minus && !h.total ? 'disabled' : ''}>${minus ? '−' : '+'}</button>`;
  const center = done ? icon('check') : measured ? pct + '%' : '';
  return `<article class="pr-habit" data-habit="${h.id}" ${appearanceAttributes(h, glyph)} data-done="${done}">
    <button type="button" class="pr-main" data-act="${action}:${h.id}" ${mode === 'dose' ? 'aria-label="Adicionar ' + esc(amount) + ' · ' + esc(h.name) + ' · ' + desc + '"' : ''} ${!measured ? 'aria-pressed="' + done + '"' : ''}>
    <span class="pr-glyph symbol" data-reorder-handle title="Arraste para reordenar ou segure e arraste à direita para editar">${typeof habitGlyph === 'function' ? habitGlyph(h) : icon(glyph)}</span><span class="pr-copy"><strong>${esc(h.name)}</strong>${habitSubtitle(h,desc)}</span>
    <span class="pr-ring${measured ? ' measured' : ''}" aria-hidden="true"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle class="pr-arc" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="${pct} 100"/></svg><b>${center}</b></span></button>
    ${measured ? '<div class="pr-step">' + doseTotalButton(h) + changeButton(true) + changeButton(false) + '</div>' : ''}</article>`;
}

function prismDiary(list) {
  const layout = typeof diaryLayout === 'function' ? diaryLayout() : (localStorage.getItem('monk.prismLayout') || 'list');
  const current = selected === today;
  const goals = Retiro.goalProgress(list);
  const {fullGreeting, mantra} = typeof spaceGreeting === 'function'
    ? spaceGreeting()
    : {fullGreeting: new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite', mantra: ''};
  const views = typeof layoutButtons === 'function'
    ? layoutButtons('prismLayout', layout)
    : `<button type="button" data-act="prismLayout:list" aria-label="Lista" aria-pressed="${layout === 'list'}" title="Lista">${icon('habits')}</button><button type="button" data-act="prismLayout:grid" aria-label="Grade" aria-pressed="${layout === 'grid'}" title="Grade">${icon('widget')}</button>`;
  const body = list.length
    ? (typeof renderHabitCollection === 'function' ? renderHabitCollection(list, prismHabit, 'pr-list', layout) : '<div class="pr-list' + (layout === 'grid' ? ' is-grid' : '') + '">' + list.map(prismHabit).join('') + '</div>')
    : '<p class="empty">' + (Retiro.routine(data,selected).length ? 'Dia de descanso programado.' : 'Nenhum hábito para este dia.') + '</p>';
  return `<section class="pr-diary">
    <header class="pr-head"><div><small>${current ? esc(fullGreeting) : shortDate(selected)}</small><h1 tabindex="-1">Meu diário</h1>${current && mantra ? `<p class="space-mantra">${esc(mantra)}</p>` : ''}</div>
    <div class="pr-views">${views}<button type="button" data-act="toggleCalendar" aria-label="Calendário" title="Calendário" aria-expanded="${calendarOpen}"${calendarOpen ? ' aria-controls="diary-week"' : ''}>${icon('calendar')}</button></div></header>
    <div class="pr-chips">${Retiro.routine(data,today).length || Retiro.archived(data,today).length ? btn('routine','Rotina','secondary','journal') : ''}${current && list.length ? btn('voice','Falar','secondary','mic') : ''}${!current && !calendarOpen ? btn('day:'+today,'Hoje','secondary','calendar') : ''}</div>
    ${calendarOpen ? diaryWeekStrip('pr') : ''}
    <div class="pr-agenda"><h2>${current ? 'Hábitos de hoje' : fmt(selected,{weekday:'long',day:'numeric',month:'short'})}</h2>
    <span>${goals.total ? goals.done + '/' + goals.total : 'Sem metas'}</span>${current ? iconBtn('pick','Adicionar hábito','plus') : ''}</div>
    ${typeof periodFilterBar === 'function' ? periodFilterBar(list) : ''}
    ${body}
    ${list.some(correctable) ? btn('totals','Corrigir total','text-button','pen') : ''}</section>`;
}

function prismWeek(period, switcher, expanded, comparing) {
  const {report,previous} = comparableWeeks(period,weekStartDay());
  const perfect = report.perfect.filter(Boolean).length;
  return `<section class="mw pr-week">${weekHeader(period,switcher)}
    <div class="pr-summary">${weekRing(report)}<div><b>${report.done} de ${report.eligible} metas diárias</b><small>${perfect} ${perfect === 1 ? 'dia completo' : 'dias completos'}</small></div></div>
    ${comparisonControl(report,previous,comparing,'pr')}
    ${weekRows(report,expanded,'Hábitos da semana',true)}</section>`;
}
