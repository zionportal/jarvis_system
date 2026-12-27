'use strict';
const {createHash}=require('node:crypto');

// Each Vercel deployment, including a rollback, is identifiable without
// sending the deployment URL, account information or any configuration.
module.exports=function release(res){
  const id=process.env.VERCEL_DEPLOYMENT_ID||process.env.VERCEL_URL;
  if(id)res.setHeader('X-AVA-Release',createHash('sha256').update(id).digest('hex').slice(0,24));
};
