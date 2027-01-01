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
  本益比位置（權重 1.2）：目前本益比 ÷ 近五年每月底本益比的平均（資料不到兩年時用近一年多每天的）
  成長動能（權重 1.2）：最新月營收年增＋今年累計營收年增
  技術面（權重 1.0）：月線、季線、RSI、KD，算法同買賣訊號頁
  法人籌碼（權重 0.9）：近 10 日三大法人買賣超金額 ÷ 近 10 日成交金額
  每項 −2～+2，總分＝50＋加權平均×25
動能：近四季 EPS 合計 vs 前四季（公開資訊觀測站綜合損益表彙總表的累計 EPS 相減），
  分成獲利擴大／虧損縮小／由虧轉盈（成長）與獲利下修／虧損擴大／由盈轉虧；
  觀測站抓不到時，上市股改用「收盤價 ÷ 本益比」反推今天和一年前的近四季 EPS。
只用 Python 內建模組。
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from html.parser import HTMLParser

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import groups as G  # noqa: E402

RAW, OUT, NOW, log = G.RAW, G.OUT, G.NOW, G.log
PEH = RAW / "pe"
MAX_SEC = int(os.environ.get("SCREEN_MAX_SEC", "600"))
MIN_VAL = 10.0      # 近 20 日平均成交金額下限（百萬元），太冷門的不進排行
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


def tw_pe(d: date):
    """上市某天的本益比：{代號: 本益比}；None＝當天沒開盤"""
    js = G.fetch(f"https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?date={d:%Y%m%d}&selectType=ALL&response=json")
    for fields, data in G.tables(js):
        ic, ip = G.col(fields, "代號"), G.col(fields, "本益比")
        if ic is None or ip is None:
            continue
        out = {}
        for r in data:
            pe = G.num(r[ip])
            if pe and pe > 0:
                out[str(r[ic]).strip()] = pe
        return out
    return None


def month_ends(n=60):
    y, m = G.TODAY.year, G.TODAY.month
    out = []
    for _ in range(n):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        nx = date(y + (m == 12), m % 12 + 1, 1)
        out.append((f"{y}-{m:02d}", nx - timedelta(days=1)))
    return out


def backfill(days: list[str]):
    """近 10 天的法人、最新一天的上櫃本益比、近五年每月底的本益比"""
    t0 = time.time()
    got = 0
    for i, ds in enumerate(reversed(days[-INST_DAYS:])):
        p = RAW / f"{ds}.json"
        rec = G.load_json(p, {})
        dirty = False
        if "inst" not in rec:
            q = {**(rec.get("otc") or {}), **(rec.get("tw") or {})}
            inst = G.inst_latest(date.fromisoformat(ds), {c: x[3] for c, x in q.items()})
            if inst:
                rec["inst"] = inst; dirty = True
        if i == 0 and "ope" not in rec and rec.get("otc"):
            o = otc_pe(date.fromisoformat(ds))
            if o:
                rec["ope"] = {c: v[0] for c, v in o.items() if v[0]}
                rec["oyl"] = {c: v[1] for c, v in o.items() if v[1] is not None}
                dirty = True
        if dirty:
            p.write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")
            got += 1
    PEH.mkdir(parents=True, exist_ok=True)
    fails = {"tw": 0, "otc": 0}
    for ym, last in month_ends():
        if time.time() - t0 > MAX_SEC:
            log("本益比歷史時間到，剩下的下次再補")
            break
        p = PEH / f"{ym}.json"
        rec = G.load_json(p, {})
        for mk, fn in (("tw", tw_pe), ("otc", otc_pe)):
            if mk in rec or fails[mk] >= 3:
                continue
            d = last
            for _ in range(7):
                while d.weekday() > 4:
                    d -= timedelta(days=1)
                try:
                    r = fn(d)
                except Exception as e:
                    log(f"本益比 {mk} {d} 失敗：{e}")
                    r = None
                    fails[mk] += 1
                    break
                if r is None and mk == "otc":
                    fails[mk] += 1
                    break
                if r:
                    rec[mk] = r if mk == "tw" else {c: v[0] for c, v in r.items() if v[0]}
                    rec[mk + "d"] = d.isoformat()
                    fails[mk] = 0
                    break
                d -= timedelta(days=1)
        if rec:
            p.write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")
    log(f"選股補資料：法人 {got} 天，本益比月資料 {sum(1 for x in PEH.glob('*.json'))} 個月，花 {time.time() - t0:.0f} 秒")


# ---------------------------------------------------------------- 每季 EPS（公開資訊觀測站彙總表）
class _TP(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables, self.row, self.cell, self.inc = [], None, "", False

    def handle_starttag(self, t, a):
        if t == "table":
            self.tables.append([])
        elif t == "tr":
            self.row = []
        elif t in ("td", "th"):
            self.inc, self.cell = True, ""

    def handle_endtag(self, t):
        if t in ("td", "th") and self.row is not None:
            self.row.append(self.cell.strip()); self.inc = False
        elif t == "tr" and self.row is not None and self.tables:
            self.tables[-1].append(self.row); self.row = None

    def handle_data(self, d):
        if self.inc:
            self.cell += d


MOPS = ["https://mopsov.twse.com.tw/mops/web/ajax_t163sb04"]  # 新版 mops.twse.com.tw 是前端程式，抓不到表格
mops_ok: list[str] = []


def mops_eps(mk: str, y: int, s: int):
    """某年某季累計 EPS：{代號: EPS}；None＝抓不到，{}＝還沒公布"""
    body = urllib.parse.urlencode({"encodeURIComponent": 1, "step": 1, "firstin": 1, "off": 1, "isQuery": "Y",
                                   "TYPEK": "sii" if mk == "tw" else "otc", "year": y - 1911, "season": f"{s:02d}"}).encode()
    for u in mops_ok + [x for x in MOPS if x not in mops_ok]:
        try:
            w = 4 - (time.time() - G._last)
            if w > 0:
                time.sleep(w)
            req = urllib.request.Request(u, data=body, headers={**G.UA, "Content-Type": "application/x-www-form-urlencoded", "Accept": "text/html,*/*"})
            with urllib.request.urlopen(req, timeout=60) as r:
                html = r.read().decode("utf-8", "replace")
            G._last = time.time()
        except Exception as e:
            G._last = time.time()
            log(f"EPS {mk} {y}Q{s} 失敗：{u.split('/')[2]} {e}")
            continue
        tp = _TP()
        tp.feed(html)
        out = {}
        for t in tp.tables:
            hi = next((i for i, r in enumerate(t) if "公司代號" in r and any("每股盈餘" in c for c in r)), None)
            if hi is None:
                continue
            h = t[hi]
            ic, ie = h.index("公司代號"), next(i for i, c in enumerate(h) if "每股盈餘" in c)
            for r in t[hi + 1:]:
                if len(r) == len(h) and r[ic].strip():
                    v = G.num(r[ie])
                    if v is not None:
                        out[r[ic].strip()] = v
        if out or "查無" in html or "查詢無資料" in html or "無應編製" in html or "不存在" in html:
            if u not in mops_ok:
                mops_ok.insert(0, u)
            return out
        log(f"EPS {mk} {y}Q{s} 解析不到：{u.split('/')[2]} " + re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))[:120])
    return None


def eps4():
    """{代號: (近四季 EPS, 前四季 EPS)}，用各年各季的累計 EPS 相減；沒抓到就回傳 {}"""
    ED = RAW / "eps"
    ED.mkdir(parents=True, exist_ok=True)

    def get(mk, y, s, fresh=False):
        p = ED / f"{mk}-{y}-{s}.json"
        if p.exists():
            return G.load_json(p, None)
        r = mops_eps(mk, y, s)
        if r and len(r) > 100:
            p.write_text(json.dumps(r, separators=(",", ":")), encoding="utf-8")
            return r
        return r if fresh else None

    out = {}
    for mk in ("tw", "otc"):
        y, s = G.TODAY.year, (G.TODAY.month - 1) // 3  # 最新可能公布的一季
        if s == 0:
            y, s = y - 1, 4
        cur = None
        for _ in range(3):
            cur = get(mk, y, s, True)
            if cur is None and not mops_ok:
                break
            if cur and len(cur) > 100:
                break
            y, s = (y, s - 1) if s > 1 else (y - 1, 4)
            cur = None
        if not cur:
            log(f"EPS {mk}：抓不到最新一季")
            continue
        if s == 4:
            a, b = cur, get(mk, y - 1, 4) or {}
            for c in a:
                if c in b:
                    out[c] = (a[c], b[c])
        else:
            f1, c1, f2, c2 = get(mk, y - 1, 4), get(mk, y - 1, s), get(mk, y - 2, 4), get(mk, y - 2, s)
            if None in (f1, c1, f2, c2):
                log(f"EPS {mk}：歷史季度不齊")
                continue
            for c in cur:
                if c in f1 and c in c1 and c in f2 and c in c2:
                    out[c] = (cur[c] + f1[c] - c1[c], c1[c] + f2[c] - c2[c])
        log(f"EPS {mk}：最新 {y}Q{s}，{sum(1 for c in out if c in cur)} 家有近八季")
        EPSQ[mk] = f"{y}Q{s}"
    return out


EPSQ: dict[str, str] = {}


def mom_dir(t4, p4):
    """同 app.js momDir：[說明, 是否成長, 比例]"""
    if t4 == 0 and p4 == 0:
        return None
    if p4 > 0 and t4 > 0:
        return ["獲利擴大", 1, round(t4 / p4 - 1, 4)] if t4 >= p4 else ["獲利下修", 0, round(t4 / p4 - 1, 4)]
    if p4 < 0 and t4 < 0:
        return ["虧損縮小", 1, round((t4 - p4) / -p4, 4)] if t4 >= p4 else ["虧損擴大", 0, round((t4 - p4) / -p4, 4)]
    if p4 <= 0 and t4 > 0:
        return ["由虧轉盈", 1, None]
    return ["由盈轉虧", 0, None]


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
    E = eps4()
    PM = {}  # 每月底本益比 {代號: [..]}
    for p in sorted(PEH.glob("*.json")):
        rec = G.load_json(p, {})
        for mk in ("tw", "otc"):
            for c, v in (rec.get(mk) or {}).items():
                PM.setdefault(c, []).append(v)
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
        raw = 0.0  # 同分時排序用：各項不設上下限的連續值
        # 本益比位置：目前本益比 vs 近五年每月底本益比（不到兩年就用每天的）
        pe = s["pe"][-1]
        e = E.get(c)
        if not pe and e and e[0] > 0 and s["d"][-1] == ld and B[c]["mk"] == "otc" and not any(x for x in s["pe"]):
            pe = round(last / e[0], 2)  # 上櫃本益比還沒抓到：用近四季 EPS 自己算
        hist = PM.get(c, []) if len(PM.get(c, [])) >= 24 else [x for x in s["pe"] if x]
        nh = len(hist)
        z = None
        if pe and (nh >= 60 or (nh >= 24 and hist is PM.get(c))):
            avg = sum(hist) / len(hist)
            rel = pe / avg - 1
            F["pe"] = step(-rel, .2, .07, -.1, -.25)
            raw += -rel * 10 * 1.2
            sd = (sum((x - avg) ** 2 for x in hist) / len(hist)) ** .5
            z = (pe - avg) / sd if sd > 0 else None
        # 成長動能
        rv = REV.get(c)
        if rv:
            _, ym, cy, _ = rv
            raw += clamp(ym / 15 + cy / 10, -6, 6) * 1.2
            F["gr"] = (1 if ym > 15 else .5 if ym > 0 else -.5 if ym > -10 else -1) + (1 if cy > 10 else .5 if cy > 2 else -.5 if cy > -3 else -1)
        # 技術面
        m20, m60, r = sma(cl, 20), sma(cl, 60), rsi(cl)
        k, d = kd(cl, s["h"], s["l"])
        t = (.5 if last > m20 else -.5) + (.5 if last > m60 else -.5) + (.5 if m20 > m60 else -.5) + (-.5 if r > 75 else .5 if r < 25 else 0) + (.25 if k > d else -.25)
        F["ta"] = clamp(t, -2, 2)
        raw += t
        # 法人籌碼（金額）
        if len(inst_days) >= 3:
            tot = sum(x[c][3] for x in inst_days if c in x)
            vv = sum(s["v"][-len(inst_days):])
            if vv > 0:
                F["in"] = step(tot / vv, .06, .015, -.015, -.06)
                raw += clamp(tot / vv / .03, -6, 6) * .9
        W = {"pe": 1.2, "gr": 1.2, "ta": 1.0, "in": .9}
        ws = sum(W[k_] for k_ in F)
        score = round(50 + sum(F[k_] * W[k_] for k_ in F) / ws * 25)
        # 動能：近四季 EPS vs 前四季（公開資訊觀測站；抓不到就用收盤價 ÷ 本益比反推）
        md = mom_dir(*e) if e else None
        if md is None and pe and n > YEAR_BACK and s["pe"][-1 - YEAR_BACK]:
            md = mom_dir(last / pe, cl[-1 - YEAR_BACK] / s["pe"][-1 - YEAR_BACK]) + ["pe"]
        v20 = sum(s["v"][-20:]) / min(20, n)
        b = B[c]
        row = {"c": c, "n": b["name"], "i": G.IND.get(b["ind"], b["ind"] or ""), "mk": b["mk"], "px": last,
               "chp": round((last / s["pc"] - 1) * 100, 2),
               "sc": score, "sr": round(raw, 2), "lb": next(t_ for v_, t_ in VERD if score >= v_),
               "f": [F.get(k_) for k_ in ("pe", "gr", "ta", "in")],
               "pe": pe, "z": round(z, 2) if z is not None else None, "yl": YL.get(c),
               "md": md, "e4": [round(e[0], 2), round(e[1], 2)] if e else None,
               "rm": round(rv[1], 1) if rv else None, "rc": round(rv[2], 1) if rv else None,
               "v20": round(v20 / 100, 2), "liq": v20 >= MIN_VAL}
        rows.append(row)
    rows.sort(key=lambda r: (-r["sc"], -r["sr"]))
    top = {r["c"] for r in rows if r["liq"]}
    for r in [r for r in rows if r["liq"]][:40]:
        r["sp"] = S[r["c"]]["c"][-20:]
    ym = max((v[3] for v in REV.values()), default="")
    out = {"date": ld, "updated": NOW.strftime("%Y-%m-%d %H:%M"), "n": len(rows), "nliq": len(top),
           "minVal": MIN_VAL / 100, "days": len(days), "instDays": len(inst_days), "revYm": ym, "epsQ": EPSQ, "peMonths": len(list(PEH.glob("*.json"))),
           "otcPe": sum(1 for r in rows if r["mk"] == "otc" and r["z"] is not None), "rows": rows, "log": G.log_lines[-30:]}
    (OUT / "screen.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"選股完成：{len(rows)} 檔有分數，{len(top)} 檔成交量夠進排行")
    return 0


if __name__ == "__main__":
    sys.exit(main())
