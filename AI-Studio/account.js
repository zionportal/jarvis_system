(() => {
  const el=id=>document.getElementById(id);
  async function request(action,params={}) {
    const token=sessionStorage.getItem('aiStudioSession');
    if(!token)throw new Error('Please sign in to view your account.');
    const r=await fetch('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,...params})});
    const data=await r.json().catch(()=>({}));
    if(!r.ok){if(r.status===401){sessionStorage.removeItem('aiStudioSession');window.jupiter.expired();}throw new Error(data.error||'Unable to update your account.');}
    return data;
  }
  window.accountOpen=async()=>{
    el('account-signed-in').hidden=true;el('account-signed-out').hidden=true;el('account-status').textContent='';el('account-password-form').reset();
    try{const data=await request('account');el('account-email').value=data.email;el('account-role').value=data.role==='super_admin'?'Super admin':'Account';el('account-signed-in').hidden=false;}
    catch(_){el('account-signed-out').hidden=false;}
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
