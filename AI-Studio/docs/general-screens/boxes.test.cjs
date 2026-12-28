const test=require('node:test');
const assert=require('node:assert/strict');
const {sizes,boxes,screens,shapeOf,pack,corner,interpret,instruction,snap}=require('./boxes.js');

function layout(screen,tiles){
  const cells=new Set();
  for(const [id,x,y] of tiles){
    const [w,h]=shapeOf(id);
    assert.ok(Number.isInteger(x)&&Number.isInteger(y)&&x>=1&&y>=1,id+' origin');
    assert.ok(x+w-1<=screen.columns&&y+h-1<=screen.rows,id+' bounds');
    for(let dy=0;dy<h;dy++)for(let dx=0;dx<w;dx++){
      const cell=(x+dx)+','+(y+dy);
      assert.ok(!cells.has(cell),id+' overlaps at '+cell);
      cells.add(cell);
    }
  }
  assert.equal(cells.size,screen.rows*screen.columns);
}

test('35 boxes define the eight documented shapes',()=>{
  assert.equal(Object.keys(boxes).length,35);
  assert.deepEqual(sizes,{square:[2,2],horizontal:[4,1],vertical:[1,4],standard:[4,2],
    portrait:[2,4],large:[4,4],panoramic:[8,2],expanded:[8,4]});
  for(const id of Object.keys(boxes))assert.equal(shapeOf(id).length,2);
});

test('each screen starts in bounds without overlap',()=>{
  for(const screen of Object.values(screens))layout(screen,screen.tiles);
  const ids=Object.values(screens).flatMap(s=>s.tiles.map(t=>t[0]));
  assert.equal(new Set(ids).size,ids.length);
});

test('all box types produce valid corner positions',()=>{
  boxes.__verticalProbe=['Vertical toolbar','vertical'];
  const screen={columns:12,rows:6};
  for(const id of [...Object.keys(boxes)])for(const right of [false,true])for(const bottom of [false,true]){
    const [x,y]=corner(screen,id,right,bottom),[w,h]=shapeOf(id);
    assert.ok(x>=1&&y>=1&&x+w-1<=screen.columns&&y+h-1<=screen.rows,id+' corner');
  }
  delete boxes.__verticalProbe;
});

test('train tracker corner command packs the whole TV layout',()=>{
  const move=interpret('Move the train tracker to the top left',screens.tv,screens.tv.tiles);
  assert.deepEqual(move,['train',1,1]);
  const moved=pack(screens.tv,screens.tv.tiles,move[0],move[1],move[2]);
  assert.ok(moved);
  assert.deepEqual(moved.find(([id])=>id==='train'),move);
  layout(screens.tv,moved);
});

test('invalid positions and commands are rejected',()=>{
  assert.equal(pack(screens.tv,screens.tv.tiles,'missing',1,1),null);
  assert.equal(pack(screens.tv,screens.tv.tiles,'train',0,1),null);
  assert.equal(pack(screens.tv,screens.tv.tiles,'train',6,1),null);
  assert.equal(pack(screens.tv,screens.tv.tiles,'train',1,2.5),null);
  for(const text of ['', 'Expand this project','Move the moon to the top left','Move the train tracker to the top left and delete it'])
    assert.equal(interpret(text,screens.tv,screens.tv.tiles),null,text);
});

test('each screen keeps every box when a visible widget moves to any corner',()=>{
  const layouts=Object.fromEntries(Object.entries(screens).map(([id,s])=>[id,s.tiles]));
  for(const [device,s] of Object.entries(screens)){
    for(const [id] of s.tiles)for(const right of [false,true])for(const bottom of [false,true]){
      const words=['Ava, put the',boxes[id][0],'in the',bottom?'bottom':'top',right?'right':'left','of my',device].join(' ');
      const result=instruction(words,'tablet',layouts);
      const [x,y]=corner(s,id,right,bottom);
      assert.deepEqual(result,[device,id,x,y],words);
      const moved=pack(s,s.tiles,id,x,y);
      assert.deepEqual(moved.find(t=>t[0]===id),[id,x,y]);
      assert.deepEqual(moved.map(t=>t[0]),s.tiles.map(t=>t[0]));
      layout(s,moved);
    }
  }
  assert.equal(instruction('Put email in the top right of the TV','laptop',layouts),null);
  assert.equal(instruction('Move the train tracker to the top left and play video','tv',layouts),null);
});

test('an arrow key skips an unfit cell and a drag snaps without losing other boxes',()=>{
  const s=screens.tv;
  assert.equal(pack(s,s.tiles,'train',1,2),null);
  const up=snap(s,s.tiles,'train',1,2,'y');
  layout(s,up);
  assert.deepEqual(up.find(t=>t[0]==='train'),['train',1,1]);
  assert.equal(snap(s,up,'train',1,0,'y'),null);
  const drag=snap(s,s.tiles,'train',4,1);
  layout(s,drag);
  assert.deepEqual(drag.find(t=>t[0]==='train'),['train',5,1]);
});
