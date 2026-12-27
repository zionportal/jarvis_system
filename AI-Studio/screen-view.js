// The receiving display owns only its reading position. No workspace actions or links.
(function () {
  'use strict';
  const views = new WeakMap();
  const kinds = new Set(['radar', 'day', 'mail', 'email', 'contacts', 'calendar', 'cabinet',
    'campaign', 'research', 'study', 'income', 'audio']);
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
  });
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric'
  });

  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = 'sv-' + cls;
    if (text) node.textContent = text;
    return node;
  }

  function vector(tag, attributes) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function initials(label) {
    const words = label.split('@')[0].trim().split(/\s+/);
    return [words[0], words.length > 1 ? words[words.length - 1] : '']
      .map(word => Array.from(word)[0] || '').join('').toUpperCase();
  }

  // Stations follow the supplied source order. Their positions do not encode rank or volume.
  function dial(frame) {
    const sources = frame.sections.find(s => s.title === 'Sources');
    const names = (sources?.lines || []).map(line => line.split(' · ')[0].trim()).filter(Boolean);
    const active = frame.sections[0]?.subtitle || '';
    const disc = element('div', 'dial');
    disc.setAttribute('aria-hidden', 'true');
    const grid = vector('svg', {viewBox: '-180 -180 360 360'});
    grid.append(vector('path', {d: 'M-162 0H162M0 -162V162M-114 -114 114 114M-114 114 114 -114'}));
    for (const r of [168, 159, 148, 117, 87, 62]) grid.append(vector('circle', {r}));
    grid.append(vector('path', {d: 'M-176 0h17M176 0h-17M0 -176v17M0 176v-17'}));
    disc.append(grid, element('div', 'sweep'));
    const core = element('div', 'core');
    if (names.length) core.append(element('b', 'count', String(names.length)));
    core.append(element('span', 'unit', names.length ? (names.length === 1 ? 'Source' : 'Sources') : 'Radar'));
    disc.append(core);
    names.forEach((name, i) => {
      const theta = i * 2 * Math.PI / names.length;
      const station = element('span', 'station', initials(name));
      station.style.left = (50 + 32.5 * Math.sin(theta)) + '%';
      station.style.top = (50 - 32.5 * Math.cos(theta)) + '%';
      if (active === name || active.startsWith(name + ' · ')) station.classList.add('sv-current');
      disc.append(station);
    });
    const chart = element('div', 'chart');
    chart.append(disc);
    return chart;
  }

  function card(section, kind, i) {
    const article = element('article', 'card');
    const title = element('h2', 'title', section.title);
    const subtitle = element('p', 'subtitle', section.subtitle);
    const details = element('div', 'details');
    for (const line of section.lines) details.append(element('p', 'line', line));
    const mail = kind === 'mail' || kind === 'email';
    if (kind === 'contacts' || (mail && section.subtitle)) {
      const person = element('div', 'person');
      const avatar = element('span', 'avatar', initials(mail ? section.subtitle : section.title));
      avatar.setAttribute('aria-hidden', 'true');
      const name = element('div', 'name');
      if (!mail) name.append(title);
      if (section.subtitle) name.append(subtitle);
      person.append(avatar, name);
      article.append(person);
      if (mail) article.append(title);
    } else {
      article.append(title);
      if (section.subtitle) article.append(subtitle);
    }
    if (kind === 'radar' && section.title === 'Sources') article.classList.add('sv-sources');
    // Only enhance a recognized campaign summary. The same plain text is
    // sufficient for native displays and earlier versions of the web reader.
    if (kind === 'campaign' && !i) {
      const progress = /^(\d+) of (\d+) (?:saved items? ready for review|complete)$/.exec(section.subtitle);
      if (section.title === 'Next up' && progress && +progress[2] > 0 && +progress[1] <= +progress[2]) {
        const bar = element('progress', 'completion');
        bar.max = +progress[2];
        bar.value = +progress[1];
        bar.setAttribute('aria-hidden','true');
        article.append(bar);
        article.classList.add('sv-focus');
      } else if (/^#\d+(?: · |$)/.test(section.lines[0])) {
        article.classList.add('sv-focus');
      }
    }
    if (!i) article.classList.add('sv-lead');
    if (details.childElementCount) article.append(details);
    return article;
  }

  function content(frame) {
    const body = element('div', 'content');
    const heading = element('div', 'heading');
    heading.append(element('h1', 'heading-title', frame.title));
    if (frame.subtitle) heading.append(element('p', 'summary', frame.subtitle));
    const board = element('div', 'board');
    board.dataset.count = frame.sections.length;
    if (frame.kind === 'radar') board.append(dial(frame));
    frame.sections.forEach((section, i) => board.append(card(section, frame.kind, i)));
    body.append(heading, board);
    return body;
  }

  // A little overlap keeps a line cut by the bottom edge readable on the next page.
  function position(scroll) {
    const step = Math.max(1, Math.floor(scroll.clientHeight * .85));
    const end = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
    const last = Math.ceil(end / step);
    const index = scroll.scrollTop >= end - .5 ? last : Math.floor((scroll.scrollTop + .5) / step);
    return {step, last, index};
  }

  function indicate(view) {
    const {last, index} = position(view.scroll);
    const label = last ? (index + 1) + ' / ' + (last + 1) : '';
    view.counter.hidden = !last;
    if (view.counter.textContent !== label) view.counter.textContent = label;
  }

  function page(root, delta) {
    const view = views.get(root);
    if (!view || !Number.isInteger(delta) || !delta || !view.scroll.clientHeight) return false;
    const {scroll} = view;
    const {step, last, index} = position(scroll);
    const before = scroll.scrollTop;
    let target = index + delta;
    // A partial swipe can end between stops. Go back to the nearest preceding stop.
    if (delta < 0 && before > index * step + .5) target++;
    scroll.scrollTop = Math.min(last, Math.max(0, target)) * step;
    indicate(view);
    return scroll.scrollTop !== before;
  }

  function clear(root) {
    const view = views.get(root);
    if (view) {
      clearTimeout(view.timer);
      view.resize.disconnect();
      document.removeEventListener('keydown', view.key);
      view.scroll.removeEventListener('scroll', view.update);
      views.delete(root);
    }
    root.replaceChildren();
  }

  function mount(root) {
    const screen = element('section', 'screen');
    const bar = element('div', 'bar');
    const brand = element('div', 'brand');
    const logo = vector('svg', {viewBox: '0 0 36 30', 'aria-hidden': 'true'});
    logo.append(vector('path', {d: 'M2 27 17 2h2l15 25H22l-4-7-4 7H9l9-15 6 10h2L18 8 6 27Z'}));
    brand.append(logo, 'AVA', element('span', 'studio', 'AI Studio'));
    const counter = element('span', 'counter');
    counter.setAttribute('role', 'status');
    const time = element('time', 'clock');
    const day = element('span', 'date');
    bar.append(brand, counter, time);
    const scroll = element('div', 'scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    screen.append(bar, scroll);
    root.replaceChildren(screen);
    const view = {screen, scroll, counter};
    views.set(root, view);
    function tick() {
      const now = new Date();
      time.dateTime = now.toISOString();
      day.textContent = date.format(now) + '  /  ';
      time.replaceChildren(day, clock.format(now));
      view.timer = setTimeout(tick, 60000 - now.getTime() % 60000);
    }
    tick();
    view.update = () => indicate(view);
    view.resize = new ResizeObserver(view.update);
    view.resize.observe(scroll);
    scroll.addEventListener('scroll', view.update, {passive: true});
    view.key = event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          !scroll.clientHeight || !(screen.contains(event.target) || event.target === document.body ||
          event.target === document.documentElement)) return;
      let delta;
      switch (event.key) {
        case ' ': delta = event.shiftKey ? -1 : 1; break;
        case 'PageDown': case 'ArrowDown': case 'ArrowRight': delta = 1; break;
        case 'PageUp': case 'ArrowUp': case 'ArrowLeft': delta = -1; break;
        case 'Home': delta = -Number.MAX_SAFE_INTEGER; break;
        case 'End': delta = Number.MAX_SAFE_INTEGER; break;
        default: return;
      }
      event.preventDefault();
      page(root, delta);
    };
    document.addEventListener('keydown', view.key);
    return view;
  }

  function valid(frame) {
    const heading = item => typeof item?.title === 'string' && item.title.length <= 120 &&
      (item.subtitle === undefined || (typeof item.subtitle === 'string' && item.subtitle.length <= 180));
    if (!kinds.has(frame?.kind) || !heading(frame) || !Array.isArray(frame.sections) ||
        !frame.sections.length || frame.sections.length > 10) return false;
    return frame.sections.every(s => heading(s) && Array.isArray(s.lines) && s.lines.length <= 12 &&
      s.lines.every(line => typeof line === 'string' && line.length <= 600)) && JSON.stringify(frame).length <= 20000;
  }

  function render(root, frame, zone) {
    if (!['tv', 'tablet'].includes(zone) || !valid(frame)) {
      clear(root);
      return false;
    }
    const view = views.get(root) || mount(root);
    const {scroll, screen} = view;
    const identity = JSON.stringify([zone, frame.kind, frame.title,
      frame.kind === 'email' ? [frame.sections[0].title, frame.sections[0].subtitle] : '']);
    const signature = JSON.stringify([zone, frame]);
    if (view.signature === signature) return true;
    const top = view.identity === identity ? scroll.scrollTop : 0;
    const body = content(frame);
    if (scroll.firstElementChild) view.resize.unobserve(scroll.firstElementChild);
    screen.dataset.kind = frame.kind;
    screen.dataset.zone = zone;
    scroll.setAttribute('aria-label', frame.title);
    scroll.replaceChildren(body);
    view.resize.observe(body);
    scroll.scrollTop = top;
    view.identity = identity;
    view.signature = signature;
    indicate(view);
    return true;
  }

  window.StudioScreenView = Object.freeze({render, clear, page});
})();
