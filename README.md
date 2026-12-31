# RhythmForge Pro

高精度サブディビジョン、5チャンネル音価別ミキサー、変拍子シーケンス、予備拍（COUNT-IN）を備えたWebメトロノームです。

## GitHub Pages で公開する手順

このリポジトリには GitHub Actions の自動デプロイ設定（`.github/workflows/deploy.yml`）が含まれています。

1. このプロジェクトを GitHub リポジトリの `main` ブランチへプッシュします。
2. GitHub リポジトリの **Settings → Pages** を開きます。
3. **Build and deployment → Source** で **GitHub Actions** を選択します。
4. `main` ブランチへのプッシュ（または Actions タブの **Deploy to GitHub Pages → Run workflow**）で自動ビルド・公開されます。

### GitHub Pages 上での動作仕様

- 相対パスビルド（`base: './'`）に対応しているため、`https://<ユーザー名>.github.io/<リポジトリ名>/` のようなサブパスURLでもそのまま動作します。
- `public/.nojekyll` を同梱しているため、静的アセットが正しく配信されます。
- GitHub Pages 上ではバックエンドサーバーが存在しないため、自動的に **ローカル保存モード**（`localStorage` 保存・URLハッシュ `#set=` 共有・JSON書き出し／読み込み）で動作します。
- 別途ホストした `/api/presets` サーバーに接続したい場合は、GitHub リポジトリの **Settings → Secrets and variables → Actions → Variables** に `VITE_API_BASE_URL` を登録して再ビルドしてください。

## ローカル開発

```bash
npm install
npm run dev      # Express API + Vite 開発サーバー（ポート 3000）
npm run build    # 静的サイトビルド（./dist に出力）
npm run lint     # TypeScript 型チェック
```
