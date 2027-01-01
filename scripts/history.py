"""技術分析頁用的早期日K（2004 起，到 data/s 開始之前），寫到 data/h/代號.json。

data/s/代號.json 只存近六年，技術分析要從 2010 年看起（月K 還要往前幾年算均線），
所以另外把早期股價一次抓下來存著。已經抓過的就不再抓（歷史不會變），
新加入追蹤的股票下次執行時自動補。2010 年後才上市的股票，資料就從上市日開始。
"""
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch as F  # noqa: E402  共用 FinMind 呼叫與額度控制

START = date(2004, 1, 1)
OUTD = F.OUT / "h"


def codes():
    out = []
    for line in (Path(__file__).resolve().parent / "universe.txt").read_text(encoding="utf-8").splitlines():
        c = line.split("#")[0].strip()
        if c:
            out.append(c)
    return out


def main():
    OUTD.mkdir(parents=True, exist_ok=True)
    done = 0
    for c in codes():
        dst = OUTD / f"{c}.json"
        if dst.exists():
            continue
        try:
            s = json.loads((F.OUT / "s" / f"{c}.json").read_text(encoding="utf-8"))
            first = s["price"]["d"][0]
        except Exception:
            print(f"{c}: 還沒有 data/s，下次再補")
            continue
        try:
            rows = F.get("TaiwanStockPrice", c, START)
        except RuntimeError as e:
            print(f"{c}: {e}，下次再補")
            if F.quota_out:
                break
            continue
        rows = [r for r in rows if r["date"] < first and r.get("close", 0) > 0 and r.get("max", 0) > 0]
        rows.sort(key=lambda r: r["date"])
        js = {"code": c, "from": START.isoformat(), "until": first,
              "d": [r["date"] for r in rows], "o": [r["open"] for r in rows], "h": [r["max"] for r in rows],
              "l": [r["min"] for r in rows], "c": [r["close"] for r in rows],
              "v": [round((r.get("Trading_Volume") or 0) / 1000) for r in rows]}
        dst.write_text(json.dumps(js, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        done += 1
        print(f"{c}: {len(rows)} 天（{rows[0]['date'] if rows else '-'} ~ {first} 之前）")
    print(f"補了 {done} 檔早期股價，FinMind 呼叫 {F.calls} 次")


if __name__ == "__main__":
    main()
