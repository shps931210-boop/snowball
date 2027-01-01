# Snowball 個人投資研究站

個人用的台股研究網站，三頁：

- **個股研究**：股價走勢與均線、本益比、EPS、殖利率、近 12 個月月營收、技術面、三大法人買賣超
- **買賣訊號**：依估值、本益比位置、成長、技術面、法人籌碼評分，給出建議買進／中立／建議賣出／不值得投資；附近三年實績、未來三年推估與本益比河流估值
- **投資組合**：記錄買賣，算平均成本、手續費、證交稅、損益、資產配置

## 資料怎麼更新
`.github/workflows/trigger.yml`（準時觸發）在每個交易日台灣時間 15:00（收盤行情）、17:45（三大法人）、21:45（融資融券）啟動 `update.yml` 和 `groups.yml`。GitHub 內建排程常晚 6～8 小時，所以改由它準時啟動。
`update.yml` 執行 `scripts/fetch.py`：每日開高低收、成交量、三大法人向證交所／櫃買一次抓全部股票；新股票補歷史、月營收、財報、本益比河流、資券、新聞、股利才用 FinMind（有新資料才抓，免費額度夠用），寫進 `data/`。
- 要追蹤新股票：在網站「個股研究」頁最下面的「自己新增追蹤股票」輸入代號（第一次要設定 GitHub 金鑰，步驟寫在頁面上），或直接在 `scripts/universe.txt` 加一行代號
- 選用：Settings → Secrets and variables → Actions 新增 `FINMIND_TOKEN`，抓取額度較高
- 「推估」是用近四季 EPS 與近 12 個月營收成長率外推，不是法人預估

## 開啟網站
Settings → Pages → Source 選「Deploy from a branch」，Branch 選 `main`、資料夾 `/ (root)`，按 Save。

## 手機、電腦同步（選用）
1. 在 Supabase 新增專案，到 SQL Editor 執行 `supabase.sql`
2. 把 Project URL 與 publishable key 填進 `config.js`
