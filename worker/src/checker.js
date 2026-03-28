// サイト品質チェックモジュール — Claude APIで自己レビュー

import { callClaude } from './claude.js';

const CHECK_SYSTEM_PROMPT = `あなたはWebサイト品質レビューの専門家です。
与えられたHTMLサイトを以下の観点で厳しくチェックし、具体的な改善指示を出してください。

## チェック観点

### 1. デザイン品質
- 色のバランス（コントラスト比、テキストの可読性）
- 余白（padding/margin）の適切さ
- フォントサイズの階層が明確か
- CTAボタンの目立ち具合
- セクション間の視覚的な区切り

### 2. レスポンシブ対応
- モバイル表示で崩れないか
- テキストがはみ出していないか
- タップターゲットのサイズは十分か

### 3. コンテンツ品質
- キャッチコピーの訴求力
- テキストの日本語が自然か
- 各セクションの情報量は適切か
- ダミーテキストが不自然でないか

### 4. 技術品質
- セマンティックHTMLか
- metaタグ（OGP、viewport）が適切か
- 不要なコードがないか

### 5. UX
- ページ内導線が明確か
- CTAが適切な位置にあるか
- ナビゲーションが使いやすいか

## 出力形式
以下のJSON形式で出力してください。

{
  "score": 0-100の総合スコア,
  "pass": スコアが80以上ならtrue、未満ならfalse,
  "issues": [
    {
      "severity": "high" | "medium" | "low",
      "category": "design" | "responsive" | "content" | "technical" | "ux",
      "description": "問題の説明",
      "fix": "具体的な修正指示"
    }
  ],
  "summary": "全体の評価コメント（日本語）"
}

JSON以外のテキストは出力しないでください。`;

/**
 * サイトHTMLをチェックし、品質スコアと改善指摘を返す
 * @returns {{ score: number, pass: boolean, issues: Array, summary: string }}
 */
export async function checkSiteQuality(env, siteHtml) {
  console.log('[CHECKER] サイト品質チェック開始');

  const result = await callClaude(
    env,
    CHECK_SYSTEM_PROMPT,
    `以下のHTMLサイトをレビューしてください:\n\n${siteHtml}`,
    2048
  );

  // JSON部分を抽出（前後に説明文が混入する場合に対応）
  const parsed = parseCheckResult(result);
  console.log(`[CHECKER] チェック完了: score=${parsed.score}, pass=${parsed.pass}, issues=${parsed.issues.length}件`);
  return parsed;
}

/**
 * Claude応答からJSONを解析する
 */
function parseCheckResult(text) {
  // JSONブロックを探す
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        score: parsed.score || 0,
        pass: parsed.pass || false,
        issues: parsed.issues || [],
        summary: parsed.summary || '',
      };
    } catch (e) {
      console.error('[CHECKER] JSON解析エラー:', e.message);
    }
  }

  // 解析失敗時はデフォルト値を返す（再生成を促す）
  return {
    score: 0,
    pass: false,
    issues: [{ severity: 'high', category: 'technical', description: 'チェック結果の解析に失敗', fix: '再生成してください' }],
    summary: 'チェック結果の解析に失敗しました',
  };
}

/**
 * チェック結果のissuesを修正指示テキストに変換する
 */
export function formatIssuesForRefine(checkResult) {
  if (!checkResult.issues || checkResult.issues.length === 0) {
    return '問題は見つかりませんでした。';
  }

  // severity=high を優先的に修正
  const sorted = [...checkResult.issues].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return (order[a.severity] || 2) - (order[b.severity] || 2);
  });

  return sorted.map((issue, i) =>
    `${i + 1}. [${issue.severity}] ${issue.description}\n   修正: ${issue.fix}`
  ).join('\n\n');
}
