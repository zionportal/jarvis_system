// Display-only endpoint. The native Roku app does not supply an Origin or cookies.
// An expiring, read-only viewer credential is accepted in a JSON POST body only.
const {viewer}=require('./_lib/screens');
const release=require('./_lib/release');
module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  release(res);
  // A quiet desktop can verify a version change without opening a session,
  // creating a waiting signal, reading a view or waking the connector.
  if(req.method==='HEAD')return res.status(204).end();
  if(req.method!=='POST'||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')||
     (req.headers.origin&&req.headers.origin!=='https://'+req.headers.host)||
     Number(req.headers['content-length'])>1200||!req.body||JSON.stringify(req.body).length>1200)
    return res.status(403).json({error:'Invalid display request.'});
  return viewer(req.body,res,req.headers);
};
