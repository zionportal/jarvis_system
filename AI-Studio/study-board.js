// One Cabinet note per card. Only the Cabinet controller loads or saves items.
'use strict';
const studioStudyBoard = (() => {
  const prefix = '[[AVA study 1]] ';
  const labels = {subject:'Subject',source:'Source',interpretation:'Interpretation',note:'Personal note'};
  const stances = {unresolved:'Unresolved',supports:'Supports',disputes:'Disputes'};
  const idOK = id => typeof id==='string' && /^[\w-]{1,128}$/.test(id);
  function https(url) {
    if (typeof url!=='string' || !/^https:\/\//i.test(url) || url.length>2048 || /[\s\\\u0000-\u001f]/.test(url)) return '';
    try {
      const u = new URL(url);
      if (u.hostname && !u.username && !u.password) return url;
    } catch {}
    return '';
  }

  // Plain text follows a versioned metadata line. Never guess a type from prose.
  function metadata({type,parent='',links=[],reference='',url='',verified=false,stance='unresolved'}) {
    if (typeof type!=='string' || !Object.hasOwn(labels,type) || (parent!=='' && !idOK(parent)) ||
        !Array.isArray(links) || !links.every(idOK)) throw Error('Choose a valid study subject.');
    const meta = {type,parent,links:[...new Set(links)]};
    if (type==='source') {
      if (typeof reference!=='string' || typeof verified!=='boolean' ||
          typeof stance!=='string' || !Object.hasOwn(stances,stance)) throw Error('Review the source details.');
      if (url!=='' && !https(url)) throw Error('Use an HTTPS web address without login details.');
      if (verified && !reference.trim() && !url) throw Error('Add a citation or web address before marking a source checked.');
      Object.assign(meta,{reference:reference.trim(),url,verified,stance});
    }
    return meta;
  }
  function encode({text='',...values}) {
    if (typeof text!=='string' || text.includes('\0') || String(values.reference||'').includes('\0'))
      throw Error('Remove any invalid characters from the note.');
    const body = prefix+JSON.stringify(metadata(values))+'\n'+text;
    if (body.length>10000) throw Error('Shorten the note or remove links to fit the 10,000 character limit.');
    return body;
  }
  function decode(item) {
    if (item?.kind!=='note' || typeof item.body!=='string' || !item.body.startsWith(prefix)) return null;
    const end = item.body.indexOf('\n');
    if (end<0) return null;
    try {
      const meta = metadata(JSON.parse(item.body.slice(prefix.length,end)));
      return {...meta,text:item.body.slice(end+1)};
    } catch { return null; }
  }

  function catalog(items) {
    const rows = new Map();
    for (const item of items) {
      if (!idOK(item?.id) || rows.has(item.id)) continue;
      let data;
      if (item.kind==='note') data = decode(item) || {...metadata({type:'note'}),text:item.body||''};
      else if (item.kind==='link' && https(item.url))
        data = {...metadata({type:'source',url:item.url}),text:item.body||''};
      else continue;
      rows.set(item.id,{...data,id:item.id,title:item.title,editable:item.kind==='note'&&!item.virtual});
    }
    // A missing or circular parent must never hide an entry or trap navigation.
    for (const row of rows.values()) {
      if (rows.get(row.parent)?.type!=='subject') row.parent='';
      const seen = new Set([row.id]);
      for (let id=row.parent; id; id=rows.get(id)?.parent) {
        if (seen.has(id)) { row.parent=''; break; }
        seen.add(id);
      }
      row.links=row.links.filter(id=>id!==row.id && rows.get(id)?.type==='subject');
    }
    return rows;
  }
  function ancestors(rows,row) {
    const path=[];
    for (let id=row?.parent; id; id=rows.get(id).parent) path.unshift(rows.get(id));
    return path;
  }
  function model({items,focus=''}) {
    const rows=catalog(items), current=rows.get(focus);
    const subject=current?.type==='subject'?current:rows.get(current?.parent);
    const parent=subject?.id||'';
    const groups={subject:[],source:[],interpretation:[],note:[]}, related=[];
    for (const row of rows.values()) {
      const linked=row.links.includes(parent);
      if (row.parent===parent || (linked && row.type!=='subject')) groups[row.type].push(row);
      if (row.type==='subject' && (current?.links.includes(row.id) || row.links.includes(current?.id))) related.push(row);
    }
    return {current,subject,parent,groups,related,trail:ancestors(rows,current)};
  }

  function el(tag,cls,text) {
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    if (text!==undefined) node.textContent=text;
    return node;
  }
  const symbols={
    subject:'M3 6V4h7l3 3h8v13H3zM3 10h18',
    source:'M4 4h16v16H4zM7 9h10M7 12h5M7 15h3M14 15l1.5 1.5L19 13',
    interpretation:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M9 15l2-5 5-2-2 5z',
    note:'M4 16L16 4l4 4L8 20H4zM13 7l4 4M13 20h7',
    book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    map:'M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 10V6m-2-2a2 2 0 1 0 4 0 2 2 0 1 0-4 0M10 13l-5 4m9-4 5 4M2 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0m16 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    add:'M12 5v14M5 12h14',back:'M20 12H4m7-7-7 7 7 7',next:'M9 6l6 6-6 6',
    link:'M14 4h6v6m0-6-9 9M9 5H4v15h15v-5'
  };
  function icon(key) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',symbols[key]);
    svg.append(path);
    return svg;
  }

  function render({folder,items,focus='',bible=false,onAction}) {
    const {current,parent,groups,related,trail}=model({items,focus});
    const board=el('section','study-board'), map=el('div','sb-map'), center=el('article','sb-focus');
    board.setAttribute('aria-label',bible?'Bible study board':'Evidence board');
    const title=current?.title || folder.title;
    const topic=!current || current.type==='subject';
    const checked=row=>row.verified?'Checked by you':row.url||row.reference?'Unchecked':'Needs citation';
    let index=0;
    function control(action,id,type,cls,label,symbol) {
      const b=el('button',cls);
      b.type='button';
      Object.assign(b.dataset,{studyAction:action,studyId:id,studyType:type});
      if (symbol) b.append(icon(symbol));
      if (label) b.append(el('span','',label));
      b.addEventListener('click',()=>onAction(action,id,type));
      return b;
    }
    function entry(row,cls) {
      const b=control('open',row.id,row.type,cls);
      Object.assign(b.dataset,{studyTitle:row.title,studyIndex:String(++index)});
      b.append(el('span','sb-index',String(index).padStart(2,'0')));
      if (row===current) b.setAttribute('aria-current','true');
      return b;
    }
    if (current) {
      const path=el('nav','sb-trail');
      path.setAttribute('aria-label','Study path');
      path.append(control('back','','','sb-back','Back','back'),
        control('open','','subject','sb-crumb',folder.title));
      for (const row of trail) path.append(icon('next'),control('open',row.id,'subject','sb-crumb',row.title));
      path.append(icon('next'),el('span','sb-here',title));
      board.append(path);
    }
    const heading=el('h2','',title);
    heading.tabIndex=-1;
    const mark=el('span','sb-mark');
    mark.append(icon(topic?(bible?'book':'map'):current.type));
    center.append(mark,el('span','sb-caption',topic?(bible?'Bible study':'Research subject'):labels[current.type]),heading);
    if (current?.type==='source') {
      const status=el('div','sb-verdict');
      status.append(el('span','sb-'+current.stance,stances[current.stance]),el('span','',checked(current)));
      center.append(status);
      if (current.reference) center.append(el('p','sb-citation',current.reference));
      if (current.url) {
        const anchor=el('a','sb-link','Open '+new URL(current.url).hostname);
        anchor.href=current.url;
        anchor.target='_blank';
        anchor.rel='noopener noreferrer';
        anchor.referrerPolicy='no-referrer';
        anchor.dataset.studyUrl=current.url;
        anchor.append(icon('link'));
        center.append(anchor);
      }
    }
    const text=current?current.text:folder.summary;
    if (text) center.append(el('p','sb-text',text));
    if (topic) {
      const sources=groups.source.filter(row=>row.parent===parent);
      if (sources.length) center.append(el('p','sb-checks',sources.filter(row=>row.verified).length+
        ' of '+sources.length+' '+(sources.length===1?'source':'sources')+' checked'));
      else if (!text) center.append(el('p','sb-hint',groups.subject.length?'Open a subject to follow its branches.':
        'Add a subject or attach a source to begin.'));
    }
    if (current?.editable) center.append(control('edit',current.id,current.type,'sb-edit','Edit '+labels[current.type].toLowerCase(),'note'));
    if (related.length) {
      const links=el('div','sb-related');
      links.append(el('span','sb-caption','Related subjects'));
      for (const row of related) {
        const b=entry(row,'sb-connection');
        b.append(el('span','',row.title),icon('next'));
        links.append(b);
      }
      center.append(links);
    }
    map.append(center);
    function branch(type,name,empty) {
      const rows=groups[type], section=el('section','sb-branch sb-'+type);
      const head=el('header'), list=el('div','sb-list');
      const add=control('add',parent,type,'sb-add','','add');
      add.title='Add '+labels[type].toLowerCase();
      add.setAttribute('aria-label',add.title);
      head.append(icon(type),el('h3','',name),el('span','sb-count',rows.length),add);
      section.append(head,list);
      for (const row of rows) {
        const b=entry(row,'sb-row'), copy=el('span','sb-copy');
        copy.append(el('strong','',row.title));
        if (row.type==='source') {
          const state=row.parent===parent?stances[row.stance]:'Linked source';
          copy.append(el('small','',state+' · '+checked(row)));
        } else if (row.text || row.parent!==parent)
          copy.append(el('small','',row.parent!==parent?'Linked from another subject':row.text.slice(0,180)));
        b.append(copy,icon('next'));
        list.append(b);
      }
      if (!rows.length) list.append(el('p','sb-empty',empty));
      map.append(section);
    }
    branch('subject','Subjects','Add a subject to explore it in its own folder.');
    branch('source','Sources',bible?'Record a passage, translation or other source.':'Record a citation, excerpt or link.');
    branch('interpretation','Interpretations','Keep possible readings separate from the sources.');
    branch('note','Personal notes','Collect your questions and reflections.');
    board.append(map);
    return board;
  }

  // Cabinet supplies the title, revision, save/cancel controls and error area.
  function fields({items,item,parent='',type='note',bible=false}) {
    const rows=catalog(items), saved=rows.get(item?.id), card=saved || {type,parent,links:[]};
    const element=el('div','sb-fields'), options=[], checks=[];
    type=card.type;
    const source=type==='source';
    const caption=el('span','sb-caption',labels[type]);
    element.append(caption);
    function field(key,tag,label) {
      const wrap=el('label','sb-field sb-field-'+key);
      const input=el(tag);
      input.dataset.studyField=key;
      input.setAttribute('aria-label',label);
      wrap.append(el('span','',label),input);
      element.append(wrap);
      return input;
    }
    function option(input,value,text,title) {
      const opt=el('option','',text);
      opt.value=value;
      if (title) opt.dataset.studyTitle=title;
      input.append(opt);
    }
    for (const row of rows.values()) {
      if (row.type!=='subject' || row===saved) continue;
      const path=ancestors(rows,row);
      options.push({row,path:[...path,row].map(r=>r.title).join(' / '),canParent:!path.includes(saved)});
    }
    const container=field('parent','select','File under');
    option(container,'','Main board');
    for (const {row,path,canParent} of options) if (canParent) option(container,row.id,path,row.title);
    container.value=card.parent;
    let reference,url,stance,verified;
    if (source) {
      reference=field('reference','input',bible?'Passage and translation':'Citation');
      reference.value=card.reference||'';
      url=field('url','input','Source URL');
      url.value=card.url||'';
      url.inputMode='url';
      url.placeholder='https://';
      url.maxLength=2048;
      stance=field('stance','select','Relation to subject');
      for (const [id,label] of Object.entries(stances)) option(stance,id,label);
      stance.value=card.stance||'unresolved';
      verified=field('verified','input','I checked this source');
      verified.type='checkbox';
      verified.checked=!!card.verified;
    }
    const text=field('text','textarea',source?'Excerpt or description':type==='subject'?'Study question or summary':
      type==='note'?'Note text':'Your interpretation');
    text.value=card.text||'';
    text.maxLength=10000;
    if (source) for (const input of [reference,url,text])
      input.addEventListener('input',()=>{verified.checked=false;});
    if (options.length) {
      const links=el('details','sb-links'), summary=el('summary');
      const count=()=>{summary.textContent='Link to other subjects ('+checks.filter(box=>box.checked).length+')';};
      links.append(summary);
      for (const {row,path} of options) {
        const label=el('label'), box=el('input');
        box.type='checkbox';
        box.value=row.id;
        box.checked=card.links.includes(row.id);
        box.dataset.studyField='links';
        box.dataset.studyTitle=row.title;
        box.addEventListener('change',count);
        label.append(box,el('span','',path));
        checks.push(box);
        links.append(label);
      }
      count();
      element.append(links);
    }
    function read() {
      const links=checks.filter(box=>box.checked).map(box=>box.value);
      // Leave ordinary notebook pages as plain text until they acquire structure.
      if (saved && !decode(item) && type==='note' && !container.value && !links.length) {
        if (text.value.length>10000 || text.value.includes('\0')) throw Error('Use up to 10,000 characters of plain text.');
        return text.value;
      }
      return encode({type,parent:container.value,text:text.value,links,reference:reference?.value,
        url:url?.value.trim(),stance:stance?.value,verified:verified?.checked});
    }
    return {element,read};
  }
  return {encode,decode,model,fields,render};
})();
if (typeof module!=='undefined') module.exports=studioStudyBoard;
if (typeof window!=='undefined') window.studioStudyBoard=studioStudyBoard;
