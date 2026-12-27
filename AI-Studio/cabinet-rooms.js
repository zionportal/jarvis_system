// A single notebook stays authoritative when switching between work surfaces.
window.studioRooms=(()=>{
  'use strict';
  const types={subject:'subject',folder:'subject',topic:'subject',source:'source',passage:'source',
    interpretation:'interpretation',note:'note','personal note':'note'};
  const numerals='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  const number=s=>Number(s)||numerals.indexOf(s);
  const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function kind(folder){
    if(folder?.cabinet==='Opportunities')return 'income';
    if(folder?.cabinet==='Research')return 'study';
    return '';
  }
  function target(text){
    const words=key(text);
    if(/^(?:what (?:game )?should (?:we|i) play(?: today)?|suggest (?:a )?game|let s (?:take a break|play (?:a game|something)))$/.test(words))
      return {day:{mode:'play'}};
    if(/^(?:i feel like |i want |let s play |suggest )(?:a quick game|a quick match|something competitive)$/.test(words))
      return {day:{mode:'match'}};
    if(/^(?:i feel like |i want |let s play |suggest )(?:exploring|a quiet game|something relaxing)$/.test(words))
      return {day:{mode:'roam'}};
    if(/^(?:(?:how much|what) did (?:we|i) (?:make|earn)(?: overnight| last night)?|(?:show|check)(?: me)?(?: my| our)? overnight (?:receipts|income|earnings))$/.test(words))
      return {day:{mode:'income'}};
    const query=words.replace(/^(?:(?:let s |lets )?(?:open|explore|go to|show(?: me)?|bring up|look at|take me to|check out)(?: my| our| the)? )/,'');
    if(query===words)return null;
    if(/^(?:up ?work(?: (?:leads|listings|opportunities|jobs))?|(?:leads|jobs) on up ?work)$/.test(query))return {name:'Upwork'};
    if(/^etse(?: open etse)?$/.test(query))return {name:'Etsy'};
    if(/^(?:the )?(?:study|bible studies|bible study|bible study board)$/.test(query))return {name:'Bible Study'};
    if(/^(?:research|research desk|research board)$/.test(query))return {name:'Research Desk'};
    if(/^(?:business opportunities|income|income ideas|income experiments|opportunities|revenue|earnings)$/.test(query))
      return {day:{mode:'income'}};
    if(/^(?:weather|the weather|weather and news|news|world news|local news|headlines|forecast)$/.test(query))
      return {day:{mode:'outlook'}};
    const drawer=/^(.+?)(?: s)? (?:drawer|projects)$/.exec(query);
    if(drawer&&!/^(?:all|my|our|the)$/.test(drawer[1]))return {drawer:drawer[1]};
    return null;
  }
  function description(item){
    const study=window.studioStudyBoard.decode(item);
    const idea=window.studioIncome.parse(item);
    return study?study.text:idea?idea.offer:item.body;
  }
  function mount({mode,project,stage,root,save,close,message,el,button,initial,explore}){
    const {folder}=project,bible=folder.title==='Bible Study';
    const engine=window.studioStudyBoard;
    // Reference an experiment as a subject using its real ID. Research stays
    // attached through title edits, while only the income form can edit totals.
    const visible=()=>project.items.filter(i=>!(i.kind==='note'&&i.title===folder.cabinet)).map(item=>{
      const idea=window.studioIncome.parse(item);
      if(!idea)return item;
      const text=[idea.offer,idea.evidence,idea.next].filter(Boolean).join('\n\n');
      return {id:item.id,kind:'note',title:idea.title,body:engine.encode({type:'subject',text}),virtual:true};
    });
    if(mode==='income'){
      const desk=window.studioIncome.mount({stage,items:project.items,save,close,message,explore,leads:project.leads});
      if(initial)desk.select(initial);
      return {mode,back:desk.back,get selectedId(){return desk.selectedId;},get dirty(){return desk.dirty||desk.saving;},command(raw){
        const pick=/^(?:(?:let s |lets )?(?:do|try|expand|explore|choose|select|go with|open|show) )(?:(?:idea |number )?)(\w+)$/.exec(key(raw));
        if(!desk.dirty&&pick&&number(pick[1])>0)return desk.command('open idea '+pick[1]);
        return desk.command(raw);
      }};
    }
    let focus=initial||'',draft,saving=false,previous;
    function show(id){
      focus=id;
      stage.replaceChildren(engine.render({folder,items:visible(),focus,bible,onAction}));
      if(document.activeElement?.id!=='direction')stage.querySelector('h2')?.focus({preventScroll:true});
    }
    function dismiss(){
      if(!draft||saving)return;
      draft.dialog.close();draft.dialog.remove();draft=null;stage.inert=false;
      previous?.focus({preventScroll:true});
    }
    function back(){
      if(draft)dismiss();
      else if(focus)show(engine.model({items:visible(),focus}).current?.parent||'');
      else close();
      return true;
    }
    function onAction(action,id,type,titleText='',clip){
      if(action==='open')return show(id);
      if(action==='back')return back();
      if(draft)return;
      const items=visible(),item=action==='edit'?items.find(i=>i.id===id):null;
      if(action==='edit'&&(item?.kind!=='note'||item.virtual))return message('Choose a saved note to edit.');
      const editor=engine.fields({items,item,parent:id,type,bible});
      if(clip){
        const fill=(key,value)=>{editor.element.querySelector('[data-study-field="'+key+'"]').value=value;};
        fill('url',clip.url);fill('reference',clip.source+' · '+clip.at);
        fill('text',clip.title+'\n\nWhich parts can be confirmed independently?');
      }
      const dialog=el('dialog','cb-editor cb-study-edit'),form=el('form');
      dialog.setAttribute('aria-label',(item?'Edit ':'Add ')+type);
      const heading=el('h2','',(item?'Edit ':'Add ')+type);
      const title=el('input');title.maxLength=160;title.value=item?.title||titleText;title.placeholder='Title';
      title.setAttribute('aria-label','Title');title.dataset.studyField='title';
      const status=el('div','cb-report');status.setAttribute('role','alert');
      const submit=el('button','cb-btn cb-save','Save '+type);submit.type='submit';
      const actions=el('div','cb-editor-actions');
      actions.append(button('Cancel',null,dismiss),submit);
      form.append(heading,title,editor.element,status,actions);dialog.append(form);
      const uid=item?.id||crypto.randomUUID();
      previous=document.activeElement;draft={dialog,form,status,type};root.append(dialog);
      form.onsubmit=async event=>{
        event.preventDefault();
        if(saving)return;
        if(!title.value.trim()){status.textContent='Enter a title.';title.focus();return;}
        let body;
        try{body=editor.read();}catch(err){status.textContent=err.message;return;}
        const lock=busy=>{saving=busy;for(const field of form.elements)field.disabled=busy;};
        lock(true);status.textContent='Saving…';
        try{
          await save({id:uid,kind:'note',title:title.value.trim(),body,...(item?{revision:item.revision}:{})});
          if(!dialog.isConnected)return;
          lock(false);dismiss();show(uid);message('Saved in this folder.');
        }catch(err){
          lock(false);
          status.textContent=err?.message?.includes('changed')?'This entry changed. Copy your edits and refresh.':
            'Save unconfirmed. Check the notebook before retrying.';
        }
      };
      dialog.oncancel=e=>{e.preventDefault();dismiss();};
      stage.inert=true;dialog.show();title.focus();
    }
    function editCommand(text,words){
      if(saving)return;
      if(/^(cancel|go back|cancel edit)$/.test(words))return dismiss();
      if(['save','save changes','save '+draft.type,'save this '+draft.type].includes(words))return draft.form.requestSubmit();
      const field=name=>draft.form.querySelector('[data-study-field="'+name+'"]');
      const set=/^(?:set|change|replace) (?:the )?(title|passage|citation|reference|url|source url|body|text|note text|excerpt|summary|question|interpretation|relation) (?:to|with) (.+)$/i.exec(text);
      const link=/^(link to|unlink|file under|move to) (.+)$/.exec(words);
      let error='Set a field, save or cancel this edit.';
      if(link){
        const file=['file under','move to'].includes(link[1]);
        const list=file?[...field('parent').options]:[...draft.form.querySelectorAll('[data-study-field=links]')];
        const hits=list.filter(s=>key(s.dataset.studyTitle||s.textContent)===link[2]);
        if(hits.length===1){
          if(file)field('parent').value=hits[0].value;
          else{hits[0].checked=link[1]==='link to';hits[0].dispatchEvent(new Event('change'));}
          draft.status.textContent='Updated in this draft.';return;
        }
        error='Choose a unique subject shown in this folder.';
      }else if(field('verified')&&/^(?:mark (?:this |the )?source (?:checked|unchecked)|i checked this source)$/.test(words)){
        field('verified').checked=!words.endsWith('unchecked');
        draft.status.textContent='Updated in this draft.';return;
      }else if(set){
        const name=set[1].toLowerCase();
        const alias={title:'title',passage:'reference',citation:'reference',reference:'reference',url:'url','source url':'url',relation:'stance'};
        const input=field(alias[name]||'text'),v=name==='relation'?key(set[2]):set[2];
        if(input&&(!input.maxLength||input.maxLength<0||v.length<=input.maxLength)&&
            (name!=='relation'||['supports','disputes','unresolved'].includes(v))){
          input.value=v;input.dispatchEvent(new Event('input'));input.focus();draft.status.textContent='';return;
        }
        error='Check this field and its length.';
      }
      draft.status.textContent=error;
    }
    function command(raw){
      const words=key(raw);
      if(draft){editCommand(raw,words);return true;}
      if(/^(?:go )?back$|^up one level$/.test(words))return back();
      if(/^(?:show |open |back to )?(?:main board|root subject)$/.test(words)){show('');return true;}
      if(/^(?:read (?:that|it|this|this subject)(?: back| aloud)?|read back)$/.test(words)){
        const row=engine.model({items:visible(),focus}).current;
        window.studioInquiry.speak(row?[row.title,row.reference,row.text].filter(Boolean).join('. '):folder.summary,message);
        return true;
      }
      if(/^(?:open|visit) (?:the |this )?(?:source link|source website|original source)$/.test(words)){
        const a=stage.querySelector('a[data-study-url]');if(a)a.click();else message('Select a source with a web address first.');
        return true;
      }
      const add=/^(?:add|new|write|make|create)(?: a| an| new)? (subject|topic|folder|passage|interpretation|source|personal note|note)(?: (?:called )?(.+))?$/i.exec(raw);
      if(add){
        if((add[2]||'').length>160)message('Use a shorter title.');
        else onAction('add',engine.model({items:visible(),focus}).parent,types[add[1].toLowerCase()],add[2]);
        return true;
      }
      if(/^edit(?: (?:the |this )?(?:subject|note|source|interpretation|card))?$/.test(words)){
        const current=engine.model({items:visible(),focus}).current;
        if(current?.editable)onAction('edit',current.id,current.type);
        else message('Open a saved card first.');
        return true;
      }
      const pick=/^(?:open|show|expand|explore|go to|select|let s explore) (?:the )?(?:(?:subject|topic|folder|card|item|source|number) )?(.+)$/.exec(words);
      if(!pick)return false;
      const n=number(pick[1]),cards=[...stage.querySelectorAll('[data-study-index]')];
      if(n>0){if(cards[n-1])cards[n-1].click();else message('Choose a visible card number.');return true;}
      const notes=visible().filter(i=>i.kind==='note'),exact=notes.filter(i=>key(i.title)===pick[1]);
      const found=exact.length?exact:notes.filter(i=>key(i.title).startsWith(pick[1]+' '));
      if(found.length===1){show(found[0].id);return true;}
      if(found.length>1){message('Choose the full title. '+found.map(i=>i.title).slice(0,3).join(' · '));return true;}
      return false;
    }
    show(focus);
    function investigate(clip){
      const existing=visible().find(item=>engine.decode(item)?.url===clip.url);
      if(existing){show(existing.id);message('Already in the Research Desk.');return;}
      onAction('add','','source',clip.title.slice(0,160),clip);
    }
    return {mode,command,back,investigate,get dirty(){return !!draft;}};
  }
  return {kind,target,description,mount,number};
})();
