// Keep the browser's one-use install offer in memory until the owner clicks.
(() => {
  'use strict';
  const button = document.getElementById('ava-install');
  const note = button?.querySelector('small');
  if (!note) return;
  const standalone = matchMedia('(display-mode: standalone)');
  const guide = 'Chrome menu → Cast, save, and share → Install page as app';
  const ready = note.textContent;
  let offer = null;
  let installed = false;

  function update() {
    button.hidden = installed || standalone.matches || navigator.standalone === true;
    if (button.hidden) offer = null;
    if (!button.disabled) note.textContent = offer ? ready : guide;
  }
  note.setAttribute('aria-live', 'polite');
  standalone.addEventListener?.('change', update);
  window.addEventListener('appinstalled', () => {
    installed = true;
    update();
  });
  window.addEventListener('beforeinstallprompt', event => {
    if (button.hidden || typeof event.prompt !== 'function') return;
    event.preventDefault();
    offer = event;
    update();
  });
  button.addEventListener('click', async () => {
    if (button.hidden || button.disabled) return;
    if (!offer) {
      note.textContent = guide + '. Choose Install to confirm, or use the install icon in the address bar.';
      return;
    }
    const request = offer;
    offer = null;
    button.disabled = true;
    note.textContent = 'Choose Install in your browser to continue.';
    try {
      const choice = await request.prompt() || await request.userChoice;
      if (choice?.outcome === 'accepted') installed = true;
    } catch {
      // A stale prompt can fail. Keep the browser menu instructions available.
    } finally {
      button.disabled = false;
      update();
    }
  });
  update();
})();
