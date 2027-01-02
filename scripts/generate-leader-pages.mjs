#!/usr/bin/env node
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbxAEJzsKJFf_HZM0O2IuUvc22Rqx31WsLhfCRFQjhtjzQesnMdb2h8-YT-TjIy8iJ1h/exec';
const LEADER_EN = {
  'OP15-058':'Purple Enel','OP17-058':'Purple Kaido','OP18-060':'Purple/Black Gunko',
  'OP17-020':'Green Shanks','OP18-022':'Green Luffy','OP18-021':'Green/Purple Franky',
  'EB05-010':'Green/Yellow Robin','OP14-001':'Red Law','OP10-003':'Red/Purple Sugar',
  'ST10-002':'Red/Purple Luffy','OP13-001':'Red/Green Luffy','ST30-001':'Red/Green Luffy & Ace',
  'OP13-002':'Red/Blue Ace','OP13-004':'Red/Black Sabo','OP09-042':'Blue Buggy',
  'OP17-039':'Blue Rocks','OP16-022':'Blue/Green Luffy','OP14-041':'Blue/Yellow Hancock',
  'OP05-098':'Yellow Enel','OP09-081':'Black Teach','OP12-081':'Black/Yellow Koala',
  'OP18-079':'Black/Yellow Spandam'
};
const COLOR_HEX = {'赤':'#c0392b','緑':'#1e8449','青':'#2471a3','紫':'#6c3483','黒':'#2c3e50','黄':'#b7950b'};

function parseArgs(argv) {
  const args = { out:'dist', baseUrl:'https://hakurerez.github.io', apiUrl:DEFAULT_API_URL };
  for (let i=0;i<argv.length;i++) {
    const a=argv[i];
    if (a==='--help' || a==='-h') args.help=true;
    else if (a==='--merge') args.merge=true;
    else if (['--meta','--cards','--out','--base-url','--api-url'].includes(a)) {
      const v=argv[++i]; if (!v) throw new Error(`${a} requires a value`);
      args[a.slice(2).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=v;
    } else throw new Error(`Unknown argument: ${a}`);
  }
  args.baseUrl=args.baseUrl.replace(/\/$/,'');
  return args;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slugify = s => String(s).toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'leader';
const dateAdd = (iso,days) => { const d=new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); };
const fmtDate = iso => iso ? iso.replaceAll('-','/') : '-';
const pct = (n,d) => d ? (n/d*100).toFixed(1) : '0.0';
const safeHttps = u => /^https:\/\//.test(String(u||'')) ? String(u) : '';

function rowsFromValues(input) {
  if (Array.isArray(input)) return input;
  if (input && Array.isArray(input.values)) {
    const [head,...rows]=input.values;
    return rows.filter(r=>r.some(v=>String(v??'').trim())).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??''])));
  }
  return null;
}
function normalizeCards(input) {
  const rows=rowsFromValues(input) ?? input?.cards;
  if (!Array.isArray(rows)) throw new Error('Card input must be an array, {cards:[...]}, or Sheets {values:[...]}');
  const map=new Map();
  for (const r of rows) {
    const id=String(r.id ?? r.ID ?? '').trim();
    if (!id) continue;
    if (map.has(id)) throw new Error(`Duplicate card id: ${id}`);
    map.set(id,{id,name:String(r.name ?? '').trim(),type:String(r.card_type ?? r.kind ?? '').trim(),color:String(r.color ?? '').trim(),cost:String(r.cost ?? '').trim(),power:String(r.power ?? '').trim(),counter:String(r.counter ?? '').trim(),attribute:String(r.attribute ?? '').trim(),feature:String(r.feature ?? '').trim(),effect:String(r.effect ?? '').trim(),block:String(r.block ?? '').trim(),life:String(r.life ?? '').trim()});
  }
  if (!map.size) throw new Error('Card master is empty');
  return map;
}
function parseDeck(row) {
  let deck=row.deck ?? row.deck_json ?? [];
  if (typeof deck==='string') deck=deck.trim() ? JSON.parse(deck) : [];
  if (!Array.isArray(deck)) throw new Error(`deck is not an array: ${row.report_id || row.reportId || '(no id)'}`);
  return deck.map(d=>Array.isArray(d)
    ? {id:String(d[0]||'').trim(),count:Number(d[1])}
    : {id:String(d?.id||'').trim(),count:Number(d?.count)});
}
function normalizeReports(input, cards) {
  const rows=rowsFromValues(input) ?? input?.meta_reports;
  if (!Array.isArray(rows)) throw new Error('Meta input must be an array, {meta_reports:[...]}, or Sheets {values:[...]}');
  const reports=[]; const ids=new Set(); const errors=[];
  for (const row of rows) {
    const status=String(row.status ?? 'approved').trim().toLowerCase();
    if (status!=='approved') continue;
    try {
      const r={
        reportId:String(row.report_id ?? row.reportId ?? '').trim(),
        date:String(row.event_date ?? row.date ?? '').trim(),
        eventName:String(row.event_name ?? row.eventName ?? '').trim(),
        leader:String(row.leader_name ?? row.leader ?? '').trim(),
        leaderId:String(row.leader_id ?? row.leaderId ?? '').trim(),
        participants:Number(row.participants)>0 ? Number(row.participants) : null,
        sourceUrl:safeHttps(row.source_url ?? row.sourceUrl),
        postId:String(row.x_post_id ?? row.postId ?? '').trim(),
        collectedAt:String(row.collected_at ?? row.collectedAt ?? '').trim(),
        recipeSourceUrl:safeHttps(row.recipe_source_url ?? row.recipeSourceUrl),
        note:String(row.note ?? ''),
        deck:parseDeck(row)
      };
      if (!r.reportId) throw new Error('report_id is required');
      if (ids.has(r.reportId)) throw new Error(`duplicate report_id ${r.reportId}`);
      ids.add(r.reportId);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || Number.isNaN(Date.parse(`${r.date}T00:00:00Z`))) throw new Error(`${r.reportId}: invalid event_date ${r.date}`);
      if (!r.leader) throw new Error(`${r.reportId}: leader_name is required`);
      if (!r.leaderId) throw new Error(`${r.reportId}: leader_id is required`);
      if (!cards.has(r.leaderId)) throw new Error(`${r.reportId}: leader_id not in card master: ${r.leaderId}`);
      if (r.deck.length) {
        let total=0;
        for (const d of r.deck) {
          if (!d.id || !Number.isInteger(d.count) || d.count<=0) throw new Error(`${r.reportId}: invalid deck entry ${JSON.stringify(d)}`);
          if (!cards.has(d.id)) throw new Error(`${r.reportId}: card id not in master: ${d.id}`);
          total+=d.count;
        }
        if (total!==50) throw new Error(`${r.reportId}: recipe total is ${total}, expected 50`);
      }
      reports.push(r);
    } catch (e) { errors.push(e.message); }
  }
  if (errors.length) throw new Error(`Validation failed:\n- ${errors.join('\n- ')}`);
  if (!reports.length) throw new Error('No approved meta reports');
  return reports.sort((a,b)=>a.date.localeCompare(b.date)||a.reportId.localeCompare(b.reportId));
}

const GTM_HEAD = `<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-PRWP2V75');</script>
<!-- End Google Tag Manager -->`;
const GTAG_HEAD = `<!-- Google tag (gtag.js) - event sending only, page_view stays with GTM -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-0W3LDBXCJV"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-0W3LDBXCJV',{send_page_view:false});</script>`;
const GTM_BODY = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-PRWP2V75" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`;
const NINJA_AD = `<section class="ads" aria-label="広告">
<div class="ad-label">スポンサーリンク</div>
<!-- admax -->
<script src="https://adm.shinobi.jp/s/913927e4e63655592b1e1e3119a0700d"></script>
<!-- admax -->
</section>`;
const MERCARI_AD = `<section class="ads mercari-ad" aria-label="広告">
<div class="mercari"><a href="https://px.a8.net/svt/ejp?a8mat=4BIRAA+AF33W2+5LNQ+5YJRM" rel="nofollow sponsored" target="_blank">メルカリで探す</a><img border="0" width="1" height="1" src="https://www14.a8.net/0.gif?a8mat=4BIRAA+AF33W2+5LNQ+5YJRM" alt=""><div class="ad-note">※プロモーション（広告）</div></div>
</section>`;
const DIAGNOSIS_CTA = `<a class="diagnosis-cta" href="/diagnosis/?utm_source=meta&utm_medium=leader_pages">
<div class="kicker">NEW｜8問で診断</div>
<div class="title">あなたに合うリーダー診断</div>
<div class="desc">戦い方の好みから、合うリーダーと優勝レシピを見つけよう。</div>
<span class="btn">診断する →</span>
</a>`;
const CTA_SCRIPT = `<script>
document.addEventListener('click',function(e){
  var setEl=e.target.closest('[data-set]');
  if(setEl){
    window.dataLayer=window.dataLayer||[];
    var sev=setEl.dataset.set==='add'?'set_add_click':(setEl.dataset.set==='card'?'set_card_click':(setEl.dataset.set==='leader'?'set_leader_click':'set_page_click'));
    var sparams={set_id:setEl.dataset.setId||'',card_id:setEl.dataset.cardId||'',source:setEl.dataset.source||'',decks_all:Number(setEl.dataset.decksAll||0),decks_28:Number(setEl.dataset.decks28||0),add_count:Number(setEl.dataset.addCount||0)};
    window.dataLayer.push(Object.assign({event:sev},sparams));
    if(typeof gtag==='function') gtag('event',sev,sparams);
    return;
  }
  var core=e.target.closest('[data-core]');
  if(core){
    window.dataLayer=window.dataLayer||[];
    var cev=core.dataset.core==='add'?'core_add_click':(core.dataset.core==='card'?'core_card_click':'core_map_click');
    var cparams={leader_id:core.dataset.leaderId||'',card_id:core.dataset.cardId||'',band:core.dataset.band||'',source:core.dataset.source||'',base_decks:Number(core.dataset.baseDecks||0),add_count:Number(core.dataset.addCount||0)};
    window.dataLayer.push(Object.assign({event:cev},cparams));
    if(typeof gtag==='function') gtag('event',cev,cparams);
    return;
  }
  var co=e.target.closest('[data-cooccur]');
  if(co){
    window.dataLayer=window.dataLayer||[];
    var ev=co.dataset.cooccur==='add'?'cooccur_add_click':'cooccur_card_click';
    var params={from_card_id:co.dataset.fromCardId,to_card_id:co.dataset.toCardId,co_decks:Number(co.dataset.coDecks),base_decks:Number(co.dataset.baseDecks),add_count:Number(co.dataset.addCount||0)};
    window.dataLayer.push(Object.assign({event:ev},params));
    if(typeof gtag==='function') gtag('event',ev,params);
    return;
  }
  var a=e.target.closest('[data-leader-deck-load]'); if(!a) return;
  window.dataLayer=window.dataLayer||[];
  if(a.dataset.cardId) window.dataLayer.push({event:'card_deck_load_click',card_id:a.dataset.cardId,report_id:a.dataset.reportId});
  else window.dataLayer.push({event:'leader_deck_load_click',leader_id:a.dataset.leaderId,report_id:a.dataset.reportId});
});
</script>`;
const CSS = `
*{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#222;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif;line-height:1.65}
a{color:#1565c0}.wrap{max-width:760px;margin:0 auto;padding:0 14px 36px}
.site-head{background:#333;color:#fff;padding:14px}.site-head .inner{max-width:760px;margin:auto;display:flex;justify-content:space-between;gap:12px;align-items:center}
.site-head a{color:#fff;text-decoration:none;font-weight:700}.site-head nav{font-size:13px}.site-head nav a{margin-left:12px;font-weight:500}
.card{background:#fff;border:1px solid #ddd;border-radius:10px;padding:18px;margin-top:16px;box-shadow:0 1px 3px rgba(0,0,0,.05)}
h1{font-size:clamp(24px,6vw,34px);line-height:1.3;margin:0 0 8px}h2{font-size:20px;margin:0 0 12px}h3{font-size:16px;margin:18px 0 8px}
.lead{color:#444}.muted{color:#666;font-size:13px}.hero{display:grid;grid-template-columns:150px 1fr;gap:18px;align-items:start}
.leader-img{width:150px;height:auto;align-self:start;aspect-ratio:63/88;object-fit:contain;border-radius:8px;box-shadow:0 3px 10px rgba(0,0,0,.25);background:#ddd}
.badge{display:inline-block;color:#fff;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed}th,td{border-bottom:1px solid #e5e5e5;padding:8px 6px;text-align:left;overflow-wrap:anywhere}th{background:#f7f7f7}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}.stat{background:#f7f9fc;border:1px solid #dbe5f1;border-radius:8px;padding:10px;text-align:center}.stat b{display:block;font-size:22px;white-space:nowrap}.stat span{font-size:12px;color:#555;white-space:nowrap}
.report{border-top:1px solid #e5e5e5;padding:12px 0}.report:first-of-type{border-top:0}.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.btn{display:inline-block;background:#2e7d32;color:#fff!important;text-decoration:none;border-radius:6px;padding:8px 12px;font-weight:700}.sub-btn{display:inline-block;border:1px solid #bbb;border-radius:6px;padding:7px 10px;text-decoration:none;background:#fff}
details{border:1px solid #ddd;border-radius:8px;padding:10px 12px;margin:10px 0;background:#fcfcfc}summary{cursor:pointer;font-weight:700}
.deck-list{columns:2;column-gap:28px;margin:10px 0;padding-left:20px;font-size:14px}.deck-list li{break-inside:avoid;margin:3px 0}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:1px solid #ccc;background:#fff;border-radius:999px;padding:5px 10px;text-decoration:none;font-size:13px}
.leader-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.leader-link{display:block;background:#fff;border:1px solid #ddd;border-radius:10px;padding:14px;text-decoration:none;color:#222}.leader-link .badge{font-size:15px;padding:3px 12px}
.diagnosis-cta{display:block;margin-top:16px;padding:18px;border-radius:12px;background:linear-gradient(135deg,#14532d,#2e7d32);color:#fff!important;text-decoration:none;box-shadow:0 4px 14px rgba(46,125,50,.3)}.diagnosis-cta .kicker{font-size:12px;font-weight:700;letter-spacing:.08em;color:#c8e6c9}.diagnosis-cta .title{font-size:21px;font-weight:900;line-height:1.35;margin:4px 0}.diagnosis-cta .desc{font-size:14px;color:#e8f5e9}.diagnosis-cta .btn{display:inline-block;margin-top:12px;background:#fff;color:#2e7d32!important;border-radius:999px;padding:9px 20px;font-weight:800}
.ads{text-align:center;margin:20px 0;overflow-x:auto}.ad-placeholder{display:flex;align-items:center;justify-content:center;width:min(728px,100%);min-height:90px;margin:0 auto;padding:18px;border:1px dashed #bbb;border-radius:6px;color:#888;background:#fafafa}.ad-label,.ad-note{font-size:10px;color:#999}.mercari{margin-top:14px}.mercari a{display:inline-block;background:#ff0211;color:#fff;text-decoration:none;border-radius:4px;font-weight:700;padding:9px 22px}
.cards-cta{display:block;margin-top:16px;padding:18px;border-radius:12px;background:linear-gradient(135deg,#1a237e,#283593);color:#fff!important;text-decoration:none;box-shadow:0 4px 14px rgba(26,35,126,.3)}.cards-cta .kicker{font-size:12px;font-weight:700;letter-spacing:.08em;color:#c5cae9}.cards-cta .title{font-size:21px;font-weight:900;line-height:1.35;margin:4px 0}.cards-cta .desc{font-size:14px;color:#e8eaf6}.cards-cta .btn{display:inline-block;margin-top:12px;background:#fff;color:#1a237e!important;border-radius:999px;padding:9px 20px;font-weight:800}
.spec{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;margin-top:12px}.spec div{background:#f7f9fc;border:1px solid #dbe5f1;border-radius:8px;padding:8px;text-align:center}.spec b{display:block;font-size:16px}.spec span{font-size:11px;color:#555}
.effect{background:#fcfcfc;border:1px solid #e5e5e5;border-radius:8px;padding:12px 14px;margin-top:12px;font-size:14px;white-space:pre-line}
.co-row{display:grid;grid-template-columns:52px 1fr auto;gap:12px;align-items:center;padding:10px 0;border-top:1px solid #e5e5e5}.co-row:first-of-type{border-top:0}
.co-img{width:52px;height:auto;aspect-ratio:63/88;object-fit:contain;border-radius:5px;background:#ddd}
.co-name{font-weight:700}.co-meta{color:#666;font-size:12px}
.co-bar{height:6px;background:#e8edf3;border-radius:3px;margin-top:5px;overflow:hidden}.co-bar i{display:block;height:100%;background:#2e7d32;border-radius:3px}
.co-add{display:inline-block;background:#2e7d32;color:#fff!important;text-decoration:none;border-radius:6px;padding:7px 10px;font-weight:700;font-size:13px;white-space:nowrap}
.core-cta{display:block;margin-top:16px;padding:18px;border-radius:12px;background:linear-gradient(135deg,#14532d,#388e3c);color:#fff!important;text-decoration:none;box-shadow:0 4px 14px rgba(56,142,60,.3)}.core-cta .kicker{font-size:12px;font-weight:700;letter-spacing:.08em;color:#c8e6c9}.core-cta .title{font-size:21px;font-weight:900;line-height:1.35;margin:4px 0}.core-cta .desc{font-size:14px;color:#e8f5e9}.core-cta .btn{display:inline-block;margin-top:12px;background:#fff;color:#2e7d32!important;border-radius:999px;padding:9px 20px;font-weight:800}
.mapbar{display:flex;height:26px;border-radius:6px;overflow:hidden;margin:12px 0 6px;font-size:12px;font-weight:700;color:#fff}.mapbar div{display:flex;align-items:center;justify-content:center;min-width:0;white-space:nowrap;overflow:hidden}
.core-rate{text-align:right;white-space:nowrap}.core-rate b{font-size:16px}
.set-row{display:grid;grid-template-columns:52px 1fr auto;gap:12px;align-items:start;padding:12px 0;border-top:1px solid #e5e5e5}.set-row:first-of-type{border-top:0}
.set-effect{color:#555;font-size:12px;line-height:1.55;white-space:pre-line;margin-top:4px}
.set-adopt{text-align:right;white-space:nowrap}.set-adopt b{font-size:15px}.set-adopt .zero{color:#999}
.set-tools{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.set-tools input{flex:1 1 220px;box-sizing:border-box;padding:10px 12px;border:1px solid #ccc;border-radius:8px;font-size:16px}
.set-sort{border:1px solid #bbb;background:#fff;border-radius:999px;padding:8px 14px;font-weight:700;cursor:pointer}.set-sort.active{background:#1565c0;color:#fff;border-color:#1565c0}
.set-link{display:flex;align-items:center;gap:12px;padding:14px 16px;color:#222!important;text-decoration:none;border-bottom:1px solid #eee;background:#fff}.set-link:last-child{border-bottom:0}
.set-link .code{flex:0 0 auto;min-width:64px;text-align:center;font-weight:900;color:#fff;background:linear-gradient(135deg,#4a148c,#7b1fa2);border-radius:10px;padding:10px 6px}
.set-link.hot{background:#f3e5f5}.set-ph{width:52px;aspect-ratio:63/88;border-radius:5px;color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.5}.new-badge{font-size:10px;background:#e53935;color:#fff;border-radius:4px;padding:1px 5px;margin-left:6px;vertical-align:2px}
footer{color:#666;font-size:12px;text-align:center;padding:24px 14px}
@media(max-width:560px){.hero{grid-template-columns:104px 1fr;gap:13px}.leader-img{width:104px}.stats{gap:6px}.stat{padding:8px 2px}.stat b{font-size:16px}.stat span{font-size:11px}.deck-list{columns:1}.card{padding:15px}table{font-size:13px}th,td{padding:7px 4px}.site-head nav a{margin-left:8px}.mapbar{font-size:11px}}
`;

function shell({title,description,canonical,noindex=false,ogImage,body}) {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${noindex ? '<meta name="robots" content="noindex,follow">\n' : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="OPCGvault">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta name="twitter:card" content="summary">
${GTM_HEAD}\n${GTAG_HEAD}
<style>${CSS}</style>
</head>
<body>
${GTM_BODY}
<header class="site-head"><div class="inner"><a href="/">OPCGvault</a><nav><a href="/diagnosis/">リーダー診断</a><a href="/meta/">リーダー別優勝報告</a><a href="/?tab=meta">環境タブ</a></nav></div></header>
<main class="wrap">${body}</main>
<footer><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:12px;"><a href="https://youtube.com/@opcgvault" target="_blank" rel="noopener" onclick="window.dataLayer=window.dataLayer||[];window.dataLayer.push({event:'youtube_link_click',source:'footer'});if(typeof gtag==='function')gtag('event','youtube_link_click',{source:'footer'});" style="display:inline-flex;align-items:center;gap:7px;padding:10px 16px;border-radius:6px;background:#e62117;color:#fff;font-weight:bold;font-size:14px;text-decoration:none;"><span aria-hidden="true">▶</span>YouTube</a><a href="https://x.com/OPCGvault" target="_blank" rel="noopener" onclick="window.dataLayer=window.dataLayer||[];window.dataLayer.push({event:'x_link_click',source:'footer'});if(typeof gtag==='function')gtag('event','x_link_click',{source:'footer'});" style="display:inline-flex;align-items:center;gap:7px;padding:10px 16px;border-radius:6px;background:#000;color:#fff;font-weight:bold;font-size:14px;text-decoration:none;"><span aria-hidden="true">𝕏</span>@OPCGvault</a></div>OPCGvaultはワンピースカードゲームの非公式ファンサイトです。優勝報告は公開投稿をもとに集計しています。</footer>
${CTA_SCRIPT}
</body>
</html>
`;
}
function leaderBadge(leader,cards) {
  const color=cards.get(leader.leaderId)?.color || '';
  const cols=[...color].filter(c=>COLOR_HEX[c]).slice(0,2).map(c=>COLOR_HEX[c]);
  const bg=cols.length===2 ? `linear-gradient(90deg,${cols[0]} 0 50%,${cols[1]} 50% 100%)` : (cols[0]||'#666');
  return `<span class="badge" style="background:${bg}">${esc(leader.name)}</span>`;
}
function periodStats(reports,leaderId,anchor) {
  const periods=[
    ['直近7日',dateAdd(anchor,-6),anchor],
    ['直近30日',dateAdd(anchor,-29),anchor],
    ['全期間',reports[0].date,anchor]
  ];
  return periods.map(([label,from,to])=>{
    const all=reports.filter(r=>r.date>=from&&r.date<=to);
    const mine=all.filter(r=>r.leaderId===leaderId);
    return {label,from,to,count:mine.length,total:all.length,share:pct(mine.length,all.length)};
  });
}
function commonCards(leaderReports,cards) {
  const recipes=leaderReports.filter(r=>r.deck.length);
  const stats=new Map();
  for (const r of recipes) {
    const seen=new Set();
    for (const d of r.deck) {
      const s=stats.get(d.id)||{id:d.id,decks:0,copies:0};
      if (!seen.has(d.id)) { s.decks++; seen.add(d.id); }
      s.copies+=d.count; stats.set(d.id,s);
    }
  }
  return [...stats.values()].sort((a,b)=>b.decks-a.decks||b.copies-a.copies||a.id.localeCompare(b.id)).slice(0,10)
    .map(s=>({...s,name:cards.get(s.id)?.name||s.id,avg:(s.copies/s.decks).toFixed(1),recipes:recipes.length}));
}
function reportHtml(r,leader) {
  const xUrl=r.sourceUrl || (r.postId ? `https://x.com/i/status/${encodeURIComponent(r.postId)}` : '');
  return `<article class="report">
<div><strong>${fmtDate(r.date)}</strong> <span class="muted">${esc(r.eventName||'フラッグシップバトル')} / ${r.participants ? `${r.participants}人参加` : '参加人数不明'}${r.deck.length ? '' : ' / レシピは出典先で確認'}</span></div>
<div class="actions">
${r.deck.length ? `<a class="btn" href="/?meta_report=${encodeURIComponent(r.reportId)}" data-leader-deck-load data-leader-id="${esc(leader.leaderId)}" data-report-id="${esc(r.reportId)}">この優勝デッキを読み込む</a>` : ''}
${xUrl ? `<a class="sub-btn" href="${esc(xUrl)}" target="_blank" rel="noopener noreferrer">Xで見る</a>` : ''}
${r.recipeSourceUrl ? `<a class="sub-btn" href="${esc(r.recipeSourceUrl)}" target="_blank" rel="noopener noreferrer">レシピ出典</a>` : ''}
</div></article>`;
}
function deckDetails(r,cards,cardPageIds=new Set()) {
  const rows=[...r.deck].sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id))
    .map(d=>`<li>${cardPageIds.has(d.id) ? `<a href="/meta/cards/${d.id.toLowerCase()}/">${esc(cards.get(d.id)?.name||d.id)}</a>` : esc(cards.get(d.id)?.name||d.id)} <span class="muted">[${esc(d.id)}]</span> × ${d.count}</li>`).join('');
  return `<details><summary>${fmtDate(r.date)} 優勝レシピ（50枚）</summary><ul class="deck-list">${rows}</ul></details>`;
}


const CARDS_CTA = `<a class="cards-cta" href="/meta/cards/?utm_source=meta&utm_medium=leader_pages">
<div class="kicker">NEW｜カード別データ</div>
<div class="title">カード別 優勝レシピ採用ランキング</div>
<div class="desc">優勝レシピによく入っているカードを、採用デッキ数の多い順に確認できます。</div>
<span class="btn">ランキングを見る →</span>
</a>`;

// ---- No.27: リーダー別 定番枠・自由枠マップ ----
// 定番枠 = 3枚以上入っているデッキが95%以上 (goda 2027-01-01)。
// 準定番 = 定番以外で採用率50%以上。自由枠 = 採用率50%未満
// (2デッキ以上を本表示、1デッキのみ折りたたみ)。
// 集計は直近56日、登録済み優勝レシピ5件以上のリーダーのみ掲載。
// 全期間登録5件以上のリーダーは、直近56日が5件未満でも集計休止
// ページ (noindex) を残してURLを消さない。
const CORE_WINDOW_DAYS = 56;
const CORE_MIN_DECKS = 5;
function coreStats(leader, anchor, cards) {
  const from = dateAdd(anchor, -(CORE_WINDOW_DAYS - 1));
  const registeredAll = leader.reports.filter(r => r.deck.length);
  const registered = registeredAll.filter(r => r.date >= from && r.date <= anchor);
  const n = registered.length;
  const stats = new Map();
  for (const r of registered) {
    for (const d of r.deck) {
      const st = stats.get(d.id) || {id:d.id, decks:0, copies:0, hist:new Map()};
      st.decks++; st.copies += d.count;
      st.hist.set(d.count, (st.hist.get(d.count) || 0) + 1);
      stats.set(d.id, st);
    }
  }
  const arr = [...stats.values()].map(st => {
    const c = cards.get(st.id) || {};
    const mode = [...st.hist.entries()].sort((a,b)=>b[1]-a[1]||b[0]-a[0])[0][0];
    const ge3 = [...st.hist.entries()].filter(([k])=>k>=3).reduce((a,[,v])=>a+v,0);
    return {...st, name:c.name||st.id, color:c.color||'-', cost:c.cost||'-',
      rate:n?st.decks/n:0, ge3, ge3Rate:n?ge3/n:0, mode,
      histLabel:[...st.hist.entries()].sort((a,b)=>b[0]-a[0]).map(([k,v])=>`${k}枚×${v}`).join(' / ')};
  }).sort((a,b)=>b.rate-a.rate||b.copies-a.copies||a.id.localeCompare(b.id));
  return {from, n, registeredAll:registeredAll.length,
    core:arr.filter(x=>x.ge3Rate>=0.95),
    semi:arr.filter(x=>x.ge3Rate<0.95&&x.rate>=0.5),
    flex:arr.filter(x=>x.rate<0.5&&x.decks>=2),
    rare:arr.filter(x=>x.rate<0.5&&x.decks<2)};
}
function coreCtaHtml(leader, core, source) {
  if (!core || core.n < CORE_MIN_DECKS) return '';
  return `<a class="core-cta" href="/meta/${leader.slug}/core/" data-core="map" data-leader-id="${esc(leader.leaderId)}" data-source="${esc(source)}" data-base-decks="${core.n}">
<div class="kicker">NEW｜定番枠・自由枠</div>
<div class="title">${esc(leader.name)} 定番枠・自由枠マップ</div>
<div class="desc">直近${CORE_WINDOW_DAYS}日の優勝レシピ${core.n}件から、3枚以上でほぼ全件に入る定番枠${core.core.length}種と、構築で分かれる自由枠を分けました。</div>
<span class="btn">マップを見る →</span>
</a>`;
}
function coreRowHtml(x, leader, core, band, color, cardPageIds) {
  const img = `https://wsrv.nl/?url=${encodeURIComponent(`https://www.onepiece-cardgame.com/images/cardlist/card/${x.id}.png`)}&w=120&output=webp&q=80`;
  const nameHtml = cardPageIds.has(x.id)
    ? `<a href="/meta/cards/${x.id.toLowerCase()}/" data-core="card" data-leader-id="${esc(leader.leaderId)}" data-card-id="${esc(x.id)}" data-band="${band}" data-base-decks="${core.n}">${esc(x.name)}</a>`
    : esc(x.name);
  const addCount = Math.min(4, x.mode);
  return `<div class="co-row"><img class="co-img" src="${esc(img)}" alt="${esc(x.name)}（${esc(x.id)}）" width="120" height="168" loading="lazy" referrerpolicy="no-referrer"><div><div class="co-name">${nameHtml}</div><div class="co-meta">${esc(x.id)} / ${esc(x.color)} / コスト${esc(x.cost)}・最頻${x.mode}枚（${esc(x.histLabel)}）</div><div class="co-bar"><i style="width:${pct(x.decks,core.n)}%;background:${color}"></i></div></div><div class="core-rate"><strong>${x.decks}/${core.n}デッキ</strong><div class="co-meta">採用率${Math.round(x.rate*100)}%</div><a class="co-add" href="/?add_card=${encodeURIComponent(x.id)}&amp;add_count=${addCount}&amp;from_leader=${encodeURIComponent(leader.leaderId)}" data-core="add" data-leader-id="${esc(leader.leaderId)}" data-card-id="${esc(x.id)}" data-band="${band}" data-base-decks="${core.n}" data-add-count="${addCount}">${addCount}枚追加</a></div></div>`;
}
function coreBandHtml(title, note, list, leader, core, band, color, cardPageIds) {
  if (!list.length) return `<section class="card"><h2>${title}</h2><p class="muted">${note}</p><p>この帯に入るカードはありませんでした。</p></section>`;
  const modeSum = list.reduce((a,x)=>a+x.mode,0);
  return `<section class="card"><h2>${title}（${list.length}種・最頻枚数の合計${modeSum}枚）</h2><p class="muted">${note}</p>
${list.map(x=>coreRowHtml(x,leader,core,band,color,cardPageIds)).join('')}</section>`;
}

function cardStats(reports, cards, anchor) {
  const from28 = dateAdd(anchor, -27);
  const registered = reports.filter(r => r.deck.length);
  const registered28 = registered.filter(r => r.date >= from28);
  const leaderRegistered = new Map();
  for (const r of registered) leaderRegistered.set(r.leaderId, (leaderRegistered.get(r.leaderId) || 0) + 1);
  const stats = new Map();
  for (const r of registered) {
    const seen = new Set();
    for (const d of r.deck) {
      let s = stats.get(d.id);
      if (!s) {
        s = { id: d.id, decks: 0, copies: 0, decks28: 0, copies28: 0, latest: '', leaders: new Map(), copyHist: new Map(), reports: [], co: new Map() };
        stats.set(d.id, s);
      }
      if (!seen.has(d.id)) {
        seen.add(d.id);
        s.decks++;
        if (r.date >= from28) s.decks28++;
        const lg = s.leaders.get(r.leaderId) || { leaderId: r.leaderId, name: r.leader, decks: 0, copies: 0 };
        lg.decks++; lg.copies += d.count; s.leaders.set(r.leaderId, lg);
        s.copyHist.set(d.count, (s.copyHist.get(d.count) || 0) + 1);
        s.reports.push({ report: r, count: d.count });
        if (r.date > s.latest) s.latest = r.date;
      }
      s.copies += d.count;
      if (r.date >= from28) s.copies28 += d.count;
    }
  }
  // Co-occurrence (No.24): within each registered recipe, every pair of
  // distinct cards co-occurs once. Counts only; no effect-text inference.
  for (const r of registered) {
    const uniq = [...new Map(r.deck.map(d => [d.id, d])).values()];
    for (const a of uniq) {
      const sa = stats.get(a.id); if (!sa) continue;
      for (const b of uniq) {
        if (b.id === a.id) continue;
        const e = sa.co.get(b.id) || { id: b.id, decks: 0, copies: 0 };
        e.decks++; e.copies += b.count; sa.co.set(b.id, e);
      }
    }
  }
  const all = [...stats.values()]
    .filter(s => cards.get(s.id)?.type !== 'リーダー')
    .sort((a, b) => b.decks28 - a.decks28 || b.decks - a.decks || b.copies - a.copies || a.id.localeCompare(b.id));
  const generated = all.filter(s => s.decks >= 3);
  const indexableIds = new Set(generated.filter(s => s.decks >= 5 && s.decks28 >= 2).slice(0, 100).map(s => s.id));
  for (const s of generated) s.indexable = indexableIds.has(s.id);
  return { generated, stats, registered: registered.length, registered28: registered28.length, from28, leaderRegistered, registeredFrom: registered[0]?.date || '', registeredTo: registered.at(-1)?.date || '' };
}

// ---- No.30: 弾別 収録カード＋優勝レシピ採用数ページ ----
// 弾の判定はカードID接頭辞のみ (配信データに弾名・レアリティ・発売日はない)。
// 再録・パラレルは同じカードIDで合算され、元のIDの弾にだけ出る。
// STの一部は新規カードのみマスターに入っているため、収録一覧と断定しない。
const SET_RELEASE = { 'EB06':'2027-01-30', 'OP19':'2027-02-27' };
const SET_INCOMPLETE_ST = new Set(['ST11','ST15','ST16','ST17','ST18','ST19','ST20','ST23','ST24','ST25','ST26','ST27','ST28','ST31','ST32','ST33','ST34','ST35','ST36']);
const jstToday = () => new Date(Date.now() + 9*60*60*1000).toISOString().slice(0,10);
function setCategory(prefix) {
  if (prefix.startsWith('OP')) return 'booster';
  if (prefix.startsWith('EB')) return 'extra';
  if (prefix.startsWith('ST')) return 'start';
  if (prefix === 'P') return 'promo';
  return 'other';
}
function buildSets(cards, cardData, reports, leaders) {
  const today = jstToday();
  const leaderWins = new Map(), leaderReg = new Map();
  for (const r of reports) leaderWins.set(r.leaderId, (leaderWins.get(r.leaderId)||0)+1);
  for (const r of reports) if (r.deck.length) leaderReg.set(r.leaderId, (leaderReg.get(r.leaderId)||0)+1);
  const leaderSlug = new Map(leaders.map(l=>[l.leaderId,l.slug]));
  const groups = new Map();
  for (const c of cards.values()) {
    const prefix = c.id.split('-')[0];
    if (!groups.has(prefix)) groups.set(prefix, []);
    groups.get(prefix).push(c);
  }
  const sets = [...groups.entries()].map(([prefix, list]) => {
    list.sort((a,b)=>a.id.localeCompare(b.id));
    const cat = setCategory(prefix);
    const release = SET_RELEASE[prefix] || '';
    const incomplete = SET_INCOMPLETE_ST.has(prefix);
    const indexable = cat==='booster'||cat==='extra'||cat==='other' ? true
      : cat==='start' ? (list.length>=15 && !incomplete) : false;
    const rows = list.map(c => {
      const st = cardData.stats.get(c.id);
      return { card:c, decks:st?.decks||0, decks28:st?.decks28||0,
        avg:st&&st.decks ? st.copies/st.decks : 0,
        leaderWins:leaderWins.get(c.id)||0, leaderReg:leaderReg.get(c.id)||0,
        leaderSlug:leaderSlug.get(c.id)||'' };
    });
    const adopted = rows.filter(r=>r.card.type!=='リーダー' && r.decks>0);
    const top = [...adopted].sort((a,b)=>b.decks28-a.decks28||b.decks-a.decks)[0] || null;
    return { prefix, slug:prefix==='P'?'promo':prefix.toLowerCase(),
      label:prefix==='P'?'プロモーション':prefix, cat, release,
      preRelease: !!release && today < release, incomplete, indexable,
      cards:list, rows, adoptedCount:adopted.length, top };
  });
  const catOrder = {extra:0, booster:1, start:2, other:3, promo:4};
  const num = p => Number(p.replace(/\D/g,'')) || 0;
  sets.sort((a,b)=>catOrder[a.cat]-catOrder[b.cat] || num(b.prefix)-num(a.prefix) || b.prefix.localeCompare(a.prefix));
  return { sets, today };
}
function setRowHtml(row, set, cardPageIds, order) {
  const c = row.card;
  const img = `https://wsrv.nl/?url=${encodeURIComponent(`https://www.onepiece-cardgame.com/images/cardlist/card/${c.id}.png`)}&w=120&output=webp&q=80`;
  const isLeader = c.type === 'リーダー';
  const nameHtml = isLeader
    ? (row.leaderSlug ? `<a href="/meta/${row.leaderSlug}/" data-set="card" data-set-id="${esc(set.prefix)}" data-card-id="${esc(c.id)}" data-decks-all="${row.leaderWins}">${esc(c.name)}</a>` : esc(c.name))
    : (cardPageIds.has(c.id) ? `<a href="/meta/cards/${c.id.toLowerCase()}/" data-set="card" data-set-id="${esc(set.prefix)}" data-card-id="${esc(c.id)}" data-decks-all="${row.decks}" data-decks-28="${row.decks28}">${esc(c.name)}</a>` : esc(c.name));
  const spec = isLeader
    ? `${esc(c.id)} / ${esc(c.color)} / リーダー・ライフ${esc(c.life||'-')}・パワー${esc(c.power||'-')}`
    : `${esc(c.id)} / ${esc(c.color)} / ${esc(c.type)}・コスト${esc(c.cost||'-')}${c.type==='キャラ' ? `・パワー${esc(c.power||'-')}・カウンター${esc(c.counter||'-')}` : ''}`;
  let adoptHtml;
  if (isLeader) {
    adoptHtml = `<div class="set-adopt"><b>${row.leaderWins}件</b><div class="co-meta">優勝報告</div><div class="co-meta">登録済みレシピ ${row.leaderReg}件</div><a class="co-add" href="/?set_leader=${encodeURIComponent(c.id)}&amp;from_set=${encodeURIComponent(set.prefix)}" data-set="leader" data-set-id="${esc(set.prefix)}" data-card-id="${esc(c.id)}" data-decks-all="${row.leaderWins}">このリーダーで組む</a></div>`;
  } else {
    const addCount = row.decks ? Math.min(4, Math.max(1, Math.round(row.avg))) : 1;
    adoptHtml = `<div class="set-adopt"><b class="${row.decks?'':'zero'}">直近28日 ${row.decks28}デッキ</b><div class="co-meta">全期間 ${row.decks}デッキ${row.decks ? `・平均${row.avg.toFixed(1)}枚` : ''}</div><a class="co-add" href="/?add_card=${encodeURIComponent(c.id)}&amp;add_count=${addCount}&amp;from_set=${encodeURIComponent(set.prefix)}" data-set="add" data-set-id="${esc(set.prefix)}" data-card-id="${esc(c.id)}" data-decks-all="${row.decks}" data-decks-28="${row.decks28}" data-add-count="${addCount}">${addCount}枚追加</a></div>`;
  }
  const colorHex = {'赤':'#c0392b','緑':'#27ae60','青':'#2471a3','紫':'#7d3c98','黒':'#2c3e50','黄':'#b7950b'};
  const cols = String(c.color||'').split('/').map(x=>colorHex[x.trim()]||'#888');
  const phBg = cols.length>1 ? `linear-gradient(90deg,${cols[0]} 0 50%,${cols[1]} 50% 100%)` : cols[0];
  const imgHtml = set.preRelease
    ? `<div class="set-ph" style="background:${phBg}" role="img" aria-label="${esc(c.name)}（${esc(c.id)}）">${c.id.split('-').map(esc).join('<br>')}</div>`
    : `<img class="co-img" src="${esc(img)}" alt="${esc(c.name)}（${esc(c.id)}）" width="120" height="168" loading="lazy" referrerpolicy="no-referrer">`;
  return `<div class="set-row" data-search="${esc((c.name+' '+c.id).toLowerCase())}" data-order="${order}" data-decks28="${row.decks28}" data-decks="${row.decks}">${imgHtml}<div><div class="co-name">${nameHtml}</div><div class="co-meta">${spec}</div>${c.effect && c.effect!=='-' ? `<div class="set-effect">${esc(c.effect)}</div>` : ''}</div>${adoptHtml}</div>`;
}
const SET_SORT_SCRIPT = `<script>
(function(){
  var input=document.getElementById('set-filter');
  var list=document.getElementById('set-list');
  var rows=Array.prototype.slice.call(list.querySelectorAll('.set-row'));
  var count=document.getElementById('set-filter-count');
  function apply(){
    var q=input.value.trim().toLowerCase(); var shown=0;
    rows.forEach(function(row){ var hit=!q||row.getAttribute('data-search').indexOf(q)!==-1; row.style.display=hit?'':'none'; if(hit)shown++; });
    count.textContent=q?shown+'枚を表示中':'';
  }
  input.addEventListener('input',apply);
  document.querySelectorAll('.set-sort').forEach(function(btn){
    btn.addEventListener('click',function(){
      document.querySelectorAll('.set-sort').forEach(function(b){b.classList.remove('active');});
      btn.classList.add('active');
      var key=btn.getAttribute('data-sort');
      rows.sort(function(a,b){
        if(key==='order') return Number(a.getAttribute('data-order'))-Number(b.getAttribute('data-order'));
        return Number(b.getAttribute('data-'+key))-Number(a.getAttribute('data-'+key)) || Number(a.getAttribute('data-order'))-Number(b.getAttribute('data-order'));
      }).forEach(function(row){ list.appendChild(row); });
    });
  });
})();
</script>`;

function cardReportHtml(entry, cardId) {
  const r = entry.report;
  const xUrl = r.sourceUrl || (r.postId ? `https://x.com/i/status/${encodeURIComponent(r.postId)}` : '');
  return `<article class="report">
<div><strong>${fmtDate(r.date)}</strong> <span class="muted">${esc(r.eventName || 'フラッグシップバトル')} / ${esc(r.leader)} / ${r.participants ? `${r.participants}人参加` : '参加人数不明'} / このカード ${entry.count}枚採用</span></div>
<div class="actions">
<a class="btn" href="/?meta_report=${encodeURIComponent(r.reportId)}" data-leader-deck-load data-card-id="${esc(cardId)}" data-report-id="${esc(r.reportId)}">この優勝デッキを読み込む</a>
${xUrl ? `<a class="sub-btn" href="${esc(xUrl)}" target="_blank" rel="noopener noreferrer">Xで見る</a>` : ''}
${r.recipeSourceUrl ? `<a class="sub-btn" href="${esc(r.recipeSourceUrl)}" target="_blank" rel="noopener noreferrer">レシピ出典</a>` : ''}
</div></article>`;
}

async function loadInputs(args) {
  if (args.meta || args.cards) {
    if (!args.meta || !args.cards) throw new Error('Fixture mode requires both --meta and --cards');
    return {
      meta:JSON.parse(await readFile(args.meta,'utf8')),
      cards:JSON.parse(await readFile(args.cards,'utf8'))
    };
  }
  const res=await fetch(args.apiUrl,{headers:{accept:'application/json'}});
  if (!res.ok) throw new Error(`Apps Script fetch failed: HTTP ${res.status}`);
  const data=await res.json();
  return {meta:data,cards:data};
}

// ---- Japan vs Global + Tier fallback (weekly regeneration) ----
const JVG_COLORS = {'赤':'#e53935','緑':'#4caf50','青':'#1e88e5','紫':'#7b1fa2','黒':'#333333','黄':'#f9a825'};
const jpDateLabel = iso => { const [y,m,d]=iso.split('-').map(Number); return `${y}年${m}月${d}日`; };
const jpPeriodLabel = (from,to) => from.slice(0,4)===to.slice(0,4)
  ? `${jpDateLabel(from)}〜${Number(to.slice(5,7))}月${Number(to.slice(8,10))}日`
  : `${jpDateLabel(from)}〜${jpDateLabel(to)}`;
function leaderDisplayName(id, reports, cards) {
  const r=[...reports].reverse().find(x=>x.leaderId===id);
  if (r) return r.leader;
  const c=cards.get(id);
  if (!c) return id;
  const colors=[...c.color].filter(ch=>JVG_COLORS[ch]).join('');
  return colors && !c.name.startsWith(colors) ? colors+c.name : c.name;
}
function leaderColors(id, cards, palette) {
  const c=cards.get(id);
  const cols=[...(c?.color||'')].filter(ch=>palette[ch]).slice(0,2).map(ch=>palette[ch]);
  return cols.length?cols:['#666666'];
}
async function fetchGlobalStats(start, anchor, cards) {
  const res=await fetch('https://play.limitlesstcg.com/api/tournaments?game=OP&limit=200',{headers:{accept:'application/json'}});
  if (!res.ok) throw new Error(`Limitless tournaments HTTP ${res.status}`);
  const tournaments=await res.json();
  if (!Array.isArray(tournaments) || !tournaments.length) throw new Error('Limitless tournaments empty');
  const oldest=String(tournaments.at(-1).date||'').slice(0,10);
  if (oldest>start) throw new Error(`Limitless list does not reach ${start} (oldest ${oldest})`);
  const knownSets=new Set([...cards.keys()].map(id=>id.split('-')[0]));
  const targets=tournaments.filter(t=>{
    const date=String(t.date||'').slice(0,10);
    return date>=start && date<=anchor && Number(t.players)>=32;
  });
  if (!targets.length) throw new Error('No overseas tournaments in period');
  const counts=new Map(); const wins=new Map(); let total=0; let used=0; const dates=[];
  for (const t of targets) {
    // Exclude pre-release formats: set tag in the name that is not in the card master.
    const tags=[...String(t.name||'').matchAll(/\[([A-Z]{2}\d{2})/g)].map(m=>m[1]);
    if (tags.some(tag=>!knownSets.has(tag))) continue;
    const sres=await fetch(`https://play.limitlesstcg.com/api/tournaments/${t.id}/standings`,{headers:{accept:'application/json'}});
    if (!sres.ok) throw new Error(`Limitless standings HTTP ${sres.status}`);
    const standings=await sres.json();
    if (!Array.isArray(standings) || !standings.length) continue;
    // Exclude tournaments using cards not yet in the card master (pre-release).
    let preRelease=false;
    for (const row of standings) {
      const dl=row.decklist;
      if (!dl) continue;
      const all=[dl.leader,...(dl.character||[]),...(dl.event||[]),...(dl.stage||[])].filter(Boolean);
      if (all.some(c=>c.set && c.number && !cards.has(`${c.set}-${c.number}`))) { preRelease=true; break; }
    }
    if (preRelease) continue;
    let counted=0;
    for (const row of standings) {
      const id=String(row.deck?.id||'').trim();
      if (!id || !cards.has(id)) continue;
      counts.set(id,(counts.get(id)||0)+1); counted++;
      if (Number(row.placing)===1) wins.set(id,(wins.get(id)||0)+1);
    }
    if (!counted) continue;
    total+=counted; used++; dates.push(String(t.date).slice(0,10));
  }
  if (!used || !total) throw new Error('No usable overseas tournaments');
  dates.sort();
  return {counts,wins,total,tournaments:used,from:dates[0],to:dates.at(-1)};
}
async function buildJapanVsGlobal(args, reports, cards, anchor, lastUpdated) {
  const start=dateAdd(anchor,-27);
  const recent=reports.filter(r=>r.date>=start&&r.date<=anchor);
  const jpCounts=new Map();
  for (const r of recent) jpCounts.set(r.leaderId,(jpCounts.get(r.leaderId)||0)+1);
  const global=await fetchGlobalStats(start,anchor,cards);
  const toLeaders=(counts)=>[...counts.entries()].map(([id,count])=>({
    leader_id:id,name:leaderDisplayName(id,reports,cards),colors:leaderColors(id,cards,JVG_COLORS),count
  })).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja'));
  const jpLeaders=toLeaders(jpCounts);
  const osLeaders=toLeaders(global.counts);
  const data={
    japan:{periodLabel:jpPeriodLabel(start,anchor),totalLabel:`優勝報告 ${recent.length}件`,total:recent.length,leaders:jpLeaders},
    overseas:{periodLabel:jpPeriodLabel(global.from,global.to),totalLabel:`${global.tournaments}大会・参加者 ${global.total}人`,total:global.total,leaders:osLeaders}
  };
  const jpTop4=jpLeaders.slice(0,4), osTop4=osLeaders.slice(0,4);
  const overlap=jpTop4.filter(l=>osTop4.some(o=>o.leader_id===l.leader_id));
  const share=(l,total)=>(l.count/total*100).toFixed(1);
  const diffs=osLeaders.map(l=>{
    const jp=jpLeaders.find(j=>j.leader_id===l.leader_id);
    return {l,os:Number(share(l,global.total)),jp:jp?Number(share(jp,recent.length)):0};
  }).sort((a,b)=>(b.os-b.jp)-(a.os-a.jp)).slice(0,2);
  const winTop=[...global.wins.entries()].sort((a,b)=>b[1]-a[1])[0];
  const highlights=[
    overlap.length===4
      ? `<li><b>上位4リーダーは日・海外で完全一致。</b>${jpTop4.map(l=>esc(l.name)).join('、')}が両方で上位4位を占めています。ただし順番は違います。</li>`
      : `<li><b>上位4リーダーのうち${overlap.length}リーダーが日・海外で一致。</b>日本は${jpTop4.map(l=>esc(l.name)).join('、')}、海外は${osTop4.map(l=>esc(l.name)).join('、')}が上位です。</li>`,
    `<li><b>日本は${esc(jpLeaders[0].name)}が首位です。</b>優勝報告内シェアは${jpLeaders.slice(0,3).map(l=>`${esc(l.name)}${share(l,recent.length)}%`).join('、')}と並んでいます。</li>`,
    `<li><b>海外では${diffs.map(d=>esc(d.l.name)).join('と')}も多め。</b>参加者シェアは${diffs.map(d=>`${esc(d.l.name)}${d.os.toFixed(1)}%`).join('・')}で、日本の優勝報告内シェア（${diffs.map(d=>`${d.jp.toFixed(1)}%`).join('・')}）より上位に入っています。</li>`
  ].join('\n      ');
  const winnerNote=winTop
    ? `海外の優勝回数は${global.tournaments}大会中、${esc(leaderDisplayName(winTop[0],reports,cards))}が${winTop[1]}回で最多でした。最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新`
    : `最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新`;
  const ogDesc=`日本のフラッグシップバトル優勝報告${recent.length}件と、海外オンライン大会${global.tournaments}大会・参加者${global.total}人のリーダーを並べて比較。`;
  const existing=await readFile(path.join(path.resolve(args.out),'meta','japan-vs-global','index.html'),'utf8');
  let html=existing
    .replace(/<meta property="og:description" content="[^"]*">/,`<meta property="og:description" content="${esc(ogDesc)}">`)
    .replace(/<p class="note" style="margin:10px 0 0">[\s\S]*?<\/p>/,`<p class="note" style="margin:10px 0 0">${winnerNote}</p>`)
    .replace(/<ul class="points">[\s\S]*?<\/ul>/,`<ul class="points">\n      ${highlights}\n    </ul>`)
    .replace(/<script id="meta-data" type="application\/json">[\s\S]*?<\/script>/,`<script id="meta-data" type="application/json">\n${JSON.stringify(data,null,2)}\n</script>`);
  if (html===existing || !html.includes(`"total": ${recent.length}`)) throw new Error('japan-vs-global template replacement failed');
  return {html,summary:{japan:{from:start,to:anchor,total:recent.length,top:jpLeaders.slice(0,4).map(l=>[l.name,l.count])},
    overseas:{from:global.from,to:global.to,tournaments:global.tournaments,total:global.total,top:osLeaders.slice(0,4).map(l=>[l.name,l.count])}}};
}
async function main() {
  const args=parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`Usage:
  node scripts/generate-leader-pages.mjs --meta work/meta_reports.json --cards work/cardmaster.json --out dist
  node scripts/generate-leader-pages.mjs --out . --merge [--api-url URL] [--base-url URL]`);
    return;
  }
  const input=await loadInputs(args);
  const cards=normalizeCards(input.cards);
  if (!args.meta && cards.size < 2500) throw new Error(`Card master too small (${cards.size}); keeping existing pages`);
  const reports=normalizeReports(input.meta,cards);
  const anchor=reports.at(-1).date;
  const lastUpdated=reports.map(r=>r.collectedAt).filter(Boolean).sort().at(-1)||anchor;
  const groups=new Map();
  for (const r of reports) {
    if (!groups.has(r.leaderId)) groups.set(r.leaderId,{leaderId:r.leaderId,name:r.leader,reports:[]});
    groups.get(r.leaderId).reports.push(r);
  }
  const leaders=[...groups.values()].map(l=>{
    const recipes=l.reports.filter(r=>r.deck.length || r.recipeSourceUrl);
    const loadableRecipes=l.reports.filter(r=>r.deck.length);
    const en=LEADER_EN[l.leaderId]||l.leaderId;
    return {...l,recipes,loadableRecipes,recipeCount:recipes.length,loadableRecipeCount:loadableRecipes.length,en,slug:`${slugify(en)}-${l.leaderId.toLowerCase()}`,
      indexable:l.reports.length>=3&&loadableRecipes.length>=2,
      latest:l.reports.at(-1).date};
  }).sort((a,b)=>b.reports.length-a.reports.length||b.recipeCount-a.recipeCount||a.name.localeCompare(b.name,'ja'));

  const cardData=cardStats(reports,cards,anchor);
  for (const leader of leaders) leader.core=coreStats(leader,anchor,cards);
  const coreLeaders=leaders.filter(l=>l.core.registeredAll>=CORE_MIN_DECKS);
  const coreActive=coreLeaders.filter(l=>l.core.n>=CORE_MIN_DECKS);
  const cardPageIds=new Set(cardData.generated.map(s=>s.id));
  const { sets, today: setsToday } = buildSets(cards, cardData, reports, leaders);
  const setByPrefix = new Map(sets.map(s=>[s.prefix,s]));
  const leaderSlugById=new Map(leaders.map(l=>[l.leaderId,l.slug]));
  const files=new Map();
  const indexCards=leaders.map(l=>`<a class="leader-link" href="/meta/${l.slug}/">${leaderBadge(l,cards)}<br><span class="muted">優勝報告 ${l.reports.length}件 / レシピ ${l.recipeCount}件<br>最新 ${fmtDate(l.latest)}</span></a>`).join('\n');
  files.set('meta/index.html',shell({
    title:'リーダー別 フラシ優勝レシピ・優勝報告 | OPCGvault',
    description:`ワンピースカードのフラッグシップバトル優勝報告をリーダー別に集計。${fmtDate(reports[0].date)}〜${fmtDate(anchor)}の優勝報告${reports.length}件から、優勝レシピと定番カードを確認できます。`,
    canonical:`${args.baseUrl}/meta/`,ogImage:`${args.baseUrl}/icon.png`,
    body:`<section class="card"><h1>リーダー別 フラシ優勝レシピ・優勝報告</h1>
<p class="lead">フラッグシップバトルの優勝報告をリーダー別にまとめています。対象期間は${fmtDate(reports[0].date)}〜${fmtDate(anchor)}、優勝報告は${reports.length}件です。</p>
<p class="muted">公開投稿で確認できた優勝報告の集計であり、全大会の結果ではありません。最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新</p>
<p><a href="/?tab=meta">OPCGvaultの環境タブで全体のランキングを見る</a> / <a href="/meta/sets/" data-set="page" data-source="meta_index">弾別 収録カード一覧を見る</a></p></section>
${DIAGNOSIS_CTA}
${CARDS_CTA}
${coreActive.length ? `<a class="core-cta" href="/meta/core/" data-core="map" data-source="meta_index" data-base-decks="0">
<div class="kicker">NEW｜定番枠・自由枠</div>
<div class="title">リーダー別 定番枠・自由枠マップ</div>
<div class="desc">優勝レシピの採用率から、まずそろえる定番枠と、環境や好みで選ぶ自由枠をリーダーごとに分けました。</div>
<span class="btn">マップを見る →</span>
</a>` : ''}
${NINJA_AD}
<section class="card"><h2>リーダー一覧</h2><div class="leader-grid">${indexCards}</div></section>
${MERCARI_AD}`
  }));

  for (const leader of leaders) {
    const stats=periodStats(reports,leader.leaderId,anchor);
    const common=commonCards(leader.reports,cards);
    const latestRecipes=[...leader.recipes].sort((a,b)=>b.date.localeCompare(a.date)||b.reportId.localeCompare(a.reportId));
    const officialImage=`https://www.onepiece-cardgame.com/images/cardlist/card/${leader.leaderId}.png`;
    const image=`https://wsrv.nl/?url=${encodeURIComponent(officialImage)}&w=360&output=webp&q=80`;
    const canonical=`${args.baseUrl}/meta/${leader.slug}/`;
    const title=`${leader.name} フラシ優勝レシピ・優勝報告 | OPCGvault`;
    const description=`${leader.name}（${leader.leaderId}）のフラッグシップバトル優勝報告${leader.reports.length}件、優勝レシピ${leader.recipeCount}件を掲載。直近の優勝報告数、優勝報告内シェア、定番カードを確認できます。`;
    const statRows=stats.map(s=>`<tr><th>${s.label}</th><td>${fmtDate(s.from)}〜${fmtDate(s.to)}</td><td><strong>${s.count}件</strong></td><td>${s.share}%<br><span class="muted">母数 ${s.total}件</span></td></tr>`).join('');
    const commonRows=common.length ? common.map((c,i)=>`<tr><td>${i+1}</td><td>${cardPageIds.has(c.id) ? `<a href="/meta/cards/${c.id.toLowerCase()}/">${esc(c.name)}</a>` : esc(c.name)}<br><span class="muted">${esc(c.id)}</span></td><td>${c.decks}/${c.recipes}デッキ</td><td>平均${c.avg}枚</td></tr>`).join('') : '<tr><td colspan="4">レシピ掲載後に集計します。</td></tr>';
    const otherLinks=leaders.filter(l=>l.leaderId!==leader.leaderId).map(l=>`<a class="chip" href="/meta/${l.slug}/">${esc(l.name)}（${l.reports.length}件）</a>`).join('');
    const body=`<article>
<section class="card"><div class="hero">
<img class="leader-img" src="${esc(image)}" alt="${esc(leader.name)}（${esc(leader.leaderId)}）のリーダーカード" width="360" height="503" loading="eager" referrerpolicy="no-referrer">
<div>${leaderBadge(leader,cards)}<h1>${esc(leader.name)} フラシ優勝レシピ・優勝報告</h1>
<p class="lead">${esc(leader.name)}（${esc(leader.leaderId)}）のフラッグシップバトル優勝報告と、確認できた優勝レシピをまとめています。</p>
</div></div>
<div class="stats">
<div class="stat"><b>${leader.reports.length}件</b><span>優勝報告</span></div>
<div class="stat"><b>${leader.recipeCount}件</b><span>レシピ掲載</span></div>
<div class="stat"><b>${fmtDate(leader.latest)}</b><span>最新報告日</span></div>
</div>
<p class="muted">最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新<br><a href="/?tab=meta">環境タブで全体のランキングを見る</a></p>
</section>
<section class="card"><h2>優勝報告数と優勝報告内シェア</h2>
<table><thead><tr><th>期間</th><th>対象日</th><th>優勝報告数</th><th>優勝報告内シェア</th></tr></thead><tbody>${statRows}</tbody></table>
<p class="muted">公開投稿で確認できた優勝報告の中での割合です。全大会の結果や使用人数を表すものではありません。レシピが確認できない報告も集計に含みます。</p></section>
${NINJA_AD}
<section class="card"><h2>定番カード上位10</h2>
<p class="muted">カードリストを登録済みの優勝レシピ${leader.loadableRecipeCount}件から集計しています（出典先で確認できるレシピ掲載は${leader.recipeCount}件）。</p>
<table><thead><tr><th>#</th><th>カード</th><th>採用</th><th>枚数</th></tr></thead><tbody>${commonRows}</tbody></table></section>
${coreCtaHtml(leader,leader.core,'leader_page')}
<section class="card"><h2>最新の優勝レシピ</h2>
${latestRecipes.length ? latestRecipes.map(r=>reportHtml(r,leader)).join('') : '<p>レシピ掲載はまだありません。優勝報告の集計には含まれています。</p>'}
${latestRecipes.filter(r=>r.deck.length).slice(0,3).map(r=>deckDetails(r,cards,cardPageIds)).join('')}
</section>
${DIAGNOSIS_CTA}
<nav class="card" aria-label="他のリーダー"><h2>他のリーダーの優勝報告</h2><div class="chips">${otherLinks}</div></nav>
${MERCARI_AD}
</article>`;
    files.set(`meta/${leader.slug}/index.html`,shell({title,description,canonical,noindex:!leader.indexable,ogImage:image,body}));
  }


  // No.27 core/flex pages: /meta/core/ index + /meta/<slug>/core/ per leader.
  {
    const coreFrom = dateAdd(anchor, -(CORE_WINDOW_DAYS - 1));
    const indexCardsCore = coreActive.map(l=>`<a class="leader-link" href="/meta/${l.slug}/core/" data-core="map" data-leader-id="${esc(l.leaderId)}" data-source="core_index" data-base-decks="${l.core.n}">${leaderBadge(l,cards)}<br><span class="muted">登録済み優勝レシピ ${l.core.n}件<br>定番枠 ${l.core.core.length}種・最頻合計${l.core.core.reduce((a,x)=>a+x.mode,0)}枚</span></a>`).join('\n');
    files.set('meta/core/index.html',shell({
      title:'リーダー別 定番枠・自由枠マップ｜優勝レシピ採用率 | OPCGvault',
      description:`優勝レシピの採用率からリーダーごとの定番枠・準定番・自由枠を集計。直近${CORE_WINDOW_DAYS}日（${fmtDate(coreFrom)}〜${fmtDate(anchor)}）、カードリスト登録済み優勝レシピ${CORE_MIN_DECKS}件以上のリーダーのみ掲載。`,
      canonical:`${args.baseUrl}/meta/core/`,ogImage:`${args.baseUrl}/icon.png`,
      body:`<section class="card"><h1>リーダー別 定番枠・自由枠マップ</h1>
<p class="lead">優勝レシピの採用率から、リーダーごとの「定番枠」と「自由枠」を分けました。デッキを組むとき、まずそろえる枠と、環境や好みで選ぶ枠が分かります。</p>
<p class="muted">直近${CORE_WINDOW_DAYS}日（${fmtDate(coreFrom)}〜${fmtDate(anchor)}）のカードリスト登録済み優勝レシピが${CORE_MIN_DECKS}件以上のリーダーのみ掲載。3枚以上入っているデッキが95%以上のカードを定番枠、それ以外で採用率50%以上を準定番、50%未満を自由枠としています。最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新</p>
<p><a href="/meta/">リーダー別 優勝報告を見る</a> / <a href="/?tab=meta">環境タブで全体のランキングを見る</a></p></section>
${DIAGNOSIS_CTA}
${NINJA_AD}
<section class="card"><h2>リーダー一覧</h2><div class="leader-grid">${indexCardsCore}</div>
<p class="muted">登録済み優勝レシピが${CORE_MIN_DECKS}件未満のリーダーは、採用率の振れが大きいため掲載していません。</p></section>
${MERCARI_AD}`
    }));
    for (const leader of coreLeaders) {
      const core = leader.core;
      const officialImage=`https://www.onepiece-cardgame.com/images/cardlist/card/${leader.leaderId}.png`;
      const image=`https://wsrv.nl/?url=${encodeURIComponent(officialImage)}&w=360&output=webp&q=80`;
      let body;
      if (core.n < CORE_MIN_DECKS) {
        body=`<article><section class="card"><h1>${esc(leader.name)} 定番枠・自由枠マップ</h1>
<p>直近${CORE_WINDOW_DAYS}日（${fmtDate(core.from)}〜${fmtDate(anchor)}）のカードリスト登録済み優勝レシピが${core.n}件のため、集計を休止しています。${CORE_MIN_DECKS}件以上になったら再開します。</p>
<p class="muted">最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新</p>
<p><a href="/meta/${leader.slug}/">${esc(leader.name)}の優勝レシピを見る</a> / <a href="/meta/core/">他のリーダーの定番枠・自由枠を見る</a></p></section>
${NINJA_AD}
${MERCARI_AD}</article>`;
      } else {
        const coreMode=core.core.reduce((a,x)=>a+x.mode,0);
        const freeSlots=Math.max(0,50-coreMode);
        body=`<article>
<section class="card"><div class="hero">
<img class="leader-img" src="${esc(image)}" alt="${esc(leader.name)}（${esc(leader.leaderId)}）のリーダーカード" width="360" height="503" loading="eager" referrerpolicy="no-referrer">
<div>${leaderBadge(leader,cards)}<h1>${esc(leader.name)} 定番枠・自由枠マップ</h1>
<p class="lead">優勝レシピでほぼ全件に入っているカード（定番枠）と、構築で分かれるカード（自由枠）を、採用率で分けました。</p>
</div></div>
<div class="stats">
<div class="stat"><b>${core.n}件</b><span>登録済みレシピ</span></div>
<div class="stat"><b>${coreMode}枚</b><span>定番枠（最頻枚数）</span></div>
<div class="stat"><b>約${freeSlots}枚</b><span>残りの枠</span></div>
</div>
<div class="mapbar"><div style="flex:${coreMode};background:#2e7d32">定番 ${coreMode}枚</div><div style="flex:${freeSlots};background:#90a4ae">残り約${freeSlots}枚</div></div>
<p class="muted">直近${CORE_WINDOW_DAYS}日（${fmtDate(core.from)}〜${fmtDate(anchor)}）のカードリスト登録済み優勝レシピ${core.n}件から集計。優勝報告は全期間${leader.reports.length}件で、レシピ写真のみ・レシピなしの報告は含みません。採用率は登録済み優勝レシピでの採用割合です。最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新</p>
<p><a href="/meta/${leader.slug}/">${esc(leader.name)}の優勝レシピを見る</a> / <a href="/meta/core/">他のリーダーを見る</a></p>
</section>
${NINJA_AD}
${coreBandHtml('定番枠','3枚以上入っている優勝レシピが95%以上。まずこの枠をそろえると、優勝レシピの骨格になります。',core.core,leader,core,'core','#2e7d32',cardPageIds)}
${coreBandHtml('準定番','定番枠以外で採用率50%以上。よく入りますが、枚数や採用自体が構築によって分かれます。',core.semi,leader,core,'semi','#f9a825',cardPageIds)}
${coreBandHtml('自由枠','採用率50%未満で、2デッキ以上に採用されたカード。環境や好みに合わせて選ぶ枠です。',core.flex,leader,core,'flex','#607d8b',cardPageIds)}
${core.rare.length?`<section class="card"><details><summary>1デッキだけに採用されたカード（${core.rare.length}種）</summary>
<p class="muted">採用率の母数が小さいため、参考として折りたたんでいます。</p>
${core.rare.map(x=>coreRowHtml(x,leader,core,'rare','#b0bec5',cardPageIds)).join('')}</details></section>`:''}
${DIAGNOSIS_CTA}
${MERCARI_AD}
</article>`;
      }
      files.set(`meta/${leader.slug}/core/index.html`,shell({
        title:`${leader.name} 定番枠・自由枠マップ｜優勝レシピ採用率 | OPCGvault`,
        description:`${leader.name}（${leader.leaderId}）の優勝レシピ${core.n}件から、3枚以上で95%以上のデッキに入る定番枠、それ以外で採用率50%以上の準定番、50%未満の自由枠を集計。直近${CORE_WINDOW_DAYS}日（${fmtDate(core.from)}〜${fmtDate(anchor)}）。`,
        canonical:`${args.baseUrl}/meta/${leader.slug}/core/`,noindex:core.n<CORE_MIN_DECKS,ogImage:image,body}));
    }
  }

  // Card adoption pages: /meta/cards/ ranking + /meta/cards/<id>/ per card.
  const rankRows=cardData.generated.map((s,i)=>{
    const c=cards.get(s.id);
    const topLeader=[...s.leaders.values()].sort((a,b)=>b.decks-a.decks)[0];
    return `<tr data-search="${esc((c.name+' '+s.id).toLowerCase())}"><td>${i+1}</td><td><a href="/meta/cards/${s.id.toLowerCase()}/">${esc(c.name)}</a><br><span class="muted">${esc(s.id)} / ${esc(c.color)} / コスト${esc(c.cost||'-')}</span></td><td><strong>${s.decks28}デッキ</strong><br><span class="muted">全期間 ${s.decks}デッキ / 平均${(s.copies/s.decks).toFixed(1)}枚</span></td><td>${esc(topLeader.name)}<br><span class="muted">${topLeader.decks}デッキ</span></td></tr>`;
  }).join('');
  files.set('meta/cards/index.html',shell({
    title:'カード別 優勝レシピ採用ランキング | OPCGvault',
    description:`フラッグシップバトル優勝レシピでよく採用されているカードのランキング。直近28日（${fmtDate(cardData.from28)}〜${fmtDate(anchor)}）のカードリスト登録済み優勝レシピ${cardData.registered28}件から集計しています。`,
    canonical:`${args.baseUrl}/meta/cards/`,ogImage:`${args.baseUrl}/icon.png`,
    body:`<section class="card"><h1>カード別 優勝レシピ採用ランキング</h1>
<p class="lead">フラッグシップバトルの優勝レシピによく入っているカードを、採用デッキ数の多い順にまとめています。</p>
<p class="muted">直近28日（${fmtDate(cardData.from28)}〜${fmtDate(anchor)}）のカードリスト登録済み優勝レシピ${cardData.registered28}件から集計。全期間は優勝報告${reports.length}件中、カードリスト登録済み${cardData.registered}件が母数です。レシピ写真のみ・レシピなしの報告は含みません。最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新</p>
<p><a href="/meta/">リーダー別 優勝報告を見る</a> / <a href="/meta/sets/" data-set="page" data-source="cards_index">弾別 収録カード一覧を見る</a> / <a href="/?tab=meta">環境タブで全体のランキングを見る</a></p></section>
${NINJA_AD}
<section class="card"><h2>直近28日の採用ランキング</h2>
<p><input id="card-filter" type="search" placeholder="カード名・カードIDで絞り込み" aria-label="カード名・カードIDで絞り込み" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #ccc;border-radius:8px;font-size:16px"></p>
<p class="muted" id="card-filter-count"></p>
<table><thead><tr><th>#</th><th>カード</th><th>採用</th><th>主な採用リーダー</th></tr></thead><tbody id="card-ranking-body">${rankRows}</tbody></table>
<script>
(function(){
  var input=document.getElementById('card-filter');
  var rows=Array.prototype.slice.call(document.querySelectorAll('#card-ranking-body tr'));
  var count=document.getElementById('card-filter-count');
  function apply(){
    var q=input.value.trim().toLowerCase();
    var shown=0;
    rows.forEach(function(row){
      var hit=!q||row.getAttribute('data-search').indexOf(q)!==-1;
      row.style.display=hit?'':'none';
      if(hit)shown++;
    });
    count.textContent=q?shown+'枚を表示中':'';
  }
  input.addEventListener('input',apply);
})();
</script>
<p class="muted">全期間で3デッキ以上採用されたカード${cardData.generated.length}枚を掲載しています。</p></section>
${DIAGNOSIS_CTA}
${MERCARI_AD}`
  }));

  const sameName=new Map();
  for (const s of cardData.generated) {
    const name=cards.get(s.id).name;
    if (!sameName.has(name)) sameName.set(name,[]);
    sameName.get(name).push(s);
  }
  for (const s of cardData.generated) {
    const c=cards.get(s.id);
    const officialImage=`https://www.onepiece-cardgame.com/images/cardlist/card/${s.id}.png`;
    const image=`https://wsrv.nl/?url=${encodeURIComponent(officialImage)}&w=360&output=webp&q=80`;
    const canonical=`${args.baseUrl}/meta/cards/${s.id.toLowerCase()}/`;
    const title=`${c.name}（${s.id}）フラシ優勝レシピ採用データ | OPCGvault`;
    const description=`${c.name}（${s.id}）がフラッグシップバトル優勝レシピに何デッキ採用されたかを集計。直近28日${s.decks28}デッキ、全期間${s.decks}デッキ（カードリスト登録済み優勝レシピ${cardData.registered}件中）。採用リーダーと直近の優勝レシピを確認できます。`;
    const leaderRows=[...s.leaders.values()].sort((a,b)=>b.decks-a.decks||b.copies-a.copies).map(lg=>{
      const slug=leaderSlugById.get(lg.leaderId);
      const denom=cardData.leaderRegistered.get(lg.leaderId)||0;
      return `<tr><td>${slug ? `<a href="/meta/${slug}/">${esc(lg.name)}</a>` : esc(lg.name)}</td><td><strong>${lg.decks}デッキ</strong><br><span class="muted">登録済みレシピ${denom}件中</span></td><td>平均${(lg.copies/lg.decks).toFixed(1)}枚</td></tr>`;
    }).join('');
    // No.24: show only when the base is at least 5 decks; below that a
    // 100% co-occurrence is mostly noise. Top 10 by co-decks, ties broken
    // by cost ascending so a fixed template reads as a curve.
    const coList = s.decks >= 5 ? [...s.co.values()]
      .filter(e => e.decks >= 3)
      .sort((a,b) => b.decks - a.decks || ((v=>Number.isFinite(v)?v:99)(Number(cards.get(a.id)?.cost))) - ((v=>Number.isFinite(v)?v:99)(Number(cards.get(b.id)?.cost))) || a.id.localeCompare(b.id))
      .slice(0, 10) : [];
    const coHtml = coList.length ? `<section class="card"><h2>${esc(c.name)}と一緒に入っているカード</h2>
<p class="muted">全期間（${fmtDate(cardData.registeredFrom)}〜${fmtDate(cardData.registeredTo)}）のカードリスト登録済み優勝レシピ${cardData.registered}件のうち、${esc(c.name)}を採用した${s.decks}デッキで一緒に採用されていたカードです。効果の相性ではなく、実際の優勝レシピでの共起件数です。</p>
${coList.map(e => {
      const cc = cards.get(e.id) || {};
      const avg = e.copies / e.decks;
      const addCount = Math.min(4, Math.max(1, Math.round(avg)));
      const img = `https://wsrv.nl/?url=${encodeURIComponent(`https://www.onepiece-cardgame.com/images/cardlist/card/${e.id}.png`)}&w=120&output=webp&q=80`;
      const nameHtml = cardPageIds.has(e.id)
        ? `<a href="/meta/cards/${e.id.toLowerCase()}/" data-cooccur="card" data-from-card-id="${esc(s.id)}" data-to-card-id="${esc(e.id)}" data-co-decks="${e.decks}" data-base-decks="${s.decks}">${esc(cc.name || e.id)}</a>`
        : esc(cc.name || e.id);
      return `<div class="co-row"><img class="co-img" src="${esc(img)}" alt="${esc(cc.name || e.id)}（${esc(e.id)}）" width="120" height="168" loading="lazy" referrerpolicy="no-referrer"><div><div class="co-name">${nameHtml}</div><div class="co-meta">${esc(e.id)} / ${esc(cc.color || '-')} / コスト${esc(cc.cost || '-')}・平均${avg.toFixed(1)}枚</div><div class="co-bar"><i style="width:${pct(e.decks, s.decks)}%"></i></div></div><div style="text-align:right"><strong>${e.decks}/${s.decks}デッキ</strong><div class="co-meta">${pct(e.decks, s.decks)}%</div><a class="co-add" href="/?add_card=${encodeURIComponent(e.id)}&amp;add_count=${addCount}&amp;from_card=${encodeURIComponent(s.id)}" data-cooccur="add" data-from-card-id="${esc(s.id)}" data-to-card-id="${esc(e.id)}" data-co-decks="${e.decks}" data-base-decks="${s.decks}" data-add-count="${addCount}">${addCount}枚追加</a></div></div>`;
    }).join('')}
</section>` : '';
    const histRows=[...s.copyHist.entries()].sort((a,b)=>a[0]-b[0]).map(([n,d])=>`<tr><td>${n}枚</td><td>${d}デッキ</td></tr>`).join('');
    const recent=[...s.reports].sort((a,b)=>b.report.date.localeCompare(a.report.date)||b.report.reportId.localeCompare(a.report.reportId)).slice(0,10);
    const others=(sameName.get(c.name)||[]).filter(o=>o.id!==s.id);
    const otherHtml=others.length ? `<section class="card"><h2>同名の別カード</h2><p class="muted">名前は同じですが、コストや効果が違う別カードです。</p><div class="chips">${others.map(o=>`<a class="chip" href="/meta/cards/${o.id.toLowerCase()}/">${esc(c.name)}（${esc(o.id)} / コスト${esc(cards.get(o.id).cost||'-')}）全期間${o.decks}デッキ</a>`).join('')}</div></section>` : '';
    // Power/counter/attribute exist only on character cards. Some event/stage rows
    // carry a number scraped from their effect text in the power column; never show it.
    const specItems=[['色',c.color],['種類',c.type],['コスト',c.cost],...(c.type==='キャラ' ? [['パワー',c.power],['カウンター',c.counter],['属性',c.attribute]] : []),['特徴',c.feature],['ブロック',c.block]]
      .filter(([,v])=>v && v!=='-').map(([k,v])=>`<div><b>${esc(v)}</b><span>${k}</span></div>`).join('');
    const body=`<article>
<section class="card"><div class="hero">
<img class="leader-img" src="${esc(image)}" alt="${esc(c.name)}（${esc(s.id)}）のカード" width="360" height="503" loading="eager" referrerpolicy="no-referrer">
<div><h1>${esc(c.name)}（${esc(s.id)}）<br>フラシ優勝レシピ採用データ</h1>
<p class="lead">${esc(c.name)}がフラッグシップバトルの優勝レシピにどれだけ採用されているかをまとめています。</p>
</div></div>
<div class="spec">${specItems}</div>
${c.effect && c.effect!=='-' ? `<div class="effect">${esc(c.effect)}</div>` : ''}
<div class="stats">
<div class="stat"><b>${s.decks28}デッキ</b><span>直近28日の採用</span></div>
<div class="stat"><b>${s.decks}デッキ</b><span>全期間の採用</span></div>
<div class="stat"><b>${fmtDate(s.latest)}</b><span>最新採用日</span></div>
</div>
<p class="muted">直近28日は${fmtDate(cardData.from28)}〜${fmtDate(anchor)}、母数はカードリスト登録済み優勝レシピ${cardData.registered28}件（${pct(s.decks28,cardData.registered28)}%）。全期間は${fmtDate(reports[0].date)}〜${fmtDate(anchor)}の優勝報告${reports.length}件中、カードリスト登録済み${cardData.registered}件が母数です（${pct(s.decks,cardData.registered)}%）。レシピ写真のみ・レシピなしの報告は集計に含みません。平均採用枚数は${(s.copies/s.decks).toFixed(1)}枚です。<br>最終更新：${fmtDate(lastUpdated)} / 毎週月曜更新</p>
<p><a href="/meta/cards/">カード別 採用ランキングに戻る</a> / <a href="/meta/sets/${(setByPrefix.get(s.id.split('-')[0])?.slug)||''}/" data-set="page" data-set-id="${esc(s.id.split('-')[0])}" data-source="card_page">${esc(s.id.split('-')[0])}の収録カード一覧</a> / <a href="/?tab=meta">環境タブを見る</a></p>
</section>
${NINJA_AD}
<section class="card"><h2>採用リーダー別</h2>
<table><thead><tr><th>リーダー</th><th>採用</th><th>枚数</th></tr></thead><tbody>${leaderRows}</tbody></table></section>
${coHtml}
<section class="card"><h2>採用枚数の分布</h2>
<table><thead><tr><th>採用枚数</th><th>デッキ数</th></tr></thead><tbody>${histRows}</tbody></table></section>
<section class="card"><h2>直近の優勝レシピ</h2>
${recent.map(e=>cardReportHtml(e,s.id)).join('')}
${s.reports.length>recent.length ? `<p class="muted">全${s.reports.length}件中、直近${recent.length}件を表示しています。</p>` : ''}
</section>
${otherHtml}
${DIAGNOSIS_CTA}
${MERCARI_AD}
</article>`;
    files.set(`meta/cards/${s.id.toLowerCase()}/index.html`,shell({title,description,canonical,noindex:!s.indexable,ogImage:image,body}));
  }


  // No.30 set pages: /meta/sets/ index + /meta/sets/<slug>/ per prefix.
  // Generated into the same files map so the merge-mode meta/ replacement
  // keeps them; a fetch failure aborts before any swap (existing pages stay).
  {
    const catLabels = {extra:'エクストラブースター', booster:'ブースターパック', start:'スタートデッキ', other:'その他', promo:'プロモーション'};
    const latestPre = sets.find(s=>s.preRelease);
    const groupHtml = ['extra','booster','start','other','promo'].map(cat => {
      const inCat = sets.filter(s=>s.cat===cat);
      if (!inCat.length) return '';
      const rows = inCat.map(s => `<a class="set-link${s.preRelease?' hot':''}" href="/meta/sets/${s.slug}/" data-set="page" data-set-id="${esc(s.prefix)}" data-source="sets_index"><span class="code">${esc(s.label)}</span><span><span style="font-size:15px;font-weight:bold;">${esc(s.label)} 収録カード${s.preRelease?'<span class="new-badge">発売前</span>':''}</span><div style="font-size:12px;color:#666;margin-top:2px;line-height:1.45;">${s.preRelease ? `${fmtDate(s.release)}発売予定・公開済み${s.cards.length}種・優勝レシピ採用は発売後に集計` : s.incomplete ? `新規カード${s.cards.length}種を掲載（再録は元の弾に掲載）` : `掲載${s.cards.length}種・優勝レシピ採用あり${s.adoptedCount}種${s.top ? `・直近28日最多は${esc(s.top.card.name)} ${s.top.decks28}デッキ` : ''}`}</div></span><span style="margin-left:auto;color:#999;font-weight:bold;">›</span></a>`).join('\n');
      return `<section class="card" style="padding:0;overflow:hidden;"><h2 style="padding:16px 16px 4px;">${catLabels[cat]}</h2>${rows}</section>`;
    }).join('\n');
    files.set('meta/sets/index.html', shell({
      title:'弾別 収録カード一覧｜優勝レシピ採用デッキ数 | OPCGvault',
      description:`ワンピースカードを弾別にまとめ、各カードのフラッグシップバトル優勝レシピ採用デッキ数を併記。直近28日（${fmtDate(cardData.from28)}〜${fmtDate(anchor)}）の登録済み優勝レシピ${cardData.registered28}件、全期間${cardData.registered}件から集計。`,
      canonical:`${args.baseUrl}/meta/sets/`, ogImage:`${args.baseUrl}/icon.png`,
      body:`<section class="card"><h1>弾別 収録カード一覧</h1>
<p class="lead">弾ごとの収録カードに、フラッグシップバトル優勝レシピへの採用デッキ数を付けました。気になるカードはそのまま構築画面へ追加できます。</p>
<p class="muted">採用数は直近28日（${fmtDate(cardData.from28)}〜${fmtDate(anchor)}、登録済み優勝レシピ${cardData.registered28}件）と全期間（${fmtDate(reports[0].date)}〜${fmtDate(anchor)}、登録済み${cardData.registered}件）です。レシピ写真のみ・レシピなしの報告は含みません。再録・パラレル違いは同じカードIDで合算し、元のカードIDの弾に掲載しています。最終更新：${fmtDate(setsToday)} / 毎週月曜更新${latestPre ? `<br>${esc(latestPre.prefix)}は${fmtDate(latestPre.release)}発売予定で、公開済みカードを先行掲載しています。` : ''}</p>
<p><a href="/meta/cards/">カード別 採用ランキングを見る</a> / <a href="/meta/">リーダー別 優勝報告を見る</a> / <a href="/?tab=meta">環境タブを見る</a></p></section>
${NINJA_AD}
${groupHtml}
${DIAGNOSIS_CTA}
${MERCARI_AD}`
    }));
    for (const set of sets) {
      const heroCard = set.rows.find(r=>r.card.type==='リーダー')?.card || set.cards[0];
      const ogImage = set.preRelease ? `${args.baseUrl}/icon.png` : heroCard ? `https://wsrv.nl/?url=${encodeURIComponent(`https://www.onepiece-cardgame.com/images/cardlist/card/${heroCard.id}.png`)}&w=360&output=webp&q=80` : `${args.baseUrl}/icon.png`;
      const title = `${set.label} 収録カード一覧｜優勝レシピ採用デッキ数 | OPCGvault`;
      const description = set.preRelease
        ? `${set.prefix}は${fmtDate(set.release)}発売予定。公開済み${set.cards.length}種のカード一覧と効果を掲載。優勝レシピ採用デッキ数は発売後に集計します（発売前は0件）。`
        : `${set.label}の掲載${set.cards.length}種に、フラッグシップバトル優勝レシピ採用デッキ数を併記。直近28日（${fmtDate(cardData.from28)}〜${fmtDate(anchor)}）の登録済み優勝レシピ${cardData.registered28}件、全期間${cardData.registered}件から集計。`;
      const note = set.preRelease
        ? `${fmtDate(set.release)}発売予定のため、優勝レシピ採用はまだ0件です。公開済みの${set.cards.length}種を掲載し、新しいカードが公開されるたびに更新します。強さの予測はしていません。カード画像は発売後に表示されます。`
        : set.incomplete
          ? `このスタートデッキは新規カード${set.cards.length}種のみ掲載しています。再録カードは元のカードIDの弾に掲載しています。`
          : `掲載${set.cards.length}種。再録・パラレル違いは同じカードIDで合算し、元のカードIDの弾に掲載しています。`;
      const body = `<article>
<section class="card"><h1>${esc(set.label)} 収録カード一覧</h1>
<p class="lead">${esc(set.label)}のカードに、優勝レシピへの採用デッキ数を付けました。カード名から採用データへ、ボタンから構築画面へ進めます。</p>
<p class="muted">${note}<br>採用数は直近28日（${fmtDate(cardData.from28)}〜${fmtDate(anchor)}、登録済み優勝レシピ${cardData.registered28}件）と全期間（${fmtDate(reports[0].date)}〜${fmtDate(anchor)}、登録済み${cardData.registered}件）です。リーダーは採用数ではなく優勝報告数（全期間${reports.length}件中）を表示しています。レシピ写真のみ・レシピなしの報告は採用集計に含みません。最終更新：${fmtDate(setsToday)} / 毎週月曜更新</p>
<p><a href="/meta/sets/">弾別一覧に戻る</a> / <a href="/meta/cards/">カード別 採用ランキング</a> / <a href="/?tab=meta">環境タブを見る</a></p>
<div class="set-tools"><input id="set-filter" type="search" placeholder="カード名・カードIDで絞り込み" aria-label="カード名・カードIDで絞り込み"><button class="set-sort active" data-sort="order">収録順</button><button class="set-sort" data-sort="decks28">直近28日 採用順</button><button class="set-sort" data-sort="decks">全期間 採用順</button></div>
<p class="muted" id="set-filter-count"></p>
</section>
${NINJA_AD}
<section class="card"><div id="set-list">
${set.rows.map((r,i)=>setRowHtml(r,set,cardPageIds,i)).join('\n')}
</div></section>
${SET_SORT_SCRIPT}
${DIAGNOSIS_CTA}
${MERCARI_AD}
</article>`;
      files.set(`meta/sets/${set.slug}/index.html`, shell({title,description,canonical:`${args.baseUrl}/meta/sets/${set.slug}/`,noindex:!set.indexable,ogImage,body}));
    }
  }

  // Japan vs Global: regenerate from the same reports. Tier reads the sheet
  // delivery (meta_reports) at runtime, so it needs no embedded data.
  // On overseas
  // fetch failure keep the existing comparison page untouched.
  let jvgSummary=null;
  if (args.merge) {
    try {
      const jvg=await buildJapanVsGlobal(args,reports,cards,anchor,lastUpdated);
      files.set('meta/japan-vs-global/index.html',jvg.html);
      jvgSummary=jvg.summary;
    } catch (e) {
      console.error(`japan-vs-global regeneration skipped (keeping existing page): ${e.message}`);
    }
  }

  const sitemapEntries=[
    ...[`${args.baseUrl}/diagnosis/`,`${args.baseUrl}/tier/`,`${args.baseUrl}/meta/`,`${args.baseUrl}/meta/japan-vs-global/`,`${args.baseUrl}/meta/cards/`,`${args.baseUrl}/meta/core/`,...leaders.filter(l=>l.indexable).map(l=>`${args.baseUrl}/meta/${l.slug}/`),...coreActive.map(l=>`${args.baseUrl}/meta/${l.slug}/core/`),...cardData.generated.filter(s=>s.indexable).map(s=>`${args.baseUrl}/meta/cards/${s.id.toLowerCase()}/`)].map(u=>({u,lastmod:lastUpdated})),
    {u:`${args.baseUrl}/meta/sets/`,lastmod:setsToday},
    ...sets.filter(s=>s.indexable).map(s=>({u:`${args.baseUrl}/meta/sets/${s.slug}/`,lastmod:setsToday}))
  ];
  files.set('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries.map(e=>`  <url><loc>${esc(e.u)}</loc><lastmod>${e.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  files.set('robots.txt',`User-agent: *\nAllow: /\n\nSitemap: ${args.baseUrl}/sitemap.xml\n`);

  // Build beside the destination and swap only after every file is written.
  const out=path.resolve(args.out);
  const parent=path.dirname(out);
  const tmp=path.join(parent,`.${path.basename(out)}.tmp-${process.pid}`);
  const backup=path.join(parent,`.${path.basename(out)}.old-${process.pid}`);
  await mkdir(parent,{recursive:true});
  await rm(tmp,{recursive:true,force:true});
  try {
    for (const [rel,content] of files) {
      const dest=path.join(tmp,rel);
      await mkdir(path.dirname(dest),{recursive:true});
      await writeFile(dest,content,'utf8');
    }
    if (args.merge) {
      // Production mode: replace only generated paths and preserve index.html,
      // manifest.json, sw.js, images, and every other repository file.
      await mkdir(out,{recursive:true});
      const metaBackup=path.join(parent,`.meta.old-${process.pid}`);
      await rm(metaBackup,{recursive:true,force:true});
      try { await rename(path.join(out,'meta'),metaBackup); } catch (e) { if (e.code!=='ENOENT') throw e; }
      // Preserve hand-maintained meta/japan-vs-global/ across regeneration.
      const jvgBackup=path.join(parent,`.japan-vs-global.old-${process.pid}`);
      await rm(jvgBackup,{recursive:true,force:true});
      let jvgPreserved=false;
      if (!files.has('meta/japan-vs-global/index.html')) {
        try { await rename(path.join(metaBackup,'japan-vs-global'),jvgBackup); jvgPreserved=true; } catch (e) { if (e.code!=='ENOENT') throw e; }
      }
      try {
        await rename(path.join(tmp,'meta'),path.join(out,'meta'));
        if (jvgPreserved) await rename(jvgBackup,path.join(out,'meta','japan-vs-global'));
        await rename(path.join(tmp,'sitemap.xml'),path.join(out,'sitemap.xml'));
        await rename(path.join(tmp,'robots.txt'),path.join(out,'robots.txt'));
      } catch (e) {
        await rm(path.join(out,'meta'),{recursive:true,force:true});
        try { await rename(metaBackup,path.join(out,'meta')); } catch {}
        throw e;
      }
      await rm(metaBackup,{recursive:true,force:true});
      await rm(tmp,{recursive:true,force:true});
    } else {
      await rm(backup,{recursive:true,force:true});
      try { await rename(out,backup); } catch (e) { if (e.code!=='ENOENT') throw e; }
      try { await rename(tmp,out); }
      catch (e) { try { await rename(backup,out); } catch {} throw e; }
      await rm(backup,{recursive:true,force:true});
    }
  } catch (e) {
    await rm(tmp,{recursive:true,force:true});
    throw e;
  }
  console.log(JSON.stringify({reports:reports.length,leaders:leaders.length,indexable:leaders.filter(l=>l.indexable).length,noindex:leaders.filter(l=>!l.indexable).length,cards:cardData.generated.length,cardIndexable:cardData.generated.filter(s=>s.indexable).length,cardNoindex:cardData.generated.filter(s=>!s.indexable).length,recipes:reports.filter(r=>r.deck.length||r.recipeSourceUrl).length,loadableRecipes:reports.filter(r=>r.deck.length).length,period:[reports[0].date,anchor],lastUpdated,japanVsGlobal:jvgSummary,sets:{total:sets.length,indexable:sets.filter(s=>s.indexable).length,noindex:sets.filter(s=>!s.indexable).length,preRelease:sets.filter(s=>s.preRelease).map(s=>({prefix:s.prefix,cards:s.cards.length,release:s.release}))},core:{windowDays:CORE_WINDOW_DAYS,from:dateAdd(anchor,-(CORE_WINDOW_DAYS-1)),leaders:coreLeaders.map(l=>({name:l.name,leaderId:l.leaderId,n:l.core.n,registeredAll:l.core.registeredAll,core:l.core.core.length,semi:l.core.semi.length,flex:l.core.flex.length,rare:l.core.rare.length}))},out},null,2));
}
main().catch(e=>{ console.error(e.stack||e.message); process.exit(1); });
