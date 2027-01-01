"""每天盤後由 GitHub Actions 執行：抓追蹤清單的資料，寫成網站讀的 JSON。

每日資料（開高低收、成交量、三大法人）向證交所、櫃買中心一次抓全部股票（每天 2～4 次請求），
不再每檔各打一次 FinMind，免費額度才夠用。FinMind 只用在：新加入的股票第一次補歷史、
月營收／財報（有新一期才抓）、本益比河流（每週）、資券、新聞、股利。
FinMind 額度用完時，沒抓到的項目保留舊資料，下一次執行會自動補。

輸出
  data/index.json      追蹤清單（代號、名稱、產業）與更新時間
  data/s/<代號>.json    單一股票的股價、本益比、月營收、法人買賣超、EPS、集保大戶／散戶持股比例

集保股權分散（每週）不在 FinMind 免費方案，改從集保結算所抓：
  最新一週：開放資料 CSV（一次含全部股票）
  過去約一年：集保「股權分散表查詢」頁面逐週補，第一次跑會比較久，之後只補缺的週

某一項抓取失敗時保留上一次成功的資料，不會讓網站變空白。
只用 Python 內建模組，不需要安裝套件。
"""
from __future__ import annotations

import csv
import http.cookiejar
import io
import json
import os
import re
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

TDCC_OD = "https://opendata.tdcc.com.tw/getOD.ashx?id=1-5"
TDCC_Q = "https://www.tdcc.com.tw/portal/zh/smWeb/qryStock"
TDCC_BUDGET = int(os.environ.get("TDCC_BUDGET", "2500"))  # 每次執行最多查幾次歷史週資料
TDCC_MAX_SEC = int(os.environ.get("TDCC_MAX_SEC", "900"))  # 補歷史最多花幾秒，超過就留到下次執行（避免整個 workflow 逾時、資料沒存到）
UA = {"User-Agent": "Mozilla/5.0 (snowball)"}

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


# ---------- 證交所／櫃買：一次抓全部股票的每日資料（解析工具沿用 groups.py） ----------
import groups as G  # noqa: E402  （同一個資料夾）

FULL_GAP = 14  # 超過幾天沒更新，就改用 FinMind 整段重抓


def tw_bulk(d: date):
    """上市：{代號: [開, 高, 低, 收, 成交量(張)]}；None＝當天沒資料（沒開盤或還沒公布）"""
    js = G.fetch(f"https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={d:%Y%m%d}&type=ALLBUT0999&response=json")
    for fields, data in G.tables(js):
        ic, icl, iq = G.col(fields, "證券代號"), G.col(fields, "收盤價"), G.col(fields, "成交股數")
        if None in (ic, icl, iq):
            continue
        io, ih, il = G.col(fields, "開盤價"), G.col(fields, "最高價"), G.col(fields, "最低價")
        out = {}
        for r in data:
            cl = G.num(r[icl])
            if not cl:
                continue
            o, h, l = (G.num(r[i]) if i is not None else None for i in (io, ih, il))
            out[str(r[ic]).strip()] = [o or cl, h or cl, l or cl, cl, round((G.num(r[iq]) or 0) / 1000)]
        if len(out) > 100:
            return out
    return None


def otc_bulk(d: date):
    """上櫃：格式同 tw_bulk"""
    for u in G.OTC_URLS:
        try:
            js = G.fetch(u.format(ad=f"{d:%Y/%m/%d}", roc=G.roc(d)))
        except Exception:
            continue
        for fields, data in G.tables(js):
            if not data or not isinstance(data[0], list):
                continue
            if fields:
                ic, icl, iq = G.col(fields, "代號"), G.col(fields, "收盤"), G.col(fields, "成交股數")
                io, ih, il = G.col(fields, "開盤"), G.col(fields, "最高"), G.col(fields, "最低")
            else:  # 舊格式：代號,名稱,收盤,漲跌,開盤,最高,最低,均價,成交股數,...
                ic, icl, io, ih, il, iq = 0, 2, 4, 5, 6, 8
            if None in (ic, icl, iq):
                continue
            out = {}
            for r in data:
                if len(r) <= max(i for i in (ic, icl, io, ih, il, iq) if i is not None):
                    continue
                cl = G.num(r[icl])
                if not cl:
                    continue
                o, h, l = (G.num(r[i]) if i is not None else None for i in (io, ih, il))
                out[str(r[ic]).strip()] = [o or cl, h or cl, l or cl, cl, round((G.num(r[iq]) or 0) / 1000)]
            if len(out) > 50:
                return out
    return None


class _Shares(dict):
    """給 groups.inst_latest 用：把「股數 × 收盤價 ÷ 1e6」變成原本的股數"""
    def get(self, k, default=None):
        return 1e6


def load_bulk(olds: dict[str, dict]) -> dict:
    """抓還沒更新到的交易日：{"px": {日期: {代號: [...]}}, "inst": {日期: {代號: [外資, 投信, 自營, 合計](張)}}}"""
    bulk = {"px": {}, "inst": {}}
    recent = lambda ds: [x for x in ds if x and (TODAY - date.fromisoformat(x)).days <= FULL_GAP]
    px_last = recent([((o.get("price") or {}).get("d") or [None])[-1] for o in olds.values()])
    in_last = recent([((o.get("instD") or {}).get("d") or [None])[-1] for o in olds.values()])
    if not px_last:
        return bulk
    start = min(px_last + in_last)
    days = [TODAY - timedelta(days=k) for k in range(FULL_GAP + 1)]
    days = sorted(d for d in days if d.weekday() < 5 and d.isoformat() > start)
    if days and days[-1] == TODAY and datetime.now(TW).hour < 14:
        days.pop()
    for d in days:
        ds = d.isoformat()
        try:
            tw = tw_bulk(d)
        except Exception as e:
            print(f"{ds} 上市行情抓取失敗：{e}")
            continue
        if tw is None:
            continue  # 假日，或今天還沒公布
        otc = None
        try:
            otc = otc_bulk(d)
        except Exception as e:
            print(f"{ds} 上櫃行情抓取失敗：{e}")
        bulk["px"][ds] = {**(otc or {}), **tw}
        bulk.setdefault("mk", {})[ds] = {"tw": True, "otc": bool(otc)}
    istart = min(in_last) if in_last else start
    for ds in sorted(bulk["px"]):
        if ds <= istart:
            continue
        got = G.inst_latest(date.fromisoformat(ds), _Shares())
        if len(got) < 100:
            break  # 法人資料還沒公布（約 16:30 後），後面的日子也不用試
        bulk["inst"][ds] = {c: [round(x / 1000) for x in v] for c, v in got.items()}
    print("證交所／櫃買每日資料：行情", {d: len(v) for d, v in bulk["px"].items()}, "法人", {d: len(v) for d, v in bulk["inst"].items()})
    return bulk


def stale(s: dict, key: str, days: int) -> bool:
    """上一次抓 key 是不是已經超過 days 天"""
    at = s.get(key)
    return not at or (TODAY - date.fromisoformat(at)).days >= days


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


def fetch_stock(code: str, info: dict, old: dict, bulk: dict) -> dict:
    s = dict(old)
    s.update({"code": code, "name": info.get("name") or old.get("name") or code,
              "ind": info.get("ind") or old.get("ind") or "", "etf": code.startswith("00")})
    errors = []

    def step(name, fn):
        try:
            fn()
        except Exception as e:  # 單項失敗：保留舊資料
            errors.append(f"{name}: {e}")

    def recent(key):
        d = ((s.get(key) or {}).get("d") or [None])[-1]
        return bool(d) and (TODAY - date.fromisoformat(d)).days <= FULL_GAP

    # 股價（六年：月 K 看五年且 MA12 從第一根就有；含開高低收）
    # 平常用證交所／櫃買的每日行情接在後面；新股票或太久沒更新才用 FinMind 整段抓
    def prices():
        if recent("price"):
            P = s["price"]
            for ds in sorted(bulk["px"]):
                x = bulk["px"][ds].get(code)
                if x and ds > P["d"][-1]:
                    for k, v in zip(("d", "o", "h", "l", "c", "v"), [ds, *x]):
                        P[k].append(v)
            cut = years_ago(6.1).isoformat()
            n = sum(1 for d in P["d"] if d < cut)
            if n:
                for k in P:
                    del P[k][:n]
            return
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
        if recent("instD"):
            I = s["instD"]
            for ds in sorted(bulk["inst"]):
                if ds > I["d"][-1] and code in bulk["px"].get(ds, {}):  # 當天有交易才記（沒出現在法人表＝0）
                    f, t, de, _ = bulk["inst"][ds].get(code) or (0, 0, 0, 0)
                    I["d"].append(ds); I["f"].append(f); I["t"].append(t); I["de"].append(de)
            cut = years_ago(2.05).isoformat()
            n = sum(1 for d in I["d"] if d < cut)
            if n:
                for k in I:
                    del I[k][:n]
            s["inst"] = [{"d": I["d"][j], "f": I["f"][j], "t": I["t"][j], "de": I["de"][j]} for j in range(max(0, len(I["d"]) - 10), len(I["d"]))]
            return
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
            p, P = s.get("per") or {}, s.get("price") or {}
            if p.get("base") and not stale(s, "perAt", 7) and P.get("c"):
                # 一週內抓過：本益比、淨值比、殖利率照股價變動換算到最新收盤（EPS、淨值、股利不變）
                pe0, pb0, y0, px0 = p["base"]
                k = P["c"][-1] / px0
                p.update({"date": P["d"][-1], "pe": r2(pe0 * k) if pe0 else pe0, "pb": r2(pb0 * k) if pb0 else pb0,
                          "yield": r2(y0 / k) if y0 else y0})
                return
            rows = [r for r in get("TaiwanStockPER", code, years_ago(5)) if r.get("PER")]
            if not rows:
                raise RuntimeError("沒有本益比資料")
            last = rows[-1]
            pes = sorted(r["PER"] for r in rows if 0 < r["PER"] < 300)
            q = lambda p: pes[min(len(pes) - 1, int(len(pes) * p))]
            s["per"] = {"date": last["date"], "pe": r2(last["PER"]), "pb": r2(last["PBR"]), "yield": r2(last["dividend_yield"]),
                        "peAvg": r2(sum(pes) / len(pes), 1), "peLo": r2(q(0.2), 1), "peHi": r2(q(0.8), 1), "years": r2(len(rows) / 245, 1)}
            px = dict(zip(P.get("d") or [], P.get("c") or [])).get(last["date"])
            if px:
                s["per"]["base"] = [last["PER"], last["PBR"], last["dividend_yield"], px]
            s["perAt"] = TODAY.isoformat()
        step("本益比", per)

        # 月營收（四年，單位：億元；要有完整三個年度）
        def rev():
            # 上個月的營收有了就不用再抓；還沒有的話，每月 1～15 日每天看一次，之後每週看一次
            last = (s.get("rev") or [[""]])[-1][0]
            pm = (TODAY.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
            if last >= pm or not stale(s, "revAt", 1 if TODAY.day <= 15 else 7):
                return
            rows = get("TaiwanStockMonthRevenue", code, years_ago(4.2))
            s["revAt"] = TODAY.isoformat()
            m = {f"{r['revenue_year']}-{int(r['revenue_month']):02d}": r["revenue"] for r in rows if r.get("revenue")}
            if not m:
                raise RuntimeError("沒有月營收資料")
            s["rev"] = [[k, r2(m[k] / 1e8, 2)] for k in sorted(m)]
        step("月營收", rev)

        # 每季 EPS（五年）
        def eps():
            # 下一季財報最快在季末後約一個月才會出來，之前不用抓；之後每 3 天看一次
            last = (s.get("eps") or [[""]])[-1][0]
            if last and s.get("fin"):
                y, m = int(last[:4]), int(last[5:7]) + 3
                nxt = date(y + (m > 12), (m - 1) % 12 + 1, 28)
                if TODAY < nxt + timedelta(days=30) or not stale(s, "epsAt", 3):
                    return
            rows = get("TaiwanStockFinancialStatements", code, years_ago(5.3))
            s["epsAt"] = TODAY.isoformat()
            q = {r["date"][:7]: r["value"] for r in rows if r.get("type") == "EPS"}
            if not q:
                raise RuntimeError("沒有 EPS 資料")
            s["eps"] = [[k, r2(q[k])] for k in sorted(q)]  # [季末年月, EPS]
            # 單季損益（元）：營收、毛利、營業利益、歸屬母公司淨利，給「財務資訊」算毛利率等
            want = {"Revenue": "rev", "GrossProfit": "gp", "OperatingIncome": "oi",
                    "EquityAttributableToOwnersOfParent": "ni", "IncomeAfterTaxes": "ni2",
                    "TotalConsolidatedProfitForThePeriod": "ni3", "CostOfGoodsSold": "cogs", "OperatingCosts": "cogs2"}
            fin = defaultdict(dict)
            for r in rows:
                t, v = r.get("type") or "", r.get("value")
                if v is None or t.endswith("_per"):
                    continue
                k = want.get(t)
                if not k and "ResearchAndDevelopment" in t:  # 研發費用（名稱各家略有不同）
                    k = "rd"
                if k:
                    fin[r["date"][:7]][k] = v
            out = []
            for d in sorted(fin)[-20:]:
                f = fin[d]
                ni = f.get("ni", f.get("ni2", f.get("ni3")))
                out.append({"d": d, "rev": f.get("rev"), "gp": f.get("gp"), "oi": f.get("oi"), "ni": ni,
                            "cogs": f.get("cogs", f.get("cogs2")), "rd": f.get("rd")})
            s["fin"] = out
        step("EPS", eps)

        # 資產負債表（最新一季）：每股淨值、ROE、ROA 用。季報約每季公布一次，太舊才重抓
        def bs():
            last = (s.get("bs") or {}).get("d")
            if last and s.get("bsq") and (TODAY - date.fromisoformat(last)).days < 135:
                return
            rows = get("TaiwanStockBalanceSheet", code, years_ago(5.3))
            by = defaultdict(dict)
            q = defaultdict(lambda: {"inv": 0.0, "cl": 0.0, "eq": None, "hasInv": False, "hasCl": False})
            for r in rows:
                t, v = r.get("type") or "", r.get("value")
                if v is None or t.endswith("_per"):
                    continue
                if t in ("EquityAttributableToOwnersOfParent", "Equity", "TotalAssets", "OrdinaryShare", "CapitalStock"):
                    by[r["date"]][t] = v
                x = q[r["date"][:7]]
                if t == "Inventories":
                    x["inv"] += v; x["hasInv"] = True
                elif "ContractLiabilit" in t and "Total" not in t:  # 合約負債（流動＋非流動）
                    x["cl"] += v; x["hasCl"] = True
                elif t == "EquityAttributableToOwnersOfParent" or (t == "Equity" and x["eq"] is None):
                    x["eq"] = v
            s["bsq"] = [{"d": d, "inv": q[d]["inv"] if q[d]["hasInv"] else None, "cl": q[d]["cl"] if q[d]["hasCl"] else None,
                         "eq": q[d]["eq"]} for d in sorted(q)[-20:]]
            if not by:
                raise RuntimeError("沒有資產負債表資料")
            d = max(by)
            b = by[d]
            s["bs"] = {"d": d, "eq": b.get("EquityAttributableToOwnersOfParent") or b.get("Equity"),
                       "assets": b.get("TotalAssets"), "cap": b.get("OrdinaryShare") or b.get("CapitalStock")}
        step("資產負債表", bs)

    # 融資融券餘額（張，一年）
    def margin():
        # 資券餘額晚上才公布：已經有最新交易日的就不抓；20 點前只補落後超過一天的
        last = ((s.get("mg") or {}).get("d") or [""])[-1]
        pxd = ((s.get("price") or {}).get("d") or [""])[-1]
        if last and (last >= pxd or (datetime.now(TW).hour < 20 and sum(1 for d in (s.get("price") or {}).get("d", []) if d > last) <= 1)):
            return
        rows = get("TaiwanStockMarginPurchaseShortSale", code, years_ago(1.05))
        rows = [r for r in rows if r.get("MarginPurchaseTodayBalance") is not None]
        if not rows:
            raise RuntimeError("沒有資券資料")
        s["mg"] = {"d": [r["date"] for r in rows], "mb": [r["MarginPurchaseTodayBalance"] for r in rows],
                   "sb": [r.get("ShortSaleTodayBalance") or 0 for r in rows]}
    step("資券", margin)

    # 新聞（近 3 天，FinMind 每次只給一天）：每天 14 點後抓一次當天的，和之前抓到的合併
    def news():
        if s.get("newsAt") == TODAY.isoformat() or datetime.now(TW).hour < 14:
            return
        cut = (TODAY - timedelta(days=3)).isoformat()
        old_items = [x for x in s.get("news") or [] if x.get("d", "") >= cut]
        days = [TODAY] if old_items else [TODAY - timedelta(days=k) for k in range(3)]
        items, seen = [], set()
        for d in days:
            for r in get("TaiwanStockNews", code, d):
                t = (r.get("title") or "").strip()
                if t and t not in seen:
                    seen.add(t)
                    items.append({"d": (r.get("date") or "")[:16], "t": t, "src": r.get("source") or "", "u": r.get("link") or ""})
        items += [x for x in old_items if x["t"] not in seen]
        s["news"] = sorted(items, key=lambda x: x["d"], reverse=True)[:30]
        s["newsAt"] = TODAY.isoformat()
    step("新聞", news)

    # 歷年股利（六年，一週更新一次）
    def divh():
        if s.get("divAt") and (TODAY - date.fromisoformat(s["divAt"])).days < 7:
            return
        out = {}
        for r in get("TaiwanStockDividend", code, years_ago(6.5)):
            y = str(r.get("year") or "").strip()
            cash = (r.get("CashEarningsDistribution") or 0) + (r.get("CashStatutorySurplus") or 0)
            stk = (r.get("StockEarningsDistribution") or 0) + (r.get("StockStatutorySurplus") or 0)
            if not y or (cash <= 0 and stk <= 0):
                continue
            o = out.setdefault(y, {"y": y, "cash": 0.0, "stock": 0.0, "ex": "", "pay": ""})
            o["cash"] += cash
            o["stock"] += stk
            o["ex"] = max(o["ex"], (r.get("CashExDividendTradingDate") or r.get("StockExDividendTradingDate") or "").strip())
            o["pay"] = max(o["pay"], (r.get("CashDividendPaymentDate") or "").strip())
        s["divh"] = sorted(({**v, "cash": r2(v["cash"], 4), "stock": r2(v["stock"], 4)} for v in out.values()), key=lambda x: x["ex"] or x["y"])
        s["divAt"] = TODAY.isoformat()
    step("股利", divh)

    if s["etf"]:
        def div():
            if "etfDiv" in s and not stale(s, "etfDivAt", 7):
                return
            # 以「除息交易日」判斷是否在近一年內，同一個除息日只算一次（FinMind 同一次配息可能有多筆公告）
            cut = years_ago(1).isoformat()
            by_ex = {}
            for r in get("TaiwanStockDividend", code, years_ago(2)):
                cash = (r.get("CashEarningsDistribution") or 0) + (r.get("CashStatutorySurplus") or 0)
                ex = (r.get("CashExDividendTradingDate") or "").strip()
                if cash > 0 and ex and cut <= ex <= TODAY.isoformat():
                    by_ex[ex] = cash
            s["etfDiv"] = r2(sum(by_ex.values()), 3)
            s["etfDivAt"] = TODAY.isoformat()
        step("配息", div)

    s["errors"] = errors
    s["updated"] = datetime.now(TW).strftime("%Y-%m-%d %H:%M")
    return s


# ---------- 集保股權分散：千張大戶（第 15 級，超過 1,000 張）、100 張以下散戶（第 1–9 級） ----------
def hold_split(lv: dict[int, float]) -> tuple[float, float]:
    return round(lv.get(15, 0.0), 2), round(sum(lv.get(i, 0.0) for i in range(1, 10)), 2)


def iso(ymd: str) -> str:
    return f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:8]}"


def tdcc_latest() -> dict[str, tuple[str, float, float]]:
    req = urllib.request.Request(TDCC_OD, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        text = r.read().decode("utf-8-sig", errors="replace")
    lv, dt = defaultdict(dict), {}
    for row in csv.reader(io.StringIO(text)):
        if len(row) < 6 or not row[2].strip().isdigit():
            continue
        code = row[1].strip()
        lv[code][int(row[2])] = float(row[5] or 0)
        dt[code] = row[0].strip()
    return {c: (iso(dt[c]), *hold_split(lv[c])) for c in lv}


class Tdcc:
    """集保「股權分散表查詢」：可查過去約 51 週，每次查一檔一週。"""

    def __init__(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.op.addheaders = list(UA.items())
        self.left, self.calls, self.token, self.dates = TDCC_BUDGET, 0, None, []
        self.deadline = time.time() + TDCC_MAX_SEC
        self._read(self.op.open(TDCC_Q, timeout=60).read().decode("utf-8", "replace"))
        if not (self.token and self.dates):
            raise RuntimeError("集保查詢頁格式改變")

    def _read(self, html: str) -> str:
        m = re.search(r'name="SYNCHRONIZER_TOKEN" value="([^"]+)"', html)
        if m:
            self.token = m.group(1)
        d = re.findall(r'<option value="(\d{8})"', html)
        if d:
            self.dates = d
        return html

    def query(self, code: str, ymd: str) -> tuple[float, float] | None:
        self.left -= 1
        self.calls += 1
        time.sleep(0.3)
        body = urllib.parse.urlencode({"SYNCHRONIZER_TOKEN": self.token, "SYNCHRONIZER_URI": "/portal/zh/smWeb/qryStock",
                                       "method": "submit", "firDate": self.dates[0], "scaDate": ymd,
                                       "sqlMethod": "StockNo", "stockNo": code, "stockName": ""}).encode()
        html = self._read(self.op.open(TDCC_Q, body, timeout=60).read().decode("utf-8", "replace"))
        lv = {}
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", html[html.rfind("<table"):], re.S):
            cells = re.findall(r"<td[^>]*>\s*(.*?)\s*</td>", row, re.S)
            if len(cells) == 5 and cells[0].isdigit() and int(cells[0]) <= 15:
                lv[int(cells[0])] = float(cells[4].replace(",", "") or 0)
        return hold_split(lv) if lv else None


def update_hold(s: dict, code: str, latest: dict, tdcc: Tdcc | None) -> None:
    old = s.get("hold") or {}
    h = {d: (b, sm) for d, b, sm in zip(old.get("d", []), old.get("big", []), old.get("small", []))}
    if code in latest:
        d, b, sm = latest[code]
        h[d] = (b, sm)
    if tdcc:
        for ymd in tdcc.dates:
            if iso(ymd) in h:
                continue
            if tdcc.left <= 0 or time.time() > tdcc.deadline:
                break
            r = tdcc.query(code, ymd)
            if r is None:  # 查不到（例如代號不在集保）就不再試這一檔
                break
            h[iso(ymd)] = r
    ds = sorted(h)[-160:]
    if ds:
        s["hold"] = {"d": ds, "big": [h[d][0] for d in ds], "small": [h[d][1] for d in ds]}


def main() -> int:
    all_codes = load_codes()
    # 選用：環境變數 ONLY="2408 7822" 只重抓這幾檔，其他股票的資料與清單保持不變
    only = [c for c in os.environ.get("ONLY", "").replace(",", " ").split() if c in all_codes]
    codes = only or all_codes
    (OUT / "s").mkdir(parents=True, exist_ok=True)
    info = {}
    try:
        for r in get("TaiwanStockInfo"):
            info[r["stock_id"]] = {"name": r.get("stock_name"), "ind": r.get("industry_category")}
    except Exception as e:
        print("股票清單抓取失敗：", e)

    basic = {}
    try:  # 證交所開放資料：上市公司基本資料（上市日期、實收資本額、股數、董事長）
        req = urllib.request.Request("https://openapi.twse.com.tw/v1/opendata/t187ap03_L", headers={"User-Agent": "snowball/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            for x in json.load(r):
                c = (x.get("公司代號") or "").strip()
                basic[c] = {"listed": (x.get("上市日期") or "").strip(), "founded": (x.get("成立日期") or "").strip(),
                            "capital": float(x.get("實收資本額") or 0) or None,
                            "shares": float(x.get("已發行普通股數或TDR原股發行股數") or 0) or None,
                            "chair": (x.get("董事長") or "").strip(), "full": (x.get("公司名稱") or "").strip()}
    except Exception as e:
        print("證交所基本資料抓取失敗：", e)

    latest, tdcc = {}, None
    try:
        latest = tdcc_latest()
    except Exception as e:
        print("集保開放資料抓取失敗：", e)
    try:
        tdcc = Tdcc()
    except Exception as e:
        print("集保查詢頁連線失敗：", e)

    olds = {}
    for code in codes:
        path = OUT / "s" / f"{code}.json"
        olds[code] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    bulk = {"px": {}, "inst": {}}
    try:
        bulk = load_bulk(olds)
    except Exception as e:
        print("證交所／櫃買每日資料抓取失敗，改用 FinMind：", e)

    listing, ok, bad = [], 0, []
    for code in codes:
        path = OUT / "s" / f"{code}.json"
        s = fetch_stock(code, info.get(code, {}), olds[code], bulk)
        if code in basic:
            s["basic"] = basic[code]
        try:
            update_hold(s, code, latest, tdcc)
        except Exception as e:
            s["errors"].append(f"集保: {e}")
        if "price" in s:
            path.write_text(json.dumps(s, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            listing.append({"code": code, "name": s["name"], "ind": s["ind"]})
            ok += 1
        if s["errors"]:
            bad.append(f"{code} " + "；".join(s["errors"]))
            print(code, s["errors"])
    if only:  # 只重抓部分股票時，清單要保留其他股票，順序照 universe.txt
        prev = {}
        try:
            prev = {x["code"]: x for x in json.loads((OUT / "index.json").read_text(encoding="utf-8")).get("stocks", [])}
        except Exception:
            pass
        prev.update({x["code"]: x for x in listing})
        listing = [prev[c] for c in all_codes if c in prev]
    idx = {"updated": datetime.now(TW).strftime("%Y-%m-%d %H:%M"), "source": "證交所、櫃買中心、FinMind", "stocks": listing,
           "calls": calls, "problems": bad[:50]}
    (OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"完成：{ok}/{len(codes)} 檔，呼叫 FinMind {calls} 次、集保 {tdcc.calls if tdcc else 0} 次，問題 {len(bad)} 筆")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
