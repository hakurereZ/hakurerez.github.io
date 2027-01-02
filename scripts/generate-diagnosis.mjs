#!/usr/bin/env node
import { mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { AXES, QUESTIONS, LEADERS, diagnose} from './diagnosis-config.mjs';

const DEFAULT_API_URL='https://script.google.com/macros/s/AKfycbxAEJzsKJFf_HZM0O2IuUvc22Rqx31WsLhfCRFQjhtjzQesnMdb2h8-YT-TjIy8iJ1h/exec';
const args = { out:'dist', baseUrl:'https://hakurerez.github.io', apiUrl:DEFAULT_API_URL};
for (let i=2;i<process.argv.length;i++) {
const a=process.argv[i];
if (a==='--simulate') args.simulate=true;
else if (a==='--merge') args.merge=true;
else if (['--meta','--out','--base-url','--api-url'].includes(a)) args[a.slice(2).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=process.argv[++i];
else throw new Error(`Unknown argument: ${a}`);
}

if (args.simulate) {
const counts = new Map(LEADERS.map(l=>[l.name,0]));
for (let n=0;n<65536;n++) {
const answers=[]; let x=n;
for (let q=0;q<8;q++) { answers.push(x%4); x=Math.floor(x/4);}
const name=diagnose(answers).leader.name;
counts.set(name, counts.get(name)+1);
}
for (const [name,count] of [...counts].sort((a,b)=>b[1]-a[1])) {
console.log(`${name}\t${count}\t${(count/65536*100).toFixed(1)}%`);
}
process.exit(0);
}

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=iso=>iso?iso.replaceAll('-','/'):'-';
const addDays=(iso,days)=>{const d=new Date(`${iso}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
const cardImg=id=>`https://wsrv.nl/?url=${encodeURIComponent(`https://www.onepiece-cardgame.com/images/cardlist/card/${id}.png`)}&w=360&output=webp&q=80`;
const badgeStyle=colors=>colors.length>1?`background:linear-gradient(90deg,${colors[0]} 0 50%,${colors[1]} 50% 100%)`:`background:${colors[0]}`;

function rowsFromInput(input) {
if (Array.isArray(input)) return input;
if (Array.isArray(input?.values)) {
const [head,...rows]=input.values;
return rows.filter(r=>r.some(v=>String(v??'').trim())).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??''])));
}
if (Array.isArray(input?.meta_reports)) return input.meta_reports;
throw new Error('Meta input must be Sheets values, an array, or {meta_reports:[...]}');
}

let metaInput;
if (args.meta) {
  metaInput=JSON.parse(await readFile(path.resolve(args.meta),'utf8'));
} else {
  const res=await fetch(args.apiUrl,{headers:{accept:'application/json'}});
  if (!res.ok) throw new Error(`Apps Script fetch failed: HTTP ${res.status}`);
  metaInput=await res.json();
}
const reports=rowsFromInput(metaInput)
.filter(r=>String(r.status??'approved').toLowerCase()==='approved');
if (!reports.length) throw new Error('No approved reports');
const dates=reports.map(r=>r.event_date).filter(Boolean).sort();
const minDate=dates[0], maxDate=dates[dates.length-1];
const recentStart=addDays(maxDate,-29);
const recent=reports.filter(r=>r.event_date>=recentStart&&r.event_date<=maxDate);
const updated=reports.map(r=>String(r.collected_at??'').slice(0,10)).filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)).sort().at(-1)||maxDate;

function statsFor(leader) {
const mine=reports.filter(r=>r.leader_id===leader.id);
const mineRecent=recent.filter(r=>r.leader_id===leader.id);
const loadable=mine.filter(r=>(Array.isArray(r.deck)&&r.deck.length)||(Array.isArray(r.deck_json)&&r.deck_json.length)||String(r.deck_json??'').trim())
.sort((a,b)=>String(b.event_date).localeCompare(String(a.event_date))||String(b.report_id).localeCompare(String(a.report_id)));
if (!mine.length||!loadable.length) throw new Error(`${leader.name}: reports=${mine.length}, loadable=${loadable.length}`);
return { total:mine.length, recent:mineRecent.length, latestLoadable:loadable[0]};
}

// リーダー別ページ専用の長細い忍者AdMax枠を診断結果ページにも使う（goda指示）。
const DIAGNOSIS_AD=`<section class="ads" aria-label="広告">
<div class="ad-label">スポンサーリンク</div>
<!-- admax -->
<script src="https://adm.shinobi.jp/s/913927e4e63655592b1e1e3119a0700d"></script>
<!-- admax -->
</section>`;
const css=`
*{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#222;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif;line-height:1.65}
a{color:#1565c0}.wrap{max-width:760px;margin:0 auto;padding:0 14px 36px}
.site-head{background:#333;color:#fff;padding:14px}.site-head.inner{max-width:760px;margin:auto;display:flex;justify-content:space-between;gap:12px;align-items:center}
.site-head a{color:#fff;text-decoration:none;font-weight:700}.site-head nav{font-size:13px}.site-head nav a{margin-left:12px;font-weight:500}
.card{background:#fff;border:1px solid #ddd;border-radius:12px;padding:20px;margin-top:16px;box-shadow:0 1px 3px rgba(0,0,0,.05)}
h1{font-size:clamp(26px,7vw,38px);line-height:1.25;margin:0 0 10px}h2{font-size:21px;margin:0 0 12px}
.lead{color:#444}.muted{color:#666;font-size:13px}.badge{display:inline-block;color:#fff;border-radius:999px;padding:3px 12px;font-size:13px;font-weight:700}
.progress{height:10px;background:#e8ebef;border-radius:999px;overflow:hidden;margin:14px 0 6px}.progress i{display:block;height:100%;background:#2e7d32;width:0;transition:width.25s}
.q-count{font-size:13px;color:#666;font-weight:700}.question{font-size:24px;font-weight:800;line-height:1.4;margin:10px 0 18px}
.options{display:grid;gap:12px}.option{width:100%;text-align:left;border:2px solid #d7dde5;background:#fff;border-radius:12px;padding:16px;font-size:17px;font-weight:700;cursor:pointer;color:#222}
.option:active,.option:hover{border-color:#2e7d32;background:#f1f8f1}.back{margin-top:16px;border:0;background:none;color:#1565c0;font-size:15px;cursor:pointer;padding:6px 0}
.start-btn,.btn{display:block;width:100%;text-align:center;background:#2e7d32;color:#fff!important;text-decoration:none;border:0;border-radius:10px;padding:16px;font-size:18px;font-weight:800;cursor:pointer}
.sub-btn{display:block;width:100%;text-align:center;border:2px solid #2e7d32;color:#2e7d32!important;background:#fff;text-decoration:none;border-radius:10px;padding:14px;font-size:17px;font-weight:800}
.x-share{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;background:#000;color:#fff!important;text-decoration:none;border-radius:12px;padding:20px 16px;font-size:22px;font-weight:900;box-shadow:0 4px 14px rgba(0,0,0,.25);margin:20px 0 14px}
.x-share.x-mark{font-size:30px;line-height:1;font-weight:900}.actions{display:grid;gap:12px;margin-top:14px}
.hero{display:grid;grid-template-columns:170px 1fr;gap:20px;align-items:start}.leader-img{width:170px;height:auto;aspect-ratio:63/88;object-fit:contain;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.25);background:#ddd}
.result-label{font-size:14px;font-weight:800;color:#2e7d32;letter-spacing:.08em}.result-name{font-size:clamp(34px,9vw,52px);line-height:1.15;font-weight:900;margin:4px 0}.result-type{font-size:20px;font-weight:800;color:#444}
.axis-list{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.axis-chip{background:#eef6ee;border:1px solid #cfe3cf;border-radius:999px;padding:5px 12px;font-weight:700;font-size:14px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}.stat{background:#f7f9fc;border:1px solid #dbe5f1;border-radius:8px;padding:10px;text-align:center}.stat b{display:block;font-size:21px;white-space:nowrap}.stat span{font-size:12px;color:#555}
.leader-chips{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}.leader-chips span{border:1px solid #ddd;background:#fafafa;border-radius:999px;padding:5px 11px;font-size:14px;font-weight:700}
.ads{text-align:center;margin:22px 0}.ad-label,.ad-note{font-size:10px;color:#999}.ad-placeholder{display:flex;align-items:center;justify-content:center;min-height:100px;border:1px dashed #bbb;border-radius:8px;color:#888;background:#fafafa;padding:18px}
.tier-cta{display:flex;gap:16px;align-items:center;margin-top:16px;padding:18px;border-radius:12px;background:linear-gradient(135deg,#111827,#312e81);color:#fff!important;text-decoration:none;box-shadow:0 4px 14px rgba(49,46,129,.35)}.tier-cta .main{flex:1}.tier-cta .kicker{font-size:12px;font-weight:800;letter-spacing:.08em;color:#fde68a}.tier-cta .title{font-size:22px;font-weight:900;line-height:1.35;margin:4px 0}.tier-cta .desc{font-size:14px;color:#e0e7ff}.tier-cta .btn{display:inline-block;width:auto;margin-top:12px;background:#fff;color:#312e81!important;border-radius:999px;padding:9px 20px;font-weight:800}.tier-mark{display:grid;grid-template-columns:repeat(2,38px);gap:6px;flex:0 0 auto}.tier-mark span{display:flex;align-items:center;justify-content:center;height:38px;border-radius:9px;color:#222;font-weight:900}.tier-mark .s{background:#ff8a80}.tier-mark .a{background:#ffcc80}.tier-mark .b{background:#fff59d}.tier-mark .c{background:#a5d6a7}
.mercari{text-align:center;margin-top:18px}.mercari a{display:inline-block;background:#ff0211;color:#fff;text-decoration:none;border-radius:4px;font-weight:700;padding:10px 24px}
footer{color:#666;font-size:12px;text-align:center;padding:24px 14px}.hidden{display:none}
@media(max-width:560px){.hero{grid-template-columns:118px 1fr;gap:14px}.leader-img{width:118px}.card{padding:16px}.question{font-size:22px}.option{font-size:16px;padding:15px}.x-share{font-size:20px;padding:19px 12px}.stats{gap:6px}.stat{padding:8px 2px}.stat b{font-size:16px}.site-head nav a{margin-left:8px}.tier-cta{gap:11px;padding:15px}.tier-mark{grid-template-columns:repeat(2,31px)}.tier-mark span{height:31px}.tier-cta .title{font-size:20px}}
`;

const gtm=`<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-PRWP2V75');</script>
<!-- Google tag (gtag.js) - event sending only, page_view stays with GTM -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-0W3LDBXCJV"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-0W3LDBXCJV',{send_page_view:false});</script>
<!-- End Google Tag Manager -->`;

function page({title,description,canonical,ogImage,noindex=false,body,script=''}) {
return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${noindex?'<meta name="robots" content="noindex,follow">\n':''}<meta property="og:type" content="website">
<meta property="og:site_name" content="OPCGvault">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(ogImage)}">
${gtm}
<style>${css}</style>
</head>
<body>
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-PRWP2V75" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<header class="site-head"><div class="inner"><a href="/">OPCGvault</a><nav><a href="/diagnosis/">リーダー診断</a><a href="/meta/">リーダー別優勝報告</a><a href="/?tab=meta">環境タブ</a></nav></div></header>
<main class="wrap">${body}</main>
<footer><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:12px;"><a href="https://youtube.com/@opcgvault" target="_blank" rel="noopener" onclick="window.dataLayer=window.dataLayer||[];window.dataLayer.push({event:'youtube_link_click',source:'footer'});if(typeof gtag==='function')gtag('event','youtube_link_click',{source:'footer'});" style="display:inline-flex;align-items:center;gap:7px;padding:10px 16px;border-radius:6px;background:#e62117;color:#fff;font-weight:bold;font-size:14px;text-decoration:none;"><span aria-hidden="true">▶</span>YouTube</a><a href="https://x.com/OPCGvault" target="_blank" rel="noopener" onclick="window.dataLayer=window.dataLayer||[];window.dataLayer.push({event:'x_link_click',source:'footer'});if(typeof gtag==='function')gtag('event','x_link_click',{source:'footer'});" style="display:inline-flex;align-items:center;gap:7px;padding:10px 16px;border-radius:6px;background:#000;color:#fff;font-weight:bold;font-size:14px;text-decoration:none;"><span aria-hidden="true">𝕏</span>@OPCGvault</a></div>OPCGvaultはワンピースカードゲームの非公式ファンサイトです。優勝報告は公開投稿をもとに集計しています。</footer>
${script}
</body>
</html>
`;
}

const outRoot=path.resolve(args.out);
const diagnosisRoot=path.join(outRoot,'diagnosis');
if (!args.merge) await rm(diagnosisRoot,{recursive:true,force:true});
await mkdir(path.join(diagnosisRoot,'result'),{recursive:true});
await mkdir(path.join(diagnosisRoot,'ogp'),{recursive:true});

const configForBrowser={axes:AXES,questions:QUESTIONS,leaders:LEADERS};
const diagnosisBody=`
<section class="card" id="intro">
<span class="badge" style="background:#2e7d32">8問で診断</span>
<h1>あなたに合うリーダー診断</h1>
<p class="lead">戦い方の好みから、今の環境で優勝報告のあるリーダーの中から、あなたに合う1人を診断します。</p>
<p class="muted">結果から、そのリーダーの優勝レシピと最新の優勝デッキをそのまま確認できます。</p>
<div class="leader-chips">${LEADERS.map(l=>`<span>${esc(l.name)}</span>`).join('')}</div>
<button class="start-btn" id="start" type="button">診断をはじめる</button>
<p class="muted">対象期間：${fmt(minDate)}〜${fmt(maxDate)}、優勝報告${reports.length}件。最終更新：${fmt(updated)} / 毎週月曜更新</p>
</section>
<section class="card hidden" id="quiz" aria-live="polite">
<div class="q-count" id="q-count"></div>
<div class="progress"><i id="progress-bar"></i></div>
<div class="question" id="question"></div>
<div class="options" id="options"></div>
<button class="back hidden" id="back" type="button">← 前の質問に戻る</button>
</section>`;

const diagnosisScript=`<script>
const CONFIG=${JSON.stringify(configForBrowser)};
let answers=[];
const intro=document.getElementById('intro'),quiz=document.getElementById('quiz');
function track(event,params={}){window.dataLayer=window.dataLayer||[];window.dataLayer.push({event,...params});}
function diagnose(answers){
const user=[0,0,0,0,0,0];
answers.forEach((a,qi)=>CONFIG.questions[qi].options[a][1].forEach((v,i)=>user[i]+=v));
const scored=CONFIG.leaders.map((leader,order)=>{
const norm=Math.sqrt(leader.profile.reduce((s,v)=>s+v*v,0));
return {leader,order,score:leader.profile.reduce((s,v,i)=>s+v*user[i],0)/norm};
});
const max=Math.max(...scored.map(s=>s.score));
let candidates=scored.filter(s=>Math.abs(s.score-max)<1e-9);
for(const qi of [4,0,7]){
if(candidates.length<=1)break;
const points=CONFIG.questions[qi].options[answers[qi]][1];
const axis=points.indexOf(Math.max(...points));
const best=Math.max(...candidates.map(s=>s.leader.profile[axis]));
candidates=candidates.filter(s=>s.leader.profile[axis]===best);
}
candidates.sort((a,b)=>a.order-b.order);
return {leader:candidates[0].leader,user};
}
function render(){
const qi=answers.length;
document.getElementById('q-count').textContent='Q'+(qi+1)+' / '+CONFIG.questions.length;
document.getElementById('progress-bar').style.width=(qi/CONFIG.questions.length*100)+'%';
document.getElementById('question').textContent=CONFIG.questions[qi].text;
const box=document.getElementById('options');box.innerHTML='';
CONFIG.questions[qi].options.forEach((option,index)=>{
const button=document.createElement('button');
button.type='button';button.className='option';button.textContent=option[0];
button.addEventListener('click',()=>{
answers.push(index);
if(answers.length===CONFIG.questions.length){
const result=diagnose(answers);
track('diagnosis_complete',{leader_id:result.leader.id,leader_name:result.leader.name});
location.href='/diagnosis/result/'+result.leader.slug+'/?axes='+result.user.join('-');
}else render();
});
box.appendChild(button);
});
document.getElementById('back').classList.toggle('hidden',qi===0);
}
document.getElementById('start').addEventListener('click',()=>{
track('diagnosis_start');intro.classList.add('hidden');quiz.classList.remove('hidden');render();
});
document.getElementById('back').addEventListener('click',()=>{answers.pop();render();});
</script>`;

await writeFile(path.join(diagnosisRoot,'index.html'),page({
title:'あなたに合うリーダー診断 | OPCGvault',
description:'8問で、あなたの戦い方に合うワンピースカードのリーダーを診断。結果から優勝レシピと最新の優勝デッキを確認できます。',
canonical:`${args.baseUrl}/diagnosis/`,
ogImage:`${args.baseUrl}/diagnosis/ogp/diagnosis.png`,
body:diagnosisBody,
script:diagnosisScript,
}));

for (const leader of LEADERS) {
const stats=statsFor(leader);
const resultUrl=`${args.baseUrl}/diagnosis/result/${leader.slug}/`;
const shareText=`診断結果は${leader.name}でした！\n${leader.type}。あなたに合うリーダーは？\n#ワンピースカード #ワンピカード #OPCGvault`;
const shareUrl=`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(resultUrl+"?v=2")}`;
const body=`
<section class="card">
<div class="hero">
<img class="leader-img" src="${esc(cardImg(leader.id))}" alt="${esc(leader.name)}（${esc(leader.id)}）のリーダーカード">
<div>
<div class="result-label">診断結果</div>
<div class="result-name">${esc(leader.name)}</div>
<span class="badge" style="${badgeStyle(leader.colors)}">${esc(leader.name)}</span>
<p class="result-type">${esc(leader.type)}</p>
</div>
</div>
<p class="lead">${esc(leader.reason)}</p>
<div id="matched-axes"></div>
<a class="x-share" href="${esc(shareUrl)}" target="_blank" rel="noopener" data-diagnosis-share data-leader-id="${esc(leader.id)}"><span class="x-mark">X</span><span>結果をXでシェアする</span></a>
<div class="actions">
<a class="btn" href="/meta/${esc(leader.slug)}/?utm_source=diagnosis&utm_medium=result" data-diagnosis-leader data-leader-id="${esc(leader.id)}">優勝レシピを確認する</a>
<a class="sub-btn" href="/?meta_report=${encodeURIComponent(stats.latestLoadable.report_id)}&utm_source=diagnosis&utm_medium=result" data-diagnosis-deck-load data-leader-id="${esc(leader.id)}" data-report-id="${esc(stats.latestLoadable.report_id)}">最新の優勝デッキを読み込む</a>
</div>
</section>
<section class="card">
<h2>${esc(leader.name)}の優勝報告</h2>
<div class="stats">
<div class="stat"><b>${stats.recent}件</b><span>直近30日<br>母数${recent.length}件</span></div>
<div class="stat"><b>${stats.total}件</b><span>全期間<br>母数${reports.length}件</span></div>
<div class="stat"><b>${fmt(stats.latestLoadable.event_date)}</b><span>最新優勝レシピ</span></div>
</div>
<p class="muted">対象期間：直近30日 ${fmt(recentStart)}〜${fmt(maxDate)}、全期間 ${fmt(minDate)}〜${fmt(maxDate)}。公開投稿で確認できた優勝報告の集計であり、全大会の結果や使用人数を表すものではありません。最終更新：${fmt(updated)} / 毎週月曜更新</p>
<div class="actions">
<a class="sub-btn" href="/diagnosis/">もう一度診断する</a>
<a class="sub-btn" href="/meta/">全リーダーの優勝報告を見る</a>
</div>
</section>
<a class="tier-cta" href="/tier/?utm_source=diagnosis&utm_medium=result"><div class="main"><div class="kicker">NEW｜遊び・シェア用ツール</div><div class="title">リーダーTier表メーカー</div><div class="desc">直近28日の優勝報告内シェア順から、自分のTier表を作ってPNG保存・Xシェア。</div><span class="btn">Tier表を作る →</span></div><div class="tier-mark" aria-hidden="true"><span class="s">S</span><span class="a">A</span><span class="b">B</span><span class="c">C</span></div></a>
${DIAGNOSIS_AD}
<section class="mercari" aria-label="広告">
<a href="https://px.a8.net/svt/ejp?a8mat=4BIRAA+AF33W2+5LNQ+5YJRM" rel="nofollow sponsored" target="_blank">メルカリで探す</a>
<img border="0" width="1" height="1" src="https://www14.a8.net/0.gif?a8mat=4BIRAA+AF33W2+5LNQ+5YJRM" alt="">
<div class="ad-note">※プロモーション（広告）</div>
</section>`;
const script=`<script>
const AXES=${JSON.stringify(AXES)};
const params=new URLSearchParams(location.search);
const axes=(params.get('axes')||'').split('-').map(Number);
if(axes.length===6&&axes.every(Number.isFinite)){
const top=axes.map((v,i)=>[v,AXES[i]]).sort((a,b)=>b[0]-a[0]).slice(0,3).map(x=>x[1]);
document.getElementById('matched-axes').innerHTML='<p class="muted">あなたの回答で強かった要素</p><div class="axis-list">'+top.map(x=>'<span class="axis-chip">'+x+'</span>').join('')+'</div>';
}
document.addEventListener('click',function(e){
const share=e.target.closest('[data-diagnosis-share]');
const leader=e.target.closest('[data-diagnosis-leader]');
const deck=e.target.closest('[data-diagnosis-deck-load]');
window.dataLayer=window.dataLayer||[];
if(share)window.dataLayer.push({event:'diagnosis_share_click',leader_id:share.dataset.leaderId});
if(leader)window.dataLayer.push({event:'diagnosis_leader_click',leader_id:leader.dataset.leaderId});
if(deck)window.dataLayer.push({event:'diagnosis_deck_load_click',leader_id:deck.dataset.leaderId,report_id:deck.dataset.reportId});
});
</script>`;
const dir=path.join(diagnosisRoot,'result',leader.slug);
await mkdir(dir,{recursive:true});
await writeFile(path.join(dir,'index.html'),page({
title:`診断結果：${leader.name} | あなたに合うリーダー診断 | OPCGvault`,
description:`診断結果は${leader.name}。${leader.type}。優勝レシピと最新の優勝デッキを確認できます。`,
canonical:resultUrl+"?v=2",
ogImage:`${args.baseUrl}/diagnosis/ogp/${leader.slug}.png?v=2`,
noindex:true,
body,
script,
}));
}

if (!args.merge) await writeFile(path.join(outRoot,'sitemap-diagnosis.xml'),
`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n <url><loc>${args.baseUrl}/diagnosis/</loc><lastmod>${updated}</lastmod></url>\n</urlset>\n`);

console.log(`Generated diagnosis + ${LEADERS.length} result pages`);
console.log(`Reports ${reports.length}, recent30 ${recent.length}, period ${minDate}..${maxDate}`);
