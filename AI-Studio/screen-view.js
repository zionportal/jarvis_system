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

  function content(frame, tablet) {
    const body = element('div', 'content');
    const heading = element('div', 'heading');
    heading.append(element('h1', 'heading-title', frame.title));
    if (frame.subtitle) heading.append(element('p', 'summary', frame.subtitle));
    const board = element('div', 'board');
    board.dataset.count = frame.sections.length;
    if (frame.kind === 'radar') board.append(dial(frame));
    frame.sections.forEach((section, i) => board.append(card(section, frame.kind, i)));
    // An older sender can supply a summary without a structured plan. Keep
    // its exact text and give it an illustrated panel, never inferred stages.
    if (tablet && frame.kind === 'campaign' && frame.sections.length === 1) {
      board.classList.add('sv-brief');
      const image = element('div','plan-picture');
      image.append(coastline());
      board.prepend(image);
    }
    body.append(heading, board);
    return body;
  }

  // Only enhance the saved plan sent by Explode. Older snapshots, unrelated
  // campaigns and incomplete rows stay readable through the generic cards.
  const formats = new Map([
    ['Blog article','article'], ['Voice-over','audio'], ['Short video','video'],
    ['Thumbnail','image'], ['Blog image','image'], ['Pinterest pin','pin']
  ]);
  function savedPlan(frame) {
    const [first, rest] = frame.sections;
    const [campaign, ...terms] = (frame.subtitle || '').split(' · ');
    if (!frame.title || !campaign || !terms.length || !terms.every(Boolean) || frame.sections.length > 2) return null;
    // If either field includes a separator we cannot know where the title
    // ends. Keep the full combined label instead of guessing a keyword.
    const main = terms.length === 1 ? {campaign, term:terms[0], items:[]} :
      {campaign:'', term:frame.subtitle, items:[]};
    if (!rest && first.title === 'Content plan' && first.lines.length === 2 &&
        first.lines[0] === 'No saved deliverables for this angle.' &&
        first.lines[1] === 'Choose a format on the laptop to plan the first item.') return main;
    const pending = first.title === 'Next up';
    const counts = /^(\d) of ([1-6]) (saved items? ready for review|complete)$/.exec(
      pending ? first.subtitle : first.lines[0]);
    if (!counts || first.lines.length !== (pending ? 2 : 1)) return null;
    const steps = counts[3] === 'complete', label = steps ? 'Top 3 plan' : 'Content plan';
    if ((!pending && first.title !== label) || (rest && rest.title !== (pending ? label : 'Saved work'))) return null;
    const lines = rest ? rest.lines.slice() : [];
    if (pending) lines.unshift(first.lines.join(' · '));
    if (lines.length !== +counts[2]) return null;
    for (const line of lines) {
      const row = /^(.{1,100}) · (Ready|Draft|Planned|Open|Done) · (Unscheduled|\d{4}-\d{2}-\d{2})$/.exec(line);
      if (!row) return null;
      const [,task,status,day] = row;
      if (steps !== ['Open','Done'].includes(status) || (!steps && !formats.has(task))) return null;
      if (day !== 'Unscheduled') {
        const date = new Date(day + 'T00:00:00Z');
        if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== day) return null;
      }
      main.items.push({task,status,day,done:status === 'Ready' || status === 'Done'});
    }
    const done = main.items.filter(row => row.done).length;
    if (done !== +counts[1] || pending !== (done < main.items.length) || pending && main.items[0].done) return null;
    return {...main, steps, done, label, next:pending ? main.items[0] : null};
  }

  // The installed tablet permits only the receiver files. Keep the illustration
  // local to this view, including all paint definitions. No asset request.
  let sceneNumber = 0;
  function coastline() {
    const scene = vector('svg',{viewBox:'0 0 640 660',preserveAspectRatio:'xMidYMid slice',
      'aria-hidden':'true',class:'sv-coast'});
    const defs = vector('defs',{}), id = 'sv-coast-' + (++sceneNumber) + '-';
    scene.append(defs);
    function paint(name, stops, radial=false) {
      const gradient = vector(radial ? 'radialGradient' : 'linearGradient',
        radial ? {id:id + name} : {id:id + name,x2:0,y2:1});
      for (const [offset,color] of stops) gradient.append(vector('stop',{offset,'stop-color':color}));
      defs.append(gradient);
      return 'url(#' + id + name + ')';
    }
    const path = (d,fill,stroke='none',width=1) => scene.append(vector('path',{d,fill,stroke,'stroke-width':width}));
    const lines = (d,stroke,width) => path(d,'none',stroke,width);
    const glow = (cx,cy,rx,ry,fill) => scene.append(vector('ellipse',{cx,cy,rx,ry,fill}));
    const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
    path('M0 0H640V660H0Z',paint('dusk',[[0,'#00111c'],[.13,'#20354b'],[.22,'#825568'],[.34,'#ff8050'],
      [.39,'#ffd676'],[.406,'#e97953'],[.41,'#ac5c54'],[.44,'#855268'],[.56,'#28435d'],[.72,'#062434'],[1,'#000913']]));
    const sun = paint('sun',[[0,'#ffffcd'],[.12,'#fff475'],[.42,'#ffae23c2'],[1,'#ff5d0800']],true);
    glow(462,237,210,114,sun);
    path('M0 70L263 132 186 130 385 171 121 138 191 158 0 128ZM640 91L397 151 510 135 358 178 640 128Z','#0f243643');
    path('M0 178L110 194 79 181 293 222 141 202 157 213 0 194ZM640 162L427 209 547 192 495 205 640 187Z','#632e4144');
    lines('M0 151L172 174 128 169 233 194M640 150L448 193 523 182 390 211M12 213L240 237M338 226L576 215 515 220 640 213','#ffbd7f9e',1.8);
    glow(462,236,14,14,'#ffffdc');
    lines('M382 239H640M275 246H500M457 249H544','#ffc355',2);
    path('M0 236L65 250 115 242 189 251 232 244 329 259 441 266 522 258 578 261 640 245V270H0Z','#634052');
    glow(462,320,82,90,paint('shimmer',[[0,'#ffd079a8'],[1,'#ff701100']],true));
    lines(repeat(42,i=>'M'+(460+Math.sin(i*7)*20-i*.8)+' '+(272+i*2.4)+'h'+(10+i*1.1)),'#ffc570aa',1.6);
    lines(repeat(45,i=>'M'+(i*109%640)+' '+(292+i*4)+'h'+(i*19%85)),'#acd7ea59',1.5);
    path('M0 270L180 275 173 278 305 289 204 299 231 307 0 335ZM640 264L523 272 547 278 393 290 600 296 531 311 640 315Z','#0d1b2a');
    path('M0 318L183 315 167 328 250 342 128 356 131 365 0 390ZM640 336L506 340 541 352 465 362 640 404Z','#031623');
    path(repeat(69,i=>'M'+(i*9.5)+' 282v-'+(10+i*19%14)+'h'+(i*5%9+4)+'V282Z'),'#132436');
    lines(repeat(84,i=>'M'+(i*151%640)+' '+(266+i*7%13)+'h'+(1+i%4)),'#ffc27d',2);
    lines(repeat(38,i=>'M'+(i*37%190)+' '+(319+i*7%15)+'h'+(i%5+1)),'#72edff',1.8);
    // Two successive pairs of pylons and cable fans share a vanishing point.
    for (const side of [-1,1]) {
      const x = distance => 320 + side * distance;
      for (const scale of [.42,1]) {
        const at = (dx,y) => x(dx*scale) + ' ' + (303+(y-303)*scale);
        lines(repeat(11,i=>'M'+at(55,140+6*i)+'L'+at(12+i*6,319+i*9)),'#122336c9',1.8*scale);
        path('M'+at(49,136)+'L'+at(61,136)+'L'+at(93,454)+'L'+at(71,454)+'Z','#081728');
        lines('M'+at(60,136)+'L'+at(89,441),side<0?'#9bb6cb':'#ffba75',2.6*scale);
        lines(repeat(13,i=>'M'+at(55,141+6*i)+'L'+at(98+i*17,455+i*21)),'#031423',3*scale);
        lines(repeat(13,i=>'M'+at(56,141+6*i)+'L'+at(99+i*17,455+i*21)),'#b7c9cf',1.2*scale);
        glow(x(55*scale),303-170*scale,2.2*scale,2.2*scale,'#ff5523');
      }
    }
    path('M319 303L20 660H620L321 303Z','#041322');
    path('M320 303L51 660H589Z',paint('road',[[0,'#ffb645'],[.18,'#b64d23'],[.56,'#4a2c31'],[1,'#181c26']]));
    lines('M57 660L320 303 583 660M319 303V660','#ff942d',7);
    lines('M43 660L320 303 597 660M320 303L132 660M320 303L508 660M320 303L325 660','#ffdf80',2.3);
    lines('M214 660L320 303 426 660','#fff0ba',1.5);
    glow(320,312,43,35,sun);
    return scene;
  }

  const planIcons = {
    planet:'M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M3.8 12C-3 20 5 19 14 14S26 3 19 6',
    target:'M12 1v5m0 12v5M1 12h5m12 0h5M12 3a9 9 0 1 0 .01 0M12 10.6a1.4 1.4 0 1 0 .01 0',
    article:'M4 2h11l5 5v15H4ZM15 2v6h5M8 11h8m-8 4h8m-8 4h6',
    audio:'M2 11v2m4-6v10m4-14v18m4-15v12m4-9v6m4-4v2',
    video:'M2 4h20v16H2ZM2 7h20M2 17h20M6 4v3m4-3v3m4-3v3m4-3v3M6 17v3m4-3v3m4-3v3m4-3v3M10 10v4l4-2Z',
    image:'M2 5h20v15H2ZM3 17l5-5 5 5 3-3 5 5M17 8a1.6 1.6 0 1 0 .01 0',
    pin:'M9 22l2.4-11c.6-3.1-3.5-1.9-2 2 2 5 9.6 3.2 9.6-4A7 7 0 0 0 5 9c0 2 .4 3.3 2 4.6',
    step:'M4 5h2m4 0h10M4 12h2m4 0h10M4 19h2m4 0h10',
    calendar:'M3 5h18v16H3ZM3 10h18M7 2v5m10-5v5M8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1',
    pencil:'M14.5 5.5l4 4M3 21l5-1 13-13-4-4L4 16Z',
    review:'M2 12Q12 -3 22 12Q12 27 2 12ZM15.5 12a3.5 3.5 0 1 0 -7 0 3.5 3.5 0 1 0 7 0',
    check:'M4 12l5 5L20 6'
  };
  function planIcon(name) {
    const icon = vector('svg', {viewBox:'0 0 24 24', 'aria-hidden':'true', class:'sv-icon-' + name});
    icon.append(vector('path',{d:planIcons[name]}));
    return icon;
  }
  const due = new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', year:'numeric', timeZone:'UTC'});
  function planDate(day) {
    if (day === 'Unscheduled') return element('span','plan-day',day);
    const time = element('time','plan-day',due.format(new Date(day + 'T00:00:00Z')));
    time.dateTime = day;
    return time;
  }
  function planStatus(item) {
    const tag = element('span','plan-status');
    if (item.done) tag.classList.add('sv-finished');
    tag.append(item.done ? planIcon('check') : element('i','dot'), item.status);
    return tag;
  }
  function productionStages(item) {
    const stages = element('ol','stages');
    stages.setAttribute('aria-label',item.task + ' production stages');
    const draft = {audio:'Refine the script', video:'Refine the script', article:'Edit the article',
      image:'Refine the image', pin:'Refine the pin'}[formats.get(item.task)];
    for (const [label,icon,hint] of [['Planned','step','Set the brief'],
      ['Draft','pencil',draft],['Ready','review','Review before publishing']]) {
      const stage = element('li','stage');
      const badge = element('span','stage-symbol');
      badge.append(planIcon(icon));
      const copy = element('div','stage-copy');
      copy.append(element('b','stage-label',label),element('span','stage-hint',hint));
      stage.append(badge,copy);
      if (item.status === label) {
        stage.setAttribute('aria-current','step');
        stage.append(element('span','stage-current','Current'));
      }
      stages.append(stage);
    }
    return stages;
  }
  function planContent(frame, plan, scene) {
    const {term,items,steps,done,next} = plan, total = items.length;
    const single = !steps && total === 1 && items[0];
    const body = element('div','content');
    const heading = element('div','plan-heading');
    const label = element('h2','plan-title',steps ? 'Top 3 plan' : 'Campaign plan');
    label.prepend(planIcon('target'));
    const keyword = element('p','plan-term',term);
    if (term.length > 48) keyword.classList.add('sv-long');
    heading.append(label,keyword);
    const panels = element('div','plan-panels');
    const hero = element('article','plan-hero');
    const badge = element('h3','plan-badge');
    badge.append(planIcon(steps ? 'step' : formats.get((next || single)?.task) || 'article'),
      element('span','plan-label',!total ? 'First step' : next ? 'Next up' : steps ? 'Complete' : 'Ready'));
    const task = next ? next.task : !total ? frame.sections[0].lines[1] : steps ? 'All steps complete' : 'Ready for review';
    const title = element('p','plan-task',task);
    if (task.length > 24) title.classList.add(task.length > 52 ? 'sv-long' : 'sv-medium');
    const picture = element('div','plan-picture');
    picture.append(scene || coastline());
    if (total && !next) panels.classList.add('sv-all-ready');
    hero.append(picture, element('div','plan-marks'), badge, title);
    if (next || single) {
      const detail = element('div','plan-detail');
      detail.append(next ? planStatus(next) : element('span','plan-status',single.task),
        planIcon('calendar'),planDate((next || single).day));
      hero.append(detail);
    }
    const board = element('article','plan-list');
    const head = element('div','plan-head');
    head.append(element('h3','plan-production',steps ? 'Steps' : 'Production'));
    board.append(head);
    if (total) {
      const caption = done + ' of ' + total + (steps ? ' complete' : ' ready');
      head.append(element('p','plan-count',caption));
      const meter = element('div','plan-meter');
      meter.setAttribute('role','progressbar');
      meter.setAttribute('aria-label',plan.label);
      meter.setAttribute('aria-valuenow',done);
      meter.setAttribute('aria-valuemax',total);
      meter.setAttribute('aria-valuetext',caption);
      const list = element('ol','plan-rows');
      list.dataset.count = total;
      if (single) list.classList.add('sv-single');
      else if (total <= 3) list.classList.add('sv-short');
      items.forEach((item,i) => {
        meter.append(element('span',i < done ? 'filled' : 'open'));
        const row = element('li','plan-row');
        if (single) row.append(productionStages(item));
        else {
          if (item === next) row.classList.add('sv-now');
          row.append(planIcon(steps ? 'step' : formats.get(item.task)),element('b','plan-name',item.task),
            planDate(item.day),planStatus(item));
        }
        list.append(row);
      });
      board.append(meter,list);
    } else {
      const empty = element('div','plan-empty');
      empty.append(planIcon('article'),frame.sections[0].lines[0]);
      board.append(empty);
    }
    panels.append(hero,board);
    body.append(heading,panels);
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
    const project = element('div','plan-id');
    bar.append(brand, project, counter, time);
    const scroll = element('div', 'scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    screen.append(bar, scroll);
    root.replaceChildren(screen);
    const view = {screen, scroll, counter, project};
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
    const plan = zone === 'tablet' && frame.kind === 'campaign' && savedPlan(frame);
    const identity = JSON.stringify([zone, frame.kind, frame.title,
      frame.kind === 'email' ? [frame.sections[0].title, frame.sections[0].subtitle] : plan ? frame.subtitle : '']);
    const signature = JSON.stringify([zone, frame]);
    if (view.signature === signature) return true;
    const top = view.identity === identity ? scroll.scrollTop : 0;
    // Live updates change the work, while the bridge illustration stays the same.
    const body = plan ? planContent(frame,plan,scroll.querySelector('.sv-coast')) : content(frame,zone === 'tablet');
    screen.classList.toggle('sv-plan',!!plan);
    view.project.replaceChildren();
    if (plan) {
      view.project.append(element('h1','plan-project',frame.title));
      if (plan.campaign) view.project.append(element('p','plan-campaign',plan.campaign));
      // Only the receiver page knows this snapshot arrived through Jupiter.
      if (document.body.dataset.zone === 'tablet') {
        const hub = element('span','plan-hub','Jupiter');
        hub.prepend(planIcon('planet'));
        view.project.append(hub);
      }
    }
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

  // A connected Home session may load the next reader without changing the
  // active view. The receiver commits the matching CSS and JS together.
  const reader = Object.freeze({render, clear, page, layout:'campaign-2'});
  if (document.currentScript?.dataset.stage === 'reader') document.currentScript.avaView = reader;
  else window.StudioScreenView = reader;
})();
