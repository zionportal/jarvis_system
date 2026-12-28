// Geometry and placement shared by Studio and the offline Resting Displays preview.
(function(scope){
  'use strict';

  const sizes = {
    square: [2,2], horizontal: [4,1], vertical: [1,4], standard: [4,2],
    portrait: [2,4], large: [4,4], panoramic: [8,2], expanded: [8,4]
  };

  // Each box has a name, preferred shape and icon. The laptop toolbar is separate.
  const boxes = {
    events: ['Events','standard','calendar'],
    calendar: ['Calendar','large','calendar'],
    news: ['RSS / Local News','horizontal','news'],
    weather: ['Weather','standard','sun'],
    latest: ['Latest Post','standard','edit'],
    keywords: ['Keyword Tracker','large','target'],
    gallery: ['Image Gallery','large','photo'],
    video: ['Video','expanded','play'],
    tasks: ['Tasks','portrait','check'],
    email: ['Email','large','mail'],
    youtube: ['YouTube Analytics','panoramic','play'],
    notes: ['Notes','standard','edit'],
    comments: ['Latest Comments','portrait','chat'],
    journal: ['Logs / Journal','standard','book'],
    finance: ['Finance','standard','pie'],
    maps: ['Maps','expanded','map'],
    travel: ['Travel','standard','compass'],
    clock: ['Clock','square','clock'],
    recipes: ['Recipes','large','book'],
    contacts: ['Contacts','portrait','user'],
    slides: ['Slides','expanded','pages'],
    stocks: ['Stock Ticker','horizontal','trend'],
    upwork: ['Upwork Overview','standard','brief'],
    etsy: ['Etsy Scanner','standard','radar'],
    reminders: ['Reminders','portrait','bell'],
    activity: ['Activity','square','activity'],
    traffic: ['Website Traffic','panoramic','trend'],
    rankings: ['SERP Rankings','large','target'],
    leads: ['Leads','portrait','user'],
    content: ['Content Calendar','large','calendar'],
    notifications: ['Notifications','portrait','bell'],
    camera: ['Security Cam','large','lock'],
    subs: ['Subscription Monitors','portrait','pie'],
    scripture: ['Daily Scripture','square','book'],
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
    if(typeof text!=='string'||!screen||!Array.isArray(tiles))return null;
    const clean=phrase=>phrase.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const query=clean(text);
    const match=query.match(/^(?:(?:ava|milo) )?(?:(?:move|place|put) )?(?:the )?(.+?) (?:(?:to|in|at) )?(?:the )?(top|bottom) (left|right)(?: corner)?$/);
    if(!match) return null;
    const tile=tiles.find(([id])=>Object.hasOwn(boxes,id)&&[clean(boxes[id][0]),id].includes(match[1]));
    if(!tile) return null;
    return [tile[0],...corner(screen,tile[0],match[3]==='right',match[2]==='bottom')];
  }

  function instruction(text, current, layouts, displays=screens) {
    // Resolve only boxes already on the requested display. Moving content to
    // another device needs its own destination and privacy checks in Studio.
    if(typeof text!=='string'||!layouts||!displays)return null;
    const match=text.trim().match(/ (?:on|of) (?:the |my )?(tv|laptop|tablet|olympian|roku|samsung)[.!?]*$/i);
    const target=match?match[1].toLowerCase():current;
    const device=({olympian:'laptop',roku:'tv',samsung:'tablet'})[target]||target;
    const request=interpret(match?text.trim().slice(0,match.index):text,displays[device],layouts[device]);
    return request?[device,...request]:null;
  }

  const api={sizes,boxes,screens,shapeOf,pack,corner,interpret,instruction,snap};
  if(scope)scope.StudioRestingLayout=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window);
