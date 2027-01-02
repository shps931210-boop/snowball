"""全市場總分的評分規則（screen.py 算今天、backtest.py 算過去每一天，兩邊共用同一套）。

每項 −2～+2，總分＝50＋加權平均×25，再依大盤狀態扣分（大盤濾網）。
  pe 本益比位置：目前本益比 ÷ 近五年每月底本益比平均 − 1
  gr 成長動能：最新月營收年增＋今年累計營收年增
  ta 技術面：月線、季線、均線排列、RSI、KD
  in 法人籌碼：近 10 日三大法人買賣超金額 ÷ 同期成交金額
  rs 相對強弱：近 20 日、60 日漲幅減掉同期加權指數漲幅（各半）
權重預設如下；backtest.py 用過去資料回測後，若調整過的權重在「沒用來調整的後段期間」表現比較好，
會寫進 data/backtest.json（apply＝true），screen.py 與網站就改用回測權重。
"""
from __future__ import annotations

DEFAULT_W = {"pe": 1.2, "gr": 1.2, "ta": 1.0, "in": 0.9, "rs": 1.0}
FNAME = {"pe": "本益比位置", "gr": "成長動能", "ta": "技術面", "in": "法人籌碼", "rs": "相對強弱"}
VERD = [(70, "建議買進"), (50, "中立"), (30, "建議賣出"), (-1, "不值得投資")]


def clamp(x, a, b):
    return max(a, min(b, x))


def step(x, a, b, c, d):
    """x>a→2, >b→1, >c→0, >d→-1, 其餘 -2"""
    return 2 if x > a else 1 if x > b else 0 if x > c else -1 if x > d else -2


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


# ---------------------------------------------------------------- 各項分數：回傳 (分數, 不設上下限的細分值) 或 None
def f_pe(pe, hist):
    if not pe or not hist:
        return None
    avg = sum(hist) / len(hist)
    rel = pe / avg - 1
    return step(-rel, .2, .07, -.1, -.25), -rel * 10


def pe_z(pe, hist):
    if not pe or not hist:
        return None
    avg = sum(hist) / len(hist)
    sd = (sum((x - avg) ** 2 for x in hist) / len(hist)) ** .5
    return (pe - avg) / sd if sd > 0 else None


def f_gr(ym, cy):
    if ym is None or cy is None:
        return None
    s = (1 if ym > 15 else .5 if ym > 0 else -.5 if ym > -10 else -1) + (1 if cy > 10 else .5 if cy > 2 else -.5 if cy > -3 else -1)
    return s, clamp(ym / 15 + cy / 10, -6, 6)


def f_ta(cl, h, lo):
    """cl/h/lo 用最近 120 天就夠（RSI 平滑已收斂）"""
    if len(cl) < 60:
        return None
    last = cl[-1]
    m20, m60, r = sma(cl, 20), sma(cl, 60), rsi(cl[-120:])
    k, d = kd(cl[-60:], h[-60:], lo[-60:])
    t = (.5 if last > m20 else -.5) + (.5 if last > m60 else -.5) + (.5 if m20 > m60 else -.5) + (-.5 if r > 75 else .5 if r < 25 else 0) + (.25 if k > d else -.25)
    return clamp(t, -2, 2), t


def f_in(tot, vv):
    if not vv or vv <= 0:
        return None
    x = tot / vv
    return step(x, .06, .015, -.015, -.06), clamp(x / .03, -6, 6)


def f_rs(ex20, ex60):
    """超越大盤幅度（小數）：近 20 日、近 60 日各半"""
    if ex20 is None or ex60 is None:
        return None
    x = ex20 * .5 + ex60 * .5
    return step(x, .15, .05, -.05, -.15), clamp(x / .05, -6, 6)


def total(F: dict, W: dict):
    """F＝{項目: (分數, 細分值)}；回傳 (總分, 同分排序值)"""
    ws = sum(W[k] for k in F)
    if ws <= 0:
        return 50, 0.0
    return round(50 + sum(F[k][0] * W[k] for k in F) / ws * 25), sum(F[k][1] * W[k] for k in F)


def label(sc):
    return next(t for v, t in VERD if sc >= v)


# ---------------------------------------------------------------- 大盤濾網
def regime(txc: list, pe_z_now=None):
    """txc＝加權指數收盤（到評分那天為止）。回傳 (代碼, 扣分, 說明)
    收盤跌破季線（60 日線）且月線在季線下（空頭排列）→ 偏空，扣 8 分
    只符合其中一個 → 轉弱，扣 4 分
    大盤本益比位階 > +1（昂貴）再扣 3 分"""
    if len(txc) < 60:
        return "na", 0, "大盤資料不足"
    last, m20, m60 = txc[-1], sma(txc, 20), sma(txc, 60)
    below, down = last < m60, m20 < m60
    if below and down:
        code, pen, why = "bear", 8, "加權指數跌破季線，而且月線在季線之下（空頭排列）"
    elif below or down:
        code, pen, why = "weak", 4, "加權指數跌破季線" if below else "月線跌到季線之下"
    else:
        code, pen, why = "bull", 0, "加權指數在季線之上、均線多頭排列"
    if pe_z_now is not None and pe_z_now > 1:
        pen += 3
        why += "；大盤本益比位階過熱（> +1）"
    return code, pen, why
