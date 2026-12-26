// Locally rendered campaign artwork. The caller controls the explicit download.
(function(scope){
  'use strict';
  const sizes={thumb:[1280,720],blog:[1200,630],pin:[1000,1500],video:[1280,720]};
  const abortError=()=>new DOMException('Export cancelled','AbortError');
  function loadImage(signal){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted)return reject(abortError());
      const img=new Image();
      const cleanup=()=>{img.onload=null;img.onerror=null;signal?.removeEventListener('abort',cancel);};
      const cancel=()=>{cleanup();img.src='';reject(abortError());};
      img.onload=()=>{cleanup();resolve(img);};
      img.onerror=()=>{cleanup();reject(new Error('Campaign backdrop is unavailable.'));};
      signal?.addEventListener('abort',cancel,{once:true});
      img.src='/campaign-coast.png';
    });
  }
  function lines(ctx,text,maxWidth,maxLines){
    const words=text.split(/\s+/).filter(Boolean), out=[];
    let line='';
    for(const word of words){
      const next=line?line+' '+word:word;
      if(ctx.measureText(next).width<=maxWidth){line=next;continue;}
      if(line){out.push(line);line='';}
      if(ctx.measureText(word).width>maxWidth){
        let short=word;
        while(short.length>1&&ctx.measureText(short+'…').width>maxWidth)short=short.slice(0,-1);
        out.push(short+'…');
      } else line=word;
      if(out.length>=maxLines)break;
    }
    if(line&&out.length<maxLines)out.push(line);
    if(out.length===maxLines && words.join(' ').length>out.join(' ').length && !out.at(-1).endsWith('…')){
      let end=out.at(-1);
      while(end.length>1&&ctx.measureText(end+'…').width>maxWidth)end=end.slice(0,-1);
      out[out.length-1]=end+'…';
    }
    return out;
  }
  function draw(ctx,img,w,h,title,project,market,style,progress){
    const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const sw=w/scale,sh=h/scale;
    // Three genuine cover crops; the source keeps its aspect ratio.
    const sx=(img.naturalWidth-sw)*[.5,.25,.75][style], sy=(img.naturalHeight-sh)*.5;
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(img,sx,sy,sw,sh,0,0,w,h);
    const shade=ctx.createLinearGradient(0,0,w,0);
    shade.addColorStop(0,'rgba(1,13,24,.88)');shade.addColorStop(.62,'rgba(3,16,29,.50)');shade.addColorStop(1,'rgba(1,12,23,.18)');
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    const bottom=ctx.createLinearGradient(0,0,0,h);bottom.addColorStop(0,'rgba(0,8,18,.12)');bottom.addColorStop(1,'rgba(0,8,18,.50)');
    ctx.fillStyle=bottom;ctx.fillRect(0,0,w,h);
    const portrait=h>w, x=w*.065, maxWidth=w*(portrait?.82:.65), base=portrait?w*.09:w*.071;
    ctx.textBaseline='alphabetic';
    ctx.fillStyle='#f5c77e';ctx.fillRect(x,h*.30,w*.038,3);
    ctx.font=`600 ${Math.round(w*.020)}px Arial, sans-serif`;
    ctx.fillStyle='#ffdfad';ctx.fillText(project.toUpperCase(),x+w*.05,h*.307,maxWidth-w*.05);
    ctx.font=`600 ${Math.round(base)}px Georgia, serif`;
    const rows=lines(ctx,title,maxWidth,portrait?5:4),lineHeight=base*1.1;
    const y=h*.39, alpha=Math.max(0,Math.min(1,(progress-.08)/.35));
    ctx.save();ctx.globalAlpha=alpha;ctx.translate(0,(1-alpha)*h*.018);
    rows.forEach((row,i)=>{ctx.fillStyle=i===rows.length-1&&rows.length>1?'#f7d59d':'#fffaf2';ctx.fillText(row,x,y+i*lineHeight,maxWidth);});
    ctx.restore();
    ctx.font=`600 ${Math.round(w*.022)}px Arial, sans-serif`;
    ctx.fillStyle='#fff8ec';ctx.fillText(market,x,Math.min(h*.88,y+rows.length*lineHeight+base*.55),maxWidth);
  }
  function png(canvas,signal){return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(abortError());
    canvas.toBlob(blob=>{if(signal?.aborted)return reject(abortError());blob?resolve({blob,extension:'png'}):reject(new Error('PNG export unavailable.'));},'image/png');
  });}
  function video(canvas,render,signal){
    if(typeof MediaRecorder==='undefined'||typeof canvas.captureStream!=='function')return Promise.reject(new Error('WebM export is not supported in this browser.'));
    const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    if(!mime)return Promise.reject(new Error('WebM export is not supported in this browser.'));
    return new Promise((resolve,reject)=>{
      let stream,recorder,timer,settled=false,started=0;
      const parts=[];
      function cleanup(){clearTimeout(timer);signal?.removeEventListener('abort',cancel);stream?.getTracks().forEach(t=>t.stop());}
      function finish(error,result){if(settled)return;settled=true;cleanup();error?reject(error):resolve(result);}
      function cancel(){try{if(recorder?.state!=='inactive')recorder.stop();}catch{}finish(abortError());}
      if(signal?.aborted)return finish(abortError());
      try{
        render(0);stream=canvas.captureStream(15);
        recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2500000});
        recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
        recorder.onerror=()=>finish(new Error('Video recording failed.'));
        recorder.onstop=()=>{if(settled)return;const blob=new Blob(parts,{type:'video/webm'});blob.size?finish(null,{blob,extension:'webm'}):finish(new Error('Video recording produced no data.'));};
        signal?.addEventListener('abort',cancel,{once:true});
        recorder.start();started=performance.now();
        const tick=()=>{if(settled)return;const elapsed=performance.now()-started;render(Math.min(1,elapsed/1400));
          if(elapsed>=6000){recorder.stop();return;}timer=setTimeout(tick,100);};
        timer=setTimeout(tick,100);
      }catch{finish(new Error('Video export could not start.'));}
    });
  }
  scope.studioCampaignExport=async function(options){
    if(!options||typeof options!=='object'||!Object.hasOwn(sizes,options.format))throw new TypeError('Unsupported campaign format.');
    const {format,signal}=options;
    if(signal?.aborted)throw abortError();
    const read=(key,max)=>{const v=options[key];if(typeof v!=='string'||!v.trim()||v.length>max)throw new TypeError(`Invalid ${key}.`);return v.trim().replace(/\s+/g,' ');};
    const title=read('title',500),project=read('project',160),market=read('market',160);
    const style=options.style===undefined?0:options.style;
    if(!Number.isInteger(style)||style<0||style>2)throw new TypeError('Invalid style.');
    const img=await loadImage(signal);
    if(signal?.aborted)throw abortError();
    const canvas=document.createElement('canvas'),[w,h]=sizes[format];canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas export is unavailable.');
    const render=p=>draw(ctx,img,w,h,title,project,market,style,p);
    if(format==='video')return video(canvas,render,signal);
    render(1);return png(canvas,signal);
  };
})(window);
