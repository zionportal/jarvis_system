'use strict';
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const {packager} = await import('@electron/packager');
  const {productName,version,devDependencies} = require('./package.json');
  const out=path.join(__dirname,'dist',version);
  const folder=path.join(out,productName+'-win32-x64');
  // Do not overwrite an app while someone is running it.
  if(fs.existsSync(folder)) throw Error('Move the previous build out of dist before packaging.');
  const [location]=await packager({
    name:productName, executableName:productName,dir:__dirname,out,
    arch:'x64',platform:'win32',electronVersion:devDependencies.electron,
    appVersion:version, asar:true, prune:false,
    icon:path.join(__dirname,'icon.ico'),
    ignore: [/^\/(?!main\.cjs$|desktop\.cjs$|policy\.cjs$|preload\.cjs$|icon\.ico$|package\.json$|ui(?:\/|$))/],
    win32metadata:{ProductName:productName,FileDescription:'Ava desktop controller',CompanyName:'AI BOX'}
  });
  const {listPackage}=await import('@electron/asar');
  const content=listPackage(path.join(location,'resources','app.asar')).map(s=>s.replaceAll('\\','/'));
  const expected=['/package.json','/main.cjs','/desktop.cjs','/policy.cjs','/preload.cjs','/icon.ico','/ui/index.html','/ui/shell.css','/ui/shell.js'];
  if(!expected.every(f=>content.includes(f)) || content.some(f=>!expected.includes(f) && f!=='/ui'))
    throw Error('Unexpected application payload: '+content.join(', '));
  console.log('Verified packaged files',content.length,location);
})().catch(e=>{console.error(e.message); process.exitCode=1;});
