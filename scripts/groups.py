"""族群資料：每天盤後由 GitHub Actions（groups.yml）執行，寫出「族群」分頁用的資料。

族群怎麼分
  上市、上櫃公司依證交所／櫃買中心的「產業別」分組（例如半導體、電子零組件、航運），
  上市和上櫃同一產業併成同一個族群。

資料來源（免費、不用金鑰）
  證交所開放資料 t187ap03_L、櫃買開放資料 mopsfin_t187ap03_O：產業別、已發行股數（算市值權重）
  證交所 MI_INDEX（每日收盤行情，含本益比）、櫃買每日收盤行情：每天每檔的開高低收與成交金額
  證交所 T86、櫃買三大法人：最新一天的法人買賣超
  證交所、櫃買融資融券餘額：最新一天的資券

族群指數（市值加權）
  每天：族群報酬 = Σ（前一日市值 × 個股當日報酬）÷ Σ 前一日市值，開高低也用同樣方式算，
  再一天一天連乘成指數（期間第一天 = 1000）。市值用目前已發行股數 × 前一日收盤。

每天的原始行情存在 .cache/gr/（由 GitHub Actions cache 保存，不放進 repository），
第一次會往回補約 330 個交易日，一次跑不完就留到下一次。
只用 Python 內建模組。
"""
from __future__ import annotations

import hashlib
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
RAW = ROOT / ".cache" / "gr"
TW = timezone(timedelta(hours=8))
NOW = datetime.now(TW)
TODAY = NOW.date()
KEEP = 330                                            # 保留幾個交易日
MAX_SEC = int(os.environ.get("GROUPS_MAX_SEC", "1500"))  # 這次最多花幾秒補歷史
GAP = 3.2                                             # 證交所、櫃買請求間隔（秒），太快會被暫時封鎖
UA = {"User-Agent": "Mozilla/5.0 (snowball)", "Accept": "application/json,text/plain,*/*"}

IND = {"01": "水泥", "02": "食品", "03": "塑膠", "04": "紡織纖維", "05": "電機機械", "06": "電器電纜", "08": "玻璃陶瓷",
       "09": "造紙", "10": "鋼鐵", "11": "橡膠", "12": "汽車", "14": "建材營造", "15": "航運", "16": "觀光餐旅",
       "17": "金融保險", "18": "貿易百貨", "20": "其他", "21": "化學", "22": "生技醫療", "23": "油電燃氣", "24": "半導體",
       "25": "電腦及週邊設備", "26": "光電", "27": "通信網路", "28": "電子零組件", "29": "電子通路", "30": "資訊服務",
       "31": "其他電子", "32": "文化創意", "33": "農業科技", "34": "電子商務", "35": "綠能環保", "36": "數位雲端",
       "37": "運動休閒", "38": "居家生活"}
ELEC = {"24", "25", "26", "27", "28", "29", "30", "31", "36"}
FIN = {"17"}
NAME2ID = {v: k for k, v in IND.items()}

# 「產業鏈」「主題」分頁的名單在 chains.py（人工整理，主題會依月營收自動加入成分股）
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chains import CHAINS, THEMES, AUTO_MON, AUTO_CUM, AUTO_MIN  # noqa: E402
THEME_ID = {"AI": "t1", "機器人": "t2", "矽光子": "t3", "低軌衛星": "t4", "CPO": "t5", "產業龍頭": "t6", "高成長股": "t7"}
LEADER_DESC = "各產業龍頭：每個產業（上市＋上櫃）挑最新收盤市值最大的一家。"
# 高成長股條件（用證交所／櫃買中心最新一期月營收）
GROW_CUM, GROW_MON, GROW_MIN = 25.0, 20.0, 1.0   # 累計年增 %、當月年增 %、當月營收下限（億元）
GROW_MAX = 40
GROW_DESC = (f"高成長股條件：今年累計營收年增 ≥ {GROW_CUM:g}%，且最新月營收年增 ≥ {GROW_MON:g}%，"
             f"且最新月營收 ≥ {GROW_MIN:g} 億元；符合的公司依累計營收年增率取前 {GROW_MAX} 名。")

log_lines: list[str] = []


def log(*a):
    s = " ".join(str(x) for x in a)
    print(s, flush=True)
    log_lines.append(s)


def num(x):
    if x is None:
        return None
    s = re.sub(r"<[^>]+>", "", str(x)).replace(",", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


_last = 0.0


def fetch(url: str, gap: float = GAP):
    global _last
    w = gap - (time.time() - _last)
    if w > 0:
        time.sleep(w)
    req = urllib.request.Request(url, headers=UA)
    err = None
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                raw = r.read()
            _last = time.time()
            txt = raw.decode("utf-8-sig", "replace").strip()
            if not txt or txt[0] not in "[{":
                raise RuntimeError("不是 JSON：" + txt[:80].replace("\n", " "))
            return json.loads(txt)
        except Exception as e:
            err = e
            _last = time.time()
            time.sleep(4)
    raise err


def key(d: dict, *must, avoid=()):
    """在欄位名稱裡找同時包含 must 的那一個"""
    for k in d:
        if all(m in k for m in must) and not any(a in k for a in avoid):
            return k
    return None


def tables(js) -> list[tuple[list, list]]:
    """把證交所／櫃買各種 JSON 格式整理成 [(欄位, 資料列)]"""
    out = []
    if isinstance(js, dict):
        for t in js.get("tables") or []:
            if isinstance(t, dict) and t.get("data"):
                out.append((t.get("fields") or [], t["data"]))
        for k, v in js.items():
            m = re.fullmatch(r"data(\d*)", k)
            if m and isinstance(v, list) and v and isinstance(v[0], list):
                out.append((js.get("fields" + m.group(1)) or [], v))
        if isinstance(js.get("aaData"), list) and js["aaData"]:
            out.append((js.get("fields") or [], js["aaData"]))
    return out


def col(fields, *must, avoid=()):
    for i, f in enumerate(fields):
        f = re.sub(r"<[^>]+>", "", str(f))
        if all(m in f for m in must) and not any(a in f for a in avoid):
            return i
    return None


# ---------------------------------------------------------------- 基本資料
def basics():
    """{代號: {name, ind(產業代碼), sh(股數), mk(tw/otc)}}"""
    out = {}
    for mk, url in (("tw", "https://openapi.twse.com.tw/v1/opendata/t187ap03_L"),
                    ("otc", "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O")):
        try:
            rows = fetch(url, 0.5)
            if not rows:
                raise RuntimeError("空的")
            r0 = rows[0]
            kc = key(r0, "公司代號") or key(r0, "Code")
            kn = key(r0, "公司簡稱") or key(r0, "CompanyAbbreviation") or key(r0, "簡稱") or key(r0, "Name")
            ki = key(r0, "產業別") or key(r0, "Industry")
            ks = key(r0, "已發行普通股數") or key(r0, "發行股數") or key(r0, "Shares")
            if not (kc and ki):
                raise RuntimeError("找不到欄位，欄位有：" + ",".join(list(r0)[:20]))
            for x in rows:
                c = str(x.get(kc) or "").strip()
                ind = str(x.get(ki) or "").strip()
                if not c:
                    continue
                if ind and not ind.isdigit():
                    for v in (ind, ind.removesuffix("業"), ind.removesuffix("工業"), ind.removesuffix("業").removesuffix("工")):
                        if v in NAME2ID:
                            ind = NAME2ID[v]
                            break
                ind = ind.zfill(2) if ind.isdigit() else ind
                out[c] = {"name": str(x.get(kn) or c).strip().replace("股份有限公司", ""), "ind": ind, "sh": num(x.get(ks)) if ks else None, "mk": mk}
            if mk == "otc":
                log("上櫃基本資料欄位：", ",".join(list(r0)[:12]))
            log(f"基本資料 {mk} 股數欄位：{ks}，有股數 {sum(1 for x in rows if ks and num(x.get(ks)))} 家")
            log(f"基本資料 {mk}：{sum(1 for v in out.values() if v['mk'] == mk)} 家")
        except Exception as e:
            log(f"基本資料 {mk} 失敗：{e}")
    return out


# ---------------------------------------------------------------- 每日行情
def revenue():
    """最新一期月營收：{代號: (當月營收億元, 當月年增%, 累計年增%, 資料年月)}"""
    out = {}
    for mk, url in (("tw", "https://openapi.twse.com.tw/v1/opendata/t187ap05_L"),
                    ("otc", "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O")):
        try:
            rows = fetch(url, 0.5)
            if not rows:
                raise RuntimeError("空的")
            r0 = rows[0]
            kc = key(r0, "公司代號") or key(r0, "Code")
            km = key(r0, "當月營收", avoid=("增減", "上月", "去年", "累計"))
            ky = key(r0, "去年同月增減")
            kcy = key(r0, "累計", "增減")
            kym = key(r0, "資料年月")
            if not (kc and km and ky and kcy):
                raise RuntimeError("找不到欄位，欄位有：" + ",".join(list(r0)[:20]))
            for x in rows:
                c = str(x.get(kc) or "").strip()
                m, y, cy = num(x.get(km)), num(x.get(ky)), num(x.get(kcy))
                if c and m is not None and y is not None and cy is not None:
                    out[c] = (m / 1e5, y, cy, str(x.get(kym) or "").strip())  # 千元 → 億元
            log(f"月營收 {mk}：{sum(1 for r in rows if str(r.get(kc) or '').strip() in out)} 家")
        except Exception as e:
            log(f"月營收 {mk} 失敗：{e}")
    return out


def roc(d: date) -> str:
    return f"{d.year - 1911}/{d:%m/%d}"


def tw_day(d: date):
    """上市：{代號: [開, 高, 低, 收, 前收, 成交金額(百萬), 本益比]}；None＝當天沒開盤"""
    js = fetch(f"https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={d:%Y%m%d}&type=ALLBUT0999&response=json")
    stat = str(js.get("stat", "")) if isinstance(js, dict) else ""
    for fields, data in tables(js):
        ic, icl = col(fields, "證券代號"), col(fields, "收盤價")
        if ic is None or icl is None:
            continue
        io, ih, il, iv = col(fields, "開盤價"), col(fields, "最高價"), col(fields, "最低價"), col(fields, "成交金額")
        isg, idf, ipe = col(fields, "漲跌", "+/-"), col(fields, "漲跌價差"), col(fields, "本益比")
        out = {}
        for r in data:
            c = str(r[ic]).strip()
            cl = num(r[icl])
            if not cl:
                continue
            sg = re.sub(r"<[^>]+>", "", str(r[isg])).strip() if isg is not None else ""
            df = num(r[idf]) if idf is not None else None
            if df is None or sg not in ("+", "-", ""):
                continue  # X：除權息後無法比價
            pc = cl - df if sg == "+" else cl + df if sg == "-" else cl
            if pc <= 0:
                continue
            o, h, l = (num(r[i]) if i is not None else None for i in (io, ih, il))
            out[c] = [o or cl, h or cl, l or cl, cl, round(pc, 4), round((num(r[iv]) or 0) / 1e6, 2),
                      num(r[ipe]) if ipe is not None else None]
        return out
    if "沒有符合" in stat or "查詢日期" in stat or not tables(js):
        return None
    raise RuntimeError("上市行情格式不同：" + stat[:60])


OTC_URLS = [
    "https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date={ad}&type=EW&response=json",
    "https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQ?date={ad}&type=EW&response=json",
    "https://www.tpex.org.tw/web/stock/aftertrading/otc_quotes_no1430/stk_wn1430_result.php?l=zh-tw&d={roc}&se=EW&o=json",
    "https://www.tpex.org.tw/web/stock/aftertrading/daily_close_quotes/stk_quote_result.php?l=zh-tw&d={roc}&se=EW&o=json",
]
otc_ok: list[str] = []
OTC_NAMES: dict[str, str] = {}


def otc_parse(js):
    for fields, data in tables(js):
        if not data or not isinstance(data[0], list):
            continue
        if fields:
            ic, icl, ich = col(fields, "代號"), col(fields, "收盤"), col(fields, "漲跌", avoid=("%", "幅"))
            inm = col(fields, "名稱")
            io, ih, il, iv = col(fields, "開盤"), col(fields, "最高"), col(fields, "最低"), col(fields, "成交金額")
        else:  # 舊格式沒有欄位名稱：代號,名稱,收盤,漲跌,開盤,最高,最低,均價,成交股數,成交金額,...
            ic, icl, ich, io, ih, il, iv = 0, 2, 3, 4, 5, 6, 9
            inm = 1
        if None in (ic, icl, ich):
            continue
        out = {}
        for r in data:
            if len(r) <= max(i for i in (ic, icl, ich, io, ih, il, iv) if i is not None):
                continue
            c = str(r[ic]).strip()
            cl, ch = num(r[icl]), num(r[ich])
            if not cl or ch is None:
                continue
            pc = cl - ch
            if pc <= 0:
                continue
            o, h, l = (num(r[i]) if i is not None else None for i in (io, ih, il))
            out[c] = [o or cl, h or cl, l or cl, cl, round(pc, 4), round((num(r[iv]) or 0) / 1e6, 2) if iv is not None else 0, None]
            if inm is not None:
                OTC_NAMES[c] = str(r[inm]).strip()
        if len(out) > 50:
            return out
    return None


def otc_day(d: date):
    urls = otc_ok + [u for u in OTC_URLS if u not in otc_ok]
    last = None
    for u in urls:
        url = u.format(ad=f"{d:%Y/%m/%d}", roc=roc(d))
        try:
            js = fetch(url)
        except Exception as e:
            last = e
            continue
        out = otc_parse(js)
        if out:
            if u not in otc_ok:
                otc_ok.insert(0, u)
                log("上櫃行情來源：", u.split("?")[0])
            return out
        n = len((js.get("tables") or [{}])[0].get("data") or []) if isinstance(js, dict) and js.get("tables") else len(js.get("aaData") or []) if isinstance(js, dict) else 0
        if otc_ok and u == otc_ok[0] and n == 0:
            return None  # 已知可用的來源，當天沒資料＝沒開盤
        last = RuntimeError(f"{u.split('?')[0]} 解析不到：" + json.dumps(js, ensure_ascii=False)[:160])
    raise last or RuntimeError("上櫃行情抓不到")


# ---------------------------------------------------------------- 最新一天：法人、資券
def inst_latest(d: date, close: dict):
    """{代號: [外資, 投信, 自營, 合計]}（百萬元，用收盤價把股數換成金額）"""
    out = {}
    try:
        js = fetch(f"https://www.twse.com.tw/rwd/zh/fund/T86?date={d:%Y%m%d}&selectType=ALLBUT0999&response=json")
        for fields, data in tables(js):
            ic = col(fields, "證券代號")
            jf = col(fields, "外陸資買賣超") or col(fields, "外資", "買賣超", avoid=("外資自營商",))
            jt, jd, ja = col(fields, "投信買賣超"), col(fields, "自營商買賣超股數", avoid=("自行", "避險", "外資")), col(fields, "三大法人買賣超")
            if None in (ic, jf, jt, ja):
                log("上市法人欄位：", ",".join(map(str, fields))[:300])
                continue
            for r in data:
                c = str(r[ic]).strip()
                px = close.get(c)
                if px:
                    v = [num(r[j]) or 0 for j in (jf, jt, jd if jd is not None else ja, ja)]
                    if jd is None:
                        v[2] = v[3] - v[0] - v[1]
                    out[c] = [round(x * px / 1e6, 2) for x in v]
            break
        log(f"上市法人：{len(out)} 檔")
    except Exception as e:
        log("上市法人失敗：", e)
    n0 = len(out)
    for u in ("https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date={ad}&response=json",
              "https://www.tpex.org.tw/web/stock/3insti/daily_trade/3itrade_hedge_result.php?l=zh-tw&o=json&se=EW&t=D&d={roc}"):
        try:
            js = fetch(u.format(ad=f"{d:%Y/%m/%d}", roc=roc(d)))
            for fields, data in tables(js):
                if fields:
                    ic = col(fields, "代號")
                    jf = col(fields, "外資及陸資", "買賣超", avoid=("外資自營商",)) or col(fields, "外資", "買賣超", avoid=("外資自營商",))
                    jt = col(fields, "投信", "買賣超")
                    jd = col(fields, "自營商", "買賣超", avoid=("自行", "避險", "外資"))
                    ja = col(fields, "三大法人")
                    if None in (jf, jt) and len(fields) == 24:  # 欄位名稱重複（只有買進／賣出／買賣超），用固定位置
                        ic, jf, jt, jd, ja = 0, 4, 13, 22, 23
                else:
                    ic, jf, jt, jd, ja = 0, 4, 13, 22, 23
                if None in (ic, jf, jt, ja) or not data or len(data[0]) <= max(jf, jt, ja):
                    log("上櫃法人欄位：", ",".join(map(str, fields))[:300], "列長", len(data[0]) if data else 0)
                    continue
                for r in data:
                    c = str(r[ic]).strip()
                    px = close.get(c)
                    if px and c not in out:
                        v = [num(r[j]) or 0 for j in (jf, jt, jd if jd is not None else ja, ja)]
                        if jd is None:
                            v[2] = v[3] - v[0] - v[1]
                        out[c] = [round(x * px / 1e6, 2) for x in v]
                break
            if not tables(js):
                log("上櫃法人回應：", json.dumps(js, ensure_ascii=False)[:200])
            if len(out) > n0 + 50:
                log(f"上櫃法人：{len(out) - n0} 檔（{u.split('?')[0]}）")
                break
        except Exception as e:
            log("上櫃法人失敗：", u.split("?")[0], e)
    return out


def margin_latest(d: date):
    """{代號: [資餘, 資前日餘, 券餘, 券前日餘]}（張）"""
    out = {}

    def from_rows(rows, tag):
        if not rows:
            return 0
        r0 = rows[0]
        kc = key(r0, "代號") or key(r0, "Code")
        if "MarginPurchaseBalance" in r0:
            k1, k0, k3, k2 = "MarginPurchaseBalance", "MarginPurchaseBalancePreviousDay", "ShortSaleBalance", "ShortSaleBalancePreviousDay"
            return fill(rows, kc, k1, k0, k3, k2)
        k1, k0 = key(r0, "融資", "今日餘額") or key(r0, "資餘額", avoid=("前",)), key(r0, "融資", "前日餘額") or key(r0, "前資餘額")
        k3, k2 = key(r0, "融券", "今日餘額") or key(r0, "券餘額", avoid=("前",)), key(r0, "融券", "前日餘額") or key(r0, "前券餘額")
        if not (kc and k1 and k3):
            log(f"{tag} 欄位：", ",".join(list(r0)[:24]))
            return 0
        return fill(rows, kc, k1, k0, k3, k2)

    def fill(rows, kc, k1, k0, k3, k2):
        n = 0
        for x in rows:
            c = str(x.get(kc) or "").strip()
            if c and c not in out:
                out[c] = [num(x.get(k1)) or 0, num(x.get(k0)) or 0 if k0 else None, num(x.get(k3)) or 0, num(x.get(k2)) or 0 if k2 else None]
                n += 1
        return n

    try:
        n = from_rows(fetch("https://openapi.twse.com.tw/v1/exchangeReport/MI_MARGN", 0.5), "上市資券")
        log(f"上市資券：{n} 檔")
    except Exception as e:
        log("上市資券失敗：", e)
    # 櫃買：先試開放資料，再試網站
    try:
        n = from_rows(fetch("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_margin_balance", 0.5), "上櫃資券")
        log(f"上櫃資券：{n} 檔")
        if n:
            return out
    except Exception as e:
        log("上櫃資券開放資料失敗：", e)
    for u in ("https://www.tpex.org.tw/www/zh-tw/margin/balance?date={ad}&response=json",
              "https://www.tpex.org.tw/web/stock/margin_trading/margin_balance/margin_bal_result.php?l=zh-tw&o=json&d={roc}"):
        try:
            js = fetch(u.format(ad=f"{d:%Y/%m/%d}", roc=roc(d)))
            for fields, data in tables(js):
                if fields:
                    ic, j0, j1 = col(fields, "代號"), col(fields, "前資餘額"), col(fields, "資餘額", avoid=("前",))
                    j2, j3 = col(fields, "前券餘額"), col(fields, "券餘額", avoid=("前",))
                else:
                    ic, j0, j1, j2, j3 = 0, 2, 6, 10, 14
                if None in (ic, j1, j3) or not data or len(data[0]) <= max(j1, j3):
                    continue
                n = 0
                for r in data:
                    c = str(r[ic]).strip()
                    if c and c not in out:
                        out[c] = [num(r[j1]) or 0, num(r[j0]) if j0 is not None else None, num(r[j3]) or 0, num(r[j2]) if j2 is not None else None]
                        n += 1
                log(f"上櫃資券：{n} 檔（{u.split('?')[0]}）")
                if n:
                    return out
        except Exception as e:
            log("上櫃資券失敗：", u.split("?")[0], e)
    return out


# ---------------------------------------------------------------- 主程式
def load_json(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return default


def backfill():
    RAW.mkdir(parents=True, exist_ok=True)
    state = load_json(RAW / "_state.json", {"empty": []})
    empty = set(state.get("empty", []))
    have = {p.stem for p in RAW.glob("*.json") if not p.stem.startswith("_")}
    t0 = time.time()
    got = 0
    d = TODAY
    trading = 0
    cands = []
    while trading < KEEP + 5 and d > TODAY - timedelta(days=560):
        if d.weekday() < 5 and d.isoformat() not in empty:
            cands.append(d)
            trading += 1
        d -= timedelta(days=1)
    fails = 0
    for d in cands:
        ds = d.isoformat()
        rec = load_json(RAW / f"{ds}.json", None) if ds in have else None
        if rec and rec.get("tw") and rec.get("otc") is not None:
            continue
        if d == TODAY and NOW.hour < 14:
            continue
        if time.time() - t0 > MAX_SEC:
            log(f"補歷史時間到，這次補了 {got} 天，剩下的下次再補")
            break
        try:
            rec = rec or {}
            if not rec.get("tw"):
                tw = tw_day(d)
                if tw is None:
                    if d < TODAY:
                        empty.add(ds)
                    continue
                rec["tw"] = tw
            if rec.get("otc") is None:
                try:
                    OTC_NAMES.clear()
                    rec["otc"] = otc_day(d) or {}
                    if OTC_NAMES:
                        rec["nm"] = {c: OTC_NAMES[c] for c in rec["otc"] if c in OTC_NAMES}
                except Exception as e:
                    rec["otcErr"] = rec.get("otcErr", 0) + 1
                    if rec["otcErr"] >= 3:
                        rec["otc"] = {}
                    log(f"{ds} 上櫃失敗：{e}")
            (RAW / f"{ds}.json").write_text(json.dumps(rec, separators=(",", ":")), encoding="utf-8")
            got += 1
            fails = 0
        except Exception as e:
            fails += 1
            log(f"{ds} 抓取失敗：{e}")
            if fails >= 4:
                log("連續失敗，可能被暫時封鎖，這次先停止補歷史")
                break
    # 太舊的刪掉
    keep_from = (cands[-1] if cands else TODAY).isoformat()
    for p in RAW.glob("*.json"):
        if not p.stem.startswith("_") and p.stem < keep_from:
            p.unlink()
    state["empty"] = sorted(x for x in empty if x >= keep_from)
    (RAW / "_state.json").write_text(json.dumps(state), encoding="utf-8")
    log(f"補歷史：本次 {got} 天，花 {time.time() - t0:.0f} 秒")


def main() -> int:
    B = basics()
    if not B:
        log("沒有基本資料，停止")
        return 1
    backfill()
    days = sorted(p.stem for p in RAW.glob("*.json") if not p.stem.startswith("_"))[-KEEP:]
    if not days:
        log("沒有任何行情資料")
        return 1
    # 族群成員
    G = defaultdict(list)
    for c, b in B.items():
        ind = b["ind"]
        if ind in IND or (ind and not ind.isdigit()):
            G[ind].append(c)
    DESC, TAB, PARENT, AUTO, WEAK = {}, {}, {}, {}, {}
    REV = revenue()
    rev_ym = max((v[3] for v in REV.values()), default="")
    ym_txt = f"{int(rev_ym[:-2]) + 1911}/{rev_ym[-2:]}" if len(rev_ym) >= 5 and rev_ym.isdigit() else rev_ym
    # 產業鏈：把大產業拆細（chains.py）
    for ch, (par, desc, codes) in CHAINS.items():
        mem = [c for c in dict.fromkeys(codes.split()) if c in B]
        miss = [c for c in codes.split() if c not in B]
        if miss:
            log(f"產業鏈「{ch}」找不到：{' '.join(miss)}")
        if len(mem) >= 2:
            G[ch] = mem; DESC[ch] = desc; TAB[ch] = "產業鏈"; PARENT[ch] = par
    # 主題：核心名單＋依月營收從連結的產業鏈自動加入
    for t, (desc, codes, links) in THEMES.items():
        core = [c for c in dict.fromkeys(codes.split()) if c in B]
        auto = []
        for ch in links:
            for c in G.get(ch, []):
                rv = REV.get(c)
                if c not in core and c not in auto and rv and rv[1] >= AUTO_MON and rv[2] >= AUTO_CUM and rv[0] >= AUTO_MIN:
                    auto.append(c)
        weak = {c for c in core if REV.get(c) and REV[c][1] < 0 and REV[c][2] < 0}
        if not core:
            continue
        G[t] = core + auto; TAB[t] = "主題"; AUTO[t] = set(auto); WEAK[t] = weak
        DESC[t] = desc + (f"。成分股每天依最新月營收（{ym_txt}）自動更新：「{'、'.join(links)}」裡當月營收年增 ≥ {AUTO_MON:g}%、累計年增 ≥ {AUTO_CUM:g}%、"
                          f"當月營收 ≥ {AUTO_MIN:g} 億的公司自動加入（這次 {len(auto)} 檔，標「自動」）" if links else "") + \
            (f"；核心名單裡單月、累計營收都衰退的標「營收轉弱」（{len(weak)} 檔）" if weak else "")
    # 產業龍頭：最新一天收盤市值最大的一家
    days0 = sorted(p.stem for p in RAW.glob("*.json") if not p.stem.startswith("_"))
    if days0:
        r0 = load_json(RAW / f"{days0[-1]}.json", {})
        q0 = {**(r0.get("otc") or {}), **(r0.get("tw") or {})}
        best = {}
        for c, b in B.items():
            if b["ind"] in IND and b["sh"] and c in q0:
                cap = b["sh"] * q0[c][3]
                if cap > best.get(b["ind"], ("", 0))[1]:
                    best[b["ind"]] = (c, cap)
        lead = [c for c, _ in sorted(best.values(), key=lambda v: -v[1])]
        if lead:
            G["產業龍頭"] = lead; DESC["產業龍頭"] = LEADER_DESC; TAB["產業龍頭"] = "主題"
    if REV:
        gr = [(c, v) for c, v in REV.items() if c in B and v[2] >= GROW_CUM and v[1] >= GROW_MON and v[0] >= GROW_MIN]
        gr.sort(key=lambda cv: -cv[1][2])
        if gr:
            G["高成長股"] = [c for c, _ in gr[:GROW_MAX]]
            DESC["高成長股"] = GROW_DESC + (f"（月營收資料：{ym_txt}）" if ym_txt else "")
            TAB["高成長股"] = "主題"

    mk = load_json(OUT / "market.json", {})
    tx = mk.get("taiex") or {}
    tmap = dict(zip(tx.get("d", []), tx.get("c", [])))

    def tx_ret(d1, d0):
        a, b = tmap.get(d1), tmap.get(d0)
        return a / b - 1 if a and b else None

    # 每天每族群：開高低收報酬、成交金額、本益比、廣度、資金比重、對加權指數的貢獻點數
    ser = {g: {"d": [], "o": [], "h": [], "l": [], "c": [], "v": [], "pe": [], "nq": [], "a20": [], "a60": [], "nh": [], "nl": [], "vs": [], "pt": []} for g in G}
    H: dict[str, list] = defaultdict(list)   # 每檔近 61 天收盤（算均線、新高）
    lastrec = None
    prev_ds = None
    for ds in days:
        rec = load_json(RAW / f"{ds}.json", {})
        q = {**(rec.get("otc") or {}), **(rec.get("tw") or {})}
        if not q:
            continue
        lastrec = (ds, q, rec)
        tw = rec.get("tw") or {}
        tval = sum((x[5] or 0) for x in q.values()) or 1.0
        tcap = sum(B[c]["sh"] * x[4] for c, x in tw.items() if c in B and B[c]["sh"])
        txp = tmap.get(prev_ds) if prev_ds else None
        ptk = txp / tcap if txp and tcap else None     # 每 1 元市值變動 ＝ 幾點
        A20, A60, NH, NL = {}, {}, {}, {}
        for c, x in q.items():
            h = H[c]
            h.append(x[3])
            if len(h) > 61:
                del h[0]
            if len(h) >= 20:
                A20[c] = x[3] > sum(h[-20:]) / 20
            if len(h) >= 60:
                w = h[-60:]
                A60[c] = x[3] > sum(w) / 60
                NH[c] = x[3] >= max(w)
                NL[c] = x[3] <= min(w)
        for g, mem in G.items():
            S = ser[g]
            wo = wh = wl = wc = wt = val = cap = earn = ptv = 0.0
            nq = a20 = a60 = n20 = n60 = nh = nl = 0
            for c in mem:
                x = q.get(c)
                if not x:
                    continue
                o, h, l, cl, pc, v, pe = x
                val += v or 0
                if c in A20:
                    n20 += 1; a20 += A20[c]
                if c in A60:
                    n60 += 1; a60 += A60[c]; nh += NH[c]; nl += NL[c]
                sh = B[c]["sh"]
                if not sh:
                    continue
                w = sh * pc
                wo += w * o / pc
                wh += w * max(h, o, cl) / pc
                wl += w * min(l, o, cl) / pc
                wc += w * cl / pc
                wt += w
                nq += 1
                if c in tw:
                    ptv += sh * (cl - pc)
                if pe and pe > 0:
                    cap += sh * cl
                    earn += sh * cl / pe
            if wt <= 0:
                continue
            S["d"].append(ds)
            for k, a in (("o", wo), ("h", wh), ("l", wl), ("c", wc)):
                S[k].append(a / wt)
            S["v"].append(round(val / 100, 2))  # 億元
            S["pe"].append(round(cap / earn, 2) if earn > 0 else None)
            S["nq"].append(nq)
            S["a20"].append(round(a20 / n20 * 100, 1) if n20 else None)
            S["a60"].append(round(a60 / n60 * 100, 1) if n60 else None)
            S["nh"].append(nh); S["nl"].append(nl)
            S["vs"].append(round(val / tval * 100, 3))
            S["pt"].append(round(ptv * ptk, 2) if ptk else None)
        prev_ds = ds
    if not lastrec:
        return 1
    ld, lq, lrec = lastrec
    if not lrec.get("nm") and lrec.get("otc"):  # 舊的快取沒有上櫃簡稱：重抓最新一天
        try:
            OTC_NAMES.clear()
            otc_day(date.fromisoformat(ld))
            if OTC_NAMES:
                lrec["nm"] = dict(OTC_NAMES)
                (RAW / f"{ld}.json").write_text(json.dumps(lrec, separators=(",", ":")), encoding="utf-8")
        except Exception as e:
            log("上櫃簡稱抓取失敗：", e)
    for ds in reversed(days):  # 上櫃用行情裡的簡稱
        nm = load_json(RAW / f"{ds}.json", {}).get("nm")
        if nm:
            for c, n in nm.items():
                if c in B and B[c]["mk"] == "otc" and n:
                    B[c]["name"] = n
            break
    log(f"最新交易日 {ld}，共 {len(days)} 天，上櫃 {len(lrec.get('otc') or {})} 檔")

    close = {c: x[3] for c, x in lq.items()}
    INST = inst_latest(date.fromisoformat(ld), close)
    if INST:  # 存進快取，選股（screen.py）算近 10 日法人用
        lrec["inst"] = INST
        (RAW / f"{ld}.json").write_text(json.dumps(lrec, separators=(",", ":")), encoding="utf-8")
    MG = margin_latest(date.fromisoformat(ld))
    ltw = lrec.get("tw") or {}
    tcap_l = sum(B[c]["sh"] * x[4] for c, x in ltw.items() if c in B and B[c]["sh"])
    di = tx.get("d", []).index(ld) if ld in tx.get("d", []) else -1
    ptk_l = tx["c"][di - 1] / tcap_l if di > 0 and tcap_l else None

    def r_n(a, n):
        return a[-1] / a[-1 - n] - 1 if len(a) > n and a[-1 - n] else None

    def pc2(x):
        return round(x * 100, 2) if x is not None else None

    (OUT / "g").mkdir(parents=True, exist_ok=True)
    groups = []
    for g, mem in G.items():
        S = ser[g]
        if len(S["d"]) < 2 or S["d"][-1] != ld:
            continue
        # 連乘成指數（第一天收盤＝1000）
        prev = 1000.0 / S["c"][0]
        o, h, l, c = [], [], [], []
        for i in range(len(S["d"])):
            o.append(round(prev * S["o"][i], 2)); h.append(round(prev * S["h"][i], 2))
            l.append(round(prev * S["l"][i], 2)); prev *= S["c"][i]; c.append(round(prev, 2))
        if g in THEME_ID:
            gid = THEME_ID[g]
        elif g.isdigit():
            gid = g
        else:
            gid = ("c" if g in CHAINS else "x") + hashlib.md5(g.encode()).hexdigest()[:6]
        name = IND.get(g, g)
        (OUT / "g" / f"{gid}.json").write_text(json.dumps({"id": gid, "name": name, "d": S["d"], "o": o, "h": h, "l": l, "c": c, "v": S["v"],
                                                           "a20": S["a20"], "vs": S["vs"], "pt": S["pt"],
                                                           "updated": NOW.strftime("%Y-%m-%d %H:%M")}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        n = len(c)
        pct = c[-1] / c[-2] - 1
        m20 = r_n(c, 20)
        pes = [x for x in S["pe"] if x]
        pez = None
        if S["pe"][-1] and len(pes) >= 60:
            mu = sum(pes) / len(pes)
            sd = (sum((x - mu) ** 2 for x in pes) / len(pes)) ** .5
            pez = round((S["pe"][-1] - mu) / sd, 2) if sd > 0 else None
        D = S["d"]

        def rel_n(k):
            a = r_n(c, k)
            t = tx_ret(ld, D[-1 - k]) if n > k else None
            return a - t if a is not None and t is not None else None
        tr = tx_ret(ld, D[-2])
        # 連續強勢／弱勢天數：每天族群漲跌 − 大盤漲跌 同號的連續天數（正＝強、負＝弱）
        streak = 0
        for i in range(n - 1, max(0, n - 61), -1):
            t_ = tx_ret(D[i], D[i - 1])
            if t_ is None:
                break
            e = c[i] / c[i - 1] - 1 - t_
            if streak >= 0 and e > 0:
                streak += 1
            elif streak <= 0 and e < 0:
                streak -= 1
            else:
                break
        vs = S["vs"]
        vs5 = sum(vs[-5:]) / len(vs[-5:])
        vs20 = sum(vs[-20:]) / len(vs[-20:])
        pts = [x for x in S["pt"][-20:] if x is not None]
        rows = []
        up = dn = fl = 0
        ch = {"f": 0.0, "t": 0.0, "de": 0.0, "tot": 0.0, "n": 0}
        mg = {"mr": 0.0, "mr0": 0.0, "sh": 0.0, "sh0": 0.0, "n": 0}
        for cd in mem:
            x = lq.get(cd)
            if not x:
                continue
            p = x[3] / x[4] - 1
            up += p > 0
            dn += p < 0
            fl += p == 0
            hh = H.get(cd) or []
            sh = B[cd]["sh"]
            rows.append([cd, B[cd]["name"], x[3], round(p * 100, 2), x[5], B[cd]["mk"],
                         pc2(hh[-1] / hh[-21] - 1) if len(hh) > 20 and hh[-21] else None,
                         round(sh * x[3] / 1e8, 1) if sh else None,
                         (1 if x[3] > sum(hh[-20:]) / 20 else 0) if len(hh) >= 20 else None,
                         round(sh * (x[3] - x[4]) * ptk_l, 2) if sh and ptk_l and cd in ltw else None,
                         "a" if cd in AUTO.get(g, ()) else "w" if cd in WEAK.get(g, ()) else ""])
            if cd in INST:
                a = INST[cd]
                ch["f"] += a[0]; ch["t"] += a[1]; ch["de"] += a[2]; ch["tot"] += a[3]; ch["n"] += 1
            if cd in MG:
                a = MG[cd]
                mg["mr"] += a[0]; mg["mr0"] += a[1] if a[1] is not None else a[0]
                mg["sh"] += a[2]; mg["sh0"] += a[3] if a[3] is not None else a[2]; mg["n"] += 1
        rows.sort(key=lambda r: -r[3])
        groups.append({"id": gid, "name": name, "tab": TAB.get(g) or ("電子" if g in ELEC else "金融" if g in FIN else "傳產"), "desc": DESC.get(g),
                       "par": PARENT.get(g),
                       "n": len(mem), "nq": len(rows), "pct": round(pct * 100, 2), "m20": pc2(m20),
                       "r5": pc2(r_n(c, 5)), "r60": pc2(r_n(c, 60)),
                       "rel": round((pct - tr) * 100, 2) if tr is not None else None,
                       "rel5": pc2(rel_n(5)), "rel20": pc2(rel_n(20)), "rel60": pc2(rel_n(60)),
                       "idx": c[-1], "chg": round(c[-1] - c[-2], 2), "val": S["v"][-1], "val0": S["v"][-2], "pe": S["pe"][-1], "pez": pez,
                       "a20": S["a20"][-1], "a60": S["a60"][-1], "nh": S["nh"][-1], "nl": S["nl"][-1],
                       "a20p": S["a20"][-6] if n > 5 else None,
                       "vs": round(vs[-1], 2), "vs5": round(vs5, 2), "vs20": round(vs20, 2), "vsd": round(vs5 - vs20, 2),
                       "stk": streak, "pt": S["pt"][-1], "pt5": round(sum(pts[-5:]), 2) if pts else None, "pt20": round(sum(pts), 2) if pts else None,
                       "na": len(AUTO.get(g, ())), "nw": len(WEAK.get(g, ())),
                       "up": up, "dn": dn, "fl": fl, "members": rows,
                       "chip": {k: round(v, 1) for k, v in ch.items()} if ch["n"] else None,
                       "mg": {k: round(v) for k, v in mg.items()} if mg["n"] else None})
    groups.sort(key=lambda x: -x["pct"])
    ti = di
    out = {"date": ld, "days": len(days), "first": days[0], "updated": NOW.strftime("%Y-%m-%d %H:%M"),
           "taiex": {"pct": round((tx["c"][ti] / tx["c"][ti - 1] - 1) * 100, 2), "pts": round(tx["c"][ti] - tx["c"][ti - 1], 2)} if ti > 0 else None, "revYm": ym_txt,
           "otc": bool(lrec.get("otc")), "inst": bool(INST), "margin": bool(MG), "groups": groups, "log": log_lines[-40:]}
    (OUT / "groups.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    keep = {g["id"] for g in groups}
    for p in (OUT / "g").glob("*.json"):
        if p.stem not in keep:
            p.unlink()
    log(f"族群完成：{len(groups)} 個族群")
    return 0


if __name__ == "__main__":
    sys.exit(main())
