// The owner workspace supplies the sources, selection and review actions.
(function () {
  'use strict';
  const paths = {
    trends: 'M3 18 10 11l4 4 7-9m-7 0h7v7',
    pinterest: 'M9 21 12 9m-4 6C4 11 7 4 13 4c5 0 8 4 6 9-1 4-6 6-8 2',
    google: 'M16.5 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15 15l6 6',
    bing: 'M6 3v15l5 3 8-5-2-6-5-2 2 5 3 1-7 4V5Z',
    youtube: 'M5 5.5h14q3 0 3 6.5t-3 6.5H5q-3 0-3-6.5t3-6.5ZM10 9v6l5-3Z',
    instagram: 'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5Zm8 9a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm1-5h.1',
    x: 'M4 4h5l11 16h-5ZM4 20l6.6-7.1M13.5 10 19 4',
    amazon: 'M5 8h14l1 13H4ZM9 9V6a3 3 0 1 1 6 0v3M8 15q4 4 8 0',
    refresh: 'M20 10a8 8 0 1 0-2 7M20 4v6h-6',
    close: 'M5 5l14 14M19 5 5 19',
    link: 'M6 18 18 6M7 6h11v11',
    edit: 'm4 15 11-11q2-2 4 0t0 4L8 19l-5 1Zm9-9 4 4',
    add: 'M5 12h14M12 5v14',
    check: 'm4 12 5 5L20 6',
    previous: 'M15 5 8 12l7 7',
    next: 'm9 5 7 7-7 7',
    pause: 'M8 6v12M16 6v12',
    play: 'M7 5v14l11-7Z',
    radar: 'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8'
  };
  const icon = key => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    (Object.hasOwn(paths, key) ? paths[key] : paths.radar) + '"/></svg>';
  const control = (action, symbol, label, show = false) => '<button type="button" data-mr="' + action +
    '" aria-label="' + label + '" title="' + label + '">' + icon(symbol) +
    (show ? '<span>' + label + '</span>' : '') + '</button>';
  const calendar = new Intl.DateTimeFormat('en-US', {timeZone:'America/Chicago',month:'short',day:'numeric',year:'numeric'});
  const clock = new Intl.DateTimeFormat('en-US', {timeZone:'America/Chicago',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  function showDate(node, value, empty) {
    const day = /^\d{4}-\d\d-\d\d$/.test(value);
    const date = value && new Date(day ? value + 'T12:00Z' : value);
    node.removeAttribute('datetime');
    if (!date || !Number.isFinite(date.valueOf())) {
      node.textContent = empty;
      return;
    }
    node.dateTime = day ? value : date.toISOString();
    node.textContent = calendar.format(date);
    if (!day) {
      const time = document.createElement('small');
      time.textContent = clock.format(date);
      node.append(' ', time);
    }
  }
  function link(node, url) {
    node.removeAttribute('href');
    node.hidden = true;
    if (!url) return;
    try {
      const address = new URL(url);
      if (address.protocol !== 'https:' || address.username || address.password) return;
      node.href = address.href;
      node.hidden = false;
    } catch { /* Invalid sources still have a useful offline view. */ }
  }

  // Positions identify sources, not relative demand. A lit contact means a nonempty saved set.
  const frame = `
    <header class="mr-heading">
      <h1 tabindex="-1">Market Radar</h1>
      <div class="mr-rule"></div>
      ${control('refresh','refresh','Refresh',true)}${control('close','close','Close Market Radar')}
    </header>
    <p class="mr-notice" role="status" hidden></p>
    <div class="mr-main">
      <div class="mr-sources">
        <div class="mr-label">Sources <span class="mr-count"></span></div>
        <nav class="mr-list" aria-label="Market sources"></nav>
      </div>
      <div class="mr-chart">
        <div class="mr-dial">
          <svg class="mr-grid" viewBox="-180 -180 360 360" aria-hidden="true">
            <circle r="170" stroke-dasharray="1 4.34" stroke-width="5"/>
            <circle r="165"/><circle r="155" stroke-dasharray="104 17.74" stroke-width="2"/>
            <circle r="130"/><circle r="101"/><circle r="79" stroke-dasharray="2 3"/><circle r="59"/>
            <path d="M-165 0H165M0 -165V165M-117 -117 117 117M-117 117 117 -117"/>
            <path class="mr-poles" d="M-176 0h14M176 0h-14M0 -176v14M0 176v-14"/>
          </svg>
          <div class="mr-sector"></div>
          <div class="mr-total"><strong></strong><span></span></div>
          <div class="mr-stations"></div>
        </div>
        <div class="mr-caption"></div>
      </div>
      <section class="mr-focus" aria-label="Source details">
        <div class="mr-row mr-title">
          <h2></h2>
          <a class="mr-site" target="_blank" rel="noopener noreferrer"><span></span>${icon('link')}</a>
        </div>
        <div class="mr-row mr-check">
          <p class="mr-status"></p>
          ${control('review','check','Mark reviewed',true)}
        </div>
        <p class="mr-coverage"></p>
        <div class="mr-row mr-index">
          <h3 class="mr-label">Signals</h3><span class="mr-position"></span>
          <div class="mr-transport">
            ${control('previous','previous','Previous signal')}
            ${control('pause','pause','Pause rotation')}
            ${control('next','next','Next signal')}
          </div>
          ${control('add','add','Add signal',true)}
        </div>
        <article class="mr-signal">
          <time class="mr-date"></time>
          <h4></h4>
          <p class="mr-detail"></p>
          <div class="mr-links">
            ${control('investigate','radar','Investigate',true)}
            <a class="mr-report" target="_blank" rel="noopener noreferrer">Open signal ${icon('link')}</a>
          </div>
        </article>
        <dl class="mr-dates">
          <div><dt>Last check</dt><dd><time class="mr-last"></time></dd></div>
          <div><dt class="mr-when">Next check</dt><dd><time class="mr-next"></time></dd></div>
          <div><dt>Frequency</dt><dd class="mr-rate"></dd></div>
        </dl>
        <div class="mr-row">
          <h3 class="mr-label">Watchlist</h3>${control('edit','edit','Edit watchlist',true)}
        </div>
        <ul class="mr-terms"></ul>
      </section>
    </div>`;

  function create({root, onAction}) {
    const board = document.createElement('div');
    board.className = 'mr-board';
    board.innerHTML = frame;
    root.replaceChildren(board);
    const find = selector => board.querySelector(selector);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const list = find('.mr-list'), stations = find('.mr-stations'), focus = find('.mr-focus');
    const transport = find('.mr-transport'), pause = find('[data-mr=pause]');
    let state = {}, selected, index, timer, hover = false, destroyed = false;

    function canRotate() {
      return !destroyed && !document.hidden && !state.editing && !state.paused && !state.loading &&
        !motion.matches && !hover && !board.querySelector(':is(button,a):focus-visible') && selected?.signals?.length > 1;
    }
    function rotate() {
      clearTimeout(timer);
      if (!canRotate()) return;
      timer = setTimeout(() => {
        if (canRotate() && board.getClientRects().length)
          onAction('signal', (index + 1) % selected.signals.length, {automatic:true});
      }, 10000);
    }
    function buildSources(sources) {
      list.replaceChildren();
      stations.replaceChildren();
      sources.forEach((source, i) => {
        const entry = document.createElement('button');
        entry.type = 'button';
        entry.dataset.mr = 'select';
        entry.dataset.id = source.id;
        entry.innerHTML = icon(source.id) + '<span><strong></strong><small></small></span><span class="mr-n"></span>';
        list.append(entry);
        const station = document.createElement('button');
        station.type = 'button';
        station.dataset.mr = 'select';
        station.dataset.id = source.id;
        station.innerHTML = icon(source.id);
        const angle = i * Math.PI * 2 / sources.length;
        station.style.left = (50 + 36.1 * Math.sin(angle)) + '%';
        station.style.top = (50 - 36.1 * Math.cos(angle)) + '%';
        station.style.setProperty('--bearing', (i * 360 / sources.length) + 'deg');
        stations.append(station);
      });
    }
    function render(stateIn) {
      if (destroyed) return;
      state = stateIn;
      const sources = state.sources || [];
      const previousId = selected?.id, previousIndex = index;
      selected = sources.find(s => s.id === state.selectedId) || sources[0];
      const notice = find('.mr-notice');
      notice.textContent = state.error || (state.loading ? 'Loading saved signals…' : !selected ? 'No sources available.' : '');
      notice.hidden = !notice.textContent;
      find('[data-mr=refresh]').disabled = !!state.loading;
      find('.mr-main').hidden = !selected;
      if (!selected) { rotate(); return; }

      let total = 0, active = 0;
      if (list.children.length !== sources.length ||
          sources.some((source, i) => list.children[i].dataset.id !== source.id)) buildSources(sources);
      sources.forEach((source, i) => {
        const entry = list.children[i], station = stations.children[i], n = source.signals?.length || 0;
        const label = source.name + ', ' + n + (n === 1 ? ' signal' : ' signals');
        entry.querySelector('strong').textContent = source.name;
        entry.querySelector('small').textContent = [source.mode === 'manual' ? 'Manual' : '', source.frequency].filter(Boolean).join(' · ');
        entry.querySelector('.mr-n').textContent = n || '–';
        station.title = label;
        station.setAttribute('aria-label', label);
        entry.setAttribute('aria-pressed', String(source === selected));
        station.setAttribute('aria-pressed', String(source === selected));
        station.classList.toggle('has-signals', n > 0);
        if (n) active++;
        total += n;
      });
      find('.mr-count').textContent = sources.length;
      find('.mr-total strong').textContent = total;
      find('.mr-total span').textContent = total === 1 ? 'signal' : 'signals';
      find('.mr-caption').textContent = active ? active + ' of ' + sources.length + ' sources with signals' : 'Select a source to review';
      find('.mr-sector').style.transform = 'rotate(' + sources.indexOf(selected) * 360 / sources.length + 'deg)';

      const manual = selected.mode === 'manual';
      find('h2').textContent = selected.name;
      find('.mr-site span').textContent = selected.linkLabel || 'Visit source';
      link(find('.mr-site'), selected.url);
      find('[data-mr=review]').hidden = !manual;
      find('.mr-status').textContent = selected.status || (manual ? 'Manual review' : '');
      find('.mr-coverage').textContent = selected.coverage || '';
      find('.mr-when').textContent = manual ? 'Next review' : 'Next check';
      showDate(find('.mr-last'), selected.lastCheck, 'No record');
      showDate(find('.mr-next'), selected.nextCheck, 'Not set');
      find('.mr-rate').textContent = selected.frequency || 'Not set';
      const terms = find('.mr-terms');
      const watchlist = selected.watchlist || [];
      const signature = JSON.stringify([selected.id,watchlist]);
      if (terms.dataset.list !== signature) {
        terms.dataset.list = signature;
        terms.replaceChildren(...(watchlist.length ? watchlist : ['No topics yet']).map((term,i) => {
        const li = document.createElement('li');
        if (watchlist.length) {
          const button = document.createElement('button');
          button.type='button';
          button.dataset.mr='topic';
          button.dataset.index=String(i);
          button.textContent=term+' ↗';
          button.setAttribute('aria-label','Look up topic '+(i+1)+' on '+selected.name+' · '+term);
          button.title='Open a search for this topic';
          li.append(button);
        } else li.textContent = term;
        return li;
        }));
      }
      terms.classList.toggle('mr-empty', !watchlist.length);
      const signals = selected.signals || [];
      index = signals[state.signalIndex] ? state.signalIndex : 0;
      const signal = signals[index];
      transport.hidden = signals.length < 2;
      find('.mr-position').textContent = signals.length ? (index + 1) + ' / ' + signals.length : '';
      pause.hidden = motion.matches;
      const label = state.paused ? 'Resume rotation' : 'Pause rotation';
      pause.title = label;
      pause.setAttribute('aria-label', label);
      pause.innerHTML = icon(state.paused ? 'play' : 'pause');
      showDate(find('.mr-date'), signal?.date, '');
      find('h4').textContent = signal ? signal.title : 'No saved signals';
      find('.mr-detail').textContent = signal ? signal.detail || '' :
        'Use Add signal to save an observation from ' + selected.name + '.';
      find('.mr-links').hidden = !signal;
      link(find('.mr-report'), signal?.url);
      if (previousId === selected.id && previousIndex !== index && !motion.matches)
        find('.mr-signal').animate([{opacity:.55},{opacity:1}], {duration:330,easing:'ease-out'});
      if (previousId !== selected.id) {
        terms.scrollTop = focus.scrollTop = 0;
        if (previousId) list.children[sources.indexOf(selected)].scrollIntoView({block:'nearest',inline:'nearest'});
      }
      rotate();
    }
    board.addEventListener('click', event => {
      const button = event.target.closest('button[data-mr]');
      if (!button || !board.contains(button)) return;
      const action = button.dataset.mr;
      if (action === 'select') onAction(action, button.dataset.id);
      else if (action === 'topic') onAction('topic', Number(button.dataset.index));
      else if (action === 'edit' || action === 'review') onAction(action, selected.id);
      else if (action === 'investigate') onAction(action, index);
      else if (action === 'pause') onAction(action, !state.paused);
      else if (action === 'previous' || action === 'next') {
        const count = selected.signals.length;
        onAction('signal', (index + (action === 'next' ? 1 : -1) + count) % count);
      } else onAction(action);
    });
    board.addEventListener('focusin', rotate);
    board.addEventListener('focusout', () => queueMicrotask(rotate));
    const article=find('.mr-signal');
    article.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hover = true; rotate(); } });
    article.addEventListener('pointerleave', () => { hover = false; rotate(); });
    document.addEventListener('visibilitychange', rotate);
    const motionChanged = () => { pause.hidden = motion.matches; rotate(); };
    motion.addEventListener('change', motionChanged);
    function destroy() {
      destroyed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', rotate);
      motion.removeEventListener('change', motionChanged);
      board.remove();
    }
    return {render, destroy};
  }

  window.MarketRadar = {create};
}());
