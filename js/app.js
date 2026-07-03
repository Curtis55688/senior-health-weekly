/* ============================================================
   銀髮樂活健康誌 — 主程式（免費版）
   - 無後端：文章為靜態 JSON，狀態存在裝置 localStorage
   - Podcast：瀏覽器內建 Web Speech API 合成雙主持人對談（免費、可離線）
   ============================================================ */

'use strict';

const $app = document.getElementById('app');
const $tabbar = document.getElementById('tabbar');

/* ---------------- 本機儲存 ---------------- */
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('lhz.' + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('lhz.' + key, JSON.stringify(value)); } catch (e) {}
  }
};

/* ---------------- 主題分類設定 ---------------- */
const CATEGORIES = {
  '疾病預防': { chipBg: '#F6D5D5', chipInk: '#7A1F1F', g1: '#E8A9A0', g2: '#F6D5C5', emoji: '🩺' },
  '飲食營養': { chipBg: '#E2EFD9', chipInk: '#2F5D1F', g1: '#A8CE93', g2: '#E2EFC9', emoji: '🥗' },
  '運動復健': { chipBg: '#D9E8F6', chipInk: '#1F4C7A', g1: '#93B8DC', g2: '#D9E8F6', emoji: '🚶' },
  '心理睡眠': { chipBg: '#E8DEF3', chipInk: '#4B2F72', g1: '#B8A3D6', g2: '#E8DEF3', emoji: '🌙' },
  '醫療新知': { chipBg: '#FBE8CC', chipInk: '#7A4E12', g1: '#E5B97E', g2: '#FBE8CC', emoji: '💉' },
  '生活保健': { chipBg: '#D8F0EC', chipInk: '#175E52', g1: '#8FCFC2', g2: '#D8F0EC', emoji: '🪥' }
};

function catOf(article) {
  return CATEGORIES[article.category] || CATEGORIES['生活保健'];
}

/* 免費方案：以程式產生 SVG 示意圖，取代付費圖庫 */
function coverSVG(article, height) {
  const c = catOf(article);
  const h = height || 200;
  const gid = 'g' + article.id + h;
  return `<svg class="card-cover" viewBox="0 0 720 ${h}" role="img" aria-label="${article.category}示意圖" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c.g1}"/><stop offset="1" stop-color="${c.g2}"/>
    </linearGradient></defs>
    <rect width="720" height="${h}" fill="url(#${gid})"/>
    <circle cx="600" cy="${h / 2}" r="${h * 0.62}" fill="#FFFFFF" opacity="0.25"/>
    <text x="600" y="${h / 2 + h * 0.16}" font-size="${h * 0.45}" text-anchor="middle">${c.emoji}</text>
    <text x="24" y="${h - 18}" font-size="20" fill="#3A3A34" opacity="0.85">示意圖</text>
  </svg>`;
}

/* ---------------- 資料載入 ---------------- */
const data = { weeksIndex: null, articles: {} };

async function loadWeeksIndex() {
  if (!data.weeksIndex) {
    const res = await fetch('data/weeks.json');
    data.weeksIndex = await res.json();
  }
  return data.weeksIndex;
}

async function loadWeekArticles(weekId) {
  const idx = await loadWeeksIndex();
  const week = idx.weeks.find(w => w.id === weekId);
  if (!week) return null;
  if (!data.articles[weekId]) {
    const list = await Promise.all(
      week.articleIds.map(aid =>
        fetch(`data/${weekId}/${aid}.json`).then(r => r.json())
      )
    );
    data.articles[weekId] = list;
  }
  return { week, articles: data.articles[weekId] };
}

/* ---------------- 已讀 / 進度 ---------------- */
function readKey(weekId, aid) { return weekId + '/' + aid; }
function isRead(weekId, aid) { return !!store.get('read', {})[readKey(weekId, aid)]; }
function markRead(weekId, aid) {
  const m = store.get('read', {});
  m[readKey(weekId, aid)] = true;
  store.set('read', m);
}

/* ---------------- 字體大小 ---------------- */
function applyFont() {
  document.documentElement.dataset.font = store.get('font', 'std');
}
function openFontPanel() {
  const cur = store.get('font', 'std');
  const panel = document.createElement('div');
  panel.className = 'font-panel';
  panel.innerHTML = `
    <div class="panel-box" role="dialog" aria-label="字體大小設定">
      <h2>選擇字體大小</h2>
      <button data-size="std" class="${cur === 'std' ? 'selected' : ''}" style="font-size:22px">標準</button>
      <button data-size="big" class="${cur === 'big' ? 'selected' : ''}" style="font-size:26px">大</button>
      <button data-size="xl" class="${cur === 'xl' ? 'selected' : ''}" style="font-size:30px">特大</button>
      <button data-size="" style="background:#EFEBE0">關閉</button>
    </div>`;
  panel.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (btn && btn.dataset.size) {
      store.set('font', btn.dataset.size);
      applyFont();
    }
    if (btn || e.target === panel) panel.remove();
  });
  document.body.appendChild(panel);
}

/* ============================================================
   TTS 播放器（雙主持人對談，Web Speech API）
   ============================================================ */
const tts = {
  playlist: [],      // [{weekId, id, title, script:[{s,t}]}]
  epIdx: 0,
  lineIdx: 0,
  playing: false,
  rate: store.get('rate', 0.9),
  gen: 0,            // 世代號：取消後忽略舊的 onend
  voiceA: null,
  voiceB: null,
  supported: 'speechSynthesis' in window
};

function pickVoices() {
  if (!tts.supported) return;
  const all = speechSynthesis.getVoices();
  const zhTW = all.filter(v => /zh[-_]TW/i.test(v.lang));
  const zh = zhTW.length ? zhTW : all.filter(v => /^zh/i.test(v.lang));
  if (!zh.length) return;
  // 盡量挑兩個不同聲線；只有一個時以音調高低區分兩位主持人
  const female = zh.find(v => /美|佳|Mei|Female|female|雅/.test(v.name));
  const male = zh.find(v => v !== female);
  tts.voiceA = female || zh[0];
  tts.voiceB = (male && male !== tts.voiceA) ? male : zh[0];
}
if (tts.supported) {
  pickVoices();
  speechSynthesis.onvoiceschanged = pickVoices;
}

function ttsStop() {
  tts.gen++;
  tts.playing = false;
  if (tts.supported) speechSynthesis.cancel();
}

function currentEpisode() { return tts.playlist[tts.epIdx]; }
function currentLine() {
  const ep = currentEpisode();
  return ep ? ep.script[tts.lineIdx] : null;
}

function speakCurrentLine() {
  const line = currentLine();
  if (!line || !tts.supported) return;
  const myGen = tts.gen;
  const u = new SpeechSynthesisUtterance(line.t);
  const isA = line.s === 'A';
  const voice = isA ? tts.voiceA : tts.voiceB;
  if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = 'zh-TW'; }
  u.rate = tts.rate;
  // 同一聲線時用音調區分兩位主持人
  u.pitch = (tts.voiceA === tts.voiceB) ? (isA ? 1.25 : 0.85) : 1.0;
  u.onend = () => { if (myGen === tts.gen && tts.playing) ttsAdvance(); };
  u.onerror = () => { if (myGen === tts.gen && tts.playing) ttsAdvance(); };
  speechSynthesis.speak(u);
  updatePlayerUI();
}

function ttsAdvance() {
  const ep = currentEpisode();
  if (!ep) return;
  if (tts.lineIdx < ep.script.length - 1) {
    tts.lineIdx++;
    speakCurrentLine();
  } else if (tts.epIdx < tts.playlist.length - 1) {
    tts.epIdx++;
    tts.lineIdx = 0;
    markRead(currentEpisode().weekId, currentEpisode().id);
    speakCurrentLine();
  } else {
    tts.playing = false;
    tts.lineIdx = 0;
    updatePlayerUI();
  }
}

function ttsPlayPause() {
  if (!tts.supported) return;
  if (tts.playing) {
    tts.gen++;
    tts.playing = false;
    speechSynthesis.cancel();
    updatePlayerUI();
  } else {
    tts.gen++;
    tts.playing = true;
    speechSynthesis.cancel();
    speakCurrentLine();
  }
}

function ttsPrevLine() {
  tts.gen++;
  if (tts.supported) speechSynthesis.cancel();
  tts.lineIdx = Math.max(0, tts.lineIdx - 1);
  if (tts.playing) speakCurrentLine(); else updatePlayerUI();
}

function ttsJumpEpisode(delta) {
  const next = tts.epIdx + delta;
  if (next < 0 || next >= tts.playlist.length) return;
  tts.gen++;
  if (tts.supported) speechSynthesis.cancel();
  tts.epIdx = next;
  tts.lineIdx = 0;
  if (tts.playing) speakCurrentLine(); else updatePlayerUI();
}

function ttsCycleRate() {
  const steps = [0.75, 0.9, 1.1];           // 顯示為 0.8x / 1x / 1.2x（預設偏慢）
  const i = steps.indexOf(tts.rate);
  tts.rate = steps[(i + 1) % steps.length];
  store.set('rate', tts.rate);
  if (tts.playing) { tts.gen++; speechSynthesis.cancel(); speakCurrentLine(); }
  else updatePlayerUI();
}

function rateLabel() {
  return { 0.75: '0.8x', 0.9: '1x', 1.1: '1.2x' }[tts.rate] || '1x';
}

/* 把每集腳本加上合輯報題（「接下來我們聊第 N 篇…」） */
function buildPlaylist(weekId, articles, withIntro) {
  return articles.map((a, i) => {
    const script = a.podcast.slice();
    if (withIntro && i > 0) {
      script.unshift({ s: 'B', t: `接下來，我們聊第${i + 1}篇：${a.title}。` });
    }
    return { weekId, id: a.id, title: a.title, script };
  });
}

/* ============================================================
   畫面（Views）
   ============================================================ */
let currentView = 'home';

function setTab(name) {
  currentView = name;
  const showTabs = ['home', 'podcast', 'archive'].includes(name);
  $tabbar.classList.toggle('hidden', !showTabs);
  $tabbar.querySelectorAll('.tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === name));
  window.scrollTo(0, 0);
}

function articleCard(weekId, a) {
  const c = catOf(a);
  const read = isRead(weekId, a.id);
  return `
  <article class="card">
    ${coverSVG(a, 190)}
    <div class="card-body">
      <span class="chip" style="background:${c.chipBg};color:${c.chipInk}">${a.category}</span>
      ${read ? '<div class="read-badge">✅ 已經看過了</div>' : ''}
      <h2 class="card-title">${a.title}</h2>
      <div class="card-actions">
        <button class="primary" onclick="location.hash='#/article/${weekId}/${a.id}'">📖 閱讀</button>
        <button onclick="location.hash='#/player/${weekId}/${a.id}'">🔊 聆聽</button>
      </div>
    </div>
  </article>`;
}

async function renderHome() {
  setTab('home');
  const idx = await loadWeeksIndex();
  const { week, articles } = await loadWeekArticles(idx.current);
  const readCount = articles.filter(a => isRead(week.id, a.id)).length;
  $app.innerHTML = `
    <h1 class="page-title">本週健康新知<br>（${week.label}）</h1>
    <p class="page-sub">共 ${articles.length} 篇，已看 ${readCount} 篇。點「閱讀」看文章，點「聆聽」用聽的。</p>
    ${articles.map(a => articleCard(week.id, a)).join('')}
  `;
}

async function renderPodcast() {
  setTab('podcast');
  const idx = await loadWeeksIndex();
  const { week, articles } = await loadWeekArticles(idx.current);
  $app.innerHTML = `
    <h1 class="page-title">聽 Podcast</h1>
    <p class="page-sub">由主持人${idx.hosts.a}和${idx.hosts.b}用聊天的方式，說給您聽。</p>
    <section class="mix-card">
      <h2>🎧 本週合輯</h2>
      <p>一鍵連續聽完本週 ${articles.length} 篇（約 50–70 分鐘）</p>
      <button onclick="location.hash='#/player/${week.id}/mix'">▶ 從頭開始聽</button>
    </section>
    ${articles.map((a, i) => `
      <div class="ep-item">
        <div class="ep-no">${i + 1}</div>
        <div class="ep-title">${a.title}</div>
        <button class="primary" onclick="location.hash='#/player/${week.id}/${a.id}'">▶ 播放</button>
      </div>`).join('')}
  `;
}

async function renderArchive() {
  setTab('archive');
  const idx = await loadWeeksIndex();
  const byMonth = {};
  idx.weeks.forEach(w => {
    const m = w.publishedAt.slice(0, 7);
    (byMonth[m] = byMonth[m] || []).push(w);
  });
  const months = Object.keys(byMonth).sort().reverse();
  $app.innerHTML = `
    <h1 class="page-title">以前的文章</h1>
    <p class="page-sub">依月份瀏覽，每一週都保存下來，隨時可以回頭看。</p>
    ${months.map(m => `
      <h2 class="month-head">${m.replace('-', ' 年 ')} 月</h2>
      ${byMonth[m].map(w => `
        <div class="week-item">
          <span>${w.label}</span>
          <button class="primary" onclick="location.hash='#/week/${w.id}'">看這一週</button>
        </div>`).join('')}
    `).join('')}
  `;
}

async function renderWeek(weekId) {
  setTab('archive');
  const result = await loadWeekArticles(weekId);
  if (!result) { location.hash = '#/archive'; return; }
  const { week, articles } = result;
  $app.innerHTML = `
    <div class="article-toolbar">
      <button onclick="location.hash='#/archive'">← 回上一頁</button>
    </div>
    <h1 class="page-title">${week.label}</h1>
    ${articles.map(a => articleCard(weekId, a)).join('')}
  `;
}

async function renderArticle(weekId, aid) {
  setTab('article');
  const result = await loadWeekArticles(weekId);
  if (!result) { location.hash = '#/home'; return; }
  const a = result.articles.find(x => x.id === aid);
  if (!a) { location.hash = '#/home'; return; }
  markRead(weekId, aid);
  const c = catOf(a);
  const sections = a.sections.map((sec, i) => `
    <h2 class="sec">${sec.h}</h2>
    ${sec.p.map(p => `<p>${p}</p>`).join('')}
    ${i === 0 ? coverSVG(a, 150).replace('card-cover', 'illus') + '<div class="illus-note">示意圖</div>' : ''}
  `).join('');
  $app.innerHTML = `
    <div class="article-toolbar">
      <button onclick="location.hash='#/home'">🏠 回首頁</button>
      <button onclick="openFontPanel()">🔠 字體大小</button>
      <button class="primary" onclick="location.hash='#/player/${weekId}/${a.id}'">🔊 播放語音</button>
    </div>
    <article class="article">
      ${coverSVG(a, 210)}
      <span class="chip" style="background:${c.chipBg};color:${c.chipInk};margin-top:12px">${a.category}</span>
      <h1>${a.title}</h1>
      <p class="meta">${result.week.label}．閱讀約 ${Math.max(2, Math.ceil(a.sections.reduce((n, s) => n + s.p.join('').length, 0) / 300))} 分鐘</p>
      <section class="keypoints">
        <h2>⭐ 一分鐘重點</h2>
        <ul>${a.keyPoints.map(k => `<li>${k}</li>`).join('')}</ul>
      </section>
      ${sections}
      <section class="expert">
        <h2>👨‍⚕️ 醫師怎麼說</h2>
        <p>${a.expert}</p>
      </section>
      <button class="primary listen-cta" onclick="location.hash='#/player/${weekId}/${a.id}'">🔊 聽這一篇（約 6–8 分鐘）</button>
      <section class="sources">
        <h2>📚 資料來源</h2>
        <ul>${a.sources.map(s => `<li>${s.name}：<a href="${s.url}" target="_blank" rel="noopener">${s.url}</a></li>`).join('')}</ul>
      </section>
      <p class="disclaimer">本文為健康知識分享，不能取代醫師診斷。<br>如有不適請就醫。</p>
    </article>
  `;
  // 閱讀進度：回到上次位置
  const posKey = 'pos.' + readKey(weekId, aid);
  const saved = store.get(posKey, 0);
  if (saved > 0) setTimeout(() => window.scrollTo(0, saved), 60);
  let timer = null;
  const onScroll = () => {
    clearTimeout(timer);
    timer = setTimeout(() => store.set(posKey, window.scrollY), 250);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  cleanupFns.push(() => window.removeEventListener('scroll', onScroll));
}

async function renderPlayer(weekId, spec) {
  setTab('player');
  const result = await loadWeekArticles(weekId);
  if (!result) { location.hash = '#/home'; return; }
  const { articles } = result;
  ttsStop();
  if (spec === 'mix') {
    tts.playlist = buildPlaylist(weekId, articles, true);
    tts.epIdx = 0;
  } else {
    const a = articles.find(x => x.id === spec);
    if (!a) { location.hash = '#/podcast'; return; }
    tts.playlist = buildPlaylist(weekId, [a], false);
    tts.epIdx = 0;
    markRead(weekId, spec);
  }
  tts.lineIdx = 0;
  const isMix = spec === 'mix';
  $app.innerHTML = `
    <div class="article-toolbar">
      <button onclick="history.back()">← 回上一頁</button>
      <button onclick="openFontPanel()">🔠 字體大小</button>
    </div>
    <div class="player">
      <div class="now-title" id="pl-title"></div>
      <div class="ep-count" id="pl-count"></div>
      <div class="caption-box">
        <div class="speaker" id="pl-speaker">準備好了</div>
        <div class="line" id="pl-line">按下面的大按鈕開始播放</div>
      </div>
      <button class="play-big" id="pl-play" onclick="ttsPlayPause()" aria-label="播放或暫停">▶</button>
      <div class="player-row">
        ${isMix ? `<button onclick="ttsJumpEpisode(-1)">⏮ 上一篇</button>` : ''}
        <button onclick="ttsPrevLine()">↩ 上一句</button>
        ${isMix ? `<button onclick="ttsJumpEpisode(1)">下一篇 ⏭</button>` : ''}
        <button onclick="ttsCycleRate()" id="pl-rate">語速 ${rateLabel()}</button>
      </div>
      ${tts.supported
        ? '<p class="tts-note">語音由手機內建語音合成，免費、離線也能聽。</p>'
        : '<p class="tts-note">很抱歉，這台裝置不支援語音播放，請改用「閱讀」模式。</p>'}
    </div>
  `;
  updatePlayerUI();
}

function updatePlayerUI() {
  const $t = document.getElementById('pl-title');
  if (!$t) return;
  const ep = currentEpisode();
  const line = currentLine();
  const hosts = (data.weeksIndex && data.weeksIndex.hosts) || { a: '主持人A', b: '主持人B' };
  $t.textContent = ep ? ep.title : '';
  document.getElementById('pl-count').textContent =
    tts.playlist.length > 1 ? `第 ${tts.epIdx + 1} 篇，共 ${tts.playlist.length} 篇` : '單篇播放';
  if (line) {
    document.getElementById('pl-speaker').textContent =
      (line.s === 'A' ? '🙋 ' + hosts.a : '🧑‍⚕️ ' + hosts.b) + ' 說：';
    document.getElementById('pl-line').textContent = line.t;
  }
  document.getElementById('pl-play').textContent = tts.playing ? '⏸' : '▶';
  document.getElementById('pl-rate').textContent = '語速 ' + rateLabel();
}

/* ---------------- 路由 ---------------- */
let cleanupFns = [];

async function route() {
  cleanupFns.forEach(fn => fn());
  cleanupFns = [];
  if (currentView === 'player') ttsStop();
  const hash = location.hash || '#/home';
  const parts = hash.replace(/^#\//, '').split('/');
  try {
    if (parts[0] === 'home') await renderHome();
    else if (parts[0] === 'podcast') await renderPodcast();
    else if (parts[0] === 'archive') await renderArchive();
    else if (parts[0] === 'week') await renderWeek(parts[1]);
    else if (parts[0] === 'article') await renderArticle(parts[1], parts[2]);
    else if (parts[0] === 'player') await renderPlayer(parts[1], parts[2]);
    else await renderHome();
  } catch (err) {
    $app.innerHTML = `<div class="loading">內容載入失敗，請檢查網路後重試。<br><button class="primary" style="margin-top:16px" onclick="location.reload()">重新載入</button></div>`;
  }
}

$tabbar.addEventListener('click', e => {
  const btn = e.target.closest('.tab-btn');
  if (btn) location.hash = '#/' + btn.dataset.tab;
});
window.addEventListener('hashchange', route);
window.addEventListener('pagehide', ttsStop);

applyFont();
route();
