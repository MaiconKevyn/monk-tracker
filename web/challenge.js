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

  const CAL_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 11h18"/></svg>';

  // Reusable multi-layered organic SVG flame icon (100% CSP-safe: SVG attrs + CSS classes only)
  function svgFlame(cx, cy, scale, lit = true, extraCls = '') {
    const s = Math.max(0.35, scale);
    const outer = lit ? '#ff5722' : '#4a5568';
    const mid = lit ? '#ff9800' : '#64748b';
    const core = lit ? '#fff3b0' : '#94a3b8';
    return `<g class="ch-flame-svg${lit ? ' is-lit' : ''}${extraCls ? ' ' + extraCls : ''}" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) scale(${s.toFixed(2)})">
      ${lit ? '<circle cx="0" cy="-10" r="14" class="ch-flame-halo" fill="#ff7b29" opacity="0.28"/>' : ''}
      <path class="ch-flame-outer" d="M0,-27 C5,-20 10,-15 11,-6 C12,3 7,8 0,8 C-7,8 -12,3 -11,-5 C-10,-11 -6,-15 -5,-20 C-3,-16 -1,-17 0,-27 Z" fill="${outer}"/>
      <path class="ch-flame-mid" d="M0,-20 C4,-14 7,-9 7,-2 C7,3 4,6 0,6 C-4,6 -7,3 -7,-2 C-7,-8 -3,-12 -2,-16 C-1,-13 0,-14 0,-20 Z" fill="${mid}"/>
      <path class="ch-flame-core" d="M0,-11 C3,-7 4,-3 3,1 C2,3 1,4 0,4 C-1,4 -2,3 -3,1 C-4,-3 -2,-7 0,-11 Z" fill="${core}"/>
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

  function effectiveCount(ch) {
    return typeof ch.effectiveConquered === 'number' ? ch.effectiveConquered : (ch.broken ? 0 : ch.conqueredDays);
  }

  function statusBanner(ch) {
    const conquered = effectiveCount(ch);
    if (ch.broken) {
      return `Chama apagada no Dia ${ch.failedOnDay} · você manteve ${ch.streakBeforeBreak} ${ch.streakBeforeBreak === 1 ? 'dia' : 'dias'}. Reacenda do Dia 1!`;
    }
    if (ch.phase === 'upcoming') {
      return `Começa em breve · prepare sua rotina para ${ch.totalDays} dias de foco`;
    }
    if (ch.phase === 'conquered' || (conquered >= ch.totalDays && ch.totalDays > 0)) {
      return `Fronteira conquistada! Todos os ${ch.plannedDays} dias programados foram concluídos!`;
    }
    if (ch.phase === 'finished') {
      return `Desafio encerrado · ${conquered} de ${ch.plannedDays} dias conquistados`;
    }
    if (ch.days.some(d => d.dayNumber === ch.currentDay && d.status === 'rest')) {
      return 'Descanso programado · sua sequência está preservada';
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
      ? '<button type="button" class="ch-restart-btn" data-act="restartChallenge">Reacender do Dia 1</button>'
      : ch.phase === 'conquered' || ch.phase === 'finished'
        ? '<button type="button" class="ch-restart-btn" data-act="focus">Novo desafio</button>'
        : '';
    return `<div class="ch-callout${cls}"><span>${emoji} ${esc(statusBanner(ch))}</span>${extraBtn}</div>`;
  }

  // Compact single-row controls (icon-only calendar toggle + sleek edit pill)
  function headerControls(opts) {
    const calOpen = Boolean(opts?.calendarOpen);
    return `<div class="ch-head-btns">
      <button type="button" class="ch-edit-btn ch-cal-btn" data-act="toggleCalendar" aria-pressed="${calOpen}" aria-label="${calOpen ? 'Ocultar calendário' : 'Abrir calendário'}" title="${calOpen ? 'Ocultar calendário' : 'Calendário'}">${CAL_SVG}</button>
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
      const planned = slice.filter(d => d.status !== 'rest').length;
      if (!planned) status = 'rest';
      else if (done === planned) status = 'done';
      else if (done > 0 || slice.some(d => d.status === 'partial' || d.status === 'today-partial')) status = 'partial';
      else if (isCurrent) status = 'today';
      else if (slice.every(d => d.status === 'missed' || d.status === 'rest')) status = 'missed';
      slots.push({
        label: String(slice[slice.length - 1].dayNumber),
        status,
        ratio: planned ? done / planned : 0,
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

  // Organic multi-lick escalating flame silhouette for Monge Pixel (matches Mockup 3)
  function pixelFlameShape(cx, baseY, h, wHalf, isTip) {
    const topY = baseY - h;
    const lx = cx - wHalf;
    const rx = cx + wHalf;
    // Left tongue + main leaping peak + right tongue for lively organic silhouette
    const outerD = [
      `M${(cx - wHalf * 0.72).toFixed(1)},${baseY}`,
      `C${(lx - wHalf * 0.25).toFixed(1)},${(baseY - h * 0.28).toFixed(1)} ${(lx - wHalf * 0.08).toFixed(1)},${(baseY - h * 0.58).toFixed(1)} ${(cx - wHalf * 0.42).toFixed(1)},${(baseY - h * 0.76).toFixed(1)}`,
      `C${(cx - wHalf * 0.36).toFixed(1)},${(baseY - h * 0.56).toFixed(1)} ${(cx - wHalf * 0.14).toFixed(1)},${(baseY - h * 0.78).toFixed(1)} ${(cx + wHalf * 0.06).toFixed(1)},${topY.toFixed(1)}`,
      `C${(cx + wHalf * 0.32).toFixed(1)},${(baseY - h * 0.72).toFixed(1)} ${(cx + wHalf * 0.52).toFixed(1)},${(baseY - h * 0.62).toFixed(1)} ${(cx + wHalf * 0.68).toFixed(1)},${(baseY - h * 0.68).toFixed(1)}`,
      `C${(rx + wHalf * 0.2).toFixed(1)},${(baseY - h * 0.42).toFixed(1)} ${(rx + wHalf * 0.15).toFixed(1)},${(baseY - h * 0.16).toFixed(1)} ${(cx + wHalf * 0.72).toFixed(1)},${baseY}`,
      `Q${cx.toFixed(1)},${(baseY + 3).toFixed(1)} ${(cx - wHalf * 0.72).toFixed(1)},${baseY} Z`
    ].join(' ');

    const mh = h * 0.72;
    const mw = wHalf * 0.66;
    const midD = [
      `M${(cx - mw * 0.7).toFixed(1)},${baseY}`,
      `C${(cx - mw * 1.1).toFixed(1)},${(baseY - mh * 0.36).toFixed(1)} ${(cx - mw * 0.5).toFixed(1)},${(baseY - mh * 0.72).toFixed(1)} ${(cx + mw * 0.05).toFixed(1)},${(baseY - mh).toFixed(1)}`,
      `C${(cx + mw * 0.55).toFixed(1)},${(baseY - mh * 0.68).toFixed(1)} ${(cx + mw * 1.1).toFixed(1)},${(baseY - mh * 0.34).toFixed(1)} ${(cx + mw * 0.7).toFixed(1)},${baseY} Z`
    ].join(' ');

    const chH = h * 0.44;
    const cw = wHalf * 0.38;
    const coreD = `M${(cx - cw).toFixed(1)},${baseY} Q${(cx - cw * 0.8).toFixed(1)},${(baseY - chH * 0.55).toFixed(1)} ${cx.toFixed(1)},${(baseY - chH).toFixed(1)} Q${(cx + cw * 0.8).toFixed(1)},${(baseY - chH * 0.55).toFixed(1)} ${(cx + cw).toFixed(1)},${baseY} Z`;

    return `
      <ellipse cx="${cx.toFixed(1)}" cy="${(baseY - h * 0.36).toFixed(1)}" rx="${(isTip ? 20 : 12).toFixed(1)}" ry="${(h * 0.48).toFixed(1)}" fill="#ff6a1a" opacity="${isTip ? '0.36' : '0.18'}" class="ch-flame-halo"/>
      <ellipse cx="${cx.toFixed(1)}" cy="${baseY}" rx="${(wHalf * 0.95).toFixed(1)}" ry="3.5" fill="#ff9f43" opacity="0.45"/>
      <path class="ch-pillar-flame${isTip ? ' is-tip ch-flame-head' : ''}" d="${outerD}" fill="url(#pxFlameOuter)"/>
      <path class="ch-pillar-mid" d="${midD}" fill="url(#pxFlameMid)"/>
      <path class="ch-pillar-core" d="${coreD}" fill="#fff7cc"/>
      ${isTip ? `<g class="ch-sparks">
        <rect x="${(cx - 9).toFixed(1)}" y="${Math.max(4, topY - 9).toFixed(1)}" width="3" height="3" fill="#ffd166" class="ch-spark s1"/>
        <rect x="${(cx + 6).toFixed(1)}" y="${Math.max(2, topY - 14).toFixed(1)}" width="3" height="3" fill="#ff9f43" class="ch-spark s2"/>
        <rect x="${(cx - 1).toFixed(1)}" y="${Math.max(1, topY - 18).toFixed(1)}" width="2.5" height="2.5" fill="#fff4b8" class="ch-spark s3"/>
      </g>` : ''}
    `;
  }

  // =========================================================================
  // PROPOSTA 3 (Monge Pixel): Fronteira Modo Monge + Foguinho Crescente Segmentado
  // =========================================================================
  function renderPixel(ch, opts) {
    const conquered = effectiveCount(ch);
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    const svgW = 440;
    const svgH = 74;
    const padX = 10;
    const gap = 8;
    const slotW = (svgW - padX * 2 - gap * (count - 1)) / count;
    const baseY = 56;

    let litRank = 0;
    const totalLit = ch.broken ? 0 : slots.filter(s => s.status === 'done').length;

    const bars = slots.map((slot, idx) => {
      const x = padX + idx * (slotW + gap);
      const cx = x + slotW / 2;
      const isLast = idx === count - 1;
      const isDone = slot.status === 'done' && !ch.broken;
      const isToday = slot.isCurrent && !isDone;
      if (isDone) litRank++;

      let visual = '';
      if (isDone) {
        const isTip = litRank === totalLit;
        const prog = totalLit <= 1 ? 0.24 : (litRank - 1) / Math.max(4, totalLit - 1);
        const flameH = 16 + Math.round(34 * Math.min(1, 0.14 + prog * 0.86));
        const wHalf = Math.min(slotW * 0.46, 8 + prog * 5.5);
        visual = pixelFlameShape(cx, baseY, flameH, wHalf, isTip);
      } else {
        const slotH = 38;
        const y0 = baseY - slotH;
        const stroke = isLast ? '#f5b84c' : isToday ? '#ff9f43' : '#434966';
        const dash = isToday ? 'stroke-dasharray="4 3"' : '';
        visual = `
          <rect x="${(x + 2).toFixed(1)}" y="${y0}" width="${(slotW - 4).toFixed(1)}" height="${slotH}" rx="6" fill="${isToday ? '#2d2740' : '#1b1e33'}" stroke="${stroke}" stroke-width="${isLast || isToday ? '1.8' : '1.2'}" ${dash} class="${isToday ? 'ch-today-slot' : ''}"/>
          ${isLast ? svgCrown(cx, y0 + slotH / 2, ch.phase === 'conquered') : isToday ? `<circle cx="${cx.toFixed(1)}" cy="${(y0 + slotH / 2).toFixed(1)}" r="3.6" fill="#ff9f43" class="ch-pulse-dot"/>` : ''}
        `;
      }

      const labelCls = slot.isCurrent ? 'ch-day-num is-now' : isDone ? 'ch-day-num is-done' : 'ch-day-num';
      return `<g>${visual}<text x="${cx.toFixed(1)}" y="70" text-anchor="middle" class="${labelCls}">${slot.label}</text></g>`;
    }).join('');

    const daysLeftText = ch.broken ? 'REACENDA' : ch.remainingDays === 0 ? 'CONCLUÍDO' : ch.remainingDays === 1 ? 'ÚLTIMO DIA' : `${ch.remainingDays} DIAS RESTANTES`;
    const firePillText = ch.broken
      ? '💨 APAGADA'
      : ch.flameLevel === 0
        ? '✨ CENTELHA'
        : `🔥 NÍVEL ${ch.flameLevel}`;

    return `<section class="challenge-card ch-pixel" aria-label="Desafio Modo Monge">
      <div class="ch-px-top">
        <h2 class="ch-px-title">${esc(ch.name)}</h2>
        ${headerControls(opts)}
      </div>
      <div class="ch-pills">
        <span class="ch-pill">DIA ${ch.currentDay}/${ch.totalDays}</span>
        <span class="ch-pill${ch.broken ? ' is-broken' : ' is-fire'}">${firePillText}</span>
        <span class="ch-pill">${daysLeftText}</span>
      </div>
      <div class="ch-px-scene" aria-hidden="true">
        <img src="assets/frontier-pixel.jpg" alt="" width="482" height="134">
      </div>
      <div class="ch-px-gauge">
        <svg viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${conquered} de ${ch.plannedDays} dias conquistados no desafio">
          <defs>
            <linearGradient id="pxFlameOuter" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stop-color="#ff3d00"/>
              <stop offset="52%" stop-color="#ff7b1c"/>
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
    const conquered = effectiveCount(ch);
    const isBrisa = style === 'brisa';
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    // Compact horizontal mountain ridge ascent (zero overlap, widescreen height)
    const seg1 = [[40, 102], [116, 102], [178, 78], [238, 72]];
    const seg2 = [[238, 72], [298, 66], [354, 56], [412, 50]];

    function trailPoint(norm) {
      if (norm <= 0.50) return bezierPoint(norm / 0.50, ...seg1);
      return bezierPoint((norm - 0.50) / 0.50, ...seg2);
    }

    const pts = slots.map((_, i) => trailPoint(count === 1 ? 1 : i / (count - 1)));

    const samples = 48;
    const fullPts = [];
    for (let i = 0; i <= samples; i++) {
      const [x, y] = trailPoint(i / samples);
      fullPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const litSegments = [];
    if (!ch.broken && count > 1) {
      const subSteps = 6;
      for (let i = 0; i < count - 1; i++) {
        if (slots[i].status === 'done' && slots[i + 1].status === 'done') {
          const t0 = i / (count - 1);
          const t1 = (i + 1) / (count - 1);
          const segPts = [];
          for (let s = 0; s <= subSteps; s++) {
            const [x, y] = trailPoint(t0 + (t1 - t0) * (s / subSteps));
            segPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
          }
          litSegments.push(`<polyline points="${segPts.join(' ')}" fill="none" stroke="url(#mapTrailGlow)" stroke-width="5.5" stroke-linecap="round" opacity="0.95"/>`);
        }
      }
    }

    const nodes = slots.map((slot, i) => {
      const [x, y] = pts[i];
      const isDone = slot.status === 'done' && !ch.broken;
      const isCurrent = slot.isCurrent;
      if (isCurrent) {
        return `<g class="ch-map-node is-current">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="${isBrisa ? '#eab308' : '#ff8c2b'}" opacity="0.24" class="ch-flame-halo"/>
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8.5" fill="${isBrisa ? '#243a29' : '#1c1814'}" stroke="${isBrisa ? '#e2f0d9' : '#f3c669'}" stroke-width="1.8"/>
          <circle cx="${x.toFixed(1)}" cy="${(y - 1.5).toFixed(1)}" r="2.4" fill="${isBrisa ? '#c7e3bc' : '#f7da88'}"/>
          <path d="M${(x - 4).toFixed(1)},${(y + 4.8).toFixed(1)} Q${x.toFixed(1)},${(y + 0.8).toFixed(1)} ${(x + 4).toFixed(1)},${(y + 4.8).toFixed(1)}" fill="none" stroke="${isBrisa ? '#c7e3bc' : '#f7da88'}" stroke-width="1.4" stroke-linecap="round"/>
          ${svgFlame(x, y - 10, isDone ? 0.68 : 0.48, !ch.broken, 'ch-flame-head')}
          <text x="${x.toFixed(1)}" y="${(y + 18).toFixed(1)}" text-anchor="middle" class="ch-map-label is-now">${slot.label}</text>
        </g>`;
      }
      if (isDone) {
        return `<g class="ch-map-node is-done">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${isBrisa ? '#f5d47a' : '#f3c669'}"/>
          ${svgFlame(x, y - 5, 0.4, true)}
        </g>`;
      }
      const labelY = i === count - 1 ? y + 16 : y - 9;
      return `<g class="ch-map-node is-future">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${isBrisa ? '#4e6957' : '#3a352f'}" stroke="${isBrisa ? '#95b29c' : '#6c6356'}" stroke-width="1.1"/>
        <text x="${x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="ch-map-label">${slot.label}</text>
      </g>`;
    }).join('');

    const barPct = ch.broken ? 0 : Math.max(0, Math.min(100, ch.percent));
    const barTrackW = 360;
    const barFillW = Math.max(barPct > 0 ? 16 : 0, Math.round(barTrackW * barPct / 100));
    const flameTipX = 32 + barFillW;
    const flameScale = 0.46 + ch.flameLevel * 0.12;

    const summitGate = isBrisa
      ? `<g transform="translate(412,33)">
          <path d="M-11,11 L0,-5 L11,11" fill="none" stroke="#d8f0c8" stroke-width="1.8" stroke-linejoin="round"/>
          <circle cx="0" cy="-9" r="3.2" fill="#f7da88" opacity="0.92"/>
        </g>`
      : `<g transform="translate(412,32)">
          <path d="M-14,-4 Q0,-8 14,-4 M-11,1 L11,1 M-7,-4 L-7,12 M7,-4 L7,12" fill="none" stroke="#f3c669" stroke-width="2" stroke-linecap="round"/>
        </g>`;

    const skyGrad = isBrisa ? ['#1c2e24', '#2a4233'] : ['#181614', '#25211c'];
    const mtnFar = isBrisa ? '#273e30' : '#24201b';
    const mtnMid = isBrisa ? '#1f3327' : '#1b1815';
    const mtnNear = isBrisa ? '#16251c' : '#141210';
    const ridgeLine = isBrisa ? '#6e967a' : '#8c7244';
    const trailGlow = isBrisa ? '#e9c86b' : '#f0be5b';

    return `<section class="challenge-card ch-map ch-map-${esc(style)}" aria-label="Mapa do Desafio Modo Monge">
      <div class="ch-map-head">
        <h2 class="ch-map-title">${esc(ch.name)}</h2>
        <div class="ch-map-actions">
          <span class="ch-streak-chip">${ch.broken ? '💨' : '🔥'} ${conquered}/${ch.plannedDays}</span>
          ${headerControls(opts)}
        </div>
      </div>

      <div class="ch-map-stage">
        <svg viewBox="0 0 460 128" role="img" aria-label="Trilha de montanha do dia 1 ao dia ${ch.totalDays}, ${conquered} dias acesos">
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
          <rect width="460" height="128" fill="url(#mapSky)"/>
          <path d="M0,84 L74,44 L148,72 L238,34 L326,60 L412,32 L460,54 L460,128 L0,128 Z" fill="${mtnFar}"/>
          <path d="M0,96 L96,62 L188,88 L280,58 L368,78 L460,60 L460,128 L0,128 Z" fill="${mtnMid}"/>
          <path d="M0,112 L120,90 L226,108 L350,86 L460,100 L460,128 L0,128 Z" fill="${mtnNear}"/>
          <path d="M0,96 L96,62 L188,88 M280,58 L412,32 L460,54" fill="none" stroke="${ridgeLine}" stroke-width="0.9" opacity="0.45"/>
          <g transform="translate(384,108)" opacity="0.78">
            <path d="M-12,9 L0,-7 L12,9 Z" fill="${mtnNear}" stroke="${trailGlow}" stroke-width="1.2"/>
            <path d="M-3,9 L0,1 L3,9" fill="none" stroke="${trailGlow}" stroke-width="1"/>
          </g>
          <text x="412" y="14" text-anchor="middle" class="ch-summit-label">Dia ${ch.totalDays} · Cume</text>
          ${summitGate}
          <polyline points="${fullPts.join(' ')}" fill="none" stroke="${isBrisa ? '#81a48b' : '#7a7062'}" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="6 6" opacity="0.42"/>
          ${litSegments.join('')}
          ${nodes}
        </svg>
      </div>

      <div class="ch-map-meter">
        <div class="ch-meter-head">
          <strong>Chama do Desafio</strong>
          <span>${esc(ch.flameLabel)} · ${barPct}%</span>
        </div>
        <svg viewBox="0 0 424 26" class="ch-flame-bar-svg" aria-hidden="true">
          <defs>
            <linearGradient id="mapBarGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#c98925"/>
              <stop offset="65%" stop-color="#f0b649"/>
              <stop offset="100%" stop-color="#ff6b2b"/>
            </linearGradient>
          </defs>
          <circle cx="14" cy="15" r="3" fill="#f3c669" opacity="0.85"/>
          <rect x="32" y="10" width="${barTrackW}" height="10" rx="5" fill="rgba(255,255,255,0.1)" stroke="rgba(243,198,105,0.32)" stroke-width="1"/>
          ${barFillW > 0 ? `<rect x="32" y="10" width="${barFillW}" height="10" rx="5" fill="url(#mapBarGrad)"/>` : ''}
          ${svgFlame(flameTipX, 15, flameScale, !ch.broken && (conquered > 0 || ch.todayDoneCount > 0))}
        </svg>
      </div>
      ${actionFooter(ch)}
    </section>`;
  }

  // =========================================================================
  // PROPOSTA 1 (Aurora & Órbita): Trilha da Fronteira & Chama Contínua com Bandeiras
  // =========================================================================
  function renderFrontierTrail(ch, style, opts) {
    const conquered = effectiveCount(ch);
    const isOrbit = style === 'orbit';
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    const svgW = 440;
    const trackX = 24;
    const trackW = 392;
    const trackY = 50;
    const trackH = 15;
    const denom = Math.max(1, count - 1);

    // Align bar tip and milestone flags mathematically with the day tick grid!
    const tickX = idx => trackX + (count <= 1 ? trackW : (idx / denom) * trackW);
    const litSlots = ch.broken ? 0 : Math.min(count, Math.round((conquered / Math.max(1, ch.plannedDays)) * count));
    let fillW = 0;
    let tipX = trackX;
    if (litSlots > 0) {
      tipX = tickX(litSlots - 1);
      fillW = Math.max(18, Math.round(tipX - trackX + (litSlots === count ? 0 : 8)));
      fillW = Math.min(trackW, fillW);
    }
    const flameScale = 0.56 + ch.flameLevel * 0.15;

    // Place flags directly on real milestone ticks (e.g. Day 3, Day 7, and Day 10 CONQUISTA)
    const m1Idx = Math.max(1, Math.min(count - 2, Math.round(denom * 0.25)));
    const m2Idx = Math.max(m1Idx + 1, Math.min(count - 2, Math.round(denom * 0.68)));
    const milestones = count >= 5
      ? [{idx: m1Idx, label: ''}, {idx: m2Idx, label: ''}, {idx: count - 1, label: 'CONQUISTA'}]
      : [{idx: count - 1, label: 'CONQUISTA'}];

    const flagEls = milestones.map(m => {
      const fx = tickX(m.idx);
      const reached = litSlots >= m.idx + 1;
      const color = reached ? (isOrbit ? '#7dd3fc' : '#56f0c8') : '#6e7e99';
      const pillW = 68;
      const pillX = Math.min(svgW - pillW - 6, fx - pillW + 14);
      return `<g class="ch-flag${reached ? ' is-reached' : ''}">
        <line x1="${fx.toFixed(1)}" y1="${trackY - 2}" x2="${fx.toFixed(1)}" y2="${trackY - 22}" stroke="${color}" stroke-width="1.6"/>
        <path d="M${fx.toFixed(1)},${trackY - 22} L${(fx + 12).toFixed(1)},${trackY - 17.5} L${fx.toFixed(1)},${trackY - 12} Z" fill="${color}"/>
        ${m.label ? `<rect x="${pillX.toFixed(1)}" y="7" width="${pillW}" height="17" rx="8.5" fill="${reached ? 'rgba(86,240,200,0.2)' : 'rgba(255,255,255,0.08)'}" stroke="${color}" stroke-width="0.9"/>
          <text x="${(pillX + pillW / 2).toFixed(1)}" y="18.5" text-anchor="middle" class="ch-conquista-txt">${m.label}</text>` : ''}
      </g>`;
    }).join('');

    const ticks = slots.map((slot, i) => {
      const tx = tickX(i);
      const cls = slot.isCurrent ? 'ch-day-num is-now' : (slot.status === 'done' && !ch.broken) ? 'ch-day-num is-done' : 'ch-day-num';
      return `<text x="${tx.toFixed(1)}" y="82" text-anchor="middle" class="${cls}">${slot.label}</text>`;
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
        d += ` Q${x1.toFixed(1)},${peak} ${Math.min(trackX + fillW - 4, x2).toFixed(1)},${trackY + 2}`;
      }
      d += ` L${Math.min(trackX + fillW - 4, trackX + fillW)},${trackY + 8} L${trackX + 6},${trackY + 8} Z`;
      wavePath = `<path d="${d}" fill="url(#trailGrad)" opacity="0.65" class="ch-flame-wave"/>`;
    }

    const subtitle = ch.broken
      ? `Chama apagada no Dia ${ch.failedOnDay}`
      : ch.remainingDays === 0
        ? `Concluído · ${conquered} de ${ch.plannedDays} dias`
        : `Fronteira em andamento · ${ch.remainingDays === 1 ? 'Falta 1 dia' : `Faltam ${ch.remainingDays} dias`}`;

    return `<section class="challenge-card ch-trail ch-trail-${esc(style)}" aria-label="Trilha do Desafio Modo Monge">
      <div class="ch-trail-top">
        <span class="ch-eyebrow">DESAFIO MODO MONGE</span>
        ${headerControls(opts)}
      </div>
      <div class="ch-trail-head">
        <div>
          <h2 class="ch-trail-title">${esc(ch.name)}</h2>
          <p class="ch-trail-sub">${esc(subtitle)}</p>
        </div>
        <span class="ch-day-badge">DIA ${ch.currentDay} DE ${ch.totalDays}</span>
      </div>

      <div class="ch-trail-stage">
        <svg viewBox="0 0 ${svgW} 90" role="img" aria-label="Barra de progresso de fogo: ${conquered} de ${ch.plannedDays} dias concluídos">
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
            <circle cx="${Math.max(trackX + 12, tipX - 34).toFixed(1)}" cy="${trackY - 12}" r="2" fill="#ffb84d" class="ch-spark s1"/>
            <circle cx="${Math.max(trackX + 18, tipX - 16).toFixed(1)}" cy="${trackY - 18}" r="1.8" fill="#ff7b29" class="ch-spark s2"/>
            <circle cx="${Math.min(trackX + trackW - 8, tipX + 10).toFixed(1)}" cy="${trackY - 14}" r="1.6" fill="#fff2a8" class="ch-spark s3"/>
          </g>` : ''}
          ${svgFlame(Math.max(trackX + 8, tipX), trackY + 6, flameScale, !ch.broken && (conquered > 0 || ch.todayDoneCount > 0), 'ch-flame-head')}
          ${ticks}
        </svg>
      </div>

      ${actionFooter(ch)}
    </section>`;
  }

  // =========================================================================
  // TEMA MODO MONGE (Substitui Aurora): Layout fiel ao mockup + Barra de Fogo Animada
  // =========================================================================
  function monkHoodSvg() {
    return `<svg class="ch-monk-hood" viewBox="0 0 32 32" aria-hidden="true">
      <path fill="#e8f1ff" d="M16 2.5L7.6 14.2 5.4 24.4 16 29.2l10.6-4.8-2.2-10.2L16 2.5z"/>
      <path fill="#0a1220" d="M16 7.8l-5.8 8.4 1.2 7.2L16 26.2l4.6-2.8 1.2-7.2L16 7.8z"/>
      <path fill="#e8f1ff" d="M16 25.4l-4.5 2.1L16 29.5l4.5-2z" opacity="0.28"/>
      <path fill="#7df9db" d="M12.2 16.8l2.5.8-.5 1.1-2.2-.7zm7.6 0l-2.5.8.5 1.1 2.2-.7z" opacity="0.9"/>
    </svg>`;
  }

  function buildFireWavePath(x0, x1, baseY, maxH, phase, segments) {
    const w = x1 - x0;
    if (w < 16) return `M${x0.toFixed(1)},${baseY} L${x1.toFixed(1)},${baseY} Z`;
    const n = Math.max(5, segments);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = x0 + w * t;
      // Dramatic organic fire-billow silhouette rising high above the capsule
      const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.88)), 0.72);
      const waveA = Math.sin(t * Math.PI * 3.5 + phase);
      const waveB = Math.cos(t * Math.PI * 6.2 - phase * 1.4);
      const harmonic = 0.58 + 0.36 * waveA + 0.22 * waveB;
      const y = baseY - Math.max(3, maxH * env * Math.max(0.24, harmonic));
      pts.push([x, y]);
    }
    let d = `M${x0.toFixed(1)},${(baseY + 10).toFixed(1)} L${x0.toFixed(1)},${(baseY - 1).toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      d += ` Q${ax.toFixed(1)},${ay.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` T${last[0].toFixed(1)},${(baseY - 1).toFixed(1)} L${x1.toFixed(1)},${(baseY + 10).toFixed(1)} Z`;
    return d;
  }

  function buildDancingFlame(cx, baseY, scale, lit) {
    if (!lit) {
      return `<g class="ch-flame-head" transform="translate(${cx.toFixed(1)},${baseY.toFixed(1)}) scale(${(scale * 0.72).toFixed(2)})">
        <path d="M0,-28 C7,-19 10,-9 8,0 C5,5 -5,5 -8,0 C-10,-9 -7,-19 0,-28 Z" fill="#64748b" opacity="0.55"/>
      </g>`;
    }
    // 3 organic swaying flame-tongue keyframes for continuous fluid fire motion
    const oA = 'M0,-36 C6,-27 14,-21 15,-10 C16,1 9,8 0,8 C-9,8 -16,1 -15,-10 C-14,-20 -7,-25 -5,-30 C-3,-26 -2,-31 0,-36 Z';
    const oB = 'M2,-39 C9,-28 16,-19 14,-8 C13,2 8,8 0,8 C-9,8 -15,1 -16,-9 C-17,-18 -9,-24 -3,-31 C-1,-27 0,-33 2,-39 Z';
    const oC = 'M-2,-37 C5,-28 13,-22 16,-11 C17,0 9,8 0,8 C-8,8 -14,2 -14,-9 C-14,-21 -8,-28 -2,-37 Z';

    const mA = 'M0,-25 C5,-18 10,-12 10,-4 C10,3 5,7 0,7 C-5,7 -10,3 -10,-4 C-10,-12 -5,-18 0,-25 Z';
    const mB = 'M1.5,-28 C7,-19 11,-11 9,-3 C8,3 4,7 0,7 C-5,7 -10,2 -10,-5 C-10,-13 -4,-20 1.5,-28 Z';
    const mC = 'M-1.5,-26 C4,-18 9,-13 10,-4 C11,2 5,7 0,7 C-5,7 -9,3 -9,-4 C-9,-12 -6,-19 -1.5,-26 Z';

    const cA = 'M0,-14 C3.5,-9 5.5,-5 5,0 C4.5,4 2.5,6 0,6 C-2.5,6 -4.5,4 -5,0 C-5.5,-5 -3.5,-9 0,-14 Z';
    const cB = 'M1,-16 C4,-10 5.5,-4 4.8,0 C4.2,4 2.3,6 0,6 C-2.5,6 -4.8,3.8 -5.2,-0.5 C-5.5,-5.5 -2.5,-10 1,-16 Z';
    const cC = 'M-1,-15 C3,-9.5 5,-5 5.2,0 C5.2,4 2.5,6 0,6 C-2.4,6 -4.2,4 -4.6,-0.2 C-5,-5 -3.5,-9.5 -1,-15 Z';

    return `<g class="ch-flame-head" transform="translate(${cx.toFixed(1)},${baseY.toFixed(1)}) scale(${scale.toFixed(2)})">
      <circle cx="0" cy="-12" r="28" fill="url(#monkTipGlow)" opacity="0.82">
        <animate attributeName="r" values="25;32;27;25" dur="1.35s" repeatCount="indefinite"/>
        <animate attributeName="opacity" values="0.68;0.96;0.74;0.68" dur="1.35s" repeatCount="indefinite"/>
      </circle>
      <path d="${oA}" fill="url(#monkFlameOuter)">
        <animate attributeName="d" values="${oA};${oB};${oC};${oA}" dur="0.92s" repeatCount="indefinite"/>
      </path>
      <path d="${mA}" fill="url(#monkFlameMid)">
        <animate attributeName="d" values="${mA};${mB};${mC};${mA}" dur="0.74s" repeatCount="indefinite"/>
      </path>
      <path d="${cA}" fill="#fff9d6">
        <animate attributeName="d" values="${cA};${cB};${cC};${cA}" dur="0.58s" repeatCount="indefinite"/>
      </path>
    </g>`;
  }

  function renderMonkFocus(ch, opts) {
    const conquered = effectiveCount(ch);
    const slots = buildSlots(ch, 10);
    const count = slots.length;
    const svgW = 420;
    const trackX = 16;
    const trackW = 388;
    const trackY = 50;
    const trackH = 20;
    const denom = Math.max(1, count - 1);

    const tickX = idx => trackX + 18 + (count <= 1 ? (trackW - 36) : (idx / denom) * (trackW - 36));

    // Align tip flame and liquid-fire wave smoothly across conquered days + today's live progress
    const litSlots = ch.broken ? 0 : Math.min(count, Math.round((conquered / Math.max(1, ch.plannedDays)) * count));
    const currentIdx = Math.max(0, slots.findIndex(s => s.isCurrent));
    const todayFraction = ch.todayTotalCount > 0 ? (ch.todayDoneCount / ch.todayTotalCount) : 0;

    let tipX = tickX(currentIdx);
    let fillW = 0;
    if (!ch.broken) {
      if (litSlots > 0) {
        const baseIdx = Math.min(count - 1, litSlots - 1);
        const liveIdx = ch.todayDone ? baseIdx : Math.min(count - 1, baseIdx + todayFraction * 0.92);
        tipX = tickX(liveIdx);
        fillW = Math.min(trackW - 2, Math.max(40, Math.round((tipX - trackX) + 12)));
      } else {
        const starterW = Math.round(42 + todayFraction * 32);
        fillW = Math.min(trackW - 2, Math.max(starterW, Math.round((tickX(0) - trackX) + 14)));
        tipX = trackX + fillW - 10;
      }
    }
    const barRight = trackX + 1 + fillW;
    const isLit = !ch.broken;
    const flameScale = ch.broken ? 0.56 : (litSlots > 0 ? Math.min(1.02, 0.8 + ch.flameLevel * 0.05) : (0.74 + todayFraction * 0.14));

    // Compact yet dramatic undulating liquid-fire wave crests
    const waveX0 = trackX + 6;
    const waveX1 = Math.max(waveX0 + 20, barRight - 3);
    const segs = Math.max(5, Math.min(9, Math.round((waveX1 - waveX0) / 28)));
    const frontW0 = buildFireWavePath(waveX0, waveX1, trackY + 2, 19, 0.25, segs);
    const frontW1 = buildFireWavePath(waveX0, waveX1, trackY + 2, 22, 2.35, segs);
    const frontW2 = buildFireWavePath(waveX0, waveX1, trackY + 2, 18, 4.45, segs);
    const backW0 = buildFireWavePath(waveX0 + 2, waveX1 - 2, trackY + 1, 23, 1.4, segs);
    const backW1 = buildFireWavePath(waveX0 + 2, waveX1 - 2, trackY + 1, 26, 3.5, segs);
    const backW2 = buildFireWavePath(waveX0 + 2, waveX1 - 2, trackY + 1, 22, 5.6, segs);

    // Rising animated glowing embers along the fire wave and flame tip
    const sparks = isLit && fillW > 20 ? [
      {x: waveX0 + (waveX1 - waveX0) * 0.18, y: trackY - 10, r: 1.6, c: '#ff9f43', dur: '1.9s', beg: '0s', dx: -4, dy: -16},
      {x: waveX0 + (waveX1 - waveX0) * 0.42, y: trackY - 13, r: 1.9, c: '#ffd166', dur: '2.2s', beg: '0.45s', dx: 5, dy: -20},
      {x: waveX0 + (waveX1 - waveX0) * 0.66, y: trackY - 11, r: 1.5, c: '#ffb84d', dur: '1.75s', beg: '0.9s', dx: -3, dy: -18},
      {x: Math.max(waveX0 + 10, tipX - 16), y: trackY - 15, r: 1.8, c: '#ffe699', dur: '1.6s', beg: '0.25s', dx: -5, dy: -21},
      {x: tipX + 4, y: trackY - 18, r: 1.9, c: '#ff7b29', dur: '1.5s', beg: '0.7s', dx: 5, dy: -22},
      {x: Math.min(trackX + trackW - 10, tipX + 12), y: trackY - 8, r: 1.4, c: '#56f0c8', dur: '2.1s', beg: '1.2s', dx: 4, dy: -16}
    ].map(s => `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${s.r}" fill="${s.c}" opacity="0">
        <animate attributeName="cy" values="${s.y.toFixed(1)};${(s.y + s.dy).toFixed(1)}" dur="${s.dur}" begin="${s.beg}" repeatCount="indefinite"/>
        <animate attributeName="cx" values="${s.x.toFixed(1)};${(s.x + s.dx).toFixed(1)}" dur="${s.dur}" begin="${s.beg}" repeatCount="indefinite"/>
        <animate attributeName="opacity" values="0;0.95;0.6;0" dur="${s.dur}" begin="${s.beg}" repeatCount="indefinite"/>
      </circle>`).join('') : '';

    // Milestone flags (Day 3, Day 7, Day 10 CONQUISTA)
    const m1Idx = Math.max(1, Math.min(count - 2, Math.round(denom * 0.25)));
    const m2Idx = Math.max(m1Idx + 1, Math.min(count - 2, Math.round(denom * 0.68)));
    const milestones = count >= 5
      ? [{idx: m1Idx, label: ''}, {idx: m2Idx, label: ''}, {idx: count - 1, label: 'CONQUISTA'}]
      : [{idx: count - 1, label: 'CONQUISTA'}];

    const flagEls = milestones.map(m => {
      const fx = tickX(m.idx);
      const reached = litSlots >= m.idx + 1;
      const poleColor = reached ? '#76fae0' : '#73839e';
      const flagColor = reached ? '#56f0c8' : (m.label ? '#c4d2e8' : '#73839e');
      const pillW = 70;
      const pillX = Math.min(svgW - pillW - 6, fx - pillW + 18);
      return `<g class="ch-flag${reached ? ' is-reached' : ''}">
        <line x1="${fx.toFixed(1)}" y1="${trackY - 1}" x2="${fx.toFixed(1)}" y2="${trackY - 21}" stroke="${poleColor}" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M${fx.toFixed(1)},${trackY - 21} L${(fx + 13).toFixed(1)},${trackY - 21} L${(fx + 9.5).toFixed(1)},${trackY - 17} L${(fx + 13).toFixed(1)},${trackY - 13} L${fx.toFixed(1)},${trackY - 13} Z" fill="${flagColor}"/>
        ${m.label ? `<rect x="${pillX.toFixed(1)}" y="7" width="${pillW}" height="18" rx="6.5" fill="${reached ? 'rgba(86,240,200,0.22)' : 'rgba(130,152,188,0.22)'}" stroke="${reached ? 'rgba(86,240,200,0.55)' : 'rgba(165,186,218,0.2)'}" stroke-width="0.9"/>
          <text x="${(pillX + pillW / 2).toFixed(1)}" y="19" text-anchor="middle" class="ch-conquista-txt">${m.label}</text>` : ''}
      </g>`;
    }).join('');

    const ticks = slots.map((slot, i) => {
      const tx = tickX(i);
      const isNow = slot.isCurrent || (litSlots > 0 && i === litSlots - 1 && ch.todayDone);
      const cls = isNow ? 'ch-day-num is-now' : (slot.status === 'done' && !ch.broken) ? 'ch-day-num is-done' : 'ch-day-num';
      return `<text x="${tx.toFixed(1)}" y="87" text-anchor="middle" class="${cls}">${slot.label}</text>`;
    }).join('');

    const titleText = /foco/i.test(ch.name) ? ch.name : `${ch.name} · Foco Total`;
    const subtitle = ch.broken
      ? `Chama apagada no Dia ${ch.failedOnDay} · Reacenda hoje`
      : ch.remainingDays === 0
        ? `${ch.phase === 'conquered' ? 'Fronteira conquistada' : 'Desafio encerrado'} · ${conquered} de ${ch.plannedDays} dias`
        : `Fronteira: ${ch.rule === 'strict' ? 'Modo Raiz' : 'Modo Travessia'} · ${ch.remainingDays === 1 ? 'Falta 1 dia' : `Faltam ${ch.remainingDays} dias`}`;

    const calSvg = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>';
    const calBtn = `<button type="button" class="ch-monk-cal-btn" data-act="toggleCalendar" aria-pressed="${Boolean(opts?.calendarOpen)}" aria-label="${opts?.calendarOpen ? 'Ocultar calendário' : 'Ver calendário'}" title="Calendário">${calSvg}</button>`;

    return `<div class="ch-monk-wrap">
      <div class="ch-monk-topbar">
        <div class="ch-monk-brand">${monkHoodSvg()}<span class="ch-monk-brand-title">Desafio Modo Monge</span></div>
        <button type="button" class="ch-monk-day-pill" data-act="focus" title="Configurar desafio">DIA ${ch.currentDay} DE ${ch.totalDays}</button>
      </div>
      <section class="challenge-card ch-monk-card" aria-label="Desafio Modo Monge">
        ${calBtn}
        <div class="ch-monk-head">
          <h2 class="ch-monk-title">${esc(titleText)}</h2>
          <p class="ch-monk-sub">${esc(subtitle)}</p>
        </div>
        <div class="ch-monk-stage">
          <svg viewBox="0 0 ${svgW} 96" class="ch-monk-svg" role="img" aria-label="Barra de fogo animada: ${conquered} de ${ch.plannedDays} dias concluídos">
            <defs>
              <linearGradient id="monkBarGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#ff5a17"/>
                <stop offset="36%" stop-color="#ff9929"/>
                <stop offset="72%" stop-color="#ffd966"/>
                <stop offset="100%" stop-color="#56f0c8"/>
              </linearGradient>
              <linearGradient id="monkWaveBackGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#ff5100"/>
                <stop offset="55%" stop-color="#ffaa33"/>
                <stop offset="100%" stop-color="#4beec2"/>
              </linearGradient>
              <linearGradient id="monkShimmer" x1="-0.4" y1="0" x2="0.1" y2="0">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
                <stop offset="50%" stop-color="#fff8d6" stop-opacity="0.45"/>
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
                <animate attributeName="x1" values="-0.5;1.2" dur="2.6s" repeatCount="indefinite"/>
                <animate attributeName="x2" values="0.0;1.7" dur="2.6s" repeatCount="indefinite"/>
              </linearGradient>
              <linearGradient id="monkFlameOuter" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stop-color="#ff4800"/>
                <stop offset="55%" stop-color="#ff9424"/>
                <stop offset="100%" stop-color="#ffe066"/>
              </linearGradient>
              <linearGradient id="monkFlameMid" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stop-color="#ffa726"/>
                <stop offset="100%" stop-color="#fff5a8"/>
              </linearGradient>
              <radialGradient id="monkTipGlow" cx="50%" cy="55%" r="50%">
                <stop offset="0%" stop-color="#ff9d2e" stop-opacity="0.88"/>
                <stop offset="48%" stop-color="#ff6b1a" stop-opacity="0.34"/>
                <stop offset="100%" stop-color="#ff5a17" stop-opacity="0"/>
              </radialGradient>
            </defs>
            ${flagEls}
            ${fillW > 0 ? `<rect x="${trackX - 4}" y="${trackY - 4}" width="${fillW + 8}" height="${trackH + 8}" rx="16" fill="url(#monkBarGrad)" opacity="0.22">
              <animate attributeName="opacity" values="0.16;0.34;0.20;0.16" dur="2.4s" repeatCount="indefinite"/>
            </rect>` : ''}
            <rect x="${trackX}" y="${trackY}" width="${trackW}" height="${trackH}" rx="10" fill="#070c17" stroke="rgba(148,174,214,0.22)" stroke-width="1"/>
            ${fillW > 0 ? `<g class="ch-monk-waves">
              <path d="${backW0}" fill="url(#monkWaveBackGrad)" opacity="0.48">
                <animate attributeName="d" values="${backW0};${backW1};${backW2};${backW0}" dur="2.3s" repeatCount="indefinite"/>
              </path>
              <path d="${frontW0}" fill="url(#monkBarGrad)" opacity="0.94">
                <animate attributeName="d" values="${frontW0};${frontW1};${frontW2};${frontW0}" dur="1.65s" repeatCount="indefinite"/>
              </path>
            </g>
            <rect x="${trackX + 2}" y="${trackY + 2}" width="${Math.max(12, fillW - 2)}" height="${trackH - 4}" rx="8" fill="url(#monkBarGrad)"/>
            <rect x="${trackX + 2}" y="${trackY + 2}" width="${Math.max(12, fillW - 2)}" height="${trackH - 4}" rx="8" fill="url(#monkShimmer)"/>` : ''}
            ${sparks}
            ${buildDancingFlame(tipX, trackY - 5, flameScale, isLit)}
            ${ticks}
          </svg>
        </div>
        ${actionFooter(ch)}
      </section>
    </div>`;
  }

  function renderGlassChallenge(ch, opts) {
    const conquered = effectiveCount(ch);
    const dayLabel = ch.phase === 'upcoming'
      ? 'Início · ' + new Date(ch.start + 'T12:00:00').toLocaleDateString('pt-BR')
      : ch.broken
        ? 'Chama apagada · 0/' + ch.plannedDays
        : 'Dia ' + ch.currentDay + ' de ' + ch.totalDays;
    const pct = ch.broken ? 0 : ch.percent;
    const trackX = 6;
    const trackW = 308;
    const fillW = pct > 0 ? Math.max(14, Math.round(trackW * pct / 100)) : 0;
    const slots = buildSlots(ch, 10);
    const dots = slots.map((slot, i) => {
      const cx = slots.length === 1 ? trackX + trackW / 2 : trackX + 10 + (trackW - 20) * (i / (slots.length - 1));
      const cls = slot.status === 'done' && !ch.broken ? ' is-done' : slot.isCurrent ? ' is-now' : '';
      return `<circle class="gl-ch-dot${cls}" cx="${cx.toFixed(1)}" cy="14" r="${slot.isCurrent ? 3.2 : 2.3}"/>`;
    }).join('');
    return `<section class="challenge-card gl-challenge">
      <div class="gl-ch-top">
        <div class="gl-ch-badges">
          <span class="gl-ch-pill${ch.broken ? ' is-broken' : ''}">${esc(dayLabel)}</span>
          <span class="gl-eyebrow">${conquered}/${ch.plannedDays} dias</span>
        </div>
        ${headerControls(opts)}
      </div>
      <div class="gl-ch-head">
        <h2>${esc(ch.name)}</h2>
        <span class="gl-ch-pct">${pct}%</span>
      </div>
      <div class="gl-ch-bar-wrap">
        <svg class="gl-ch-svg" viewBox="0 0 320 28" role="img" aria-label="Progresso do desafio: ${pct}%">
          <defs>
            <linearGradient id="glChallengeGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#38bdf8"/>
              <stop offset="55%" stop-color="#60a5fa"/>
              <stop offset="100%" stop-color="#5eead4"/>
            </linearGradient>
          </defs>
          <rect class="gl-ch-track" x="${trackX}" y="8" width="${trackW}" height="12" rx="6"/>
          ${fillW > 0 ? `<rect class="gl-ch-fill" x="${trackX}" y="8" width="${fillW}" height="12" rx="6"/>` : ''}
          ${dots}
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
    if (activeStyle === 'glass') return renderGlassChallenge(ch, opts);
    if (activeStyle === 'prism') {
      const dayLabel = ch.phase === 'upcoming' ? 'Início · ' + new Date(ch.start + 'T12:00:00').toLocaleDateString('pt-BR') : 'Dia ' + ch.currentDay + ' de ' + ch.totalDays;
      return `<section class="challenge-card pr-challenge"><div><span>${dayLabel}</span><button type="button" data-act="focus">Editar desafio</button></div>
        <h2>${esc(ch.name)}</h2><progress aria-label="Progresso do desafio" max="100" value="${ch.percent}"></progress>
        ${actionFooter(ch)}</section>`;
    }
    if (activeStyle === 'pixel') return renderPixel(ch, opts);
    if (activeStyle === 'kintsugi' || activeStyle === 'brisa') return renderExpeditionMap(ch, activeStyle, opts);
    if (activeStyle === 'monk' || activeStyle === 'aurora') return renderMonkFocus(ch, opts);
    return renderFrontierTrail(ch, activeStyle, opts);
  }

  const api = {render, PRESETS};
  root.MonkChallenge = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
