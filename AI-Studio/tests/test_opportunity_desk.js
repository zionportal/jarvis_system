const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {encode,parse,isIncome,summarize}=require('../opportunity-desk');
const context={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../opportunity-desk'),'utf8'),context);
assert.deepEqual(Object.keys(context.window.studioIncome).sort(),['encode','isIncome','mount','parse','summarize']);
const today='2026-12-27';
const empty={count:0,active:0,due:0,firstSale:0,repeat:0,totalConfirmed:null,top:null};
const idea=(id,fields={})=>({id,revision:1,...encode({title:id,...fields})});
const read=(...items)=>summarize(items,today);
const dated=idea('Dated',{gross:'100',nights:'2025-01-01 10.20\n2025-01-02 0.90'});
assert.equal(summarize([dated],'2025-01-02').overnight.gross,90);
assert.equal(summarize([dated],'2025-01-02').totalConfirmed,10000);
assert.equal(read(dated).overnight,undefined);
for(const nights of ['2025-01-01 10.20\n2025-01-01 1','2025-01-01 11','2025-02-29 3','9999-01-01 1','2025-01-01 -5'])
  assert.throws(()=>idea('Invalid',{gross:'10.20',nights}));

const research=idea('Research',{offer:'Estimated price $10',evidence:'Sample\nConfirmed sales: 9\nGross received (USD): 300\n  Detail'});
assert.equal(parse(research).evidence,'Sample\nConfirmed sales: 9\nGross received (USD): 300\n  Detail');
assert.equal(parse(research).sales,'');
assert.equal(read(research).top.stage,'Test demand');
assert.equal(read(research).firstSale,0);
assert.equal(read(research).totalConfirmed,null);
assert.deepEqual(parse({...research,body:research.body.replace(/\n/g,'\r\n')}),parse(research));
const unrelated=[undefined,{},null,{...research,kind:'task'},{...research,title:'Ordinary note'},
  {...research,body:'An idea'}, {...research,body:research.body+'\nExtra: 5'},
  {...research,body:research.body.replace('experiment v1','experiment v2')},
  {...research,body:research.body.replace('Status: active','Status: unknown')},
  {...research,body:research.body.replace('Costs paid (USD):','Costs paid (USD): -3')}];
for(const item of unrelated){assert.equal(parse(item),null);assert.equal(isIncome(item),false);}
assert.deepEqual(read(...unrelated),empty);
assert.equal(isIncome(research),true);
for(const invalid of [
  {title:' '},{title:'x\nName'},{title:'x'.repeat(152)},{evidence:'x'.repeat(2001)},{offer:'x\u0000'},
  {next:'x'.repeat(401)},{sales:'-1'},{sales:'1.5'},{sales:'1e3'},{sales:NaN},{sales:'2 sold'},
  {gross:'$15'},{gross:'0.003'},{costs:'-5'},{costs:'1e5'},{status:'idle'},
  {review:'2027-02-29'},{review:'2026-04-31'},{review:'01-01-2027'}
])assert.throws(()=>idea('Invalid',invalid),JSON.stringify(invalid));
assert.equal(parse(idea('x'.repeat(151),{review:'2028-02-29'})).review,'2028-02-29');
assert.ok(idea('Long',{evidence:'a\n'.repeat(1000),offer:'b\n'.repeat(200),next:'c\n'.repeat(200)}).body.length<=10000);

const first=idea('First',{sales:'1',gross:'0.10'}),repeat=idea('Two',{sales:'2',gross:'0.20',costs:'0.15'});
assert.equal(read(first).top.stage,'First sale');
assert.equal(read(repeat).top.stage,'Repeat sales');
assert.equal(read(idea('No evidence',{sales:'2',gross:'5'})).top.stage,'Repeat sales');
assert.equal(read(idea('No costs',{sales:'2',gross:'5',evidence:'Read'})).top.stage,'Repeat sales');
assert.equal(read(idea('Break even',{sales:'2',gross:'5',costs:'5',evidence:'Read'})).top.stage,'Repeat sales');
assert.equal(read(idea('History',{sales:'2',gross:'5',costs:'0',evidence:'Read'})).top.stage,'Scale review');
assert.equal(read(idea('No transactions',{gross:'2.50'})).firstSale,0);
assert.equal(read(idea('Zero',{gross:'0'})).totalConfirmed,0);
assert.equal(read(idea('No amount',{sales:'2'})).totalConfirmed,null);
const results=read(first,repeat,research);
assert.equal(results.totalConfirmed,30);
assert.equal(results.active,3);
assert.equal(results.firstSale,2);
assert.equal(results.repeat,1);
assert.equal(results.top.id,first.id);
assert.ok(!JSON.stringify(results).includes(research.body));
assert.ok(!JSON.stringify(read(research)).includes('Sample'));

const loss=idea('Loss',{gross:'0',costs:'2'}),due=idea('Today',{review:today,next:'Check source'}),
  past=idea('Past',{review:'2026-12-26'}),later=idea('Later',{review:'2026-12-28'}),
  paused=idea('Paused',{review:'2026-12-25',status:'paused',gross:'1.10',sales:'1'});
assert.equal(read(loss,first).top.id,loss.id);
assert.deepEqual(read(paused),{...empty,count:1,firstSale:1,totalConfirmed:110});
assert.equal(read(later).due,0);
assert.deepEqual(read(due,loss).top,{id:'Today',title:'Today',stage:'Research',next:'Check source',review:today,due:true,sales:null});
assert.equal(read(due,paused).top.sales,null);
const items=[first,repeat,research,loss,due,past,later,paused],snapshot=structuredClone(items);
const report=summarize(items,today);
assert.equal(report.top.id,past.id);
assert.equal(report.active,7);
assert.equal(report.due,2);
assert.deepEqual(items,snapshot);
assert.deepEqual(summarize(items.slice().reverse(),today),report);
console.log('PASS income note isolation, evidence, cents, unknowns, deadlines and review priorities');
