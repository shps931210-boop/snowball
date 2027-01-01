"""技術分析頁的 60 分 K：每天從 Yahoo 股價抓追蹤股票的 60 分鐘 K 棒，存到 data/k60/代號.json。

FinMind 免費會員沒有分鐘資料，證交所也沒提供，所以用 Yahoo 的公開圖表資料（非官方來源，
60 分 K 最多回溯約 730 天）。每次抓回來就和舊檔合併，資料會一直累積下去。
"""
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTD = ROOT / "data" / "k60"
TW = timezone(timedelta(hours=8))
UA = {"User-Agent": "Mozilla/5.0 (snowball)"}


def codes():
    out = []
    for line in (ROOT / "scripts" / "universe.txt").read_text(encoding="utf-8").splitlines():
        c = line.split("#")[0].strip()
        if c:
            out.append(c)
    return out


def yahoo(sym, rng):
    u = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=60m&range={rng}"
    with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r:
        js = json.load(r)
    res = (js.get("chart") or {}).get("result") or []
    if not res or not res[0].get("timestamp"):
        return []
    r0 = res[0]
    q = r0["indicators"]["quote"][0]
    rows = []
    for i, ts in enumerate(r0["timestamp"]):
        o, h, l, c, v = (q[k][i] for k in ("open", "high", "low", "close", "volume"))
        if None in (o, h, l, c) or c <= 0:
            continue
        t = datetime.fromtimestamp(ts, TW).strftime("%Y-%m-%d %H:%M")
        rows.append([t, round(o, 2), round(h, 2), round(l, 2), round(c, 2), round((v or 0) / 1000)])
    return rows


def main():
    OUTD.mkdir(parents=True, exist_ok=True)
    ok = fail = 0
    for c in codes():
        dst = OUTD / f"{c}.json"
        old, sufs = {}, [".TW", ".TWO"]
        if dst.exists():
            try:
                j = json.loads(dst.read_text(encoding="utf-8"))
                old = {d: [d, j["o"][i], j["h"][i], j["l"][i], j["c"][i], j["v"][i]] for i, d in enumerate(j["d"])}
                if j.get("suf"):
                    sufs = [j["suf"]]
            except Exception:
                old = {}
        rng = "1mo" if old else "730d"
        rows = []
        for suf in sufs:
            try:
                rows = yahoo(c + suf, rng)
            except Exception as e:
                print(f"{c}{suf}: {e}")
                rows = []
            time.sleep(0.5)
            if rows:
                break
        if not rows:
            fail += 1
            continue
        for r in rows:
            old[r[0]] = r
        m = [old[k] for k in sorted(old)]
        js = {"code": c, "suf": suf, "src": "Yahoo 股價（60 分）", "d": [r[0] for r in m], "o": [r[1] for r in m], "h": [r[2] for r in m],
              "l": [r[3] for r in m], "c": [r[4] for r in m], "v": [r[5] for r in m]}
        dst.write_text(json.dumps(js, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        ok += 1
    print(f"60 分 K：成功 {ok} 檔，失敗 {fail} 檔")
    return 0


if __name__ == "__main__":
    sys.exit(main())
