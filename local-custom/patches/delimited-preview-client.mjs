import fs from 'node:fs/promises';
export async function patchDelimitedPreview(client) {
  const before='s.jsx(Cbe,{content:C,onChange:w,';
  if (client.split(before).length!==2) throw Error('Delimited preview surface anchor changed');
  client=client.replace(before,'s.jsx(CloudcliDelimitedSurface,{key:e.path,fileName:e.name,filePath:e.path,forceSource:!!e.diffInfo,content:C,onChange:w,');
  return client+'\n'+(await fs.readFile(new URL('./delimited-preview-client.js',import.meta.url),'utf8')).replace('export function','function');
}
