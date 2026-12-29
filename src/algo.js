// 배드민턴 게임 자동 배정 알고리즘 (보드 페이지와 시뮬레이션이 함께 씀)
const GV={A:4,B:3,C:2,D:1};   // 급수 점수. 급수를 세분화하면 여기에 추가 (예: 'A+':4.5)
const HIGH=3;                  // 이 점수 이상이면 상위조 (나이로 깎인 만큼 기준도 같이 내려감)
// 나이 환산 기본값: from세부터 깎기 시작해 to세에 max급수까지, 그 뒤로는 더 깎지 않음
// (30세 C조 = 45세 A조 = 55세 A조. 설정에서 바꿀 수 있음)
const AGE={from:30,to:45,max:2};
const YEAR=new Date().getFullYear();
const ageOf=p=>{const y=p?+p.by:0;return y>1900&&y<=YEAR?YEAR-y:null;};
// 나이 때문에 깎는 급수 (출생연도가 없으면 0)
function ded(p,S){
  const a=ageOf(p);if(a==null)return 0;
  const t=Object.assign({},AGE,S&&S.age);
  if(a<=t.from)return 0;
  if(t.to<=t.from)return t.max;
  return Math.min(1,(a-t.from)/(t.to-t.from))*t.max;
}
// 세부 실력(B1, B2)이 있으면 같은 조 안에서 위·아래로 나눔: 1 은 +0.25, 2 는 −0.25, 없으면 그대로 (사장님: "세부실력은 1,2 정도만 해도 돼")
const gv0=p=>{const b=GV[p.grade]??2,m=/^[A-Z](\d)$/.exec(p.lv||'');return m?b+(m[1]==='1'?0.25:-0.25):b;};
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
// 운영진이 초심자와 쳐 주는 게임: 양 팀이 모두 [상위조(B조 이상) 운영진 + 초심급(D조)] 인 게임.
// 왜: 초심자도 잘 치는 사람과 쳐 볼 수 있어야 하는데, 그 부담은 일반 회원이 아니라 운영진이 진다.
//     그래도 게임은 팽팽해야 하므로 운영진 A조가 D조와 한 팀이면 상대 팀도 운영진 B조 이상 + D조로 맞춘다
//     (운영진 한 명에 D조 셋은 실력 차이가 커서 짜지 않는다).
// 이런 게임은 운영진 한 사람당 하루 SVC게임까지 수준 섞임 벌점 없이 짠다 (설정 S.svc, 0이면 안 함). 그 뒤로는 일반 회원과 같은 기준.
// P는 [팀1, 팀1, 팀2, 팀2] 순서. 돌려주는 값은 쳐 주는 운영진의 자리 번호
const SVC=1;
const FRESH=3*60000;   // 게임이 끝난 지 이만큼 안 된 사람은 '방금 친 사람'
const svcCap=S=>S&&S.svc!=null?Math.max(0,+S.svc||0):SVC;
// 초심급: D조, 또는 나이로 그만큼 내려간 사람 (상위조 기준에서 1.5급수 넘게 아래)
const isBeg=(p,S,thr)=>(GV[p.grade]??2)-ded(p,S)<thr-1.5-1e-9;
function svcIdx(P,S,thr){
  if(!svcCap(S)||P.length<4)return [];
  const sv=[];
  for(const [a,b] of [[0,1],[2,3]]){
    const ha=isHigh(P[a],S,thr),hb=isHigh(P[b],S,thr);
    if(ha===hb)return [];
    const h=ha?a:b;if(!P[h].staff||!isBeg(P[ha?b:a],S,thr))return [];
    sv.push(h);
  }
  // 두 팀 실력 합이 한 급수 넘게 벌어지면 쳐 주는 게임으로 보지 않는다 (A+D 대 B+D 까지)
  if(Math.abs(gv(P[0],S)+gv(P[1],S)-gv(P[2],S)-gv(P[3],S))>1+1e-9)return [];
  return sv;
}
// 게임을 짜기 시작했는지 (첫 게임 짜기를 눌렀거나, 이미 진행 중인 모임)
const started=S=>!!S.go||S.courts.some(Boolean)||S.hist.length>0;

// ── 여자 회원의 게임은 되도록 여복으로 ──
// 사장님(2026-12-28): "여자들은 혼복 보다는 당연히 여복을 좋아하겠지? 비율로 따진다면 여복 8 . 혼복 2 정도로.. 혼복을 좋아하지 않아.
//                     그렇기 때문에 여자들의 게임은 되도록이면 여복으로 짜줘."
// 하는 일 세 가지: ① 여자가 여복이 아닌 게임에 들어가면 큰 벌점(WT.fmix) ② 맨 앞사람이 여자면 줄 뒤쪽의 여자까지 불러와 여복을 짠다
//                ③ 지금 기다리는 여자가 넷이 안 되면 맨 앞이어도 잠깐 건너뛴다(치고 있는 여자들이 끝나면 여복이 된다). WT.hold 넘게 기다렸으면 혼복으로라도 넣는다.
// 여자가 세 명 이하로 온 날은 여복을 짤 수 없으므로 이 규칙이 꺼지고 예전처럼 혼복으로 돌린다.
const sx=p=>p&&p.gender==='F'?'F':'M';
// 설정 S.mix: 2 면 「혼복도 자주」(이 규칙 끔), 그 밖(없음·0·1)은 「여복 먼저」
const ffFirst=S=>!(S&&+S.mix===2);
// 이 사람이 지금 같은 성별 게임을 기다릴 사람인지: 그 성별이 넷 이상 와 있고, 아직 WT.hold 만큼 기다리지 않았다
function sameWait(S,T,id){
  const p=S.mem[id],r=S.present[id];if(!p||!r||!ffFirst(S)||!T.gOn)return false;
  const g=sx(p);if(g==='M'&&!WT.holdM)return false;
  return T.gOn[g]>=4&&!(T.ref-r.wait>WT.hold);
}
// 여복이 아닌 게임에 넣으면 벌점을 받는 여자인지
const ffWant=(S,T,id)=>!!S.mem[id]&&sx(S.mem[id])==='F'&&ffFirst(S)&&!!T.gOn&&T.gOn.F>=4&&!(S.present[id]&&T.ref-S.present[id].wait>WT.hold);

// ── 운영진이 적어 둔 규칙 (S.rules, 설정의 「규칙」 칸) ──
// k:'no' 두 사람(a·b)이 같은 게임에 들지 않게 · 'nopar' 같은 팀이 되지 않게 · 'nomix' 그 사람(a)은 남녀가 섞인 게임에 들지 않게
//   'with' 두 사람(a·b)을 오늘 n게임은 같은 팀으로 (부부·친구·처음 온 사람) — activePairs 가 채울 때까지 짝으로 내놓는다
const rulesOf=S=>Array.isArray(S.rules)?S.rules:[];
const noMix=(S,id)=>rulesOf(S).some(r=>r.k==='nomix'&&r.a===id);
// 이 네 사람(q: 앞 둘이 한 팀)이 규칙을 몇 개 어기는지
function breaks(q,S){
  const R=rulesOf(S);if(!R.length)return 0;
  const m=q.filter(id=>sx(S.mem[id])==='M').length,mixed=m>0&&m<4;let n=0;
  for(const r of R){
    if(r.k==='with')continue;          // 「같이 치기」는 막는 규칙이 아니다 (activePairs 가 짝으로 내놓는다)
    const ia=q.indexOf(r.a);if(ia<0)continue;
    if(r.k==='nomix'){if(mixed)n++;continue;}
    const ib=q.indexOf(r.b);if(ib<0)continue;
    if(r.k==='no'||(ia<2)===(ib<2))n++;
  }
  return n;
}

// 기록(끝난 게임 + 진행 중 + 대기열)으로 개인별 통계 계산
function stats(S){
  const st={},tog={},par={},last={},thr=hiThr(S);
  const add=(g,done)=>{
    const ps=g.p.map(id=>S.mem[id]).filter(Boolean);if(ps.length<4)return;
    const h=ps.filter(p=>isHigh(p,S,thr)).length,ty=h===4?'H':h===0?'L':'M';
    const m=ps.filter(p=>p.gender==='M').length,mixed=m===2&&ps[0].gender!==ps[1].gender;
    const sv=svcIdx(ps,S,thr);
    g.p.forEach((id,i)=>{
      const s=st[id]||(st[id]={done:0,all:0,H:0,M:0,L:0,X:0,V:0,W:0});
      s.all++;if(done)s.done++;s[ty]++;if(mixed)s.X++;
      // V: 운영진이 초심자와 쳐 준 횟수, W: 초심자가 그렇게 운영진과 쳐 본 횟수
      if(sv.length)sv.includes(i)?s.V++:s.W++;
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
  // 방금(FRESH 안에) 게임이 끝나 아직 쉬지 못한 사람. 기준 시각은 판에 적힌 가장 늦은 시각(마지막으로 끝나거나 시작하거나 온 때).
  // 그 뒤로 쉬었다 오거나 다시 출석한 사람은 기다리기 시작한 시각이 달라지므로 빠진다
  let ref=0;for(const id in S.present){const w=S.present[id].wait;if(w>ref)ref=w;}
  S.courts.forEach(g=>{if(g&&g.t>ref)ref=g.t;});
  const fresh=new Set();
  S.hist.slice(-16).forEach(g=>{if(ref-g.e<FRESH)g.p.forEach(id=>{const r=S.present[id];if(r&&r.wait===g.e)fresh.add(id);});});
  // 성별별로 지금 와 있는 사람 수(쉬는 사람 빼고, 치는 사람 포함): 넷 이상이면 그 성별끼리 게임을 짤 수 있는 날
  const gOn={M:0,F:0};for(const id in S.present){const r=S.present[id],p=S.mem[id];if(p&&r.on&&!r.rest)gOn[sx(p)]++;}
  return {st,tog,par,last,thr,fresh,gOn,ref};
}

function busyIds(S){
  const b=new Set();
  S.courts.forEach(g=>g&&g.p.forEach(id=>b.add(id)));
  S.queue.forEach(q=>q.forEach(id=>b.add(id)));
  return b;
}

function activePairs(S,T){
  const out=S.mode==='m'?S.pairs.filter(([a,b])=>(T.par[pk(a,b)]||0)<S.pairTarget):[];
  // 규칙 「같이 치기」: 둘 다 와 있고(쉬는 중 아님) 아직 n게임을 같은 팀으로 못 쳤으면 짝이다. 한 사람은 한 번에 한 짝만
  const here=id=>!!S.mem[id]&&!!S.present[id]&&S.present[id].on&&!S.present[id].rest,used=new Set();out.forEach(p=>p.forEach(id=>used.add(id)));
  rulesOf(S).forEach(r=>{
    if(r.k!=='with'||!here(r.a)||!here(r.b)||used.has(r.a)||used.has(r.b))return;
    if((T.par[pk(r.a,r.b)]||0)>=Math.max(1,+r.n||1))return;
    const p=[r.a,r.b];p.rule=true;out.push(p);used.add(r.a);used.add(r.b);
  });
  return out;
}

// 게임 하나에 매기는 벌점의 무게 (낮을수록 좋은 게임). 가짜 회원으로 여러 상황 × 30일을 돌려 보며 맞춘 값이다.
// 회원이 바라는 것 네 가지를 그대로 옮긴 것: 누구는 덜/더 치지 않게(eff·rank), 한쪽으로 기울지 않게(bal),
// 같은 사람과 자꾸 만나지 않게(tog·par·b2b), 소외되지 않게(rank 로 오래 기다린 사람부터, odd 로 남3·여1 같은 게임 피하기)
const WT={
  eff:16,                          // 남보다 한 게임 더 친 사람을 넣을 때 (한 게임당)
  rank:[50,30,20,12,8,4,2,1,0,0],  // 기다린 순서대로 주는 우선점. 앞사람을 건너뛸수록 손해가 크다
  bal:14,                          // 두 팀 실력 차이(급수)의 제곱에 곱한다: 1급수 14, 1.5급수 32, 2급수 56
  sig:3,                           // 양 팀 구성이 다를 때 (A+C 대 B+B)
  spr:16,                          // 한 게임 안 실력 폭이 1급수를 넘는 만큼의 제곱에 곱한다: 폭 2급수 16, 3급수 64
  svw:4,                           // 그 게임의 초심자가 이미 운영진과 쳐 본 횟수마다
  tog:8,                           // 오늘 같은 게임에서 만난 횟수의 제곱에 곱한다: 1번 8, 2번 32, 3번 72
  par:25,                          // 같은 파트너와 또 한 팀
  b2b:16,                          // 바로 앞 게임에서 같이 친 사람과 또
  // 혼복: 그 사람이 오늘 친 혼복 수(0,1,2,3번 이상)에 따라. 남복·여복이 먼저지만, 혼복을 아주 막으면
  // 남3·여1 게임과 겹침이 늘어난다(모의시험). 여자가 받는 벌점은 아래 fmix 가 따로 더해진다
  mix:[4,8,13,18],
  fmix:110,                        // 여복을 짤 수 있는 날, 여자가 여복이 아닌 게임(혼복·남3여1)에 들어갈 때 (한 사람당)
  hold:15*60000,                   // 여복을 기다리게 두는 가장 긴 시간. 이보다 오래 기다린 여자는 혼복으로라도 넣는다
  holdM:1,                         // 남자도 기다리는 남자가 넷이 안 되면 맨 앞에서 건너뛴다(여자를 혼복으로 끌고 가지 않게)
  fpool:7,                         // 맨 앞사람과 같은 성별을 줄 뒤에서 불러와 고를 수 있게 하는 수(맨 앞사람 포함)
  withw:300,                       // 규칙 「같이 치기」의 두 사람을 떼어 놓는 게임 (한 사람만 넣거나 상대 팀으로 넣을 때)
  away:5*60000,                    // 「잠시 비움」은 이만큼 지나면 저절로 돌아온다 (기다리던 순서 그대로)
  ban:1000,                        // 운영진이 적어 둔 규칙을 어기는 게임 (규칙 하나당). 다른 길이 하나라도 있으면 짜이지 않는다
  odd:170,                         // 남3·여1(여3·남1), 남남 대 여여 — 다른 길이 없을 때만
  rest:40,                         // 방금 게임이 끝난 사람을 쉬지 않고 바로 또 넣을 때 (한 사람당). 기다리던 사람이 먼저다.
                                   // 더 키우면 같이 끝난 사람끼리만 다시 묶여 겹침이 늘어난다(모의시험: 0→40 에서 5분 넘게 기다린 사람을 건너뛴 횟수 12.8→5.7, 겹침 33→34%)
  res:6                            // 다음 게임을 미리 짤 때 묶지 않고 남겨 두는 대기자 수
};
const mixOf=S=>WT.mix;

function cost(q,S,T,rank,minE,pairs,noise){
  const P=q.map(id=>S.mem[id]),z={done:0,all:0,H:0,M:0,L:0,X:0,V:0,W:0};
  const s=q.map(id=>T.st[id]||z),G=P.map(p=>gv(p,S));
  let c=0;
  // 0) 운영진이 초심자와 쳐 주는 게임인지 (양 팀 모두 상위조 운영진 + 초심자)
  const sv=svcIdx(P,S,T.thr);
  // 1) 공평성: 적게 친 사람, 오래 기다린 사람 우선
  const RK=WT.rank,last=RK.length-1;
  q.forEach(id=>{const r=rank[id];c+=(eff(S,T,id)-minE)*WT.eff-RK[r==null||r>last?last:r];if(T.fresh&&T.fresh.has(id))c+=WT.rest;});
  // 2) 실력 균형: 팀 합 차이(벌어질수록 훨씬 크게), 같은 조합(AC vs AC) 선호 — 나이를 반영한 환산 점수로 본다
  const d=Math.abs(G[0]+G[1]-G[2]-G[3]);
  c+=d*d*WT.bal;
  const sig=(a,b)=>[Math.round(a),Math.round(b)].sort().join('|');
  if(sig(G[0],G[1])!==sig(G[2],G[3]))c+=WT.sig;
  // 3) 급수에 맞춰: 네 사람의 실력이 한 급수 안에 모일수록 좋다. 벌어질수록 훨씬 크게 (A조와 D조가 한 게임이면 3급수)
  //    예외는 운영진이 초심자와 쳐 주는 게임: 오늘 몫(하루 한 게임쯤)이 남은 운영진이면 이 벌점이 없다.
  //    몫을 넘긴 운영진은 일반 회원과 같은 기준 (그 뒤를 더 크게 매기면 한쪽으로 기운 게임이 대신 짜인다 — 모의시험에서 확인)
  const over=sv.filter(i=>(s[i].V||0)>=svcCap(S)).length;
  c+=WT.spr*Math.max(0,Math.max(...G)-Math.min(...G)-1)**2*(sv.length?over/sv.length:1);
  // 같이 치는 초심자: 아직 운영진과 못 쳐 본 사람부터 돌아가게
  if(sv.length)s.forEach((x,i)=>{if(!sv.includes(i))c+=(x.W||0)*WT.svw;});
  // 4) 성별: 남복/여복 우선. 혼복은 칠수록 조금씩 덜. 남3·여1 이나 남남 대 여여는 다른 길이 없을 때만
  const m=P.filter(p=>p.gender==='M').length;
  if(m===2){
    if(P[0].gender!==P[1].gender){const mx=mixOf(S);s.forEach(x=>{c+=mx[Math.min(x.X||0,mx.length-1)];});}
    else c+=WT.odd;
  }else if(m===1||m===3)c+=WT.odd;
  //    여자 회원은 여복이 먼저: 여복이 아닌 게임에 들어가는 여자마다 벌점 (여복을 짤 수 없는 날·오래 기다린 사람은 빼고)
  //    (규칙 「같이 치기」의 두 사람이 한 팀으로 든 게임은 빼고 — 부부가 같이 치려면 혼복이어야 한다)
  const tog2=pairs.some(p=>{if(!p.rule)return false;const ia=q.indexOf(p[0]),ib=q.indexOf(p[1]);return ia>=0&&ib>=0&&(ia<2)===(ib<2);});
  if(m>0&&m<4&&!tog2)q.forEach(id=>{if(ffWant(S,T,id))c+=WT.fmix;});
  //    운영진이 적어 둔 규칙(누구와 누구는 같이 안 치게, 누구는 혼복 제외)
  c+=breaks(q,S)*WT.ban;
  // 5) 같은 사람과 겹치지 않게: 오늘 만난 횟수가 많을수록, 같은 파트너일수록, 바로 앞 게임에서 만났을수록
  const fixed=new Set(pairs.map(([a,b])=>pk(a,b)));
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
    const k=pk(q[i],q[j]),same=(i<2)===(j<2);
    if(same&&fixed.has(k))continue;
    const t=T.tog[k]||0;c+=t*t*WT.tog;
    if(same)c+=(T.par[k]||0)*WT.par;
    if(T.last[q[i]]&&T.last[q[i]].includes(q[j]))c+=WT.b2b;
  }
  // 6) 운영진은 약한 회원과 파트너
  [[0,1],[1,0],[2,3],[3,2]].forEach(([a,b])=>{
    if(P[a].staff&&!P[b].staff)c+=Math.max(0,G[b]-1)*2;
  });
  // 7) 시합모드: 지정 파트너는 함께, 따로 치지 않게
  pairs.forEach(p=>{
    const [a,b]=p,ia=q.indexOf(a),ib=q.indexOf(b);
    const w=p.rule?WT.withw:40;
    if((ia<0)!==(ib<0))c+=w;
    else if(ia>=0&&(ia<2)!==(ib<2))c+=w;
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
  // 순서: 방금 게임이 끝난 네 사람은 맨 뒤(기다리던 사람이 먼저), 그다음 적게 친 사람, 오래 기다린 사람
  const b=busyIds(S),fr=id=>T.fresh&&T.fresh.has(id)?1:0;
  return Object.keys(S.present).filter(id=>{
    const r=S.present[id];return r.on&&!r.rest&&!b.has(id)&&S.mem[id]&&!(ex&&ex.has(id));
  }).sort((a,b)=>fr(a)-fr(b)||eff(S,T,a)-eff(S,T,b)||S.present[a].wait-S.present[b].wait);
}

// 게임 하나 짜기. 기다린 순서 맨 앞사람은 반드시 넣고(아무도 계속 밀리지 않게), 나머지 셋은 그 뒤 아홉 명 중에서
// 급수·성별·겹침이 가장 잘 맞는 사람으로 고른다. 돌려주는 값은 [팀1, 팀1, 팀2, 팀2], 맨 앞사람이 0번 자리
function makeGame(S,opt={}){
  const T=stats(S);let av=available(S,T,opt.ex);
  // 「혼복 제외」로 적어 둔 사람: 지금 기다리는 같은 성별이 넷이 안 되면 이번 게임에서는 뺀다 (혼복으로는 넣지 않는다)
  if(rulesOf(S).length){const n0={M:0,F:0};av.forEach(id=>n0[sx(S.mem[id])]++);av=av.filter(id=>!(noMix(S,id)&&n0[sx(S.mem[id])]<4));}
  if(av.length<4)return null;
  const pairs=activePairs(S,T);
  let pool=av.slice(0,10);
  pairs.forEach(([a,b])=>{
    if(pool.includes(a)&&!pool.includes(b)&&av.includes(b))pool.push(b);
    if(pool.includes(b)&&!pool.includes(a)&&av.includes(a))pool.push(a);
  });
  const rank={};av.forEach((id,i)=>rank[id]=i);
  const minE=eff(S,T,av[0]);
  // 시합모드: 지정 파트너가 아직 코트에 있는 사람은 맨 앞이어도 파트너를 기다린다
  const mate=id=>{const p=pairs.find(x=>x.includes(id));return p?(p[0]===id?p[1]:p[0]):null;};
  const free=id=>{const b=mate(id);return !b||av.includes(b);};
  // 같은 성별 게임을 기다릴 사람: 지금 기다리는 같은 성별이 넷이 안 되면(나머지는 치는 중) 맨 앞이어도 건너뛴다
  const nAv={M:0,F:0};av.forEach(id=>nAv[sx(S.mem[id])]++);
  const ruleMate=id=>pairs.some(p=>p.rule&&p.includes(id));     // 「같이 치기」 짝이 남은 사람은 여복을 기다리지 않는다
  const held=id=>nAv[sx(S.mem[id])]<4&&sameWait(S,T,id)&&!ruleMate(id);
  let head=pool.find(id=>free(id)&&!held(id));
  if(head==null){
    // 기다리는 사람이 모두 그런 사람뿐: 다음 게임을 미리 짜는 것이면 짜지 않고 둔다(코트가 끝나면 사람이 늘어 여복·남복이 된다).
    // 빈 코트를 채워야 할 때는 코트를 비워 두지 않고 지금 사람으로 짠다
    if(opt.soft&&pool.some(held))return null;
    head=pool.find(free)||pool[0];
  }
  // 맨 앞사람과 같은 성별이 앞 열 명 안에 적으면 줄 뒤쪽에서 불러와 고를 수 있게 한다
  if(ffFirst(S)||noMix(S,head)){const g=sx(S.mem[head]);let k=pool.filter(id=>sx(S.mem[id])===g).length;
    for(const id of av){if(k>=WT.fpool)break;if(!pool.includes(id)&&sx(S.mem[id])===g){pool.push(id);k++;}}}
  const rest=pool.filter(id=>id!==head),n=rest.length;
  let best=null,bc=Infinity;
  for(let b=0;b<n;b++)for(let c=b+1;c<n;c++)for(let d=c+1;d<n;d++){
    const B=rest[b],C=rest[c],D=rest[d];
    for(const q of [[head,B,C,D],[head,C,B,D],[head,D,B,C]]){
      const k=cost(q,S,T,rank,minE,pairs,opt.noise||0);
      if(k<bc){bc=k;best=q;}
    }
  }
  // 미리 짜는 다음 게임에는, 여복(남복)을 기다릴 사람을 혼복·남3여1 로 묶어 두지 않는다
  if(opt.soft&&best&&!best.some(ruleMate)){const g0=sx(S.mem[best[0]]);if(best.some(id=>sx(S.mem[id])!==g0)&&best.some(held))return null;}
  // 규칙을 어기는 게임밖에 못 골랐으면(맨 앞사람이 규칙에 걸린 사람): 그 사람을 빼고 한 번 더 짠다.
  // 그래도 못 짜면 미리 짜는 다음 게임은 비워 두고, 빈 코트를 채울 때만 어쩔 수 없이 그대로 낸다(운영진이 이름을 눌러 바꿀 수 있다)
  if(best&&breaks(best,S)){
    const R=rulesOf(S),hit=best.find(id=>R.some(r=>(r.a===id||r.b===id)&&breaks(best.filter(x=>x!==id).concat('?'),S)<breaks(best,S)));
    const again=hit&&(opt.dep||0)<3?makeGame(S,Object.assign({},opt,{ex:new Set([...(opt.ex||[]),hit]),dep:(opt.dep||0)+1})):null;
    if(again)return again;
    if(opt.soft)return null;
  }
  return best;
}

// 여러 코트를 한꺼번에 짜기. 한 게임씩 제일 좋은 4명을 먼저 뽑으면 마지막 코트에 안 맞는 사람끼리 남으므로,
// 일단 순서대로 뽑은 뒤 게임끼리·대기자와 사람을 바꿔 보며 전체가 더 좋아지는 쪽으로 고친다
function makeBatch(S,k){
  const T=stats(S),av=available(S,T);
  k=Math.min(k,Math.floor(av.length/4));if(k<1)return [];
  // k게임을 한꺼번에 짤 때는 앞에서 4k−3번째까지를 똑같이 맨 앞으로 본다: 먼저 온(오래 기다린) 사람은 이번에 치고,
  // 끝의 서너 자리만 그 뒤 사람들 중 잘 맞는 사람으로 고른다
  const pairs=activePairs(S,T),rank={};av.forEach((id,i)=>rank[id]=Math.max(0,i-(4*k-4)));
  const minE=eff(S,T,av[0]);
  const best3=q=>{
    const [A,B,C,D]=q;let b=null,bc=Infinity;
    for(const x of [[A,B,C,D],[A,C,B,D],[A,D,B,C]]){const c=cost(x,S,T,rank,minE,pairs,0);if(c<bc){bc=c;b=x;}}
    return {q:b,c:bc};
  };
  const used=new Set(),keep=new Set(),G=[];
  for(let i=0;i<k;i++){const g=makeGame(S,{ex:used});if(!g)break;g.forEach(id=>used.add(id));keep.add(g[0]);G.push(best3(g));}
  let better=true,guard=0;
  while(better&&guard++<40){
    better=false;
    for(let i=0;i<G.length;i++)for(let a=0;a<4;a++){
      for(let j=i+1;j<G.length;j++)for(let b=0;b<4;b++){
        const qi=G[i].q.slice(),qj=G[j].q.slice();[qi[a],qj[b]]=[qj[b],qi[a]];
        const ni=best3(qi),nj=best3(qj);
        if(ni.c+nj.c<G[i].c+G[j].c-1e-6){G[i]=ni;G[j]=nj;better=true;}
      }
      // 두 명씩 맞바꾸기 (한 명씩 바꿔서는 못 가는 조합: 운영진 둘이 하위조를 한 명씩 맡는 게임 등)
      for(let j=i+1;j<G.length;j++)for(let a2=a+1;a2<4;a2++)for(let b=0;b<4;b++)for(let b2=b+1;b2<4;b2++){
        const qi=G[i].q.slice(),qj=G[j].q.slice();[qi[a],qj[b]]=[qj[b],qi[a]];[qi[a2],qj[b2]]=[qj[b2],qi[a2]];
        const ni=best3(qi),nj=best3(qj);
        if(ni.c+nj.c<G[i].c+G[j].c-1e-6){G[i]=ni;G[j]=nj;better=true;}
      }
      // 뽑히지 않은 대기자와 바꾸기 (맨 앞에서 뽑힌 사람은 빼지 않는다)
      for(const id of av){
        if(used.has(id))continue;
        const qi=G[i].q.slice(),old=qi[a];if(keep.has(old))continue;
        qi[a]=id;const ni=best3(qi);
        if(ni.c<G[i].c-1e-6){G[i]=ni;used.delete(old);used.add(id);better=true;}
      }
    }
  }
  return G.map(g=>g.q);
}

const heldCourts=S=>Object.keys(S.hold||{}).map(Number).filter(c=>c<S.nC&&!S.courts[c]);

// 미리 짜 두는 다음 게임 수: 설정값(qLen)까지. 다만 기다리는 사람 중 WT.res 명은 묶지 않고 남겨 둔다.
// 왜: 대기자를 미리 다 묶어 두면, 코트가 끝났을 때 새 게임을 짤 사람이 방금 끝난 4명뿐이라 같은 사람끼리 또 붙는다
//     (26명·4코트에서 미리 2게임을 짜 두면 만남의 절반이 겹침 — 모의시험에서 확인)
function qGoal(S){
  const w=available(S,stats(S)).length+S.queue.length*4;
  // 운영진이 설정에서 3게임 이상을 골랐으면 그만큼 보여 주는 것이 먼저다: 남겨 두는 사람을 2명으로 줄인다
  //  (2026-12-29 사장님: "설정에서 대기 3게임까지 보이게 했는데 여전히 2게임 대기까지만 보여" — 30명·4코트면 기다리는 14명에서 6명을 남겨 2게임뿐이었다)
  const res=(+S.qLen||0)>=3?2:WT.res;
  return Math.max(0,Math.min(+S.qLen||0,Math.floor((w-res)/4)));
}

function refill(S){
  if(S.hold&&!S.courts.some(Boolean))S.hold={};
  if(!started(S)||heldCourts(S).length)return;
  const goal=qGoal(S);
  while(S.queue.length<goal){const g=makeGame(S,{soft:true});if(!g)break;S.queue.push(g);}
}

function fillCourt(S,i,now){
  if(i>=S.nC||S.courts[i])return;
  const g=S.queue.length?S.queue.shift():makeGame(S);
  if(g){S.courts[i]={p:g,t:now};if(S.hold)delete S.hold[i];}
  refill(S);
}

// 빈 코트 여러 개 채우기: 미리 짜둔 다음 게임부터 넣고, 모자라면 한꺼번에 짠다
function fillMany(S,idx,now){
  relAway(S,now);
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

// 같은 게임에서 방금 나온 사람이 셋 이상 다시 모이는지
const sameAgain=(n,p)=>!!n&&n.filter(id=>p.includes(id)).length>=3;

function endCourt(S,i,now){
  relAway(S,now);
  const g=S.courts[i];if(!g)return;
  S.hist.push({p:g.p,c:i,t:g.t,e:now});
  g.p.forEach(id=>{if(S.present[id])S.present[id].wait=now;});
  S.courts[i]=null;
  S.hold=S.hold||{};
  // 코트 수를 줄인 뒤 남아 있던 게임: 끝나면 그 코트는 닫는다. 그 네 사람이 나왔으니 비워 두었던 코트가 있으면 이제 섞어서 채운다
  if(i>=S.nC){fillMany(S,heldCourts(S),now);return;}
  // 방금 끝난 4명 중 셋 이상이 그대로 다시 붙게 되면(기다리는 사람이 거의 없을 때),
  // 이 코트는 잠깐 비워 두고 다른 코트가 끝날 때 두 코트 사람을 섞어서 짠다
  if(!S.queue.length&&S.courts.some(Boolean)){
    if(sameAgain(makeGame(S),g.p)){S.hold[i]=g.p.slice();return;}
  }
  fillMany(S,[i].concat(heldCourts(S)),now);
}

// 사람이 새로 오거나 쉬다 돌아왔을 때: 비워 둔 코트에 다른 사람을 섞을 수 있으면 채운다
function relHold(S,now){
  if(!S.hold)return;
  heldCourts(S).forEach(c=>{
    const n=S.queue.length?S.queue[0]:makeGame(S);
    if(!n)return;
    if(sameAgain(n,S.hold[c])&&S.courts.some(Boolean))return;
    fillMany(S,[c],now);
  });
  Object.keys(S.hold).forEach(c=>{if(S.courts[c]||c>=S.nC)delete S.hold[c];});
}

// 코트에서 치던 사람이 빠질 때(쉬기·귀가) 그 자리에 넣을 사람: 기다리는 사람 중 그 게임에 가장 잘 맞는 사람
function pickSub(S,ci,seat){
  const g=S.courts[ci];if(!g)return null;
  const T=stats(S),av=available(S,T);if(!av.length)return null;
  const rank={};av.forEach((id,i)=>rank[id]=i);
  const minE=eff(S,T,av[0]),pairs=activePairs(S,T);
  let best=null,bc=Infinity;
  // 규칙을 어기게 되는 사람은 대신 넣지 않는다 (넣을 사람이 없으면 그 게임을 푼다)
  av.slice(0,10).forEach(id=>{const q=g.p.slice();q[seat]=id;if(breaks(q,S))return;const c=cost(q,S,T,rank,minE,pairs,0);if(c<bc){bc=c;best=id;}});
  return best;
}
// 치던 사람을 코트에서 뺀다. 바꿔 넣을 사람이 없으면 그 게임을 풀고(기록에 남기지 않음) 나머지 셋을 대기로 돌린 뒤,
// 다른 코트가 끝날 때 섞어서 다시 짜도록 그 코트를 비워 둔다. 돌려주는 값: 빠졌으면 true
function subOut(S,id,now){
  const ci=S.courts.findIndex(g=>g&&g.p.includes(id));if(ci<0)return false;
  const g=S.courts[ci],seat=g.p.indexOf(id);
  let sub=pickSub(S,ci,seat);
  // 기다리는 사람이 모두 다음 게임에 묶여 있으면 맨 뒤 게임을 풀어 거기서 고른다
  if(!sub&&S.queue.length){S.queue.pop();sub=pickSub(S,ci,seat);}
  // 시작 시각은 그대로 둔다: 같은 순간에 다른 운영진이 누른 그 게임의 「게임 종료」가 그대로 듣고, 시계도 0분으로 돌아가지 않는다
  if(sub){g.p[seat]=sub;return true;}
  S.courts[ci]=null;S.hold=S.hold||{};if(ci<S.nC)S.hold[ci]=g.p.filter(x=>x!==id);
  return true;
}

// 다음 게임 하나를 다시 짜기 (noise 를 주면 조금 다른 조합이 나온다)
// noise 가 있으면 운영진이 「다시 짜기」를 누른 것이라 반드시 한 게임을 내놓고, 없으면(사람이 빠져서 다시 짜는 것) 미리 짜는 규칙대로 한다
function replaceQueue(S,gi,noise){
  S.queue.splice(gi,1);const g=makeGame(S,noise?{noise}:{soft:true});if(g)S.queue.splice(gi,0,g);refill(S);
}
function dropFromQueue(S,id){const gi=S.queue.findIndex(q=>q.includes(id));if(gi>=0)replaceQueue(S,gi,0);}
// 자리를 비웠다 돌아온 사람은 그동안 못 친 게임을 한꺼번에 몰아 치지 않게, 지금 평균에 맞춰 준다
function catchUp(S,id){
  const r=S.present[id];if(!r)return;
  const T=stats(S),on=Object.keys(S.present).filter(k=>S.present[k].on&&k!==id);
  if(!on.length||!S.hist.length)return;
  const all=k=>(T.st[k]||{}).all||0,avg=on.reduce((s,k)=>s+all(k)+(S.present[k].off||0),0)/on.length;
  r.off=Math.max(r.off||0,Math.floor(avg)-all(id));
}
// 출석 (퇴장했다 다시 온 사람 포함)
function doIn(S,id,now){
  relAway(S,now);
  const r=S.present[id];
  if(r){r.on=true;r.rest=false;r.wait=now;catchUp(S,id);}else checkIn(S,id,now);
  relHold(S,now);refill(S);
}
// 오늘 귀가: 치는 중이면 다른 사람으로 바꾸고, 다음 게임에 들어 있었으면 그 게임을 다시 짠다
function setOut(S,id,now){
  relAway(S,now);
  const r=S.present[id];if(!r||!r.on)return;
  subOut(S,id,now);r.on=false;if(r.away!==undefined)delete r.away;dropFromQueue(S,id);
  relHold(S,now);refill(S);
}
// 잠시 쉬기 / 다시 들어가기
function setRest(S,id,v,now){
  relAway(S,now);
  const r=S.present[id];if(!r||!r.on)return;
  if(v){if(r.rest){if(r.away!==undefined)delete r.away;return;}subOut(S,id,now);r.rest=true;dropFromQueue(S,id);}
  else{if(!r.rest)return;r.rest=false;
    // 잠시 비웠던 사람은 기다리던 순서 그대로 돌아온다. 쉬었던 사람은 지금부터 다시 기다린다
    if(r.away!==undefined)delete r.away;else{r.wait=now;catchUp(S,id);}}
  relHold(S,now);refill(S);
}
// 잠시 비움(화장실·통화): 게임에서 빼고 다른 사람을 넣는다. WT.away 가 지나면 저절로 돌아오고, 기다리던 순서는 그대로다
function setAway(S,id,now){
  relAway(S,now);
  const r=S.present[id];if(!r||!r.on||r.rest)return;
  subOut(S,id,now);r.rest=true;r.away=now;dropFromQueue(S,id);
  relHold(S,now);refill(S);
}
// 잠시 비운 지 WT.away 가 지난 사람을 돌려놓는다 (판을 바꾸는 동작마다 먼저 부른다)
function relAway(S,now){
  let n=0;
  Object.keys(S.present||{}).forEach(id=>{const r=S.present[id];
    if(r&&r.away!==undefined&&(!r.on||!r.rest||now-r.away>=WT.away)){if(r.on&&r.rest){r.rest=false;n++;}delete r.away;}});
  return n;
}
// 어느 게임의 몇 번째 자리에 있는지. key 는 그 게임을 알아보는 값 (코트: 코트 번호와 시작 시각, 다음 게임: 네 사람)
const qkey=q=>q.slice().sort().join(',');
function findSeat(S,id){
  for(let g=0;g<S.courts.length;g++){const c=S.courts[g];if(c){const i=c.p.indexOf(id);if(i>=0)return {w:'c',g,i,key:'c'+g+':'+c.t,p:c.p};}}
  for(let g=0;g<S.queue.length;g++){const i=S.queue[g].indexOf(id);if(i>=0)return {w:'q',g,i,key:'q'+qkey(S.queue[g]),p:S.queue[g]};}
  return null;
}
// 자리 바꾸기. a = {id,key,i}: 게임 속 사람, b = {id,key,i} 또는 기다리는 사람 {id}.
// 누른 뒤에 판이 바뀌었으면(그 사람이 이미 그 자리에 없으면) 아무것도 하지 않는다 — 여러 기기가 같이 눌러도 엉뚱한 사람이 바뀌지 않게
function swapSeats(S,a,b){
  const sa=findSeat(S,a.id);if(!sa||sa.key!==a.key||sa.i!==a.i)return false;
  if(b.key==null){
    const r=S.present[b.id];
    if(!r||!r.on||r.rest||!S.mem[b.id]||findSeat(S,b.id))return false;
    sa.p[sa.i]=b.id;return true;
  }
  const sb=findSeat(S,b.id);if(!sb||sb.key!==b.key||sb.i!==b.i)return false;
  sa.p[sa.i]=b.id;sb.p[sb.i]=a.id;return true;
}

function checkIn(S,id,now){
  const T=stats(S);
  const on=Object.keys(S.present).filter(k=>S.present[k].on);
  const avg=on.length&&S.hist.length?on.reduce((s,k)=>s+((T.st[k]||{}).all||0),0)/on.length:0;
  S.present[id]={on:true,rest:false,off:Math.floor(avg),wait:now};
}

if(typeof module!=='undefined')module.exports={GV,AGE,YEAR,SVC,WT,mixOf,rulesOf,noMix,breaks,sx,ffFirst,ffWant,sameWait,pickSub,subOut,replaceQueue,dropFromQueue,catchUp,doIn,setOut,setRest,setAway,relAway,activePairs,qkey,findSeat,swapSeats,svcCap,svcIdx,isBeg,cost,gv,gv0,ded,ageOf,isHigh,hiThr,pk,started,stats,makeGame,makeBatch,qGoal,refill,fillCourt,fillMany,startGames,endCourt,relHold,checkIn,busyIds,eff,adjOf,available,heldCourts};
