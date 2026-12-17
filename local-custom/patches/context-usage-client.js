const cloudcliCompactTokens = new Intl.NumberFormat('en-US', {
  notation: 'compact', maximumFractionDigits: 2,
});

function CloudcliContextUsageRing({usage,providerLabel}) {
  const [open, setOpen] = f.useState(false);
  const trigger = f.useRef(null);
  const tooltip = f.useRef(null);
  const tooltipId = f.useId();
  const codex=providerLabel?.toLowerCase()==='codex';
  const used=usage?.contextUsed ?? (codex?null:usage?.used);
  const total=usage?.total;
  const known=typeof used==='number'&&Number.isFinite(used)&&used>=0&&typeof total==='number'&&Number.isFinite(total)&&total>0;
  const ratio=known?used/total:0;
  const percent=known?Math.round(ratio*100):null;
  const progress=Math.min(1,Math.max(0,ratio));
  const label=known?`上下文占用 ${percent}%`:'上下文占用：暂无数据';
  const format=value=>value.toLocaleString('zh-CN');
  const detail=known?`${format(used)} / ${format(total)} tokens · 剩余 ${format(Math.max(0,total-used))}`:'等待此会话上报上下文用量';
  const compactDetail = known
    ? `${cloudcliCompactTokens.format(used)} / ${cloudcliCompactTokens.format(total)} tokens · 剩余 ${cloudcliCompactTokens.format(Math.max(0, total - used))}`
    : detail;

  f.useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current;
    const panel = tooltip.current;
    const viewport = window.visualViewport;
    const place = () => {
      const bounds = anchor.getBoundingClientRect();
      const margin = 8;
      const left = (viewport?.offsetLeft ?? 0) + margin;
      const top = (viewport?.offsetTop ?? 0) + margin;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth) - margin * 2;
      const bottom = top + (viewport?.height ?? document.documentElement.clientHeight) - margin * 2;
      panel.style.maxWidth = `${Math.max(0, right - left)}px`;
      const {width, height} = panel.getBoundingClientRect();
      const above = bounds.top - height - margin;
      const below = bounds.bottom + margin;
      const preferredTop = above >= top || below + height > bottom ? above : below;
      panel.style.left = `${Math.max(left, Math.min(bounds.right - width, right - width))}px`;
      panel.style.top = `${Math.max(top, Math.min(preferredTop, bottom - height))}px`;
    };
    const dismissOutside = event => {
      if (!anchor.contains(event.target)) setOpen(false);
    };
    const dismissOnEscape = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    observer.observe(anchor.closest('.chat-composer-shell') ?? anchor);
    document.addEventListener('pointerdown', dismissOutside, true);
    // Dismiss before the chat's document-level Escape shortcut can stop a run.
    window.addEventListener('keydown', dismissOnEscape, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    viewport?.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', dismissOutside, true);
      window.removeEventListener('keydown', dismissOnEscape, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
      viewport?.removeEventListener('resize', place);
    };
  }, [open]);

  const meter = s.jsx('button',{ref:trigger,type:'button',className:'cloudcli-context-meter','data-context-state':known?(ratio>=.9?'high':ratio>=.75?'medium':'normal'):'unknown',
    'aria-label':`${label}，${detail}`,'aria-describedby':open?tooltipId:undefined,
    onPointerEnter:event=>{if(event.pointerType==='mouse')setOpen(true);},
    onPointerLeave:event=>{if(event.pointerType==='mouse')setOpen(false);},
    onFocus:event=>{if(event.currentTarget.matches(':focus-visible'))setOpen(true);},
    onBlur:()=>setOpen(false),onClick:event=>{if(event.nativeEvent.pointerType!=='mouse')setOpen(value=>!value);},
    children:
    s.jsxs('span',{className:'cloudcli-context-ring',role:'progressbar','aria-label':'会话上下文占用',
      'aria-valuemin':0,'aria-valuemax':100,'aria-valuenow':known?Math.min(100,percent):undefined,'aria-valuetext':`${label}，${detail}`,children:[
      s.jsxs('svg',{viewBox:'0 0 32 32','aria-hidden':true,children:[
        s.jsx('circle',{cx:16,cy:16,r:13,className:'cloudcli-context-track'}),
        s.jsx('circle',{cx:16,cy:16,r:13,pathLength:100,className:'cloudcli-context-progress',strokeDasharray:`${progress*100} 100`,transform:'rotate(-90 16 16)'}),
      ]}),
      s.jsx('span',{className:'cloudcli-context-value','aria-hidden':true,children:known?`${Math.min(999,percent)}%`:'—'}),
    ]}),
  });
  return s.jsxs(s.Fragment,{children:[meter,open&&qa.createPortal(
    s.jsxs('div',{ref:tooltip,id:tooltipId,className:'cloudcli-context-tooltip',role:'tooltip',children:[
      s.jsx('strong',{children:label}),s.jsx('span',{children:compactDetail}),
    ]}),document.body),
  ]});
}
