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

  const agendaNode=(cls,text,tag='div')=>element(tag,'ag-'+cls,text);
  // Stateless, read-only card templates. An eligible, already projected day
  // supplies the content. Templates never read a calendar, clock or account.
  function agendaCards({dateKey,events,zone,marked=[],later=''}) {
    const el=agendaNode;
    const date=new Date(dateKey+'T00:00:00Z');
    if (!Number.isFinite(+date) || date.toISOString().slice(0,10)!==dateKey || !events?.length) return null;
    const describe=options=>date.toLocaleDateString('en-US',{...options,timeZone:'UTC'});
    const title=describe({weekday:'long',month:'long',day:'numeric'});
    function label(text,key) {
      const wrap=el('label',text);
      if (key) wrap.prepend(planIcon(key));
      return wrap;
    }
    function grid(compact=false) {
      const box=el('month'), cells=el('cells');
      const cap=el('cap');
      cap.append(label('Calendar','calendar'),el('year',String(date.getUTCFullYear()),'span'));
      box.append(cap,el('title',describe({month:'long'}),'h2'));
      for (const weekday of ['Su','Mo','Tu','We','Th','Fr','Sa']) cells.append(el('dow',weekday));
      const base=new Date(date);
      base.setUTCDate(1);
      const offset=base.getUTCDay();
      const last=new Date(base);
      last.setUTCMonth(last.getUTCMonth()+1,0);
      const weeks=Math.ceil((offset+last.getUTCDate())/7);
      cells.style.gridTemplateRows='.75fr repeat('+weeks+',minmax(0,1fr))';
      for (let n=0;n<weeks*7;n++) {
        const d=new Date(base);
        d.setUTCDate(n-offset+1);
        const cell=el('date',String(d.getUTCDate()),'span');
        if (d.getTime()===date.getTime()) cell.classList.add('sv-ag-today');
        else if (d.getUTCMonth()!==date.getUTCMonth()) cell.classList.add('sv-ag-out');
        else if (marked.includes(d.getUTCDate())) cell.classList.add('sv-ag-mark');
        cells.append(cell);
      }
      box.append(cells);
      if (!compact && later) box.append(el('later',later));
      return box;
    }
    function appointment(event,i) {
      const row=el('event');
      row.dataset.index=i;
      row.append(el('start',event.at,'span'),el('line',event.name,'strong'),el('duration',event.duration+' min','span'));
      return row;
    }
    function list(from) {
      const card=el('list'), cap=el('cap');
      cap.append(label(from?'Later today':'Events','step'),el('year',zone,'span'));
      card.append(cap,el('title',title,'h2'));
      const rows=el('rows');
      events.forEach((event,i)=>{if (i>=from) rows.append(appointment(event,i));});
      card.append(rows);
      const sum=events.reduce((a,event)=>a+Number(event.duration),0);
      card.append(el('total',events.length+(events.length===1?' event':' events')+'  ·  '+Math.floor(sum/60)+'h '+sum%60+'m scheduled'));
      return card;
    }
    function feature() {
      const card=el('feature');
      card.append(coastline(),label('Up next','calendar'),el('time',events[0].at),
        el('headline',events[0].name,'h2'),el('note',events[0].duration+' minutes  ·  '+zone+' time'));
      return card;
    }
    function week() {
      const strip=el('week');
      ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].forEach((label,i)=>{
        const tick=new Date(date);
        tick.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7+i);
        const d=el('weekday',label);
        if (tick.getTime()===date.getTime()) d.classList.add('sv-ag-today');
        d.append(el('number',String(tick.getUTCDate()),'strong'));
        strip.append(d);
      });
      return strip;
    }
    function compact() {
      const card=el('compact');
      const from=events.length>2?1:0;
      card.append(label(from?'Later today':'Events','step'));
      for (const [i,event] of events.entries()) {
        if (i>=from && i<from+2) card.append(appointment(event,i));
      }
      card.append(el('foot',zone+' time'));
      return card;
    }
    return Object.freeze({
      month:()=>grid(), smallMonth:()=>grid(true), week, next:feature,
      events:()=>list(0), later:()=>list(1), compact,
      row:index=>appointment(events[index],index)
    });
  }

  const sampleEvents={
    "kind": "calendar",
    "title": "Events",
    "subtitle": "Sample data · Design review",
    "sections": [
      {
        "title": "2:30 PM",
        "subtitle": "30 min",
        "lines": [
          "Content planning"
        ]
      },
      {
        "title": "3:45 PM",
        "subtitle": "45 min",
        "lines": [
          "Review the campaign"
        ]
      },
      {
        "title": "5:00 PM",
        "subtitle": "30 min",
        "lines": [
          "Record the podcast"
        ]
      }
    ]
  };
  // One start instant from Jupiter. A device with a badly set wall clock
  // can still follow the elapsed time supplied with its own response.
  function cycleOrigin(clock) {
    if(!Array.isArray(clock)||clock.length!==2||!clock.every(Number.isInteger)||
       clock[0]<0||clock[0]>=2147483648||clock[1]<0||clock[1]>330000)return null;
    const age=Date.now()-clock[0]*1000;
    return performance.now()-(Math.abs(age-clock[1])<=1500?Math.max(0,age):clock[1]);
  }

  // Strictly the synthetic review. Never inspect a title, note or other app.
  function reviewGeometry(root) {
    if(document.hidden||!root?.isConnected)return;
    const stage=root.querySelector('[data-review] .sv-ag-stage');
    if(!stage?.isConnected||stage.dataset.painted!=='yes')return;
    const index=['focus','timeline','stack','columns'].indexOf(stage.dataset.variant);
    const boxes=[...stage.querySelectorAll('.sv-ag-box')];
    if(index<0||boxes.length!==[2,1,3,3][index]||!innerWidth||!innerHeight||
       innerWidth>8192||innerHeight>8192)return;
    const run=stage.dataset.running==='true';
    const left=run?Math.max(0,Math.min(24000,Math.round(Number(stage.dataset.tick)-performance.now()))):0;
    const info=[index,Number(run),innerWidth,innerHeight,left];
    for(const box of boxes){
      const r=box.lastElementChild.getBoundingClientRect();
      if(r.width<1||r.height<1||r.left<0||r.top<0||r.bottom>innerHeight+1||r.right>innerWidth+1)return;
      info.push(...[r.left,r.top,r.width,r.height].map(Math.round));
    }
    return info;
  }

  // Only the exact three synthetic appointments can open a device review.
  // Other calendar frames retain the normal read-only presentation.
  function compareAgenda(frame,laptop=false,clock=frame.reviewClock) {
    const eventsOnly=frame.title==='Events';
    const sizesOnly=eventsOnly && !laptop && frame.subtitle==='Sample data · Agenda sizes';
    if (frame.kind!=='calendar' || (!sizesOnly && frame.subtitle!==sampleEvents.subtitle)) return null;
    let [day,month]=frame.sections;
    if (eventsOnly) {
      if (frame.sections.length!==sampleEvents.sections.length || !frame.sections.every((item,i)=>{
        const sample=sampleEvents.sections[i];
        return item.title===sample.title && item.subtitle===sample.subtitle &&
          item.lines.length===1 && item.lines[0]===sample.lines[0];
      })) return null;
      day={title:'Monday, December 28',lines:frame.sections.map(s=>[s.title,s.lines[0],s.subtitle].join(' · '))};
    } else if (frame.title!=='Events & Calendar' || frame.sections.length!==2 ||
        month.title!=='December 2026' || day.title!=='Monday, December 28' ||
        day.lines.length!==3 || month.lines.length!==3) return null;
    const entries=day.lines.map(line=>/^([1-9]|1[0-2]):([0-5]\d) (AM|PM) · ([^·]{1,24}) · (\d{1,2}) min$/.exec(line));
    if (entries.some(item=>!item)) return null;
    const events=entries.map(([,hr,min,half,name,duration])=>({at:hr+':'+min+' '+half,name,duration}));
    const el=agendaNode;
    const cards=agendaCards({dateKey:'2026-12-28',events,zone:'Central',marked:[29,30,31],later:eventsOnly?'':month.lines[0]});
    const panel=el('panel'), heading=el('head'), tabs=el('tabs'), stage=el('stage');
    const name=el('name',frame.title,'h1');
    name.append(el('sample','Sample data','span'));
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label',eventsOnly?'Compare Events designs':'Compare calendar designs');
    if (eventsOnly) panel.dataset.review=sizesOnly?'sizes':laptop?'laptop':'tablet';
    heading.append(name,tabs);
    panel.append(heading,stage);

    // Measurements belong to the review, never to a real appointment card.
    const sizes=new ResizeObserver(entries=>{
      for (const {target} of entries) {
        const {width,height}=target.getBoundingClientRect();
        const annotation=target.previousElementSibling;
        if (annotation) annotation.textContent=Math.round(width)+' × '+Math.round(height)+' px';
      }
    });
    function sized(card,key) {
      const box=el('box'), units=el('size','…','span');
      box.dataset.template=key;
      box.append(units,card);
      sizes.observe(card);
      return box;
    }
    function wall() {
      const wide=el('wide'), bottom=el('bottom');
      const next=cards.next();
      next.prepend(el('wall-day',day.title));
      events.slice(1).forEach((event,i)=>bottom.append(sized(cards.row(i+1),'row')));
      wide.append(sized(next,'next'),sized(cards.smallMonth(),'smallMonth'),bottom);
      return wide;
    }
    function tile(key,heading,icon,title,detail) {
      const card=el('tile');
      card.dataset.kind=key;
      const cap=el('label',heading);
      cap.prepend(planIcon(icon));
      card.append(cap,el('topic',title,'strong'),el('foot',detail));
      return sized(card,key);
    }
    function upcoming() {
      const card=el('list'), rows=el('rows'), cap=el('label','Events');
      cap.prepend(planIcon('calendar'));
      month.lines.forEach((value,i)=>{
        const [date,what]=value.split(' · ');
        const row=el('event');
        row.dataset.index=i;
        row.append(el('start',date,'span'),el('line',what,'strong'));
        rows.append(row);
      });
      card.append(cap,el('title','Later this week','h2'),rows);
      return card;
    }
    function tasks() {
      const card=el('tasks'), cap=el('label','In progress');
      cap.prepend(planIcon('target'));
      card.append(cap);
      for (const [title,n] of [['Outline the episode',80],['Review the clips',55],['Draft show notes',25]]) {
        const row=el('task'), bar=el('meter');
        bar.append(el('fill'));
        bar.firstChild.style.width=n+'%';
        row.append(el('topic',title,'strong'),el('value',n+'%'),bar);
        card.append(row);
      }
      return card;
    }
    // One hour around the dial. The sample's supplied duration determines
    // both the arc and the end time, independent of the device clock.
    function column(event,i) {
      const card=el('column','','article'), dial=el('dial'), details=el('details');
      card.dataset.index=i;
      const svg=vector('svg',{viewBox:'0 0 200 200','aria-hidden':'true',fill:'none',stroke:'currentColor'});
      const ring={cx:100,cy:100,r:84,'stroke-width':6};
      svg.append(vector('circle',{...ring,opacity:.15}),
        vector('circle',{...ring,pathLength:60,'stroke-linecap':'round',transform:'rotate(-90 100 100)',
          'stroke-dasharray':event.duration+' 60'}));
      for(let j=0;j<60;j++){
        svg.append(vector('path',{d:j%5?'M100 27v3':'M100 25v8',opacity:j%5 ? .34 : .9,
          'stroke-width':j%5?1.2:2,transform:'rotate('+j*6+' 100 100)'}));
      }
      dial.append(svg,el('minutes',event.duration,'strong'),el('unit','min','span'));
      const [,hour,min,half]=entries[i];
      const end=(Number(hour)%12+(half==='PM'?12:0))*60+Number(min)+Number(event.duration);
      const until=(Math.floor(end/60)%12||12)+':'+String(end%60).padStart(2,'0')+(end%1440<720?' AM':' PM');
      details.append(el('start',event.at,'span'),el('line',event.name,'h2'),el('note','Ends '+until+' · Central'));
      card.append(dial,details);
      return sized(card,'column');
    }
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const canCycle=()=>!motion.matches;
    const cycle=eventsOnly && el('play','','button');
    let timer, current=0, rotating=false, stopped=false;
    // The tablet-only review is local. It never joins the shared four-view clock.
    const stacked=sizesOnly && matchMedia('(max-aspect-ratio:11/10), (max-width:720px)');
    function positions(){
      tabs.children[0].textContent=stacked.matches?'Agenda below':'Agenda right';
      tabs.children[1].textContent=stacked.matches?'Agenda above':'Agenda left';
    }
    const origin=eventsOnly && !sizesOnly ? cycleOrigin(clock) : null;
    let paint=0;
    function step(){
      const now=performance.now(),elapsed=Math.max(0,now-origin);
      return [Math.floor(elapsed/24000)%4,24000-elapsed%24000];
    }
    function playback(run){
      if(stopped)return;
      clearTimeout(timer);
      rotating=run;
      cycle.dataset.playing=String(run);
      cycle.textContent=run?'Pause · 24s':'Play · 24s';
      stage.dataset.running=String(run);
      if(!run||document.hidden)return;
      let delay=24000;
      if(origin!==null){
        const [slot,left]=step();
        if(slot!==current)return choose(slot,true);
        delay=left;
      }
      stage.dataset.tick=String(performance.now()+delay);
      timer=setTimeout(()=>{
        if(origin===null)choose((current+1)%layouts.length,true);
        else playback(true);
      },Math.max(1,Math.ceil(delay)));
    }
    function visibility(){playback(rotating);}
    function reduce(){if(motion.matches)playback(false);}
    function zone() {
      const bar=el('modes'), play=el('play','','button'), board=el('board');
      const slot=el('slot'), left=el('rail');
      const choices=[['Calendar',cards.smallMonth],['Events',upcoming],['Up next',cards.next],['Tasks',tasks]];
      left.append(tile('content','Content','video','Podcast edit','2 of 4 clips ready'),
        tile('rss','Local news','article','Lakefront trail reopens','City feed · 18 min ago'));
      board.append(left,sized(slot,'rotation'),sized(cards.compact(),'compact'));
      let current=0,playing=false;
      function show(i,run) {
        clearTimeout(timer);
        current=i;
        playing=run;
        slot.replaceChildren(choices[i][1]());
        Array.from(bar.querySelectorAll('.sv-ag-mode')).forEach((button,j)=>{
          button.setAttribute('aria-pressed',String(j===i));
        });
        play.textContent=playing?'Pause · 12s':'Play · 12s';
        if (playing) timer=setTimeout(()=>show((i+1)%choices.length,true),12000);
      }
      bar.setAttribute('role','group');
      bar.setAttribute('aria-label','Change the middle card');
      choices.forEach(([text],i)=>{
        const button=el('mode',text,'button');
        button.type='button';
        button.onclick=()=>show(i,false);
        bar.append(button);
      });
      play.type='button';
      play.onclick=()=>show(current,!playing);
      bar.append(play);
      stage.replaceChildren(bar,board);
      show(0,canCycle());
    }
    function stop() {
      stopped=true;
      clearTimeout(timer);
      cancelAnimationFrame(paint);
      sizes.disconnect();
      if(eventsOnly){
        motion.removeEventListener('change',reduce);
        document.removeEventListener('visibilitychange',visibility);
        if(stacked)stacked.removeEventListener('change',positions);
      }
    }
    function choose(index,auto=false) {
      if(stopped)return;
      clearTimeout(timer);
      sizes.disconnect();
      for (const [i,btn] of Array.from(tabs.children).entries())
        btn.setAttribute('aria-pressed',String(index===i));
      if (eventsOnly) {
        current=index;
        if(sizesOnly){
          const list=cards.events();
          list.querySelector('.sv-ag-label').lastChild.textContent='Agenda';
          list.querySelector('.sv-ag-event').setAttribute('aria-current','step');
          const agenda=sized(list,'events');
          stage.dataset.variant=['agenda-right','agenda-left','agenda-full'][index];
          if(index===2)stage.replaceChildren(agenda);
          else {
            const next=sized(cards.next(),'next');
            stage.replaceChildren(...(index===0?[next,agenda]:[agenda,next]));
          }
          playback(auto);
          return;
        }
        stage.dataset.variant=['focus','timeline','stack','columns'][index];
        if (index===1) stage.replaceChildren(sized(cards.events(),'events'));
        else if (index===3) stage.replaceChildren(...events.map(column));
        else {
          const next=cards.next();
          next.prepend(el('wall-day',day.title));
          if (index===0) stage.replaceChildren(sized(next,'next'),sized(cards.compact(),'compact'));
          else {
            const later=el('bottom');
            later.append(sized(cards.row(1),'row'),sized(cards.row(2),'row'));
            stage.replaceChildren(sized(next,'next'),later);
          }
        }
        stage.dataset.painted='no';
        cancelAnimationFrame(paint);
        paint=requestAnimationFrame(()=>{paint=requestAnimationFrame(()=>{
          if(!stopped)stage.dataset.painted='yes';
        });});
        playback(auto);
        return;
      }
      stage.dataset.variant=['month','week','tv','zone'][index];
      if (index===0) stage.replaceChildren(sized(cards.month(),'month'),sized(cards.events(),'events'));
      else if (index===1) stage.replaceChildren(sized(cards.week(),'week'),sized(cards.next(),'next'),sized(cards.later(),'later'));
      else if (index===2) stage.replaceChildren(wall());
      else return zone();
      if (auto && canCycle()) timer=setTimeout(()=>choose(index+1,true),20000);
    }
    const layouts=sizesOnly?['Agenda right','Agenda left','Full width']:eventsOnly?['A · Focus','B · Agenda','C · Wide','D · Columns']:['A · Month','B · Week','C · TV','D · Mix'];
    layouts.forEach((label,index)=>{
      const button=el('tab',label,'button');
      button.type='button';
      button.onclick=()=>choose(index);
      tabs.append(button);
    });
    if(stacked){
      positions();
      stacked.addEventListener('change',positions);
    }
    if(eventsOnly){
      cycle.type='button';
      cycle.onclick=()=>playback(!rotating);
      heading.append(cycle);
      motion.addEventListener('change',reduce);
      document.addEventListener('visibilitychange',visibility);
    }
    choose(origin!==null?step()[0]:0,canCycle());
    return {panel,stop};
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
      view.agenda?.stop();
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
      if (event.target.closest?.('.sv-ag-panel button')) return;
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
    view.agenda?.stop();
    view.agenda=zone==='tablet' ? compareAgenda(frame) : null;
    const body = view.agenda?.panel || (plan ? planContent(frame,plan,scroll.querySelector('.sv-coast')) : content(frame,zone === 'tablet'));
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
  const eventsPreview=clock=>compareAgenda(sampleEvents,true,clock);
  const reader = Object.freeze({render, clear, page, agendaCards, eventsPreview, reviewGeometry, layout:'campaign-7'});
  if (document.currentScript?.dataset.stage === 'reader') document.currentScript.avaView = reader;
  else window.StudioScreenView = reader;
})();

// Public, device-local Home cards. The installed Samsung viewer only accepts
// the screen-view assets. Keep these graphics self-contained and offline.
(function () {
  'use strict';
  if (document.currentScript?.dataset.stage === 'reader') return;

  const icons = {
    calendar:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2',
    news:'M4 5h16v14H4z M8 9h4v3H8zm7 0h2m-2 3h2m-9 4h9',
    sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
    edit:'M4 20l1-5L17 3l4 4L9 19zm10-14 4 4M4 5h6M4 5v6m10 9h6v-6',
    target:'M12 1v5m0 12v5M1 12h5m12 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-6 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    photo:'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
    play:'M3 5h18v14H3zM10 9l5 3-5 3z',
    check:'M20 12v8H4V4h12M8 11l4 4L22 4',
    mail:'M2 5h20v14H2zM2 6l10 7L22 6',
    chat:'M3 4h18v13H8l-5 4zM8 9h8m-8 4h5',
    book:'M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1z M12 6v14',
    pie:'M10 3a9 9 0 1 0 11 11H10z M14 2v8h8a10 10 0 0 0-8-8',
    map:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
    compass:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 8l-2.5 5.5L8 16l2.5-5.5z',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
    user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 20c0-8 16-8 16 0',
    pages:'M4 4h16v12H4zM12 16v4m-5 1 5-4 5 4',
    trend:'M3 4v16h18M6 15l5-6 4 3 6-8m-5 0h5v5',
    brief:'M3 7h18v13H3zM8 7V4h8v3M3 12q9 4 18 0m-9 0v3',
    radar:'M21 12a9 9 0 1 1-8-9M17 12a5 5 0 1 1-5-5m0 5 8-8m-15 15 2-2',
    bell:'M4 17h16l-2-4V9a6 6 0 1 0-12 0v4zm6 3q2 2 4 0',
    activity:'M2 12h4l3-8 5 16 3-8h5',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
    train:'M6 3h12q2 0 2 3v10q0 2-2 2H6q-2 0-2-2V6q0-3 2-3z M4 11h16M8 15h1m6 0h1M8 18l-3 4m11-4 3 4M12 3v8',
    home:'M3 11l9-8 9 8v10h-6v-6H9v6H3z',
    cabinet:'M4 3h16v18H4zM4 12h16M10 7h4m-4 9h4'
  };
  const node = (tag, cls, text) => {
    const value = document.createElement(tag);
    value.className = 'rd-' + cls;
    if (text != null) value.textContent = text;
    return value;
  };
  const svg = (type, attrs, parent) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', type);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    parent?.append(element);
    return element;
  };
  function icon(name) {
    const image = svg('svg', {class:'rd-icon', viewBox:'0 0 24 24', 'aria-hidden':true});
    svg('path', {d:icons[name] || icons.activity}, image);
    return image;
  }
  function label(title, type) {
    const span = node('span', 'label');
    span.append(icon(type), node('span','name', title));
    return span;
  }
  function clockFace() {
    const face = svg('svg', {viewBox:'0 0 200 200', class:'rd-face', 'aria-hidden':true, fill:'none'});
    const ring = (r, stroke, width, dash) => svg('circle', {r,cx:100,cy:100,stroke,
      'stroke-width':width,'stroke-dasharray':dash,transform:'rotate(-90 100 100)'},face);
    ring(96,'#57d9ff55',1,'1 3');
    ring(90,'#7bebff',2,'120 4 15 17 70 9 136 3 8 3 8 20 102 18 3 30');
    ring(71,'#67eaff44',1,'3 1');
    for (let i=0; i<60; i++) {
      svg('path', {d:'M100 16v'+(i%5 ? 5 : 10), 'stroke-width':i%5 ? 1.2 : 2.2,
        stroke:i%5 ? '#8feaff77' : '#b1f8ff',transform:'rotate('+i*6+' 100 100)'},face);
    }
    svg('circle', {class:'rd-hand',cx:100,cy:10,r:4,fill:'#ffd38a'},face);
    return face;
  }
  const timeZone = 'America/Chicago';
  const central = new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'numeric',day:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const localClock = timeZone => new Intl.DateTimeFormat('en-US',{timeZone,hour:'numeric',minute:'2-digit'});
  const west = localClock('America/Los_Angeles'), east = localClock('America/New_York');
  const fullDay = new Intl.DateTimeFormat('en-US',{timeZone,weekday:'long',month:'long',day:'numeric'});
  function time(now) {
    const parts = Object.fromEntries(central.formatToParts(now).map(({type,value}) => [type,+value]));
    const {year,month,day,hour,minute} = parts;
    const date = Date.UTC(year,month-1,day);
    return {...parts, date, now, dayName:fullDay.format(now),
      dayNumber:1+(date-Date.UTC(year,0,1))/86400000,
      daysInYear:(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000,
      monthName:new Date(date).toLocaleString('en-US',{timeZone:'UTC',month:'long'})};
  }
  function calendar(card,t) {
    const title = node('span','month',t.monthName);
    title.append(node('span','year',t.year));
    const grid = node('span','dates');
    for (const name of 'SMTWTFS') grid.append(node('span','weekday',name));
    const first = new Date(Date.UTC(t.year,t.month-1,1)).getUTCDay();
    const length = new Date(Date.UTC(t.year,t.month,0)).getUTCDate();
    for (let i=1-first; i<=Math.ceil((length+first)/7)*7-first; i++) {
      const day = node('span',i===t.day?'today':i<1||i>length?'adjacent':'day',
        new Date(Date.UTC(t.year,t.month-1,i)).getUTCDate());
      if (i===t.day) day.setAttribute('aria-current','date');
      grid.append(day);
    }
    const today = node('span','today-row',t.dayName.split(',')[0]);
    today.append(node('span','day-index','Day '+t.dayNumber+' / '+t.daysInYear));
    card.append(title,grid,today);
  }

  // AVA's built-in landscape prints use only vector shapes. No camera or
  // photo library is ever opened by a resting screen.
  const prints = [
    ['Alpine dusk','#041533','#18567d','#ffac78','#29476b','#102d4b','#05182c'],
    ['Northern light','#020b25','#076c86','#80ffe0','#135872','#073753','#011a31'],
    ['First light','#162751','#745989','#ffda94','#554668','#242b50','#0e1733']
  ];
  let serial = 0;
  function scene(index) {
    const [title,zenith,sky,edge,far,middle,near] = prints[index];
    const id = 'rd-print-'+(++serial)+'-';
    const image = svg('svg',{viewBox:'0 0 600 510', preserveAspectRatio:'xMidYMid slice',
      class:'rd-print','aria-hidden':true});
    const defs = svg('defs',{},image);
    function paint(key,colors,radial=false) {
      const grad = svg(radial?'radialGradient':'linearGradient',radial?{id:id+key}:
        {id:id+key,x1:0,x2:0,y2:1},defs);
      colors.forEach(([color,opacity],i) => svg('stop',{offset:i/(colors.length-1),
        'stop-color':color,'stop-opacity':opacity},grad));
      return 'url(#'+id+key+')';
    }
    const path = (d,fill,attrs={})=>svg('path',{d,fill,...attrs},image);
    path('M0 0H600V300H0Z',paint('sky',[[zenith,1],[sky,1],[edge,1]]));
    const x = [366,260,330][index], y = [224,153,247][index];
    svg('circle',{cx:x,cy:y,r:210,fill:paint('glow',[[edge,1],[edge,.25],[edge,0]],true)},image);
    for (let i=0;i<49;i++) {
      svg('circle',{cx:(i*131+16)%600,cy:(i*i*497+13)%165,r:i%5?.7:1.4,fill:'#e5fbff',opacity:i%3?.45:.9},image);
    }
    svg('circle',{cx:x,cy:y,r:31,fill:index===1?'#e6ffff':'#fff4c4'},image);
    if (index===1) svg('circle',{cx:x-11,cy:y-9,r:29,fill:sky},image);
    for (let i=0;i<11;i++) {
      const xx=(57+i*229)%555, yy=139+(29*i)%106;
      path('M'+xx+' '+yy+'l'+(35+i*14)+' -1 -32 3z','#ffeacc',{opacity:.19});
    }
    path('M0 216L85 198 137 212 191 188 236 212 255 205 323 250 398 225 416 234 476 188 530 215 585 155 600 163V302H0Z',far);
    path('M0 171L40 189 72 176 116 222 163 212 204 233 243 252 270 245 317 270 358 264 385 250 398 256 463 230 489 238 547 198 600 190V302H0Z',middle);
    path('M0 300H600V510H0Z',paint('water',[[edge,.94],[sky,1],[near,1]]));
    path('M0 242L120 259 193 286 299 298 169 303 0 302ZM600 210L517 259 458 269 417 286 360 297 470 297 600 291Z',near);
    for (let i=0;i<72;i++) {
      const xx=(i*137+22)%600, yy=(i*i*619)%166+302;
      path('M'+xx+' '+yy+'h'+(15+(i*29)%104),'none',{stroke:edge,opacity:.22});
    }
    for (let i=0;i<20;i++) {
      path('M'+(x-38+Math.sin(i*122)*25)+' '+(303+i*4)+'h'+(84-3*i),'none',
        {stroke:'#fff6cc',opacity:.8-i*.035,'stroke-width':1+i%3});
    }
    for (const side of [0,1]) {
      const forest = svg('g',{fill:near,transform:side?'translate(600 25) scale(-1 1)':'translate(0 10)'},image);
      svg('path',{d:'M0 283L115 332 177 341 235 368 294 373 176 380 0 410Z'},forest);
      for (let i=0;i<26;i++) {
        const h=(.3+.7*(Math.cos(i*112+side)+1)/2)*(1-i/28);
        svg('path',{d:'M0 0l-4 -12h-19l14 -25h-11l14 -26h-8l14 -45 14 45h-8l14 26H9l14 25H4Z',
          transform:'translate('+(8*i)+' '+(302+2.4*i)+') scale('+h+')'},forest);
      }
    }
    path('M0 365L87 389 138 397 260 423 340 428 445 403 600 360V510H0Z',near);
    const caption = node('span','print-title',title);
    caption.append(node('span','issue','0'+(index+1)+' / 03'));
    return [image,caption];
  }
  const readings = [
    ['Psalm 23','Guidance'],['James 1:5','Wisdom'],['Micah 6:8','Humility'],
    ['Psalm 46:10','Stillness'],['Proverbs 3:5','Trust'],['Romans 12:12','Hope'],
    ['Matthew 5:16','Light'],['Psalm 100','Gratitude'],['Colossians 3:23','Service'],
    ['Philippians 4:8','Focus'],['Galatians 6:9','Patience'],['Isaiah 40:31','Strength'],
    ['John 15:12','Love'],['Matthew 6:34','Today']
  ];
  const prompts = ['What deserves your attention today?', 'What did you learn yesterday?',
    'What can you simplify today?', 'Who could use your help today?',
    'What would make this a good day?', 'What is one thing worth finishing?',
    'What are you thankful for today?'];

  function refresh(card, t) {
    const id = card.dataset.restCard;
    if (id==='clock') {
      card.querySelector('.rd-digital').textContent = (t.hour%12||12)+':'+String(t.minute).padStart(2,'0');
      card.querySelector('.rd-period').textContent = t.hour<12?'AM':'PM';
      card.querySelector('.rd-hand').setAttribute('transform','rotate('+t.minute*6+' 100 100)');
    } else if (id==='travel') {
      card.querySelector('.rd-west').textContent = west.format(t.now);
      card.querySelector('.rd-east').textContent = east.format(t.now);
    } else if (id==='activity') {
      const percent = Math.floor((t.hour*60+t.minute)/14.4);
      card.querySelector('.rd-percent').textContent = percent+'%';
      card.querySelector('.rd-progress').style.width = percent+'%';
    }
  }
  function fill(card, t, index=0) {
    const id = card.dataset.restCard;
    card.replaceChildren();
    if (id==='clock') {
      const time = node('span','time');
      time.append(node('span','zone','Central'),node('strong','digital'),node('span','period'));
      card.append(clockFace(),time);
    } else if (id==='calendar') calendar(card,t);
    else if (id==='gallery'||id==='slides') {
      card.append(...scene(index),label(id==='slides'?'Slides':'Image gallery',id==='slides'?'pages':'photo'));
      if(id==='slides'){
        const side=node('span','slide');
        side.append(node('span','slide-day',t.dayName),
          node('span','prompt',prompts[(t.dayNumber+index)%prompts.length]),node('span','action','Next slide  ›'));
        card.append(side);
      }
    }
    else if (id==='scripture') {
      const [ref,topic]=readings[t.dayNumber%readings.length];
      card.append(label('Daily Scripture','book'),node('strong','ref',ref),node('span','theme',topic));
    } else if (id==='journal') {
      card.append(label('Journal','edit'),node('span','prompt',prompts[t.dayNumber%prompts.length]));
    } else if (id==='travel') {
      const cities = node('span','cities');
      for (const [name,coast] of [['Los Angeles','west'],['New York','east']]) {
        const city = node('span','city',name);
        city.append(node('strong',coast));
        cities.append(city);
      }
      card.append(label('Travel','compass'),cities);
    } else if (id==='activity') {
      const bar = node('span','bar');
      bar.append(node('span','progress'));
      card.append(label('Activity','activity'),node('strong','percent'),node('span','theme','Day elapsed'),bar);
    } else return false;
    refresh(card,t);
    return true;
  }
  // Cell boundaries stay invisible. The same 2x2, 4x2 and 4x4 footprints
  // are checked against the full catalog in the browser tests.
  const tablet = [
    ['gallery',1,1,4,4],['calendar',5,1,4,4],['clock',9,1,2,2],['scripture',9,3,2,2],
    ['journal',1,5,4,2],['travel',5,5,4,2],['activity',9,5,2,2]
  ];
  function place(card,x,y,w,h) {
    card.style.gridColumn=x+' / span '+w;
    card.style.gridRow=y+' / span '+h;
  }
  function ticker(update) {
    let timer, date, disposed=false;
    function run() {
      clearTimeout(timer);
      if (document.hidden || disposed) return;
      const t = time(new Date());
      update(t,t.date!==date);
      date=t.date;
      timer=setTimeout(run,60050-Date.now()%60000);
    }
    document.addEventListener('visibilitychange',run);
    run();
    return () => {
      disposed=true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',run);
    };
  }
  function mount(host, zone) {
    if (zone!=='tablet') return;
    const shell=node('div','passive'), header=node('div','mast'), grid=node('div','grid');
    const logo=svg('svg',{viewBox:'0 0 36 30','aria-hidden':true});
    svg('path',{d:'M2 27 17 2h2l15 25H22l-4-7-4 7H9l9-15 6 10h2L18 8 6 27Z',fill:'currentColor'},logo);
    const date=node('span','date');
    header.append(logo,node('strong','brand','AVA'),node('span','heading','Resting Displays'),date,
      node('span','jupiter','Jupiter'));
    for (const [id,x,y,w,h] of tablet) {
      const card=node('div','card');
      card.dataset.restCard=id;
      place(card,x,y,w,h);
      grid.append(card);
    }
    const field=node('div','field');
    field.append(grid);
    shell.append(header,field);
    host.replaceChildren(shell);
    const stop=ticker((t,newDay)=>{
      if (newDay) date.textContent=t.dayName;
      for (const card of grid.children) {
        if (newDay) fill(card,t,t.dayNumber%prints.length);
        else refresh(card,t);
      }
    });
    return {destroy(){stop();shell.remove();}};
  }
  window.StudioRestingCards=Object.freeze({mount,place,icon,label,node,time,ticker,fill,refresh,printCount:prints.length});
})();
