(() => {
  const el=id=>document.getElementById(id);
  const auth=window.studioSession,request=auth.request;
  const personality=window.AvaPersonality;
  if(personality)setupPersonality();

  function setupPersonality(){
    const key='ava.personality.v1';
    const openButton=el('personality-open'), dialog=el('personality'), form=el('personality-form');
    const caption=el('personality-caption'), originalCaption=caption.textContent;
    let saveTimer;
    function resetCaption(){
      clearTimeout(saveTimer);
      caption.textContent=originalCaption;
    }
    const rule=el('personality-rule'), enabled=el('personality-enabled'), example=el('personality-example');
    const address=el('personality-address'),greet=el('personality-greet');
    const status=el('personality-status'), switches=el('personality-switches'), inputs={};
    const {options,defaults,limit}=personality;
    rule.maxLength=limit;
    let current=defaults, storageWarning='', editing=false;
    for(const [name,label,hint] of options){
      const row=document.createElement('label'), words=document.createElement('span');
      const detail=document.createElement('small'), input=document.createElement('input');
      words.textContent=label;
      detail.textContent=hint;
      words.append(detail);
      input.type='checkbox';
      input.setAttribute('role','switch');
      input.setAttribute('aria-label',label);
      input.id='personality-'+name;
      inputs[name]=input;
      row.append(words,input);
      switches.append(row);
    }
    function load(){
      current=defaults;
      storageWarning='';
      if(!auth.signedIn)return;
      try{
        const value=localStorage.getItem(key);
        if(value===null)return;
        const decoded=JSON.parse(value);
        if(personality.valid(decoded))current=decoded;
        else storageWarning='Saved preferences were invalid. Using defaults.';
      }catch{storageWarning='Couldn’t load preferences. Using defaults.';}
    }
    function draft(){
      const value={rule:rule.value.trim(),useRule:enabled.checked,address:address.value.trim(),greet:greet.checked};
      for(const [name,input] of Object.entries(inputs))value[name]=input.checked;
      return value;
    }
    function preview(){
      const value=draft();
      el('personality-count').textContent=rule.value.length+' / '+limit;
      el('personality-preview').textContent=personality.example(value);
      example.hidden=!!value.rule;
      rule.classList.toggle('per-paused',!value.useRule);
    }
    function updateGreeting(){
      const greeting=auth.signedIn&&current.greet ? personality.greeting(current) : '';
      const heading=el('ava-greeting');
      if(heading.textContent!==greeting)heading.textContent=greeting;
      const empty=el('vibe-messages').querySelector('.vibe-empty');
      if(empty)empty.textContent=greeting||'Start a conversation. Your ideas will appear here.';
      if(dialog.open)preview();
    }
    function fill(value){
      rule.value=value.rule;
      enabled.checked=value.useRule;
      address.value=value.address;
      greet.checked=value.greet;
      for(const [name,input] of Object.entries(inputs))input.checked=value[name];
      preview();
    }
    function open(changes={}){
      if(!auth.signedIn||dialog.open)return;
      resetCaption();
      load();
      editing=false;
      const value={...current,...changes};
      fill(value);
      status.textContent=storageWarning||(Object.keys(changes).length?'Review and save to apply.':'');
      dialog.showModal();
      dialog.querySelector('.per-body').scrollTop=0;
      if(changes.rule!==undefined)rule.focus();
      if(changes.address!==undefined)address.focus();
    }
    function clearDraft(){
      editing=false;
      rule.value='';
      address.value='';
      status.textContent='';
      el('personality-preview').textContent='';
    }
    function close(){
      if(dialog.open)dialog.close();
      clearDraft();
    }
    openButton.onclick=()=>open();
    el('personality-close').onclick=el('personality-cancel').onclick=close;
    dialog.addEventListener('cancel',()=>clearDraft());
    form.oninput=()=>{
      editing=true;
      status.textContent='';
      preview();
    };
    example.onclick=()=>{
      if(rule.value.trim())return;
      rule.value='Lead with your recommendation and tell me what might change your mind.';
      enabled.checked=true;
      form.oninput();
      rule.focus();
    };
    el('personality-reset').onclick=()=>{
      editing=true;
      fill(defaults);
      status.textContent='Save to restore defaults.';
    };
    form.onsubmit=event=>{
      event.preventDefault();
      if(!auth.signedIn||!dialog.open)return close();
      const value=draft();
      if(!personality.validAddress(value.address)){
        status.textContent='Use one name or title, or leave it blank.';
        return address.focus();
      }
      if(!personality.valid(value)){
        status.textContent=rule.value.length>limit?'Use up to '+limit+' characters.':'Remove hidden control characters.';
        return rule.focus();
      }
      try{
        if(Object.keys(defaults).every(k=>value[k]===defaults[k]))localStorage.removeItem(key);
        else localStorage.setItem(key,JSON.stringify(value));
      }catch{
        status.textContent='Couldn’t save. Allow site storage and try again.';
        return;
      }
      current=value;
      close();
      updateGreeting();
      if(window.workspacePage()==='account'){
        caption.textContent=window.vibeIsActive()?'Saved. Voice changes apply next session.':'Personality saved on this device.';
        saveTimer=setTimeout(resetCaption,5000);
      }
    };
    function session(){
      if(!auth.signedIn){close();resetCaption();}
      openButton.hidden=!auth.signedIn;
      load();
      updateGreeting();
    }
    window.addEventListener('studio-session',session);
    window.addEventListener('storage',event=>{
      if(!auth.signedIn||(event.key!==key && event.key!==null))return;
      load();
      updateGreeting();
      if(!dialog.open)return;
      if(!editing)fill(current);
      status.textContent=editing?'Changed in another tab. Save to replace those settings.':'Updated in another tab.';
    });
    window.addEventListener('pagehide',close);
    session();
    window.studioPersonality={
      command(text){
        const changes=personality.command(text);
        if(!changes||!auth.signedIn)return false;
        open(changes);
        return true;
      },
      updateGreeting,
      greeting:()=>auth.signedIn&&current.greet?personality.greeting(current):'',
      localReply:text=>auth.signedIn?personality.localReply(text,current):'',
      conversation:reads=>auth.signedIn?{
        personality:personality.forConversation(current,reads),timeZone:personality.timeZone()
      }:{}
    };
  }
  function clear(){
    el('account-signed-in').hidden=el('account-signed-out').hidden=true;
    el('account-email').textContent=el('account-role').textContent=el('account-status').textContent='';
    el('account-password-panel').open=false;
    el('account-password-form').reset();
  }
  window.accountOpen=async()=>{
    clear();
    try{
      if(!await auth.ready()){el('account-signed-out').hidden=false;return;}
      const data=await request('account');
      if(!auth.signedIn)return;
      el('account-email').textContent=data.email;
      el('account-role').textContent=data.role==='super_admin'?'Super admin':'Account';
      el('account-signed-in').hidden=false;
    }catch(error){el('account-status').textContent=error.message;}
  };
  window.addEventListener('studio-session',({detail})=>{
    if(!detail.signedIn){clear();el('account-signed-out').hidden=false;}
    else if(window.workspacePage()==='account' && !detail.startup)window.accountOpen();
  });
  el('account-logout').onclick=async()=>{
    try{await auth.logout();}
    catch{el('account-status').textContent='Sign-out could not be confirmed. Check your connection and try again.';}
  };
  el('account-password-form').onsubmit=async event=>{
    event.preventDefault();const pass=el('account-password').value,confirm=el('account-confirm').value,status=el('account-status'),button=el('account-save');
    if(pass!==confirm){status.textContent='The passwords do not match.';return;}
    button.disabled=true;status.textContent='Saving your password…';
    try{await request('set-password',{password:pass});el('account-password-form').reset();status.textContent='Password saved. You can use it to sign in with your email.';}
    catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  };
})();
