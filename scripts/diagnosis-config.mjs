export const AXES = ['スピード','盤面展開','加速・大型','除去・支配','粘り・リソース','変則・連携'];

export const QUESTIONS = [
  { text:'理想の勝ち方は？', options:[
    ['早く殴り切る',[3,0,0,0,0,0]], ['盤面を固める',[0,3,0,0,0,0]],
    ['大型を連打する',[0,0,3,0,0,0]], ['相手の動きを止める',[0,0,0,3,0,0]] ]},
  { text:'序盤にしたいことは？', options:[
    ['小型を並べる',[0,3,0,0,0,0]], ['ドンを加速する',[0,0,3,0,0,0]],
    ['手札を増やす',[0,0,0,0,3,0]], ['相手キャラを処理する',[0,0,0,3,0,0]] ]},
  { text:'劣勢では？', options:[
    ['一気に捲る',[2,0,1,0,0,0]], ['守って立て直す',[0,0,0,0,3,0]],
    ['相手のリソースを枯らす',[0,0,0,3,0,0]], ['盤面をひっくり返す',[0,2,0,0,0,1]] ]},
  { text:'好きな操作感は？', options:[
    ['シンプル一直線',[2,1,0,0,0,0]], ['コンボを考える',[0,0,0,0,0,3]],
    ['読み合い',[0,0,0,2,1,0]], ['変則ムーブ',[0,1,0,0,1,2]] ]},
  { text:'惹かれるタイプは？', options:[
    ['派手な主役',[2,0,1,0,0,0]], ['曲者・策士',[0,0,0,0,0,3]],
    ['圧倒的なボス',[0,0,2,1,0,0]], ['仲間との連携',[0,3,0,0,0,0]] ]},
  { text:'デッキ構築では？', options:[
    ['定番を固める',[0,1,0,0,2,0]], ['環境に合わせる',[0,0,0,2,0,1]],
    ['好きなカードを入れる',[1,0,0,0,0,2]], ['新弾をすぐ試す',[0,0,1,0,0,2]] ]},
  { text:'理想の試合時間は？', options:[
    ['短く決着',[3,0,0,0,0,0]], ['中盤勝負',[0,2,0,0,0,0]],
    ['長期戦もOK',[0,0,0,1,2,0]], ['相手に合わせる',[0,0,0,0,1,2]] ]},
  { text:'勝ち方の合言葉は？', options:[
    ['圧殺',[2,0,1,0,0,0]], ['支配',[0,0,0,3,0,0]],
    ['翻弄',[0,0,0,0,0,3]], ['連携',[0,3,0,0,0,0]] ]},
];

// profile: [スピード, 盤面展開, 加速・大型, 除去・支配, 粘り・リソース, 変則・連携]
export const LEADERS = [
  { id:'OP09-042', name:'青バギー', slug:'blue-buggy-op09-042', type:'盤面を翻弄する連携型', colors:['#2471a3'], profile:[0,2,0,1,1,3],
    reason:'仲間を並べて盤面を作り、相手の想定をずらしながら勝つタイプ。連携と変則ムーブが好きな人に向いています。' },
  { id:'OP17-039', name:'青ロックス', slug:'blue-rocks-op17-039', type:'盤面と圧力で支配する型', colors:['#2471a3'], profile:[0,2,1,2,1,0],
    reason:'盤面の圧力で相手を縛り、じわじわ主導権を握るタイプ。派手さより支配感を楽しみたい人に向いています。' },
  { id:'OP18-021', name:'緑紫フランキー', slug:'green-purple-franky-op18-021', type:'仲間を並べて押し切る型', colors:['#1e8449','#6c3483'], profile:[1,3,1,0,2,1],
    reason:'キャラを並べて盤面を厚くし、中盤から押し切るタイプ。仲間との連携で勝ちたい人に向いています。' },
  { id:'OP18-060', name:'紫黒軍子宮', slug:'purple-black-gunko-op18-060', type:'除去と支配で詰める型', colors:['#6c3483','#2c3e50'], profile:[0,0,1,3,2,1],
    reason:'相手の動きを止め、リソース差で詰めていくタイプ。読み合いと支配感が好きな人に向いています。' },
  { id:'EB05-010', name:'緑黄ロビン', slug:'green-yellow-robin-eb05-010', type:'粘って立て直す型', colors:['#1e8449','#b7950b'], profile:[0,2,0,1,3,1],
    reason:'手札と盤面を整えながら粘り、劣勢から立て直すタイプ。長期戦を落ち着いて戦いたい人に向いています。' },
  { id:'OP18-079', name:'黒黄スパンダム', slug:'black-yellow-spandam-op18-079', type:'変則ムーブで翻弄する型', colors:['#2c3e50','#b7950b'], profile:[1,0,0,1,0,3],
    reason:'普通の勝ち方に寄せず、変則的な動きで相手を翻弄するタイプ。曲者らしい勝ち方が好きな人に向いています。' },
  { id:'OP17-058', name:'紫カイドウ', slug:'purple-kaido-op17-058', type:'加速して大型で圧殺する型', colors:['#6c3483'], profile:[2,0,3,1,0,0],
    reason:'ドンを加速して大型を叩きつけ、圧倒的な圧力で押し切るタイプ。ボス感のある勝ち方が好きな人に向いています。' },
  { id:'OP14-001', name:'赤ロー', slug:'red-law-op14-001', type:'速攻で短く決める型', colors:['#c0392b'], profile:[3,2,0,0,0,1],
    reason:'序盤から前に出て、短い試合で決着をつけるタイプ。シンプルに殴り切りたい人に向いています。' },
  { id:'OP13-001', name:'赤緑ルフィ', slug:'red-green-luffy-op13-001', type:'主役が前に出て殴る型', colors:['#c0392b','#1e8449'], profile:[3,2,1,0,0,0],
    reason:'主役が前に出て盤面を作りながら殴るタイプ。派手に攻めて勝ちたい人に向いています。' },
  { id:'ST10-002', name:'赤紫ルフィ', slug:'red-purple-luffy-st10-002', type:'加速から圧殺する型', colors:['#c0392b','#6c3483'], profile:[2,0,3,0,2,1],
    reason:'加速して大型につなげ、一気に圧殺するタイプ。主役の爆発力で捲りたい人に向いています。' },
  { id:'OP13-004', name:'赤黒サボ', slug:'red-black-sabo-op13-004', type:'守りと読み合いで勝つ型', colors:['#c0392b','#2c3e50'], profile:[1,1,0,2,3,0],
    reason:'守りを固めて読み合い、相手のリソースを削って勝つタイプ。粘り強く戦いたい人に向いています。' },
  { id:'OP15-058', name:'紫エネル', slug:'purple-enel-op15-058', type:'大型と逆転力で捲る型', colors:['#6c3483'], profile:[0,0,3,0,2,2],
    reason:'大型と変則的な逆転力で、劣勢から一気に捲るタイプ。ボス感と一発逆転が好きな人に向いています。' },
];

export function diagnose(answers) {
  const user = [0,0,0,0,0,0];
  answers.forEach((a, qi) => {
    QUESTIONS[qi].options[a][1].forEach((v, i) => { user[i] += v; });
  });
  const scored = LEADERS.map((leader, order) => {
    const norm = Math.sqrt(leader.profile.reduce((s, v) => s + v * v, 0));
    const score = leader.profile.reduce((s, v, i) => s + v * user[i], 0) / norm;
    return { leader, order, score };
  });
  const max = Math.max(...scored.map(s => s.score));
  let candidates = scored.filter(s => Math.abs(s.score - max) < 1e-9);
  for (const qi of [4, 0, 7]) {
    if (candidates.length <= 1) break;
    const points = QUESTIONS[qi].options[answers[qi]][1];
    const axis = points.indexOf(Math.max(...points));
    const best = Math.max(...candidates.map(s => s.leader.profile[axis]));
    candidates = candidates.filter(s => s.leader.profile[axis] === best);
  }
  candidates.sort((a, b) => a.order - b.order);
  return { leader: candidates[0].leader, user, score: candidates[0].score };
}
