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

// Copy buttons (install command, agent onboarding prompt, split code-stage snippets).
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const text = button.dataset.copy || '';
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const field = Object.assign(document.createElement('textarea'), { value: text });
      field.style.cssText = 'position:fixed;left:-9999px;opacity:0';
      document.body.append(field);
      field.select();
      copied = document.execCommand('copy');
      field.remove();
    }
    showToast(copied ? button.dataset.toast || 'Copied' : 'Could not copy. Select and copy manually.');
  });
}

// Hero install-target switcher (CLI / Vitest / Tear / Rust).
const installBtn = document.querySelector('[data-install-output]');
const installText = installBtn?.querySelector('.cmd-text');
const installSwitches = [...document.querySelectorAll('[data-install-cmd]')];
for (const sw of installSwitches) {
  sw.addEventListener('click', () => {
    const cmd = sw.dataset.installCmd || '';
    for (const other of installSwitches) {
      other.setAttribute('aria-pressed', String(other === sw));
    }
    if (installBtn && installText) {
      installBtn.dataset.copy = cmd;
      installText.textContent = cmd;
    }
  });
}

// Generic accessible tablist controller (hero chart tabs, integration stage tabs, walkthrough tabs).
for (const list of document.querySelectorAll('[role="tablist"]')) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const show = (tab) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panelId = t.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) panel.hidden = !on;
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
