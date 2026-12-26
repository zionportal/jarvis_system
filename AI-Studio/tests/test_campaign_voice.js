const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
let processor,stops=0,closed=0;
class AudioContext {
 constructor(){this.sampleRate=16000;this.destination={};}
 async resume(){} async close(){closed++;}
 createMediaStreamSource(){return {connect(){},disconnect(){}};}
 createScriptProcessor(){processor={onaudioprocess:null,connect(){},disconnect(){}};return processor;}
}
class OfflineAudioContext {
 async decodeAudioData(){return {length:global.fixtureAudio.length,getChannelData(){return global.fixtureAudio}};}
}
const sandbox={window:{},AudioContext,OfflineAudioContext,Float32Array,Math,Error,DataView,Promise,
 navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stops++;}}]})}},
 setTimeout,clearTimeout,btoa:s=>Buffer.from(s,'binary').toString('base64')};
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../quick-voice.js'),'utf8'),sandbox);
const voice=sandbox.window.quickVoice;
const sizes=clips=>Array.from(clips,c=>Buffer.from(c,'base64').length);
async function feed(frames,{abortAt}={}){
 const controller=new AbortController();let started;
 const promise=voice.recordLong(controller.signal,()=>{started=true;});
 while(!started)await new Promise(setImmediate);
 for(let i=0;i<frames.length&&processor.onaudioprocess;i++){
  if(i===abortAt){controller.abort();break;}
  const data=Float32Array.from({length:1024},()=>frames[i]);
  processor.onaudioprocess({inputBuffer:{getChannelData:()=>data}});
 }
 return promise;
}
(async()=>{
 // 13 seconds of speech with a short mid-sentence pause, then endpoint silence.
 const frames=Array(90).fill(.1).concat(Array(5).fill(0),Array(110).fill(.1),Array(36).fill(0));
 const clips=await feed(frames);assert(clips.length>=3);assert(sizes(clips).every(n=>n>=4800&&n<=96000));
 assert(sizes(clips)[0]<96000,'split at the pause');assert(stops>0&&closed>0);
 await assert.rejects(feed(Array(380).fill(.1)),/too long/);
 await assert.rejects(feed(Array(30).fill(.1),{abortAt:3}),/cancelled/);
 const bytes=new Uint8Array(44);bytes.set(Buffer.from('RIFF'),0);bytes.set(Buffer.from('WAVE'),8);
 const file={size:44,arrayBuffer:async()=>bytes.buffer};
 global.fixtureAudio=Float32Array.from({length:16000*14},()=>.1);
 await assert.rejects(voice.fromFile(file),/6 seconds/);
 const uploaded=await voice.fromFile(file,{long:true});assert(sizes(uploaded).every(n=>n>=4800&&n<=96000));
 // A short silent tail must not become a third, empty ASR result.
 global.fixtureAudio=new Float32Array(16000*11);
 global.fixtureAudio.fill(.1,0,16000*10);
 const trimmed=await voice.fromFile(file,{long:true});
 assert.equal(trimmed.length,2);assert(sizes(trimmed)[1]>=4800);
 global.fixtureAudio=new Float32Array(16000);
 await assert.rejects(voice.fromFile(file,{long:true}),/No speech detected/);
 global.fixtureAudio=Float32Array.from({length:16000*25},()=>.1);
 await assert.rejects(voice.fromFile(file,{long:true}),/24 seconds/);
 console.log('PASS bounded campaign capture, pause splitting, cancellation and upload');
})().catch(e=>{console.error(e);process.exitCode=1;});
