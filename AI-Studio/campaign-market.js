// Compare full campaign markets consistently on the server and the desktop.
(function(scope){
  'use strict';
const states=('AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|'+
  'DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|'+
  'KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|'+
  'MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|'+
  'NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|'+
  'SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|'+
  'WV West Virginia|WI Wisconsin|WY Wyoming').toLowerCase().split('|');
  const normal=value=>String(value||'').toLowerCase().replace(/[,.\s]+/g,' ').trim().replace(/ (?:us|usa|united states)$/,'');
  function forms(value){
    const full=normal(value);
    if(!full)return [];
    for(const pair of states){
      const code=pair.slice(0,2),name=pair.slice(3);
      for(const suffix of [name,code]){
        if(!full.endsWith(' '+suffix))continue;
        const city=full.slice(0,-suffix.length-1);
        return [city+' '+code,city+' '+name];
      }
    }
    return [full];
  }
  const sameMarket=(left,right)=>forms(left).some(place=>forms(right).includes(place));
  const api={forms,sameMarket};
  if(scope)scope.studioMarket=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window);
