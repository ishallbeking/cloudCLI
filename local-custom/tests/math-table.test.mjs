import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {cloudcliMathTablePipeline as pipeline} from '../patches/math-table-client.js';
import {patchMathTables} from '../patches/math-table-client.mjs';

// Exercise the same code mask and LaTeX normalizer used by the pinned client.
const upstream=await fs.readFile(new URL('../package/dist/assets/index-Cq6TKEnV.js',import.meta.url),'utf8');
const normalizers=upstream.slice(upstream.indexOf('const Hke='),upstream.indexOf('const r1e='));
assert.ok(normalizers.includes('function Zke(')&&normalizers.includes('function Yke('));
const {normalize,mask}=vm.runInNewContext(normalizers+';({normalize:Yke,mask:Zke})');
const process=text=>pipeline(normalize(text),mask);
const restore=(result,value,classes=['language-math','math-inline'])=>{
  const child={type:'text',value};
  const tree={type:'root',children:[{type:'element',tagName:'code',properties:{className:classes},children:[child]}]};
  result.restore()(tree);
  return child.value;
};

test('pipes in absolute values and norms survive GFM without changing TeX',()=>{
  const original=String.raw`| 项 | 说明 |
|---|---|
| A | \(|Z-4|\)，第 1247。 |
| B | \(\|r-0.605\|\)，说明仍在。 |`;
  const result=process(original);
  const lines=result.content.split('\n');
  assert.equal(lines[2].split('|').length,4);
  assert.equal(lines[3].split('|').length,4);
  assert.equal(restore(result,result.content),normalize(original));
  assert.match(result.content,/第 1247/);
  assert.equal(restore(result,result.content,['language-text']),result.content);
});

test('header formulas, several formulas per cell and longer dollar delimiters',()=>{
  const text=String.raw`| $$ |x| $$ | 说明 |
|---|---|
| $$ |a| $$、$$$ \left|b\right| $$$ | 完整内容 |`;
  const result=process(text);
  assert.equal(result.content.split('\n')[0].split('|').length,4);
  assert.equal(result.content.split('\n')[2].split('|').length,4);
  assert.equal(restore(result,result.content),text);
});

test('code, prices, escaped dollars, incomplete math and multiline display are preserved',()=>{
  for(const text of ['代码：`$$ |x| $$`',
    '```text\n$$ |x| $$\n```','    $$ |x| $$',
    'price $5 | $7',String.raw`\$$ |x| $$`,'$$ |unfinished|',
    '$$\n|x|\n$$',String.raw`\[\begin{vmatrix}a & b\\c & d\end{vmatrix}\]`]) {
    const result=process(text);
    assert.equal(result.content,normalize(text),text);
  }
});

test('sentinel collisions do not alter original math or ordinary text',()=>{
  const text='$$ |x| + CCMATHPIPE0 $$ and CCMATHPIPE1';
  const result=process(text);
  assert.equal(restore(result,result.content),text);
  assert.equal(restore(result,'ordinary marker: CCMATHPIPE0'), 'ordinary marker: CCMATHPIPE0');
});

test('patch binds shielding and restoration to both history and streaming renderer',async()=>{
  const result=await patchMathTables(upstream);
  assert.match(result,/content:n,restore:cloudcliRestoreMathPipes/);
  assert.match(result,/\[cloudcliRestoreMathPipes,II\]/);
  // StreamingMarkdown and finished MarkdownBody share this renderer upstream.
  assert.match(upstream,/function twe\(.*?children:r.*?children:a/s);
  await assert.rejects(()=>patchMathTables('changed'),/anchor changed/);
});
