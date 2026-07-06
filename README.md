# 買い切り動画講座プラットフォーム

Next.js（App Router）+ TypeScript / Turso（libSQL）/ BetterAuth（Google OAuth）で構築する、買い切り型の動画講座プラットフォーム。

- 製品仕様: [`docs/spec.md`](docs/spec.md)
- スプリント契約: [`docs/sprints/`](docs/sprints/)

## Sprint 1 のスコープ

認証とアカウント基盤:

- Google OAuth によるログイン / ログアウト（BetterAuth）— **唯一のサインイン手段**。メール/パスワードや dev ログインの抜け道は無し。
- ヘッダーでのログイン状態表示（ログイン / ユーザー名・アバター・ログアウト）。
- DB 上の `role` 列（`user` / `admin`）による管理画面 `/admin` のアクセス制御。

---

## セットアップ

### 1. 依存関係のインストール

```bash
npm install
```

### 2. 環境変数

`.env.example` を `.env` にコピーして値を設定する。`.env` は git 管理外（機密情報はコミットしない）。

```bash
cp .env.example .env
```

必要な変数（詳細は `.env.example` のコメント参照）:

| 変数 | 用途 |
|---|---|
| `TURSO_DATABASE_URL` | Turso（libSQL）データベースの URL |
| `TURSO_AUTH_TOKEN` | Turso データベーストークン |
| `BETTER_AUTH_SECRET` | セッション/Cookie 署名用のランダム文字列（`openssl rand -base64 32`）|
| `BETTER_AUTH_URL` | アプリの baseURL（サーバー側）|
| `NEXT_PUBLIC_BETTER_AUTH_URL` | 同上（ブラウザ側に公開）|
| `GOOGLE_CLIENT_ID` | Google OAuth クライアント ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth クライアントシークレット |

> **Google の実キーが無い環境について**: `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` がダミー値でもアプリは起動し、ログインボタンは Google の認証フローを開始する（Google 側がダミー ID を拒否するため実ログインは完了しない）。未ログイン画面・`/admin` 保護・admin/一般の出し分けはダミー値のままでも検証できる（下記「動作確認」参照）。実ログインを行うには Google Cloud Console で OAuth クライアント（種別: ウェブアプリ、承認済みリダイレクト URI: `http://localhost:3000/api/auth/callback/google`）を作成し、実キーを `.env` に設定する。

### 3. データベースのマイグレーション

BetterAuth の標準スキーマ（`user` / `session` / `account` / `verification`）＋ `user.role` 列を作成する。冪等（`IF NOT EXISTS`）なので何度実行してもよい。

```bash
npm run db:migrate
```

> 本プロジェクトでは Turso の作成・トークン発行・スキーマ確認は Turso Cloud MCP（`mcp-turso-cloud`）で行う。`npm run db:migrate` は `.env` の接続情報を使ってスキーマを適用するスクリプト。

### 4. 開発サーバー起動

```bash
npm run dev
```

http://localhost:3000 で起動する（デフォルトポート **3000**）。

その他のコマンド:

```bash
npm run build      # 本番ビルド（型チェック込み）
npm run typecheck  # 型チェックのみ
```

---

## データベーススキーマ

`user` テーブルは BetterAuth 標準列に加えてアプリ独自の `role` 列を持つ:

| 列 | 型 | 説明 |
|---|---|---|
| `id` | TEXT PK | ユーザー ID |
| `name` | TEXT | 表示名 |
| `email` | TEXT UNIQUE | メールアドレス |
| `emailVerified` | INTEGER | 0/1 |
| `image` | TEXT | アバター URL |
| `createdAt` / `updatedAt` | TEXT | ISO 日時 |
| `role` | TEXT | `'user'`（既定）または `'admin'` |

`session` / `account` / `verification` は BetterAuth の標準スキーマ。admin 判定は **常に DB 上の `role`** で行い、メールアドレスのハードコード等では判定しない。

---

## 特定ユーザーを admin にする（Turso MCP での SQL 例）

管理画面 `/admin` にアクセスできるのは `role = 'admin'` のユーザーのみ。ユーザーは初回 Google ログイン時に `role = 'user'` で作成されるため、admin に昇格させるには DB を更新する。

Turso Cloud MCP（`mcp-turso-cloud`）の `execute_query` ツールで以下を実行する（`<...>` は対象データベース名 / メールアドレスに置き換え）:

```sql
-- 対象ユーザーを admin に昇格
UPDATE "user" SET "role" = 'admin' WHERE "email" = 'you@example.com';
```

確認（`execute_read_only_query`）:

```sql
SELECT "id", "email", "role" FROM "user" WHERE "email" = 'you@example.com';
```

admin から一般ユーザーに戻す場合:

```sql
UPDATE "user" SET "role" = 'user' WHERE "email" = 'you@example.com';
```

> MCP を使わずローカルの `.env` 接続情報で実行したい場合は、`scripts/` のクライアントか任意の libSQL クライアントから同じ SQL を実行してもよい。

---

## 動作確認（Google 実キー無しでの検証 / Evaluator 向け）

実 Google ログインができない環境でも、admin / 一般の出し分けを含む全フローを検証できるよう、**本物の署名付きセッション Cookie を Google を経由せずに発行するテスト用スクリプト**を用意している。

> このスクリプトはスタンドアロンの QA ヘルパーであり、**アプリ本体からは一切 import されない**（アプリ内のログイン抜け道ではない）。`session` テーブルに実際のセッション行を作り、アプリと同じ `BETTER_AUTH_SECRET` で Cookie を署名する（BetterAuth と同一の HMAC-SHA256）。

### admin ユーザーのセッションを作る

```bash
npm run auth:test-session -- --role admin --email admin@example.com --name "Admin User"
```

### 一般ユーザーのセッションを作る

```bash
npm run auth:test-session -- --role user --email user@example.com --name "Normal User"
```

出力される Cookie（`better-auth.session_token`）の name / value をブラウザに注入する:

- **DevTools / Playwright**: 出力された `document.cookie = "..."` スニペットをコンソールで実行、または Playwright の `context.add_cookies([{ name, value, domain: "localhost", path: "/" }])` を使う。
- **curl**（サーバー描画の確認）:

  ```bash
  curl -s -H 'Cookie: better-auth.session_token=<value>' http://localhost:3000/
  curl -s -H 'Cookie: better-auth.session_token=<value>' http://localhost:3000/admin
  ```

Cookie 注入後にページを再読み込みするとログイン状態になり、ヘッダーにユーザー名・「ログアウト」（admin なら加えて「管理画面」リンク）が表示される。ヘッダーの「ログアウト」でセッションを破棄できる。

### 期待される挙動

| 状態 | トップ `/` ヘッダー | `/admin` |
|---|---|---|
| 未ログイン | 「ログイン」ボタン | `/login?redirect=/admin` へリダイレクト |
| 一般ユーザー | ユーザー名 + 「ログアウト」（「管理画面」リンク無し） | `/forbidden`（「権限がありません」）へリダイレクト |
| admin ユーザー | ユーザー名 + 「管理画面」リンク + 「ログアウト」 | 管理ダッシュボード表示（200）|

---

## 主要ファイル

| パス | 役割 |
|---|---|
| `src/lib/auth.ts` | BetterAuth サーバー設定（Turso 接続 / Google / `role` フィールド）|
| `src/lib/auth-client.ts` | ブラウザ用 BetterAuth クライアント |
| `src/lib/session.ts` | `getCurrentUser()` / `isAdmin()`（DB の role を読む）|
| `src/middleware.ts` | `/admin` の未ログイン時ログイン誘導（楽観ゲート）|
| `src/app/api/auth/[...all]/route.ts` | BetterAuth の全エンドポイント |
| `src/app/admin/layout.tsx` | `/admin` のサーバー側 admin ガード（権威的判定）|
| `src/app/forbidden/page.tsx` | 「権限がありません」ページ |
| `src/components/Header.tsx` | ログイン状態に応じたヘッダー |
| `scripts/migrate.mjs` | スキーマ適用 |
| `scripts/create-test-session.mjs` | テスト用セッション Cookie 発行（QA ヘルパー）|
