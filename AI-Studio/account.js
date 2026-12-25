(() => {
  const el=id=>document.getElementById(id);
  const auth=window.studioSession,request=auth.request;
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
