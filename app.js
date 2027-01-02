{
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||!isFinite(n)?'—':n.toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
const pct=(n,d=1)=>n==null||!isFinite(n)?'—':(n>0?'+':'')+(n*100).toFixed(d)+'%';
const cls=n=>n>0?'up':n<0?'dn':'';
const pxd=p=>p<100?2:p<500?1:0;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const today=(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})();

/* ---------- 資料 ---------- */
let INDEX={stocks:[]};const CACHE={};
const nameMap=()=>Object.fromEntries(INDEX.stocks.map(s=>[s.code,s]));
let idxDone;const idxReady=new Promise(r=>idxDone=r);
async function loadIndex(){
 try{const r=await fetch('data/index.json?'+Date.now());if(!r.ok)throw 0;INDEX=await r.json();
  $('codes').innerHTML=INDEX.stocks.map(s=>`<option value="${esc(s.code)}">${esc(s.name)}</option>`).join('');
  $('srcNote').textContent=`最後更新 ${INDEX.updated}（每個交易日盤後自動更新），追蹤 ${INDEX.stocks.length} 檔。`;
  if(!INDEX.stocks.length)throw 0;
 }catch(e){$('srcNote').textContent='';$('loadErr').hidden=false;$('loadErr').textContent='資料還沒準備好：第一次自動更新大約需要 5 分鐘，請稍後重新整理。'}
 idxDone();
}
// 頁面開著時資料更新了（例如手機切回來）：重新載入，才不會一直顯示舊價格
document.addEventListener('visibilitychange',async()=>{if(document.hidden||!INDEX)return;try{const r=await fetch('data/index.json?'+Date.now());if(r.ok&&(await r.json()).updated!==INDEX.updated)location.reload()}catch(e){}});
async function getStock(code){
 if(CACHE[code])return CACHE[code];
 try{await idxReady;const r=await fetch('data/s/'+encodeURIComponent(code)+'.json?v='+encodeURIComponent(INDEX?.updated||Date.now()));if(!r.ok)return null;const s=await r.json();CACHE[code]=s;return s}catch(e){return null}
}
// 全市場選股（scripts/screen.py 盤後產生）：首頁排行、族群總分都從這裡挑
let SC=null,scLoad=null;
async function loadScreen(){if(SC)return SC;await idxReady;if(!scLoad)scLoad=fetch('data/screen.json?v='+encodeURIComponent(INDEX?.updated||Date.now())).then(r=>r.ok?r.json():null).catch(()=>null);SC=await scLoad;scLoad=null;
 if(SC&&SC.rows)SC.map=Object.fromEntries(SC.rows.map(r=>[r.c,r]));return SC}
const findCode=q=>{q=String(q||'').trim();if(!q)return null;if(nameMap()[q])return q;const r=INDEX.stocks.find(s=>s.name.includes(q));if(r)return r.code;const x=SC?.rows?.find(s=>s.n===q)||SC?.rows?.find(s=>s.n.includes(q));return x?x.c:q};
// 沒追蹤的股票：顯示全市場選股算出來的摘要
const SC_F=['本益比位置','成長動能','技術面','法人籌碼'];
function scBox(code){const x=SC?.map?.[code];if(!x)return'';const sv=v=>v==null?'<span class="gna">—</span>':`<b class="${cls(v)}">${v>0?'+':''}${v}</b>`;
 return`<div class="panel scbox"><div class="scbh"><b>${esc(x.n)} ${esc(x.c)}</b><small>${esc(x.i||'')}・${x.mk==='otc'?'上櫃':'上市'}・${esc((SC.date||'').replaceAll('-','/'))} 收盤</small></div>
 <div class="scbg"><div>收盤<b class="${cls(x.chp)}">${fmt(x.px,pxd(x.px))}</b></div><div>漲跌幅<b class="${cls(x.chp)}">${x.chp>0?'▲':x.chp<0?'▼':''}${fmt(Math.abs(x.chp),2)}%</b></div><div>全市場總分<b>${hex({score:x.sc,label:x.lb})} ${esc(x.lb)}</b></div>
 <div>本益比<b>${x.pe?fmt(x.pe,1)+' 倍':'—'}</b></div><div>殖利率<b>${x.yl!=null?fmt(x.yl,2)+'%':'—'}</b></div><div>月營收年增<b class="${cls(x.rm)}">${x.rm!=null?fmt(x.rm,1)+'%':'—'}</b></div><div>今年累計營收年增<b class="${cls(x.rc)}">${x.rc!=null?fmt(x.rc,1)+'%':'—'}</b></div><div>獲利動能<b class="${x.md?(x.md[1]?'up':'dn'):''}">${x.md?esc(x.md[0])+(x.md[2]!=null?' '+fmt(x.md[2]*100,1)+'%':''):'—'}</b></div><div>近四季 EPS<b>${x.e4?fmt(x.e4[0],2)+'<small>（前四季 '+fmt(x.e4[1],2)+'）</small>':'—'}</b></div></div>
 <div class="scbf">${SC_F.map((t,i)=>`<span>${t} ${sv(x.f[i])}</span>`).join('')}</div>
 <p class="note">這檔不在追蹤清單。上面是首頁全市場選股用證交所／櫃買／公開資訊觀測站資料算的總分（每項 −2～+2，少了需要推估 EPS 的「估值空間」），所以和追蹤股票在「買賣訊號」頁的分數可能不同。</p></div>`}
const notFound=code=>scBox(code)+`<div class="panel addbox"><span>${esc(code)} 還沒在追蹤清單裡（目前追蹤 ${INDEX.stocks.length} 檔）。</span><button class="pri" data-add="${esc(code)}">加入追蹤，幫我抓資料</button></div>`;

/* ---------- 指標 ---------- */
const sma=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((x,y)=>x+y,0)/n);
// RSI：Wilder 平滑（與一般看盤軟體相同）
function rsi(a,n=14){if(a.length<=n)return 50;let g=0,l=0;for(let i=1;i<=n;i++){const d=a[i]-a[i-1];d>0?g+=d:l-=d}g/=n;l/=n;
 for(let i=n+1;i<a.length;i++){const d=a[i]-a[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n}return l===0?100:100-100/(1+g/l)}
// KD(9,3,3)：RSV 用 9 日最高價與最低價；舊資料沒有高低價時退回用收盤價
function kd(P,n=9){const c=P.c,h=P.h&&P.h.length===c.length?P.h:c,lo_=P.l&&P.l.length===c.length?P.l:c;let k=50,d=50;
 for(let i=n-1;i<c.length;i++){const hi=Math.max(...h.slice(i-n+1,i+1)),lo=Math.min(...lo_.slice(i-n+1,i+1));const rsv=hi===lo?50:(c[i]-lo)/(hi-lo)*100;k=k*2/3+rsv/3;d=d*2/3+k/3}return[k,d]}

/* ---------- 年度實績與推估 ---------- */
function annual(s){
 if(!s.eps||!s.rev)return null;
 const q={};for(const [k,v] of s.eps){const y=+k.slice(0,4),qq=Math.ceil(+k.slice(5,7)/3);(q[y]||(q[y]={}))[qq]=v}
 const ev=s.eps.map(x=>x[1]),n=ev.length;
 const t4=n>=4?ev.slice(-4).reduce((a,b)=>a+b,0):null,p4=n>=8?ev.slice(-8,-4).reduce((a,b)=>a+b,0):null;
 const gE=p4>0&&t4!=null?clamp(t4/p4-1,-.2,.3)*.7:.03;
 const m={};for(const [k,v] of s.rev){const y=+k.slice(0,4);(m[y]||(m[y]={}))[+k.slice(5,7)]=v}
 const rv=s.rev.map(x=>x[1]),rn=rv.length;
 const r12=rn>=12?rv.slice(-12).reduce((a,b)=>a+b,0):null,p12=rn>=24?rv.slice(-24,-12).reduce((a,b)=>a+b,0):null;
 const gR=p12>0?clamp(r12/p12-1,-.2,.35)*.7:.03;
 const full=Object.keys(q).map(Number).filter(y=>Object.keys(q[y]).length===4&&m[y]&&Object.keys(m[y]).length===12).sort();
 if(!full.length)return null;
 const last=full[full.length-1],rows=[];
 for(const y of full.slice(-3))rows.push({y,est:false,eps:[1,2,3,4].reduce((a,i)=>a+q[y][i],0),rev:Object.values(m[y]).reduce((a,b)=>a+b,0)});
 // 下一年：已公布的季度／月份 + 其餘用去年同期 × 成長率
 const y1=last+1;let e1=0,r1=0;
 for(let i=1;i<=4;i++)e1+=q[y1]?.[i]??q[last][i]*(1+gE);
 for(let i=1;i<=12;i++)r1+=m[y1]?.[i]??m[last][i]*(1+gR);
 const kq=q[y1]?Object.keys(q[y1]).length:0,km=m[y1]?Object.keys(m[y1]).length:0;
 rows.push({y:y1,est:true,eps:e1,rev:r1,note:`含已公布 ${kq} 季 EPS、${km} 個月營收`});
 rows.push({y:y1+1,est:true,eps:e1*(1+gE),rev:r1*(1+gR)});
 rows.push({y:y1+2,est:true,eps:e1*(1+gE)**2,rev:r1*(1+gR)**2});
 return{rows,t4,gE,gR,fwd:rows.find(r=>r.y===new Date().getFullYear()+1)?.eps??e1*(1+gE)};
}

/* ---------- 個股研究 ---------- */
let cur=null,range=130;const trZ={n:null,end:0};
async function showStock(code){
 await loadScreen();code=findCode(code);if(!code)return;
 const s=await getStock(code);
 showAdd(s?null:code);if(s)$('scOut').innerHTML='';
 if(!s){const x=SC?.map?.[code];$('sName').innerHTML=esc(x?x.n+' '+code:code)+'<small>不在追蹤清單</small>';$('scOut').innerHTML=scBox(code);['sPx','sChg','sDate'].forEach(i=>$(i).textContent='');['fund','rev','tech','inst'].forEach(i=>$(i).innerHTML='');$('fcPanel').hidden=true;$('secBasic').hidden=true;cur=null;draw();drawK();return}
 if(cur!==s){trZ.n=null;trZ.end=0}cur=s;$('q').value=code;
 const c=s.price.c,n=c.length,last=c[n-1],prev=c[n-2],ch=last-prev;
 $('sName').innerHTML=esc(s.name)+'<small>'+esc(s.code)+'・'+esc(s.etf?'ETF':s.ind)+'</small>';
 $('sPx').textContent=fmt(last,pxd(last));$('sPx').className='big num '+cls(ch);
 $('sChg').innerHTML=`<span class="${cls(ch)}">${ch>0?'▲':ch<0?'▼':''} ${fmt(Math.abs(ch),2)}（${pct(ch/prev,2)}）</span>`;
 $('sDate').textContent='收盤日 '+s.price.d[n-1]+'・資料更新 '+(s.updated||'');
 const y=c.slice(-250),hi=Math.max(...y),lo=Math.min(...y),a=annual(s),p=s.per||{};
 const yld=s.etf?(s.etfDiv?s.etfDiv/last*100:null):p.yield;
 const f=[['本益比',p.pe?fmt(p.pe,1)+' 倍':'—'],['EPS（近四季）',a?.t4!=null?fmt(a.t4,2):'—'],['現金殖利率',yld?fmt(yld,2)+'%':'—'],['股價淨值比',p.pb?fmt(p.pb,2):'—'],['52 週高 / 低',fmt(hi,pxd(hi))+' / '+fmt(lo,pxd(lo))],['成交量',fmt(s.price.v[n-1])+' 張']];
 $('fund').innerHTML=f.map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join('');
 if(s.rev&&s.rev.length>=13){$('rev').innerHTML=revCombo(s.rev);
 }else $('rev').innerHTML='<p class="note">'+(s.etf?'ETF 沒有月營收資料。':'沒有月營收資料。')+'</p>';
 renderForecast(s);
 renderBasic(s);
 const m20=sma(c,20)[n-1],m60=sma(c,60)[n-1],r=rsi(c),[k,d]=kd(s.price);
 const t=[['收盤 vs MA20',(last>m20?'站上':'跌破')+'（'+fmt(m20,1)+'）',last>m20],['收盤 vs MA60',(last>m60?'站上':'跌破')+'（'+fmt(m60,1)+'）',last>m60],['均線排列',m20>m60?'多頭（MA20 > MA60）':'空頭（MA20 < MA60）',m20>m60],['RSI(14)',fmt(r,1)+(r>70?' 過熱':r<30?' 超賣':' 中性'),r<70],['KD(9)','K '+fmt(k,1)+' / D '+fmt(d,1),k>d],['近 20 日漲跌',pct(last/c[n-21]-1),last>c[n-21]]];
 $('tech').innerHTML=t.map(([a,b,g])=>`<div><span>${a}</span><b class="${g?'up':'dn'}">${b}</b></div>`).join('');
 const inst=s.inst||[];
 $('inst').innerHTML='<thead><tr><th>日期</th><th>外資</th><th>投信</th><th>自營商</th><th>合計</th></tr></thead><tbody>'+(inst.length?inst.slice().reverse().map(o=>{const sum=o.f+o.t+o.de;return`<tr><td>${esc(o.d.slice(5))}</td>${[o.f,o.t,o.de,sum].map(v=>`<td class="${cls(v)}">${fmt(v)}</td>`).join('')}</tr>`}).join(''):'<tr><td colspan="5">無資料</td></tr>')+'</tbody>';
 renderWatch();renderSTab();draw();drawK();
}
/* ---------- 個股研究分頁：量化追蹤、營運雷達、本益比位階、撐壓通道、盈餘、主力、資券、新聞、股利 ---------- */
const STABS=[['q','量化追蹤'],['radar','營運雷達'],['peb','本益比位階'],['ch','撐壓通道'],['rt','即時'],['k','K線'],['rev','營收'],['earn','盈餘'],['main','主力'],['mg','資券'],['news','新聞'],['div','股利']];
const SC3={b:'#2f8fe0',t:'#e0303f',c:'#f0a830'};
let stTab=(()=>{try{return localStorage.getItem('sb.stab')||'q'}catch(e){return'q'}})(),stSub={radar:'all',pebY:'y0',pebN:5};
// 通用小圖：堆疊長條（左軸）＋折線（左或右軸）＋色帶，滑鼠移上去顯示明細
function sChartCore(svg,o){const W=svg.clientWidth||700,H=svg.clientHeight||300;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 const n=o.x.length;if(!n){svg.innerHTML='';return}
 const hasR=(o.lines||[]).some(l=>l.r),L=44,R=W-(hasR?54:12),T=12,B=H-24,bw=(R-L)/n;
 const lv=[];(o.stacks||[]).length&&o.x.forEach((_,i)=>{let p=0,m=0;o.stacks.forEach(s=>{const v=s.v[i];if(v==null)return;if(s.grp){lv.push(v);return}v>=0?p+=v:m+=v});lv.push(p,m)});
 (o.lines||[]).filter(l=>!l.r).forEach(l=>l.v.forEach(v=>v!=null&&lv.push(v)));(o.bands||[]).forEach(b=>{lv.push(b.lo,b.hi)});
 const rv=[];(o.lines||[]).filter(l=>l.r).forEach(l=>l.v.forEach(v=>v!=null&&rv.push(v)));
 let lmin=o.yMin??Math.min(0,...lv),lmax=o.yMax??Math.max(...lv);if(o.bandsClip){lmin=Math.min(...lv);lmax=Math.max(...lv)}if(lmax===lmin)lmax=lmin+1;const lp=o.yMin!=null?0:(lmax-lmin)*.06;lmax+=o.yMax!=null?0:lp;
 let rmin=Math.min(...rv),rmax=Math.max(...rv);if(rmax===rmin){rmax+=1;rmin-=1}const rp=(rmax-rmin)*.08;rmin-=rp;rmax+=rp;
 const Y=v=>T+(B-T)*(1-(v-lmin)/(lmax-lmin)),YR=v=>T+(B-T)*(1-(v-rmin)/(rmax-rmin)),X=i=>L+bw*(i+.5);let g='';
 (o.bands||[]).forEach(b=>{const y0=Y(Math.min(b.hi,lmax)),y1=Y(Math.max(b.lo,lmin));if(y1>y0)g+=`<rect x="${L}" y="${y0}" width="${R-L}" height="${y1-y0}" fill="${b.c}" opacity="${b.op??.3}"/>`});
 for(let k=0;k<=4;k++){const v=lmin+(lmax-lmin)*k/4,y=Y(v);g+=`<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-dasharray="2 4"/><text x="${L-6}" y="${y+4}" font-size="11" fill="var(--mut)" text-anchor="end">${(o.fmtL||(v=>fmt(v,Math.abs(lmax)<10?1:0)))(v)}</text>`;
  if(hasR){const r=rmin+(rmax-rmin)*k/4;g+=`<text x="${R+6}" y="${y+4}" font-size="11" fill="var(--mut)">${(o.fmtR||(v=>fmt(v,r<100?1:0)))(r)}</text>`}}
 if(lmin<0&&lmax>0)g+=`<line x1="${L}" x2="${R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--mut)" opacity=".5"/>`;
 (o.refs||[]).forEach(r=>g+=`<line x1="${L}" x2="${R}" y1="${Y(r.v)}" y2="${Y(r.v)}" stroke="${r.c||'var(--ink)'}" stroke-dasharray="5 4" opacity=".5"/>`);
 const sw=Math.max(2,Math.min(26,bw*.62));
 o.x.forEach((_,i)=>{let p=0,m=0;(o.stacks||[]).forEach(s=>{const v=s.v[i];if(v==null||!v)return;const a=s.grp?0:v>=0?p:m,b=a+v;if(!s.grp)v>=0?p=b:m=b;const y0=Y(Math.max(a,b)),y1=Y(Math.min(a,b));
  g+=`<rect x="${X(i)-sw/2+(s.off||0)*sw}" y="${y0}" width="${s.w?sw*s.w:sw}" height="${Math.max(.5,y1-y0)}" rx="2" fill="${typeof s.c==='function'?s.c(v,i):s.c}"/>`})});
 (o.lines||[]).forEach(l=>{const f=l.r?YR:Y;let d='';l.v.forEach((v,i)=>{if(v==null)return;d+=(d?'L':'M')+X(i).toFixed(1)+','+f(v).toFixed(1)});if(l.fillTo){const b=o.lines[l.fillTo];let d2='';for(let i=n-1;i>=0;i--)if(b.v[i]!=null)d2+='L'+X(i).toFixed(1)+','+f(b.v[i]).toFixed(1);g+=`<path d="${d}${d2}Z" fill="${l.fill}" opacity=".18"/>`}
  g+=`<path d="${d}" fill="none" stroke="${l.c}" stroke-width="${l.w||2}" ${l.dash?'stroke-dasharray="5 4"':''} stroke-linejoin="round"/>`;if(l.dot){const i=l.v.length-1;g+=`<circle cx="${X(i)}" cy="${f(l.v[i])}" r="4" fill="var(--up)"/>`}});
 const step=Math.max(1,Math.ceil(n/6));for(let i=0;i<n;i+=step)g+=`<text x="${X(i)}" y="${H-6}" font-size="11" fill="var(--mut)" text-anchor="middle">${esc(o.xl?o.xl(o.x[i]):o.x[i])}</text>`;
 g+=`<line class="sgd" x1="0" x2="0" y1="${T}" y2="${B}" stroke="var(--mut)" stroke-dasharray="3 3" opacity="0"/><line class="sgh" x1="${L}" x2="${R}" y1="0" y2="0" stroke="var(--mut)" stroke-dasharray="3 3" opacity="0"/><g class="sgl" opacity="0"><rect x="0" y="-9" width="46" height="18" rx="4" fill="var(--ink)"/><text x="23" y="4" font-size="11" fill="var(--card)" text-anchor="middle"></text></g><rect class="sbr" x="0" y="${T}" width="0" height="${B-T}" fill="var(--b2)" opacity=".18"/>`;
 o.x.forEach((_,i)=>g+=`<rect class="shv" data-i="${i}" x="${L+bw*i}" y="${T}" width="${bw}" height="${B-T}" fill="transparent"/>`);
 svg.innerHTML=g;const gd=svg.querySelector('.sgd'),gh=svg.querySelector('.sgh'),gl=svg.querySelector('.sgl'),tip=o.tip&&$(o.tip);
 const show=i=>{gd.setAttribute('x1',X(i));gd.setAttribute('x2',X(i));gd.setAttribute('opacity',1);if(tip&&o.tipHtml)tip.innerHTML=o.tipHtml(i)};
 // 十字游標：水平線＋左軸數值
 svg._geo={L,R,T,B,bw,n,toV:y=>lmin+(1-(y-T)/(B-T))*(lmax-lmin),fl:o.fmtL||(v=>fmt(v,Math.abs(lmax)<10?1:0))};
 svg._hover=(px,py)=>{const i=clamp(Math.floor((px-L)/bw),0,n-1);show(i);if(py>=T&&py<=B){gh.setAttribute('y1',py);gh.setAttribute('y2',py);gh.setAttribute('opacity',1);gl.setAttribute('transform',`translate(${L-48},${py})`);gl.setAttribute('opacity',1);gl.querySelector('text').textContent=svg._geo.fl(svg._geo.toV(py))}else{gh.setAttribute('opacity',0);gl.setAttribute('opacity',0)}};
 if(tip&&o.tipHtml)tip.innerHTML=o.tipHtml(n-1)}
// 可縮放的通用圖：Ctrl／⌘＋滾輪或雙指縮放、拖曳平移、「框選」拉出區域放大、雙擊還原，游標是十字線
function sChart(svg,o){const N=o.x.length;svg._o=o;if(!svg._z||svg._z.N!==N||svg._z.key!==o.x[0]+'|'+o.x[N-1])svg._z={N,key:o.x[0]+'|'+o.x[N-1],a:0,b:N,box:false};
 const z=svg._z;z.a=clamp(Math.round(z.a),0,Math.max(0,N-2));z.b=clamp(Math.round(z.b),z.a+Math.min(2,N),N);
 const sl=v=>v.slice(z.a,z.b),o2={...o,x:sl(o.x),stacks:(o.stacks||[]).map(t=>({...t,v:sl(t.v),c:typeof t.c==='function'?(v,i)=>t.c(v,i+z.a):t.c})),lines:(o.lines||[]).map(l=>({...l,v:sl(l.v)})),tipHtml:o.tipHtml&&(i=>o.tipHtml(i+z.a))};
 sChartCore(svg,o2);
 // 工具列（只建一次）
 let tb=svg.nextElementSibling;if(!tb||!tb.classList.contains('sczt')){tb=document.createElement('div');tb.className='sczt';svg.after(tb)}
 const zoomed=z.a>0||z.b<N;tb.innerHTML=`<button data-zz="out" aria-label="縮小（看更長期間）">－</button><button data-zz="in" aria-label="放大">＋</button><button data-zz="box" class="${z.box?'on':''}" title="開啟後在圖上拖曳，框選要放大的區間">⬚ 框選</button>${zoomed?`<button data-zz="reset">重設</button><span class="note">顯示 ${z.b-z.a} / ${N}</span>`:''}`;
 tb.onclick=e=>{const b=e.target.closest('[data-zz]');if(!b)return;const k=b.dataset.zz,c=(z.a+z.b)/2,w=z.b-z.a;
  if(k==='box'){z.box=!z.box;svg.style.cursor=z.box?'crosshair':'';return sChart(svg,o)}
  if(k==='reset'){z.a=0;z.b=N}else{const nw=clamp(Math.round(w*(k==='in'?.67:1.5)),Math.min(5,N),N);z.a=Math.round(c-nw/2);z.b=z.a+nw;if(z.a<0){z.b-=z.a;z.a=0}if(z.b>N){z.a-=z.b-N;z.b=N}}sChart(svg,o)};
 if(svg._bound)return;svg._bound=1;svg.style.touchAction='pan-y';
 const P=new Map();let drag=null,pin=null;const loc=e=>{const r=svg.getBoundingClientRect(),vb=svg.viewBox.baseVal;return[(e.clientX-r.left)*vb.width/r.width,(e.clientY-r.top)*vb.height/r.height]};
 const idx=px=>{const g=svg._geo;return clamp(Math.floor((px-g.L)/g.bw),0,g.n-1)};
 const setWin=(a,b)=>{const z=svg._z,N=z.N,w=clamp(b-a,Math.min(5,N),N);a=clamp(Math.round(a),0,N-w);z.a=a;z.b=a+w;sChart(svg,svg._o)};
 svg.addEventListener('pointerdown',e=>{P.set(e.pointerId,loc(e));try{svg.setPointerCapture(e.pointerId)}catch(_){}const z=svg._z;
  if(P.size===2){const [p1,p2]=[...P.values()];pin={d0:Math.abs(p1[0]-p2[0])||1,a:z.a,b:z.b,c:(p1[0]+p2[0])/2};drag=null;return}
  const [x]=loc(e);drag={x0:x,a:z.a,b:z.b,i0:idx(x),moved:false}});
 svg.addEventListener('pointermove',e=>{const [x,y]=loc(e),z=svg._z,g=svg._geo;if(P.has(e.pointerId))P.set(e.pointerId,[x,y]);
  if(pin&&P.size===2){const [p1,p2]=[...P.values()],d=Math.abs(p1[0]-p2[0])||1,w=(pin.b-pin.a)*pin.d0/d,ci=pin.a+(pin.c-g.L)/(g.R-g.L)*(pin.b-pin.a);setWin(ci-w*(ci-pin.a)/(pin.b-pin.a),ci-w*(ci-pin.a)/(pin.b-pin.a)+w);return}
  if(drag&&P.size===1){if(Math.abs(x-drag.x0)>4)drag.moved=true;if(drag.moved){if(z.box){const x0=Math.min(drag.x0,x),x1=Math.max(drag.x0,x),br=svg.querySelector('.sbr');br.setAttribute('x',clamp(x0,g.L,g.R));br.setAttribute('width',clamp(x1,g.L,g.R)-clamp(x0,g.L,g.R));svg._hover(x,y);return}
   const sh=Math.round((drag.x0-x)/g.bw);setWin(drag.a+sh,drag.b+sh);return}}
  svg._hover&&svg._hover(x,y)});
 const end=e=>{const z=svg._z;if(drag&&drag.moved&&z.box&&P.size===1){const [x]=loc(e),i1=idx(x),lo=Math.min(drag.i0,i1),hi=Math.max(drag.i0,i1);if(hi-lo>=2){z.box=false;svg.style.cursor='';setWin(z.a+lo,z.a+hi+1)}else sChart(svg,svg._o)}
  P.delete(e.pointerId);if(P.size<2)pin=null;if(!P.size)drag=null};
 svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
 svg.addEventListener('pointerleave',()=>{if(P.size)return;['.sgh','.sgl'].forEach(c=>{const el=svg.querySelector(c);el&&el.setAttribute('opacity',0)})});
 svg.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const z=svg._z,g=svg._geo,[x]=loc(e),ci=z.a+(x-g.L)/(g.R-g.L)*(z.b-z.a),w=(z.b-z.a)*Math.exp(e.deltaY*.01);setWin(ci-w*(ci-z.a)/(z.b-z.a),ci-w*(ci-z.a)/(z.b-z.a)+w)},{passive:false});
 svg.addEventListener('dblclick',()=>setWin(0,svg._z.N))}

// 量化追蹤：把總分拆成基本面、技術面、籌碼面三段疊起來（三段加起來＝總分）
const F_GRP={'估值空間':'b','本益比位置':'b','成長動能':'b','券商目標價':'b','殖利率':'b','技術面':'t','法人籌碼':'c'};
function scoreAt(s,code,i){const P=s.price,d=P.d[i],sl={...s,price:{d:P.d.slice(0,i+1),o:P.o.slice(0,i+1),c:P.c.slice(0,i+1),h:P.h.slice(0,i+1),l:P.l.slice(0,i+1),v:P.v.slice(0,i+1)}};
 if(s.instD){const I=s.instD;let k=-1;I.d.forEach((x,j)=>{if(x<=d)k=j});const a=Math.max(0,k-9);sl.inst=[];for(let j=a;j<=k;j++)sl.inst.push({d:I.d[j],f:I.f[j],t:I.t[j],de:I.de[j]})}
 const R=sigCalc(sl,code),W=R.F.reduce((a,f)=>a+f[3],0),G={b:[0,0],t:[0,0],c:[0,0]};R.F.forEach(f=>{const k=F_GRP[f[0]]||'b';G[k][0]+=f[1]*f[3];G[k][1]+=f[3]});
 const sub=k=>G[k][1]?50+G[k][0]/G[k][1]*25:null,seg=k=>G[k][1]?G[k][1]/W*sub(k):0;
 return{d,c:P.c[i],score:R.score,sub:{b:sub('b'),t:sub('t'),c:sub('c')},seg:{b:seg('b'),t:seg('t'),c:seg('c')},w:{b:G.b[1]/W,t:G.t[1]/W,c:G.c[1]/W}}}
function renderQ(s){const el=$('stQ'),n=s.price.c.length,N=Math.min(20,n-60);if(N<1){el.innerHTML='<p class="note">股價資料不足。</p>';return}
 const D=[];for(let i=n-N;i<n;i++)D.push(scoreAt(s,s.code,i));const w=D.at(-1).w;
 el.innerHTML=`<div class="strow"><h3>總分走勢（近 ${N} 個交易日）</h3></div><p class="note">長條＝總分拆成三段疊起來：基本面 ×${w.b.toFixed(2)}＋技術面 ×${w.t.toFixed(2)}＋籌碼面 ×${w.c.toFixed(2)}（依各項權重），三段加起來就是當天總分；白線＝收盤價。滑鼠移上去看當天三個分面的原始分數。</p>
 <svg id="stQC" class="stc" role="img" aria-label="總分走勢圖"></svg><div class="stip" id="stQT"></div>
 <div class="mlg"><span><i style="background:${SC3.b}"></i>基本面</span><span><i style="background:${SC3.t}"></i>技術面</span><span><i style="background:${SC3.c}"></i>籌碼面</span><span><i class="ln"></i>收盤價</span></div>
 <h3 style="margin-top:18px">每日分數明細</h3><div class="scroll"><table class="sttbl"><thead><tr><th>日期</th><th>收盤價</th><th>總分</th><th>基本面</th><th>技術面</th><th>籌碼面</th></tr></thead><tbody>${D.slice().reverse().map(x=>`<tr><td>${esc(x.d)}</td><td class="num">${fmt(x.c,pxd(x.c))}</td><td>${hex({score:x.score,label:'總分'})}</td><td class="num" style="color:${SC3.b}">${fmt(x.sub.b)}</td><td class="num" style="color:${SC3.t}">${fmt(x.sub.t)}</td><td class="num" style="color:${SC3.c}">${fmt(x.sub.c)}</td></tr>`).join('')}</tbody></table></div>
 <p class="note">總分規則與「買賣訊號」、自選股相同（見小博士「網站說明：買賣訊號與總分」）；過去每一天都只用當天以前的股價與法人資料重算，基本面用目前的財報與營收。</p>`;
 sChart($('stQC'),{x:D.map(x=>x.d),xl:d=>d.slice(5).replace('-','/'),yMin:0,yMax:100,stacks:[{v:D.map(x=>x.seg.b),c:SC3.b},{v:D.map(x=>x.seg.t),c:SC3.t},{v:D.map(x=>x.seg.c),c:SC3.c}],lines:[{v:D.map(x=>x.c),c:'var(--ink)',r:1}],tip:'stQT',
  tipHtml:i=>{const x=D[i];return`<b>${esc(x.d)}</b>　總分 <b>${x.score}</b>　<span style="color:${SC3.b}">基本 ${fmt(x.sub.b)}</span>　<span style="color:${SC3.t}">技術 ${fmt(x.sub.t)}</span>　<span style="color:${SC3.c}">籌碼 ${x.sub.c==null?'—':fmt(x.sub.c)}</span>　收盤 ${fmt(x.c,pxd(x.c))}`}})}

// 營運雷達：庫存天數、研發費用、合約負債、ROE，各 0–3 分
const RAX=[['inv','庫存天數'],['rd','研發費用'],['cl','合約負債'],['roe','ROE']];
function radarData(s){const F=Object.fromEntries((s.fin||[]).map(f=>[f.d,f])),Bq=Object.fromEntries((s.bsq||[]).map(b=>[b.d,b]));
 const ds=[...new Set([...Object.keys(F),...Object.keys(Bq)])].sort(),py=d=>(+d.slice(0,4)-1)+d.slice(4);
 const raw=d=>{const f=F[d]||{},b=Bq[d]||{};return{inv:b.inv&&f.cogs?b.inv/Math.abs(f.cogs)*91:null,rd:f.rd!=null?Math.abs(f.rd):null,rdr:f.rd!=null&&f.rev?Math.abs(f.rd)/f.rev*100:null,cl:b.cl??null,roe:f.ni!=null&&b.eq?f.ni*4/b.eq*100:null}};
 const g=(a,b)=>a!=null&&b?a/b-1:null;
 return ds.map(d=>{const r=raw(d),p=raw(py(d)),sc={};
  const gi=g(r.inv,p.inv);sc.inv=r.inv==null||gi==null?null:gi<=-.15?3:gi<=-.05?2:gi<=.05?1:0;
  const gr=g(r.rd,p.rd);sc.rd=gr==null?null:gr>=.2?3:gr>=.1?2:gr>=0?1:0;
  const gc=g(r.cl,p.cl);sc.cl=r.cl==null||gc==null?null:gc>=.3?3:gc>=.1?2:gc>=0?1:0;
  sc.roe=r.roe==null?null:r.roe>=20?3:r.roe>=15?2:r.roe>=10?1:0;
  const v=Object.values(sc).filter(x=>x!=null);return{d,q:d.slice(0,4)+'/Q'+Math.ceil(+d.slice(5,7)/3),r,sc,tot:v.length?v.reduce((a,b)=>a+b,0):null}}).filter(x=>x.tot!=null)}
function radarSvg(A,B){const W=360,H=300,cx=W/2,cy=H/2+6,R=105,ang=k=>-Math.PI/2+k*Math.PI/2,pt=(k,v)=>[cx+R*v/3*Math.cos(ang(k)),cy+R*v/3*Math.sin(ang(k))];let g='';
 for(let lv=1;lv<=3;lv++)g+=`<polygon points="${RAX.map((_,k)=>pt(k,lv).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`;
 RAX.forEach(([,t],k)=>{const [x,y]=pt(k,3.55);g+=`<line x1="${cx}" y1="${cy}" x2="${pt(k,3)[0]}" y2="${pt(k,3)[1]}" stroke="var(--line)"/><text x="${x}" y="${y+5}" font-size="14" fill="var(--ink)" text-anchor="middle">${t}</text>`});
 [[A,'#2f8fe0'],[B,'#f0a830']].forEach(([S,c])=>{if(!S)return;g+=`<polygon points="${RAX.map(([k],i)=>pt(i,S.sc[k]??0).join(',')).join(' ')}" fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width="2.5"/>`});
 return`<svg viewBox="0 0 ${W} ${H}" class="radar" role="img" aria-label="營運雷達圖">${g}</svg>`}
const RAX_NOTE={inv:'庫存天數＝季底存貨 ÷ 當季營業成本 × 91 天；和去年同季比：縮短 15% 以上 3 分、縮短 5–15% 2 分、±5% 內 1 分、拉長 0 分（天數越短代表賣得越快）。',
 rd:'研發費用和去年同季比：成長 20% 以上 3 分、10–20% 2 分、0–10% 1 分、衰退 0 分（持續加碼研發代表看好未來）。',
 cl:'合約負債（客戶預付的訂金）和去年同季比：成長 30% 以上 3 分、10–30% 2 分、0–10% 1 分、減少 0 分（訂金增加代表訂單變多）。',
 roe:'ROE＝單季歸屬母公司淨利 × 4 ÷ 季底股東權益：20% 以上 3 分、15–20% 2 分、10–15% 1 分、10% 以下 0 分。'};
function renderRadar(s){const el=$('stRadar');if(s.etf){el.innerHTML='<p class="note">ETF 沒有財報，不適用營運雷達。</p>';return}
 const D=radarData(s);if(!D.length){el.innerHTML='<p class="note">財報資料還在累積中，下次自動更新後出現（需要存貨、研發費用、合約負債與股東權益）。</p>';return}
 const A=D.at(-2),B=D.at(-1),sub=stSub.radar,ax=RAX.find(a=>a[0]===sub);
 let body='';
 if(!ax){body=`<div class="mlg" style="justify-content:center">${A?`<span><i style="background:#2f8fe0"></i>${A.q}</span>`:''}<span><i style="background:#f0a830"></i>${B.q}</span></div>${radarSvg(A,B)}
  <p class="note" style="text-align:center">最新一季雷達總分 <b style="font-size:18px;color:var(--ink)">${B.tot}</b> / 12${A?`（上一季 ${A.tot}）`:''}</p>`}
 else{body=`<svg id="stRA" class="stc" role="img" aria-label="${ax[1]}走勢"></svg><div class="stip" id="stRAT"></div><p class="note">${RAX_NOTE[sub]}</p>`}
 el.innerHTML=`<div class="subtabs" id="stRSub"><button data-r="all" class="${!ax?'on':''}">雷達總分</button>${RAX.map(([k,t])=>`<button data-r="${k}" class="${sub===k?'on':''}">${t}</button>`).join('')}</div>
 <h3>營運雷達（本季 vs 上季）</h3>${body}
 <h3 style="margin-top:16px">各季四軸分數</h3><div class="scroll"><table class="sttbl"><thead><tr><th>年季</th>${RAX.map(([k,t])=>`<th title="${esc(RAX_NOTE[k])}">${t}</th>`).join('')}<th>雷達總分</th></tr></thead><tbody>${D.slice().reverse().map(x=>`<tr><td>${x.q}</td>${RAX.map(([k])=>`<td class="num">${x.sc[k]??'—'}</td>`).join('')}<td class="num"><b>${x.tot}</b></td></tr>`).join('')}</tbody></table></div>
 <p class="note">每軸 0–3 分，四軸加總為雷達總分（滿分 12）。「—」＝該季財報沒有這個項目或沒有去年同季可比較。滑鼠移到欄位名稱上可看評分規則。</p>`;
 $('stRSub').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;stSub.radar=b.dataset.r;renderRadar(s)};
 if(ax){const val=x=>sub==='inv'?x.r.inv:sub==='rd'?(x.r.rd!=null?x.r.rd/1e8:null):sub==='cl'?(x.r.cl!=null?x.r.cl/1e8:null):x.r.roe,unit=sub==='inv'?'天':sub==='roe'?'%':'億元';
  sChart($('stRA'),{x:D.map(x=>x.q),stacks:[{v:D.map(val),c:(v,i)=>['#c7cdd8','#7fb6ff','#2f8fe0','#1b4fb0'][D[i].sc[sub]??0]}],tip:'stRAT',tipHtml:i=>`<b>${D[i].q}</b>　${ax[1]} ${fmt(val(D[i]),1)} ${unit}　得分 <b>${D[i].sc[sub]??'—'}</b>${sub==='rd'&&D[i].r.rdr!=null?`　研發費用率 ${fmt(D[i].r.rdr,1)}%`:''}`})}}

// 預估本益比：每月月底收盤 ÷ 當時推估的今年（或明年）EPS
function fwdEps(s,ym){const Y=+ym.slice(0,4),cut=(y,m)=>{const t=new Date(y,m-1-2,1);return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')};
 const ce=cut(Y,+ym.slice(5)),cr=(()=>{const t=new Date(Y,+ym.slice(5)-2,1);return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')})();
 const a=annual({...s,eps:s.eps.filter(e=>e[0]<=ce),rev:s.rev.filter(r=>r[0]<=cr)});if(!a)return null;
 const est=a.rows.filter(r=>r.est),f=y=>{const r=a.rows.find(x=>x.y===y);if(r)return r.eps;const l=est.at(-1);return l?l.eps*(1+a.gE)**(y-l.y):null};return{y0:f(Y),y1:f(Y+1)}}
function renderPeb(s){const el=$('stPeb');if(s.etf||!s.eps||!s.rev){el.innerHTML='<p class="note">ETF 或沒有財報的股票不適用。</p>';return}
 const P=s.price,me={};P.d.forEach((d,i)=>me[d.slice(0,7)]=i);const months=Object.keys(me).sort().slice(-60);
 const R=months.map(m=>{const i=me[m],e=fwdEps(s,m);return{m,c:P.c[i],e0:e?.y0,e1:e?.y1,pe0:e&&e.y0>0?P.c[i]/e.y0:null,pe1:e&&e.y1>0?P.c[i]/e.y1:null}});
 const key=stSub.pebY==='y0'?'pe0':'pe1',W=R.slice(-stSub.pebN*12),vals=W.map(x=>x[key]).filter(v=>v!=null&&v>0&&v<200);
 if(vals.length<12){el.innerHTML='<p class="note">EPS 歷史資料還不夠，暫時無法計算預估本益比位階。</p>';return}
 const mu=vals.reduce((a,b)=>a+b,0)/vals.length,sd=Math.sqrt(vals.reduce((a,b)=>a+(b-mu)**2,0)/vals.length)||1,now=W.at(-1)[key],z=now!=null?(now-mu)/sd:null,lv=MZ.map(k=>mu+k*sd),zi=z!=null?zoneOf(z):2;
 el.innerHTML=`<div class="strow"><div class="tools" id="stPY"><button data-y="y0" class="${stSub.pebY==='y0'?'on':''}">今年</button><button data-y="y1" class="${stSub.pebY==='y1'?'on':''}">明年</button></div><div class="tools" id="stPN"><button data-n="3" class="${stSub.pebN===3?'on':''}">3 年</button><button data-n="5" class="${stSub.pebN===5?'on':''}">5 年</button></div>
 <span class="pos" style="color:${ZN[zi][1]};border-color:${ZN[zi][1]}">預估本益比位階：${z==null?'—':ZN[zi][0]+'・'+TZ[zi]+' '+(z>0?'+':'')+z.toFixed(2)}</span></div>
 <h3>本益比位階走勢圖（預估・${stSub.pebY==='y0'?'今年':'明年'}）</h3><svg id="stPC" class="stc" role="img" aria-label="預估本益比位階走勢圖"></svg><div class="stip" id="stPT"></div>
 <div class="mlg">${ZN.map((z,i)=>`<span><i style="background:${z[1]}"></i>${z[0]}・${TZ[i]}</span>`).join('')}<span><i class="ln"></i>預估本益比</span></div>
 <p class="note">五色帶＝近 ${stSub.pebN} 年（${vals.length} 個月）預估本益比的平均 ${mu.toFixed(2)} 倍 ±0.5／±1 個標準差（σ＝${sd.toFixed(2)}），和全站同一套標準、同一組顏色。預估本益比＝月底收盤價 ÷ 當時推估的${stSub.pebY==='y0'?'今年':'明年'} EPS。</p>
 <h3 style="margin-top:16px">預估 EPS vs 收盤價（近 24 個月）</h3><svg id="stPE" class="stc" role="img" aria-label="預估 EPS 與收盤價"></svg><div class="stip" id="stPET"></div>
 <div class="mlg"><span><i style="background:#2f8fe0"></i>預估今年 EPS</span><span><i style="background:#f0a830"></i>預估明年 EPS</span><span><i class="ln"></i>收盤價</span></div>
 <h3 style="margin-top:16px">預估本益比明細（${W.length} 個月）</h3><div class="scroll" style="max-height:420px"><table class="sttbl"><thead><tr><th>年月</th><th>預估今年本益比</th><th>預估明年本益比</th><th>預估今年 EPS</th><th>預估明年 EPS</th><th>收盤價</th></tr></thead><tbody>${W.slice().reverse().map(x=>`<tr><td>${x.m.replace('-','/')}</td><td class="num"><b>${fmt(x.pe0,2)}</b></td><td class="num">${fmt(x.pe1,2)}</td><td class="num">${fmt(x.e0,2)}</td><td class="num">${fmt(x.e1,2)}</td><td class="num">${fmt(x.c,2)}</td></tr>`).join('')}</tbody></table></div>
 <p class="note">網站拿不到法人預估 EPS，這裡用網站自己的推估：今年已公布的季 EPS、月營收用實際數字，其餘用去年同期 ×（1＋成長率）。每個月只用「當時已公布」的財報（季報晚 2 個月、月營收晚 1 個月）避免偷看未來。</p>`;
 const ed=[-Infinity,...lv,Infinity];
 sChart($('stPC'),{x:W.map(x=>x.m),xl:m=>m.replace('-','/'),bandsClip:1,bands:ZN.map((z,i)=>({lo:Math.max(ed[i],Math.min(...vals)-sd),hi:Math.min(ed[i+1],Math.max(...vals)+sd),c:z[1],op:.38})),refs:[{v:mu}],lines:[{v:W.map(x=>x[key]!=null&&x[key]>0&&x[key]<200?x[key]:null),c:'var(--ink)',w:2.5,dot:1}],fmtL:v=>v.toFixed(1),tip:'stPT',
  tipHtml:i=>{const x=W[i],v=x[key],zz=v!=null?(v-mu)/sd:null;return`<b>${x.m.replace('-','/')}</b>　預估本益比 <b>${fmt(v,2)}</b>　${zz==null?'':`<span style="color:${ZN[zoneOf(zz)][1]};font-weight:600">${ZN[zoneOf(zz)][0]} ${zz>0?'+':''}${zz.toFixed(2)}</span>`}　收盤 ${fmt(x.c,2)}`}});
 const E=R.slice(-24);sChart($('stPE'),{x:E.map(x=>x.m),xl:m=>m.replace('-','/'),stacks:[{v:E.map(x=>x.e0),c:'#2f8fe0',w:.48,off:0,grp:1},{v:E.map(x=>x.e1),c:'#f0a830',w:.48,off:.52,grp:1}],lines:[{v:E.map(x=>x.c),c:'var(--ink)',r:1}],fmtL:v=>v.toFixed(1),tip:'stPET',tipHtml:i=>`<b>${E[i].m.replace('-','/')}</b>　<span style="color:#2f8fe0">今年 EPS ${fmt(E[i].e0,2)}</span>　<span style="color:#f0a830">明年 EPS ${fmt(E[i].e1,2)}</span>　收盤 ${fmt(E[i].c,2)}`});
 $('stPY').onclick=e=>{const b=e.target.closest('[data-y]');if(b){stSub.pebY=b.dataset.y;renderPeb(s)}};$('stPN').onclick=e=>{const b=e.target.closest('[data-n]');if(b){stSub.pebN=+b.dataset.n;renderPeb(s)}}}

// 撐壓通道：壓力＝近 10 日最高價、支撐＝近 10 日最低價
function renderCh(s){const el=$('stCh'),P=s.price,n=P.c.length,N=Math.min(20,n-15),K=10;
 const D=[];for(let i=n-N;i<n;i++){let hi=-Infinity,lo=Infinity;for(let j=i-K+1;j<=i;j++){hi=Math.max(hi,P.h[j]);lo=Math.min(lo,P.l[j])}D.push({d:P.d[i],c:P.c[i],hi,lo,pos:hi>lo?(P.c[i]-lo)/(hi-lo):.5,mid:(hi+lo)/2})}
 const x=D.at(-1),m5=D.at(-6)||D[0],sl=(x.mid-m5.mid)/m5.mid,dir=sl>.005?['通道上行','↑','var(--up)']:sl<-.005?['通道下行','↓','var(--dn)']:['通道持平','→','var(--mut)'],pz=x.pos;
 el.innerHTML=`<div class="strow"><h3>撐壓通道 <small class="q">近 ${N} 個交易日</small></h3><span class="pos" style="color:${dir[2]};border-color:${dir[2]}">${dir[0]} ${pz.toFixed(2)} ${dir[1]}</span></div>
 <svg id="stCC" class="stc" role="img" aria-label="撐壓通道圖"></svg><div class="stip" id="stCT"></div>
 <div class="mlg"><span><i class="ln"></i>收盤</span><span><i style="background:#1f9a5c"></i>壓力</span><span><i style="background:#e0303f"></i>支撐</span></div>
 <div class="stat3"><div><span>壓力</span><b style="color:#1f9a5c">${fmt(x.hi,2)}</b></div><div><span>支撐</span><b style="color:#e0303f">${fmt(x.lo,2)}</b></div><div><span>通道位置</span><b>${Math.round(pz*100)}%</b><i class="chbar"><i style="left:${clamp(pz*100,0,100)}%"></i></i></div></div>
 <p class="note">壓力＝近 ${K} 個交易日最高價、支撐＝近 ${K} 個交易日最低價；通道位置 0%＝貼近支撐、100%＝貼近壓力；通道中線（壓力與支撐的平均）近 5 日上升 0.5% 以上算上行、下跌 0.5% 以上算下行。${x.d.slice(5).replace('-','/')} 收盤 ${fmt(x.c,2)} 位於通道${pz>.67?'上段':pz<.33?'下段':'中段'}。</p>
 <h3 style="margin-top:16px">撐壓明細</h3><div class="scroll"><table class="sttbl"><thead><tr><th>日期</th><th>收盤價</th><th>壓力</th><th>支撐</th><th>通道位置</th></tr></thead><tbody>${D.slice().reverse().map(r=>`<tr><td>${r.d.slice(5).replace('-','/')}</td><td class="num"><b>${fmt(r.c,2)}</b></td><td class="num" style="color:#1f9a5c">${fmt(r.hi,2)}</td><td class="num" style="color:#e0303f">${fmt(r.lo,2)}</td><td class="num">${Math.round(r.pos*100)}%</td></tr>`).join('')}</tbody></table></div>`;
 sChart($('stCC'),{x:D.map(r=>r.d),xl:d=>d.slice(5).replace('-','/'),bandsClip:1,yMin:Math.min(...D.map(r=>r.lo))*.995,yMax:Math.max(...D.map(r=>r.hi))*1.005,lines:[{v:D.map(r=>r.hi),c:'#1f9a5c',dash:1,fillTo:1,fill:'#2f8fe0'},{v:D.map(r=>r.lo),c:'#e0303f',dash:1},{v:D.map(r=>r.c),c:'var(--ink)',w:2.5,dot:1}],fmtL:v=>fmt(v,v<100?1:0),tip:'stCT',
  tipHtml:i=>`<b>${D[i].d}</b>　收盤 <b>${fmt(D[i].c,2)}</b>　<span style="color:#1f9a5c">壓力 ${fmt(D[i].hi,2)}</span>　<span style="color:#e0303f">支撐 ${fmt(D[i].lo,2)}</span>　位置 ${Math.round(D[i].pos*100)}%`})}

// 盈餘：每季 EPS 與三率
function renderEarn(s){const el=$('stEarn');if(s.etf||!s.eps){el.innerHTML='<p class="note">ETF 沒有 EPS。</p>';return}
 const E=s.eps.slice(-20),M=Object.fromEntries(s.eps),qn=d=>d.slice(0,4)+'/Q'+Math.ceil(+d.slice(5,7)/3),py=d=>(+d.slice(0,4)-1)+d.slice(4),a=annual(s),F=(s.fin||[]).slice(-12);
 el.innerHTML=`<h3>每季 EPS（近 ${E.length} 季）</h3><svg id="stEC" class="stc" role="img" aria-label="每季 EPS"></svg><div class="stip" id="stET"></div>
 <div class="mlg"><span><i style="background:var(--up)"></i>較去年同季成長</span><span><i style="background:var(--dn)"></i>較去年同季衰退</span><span><i style="background:#9aa3b5"></i>無比較</span></div>
 ${a?`<h3 style="margin-top:16px">年度 EPS（實際＋推估）</h3><div class="eyrs">${a.rows.map(r=>`<div class="${r.est?'est':''}"><span>${r.y}${r.est?' 推估':''}</span><b>${fmt(r.eps,2)}</b></div>`).join('')}</div>`:''}
 ${F.length?`<h3 style="margin-top:16px">獲利能力（單季）</h3><div class="scroll"><table class="sttbl"><thead><tr><th>年季</th><th>營收（億）</th><th>毛利率</th><th>營益率</th><th>淨利率</th><th>EPS</th></tr></thead><tbody>${F.slice().reverse().map(f=>`<tr><td>${qn(f.d)}</td><td class="num">${fmt(f.rev/1e8,1)}</td><td class="num">${f.rev&&f.gp!=null?fmt(f.gp/f.rev*100,1)+'%':'—'}</td><td class="num">${f.rev&&f.oi!=null?fmt(f.oi/f.rev*100,1)+'%':'—'}</td><td class="num">${f.rev&&f.ni!=null?fmt(f.ni/f.rev*100,1)+'%':'—'}</td><td class="num">${fmt(M[f.d],2)}</td></tr>`).join('')}</tbody></table></div>`:''}
 <p class="note">EPS 為單季、來自財報；年度推估規則見小博士。</p>`;
 sChart($('stEC'),{x:E.map(e=>e[0]),xl:qn,stacks:[{v:E.map(e=>e[1]),c:(v,i)=>{const p=M[py(E[i][0])];return p==null?'#9aa3b5':v>=p?'var(--up)':'var(--dn)'}}],fmtL:v=>v.toFixed(1),tip:'stET',
  tipHtml:i=>{const p=M[py(E[i][0])];return`<b>${qn(E[i][0])}</b>　EPS <b>${fmt(E[i][1],2)}</b>　去年同季 ${fmt(p,2)}${p&&p>0?`（${pct(E[i][1]/p-1)}）`:''}`}})}

// 主力：千張大戶持股比例走勢＋三大法人累計買賣超
function renderMain(s){const el=$('stMain'),H=s.hold,I=s.instD,sum=k=>{if(!I)return null;const n=I.d.length;return I.f.slice(n-k).reduce((a,b)=>a+b,0)+I.t.slice(n-k).reduce((a,b)=>a+b,0)+I.de.slice(n-k).reduce((a,b)=>a+b,0)};
 const hk=H&&H.d.length?H.d.length-1:-1;
 el.innerHTML=`<p class="note">網站拿不到券商分點資料（需付費），這裡用「千張大戶持股比例」（集保結算所，每週）和「三大法人買賣超」觀察大戶動向。</p>
 <div class="stat3">${[[5,'近 5 日'],[20,'近 20 日'],[60,'近 60 日']].map(([k,t])=>{const v=sum(k);return`<div><span>三大法人 ${t}</span><b class="${cls(v)}">${v==null?'—':(v>0?'+':'')+fmt(v)} 張</b></div>`}).join('')}</div>
 ${hk>=0?`<h3 style="margin-top:14px">千張大戶 vs 散戶持股比例（近 ${Math.min(52,H.d.length)} 週）</h3><div class="stat3"><div><span>千張大戶</span><b>${fmt(H.big[hk],2)}%</b><small class="${cls(H.big[hk]-H.big[hk-1])}">${hk?'較前週 '+(H.big[hk]-H.big[hk-1]>0?'+':'')+fmt(H.big[hk]-H.big[hk-1],2)+' 個百分點':''}</small></div><div><span>100 張以下散戶</span><b>${fmt(H.small[hk],2)}%</b><small class="${cls(H.small[hk-1]-H.small[hk])}">${hk?'較前週 '+((H.small[hk]-H.small[hk-1]>0?'+':'')+fmt(H.small[hk]-H.small[hk-1],2)+' 個百分點'):''}</small></div><div><span>資料週</span><b>${esc(H.d[hk])}</b></div></div>
 <svg id="stMH" class="stc" role="img" aria-label="大戶散戶持股比例"></svg><div class="stip" id="stMHT"></div><div class="mlg"><span><i style="background:#e0303f"></i>千張大戶（左軸）</span><span><i style="background:#2f8fe0"></i>散戶（右軸）</span></div><p class="note">大戶比例上升、散戶比例下降，通常代表籌碼往大戶集中。</p>`:'<p class="note">集保持股資料還在累積中。</p>'}`;
 if(hk>=0){const k0=Math.max(0,H.d.length-52),d=H.d.slice(k0);sChart($('stMH'),{x:d,xl:x=>x.slice(2,7).replace('-','/'),bandsClip:1,yMin:Math.min(...H.big.slice(k0))-.5,yMax:Math.max(...H.big.slice(k0))+.5,lines:[{v:H.big.slice(k0),c:'#e0303f',w:2.5},{v:H.small.slice(k0),c:'#2f8fe0',r:1}],fmtL:v=>v.toFixed(1),fmtR:v=>v.toFixed(1),tip:'stMHT',tipHtml:i=>`<b>${d[i]}</b>　千張大戶 <b>${fmt(H.big[k0+i],2)}%</b>　散戶 ${fmt(H.small[k0+i],2)}%`})}}

// 資券：融資、融券餘額
function renderMg(s){const el=$('stMg'),M=s.mg;if(!M||!M.d.length){el.innerHTML='<p class="note">融資融券資料下次自動更新後出現。</p>';return}
 const n=M.d.length,k0=Math.max(0,n-60),d=M.d.slice(k0),pm={};s.price.d.forEach((x,i)=>pm[x]=s.price.c[i]);const r=i=>M.mb[i]?M.sb[i]/M.mb[i]*100:null,L=n-1,ch=(a,k)=>a[L]-a[Math.max(0,L-k)];
 el.innerHTML=`<div class="stat3"><div><span>融資餘額</span><b>${fmt(M.mb[L])} 張</b><small class="${cls(ch(M.mb,1))}">較前日 ${ch(M.mb,1)>0?'+':''}${fmt(ch(M.mb,1))}　近 20 日 ${ch(M.mb,20)>0?'+':''}${fmt(ch(M.mb,20))}</small></div><div><span>融券餘額</span><b>${fmt(M.sb[L])} 張</b><small class="${cls(ch(M.sb,1))}">較前日 ${ch(M.sb,1)>0?'+':''}${fmt(ch(M.sb,1))}　近 20 日 ${ch(M.sb,20)>0?'+':''}${fmt(ch(M.sb,20))}</small></div><div><span>券資比</span><b>${fmt(r(L),2)}%</b><small>融券餘額 ÷ 融資餘額</small></div></div>
 <h3 style="margin-top:12px">融資融券餘額（近 ${d.length} 個交易日）</h3><svg id="stMgC" class="stc" role="img" aria-label="融資融券餘額"></svg><div class="stip" id="stMgT"></div>
 <div class="mlg"><span><i style="background:#f0a830"></i>融資餘額（左軸）</span><span><i style="background:#2f8fe0"></i>融券餘額（右軸）</span></div>
 <div class="scroll" style="margin-top:12px"><table class="sttbl"><thead><tr><th>日期</th><th>收盤價</th><th>融資餘額</th><th>融資增減</th><th>融券餘額</th><th>融券增減</th><th>券資比</th></tr></thead><tbody>${Array.from({length:Math.min(20,n)},(_,j)=>L-j).map(i=>`<tr><td>${M.d[i].slice(5).replace('-','/')}</td><td class="num">${fmt(pm[M.d[i]],2)}</td><td class="num">${fmt(M.mb[i])}</td><td class="num ${cls(i?M.mb[i]-M.mb[i-1]:0)}">${i?fmt(M.mb[i]-M.mb[i-1]):'—'}</td><td class="num">${fmt(M.sb[i])}</td><td class="num ${cls(i?M.sb[i]-M.sb[i-1]:0)}">${i?fmt(M.sb[i]-M.sb[i-1]):'—'}</td><td class="num">${fmt(r(i),2)}%</td></tr>`).join('')}</tbody></table></div>
 <p class="note">單位：張。融資增加代表散戶借錢買進變多；融券增加代表放空變多。資料來源：FinMind（證交所／櫃買中心信用交易）。</p>`;
 sChart($('stMgC'),{x:d,xl:x=>x.slice(5).replace('-','/'),stacks:[{v:M.mb.slice(k0),c:'#f0a830'}],lines:[{v:M.sb.slice(k0),c:'#2f8fe0',r:1,w:2.5}],tip:'stMgT',tipHtml:i=>`<b>${d[i]}</b>　融資 ${fmt(M.mb[k0+i])} 張　融券 ${fmt(M.sb[k0+i])} 張　券資比 ${fmt(r(k0+i),2)}%`})}

function renderNews(s){const el=$('stNews'),N=s.news||[];
 el.innerHTML=N.length?`<ul class="newsl">${N.map(x=>`<li><a href="${esc(/^https?:/.test(x.u)?x.u:'#')}" target="_blank" rel="noopener">${esc(x.t)}</a><small>${esc(x.d.replace('T',' '))}${x.src?'・'+esc(x.src):''}</small></li>`).join('')}</ul><p class="note">近幾天與這檔股票相關的新聞標題（FinMind 新聞資料，每天更新一次），點標題開啟原文。</p>`:'<p class="note">目前沒有新聞資料，下次自動更新後出現。</p>'}

function renderDiv(s){const el=$('stDiv'),D=(s.divh||[]).slice(-12),last=s.price.c.at(-1);
 if(!D.length){el.innerHTML=`<p class="note">${s.etf&&s.etfDiv?`近一年配息合計 ${fmt(s.etfDiv,3)} 元。`:''}歷年股利資料下次自動更新後出現。</p>`;return}
 el.innerHTML=`<h3>歷年股利</h3><svg id="stDC" class="stc" role="img" aria-label="歷年現金股利"></svg><div class="stip" id="stDT"></div>
 <div class="mlg"><span><i style="background:#f0a830"></i>現金股利（元）</span><span><i style="background:#2f8fe0"></i>股票股利（元）</span></div>
 <div class="scroll" style="margin-top:12px"><table class="sttbl"><thead><tr><th>股利所屬</th><th>現金股利</th><th>股票股利</th><th>除權息日</th><th>發放日</th><th>以現價算殖利率</th></tr></thead><tbody>${D.slice().reverse().map(x=>`<tr><td>${esc(x.y)}</td><td class="num"><b>${fmt(x.cash,2)}</b></td><td class="num">${x.stock?fmt(x.stock,2):'—'}</td><td>${esc(x.ex||'—')}</td><td>${esc(x.pay||'—')}</td><td class="num">${last?fmt(x.cash/last*100,2)+'%':'—'}</td></tr>`).join('')}</tbody></table></div>
 <p class="note">資料來源：FinMind 股利政策（公開資訊觀測站）。季配息公司每一季列一筆。</p>`;
 sChart($('stDC'),{x:D.map(x=>x.y),stacks:[{v:D.map(x=>x.cash),c:'#f0a830'},{v:D.map(x=>x.stock),c:'#2f8fe0'}],fmtL:v=>v.toFixed(1),tip:'stDT',tipHtml:i=>`<b>${esc(D[i].y)}</b>　現金 ${fmt(D[i].cash,2)} 元　股票 ${fmt(D[i].stock,2)} 元　除息 ${esc(D[i].ex||'—')}`})}

function renderRt(s){const c=encodeURIComponent(s.code);$('stRtLinks').innerHTML=`<span class="note">免費資料沒有盤中即時報價，這裡顯示最近一個交易日盤後資料。看即時報價：</span><a class="btnl" href="https://mis.twse.com.tw/stock/fibest.jsp?stock=${c}" target="_blank" rel="noopener">證交所即時</a><a class="btnl" href="https://tw.stock.yahoo.com/quote/${c}" target="_blank" rel="noopener">Yahoo 股市</a>`}

const ST_R={q:renderQ,radar:renderRadar,peb:renderPeb,ch:renderCh,rt:renderRt,earn:renderEarn,main:renderMain,mg:renderMg,news:renderNews,div:renderDiv};
function renderSTab(){document.querySelectorAll('#sTabs [data-st]').forEach(b=>b.classList.toggle('on',b.dataset.st===stTab));
 document.querySelectorAll('[data-stp]').forEach(p=>p.hidden=p.dataset.stp!==stTab);
 if(!cur)return;const f=ST_R[stTab];if(f){try{f(cur)}catch(e){console.error(e);const p=document.querySelector(`[data-stp="${stTab}"] .stbody`);if(p)p.innerHTML='<p class="note">這個分頁的資料暫時無法顯示。</p>'}}
 if(stTab==='rt')draw();if(stTab==='k')drawK()}
$('sTabs').onclick=e=>{const b=e.target.closest('[data-st]');if(!b)return;stTab=b.dataset.st;try{localStorage.setItem('sb.stab',stTab)}catch(e){}renderSTab()};
let stW=0;new ResizeObserver(es=>{const w=Math.round(es[0].contentRect.width);if(w===stW||!w)return;stW=w;if(cur&&$('sTabs').closest('section').classList.contains('on')&&!['rt','k','rev'].includes(stTab))renderSTab()}).observe($('sTabs'));
/* 月營收：柱狀＝每月營收；線＝單月年增率、累計年增率（今年 1 月起累計 ÷ 去年同期 − 1） */
function revCombo(rev){
 const map=Object.fromEntries(rev),l=rev.slice(-12),pk=k=>(+k.slice(0,4)-1)+k.slice(4);
 const rows=l.map(([k,v])=>{const y=k.slice(0,4),m=+k.slice(5),py=map[pk(k)];let a=0,b=0,ok=true;
  for(let i=1;i<=m;i++){const kk=y+'-'+String(i).padStart(2,'0'),c=map[kk],p=map[pk(kk)];if(c==null||p==null){ok=false;break}a+=c;b+=p}
  return{k,m,v,yoy:py?v/py-1:null,cum:ok&&b>0?a/b-1:null}});
 // 上半部：年增率曲線；下半部：營收柱狀，兩區分開
 const W=600,H=300,L=48,R=W-12,PT=22,PB=118,BT=150,B=H-24,n=rows.length,bw=(R-L)/n,X=i=>L+bw*(i+.5);
 const vmax=Math.max(...rows.map(r=>r.v))*1.12,Yv=v=>B-(B-BT)*v/vmax;
 const ps=rows.flatMap(r=>[r.yoy,r.cum]).filter(x=>x!=null);let pmin=Math.min(0,...ps),pmax=Math.max(0,...ps);const pp=(pmax-pmin)*.12||.1;pmin-=pp;pmax+=pp;
 const Yp=p=>PB-(PB-PT)*(p-pmin)/(pmax-pmin);
 const line=(f,col)=>{let d='';rows.forEach((r,i)=>{const p=r[f];if(p==null)return;d+=(d?'L':'M')+X(i).toFixed(1)+','+Yp(p).toFixed(1)});
  return`<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>`+rows.map((r,i)=>r[f]==null?'':`<circle cx="${X(i)}" cy="${Yp(r[f])}" r="3.2" fill="var(--card)" stroke="${col}" stroke-width="2"><title>${r.k} ${f==='yoy'?'單月年增率':'累計年增率'} ${pct(r[f])}</title></circle>`).join('')};
 let g=`<text x="${R}" y="12" font-size="12" fill="var(--mut)" text-anchor="end">年增率（%）</text><text x="${R}" y="${BT-8}" font-size="12" fill="var(--mut)" text-anchor="end">月營收（億元）</text>`;
 for(let t=0;t<=2;t++){const p=pmin+(pmax-pmin)*t/2,y=Yp(p);g+=`<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L-6}" y="${y+4}" font-size="11" fill="var(--mut)" text-anchor="end">${(p*100).toFixed(0)}%</text>`}
 for(let t=0;t<=2;t++){const v=vmax*t/2,y=Yv(v);g+=`<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L-6}" y="${y+4}" font-size="11" fill="var(--mut)" text-anchor="end">${fmt(v,v&&v<10?1:0)}</text>`}
 const z=Yp(0),bars=rows.map((r,i)=>`<rect x="${X(i)-bw*.32}" y="${Yv(r.v)}" width="${bw*.64}" height="${B-Yv(r.v)}" rx="3" fill="var(--blue2)" opacity=".8"><title>${r.k} 營收 ${fmt(r.v,1)} 億</title></rect><text x="${X(i)}" y="${H-6}" font-size="11" fill="var(--mut)" text-anchor="middle">${r.m}月</text>`).join('');
 const zl=`<line x1="${L}" x2="${R}" y1="${z}" y2="${z}" stroke="var(--mut)" stroke-dasharray="3 3" opacity=".7"/>`;
 const last=rows[n-1];
 return`<div class="revlg"><span><i class="ln" style="background:#f0a400"></i>單月年增率</span><span><i class="ln" style="background:#8b5cf6"></i>累計年增率</span><span><i style="background:var(--blue2)"></i>月營收</span></div>
 <svg viewBox="0 0 ${W} ${H}" class="revsvg" role="img" aria-label="近 12 個月營收與年增率">${g}${bars}${zl}${line('yoy','#f0a400')}${line('cum','#8b5cf6')}</svg>
 <div class="revnow">${esc(last.k)}：營收 <b>${fmt(last.v,1)}</b> 億・單月年增 <b class="${cls(last.yoy)}">${pct(last.yoy)}</b>・累計年增 <b class="${cls(last.cum)}">${pct(last.cum)}</b></div>`;
}
/* 基本資料／基本概況／財務資訊（證交所開放資料＋FinMind 財報） */
function renderBasic(s){
 const box=$('secBasic');if(!s||s.etf){box.hidden=true;return}box.hidden=false;
 const b=s.basic||{},bs=s.bs||{},fin=s.fin||[],f=fin.at(-1)||{},eps=s.eps||[],last=s.price.c.at(-1),p=s.per||{};
 const qn=d=>d?`${d.slice(0,4)}Q${Math.ceil(+d.slice(5,7)/3)}`:'';
 const q=qn(f.d||eps.at(-1)?.[0]),qb=qn(bs.d?.slice(0,7));
 const shares=b.shares||(bs.cap?bs.cap/10:null),eps1=eps.at(-1)?.[1],eps4=eps.length>=4?eps.slice(-4).reduce((a,x)=>a+x[1],0):null;
 const bvps=bs.eq&&shares?bs.eq/shares:null,ni4=fin.length>=4&&fin.slice(-4).every(x=>x.ni!=null)?fin.slice(-4).reduce((a,x)=>a+x.ni,0):null;
 const r=(x,y)=>x!=null&&y?x/y:null,P=x=>x==null||!isFinite(x)?'—':(x*100).toFixed(2)+'%',yrs=b.listed?Math.floor((Date.now()-new Date(b.listed.slice(0,4)+'-'+b.listed.slice(4,6)+'-'+b.listed.slice(6,8)))/31557600000):null;
 const row=(k,v,sub)=>`<div><span>${k}</span><b>${v}${sub?`<small>${sub}</small>`:''}</b></div>`;
 $('bq1').textContent=b.listed?'證交所':'';$('bq2').textContent=q?`（${q}）`:'';$('bq3').textContent=q?`（${q}，單季）`:'';
 $('bBasic').innerHTML=row('產業',esc(s.ind||'—'))+row('股本',b.capital?fmt(b.capital/1e8,1)+' 億':bs.cap?fmt(bs.cap/1e8,1)+' 億':'—')+row('市值',shares?fmt(last*shares/1e8,1)+' 億':'—','以最新收盤價計算')+row('掛牌年數',yrs!=null?yrs+' 年':'—',b.listed?`${b.listed.slice(0,4)}/${b.listed.slice(4,6)}/${b.listed.slice(6,8)} 上市`:'')+row('董事長',esc(b.chair||'—'))+row('成立日期',b.founded?`${b.founded.slice(0,4)}/${b.founded.slice(4,6)}/${b.founded.slice(6,8)}`:'—');
 $('bOver').innerHTML=row('每股淨值',bvps?fmt(bvps,2)+' 元':'—',qb?`${qb} 歸屬母公司權益 ÷ 股數`:'')+row('股價淨值比',bvps?fmt(last/bvps,2)+' 倍':'—','最新收盤價 ÷ 每股淨值')+row('EPS（單季）',eps1!=null?fmt(eps1,2)+' 元':'—',q)+row('EPS（近四季）',eps4!=null?fmt(eps4,2)+' 元':'—','最近四季加總')+row('本益比',eps4>0?fmt(last/eps4,2)+' 倍':'—','最新收盤價 ÷ 近四季 EPS')+row('現金殖利率',p.yield!=null?fmt(p.yield,2)+'%':'—','證交所：近一年現金股利 ÷ 股價');
 $('bFin').innerHTML=row('ROE（單季）',P(r(f.ni,bs.eq)),'單季淨利 ÷ 母公司權益')+row('ROE（近四季）',P(r(ni4,bs.eq)),'近四季淨利 ÷ 母公司權益')+row('ROA（單季）',P(r(f.ni,bs.assets)),'單季淨利 ÷ 總資產')+row('毛利率',P(r(f.gp,f.rev)))+row('營益率',P(r(f.oi,f.rev)))+row('淨利率',P(r(f.ni,f.rev)));
 $('bNote').textContent=(!s.fin||!s.bs?'部分財報欄位會在下一次自動更新後出現。':'')+'資料來源：證交所開放資料（上市日期、股本、股數、董事長）、FinMind 財報（損益表、資產負債表、EPS）與證交所本益比／殖利率。單季數字未年化；金融股沒有毛利、營業利益，顯示「—」。證交所開放資料沒有「經營項目」，所以這裡改列董事長與成立日期。';
}
/* 月營收推估：今年已公布的月份用實際值，其餘月份 = 去年同月 × (1 + 成長率)，保留季節性 */
function revForecast(s){
 if(s.etf||!s.rev||s.rev.length<24)return null;
 const act={};for(const [k,v] of s.rev)act[k]=v;
 const rv=s.rev.map(x=>x[1]),r12=rv.slice(-12).reduce((a,b)=>a+b,0),p12=rv.slice(-24,-12).reduce((a,b)=>a+b,0);
 const g=p12>0?clamp(r12/p12-1,-.2,.35)*.7:.03,Y=+s.rev.at(-1)[0].slice(0,4),key=(y,m)=>y+'-'+String(m).padStart(2,'0');
 // 每月成長率：今年各月實際年增率與整體成長率 g 的差距，明年保留一半、後年保留四分之一（逐步回到 g）
 const val={},est={},dev={};
 for(let m=1;m<=12;m++){const a=act[key(Y,m)],b=act[key(Y-1,m)];dev[m]=a!=null&&b>0?clamp(a/b-1,-.5,1)-g:0}
 const gm=(y,m)=>y<=Y?g:g+dev[m]*(y===Y+1?.5:.25);
 for(let y=Y-1;y<=Y+2;y++)for(let m=1;m<=12;m++){const k=key(y,m);
  if(act[k]!=null&&y>=Y-1){val[k]=act[k];est[k]=false}
  else{const pv=val[key(y-1,m)];if(pv==null)continue;val[k]=pv*(1+gm(y,m));est[k]=true}}
 const years=[Y,Y+1,Y+2];
 if(years.some(y=>[...Array(12)].some((_,i)=>val[key(y,i+1)]==null)))return null;
 const tot=y=>[...Array(12)].reduce((a,_,i)=>a+(val[key(y,i+1)]??0),0);
 return{g,years,val,est,key,tot,known:[...Array(12)].filter((_,i)=>!est[key(Y,i+1)]).length,prev:tot(Y-1)};
}
function renderForecast(s){
 const f=revForecast(s),P=$('fcPanel');if(!f){P.hidden=true;return}P.hidden=false;
 const {years:[y0,y1,y2],val,est,key,tot}=f;
 $('fcLg').innerHTML=`<span><i style="background:var(--blue2)"></i>${y0} 實際</span><span><i style="background:repeating-linear-gradient(135deg,var(--blue2) 0 3px,color-mix(in srgb,var(--blue2) 45%,transparent) 3px 6px)"></i>${y0} 推估</span><span><i style="background:#f0a400"></i>${y1}E</span><span><i style="background:#8b5cf6"></i>${y2}E</span>`;
 // 上方：各年度每月的年增率（當月 ÷ 前一年同月 − 1）
 {const yo=(y,m)=>{const a=val[key(y,m)],b=val[key(y-1,m)];return a!=null&&b>0?a/b-1:null};
  const W=600,H=150,T=16,B=H-8,X=i=>W*(i+.5)/12,sty=['','5 4','2 4'];
  const ps=[y0,y1,y2].flatMap(y=>[...Array(12)].map((_,i)=>yo(y,i+1))).filter(x=>x!=null);let lo=Math.min(0,...ps),hi=Math.max(0,...ps);const pd=(hi-lo)*.15||.1;lo-=pd;hi+=pd;
  const Y=p=>B-(B-T)*(p-lo)/(hi-lo);
  let g=`<text x="${W}" y="10" font-size="12" fill="var(--mut)" text-anchor="end">月年增率（%）</text>`;
  for(let t=0;t<=2;t++){const p=lo+(hi-lo)*t/2,y=Y(p);g+=`<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="2" y="${y-3}" font-size="11" fill="var(--mut)">${(p*100).toFixed(0)}%</text>`}
  g+=`<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--mut)" stroke-dasharray="3 3" opacity=".7"/>`;
  const C=['var(--blue2)','#f0a400','#8b5cf6'];
  [y0,y1,y2].forEach((y,j)=>{let sol='',das='',pts='';let pv=null;
   for(let m=1;m<=12;m++){const p=yo(y,m);if(p==null){pv=null;continue}const e=est[key(y,m)],xy=X(m-1).toFixed(1)+','+Y(p).toFixed(1);
    if(pv){const seg=`M${pv.xy}L${xy}`;if(e||pv.e)das+=seg;else sol+=seg}pv={xy,e};
    pts+=`<circle cx="${X(m-1)}" cy="${Y(p)}" r="3" fill="${e?'var(--card)':C[j]}" stroke="${C[j]}" stroke-width="2"><title>${y}${j?'E':''} 年 ${m} 月 年增率 ${pct(p)}${e?'（推估）':'（實際）'}</title></circle>`}
   g+=`<path d="${sol}" fill="none" stroke="${C[j]}" stroke-width="2.4"/><path d="${das}" fill="none" stroke="${C[j]}" stroke-width="2.2" stroke-dasharray="6 4"/>`+pts});
  $('fcLine').innerHTML=`<svg viewBox="0 0 ${W} ${H}" class="revsvg" role="img" aria-label="各年度每月年增率">${g}</svg><div class="fclg"><span><i class="ln" style="background:${C[0]}"></i>${y0}</span><span><i class="ln" style="background:${C[1]}"></i>${y1}E</span><span><i class="ln" style="background:${C[2]}"></i>${y2}E</span><span>實線＝已公布　虛線＝推估</span></div>`}
 const mx=Math.max(...[y0,y1,y2].flatMap(y=>[...Array(12)].map((_,i)=>val[key(y,i+1)])));
 $('fc').innerHTML=[...Array(12)].map((_,i)=>{const m=i+1;return`<div><div class="g">${[y0,y1,y2].map((y,j)=>{const k=key(y,m),v=val[k],e=est[k];return`<i class="y${j}${e?' e':''}" style="height:${v/mx*100}%" title="${y} 年 ${m} 月${e?'（推估）':'（實際）'}：${fmt(v,1)} 億"></i>`}).join('')}</div>${m}月</div>`}).join('');
 const t=[y0,y1,y2].map(tot);
 $('fcSum').innerHTML=[y0,y1,y2].map((y,j)=>{const pv=j?t[j-1]:f.prev,yy=pv>0?t[j]/pv-1:null;return`<div><span>${y}${j?'E':''} 全年</span><b class="num">${fmt(t[j])}</b><span class="${cls(yy)}">${pct(yy)}</span></div>`}).join('');
 const L=s.rev.at(-1)[0],r12=s.rev.slice(-12).reduce((a,x)=>a+x[1],0),p12=s.rev.slice(-24,-12).reduce((a,x)=>a+x[1],0);
 $('fcNote').innerHTML=`<b>資料來源</b>：FinMind 的「台股月營收」資料（TaiwanStockMonthRevenue，原始資料來自公開資訊觀測站），每天自動更新；目前最新一筆是 ${esc(L)}。<br>
 <b>計算邏輯</b><br>
 1. 成長率：近 12 個月營收合計 ${fmt(r12)} 億 ÷ 前 12 個月合計 ${fmt(p12)} 億 − 1 = ${pct(p12>0?r12/p12-1:null)}，限制在 −20% 到 +35% 之間，再打七折保守估計，得到 <b>${pct(f.g)}</b>。<br>
 2. ${y0} 年已公布的 ${f.known} 個月直接用實際值（實心柱）；還沒公布的月份 = ${y0-1} 年同月營收 × (1 + ${pct(f.g)})（斜線柱）。<br>
 3. ${y1} 年每個月 = ${y0} 年同月 × (1 + 該月成長率)。該月成長率 = ${pct(f.g)} ＋（${y0} 年該月實際年增率 − ${pct(f.g)}）× 50%；${y2} 年用 ${y1} 年同月推算，差距只保留 25%。意思是今年哪個月特別強或弱，會延續一部分，再逐年回到整體成長率。用「同月」相乘，所以淡旺季形狀會保留。<br>
 <b>限制</b>：這是用過去成長率外推的簡單模型，不是法人或公司財測，不會反映新產品、景氣反轉或匯率變化，越後面的年份誤差越大，只能當參考。`;
}
const svg=$('chart');
// 走勢分段：用「轉折點」切段（價格從高點回落或從低點反彈超過門檻才算轉折），每段漲幅 > +5% 為上升、< −5% 為下跌、其餘持平
function segsOf(c,thr){const n=c.length;if(n<3)return[];const piv=[0];let dir=0,ext=0;
 for(let i=1;i<n;i++){
  if(dir>=0&&c[i]>c[ext]){if(dir===0&&c[i]/c[0]-1<thr){}else{dir=1}ext=i}
  if(dir<=0&&c[i]<c[ext]){if(dir===0&&1-c[i]/c[0]<thr){}else{dir=-1}ext=i}
  if(dir===1&&c[i]<c[ext]*(1-thr)){piv.push(ext);dir=-1;ext=i}
  else if(dir===-1&&c[i]>c[ext]*(1+thr)){piv.push(ext);dir=1;ext=i}
  else if(dir===0&&i===n-1){}
 }
 if(piv.at(-1)!==n-1)piv.push(n-1);
 const raw=[];for(let k=0;k<piv.length-1;k++){const a=piv[k],b=piv[k+1];if(b<=a)continue;const ch=c[b]/c[a]-1;raw.push({a,b,ch,dir:ch>.05?1:ch<-.05?-1:0})}
 const out=[];for(const r of raw){const l=out.at(-1);if(l&&l.dir===r.dir){l.b=r.b;l.ch=c[l.b]/c[l.a]-1}else out.push({...r})}
 return out}
function trendOf(c){const n=c.length;let sx=0,sy=0,sxx=0,sxy=0;for(let i=0;i<n;i++){sx+=i;sy+=c[i];sxx+=i*i;sxy+=i*c[i]}
 const b=(n*sxy-sx*sy)/(n*sxx-sx*sx||1),a=(sy-b*sx)/n,f0=a,f1=a+b*(n-1),my=sy/n;let ss=0,sr=0;for(let i=0;i<n;i++){ss+=(c[i]-my)**2;sr+=(c[i]-a-b*i)**2}
 const chg=f0>0?f1/f0-1:0,r2=ss?1-sr/ss:0;return{f0,f1,chg,r2,dir:chg>.05?1:chg<-.05?-1:0}}
function draw(){
 const W=svg.clientWidth||600,H=svg.clientHeight||340;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 if(!cur){svg.innerHTML='';$('nowBox').hidden=true;$('trendTag').textContent='';$('trendNote').textContent='';return}
 const P=cur.price,len=P.c.length;trZ.n=clamp(Math.round(trZ.n??range),10,len);trZ.end=clamp(Math.round(trZ.end||0),0,len-trZ.n);const n=trZ.n,s0=len-trZ.end-n,c=P.c.slice(s0,s0+n),v=P.v.slice(s0,s0+n),ds=P.d.slice(s0,s0+n);
 const a20=sma(P.c,20).slice(s0,s0+n),a60=sma(P.c,60).slice(s0,s0+n);
 const all=c.concat($('ma20').checked?a20.filter(x=>x):[],$('ma60').checked?a60.filter(x=>x):[]);
 const mx=Math.max(...all),mn=Math.min(...all),pad=(mx-mn)*.08||1;
 const L=8,R=W-56,T=10,PH=H*.72,VT=H*.78,VH=H-VT-18;
 const X=i=>L+(R-L)*i/(n-1),Y=p=>T+(PH-T)*(1-(p-mn+pad)/(mx-mn+2*pad));
 const path=a=>a.map((p,i)=>p==null?'':(a[i-1]==null?'M':'L')+X(i).toFixed(1)+','+Y(p).toFixed(1)).join('');
 // 趨勢判斷：對這段期間的收盤價做線性回歸，看回歸線從頭到尾的漲跌幅
 const tr=trendOf(c),tcol=tr.dir>0?'var(--up)':tr.dir<0?'var(--dn)':'var(--mut)';
 const thr={22:.04,66:.06,130:.08,250:.1}[range]||.08,sg=segsOf(c,thr),cur0=sg.at(-1);
 const sc=d=>d>0?'var(--up)':d<0?'var(--dn)':'var(--mut)',sn=d=>d>0?'上升':d<0?'下跌':'持平';
 const bands=sg.map(q=>{const x0=X(q.a),x1=X(q.b),w=x1-x0;return`<rect x="${x0}" y="${T}" width="${Math.max(1,w)}" height="${PH-T}" fill="${sc(q.dir)}" opacity=".08"><title>${esc(ds[q.a])} ～ ${esc(ds[q.b])}：${sn(q.dir)} ${pct(q.ch)}</title></rect>`+
  (w>84?`<text x="${x0+w/2}" y="${PH-6}" font-size="12" font-weight="700" fill="${sc(q.dir)}" text-anchor="middle">${q.dir>0?'▲':q.dir<0?'▼':'▬'}${sn(q.dir)} ${pct(q.ch,0)}</text>`:'')+
  `<line x1="${x1}" x2="${x1}" y1="${T}" y2="${PH}" stroke="${sc(q.dir)}" opacity=".25"/>`}).join('');
 const boxTxt=cur0?`目前走勢：${sn(cur0.dir)}`:'',boxSub=cur0?`${esc(ds[cur0.a].slice(5))} 起 ${pct(cur0.ch)}`:'';
 const nb=$('nowBox');if(cur0){nb.hidden=false;nb.className='nowbox '+(cur0.dir>0?'t-up':cur0.dir<0?'t-dn':'t-flat');nb.innerHTML=`<span class="nl">目前走勢</span><b>${cur0.dir>0?'▲':cur0.dir<0?'▼':'▬'} ${sn(cur0.dir)}</b><span class="ns">${esc(ds[cur0.a])} 起 ${pct(cur0.ch)}</span>`}else nb.hidden=true;
 const trendSvg=`<line x1="${X(0)}" y1="${Y(tr.f0)}" x2="${X(n-1)}" y2="${Y(tr.f1)}" stroke="${tcol}" stroke-width="2.5" stroke-dasharray="8 5" opacity=".9"/>`;
 const rl={22:'近 1 個月',66:'近 3 個月',130:'近 6 個月',250:'近 1 年'}[range]||'這段期間';
 $('trendTag').className='trendtag '+(tr.dir>0?'t-up':tr.dir<0?'t-dn':'t-flat');$('trendTag').textContent='整段：'+(tr.dir>0?'▲ 上升趨勢':tr.dir<0?'▼ 下跌趨勢':'▬ 持平趨勢')+(tr.dir&&tr.r2<.3?'（不明顯）':'');
 $('trendNote').innerHTML=`${rl}趨勢線（虛線）從 ${fmt(tr.f0,pxd(tr.f0))} 到 ${fmt(tr.f1,pxd(tr.f1))}，變動 <b class="${cls(tr.chg)}">${pct(tr.chg)}</b>，貼合度 R² ${tr.r2.toFixed(2)}。判斷規則：對${rl}的每日收盤價畫一條最貼近的直線（線性回歸），直線漲幅超過 +5% 為上升、跌幅超過 −5% 為下跌、介於兩者之間為持平；R² 低於 0.3 代表價格來回震盪、趨勢不明顯。<br>底色區間：價格從高點回落、或從低點反彈超過 ${(thr*100).toFixed(0)}%，就視為一次轉折，切成一段；每段漲幅超過 +5% 標紅色「上升」、跌幅超過 −5% 標綠色「下跌」，其餘灰色「持平」。右上角「目前走勢」是最後一段，也就是目前的走勢。切換上方 1月／3月／6月／1年 會重新判斷。`;
 const vm=Math.max(...v),bw=Math.max(1,(R-L)/n*.7),col=c[n-1]>=c[0]?'var(--up)':'var(--dn)';
 let g='';for(let k=0;k<=4;k++){const p=mn-pad+(mx-mn+2*pad)*k/4,y=Y(p);g+=`<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${R+6}" y="${y+4}" font-size="12" fill="var(--mut)">${fmt(p,p<100?1:0)}</text>`}
 const xs=[0,Math.floor(n/2),n-1].map(i=>`<text x="${Math.min(Math.max(X(i),L+20),R-20)}" y="${H-3}" font-size="12" fill="var(--mut)" text-anchor="middle">${esc(ds[i].slice(5))}</text>`).join('');
 const bars=v.map((x,i)=>`<rect x="${X(i)-bw/2}" y="${VT+VH*(1-x/vm)}" width="${bw}" height="${VH*x/vm}" fill="${i&&c[i]<c[i-1]?'var(--dn)':'var(--up)'}" opacity=".45"/>`).join('');
 svg.innerHTML=`<defs><linearGradient id="gf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`+bands+g+bars+`<path d="${path(c)}L${X(n-1)},${PH}L${X(0)},${PH}Z" fill="url(#gf)"/><path d="${path(c)}" fill="none" stroke="${col}" stroke-width="2"/>`+
 ($('ma20').checked?`<path d="${path(a20)}" fill="none" stroke="#f0a400" stroke-width="1.5"/>`:'')+($('ma60').checked?`<path d="${path(a60)}" fill="none" stroke="var(--blue2)" stroke-width="1.5"/>`:'')+trendSvg+xs+`<line id="cx" y1="${T}" y2="${H-18}" stroke="var(--mut)" stroke-dasharray="3 3" opacity="0"/>`;
 rangeZoom(svg,{get:()=>({n:trZ.n,end:trZ.end,len,L,R,def:Math.min(range,len)}),set:(nn,e)=>{trZ.n=nn;trZ.end=e;draw()}});
 svg.onpointermove=e=>{const r=svg.getBoundingClientRect(),i=Math.round((e.clientX-r.left-L)/(R-L)*(n-1));if(i<0||i>=n)return;const cx=svg.querySelector('#cx');cx.setAttribute('x1',X(i));cx.setAttribute('x2',X(i));cx.setAttribute('opacity',1);
  $('tip').innerHTML=`${esc(ds[i])}　收盤 <b>${fmt(c[i],2)}</b>　量 ${fmt(v[i])} 張`+(a20[i]?`　<span style="color:#f0a400">MA20 ${fmt(a20[i],1)}</span>`:'')+(a60[i]?`　<span style="color:var(--blue2)">MA60 ${fmt(a60[i],1)}</span>`:'')};
}
/* ---------- 技術分析：日／週／月 K 線 ---------- */
// 日 K 資料；舊資料沒有開盤價時用前一天收盤價代替
function dailyBars(P){const n=P.c.length,c=P.c,o=P.o&&P.o.length===n?P.o:c.map((x,i)=>i?c[i-1]:x),h=P.h&&P.h.length===n?P.h:c,l=P.l&&P.l.length===n?P.l:c;
 return P.d.map((d,i)=>({d,d2:d,o:o[i],h:Math.max(h[i],o[i],c[i]),l:Math.min(l[i],o[i],c[i]),c:c[i],v:P.v[i]}))}
function groupBars(B,key){const out=[];for(const b of B){const k=key(b.d),g=out.at(-1);
 if(g&&g.k===k){g.h=Math.max(g.h,b.h);g.l=Math.min(g.l,b.l);g.c=b.c;g.v+=b.v;g.d2=b.d}else out.push({...b,k})}return out}
const weekKey=d=>{const t=new Date(d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()-(t.getUTCDay()+6)%7);return t.toISOString().slice(0,10)};
function kdSeries(B,n=9){let k=50,d=50;return B.map((b,i)=>{if(i<n-1)return null;let hi=-Infinity,lo=Infinity;for(let j=i-n+1;j<=i;j++){hi=Math.max(hi,B[j].h);lo=Math.min(lo,B[j].l)}
 const rsv=hi===lo?50:(b.c-lo)/(hi-lo)*100;k=k*2/3+rsv/3;d=d*2/3+k/3;return[k,d]})}
const MA_COL=['#f0a400','#c2185b','var(--blue2)','#14a3b8'],INST_COL={f:'#2f6bff',t:'#f08c00',de:'#8e44ad'},INST_NM={f:'外資',t:'投信',de:'自營商'};
const HOLD_COL={big:'#c2185b',small:'#00897b'};
const kFmt=p=>fmt(p,p<100?2:p<1000?1:0);
function kChart(svg,B,o){
 const W=svg.clientWidth||600,H=svg.clientHeight||300;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 if(!B||B.length<2){svg.innerHTML=`<text x="${W/2}" y="${H/2}" text-anchor="middle" font-size="13" fill="var(--mut)">資料不足</text>`;return}
 const st=o.st,L=6,R=W-54;st.n=clamp(Math.round(st.n),Math.min(10,B.length),B.length);st.end=clamp(Math.round(st.end),0,B.length-st.n);
 const n=st.n,s0=B.length-st.end-n,b=B.slice(s0,s0+n);
 const ma=o.mas.map(m=>sma(B.map(x=>x.c),m).slice(s0,s0+n));
 const kd=o.panes.includes('kd')?kdSeries(B).slice(s0,s0+n):null;
 const inst=o.inst?b.map(x=>o.inst[x.d]||null):null,hv={big:o.big?.slice(s0,s0+n),small:o.small?.slice(s0,s0+n)};
 // 版面：K 線佔主要高度，其餘副圖平均分配
 const narrow=W<520,sub=o.panes.length,axisH=18,gap=10,labH=16,subH=sub?Math.min(sub>3?90:110,(H-axisH)*(sub>3?.12:.17)):0;
 const kTop=narrow?52:36,kBot=H-axisH-sub*(subH+gap);
 const pane=o.panes.map((t,j)=>({t,top:kBot+gap+j*(subH+gap)+labH,bot:kBot+gap+(j+1)*(subH+gap)-gap+0}));
 const step=(R-L)/n,X=i=>L+step*(i+.5),bw=Math.max(1,Math.min(14,step*.68));
 const vis=b.flatMap(x=>[x.h,x.l]).concat(...ma.map(a=>a.filter(v=>v!=null)));
 const mx=Math.max(...vis),mn=Math.min(...vis),pad=(mx-mn)*.06||1,Y=p=>kTop+(kBot-kTop)*(1-(p-mn+pad)/(mx-mn+2*pad));
 const col=x=>x.c>x.o?'var(--up)':x.c<x.o?'var(--dn)':'var(--mut)';
 let g='';
 for(let k=0;k<=4;k++){const p=mn-pad+(mx-mn+2*pad)*k/4,y=Y(p);g+=`<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${R+5}" y="${y+4}" font-size="11" fill="var(--mut)">${kFmt(p)}</text>`}
 // 均線
 const path=(a,Yf)=>a.map((p,i)=>p==null?'':(a[i-1]==null?'M':'L')+X(i).toFixed(1)+','+Yf(p).toFixed(1)).join('');
 ma.forEach((a,j)=>g+=`<path d="${path(a,Y)}" fill="none" stroke="${MA_COL[j]}" stroke-width="1.3"/>`);
 // K 棒
 for(let i=0;i<n;i++){const x=b[i],c=col(x),X0=X(i),yo=Y(x.o),yc=Y(x.c),top=Math.min(yo,yc),h=Math.max(1,Math.abs(yo-yc));
  g+=`<line x1="${X0}" x2="${X0}" y1="${Y(x.h)}" y2="${Y(x.l)}" stroke="${c}" stroke-width="1"/><rect x="${X0-bw/2}" y="${top}" width="${bw}" height="${h}" fill="${c}"/>`}
 // 區間最高／最低
 let hiI=0,loI=0;b.forEach((x,i)=>{if(x.h>b[hiI].h)hiI=i;if(x.l<b[loI].l)loI=i});
 const mark=(i,p,dy)=>{const right=X(i)<(L+R)/2;return`<text x="${X(i)+(right?6:-6)}" y="${Y(p)+dy}" font-size="11" fill="var(--mut)" text-anchor="${right?'start':'end'}">${right?'← ':''}${kFmt(p)}${right?'':' →'}</text>`};
 g+=mark(hiI,b[hiI].h,4)+mark(loI,b[loI].l,8);
 // 副圖
 for(const P of pane){const ph=P.bot-P.top;g+=`<line x1="${L}" x2="${R}" y1="${P.bot}" y2="${P.bot}" stroke="var(--line)"/><line x1="${L}" x2="${R}" y1="${P.top-labH}" y2="${P.top-labH}" stroke="var(--line)"/>`;
  if(P.t==='vol'){const vm=Math.max(...b.map(x=>x.v))||1;g+=`<text x="${R+5}" y="${P.top+8}" font-size="11" fill="var(--mut)">${fmt(vm)}</text>`;
   b.forEach((x,i)=>g+=`<rect x="${X(i)-bw/2}" y="${P.bot-ph*x.v/vm}" width="${bw}" height="${ph*x.v/vm}" fill="${col(x)}" opacity=".7"/>`)}
  if(P.t==='kd'){const Yk=v=>P.top+ph*(1-v/100);[20,50,80].forEach(v=>g+=`<line x1="${L}" x2="${R}" y1="${Yk(v)}" y2="${Yk(v)}" stroke="var(--line)" ${v!==50?'stroke-dasharray="3 3"':''}/><text x="${R+5}" y="${Yk(v)+4}" font-size="11" fill="var(--mut)">${v}</text>`);
   g+=`<path d="${path(kd.map(x=>x&&x[0]),Yk)}" fill="none" stroke="#f0a400" stroke-width="1.4"/><path d="${path(kd.map(x=>x&&x[1]),Yk)}" fill="none" stroke="var(--blue2)" stroke-width="1.4"/>`}
  if(P.t==='inst'){if(!inst.some(x=>x)){g+=`<text x="${(L+R)/2}" y="${P.top+ph/2}" text-anchor="middle" font-size="12" fill="var(--mut)">法人逐日資料下次盤後更新後出現</text>`;continue}
   let im=1;inst.forEach(x=>{if(!x)return;let p=0,q=0;for(const k of['f','t','de'])x[k]>0?p+=x[k]:q-=x[k];im=Math.max(im,p,q)});
   const mid=P.top+ph/2,sc=ph/2/im;g+=`<line x1="${L}" x2="${R}" y1="${mid}" y2="${mid}" stroke="var(--mut)" opacity=".5"/><text x="${R+5}" y="${P.top+8}" font-size="11" fill="var(--mut)">+${fmt(im)}</text><text x="${R+5}" y="${P.bot}" font-size="11" fill="var(--mut)">−${fmt(im)}</text>`;
   inst.forEach((x,i)=>{if(!x)return;let up=mid,dn=mid;for(const k of['f','t','de']){const v=x[k]||0,h=Math.abs(v)*sc;if(!h)continue;
    if(v>0){up-=h;g+=`<rect x="${X(i)-bw/2}" y="${up}" width="${bw}" height="${h}" fill="${INST_COL[k]}"/>`}else{g+=`<rect x="${X(i)-bw/2}" y="${dn}" width="${bw}" height="${h}" fill="${INST_COL[k]}"/>`;dn+=h}}})}
  if(P.t==='big'||P.t==='small'){const a=hv[P.t],vals=(a||[]).filter(x=>x).map(x=>x[0]);
   if(!vals.length){g+=`<text x="${(L+R)/2}" y="${P.top+ph/2+4}" text-anchor="middle" font-size="12" fill="var(--mut)">${a&&o.big.some(x=>x)?'這段期間還沒有集保資料，拖曳到近期看':'集保持股資料下次自動更新後出現'}</text>`;continue}
   const hi=Math.max(...vals),lo=Math.min(...vals),pd=(hi-lo)*.12||.5,Yh=v=>P.top+ph*(1-(v-lo+pd)/(hi-lo+2*pd)),c=HOLD_COL[P.t];
   const d=a.map((x,i)=>x==null?'':(a[i-1]==null?'M':'L')+X(i).toFixed(1)+','+Yh(x[0]).toFixed(1)).join('');
   const f0=a.findIndex(x=>x),f1=a.length-1-[...a].reverse().findIndex(x=>x);
   g+=`<path d="${d}L${X(f1)},${P.bot}L${X(f0)},${P.bot}Z" fill="${c}" opacity=".12"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.6"/><text x="${R+5}" y="${Yh(hi)+4}" font-size="11" fill="var(--mut)">${hi.toFixed(2)}%</text><text x="${R+5}" y="${Yh(lo)+4}" font-size="11" fill="var(--mut)">${lo.toFixed(2)}%</text>`}
 }
 // X 軸日期
 const nl=Math.max(2,Math.min(6,Math.floor((R-L)/90)));let xs='';
 for(let j=0;j<nl;j++){const i=Math.round((n-1)*(j+.5)/nl);xs+=`<text x="${X(i)}" y="${H-4}" font-size="11" fill="var(--mut)" text-anchor="middle">${esc(o.dlab(b[i].d,n))}</text>`}
 // 標籤列（目前位置的數值）
 const lab=i=>{const x=b[i],pc=i+s0>0?B[i+s0-1].c:null,ch=pc?x.c/pc-1:null;
  const close=`收 <tspan fill="${col(x)}" font-weight="600">${kFmt(x.c)}</tspan>${ch!=null?` <tspan fill="${ch>0?'var(--up)':ch<0?'var(--dn)':'var(--mut)'}">${pct(ch,2)}</tspan>`:''}`,ohl=`開 ${kFmt(x.o)} 高 ${kFmt(x.h)} 低 ${kFmt(x.l)}`;
  let t=`<text x="${L}" y="12" font-size="12" fill="var(--mut)"><tspan fill="var(--ink)" font-weight="600">${esc(o.dname(x))}</tspan>　${narrow?close:ohl+' '+close}</text>`+(narrow?`<text x="${L}" y="28" font-size="12" fill="var(--mut)">${ohl}</text>`:'');
  t+=`<text x="${L}" y="${kTop-6}" font-size="11">${o.mas.map((m,j)=>ma[j][i]==null?'':`<tspan fill="${MA_COL[j]}">MA${m} ${kFmt(ma[j][i])}　</tspan>`).join('')}</text>`;
  for(const P of pane){const y=P.top-4;
   if(P.t==='vol')t+=`<text x="${L}" y="${y}" font-size="11" fill="var(--mut)">${o.vUnit?'成交金額':'成交量'} <tspan fill="var(--ink)">${fmt(x.v)}</tspan> ${o.vUnit||'張'}</text>`;
   if(P.t==='kd'){const v=kd[i];t+=`<text x="${L}" y="${y}" font-size="11" fill="var(--mut)">KD(9,3,3)　<tspan fill="#f0a400">K ${v?fmt(v[0],1):'—'}</tspan>　<tspan fill="var(--blue2)">D ${v?fmt(v[1],1):'—'}</tspan></text>`}
   if(P.t==='big'||P.t==='small'){const v=hv[P.t]?.[i];t+=`<text x="${L}" y="${y}" font-size="11" fill="var(--mut)"><tspan fill="${HOLD_COL[P.t]}">${P.t==='big'?'千張大戶持股':'100 張以下散戶持股'}</tspan> <tspan fill="var(--ink)">${v?v[0].toFixed(2)+'%':'—'}</tspan>${v&&v[1]!=null?`　較前週 <tspan fill="${v[1]>0?'var(--up)':v[1]<0?'var(--dn)':'var(--ink)'}">${(v[1]>0?'+':'')+v[1].toFixed(2)}</tspan>`:''}${v&&!narrow?`　（集保 ${v[2].slice(5).replace('-','/')} 週資料）`:''}</text>`}
   if(P.t==='inst'){const v=inst[i];t+=`<text x="${L}" y="${y}" font-size="11" fill="var(--mut)">${narrow?'法人':'三大法人買賣超（張）'}${['f','t','de'].map(k=>`${narrow?' ':'　'}<tspan fill="${INST_COL[k]}">■</tspan>${narrow?INST_NM[k].slice(0,1):' '+INST_NM[k]} <tspan fill="${v&&v[k]>0?'var(--up)':v&&v[k]<0?'var(--dn)':'var(--ink)'}">${v?(v[k]>0?'+':'')+fmt(v[k]):'—'}</tspan>`).join('')}</text>`}
  }
  return t};
 svg.innerHTML=g+xs+`<g class="lab">${lab(n-1)}</g><line class="cx" y1="${kTop}" y2="${H-axisH}" stroke="var(--mut)" stroke-dasharray="3 3" opacity="0"/><rect class="kbr" x="0" y="${kTop}" width="0" height="${H-axisH-kTop}" fill="var(--b2)" opacity=".18"/><g class="kbox" style="cursor:pointer" transform="translate(${W-58},${kTop+2})"><rect width="54" height="20" rx="5" fill="${st.box?'var(--b2)':'var(--card)'}" stroke="var(--b2)"/><text x="27" y="14" font-size="11" text-anchor="middle" fill="${st.box?'#fff':'var(--b2)'}">⬚ 框選</text></g>`;svg.style.cursor=st.box?'crosshair':'';
 const lg=svg.querySelector('.lab'),cx=svg.querySelector('.cx');
 o.info(b[0].d,b[n-1].d2,n,B.length);
 // 互動：拖曳平移、雙指或 Ctrl＋滾輪縮放、移過去看數值
 const idx=cx0=>{const r=svg.getBoundingClientRect();return Math.floor(((cx0-r.left)*W/r.width-L)/step)};
 const show=e=>{const i=idx(e.clientX);if(i<0||i>=n)return;cx.setAttribute('x1',X(i));cx.setAttribute('x2',X(i));cx.setAttribute('opacity',1);lg.innerHTML=lab(i)};
 const redraw=()=>kChart(svg,B,o),G=svg._g||(svg._g={p:new Map()});
 const zoomAt=(nn,cx0,n0,e0)=>{const r=svg.getBoundingClientRect(),f=clamp(((cx0-r.left)*W/r.width-L)/(R-L),0,1),fromR=e0+n0*(1-f);st.n=clamp(Math.round(nn),Math.min(10,B.length),B.length);st.end=fromR-st.n*(1-f);redraw();o.sync()};
 svg.onpointerdown=e=>{if(e.target.closest('.kbox')){st.box=!st.box;redraw();return}G.p.set(e.pointerId,e.clientX);try{svg.setPointerCapture(e.pointerId)}catch(_){}
  if(st.box&&G.p.size===1){G.brush={x0:e.clientX,i0:idx(e.clientX)};return}
  if(G.p.size===2){const [a,c]=[...G.p.values()];G.pin={d0:Math.abs(a-c)||1,n0:st.n,e0:st.end,c:(a+c)/2};G.drag=null}
  else{G.drag={x0:e.clientX,e0:st.end,step,moved:false};show(e)}};
 svg.onpointermove=e=>{if(G.p.has(e.pointerId))G.p.set(e.pointerId,e.clientX);
  if(G.brush){const r=svg.getBoundingClientRect(),f=x=>clamp((x-r.left)*W/r.width,L,R),a=f(Math.min(G.brush.x0,e.clientX)),c=f(Math.max(G.brush.x0,e.clientX)),br=svg.querySelector('.kbr');br.setAttribute('x',a);br.setAttribute('width',c-a);show(e);return}
  if(G.pin&&G.p.size===2){const [a,c]=[...G.p.values()];zoomAt(G.pin.n0*G.pin.d0/(Math.abs(a-c)||1),G.pin.c,G.pin.n0,G.pin.e0);return}
  if(G.drag&&G.p.size===1){const dx=e.clientX-G.drag.x0;if(Math.abs(dx)>4)G.drag.moved=true;if(G.drag.moved){st.end=G.drag.e0+dx/G.drag.step*(W/svg.getBoundingClientRect().width);redraw();o.sync();svg.querySelector('.cx').setAttribute('opacity',0);return}}
  show(e)};
 svg.onpointerup=svg.onpointercancel=e=>{if(G.brush){const lo=clamp(Math.min(G.brush.i0,idx(e.clientX)),0,n-1),hi=clamp(Math.max(G.brush.i0,idx(e.clientX)),0,n-1);G.brush=null;G.p.delete(e.pointerId);if(hi-lo>=4){const ns=s0+lo,nn=hi-lo+1;st.n=nn;st.end=B.length-ns-nn;st.box=false}redraw();o.sync();return}G.p.delete(e.pointerId);if(G.p.size<2)G.pin=null;if(!G.p.size)G.drag=null};
 svg.onpointerleave=e=>{if(G.p.size)return;cx.setAttribute('opacity',0);lg.innerHTML=lab(n-1)};
 svg.onwheel=e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoomAt(st.n*Math.exp(e.deltaY*.01),e.clientX,st.n,st.end)};
}
// 期間按鈕：[名稱, K 棒根數]；電腦預設日 2 年、週 3 年、月 5 年，手機預設短一點比較清楚
const KR={D:[['3月',66],['6月',125],['1年',250],['2年',500]],W:[['1年',52],['3年',156],['5年',260]],M:[['3年',36],['5年',60],['全部',1e4]]};
const KS={code:null};
function kTools(k,len){const st=KS[k],el=$('kt'+k);
 el.innerHTML=KR[k].map(([t,v])=>`<button data-v="${v}" class="${Math.min(v,len)===st.n?'on':''}">${t}</button>`).join('')+`<button data-z="1.5" aria-label="拉遠，看更長期間">－</button><button data-z="0.67" aria-label="拉近，看更清楚">＋</button>`+(st.end>0?`<button data-z="0" title="回到最新">最新 ›</button>`:'')}
function drawK(){
 const D=$('kD'),Wk=$('kW'),M=$('kM');if(!D)return;
 if(!cur){[D,Wk,M].forEach(s=>s.innerHTML='');return}
 const B=dailyBars(cur.price),I=cur.instD,im={};
 if(I)I.d.forEach((d,i)=>im[d]={f:I.f[i],t:I.t[i],de:I.de[i]});
 // 集保週資料對齊到每天：用當天之前最近一週的數字 [比例, 較前週變化, 資料日期]
 const Hd=cur.hold,big=[],small=[];
 if(Hd&&Hd.d.length){let j=-1;for(const x of B){while(j+1<Hd.d.length&&Hd.d[j+1]<=x.d)j++;
  big.push(j<0?null:[Hd.big[j],j?Hd.big[j]-Hd.big[j-1]:null,Hd.d[j]]);small.push(j<0?null:[Hd.small[j],j?Hd.small[j]-Hd.small[j-1]:null,Hd.d[j]])}}
 const data={D:B,W:groupBars(B,weekKey),M:groupBars(B,d=>d.slice(0,7))};
 if(KS.code!==cur.code){const wide=(D.clientWidth||600)>=900;KS.code=cur.code;KS.D={n:wide?500:66,end:0};KS.W={n:wide?156:52,end:0};KS.M={n:wide?60:36,end:0}}
 const ym=d=>d.slice(0,7).replace('-','/'),md=d=>d.slice(5).replace('-','/');
 const opt={D:{mas:[5,20,60],panes:['vol','kd','inst','big','small'],inst:im,big:Hd?big:null,small:Hd?small:null,dlab:(d,n)=>n>260?ym(d):md(d),dname:x=>x.d},
  W:{mas:[5,10,20],panes:[],dlab:ym,dname:x=>'週 '+md(x.k)+'–'+md(x.d2)},
  M:{mas:[3,6,12],panes:[],dlab:ym,dname:x=>x.k.replace('-',' 年 ')+' 月'}};
 for(const [k,svg] of [['D',D],['W',Wk],['M',M]]){const o=opt[k];o.st=KS[k];
  o.info=(a,b,n,len)=>{$('kr'+k).textContent=`${a.replaceAll('-','/')} – ${b.replaceAll('-','/')}，${n} 根${n<len?'（可拖曳看更早）':''}`};
  o.sync=()=>kTools(k,data[k].length);kChart(svg,data[k],o);o.sync();
  $('kt'+k).onclick=e=>{const t=e.target.closest('button');if(!t)return;const st=KS[k];
   if(t.dataset.v){st.n=+t.dataset.v;st.end=0}else if(t.dataset.z==='0')st.end=0;else{const z=+t.dataset.z,c=st.end+st.n/2;st.n=Math.max(10,st.n*z);st.end=c-st.n/2}
   kChart(svg,data[k],o);o.sync()}}
 const short=!cur.price.o,mon=new Set(B.map(x=>x.d.slice(0,7))).size;
 $('kNote').innerHTML='紅 K 收盤高於開盤、綠 K 收盤低於開盤（台股慣例）；週 K、月 K 由日資料彙總。<br>操作：按期間按鈕或「－／＋」拉遠拉近；在圖上左右拖曳看更早的 K 棒；手機可雙指縮放，電腦可按住 Ctrl（Mac 按 ⌘）再滾滾輪縮放。滑鼠移到圖上（手機用手指點）看當天的開高低收與指標數值。'+(short||mon<60?`<br>目前只有 ${mon} 個月的股價${short?'、還沒有開盤價（暫用前一日收盤代替）':''}，自動更新跑完後會補到六年並使用真實開盤價。`:'');
}
new ResizeObserver(()=>drawK()).observe($('kPanel'));
const ro=new ResizeObserver(draw);ro.observe(svg);
$('rng').onclick=e=>{const b=e.target.closest('button');if(!b)return;range=+b.dataset.d;trZ.n=null;trZ.end=0;[...$('rng').querySelectorAll('button')].forEach(x=>x.classList.toggle('on',x===b));draw()};
$('ma20').onchange=$('ma60').onchange=draw;
$('go').onclick=()=>showStock($('q').value);
$('q').onkeydown=e=>{if(e.key==='Enter')showStock($('q').value)};

/* ---------- 買賣訊號 ---------- */
const VERD=[[70,'建議買進','#c4001f','估值、成長與技術面多數偏多，條件對買方有利。'],[50,'中立','#5d667a','多空因素互相抵銷，可以觀望或續抱，等更明確的訊號。'],[30,'建議賣出','#0a7a42','偏空因素居多，持有者可考慮減碼或設好停損。'],[-1,'不值得投資','#0b3d26','估值偏貴且基本面、籌碼同時轉弱，風險大於報酬。']];
// 總分圓球顏色：70 分以上紅、50–69 黃、50 以下綠
const ballC=s=>{s=Math.round(s);return s>=70?'#e0303f':s>=50?'#e6a817':'#1f9a5c'};
let sigCode=null;
// 評分權重：回測證明調整後比較準（screen.json 的 wsrc＝回測）才用回測權重，否則用預設
const SW=()=>{const w=SC&&SC.wsrc==='回測'&&SC.w;return{pe:w?w.pe:1.2,gr:w?w.gr:1.2,ta:w?w.ta:1,in:w?w.in:.9,rs:w?w.rs:1}};
function sigCalc(s,code){
 const c=s.price.c,n=c.length,last=c[n-1],p=s.per||{},a=annual(s),W=SW();
 const m20=sma(c,20)[n-1],m60=sma(c,60)[n-1],r=rsi(c),[k,d]=kd(s.price),F=[];
 const fair=a&&p.peAvg?a.fwd*p.peAvg:null;
 if(!s.etf){
  if(fair){const up=fair/last-1;F.push(['估值空間',up>.2?2:up>.08?1:up>-.05?0:up>-.15?-1:-2,`以明年推估 EPS ${fmt(a.fwd,2)} × 歷史平均本益比 ${p.peAvg} 倍，合理價約 ${fmt(fair,pxd(fair))}，距現價 ${pct(up)}。`,1.4])}
  if(p.pe&&p.peAvg){const rel=p.pe/p.peAvg-1;F.push(['本益比位置',rel<-.2?2:rel<-.07?1:rel<.1?0:rel<.25?-1:-2,`目前本益比 ${fmt(p.pe,1)} 倍，近 ${p.years} 年平均 ${p.peAvg} 倍（${rel<0?'低於':'高於'}平均 ${Math.abs(rel*100).toFixed(0)}%）。`,W.pe])}
  if(s.rev&&s.rev.length>=15&&a){const mp=Object.fromEntries(s.rev),l3=s.rev.slice(-3).map(([k,v])=>{const py=mp[(+k.slice(0,4)-1)+k.slice(4)];return py?v/py-1:0});const yoy3=l3.reduce((x,y)=>x+y,0)/3;
   F.push(['成長動能',(yoy3>.15?1:yoy3>0?.5:yoy3>-.1?-.5:-1)+(a.gE>.1?1:a.gE>.02?.5:a.gE>-.03?-.5:-1),`近三個月營收平均年增 ${pct(yoy3)}；近四季 EPS 換算的推估年成長 ${pct(a.gE)}。`,W.gr])}
  const bt=prefs.targets?.[code];
  if(bt){const up=bt/last-1;F.push(['券商目標價',up>.2?2:up>.08?1:up>-.05?0:up>-.15?-1:-2,`你輸入的券商目標價 ${fmt(bt)}，距現價 ${pct(up)}。`,1])}
 }else{const dy=s.etfDiv?s.etfDiv/last:null;F.push(['殖利率',dy==null?0:dy>.05?1:dy>.03?.5:0,dy==null?'沒有配息資料。':`ETF 不看本益比，改看配息：近一年現金殖利率約 ${(dy*100).toFixed(2)}%。`,.8])}
 const tScore=(last>m20?.5:-.5)+(last>m60?.5:-.5)+(m20>m60?.5:-.5)+(r>75?-.5:r<25?.5:0)+(k>d?.25:-.25);
 F.push(['技術面',clamp(tScore,-2,2),`收盤${last>m60?'站上':'跌破'}季線、均線${m20>m60?'多頭':'空頭'}排列，RSI ${fmt(r,0)}，K ${fmt(k,0)} / D ${fmt(d,0)}。`,W.ta]);
 const inst=s.inst||[];if(inst.length){const tot=inst.reduce((a,o)=>a+o.f+o.t+o.de,0),fd=inst.filter(o=>o.f>0).length,avgV=s.price.v.slice(-10).reduce((a,b)=>a+b)/10,ratio=tot/(avgV*10);
  F.push(['法人籌碼',ratio>.06?2:ratio>.015?1:ratio>-.015?0:ratio>-.06?-1:-2,`近 ${inst.length} 日三大法人合計${tot>=0?'買超':'賣超'} ${fmt(Math.abs(tot))} 張，外資有 ${fd} 天買超。`,W.in])}
 // 相對強弱：近 20／60 日漲幅 − 同期加權指數漲幅（全市場選股算好的）
 const sr=SC&&SC.map&&SC.map[code];
 if(sr&&sr.ex20!=null&&sr.ex60!=null){const x=(sr.ex20+sr.ex60)/200;F.push(['相對強弱',x>.15?2:x>.05?1:x>-.05?0:x>-.15?-1:-2,`近 20 日${sr.ex20>=0?'贏':'輸'}大盤 ${fmt(Math.abs(sr.ex20),1)} 個百分點、近 60 日${sr.ex60>=0?'贏':'輸'} ${fmt(Math.abs(sr.ex60),1)} 個百分點（股票漲幅減同期加權指數漲幅，兩段各半）。`,W.rs])}
 const wsum=F.reduce((a,f)=>a+f[3],0),score0=Math.round(50+F.reduce((a,f)=>a+f[1]*f[3],0)/wsum*25);
 // 大盤濾網：大盤偏空或過熱時扣分（同首頁）
 const rg=SC&&SC.rg,pen=rg?rg.pen||0:0,score=Math.max(0,score0-pen);
 const [,label,color,desc]=VERD.find(v=>score>=v[0]);
 return{c,n,last,p,a,F,score,score0,pen,rg,label,color,desc};
}
async function showSignal(code){
 await loadScreen();code=findCode(code);const out=$('sigOut');if(!code){out.innerHTML='';return}
 const s=await getStock(code);if(!s){out.innerHTML=notFound(code);return}
 sigCode=code;$('sq').value=code;
 const {c,n,last,p,a,F,score,score0,pen,rg,label,color,desc}=sigCalc(s,code);
 const facts=F.map(([t,v,why])=>`<div class="fac"><span class="t">${t}</span><div class="track"><i style="${v>=0?'left:50%':'right:50%'};width:${Math.abs(v)/2*50}%;background:${v>0?'var(--up)':v<0?'var(--dn)':'var(--mut)'}"></i></div><b class="num ${cls(v)}" style="text-align:end">${v>0?'+':''}${v}</b><div class="why">${why}</div></div>`).join('');
 let more='';
 if(a){
  more+=`<div class="grid2"><div class="panel"><h3>本益比河流估值</h3><div class="tp">${[['便宜',p.peLo],['合理',p.peAvg],['昂貴',p.peHi]].map(([t,pe])=>`<div><span>${t} ${pe} 倍</span><b class="num">${fmt(a.fwd*pe,pxd(a.fwd*pe))}</b></div>`).join('')}</div><p class="note">用明年推估 EPS ${fmt(a.fwd,2)} × 近 ${p.years} 年本益比的 20%、平均、80% 位置。現價 ${fmt(last,pxd(last))} ${last<a.fwd*p.peLo?'低於便宜價':last<a.fwd*p.peAvg?'在便宜與合理之間':last<a.fwd*p.peHi?'在合理與昂貴之間':'高於昂貴價'}。</p></div>
  <div class="panel"><h3>券商目標價（自己輸入）</h3><p class="note">FinMind 免費資料沒有法人目標價。看到券商報告時把目標價填在這裡，訊號會多算一項。</p><div class="tgt"><input id="bt" type="number" min="0" step="0.1" value="${prefs.targets?.[code]??''}" placeholder="例如 1600" aria-label="券商目標價"><button id="btSave">儲存</button>${prefs.targets?.[code]?`<span>距現價 <b class="${cls(prefs.targets[code]/last-1)}">${pct(prefs.targets[code]/last-1)}</b></span>`:''}</div></div></div>`;
  more+=`<div class="panel"><h3>近三年實績與未來三年推估</h3><div class="scroll"><table style="min-width:560px"><thead><tr><th>年度</th><th>類別</th><th>營收（億）</th><th>營收年增</th><th>EPS</th><th>EPS 年增</th><th>現價本益比</th></tr></thead><tbody>`+
  a.rows.map((o,i)=>{const pr=a.rows[i-1],ry=pr?o.rev/pr.rev-1:null,ey=pr&&pr.eps>0?o.eps/pr.eps-1:null;return`<tr class="${o.est?'est':''}"><td>${o.y}${o.est?'E':''}</td><td><span class="tag">${o.est?'推估':'實際'}</span></td><td>${fmt(o.rev)}</td><td class="${cls(ry)}">${pct(ry)}</td><td>${fmt(o.eps,2)}</td><td class="${cls(ey)}">${pct(ey)}</td><td>${o.eps>0?fmt(last/o.eps,1):'—'}</td></tr>`}).join('')+
  `</tbody></table></div><p class="note">實際值來自財報與月營收。推估值是用近四季 EPS 成長 ${pct(a.gE)}、近 12 個月營收成長 ${pct(a.gR)}（各打七折）往後外推，不是法人預估。${esc(a.rows.find(r=>r.note)?.note||'')}。</p></div>`;
 }else if(s.etf)more='<div class="panel note">ETF 沒有營收與 EPS，訊號只用殖利率、技術面與法人籌碼計算。</div>';
 else more='<div class="panel note">財報或月營收資料還不完整，暫時無法計算年度推估。</div>';
 out.innerHTML=`<div class="verdict"><div class="v" style="background:${color}"><span>${esc(s.name)} ${esc(s.code)}・現價 ${fmt(last,pxd(last))}</span><h2>${label}</h2><p>${desc}</p><button class="vpick${inG(code).length?' in':''}" data-wpick="${esc(code)}">${pickLabel(code)}</button></div>
 <div class="s"><div class="glab"><span>綜合評分</span><span>${esc(s.price.d[n-1])}</span></div><div class="num" style="font-size:44px;font-weight:700;line-height:1.1">${score}<span style="font-size:18px;color:var(--mut)"> / 100</span></div>
 <div class="gauge"><i style="left:${clamp(score,0,100)}%"></i></div><div class="gzone"><span>不值得投資</span><span style="left:40%">賣出</span><span style="left:60%">中立</span><span style="left:85%">買進</span></div></div></div>
 <div class="panel"><h3>評分拆解</h3>${facts}${pen?`<div class="rgnote rg-${rg.k}"><b>大盤濾網 −${pen} 分</b>${esc(rg.why)}，大盤偏弱時個股也容易跟著跌，所以原始分數 ${score0} 分先保守扣成 ${score} 分。</div>`:''}<p class="note">每項 −2 到 +2，加權後換算成 0–100 分：70 以上建議買進、50–69 中立、30–49 建議賣出、30 以下不值得投資。${SC&&SC.wsrc==='回測'?'權重已依命中率回測調整（首頁「分數準不準？」有細節）。':''}</p></div>${more}`;
 const bs=$('btSave');if(bs)bs.onclick=()=>{const v=parseFloat($('bt').value);prefs.targets=prefs.targets||{};if(v>0)prefs.targets[code]=v;else delete prefs.targets[code];savePrefs();showSignal(code)};
}
$('sgo').onclick=()=>showSignal($('sq').value);
$('sq').onkeydown=e=>{if(e.key==='Enter')showSignal($('sq').value)};

/* ---------- 儲存：瀏覽器 + Supabase 雲端同步 ---------- */
let trades=[],prefs={watch:['2330','2317','2454','0050'],prices:{},targets:{},disc:.6};
try{const t=JSON.parse(localStorage.getItem('sb.trades')||'null');if(Array.isArray(t))trades=t;const p=JSON.parse(localStorage.getItem('sb.prefs')||'null');if(p)prefs=Object.assign(prefs,p)}catch(e){}
const saveLocal=()=>{try{localStorage.setItem('sb.trades',JSON.stringify(trades));localStorage.setItem('sb.prefs',JSON.stringify(prefs))}catch(e){}};
let sb=null,user=null,pushT;
function pushCloud(){if(!sb||!user)return;clearTimeout(pushT);pushT=setTimeout(async()=>{
 const {error}=await sb.from('snowball_state').upsert({user_id:user.id,data:{trades,prefs},updated_at:new Date().toISOString()});
 if(error)toast('雲端同步失敗：'+error.message)},400)}
async function pullCloud(){if(!sb||!user)return;
 const {data,error}=await sb.from('snowball_state').select('data').eq('user_id',user.id).maybeSingle();
 if(error){toast('讀取雲端資料失敗');return}
 if(data?.data){trades=data.data.trades||[];prefs=Object.assign({},prefs,data.data.prefs||{});saveLocal();renderAll()}
 else if(trades.length)pushCloud();}
const saveAll=()=>{saveLocal();pushCloud()};
const savePrefs=saveAll;
function renderSync(){
 const el=$('sync');
 if(!sb){el.innerHTML='<span class="note">雲端同步尚未設定：交易紀錄目前只存在這個瀏覽器。</span>';return}
 if(user){el.innerHTML=`<span>☁︎ 已同步：${esc(user.email)}</span><button class="ghost" id="logout">登出</button>`;$('logout').onclick=async()=>{await sb.auth.signOut();user=null;renderSync()};return}
 el.innerHTML='<input id="email" type="email" placeholder="輸入 Email，手機和電腦用同一個登入就會同步" aria-label="Email"><button class="pri" id="login">寄登入連結</button>';
 $('login').onclick=async()=>{const em=$('email').value.trim();if(!em)return;const {error}=await sb.auth.signInWithOtp({email:em,options:{emailRedirectTo:location.origin+location.pathname+'#portfolio'}});toast(error?'寄送失敗：'+error.message:'已寄出登入連結，請到信箱點開')};
}
async function initSync(){
 if(!(window.SB_URL&&window.SB_KEY)){renderSync();return}
 try{await new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';sc.onload=ok;sc.onerror=no;document.head.appendChild(sc)});
  sb=window.supabase.createClient(window.SB_URL,window.SB_KEY);
  const {data}=await sb.auth.getSession();user=data.session?.user||null;renderSync();if(user)pullCloud();
  sb.auth.onAuthStateChange((_e,ses)=>{const was=user?.id;user=ses?.user||null;renderSync();if(user&&user.id!==was)pullCloud()});
  addEventListener('visibilitychange',()=>{if(!document.hidden)pullCloud()});
 }catch(e){sb=null;renderSync()}
}
function addTrade(t){t.id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);t.at=Date.now();trades.push(t);saveAll();renderPort()}
function delTrade(id){const t=trades.find(x=>x.id===id);if(!t)return;trades=trades.filter(x=>x.id!==id);saveAll();renderPort();
 toast('已刪除一筆交易',()=>{trades.push(t);saveAll();renderPort()})}
let undoFn=null,tt;function toast(msg,fn){$('toastT').textContent=msg;undoFn=fn;$('undo').style.display=fn?'':'none';$('toast').style.display='flex';clearTimeout(tt);tt=setTimeout(()=>$('toast').style.display='none',5000)}
$('undo').onclick=()=>{undoFn&&undoFn();$('toast').style.display='none'};

/* ---------- 自選股（多個組合） ---------- */
function fixGroups(){
 if(!Array.isArray(prefs.groups)||!prefs.groups.length)prefs.groups=[{name:'我的自選',codes:(prefs.watch||[]).slice()}];
 prefs.groups.forEach(g=>{g.codes=Array.isArray(g.codes)?g.codes:[];g.name=g.name||'未命名'});
 prefs.gi=clamp(prefs.gi|0,0,prefs.groups.length-1);
}
// 一次性加入的自選組合（每個 id 只加一次；之後刪掉或改名都不會再自己跑回來）
const SEED_GROUPS=[{id:'rank-20261220',name:'排行清單 12/20',codes:['2464','2395','2049','3044','6672','4576','2454','2330','6213','8996','8299','3105','3665','6669','3231','6446','2368','2382','1815','3017','3533','2324','2308','5289','2408','7822']}];
const SEED_NAMES={2464:'盟立',2395:'研華',2049:'上銀',3044:'健鼎',6672:'騰輝電子-KY',4576:'大銀微系統',2454:'聯發科',2330:'台積電',6213:'聯茂',8996:'高力',8299:'群聯',3105:'穩懋',3665:'貿聯-KY',6669:'緯穎',3231:'緯創',6446:'藥華藥',2368:'金像電',2382:'廣達',1815:'富喬',3017:'奇鋐',3533:'嘉澤',2324:'仁寶',2308:'台達電',5289:'宜鼎',2408:'南亞科',7822:'倍利科'};
function seedGroups(){
 const done=Array.isArray(prefs.seeded)?prefs.seeded:[];let added=false;
 for(const sg of SEED_GROUPS){if(done.includes(sg.id))continue;
  if(!prefs.groups.some(g=>g.name===sg.name)){prefs.groups.push({name:sg.name,codes:sg.codes.slice()});prefs.gi=prefs.groups.length-1}
  done.push(sg.id);added=true}
 // 一次性：把排行清單 12/20 的股票全部併入「我的自選」（2026-12-20 使用者要求）
 for(const m of SEED_MERGES){if(done.includes(m.id))continue;
  let g=prefs.groups.find(x=>x.name===m.to);if(!g){g={name:m.to,codes:[]};prefs.groups.unshift(g);prefs.gi++}
  for(const c of m.codes)if(!g.codes.includes(c))g.codes.push(c);
  done.push(m.id);added=true}
 if(added){prefs.seeded=done;savePrefs()}
}
const SEED_MERGES=[{id:'rank1220-to-mine',to:'我的自選',codes:SEED_GROUPS[0].codes}];
fixGroups();seedGroups();
const G=()=>prefs.groups[prefs.gi];
const W=()=>G().codes;
const saveW=()=>{prefs.watch=W().slice();savePrefs()};
function renderWatch(){
 fixGroups();seedGroups();const nm=nameMap();
 $('watch').innerHTML=W().map(c=>`<button data-c="${esc(c)}" class="${cur&&cur.code===c?'on':''}">${esc(c)} ${esc(nm[c]?.name||'')}</button>`).join('');
 $('watchBtn').textContent=cur?pickLabel(cur.code):'☆ 加入自選股';
 $('watchBtn').classList.toggle('in',!!cur&&inG(cur.code).length>0);refreshPick();
 renderWL();
}
$('watch').onclick=e=>{const b=e.target.closest('button');if(b)showStock(b.dataset.c)};
$('watchBtn').onclick=e=>{if(cur)openPick(cur.code,e.currentTarget)};
/* 加入自選：選要放進哪個組合 */
const inG=c=>prefs.groups.filter(g=>g.codes.includes(c));
const pickLabel=c=>{const n=inG(c).length;return n?`★ 已在 ${n} 個自選組合`:'☆ 加入自選股'};
function refreshPick(){document.querySelectorAll('[data-wpick]').forEach(b=>{const n=inG(b.dataset.wpick).length;b.textContent=b.classList.contains('hpick')||b.classList.contains('wpk')?(n?'★':'☆'):pickLabel(b.dataset.wpick);b.classList.toggle('in',n>0)});if(cur)$('watchBtn').classList.toggle('in',inG(cur.code).length>0)}
let pickCode=null,pickAnchor=null;
function openPick(code,anchor){pickCode=Array.isArray(code)?code:[code];pickAnchor=anchor;const P=$('wPick');P.hidden=false;renderPick();placePick();setTimeout(()=>P.querySelector('.pki')?.focus(),0)}
function closePick(){$('wPick').hidden=true;pickCode=null;if(pickAnchor&&document.contains(pickAnchor))pickAnchor.focus({preventScroll:true});pickAnchor=null}
function placePick(){const P=$('wPick'),a=pickAnchor;if(P.hidden)return;if(innerWidth<=600||!a||!document.contains(a)){P.classList.add('sheet');P.style.left=P.style.top='';return}
 P.classList.remove('sheet');const r=a.getBoundingClientRect(),w=P.offsetWidth,h=P.offsetHeight;let x=clamp(r.left,10,innerWidth-w-10),y=r.bottom+6;if(y+h>innerHeight-10)y=Math.max(10,r.top-h-6);P.style.left=x+'px';P.style.top=y+'px'}
function renderPick(){if(!pickCode)return;const cs=pickCode,bulk=cs.length>1,c=cs[0],nm=nameMap()[c]?.name||'';
 const has=g=>cs.every(x=>g.codes.includes(x));
 $('wPick').innerHTML=`<div class="pkh"><b>${bulk?'整組加入':'加入自選股'}</b><span>${bulk?`「${esc(G().name)}」全部 ${cs.length} 檔`:esc(nm)+' '+esc(c)}</span><button class="ghost pkx" data-pk="close" aria-label="關閉">✕</button></div>
 <p class="note pkn">${bulk?'點選要把這些股票全部加進哪個組合（已經有的不會重複）':'點選要放進哪個組合（可以多選，再點一次取消）'}</p>
 <div class="pkl">${prefs.groups.map((g,i)=>{const on=has(g);return`<div class="pkr"><button class="pki${on?' on':''}" data-pk="${i}" aria-pressed="${on}"><i>${on?'✓':''}</i><span>${esc(g.name)}</span><small>${bulk&&!on?`差 ${cs.filter(x=>!g.codes.includes(x)).length} 檔・`:''}${g.codes.length} 檔</small></button><button class="ghost pkdel" data-pkdel="${i}" ${prefs.groups.length<2?'disabled':''} title="刪除這個組合" aria-label="刪除組合 ${esc(g.name)}">✕</button></div>`}).join('')}</div>
 <div class="pknew"><input id="pkName" maxlength="20" placeholder="新組合，例如 長期投資、短線" aria-label="新組合名稱"><button data-pk="new">＋ 新增並加入</button></div>
 <button class="pri pkdone" data-pk="close">完成</button>`;placePick()}
$('wPick').onclick=e=>{const d=e.target.closest('[data-pkdel]');if(d){const i=+d.dataset.pkdel,g=prefs.groups[i];if(!g||prefs.groups.length<2)return;const gi=prefs.gi;prefs.groups.splice(i,1);if(prefs.gi>=i)prefs.gi=Math.max(0,prefs.gi-(prefs.gi>i||prefs.gi===prefs.groups.length?1:0));
  saveW();renderWatch();renderPick();refreshPick();toast(`已刪除組合「${g.name}」`,()=>{prefs.groups.splice(i,0,g);prefs.gi=gi;saveW();renderWatch();renderPick();refreshPick()});return}
 const b=e.target.closest('[data-pk]');if(!b)return;const k=b.dataset.pk,cs=pickCode,c=cs[0],bulk=cs.length>1;
 if(k==='close')return closePick();
 if(k==='new'){const v=$('pkName').value.trim().slice(0,20);if(!v){$('pkName').focus();return toast('請先輸入組合名稱')}
  let g=prefs.groups.find(x=>x.name===v);if(!g){g={name:v,codes:[]};prefs.groups.push(g)}cs.forEach(x=>{if(!g.codes.includes(x))g.codes.push(x)});toast(`已建立「${v}」並加入 ${bulk?cs.length+' 檔':c}`)}
 else if(bulk){const g=prefs.groups[+k];if(!g)return;const miss=cs.filter(x=>!g.codes.includes(x));if(!miss.length){toast(`已經全部在「${g.name}」裡`);return}g.codes.push(...miss);toast(`已把 ${miss.length} 檔加入「${g.name}」`)}
 else{const g=prefs.groups[+k];if(!g)return;const i=g.codes.indexOf(c);if(i<0){g.codes.push(c);toast(`已加入「${g.name}」`)}else{g.codes.splice(i,1);toast(`已從「${g.name}」移除 ${c}`)}}
 saveW();renderWatch();renderPick();refreshPick()};
$('wPick').onkeydown=e=>{if(e.key==='Escape')closePick();if(e.key==='Enter'&&e.target.id==='pkName')$('wPick').querySelector('[data-pk=new]').click()};
document.addEventListener('click',e=>{const b=e.target.closest('[data-wpick]');if(b){e.preventDefault();openPick(b.dataset.wpick,b);return}
 if(!$('wPick').hidden&&!e.target.closest('#wPick')&&!e.target.closest('#watchBtn')&&!e.target.closest('#wAll')&&document.contains(e.target))closePick()});
addEventListener('resize',placePick);addEventListener('scroll',()=>{if(!$('wPick').hidden&&!$('wPick').classList.contains('sheet'))placePick()},{passive:true});

let wSort='custom',wDir=1,wEdit=null;
// 當天 K 棒（以昨收 ±10% 為上下界）
const candle=(o,h,l,c,pc)=>{const H=36,y=x=>(H/2-(x/pc-1)*(H/2)/.1).toFixed(1),col=c>=o?'var(--up)':'var(--dn)',t=Math.min(+y(o),+y(c)),bh=Math.max(1.5,Math.abs(y(o)-y(c)));
 return`<svg class="wk" viewBox="0 0 10 ${H}" aria-hidden="true"><line x1="5" x2="5" y1="${y(h)}" y2="${y(l)}" stroke="${col}" stroke-width="1.2"/><rect x="1.5" y="${t}" width="7" height="${bh.toFixed(1)}" fill="${col}"/></svg>`};
const arrow=(g,lab)=>g==null?`<span class="war na">${lab}</span>`:`<span class="war ${g>=0?'u':'d'}" title="${lab}推估${g>=0?'成長':'衰退'} ${pct(g,1)}">${lab}</span>`;
// 本益比位階：目前本益比距離近五年平均幾個標準差（標準差由 20%／80% 分位數估算）
function peZone(p,etf){if(etf||!p||!p.pe||!p.peAvg||!(p.peHi>p.peLo))return{z:null,t:'無法判斷',k:'na'};
 const z=(p.pe-p.peAvg)/((p.peHi-p.peLo)/1.683),k=zoneOf(z);return{z,t:ZN[k][0],k:['lo','lo','ok','hi','hi'][k]}}
function wCalc(s,c){
 const R=sigCalc(s,c),P=s.price,n=R.n,pc=P.c[n-2],ch=R.last-pc,chp=ch/pc,a=R.a,Y=new Date().getFullYear(),p=s.per||{};
 const yr=y=>a?.rows.find(r=>r.y===y);const y0=yr(Y-1),y1=yr(Y),y2=yr(Y+1);
 const g=(x,b,k)=>x&&b&&b[k]>0?x[k]/b[k]-1:null;
 let mom=null,md=null;if(s.eps&&s.eps.length>=8){const ev=s.eps.map(x=>x[1]),t4=ev.slice(-4).reduce((x,y)=>x+y,0),p4=ev.slice(-8,-4).reduce((x,y)=>x+y,0);if(p4>0)mom=t4/p4-1;md=momDir(t4,p4)}
 let ach=null,hi=false,am=null;
 if(s.rev&&s.rev.length>=13&&a){const [k,v]=s.rev.at(-1),py=Object.fromEntries(s.rev)[(+k.slice(0,4)-1)+k.slice(4)];if(py)ach=v/(py*(1+a.gR))*100;am=+k.slice(5);hi=v>=Math.max(...s.rev.map(x=>x[1]))}
 return{c,s,R,ch,chp,pez:peZone(p,s.etf),yl:s.etf?(s.etfDiv?s.etfDiv/R.last*100:null):p.yield,mom,md,
  eE:[g(y1,y0,'eps'),g(y2,y1,'eps')],eR:[g(y1,y0,'rev'),g(y2,y1,'rev')],ach,am,hi,d:P.d[n-1],
  k:[P.o[n-1],P.h[n-1],P.l[n-1],R.last,pc]}
}
// 動能方向（近四季 EPS 合計 vs 前四季）：前三種營運成長可以研究，後三種營運走下坡建議先避開
function momDir(t4,p4){if(t4===0&&p4===0)return null;
 if(p4>0&&t4>0)return t4>=p4?{t:'獲利擴大',g:1,v:t4/p4-1}:{t:'獲利下修',g:0,v:t4/p4-1};
 if(p4<0&&t4<0)return t4>=p4?{t:'虧損縮小',g:1,v:(t4-p4)/-p4}:{t:'虧損擴大',g:0,v:(t4-p4)/-p4};
 if(p4<=0&&t4>0)return{t:'由虧轉盈',g:1,v:null};return{t:'由盈轉虧',g:0,v:null}}
const momKey=r=>!r.md?null:r.md.v==null?(r.md.g?99:-99):r.md.v;
const W_KEYS={rank:r=>-r.R.score,px:r=>r.R.last,chg:r=>r.chp,score:r=>r.R.score,pez:r=>r.pez.z,yld:r=>r.yl,mom:momKey,ach:r=>r.ach};
const W_COLS=[['rank','排名'],[null,'股票名稱'],['px','股價'],['chg','漲跌幅'],['score','總分'],['pez','本益比<br>位階'],['yld','殖利率<br>(%)'],['mom','獲利動能(%)'],[null,'推估EPS<br>(今年/明年)'],[null,'推估營收<br>(今年/明年)'],['ach','月營收<br>達成率(%)'],[null,'產業'],[null,'']];
async function renderWL(){
 const box=$('wList');if(!box)return;
 const g=G(),nm=nameMap();
 $('wGroups').innerHTML=prefs.groups.map((x,i)=>`<button data-g="${i}" class="${i===prefs.gi?'on':''}">${esc(x.name)} <span>${x.codes.length}</span></button>`).join('')+`<button class="ghost" id="wNew">＋ 新增組合</button>`;
 $('wTitle').textContent=g.name;
 $('wq').placeholder=`輸入代號或名稱，加入「${g.name}」`;
 $('wDel').hidden=prefs.groups.length<2;
 $('wEditBox').hidden=!wEdit;
 $('wSort').value=wSort;
 if(wEdit){$('wEditLab').textContent=wEdit==='new'?'新組合名稱':'組合新名稱';$('wName').placeholder=wEdit==='new'?'例如 半導體、存股、觀察中':g.name}
 const codes=g.codes.slice();
 if(!codes.length){box.innerHTML='<p class="note wempty">這個組合還沒有股票。在上面輸入代號或名稱（例如 2330、台積電），按「加入」就會出現在這裡。</p>';$('wSum').textContent='';return}
 const data=await Promise.all(codes.map(getStock));
 if(G()!==g)return;
 const rows=codes.map((c,i)=>data[i]?wCalc(data[i],c):{c,s:null});
 const ok=rows.filter(r=>r.s);
 // 排名：組合內依總分高低，同分同名次
 const sc=ok.map(r=>r.R.score).sort((x,y)=>y-x);ok.forEach(r=>r.rank=sc.indexOf(r.R.score)+1);
 const key=W_KEYS[wSort];
 const list=key?ok.slice().sort((a,b)=>{const x=key(a),y=key(b);if(x==null)return 1;if(y==null)return -1;return (wSort==='rank'?-1:1)*wDir*(y-x)}).concat(rows.filter(r=>!r.s)):rows;
 const up=ok.filter(r=>r.ch>0).length,dn=ok.filter(r=>r.ch<0).length,lastD=ok.map(r=>r.d).sort().at(-1);
 $('wSum').innerHTML=ok.length?`${codes.length} 檔・上漲 <b class="up">${up}</b>・下跌 <b class="dn">${dn}</b>・平盤 ${ok.length-up-dn}${lastD?'・收盤日 '+esc(lastD):''}`:'';
 const cust=wSort==='custom';
 const head=`<tr>${W_COLS.map(([k,t])=>k?`<th><button class="wth${wSort===k?' on':''}" data-sort="${k}">${t}<i>${wSort===k?(wDir>0?(k==='rank'?'▲':'▼'):(k==='rank'?'▼':'▲')):'⇅'}</i></button></th>`:`<th>${t}</th>`).join('')}</tr>`;
 const body=list.map((r,i)=>{
  const act=`<td class="wa">${cust?`<button data-up="${esc(r.c)}" ${i===0?'disabled':''} aria-label="往上移">↑</button><button data-dn="${esc(r.c)}" ${i===list.length-1?'disabled':''} aria-label="往下移">↓</button>`:''}<button data-wpick="${esc(r.c)}" class="wpk" title="加到其他組合" aria-label="${esc(r.c)} 加到其他組合">★</button><button data-rm="${esc(r.c)}" aria-label="移除 ${esc(r.c)}">✕</button></td>`;
  if(!r.s){const pend=prefs.pending?.[r.c];return`<tr class="wna"><td class="wr">—</td><td class="wn"><div><b>${esc(nm[r.c]?.name||SEED_NAMES[r.c]||r.c)}</b><span>${esc(r.c)}</span></div></td><td colspan="10" class="wmiss">${pend?'資料抓取中，大約 5–10 分鐘後出現':`還沒有資料（下次盤後更新會抓） <button class="pri" data-add="${esc(r.c)}">加入追蹤</button>`}</td>${act}</tr>`}
  const R=r.R,lim=r.chp>=.095?'lu':r.chp<=-.095?'ld':'',pz=r.pez;
  const mom=!r.md?'<span class="wbx na">—</span>':`<span class="wbx ${r.md.g?'u':'d'}" title="${r.md.g?'營運成長，可以研究':'營運走下坡，建議先避開'}（近四季 EPS 比前四季）">${r.md.t}${r.md.v!=null?' '+fmt(Math.abs(r.md.v*100),1):''}</span>`;
  const ach=r.ach==null?'<span class="wbx na">—</span>':`${r.hi?'<em class="whi">↑ 月營收創新高</em>':''}<span class="wbx ${r.ach>=105?'u':r.ach<95?'d':'n'}" title="${r.am} 月營收 ÷ 推估值（去年同月 × 推估成長率）">${r.ach>=105?'優於預期':r.ach<95?'低於預期':'符合預期'} ${fmt(r.ach)}</span>`;
  return`<tr class="wrow" data-c="${esc(r.c)}" tabindex="0" role="link" aria-label="${esc(r.s.name)} ${esc(r.c)}，看個股研究">
  <td class="wr num">${r.rank}</td>
  <td class="wn">${candle(...r.k)}<div><b>${esc(r.s.name)}</b><span>${esc(r.c)}${r.s.etf?'・ETF':''}</span></div></td>
  <td class="num wpx"><span class="${lim||cls(r.ch)}">${fmt(R.last,pxd(R.last))}</span></td>
  <td class="num wch ${cls(r.ch)}"><b>${r.ch>0?'▲':r.ch<0?'▼':''}${fmt(Math.abs(r.ch),pxd(R.last))}</b><span>${pct(r.chp,2)}</span></td>
  <td><span class="whex" style="--sc:${ballC(R.score)}" title="${R.label}"><b class="num">${R.score}</b></span></td>
  <td>${pz.z==null?'<span class="wpe na">無法判斷</span>':(()=>{const k=zoneOf(pz.z),c=ZN[k][1];return`<span class="wpe" style="color:${c};border-color:${c};background:color-mix(in srgb,${c} 14%,transparent)">${ZN[k][0]} ${fmt(pz.z,2)}</span>`})()}</td>
  <td class="num wy">${r.yl?fmt(r.yl,2):'—'}</td>
  <td>${mom}</td>
  <td class="wars">${arrow(r.eE[0],'今年')}${arrow(r.eE[1],'明年')}</td>
  <td class="wars">${arrow(r.eR[0],'今年')}${arrow(r.eR[1],'明年')}</td>
  <td class="wac">${ach}</td>
  <td class="wind">${esc(r.s.ind||'—')}</td>
  ${act}</tr>`}).join('');
 box.innerHTML=`<div class="wscroll"><table class="wt"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}
$('wGroups').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='wNew'){wEdit='new';renderWL();$('wName').value='';$('wName').focus();return}prefs.gi=+b.dataset.g;wEdit=null;saveW();renderWatch()};
function addW(q){
 const raw=String(q||'').trim();if(!raw)return;
 const c=normCode(findCode(raw)),g=G();
 if(!nameMap()[c]&&!validCode(c))return toast(`找不到「${raw}」，請輸入股票代號，例如 2603`);
 if(g.codes.includes(c))return toast(`${c} 已經在「${g.name}」裡`);
 g.codes.push(c);saveW();$('wq').value='';renderWatch();
 toast(nameMap()[c]?`已把 ${c} ${nameMap()[c].name} 加入「${g.name}」`:`已加入 ${c}；它還不在追蹤清單，按「加入追蹤」才會開始抓資料`);
}
$('wAdd').onclick=()=>addW($('wq').value);
$('wq').onkeydown=e=>{if(e.key==='Enter')addW($('wq').value)};
/* 自選股表格：欄位自由顯示/隱藏（第 1、2 欄與操作欄固定） */
function applyCols(){const h=(prefs.wHide||[]).filter(i=>i>=2&&i<W_COLS.length-1);let st=$('wColCss');if(!st){st=document.createElement('style');st.id='wColCss';document.head.appendChild(st)}
 st.textContent=h.map(i=>`.wt th:nth-child(${i+1}),.wt tr.wrow td:nth-child(${i+1})`).join(',')+(h.length?'{display:none}':'');
 const b=$('wColBox');if(b&&!b.hidden)renderCols()}
function renderCols(){const h=prefs.wHide||[];$('wColBox').innerHTML=`<b>要顯示的欄位</b>${W_COLS.map(([,t],i)=>i<2||i===W_COLS.length-1?'':`<label><input type="checkbox" data-col="${i}" ${h.includes(i)?'':'checked'}>${t.replace(/<br>/g,'')}</label>`).join('')}<button class="ghost" id="wColAll">全部顯示</button><button class="pri" id="wColDone">完成</button>`}
$('wCols').onclick=()=>{const b=$('wColBox');b.hidden=!b.hidden;if(!b.hidden)renderCols()};
$('wColBox').onchange=e=>{const i=+e.target.dataset.col;if(!(i>=0))return;const h=new Set(prefs.wHide||[]);e.target.checked?h.delete(i):h.add(i);prefs.wHide=[...h];savePrefs();applyCols()};
$('wColBox').onclick=e=>{if(e.target.id==='wColAll'){prefs.wHide=[];savePrefs();applyCols();renderCols()}if(e.target.id==='wColDone')$('wColBox').hidden=true};
applyCols();
$('wAll').onclick=e=>{const cs=W().slice();if(cs.length<2)return toast('這個組合的股票不到 2 檔，直接用每列的 ★ 加入就好');openPick(cs,e.currentTarget)};
$('wRen').onclick=()=>{wEdit='ren';renderWL();$('wName').value=G().name;$('wName').focus();$('wName').select()};
$('wCancel').onclick=()=>{wEdit=null;renderWL()};
function saveName(){const v=$('wName').value.trim().slice(0,20);if(!v){$('wName').focus();return}
 if(wEdit==='new'){prefs.groups.push({name:v,codes:[]});prefs.gi=prefs.groups.length-1;toast(`已建立組合「${v}」，現在可以加股票進去`)}else G().name=v;
 wEdit=null;saveW();renderWatch();if(prefs.groups[prefs.gi].codes.length===0)$('wq').focus()}
$('wSave').onclick=saveName;
$('wName').onkeydown=e=>{if(e.key==='Enter')saveName();if(e.key==='Escape')$('wCancel').click()};
$('wDel').onclick=()=>{if(prefs.groups.length<2)return;const i=prefs.gi,g=prefs.groups[i];prefs.groups.splice(i,1);prefs.gi=Math.max(0,i-1);saveW();renderWatch();
 toast(`已刪除組合「${g.name}」`,()=>{prefs.groups.splice(i,0,g);prefs.gi=i;saveW();renderWatch()})};
$('wSort').onchange=e=>{wSort=e.target.value;wDir=1;renderWL()};
$('wList').onclick=e=>{const b=e.target.closest('button');const g=G();
 if(b&&b.dataset.sort){const k=b.dataset.sort;if(wSort===k)wDir=-wDir;else{wSort=k;wDir=1}renderWL();return}
 if(b){if(b.dataset.add||b.dataset.wpick)return;
  const c=b.dataset.rm||b.dataset.up||b.dataset.dn,i=g.codes.indexOf(c);if(i<0)return;
  if(b.dataset.rm){g.codes.splice(i,1);saveW();renderWatch();toast(`已從「${g.name}」移除 ${c}`,()=>{g.codes.splice(i,0,c);saveW();renderWatch()});return}
  const j=b.dataset.up?i-1:i+1;if(j<0||j>=g.codes.length)return;[g.codes[i],g.codes[j]]=[g.codes[j],g.codes[i]];saveW();renderWatch();return}
 const r=e.target.closest('.wrow[data-c]');if(r){location.hash='stock';showStock(r.dataset.c);scrollTo(0,0)}};
$('wList').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('.wrow[data-c]'))e.target.click()};

/* ---------- 投資組合 ---------- */
const DEMO=[{id:'d1',date:'2025-03-12',code:'2330',side:'buy',qty:200,px:980,disc:.6},{id:'d2',date:'2025-08-05',code:'0050',side:'buy',qty:3000,px:48.5,disc:.6},{id:'d3',date:'2026-02-18',code:'2881',side:'buy',qty:1000,px:85,disc:.6}];
const fee=(amt,disc)=>Math.max(20,Math.floor(amt*0.001425*disc));
const tax=(amt,code)=>Math.floor(amt*(String(code).startsWith('00')?0.001:0.003));
const nameOf=(c,t)=>nameMap()[c]?.name||t?.name||c;
const priceOf=c=>prefs.prices[c]??CACHE[c]?.price?.c.at(-1)??null;
async function renderPort(){
 const demo=!trades.length,list=(demo?DEMO:trades).slice().sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.at||0)-(b.at||0));
 const need=[...new Set(list.map(t=>t.code))].filter(c=>!CACHE[c]&&nameMap()[c]);
 if(need.length){await Promise.all(need.map(getStock))}
 $('demoBanner').hidden=!demo;
 const H={};let realized=0;
 for(const t of list){const h=H[t.code]||(H[t.code]={code:t.code,name:nameOf(t.code,t),qty:0,cost:0});const amt=t.qty*t.px,f=fee(amt,t.disc??prefs.disc);
  if(t.side==='buy'){h.qty+=t.qty;h.cost+=amt+f}else{const q=Math.min(t.qty,h.qty);if(!q)continue;const avg=h.cost/h.qty;realized+=q*t.px-f-tax(q*t.px,t.code)-avg*q;h.cost-=avg*q;h.qty-=q}}
 const rows=Object.values(H).filter(h=>h.qty>0).map(h=>{const p=priceOf(h.code)??h.cost/h.qty,mv=p*h.qty,pl=mv-h.cost;return Object.assign(h,{p,mv,pl,ret:pl/h.cost,avg:h.cost/h.qty})}).sort((a,b)=>b.mv-a.mv);
 const mv=rows.reduce((a,h)=>a+h.mv,0),cost=rows.reduce((a,h)=>a+h.cost,0),pl=mv-cost;
 $('pSum').innerHTML=[['總市值',fmt(mv)],['總成本',fmt(cost)],['未實現損益',`<span class="${cls(pl)}">${pl>0?'+':''}${fmt(pl)}</span>`],['報酬率',`<span class="${cls(pl)}">${pct(cost?pl/cost:0,2)}</span>`],['已實現損益',`<span class="${cls(realized)}">${realized>0?'+':''}${fmt(realized)}</span>`],['持股檔數',rows.length]].map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join('');
 $('hold').innerHTML='<thead><tr><th>股票</th><th>股數</th><th>均價</th><th>現價</th><th>市值</th><th>損益</th><th>報酬率</th><th></th></tr></thead><tbody>'+(rows.map(h=>`<tr><td><b>${esc(h.code)}</b> ${esc(h.name)} <button class="hpick${inG(h.code).length?' in':''}" data-wpick="${esc(h.code)}" title="加入自選股" aria-label="${esc(h.code)} 加入自選股">${inG(h.code).length?'★':'☆'}</button></td><td>${fmt(h.qty)}</td><td>${fmt(h.avg,2)}</td><td><input class="pxedit" type="number" step="0.01" data-c="${esc(h.code)}" value="${+h.p.toFixed(2)}" aria-label="${esc(h.code)} 現價" ${demo?'disabled':''}></td><td>${fmt(h.mv)}</td><td class="${cls(h.pl)}">${h.pl>0?'+':''}${fmt(h.pl)}</td><td class="${cls(h.ret)}">${pct(h.ret,2)}</td><td>${demo?'':`<button class="del" data-hdel="${esc(h.code)}" aria-label="刪除 ${esc(h.code)} 這檔持股">刪除</button>`}</td></tr>`).join('')||'<tr><td colspan="7">目前沒有持股</td></tr>')+'</tbody>';
 $('alloc').innerHTML=rows.map(h=>`<div><span>${esc(h.name)}</span><i style="width:${h.mv/mv*100}%"></i><span class="num" style="text-align:end">${(h.mv/mv*100).toFixed(1)}%</span></div>`).join('')||'<p class="note">還沒有持股。</p>';
 $('log').innerHTML='<thead><tr><th>日期</th><th>股票</th><th>買賣</th><th>股數</th><th>成交價</th><th>費用＋稅</th><th></th></tr></thead><tbody>'+list.slice().reverse().map(t=>{const amt=t.qty*t.px,f=fee(amt,t.disc??prefs.disc)+(t.side==='sell'?tax(amt,t.code):0);return`<tr><td>${esc(t.date)}</td><td>${esc(t.code)} ${esc(nameOf(t.code,t))}</td><td class="${t.side==='buy'?'up':'dn'}">${t.side==='buy'?'買進':'賣出'}</td><td>${fmt(t.qty)}</td><td>${fmt(t.px,2)}</td><td>${fmt(f)}</td><td>${demo?'':`<button class="del" data-id="${esc(t.id)}">刪除</button>`}</td></tr>`}).join('')+'</tbody>';
}
$('hold').onchange=e=>{const i=e.target.closest('.pxedit');if(!i)return;const v=parseFloat(i.value);if(v>0)prefs.prices[i.dataset.c]=v;else delete prefs.prices[i.dataset.c];savePrefs();renderPort()};
$('hold').onclick=e=>{const b=e.target.closest('[data-hdel]');if(!b)return;const c=b.dataset.hdel,old=trades.slice(),n=old.filter(t=>t.code===c).length;
 trades=trades.filter(t=>t.code!==c);saveAll();renderPort();toast(`已刪除 ${nameOf(c)} 的持股（${n} 筆交易）`,()=>{trades=old;saveAll();renderPort()})};
$('log').onclick=e=>{const b=e.target.closest('.del');if(b)delTrade(b.dataset.id)};
$('tCode').onchange=async()=>{const c=findCode($('tCode').value);$('tCode').value=c||'';if(c&&nameMap()[c])await getStock(c);const p=priceOf(c);if(p&&!$('tPx').value)$('tPx').value=p};
$('tf').onsubmit=e=>{e.preventDefault();
 const t={date:$('tDate').value,code:findCode($('tCode').value),side:$('tSide').value,qty:Math.round(+$('tQty').value),px:+$('tPx').value,disc:+$('tDisc').value||1};
 if($('tName').value.trim())t.name=$('tName').value.trim();
 if(!t.code||!(t.qty>0)||!(t.px>0))return toast('請填好代號、股數和成交價');
 prefs.disc=t.disc;addTrade(t);toast(`已記錄：${t.side==='buy'?'買進':'賣出'} ${nameOf(t.code,t)} ${fmt(t.qty)} 股`);
 ['tCode','tName','tQty','tPx'].forEach(i=>$(i).value='')};
$('tDate').value=today;$('tDisc').value=prefs.disc;

/* ---------- 自己新增追蹤股票 ---------- */
const GH=(window.GH_REPO||(location.hostname.endsWith('.github.io')?location.hostname.split('.')[0]+'/'+location.pathname.split('/')[1]:'')).split('/');
const ghToken=()=>{try{return localStorage.getItem('sb.ghToken')||''}catch(e){return''}};
const normCode=c=>String(c||'').trim().toUpperCase();
const validCode=c=>/^\d{4,6}[A-Z]?$/.test(c);
function showAdd(code){const b=$('addBox');if(!code||!validCode(normCode(code))){b.hidden=true;return}
 code=normCode(code);const pend=prefs.pending?.[code];
 b.innerHTML=pend?`<span>${esc(code)} 已加入追蹤，資料抓取中，大約 5–10 分鐘後出現。</span>`:`<span>${esc(code)} 還沒在追蹤清單裡。</span><button class="pri" data-add="${esc(code)}">加入追蹤，幫我抓資料</button>`;b.hidden=false}
function renderGh(){$('ghState').textContent=!GH[1]?'無法判斷 repository，請在 config.js 填 GH_REPO。':ghToken()?`已設定金鑰，新增的股票會寫入 ${GH.join('/')}。`:'尚未設定金鑰。'}
function renderPending(){const p=prefs.pending||{},ks=Object.keys(p);
 $('pending').innerHTML=ks.length?'抓取中：'+ks.map(c=>`${esc(c)}（${Math.max(1,Math.round((Date.now()-p[c])/60000))} 分鐘前加入）`).join('、'):''}
async function addTrack(code){
 code=normCode(code);
 if(!validCode(code))return toast('代號格式不對，例如 2603 或 00878');
 if(nameMap()[code]){showStock(code);return toast(code+' 已經在追蹤清單裡')}
 if(!GH[1])return toast('無法判斷 repository，請在 config.js 填 GH_REPO');
 const tk=ghToken();
 if(!tk){location.hash='stock';$('trackSetup').open=true;$('newCode').value=code;$('ghTk').focus();$('trackSetup').scrollIntoView({behavior:'smooth'});return toast('第一次使用要先設定 GitHub 金鑰，存好就會自動加入')}
 const api=`https://api.github.com/repos/${GH[0]}/${GH[1]}/contents/scripts/universe.txt`;
 const h={Authorization:'Bearer '+tk,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
 const why=(st,w)=>st===401?'金鑰無效或已過期':st===403||st===404?(w?'金鑰沒有寫入權限（Contents 要選 Read and write）':'金鑰沒有這個 repository 的權限'):st===409||st===422?'清單剛好被更新，請再按一次':'GitHub 回應 '+st;
 toast('正在加入 '+code+'…');
 try{
  const r=await fetch(api+'?ref=main',{headers:h,cache:'no-store'});if(!r.ok)throw new Error(why(r.status));
  const f=await r.json(),txt=new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\s/g,'')),c=>c.charCodeAt(0)));
  if(!txt.split('\n').some(l=>l.split('#')[0].trim()===code)){
   const nt=txt.replace(/\s*$/,'\n')+code+'\n',bytes=new TextEncoder().encode(nt);let bin='';bytes.forEach(b=>bin+=String.fromCharCode(b));
   const w=await fetch(api,{method:'PUT',headers:h,body:JSON.stringify({message:'追蹤新股票 '+code,content:btoa(bin),sha:f.sha,branch:'main'})});
   if(!w.ok)throw new Error(why(w.status,true));
  }
  prefs.pending=Object.assign({},prefs.pending,{[code]:Date.now()});
  if(!W().includes(code))W().push(code);
  saveW();renderWatch();renderPending();showAdd(code);$('newCode').value='';pollPending();
  toast(`已加入 ${code}，大約 5–10 分鐘後資料會出現，這個頁面會自動更新`);
 }catch(e){toast('加入失敗：'+(e.message||'網路錯誤'))}
}
let pollT=null;
function pollPending(){if(pollT||!Object.keys(prefs.pending||{}).length)return;
 pollT=setInterval(async()=>{const p=prefs.pending||{};if(!Object.keys(p).length){clearInterval(pollT);pollT=null;return}
  await loadIndex();const nm=nameMap();let changed=false;
  for(const c of Object.keys(p)){
   if(nm[c]){delete p[c];changed=true;delete CACHE[c];toast(`${c} ${nm[c].name} 的資料已經好了`);if($('q').value.trim().toUpperCase()===c)showStock(c)}
   else if(Date.now()-p[c]>40*60000){delete p[c];changed=true;toast(`${c} 等了 40 分鐘還沒有資料：可能代號不存在，或到 GitHub 的 Actions 頁面看「盤後更新」是否失敗`)}
  }
  if(changed){prefs.pending=p;savePrefs();renderWatch()}renderPending()},60000)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(b)addTrack(b.dataset.add)});
$('newGo').onclick=()=>addTrack($('newCode').value);
$('newCode').onkeydown=e=>{if(e.key==='Enter')addTrack($('newCode').value)};
$('ghSave').onclick=()=>{const v=$('ghTk').value.trim();if(!v)return;try{localStorage.setItem('sb.ghToken',v)}catch(e){}$('ghTk').value='';renderGh();toast('金鑰已儲存在這台裝置');const c=normCode($('newCode').value);if(validCode(c))addTrack(c)};
$('ghClear').onclick=()=>{try{localStorage.removeItem('sb.ghToken')}catch(e){}renderGh();toast('已清除金鑰')};
renderGh();renderPending();pollPending();

/* ---------- 大盤 ---------- */
let MK=null,mkLoading=null;const MS={tab:'pe',yr:5,kp:'D',tr:250,side:'sect',K:{}};
const ZN=[['便宜','var(--b1)'],['低估','var(--b2)'],['合理','var(--b3)'],['偏貴','var(--b4)'],['昂貴','var(--b5)']];
// 大盤評價：> 1.0 昂貴、0.5～1.0 偏貴、−0.5～0.5 合理、−1.0～−0.5 低估、< −1.0 便宜
const MZ=[-1,-.5,.5,1];
const zoneOf=z=>z<MZ[0]?0:z<MZ[1]?1:z<=MZ[2]?2:z<=MZ[3]?3:4;
const stZone=zoneOf; // 全站同一套位階標準（大盤、個股、族群）
async function loadMarket(){if(MK)return MK;if(!mkLoading)mkLoading=fetch('data/market.json?'+Date.now()).then(r=>r.ok?r.json():null).catch(()=>null);MK=await mkLoading;mkLoading=null;return MK}
// 本益比統計區間：近 N 年月資料的平均與標準差
function peStat(yr){const P=MK.pe,k=Math.min(P.pe.length,yr*12),a=P.pe.slice(-k),mu=a.reduce((x,y)=>x+y,0)/a.length,sd=Math.sqrt(a.reduce((x,y)=>x+(y-mu)**2,0)/a.length)||1,now=a.at(-1);
 return{k,a,m:P.m.slice(-k),idx:P.idx.slice(-k),mu,sd,now,z:(now-mu)/sd,lv:MZ.map(k=>mu+k*sd)}}
async function renderMarket(){
 if(!MK){await loadMarket();if(!MK){$('mHead').innerHTML='<span class="note">大盤資料還沒準備好：下次盤後自動更新後就會出現。</span>';return}}
 const h=MK.head||{},S=MK.pe?peStat(MS.yr):null;
 $('mHead').innerHTML=`<div class="mt"><h2>大盤<small>加權指數</small></h2><span class="mpx num ${cls(h.chg)}">${fmt(h.close,2)}</span><span class="mch ${cls(h.chg)}">${h.chg>0?'▲':h.chg<0?'▼':''}${fmt(Math.abs(h.chg),2)}（${h.pct>0?'+':''}${fmt(h.pct,2)}%）</span></div>
 <dl><div><dt>資料日期</dt><dd>${esc((h.date||'').replaceAll('-','/'))}</dd></div><div><dt>成交金額</dt><dd>${fmt(h.value)} 億</dd></div><div><dt>成交股數</dt><dd>${fmt(h.shares,1)} 億股</dd></div>${S?`<div><dt>大盤本益比</dt><dd>${fmt(S.now,2)}</dd></div><div><dt>本益比位階(${MS.yr}年)</dt><dd style="color:${ZN[zoneOf(S.z)][1]}">${ZN[zoneOf(S.z)][0]} ${S.z>0?'+':''}${S.z.toFixed(2)}</dd></div>`:''}</dl>`;
 renderGauge(S);renderMList();if(!GR)loadGroups().then(()=>{if(GR&&MS.side==='sect')renderMList()});
 document.querySelectorAll('#mTabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===MS.tab));
 document.querySelectorAll('[data-mt]').forEach(d=>d.hidden=d.dataset.mt!==MS.tab);
 if(MS.tab==='pe')drawPE(S);if(MS.tab==='k')drawMK();if(MS.tab==='tr')drawMTrend();
}
// 大盤評價溫度計：五區間分界 −1σ／−0.5σ／+0.5σ／+1σ，兩端各延伸到 ±2σ
const TZ=['過冷','低溫','正常','微熱','過熱'];
function renderGauge(S,G=$('mGauge')){if(!S){G.innerHTML='<p class="note">本益比資料下次更新後出現</p>';return}
 const tx=110,yt=18,yb=176,tw=24,br=22,by=yb+br-4,lo=S.mu-2*S.sd,hi=S.mu+2*S.sd,Y=v=>yb-(yb-yt)*clamp((v-lo)/(hi-lo),0,1);
 const ed=[lo,...S.lv,hi],z=zoneOf(S.z),c=ZN[z][1];let g=`<defs><clipPath id="tclip${G.id}"><rect x="${tx-tw/2}" y="${yt-tw/2}" width="${tw}" height="${yb-yt+tw}" rx="${tw/2}"/><circle cx="${tx}" cy="${by}" r="${br}"/></clipPath></defs>`;
 // 管身底色＋五區間色帶
 g+=`<rect x="${tx-tw/2-3}" y="${yt-tw/2-3}" width="${tw+6}" height="${yb-yt+tw+6}" rx="${tw/2+3}" fill="var(--card)" stroke="var(--mut)" stroke-opacity=".5" stroke-width="1.5"/><circle cx="${tx}" cy="${by}" r="${br+3}" fill="var(--card)" stroke="var(--mut)" stroke-opacity=".5" stroke-width="1.5"/><rect x="${tx-tw/2-1.5}" y="${yb-2}" width="${tw+3}" height="8" fill="var(--card)"/>`;
 let bands='';for(let i=0;i<5;i++)bands+=`<rect x="${tx-tw/2}" y="${Y(ed[i+1])}" width="${tw}" height="${Y(ed[i])-Y(ed[i+1])}" fill="${ZN[i][1]}" opacity=".22"/>`;
 const my=Y(S.now);
 g+=`<g clip-path="url(#tclip${G.id})">${bands}<rect x="${tx-6}" y="${my}" width="12" height="${by-my}" rx="6" fill="${c}"/><circle cx="${tx}" cy="${by}" r="${br-5}" fill="${c}"/></g>`;
 // 區間名稱（左）與分界刻度（右）
 for(let i=0;i<5;i++){const ym=(Y(ed[i])+Y(ed[i+1]))/2;g+=`<text x="${tx-tw/2-12}" y="${ym+5}" style="font-size:${i===z?15:13}px" font-weight="${i===z?700:500}" fill="${ZN[i][1]}" text-anchor="end">${TZ[i]}</text>`}
 S.lv.forEach(v=>{const y=Y(v);g+=`<line x1="${tx+tw/2+4}" x2="${tx+tw/2+14}" y1="${y}" y2="${y}" stroke="var(--mut)" stroke-width="1.5"/><text x="${tx+tw/2+18}" y="${y+4}" font-size="12" fill="var(--mut)">${v.toFixed(2)}</text>`});
 // 目前位置指示
 g+=`<path d="M${tx-tw/2-4},${my}l-7,-5v10z" fill="var(--ink)"/>`;
 g+=`<text x="252" y="104" style="font-size:36px" font-weight="700" fill="var(--ink)" text-anchor="middle" font-family="Inter">${S.z>0?'+':''}${S.z.toFixed(2)}</text><text x="252" y="124" font-size="12" fill="var(--mut)" text-anchor="middle">本益比位階</text><text x="252" y="140" font-size="12" fill="var(--mut)" text-anchor="middle">（標準差）</text>`;
 G.innerHTML=`<svg class="gsvg" viewBox="0 0 320 222" role="img" aria-label="大盤評價溫度計：${TZ[z]}">${g}</svg><div class="gver" style="color:${c}">大盤評價：${TZ[z]}</div><div class="note">本益比 ${fmt(S.now,2)}・近 ${MS.yr} 年平均 ${fmt(S.mu,2)}</div>`}
function drawPE(S){const svg=$('mPE');document.querySelectorAll('#mYr button').forEach(b=>b.classList.toggle('on',+b.dataset.y===MS.yr));
 if(!S||S.k<6){svg.innerHTML='';$('mPos').textContent='';$('mBandNote').textContent='本益比歷史資料還在累積中，下次盤後自動更新後補齊。';$('mPETbl').innerHTML='';return}
 const z=zoneOf(S.z),pos=$('mPos');pos.style.color=ZN[z][1];pos.textContent=`本益比位階(${MS.yr}年)：${ZN[z][0]}・${TZ[z]} ${S.z>0?'+':''}${S.z.toFixed(2)}`;
 const W=svg.clientWidth||700,H=svg.clientHeight||380;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 const L=8,R=W-46,T=10,B=H-24,n=S.k,a=S.a;
 const mx=Math.max(...a,S.lv[3]+S.sd*.6),mn=Math.min(...a,S.lv[0]-S.sd*.6),X=i=>L+(R-L)*i/(n-1),Y=v=>T+(B-T)*(1-(v-mn)/(mx-mn));
 const ed=[mn,...S.lv,mx];let g='';
 for(let i=0;i<5;i++)g+=`<rect x="${L}" y="${Y(ed[i+1])}" width="${R-L}" height="${Y(ed[i])-Y(ed[i+1])}" fill="${ZN[i][1]}" opacity=".32"><title>${ZN[i][0]}（溫度計：${TZ[i]}）：${i?ed[i].toFixed(2):'—'} ～ ${i<4?ed[i+1].toFixed(2):'—'}</title></rect>`;
 g+=`<line x1="${L}" x2="${R}" y1="${Y(S.mu)}" y2="${Y(S.mu)}" stroke="var(--ink)" stroke-dasharray="5 4" opacity=".45"/>`;
 [mn,...S.lv.slice(0,2),S.mu,...S.lv.slice(2),mx].forEach((v,i)=>g+=`<text x="${R+5}" y="${Y(v)+(i===0?-2:i===6?10:4)}" font-size="11" fill="var(--mut)">${v.toFixed(1)}</text>`);
 const nl=Math.max(2,Math.min(6,Math.floor((R-L)/110)));for(let j=0;j<nl;j++){const i=Math.round((n-1)*j/(nl-1));g+=`<text x="${X(i)}" y="${H-6}" font-size="11" fill="var(--mut)" text-anchor="${j===0?'start':j===nl-1?'end':'middle'}">${esc(S.m[i].replace('-','/'))}</text>`}
 const d=a.map((v,i)=>(i?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1)).join('');
 g+=`<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${X(n-1)}" cy="${Y(S.now)}" r="4.5" fill="var(--up)" stroke="var(--card)" stroke-width="1.5"/>`;
 svg.innerHTML=g+`<line class="cx" y1="${T}" y2="${B}" stroke="var(--mut)" stroke-dasharray="3 3" opacity="0"/><circle class="cd" r="4" fill="var(--blue2)" opacity="0"/>`;
 const tip=i=>{const zz=(a[i]-S.mu)/S.sd;$('mPETip').innerHTML=`${esc(S.m[i].replace('-','/'))}　本益比 <b>${a[i].toFixed(2)}</b>　<span style="color:${ZN[zoneOf(zz)][1]};font-weight:600">${ZN[zoneOf(zz)][0]} ${zz>0?'+':''}${zz.toFixed(2)}</span>　加權指數 ${fmt(S.idx[i],0)}`};tip(n-1);
 svg.onpointermove=e=>{const r=svg.getBoundingClientRect(),i=clamp(Math.round(((e.clientX-r.left)*W/r.width-L)/(R-L)*(n-1)),0,n-1),cx=svg.querySelector('.cx'),cd=svg.querySelector('.cd');
  cx.setAttribute('x1',X(i));cx.setAttribute('x2',X(i));cx.setAttribute('opacity',1);cd.setAttribute('cx',X(i));cd.setAttribute('cy',Y(a[i]));cd.setAttribute('opacity',1);tip(i)};
 svg.onpointerleave=()=>{svg.querySelector('.cx').setAttribute('opacity',0);svg.querySelector('.cd').setAttribute('opacity',0);tip(n-1)};
 $('mBandNote').textContent=`五個區間＝近 ${MS.yr} 年（${S.k} 個月）本益比的平均 ${S.mu.toFixed(2)} 倍，依標準差切分（−1σ／−0.5σ／+0.5σ／+1σ，σ＝${S.sd.toFixed(2)}）：低於 ${S.lv[0].toFixed(2)} 便宜、${S.lv[0].toFixed(2)}–${S.lv[1].toFixed(2)} 低估、${S.lv[1].toFixed(2)}–${S.lv[2].toFixed(2)} 合理、${S.lv[2].toFixed(2)}–${S.lv[3].toFixed(2)} 偏貴、高於 ${S.lv[3].toFixed(2)} 昂貴。位階＝（目前本益比 − 平均）÷ 標準差。`;
 const P=MK.pe,rows=[];for(let i=P.m.length-1;i>=Math.max(0,P.m.length-24);i--){const zz=(P.pe[i]-S.mu)/S.sd;rows.push(`<tr><td>${esc(P.m[i].replace('-','/'))}${i===P.m.length-1?' <span class="tag">本月</span>':''}</td><td class="num">${P.pe[i].toFixed(2)}</td><td style="color:${ZN[zoneOf(zz)][1]};font-weight:600">${ZN[zoneOf(zz)][0]}</td><td class="num">${fmt(P.idx[i],2)}</td></tr>`)}
 $('mPETbl').innerHTML=`<thead><tr><th>年月</th><th>本益比（倍）</th><th>位階（${MS.yr}年）</th><th>加權指數（月底）</th></tr></thead><tbody>${rows.join('')}</tbody>`;
 $('mMem').innerHTML=(P.members||[]).map(x=>`${esc(x.name)} ${esc(x.code)}（${x.w}%）`).join('、')+'。成分股依目前市值選出、權重為目前市值占比；市值用收盤價 × 目前已發行股數估算，虧損公司當月不列入。';
}
function mkBars(){const T=MK.taiex;return T.d.map((d,i)=>({d,d2:d,o:T.o[i],h:Math.max(T.h[i],T.o[i],T.c[i]),l:Math.min(T.l[i],T.o[i],T.c[i]),c:T.c[i],v:T.v[i]}))}
const MKR={D:[['3月',66],['6月',125],['1年',250],['2年',500]],W:[['1年',52],['3年',156],['5年',260]],M:[['3年',36],['5年',60],['全部',1e4]]};
function drawMK(){const svg=$('mK');if(!MK.taiex){svg.innerHTML='';return}
 const B0=mkBars(),k=MS.kp,B=k==='D'?B0:groupBars(B0,k==='W'?weekKey:d=>d.slice(0,7));
 if(!MS.K[k]){const wide=(svg.clientWidth||600)>=700;MS.K[k]={n:{D:wide?250:66,W:wide?156:52,M:60}[k],end:0}}
 const ym=d=>d.slice(0,7).replace('-','/'),md=d=>d.slice(5).replace('-','/');
 document.querySelectorAll('#mKP button').forEach(b=>b.classList.toggle('on',b.dataset.p===k));
 const sync=()=>{const st=MS.K[k];$('mKR').innerHTML=MKR[k].map(([t,v])=>`<button data-v="${v}" class="${Math.min(v,B.length)===st.n&&!st.end?'on':''}">${t}</button>`).join('')+`<button data-z="1.5" aria-label="拉遠">－</button><button data-z="0.67" aria-label="拉近">＋</button>`+(st.end>0?`<button data-z="0">最新 ›</button>`:'')};
 const o={st:MS.K[k],mas:k==='D'?[5,20,60]:k==='W'?[5,10,20]:[3,6,12],panes:['vol'],vUnit:'億元',dlab:k==='D'?((d,n)=>n>260?ym(d):md(d)):ym,
  dname:k==='D'?x=>x.d:k==='W'?x=>'週 '+md(x.k)+'–'+md(x.d2):x=>x.k.replace('-',' 年 ')+' 月',
  info:(a,b,n,len)=>{$('mKInfo').textContent=`${a.replaceAll('-','/')} – ${b.replaceAll('-','/')}，${n} 根${n<len?'（可拖曳看更早）':''}`},sync};
 kChart(svg,B,o);sync();
 $('mKR').onclick=e=>{const t=e.target.closest('button');if(!t)return;const st=MS.K[k];
  if(t.dataset.v){st.n=+t.dataset.v;st.end=0}else if(t.dataset.z==='0')st.end=0;else{const z=+t.dataset.z,c=st.end+st.n/2;st.n=Math.max(10,st.n*z);st.end=c-st.n/2}kChart(svg,B,o);sync()}}
// 期間型圖表的縮放：拖曳平移、Ctrl／⌘＋滾輪或雙指縮放、框選放大、雙擊還原（g 提供目前的 n／end 與重畫）
function rangeZoom(svg,g){svg._rg=g;const S=()=>svg._rg.get();
 let tb=svg.nextElementSibling;while(tb&&tb.id&&tb.classList.contains('stip'))tb=tb.nextElementSibling;
 if(!svg._rtb){svg._rtb=document.createElement('div');svg._rtb.className='sczt';svg.after(svg._rtb)}
 const st=S(),zoomed=st.end>0||st.n!==st.def;svg._rtb.innerHTML=`<button data-zz="out" aria-label="縮小">－</button><button data-zz="in" aria-label="放大">＋</button><button data-zz="box" class="${svg._box?'on':''}" title="開啟後在圖上拖曳框選要放大的區間">⬚ 框選</button>${zoomed?'<button data-zz="reset">重設</button>':''}<span class="note">拖曳平移・Ctrl／⌘＋滾輪縮放・雙擊還原</span>`;
 svg._rtb.onclick=e=>{const b=e.target.closest('[data-zz]');if(!b)return;const k=b.dataset.zz,t=S();if(k==='box'){svg._box=!svg._box;svg.style.cursor=svg._box?'crosshair':'';svg._rg.set(t.n,t.end);return}
  if(k==='reset')return svg._rg.set(t.def,0);const nn=clamp(Math.round(t.n*(k==='in'?.67:1.5)),10,t.len),c=t.end+t.n/2;svg._rg.set(nn,c-nn/2)};
 if(svg._rzb)return;svg._rzb=1;const P=new Map();let d=null,pin=null;
 const fx=e=>{const r=svg.getBoundingClientRect(),vb=svg.viewBox.baseVal;return(e.clientX-r.left)*vb.width/r.width};
 const frac=x=>{const t=S();return clamp((x-t.L)/(t.R-t.L),0,1)};
 const set=(n,end)=>{const t=S();n=clamp(Math.round(n),10,t.len);svg._rg.set(n,clamp(Math.round(end),0,t.len-n))};
 svg.addEventListener('pointerdown',e=>{P.set(e.pointerId,fx(e));try{svg.setPointerCapture(e.pointerId)}catch(_){}const t=S();
  if(P.size===2){const [a,b]=[...P.values()];pin={d0:Math.abs(a-b)||1,n:t.n,end:t.end,f:frac((a+b)/2)};d=null;return}d={x0:fx(e),n:t.n,end:t.end,moved:false}});
 svg.addEventListener('pointermove',e=>{if(!P.has(e.pointerId))return;P.set(e.pointerId,fx(e));const t=S();
  if(pin&&P.size===2){const [a,b]=[...P.values()],nn=pin.n*pin.d0/(Math.abs(a-b)||1);set(nn,pin.end+(pin.n-nn)*(1-pin.f));return}
  if(d&&P.size===1){const x=fx(e);if(Math.abs(x-d.x0)>4)d.moved=true;if(!d.moved)return;
   if(svg._box){let br=svg.querySelector('.rzb');if(!br){br=document.createElementNS('http://www.w3.org/2000/svg','rect');br.setAttribute('class','rzb');br.setAttribute('fill','var(--b2)');br.setAttribute('opacity','.18');br.setAttribute('y',0);br.setAttribute('height',svg.viewBox.baseVal.height);svg.appendChild(br)}
    const a=clamp(Math.min(d.x0,x),t.L,t.R),b=clamp(Math.max(d.x0,x),t.L,t.R);br.setAttribute('x',a);br.setAttribute('width',b-a);return}
   set(d.n,d.end+(x-d.x0)/(t.R-t.L)*d.n)}});
 const up=e=>{const t=S();if(d&&d.moved&&svg._box&&P.size===1){const f0=frac(Math.min(d.x0,fx(e))),f1=frac(Math.max(d.x0,fx(e))),nn=Math.round((f1-f0)*t.n);svg._box=false;svg.style.cursor='';if(nn>=10){const right=t.end+t.n*(1-f1);set(nn,right)}else set(t.n,t.end)}
  P.delete(e.pointerId);if(P.size<2)pin=null;if(!P.size)d=null};
 svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
 svg.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const t=S(),f=frac(fx(e)),nn=clamp(t.n*Math.exp(e.deltaY*.01),10,t.len);set(nn,t.end+(t.n-nn)*(1-f))},{passive:false});
 svg.addEventListener('dblclick',()=>{const t=S();set(t.def,0)})}
function drawMTrend(){const svg=$('mTrend'),T=MK.taiex;if(!T){svg.innerHTML='';return}
 document.querySelectorAll('#mTR button').forEach(b=>b.classList.toggle('on',+b.dataset.n===MS.tr));
 const W=svg.clientWidth||700,H=svg.clientHeight||380;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 const len=T.c.length;MS.trN=clamp(Math.round(MS.trN??MS.tr),10,len);MS.trEnd=clamp(Math.round(MS.trEnd||0),0,len-MS.trN);const n=MS.trN,s0=len-MS.trEnd-n,c=T.c.slice(s0,s0+n),ds=T.d.slice(s0,s0+n),mN=MS.tr>=750?240:60,ma=sma(T.c,mN).slice(s0,s0+n);
 const all=c.concat(ma.filter(x=>x)),mx=Math.max(...all),mn=Math.min(...all),pad=(mx-mn)*.08||1,L=8,R=W-56,Tp=10,B=H-22;
 const X=i=>L+(R-L)*i/(n-1),Y=p=>Tp+(B-Tp)*(1-(p-mn+pad)/(mx-mn+2*pad)),path=a=>a.map((p,i)=>p==null?'':(a[i-1]==null?'M':'L')+X(i).toFixed(1)+','+Y(p).toFixed(1)).join('');
 const ch=c[n-1]/c[0]-1,col=ch>=0?'var(--up)':'var(--dn)';let g='';
 for(let k=0;k<=4;k++){const p=mn-pad+(mx-mn+2*pad)*k/4,y=Y(p);g+=`<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${R+6}" y="${y+4}" font-size="11" fill="var(--mut)">${fmt(p)}</text>`}
 const nl=Math.max(2,Math.min(6,Math.floor((R-L)/100)));for(let j=0;j<nl;j++){const i=Math.round((n-1)*j/(nl-1));g+=`<text x="${X(i)}" y="${H-5}" font-size="11" fill="var(--mut)" text-anchor="${j===0?'start':j===nl-1?'end':'middle'}">${esc(n>260?ds[i].slice(0,7).replace('-','/'):ds[i].slice(5).replace('-','/'))}</text>`}
 let hi=0,lo=0;c.forEach((x,i)=>{if(x>c[hi])hi=i;if(x<c[lo])lo=i});
 svg.innerHTML=`<defs><linearGradient id="mgf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>`+g+
  `<path d="${path(c)}L${X(n-1)},${B}L${X(0)},${B}Z" fill="url(#mgf)"/><path d="${path(c)}" fill="none" stroke="${col}" stroke-width="2"/><path d="${path(ma)}" fill="none" stroke="#f0a400" stroke-width="1.5" stroke-dasharray="6 4"/>`+
  `<circle cx="${X(hi)}" cy="${Y(c[hi])}" r="3.5" fill="var(--up)"/><circle cx="${X(lo)}" cy="${Y(c[lo])}" r="3.5" fill="var(--dn)"/><line class="cx" y1="${Tp}" y2="${B}" stroke="var(--mut)" stroke-dasharray="3 3" opacity="0"/>`;
 const tip=i=>{$('mTrTip').innerHTML=`${esc(ds[i])}　收盤 <b>${fmt(c[i],2)}</b>　成交 ${fmt(T.v[s0+i])} 億${ma[i]?`　<span style="color:#f0a400">${mN===60?'季線':'年線'} ${fmt(ma[i],0)}</span>`:''}`};tip(n-1);
 svg.onpointermove=e=>{const r=svg.getBoundingClientRect(),i=clamp(Math.round(((e.clientX-r.left)*W/r.width-L)/(R-L)*(n-1)),0,n-1),cx=svg.querySelector('.cx');cx.setAttribute('x1',X(i));cx.setAttribute('x2',X(i));cx.setAttribute('opacity',1);tip(i)};
 svg.onpointerleave=()=>{svg.querySelector('.cx').setAttribute('opacity',0);tip(n-1)};
 rangeZoom(svg,{get:()=>({n:MS.trN,end:MS.trEnd,len,L,R,def:Math.min(MS.tr,len)}),set:(nn,e)=>{MS.trN=nn;MS.trEnd=e;drawMTrend()}});
 $('mTrNote').innerHTML=`${esc(ds[0])} 到 ${esc(ds[n-1])}：從 ${fmt(c[0],0)} 到 ${fmt(c[n-1],0)}，<b class="${cls(ch)}">${pct(ch)}</b>；期間最高 <span class="up">${fmt(c[hi],0)}</span>（${esc(ds[hi])}）、最低 <span class="dn">${fmt(c[lo],0)}</span>（${esc(ds[lo])}）。虛線為${mN===60?' 60 日均線（季線）':' 240 日均線（年線）'}，收盤${c[n-1]>=ma[n-1]?'在線上':'跌破此線'}。`}
function renderMList(){document.querySelectorAll('#mSTabs button').forEach(b=>b.classList.toggle('on',b.dataset.s===MS.side));
 const L=$('mList'),N=$('mListNote');
 if(MS.side==='sect'&&GR&&GR.groups&&GR.groups.some(g=>gInd(g)&&g.val!=null)){
  // 類股漲跌：用族群頁的產業分類（上市＋上櫃），依成交金額排序
  const G=GR.groups.filter(g=>gInd(g)&&g.val!=null),tot=G.reduce((a,g)=>a+g.val,0),G0=G.filter(g=>g.val0!=null),tot0=G0.reduce((a,g)=>a+g.val0,0);
  const rows=[...G].sort((a,b)=>b.val-a.val),sh=MS.sectAll?rows:rows.slice(0,12);
  L.innerHTML=`<table><thead><tr><th>產業</th><th>指數<br>漲跌幅</th><th>成交金額<br>（億）</th><th>今日／<br>昨日比重</th>${G.some(g=>g.pt!=null)?'<th>貢獻<br>指數點數</th>':''}</tr></thead><tbody>${sh.map(g=>`<tr data-gid="${esc(g.id)}" title="看族群"><td>${esc(g.name)}<small>${g.tab}</small></td><td class="num ${cls(g.pct)}">${g.pct>0?'+':''}${fmt(g.pct,2)}%</td><td class="num">${fmt(g.val,2)}</td><td class="num">${fmt(g.val/tot*100,2)}%${g.val0!=null&&tot0?`<small>昨 ${fmt(g.val0/tot0*100,2)}%</small>`:''}</td>${G.some(o=>o.pt!=null)?`<td class="num ${cls(g.pt)}">${g.pt==null?'—':(g.pt>0?'+':'')+fmt(g.pt,1)}</td>`:''}</tr>`).join('')}</tbody></table>${rows.length>12?`<button class="ghost msall" id="mSectAll">${MS.sectAll?'收合，只看前 12 類':`顯示全部 ${rows.length} 類`}</button>`:''}`;
  N.textContent=`${(GR.date||'').replaceAll('-','/')}・成交金額${MS.sectAll?'':'前 12 類'}・分類同族群頁（上市＋上櫃 ${rows.length} 個產業，依證交所／櫃買中心產業別）・比重＝該類成交金額 ÷ ${rows.length} 類合計 ${fmt(tot,0)} 億・指數漲跌幅＝族群市值加權指數。${G.some(g=>g.pt!=null)?`貢獻點數＝該產業上市股票今天讓加權指數漲跌幾點（前一日市值占比 × 漲跌幅 × 前一日指數），全部加起來約等於加權指數漲跌 ${GR.taiex&&GR.taiex.pts!=null?(GR.taiex.pts>0?'+':'')+fmt(GR.taiex.pts,1)+' 點':''}。`:''}點產業可看族群。`;
  const b=$('mSectAll');if(b)b.onclick=()=>{MS.sectAll=!MS.sectAll;renderMList()};
  L.querySelectorAll('tr[data-gid]').forEach(tr=>tr.onclick=()=>{GS.sel=tr.dataset.gid;GS.tab='全部';location.hash='#groups'});return}
 if(MS.side==='sect'){const S=MK.sect;if(!S){L.innerHTML='';N.textContent='';return}const ps=S.prevShare||{};
  L.innerHTML=`<table><thead><tr><th>產業</th><th>指數<br>漲跌幅</th><th>成交金額<br>（億）</th><th>今日／<br>昨日比重</th>${G.some(g=>g.pt!=null)?'<th>貢獻<br>指數點數</th>':''}</tr></thead><tbody>${S.rows.map(r=>`<tr><td>${esc(r.name)}</td><td class="num ${cls(r.pct)}">${r.pct>0?'+':''}${fmt(r.pct,2)}%</td><td class="num">${fmt(r.val,1)}</td><td class="num">${fmt(r.share,2)}%${ps[r.name]!=null?`<small>昨 ${fmt(ps[r.name],2)}%</small>`:''}</td></tr>`).join('')}</tbody></table>`;
  N.textContent=`${(S.date||'').replaceAll('-','/')}・依成交金額排序・比重＝該類成交金額 ÷ ${S.rows.length} 類合計 ${fmt(S.total)} 億（上市股票，不含 ETF）。${Object.keys(ps).length?'':'昨日比重從下一個交易日開始顯示。'}`}
 else{const T=MK.top;if(!T){L.innerHTML='';N.textContent='';return}const nm=nameMap();
  L.innerHTML=`<table><thead><tr><th>#</th><th style="text-align:start">股票</th><th>收盤</th><th>漲跌幅</th><th>成交金額<br>（億）</th></tr></thead><tbody>${T.rows.map((r,i)=>`<tr ${nm[r.code]?`data-c="${esc(r.code)}" title="看個股研究"`:''}><td>${i+1}</td><td style="text-align:start">${esc(r.name)}<small>${esc(r.code)}${nm[r.code]?' ›':''}</small></td><td class="num">${fmt(r.close,pxd(r.close))}</td><td class="num ${cls(r.pct)}">${r.pct>0?'+':''}${fmt(r.pct,2)}%</td><td class="num">${fmt(r.val,1)}</td></tr>`).join('')}</tbody></table>`;
  N.textContent=`${(T.date||'').replaceAll('-','/')}・上市股票（含 ETF）成交金額前 ${T.rows.length} 名・有 › 的可點進個股研究。`}}
/* 大盤版面：左右寬度、圖表高度、列表高度可拖曳調整，存在偏好裡 */
const MLAY_DEF={mside:380,mch:380,mlh:640},MLAY_LIM={mside:[280,760],mch:[240,900],mlh:[240,1400]};
function applyMLay(){const L={...MLAY_DEF,...(prefs.mlay||{})},sec=document.querySelector('section[data-v=market]');for(const k in MLAY_DEF)sec.style.setProperty('--'+k,L[k]+'px')}
function mDrag(el,key,axis,onEnd){el.addEventListener('pointerdown',e=>{e.preventDefault();el.classList.add('drag');const sec=document.querySelector('section[data-v=market]'),[lo,hi]=MLAY_LIM[key];
 const st=e[axis==='x'?'clientX':'clientY'],v0=(prefs.mlay||{})[key]??MLAY_DEF[key];let v=v0;
 const mv=ev=>{const d=ev[axis==='x'?'clientX':'clientY']-st;v=clamp(Math.round(axis==='x'?v0-d:v0+d),lo,hi);sec.style.setProperty('--'+key,v+'px')};
 const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);el.classList.remove('drag');prefs.mlay={...(prefs.mlay||{}),[key]:v};savePrefs();onEnd&&onEnd()};
 addEventListener('pointermove',mv);addEventListener('pointerup',up);addEventListener('pointercancel',up)})}
applyMLay();
mDrag($('mSplit'),'mside','x',()=>MK&&renderMarket());
document.querySelectorAll('section[data-v=market] .mgrip').forEach(g=>mDrag(g,g.dataset.grip,'y',()=>MK&&renderMarket()));
$('mLayReset').onclick=()=>{delete prefs.mlay;savePrefs();applyMLay();if(MK)renderMarket();toast('已恢復預設版面')};
$('mTabs').onclick=e=>{const b=e.target.closest('button');if(!b)return;MS.tab=b.dataset.t;renderMarket()};
$('mSTabs').onclick=e=>{const b=e.target.closest('button');if(!b||!MK)return;MS.side=b.dataset.s;renderMList()};
$('mYr').onclick=e=>{const b=e.target.closest('button');if(!b||!MK)return;MS.yr=+b.dataset.y;renderMarket()};
$('mKP').onclick=e=>{const b=e.target.closest('button');if(!b||!MK)return;MS.kp=b.dataset.p;drawMK()};
$('mTR').onclick=e=>{const b=e.target.closest('button');if(!b||!MK)return;MS.tr=+b.dataset.n;MS.trN=null;MS.trEnd=0;drawMTrend()};
$('mList').onclick=e=>{const r=e.target.closest('tr[data-c]');if(r){location.hash='stock';showStock(r.dataset.c);scrollTo(0,0)}};
let mkW=0;new ResizeObserver(es=>{const w=Math.round(es[0].contentRect.width);if(w===mkW||!w)return;mkW=w;if(MK&&$('mPE').closest('section').classList.contains('on'))renderMarket()}).observe($('mPE').closest('.mgrid'));

/* ---------- 首頁 ---------- */
let HS={more:{}},homeRows=null;
const med=i=>`<span class="hmed${i<3?' m'+(i+1):''}">${i+1}</span>`;
const zTag=z=>{if(z==null)return'<span class="hz" style="color:var(--mut)">無法判斷</span>';const k=stZone(z),c=ZN[k][1];return`<span class="hz" style="color:${c};border-color:${c};background:color-mix(in srgb,${c} 14%,transparent)">${ZN[k][0]}</span>`};
const hex=R=>`<span class="whex" style="--sc:${ballC(R.score)}" title="${R.label}"><b class="num">${R.score}</b></span>`;
function spark(c,up){const a=c.slice(-20),lo=Math.min(...a),hi=Math.max(...a),W=120,H=44,x=i=>(i/(a.length-1)*W).toFixed(1),y=v=>(H-3-(hi>lo?(v-lo)/(hi-lo):.5)*(H-6)).toFixed(1);
 const pts=a.map((v,i)=>x(i)+','+y(v)).join(' '),col=up?'var(--up)':'var(--dn)';
 return`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${H} ${pts} ${W},${H}" fill="${col}" opacity=".12"/><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`}
// 同分並列的名次
const ranks=(list,f)=>{const v=list.map(f);return v.map(x=>v.indexOf(x))};
// 全市場選股的一列 → 首頁排行用的格式
const scAdapt=x=>({c:x.c,s:{name:x.n,ind:x.i,etf:false,price:{c:x.sp||[x.px,x.px]}},R:{score:x.sc,label:x.lb,last:x.px},ch:x.chp,chp:x.chp/100,pez:{z:x.z},
 md:x.md?(x.md[1]&&x.md[2]>1&&x.e4&&x.e4[1]<.5?{t:'獲利擴大・基期低',g:1,v:null}:{t:x.md[0],g:x.md[1],v:x.md[2]}):null,d:SC.date,x});
/* ---------- 大盤濾網、命中率回測 ---------- */
function rgBar(){const g=SC&&SC.rg;if(!g||!g.k||g.k==='na')return'';
 const T={bull:['大盤多頭','不扣分'],weak:['大盤轉弱',`所有總分扣 ${g.pen} 分`],bear:['大盤偏空',`所有總分扣 ${g.pen} 分`]}[g.k]||['',''];
 return`<div class="rgbar rg-${g.k}"><b>大盤濾網：${T[0]}</b><span>${esc(g.why)}${g.pen&&g.k==='bull'?`，總分扣 ${g.pen} 分`:g.k==='bull'?'，總分不扣分':'，'+T[1]}。</span>${g.pen?'<small>大盤偏弱時個股也容易跟著跌，高分股先保守看待；大盤轉強就自動恢復。</small>':''}</div>`}
let BT=null,btLoad=null;
async function loadBT(){if(BT)return BT;if(!btLoad)btLoad=fetch('data/backtest.json?'+Date.now()).then(r=>r.ok?r.json():null).catch(()=>null);BT=await btLoad;btLoad=null;return BT}
const pc1=v=>v==null?'—':fmt(v,1)+'%',sgn=v=>v==null?'<span class="gna">—</span>':`<span class="${cls(v)}">${v>0?'+':''}${fmt(v,2)}%</span>`;
async function renderBT(){const el=$('hBt');if(!el)return;const b=await loadBT();
 if(!b||!b.buckets){el.innerHTML='<div class="panel"><p class="note">回測資料第一次產生中，下次盤後更新後就會出現。</p></div>';return}
 const B0=b.base.d20,buy=b.buckets[0],T5=b.top5.d20,sd=d=>(d||'').replaceAll('-','/');
 const card=(t,v,sub,good)=>`<div class="btc${good==null?'':good?' good':' bad'}"><span>${t}</span><b>${v}</b><small>${sub}</small></div>`;
 const cmp=(x,y)=>x==null||y==null?null:x>y;
 const rows=b.buckets.map(k=>`<tr><td><span class="btlb" style="--c:${ballC(k.lo>=70?80:k.lo>=50?60:20)}">${k.lb}</span><small>${k.lo}–${k.hi} 分</small></td><td class="num">${fmt(k.d20.n||0)}</td><td class="num">${pc1(k.d20.bm)}</td><td class="num">${pc1(k.d5.hit)}</td><td class="num"><b>${pc1(k.d20.hit)}</b></td><td class="num">${pc1(k.d20.up)}</td><td class="num">${sgn(k.d20.ex)}</td></tr>`).join('');
 // 每個評分日：建議買進 vs 全部 的 20 日平均超額報酬
 const S=b.series.filter(x=>x.b20!=null||x.a20!=null),W=1100,H=170,vals=S.flatMap(x=>[x.b20,x.a20]).filter(v=>v!=null),mx=Math.max(5,...vals.map(Math.abs)),y=v=>H/2-v/mx*(H/2-14),bw=Math.max(3,W/S.length/2-1.5);
 const chart=S.length?`<svg viewBox="0 0 ${W} ${H+18}" class="btchart" role="img" aria-label="每個評分日建議買進股票之後 20 日的平均超額報酬">
  <line x1="0" x2="${W}" y1="${H/2}" y2="${H/2}" stroke="var(--line)"/>${S.map((x,i)=>{const cx=i*W/S.length+2;return`${x.b20!=null?`<rect x="${cx}" y="${Math.min(y(0),y(x.b20))}" width="${bw}" height="${Math.abs(y(x.b20)-y(0))||1}" fill="${x.b20>=0?'var(--up)':'var(--dn)'}" ${x.rg==='bull'?'':'opacity=".45"'}><title>${sd(x.d)}・建議買進 ${x.n70} 檔・之後 20 日平均超額 ${fmt(x.b20,2)}%・贏大盤 ${pc1(x.bh20)}${x.bm20!=null?'・勝過一半股票 '+pc1(x.bm20):''}</title></rect>`:''}${x.a20!=null?`<rect x="${cx+bw+1}" y="${Math.min(y(0),y(x.a20))}" width="${bw}" height="${Math.abs(y(x.a20)-y(0))||1}" fill="var(--mut)" opacity=".5"><title>${sd(x.d)}・全部股票之後 20 日平均超額 ${fmt(x.a20,2)}%</title></rect>`:''}`}).join('')}
  <text x="2" y="${H+14}" class="btax">${sd(S[0].d)}</text><text x="${W-2}" y="${H+14}" text-anchor="end" class="btax">${sd(S.at(-1).d)}</text><text x="2" y="12" class="btax">+${fmt(mx,0)}%</text><text x="2" y="${H-2}" class="btax">−${fmt(mx,0)}%</text></svg>`:'';
 const fac=b.factors.map(f=>{const ic=f.ic,q=ic==null?['—','gna']:ic>.03?['有效','up']:ic>.01?['略有效','up']:ic>-.01?['看不出效果','gna']:['反向','dn'];
  return`<tr><td>${f.t}</td><td class="num"><span class="${q[1]}">${q[0]}</span><small>${ic==null?'':'IC '+fmt(ic,3)}</small></td><td class="num">${pc1(f.pos.d20.bm??f.pos.d20.hit)}<small>${fmt(f.pos.d20.n||0)} 筆</small></td><td class="num">${pc1(f.neg.d20.bm??f.neg.d20.hit)}<small>${fmt(f.neg.d20.n||0)} 筆</small></td><td class="num">${f.w0}${f.w!==f.w0?` → <b>${f.w}</b>`:''}</td><td class="num">${pc1(f.cov)}</td></tr>`}).join('');
 const rg=b.regimes.filter(r=>r.all.d20.n).map(r=>`<tr><td>${r.t}</td><td class="num">${r.days}</td><td class="num">${pc1(r.buy.d20.up)}<small>${fmt(r.buy.d20.n||0)} 筆</small></td><td class="num">${pc1(r.all.d20.up)}</td><td class="num">${pc1(r.buy.d20.hit)}</td></tr>`).join('');
 const o=b.oos||{},od=o.default||{},ot=o.tuned||{};
 el.innerHTML=`<div class="panel btp"><div class="btcards">
  ${buy.d20.bm!=null?card('「建議買進」20 日後勝過一半股票',pc1(buy.d20.bm),`隨便挑一檔＝50%・${fmt(buy.d20.n||0)} 筆`,cmp(buy.d20.bm,50)):''}
  ${card('「建議買進」之後 20 日贏大盤',pc1(buy.d20.hit),`全部股票平均 ${pc1(B0.hit)}`,cmp(buy.d20.hit,B0.hit))}
  ${card('每天 TOP 5 之後 20 日贏大盤',pc1(T5.hit),`全部 ${pc1(B0.hit)}・平均超額 ${T5.ex>0?'+':''}${fmt(T5.ex,2)}%・${fmt(T5.n||0)} 筆`,cmp(T5.hit,B0.hit))}
  ${card('「建議買進」平均超額報酬',`${buy.d20.ex>0?'+':''}${fmt(buy.d20.ex,2)}%`,`全部股票 ${B0.ex>0?'+':''}${fmt(B0.ex,2)}%・20 個交易日`,cmp(buy.d20.ex,B0.ex))}</div>
  <p class="note">回測期間 ${sd(b.from)}～${sd(b.to)}，每 ${b.step} 個交易日用當時看得到的資料替全市場 ${b.minVal} 億成交額以上的股票打分數（共 ${b.nDates} 個評分日、${fmt(b.nObs)} 筆），再看之後 5 日、20 日的股價。「勝過一半股票」＝之後漲幅高於同一天所有股票的中位數，隨便挑一檔剛好是 50%，高於 50% 才代表分數挑得出比較會漲的股票；「贏大盤」＝漲幅大於同期加權指數（加權指數被台積電等大型股帶動時，多數股票都會輸）。</p>
  <div class="scroll"><table class="bttbl"><thead><tr><th>總分區間</th><th>筆數</th><th>20 日勝過<br>一半股票</th><th>5 日<br>贏大盤</th><th>20 日<br>贏大盤</th><th>20 日<br>上漲</th><th>20 日平均<br>超額報酬</th></tr></thead><tbody>${rows}<tr class="btall"><td>全部股票</td><td class="num">${fmt(B0.n||0)}</td><td class="num">${pc1(B0.bm)}</td><td class="num">${pc1(b.base.d5.hit)}</td><td class="num"><b>${pc1(B0.hit)}</b></td><td class="num">${pc1(B0.up)}</td><td class="num">${sgn(B0.ex)}</td></tr></tbody></table></div>
  ${b.buyNoFilter&&b.buyNoFilter.d20.n?`<p class="note">大盤濾網的效果：不扣分時「建議買進」有 ${fmt(b.buyNoFilter.d20.n)} 筆、20 日上漲 ${pc1(b.buyNoFilter.d20.up)}；扣分後剩 ${fmt(buy.d20.n||0)} 筆、上漲 ${pc1(buy.d20.up)}。</p>`:''}
  <h4>每個評分日的結果 <small class="q">紅／綠柱＝「建議買進」之後 20 日平均超額報酬，灰柱＝全部股票；淡色柱＝當時大盤偏弱</small></h4><div class="scroll">${chart}</div>
  <h4>各評分項目有沒有用</h4><div class="scroll"><table class="bttbl"><thead><tr><th>項目</th><th>預測力</th><th>加分時 20 日<br>勝過一半股票</th><th>扣分時 20 日<br>勝過一半股票</th><th>權重<br>預設→現在</th><th>有資料<br>比例</th></tr></thead><tbody>${fac}</tbody></table></div>
  <p class="note">預測力用 IC（項目分數和之後 20 日超額報酬的等級相關，每個評分日算一次再平均）：0.03 以上算有效，0 附近代表看不出效果。加分時勝過一半股票的比例高於扣分時，才代表這個項目分得出好壞。法人籌碼的歷史資料每次更新往回補約一個多月，補齊前有資料的比例很低。</p>
  <h4>權重調整驗證</h4><p class="note">${o.split?`先用 ${sd(b.from)}～${sd(o.split)} 的資料調整權重，再拿沒用過的 ${sd(o.split)}～${sd(b.to)} 驗證：每天總分前 20% 的股票之後 20 日平均超額報酬，原本權重 <b>${sgn(od.ex)}</b>（贏大盤 ${pc1(od.hit)}），調整後 <b>${sgn(ot.ex)}</b>（贏大盤 ${pc1(ot.hit)}）。${b.apply?'調整後比較好，所以網站現在用回測權重。':'調整後沒有比較好，所以網站維持預設權重，避免只是「對答案」。'}`:'資料還不夠做前後段驗證。'}</p>
  ${rg?`<h4>大盤狀態和勝率</h4><div class="scroll"><table class="bttbl"><thead><tr><th>評分日大盤</th><th>評分日數</th><th>不扣分時 70 分以上<br>20 日上漲</th><th>全部股票<br>20 日上漲</th><th>70 分以上<br>20 日贏大盤</th></tr></thead><tbody>${rg}</tbody></table></div>`:''}
  <p class="note">限制：①只有約一年、${b.nDates} 個評分日，遇到的行情種類有限，結果會隨時間改變，每天盤後重算；②法人資料有 ${b.instDays} 天、月營收 ${b.revMonths} 個月、月底本益比 ${b.peMonths} 個月，不足的期間那一項不計分；③沒有算手續費、證交稅與滑價；④過去的命中率不保證未來。更新時間 ${esc(b.updated)}。</p></div>`}
async function renderHome(){
 await idxReady;
 if(!INDEX.stocks.length){$('hTop').innerHTML='<p class="note">資料還沒準備好。</p>';return}
 await loadScreen();
 if(!homeRows){const data=await Promise.all(INDEX.stocks.map(s=>getStock(s.code)));
  homeRows=INDEX.stocks.map((x,i)=>{const s=data[i];if(!s||!s.price||!s.price.c||s.price.c.length<60)return null;try{return wCalc(s,x.code)}catch(e){return null}}).filter(Boolean)}
 const all=!!(SC&&SC.rows&&SC.rows.length),rows=all?SC.rows.filter(r=>r.liq).map(scAdapt):homeRows,byScore=rows.slice().sort((a,b)=>b.R.score-a.R.score||(b.x?.sr||0)-(a.x?.sr||0));
 // TOP 5 卡片
 const top=byScore.slice(0,5),tr=all?top.map((_,i)=>i):ranks(top,r=>r.R.score),lastD=rows.map(r=>r.d).sort().at(-1)||'';
 $('hDate').textContent=lastD.replaceAll('-','/')+' 收盤';$('hTie').textContent=all?'同分再比各項細分':'同分並列';
 $('hTop').innerHTML=top.map((r,i)=>`<div class="hcard" data-c="${esc(r.c)}" tabindex="0" role="link" aria-label="${esc(r.s.name)} ${esc(r.c)}，看個股研究">
  <div class="hn">${med(tr[i])}<b>${esc(r.s.name)}</b></div><div class="hs">${esc(r.c)}・${esc(r.s.ind||'—')}</div>
  <div class="hp"><b class="${cls(r.ch)}">${fmt(r.R.last,pxd(r.R.last))}</b><span class="${cls(r.ch)}">${r.ch>0?'▲':r.ch<0?'▼':''}${fmt(Math.abs(r.chp*100),2)}%</span>${spark(r.s.price.c,r.s.price.c.at(-1)>=r.s.price.c.at(-20))}</div></div>`).join('');
 $('hTopNote').textContent=all?`從上市＋上櫃全部公司挑選（${SC.nliq} 檔近 20 日平均成交金額 ≥ ${SC.minVal} 億元），股價與漲跌幅為 ${lastD.replaceAll('-','/')} 收盤，走勢為近 20 個交易日。總分用本益比位置（近五年）、營收成長、技術面、法人籌碼、相對強弱五項算，大盤偏弱時會扣分（大盤濾網），刻度同「買賣訊號」頁；準不準看下方「分數準不準？」。`:`股價與單日漲跌幅為 ${lastD.replaceAll('-','/')} 收盤・走勢為近 20 個交易日・總分算法同「買賣訊號」頁（全市場資料還沒產生，暫時只看追蹤的股票）`;
 $('hScope').textContent=all?`每交易日盤後更新・範圍是上市＋上櫃全部公司（${SC.nliq} 檔）；自選組合那欄只看你的自選股`:'每交易日盤後更新・範圍是目前追蹤的股票';
 $('hRg').innerHTML=rgBar();
 // 大盤評價
 await loadMarket();renderGauge(MK&&MK.pe?peStat(MS.yr):null,$('hGauge'));
 renderBT();
 // 四欄排行
 const nonEtf=rows.filter(r=>!r.s.etf),g=G(),mine=g.codes.map(c=>homeRows.find(r=>r.c===c)).filter(Boolean).sort((a,b)=>b.R.score-a.R.score);
 const cols=[
  {k:'win',t:'贏勢股',s:'總分最高',L:byScore,row:(r,i,rk)=>`${rk<3?med(rk):`<span class="hno">${rk+1}</span>`}<span class="hrn">${esc(r.s.name)}<span>${esc(r.c)}</span></span>${hex(r.R)}`,rk:all?null:r=>r.R.score},
  {k:'mine',t:esc(g.name),s:'依總分',L:mine,row:r=>`<span class="hrn">${esc(r.s.name)}<span>${esc(r.c)}</span></span>${zTag(r.pez.z)}${hex(r.R)}`,go:'watchlist',empty:'自選組合還沒有股票，到「自選股」頁加入。'},
  {k:'val',t:'價值股',s:'本益比位階最便宜',L:nonEtf.filter(r=>r.pez.z!=null).sort((a,b)=>a.pez.z-b.pez.z),row:r=>`<span class="hrn">${esc(r.s.name)}<span>${esc(r.c)}</span></span>${zTag(r.pez.z)}`},
  {k:'mom',t:'動能股',s:'獲利擴大、虧損縮小、由虧轉盈',L:nonEtf.filter(r=>r.md&&r.md.g).sort((a,b)=>all?(b.md.v??1)-(a.md.v??1)||(b.x.e4?.[0]||0)-(a.x.e4?.[0]||0):momKey(b)-momKey(a)),row:r=>`<span class="hrn">${esc(r.s.name)}<span>${esc(r.c)}</span></span><span class="wbx u" title="營運成長，可以研究（近四季 EPS 比前四季；前四季 EPS 不到 0.5 元算基期低，和由虧轉盈一樣當作成長 100%）">${r.md.t}${r.md.v!=null?' '+fmt(r.md.v*100,1):''}</span>`}];
 $('hRanks').innerHTML=cols.map(C=>{const n=HS.more[C.k]?10:5,L=C.L.slice(0,n),rk=C.rk?ranks(L,C.rk):L.map((_,i)=>i);
  const btn=C.go?`<button data-go="${C.go}">全部 →</button>`:C.L.length>5?`<button data-more="${C.k}">${HS.more[C.k]?'收合 ↑':'更多 →'}</button>`:'';
  return`<div class="panel hrank"><div class="hrh"><b>${C.t}</b><small>${C.s}</small>${btn}</div>${L.length?L.map((r,i)=>`<div class="hrow" data-c="${esc(r.c)}" tabindex="0" role="link" aria-label="${esc(r.s.name)} ${esc(r.c)}，看個股研究">${C.row(r,i,rk[i])}</div>`).join(''):`<p class="hempty">${C.empty||'目前沒有符合的股票。'}</p>`}</div>`}).join('');
}
$('home').onclick=e=>{const m=e.target.closest('[data-more]');if(m){HS.more[m.dataset.more]=!HS.more[m.dataset.more];renderHome();return}
 const g=e.target.closest('[data-go]');if(g){location.hash=g.dataset.go;scrollTo(0,0);return}
 const r=e.target.closest('[data-c]');if(r){location.hash='stock';showStock(r.dataset.c);scrollTo(0,0)}};
$('home').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('[data-c]'))e.target.click()};

/* ---------- 族群 ---------- */
let GR=null,grLoad=null,grScore=null;
const GS={c5:'rel',ov:'heat',mf:'all',tab:'全部',sort:'pct',dir:-1,sel:null,open:innerWidth>1050,q:'',hit:null,ms:'pct',md:-1,more:false,K:null,kid:null,gk:{}};
const GTABS=['全部','電子','傳產','金融','產業鏈','主題'];
const gInd=g=>g.tab!=='主題'&&g.tab!=='產業鏈';   // 官方產業別
const gFam=g=>g.tab==='主題'?'t':g.tab==='產業鏈'?'c':'i';
const gIn=(g,t)=>t==='全部'?gInd(g):g.tab===t; // 「全部」只放官方產業，產業鏈、主題各自一個分頁
async function loadGroups(){if(GR)return GR;if(!grLoad)grLoad=fetch('data/groups.json?'+Date.now()).then(r=>r.ok?r.json():null).catch(()=>null);GR=await grLoad;grLoad=null;return GR}
async function getGK(id){if(GS.gk[id])return GS.gk[id];try{const r=await fetch('data/g/'+encodeURIComponent(id)+'.json?'+(GR?.updated||''));if(!r.ok)return null;return GS.gk[id]=await r.json()}catch(e){return null}}
// 有追蹤的股票才有總分（算法同「買賣訊號」頁）
async function grScores(){if(grScore)return grScore;await idxReady;await loadScreen();
 if(SC&&SC.rows&&SC.rows.length){grScore=Object.fromEntries(SC.rows.map(x=>[x.c,{R:{score:x.sc,label:x.lb},x}]));return grScore}
 if(!homeRows){const data=await Promise.all(INDEX.stocks.map(s=>getStock(s.code)));
  homeRows=INDEX.stocks.map((x,i)=>{const s=data[i];if(!s||!s.price||!s.price.c||s.price.c.length<60)return null;try{return wCalc(s,x.code)}catch(e){return null}}).filter(Boolean)}
 grScore=Object.fromEntries(homeRows.map(r=>[r.c,r]));return grScore}
const gArrow=(v,d=2)=>v==null||!isFinite(v)?'<span class="gna">—</span>':`<span class="${cls(v)}">${v>0?'▲':v<0?'▼':''}${fmt(Math.abs(v),d)}%</span>`;
const gZ=z=>{if(z==null)return'<span class="gna">—</span>';const k=stZone(z),c=ZN[k][1];return`<span class="gz" style="color:${c};border-color:${c};background:color-mix(in srgb,${c} 14%,transparent)">${ZN[k][0]} ${z>0?'+':''}${z.toFixed(2)}</span>`};
const scColor=s=>ballC(s);
const gHex=(s,t)=>s==null?'<span class="gna">—</span>':`<span class="whex" style="--sc:${scColor(s)}" title="${esc(t||'總分')}"><b class="num">${Math.round(s)}</b></span>`;
// 族群的平均總分、今年獲利提升（只算有追蹤的成分股）
function gExtra(g){const S=grScore||{},rs=g.members.map(m=>S[m[0]]).filter(Boolean);
 const f=(r,i)=>r.x?(i?r.x.rm:r.x.rc)/100:r.eE?.[i];
 const sc=rs.length?rs.reduce((a,r)=>a+r.R.score,0)/rs.length:null,ee=rs.map(r=>f(r,0)).filter(x=>x!=null),e2=rs.map(r=>f(r,1)).filter(x=>x!=null),av=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length*100:null;
 return{sc,ns:rs.length,ee:av(ee),ne:ee.length,ee2:av(e2),ne2:e2.length}}
const G_C5={rel:['相對大盤','相對<br>大盤'],rel20:['20 日相對大盤','20日<br>相對'],a20:['站上月線比例','站上<br>月線'],vsd:['資金流向','資金<br>流向'],stk:['連續強勢天數','連續<br>強勢'],pt:['貢獻指數點數','貢獻<br>點數'],m20:['20 日漲幅','20日<br>漲幅']};
const G_COLS=()=>[['name','分類名稱'],['sc','平均<br>總分'],['pct','漲跌幅'],['pez','本益比<br>位階'],[GS.c5,G_C5[GS.c5][1]]];
const gC5v=g=>{const k=GS.c5,v=g[k];if(k==='a20')return v==null?'<span class="gna">—</span>':`<span class="gbr" style="--w:${v}%">${fmt(v,0)}%</span>`;
 if(k==='vsd')return v==null?'<span class="gna">—</span>':`<span class="${cls(v)}">${v>0?'+':''}${fmt(v,2)}</span>`;
 if(k==='stk')return v==null?'<span class="gna">—</span>':`<span class="${cls(v)}">${v>0?'強 '+v:v<0?'弱 '+(-v):'—'}</span>`;
 if(k==='pt')return v==null?'<span class="gna">—</span>':`<span class="${cls(v)}">${v>0?'+':''}${fmt(v,1)}</span>`;
 return gArrow(v)};
function gVal(g,k){if(k==='sc')return g.x.sc;if(k==='ee')return g.x.ee;if(k==='name')return g.name;return g[k]}
function gFiltered(){const q=GS.q.trim();let L=GR.groups.filter(g=>gIn(g,GS.tab));GS.hit=null;
 if(q){const byName=L.filter(g=>g.name.includes(q));if(byName.length)L=byName;else{const m=L.filter(g=>g.members.some(x=>x[0]===q||x[1].includes(q)));if(m.length){L=m;GS.hit=q}else L=[]}}
 const k=GS.sort,d=GS.dir;return L.slice().sort((a,b)=>{const x=gVal(a,k),y=gVal(b,k);if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return-1;return(k==='name'?x.localeCompare(y,'zh-Hant'):x-y)*d})}
const M_COLS=[['name','股票名稱'],['pct','漲跌幅'],['rel','相對族群'],['m20','20日<br>漲幅'],['sc','總分']];
const M_FILT=[['all','全部'],['sc','有分數'],['win','今天贏族群'],['a20','站上月線'],['lag','補漲候選'],['auto','自動加入']];
// 龍頭、領漲、補漲候選（成分股資料＋全市場選股）
function gLeads(g){const S=grScore||{},L=gRows(g);
 const big=L.filter(r=>r.cap!=null).sort((a,b)=>b.cap-a.cap).slice(0,3);
 const liq=L.filter(r=>r.x?r.x.liq:(r.val||0)>=10);
 const lead=liq.filter(r=>r.m20!=null).sort((a,b)=>b.m20-a.m20).slice(0,3);
 const lag=liq.filter(r=>r.sc!=null&&r.sc>=60&&r.m20!=null&&g.m20!=null&&r.m20<g.m20&&(r.x?((r.x.rm??-1)>0||(r.x.rc??-1)>0):true)).sort((a,b)=>b.sc-a.sc||a.m20-b.m20).slice(0,5);
 return{big,lead,lag,lagSet:new Set(lag.map(r=>r.c)),bigSet:new Set(big.map(r=>r.c))}}
function gRows(g){const S=grScore||{};return g.members.map(m=>({c:m[0],n:m[1],px:m[2],pct:m[3],val:m[4],mk:m[5],m20:m[6]??null,cap:m[7]??null,a20:m[8]??null,pt:m[9]??null,fl:m[10]||'',rel:m[3]-g.pct,sc:S[m[0]]?S[m[0]].R.score:null,R:S[m[0]]?.R,x:S[m[0]]?.x}))}
function gMembers(g){const hit=GS.hit,LD=gLeads(g);
 let L=gRows(g);const all=L.length;
 const F={sc:r=>r.sc!=null,win:r=>r.rel>0,a20:r=>r.a20===1,lag:r=>LD.lagSet.has(r.c),auto:r=>r.fl==='a'}[GS.mf];if(F)L=L.filter(F);
 const k=GS.ms,d=GS.md;L.sort((a,b)=>{if(k==='name')return a.c.localeCompare(b.c)*d;const x=a[k],y=b[k];if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return-1;return(x-y)*d});
 const lim=GS.more?L.length:30,sh=L.slice(0,lim);if(hit){const h=L.find(r=>r.c===hit||r.n.includes(hit));if(h&&!sh.includes(h))sh.push(h)}
 const tag=r=>(LD.bigSet.has(r.c)?'<i class="mtg big">龍頭</i>':'')+(LD.lagSet.has(r.c)?'<i class="mtg lag">補漲</i>':'')+(r.fl==='a'?'<i class="mtg au">自動</i>':r.fl==='w'?'<i class="mtg wk">營收轉弱</i>':'');
 const filt=M_FILT.filter(([k])=>k!=='auto'||g.na).map(([k,t])=>`<button type="button" data-mf="${k}" class="${GS.mf===k?'on':''}">${t}</button>`).join('');
 return`<div class="gmem"><div class="gmh"><b>成分股</b>列出 ${sh.length} / ${all} 檔・當日有成交 ${g.nq} 檔<button class="ghost gtodet" type="button">看族群 K 線 ↓</button></div>
 <div class="gmf" role="group" aria-label="篩選成分股">${filt}</div>
 <table class="gmt"><thead><tr>${M_COLS.map(([k,t])=>`<th data-ms="${k}" class="${GS.ms===k?'on':''}">${t}${GS.ms===k?(GS.md>0?' ↑':' ↓'):''}</th>`).join('')}</tr></thead><tbody>${sh.map(r=>`<tr data-c="${esc(r.c)}" class="${hit&&(r.c===hit||r.n.includes(hit))?'hit':''}" title="${nameMap()[r.c]?'看個股研究':'還沒追蹤，點了看全市場選股摘要'}"><td>${esc(r.n)}${tag(r)}<small>${esc(r.c)}・${fmt(r.px,pxd(r.px))}</small></td><td>${gArrow(r.pct)}</td><td>${gArrow(r.rel)}</td><td>${gArrow(r.m20,1)}</td><td>${r.R?gHex(r.sc,r.R.label):'<span class="gna">—</span>'}</td></tr>`).join('')||`<tr><td colspan="5" class="gempty">沒有符合的成分股。</td></tr>`}</tbody></table>
 ${L.length>30?`<button class="gmore" type="button" data-gmore>${GS.more?'收合':'顯示全部 '+L.length+' 檔'}</button>`:''}</div>`}
function renderGList(){const L=gFiltered(),cnt=t=>GR.groups.filter(g=>gIn(g,t)).length;
 $('gTabs').innerHTML=GTABS.map(t=>`<button class="${GS.tab===t?'on':''}" data-gt="${t}">${t}<small>${cnt(t)}</small></button>`).join('');
 $('gHead').innerHTML=G_COLS().map(([k,t])=>`<button data-gs="${k}" class="${GS.sort===k?'on':''}" aria-label="依${t.replace('<br>','')}排序">${t}${GS.sort===k?`<span>${GS.dir>0?'↑':'↓'}</span>`:''}</button>`).join('');
 if(!L.length){$('gList').innerHTML=`<p class="gempty">找不到「${esc(GS.q)}」相關的族群或股票。</p>`;return}
 if(GS.hit&&!L.some(g=>g.id===GS.sel)){GS.sel=L[0].id;GS.open=true;GS.more=false;renderGDet()}
 $('gList').innerHTML=L.map(g=>`<div class="grw${g.id===GS.sel?' sel':''}" data-g="${esc(g.id)}" tabindex="0" role="button" aria-expanded="${g.id===GS.sel&&GS.open}"><div class="gnm"><b>${esc(g.name)}</b><small>${g.par?esc(g.par):g.tab}・${g.n} 檔${g.na?`・<em class="gauto">自動 +${g.na}</em>`:''}</small></div><span>${gHex(g.x.sc,g.x.ns?`${g.x.ns} 檔有分數`:'')}</span><span>${gArrow(g.pct)}</span><span>${gZ(g.pez)}</span><span>${gC5v(g)}</span></div>${g.id===GS.sel&&GS.open?gMembers(g):''}`).join('')}
function rankOf(k,asc){return g=>{const x=gVal(g,k);if(x==null)return null;const v=GR.groups.filter(o=>gFam(o)===gFam(g)).map(o=>gVal(o,k)).filter(y=>y!=null);return{r:1+v.filter(y=>asc?y<x:y>x).length,N:v.length}}}
const gQuad=g=>g.rel20==null||g.rel5==null?null:g.rel20>=0?(g.rel5>=0?['領先','up','中期強、短期也強：資金正在這裡']:['轉弱','wk','中期強但最近 5 日落後：留意漲多休息']):(g.rel5>=0?['轉強','st','中期弱但最近 5 日領先：可能開始輪動進來']:['落後','dn','中期、短期都落後大盤']);
function gFlowHtml(g){const q=gQuad(g),sv=(v,d=2,u='')=>v==null?'<span class="gna">—</span>':`<span class="${cls(v)}">${v>0?'+':''}${fmt(v,d)}${u}</span>`;
 if(g.a20===undefined)return`<h3>族群輪動・廣度・資金</h3><p class="note">這些數字下次盤後更新後出現。</p>`;
 return`<h3>族群輪動・廣度・資金 ${q?`<span class="gq gq-${q[1]}">${q[0]}</span>`:''}<small class="q">${q?q[2]:''}</small></h3>
 <div class="gcg g4">
 <div>族群漲幅<b class="gtri"><span><em>5 日</em>${gArrow(g.r5,1)}</span><span><em>20 日</em>${gArrow(g.m20,1)}</span><span><em>60 日</em>${gArrow(g.r60,1)}</span></b></div>
 <div>相對大盤<b class="gtri"><span><em>5 日</em>${gArrow(g.rel5,1)}</span><span><em>20 日</em>${gArrow(g.rel20,1)}</span><span><em>60 日</em>${gArrow(g.rel60,1)}</span></b></div>
 <div>連續強勢<b>${g.stk>0?`<span class="up">贏大盤 ${g.stk} 天</span>`:g.stk<0?`<span class="dn">輸大盤 ${-g.stk} 天</span>`:'—'}</b></div>
 <div>貢獻加權指數<b>${g.pt==null?'<span class="gna">只算上市股</span>':sv(g.pt,1,' 點')}<small class="blk">近 5 日 ${g.pt5==null?'—':sv(g.pt5,1)}・近 20 日 ${g.pt20==null?'—':sv(g.pt20,1)}</small></b></div>
 <div>站上月線比例<b><span class="gbr big" style="--w:${g.a20??0}%">${g.a20==null?'—':fmt(g.a20,0)+'%'}</span><small class="blk">5 日前 ${g.a20p==null?'—':fmt(g.a20p,0)+'%'}・站上季線 ${g.a60==null?'—':fmt(g.a60,0)+'%'}</small></b></div>
 <div>60 日新高／新低<b><span class="up">${g.nh??'—'}</span> <small>／</small> <span class="dn">${g.nl??'—'}</span><small class="blk">檔（以收盤價計）</small></b></div>
 <div>成交比重<b>${fmt(g.vs,2)}%<small class="blk">5 日平均 ${fmt(g.vs5,2)}%・20 日平均 ${fmt(g.vs20,2)}%</small></b></div>
 <div>資金流向<b>${sv(g.vsd,2)}<small class="blk">${g.vsd>0.05?'資金流入（5 日比重高於 20 日）':g.vsd<-0.05?'資金流出（5 日比重低於 20 日）':'持平'}</small></b></div>
 </div><div class="gsp"><div><span>站上月線比例（近 120 日）</span><svg id="gSpA" viewBox="0 0 300 56" preserveAspectRatio="none"></svg></div><div><span>成交比重 %（近 120 日）</span><svg id="gSpV" viewBox="0 0 300 56" preserveAspectRatio="none"></svg></div></div>
 <p class="note" style="margin:10px 0 0">輪動四象限看「近 20 日」和「近 5 日」相對大盤：兩個都贏＝領先、20 日贏 5 日輸＝轉弱、20 日輸 5 日贏＝轉強、兩個都輸＝落後。成交比重＝族群成交金額 ÷ 全市場成交金額；廣度高（多數成分股站上月線）代表是全面上漲，不是只靠一兩檔撐。</p>`}
async function gFlowSpark(g){const D=await getGK(g.id);if(GS.sel!==g.id||!D)return;
 const line=(id,a,lo,hi,col)=>{const el=$(id);if(!el||!a)return;const v=a.slice(-120),ok=v.filter(x=>x!=null);if(ok.length<2){el.innerHTML='';return}
  const L=lo??Math.min(...ok),H=hi??Math.max(...ok),y=x=>(52-(H>L?(x-L)/(H-L):.5)*48).toFixed(1),pts=v.map((x,i)=>x==null?null:`${(i/(v.length-1)*300).toFixed(1)},${y(x)}`).filter(Boolean).join(' ');
  el.innerHTML=`${lo===0?`<line x1="0" x2="300" y1="${y(50)}" y2="${y(50)}" stroke="var(--line)" stroke-dasharray="3 3"/>`:''}<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke"/>`};
 line('gSpA',D.a20,0,100,'var(--blue2)');line('gSpV',D.vs,null,null,'var(--gold,#c9a227)')}
function gLeadHtml(g){if(g.members[0]&&g.members[0][6]===undefined)return`<h3>龍頭與補漲股</h3><p class="note">下次盤後更新後出現。</p>`;
 const LD=gLeads(g),row=(r,x)=>`<div class="gld" data-c="${esc(r.c)}" tabindex="0" role="link"><span><b>${esc(r.n)}</b><small>${esc(r.c)}</small><em>${x}</em></span><span>${r.R?gHex(r.sc,r.R.label):''}</span></div>`;
 return`<h3>龍頭與補漲股</h3><div class="glds">
 <div><h4>市值龍頭</h4>${LD.big.map(r=>row(r,`${fmt(r.cap,0)} 億・20 日 ${gArrow(r.m20,1)}`)).join('')||'<p class="note">—</p>'}</div>
 <div><h4>領漲股 <small>近 20 日漲最多</small></h4>${LD.lead.map(r=>row(r,`20 日 ${gArrow(r.m20,1)}`)).join('')||'<p class="note">—</p>'}</div>
 <div><h4>補漲候選</h4>${LD.lag.map(r=>row(r,`20 日 ${gArrow(r.m20,1)}${r.x&&r.x.rm!=null?`・營收年增 <span class="${cls(r.x.rm)}">${fmt(r.x.rm,0)}%</span>`:''}`)).join('')||'<p class="note">目前沒有符合條件的股票。</p>'}</div></div>
 <p class="note" style="margin:10px 0 0">補漲候選條件：總分 ≥ 60、近 20 日漲幅落後族群（族群 ${g.m20==null?'—':fmt(g.m20,1)+'%'}）、最新月營收或累計營收年增為正、近 20 日平均成交金額 ≥ 0.1 億。意思是「基本面和分數不錯、但還沒跟上族群漲勢」，不代表一定會補漲。</p>`}
async function renderGDet(){const g=GR.groups.find(x=>x.id===GS.sel);if(!g)return;const X=g.x,T=GR.taiex;
 const avg=g.members.length?g.members.reduce((s,m)=>s+m[3],0)/g.members.length:null;
 $('gTop').innerHTML=`<div class="gtt"><h2>${esc(g.name)}</h2><span class="gbig ${cls(g.pct)}">${g.pct>0?'▲':g.pct<0?'▼':''}${fmt(Math.abs(g.pct),2)}%</span><span class="gsub"><span>族群指數 <b style="color:var(--ink)">${fmt(g.idx,2)}</b> <span class="${cls(g.chg)}">${g.chg>0?'+':''}${fmt(g.chg,2)}</span></span><span>成分股平均 ${gArrow(avg)}・${g.nq} 檔</span><span>${(GR.date||'').replaceAll('-','/')} 收盤</span></span></div>${g.desc?`<p class="gdesc">${esc(g.desc)}</p>`:''}
 <div class="gstats"><div>月漲幅<small>（近 20 日）</small><b>${gArrow(g.m20)}</b></div><div>相對大盤<b>${gArrow(g.rel)}<small class="blk">大盤 ${T?gArrow(T.pct):'—'}</small></b></div>
 <div>平均總分<b>${gHex(X.sc)}${X.sc!=null?`${fmt(X.sc,1)}<small>/${X.ns} 檔</small>`:'<small>成分股都沒有分數</small>'}</b></div><div>本益比位階<b>${gZ(g.pez)}${g.pe?`<small>${fmt(g.pe,1)} 倍</small>`:''}</b></div>
 <div>${SC?'今年累計營收年增':'今年獲利提升'}<b>${X.ee!=null?`<span class="${cls(X.ee)}">${fmt(X.ee,1)}%</span><small>/${X.ne} 檔</small>`:'<span class="gna">—</span>'}</b></div><div>${SC?'最新月營收年增':'明年獲利提升'}<b>${X.ee2!=null?`<span class="${cls(X.ee2)}">${fmt(X.ee2,1)}%</span><small>/${X.ne2} 檔</small>`:'<span class="gna">—</span>'}</b></div><div>成交金額<b>${fmt(g.val,1)}<small>億</small></b></div><div>成分檔數<b>${g.n}</b></div></div>`;
 const ms=g.members,best=ms[0],worst=ms.at(-1);
 $('gSum').innerHTML=`<h3>成分股彙總</h3><div class="gcg"><div>漲跌家數<b><span class="up">漲 ${g.up}</span>・<span class="dn">跌 ${g.dn}</span>・平 ${g.fl}</b></div>
 <div>平均總分<small>（族群相對刻度：${(()=>{const r=rankOf('sc',false)(g);return r?(r.r<=r.N/3?'前 1/3':r.r<=r.N*2/3?'中段':'後 1/3'):'—'})()}）</small><b>${gHex(X.sc)}${X.sc!=null?fmt(X.sc,1):'<span class="gna">成分股都沒有分數</span>'}</b></div><div>相對族群最強<b>${best?`${esc(best[1])} ${gArrow(best[3]-g.pct)}`:'—'}</b></div><div>相對族群最弱<b>${worst?`${esc(worst[1])} ${gArrow(worst[3]-g.pct)}`:'—'}</b></div></div>`;
 $('gFlow').innerHTML=gFlowHtml(g);gFlowSpark(g);
 $('gLead').innerHTML=gLeadHtml(g);
 const C=g.chip,M=g.mg,sv=v=>v==null?'—':`<span class="${cls(v)}">${v>0?'+':''}${fmt(v)}</span>`;
 $('gChip').innerHTML=`<h3>族群籌碼 <small class="q">${(GR.date||'').replaceAll('-','/')}・三大法人買賣超（百萬元）／資券（張）</small></h3>`+(C||M?`<div class="gcg">
 <div>外資買賣超<b>${C?sv(C.f):'—'}</b></div><div>投信買賣超<b>${C?sv(C.t):'—'}</b></div><div>自營商買賣超<b>${C?sv(C.de):'—'}</b></div>
 <div>三大法人合計<b>${C?sv(C.tot):'—'}</b></div><div>融資餘額<b>${M?fmt(M.mr):'—'}</b></div><div>融資增減<b>${M?sv(M.mr-M.mr0):'—'}</b></div>
 <div>融券餘額<b>${M?fmt(M.sh):'—'}</b></div><div>融券增減<b>${M?sv(M.sh-M.sh0):'—'}</b></div><div>券資比<b>${M&&M.mr?fmt(M.sh/M.mr*100,2)+'%':'—'}</b></div></div>
 <p class="note" style="margin:12px 0 0">法人買賣超是把每檔的買賣超張數乘上當天收盤價換成金額再加總${C?`（${C.n} 檔有資料）`:''}。${M?'':'資券資料晚上 9 點半後更新。'}${C?'':'法人資料下午 5 點半後更新。'}</p>`:`<p class="note">法人與資券資料下次盤後更新後出現（法人約 17:40、資券約 21:30）。</p>`);
 const rk=[['資金流向','vsd',false,v=>`<span class="${cls(v)}">${v>0?'+':''}${fmt(v,2)}</span>`],['站上月線比例','a20',false,v=>fmt(v,0)+'%'],['20 日相對大盤','rel20',false,v=>gArrow(v)],['本益比位階','pez',true,v=>gZ(v)],['漲跌幅','pct',false,v=>gArrow(v)],['相對大盤','rel',false,v=>gArrow(v)],['月漲幅','m20',false,v=>gArrow(v)],[SC?'今年累計營收年增':'今年獲利提升','ee',false,v=>`<span class="${cls(v)}">${fmt(v,1)}%</span>`],['成交金額','val',false,v=>fmt(v,1)+' 億'],['平均總分','sc',false,v=>fmt(v,1)]];
 $('gRank').innerHTML=`<h3>族群排名 <small class="q">各指標在所有族群中的名次（本益比位階越便宜名次越前面）</small></h3>`+rk.map(([t,k,asc,f])=>{const r=rankOf(k,asc)(g),v=gVal(g,k);
  return`<div class="grk"><span>${t}</span><i><em style="width:${r?((r.N-r.r+1)/r.N*100).toFixed(1):0}%"></em></i><span>${r?`第 <b>${r.r}</b> / ${r.N}`:'—'}</span><span>${v==null?'<span class="gna">—</span>':f(v)}</span></div>`}).join('');
 drawGK(g)}
async function drawGK(g){const svg=$('gK'),D=await getGK(g.id);if(GS.sel!==g.id)return;
 if(!D||!D.d||D.d.length<2){svg.innerHTML='';$('gKInfo').textContent='族群 K 線資料下次更新後出現。';$('gKR').innerHTML='';return}
 const B=D.d.map((d,i)=>({d,d2:d,o:D.o[i],h:Math.max(D.h[i],D.o[i],D.c[i]),l:Math.min(D.l[i],D.o[i],D.c[i]),c:D.c[i],v:D.v[i]}));
 if(GS.kid!==g.id){const wide=innerWidth>=900;GS.K={n:Math.min(B.length,wide?250:90),end:0};GS.kid=g.id}
 const md=d=>d.slice(5).replace('-','/'),ym=d=>d.slice(0,7).replace('-','/');
 const R=[['3月',66],['6月',125],['1年',250],['全部',1e4]];
 const sync=()=>{const st=GS.K;const fi=R.findIndex(([,v])=>Math.min(v,B.length)===st.n);$('gKR').innerHTML=R.map(([t,v],i)=>`<button data-v="${v}" class="${i===fi&&!st.end?'on':''}">${t}</button>`).join('')+`<button data-z="1.5" aria-label="拉遠">－</button><button data-z="0.67" aria-label="拉近">＋</button>`+(st.end>0?`<button data-z="0">最新 ›</button>`:'')};
 const o={st:GS.K,mas:[5,10,20,60],panes:['vol'],vUnit:'億元',dlab:(d,n)=>n>200?ym(d):md(d),dname:x=>x.d,
  info:(a,b,n,len)=>{$('gKInfo').textContent=`${a.replaceAll('-','/')} – ${b.replaceAll('-','/')}，${n} 根${n<len?'（可拖曳看更早）':''}・資料共 ${len} 個交易日`},sync};
 $('gKSub').textContent='族群指數（市值加權）・日 K・MA5/10/20/60';
 kChart(svg,B,o);sync();
 $('gKR').onclick=e=>{const t=e.target.closest('button');if(!t)return;const st=GS.K;
  if(t.dataset.v){st.n=+t.dataset.v;st.end=0}else if(t.dataset.z==='0')st.end=0;else{const z=+t.dataset.z,c=st.end+st.n/2;st.n=Math.max(10,st.n*z);st.end=c-st.n/2}kChart(svg,B,o);sync()};
 $('gKNote').innerHTML=`族群指數＝成分股以市值加權的每日漲跌連乘而成（${esc(B[0].d.replaceAll('-','/'))} 收盤＝1000），下方是族群成交金額（億元）。紅 K 收高、綠 K 收低；可左右拖曳、按「－／＋」或 Ctrl（Mac 按 ⌘）＋滾輪縮放。`}
/* ---------- 族群總覽：熱力圖、輪動象限、資金流向、貢獻點數 ---------- */
function squarify(items,x,y,w,h){const out=[],tot=items.reduce((a,b)=>a+b.v,0);if(!tot)return out;let rest=items.map(o=>({...o,a:o.v/tot*w*h}));
 while(rest.length){const short=Math.min(w,h);let row=[],best=Infinity;
  for(const it of rest){const r=[...row,it],s=r.reduce((a,b)=>a+b.a,0),mx=Math.max(...r.map(o=>o.a)),mn=Math.min(...r.map(o=>o.a)),worst=Math.max(short*short*mx/(s*s),s*s/(short*short*mn));if(worst>best)break;best=worst;row=r}
  const s=row.reduce((a,b)=>a+b.a,0),th=s/short;let off=0;
  for(const it of row){const len=it.a/th;if(w>=h)out.push({...it,x,y:y+off,w:th,h:len});else out.push({...it,x:x+off,y,w:len,h:th});off+=len}
  if(w>=h){x+=th;w-=th}else{y+=th;h-=th}rest=rest.slice(row.length)}
 return out}
const heatC=p=>{if(p==null)return'var(--zone)';const t=Math.min(1,Math.abs(p)/4);return p>0?`color-mix(in srgb,var(--up) ${Math.round(18+t*72)}%,var(--card))`:p<0?`color-mix(in srgb,var(--dn) ${Math.round(18+t*72)}%,var(--card))`:'var(--zone)'};
const OV=[['heat','熱力圖'],['rot','輪動象限'],['flow','資金流向'],['pt','貢獻點數']];
function gOvSet(){const t=GS.tab;return GR.groups.filter(g=>gIn(g,t))}
function renderGOv(){const el=$('gOv');if(!GR||!GR.groups)return;const L=gOvSet(),scope=GS.tab==='全部'?'官方產業':GS.tab;
 const cw=el.clientWidth-(innerWidth<700?34:42),W=cw>200?cw:900,mob=innerWidth<700;let body='',note='';
 if(GS.ov==='heat'){const H=mob?420:360,R=squarify(L.filter(g=>g.val>0).sort((a,b)=>b.val-a.val).map(g=>({g,v:g.val})),0,0,W,H);
  body=`<svg viewBox="0 0 ${W} ${H}" class="gheat" role="img" aria-label="族群熱力圖">${R.map(r=>{const g=r.g,big=r.w>64&&r.h>34,sm=r.w>40&&r.h>20;return`<g data-g="${esc(g.id)}" class="ght${g.id===GS.sel?' sel':''}"><rect x="${r.x+1}" y="${r.y+1}" width="${Math.max(0,r.w-2)}" height="${Math.max(0,r.h-2)}" rx="4" fill="${heatC(g.pct)}"><title>${esc(g.name)}・${g.pct>0?'+':''}${fmt(g.pct,2)}%・成交 ${fmt(g.val,1)} 億</title></rect>${sm?`<text x="${r.x+r.w/2}" y="${r.y+r.h/2-(big?3:-4)}" text-anchor="middle" class="ghn" style="font-size:${Math.min(15,Math.max(10,r.w/7))}px">${(()=>{const f=Math.min(15,Math.max(10,r.w/7)),k=Math.max(1,Math.floor((r.w-6)/f));return esc(g.name.length>k?g.name.slice(0,k):g.name)})()}</text>${big?`<text x="${r.x+r.w/2}" y="${r.y+r.h/2+14}" text-anchor="middle" class="ghp">${g.pct>0?'+':''}${fmt(g.pct,2)}%</text>`:''}`:''}</g>`}).join('')}</svg>`;
  note=`方塊大小＝今天成交金額、顏色＝族群指數漲跌（紅漲綠跌，越深漲跌越多，4% 以上最深）。範圍：${scope}，點方塊看族群。`}
 else if(GS.ov==='rot'){const P=L.filter(g=>g.rel20!=null&&g.rel5!=null);if(!P.length){body='<p class="note">輪動資料下次盤後更新後出現。</p>'}else{
  const H=mob?380:340,mx=Math.max(3,...P.map(g=>Math.abs(g.rel20)))*1.1,my=Math.max(2,...P.map(g=>Math.abs(g.rel5)))*1.1,X=v=>W/2+v/mx*(W/2-30),Y=v=>H/2-v/my*(H/2-24),vm=Math.max(...P.map(g=>g.val||0))||1;
  const lab=new Set(P.slice().sort((a,b)=>(b.val||0)-(a.val||0)).slice(0,mob?10:18).map(g=>g.id));lab.add(GS.sel);
  body=`<svg viewBox="0 0 ${W} ${H}" class="grot" role="img" aria-label="族群輪動象限">
  <rect x="${W/2}" y="0" width="${W/2}" height="${H/2}" class="q1"/><rect x="0" y="0" width="${W/2}" height="${H/2}" class="q2"/><rect x="0" y="${H/2}" width="${W/2}" height="${H/2}" class="q3"/><rect x="${W/2}" y="${H/2}" width="${W/2}" height="${H/2}" class="q4"/>
  <line x1="${W/2}" x2="${W/2}" y1="0" y2="${H}" stroke="var(--line)"/><line y1="${H/2}" y2="${H/2}" x1="0" x2="${W}" stroke="var(--line)"/>
  <text x="${W-8}" y="18" text-anchor="end" class="gqt up">領先 ↗</text><text x="8" y="18" class="gqt st">↖ 轉強</text><text x="8" y="${H-8}" class="gqt dn">↙ 落後</text><text x="${W-8}" y="${H-8}" text-anchor="end" class="gqt wk">轉弱 ↘</text>
  <text x="${W-8}" y="${H/2+14}" text-anchor="end" class="btax">近 20 日相對大盤 →</text><text x="${W/2+4}" y="12" class="btax">↑ 近 5 日相對大盤</text>
  ${P.map(g=>{const r=4+Math.sqrt((g.val||0)/vm)*14,cx=X(g.rel20),cy=Y(g.rel5);return`<g data-g="${esc(g.id)}" class="grd${g.id===GS.sel?' sel':''}"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${heatC(g.pct)}" stroke="${g.id===GS.sel?'var(--ink)':'var(--mut)'}" stroke-width="${g.id===GS.sel?2:.8}"><title>${esc(g.name)}・近 20 日相對大盤 ${fmt(g.rel20,1)}%・近 5 日 ${fmt(g.rel5,1)}%</title></circle>${lab.has(g.id)?`<text x="${(cx+r+3).toFixed(1)}" y="${(cy+4).toFixed(1)}" class="grl">${esc(g.name)}</text>`:''}</g>`}).join('')}</svg>`;
  note=`橫軸＝近 20 日族群漲幅減加權指數、縱軸＝近 5 日；圓越大成交金額越大。族群通常會依「轉強 → 領先 → 轉弱 → 落後」順時針輪動，右上是目前的主流，左上是剛開始有資金進來的。`}}
 else if(GS.ov==='flow'){const P=L.filter(g=>g.vsd!=null);if(!P.length)body='<p class="note">資金流向資料下次盤後更新後出現。</p>';else{
  const inn=P.slice().sort((a,b)=>b.vsd-a.vsd).slice(0,8),out=P.slice().sort((a,b)=>a.vsd-b.vsd).slice(0,8),mx=Math.max(.05,...P.map(g=>Math.abs(g.vsd)));
  const bar=g=>`<div class="gfb" data-g="${esc(g.id)}"><span>${esc(g.name)}</span><i><em class="${g.vsd>=0?'up':'dn'}" style="width:${(Math.abs(g.vsd)/mx*100).toFixed(1)}%"></em></i><b class="${cls(g.vsd)}">${g.vsd>0?'+':''}${fmt(g.vsd,2)}</b><small>${g.stk>0?'連強 '+g.stk+' 天':g.stk<0?'連弱 '+(-g.stk)+' 天':''}</small></div>`;
  body=`<div class="gflow"><div><h4 class="up">資金流入</h4>${inn.filter(g=>g.vsd>0).map(bar).join('')||'<p class="note">—</p>'}</div><div><h4 class="dn">資金流出</h4>${out.filter(g=>g.vsd<0).map(bar).join('')||'<p class="note">—</p>'}</div></div>`;
  note=`資金流向＝族群成交金額占全市場的比重，近 5 日平均減近 20 日平均（百分點）。正的代表最近錢往這裡跑；「連強」＝連續幾天漲幅贏大盤。範圍：${scope}。`}}
 else{const P=L.filter(g=>g.pt!=null);if(!P.length)body='<p class="note">貢獻點數資料下次盤後更新後出現（只有上市股票算得出來）。</p>';else{
  const S=P.slice().sort((a,b)=>b.pt-a.pt),top=[...S.slice(0,8),...S.slice(-8).filter(g=>!S.slice(0,8).includes(g))].filter(g=>g.pt),mx=Math.max(1,...top.map(g=>Math.abs(g.pt))),T=GR.taiex;
  body=`<div class="gpts">${top.map(g=>`<div class="gfb" data-g="${esc(g.id)}"><span>${esc(g.name)}</span><i class="mid"><em class="${g.pt>=0?'up':'dn'}" style="width:${(Math.abs(g.pt)/mx*50).toFixed(1)}%;${g.pt>=0?'left:50%':'right:50%'}"></em></i><b class="${cls(g.pt)}">${g.pt>0?'+':''}${fmt(g.pt,1)}</b><small>5 日 ${g.pt5==null?'—':(g.pt5>0?'+':'')+fmt(g.pt5,0)}</small></div>`).join('')}</div>`;
  note=`今天每個族群讓加權指數漲跌幾點（只算上市股票：前一日市值占上市總市值比重 × 今天漲跌幅 × 前一日指數）。${GS.tab==='全部'&&T&&T.pts!=null?`今天加權指數 ${T.pts>0?'+':''}${fmt(T.pts,1)} 點，各產業加總 ${(()=>{const v=P.reduce((a,g)=>a+g.pt,0);return(v>0?'+':'')+fmt(v,1)})()} 點（差距來自除權息調整與股數更新）。`:'產業鏈、主題的成分股可能重複，不能直接相加。'}`}}
 el.innerHTML=`<div class="govh"><h3>族群總覽 <small class="q">${esc(scope)}・${(GR.date||'').replaceAll('-','/')}</small></h3><div class="tools">${OV.map(([k,t])=>`<button data-ov="${k}" class="${GS.ov===k?'on':''}">${t}</button>`).join('')}</div></div><div class="govb">${body}</div><p class="note" style="margin:8px 0 0">${note}</p>`}
$('gOv').onclick=e=>{const b=e.target.closest('[data-ov]');if(b){GS.ov=b.dataset.ov;renderGOv();return}
 const g=e.target.closest('[data-g]');if(g){GS.sel=g.dataset.g;GS.open=true;GS.more=false;GS.mf='all';renderGList();renderGDet();renderGOv();const r=$('gList').querySelector('.grw.sel');if(r)r.scrollIntoView({block:'nearest',behavior:'smooth'});if(innerWidth<=1050)$('gList').closest('.glist').scrollIntoView({behavior:'smooth'})}};
let govW=0;new ResizeObserver(es=>{const w=Math.round(es[0].contentRect.width);if(Math.abs(w-govW)<8||!w)return;govW=w;if(GR&&$('gOv').closest('section').classList.contains('on'))renderGOv()}).observe($('gOv'));
async function renderGroups(){
 await loadGroups();await loadScreen();
 if(!GR||!GR.groups||!GR.groups.length){$('gList').innerHTML='<p class="gempty">族群資料第一次產生中，大約 10～20 分鐘後重新整理就會出現。</p>';$('gDet').hidden=true;$('gTabs').innerHTML='';$('gHead').innerHTML='';return}
 $('gDet').hidden=false;
 GR.groups.forEach(g=>g.x=g.x||gExtra(g));
 if(!GS.sel||!GR.groups.some(g=>g.id===GS.sel)){const f=GR.groups.filter(g=>gIn(g,GS.tab)).sort((a,b)=>b.pct-a.pct);GS.sel=(f[0]||GR.groups[0]).id}
 $('gC5').innerHTML=Object.entries(G_C5).map(([k,v])=>`<option value="${k}"${GS.c5===k?' selected':''}>${v[0]}</option>`).join('');
 renderGList();renderGDet();renderGOv();
 $('gFoot').innerHTML=`${(GR.date||'').replaceAll('-','/')} 收盤・上市${GR.otc?'＋上櫃':''}共 ${GR.groups.filter(gInd).length} 個產業、${GR.groups.filter(g=>g.tab==='產業鏈').length} 個產業鏈族群・${SC?`總分用全市場選股（${SC.n} 檔有分數，算法見首頁）；營收年增是成分股平均`:`總分只算有追蹤的股票（${INDEX.stocks.length} 檔）`}`;
 if(!grScore)grScores().then(()=>{GR.groups.forEach(g=>g.x=gExtra(g));if($('gList').closest('section').classList.contains('on')){renderGList();renderGDet();renderGOv()}})}
$('gReload').onclick=()=>{GR=null;GS.gk={};GS.kid=null;grScore=null;homeRows=null;$('gList').innerHTML='<p class="note" style="padding:16px">重新讀取中…</p>';renderGroups()};
$('gTabs').onclick=e=>{const b=e.target.closest('[data-gt]');if(!b)return;GS.tab=b.dataset.gt;const cur=GR.groups.find(g=>g.id===GS.sel);if(!cur||!gIn(cur,GS.tab)){const f=gFiltered();if(f[0]){GS.sel=f[0].id;GS.open=innerWidth>1050;GS.more=false;GS.mf='all';renderGDet()}}renderGList();renderGOv()};
$('gC5').onchange=e=>{GS.c5=e.target.value;GS.sort=GS.c5;GS.dir=-1;renderGList()};
$('gDet').addEventListener('click',e=>{const r=e.target.closest('.gld[data-c]');if(r){location.hash='stock';showStock(r.dataset.c);scrollTo(0,0)}});
$('gHead').onclick=e=>{const b=e.target.closest('[data-gs]');if(!b)return;const k=b.dataset.gs;if(GS.sort===k)GS.dir*=-1;else{GS.sort=k;GS.dir=k==='name'||k==='pez'?1:-1}renderGList()};
let gqT;$('gQ').oninput=e=>{clearTimeout(gqT);gqT=setTimeout(()=>{GS.q=e.target.value;if(GR)renderGList()},200)};
$('gList').onclick=e=>{
 if(e.target.closest('.gtodet')){$('gDet').scrollIntoView({behavior:'smooth',block:'start'});return}
 if(e.target.closest('[data-gmore]')){GS.more=!GS.more;renderGList();return}
 const mf=e.target.closest('[data-mf]');if(mf){GS.mf=mf.dataset.mf;GS.more=false;renderGList();return}
 const th=e.target.closest('[data-ms]');if(th){const k=th.dataset.ms;if(GS.ms===k)GS.md*=-1;else{GS.ms=k;GS.md=k==='name'?1:-1}renderGList();return}
 const tr=e.target.closest('tr[data-c]');if(tr){location.hash='stock';showStock(tr.dataset.c);scrollTo(0,0);return}
 const r=e.target.closest('.grw');if(!r)return;const id=r.dataset.g;
 if(GS.sel===id)GS.open=!GS.open;else{GS.sel=id;GS.open=true;GS.more=false;GS.mf='all';renderGDet()}renderGList();
 if(innerWidth<=1050)$('gList').querySelector('.grw.sel')?.scrollIntoView({block:'nearest'})};
$('gList').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.grw')){e.preventDefault();e.target.click()}};
let gkW=0;new ResizeObserver(es=>{const w=Math.round(es[0].contentRect.width);if(w===gkW||!w)return;gkW=w;if(GR&&GS.sel&&$('gK').closest('section').classList.contains('on')){const g=GR.groups.find(x=>x.id===GS.sel);if(g)drawGK(g)}}).observe($('gKP'));

/* ---------- 小博士：主題區塊可自由編輯、新增、刪除 ---------- */
const LEARN_DEF=[{"k": "method", "c": "網站說明", "t": "網站說明：總覽、資料來源與更新時間", "h": "<p class=\"note\">這一類把網站每一頁用到的資料、統計方式、燈號和紅黑點的計算規則都寫下來。所有數字都是程式依固定公式自動算的，推估值是用過去成長率外推，<b>不是法人預估</b>，只供參考。</p><h4>一、各頁說明在哪裡</h4><ul class=\"ltbl\"><li><span>首頁</span>全市場贏勢股 TOP 5、四欄選股排行、大盤溫度計 →「網站說明：首頁」</li><li><span>個股研究</span>上方數字與 13 個分頁（量化追蹤、營運雷達、本益比位階、撐壓通道、即時、K線、營收、盈餘、主力、資券、新聞、股利、基本資料）→「網站說明：個股研究」</li><li><span>買賣訊號</span>總分 0～100 與評分項目、大盤濾網、總分紅黃綠燈 →「網站說明：買賣訊號與總分」；命中率回測 →「網站說明：首頁」</li><li><span>投資組合</span>成本、手續費、證交稅、損益 →「網站說明：投資組合」</li><li><span>自選股</span>每一欄的算法 →「網站說明：自選股」</li><li><span>大盤、族群</span>大盤本益比、溫度計、類股、族群指數、產業鏈、輪動、廣度、資金流向、貢獻點數、龍頭與補漲 →「網站說明：大盤與族群」</li><li><span>技術分析</span>趨勢燈、強弱燈、動能燈、多空線紅點黑點、趨勢三階段 →「網站說明：技術分析燈號與紅黑點」</li></ul><h4>二、資料從哪裡來</h4><div class=\"flow\"><div class=\"fsrc\"><span>證交所／櫃買中心</span><small>每日行情、三大法人、融資融券、本益比、產業別、月營收彙總</small></div><div class=\"fsrc\"><span>FinMind</span><small>歷史股價、月營收、財報、EPS、本益比河流、股利、新聞</small></div><div class=\"fsrc\"><span>集保／觀測站／Yahoo</span><small>大戶散戶持股（每週）、每季 EPS 彙總、60 分 K</small></div><div class=\"farr\">每個交易日盤後自動更新 ➜</div><div class=\"fdst\">Snowball</div></div><ul class=\"ltbl\"><li><span>每日行情</span>開高低收、成交量、成交金額：證交所每日收盤行情（MI_INDEX）＋櫃買中心每日行情，一次抓全部上市櫃股票。</li><li><span>三大法人</span>外資、投信、自營商買賣超：證交所 T86＋櫃買三大法人。</li><li><span>融資融券</span>證交所、櫃買信用交易餘額（追蹤股票另由 FinMind 補近一年）。</li><li><span>本益比、殖利率</span>證交所 BWIBBU（上市）、櫃買本益比（上櫃）；個股研究用 FinMind 近五年每日本益比（每週抓一次，中間照收盤價等比例換算到最新一天）。</li><li><span>月營收、財報</span>FinMind（源頭是公開資訊觀測站）；全市場選股用證交所、櫃買月營收開放資料與觀測站綜合損益表彙總表（每季累計 EPS）。</li><li><span>集保持股</span>集保結算所股權分散表：千張大戶＝第 15 級（超過 1,000 張），散戶＝第 1～9 級（100 張以下）。每週一筆。</li><li><span>早期股價</span>技術分析頁 2004 年起的日線：FinMind（一次抓好存著）；不在追蹤清單的股票由瀏覽器即時向 FinMind 查。</li><li><span>60 分 K</span>FinMind 免費版沒有分鐘資料，改用 Yahoo 公開圖表資料（非官方），只有追蹤清單的股票有。</li></ul><h4>三、什麼時候更新（台灣時間，週一到週五）</h4><ul class=\"ltbl\"><li><span>15:00</span>收盤行情：股價、成交量、首頁排行、族群、大盤。</li><li><span>17:45</span>三大法人買賣超公布後再更新一次。</li><li><span>21:45</span>融資融券公布後再更新一次。</li><li><span>每天 09:00</span>補月營收、財報（有新一期才抓，含週末）。</li><li><span>每週</span>集保大戶散戶、本益比河流、族群歷史補資料。</li></ul><p class=\"note\">頁面上方「資料來源」那一行會顯示最後更新時間。某一項抓取失敗時會保留上一次的資料，不會讓網站變空白。</p><h4>四、全站共用的顏色與標準</h4><ul class=\"ltbl\"><li><span>漲跌顏色</span>台股慣例：紅色＝上漲、綠色＝下跌；漲跌幅 ≥ 9.5% 以紅底／綠底標示漲停、跌停。</li><li><span>總分燈號</span><i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#e0303f;vertical-align:-1px;margin:0 3px\"></i>70 分以上（建議買進）<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#e6a817;vertical-align:-1px;margin:0 3px\"></i>50～69 分（中立）<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#1f9a5c;vertical-align:-1px;margin:0 3px\"></i>50 分以下（建議賣出／不值得投資）</li><li><span>本益比位階</span>全站同一套五區：＞+1 昂貴（過熱）、+0.5～+1 偏貴（微熱）、−0.5～+0.5 合理（正常）、−1～−0.5 低估（低溫）、＜−1 便宜（過冷）。位階＝（目前本益比 − 平均）÷ 標準差。</li><li><span>推估箭頭</span>紅色↑＝推估比前一年成長、綠色↓＝推估衰退。</li></ul>"}, {"k": "site-home", "c": "網站說明", "t": "網站說明：首頁", "h": "<p class=\"note\">首頁的排行範圍是<b>上市＋上櫃全部公司</b>（不含 ETF、權證），不是只看追蹤清單；「自選組合」那一欄例外，只看你自己的自選股。資料每個交易日 15:00 後由程式 scripts/screen.py 算好，存成 screen.json。</p><h4>一、誰能進排行</h4><ul class=\"ltbl\"><li><span>流動性門檻</span>近 20 個交易日平均成交金額 ≥ 0.1 億元（1,000 萬）才進排行，太冷門的不列。</li><li><span>資料天數</span>至少要有 60 個交易日的行情，而且最新一天有成交。</li></ul><h4>二、全市場總分（0～100）</h4><div class=\"wbars\"><div><span>本益比位置</span><i style=\"width:100%\"></i><b>×1.2</b></div><div><span>成長動能</span><i style=\"width:100%\"></i><b>×1.2</b></div><div><span>技術面</span><i style=\"width:83%\"></i><b>×1.0</b></div><div><span>相對強弱</span><i style=\"width:83%\"></i><b>×1.0</b></div><div><span>法人籌碼</span><i style=\"width:75%\"></i><b>×0.9</b></div></div><p class=\"note\">上面是預設權重；如果命中率回測證明調整後的權重在「沒用來調整的期間」比較準，網站會自動改用回測權重（首頁「分數準不準？」的「各評分項目有沒有用」表格會列出目前權重）。每項先打 −2～+2 分，總分＝50 ＋ 加權平均 × 25，再減掉大盤濾網的扣分。少了需要個股財報推估的「估值空間」，所以和追蹤股票在「買賣訊號」頁的分數可能略有不同。</p><ul class=\"ltbl\"><li><span>本益比位置 ×1.2</span>目前本益比 ÷ 近五年每月底本益比的平均 − 1（資料不到兩年時用近一年多的每日本益比）。低於平均 20% 以上 +2、低 7～20% +1、−7%～+10% 0、高 10～25% −1、高 25% 以上 −2。</li><li><span>成長動能 ×1.2</span>兩半相加。①最新月營收年增率：＞15% +1、＞0% +0.5、＞−10% −0.5、其餘 −1。②今年累計營收年增率：＞10% +1、＞2% +0.5、＞−3% −0.5、其餘 −1。</li><li><span>技術面 ×1.0</span>收盤在 20 日線之上 +0.5、之下 −0.5；在 60 日線之上 +0.5、之下 −0.5；20 日線高於 60 日線 +0.5、低於 −0.5；RSI(14)＞75 −0.5、＜25 +0.5；K＞D +0.25、否則 −0.25；合計限制在 ±2。</li><li><span>法人籌碼 ×0.9</span>近 10 個交易日三大法人買賣超金額合計 ÷ 同期成交金額：＞6% +2、＞1.5% +1、±1.5% 0、＜−1.5% −1、＜−6% −2。</li><li><span>相對強弱 ×1.0</span>（近 20 日漲幅 − 同期加權指數漲幅）和（近 60 日漲幅 − 同期加權指數漲幅）各半：超過 +15 個百分點 +2、+5～+15 +1、±5 0、−5～−15 −1、落後超過 15 −2。強勢股通常會延續一段時間。</li><li><span>大盤濾網</span>加權指數收盤跌破 60 日線、而且 20 日線低於 60 日線（空頭排列）＝偏空，所有總分扣 8 分；只符合其中一個＝轉弱，扣 4 分；大盤本益比位階（近五年）超過 +1 再扣 3 分。大盤轉強就自動恢復。</li><li><span>同分怎麼排</span>同分時再比「各項不設上下限的細分值」（例如本益比低更多、營收成長更多的排前面），所以 TOP 5 不會並列。</li></ul><h4>三、命中率回測（首頁「分數準不準？」）</h4><ul class=\"ltbl\"><li><span>怎麼做</span>過去約一年每 5 個交易日當一個評分日，只用當天以前看得到的資料替全市場成交金額夠的股票算總分（本益比用當天或當月底的、月營收只用已公布的月份〔每月 10 日公布上月〕、法人用前 10 日、大盤濾網用當時的加權指數），再看之後 5 日、20 日的股價。</li><li><span>贏大盤率</span>股票漲幅大於同期加權指數漲幅的比例；上漲率＝股票漲幅大於 0 的比例；平均超額報酬＝股票漲幅 − 加權指數漲幅的平均。「全部股票」那一列就是隨便挑的基準，高分組要比它高才算分數有用。</li><li><span>項目預測力</span>IC＝每個評分日裡項目分數和之後 20 日超額報酬的等級相關係數，再平均；0.03 以上算有效、0 附近看不出效果、負的代表反向。</li><li><span>權重調整</span>前 60% 的評分日算 IC，權重＝預設 ×（1 ＋ IC ÷ 0.05，限制 0.4～1.8 倍），再和預設各半平均；拿後 40% 沒用過的評分日比較「每天總分前 20%」之後 20 日的平均超額報酬，調整後比較好才採用，最後用全部評分日重算權重。</li><li><span>限制</span>期間只有約一年；法人、月營收、月底本益比的歷史如果不夠，那一項在那段期間不計分；沒有算手續費、稅與滑價；過去的命中率不保證未來。每天盤後重算。</li></ul><h4>四、每月焦點</h4><ul class=\"ltbl\"><li><span>贏勢股 TOP 5</span>進排行的股票依總分由高到低取前 5 名；卡片上的小走勢圖是近 20 個交易日收盤價，紅色＝20 日前到今天上漲、綠色＝下跌。</li><li><span>大盤溫度計</span>大盤本益比位階（算法見「網站說明：大盤與族群」），年數跟著大盤頁的 3 年／5 年切換。</li></ul><h4>五、選股排行四欄</h4><ul class=\"ltbl\"><li><span>贏勢股</span>總分最高的前 5 名（按「更多」看到 10 名）。</li><li><span>自選組合</span>你目前選的自選組合，依總分排序；這一欄用追蹤股票的完整總分（含估值空間，同買賣訊號頁）。</li><li><span>價值股</span>本益比位階最低（最便宜）的排前面。位階＝（目前本益比 − 近五年月底本益比平均）÷ 標準差；虧損、沒有本益比的股票不列。</li><li><span>動能股</span>只列「獲利擴大、虧損縮小、由虧轉盈」三種成長型，依近四季 EPS 比前四季的成長幅度排序。由虧轉盈當作成長 100%；前四季 EPS 不到 0.5 元又成長超過 100% 的標「獲利擴大・基期低」，也當作 100%，避免小基期的誇張倍數排到最前面。</li></ul><h4>六、獲利動能怎麼算</h4><ul class=\"ltbl\"><li><span>資料</span>近四季 EPS 合計 vs 前四季 EPS 合計。全市場用公開資訊觀測站每季累計 EPS 相減取得單季；抓不到時，上市股改用「收盤價 ÷ 本益比」反推今天和一年前的近四季 EPS。</li><li><span>六種方向</span>前後都賺、賺更多＝獲利擴大；前後都賺、賺更少＝獲利下修；前後都虧、虧更少＝虧損縮小；虧更多＝虧損擴大；前虧後賺＝由虧轉盈；前賺後虧＝由盈轉虧（圖解見「動能方向」主題）。</li><li><span>百分比</span>獲利擴大／下修＝近四季 ÷ 前四季 − 1；虧損縮小／擴大＝（近四季 − 前四季）÷ 前四季虧損的絕對值。</li></ul><p class=\"note\">點任一檔會打開「個股研究」；不在追蹤清單的股票，會顯示這份全市場資料的摘要，並可按「加入追蹤」。</p>"}, {"k": "site-stock", "c": "網站說明", "t": "網站說明：個股研究", "h": "<p class=\"note\">個股研究只看「追蹤清單」裡的股票（存在 data/s/代號.json，近六年股價）。每個數字的算法如下。</p><h4>一、上方六格</h4><ul class=\"ltbl\"><li><span>股價、漲跌</span>最近一個交易日收盤價；漲跌＝今日收盤 − 前一日收盤，百分比＝漲跌 ÷ 前一日收盤。</li><li><span>本益比</span>FinMind 每日本益比（源頭證交所）；一週內抓過就照收盤價等比例換算到最新一天（EPS 不變）。</li><li><span>EPS（近四季）</span>最近四季單季 EPS 加總。</li><li><span>現金殖利率</span>個股：證交所公布的殖利率（近一年現金股利 ÷ 股價）。ETF：除息交易日落在近一年內的現金配息合計 ÷ 目前股價（同一除息日只算一次）。</li><li><span>股價淨值比</span>FinMind 每日淨值比，同樣照收盤價換算到最新一天。</li><li><span>52 週高／低</span>近 250 個交易日收盤價的最高與最低。</li></ul><h4>二、各分頁</h4><ul class=\"ltbl\"><li><span>量化追蹤</span>近 20 個交易日每天重算一次總分（規則同買賣訊號），拆成基本面（估值空間、本益比位置、成長動能、券商目標價）、技術面、籌碼面三段，每段高度＝該段分數 × 該段權重占比，三段疊起來就是當天總分。過去每一天只用當天以前的股價與法人資料，基本面用目前的財報。</li><li><span>營運雷達</span>四軸各 0～3 分、滿分 12，都和去年同季比。庫存天數＝季底存貨 ÷ 當季營業成本 × 91 天：縮短 15% 以上 3、縮短 5～15% 2、±5% 內 1、拉長 0。研發費用：成長 20% 以上 3、10～20% 2、0～10% 1、衰退 0。合約負債（客戶預付訂金）：成長 30% 以上 3、10～30% 2、0～10% 1、減少 0。ROE＝單季淨利 × 4 ÷ 股東權益：20% 以上 3、15～20% 2、10～15% 1、其餘 0。</li><li><span>本益比位階</span>預估本益比＝每月底收盤 ÷ 當時推估的今年（或明年）EPS；只用當時已公布的資料（季報晚 2 個月、月營收晚 1 個月）。五色帶＝近 3 或 5 年的平均 ±0.5／±1 個標準差；本益比超過 200 倍或虧損的月份不計。</li><li><span>撐壓通道</span>壓力＝近 10 個交易日最高價、支撐＝近 10 個交易日最低價；通道位置＝（收盤 − 支撐）÷（壓力 − 支撐），0%＝貼近支撐、100%＝貼近壓力，67% 以上算上段、33% 以下算下段。通道中線（壓力與支撐平均）近 5 日上升 0.5% 以上＝上行、下跌 0.5% 以上＝下行、其餘持平。</li><li><span>即時・股價走勢</span>免費資料沒有盤中報價，顯示盤後資料並附證交所、Yahoo 即時連結。走勢圖：MA20（橘）、MA60（藍）；趨勢線（虛線）＝這段期間收盤價的線性回歸，頭尾漲幅 ＞+5% 上升、＜−5% 下跌、其餘持平，R² ＜ 0.3 標「不明顯」。底色分段：價格從高點回落或從低點反彈超過門檻（1 月 4%、3 月 6%、6 月 8%、1 年 10%）就切一段，每段漲幅 ＞+5% 紅色上升、＜−5% 綠色下跌、其餘灰色持平；「目前走勢」＝最後一段。</li><li><span>即時・技術面摘要</span>收盤 vs MA20、MA60（站上紅、跌破綠）；均線排列 MA20＞MA60 多頭；RSI(14) ＞70 過熱、＜30 超賣；KD(9) K＞D 紅；近 20 日漲跌。</li><li><span>K線</span>日 K（均線 5／20／60 日）、週 K（5／10／20 週）、月 K（3／6／12 月），週月 K 由日資料彙總。日 K 下方依序：成交量、KD(9,3,3)、三大法人買賣超（張）、千張大戶持股比例、100 張以下散戶持股比例（集保每週，對齊到那一週之後的每一天）。</li><li><span>營收</span>近 12 個月營收柱狀圖；單月年增率＝當月 ÷ 去年同月 − 1；累計年增率＝今年 1 月起累計 ÷ 去年同期累計 − 1。月營收推估：見下方第三節。</li><li><span>盈餘</span>近 20 季單季 EPS，紅柱＝比去年同季成長、綠柱＝衰退；三率＝毛利 ÷ 營收、營業利益 ÷ 營收、淨利 ÷ 營收（單季）。</li><li><span>主力</span>券商分點資料要付費，改看三大法人近 5／20／60 日累計買賣超（張），以及集保千張大戶、100 張以下散戶持股比例近 52 週走勢與週變化（百分點）。</li><li><span>資券</span>融資、融券餘額（張）與增減；券資比＝融券餘額 ÷ 融資餘額 × 100%。</li><li><span>新聞、股利</span>新聞：FinMind 新聞標題，每天更新一次。股利：FinMind 股利政策，殖利率欄＝該次現金股利 ÷ 目前股價。</li><li><span>基本資料</span>市值＝最新收盤 × 已發行股數；每股淨值＝母公司權益 ÷ 股數；本益比＝收盤 ÷ 近四季 EPS；ROE（單季）＝單季淨利 ÷ 母公司權益、ROE（近四季）＝近四季淨利 ÷ 母公司權益；ROA＝單季淨利 ÷ 總資產（都未年化）。</li></ul><h4>三、推估 EPS 與月營收</h4><ul class=\"ltbl\"><li><span>成長率</span>EPS：近四季合計 ÷ 前四季合計 − 1，限制在 −20%～+30% 再打七折。營收：近 12 個月 ÷ 前 12 個月 − 1，限制在 −20%～+35% 再打七折。資料不足一律用 3%。</li><li><span>今年</span>已公布的季 EPS、月營收用實際數字，還沒公布的用「去年同期 ×（1＋成長率）」補上。</li><li><span>明年、後年</span>年度 EPS：前一年推估 ×（1＋成長率）。月營收推估圖更細：明年每月成長率＝整體成長率＋（今年該月實際年增 − 整體成長率）× 50%，後年只保留 25%，用「同月」相乘所以淡旺季形狀會保留；實線＝已公布、虛線＝推估。</li></ul><p class=\"note\">點上方「＋ 加入自選」可以把這檔加進任一個自選組合；不在追蹤清單的代號可以按「加入追蹤」，下次自動更新後就會有資料。</p>"}, {"k": "site-signal", "c": "網站說明", "t": "網站說明：買賣訊號與總分", "h": "<p class=\"note\">「買賣訊號」、自選股的總分、個股研究的量化追蹤都用同一套規則（程式 sigCalc）。每一項先打 −2～+2 分，再依權重加權平均：<b>總分＝50 ＋ 加權平均 × 25</b>，所以全部 +2 是 100 分、全部 −2 是 0 分。</p><div class=\"wbars\"><div><span>估值空間</span><i style=\"width:100%\"></i><b>×1.4</b></div><div><span>本益比位置</span><i style=\"width:86%\"></i><b>×1.2</b></div><div><span>成長動能</span><i style=\"width:86%\"></i><b>×1.2</b></div><div><span>技術面</span><i style=\"width:71%\"></i><b>×1.0</b></div><div><span>券商目標價*</span><i style=\"width:71%\"></i><b>×1.0</b></div><div><span>法人籌碼</span><i style=\"width:64%\"></i><b>×0.9</b></div></div><p class=\"note\">* 券商目標價只有自己輸入時才計入；沒有資料的項目不算，權重也不列入分母。另外還有「相對強弱 ×1.0」（近 20、60 日漲幅減同期加權指數漲幅，各半，規則同首頁），總分算完再減「大盤濾網」的扣分（偏空 −8、轉弱 −4、大盤本益比過熱再 −3，同首頁）。若命中率回測證明調整後權重比較準，本益比位置、成長動能、技術面、法人籌碼、相對強弱會改用回測權重。</p><h4>一、六個評分項目</h4><ul class=\"ltbl\"><li><span>估值空間 ×1.4</span>合理價＝明年推估 EPS × 近五年平均本益比。合理價比現價高 20% 以上 +2、高 8～20% +1、−5%～+8% 0、低 5～15% −1、低 15% 以上 −2。</li><li><span>本益比位置 ×1.2</span>目前本益比 ÷ 近五年每日本益比平均 − 1：低 20% 以上 +2、低 7～20% +1、−7%～+10% 0、高 10～25% −1、高 25% 以上 −2。</li><li><span>成長動能 ×1.2</span>兩半相加。①近三個月營收平均年增率：＞15% +1、＞0% +0.5、＞−10% −0.5、其餘 −1。②EPS 推估年成長率：＞10% +1、＞2% +0.5、＞−3% −0.5、其餘 −1。</li><li><span>技術面 ×1.0</span>收盤 vs 20 日線 ±0.5、收盤 vs 60 日線 ±0.5、20 日線 vs 60 日線 ±0.5、RSI(14)＞75 −0.5／＜25 +0.5、K＞D +0.25／否則 −0.25，合計限制 ±2。RSI 用 Wilder 平滑；KD(9,3,3) 的 RSV 用 9 日最高價、最低價。</li><li><span>法人籌碼 ×0.9</span>近 10 日三大法人合計買賣超張數 ÷（近 10 日平均成交量 × 10）：＞6% +2、＞1.5% +1、±1.5% 0、＜−1.5% −1、＜−6% −2。</li><li><span>券商目標價 ×1.0</span>在本頁輸入的目標價 ÷ 現價 − 1，級距同估值空間。</li><li><span>ETF</span>沒有財報，不算估值與成長；改看殖利率 ×0.8：近一年現金殖利率 ＞5% +1、＞3% +0.5，其餘 0；再加技術面與法人籌碼。</li></ul><h4>二、總分燈號與結論</h4><div class=\"sbar\"><div style=\"flex:30;background:#5d667a\">不值得投資<small>0–29</small></div><div style=\"flex:20;background:#1f9a5c\">建議賣出<small>30–49</small></div><div style=\"flex:20;background:#e6a817\">中立<small>50–69</small></div><div style=\"flex:30;background:#e0303f\">建議買進<small>70–100</small></div></div><ul class=\"ltbl\"><li><span>圓球顏色</span><i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#e0303f;vertical-align:-1px;margin:0 3px\"></i>紅＝70 分以上　<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#e6a817;vertical-align:-1px;margin:0 3px\"></i>黃＝50～69 分　<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#1f9a5c;vertical-align:-1px;margin:0 3px\"></i>綠＝50 分以下。自選股、首頁、族群的六角形分數都用這個顏色。</li><li><span>評分拆解</span>每項的長條往右（紅）是加分、往左（綠）是扣分，長度＝分數 ÷ 2。</li></ul><h4>三、本益比河流估值</h4><ul class=\"ltbl\"><li><span>便宜價</span>明年推估 EPS × 近五年每日本益比的第 20 百分位。</li><li><span>合理價</span>明年推估 EPS × 近五年平均本益比。</li><li><span>昂貴價</span>明年推估 EPS × 近五年每日本益比的第 80 百分位。</li><li><span>本益比來源</span>FinMind 近五年每日本益比，去掉 0 以下與 300 倍以上的異常值。</li></ul><h4>四、近三年實績與未來三年推估</h4><p class=\"note\">實際值＝財報 EPS 與月營收加總；推估值規則見「網站說明：個股研究」第三節。現價本益比＝現價 ÷ 該年 EPS。</p>"}, {"k": "site-port", "c": "網站說明", "t": "網站說明：投資組合", "h": "<p class=\"note\">投資組合只記你自己輸入的交易，存在這台裝置的瀏覽器（有設定雲端同步時會同步）。還沒記交易時顯示範例持股。</p><h4>一、交易成本</h4><ul class=\"ltbl\"><li><span>手續費</span>成交金額 × 0.1425% × 手續費折數，無條件捨去，最低 20 元；買進、賣出都收。</li><li><span>證交稅</span>只有賣出收：股票 0.3%、ETF（代號 00 開頭）0.1%，無條件捨去。</li></ul><h4>二、成本與損益（移動平均成本法）</h4><ul class=\"ltbl\"><li><span>買進</span>持有成本 ＋＝ 股數 × 成交價 ＋ 手續費。</li><li><span>均價</span>持有成本 ÷ 持有股數（已含買進手續費）。</li><li><span>賣出</span>已實現損益 ＝ 賣出股數 × 成交價 − 手續費 − 證交稅 − 均價 × 賣出股數；持有成本同時扣掉「均價 × 賣出股數」。</li><li><span>現價</span>最新收盤價；不在追蹤清單的股票可以自己在表格裡填。</li><li><span>市值</span>現價 × 持有股數。</li><li><span>未實現損益</span>市值 − 持有成本（還沒扣賣出時的手續費與證交稅）。</li><li><span>報酬率</span>未實現損益 ÷ 持有成本；上方的報酬率是全部持股合計。</li><li><span>資產配置</span>各檔市值 ÷ 總市值。</li></ul><p class=\"note\">按「刪除」會移除那一檔的所有交易紀錄，刪錯可以按「復原」。</p>"}, {"k": "site-watch", "c": "網站說明", "t": "網站說明：自選股", "h": "<p class=\"note\">自選股可以分成多個組合，每檔都用追蹤股票的完整資料計算（和買賣訊號同一套），清單存在這台裝置，有設定雲端同步時會跟著同步。</p><ul class=\"ltbl\"><li><span>排名</span>組合內依總分由高到低，同分同名次。</li><li><span>小 K 棒</span>股票名稱左邊的小 K 棒＝最新一天的開高低收，高度以前一日收盤 ±10% 為上下界。</li><li><span>股價、漲跌幅</span>最近一個交易日收盤；漲跌幅 ≥ 9.5% 紅底（漲停）、≤ −9.5% 綠底（跌停）。</li><li><span>總分</span>同「網站說明：買賣訊號與總分」，六角形顏色：70 以上紅、50～69 黃、50 以下綠。</li><li><span>本益比位階</span>（目前本益比 − 近五年平均）÷ 標準差；標準差用第 80 與第 20 百分位的差 ÷ 1.683 估算（常態分配下剛好一個標準差），比較不受極端值影響。ETF、虧損顯示「無法判斷」。</li><li><span>殖利率</span>個股：證交所近一年現金股利 ÷ 股價；ETF：近一年除息的現金配息 ÷ 股價。</li><li><span>獲利動能</span>近四季 EPS 合計 vs 前四季，六種方向（見「動能方向」）；紅字＝成長型可以研究、綠字＝走下坡建議先避開。</li><li><span>推估 EPS／營收</span>今年 vs 去年、明年 vs 今年的推估成長；紅↑成長、綠↓衰退（推估方法見「網站說明：個股研究」）。</li><li><span>月營收達成率</span>最新月營收 ÷〔去年同月 ×（1＋營收推估成長率）〕× 100：105 以上優於預期、95～105 符合預期、95 以下低於預期；最新月營收是資料期間最高時另標「月營收創新高」。</li><li><span>產業</span>證交所／櫃買中心產業別。</li></ul><p class=\"note\">可以點欄位標題排序、按「欄位」隱藏不想看的欄、按 ★ 把股票加到其他組合。</p>"}, {"k": "site-mkt", "c": "網站說明", "t": "網站說明：大盤與族群", "h": "<h4>一、大盤頁</h4><ul class=\"ltbl\"><li><span>加權指數</span>證交所 MI_INDEX 收盤與漲跌；成交金額、成交股數來自證交所 FMTQIK。</li><li><span>大盤本益比</span>取目前市值前 30 大的上市公司，每月月底算一次：30 檔合計市值 ÷ 30 檔合計近四季獲利（每檔獲利＝市值 ÷ 個股本益比；本益比空白的虧損公司當月不列入）。市值＝當月收盤 × 目前已發行股數；本月用最新收盤。免費資料沒有法人預估 EPS，所以這是「過去四季」本益比，不是預估本益比。</li><li><span>本益比位階</span>（目前大盤本益比 − 近 3 或 5 年月資料平均）÷ 標準差。五色帶分界＝平均 −1σ、−0.5σ、+0.5σ、+1σ。</li><li><span>溫度計</span>同一個位階，管身上下各畫到 ±2σ；過冷、低溫、正常、微熱、過熱對應便宜到昂貴五區。</li><li><span>K線</span>加權指數歷史日線（FinMind TAIEX）；日 K 均線 5／20／60、週 K 5／10／20、月 K 3／6／12，下方是成交金額（億元）。</li><li><span>走勢</span>收盤折線；期間 1 年以內畫 60 日均線（季線），3 年、5 年畫 240 日均線（年線）。</li><li><span>類股漲跌</span>用族群頁的官方產業分類（上市＋上櫃），依成交金額排序；比重＝該類成交金額 ÷ 所有產業合計；指數漲跌幅＝族群市值加權指數的漲跌幅；貢獻點數＝該產業上市股票今天讓加權指數漲跌幾點（見下方）。</li><li><span>成交金額排名</span>上市股票（含 ETF）當日成交金額前 30 名（證交所 STOCK_DAY_ALL）。</li></ul><h4>二、族群頁</h4><ul class=\"ltbl\"><li><span>怎麼分</span>「全部／電子／傳產／金融」是證交所、櫃買中心的官方產業別，上市和上櫃同一產業併成一個族群。「產業鏈」把熱門大產業拆細（例如半導體拆成晶圓代工、IC 設計、ASIC 與矽智財、記憶體、封裝測試、矽晶圓、半導體設備；另有 PCB、銅箔基板、散熱、伺服器代工、光通訊、重電、貨櫃航運、金控等，約 37 類），名單人工整理，同一檔可以屬於多個產業鏈。「主題」：AI、機器人、矽光子、低軌衛星、CPO 是人工整理的核心名單，AI、矽光子、CPO 另外每天依最新月營收自動更新：連結的產業鏈裡當月營收年增 ≥ 20%、累計年增 ≥ 10%、當月營收 ≥ 0.5 億的公司自動加入（標「自動」），核心名單裡單月、累計營收都衰退的標「營收轉弱」；產業龍頭＝每個產業挑最新收盤市值最大的一家；高成長股＝今年累計營收年增 ≥ 25%、最新月營收年增 ≥ 20%、最新月營收 ≥ 1 億元，依累計年增率取前 40 名。</li><li><span>族群指數</span>市值加權：每天族群報酬＝Σ（前一日市值 × 個股當日報酬）÷ Σ 前一日市值，開高低也同樣算，再一天一天連乘（第一天＝1000）。市值＝已發行股數 × 前一日收盤。</li><li><span>漲跌幅</span>族群指數今天 ÷ 昨天 − 1；「成分股平均」是成分股漲跌幅的簡單平均。</li><li><span>相對大盤</span>族群漲跌幅 − 加權指數漲跌幅；成分股的「相對族群」＝個股漲跌幅 − 族群漲跌幅。</li><li><span>月漲幅</span>族群指數近 20 個交易日的漲跌幅。</li><li><span>平均總分</span>成分股的全市場總分（同首頁）簡單平均；族群排名裡前 1/3、中段、後 1/3 是和所有族群比。</li><li><span>本益比位階</span>每天族群本益比＝成分股合計市值 ÷ 合計近四季獲利（只算有本益比的公司），再和近約 330 個交易日的平均、標準差比較（至少 60 天資料）。標準同全站五區。</li><li><span>營收欄</span>今年累計營收年增、最新月營收年增＝成分股數字的簡單平均（後面的「／N 檔」是有資料的檔數）。</li><li><span>族群籌碼</span>三大法人買賣超＝每檔買賣超張數 × 當天收盤價換成金額（百萬元）再加總；融資、融券餘額（張）與增減加總；券資比＝融券 ÷ 融資。法人約 17:45、資券約 21:45 後更新。</li><li><span>族群排名</span>每個指標在同類族群（官方產業、產業鏈、主題各自比）中的名次；本益比位階越便宜名次越前面。</li></ul><h4>三、族群輪動、廣度、資金（族群頁上方「族群總覽」與各族群的「族群輪動・廣度・資金」）</h4><ul class=\"ltbl\"><li><span>熱力圖</span>方塊大小＝今天成交金額、顏色＝族群指數漲跌幅（4% 以上最深）。</li><li><span>輪動象限</span>橫軸＝近 20 日族群漲幅 − 加權指數漲幅，縱軸＝近 5 日。兩個都正＝領先、20 日正 5 日負＝轉弱、20 日負 5 日正＝轉強、兩個都負＝落後。</li><li><span>連續強勢</span>從今天往回數，族群每天漲跌幅都贏（或都輸）加權指數的連續天數，最多看 60 天。</li><li><span>成交比重、資金流向</span>成交比重＝族群成交金額 ÷ 全市場（上市＋上櫃）成交金額；資金流向＝近 5 日平均比重 − 近 20 日平均比重（百分點），正＝資金流入。</li><li><span>廣度</span>站上月線比例＝成分股收盤高於自己 20 日均線的比例；站上季線用 60 日均線；60 日新高／新低＝收盤等於近 60 個交易日最高／最低的檔數（除權息不還原）。</li><li><span>貢獻點數</span>只算上市股票：個股貢獻＝已發行股數 ×（今日收盤 − 昨日收盤）÷ 上市總市值（前一日）× 昨日加權指數，族群貢獻＝成分股加總。官方產業加總約等於加權指數漲跌點數，差距來自除權息調整與股數更新時間；產業鏈、主題的成分股會重複，不能相加。</li><li><span>龍頭與補漲</span>市值龍頭＝成分股最新市值前 3 名；領漲股＝近 20 日漲幅前 3 名（近 20 日平均成交金額 ≥ 0.1 億）；補漲候選＝總分 ≥ 60、近 20 日漲幅落後族群、最新月營收或累計營收年增為正、成交金額夠的股票，依總分排序取前 5。</li></ul>"}, {"k": "site-ta", "c": "網站說明", "t": "網站說明：技術分析燈號與紅黑點", "h": "<p class=\"note\">技術分析頁有三張 K 線圖：上方大圖（預設日線近 1 年）、下方左月 K、右週 K，三張都可切換月／週／日／60 分。燈號、多空線紅黑點、趨勢三階段都是每一根 K 棒各算一次，月 K 用月資料、週 K 用週資料算。「多空線」天數預設 15、「均線」預設 5，可在上方自己改。</p><h4>一、資料</h4><ul class=\"ltbl\"><li><span>日線</span>追蹤清單的股票用網站資料庫（近六年）＋早期股價（2004 年起）；不在清單的股票由瀏覽器即時向 FinMind 查。停牌日（沒有收盤價）跳過。</li><li><span>週 K、月 K</span>由日線彙總：開盤＝第一天開盤、收盤＝最後一天收盤、最高／最低＝期間最高／最低、成交量加總。週從星期一算起。</li><li><span>60 分 K</span>Yahoo 公開資料（非官方），只有追蹤清單的股票有，大圖顯示近 2 個月。</li></ul><h4>二、三個燈號（一慢一中一快）</h4><p><i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#e53935;vertical-align:-1px;margin:0 3px\"></i>紅＝多　<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#facc15;vertical-align:-1px;margin:0 3px\"></i>黃＝轉折　<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#16a34a;vertical-align:-1px;margin:0 3px\"></i>綠＝空</p><div class=\"ladder\"><div style=\"--c:#e53935\"><span>趨勢燈</span><b>看 15 日線（多空線）的方向，最慢</b><small>15 日線往上 → 紅燈；但收盤跌破 5 日線、或「收盤在 15 日線下且 K＜D」→ 先黃燈。15 日線往下 → 綠燈；但收盤站上 5 日線、或「收盤在 15 日線上且 K＞D」→ 先黃燈。15 日線走平 → 黃燈。走平＝這根的均線變動幅度小於「平均每根 K 棒振幅（最高−最低）÷ 收盤」的 4%。</small></div><div style=\"--c:#e6a817\"><span>強弱燈</span><b>看 KD 在 50 上下與 K、D 位置，中等速度</b><small>K＞D，而且 K ≥ 50 或收盤站上 5 日線 → 紅燈；K＜D，而且 K＜50 或收盤跌破 5 日線 → 綠燈；其他 → 黃燈。KD(9,3,3)：RSV＝（收盤 − 9 根最低）÷（9 根最高 − 9 根最低）× 100；K＝前 K × 2/3 ＋ RSV × 1/3；D＝前 D × 2/3 ＋ K × 1/3。</small></div><div style=\"--c:#16a34a\"><span>動能燈</span><b>看這一根的漲跌與成交量，最快</b><small>成交量低於 5 根均量的七成（量縮）→ 黃燈；否則收盤比前一根高 → 紅燈、比前一根低 → 綠燈、平盤 → 黃燈。</small></div></div><h4>三、多空線的紅點、黑點</h4><p>點畫在 15 日均線（多空線）上，每根 K 棒一個點：<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#e53935;vertical-align:-1px;margin:0 3px\"></i>紅點＝偏多、<i style=\"display:inline-block;width:11px;height:11px;border-radius:50%;background:#111827;vertical-align:-1px;margin:0 3px\"></i>黑點＝偏空。</p><ul class=\"ltbl\"><li><span>計算</span>把動能燈和強弱燈相加（紅＝+1、黃＝0、綠＝−1）。合計 ＞0 → 紅點；＜0 → 黑點；等於 0 時看 K 是否大於 D：K＞D 紅點、否則黑點。</li><li><span>意思</span>下跌中出現反彈（動能、強弱轉強）會先變紅點，轉弱又變回黑點；所以連續紅點上揚＝多方有力，紅黑反覆＝多空拉鋸。</li><li><span>滑鼠移上去</span>大圖下方會顯示那一根的三個燈號，以及紅／黑點的原因（例如「動能紅、強弱黃」）。</li></ul><h4>四、趨勢三階段</h4><p class=\"note\">完全由多空線（15 日線上的紅黑點）判斷；下方的階段圖是固定的基準圖，滑鼠移到哪一根，就標出那一根目前在哪個階段。</p><ul class=\"ltbl\"><li><span>切波段</span>沿著多空線找高低轉折：從最高點回落超過門檻、或從最低點反彈超過門檻，就切成新的一段。門檻＝max（5%，平均每根振幅 × 1.2）。每段上漲段的最高點＝③多方退場期、下跌段的最低點＝③空方回補期。</li><li><span>上漲段順序</span>0 階段（空轉多，空手等待）→ 0.5 階段（紅點開始上揚，準備進入）→ ①多方佈局期（連續紅點上揚，可佈局／續抱）→ ②多方警戒期（紅黑點反覆，跌破 5 日線減碼）→ 2.5 階段（上揚變緩，破 5 日線賣 1/2）→ ③多方退場期（出場）。</li><li><span>下跌段順序</span>下跌 0.5 階段（黑點開始下滑，不進場）→ ①空方佈局期（連續黑點下滑，空手）→ ②空方警戒期（紅黑反覆，空手觀望）→ 下跌 2.5 階段（下跌變緩）→ ③空方回補期（紅點走平，留意轉多）。</li><li><span>已走完的波段</span>看多空線在這一段走了幾成：＜15% 為 0／0.5 階段、15～50% ①、50～75% ②、75～95% 2.5、95% 以上 ③；走到 35% 以上又出現反向點就提早進 ②。階段只會往前、不會倒退。</li><li><span>最新這一段</span>只能看到目前為止：連續 3 個順勢點 → ①；之後出現反向點 → ②；段內第 4 根以後、近 3 根平均斜率低於整段平均斜率的 40% → 2.5；已在 ② 以後且近 3 根斜率 ≤ 0 → ③。</li><li><span>提醒</span>已走完的波段是事後回頭看的分段，最新波段才是當下能判斷的，兩者準確度不同。</li></ul><h4>五、圖上其他線條</h4><ul class=\"ltbl\"><li><span>K 棒</span>紅＝收盤 ≥ 開盤、綠＝收盤＜開盤。</li><li><span>實線</span>5 日均線（可改天數）。</li><li><span>高低點標籤</span>日線前後各 10 根（週、月線 6 根）內的最高價標藍框、最低價標紅框。</li><li><span>分價量</span>右側 20% 的黑色橫條：畫面區間內每天的成交量平均分到當天最高～最低之間的價格格子，累加成每個價位的成交量；紅線＝成交最多的價位。</li><li><span>成交量</span>紅柱上漲、藍柱下跌；青色線＝5 日均量、黑線＝20 日均量。</li><li><span>三大法人</span>每根 K 棒內外資＋投信＋自營商買賣超合計（張）。</li><li><span>大戶持有張數</span>集保千張大戶持股比例 × 已發行股數 ÷ 1,000；週與週之間沿用上一週。</li><li><span>散戶週增減</span>100 張以下散戶持有張數（比例 × 股數 ÷ 1,000）和前一週相比的增減。</li><li><span>畫線</span>趨勢線、水平線、垂直線存在這台裝置（每檔股票各自存）。</li></ul><p class=\"note\">滾輪往前拉遠、往後放大；左右拖曳移動時間軸；雙擊回到最新。燈號與階段是依固定規則計算的參考，不是投資建議。</p>"}, {"k": "mom", "t": "動能方向", "h": "<p>比較<b>近四季 EPS 合計</b>和<b>前四季 EPS 合計</b>，依正負與增減分成六種方向：</p>\n<div class=\"mgrid\">\n<div class=\"mcard g\"><div class=\"mbars\"><i style=\"height:50%\"></i><i style=\"height:85%\"></i></div><b>獲利擴大</b><small>前後都賺錢，近四季賺更多</small></div>\n<div class=\"mcard g\"><div class=\"mbars neg\"><i style=\"height:85%\"></i><i style=\"height:40%\"></i></div><b>虧損縮小</b><small>前後都虧錢，近四季虧比較少</small></div>\n<div class=\"mcard g\"><div class=\"mbars\"><i class=\"n\" style=\"height:45%\"></i><i style=\"height:70%\"></i></div><b>由虧轉盈</b><small>前四季虧錢，近四季賺錢</small></div>\n<div class=\"mcard b\"><div class=\"mbars\"><i style=\"height:85%\"></i><i style=\"height:50%\"></i></div><b>獲利下修</b><small>前後都賺錢，近四季賺比較少</small></div>\n<div class=\"mcard b\"><div class=\"mbars neg\"><i style=\"height:40%\"></i><i style=\"height:85%\"></i></div><b>虧損擴大</b><small>前後都虧錢，近四季虧更多</small></div>\n<div class=\"mcard b\"><div class=\"mbars\"><i style=\"height:70%\"></i><i class=\"n\" style=\"height:45%\"></i></div><b>由盈轉虧</b><small>前四季賺錢，近四季虧錢</small></div>\n</div>\n<div class=\"mleg\"><span><i class=\"p\"></i>前四季</span><span><i class=\"c\"></i>近四季</span><span><i class=\"nn\"></i>虧損</span></div>\n<div class=\"lgrid\"><div class=\"lgood\"><b>上排：營運成長 → 可以研究</b><small>自選股「獲利動能」欄以紅色標示</small></div><div class=\"lbad\"><b>下排：營運走下坡 → 建議先避開</b><small>自選股「獲利動能」欄以綠色標示</small></div></div>", "c": "網站說明"}, {"k": "pe-mkt", "t": "本益比位階：判斷大盤多空", "h": "<p><b>本益比位階</b>＝（目前本益比 − 近 5 年平均）÷ 標準差，表示目前本益比偏離平均幾個標準差。</p>\n<div class=\"zs\"><div class=\"zs-row\"><div class=\"zs-seg\" style=\"background:var(--b1)\"><b>便宜</b><small>過冷</small></div><div class=\"zs-seg\" style=\"background:var(--b2)\"><b>低估</b><small>低溫</small></div><div class=\"zs-seg\" style=\"background:var(--b3)\"><b>合理</b><small>正常</small></div><div class=\"zs-seg\" style=\"background:var(--b4)\"><b>偏貴</b><small>微熱</small></div><div class=\"zs-seg\" style=\"background:var(--b5)\"><b>昂貴</b><small>過熱</small></div></div><div class=\"zs-tk\"><span style=\"left:20%\">−1.0</span><span style=\"left:40%\">−0.5</span><span style=\"left:60%\">+0.5</span><span style=\"left:80%\">+1.0</span></div><p class=\"zs-cap\">大盤本益比位階　→　顏色與「大盤」頁溫度計、本益比色帶圖一一對應</p></div>\n<ul class=\"ltbl\">\n<li><span style=\"color:var(--b5)\">＞ +1.0</span>大盤昂貴，留意風險</li>\n<li><span style=\"color:var(--b4)\">+0.5 ～ +1.0</span>大盤偏貴</li>\n<li><span style=\"color:var(--b3)\">−0.5 ～ +0.5</span>大盤合理</li>\n<li><span style=\"color:var(--b2)\">−1.0 ～ −0.5</span>大盤低估</li>\n<li><span style=\"color:var(--b1)\">＜ −1.0</span>大盤便宜，留意機會</li>\n</ul>\n<p class=\"note\">資料：市值前 30 大上市公司的合計市值 ÷ 合計近四季獲利，每月一點（證交所資料）。</p>", "c": "網站說明"}, {"k": "pe-stk", "t": "本益比位階：判斷個股價位", "h": "<div class=\"zs\"><div class=\"zs-row\"><div class=\"zs-seg\" style=\"background:var(--b1)\"><b>便宜</b><small>過冷</small></div><div class=\"zs-seg\" style=\"background:var(--b2)\"><b>低估</b><small>低溫</small></div><div class=\"zs-seg\" style=\"background:var(--b3)\"><b>合理</b><small>正常</small></div><div class=\"zs-seg\" style=\"background:var(--b4)\"><b>偏貴</b><small>微熱</small></div><div class=\"zs-seg\" style=\"background:var(--b5)\"><b>昂貴</b><small>過熱</small></div></div><div class=\"zs-tk\"><span style=\"left:20%\">−1.0</span><span style=\"left:40%\">−0.5</span><span style=\"left:60%\">+0.5</span><span style=\"left:80%\">+1.0</span></div><p class=\"zs-cap\">個股本益比位階：和大盤同一套標準、同一組顏色</p></div>\n<p><b>實戰經驗：位階越高越要保守</b></p>\n<div class=\"ladder\">\n<div style=\"--c:var(--b5)\"><span>＞ 3</span><b>賣出</b></div>\n<div style=\"--c:var(--b5)\"><span>＞ 2</span><b>不買</b></div>\n<div style=\"--c:var(--b4)\"><span>1 ～ 2</span><b>搭配大盤判斷</b><small>個股位階 ＞ 大盤 → 相對貴，不買；個股 ＜ 大盤 → 相對便宜，找買點</small></div>\n<div style=\"--c:var(--b3)\"><span>＜ 1</span><b>找買點</b></div>\n<div style=\"--c:var(--b1)\"><span>＜ 0</span><b>留意價值低估</b></div>\n</div>", "c": "網站說明"}, {"k": "hold", "t": "持股水位", "h": "<div class=\"callout\"><b>每月檢視一次持股水位</b><span>持股水位可依自己的風險偏好設定，本頁數值僅供參考。</span></div>\n<p class=\"note\">按「編輯」可以把自己的持股水位規則寫在這裡。</p>", "c": "網站說明"}, {"k": "basic-rule", "c": "入門常識", "t": "台股交易規則與成本", "h": "<p>下單之前先搞懂「什麼時候能買、一天最多漲跌多少、要付多少成本」，才不會算錯報酬。</p>\n<ul class=\"ltbl\"><li><span>交易時間</span>一般盤 週一到週五 9:00～13:30；13:30 收盤價用最後 5 分鐘集合競價決定</li><li><span>盤後定價</span>14:00～14:30 用當天收盤價買賣整張</li><li><span>零股</span>不到 1,000 股也能買，盤中和盤後都有零股交易，適合小資金分批買</li><li><span>漲跌幅</span>一天最多漲或跌前一日收盤價的 10%（漲停、跌停）</li><li><span>交割</span>成交後第 2 個營業日（T+2）早上扣款，帳戶錢要先存好，違約交割會留紀錄</li><li><span>手續費</span>買、賣各收成交金額的 0.1425%，多數券商電子下單有折扣</li><li><span>證交稅</span>賣出時收：股票 0.3%、ETF 0.1%；現股當沖減半為 0.15%（目前延長到 2027 年底）</li></ul>\n<div class=\"callout\"><b>一買一賣的成本大約 0.585%</b><span>手續費 0.1425%×2＋證交稅 0.3%。頻繁進出，光成本一年就可能吃掉好幾個百分點的報酬。</span></div>\n<p class=\"note\">費率與稅率以主管機關最新公告為準。</p>"}, {"k": "basic-div", "c": "入門常識", "t": "股利、除權息與殖利率", "h": "<p>公司把賺到的錢分給股東就是<b>股利</b>，分成兩種：</p>\n<ul class=\"ltbl\"><li><span>現金股利</span>直接發錢。除息日當天股價會扣掉股利金額（除息）</li><li><span>股票股利</span>配發新股。除權日股價會依比例調低（除權），持股張數變多</li></ul>\n<h4>重要觀念</h4>\n<div class=\"ladder\"><div style=\"--c:var(--up)\"><span>填息</span><b>股價漲回除息前的價格</b><small>才算真的賺到股利；沒填息等於左手換右手</small></div><div style=\"--c:var(--dn)\"><span>貼息</span><b>除息後股價一路往下</b><small>領了股利，股價卻虧更多，總報酬是負的</small></div><div style=\"--c:var(--b2)\"><span>殖利率</span><b>每年現金股利 ÷ 股價</b><small>例如股價 100 元、配 5 元，殖利率 5%</small></div></div>\n<div class=\"lgrid\"><div class=\"lgood\"><b>看「連續多年」穩定配息</b><small>配息來源要是本業獲利，配發率合理</small></div><div class=\"lbad\"><b>別只追當年高殖利率</b><small>可能是一次性收益或股價已大跌，明年未必配得出來</small></div></div>\n<p class=\"note\">稅務：股利要併入綜合所得（可選 8.5% 抵減或 28% 分開計稅）；單筆股利超過 2 萬元會先扣二代健保補充保費 2.11%。政府正研議調整，以最新規定為準。</p>"}, {"k": "basic-chip", "c": "入門常識", "t": "籌碼面：法人、融資融券、大戶", "h": "<p>籌碼就是「股票在誰手上」。錢多、消息靈通的人在買還是在賣，常常影響接下來的走勢。</p>\n<ul class=\"ltbl\"><li><span>外資</span>海外投資機構，資金最大，對權值股影響最大</li><li><span>投信</span>國內基金公司，常集中買中小型股，季底有「作帳」行情</li><li><span>自營商</span>券商自己的資金，進出快、偏短線</li><li><span>融資</span>向券商借錢買股（約自備 4 成）。融資大增＝散戶積極、籌碼變亂</li><li><span>融券</span>向券商借股票來賣（看空）。券資比高，股價上漲時可能出現軋空</li><li><span>大戶／散戶</span>集保每週公布持股分級：千張大戶比例上升、小散戶下降，通常是籌碼變集中的好現象</li></ul>\n<div class=\"lgrid\"><div class=\"lgood\"><b>籌碼集中</b><small>法人連續買超、大戶比例上升、融資減少</small></div><div class=\"lbad\"><b>籌碼渙散</b><small>法人連續賣超、大戶減少、融資暴增</small></div></div>\n<div class=\"callout\"><b>融資維持率低於 130% 會被追繳</b><span>股價大跌時融資戶被迫賣出（斷頭），會讓跌勢加速，這也是崩盤時常見的連鎖反應。</span></div>\n<p class=\"note\">本站「技術分析」頁大圖下方就有三大法人、大戶持有張數、散戶週增減。</p>"}, {"k": "ta-k", "c": "技術面", "t": "K 線基本功", "h": "<p>一根 K 線記錄一段時間的<b>開盤、收盤、最高、最低</b>四個價格。台股習慣：<b style=\"color:var(--up)\">紅色＝收盤比開盤高</b>，<b style=\"color:var(--dn)\">綠（黑）色＝收盤比開盤低</b>；實體上下的細線叫影線。</p>\n<div class=\"mgrid\"><div class=\"mcard g\" style=\"border-color:var(--line);background:none\"><div style=\"position:relative;width:22px;height:60px;margin:0 auto 4px\"><i style=\"position:absolute;left:10px;width:2px;top:2px;bottom:2px;background:var(--up)\"></i><i style=\"position:absolute;left:3px;width:16px;top:10px;height:40px;border-radius:2px;background:var(--up)\"></i></div><b style=\"color:var(--ink)\">長紅K</b><small>收盤遠高於開盤，買方強勢</small></div><div class=\"mcard b\" style=\"border-color:var(--line);background:none\"><div style=\"position:relative;width:22px;height:60px;margin:0 auto 4px\"><i style=\"position:absolute;left:10px;width:2px;top:2px;bottom:2px;background:var(--dn)\"></i><i style=\"position:absolute;left:3px;width:16px;top:10px;height:40px;border-radius:2px;background:var(--dn)\"></i></div><b style=\"color:var(--ink)\">長黑K</b><small>收盤遠低於開盤，賣方強勢</small></div><div class=\"mcard g\" style=\"border-color:var(--line);background:none\"><div style=\"position:relative;width:22px;height:60px;margin:0 auto 4px\"><i style=\"position:absolute;left:10px;width:2px;top:2px;bottom:4px;background:var(--up)\"></i><i style=\"position:absolute;left:3px;width:16px;top:8px;height:10px;border-radius:2px;background:var(--up)\"></i></div><b style=\"color:var(--ink)\">長下影線</b><small>盤中殺低被買回，低檔有支撐</small></div><div class=\"mcard b\" style=\"border-color:var(--line);background:none\"><div style=\"position:relative;width:22px;height:60px;margin:0 auto 4px\"><i style=\"position:absolute;left:10px;width:2px;top:4px;bottom:6px;background:var(--dn)\"></i><i style=\"position:absolute;left:3px;width:16px;top:40px;height:12px;border-radius:2px;background:var(--dn)\"></i></div><b style=\"color:var(--ink)\">長上影線</b><small>盤中衝高被賣壓打回，上檔有壓力</small></div><div class=\"mcard g\" style=\"border-color:var(--line);background:none\"><div style=\"position:relative;width:22px;height:60px;margin:0 auto 4px\"><i style=\"position:absolute;left:10px;width:2px;top:6px;bottom:6px;background:#8a93a6\"></i><i style=\"position:absolute;left:3px;width:16px;top:28px;height:3px;border-radius:2px;background:#8a93a6\"></i></div><b style=\"color:var(--ink)\">十字線</b><small>買賣力量相當，常是轉折訊號</small></div><div class=\"mcard b\" style=\"border-color:var(--line);background:none\"><div style=\"position:relative;width:22px;height:60px;margin:0 auto 4px\"><i style=\"position:absolute;left:10px;width:2px;top:16px;bottom:16px;background:var(--up)\"></i><i style=\"position:absolute;left:3px;width:16px;top:24px;height:10px;border-radius:2px;background:var(--up)\"></i></div><b style=\"color:var(--ink)\">小紅小黑</b><small>變化不大，觀望氣氛</small></div></div>\n<div class=\"callout\"><b>單根 K 線只是參考</b><span>要搭配位置（高檔或低檔）、成交量和前後幾根一起看。高檔出現長上影線＋大量，比低檔出現更值得警惕。</span></div>"}, {"k": "ta-ma", "c": "技術面", "t": "均線與趨勢", "h": "<p><b>移動平均線（MA）</b>＝最近 N 天收盤價的平均，代表這段期間買進者的平均成本。</p>\n<ul class=\"ltbl\"><li><span>5 日線（週線）</span>極短線，當沖、短打參考</li><li><span>20 日線（月線）</span>短中期趨勢，很多人當作波段多空分界</li><li><span>60 日線（季線）</span>中期趨勢，法人常看的生命線</li><li><span>240 日線（年線）</span>長期多空分界，跌破年線常被視為轉空</li></ul>\n<div class=\"lgrid\"><div class=\"lgood\"><b>多頭排列：短均線在上、長均線在下</b><small>股價站上所有均線且均線向上，順勢偏多</small></div><div class=\"lbad\"><b>空頭排列：短均線在下、長均線在上</b><small>股價在所有均線下方且均線向下，不要急著接</small></div></div>\n<div class=\"ladder\"><div style=\"--c:var(--up)\"><span>黃金交叉</span><b>短均線由下往上穿過長均線</b><small>轉強訊號，例如 5 日線上穿 20 日線</small></div><div style=\"--c:var(--dn)\"><span>死亡交叉</span><b>短均線由上往下穿過長均線</b><small>轉弱訊號</small></div><div style=\"--c:var(--b2)\"><span>乖離</span><b>股價離均線太遠</b><small>漲太遠容易拉回、跌太深容易反彈，均線像橡皮筋</small></div></div>\n<p class=\"note\">均線是落後指標，盤整時會一直來回交叉產生假訊號，適合用在有趨勢的行情。</p>"}, {"k": "ta-vol", "c": "技術面", "t": "量價關係", "h": "<p>「量是價的先行指標」。價格會騙人，成交量比較難假裝，量價一起看才知道漲跌有沒有力道。</p>\n<div class=\"ladder\"><div style=\"--c:var(--up)\"><span>價漲量增</span><b>健康上漲</b><small>有資金推動，趨勢可延續</small></div><div style=\"--c:#e5a21a\"><span>價漲量縮</span><b>上漲力道變弱</b><small>追價意願降低，小心漲不動</small></div><div style=\"--c:var(--dn)\"><span>價跌量增</span><b>恐慌或主力出貨</b><small>高檔出現要特別警惕；低檔爆量則可能是最後一跌</small></div><div style=\"--c:var(--b2)\"><span>價跌量縮</span><b>賣壓減輕</b><small>跌勢可能接近尾聲，等量縮後轉強</small></div><div style=\"--c:#8a93a6\"><span>爆量不漲</span><b>換手或出貨</b><small>高檔爆大量但股價不漲甚至收黑，常是頭部訊號</small></div></div>\n<div class=\"callout\"><b>底部通常要「量縮築底、帶量突破」</b><span>先看成交量萎縮到很低（沒人想賣），再等放量紅 K 突破壓力，成功率比猜底高。</span></div>"}, {"k": "ta-ind", "c": "技術面", "t": "KD、RSI、MACD 怎麼看", "h": "<p>技術指標都是從股價算出來的，幫你量化「漲多了沒、動能在增強還是減弱」。</p>\n<ul class=\"ltbl\"><li><span>KD</span>0～100。K 上穿 D 為黃金交叉；80 以上超買、20 以下超賣。強勢股會「高檔鈍化」，一直停在 80 以上</li><li><span>RSI</span>0～100，衡量一段期間漲的力道占多少。70 以上偏熱、30 以下偏冷</li><li><span>MACD</span>快慢兩條均線的差。柱狀體由負轉正＝動能轉強；DIF 上穿 MACD 為買進訊號，適合看波段</li></ul>\n<div class=\"lgrid\"><div class=\"lgood\"><b>背離是重要警訊</b><small>股價創新高、指標卻沒創新高（頂背離）→ 上漲力道衰退</small></div><div class=\"lbad\"><b>不要只看單一指標</b><small>超買不代表馬上跌，超賣也不代表馬上漲；多個指標＋量價＋趨勢一起確認</small></div></div>\n<p class=\"note\">本站技術分析頁的三張 K 線圖下方都有 KD。</p>"}, {"k": "ta-sr", "c": "技術面", "t": "支撐、壓力與型態", "h": "<p><b>支撐</b>是股價跌下來容易有人接的位置，<b>壓力</b>是漲上去容易有人賣的位置，通常出現在：前波高點／低點、大量成交區、整數關卡、重要均線。</p>\n<div class=\"callout\"><b>支撐跌破變壓力，壓力突破變支撐</b><span>被套牢的人等解套就賣，所以原本的支撐跌破後，反彈到那裡常常賣壓很重。</span></div>\n<div class=\"ladder\"><div style=\"--c:var(--up)\"><span>W 底</span><b>兩次探底不破、突破頸線</b><small>常見的底部型態，突破頸線時最好有量</small></div><div style=\"--c:var(--dn)\"><span>M 頭</span><b>兩次攻高不過、跌破頸線</b><small>常見的頭部型態</small></div><div style=\"--c:var(--up)\"><span>頭肩底</span><b>中間低兩邊高的三個低點</b><small>突破頸線後，目標約為頭部到頸線的距離</small></div><div style=\"--c:var(--dn)\"><span>頭肩頂</span><b>中間高兩邊低的三個高點</b><small>跌破頸線就要保守</small></div><div style=\"--c:var(--b2)\"><span>三角收斂</span><b>高點越來越低、低點越來越高</b><small>盤整末端，往哪邊帶量突破就往哪邊走</small></div></div>\n<p class=\"note\">可以在技術分析頁用「技術指標・畫線」畫趨勢線、水平線，標出自己的支撐壓力。</p>"}, {"k": "fa-fin", "c": "基本面", "t": "看懂財報：賺不賺錢、錢從哪來", "h": "<p>財報三大表：<b>損益表</b>（這段期間賺多少）、<b>資產負債表</b>（公司有什麼、欠多少）、<b>現金流量表</b>（真正收進多少現金）。</p>\n<ul class=\"ltbl\"><li><span>EPS</span>每股盈餘＝稅後淨利 ÷ 股數，每一股幫你賺多少錢</li><li><span>毛利率</span>（營收－成本）÷ 營收，代表產品競爭力與定價能力，穩定或上升最好</li><li><span>營業利益率</span>扣掉管銷研發後本業賺的比例，看本業是否真的賺錢</li><li><span>ROE</span>股東權益報酬率，股東的錢一年幫你賺幾 %。長期 15% 以上是好公司</li><li><span>負債比</span>負債 ÷ 總資產。不同產業差很多，和同業比較才有意義</li><li><span>自由現金流</span>營業現金流－資本支出。長期為負的公司，配息可能要靠借錢</li></ul>\n<div class=\"lgrid\"><div class=\"lgood\"><b>好公司的樣子</b><small>營收、毛利率、EPS 穩定成長，現金流為正</small></div><div class=\"lbad\"><b>要小心的訊號</b><small>獲利來自業外一次性收益、應收帳款和存貨暴增、現金流長期為負</small></div></div>\n<p class=\"note\">公布時間：月營收每月 10 日前；Q1、Q2、Q3 財報分別在 5/15、8/14、11/14 前；年報在隔年 3/31 前。</p>"}, {"k": "fa-rev", "c": "基本面", "t": "月營收：最即時的基本面", "h": "<p>台股上市櫃公司每月 10 日前公布上個月營收，是全世界少見、最即時的基本面資料。</p>\n<ul class=\"ltbl\"><li><span>月增率（MoM）</span>和上個月比。容易受工作天數、季節影響，參考就好</li><li><span>年增率（YoY）</span>和去年同月比，排除季節因素，最重要</li><li><span>累計年增率</span>今年到目前為止和去年同期比，看整年趨勢，比單月穩定</li></ul>\n<div class=\"ladder\"><div style=\"--c:var(--up)\"><span>連續成長</span><b>年增率連續 3 個月以上轉正或擴大</b><small>營運進入成長期，常是股價上漲的起點</small></div><div style=\"--c:#e5a21a\"><span>創新高</span><b>單月營收創歷史新高</b><small>市場會特別注意，但要看是不是一次性出貨</small></div><div style=\"--c:var(--dn)\"><span>轉弱</span><b>年增率由正轉負、連續衰退</b><small>營運下滑，股價常會先反應</small></div></div>\n<div class=\"callout\"><b>股價通常「提前」反應營收</b><span>營收公布前股價就先漲的情況很常見，所以要看趨勢，而不是單月數字好就追。</span></div>"}, {"k": "fa-val", "c": "基本面", "t": "估值：本益比、股價淨值比、殖利率", "h": "<p>好公司也要買在好價格。常用三把尺：</p>\n<ul class=\"ltbl\"><li><span>本益比 PE</span>股價 ÷ EPS，回本要幾年。適合獲利穩定的公司</li><li><span>股價淨值比 PB</span>股價 ÷ 每股淨值。適合景氣循環股、金融股、資產股</li><li><span>殖利率</span>現金股利 ÷ 股價。適合穩定配息的成熟公司</li></ul>\n<div class=\"lgrid\"><div class=\"lgood\"><b>和自己的歷史比、和同業比</b><small>本站的本益比河流圖、本益比位階就是把現在放回近 5 年位置來看</small></div><div class=\"lbad\"><b>景氣循環股的本益比陷阱</b><small>航運、面板、記憶體等在獲利最高峰時本益比最低，看起來最便宜時反而常是高點；低谷虧損時本益比很高反而是底部</small></div></div>\n<div class=\"callout\"><b>成長股可以用 PEG</b><span>PEG＝本益比 ÷ 獲利成長率（%）。小於 1 代表以成長速度來說還不算貴。</span></div>"}, {"k": "fa-macro", "c": "基本面", "t": "總體經濟與大盤", "h": "<p>個股再好，大環境轉差時也很難獨善其身。常看的幾個指標：</p>\n<ul class=\"ltbl\"><li><span>利率</span>美國聯準會（Fed）升息→資金成本變高、股市估值下修；降息反之</li><li><span>匯率</span>新台幣升值常伴隨外資匯入買台股；急貶常是外資賣超</li><li><span>景氣燈號</span>國發會每月公布：藍燈低迷、綠燈穩定、紅燈過熱。歷史上藍燈常是相對低檔買點</li><li><span>PMI</span>採購經理人指數，50 以上代表擴張，是景氣的領先指標</li><li><span>美股與費半</span>台股和美國科技股、費城半導體指數連動很高</li></ul>\n<div class=\"callout\"><b>大盤位置決定持股水位</b><span>大盤便宜時可以多持股，大盤昂貴時降低持股、保留現金。可參考「大盤」頁的本益比位階。</span></div>"}, {"k": "mind-crash", "c": "心態", "t": "大跌時怎麼面對", "h": "<p>每隔幾年就會有一次 20% 以上的大跌，這是市場常態，不是世界末日。先分清楚是哪一種跌：</p>\n<div class=\"ladder\"><div style=\"--c:var(--b2)\"><span>系統性下跌</span><b>全球股市、大盤一起跌（升息、戰爭、疫情）</b><small>好公司被錯殺，長期來看常是機會</small></div><div style=\"--c:var(--dn)\"><span>個股基本面變壞</span><b>營收衰退、失去訂單、財報出問題</b><small>這種要停損，不要硬抱</small></div></div>\n<h4>大跌時的五個原則</h4>\n<ul class=\"ltbl\"><li><span>1. 先停下來</span>不要在恐慌的當下做決定，盤中不要一直盯盤</li><li><span>2. 檢查原因</span>當初買進的理由還在嗎？公司基本面有沒有改變？</li><li><span>3. 不借錢攤平</span>融資在大跌時會被追繳、斷頭，本金一次歸零</li><li><span>4. 分批承接</span>預先規劃好分 3～5 批、每跌一段才買一批，不要一次梭哈</li><li><span>5. 保留現金</span>平常就留一部分現金，大跌時才有子彈，心理也比較穩</li></ul>\n<div class=\"callout\"><b>「別人恐懼時我貪婪」的前提是：你買的是好公司，而且用的是閒錢</b><span>沒有做功課、用生活費投資，大跌時只會被迫在最低點賣出。</span></div>"}, {"k": "mind-rally", "c": "心態", "t": "大漲時怎麼面對", "h": "<p>大漲時最大的敵人是<b>怕錯過（FOMO）</b>：看到別人都在賺，急著追高，結果買在最高點。</p>\n<div class=\"lgrid\"><div class=\"lgood\"><b>大漲時該做的</b><small>檢查持股比例是否過高、設好移動停利、分批獲利了結</small></div><div class=\"lbad\"><b>大漲時不要做的</b><small>開融資加碼、把全部資金押在熱門股、聽明牌追漲停</small></div></div>\n<div class=\"ladder\"><div style=\"--c:#e5a21a\"><span>過熱訊號</span><b>新聞天天報、身邊沒投資的朋友開始問要買什麼</b><small>市場情緒可能接近高點</small></div><div style=\"--c:#e5a21a\"><span>乖離過大</span><b>股價離季線太遠、成交量天天爆大量</b><small>容易急漲急跌</small></div><div style=\"--c:var(--b2)\"><span>本益比位階</span><b>大盤或個股本益比在近 5 年偏貴區</b><small>降低持股水位，保留獲利</small></div></div>\n<div class=\"callout\"><b>錯過一檔股票不會虧錢，追高被套才會</b><span>市場永遠有下一個機會，守住本金比抓住每一波更重要。</span></div>"}, {"k": "mind-stop", "c": "心態", "t": "停損：保住本金的第一課", "h": "<p>停損就是「買錯時，在虧損還小的時候認錯出場」。虧損越大，要漲回來越難：</p>\n<div class=\"wbars\"><div><span>虧 10%</span><i style=\"width:11%;background:linear-gradient(90deg,#ff8a7a,#d63a3a)\"></i><b>+11%</b></div><div><span>虧 20%</span><i style=\"width:25%;background:linear-gradient(90deg,#ff8a7a,#d63a3a)\"></i><b>+25%</b></div><div><span>虧 30%</span><i style=\"width:43%;background:linear-gradient(90deg,#ff8a7a,#d63a3a)\"></i><b>+43%</b></div><div><span>虧 50%</span><i style=\"width:100%;background:linear-gradient(90deg,#ff8a7a,#d63a3a)\"></i><b>+100%</b></div></div>\n<p class=\"note\" style=\"text-align:center\">虧損多少 → 要漲多少才回本</p>\n<h4>常見的停損方法（進場前就要決定）</h4>\n<ul class=\"ltbl\"><li><span>固定比例</span>虧損 7～10% 就出場，簡單好執行</li><li><span>技術停損</span>跌破進場依據的支撐、重要均線（如月線、季線）就出場</li><li><span>基本面停損</span>買進理由消失：營收轉衰退、產業變差，不論賺賠都出場</li><li><span>時間停損</span>買進後很久都不動，資金卡住，換到更好的標的</li></ul>\n<div class=\"lgrid\"><div class=\"lgood\"><b>停損是成本，不是失敗</b><small>像開店的進貨損耗，控制在可以承受的範圍就好</small></div><div class=\"lbad\"><b>最常見的錯誤</b><small>虧損後不停損，反而「攤平向下」越買越多，小虧拖成大虧</small></div></div>"}, {"k": "mind-take", "c": "心態", "t": "停利：讓獲利落袋", "h": "<p>停損決定你虧多少，停利決定你能賺多少。常見的方法：</p>\n<ul class=\"ltbl\"><li><span>分批停利</span>漲到目標價先賣一半，剩下的繼續抱，兼顧落袋和不錯過大行情</li><li><span>移動停利</span>從最高點回檔一定比例（如 10%）或跌破月線才賣，讓獲利奔跑</li><li><span>目標價停利</span>用本益比、殖利率估出合理價，到了就減碼</li><li><span>基本面停利</span>營收成長放緩、毛利率下滑，代表好日子可能結束</li></ul>\n<div class=\"callout\"><b>「賺小賠大」是散戶最常見的問題</b><span>賺了一點就急著賣、虧了卻一直抱。應該反過來：讓賺錢的部位跑久一點，虧錢的部位早點砍。</span></div>\n<p>理想的交易，平均賺的幅度要大於平均賠的幅度（例如停損 8%、停利 20% 以上），這樣即使勝率只有四成也能賺錢。</p>"}, {"k": "mind-money", "c": "心態", "t": "資金控管與分散", "h": "<p>能不能在股市活得久，關鍵不是選股，而是<b>資金控管</b>。</p>\n<ul class=\"ltbl\"><li><span>閒錢投資</span>先留 6 個月生活費當緊急預備金，投資的錢至少 3～5 年用不到</li><li><span>單筆風險</span>每一筆交易的最大虧損，控制在總資金的 1～2%</li><li><span>單一持股上限</span>單一股票不超過總資金的 20%，避免一檔出事全盤皆輸</li><li><span>產業分散</span>不要全部押同一個產業，電子股之外也可以配置金融、傳產、ETF</li><li><span>分批進場</span>分時間、分價位買進，降低買在最高點的風險</li></ul>\n<div class=\"callout\"><b>不借錢、不開槓桿，是最重要的底線</b><span>融資、信貸、質押買股，在大跌時會被迫在最低點賣出，失去翻身的機會。</span></div>"}, {"k": "mind-trap", "c": "心態", "t": "常見的投資心理陷阱", "h": "<p>新手和老手都會犯，差別在老手知道自己會犯：</p>\n<div class=\"ladder\"><div style=\"--c:var(--dn)\"><span>攤平向下</span><b>越跌越買，想降低成本</b><small>基本面變壞的股票越攤越大，應該只在「趨勢向上」時加碼</small></div><div style=\"--c:var(--dn)\"><span>錨定效應</span><b>一直記得「以前漲到 200 元」</b><small>過去的價格和現在的價值無關</small></div><div style=\"--c:var(--dn)\"><span>處分效應</span><b>賺錢的急著賣、賠錢的捨不得賣</b><small>結果手上留的都是爛股票</small></div><div style=\"--c:var(--dn)\"><span>過度自信</span><b>連賺幾次就加大部位、頻繁交易</b><small>手續費和一次大虧會吃掉所有獲利</small></div><div style=\"--c:var(--dn)\"><span>從眾與明牌</span><b>聽朋友、網路群組報明牌</b><small>等你知道消息時，通常已經是最後一棒</small></div><div style=\"--c:var(--dn)\"><span>確認偏誤</span><b>只看支持自己看法的資訊</b><small>買進前也要認真找「反對的理由」</small></div></div>\n<div class=\"callout\"><b>寫投資日記</b><span>每次買賣記下：理由、停損停利點、當時心情。定期回頭檢討，是進步最快的方法。</span></div>"}];
let lEdit=-1,lDel=-1,lNew=false,lCat='全部';const lOpen=new Set(); // 展開中的主題（預設全部收合）
// 之後新增的預設主題，已經自訂過的人也補上一次（刪掉後不會再出現）
const LEARN_VER=5,LEARN_RENAMED=['method'],LEARN_OLDT={'動能方向':'mom','本益比位階：判斷大盤多空':'pe-mkt','本益比位階：判斷個股價位':'pe-stk','持股水位':'hold','網站判斷標準與資料來源':'method'};
// 預設內容改版時：沒被自己編輯過的預設主題換成新版，自己改過的保留
(()=>{if(!Array.isArray(prefs.learn)||(prefs.learnVer||1)>=LEARN_VER)return;prefs.learn=prefs.learn.map(b=>{const k=b.k||LEARN_OLDT[b.t],d=LEARN_DEF.find(x=>x.k===k);if(b.e||!d||(b.t!==d.t&&!LEARN_RENAMED.includes(k)))return k?{...b,k}:b;return{...d}});prefs.learnHad=[...new Set([...(prefs.learnHad||[]),'mom','pe-mkt','pe-stk','hold'])];prefs.learnVer=LEARN_VER;saveLocal()})();
(()=>{if(!Array.isArray(prefs.learn))return;const had=prefs.learnHad||[];let ch=false;LEARN_DEF.forEach((b,i)=>{if(b.k&&!had.includes(b.k)&&!prefs.learn.some(x=>x.k===b.k)){prefs.learn.splice(Math.min(i,prefs.learn.length),0,{...b});had.push(b.k);ch=true}});if(ch){prefs.learnHad=had;saveLocal()}})();
const LCATS=['入門常識','技術面','基本面','心態','網站說明','我的筆記'];
const lCatOf=b=>b.c||(b.k&&LEARN_DEF.find(x=>x.k===b.k)?.c)||'我的筆記';
const learnList=()=>{const L=Array.isArray(prefs.learn)?prefs.learn:LEARN_DEF;return lNew?[...L,{t:'',h:''}]:L};
// 只留排版用的標籤與樣式，去掉程式碼與事件
function cleanHTML(h){const d=document.createElement('template');d.innerHTML=h;d.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,textarea,select').forEach(e=>e.remove());
 d.content.querySelectorAll('*').forEach(e=>[...e.attributes].forEach(a=>{if(/^on/i.test(a.name)||/^\s*javascript:/i.test(a.value)||!['class','style','href','title'].includes(a.name))e.removeAttribute(a.name)}));return d.innerHTML.trim()}
function renderLearn(){const L=learnList();const cs=LCATS.filter(c=>L.some(b=>lCatOf(b)===c));if(lCat!=='全部'&&!cs.includes(lCat))lCat='全部';let pc='';
 const chips=`<div class="lcats">${['全部',...cs].map(c=>`<button type="button" data-lc="${c}" class="${c===lCat?'on':''}">${c}<small>${c==='全部'?L.length:L.filter(b=>lCatOf(b)===c).length}</small></button>`).join('')}</div>`;
 $('learnBox').innerHTML=chips+(L.length?L.map((b,i)=>{const c=lCatOf(b);if(lCat!=='全部'&&c!==lCat&&i!==lEdit)return'';const hd=lCat==='全部'&&c!==pc&&i!==lEdit?`<h3 class="lcath">${c}</h3>`:'';if(i!==lEdit)pc=c;return hd+(i===lEdit?`<div class="panel learn ed" data-i="${i}"><div class="lhd"><input id="lT" maxlength="40" value="${esc(b.t)}" placeholder="主題名稱"><button class="pri" data-la="save">儲存</button><button class="ghost" data-la="cancel">取消</button></div><div class="lbody" id="lB" contenteditable="true">${b.h}</div><p class="lhint">直接在框內打字修改；Enter 換行。按「儲存」才會存起來。</p></div>`
  :`<div class="panel learn lfold${lOpen.has(i)?' open':''}" data-i="${i}"><div class="lhd"><button type="button" class="ltit" data-la="tog" aria-expanded="${lOpen.has(i)}"><i class="lchev">▸</i>${esc(b.t)||'未命名主題'}</button>${lOpen.has(i)?`<button data-la="up" ${i?'':'disabled'} aria-label="往上移">↑</button><button data-la="dn" ${i<L.length-1?'':'disabled'} aria-label="往下移">↓</button><button data-la="edit">編輯</button><button class="ghost" data-la="del">${lDel===i?'確定刪除？':'刪除'}</button>`:''}</div>${lOpen.has(i)?`<div class="lbody">${b.h}</div>`:''}</div>`)}).join('')
  :'<div class="panel note">目前沒有主題，按「＋ 新增主題」開始寫，或按「恢復預設」找回原本的內容。</div>');
 if(lEdit>=0){const t=$('lT');if(t){t.focus();t.select()}}}
const lSave=L=>{prefs.learn=L;prefs.learnVer=LEARN_VER;prefs.learnHad=[...new Set([...(prefs.learnHad||[]),...LEARN_DEF.map(b=>b.k).filter(Boolean)])];savePrefs()};
$('learnBox').onclick=e=>{const lc=e.target.closest('[data-lc]');if(lc){lCat=lc.dataset.lc;lOpen.clear();renderLearn();return}const b=e.target.closest('[data-la]');if(!b)return;const i=+b.closest('[data-i]').dataset.i,L=learnList().map(x=>({...x})),a=b.dataset.la;
 if(a!=='del')lDel=-1;
 if(a==='tog'){lOpen.has(i)?lOpen.delete(i):lOpen.add(i)}
 else if(a==='edit'){if(lNew){lNew=false}lEdit=i}
 else if(a==='cancel'){lEdit=-1;lNew=false}
 else if(a==='save'){L[i]={...(L[i].k?{k:L[i].k}:{}),e:1,t:$('lT').value.trim()||'未命名主題',h:cleanHTML($('lB').innerHTML)};lOpen.add(i);lEdit=-1;lNew=false;lSave(L);toast('已儲存')}
 else if(a==='del'){if(lDel!==i){lDel=i}else{if(lNew)L.pop();L.splice(i,1);lOpen.clear();lDel=-1;lEdit=-1;lNew=false;lSave(L);toast('已刪除')}}
 else if(a==='up'||a==='dn'){if(lNew){L.pop();lNew=false;lEdit=-1}const j=i+(a==='up'?-1:1);if(j>=0&&j<L.length){[L[i],L[j]]=[L[j],L[i]];const oi=lOpen.has(i),oj=lOpen.has(j);lOpen.delete(i);lOpen.delete(j);if(oi)lOpen.add(j);if(oj)lOpen.add(i);lSave(L)}}
 renderLearn()};
$('learnBox').addEventListener('keydown',e=>{if(e.target.id==='lT'&&e.key==='Enter'){e.preventDefault();$('lB').focus()}});
$('lAdd').onclick=()=>{if(lNew)return;lCat='全部';lNew=true;lEdit=learnList().length-1;lDel=-1;renderLearn();$('learnBox').lastElementChild.scrollIntoView({behavior:'smooth',block:'center'})};
$('lReset').onclick=()=>{if(!confirm('恢復成預設內容？你改過、新增的主題都會被取代。'))return;delete prefs.learn;delete prefs.learnHad;savePrefs();lOpen.clear();lEdit=lDel=-1;lNew=false;renderLearn();toast('已恢復預設')};
/* ---------- 分頁 ---------- */
function route(){const v=['home','stock','signal','portfolio','watchlist','market','groups','learn','ta'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
 document.querySelectorAll('section[data-v]').forEach(s=>s.classList.toggle('on',s.dataset.v===v));
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.dataset.n===v));if(v==='stock')draw();if(v==='watchlist')renderWL();if(v==='market')renderMarket();if(v==='home')renderHome();if(v==='groups')renderGroups();if(v==='learn')renderLearn()}
addEventListener('hashchange',route);route();
/* 上方分頁的立體小插圖（漸層＋高光＋陰影做出立體感） */
(()=>{const D=`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="nvR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a7a"/><stop offset="1" stop-color="#d63a3a"/></linearGradient>
<linearGradient id="nvB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb6ff"/><stop offset="1" stop-color="#2f6fe0"/></linearGradient>
<linearGradient id="nvG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fe0a6"/><stop offset="1" stop-color="#1f9a5c"/></linearGradient>
<linearGradient id="nvY" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#e5a21a"/></linearGradient>
<linearGradient id="nvP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3a2ff"/><stop offset="1" stop-color="#7344d6"/></linearGradient>
<linearGradient id="nvC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#e6d9bf"/></linearGradient>
<linearGradient id="nvK" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b6478"/><stop offset="1" stop-color="#262c3a"/></linearGradient>
<radialGradient id="nvH" cx=".35" cy=".3" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="nvS" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.2" stdDeviation=".9" flood-color="#000" flood-opacity=".35"/></filter>
</defs></svg>`;document.body.insertAdjacentHTML('afterbegin',D);
 const I={
 home:'<path d="M6 12h12v8.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z" fill="url(#nvC)"/><path d="M3 12.5 12 4l9 8.5-1.6 1.3L12 7 4.6 13.8z" fill="url(#nvR)"/><path d="M10 21.5v-5a2 2 0 0 1 4 0v5z" fill="url(#nvB)"/><path d="M12 4 3 12.5l1 .8L12 6z" fill="#fff" opacity=".45"/>',
 stock:'<rect x="3" y="13" width="3.6" height="8" rx="1" fill="url(#nvB)"/><rect x="8.2" y="9" width="3.6" height="12" rx="1" fill="url(#nvB)"/><rect x="13.4" y="5" width="3.6" height="16" rx="1" fill="url(#nvB)"/><circle cx="16" cy="12" r="4.6" fill="#fff" fill-opacity=".35" stroke="url(#nvY)" stroke-width="2.2"/><path d="m19.2 15.4 2.6 2.8" stroke="url(#nvY)" stroke-width="2.8" stroke-linecap="round"/><circle cx="14.8" cy="10.6" r="1.6" fill="#fff" opacity=".8"/>',
 signal:'<rect x="7" y="2" width="10" height="20" rx="3" fill="url(#nvK)"/><circle cx="12" cy="6.6" r="2.3" fill="url(#nvR)"/><circle cx="12" cy="12" r="2.3" fill="url(#nvY)"/><circle cx="12" cy="17.4" r="2.3" fill="url(#nvG)"/><circle cx="11.2" cy="5.8" r=".8" fill="#fff" opacity=".8"/><circle cx="11.2" cy="11.2" r=".8" fill="#fff" opacity=".8"/><circle cx="11.2" cy="16.6" r=".8" fill="#fff" opacity=".8"/>',
 portfolio:'<ellipse cx="12" cy="15" rx="9" ry="5" fill="#1d4fb0"/><path d="M3 12v3c0 2.8 4 5 9 5s9-2.2 9-5v-3" fill="#2a5fc4"/><ellipse cx="12" cy="12" rx="9" ry="5" fill="url(#nvB)"/><path d="M12 12V7c5 0 9 2.2 9 5z" fill="url(#nvY)"/><path d="M12 12h9c0 1.6-1.3 3-3.4 3.9z" fill="url(#nvG)"/><ellipse cx="9" cy="10.4" rx="4" ry="1.6" fill="#fff" opacity=".35"/>',
 watchlist:'<path d="m12 2.6 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="url(#nvY)" stroke="#c98a10" stroke-width=".8" stroke-linejoin="round"/><path d="m12 4.5 2.1 4.6 4.6.6L12 11z" fill="#fff" opacity=".45"/>',
 market:'<path d="M6 3v18M12 5v15M18 2v16" stroke="#9aa3b5" stroke-width="1.4" stroke-linecap="round"/><rect x="3.8" y="9" width="4.4" height="8" rx="1" fill="url(#nvG)"/><rect x="9.8" y="7" width="4.4" height="9" rx="1" fill="url(#nvR)"/><rect x="15.8" y="4" width="4.4" height="10" rx="1" fill="url(#nvR)"/><rect x="4.4" y="9.6" width="1.4" height="6" rx=".7" fill="#fff" opacity=".5"/><rect x="10.4" y="7.6" width="1.4" height="7" rx=".7" fill="#fff" opacity=".5"/><rect x="16.4" y="4.6" width="1.4" height="8" rx=".7" fill="#fff" opacity=".5"/>',
 groups:'<path d="M12 2.5 17 5.3v5.4L12 13.5 7 10.7V5.3z" fill="#7344d6"/><path d="M12 2.5 17 5.3 12 8.1 7 5.3z" fill="#d7c4ff"/><path d="M12 8.1v5.4L7 10.7V5.3z" fill="url(#nvP)"/><path d="M7 10.5 12 13.3v5.4L7 21.5 2 18.7v-5.4z" fill="#1f7fc4"/><path d="M7 10.5 12 13.3 7 16.1 2 13.3z" fill="#bfe0ff"/><path d="M7 16.1v5.4L2 18.7v-5.4z" fill="url(#nvB)"/><path d="M17 10.5 22 13.3v5.4L17 21.5 12 18.7v-5.4z" fill="#1f9a5c"/><path d="M17 10.5 22 13.3 17 16.1 12 13.3z" fill="#c8f5dc"/><path d="M17 16.1v5.4L12 18.7v-5.4z" fill="url(#nvG)"/>',
 ta:'<rect x="2.5" y="3" width="19" height="18" rx="3" fill="#eef2f8"/><path d="M5 16.5 9 12l3.2 2.6L18.6 7" fill="none" stroke="url(#nvB)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="19" r="1.3" fill="url(#nvR)"/><circle cx="10" cy="19" r="1.3" fill="url(#nvY)"/><circle cx="14" cy="19" r="1.3" fill="url(#nvG)"/>',
 learn:'<path d="M6 11.5v4.2c0 1.8 2.7 3.3 6 3.3s6-1.5 6-3.3v-4.2" fill="url(#nvK)"/><path d="M12 4 2 9l10 5 10-5z" fill="#3a4256"/><path d="M12 4 2 9l10 5 10-5z" fill="url(#nvH)" opacity=".5"/><path d="M20 9.6v5.6" stroke="url(#nvY)" stroke-width="1.4"/><circle cx="20" cy="16.4" r="1.5" fill="url(#nvY)"/><path d="M12 5.4 5 9l7 .6z" fill="#fff" opacity=".25"/>'};
 document.querySelectorAll('header nav a[data-n]').forEach(a=>{const t=a.textContent;a.innerHTML=`${I[a.dataset.n]?`<svg class="nvi" viewBox="0 0 24 24" aria-hidden="true"><g filter="url(#nvS)">${I[a.dataset.n]}</g></svg>`:''}<span class="nvt"></span>`;a.querySelector('.nvt').textContent=t})})();
/* 上方分頁名稱可自己改 */
const NAV_DEF=Object.fromEntries([...document.querySelectorAll('header nav a')].map(a=>[a.dataset.n,a.textContent]));
const navOrder=()=>{const k=Object.keys(NAV_DEF),o=(prefs.navOrder||[]).filter(x=>k.includes(x));return [...o,...k.filter(x=>!o.includes(x))]};
// 手機底部分頁列：前 4 個分頁＋目前分頁，其餘收在「更多」
(()=>{const nav=document.querySelector('header nav');if(!nav||nav.querySelector('.navmore'))return;const b=document.createElement('button');b.type='button';b.className='navmore';b.setAttribute('aria-expanded','false');
 const set=o=>{nav.classList.toggle('open',o);b.setAttribute('aria-expanded',o);b.innerHTML=o?'<i>✕</i>收合':'<i>⋯</i>更多'};set(false);
 b.onclick=e=>{e.stopPropagation();set(!nav.classList.contains('open'))};nav.appendChild(b);
 nav.addEventListener('click',e=>{if(e.target.closest('a'))set(false)});document.addEventListener('click',e=>{if(!nav.contains(e.target))set(false)})})();
function applyNav(){const n=prefs.navNames||{},nav=document.querySelector('header nav');navOrder().forEach(k=>{const a=nav.querySelector(`a[data-n="${k}"]`);if(a){(a.querySelector('.nvt')||a).textContent=(n[k]||'').trim()||NAV_DEF[k];nav.appendChild(a)}});setHH&&setHH()}
let navDraft=null;
const LOOKS=[['std','標準','linear-gradient(135deg,#0c1a36 50%,#f3f5f8 50%)'],['navy','深藍終端','linear-gradient(135deg,#081222 50%,#4c8dff 50%)'],['graphite','石墨金','linear-gradient(135deg,#0d0e11 50%,#d9b15c 50%)'],['paper','紙本','linear-gradient(135deg,#14213a 50%,#f5f2ea 50%)']];
const applyLook=()=>{const l=new URLSearchParams(location.search).get('look')||prefs.look||'std';if(l==='std')delete document.documentElement.dataset.look;else document.documentElement.dataset.look=l};
const looksHTML=()=>`<b>外觀風格</b><div class="looks">${LOOKS.map(([k,t,bg])=>`<button type="button" data-look="${k}" class="${(prefs.look||'std')===k?'on':''}"><i style="background:${bg}"></i>${t}</button>`).join('')}</div>`;
// 編輯時上方分頁即時預覽新順序（取消會還原）
function previewNav(){const nav=document.querySelector('header nav');(navDraft||navOrder()).forEach(k=>{const a=nav.querySelector(`a[data-n="${k}"]`);if(a)nav.appendChild(a)});setHH&&setHH()}
function renderNavBox(){const n=prefs.navNames||{};if(!navDraft)navDraft=navOrder();const last=navDraft.length-1;$('navBox').innerHTML=looksHTML()+`<b>分頁設定</b><p class="note" style="margin:0 0 10px">可以改名稱，也可以按住左邊的 ⋮⋮ 拖曳，或用 ↑ ↓ 調整分頁的前後順序，上方分頁會即時預覽。</p><div class="navl">${navDraft.map((k,i)=>`<div class="navr" data-k="${k}"><span class="navh" title="按住拖曳調整順序" aria-hidden="true">⋮⋮</span><span class="navi num">${i+1}</span><label><small>${esc(NAV_DEF[k])}</small><input data-nav="${k}" maxlength="8" value="${esc(n[k]||'')}" placeholder="${esc(NAV_DEF[k])}"></label><button type="button" class="navmv" data-mv="-1" aria-label="往前移" ${i?'':'disabled'}>↑</button><button type="button" class="navmv" data-mv="1" aria-label="往後移" ${i<last?'':'disabled'}>↓</button></div>`).join('')}</div><div class="navb"><button class="pri" id="navSave">儲存</button><button id="navReset">恢復預設</button><button class="ghost" id="navCancel">取消</button></div><p class="note">名稱留白就用原本的名稱，最多 8 個字。按「儲存」後才會套用。</p>`}
$('navEdit').onclick=()=>{const b=$('navBox');b.hidden=!b.hidden;if(!b.hidden){navDraft=null;renderNavBox();b.querySelector('input').focus()}else{navDraft=null;applyNav()}};
$('navBox').onclick=e=>{const id=e.target.id;const lk=e.target.closest('[data-look]');if(lk){prefs.look=lk.dataset.look;savePrefs();if(new URLSearchParams(location.search).get('look'))history.replaceState(null,'',location.pathname+location.hash);applyLook();$('navBox').querySelectorAll('[data-look]').forEach(b=>b.classList.toggle('on',b===lk));route();toast('外觀已換成「'+LOOKS.find(x=>x[0]===prefs.look)[1]+'」');return}
 const mv=e.target.closest('[data-mv]');
 if(mv){const box=$('navBox'),names={};box.querySelectorAll('[data-nav]').forEach(x=>names[x.dataset.nav]=x.value);const k=mv.closest('.navr').dataset.k,i=navDraft.indexOf(k),t=i+(+mv.dataset.mv);if(t>=0&&t<navDraft.length){[navDraft[i],navDraft[t]]=[navDraft[t],navDraft[i]];previewNav();const keep=prefs.navNames;prefs.navNames=names;renderNavBox();prefs.navNames=keep;const b=box.querySelector(`.navr[data-k="${k}"] [data-mv="${mv.dataset.mv}"]`);(b&&!b.disabled?b:box.querySelector(`.navr[data-k="${k}"] input`)).focus()}return}
 if(id==='navCancel'){$('navBox').hidden=true;navDraft=null;applyNav()}
 if(id==='navReset'){prefs.navNames={};prefs.navOrder=[];navDraft=null;savePrefs();applyNav();renderNavBox();toast('分頁已恢復預設')}
 if(id==='navSave'){const n={};$('navBox').querySelectorAll('[data-nav]').forEach(i=>{const v=i.value.trim().slice(0,8);if(v)n[i.dataset.nav]=v});prefs.navNames=n;prefs.navOrder=navDraft||navOrder();navDraft=null;savePrefs();applyNav();route();$('navBox').hidden=true;toast('分頁已更新')}};
/* 按住 ⋮⋮ 拖曳排序（滑鼠、手機觸控都可以） */
$('navBox').addEventListener('pointerdown',e=>{const h=e.target.closest('.navh');if(!h)return;e.preventDefault();
 const row=h.closest('.navr'),list=row.parentNode;row.classList.add('drag');
 const mvH=ev=>{const rows=[...list.querySelectorAll('.navr')].filter(r=>r!==row);let before=null;for(const r of rows){const b=r.getBoundingClientRect();if(ev.clientY<b.top+b.height/2){before=r;break}}
  if(before!==row.nextElementSibling||(!before&&row!==list.lastElementChild)){list.insertBefore(row,before);navDraft=[...list.querySelectorAll('.navr')].map(r=>r.dataset.k);previewNav();list.querySelectorAll('.navr').forEach((r,i)=>{r.querySelector('.navi').textContent=i+1})}};
 const up=()=>{removeEventListener('pointermove',mvH);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);row.classList.remove('drag');
  const names={};$('navBox').querySelectorAll('[data-nav]').forEach(x=>names[x.dataset.nav]=x.value);const keep=prefs.navNames;prefs.navNames=names;renderNavBox();prefs.navNames=keep};
 addEventListener('pointermove',mvH);addEventListener('pointerup',up);addEventListener('pointercancel',up)});
$('navBox').onkeydown=e=>{if(e.key==='Enter'&&e.target.dataset.nav)$('navSave').click();if(e.key==='Escape'){$('navBox').hidden=true;navDraft=null;applyNav()}};
function renderAll(){applyMLay();if(lEdit<0)renderLearn();applyLook();applyNav();applyCols();renderWatch();renderPort();$('tDisc').value=prefs.disc;if(sigCode)showSignal(sigCode)}
(async()=>{await loadIndex();renderSync();initSync();if(INDEX.stocks.length){await showStock(W()[0]||'2330');await showSignal('2330')}renderPort()})();
const setHH=()=>document.documentElement.style.setProperty('--hh',document.querySelector('header').offsetHeight+'px');setHH();addEventListener('resize',setHH);
applyNav();
}
