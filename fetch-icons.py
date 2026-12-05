"""参加者のXアイコンを icons/<アカウント名>.jpg にまとめてダウンロードする。

使い方:
  participants.txt に 1行1人で「名前 @アカウント名」と書いて
  python fetch-icons.py
  （アカウント名だけ並べてもOK。@が無い行は飛ばす）

取得元は unavatar.io（Xの公開プロフィール画像を返すサービス）。
取れなかった人は当日、頭文字の丸アイコンで表示される。
"""
import pathlib
import re
import sys
import time
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "participants.txt"
OUT = HERE / "icons"
OUT.mkdir(exist_ok=True)

handles = []
for line in SRC.read_text(encoding="utf-8").splitlines():
    m = re.search(r"[@＠]([A-Za-z0-9_]{1,15})\s*$", line.strip())
    if m:
        handles.append(m.group(1))

ok, ng = [], []
for h in handles:
    url = f"https://unavatar.io/x/{h}?fallback=false"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "xmas-quiz-icon-fetcher"})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = r.read()
            if r.status != 200 or len(data) < 500:
                raise ValueError(f"status {r.status}, {len(data)} bytes")
        (OUT / f"{h}.jpg").write_bytes(data)
        ok.append(h)
        print(f"OK  @{h}  ({len(data)//1024} KB)")
    except Exception as e:
        ng.append(h)
        print(f"NG  @{h}  {e}")
    time.sleep(1.5)  # 相手サービスに負担をかけないよう間をあける

print(f"\n取得 {len(ok)} 人 / 失敗 {len(ng)} 人")
if ng:
    print("失敗: " + ", ".join("@" + h for h in ng))
