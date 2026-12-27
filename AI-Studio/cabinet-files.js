// A private, in-memory index for a single open Cabinet folder. File artwork uses
// type metadata only. Filenames, snippets and URLs are never interpreted as HTML.
window.studioProjectFiles = (() => {
  'use strict';
  const groups = {pdf:'PDFs',doc:'Documents',sheet:'Spreadsheets',slides:'Slides',image:'Images',
    video:'Videos',audio:'Audio',archive:'Archives',file:'Other files'};
  const categories = {
    pdf:'pdf',doc:'doc docx odt gdoc rtf',sheet:'xls xlsx ods gsheet csv tsv',slides:'ppt pptx odp gslides',
    image:'png jpg jpeg heic gif svg webp avif',audio:'wav mp3 m4a aac flac ogg',video:'mp4 mov avi webm mkv',
    archive:'zip rar 7z tar gz',file:'txt html htm xml json md'
  };
  const extensions = Object.fromEntries(Object.entries(categories).flatMap(([key,list])=>
    list.split(' ').map(ext=>[ext,key])));
  const native = {
    document:['doc','DOC'],spreadsheet:['sheet','SHEET'],presentation:['slides','SLIDE'],
    drawing:['image','DRAW'],form:['file','FORM'],site:['file','SITE'],map:['file','MAP']
  };
  const formats = {pdf:'PDF document',docx:'Word document',doc:'Word document',xlsx:'Excel workbook',
    xls:'Excel workbook',pptx:'PowerPoint presentation',ppt:'PowerPoint presentation',
    odt:'OpenDocument text',ods:'OpenDocument spreadsheet',odp:'OpenDocument presentation',
    csv:'CSV spreadsheet',txt:'Text document',zip:'ZIP archive',jpg:'JPEG image',jpeg:'JPEG image',png:'PNG image'};
  const googleLabels={document:'Google Docs',spreadsheet:'Google Sheets',presentation:'Google Slides',
    drawing:'Google Drawings',form:'Google Forms',site:'Google Sites',map:'Google Maps'};
  function identify(name,type) {
    const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase();
    const suffix = ext && Object.hasOwn(extensions,ext) ? ext : '';
    const google = type.startsWith('application/vnd.google-apps.') && type.split('.').pop();
    const known = google && Object.hasOwn(native,google) && native[google];
    const family = type.split('/')[0];
    const kind = known ? known[0] : type==='application/pdf' ? 'pdf' :
      /wordprocessingml|msword|opendocument\.text|rtf$/.test(type) ? 'doc' :
      /spreadsheet|ms-excel|text\/csv|tab-separated/.test(type) ? 'sheet' :
      /presentation|powerpoint/.test(type) ? 'slides' :
      ['video','audio','image'].includes(family) ? family :
      /zip|rar|tar|compressed/.test(type) ? 'archive' : extensions[suffix] || 'file';
    const badge = known ? known[1] : suffix && extensions[suffix]===kind ? suffix.toUpperCase() :
      ({pdf:'PDF',doc:'DOC',sheet:'XLS',slides:'PPT',image:'IMG',video:'VID',audio:'WAV',archive:'ZIP'})[kind] || 'FILE';
    const title = (suffix && extensions[suffix]===kind ? name.slice(0,-suffix.length-1).trim() : name) || name;
    const format=known?googleLabels[google]:formats[suffix] || badge;
    return {kind,badge,title,format};
  }
  const key = s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
  const validId = value=>typeof value==='string' && /^[\w-]{10,128}$/.test(value);
  function unpack(data,root) {
    const {folders,files,types,checkedAt,partial} = data;
    if (!Array.isArray(folders) || folders[0]?.[0]!==root || !Array.isArray(types) ||
        !Array.isArray(files) || typeof partial!=='boolean' || !Number.isSafeInteger(checkedAt)) throw Error();
    const paths = [], ids = new Set();
    function check(id,name) {
      if (!validId(id) || ids.has(id) || !name || typeof name!=='string') throw Error();
      ids.add(id);
    }
    for (const [id,name,parent] of folders) {
      check(id,name);
      if (!paths.length ? parent!==-1 : !Number.isInteger(parent) || !paths[parent]) throw Error();
      const path = parent>0 ? paths[parent].path+' / '+name : name;
      paths.push({id,name,path,parent});
    }
    const rows = files.map(([id,name,t,date,parent])=>{
      check(id,name);
      if (!Number.isInteger(parent) || !paths[parent] || !Number.isSafeInteger(date) ||
          !Number.isInteger(t) || typeof types[t]!=='string') throw Error();
      const meta = identify(name,types[t]);
      const ancestry = [];
      for (let i=parent;i>=0;i=paths[i].parent) ancestry.push(i);
      return {id,name,parent,date,ancestry,...meta,topic:key(meta.title)};
    }).sort((a,b)=>b.date-a.date || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return {rows,paths,partial,checkedAt};
  }

  function create({folderId,items,session,el,glyph,button,clean,message,redraw,indexChanged}) {
    const links = items.filter(i=>i.kind==='link');
    const roots = links.filter(i=>clean(i.title)==='project folder');
    const root = roots.length===1 && /^https:\/\/drive\.google\.com\/drive\/folders\/([\w-]{10,128})\/?$/.exec(roots[0].url)?.[1];
    if (!root) return null;
    let index, request, error='', visible=false, disposed=false;
    let branch,projectIndex;
    const branches=links.filter(i=>i!==roots[0]&&/^https:\/\/drive\.google\.com\/drive\/folders\/[\w-]{10,128}\/?$/.test(i.url));
    let type='', folder=0, query='', selected='', page=0, slot, slotLabel, panelNode, fan, choices=[], pendingFolder='';
    const pageSize=8;
    const labelCount=(n,word)=>n+' '+word+(n===1?'':'s');
    function paper(row) {
      const sheet=el('span','cb-paper cb-paper-'+row.kind);
      sheet.setAttribute('aria-hidden','true');
      sheet.append(el('i'),el('b','',row.badge));
      return sheet;
    }
    function stack(rows) {
      const node=el('span','cb-paper-stack');
      const byKind = new Map();
      for (const row of rows) if (!byKind.has(row.kind)) byKind.set(row.kind,row);
      const types=Object.keys(groups).filter(k=>byKind.has(k)).slice(0,3);
      for (const k of types.reverse()) node.append(paper(byKind.get(k)));
      return node;
    }
    function updateEntry() {
      if (!slot) return;
      slotLabel.textContent=index ? (index.partial?index.rows.length+'+ files':labelCount(index.rows.length,'file')) :
        request ? 'Indexing…' : 'Project files';
      slot.title=error || 'Open project brief';
      if (fan) {
        fan.hidden=!index?.rows.length;
        fan.replaceChildren();
        if (index?.rows.length) fan.append(stack(index.rows));
      }
      for (const link of slot.closest('.cb-left')?.querySelectorAll('.cb-slip .cb-tab') || []) {
        if (link.parentElement.classList.contains('cb-slip-row')) link.parentElement.replaceWith(link);
        const id=link.pathname.split('/').filter(Boolean).pop();
        const pos=index?.paths.findIndex(f=>f.id===id);
        if (!(pos>0)) continue;
        const rows=index.rows.filter(r=>r.ancestry.includes(pos));
        if (!rows.length && index.partial) continue;
        const row=el('div','cb-slip-row');
        const badge=button(rows.length+(index.partial?'+':''),null,
          ()=>show('','',clean(link.textContent)),'cb-folder-count');
        badge.title='Show files in '+link.textContent;
        badge.setAttribute('aria-label',badge.title+' ('+rows.length+')');
        link.replaceWith(row);
        row.append(link,badge);
      }
    }
    function mount(left,sources,compact) {
      panelNode=fan=null;
      slot=button('Project files','note',()=>show(),'cb-index-open');
      slotLabel=slot.querySelector('span');
      if (compact) {
        fan=button('Browse project files',null,()=>show(),'cb-fan',true);
        left.append(fan,slot);
      } else sources.append(slot);
      updateEntry();
    }
    async function load({stillReading}={}) {
      if (disposed || request) return;
      const controller=new AbortController();
      request=controller;
      // A quiet title refresh leaves the current index usable until the read completes.
      if (!stillReading) {
        index=null; error=''; selected=''; page=0;
        updateEntry();
        if (visible) draw();
      }
      const accepted=()=>!disposed && session.signedIn && (!stillReading || stillReading());
      let changed=false,queued;
      try {
        const result=await session.request('cabinet-files',{folderId,...(branch?{branch:branch.id}:{})},{signal:controller.signal});
        if (!accepted()) return;
        index=unpack(result,branch?branch.url.split('/').filter(Boolean).pop():root);
        changed=true; error='';
        // Keep the meaningful end of long folder names. The full path stays
        // available on the link, including for two branches with the same name.
        for (const path of index.paths) {
          const prefix=path.parent>=0 ? index.paths[path.parent].name+' ' : '';
          const label=links.find(i=>i.url.replace(/\/$/,'')==='https://drive.google.com/drive/folders/'+path.id);
          path.short=label?.title || (path.name.startsWith(prefix)?path.name.slice(prefix.length):path.name) || path.name;
        }
        for (const path of index.paths) {
          const duplicate=index.paths.some(p=>p!==path && p.short===path.short);
          path.label=duplicate && path.parent>=0 ? path.short+' · '+index.paths[path.parent].short : path.short;
        }
        if (pendingFolder) {
          const matches=branches.filter(i=>clean(i.title)===pendingFolder);
          if(!branch&&index.partial&&matches.length===1)queued=matches[0];
          folder=resolveFolder(pendingFolder);
          pendingFolder='';
        }
      } catch (err) {
        if (!accepted()) return;
        changed=true; index=null;
        error=err.message?.includes('account and access') ? 'Check the Drive connection for this project.' :
          'Drive files are unavailable. Check Jupiter or open Drive directly.';
      } finally {
        request=null;
        if (!disposed) {
          if(visible&&queued){browse(queued);return;}
          if (visible) draw();
          else if (changed) updateEntry();
          if (changed&&!branch) indexChanged?.();
        }
      }
    }
    function focus(control) {
      if (!control || document.activeElement===document.getElementById('direction')) return;
      control.focus({preventScroll:true});
      control.scrollIntoView({block:'nearest'});
    }
    function browse(next){
      if(request){message('Wait until the current file check finishes.');return;}
      if(!branch)projectIndex=index;
      branch=next;folder=page=0;selected=query=pendingFolder=error='';
      if(!branch){index=projectIndex;projectIndex=null;draw();}
      else load();
    }
    function show(kind='',term='',scope='') {
      const matches=scope?branches.filter(i=>clean(i.title)===scope):[];
      if((branch||index?.partial)&&matches.length===1){
        type=kind;visible=true;redraw();browse(matches[0]);return;
      }
      type=kind; query=term; selected=''; page=0;
      pendingFolder=index?'':scope;
      folder=index && scope ? resolveFolder(scope) : 0;
      visible=true;
      redraw();
      focus(panelNode.querySelector('.cb-index-back'));
    }
    function close() {
      if(branch){
        if(request){message('Wait until the current file check finishes.');return;}
        index=projectIndex;branch=projectIndex=null;error='';folder=0;
      }
      visible=false;
      selected=''; page=0;
      redraw();
      focus(slot);
    }
    function back() {
      if (!selected) return close();
      selected='';page=parentPage;
      draw();
      focus(panelNode.querySelector('.cb-index-back'));
    }
    function panel() {
      slot=slotLabel=fan=null;
      panelNode=el('section','cb-brief');
      panelNode.setAttribute('aria-label','Project brief');
      draw();
      return panelNode;
    }
    function select(label,options,current,change) {
      const field=el('select');
      field.setAttribute('aria-label',label);
      for (const [value,name] of options) field.add(new Option(name,value));
      field.value=current;
      field.onchange=()=>{page=0;change(field.value);if(index&&field.isConnected)list();};
      return field;
    }
    function addFilters() {
      const fields=el('div','cb-index-filters');
      const search=el('input');
      search.type='search';search.placeholder='Find a title';search.autocomplete='off';
      search.setAttribute('aria-label','Find a title');
      search.value=query;
      search.oninput=()=>{query=search.value;page=0;list();};
      const types=[['','All types']];
      for (const [code,name] of Object.entries(groups)) {
        const count=index.rows.filter(r=>r.kind===code).length;
        if (count || type===code) types.push([code,name+' · '+count]);
      }
      const split=!!branch||index.partial&&branches.length>0;
      const paths=index.paths.map((p,i)=>[i,i===0?(branch?branch.title:'All folders'):p.label])
        .filter(([i])=>!i||!split||branch||!branches.some(b=>b.url.endsWith('/'+index.paths[i].id)));
      if(branch)paths.push(['root','All project folders']);
      if(split)branches.forEach((b,i)=>{if(b!==branch)paths.push(['office-'+i,b.title+' · Browse']);});
      if (folder===-1) paths.unshift([-1,'Choose a folder']);
      fields.append(search,select('File type',types,type,v=>type=v),select('Drive folder',paths,folder,v=>{
        if(v==='root')browse(null);
        else if(v.startsWith('office-'))browse(branches[Number(v.slice(7))]);
        else folder=Number(v);
      }));
      panelNode.append(fields);
    }
    function draw() {
      const bar=el('div','cb-index-top');
      const title=selected ? index.rows.find(r=>r.topic===selected).title : 'Project brief';
      const subtitle=el('div','cb-index-title');
      subtitle.append(el('h2','',title));
      const refresh=button('Refresh project files','reload',()=>{folder=0;load();},'cb-plain',true);
      refresh.disabled=!!request;
      bar.append(button(selected?'Back to files':'Back to pocket','back',back,'cb-plain cb-index-back',true),subtitle,refresh);
      panelNode.replaceChildren(bar);
      panelNode.setAttribute('aria-busy',String(!!request));
      if (!index) {
        const status=el('div','cb-index-empty',error || 'Checking files on Jupiter…');
        status.setAttribute('role','status');
        if (error) {
          const link=el('a','cb-btn','Open in Drive');
          link.href=(branch||roots[0]).url; link.target='_blank';link.rel='noopener noreferrer';
          link.referrerPolicy='no-referrer';
          status.append(button('Retry','reload',()=>{folder=0;load();}),link);
        }
        panelNode.append(status);
        return;
      }
      const count=new Set(index.rows.map(r=>r.topic)).size;
      const summary=selected ? labelCount(index.rows.filter(r=>r.topic===selected).length,'file')+' with this title' : [labelCount(index.rows.length,'file'),
        labelCount(count,'title'),labelCount(index.paths.length,'folder')].join(' · ');
      subtitle.append(el('small','',summary));
      if (index.partial) panelNode.append(el('p','cb-partial',!branch&&branches.length?
        'Partial list · Choose a folder to scan it separately.':'Partial list · Check Drive for the remaining files.'));
      if (!selected) addFilters();
      const results=el('div','cb-index-list');
      results.setAttribute('aria-label','File results');
      panelNode.append(results,el('div','cb-index-footer'));
      list();
    }
    let parentPage=0;
    function choose(topic) {
      parentPage=page;
      page=0;selected=topic;
      draw();
      focus(panelNode.querySelector('.cb-index-back'));
    }
    function pageBy(step) {
      if (!visible || !index) return;
      page+=step;
      list();
      focus(choices[0]);
    }
    function list() {
      const list=panelNode.querySelector('.cb-index-list'), foot=panelNode.querySelector('.cb-index-footer');
      list.replaceChildren();foot.replaceChildren();
      const matches = new Map(), needle=clean(query);
      for (const row of index.rows) {
        if (selected ? row.topic!==selected : (type && type!==row.kind) ||
            !row.ancestry.includes(folder) || !clean(row.name).includes(needle)) continue;
        const id=type || folder || selected ? row.id : row.topic;
        if (!matches.has(id)) matches.set(id,[]);
        matches.get(id).push(row);
      }
      const total=matches.size;
      page=Math.max(0,Math.min(page,Math.ceil(total/pageSize)-1));
      const start=page*pageSize, end=Math.min(start+pageSize,total);
      choices=[];
      if (!total) {
        list.append(el('p','cb-index-empty',folder===-1?'Choose a folder from the list.':
          index.partial && !index.rows.length?'No files available in this partial list.':
          index.rows.length?'No matching files.':'No files in this project.'));
        if (type || folder || query) list.append(button('Clear filters',null,()=>show()));
      }
      for (const rows of [...matches.values()].slice(start,end)) {
        const row=rows[0], grouped=rows.length>1, label=el('span','cb-file-label');
        const target=el(grouped?'button':'a','cb-index-item');
        if (grouped) {
          target.type='button';
          target.onclick=()=>choose(row.topic);
          const formats=[...new Set(rows.map(r=>r.badge))];
          label.append(el('strong','',row.title),el('small','',labelCount(rows.length,'file')+' · '+formats.join(' / ')));
          target.title='See all files with this title';
        } else {
          target.href='https://drive.google.com/open?id='+row.id;
          target.target='_blank';target.rel='noopener noreferrer';target.referrerPolicy='no-referrer';
          const location=index.paths[row.parent];
          const siblings=index.rows.filter(r=>r.topic===row.topic && r.format===row.format);
          const many=siblings.length>1;
          const date=new Date(row.date*1000).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',
            ...(many?{hour:'numeric',minute:'2-digit',second:'2-digit'}:{})});
          const ordinal=many ? ' · '+(siblings.indexOf(row)+1)+' of '+siblings.length : '';
          const name=selected ? row.format+ordinal : row.name;
          label.append(el('strong','',name),el('small','',(selected?'':row.badge+ordinal+' · ')+date+' · '+location.short));
          target.title=row.name+'\n'+location.path+' · '+date+' · Open in Google Drive';
          target.setAttribute('aria-label','Open '+row.name+ordinal+' in Google Drive, '+location.path+', modified '+date);
        }
        const n=el('span','cb-file-number',String(choices.length+1).padStart(2,'0'));
        target.append(n,stack(rows),label,glyph(grouped?'next':'link'));
        list.append(target);choices.push(target);
      }
      list.scrollTop=0;
      const time=new Date(index.checkedAt*1000).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
      const count=el('span','cb-range',total?(start+1)+'–'+end+' of '+labelCount(total,type || folder || selected?'file':'title'):'0 results');
      count.setAttribute('role','status');
      const prev=button('Previous files','prev',()=>pageBy(-1),'cb-plain',true);
      const next=button('Next files','next',()=>pageBy(1),'cb-plain',true);
      prev.disabled=!page;next.disabled=end===total;
      foot.append(el('span','cb-index-date','Checked '+time),prev,count,next);
    }
    const aliases = {
      pdf:'pdf',pdfs:'pdf','p d f':'pdf','p d fs':'pdf','p d f s':'pdf',document:'doc',documents:'doc',docs:'doc',
      'word documents':'doc',spreadsheet:'sheet',spreadsheets:'sheet','spread sheets':'sheet',sheets:'sheet',
      slides:'slides','slide decks':'slides',presentations:'slides',images:'image',photos:'image',videos:'video',
      audio:'audio',recordings:'audio',archives:'archive','other files':'file'
    };
    function resolveFolder(name) {
      const link=links.filter(i=>clean(i.title)===name);
      const rows=index.paths.map((p,i)=>({p,i})).filter(({p})=>link.length===1 ?
        link[0].url.replace(/\/$/,'')==='https://drive.google.com/drive/folders/'+p.id : clean(p.name)===name);
      if (rows.length===1) return rows[0].i;
      return -1;
    }
    function command(words) {
      if(branch && /^(?:show |back to )?(?:all (?:project )?folders|project root)$/.test(words)){browse(null);return true;}
      if (words==='open audio') return false;
      const action=/^(?:show(?: me)?|open|view|browse|find|list|check) (?:all |my |the )*(.+)$/.exec(words)?.[1];
      if (action) {
        const label=action.replace(/ files?$/,'');
        const kind=aliases[action] || aliases[label];
        if (typeof kind==='string') {show(kind);return true;}
        if (/^(project brief|file index|files|drive files|project documents)$/.test(action)) {show();return true;}
        const search=/^(?:project )?files (?:about|for|matching|named|called|on) (.+)$/.exec(action);
        if (search) {show('',search[1]);return true;}
        const scope=/^(.+?) in (?:(?:the|my) )?(.+?)(?: folder)?$/.exec(action);
        if (scope) {
          if (/^(google )?drive$/.test(scope[2])) return false;
          const code=aliases[scope[1].replace(/ files?$/,'')];
          if (!/^(?:project )?files$/.test(scope[1]) && typeof code!=='string') return false;
          show(code || '','',scope[2]);
          return true;
        }
      }
      if (/^refresh (?:the )?(?:project files|file index|project brief)$/.test(words)) {
        if (!visible) show();
        folder=0;load();return true;
      }
      if (!visible) return false;
      if (/^(?:close (?:the )?(?:project brief|files|file index)|back to (?:the )?pocket)$/.test(words)) close();
      else if (words==='back to files' && selected) back();
      else if (words==='clear filters') show();
      else if (/^(?:previous|next) (?:files|page)$/.test(words)) pageBy(words.startsWith('next')?1:-1);
      else {
        const pick=/^open (?:the )?(?:file|title|item) (?:number )?(\w+)$/.exec(words);
        if (!pick) return false;
        const n=Number(pick[1]) || ['zero','one','two','three','four','five','six','seven','eight'].indexOf(pick[1]);
        const target=choices[n-1];
        if (!target?.isConnected || !index) message('Choose one of the numbered files.');
        else {
          target.focus();
          if (target.tagName==='A') message('If Drive didn’t open, select the highlighted file.');
          target.click();
        }
      }
      return true;
    }
    return {load,mount,panel,back,close,command,get visible(){return visible;},
      get snapshot(){return projectIndex||index;},get failure(){return error;},get loading(){return !!request;},
      dispose(){disposed=true;request?.abort();index=projectIndex=slot=fan=panelNode=null;choices=[];}};
  }
  return create;
})();
