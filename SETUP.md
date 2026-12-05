# クリスマス会 早押しクイズ — 本番の準備

## 画面
- `index.html?role=screen` … プロジェクター用（最初に「🔊 効果音ON」をクリック）
- `index.html?role=host` … ななっちゃんのスマホ
- `index.html?role=player` … 参加者のスマホ（スクリーンにQRを出せる）
- `demo.html` … 全画面を1枚で試すデモ（ローカルモード）
- 部屋を分けたいときは `&room=好きな名前` を付ける（初期値は `xmas`）

## Firebase の用意（なかつーがやる部分：5分くらい）
1. https://console.firebase.google.com/ で「プロジェクトを追加」（Googleアナリティクスはオフでよい）
2. 左メニュー「構築 → Realtime Database」→「データベースを作成」
   - 場所: シンガポール（asia-southeast1）
   - 「テストモードで開始」を選ぶ
3. 「ルール」タブを下の内容にして公開（2027-01-01 09:00 JST まで読み書きOK、それ以降は自動で閉じる）
   ```json
   {
     "rules": {
       "rooms": {
         ".read": "now < 1798761600000",
         ".write": "now < 1798761600000"
       }
     }
   }
   ```
4. プロジェクトの設定（⚙）→「マイアプリ」→ `</>`（ウェブ）でアプリを登録 → 表示される `firebaseConfig` をコピー
5. その中身（apiKey〜appId と databaseURL）を `firebase-config.js` に貼る

## 公開
GitHub Pages に置けば、みんなのスマホからURL（またはQR）で入れる。
