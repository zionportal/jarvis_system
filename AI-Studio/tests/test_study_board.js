'use strict';
const assert=require('node:assert/strict');
const {encode,decode,model,render,fields}=require('../study-board');

const note=(id,type,parent='',options={})=>({id,kind:'note',title:id,body:encode({type,parent,...options})});
const source=note('ref','source','first',{text:'One\nTwo',reference:'Book, p. 3',url:'https://example.test/',
  stance:'disputes',verified:true,links:['other','other']});
assert.deepEqual(decode(source),{type:'source',parent:'first',text:'One\nTwo',reference:'Book, p. 3',
  url:'https://example.test/',stance:'disputes',verified:true,links:['other']});
assert.equal(decode({kind:'task',body:source.body}),null);
assert.equal(decode({kind:'note',body:'[[AVA study 1]] malformed\nraw'}),null);
assert.equal(decode({kind:'note',body:'Some text\n'+source.body}),null);
assert.throws(()=>encode({type:'source',verified:true,reference:'  '}),/citation/);
assert.throws(()=>encode({type:'source',stance:'confirmed'}),/details/);
assert.throws(()=>encode({type:'source',verified:'true',reference:'Test'}),/details/);
assert.throws(()=>encode({type:'constructor'}));
assert.throws(()=>encode({type:'note',text:'\0'}));
for (const url of ['http://example.test','javascript:alert(1)','https://a:b@example.test','https://a b.test'])
  assert.throws(()=>encode({type:'source',url}),/HTTPS/);
const text='x'.repeat(10000-encode({type:'note'}).length);
assert.equal(encode({type:'note',text}).length,10000);
assert.throws(()=>encode({type:'note',text:text+'!'}),/10,000/);

const plain={id:'raw',kind:'note',title:'<img src=x>',body:'Unstructured'};
const items=[note('first','subject','',{links:['other']}),note('nested','subject','first'),
  note('third','subject','nested'),note('other','subject'),source,note('reading','interpretation','first'),
  note('reflection','note','first'),plain,{id:'task',kind:'task',title:'Task'},
  {id:'link',kind:'link',title:'Link',url:'https://example.test/'},
  {id:'bad',kind:'link',title:'Unsafe',url:'javascript:alert(1)'}];
const ids=rows=>rows.map(row=>row.id);
const before=JSON.stringify(items);
const root=model({items,focus:'stale'}), first=model({items,focus:'first'}), other=model({items,focus:'other'});
assert.equal(root.parent,'');
assert.deepEqual(ids(root.groups.source),['link']);
assert.equal(root.groups.source[0].verified,false);
assert.deepEqual(ids(root.groups.note),['raw']);
assert.deepEqual(ids(first.groups.subject),['nested']);
assert.deepEqual(ids(first.groups.interpretation),['reading']);
assert.deepEqual(ids(first.groups.note),['reflection']);
assert.deepEqual(ids(other.related),['first']);
assert.deepEqual(ids(other.groups.source),['ref']);
assert.deepEqual(ids(model({items,focus:'third'}).trail),['first','nested']);
assert.equal(model({items,focus:'ref'}).parent,'first');
const broken=[note('a','subject','b'),note('b','subject','a'),note('c','note','missing')];
assert.deepEqual(ids(model({items:broken}).groups.subject),['a']);
assert.deepEqual(ids(model({items:broken}).groups.note),['c']);

// Small DOM double for the pure renderer and form serialization. No network or storage.
function element(tag) {
  return {tag,dataset:{},children:[],append(...children){this.children.push(...children);},
    setAttribute(key,value){this[key]=value;},addEventListener(key,func){this[key]=func;}};
}
global.document={createElement:element,createElementNS:(_,tag)=>element(tag)};
const nodes=node=>[node,...node.children.flatMap(nodes)];
const actions=[],folder={title:'Research'};
const board=nodes(render({items,folder,focus:'first',bible:true,onAction:(...args)=>actions.push(args)}));
const open=board.filter(el=>el.dataset.studyIndex);
assert.deepEqual(open.map(el=>el.dataset.studyIndex),['1','2','3','4','5']);
open.find(el=>el.dataset.studyId==='ref').click();
board.find(el=>el.dataset.studyAction==='back').click();
board.find(el=>el.dataset.studyAction==='add' && el.dataset.studyType==='note').click();
assert.deepEqual(actions,[['open','ref','source'],['back','',''],['add','first','note']]);
const anchor=nodes(render({items,folder,focus:'ref'})).find(el=>el.tag==='a');
assert.equal(anchor.href,'https://example.test/');
assert.equal(anchor.rel,'noopener noreferrer');
assert.equal(anchor.referrerPolicy,'no-referrer');
const raw=nodes(render({items,folder,focus:'raw'}));
assert.equal(raw.find(el=>el.tag==='h2').textContent,plain.title);
assert.equal(raw.some(el=>el.tag==='img'),false);
const page=fields({items,item:plain});
assert.equal(page.read(),plain.body);
nodes(page.element).find(el=>el.dataset.studyField==='text').value='a'.repeat(10001);
assert.throws(()=>page.read(),/10,000/);
const form=fields({items,item:source});
const input=key=>nodes(form.element).find(el=>el.dataset.studyField===key);
assert.equal(form.read(),source.body);
input('reference').value='Another source';
input('reference').input();
assert.equal(decode({kind:'note',body:form.read()}).verified,false);
input('url').value='javascript:alert(1)';
assert.throws(()=>form.read(),/HTTPS/);
const subject=fields({items,item:items[0]});
const parents=nodes(subject.element).find(el=>el.dataset.studyField==='parent');
assert.deepEqual(parents.children.map(o=>o.value),['','other']);
assert.equal(JSON.stringify(items),before);
console.log('Study board storage, cross-links, navigation, verification and editing passed.');
