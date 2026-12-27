// Market Radar shares the Cabinet's owner session, command router and Research Desk.
'use strict';
window.studioRadarDesk=function({root,session,signal,el,button,message,initial,investigate}){
  const model=window.studioRadarData;
  const shell=el('section','cb-content'),status=el('div','cb-status');
  shell.id='market-radar';
  shell.setAttribute('aria-label','Market Radar');
  status.setAttribute('role','status');
  root.replaceChildren(shell,status);
  const board=window.MarketRadar.create({root:shell,onAction});
  const state={selectedId:initial.id||'trends',signalIndex:0,sources:[],paused:!!initial.url,loading:false,error:''};
  const selected=()=>state.sources.find(s=>s.id===state.selectedId);
  const current=()=>selected()?.signals[state.signalIndex];
  const active=()=>!signal.aborted&&session.signedIn&&shell.isConnected&&window.workspacePage()==='cabinet';
  let dialog=null,busy=false,timer,polls=0,sequence=0,readOnLoad=initial.spoken,returnUrl=initial.url;
  function render(){
    if(!active())return;
    state.editing=!!dialog;
    board.render(state);
  }
  function selectNav(){
    for(const nav of document.querySelectorAll('.nav')){
      const match=nav.hasAttribute('data-radar');
      nav.classList.toggle('active',match);
      nav.setAttribute('aria-current',match?'page':'false');
    }
  }
  function say(spoken=true){
    const source=selected(),item=current();
    if(!source)return message('Checking Jupiter…');
    const words=[source.name,source.status,item?.title||'No signals yet.',item?.detail].filter(Boolean).join('. ');
    if(spoken)window.studioInquiry.speak(words,message);
  }
  function sourceData(row){
    const base=model.byId(row.id);
    const matched=row.signals.filter(s=>s.match).length;
    const manual=base.mode==='manual';
    let status=manual?(Date.parse(row.nextCheck)<=Date.now()?'Manual review due':'Manual review'):
      row.lastCheck?'Public feed checked':'Awaiting first check';
    if(!row.enabled)status='Paused';
    else if(row.pending)status='Checking on Jupiter…';
    else if(row.failed)status=row.lastCheck?'Update failed · Showing previous check':'Feed unavailable · Retry scheduled';
    const recent=row.signals.filter(s=>s.fresh).length;
    if(recent)status+=' · '+recent+' new in last check';
    if(row.watchlist.length)status+=' · '+matched+' topic '+(matched===1?'match':'matches');
    return {...base,...row,status,frequency:row.enabled?model.frequency(row.hours):'Paused',
      signals:row.signals.map(s=>({...s,date:s.publishedAt,
        detail:[s.fresh?'New':'',s.match?'Topic match':'',s.manual?'Your observation':'',s.detail].filter(Boolean).join(' · ')}))};
  }
  function schedule(){
    clearTimeout(timer);
    if(!active()||dialog||document.hidden||state.error)return;
    const checking=state.sources.some(s=>s.pending);
    if(checking&&polls++>=8){
      state.error='Jupiter is still checking. Refresh to see the latest results.';render();return;
    }
    if(!checking)polls=0;
    // Avoid polling the owner API while idle. Jupiter refreshes its own cache.
    const next=Math.min(...state.sources.filter(s=>s.nextCheck&&s.mode!=='manual').map(s=>Date.parse(s.nextCheck)));
    const delay=checking?Math.min(8000,1500+polls*500):Math.min(86400000,Math.max(60000,next-Date.now()+5000));
    timer=setTimeout(()=>load(),delay);
  }
  async function load(request={op:'read'},foreground=false){
    if(!active())return;
    clearTimeout(timer);
    const mark=++sequence;
    if(foreground){polls=0;state.loading=true;message('');}
    state.error='';render();
    try{
      const snapshot=await session.request('market-radar',{request},{signal:AbortSignal.any([signal,AbortSignal.timeout(14000)])});
      if(!active()||mark!==sequence)return;
      const oldUrl=returnUrl||current()?.url;
      returnUrl=null;
      state.sources=model.snapshot(snapshot).sources.map(sourceData);
      if(!selected())state.selectedId=state.sources[0].id;
      state.signalIndex=Math.max(0,selected().signals.findIndex(s=>s.url===oldUrl));
      if(request.op==='capture')state.signalIndex=Math.max(0,selected().signals.findIndex(s=>s.manual&&s.title===request.title&&s.url===request.url));
      if(snapshot.notice==='saved'){dismiss();message(request.op==='capture'?'Signal recorded.':request.op==='review'?'Review recorded.':'Watchlist saved.');}
      if(snapshot.notice==='recent')message('Checked recently. Allow ten minutes between manual checks.');
      if(snapshot.notice==='paused')message('Resume this source in Edit watchlist to check it.');
      if(readOnLoad&&!selected().pending){readOnLoad=false;say();}
    }catch(err){
      if(!active()||mark!==sequence)return;
      if(dialog){
        dialog.alert.textContent=err.message?.includes('changed')?'This source changed. Cancel and refresh before editing.':
          'Save unconfirmed. Cancel and refresh to check your changes.';
      }else{
        state.error='Jupiter unavailable. '+(state.sources.length?'Showing the previous snapshot. ':'')+'Refresh to reconnect.';
        if(!state.sources.length)state.sources=model.sources.map(s=>({...s,status:'Offline',signals:[],frequency:'Unavailable'}));
      }
    }finally{
      if(mark===sequence&&active()){
        busy=false;
        if(dialog)for(const control of dialog.form.elements)control.disabled=false;
        state.loading=false;render();schedule();
      }
    }
  }
  function dismiss(){
    if(!dialog)return;
    const {box,previous}=dialog;
    dialog=null;
    box.close();box.remove();shell.inert=false;
    if(previous?.isConnected)previous.focus({preventScroll:true});
    render();schedule();
  }
  function editor(op,title=''){
    const source=selected();
    if(!source?.revision||state.error)return message('Refresh the connection to Jupiter first.');
    if(source.pending||state.loading)return message('Wait for this check to finish.');
    clearTimeout(timer);
    const box=el('dialog','cb-editor radar-editor'),form=el('form'),alert=el('p','cb-report');
    const setting=op==='configure',capture=op==='capture';
    const heading=setting?'Edit watchlist':capture?'Add signal':'Confirm review';
    const submit=el('button','cb-btn cb-save',setting?'Save watchlist':capture?'Save signal':'Confirm review');
    box.setAttribute('aria-label',heading);alert.setAttribute('role','alert');
    form.append(el('small','',source.name),el('h2','',heading));
    const fields={};
    function field(key,label,value,max=0,type='text'){
      const wrap=el('label',''),input=el(type==='select'?'select':'input');
      if(type!=='select')input.type=type;
      if(max)input.maxLength=max;
      if(type==='checkbox')input.checked=value;
      else input.value=value;
      input.name=key;input.setAttribute('aria-label',label);
      wrap.append(el('span','',label),input);form.append(wrap);fields[key]=input;
      return input;
    }
    const payload={op,id:source.id,revision:source.revision};
    if(setting){
      field('topics','Topics',source.watchlist.join(', '),334).placeholder='Printables, creators, local search';
      form.append(el('small','','Separate up to eight topics with commas. Jupiter matches titles privately. Selecting a topic opens a search on that platform.'));
      const rate=field('rate','Frequency','',0,'select');
      for(const h of model.hours)rate.add(new Option(model.frequency(h),String(h)));
      rate.value=String(source.hours);
      const next=field('next',source.mode==='manual'?'Next review · Central time':'Next check · Central time',
        source.nextCheck&&Date.parse(source.nextCheck)>Date.now()+60000?model.local(source.nextCheck):'',0,'datetime-local');
      const enabled=field('enabled',source.mode==='manual'?'Keep review dates':'Keep checking on Jupiter',source.enabled,0,'checkbox');
      form.append(el('small','','Leave the date blank to use the selected interval from now.'));
      rate.onchange=()=>{next.value='';};
      enabled.onchange=()=>{next.disabled=!enabled.checked;};
      enabled.onchange();
    }else if(capture){
      field('title','Signal title',title,150);
      field('detail','Observation','',130);
      field('url','Source URL',source.url,512,'url');
      form.append(el('small','','Use a public link from this source. The radar keeps the last ten observations. Investigate to keep a research note.'));
    }else form.append(el('p','','Record that you reviewed X and move the next review forward by '+source.hours+' hours?'));
    const actions=el('div','cb-editor-actions');
    submit.type='submit';
    actions.append(button('Cancel',null,dismiss),submit);
    form.append(alert,actions);box.append(form);
    dialog={box,form,alert,fields,previous:document.activeElement};
    root.append(box);shell.inert=true;render();box.show();
    (form.querySelector('input')||submit).focus();
    form.onsubmit=event=>{
      event.preventDefault();
      if(busy||!active())return;
      if(setting){
        const terms=fields.topics.value.split(',').map(s=>s.trim()).filter(Boolean);
        if(!model.watch(terms))return alert.textContent='Use up to eight different topics of 40 characters or fewer.';
        const enabled=fields.enabled.checked;
        Object.assign(payload,{watchlist:terms,hours:Number(fields.rate.value),enabled,
          next:enabled&&fields.next.value?model.epoch(fields.next.value):null});
      }else if(capture){
        Object.assign(payload,{title:fields.title.value.trim(),detail:fields.detail.value.trim(),url:fields.url.value.trim()});
      }
      if(!model.valid(payload)){
        alert.textContent=setting?'Choose a future Central time within one year. Avoid the daylight saving changeover hour.':
          'Enter a title and public HTTPS link for '+source.name+'. Avoid account or sign-in links.';
        return;
      }
      busy=true;alert.textContent='Saving on Jupiter…';
      for(const control of form.elements)control.disabled=true;
      load(payload);
    };
  }
  function back(){
    if(busy)return;
    if(dialog)dismiss();
    else window.workspaceNavigate('overview');
  }
  function onAction(action,value,options={}){
    if(!active()||dialog)return;
    const s=selected();
    if(!options.automatic){message('');window.studioInquiry.quiet();readOnLoad=false;}
    if(action==='close')return back();
    if(action==='refresh'){
      if(state.loading)return;
      return load(s&&s.mode!=='manual'&&!state.error?{op:'refresh',id:s.id}:{op:'read'},true);
    }
    if(!s)return;
    if(action==='select'&&model.byId(value)){
      state.selectedId=value;state.signalIndex=0;
    }
    if(action==='signal'){
      if(!s.signals[value])return message('Choose an available signal number.');
      state.signalIndex=value;
      if(!options.automatic)state.paused=true;
    }
    if(action==='pause')state.paused=value;
    if(action==='topic'){
      const url=model.topic(s.id,s.watchlist?.[value]);
      if(!url)return message('Choose a topic on this watchlist.');
      state.paused=true;render();
      window.open(url,'_blank','noopener,noreferrer');
      return;
    }
    if(action==='edit')return editor('configure');
    if(action==='add')return editor('capture',value);
    if(action==='review'&&s.id==='x')return editor('review');
    if(action==='investigate'){
      const item=s.signals[value];
      if(!item)return message('Choose a signal to investigate.');
      return investigate({title:item.title,url:item.url,source:s.name+(item.manual?' · Owner observation':''),at:item.publishedAt},
        {id:s.id,url:item.url});
    }
    render();
  }
  function editCommand(raw,words){
    const {fields,alert,form}=dialog;
    if(busy)return true;
    if(/^(?:cancel|discard|close)(?: edit| changes)?$/.test(words)){dismiss();return true;}
    if(words===form.querySelector('.cb-save').textContent.toLowerCase()||
       (words==='save changes'&&fields.enabled)){form.requestSubmit();return true;}
    if(fields.enabled&&/^(?:pause|resume) (?:checks|updates|source)$/.test(words)){
      fields.enabled.checked=words.startsWith('resume');fields.enabled.onchange();return true;
    }
    const input=/^(?:set |change )?(?:(?:the|my) )?(topics|watch ?list|frequency|next (?:check|review)|title|signal title|observation|source url)(?: to| for)? (.+)$/i.exec(raw);
    if(input){
      const key=input[1].toLowerCase(),value=input[2].trim();
      const target=fields[({topics:'topics',watchlist:'topics','watch list':'topics',frequency:'rate','next check':'next','next review':'next',
        title:'title','signal title':'title',observation:'detail','source url':'url'})[key]];
      if(target){
        if(target===fields.next){
          const v=model.when(value);
          if(!v){alert.textContent='Try “Set next check to tomorrow at 9 AM”.';return true;}
          target.value=v;
        }else if(target===fields.rate){
          const option=model.hours.find(h=>model.frequency(h).toLowerCase()===value.toLowerCase().replace(/\b(\w+)\b/g,w=>model.number(w)>0?model.number(w):w));
          if(!option){alert.textContent='Choose an available interval, such as every two days or weekly.';return true;}
          target.value=String(option);target.onchange();
        }else target.value=target===fields.topics?value.replace(/\s+(?:and|comma)\s+/gi,', '):value;
        alert.textContent='';target.focus();return true;
      }
    }
    alert.textContent='Review the fields, then use '+form.querySelector('.cb-save').textContent+' or Cancel.';
    return true;
  }
  function command(raw,spoken){
    const words=raw.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    if(dialog)return editCommand(raw,words);
    const target=model.target(raw,true);
    if(target){
      if(target.id)onAction('select',target.id);
      if(spoken)say();
      return true;
    }
    if(/^(?:back|go back|close(?: the)?(?: (?:market|marketing))? (?:radar|scanner))$/.test(words)){back();return true;}
    if(/^(?:read (?:that back|this|signal)|summarize this)$/.test(words)){say();return true;}
    if(words==='stop'){window.studioInquiry.quiet();return true;}
    if(/^(?:open|visit) (?:the )?(?:provider|source|website)$/.test(words)){
      shell.querySelector('.mr-site[href]')?.click();return true;
    }
    if(/^(?:visit (?:the )?signal|open (?:the )?(?:signal link|original|original source))$/.test(words)){
      const link=shell.querySelector('.mr-report[href]');
      if(link)link.click();else message('Choose an available signal first.');
      return true;
    }
    const topic=/^(?:open|look up|search) topic (?:number )?(\w+)$/.exec(words);
    if(topic){onAction('topic',model.number(topic[1])-1);return true;}
    if(/^(?:refresh|refresh radar|refresh source|check (?:again|now))$/.test(words)){onAction('refresh');return true;}
    if(/^(pause|resume|stop|start)(?: rotation| cycling)$/.test(words)){onAction('pause',/^(pause|stop)/.test(words));return true;}
    if(/^(?:edit|change|show)(?: the| my)? (?:watch ?list|schedule|topics)$/.test(words)){onAction('edit');return true;}
    if(/^(?:set|change) (?:topics|frequency|next (?:check|review)|watch ?list) /.test(words)){
      onAction('edit');if(dialog)editCommand(raw,words);return true;
    }
    if(/^(?:add|record|new) (?:a )?(?:signal|observation)(?: |$)/.test(words)){
      onAction('add',raw.replace(/^(?:add|record|new) (?:a )?(?:signal|observation)\s*/i,''));return true;
    }
    if(words==='mark reviewed'&&selected()?.id==='x'){onAction('review');return true;}
    if(/^(?:next|previous|prior)(?: signal| item)?$/.test(words)){
      const n=selected()?.signals.length||0;
      if(n){onAction('signal',(state.signalIndex+(words.startsWith('next')?1:n-1))%n);if(spoken)say();}
      else message('No signals available yet.');
      return true;
    }
    const pick=/^(investigate|research|show|select|open|explore|let s do)(?: (?:that|this|the))?(?: (?:signal|item|number|one))?(?: (?:number )?(\w+))?$/.exec(words);
    if(pick&&(!pick[2]||model.number(pick[2])>0)){
      const i=pick[2]?model.number(pick[2])-1:state.signalIndex;
      if(['investigate','research','explore'].includes(pick[1]))onAction('investigate',i);
      else{onAction('signal',i);if(spoken)say();}
      return true;
    }
    return false;
  }
  function suspend(){clearTimeout(timer);window.studioInquiry.quiet();}
  function resume(){selectNav();if(!dialog)load();}
  function visibility(){if(document.hidden)suspend();else if(active())resume();}
  document.addEventListener('visibilitychange',visibility);
  selectNav();load({op:'read'},true);
  if(document.activeElement!==document.getElementById('direction'))shell.querySelector('h1')?.focus({preventScroll:true});
  return {command,back,suspend,resume,get dirty(){return !!dialog;},
    destroy(){sequence++;suspend();board.destroy();document.removeEventListener('visibilitychange',visibility);}};
};
