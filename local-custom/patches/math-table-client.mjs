import fs from 'node:fs/promises';
export async function patchMathTables(client) {
  const replace=(before,after)=>{
    if(client.split(before).length!==2)throw Error('Math table anchor changed: '+before.slice(0,95));
    client=client.replace(before,after);
  };
  replace('const n=f.useMemo(()=>Yke($ve(String(e??""))),[e]),r=f.useMemo(()=>i1e.test(n),[n])',
    'const {content:n,restore:cloudcliRestoreMathPipes}=f.useMemo(()=>cloudcliMathTablePipeline(Yke($ve(String(e??""))),Zke),[e]),r=f.useMemo(()=>i1e.test(n),[n])');
  replace('o=f.useMemo(()=>r?[II]:l1e,[r]),{openFileInEditor:i,openDirectory:l}=jc()',
    'o=f.useMemo(()=>r?[cloudcliRestoreMathPipes,II]:l1e,[r,cloudcliRestoreMathPipes]),{openFileInEditor:i,openDirectory:l}=jc()');
  return client+'\n'+(await fs.readFile(new URL('./math-table-client.js',import.meta.url),'utf8')).replace('export function','function');
}
