// Read only the displayed fields of the active Studio view. Never serialize the
// page, a provider response, href/title attributes, form values or hidden panes.
window.StudioScreenContent = (() => {
  'use strict';
  const locations = new WeakMap();
  const utf8 = new TextEncoder();
  let serial = 0;
  const skip = '[hidden],[inert],[aria-hidden="true"],[contenteditable]:not([contenteditable="false"]),a,input,textarea,select,script,style,template,svg';
  function shown(node) {
    if (!node || node.closest(skip)) return false;
    // The campaign's read-only reports use a form wrapper for navigation.
    if (node.closest('form') && !node.closest('.kr-detail,.iq-answer')) return false;
    if (node.checkVisibility) return node.checkVisibility({checkOpacity:true, checkVisibilityCSS:true});
    for (let el=node; el; el=el.parentElement) {
      const css=getComputedStyle(el);
      if (css.display==='none' || css.visibility!=='visible' || css.opacity==='0') return false;
    }
    return !!node.getClientRects().length;
  }
  function rows(root, selector, limit=12) {
    const result=[];
    if (!root) return result;
    for (const node of root.querySelectorAll(selector)) {
      if (shown(node)) result.push(node);
      if (result.length>=limit) break;
    }
    return result;
  }
  const first = (root, selector) => rows(root,selector,1)[0];
  // Only descend through ordinary text formatting. A named field may itself
  // sit in a selectable row. Other controls and nested links are never read.
  function read(node) {
    if (!shown(node)) return '';
    const parts=[];
    for (const item of node.childNodes) {
      if (item.nodeType===Node.TEXT_NODE) parts.push(item.data);
      else if (item.nodeType===Node.ELEMENT_NODE && item.matches('span,strong,b,em,small,time,p,th,td,dt,dd')) parts.push(read(item));
    }
    return parts.join(' ').replace(/\s+/g,' ').trim();
  }
  const get = (root, selector) => read(first(root,selector));
  const values = (root, selector) => rows(root,selector).map(read).filter(Boolean);
  const divider=' · ', subtitleLimit=180;
  const join = (...parts) => parts.filter(Boolean).join(divider);
  const group = (root, selector, fields) => rows(root,selector).map(row=>join(...values(row,fields)));
  const section = (title, lines, subtitle='') => ({title,subtitle,lines});
  const frame = (title, subtitle, sections) => ({title,subtitle,sections});
  const blocked = /\b(?:password|passcode|passphrase|secret|bearer|authorization|credentials?|one[- ]time (?:code|pin)|(?:verification|security|access|login|sign[- ]?in|authentication) code|(?:access|refresh|session|auth|id)[-_ ]?token|api[-_ ]?key|otp|private key)\b|\b(?:token|cookie|pin)\s*[:=]|\b(?:sk-[a-z0-9_-]{12,}|eyJ[\w-]{10,}\.[\w-]+\.[\w-]+)/i;
  const urls = /(?:\b(?:[a-z][a-z\d+.-]*:\/\/|https?:|mailto:|tel:|data:|javascript:|www\.)|\/\/)[^\s<>]+|(?<![\w@.-])(?:(?:[\w-]+\.)+[a-z]{2,63}|(?:\d{1,3}\.){3}\d{1,3}|localhost(?=[:/]))\b(?:[/?#:]\S*)?/gi;
  const credential = value => blocked.test(value) || blocked.test(value.replace(/_/g,' '));
  function clean(value, limit) {
    const raw=(value||'').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ');
    if (credential(raw)) return '';
    const text=raw.replace(/<[^<>]*>/g,'').replace(/[<>]/g,'').replace(urls,'').replace(/\s+/g,' ').trim();
    if (text.length<=limit) return text;
    return text.slice(0,limit-1).replace(/[\ud800-\udbff]$/,'')+'…';
  }
  function paragraphs(root) {
    const body=first(root,'.mail-body');
    const parts=rows(body,':scope > p',13);
    const lines=[];
    let afterCredential=false;
    for (const node of parts.length ? parts : [body]) {
      // Filter first, so wrapping cannot separate a credential from its label.
      const raw=read(node);
      if (afterCredential) {
        afterCredential=false;
        if (/^[\w -]{4,64}$/.test(raw) && /\d/.test(raw)) continue;
      }
      afterCredential=credential(raw);
      if (/^(?:\d[ -]?){4,8}$/.test(raw)) continue;
      let paragraph=clean(raw,7200);
      while (paragraph && lines.length<12) {
        let end=Math.min(600,paragraph.length);
        if (end<paragraph.length) {
          const space=paragraph.lastIndexOf(' ',end);
          if (space>300) end=space;
          if (/[\ud800-\udbff]/.test(paragraph[end-1])) end--;
        }
        lines.push(paragraph.slice(0,end));
        paragraph=paragraph.slice(end).trimStart();
      }
      if (lines.length===12) break;
    }
    return lines;
  }
  function bound(kind, content) {
    const result={kind,title:clean(content.title,120),subtitle:clean(content.subtitle,subtitleLimit),sections:[]};
    if (!result.title) return null;
    for (const item of content.sections) {
      const title=clean(item.title,120), subtitle=clean(item.subtitle,subtitleLimit);
      const lines=item.lines.map(value=>clean(value,600)).filter(Boolean).slice(0,12);
      if (!title || !lines.length) continue;
      result.sections.push({title,...(subtitle?{subtitle}:{}),lines});
      while (lines.length) {
        const payload=JSON.stringify(result);
        if (payload.length<=20000 && utf8.encode(payload).length<=40000) break;
        lines.pop();
      }
      if (!lines.length) { result.sections.pop(); break; }
      if (result.sections.length===10) break;
    }
    return result.sections.length ? result : null;
  }

  function radar(root) {
    const signal=section(get(root,'.mr-signal h4'),values(root,'.mr-date,.mr-detail'),join(get(root,'.mr-title h2'),get(root,'.mr-position')));
    signal.lines.push(get(root,'.mr-coverage'));
    return frame('Market Radar',get(root,'.mr-caption'),[
      signal,
      section('Sources',group(root,'.mr-list button','strong,.mr-n')),
      section('Checks',[get(root,'.mr-status'),...group(root,'.mr-dates > div','dt,dd')])
    ]);
  }
  function day(root) {
    const sections=rows(root,'.day-panels > section').map(panel=>section(get(panel,'h2'),[
      ...values(panel,'.day-focus h3,.day-priority,.day-reason,.day-evidence,.day-step p,.day-focus .day-warning,.day-window,.day-quiet,.day-income h3,.day-income p'),
      ...group(panel,'.day-project,.day-change','strong,.day-stamp,.day-detail,.day-warning')
    ]));
    sections.push(section('Overview',group(root,'.day-tile','strong,small')));
    return frame(root.dataset.mode==='income'?'Income ideas':'Today',get(root,'.day-date'),sections);
  }
  function mail(root, kind) {
    const readers=rows(root,'#mail-panes .mail-reader').sort((a,b)=>Number(b.matches('.current'))-Number(a.matches('.current')));
    const focused=kind==='email';
    const sections=readers.slice(0,focused?1:2).map(reader=>{
      const from=get(reader,'.mail-from strong'), subject=get(reader,'h3,.mail-compact-subject');
      const stamp=join(get(reader,'time'),get(reader,'.mail-important'));
      const lines=[stamp || (focused?'':reader.matches('.current')?'Current':'Pinned')].filter(Boolean);
      if (focused) {
        lines.push(...paragraphs(reader));
        if (lines.length>12 || first(reader,'.mail-partial')) {
          lines.splice(11,lines.length,'Showing a shortened version.');
        }
      }
      return section(subject,lines,from);
    });
    if (!focused) {
      for (const peek of rows(root,'.mail-peek:not(.waiting)')) {
        sections.push(section(get(peek,':scope > span'),[get(peek,'time') || (peek.matches('.unread')?'Unread':'Preview')],get(peek,'strong')));
      }
      sections.push(section('Inbox',values(root,'.mail-empty h3')));
    }
    return frame(focused?'Email':'Inbox',get(root,focused?'#mail-index':'#mail-count'),sections);
  }
  function contacts(root) {
    const list=rows(root,'details[open]',1).concat(rows(root,'details:not([open])',10));
    return frame('Contacts',get(root,'#contacts-count'),list.map(row=>
      section(get(row,'summary strong'),values(row,row.open?'.contact-value > span':'.contact-hint'),row.open?get(row,'.contact-org'):'')
    ));
  }
  function cards(root, kind) {
    const selector=kind==='calendar'?'.result-card.calendar':'.result-card.inbox';
    return frame(kind==='calendar'?'Calendar':'Inbox','',rows(root,selector).map(card=>
      section(get(card,'.card-description'),values(card,'.card-heading,.card-detail'),get(card,'.card-tag span'))
    ));
  }
  function agenda(root) {
    return frame('Calendar','',[section(get(root,'strong')||'Primary calendar',values(root,'p'))]);
  }
  function cabinet(root) {
    const folders=group(root,'.cb-desk .cb-file','.cb-filetab,.cb-owner');
    const sections=rows(root,'.cb-drawer').map(row=>section(get(row,'h2'),group(row,'.cb-file','.cb-filetab,.cb-filedesc')));
    const tasks=rows(root,'.cb-task').map(task=>join(task.matches('.cb-done')?'Done':'Open',get(task,'.cb-item-label')));
    sections.push(section('Folders',folders),section('Tasks',tasks,get(root,'.cb-summary')),
      section('Notes',group(root,'.cb-jot,.cb-note','strong,#cb-page-text,small')));
    return frame(get(root,'.cb-path h1')||'Cabinet',first(root,'.cb-board')?'Board':get(root,'.cb-cabinet-name'),sections);
  }
  function campaign(root) {
    return frame(get(root,'.cb-path h1')||'Campaign',first(root,'.cp-board')?'Campaign board':'Campaign',[
      section('Morning briefing',values(root,'.mb-project,.mb-meta,.mb-warning,.mb-change,.mb-priority h3,.mb-priority p,.mb-priority small,.mb-work p,.mb-work li')),
      section('Opportunities',values(root,'.kd-meta,.kd-body h3,.kd-body p,.kd-metrics,.kd-move-tip strong,.kd-move-tip p,.kd-move-row,.kd-caveat')),
      section('Keyword tracker',values(root,'.trackerCard > strong,.searchterm,.rankBlock,.trackSub,.rankScore,.key.sel,.cp-no-rank')),
      section('Story angle',values(root,'.question,.angle.sel strong')),
      section('Content studio',values(root,'.studioStat,.coverCopy strong,.recordTitle strong,.scriptText,.paperPreview .copy strong,.paperPreview .copy p,.rp-target strong,.rp-focus article h3,.rp-focus article p')),
      section('Campaign plan',[get(root,'.padHead small,.week'),...group(root,'.tasks button,.deliverables button','strong,.status,.dow,.tasks button > span')]),
      section('Rankings',group(root,'.key:not(.sel)','span,b,em'))
    ]);
  }
  // Review requires the visible tracker and plan. After approval Focus editor
  // folds those rails. In that layout use only the same saved summary for
  // the exact approved board, never text from hidden controls or drafts.
  function campaignSpread(approvedKey,onBlocked) {
    // Only fixed reasons can reach Jupiter. Never send a DOM value, exception,
    // or a partial snapshot when the saved and visible board disagree.
    const block=reason=>{onBlocked?.(reason);return null;};
    if (document.hidden) return block('board-hidden');
    const desk=resolve('campaign')?.root, board=first(desk,'.cp-surface.cp-board');
    if (!board) return block('board-hidden');
    const info=board?.campaignDetails;
    if (!info || (approvedKey===undefined ? info.parkedDrafts :
      approvedKey!==info.key || approvedKey!==window.studioCabinet?.displayKey)) return block('board-unsaved');
    const folded=approvedKey && document.body.classList.contains('sc-production') && matchMedia('(min-width:761px)').matches;
    const tracker=board.querySelector('.module.tracking'), plan=board.querySelector('.module.plan');
    const available=node=>folded?node&&!node.closest(skip):shown(node);
    if (!available(tracker) || !available(plan)) return block('board-panels');
    const field=(text,max)=>text.includes('@')?'':clean(text,max);
    const title=field(get(desk,'.cb-path h1'),120), name=field(get(desk,'.cp-choose'),120);
    const market=field(info.market,100);
    if (!title || !name || !market) return block('board-label');
    if (!folded && market!==field(get(tracker,'.trackSub > b'),100)) return block('board-market');

    const keys=[...tracker.querySelectorAll('.keys > .key')], others=[];
    if (keys.length!==info.ranks.length) return block('board-tracker');
    let focus,watch;
    keys.forEach((row,i)=>{
      if (!available(row)) return;
      const {selected,rank:score,source,day,depth,disputed}=info.ranks[i];
      const term=field(info.ranks[i].term,90);
      if (!term || !/^(?:#[1-9]\d*|—)$/.test(score) || selected!==row.matches('.sel')) return;
      if (!folded && (score!==get(row,'b') || term!==field(get(row,'span'),90))) return;
      const line=join(info.mismatch?'—':disputed?'Conflict':score,term);
      if (!selected) {
        if (others.length<3) others.push(line);
        return;
      }
      watch=line;
      const position=info.mismatch?'Market mismatch':score!=='—'?score:
        source&&depth?'Outside first '+depth:'No position recorded';
      const log=info.history;
      const delta=log.length>1?log.at(-2).position-log.at(-1).position:null;
      const movement=disputed&&!info.mismatch?'Sources disagree':delta===null?'No comparison':
        delta>0?'Up '+delta:delta<0?'Down '+(-delta):'Unchanged';
      const date=day&&!info.mismatch?join(source||'Manual',day):'No reading';
      focus=section(term,[position,movement,date,info.warning].filter(Boolean),market);
    });
    if (!focus) return block('board-keyword');
    const history=info.history.map(row=>join(row.day,'#'+row.position));
    const ahead=[];
    for (const {rank,label} of info.rivals) {
      if (typeof label!=='string' || !label.trim() || field(label,100)!==label.trim() || /[/\\]/.test(label)) continue;
      ahead.push(join('#'+rank,label.trim()));
      if (ahead.length===3) break;
    }
    const media=['Article','Voice-over','Short video'].map((name,i)=>{
      const status=info.media[i];
      return join(name,status==='ready'?'Ready':status==='draft'?'Draft':status==='planned'?'Planned':'Not set');
    });

    const items=[...plan.querySelectorAll('.deliverables > .deliver')], saved=[];
    if (items.length!==info.tasks.length) return block('board-plan');
    for (const [i,row] of items.entries()) {
      const item=info.tasks[i];
      if (!item) continue; // The editor shows empty format slots as Planned.
      const {day,status}=item, task=field(item.task,100);
      if (!task || !available(row)) return block('board-plan');
      if (!folded) {
        const label=info.rankPlan?(row.matches('.rp-complete')?'Done':'Open'):get(row,'.status');
        if (status!==label || task!==field(get(row,'strong'),100) || (day&&!get(row,'.dow'))) return block('board-plan');
      }
      saved.push({task,day,status,done:status==='Done'||status==='Ready'});
    }
    const pending=saved.filter(item=>!item.done).sort((a,b)=>(a.day||'9999-12-31').localeCompare(b.day||'9999-12-31'));
    const next=pending[0], label=info.rankPlan?'Top 3 plan':'Content plan';
    const progress=(saved.length-pending.length)+' of '+saved.length+
      (info.rankPlan?' complete':saved.length===1?' saved item ready for review':' saved items ready for review');
    const priority=next?section('Next up',[next.task,join(next.status,next.day||'Unscheduled')],progress):
      section(label,saved.length?[progress]:['No saved deliverables for this angle.','Choose a format on the laptop to plan the first item.']);
    const rest=saved.filter(item=>item!==next).map(item=>join(item.task,item.status,item.day||'Unscheduled'));
    // Two tracked terms may differ only at the end. Reserve the whole safe
    // keyword on the tablet, shortening only its campaign label if needed.
    const tabletName=clean(name,subtitleLimit-divider.length-focus.title.length);
    const right=bound('campaign',frame(title,join(tabletName,focus.title),[priority,section(next?label:'Saved work',rest)]));
    const sections=[focus,section('Keyword watch',[watch,...others]),
      section('Rank history',history.length?history:['No comparable history']),
      section('Who’s ahead',ahead.length?ahead:['No verified comparisons']),
      section('Next move',next?priority.lines:[priority.lines[0]],label),section('Media status',media)];
    const top=bound('campaign',frame(title,name,sections));
    // Each position has a fixed meaning to the TV. Never shift fields when
    // sanitization or a size limit removes part of the snapshot.
    if (!right || top?.sections.length!==sections.length ||
        top.sections.some((s,i)=>s.lines.length!==sections[i].lines.length)) return block('board-frame');
    return {title,key:info.key,selection:info.selection,top,right};
  }
  function research(root) {
    if (root.matches('.cp-research,.cp-inquiry')) {
      return frame('Research',get(root,'.dialogHead h2'),[
        section(get(root,'.kr-name,.iq-subject')||'Evidence',values(root,'.kr-position strong,.kr-position b,.kr-position span,.kr-verify,.kr-caption,.iq-answer p,.iq-steps li,.iq-row'))
      ]);
    }
    const focus=first(root,'.sb-focus');
    return frame(get(root,'.cb-path h1')||'Research',get(root,'.sb-focus > .sb-caption'),[
      section(get(focus,'h2'),values(focus,'.sb-verdict,.sb-citation,.sb-text,.sb-checks,.sb-hint')),
      ...rows(root,'.sb-branch').map(branch=>section(get(branch,'h3'),group(branch,'.sb-copy','strong,small')))
    ]);
  }
  function income(root) {
    return frame('Income experiments',get(root,'.inc-desk > .inc-head small'),[
      section(get(root,'.inc-card h3'),values(root,'.inc-step p,.inc-step small,.inc-card > p'),get(root,'.inc-card .inc-tag')),
      section('Manual totals',group(root,'.inc-metrics > div','dt,dd')),
      section('Ideas',group(root,'.inc-choice','strong,small'))
    ]);
  }
  function audio(root) {
    return frame('Audio library',get(root,'#library-state'),[
      section(get(root,'#library-title'),values(root,'#library-excerpt'),get(root,'#library-meta')),
      section('Scripts',group(root,'.index-text','strong,small'))
    ]);
  }

  function resolve(requested) {
    // A visible dialog takes precedence. Never fall through a draft/editor
    // to another project or to mail underneath it.
    const match=(kind,root,project)=>root && (requested==='current'||requested===kind)?{kind,root,project}:null;
    const dialog=first(document,'dialog[open]:not(#studio-screens)');
    if (dialog) {
      if (dialog.matches('#mail-tool')) {
        return match('contacts',first(dialog,'#mail-contacts'),contacts)||match('calendar',first(dialog,'.mail-times'),agenda);
      }
      if (dialog.matches('.cp-research,.cp-inquiry')) return match('research',dialog,research);
      return null;
    }
    if (first(document,'#account-page,#vibe-page,#audio-tools')) return null;
    const studio=first(document,'#studio-page');
    if (studio) return match('audio',first(studio,'#library-page'),audio);
    const desk=first(document,'#cabinet-page');
    if (desk) {
      const radarBoard=first(desk,'.mr-board');
      if (radarBoard) return match('radar',radarBoard,radar);
      const today=first(desk,'.day-overview');
      if (today) return match(today.dataset.mode==='income'?'income':'day',today,day);
      if (first(desk,'.inc-edit')) return null;
      const ideas=first(desk,'.inc-desk');
      if (ideas) return match('income',ideas,income);
      if (first(desk,'.study-board')) return match(first(desk,'.study-board[aria-label="Bible study board"]')?'study':'research',desk,research);
      if (first(desk,'.cp-surface')) return match('campaign',desk,campaign);
      return match('cabinet',desk,cabinet);
    }
    const deck=first(document,'#desktop-results');
    if (deck) return match('calendar',first(deck,'.result-card.calendar')&&deck,cards)||match('mail',first(deck,'.result-card.inbox')&&deck,cards);
    const inbox=first(document,'#mail-center');
    if (!inbox) return null;
    if (requested==='contacts') return match('contacts',first(inbox,'#mail-contacts'),contacts);
    if (requested==='calendar') return match('calendar',first(inbox,'#mail-agenda'),agenda);
    const single=requested==='email'||(requested==='current'&&inbox.matches('.maximized'));
    return match(single?'email':'mail',inbox,mail);
  }
  function capture(kind='current') {
    const view=resolve(kind);
    return view ? bound(view.kind,view.project(view.root,view.kind)) : null;
  }
  // Page-local identity only. Rotating a signal preserves the board. Reopening
  // it creates a different element and must not resume an earlier live share.
  function context(kind='current') {
    const view=resolve(kind);
    if (!view) return '';
    const element=first(view.root,'.cb-content')||view.root;
    if (!locations.has(element)) locations.set(element,++serial);
    return view.kind+'-'+locations.get(element);
  }
  return Object.freeze({capture,context,campaignSpread});
})();
