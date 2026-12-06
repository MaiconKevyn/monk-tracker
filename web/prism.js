'use strict';

function prismHabit(h) {
  const mode = Retiro.entryMode(h);
  const measured = mode === 'dose' || mode === 'count';
  const done = h.total >= h.goal;
  const pct = Math.min(100, Math.round(100 * h.total / h.goal));
  const action = mode === 'dose' ? 'dose' : measured ? 'log' : 'toggle';
  const glyph = symbol(h);
  const amount = mode === 'dose' ? number(h.doseMl ?? 500) + ' ml' : '1 ' + h.unit;
  const desc = measured ? number(h.total) + ' / ' + number(h.goal) + ' ' + esc(h.unit) :
    done ? 'Concluído' : detail(h);
  const changeButton = (minus) => `<button type="button" data-act="${minus ? 'prismLess' : mode === 'dose' ? 'dose' : 'prismMore'}:${h.id}" aria-label="${minus ? 'Subtrair' : 'Adicionar'} ${esc(amount)} · ${esc(h.name)}" ${minus && !h.total ? 'disabled' : ''}>${minus ? '−' : '+'}</button>`;
  const center = done ? icon('check') : measured ? pct + '%' : '';
  return `<article class="pr-habit" data-habit="${h.id}" data-cat="${glyph}" data-done="${done}">
    <button type="button" class="pr-main" data-act="${action}:${h.id}" ${!measured ? 'aria-pressed="' + done + '"' : ''}>
    <span class="pr-glyph symbol">${icon(glyph)}</span><span class="pr-copy"><strong>${esc(h.name)}</strong><small>${desc}</small></span>
    <span class="pr-ring${measured ? ' measured' : ''}" aria-hidden="true"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle class="pr-arc" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="${pct} 100"/></svg><b>${center}</b></span></button>
    ${measured ? '<div class="pr-step">' + changeButton(true) + changeButton(false) + '</div>' : ''}</article>`;
}

function prismDiary(list, ch) {
  const grid = localStorage.getItem('monk.prismLayout') === 'grid';
  const current = selected === today;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const viewButton = (id, label, glyph, active) => `<button type="button" data-act="prismLayout:${id}" aria-label="${label}" aria-pressed="${active}" title="${label}">${icon(glyph)}</button>`;
  return `<section class="pr-diary">
    <header class="pr-head"><div><small>${current ? greeting : shortDate(selected)}</small><h1 tabindex="-1">Meu diário</h1></div>
    <div class="pr-views">${viewButton('list','Lista','habits',!grid)}${viewButton('grid','Grade','widget',grid)}<button type="button" data-act="toggleCalendar" aria-label="Calendário" title="Calendário" aria-expanded="${calendarOpen}">${icon('calendar')}</button></div></header>
    <div class="pr-chips">${btn('focus','Desafio','secondary','crown')}${Retiro.routine(data,today).length ? btn('routine','Rotina','secondary','journal') : ''}${current && list.length ? btn('voice','Falar','secondary','mic') : ''}${!current ? btn('day:'+today,'Hoje','secondary','calendar') : ''}</div>
    ${calendarOpen ? week() : ''}
    ${ch.active && current ? MonkChallenge.render(data,today,{style:'prism',calendarOpen}) : ''}
    <div class="pr-agenda"><h2>${current ? 'Hábitos de hoje' : fmt(selected,{weekday:'long',day:'numeric',month:'short'})}</h2>
    <span>${list.filter(h=>h.total>=h.goal).length}/${list.length}</span>${current ? iconBtn('pick','Adicionar hábito','plus') : ''}</div>
    ${list.length ? '<div class="pr-list' + (grid ? ' is-grid' : '') + '">' + list.map(prismHabit).join('') + '</div>' : '<p class="empty">' + (Retiro.routine(data,selected).length ? 'Dia de descanso programado.' : 'Nenhum hábito para este dia.') + '</p>'}
    ${list.some(correctable) ? btn('totals','Corrigir total','text-button','pen') : ''}</section>`;
}

function prismWeek(period, switcher, expanded) {
  const report = Retiro.weekReport(data, period, today, true);
  const perfect = report.perfect.filter(Boolean).length;
  return `<section class="mw pr-week">${weekHeader(period,switcher)}
    <div class="pr-summary">${weekRing(report)}<div><b>${report.done} de ${report.eligible} metas</b><small>${perfect} ${perfect === 1 ? 'dia completo' : 'dias completos'}</small></div></div>
    ${weekRows(report,expanded,'Hábitos da semana',true)}</section>`;
}
