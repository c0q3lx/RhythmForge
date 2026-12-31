# RhythmForge Pro

高精度サブディビジョン、5チャンネル音価別ミキサー、変拍子シーケンス、予備拍（COUNT-IN）を備えたWebメトロノームです。

## GitHub Pages で公開する手順（画面が真っ白になる場合の対処）

GitHub Pages の既定設定（`Branch: main / (root)`）のまま公開すると、未ビルドの `index.html`（`/src/main.tsx` を参照）がそのまま配信され、**タブの名前だけ表示されて画面が真っ白**になります。以下の **どちらか** の方法で公開してください。

### 方法A：GitHub Actions で自動ビルド公開（推奨）

1. GitHub リポジトリにプッシュします（`main` または `master` ブランチ）。
2. リポジトリの **Settings → Pages** を開きます。
3. **Build and deployment → Source** を **GitHub Actions** に変更します。
4. Actions タブで **Deploy to GitHub Pages** が完了すると公開されます。

### 方法B：ビルド済み `/docs` フォルダから直接公開

1. リポジトリの **Settings → Pages** を開きます。
2. **Source** を **Deploy from a branch** にし、Branch を **`main` / `/docs`** に選択して **Save** します。
   - このリポジトリにはビルド済みの `docs/`（`docs/index.html`, `docs/.nojekyll`, `docs/assets/`）が同梱されています。
   - コードを変更したあとは `npm run build:pages` を実行して `docs/` を更新してください。

### GitHub Pages 上での動作仕様

- 相対パスビルド（`base: './'`）のため、`https://<ユーザー名>.github.io/<リポジトリ名>/` のサブパスでもそのまま動作します。
- GitHub Pages 上ではバックエンドサーバーがないため、自動的に **ローカル保存モード**（`localStorage` 保存・URLハッシュ `#set=` 共有・JSON書き出し／読み込み）で動作します。
- 別途ホストした `/api/presets` サーバーに接続したい場合は、GitHub リポジトリの **Settings → Secrets and variables → Actions → Variables** に `VITE_API_BASE_URL` を登録して再ビルドしてください。

## ローカル開発

```bash
npm install
npm run dev          # Express API + Vite 開発サーバー（ポート 3000）
npm run build        # ./dist に静的ビルド
npm run build:pages  # ./docs に GitHub Pages 用静的ビルド
npm run lint         # TypeScript 型チェック
```
