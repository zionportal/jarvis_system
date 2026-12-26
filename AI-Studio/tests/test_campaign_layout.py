"""Campaign dialogs: offline fixture, long rows, focus and constrained views."""
import os
from pathlib import Path
os.environ['STUDIO_TEST_SITE'] = 'https://studio.test/'
fixture=Path(__file__).with_name('test_campaign_ui.py')
ns={'__file__':str(fixture)}
exec(compile(fixture.read_text(encoding='utf-8').split('\nwith sync_playwright() as pw:',1)[0],str(fixture),'exec'),ns)
f=ns['f']
# Distinct synthetic file titles force wrapped suggestions and source paths.
for i in range(8):
    f['index_fixture']['files'].append([f'long_file_{i}',f'Coastal research example {i} with a deliberately long descriptive synthetic document title.pdf',0,1761234000-i,1])
with ns['sync_playwright']() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':1280,'height':720},reduced_motion='reduce')
    page.set_default_timeout(15000)
    page.route('**/*',ns['handle'])
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto(f['site'],wait_until='networkidle')
    q=page.locator
    f['q'],f['page']=q,page
    q('[data-page="cabinet"]').click()
    q('.cb-desk .cb-file').click()
    ns['expect'](q('.cp-surface.cb-book')).to_be_visible()
    f['navigate']('Explode')
    ns['expect'](q('.cp-board')).to_be_visible()
    f['navigate']('Show Drive ideas')
    dialog=q('.cp-dialog[open]')
    ns['expect'](dialog).to_be_visible()
    ns['expect'](dialog.locator('.options .option').first).to_be_visible()
    def check(label):
        rows=dialog.locator('.options .option')
        assert rows.count()>=2,(label,rows.count())
        data=rows.evaluate_all('''rows => rows.map(r=>{
          const b=r.getBoundingClientRect(), s=r.querySelector('span').getBoundingClientRect();
          return {top:b.top,bottom:b.bottom,height:b.height,contentTop:s.top,contentBottom:s.bottom};
        })''')
        for row in data:
            assert row['height']>=38 and row['contentTop']>=row['top']-1 and row['contentBottom']<=row['bottom']+1,(label,row)
        assert all(a['bottom']<=b['top']+1 for a,b in zip(data,data[1:])),(label,data)
        dialog.locator('input[name=keyword]').focus()
        page.keyboard.press('Tab')
        assert rows.first.evaluate('el=>document.activeElement===el'), label
        last=rows.last
        last.focus()
        last.scroll_into_view_if_needed()
        assert last.evaluate('''el=>{
          const r=el.getBoundingClientRect(), d=el.closest('dialog').getBoundingClientRect();
          return document.activeElement===el && r.top>=d.top-1 && r.bottom<=d.bottom+1 && r.left>=d.left-1 && r.right<=d.right+1;
        }'''),label
        assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth+1'),label
    for width,height,zoom in ((1280,720,1),(1280,503,1),(800,440,1),(390,844,1),(640,300,1),(1280,720,2)):
        page.set_viewport_size({'width':width,'height':height})
        page.evaluate('(z)=>document.body.style.zoom=z',zoom)
        check((width,height,zoom))
        if zoom==1:
            assert dialog.evaluate("""e=>e.getBoundingClientRect().bottom <=
                document.getElementById('voice-control').getBoundingClientRect().top"""),(width,height)
            if width>=761 and height>=440:
                assert dialog.evaluate("e=>e.scrollHeight<=e.clientHeight+1"),(width,height)
    page.evaluate('document.body.style.zoom=1')
    page.set_viewport_size({'width':390,'height':844})
    f['navigate']('Cancel')
    f['navigate']('Show sources')
    ns['expect'](dialog.locator('.sourceList>div').first).to_be_visible()
    data=dialog.locator('.sourceList>div').evaluate_all('''rows=>rows.map(r=>{const b=r.getBoundingClientRect(),s=r.querySelector('strong').getBoundingClientRect();return {top:b.top,bottom:b.bottom,inner:s.bottom}})''')
    assert all(x['inner']<=x['bottom']+1 for x in data)
    assert all(a['bottom']<=b['top']+1 for a,b in zip(data,data[1:]))
    assert not errors,errors
    assert not ns['network_attempts'],ns['network_attempts']
    browser.close()
print('PASS campaign dialog rows and focus at desktop, phone, landscape and zoom')
