// 生成 pencil Overview 画板的绘制脚本：原样传给 pencil 的 execute 执行，按 semantic 分组从 tokens 画出样张。
// 重新执行会整体替换名为 Overview 的顶层画板，所以 Overview 里不要手画内容。

// 按类型决定样张形态；tile 类横排成行，其余逐行列出
const TILE = new Set(['color', 'shadow']);
const TILE_GROUPS = new Set(['radius', 'border-width']);

export function pencilOverview(index, defaultMode) {
  const vars = new Set(index.pencil.variables);
  const groups = Object.entries(index.tokens.semantic).map(([g, { description, tokens }]) => ({
    g,
    description,
    tokens: tokens.map((t) => {
      const shown = new Set(Object.values(t.css)).size > 1
        ? Object.entries(t.css).map(([m, v]) => `${m} ${v}`).join(' / ')
        : t.css[defaultMode];
      return { n: t.name, t: t.type, v: t.values[defaultMode], s: shown, d: t.description, pv: vars.has(t.name), fx: index.pencil.shadows[t.name] };
    }),
  }));
  const data = {
    title: `${index.name}（${index.slug}）`,
    font: vars.has('font-body-cjk') ? '$font-body-cjk' : '$font-body',
    heading: vars.has('font-heading-cjk') ? '$font-heading-cjk' : '$font-heading',
    groups,
    tileGroups: [...TILE_GROUPS],
    tileTypes: [...TILE],
  };
  return `const D=${JSON.stringify(data)};
const prev=Get((n,c)=>{if(c.depth===0){c.skipChildren();if(n.name==="Overview")return n.id}})[0];
const at=prev?Get(prev,{depth:0}):FindEmptySpace({width:1728,height:2000,padding:120});
const fr={type:"frame",name:"Overview",x:at.x,y:at.y,width:1728,layout:"vertical",gap:56,padding:64,fill:"$color-bg",placeholder:true};
const ov=prev?Replace(prev,fr):Insert(document,fr);
const tx=(p,name,content,o={})=>Insert(p,{type:"text",name,content,fontFamily:D.font,fontSize:13,fill:"$color-text",...o});
const head=Insert(ov,{type:"frame",name:"标题区",layout:"vertical",gap:8,width:"fill_container"});
tx(head,"风格名",D.title,{fontFamily:D.heading,fontSize:28,fontWeight:"600"});
tx(head,"说明","由 build.mjs 按 tokens.json 生成，请勿手改；修改 tokens 后重跑 build.mjs 再执行 build/pencil-overview.js",{fill:"$color-text-muted"});
const label=(p,t,w)=>{const b=Insert(p,{type:"frame",name:t.n+" 标注",layout:"vertical",gap:2,width:w});tx(b,"名称",t.n,{fontFamily:"$font-mono",fontSize:12});tx(b,"取值",t.s,{fontFamily:"$font-mono",fontSize:11,fill:"$color-text-muted",textGrowth:"fixed-width",width:"fill_container"});tx(b,"用途",t.d,{fontSize:11,fill:"$color-text-muted",textGrowth:"fixed-width",width:"fill_container"});return b};
const sample=(p,t)=>{const v=t.pv?"$"+t.n:t.v;
if(t.t==="color")return Insert(p,{type:"rectangle",name:"色块",width:"fill_container",height:56,fill:v,stroke:"$color-border",strokeWidth:1,cornerRadius:4});
if(t.t==="shadow")return Insert(p,{type:"rectangle",name:"阴影样张",width:"fill_container",height:72,fill:"$color-surface",cornerRadius:6,effect:t.fx||[]});
if(t.g==="radius")return Insert(p,{type:"rectangle",name:"圆角样张",width:72,height:72,fill:"$color-surface-alt",stroke:"$color-border-strong",strokeWidth:1,cornerRadius:v});
if(t.g==="border-width")return Insert(p,{type:"rectangle",name:"描边样张",width:120,height:48,fill:"$color-surface",stroke:"$color-text",strokeWidth:v});
if(t.g==="font-size")return tx(p,"字号样张","字号 Aa 设计风格",{fontSize:v});
if(t.t==="fontWeight")return tx(p,"字重样张","字重 Aa 设计风格",{fontSize:20,fontWeight:t.pv?v:String(t.v)});
if(t.t==="fontFamily")return tx(p,"字体样张","Aa 设计风格 0123",{fontSize:20,fontFamily:v});
if(t.t==="dimension")return Insert(p,{type:"rectangle",name:"尺寸条",width:Math.max(1,Math.min(t.v,1200)),height:12,fill:"$color-accent"});
return null};
for(const G of D.groups){
const sec=Insert(ov,{type:"frame",name:G.g,layout:"vertical",gap:20,width:"fill_container"});
const sh=Insert(sec,{type:"frame",name:"分组头",layout:"vertical",gap:4,width:"fill_container"});
tx(sh,"分组名",G.g,{fontFamily:D.heading,fontSize:18,fontWeight:"600"});
tx(sh,"分组用途",G.description,{fill:"$color-text-muted",textGrowth:"fixed-width",width:"fill_container"});
const tiles=G.tokens.filter(t=>D.tileTypes.includes(t.t)||D.tileGroups.includes(G.g));
const lines=G.tokens.filter(t=>!tiles.includes(t));
for(let i=0;i<tiles.length;i+=8){const row=Insert(sec,{type:"frame",name:"样张行",gap:20,width:"fill_container"});
for(const t of tiles.slice(i,i+8)){const c=Insert(row,{type:"frame",name:t.n,layout:"vertical",gap:8,width:180});sample(c,{...t,g:G.g});label(c,t,"fill_container")}}
for(const t of lines){const row=Insert(sec,{type:"frame",name:t.n,gap:24,alignItems:"center",width:"fill_container"});label(row,t,320);sample(row,{...t,g:G.g})}}
Update(ov,{placeholder:false});
TakeScreenshot([ov]);
`;
}
