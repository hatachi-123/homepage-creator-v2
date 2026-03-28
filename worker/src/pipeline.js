// PDCAパイプライン — 生成 → チェック → 修正のループ制御

import { generatePrompt, generateSiteHtml, refineSiteHtml } from './generator.js';
import { checkSiteQuality, formatIssuesForRefine } from './checker.js';
import { sendPromptEmail, sendSiteCompleteEmail } from './email.js';

// 最大改善ループ回数
const MAX_ITERATIONS = 3;
// 合格スコア（これ以上ならループ終了）
const PASS_SCORE = 80;

/**
 * ヒアリングデータからサイト生成PDCAパイプラインを実行する
 *
 * フロー:
 * 1. ヒアリング情報 → プロンプト生成（Claude API）
 * 2. プロンプト → サイトHTML生成（Claude API）
 * 3. サイトHTML → 品質チェック（Claude API）
 * 4. スコアが基準未満なら → 修正して3に戻る（最大N回）
 * 5. 最終HTMLをD1に保存
 */
export async function runPipeline(env, sessionId, formData) {
  console.log(`[PIPELINE] 開始: sessionId=${sessionId}`);

  // ステップ1: プロンプト生成
  await updateStatus(env, sessionId, 'generating_prompt');
  const prompt = await generatePrompt(env, formData);

  // プロンプトをD1に保存
  await env.DB.prepare(
    'UPDATE sessions SET completed_prompt = ? WHERE id = ?'
  ).bind(prompt, sessionId).run();

  // 管理者にプロンプト通知メール
  try {
    await sendPromptEmail(env, sessionId, formData, prompt);
    console.log('[PIPELINE] プロンプト通知メール送信完了');
  } catch (e) {
    console.error(`[PIPELINE] プロンプト通知メール送信失敗: ${e.message}`);
  }

  // ステップ2: サイトHTML生成
  await updateStatus(env, sessionId, 'generating_site');
  let siteHtml = await generateSiteHtml(env, prompt);

  // HTMLの前後にあるコードブロック記法を除去
  siteHtml = cleanHtml(siteHtml);

  // ステップ3-4: チェック＆改善ループ
  let iteration = 0;
  let lastCheckResult = null;

  while (iteration < MAX_ITERATIONS) {
    iteration++;
    console.log(`[PIPELINE] チェック&改善ループ: ${iteration}/${MAX_ITERATIONS}回目`);

    await updateStatus(env, sessionId, `checking_${iteration}`);
    const checkResult = await checkSiteQuality(env, siteHtml);
    lastCheckResult = checkResult;

    // チェックログをD1に保存
    await saveCheckLog(env, sessionId, iteration, checkResult);

    // 合格ならループ終了
    if (checkResult.pass && checkResult.score >= PASS_SCORE) {
      console.log(`[PIPELINE] 合格: score=${checkResult.score}（${iteration}回目）`);
      break;
    }

    // 最終ループならこれ以上修正しない
    if (iteration >= MAX_ITERATIONS) {
      console.log(`[PIPELINE] 最大ループ到達: score=${checkResult.score}`);
      break;
    }

    // 修正実行
    console.log(`[PIPELINE] 修正開始: score=${checkResult.score}, issues=${checkResult.issues.length}件`);
    await updateStatus(env, sessionId, `refining_${iteration}`);
    const issuesText = formatIssuesForRefine(checkResult);
    siteHtml = await refineSiteHtml(env, siteHtml, issuesText);
    siteHtml = cleanHtml(siteHtml);
  }

  // ステップ5: 最終HTMLをD1に保存
  await env.DB.prepare(
    'UPDATE sessions SET status = ?, site_html = ?, check_score = ?, iterations = ? WHERE id = ?'
  ).bind('completed', siteHtml, lastCheckResult?.score || 0, iteration, sessionId).run();

  console.log(`[PIPELINE] 完了: sessionId=${sessionId}, score=${lastCheckResult?.score}, iterations=${iteration}`);

  // 完了通知メール
  try {
    await sendSiteCompleteEmail(env, sessionId, siteHtml, iteration);
  } catch (e) {
    console.error(`[PIPELINE] 完了通知メール送信失敗: ${e.message}`);
  }

  return {
    sessionId,
    score: lastCheckResult?.score || 0,
    iterations: iteration,
    summary: lastCheckResult?.summary || '',
  };
}

/**
 * 管理者からの手動プロンプト投入でサイト生成パイプラインを実行
 */
export async function runPipelineFromPrompt(env, sessionId, prompt) {
  console.log(`[PIPELINE] 手動プロンプト実行: sessionId=${sessionId}`);

  // ステップ2: サイトHTML生成
  await updateStatus(env, sessionId, 'generating_site');
  let siteHtml = await generateSiteHtml(env, prompt);
  siteHtml = cleanHtml(siteHtml);

  // ステップ3-4: チェック＆改善ループ
  let iteration = 0;
  let lastCheckResult = null;

  while (iteration < MAX_ITERATIONS) {
    iteration++;
    console.log(`[PIPELINE] チェック&改善ループ: ${iteration}/${MAX_ITERATIONS}回目`);

    await updateStatus(env, sessionId, `checking_${iteration}`);
    const checkResult = await checkSiteQuality(env, siteHtml);
    lastCheckResult = checkResult;

    await saveCheckLog(env, sessionId, iteration, checkResult);

    if (checkResult.pass && checkResult.score >= PASS_SCORE) {
      console.log(`[PIPELINE] 合格: score=${checkResult.score}（${iteration}回目）`);
      break;
    }

    if (iteration >= MAX_ITERATIONS) {
      console.log(`[PIPELINE] 最大ループ到達: score=${checkResult.score}`);
      break;
    }

    console.log(`[PIPELINE] 修正開始: score=${checkResult.score}`);
    await updateStatus(env, sessionId, `refining_${iteration}`);
    const issuesText = formatIssuesForRefine(checkResult);
    siteHtml = await refineSiteHtml(env, siteHtml, issuesText);
    siteHtml = cleanHtml(siteHtml);
  }

  // 最終HTML保存
  await env.DB.prepare(
    'UPDATE sessions SET status = ?, site_html = ?, check_score = ?, iterations = ? WHERE id = ?'
  ).bind('completed', siteHtml, lastCheckResult?.score || 0, iteration, sessionId).run();

  console.log(`[PIPELINE] 完了: sessionId=${sessionId}, score=${lastCheckResult?.score}, iterations=${iteration}`);

  try {
    await sendSiteCompleteEmail(env, sessionId, siteHtml, iteration);
  } catch (e) {
    console.error(`[PIPELINE] 完了通知メール送信失敗: ${e.message}`);
  }

  return {
    sessionId,
    score: lastCheckResult?.score || 0,
    iterations: iteration,
    summary: lastCheckResult?.summary || '',
  };
}

// ステータス更新
async function updateStatus(env, sessionId, status) {
  await env.DB.prepare(
    'UPDATE sessions SET status = ? WHERE id = ?'
  ).bind(status, sessionId).run();
  console.log(`[PIPELINE] ステータス更新: ${status}`);
}

// チェック結果をD1に保存
async function saveCheckLog(env, sessionId, iteration, checkResult) {
  await env.DB.prepare(
    'INSERT INTO check_logs (session_id, iteration, score, pass, issues, summary) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(
    sessionId,
    iteration,
    checkResult.score,
    checkResult.pass ? 1 : 0,
    JSON.stringify(checkResult.issues),
    checkResult.summary
  ).run();
}

// HTMLのコードブロック記法を除去
function cleanHtml(html) {
  let cleaned = html.trim();
  // ```html ... ``` を除去
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:html)?\n?/, '').replace(/\n?```$/, '');
  }
  return cleaned.trim();
}
