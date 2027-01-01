"""全市場選股：每天盤後在 groups.py 之後執行（groups.yml），寫出 data/screen.json。

首頁的排行（TOP 5、贏勢股、價值股、動能股）和「族群」分頁的平均總分，
都從這份資料挑，範圍是上市＋上櫃全部公司（不含 ETF、權證），不是只看追蹤清單。

資料來源（全部免費、一次抓全市場，不用 FinMind）
  .cache/gr/ 每天的行情（groups.py 抓的）：開高低收、成交金額、上市本益比
  櫃買本益比（每天一次，第一次往回補）：上櫃本益比、殖利率
  證交所 BWIBBU_ALL：上市最新殖利率
  證交所、櫃買 T86／三大法人：近 10 個交易日法人買賣超（groups.py 存進快取，少的這裡補）
  證交所、櫃買月營收開放資料：最新一期當月年增、累計年增

總分（0–100，跟「買賣訊號」頁同一套刻度，少了需要個股財報的「估值空間」）
  本益比位置（權重 1.2）：目前本益比 ÷ 近一年多的平均本益比
  成長動能（權重 1.2）：最新月營收年增＋今年累計營收年增
  技術面（權重 1.0）：月線、季線、RSI、KD，算法同買賣訊號頁
  法人籌碼（權重 0.9）：近 10 日三大法人買賣超金額 ÷ 近 10 日成交金額
  每項 −2～+2，總分＝50＋加權平均×25
動能（獲利擴大）：近四季 EPS ÷ 前四季 EPS − 1，EPS 用「收盤價 ÷ 本益比」反推
  （證交所本益比＝收盤價 ÷ 近四季 EPS），比較今天和約一年前（250 個交易日前）。
只用 Python 內建模組。
"""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import groups as G  # noqa: E402

RAW, OUT, NOW, log = G.RAW, G.OUT, G.NOW, G.log
MAX_SEC = int(os.environ.get("SCREEN_MAX_SEC", "600"))
MIN_VAL = 30.0      # 近 20 日平均成交金額下限（百萬元），太冷門的不進排行
INST_DAYS = 10
YEAR_BACK = 250


def clamp(x, a, b):
    return max(a, min(b, x))


# ---------------------------------------------------------------- 櫃買本益比
OPE_URLS = [
    "https://www.tpex.org.tw/www/zh-tw/afterTrading/peQryDate?date={ad}&type=EW&response=json",
    "https://www.tpex.org.tw/web/stock/aftertrading/peratio_analysis/pera_result.php?l=zh-tw&o=json&d={roc}&c=",
]
ope_ok: list[str] = []


def otc_pe(d: date):
    """{代號: [本益比, 殖利率]}；None＝抓不到"""
    urls = ope_ok + [u for u in OPE_URLS if u not in ope_ok]
    for u in urls:
        try:
            js = G.fetch(u.format(ad=f"{d:%Y/%m/%d}", roc=G.roc(d)))
        except Exception as e:
            log("櫃買本益比失敗：", u.split("?")[0], e)
            continue
        for fields, data in G.tables(js):
            ic, ip, iy = G.col(fields, "代號"), G.col(fields, "本益比"), G.col(fields, "殖利率")
            if ic is None or ip is None:
                if fields:
                    log("櫃買本益比欄位：", ",".join(map(str, fields))[:200])
                continue
            out = {}
            for r in data:
                c = str(r[ic]).strip()
                pe = G.num(r[ip])
                y = G.num(r[iy]) if iy is not None else None
                out[c] = [pe if pe and pe > 0 else None, y]
            if u not in ope_ok:
                ope_ok.insert(0, u)
                log("櫃買本益比來源：", u.split("?")[0])
            return out
        if ope_ok and u == ope_ok[0]:
            return {}  # 已知可用的來源，當天沒資料
    return None


def backfill(days: list[str]):
    """新到舊補：每天的 ope（上櫃本益比）、近 10 天的 inst（法人）"""
    t0 = time.time()
    got = fails = 0
    for i, ds in enumerate(reversed(days)):
        if time.time() - t0 > MAX_SEC:
            log(f"選股補歷史時間到（補了 {got} 筆），剩下的下次再補")
            break
        p = RAW / f"{ds}.json"
        rec = G.load_json(p, {})
        dirty = False
        d = date.fromisoformat(ds)
        if i < INST_DAYS and "inst" not in rec:
            q = {**(rec.get("otc") or {}), **(rec.get("tw") or {})}
            inst = G.inst_latest(d, {c: x[3] for c, x in q.items()})
            if inst:
                rec["inst"] = inst; dirty = True
        if "ope" not in rec and rec.get("otc") and fails < 4:
            o = otc_pe(d)
            if o is None:
                fails += 1
            else:
                rec["ope"] = {c: v[0] for c, v in o.items() if v[0]}
                if i == 0:
                    rec["oyl"] = {c: v[1] for c, v in o.items() if v[1] is not None}
                dirty = True; fails = 0
        if dirty:
            p.write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")
            got += 1
    log(f"選股補歷史：{got} 筆，花 {time.time() - t0:.0f} 秒")


# ---------------------------------------------------------------- 指標（同 app.js）
def sma(a, n):
    return sum(a[-n:]) / n if len(a) >= n else None


def rsi(a, n=14):
    if len(a) <= n:
        return 50.0
    g = l = 0.0
    for i in range(1, n + 1):
        d = a[i] - a[i - 1]
        g += max(d, 0); l += max(-d, 0)
    g /= n; l /= n
    for i in range(n + 1, len(a)):
        d = a[i] - a[i - 1]
        g = (g * (n - 1) + max(d, 0)) / n
        l = (l * (n - 1) + max(-d, 0)) / n
    return 100.0 if l == 0 else 100 - 100 / (1 + g / l)


def kd(c, h, lo, n=9):
    k = d = 50.0
    for i in range(n - 1, len(c)):
        hi, lw = max(h[i - n + 1:i + 1]), min(lo[i - n + 1:i + 1])
        rsv = 50 if hi == lw else (c[i] - lw) / (hi - lw) * 100
        k = k * 2 / 3 + rsv / 3
        d = d * 2 / 3 + k / 3
    return k, d


def step(x, a, b, c, d):
    """x>a→2, >b→1, >c→0, >d→-1, 其餘 -2"""
    return 2 if x > a else 1 if x > b else 0 if x > c else -1 if x > d else -2


VERD = [(70, "建議買進"), (50, "中立"), (30, "建議賣出"), (-1, "不值得投資")]


def main() -> int:
    B = G.basics()
    days = sorted(p.stem for p in RAW.glob("*.json") if not p.stem.startswith("_"))[-G.KEEP:]
    if not B or len(days) < 60:
        log("資料不足，略過選股")
        return 0
    backfill(days)
    REV = G.revenue()
    # 上市殖利率
    YL = {}
    try:
        for x in G.fetch("https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL", 0.5):
            y = G.num(x.get("DividendYield"))
            if x.get("Code") and y is not None:
                YL[str(x["Code"]).strip()] = y
    except Exception as e:
        log("上市殖利率失敗：", e)

    # 每檔的時間序列
    S: dict[str, dict] = {}
    inst_days = []
    for ds in days:
        rec = G.load_json(RAW / f"{ds}.json", {})
        ope = rec.get("ope") or {}
        for mk in ("tw", "otc"):
            for c, x in (rec.get(mk) or {}).items():
                if c not in B:
                    continue
                s = S.setdefault(c, {"d": [], "o": [], "h": [], "l": [], "c": [], "v": [], "pe": []})
                o, h, l, cl, pc, v, pe = x
                s["d"].append(ds); s["o"].append(o); s["h"].append(max(h, o, cl)); s["l"].append(min(l, o, cl))
                s["c"].append(cl); s["v"].append(v or 0); s["pc"] = pc
                s["pe"].append(pe if mk == "tw" else ope.get(c))
        if rec.get("inst"):
            inst_days.append(rec["inst"])
        if rec.get("oyl"):
            for c, y in rec["oyl"].items():
                YL.setdefault(c, y)
    inst_days = inst_days[-INST_DAYS:]
    ld = days[-1]
    rows = []
    for c, s in S.items():
        n = len(s["c"])
        if n < 60 or s["d"][-1] != ld:
            continue
        cl = s["c"]
        last = cl[-1]
        F = {}
        # 本益比位置
        pe = s["pe"][-1]
        hist = [x for x in s["pe"] if x]
        z = None
        if pe and len(hist) >= 60:
            avg = sum(hist) / len(hist)
            rel = pe / avg - 1
            F["pe"] = step(-rel, .2, .07, -.1, -.25)
            sd = (sum((x - avg) ** 2 for x in hist) / len(hist)) ** .5
            z = (pe - avg) / sd if sd > 0 else None
        # 成長動能
        rv = REV.get(c)
        if rv:
            _, ym, cy, _ = rv
            F["gr"] = (1 if ym > 15 else .5 if ym > 0 else -.5 if ym > -10 else -1) + (1 if cy > 10 else .5 if cy > 2 else -.5 if cy > -3 else -1)
        # 技術面
        m20, m60, r = sma(cl, 20), sma(cl, 60), rsi(cl)
        k, d = kd(cl, s["h"], s["l"])
        t = (.5 if last > m20 else -.5) + (.5 if last > m60 else -.5) + (.5 if m20 > m60 else -.5) + (-.5 if r > 75 else .5 if r < 25 else 0) + (.25 if k > d else -.25)
        F["ta"] = clamp(t, -2, 2)
        # 法人籌碼（金額）
        if len(inst_days) >= 3:
            tot = sum(x[c][3] for x in inst_days if c in x)
            vv = sum(s["v"][-len(inst_days):])
            if vv > 0:
                F["in"] = step(tot / vv, .06, .015, -.015, -.06)
        W = {"pe": 1.2, "gr": 1.2, "ta": 1.0, "in": .9}
        ws = sum(W[k_] for k_ in F)
        score = round(50 + sum(F[k_] * W[k_] for k_ in F) / ws * 25)
        # 動能：近四季 EPS vs 前四季（收盤 ÷ 本益比）
        mom = None
        if pe and n > YEAR_BACK:
            pe0 = s["pe"][-1 - YEAR_BACK]
            if pe0:
                mom = (last / pe) / (cl[-1 - YEAR_BACK] / pe0) - 1
        v20 = sum(s["v"][-20:]) / min(20, n)
        b = B[c]
        row = {"c": c, "n": b["name"], "i": G.IND.get(b["ind"], b["ind"] or ""), "mk": b["mk"], "px": last,
               "chp": round((last / s["pc"] - 1) * 100, 2),
               "sc": score, "lb": next(t_ for v_, t_ in VERD if score >= v_),
               "f": [F.get(k_) for k_ in ("pe", "gr", "ta", "in")],
               "pe": pe, "z": round(z, 2) if z is not None else None, "yl": YL.get(c),
               "mom": round(mom, 4) if mom is not None else None,
               "rm": round(rv[1], 1) if rv else None, "rc": round(rv[2], 1) if rv else None,
               "v20": round(v20 / 100, 2), "liq": v20 >= MIN_VAL}
        rows.append(row)
    rows.sort(key=lambda r: -r["sc"])
    top = {r["c"] for r in rows if r["liq"]}
    for r in [r for r in rows if r["liq"]][:40]:
        r["sp"] = S[r["c"]]["c"][-20:]
    ym = max((v[3] for v in REV.values()), default="")
    out = {"date": ld, "updated": NOW.strftime("%Y-%m-%d %H:%M"), "n": len(rows), "nliq": len(top),
           "minVal": MIN_VAL / 100, "days": len(days), "instDays": len(inst_days), "revYm": ym,
           "otcPe": sum(1 for r in rows if r["mk"] == "otc" and r["z"] is not None), "rows": rows, "log": G.log_lines[-30:]}
    (OUT / "screen.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"選股完成：{len(rows)} 檔有分數，{len(top)} 檔成交量夠進排行")
    return 0


if __name__ == "__main__":
    sys.exit(main())
