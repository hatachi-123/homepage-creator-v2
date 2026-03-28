// ヒアリングフォーム — 1問1答スライドUI

const API_BASE = 'https://hearing-api-v2.hab-tech.net';
let currentSessionId = null;
let selectedSiteType = null;
let selectedPalette = null;
let currentStep = 0;
let steps = []; // 現在のステップ列（DOM要素の配列）

const chipSelections = {
  businessCategory: null,
  businessType: null,
  lpCta: null,
};

const SUBCATEGORIES = {
  '飲食': ['カフェ', 'レストラン・食堂', '居酒屋・バー', 'ラーメン・麺類', '焼肉・焼鳥', 'パン・スイーツ', 'その他（飲食）'],
  '美容・リラク': ['美容院', 'エステ・ネイル', '整体・整骨院', 'リラクゼーション', 'フィットネス・ジム', 'その他（美容・リラク）'],
  '医療・福祉': ['歯科', 'クリニック', '介護・福祉', '薬局', 'その他（医療・福祉）'],
  '士業・専門': ['弁護士', '税理士・会計士', '行政書士・司法書士', '社労士・その他士業', 'コンサルティング', 'その他（士業・専門）'],
  '暮らし・サービス': ['工務店・リフォーム', '不動産', 'ハウスクリーニング', '引っ越し・運送', 'その他（暮らし・サービス）'],
  '教育': ['塾・予備校', '習い事・スクール', '保育園・幼稚園', 'その他（教育）'],
  'その他': ['IT・Web', '宿泊・民宿', 'ネットショップ', 'ペット関連', '写真スタジオ', '農業・直売所', 'ポートフォリオ', 'その他'],
};

const PALETTE_LABELS = {
  auto: 'おまかせ（AIが選定）',
  natural: 'ナチュラル', clean: 'クリーン', elegant: 'エレガント', dark: 'ダーク',
  pop: 'ポップ', monotone: 'モノトーン', botanical: 'ボタニカル',
  japanese: '和風', pastel: 'パステル', vivid: 'ビビッド',
};

function getPaletteLabel(value) {
  if (!value) return '（未選択）';
  if (value.startsWith('custom:')) return 'その他: ' + value.replace('custom:', '');
  return PALETTE_LABELS[value] || value;
}

// DOM
const slideTrack = document.getElementById('slide-track');
const btnNext = document.getElementById('btn-next');
const btnBack = document.getElementById('btn-back');
const progressBar = document.getElementById('progress-bar');
const formSection = document.getElementById('form-section');
const confirmContent = document.getElementById('confirm-content');
const completeSection = document.getElementById('complete-section');
const loading = document.getElementById('loading');
const emailInput = document.getElementById('email');
const confirmSlide = document.querySelector('[data-step="confirm"]');
const emailSlide = document.querySelector('[data-step="email"]');

// ---------------------------------------------------------------------------
// スライド管理
// ---------------------------------------------------------------------------
function buildSteps() {
  const typeSlide = document.querySelector('[data-step="type"]');
  const hpSlides = document.querySelectorAll('.hp-slide');
  const lpSlides = document.querySelectorAll('.lp-slide');

  // 全スライドを非表示
  hpSlides.forEach(s => s.classList.add('hidden'));
  lpSlides.forEach(s => s.classList.add('hidden'));

  // 確認・メールスライドも非表示リセット
  confirmSlide.classList.add('hidden');
  emailSlide.classList.add('hidden');

  if (!selectedSiteType) {
    steps = [typeSlide];
  } else if (selectedSiteType === 'homepage') {
    hpSlides.forEach(s => s.classList.remove('hidden'));
    confirmSlide.classList.remove('hidden');
    emailSlide.classList.remove('hidden');
    steps = [typeSlide, ...hpSlides, confirmSlide, emailSlide];
  } else {
    lpSlides.forEach(s => s.classList.remove('hidden'));
    confirmSlide.classList.remove('hidden');
    emailSlide.classList.remove('hidden');
    steps = [typeSlide, ...lpSlides, confirmSlide, emailSlide];
  }
  updateProgress();
}

function goToStep(n) {
  if (n < 0 || n >= steps.length) return;
  currentStep = n;
  slideTrack.style.transform = `translateX(-${currentStep * 100}%)`;
  btnBack.classList.toggle('hidden', currentStep === 0);
  const stepEl = steps[currentStep];
  const stepName = stepEl ? stepEl.dataset.step : '';
  if (stepName === 'email') {
    btnNext.textContent = '送信する';
  } else if (stepName === 'confirm') {
    btnNext.textContent = '次へ →';
  } else {
    btnNext.textContent = '次へ →';
  }
  validateCurrentStep();
  updateProgress();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}


function nextStep() {
  const stepEl = steps[currentStep];
  const stepName = stepEl ? stepEl.dataset.step : '';

  // メール画面（最終）→ 送信処理
  if (stepName === 'email') {
    submitForm();
    return;
  }

  // 次が確認画面なら内容を描画
  const nextIdx = currentStep + 1;
  if (nextIdx < steps.length && steps[nextIdx].dataset.step === 'confirm') {
    const formData = collectFormData();
    renderConfirmation(formData);
  }

  if (currentStep < steps.length - 1) {
    goToStep(currentStep + 1);
  }
}

function prevStep() {
  goToStep(currentStep - 1);
}

function updateProgress() {
  if (!selectedSiteType) {
    progressBar.style.width = '0%';
    return;
  }
  const total = steps.length;
  const pct = ((currentStep + 1) / total) * 100;
  progressBar.style.width = pct + '%';
}

// ---------------------------------------------------------------------------
// ステップごとのバリデーション
// ---------------------------------------------------------------------------
function validateCurrentStep() {
  const step = steps[currentStep];
  if (!step) return;
  const name = step.dataset.step;
  let valid = false;

  switch (name) {
    case 'type':
      valid = !!selectedSiteType;
      break;
    case 'hp-name':
      valid = !!document.getElementById('businessName').value.trim();
      break;
    case 'hp-category': {
      const other = document.getElementById('businessTypeOther');
      valid = !!chipSelections.businessType ||
        (other && !other.classList.contains('hidden') && !!other.value.trim());
      break;
    }
    case 'hp-appeal':
      valid = true; // 任意
      break;
    case 'hp-palette':
    case 'lp-palette':
      valid = !!selectedPalette;
      break;
    case 'lp-product':
      valid = !!document.getElementById('lpProductName').value.trim();
      break;
    case 'lp-pain':
      valid = !!document.getElementById('lpPainPoint').value.trim();
      break;
    case 'lp-feature':
      valid = !!document.getElementById('lpFeature').value.trim();
      break;
    case 'lp-cta':
      valid = !!chipSelections.lpCta;
      break;
    case 'confirm':
      valid = true;
      break;
    case 'email':
      valid = !!emailInput.value.trim();
      break;
    default:
      valid = true;
  }

  btnNext.disabled = !valid;
}

// ---------------------------------------------------------------------------
// セクション切り替え
// ---------------------------------------------------------------------------
const slideNav = document.getElementById('slide-nav');

function showLoading() {
  formSection.classList.add('hidden');
  slideNav.classList.add('hidden');
  completeSection.classList.add('hidden');
  loading.classList.remove('hidden');
}

function showComplete() {
  formSection.classList.add('hidden');
  slideNav.classList.add('hidden');
  loading.classList.add('hidden');
  completeSection.classList.remove('hidden');
}

// ---------------------------------------------------------------------------
// イベント初期化
// ---------------------------------------------------------------------------

// サイトタイプ
document.querySelectorAll('.type-card').forEach(card => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.type-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    selectedSiteType = card.dataset.value;
    selectedPalette = null;
    document.querySelectorAll('.palette-card').forEach(c => c.classList.remove('selected'));

    buildSteps();
    validateCurrentStep();
  });
});

// 業種カテゴリ → サブカテゴリ
(function initCategoryChips() {
  const subcategoryArea = document.getElementById('subcategory-area');
  const subcategoryChips = document.getElementById('subcategory-chips');
  const otherInput = document.getElementById('businessTypeOther');

  document.querySelectorAll('.category-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.category-chip').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
      chipSelections.businessCategory = chip.dataset.category;
      chipSelections.businessType = null;
      otherInput.classList.add('hidden');
      otherInput.value = '';

      const subs = SUBCATEGORIES[chip.dataset.category] || [];
      subcategoryChips.innerHTML = '';
      subs.forEach(sub => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip';
        btn.dataset.value = sub;
        btn.textContent = sub;
        btn.addEventListener('click', () => {
          subcategoryChips.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
          btn.classList.add('selected');
          if (sub.startsWith('その他')) {
            otherInput.classList.remove('hidden');
            chipSelections.businessType = null;
          } else {
            otherInput.classList.add('hidden');
            otherInput.value = '';
            chipSelections.businessType = sub;
          }
          validateCurrentStep();
        });
        subcategoryChips.appendChild(btn);
      });

      subcategoryArea.classList.remove('hidden');
      subcategoryArea.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      validateCurrentStep();
    });
  });
})();

// ---------------------------------------------------------------------------
// ムードカルーセル（ミニプレビュー方式）
// ---------------------------------------------------------------------------
const MOODS = [
  { value: 'auto', name: 'おまかせ', desc: '業種に合わせてAIが最適な配色を選定します',
    bg: '#f0f4ff', header: '#e0e8ff', text: '#333', accent: '#4a6cf7', btnText: '#fff', auto: true },
  { value: 'natural', name: 'ナチュラル', desc: '温かみ・自然体',
    bg: '#FAF5EF', header: '#8B7355', text: '#5C4A3A', accent: '#D4956A', btnText: '#fff' },
  { value: 'clean', name: 'クリーン', desc: '清潔・信頼',
    bg: '#F8FBFF', header: '#4A90D9', text: '#333', accent: '#34C759', btnText: '#fff' },
  { value: 'elegant', name: 'エレガント', desc: '上品・ラグジュアリー',
    bg: '#FAF7F2', header: '#7B6B5A', text: '#5A4E42', accent: '#C9A96E', btnText: '#fff' },
  { value: 'dark', name: 'ダーク', desc: 'シック・大人',
    bg: '#1a1a2e', header: '#0f0f1e', text: '#e0e0e0', accent: '#C9A96E', btnText: '#1a1a2e' },
  { value: 'pop', name: 'ポップ', desc: '明るい・親しみ',
    bg: '#FFF7ED', header: '#FF6B35', text: '#333', accent: '#118AB2', btnText: '#fff' },
  { value: 'monotone', name: 'モノトーン', desc: 'シンプル・モダン',
    bg: '#F5F5F5', header: '#333', text: '#333', accent: '#E63946', btnText: '#fff' },
  { value: 'botanical', name: 'ボタニカル', desc: '自然・オーガニック',
    bg: '#F5F9F4', header: '#2D5A3D', text: '#2D3B2E', accent: '#8FBC8F', btnText: '#fff' },
  { value: 'japanese', name: '和風', desc: '和・落ち着き',
    bg: '#F9F5F0', header: '#8E4585', text: '#4A3728', accent: '#C8A951', btnText: '#fff' },
  { value: 'pastel', name: 'パステル', desc: 'やわらか・やさしい',
    bg: '#FBF8FD', header: '#B8A9C9', text: '#555', accent: '#F0C4C4', btnText: '#555' },
  { value: 'vivid', name: 'ビビッド', desc: '力強い・目立つ',
    bg: '#FFF5F5', header: '#E63946', text: '#1D3557', accent: '#F1C40F', btnText: '#1D3557' },
  { value: 'custom', name: '自由入力', desc: '好きな色やイメージを入力', custom: true },
];

function buildMoodCard(mood) {
  const card = document.createElement('div');
  card.className = 'mood-card';
  card.dataset.value = mood.value;

  if (mood.auto) {
    card.innerHTML = `
      <div class="mood-preview" style="background:linear-gradient(135deg,#f0f4ff,#e8f0fe); text-align:center; padding:48px 20px;">
        <div style="font-size:2.8rem; margin-bottom:16px;">✨</div>
        <div style="font-size:0.9rem; color:#666; line-height:1.6;">業種やお店の特徴に合わせて<br>AIが最適な配色を選びます</div>
      </div>
      <div class="mood-label">
        <div class="mood-label-name">おまかせ</div>
      </div>`;
    return card;
  }

  if (mood.custom) {
    card.innerHTML = `
      <div class="mood-preview mood-custom-preview">
        <div class="mood-custom-header">
          <i data-lucide="pen-line"></i>
          <span>イメージを自由に伝える</span>
        </div>
        <div class="mood-custom-hints">
          <span class="mood-hint-chip">赤をメインに</span>
          <span class="mood-hint-chip">ロゴの色に合わせたい</span>
          <span class="mood-hint-chip">黒×ゴールドで高級感</span>
          <span class="mood-hint-chip">参考サイトのURL</span>
        </div>
        <textarea class="mood-custom-input mood-custom-textarea" placeholder="例：高級感のある黒×ゴールド"></textarea>
      </div>
      <div class="mood-label">
        <div class="mood-label-name">イメージを自由に伝える</div>
        <div class="mood-label-desc">色・雰囲気・参考サイトなど、なんでもOK</div>
      </div>`;
    // Lucideアイコンを再描画
    if (window.lucide) lucide.createIcons({ nodes: [card] });
    return card;
  }

  card.innerHTML = `
    <div class="mood-preview" style="background:${mood.bg};">
      <div class="mood-header" style="background:${mood.header};">
        <div class="mood-logo" style="background:${mood.accent};"></div>
        <div class="mood-site-name" style="color:${mood.btnText};">Sample Site</div>
      </div>
      <div class="mood-hero">
        <div class="mood-hero-title" style="color:${mood.text};">あなたの魅力を<br>最大限に届ける</div>
        <div class="mood-hero-sub" style="color:${mood.text};">想いをカタチにするプロフェッショナル</div>
        <div class="mood-hero-btn" style="background:${mood.accent}; color:${mood.btnText};">詳しく見る</div>
      </div>
      <div class="mood-footer" style="color:${mood.text};">
        <span>メニュー</span><span>アクセス</span><span>お問い合わせ</span>
      </div>
    </div>
    <div class="mood-label">
      <div class="mood-label-name">${mood.name}</div>
      <div class="mood-label-desc">${mood.desc}</div>
    </div>`;
  return card;
}

function initMoodCarousel(trackId, dotsId, prevId, nextId, selectBtnId) {
  const track = document.getElementById(trackId);
  const dots = document.getElementById(dotsId);
  const prevBtn = document.getElementById(prevId);
  const nextBtn = document.getElementById(nextId);
  const selectBtn = document.getElementById(selectBtnId);
  let idx = 0;

  // カード生成
  MOODS.forEach(mood => track.appendChild(buildMoodCard(mood)));

  // ドット生成
  MOODS.forEach((_, i) => {
    const dot = document.createElement('div');
    dot.className = 'mood-dot' + (i === 0 ? ' active' : '');
    dot.addEventListener('click', () => goTo(i));
    dots.appendChild(dot);
  });

  function goTo(n) {
    idx = Math.max(0, Math.min(n, MOODS.length - 1));
    track.style.transform = `translateX(-${idx * 100}%)`;
    dots.querySelectorAll('.mood-dot').forEach((d, i) => d.classList.toggle('active', i === idx));
    // 選択状態の反映
    const isSelected = (MOODS[idx].custom && selectedPalette && selectedPalette.startsWith('custom:'))
      || selectedPalette === MOODS[idx].value;
    if (isSelected) {
      selectBtn.textContent = '✓ 選択済み';
      selectBtn.classList.add('selected-state');
    } else {
      selectBtn.textContent = MOODS[idx].custom ? 'この内容で決定' : 'この雰囲気にする';
      selectBtn.classList.remove('selected-state');
    }
  }

  prevBtn.addEventListener('click', () => goTo(idx - 1));
  nextBtn.addEventListener('click', () => goTo(idx + 1));

  selectBtn.addEventListener('click', () => {
    const mood = MOODS[idx];
    if (mood.custom) {
      const input = track.querySelector('.mood-custom-input');
      const val = input ? input.value.trim() : '';
      if (!val) { input && input.focus(); return; }
      selectedPalette = 'custom:' + val;
    } else {
      selectedPalette = mood.value;
    }
    selectBtn.textContent = '✓ 選択済み';
    selectBtn.classList.add('selected-state');
    validateCurrentStep();
  });

  // タッチスワイプ
  let touchStartX = 0;
  track.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
  track.addEventListener('touchend', e => {
    const diff = touchStartX - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goTo(idx + 1); else goTo(idx - 1);
    }
  });
}

initMoodCarousel('mood-track', 'mood-dots', 'mood-prev', 'mood-next', 'mood-select-btn');
initMoodCarousel('mood-track-lp', 'mood-dots-lp', 'mood-prev-lp', 'mood-next-lp', 'mood-select-btn-lp');

// LP CTA
document.querySelectorAll('.lp-cta-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.lp-cta-chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    chipSelections.lpCta = chip.dataset.value;
    validateCurrentStep();
  });
});

// テキスト入力でバリデーション
['businessName', 'businessTypeOther', 'appealPoint',
 'lpProductName', 'lpSellerName', 'lpPainPoint', 'lpFeature', 'lpPrice'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', () => validateCurrentStep());
});

// Enterキーで次へ
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !btnNext.disabled &&
      formSection && !formSection.classList.contains('hidden')) {
    const active = document.activeElement;
    if (active && active.tagName === 'TEXTAREA') return; // textareaではEnterは改行
    e.preventDefault();
    nextStep();
  }
});

// ナビボタン
btnNext.addEventListener('click', nextStep);
btnBack.addEventListener('click', prevStep);

// 最初に戻るボタン
document.getElementById('restart-btn').addEventListener('click', () => {
  // フォームをリセット
  selectedSiteType = null;
  selectedPalette = null;
  currentSessionId = null;
  chipSelections.businessCategory = null;
  chipSelections.businessType = null;
  chipSelections.lpCta = null;
  document.querySelectorAll('.chip, .type-card, .mood-card').forEach(c => c.classList.remove('selected'));
  document.querySelectorAll('input, textarea').forEach(el => { el.value = ''; });
  document.querySelectorAll('.mood-select-btn').forEach(b => {
    b.textContent = 'この雰囲気にする';
    b.classList.remove('selected-state');
  });
  // 画面を戻す
  completeSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  slideNav.classList.remove('hidden');
  buildSteps();
  goToStep(0);
});

// ---------------------------------------------------------------------------
// 確認画面
// ---------------------------------------------------------------------------
function renderConfirmation(formData) {
  let items;
  if (formData.siteType === 'lp') {
    items = [
      { label: 'タイプ', value: '商品・サービスの紹介ページ' },
      { label: '商品・サービス名', value: formData.productName },
      { label: '販売者・会社名', value: formData.sellerName || '（未入力）' },
      { label: 'ターゲットのお悩み', value: formData.painPoint },
      { label: '商品の強み', value: formData.feature },
      { label: '価格帯', value: formData.price || '（未入力）' },
      { label: 'ゴール', value: formData.cta },
      { label: 'ページの雰囲気', value: getPaletteLabel(formData.colorPalette) },
    ];
  } else {
    items = [
      { label: 'タイプ', value: 'お店・会社のサイト' },
      { label: '事業者名・屋号', value: formData.businessName },
      { label: '業種', value: formData.businessType },
      { label: 'サイトの雰囲気', value: getPaletteLabel(formData.colorPalette) },
      { label: 'アピールポイント', value: formData.appealPoint || '（未入力）' },
    ];
  }

  confirmContent.innerHTML = '';
  items.forEach(item => {
    const div = document.createElement('div');
    div.className = 'confirm-item';
    const l = document.createElement('div');
    l.className = 'confirm-label';
    l.textContent = item.label;
    div.appendChild(l);
    const v = document.createElement('div');
    v.className = 'confirm-value';
    v.textContent = item.value;
    div.appendChild(v);
    confirmContent.appendChild(div);
  });
}

// メールバリデーション
emailInput.addEventListener('input', () => {
  validateCurrentStep();
});

// 送信処理
async function submitForm() {
  btnNext.disabled = true;
  btnNext.textContent = '送信中...';
  const formData = collectFormData();
  formData.email = emailInput.value.trim();
  showLoading();

  try {
    const response = await fetch(`${API_BASE}/api/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '送信に失敗しました');

    currentSessionId = data.sessionId;
    showComplete();
  } catch (error) {
    // エラー時はメールスライドに戻す
    formSection.classList.remove('hidden');
    slideNav.classList.remove('hidden');
    loading.classList.add('hidden');
    goToStep(steps.length - 1);
    const emailStepEl = steps[steps.length - 1];
    const existing = emailStepEl.querySelector('.error-message');
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.className = 'error-message';
    div.textContent = error.message;
    emailStepEl.prepend(div);
    btnNext.textContent = '送信する';
    btnNext.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// フォームデータ収集
// ---------------------------------------------------------------------------
function collectFormData() {
  if (selectedSiteType === 'lp') {
    return {
      siteType: 'lp',
      productName: document.getElementById('lpProductName').value.trim(),
      sellerName: document.getElementById('lpSellerName').value.trim(),
      painPoint: document.getElementById('lpPainPoint').value.trim(),
      feature: document.getElementById('lpFeature').value.trim(),
      price: document.getElementById('lpPrice').value.trim(),
      cta: chipSelections.lpCta,
      colorPalette: selectedPalette,
    };
  }

  let businessType = chipSelections.businessType;
  if (!businessType) businessType = document.getElementById('businessTypeOther').value.trim();

  return {
    siteType: 'homepage',
    businessName: document.getElementById('businessName').value.trim(),
    businessCategory: chipSelections.businessCategory,
    businessType,
    colorPalette: selectedPalette,
    appealPoint: document.getElementById('appealPoint').value.trim(),
  };
}

// ---------------------------------------------------------------------------
// 初期化
// ---------------------------------------------------------------------------
buildSteps();
goToStep(0);
