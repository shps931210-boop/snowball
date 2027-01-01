"""大盤資料：每天盤後由 GitHub Actions 執行（在 fetch.py 之後），寫出 data/market.json 給「大盤」分頁。

資料來源
  證交所開放資料（openapi.twse.com.tw，免費、不用金鑰）
    MI_INDEX        加權指數與各類股指數收盤、漲跌
    FMTQIK          本月每日成交金額、成交股數
    MI_5MINS_HIST   本月加權指數開高低收
    STOCK_DAY_ALL   上市個股當日收盤、成交金額（成交金額排名、各類股成交金額）
    BWIBBU_ALL      上市個股當日本益比
    t187ap03_L      上市公司產業別、已發行股數（算市值）
  FinMind
    TaiwanStockPrice TAIEX   加權指數歷史日線（K 線、走勢）
    TaiwanStockPER / TaiwanStockPrice   前 30 大市值股的歷史本益比與收盤價（只在第一次或缺資料時抓）

大盤本益比的算法（免費資料拿不到法人預估 EPS，所以用「過去四季 EPS」的本益比代替）
  取目前市值前 30 大的上市公司，每月月底：
    大盤本益比 = Σ 市值 ÷ Σ（市值 ÷ 個股本益比）＝ 30 檔合計市值 ÷ 30 檔合計近四季獲利
  市值用當月收盤價 × 目前已發行股數；本益比空白（虧損）的公司當月不列入。

某一項抓取失敗時保留上一次成功的資料。只用 Python 內建模組。
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data"
API = "https://api.finmindtrade.com/api/v4/data"
TWSE = "https://openapi.twse.com.tw/v1/"
TOKEN = os.environ.get("FINMIND_TOKEN", "").strip()
TW = timezone(timedelta(hours=8))
TODAY = datetime.now(TW).date()
TOP_N = 30

# 證交所產業別代碼 → 類股名稱（和 MI_INDEX 的「○○類指數」對應）
IND = {"01": "水泥", "02": "食品", "03": "塑膠", "04": "紡織纖維", "05": "電機機械", "06": "電器電纜", "08": "玻璃陶瓷",
       "09": "造紙", "10": "鋼鐵", "11": "橡膠", "12": "汽車", "14": "建材營造", "15": "航運", "16": "觀光餐旅",
       "17": "金融保險", "18": "貿易百貨", "20": "其他", "21": "化學", "22": "生技醫療", "23": "油電燃氣", "24": "半導體",
       "25": "電腦及週邊設備", "26": "光電", "27": "通信網路", "28": "電子零組件", "29": "電子通路", "30": "資訊服務",
       "31": "其他電子", "35": "綠能環保", "36": "數位雲端", "37": "運動休閒", "38": "居家生活", "91": "存託憑證"}

_last = 0.0
calls = 0


def num(x):
    try:
        v = float(str(x).replace(",", "").strip())
        return v
    except (TypeError, ValueError):
        return None


def roc(d: str) -> str:
    """民國日期 1151218 → 2026-12-18"""
    d = d.strip()
    return f"{int(d[:-4]) + 1911}-{d[-4:-2]}-{d[-2:]}"


def twse(path: str) -> list[dict]:
    req = urllib.request.Request(TWSE + path, headers={"User-Agent": "snowball/1.0", "Accept": "application/json"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(5)
    return []


def finmind(dataset: str, data_id: str, start: date) -> list[dict]:
    global _last, calls
    wait = (0.8 if TOKEN else 1.3) - (time.time() - _last)
    if wait > 0:
        time.sleep(wait)
    q = urllib.parse.urlencode({"dataset": dataset, "data_id": data_id, "start_date": start.isoformat()})
    req = urllib.request.Request(API + "?" + q, headers={"User-Agent": "snowball/1.0"})
    if TOKEN:
        req.add_header("Authorization", "Bearer " + TOKEN)
    js = {}
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                js = json.load(r)
            break
        except Exception:
            if attempt == 2:
                raise
            time.sleep(5)
    _last = time.time()
    calls += 1
    if js.get("status") not in (200, None):
        raise RuntimeError(f"{dataset} {data_id}: {js.get('msg')}")
    return js.get("data") or []


def years_ago(n: float) -> date:
    return TODAY - timedelta(days=int(365.25 * n))


def load(name: str) -> dict:
    p = OUT / name
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def main() -> int:
    old = load("market.json")
    hist = load("market_hist.json")  # {"pe": {代號: {年月: [月底收盤, 月底本益比]}}}
    hist.setdefault("pe", {})
    m = dict(old)
    errors = []

    def step(name, fn):
        try:
            fn()
        except Exception as e:
            errors.append(f"{name}: {e}")
            print(name, "失敗：", e)

    tw = {}
    for key, path in [("idx", "exchangeReport/MI_INDEX"), ("qik", "exchangeReport/FMTQIK"), ("ohlc", "indicesReport/MI_5MINS_HIST"),
                      ("day", "exchangeReport/STOCK_DAY_ALL"), ("per", "exchangeReport/BWIBBU_ALL"), ("basic", "opendata/t187ap03_L")]:
        try:
            tw[key] = twse(path)
        except Exception as e:
            tw[key] = []
            errors.append(f"證交所 {path}: {e}")

    # ---------- 加權指數日線：FinMind 歷史 + 證交所本月 ----------
    def taiex():
        t = old.get("taiex") or {}
        rows = {d: [t["o"][i], t["h"][i], t["l"][i], t["c"][i], t["v"][i]] for i, d in enumerate(t.get("d", []))}
        start = years_ago(6.1)
        if rows and len(rows) > 1000:
            start = date.fromisoformat(max(rows)) - timedelta(days=20)
        try:
            for r in finmind("TaiwanStockPrice", "TAIEX", start):
                if r.get("close"):
                    rows[r["date"]] = [r.get("open") or r["close"], r.get("max") or r["close"], r.get("min") or r["close"], r["close"],
                                       round((r.get("Trading_money") or 0) / 1e8)]
        except Exception as e:
            errors.append(f"FinMind 加權指數: {e}")
        val = {roc(x["Date"]): round(num(x["TradeValue"]) / 1e8) for x in tw["qik"] if num(x.get("TradeValue"))}
        for x in tw["ohlc"]:
            d, c = roc(x["Date"]), num(x["ClosingIndex"])
            if c:
                rows[d] = [num(x["OpeningIndex"]) or c, num(x["HighestIndex"]) or c, num(x["LowestIndex"]) or c, c,
                           val.get(d) or (rows.get(d) or [0] * 5)[4]]
        for d, v in val.items():
            if d in rows:
                rows[d][4] = v
        ds = [d for d in sorted(rows) if d >= years_ago(6.1).isoformat()]
        if len(ds) < 2:
            raise RuntimeError("加權指數資料太少")
        m["taiex"] = {"d": ds, **{k: [round(rows[d][j], 2) if j < 4 else rows[d][4] for d in ds] for j, k in enumerate("ohlcv")}}
    step("加權指數", taiex)

    # ---------- 今日概況 ----------
    def head():
        x = next(r for r in tw["idx"] if r["指數"] == "發行量加權股價指數")
        sign = -1 if x["漲跌"].strip() == "-" else 1
        d = roc(x["日期"])
        q = next((r for r in tw["qik"] if roc(r["Date"]) == d), None)
        m["head"] = {"date": d, "close": num(x["收盤指數"]), "chg": round(sign * (num(x["漲跌點數"]) or 0), 2),
                     "pct": round(sign * abs(num(x["漲跌百分比"]) or 0), 2),  # 百分比本身已帶正負號，取絕對值再套方向
                     "value": round(num(q["TradeValue"]) / 1e8, 2) if q else None,
                     "shares": round(num(q["TradeVolume"]) / 1e8, 2) if q else None}
    step("今日概況", head)

    # ---------- 個股當日資料 ----------
    day = {x["Code"]: x for x in tw["day"]}
    basic = {x["公司代號"].strip(): x for x in tw["basic"]}
    perd = {x["Code"]: num(x.get("PEratio")) for x in tw["per"]}
    ddate = roc(tw["day"][0]["Date"]) if tw["day"] else None

    # ---------- 類股漲跌＋成交金額 ----------
    def sectors():
        val, tot = defaultdict(float), 0.0
        for c, x in day.items():
            v = num(x.get("TradeValue")) or 0
            b = basic.get(c)
            if b and b["產業別"] in IND:
                val[IND[b["產業別"]]] += v
                tot += v
        prev = old.get("sect") or {}
        prev_share = {r["name"]: r["share"] for r in prev.get("rows", [])} if prev.get("date") != ddate else (prev.get("prevShare") or {})
        rows = []
        for r in tw["idx"]:
            nm = r["指數"]
            if not nm.endswith("類指數") or "報酬" in nm:
                continue
            base = nm[:-3]
            if base not in val:
                continue
            sign = -1 if r["漲跌"].strip() == "-" else 1
            rows.append({"name": base, "idx": num(r["收盤指數"]), "pct": round(sign * abs(num(r["漲跌百分比"]) or 0), 2),
                         "val": round(val[base] / 1e8, 2), "share": round(val[base] / tot * 100, 2) if tot else None})
        rows.sort(key=lambda r: -r["val"])
        if not rows:
            raise RuntimeError("沒有類股資料")
        m["sect"] = {"date": ddate, "rows": rows, "total": round(tot / 1e8, 2), "prevShare": prev_share,
                     "prevDate": prev.get("date") if prev.get("date") != ddate else prev.get("prevDate")}
    step("類股", sectors)

    # ---------- 成交金額排名 ----------
    def top():
        rows = []
        for c, x in day.items():
            v, cl, ch = num(x.get("TradeValue")), num(x.get("ClosingPrice")), num(x.get("Change"))
            if not v or not cl:
                continue
            prev = cl - (ch or 0)
            rows.append({"code": c, "name": x["Name"].strip(), "close": cl, "chg": ch, "pct": round(ch / prev * 100, 2) if prev and ch is not None else None,
                         "val": round(v / 1e8, 2)})
        rows.sort(key=lambda r: -r["val"])
        m["top"] = {"date": ddate, "rows": rows[:30]}
    step("成交金額排名", top)

    # ---------- 大盤本益比（前 30 大市值，月資料） ----------
    def pe():
        caps = []
        for c, b in basic.items():
            x = day.get(c)
            sh, cl = num(b.get("已發行普通股數或TDR原股發行股數")), num(x.get("ClosingPrice")) if x else None
            if sh and cl and c.isdigit() and len(c) == 4:
                caps.append((cl * sh, c, sh))
        caps.sort(reverse=True)
        mem = caps[:TOP_N]
        if len(mem) < TOP_N:
            if old.get("pe"):
                return  # 證交所資料抓不到：保留舊的
            raise RuntimeError("市值資料不足")
        H = hist["pe"]
        cur_ym = ddate[:7] if ddate else TODAY.isoformat()[:7]
        for _, c, _ in mem:
            h = H.setdefault(c, {})
            if len(h) < 62:  # 第一次：補五年半的月底收盤與本益比
                try:
                    px = {}
                    local = OUT / "s" / f"{c}.json"
                    s = json.loads(local.read_text(encoding="utf-8")) if local.exists() else {}
                    P = s.get("price") or {}
                    if P.get("d") and P["d"][0] <= years_ago(5.4).isoformat():
                        for d, v in zip(P["d"], P["c"]):
                            px[d[:7]] = v
                    else:
                        for r in finmind("TaiwanStockPrice", c, years_ago(5.6)):
                            if r.get("close"):
                                px[r["date"][:7]] = r["close"]
                    pr = {}
                    for r in finmind("TaiwanStockPER", c, years_ago(5.6)):
                        pr[r["date"][:7]] = r.get("PER") or 0
                    for ym in px:
                        if ym in pr:
                            h[ym] = [px[ym], round(pr[ym], 2)]
                except Exception as e:
                    errors.append(f"本益比歷史 {c}: {e}")
            x = day.get(c)
            if x and num(x.get("ClosingPrice")) and c in perd:
                h[cur_ym] = [num(x["ClosingPrice"]), perd[c] or 0]
        shares = {c: sh for _, c, sh in mem}
        months = sorted({ym for c in shares for ym in H.get(c, {})})
        months = [ym for ym in months if ym >= years_ago(5.5).isoformat()[:7]]
        out_m, out_pe, out_n = [], [], []
        for ym in months:
            cap = earn = 0.0
            n = 0
            for c, sh in shares.items():
                v = H.get(c, {}).get(ym)
                if v and v[1] and v[1] > 0:
                    mc = v[0] * sh
                    cap += mc
                    earn += mc / v[1]
                    n += 1
            if n >= TOP_N * 0.6 and earn > 0:
                out_m.append(ym)
                out_pe.append(round(cap / earn, 2))
                out_n.append(n)
        if len(out_m) < 2:
            raise RuntimeError("本益比歷史資料不足")
        tx = m.get("taiex") or {}
        mend = {}
        for d, c in zip(tx.get("d", []), tx.get("c", [])):
            mend[d[:7]] = c
        names = {c: (basic[c].get("公司簡稱") or "").strip() for c in shares}
        totcap = sum(cp for cp, _, _ in mem)
        m["pe"] = {"m": out_m, "pe": out_pe, "n": out_n, "idx": [mend.get(ym) for ym in out_m], "date": ddate,
                   "members": [{"code": c, "name": names[c], "w": round(cp / totcap * 100, 2)} for cp, c, _ in mem]}
        # 只保留成分股的歷史，檔案不會無限變大
        hist["pe"] = {c: H[c] for c in shares if c in H}
    step("本益比", pe)

    m["errors"] = errors
    m["updated"] = datetime.now(TW).strftime("%Y-%m-%d %H:%M")
    OUT.mkdir(exist_ok=True)
    (OUT / "market.json").write_text(json.dumps(m, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT / "market_hist.json").write_text(json.dumps(hist, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"大盤完成：FinMind {calls} 次，問題 {len(errors)} 筆", errors[:10])
    return 0 if m.get("head") or m.get("taiex") else 1


if __name__ == "__main__":
    sys.exit(main())
