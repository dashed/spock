// Shared live toast for all copy buttons on the landing page.
const liveToast = document.querySelector('.live-toast');
let toastTimer;
function showToast(message) {
  if (!liveToast) return;
  liveToast.textContent = message;
  liveToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    liveToast.hidden = true;
  }, 2400);
}

// Copy buttons (agent onboarding prompt, split code-stage snippets, install chips).
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const text = button.dataset.copy || '';
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const field = Object.assign(document.createElement('textarea'), { value: text });
      field.setAttribute('aria-hidden', 'true');
      document.body.append(field);
      field.select();
      copied = document.execCommand('copy');
      field.remove();
    }
    showToast(copied ? button.dataset.toast || 'Copied' : 'Could not copy. Select and copy manually.');
  });
}

// AlloyKit-style proportional real-time replay animation for the hero benchmark chart.
// Uses SVG presentation attributes (setAttribute) only — 100% strict CSP style-src 'self' compliant.
const REPLAY_MS = 1150;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmtTime = (secs) =>
  secs < 1
    ? Math.round(secs * 1000) + ' ms'
    : secs >= 100
      ? Math.round(secs).toLocaleString('en-US') + ' s'
      : secs.toFixed(2) + ' s';

const activeFrames = new WeakMap();

function replayPanel(panel) {
  if (!panel || panel.hidden) return;
  const prev = activeFrames.get(panel);
  if (prev) cancelAnimationFrame(prev);

  const rows = [...panel.querySelectorAll('[data-bench-row]')];
  if (rows.length === 0) return;

  const setProgress = (overall) => {
    for (const row of rows) {
      const secs = Number(row.dataset.secs || 0);
      const maxSecs = Math.max(Number(row.dataset.maxSecs || 1), 1e-6);
      const rect = row.querySelector('[data-bar-rect]');
      const badge = row.querySelector('[data-bar-badge]');
      const val = row.querySelector('[data-bar-val]');
      if (!rect || !val) continue;

      const targetW = Number(rect.dataset.targetW || 0);
      // Fast checkers finish first while slower checkers keep racing along the shared axis.
      const barDur = Math.max(0.24, Math.sqrt(secs / maxSecs));
      const p = overall >= 1 ? 1 : easeOutCubic(Math.min(1, overall / barDur));
      const curW = Math.max(p > 0 ? 6 : 0, targetW * p);
      rect.setAttribute('width', curW.toFixed(1));
      val.textContent = fmtTime(secs * p);
      if (badge) {
        badge.classList.toggle('is-pending', p < 0.92);
      }
    }
  };

  if (reducedMotion()) {
    setProgress(1);
    return;
  }

  const start = performance.now();
  const tick = (now) => {
    const overall = Math.min(1, (now - start) / REPLAY_MS);
    setProgress(overall);
    if (overall < 1) {
      activeFrames.set(panel, requestAnimationFrame(tick));
    } else {
      activeFrames.delete(panel);
    }
  };
  setProgress(0);
  activeFrames.set(panel, requestAnimationFrame(tick));
}

// Generic accessible tablist controller (hero chart tabs, integration stage tabs, walkthrough tabs).
for (const list of document.querySelectorAll('[role="tablist"]')) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const show = (tab) => {
    let activePanel = null;
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panelId = t.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) {
        panel.hidden = !on;
        if (on) activePanel = panel;
      }
    }
    if (activePanel && activePanel.classList.contains('hero-chart-body')) {
      replayPanel(activePanel);
    }
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => show(tab));
    tab.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(tab);
      const to = {
        ArrowDown: i + 1,
        ArrowRight: i + 1,
        ArrowUp: i - 1,
        ArrowLeft: i - 1,
        Home: 0,
        End: tabs.length - 1,
      }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = tabs[(to + tabs.length) % tabs.length];
      show(next);
      next.focus();
    });
  }
}

// Wire replay buttons & run initial entrance replay on visible hero chart panel.
for (const btn of document.querySelectorAll('[data-bench-replay]')) {
  btn.addEventListener('click', () => {
    const panel = btn.closest('.hero-chart-body');
    if (panel) replayPanel(panel);
  });
}
const initialHeroPanel = document.querySelector('.hero-chart-body:not([hidden])');
if (initialHeroPanel) replayPanel(initialHeroPanel);

// Mobile Spec / Test pane switcher inside the split code stage.
for (const stage of document.querySelectorAll('[data-code-stage]')) {
  const sideBtns = [...stage.querySelectorAll('.mobile-side-switch button[data-side]')];
  const splits = [...stage.querySelectorAll('.code-split')];
  for (const btn of sideBtns) {
    btn.addEventListener('click', () => {
      const side = btn.dataset.side === 'left' ? 'left' : 'right';
      for (const b of sideBtns) {
        b.setAttribute('aria-pressed', String(b === btn));
      }
      for (const s of splits) {
        s.classList.toggle('mobile-show-left', side === 'left');
        s.classList.toggle('mobile-show-right', side === 'right');
      }
    });
  }
}
