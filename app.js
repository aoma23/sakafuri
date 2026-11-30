(() => {
  'use strict';

  const STORE_KEY = 'sakafuri.v1';
  const MAX_TRIES = 3;
  const MAX_CUSTOM = 8;

  /** タップでえらべるテーマ。K / P / T すべてで共通。i は アイコンの なまえ。 */
  const THEMES = [
    ['shoot', 'シュート'],
    ['pass', 'パス'],
    ['dribble', 'ドリブル'],
    ['trap', 'トラップ'],
    ['defend', 'まもり'],
    ['power', 'あたり まけしない'],
    ['run', 'たくさん はしる'],
    ['look', 'まわりを みる'],
    ['voice', 'こえを だす'],
    ['team', 'なかまと きょうりょく'],
    ['fire', 'あきらめない'],
    ['fun', 'たのしむ'],
  ].map(([i, t]) => ({ i, t }));

  const PICK_STEPS = {
    keep: {
      badge: 'K', field: 'keeps', title: 'よかったこと',
      lead: 'ナイスプレーは どれ? いくつでも OK',
    },
    problem: {
      badge: 'P', field: 'problems', title: 'くやしかったこと',
      lead: 'うまく いかなかったのは?',
    },
    try: {
      badge: 'T', field: 'tries', title: 'つぎの チャレンジ',
      lead: `つぎ がんばることを ${MAX_TRIES}こまで えらぼう`,
    },
  };

  const KINDS = { match: ['whistle', 'しあい'], practice: ['cone', 'れんしゅう'] };

  const RESULT_LABEL = { goal: 'できた!', close: 'もうすこし', yet: 'まだ' };

  // ---------- せいちょう(パワー・レベル・わざ・バッジ・ユニフォーム) ----------
  // すべて きろくから けいさんする。べつに ほぞんは しない。

  const XP = { session: 10, keep: 3, keepMax: 5, problem: 2, problemMax: 3, tryItem: 2 };
  const RESULT_XP = { goal: 20, close: 8, yet: 3 };
  const RANKS = [
    'ルーキー', 'チャレンジャー', 'レギュラー', 'エース', 'キャプテン',
    'スター', 'スーパースター', 'レジェンド', 'ファンタジスタ', 'キング',
  ];
  const SKILL_STEPS = [1, 3, 6, 10, 15]; // ★1〜★5 に ひつような ポイント
  const CAPTAIN_LV = 5;
  const STAR_LV = 7;

  /** レベルが あがると きられる ユニフォーム */
  const JERSEYS = [
    { lv: 1, c: '#4d8dff', name: 'あお' },
    { lv: 2, c: '#ff5a5a', name: 'あか' },
    { lv: 3, c: '#3fbf6b', name: 'みどり' },
    { lv: 4, c: '#ffd43b', name: 'きいろ' },
    { lv: 6, c: '#a56bff', name: 'むらさき' },
    { lv: 8, c: '#ff8fc0', name: 'ピンク' },
    { lv: 9, c: '#39404f', name: 'くろ' },
    { lv: 10, c: '#f5b400', name: 'ゴールド' },
  ];

  const BADGES = [
    { id: 'first', i: 'sprout', name: 'はじめの いっぽ', how: 'はじめて ふりかえる', test: (c) => c.count >= 1 },
    { id: 'win1', i: 'star', name: 'やったね', how: 'チャレンジを 1こ せいこう', test: (c) => c.wins >= 1 },
    { id: 'words', i: 'pencil', name: 'じぶんの ことば', how: 'じぶんで かいて ついか する', test: (c) => c.wrote },
    { id: 'three', i: 'note', name: '3かいめ', how: '3かい ふりかえる', test: (c) => c.count >= 3 },
    { id: 'both', i: 'whistle', name: 'しあいも れんしゅうも', how: 'しあいと れんしゅうを ふりかえる', test: (c) => c.kinds >= 2 },
    { id: 'retry', i: 'fire', name: 'ねばりづよい', how: 'できなかった チャレンジを つぎに せいこう', test: (c) => c.retry },
    { id: 'hat', i: 'hat', name: 'ハットトリック', how: '3つの チャレンジを ぜんぶ せいこう', test: (c) => c.hat },
    { id: 'win5', i: 'bolt', name: 'チャレンジ めいじん', how: 'チャレンジを 5こ せいこう', test: (c) => c.wins >= 5 },
    { id: 'allround', i: 'rainbow', name: 'オールラウンダー', how: '6しゅるいの よかったこと', test: (c) => c.keepKinds >= 6 },
    { id: 'ten', i: 'trophy', name: '10かいめ', how: '10かい ふりかえる', test: (c) => c.count >= 10 },
  ];

  function sessionXp(s) {
    return XP.session
      + XP.keep * Math.min(s.keeps.length, XP.keepMax)
      + XP.problem * Math.min(s.problems.length, XP.problemMax)
      + XP.tryItem * s.tries.length
      + s.tries.reduce((n, t) => n + (RESULT_XP[t.result] || 0), 0);
  }

  function growth(sessions) {
    const c = {
      count: sessions.length, xp: 0, wins: 0, wrote: false, retry: false, hat: false,
      skills: new Map(),
    };
    const kinds = new Set();
    const keepKinds = new Set();
    const missed = new Set();
    const skill = (t, n) => c.skills.set(t, (c.skills.get(t) || 0) + n);

    // ふるい じゅんに みる
    [...sessions].reverse().forEach((s) => {
      c.xp += sessionXp(s);
      kinds.add(s.kind);
      s.keeps.forEach((x) => { keepKinds.add(x.t); skill(x.t, 1); });
      [...s.keeps, ...s.problems, ...s.tries].forEach((x) => { if (x.i === 'pencil') c.wrote = true; });
      s.tries.forEach((t) => {
        if (t.result === 'goal') {
          c.wins += 1;
          skill(t.t, 2);
          if (missed.has(t.t)) c.retry = true;
        } else if (t.result) {
          missed.add(t.t);
        }
      });
      if (s.tries.length >= 3 && s.tries.every((t) => t.result === 'goal')) c.hat = true;
    });
    c.kinds = kinds.size;
    c.keepKinds = keepKinds.size;
    c.badges = BADGES.filter((b) => b.test(c)).map((b) => b.id);
    return c;
  }

  /** レベル n に なるのに ひつような パワー: 30, 90, 180, 300 … */
  const levelStart = (n) => 15 * n * (n - 1);

  function levelInfo(xp) {
    let lv = 1;
    while (levelStart(lv + 1) <= xp) lv += 1;
    const from = levelStart(lv);
    const span = levelStart(lv + 1) - from;
    return {
      lv,
      rank: RANKS[Math.min(lv, RANKS.length) - 1],
      pct: Math.round(((xp - from) / span) * 100),
      rest: from + span - xp,
    };
  }

  const stars = (pts) => SKILL_STEPS.filter((n) => pts >= n).length;

  // ---------- イラスト ----------

  const INK = '#1f2a44';

  /** まんなかに 五角形、まわりに 5つの 五角形が のぞく サッカーボール */
  const BALL = (() => {
    const at = (cx, cy, r, deg) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    };
    const str = (pts) => pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
    const R = 10.5;
    const five = [0, 1, 2, 3, 4];
    const center = five.map((k) => at(32, 32, R, k * 72));
    const outer = five.map((k) => {
      const [cx, cy] = at(32, 32, 28.5, k * 72);
      return five.map((j) => at(cx, cy, R, k * 72 + 180 + j * 72));
    });
    const line = (a, b) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
    const seams = five.map((k) => line(center[k], outer[k][0]) + line(outer[k][4], outer[(k + 1) % 5][1])).join('');
    return `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <defs><clipPath id="ballclip"><circle cx="32" cy="32" r="28"/></clipPath></defs>
        <g clip-path="url(#ballclip)">
          <circle cx="32" cy="32" r="28" fill="#cfd8e8"/>
          <circle cx="28" cy="27" r="29" fill="#fff"/>
          <path d="${seams}" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
          <g fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round">
            <polygon points="${str(center)}"/>
            ${outer.map((p) => `<polygon points="${str(p)}"/>`).join('')}
          </g>
        </g>
        <circle cx="32" cy="32" r="28.5" fill="none" stroke="${INK}" stroke-width="4"/>
      </svg>`;
  })();

  // アイコン: 48×48、ふとい ふちどり。なかみだけ かく。
  const MINI_BALL = (x, y, r) => {
    const p = (k, d) => {
      const a = ((k * 72 - 90) * Math.PI) / 180;
      return `${(x + d * Math.cos(a)).toFixed(1)} ${(y + d * Math.sin(a)).toFixed(1)}`;
    };
    const five = [0, 1, 2, 3, 4];
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`
      + `<path d="${five.map((k) => `M${p(k, r * 0.4)}L${p(k, r)}`).join('')}" stroke-width="1.6"/>`
      + `<path d="M${five.map((k) => p(k, r * 0.42)).join('L')}z" fill="${INK}" stroke-width="1"/>`;
  };
  // ちいさな せんしゅを かく ための ぶひん
  const SKIN = '#ffd9b3';
  const HAIR = '#6b4423';
  const BLUE = '#4d8dff';
  const RED = '#ff6b5a';
  const ORANGE = '#f2671d';
  const f1 = (v) => +v.toFixed(1);
  /** ふちどりつきの ふとい せん(うで・あし・からだ) */
  const limb = (d, c, w) => `<path d="${d}" stroke-width="${f1(w + 3.4)}"/><path d="${d}" stroke="${c}" stroke-width="${w}"/>`;
  const arm = (d) => limb(d, SKIN, 3.4);
  const leg = (d) => limb(d, SKIN, 3.8);
  const torso = (d, c = BLUE) => limb(d, c, 9);
  const shoe = (d) => `<path d="${d}" stroke-width="5.6"/>`;
  const hair = (x, y, r) => {
    const k = r / 8;
    return `<path d="M${f1(x - r)} ${f1(y - k)}a${r} ${r} 0 0 1 ${2 * r} 0c${f1(-2.5 * k)} ${f1(-1.6 * k)} ${f1(-5 * k)} ${f1(-2.2 * k)} ${f1(-8 * k)} ${f1(-2.2 * k)}s${f1(-5.5 * k)} ${f1(0.6 * k)} ${f1(-8 * k)} ${f1(2.2 * k)}z" fill="${HAIR}" stroke-width="${f1(Math.max(1.8, 1.8 * k))}"/>`;
  };
  const dots = (pts, r) => `<g fill="${INK}" stroke="none">${pts.map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`).join('')}</g>`;
  /** かお。dx で めせんを よこに ずらす */
  const head = (x, y, r = 8, dx = 0) => {
    const k = r / 8;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${SKIN}"/>${hair(x, y, r)}${dots([[x - 3 * k + dx, y + 2.4 * k], [x + 3 * k + dx, y + 2.4 * k]], f1(1.35 * k))}`;
  };
  const cheeks = (pts, r = 2.6) => `<g fill="#ff9d9d" stroke="none" opacity=".85">${pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;
  const ICONS = {
    shoot: arm('M14 24L6 27') + leg('M16 31L13 41') + shoe('M10.5 42.5h3.5')
      + torso('M14 23L16 30') + leg('M16 31L25 37') + shoe('M26 37.5l2.5-.5')
      + arm('M14 24L19 28') + head(13, 13, 8, 1)
      + `<g transform="translate(-2.5 1)"><path d="M31 8L24.5 13.5l4.5 3.5-8 8 7-1-5 8 8-3.5v5.5l13-11A10 10 0 1 0 31 8z" fill="#ff7a2f"/>`
      + `<path d="M33 13l-4 5 3.5.5-5 6.5 6.5-2-1.5 5 9-7z" fill="#ffd43b" stroke="none"/>`
      + MINI_BALL(38, 15, 6.5) + '</g>',
    pass: `<path d="M27 17h13M35.5 11.5l5.5 5.5-5.5 5.5" stroke="${ORANGE}" stroke-width="3.5"/>`
      + arm('M14 24L7 28') + leg('M15 31L12 41') + shoe('M9.5 42.5h3.5')
      + torso('M14 23L15 30') + leg('M15 31L23 38') + shoe('M23 39.5h3')
      + arm('M14 24L21 27') + head(13, 13, 8, 1)
      + MINI_BALL(35, 39, 5.5) + `<path d="M42.5 36.5h3.5M43 41.5h3" stroke="${ORANGE}"/>`,
    dribble: `<path d="M2 21q8 1 6 8" stroke="${ORANGE}" stroke-width="3.5" stroke-dasharray=".1 5"/>`
      + `<path d="M8 31l5 12H3z" fill="#ff8a3d"/>`
      + arm('M25 23L18 27') + leg('M23 30L17 35L13 33')
      + torso('M25 22L23 29') + leg('M23 30L30 35L29 41') + shoe('M29.5 42.5h3.5')
      + arm('M25 23L32 27') + head(26, 12, 8, 1)
      + MINI_BALL(41, 40, 5),
    trap: `<path d="M29 4v9" stroke="${ORANGE}" stroke-width="3.5" stroke-dasharray=".1 4.5"/>`
      + arm('M16 24L8 21') + leg('M16 31L15 41') + shoe('M12.5 42.5h3.5')
      + torso('M16 22L16 30') + leg('M16 31L27 33L28 40') + shoe('M28.5 41.5h3.5')
      + arm('M16 24L23 27') + head(16, 12, 8, 1)
      + MINI_BALL(30, 23, 5.5) + `<path d="M38 19l4-2M39 25h4.5" stroke="${ORANGE}"/>`,
    defend: `<path d="M24 4l17 5v13c0 10-6.5 17.5-17 22.5C13.5 39.5 7 32 7 22V9z" fill="${BLUE}"/>` + MINI_BALL(24, 22.5, 10),
    power: `<g transform="rotate(-35 24 24)"><path d="M14 24h20" stroke-width="5"/><rect x="6" y="13" width="9" height="22" rx="3" fill="#ff6b9a"/><rect x="33" y="13" width="9" height="22" rx="3" fill="#ff6b9a"/><path d="M2.5 19v10M45.5 19v10"/></g>`,
    run: `<path d="M2 13h7M1 21h6M3 29h6"/>`
      + arm('M27 23L20 26') + leg('M24 30L17 33L12 38') + shoe('M12 38l-2.5 1.5')
      + torso('M28 22L24 29') + leg('M24 30L33 33L31 40') + shoe('M31.5 42h4')
      + arm('M27 23L34 27L38 23') + head(30, 12, 8, 1)
      + `<path d="M42 30l1.5 3" stroke="#4db8ff"/>`,
    look: `<path d="M18 8H8M12 4L7 8l5 4M30 8h10M36 4l5 4-5 4" stroke="${ORANGE}"/>`
      + `<ellipse cx="13.5" cy="28.5" rx="10" ry="12" fill="#fff"/><ellipse cx="34.5" cy="28.5" rx="10" ry="12" fill="#fff"/>`
      + `<g stroke="none"><circle cx="16" cy="30.5" r="6.2" fill="${INK}"/><circle cx="37" cy="30.5" r="6.2" fill="${INK}"/>`
      + `<circle cx="18.2" cy="28" r="2.2" fill="#fff"/><circle cx="39.2" cy="28" r="2.2" fill="#fff"/>`
      + `<circle cx="13.8" cy="33" r="1" fill="#fff"/><circle cx="34.8" cy="33" r="1" fill="#fff"/></g>`,
    voice: `<circle cx="21" cy="27" r="15" fill="${SKIN}"/>` + hair(21, 27, 15)
      + dots([[15, 27.5], [26, 27.5]], 2.3) + cheeks([[10.5, 32.5], [31.5, 32.5]])
      + `<ellipse cx="21" cy="35.5" rx="4.5" ry="4" fill="${RED}" stroke-width="2.5"/>`
      + `<path d="M40 21l5-3M41 30h5.5M40 39l5 3" stroke="${ORANGE}"/>`,
    team: `<path d="M24 4v5.5M14.5 7l2.5 4.5M33.5 7l-2.5 4.5" stroke="${ORANGE}"/>`
      + `<rect x="1.5" y="17" width="10" height="21" rx="2" fill="${BLUE}"/>`
      + `<path d="M11.5 19h12q8 0 8 8.5t-8 8.5h-12z" fill="${SKIN}"/>`
      + `<rect x="36.5" y="17" width="10" height="21" rx="2" fill="#ff8a3d"/>`
      + `<path d="M36.5 19h-10q-9 0-9 8.5t9 8.5h10z" fill="#f4bf90"/>`
      + `<path d="M18 24.5h6M17.5 28.5h6.5M18 32.5h6" stroke-width="2"/>`
      + `<path d="M21.5 19.5q1-5.5 6-5 3.5.5 3 4-.5 3-4.5 3.5z" fill="${SKIN}" stroke-width="2.5"/>`,
    fire: `<path d="M25 4c2 8 12 12 12 24a13 13 0 0 1-26 0c0-6 3-9 5-13 1 4 3 5 4 5 1-5 2-10 5-16z" fill="#ff7a2f"/><path d="M24 27c3 3 5 5 5 9a5 5 0 0 1-10 0c0-4 3-6 5-9z" fill="#ffd43b"/>`,
    fun: `<path d="M39 3l1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8z" fill="#ffd43b" stroke-width="2"/>`
      + `<circle cx="19" cy="27" r="15" fill="${SKIN}"/>` + hair(19, 27, 15)
      + `<path d="M10 29q2.5-4.5 5 0M22 29q2.5-4.5 5 0" stroke-width="2.8"/>`
      + cheeks([[8.5, 33.5], [29, 33.5]])
      + `<path d="M12.5 33.5q6.5 9 13 0z" fill="#fff" stroke-width="2.5"/>`
      + MINI_BALL(39, 37, 6.5),
    pencil: `<path d="M9 39l3-11L31 9l8 8-19 19z" fill="#ffd43b"/><path d="M9 39l11-3-8-8z" fill="#ffd9b3"/><path d="M27 13l8 8"/>`,
    star: `<path d="M24 4l6 13 14 2-10 10 2 14-12-7-12 7 2-14L4 19l14-2z" fill="#ffd43b"/>`,
    bolt: `<path d="M27 3L9 27h11l-3 18 20-26H25z" fill="#ffd43b"/>`,
    sprout: `<path d="M24 43V24"/><path d="M24 27C24 17 17 12 7 12c0 10 6 15 17 15z" fill="#3fbf6b"/><path d="M24 22c0-8 6-13 17-13 0 9-6 14-17 13z" fill="#8fe0a4"/>`,
    note: `<rect x="10" y="6" width="28" height="36" rx="3" fill="#4d8dff"/><path d="M17 6v36"/><path d="M23 16h10M23 23h10" stroke="#fff"/>`,
    whistle: `<path d="M24 17h19v9H31" fill="#ffd43b"/><circle cx="19" cy="29" r="12" fill="#ffd43b"/><circle cx="19" cy="29" r="4" fill="#fff"/><path d="M12 7l3 5M22 5v5"/>`,
    cone: `<path d="M24 5l11 31H13z" fill="#ff8a3d"/><path d="M18.5 21h11" stroke="#fff" stroke-width="4"/><path d="M6 36h36v6H6z" fill="#ff8a3d"/>`,
    hat: `<path d="M14 36V11h20v25z" fill="#5b4bd6"/><path d="M16 29h16" stroke="#ffd43b" stroke-width="5" stroke-linecap="butt"/><path d="M5 37h38" stroke-width="5"/>`,
    rainbow: `<path d="M5 38a19 19 0 0 1 38 0" stroke="#ff5a5a" stroke-width="5"/><path d="M11 38a13 13 0 0 1 26 0" stroke="#ffd43b" stroke-width="5"/><path d="M17 38a7 7 0 0 1 14 0" stroke="#4d8dff" stroke-width="5"/>`,
    trophy: `<path d="M14 11H7c0 8 4 10 8 10M34 11h7c0 8-4 10-8 10"/><path d="M14 7h20v11a10 10 0 0 1-20 0z" fill="#ffd43b"/><path d="M24 28v8"/><path d="M15 36h18v5H15z" fill="#ff8a3d"/>`,
  };

  function icon(id) {
    return `<svg class="ic" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${ICONS[id] || ICONS.star}</g></svg>`;
  }

  function kid({ jersey = JERSEYS[0].c, pose = 'stand', hand = '#ffd9b3', captain = false, star = false } = {}) {
    // むねの ほし。きいろい ユニフォームでは しろに して みやすく する
    const starFill = ['#ffd43b', '#f5b400'].includes(jersey) ? '#fff' : '#ffd43b';
    const starPts = [...Array(10)].map((_, k) => {
      const a = ((k * 36 - 90) * Math.PI) / 180;
      const r = k % 2 ? 3.4 : 7.6;
      return `${(40 + r * Math.cos(a)).toFixed(1)},${(52.5 + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    const [l, r] = { stand: [-62, 62], keeper: [18, -18], cheer: [58, -58] }[pose];
    return `
      <svg class="kid" viewBox="0 0 80 92" aria-hidden="true">
        <g stroke="${INK}" stroke-width="3" stroke-linejoin="round">
          <g transform="rotate(${l} 27 46)"><rect x="4" y="41" width="25" height="10" rx="5" fill="${jersey}"/>${captain ? '<rect x="15" y="41" width="6" height="10" fill="#fff"/>' : ''}<circle cx="6" cy="46" r="6.5" fill="${hand}"/></g>
          <g transform="rotate(${r} 53 46)"><rect x="51" y="41" width="25" height="10" rx="5" fill="${jersey}"/><circle cx="74" cy="46" r="6.5" fill="${hand}"/></g>
          <rect x="30" y="70" width="8" height="14" fill="#ffd9b3"/><rect x="42" y="70" width="8" height="14" fill="#ffd9b3"/>
          <rect x="26" y="82" width="13" height="7" rx="3" fill="${INK}"/><rect x="41" y="82" width="13" height="7" rx="3" fill="${INK}"/>
          <rect x="25" y="60" width="30" height="14" rx="4" fill="#fff"/>
          <rect x="24" y="38" width="32" height="28" rx="9" fill="${jersey}"/>
          ${star ? `<polygon points="${starPts}" fill="${starFill}" stroke-width="2.2"/>` : ''}
          <circle cx="40" cy="23" r="17" fill="#ffd9b3"/>
          <path d="M23 21a17 17 0 0 1 34 0c-5-6-11-7-17-7s-12 1-17 7z" fill="#6b4423"/>
        </g>
        <circle cx="30" cy="31" r="3" fill="#ff9d9d" opacity=".7"/><circle cx="50" cy="31" r="3" fill="#ff9d9d" opacity=".7"/>
        <circle cx="34" cy="26" r="2.3" fill="${INK}"/><circle cx="46" cy="26" r="2.3" fill="${INK}"/>
        <path d="M35 32q5 4.5 10 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      </svg>`;
  }

  const HERO_ART = `
    <svg class="bgart" viewBox="0 0 360 168" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <rect width="360" height="168" fill="#8fd3ff"/>
      <circle cx="318" cy="34" r="20" fill="#ffd43b" stroke="${INK}" stroke-width="3"/>
      <g fill="#fff" stroke="${INK}" stroke-width="3">
        <path d="M196 44a10 10 0 0 1 19-4 12 12 0 0 1 22 4 8 8 0 0 1 0 16h-41a8 8 0 0 1 0-16z"/>
        <path transform="translate(98 -8)" d="M30 96a7 7 0 0 1 13-3 9 9 0 0 1 16 3 6 6 0 0 1 0 12H30a6 6 0 0 1 0-12z"/>
      </g>
      <path d="M0 132c40-26 80-26 120-6s90 14 130-6 80-10 110 6v42H0z" fill="#7ad68f" stroke="${INK}" stroke-width="3"/>
      <rect y="138" width="360" height="30" fill="#3fbf6b"/>
      <path d="M0 138h360" stroke="${INK}" stroke-width="3"/>
      <g fill="#2fa457"><rect x="40" y="140" width="50" height="28"/><rect x="140" y="140" width="50" height="28"/><rect x="240" y="140" width="50" height="28"/></g>
      <g class="goalart"><g fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"><path id="heroGoal" d="M16 158v-60h84v60"/></g>
      <path d="M19 108h78M19 118h78M19 128h78M19 138h78M19 148h78M28 98v60M40 98v60M52 98v60M64 98v60M76 98v60M88 98v60" stroke="#fff" stroke-width="1.2" opacity=".8"/></g>
    </svg>`;

  // ---------- storage ----------

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  /** むかしの かたち({e: えもじ, t})を いまの かたち({i: アイコン, t})に そろえる */
  function normalize(x) {
    if (x.i) return x;
    const theme = THEMES.find((th) => th.t === x.t);
    const { e, ...rest } = x;
    return { ...rest, i: theme ? theme.i : (e === '✏️' ? 'pencil' : 'star') };
  }

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY));
      if (raw && Array.isArray(raw.sessions)) {
        raw.sessions.forEach((s) => {
          ['keeps', 'problems', 'tries'].forEach((f) => { s[f] = (s[f] || []).map(normalize); });
        });
        return raw;
      }
    } catch { /* こわれていたら からっぽで はじめる */ }
    return { sessions: [] };
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch {
      toast('ほぞん できなかったよ');
    }
  }

  // sessions は あたらしい じゅん
  let data = load();
  let view = 'home';
  let draft = null;
  let gained = null; // かんりょう がめんで みせる せいちょう
  let busy = false;

  // ---------- helpers ----------

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const same = (a, b) => a.t === b.t;
  const has = (list, item) => list.some((x) => same(x, item));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fmtDate(iso) {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()}(${'日月火水木金土'[d.getDay()]})`;
  }

  /** まえのふりかえりで きめて、まだ こたえていない チャレンジ */
  function pendingTries() {
    const last = data.sessions[0];
    return last ? last.tries.filter((t) => !t.result) : [];
  }

  /** これまでに じぶんで かいた カード(あたらしい じゅん) */
  function customItems() {
    const out = [];
    data.sessions.forEach((s) => [...s.tries, ...s.keeps, ...s.problems].forEach((x) => {
      if (x.i === 'pencil' && !has(out, x) && !has(THEMES, x)) out.push({ i: 'pencil', t: x.t });
    }));
    return out.slice(0, MAX_CUSTOM);
  }

  function playerKit() {
    const { lv } = levelInfo(growth(data.sessions).xp);
    const j = JERSEYS.find((x) => x.c === data.jersey && x.lv <= lv) || JERSEYS[0];
    return { jersey: j.c, captain: lv >= CAPTAIN_LV, star: lv >= STAR_LV };
  }

  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  const itemList = (list, empty = 'なし') => (list.length
    ? `<ul class="items">${list.map((x) => `<li>${icon(x.i)}${esc(x.t)}</li>`).join('')}</ul>`
    : `<p class="empty">${empty}</p>`);

  const ballList = (list) => `<ul class="balls">${list.map((x) => `<li>${BALL}${esc(x.t)}</li>`).join('')}</ul>`;

  function medal(b, { locked = false, fresh = false } = {}) {
    return `<button class="medal ${locked ? 'locked' : ''} ${fresh ? 'new' : ''}" data-act="badge" data-id="${b.id}">
      <i>${locked ? '?' : icon(b.i)}</i>${esc(b.name)}</button>`;
  }

  // ---------- flow ----------

  function flow() {
    return ['kind', ...(draft.pending.length ? ['review'] : []), 'keep', 'problem', 'try'];
  }

  function start() {
    draft = {
      kind: 'match',
      keeps: [],
      problems: [],
      tries: [],
      pending: pendingTries().map((t) => ({ ...t })),
      customs: customItems(),
      reviewIdx: 0,
      results: {},
      popped: null,
    };
    go('kind');
  }

  /** この ふりかえりで いま たまっている パワー */
  function draftXp() {
    return sessionXp({ keeps: draft.keeps, problems: draft.problems, tries: draft.tries })
      + Object.values(draft.results).reduce((n, r) => n + RESULT_XP[r], 0);
  }

  function go(next) {
    view = next;
    render();
    window.scrollTo(0, 0);
  }

  function next() {
    const steps = flow();
    const i = steps.indexOf(view);
    if (i === steps.length - 1) finish();
    else go(steps[i + 1]);
  }

  function back() {
    const steps = flow();
    const i = steps.indexOf(view);
    if (i <= 0) return go('home');
    if (steps[i - 1] === 'review') {
      // シュートを やりなおせるように さいしょから
      draft.pending.forEach((t) => {
        const k = draft.tries.findIndex((x) => same(x, t));
        if (draft.results[t.id] && draft.results[t.id] !== 'goal' && k >= 0) draft.tries.splice(k, 1);
      });
      draft.results = {};
      draft.reviewIdx = 0;
    }
    go(steps[i - 1]);
  }

  function finish() {
    const before = growth(data.sessions);
    const prev = data.sessions[0];
    if (prev) {
      prev.tries.forEach((t) => {
        if (draft.results[t.id]) t.result = draft.results[t.id];
      });
    }
    const id = Date.now().toString(36);
    data.sessions.unshift({
      id,
      date: new Date().toISOString(),
      kind: draft.kind,
      keeps: draft.keeps,
      problems: draft.problems,
      tries: draft.tries.map((x, i) => ({ id: `${id}-${i}`, i: x.i, t: x.t, result: null })),
    });
    save();

    const after = growth(data.sessions);
    const from = levelInfo(before.xp);
    const to = levelInfo(after.xp);
    gained = {
      xp: after.xp - before.xp,
      from,
      to,
      badges: BADGES.filter((b) => after.badges.includes(b.id) && !before.badges.includes(b.id)),
      jerseys: JERSEYS.filter((j) => j.lv > from.lv && j.lv <= to.lv),
      captain: from.lv < CAPTAIN_LV && to.lv >= CAPTAIN_LV,
      star: from.lv < STAR_LV && to.lv >= STAR_LV,
    };
    go('done');
    playGain();
  }

  // ---------- render ----------

  function render() {
    const screens = { home, kind, review, keep: pick, problem: pick, try: pick, done };
    app.innerHTML = screens[view]();
  }

  function topbar() {
    const steps = flow();
    const i = steps.indexOf(view);
    return `
      <div class="topbar">
        <div class="dots">${steps.map((_, n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</div>
        <span class="power" aria-label="たまった パワー">${icon('bolt')}${draftXp()}</span>
        <button class="close" data-act="quit" aria-label="やめる">✕</button>
      </div>`;
  }

  function home() {
    const g = growth(data.sessions);
    const lv = levelInfo(g.xp);
    const kit = playerKit();
    const pending = pendingTries();

    const kits = JERSEYS.map((j) => {
      const locked = j.lv > lv.lv;
      return `<button class="swatch ${locked ? 'locked' : ''} ${j.c === kit.jersey ? 'on' : ''}"
        data-act="jersey" data-c="${j.c}" style="--c: ${j.c}" aria-label="${j.name}の ユニフォーム">${locked ? `<small>Lv${j.lv}</small>` : ''}</button>`;
    }).join('');

    const skills = THEMES.map((x) => {
      const n = stars(g.skills.get(x.t) || 0);
      return `<div class="skill ${n ? '' : 'zero'}">
        <div class="ico">${icon(x.i)}</div>${esc(x.t)}
        <div class="stars"><b>${'★'.repeat(n)}</b>${'★'.repeat(5 - n)}</div></div>`;
    }).join('');

    const badges = BADGES.map((b) => medal(b, { locked: !g.badges.includes(b.id) })).join('');

    const history = data.sessions.map((s) => {
      const [ki, kt] = KINDS[s.kind] || KINDS.match;
      return `
      <details>
        <summary>${fmtDate(s.date)} ${icon(ki)}${kt}
          <small>K${s.keeps.length} P${s.problems.length} T${s.tries.length}</small></summary>
        <h3 class="k">よかったこと</h3>${itemList(s.keeps)}
        <h3 class="p">くやしかったこと</h3>${itemList(s.problems)}
        <h3 class="t">チャレンジ</h3>
        ${s.tries.length
          ? `<ul class="items">${s.tries.map((t) => `<li class="${t.result === 'goal' ? 'win' : ''}">${icon(t.i)}${esc(t.t)}<small>${RESULT_LABEL[t.result] || 'チャレンジちゅう'}</small></li>`).join('')}</ul>`
          : '<p class="empty">なし</p>'}
        <button class="link" data-act="delete" data-id="${esc(s.id)}">この きろくを けす</button>
      </details>`;
    }).join('');

    return `
      <header class="hero">
        ${HERO_ART}
        <div class="title"><h1>サカふり</h1><p>サッカー ふりかえりノート</p></div>
        <button class="heroball" data-act="kick" aria-label="ボールを ける">${BALL}</button>
        <button class="herokid" data-act="jump" aria-label="ジャンプ">${kid({ pose: 'cheer', ...kit })}</button>
      </header>

      <section class="card player">
        <div class="lvbadge"><small>レベル</small><b>${lv.lv}</b></div>
        <div class="rank">${lv.rank}</div>
        <div class="bar"><i style="width: ${lv.pct}%"></i></div>
        <div class="rest">つぎの レベルまで あと ${icon('bolt')}${lv.rest}</div>
        <div class="kit"><span>ユニフォーム</span>${kits}</div>
      </section>

      ${pending.length ? `
        <section class="card next">
          <h2>いま チャレンジちゅう!</h2>
          ${ballList(pending)}
        </section>` : ''}

      <button class="btn big primary" data-act="start">ふりかえり スタート!</button>

      <section class="stats">
        <div><b>${g.wins}</b><span>${icon('star')}できた チャレンジ</span></div>
        <div><b>${g.count}</b><span>${icon('note')}ふりかえり</span></div>
      </section>

      <h2 class="section-title">わざの せいちょう <small>よかったこと・できたチャレンジで ★が ふえる</small></h2>
      <section class="skills">${skills}</section>

      <h2 class="section-title">バッジ <small>${g.badges.length} / ${BADGES.length}</small></h2>
      <section class="badges">${badges}</section>

      <h2 class="section-title">これまでの きろく</h2>
      <section class="history">
        ${history || '<p class="empty">まだ ないよ。しあいや れんしゅうの あとに やってみよう!</p>'}
      </section>`;
  }

  function kind() {
    return `
      <div class="step">
        ${topbar()}
        <h2>きょうは どっち?</h2>
        <div class="kinds">
          ${Object.entries(KINDS).map(([k, [i, label]]) => `
            <button class="btn ${k}" data-act="kind" data-kind="${k}">${icon(i)}${label}</button>`).join('')}
        </div>
        <footer class="nav"><button class="btn" data-act="back">もどる</button></footer>
      </div>`;
  }

  function review() {
    const t = draft.pending[draft.reviewIdx];
    return `
      <div class="step try">
        ${topbar()}
        <h2>まえの チャレンジ、できた?</h2>
        <p class="lead">${draft.reviewIdx + 1} / ${draft.pending.length} ・ えの なかを タップ!</p>
        <div class="trycard">${icon(t.i)}${esc(t.t)}</div>
        <div class="scene" id="scene">
          <div class="stand"></div>
          <div class="box"></div>
          <button class="goal" id="goal" data-act="answer" data-r="goal"><span class="tag">できた!</span></button>
          <div class="keeper" id="keeper">${kid({ jersey: '#ffb02e', pose: 'keeper', hand: '#fff' })}</div>
          <div class="ball" id="ball">${BALL}</div>
          <button class="spot left" data-act="answer" data-r="close">もうすこし</button>
          <button class="spot right" data-act="answer" data-r="yet">できなかった</button>
          <div class="shout" id="shout"></div>
        </div>
      </div>`;
  }

  function chip(x, selected) {
    const pop = draft.popped && same(draft.popped, x) ? 'pop' : '';
    return `<button class="chip ${selected ? 'on' : ''} ${pop}" data-act="toggle"
      data-i="${esc(x.i)}" data-t="${esc(x.t)}" aria-pressed="${selected}"><span class="ico">${icon(x.i)}</span>${esc(x.t)}</button>`;
  }

  function pick() {
    const def = PICK_STEPS[view];
    const selected = draft[def.field];
    const chips = (list) => `<div class="chips">${list.map((x) => chip(x, has(selected, x))).join('')}</div>`;

    // テーマ + まえに じぶんで かいたもの + いま かいたもの
    const all = [...THEMES];
    [...draft.customs, ...draft.keeps, ...draft.problems, ...draft.tries].forEach((x) => {
      if (!has(all, x)) all.push({ i: x.i, t: x.t });
    });

    let body;
    if (view === 'try' && draft.problems.length) {
      // くやしかったことを そのまま つぎのチャレンジに しやすく
      body = `
        <p class="group">さっきの「くやしかった」から</p>${chips(draft.problems)}
        <p class="group">ほかにも</p>${chips(all.filter((x) => !has(draft.problems, x)))}`;
    } else {
      body = chips(all);
    }

    const last = view === 'try';
    const label = last ? 'これで きまり!' : (selected.length ? 'つぎへ ▶' : 'なしで つぎへ ▶');
    return `
      <div class="step ${view}">
        ${topbar()}
        <h2><span class="kpt">${def.badge}</span>${def.title}</h2>
        <p class="lead">${def.lead}</p>
        ${body}
        <form class="add" data-form="add">
          <input name="t" maxlength="30" autocomplete="off" enterkeyhint="done"
            placeholder="じぶんで かく(ひとこと)" aria-label="じぶんで かく">
          <button class="btn" aria-label="ついか">＋</button>
        </form>
        <footer class="nav">
          <button class="btn" data-act="back">もどる</button>
          <button class="btn primary" data-act="next">${label}</button>
        </footer>
      </div>`;
  }

  function done() {
    const s = data.sessions[0];
    const up = gained.to.lv > gained.from.lv;
    const rewards = [
      ...gained.jerseys.map((j) => `<li><i class="swatch" style="--c: ${j.c}"></i>${j.name}の ユニフォーム</li>`),
      ...(gained.captain ? ['<li><i class="swatch" style="--c: #fff"></i>キャプテンマーク</li>'] : []),
      ...(gained.star ? [`<li>${icon('star')}むねの ほしマーク</li>`] : []),
    ];
    return `
      <div class="step done">
        ${kid({ pose: 'cheer', ...playerKit() })}
        <h2>ふりかえり かんりょう!</h2>

        <section class="card gainbox">
          <div class="label">こんかいの せいちょうパワー</div>
          <div class="num">${icon('bolt')}+<span id="gainNum">0</span></div>
          <div class="rank">レベル ${gained.to.lv} ${gained.to.rank}</div>
          <div class="bar"><i id="gainBar" style="width: ${up ? 0 : gained.from.pct}%"></i></div>
          ${up ? '<div class="levelup">レベルアップ!</div>' : `<div class="label">つぎの レベルまで あと ${gained.to.rest}</div>`}
          ${rewards.length ? `<ul class="rewards">${rewards.join('')}</ul>${gained.jerseys.length ? '<div class="label">ホームで きがえられるよ</div>' : ''}` : ''}
        </section>

        ${gained.badges.length ? `
          <section class="card">
            <h2>あたらしい バッジ!</h2>
            <div class="badges">${gained.badges.map((b) => medal(b, { fresh: true })).join('')}</div>
          </section>` : ''}

        <section class="card next">
          <h2>つぎの チャレンジ</h2>
          ${s.tries.length
            ? `${ballList(s.tries)}<p class="empty">できたら つぎの ふりかえりで シュートしよう!</p>`
            : '<p class="empty">こんかいは なし</p>'}
        </section>
        <section class="card k"><h2>よかったこと</h2>${itemList(s.keeps)}</section>
        <section class="card p"><h2>くやしかったこと</h2>${itemList(s.problems)}</section>
        <button class="btn big primary" data-act="home">ホームへ</button>
      </div>`;
  }

  /** かんりょう がめん: パワーの カウントアップと バーの のび */
  function playGain() {
    const num = document.getElementById('gainNum');
    const bar = document.getElementById('gainBar');
    const up = gained.to.lv > gained.from.lv;
    if (reducedMotion()) {
      num.textContent = gained.xp;
      bar.style.width = `${gained.to.pct}%`;
      return;
    }
    confetti(up ? 140 : 60);
    const t0 = performance.now();
    const dur = 900;
    (function tick(now) {
      const k = clamp((now - t0) / dur, 0, 1);
      if (!num.isConnected) return;
      num.textContent = Math.round(gained.xp * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
    setTimeout(() => { if (bar.isConnected) bar.style.width = `${gained.to.pct}%`; }, 250);
    if (up) navigator.vibrate?.([60, 60, 60, 60, 160]);
  }

  // ---------- pick actions ----------

  function toggle(item) {
    const def = PICK_STEPS[view];
    const list = draft[def.field];
    const i = list.findIndex((x) => same(x, item));
    if (i >= 0) {
      list.splice(i, 1);
      draft.popped = null;
    } else if (view === 'try' && list.length >= MAX_TRIES) {
      return toast(`${MAX_TRIES}こまで だよ`);
    } else {
      list.push(item);
      draft.popped = item;
    }
    render();
    draft.popped = null;
  }

  function addCustom(text) {
    const t = text.trim();
    if (!t) return;
    // おなじ なまえの カードが あれば それを えらぶ
    const known = [...THEMES, ...draft.customs].find((x) => x.t === t);
    const item = known || { i: 'pencil', t };
    if (has(draft[PICK_STEPS[view].field], item)) return render();
    toggle(item);
  }

  // ---------- shoot ----------

  async function answer(result, aim) {
    if (busy) return;
    busy = true;
    document.getElementById('scene').classList.add('answered');

    const t = draft.pending[draft.reviewIdx];
    const item = { i: t.i, t: t.t };
    const carry = result !== 'goal' && !has(draft.tries, item) && draft.tries.length < MAX_TRIES;
    await shoot(result, aim, carry);

    draft.results[t.id] = result;
    if (carry) draft.tries.push(item); // できなかったものは つぎも チャレンジ
    busy = false;

    // そのまま つぎへ
    draft.reviewIdx += 1;
    if (draft.reviewIdx >= draft.pending.length) next();
    else render();
  }

  async function shoot(result, aim, carry) {
    const goal = document.getElementById('goal');
    const ball = document.getElementById('ball');
    const keeper = document.getElementById('keeper');
    const shout = document.getElementById('shout');
    const g = goal.getBoundingClientRect();
    const b = ball.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    const side = aim ? (aim.x < g.left + g.width / 2 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
    const fast = reducedMotion() ? 0.01 : 1;
    const fly = (frames, duration, easing = 'cubic-bezier(.2,.7,.3,1)') => ball.animate(
      frames, { duration: duration * fast, easing, fill: 'forwards' },
    ).finished;
    const tf = (x, y, s, r) => ({ transform: `translate(${x}px, ${y}px) scale(${s}) rotate(${r}deg)` });
    const say = (text, cls) => {
      shout.innerHTML = `<b>${text}</b><span class="gain">${icon('bolt')}+${RESULT_XP[result]}${carry ? ' つぎも チャレンジ!' : ''}</span>`;
      shout.classList.add('show');
      if (cls) shout.classList.add(cls);
    };
    const HOLD = 1500; // けっかを みせておく じかん

    // いまの ゆれている いちで とめる
    const kx = new DOMMatrixReadOnly(getComputedStyle(keeper).transform).m41;
    keeper.classList.add('stop');
    keeper.style.transform = `translateX(${kx}px)`;

    if (result === 'goal') {
      const tx = aim
        ? clamp(aim.x, g.left + g.width * 0.12, g.right - g.width * 0.12)
        : g.left + g.width * (side < 0 ? 0.2 : 0.8);
      const ty = aim
        ? clamp(aim.y, g.top + g.height * 0.25, g.bottom - g.height * 0.22)
        : g.top + g.height * 0.45;
      // キーパーは はんたいに とぶ
      keeper.animate(
        [{ transform: `translateX(${kx}px)` }, { transform: `translate(${-side * 78}px, 14px) rotate(${-side * 62}deg)` }],
        { duration: 450 * fast, easing: 'ease-out', fill: 'forwards' },
      );
      await fly([tf(0, 0, 1, 0), tf(tx - bx, ty - by, 0.46, 720)], 520);
      goal.classList.add('shake');
      say('ゴール!!', 'win');
      navigator.vibrate?.([40, 40, 120]);
      confetti(110);
      // ネットに あたって すこし おちる
      fly([tf(tx - bx, ty - by, 0.46, 720), tf(tx - bx, g.bottom - by - 14, 0.46, 760)], 500, 'cubic-bezier(.5,0,.8,.6)');
    } else if (result === 'close') {
      const dx = (side < 0 ? g.left + 4 : g.right - 4) - bx;
      const dy = g.top + g.height * 0.35 - by;
      await fly([tf(0, 0, 1, 0), tf(dx, dy, 0.48, 600)], 480);
      goal.classList.add('clang');
      navigator.vibrate?.(60);
      await fly([tf(dx, dy, 0.48, 600), tf(dx - side * 30, dy + 104, 0.64, 420)], 420, 'ease-out');
      say('おしい!');
    } else {
      await fly([tf(0, 0, 1, 0), tf(side * 36, -70, 0.9, 220)], 700, 'ease-out');
      say('つぎこそ!');
    }
    await wait(HOLD);
  }

  // ---------- confetti ----------

  function confetti(count) {
    if (reducedMotion()) return;
    document.getElementById('confetti')?.remove();
    const cv = document.createElement('canvas');
    cv.id = 'confetti';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    cv.width = w * dpr;
    cv.height = h * dpr;
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    const colors = ['#ffd43b', '#f2671d', '#3b7cf0', '#3fbf6b', '#ff6b9a', '#ffffff'];
    const parts = Array.from({ length: count }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.7;
      const v = 7 + Math.random() * 10;
      return {
        x: w / 2, y: h * 0.42,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: 4 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        c: colors[Math.floor(Math.random() * colors.length)],
      };
    });
    const t0 = performance.now();
    const life = 1900;
    (function frame(now) {
      const k = (now - t0) / life;
      if (k >= 1 || !cv.isConnected) return cv.remove();
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      for (const p of parts) {
        p.vy += 0.32;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        ctx.restore();
      }
      requestAnimationFrame(frame);
    })(t0);
  }

  // ---------- events ----------

  // ---------- ヘッダーの あそび(ボールと せんしゅ) ----------
  // ボールも せんしゅも じゅうりょくつきの かんたんな ぶつりで うごかす。
  // ざひょうは「いつもの ばしょ」を (0, 0) と した px。ひだりが マイナス、うえが マイナス。

  const HERO_G = 1700; // じゅうりょく (px/s²)
  const sim = { ball: null, kid: null };
  const rnd = (a, b) => a + Math.random() * (b - a);

  /** ヘッダーに きえる かざり(ひのこ・きらめき)を だす */
  function heroFx(hero, x, y, html, frames, duration) {
    const el = document.createElement('i');
    el.className = 'herofx';
    el.innerHTML = html;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    hero.append(el);
    el.animate(frames, { duration, easing: 'ease-out' }).onfinish = () => el.remove();
  }

  const TWINKLE = '<svg viewBox="0 0 24 24"><path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" fill="#fff" stroke="#2b2d42" stroke-width="1.5" stroke-linejoin="round"/></svg>';

  function shakeGoal(power = 1) {
    const goal = document.getElementById('heroGoal');
    goal?.closest('.goalart').animate(
      [0, -4, 3, -2, 1, 0].map((d) => ({ transform: `translateX(${d * power}px)` })),
      { duration: 260 + 120 * power },
    );
  }

  /**
   * ボールを とばす。kind: normal / bar(クロスバー) / fire(ファイヤー) / sky(そらの かなた) / pop(その場で ぽん)
   */
  function launchBall(ball, kind) {
    const hero = ball.closest('.hero');
    const goalEl = document.getElementById('heroGoal');
    if (!hero || !goalEl || sim.ball) return;
    const hr = hero.getBoundingClientRect();
    const br = ball.getBoundingClientRect();
    const r = ball.offsetWidth / 2;
    ball.classList.add('kicked'); // いつもの はねる アニメを とめる
    const home = ball.getBoundingClientRect();
    const hx = home.left + r;
    const hy = home.top + r;
    const gr = goalEl.getBoundingClientRect();
    const goal = { l: gr.left - hx, r: gr.right - hx, t: gr.top - hy };
    const wallL = hr.left + r + 3 - hx;
    const wallR = 9; // せんしゅの あし

    const s = {
      x: 0, y: Math.min(0, br.top + r - hy), vx: 0, vy: 0,
      a: 0, w: 0, sq: 0, sqAxis: 'y', t: 0, netted: false, gone: false, fire: kind === 'fire',
    };
    const aim = (tx, ty, T) => {
      s.vx = (tx - s.x) / T;
      s.vy = (ty - s.y) / T - (HERO_G * T) / 2;
    };
    const mouthX = goal.l + (goal.r - goal.l) * rnd(0.45, 0.75);
    if (kind === 'pop') { s.vy = -rnd(330, 420); s.vx = rnd(-30, 30); }
    else if (kind === 'sky') { s.vx = -rnd(40, 90); s.vy = -rnd(1450, 1650); }
    else if (kind === 'bar') aim(goal.l + (goal.r - goal.l) * rnd(0.35, 0.8), goal.t - r * 0.35, rnd(0.5, 0.6));
    else if (kind === 'fire') aim(mouthX, goal.t * rnd(0.3, 0.45), 0.27);
    else aim(mouthX, goal.t * rnd(0.12, 0.55), rnd(0.46, 0.66));
    s.w = s.vx / r * rnd(0.6, 1.1);
    if (s.fire) ball.classList.add('fire');

    const bump = (speed, axis) => { s.sq = Math.min(0.32, speed / 2600); s.sqAxis = axis; };
    let last = performance.now();
    let fxClock = 0;

    function finish() {
      sim.ball = null;
      ball.classList.remove('kicked', 'fire');
      ball.style.transform = '';
    }

    function step(now) {
      if (!ball.isConnected) { sim.ball = null; return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      s.t += dt;
      // こまかく わけて けいさん(すりぬけ ぼうし。コマおちしても おなじ はやさ)
      const steps = Math.max(1, Math.ceil(dt / 0.006));
      const h = dt / steps;
      for (let n = 0; n < steps; n++) {
        s.vy += HERO_G * h;
        const onGround = s.y >= -0.5 && Math.abs(s.vy) < 60;
        if (onGround) {
          // グラウンドは すこしだけ いつもの ばしょへ かたむいている
          const near = Math.abs(s.x) < 45;
          s.vx += Math.max(-230, Math.min(230, -s.x * (near ? 16 : 3.2))) * h;
          s.vx *= Math.exp(-(near ? 6.5 : 0.9) * h);
          s.w += (s.vx / r - s.w) * Math.min(1, 14 * h);
        } else {
          s.vx *= Math.exp(-0.12 * h);
        }
        // ゴールの なか: ネットが いきおいを すいとる
        const inMouth = s.x > goal.l && s.x < goal.r - r * 0.3 && s.y > goal.t + r * 0.7;
        if (inMouth && s.vx < -40 && !onGround) {
          if (!s.netted) {
            s.netted = true;
            navigator.vibrate?.(s.fire ? 60 : 25);
            shakeGoal(s.fire ? 2 : 1);
          }
          const drag = Math.exp(-(s.fire ? 9 : 6) * h);
          s.vx *= drag; s.vy *= Math.exp(-2.5 * h); s.w *= drag;
        }
        s.x += s.vx * h;
        s.y += s.vy * h;
        s.a += s.w * h;
        // じめん
        if (s.y > 0) {
          s.y = 0;
          if (s.vy > 70) {
            bump(s.vy, 'y');
            s.vy *= -0.58;
            s.vx += (s.w * r - s.vx) * 0.25; // かいてんが よこの うごきに すこし うつる
            s.w += (s.vx / r - s.w) * 0.5;
          } else s.vy = 0;
        }
        // ゴールの おく(ネット)と がめんの ひだりはし
        const back = Math.max(wallL, goal.l + r * 0.55);
        if (s.x < back && s.y > goal.t) { s.x = back; if (s.vx < 0) { bump(-s.vx, 'x'); s.vx *= -0.34; } }
        if (s.x < wallL) { s.x = wallL; if (s.vx < 0) { bump(-s.vx, 'x'); s.vx *= -0.5; } }
        // せんしゅの あし
        if (s.x > wallR && s.y > -70) {
          s.x = wallR;
          if (s.vx > 0) {
            if (s.vx > 130) jumpKid(document.querySelector('.herokid'), 'hop');
            bump(s.vx, 'x'); s.vx *= -0.36;
          }
        }
        // クロスバー(よこぼう)
        const cx = Math.max(goal.l, Math.min(goal.r, s.x));
        const dx = s.x - cx;
        const dy = s.y - goal.t;
        const d = Math.hypot(dx, dy);
        const R = r + 2.5;
        // ゴールは しょうめんから みた え。ふつうの シュートは バーの てまえを とおって ネットへ
        const barSolid = kind === 'bar' || kind === 'sky' || kind === 'pop';
        if (barSolid && d < R && d > 0.01) {
          const nx = dx / d; const ny = dy / d;
          const vn = s.vx * nx + s.vy * ny;
          s.x = cx + nx * R; s.y = goal.t + ny * R;
          if (vn < 0) {
            if (vn < -120) { navigator.vibrate?.(15); shakeGoal(0.6); }
            s.vx -= 1.62 * vn * nx; s.vy -= 1.62 * vn * ny;
            s.w *= -0.4;
          }
          if (ny < -0.7) s.vx += 300 * h; // バーの うえには とまらず、ころがり おちる
        }
      }
      s.sq *= Math.exp(-13 * dt);

      // えんしゅつ
      fxClock += dt;
      if (s.fire && fxClock > 0.028 && Math.hypot(s.vx, s.vy) > 160) {
        fxClock = 0;
        heroFx(hero, hx - hr.left + s.x + rnd(-5, 5), hy - hr.top + s.y + rnd(-5, 5),
          `<b style="background:${Math.random() < 0.5 ? '#ff8a3d' : '#ffd43b'}"></b>`,
          [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 0.95 }, { transform: 'translate(-50%,-90%) scale(.2)', opacity: 0 }], 380);
      } else if (s.fire && s.t > 1.2) { s.fire = false; ball.classList.remove('fire'); }
      const above = hy + s.y + r < hr.top;
      if (above && !s.gone && kind === 'sky') {
        s.gone = true;
        heroFx(hero, hx - hr.left + s.x, 18, TWINKLE,
          [{ transform: 'translate(-50%,-50%) scale(0) rotate(0)' }, { transform: 'translate(-50%,-50%) scale(1.25) rotate(90deg)', offset: 0.4 }, { transform: 'translate(-50%,-50%) scale(0) rotate(180deg)' }], 700);
      }

      const sx = s.sqAxis === 'y' ? 1 + s.sq * 0.6 : 1 - s.sq;
      const sy = s.sqAxis === 'y' ? 1 - s.sq : 1 + s.sq * 0.6;
      const oy = s.sqAxis === 'y' ? r * s.sq : 0;
      ball.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + oy).toFixed(1)}px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${s.a.toFixed(3)}rad)`;

      const resting = s.y >= -0.5 && Math.abs(s.vy) < 1 && Math.abs(s.x) < 2.5 && Math.abs(s.vx) < 16;
      if (resting || s.t > 14) return finish();
      sim.ball = requestAnimationFrame(step);
    }
    sim.ball = requestAnimationFrame(step);
  }

  /** ボールを タップ: たいていは シュート。たまに レアな キック */
  function kickHeroBall(ball) {
    if (sim.ball || reducedMotion()) return;
    const p = Math.random();
    launchBall(ball, p < 0.07 ? 'sky' : p < 0.16 ? 'fire' : p < 0.27 ? 'bar' : 'normal');
  }

  /**
   * せんしゅを ジャンプさせる。kind: jump / flip(ちゅうがえり) / spin(くるくる) / super(だいジャンプ) / hop(ボールが あたった)
   * とんでいる あいだに もういちど タップで 2だんジャンプ(ちゅうがえり つき)。
   */
  function jumpKid(el, kind) {
    if (!el || reducedMotion()) return;
    if (sim.kid) { if (kind !== 'hop') sim.kid.again?.(); return; }
    const POWER = { jump: 430, flip: 560, spin: 500, super: 1250, hop: 230 };
    const s = { y: 0, vy: 0, t: 0, rot: 0, turn: 0, sq: 0, phase: kind === 'hop' ? 'air' : 'squat', air: 0, kind, doubled: false };
    if (kind === 'hop') s.vy = -POWER.hop;
    let last = performance.now();
    const state = { raf: 0, again: null };
    sim.kid = state;
    state.again = () => {
      if (s.phase !== 'air' || s.doubled || s.kind === 'super') return;
      s.doubled = true;
      s.vy = -440;
      s.kind = 'flip';
      s.spinFrom = s.rot; s.spinT = 0; s.spinDur = (2 * 440) / HERO_G + 0.12;
    };
    const airTime = (v) => (2 * v) / HERO_G;

    function step(now) {
      if (!el.isConnected) { sim.kid = null; return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      s.t += dt;
      if (s.phase === 'squat') {
        // ふみきる まえに ちょっと しゃがむ
        s.sq = Math.min(1, s.t / 0.1) * (s.kind === 'super' ? 0.24 : 0.14);
        if (s.t >= (s.kind === 'super' ? 0.22 : 0.1)) {
          s.phase = 'air'; s.vy = -POWER[s.kind]; s.sq = -0.08;
          if (s.kind === 'flip') { s.spinFrom = 0; s.spinT = 0; s.spinDur = airTime(POWER.flip); }
        }
      } else if (s.phase === 'air') {
        s.vy += HERO_G * dt;
        s.y += s.vy * dt;
        s.air += dt;
        s.sq += (-Math.min(0.1, Math.abs(s.vy) / 6000) - s.sq) * Math.min(1, 12 * dt); // とんでいる あいだは すこし のびる
        if (s.kind === 'flip' && s.spinDur) {
          s.spinT = Math.min(1, s.spinT + dt / s.spinDur);
          s.rot = s.spinFrom - 360 * (s.spinT * s.spinT * (3 - 2 * s.spinT));
        }
        if (s.kind === 'spin') s.turn = Math.min(1, s.air / airTime(POWER.spin)) * 720;
        if (s.y >= 0) {
          const hit = s.vy;
          s.y = 0; s.vy = 0; s.rot = 0; s.turn = 0;
          s.phase = 'land'; s.t = 0; el.style.transformOrigin = '50% 100%'; s.sq = Math.min(0.3, hit / 2600);
          if (hit > 900) {
            // だいジャンプの ちゃくち: じめんが ゆれて ボールが はねる
            navigator.vibrate?.(40);
            el.closest('.hero')?.animate([0, 4, -3, 2, 0].map((d) => ({ transform: `translateY(${d}px)` })), { duration: 280 });
            const ball = document.querySelector('.heroball');
            if (ball) launchBall(ball, 'pop');
          }
        }
      } else {
        // ちゃくち: つぶれて ばねの ように もどる
        s.sq = s.sq * Math.exp(-9 * dt);
        const wob = s.sq * Math.cos(s.t * 26);
        if (s.t > 0.4) { el.style.transform = ''; sim.kid = null; return; }
        el.style.transform = `scale(${(1 + wob * 0.5).toFixed(3)}, ${(1 - wob).toFixed(3)})`;
        state.raf = requestAnimationFrame(step);
        return;
      }
      el.style.transform = `translateY(${s.y.toFixed(1)}px) rotate(${s.rot.toFixed(1)}deg) scale(${((1 + s.sq * 0.5) * Math.cos((s.turn * Math.PI) / 180)).toFixed(3)}, ${(1 - s.sq).toFixed(3)})`;
      el.style.transformOrigin = s.phase === 'air' && s.kind === 'flip' ? '50% 50%' : '50% 100%';
      state.raf = requestAnimationFrame(step);
    }
    state.raf = requestAnimationFrame(step);
  }

  /** せんしゅを タップ: たいていは ジャンプ。たまに レアな うごき */
  function tapHeroKid(el) {
    if (sim.kid) return jumpKid(el);
    const p = Math.random();
    jumpKid(el, p < 0.06 ? 'super' : p < 0.16 ? 'spin' : p < 0.27 ? 'flip' : 'jump');
  }

  const actions = {
    kick: kickHeroBall,
    jump: tapHeroKid,
    start,
    home: () => go('home'),
    back,
    next,
    quit() {
      if (confirm('ふりかえりを やめる? (ここまでの ないようは きえるよ)')) go('home');
    },
    kind(el) {
      draft.kind = el.dataset.kind;
      next();
    },
    toggle(el) {
      toggle({ i: el.dataset.i, t: el.dataset.t });
    },
    answer(el, ev) {
      // ゴールは タップした ところへ とぶ(キーボードの ときは おまかせ)
      const aim = el.dataset.r === 'goal' && ev.detail > 0 ? { x: ev.clientX, y: ev.clientY } : undefined;
      answer(el.dataset.r, aim);
    },
    badge(el) {
      const b = BADGES.find((x) => x.id === el.dataset.id);
      toast(`${b.name}:${b.how}`);
    },
    jersey(el) {
      const j = JERSEYS.find((x) => x.c === el.dataset.c);
      if (el.classList.contains('locked')) return toast(`レベル${j.lv}で ゲット!`);
      data.jersey = j.c;
      save();
      render();
    },
    delete(el) {
      if (!confirm('この きろくを けす?')) return;
      data.sessions = data.sessions.filter((s) => s.id !== el.dataset.id);
      save();
      render();
    },
  };

  app.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || busy) return;
    actions[el.dataset.act]?.(el, ev);
  });

  app.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.dataset.form === 'add') addCustom(ev.target.elements.t.value);
  });

  render();
})();
