// ホームページ生成システム v2 — Cloudflare Workers
// PDCAパイプライン内蔵（生成 → チェック → 修正を自動ループ）

import { runPipeline, runPipelineFromPrompt } from './pipeline.js';
import { sendDeployEmail } from './email.js';

// CORSヘッダー
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password',
};

// JSONレスポンス生成
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}

// UUID生成
function generateId() {
  return crypto.randomUUID();
}

// 管理者認証チェック
function checkAdminAuth(request, env) {
  const password = request.headers.get('X-Admin-Password');
  if (!env.ADMIN_PASSWORD || !password) return false;
  return password === env.ADMIN_PASSWORD;
}

// ---------------------------------------------------------------------------
// POST /api/submit — ヒアリングフォーム送信
// ---------------------------------------------------------------------------
async function handleSubmit(request, env, ctx) {
  const body = await request.json();
  const { siteType, email } = body;

  // バリデーション
  if (!email) {
    return jsonResponse({ error: 'メールアドレスが入力されていません' }, 400);
  }
  if (siteType === 'lp') {
    if (!body.productName || !body.painPoint || !body.feature || !body.cta) {
      return jsonResponse({ error: '必須項目が入力されていません' }, 400);
    }
  } else {
    if (!body.businessName || !body.businessType) {
      return jsonResponse({ error: '必須項目が入力されていません' }, 400);
    }
  }

  const sessionId = generateId();
  const formData = JSON.stringify(body);

  // セッション保存
  await env.DB.prepare(
    'INSERT INTO sessions (id, status, form_data, client_email) VALUES (?, ?, ?, ?)'
  ).bind(sessionId, 'pending', formData, email).run();
  console.log(`[SUBMIT] セッション作成: ${sessionId}`);

  // PDCAパイプラインをバックグラウンドで実行
  // waitUntilを使って、レスポンス返却後も処理を継続する
  ctx.waitUntil(
    runPipeline(env, sessionId, body).catch(err => {
      console.error(`[PIPELINE ERROR] ${err.message}`);
      env.DB.prepare(
        'UPDATE sessions SET status = ? WHERE id = ?'
      ).bind('failed', sessionId).run();
    })
  );

  return jsonResponse({
    sessionId,
    status: 'processing',
    message: 'サイトの生成を開始しました。完成次第メールでお知らせします。',
  });
}

// ---------------------------------------------------------------------------
// GET /api/session/:id — セッション状態取得
// ---------------------------------------------------------------------------
async function handleGetSession(sessionId, env) {
  const session = await env.DB.prepare(
    'SELECT id, status, check_score, iterations, draft_url, created_at FROM sessions WHERE id = ?'
  ).bind(sessionId).first();

  if (!session) {
    return jsonResponse({ error: 'セッションが見つかりません' }, 404);
  }

  return jsonResponse(session);
}

// ---------------------------------------------------------------------------
// GET /api/site/:id — 生成されたサイトHTMLを返す
// ---------------------------------------------------------------------------
async function handleGetSiteHtml(sessionId, env) {
  const session = await env.DB.prepare(
    'SELECT site_html FROM sessions WHERE id = ?'
  ).bind(sessionId).first();

  if (!session || !session.site_html) {
    return new Response('<h1>サイトが見つかりません</h1>', {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders },
    });
  }

  return new Response(session.site_html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders },
  });
}

// ---------------------------------------------------------------------------
// GET /api/admin/sessions — 管理者用セッション一覧
// ---------------------------------------------------------------------------
async function handleAdminSessions(request, env) {
  if (!checkAdminAuth(request, env)) {
    return jsonResponse({ error: '認証に失敗しました' }, 401);
  }

  const result = await env.DB.prepare(
    'SELECT id, status, form_data, client_email, draft_url, completed_prompt, check_score, iterations, created_at FROM sessions ORDER BY created_at DESC LIMIT 50'
  ).all();

  return jsonResponse({ sessions: result.results });
}

// ---------------------------------------------------------------------------
// POST /api/admin/generate — 管理者手動プロンプト投入
// ---------------------------------------------------------------------------
async function handleAdminGenerate(request, env, ctx) {
  if (!checkAdminAuth(request, env)) {
    return jsonResponse({ error: '認証に失敗しました' }, 401);
  }

  const body = await request.json();
  const { prompt } = body;

  if (!prompt) {
    return jsonResponse({ error: 'プロンプトが入力されていません' }, 400);
  }

  const sessionId = generateId();

  // セッション作成
  const formData = JSON.stringify({
    businessName: '（手動投入）',
    source: 'admin_manual',
  });

  await env.DB.prepare(
    'INSERT INTO sessions (id, status, form_data, client_email, completed_prompt) VALUES (?, ?, ?, ?, ?)'
  ).bind(sessionId, 'pending', formData, '', prompt).run();
  console.log(`[ADMIN] 手動プロンプト投入: ${sessionId}`);

  // PDCAパイプラインをバックグラウンドで実行
  ctx.waitUntil(
    runPipelineFromPrompt(env, sessionId, prompt).catch(err => {
      console.error(`[PIPELINE ERROR] ${err.message}`);
      env.DB.prepare(
        'UPDATE sessions SET status = ? WHERE id = ?'
      ).bind('failed', sessionId).run();
    })
  );

  return jsonResponse({
    sessionId,
    status: 'processing',
    message: 'サイト生成を開始しました。PDCAループで自動改善します。',
  });
}

// ---------------------------------------------------------------------------
// GET /api/admin/check-logs/:sessionId — チェックログ取得
// ---------------------------------------------------------------------------
async function handleGetCheckLogs(request, sessionId, env) {
  if (!checkAdminAuth(request, env)) {
    return jsonResponse({ error: '認証に失敗しました' }, 401);
  }

  const result = await env.DB.prepare(
    'SELECT * FROM check_logs WHERE session_id = ? ORDER BY iteration ASC'
  ).bind(sessionId).all();

  return jsonResponse({ logs: result.results });
}

// ---------------------------------------------------------------------------
// POST /api/callback/status — 外部からのステータス更新コールバック
// ---------------------------------------------------------------------------
async function handleStatusCallback(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');
  if (!env.ADMIN_PASSWORD || token !== env.ADMIN_PASSWORD) {
    return jsonResponse({ error: '認証に失敗しました' }, 401);
  }

  const body = await request.json();
  const { sessionId, status, draftUrl } = body;

  if (!sessionId || !status) {
    return jsonResponse({ error: 'sessionIdとstatusは必須です' }, 400);
  }

  const allowedStatuses = ['generating_site', 'deployed', 'failed'];
  if (!allowedStatuses.includes(status)) {
    return jsonResponse({ error: `無効なステータス: ${status}` }, 400);
  }

  if (status === 'deployed' && draftUrl) {
    await env.DB.prepare(
      'UPDATE sessions SET status = ?, draft_url = ? WHERE id = ?'
    ).bind(status, draftUrl, sessionId).run();

    try {
      await sendDeployEmail(env, sessionId, draftUrl);
    } catch (e) {
      console.error(`[CALLBACK] デプロイ完了メール送信失敗: ${e.message}`);
    }
  } else {
    await env.DB.prepare(
      'UPDATE sessions SET status = ? WHERE id = ?'
    ).bind(status, sessionId).run();
  }

  return jsonResponse({ ok: true });
}

// ---------------------------------------------------------------------------
// ルーティング
// ---------------------------------------------------------------------------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      console.log(`[ROUTER] ${request.method} ${pathname}`);

      // --- 公開API ---

      if (pathname === '/api/submit' && request.method === 'POST') {
        return await handleSubmit(request, env, ctx);
      }

      // セッション状態取得
      const sessionMatch = pathname.match(/^\/api\/session\/([a-f0-9-]+)$/);
      if (sessionMatch && request.method === 'GET') {
        return await handleGetSession(sessionMatch[1], env);
      }

      // 生成サイトHTML取得（プレビュー用）
      const siteMatch = pathname.match(/^\/api\/site\/([a-f0-9-]+)$/);
      if (siteMatch && request.method === 'GET') {
        return await handleGetSiteHtml(siteMatch[1], env);
      }

      // --- 管理者API ---

      if (pathname === '/api/admin/sessions' && request.method === 'GET') {
        return await handleAdminSessions(request, env);
      }

      if (pathname === '/api/admin/generate' && request.method === 'POST') {
        return await handleAdminGenerate(request, env, ctx);
      }

      // チェックログ取得
      const checkLogMatch = pathname.match(/^\/api\/admin\/check-logs\/([a-f0-9-]+)$/);
      if (checkLogMatch && request.method === 'GET') {
        return await handleGetCheckLogs(request, checkLogMatch[1], env);
      }

      // ステータスコールバック
      if (pathname === '/api/callback/status' && request.method === 'POST') {
        return await handleStatusCallback(request, env);
      }

      return jsonResponse({ error: 'Not Found' }, 404);
    } catch (error) {
      console.error('Worker error:', error.message);
      return jsonResponse({ error: 'サーバーエラーが発生しました' }, 500);
    }
  },
};
