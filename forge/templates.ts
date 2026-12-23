export const demos = [
  {
    id: "money",
    title: "轻记 · 个人记账本",
    label: "记账本",
    tag: "数据看板",
    prompt: "做一个个人记账本，可以记录收支、查看趋势和本月预算。",
    color: "#4559e9",
  },
  {
    id: "photo",
    title: "山野之间 · 摄影集",
    label: "摄影作品集",
    tag: "作品展示",
    prompt: "做一个全屏旅行摄影作品集，支持切换照片和收藏。",
    color: "#e7ff98",
  },
  {
    id: "timer",
    title: "心流 · 专注时钟",
    label: "番茄时钟",
    tag: "效率工具",
    prompt: "做一个有星空背景的番茄时钟，支持专注、休息和次数统计。",
    color: "#ae96ff",
  },
  {
    id: "tasks",
    title: "日常 · 任务清单",
    label: "任务清单",
    tag: "效率工具",
    prompt: "创建一个有搜索和进度统计的任务管理清单。",
    color: "#16836d",
  },
  {
    id: "habit",
    title: "每一天 · 习惯打卡",
    label: "习惯打卡",
    tag: "日常生活",
    prompt: "创建一个可以添加习惯、按天打卡并记录连续天数的习惯追踪器。",
    color: "#e07342",
  },
];
const base = `
*{box-sizing:border-box}main{min-height:100vh;background:var(--bg);color:var(--ink);padding:clamp(18px,5vw,54px)}
.wrap{max-width:880px;margin:auto}h1{font-size:clamp(21px,4vw,30px);margin:0;letter-spacing:-.04em}
h2{font-size:18px;margin:0}p{margin:0}small{font-size:14px;opacity:.72}
.row,nav,.field{display:flex;align-items:center;gap:12px;flex-wrap:wrap}nav,.between{justify-content:space-between}
.box,.tile{background:var(--card);border-radius:20px;padding:clamp(14px,3vw,26px)}
.box{margin:20px 0}.tile{flex:1;min-width:125px}.divider{border-top:1px solid #9699b426;padding:14px 0}
strong{display:block;font-size:clamp(21px,4vw,32px);letter-spacing:-.035em;margin-top:8px;overflow-wrap:anywhere}
input,select{background:var(--bg);border:1px solid #9994;border-radius:11px;padding:10px 12px;max-width:100%}
.field{margin:16px 0}.field input{flex:1 1 120px}
button{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px;border-radius:10px}
.btn{background:var(--accent);color:white;padding:11px 16px;font-weight:600}
.title{overflow-wrap:anywhere;flex:1;min-width:65px}svg{flex:none}button:disabled{opacity:.5}
.meter{height:7px;border-radius:8px;background:#9293ac26;margin-top:15px;overflow:hidden}.meter i{display:block;height:100%;background:var(--accent)}
`;
const money = `
  const [items,setItems]=useStoredState('entries',[
    {name:'摄影稿费',value:1100},{name:'咖啡',value:-32},{name:'自由设计',value:2800},{name:'周末旅行',value:-480},
    {name:'咨询服务',value:2400},{name:'超市采购',value:-126},{name:'设计项目',value:6500},{name:'地铁通勤',value:-8}
  ]);
  const [budget,setBudget]=useStoredState('budget',config.budget);
  const [mode,setMode]=useState(-1),[label,setLabel]=useState(''),[amount,setAmount]=useState('');
  const [edit,setEdit]=useState(-1),[cap,setCap]=useState(false);
  const fmt=n=>'¥ '+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const income=items.reduce((s,i)=>s+Math.max(0,i.value),0);
  const cost=items.reduce((s,i)=>s-Math.min(0,i.value),0);
  let balance=0;const values=[0,...items.map(i=>balance+=i.value)];
  const lo=Math.min(...values),span=Math.max(1,Math.max(...values)-lo);
  const points=values.map((v,i)=>[i*690/Math.max(1,values.length-1)+5,109-(v-lo)*98/span]);
  const line=points.map(([x,y],i)=>{if(!i)return 'M'+x+','+y; const [px,py]=points[i-1],mid=(x+px)*.5;return 'C'+mid+' '+py+' '+mid+' '+y+' '+x+' '+y}).join(' ');
  function submit(e){
    e.preventDefault();if(!label.trim()||!Number(amount))return;
    const item={name:label.trim(),value:mode*Number(amount)};
    setItems(edit<0?[...items,item]:items.map((it,i)=>i===edit?item:it));
    setLabel('');setAmount('');setEdit(-1);
  }
  return <main><div className="wrap">
    <nav><h1>{config.title}</h1><button onClick={()=>setCap(!cap)}><Icons.Settings size={17}/>预算</button></nav>
    <section className="row" style={{marginTop:22}}>{['当前结余','收入','支出'].map((name,i)=><div className="tile" key={name} style={i===0?{background:config.color,color:'white'}:{}}><small>{name}</small><strong>{fmt([income-cost,income,cost][i])}</strong></div>)}</section>
    <div className="box"><nav><h2>余额趋势</h2><small style={{color:cost>budget?'#f45c55':'inherit'}}>{cost>budget?'已超预算':'预算使用'} {Math.round(cost/Math.max(1,budget)*100)}%</small></nav>
    {cap&&<form className="field" onSubmit={e=>{e.preventDefault();setBudget(+e.target.elements.cap.value);setCap(false)}}><input name="cap" aria-label="预算" type="number" min="1" defaultValue={budget} required/><button className="btn">保存预算</button></form>}
    <svg viewBox="0 0 700 120" style={{width:'100%',marginTop:20}}><defs><linearGradient id="shade" x2="0%" y2="100%"><stop stopColor={config.color} stopOpacity=".27"/><stop offset="1" stopColor={config.color} stopOpacity=".01"/></linearGradient></defs>{[10,40,70,100].map(n=><path key={n} d={"M0 "+n+"h700"} stroke="#8388a334" strokeDasharray="5 5"/>)}<path d={line+" L695 120H5Z"} fill="url(#shade)"/><path d={line} fill="none" stroke={config.color} strokeWidth="3"/>{points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4.2" fill={config.color} stroke="white" strokeWidth="2"/>)}</svg>
    <div className="meter"><i style={{width:Math.min(100,100*cost/budget)+'%',background:cost>budget?'#ef6556':config.color}}/></div></div>
    <section className="box"><nav><h2>收支记录</h2><small>{items.length} 笔</small></nav>
    <form className="field" onSubmit={submit}>
      <select aria-label="类型" value={mode} onChange={e=>setMode(+e.target.value)}><option value={-1}>支出</option><option value={1}>收入</option></select>
      <input placeholder="记录名称" required value={label} onChange={e=>setLabel(e.target.value)}/><input required type="number" min=".01" max="999999999" step=".01" placeholder="金额" value={amount} onChange={e=>setAmount(e.target.value)}/>
      <button className="btn">{edit<0?'添加记录':'保存修改'}</button>{edit>=0&&<button type="button" onClick={()=>{setEdit(-1);setAmount('');setLabel('')}}>取消</button>}
    </form>
    {items.map((item,i)=><div className="row divider" key={i}><span className="title">{item.name}</span><b style={{color:item.value>0?'#1cb287':'inherit'}}>{fmt(item.value)}</b>
      <button title="编辑" onClick={()=>{setEdit(i);setLabel(item.name);setMode(Math.sign(item.value));setAmount(String(Math.abs(item.value)))}}><Icons.Pencil size={16}/></button>
      <button title="删除" onClick={()=>{setItems(items.filter((_,j)=>j!==i));setEdit(-1);setAmount('');setLabel('')}}><Icons.Trash2 size={16}/></button></div>).reverse()}
    </section></div></main>
`;
const photo = `
  const [index,setIndex]=useState(0), [likes,setLikes]=useStoredState('likes',[]);
  const [only,setOnly]=useState(false);
  const choices=only?likes:[0,1,2], i=choices[index%choices.length]??0;
  const liked=likes.includes(i);
  return <main style={{background:'linear-gradient(#0004,transparent 35%,#0009),url('+assets[i]+') center/cover',color:'white',display:'flex',flexDirection:'column',justifyContent:'space-between'}}>
    <nav><h2>◩ &nbsp; {config.title}</h2><button style={{background:'#ffffff25',border:'1px solid #fff7'}} onClick={()=>{setOnly(!only);setIndex(0)}}>{only?'全部作品':'我的收藏 · '+likes.length}</button></nav>
    {choices.length?<div><p style={{letterSpacing:5,fontSize:13}}>FIELD NOTES &nbsp; / &nbsp; 0{i+1}</p>
      <h1 style={{font:'italic clamp(49px,12vw,122px) Georgia',letterSpacing:'-.05em',margin:'12px 0 20px'}}>{['Wanderlust','Still waters','Higher'][i]}</h1>
      <div className="row between"><span>{['日光洒落的山谷','湖畔的清晨','群峰之上'][i]}</span>
      <button onClick={()=>setLikes(liked?likes.filter(n=>n!==i):[...likes,i])}><Icons.Heart fill={liked?config.color:'none'}/>{liked?'已收藏':'收藏'}</button></div>
      <div className="row" style={{marginTop:30}}>{choices.map((n,j)=><button onClick={()=>setIndex(j)} key={n} aria-label={'选择照片'+(n+1)} style={{border:n===i?'2px solid '+config.color:'2px solid #fff4',padding:0,borderRadius:8,overflow:'hidden'}}><img src={assets[n]} width="70" height="46"/></button>)}</div>
    </div>:<div>还没有收藏照片，回到全部作品添加喜欢的照片吧。</div>}
  </main>
`;
const timer = `
  const [sessions,setSessions]=useStoredState('sessions',0);
  const [length,setLength]=useState(config.minutes);
  const [left,setLeft]=useState(60*length),[end,setEnd]=useState(0);
  function change(n){setEnd(0);setLength(n);setLeft(n*60)}
  useEffect(()=>{
    if(!end)return;
    const id=setInterval(()=>{
      const n=Math.max(0,Math.ceil((end-Date.now())/1000));setLeft(n);
      if(n===0){clearInterval(id);setEnd(0);setSessions(s=>s+1)}
    },200);
    return ()=>clearInterval(id)
  },[end]);
  const pad=n=>String(n).padStart(2,'0');
  return <main style={{color:'white',display:'flex',flexDirection:'column',isolation:'isolate',position:'relative',background:'radial-gradient(ellipse at 50% 105%,'+config.color+',transparent 72%),linear-gradient(#221850,#674aab 46%,#ffb9ac 75%)'}}>
    <svg style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',zIndex:-1}} viewBox="0 0 400 260" preserveAspectRatio="none">
      {Array.from({length:120},(_,i)=><circle key={i} cx={i*174.321%400} cy={i*i*812.31%159} r={i%9===0?.62:.36} fill="white" opacity=".56"/>)}
      {['#b497cf','#8766ac','#674993','#443274','#2e255d','#1d173e'].map((c,j)=><polygon key={c} points={'0,260 '+Array.from({length:201},(_,i)=>{
        const x=i*2,y=143+j*13+(1-Math.abs(x-190)/235)*(57-j*5)+Math.sin(x/47+j*23)*12+Math.sin(i*.28+j*112)*4+Math.sin(i*.47+j)*2+Math.sin(i*931.91)*1.45;
        return x+','+y;
      }).join(' ')+' 400,260'} fill={c}/>)}
    </svg>
    <nav><h2>✦ &nbsp;{config.title}</h2><small>已完成 {sessions} 次</small></nav>
    <div style={{textAlign:'center',margin:'auto',padding:'45px 0'}}>
      <div>{[config.minutes,5,15].map((n,i)=><button key={i} onClick={()=>change(n)} style={{background:n===length?'#ffffff33':'none',borderRadius:50,padding:'8px 14px'}}>{['专注','短休息','长休息'][i]}</button>)}</div>
      <div style={{fontSize:'clamp(72px,18vw,165px)',fontWeight:300,fontVariantNumeric:'tabular-nums',letterSpacing:'-.055em',margin:'30px 0'}}>{pad(Math.floor(left/60))}:{pad(left%60)}</div>
      <button style={{background:'white',color:'#342750',padding:'14px 30px',borderRadius:50}} onClick={()=>{if(!left)change(length);setEnd(end?0:Date.now()+(left||length*60)*1000)}}>{end?<Icons.Pause size={16}/>:<Icons.Play size={16}/>}{end?'暂停':!left?'再来一次':left===length*60?'开始计时':'继续'}</button>
      <button aria-label="重置" onClick={()=>change(length)} style={{marginLeft:12,verticalAlign:'middle'}}><Icons.RotateCcw size={20}/></button>
    </div>
    <div className="row" style={{justifyContent:'center'}}><small>自定义时长</small><input style={{background:'#fff2',width:82}} type="number" min="1" max="180" value={length||''} onChange={e=>change(Math.min(180,Math.max(0,Math.round(+e.target.value))))} onBlur={()=>{if(!length)change(config.minutes)}}/> 分钟</div>
  </main>
`;
const tasks = `
  const habit=config.kind==='habit';
  const [items,setItems]=useStoredState('tasks',config.list.map((name,i)=>({name,done:i===0&&!habit,days:[]})));
  const [name,setName]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('全部');
  const day=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toDateString()};
  const complete=t=>habit?t.days.includes(day(0)):t.done;
  const streak=t=>{let i=complete(t)?0:1;const start=i;while(t.days.includes(day(i)))i++;return i-start};
  const count=items.filter(complete).length;
  function toggle(i){setItems(items.map((t,j)=>i!==j?t:habit?{...t,days:complete(t)?t.days.filter(d=>d!==day(0)):[...t.days,day(0)]}:{...t,done:!t.done}))}
  return <main><div className="wrap"><nav><h1>{config.title}</h1><small>{new Date().toLocaleDateString()}</small></nav>
    <div className="box"><small>{habit?'今日打卡':'完成进度'}</small><strong>{count} / {items.length}</strong><div className="meter"><i style={{width:100*count/Math.max(1,items.length)+'%'}}/></div></div>
    <section className="box"><form className="field" onSubmit={e=>{e.preventDefault();if(!name.trim())return;setItems([{name:name.trim(),done:false,days:[]},...items]);setName('');setQuery('');setFilter('全部')}}><input value={name} placeholder={habit?'输入新习惯':'输入新任务'} onChange={e=>setName(e.target.value)} required/><button className="btn"><Icons.Plus size={16}/>添加</button></form>
    <nav style={{marginBottom:15}}><div>{['全部','待完成','已完成'].map(s=><button key={s} style={{color:s===filter?config.color:'inherit',fontWeight:600}} onClick={()=>setFilter(s)}>{s}</button>)}</div><input aria-label="搜索" placeholder="搜索" value={query} onChange={e=>setQuery(e.target.value)}/></nav>
    {items.map((t,i)=>t.name.toLowerCase().includes(query.toLowerCase())&&(filter==='全部'||(filter==='已完成')===complete(t))?<div key={i} className="row divider"><button title={complete(t)?'取消完成':'标记完成'} style={{color:config.color}} onClick={()=>toggle(i)}>{complete(t)?<Icons.CheckCircle2/>:<Icons.Circle/>}</button><span className="title" style={{textDecoration:complete(t)?'line-through':'none'}}>{t.name}</span>{habit&&<small>连续 {streak(t)} 天</small>}<button title="删除" onClick={()=>setItems(items.filter((_,j)=>i!==j))}><Icons.Trash2 size={17}/></button></div>:null)}
    {!items.some(t=>t.name.toLowerCase().includes(query.toLowerCase())&&(filter==='全部'||(filter==='已完成')===complete(t)))&&<small>还没有符合条件的记录</small>}</section></div></main>
`;
const bodies: Record<string, string> = {
  money,
  timer,
  photo,
  tasks,
  habit: tasks,
};
const colors: Record<string, string> = {
  蓝: "#395bf5",
  紫: "#8b48d6",
  绿: "#159769",
  橙: "#ef7835",
  粉: "#e95795",
  红: "#e3444a",
  青: "#009598",
  黄: "#d19d16",
  黑: "#181827",
};
export function local(prompt: string, old = "", kind = "") {
  const type =
    kind ||
    (/账|收支|消费|预算|财务|支出|expense|finance/i.test(prompt)
      ? "money"
      : /相册|作品集|摄影|画廊|照片|portfolio/i.test(prompt)
        ? "photo"
        : /时钟|计时|专注|番茄|倒计|timer|pomodoro/i.test(prompt)
          ? "timer"
          : /打卡|习惯|habit/i.test(prompt)
            ? "habit"
            : /清单|待办|计划|任务|todo|列表|阅读|购物|日程|备忘/i.test(prompt)
              ? "tasks"
              : "");
  const demo = demos.find((d) => d.id === type);
  if (!demo)
    throw Error(
      "本地模式可创建记账本、摄影集、专注时钟、任务清单和习惯打卡。其他想法请连接 GLM 或在代码页编辑。",
    );
  const title = prompt
    .match(
      /(?:名为|叫做|标题(?:改成|改为|是)|改名为|名字改为|取名为|叫)[「“"『 ]*([^」”"』，。！,、\n]{1,24})/,
    )?.[1]
    ?.trim();
  const color = Object.keys(colors).find(
    (s) => prompt.includes(s + "色") || prompt.includes(s + "调"),
  );
  const mins = prompt.match(/(\d+)\s*分钟/);
  const prev = old.match(/^const config = (.*);$/m);
  if (old && !prev)
    throw Error("已经手动编辑过代码，请连接 GLM 继续修改或直接编辑源代码。");
  const config = prev
    ? JSON.parse(prev[1])
    : {
        kind: type,
        title: demo.title,
        minutes: 25,
        budget: 3000,
        dark: false,
        color: demo.color,
        list:
          type === "habit"
            ? ["晨间拉伸", "喝八杯水", "睡前阅读"]
            : ["整理工作区", "规划本周任务", "阅读 20 分钟"],
      };
  const changes: string[] = [];
  if (!prev && type === "tasks" && /阅读|读书|购物/.test(prompt)) {
    config.title = prompt.includes("购物") ? "购物清单" : "阅读清单";
    config.list = [];
  }
  if (title) {
    config.title = title;
    changes.push("标题");
  }
  if (color) {
    config.color = colors[color];
    changes.push("主题色");
  }
  if (mins && type === "timer") {
    config.minutes = Math.min(180, Math.max(1, +mins[1]));
    changes.push("专注时长");
  }
  if (/暗色|夜间|深色|浅色|白天|明亮/.test(prompt)) {
    if (type === "photo" || type === "timer") {
      config.color = /暗色|夜间|深色/.test(prompt) ? "#422980" : "#f9b6c5";
    }
    config.dark = /暗色|夜间|深色/.test(prompt);
    changes.push("外观");
  }
  if (prev && !changes.length)
    throw Error(
      "本地模式支持「改为蓝色主题」「标题改为晨间计划」" +
        (type === "timer" ? "「改为 45 分钟」" : "「切换深色模式」") +
        "。更复杂的功能请连接 GLM。",
    );
  const header = "const config = " + JSON.stringify(config) + ";";
  const code = prev
    ? old.replace(prev[0], () => header)
    : header +
      "\nconst css = " +
      JSON.stringify(base) +
      ";\n" +
      'export default function App(){\n  const {dark,color}=config;\n  return <><style>{css}</style><div style={{"--bg":dark?"#121627":"#f3f5fa","--card":dark?"#22273a":"#fff","--ink":dark?"#f0f1ff":"#191d33","--accent":color,colorScheme:dark?"dark":"light"}}><Screen/></div></>\n}\nfunction Screen(){' +
      bodies[type] +
      "}\n";
  return {
    code,
    kind: type,
    name: config.title,
    summary: prev
      ? "已更新" + changes.join("、") + "，应用数据保持不变。"
      : "已从本地模板创建「" + config.title + "」，可以在预览中直接操作。",
  };
}
