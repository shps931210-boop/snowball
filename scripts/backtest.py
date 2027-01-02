"""命中率回測：用過去約一年的資料檢查「總分」準不準，並依結果調整權重。寫出 data/backtest.json。

每天盤後在 groups.py 之後、screen.py 之前執行（groups.yml）。只用 Python 內建模組。

做法
  1. 過去每 5 個交易日當作一個「評分日」，只用那天以前看得到的資料，幫當時所有成交量夠的股票
     （近 20 日平均成交金額 ≥ 0.1 億）算總分，規則和首頁完全一樣（score.py）：
       本益比：上市用當天本益比、上櫃用當月底本益比；歷史平均只用評分日以前的月底本益比
       月營收：只用評分日以前已經公布的月份（每月 10 日公布上個月）
       法人：評分日以前 10 個交易日（有抓到的天數 ≥ 3 才算）
       大盤濾網：用評分日以前的加權指數
  2. 看之後 5 個、20 個交易日的股價：
       贏大盤率＝股票漲幅 > 同期加權指數漲幅 的比例
       上漲率＝股票漲幅 > 0 的比例
       平均超額報酬＝股票漲幅 − 同期加權指數漲幅 的平均
  3. 權重調整（走動式驗證，避免只是「對答案」）：
       前 60% 的評分日算各項目的 IC（項目分數和之後 20 日超額報酬的等級相關係數，越大越能預測），
       權重＝預設 ×（1 ＋ IC ÷ 0.05，限制在 0.4～1.8 倍），再和預設各半平均；
       拿後 40% 沒用來調整的評分日比較「總分前 20% 的股票」之後 20 日的平均超額報酬，
       調整後比較好才採用（apply＝true），最後用全部評分日重算一次權重給網站用。
資料來源
  .cache/gr/ 每天全市場行情（groups.py 抓的）、.cache/gr/pe/ 每月底本益比（screen.py 抓的）
  .cache/gr/rev/ 每月全市場月營收（這裡從公開資訊觀測站彙總表抓，第一次補 15 個月）
  每天的三大法人（groups.py 存最新一天，這裡往回補，每次最多 BT_MAX_SEC 秒）
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.request
from collections import defaultdict
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import groups as G  # noqa: E402
import score as SC  # noqa: E402

RAW, OUT, NOW, log = G.RAW, G.OUT, G.NOW, G.log
REVD = RAW / "rev"
MAX_SEC = int(os.environ.get("BT_MAX_SEC", "420"))
MIN_VAL = 10.0   # 百萬元
STEP = 5
INST_N = 10


# ---------------------------------------------------------------- 補資料
def rev_month(mk: str, y: int, m: int):
    """某月全市場月營收 {代號: [當月營收(千元), 去年同月增減%, 累計增減%]}；None＝抓不到"""
    url = f"https://mopsov.twse.com.tw/nas/t21/{'sii' if mk == 'tw' else 'otc'}/t21sc03_{y - 1911}_{m}_0.html"
    w = 3 - (time.time() - G._last)
    if w > 0:
        time.sleep(w)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=G.UA), timeout=60) as r:
            raw = r.read()
        G._last = time.time()
    except Exception as e:
        G._last = time.time()
        log(f"月營收 {mk} {y}-{m:02d} 失敗：{e}")
        return None
    head = raw[:3000].lower()
    enc = "cp950" if b"big5" in head or b"ms950" in head else "utf-8"
    try:
        html = raw.decode(enc)
    except UnicodeDecodeError:
        html = raw.decode("cp950" if enc == "utf-8" else "utf-8", "replace")
    from screen import _TP
    tp = _TP()
    tp.feed(html)
    out = {}
    for t in tp.tables:
        hi = next((i for i, r in enumerate(t) if "公司代號" in r), None)
        if hi is None:
            continue
        # 表頭可能分兩列（營業收入／累計營業收入 再分細項），用資料列的欄數對位
        for r in t[hi + 1:]:
            if len(r) < 10 or not r[0].strip().isdigit():
                continue
            cur, yoy, cum = G.num(r[2]), G.num(r[6]), G.num(r[9])
            if cur is not None and yoy is not None and cum is not None:
                out[r[0].strip()] = [cur, yoy, cum]
    return out


def fill_rev(t0):
    REVD.mkdir(parents=True, exist_ok=True)
    y, m = G.TODAY.year, G.TODAY.month
    fails = 0
    for _ in range(15):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        p = REVD / f"{y}-{m:02d}.json"
        rec = G.load_json(p, {})
        dirty = False
        for mk in ("tw", "otc"):
            if rec.get(mk) or fails >= 3 or time.time() - t0 > MAX_SEC:
                continue
            r = rev_month(mk, y, m)
            if r is None:
                fails += 1
                continue
            if len(r) > 100:
                rec[mk] = r; dirty = True
            else:
                log(f"月營收 {mk} {y}-{m:02d} 只有 {len(r)} 家，先不存")
        if dirty:
            p.write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")


def fill_inst(days, t0):
    got = 0
    fails = 0
    for ds in reversed(days):
        if time.time() - t0 > MAX_SEC or fails >= 3:
            break
        p = RAW / f"{ds}.json"
        rec = G.load_json(p, {})
        if "inst" in rec:
            continue
        q = {**(rec.get("otc") or {}), **(rec.get("tw") or {})}
        inst = G.inst_latest(date.fromisoformat(ds), {c: x[3] for c, x in q.items()})
        if inst:
            rec["inst"] = inst
            p.write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")
            got += 1
            fails = 0
        else:
            fails += 1
    log(f"回測補法人：本次 {got} 天")


# ---------------------------------------------------------------- 統計工具
def ranks(a):
    o = sorted(range(len(a)), key=lambda i: a[i])
    r = [0.0] * len(a)
    i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and a[o[j + 1]] == a[o[i]]:
            j += 1
        for k in range(i, j + 1):
            r[o[k]] = (i + j) / 2
        i = j + 1
    return r


def spearman(x, y):
    n = len(x)
    if n < 20:
        return None
    rx, ry = ranks(x), ranks(y)
    mx, my = sum(rx) / n, sum(ry) / n
    sxy = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    sx = sum((a - mx) ** 2 for a in rx) ** .5
    sy = sum((b - my) ** 2 for b in ry) ** .5
    return sxy / sx / sy if sx > 0 and sy > 0 else None


def ob(r):
    """(超額5, 超額20, 報酬5, 報酬20, 減中位數5, 減中位數20)"""
    return r[4], r[5], r[6], r[7], r[10], r[11]


def stat(obs, k="20"):
    i = 1 if k == "20" else 0
    xs = [o for o in obs if o[i] is not None]
    if not xs:
        return {"n": 0}
    n = len(xs)
    return {"n": n, "hit": round(sum(o[i] > 0 for o in xs) / n * 100, 1),
            "bm": round(sum(o[i + 4] > 0 for o in xs if o[i + 4] is not None) / n * 100, 1),
            "up": round(sum(o[i + 2] > 0 for o in xs) / n * 100, 1),
            "ex": round(sum(o[i] for o in xs) / n * 100, 2)}


def both(obs):
    return {"d5": stat(obs, "5"), "d20": stat(obs, "20")}


# ---------------------------------------------------------------- 主程式
def main() -> int:
    t0 = time.time()
    days = sorted(p.stem for p in RAW.glob("*.json") if not p.stem.startswith("_"))[-G.KEEP:]
    if len(days) < 120:
        log("回測：行情不到 120 天，略過")
        return 0
    fill_rev(t0)
    fill_inst(days, t0)
    B = G.basics()
    mk = G.load_json(OUT / "market.json", {})
    tx = mk.get("taiex") or {}
    tmap = dict(zip(tx.get("d", []), tx.get("c", [])))
    tdays = tx.get("d", [])
    tpos = {d: i for i, d in enumerate(tdays)}
    pe_m = (mk.get("pe") or {})
    pem = dict(zip(pe_m.get("m") or [], pe_m.get("pe") or []))

    # 每月底本益比 {月份: {代號: 本益比}}
    PEM = {}
    for p in sorted((RAW / "pe").glob("*.json")):
        rec = G.load_json(p, {})
        PEM[p.stem] = {**(rec.get("otc") or {}), **(rec.get("tw") or {})}
    pe_months = sorted(PEM)
    # 月營收 {月份: {代號: [當月, 年增, 累計年增]}}
    REVM = {}
    for p in sorted(REVD.glob("*.json")):
        rec = G.load_json(p, {})
        REVM[p.stem] = {**(rec.get("otc") or {}), **(rec.get("tw") or {})}
    rev_months = sorted(REVM)

    # 每檔時間序列
    S = {}
    INST = {}
    for di, ds in enumerate(days):
        rec = G.load_json(RAW / f"{ds}.json", {})
        for mk_ in ("tw", "otc"):
            for c, x in (rec.get(mk_) or {}).items():
                if c not in B:
                    continue
                s = S.setdefault(c, {"i": [], "c": [], "h": [], "l": [], "v": [], "pe": []})
                o, h, l, cl, pc, v, pe = x
                s["i"].append(di); s["c"].append(cl); s["h"].append(max(h, o, cl)); s["l"].append(min(l, o, cl))
                s["v"].append(v or 0); s["pe"].append(pe if mk_ == "tw" else None)
        if rec.get("inst"):
            INST[di] = rec["inst"]
    log(f"回測：{len(S)} 檔，{len(days)} 天，法人 {len(INST)} 天，月營收 {len(rev_months)} 個月，月底本益比 {len(pe_months)} 個月")

    # 評分日
    D = list(range(80, len(days) - STEP, STEP))
    rows = []   # (評分日序, 代號, {項目: 分數}, {項目: 細分值}, 超額5, 超額20, 報酬5, 報酬20, 大盤狀態, 扣分)
    W0 = dict(SC.DEFAULT_W)
    for di in D:
        ds = days[di]
        if ds not in tpos:
            continue
        ti = tpos[ds]
        txc = tx["c"][:ti + 1]
        mm = ds[:7]
        pes = [pem[m] for m in sorted(pem) if m < mm][-60:]
        rg = SC.regime(txc, SC.pe_z(pes[-1], pes) if len(pes) >= 24 else None)
        # 這天看得到的月營收：上個月的要等到 10 日
        y, m = int(ds[:4]), int(ds[5:7])
        m -= 1 if int(ds[8:10]) >= 11 else 2
        while m <= 0:
            y, m = y - 1, m + 12
        rv = REVM.get(f"{y}-{m:02d}") or {}
        pe_hist_m = [x for x in pe_months if x < mm]
        inst_w = [INST[j] for j in range(di - INST_N + 1, di + 1) if j in INST]
        t5 = days[di + STEP] if di + STEP < len(days) else None
        t20 = days[di + 20] if di + 20 < len(days) else None
        tr5 = tmap[t5] / tmap[ds] - 1 if t5 in tmap else None
        tr20 = tmap[t20] / tmap[ds] - 1 if t20 in tmap else None
        for c, s in S.items():
            ix = s["i"]
            # 找到評分日那天在這檔序列的位置（必須當天有成交）
            lo_, hi_ = 0, len(ix)
            while lo_ < hi_:
                mid = (lo_ + hi_) // 2
                if ix[mid] < di:
                    lo_ = mid + 1
                else:
                    hi_ = mid
            k = lo_
            if k >= len(ix) or ix[k] != di or k < 60:
                continue
            v20 = sum(s["v"][k - 19:k + 1]) / 20
            if v20 < MIN_VAL:
                continue
            cl = s["c"]
            F = {}
            # 本益比
            pe = s["pe"][k] if s["pe"][k] else (PEM.get(pe_hist_m[-1], {}).get(c) if pe_hist_m else None)
            hist = [PEM[x][c] for x in pe_hist_m[-60:] if c in PEM[x]]
            if pe and len(hist) >= 24:
                F["pe"] = SC.f_pe(pe, hist)
            r = rv.get(c)
            if r:
                F["gr"] = SC.f_gr(r[1], r[2])
            F["ta"] = SC.f_ta(cl[max(0, k - 119):k + 1], s["h"][max(0, k - 119):k + 1], s["l"][max(0, k - 119):k + 1])
            if len(inst_w) >= 3:
                tot = sum(x[c][3] for x in inst_w if c in x)
                f = SC.f_in(tot, sum(s["v"][k - len(inst_w) + 1:k + 1]))
                if f:
                    F["in"] = f
            ex = {}
            for n_ in (20, 60):
                d0 = days[ix[k - n_]]
                if d0 in tmap:
                    ex[n_] = cl[k] / cl[k - n_] - 1 - (tmap[ds] / tmap[d0] - 1)
            f = SC.f_rs(ex.get(20), ex.get(60))
            if f:
                F["rs"] = f
            F = {a: b for a, b in F.items() if b}
            # 之後 5／20 個交易日（用股票自己的交易日；停牌太久就不算）
            def fwd(nd, tr):
                if tr is None or k + nd >= len(ix) or ix[k + nd] > di + nd + 3:
                    return None, None
                rr = cl[k + nd] / cl[k] - 1
                return rr - tr, rr
            e5, r5 = fwd(STEP, tr5)
            e20, r20 = fwd(20, tr20)
            if e5 is None and e20 is None:
                continue
            rows.append((di, c, {a: b[0] for a, b in F.items()}, {a: b[1] for a, b in F.items()}, e5, e20, r5, r20, rg[0], rg[1]))
        if time.time() - t0 > MAX_SEC + 600:
            log("回測時間到，後面的評分日略過")
            break
    if not rows:
        log("回測：沒有可用的資料")
        return 0
    dates = sorted({r[0] for r in rows})
    byd = defaultdict(list)
    for i, r in enumerate(rows):
        byd[r[0]].append(i)
    # 每個評分日的中位數：「勝過一半股票」＝報酬高於同一天所有股票的中位數（隨便挑一檔＝50%）
    def med(a):
        a = sorted(a)
        n = len(a)
        return (a[n // 2] + a[(n - 1) // 2]) / 2 if n else None
    rows2 = []
    for d in dates:
        m5 = med([rows[i][6] for i in byd[d] if rows[i][6] is not None])
        m20 = med([rows[i][7] for i in byd[d] if rows[i][7] is not None])
        for i in byd[d]:
            r = rows[i]
            rows2.append(r + (r[6] - m5 if r[6] is not None and m5 is not None else None, r[7] - m20 if r[7] is not None and m20 is not None else None))
    rows[:] = rows2
    byd = defaultdict(list)
    for i, r in enumerate(rows):
        byd[r[0]].append(i)
    log(f"回測：{len(dates)} 個評分日、{len(rows)} 筆，花 {time.time() - t0:.0f} 秒")

    def score_rows(W, pen=True):
        out = []
        for r in rows:
            ws = sum(W[a] for a in r[2])
            sc = round(50 + sum(r[2][a] * W[a] for a in r[2]) / ws * 25) if ws else 50
            tie = sum(r[3][a] * W[a] for a in r[3])
            out.append((max(0, sc - r[9]) if pen else sc, tie))
        return out

    def ic_by_factor(sel):
        res = {}
        for a in SC.DEFAULT_W:
            ics = []
            for d in sel:
                xs = [(rows[i][2][a], rows[i][5]) for i in byd[d] if a in rows[i][2] and rows[i][5] is not None]
                if len(xs) >= 30:
                    v = spearman([x[0] for x in xs], [x[1] for x in xs])
                    if v is not None:
                        ics.append(v)
            res[a] = (sum(ics) / len(ics), len(ics), (sum((v - sum(ics) / len(ics)) ** 2 for v in ics) / max(1, len(ics) - 1)) ** .5) if ics else (None, 0, None)
        return res

    def tune(ic):
        w = {}
        for a, d in SC.DEFAULT_W.items():
            v = ic[a][0]
            t = d * SC.clamp(1 + (v or 0) / .05, .4, 1.8)
            w[a] = round((d + t) / 2, 2)
        return w

    def top_q(W, sel):
        """每個評分日總分前 20% 的股票之後 20 日的表現"""
        sc = score_rows(W)
        obs = []
        for d in sel:
            idx = [i for i in byd[d] if rows[i][5] is not None]
            idx.sort(key=lambda i: (-sc[i][0], -sc[i][1]))
            obs += [ob(rows[i]) for i in idx[:max(1, len(idx) // 5)]]
        return stat(obs)

    d20 = [d for d in dates if any(rows[i][5] is not None for i in byd[d])]
    cut = int(len(d20) * .6)
    train, test = d20[:cut], d20[cut:]
    ic_tr = ic_by_factor(train)
    w_tr = tune(ic_tr)
    oos = {"split": days[test[0]] if test else None, "default": top_q(W0, test), "tuned": top_q(w_tr, test), "wTrain": w_tr}
    apply = bool(test) and oos["tuned"].get("n", 0) >= 50 and oos["tuned"]["ex"] > oos["default"]["ex"]
    ic_all = ic_by_factor(d20)
    w_all = tune(ic_all)
    W = w_all if apply else W0

    sc = score_rows(W)
    obs_all = [ob(r) for r in rows]
    buckets = []
    for lo, hi, lb in ((70, 101, "建議買進"), (50, 70, "中立"), (30, 50, "建議賣出"), (-1, 30, "不值得投資")):
        buckets.append({"lb": lb, "lo": max(lo, 0), "hi": hi - 1, **both([ob(r) for r, s in zip(rows, sc) if lo <= s[0] < hi])})
    # 沒有大盤濾網時的「建議買進」
    sc_np = score_rows(W, pen=False)
    buy_np = both([ob(r) for r, s in zip(rows, sc_np) if s[0] >= 70])
    # 每天前 5 名（同首頁 TOP 5）
    top5 = []
    series = []
    for d in dates:
        idx = list(byd[d])
        idx.sort(key=lambda i: (-sc[i][0], -sc[i][1]))
        top5 += [ob(rows[i]) for i in idx[:5]]
        buy = [ob(rows[i]) for i in idx if sc[i][0] >= 70]
        allx = [ob(rows[i]) for i in idx]
        series.append({"d": days[d], "n70": len(buy), "rg": rows[idx[0]][8] if idx else None,
                       "b20": stat(buy).get("ex"), "bh20": stat(buy).get("hit"), "bm20": stat(buy).get("bm"), "b5": stat(buy, "5").get("ex"),
                       "a20": stat(allx).get("ex"), "t5": stat([ob(rows[i]) for i in idx[:5]]).get("ex")})
    factors = []
    for a in SC.DEFAULT_W:
        pos = [ob(r) for r in rows if r[2].get(a, 0) > 0]
        neg = [ob(r) for r in rows if r[2].get(a, 0) < 0]
        m, nd, sd = ic_all[a]
        factors.append({"k": a, "t": SC.FNAME[a], "ic": round(m, 4) if m is not None else None, "nd": nd,
                        "t_stat": round(m / sd * nd ** .5, 2) if m is not None and sd else None,
                        "cov": round(sum(1 for r in rows if a in r[2]) / len(rows) * 100, 1),
                        "pos": both(pos), "neg": both(neg), "w0": W0[a], "w": W[a]})
    regimes = []
    for k_, t_ in (("bull", "多頭"), ("weak", "轉弱"), ("bear", "偏空")):
        regimes.append({"k": k_, "t": t_, "days": sum(1 for s_ in series if s_["rg"] == k_),
                        "buy": both([ob(r) for r, s in zip(rows, sc_np) if r[8] == k_ and s[0] >= 70]),
                        "all": both([ob(r) for r in rows if r[8] == k_])})
    out = {"updated": NOW.strftime("%Y-%m-%d %H:%M"), "from": days[dates[0]], "to": days[dates[-1]], "nDates": len(dates), "nObs": len(rows),
           "step": STEP, "minVal": MIN_VAL / 100, "instDays": len(INST), "revMonths": len(rev_months), "peMonths": len(pe_months),
           "base": both(obs_all), "buckets": buckets, "buyNoFilter": buy_np, "top5": both(top5), "factors": factors, "regimes": regimes,
           "w0": W0, "w": W, "apply": apply, "oos": oos, "series": series, "log": G.log_lines[-20:]}
    (OUT / "backtest.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    b = buckets[0]["d20"]
    log(f"回測完成：建議買進 {b.get('n', 0)} 筆，20 日贏大盤率 {b.get('hit')}%，平均超額 {b.get('ex')}%；"
        f"全部 {out['base']['d20'].get('hit')}%／{out['base']['d20'].get('ex')}%；權重{'採用回測' if apply else '維持預設'}，花 {time.time() - t0:.0f} 秒")
    return 0


if __name__ == "__main__":
    sys.exit(main())
