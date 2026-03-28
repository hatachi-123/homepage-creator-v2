// メール通知モジュール（Resend API）

const ADMIN_EMAIL = 'hatachi.keibu@gmail.com';

// ヒアリング完了時のプロンプト通知メール
export async function sendPromptEmail(env, sessionId, formData, prompt) {
  if (!env.RESEND_API_KEY) {
    console.log('[MAIL] RESEND_API_KEY未設定 → メール送信スキップ');
    return;
  }

  const businessName = formData.businessName || formData.productName || '（不明）';
  const businessType = formData.businessType || formData.siteType || '（不明）';

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: 'ヒアリングシステム v2 <noreply@hab-tech.net>',
      to: [ADMIN_EMAIL],
      subject: `【v2ヒアリング完了】${businessName}（${businessType}）- ${sessionId.slice(0, 8)}`,
      text: `新しいヒアリングが完了しました。\n\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `セッションID: ${sessionId}\n` +
        `事業者名: ${businessName}\n` +
        `業種: ${businessType}\n` +
        `クライアントメール: ${formData.email || '（未入力）'}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n\n` +
        `【生成されたプロンプト】\n\n${prompt}`,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Resend API error: ${response.status} ${errorText}`);
  }
}

// サイト生成完了通知メール
export async function sendSiteCompleteEmail(env, sessionId, siteHtml, iteration) {
  if (!env.RESEND_API_KEY) {
    console.log('[MAIL] RESEND_API_KEY未設定 → メール送信スキップ');
    return;
  }

  // セッション情報を取得
  const session = await env.DB.prepare(
    'SELECT form_data FROM sessions WHERE id = ?'
  ).bind(sessionId).first();
  const formData = session?.form_data ? JSON.parse(session.form_data) : {};
  const businessName = formData.businessName || formData.productName || '（手動投入）';

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: 'Web制作システム v2 <noreply@hab-tech.net>',
      to: [ADMIN_EMAIL],
      subject: `【v2サイト生成完了】${businessName}（${iteration}回改善）`,
      text:
        `サイトの生成が完了しました。\n\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `事業者名: ${businessName}\n` +
        `セッションID: ${sessionId}\n` +
        `改善回数: ${iteration}回\n` +
        `━━━━━━━━━━━━━━━━━━━━\n\n` +
        `管理画面からサイトを確認してください。`,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Resend API error: ${response.status} ${errorText}`);
  }
}

// デプロイ完了メール送信
export async function sendDeployEmail(env, sessionId, draftUrl) {
  if (!env.RESEND_API_KEY) {
    console.log('[MAIL] RESEND_API_KEY未設定 → メール送信スキップ');
    return;
  }

  const session = await env.DB.prepare(
    'SELECT form_data FROM sessions WHERE id = ?'
  ).bind(sessionId).first();
  const formData = session?.form_data ? JSON.parse(session.form_data) : {};
  const businessName = formData.businessName || formData.productName || '（手動投入）';

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: 'Web制作システム v2 <noreply@hab-tech.net>',
      to: [ADMIN_EMAIL],
      subject: `【v2デプロイ完了】${businessName} のサイトが公開されました`,
      text:
        `サイトのデプロイが完了しました。\n\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `事業者名: ${businessName}\n` +
        `セッションID: ${sessionId}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n\n` +
        `【サイトURL】\n${draftUrl}\n\n` +
        `管理画面からも確認できます。`,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Resend API error: ${response.status} ${errorText}`);
  }
}
