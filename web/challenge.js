(function (root) {
  'use strict';

  const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const PRESETS = [
    {days: 7, name: '7 Dias Modo Monge', tag: 'Semana Monge'},
    {days: 10, name: '10 Dias Modo Monge', tag: 'Fronteira Total'},
    {days: 14, name: '14 Dias Modo Monge', tag: 'Quinzena'},
    {days: 21, name: '21 Dias Modo Monge', tag: 'Transformação'},
    {days: 30, name: '30 Dias Modo Monge', tag: 'Imersão'}
  ];

  function shortDatePt(iso) {
    if (!iso) return '';
    return new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', {day: 'numeric', month: 'short'}).replace(' de ', ' ').replace('.', '');
  }

  function flameCrestSvg(isHead) {
    return `<svg class="ch-crest-svg${isHead ? ' is-head' : ''}" viewBox="0 0 36 44" aria-hidden="true">
      <path class="ch-crest-outer" d="M18 2C21 12 31 17 30 28C30 36 24.6 42 18 42C11.4 42 6 36 6 28C5 19 11 13 14 7C14.4 11.5 16.5 12 18 2Z"/>
      <path class="ch-crest-mid" d="M18 11C20.4 18 26 21.5 25.5 29C25 34.5 21.8 39 18 39C14.2 39 11 34.5 10.5 29C10 23 14 19 16 14.5C16.5 17.5 17.5 17.5 18 11Z"/>
      <path class="ch-crest-core" d="M18 22C19.6 26.5 22 29 21.6 33.5C21.2 36.8 19.8 38.5 18 38.5C16.2 38.5 14.8 36.8 14.4 33.5C14 29.5 16.4 26.5 18 22Z"/>
    </svg>`;
  }

  function horizonBackdropSvg(conquered) {
    const templeGlow = conquered ? '0.62' : '0.28';
    const templeColor = conquered ? '#ffe58f' : '#ffbd59';
    return `<svg class="ch-horizon-svg" viewBox="0 0 520 190" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="chTempleGlow" cx="88%" cy="28%" r="36%">
          <stop offset="0%" stop-color="${templeColor}" stop-opacity="${templeGlow}"/>
          <stop offset="100%" stop-color="${templeColor}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="chMist" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.36"/>
        </linearGradient>
      </defs>
      <rect width="520" height="190" fill="url(#chTempleGlow)"/>
      <circle cx="76" cy="30" r="1.2" fill="#ffd996" opacity="0.45"/>
      <circle cx="168" cy="22" r="1.4" fill="#ffd996" opacity="0.35"/>
      <circle cx="284" cy="28" r="1.1" fill="#ffd996" opacity="0.4"/>
      <circle cx="378" cy="19" r="1.5" fill="#ffe7ad" opacity="0.5"/>
      <path class="ch-mtn-far" d="M0,128 L58,86 L118,112 L196,64 L268,98 L354,54 L446,38 L520,66 L520,190 L0,190 Z"/>
      <path class="ch-mtn-mid" d="M0,148 L84,108 L162,138 L248,94 L334,124 L436,70 L520,96 L520,190 L0,190 Z"/>
      <path class="ch-mtn-near" d="M0,168 L112,140 L218,162 L338,128 L448,144 L520,126 L520,190 L0,190 Z"/>
      <g class="ch-temple-silhouette" transform="translate(446,38)">
        <path d="M-16,2 L16,2 M-13,2 L-13,-7 L13,-7 L13,2 M-19,-7 Q0,-15 19,-7 M-10,-7 L-10,-13 L10,-13 L10,-7 M-14,-13 Q0,-20 14,-13 M0,-20 L0,-24" fill="none" stroke="${templeColor}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="${conquered ? '0.98' : '0.72'}"/>
        <rect x="-3" y="-4" width="6" height="6" rx="1" fill="${templeColor}" opacity="${conquered ? '1' : '0.78'}"/>
      </g>
      <rect width="520" height="190" fill="url(#chMist)"/>
    </svg>`;
  }

  function buildDisplayColumns(ch) {
    const days = ch.days;
    if (days.length <= 21) {
      return days.map(d => ({
        key: d.date,
        date: d.date,
        dayNumber: d.dayNumber,
        label: days.length <= 12 ? ('D' + d.dayNumber) : String(d.dayNumber),
        showLabel: days.length <= 14 || d.dayNumber === 1 || d.dayNumber === days.length || d.dayNumber === ch.currentDay || d.dayNumber % 5 === 0,
        status: d.status,
        fuelPct: d.fuelPct,
        flameScale: d.flameScale,
        isFrontierHead: d.isFrontierHead,
        extinguished: d.extinguished,
        isToday: d.dayNumber === ch.currentDay && ch.phase !== 'upcoming' && ch.phase !== 'finished',
        isFinal: d.dayNumber === ch.totalDays
      }));
    }
    const maxCols = 12;
    const cols = [];
    let headAssigned = -1;
    for (let i = 0; i < maxCols; i++) {
      const s = Math.floor(i * days.length / maxCols);
      const e = Math.max(s + 1, Math.floor((i + 1) * days.length / maxCols));
      const slice = days.slice(s, e);
      const last = slice[slice.length - 1];
      const doneInSlice = slice.filter(x => x.status === 'done').length;
      const allSliceDone = doneInSlice === slice.length;
      const hasToday = slice.some(x => x.dayNumber === ch.currentDay);
      const maxScale = slice.reduce((m, x) => Math.max(m, x.flameScale), 0);
      let status = 'future';
      if (allSliceDone) status = 'done';
      else if (hasToday) status = doneInSlice > 0 || slice.some(x => x.fuelPct > 0) ? 'today-partial' : 'today';
      else if (doneInSlice > 0 || slice.some(x => x.status === 'partial')) status = 'partial';
      else if (slice.some(x => x.status === 'missed')) status = 'missed';

      if (!ch.broken && maxScale > 0) headAssigned = i;
      cols.push({
        key: last.date,
        date: slice.find(x => x.dayNumber === ch.currentDay)?.date || last.date,
        dayNumber: last.dayNumber,
        label: 'D' + last.dayNumber,
        showLabel: true,
        status,
        fuelPct: Math.round(slice.reduce((acc, x) => acc + x.fuelPct, 0) / slice.length),
        flameScale: ch.broken ? (slice.some(x => x.dayNumber < ch.failedOnDay && x.status === 'done') ? 18 : 0) : maxScale,
        isFrontierHead: false,
        extinguished: slice.some(x => x.extinguished),
        isToday: hasToday,
        isFinal: i === maxCols - 1
      });
    }
    if (headAssigned >= 0) cols[headAssigned].isFrontierHead = true;
    return cols;
  }

  function renderLauncher(style) {
    const pills = PRESETS.slice(0, 4).map(p =>
      `<button type="button" class="ch-preset-btn" data-act="startChallenge:${p.days}">
        <strong>${p.days} dias</strong><small>${esc(p.tag)}</small>
      </button>`
    ).join('');
    return `<section class="challenge-card ch-empty ch-theme-${esc(style)}" aria-label="Iniciar desafio Modo Monge">
      <div class="ch-empty-head">
        <div>
          <p class="ch-eyebrow">MODO MONGE · DESAFIO DE FOCO</p>
          <h2>Desbrave uma nova fronteira</h2>
          <p class="ch-sub">Defina uma timeline e veja sua chama crescer a cada dia com 100% dos hábitos batidos.</p>
        </div>
        <span class="ch-empty-flame" aria-hidden="true">${flameCrestSvg(true)}</span>
      </div>
      <div class="ch-preset-grid">${pills}</div>
      <div class="ch-empty-foot">
        <button type="button" class="ch-cta-btn" data-act="focus">${root.icon ? root.icon('flame') : ''} Configurar Pacto e Regra</button>
      </div>
    </section>`;
  }

  function renderActiveChallenge(ch, opts) {
    const {style, selected, today, calendarOpen} = opts;
    const cols = buildDisplayColumns(ch);
    const dense = cols.length > 12;
    const calIcon = root.icon ? root.icon('calendar') : '';
    const penIcon = root.icon ? root.icon('pen') : '';
    const lockIcon = root.icon ? root.icon('lock') : '';
    const crownIcon = root.icon ? root.icon('crown') : '';
    const templeIcon = root.icon ? root.icon('temple') : '';

    let eyebrow = `DESAFIO MODO MONGE · ${ch.rule === 'strict' ? 'MODO RAIZ' : 'TRAVESSIA'}`;
    if (ch.phase === 'conquered') eyebrow = 'FRONTEIRA CONQUISTADA · VITÓRIA';
    else if (ch.phase === 'broken') eyebrow = 'CHAMA APAGADA · MODO RAIZ';
    else if (ch.phase === 'upcoming') eyebrow = 'DESAFIO AGENDADO';
    else if (ch.phase === 'finished') eyebrow = 'CICLO ENCERRADO';

    let countdownLabel;
    if (ch.phase === 'conquered') countdownLabel = `${ch.totalDays} de ${ch.totalDays} dias conquistados`;
    else if (ch.phase === 'broken') countdownLabel = `Falha no Dia ${ch.failedOnDay} de ${ch.totalDays}`;
    else if (ch.phase === 'upcoming') countdownLabel = `Início ${shortDatePt(ch.start)} · ${ch.totalDays} dias`;
    else if (ch.phase === 'finished') countdownLabel = `${ch.effectiveConquered}/${ch.totalDays} dias acesos`;
    else {
      const rem = ch.remainingDays === 0 ? 'Hoje concluído!' : ch.remainingDays === 1 ? 'Resta 1 dia' : `Restam ${ch.remainingDays} dias`;
      countdownLabel = `Dia ${ch.currentDay} de ${ch.totalDays} · ${rem}`;
    }

    const calBtnText = selected !== today ? shortDatePt(selected) : 'Calendário';

    const colsHtml = cols.map(col => {
      const clickable = col.date <= today;
      const isSelected = col.date === selected;
      const isLit = col.flameScale > 0 && !ch.broken;
      const isSmolder = col.flameScale > 0 && ch.broken;
      const kindlingH = !isLit && col.isToday && !ch.broken ? Math.max(14, Math.round(col.fuelPct * 0.62)) : 0;
      const aria = `Dia ${col.dayNumber} (${shortDatePt(col.date)}) · ` + (
        isLit ? 'Conquistado com chama acesa'
          : col.isToday ? `Hoje (${col.fuelPct}% concluído)`
          : col.status === 'future' ? 'Fronteira futura'
          : 'Incompleto'
      );

      let inner = '';
      if (isLit) {
        inner = `<span class="ch-flame-pillar${col.isFrontierHead ? ' is-head' : ''}" style="--flame-h:${col.flameScale}%">
          ${flameCrestSvg(col.isFrontierHead)}
          ${col.isFrontierHead ? '<span class="ch-sparks" aria-hidden="true"><i class="s1"></i><i class="s2"></i><i class="s3"></i></span>' : ''}
        </span>`;
      } else if (isSmolder) {
        inner = `<span class="ch-flame-pillar is-smolder" style="--flame-h:18%"></span>`;
      } else if (kindlingH > 0) {
        inner = `<span class="ch-kindling" style="--fuel-h:${kindlingH}%"></span>`;
      } else if (col.isFinal) {
        inner = `<span class="ch-goal-glyph" aria-hidden="true">${templeIcon}</span>`;
      } else if (col.status === 'future' && !dense) {
        inner = `<span class="ch-lock-glyph" aria-hidden="true">${lockIcon}</span>`;
      } else if (col.extinguished && col.dayNumber === ch.failedOnDay) {
        inner = `<span class="ch-ash-dot" aria-hidden="true">×</span>`;
      }

      const summitBadge = col.isFinal
        ? `<span class="ch-summit-crown${ch.phase === 'conquered' ? ' is-won' : ''}" aria-hidden="true">${crownIcon}</span>`
        : '';

      const tag = clickable ? 'button' : 'div';
      const attrs = clickable
        ? `type="button" data-act="day:${col.date}" aria-pressed="${isSelected}" aria-label="${esc(aria)}" title="${esc(aria)}"`
        : `role="img" aria-label="${esc(aria)}" title="${esc(aria)}"`;

      return `<${tag} class="ch-col is-${col.status}${isLit ? ' is-lit' : ''}${col.isToday ? ' is-today' : ''}${col.isFinal ? ' is-final' : ''}${isSelected ? ' is-selected' : ''}" ${col.isFrontierHead ? 'data-frontier="head"' : ''} ${attrs}>
        ${summitBadge}
        <span class="ch-slot">${inner}</span>
        <small class="ch-col-label">${col.showLabel ? esc(col.label) : '·'}</small>
      </${tag}>`;
    }).join('');

    let bottomPanel;
    if (ch.phase === 'broken') {
      bottomPanel = `<div class="ch-status-panel is-broken">
        <p>💨 No <strong>Modo Raiz</strong>, o Dia ${ch.failedOnDay} terminou incompleto e apagou a chama. Reacenda do Dia 1 ou confira o registro daquele dia.</p>
        <div class="ch-panel-actions">
          <button type="button" class="ch-cta-btn" data-act="restartChallenge">🔥 Reacender do Dia 1</button>
          ${ch.failedDate ? `<button type="button" class="ch-ghost-btn" data-act="day:${ch.failedDate}">Ver Dia ${ch.failedOnDay}</button>` : ''}
        </div>
      </div>`;
    } else if (ch.phase === 'conquered') {
      bottomPanel = `<div class="ch-status-panel is-victory">
        <p>🏆 <strong>Fronteira Conquistada!</strong> Você completou todos os ${ch.totalDays} dias com 100% das metas e atingiu a Chama Mestre!</p>
        <div class="ch-panel-actions">
          <button type="button" class="ch-cta-btn" data-act="focus">Novo Desafio 🔥</button>
          <button type="button" class="ch-ghost-btn" data-act="endChallenge">Concluir e arquivar</button>
        </div>
      </div>`;
    } else if (ch.phase === 'finished') {
      bottomPanel = `<div class="ch-status-panel">
        <p>Jornada concluída com <strong>${ch.effectiveConquered} de ${ch.totalDays} dias acesos (${ch.percent}%)</strong>.</p>
        <div class="ch-panel-actions">
          <button type="button" class="ch-cta-btn" data-act="restartChallenge">Repetir Desafio 🔥</button>
          <button type="button" class="ch-ghost-btn" data-act="focus">Editar Pacto</button>
        </div>
      </div>`;
    } else {
      let fuelNote;
      if (ch.todayTotalCount === 0) {
        fuelNote = `Adicione ao menos 1 hábito ao pacto abaixo para acender o Dia ${ch.currentDay || 1}.`;
      } else if (ch.todayDone) {
        fuelNote = `🔥 Chama do Dia ${ch.currentDay} acesa! Fronteira em ${ch.percent}% — mantenha o foco amanhã.`;
      } else if (ch.todayRemainingHabits === 1) {
        fuelNote = `${ch.todayFuelPct}% do combustível de hoje — falta apenas 1 missão para avançar a chama!`;
      } else {
        fuelNote = `${ch.todayFuelPct}% do combustível de hoje — faltam ${ch.todayRemainingHabits} missões para avançar ao próximo marco.`;
      }

      bottomPanel = `<div class="ch-fuel-box${ch.todayDone ? ' is-ignited' : ''}">
        <div class="ch-fuel-head">
          <span>Pacto Inegociável de Hoje · <strong>${ch.todayDoneCount}/${ch.todayTotalCount}</strong></span>
          <b class="ch-fuel-pct">${ch.todayFuelPct}%</b>
        </div>
        <div class="ch-fuel-track" role="progressbar" aria-label="Combustível de hoje" aria-valuenow="${ch.todayFuelPct}" aria-valuemin="0" aria-valuemax="100">
          <span class="ch-fuel-fill" style="width:${ch.todayFuelPct}%"></span>
        </div>
        <p class="ch-fuel-note">${esc(fuelNote)}</p>
      </div>`;
    }

    const flameEmoji = ch.broken ? '💨' : ch.phase === 'conquered' ? '👑' : ch.frozen ? '❄️' : '🔥';

    return `<section class="challenge-card ch-hybrid ch-theme-${esc(style)} is-phase-${esc(ch.phase)}" data-flame-level="${ch.flameLevel}" aria-label="Desafio Modo Monge">
      ${horizonBackdropSvg(ch.phase === 'conquered')}
      <div class="ch-pixel-art" aria-hidden="true"></div>
      <div class="ch-content">
        <div class="ch-top">
          <span class="ch-eyebrow-wrap">
            <img class="ch-monk-avatar" src="assets/monkey.png" alt="" width="24" height="22">
            <span class="ch-eyebrow">${esc(eyebrow)}</span>
          </span>
          <div class="ch-tools">
            <button type="button" class="ch-tool-btn" data-act="toggleCalendar" aria-pressed="${Boolean(calendarOpen)}" aria-label="Alternar calendário">
              ${calIcon}<span>${esc(calBtnText)}</span>
            </button>
            <button type="button" class="ch-tool-btn" data-act="focus" aria-label="Configurar pacto do desafio">
              ${penIcon}<span>Pacto</span>
            </button>
          </div>
        </div>

        <div class="ch-headline">
          <h1 class="ch-hero-title" tabindex="-1">${esc(ch.name)}</h1>
          <div class="ch-pills">
            <span class="ch-pill is-countdown">${esc(countdownLabel)}</span>
            <span class="ch-pill is-flame" data-state="${esc(ch.flameState)}">${flameEmoji} Nível da Chama: <strong>${esc(ch.flameLabel)}</strong></span>
          </div>
        </div>

        <div class="ch-frontier-box${dense ? ' is-dense' : ''}" style="--ch-cols:${cols.length}">
          <div class="ch-columns">${colsHtml}</div>
          <div class="ch-rail-track" aria-hidden="true">
            <span class="ch-rail-fill" style="width:${ch.percent}%"></span>
          </div>
        </div>

        ${bottomPanel}
      </div>
    </section>`;
  }

  function render(data, today, opts = {}) {
    const ch = root.Retiro.challengeProgress(data, today);
    const style = typeof opts === 'string'
      ? opts
      : (opts.style || (typeof document !== 'undefined' && document.documentElement?.dataset?.style) || 'pixel');
    if (!ch.active) return renderLauncher(style);
    const normalizedOpts = typeof opts === 'string' ? {style: opts} : opts;
    return renderActiveChallenge(ch, {
      style,
      selected: normalizedOpts.selected || today,
      today,
      calendarOpen: Boolean(normalizedOpts.calendarOpen)
    });
  }

  root.MonkChallenge = {render, PRESETS};
})(globalThis);
