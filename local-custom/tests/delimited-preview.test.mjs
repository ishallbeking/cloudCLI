import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cloudcliParseDelimited as parse} from '../patches/delimited-preview-client.js';
import {patchDelimitedPreview} from '../patches/delimited-preview-client.mjs';

test('BOM, CRLF, trailing empty cells and source values remain unchanged',()=>{
  const source='\uFEFF名称,比例,编号,公式,空值\r\n样品,45.00%,001,=SUM(A1),\r\n';
  assert.deepEqual(parse(source,'test.CSV').rows,[['名称','比例','编号','公式','空值'],['样品','45.00%','001','=SUM(A1)','']]);
  assert.equal(parse('x\ny','a.csv').rows[1][0],'y');
});
test('quoted separators, escaped quotes, embedded newlines and literal markup',()=>{
  assert.deepEqual(parse('a,b\n"a,b","x""y\nz"\n"<script>",9/20','t.csv').rows,[['a','b'],['a,b','x"y\nz'],['<script>','9/20']]);
});
test('TSV and semicolon separated data, ragged rows, empty files and final newline',()=>{
  assert.deepEqual(parse('a\tb\n1\t2','t.tsv').rows,[['a','b'],['1','2']]);
  assert.deepEqual(parse('a;b;c\n1;2\n3;4;5;6','t.csv'),{rows:[['a','b','c'],['1','2'],['3','4','5','6']],columns:4,delimiter:';'});
  assert.deepEqual(parse('','t.csv').rows,[]);
  assert.deepEqual(parse('a,b\n','t.csv').rows,[['a','b']]);
  assert.deepEqual(parse('a,b\n\n','t.csv').rows,[['a','b'],['']]);
});
test('malformed and oversized inputs fail explicitly rather than silently truncate',()=>{
  for(const source of ['a,b\n"unclosed','a,b\n"quoted"x,2','a,b\nx"y,2','a'.repeat(2097153),Array(2002).fill('a').join(','),('a,b,c\n').repeat(84000)]) assert.ok(parse(source,'t.csv').error);
});
test('compiled surface patch is guarded and retains original editor props',async()=>{
  const input='s.jsx(Cbe,{content:C,onChange:w,gotoTarget:$})';
  const output=await patchDelimitedPreview(input);
  assert.match(output,/key:e.path,fileName:e.name,filePath:e.path,forceSource:!!e.diffInfo,content:C,onChange:w,gotoTarget:\$/);
  assert.match(output,/s.jsx\(Cbe,props\)/);
  await assert.rejects(()=>patchDelimitedPreview('changed upstream'),/anchor changed/);
});
