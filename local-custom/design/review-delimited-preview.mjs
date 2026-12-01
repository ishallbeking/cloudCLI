// Read-only real-page review. No chat sends, approvals, saves or file writes.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import '../package/dist-server/server/load-env.js';
import {userDb,closeConnection} from '../package/dist-server/server/modules/database/index.js';
import {generateToken} from '../package/dist-server/server/modules/auth/auth.middleware.js';
const token=generateToken(userDb.getFirstUser());closeConnection();
const dataFile='/home/claw/zc/work/Naef/certified_stats/top20.csv';
const checksum=async()=>createHash('sha256').update(await fs.readFile(dataFile)).digest('hex');
const before=await checksum(), writes=[], results=[];
const candidate=process.env.CSV_REVIEW_CANDIDATE;
const browser=await chromium.launch({executablePath:new URL('./chromium',import.meta.url).pathname,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
try {
 for (const width of [1440,393]) {
  const context=await browser.newContext({viewport:{width,height:width===393?740:1000},isMobile:width===393,hasTouch:width===393,locale:'zh-CN'});
  await context.addInitScript(token=>{
   localStorage.setItem('auth-token',token);
   const send=WebSocket.prototype.send;
   WebSocket.prototype.send=function(data){let msg;try{msg=JSON.parse(data);}catch{return;}if(msg.type==='chat.subscribe')return send.call(this,data);};
  },token);
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(!['10.20.64.136','127.0.0.1'].includes(url.hostname))return route.abort();
   if(request.method()!=='GET'&&url.pathname.startsWith('/api/')){
    if(url.pathname==='/api/commands/list')return route.continue();
    writes.push(url.pathname);return route.fulfill({json:{success:true}});
   }
   if(candidate){
    if(url.pathname.startsWith('/session/'))return route.fulfill({contentType:'text/html',body:await fs.readFile(path.join(candidate,'dist/index.html'),'utf8')});
    if(url.pathname==='/styles/cloudcli-modern.css')return route.fulfill({contentType:'text/css',body:await fs.readFile(path.join(candidate,'public/styles/cloudcli-modern.css'),'utf8')});
    if(url.pathname.startsWith('/assets/index-cloudcli-tree-'))return route.fulfill({contentType:'application/javascript',body:await fs.readFile(path.join(candidate,'dist',url.pathname),'utf8')});
   }
   return route.continue();
  });
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));
  try {
   await page.goto('http://10.20.64.136:3001/session/1047b151-b943-43ad-bc49-d5d32d222a27',{waitUntil:'domcontentloaded'});
   const link=page.getByRole('link',{name:'certified_stats/top20.csv',exact:true}).last();
   await link.waitFor({state:'attached',timeout:40000});await link.click();
   const table=page.getByRole('table',{name:'top20.csv',exact:true});
   await table.waitFor();
   assert.equal(await table.locator('thead th').count(),21);
   assert.equal(await table.locator('tbody tr').count(),100);
   assert.ok((await table.innerText()).includes('45.000000%'));
   assert.ok((await table.innerText()).includes('归一化Nae累计'));
   const pane=page.locator('.cloudcli-delimited-scroll');
   const scrolling=await pane.evaluate(el=>{el.scrollLeft=300;el.scrollTop=300;return {x:el.scrollLeft,y:el.scrollTop,width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight};});
   assert.ok(scrolling.x>0&&scrolling.y>0,JSON.stringify(scrolling));
   await page.getByRole('button',{name:'下一页',exact:true}).click();
   assert.equal(await table.locator('tbody tr').count(),5);
   assert.ok((await page.locator('.cloudcli-delimited-pagination').innerText()).includes('101–105'));
   await page.getByRole('button',{name:'源文本',exact:true}).click();
   await page.locator('.cm-content').waitFor();
   assert.ok((await page.locator('.cm-content').innerText()).includes('Na含量'));
   assert.equal(await table.count(),0);
   await page.getByRole('button',{name:'表格',exact:true}).click();await table.waitFor();
   await page.getByRole('button',{name:'上一页',exact:true}).click();
   await page.screenshot({path:'/tmp/cloudcli-csv-'+width+'.png'});
   assert.deepEqual(errors,[]);
   results.push({width,rows:105,columns:20,scrolling,sourceSwitch:true,errors});
  }catch(error){await page.screenshot({path:'/tmp/cloudcli-csv-failure-'+width+'.png'});console.log((await page.locator('body').innerText()).slice(-6000));throw error;}
  finally{await context.close();}
 }
 assert.equal(await checksum(),before);
 assert.deepEqual(writes,[]);
 console.log(JSON.stringify({passed:true,candidate:!!candidate,results,sourceUnchanged:true,noWrites:true}));
}finally{await browser.close();}
