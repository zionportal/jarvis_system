// Offline design data. No account, device links or live connector are used.
const sizes = {
  square: [2,2], horizontal: [4,1], vertical: [1,4], standard: [4,2],
  portrait: [2,4], large: [4,4], panoramic: [8,2], expanded: [8,4]
};

// Name, preferred shape, icon, illustrative content. The toolbar is a separate laptop control.
const boxes = {
  events: ['Events','standard','calendar','Today',['09:30   Editorial review','13:00   Recording session']],
  calendar: ['Calendar','large','calendar'],
  news: ['RSS / Local News','horizontal','news','Winter market opens downtown'],
  weather: ['Weather','standard','sun'],
  latest: ['Latest Post','standard','edit','A walk along the shoreline',['Photo essay · 6 min read','Published Monday']],
  keywords: ['Keyword Tracker','large','target','Brunswick',['In the top 3|08','Positions 4–10|05','Outside the top 10|04','Awaiting a check|03']],
  gallery: ['Image Gallery','large','photo'],
  video: ['Video','expanded','play'],
  tasks: ['Tasks','portrait','check','Today',['Review brief','Select cover','Edit audio','Draft post']],
  email: ['Email','large','mail','Inbox',['Editorial team|8:26','Photo selection|8:12','Studio update|7:45','Weekly digest|7:02']],
  youtube: ['YouTube Analytics','panoramic','play','18,720','Views'],
  notes: ['Notes','standard','edit','For the next cut',['Open on the bridge.','Let the ambient sound lead.']],
  comments: ['Latest Comments','portrait','chat','Recent',['New thread','2 replies','Feedback','1 mention']],
  journal: ['Logs / Journal','standard','book','Morning pages',['Gather references','Outline the next chapter']],
  finance: ['Finance','standard','pie','Monthly review',['Cash flow · Sample only','2 categories to review']],
  maps: ['Maps','expanded','map'],
  travel: ['Travel','standard','compass','Milwaukee',['Northbound · Today','Arrival at 9:25 AM']],
  clock: ['Clock','square','clock'],
  recipes: ['Recipes','large','book','Winter soup',['Prep time|15 min','Cook time|35 min','Servings|4','Ingredients|8']],
  contacts: ['Contacts','portrait','user','People',['Maya','James','Olivia','Daniel']],
  slides: ['Slides','expanded','pages'],
  stocks: ['Stock Ticker','horizontal','trend'],
  upwork: ['Upwork Overview','standard','brief','4 matches',['2 proposals in review','1 interview this week']],
  etsy: ['Etsy Scanner','standard','radar','3 ideas',['Wall art · Planners','Printable gift tags']],
  reminders: ['Reminders','portrait','bell','Today',['Check audio','Review notes','Pack gear','Call back']],
  activity: ['Activity','square','activity','12','Updates'],
  traffic: ['Website Traffic','panoramic','trend','8,420','Visits'],
  rankings: ['SERP Rankings','large','target','Search results',['Guide|#2','Services|#4','Overview|#5','Local page|#9']],
  leads: ['Leads','portrait','user','Pipeline',['4 inquiries','2 replies','3 calls','1 review']],
  content: ['Content Calendar','large','calendar','This week',['Photo essay|Mon','Short video|Tue','Voice-over|Wed','Blog post|Thu']],
  notifications: ['Notifications','portrait','bell','Updates',['Draft ready','New reply','Review due','File saved']],
  camera: ['Security Cam','large','lock','Private',['Camera disabled','No feed in preview']],
  subs: ['Subscription Monitors','portrait','pie','Renewals',['Storage','Hosting','Design tools','Streaming']],
  scripture: ['Daily Scripture','square','book','Psalm 23','Morning reading'],
  train: ['Train Tracker','expanded','train']
};

const screens = {
  tv: {title:'Morning brief', columns:12, rows:6, tiles:[
    ['clock',1,1],['weather',3,1],['scripture',7,1],['calendar',9,1],
    ['train',1,3],['news',9,5],['stocks',9,6]
  ]},
  laptop: {title:'Workbench', columns:12, rows:6, tiles:[
    ['traffic',1,1],['etsy',9,1],['email',1,3],['leads',5,3],
    ['keywords',7,3],['notifications',11,3]
  ]},
  tablet: {title:'Today’s plan', columns:10, rows:6, tiles:[
    ['gallery',1,1],['content',5,1],['tasks',9,1],
    ['notes',1,5],['events',5,5],['activity',9,5]
  ]}
};
const shapeOf = id => sizes[boxes[id][1]];

// Positions start at (1,1) in each display's usable area. The laptop rail is
// a reserved column outside that area. A move must keep every other box visible.
function pack(screen, tiles, id, x, y) {
  const {columns, rows} = screen;
  if (!tiles.some(tile => tile[0] === id)) return null;
  const [w,h] = shapeOf(id);
  if (![x,y].every(Number.isInteger) || x < 1 || y < 1 ||
      x+w-1 > columns || y+h-1 > rows) return null;
  function mask(a,b,width,height) {
    const row = ((1n << BigInt(width))-1n) << BigInt(a-1);
    let out=0n;
    for (let i=b-1; i<b+height-1; i++) out |= row << BigInt(columns*i);
    return out;
  }
  const first=mask(x,y,w,h);
  const rest=tiles.filter(([key])=>key!==id).map(([key,left,top])=>{
    const [width,height]=shapeOf(key);
    const options=[];
    for(let b=1;b<=rows-height+1;b++) for(let a=1;a<=columns-width+1;a++) {
      const cells=mask(a,b,width,height);
      if(!(cells & first)) options.push({cells,a,b,d:Math.abs(left-a)+Math.abs(top-b)});
    }
    options.sort((p,q)=>p.d-q.d);
    return {key,options};
  }).sort((a,b)=>a.options.length-b.options.length);
  const result = {[id]:[id,x,y]};
  // Prefer keeping untouched boxes stationary. Relax only if a displaced box
  // cannot fit. Bound the search and leave the existing screen intact on failure.
  for(let limit=0;limit<=rest.length;limit++){
    let budget=2500;
    function solve(i,occupied,moved) {
      if(i===rest.length) return true;
      if(--budget<0) return false;
      const {key,options}=rest[i];
      for(const {cells,a,b,d} of options) {
        if(d && moved===limit) break;
        if(cells & occupied) continue;
        result[key]=[key,a,b];
        if(solve(i+1,occupied|cells,moved+Number(d>0))) return true;
      }
      return false;
    }
    if(solve(0,first,0)) return tiles.map(([key])=>result[key]);
  }
  return null;
}

function corner(screen,id,right,bottom) {
  const [width,height]=shapeOf(id);
  return [right?screen.columns-width+1:1,bottom?screen.rows-height+1:1];
}

// A dense layout may have no legal stop exactly one cell away. Snap to
// the nearest fit on release. Keyboard input stays on the requested axis.
function snap(screen,tiles,id,x,y,axis='') {
  const tile=tiles.find(t=>t[0]===id);
  if(!tile||![x,y].every(Number.isInteger))return null;
  const [,left,top]=tile;
  const [w,h]=shapeOf(id);
  const candidates=[];
  for(let a=1;a<=screen.columns-w+1;a++) for(let b=1;b<=screen.rows-h+1;b++){
    if(axis==='x'&&(b!==top||Math.sign(a-left)!==Math.sign(x-left)))continue;
    if(axis==='y'&&(a!==left||Math.sign(b-top)!==Math.sign(y-top)))continue;
    candidates.push({a,b,d:(a-x)**2+(b-y)**2,origin:a===left&&b===top});
  }
  candidates.sort((p,q)=>p.d-q.d||Number(p.origin)-Number(q.origin));
  for(const point of candidates){
    if(point.origin)return null;
    const result=pack(screen,tiles,id,point.a,point.b);
    if(result)return result;
  }
  return null;
}

function interpret(text, screen, tiles) {
  const clean=phrase=>phrase.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const query=clean(text);
  const match=query.match(/^(?:(?:ava|milo) )?(?:(?:move|place|put) )?(?:the )?(.+?) (?:(?:to|in|at) )?(?:the )?(top|bottom) (left|right)(?: corner)?$/);
  if(!match) return null;
  const tile=tiles.find(([id])=>[clean(boxes[id][0]),id].includes(match[1]));
  if(!tile) return null;
  return [tile[0],...corner(screen,tile[0],match[3]==='right',match[2]==='bottom')];
}

function instruction(text, current, layouts) {
  // Resolve only boxes already on the requested display. Moving content to
  // another device needs its own destination and privacy checks in Studio.
  const match=text.trim().match(/ (?:on|of) (?:the |my )?(tv|laptop|tablet|olympian|roku|samsung)[.!?]*$/i);
  const target=match?match[1].toLowerCase():current;
  const device=({olympian:'laptop',roku:'tv',samsung:'tablet'})[target]||target;
  const request=interpret(match?text.trim().slice(0,match.index):text,screens[device],layouts[device]);
  return request?[device,...request]:null;
}
if(typeof module!=='undefined') module.exports={sizes,boxes,screens,shapeOf,pack,corner,interpret,instruction,snap};
