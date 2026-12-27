'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {inflateSync} = require('node:zlib');
const {sizes,render} = require('../tools/icon.cjs');

test('Windows icon contains native, transparent AVA layers for each desktop scale', () => {
  const ico=fs.readFileSync(path.join(__dirname,'../icon.ico'));
  assert.deepEqual(sizes,[16,20,24,28,32,40,48,56,64,80,96,128,256]);
  assert.equal(ico.readUInt32LE(),0x10000);
  assert.equal(ico.readUInt16LE(4),sizes.length);
  let offset=6+16*sizes.length;
  for(const [i,n] of sizes.entries()) {
    const p=6+16*i, length=ico.readUInt32LE(p+8);
    assert.equal(ico[p]||256,n);
    assert.equal(ico[p+1]||256,n);
    assert.equal(ico.readUInt16LE(p+6),32);
    assert.equal(ico.readUInt32LE(p+12),offset);
    const frame=ico.subarray(offset,offset+length);
    offset+=length;
    const expected=render(n);
    assert.equal(expected[3],0);
    assert.equal(expected[4*(n+1)*n/2+3],255);
    if(n===256) {
      assert.equal(frame.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      assert.equal(frame.readUInt32BE(16),n);
      assert.equal(frame.readUInt32BE(20),n);
      assert.equal(frame.toString('ascii',37,41),'IDAT');
      const rows=inflateSync(frame.subarray(41,41+frame.readUInt32BE(33)));
      for(let y=0;y<n;y++) {
        const start=y*(4*n+1);
        assert.equal(rows[start],0);
        assert.deepEqual(rows.subarray(start+1,start+1+4*n),expected.subarray(y*4*n,(y+1)*4*n));
      }
    } else {
      const mask=40+4*n*n, stride=4*Math.ceil(n/32);
      assert.equal(frame.readUInt32LE(4),n);
      assert.equal(frame.readUInt32LE(8),2*n);
      assert.equal(frame.length,mask+stride*n);
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        const q=4*(y*n+x), row=n-1-y, k=40+4*(row*n+x);
        assert.equal(frame.readUInt32LE(k),expected[q+2]+256*expected[q+1]+65536*expected[q]+16777216*expected[q+3]);
        assert.equal(Boolean(frame[mask+row*stride+(x>>3)]&(128>>(x%8))),expected[q+3]===0);
      }
    }
  }
  assert.equal(offset,ico.length);
});
