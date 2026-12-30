import { LANGUAGES } from './languages.js';
import { DecisionStage, ANIMATION_MODES } from './animations.js';
import { soundEngine } from './sounds.js';
import {
  getStoredValue,
  setStoredValue,
  hapticSelection,
  syncStatusBar,
  hideSplashScreen
} from './native.js';

const STORAGE_KEYS = {
  PRIMARY_LANG: 'decideYesOrNo.primaryLanguage',
  ANIMATION_MODE: 'decideYesOrNo.animationMode',
  THEME: 'decideYesOrNo.theme',
  SOUND: 'decideYesOrNo.sound',
  NICKNAME: 'decideYesOrNo.nickname',
  LEGAL_ACCEPTED_AT: 'decideYesOrNo.legalAcceptedAt'
};

const LANG_BY_ID = new Map(LANGUAGES.map((lang) => [lang.id, lang]));
const VALID_MODES = new Set(ANIMATION_MODES.map((m) => m.id));
const DEFAULT_LANG_ID = 'en';
const DEFAULT_ANIM_MODE = 'wheel';

// Application State
const state = {
  primaryLangId: DEFAULT_LANG_ID,
  activeLangId: DEFAULT_LANG_ID,
  animationMode: DEFAULT_ANIM_MODE,
  nickname: '',
  legalAcceptedAt: '',
  lastDecision: null, // null | 'yes' | 'no'
  lastQuestion: '',
  isDeciding: false,
  soundEnabled: true,
  theme: 'light',
  history: []
};

// DOM Elements
const el = {
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),

  decisionCard: document.getElementById('decisionCard'),
  visualStage: document.getElementById('visualStage'),
  decisionText: document.getElementById('decisionText'),
  decisionQuestionEcho: document.getElementById('decisionQuestionEcho'),
  decideBtn: document.getElementById('decideBtn'),
  decideBtnText: document.getElementById('decideBtnText'),

  animationGrid: document.getElementById('animationGrid'),

  quickLangSelect: document.getElementById('quickLangSelect'),
  primaryBadge: document.getElementById('primaryBadge'),
  primaryActions: document.getElementById('primaryActions'),
  setPrimaryBtn: document.getElementById('setPrimaryBtn'),
  resetPrimaryBtn: document.getElementById('resetPrimaryBtn'),
  resetPrimaryName: document.getElementById('resetPrimaryName'),
  previewYesText: document.getElementById('previewYesText'),
  previewNoText: document.getElementById('previewNoText'),
  langSearchInput: document.getElementById('langSearchInput'),
  langGrid: document.getElementById('langGrid'),
  langEmptyState: document.getElementById('langEmptyState'),

  soundToggleBtn: document.getElementById('soundToggleBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),

  questionInput: document.getElementById('questionInput'),
  clearQuestionBtn: document.getElementById('clearQuestionBtn'),

  historyStats: document.getElementById('historyStats'),
  historyEmpty: document.getElementById('historyEmpty'),
  historyList: document.getElementById('historyList'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),

  legalAcceptedInfo: document.getElementById('legalAcceptedInfo'),

  onboardingModal: document.getElementById('onboardingModal'),
  onboardingForm: document.getElementById('onboardingForm'),
  nicknameInput: document.getElementById('nicknameInput'),
  nicknameHint: document.getElementById('nicknameHint'),
  nicknameError: document.getElementById('nicknameError'),
  onboardingNextBtn: document.getElementById('onboardingNextBtn'),

  toast: document.getElementById('toast')
};

const stage = new DecisionStage(el.visualStage);
let toastTimer = null;

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  el.themeToggleBtn.setAttribute('aria-checked', String(theme === 'dark'));
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#111214' : '#FAF8F5');
  }
  setStoredValue(STORAGE_KEYS.THEME, theme);
  syncStatusBar(theme);
}

function getLang(id) {
  return LANG_BY_ID.get(id) || LANG_BY_ID.get(DEFAULT_LANG_ID);
}

function getActiveLang() {
  return getLang(state.activeLangId);
}

function getPrimaryLang() {
  return getLang(state.primaryLangId);
}

/**
 * Cryptographically fair 50/50 random choice.
 */
function fairRandomYesOrNo() {
  if (window.crypto && window.crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return (buf[0] & 1) === 0 ? 'yes' : 'no';
  }
  return Math.random() < 0.5 ? 'yes' : 'no';
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.remove('visible');
  }, 2400);
}

function populateQuickSelect() {
  el.quickLangSelect.innerHTML = '';
  LANGUAGES.forEach((lang) => {
    const opt = document.createElement('option');
    opt.value = lang.id;
    const isPrimary = lang.id === state.primaryLangId;
    const label = lang.id === 'en' ? lang.name : `${lang.name} (${lang.nativeName})`;
    opt.textContent = isPrimary ? `★ ${label} — Primary` : label;
    el.quickLangSelect.appendChild(opt);
  });
  el.quickLangSelect.value = state.activeLangId;
}

function applyScriptFormatting(node, lang) {
  node.className = node.className
    .split(' ')
    .filter((cls) => !cls.startsWith('font-'))
    .join(' ');
  node.classList.add(lang.fontClass);
  node.setAttribute('dir', lang.dir);
  node.setAttribute('lang', lang.id);
}

function renderAnimationGrid() {
  el.animationGrid.innerHTML = '';
  ANIMATION_MODES.forEach((mode) => {
    const isActive = mode.id === state.animationMode;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `anim-card${isActive ? ' is-active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    btn.innerHTML = `
      <span class="anim-card-icon" aria-hidden="true">${mode.icon}</span>
      <span class="anim-card-name">${mode.name}</span>
    `;
    btn.addEventListener('click', () => selectAnimationMode(mode.id));
    el.animationGrid.appendChild(btn);
  });
}

function selectAnimationMode(modeId) {
  if (!VALID_MODES.has(modeId)) return;
  state.animationMode = modeId;
  setStoredValue(STORAGE_KEYS.ANIMATION_MODE, modeId);
  hapticSelection();
  renderAnimationGrid();
  stage.setMode(modeId, getActiveLang(), state.lastDecision);
  updateButtonLabel();
  const modeMeta = ANIMATION_MODES.find((m) => m.id === modeId);
  if (modeMeta) {
    showToast(`${modeMeta.icon} Animation: ${modeMeta.name}`);
  }
}

function updateButtonLabel() {
  if (state.isDeciding) {
    el.decideBtnText.textContent = 'Deciding...';
    return;
  }
  el.decideBtnText.textContent = stage.getActionLabel();
}

function renderLanguageUI() {
  const active = getActiveLang();
  const primary = getPrimaryLang();
  const isPrimary = active.id === primary.id;

  populateQuickSelect();

  el.primaryBadge.classList.toggle('hidden', !isPrimary);
  el.setPrimaryBtn.classList.toggle('hidden', isPrimary);
  el.resetPrimaryBtn.classList.toggle('hidden', isPrimary);
  el.primaryActions.classList.toggle('all-hidden', isPrimary);
  if (!isPrimary) {
    el.resetPrimaryName.textContent = primary.name;
  }

  el.previewYesText.textContent = active.yes;
  el.previewNoText.textContent = active.no;
  applyScriptFormatting(el.previewYesText, active);
  applyScriptFormatting(el.previewNoText, active);

  stage.setLanguage(active);
  renderResultBanner(false);
}

function renderResultBanner(animateReveal) {
  const lang = getActiveLang();
  el.decisionCard.classList.remove('state-idle', 'state-yes', 'state-no', 'just-revealed');
  applyScriptFormatting(el.decisionText, lang);

  if (!state.lastDecision) {
    el.decisionCard.classList.add('state-idle');
    el.decisionText.textContent = `${lang.yes} / ${lang.no}`;
    el.decisionQuestionEcho.classList.add('hidden');
    updateButtonLabel();
    return;
  }

  const isYes = state.lastDecision === 'yes';
  el.decisionCard.classList.add(isYes ? 'state-yes' : 'state-no');
  if (animateReveal) {
    void el.decisionCard.offsetWidth;
    el.decisionCard.classList.add('just-revealed');
  }

  el.decisionText.textContent = isYes ? lang.yes : lang.no;

  if (state.lastQuestion) {
    el.decisionQuestionEcho.textContent = `“${state.lastQuestion}”`;
    el.decisionQuestionEcho.classList.remove('hidden');
  } else {
    el.decisionQuestionEcho.classList.add('hidden');
  }

  updateButtonLabel();
}

function runDecision() {
  if (state.isDeciding) return;
  state.isDeciding = true;

  const lang = getActiveLang();
  const question = el.questionInput.value.trim();
  const outcome = fairRandomYesOrNo();

  el.decisionCard.classList.remove('state-yes', 'state-no', 'just-revealed');
  el.decisionCard.classList.add('state-idle', 'is-deciding');
  el.decideBtn.disabled = true;
  el.decideBtn.classList.add('spinning');
  el.decisionText.textContent = '...';
  updateButtonLabel();

  stage.play(outcome, lang, (finalOutcome, usedMode) => {
    state.lastDecision = finalOutcome;
    state.lastQuestion = question;
    state.isDeciding = false;

    el.decisionCard.classList.remove('is-deciding');
    el.decideBtn.disabled = false;
    el.decideBtn.classList.remove('spinning');

    renderResultBanner(true);

    addToHistory({
      outcome: finalOutcome,
      question,
      langId: lang.id,
      mode: usedMode,
      time: new Date()
    });
  });
}

function addToHistory(entry) {
  state.history.unshift(entry);
  if (state.history.length > 10) {
    state.history.pop();
  }
  renderHistory();
}

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderHistory() {
  const hasItems = state.history.length > 0;
  el.historyEmpty.classList.toggle('hidden', hasItems);
  el.clearHistoryBtn.classList.toggle('hidden', !hasItems);

  if (!hasItems) {
    el.historyStats.innerHTML = '';
    el.historyList.innerHTML = '';
    return;
  }

  const yesCount = state.history.filter((item) => item.outcome === 'yes').length;
  const noCount = state.history.length - yesCount;
  el.historyStats.innerHTML = `
    <span class="stat-pill stat-yes">Yes: ${yesCount}</span>
    <span class="stat-pill stat-no">No: ${noCount}</span>
  `;

  el.historyList.innerHTML = '';
  state.history.forEach((item) => {
    const lang = getLang(item.langId);
    const isYes = item.outcome === 'yes';
    const modeObj = ANIMATION_MODES.find((m) => m.id === item.mode);

    const li = document.createElement('li');
    li.className = 'history-item';

    const left = document.createElement('div');
    left.className = 'history-left';

    const badge = document.createElement('span');
    badge.className = `history-badge ${isYes ? 'is-yes' : 'is-no'} ${lang.fontClass}`;
    badge.setAttribute('dir', lang.dir);
    badge.textContent = isYes ? lang.yes : lang.no;

    const detail = document.createElement('div');
    detail.className = 'history-detail';

    const qSpan = document.createElement('span');
    qSpan.className = 'history-q';
    qSpan.textContent = item.question || (isYes ? 'Yes' : 'No');

    const langSpan = document.createElement('span');
    langSpan.className = 'history-lang';
    const modeSuffix = modeObj ? ` · ${modeObj.icon}` : '';
    langSpan.textContent =
      (lang.id === 'en' ? lang.name : `${lang.name} (${isYes ? lang.yesRoman : lang.noRoman})`) +
      modeSuffix;

    detail.appendChild(qSpan);
    detail.appendChild(langSpan);
    left.appendChild(badge);
    left.appendChild(detail);

    const timeSpan = document.createElement('span');
    timeSpan.className = 'history-time';
    timeSpan.textContent = formatTime(item.time);

    li.appendChild(left);
    li.appendChild(timeSpan);
    el.historyList.appendChild(li);
  });
}

function selectLanguage(langId, notify = false) {
  if (!LANG_BY_ID.has(langId)) return;
  state.activeLangId = langId;
  hapticSelection();
  renderLanguageUI();
  renderLangGrid(el.langSearchInput.value);
  if (notify) {
    const lang = getLang(langId);
    showToast(`Display language: ${lang.name} (${lang.nativeName})`);
  }
}

async function setPrimaryLanguage(langId) {
  if (!LANG_BY_ID.has(langId)) return;
  state.primaryLangId = langId;
  state.activeLangId = langId;
  await setStoredValue(STORAGE_KEYS.PRIMARY_LANG, langId);
  hapticSelection();
  renderLanguageUI();
  renderLangGrid(el.langSearchInput.value);
  const lang = getLang(langId);
  const label = lang.id === 'en' ? lang.name : `${lang.name} (${lang.nativeName})`;
  showToast(`★ ${label} set as your primary language`);
}

function validateNickname(raw) {
  const value = (raw || '').trim();
  if (!value) {
    return { valid: false, value: '', message: '' };
  }
  if (/\p{N}/u.test(value)) {
    return { valid: false, value, message: 'Numbers are not allowed in your nickname.' };
  }
  if (!/^[\p{L}\s]+$/u.test(value)) {
    return { valid: false, value, message: 'Please use letters only (no numbers or symbols).' };
  }
  const letterCount = (value.match(/\p{L}/gu) || []).length;
  if (letterCount < 3) {
    return { valid: false, value, message: 'Nickname must contain at least 3 letters.' };
  }
  return { valid: true, value, message: '' };
}

function formatAcceptedDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  try {
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (_) {
    return date.toLocaleString();
  }
}

function renderLegalAcceptedInfo() {
  if (!state.legalAcceptedAt) {
    el.legalAcceptedInfo.classList.add('hidden');
    el.legalAcceptedInfo.textContent = '';
    return;
  }
  const formatted = formatAcceptedDateTime(state.legalAcceptedAt);
  el.legalAcceptedInfo.textContent = state.nickname
    ? `Accepted by ${state.nickname} on ${formatted}`
    : `Accepted on ${formatted}`;
  el.legalAcceptedInfo.classList.remove('hidden');
}

function updateOnboardingValidation(showEmptyError = false) {
  const result = validateNickname(el.nicknameInput.value);
  const msg = !result.value && showEmptyError ? 'Please enter a nickname (at least 3 letters).' : result.message;

  el.onboardingNextBtn.disabled = !result.valid;
  el.nicknameInput.classList.toggle('is-invalid', Boolean(msg));
  el.nicknameError.textContent = msg;
  el.nicknameError.classList.toggle('hidden', !msg);
  el.nicknameHint.classList.toggle('hidden', Boolean(msg));
  return result;
}

function showOnboarding() {
  el.onboardingModal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  el.nicknameInput.value = '';
  updateOnboardingValidation(false);
  setTimeout(() => el.nicknameInput.focus(), 60);
}

async function handleOnboardingSubmit(e) {
  e.preventDefault();
  const result = updateOnboardingValidation(true);
  if (!result.valid) {
    el.nicknameInput.focus();
    return;
  }

  const acceptedAt = new Date().toISOString();
  state.nickname = result.value;
  state.legalAcceptedAt = acceptedAt;

  await Promise.all([
    setStoredValue(STORAGE_KEYS.NICKNAME, state.nickname),
    setStoredValue(STORAGE_KEYS.LEGAL_ACCEPTED_AT, state.legalAcceptedAt)
  ]);

  hapticSelection();
  el.onboardingModal.classList.add('hidden');
  document.body.style.overflow = '';
  renderLegalAcceptedInfo();
  showToast(`Welcome, ${state.nickname}!`);
}

function openSettings() {
  el.settingsModal.classList.remove('hidden');
  el.langSearchInput.value = '';
  renderAnimationGrid();
  renderLangGrid('');
  renderHistory();
  renderLegalAcceptedInfo();
  document.body.style.overflow = 'hidden';
}

function closeSettings() {
  el.settingsModal.classList.add('hidden');
  document.body.style.overflow = '';
  el.openSettingsBtn.focus();
}

function renderLangGrid(query) {
  const q = (query || '').trim().toLowerCase();
  const filtered = LANGUAGES.filter((lang) => {
    if (!q) return true;
    return (
      lang.name.toLowerCase().includes(q) ||
      lang.nativeName.toLowerCase().includes(q) ||
      lang.script.toLowerCase().includes(q) ||
      lang.yes.toLowerCase().includes(q) ||
      lang.no.toLowerCase().includes(q) ||
      lang.yesRoman.toLowerCase().includes(q) ||
      lang.noRoman.toLowerCase().includes(q)
    );
  });

  el.langGrid.innerHTML = '';
  el.langEmptyState.classList.toggle('hidden', filtered.length > 0);

  const ordered = q
    ? filtered
    : [...filtered].sort((a, b) => {
        if (a.id === state.primaryLangId) return -1;
        if (b.id === state.primaryLangId) return 1;
        return a.name.localeCompare(b.name);
      });

  ordered.forEach((lang) => {
    const isActive = lang.id === state.activeLangId;
    const isPrimary = lang.id === state.primaryLangId;

    const card = document.createElement('div');
    card.className = `lang-card${isActive ? ' is-active' : ''}`;
    card.setAttribute('role', 'option');
    card.setAttribute('aria-selected', String(isActive));
    card.tabIndex = 0;

    const top = document.createElement('div');
    top.className = 'lang-card-top';

    const names = document.createElement('div');
    names.className = 'lang-card-names';

    const enName = document.createElement('span');
    enName.className = 'lang-card-en';
    enName.textContent = lang.name;

    const nativeName = document.createElement('span');
    nativeName.className = `lang-card-native ${lang.fontClass}`;
    nativeName.setAttribute('dir', lang.dir);
    nativeName.textContent = lang.nativeName;

    names.appendChild(enName);
    names.appendChild(nativeName);

    const starBtn = document.createElement('button');
    starBtn.type = 'button';
    starBtn.className = `lang-star-btn${isPrimary ? ' is-primary' : ''}`;
    starBtn.textContent = isPrimary ? '★ Primary' : '☆ Primary';
    starBtn.title = isPrimary
      ? `${lang.name} is your primary language`
      : `Set ${lang.name} as your primary language`;
    starBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setPrimaryLanguage(lang.id);
    });

    top.appendChild(names);
    top.appendChild(starBtn);

    const preview = document.createElement('div');
    preview.className = `lang-card-preview ${lang.fontClass}`;
    preview.setAttribute('dir', lang.dir);

    const yesEl = document.createElement('span');
    yesEl.className = 'lang-preview-yes';
    yesEl.textContent = lang.yes;

    const noEl = document.createElement('span');
    noEl.className = 'lang-preview-no';
    noEl.textContent = lang.no;

    preview.appendChild(yesEl);
    preview.appendChild(noEl);

    card.appendChild(top);
    card.appendChild(preview);

    const handleSelect = () => {
      selectLanguage(lang.id, true);
    };

    card.addEventListener('click', handleSelect);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleSelect();
      }
    });

    el.langGrid.appendChild(card);
  });
}

function bindEvents() {
  el.decideBtn.addEventListener('click', runDecision);
  el.visualStage.addEventListener('click', runDecision);

  el.openSettingsBtn.addEventListener('click', openSettings);
  el.closeSettingsBtn.addEventListener('click', closeSettings);
  el.settingsModal.addEventListener('click', (e) => {
    if (e.target === el.settingsModal) closeSettings();
  });

  el.quickLangSelect.addEventListener('change', (e) => {
    selectLanguage(e.target.value, true);
  });

  el.setPrimaryBtn.addEventListener('click', () => {
    setPrimaryLanguage(state.activeLangId);
  });

  el.resetPrimaryBtn.addEventListener('click', () => {
    selectLanguage(state.primaryLangId, true);
  });

  el.langSearchInput.addEventListener('input', (e) => {
    renderLangGrid(e.target.value);
  });

  el.questionInput.addEventListener('input', () => {
    el.clearQuestionBtn.classList.toggle('hidden', el.questionInput.value.length === 0);
  });

  el.clearQuestionBtn.addEventListener('click', () => {
    el.questionInput.value = '';
    el.clearQuestionBtn.classList.add('hidden');
    el.questionInput.focus();
  });

  el.clearHistoryBtn.addEventListener('click', () => {
    state.history = [];
    renderHistory();
    showToast('Decision history cleared');
  });

  el.soundToggleBtn.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    soundEngine.setEnabled(state.soundEnabled);
    el.soundToggleBtn.setAttribute('aria-checked', String(state.soundEnabled));
    setStoredValue(STORAGE_KEYS.SOUND, String(state.soundEnabled));
    if (state.soundEnabled) soundEngine.playWheelTick(0.6);
  });

  el.themeToggleBtn.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  el.nicknameInput.addEventListener('input', () => {
    updateOnboardingValidation(false);
  });

  el.onboardingForm.addEventListener('submit', handleOnboardingSubmit);

  document.addEventListener('keydown', (e) => {
    const onboardingOpen = !el.onboardingModal.classList.contains('hidden');
    if (onboardingOpen) return;

    const settingsOpen = !el.settingsModal.classList.contains('hidden');
    if (e.key === 'Escape' && settingsOpen) {
      e.preventDefault();
      closeSettings();
      return;
    }

    if (settingsOpen) return;

    const activeEl = document.activeElement;
    const tag = activeEl && activeEl.tagName;
    const inControl =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (tag === 'BUTTON' && activeEl !== el.decideBtn);
    if (!inControl && e.code === 'Space') {
      e.preventDefault();
      runDecision();
    }
  });
}

async function init() {
  const [savedPrimary, savedAnim, savedTheme, savedSound, savedNickname, savedLegalAcceptedAt] =
    await Promise.all([
      getStoredValue(STORAGE_KEYS.PRIMARY_LANG),
      getStoredValue(STORAGE_KEYS.ANIMATION_MODE),
      getStoredValue(STORAGE_KEYS.THEME),
      getStoredValue(STORAGE_KEYS.SOUND),
      getStoredValue(STORAGE_KEYS.NICKNAME),
      getStoredValue(STORAGE_KEYS.LEGAL_ACCEPTED_AT)
    ]);

  if (savedPrimary && LANG_BY_ID.has(savedPrimary)) {
    state.primaryLangId = savedPrimary;
    state.activeLangId = savedPrimary;
  }

  if (savedAnim && VALID_MODES.has(savedAnim)) {
    state.animationMode = savedAnim;
  }

  if (savedSound !== null) {
    state.soundEnabled = savedSound === 'true';
  }
  soundEngine.setEnabled(state.soundEnabled);

  if (savedNickname) {
    state.nickname = savedNickname;
  }
  if (savedLegalAcceptedAt) {
    state.legalAcceptedAt = savedLegalAcceptedAt;
  }

  let initialTheme = 'light';
  if (savedTheme === 'dark' || savedTheme === 'light') {
    initialTheme = savedTheme;
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    initialTheme = 'dark';
  }
  applyTheme(initialTheme);

  el.soundToggleBtn.setAttribute('aria-checked', String(state.soundEnabled));

  stage.setMode(state.animationMode, getActiveLang(), null);
  renderAnimationGrid();
  renderLanguageUI();
  renderHistory();
  renderLegalAcceptedInfo();
  bindEvents();

  if (!state.nickname || !state.legalAcceptedAt) {
    showOnboarding();
  }

  await hideSplashScreen();
}

init();
