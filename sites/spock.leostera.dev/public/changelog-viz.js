/**
 * Interactive Sam-Rose-style Cone-of-Influence (COI) state reduction visual for /changelog/v0.16.
 * Strict-CSP safe (external script, zero inline style attributes, canvas drawing only).
 */
(() => {
  const roots = document.querySelectorAll('[data-viz="coi"]');
  if (roots.length === 0) return;

  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  // Model: val in 0..=2 (3 values), retries in 0..=3 (4 values) -> 12 full states, 3 projected states.
  const VALS = [0, 1, 2];
  const RETRIES = [0, 1, 2, 3];

  function palette() {
    const dark = prefersDark();
    return dark
      ? {
          bg: '#0d1e23',
          grid: '#18323a',
          ink: '#e8f1f3',
          ink2: '#a5bbc1',
          ink3: '#739098',
          teal: '#38b2c4',
          tealSoft: 'rgba(56, 178, 196, 0.16)',
          tealGlow: 'rgba(56, 178, 196, 0.34)',
          amber: '#f39962',
          amberSoft: 'rgba(243, 153, 98, 0.16)',
          nodeBg: '#122830',
          edge: '#2d515c',
          edgeActive: '#38b2c4',
          edgeDead: 'rgba(243, 153, 98, 0.45)',
          pillBg: '#132a32',
          pillBorder: '#274852',
        }
      : {
          bg: '#fbfdfe',
          grid: '#e7eff2',
          ink: '#0f1a1d',
          ink2: '#44575d',
          ink3: '#6c8086',
          teal: '#167282',
          tealSoft: 'rgba(22, 114, 130, 0.12)',
          tealGlow: 'rgba(22, 114, 130, 0.24)',
          amber: '#c85818',
          amberSoft: 'rgba(200, 88, 24, 0.12)',
          nodeBg: '#ffffff',
          edge: '#b8ccd2',
          edgeActive: '#167282',
          edgeDead: 'rgba(200, 88, 24, 0.45)',
          pillBg: '#f1f6f8',
          pillBorder: '#cfe0e5',
        };
  }

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, alpha, width, dashed) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    const ang = Math.atan2(y2 - y1, x2 - x1);
    const head = 6;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
    ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function initCoiViz(root) {
    const canvas = root.querySelector('canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const phaseBtns = [...root.querySelectorAll('[data-coi-phase]')];
    const playBtn = root.querySelector('[data-coi-play]');
    const retriesToggle = root.querySelector('[data-coi-retries]');
    const countEl = root.querySelector('[data-coi-count]');
    const statusEl = root.querySelector('[data-coi-status]');

    // State
    // phase: 0 = Full exploration (12 states), 1 = Trace cone from invariant, 2 = Collapse dead field (3 states)
    let phase = prefersReducedMotion() ? 2 : 0;
    let playing = !prefersReducedMotion();
    let retriesInCone = false;

    // Animated interpolation targets
    let collapseCur = phase === 2 ? 1 : 0;
    let sliceCur = phase >= 1 ? 1 : 0;
    let bfsPulse = 0; // 0..1 wave across full graph in phase 0
    let phaseElapsed = 0;
    let lastTs = 0;
    let inView = true;

    const PHASE_DURATIONS = [2.6, 2.3, 3.2]; // seconds per phase when auto-playing

    function effectivePhaseTarget() {
      if (retriesInCone) {
        return { slice: phase >= 1 ? 1 : 0, collapse: 0 };
      }
      return {
        slice: phase >= 1 ? 1 : 0,
        collapse: phase === 2 ? 1 : 0,
      };
    }

    function syncControls() {
      for (const btn of phaseBtns) {
        const p = Number(btn.dataset.coiPhase);
        btn.setAttribute('aria-pressed', String(p === phase));
      }
      if (playBtn) {
        playBtn.textContent = playing ? 'Pause' : 'Play';
        playBtn.setAttribute('aria-pressed', String(playing));
      }
      if (retriesToggle) {
        retriesToggle.setAttribute('aria-pressed', String(retriesInCone));
        retriesToggle.textContent = retriesInCone
          ? 'Invariant reads retries: ON'
          : 'Invariant reads retries: OFF';
      }
      if (countEl) {
        const collapsed = !retriesInCone && phase === 2;
        countEl.textContent = collapsed ? '3 states (4× smaller)' : '12 states';
        countEl.classList.toggle('is-reduced', collapsed);
      }
      if (statusEl) {
        if (retriesInCone) {
          statusEl.textContent =
            'Because the invariant now reads retries, both fields stay in the cone — Spock keeps all 12 states so no bug can be missed.';
        } else if (phase === 0) {
          statusEl.textContent =
            'Without projection, every logical value of val is multiplied by every value of retries (3 × 4 = 12 states).';
        } else if (phase === 1) {
          statusEl.textContent =
            'Tracing backward from invariant (val <= 2): val is needed, while retries never affects any invariant or guard.';
        } else {
          statusEl.textContent =
            'Dropping retries collapses each column of 4 states into 1 (12 → 3 states). On a violation, Spock replays retries back onto the trace.';
        }
      }
    }

    for (const btn of phaseBtns) {
      btn.addEventListener('click', () => {
        phase = Number(btn.dataset.coiPhase);
        phaseElapsed = 0;
        playing = false;
        if (prefersReducedMotion()) {
          const tgt = effectivePhaseTarget();
          sliceCur = tgt.slice;
          collapseCur = tgt.collapse;
        }
        syncControls();
        draw();
      });
    }

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        playing = !playing;
        phaseElapsed = 0;
        syncControls();
      });
    }

    if (retriesToggle) {
      retriesToggle.addEventListener('click', () => {
        retriesInCone = !retriesInCone;
        if (phase === 0) phase = 2;
        phaseElapsed = 0;
        if (prefersReducedMotion()) {
          const tgt = effectivePhaseTarget();
          sliceCur = tgt.slice;
          collapseCur = tgt.collapse;
        }
        syncControls();
        draw();
      });
    }

    let cssW = 720;
    let cssH = 320;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      cssW = Math.max(280, Math.floor(rect.width));
      cssH = cssW < 560 ? 350 : 300;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function draw() {
      const c = palette();
      const compact = cssW < 560;
      const s = easeInOut(clamp01(sliceCur));
      const k = easeInOut(clamp01(collapseCur));

      // Clear background
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, cssW, cssH);

      // Subtle dot grid
      ctx.fillStyle = c.grid;
      for (let gx = 16; gx < cssW; gx += 24) {
        for (let gy = 16; gy < cssH; gy += 24) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // Layout regions: dependency panel (left on desktop, top on mobile) + state graph
      const depBox = compact
        ? { x: 14, y: 12, w: cssW - 28, h: 92 }
        : { x: 18, y: 20, w: Math.min(240, cssW * 0.31), h: cssH - 40 };

      const graphBox = compact
        ? { x: 16, y: 118, w: cssW - 32, h: cssH - 132 }
        : {
            x: depBox.x + depBox.w + 22,
            y: 22,
            w: cssW - (depBox.x + depBox.w + 38),
            h: cssH - 44,
          };

      // ── 1. Dependency / Cone-of-Influence panel ─────────────────────────────
      ctx.save();
      roundedRect(ctx, depBox.x, depBox.y, depBox.w, depBox.h, 10);
      ctx.fillStyle = c.pillBg;
      ctx.fill();
      ctx.strokeStyle = c.pillBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      const mono = '600 12px SFMono-Regular, ui-monospace, Menlo, monospace';
      const monoSmall = '500 11px SFMono-Regular, ui-monospace, Menlo, monospace';
      const sansBold = '700 11px ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif';

      if (!compact) {
        // Vertical layout inside left panel
        const pad = 14;
        const innerW = depBox.w - pad * 2;

        // Invariant card at top
        ctx.fillStyle = c.ink3;
        ctx.font = sansBold;
        ctx.fillText('INVARIANT', depBox.x + pad, depBox.y + 24);

        const invY = depBox.y + 32;
        const invH = 38;
        roundedRect(ctx, depBox.x + pad, invY, innerW, invH, 8);
        ctx.fillStyle = s > 0.1 ? c.tealSoft : c.nodeBg;
        ctx.fill();
        ctx.strokeStyle = s > 0.1 ? c.teal : c.pillBorder;
        ctx.lineWidth = s > 0.1 ? 1.5 : 1;
        ctx.stroke();

        ctx.fillStyle = c.ink;
        ctx.font = mono;
        const invText = retriesInCone ? 'val <= 2 && retries < 4' : 'val <= 2';
        ctx.fillText(invText, depBox.x + pad + 10, invY + 23);

        // State fields below
        ctx.fillStyle = c.ink3;
        ctx.font = sansBold;
        ctx.fillText('STATE FIELDS', depBox.x + pad, depBox.y + 114);

        // Field 1: val (always in cone)
        const f1Y = depBox.y + 124;
        const fH = 42;
        roundedRect(ctx, depBox.x + pad, f1Y, innerW, fH, 8);
        ctx.fillStyle = s > 0.1 ? c.tealSoft : c.nodeBg;
        ctx.fill();
        ctx.strokeStyle = s > 0.1 ? c.teal : c.pillBorder;
        ctx.lineWidth = s > 0.1 ? 1.5 : 1;
        ctx.stroke();

        ctx.fillStyle = c.ink;
        ctx.font = mono;
        ctx.fillText('val: 0..=2', depBox.x + pad + 10, f1Y + 18);
        ctx.fillStyle = s > 0.1 ? c.teal : c.ink3;
        ctx.font = monoSmall;
        ctx.fillText(s > 0.1 ? 'kept (in cone)' : '3 values', depBox.x + pad + 10, f1Y + 33);

        // Field 2: retries (dead unless retriesInCone)
        const f2Y = depBox.y + 178;
        const f2Dead = s > 0.1 && !retriesInCone;
        const f2Kept = s > 0.1 && retriesInCone;
        roundedRect(ctx, depBox.x + pad, f2Y, innerW, fH, 8);
        ctx.fillStyle = f2Dead ? c.amberSoft : f2Kept ? c.tealSoft : c.nodeBg;
        ctx.fill();
        ctx.strokeStyle = f2Dead ? c.amber : f2Kept ? c.teal : c.pillBorder;
        ctx.lineWidth = s > 0.1 ? 1.5 : 1;
        ctx.stroke();

        ctx.save();
        ctx.globalAlpha = f2Dead ? lerp(1, 0.55, k) : 1;
        ctx.fillStyle = c.ink;
        ctx.font = mono;
        const rText = 'retries: 0..=3';
        ctx.fillText(rText, depBox.x + pad + 10, f2Y + 18);
        if (f2Dead) {
          const tw = ctx.measureText(rText).width;
          ctx.strokeStyle = c.amber;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(depBox.x + pad + 10, f2Y + 14);
          ctx.lineTo(depBox.x + pad + 10 + tw * s, f2Y + 14);
          ctx.stroke();
        }
        ctx.fillStyle = f2Dead ? c.amber : f2Kept ? c.teal : c.ink3;
        ctx.font = monoSmall;
        ctx.fillText(
          f2Dead ? (k > 0.5 ? 'dropped during search' : 'dead (unused)') : f2Kept ? 'kept (in cone)' : '4 values',
          depBox.x + pad + 10,
          f2Y + 33,
        );
        ctx.restore();

        // Dependency wire from invariant -> val
        const wireX = depBox.x + pad + 20;
        drawArrow(ctx, wireX, invY + invH + 2, wireX, f1Y - 3, c.teal, 0.25 + 0.75 * s, 1.75, false);

        // If retriesInCone, also draw wire on right side from invariant -> retries
        if (retriesInCone && s > 0.05) {
          const rx = depBox.x + depBox.w - pad - 14;
          ctx.save();
          ctx.strokeStyle = c.teal;
          ctx.globalAlpha = 0.85 * s;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(rx, invY + invH + 2);
          ctx.lineTo(rx, f2Y - 4);
          ctx.stroke();
          ctx.restore();
          drawArrow(ctx, rx, f2Y - 12, rx, f2Y - 3, c.teal, 0.85 * s, 1.5, false);
        }
      } else {
        // Compact horizontal strip on mobile
        const pad = 10;
        ctx.fillStyle = c.ink3;
        ctx.font = sansBold;
        ctx.fillText(retriesInCone ? 'INVARIANT: val <= 2 && retries < 4' : 'INVARIANT: val <= 2', depBox.x + pad, depBox.y + 20);

        const halfW = (depBox.w - pad * 3) / 2;
        const fy = depBox.y + 30;
        const fh = 48;
        // val
        roundedRect(ctx, depBox.x + pad, fy, halfW, fh, 8);
        ctx.fillStyle = s > 0.1 ? c.tealSoft : c.nodeBg;
        ctx.fill();
        ctx.strokeStyle = s > 0.1 ? c.teal : c.pillBorder;
        ctx.stroke();
        ctx.fillStyle = c.ink;
        ctx.font = mono;
        ctx.fillText('val: 0..=2', depBox.x + pad + 8, fy + 20);
        ctx.fillStyle = s > 0.1 ? c.teal : c.ink3;
        ctx.font = monoSmall;
        ctx.fillText(s > 0.1 ? 'in cone' : '3 values', depBox.x + pad + 8, fy + 37);

        // retries
        const f2x = depBox.x + pad * 2 + halfW;
        const f2Dead = s > 0.1 && !retriesInCone;
        const f2Kept = s > 0.1 && retriesInCone;
        roundedRect(ctx, f2x, fy, halfW, fh, 8);
        ctx.fillStyle = f2Dead ? c.amberSoft : f2Kept ? c.tealSoft : c.nodeBg;
        ctx.fill();
        ctx.strokeStyle = f2Dead ? c.amber : f2Kept ? c.teal : c.pillBorder;
        ctx.stroke();
        ctx.fillStyle = c.ink;
        ctx.font = mono;
        ctx.fillText('retries: 0..=3', f2x + 8, fy + 20);
        ctx.fillStyle = f2Dead ? c.amber : f2Kept ? c.teal : c.ink3;
        ctx.font = monoSmall;
        ctx.fillText(f2Dead ? 'projected out' : f2Kept ? 'in cone' : '4 values', f2x + 8, fy + 37);
      }
      ctx.restore();

      // ── 2. Animated State Graph ─────────────────────────────────────────────
      const leftMargin = 54;
      const rightMargin = 22;
      const topMargin = 28;
      const bottomMargin = 32;
      const innerX = graphBox.x + leftMargin;
      const innerY = graphBox.y + topMargin;
      const innerW = Math.max(140, graphBox.w - leftMargin - rightMargin);
      const innerH = Math.max(120, graphBox.h - topMargin - bottomMargin);

      const colX = (vi) => innerX + (vi / (VALS.length - 1)) * innerW;
      // Row 0 (retries=0) sits at bottom, retries=3 at top
      const fullRowY = (ri) => innerY + ((RETRIES.length - 1 - ri) / (RETRIES.length - 1)) * innerH;
      const mergedY = innerY + innerH * 0.56;
      const nodeY = (ri) => lerp(fullRowY(ri), mergedY, k);

      const nodeR = compact ? 16 : 19;

      // Axis labels
      ctx.save();
      ctx.font = monoSmall;
      ctx.fillStyle = c.ink3;
      ctx.textAlign = 'center';
      for (let vi = 0; vi < VALS.length; vi++) {
        ctx.fillText(`val = ${VALS[vi]}`, colX(vi), graphBox.y + graphBox.h - 6);
      }
      // Row labels (fade out as retries collapses)
      ctx.textAlign = 'right';
      const rowLabelAlpha = 1 - k * 0.92;
      if (rowLabelAlpha > 0.04) {
        ctx.globalAlpha = rowLabelAlpha;
        for (let ri = 0; ri < RETRIES.length; ri++) {
          ctx.fillStyle = !retriesInCone && s > 0.1 && ri > 0 ? c.amber : c.ink3;
          ctx.fillText(`r=${RETRIES[ri]}`, innerX - nodeR - 10, nodeY(ri) + 4);
        }
      }
      ctx.restore();

      // Vertical collapse guides in Phase 2/3
      if (!retriesInCone && s > 0.05) {
        ctx.save();
        for (let vi = 0; vi < VALS.length; vi++) {
          const x = colX(vi);
          const topY = nodeY(RETRIES.length - 1);
          const botY = nodeY(0);
          if (Math.abs(botY - topY) > 6) {
            roundedRect(ctx, x - nodeR - 6, topY - nodeR - 4, (nodeR + 6) * 2, botY - topY + (nodeR + 4) * 2, 14);
            ctx.fillStyle = c.tealSoft;
            ctx.globalAlpha = 0.35 * s * (1 - k * 0.65);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Draw vertical retry edges (r -> r+1) — fade out as k -> 1
      const vertAlpha = (1 - k * 1.15);
      if (vertAlpha > 0.02) {
        for (let vi = 0; vi < VALS.length; vi++) {
          const x = colX(vi);
          for (let ri = 0; ri < RETRIES.length - 1; ri++) {
            const y1 = nodeY(ri) - nodeR - 2;
            const y2 = nodeY(ri + 1) + nodeR + 3;
            const col = !retriesInCone && s > 0.1 ? c.edgeDead : c.edge;
            drawArrow(ctx, x, y1, x, y2, col, clamp01(vertAlpha) * 0.85, 1.4, !retriesInCone && s > 0.1);
          }
        }
      }

      // Draw horizontal step edges (val -> val+1)
      for (let ri = 0; ri < RETRIES.length; ri++) {
        const alpha = ri === 0 ? 1 : clamp01(1 - k * 1.1);
        if (alpha <= 0.02) continue;
        const y = nodeY(ri);
        const col = ri === 0 && (s > 0.1 || k > 0.1) ? c.edgeActive : c.edge;
        const w = ri === 0 ? 1.8 : 1.3;
        for (let vi = 0; vi < VALS.length - 1; vi++) {
          drawArrow(ctx, colX(vi) + nodeR + 3, y, colX(vi + 1) - nodeR - 4, y, col, alpha * 0.9, w, false);
        }
      }

      // Draw nodes (upper rows first so canonical row 0 renders cleanly on top as they merge)
      for (let ri = RETRIES.length - 1; ri >= 0; ri--) {
        const isCanonical = ri === 0;
        const fade = isCanonical ? 1 : clamp01(1 - k * 1.05);
        if (fade <= 0.02) continue;

        for (let vi = 0; vi < VALS.length; vi++) {
          const x = colX(vi);
          const y = nodeY(ri);

          // BFS wavefront glow in phase 0
          const waveDist = (vi + ri) / 5;
          const waveHit = phase === 0 && !prefersReducedMotion()
            ? Math.max(0, 1 - Math.abs(bfsPulse - waveDist) * 3.8)
            : 0;

          const isRedundant = !retriesInCone && !isCanonical && s > 0.1;
          const isProjected = !retriesInCone && isCanonical && k > 0.5;

          ctx.save();
          ctx.globalAlpha = fade;

          // Subtle halo
          if (waveHit > 0.05 || isProjected) {
            ctx.beginPath();
            ctx.arc(x, y, nodeR + 5 + waveHit * 3, 0, Math.PI * 2);
            ctx.fillStyle = c.tealGlow;
            ctx.globalAlpha = fade * (isProjected ? 0.55 * k : 0.65 * waveHit);
            ctx.fill();
            ctx.globalAlpha = fade;
          }

          ctx.beginPath();
          ctx.arc(x, y, nodeR, 0, Math.PI * 2);
          ctx.fillStyle = isRedundant ? c.amberSoft : isCanonical && s > 0.1 ? c.tealSoft : c.nodeBg;
          ctx.fill();
          ctx.strokeStyle = isRedundant ? c.amber : isCanonical && s > 0.1 ? c.teal : waveHit > 0.2 ? c.teal : c.edge;
          ctx.lineWidth = isCanonical && s > 0.1 ? 2 : 1.5;
          ctx.stroke();

          // Node label
          ctx.fillStyle = isRedundant ? c.amber : c.ink;
          ctx.font = compact ? '600 10px SFMono-Regular, ui-monospace, Menlo, monospace' : '600 11px SFMono-Regular, ui-monospace, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const label = isCanonical && k > 0.65 && !retriesInCone ? `v=${VALS[vi]}` : `${VALS[vi]},${RETRIES[ri]}`;
          ctx.fillText(label, x, y + 0.5);
          ctx.restore();
        }
      }

      // Top-right legend inside graph region
      ctx.save();
      ctx.font = monoSmall;
      ctx.textAlign = 'right';
      ctx.fillStyle = !retriesInCone && k > 0.65 ? c.teal : c.ink3;
      const graphTag = !retriesInCone && k > 0.65
        ? 'projected graph: 3 states'
        : 'full graph: 12 states (val, retries)';
      ctx.fillText(graphTag, graphBox.x + graphBox.w - 4, graphBox.y + 10);
      ctx.restore();
    }

    function tick(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (inView) {
        if (playing && !prefersReducedMotion()) {
          phaseElapsed += dt;
          if (phase === 0) {
            bfsPulse = (phaseElapsed / PHASE_DURATIONS[0]) * 1.25;
          }
          if (phaseElapsed >= PHASE_DURATIONS[phase]) {
            phase = (phase + 1) % 3;
            phaseElapsed = 0;
            bfsPulse = 0;
            syncControls();
          }
        }

        const tgt = effectivePhaseTarget();
        const speed = prefersReducedMotion() ? 1 : 1 - Math.exp(-dt * 6.5);
        const prevS = sliceCur;
        const prevK = collapseCur;
        sliceCur += (tgt.slice - sliceCur) * speed;
        collapseCur += (tgt.collapse - collapseCur) * speed;
        if (Math.abs(tgt.slice - sliceCur) < 0.001) sliceCur = tgt.slice;
        if (Math.abs(tgt.collapse - collapseCur) < 0.001) collapseCur = tgt.collapse;

        if (playing || prevS !== sliceCur || prevK !== collapseCur) {
          draw();
        }
      }
      requestAnimationFrame(tick);
    }

    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement);

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          inView = entries.some((e) => e.isIntersecting);
        },
        { threshold: 0.05 },
      );
      io.observe(root);
    }

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
    syncControls();
    resize();
    requestAnimationFrame(tick);
  }

  for (const root of roots) initCoiViz(root);
})();
