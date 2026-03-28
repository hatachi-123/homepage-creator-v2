# プロジェクトルール（v2）

## 概要
ヒアリングフォームからAIがWebサイトを自動生成するシステム。
v1との違い: Claude Code依存をやめ、Claude APIベースのPDCAパイプラインでサイトを生成・自己チェック・修正する。

## 技術スタック
- Cloudflare Workers（バックエンド + PDCAパイプライン）
- Cloudflare D1（データベース）
- Cloudflare Pages（ヒアリングフロントエンド）
- Claude API（プロンプト生成・サイト生成・品質チェック・修正）
- Resend（メール通知）

## アーキテクチャ
1. ヒアリングフォーム → Worker API `/api/submit`
2. Worker内でClaude APIを3段階で呼び出し:
   - プロンプト生成（ヒアリング情報 → 詳細プロンプト）
   - サイトHTML生成（プロンプト → 1ファイルHTML）
   - 品質チェック（HTML → スコア＋改善指摘）
3. スコアが80未満なら修正して再チェック（最大3回）
4. 完成したHTMLをD1に保存

## コーディングルール
- JavaScriptで実装（TypeScript不要）
- Cloudflare Workers環境に準拠（Node.js APIは使わない）
- エラーハンドリングを必ず実装する
- コメントは日本語で書く
- 環境変数・APIキーはwrangler secretで管理
- SQLはシンプルに保つ（JOIN多用しない）

## 環境変数（wrangler secret）
- CLAUDE_API_KEY: Anthropic APIキー
- RESEND_API_KEY: Resendメール送信用
- ADMIN_PASSWORD: 管理画面認証用
