// 배드민턴 게임 자동 배정 알고리즘 (보드 페이지와 시뮬레이션이 함께 씀)
const GV={A:4,B:3,C:2,D:1};   // 급수 점수. 급수를 세분화하면 여기에 추가 (예: 'A+':4.5)
const HIGH=3;                  // 이 점수 이상이면 상위(AB)조
// 세부 실력(B1, B2…)이 있으면 같은 조 안에서 ±0.35 범위로 나눔. 숫자가 작을수록 잘 침
const gv=p=>{const b=GV[p.grade]??2,m=/^[A-Z](\d)$/.exec(p.lv||'');return m?b+0.35-(Math.min(5,Math.max(1,+m[1]))-1)*0.175:b;};
const isHigh=p=>(GV[p.grade]??2)>=HIGH;
const pk=(a,b)=>a<b?a+'|'+b:b+'|'+a;

// 기록(끝난 게임 + 진행 중 + 대기열)으로 개인별 통계 계산
function stats(S){
  const st={},tog={},par={},last={};
  const add=(g,done)=>{
    const ps=g.p.map(id=>S.mem[id]).filter(Boolean);if(ps.length<4)return;
    const h=ps.filter(isHigh).length,ty=h===4?'H':h===0?'L':'M';
    const m=ps.filter(p=>p.gender==='M').length,mixed=m===2&&ps[0].gender!==ps[1].gender;
    g.p.forEach((id,i)=>{
      const s=st[id]||(st[id]={done:0,all:0,H:0,M:0,L:0,X:0});
      s.all++;if(done)s.done++;s[ty]++;if(mixed)s.X++;
    });
    for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
      const k=pk(g.p[i],g.p[j]);tog[k]=(tog[k]||0)+1;
      if((i<2)===(j<2))par[k]=(par[k]||0)+1;
    }
    g.p.forEach(id=>last[id]=g.p);
  };
  S.hist.forEach(g=>add(g,true));
  S.courts.forEach(g=>g&&add(g,false));
  S.queue.forEach(g=>add({p:g},false));
  return {st,tog,par,last};
}

function busyIds(S){
  const b=new Set();
  S.courts.forEach(g=>g&&g.p.forEach(id=>b.add(id)));
  S.queue.forEach(q=>q.forEach(id=>b.add(id)));
  return b;
}

function activePairs(S,T){
  if(S.mode!=='m')return [];
  return S.pairs.filter(([a,b])=>(T.par[pk(a,b)]||0)<S.pairTarget);
}

function cost(q,S,T,rank,minE,pairs,noise){
  const P=q.map(id=>S.mem[id]),z={done:0,all:0,H:0,M:0,L:0,X:0};
  const s=q.map(id=>T.st[id]||z);
  let c=0;
  // 1) 공평성: 적게 친 사람, 오래 기다린 사람 우선
  q.forEach((id,i)=>{c+=(eff(S,T,id)-minE)*16+rank[id];});
  // 2) 실력 균형: 팀 합 차이, 같은 조합(AC vs AC) 선호
  const t1=gv(P[0])+gv(P[1]),t2=gv(P[2])+gv(P[3]);
  c+=Math.abs(t1-t2)*8;
  const sig=(a,b)=>[a.grade,b.grade].sort().join('');
  if(sig(P[0],P[1])!==sig(P[2],P[3]))c+=3;
  // 3) 상위조/하위조 게임 비율
  const h=P.filter(isHigh).length,ty=h===4?'H':h===0?'L':'M';
  P.forEach((p,i)=>{
    const x=s[i];
    if(isHigh(p)){if(ty==='M')c+=x.H<=x.M?9:2;}
    else{if(ty==='M'&&x.M>x.L+1)c+=5;if(ty==='L')c+=x.L>=x.M?6:1;}
  });
  // 4) 성별: 남복/여복 우선, 혼복은 1게임 정도
  const m=P.filter(p=>p.gender==='M').length;
  if(m===2){
    if(P[0].gender!==P[1].gender)P.forEach((p,i)=>c+=s[i].X>=2?25:s[i].X>=1?12:3);
    else c+=40;
  }else if(m===1||m===3)c+=45;
  // 5) 같은 사람과 반복 방지 (같은 게임 2회까지)
  const fixed=new Set(pairs.map(([a,b])=>pk(a,b)));
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
    const k=pk(q[i],q[j]),same=(i<2)===(j<2);
    if(same&&fixed.has(k))continue;
    const t=T.tog[k]||0;c+=t>=2?60:t===1?3:0;
    if(same){const pc=T.par[k]||0;c+=pc>=1?8:0;}
    if(T.last[q[i]]&&T.last[q[i]].includes(q[j]))c+=4;
  }
  // 6) 운영진은 약한 회원과 파트너
  [[0,1],[1,0],[2,3],[3,2]].forEach(([a,b])=>{
    if(P[a].staff&&!P[b].staff)c+=(gv(P[b])-1)*2;
  });
  // 7) 시합모드: 지정 파트너는 함께, 따로 치지 않게
  pairs.forEach(([a,b])=>{
    const ia=q.indexOf(a),ib=q.indexOf(b);
    if((ia<0)!==(ib<0))c+=40;
    else if(ia>=0&&(ia<2)!==(ib<2))c+=40;
  });
  if(noise)c+=Math.random()*noise;
  return c;
}

// 늦게 온 사람은 출석 시점 평균만큼 보정치를 받아, 혼자 연달아 치지 않게
function eff(S,T,id){return ((T.st[id]||{}).all||0)+(S.present[id]?.off||0);}

function available(S,T,ex){
  const b=busyIds(S);
  return Object.keys(S.present).filter(id=>{
    const r=S.present[id];return r.on&&!r.rest&&!b.has(id)&&S.mem[id]&&!(ex&&ex.has(id));
  }).sort((a,b)=>eff(S,T,a)-eff(S,T,b)||S.present[a].wait-S.present[b].wait);
}

function makeGame(S,opt={}){
  const T=stats(S),av=available(S,T,opt.ex);
  if(av.length<4)return null;
  const pairs=activePairs(S,T);
  let pool=av.slice(0,10);
  pairs.forEach(([a,b])=>{
    if(pool.includes(a)&&!pool.includes(b)&&av.includes(b))pool.push(b);
    if(pool.includes(b)&&!pool.includes(a)&&av.includes(a))pool.push(a);
  });
  const rank={};av.forEach((id,i)=>rank[id]=i);
  const minE=eff(S,T,av[0]);
  let best=null,bc=1e9;const n=pool.length;
  for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)for(let c=b+1;c<n;c++)for(let d=c+1;d<n;d++){
    const A=pool[a],B=pool[b],C=pool[c],D=pool[d];
    for(const q of [[A,B,C,D],[A,C,B,D],[A,D,B,C]]){
      const k=cost(q,S,T,rank,minE,pairs,opt.noise||0);
      if(k<bc){bc=k;best=q;}
    }
  }
  return best;
}

function refill(S){
  while(S.queue.length<S.qLen){const g=makeGame(S);if(!g)break;S.queue.push(g);}
}

function fillCourt(S,i,now){
  if(S.courts[i])return;
  const g=S.queue.length?S.queue.shift():makeGame(S);
  if(g)S.courts[i]={p:g,t:now};
  refill(S);
}

function endCourt(S,i,now){
  const g=S.courts[i];if(!g)return;
  S.hist.push({p:g.p,c:i,t:g.t,e:now});
  g.p.forEach(id=>{if(S.present[id])S.present[id].wait=now;});
  S.courts[i]=null;
  fillCourt(S,i,now);
}

function checkIn(S,id,now){
  const T=stats(S);
  const on=Object.keys(S.present).filter(k=>S.present[k].on);
  const avg=on.length&&S.hist.length?on.reduce((s,k)=>s+((T.st[k]||{}).all||0),0)/on.length:0;
  S.present[id]={on:true,rest:false,off:Math.floor(avg),wait:now};
}

if(typeof module!=='undefined')module.exports={GV,gv,isHigh,pk,stats,makeGame,refill,fillCourt,endCourt,checkIn,busyIds,eff,available};
