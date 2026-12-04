(function (root) {
  'use strict';

  const model = typeof module !== 'undefined' ? require('./model.js') : root.Retiro;
  const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const PRESETS = [
    {days: 7, name: '7 Dias Modo Monge', tag: 'Semana Monge'},
    {days: 10, name: '10 Dias Modo Monge', tag: 'Fronteira'},
    {days: 21, name: '21 Dias Modo Monge', tag: 'Transformação'},
    {days: 30, name: '30 Dias Modo Monge', tag: 'Imersão Total'}
  ];

  // Reusable multi-layered SVG flame icon (100% CSP-safe: SVG attrs + CSS classes only)
  function svgFlame(cx, cy, scale, lit = true) {
    const s = Math.max(0.35, scale);
    const outer = lit ? '#ff5722' : '#4a5568';
    const mid = lit ? '#ff9800' : '#64748b';
    const core = lit ? '#fff3b0' : '#94a3b8';
    return `<g class="ch-flame-svg${lit ? ' is-lit' : ''}" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) scale(${s.toFixed(2)})">
      ${lit ? '<circle cx="0" cy="-10" r="14" class="ch-flame-halo" fill="#ff7b29" opacity="0.28"/>' : ''}
      <path class="ch-flame-outer" d="M0,-26 C7,-17 12,-10 11,-2 C10,5 5,8 0,8 C-5,8 -10,5 -11,-2 C-12,-10 -5,-16 -2,-22 C-1,-18 1,-18 0,-26 Z" fill="${outer}"/>
      <path class="ch-flame-mid" d="M0,-19 C5,-12 8,-7 7,-1 C6,4 3,6 0,6 C-3,6 -6,4 -7,-1 C-8,-6 -3,-11 -1,-16 C0,-13 1,-14 0,-19 Z" fill="${mid}"/>
      <path class="ch-flame-core" d="M0,-10 C3,-6 4,-3 3,1 C2,3 1,4 0,4 C-1,4 -2,3 -3,1 C-4,-3 -2,-6 0,-10 Z" fill="${core}"/>
    </g>`;
  }

  function svgCrown(cx, cy, lit) {
    const stroke = lit ? '#ffd166' : '#8b95a5';
    const fill = lit ? '#ffbd4a' : 'none';
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)})">
      <path d="M-9,5 L-11,-5 L-5,0 L0,-7 L5,0 L11,-5 L9,5 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
      <line x1="-8" y1="8" x2="8" y2="8" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>
    </g>`;
  }

  function statusBanner(ch) {
    if (ch.broken) {
      return `Chama apagada no Dia ${ch.failedOnDay} · você manteve ${ch.streakBeforeBreak} ${ch.streakBeforeBreak === 1 ? 'dia' : 'dias'}. Reacenda do Dia 1!`;
    }
    if (ch.phase === 'upcoming') {
      return `Começa em breve · prepare sua rotina para ${ch.totalDays} dias de foco`;
    }
    if (ch.phase === 'conquered' || (ch.conqueredDays >= ch.totalDays && ch.totalDays > 0)) {
      return `Fronteira conquistada! Todos os ${ch.totalDays} dias foram concluídos!`;
    }
    if (ch.phase === 'finished') {
      return `Desafio encerrado · ${ch.conqueredDays} de ${ch.totalDays} dias conquistados`;
    }
    if (ch.todayTotalCount === 0) {
      return `Adicione ao menos 1 hábito abaixo para começar a acender o Dia ${ch.currentDay || 1}`;
    }
    if (ch.todayDone) {
      return `Dia ${ch.currentDay} aceso! Chama no nível ${ch.flameLabel} hoje`;
    }
    const n = ch.todayRemainingHabits;
    return `Complete mais ${n} ${n === 1 ? 'hábito' : 'hábitos'} hoje para acender o Dia ${ch.currentDay}`;
  }

  function actionFooter(ch) {
    const cls = ch.broken ? ' is-broken' : (ch.todayDone || ch.phase === 'conquered') ? ' is-done' : '';
    const emoji = ch.broken ? '💨' : ch.phase === 'conquered' ? '🏆' : '🔥';
    const extraBtn = ch.broken
      ? `<button type="button" class="ch-restart-btn" data-act="restartChallenge">Reacender do Dia 1</button>`
      : ch.phase === 'conquered' || ch.phase === 'finished'
        ? `<button type="button" class="ch-restart-btn" data-act="focus">Novo desafio</button>`
        : '';
    return `<div class="ch-callout${cls}"><span>${emoji} ${esc(statusBanner(ch))}</span>${extraBtn}</div>`;
  }

  function headerControls(opts) {
    const calOpen = Boolean(opts?.calendarOpen);
    return `<div class="ch-head-btns">
      <button type="button" class="ch-edit-btn" data-act="toggleCalendar" aria-pressed="${calOpen}" aria-label="Alternar calendário" title="Calendário">${calOpen ? 'Ocultar dias' : 'Calendário'}</button>
      <button type="button" class="ch-edit-btn" data-act="focus" aria-label="Editar desafio" title="Editar desafio">Editar</button>
    </div>`;
  }

  function buildSlots(ch, maxSlots) {
    if (ch.days.length <= maxSlots) {
      return ch.days.map(d => ({
        label: String(d.dayNumber),
        status: d.status,
        ratio: d.status === 'done' ? 1 : (d.status === 'partial' || d.status === 'today-partial') ? 0.5 : 0,
        isCurrent: d.dayNumber === ch.currentDay
      }));
    }
    const slots = [];
    for (let i = 0; i < maxSlots; i++) {
      const start = Math.floor(i * ch.days.length / maxSlots);
      const end = Math.max(start + 1, Math.floor((i + 1) * ch.days.length / maxSlots));
      const slice = ch.days.slice(start, end);
      const done = slice.filter(d => d.status === 'done').length;
      const isCurrent = slice.some(d => d.dayNumber === ch.currentDay);
      let status = 'future';
      if (done === slice.length) status = 'done';
      else if (done > 0 || slice.some(d => d.status === 'partial' || d.status === 'today-partial')) status = 'partial';
      else if (isCurrent) status = 'today';
      else if (slice.every(d => d.status === 'missed')) status = 'missed';
      slots.push({
        label: String(slice[slice.length - 1].dayNumber),
        status,
        ratio: done / slice.length,
        isCurrent
      });
    }
    return slots;
  }

  function renderLauncher(style) {
    const pills = PRESETS.map(p =>
      `<button type="button" class="ch-preset-btn" data-act="startChallenge:${p.days}">
        <strong>${p.days} dias</strong><small>${p.tag}</small>
      </button>`
    ).join('');
    return `<section class="challenge-card ch-empty ch-theme-${esc(style)}" aria-label="Iniciar desafio Modo Monge">
      <div class="ch-empty-head">
        <div>
          <p class="ch-eyebrow">EXPEDIÇÃO MODO MONGE</p>
          <h2>Desbrave uma nova fronteira</h2>
          <p class="ch-sub">Defina um prazo de foco total e alimente a chama todos os dias até a conquista.</p>
        </div>
        <span class="ch-empty-flame" aria-hidden="true">
          <svg viewBox="-20 -32 40 44" width="44" height="48">${svgFlame(0, 0, 1.05, true)}</svg>
        </span>
      </div>
      <div class="ch-preset-grid">${pills}</div>
      <div class="ch-empty-foot">
        <button type="button" class="text-button" data-act="focus">Personalizar datas, regra e pacto…</button>
      </div>
    </section>`;
  }

  // =========================================================================
  // PROPOSTA 3 (Monge Pixel): Fronteira Modo Monge + Foguinho Crescente Segmentado
  // =========================================================================
  function renderPixel(ch, opts) {
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    const svgW = 440;
    const svgH = 114;
    const padX = 12;
    const gap = 8;
    const slotW = (svgW - padX * 2 - gap * (count - 1)) / count;
    const baseY = 86;

    let litRank = 0;
    const totalLit = Math.max(1, slots.filter(s => s.status === 'done').length);

    const bars = slots.map((slot, idx) => {
      const x = padX + idx * (slotW + gap);
      const cx = x + slotW / 2;
      const isLast = idx === count - 1;
      const isDone = slot.status === 'done' && !ch.broken;
      const isToday = slot.isCurrent && !isDone;
      if (isDone) litRank++;

      const prog = isDone ? (litRank / Math.max(4, totalLit)) : 0;
      const flameH = isDone ? (20 + Math.round(52 * Math.min(1, 0.16 + prog * 0.84))) : 0;
      const topY = baseY - flameH;

      let visual = '';
      if (isDone) {
        const isTip = litRank === totalLit;
        const glowR = isTip ? 18 : 10;
        const wHalf = Math.min(slotW * 0.44, 7 + prog * 7);
        const midTop = topY + flameH * 0.24;
        const coreTop = topY + flameH * 0.54;
        visual = `
          <ellipse cx="${cx.toFixed(1)}" cy="${(baseY - flameH * 0.45).toFixed(1)}" rx="${glowR}" ry="${(flameH * 0.48).toFixed(1)}" fill="#ff7a22" opacity="${isTip ? '0.32' : '0.16'}" class="ch-flame-halo"/>
          <path class="ch-pillar-flame${isTip ? ' is-tip' : ''}" d="M${(cx - wHalf).toFixed(1)},${baseY} Q${(cx - wHalf * 1.15).toFixed(1)},${(baseY - flameH * 0.5).toFixed(1)} ${cx.toFixed(1)},${topY.toFixed(1)} Q${(cx + wHalf * 1.15).toFixed(1)},${(baseY - flameH * 0.5).toFixed(1)} ${(cx + wHalf).toFixed(1)},${baseY} Z" fill="url(#pxFlameOuter)"/>
          <path class="ch-pillar-mid" d="M${(cx - wHalf * 0.68).toFixed(1)},${baseY} Q${(cx - wHalf * 0.72).toFixed(1)},${(baseY - flameH * 0.36).toFixed(1)} ${cx.toFixed(1)},${midTop.toFixed(1)} Q${(cx + wHalf * 0.72).toFixed(1)},${(baseY - flameH * 0.36).toFixed(1)} ${(cx + wHalf * 0.68).toFixed(1)},${baseY} Z" fill="url(#pxFlameMid)"/>
          <path class="ch-pillar-core" d="M${(cx - wHalf * 0.36).toFixed(1)},${baseY} Q${cx.toFixed(1)},${coreTop.toFixed(1)} ${(cx + wHalf * 0.36).toFixed(1)},${baseY} Z" fill="#fff6c4"/>
          ${isTip ? `<g class="ch-sparks">
            <rect x="${(cx - 8).toFixed(1)}" y="${Math.max(4, topY - 9).toFixed(1)}" width="3" height="3" fill="#ffd166" class="ch-spark s1"/>
            <rect x="${(cx + 5).toFixed(1)}" y="${Math.max(2, topY - 14).toFixed(1)}" width="3" height="3" fill="#ff9f43" class="ch-spark s2"/>
            <rect x="${(cx - 1).toFixed(1)}" y="${Math.max(1, topY - 18).toFixed(1)}" width="2.5" height="2.5" fill="#fff4b8" class="ch-spark s3"/>
          </g>` : ''}
        `;
      } else {
        const slotH = 58;
        const y0 = baseY - slotH;
        const stroke = isLast ? '#f5b84c' : isToday ? '#ff9f43' : '#434966';
        const dash = isToday ? 'stroke-dasharray="4 3"' : '';
        visual = `
          <rect x="${(x + 2).toFixed(1)}" y="${y0}" width="${(slotW - 4).toFixed(1)}" height="${slotH}" rx="7" fill="${isToday ? '#2d2740' : '#1b1e33'}" stroke="${stroke}" stroke-width="${isLast || isToday ? '1.8' : '1.2'}" ${dash} class="${isToday ? 'ch-today-slot' : ''}"/>
          ${isLast ? svgCrown(cx, y0 + slotH / 2, ch.phase === 'conquered') : isToday ? `<circle cx="${cx.toFixed(1)}" cy="${(y0 + slotH / 2).toFixed(1)}" r="4" fill="#ff9f43" class="ch-pulse-dot"/>` : ''}
        `;
      }

      const labelCls = slot.isCurrent ? 'ch-day-num is-now' : isDone ? 'ch-day-num is-done' : 'ch-day-num';
      return `<g>${visual}<text x="${cx.toFixed(1)}" y="106" text-anchor="middle" class="${labelCls}">${slot.label}</text></g>`;
    }).join('');

    const daysLeftText = ch.remainingDays === 0 ? 'CONCLUÍDO' : ch.remainingDays === 1 ? 'ÚLTIMO DIA' : `${ch.remainingDays} DIAS RESTANTES`;

    return `<section class="challenge-card ch-pixel" aria-label="Desafio Modo Monge">
      <div class="ch-px-top">
        <p class="ch-eyebrow">DESAFIO EM ANDAMENTO</p>
        ${headerControls(opts)}
      </div>
      <h2 class="ch-px-title">${esc(ch.name)}</h2>
      <div class="ch-pills">
        <span class="ch-pill">DIA ${ch.currentDay}/${ch.totalDays}</span>
        <span class="ch-pill is-fire">🔥 NÍVEL ${Math.max(1, ch.flameLevel)}</span>
        <span class="ch-pill">${daysLeftText}</span>
      </div>
      <div class="ch-px-scene" aria-hidden="true">
        <img src="assets/frontier-pixel.jpg" alt="" width="482" height="220">
      </div>
      <div class="ch-px-gauge">
        <svg viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${ch.conqueredDays} de ${ch.totalDays} dias conquistados no desafio">
          <defs>
            <linearGradient id="pxFlameOuter" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stop-color="#ff4500"/>
              <stop offset="55%" stop-color="#ff7b1c"/>
              <stop offset="100%" stop-color="#ffd166"/>
            </linearGradient>
            <linearGradient id="pxFlameMid" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stop-color="#ff9800"/>
              <stop offset="100%" stop-color="#fff099"/>
            </linearGradient>
          </defs>
          ${bars}
        </svg>
      </div>
      ${actionFooter(ch)}
    </section>`;
  }

  // =========================================================================
  // PROPOSTA 2 (Kintsugi & Brisa): Mapa da Fronteira & Tochas da Jornada
  // =========================================================================
  function bezierPoint(t, p0, p1, p2, p3) {
    const u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    return [x, y];
  }

  function renderExpeditionMap(ch, style, opts) {
    const isBrisa = style === 'brisa';
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    const seg1 = [[84, 198], [275, 196], [280, 134], [156, 118]];
    const seg2 = [[156, 118], [108, 110], [238, 72], [388, 62]];

    function trailPoint(norm) {
      if (norm <= 0.52) return bezierPoint(norm / 0.52, ...seg1);
      return bezierPoint((norm - 0.52) / 0.48, ...seg2);
    }

    const pts = slots.map((_, i) => trailPoint(count === 1 ? 1 : i / (count - 1)));
    const litCount = ch.broken ? 0 : slots.filter(s => s.status === 'done').length;
    const activeIdx = Math.max(0, Math.min(count - 1, slots.findIndex(s => s.isCurrent)));
    const litUpTo = Math.max(litCount - 1, ch.todayDone ? activeIdx : litCount - 1);

    const samples = 44;
    const fullPts = [];
    for (let i = 0; i <= samples; i++) {
      const [x, y] = trailPoint(i / samples);
      fullPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const litRatio = count <= 1 ? (litCount > 0 ? 1 : 0) : Math.max(0, litUpTo) / (count - 1);
    const litSamples = Math.max(1, Math.round(samples * litRatio));
    const litPts = [];
    for (let i = 0; i <= litSamples; i++) {
      const [x, y] = trailPoint(i / samples);
      litPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const nodes = slots.map((slot, i) => {
      const [x, y] = pts[i];
      const isDone = slot.status === 'done' && !ch.broken;
      const isCurrent = slot.isCurrent;
      if (isCurrent) {
        return `<g class="ch-map-node is-current">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="17" fill="${isBrisa ? '#eab308' : '#ff8c2b'}" opacity="0.24" class="ch-flame-halo"/>
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10.5" fill="${isBrisa ? '#243a29' : '#1c1814'}" stroke="${isBrisa ? '#e2f0d9' : '#f3c669'}" stroke-width="2"/>
          <circle cx="${x.toFixed(1)}" cy="${(y - 2).toFixed(1)}" r="3" fill="${isBrisa ? '#c7e3bc' : '#f7da88'}"/>
          <path d="M${(x - 5).toFixed(1)},${(y + 6).toFixed(1)} Q${x.toFixed(1)},${(y + 1).toFixed(1)} ${(x + 5).toFixed(1)},${(y + 6).toFixed(1)}" fill="none" stroke="${isBrisa ? '#c7e3bc' : '#f7da88'}" stroke-width="1.6" stroke-linecap="round"/>
          ${svgFlame(x, y - 13, isDone ? 0.82 : 0.62, !ch.broken)}
          <text x="${x.toFixed(1)}" y="${(y + 22).toFixed(1)}" text-anchor="middle" class="ch-map-label is-now">${slot.label}</text>
        </g>`;
      }
      if (isDone) {
        return `<g class="ch-map-node is-done">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${isBrisa ? '#f5d47a' : '#f3c669'}"/>
          ${svgFlame(x, y - 6, 0.48, true)}
        </g>`;
      }
      const labelY = i === count - 1 ? y + 17 : y - 10;
      return `<g class="ch-map-node is-future">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${isBrisa ? '#4e6957' : '#3a352f'}" stroke="${isBrisa ? '#95b29c' : '#6c6356'}" stroke-width="1.2"/>
        <text x="${x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="ch-map-label">${slot.label}</text>
      </g>`;
    }).join('');

    const barPct = Math.max(0, Math.min(100, ch.percent));
    const barTrackW = 360;
    const barFillW = Math.max(barPct > 0 ? 18 : 0, Math.round(barTrackW * barPct / 100));
    const flameTipX = 32 + barFillW;
    const flameScale = 0.55 + ch.flameLevel * 0.16;

    const summitGate = isBrisa
      ? `<g transform="translate(388,36)">
          <path d="M-14,16 L0,-8 L14,16" fill="none" stroke="#d8f0c8" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="0" cy="-12" r="5" fill="#f7da88" opacity="0.9"/>
        </g>`
      : `<g transform="translate(388,36)">
          <path d="M-18,-8 Q0,-13 18,-8 M-14,-2 L14,-2 M-10,-8 L-10,16 M10,-8 L10,16" fill="none" stroke="#f3c669" stroke-width="2.4" stroke-linecap="round"/>
        </g>`;

    const skyGrad = isBrisa ? ['#1c2e24', '#2a4233'] : ['#181614', '#25211c'];
    const mtnFar = isBrisa ? '#273e30' : '#24201b';
    const mtnMid = isBrisa ? '#1f3327' : '#1b1815';
    const mtnNear = isBrisa ? '#16251c' : '#141210';
    const ridgeLine = isBrisa ? '#6e967a' : '#8c7244';
    const trailGlow = isBrisa ? '#e9c86b' : '#f0be5b';

    return `<section class="challenge-card ch-map ch-map-${esc(style)}" aria-label="Mapa do Desafio Modo Monge">
      <div class="ch-map-head">
        <div>
          <p class="ch-eyebrow">DESAFIO ATIVO</p>
          <h2 class="ch-map-title">${esc(ch.name)}</h2>
        </div>
        <div class="ch-map-actions">
          <span class="ch-streak-chip">🔥 ${ch.conqueredDays}/${ch.totalDays}</span>
          ${headerControls(opts)}
        </div>
      </div>

      <div class="ch-map-stage">
        <svg viewBox="0 0 460 220" role="img" aria-label="Trilha de montanha do dia 1 ao dia ${ch.totalDays}, ${ch.conqueredDays} dias acesos">
          <defs>
            <linearGradient id="mapSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${skyGrad[0]}"/>
              <stop offset="100%" stop-color="${skyGrad[1]}"/>
            </linearGradient>
            <linearGradient id="mapTrailGlow" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stop-color="#d4942a"/>
              <stop offset="65%" stop-color="${trailGlow}"/>
              <stop offset="100%" stop-color="#fff0b8"/>
            </linearGradient>
          </defs>
          <rect width="460" height="220" fill="url(#mapSky)"/>
          <path d="M0,135 L68,78 L138,118 L225,58 L308,95 L388,48 L460,82 L460,220 L0,220 Z" fill="${mtnFar}"/>
          <path d="M0,156 L92,102 L176,144 L268,94 L352,126 L460,96 L460,220 L0,220 Z" fill="${mtnMid}"/>
          <path d="M0,185 L112,148 L210,178 L335,136 L460,165 L460,220 L0,220 Z" fill="${mtnNear}"/>
          <path d="M0,156 L92,102 L176,144 M268,94 L388,48 L460,82" fill="none" stroke="${ridgeLine}" stroke-width="0.9" opacity="0.45"/>
          <g transform="translate(362,184)" opacity="0.8">
            <path d="M-16,12 L0,-10 L16,12 Z" fill="${mtnNear}" stroke="${trailGlow}" stroke-width="1.3"/>
            <path d="M-4,12 L0,1 L4,12" fill="none" stroke="${trailGlow}" stroke-width="1.1"/>
          </g>
          <text x="388" y="21" text-anchor="middle" class="ch-summit-label">Dia ${ch.totalDays} · Cume</text>
          ${summitGate}
          <polyline points="${fullPts.join(' ')}" fill="none" stroke="${isBrisa ? '#81a48b' : '#7a7062'}" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 6" opacity="0.42"/>
          ${litCount > 0 ? `<polyline points="${litPts.join(' ')}" fill="none" stroke="url(#mapTrailGlow)" stroke-width="6.5" stroke-linecap="round" opacity="0.95"/>` : ''}
          ${nodes}
        </svg>
      </div>

      <div class="ch-map-meter">
        <div class="ch-meter-head">
          <strong>Chama do Desafio</strong>
          <span>${esc(ch.flameLabel)} · ${ch.percent}%</span>
        </div>
        <svg viewBox="0 0 424 42" class="ch-flame-bar-svg" aria-hidden="true">
          <defs>
            <linearGradient id="mapBarGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#c98925"/>
              <stop offset="65%" stop-color="#f0b649"/>
              <stop offset="100%" stop-color="#ff6b2b"/>
            </linearGradient>
          </defs>
          <circle cx="14" cy="24" r="3.5" fill="#f3c669" opacity="0.85"/>
          <rect x="32" y="18" width="${barTrackW}" height="12" rx="6" fill="rgba(255,255,255,0.1)" stroke="rgba(243,198,105,0.32)" stroke-width="1"/>
          ${barFillW > 0 ? `<rect x="32" y="18" width="${barFillW}" height="12" rx="6" fill="url(#mapBarGrad)"/>` : ''}
          ${svgFlame(flameTipX, 24, flameScale, !ch.broken && (ch.conqueredDays > 0 || ch.todayDoneCount > 0))}
        </svg>
      </div>
      ${actionFooter(ch)}
    </section>`;
  }

  // =========================================================================
  // PROPOSTA 1 (Aurora & Órbita): Trilha da Fronteira & Chama Contínua com Bandeiras
  // =========================================================================
  function renderFrontierTrail(ch, style, opts) {
    const isOrbit = style === 'orbit';
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    const svgW = 440;
    const trackX = 24;
    const trackW = 392;
    const trackY = 66;
    const trackH = 18;

    const progressRatio = ch.broken ? 0 : Math.max(0, Math.min(1, ch.conqueredDays / ch.totalDays));
    const fillW = Math.max(progressRatio > 0 ? 22 : 0, Math.round(trackW * progressRatio));
    const tipX = trackX + fillW;
    const flameScale = 0.62 + ch.flameLevel * 0.20;

    const milestones = [
      {ratio: 0.30, label: ''},
      {ratio: 0.70, label: ''},
      {ratio: 1.0, label: 'CONQUISTA'}
    ];
    const flagEls = milestones.map(m => {
      const fx = trackX + trackW * m.ratio;
      const reached = progressRatio >= m.ratio;
      const color = reached ? (isOrbit ? '#7dd3fc' : '#56f0c8') : '#6e7e99';
      return `<g class="ch-flag${reached ? ' is-reached' : ''}">
        <line x1="${fx.toFixed(1)}" y1="${trackY - 2}" x2="${fx.toFixed(1)}" y2="${trackY - 26}" stroke="${color}" stroke-width="1.8"/>
        <path d="M${fx.toFixed(1)},${trackY - 26} L${(fx + 14).toFixed(1)},${trackY - 21} L${fx.toFixed(1)},${trackY - 15} Z" fill="${color}"/>
        ${m.label ? `<rect x="${(fx - 48).toFixed(1)}" y="14" width="66" height="18" rx="9" fill="${reached ? 'rgba(86,240,200,0.2)' : 'rgba(255,255,255,0.08)'}" stroke="${color}" stroke-width="0.9"/>
          <text x="${(fx - 15).toFixed(1)}" y="26" text-anchor="middle" class="ch-conquista-txt">${m.label}</text>` : ''}
      </g>`;
    }).join('');

    const ticks = slots.map((slot, i) => {
      const tx = trackX + (count === 1 ? trackW : (i / (count - 1)) * trackW);
      const cls = slot.isCurrent ? 'ch-day-num is-now' : slot.status === 'done' ? 'ch-day-num is-done' : 'ch-day-num';
      return `<text x="${tx.toFixed(1)}" y="106" text-anchor="middle" class="${cls}">${slot.label}</text>`;
    }).join('');

    let wavePath = '';
    if (fillW > 24) {
      const steps = Math.max(3, Math.floor(fillW / 32));
      const segW = fillW / steps;
      let d = `M${trackX + 6},${trackY + 2}`;
      for (let i = 0; i < steps; i++) {
        const x1 = trackX + 6 + i * segW + segW * 0.5;
        const x2 = trackX + 6 + (i + 1) * segW;
        const peak = trackY - (i % 2 === 0 ? 7 : 5);
        d += ` Q${x1.toFixed(1)},${peak} ${Math.min(tipX - 4, x2).toFixed(1)},${trackY + 2}`;
      }
      d += ` L${Math.min(tipX - 4, trackX + fillW)},${trackY + 8} L${trackX + 6},${trackY + 8} Z`;
      wavePath = `<path d="${d}" fill="url(#trailGrad)" opacity="0.65" class="ch-flame-wave"/>`;
    }

    const subtitle = ch.remainingDays === 0
      ? `Concluído · ${ch.conqueredDays} de ${ch.totalDays} dias`
      : `Fronteira em andamento · ${ch.remainingDays === 1 ? 'Falta 1 dia' : `Faltam ${ch.remainingDays} dias`}`;

    return `<section class="challenge-card ch-trail ch-trail-${esc(style)}" aria-label="Trilha do Desafio Modo Monge">
      <div class="ch-trail-head">
        <div>
          <p class="ch-eyebrow">DESAFIO MODO MONGE</p>
          <h2 class="ch-trail-title">${esc(ch.name)}</h2>
          <p class="ch-trail-sub">${esc(subtitle)}</p>
        </div>
        <div class="ch-trail-right">
          <span class="ch-day-badge">DIA ${ch.currentDay} DE ${ch.totalDays}</span>
          ${headerControls(opts)}
        </div>
      </div>

      <div class="ch-trail-stage">
        <svg viewBox="0 0 ${svgW} 116" role="img" aria-label="Barra de progresso de fogo: ${ch.conqueredDays} de ${ch.totalDays} dias concluídos">
          <defs>
            <linearGradient id="trailGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#ff6b2b"/>
              <stop offset="52%" stop-color="#ffb84d"/>
              <stop offset="100%" stop-color="${isOrbit ? '#7dd3fc' : '#56f0c8'}"/>
            </linearGradient>
          </defs>
          ${flagEls}
          <rect x="${trackX}" y="${trackY}" width="${trackW}" height="${trackH}" rx="9" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
          ${wavePath}
          ${fillW > 0 ? `<rect x="${trackX}" y="${trackY}" width="${fillW}" height="${trackH}" rx="9" fill="url(#trailGrad)"/>` : ''}
          ${fillW > 0 ? `<g class="ch-sparks">
            <circle cx="${Math.max(trackX + 12, tipX - 38).toFixed(1)}" cy="${trackY - 12}" r="2" fill="#ffb84d" class="ch-spark s1"/>
            <circle cx="${Math.max(trackX + 20, tipX - 18).toFixed(1)}" cy="${trackY - 18}" r="1.8" fill="#ff7b29" class="ch-spark s2"/>
            <circle cx="${Math.min(trackX + trackW - 8, tipX + 8).toFixed(1)}" cy="${trackY - 14}" r="1.6" fill="#fff2a8" class="ch-spark s3"/>
          </g>` : ''}
          ${svgFlame(Math.max(trackX + 14, tipX), trackY + 6, flameScale, !ch.broken && (ch.conqueredDays > 0 || ch.todayDoneCount > 0))}
          ${ticks}
        </svg>
      </div>

      ${actionFooter(ch)}
    </section>`;
  }

  function render(data, today, optsOrStyle) {
    const ch = model.challengeProgress(data, today);
    const opts = typeof optsOrStyle === 'object' && optsOrStyle ? optsOrStyle : {};
    const activeStyle = typeof optsOrStyle === 'string' ? optsOrStyle : (opts.style || (typeof document !== 'undefined' ? document.documentElement.dataset.style : '') || 'pixel');
    if (!ch.active) return renderLauncher(activeStyle);
    if (activeStyle === 'pixel') return renderPixel(ch, opts);
    if (activeStyle === 'kintsugi' || activeStyle === 'brisa') return renderExpeditionMap(ch, activeStyle, opts);
    return renderFrontierTrail(ch, activeStyle, opts);
  }

  const api = {render, PRESETS};
  root.MonkChallenge = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
