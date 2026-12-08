const widget = window.chrome?.webview;
const notify = message => widget?.postMessage(message);
widget?.addEventListener('message', event => {
  if (room && /^focus:(email|project|weather(?:back|[0-4])|sto(?:back|[0-5])|player[0-9]{1,12}|bengals(?:back|[0-4])|kyle[0-9]+|story[0-2]|mail[0-6])$/.test(event.data))
    room.localParticipant.publishData(new TextEncoder().encode(event.data.slice(6)), {reliable:true, topic:'dot.focus'}).catch(()=>{});
  if (event.data === 'mute') mute.click();
});
const button = document.querySelector('#talk');
const status = document.querySelector('#status');
const mute = document.querySelector('#mute');
let room;
mute.onclick = async () => {
  const current = room;
  if (!current) return;
  mute.disabled = true;
  try {
    const enable = !current.localParticipant.isMicrophoneEnabled;
    await current.localParticipant.setMicrophoneEnabled(enable);
    if (room === current) { mute.textContent = enable ? 'Mute' : 'Unmute'; notify(enable ? 'unmuted' : 'muted'); }
  } catch {
    if (room === current) status.textContent = 'Microphone change failed. End the call to disconnect.';
  } finally { mute.disabled = false; }
};

function reset(message) {
  room = undefined;
  mute.hidden = true;
  button.textContent = 'Talk to Ava';
  status.textContent = message;
}

button.onclick = async () => {
  button.disabled = true;
  let next;
  try {
    if (room) {
      await room.disconnect();
      reset('Conversation ended');
      return;
    }

    status.textContent = 'Connecting…';
    const { Room, RoomEvent, Track } = window.LivekitClient;
    next = new Room();
    room = next;
    let inboxPreview=[];
    next.on(RoomEvent.DataReceived, (payload, participant, kind, topic) => {
      if (room !== next) return;
      if (topic === 'dot.citations') { notify('citations:' + new TextDecoder().decode(payload)); return; }
      if (topic !== 'dot.card') return;
      const id = new TextDecoder().decode(payload);
      if (['cue:orange','cue:red','cue:clear'].includes(id)) { notify(id); return; }
      if (id.startsWith('board:')) { notify(id); return; }
      if (id.startsWith('{')) {
        const { action, rows } = JSON.parse(id);
        if ((['samples','open_inbox','priority','news'].includes(action) || /^detail[0-6]$/.test(action)) && Array.isArray(rows))
          notify((action === 'samples' ? 'inbox' : action) + ':' + JSON.stringify(rows));
        return;
      }
      if (inboxPreview.length && id === 'inbox') { notify('inbox:' + JSON.stringify(inboxPreview)); return; }
      if (id === 'inbox') return;
      if (id === 'email' || id === 'project') notify('card:' + id);
    });
    next.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) {
        const audio = track.attach();
        document.body.append(audio);
        if (room === next) status.textContent = 'Ava is connected';
      }
    });
    next.on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((element) => element.remove());
    });
    next.on(RoomEvent.Disconnected, () => {
      if (room === next) { reset('Disconnected'); notify('ended'); }
    });
    await next.startAudio();

    const post = (path, body = {}) => fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    let response = await post('/session', {workbench:new URLSearchParams(location.search).has('workbench')});
    if (response.status === 403) {
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
      notify('pair:' + code);
      status.textContent = 'First connection: approve ' + code + ' on Jupiter.';
      if (!(await post('/pair', {code})).ok) throw new Error('Pairing declined or timed out.');
      response = await post('/session', {workbench:new URLSearchParams(location.search).has('workbench')});
    }
    if (!response.ok) throw new Error('Could not start a voice session.');
    const { url, token, inbox_preview } = await response.json();
    status.textContent = 'Waiting for Ava…';
    inboxPreview=Array.isArray(inbox_preview)?inbox_preview:[];
    await next.connect(url, token);
    await next.localParticipant.setMicrophoneEnabled(true);
    if (room === next && widget) {
      notify('active');
      let lastState = '';
      let quietTicks = 0;
      const meter = setInterval(() => {
        const local = next.localParticipant;
        const remote = [...next.remoteParticipants.values()];
        const levels = [local, ...remote].map(p => p.audioLevel || 0);
        const speaking = p => p.isSpeaking || p.audioLevel > 0.035;
        let state = 'ready';
        if (local.isMicrophoneEnabled && speaking(local)) state = 'listening';
        else if (remote.some(speaking)) state = 'speaking';
        if (state === 'ready') quietTicks++; else quietTicks = 0;
        if (state !== lastState && (state !== 'ready' || quietTicks >= 3)) {
          notify('orb:' + state);
          lastState = state;
        }
        notify('level:' + Math.round(12 * Math.sqrt(Math.max(...levels))));
      }, 100);
      next.once(RoomEvent.Disconnected, () => clearInterval(meter));
    }
    if (room === next) { button.textContent = 'End conversation'; mute.hidden = false; mute.textContent = 'Mute'; }
  } catch (error) {
    notify(error.name === "NotAllowedError" ? "error:Microphone unavailable" : "error:Could not connect");
    await next?.disconnect();
    reset(error.name === 'NotAllowedError'
      ? 'Allow microphone access to talk to Ava.'
      : 'Could not connect. Check the voice service and try again.');
  } finally {
    button.disabled = false;
  }
};


if (new URLSearchParams(location.search).has('talk')) button.click();
