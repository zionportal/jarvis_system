// One editable Cabinet note per experiment. Only Cabinet may read or save it.
(function(root,factory){
  const api=factory();
  if(root)root.studioIncome=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const prefix='Income · ',header='Income experiment v1';
  const fields={title:'Title',offer:'Offer',evidence:'Evidence',next:'Next step',review:'Review date',
    status:'Status',sales:'Confirmed sales',gross:'Gross received (USD)',costs:'Costs paid (USD)',
    nights:'Overnight breakdown (USD)'};
  const limits={title:160-prefix.length,offer:400,evidence:2000,next:400,review:10,status:6,sales:9,gross:12,costs:12,nights:3000};
  const bodyKeys=Object.keys(fields).slice(1);
  const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',dateStyle:'short'});
  const today=()=>clock.format(new Date());
  const validDay=value=>/^[1-9]\d{3}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&
    new Date(value).toISOString().slice(0,10)===value;
  function check(key,value){
    const fail=hint=>{throw Object.assign(Error(hint),{field:key});};
    if(typeof value!=='string')fail('Enter '+fields[key].toLowerCase()+' as text.');
    const s=value.replace(/\r\n?/g,'\n').trim();
    if(s.length>limits[key]||/[\0-\x08\x0b-\x1f\x7f]/.test(s)||(!['offer','evidence','next','nights'].includes(key)&&/\n/.test(s)))
      fail('Check '+fields[key].toLowerCase()+' and keep it under '+(limits[key]+1)+' characters.');
    if(key==='title'&&!s)fail('Name this experiment.');
    if(key==='status'&&!['active','paused'].includes(s))fail('Choose active or paused.');
    if(key==='review'&&s&&!validDay(s))fail('Use a valid review date in YYYY-MM-DD format.');
    if(key==='sales'&&s&&!/^\d+$/.test(s))fail('Enter a whole number of confirmed sales or leave it blank.');
    if((key==='gross'||key==='costs')&&s&&!/^\d{1,9}(?:\.\d{1,2})?$/.test(s))
      fail('Enter '+fields[key].toLowerCase()+' as a positive amount, zero or blank.');
    return s;
  }
  // Each date is the morning ending a 6 PM–8 AM Central window. A breakdown
  // is a subset of received gross, never additional revenue or an estimate.
  function breakdown({nights,gross},latest){
    const amounts=new Map();
    if(!nights)return amounts;
    const fail=message=>{throw Object.assign(Error(message),{field:'nights'});};
    let sum=0;
    for(const line of nights.split('\n')){
      const [day,amount,extra]=line.trim().split(/\s+/);
      if(extra||!validDay(day)||!/^\d{1,9}(?:\.\d\d?)?$/.test(amount))
        fail('Use a morning date and amount on each line, like 2026-01-20 12.80.');
      if(latest&&day>latest)fail('Use a morning through today, Central time.');
      if(amounts.has(day))fail('Combine receipts for the same morning on one line.');
      amounts.set(day,cents(amount));sum+=cents(amount);
    }
    if(!gross||sum>cents(gross))fail('Include these receipts in Gross received first.');
    return amounts;
  }
  // Indent continuation lines so pasted research cannot add financial fields.
  function encode(input){
    const title=prefix+check('title',input.title);
    const data=Object.fromEntries(bodyKeys.map(k=>[k,check(k,input[k]??(k==='status'?'active':''))]));
    breakdown(data,today());
    const lines=bodyKeys.filter(k=>k!=='nights'||data.nights).map(key=>{
      const value=data[key];
      return fields[key]+':'+(value?' '+value.replace(/\n/g,'\n  '):'');
    });
    return {kind:'note',title,body:[header,...lines].join('\n')};
  }
  function parse(item){
    if(item?.kind!=='note'||typeof item.title!=='string'||!item.title.startsWith(prefix)||
      typeof item.body!=='string'||item.body.length>10000)return null;
    const lines=item.body.replace(/\r\n?/g,'\n').trimEnd().split('\n');
    if(lines[0]!==header)return null;
    try {
      const data={title:check('title',item.title.slice(prefix.length))};
      let i=1;
      for(const key of bodyKeys){
        if(key==='nights'&&i===lines.length){data.nights='';continue;}
        const label=fields[key]+':';
        if(!lines[i]?.startsWith(label))return null;
        let value=lines[i++].slice(label.length);
        while(lines[i]?.startsWith('  '))value+='\n'+lines[i++].slice(2);
        data[key]=check(key,value);
      }
      breakdown(data);
      return i===lines.length?data:null;
    } catch {return null;}
  }
  const isIncome=item=>!!parse(item);
  function cents(value){
    if(value==='')return null;
    const [dollars,fraction='']=value.split('.');
    return Number(dollars)*100+Number(fraction.padEnd(2,'0'));
  }
  function assess(item,data,day){
    const {title,offer,evidence,next,review,status}=data;
    const sales=data.sales===''?null:Number(data.sales),gross=cents(data.gross),costs=cents(data.costs);
    const difference=gross===null||costs===null?null:gross-costs;
    const active=status==='active',due=!!(active&&review&&review<=day);
    let stage='Research',hint='Record who would pay, what they need and one dated source.',rank=5;
    if(!active){
      stage='Paused';hint='Review the evidence before resuming.';rank=6;
    } else if(sales>=1){
      stage=sales===1?'First sale':'Repeat sales';rank=sales===1?1:2;
      if(difference===null)hint='Record gross receipts and costs, including fees, before judging the return.';
      else if(difference<=0)hint='Review costs and pricing before another test.';
      else if(sales===1)hint='Identify how the first buyer found you. Test whether a second buyer wants the same offer.';
      else if(!evidence)hint='Record where the sales came from and what it took to fulfill them.';
      else {
        stage='Scale review';
        hint='Check repeat demand, fees, time and capacity before proposing a larger test. Get approval for any spend.';
      }
    } else if(gross>0){
      stage='Receipts recorded';hint='Check what generated these receipts and whether there were any sales.';rank=3;
    } else if(offer&&evidence){
      stage='Test demand';hint='Define a small first-sale test and decide what result would justify repeating it.';rank=4;
    }
    if(active&&difference!==null&&difference<0){
      rank=0;hint='Costs exceed receipts. Check fees, pricing and time before continuing.';
    }
    return {item,data,title,sales,gross,costs,difference,active,due,review,stage,hint,rank,next:next||hint};
  }
  function ranked(items,day){
    const rows=[];
    for(const item of items||[]){
      const data=parse(item);
      if(data)rows.push(assess(item,data,day));
    }
    return rows.sort((a,b)=>Number(b.due)-Number(a.due)||
      (a.due&&a.review.localeCompare(b.review))||a.rank-b.rank||
      (a.review||'9999-12-31').localeCompare(b.review||'9999-12-31')||a.title.localeCompare(b.title,'en-US'));
  }
  function summarize(items,day=today()){
    const rows=ranked(items,day),active=rows.filter(r=>r.active),lead=active[0];
    const receipts=rows.filter(r=>r.gross!==null);
    const amounts=receipts.map(r=>breakdown(r.data).get(day)).filter(Number.isSafeInteger);
    const top=lead?{id:lead.item.id,title:lead.title,stage:lead.stage,next:lead.next,review:lead.review,due:lead.due,sales:lead.sales}:null;
    return {count:rows.length,active:active.length,due:active.filter(r=>r.due).length,
      firstSale:rows.filter(r=>r.sales>=1).length,repeat:rows.filter(r=>r.sales>=2).length,
      totalConfirmed:receipts.length?receipts.reduce((sum,r)=>sum+r.gross,0):null,top,
      ...(amounts.length?{overnight:{day,gross:amounts.reduce((sum,n)=>sum+n,0)}}:{})};
  }

  const numbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  const digits=s=>numbers.includes(s)?String(numbers.indexOf(s)):s;
  function spokenValue(key,text){
    const s=text.toLowerCase();
    if(key==='status')return s;
    if(key==='sales')return digits(s);
    if(key==='gross'||key==='costs')return digits(s.replace(/^\$/,'').replace(/ dollars?$/,''));
    if(key!=='review'||!text)return text;
    if(s==='today')return today();
    if(s==='tomorrow')return new Date(Date.parse(today())+86400000).toISOString().slice(0,10);
    const date=/^([a-z]+) (?:the )?(\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(s);
    if(!date)return s;
    const month='january february march april may june july august september october november december'.split(' ').indexOf(date[1])+1;
    return [date[3],String(month).padStart(2,'0'),date[2].padStart(2,'0')].join('-');
  }
  function mount({stage,items,save,close,message,explore,leads}){
    let rows,selected,draft,saving=false;
    let snapshot,leadList;
    function el(tag,cls='',text=''){
      const node=document.createElement(tag);
      node.className=cls;node.textContent=text;return node;
    }
    function button(text,action,cls='cb-btn'){
      const b=el('button',cls,text);b.type='button';b.onclick=action;return b;
    }
    const panel=el('section','inc-desk');
    panel.setAttribute('aria-label','Income experiments');
    stage.replaceChildren(panel);
    const dollars=n=>n===null?'—':(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
    const stamp=at=>new Date(at*1000).toLocaleString('en-US',{timeZone:'America/Chicago',
      month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})+' CT';
    const listing=/^https:\/\/www\.upwork\.com\/freelance-jobs\/apply\/[A-Za-z0-9_-]{1,240}_~[0-9]{10,30}\/?$/;
    function original(url){
      const a=el('a','inc-original','View listing ↗');
      a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
    }
    function inspect(index){
      const row=snapshot?.rows?.[index-1];
      if(!row||!listing.test(row.url)){
        message(snapshot===undefined?'Checking the local index…':'Choose one of the visible leads.');return;
      }
      const key=row.url.split('~').pop().replace(/\/$/,'');
      const saved=rows.find(r=>r.data.evidence.split('\n').some(s=>listing.test(s)&&s.replace(/\/$/,'').endsWith('_~'+key)));
      if(saved){select(saved.item.id);message('Already in this folder.');return;}
      edit(null,row.title.slice(0,limits.title),row);
    }
    function showLeads(){
      if(!leadList||draft)return;
      const list=snapshot?.rows;
      const label=list?.length?'Recent leads · Check availability':list?'No recent listings':
        snapshot===undefined?'Checking Jupiter…':'Local index unavailable';
      leadList.replaceChildren(el('small','inc-tag',label));
      list?.forEach(({title,at},i)=>{
        const b=button('',()=>inspect(i+1),'inc-choice inc-lead');
        b.append(el('span','inc-no','L'+(i+1)),el('strong','',title),el('small','','Seen '+stamp(at)));
        b.setAttribute('aria-label','Review lead '+(i+1)+' · '+title);
        leadList.append(b);
      });
    }
    leads?.then(result=>{snapshot=result;showLeads();});
    function draw(id=selected?.item.id){
      draft=null;
      rows=ranked(items,today());
      selected=rows.find(r=>r.item.id===id)||rows[0];
      const head=el('div','inc-head'),heading=el('div');
      const active=rows.filter(r=>r.active).length,due=rows.filter(r=>r.due).length;
      heading.append(el('h2','','Income experiments'),el('small','',active+' active · '+due+' due for review'));
      head.append(heading);
      if(selected&&explore)head.append(button('Explode',()=>explore(selected.item.id)));
      head.append(button('+ New idea',()=>edit(null),'cb-btn inc-primary'));
      panel.replaceChildren(head);
      const damaged=items.filter(i=>i?.kind==='note'&&typeof i.title==='string'&&i.title.startsWith(prefix)).length-rows.length;
      if(damaged)head.append(el('small','inc-warning','Check unrecognized Income notes in the notebook.'));
      if(!rows.length&&!leads){
        const intro=el('div','inc-empty');
        intro.append(el('strong','','What would someone pay for?'),
          el('p','','Save one offer, the evidence behind it and a small test. Record actual sales when they happen.'),
          button('Add your first idea',()=>edit(null),'cb-btn inc-primary'));
        panel.append(intro);return;
      }
      const body=el('div','inc-body'),list=el('div','inc-list'),card=el('article','inc-card');
      list.setAttribute('aria-label','Ideas in priority order');list.setAttribute('role','group');
      rows.forEach((r,i)=>{
        const b=button('',()=>select(i+1),'inc-choice');
        b.setAttribute('aria-current',String(r===selected));
        b.append(el('span','inc-no',String(i+1).padStart(2,'0')),el('strong','',r.title),
          el('small',r.due?'inc-warning':'',r.stage+(r.due?' · Due '+r.review:'')));
        list.append(b);
      });
      if(leads){
        leadList=el('div','inc-leads');leadList.setAttribute('aria-live','polite');list.append(leadList);
        showLeads();
      }
      if(!selected){
        card.append(el('p','','Review a lead or create your first idea. No proposal will be sent.'));
        body.append(list,card);panel.append(body);return;
      }
      const r=selected,top=el('div','inc-head'),title=el('div');
      title.append(el('span','inc-tag',r.stage),el('h3','',r.title));
      top.append(title);
      const url=leads&&r.data.evidence.split('\n').find(line=>listing.test(line));
      if(url)top.append(original(url));
      top.append(button('Edit idea',()=>edit(r)));
      const step=el('div','inc-step');
      step.append(el('span','inc-tag',r.active?'Next step':'On hold'),el('p','',r.active?r.next:r.hint),
        el('small',r.due?'inc-warning':'',r.review?(r.due?'Review due ':'Review ')+r.review+' CT':'No review date'));
      const metrics=el('dl','inc-metrics');
      for(const [label,value] of [['Sales',r.sales??'—'],['Gross received',dollars(r.gross)],
        ['Costs paid',dollars(r.costs)],['Gross less costs',dollars(r.difference)]]){
        const pair=el('div');
        pair.append(el('dt','',label),el('dd','',String(value)));metrics.append(pair);
      }
      card.append(top,step,metrics,el('small','','Manual totals in USD · A dash means unknown. Check fees, taxes and time before estimating profit.'));
      const block=(label,text)=>card.append(el('h4','inc-tag',label),el('p','',text));
      if(r.active&&r.next!==r.hint)block('Checkpoint',r.hint);
      if(!r.active&&r.data.next)block('When resumed',r.data.next);
      if(r.data.nights)block('Overnight gross by morning · CT',r.data.nights);
      block('Offer',r.data.offer||'Describe the buyer and what they would get.');
      block('Evidence',r.data.evidence||'No research recorded.');
      body.append(list,card);panel.append(body);
      list.querySelector('[aria-current="true"]').scrollIntoView({block:'nearest',inline:'nearest'});
    }
    function select(value){
      if(draft)return false;
      let row=rows.find(r=>r.item.id===value);
      if(!row){
        const key=String(value).toLowerCase();
        const hits=rows.filter(r=>r.title.toLowerCase()===key);
        const index=digits(key);
        row=/^\d+$/.test(index)?rows[Number(index)-1]:hits.length===1&&hits[0];
      }
      if(!row){message('Choose an idea by number or unique title.');return false;}
      draw(row.item.id);
      const title=panel.querySelector('h3');
      title.tabIndex=-1;title.focus({preventScroll:true});
      title.scrollIntoView({block:'nearest'});
      return true;
    }
    function edit(row,name='',lead){
      const values=row?.data||{title:name,status:'active',...(lead?{
        evidence:'Observed in the Upwork index '+stamp(lead.at)+'. Availability and terms unverified.\n'+lead.url,
        next:'Confirm the listing is open. Check scope, budget, time and Connects before considering a proposal.'
      }:{})};
      const form=el('form','inc-edit'),grid=el('div','inc-grid'),head=el('div','inc-head');
      const inputs={},report=el('div','inc-warning');
      report.setAttribute('role','alert');
      form.autocomplete='off';
      const submit=el('button','cb-btn inc-primary','Save idea');submit.type='submit';
      head.append(el('h2','',row?'Edit experiment':lead?'Review lead':'New experiment'));
      if(lead)head.append(original(lead.url));
      head.append(button('Cancel',back),submit);
      const hints={title:'Name this idea',offer:'Who would pay, and for what? Label any estimates.',
        evidence:'What did you observe? Include the source and date.',next:'What will you try or check next?'};
      for(const key of Object.keys(fields)){
        const multiline=['offer','evidence','next','nights'].includes(key);
        const label=el('label','inc-'+key,key==='review'?'Review date (CT)':fields[key]);
        const input=el(key==='status'?'select':multiline?'textarea':'input');
        if(key==='status'){
          for(const state of ['active','paused']){
            const option=el('option','',state==='active'?'Active':'Paused');
            option.value=state;input.append(option);
          }
        } else {
          if(key==='sales')input.inputMode='numeric';
          if(key==='gross'||key==='costs')input.inputMode='decimal';
          if(key==='review')input.type='date';
          if(multiline)input.rows=key==='evidence'?4:2;
          input.maxLength=limits[key];input.placeholder=hints[key]||'Unknown';
        }
        input.required=key==='title';input.name=key;input.value=values[key]||'';
        inputs[key]=input;label.append(input);
        if(key==='sales')grid.append(el('p','inc-note','Enter cumulative, confirmed totals only. Leave unknowns blank. Saving updates this private notebook only.'));
        if(key==='nights'){
          input.placeholder=today()+' 12.80';
          grid.append(el('p','inc-note','Optional · Split out receipts already included in gross. One morning date and amount per line, covering 6 PM to 8 AM Central. Leave blank if unknown.'));
        }
        grid.append(label);
      }
      form.append(head,report,grid);panel.replaceChildren(form);
      draft={form,inputs,report};
      const id=row?.item.id||crypto.randomUUID();
      form.onsubmit=async event=>{
        event.preventDefault();
        if(saving||draft?.form!==form)return;
        let note;
        try{
          note=encode(Object.fromEntries(Object.entries(inputs).map(([key,field])=>[key,field.value])));
        } catch(error){report.textContent=error.message;inputs[error.field]?.focus();return;}
        const lock=busy=>{saving=busy;for(const field of form.elements)field.disabled=busy;};
        lock(true);report.textContent='Saving…';
        try {
          await save({...note,id,...(row?{revision:row.item.revision}:{})});
        } catch(error){
          lock(false);
          report.textContent=error?.message?.includes('changed')?
            'This note changed. Copy your edits, cancel and refresh.':'Save unconfirmed. Check the notebook before retrying.';
          return;
        }
        lock(false);
        if(!panel.isConnected)return;
        draw(id);message('Experiment saved.');
      };
      inputs.title.focus();
    }
    function back(){
      if(saving)message('Saving this experiment…');
      else if(draft){draw();message('Edit canceled.');}
      else close();
      return true;
    }
    function command(raw){
      const text=String(raw||'').trim().replace(/^(?:hey )?ava[ ,]+/i,'').replace(/^(?:(?:can|could|would) you )?(?:please )?/i,'').replace(/[.?!]+$/,'');
      const words=text.toLowerCase();
      if(saving){message('Saving this experiment…');return true;}
      if(leads&&/^(?:open|view) (?:the |original )?(?:listing|listing link)$/.test(words)){
        const link=panel.querySelector('.inc-original');
        if(link)link.click();else message('Choose a lead first.');
        return true;
      }
      if(/^(?:go )?back$|^cancel(?: (?:idea|experiment|edit))?$/.test(words))return back();
      if(draft){
        if(/^save(?: (?:this |the )?(?:idea|experiment|changes))?$/.test(words)){
          draft.form.requestSubmit();return true;
        }
        const set=/^(?:set|change|replace) (?:the )?(.+?) (?:to|with) (.+)$/i.exec(text);
        const night=/^(?:set|change|replace|clear) (?:the )?overnight (?:gross|receipts)(?: for (\d{4}-\d\d-\d\d))?(?: (?:to|with) (.+))?$/i.exec(text);
        if(night&&(words.startsWith('clear ')===!night[2])){
          const day=night[1]||today(),input=draft.inputs.nights;
          try{
            const lines=input.value.trim().split('\n').filter(l=>l.trim()&&!l.trim().startsWith(day+' '));
            if(night[2])lines.push(day+' '+spokenValue('gross',night[2]));
            const nights=check('nights',lines.join('\n'));
            breakdown({nights,gross:draft.inputs.gross.value},today());
            input.value=nights;input.focus();draft.report.textContent='';
            message('Overnight breakdown updated for '+day+' in this draft.');
          }catch(error){draft.report.textContent=error.message;}
          return true;
        }
        const change=set||/^clear (?:the )?(.+)$/i.exec(text);
        if(change){
          const alias={name:'title','next step':'next','review date':'review','confirmed sales':'sales',
            'gross received':'gross',receipts:'gross','costs paid':'costs',cost:'costs'};
          const label=change[1].toLowerCase(),key=Object.hasOwn(alias,label)?alias[label]:label;
          if(Object.hasOwn(fields,key)){
            try{
              draft.inputs[key].value=check(key,spokenValue(key,change[2]||''));
              draft.report.textContent='';draft.inputs[key].focus();message(fields[key]+' updated in this draft.');
            } catch(error){draft.report.textContent=error.message;}
            return true;
          }
        }
        message('Finish or cancel this idea first.');return true;
      }
      if(/^(?:(?:go )?back to (?:the )?notebook|close (?:the )?(?:income desk|income experiments))$/.test(words))return back();
      if(leads&&/^read (?:the |my )?(?:upwork )?(?:leads|listings)(?: aloud)?$/.test(words)){
        const text=snapshot?.rows.map((row,i)=>'Lead '+(i+1)+'. '+row.title+'.').join(' ');
        if(text)window.studioInquiry.speak('Unverified listings. '+text,message);
        else message(snapshot===undefined?'Checking the local index…':'No recent leads available.');
        return true;
      }
      const lead=/^(?:review|open|show|choose|select|inspect|explore) (?:the )?(?:upwork )?(?:lead|listing|job) (?:number )?(\w+)$/.exec(words);
      if(lead&&leads){inspect(Number(digits(lead[1])));return true;}
      const add=/^(?:new|add|create|start)(?: an?)? (?:income )?(?:idea|experiment)(?: (?:called )?(.+))?$/i.exec(text);
      if(add){edit(null,add[1]);return true;}
      const pick=/^(open|show|edit|update) (?:me )?(?:(?:the|this) )?(?:income )?(?:idea|experiment)(?: (?:number )?(.+))?$/.exec(words);
      if(!pick)return false;
      if(pick[2]&&!select(pick[2]))return true;
      if(!selected)message('Add an idea first.');
      else if(pick[1]==='edit'||pick[1]==='update')edit(selected);
      else message(selected.title+' · '+selected.stage);
      return true;
    }
    draw();
    return {command,back,select,get selectedId(){return selected?.item.id;},
      get dirty(){return !!draft;},get saving(){return saving;}};
  }
  return {encode,parse,isIncome,summarize,mount};
});
