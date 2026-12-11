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

// 1:1 real-time wall-clock replay animation for the hero benchmark chart:
// a checker that took 0.136 s finishes in 0.136 s while one that took 49.5 s runs for 49.5 s.
// Uses SVG presentation attributes (setAttribute) only — 100% strict CSP style-src 'self' compliant.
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

  const totalSecs = Math.max(...rows.map((r) => Number(r.dataset.secs || 0)), 0.001);

  const renderAt = (elapsedSecs) => {
    for (const row of rows) {
      const secs = Math.max(Number(row.dataset.secs || 0), 0.001);
      const rect = row.querySelector('[data-bar-rect]');
      const badge = row.querySelector('[data-bar-badge]');
      const val = row.querySelector('[data-bar-val]');
      if (!rect || !val) continue;

      const targetW = Number(rect.dataset.targetW || 0);
      const p = Math.min(1, elapsedSecs / secs);
      const curW = p <= 0 ? 0 : Math.max(6, targetW * p);
      rect.setAttribute('width', curW.toFixed(1));
      val.textContent = fmtTime(Math.min(secs, elapsedSecs));
      row.classList.toggle('is-done', p >= 1);
      if (badge) {
        badge.classList.toggle('is-pending', p < 1);
      }
    }
  };

  if (reducedMotion()) {
    renderAt(totalSecs);
    return;
  }

  const start = performance.now();
  const tick = (now) => {
    if (panel.hidden) {
      activeFrames.delete(panel);
      return;
    }
    const elapsedSecs = (now - start) / 1000;
    renderAt(elapsedSecs);
    if (elapsedSecs < totalSecs) {
      activeFrames.set(panel, requestAnimationFrame(tick));
    } else {
      activeFrames.delete(panel);
    }
  };
  renderAt(0);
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
