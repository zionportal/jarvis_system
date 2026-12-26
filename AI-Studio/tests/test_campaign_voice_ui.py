"""Offline campaign voice routing with synthetic clips and relay replies."""
import os
from pathlib import Path
os.environ.setdefault('STUDIO_TEST_SITE', 'https://studio.test/')
p=Path(__file__).with_name('test_cabinet_ui.py')
f={'__file__':str(p)}
exec(compile(p.read_text(encoding='utf-8').split('\nwith sync_playwright() as pw:',1)[0],str(p),'exec'),f)
with f['sync_playwright']() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page()
    page.route('**/*',f['handle'])
    page.goto(f['site'],wait_until='networkidle')
    result=page.evaluate('''async()=>{
      const original={bind:window.studioCabinet.campaignCommand,active:window.studioCabinet.activeCampaign,
        long:window.quickVoice.recordLong};
      let token={}, calls=0,mode='success',dispatched=[],legacy=0;
      window.studioCabinet.activeCampaign=()=>token;
      window.studioCabinet.campaignCommand=t=>{dispatched.push(t);return mode!=='unrecognized';};
      window.studioCabinet.command=()=>{legacy++;return true;};
      window.quickVoice.recordLong=async(_signal,listen)=>{listen();return ['clip1','clip2','clip3'];};
      window.jupiter.bind(async(action)=>{
        if(action==='session')return {ok:true};
        if(action!=='jupiter-dictate')throw Error('Unexpected call');
        calls++;
        if(mode==='failure'&&calls===2)throw Error('Unavailable');
        if(mode==='empty'&&calls===2)return {text:''};
        if(mode==='changed'&&calls===2)token={};
        return {text:['Go down that coastal','guides rabbit hole and','find the gaps'][calls-1]};
      });
      async function run(which){mode=which;calls=0;dispatched=[];legacy=0;token={};
        try {await window.jupiter.desktopQuestion(null,new AbortController().signal,()=>{},()=>{});return {calls,dispatched,legacy};}
        catch(e){return {calls,dispatched,legacy,error:e.message};}}
      const a=await run('success'),b=await run('empty'),c=await run('failure'),d=await run('changed'),e=await run('unrecognized');
      return {a,b,c,d,e};
    }''')
    assert result['a']=={'calls':3,'dispatched':['Go down that coastal guides rabbit hole and find the gaps'],'legacy':0},result
    for key in ('b','c','d'):
        assert result[key]['dispatched']==[] and result[key]['legacy']==0 and result[key]['error'],result
    assert result['e']['legacy']==0 and result['e']['error'],result
    browser.close()
print('PASS campaign speech joins once, rejects incomplete/error/context change, blocks unrelated fallback')
