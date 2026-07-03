# 銀髮樂活健康誌（免費版實作）

依據《[銀髮健康知識平台規格書](銀髮健康知識平台規格書.md)》開發的 MVP，**全程零費用**：
無伺服器、無付費 API、無付費 TTS、可部署到免費靜態網站空間。

## 🌐 正式網址（GitHub Pages）

- **長輩端 App**：https://curtis55688.github.io/senior-health-weekly/
- **審核後台**：https://curtis55688.github.io/senior-health-weekly/admin.html
- 程式碼：https://github.com/Curtis55688/senior-health-weekly

用手機瀏覽器開啟後選「加入主畫面」，即可像 App 一樣使用。
每週更新後執行 `git push origin main && git subtree push --prefix app origin gh-pages` 重新發布。

## 免費方案對照

| 規格項目 | 付費做法 | 本專案的免費做法 |
|----------|----------|------------------|
| 前端 | Next.js + 主機 | 純 HTML/CSS/JS 的 PWA，免建置、免費靜態託管 |
| 後端/資料庫 | 輕量後端 + DB | 文章為靜態 JSON；已讀、進度、字體偏好存裝置 localStorage（免登入） |
| Podcast TTS | ElevenLabs / Google TTS | 手機內建語音合成（Web Speech API），雙主持人以不同聲線或音調區分，離線可用 |
| 圖片 | 授權圖庫 / AI 生圖 | 程式產生的 SVG 示意圖（標註「示意圖」） |
| 內容產製 | Claude API 自動化 | 每週由家人用 Claude Code 跑一次流水線（見 pipeline/） |
| 推播通知 | 推播服務 | 以 LINE 家庭群組貼連結取代（免費版不做推播） |

## 專案結構

```
app/                  ← 部署這個資料夾即可上線
  index.html          長輩端 App（本週文章 / 聽 Podcast / 以前的文章）
  admin.html          管理者審核後台（AI 初審 + 人工核可）
  css/style.css       大字、AAA 對比、56px 觸控區
  js/app.js           路由、TTS 雙主持人播放器、狀態記憶
  sw.js               離線快取（Service Worker）
  manifest.webmanifest  PWA 設定（可加入主畫面）
  data/weeks.json     週次索引與主持人設定
  data/2026-W27/      本週 10 篇文章（含 Podcast 對談腳本）
pipeline/             每週更新流程與 Claude Code 提示詞
```

## 本機試用

```bash
cd app
python3 -m http.server 8000
```

瀏覽器開 `http://localhost:8000`（長輩端）與 `http://localhost:8000/admin.html`（審核後台）。

> 需要用 http 伺服器開啟（不能直接雙擊 index.html），因為要讀取 JSON 與註冊離線快取。

## 免費部署（擇一）

1. **GitHub Pages**：把 `app/` 內容推到 repo，Settings → Pages 啟用。
2. **Cloudflare Pages / Netlify**：拖曳 `app/` 資料夾上傳即可，均有免費額度。

部署後把網址傳給長輩，用手機瀏覽器開啟，選「加入主畫面」即像 App 一樣使用；
本週文章與介面會自動快取，捷運、醫院等收訊差的地方也能閱讀聆聽。

## 每週更新

見 [pipeline/每週更新流程.md](pipeline/每週更新流程.md)：
週五用 Claude Code 產生下週內容 → 週六在 admin.html 審核 → 週日重新部署。

## 功能對照規格書

- ✅ 三分頁導覽（本週文章／聽 Podcast／以前的文章），只用點按與捲動
- ✅ 三段字體（22 / 26 / 30px 起跳）、偏好記憶、米白底深字（WCAG AAA）
- ✅ 文章固定模板：一分鐘重點、小節、醫師怎麼說、資料來源、免責聲明
- ✅ 已讀打勾、閱讀進度記憶
- ✅ 雙主持人（淑芬 × 阿德）對談 Podcast：單集播放、本週合輯連續播（自動報題）、上一句、語速 0.8x/1x/1.2x（預設偏慢）
- ✅ 離線快取（PWA + Service Worker）、免登入、無廣告、無追蹤
- ✅ 審核後台：誇大用語紅旗偵測、來源白名單比對、預覽／試聽／核可／退回
- ⏸ 免費版未含：伺服器推播通知、Apple/Spotify Podcast RSS（需產出音檔，屬付費升級路徑）

## 付費升級路徑（未來可選）

- TTS 換 Google Cloud TTS 多人對話模式或 ElevenLabs，預先產出 MP3 → 即可上架 Apple/Spotify Podcast
- 內容流水線改 Claude API + 排程，全自動週更
- 加上輕量後端（如 Cloudflare Workers + D1）做家人共讀統計
