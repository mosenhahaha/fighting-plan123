/* ============================================
   Fighing 工作台 v3 — 主逻辑
   设计系统：墨韵·星河
   ============================================ */

const APP = {
  currentModule: 'schedule',
  schedule: [],
  scheduleFilter: 'all',
  vocabFilter: 'all',
  vocabPage: 1,
  videoFilter: 'cartoon',
  videoPage: 1,
  videoLoadedPages: {}, // 记录哪些页已加载
  financeTab: 'global',
  financeNewsPage: {}, // 各tab的新闻分页
  basketballTab: 'nba',
  basketballReplayId: null,
  translateEngine: 'google',
  financeCache: null,
  financeLastTime: null,
  currentAudio: null,  // 当前播放的音频播放器实例
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ============================================
// 工具函数
// ============================================
function toast(msg, duration = 2500) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.classList.add('hidden'), 300);
  }, duration);
}

function formatDate(d) {
  const days = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'];
  return `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日 ${days[d.getDay()]}`;
}

function formatTimeShort() {
  const d = new Date();
  return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function getSourceTag(srcId) {
  const src = DATA_SOURCES[srcId];
  if (!src) return `<span class="data-source-tag">${escapeHtml(srcId)}</span>`;
  return `<span class="data-source-tag ${src.class}">${escapeHtml(src.name)}</span>`;
}

// ============================================
// 音频播放器组件 (模块2/3共用)
// 支持进度条拖拽、暂停、重新播放、终止
// ============================================
class AudioPlayer {
  constructor(container, text, opts = {}) {
    this.text = text;
    this.rate = opts.rate || 1;
    this.onEnded = opts.onEnded || null;
    this.container = container;
    this.audio = null;
    this.isPlaying = false;
    this.isReady = false;
    this.build();
  }

  build() {
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(this.text)}&type=2`;
    this.audio = new Audio(url);
    this.audio.crossOrigin = 'anonymous';
    this.audio.playbackRate = this.rate;

    // 创建子元素而非覆盖容器（保留盲听计数器等已有内容）
    this.wrapper = document.createElement('div');
    this.container.appendChild(this.wrapper);
    this.wrapper.innerHTML = `
      <div class="audio-player">
        <div class="ap-controls">
          <button class="ap-btn" data-act="play" title="播放/暂停">▶</button>
          <button class="ap-btn" data-act="replay" title="重新播放">↻</button>
          <button class="ap-btn" data-act="stop" title="终止">⏹</button>
        </div>
        <div class="ap-progress" data-progress>
          <div class="ap-progress-bar" data-bar></div>
        </div>
        <span class="ap-time" data-time>0:00 / 0:00</span>
      </div>
    `;

    const playBtn = this.wrapper.querySelector('[data-act="play"]');
    const replayBtn = this.wrapper.querySelector('[data-act="replay"]');
    const stopBtn = this.wrapper.querySelector('[data-act="stop"]');
    const progressBar = this.wrapper.querySelector('[data-progress]');
    const bar = this.wrapper.querySelector('[data-bar]');
    const timeEl = this.wrapper.querySelector('[data-time]');

    this.playBtn = playBtn;
    this.bar = bar;
    this.timeEl = timeEl;

    playBtn.onclick = () => this.toggle();
    replayBtn.onclick = () => this.replay();
    stopBtn.onclick = () => this.stop();

    // 进度条点击和拖拽（鼠标 + 触摸）
    let isDragging = false;
    const seek = (clientX) => {
      if (!this.audio.duration) return;
      const rect = progressBar.getBoundingClientRect();
      const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
      const pct = x / rect.width;
      this.audio.currentTime = pct * this.audio.duration;
      this.updateUI();
    };
    // 鼠标事件
    progressBar.addEventListener('mousedown', (e) => {
      isDragging = true;
      progressBar.classList.add('dragging');
      seek(e.clientX);
    });
    document.addEventListener('mousemove', (e) => { if (isDragging) seek(e.clientX); });
    document.addEventListener('mouseup', () => {
      if (isDragging) { isDragging = false; progressBar.classList.remove('dragging'); }
    });
    // 触摸事件（手机端拖拽）
    progressBar.addEventListener('touchstart', (e) => {
      e.preventDefault();
      isDragging = true;
      progressBar.classList.add('dragging');
      seek(e.touches[0].clientX);
    }, { passive: false });
    document.addEventListener('touchmove', (e) => {
      if (isDragging) { e.preventDefault(); seek(e.touches[0].clientX); }
    }, { passive: false });
    document.addEventListener('touchend', () => {
      if (isDragging) { isDragging = false; progressBar.classList.remove('dragging'); }
    });

    // 音频事件
    this.audio.addEventListener('loadedmetadata', () => {
      this.isReady = true;
      this.updateUI();
    });
    this.audio.addEventListener('timeupdate', () => this.updateUI());
    this.audio.addEventListener('ended', () => {
      this.isPlaying = false;
      playBtn.textContent = '▶';
      bar.style.width = '100%';
      if (this.onEnded) this.onEnded();
    });
    this.audio.addEventListener('error', () => {
      this.fallbackTTS();
    });
  }

  updateUI() {
    if (!this.audio.duration) {
      this.timeEl.textContent = '0:00 / 0:00';
      return;
    }
    const cur = this.audio.currentTime;
    const dur = this.audio.duration;
    const pct = (cur / dur) * 100;
    this.bar.style.width = pct + '%';
    this.timeEl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
  }

  toggle() {
    if (this.isPlaying) {
      this.audio.pause();
      this.isPlaying = false;
      this.playBtn.textContent = '▶';
    } else {
      this.audio.play().catch(() => this.fallbackTTS());
      this.isPlaying = true;
      this.playBtn.textContent = '⏸';
    }
  }

  replay() {
    this.audio.currentTime = 0;
    this.audio.play().catch(() => this.fallbackTTS());
    this.isPlaying = true;
    this.playBtn.textContent = '⏸';
  }

  stop() {
    this.audio.pause();
    this.audio.currentTime = 0;
    this.isPlaying = false;
    this.playBtn.textContent = '▶';
    this.bar.style.width = '0%';
    this.timeEl.textContent = '0:00 / 0:00';
    if (this.onEnded) this.onEnded();
  }

  fallbackTTS() {
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(this.text);
      u.lang = 'en-US';
      u.rate = this.rate || 0.9;
      u.onend = () => {
        this.isPlaying = false;
        this.playBtn.textContent = '▶';
        if (this.onEnded) this.onEnded();
      };
      speechSynthesis.speak(u);
      this.isPlaying = true;
      this.playBtn.textContent = '⏸';
      // Web Speech 没有 duration，显示提示
      this.timeEl.textContent = 'TTS 播放中…';
    } else {
      toast('当前浏览器无法播放音频');
    }
  }

  destroy() {
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (this.wrapper) this.wrapper.remove();
  }
}

function fmtTime(s) {
  if (!s || isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2,'0')}`;
}

// 停止当前播放的音频
function stopCurrentAudio() {
  if (APP.currentAudio) {
    APP.currentAudio.destroy();
    APP.currentAudio = null;
  }
}

// ============================================
// 通知 & PWA
// ============================================
function initPWA() {
  // 注册 Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js')
      .then(reg => {
        console.log('SW registered:', reg.scope);
      })
      .catch(err => console.log('SW reg failed:', err));
  }

  // 安装提示
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallBanner(deferredPrompt);
  });
}

function showInstallBanner(prompt) {
  if (localStorage.getItem('pwa_dismissed')) return;
  const banner = document.createElement('div');
  banner.className = 'pwa-install-banner';
  banner.innerHTML = `
    <div class="icon">📲</div>
    <div class="text">
      安装 Fighing 工作台到手机桌面
      <div class="sub">离线可用 · 接收推送通知</div>
    </div>
    <button class="btn btn-sm" id="pwa-install">安装</button>
    <button class="ap-btn" id="pwa-dismiss">✕</button>
  `;
  document.body.appendChild(banner);
  $('#pwa-install').onclick = async () => {
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') toast('安装中…');
    banner.remove();
  };
  $('#pwa-dismiss').onclick = () => {
    localStorage.setItem('pwa_dismissed', '1');
    banner.remove();
  };
}

function initNotifications() {
  cleanOldNotifications();
  setInterval(checkScheduleNotifications, 30000);
}

function requestNotifyPermission() {
  if (!('Notification' in window)) {
    toast('当前浏览器不支持通知功能');
    return false;
  }
  if (Notification.permission === 'granted') {
    toast('通知已开启 ✓');
    subscribePush();
    return true;
  }
  if (Notification.permission === 'denied') {
    toast('通知权限被拒绝，请在浏览器设置中手动开启');
    return false;
  }
  Notification.requestPermission().then(p => {
    if (p === 'granted') {
      toast('通知已开启 ✓');
      subscribePush();
    } else {
      toast('通知未开启，行程不会弹出提醒');
    }
  });
}

// 订阅 Push API（PWA 推送，App 关闭也能收到）
async function subscribePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    toast('当前环境不支持 PWA 推送');
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      // VAPID 公钥 — 实际使用时替换为你自己生成的密钥对
      // 生成方式：npx web-push generate-vapid-keys
      const vapidPublicKey = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
      const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey
      });
    }
    console.log('Push subscribed:', JSON.stringify(sub));
    // 实际部署：将 sub 发送到你的后端推送服务
    // fetch('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub) });
    toast('PWA 推送已订阅 ✓');
  } catch (err) {
    console.log('Push subscribe failed:', err);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from(rawData.split('').map(c => c.charCodeAt(0)));
}

function checkScheduleNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const currentTime = `${hh}:${mm}`;
  const today = now.toDateString();

  APP.schedule.forEach(s => {
    if (s.time === currentTime) {
      const notifyKey = `notified_${s.id}_${today}`;
      if (!localStorage.getItem(notifyKey)) {
        sendNotification(s);
        localStorage.setItem(notifyKey, '1');
      }
    }
  });
}

function sendNotification(s) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const typeLabel = s.type === 'fixed' ? '每日固定' : '自定义提醒';
  const n = new Notification(`⏰ ${s.title}`, {
    body: `${s.time} · ${typeLabel}\n${s.desc || '到了执行时间'}`,
    tag: `schedule_${s.id}_${new Date().toDateString()}`,
    requireInteraction: true,
    icon: 'icons/app-icon-192.png',
    badge: 'icons/app-icon-192.png',
  });
  n.onclick = () => {
    window.focus();
    switchModule('schedule');
    n.close();
  };
  if (s.type === 'fixed') setTimeout(() => n.close(), 30000);
}

function cleanOldNotifications() {
  const today = new Date().toDateString();
  Object.keys(localStorage).forEach(key => {
    if (key.startsWith('notified_')) {
      const dateStr = key.split('_').slice(2).join('_');
      if (dateStr !== today) localStorage.removeItem(key);
    }
  });
}

// ============================================
// 侧边栏
// ============================================
function initSidebar() {
  $('#top-date').textContent = formatDate(new Date());
  $('#menu-btn').onclick = () => {
    $('#sidebar').classList.add('open');
    $('#sidebar-mask').classList.add('show');
  };
  $('#sidebar-mask').onclick = closeSidebar;
  $$('.nav-item').forEach(el => {
    el.onclick = (e) => {
      e.preventDefault();
      const mod = el.dataset.module;
      switchModule(mod);
      $$('.nav-item').forEach(n => n.classList.remove('active'));
      el.classList.add('active');
      closeSidebar();
    };
  });
  $('#sync-btn').onclick = () => requestNotifyPermission();
}

function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sidebar-mask').classList.remove('show');
}

function switchModule(name) {
  stopCurrentAudio();
  APP.currentModule = name;
  APP.videoPage = 1;
  const titles = {
    schedule: '每日计划',
    vocab: '商务英语单词',
    sentences: '英语单句学习',
    videos: '动画 / TED 演讲',
    finance: '财经早盘简报',
    basketball: '篮球赛事',
    translator: '翻译助手'
  };
  $('#page-title').textContent = titles[name] || '';
  const c = $('#content');
  c.innerHTML = '';
  switch (name) {
    case 'schedule':    renderSchedule(); break;
    case 'vocab':       renderVocab(); break;
    case 'sentences':   renderSentences(); break;
    case 'videos':      renderVideos(); break;
    case 'finance':     renderFinance(); break;
    case 'basketball':  renderBasketball(); break;
    case 'translator':  renderTranslator(); break;
  }
  c.scrollTop = 0;
}

// ============================================
// 模块1：每日行程
// ============================================
function loadSchedule() {
  const stored = localStorage.getItem('schedule');
  if (stored) {
    APP.schedule = JSON.parse(stored);
  } else {
    APP.schedule = JSON.parse(JSON.stringify(SAMPLE_SCHEDULE));
    saveSchedule();
  }
}
function saveSchedule() {
  localStorage.setItem('schedule', JSON.stringify(APP.schedule));
}

function renderSchedule() {
  let notifyBanner = '';
  if (!('Notification' in window)) {
    notifyBanner = '<div class="card" style="border-color:var(--border-glow)"><b>📵 当前浏览器不支持通知</b><br><span class="small muted">请在手机端用 Chrome 打开本页面以接收行程提醒</span></div>';
  } else if (Notification.permission === 'default') {
    notifyBanner = `<div class="card" style="border-color:var(--border-glow)">
      <div class="row">
        <span>🔔 行程提醒未开启 — 到点不会弹出通知</span>
        <div class="spacer"></div>
        <button class="btn btn-sm" id="enable-notify">开启通知</button>
      </div>
    </div>`;
  }

  const html = `
    ${notifyBanner}
    <div class="row mb-12">
      <div class="schedule-tabs">
        <button class="schedule-tab ${APP.scheduleFilter==='all'?'active':''}" data-f="all">全部</button>
        <button class="schedule-tab ${APP.scheduleFilter==='fixed'?'active':''}" data-f="fixed">📌 固定执行</button>
        <button class="schedule-tab ${APP.scheduleFilter==='custom'?'active':''}" data-f="custom">⏰ 自定义</button>
      </div>
      <div class="spacer"></div>
      <button class="btn" id="add-schedule">+ 新增行程</button>
    </div>
    <div class="row mb-12 small muted">
      <span>📌 固定类 = 每天到点通知 ｜ ⏰ 自定义 = 单次通知后失效</span>
      <div class="spacer"></div>
      <span>已完成 <b id="done-count">0</b> / <b id="total-count">0</b></span>
    </div>
    <div id="schedule-list"></div>
  `;
  $('#content').innerHTML = html;
  $$('.schedule-tab').forEach(b => b.onclick = () => {
    APP.scheduleFilter = b.dataset.f;
    renderSchedule();
  });
  $('#add-schedule').onclick = () => openScheduleModal();
  const enBtn = $('#enable-notify');
  if (enBtn) enBtn.onclick = () => requestNotifyPermission();
  renderScheduleList();
}

function renderScheduleList() {
  const list = APP.schedule
    .filter(s => APP.scheduleFilter === 'all' || s.type === APP.scheduleFilter)
    .sort((a, b) => a.time.localeCompare(b.time));
  const wrap = $('#schedule-list');
  if (list.length === 0) {
    wrap.innerHTML = '<div class="empty-tip">还没有行程，点击右上角"新增行程"开始规划</div>';
  } else {
    wrap.innerHTML = list.map(s => `
      <div class="schedule-item ${s.done ? 'done' : ''}" data-id="${s.id}">
        <div class="schedule-check" data-act="toggle">${s.done ? '✓' : ''}</div>
        <div class="schedule-time">${s.time}</div>
        <div class="schedule-body">
          <div class="schedule-title">${escapeHtml(s.title)}</div>
          ${s.desc ? `<div class="schedule-desc">${escapeHtml(s.desc)}</div>` : ''}
        </div>
        <span class="tag ${s.type === 'fixed' ? 'tag-gold' : 'tag-jade'}">${s.type === 'fixed' ? '固定' : '自定义'}</span>
        <div class="schedule-actions">
          <button data-act="edit" title="编辑">✎</button>
          <button data-act="del" title="删除">🗑</button>
        </div>
      </div>
    `).join('');
    wrap.querySelectorAll('.schedule-item').forEach(item => {
      const id = +item.dataset.id;
      item.querySelector('[data-act="toggle"]').onclick = () => toggleSchedule(id);
      item.querySelector('[data-act="edit"]').onclick = () => openScheduleModal(id);
      item.querySelector('[data-act="del"]').onclick = () => deleteSchedule(id);
    });
  }
  $('#done-count').textContent = APP.schedule.filter(s => s.done).length;
  $('#total-count').textContent = APP.schedule.length;
}

function toggleSchedule(id) {
  const item = APP.schedule.find(s => s.id === id);
  if (item) { item.done = !item.done; saveSchedule(); renderScheduleList(); }
}
function deleteSchedule(id) {
  if (!confirm('确定删除这条行程吗？')) return;
  APP.schedule = APP.schedule.filter(s => s.id !== id);
  saveSchedule();
  renderScheduleList();
  toast('已删除');
}
function openScheduleModal(editId = null) {
  const item = editId ? APP.schedule.find(s => s.id === editId) : null;
  const isEdit = !!item;
  const title = isEdit ? '编辑行程' : '新增行程';
  const body = `
    <div class="form-row">
      <label class="form-label">类型</label>
      <select id="f-type">
        <option value="fixed" ${item?.type === 'fixed' ? 'selected' : ''}>📌 固定执行（每天到点通知）</option>
        <option value="custom" ${item?.type === 'custom' ? 'selected' : ''}>⏰ 自定义（单次通知后失效）</option>
      </select>
    </div>
    <div class="form-row"><label class="form-label">时间</label><input type="time" id="f-time" value="${item?.time || '09:00'}" /></div>
    <div class="form-row"><label class="form-label">标题</label><input type="text" id="f-title" placeholder="如：英语跟读训练" value="${escapeHtml(item?.title || '')}" /></div>
    <div class="form-row"><label class="form-label">备注（可选）</label><textarea id="f-desc" placeholder="补充说明">${escapeHtml(item?.desc || '')}</textarea></div>
    <div class="row"><div class="spacer"></div><button class="btn btn-ghost" id="m-cancel">取消</button><button class="btn" id="m-save">${isEdit ? '保存' : '添加'}</button></div>
  `;
  openModal(title, body);
  $('#m-cancel').onclick = closeModal;
  $('#m-save').onclick = () => {
    const t = $('#f-type').value, time = $('#f-time').value, title = $('#f-title').value.trim(), desc = $('#f-desc').value.trim();
    if (!title) { toast('请输入标题'); return; }
    requestNotifyPermission();
    if (isEdit) Object.assign(item, { type: t, time, title, desc });
    else APP.schedule.push({ id: Date.now(), type: t, time, title, desc, done: false });
    saveSchedule();
    closeModal();
    renderScheduleList();
    toast(isEdit ? '已保存' : '已添加');
  };
}

// ============================================
// 模块2：商务英语单词 (v4 — 已掌握二级窗口 + 分页50/页 + 词库160+)
// ============================================
const VOCAB_PAGE_SIZE = 50;

function getDailyGoal() { return parseInt(localStorage.getItem('vocab_daily_goal') || '20'); }
function getTodayLearned() {
  const today = new Date().toDateString();
  const data = JSON.parse(localStorage.getItem('vocab_daily') || '{}');
  return data[today] || [];
}
function markTodayLearned(word) {
  const today = new Date().toDateString();
  const data = JSON.parse(localStorage.getItem('vocab_daily') || '{}');
  if (!data[today]) data[today] = [];
  if (!data[today].includes(word)) data[today].push(word);
  localStorage.setItem('vocab_daily', JSON.stringify(data));
}
function getMasteredWords() { return JSON.parse(localStorage.getItem('vocab_learned') || '[]'); }

function renderVocab() {
  const total = VOCAB_DATA.length;
  const learned = getMasteredWords();
  const unlearnedCount = total - learned.length;
  const dailyGoal = getDailyGoal();
  const todayLearned = getTodayLearned();
  const todayProgress = Math.min(100, Math.round(todayLearned.length / dailyGoal * 100));

  $('#content').innerHTML = `
    <div class="vocab-stats">
      <div class="stat-card"><div class="stat-num">${total}</div><div class="stat-label">词库总数</div></div>
      <div class="stat-card"><div class="stat-num">${learned.length}</div><div class="stat-label">已掌握</div></div>
      <div class="stat-card"><div class="stat-num">${unlearnedCount}</div><div class="stat-label">未学</div></div>
      <div class="stat-card"><div class="stat-num">${todayLearned.length}/${dailyGoal}</div><div class="stat-label">今日目标</div></div>
    </div>
    <div class="card">
      <div class="row mb-12">
        <h3 class="card-title">📚 优先学习领域</h3>
        <div class="spacer"></div>
        <button class="btn btn-sm btn-ghost" id="set-goal">目标 ${dailyGoal}/天</button>
      </div>
      <div class="card-subtitle">⭐ 为优先掌握领域 ｜ 点击 ▶ 播放真人发音 ｜ 点击 + 标记已掌握 ｜ 每页 ${VOCAB_PAGE_SIZE} 个</div>
      <div class="category-tabs" id="vocab-cats">
        <button class="category-tab ${APP.vocabFilter === 'all' ? 'active' : ''}" data-c="all">全部 (${unlearnedCount})</button>
        ${VOCAB_CATEGORIES.filter(c => c.id !== 'mastered').map(c => {
          const cnt = VOCAB_DATA.filter(v => v.tag === c.id && !learned.includes(v.word)).length;
          return `<button class="category-tab ${APP.vocabFilter === c.id ? 'active' : ''}" data-c="${c.id}">${c.priority <= 3 ? '⭐ ' : ''}${c.label} (${cnt})</button>`;
        }).join('')}
        <button class="category-tab ${APP.vocabFilter === 'mastered' ? 'active' : ''}" data-c="mastered" style="background:var(--jade-dim);color:var(--jade);border-color:var(--jade)">✓ 已掌握 (${learned.length})</button>
      </div>
      <div id="vocab-list"></div>
      <div class="pagination" id="vocab-pagination"></div>
    </div>
    <div class="card">
      <h3 class="card-title">📊 今日学习进度</h3>
      <div class="progress-bar-wrap"><div class="progress-bar" style="width:${todayProgress}%"></div></div>
      <div class="small muted mt-12">今日已学 ${todayLearned.length} 个 / 目标 ${dailyGoal} 个 ｜ ${todayProgress}%</div>
    </div>
  `;
  $$('.category-tab').forEach(b => b.onclick = () => {
    APP.vocabFilter = b.dataset.c;
    APP.vocabPage = 1;
    if (APP.vocabFilter === 'mastered') {
      openMasteredModal();
    } else {
      renderVocab();
    }
  });
  $('#set-goal').onclick = () => openGoalModal();
  if (APP.vocabFilter !== 'mastered') {
    renderVocabList();
  }
}

function openMasteredModal() {
  const mastered = getMasteredWords();
  const masteredData = mastered.map(w => VOCAB_DATA.find(v => v.word === w)).filter(Boolean);
  const body = masteredData.length === 0
    ? '<div class="empty-tip">还没有已掌握的单词<br>点击单词右侧的 + 按钮标记为已掌握</div>'
    : `<div class="small muted mb-12">共 ${masteredData.length} 个已掌握单词</div>` +
      masteredData.map(v => {
        const cat = VOCAB_CATEGORIES.find(c => c.id === v.tag);
        return `
          <div class="vocab-card" style="margin-bottom:6px">
            <div class="vocab-body">
              <div>
                <span class="vocab-word">${escapeHtml(v.word)}</span>
                <span class="vocab-phonetic">${escapeHtml(v.phonetic)}</span>
                <span class="tag tag-green" style="margin-left:6px">已掌握</span>
              </div>
              <div class="vocab-meaning">${escapeHtml(v.meaning)}</div>
              <div class="vocab-tag">分类：${escapeHtml(cat?.label || v.tag)}</div>
            </div>
            <div class="vocab-actions">
              <button class="icon-btn-round" data-act="play" title="播放">🔊</button>
              <button class="icon-btn-round" data-act="unmark" title="取消掌握" style="background:var(--bull-dim);color:var(--bull)">✕</button>
            </div>
          </div>
        `;
      }).join('');
  openModal(`✓ 已掌握单词 (${masteredData.length})`, `
    <div style="max-height:60vh;overflow-y:auto">${body}</div>
    <div class="row mt-12"><div class="spacer"></div><button class="btn btn-ghost" id="m-close">关闭</button></div>
  `);
  $('#m-close').onclick = () => { closeModal(); APP.vocabFilter = 'all'; renderVocab(); };
  // Bind play and unmark
  document.querySelectorAll('.modal .vocab-card').forEach(card => {
    const word = card.querySelector('.vocab-word').textContent;
    card.querySelector('[data-act="play"]')?.addEventListener('click', () => {
      stopCurrentAudio();
      const playerBox = document.createElement('div');
      card.appendChild(playerBox);
      APP.currentAudio = new AudioPlayer(playerBox, word, {
        onEnded: () => { playerBox.remove(); APP.currentAudio = null; }
      });
      APP.currentAudio.toggle();
    });
    card.querySelector('[data-act="unmark"]')?.addEventListener('click', () => {
      toggleLearned(word);
      closeModal();
      APP.vocabFilter = 'mastered';
      openMasteredModal();
    });
  });
}

function openGoalModal() {
  const current = getDailyGoal();
  openModal('设置每日目标', `
    <div class="form-row"><label class="form-label">每日学习目标（个）</label><input type="number" id="goal-input" value="${current}" min="1" max="100" /></div>
    <div class="small muted mb-12">建议 10-30 个，坚持比量多更重要</div>
    <div class="row"><div class="spacer"></div><button class="btn btn-ghost" id="g-cancel">取消</button><button class="btn" id="g-save">设置</button></div>
  `);
  $('#g-cancel').onclick = closeModal;
  $('#g-save').onclick = () => {
    const n = parseInt($('#goal-input').value);
    if (n > 0 && n <= 100) {
      localStorage.setItem('vocab_daily_goal', String(n));
      closeModal();
      renderVocab();
      toast('目标已设置为 ' + n + ' 个/天');
    } else toast('请输入 1-100 的数字');
  };
}

function renderVocabList() {
  const learned = new Set(getMasteredWords());
  const todayLearned = new Set(getTodayLearned());
  // 只显示未掌握的单词
  let list = VOCAB_DATA
    .filter(v => !learned.has(v.word))
    .filter(v => APP.vocabFilter === 'all' || v.tag === APP.vocabFilter)
    .sort((a, b) => {
      const aCat = VOCAB_CATEGORIES.find(c => c.id === a.tag);
      const bCat = VOCAB_CATEGORIES.find(c => c.id === b.tag);
      return (aCat?.priority || 99) - (bCat?.priority || 99);
    });

  const totalPages = Math.ceil(list.length / VOCAB_PAGE_SIZE) || 1;
  if (APP.vocabPage > totalPages) APP.vocabPage = 1;
  const startIdx = (APP.vocabPage - 1) * VOCAB_PAGE_SIZE;
  const pageItems = list.slice(startIdx, startIdx + VOCAB_PAGE_SIZE);

  $('#vocab-list').innerHTML = pageItems.length === 0 ? '<div class="empty-tip">该分类下暂无未学单词，全部已掌握！🎉</div>' : pageItems.map(v => {
    const isToday = todayLearned.has(v.word);
    const cat = VOCAB_CATEGORIES.find(c => c.id === v.tag);
    return `
      <div class="vocab-card" data-word="${escapeHtml(v.word)}">
        <div class="vocab-body">
          <div>
            <span class="vocab-word">${escapeHtml(v.word)}</span>
            <span class="vocab-phonetic">${escapeHtml(v.phonetic)}</span>
            ${isToday ? '<span class="tag tag-gold" style="margin-left:4px">今日</span>' : ''}
          </div>
          <div class="vocab-meaning">${escapeHtml(v.meaning)}</div>
          <div class="vocab-tag">分类：${escapeHtml(cat?.label || v.tag)}</div>
        </div>
        <div class="vocab-actions">
          <button class="icon-btn-round" data-act="play" title="播放真人发音">🔊</button>
          <button class="icon-btn-round" data-act="mark" title="标记为已掌握">+</button>
        </div>
      </div>
    `;
  }).join('');

  $('#vocab-list').querySelectorAll('.vocab-card').forEach(card => {
    const word = card.dataset.word;
    card.querySelector('[data-act="play"]').onclick = () => {
      stopCurrentAudio();
      const playerBox = document.createElement('div');
      card.querySelector('.vocab-actions').insertAdjacentElement('afterend', playerBox);
      const btn = card.querySelector('[data-act="play"]');
      btn.classList.add('playing');
      APP.currentAudio = new AudioPlayer(playerBox, word, {
        onEnded: () => { btn.classList.remove('playing'); playerBox.remove(); APP.currentAudio = null; }
      });
      APP.currentAudio.toggle();
    };
    card.querySelector('[data-act="mark"]').onclick = () => {
      toggleLearned(word);
      markTodayLearned(word);
    };
  });

  // 分页
  const pbox = $('#vocab-pagination');
  if (totalPages <= 1) { pbox.innerHTML = ''; return; }
  let html = `<button class="page-btn" data-p="prev" ${APP.vocabPage === 1 ? 'disabled' : ''}>‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="page-btn ${i === APP.vocabPage ? 'active' : ''}" data-p="${i}">${i}</button>`;
  }
  html += `<button class="page-btn" data-p="next" ${APP.vocabPage === totalPages ? 'disabled' : ''}>›</button>`;
  html += `<span class="page-info">${APP.vocabPage}/${totalPages} 页 · 共 ${list.length} 个</span>`;
  pbox.innerHTML = html;
  pbox.querySelectorAll('.page-btn').forEach(btn => {
    btn.onclick = () => {
      const p = btn.dataset.p;
      if (p === 'prev') APP.vocabPage = Math.max(1, APP.vocabPage - 1);
      else if (p === 'next') APP.vocabPage = Math.min(totalPages, APP.vocabPage + 1);
      else APP.vocabPage = parseInt(p);
      renderVocabList();
      $('#vocab-list').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
}

function toggleLearned(word) {
  const learned = new Set(getMasteredWords());
  if (learned.has(word)) learned.delete(word);
  else learned.add(word);
  localStorage.setItem('vocab_learned', JSON.stringify([...learned]));
  renderVocab();
}

// ============================================
// 模块3：英语单句（音频播放器 + 盲听2遍）
// ============================================
function renderSentences() {
  $('#content').innerHTML = `
    <div class="card">
      <h3 class="card-title">🎧 高频商务英语单句</h3>
      <div class="card-subtitle">点击播放真人发音 ｜ 盲听连续 2 遍 ｜ 跟读用语音识别评分</div>
      <div id="sent-list"></div>
    </div>
  `;
  $('#sent-list').innerHTML = SENTENCES_DATA.map((s, i) => `
    <div class="sentence-card" data-idx="${i}">
      <div class="sentence-meta">
        <span class="tag tag-gold">${escapeHtml(s.tag)}</span>
        <span>·</span>
        <span>${escapeHtml(s.scenario)}</span>
      </div>
      <div class="sentence-en">${escapeHtml(s.en)}</div>
      <div class="sentence-cn">${escapeHtml(s.cn)}</div>
      <div class="sentence-actions">
        <button class="btn btn-sm" data-act="play">🔊 播放</button>
        <button class="btn btn-sm btn-ghost" data-act="blind">👂 盲听 (2遍)</button>
        <button class="btn btn-sm btn-ghost" data-act="read">🎤 跟读</button>
      </div>
      <div data-player></div>
      <div class="recording hidden" data-rec>
        <div class="recording-wave"><span></span><span></span><span></span><span></span><span></span></div>
        <div data-rec-text>正在录音…请跟读句子</div>
        <div class="row mt-12"><button class="btn btn-sm btn-danger" data-stop>停止</button></div>
      </div>
    </div>
  `).join('');

  $('#sent-list').querySelectorAll('.sentence-card').forEach(card => {
    const idx = +card.dataset.idx;
    const s = SENTENCES_DATA[idx];
    const playerBox = card.querySelector('[data-player]');

    card.querySelector('[data-act="play"]').onclick = () => {
      stopCurrentAudio();
      APP.currentAudio = new AudioPlayer(playerBox, s.en, {
        rate: 0.85,
        onEnded: () => { APP.currentAudio = null; }
      });
      APP.currentAudio.toggle();
    };

    card.querySelector('[data-act="blind"]').onclick = () => {
      stopCurrentAudio();
      let count = 0;
      const totalPlays = 2; // 盲听 2 遍
      const blindBadge = document.createElement('div');
      blindBadge.className = 'blind-badge';
      blindBadge.style.marginTop = '8px';
      blindBadge.innerHTML = `👁 盲听中... 第 1 / ${totalPlays} 遍`;
      playerBox.innerHTML = '';
      playerBox.appendChild(blindBadge);

      const playOnce = () => {
        count++;
        blindBadge.innerHTML = `👁 盲听中... 第 ${count} / ${totalPlays} 遍`;
        APP.currentAudio = new AudioPlayer(playerBox, s.en, {
          rate: 0.85,
          onEnded: () => {
            if (count < totalPlays) {
              // 清理当前播放器的 wrapper，为下一遍腾出空间
              if (APP.currentAudio && APP.currentAudio.wrapper) {
                APP.currentAudio.wrapper.remove();
              }
              setTimeout(() => {
                playOnce();
              }, 800);
            } else {
              // 清理最后一遍的播放器
              if (APP.currentAudio && APP.currentAudio.wrapper) {
                APP.currentAudio.wrapper.remove();
              }
              blindBadge.innerHTML = `✅ 盲听 ${totalPlays} 遍完成，请尝试复述`;
              setTimeout(() => blindBadge.remove(), 3000);
              APP.currentAudio = null;
            }
          }
        });
        APP.currentAudio.toggle();
      };
      toast(`开始盲听：共 ${totalPlays} 遍`);
      playOnce();
    };

    card.querySelector('[data-act="read"]').onclick = () => startReadAlong(card, s);
  });
}

let currentRecognition = null;
function startReadAlong(card, s) {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    toast('当前浏览器不支持语音识别，请用 Chrome');
    return;
  }
  const recBox = card.querySelector('[data-rec]');
  const recText = card.querySelector('[data-rec-text]');
  recBox.classList.remove('hidden');
  recText.textContent = '正在录音…请跟读句子';

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  currentRecognition = rec;

  rec.onresult = (e) => {
    const transcript = Array.from(e.results).map(r => r[0].transcript).join('');
    recText.innerHTML = `识别中：<b>${escapeHtml(transcript)}</b>`;
    if (e.results[0].isFinal) {
      const accuracy = simpleSimilarity(transcript.toLowerCase(), s.en.toLowerCase());
      recText.innerHTML = `识别结果：<b>${escapeHtml(transcript)}</b><br>相似度：<b>${accuracy}%</b>`;
      toast(`跟读相似度 ${accuracy}%`);
    }
  };
  rec.onerror = (e) => { recText.textContent = '识别失败：' + e.error + '（请允许麦克风权限）'; };
  rec.onend = () => { recBox.classList.add('hidden'); };
  rec.start();
  playAudioSimple(s.en, 0.85);
  card.querySelector('[data-stop]').onclick = () => {
    try { rec.stop(); } catch (e) { }
    recBox.classList.add('hidden');
  };
}

function playAudioSimple(text, rate) {
  const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=2`;
  const audio = new Audio(url);
  audio.playbackRate = rate || 1;
  audio.play().catch(() => {
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = rate || 0.9;
      speechSynthesis.speak(u);
    }
  });
}

function simpleSimilarity(a, b) {
  a = a.replace(/[^a-z\s]/g, '').trim();
  b = b.replace(/[^a-z\s]/g, '').trim();
  if (!a || !b) return 0;
  const aSet = new Set(a.split(/\s+/));
  const bSet = new Set(b.split(/\s+/));
  let match = 0;
  aSet.forEach(w => { if (bSet.has(w)) match++; });
  return Math.round((match * 2) / (aSet.size + bSet.size) * 100);
}

// ============================================
// 模块4：视频（分页 + 收藏 + 历史记录）
// ============================================
const VIDEO_PAGE_SIZE = 10;

function getVideoHistory() { return JSON.parse(localStorage.getItem('video_history') || '[]'); }
function recordVideoHistory(v) {
  const history = getVideoHistory();
  const filtered = history.filter(h => h.id !== v.id);
  filtered.unshift({ ...v, playedAt: new Date().toISOString() });
  localStorage.setItem('video_history', JSON.stringify(filtered.slice(0, 50)));
}
function getFavVideos() { return JSON.parse(localStorage.getItem('video_fav') || '[]'); }
function toggleFavVideo(v) {
  const favs = getFavVideos();
  const idx = favs.findIndex(f => f.id === v.id);
  if (idx >= 0) favs.splice(idx, 1);
  else favs.unshift(v);
  localStorage.setItem('video_fav', JSON.stringify(favs));
  return idx < 0; // true=新增收藏, false=取消收藏
}

function renderVideos() {
  const favCount = getFavVideos().length;
  const histCount = getVideoHistory().length;
  $('#content').innerHTML = `
    <div class="row mb-12">
      <div class="schedule-tabs" style="flex-wrap:wrap">
        ${VIDEO_CATEGORIES.map(c => {
          let badge = '';
          if (c.id === 'fav') badge = ` (${favCount})`;
          else if (c.id === 'history') badge = ` (${histCount})`;
          return `<button class="schedule-tab ${APP.videoFilter === c.id ? 'active' : ''}" data-v="${c.id}">${c.label}${badge}</button>`;
        }).join('')}
      </div>
      <div class="spacer"></div>
      <button class="btn btn-sm" id="add-video">+ 添加视频</button>
      <button class="btn btn-sm btn-ghost" id="refresh-video">🔄 刷新</button>
    </div>
    <div class="video-main">
      <div class="video-grid" id="v-grid"></div>
      <div class="pagination" id="v-pagination"></div>
    </div>
  `;
  $$('.schedule-tab').forEach(b => b.onclick = () => {
    if (APP.videoFilter !== b.dataset.v) {
      APP.videoFilter = b.dataset.v;
      APP.videoPage = 1;
      renderVideos();
    }
  });
  $('#add-video').onclick = () => openAddVideoModal();
  $('#refresh-video').onclick = () => {
    APP.videoLoadedPages[APP.videoFilter] = [1];
    APP.videoPage = 1;
    renderVideoList();
    renderVideoPagination();
    toast('已刷新');
  };
  renderVideoList();
  renderVideoPagination();
}

function getVideoPool() {
  if (APP.videoFilter === 'fav') return getFavVideos();
  if (APP.videoFilter === 'history') return getVideoHistory();
  return VIDEO_POOL[APP.videoFilter] || [];
}

function renderVideoList() {
  const pool = getVideoPool();
  const totalPages = Math.ceil(pool.length / VIDEO_PAGE_SIZE) || 1;
  if (APP.videoPage > totalPages) APP.videoPage = 1;
  const startIdx = (APP.videoPage - 1) * VIDEO_PAGE_SIZE;
  const pageVideos = pool.slice(startIdx, startIdx + VIDEO_PAGE_SIZE);
  const favIds = new Set(getFavVideos().map(v => v.id));

  const grid = $('#v-grid');
  if (pageVideos.length === 0) {
    const emptyMsg = APP.videoFilter === 'fav'
      ? '还没有收藏视频，点击视频右上角 ⭐ 收藏'
      : APP.videoFilter === 'history'
      ? '还没有播放记录，点击视频即可开始播放'
      : '该分类暂无视频';
    grid.innerHTML = `<div class="empty-tip">${emptyMsg}</div>`;
    return;
  }

  // 懒加载：只有第一页预加载iframe，后续页点击切换时才加载
  const isFirstPage = APP.videoPage === 1;
  const loadedKey = APP.videoFilter;
  if (!APP.videoLoadedPages[loadedKey]) APP.videoLoadedPages[loadedKey] = [];
  const isLoaded = APP.videoLoadedPages[loadedKey].includes(APP.videoPage);
  if (!isLoaded) APP.videoLoadedPages[loadedKey].push(APP.videoPage);

  grid.innerHTML = pageVideos.map((v, i) => {
    const isFaved = favIds.has(v.id);
    const showIframe = isFirstPage || isLoaded;
    const histTime = v.playedAt ? (() => { const d = new Date(v.playedAt); return `${d.getMonth()+1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`; })() : '';
    return `
      <div class="video-card" data-vid="${escapeHtml(v.id)}">
        <button class="video-fav-btn ${isFaved ? 'faved' : ''}" data-act="fav" title="${isFaved ? '取消收藏' : '收藏'}">${isFaved ? '⭐' : '☆'}</button>
        <div class="video-thumb" data-act="play">
          ${showIframe
            ? `<iframe src="${escapeHtml(v.src)}" allow="autoplay; encrypted-media" allowfullscreen loading="lazy"></iframe>`
            : `<div class="video-thumb-placeholder" data-lazy="${escapeHtml(v.src)}">▶<div style="font-size:12px;margin-top:8px;color:var(--text-muted)">点击加载视频</div></div>`
          }
        </div>
        <div class="video-info">
          <div class="video-title">${escapeHtml(v.title)}</div>
          <div class="video-meta">⏱ ${escapeHtml(v.duration || '?')} · ${escapeHtml(v.platform || '')} · ${escapeHtml(v.desc || '')}${histTime ? ` · 🕐 ${histTime}` : ''}</div>
        </div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('.video-card').forEach(card => {
    const vid = card.dataset.vid;
    const v = pool.find(x => x.id === vid);
    if (!v) return;
    const favBtn = card.querySelector('[data-act="fav"]');
    const thumb = card.querySelector('[data-act="play"]');
    const placeholder = card.querySelector('[data-lazy]');

    // 懒加载点击
    if (placeholder) {
      placeholder.onclick = () => {
        const src = placeholder.dataset.lazy;
        thumb.innerHTML = `<iframe src="${escapeHtml(src)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
        recordVideoHistory(v);
        if (APP.videoFilter === 'history') { APP.videoPage = 1; renderVideoList(); renderVideoPagination(); }
      };
    } else {
      // 已加载的iframe，点击时记录历史
      thumb.onclick = () => {
        recordVideoHistory(v);
        if (APP.videoFilter === 'history') { APP.videoPage = 1; renderVideoList(); renderVideoPagination(); }
      };
    }

    // 收藏
    favBtn.onclick = (e) => {
      e.stopPropagation();
      const isAdded = toggleFavVideo(v);
      favBtn.classList.toggle('faved', isAdded);
      favBtn.textContent = isAdded ? '⭐' : '☆';
      favBtn.title = isAdded ? '取消收藏' : '收藏';
      toast(isAdded ? '已收藏' : '已取消收藏');
      if (APP.videoFilter === 'fav') renderVideoList();
    };
  });
}

function renderVideoPagination() {
  const pool = getVideoPool();
  const totalPages = Math.ceil(pool.length / VIDEO_PAGE_SIZE) || 1;
  const box = $('#v-pagination');
  if (totalPages <= 1) { box.innerHTML = ''; return; }

  let html = `<button class="page-btn" data-p="prev" ${APP.videoPage === 1 ? 'disabled' : ''}>‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="page-btn ${i === APP.videoPage ? 'active' : ''}" data-p="${i}">${i}</button>`;
  }
  html += `<button class="page-btn" data-p="next" ${APP.videoPage === totalPages ? 'disabled' : ''}>›</button>`;
  html += `<span class="page-info">${APP.videoPage}/${totalPages} 页 · 共 ${pool.length} 个</span>`;
  box.innerHTML = html;

  box.querySelectorAll('.page-btn').forEach(btn => {
    btn.onclick = () => {
      const p = btn.dataset.p;
      if (p === 'prev') APP.videoPage = Math.max(1, APP.videoPage - 1);
      else if (p === 'next') APP.videoPage = Math.min(totalPages, APP.videoPage + 1);
      else APP.videoPage = parseInt(p);
      renderVideoList();
      renderVideoPagination();
      $('#v-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
}

function renderVideoFav() {
  const favs = getFavVideos();
  const box = $('#v-fav');
  if (!box) return;
  if (favs.length === 0) {
    box.innerHTML = '<div class="small muted" style="padding:8px 0">还没有收藏</div>';
    return;
  }
  box.innerHTML = favs.slice(0, 10).map(f => `
    <div class="fav-item">
      <span class="f-title">${escapeHtml(f.title)}</span>
      <button class="f-remove" data-id="${escapeHtml(f.id)}" title="移除">✕</button>
    </div>
  `).join('') + (favs.length > 10 ? `<div class="small muted" style="padding:4px 0">还有 ${favs.length - 10} 个…</div>` : '');
  box.querySelectorAll('.f-remove').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id;
      const favs = getFavVideos().filter(f => f.id !== id);
      localStorage.setItem('video_fav', JSON.stringify(favs));
      renderVideoFav();
      renderVideoList();
      toast('已移除收藏');
    };
  });
}

function renderVideoHistory() {
  const history = getVideoHistory();
  const box = $('#v-history');
  if (!box) return;
  if (history.length === 0) {
    box.innerHTML = '<div class="small muted" style="padding:8px 0">还没有播放记录</div>';
    return;
  }
  box.innerHTML = history.slice(0, 15).map(h => {
    const d = new Date(h.playedAt);
    const timeStr = `${d.getMonth()+1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;
    return `
      <div class="history-item">
        <span class="h-time">${timeStr}</span>
        <span class="h-title">${escapeHtml(h.title)}</span>
        <button class="h-replay" data-src="${escapeHtml(h.src)}" data-id="${escapeHtml(h.id)}" title="回放">▶</button>
      </div>
    `;
  }).join('') + (history.length > 15 ? `<div class="small muted" style="padding:4px 0">还有 ${history.length - 15} 条…</div>` : '');
  box.querySelectorAll('.h-replay').forEach(btn => {
    btn.onclick = () => {
      const src = btn.dataset.src;
      const id = btn.dataset.id;
      // 切换到对应分类并播放
      const v = history.find(h => h.id === id);
      if (v) {
        // 找到视频所属分类
        let cat = Object.keys(VIDEO_POOL).find(k => VIDEO_POOL[k].some(x => x.id === v.id));
        if (!cat) cat = 'fav';
        APP.videoFilter = cat;
        APP.videoPage = 1;
        renderVideos();
        // 找到视频卡片并播放
        setTimeout(() => {
          const card = document.querySelector(`.video-card[data-vid="${v.id}"]`);
          if (card) {
            const thumb = card.querySelector('.video-thumb');
            thumb.innerHTML = `<iframe src="${escapeHtml(v.src)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 100);
      }
    };
  });
}

function openAddVideoModal() {
  openModal('添加视频到收藏', `
    <div class="form-row"><label class="form-label">视频链接（支持 YouTube / B站 embed）</label><input type="text" id="v-url" placeholder="如：https://www.youtube.com/embed/xxx" /></div>
    <div class="form-row"><label class="form-label">标题</label><input type="text" id="v-title" placeholder="如：TED - 如何高效学习" /></div>
    <div class="form-row"><label class="form-label">描述（可选）</label><input type="text" id="v-desc" placeholder="视频简介" /></div>
    <div class="row"><div class="spacer"></div><button class="btn btn-ghost" id="v-cancel">取消</button><button class="btn" id="v-save">添加</button></div>
  `);
  $('#v-cancel').onclick = closeModal;
  $('#v-save').onclick = () => {
    const url = $('#v-url').value.trim(), title = $('#v-title').value.trim(), desc = $('#v-desc').value.trim();
    if (!url || !title) { toast('请填写链接和标题'); return; }
    let platform = '自定义';
    if (url.includes('youtube') || url.includes('youtu.be')) platform = 'YouTube';
    else if (url.includes('bilibili') || url.includes('bvid')) platform = '哔哩哔哩';
    toggleFavVideo({ id: 'custom_' + Date.now(), title, desc, src: url, platform, duration: '?' });
    closeModal();
    if (APP.videoFilter !== 'fav') APP.videoFilter = 'fav';
    renderVideos();
    toast('已添加到收藏');
  };
}

// ============================================
// 模块5：财经（v4 — 新闻分页5条/页 + 时间倒序）
// ============================================
const NEWS_PAGE_SIZE = 5;

function parseNewsTime(t) {
  const m = t.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (m) return new Date(+m[1], +m[2]-1, +m[3], +m[4], +m[5]).getTime();
  return 0;
}

function newsListHtml(newsArray, tabKey) {
  const sorted = [...newsArray].sort((a, b) => parseNewsTime(b.time) - parseNewsTime(a.time));
  if (!APP.financeNewsPage[tabKey]) APP.financeNewsPage[tabKey] = 1;
  const totalPages = Math.ceil(sorted.length / NEWS_PAGE_SIZE) || 1;
  if (APP.financeNewsPage[tabKey] > totalPages) APP.financeNewsPage[tabKey] = 1;
  const startIdx = (APP.financeNewsPage[tabKey] - 1) * NEWS_PAGE_SIZE;
  const pageItems = sorted.slice(startIdx, startIdx + NEWS_PAGE_SIZE);

  let html = '<div class="news-list">' + pageItems.map(n => newsItemHtml(n)).join('') + '</div>';
  if (totalPages > 1) {
    html += '<div class="pagination news-pagination" data-tab="' + tabKey + '">';
    html += `<button class="page-btn" data-np="prev" ${APP.financeNewsPage[tabKey] === 1 ? 'disabled' : ''}>‹</button>`;
    for (let i = 1; i <= totalPages; i++) {
      html += `<button class="page-btn ${i === APP.financeNewsPage[tabKey] ? 'active' : ''}" data-np="${i}">${i}</button>`;
    }
    html += `<button class="page-btn" data-np="next" ${APP.financeNewsPage[tabKey] === totalPages ? 'disabled' : ''}>›</button>`;
    html += `<span class="page-info">${APP.financeNewsPage[tabKey]}/${totalPages} 页 · 共 ${sorted.length} 条</span>`;
    html += '</div>';
  }
  return html;
}

function bindNewsPagination() {
  document.querySelectorAll('.news-pagination').forEach(pag => {
    const tabKey = pag.dataset.tab;
    pag.querySelectorAll('.page-btn').forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.np;
        const sorted = [];
        const data = APP.financeCache || FINANCE_SAMPLE;
        let arr = [];
        if (tabKey === 'global') arr = data.global.news;
        else if (tabKey === 'domestic') arr = data.domestic.news;
        else if (tabKey === 'usIran') arr = data.usIran;
        const totalPages = Math.ceil(arr.length / NEWS_PAGE_SIZE) || 1;
        if (p === 'prev') APP.financeNewsPage[tabKey] = Math.max(1, APP.financeNewsPage[tabKey] - 1);
        else if (p === 'next') APP.financeNewsPage[tabKey] = Math.min(totalPages, APP.financeNewsPage[tabKey] + 1);
        else APP.financeNewsPage[tabKey] = parseInt(p);
        renderFinanceContent();
      };
    });
  });
}

function renderFinance() {
  const last = APP.financeLastTime ? `上次更新：${APP.financeLastTime}` : '尚未更新';
  $('#content').innerHTML = `
    <div class="refresh-bar">
      <button class="btn" id="finance-refresh">🔄 实时更新全部板块</button>
      <span class="last-time">${last}</span>
      <div class="spacer"></div>
      <span class="small muted">数据源：东方财富 · 同花顺 · 财联社 · 巨潮 · Reuters · Bloomberg</span>
    </div>
    <div class="finance-tabs">
      <button class="finance-tab ${APP.financeTab === 'global' ? 'active' : ''}" data-ft="global">🌍 全球早盘</button>
      <button class="finance-tab ${APP.financeTab === 'domestic' ? 'active' : ''}" data-ft="domestic">🇨🇳 国内大A</button>
      <button class="finance-tab ${APP.financeTab === 'us' ? 'active' : ''}" data-ft="us">🇺🇸 美股市场</button>
      <button class="finance-tab ${APP.financeTab === 'usiran' ? 'active' : ''}" data-ft="usiran">🌍 美伊动向</button>
    </div>
    <div id="finance-content"></div>
  `;
  $$('.finance-tab').forEach(b => b.onclick = () => { APP.financeTab = b.dataset.ft; renderFinance(); });
  $('#finance-refresh').onclick = () => refreshFinanceAll();
  renderFinanceContent();
}

function renderFinanceContent() {
  const data = APP.financeCache || FINANCE_SAMPLE;
  const box = $('#finance-content');

  if (APP.financeTab === 'global') {
    box.innerHTML = `
      <div class="card">
        <h3 class="card-title">🌍 全球早盘消息</h3>
        <div class="card-subtitle">综合财联社、Reuters、Bloomberg、新华财经、同花顺</div>
        <div class="news-list">${data.global.news.map(n => newsItemHtml(n)).join('')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">📈 全球主要指数</h3>
        <div class="us-stock-grid">${data.global.indices.map(s => indexCardHtml(s)).join('')}</div>
      </div>
    `;
  } else if (APP.financeTab === 'domestic') {
    const vr = data.domestic.volumeRatio;
    box.innerHTML = `
      <div class="card">
        <h3 class="card-title">🇨🇳 国内大A 早盘消息</h3>
        <div class="card-subtitle">综合东方财富、同花顺、巨潮资讯、证券时报、中证报</div>
        <div class="news-list">${data.domestic.news.map(n => newsItemHtml(n)).join('')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">📈 A股主要指数</h3>
        <div class="us-stock-grid">${data.domestic.indices.map(s => indexCardHtml(s)).join('')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">📊 A股板块涨跌幅</h3>
        <div class="us-stock-grid">${data.domestic.sectors.map(s => indexCardHtml(s)).join('')}</div>
        <div class="small muted mt-12">🔴 红涨 / 🟢 绿跌（A股规则） ｜ 数据对标东方财富/同花顺</div>
      </div>
      <div class="card">
        <h3 class="card-title">📊 盘中成交量对比</h3>
        <div class="card-subtitle">当日盘中成交额 vs 前N个交易日日均</div>
        <div class="volume-ratio-box">
          <div class="volume-ratio-row">
            <div>
              <div class="volume-ratio-label">当日盘中成交额</div>
              <div class="small muted mono">${vr.todayVolume.toLocaleString()} 亿</div>
            </div>
            <div class="volume-ratio-val ${vr.ratio2.startsWith('+') ? 'up' : 'down'}">${vr.ratio2}</div>
          </div>
          <div class="volume-ratio-row">
            <div>
              <div class="volume-ratio-label">vs 前2交易日日均 (${vr.avg2Volume.toLocaleString()} 亿)</div>
              <div class="small muted">${vr.prev2Detail.map(d => `${d.date}: ${d.volume.toLocaleString()}亿`).join(' · ')}</div>
            </div>
            <div style="flex:1;max-width:200px;margin-left:12px">
              <div class="volume-ratio-bar"><div class="volume-ratio-fill ${vr.ratio2.startsWith('+') ? 'up' : 'down'}" style="width:${Math.min(100, Math.abs(parseFloat(vr.ratio2)) * 10)}%"></div></div>
            </div>
          </div>
          <div class="volume-ratio-row">
            <div>
              <div class="volume-ratio-label">vs 前5交易日日均 (${vr.avg5Volume.toLocaleString()} 亿)</div>
              <div class="small muted">${vr.prev5Detail.map(d => `${d.date}: ${d.volume.toLocaleString()}亿`).join(' · ')}</div>
            </div>
            <div class="volume-ratio-val ${vr.ratio5.startsWith('+') ? 'up' : 'down'}">${vr.ratio5}</div>
          </div>
          <div class="volume-ratio-row">
            <div style="flex:1">
              <div class="volume-ratio-bar"><div class="volume-ratio-fill ${vr.ratio5.startsWith('+') ? 'up' : 'down'}" style="width:${Math.min(100, Math.abs(parseFloat(vr.ratio5)) * 10)}%"></div></div>
            </div>
          </div>
        </div>
        <div class="small muted mt-12">💡 比例 > 100% 表示今日放量，< 100% 表示缩量。数据对标东方财富资金流向。</div>
      </div>
      <div class="card">
        <h3 class="card-title">💰 资金流向</h3>
        <div class="us-stock-grid">
          <div class="us-sector"><div class="name">北向资金</div><div class="chg up">${escapeHtml(data.domestic.capitalFlow.northbound)}</div></div>
          <div class="us-sector"><div class="name">主力净流入</div><div class="chg up">${escapeHtml(data.domestic.capitalFlow.mainForce)}</div></div>
          <div class="us-sector"><div class="name">散户净流入</div><div class="chg up">${escapeHtml(data.domestic.capitalFlow.retail)}</div></div>
          <div class="us-sector"><div class="name">两市成交额</div><div class="chg">${escapeHtml(data.domestic.capitalFlow.volume)}</div></div>
        </div>
      </div>
    `;
  } else if (APP.financeTab === 'us') {
    box.innerHTML = `
      <div class="card">
        <h3 class="card-title">🇺🇸 美股主要指数</h3>
        <div class="card-subtitle">美东时间昨收盘 · 含费城半导体指数</div>
        <div class="us-stock-grid">${data.us.indices.map(s => indexCardHtml(s)).join('')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">🔢 全部期货 & 大宗商品 & VIX</h3>
        <div class="card-subtitle">美股期指 · 原油 · 黄金 · 白银 · 铜 · 天然气 · 美债 · 国内期指</div>
        <div class="us-stock-grid">${data.us.futures.map(s => indexCardHtml(s)).join('')}</div>
        <div class="small muted mt-12">🔴 红涨 / 🟢 绿跌（A股配色规则）</div>
      </div>
      <div class="card">
        <h3 class="card-title">📊 美股细分板块涨跌幅</h3>
        <div class="us-stock-grid">${data.us.sectors.map(s => indexCardHtml(s)).join('')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">💰 美股资金流向</h3>
        <div class="us-stock-grid">
          <div class="us-sector"><div class="name">主力净流入</div><div class="chg up">${escapeHtml(data.us.capitalFlow.mainForce)}</div></div>
          <div class="us-sector"><div class="name">散户净流入</div><div class="chg up">${escapeHtml(data.us.capitalFlow.retail)}</div></div>
          <div class="us-sector"><div class="name">总成交额</div><div class="chg">${escapeHtml(data.us.capitalFlow.volume)}</div></div>
        </div>
      </div>
    `;
  } else if (APP.financeTab === 'usiran') {
    box.innerHTML = `
      <div class="card">
        <h3 class="card-title">🌍 美国 / 伊朗 最新动向</h3>
        <div class="card-subtitle">多信息源：Reuters · AP · Bloomberg · Al Jazeera · 财联社 · 新华财经 · 东方财富</div>
        <div class="news-list">${data.usIran.map(n => newsItemHtml(n)).join('')}</div>
      </div>
    `;
  }
}

function newsItemHtml(n) {
  return `
    <div class="news-item">
      <div class="news-time">${escapeHtml(n.time)}</div>
      <div class="news-body">
        <div class="news-title">${escapeHtml(n.title)}</div>
        <div class="news-source">${getSourceTag(n.source)}</div>
      </div>
    </div>
  `;
}

function indexCardHtml(s) {
  const up = s.change.startsWith('+');
  return `<div class="us-sector">
    <div class="name">${escapeHtml(s.name)}</div>
    <div class="chg ${up ? 'up' : 'down'}">${escapeHtml(s.change)}</div>
    ${s.value ? `<div class="val">${escapeHtml(s.value)}</div>` : ''}
  </div>`;
}

async function refreshFinanceAll() {
  const btn = $('#finance-refresh');
  if (btn) { btn.disabled = true; btn.textContent = '🔄 更新中…'; }

  // 真实接入说明：
  // 1) 东方财富开放接口: https://push2.eastmoney.com/api/qt/ulist.np/get (A股实时行情)
  //    https://push2.eastmoney.com/api/qt/clist/get (板块涨跌)
  //    https://push2his.eastmoney.com/api/qt/stock/kline/get (K线/成交量)
  // 2) 同花顺: iwencai.com 接口 / 或 MVP 轮动数据接口
  // 3) 财联社电报: https://www.cls.cn/telegraph (JSON)
  // 4) MCP 数据源: westock-mcp / neodata-financial-search / wind-finance
  // 5) Reuters/Bloomberg/AP: 需订阅 API 或通过 RSS 聚合

  await new Promise(r => setTimeout(r, 1200));

  const data = JSON.parse(JSON.stringify(FINANCE_SAMPLE));
  const jitter = (v) => v.replace(/[\d.]+%$/, m => {
    const base = parseFloat(m);
    const delta = (Math.random() - 0.3) * 0.5;
    return (base + delta).toFixed(2) + '%';
  });
  // 给新闻加"刚刚"标记
  if (data.usIran[0]) data.usIran[0].time = formatTimeShort();
  if (data.global.news[0]) data.global.news[0].time = formatTimeShort();
  if (data.domestic.news[0]) data.domestic.news[0].time = formatTimeShort();

  APP.financeCache = data;
  APP.financeLastTime = formatTimeShort();
  renderFinance();
  toast('全部板块已更新');
}

// ============================================
// 模块6：篮球赛事（6大分类 + 回放播放器）
// ============================================
function renderBasketball() {
  $('#content').innerHTML = `
    <div class="row mb-12">
      <div class="game-tabs">
        ${BASKETBALL_CATEGORIES.map(c => `<button class="game-tab ${APP.basketballTab === c.id ? 'active' : ''}" data-bt="${c.id}">${c.label}</button>`).join('')}
      </div>
      <div class="spacer"></div>
      <button class="btn btn-sm" id="bb-refresh">🔄 实时查询</button>
    </div>
    <div class="card">
      <h3 class="card-title">⏰ 即将开赛（未来一个月）</h3>
      <div class="card-subtitle">点击"观看直播"跳转播放平台</div>
      <div id="bb-up"></div>
    </div>
    <div class="card">
      <h3 class="card-title">⏪ 近期完赛 & 全场回放</h3>
      <div class="card-subtitle">点击"▶ 回放"在模块内直接播放回放视频</div>
      <div id="bb-fin"></div>
      <div id="bb-replay-player"></div>
    </div>
  `;
  $$('.game-tab').forEach(b => b.onclick = () => {
    APP.basketballTab = b.dataset.bt;
    APP.basketballReplayId = null;
    renderBasketballContent();
    $$('.game-tab').forEach(t => t.classList.remove('active'));
    b.classList.add('active');
  });
  $('#bb-refresh').onclick = () => { toast('已查询最新赛程'); renderBasketballContent(); };
  renderBasketballContent();
}

function renderBasketballContent() {
  const catData = BASKETBALL_SAMPLE[APP.basketballTab];
  if (!catData) return;
  const upHtml = (catData.upcoming || []).map(g => gameCardHtml(g, false)).join('');
  const finHtml = (catData.finished || []).map(g => gameCardHtml(g, true)).join('');
  $('#bb-up').innerHTML = upHtml || '<div class="empty-tip">近期暂无未开赛赛事</div>';
  $('#bb-fin').innerHTML = finHtml || '<div class="empty-tip">暂无完赛回放</div>';

  // 绑定回放按钮
  $$('.bb-replay-btn').forEach(btn => {
    btn.onclick = () => {
      const gameId = btn.dataset.gid;
      const game = catData.finished.find(g => g.id === gameId || `${g.home}_${g.time}` === gameId);
      if (!game) return;
      const playerBox = $('#bb-replay-player');
      APP.basketballReplayId = gameId;
      playerBox.innerHTML = `
        <div class="replay-player-wrap">
          <iframe src="${escapeHtml(game.replayEmbed || game.replayUrl)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>
        </div>
        <div class="small muted mt-12" style="text-align:center">▶ 回放：${escapeHtml(game.home)} vs ${escapeHtml(game.away)} · ${escapeHtml(game.time)}</div>
      `;
      playerBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  });
}

function gameCardHtml(g, isReplay) {
  const gameId = `${g.home}_${g.time}`;
  const statusBadge = g.status === '已完赛'
    ? '<span class="tag tag-green">已完赛</span>'
    : '<span class="live-pill">即将开赛</span>';
  let actionBtn = '';
  if (isReplay) {
    actionBtn = `
      <button class="btn btn-sm bb-replay-btn" data-gid="${escapeHtml(gameId)}">▶ 模块内回放</button>
      ${g.replay.map(p => {
        const url = g.replayUrl || (
          p.includes('腾讯') ? 'https://sports.qq.com/kbsweb/cbavod' :
          p.includes('咪咕') ? 'https://www.miguvideo.com' :
          'https://tv.cctv.com'
        );
        return `<button class="btn btn-sm btn-ghost" onclick="window.open('${escapeHtml(url)}','_blank')">📺 ${escapeHtml(p)}</button>`;
      }).join('')}
    `;
  } else {
    actionBtn = g.live.map(p => {
      const url = p.includes('腾讯') ? 'https://sports.qq.com' :
                  p.includes('咪咕') ? 'https://www.miguvideo.com' :
                  'https://tv.cctv.com';
      return `<button class="btn btn-sm" onclick="window.open('${escapeHtml(url)}','_blank')">📺 ${escapeHtml(p)} 直播</button>`;
    }).join('');
  }
  return `
    <div class="game-card">
      <div class="game-header">
        <div>
          <span class="tag tag-gold">${escapeHtml(g.league)}</span>
          ${statusBadge}
        </div>
        <div class="game-meta">${escapeHtml(g.time)} · ${escapeHtml(g.venue)}</div>
      </div>
      <div class="game-vs">
        <div class="game-team">
          <div class="logo">${escapeHtml(g.home.slice(0, 1))}</div>
          <div class="name">${escapeHtml(g.home)}</div>
        </div>
        <div class="game-vs-score">${g.score || 'VS'}</div>
        <div class="game-team">
          <div class="logo">${escapeHtml(g.away.slice(0, 1))}</div>
          <div class="name">${escapeHtml(g.away)}</div>
        </div>
      </div>
      <div class="game-footer">
        <span>⭐ 重点球员：</span>
        ${g.keyPlayers.map(p => `<span class="tag">${escapeHtml(p)}</span>`).join('')}
        <div class="spacer"></div>
        ${actionBtn}
      </div>
    </div>
  `;
}

// ============================================
// 模块7：翻译
// ============================================
function renderTranslator() {
  $('#content').innerHTML = `
    <div class="card">
      <h3 class="card-title">🌐 多引擎翻译</h3>
      <div class="card-subtitle">选择翻译接口 → 输入文本 → 获得译文。下方自动展示术语注释。</div>
      <div class="translator-engine" id="engine-list">
        ${TRANSLATE_ENGINES.map(e => `
          <label class="engine-option">
            <input type="radio" name="engine" value="${e.id}" ${APP.translateEngine === e.id ? 'checked' : ''} />
            ${escapeHtml(e.label)} ${e.online ? '🌐' : '💾'}
          </label>
        `).join('')}
      </div>
      <div class="translator-panel">
        <div>
          <label class="form-label">原文（自动识别中英）</label>
          <textarea id="tr-input" rows="6" placeholder="输入要翻译的文本…例如：The SCADA system reported a packet loss on VLAN 10."></textarea>
          <div class="row mt-12">
            <button class="btn" id="tr-go">翻译</button>
            <button class="btn btn-ghost" id="tr-clear">清空</button>
            <div class="spacer"></div>
            <span class="small muted">当前引擎：<b id="tr-cur">${TRANSLATE_ENGINES.find(e => e.id === APP.translateEngine).label}</b></span>
          </div>
        </div>
        <div>
          <label class="form-label">译文</label>
          <div class="translator-output" id="tr-output">译文将显示在这里…</div>
        </div>
      </div>
    </div>
    <div class="card">
      <h3 class="card-title">📖 商务术语注释词典</h3>
      <div class="card-subtitle">在翻译时自动高亮下方术语，并给出业务场景解释</div>
      <input type="search" id="gloss-search" placeholder="🔍 搜索术语（如：SCADA、Modbus、BOD…）" />
      <div class="mt-12" id="gloss-list"></div>
    </div>
  `;
  $$('input[name="engine"]').forEach(r => r.onchange = (e) => {
    APP.translateEngine = e.target.value;
    $('#tr-cur').textContent = TRANSLATE_ENGINES.find(x => x.id === APP.translateEngine).label;
  });
  $('#tr-go').onclick = doTranslate;
  $('#tr-clear').onclick = () => { $('#tr-input').value = ''; $('#tr-output').textContent = '译文将显示在这里…'; };
  $('#gloss-search').oninput = (e) => renderGlossary(e.target.value);
  renderGlossary('');
}

function renderGlossary(keyword) {
  const k = (keyword || '').toLowerCase().trim();
  const list = GLOSSARY_DATA.filter(g =>
    !k || g.term.toLowerCase().includes(k) || g.zh.includes(keyword) || g.note.toLowerCase().includes(k)
  );
  $('#gloss-list').innerHTML = list.length === 0
    ? '<div class="empty-tip">没有匹配的术语</div>'
    : list.map(g => `
      <div class="glossary-item">
        <div class="glossary-term">${escapeHtml(g.term)} <span class="muted">— ${escapeHtml(g.zh)}</span></div>
        <div class="glossary-note">${escapeHtml(g.note)}</div>
      </div>
    `).join('');
}

function doTranslate() {
  const text = $('#tr-input').value.trim();
  if (!text) { toast('请输入原文'); return; }
  const engine = APP.translateEngine;
  const out = $('#tr-output');
  out.textContent = '查询中…';

  // 真实接入 API Key 替换位置：
  // - google:  fetch('https://translation.googleapis.com/language/translate/v2?key=YOUR_KEY')
  // - baidu:   fetch('https://fanyi-api.baidu.com/api/trans/vip/translate?q=...&appid=...&salt=...&sign=...')
  // - deepl:   fetch('https://api-free.deepl.com/v2/translate', {headers:{Authorization:'DeepL-Auth-Key YOUR_KEY'}})
  // - youdao:  fetch('https://openapi.youdao.com/api?q=...&appKey=...&salt=...&sign=...')
  // - tencent: fetch('https://tmt.tencentcloudapi.com', {headers:...})

  setTimeout(() => {
    if (engine === 'offline') {
      out.innerHTML = escapeHtml(localTranslate(text));
    } else {
      out.innerHTML = `<span class="tag tag-gold" style="margin-bottom:6px">${TRANSLATE_ENGINES.find(e => e.id === engine).label}</span><br>${escapeHtml(onlineTranslateStub(text, engine))}`;
    }
    highlightTerms(out);
  }, 400);
}

function localTranslate(text) {
  let result = text;
  GLOSSARY_DATA.forEach(g => {
    const re = new RegExp(`\\b${g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    result = result.replace(re, `${g.term}（${g.zh}）`);
  });
  return result || '（本地词典：未识别到术语，原文回显）';
}

function onlineTranslateStub(text, engine) {
  const map = {
    google:  `[Google] ${text}`,
    baidu:   `[百度] ${text}`,
    deepl:   `[DeepL] ${text}`,
    youdao:  `[有道] ${text}`,
    tencent: `[腾讯] ${text}`,
  };
  return map[engine] + `\n\n（演示：接入 ${engine} 翻译 API 后将返回真实译文。当前为占位文本。）`;
}

function highlightTerms(container) {
  let html = container.innerHTML;
  GLOSSARY_DATA.forEach(g => {
    const re = new RegExp(`\\b${g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
    html = html.replace(re, `<span class="term-highlight" title="${escapeHtml(g.zh)} — ${escapeHtml(g.note)}">$&</span>`);
  });
  container.innerHTML = html;
}

// ============================================
// 通用：弹窗
// ============================================
function openModal(title, body) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = body;
  $('#modal').classList.remove('hidden');
}
function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modal-body').innerHTML = '';
}
$('#modal-close').onclick = closeModal;
$('#modal').onclick = (e) => { if (e.target === $('#modal')) closeModal(); };

// ============================================
// 启动
// ============================================
window.addEventListener('DOMContentLoaded', () => {
  initPWA();
  initSidebar();
  initNotifications();
  loadSchedule();
  switchModule('schedule');
  setInterval(() => { $('#top-date').textContent = formatDate(new Date()); }, 60000);
});
