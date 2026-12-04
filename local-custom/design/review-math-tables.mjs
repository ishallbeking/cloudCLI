// Read-only: real history + isolated browser render probes. Never sends chat,
// answers questions, approves operations, saves files, or changes session data.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import '../package/dist-server/server/load-env.js';
import {userDb,closeConnection} from '../package/dist-server/server/modules/database/index.js';
import {generateToken} from '../package/dist-server/server/modules/auth/auth.middleware.js';
const token=generateToken(userDb.getFirstUser());closeConnection();
const candidate=process.env.MATH_REVIEW_CANDIDATE,writes=[],results=[];
const exposure=`
window.__cloudcliMathReview={
 render:(text,split=false)=>{
  const el=document.createElement('div');el.className='cloudcli-test-probe';document.body.append(el);
  const root=QR.createRoot(el), parts=split?Object.values(Y1e(text)):[text];
  const nodes=parts.filter(Boolean).map((part,key)=>{
   const pipeline=cloudcliMathTablePipeline(Yke($ve(part)),Zke);
   return s.jsx(kw,{remarkPlugins:[Uw,[o9,{singleDollarTextMath:false}]],rehypePlugins:[pipeline.restore,II],children:pipeline.content},key);
  });
  root.render(s.jsx(s.Fragment,{children:nodes}));
  return {el,dispose:()=>{root.unmount();el.remove();}};
 }
};`;
const browser=await chromium.launch({executablePath:new URL('./chromium',import.meta.url).pathname,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
try {
 for(const width of [1440,393]) {
  const context=await browser.newContext({viewport:{width,height:width===393?852:1100},isMobile:width===393,hasTouch:width===393,locale:'zh-CN'});
  await context.addInitScript(token=>{
   localStorage.setItem('auth-token',token);
   // Freeze this review's live feed so an active research run cannot recycle
   // message rows halfway through assertions. HTTP still loads real history.
   WebSocket.prototype.send=function(){};
  },token);
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(!['10.20.64.136','127.0.0.1'].includes(url.hostname))return route.abort();
   if(request.method()!=='GET'&&url.pathname.startsWith('/api/')) {
    if(url.pathname==='/api/commands/list')return route.continue();
    writes.push(url.pathname);return route.fulfill({json:{success:true}});
   }
   if(candidate&&url.pathname.startsWith('/session/'))return route.fulfill({contentType:'text/html',body:await fs.readFile(path.join(candidate,'dist/index.html'),'utf8')});
   if(candidate&&url.pathname==='/styles/cloudcli-modern.css')return route.fulfill({contentType:'text/css',body:await fs.readFile(path.join(candidate,'public/styles/cloudcli-modern.css'),'utf8')});
   if(url.pathname.startsWith('/assets/index-cloudcli-tree-')) {
    if(candidate)return route.fulfill({contentType:'application/javascript',body:await fs.readFile(path.join(candidate,'dist',url.pathname),'utf8')+exposure});
    const response=await route.fetch();return route.fulfill({response,body:await response.text()+exposure});
   }
   return route.continue();
  });
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(25000);page.on('pageerror',error=>errors.push(error.message));
  try {
   await page.goto('http://10.20.64.136:3001/session/a80e1864-f061-421a-96bf-413ac112bd42',{waitUntil:'domcontentloaded'});
   const table=page.locator('.chat-message table').filter({hasText:'原式里的项'});
   const reveal=async()=>{
    await page.locator('.chat-messages-pane').waitFor();
    await page.waitForTimeout(1500);
    if(await table.count())return;
    for(let attempt=0;attempt<30;attempt++) {
     if(await table.count()){await table.scrollIntoViewIfNeeded();return;}
     await page.locator('.chat-messages-pane').evaluate(el=>{el.scrollTop=Math.max(0,el.scrollTop-450);});
     await page.waitForTimeout(350);
    }
    await table.waitFor();
   };
   await reveal();
   const verify=async()=>{
    const snapshot=await table.evaluate(el=>({content:el.innerText,columns:[...el.querySelectorAll('tbody tr')].map(row=>row.querySelectorAll('td').length),width:el.querySelector('td').clientWidth,formulas:el.querySelectorAll('.katex').length,errors:el.querySelectorAll('.katex-error').length,tex:[...el.querySelectorAll('annotation[encoding="application/x-tex"]')].map(node=>node.textContent)}));
    assert.deepEqual(snapshot.columns,[2,2,2,2]);
    assert.ok(snapshot.width>=80,'row labels must not collapse to a single character');
    const {content,tex}=snapshot;
    for(const value of ['1247','0.6025','0.610','0.605','31','没有连续拟合这个常数'])assert.ok(content.includes(value),value);
    assert.ok(!content.includes('$$'));
    assert.equal(snapshot.formulas,6);
    assert.equal(snapshot.errors,0);
    assert.deepEqual(tex,['|Z-4|','\\chi','|r-0.6025|','|r-0.610|','|r-0.605|','n_d\\Delta CFSE']);
    return {content,tex};
   };
   const first=await verify();await table.scrollIntoViewIfNeeded();
   await page.screenshot({path:`/tmp/cloudcli-math-table-${width}.png`});
   await page.reload({waitUntil:'domcontentloaded'});await reveal();
   assert.deepEqual(await verify(),first);
   const probes=await page.evaluate(async()=>{
    const fixtures=[
     String.raw`| 项 | 说明 |
|---|---|
| A | \(|Z-4|\)，第 1247。 |
| B | \(\|r-0.605\|\)，完整说明。 |

结束。`,
     String.raw`前文。

| $$ |x| $$ | 说明 |
|---|---|
| $$ \left|a\right| $$、$$$ |b| $$$ | 仍在 |

后文。`,
     String.raw`行内 \(|x|\)，文字 $5 和 $7。

\[
\left|y\right|
\]

示例：`+'`\\(|z|\\)`\n\n```text\n$$ |not math| $$\n```',
     String.raw`| 公式 | 文本 |
|---|---|
| $$ \text{a|b} + \|x\| + |y| $$ | <script>bad()</script> |
| $$ |z| $$ | 保留 CCMATHPIPE0 |`
    ];
    const render=async(text,split)=>{
     const view=window.__cloudcliMathReview.render(text,split);
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     const {el}=view;
     const result={html:el.innerHTML.replace(/>\n</g,'><'),tex:[...el.querySelectorAll('annotation')].map(node=>node.textContent),errors:[...el.querySelectorAll('.katex-error')].map(node=>node.title)};
     view.dispose();return result;
    };
    const results=[];
    for(const fixture of fixtures){
     const whole=await render(fixture,false),streaming=await render(fixture,true);
     if(whole.html!==streaming.html)throw Error('Finished streaming differs from history');
     if(whole.errors.length)throw Error('Formula render error: '+JSON.stringify({fixture,errors:whole.errors}));
     // Grow the actual accumulated content across table, formula and paragraph
     // boundaries, without writing a prompt to the real conversation.
     for(let end=1;end<=fixture.length;end+=7){
      const prefix=fixture.slice(0,end);
      if((await render(prefix,false)).html!==(await render(prefix,true)).html)throw Error('Streaming prefix differs at '+end);
     }
     results.push({formulas:whole.tex,streamingMatches:true});
    }
    return results;
   });
   assert.deepEqual(probes[0].formulas,['|Z-4|','\\|r-0.605\\|']);
   assert.deepEqual(probes[1].formulas,['|x|','\\left|a\\right|','|b|']);
   assert.deepEqual(probes[2].formulas,['|x|','\\left|y\\right|']);
   assert.deepEqual(errors,[]);
   results.push({width,historyRows:4,historyFormulas:first.tex,refreshMatches:true,probes,errors});
  }catch(error){await page.screenshot({path:`/tmp/cloudcli-math-failure-${width}.png`});throw error;}
  finally{await context.close();}
 }
 assert.deepEqual(writes,[]);
 console.log(JSON.stringify({passed:true,candidate:!!candidate,results,noWrites:true}));
}finally{await browser.close();}
