// GFM splits table rows before parsing inline math. Shield pipes during that
// pass and restore the exact TeX before KaTeX; escaping as \| would change an
// absolute value into a norm. Source messages and copy/export stay untouched.
export function cloudcliMathTablePipeline(text, buildCodeMask) {
  let marker='\uE000CCMATHPIPE0\uE001', counter=0;
  while (text.includes(marker)) marker=`\uE000CCMATHPIPE${++counter}\uE001`;
  let content=text;
  if (text.includes('|') && text.includes('$$')) {
    const mask=buildCodeMask(text);
    let offset=0;
    content=text.split('\n').map(line=>{
      const tokens=[];
      for (const match of line.matchAll(/\${2,}/g)) {
        let escapes=0;
        for (let i=match.index-1;i>=0&&line[i]==='\\';i--) escapes++;
        if (!(escapes%2) && !mask[offset+match.index]) tokens.push({start:match.index,length:match[0].length});
      }
      let result='',cursor=0;
      for(let i=0;i<tokens.length;i++) {
        const open=tokens[i];
        let closeIndex=i+1;
        while(closeIndex<tokens.length && tokens[closeIndex].length!==open.length) closeIndex++;
        if(closeIndex===tokens.length) continue;
        const close=tokens[closeIndex],start=open.start+open.length;
        // A code span between delimiters is not part of one math expression.
        if(mask.subarray(offset+start,offset+close.start).some(Boolean)) continue;
        result+=line.slice(cursor,start)+line.slice(start,close.start).replaceAll('|',marker);
        cursor=close.start;i=closeIndex;
      }
      offset+=line.length+1;
      return result+line.slice(cursor);
    }).join('\n');
  }
  // This transformer runs before rehype-katex and only visits math code nodes.
  // Ordinary prose, inline code, fenced examples and raw HTML are never decoded.
  function restore() {
    return tree=>{
      const pending=[tree];
      while(pending.length) {
        const node=pending.pop(),classes=node.properties?.className||[];
        if(node.type==='element' && node.tagName==='code' && classes.some(name=>['math-inline','math-display','language-math'].includes(name))) {
          const children=[...(node.children||[])];
          while(children.length) {
            const child=children.pop();
            if(child.type==='text') child.value=child.value.replaceAll(marker,'|');
            if(child.children) children.push(...child.children);
          }
        } else if(node.children) pending.push(...node.children);
      }
    };
  }
  return {content,restore};
}
