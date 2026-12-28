// 배드민턴 게임 자동 배정 알고리즘 (보드 페이지와 시뮬레이션이 함께 씀)
const GV={A:4,B:3,C:2,D:1};   // 급수 점수. 급수를 세분화하면 여기에 추가 (예: 'A+':4.5)
const HIGH=3;                  // 이 점수 이상이면 상위조 (나이로 깎인 만큼 기준도 같이 내려감)
// 나이 환산 기본값: from세부터 깎기 시작해 to세에 max급수까지, 그 뒤로는 더 깎지 않음
// (30세 C조 = 45세 A조 = 55세 A조. 설정에서 바꿀 수 있음)
const AGE={from:30,to:45,max:2};
const YEAR=new Date().getFullYear();
const ageOf=p=>p&&p.by?YEAR-p.by:null;
// 나이 때문에 깎는 급수 (출생연도가 없으면 0)
function ded(p,S){
  const a=ageOf(p);if(a==null)return 0;
  const t=Object.assign({},AGE,S&&S.age);
  if(a<=t.from)return 0;
  if(t.to<=t.from)return t.max;
  return Math.min(1,(a-t.from)/(t.to-t.from))*t.max;
}
// 세부 실력(B1, B2…)이 있으면 같은 조 안에서 ±0.35 범위로 나눔. 숫자가 작을수록 잘 침
const gv0=p=>{const b=GV[p.grade]??2,m=/^[A-Z](\d)$/.exec(p.lv||'');return m?b+0.35-(Math.min(5,Math.max(1,+m[1]))-1)*0.175:b;};
// 환산 점수: 게임을 짤 때는 급수에서 나이만큼 깎은 이 점수를 쓴다
const gv=(p,S)=>gv0(p)-ded(p,S);
// 상위조 기준: 오늘 온 사람들이 나이로 평균 얼마나 깎였는지만큼 기준도 내린다 (출생연도가 없으면 예전과 같음)
function hiThr(S){
  const on=Object.keys(S.present).filter(k=>S.present[k].on&&S.mem[k]);
  if(!on.length)return HIGH;
  return HIGH-on.reduce((s,k)=>s+ded(S.mem[k],S),0)/on.length;
}
const isHigh=(p,S,thr)=>(GV[p.grade]??2)-ded(p,S)>=thr-1e-9;
const pk=(a,b)=>a<b?a+'|'+b:b+'|'+a;
// 게임을 짜기 시작했는지 (첫 게임 짜기를 눌렀거나, 이미 진행 중인 모임)
const started=S=>!!S.go||S.courts.some(Boolean)||S.hist.length>0;

// 기록(끝난 게임 + 진행 중 + 대기열)으로 개인별 통계 계산
function stats(S){
  const st={},tog={},par={},last={},thr=hiThr(S);
  const add=(g,done)=>{
    const ps=g.p.map(id=>S.mem[id]).filter(Boolean);if(ps.length<4)return;
    const h=ps.filter(p=>isHigh(p,S,thr)).length,ty=h===4?'H':h===0?'L':'M';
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
  return {st,tog,par,last,thr};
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
  const s=q.map(id=>T.st[id]||z),G=P.map(p=>gv(p,S)),hi=p=>isHigh(p,S,T.thr);
  let c=0;
  // 1) 공평성: 적게 친 사람, 오래 기다린 사람 우선
  q.forEach((id,i)=>{c+=(eff(S,T,id)-minE)*16+rank[id];});
  // 2) 실력 균형: 팀 합 차이, 같은 조합(AC vs AC) 선호 — 나이를 반영한 환산 점수로 본다
  const t1=G[0]+G[1],t2=G[2]+G[3];
  c+=Math.abs(t1-t2)*8;
  const sig=(a,b)=>[Math.round(a),Math.round(b)].sort().join('|');
  if(sig(G[0],G[1])!==sig(G[2],G[3]))c+=3;
  // 3) 상위조/하위조 게임 비율
  const h=P.filter(hi).length,ty=h===4?'H':h===0?'L':'M';
  P.forEach((p,i)=>{
    const x=s[i];
    if(hi(p)){if(ty==='M')c+=x.H<=x.M?9:2;}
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
    if(P[a].staff&&!P[b].staff)c+=Math.max(0,G[b]-1)*2;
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

// 사람별 게임 수 조정 (-1: 한 게임 덜, +1·+2: 더). 오늘만 바꾼 값이 있으면 그것을, 없으면 명단의 기본값
function adjOf(S,id){
  const r=S.present[id],m=S.mem[id];
  const a=r&&r.adj!=null?r.adj:(m&&m.adj)||0;
  return Math.max(-2,Math.min(3,+a||0));
}
// 순서를 정하는 '친 게임 수'. 늦게 온 사람은 출석 시점 평균만큼 보정치를 받아 혼자 연달아 치지 않게 하고,
// 덜 치는 사람은 처음부터 한 판을 통째로 쉬지 않고 첫 두 게임에 걸쳐 조금씩 늦게 들어가게 한다.
// 더 치는 사람은 한 게임 치고 난 뒤부터 먼저 뽑힌다 (미리 짜둔 다음 게임을 기다리는 동안은 쉬게 됨)
function eff(S,T,id){
  const all=(T.st[id]||{}).all||0,a=adjOf(S,id);
  const d=a<0?-Math.min(-a,all/2):Math.min(a,all);
  return all-d+(S.present[id]?.off||0);
}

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

// 여러 코트를 한꺼번에 짜기. 한 게임씩 제일 좋은 4명을 먼저 뽑으면 마지막 코트에 안 맞는 사람끼리 남으므로,
// 일단 순서대로 뽑은 뒤 게임끼리·대기자와 사람을 바꿔 보며 전체가 더 좋아지는 쪽으로 고친다
function makeBatch(S,k){
  const T=stats(S),av=available(S,T);
  k=Math.min(k,Math.floor(av.length/4));if(k<1)return [];
  const pairs=activePairs(S,T),rank={};av.forEach((id,i)=>rank[id]=i);
  const minE=eff(S,T,av[0]);
  const best3=q=>{
    const [A,B,C,D]=q;let b=null,bc=1e9;
    for(const x of [[A,B,C,D],[A,C,B,D],[A,D,B,C]]){const c=cost(x,S,T,rank,minE,pairs,0);if(c<bc){bc=c;b=x;}}
    return {q:b,c:bc};
  };
  const used=new Set(),G=[];
  for(let i=0;i<k;i++){const g=makeGame(S,{ex:used});if(!g)break;g.forEach(id=>used.add(id));G.push(best3(g));}
  let better=true,guard=0;
  while(better&&guard++<40){
    better=false;
    for(let i=0;i<G.length;i++)for(let a=0;a<4;a++){
      for(let j=i+1;j<G.length;j++)for(let b=0;b<4;b++){
        const qi=G[i].q.slice(),qj=G[j].q.slice();[qi[a],qj[b]]=[qj[b],qi[a]];
        const ni=best3(qi),nj=best3(qj);
        if(ni.c+nj.c<G[i].c+G[j].c-1e-6){G[i]=ni;G[j]=nj;better=true;}
      }
      for(const id of av){
        if(used.has(id))continue;
        const qi=G[i].q.slice(),old=qi[a];qi[a]=id;const ni=best3(qi);
        if(ni.c<G[i].c-1e-6){G[i]=ni;used.delete(old);used.add(id);better=true;}
      }
    }
  }
  return G.map(g=>g.q);
}

const heldCourts=S=>Object.keys(S.hold||{}).map(Number).filter(c=>c<S.nC&&!S.courts[c]);

function refill(S){
  if(!started(S)||heldCourts(S).length)return;
  while(S.queue.length<S.qLen){const g=makeGame(S);if(!g)break;S.queue.push(g);}
}

function fillCourt(S,i,now){
  if(S.courts[i])return;
  const g=S.queue.length?S.queue.shift():makeGame(S);
  if(g){S.courts[i]={p:g,t:now};if(S.hold)delete S.hold[i];}
  refill(S);
}

// 빈 코트 여러 개 채우기: 미리 짜둔 다음 게임부터 넣고, 모자라면 한꺼번에 짠다
function fillMany(S,idx,now){
  idx=idx.filter(i=>i<S.nC&&!S.courts[i]);
  idx.forEach(i=>{if(S.queue.length)S.courts[i]={p:S.queue.shift(),t:now};});
  const rest=idx.filter(i=>!S.courts[i]);
  if(rest.length)makeBatch(S,rest.length).forEach((g,k)=>{S.courts[rest[k]]={p:g,t:now};});
  if(S.hold)idx.forEach(i=>{if(S.courts[i])delete S.hold[i];});
  refill(S);
}

// 첫 게임 짜기: 지금 와 있는 사람 전체를 놓고 빈 코트를 한꺼번에 짠다
function startGames(S,now){
  S.go=true;S.hold={};
  fillMany(S,S.courts.map((c,i)=>i),now);
}

function endCourt(S,i,now){
  const g=S.courts[i];if(!g)return;
  S.hist.push({p:g.p,c:i,t:g.t,e:now});
  g.p.forEach(id=>{if(S.present[id])S.present[id].wait=now;});
  S.courts[i]=null;
  S.hold=S.hold||{};
  // 방금 끝난 4명이 그대로 다시 붙게 되면, 이 코트는 비워 두고 다른 코트가 끝날 때 섞어서 짠다
  if(!S.queue.length&&S.courts.some(Boolean)){
    const n=makeGame(S);
    if(n&&n.every(id=>g.p.includes(id))){S.hold[i]=g.p.slice();return;}
  }
  fillMany(S,[i].concat(heldCourts(S)),now);
}

// 사람이 새로 오거나 쉬다 돌아왔을 때: 비워 둔 코트에 다른 사람을 섞을 수 있으면 채운다
function relHold(S,now){
  if(!S.hold)return;
  heldCourts(S).forEach(c=>{
    const n=S.queue.length?S.queue[0]:makeGame(S);
    if(!n)return;
    if(n.every(id=>S.hold[c].includes(id))&&S.courts.some(Boolean))return;
    fillMany(S,[c],now);
  });
  Object.keys(S.hold).forEach(c=>{if(S.courts[c]||c>=S.nC)delete S.hold[c];});
}

function checkIn(S,id,now){
  const T=stats(S);
  const on=Object.keys(S.present).filter(k=>S.present[k].on);
  const avg=on.length&&S.hist.length?on.reduce((s,k)=>s+((T.st[k]||{}).all||0),0)/on.length:0;
  S.present[id]={on:true,rest:false,off:Math.floor(avg),wait:now};
}

if(typeof module!=='undefined')module.exports={GV,AGE,YEAR,gv,gv0,ded,ageOf,isHigh,hiThr,pk,started,stats,makeGame,makeBatch,refill,fillCourt,fillMany,startGames,endCourt,relHold,checkIn,busyIds,eff,adjOf,available,heldCourts};
