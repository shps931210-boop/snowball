"""每天盤後由 GitHub Actions 執行：從 FinMind 抓追蹤清單的資料，寫成網站讀的 JSON。

輸出
  data/index.json      追蹤清單（代號、名稱、產業）與更新時間
  data/s/<代號>.json    單一股票的股價、本益比、月營收、法人買賣超、EPS

某一項抓取失敗時保留上一次成功的資料，不會讓網站變空白。
只用 Python 內建模組，不需要安裝套件。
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
TOKEN = os.environ.get("FINMIND_TOKEN", "").strip()
INTERVAL = 0.8 if TOKEN else 1.3
TW = timezone(timedelta(hours=8))
TODAY = datetime.now(TW).date()

_last = 0.0
calls = 0
quota_out = False


def get(dataset: str, data_id: str | None = None, start: date | None = None) -> list[dict]:
    """呼叫 FinMind；額度用完後不再呼叫，直接回傳空清單。"""
    global _last, calls, quota_out
    if quota_out:
        raise RuntimeError("FinMind 額度已用完")
    wait = INTERVAL - (time.time() - _last)
    if wait > 0:
        time.sleep(wait)
    q = {"dataset": dataset}
    if data_id:
        q["data_id"] = data_id
    if start:
        q["start_date"] = start.isoformat()
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(q), headers={"User-Agent": "snowball/1.0"})
    if TOKEN:
        req.add_header("Authorization", "Bearer " + TOKEN)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                js = json.load(r)
            break
        except urllib.error.HTTPError as e:
            if e.code == 402:
                quota_out = True
                raise RuntimeError("FinMind 額度已用完") from e
            if attempt == 2:
                raise
            time.sleep(5)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(5)
    _last = time.time()
    calls += 1
    if js.get("status") not in (200, None):
        if js.get("status") == 402:
            quota_out = True
        raise RuntimeError(f"{dataset} {data_id}: {js.get('msg')}")
    return js.get("data") or []


def years_ago(n: float) -> date:
    return TODAY - timedelta(days=int(365.25 * n))


def r2(x, d=2):
    return None if x is None else round(float(x), d)


def load_codes() -> list[str]:
    codes = []
    for line in (ROOT / "scripts" / "universe.txt").read_text(encoding="utf-8").splitlines():
        c = line.split("#")[0].strip()
        if c and c not in codes:
            codes.append(c)
    return codes


def fetch_stock(code: str, info: dict, old: dict) -> dict:
    s = dict(old)
    s.update({"code": code, "name": info.get("name") or old.get("name") or code,
              "ind": info.get("ind") or old.get("ind") or "", "etf": code.startswith("00")})
    errors = []

    def step(name, fn):
        try:
            fn()
        except Exception as e:  # 單項失敗：保留舊資料
            errors.append(f"{name}: {e}")

    # 股價（六年：月 K 看五年且 MA12 從第一根就有；含開高低收）
    def prices():
        rows = get("TaiwanStockPrice", code, years_ago(6.1))
        rows = [r for r in rows if r.get("close")]
        if len(rows) < 30:
            raise RuntimeError("股價筆數太少")
        s["price"] = {"d": [r["date"] for r in rows], "o": [r2(r.get("open") or r["close"]) for r in rows],
                      "c": [r2(r["close"]) for r in rows],
                      "h": [r2(r.get("max") or r["close"]) for r in rows], "l": [r2(r.get("min") or r["close"]) for r in rows],
                      "v": [round(r["Trading_Volume"] / 1000) for r in rows]}
    step("股價", prices)

    # 法人買賣超（張）：inst 是近 10 個交易日表格，instD 是兩年逐日序列（畫在日 K 下方）
    def inst():
        rows = get("TaiwanStockInstitutionalInvestorsBuySell", code, years_ago(2.05))
        by = defaultdict(lambda: {"f": 0, "t": 0, "de": 0})
        for r in rows:
            net = (r.get("buy") or 0) - (r.get("sell") or 0)
            n = r.get("name", "")
            k = "f" if n.startswith("Foreign") else "t" if n == "Investment_Trust" else "de" if n.startswith("Dealer") else None
            if k:
                by[r["date"]][k] += net
        ds = sorted(by)
        s["inst"] = [{"d": d, **{k: round(v / 1000) for k, v in by[d].items()}} for d in ds[-10:]]
        s["instD"] = {"d": ds, **{k: [round(by[d][k] / 1000) for d in ds] for k in ("f", "t", "de")}}
    step("法人", inst)

    if not s["etf"]:
        # 本益比、殖利率、淨值比（五年，算出本益比河流）
        def per():
            rows = [r for r in get("TaiwanStockPER", code, years_ago(5)) if r.get("PER")]
            if not rows:
                raise RuntimeError("沒有本益比資料")
            last = rows[-1]
            pes = sorted(r["PER"] for r in rows if 0 < r["PER"] < 300)
            q = lambda p: pes[min(len(pes) - 1, int(len(pes) * p))]
            s["per"] = {"date": last["date"], "pe": r2(last["PER"]), "pb": r2(last["PBR"]), "yield": r2(last["dividend_yield"]),
                        "peAvg": r2(sum(pes) / len(pes), 1), "peLo": r2(q(0.2), 1), "peHi": r2(q(0.8), 1), "years": r2(len(rows) / 245, 1)}
        step("本益比", per)

        # 月營收（四年，單位：億元；要有完整三個年度）
        def rev():
            rows = get("TaiwanStockMonthRevenue", code, years_ago(4.2))
            m = {f"{r['revenue_year']}-{int(r['revenue_month']):02d}": r["revenue"] for r in rows if r.get("revenue")}
            if not m:
                raise RuntimeError("沒有月營收資料")
            s["rev"] = [[k, r2(m[k] / 1e8, 2)] for k in sorted(m)]
        step("月營收", rev)

        # 每季 EPS（五年）
        def eps():
            rows = get("TaiwanStockFinancialStatements", code, years_ago(5.3))
            q = {r["date"][:7]: r["value"] for r in rows if r.get("type") == "EPS"}
            if not q:
                raise RuntimeError("沒有 EPS 資料")
            s["eps"] = [[k, r2(q[k])] for k in sorted(q)]  # [季末年月, EPS]
        step("EPS", eps)
    else:
        def div():
            # 以「除息交易日」判斷是否在近一年內，同一個除息日只算一次（FinMind 同一次配息可能有多筆公告）
            cut = years_ago(1).isoformat()
            by_ex = {}
            for r in get("TaiwanStockDividend", code, years_ago(2)):
                cash = (r.get("CashEarningsDistribution") or 0) + (r.get("CashStatutorySurplus") or 0)
                ex = (r.get("CashExDividendTradingDate") or "").strip()
                if cash > 0 and ex and cut <= ex <= TODAY.isoformat():
                    by_ex[ex] = cash
            s["etfDiv"] = r2(sum(by_ex.values()), 3)
        step("配息", div)

    s["errors"] = errors
    s["updated"] = datetime.now(TW).strftime("%Y-%m-%d %H:%M")
    return s


def main() -> int:
    codes = load_codes()
    (OUT / "s").mkdir(parents=True, exist_ok=True)
    info = {}
    try:
        for r in get("TaiwanStockInfo"):
            info[r["stock_id"]] = {"name": r.get("stock_name"), "ind": r.get("industry_category")}
    except Exception as e:
        print("股票清單抓取失敗：", e)

    listing, ok, bad = [], 0, []
    for code in codes:
        path = OUT / "s" / f"{code}.json"
        old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        s = fetch_stock(code, info.get(code, {}), old)
        if "price" in s:
            path.write_text(json.dumps(s, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            listing.append({"code": code, "name": s["name"], "ind": s["ind"]})
            ok += 1
        if s["errors"]:
            bad.append(f"{code} " + "；".join(s["errors"]))
            print(code, s["errors"])
    idx = {"updated": datetime.now(TW).strftime("%Y-%m-%d %H:%M"), "source": "FinMind", "stocks": listing,
           "calls": calls, "problems": bad[:50]}
    (OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"完成：{ok}/{len(codes)} 檔，呼叫 {calls} 次，問題 {len(bad)} 筆")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
