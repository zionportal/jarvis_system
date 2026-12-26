"""Local-only synthetic tests for browser campaign exports."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root = Path(__file__).resolve().parents[1]
requests = []
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    def route_handler(route):
        url = route.request.url
        requests.append(url)
        if url == 'https://studio.test/':
            return route.fulfill(content_type='text/html', body='<html><body><script src="/campaign-export.js"></script></body></html>')
        if url == 'https://studio.test/campaign-export.js':
            return route.fulfill(path=str(root / 'campaign-export.js'), content_type='text/javascript')
        if url == 'https://studio.test/campaign-coast.png':
            return route.fulfill(path=str(root / 'campaign-coast.png'), content_type='image/png')
        return route.abort()
    page.route('**/*', route_handler)
    page.goto('https://studio.test/')
    result=page.evaluate('''async () => {
      const common={title:'Synthetic coastal story',project:'Demo Project',market:'Sample City',style:0};
      const output=[];
      for(const format of ['thumb','blog','pin']){
        const {blob,extension}=await studioCampaignExport({...common,format});
        const image=await createImageBitmap(blob);
        output.push({format,extension,type:blob.type,size:blob.size,width:image.width,height:image.height});image.close();
      }
      const variants=[];
      for(const style of [0,1,2]){
        const {blob}=await studioCampaignExport({...common,format:'pin',style});
        const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
        variants.push(Array.from(bytes).join(','));
      }
      return {output,variants};
    }''')
    for row, size in zip(result['output'], [(1280,720),(1200,630),(1000,1500)]):
        assert row['extension']=='png' and row['type']=='image/png' and row['size']>1000
        assert (row['width'],row['height'])==size
    assert len(set(result['variants']))==3
    video=page.evaluate('''async () => {
      const original=HTMLCanvasElement.prototype.captureStream;
      let tracks;
      HTMLCanvasElement.prototype.captureStream=function(...args){const s=original.apply(this,args);tracks=s.getTracks();return s;};
      const start=performance.now();
      const result=await studioCampaignExport({format:'video',title:'Synthetic title',project:'Demo',market:'Sample',style:1});
      const elapsed=performance.now()-start;
      const url=URL.createObjectURL(result.blob), el=document.createElement('video');el.src=url;
      await new Promise((resolve,reject)=>{el.onloadedmetadata=resolve;el.onerror=reject;});
      const value={extension:result.extension,type:result.blob.type,size:result.blob.size,elapsed,
        width:el.videoWidth,height:el.videoHeight,kinds:tracks.map(t=>t.kind),states:tracks.map(t=>t.readyState)};
      URL.revokeObjectURL(url);HTMLCanvasElement.prototype.captureStream=original;return value;
    }''')
    assert video['extension']=='webm' and video['type']=='video/webm' and video['size']>1000
    assert (video['width'],video['height'])==(1280,720)
    assert 6000 <= video['elapsed'] < 15000
    assert video['kinds']==['video'] and video['states']==['ended']
    checks=page.evaluate('''async () => {
      const common={format:'video',title:'Fixture',project:'Demo',market:'Sample'};
      const aborted=new AbortController();aborted.abort();
      const name=async promise=>{try{await promise;return 'resolved';}catch(e){return e.name;}};
      const early=await name(studioCampaignExport({...common,signal:aborted.signal}));
      const running=new AbortController();const promise=studioCampaignExport({...common,signal:running.signal});
      setTimeout(()=>running.abort(),300);const mid=await name(promise);
      const unsupported=await name(studioCampaignExport({...common,format:'audio'}));
      const badStyle=await name(studioCampaignExport({...common,format:'pin',style:5}));
      return {early,mid,unsupported,badStyle};
    }''')
    assert checks=={'early':'AbortError','mid':'AbortError','unsupported':'TypeError','badStyle':'TypeError'}
    assert set(requests) <= {'https://studio.test/','https://studio.test/campaign-export.js','https://studio.test/campaign-coast.png'}, requests
    browser.close()
print('PASS local PNG and silent WebM export, crop variants, cancellation, invalid input and network isolation')
