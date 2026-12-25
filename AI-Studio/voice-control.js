(() => {
  const button = document.getElementById('desktop-voice');
  const chat = document.getElementById('desktop-chat');
  const label = document.getElementById('desktop-voice-label');
  const status = document.getElementById('desktop-voice-status');
  let request = 0, preparing = false;

  function reflect(state, microphone) {
    const active = Boolean(window.vibeIsActive?.());
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active || preparing ? 'Stop or cancel voice conversation' : 'Start a live voice conversation');
    label.textContent = preparing ? 'Cancel' : active ? (state === 'connecting' ? 'Cancel voice' : 'Stop voice') : 'Talk to AI';
    chat.hidden = !active;
    status.textContent = preparing ? 'Opening voice…' : active && microphone ? 'Microphone on' : state === 'error' ? document.getElementById('vibe-voice-status').textContent : '';
  }
  window.voiceCancelPendingStart = () => { request++; preparing = false; reflect(); };
  window.addEventListener('vibe-state', event => reflect(event.detail?.state, event.detail?.microphone));
  document.getElementById('vibe-logout').addEventListener('click', () => window.voiceCancelPendingStart());
  chat.addEventListener('click', () => window.dotShowConversation?.());
  button.addEventListener('click', async () => {
    if (preparing) { window.voiceCancelPendingStart(); return; }
    if (window.vibeIsActive?.()) {
      window.voiceCancelPendingStart();
      window.vibeStop();
      document.getElementById('vibe-voice-status').textContent = 'Voice session stopped.';
      return;
    }
    const pending = ++request;
    preparing = true;
    reflect();
    try { await window.vibeOpen?.(); }
    catch (_) {
      if (pending !== request) return;
      preparing = false; reflect(); status.textContent = 'Could not open voice. Try again.';
      return;
    }
    if (pending !== request) return;
    preparing = false;
    if (document.getElementById('vibe-workspace').hidden) {
      reflect();
      window.dotShowConversation?.();
      status.textContent = 'Sign in to start voice.';
      return;
    }
    if (!window.vibeIsActive?.()) document.getElementById('vibe-talk').click();
    else reflect();
  });
})();
