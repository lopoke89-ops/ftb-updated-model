/* Calculator, Results and Players tabs (owner request 2026-12-05). Research display only: no picks, no recording.
   Results and Players read the local server's read-only /api/research/ views; the public static site has no server. */
(function(){
  'use strict';
  const h=React.createElement,{useState,useEffect,useMemo}=React;
  const panel={background:'#0d1120',border:'1px solid #161f35',borderRadius:11,padding:14,marginBottom:12};
  const muted={color:'#94a3b8',fontSize:12,lineHeight:1.5,fontFamily:'Barlow,sans-serif'};
  const good='#4ade80',bad='#f87171';
  const pct=v=>Number.isFinite(v)?`${(v*100).toFixed(1)}%`:'—';
  const num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
  const signed=(v,d=2)=>Number.isFinite(v)?`${v>=0?'+':''}${v.toFixed(d)}`:'—';
  const amToDec=a=>{a=Number(a);if(!Number.isFinite(a)||a===0||(a>-100&&a<100))return NaN;return a>0?1+a/100:1+100/-a;};
  const decToAm=d=>!Number.isFinite(d)||d<=1?NaN:d>=2?(d-1)*100:-100/(d-1);
  const amText=a=>Number.isFinite(a)?(a>0?`+${a.toFixed(0)}`:a.toFixed(0)):'—';
  const input=(value,onChange,props={})=>h('input',{value,onChange:e=>onChange(e.target.value),style:{width:props.width||90,background:'#0f1320',color:'#e2e8f0',border:'1px solid #26334b',borderRadius:6,padding:'5px 7px'},...props});
  const btn=(label,onClick,props={})=>h('button',{type:'button',onClick,style:{background:'#1d4ed8',color:'#fff',border:0,borderRadius:7,padding:'5px 11px',marginRight:6},...props},label);
  const note=t=>h('p',{style:muted},t);
  const row=(label,value,color)=>h('div',{style:{display:'flex',justifyContent:'space-between',gap:12,padding:'4px 0',borderBottom:'1px solid #161f35'}},h('span',{style:{color:'#94a3b8'}},label),h('strong',{style:{color:color||'#e2e8f0'}},value));
  function useJson(url){
    const [s,setS]=useState({loading:true});
    useEffect(()=>{if(!url){setS({loading:false});return;}let live=true;setS({loading:true});
      fetch(url,{cache:'no-store'}).then(r=>r.json().then(b=>({ok:r.ok,b}))).then(({ok,b})=>{if(live)setS(ok?{data:b}:{error:b.error||'Unavailable'});})
        .catch(()=>{if(live)setS({error:'Local research server not reachable. Results and Players work in the local app (START_FTB_SCOUT.cmd), not the public site.'});});
      return()=>{live=false;};},[url]);
    return s;
  }

  /* ---------- Calculator ---------- */
  function binom(n,k){let r=1;for(let i=1;i<=k;i++)r=r*(n-k+i)/i;return r;}
  function entryReturn(p,n,pays){let e=0;for(let k=0;k<=n;k++)e+=binom(n,k)*p**k*(1-p)**(n-k)*(pays[k]||0);return e;}
  function breakEven(n,pays){
    if(entryReturn(1,n,pays)<1)return NaN;let lo=0,hi=1;
    for(let i=0;i<80;i++){const m=(lo+hi)/2;if(entryReturn(m,n,pays)>=1)hi=m;else lo=m;}
    return hi;
  }
  function CalculatorPanel(){
    const [legs,setLegs]=useState(['-110','-110']),[stake,setStake]=useState('10'),[chances,setChances]=useState(['','']);
    const [over,setOver]=useState('-120'),[under,setUnder]=useState('-102');
    const [n,setN]=useState('2'),[pays,setPays]=useState({2:'3'}),[myP,setMyP]=useState('');
    const decs=legs.map(amToDec),valid=decs.every(Number.isFinite)&&decs.length>0,combined=valid?decs.reduce((a,b)=>a*b,1):NaN;
    const st=Number(stake),payout=combined*st;
    const ps=chances.map(c=>c===''?NaN:Number(c)/100),allP=ps.length===legs.length&&ps.every(p=>Number.isFinite(p)&&p>0&&p<1);
    const pJoint=allP?ps.reduce((a,b)=>a*b,1):NaN,ev=allP&&valid?pJoint*payout-st:NaN;
    const io=1/amToDec(over),iu=1/amToDec(under),vig=io+iu-1,fo=io/(io+iu),fu=iu/(io+iu);
    const N=Math.max(1,Math.min(10,parseInt(n,10)||1)),payArr=Array.from({length:N+1},(_,k)=>Number(pays[k])||0);
    const be=breakEven(N,payArr),mp=Number(myP)/100,er=Number.isFinite(mp)&&mp>0&&mp<1?entryReturn(mp,N,payArr):NaN;
    const setLeg=(i,v)=>setLegs(legs.map((x,j)=>j===i?v:x)),setCh=(i,v)=>setChances(chances.map((x,j)=>j===i?v:x));
    return h('section',{className:'ev-panel'},h('h2',null,'Calculator'),
      note('Plain odds math. Leg chances you type are your own estimates; the combined numbers assume the legs are independent, which same-game legs often are not. Nothing here is a pick or a proven edge.'),
      h('section',{style:panel},h('h3',null,'Parlay or single'),
        legs.map((l,i)=>h('div',{key:i,style:{display:'flex',gap:8,alignItems:'center',margin:'6px 0',flexWrap:'wrap'}},
          h('span',{style:{width:48,color:'#94a3b8'}},`Leg ${i+1}`),input(l,v=>setLeg(i,v),{'aria-label':`Leg ${i+1} American odds`}),
          h('span',{style:muted},`implied ${pct(1/amToDec(l))}`),input(chances[i]||'',v=>setCh(i,v),{placeholder:'your %',width:70,'aria-label':`Leg ${i+1} your chance`}),
          legs.length>1&&btn('Remove',()=>{setLegs(legs.filter((_,j)=>j!==i));setChances(chances.filter((_,j)=>j!==i));},{style:{background:'#26334b',color:'#e2e8f0',border:0,borderRadius:7,padding:'4px 9px'}}))),
        h('div',{style:{margin:'8px 0'}},btn('Add leg',()=>{setLegs([...legs,'-110']);setChances([...chances,'']);}),h('label',{style:{marginLeft:10}},'Stake $ ',input(stake,setStake,{width:70}))),
        row('Combined odds',valid?`${amText(decToAm(combined))} (decimal ${num(combined,3)})`:'Enter American odds like -110 or +150'),
        row('Payout / profit',valid&&Number.isFinite(st)?`$${num(payout)} / $${num(payout-st)}`:'—'),
        row('Chance needed to break even',valid?pct(1/combined):'—'),
        allP&&row('Your combined chance',pct(pJoint)),
        allP&&row('Expected profit at your chances',`$${signed(ev)}`,ev>=0?good:bad)),
      h('section',{style:panel},h('h3',null,'Fair price (remove the book’s cut)'),
        h('div',{style:{display:'flex',gap:12,flexWrap:'wrap',margin:'6px 0'}},h('label',null,'Over ',input(over,setOver)),h('label',null,'Under ',input(under,setUnder))),
        row('Book’s cut (overround)',Number.isFinite(vig)?pct(vig):'—'),
        row('Fair chance, over',`${pct(fo)} (fair ${amText(decToAm(1/fo))})`),
        row('Fair chance, under',`${pct(fu)} (fair ${amText(decToAm(1/fu))})`),
        note('Proportional no-vig from one book. A fair price built from several books is better; that needs the multi-book odds feed.')),
      h('section',{style:panel},h('h3',null,'Pick’em entry (PrizePicks, Underdog)'),
        note('Type the payouts your app shows for this entry, per $1, for each number of correct picks. Payout tables differ by app, entry type and promotion, so none are filled in for you except a 2-pick 3x example.'),
        h('label',null,'Number of picks ',input(n,v=>{setN(v);},{width:50})),
        h('div',{style:{display:'flex',gap:10,flexWrap:'wrap',margin:'8px 0'}},Array.from({length:N+1},(_,i)=>N-i).filter(k=>k>0).map(k=>h('label',{key:k},`${k}/${N} pays `,input(pays[k]||'',v=>setPays({...pays,[k]:v}),{width:60,placeholder:'0'})))),
        row('Each pick must hit at least',Number.isFinite(be)?pct(be):'Payouts never return the stake'),
        h('label',{style:{display:'block',margin:'8px 0'}},'Your chance per pick % ',input(myP,setMyP,{width:70})),
        Number.isFinite(er)&&row('Expected return per $1',`$${num(er,3)} (${signed((er-1)*100,1)}%)`,er>=1?good:bad),
        note('Assumes every pick has the same chance and the picks are independent.')));
  }

  /* ---------- Results ---------- */
  function ResultsPanel(){
    const dates=useJson('/api/research/results-dates'),[date,setDate]=useState('');
    useEffect(()=>{if(!date&&dates.data?.dates?.length)setDate(dates.data.dates[0]);},[dates.data]);
    const r=useJson(date?`/api/research/results?date=${date}`:null),[open,setOpen]=useState(null);
    const d=r.data;
    return h('section',{className:'ev-panel'},h('h2',null,'How the picks played out'),
      dates.error&&note(dates.error),
      dates.data&&h('label',null,'Night ',h('select',{value:date,onChange:e=>{setDate(e.target.value);setOpen(null);}},dates.data.dates.map(x=>h('option',{key:x,value:x},x)))),
      r.loading&&date&&note('Loading…'),r.error&&note(r.error),
      d&&h(React.Fragment,null,d.notes.map((t,i)=>h('p',{key:i,style:muted},t)),
        d.v2&&h('section',{style:panel},h('h3',null,'v2 locked picks'),
          row('Record',`${d.v2.record?.wins??0}–${d.v2.record?.losses??0}`),row('Units',signed(d.v2.record?.units),d.v2.record?.units>=0?good:bad),
          row('Whole FanDuel board (reference)',`${d.v2.board?.wins}–${d.v2.board?.losses}, ${signed(d.v2.board?.units)}u`),
          d.v2.scored.map((s,i)=>h('p',{key:i,style:{margin:'6px 0'}},`${s.player} ${s.market} o${s.line} ${amText(s.american)} → ${s.total} `,h('strong',{style:{color:s.outcome==='win'?good:bad}},s.outcome)))),
        h('section',{style:panel},h('h3',null,'Recorded lists'),
          h('div',{className:'ev-table-wrap'},h('table',null,h('thead',null,h('tr',null,['List','W–L','Units',''].map(x=>h('th',{key:x},x)))),
            h('tbody',null,d.lists.map(l=>h(React.Fragment,{key:l.list},
              h('tr',null,h('td',null,l.list),h('td',null,`${l.wins}–${l.losses}${l.other?` (+${l.other} other)`:''}`),h('td',{style:{color:l.units>=0?good:bad}},signed(l.units)),
                h('td',null,h('button',{type:'button',onClick:()=>setOpen(open===l.list?null:l.list)},open===l.list?'Hide':'Picks'))),
              open===l.list&&h('tr',null,h('td',{colSpan:4},h('table',null,h('tbody',null,l.picks.map((p,i)=>h('tr',{key:i},
                h('td',null,`${p.player}${p.excluded?' ⚠ excluded':''}`),h('td',null,`${p.market} ${p.side==='under'?'u':'o'}${p.line}`),h('td',null,amText(p.american)),
                h('td',null,p.actual??'—'),h('td',{style:{color:p.result==='win'?good:p.result==='loss'?bad:'#94a3b8'}},p.result))))))))))))),
        h('section',{style:panel},h('h3',null,'Your tickets'),
          d.tickets.length?d.tickets.map(t=>h('div',{key:t.id,style:{marginBottom:12}},
            h('p',null,h('strong',null,`${t.book} · $${t.stake} to pay $${t.displayedPayout}`),' · ',
              t.cash?h('span',{style:{color:t.cash.net>=0?good:bad}},`cash ${t.cash.outcome}, net $${signed(t.cash.net)}`):h('span',{style:muted},`statistical grade ${t.statGrade}; cash result not recorded yet`)),
            h('p',{style:muted},`${t.legs.filter(l=>l.result==='win').length}/${t.legs.length} legs hit: `+t.legs.map(l=>`${l.player} ${l.market} ${l.side==='under'?'u':'o'}${l.line} (${l.actual??'—'} ${l.result==='win'?'✓':l.result==='loss'?'✗':'…'})`).join(' · ')))):note('No tickets recorded for this night.')),
        d.firstTeamBasket&&h('section',{style:panel},h('h3',null,'First team basket, top-3'),d.firstTeamBasket.map((f,i)=>h('p',{key:i,style:{margin:'5px 0'}},`${f.team}: ${f.firstScore} → `,h('strong',{style:{color:f.top3Rank?good:bad}},f.top3Rank?`top-3 hit (#${f.top3Rank})`:'miss')))),
        d.ddtd&&h('section',{style:panel},h('h3',null,'Double- and triple-doubles'),
          note(`Tracked ${d.ddtd.tracked.DD} players. Hits:`),
          d.ddtd.hits.length?d.ddtd.hits.map((x,i)=>h('p',{key:i,style:{margin:'5px 0'}},`${x.kind} · ${x.player} (${x.team}) · our model ${pct(x.modelP)} · FanDuel ${x.fanduelDecimal?amText(decToAm(x.fanduelDecimal)):'not priced'}`)):note('None.'))));
  }

  /* ---------- Players ---------- */
  function Card({p,team}){
    const o=p.opening,t=team.firstPossession;
    const tile=(label,value)=>h('div',{style:{background:'#0f1320',border:'1px solid #26334b',borderRadius:9,padding:'8px 10px',minWidth:140}},h('div',{style:muted},label),h('strong',{style:{fontSize:18}},value));
    return h('div',{style:{padding:'10px 0'}},
      p.injury&&h('p',{style:{color:'#fbbf24',margin:'0 0 8px'}},`${p.injury.status}: ${p.injury.note||''}`),
      h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},
        tile('L10 minutes (average)',`${num(p.l10Minutes,1)} · ${p.l10Starts}/${p.l10Games} starts`),
        tile('L10 PTS / REB / AST',`${num(p.l10.pts,1)} / ${num(p.l10.reb,1)} / ${num(p.l10.ast,1)}`),
        tile('L10 threes',`${num(p.l10.threesMade,1)} of ${num(p.l10.threesAttempted,1)}`),
        tile('L10 PRA',num(p.l10.pra,1)),
        tile('Took team’s first shot',`${o.teamFirstFga}/${o.games}`),
        tile('Scored team’s first basket',`${o.teamFirstBasket}/${o.games}`),
        tile(`${team.team} first possession`,`${t.won}/${t.games}`),
        tile('Potential AST / Reb chances','Unavailable')),
      h('div',{className:'ev-table-wrap'},h('table',null,h('thead',null,h('tr',null,['Date','Opp','Min','PTS','REB','AST','3PM/A','Start'].map(x=>h('th',{key:x},x)))),
        h('tbody',null,p.log.map((g,i)=>h('tr',{key:i},h('td',null,g.date),h('td',null,g.opp),h('td',null,num(g.min,1)),h('td',null,g.pts),h('td',null,g.reb),h('td',null,g.ast),h('td',null,g.threes),h('td',null,g.starter?'✓':'')))))));
  }
  function PlayersPanel(){
    const dates=useJson('/api/research/cards-dates'),[date,setDate]=useState(''),[gi,setGi]=useState(0),[open,setOpen]=useState(null);
    useEffect(()=>{if(!date&&dates.data?.dates?.length)setDate(dates.data.dates[0]);},[dates.data]);
    const c=useJson(date?`/api/research/cards?date=${date}`:null),d=c.data,game=d?.games?.[gi];
    return h('section',{className:'ev-panel'},h('h2',null,'Player cards'),
      dates.error&&note(dates.error),
      dates.data&&!dates.data.dates.length&&note('No cards yet. Build them with reports/player-cards/build_cards.py <date> <snapshot>.'),
      dates.data&&dates.data.dates.length>0&&h('div',{style:{display:'flex',gap:12,flexWrap:'wrap',marginBottom:10}},
        h('label',null,'Date ',h('select',{value:date,onChange:e=>{setDate(e.target.value);setGi(0);setOpen(null);}},dates.data.dates.map(x=>h('option',{key:x,value:x},x)))),
        d&&h('label',null,'Game ',h('select',{value:gi,onChange:e=>{setGi(Number(e.target.value));setOpen(null);}},d.games.map((g,i)=>h('option',{key:g.fixtureId,value:i},g.game))))),
      c.error&&note(c.error),
      d&&h(React.Fragment,null,d.notes.map((t,i)=>h('p',{key:i,style:muted},t)),note(`Data through ${d.seasonThrough}, current-team games only. Built ${d.builtAt.slice(0,16).replace('T',' ')}Z.`),
        game&&game.teams.map(team=>h('section',{key:team.team,style:panel},h('h3',null,`${team.team} vs ${team.opponent}`),
          team.players.map(p=>h('div',{key:p.playerId,style:{borderBottom:'1px solid #161f35'}},
            h('button',{type:'button',onClick:()=>setOpen(open===p.playerId?null:p.playerId),style:{width:'100%',textAlign:'left',background:'transparent',border:0,color:'#e2e8f0',padding:'8px 0',display:'flex',justifyContent:'space-between',gap:8}},
              h('span',null,h('strong',null,p.player),` ${p.position||''}`,p.injury?h('span',{style:{color:'#fbbf24'}},` · ${p.injury.status}`):''),
              h('span',{style:muted},`${num(p.l10Minutes,1)} min · ${num(p.l10.pts,1)}/${num(p.l10.reb,1)}/${num(p.l10.ast,1)}`)),
            open===p.playerId&&h(Card,{p,team})))))));
  }
  window.FTBCalculatorPanel=CalculatorPanel;window.FTBResultsPanel=ResultsPanel;window.FTBPlayersPanel=PlayersPanel;
})();
