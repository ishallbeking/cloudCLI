// The preview never converts values or rewrites source: fractions, leading zeros,
// formulas and scientific notation must remain exactly as authored.
export function cloudcliParseDelimited(content, fileName) {
  if (content.length > 2 * 1024 * 1024) return {error:'文件较大，请切换到源文本查看。'};
  const text = content.replace(/^\uFEFF/, '');
  let delimiter = '\t';
  if (!/\.tsv$/i.test(fileName)) {
    const counts = new Map([[',',0],[';',0],['\t',0]]);
    let quoted = false;
    for (let i=0; i<text.length; i++) {
      const char=text[i];
      if (char==='"') { if (quoted && text[i+1]==='"') i++; else quoted=!quoted; }
      else if (!quoted) { if (char==='\r'||char==='\n') break; if (counts.has(char)) counts.set(char,counts.get(char)+1); }
    }
    delimiter=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
  }
  const rows=[];
  let row=[], value='', quoted=false, closed=false, cells=0, ended=false;
  const pushCell=()=>{row.push(value);value='';closed=false;cells++;};
  for (let i=0; i<text.length; i++) {
    const char=text[i]; ended=false;
    if (quoted) {
      if (char==='"') {if (text[i+1]==='"') {value+='"';i++;} else {quoted=false;closed=true;}}
      else value+=char;
    } else if (char===delimiter) pushCell();
    else if (char==='\r'||char==='\n') {
      pushCell();rows.push(row);row=[];ended=true;
      if (char==='\r'&&text[i+1]==='\n') i++;
    } else if (char==='"'&&!value&&!closed) quoted=true;
    else if (closed || char==='"') return {error:'CSV 引号格式不完整，请切换到源文本检查。'};
    else value+=char;
    if (cells>250000||row.length>2000) return {error:'表格行列较多，请切换到源文本查看。'};
  }
  if (quoted) return {error:'CSV 引号未闭合，请切换到源文本检查。'};
  if (text.length&&!ended) {pushCell();rows.push(row);}
  const columns=rows.reduce((max,item)=>Math.max(max,item.length),0);
  if (columns>2000||cells>250000) return {error:'表格行列较多，请切换到源文本查看。'};
  return {rows,columns,delimiter};
}

function CloudcliDelimitedSurface({fileName,filePath,forceSource,...props}) {
  const eligible=/\.(csv|tsv)$/i.test(fileName||filePath||'');
  // Retain the user's explicit choice while editing; a file-path key resets it
  // when a different document opens. Diff and line navigation stay in CodeMirror.
  const [source,setSource]=f.useState(Boolean(forceSource||props.gotoTarget));
  // Pagination bounds the number of mounted cells for large scientific tables.
  const [page,setPage]=f.useState(0);
  const scroll=f.useRef(null);
  const parsed=f.useMemo(()=>eligible?cloudcliParseDelimited(props.content||'',fileName||filePath):null,[eligible,props.content,fileName,filePath]);
  f.useEffect(()=>{if(props.gotoTarget)setSource(true);},[props.gotoTarget]);
  const rows=parsed?.rows||[], columns=parsed?.columns||0;
  const pageSize=Math.max(1,Math.min(100,Math.floor(5000/Math.max(1,columns))));
  const count=Math.max(0,rows.length-1),pages=Math.max(1,Math.ceil(count/pageSize));
  const current=Math.min(page,pages-1),start=current*pageSize;
  f.useEffect(()=>{if(scroll.current){scroll.current.scrollTop=0;}},[current,source]);
  if (!eligible) return s.jsx(Cbe,props);
  const isSource=source||forceSource;
  const button=(label,selected,action)=>s.jsx('button',{type:'button','aria-pressed':selected,onClick:action,children:label},label);
  return s.jsxs('div',{className:'cloudcli-delimited-preview',children:[
    s.jsxs('div',{className:'cloudcli-delimited-toolbar',children:[
      s.jsxs('div',{'aria-label':'文件视图',children:[button('表格',!isSource,()=>setSource(false)),button('源文本',!!isSource,()=>setSource(true))]}),
      s.jsx('span',{className:'cloudcli-delimited-info',children:parsed.error?'表格预览不可用':`${count} 行 · ${columns} 列 · 表格只读，编辑请用源文本`})
    ]}),
    isSource?s.jsx('div',{className:'cloudcli-delimited-source',children:s.jsx(Cbe,props)}):parsed.error?s.jsx('p',{role:'status',className:'cloudcli-delimited-empty',children:parsed.error}):!rows.length?s.jsx('p',{className:'cloudcli-delimited-empty',children:'空表格'}):s.jsxs(s.Fragment,{children:[
      s.jsx('div',{className:'cloudcli-delimited-scroll',ref:scroll,tabIndex:0,'aria-label':'表格内容，可上下左右滚动',children:s.jsxs('table',{'aria-label':fileName||'表格',children:[
        s.jsx('thead',{children:s.jsxs('tr',{children:[s.jsx('th',{scope:'col',className:'cloudcli-delimited-number',children:'#'}),...Array.from({length:columns},(_,index)=>s.jsx('th',{scope:'col',children:rows[0][index]||`列 ${index+1}`},index))]})}),
        s.jsx('tbody',{children:rows.slice(start+1,start+1+pageSize).map((values,index)=>s.jsxs('tr',{children:[s.jsx('th',{scope:'row',className:'cloudcli-delimited-number',children:start+index+1}),...Array.from({length:columns},(_,col)=>s.jsx('td',{children:values[col]??''},col))]},start+index))})
      ]})}),
      s.jsxs('div',{className:'cloudcli-delimited-pagination',children:[s.jsx('span',{children:`${count?start+1:0}–${Math.min(count,start+pageSize)} / ${count} 行`}),s.jsx('button',{type:'button',disabled:current===0,onClick:()=>setPage(current-1),children:'上一页'}),s.jsx('span',{children:`${current+1} / ${pages}`}),s.jsx('button',{type:'button',disabled:current+1>=pages,onClick:()=>setPage(current+1),children:'下一页'})]})
    ]})
  ]});
}
