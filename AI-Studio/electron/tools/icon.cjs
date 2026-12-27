'use strict';
// Offline Node 24 icon build. Run node tools/icon.cjs from electron/ to regenerate.
const fs = require('node:fs');
const path = require('node:path');
const {crc32, deflateSync} = require('node:zlib');
const sizes = [16,20,24,28,32,40,48,56,64,80,96,128,256];

// The AVA outline in ../index.html, expressed as absolute points in its 36×30 viewBox.
// Give the small glyph a little extra separation between its two strokes.
function outline(small) {
  return [[2,27],[17,2],[19,2],[34,27],[22,27],[18,20],[14,27],[9,27],
          [18,12],[small ? 23 : 24,22],[small ? 26.5 : 26,22],[18,8],[6,27]];
}
function inside(points,x,y) {
  let hit = false, [u,v] = points.at(-1);
  for (const [a,b] of points) {
    if ((b>y)!==(v>y) && x < (u-a)*(y-b)/(v-b)+a) hit = !hit;
    u=a; v=b;
  }
  return hit;
}
function render(n) {
  const out=Buffer.alloc(n*n*4), small=n<=32, points=outline(small);
  const scale=(small ? .70 : .60)/32, bottom=Math.round(n*(small ? .715 : .705))/n;
  const samples=n<=48?12:4, rim=Math.max(.009,.78/n);
  const tau=Math.PI*2;
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    let red=0, green=0, blue=0, count=0;
    for(let j=0;j<samples;j++) for(let i=0;i<samples;i++) {
      const u=(x+(i+.5)/samples)/n-.5, v=(y+(j+.5)/samples)/n-.5;
      const r=Math.hypot(u,v);
      if(r>.481) continue;
      const phi=(Math.atan2(v,u)/tau+1)%1;
      const glass=Math.max(0,1-Math.hypot(u,v+.10)*2);
      let R=2+glass*7, G=12+glass*43, B=27+glass*48;
      if(r>.481-rim) {
        R=33; G=190-95*v; B=220-62*v;
      } else if(!small && Math.abs(r-.399)<Math.max(.006,.45/n) && (phi*4+.065)%1<.79) {
        R=72; G=217-54*v; B=241-23*v;
      } else if(n>=64 && r<.456 && r>(Math.abs(phi*8-Math.round(phi*8))<.01 ? .422 : .437)
                 && Math.abs(phi*64-Math.round(phi*64))<.19) {
        R=77; G=176; B=204;
      } else if(inside(points,u/scale+18,(v+.5-bottom)/scale+27)) {
        const ice=Math.min(1,(v+.29)/.53);
        R=212-166*ice; G=255-27*ice; B=255-9*ice;
      }
      red+=R; green+=G; blue+=B; count++;
    }
    if(count) {
      const offset=(y*n+x)*4;
      out[offset]=Math.round(red/count); out[offset+1]=Math.round(green/count);
      out[offset+2]=Math.round(blue/count); out[offset+3]=Math.round(count*255/(samples*samples));
    }
  }
  return out;
}

// Windows DIB layers include the legacy 1-bit AND mask. The 256px layer uses PNG.
function bitmap(n,rgba) {
  const stride=Math.ceil(n/32)*4, mask=40+rgba.length, data=Buffer.alloc(mask+stride*n);
  data.writeUInt32LE(40); data.writeUInt32LE(n,4); data.writeUInt32LE(2*n,8);
  data.writeUInt16LE(1,12); data.writeUInt16LE(32,14);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const p=(y*n+x)*4, row=n-y-1, q=40+(row*n+x)*4;
    data[q]=rgba[p+2]; data[q+1]=rgba[p+1]; data[q+2]=rgba[p]; data[q+3]=rgba[p+3];
    if(!rgba[p+3]) data[mask+row*stride+(x>>3)]|=128>>(x%8);
  }
  return data;
}
function chunk(tag,data) {
  const out=Buffer.alloc(data.length+12);
  out.writeUInt32BE(data.length); out.write(tag,4); data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
}
function png(w,h,pixels) {
  const head=Buffer.alloc(13), rows=Buffer.alloc((4*w+1)*h);
  head.writeUInt32BE(w); head.writeUInt32BE(h,4); head[8]=8; head[9]=6;
  for(let y=0;y<h;y++) pixels.copy(rows,y*(4*w+1)+1,y*4*w,(y+1)*4*w);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),
    chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
function build() {
  const table=Buffer.alloc(6+16*sizes.length);
  table.writeUInt16LE(1,2); table.writeUInt16LE(sizes.length,4);
  let offset=table.length;
  const frames=sizes.map((n,i)=>{
    const pos=6+16*i, pixels=render(n);
    const data=n===256?png(n,n,pixels):bitmap(n,pixels);
    table[pos]=table[pos+1]=n%256;
    table.writeUInt16LE(1,pos+4); table.writeUInt16LE(32,pos+6);
    table.writeUInt32LE(data.length,pos+8); table.writeUInt32LE(offset,pos+12);
    offset+=data.length;
    return data;
  });
  return Buffer.concat([table,...frames]);
}

if(require.main===module) fs.writeFileSync(path.join(__dirname,'../icon.ico'),build());
module.exports={build,render,png,sizes};
