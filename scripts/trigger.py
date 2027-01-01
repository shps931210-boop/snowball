"""準時觸發：GitHub 的排程常常晚好幾個小時才跑，所以改成由這支程式在收盤後準時啟動更新。

trigger.yml 一天排好幾次（時間刻意提早），不管 GitHub 晚多久才開始，這支程式都會：
  1. 今天已經過了的時段，如果那之後還沒跑過更新，就馬上啟動一次（補跑）
  2. 還沒到的時段，在這次執行的時間上限內就等到時間再啟動
同一個時段已經有人啟動過就不重複啟動。只在週一到週五執行（國定假日也會跑，只是抓不到新資料）。
只用 Python 內建模組。
"""
from __future__ import annotations

import json
import os
import random
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

TW = timezone(timedelta(hours=8))
REPO = os.environ["REPO"]
TOKEN = os.environ["GH_TOKEN"]
BUDGET = int(os.environ.get("BUDGET_MIN", "340")) * 60  # 這次執行最多等多久（秒），要小於 workflow 的 timeout
SLOTS = [(15, 0), (17, 45), (21, 45)]  # 台灣時間：收盤行情、三大法人、融資融券
FLOWS = ["update.yml", "groups.yml"]
T0 = time.time()


def api(path: str, body: dict | None = None):
    req = urllib.request.Request("https://api.github.com/repos/" + REPO + path,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + TOKEN, "Accept": "application/vnd.github+json",
                                          "X-GitHub-Api-Version": "2022-11-28"})
    with urllib.request.urlopen(req, timeout=30) as r:
        txt = r.read()
    return json.loads(txt) if txt else None


def ran_since(flow: str, t: datetime) -> bool:
    iso = t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    js = api(f"/actions/workflows/{flow}/runs?per_page=5&created=%3E%3D{iso}")
    return bool(js.get("total_count"))


def fire(t: datetime) -> None:
    time.sleep(random.uniform(0, 60))  # 好幾個觸發同時醒來時錯開，再檢查一次
    for f in FLOWS:
        try:
            if ran_since(f, t):
                print(f"{t:%H:%M} 時段 {f} 已經跑過")
                continue
            api(f"/actions/workflows/{f}/dispatches", {"ref": "main"})
            print(f"{datetime.now(TW):%H:%M} 啟動 {f}（{t:%H:%M} 時段）")
        except Exception as e:
            print(f"啟動 {f} 失敗：{e}")


def main() -> int:
    now = datetime.now(TW)
    if now.weekday() >= 5:
        print("週末不用更新")
        return 0
    slots = [now.replace(hour=h, minute=m, second=0, microsecond=0) for h, m in SLOTS]
    past = [t for t in slots if t <= now]
    if past:
        fire(past[-1])  # 只補最近一個時段，它會一起補齊前面的資料
    for t in slots:
        if t <= now:
            continue
        wait = (t - datetime.now(TW)).total_seconds()
        if time.time() - T0 + wait > BUDGET:
            print(f"{t:%H:%M} 時段超過這次的等待上限，交給之後的觸發")
            break
        print(f"等到 {t:%H:%M}（{wait / 60:.0f} 分鐘）")
        time.sleep(max(0, wait))
        fire(t)
    return 0


if __name__ == "__main__":
    sys.exit(main())
