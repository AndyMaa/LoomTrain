(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // ==================== 跨平台运行环境识别（macOS / Windows / Android APK / PWA） ====================
  const REMOTE_SERVER_KEY = 'loomtrain_remote_server_v1';
  const IS_ANDROID_APP = Boolean(window.LoomTrainAndroid) || window.location.hostname === 'appassets.androidplatform.net';
  const IS_MOBILE_UA = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
  const savedRemoteServer = (() => {
    try { return (localStorage.getItem(REMOTE_SERVER_KEY) || '').trim().replace(/\/+$/, ''); } catch (_) { return ''; }
  })();

  // ==================== 全局应用状态 ====================
  const state = {
    isAndroidApp: IS_ANDROID_APP,
    isMobile: IS_MOBILE_UA,
    remoteServer: savedRemoteServer,
    offlineMode: (
      window.location.protocol === 'file:'
      || new URLSearchParams(window.location.search).get('offline') === '1'
      || (IS_ANDROID_APP && !savedRemoteServer)
    ),
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    activeStage: 'clean',
    presets: [],
    projects: [],
    platforms: {},
    curatedModels: [],
    hfModels: [],
    hfCategory: 'all',
    hfQuery: '',
    hfBusy: false,
    machine: null,
    session: null, // 当前载入的数据集
    suggestedGoal: '',
    suggestedTrigger: '',
    brain: {
      harnesses: [],
      ollama_models: [],
      active_brain: { provider: 'builtin', label: '内置零成本本地引擎', model: '' },
    },
    pendingSubProvider: null,
    filter: 'all',
    multiSelectMode: false,
    lastSelectedId: null,
    selectedIds: new Set(),
    activeModalItemId: null,
    // 训练上下文（随每一步实测结果动态演化）
    ctx: {
      platform: 'modelscope',
      workspace_root: '/mnt/workspace/lora_work',
      exec_mode: 'assisted',
      base_model: '',
      base_model_repo: '',
      base_model_name: '',
      base_model_arch: '',
      base_model_arch_label: '',
      base_model_vram: '',
      base_model_gated: false,
      base_model_ms_repo: '',
      model_source: 'auto',
      hf_token: '',
      intensity: 55,
      dataset_name: '',
      zip_filename: '',
      dataset_count: 0,
      trigger_word: '',
      goal: '',
      gpu_name: '待探测',
      vram_gb: 24,
      is_rocm: false,
      git_http1: true,
      git_mirror: false,
      current_step: 0,
      total_steps: 1800,
      latest_loss: 0.42,
    },
    currentTrainStep: 0,
    completedSteps: new Set(),
    blockedStep: null,
    currentPlan: null,
    lossPoints: [
      { step: 0, loss: 0.48 },
      { step: 150, loss: 0.39 },
      { step: 300, loss: 0.341 },
      { step: 600, loss: 0.285 },
      { step: 900, loss: 0.241 },
      { step: 1200, loss: 0.218 },
      { step: 1500, loss: 0.204 },
      { step: 1800, loss: 0.196 },
    ],
    curveHoverX: 0.56,
    toasts: [],
  };

  // 跨模块渲染与同步回调槽（前置声明，避免启动阶段同步初始化命中 TDZ ReferenceError）
  let renderProjectsListGlobal = null;
  let refreshPostTrainPlan = null;
  let renderPostTrainUI = null;
  let applyVaultBootstrapData = null;
  let renderLocalRuntimeCardsGlobal = null;

  // ==================== 启动与退出自动清理瞬态任务缓存（保留语言/主题/AI 接入与已导出包） ====================
  const TRANSIENT_STORAGE_KEYS = [
    'loomtrain_base_model',
    'loomtrain_offline_ctx',
    'loomtrain_session_cache',
    'loomtrain_hf_cache',
  ];
  let exitCacheCleaned = false;

  function clearTransientClientCache(notifyServer = false) {
    try {
      TRANSIENT_STORAGE_KEYS.forEach(k => localStorage.removeItem(k));
    } catch (_) {}
    try {
      sessionStorage.clear();
    } catch (_) {}
    if (notifyServer && !state.offlineMode) {
      try {
        if (navigator.sendBeacon) {
          const blob = new Blob(['{}'], { type: 'application/json' });
          navigator.sendBeacon('/api/cache/clear', blob);
        } else {
          fetch('/api/cache/clear', {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          }).catch(() => {});
        }
      } catch (_) {}
    }
  }

  // 每次冷启动/刷新先清理上次残留的瞬态缓存，避免未选基座或旧任务串台
  clearTransientClientCache(false);

  function handleAppExitCleanup() {
    if (exitCacheCleaned) return;
    exitCacheCleaned = true;
    clearTransientClientCache(true);
  }
  window.addEventListener('pagehide', handleAppExitCleanup);
  window.addEventListener('beforeunload', handleAppExitCleanup);

  // ==================== API 辅助（支持本地服务 + 纯离线无缝切换） ====================
  async function apiOffline(url, body = null) {
    const off = window.LoomOfflineEngine;
    if (!off) throw new Error('离线引擎未加载');
    if (url === '/api/cache/clear') {
      return { ok: true };
    }
    if (url === '/api/presets') {
      return {
        presets: [
          {
            id: 'offline_demo',
            title: '内置离线演示素材包',
            badge: '离线即点即测 · 6 张',
            kind: 'offline-demo',
            path: '__offline_demo__',
            count: 6,
            suggested_goal: '深色模式数据分析仪表盘 UI',
            suggested_trigger: 'trgr_dark_ui',
          },
          {
            id: 'offline_pick_folder',
            title: '打开本机图片文件夹…',
            badge: '纯浏览器本地读取',
            kind: 'offline-folder',
            path: '__offline_folder__',
            count: null,
            suggested_goal: '',
            suggested_trigger: '',
          },
        ],
        platforms: off.PLATFORMS,
        curated_models: off.CURATED_HF_MODELS || [],
        machine: off.getMachineInfo(),
        brain: off.getBrainInfo(),
        exports: off.getSavedExports(),
      };
    }
    if (url === '/api/brain/install') {
      throw new Error('纯离线单文件模式受浏览器沙箱限制，无法直接执行本机安装脚本；已为你准备好官方安装命令，可复制去终端运行，或双击 LoomTrain.app 使用一键安装。');
    }
    if (url === '/api/brain/open-login') {
      throw new Error('纯离线模式无法直接唤起系统终端，请双击 LoomTrain.app 启动本地服务后使用。');
    }
    if (url === '/api/brain/models') {
      const base = ((body && body.api_base) || '').replace(/\/+$/, '');
      const key = (body && body.api_key) || '';
      if (!base) return { models: [], count: 0 };
      try {
        const headers = key ? { Authorization: `Bearer ${key}` } : {};
        const r = await fetch(`${base}/models`, { headers });
        const d = await r.json();
        const ms = (d.data || []).map(x => x.id).filter(Boolean).slice(0, 24);
        return { models: ms, count: ms.length };
      } catch (_) {
        return { models: [], count: 0 };
      }
    }
    if (url === '/api/brain' || url.startsWith('/api/brain?')) {
      if (body) {
        const saved = off.saveBrain(body);
        return { ok: true, active_brain: saved, ...off.getBrainInfo() };
      }
      return off.getBrainInfo();
    }
    if (url === '/api/analyze-style') {
      return off.analyzeStyle(body.session_id);
    }
    if (url === '/api/clean') {
      return off.cleanSession(body.session_id, body.goal, body.trigger_word);
    }
    if (url === '/api/update-item') {
      const s = off.sessions.get(body.session_id);
      const it = s && s.items.find(x => x.id === body.id);
      if (it) {
        if ('status' in body) it.status = body.status;
        if ('caption' in body) it.caption = body.caption;
      }
      return { ok: true, item: it };
    }
    if (url === '/api/batch-update-items') {
      const s = off.sessions.get(body.session_id);
      if (!s) throw new Error('session not found');
      const applyAll = body.ids === 'all' || !Array.isArray(body.ids);
      const idSet = applyAll ? null : new Set(body.ids);
      let updated = 0;
      s.items.forEach(it => {
        if (applyAll || idSet.has(it.id)) {
          it.status = body.status;
          updated += 1;
        }
      });
      return {
        ok: true,
        updated,
        summary: {
          all: s.items.length,
          keep: s.items.filter(x => x.status === 'keep').length,
          review: s.items.filter(x => x.status === 'review').length,
          drop: s.items.filter(x => x.status === 'drop').length,
        },
      };
    }
    if (url === '/api/export') {
      return await off.exportZip(body.session_id, body.trigger_word);
    }
    if (url === '/api/open-platform') {
      const plat = off.PLATFORMS[body.platform];
      if (!plat) throw new Error('未知平台');
      if (plat.login_url && body.open_browser !== false) window.open(plat.login_url, '_blank', 'noopener');
      return { ok: true, opened: !!plat.login_url, platform: plat };
    }
    if (url.startsWith('/api/hf/search')) {
      const qs = new URLSearchParams(url.split('?')[1] || '');
      return off.searchHfModels ? off.searchHfModels(qs.get('q') || '', qs.get('category') || 'all') : { models: [], live: false, total: 0 };
    }
    if (url.startsWith('/api/hf/model')) {
      const qs = new URLSearchParams(url.split('?')[1] || '');
      const repo = (qs.get('repo') || '').trim();
      const m = off.inferHfModelMeta ? off.inferHfModelMeta(repo) : null;
      if (!m || !m.repo_id.includes('/')) throw new Error('仓库格式需为 owner/repo（如 black-forest-labs/FLUX.1-dev）');
      return { ok: true, verified: false, model: m, warning: '离线模式已按仓库名自动推断架构，可直接使用。' };
    }
    if (url === '/api/step/plan') {
      return off.planStep(Number(body.step || 0), body.ctx || {});
    }
    if (url === '/api/step/evaluate') {
      return off.evaluateStep(Number(body.step || 0), body.output || '', body.ctx || {});
    }
    if (url === '/api/step/qa') {
      return off.evaluateQa ? off.evaluateQa(body.qa || 'sweet', body.ctx || {}) : { verdict: 'ok', title: '状态已记录', explanation: '', ctx: body.ctx || {}, analyzed_by: '内置规则引擎（离线模式）', used_external_brain: false };
    }
    if (url === '/api/explore/chat') {
      if (off.exploreChat) return await off.exploreChat(body || {});
      throw new Error('EXPLORE_FALLBACK_NEEDED');
    }
    if (url === '/api/explore/reveal') {
      return { ok: true, opened: false, path: (body && body.path) || '' };
    }
    if (url === '/api/tasks/cancel') {
      return { ok: true, cancelled: true };
    }
    if (url === '/api/projects') {
      let arr = [];
      try { arr = JSON.parse(localStorage.getItem('loomtrain_projects_v1') || '[]'); } catch (_) {}
      return { projects: Array.isArray(arr) ? arr : [] };
    }
    if (url === '/api/projects/save') {
      let arr = [];
      try { arr = JSON.parse(localStorage.getItem('loomtrain_projects_v1') || '[]'); } catch (_) {}
      if (!Array.isArray(arr)) arr = [];
      const pid = (body && body.id) || `proj_${Date.now().toString(36)}`;
      const draft = {
        ...body,
        id: pid,
        updated_ts: Date.now() / 1000,
        updated_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      };
      arr = [draft, ...arr.filter(x => x && x.id !== pid)].slice(0, 30);
      try { localStorage.setItem('loomtrain_projects_v1', JSON.stringify(arr)); } catch (_) {}
      return { ok: true, project: draft, projects: arr };
    }
    if (url === '/api/projects/delete') {
      let arr = [];
      try { arr = JSON.parse(localStorage.getItem('loomtrain_projects_v1') || '[]'); } catch (_) {}
      arr = (Array.isArray(arr) ? arr : []).filter(x => x && x.id !== (body && body.id));
      try { localStorage.setItem('loomtrain_projects_v1', JSON.stringify(arr)); } catch (_) {}
      return { ok: true, projects: arr };
    }
    if (url === '/api/explore/save-dir') {
      return {
        ok: true,
        save_root: '~/Documents/LoomTrain_Datasets',
        display_path: '~/Documents/LoomTrain_Datasets',
        default_display: '~/Documents/LoomTrain_Datasets',
        is_default: true,
        exists: true,
      };
    }
    if (url === '/api/posttrain/models') {
      return { ok: true, vault_dir: '~/Documents/LoomTrain_Models', vault_display: '~/Documents/LoomTrain_Models', vault_models: [], local_apps: {} };
    }
    if (url === '/api/posttrain/open-url') {
      const targetUrl = String((body && body.url) || '').trim();
      if (targetUrl.startsWith('https://')) {
        if (window.LoomTrainAndroid && typeof window.LoomTrainAndroid.openExternalUrl === 'function') {
          window.LoomTrainAndroid.openExternalUrl(targetUrl);
        } else {
          window.open(targetUrl, '_blank', 'noopener');
        }
      }
      return { ok: true, opened: true, url: targetUrl };
    }
    if (url === '/api/network-info') {
      return { ok: true, bind_host: 'offline', port: 0, lan_enabled: false, lan_ips: [], lan_urls: [], os: IS_ANDROID_APP ? 'Android' : 'Browser' };
    }
    if (url === '/api/step/exec-ssh') {
      throw new Error('纯离线单文件模式不支持 SSH 直连，请使用「极简点选复制」或启动本地 server.py');
    }
    if (url === '/api/scan') {
      throw new Error('纯离线模式受浏览器安全沙箱限制，无法直接按文本路径读取硬盘，请点「选择文件夹」或直接拖拽图片！');
    }
    throw new Error(`离线模式暂不支持该接口: ${url}`);
  }

  function resolveApiUrl(url) {
    if (!url || /^https?:\/\//i.test(url)) return url;
    if (state.remoteServer) return `${state.remoteServer}${url.startsWith('/') ? url : '/' + url}`;
    return url;
  }

  async function api(url, body = null) {
    if (state.offlineMode) return apiOffline(url, body);
    const opts = body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { method: 'GET' };
    try {
      const res = await fetch(resolveApiUrl(url), opts);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
      return data;
    } catch (err) {
      // 网络/后端不可达时自动降级为纯前端离线引擎
      if (err instanceof TypeError && window.LoomOfflineEngine) {
        state.offlineMode = true;
        setIsland('ok', IS_ANDROID_APP ? '手机独立模式' : '已切换纯离线模式', '零后台本地运行');
        return apiOffline(url, body);
      }
      throw err;
    }
  }

  // ==================== Libraries.dev + Liquid Glass WebGL2 + i18n 引擎管理 ====================
  const FX = window.LoomFX || null;
  const LG = window.LoomGlass || null;
  const I18N = window.LoomI18n || null;
  const fx = {
    topbarBot: null,
    diagBot: null,
    brainBot: null,
    assetsBot: null,
    orbIsland: null,
    orbStyle: null,
    orbClean: null,
    orbEmpty: null,
    orbTrain: null,
    orbTrainStream: null,
    orbTelemetry: null,
    orbBrainHead: null,
    orbBrainScan: null,
    orbHfSearch: null,
    orbPtDiag: null,
    studioHorizon: null,
    exploreHorizon: null,
    hfHorizon: null,
    trainHorizon: null,
    assetsHorizon: null,
    thinkBeam: null,
    trainThinkBeam: null,
    liquidNav: null,
    liquidFilter: null,
    liquidPtSteps: null,
    glassSlider: null,
  };

  function initLibrariesFX() {
    if (!FX) return;
    fx.topbarBot = FX.createBotAvatar($('#topbar-bot-avatar'), { type: 'clover', size: 28 });
    fx.diagBot = FX.createBotAvatar($('#diag-bot-avatar'), { type: 'mech', size: 34 });
    fx.brainBot = FX.createBotAvatar($('#brain-bot-avatar'), { type: 'star', size: 44 });
    fx.assetsBot = FX.createBotAvatar($('#assets-bot-avatar'), { type: 'star', size: 36 });

    // 悬停顶栏大脑胶囊时让 Clover 智能体轻跳打招呼
    $('#btn-open-brain')?.addEventListener('pointerenter', () => fx.topbarBot?.triggerHop());

    fx.orbIsland = FX.createThinkingOrb($('#orb-island'), { state: 'breathing', size: 18, paused: false });
    fx.orbStyle = FX.createThinkingOrb($('#orb-style'), { state: 'searching', size: 20, paused: true, tint: { r: 91, g: 140, b: 255 } });
    fx.orbClean = FX.createThinkingOrb($('#orb-clean'), { state: 'searching', size: 24, paused: true, tint: { r: 91, g: 140, b: 255 } });
    fx.orbEmpty = FX.createThinkingOrb($('#orb-empty'), { state: 'breathing', size: 76, paused: false, tint: { r: 96, g: 165, b: 255 } });
    fx.orbTrain = FX.createThinkingOrb($('#orb-train'), { state: 'solving', size: 18, paused: true });
    fx.orbTrainStream = FX.createThinkingOrb($('#orb-train-stream'), { state: 'solving', size: 24, paused: true, tint: { r: 91, g: 140, b: 255 } });
    fx.orbTelemetry = FX.createThinkingOrb($('#orb-telemetry'), { state: 'working', size: 18, paused: false, tint: { r: 96, g: 165, b: 255 } });
    fx.orbBrainHead = FX.createThinkingOrb($('#orb-brain-head'), { state: 'connecting', size: 16, paused: false, tint: { r: 96, g: 165, b: 255 } });
    fx.orbBrainScan = FX.createThinkingOrb($('#orb-brain-scan'), { state: 'connecting', size: 18, paused: true });
    fx.orbHfSearch = FX.createThinkingOrb($('#orb-hf-search'), { state: 'searching', size: 16, paused: true, tint: { r: 91, g: 140, b: 255 } });
    fx.orbPtDiag = FX.createThinkingOrb($('#orb-pt-diag'), { state: 'breathing', size: 22, paused: false, tint: { r: 91, g: 140, b: 255 } });
    fx.thinkBeam = FX.createThinkingBeam($('#ai-think-beam'));
    fx.trainThinkBeam = FX.createThinkingBeam($('#train-think-beam'));

    // 空状态 3D 大球交互：悬停切编织态、点击循环切换全部 9 种 3D 点阵形态
    const emptyOrbWrap = $('#empty-orb-wrap');
    if (emptyOrbWrap && fx.orbEmpty) {
      const orbModes = ['breathing', 'weaving', 'searching', 'solving', 'connecting', 'composing', 'shaping', 'listening', 'working'];
      let modeIdx = 0;
      emptyOrbWrap.addEventListener('pointerenter', () => {
        if (modeIdx === 0) fx.orbEmpty.setState('weaving');
      });
      emptyOrbWrap.addEventListener('pointerleave', () => {
        if (modeIdx === 0) fx.orbEmpty.setState('breathing');
      });
      emptyOrbWrap.addEventListener('click', () => {
        modeIdx = (modeIdx + 1) % orbModes.length;
        fx.orbEmpty.setState(orbModes[modeIdx]);
        FX.triggerDistortionWave(emptyOrbWrap, 'colorful', 'subtle');
      });
    }

    // MetalText：顶栏字标 + 四大阶段 Hero 主标题（所有按钮与徽章改用原生感液态玻璃材质）
    FX.attachMetal($('#brand-metal-text'), 'text');
    $$('.hero-metal-text').forEach(el => FX.attachMetal(el, 'text'));

    // HorizonBeam（VoiceGlow 风格）：键击脉冲涌动 + AI 处理游走极光带
    fx.studioHorizon = FX.createHorizonBeam($('#studio-bar'), { palette: 'colorful' });
    fx.exploreHorizon = FX.createHorizonBeam($('#explore-composer-card'), { palette: 'colorful' });
    fx.hfHorizon = FX.createHorizonBeam($('#hf-dock'), { palette: 'ocean' });
    fx.trainHorizon = FX.createHorizonBeam($('#step-sheet'), { palette: 'ocean' });
    fx.assetsHorizon = FX.createHorizonBeam($('#posttrain-launchpad'), { palette: 'ocean' });

    ['#goal-input', '#trigger-input', '#source-path'].forEach(sel => {
      $(sel)?.addEventListener('input', () => fx.studioHorizon?.pulse(0.78));
      $(sel)?.addEventListener('focus', () => fx.studioHorizon?.pulse(0.55));
    });
    $('#hf-search-input')?.addEventListener('input', () => fx.hfHorizon?.pulse(0.76));
    $('#hf-search-input')?.addEventListener('focus', () => fx.hfHorizon?.pulse(0.52));
    $('#step-output-input')?.addEventListener('input', () => fx.trainHorizon?.pulse(0.85));
    $('#step-output-input')?.addEventListener('focus', () => fx.trainHorizon?.pulse(0.55));

    // 真实 WebGL2 光学液态玻璃导航（GlassTabs 滑行透镜折射文字；无 WebGL2 时优雅降级为 LiquidGooey）
    const navEl = $('#main-nav');
    fx.liquidNav = (LG && LG.supported ? LG.createGlassTabs(navEl) : null) || FX.createLiquidTabs(navEl);
    if (fx.liquidNav && navEl && !navEl.classList.contains('has-glass-tabs')) navEl.classList.add('has-liquid');

    const filterEl = $('#filter-tabs');
    fx.liquidFilter = (LG && LG.supported ? LG.createGlassTabs(filterEl) : null) || FX.createLiquidTabs(filterEl);
    if (fx.liquidFilter && filterEl && !filterEl.classList.contains('has-glass-tabs')) filterEl.classList.add('has-liquid');

    const ptNavEl = $('#pt-steps-nav');
    fx.liquidPtSteps = (LG && LG.supported ? LG.createGlassTabs(ptNavEl) : null) || FX.createLiquidTabs(ptNavEl);
    if (fx.liquidPtSteps && ptNavEl && !ptNavEl.classList.contains('has-glass-tabs')) ptNavEl.classList.add('has-liquid');

    // 启动全局单例 WebGL2 Liquid Glass 光学按钮与状态栏引擎（复刻 liquidglass.onemorethink.dev）
    LG?.init();
  }

  function setAiWorking(active) {
    fx.topbarBot?.setState(active ? 'working' : 'default');
    fx.brainBot?.setState(active ? 'working' : 'default');
  }

  function setGoalBeamBusy(busy) {
    const wrap = $('#goal-bb-wrap');
    if (wrap) {
      wrap.dataset.bbSize = busy ? 'line' : 'pulse-outside';
      wrap.dataset.bbActive = (busy || !!state.session) ? 'true' : 'false';
    }
    fx.studioHorizon?.setProcessing(busy);
  }

  function setTrainCardBusy(busy) {
    const badge = $('#step-orb-badge');
    if (badge) badge.hidden = !busy;
    fx.orbTrain?.setPaused(!busy);
    fx.diagBot?.setState(busy ? 'working' : 'default');
    fx.trainHorizon?.setProcessing(busy);
    setAiWorking(busy);
  }

  function setBrainScanBusy(busy) {
    const orbEl = $('#orb-brain-scan');
    if (orbEl) orbEl.hidden = !busy;
    fx.orbBrainScan?.setPaused(!busy);
    setAiWorking(busy);
  }

  function isDarkTheme() {
    return (document.documentElement.dataset.theme || 'dark') !== 'light';
  }

  function applyTheme(theme, withWave = false) {
    const next = theme === 'light' ? 'light' : 'dark';
    if (withWave) FX?.triggerDistortionWave($('#theme-toggle'), 'colorful', 'full');
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('loomtrain_theme', next); } catch (_) {}
    const icon = $('#theme-icon');
    if (icon) icon.textContent = next === 'dark' ? '☀' : '☾';
    const metaTheme = $('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', next === 'dark' ? '#090b10' : '#f5f4f0');
    FX?.setTheme(next);
    LG?.setTheme(next);
    if (state.activeStage === 'platform') renderFocusRuler();
    if (state.activeStage === 'train') { drawPipelineCurves(); drawLossCurve(); }
    if (state.activeStage === 'assets') {
      fx.liquidPtSteps?.syncSize();
      const activePtBtn = $('#pt-steps-nav .seg-btn.active');
      if (activePtBtn) moveSegCapsule('#pt-steps-nav', '#pt-steps-capsule', activePtBtn, false);
    }
  }

  const savedTheme = (() => {
    try { return localStorage.getItem('loomtrain_theme') || 'dark'; } catch (_) { return 'dark'; }
  })();
  const themeBtn = $('#theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => applyTheme(isDarkTheme() ? 'light' : 'dark', true));
  }

  // ==================== 减弱动效监听与切换 ====================
  function applyReducedMotion(on) {
    state.reducedMotion = !!on;
    document.body.classList.toggle('reduced-motion', state.reducedMotion);
    const btn = $('#reduce-toggle');
    if (btn) btn.setAttribute('aria-pressed', String(state.reducedMotion));
    FX?.setReducedMotion(state.reducedMotion);
    LG?.setReducedMotion(state.reducedMotion);
    if (state.reducedMotion) {
      $$('.tilt-card').forEach(c => { c.style.transform = ''; });
    }
  }

  $('#reduce-toggle').addEventListener('click', () => applyReducedMotion(!state.reducedMotion));
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => applyReducedMotion(e.matches));
  initLibrariesFX();
  applyTheme(savedTheme);
  applyReducedMotion(state.reducedMotion);

  // ==================== 6 语种切换胶囊与浮层控制器 ====================
  function initLangSwitcher() {
    const wrap = $('#lang-switcher-wrap');
    const btn = $('#lang-switcher-btn');
    const menu = $('#lang-menu');
    if (!wrap || !btn || !menu || !I18N) return;

    // 将语言菜单移出 .topbar 的 backdrop-filter 根容器，确保真正的雾化玻璃背景模糊对下方页面文字生效
    if (menu.parentElement !== document.body) {
      document.body.appendChild(menu);
    }

    const positionLangMenu = () => {
      const r = btn.getBoundingClientRect();
      const menuW = Math.max(menu.offsetWidth || 176, 176);
      const left = Math.min(window.innerWidth - menuW - 12, Math.max(12, r.right - menuW));
      menu.style.top = `${Math.round(r.bottom + 9)}px`;
      menu.style.left = `${Math.round(left)}px`;
      menu.style.right = 'auto';
    };

    let closeTimer = null;
    const setMenuOpen = open => {
      clearTimeout(closeTimer);
      btn.setAttribute('aria-expanded', String(open));
      if (open) {
        FX?.hideTip?.();
        menu.hidden = false;
        positionLangMenu();
        menu.offsetHeight; // 触发弹簧入场过渡
        menu.classList.add('is-open');
      } else {
        menu.classList.remove('is-open');
        closeTimer = setTimeout(() => {
          if (btn.getAttribute('aria-expanded') !== 'true') menu.hidden = true;
        }, state.reducedMotion ? 20 : 180);
      }
    };

    window.addEventListener('resize', () => {
      if (!menu.hidden) positionLangMenu();
    });
    window.addEventListener('scroll', () => {
      if (!menu.hidden) positionLangMenu();
    }, { passive: true });

    btn.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = btn.getAttribute('aria-expanded') !== 'true';
      setMenuOpen(willOpen);
    });

    $$('.lang-option', menu).forEach(opt => {
      opt.addEventListener('click', () => {
        const code = opt.dataset.lang || 'zh-CN';
        setMenuOpen(false);
        if (code !== I18N.getLang()) {
          FX?.triggerDistortionWave(btn, 'ocean', 'subtle');
          I18N.setLang(code);
          const info = I18N.getInfo();
          pushToast(I18N.t('langSwitchedToast'), `${info.native} (${info.short})`, 'ok');
        }
      });
    });

    document.addEventListener('pointerdown', e => {
      if (!wrap.contains(e.target) && !menu.contains(e.target) && btn.getAttribute('aria-expanded') === 'true') {
        setMenuOpen(false);
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') {
        setMenuOpen(false);
        btn.focus();
      }
    });

    I18N.onChange(() => {
      syncTopbarBrain();
      renderBrainModal();
      if (!$('#brain-model-panel')?.hidden && state.pendingSubProvider) {
        renderModelPanel(state.pendingSubProvider);
      }
      if (!$('#brain-install-prompt')?.hidden && pendingInstallHarness) {
        openInstallPrompt(pendingInstallHarness);
      }
      syncPlatformUI();
      syncBaseModelUI();
      syncFactsBar();
      renderMachineAssetsCard();
      if (typeof renderProjectsListGlobal === 'function') renderProjectsListGlobal();
      if (typeof renderExploreDirections === 'function') renderExploreDirections();
      if (typeof updateExploreGhostUI === 'function') updateExploreGhostUI();
      if (typeof syncExploreModelPicker === 'function') syncExploreModelPicker();
      if (typeof updateBatchBar === 'function') updateBatchBar();
      if (typeof renderPostTrainUI === 'function') renderPostTrainUI();
      updatePipelineNodes();
      updateConcentricRings();
      renderFocusRuler();
      requestAnimationFrame(() => {
        fx.liquidNav?.syncSize();
        fx.liquidFilter?.syncSize();
        fx.liquidPtSteps?.syncSize();
        const activeNavBtn = $(`#main-nav .seg-btn[data-stage="${state.activeStage}"]`);
        if (activeNavBtn) moveSegCapsule('#main-nav', '#main-nav-capsule', activeNavBtn, false);
        const activeFilterBtn = $(`#filter-tabs .seg-btn[data-filter="${state.filter}"]`);
        if (activeFilterBtn) moveSegCapsule('#filter-tabs', '#filter-capsule', activeFilterBtn, false);
        const activePtBtn = $('#pt-steps-nav .seg-btn.active');
        if (activePtBtn) moveSegCapsule('#pt-steps-nav', '#pt-steps-capsule', activePtBtn, false);
        FX?.redrawMetal();
        FX?.refreshTip?.();
        LG?.markAllDirty();
      });
    });

    // 首次启动按上次保存的语言应用全部 UI 文案
    I18N.applyStaticDOM();
    requestAnimationFrame(() => {
      fx.liquidNav?.syncSize();
      FX?.redrawMetal();
      LG?.markAllDirty();
    });
  }
  initLangSwitcher();

  // ==================== 2.1 灵动岛式自适应状态胶囊 ====================
  let islandTimer = null;
  function setIsland(status, text, meta = '') {
    const island = $('#dynamic-island');
    const textEl = $('#island-text');
    const metaEl = $('#island-meta');
    if (!island) return;
    island.classList.add('morphing');
    clearTimeout(islandTimer);
    islandTimer = setTimeout(() => {
      island.dataset.state = status;
      textEl.dataset.i18nOrig = text;
      const shownText = I18N ? I18N.translateText(text) : text;
      textEl.textContent = shownText;
      metaEl.textContent = meta;
      island.dataset.tip = meta ? `${text} · ${meta}` : text;
      island.classList.remove('morphing');
      if (fx.orbIsland) {
        const modeMap = {
          busy: ['working', { r: 91, g: 140, b: 255 }],
          ok: ['breathing', { r: 52, g: 211, b: 153 }],
          warn: ['solving', { r: 251, g: 191, b: 36 }],
          error: ['connecting', { r: 248, g: 113, b: 113 }],
          idle: ['breathing', null],
        };
        const [st, tint] = modeMap[status] || modeMap.idle;
        fx.orbIsland.setState(st);
        fx.orbIsland.setTint(tint);
      }
    }, state.reducedMotion ? 30 : 95);
  }

  // ==================== 2.3 景深叠放通知栈 ====================
  let deckHovered = false;
  const deckEl = $('#toast-deck');
  deckEl.addEventListener('mouseenter', () => { deckHovered = true; layoutToasts(); });
  deckEl.addEventListener('mouseleave', () => { deckHovered = false; layoutToasts(); });

  function pushToast(title, msg, kind = 'info') {
    const id = Math.random().toString(36).slice(2);
    const el = document.createElement('div');
    el.className = `toast-item ${kind}`;
    const tTitle = I18N ? I18N.translateTip(title) : title;
    const tMsg = I18N ? I18N.translateTip(msg) : msg;
    el.innerHTML = `<strong>${escapeHtml(tTitle)}</strong><span>${escapeHtml(tMsg)}</span>`;
    deckEl.appendChild(el);
    state.toasts.unshift({ id, el });
    if (state.toasts.length > 3) {
      const old = state.toasts.pop();
      old.el.remove();
    }
    requestAnimationFrame(layoutToasts);
    setTimeout(() => {
      const idx = state.toasts.findIndex(t => t.id === id);
      if (idx !== -1) {
        const [removed] = state.toasts.splice(idx, 1);
        removed.el.style.opacity = '0';
        removed.el.style.transform = 'translateY(14px) scale(0.92)';
        setTimeout(() => removed.el.remove(), 260);
        layoutToasts();
      }
    }, 4200);
  }

  function layoutToasts() {
    const scales = [1.0, 0.93, 0.86];
    const opacities = [1, 0.82, 0.58];
    state.toasts.forEach((t, i) => {
      const s = deckHovered ? 1 : (scales[i] ?? 0.86);
      const y = deckHovered ? -i * 76 : -i * 11;
      t.el.style.zIndex = String(10 - i);
      t.el.style.opacity = String(deckHovered ? 1 : (opacities[i] ?? 0.4));
      t.el.style.transform = `translateY(${y}px) scale(${s})`;
    });
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  // 安全零依赖轻量 Markdown 渲染器（支持行内代码胶囊、加粗、斜体、小标题与列表，严格先转义防 XSS）
  function renderSafeMarkdown(rawText) {
    const src = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
    if (!src) return '';
    const formatInline = line => {
      let s = escapeHtml(line);
      s = s.replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>');
      s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
      return s;
    };
    const lines = src.split('\n');
    const blocks = [];
    let listType = null;
    let listItems = [];
    const flushList = () => {
      if (!listType || !listItems.length) return;
      blocks.push(`<${listType}>${listItems.map(li => `<li>${li}</li>`).join('')}</${listType}>`);
      listType = null;
      listItems = [];
    };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushList();
        continue;
      }
      const hMatch = line.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) {
        flushList();
        blocks.push(`<h4 class="md-h">${formatInline(hMatch[1])}</h4>`);
        continue;
      }
      const ulMatch = line.match(/^(?:[-*•·])\s+(.+)$/);
      if (ulMatch) {
        if (listType !== 'ul') { flushList(); listType = 'ul'; }
        listItems.push(formatInline(ulMatch[1]));
        continue;
      }
      const olMatch = line.match(/^\d+[.、)]\s+(.+)$/);
      if (olMatch) {
        if (listType !== 'ol') { flushList(); listType = 'ol'; }
        listItems.push(formatInline(olMatch[1]));
        continue;
      }
      flushList();
      blocks.push(`<p>${formatInline(line)}</p>`);
    }
    flushList();
    return blocks.join('');
  }

  // 通用真实 SSE 流式请求器（支持实时进度推送与 AbortController + 服务端任务取消）
  function generateTaskId(prefix = 'task') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  async function cancelServerTask(taskId) {
    if (!taskId || state.offlineMode) return;
    try {
      await fetch('/api/tasks/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task_id: taskId }),
      });
    } catch (_) {}
  }

  async function apiStream(url, body, handlers = {}, signal = null) {
    if (state.offlineMode) {
      throw new Error('SSE_UNAVAILABLE');
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body || {}),
      signal,
    });
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok) {
      let msg = `请求失败 (${res.status})`;
      try {
        const j = await res.json();
        if (j && j.error) msg = j.error;
      } catch (_) {}
      if (res.status === 404 || /Unknown route/i.test(msg)) {
        throw new Error('SSE_UNAVAILABLE');
      }
      throw new Error(msg);
    }
    if (!ctype.includes('text/event-stream') || !res.body) {
      return await res.json();
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let donePayload = null;
    let streamError = null;
    let streamCancelled = false;

    const dispatchBlock = rawBlock => {
      const lines = rawBlock.split('\n');
      let evName = 'message';
      const dataLines = [];
      for (const l of lines) {
        if (l.startsWith('event:')) evName = l.slice(6).trim();
        else if (l.startsWith('data:')) dataLines.push(l.slice(5).trim());
      }
      if (!dataLines.length) return;
      let parsed = null;
      try { parsed = JSON.parse(dataLines.join('\n')); } catch (_) { parsed = { raw: dataLines.join('\n') }; }
      if (evName === 'start' && handlers.onStart) handlers.onStart(parsed);
      else if (evName === 'phase' && handlers.onPhase) handlers.onPhase(parsed);
      else if (evName === 'progress' && handlers.onProgress) handlers.onProgress(parsed);
      else if (evName === 'done') donePayload = parsed;
      else if (evName === 'cancelled') streamCancelled = true;
      else if (evName === 'error') streamError = (parsed && parsed.error) || '流式任务执行失败';
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let sep;
          while ((sep = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, sep).trim();
            buffer = buffer.slice(sep + 2);
            if (block) dispatchBlock(block);
          }
        }
        if (done) break;
      }
      if (buffer.trim()) dispatchBlock(buffer.trim());
    } catch (readErr) {
      if (readErr && readErr.name === 'AbortError') {
        const ce = new Error('已取消当前任务');
        ce.isCancelled = true;
        throw ce;
      }
      throw readErr;
    }

    if (streamCancelled) {
      const ce = new Error('已取消当前任务');
      ce.isCancelled = true;
      throw ce;
    }
    if (streamError) throw new Error(streamError);
    if (donePayload !== null) return donePayload;
    throw new Error('流式连接提前结束');
  }

  // ==================== 1.7 弹性共享标签胶囊 / LiquidGooey 液态导航 ====================
  function moveSegCapsule(containerSel, capsuleSel, targetBtn, animate = true) {
    if (containerSel === '#main-nav' && fx.liquidNav) {
      fx.liquidNav.moveTo(targetBtn, animate);
      return;
    }
    if (containerSel === '#filter-tabs' && fx.liquidFilter) {
      fx.liquidFilter.moveTo(targetBtn, animate);
      return;
    }
    if (containerSel === '#pt-steps-nav' && fx.liquidPtSteps) {
      fx.liquidPtSteps.moveTo(targetBtn, animate);
      return;
    }
    const container = $(containerSel);
    const capsule = $(capsuleSel);
    if (!container || !capsule || !targetBtn) return;
    const cRect = container.getBoundingClientRect();
    const bRect = targetBtn.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(container).paddingLeft) || 4;
    const x = bRect.left - cRect.left - pad;
    const w = bRect.width;

    if (!animate || state.reducedMotion) {
      capsule.style.transition = animate ? '' : 'none';
      capsule.style.width = `${w}px`;
      capsule.style.transform = `translateX(${x}px) scaleY(1)`;
      if (!animate) requestAnimationFrame(() => { capsule.style.transition = ''; });
      return;
    }

    // 弹性途中轻微横向伸展与 15% 高度压缩，到达后回弹落位
    capsule.style.width = `${w}px`;
    capsule.style.transform = `translateX(${x}px) scaleY(0.85)`;
    clearTimeout(capsule._t);
    capsule._t = setTimeout(() => {
      capsule.style.transform = `translateX(${x}px) scaleY(1)`;
    }, 110);
  }

  function hasSelectedBaseModel() {
    return !!(state.ctx.base_model_repo || '').trim();
  }

  function triggerGateNudge(el) {
    if (!el || state.reducedMotion) return;
    el.classList.remove('is-nudge');
    void el.offsetWidth;
    el.classList.add('is-nudge');
    clearTimeout(el._nudgeT);
    el._nudgeT = setTimeout(() => el.classList.remove('is-nudge'), 380);
  }

  function blockTrainWithoutBase(sourceEl = null) {
    const navTrainBtn = $('#main-nav .seg-btn[data-stage="train"]');
    triggerGateNudge(sourceEl || navTrainBtn);
    if (state.activeStage === 'platform') {
      triggerGateNudge($('#platform-model-bar'));
    }
    pushToast('请先选择基座', '尚未选择训练基座，请先在「02 基座」挑选或检索模型后再进入训练阶段', 'info');
  }

  // 主导航切换（零撕裂、零掉帧：保护顶栏弹簧滑行、复用已渲染卡片、仅局部刷新新阶段玻璃控件）
  function switchStage(stageId) {
    if (stageId === 'train' && !hasSelectedBaseModel()) {
      blockTrainWithoutBase();
      return false;
    }
    if (state.activeStage === stageId) return;
    state.activeStage = stageId;
    $$('#main-nav .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.stage === stageId));
    const activeBtn = $(`#main-nav .seg-btn[data-stage="${stageId}"]`);
    moveSegCapsule('#main-nav', '#main-nav-capsule', activeBtn, true);

    let activeStageEl = null;
    $$('.stage').forEach(sec => {
      const show = sec.dataset.stage === stageId;
      sec.hidden = !show;
      sec.classList.toggle('active', show);
      if (show) activeStageEl = sec;
    });

    if (stageId === 'explore') {
      if (typeof syncExploreHardwareBadge === 'function') syncExploreHardwareBadge();
      if (typeof syncExploreModelPicker === 'function') syncExploreModelPicker();
      if (typeof updateExploreGhostUI === 'function') updateExploreGhostUI();
    }
    if (stageId === 'models') {
      syncBaseModelUI();
      if (!state.hfModels.length) {
        loadHfModels(state.hfQuery, state.hfCategory);
      } else if (!$('#hf-model-grid')?.children.length) {
        renderHfModelGrid();
      }
    }
    if (stageId === 'platform') {
      syncPlatformUI();
      syncBaseModelUI();
      requestAnimationFrame(renderFocusRuler);
    }
    if (activeStageEl) {
      requestAnimationFrame(() => LG?.refreshSubtree(activeStageEl));
    }
    if (stageId === 'train') {
      syncFactsBar();
      loadTrainStep(state.currentTrainStep, 0);
      requestAnimationFrame(() => {
        drawPipelineCurves();
        drawLossCurve();
        updateConcentricRings();
      });
    }
    if (stageId === 'assets') {
      refreshPresetsAndAssets();
      if (typeof refreshPostTrainPlan === 'function') refreshPostTrainPlan();
      requestAnimationFrame(() => {
        fx.liquidPtSteps?.syncSize();
        const activePtBtn = $('#pt-steps-nav .seg-btn.active');
        if (activePtBtn) moveSegCapsule('#pt-steps-nav', '#pt-steps-capsule', activePtBtn, false);
      });
    }
    // 仅翻译当前激活阶段并延后一拍刷新金属字标，确保顶栏胶囊滑行首帧 0 阻塞
    requestAnimationFrame(() => {
      if (activeStageEl && I18N && I18N.getLang && I18N.getLang() !== 'zh-CN') {
        I18N.translateDynamicSubtree(activeStageEl);
      }
      requestAnimationFrame(() => FX?.redrawMetal());
    });
  }

  $$('#main-nav .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchStage(btn.dataset.stage);
    });
  });

  // ==================== 2.2 按钮原地变形闭环 ====================
  async function runMorphAction(btn, fn, doneText = null) {
    const origW = btn.getBoundingClientRect().width;
    const labelEl = $('.btn-label', btn);
    const origLabel = labelEl ? labelEl.textContent : '';
    btn.style.width = `${origW}px`;
    btn.disabled = true;
    btn.classList.remove('is-done');
    btn.classList.add('is-loading');

    try {
      const res = await fn();
      btn.classList.remove('is-loading');
      btn.style.width = `${origW}px`;
      btn.classList.add('is-done');
      if (doneText && labelEl) labelEl.textContent = doneText;
      setTimeout(() => {
        btn.classList.remove('is-done');
        btn.style.width = '';
        if (labelEl) labelEl.textContent = origLabel;
        btn.disabled = false;
      }, 1150);
      return res;
    } catch (err) {
      btn.classList.remove('is-loading', 'is-done');
      btn.style.width = '';
      btn.disabled = false;
      throw err;
    }
  }

  // ==================== 2.4 等宽滚轮数字动画 ====================
  function animateNumber(el, targetVal, suffix = '') {
    if (!el) return;
    const from = parseFloat(el.dataset.num || el.textContent) || 0;
    const to = Number(targetVal) || 0;
    el.dataset.num = String(to);
    if (state.reducedMotion || from === to) {
      el.textContent = `${to}${suffix}`;
      return;
    }
    const start = performance.now();
    const dur = 260;
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = Math.round(from + (to - from) * eased);
      el.textContent = `${cur}${suffix}`;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // ==================== 阶段 05：首次启动硬件探测、永久锁定与全动态部署卡片 ====================
  const MACHINE_PROFILE_KEY = 'loomtrain_machine_profile_v1';
  const MACHINE_PREVIEW_SAMPLES = {
    nvidia_24g: { os: 'Windows', chip: 'Intel Core i9-14900K', ram_gb: 64, gpu_name: 'NVIDIA RTX 4090', gpu_vendor: 'nvidia', vram_gb: 24, is_apple_silicon: false },
    nvidia_12g: { os: 'Windows', chip: 'AMD Ryzen 7 7800X3D', ram_gb: 32, gpu_name: 'NVIDIA RTX 4070', gpu_vendor: 'nvidia', vram_gb: 12, is_apple_silicon: false },
    nvidia_8g: { os: 'Windows', chip: 'Intel Core i5-13600K', ram_gb: 16, gpu_name: 'NVIDIA RTX 4060', gpu_vendor: 'nvidia', vram_gb: 8, is_apple_silicon: false },
    apple_32g_plus: { os: 'Darwin', chip: 'Apple M3 Max', ram_gb: 64, gpu_name: 'Apple M3 Max', gpu_vendor: 'apple', vram_gb: 0, is_apple_silicon: true },
    apple_16g: { os: 'Darwin', chip: 'Apple M1', ram_gb: 16, gpu_name: 'Apple M1', gpu_vendor: 'apple', vram_gb: 0, is_apple_silicon: true },
    apple_8g: { os: 'Darwin', chip: 'Apple M2', ram_gb: 8, gpu_name: 'Apple M2', gpu_vendor: 'apple', vram_gb: 0, is_apple_silicon: true },
    amd_rocm: { os: 'Linux', chip: 'AMD Ryzen 9 7950X', ram_gb: 32, gpu_name: 'AMD Radeon RX 7900 XTX', gpu_vendor: 'amd', vram_gb: 24, is_apple_silicon: false },
    cpu_only: { os: 'Windows', chip: 'Intel Core Ultra 7', ram_gb: 16, gpu_name: '', gpu_vendor: 'intel', vram_gb: 0, is_apple_silicon: false },
  };

  function normalizeMachineProfile(raw, source = 'backend') {
    if (!raw || typeof raw !== 'object') return null;
    const osName = raw.os || 'Darwin';
    const chipRaw = String(raw.chip || 'Local Device').replace(/\(R\)|\(TM\)|CPU\s*@.*$/ig, '').replace(/\s{2,}/g, ' ').trim();
    const ramGb = Math.max(1, Number(raw.ram_gb) || 16);
    const gpuRaw = String(raw.gpu_name || '').replace(/^NVIDIA\s+GeForce\s+/i, 'NVIDIA ').trim();
    const isApple = Boolean(raw.is_apple_silicon) || (osName === 'Darwin' && /apple/i.test(chipRaw));
    const vendor = String(raw.gpu_vendor || (isApple ? 'apple' : (/nvidia|rtx|gtx/i.test(gpuRaw) ? 'nvidia' : (/amd|radeon/i.test(gpuRaw) ? 'amd' : 'unknown')))).toLowerCase();
    const vramGb = Math.max(0, Number(raw.vram_gb) || 0);

    let profileId = raw.profile_id || '';
    if (!profileId) {
      if (vendor === 'nvidia' && vramGb >= 20) profileId = 'nvidia_24g';
      else if (vendor === 'nvidia' && vramGb >= 10) profileId = 'nvidia_12g';
      else if (vendor === 'nvidia' && vramGb >= 6) profileId = 'nvidia_8g';
      else if (isApple && ramGb >= 32) profileId = 'apple_32g_plus';
      else if (isApple && ramGb >= 16) profileId = 'apple_16g';
      else if (isApple) profileId = 'apple_8g';
      else if (vendor === 'amd' && vramGb >= 12) profileId = 'amd_rocm';
      else profileId = 'cpu_only';
    }

    const displayTitle = raw.display_title || (
      (vendor === 'nvidia' || vendor === 'amd') && gpuRaw && vramGb > 0
        ? `${gpuRaw} · ${vramGb}GB VRAM`
        : `${chipRaw} · ${ramGb}GB`
    );

    const nowDate = new Date().toISOString().slice(0, 19).replace('T', ' ');
    return {
      schema_version: 2,
      locked: true,
      source: raw.source || source,
      detected_at: raw.detected_at || nowDate,
      profile_id: profileId,
      display_title: displayTitle,
      os: osName,
      chip: chipRaw,
      ram_gb: ramGb,
      gpu_name: gpuRaw,
      gpu_vendor: vendor,
      vram_gb: vramGb,
      is_apple_silicon: isApple,
      flux_local_advice: raw.flux_local_advice || '',
      deploy_cards: Array.isArray(raw.deploy_cards) ? raw.deploy_cards : null,
    };
  }

  function resolveLockedMachineProfile(incomingRaw = null, incomingSource = 'backend') {
    // 仅供预览验证不同硬件档位（绝不覆盖本机已锁定的真实硬件档案）
    const previewKey = new URLSearchParams(window.location.search).get('preview_hw');
    if (previewKey && MACHINE_PREVIEW_SAMPLES[previewKey]) {
      return normalizeMachineProfile(MACHINE_PREVIEW_SAMPLES[previewKey], 'preview');
    }

    let saved = null;
    try {
      const parsed = JSON.parse(localStorage.getItem(MACHINE_PROFILE_KEY) || 'null');
      if (parsed && parsed.schema_version === 2 && parsed.profile_id) {
        saved = parsed;
      }
    } catch (_) {}

    // 首次启动锁定后不再变更（仅当此前是离线浏览器降级猜测、而本次首次连上桌面端真实探测时升级一次并永久锁定）
    if (saved && (saved.source === 'backend' || incomingSource !== 'backend')) {
      return saved;
    }

    const normalized = normalizeMachineProfile(incomingRaw, incomingSource);
    if (normalized) {
      try {
        localStorage.setItem(MACHINE_PROFILE_KEY, JSON.stringify(normalized));
      } catch (_) {}
      return normalized;
    }
    return saved;
  }

  function renderMachineAssetsCard() {
    if (!state.machine) return;
    const loc = I18N && I18N.getMachineLocalized ? I18N.getMachineLocalized(state.machine) : null;
    const title = (loc && loc.displayTitle) || state.machine.display_title || `${state.machine.chip} · ${state.machine.ram_gb}GB`;
    const advice = (loc && loc.advice) || state.machine.flux_local_advice || '';
    const tipTitle = (loc && loc.tipTitle) || `${title} 硬件建议`;
    const tipMeta = (loc && loc.tipMeta) || '首次启动已探测并永久锁定';
    const cards = (loc && loc.cards && loc.cards.length) ? loc.cards : (state.machine.deploy_cards || []);

    const chipEl = $('#machine-chip-tag');
    if (chipEl) chipEl.textContent = title;
    const advEl = $('#machine-advice');
    if (advEl) advEl.textContent = advice;
    const mOrb = $('#machine-advice-orb');
    if (mOrb) {
      mOrb.dataset.tipTitle = tipTitle;
      mOrb.dataset.tip = advice;
      mOrb.dataset.tipMeta = tipMeta;
    }

    if (typeof renderLocalRuntimeCardsGlobal === 'function') {
      renderLocalRuntimeCardsGlobal();
    } else {
      const wrap = $('#deploy-cards');
      if (wrap && cards.length) {
        wrap.innerHTML = cards.map(c => {
          const kind = c.tag_kind === 'ok' ? 'ok' : 'accent';
          return `
            <div class="deploy-mini" tabindex="0"
              data-tip-title="${escapeHtml(c.tip_title || c.title)}"
              data-tip="${escapeHtml(c.tip || '')}"
              data-tip-meta="${escapeHtml(c.tip_meta || '')}">
              <strong>${escapeHtml(c.title || '')}</strong>
              <span class="tag ${kind}">${escapeHtml(c.tag || '')}</span>
            </div>
          `;
        }).join('');
        requestAnimationFrame(() => LG?.refreshSubtree(wrap));
      }
    }
    FX?.refreshTip?.();
  }

  // 若本机已在本应用首次打开时锁定过硬件档案，启动即刻零闪烁渲染
  state.machine = resolveLockedMachineProfile(null, 'cache');
  if (state.machine) {
    renderMachineAssetsCard();
  }

  // ==================== 阶段 01：素材扫描、清洗与 FLIP 筛选 ====================
  async function refreshPresetsAndAssets() {
    try {
      const data = await api('/api/presets');
      state.presets = data.presets || [];
      if (Array.isArray(data.projects)) {
        state.projects = data.projects;
        if (typeof renderProjectsListGlobal === 'function') renderProjectsListGlobal();
      }
      if (data.explore_save_dir && typeof applyExploreSaveDirData === 'function') {
        applyExploreSaveDirData(data.explore_save_dir);
      }
      if (typeof applyVaultBootstrapData === 'function' && (Array.isArray(data.vault_models) || data.vault_display)) {
        applyVaultBootstrapData(data);
      }
      state.platforms = data.platforms || {};
      if (Array.isArray(data.curated_models) && data.curated_models.length) {
        state.curatedModels = data.curated_models;
        if (!state.hfModels.length) {
          state.hfModels = state.curatedModels.slice();
          renderHfModelGrid();
        }
      }
      state.machine = resolveLockedMachineProfile(data.machine || null, state.offlineMode ? 'browser' : 'backend');
      if (data.brain) {
        state.brain = data.brain;
        syncTopbarBrain();
        renderBrainModal();
        // 首次访问时像 Ollama 欢迎页一样弹出接入面板（可随时跳过或顶栏切换）
        if (!localStorage.getItem('loomtrain_brain_onboarded')) {
          openBrainModal();
        }
      }

      // 渲染极简单行快捷数据集芯片（完整徽章/张数/路径全部转入丝滑悬浮浮层）
      const chipsWrap = $('#preset-chips');
      chipsWrap.innerHTML = '';
      $('#preset-count-hint').textContent = state.offlineMode ? '离线' : String(state.presets.length);
      if (state.offlineMode) {
        $('#source-path').placeholder = '离线模式请直接点「文件夹」或「上传 / 拖入」';
        setIsland('ok', '离线就绪', '单文件版');
      }
      state.presets.forEach(p => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-chip';
        btn.dataset.tipTitle = p.title;
        btn.dataset.tip = `${p.badge || '本地数据集'}${p.count ? ` · 共 ${p.count} 张` : ''}${p.suggested_goal ? `\n参考风格：${p.suggested_goal}` : ''}`;
        if (p.path && !p.path.startsWith('__')) btn.dataset.tipMeta = p.path.split('/').slice(-2).join('/');
        btn.innerHTML = `<strong>${escapeHtml(p.title)}</strong>${p.count ? `<span class="chip-cnt">${p.count}</span>` : ''}${p.custom_dir ? '<span class="chip-del" title="取消收藏此目录" aria-label="移除收藏">×</span>' : ''}`;
        if (p.custom_dir) {
          $('.chip-del', btn)?.addEventListener('click', async ev => {
            ev.stopPropagation();
            try {
              await api('/api/presets/dirs/remove', { path: p.custom_dir });
              pushToast('已移除收藏目录', p.title, 'info');
              refreshPresetsAndAssets();
            } catch (err) {
              pushToast('移除失败', err.message, 'err');
            }
          });
        }
        btn.addEventListener('click', async () => {
          $$('.preset-chip').forEach(c => c.classList.remove('active'));
          btn.classList.add('active');
          $('#preset-ribbon-wrap')?.classList.remove('is-expanded');
          $('#btn-toggle-presets')?.setAttribute('aria-expanded', 'false');
          btn.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
          FX?.triggerDistortionWave(btn, 'ocean', 'subtle');
          fx.studioHorizon?.pulse(0.9);
          if (p.path === '__offline_demo__') {
            const demoSess = await window.LoomOfflineEngine.createDemoSession();
            loadSessionIntoUI(demoSess);
            setIsland('ok', `已载入演示包 (${demoSess.total} 张)`, '离线模式');
            return;
          }
          if (p.path === '__offline_folder__') {
            $('#folder-input').click();
            return;
          }
          $('#source-path').value = p.path;
          scanPath(p.path);
        });
        chipsWrap.appendChild(btn);
      });

      // 渲染阶段 05 资产页与阶段 00 硬件适配标签（按首次启动锁定的本机硬件档案全动态渲染并随语言实时切换）
      if (state.machine) {
        renderMachineAssetsCard();
        if (typeof renderExploreDirections === 'function') renderExploreDirections();
      }
      const expWrap = $('#exports-list');
      const exps = data.exports || [];
      if (!exps.length) {
        expWrap.innerHTML = '<p class="hint-text">暂无新导出的训练包。完成阶段 01 清洗并点击“打包精选”后会自动出现在这里。</p>';
      } else {
        expWrap.innerHTML = exps.map(e => `
          <div class="export-row">
            <div>
              <strong>${escapeHtml(e.filename)}</strong>
              <span>${e.size_mb} MB · ${escapeHtml(e.mtime)}</span>
            </div>
            <button type="button" class="btn ghost sm" data-copy-path="${escapeHtml(e.path)}">复制路径</button>
          </div>
        `).join('');
        $$('[data-copy-path]', expWrap).forEach(b => {
          b.addEventListener('click', () => {
            navigator.clipboard?.writeText(b.dataset.copyPath);
            pushToast('已复制导出路径', b.dataset.copyPath, 'ok');
          });
        });
      }
      I18N?.translateDynamicSubtree(expWrap);
      syncPlatformUI();
    } catch (err) {
      pushToast('加载本地资料失败', err.message, 'err');
    }
  }

  async function scanPath(pathStr) {
    if (!pathStr.trim()) {
      pushToast('请输入路径', '请填写本地文件夹或 .zip 路径，或直接点击快捷卡片', 'err');
      return;
    }
    setIsland('busy', '正在扫描素材并提取像素指纹...');
    try {
      const sess = await api('/api/scan', { path: pathStr.trim() });
      loadSessionIntoUI(sess);
      setIsland('ok', `已载入 ${sess.total} 张素材`, sess.name);
      pushToast('素材载入完成', `共 ${sess.total} 张，点击「一键大模型清洗」开始自动筛图`, 'ok');
    } catch (err) {
      setIsland('error', '素材扫描失败');
      pushToast('扫描失败', err.message, 'err');
    }
  }

  function loadSessionIntoUI(sess) {
    state.session = sess;
    state.multiSelectMode = false;
    state.lastSelectedId = null;
    state.selectedIds.clear();
    state.filter = 'all';
    state.suggestedGoal = '';
    state.suggestedTrigger = sess.trigger_word || '';
    state.triggerUserEdited = false;
    // 风格描述留空以浅色建议展示，独立触发词由大模型识别完成后自动默认填入
    $('#goal-input').value = '';
    $('#trigger-input').value = '';
    $('#trigger-input').classList.remove('is-ai-default');
    $('#goal-input').placeholder = `正在用 ${state.brain.active_brain?.label || '视觉引擎'} 识别素材视觉风格特征...`;
    $('#trigger-input').placeholder = '大模型生成触发词中...';

    $('#btn-ai-clean').disabled = false;
    $('#empty-state').hidden = true;
    $('#dataset-toolbar').hidden = false;
    $('#image-grid').hidden = false;
    setGoalBeamBusy(false);
    fx.studioHorizon?.pulse(0.95);
    $$('#filter-tabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === 'all'));
    requestAnimationFrame(() => moveSegCapsule('#filter-tabs', '#filter-capsule', $('#filter-tabs .seg-btn.active'), false));
    setMultiSelectMode(false);
    renderImageGrid(false);
    updateDatasetCounts();
    runAutoStyleAnalysis();
  }

  async function runAutoStyleAnalysis() {
    if (!state.session) return;
    const bar = $('#style-suggest-bar');
    const txt = $('#style-suggest-text');
    const tagsEl = $('#style-suggest-tags');
    const brainLabel = state.brain.active_brain?.label || '内置视觉引擎';
    bar.hidden = false;
    bar.classList.add('is-analyzing');
    txt.textContent = `正在用 ${brainLabel} 识别视觉风格…`;
    tagsEl.innerHTML = '';
    setIsland('busy', `正在识别视觉风格特征...`, brainLabel);
    setAiWorking(true);
    setGoalBeamBusy(true);
    fx.orbStyle?.setState('searching');
    fx.orbStyle?.setPaused(false);

    try {
      const res = await api('/api/analyze-style', {
        session_id: state.session.session_id,
        brain_cfg: state.brain.active_brain,
      });
      state.suggestedGoal = res.suggested_goal || '';
      state.suggestedTrigger = res.suggested_trigger || state.session.trigger_word || 'trgr_custom';

      // 风格描述保持浅色建议（留空即采用）；独立触发词在用户未手动改写时由大模型直接默认填入
      $('#goal-input').placeholder = state.suggestedGoal;
      $('#trigger-input').placeholder = state.suggestedTrigger;
      if (!state.triggerUserEdited) {
        $('#trigger-input').value = state.suggestedTrigger;
        $('#trigger-input').classList.add('is-ai-default');
      }

      const analyzedMsg = `已由 ${res.analyzed_by || brainLabel} 识别视觉特征并默认生成触发词 · 可直接修改或点下一步`;
      txt.textContent = analyzedMsg;
      bar.dataset.tipTitle = `风格识别 · ${res.analyzed_by || brainLabel}`;
      bar.dataset.tip = `${analyzedMsg}\n建议风格：${state.suggestedGoal}`;
      bar.dataset.tipMeta = `触发词 ${state.suggestedTrigger}`;
      tagsEl.innerHTML = (res.visual_features || []).map(f => `<span>${escapeHtml(f)}</span>`).join('');
      setIsland('ok', `风格特征已识别 (${state.session.total} 张)`, state.suggestedTrigger);
    } catch (err) {
      state.suggestedGoal = state.session.name.replace(/[_-]+/g, ' ');
      state.suggestedTrigger = state.session.trigger_word || 'trgr_custom';
      $('#goal-input').placeholder = state.suggestedGoal;
      $('#trigger-input').placeholder = state.suggestedTrigger;
      if (!state.triggerUserEdited) {
        $('#trigger-input').value = state.suggestedTrigger;
        $('#trigger-input').classList.add('is-ai-default');
      }
      txt.textContent = '已回退本地默认建议并填入触发词 · 可直接点下一步';
      bar.dataset.tipTitle = '风格建议';
      bar.dataset.tip = txt.textContent;
    } finally {
      bar.classList.remove('is-analyzing');
      setAiWorking(false);
      setGoalBeamBusy(false);
      fx.orbStyle?.setPaused(true);
    }
  }

  // 按 Tab 键将浅色建议文字快速填入输入框微调
  $('#goal-input').addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.target.value.trim() && state.suggestedGoal) {
      e.preventDefault();
      e.target.value = state.suggestedGoal;
    }
  });
  $('#trigger-input').addEventListener('input', () => {
    state.triggerUserEdited = true;
    $('#trigger-input').classList.remove('is-ai-default');
  });
  $('#trigger-input').addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.target.value.trim() && state.suggestedTrigger) {
      e.preventDefault();
      e.target.value = state.suggestedTrigger;
      $('#trigger-input').classList.remove('is-ai-default');
    }
  });
  $('#btn-reanalyze-style').addEventListener('click', () => {
    state.triggerUserEdited = false;
    runAutoStyleAnalysis();
  });
  $('#btn-switch-brain-inline').addEventListener('click', () => openBrainModal());

  // Grok / Codex 指令坞展开与路径切换
  $('#btn-toggle-presets')?.addEventListener('click', () => {
    const wrap = $('#preset-ribbon-wrap');
    const btn = $('#btn-toggle-presets');
    if (!wrap || !btn) return;
    const expanded = wrap.classList.toggle('is-expanded');
    btn.setAttribute('aria-expanded', String(expanded));
    fx.studioHorizon?.pulse(0.65);
  });
  $('#btn-toggle-path')?.addEventListener('click', () => {
    const drawer = $('#path-import-wrap');
    const btn = $('#btn-toggle-path');
    if (!drawer || !btn) return;
    drawer.hidden = !drawer.hidden;
    btn.setAttribute('aria-expanded', String(!drawer.hidden));
    if (!drawer.hidden) {
      $('#source-path')?.focus();
      fx.studioHorizon?.pulse(0.65);
    }
  });

  $('#btn-scan-path').addEventListener('click', () => scanPath($('#source-path').value));
  $('#btn-bookmark-dir')?.addEventListener('click', async () => {
    const p = ($('#source-path')?.value || '').trim();
    if (!p) {
      pushToast('请先填写路径', '粘贴任意本地文件夹或 .zip 完整路径后再点击「收藏目录」', 'info');
      $('#source-path')?.focus();
      return;
    }
    try {
      await api('/api/presets/dirs/add', { path: p });
      pushToast('已收藏到快捷数据集', p, 'ok');
      refreshPresetsAndAssets();
    } catch (err) {
      pushToast('收藏目录失败', err.message, 'err');
    }
  });

  // 拖拽上传 + 文件夹直选支持（在线与离线均可直接用）
  const dropzone = $('#dropzone');
  const fileInput = $('#file-input');
  const folderInput = $('#folder-input');
  $('#btn-pick-folder').addEventListener('click', () => {
    // Android 手机端部分 WebView 不支持 webkitdirectory，自动切换为多选相册/文件选择器
    if (state.isAndroidApp || (state.isMobile && !('webkitdirectory' in folderInput))) {
      fileInput.click();
    } else {
      folderInput.click();
    }
  });
  folderInput.addEventListener('change', () => {
    if (folderInput.files?.length) handleFilesUpload(folderInput.files);
  });
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
  dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files?.length) handleFilesUpload(e.dataTransfer.files);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files?.length) handleFilesUpload(fileInput.files);
  });

  async function handleFilesUpload(fileList) {
    setIsland('busy', `正在本地解析 ${fileList.length} 个文件...`);
    try {
      if (state.offlineMode && window.LoomOfflineEngine) {
        const sess = await window.LoomOfflineEngine.scanLocalFiles(fileList);
        loadSessionIntoUI(sess);
        setIsland('ok', `已离线载入 ${sess.total} 张素材`, sess.name);
        pushToast('本地载入成功', `共解析 ${sess.total} 张素材（未上传任何云端），点击「一键大模型清洗」开始筛图`, 'ok');
        return;
      }
      const files = [];
      for (const f of Array.from(fileList).slice(0, 80)) {
        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
          reader.onerror = reject;
          reader.readAsDataURL(f);
        });
        files.push({ name: f.name, data_b64: b64 });
      }
      const sess = await api('/api/upload-base64', { name: files[0].name.replace(/\.[^.]+$/, ''), files });
      loadSessionIntoUI(sess);
      setIsland('ok', `上传并载入 ${sess.total} 张素材`);
      pushToast('上传成功', `已解析 ${sess.total} 张素材，可以开始一键清洗`, 'ok');
    } catch (err) {
      setIsland('error', '载入失败');
      pushToast('载入失败', err.message, 'err');
    }
  }

  // 一键大模型清洗（真实 SSE 逐张流式进度 + 可中途停止 + Libraries.dev 思考加载舞台）
  let cleanTimerId = null;
  let cleanStageTimers = [];
  let activeCleanTask = null;
  function clearCleanThinkingTimers() {
    if (cleanTimerId) { clearInterval(cleanTimerId); cleanTimerId = null; }
    cleanStageTimers.forEach(id => clearTimeout(id));
    cleanStageTimers = [];
  }

  $('#btn-cancel-clean')?.addEventListener('click', () => {
    if (!activeCleanTask) return;
    const { taskId, controller } = activeCleanTask;
    activeCleanTask = null;
    cancelServerTask(taskId);
    controller?.abort();
  });

  $('#btn-ai-clean').addEventListener('click', async () => {
    if (!state.session) return;
    const goal = $('#goal-input').value.trim() || state.suggestedGoal || state.session.name;
    const trigger = $('#trigger-input').value.trim() || state.suggestedTrigger || state.session.trigger_word;
    const activeBrain = state.brain.active_brain || { provider: 'builtin' };
    const brainName = activeBrain.label || 'AI 引擎';
    const totalCount = state.session.total || state.session.items.length || 0;

    const streamBox = $('#ai-stream-box');
    const thinkToggle = $('#ai-think-toggle');
    const thinkSummary = $('#ai-think-summary');
    const thinkPhase = $('#ai-think-phase');
    const thinkTimer = $('#ai-think-timer');
    const thinkBeamCanvas = $('#ai-think-beam');
    const thinkBody = $('#ai-think-body');
    const imageGrid = $('#image-grid');
    const cancelBtn = $('#btn-cancel-clean');

    clearCleanThinkingTimers();
    streamBox.hidden = false;
    streamBox.classList.add('is-thinking');
    streamBox.dataset.bbActive = 'true';
    thinkToggle.setAttribute('aria-expanded', 'true');
    thinkBody.classList.remove('collapsed');
    if (cancelBtn) cancelBtn.hidden = false;

    const goalWrap = $('#goal-bb-wrap');
    if (goalWrap) goalWrap.dataset.bbActive = 'false';

    thinkSummary.textContent = `${brainName} 正在按「${goal.slice(0, 26)}」清洗并筛选素材…`;
    if (thinkTimer) {
      thinkTimer.hidden = false;
      thinkTimer.classList.remove('is-done');
      thinkTimer.textContent = '0.0s';
    }
    if (thinkBeamCanvas) thinkBeamCanvas.hidden = false;
    fx.thinkBeam?.setActive(true);
    imageGrid?.classList.add('is-ai-scanning');

    const stages = [
      { orb: 'searching', tint: { r: 91, g: 140, b: 255 }, badge: '像素初筛', text: `读取 ${totalCount} 张素材分辨率、像素方差与清晰度指标` },
      { orb: 'solving', tint: { r: 158, g: 112, b: 255 }, badge: '感知去重', text: '计算 dHash 感知指纹，排查重复构图与异常空白帧' },
      { orb: 'weaving', tint: { r: 237, g: 82, b: 168 }, badge: '语义质检', text: `调用 ${brainName} 对齐目标视觉风格并逐张评分分级` },
      { orb: 'composing', tint: { r: 36, g: 214, b: 184 }, badge: '重写描述', text: `统一注入触发词 ${trigger} 并整理训练 Caption 语义` },
    ];

    thinkBody.innerHTML = `<div class="think-stage-list">${stages.map((st, idx) => `
      <div class="think-stage-row ${idx === 0 ? 'is-active' : 'is-pending'}" data-stage-idx="${idx}">
        <span class="think-stage-dot" aria-hidden="true"></span>
        <span class="think-stage-text">${escapeHtml(st.text)}</span>
      </div>`).join('')}</div>`;

    const applyStage = (idx, liveText = null, liveBadge = null) => {
      const clamped = Math.max(0, Math.min(stages.length - 1, idx));
      const st = stages[clamped];
      if (!st) return;
      fx.orbClean?.setState(st.orb);
      fx.orbClean?.setTint(st.tint);
      if (thinkPhase) {
        thinkPhase.hidden = false;
        thinkPhase.textContent = liveBadge || st.badge;
      }
      $$('.think-stage-row', thinkBody).forEach((row, i) => {
        row.classList.toggle('is-done', i < clamped);
        row.classList.toggle('is-active', i === clamped);
        row.classList.toggle('is-pending', i > clamped);
        const dot = $('.think-stage-dot', row);
        if (dot) dot.textContent = i < clamped ? '✓' : '';
        if (i === clamped && liveText) {
          const tEl = $('.think-stage-text', row);
          if (tEl) tEl.textContent = liveText;
        }
      });
    };

    applyStage(0);
    setIsland('busy', '大模型正在清洗与打标...', `${totalCount} 张`);
    setAiWorking(true);
    fx.studioHorizon?.setProcessing(true);
    fx.orbClean?.setPaused(false);
    fx.topbarBot?.triggerHop();
    FX?.triggerDistortionWave($('#btn-ai-clean'), 'colorful', 'full');

    const t0 = performance.now();
    cleanTimerId = setInterval(() => {
      if (thinkTimer) thinkTimer.textContent = `${((performance.now() - t0) / 1000).toFixed(1)}s`;
    }, 100);

    const taskId = generateTaskId('clean');
    const controller = new AbortController();
    activeCleanTask = { taskId, controller };

    try {
      const res = await runMorphAction($('#btn-ai-clean'), async () => {
        const payload = {
          task_id: taskId,
          session_id: state.session.session_id,
          goal,
          trigger_word: trigger,
          llm_cfg: activeBrain,
        };
        try {
          return await apiStream('/api/clean-stream', payload, {
            onPhase: ev => {
              applyStage(Number(ev.stage ?? 0), ev.text || null, ev.badge || null);
            },
            onProgress: ev => {
              applyStage(Number(ev.stage ?? 1), ev.text || null, ev.badge || null);
              if (ev.done && ev.total) {
                thinkSummary.textContent = `${brainName} 正在清洗（${ev.done}/${ev.total} 张 · 保留 ${ev.keep ?? 0}）…`;
                setIsland('busy', `已清洗 ${ev.done}/${ev.total} 张`, `保留 ${ev.keep ?? 0}`);
              }
            },
          }, controller.signal);
        } catch (sErr) {
          if (sErr && sErr.message === 'SSE_UNAVAILABLE') {
            return await api('/api/clean', payload);
          }
          throw sErr;
        }
      }, '清洗完成');

      clearCleanThinkingTimers();
      state.session = res.session;
      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);

      streamBox.classList.remove('is-thinking');
      streamBox.dataset.bbActive = 'false';
      fx.thinkBeam?.setActive(false);
      if (thinkBeamCanvas) setTimeout(() => { if (!streamBox.classList.contains('is-thinking')) thinkBeamCanvas.hidden = true; }, 320);
      if (thinkPhase) thinkPhase.hidden = true;
      if (thinkTimer) {
        thinkTimer.textContent = `${elapsed}s`;
        thinkTimer.classList.add('is-done');
      }
      fx.orbClean?.setState('breathing');
      fx.orbClean?.setTint({ r: 52, g: 211, b: 153 });

      thinkBody.innerHTML = '';
      for (const line of res.thoughts || []) {
        const div = document.createElement('div');
        div.className = 'stream-line';
        div.textContent = `· ${line}`;
        thinkBody.appendChild(div);
        await new Promise(r => setTimeout(r, state.reducedMotion ? 10 : 75));
      }

      thinkSummary.textContent = `清洗完成 · 推荐保留 ${res.summary.keep} 张 · 待复核 ${res.summary.review} 张 · 剔除 ${res.summary.drop} 张`;
      FX?.triggerDistortionWave(streamBox, 'green', 'subtle');

      setTimeout(() => {
        if (!streamBox.classList.contains('is-thinking')) {
          thinkToggle.setAttribute('aria-expanded', 'false');
          thinkBody.classList.add('collapsed');
        }
      }, 1800);

      renderImageGrid(true);
      updateDatasetCounts();
      setIsland('ok', `清洗完成：精选 ${res.summary.keep} 张`, trigger);
      pushToast('一键清洗完成', `已自动筛选出 ${res.summary.keep} 张高质量素材并统一触发词 ${trigger}`, 'ok');
    } catch (err) {
      clearCleanThinkingTimers();
      streamBox.classList.remove('is-thinking');
      streamBox.dataset.bbActive = 'false';
      fx.thinkBeam?.setActive(false);
      if (thinkBeamCanvas) thinkBeamCanvas.hidden = true;
      if (thinkPhase) thinkPhase.hidden = true;
      if (err && (err.isCancelled || err.name === 'AbortError')) {
        thinkSummary.textContent = '已手动停止本次清洗任务';
        setIsland('idle', '已停止清洗');
        pushToast('已停止清洗', '你可以调整风格描述或切换模型后随时重新开始', 'info');
      } else {
        thinkSummary.textContent = `清洗中断：${err.message || '请检查接入的模型或重试'}`;
        setIsland('error', '清洗中断');
        pushToast('清洗失败', err.message, 'err');
      }
    } finally {
      activeCleanTask = null;
      if (cancelBtn) cancelBtn.hidden = true;
      clearCleanThinkingTimers();
      imageGrid?.classList.remove('is-ai-scanning');
      setAiWorking(false);
      setGoalBeamBusy(false);
      fx.orbClean?.setPaused(true);
    }
  });

  $('#ai-think-toggle').addEventListener('click', () => {
    const btn = $('#ai-think-toggle');
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!expanded));
    $('#ai-think-body').classList.toggle('collapsed', expanded);
  });

  // 1.7 + 1.8 正交 FLIP 布局重排筛选
  function setActiveFilter(nextFilter, animate = true) {
    state.filter = nextFilter;
    const btn = $(`#filter-tabs .seg-btn[data-filter="${nextFilter}"]`);
    $$('#filter-tabs .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
    if (btn) moveSegCapsule('#filter-tabs', '#filter-capsule', btn, animate);
    renderImageGrid(animate);
    updateBatchBar();
  }

  $$('#filter-tabs .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setActiveFilter(btn.dataset.filter, true);
    });
  });

  function getVisibleSessionItems() {
    if (!state.session) return [];
    return state.session.items.filter(it => state.filter === 'all' || it.status === state.filter);
  }

  function syncKeepAllBtnState() {
    const btn = $('#btn-keep-all');
    if (!btn || !state.session) return;
    const total = state.session.items.length;
    const keep = state.session.items.filter(i => i.status === 'keep').length;
    const allKept = total > 0 && keep === total;
    btn.classList.toggle('is-all-kept', allKept);
    btn.setAttribute('aria-pressed', String(allKept));
  }

  function updateDatasetCounts() {
    if (!state.session) return;
    const items = state.session.items;
    const keep = items.filter(i => i.status === 'keep').length;
    const review = items.filter(i => i.status === 'review').length;
    const drop = items.filter(i => i.status === 'drop').length;
    animateNumber($('#kpi-keep'), keep);
    animateNumber($('#kpi-review'), review);
    animateNumber($('#kpi-drop'), drop);
    $('#cnt-all').textContent = String(items.length);
    $('#cnt-keep').textContent = String(keep);
    $('#cnt-review').textContent = String(review);
    $('#cnt-drop').textContent = String(drop);
    syncKeepAllBtnState();
    updateBatchBar();
    fx.liquidFilter?.syncSize();
  }

  function statusLabel(st) {
    return { keep: '精选保留', review: '待复核', drop: '建议剔除', pending: '待分析' }[st] || st;
  }
  function statusTagClass(st) {
    return { keep: 'ok', review: 'warn', drop: 'danger', pending: '' }[st] || '';
  }

  function renderImageGrid(useFlip = true) {
    const grid = $('#image-grid');
    if (!state.session) return;

    // 1. 批量读取旧几何（FLIP First）
    const firstRects = new Map();
    if (useFlip && !state.reducedMotion) {
      $$('.img-card', grid).forEach(el => firstRects.set(el.dataset.id, el.getBoundingClientRect()));
    }

    const filtered = state.session.items.filter(it => state.filter === 'all' || it.status === state.filter);
    const existingMap = new Map($$('.img-card', grid).map(el => [el.dataset.id, el]));

    // 2. 一次性提交 DOM
    const frag = document.createDocumentFragment();
    filtered.forEach((it, idx) => {
      let card = existingMap.get(it.id);
      if (!card) {
        card = document.createElement('article');
        card.className = 'img-card';
        card.dataset.id = it.id;
        const thumbSrc = it.thumbUrl || `/api/thumb?session_id=${encodeURIComponent(state.session.session_id)}&id=${encodeURIComponent(it.id)}`;
        card.innerHTML = `
          <div class="img-thumb-wrap">
            <img loading="lazy" src="${thumbSrc}" alt="${escapeHtml(it.filename)}">
            <span class="img-score-badge tabular"></span>
            <button type="button" class="img-check-pop" aria-label="选择此图片" aria-pressed="false">✓</button>
          </div>
          <div class="img-info">
            <div class="img-info-top">
              <span class="img-name"></span>
              <span class="img-dim tabular"></span>
            </div>
            <p class="img-reason"></p>
            <div class="img-foot">
              <span class="tag st-tag"></span>
              <button type="button" class="quick-toggle"></button>
            </div>
          </div>
        `;
        $('.img-check-pop', card).addEventListener('click', e => {
          e.stopPropagation();
          if (!state.multiSelectMode) setMultiSelectMode(true, { keepSelection: true });
          toggleCardSelection(it.id, e.shiftKey);
        });
        card.addEventListener('click', e => {
          if (e.target.closest('.quick-toggle') || e.target.closest('.img-check-pop')) return;
          if (state.multiSelectMode || e.metaKey || e.ctrlKey || e.shiftKey) {
            if (!state.multiSelectMode) setMultiSelectMode(true, { keepSelection: true });
            toggleCardSelection(it.id, e.shiftKey);
            return;
          }
          openCardModal(it.id, card);
        });
        $('.quick-toggle', card).addEventListener('click', e => {
          e.stopPropagation();
          toggleItemStatus(it.id);
        });
        FX?.attachImageReveal($('.img-thumb-wrap img', card), $('.img-thumb-wrap', card), idx);
      }

      const isSelected = state.selectedIds.has(it.id);
      card.className = `img-card status-${it.status}${isSelected ? ' lasso-hit' : ''}`;
      const checkBtn = $('.img-check-pop', card);
      if (checkBtn) checkBtn.setAttribute('aria-pressed', String(isSelected));
      const badge = $('.img-score-badge', card);
      const badgeOrig = it.score === null ? '待检' : `${it.score} 分`;
      badge.dataset.i18nOrig = badgeOrig;
      const badgeShown = I18N ? I18N.translateText(badgeOrig) : badgeOrig;
      if (I18N?.setSafeText) I18N.setSafeText(badge, badgeShown);
      else badge.textContent = badgeShown;
      badge.className = `img-score-badge tabular ${statusTagClass(it.status)}`;
      $('.img-name', card).textContent = it.filename;
      $('.img-dim', card).textContent = it.width ? `${it.width}×${it.height}` : '损坏';
      $('.img-reason', card).textContent = it.reason || '已载入';
      card.dataset.tipTitle = `${it.filename}${it.score !== null ? ` · ${it.score} 分` : ''}`;
      card.dataset.tip = `${it.reason || '已载入，点击可放大预览并编辑 Caption 描述'}${it.caption ? `\n描述：${it.caption.slice(0, 90)}${it.caption.length > 90 ? '…' : ''}` : ''}`;
      card.dataset.tipMeta = `${it.width ? `${it.width}×${it.height}` : '异常尺寸'} · 点击看大图`;
      const tag = $('.st-tag', card);
      const tagOrig = statusLabel(it.status);
      tag.dataset.i18nOrig = tagOrig;
      const tagShown = I18N ? I18N.translateText(tagOrig) : tagOrig;
      if (I18N?.setSafeText) I18N.setSafeText(tag, tagShown);
      else tag.textContent = tagShown;
      tag.className = `tag st-tag ${statusTagClass(it.status)}`;
      const qBtn = $('.quick-toggle', card);
      const qOrig = it.status === 'keep' ? '剔除' : '保留';
      qBtn.dataset.i18nOrig = qOrig;
      const qShown = I18N ? I18N.translateText(qOrig) : qOrig;
      if (I18N?.setSafeText) I18N.setSafeText(qBtn, qShown);
      else qBtn.textContent = qShown;
      frag.appendChild(card);
    });

    grid.innerHTML = '';
    grid.appendChild(frag);

    // 3. 批量读取新几何并用 pure transform FLIP 补间（Invert & Play）
    if (useFlip && !state.reducedMotion && firstRects.size > 0) {
      const moves = [];
      $$('.img-card', grid).forEach(el => {
        const prev = firstRects.get(el.dataset.id);
        const next = el.getBoundingClientRect();
        if (prev) {
          const dx = prev.left - next.left;
          const dy = prev.top - next.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moves.push({ el, dx, dy });
        } else {
          el.style.opacity = '0';
          el.style.transform = 'scale(0.95)';
          requestAnimationFrame(() => {
            el.style.transition = 'transform 260ms var(--ease), opacity 220ms var(--ease)';
            el.style.opacity = '';
            el.style.transform = '';
          });
        }
      });
      moves.forEach(({ el, dx, dy }) => {
        el.style.transition = 'none';
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      });
      if (moves.length) {
        grid.offsetHeight; // 单次强制 reflow
        moves.forEach(({ el }) => {
          el.style.transition = 'transform 280ms var(--ease)';
          el.style.transform = '';
        });
      }
    }
    I18N?.translateDynamicSubtree(grid);
  }

  async function toggleItemStatus(id, forceStatus = null) {
    if (!state.session) return;
    const item = state.session.items.find(i => i.id === id);
    if (!item) return;
    const nextStatus = forceStatus || (item.status === 'keep' ? 'drop' : 'keep');
    item.status = nextStatus;
    updateDatasetCounts();
    renderImageGrid(true);
    try {
      await api('/api/update-item', { session_id: state.session.session_id, id, status: nextStatus });
    } catch (_) {}
  }

  async function batchUpdateItems(idsOrAll, status) {
    if (!state.session) return 0;
    const applyAll = idsOrAll === 'all';
    const idList = applyAll ? 'all' : Array.from(idsOrAll || []);
    if (!applyAll && !idList.length) return 0;
    const idSet = applyAll ? null : new Set(idList);
    let updated = 0;
    state.session.items.forEach(it => {
      if (applyAll || idSet.has(it.id)) {
        it.status = status;
        updated += 1;
      }
    });
    updateDatasetCounts();
    renderImageGrid(true);
    try {
      await api('/api/batch-update-items', {
        session_id: state.session.session_id,
        ids: idList,
        status,
      });
    } catch (_) {}
    return updated;
  }

  // ==================== 多选模式、全部保留与框选套索 ====================
  function syncSelectedCardClasses() {
    $$('#image-grid .img-card').forEach(card => {
      const hit = state.selectedIds.has(card.dataset.id);
      card.classList.toggle('lasso-hit', hit);
      const chk = $('.img-check-pop', card);
      if (chk) chk.setAttribute('aria-pressed', String(hit));
    });
  }

  function setMultiSelectMode(on, opts = {}) {
    state.multiSelectMode = !!on;
    if (!state.multiSelectMode && !opts.keepSelection) {
      state.selectedIds.clear();
      state.lastSelectedId = null;
    }
    const grid = $('#image-grid');
    if (grid) grid.classList.toggle('is-multiselect', state.multiSelectMode);
    const btn = $('#btn-toggle-multiselect');
    if (btn) {
      btn.setAttribute('aria-pressed', String(state.multiSelectMode));
      btn.classList.toggle('is-active', state.multiSelectMode);
    }
    const lbl = $('#btn-multiselect-label');
    if (lbl) {
      lbl.textContent = I18N
        ? I18N.t(state.multiSelectMode ? 'btnMultiSelectDone' : 'btnMultiSelect')
        : (state.multiSelectMode ? '退出多选' : '多选');
    }
    syncSelectedCardClasses();
    updateBatchBar();
  }

  function toggleCardSelection(itemId, isShift = false) {
    const visible = getVisibleSessionItems();
    if (isShift && state.lastSelectedId) {
      const a = visible.findIndex(x => x.id === state.lastSelectedId);
      const b = visible.findIndex(x => x.id === itemId);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        for (let i = lo; i <= hi; i += 1) {
          state.selectedIds.add(visible[i].id);
        }
        state.lastSelectedId = itemId;
        syncSelectedCardClasses();
        updateBatchBar();
        return;
      }
    }
    if (state.selectedIds.has(itemId)) {
      state.selectedIds.delete(itemId);
    } else {
      state.selectedIds.add(itemId);
    }
    state.lastSelectedId = itemId;
    syncSelectedCardClasses();
    updateBatchBar();
  }

  function selectAllVisibleCards(forceSelect = null) {
    const visible = getVisibleSessionItems();
    if (!visible.length) return;
    const allSelected = visible.every(it => state.selectedIds.has(it.id));
    const shouldSelect = forceSelect === null ? !allSelected : !!forceSelect;
    visible.forEach(it => {
      if (shouldSelect) state.selectedIds.add(it.id);
      else state.selectedIds.delete(it.id);
    });
    syncSelectedCardClasses();
    updateBatchBar();
  }

  const gridStage = $('#grid-stage');
  const lassoEl = $('#lasso-rect');
  let lassoActive = false;
  let lassoStart = { x: 0, y: 0 };

  gridStage.addEventListener('pointerdown', e => {
    if (!state.session || e.button !== 0 || e.target.closest('.img-card') || e.target.closest('button')) return;
    lassoActive = true;
    lassoStart = { x: e.clientX, y: e.clientY };
    lassoEl.hidden = false;
    lassoEl.style.left = `${lassoStart.x}px`;
    lassoEl.style.top = `${lassoStart.y}px`;
    lassoEl.style.width = '0px';
    lassoEl.style.height = '0px';
    if (!e.shiftKey) state.selectedIds.clear();
    updateBatchBar();
  });

  window.addEventListener('pointermove', e => {
    if (!lassoActive) return;
    const x1 = Math.min(lassoStart.x, e.clientX);
    const y1 = Math.min(lassoStart.y, e.clientY);
    const w = Math.abs(e.clientX - lassoStart.x);
    const h = Math.abs(e.clientY - lassoStart.y);
    lassoEl.style.left = `${x1}px`;
    lassoEl.style.top = `${y1}px`;
    lassoEl.style.width = `${w}px`;
    lassoEl.style.height = `${h}px`;

    const rect = { left: x1, right: x1 + w, top: y1, bottom: y1 + h };
    state.selectedIds.clear();
    $$('#image-grid .img-card').forEach(card => {
      const r = card.getBoundingClientRect();
      const hit = !(r.right < rect.left || r.left > rect.right || r.bottom < rect.top || r.top > rect.bottom);
      card.classList.toggle('lasso-hit', hit);
      const chk = $('.img-check-pop', card);
      if (chk) chk.setAttribute('aria-pressed', String(hit));
      if (hit) state.selectedIds.add(card.dataset.id);
    });
    updateBatchBar();
  });

  window.addEventListener('pointerup', () => {
    if (!lassoActive) return;
    lassoActive = false;
    lassoEl.hidden = true;
    if (state.selectedIds.size > 0 && !state.multiSelectMode) {
      setMultiSelectMode(true, { keepSelection: true });
    }
  });

  function updateBatchBar() {
    const bar = $('#batch-actions');
    if (!bar) return;
    const n = state.selectedIds.size;
    const visible = getVisibleSessionItems();
    const visibleTotal = visible.length;
    const allVisibleSelected = visibleTotal > 0 && visible.every(it => state.selectedIds.has(it.id));
    const showBar = state.multiSelectMode || n > 0;
    bar.hidden = !showBar;

    const countEl = $('#batch-count');
    if (countEl) {
      const orig = visibleTotal > 0 ? `已选 ${n} / ${visibleTotal}` : `已选 ${n}`;
      countEl.dataset.i18nOrig = orig;
      countEl.textContent = I18N ? I18N.translateText(orig) : orig;
    }

    const selAllBtn = $('#btn-batch-select-all');
    if (selAllBtn) {
      selAllBtn.disabled = visibleTotal === 0;
      const key = allVisibleSelected ? 'btnBatchUnselectAll' : 'btnBatchSelectAll';
      const txt = I18N ? I18N.t(key) : (allVisibleSelected ? '全不选' : '全选');
      if (I18N && I18N.setSafeText) I18N.setSafeText(selAllBtn, txt);
      else {
        const tn = Array.from(selAllBtn.childNodes).find(nd => nd.nodeType === 3 && nd.nodeValue.trim());
        if (tn) tn.nodeValue = txt;
        else selAllBtn.textContent = txt;
      }
    }
    const msLbl = $('#btn-multiselect-label');
    if (msLbl) {
      msLbl.textContent = I18N
        ? I18N.t(state.multiSelectMode ? 'btnMultiSelectDone' : 'btnMultiSelect')
        : (state.multiSelectMode ? '退出多选' : '多选');
    }
    ['#btn-batch-keep', '#btn-batch-review', '#btn-batch-drop'].forEach(sel => {
      const b = $(sel);
      if (b) b.disabled = n === 0;
    });
    if (showBar) requestAnimationFrame(() => LG?.refreshSubtree(bar));
  }

  $('#btn-keep-all')?.addEventListener('click', async () => {
    if (!state.session || !state.session.items.length) return;
    const total = state.session.items.length;
    const alreadyAll = state.session.items.every(i => i.status === 'keep');
    if (alreadyAll) {
      pushToast('已全部保留', `全部 ${total} 张素材均已标记为保留，可直接打包进入下一步`, 'ok');
      return;
    }
    FX?.triggerDistortionWave($('#btn-keep-all'), 'green', 'subtle');
    await batchUpdateItems('all', 'keep');
    if (state.filter === 'review' || state.filter === 'drop') {
      setActiveFilter('all', true);
    }
    setIsland('ok', `已全部保留 (${total} 张)`, state.session.name);
    pushToast('已全部保留', `已将全部 ${total} 张素材标记为保留，可直接打包进入下一步`, 'ok');
  });

  $('#btn-toggle-multiselect')?.addEventListener('click', () => {
    if (!state.session) return;
    setMultiSelectMode(!state.multiSelectMode);
    if (state.multiSelectMode) {
      FX?.triggerDistortionWave($('#btn-toggle-multiselect'), 'ocean', 'subtle');
    }
  });

  $('#btn-batch-select-all')?.addEventListener('click', () => {
    selectAllVisibleCards();
  });

  $('#btn-batch-keep')?.addEventListener('click', async () => {
    const ids = Array.from(state.selectedIds);
    if (!ids.length) return;
    const count = await batchUpdateItems(ids, 'keep');
    setMultiSelectMode(false);
    pushToast('批量操作完成', `已将所选 ${count} 张素材标记为保留`, 'ok');
  });

  $('#btn-batch-review')?.addEventListener('click', async () => {
    const ids = Array.from(state.selectedIds);
    if (!ids.length) return;
    const count = await batchUpdateItems(ids, 'review');
    setMultiSelectMode(false);
    pushToast('批量操作完成', `已将所选 ${count} 张素材标记为待复核`, 'info');
  });

  $('#btn-batch-drop')?.addEventListener('click', async () => {
    const ids = Array.from(state.selectedIds);
    if (!ids.length) return;
    const count = await batchUpdateItems(ids, 'drop');
    setMultiSelectMode(false);
    pushToast('批量操作完成', `已将所选 ${count} 张素材标记为剔除`, 'ok');
  });

  $('#btn-batch-clear')?.addEventListener('click', () => {
    setMultiSelectMode(false);
  });

  // ==================== 1.2 卡片展开详情弹层 ====================
  const modal = $('#card-modal');
  const modalSheet = $('#modal-sheet');
  function openCardModal(itemId, originCard) {
    if (!state.session) return;
    const it = state.session.items.find(i => i.id === itemId);
    if (!it) return;
    state.activeModalItemId = itemId;
    $('#modal-img').src = it.fullUrl || it.thumbUrl || `/api/image?session_id=${encodeURIComponent(state.session.session_id)}&id=${encodeURIComponent(it.id)}`;
    $('#modal-title').textContent = it.filename;
    const tag = $('#modal-status-tag');
    tag.textContent = `${statusLabel(it.status)}${it.score !== null ? ` · ${it.score} 分` : ''}`;
    tag.className = `tag ${statusTagClass(it.status)}`;
    $('#modal-meta').textContent = `分辨率 ${it.width}×${it.height} · 比例 ${it.aspect}:1 · 来源 ${it.source_domain || 'local'}`;
    $('#modal-reason').textContent = `质检说明：${it.reason}`;
    $('#modal-caption').value = it.caption || '';

    modal.hidden = false;
    if (!state.reducedMotion && originCard) {
      const o = originCard.getBoundingClientRect();
      const t = modalSheet.getBoundingClientRect();
      const dx = o.left + o.width / 2 - (t.left + t.width / 2);
      const dy = o.top + o.height / 2 - (t.top + t.height / 2);
      const sx = Math.max(0.25, o.width / t.width);
      modalSheet.style.transition = 'none';
      modalSheet.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx})`;
      modalSheet.offsetHeight;
      modalSheet.style.transition = '';
      modalSheet.style.transform = '';
    }
  }

  function closeCardModal() {
    modal.hidden = true;
    state.activeModalItemId = null;
  }
  $('#modal-close').addEventListener('click', closeCardModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeCardModal(); });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!modal.hidden) closeCardModal();
      else if (!$('#brain-modal').hidden) closeBrainModal();
      else if (state.activeStage === 'clean' && (state.multiSelectMode || state.selectedIds.size > 0)) {
        setMultiSelectMode(false);
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && state.activeStage === 'clean' && state.multiSelectMode && state.session) {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea') {
        e.preventDefault();
        selectAllVisibleCards(true);
      }
    }
  });

  $('#modal-toggle-status').addEventListener('click', async () => {
    if (!state.activeModalItemId) return;
    await toggleItemStatus(state.activeModalItemId);
    const it = state.session.items.find(i => i.id === state.activeModalItemId);
    if (it) {
      const tag = $('#modal-status-tag');
      tag.textContent = `${statusLabel(it.status)}${it.score !== null ? ` · ${it.score} 分` : ''}`;
      tag.className = `tag ${statusTagClass(it.status)}`;
    }
  });

  $('#modal-save-caption').addEventListener('click', async () => {
    if (!state.activeModalItemId || !state.session) return;
    const cap = $('#modal-caption').value.trim();
    const it = state.session.items.find(i => i.id === state.activeModalItemId);
    if (it) it.caption = cap;
    await api('/api/update-item', { session_id: state.session.session_id, id: state.activeModalItemId, caption: cap });
    pushToast('描述已保存', `${it.filename} 的训练描述已更新`, 'ok');
    closeCardModal();
  });

  // 打包导出并跳转阶段 02
  $('#btn-export-next').addEventListener('click', async () => {
    if (!state.session) return;
    const keptCount = state.session.items.filter(i => i.status === 'keep').length;
    if (keptCount === 0) {
      // 如果用户还没点清洗，自动把全部 pending 转为 keep
      state.session.items.forEach(i => { if (i.status === 'pending') i.status = 'keep'; });
      updateDatasetCounts();
    }
    setIsland('busy', '正在打包精选素材与独立触发词...');
    try {
      const res = await runMorphAction($('#btn-export-next'), async () => {
        return await api('/api/export', {
          session_id: state.session.session_id,
          trigger_word: $('#trigger-input').value.trim() || state.suggestedTrigger || state.session.trigger_word,
        });
      }, '已打包');

      state.ctx.dataset_name = res.dataset_name;
      state.ctx.zip_filename = res.zip_filename;
      state.ctx.dataset_count = res.count;
      state.ctx.trigger_word = res.trigger_word;
      state.ctx.goal = $('#goal-input').value.trim() || state.suggestedGoal || state.ctx.goal;

      $('#pkg-summary-name').textContent = `${res.zip_filename}（${res.count} 张 · ${res.size_mb} MB · ${res.trigger_word}）`;
      $('#current-package-badge')?.classList.add('ok');
      setIsland('ok', `精选包已生成 (${res.count} 张)`, res.trigger_word);
      pushToast('打包成功', `已生成 ${res.zip_filename}，请继续挑选 Hugging Face 训练基座`, 'ok');
      FX?.triggerDistortionWave($('#btn-export-next'), 'colorful');
      setTimeout(() => switchStage('models'), 420);
    } catch (err) {
      setIsland('error', '打包失败');
      pushToast('打包失败', err.message, 'err');
    }
  });

  // ==================== 阶段 02：基座选择（Hugging Face 全站检索与任意仓库直连） ====================
  function formatCompactCount(num) {
    const n = Number(num || 0);
    if (!n) return '';
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
    return String(n);
  }

  function applyBaseModelToCtx(m, silent = false) {
    if (!m || !m.repo_id) return;
    state.ctx.base_model = m.arch === 'sdxl' ? 'sdxl' : (m.arch === 'flux' ? 'flux_dev' : m.repo_id);
    state.ctx.base_model_repo = m.repo_id;
    state.ctx.base_model_name = m.name || m.repo_id.split('/').pop();
    state.ctx.base_model_arch = m.arch || 'diffusers';
    state.ctx.base_model_arch_label = m.arch_label || (m.arch || 'Diffusers').toUpperCase();
    state.ctx.base_model_vram = m.vram_hint || `${m.vram_gb || 16}G+ VRAM`;
    state.ctx.base_model_gated = !!m.gated;
    state.ctx.base_model_ms_repo = m.ms_repo || '';
    syncBaseModelUI();
    syncFactsBar();
    if (!silent) {
      setIsland('ok', `已选基座：${state.ctx.base_model_name}`, state.ctx.base_model_arch_label);
      pushToast('基座已锁定', `${m.repo_id}（${state.ctx.base_model_arch_label} · ${state.ctx.base_model_vram}）`, 'ok');
    }
  }

  function syncBaseModelUI() {
    const repo = (state.ctx.base_model_repo || '').trim();
    const hasBase = !!repo;
    const name = hasBase ? (state.ctx.base_model_name || repo.split('/').pop()) : '';
    const archLabel = hasBase ? (state.ctx.base_model_arch_label || 'Diffusers') : '';
    const vramHint = hasBase ? (state.ctx.base_model_vram || '16G+ VRAM') : '';
    const tr = raw => (I18N ? I18N.translateText(raw) : raw);

    const headBadge = $('#selected-model-badge');
    const headRepo = $('#selected-model-repo');
    const headArch = $('#selected-model-arch');
    if (headBadge) {
      headBadge.classList.toggle('ok', hasBase);
      headBadge.dataset.tipTitle = hasBase ? '当前已锁定训练基座' : '尚未选择训练基座';
      headBadge.dataset.tip = hasBase
        ? '进入算力与步进训练阶段后，将按此 Hugging Face 仓库自动生成高速拉取命令与架构参数。'
        : '请先在下方点选任意 Hugging Face 开源模型，或直接粘贴 owner/repo 仓库地址。';
    }
    if (headRepo) {
      if (hasBase) {
        delete headRepo.dataset.i18nOrig;
        headRepo.textContent = repo;
      } else {
        headRepo.dataset.i18nOrig = '未选择基座';
        headRepo.textContent = tr('未选择基座');
      }
    }
    if (headArch) {
      headArch.hidden = !hasBase;
      headArch.textContent = archLabel;
    }

    const pName = $('#plat-model-name');
    const pArch = $('#plat-model-arch');
    const pVram = $('#plat-model-vram');
    const pRepo = $('#plat-model-repo');
    const pInfo = $('#plat-model-info');
    const changeBtnSpan = $('#btn-change-model span');
    if (pInfo) {
      pInfo.dataset.tipTitle = hasBase ? '当前已选 Hugging Face 基座' : '尚未选择训练基座';
      pInfo.dataset.tip = hasBase
        ? '点击右侧「更换基座」可前往基座选择页搜索或粘贴任意 Hugging Face 开源模型。'
        : '点击右侧「去选基座」前往基座选择页搜索或粘贴任意 Hugging Face 开源模型。';
    }
    if (pName) {
      if (hasBase) {
        delete pName.dataset.i18nOrig;
        pName.textContent = name;
      } else {
        pName.dataset.i18nOrig = '尚未选择基座';
        pName.textContent = tr('尚未选择基座');
      }
    }
    if (pArch) {
      pArch.hidden = !hasBase;
      pArch.textContent = archLabel;
    }
    if (pVram) {
      pVram.hidden = !hasBase;
      pVram.textContent = vramHint;
    }
    if (pRepo) {
      if (hasBase) {
        delete pRepo.dataset.i18nOrig;
        pRepo.textContent = repo;
      } else {
        const hint = '请先前往「02 基座」挑选或检索 Hugging Face 模型';
        pRepo.dataset.i18nOrig = hint;
        pRepo.textContent = tr(hint);
      }
    }
    if (changeBtnSpan) {
      if (hasBase) {
        delete changeBtnSpan.dataset.i18nOrig;
        changeBtnSpan.textContent = I18N ? I18N.t('btnChangeModel') : '更换基座';
      } else {
        changeBtnSpan.dataset.i18nOrig = '去选基座';
        changeBtnSpan.textContent = tr('去选基座');
      }
    }

    const fModel = $('#fact-model');
    if (fModel) {
      if (hasBase) {
        delete fModel.dataset.i18nOrig;
        fModel.textContent = name;
        fModel.dataset.tip = `当前锁定的 Hugging Face 基座：${repo}（${archLabel} · ${vramHint}）`;
      } else {
        fModel.dataset.i18nOrig = '未选基座';
        fModel.textContent = tr('未选基座');
        fModel.dataset.tip = '尚未选择训练基座：请先前往「02 基座」页面点选或检索模型';
      }
    }

    $$('#hf-model-grid .hf-model-card').forEach(card => {
      const isSel = hasBase && (card.dataset.repo || '').toLowerCase() === repo.toLowerCase();
      card.classList.toggle('selected', isSel);
      card.dataset.bbActive = isSel ? 'true' : 'false';
    });

    const tokBtn = $('#btn-toggle-hf-token');
    if (tokBtn) {
      tokBtn.classList.toggle('has-token', !!state.ctx.hf_token);
    }

    // 门控逻辑：01 清洗 / 02 基座 / 03 算力 / 05 资产启动即开放；04 训练在未选基座前锁定
    const navTrainBtn = $('#main-nav .seg-btn[data-stage="train"]');
    if (navTrainBtn) {
      navTrainBtn.classList.toggle('is-locked', !hasBase);
      navTrainBtn.setAttribute('aria-disabled', String(!hasBase));
      navTrainBtn.dataset.tipTitle = hasBase ? '04 步进训练' : '04 步进训练 · 需先选择基座';
      navTrainBtn.dataset.tip = hasBase
        ? '每步依据真实终端反馈动态决策，报错自动修复或请你拍板'
        : '请先前往「02 基座」挑选或检索一个 Hugging Face 基座模型，再进入训练阶段';
    }
    const enterTrainBtn = $('#btn-enter-train');
    if (enterTrainBtn) {
      enterTrainBtn.classList.toggle('is-locked', !hasBase);
      enterTrainBtn.setAttribute('aria-disabled', String(!hasBase));
      enterTrainBtn.dataset.tip = hasBase
        ? '进入自适应步进训练舱，按云端真实显卡环境动态生成每一步指令'
        : '请先前往「02 基座」选择训练基座模型，再进入训练舱';
    }
    FX?.refreshTip?.();
  }

  function setHfStatus(show, text = '', busy = false) {
    const bar = $('#hf-status-bar');
    const txt = $('#hf-status-text');
    if (!bar || !txt) return;
    bar.hidden = !show;
    txt.textContent = text;
    fx.orbHfSearch?.setPaused(!busy);
    fx.hfHorizon?.setProcessing(busy);
    const orbEl = $('#orb-hf-search');
    if (orbEl) orbEl.hidden = !busy;
  }

  function renderHfModelGrid() {
    const grid = $('#hf-model-grid');
    if (!grid) return;
    const list = state.hfModels || [];
    const activeRepo = (state.ctx.base_model_repo || '').toLowerCase();
    grid.innerHTML = '';

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'hf-empty-state';
      empty.textContent = '未检索到匹配模型。你可以直接粘贴任意 Hugging Face 仓库名（如 owner/model）并点击「直连选用」。';
      grid.appendChild(empty);
      return;
    }

    list.forEach(m => {
      const isSel = !!activeRepo && m.repo_id.toLowerCase() === activeRepo;
      const card = document.createElement('article');
      card.className = `tilt-card hf-model-card bb-wrap bb-card${isSel ? ' selected' : ''}`;
      card.dataset.repo = m.repo_id;
      card.dataset.bbSize = 'md';
      card.dataset.bbPalette = m.arch === 'flux' ? 'colorful' : 'ocean';
      card.dataset.bbActive = isSel ? 'true' : 'false';
      card.tabIndex = 0;

      const tipLines = [m.summary || 'Hugging Face 开源生图/多模态基座'];
      if (m.ms_repo) tipLines.push(`国内魔搭镜像：${m.ms_repo}（免 Token 高速拉取）`);
      if (m.gated) tipLines.push('受限协议模型：走 HF 直连/镜像时需填写 HF Token（若存在魔搭镜像可免 Token）');
      if (m.license) tipLines.push(`开源协议：${m.license}`);
      card.dataset.tipTitle = `${m.name} · ${m.arch_label}`;
      card.dataset.tip = tipLines.join('\n');
      card.dataset.tipMeta = `${m.vram_hint || '16G+ VRAM'} · ${m.scheduler || 'flowmatch'}`;

      const dlStr = formatCompactCount(m.downloads);
      const lkStr = formatCompactCount(m.likes);
      const metricsHtml = [
        lkStr ? `<span>♥ ${lkStr}</span>` : '',
        dlStr ? `<span>↓ ${dlStr}</span>` : '',
      ].filter(Boolean).join('');

      const tagClass = m.arch === 'flux' ? 'accent' : (m.arch === 'sdxl' || m.arch === 'sd15' ? 'ok' : '');
      const gatedTag = m.gated ? '<span class="tag warn">需授权</span>' : '';
      const schedLabel = (m.scheduler || 'flowmatch').toUpperCase();

      card.innerHTML = `
        <span class="bb-glow" aria-hidden="true"></span>
        <span class="bb-border" aria-hidden="true"></span>
        <div class="tilt-glare" aria-hidden="true"></div>
        <div class="hf-card-top">
          <div class="hf-card-tags">
            <span class="tag ${tagClass}">${escapeHtml(m.arch_label || 'Diffusers')}</span>
            ${gatedTag}
          </div>
          <div class="hf-card-metrics tabular">${metricsHtml}</div>
        </div>
        <div class="hf-card-main">
          <div class="hf-card-title">${escapeHtml(m.name || m.repo_id)}</div>
          <div class="hf-card-repo">${escapeHtml(m.repo_id)}</div>
        </div>
        <div class="hf-card-foot">
          <div class="hf-card-specs">
            <span>${escapeHtml(m.vram_hint || '16G+ VRAM')}</span>
            <span>${escapeHtml(schedLabel)}</span>
          </div>
          <a class="hf-ext-link" href="https://huggingface.co/${encodeURI(m.repo_id)}" target="_blank" rel="noopener" data-tip="在浏览器打开该模型的 Hugging Face 仓库主页">HF ↗</a>
        </div>
      `;

      const extLink = $('.hf-ext-link', card);
      extLink?.addEventListener('click', e => e.stopPropagation());

      const pick = () => {
        FX?.triggerDistortionWave(card, m.arch === 'flux' ? 'colorful' : 'ocean', 'subtle');
        applyBaseModelToCtx(m, false);
      };
      card.addEventListener('click', pick);
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
      });
      bindTiltEffect(card);
      grid.appendChild(card);
    });

    FX?.scanBorderBeams(grid);
    if (I18N && I18N.getLang && I18N.getLang() !== 'zh-CN') {
      I18N.translateDynamicSubtree(grid);
    }
    requestAnimationFrame(() => LG?.refreshSubtree(grid));
  }

  async function loadHfModels(query = '', category = 'all') {
    state.hfQuery = query;
    state.hfCategory = category;
    const isLive = !!query.trim() || category === 'trending';
    if (isLive) {
      setHfStatus(true, query.trim() ? `正在 Hugging Face Hub 实时检索「${query.trim()}」…` : '正在拉取 Hugging Face 热门开源生图基座…', true);
    } else {
      setHfStatus(false);
    }

    try {
      const qs = new URLSearchParams({ q: query.trim(), category, limit: '18' });
      const res = await api(`/api/hf/search?${qs.toString()}`);
      state.hfModels = res.models || [];
      renderHfModelGrid();
      if (res.warning) {
        setHfStatus(true, res.warning, false);
      } else if (res.live) {
        setHfStatus(true, `已从 ${res.endpoint || 'Hugging Face Hub'} 实时返回 ${state.hfModels.length} 个模型，点击任意卡片即可锁定为训练基座。`, false);
      } else {
        setHfStatus(false);
      }
    } catch (err) {
      setHfStatus(true, `检索失败：${err.message}`, false);
    }
  }

  async function useDirectHfRepo() {
    const input = $('#hf-search-input');
    const raw = (input?.value || '').trim();
    if (!raw) {
      pushToast('请输入仓库地址', '例如 black-forest-labs/FLUX.1-schnell 或粘贴完整 huggingface.co 链接', 'info');
      input?.focus();
      return;
    }
    setHfStatus(true, `正在向 Hugging Face 校验仓库「${raw}」并识别架构…`, true);
    try {
      const res = await api(`/api/hf/model?repo=${encodeURIComponent(raw)}`);
      if (res.model) {
        const exists = state.hfModels.some(x => x.repo_id.toLowerCase() === res.model.repo_id.toLowerCase());
        if (!exists) {
          state.hfModels = [res.model, ...state.hfModels];
        }
        applyBaseModelToCtx(res.model, false);
        renderHfModelGrid();
        FX?.triggerDistortionWave($('#btn-hf-use-direct'), 'colorful', 'subtle');
        if (res.warning) {
          setHfStatus(true, res.warning, false);
        } else {
          setHfStatus(true, `已在线校验通过：${res.model.repo_id}（${res.model.arch_label} · ${res.model.vram_hint}）`, false);
        }
      }
    } catch (err) {
      setHfStatus(true, err.message, false);
      pushToast('仓库校验未通过', err.message, 'err');
    }
  }

  $('#btn-hf-search')?.addEventListener('click', () => {
    const q = ($('#hf-search-input')?.value || '').trim();
    if (q) {
      $$('#hf-cat-chips .preset-chip').forEach(b => b.classList.remove('active'));
    }
    loadHfModels(q, q ? 'all' : state.hfCategory);
  });

  $('#hf-search-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#btn-hf-search')?.click();
    }
  });

  $('#btn-hf-use-direct')?.addEventListener('click', useDirectHfRepo);

  $$('#hf-cat-chips .preset-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('#hf-cat-chips .preset-chip').forEach(b => b.classList.toggle('active', b === btn));
      const inp = $('#hf-search-input');
      if (inp) inp.value = '';
      loadHfModels('', btn.dataset.cat || 'all');
    });
  });

  $$('#hf-source-pills .dock-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('#hf-source-pills .dock-pill').forEach(b => b.classList.toggle('active', b === btn));
      state.ctx.model_source = btn.dataset.src || 'auto';
      pushToast('下载源已更新', `拉取基座时将采用「${btn.textContent.trim()}」策略`, 'info');
    });
  });

  $('#btn-toggle-hf-token')?.addEventListener('click', () => {
    const wrap = $('#hf-token-wrap');
    const btn = $('#btn-toggle-hf-token');
    if (!wrap || !btn) return;
    const open = wrap.hidden;
    wrap.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) $('#hf-token-input')?.focus();
  });

  $('#hf-token-input')?.addEventListener('input', e => {
    state.ctx.hf_token = e.target.value.trim();
    syncBaseModelUI();
  });

  $('#btn-clear-hf-token')?.addEventListener('click', () => {
    const inp = $('#hf-token-input');
    if (inp) inp.value = '';
    state.ctx.hf_token = '';
    syncBaseModelUI();
    pushToast('已清除 Token', '后续受限模型如需鉴权可重新填写', 'info');
  });

  $('#btn-model-next')?.addEventListener('click', () => {
    FX?.triggerDistortionWave($('#btn-model-next'), 'ocean', 'full');
    switchStage('platform');
  });

  $('#btn-change-model')?.addEventListener('click', () => {
    FX?.triggerDistortionWave($('#btn-change-model'), 'ocean', 'subtle');
    switchStage('models');
  });

  syncBaseModelUI();
  syncFactsBar();

  // ==================== 阶段 03：3D 倾转卡、磁吸按钮与光学焦距刻度尺 ====================
  function bindTiltEffect(card) {
    if (!card || card._tiltBound) return;
    card._tiltBound = true;
    card.addEventListener('pointermove', e => {
      if (state.reducedMotion) return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      const rx = (0.5 - py) * 14;
      const ry = (px - 0.5) * 14;
      card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`;
      card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      card.style.setProperty('--bx', `${((px - 0.5) * 60).toFixed(1)}%`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.transform = '';
    });
  }

  function bindTiltCards() {
    $$('.platform-card').forEach(card => {
      bindTiltEffect(card);
      card.addEventListener('click', () => {
        FX?.triggerDistortionWave(card, 'ocean', 'subtle');
        selectPlatform(card.dataset.platform);
      });
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectPlatform(card.dataset.platform); }
      });
    });
  }

  function bindMagneticButtons() {
    $$('.magnetic-btn').forEach(btn => {
      const inner = $('.mag-inner', btn);
      btn.addEventListener('pointermove', e => {
        if (state.reducedMotion) return;
        const r = btn.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy);
        const factor = Math.exp(-(dist * dist) / (150 * 150));
        btn.style.transform = `translate3d(${(dx * 0.22 * factor).toFixed(1)}px, ${(dy * 0.22 * factor).toFixed(1)}px, 0)`;
        if (inner) inner.style.transform = `translate3d(${(dx * 0.12 * factor).toFixed(1)}px, ${(dy * 0.12 * factor).toFixed(1)}px, 0)`;
      });
      btn.addEventListener('pointerleave', () => {
        btn.style.transform = '';
        if (inner) inner.style.transform = '';
      });
    });
  }

  function selectPlatform(pid) {
    state.ctx.platform = pid;
    const p = state.platforms[pid];
    if (p) state.ctx.workspace_root = p.workspace_root;
    $$('.platform-card').forEach(c => c.classList.toggle('selected', c.dataset.platform === pid));
    syncPlatformUI();
  }

  function syncPlatformUI() {
    const p = state.platforms[state.ctx.platform];
    if (!p) return;
    const tagEl = $('#selected-platform-tag');
    if (tagEl) {
      tagEl.dataset.i18nOrig = p.name;
      tagEl.textContent = I18N ? I18N.translateText(p.name) : p.name;
    }
    $('#platform-guide-list').innerHTML = (p.guide || []).map(g => {
      const txt = I18N ? I18N.translateTip(g) : g;
      return `<li>${escapeHtml(txt)}</li>`;
    }).join('');
    $('#btn-open-browser').hidden = !p.login_url;
    const gOrb = $('#platform-guide-orb');
    if (gOrb) {
      gOrb.dataset.tipTitle = `${p.name} · 启动与防踩坑指引`;
      gOrb.dataset.tip = (p.guide || []).map((g, i) => `${i + 1}. ${g}`).join('\n') || '点击登录并启动云端显卡实例';
      FX?.refreshTip(gOrb);
    }
  }

  $('#btn-open-browser').addEventListener('click', async () => {
    setIsland('busy', '正在浏览器打开算力平台...');
    try {
      const res = await api('/api/open-platform', { platform: state.ctx.platform, open_browser: true });
      setIsland('ok', `已为你打开 ${res.platform.name}`);
      pushToast('已跳转浏览器', '请完成登录并启动 GPU 实例，随后回到这里进入下一步', 'ok');
    } catch (err) {
      pushToast('打开失败', err.message, 'err');
    }
  });

  $$('#exec-mode-pills .pill-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      state.ctx.exec_mode = btn.dataset.mode;
      $$('#exec-mode-pills .pill-opt').forEach(b => b.classList.toggle('active', b === btn));
      $('#ssh-target-wrap').hidden = state.ctx.exec_mode !== 'ssh';
      $('#btn-run-ssh').hidden = state.ctx.exec_mode !== 'ssh';
    });
  });

  $$('#base-model-pills .pill-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      state.ctx.base_model = btn.dataset.model;
      $$('#base-model-pills .pill-opt').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  // 阶段 02：WebGL2 真实轨道折射液态玻璃滑块（复刻 liquidglass.onemorethink.dev Slider；无 WebGL2 自动回退光学刻度尺）
  const rulerEl = $('#focus-ruler');
  const ticksWrap = $('#ruler-ticks');
  if (LG && LG.supported && rulerEl) {
    fx.glassSlider = LG.createGlassSlider(rulerEl, {
      min: 15,
      max: 95,
      value: state.ctx.intensity,
      onChange: val => {
        state.ctx.intensity = val;
        renderFocusRuler();
      },
    });
  } else if (ticksWrap) {
    const RULER_COUNT = 51;
    for (let i = 0; i < RULER_COUNT; i++) {
      const t = document.createElement('span');
      t.className = 'r-tick';
      ticksWrap.appendChild(t);
    }
  }

  function renderFocusRuler() {
    const val = state.ctx.intensity; // 15..95
    $('#ruler-val').textContent = `${val}%`;
    rulerEl.setAttribute('aria-valuenow', String(val));
    const descText = I18N
      ? (val < 38 ? I18N.t('rulerLow') : val < 72 ? I18N.t('rulerMid') : I18N.t('rulerHigh'))
      : (val < 38 ? '轻度拟合 · 保留最强基座泛化力'
        : val < 72 ? '均衡推荐 · 泛化与风格质感兼顾'
        : '深度锁定 · 强还原画风与固定构图');
    $('#ruler-desc').textContent = descText;
    const rPanel = $('#ruler-panel');
    if (rPanel) {
      rPanel.dataset.tipTitle = `拟合强度 ${val}%`;
      rPanel.dataset.tip = `${descText}\n左右拖动液态玻璃滑块微调，左偏泛化，右偏强还原。`;
      FX?.refreshTip(rPanel);
    }

    if (fx.glassSlider) {
      fx.glassSlider.setValue(val, true);
      return;
    }
    if (!ticksWrap) return;

    const norm = (val - 55) / 40; // -1..1
    const shiftPx = -norm * 140;
    ticksWrap.style.transform = `translateX(${shiftPx}px)`;

    const rRect = rulerEl.getBoundingClientRect();
    const center = rRect.left + rRect.width / 2;
    const dark = isDarkTheme();
    const activeTickCol = dark ? '#5b8cff' : '#2457d6';
    const baseTickCol = dark ? '#556078' : '#a8a499';
    $$('.r-tick', ticksWrap).forEach(tick => {
      const tr = tick.getBoundingClientRect();
      const dist = Math.abs(tr.left + tr.width / 2 - center);
      const g = Math.exp(-(dist * dist) / (68 * 68));
      tick.style.height = `${(12 + g * 28).toFixed(1)}px`;
      tick.style.opacity = `${(0.32 + g * 0.68).toFixed(2)}`;
      tick.style.background = g > 0.65 ? activeTickCol : baseTickCol;
    });
  }

  if (!fx.glassSlider) {
    let rulerDragging = false;
    let rulerStartX = 0;
    let rulerStartVal = 55;
    rulerEl.addEventListener('pointerdown', e => {
      rulerDragging = true;
      rulerStartX = e.clientX;
      rulerStartVal = state.ctx.intensity;
      rulerEl.setPointerCapture(e.pointerId);
    });
    rulerEl.addEventListener('pointermove', e => {
      if (!rulerDragging) return;
      const dx = e.clientX - rulerStartX;
      state.ctx.intensity = Math.max(15, Math.min(95, Math.round(rulerStartVal - dx * 0.28)));
      renderFocusRuler();
    });
    rulerEl.addEventListener('pointerup', () => { rulerDragging = false; });
  }
  rulerEl.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { state.ctx.intensity = Math.max(15, state.ctx.intensity - 5); renderFocusRuler(); }
    if (e.key === 'ArrowRight') { state.ctx.intensity = Math.min(95, state.ctx.intensity + 5); renderFocusRuler(); }
  });

  $('#btn-enter-train').addEventListener('click', () => {
    if (!hasSelectedBaseModel()) {
      blockTrainWithoutBase($('#btn-enter-train'));
      return;
    }
    FX?.triggerDistortionWave($('#btn-enter-train'), 'ocean', 'full');
    switchStage('train');
  });

  // ==================== 阶段 03：自适应步进训练舱 ====================
  function syncFactsBar() {
    const plat = state.platforms[state.ctx.platform];
    const hasBase = !!(state.ctx.base_model_repo || '').trim();
    const tr = raw => (I18N ? I18N.translateText(raw) : raw);
    const fModel = $('#fact-model');
    if (fModel) {
      if (hasBase) {
        delete fModel.dataset.i18nOrig;
        fModel.textContent = state.ctx.base_model_name || state.ctx.base_model_repo.split('/').pop();
      } else {
        fModel.dataset.i18nOrig = '未选基座';
        fModel.textContent = tr('未选基座');
      }
    }
    const platRaw = plat ? plat.name.split('（')[0] : state.ctx.platform;
    const fPlat = $('#fact-platform');
    fPlat.dataset.i18nOrig = platRaw;
    fPlat.textContent = tr(platRaw);
    const gpuEl = $('#fact-gpu');
    gpuEl.dataset.i18nOrig = state.ctx.gpu_name || '待探测';
    gpuEl.textContent = tr(gpuEl.dataset.i18nOrig);
    const cntEl = $('#fact-count');
    cntEl.dataset.i18nOrig = state.ctx.dataset_count > 0 ? `${state.ctx.dataset_count} 张` : '待导入';
    cntEl.textContent = tr(cntEl.dataset.i18nOrig);
    const trigEl = $('#fact-trigger');
    if (state.ctx.trigger_word) {
      delete trigEl.dataset.i18nOrig;
      trigEl.textContent = state.ctx.trigger_word;
    } else {
      trigEl.dataset.i18nOrig = '未设触发词';
      trigEl.textContent = tr('未设触发词');
    }
  }

  function updatePipelineNodes() {
    $$('#pipeline-nodes .p-node').forEach(node => {
      const s = Number(node.dataset.step);
      node.classList.remove('active', 'done', 'blocked');
      const stEl = $('.p-state', node);
      let rawState = '待决策';
      if (state.blockedStep === s) {
        node.classList.add('blocked');
        rawState = '待修复';
      } else if (s === state.currentTrainStep) {
        node.classList.add('active');
        rawState = '当前';
      } else if (state.completedSteps.has(s)) {
        node.classList.add('done');
        rawState = '已通过';
      }
      stEl.dataset.i18nOrig = rawState;
      stEl.textContent = I18N ? I18N.translateText(rawState) : rawState;
    });
    drawPipelineCurves();
  }

  // 弹性节点贝塞尔线 + 信号光点
  let pulseOffset = 0;
  // 1.3 步进管道曲线：仅在切步/主题/尺寸变化时绘制一次，脉动光束交由纯 GPU CSS stroke-dashoffset（彻底消除 60fps 回流抖动）
  let pipelineResizeObs = null;
  function drawPipelineCurves() {
    const wrap = $('#pipeline-wrap');
    const svg = $('#pipeline-svg');
    const nodes = $$('#pipeline-nodes .p-node');
    if (!wrap || !svg || nodes.length < 2) return;
    const wr = wrap.getBoundingClientRect();
    if (wr.width < 10) return;
    svg.innerHTML = '';
    const dark = isDarkTheme();
    const colDone = dark ? '#34d399' : '#178048';
    const colActive = dark ? '#5b8cff' : '#2457d6';
    const colIdle = dark ? 'rgba(255,255,255,0.14)' : '#d8d5cc';
    const frag = document.createDocumentFragment();
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i].getBoundingClientRect();
      const b = nodes[i + 1].getBoundingClientRect();
      if (Math.abs(a.top - b.top) > 30) continue; // 窄屏折行跳过跨行线
      const x1 = a.right - wr.left;
      const y1 = a.top + a.height / 2 - wr.top;
      const x2 = b.left - wr.left;
      const y2 = b.top + b.height / 2 - wr.top;
      const c = Math.max(12, (x2 - x1) * 0.5);
      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + c).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - c).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      const isDone = state.completedSteps.has(i);
      const isActive = i === state.currentTrainStep;

      const basePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      basePath.setAttribute('d', d);
      basePath.setAttribute('fill', 'none');
      basePath.setAttribute('stroke', isDone ? colDone : (isActive ? colActive : colIdle));
      basePath.setAttribute('stroke-width', isDone || isActive ? '2' : '1.5');
      basePath.setAttribute('stroke-opacity', isDone || isActive ? '0.45' : '1');
      frag.appendChild(basePath);

      if ((isDone || isActive) && !state.reducedMotion) {
        const flowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        flowPath.setAttribute('d', d);
        flowPath.setAttribute('fill', 'none');
        flowPath.setAttribute('stroke', isDone ? colDone : colActive);
        flowPath.setAttribute('stroke-width', '2.4');
        flowPath.setAttribute('class', 'pipe-flow-overlay');
        flowPath.style.animationDelay = `${(-i * 0.24).toFixed(2)}s`;
        frag.appendChild(flowPath);
      }
    }
    svg.appendChild(frag);
  }

  function startPipelinePulse() {
    const wrap = $('#pipeline-wrap');
    if (wrap && typeof ResizeObserver !== 'undefined' && !pipelineResizeObs) {
      pipelineResizeObs = new ResizeObserver(() => {
        if (state.activeStage === 'train') drawPipelineCurves();
      });
      pipelineResizeObs.observe(wrap);
    }
  }

  $$('#pipeline-nodes .p-node').forEach(node => {
    node.addEventListener('click', () => {
      const target = Number(node.dataset.step);
      const dir = target > state.currentTrainStep ? 1 : -1;
      loadTrainStep(target, dir);
    });
  });

  // 2.6 同框方向性多步抽屉加载
  async function loadTrainStep(stepIdx, dir = 1) {
    const content = $('#step-sheet-content');
    if (dir !== 0 && !state.reducedMotion) {
      content.classList.add(dir > 0 ? 'slide-out-left' : 'slide-out-right');
      await new Promise(r => setTimeout(r, 140));
    }

    state.currentTrainStep = stepIdx;
    const hasBase = !!(state.ctx.base_model_repo || state.ctx.base_model || '').trim();
    let plan;
    if (!hasBase && stepIdx === 3) {
      plan = {
        step: 3,
        id: 'model_fetch',
        missing_base_model: true,
        title: '拉取基座权重（尚未选择基座）',
        subtitle: '当前尚未选定任何训练基座模型，因此不会擅自套用上次缓存或默认模型。',
        why: '不同架构（FLUX / SDXL / SD3.5 / DiT）的权重仓库与下载源完全不同，请先在「02 基座」页确认目标模型。',
        action_label: '请先前往「02 基座」页面选择或检索一个 Hugging Face 基座模型',
        command: '# 尚未选择训练基座：请先在顶部「02 基座」页面点选任意开源模型或粘贴 owner/repo，系统将自动生成高速拉取命令。',
        sample_ok_output: '',
        sample_err_outputs: [],
      };
    } else if (!hasBase && stepIdx === 4) {
      plan = {
        step: 4,
        id: 'train_launch',
        missing_base_model: true,
        title: '动态生成配置并启动训练（尚未选择基座）',
        subtitle: '尚未选定训练基座，无法生成对应模型架构的训练 YAML。',
        why: '请先在顶部「02 基座」页面选定目标模型，系统会自动按所选架构与实测显存推算超参。',
        action_label: '请先前往「02 基座」页面选择基座模型，再回来生成动态开训命令',
        command: '# 尚未选择训练基座：请先在顶部「02 基座」页面选择目标模型后再生成动态 YAML 与开训命令。',
        sample_ok_output: '',
        sample_err_outputs: [],
      };
    } else {
      plan = await api('/api/step/plan', { step: stepIdx, ctx: state.ctx });
    }
    state.currentPlan = plan;

    $('#step-badge').textContent = `0${stepIdx + 1} / 06`;
    const stTitle = $('#step-title');
    stTitle.dataset.i18nOrig = plan.title;
    stTitle.textContent = I18N ? I18N.translateText(plan.title) : plan.title;
    $('#step-subtitle').textContent = plan.subtitle;
    $('#step-why').textContent = plan.why;
    const whyOrb = $('#step-why-orb');
    if (whyOrb) {
      whyOrb.dataset.tipTitle = `第 ${stepIdx + 1} 步决策依据`;
      whyOrb.dataset.tip = [plan.subtitle, plan.why].filter(Boolean).join('\n\n');
      FX?.refreshTip(whyOrb);
    }
    const actLbl = $('#step-action-label');
    actLbl.dataset.i18nOrig = plan.action_label;
    actLbl.textContent = I18N ? I18N.translateText(plan.action_label) : plan.action_label;
    $('#step-cmd-code').textContent = plan.command;
    $('#step-cmd-code').hidden = true;
    $('#btn-toggle-code').textContent = I18N ? I18N.t('btnCode') : '代码';
    $('#step-output-input').value = '';
    $('#decision-card').hidden = true;
    resetTrainThinking();

    // 演练按钮（折叠在底部，完整保留所有演练能力但不打扰主视线）
    const simWrap = $('#sim-chips');
    const simDrawer = $('#sim-drawer');
    const errSamples = plan.sample_err_outputs || [];
    if (simDrawer) simDrawer.hidden = errSamples.length === 0;
    simWrap.innerHTML = '';
    errSamples.forEach(sample => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sim-chip';
      b.textContent = sample.label;
      b.addEventListener('click', () => {
        $('#step-output-input').value = sample.text;
        if (simDrawer) simDrawer.open = false;
        pushToast('已填入典型报错样例', '点击「分析并推进」体验自动排错', 'info');
      });
      simWrap.appendChild(b);
    });

    content.classList.remove('slide-out-left', 'slide-out-right');
    updatePipelineNodes();
    updateConcentricRings();
    setIsland('idle', `第 ${stepIdx + 1} 步：${plan.title}`);
  }

  $('#btn-toggle-code').addEventListener('click', () => {
    const code = $('#step-cmd-code');
    code.hidden = !code.hidden;
    $('#btn-toggle-code').textContent = I18N
      ? (code.hidden ? I18N.t('btnCode') : I18N.t('btnHideCode'))
      : (code.hidden ? '代码' : '收起');
  });

  $('#btn-copy-cmd').addEventListener('click', () => {
    if (!state.currentPlan) return;
    if (state.currentPlan.missing_base_model) {
      pushToast('尚未选择基座', '请先前往「02 基座」页面选择或检索 Hugging Face 模型', 'info');
      return;
    }
    navigator.clipboard?.writeText(state.currentPlan.command);
    pushToast('指令已复制', '直接去云端终端粘贴回车，再把结果贴回来', 'ok');
  });

  $('#btn-sim-ok').addEventListener('click', () => {
    if (!state.currentPlan) return;
    if (state.currentPlan.missing_base_model) {
      pushToast('尚未选择基座', '请先前往「02 基座」页面选择基座模型，再演练此步骤', 'info');
      return;
    }
    $('#step-output-input').value = state.currentPlan.sample_ok_output || '';
  });

  $('#btn-run-ssh').addEventListener('click', async () => {
    if (state.currentPlan?.missing_base_model) {
      pushToast('尚未选择基座', '请先前往「02 基座」页面选择基座模型', 'info');
      return;
    }
    const target = $('#ssh-target').value.trim();
    if (!target) {
      pushToast('缺少 SSH 地址', '请先在阶段 02 填入 SSH 连接地址', 'err');
      return;
    }
    setIsland('busy', 'SSH 远程执行中...');
    setTrainCardBusy(true);
    try {
      const res = await api('/api/step/exec-ssh', { ssh_target: target, command: state.currentPlan.command });
      $('#step-output-input').value = res.output || '(无输出)';
      pushToast('SSH 返回结果', `退出码 ${res.returncode}，点击分析并决策下一步`, res.returncode === 0 ? 'ok' : 'err');
      setIsland(res.returncode === 0 ? 'ok' : 'warn', `SSH 执行返回 (${res.returncode})`);
    } catch (err) {
      setIsland('error', 'SSH 连接失败');
      pushToast('SSH 失败', err.message, 'err');
    } finally {
      setTrainCardBusy(false);
    }
  });

  function getActiveBrainDisplay() {
    const ab = state.brain.active_brain || { provider: 'builtin', label: '内置规则引擎', model: '' };
    const matched = (state.brain.harnesses || []).find(x => x.id === ab.provider);
    if (ab.provider === 'builtin' || (matched && !isHarnessReady(matched))) {
      return '内置规则引擎';
    }
    const label = ab.label || ab.provider;
    const model = (ab.model || '').trim();
    return model && !label.toLowerCase().includes(model.toLowerCase()) ? `${label} · ${model}` : label;
  }

  function renderDecisionBrainTag(analyzedBy, usedExternal) {
    const tag = $('#decision-brain-tag');
    if (!tag) return;
    if (!analyzedBy) {
      tag.hidden = true;
      return;
    }
    tag.hidden = false;
    tag.textContent = analyzedBy;
    tag.classList.toggle('is-external', !!usedExternal);
  }

  // ==================== 训练阶段同款 AI 思考流舞台（对标 Stage 01 素材清洗） ====================
  let trainTimerId = null;
  let trainStageTimers = [];
  let trainCollapseTimer = null;
  let trainThinkT0 = 0;

  function clearTrainThinkingTimers() {
    if (trainTimerId) { clearInterval(trainTimerId); trainTimerId = null; }
    trainStageTimers.forEach(id => clearTimeout(id));
    trainStageTimers = [];
    if (trainCollapseTimer) { clearTimeout(trainCollapseTimer); trainCollapseTimer = null; }
  }

  function resetTrainThinking() {
    clearTrainThinkingTimers();
    const box = $('#train-stream-box');
    const beam = $('#train-think-beam');
    if (box) {
      box.hidden = true;
      box.classList.remove('is-thinking');
      box.dataset.bbActive = 'false';
    }
    fx.trainThinkBeam?.setActive(false);
    fx.orbTrainStream?.setPaused(true);
    if (beam) beam.hidden = true;
  }

  function startTrainThinking(mode, brainName, detailLabel = '') {
    const box = $('#train-stream-box');
    const toggle = $('#train-think-toggle');
    const summary = $('#train-think-summary');
    const phase = $('#train-think-phase');
    const timer = $('#train-think-timer');
    const beam = $('#train-think-beam');
    const body = $('#train-think-body');
    if (!box || !toggle || !summary || !body) return;

    clearTrainThinkingTimers();
    box.hidden = false;
    box.classList.add('is-thinking');
    box.dataset.bbActive = 'true';
    toggle.setAttribute('aria-expanded', 'true');
    body.classList.remove('collapsed');

    const baseName = state.ctx.base_model_name || state.ctx.base_model_repo || '当前基座';
    const platObj = state.platforms[state.ctx.platform];
    const platName = platObj ? platObj.name.split('（')[0] : state.ctx.platform;
    const stepNo = `0${state.currentTrainStep + 1}`;

    let stages;
    if (mode === 'qa') {
      summary.textContent = `${brainName} 正在结合训练步数与 Loss 评估「${detailLabel}」反馈…`;
      stages = [
        { delay: 0, orb: 'searching', tint: { r: 91, g: 140, b: 255 }, badge: '读取遥测', text: `读取当前步数 ${state.ctx.current_step}/${state.ctx.total_steps} 与最新 Loss ${Number(state.ctx.latest_loss || 0.42).toFixed(4)}` },
        { delay: 1100, orb: 'weaving', tint: { r: 237, g: 82, b: 168 }, badge: '模型评估', text: `调用 ${brainName} 结合基座 ${baseName} 研判「${detailLabel}」成因` },
        { delay: 2900, orb: 'shaping', tint: { r: 36, g: 214, b: 184 }, badge: '生成调参', text: '推算学习率、拟合强度与 Checkpoint 取用建议…' },
      ];
    } else {
      summary.textContent = `${brainName} 正在分析第 ${stepNo} 步终端输出并决策下一步…`;
      stages = [
        { delay: 0, orb: 'searching', tint: { r: 91, g: 140, b: 255 }, badge: '解析日志', text: `读取第 ${stepNo} 步终端返回，提取显卡、显存、磁盘与报错栈信号` },
        { delay: 1100, orb: 'solving', tint: { r: 158, g: 112, b: 255 }, badge: '核对上下文', text: `对齐 ${platName} 算力环境与基座 ${baseName} 的显存/网络约束` },
        { delay: 2600, orb: 'weaving', tint: { r: 237, g: 82, b: 168 }, badge: '模型推理', text: `交由 ${brainName} 深度诊断日志状态并判断是否需要自愈修复` },
        { delay: 5400, orb: 'shaping', tint: { r: 36, g: 214, b: 184 }, badge: '收敛决策', text: '校验可执行参数补丁并准备下一条极简指令…' },
      ];
    }

    if (timer) {
      timer.hidden = false;
      timer.classList.remove('is-done');
      timer.textContent = '0.0s';
    }
    if (beam) beam.hidden = false;
    fx.trainThinkBeam?.setActive(true);
    fx.orbTrainStream?.setPaused(false);

    body.innerHTML = `<div class="think-stage-list">${stages.map((st, idx) => `
      <div class="think-stage-row ${idx === 0 ? 'is-active' : 'is-pending'}" data-stage-idx="${idx}">
        <span class="think-stage-dot" aria-hidden="true"></span>
        <span class="think-stage-text">${escapeHtml(st.text)}</span>
      </div>`).join('')}</div>`;

    const applyStage = idx => {
      const st = stages[idx];
      if (!st) return;
      fx.orbTrainStream?.setState(st.orb);
      fx.orbTrainStream?.setTint(st.tint);
      if (phase) {
        phase.hidden = false;
        phase.textContent = st.badge;
      }
      $$('.think-stage-row', body).forEach((row, i) => {
        row.classList.toggle('is-done', i < idx);
        row.classList.toggle('is-active', i === idx);
        row.classList.toggle('is-pending', i > idx);
        const dot = $('.think-stage-dot', row);
        if (dot) dot.textContent = i < idx ? '✓' : '';
      });
    };

    applyStage(0);
    stages.slice(1).forEach((st, offset) => {
      trainStageTimers.push(setTimeout(() => applyStage(offset + 1), st.delay));
    });

    trainThinkT0 = performance.now();
    trainTimerId = setInterval(() => {
      if (timer) timer.textContent = `${((performance.now() - trainThinkT0) / 1000).toFixed(1)}s`;
    }, 100);
  }

  async function finishTrainThinking(res, mode = 'evaluate') {
    clearTrainThinkingTimers();
    const box = $('#train-stream-box');
    const toggle = $('#train-think-toggle');
    const summary = $('#train-think-summary');
    const phase = $('#train-think-phase');
    const timer = $('#train-think-timer');
    const beam = $('#train-think-beam');
    const body = $('#train-think-body');
    if (!box || !summary || !body) return;

    const elapsed = ((performance.now() - (trainThinkT0 || performance.now())) / 1000).toFixed(1);
    box.classList.remove('is-thinking');
    box.dataset.bbActive = 'false';
    fx.trainThinkBeam?.setActive(false);
    if (beam) setTimeout(() => { if (!box.classList.contains('is-thinking')) beam.hidden = true; }, 320);
    if (phase) phase.hidden = true;
    if (timer) {
      timer.textContent = `${elapsed}s`;
      timer.classList.add('is-done');
    }
    const isErr = res.verdict === 'error_repair';
    fx.orbTrainStream?.setState('breathing');
    fx.orbTrainStream?.setTint(isErr ? { r: 248, g: 113, b: 113 } : { r: 52, g: 211, b: 153 });

    const thoughts = Array.isArray(res.thoughts) && res.thoughts.length
      ? res.thoughts
      : [
          `已解析终端/遥测上下文（基座：${state.ctx.base_model_name || '未选'} · 显卡：${state.ctx.gpu_name || '待探测'}）`,
          `由 ${res.analyzed_by || '内置规则引擎'} 给出结论：${res.title || ''}`,
        ];

    body.innerHTML = '';
    for (const line of thoughts) {
      const div = document.createElement('div');
      div.className = 'stream-line';
      div.textContent = `· ${line}`;
      body.appendChild(div);
      await new Promise(r => setTimeout(r, state.reducedMotion ? 8 : 80));
    }

    const who = res.analyzed_by || '内置规则引擎';
    const verb = mode === 'qa' ? '验收分析完成' : '智能诊断完成';
    summary.textContent = `${verb} · ${who} · ${res.title || ''}`;
    fx.orbTrainStream?.setPaused(true);

    // 2.2 秒后优雅折叠为单行摘要，把视觉重心交给下方决策卡（点击可随时再展开）
    trainCollapseTimer = setTimeout(() => {
      if (!box.classList.contains('is-thinking')) {
        toggle?.setAttribute('aria-expanded', 'false');
        body.classList.add('collapsed');
      }
    }, 2200);
  }

  function failTrainThinking(msg) {
    clearTrainThinkingTimers();
    const box = $('#train-stream-box');
    const summary = $('#train-think-summary');
    const phase = $('#train-think-phase');
    const beam = $('#train-think-beam');
    if (!box) return;
    box.classList.remove('is-thinking');
    box.dataset.bbActive = 'false';
    fx.trainThinkBeam?.setActive(false);
    fx.orbTrainStream?.setPaused(true);
    if (beam) beam.hidden = true;
    if (phase) phase.hidden = true;
    if (summary) summary.textContent = `诊断中断：${msg || '请检查接入的模型或重试'}`;
  }

  $('#train-think-toggle')?.addEventListener('click', () => {
    const btn = $('#train-think-toggle');
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!expanded));
    $('#train-think-body')?.classList.toggle('collapsed', expanded);
  });

  // 核心：分析当前步输出 → 优先由用户接入的大模型推理诊断（支持 SSE 实时阶段进度与中途停止）
  let activeTrainTask = null;
  $('#btn-cancel-train')?.addEventListener('click', () => {
    if (!activeTrainTask) return;
    const { taskId, controller } = activeTrainTask;
    activeTrainTask = null;
    cancelServerTask(taskId);
    controller?.abort();
  });

  function updateTrainThinkingPhase(idx, liveText, liveBadge) {
    const phase = $('#train-think-phase');
    const body = $('#train-think-body');
    if (phase && liveBadge) {
      phase.hidden = false;
      phase.textContent = liveBadge;
    }
    if (!body) return;
    const rows = $$('.think-stage-row', body);
    const clamped = Math.max(0, Math.min(rows.length - 1, idx));
    rows.forEach((row, i) => {
      row.classList.toggle('is-done', i < clamped);
      row.classList.toggle('is-active', i === clamped);
      row.classList.toggle('is-pending', i > clamped);
      const dot = $('.think-stage-dot', row);
      if (dot) dot.textContent = i < clamped ? '✓' : '';
      if (i === clamped && liveText) {
        const tEl = $('.think-stage-text', row);
        if (tEl) tEl.textContent = liveText;
      }
    });
  }

  $('#btn-evaluate-step').addEventListener('click', async () => {
    if (state.currentPlan?.missing_base_model) {
      pushToast('尚未选择基座', '请先前往「02 基座」页面点选或检索 Hugging Face 基座模型', 'info');
      return;
    }
    const out = $('#step-output-input').value.trim();
    if (!out) {
      pushToast('请先贴入返回结果', '可以把云端终端文字粘进来，或点右边「模拟正常通过 / 演练报错」体验', 'err');
      return;
    }
    const brainName = getActiveBrainDisplay();
    setIsland('busy', `正在用 ${brainName} 诊断终端反馈…`);
    const orbSpan = $('#step-orb-badge > span');
    if (orbSpan) orbSpan.textContent = `${brainName} 诊断中`;
    $('#decision-card').hidden = true;
    startTrainThinking('evaluate', brainName);
    const cancelTrainBtn = $('#btn-cancel-train');
    if (cancelTrainBtn) cancelTrainBtn.hidden = false;
    setTrainCardBusy(true);
    FX?.triggerDistortionWave($('#btn-evaluate-step'), 'ocean', 'subtle');

    const taskId = generateTaskId('eval');
    const controller = new AbortController();
    activeTrainTask = { taskId, controller };

    try {
      const res = await runMorphAction($('#btn-evaluate-step'), async () => {
        const payload = {
          task_id: taskId,
          step: state.currentTrainStep,
          output: out,
          ctx: state.ctx,
          brain_cfg: state.brain.active_brain,
          lang: I18N ? I18N.getLang() : 'zh-CN',
        };
        try {
          return await apiStream('/api/step/evaluate-stream', payload, {
            onPhase: ev => {
              updateTrainThinkingPhase(Number(ev.stage ?? 0), ev.text || null, ev.badge || null);
            },
          }, controller.signal);
        } catch (sErr) {
          if (sErr && sErr.message === 'SSE_UNAVAILABLE') {
            return await api('/api/step/evaluate', payload);
          }
          throw sErr;
        }
      }, '已决策');

      state.ctx = res.ctx || state.ctx;
      syncFactsBar();
      await finishTrainThinking(res, 'evaluate');

      const card = $('#decision-card');
      const pill = $('#decision-pill');
      const choicesWrap = $('#decision-choices');
      card.hidden = false;
      fx.diagBot?.triggerHop();
      card.classList.remove('is-error', 'is-ok');
      renderDecisionBrainTag(res.analyzed_by || (res.used_external_brain ? brainName : '内置规则引擎'), !!res.used_external_brain);
      $('#decision-title').textContent = res.title;
      const expEl = $('#decision-explanation');
      expEl.classList.add('md-body');
      expEl.innerHTML = renderSafeMarkdown(res.explanation || '');
      choicesWrap.innerHTML = '';

      if (res.verdict === 'ok') {
        state.blockedStep = null;
        state.completedSteps.add(state.currentTrainStep);
        card.classList.add('is-ok');
        pill.textContent = '验证通过 · 自动推进';
        FX?.triggerDistortionWave(card, 'green', 'subtle');
        appendDecisionLog('ok', res.title, res.explanation);
        setIsland('ok', res.title, res.analyzed_by || '');
        updatePipelineNodes();
        updateConcentricRings();

        if (res.next_step !== state.currentTrainStep) {
          const goBtn = document.createElement('button');
          goBtn.type = 'button';
          goBtn.className = 'choice-btn';
          goBtn.innerHTML = `<strong>进入第 ${res.next_step + 1} 步 →</strong><span>系统已根据本步结果生成了下一条极简指令</span>`;
          goBtn.addEventListener('click', () => loadTrainStep(res.next_step, 1));
          choicesWrap.appendChild(goBtn);
          // 留出从容阅读思考过程与结论的窗口（也可随时点按钮立即推进）
          const autoDelay = res.used_external_brain ? 4800 : 2600;
          const expectedStep = state.currentTrainStep;
          setTimeout(() => {
            if (state.activeStage === 'train' && state.currentTrainStep === expectedStep && !state.blockedStep) {
              loadTrainStep(res.next_step, 1);
            }
          }, autoDelay);
        } else {
          const handoffBtn = document.createElement('button');
          handoffBtn.type = 'button';
          handoffBtn.className = 'choice-btn';
          handoffBtn.innerHTML = '<strong>进入训后一键交付与出图向导 →</strong><span>一键选定甜点权重、关停云卡省费、导出 ComfyUI 工作流与专属提示词</span>';
          handoffBtn.addEventListener('click', () => {
            FX?.triggerDistortionWave(handoffBtn, 'green', 'full');
            switchStage('assets');
          });
          choicesWrap.appendChild(handoffBtn);
          pushToast('状态已同步', res.title, 'ok');
        }
      } else {
        state.blockedStep = state.currentTrainStep;
        if (res.verdict === 'error_repair') card.classList.add('is-error');
        pill.textContent = res.verdict === 'error_repair' ? '发现报错 · 自动提供修复方案' : '需要你的意见 · 请拍板';
        appendDecisionLog('err', res.title, res.explanation);
        setIsland(res.verdict === 'error_repair' ? 'error' : 'warn', res.title, res.analyzed_by || '');
        updatePipelineNodes();

        (res.choices || []).forEach(ch => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'choice-btn';
          b.innerHTML = `<strong>${escapeHtml(ch.label)}</strong><span>${escapeHtml(ch.desc)}</span>`;
          b.addEventListener('click', () => {
            Object.assign(state.ctx, ch.patch || {});
            state.blockedStep = null;
            syncBaseModelUI();
            syncFactsBar();
            appendDecisionLog('ok', `已采纳决策：${ch.label}`, '已按新方案动态重写该步骤指令。');
            pushToast('策略已更新', `已按「${ch.label}」重新生成当前步骤指令`, 'ok');
            loadTrainStep(ch.next_step, 0);
          });
          choicesWrap.appendChild(b);
        });
      }
    } catch (err) {
      if (err && (err.isCancelled || err.name === 'AbortError')) {
        failTrainThinking('已手动停止本次模型诊断');
        setIsland('idle', '已停止诊断');
        pushToast('已停止诊断', '你可以编辑终端输出或切换模型后重试', 'info');
      } else {
        failTrainThinking(err.message);
        setIsland('error', '分析失败');
        pushToast('诊断失败', err.message, 'err');
      }
    } finally {
      activeTrainTask = null;
      if (cancelTrainBtn) cancelTrainBtn.hidden = true;
      if (orbSpan) orbSpan.textContent = I18N ? I18N.t('diagnosing') : '诊断中';
      setTrainCardBusy(false);
    }
  });

  function appendDecisionLog(kind, title, desc) {
    const ul = $('#decision-log');
    const li = document.createElement('li');
    li.className = `log-item ${kind}`;
    li.dataset.tipTitle = title;
    li.dataset.tip = desc || title;
    li.innerHTML = `<span class="log-dot"></span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(desc)}</p></div>`;
    ul.prepend(li);
  }

  // 人话验收快捷按钮（同样展示思考过程并优先调用用户接入的大模型结合当前步数与 Loss 给出专属建议）
  $$('#qa-quick button[data-qa]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const qa = btn.dataset.qa;
      const qaLabel = { underfit: '画风偏弱', sweet: '刚刚好', overfit: '过拟合' }[qa] || qa;
      const brainName = getActiveBrainDisplay();
      const orbSpan = $('#step-orb-badge > span');
      setIsland('busy', `正在用 ${brainName} 评估预览图反馈…`);
      if (orbSpan) orbSpan.textContent = `${brainName} 评估中`;
      $('#decision-card').hidden = true;
      startTrainThinking('qa', brainName, qaLabel);
      setTrainCardBusy(true);
      let res = null;
      try {
        res = await api('/api/step/qa', {
          qa,
          ctx: state.ctx,
          brain_cfg: state.brain.active_brain,
          lang: I18N ? I18N.getLang() : 'zh-CN',
        });
      } catch (_) {
        // 兼容未重启旧后端或临时网络异常时的本地平滑回退
        if (qa === 'underfit') {
          state.ctx.intensity = Math.min(95, state.ctx.intensity + 15);
          res = {
            qa, verdict: 'user_decision',
            title: '预览图评估：画风偏弱 · 建议继续训练',
            explanation: `已自动将拟合倾向提高至 ${state.ctx.intensity}%，建议继续训练至下个 300 步节点再复核。`,
            toast_title: '决策建议：继续训练',
            toast_msg: '先跑完下一组 300 步；若到达终点仍偏弱，可直接生成加长步数配置',
            thoughts: [
              `读取遥测：当前步数 ${state.ctx.current_step}/${state.ctx.total_steps} · Loss ${Number(state.ctx.latest_loss || 0.42).toFixed(4)}`,
              `针对「画风偏弱」已将拟合强度上调至 ${state.ctx.intensity}%`,
            ],
            ctx: state.ctx,
            analyzed_by: '内置规则引擎',
            used_external_brain: false,
          };
        } else if (qa === 'overfit') {
          state.ctx.override_lr = '0.00005';
          state.ctx.caption_dropout = '0.10';
          res = {
            qa, verdict: 'error_repair',
            title: '预览图评估：出现过拟合迹象 · 优先回退权重',
            explanation: '建议优先取用前 1~2 个保存的较早权重；如需重训，系统已自动调低学习率至 5e-5 并提高 caption dropout。',
            toast_title: '决策建议：优先回退权重',
            toast_msg: '先用前 300~600 步的存档图，无需重头训练；若要重训参数已自动调柔和',
            thoughts: [
              `读取遥测：当前步数 ${state.ctx.current_step}/${state.ctx.total_steps} · Loss ${Number(state.ctx.latest_loss || 0.42).toFixed(4)}`,
              '检测到过拟合反馈：已自动下调学习率至 5e-5 并提升 caption dropout 至 0.10',
            ],
            ctx: state.ctx,
            analyzed_by: '内置规则引擎',
            used_external_brain: false,
          };
        } else {
          res = {
            qa: 'sweet', verdict: 'ok',
            title: '预览图评估：达到最佳甜点 · 可以收网',
            explanation: '建议立刻在云端右键下载当前步数对应的 .safetensors 到本机保存，并停止免费实例节省时长。',
            toast_title: '恭喜完成训练！',
            toast_msg: '快去云端 output/ 右键下载对应 .safetensors 权重吧',
            thoughts: [
              `读取遥测：当前步数 ${state.ctx.current_step}/${state.ctx.total_steps} · Loss ${Number(state.ctx.latest_loss || 0.42).toFixed(4)}`,
              '已确认进入最佳甜点区间，建议立即归档权重并停机节省算力',
            ],
            ctx: state.ctx,
            analyzed_by: '内置规则引擎',
            used_external_brain: false,
          };
        }
      } finally {
        if (orbSpan) orbSpan.textContent = I18N ? I18N.t('diagnosing') : '诊断中';
        setTrainCardBusy(false);
      }

      if (!res) return;
      state.ctx = res.ctx || state.ctx;
      syncFactsBar();
      await finishTrainThinking(res, 'qa');

      const card = $('#decision-card');
      const pill = $('#decision-pill');
      const choicesWrap = $('#decision-choices');
      card.hidden = false;
      fx.diagBot?.triggerHop();
      card.classList.remove('is-error', 'is-ok');
      renderDecisionBrainTag(res.analyzed_by || (res.used_external_brain ? brainName : '内置规则引擎'), !!res.used_external_brain);
      $('#decision-title').textContent = res.title;
      $('#decision-explanation').textContent = res.explanation;
      choicesWrap.innerHTML = '';

      if (qa === 'sweet') {
        state.completedSteps.add(5);
        card.classList.add('is-ok');
        pill.textContent = '验收通过 · 可收网归档';
        const handoffBtn = document.createElement('button');
        handoffBtn.type = 'button';
        handoffBtn.className = 'choice-btn';
        handoffBtn.innerHTML = '<strong>进入训后一键交付与出图向导 →</strong><span>不用自己配流程：一键归档权重、关停云卡省费、导出 ComfyUI .json 与专属配方</span>';
        handoffBtn.addEventListener('click', () => {
          FX?.triggerDistortionWave(handoffBtn, 'green', 'full');
          switchStage('assets');
        });
        choicesWrap.appendChild(handoffBtn);
        updatePipelineNodes();
        updateConcentricRings();
        FX?.triggerDistortionWave(btn, 'green');
        setIsland('ok', res.toast_title || '甜点权重已锁定', res.analyzed_by || '');
        appendDecisionLog('ok', res.title, res.explanation);
        pushToast(res.toast_title || '甜点权重已锁定', res.toast_msg || res.explanation, 'ok');
      } else if (qa === 'overfit') {
        card.classList.add('is-error');
        pill.textContent = '过拟合预警 · 已调柔和参数';
        setIsland('warn', res.toast_title || '出现过拟合迹象', res.analyzed_by || '');
        appendDecisionLog('err', res.title, res.explanation);
        pushToast(res.toast_title || '决策建议：优先回退权重', res.toast_msg || res.explanation, 'info');
      } else {
        pill.textContent = '欠拟合建议 · 已上调拟合强度';
        setIsland('info', res.toast_title || '建议继续训练', res.analyzed_by || '');
        appendDecisionLog('info', res.title, res.explanation);
        pushToast(res.toast_title || '决策建议：继续训练', res.toast_msg || res.explanation, 'info');
      }
    });
  });

  // ==================== 同心活动圆环进度 + Loss 曲线准星 ====================
  function updateConcentricRings() {
    const doneCount = state.completedSteps.size;
    const prepPct = Math.min(1, doneCount / 6);
    const stepPct = state.ctx.total_steps ? Math.min(1, state.ctx.current_step / state.ctx.total_steps) : 0;
    const overall = Math.round((prepPct * 0.45 + stepPct * 0.55) * 100);
    const healthPct = state.blockedStep !== null ? 0.35 : 0.92;

    const setRing = (sel, r, pct) => {
      const el = $(sel);
      if (!el) return;
      const c = 2 * Math.PI * r;
      el.style.strokeDasharray = `${c}`;
      el.style.strokeDashoffset = `${c * (1 - pct)}`;
    };
    setRing('#ring-steps', 56, Math.max(0.04, overall / 100));
    setRing('#ring-prep', 43, Math.max(0.06, prepPct));
    setRing('#ring-health', 30, healthPct);

    animateNumber($('#ring-pct'), overall, '%');
    $('#odo-step').textContent = `${state.ctx.current_step} / ${state.ctx.total_steps}`;
    $('#odo-loss').textContent = Number(state.ctx.latest_loss || 0.42).toFixed(4);
    $('#odo-nodes').textContent = `${doneCount} / 6`;
    const telRaw =
      state.blockedStep !== null ? '等待修复'
      : doneCount >= 6 ? '已完成'
      : doneCount >= 4 ? '训练中'
      : '步进准备中';
    const telEl = $('#telemetry-status');
    telEl.dataset.i18nOrig = telRaw;
    telEl.textContent = I18N ? I18N.translateText(telRaw) : telRaw;
  }

  const lossCanvas = $('#loss-canvas');
  function drawLossCurve() {
    if (!lossCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    const cssW = lossCanvas.clientWidth || 360;
    const cssH = lossCanvas.clientHeight || 118;
    lossCanvas.width = cssW * dpr;
    lossCanvas.height = cssH * dpr;
    const ctx = lossCanvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const pad = { l: 10, r: 10, t: 14, b: 14 };
    const W = cssW - pad.l - pad.r;
    const H = cssH - pad.t - pad.b;
    const pts = state.lossPoints;
    const maxS = pts[pts.length - 1].step || 1800;
    const minL = 0.14, maxL = 0.52;

    const toXY = p => ({
      x: pad.l + (p.step / maxS) * W,
      y: pad.t + (1 - (p.loss - minL) / (maxL - minL)) * H,
    });

    ctx.clearRect(0, 0, cssW, cssH);

    const dark = isDarkTheme();
    // 淡网格线
    ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(27, 26, 24, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = pad.t + (H / 3) * i;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + W, y); ctx.stroke();
    }

    // 面积渐变
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + H);
    grad.addColorStop(0, dark ? 'rgba(91, 140, 255, 0.28)' : 'rgba(36, 87, 214, 0.16)');
    grad.addColorStop(1, dark ? 'rgba(91, 140, 255, 0.0)' : 'rgba(36, 87, 214, 0.0)');
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const { x, y } = toXY(p);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.lineTo(pad.l + W, pad.t + H);
    ctx.lineTo(pad.l, pad.t + H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 曲线
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const { x, y } = toXY(p);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = dark ? '#6aa0ff' : '#2457d6';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 线性插值准星
    const u = Math.max(0, Math.min(1, state.curveHoverX));
    const targetStep = u * maxS;
    let p0 = pts[0], p1 = pts[pts.length - 1];
    for (let i = 0; i < pts.length - 1; i++) {
      if (targetStep >= pts[i].step && targetStep <= pts[i + 1].step) {
        p0 = pts[i]; p1 = pts[i + 1]; break;
      }
    }
    const segT = (p1.step === p0.step) ? 0 : (targetStep - p0.step) / (p1.step - p0.step);
    const interpLoss = p0.loss + (p1.loss - p0.loss) * segT;
    const cx = pad.l + u * W;
    const cy = pad.t + (1 - (interpLoss - minL) / (maxL - minL)) * H;

    ctx.strokeStyle = dark ? 'rgba(106, 160, 255, 0.45)' : 'rgba(36, 87, 214, 0.35)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(cx, pad.t); ctx.lineTo(cx, pad.t + H); ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
    ctx.fillStyle = dark ? '#6aa0ff' : '#2457d6';
    ctx.fill();
    ctx.strokeStyle = dark ? '#12151e' : '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    $('#curve-readout').textContent = `Step ${Math.round(targetStep)} · Loss ${interpLoss.toFixed(3)}`;
  }

  let curveDrag = false;
  const updateCurveFromEvent = e => {
    const r = lossCanvas.getBoundingClientRect();
    state.curveHoverX = (e.clientX - r.left) / r.width;
    drawLossCurve();
  };
  lossCanvas.addEventListener('pointerdown', e => { curveDrag = true; updateCurveFromEvent(e); });
  lossCanvas.addEventListener('pointermove', e => { if (curveDrag || e.buttons === 0) updateCurveFromEvent(e); });
  window.addEventListener('pointerup', () => { curveDrag = false; });

  // ==================== Ollama 风格官方大图标 Harness + 本机订阅模型自动检测 ====================
  const REMOTE_ICON_SLUGS = {
    antigravity: 'antigravity-color',
    claude: 'claude-color',
    codex: 'openai',
    gemini: 'gemini-color',
    ollama: 'ollama',
    lmstudio: 'lmstudio',
    cursor: 'cursor',
    qwen: 'qwen-color',
    opencode: 'opencode',
    copilot: 'githubcopilot',
  };

  const HARNESS_SVGS = {
    antigravity: `<svg viewBox="0 0 36 36" fill="none"><defs><linearGradient id="g-agy" x1="6" y1="6" x2="30" y2="30"><stop offset="0%" stop-color="#4285F4"/><stop offset="48%" stop-color="#34A853"/><stop offset="100%" stop-color="#FBBC05"/></linearGradient></defs><path d="M18 5.5c2.2 0 4.2 1.8 6.8 8.2l4.8 11.8c1 2.4-.7 4.7-3 3.9-2.7-1-5.1-4.8-8.6-4.8s-5.9 3.8-8.6 4.8c-2.3.8-4-1.5-3-3.9l4.8-11.8C13.8 7.3 15.8 5.5 18 5.5Z" fill="url(#g-agy)"/></svg>`,
    claude: `<svg viewBox="0 0 36 36" fill="none"><g stroke="#D97757" stroke-width="2.7" stroke-linecap="round"><line x1="18" y1="4" x2="18" y2="32"/><line x1="4" y1="18" x2="32" y2="18"/><line x1="7.8" y1="7.8" x2="28.2" y2="28.2"/><line x1="28.2" y1="7.8" x2="7.8" y2="28.2"/><line x1="12.5" y1="5.2" x2="23.5" y2="30.8"/><line x1="30.8" y1="12.5" x2="5.2" y2="23.5"/></g><circle cx="18" cy="18" r="3.2" fill="#D97757"/></svg>`,
    codex: `<svg viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="14" fill="#18191B"/><path d="M18 9.2c3.2 0 5.6 1.9 6.3 4.6 2.1 1.2 3.1 3.7 2.2 6.2-.9 2.5-3.4 4-6 3.7-1.4 2-4 2.9-6.5 2-2.5-.9-4.1-3.3-3.9-5.9-1.9-1.5-2.5-4.1-1.4-6.4 1.1-2.3 3.6-3.6 6.1-3.1.9-.7 2-1.1 3.2-1.1Z" stroke="#FFFFFF" stroke-width="1.9" stroke-linejoin="round"/><circle cx="18" cy="18" r="3.2" stroke="#FFFFFF" stroke-width="1.8"/></svg>`,
    gemini: `<svg viewBox="0 0 36 36" fill="none"><defs><linearGradient id="g-gem" x1="5" y1="5" x2="31" y2="31"><stop offset="0%" stop-color="#3B82F6"/><stop offset="55%" stop-color="#6366F1"/><stop offset="100%" stop-color="#EC4899"/></linearGradient></defs><path d="M18 3.5C18 12.2 12.2 18 3.5 18 12.2 18 18 23.8 18 32.5 18 23.8 23.8 18 32.5 18 23.8 18 18 12.2 18 3.5Z" fill="url(#g-gem)"/></svg>`,
    ollama: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#1C1B19"/><path d="M13 11.5c0-2 1.2-3 2-3s1.4 1 1.4 2.8v2.2h3.2v-2.2c0-1.8.6-2.8 1.4-2.8s2 1 2 3v4.2c1.8 1.3 2.8 3.4 2.8 5.8 0 3.7-3.4 6-7.8 6s-7.8-2.3-7.8-6c0-2.4 1-4.5 2.8-5.8v-4.2Z" fill="#FFFFFF"/><circle cx="15.3" cy="20" r="1.4" fill="#1C1B19"/><circle cx="20.7" cy="20" r="1.4" fill="#1C1B19"/><path d="M16.5 23.2c1 .8 2 .8 3 0" stroke="#1C1B19" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    lmstudio: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#3B359E"/><path d="M18 9l9 5.2v10.4L18 29.8l-9-5.2V14.2L18 9Z" stroke="#C7D2FE" stroke-width="2" stroke-linejoin="round"/><path d="M18 9v10.4m0 0l9-5.2m-9 5.2l-9-5.2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/></svg>`,
    cursor: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#15171A"/><path d="M11 10l15 7.2-6.6 2.4-2.4 6.6L11 10Z" fill="#FFFFFF"/></svg>`,
    qwen: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#5B46E8"/><path d="M18 8.5l8.5 4.9v9.8L18 28.1l-8.5-4.9v-9.8L18 8.5Z" stroke="#FFFFFF" stroke-width="2.1" stroke-linejoin="round"/><path d="M18 14.5l4.2 7.5h-8.4L18 14.5Z" fill="#FFFFFF"/></svg>`,
    opencode: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#23262C"/><rect x="10" y="10" width="16" height="16" rx="3.5" stroke="#FFFFFF" stroke-width="2.3"/><rect x="15" y="15" width="6" height="6" rx="1.2" fill="#9CE9FE"/></svg>`,
    copilot: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#1E293B"/><rect x="9" y="13" width="18" height="11" rx="5.5" stroke="#FFFFFF" stroke-width="2.1"/><circle cx="14.5" cy="18.5" r="1.8" fill="#38BDF8"/><circle cx="21.5" cy="18.5" r="1.8" fill="#38BDF8"/></svg>`,
    api: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#FEF3C7"/><circle cx="12" cy="18" r="3" fill="#B45309"/><circle cx="24" cy="12" r="3" fill="#B45309"/><circle cx="24" cy="24" r="3" fill="#B45309"/><path d="M14.7 16.6l6.6-3.2M14.7 19.4l6.6 3.2" stroke="#B45309" stroke-width="2.1" stroke-linecap="round"/></svg>`,
    terminal: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#27272A"/><path d="M11 13.5l5.2 4.5-5.2 4.5M18.5 22.5h6.5" stroke="#F4F4F5" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    builtin: `<svg viewBox="0 0 36 36" fill="none"><rect x="3" y="3" width="30" height="30" rx="9" fill="#E8F7EE"/><circle cx="18" cy="18" r="8.5" stroke="#178048" stroke-width="2.2"/><circle cx="18" cy="18" r="3.5" fill="#178048"/></svg>`,
  };

  function populateHarnessIcon(container, iconName) {
    const slug = REMOTE_ICON_SLUGS[iconName];
    if (!slug) {
      container.innerHTML = HARNESS_SVGS[iconName] || HARNESS_SVGS.builtin;
      return;
    }
    const cdnUrl = `https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons/${slug}.svg`;
    const primaryUrl = state.offlineMode ? cdnUrl : `/api/icon/${iconName}`;
    const img = document.createElement('img');
    img.alt = iconName;
    img.decoding = 'async';
    img.src = primaryUrl;
    img.onerror = () => {
      if (img.dataset.triedCdn !== '1' && primaryUrl !== cdnUrl) {
        img.dataset.triedCdn = '1';
        img.src = cdnUrl;
      } else {
        container.innerHTML = HARNESS_SVGS[iconName] || HARNESS_SVGS.builtin;
      }
    };
    container.innerHTML = '';
    container.appendChild(img);
  }

  function isHarnessReady(h) {
    if (!h) return false;
    if (h.kind === 'builtin' || h.kind === 'api' || h.kind === 'custom_cli') return true;
    if (!h.installed) return false;
    if (h.kind === 'cli' && h.logged_in === false) return false;
    if ((h.kind === 'ollama' || h.kind === 'lmstudio') && (!h.running || !Array.isArray(h.models) || !h.models.length)) return false;
    return true;
  }

  function clearBmpError() {
    const errEl = $('#bmp-error');
    if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    const inp = $('#cfg-model-input');
    if (inp) inp.classList.remove('is-invalid');
  }

  function showBmpError(msg) {
    const errEl = $('#bmp-error');
    if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
    const inp = $('#cfg-model-input');
    if (inp) { inp.classList.add('is-invalid'); inp.focus(); }
  }

  function syncTopbarBrain() {
    const tr = s => (I18N && I18N.translateText ? I18N.translateText(s) : s);
    const ab = state.brain.active_brain || { provider: 'builtin', label: '内置本地引擎', model: '' };
    const matched = (state.brain.harnesses || []).find(x => x.id === ab.provider);
    const evalBtn = $('#btn-evaluate-step');
    if (matched && !isHarnessReady(matched)) {
      const why = !matched.installed ? '尚未安装' : (matched.logged_in === false ? '待登录' : '未就绪');
      const rawFallbackLabel = `${tr('内置引擎')} (${tr(matched.name)} · ${tr(why === '尚未安装' ? '未安装' : why)})`;
      $('#topbar-brain-label').textContent = rawFallbackLabel.slice(0, 28);
      $('#brain-active-summary').textContent = tr(`当前回退：内置零成本本地引擎（${matched.name} ${why}）`);
      if (evalBtn) evalBtn.dataset.tipMeta = '当前诊断模型：内置规则引擎';
      if (typeof syncExploreModelPicker === 'function') syncExploreModelPicker();
      return;
    }
    const modelSuffix = ab.model ? ` · ${ab.model}` : '';
    const shortLabel = ab.provider === 'builtin' ? tr('内置引擎') : tr(ab.label || ab.provider);
    $('#topbar-brain-label').textContent = `${shortLabel}${modelSuffix}`.slice(0, 28);
    const rawSummary = `当前已接入：${ab.label || ab.provider}${modelSuffix || (ab.provider === 'builtin' ? '' : '（默认模型）')}`;
    $('#brain-active-summary').textContent = tr(rawSummary);
    if (evalBtn) evalBtn.dataset.tipMeta = `当前诊断模型：${getActiveBrainDisplay()}`;
    if (typeof syncExploreModelPicker === 'function') syncExploreModelPicker();
  }

  const FALLBACK_INSTALL_INFO = {
    antigravity: { can_auto_install: true, install_cmd: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', login_cmd: 'agy', docs_url: 'https://antigravity.google/docs/getting-started', note: '安装 Google 官方 Antigravity CLI (agy)，装完后自动唤起终端登录，直接复用你的 Antigravity 账号模型。' },
    claude_code: { can_auto_install: true, install_cmd: 'curl -fsSL https://claude.ai/install.sh | bash', login_cmd: 'claude', docs_url: 'https://docs.anthropic.com/en/docs/claude-code', note: '官方原生安装脚本（免 Node.js 依赖），装完后运行 claude 登录 Claude Pro / Max 订阅即可。' },
    codex_cli: { can_auto_install: true, install_cmd: 'npm install -g @openai/codex', login_cmd: 'codex', docs_url: 'https://github.com/openai/codex', note: '安装 OpenAI 官方 Codex CLI，装完后运行 codex 登录 ChatGPT Plus / Pro 订阅账号。' },
    gemini_cli: { can_auto_install: true, install_cmd: 'npm install -g @google/gemini-cli', login_cmd: 'gemini', docs_url: 'https://github.com/google-gemini/gemini-cli', note: '安装 Google 官方 Gemini CLI，装完后在终端运行 gemini 登录 Google 账号即可使用。' },
    qwen_code: { can_auto_install: true, install_cmd: 'npm install -g @qwen-code/qwen-code@latest', login_cmd: 'qwen', docs_url: 'https://github.com/QwenLM/qwen-code', note: '安装通义千问官方 Qwen Code CLI，装完后执行 qwen 登录即可。' },
    cursor_agent: { can_auto_install: true, install_cmd: 'curl https://cursor.com/install -fsS | bash', login_cmd: 'cursor-agent login', docs_url: 'https://cursor.com/cli', note: '安装 Cursor 官方 Agent CLI。' },
    opencode: { can_auto_install: true, install_cmd: 'curl -fsSL https://opencode.ai/install | bash', login_cmd: 'opencode', docs_url: 'https://opencode.ai', note: '安装开源终端 Agent OpenCode。' },
    copilot_cli: { can_auto_install: true, install_cmd: 'npm install -g @github/copilot', login_cmd: 'copilot', docs_url: 'https://github.com/github/copilot-cli', note: '安装 GitHub Copilot CLI，装完后登录 GitHub 订阅账号。' },
    ollama: { can_auto_install: true, install_cmd: 'brew install --cask ollama', login_cmd: 'ollama serve', docs_url: 'https://ollama.com/download', note: '安装 Ollama macOS 应用；装完后可运行 ollama pull qwen2.5vl 拉取视觉模型。' },
    lm_studio: { can_auto_install: true, install_cmd: 'brew install --cask lm-studio', login_cmd: 'open -a "LM Studio"', docs_url: 'https://lmstudio.ai/', note: '安装 LM Studio 桌面端并开启 Local Server (1234 端口)。' },
  };

  function openBrainModal() {
    hideInstallPrompt();
    renderBrainModal();
    const activeId = state.brain.active_brain?.provider || 'builtin';
    const activeH = (state.brain.harnesses || []).find(x => x.id === activeId);
    if (activeH && !activeH.installed && (activeH.kind === 'cli' || activeH.kind === 'ollama' || activeH.kind === 'lmstudio')) {
      openInstallPrompt(activeH);
    } else {
      renderModelPanel(activeId);
    }
    $('#brain-modal').hidden = false;
    requestAnimationFrame(() => {
      FX?.redrawMetal();
      fx.brainBot?.triggerHop();
    });
  }

  function closeBrainModal() {
    hideInstallPrompt();
    $('#brain-modal').hidden = true;
    try { localStorage.setItem('loomtrain_brain_onboarded', '1'); } catch (_) {}
  }

  let installPollTimer = null;
  let pendingInstallHarness = null;

  function hideInstallPrompt() {
    if (installPollTimer) { clearInterval(installPollTimer); installPollTimer = null; }
    pendingInstallHarness = null;
    const box = $('#brain-install-prompt');
    if (box) box.hidden = true;
  }

  function openInstallPrompt(h) {
    if (installPollTimer) { clearInterval(installPollTimer); installPollTimer = null; }
    pendingInstallHarness = h;
    const info = h.install_info || FALLBACK_INSTALL_INFO[h.id] || {};
    const box = $('#brain-install-prompt');
    $('#brain-model-panel').hidden = true;
    box.hidden = false;

    const tr = s => (I18N && I18N.translateText ? I18N.translateText(s) : s);
    const trTip = s => (I18N && I18N.translateTip ? I18N.translateTip(s) : s);
    populateHarnessIcon($('#bip-icon'), h.icon);
    $('#bip-title').textContent = tr(`本机尚未安装 ${h.name}，是否一键安装？`);
    $('#bip-note').textContent = trTip(info.note || `确认后将自动下载并安装 ${h.name}，完成后立刻扫描你的订阅模型并接入。`);
    $('#bip-cmd').textContent = info.install_cmd || trTip('请前往官网安装后点击下方「重新扫描本机 CLI」');

    const logDetails = $('#bip-log-details');
    const logEl = $('#bip-log');
    const statusBar = $('#bip-status-bar');
    logDetails.hidden = true;
    logDetails.open = false;
    logEl.textContent = '';
    statusBar.hidden = true;
    statusBar.className = 'bip-status-bar';
    statusBar.textContent = '';

    const installBtn = $('#btn-bip-install');
    installBtn.disabled = false;
    if (state.offlineMode) {
      installBtn.textContent = tr('复制命令去终端安装');
    } else if (info.can_auto_install === false) {
      installBtn.textContent = tr('前往官网下载安装 ↗');
    } else {
      installBtn.textContent = tr(`一键安装 ${h.name} 并接入`);
    }

    $('#btn-bip-login').hidden = true;
    $('#btn-bip-docs').hidden = !info.docs_url;
    box.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
  }

  async function runOneClickInstall() {
    const h = pendingInstallHarness;
    if (!h) return;
    const info = h.install_info || FALLBACK_INSTALL_INFO[h.id] || {};

    if (state.offlineMode) {
      if (info.install_cmd) {
        try { await navigator.clipboard.writeText(info.install_cmd); } catch (_) {}
        pushToast('已复制安装命令', '纯离线页面无法自动执行终端安装；请粘贴到终端运行，或双击 LoomTrain.app 一键安装', 'info');
      } else if (info.docs_url) {
        window.open(info.docs_url, '_blank', 'noopener');
      }
      return;
    }

    if (info.can_auto_install === false) {
      if (info.docs_url) window.open(info.docs_url, '_blank', 'noopener');
      pushToast('已打开官网下载页', '安装完成后回到这里点「重新扫描本机 CLI」即可自动接入', 'info');
      return;
    }

    const installBtn = $('#btn-bip-install');
    const logDetails = $('#bip-log-details');
    const logEl = $('#bip-log');
    const statusBar = $('#bip-status-bar');
    installBtn.disabled = true;
    installBtn.textContent = `正在安装 ${h.name}…`;
    statusBar.hidden = false;
    statusBar.className = 'bip-status-bar';
    statusBar.textContent = `正在后台下载并安装 ${h.name}（通常需 15~60 秒），装完后会自动为你弹出登录向导…`;
    logDetails.hidden = false;
    logDetails.open = false;
    logEl.textContent = `$ ${info.install_cmd || ''}\n正在启动安装任务，请稍候…`;

    try {
      const started = await api('/api/brain/install', { provider: h.id });
      const jobId = started.job_id;
      installPollTimer = setInterval(async () => {
        try {
          const st = await api(`/api/brain/install-status?job_id=${encodeURIComponent(jobId)}`);
          logEl.textContent = st.log || '';
          logEl.scrollTop = logEl.scrollHeight;

          if (st.status === 'done' || st.status === 'error') {
            clearInterval(installPollTimer);
            installPollTimer = null;
            if (st.brain) {
              state.brain = st.brain;
              renderBrainModal();
            }
            const refreshed = (state.brain.harnesses || []).find(x => x.id === h.id);
            if (st.status === 'done' && refreshed && refreshed.installed) {
              installBtn.textContent = '安装完成 ✓';
              statusBar.className = 'bip-status-bar ok';
              if (info.login_cmd && refreshed.logged_in === false) {
                statusBar.textContent = `✓ ${h.name} 已安装完成！正在为你自动弹出终端并打开浏览器登录页…`;
                $('#btn-bip-login').hidden = false;
                $('#btn-bip-login').textContent = `重新打开登录向导（${info.login_cmd}）`;
                // 装完后直接自动弹出终端登录向导，免多点一次！
                try {
                  await api('/api/brain/open-login', { provider: refreshed.id });
                  pushToast(`${h.name} 安装完成，已弹出登录窗口`, '请在终端/浏览器完成订阅登录，然后点「我已登录，刷新模型」', 'ok');
                } catch (_) {
                  pushToast(`${h.name} 安装完成！`, '请点击「打开登录向导」完成账号授权', 'ok');
                }
              } else {
                statusBar.textContent = `✓ ${h.name} 安装完成并已就绪！`;
                pushToast(`${h.name} 安装成功！`, '已自动接入并同步可用模型', 'ok');
                hideInstallPrompt();
              }
              await saveBrainWithModel(refreshed.id, refreshed.name, (refreshed.models && refreshed.kind !== 'cli' && refreshed.models[0]) || '');
            } else {
              installBtn.disabled = false;
              installBtn.textContent = '重试一键安装';
              statusBar.className = 'bip-status-bar err';
              statusBar.textContent = `安装遇到问题（退出码 ${st.returncode ?? '?'}），已自动展开下方日志方便排查。`;
              logDetails.open = true;
              pushToast('安装未完成', '请查看下方终端日志，或点击「复制命令」在系统终端手动运行', 'err');
            }
          }
        } catch (pollErr) {
          clearInterval(installPollTimer);
          installPollTimer = null;
          installBtn.disabled = false;
          installBtn.textContent = '重试一键安装';
          statusBar.className = 'bip-status-bar err';
          statusBar.textContent = `查询安装进度失败：${pollErr.message}`;
          pushToast('查询安装进度失败', pollErr.message, 'err');
        }
      }, 900);
    } catch (err) {
      installBtn.disabled = false;
      installBtn.textContent = `一键安装 ${h.name} 并接入`;
      statusBar.className = 'bip-status-bar err';
      statusBar.textContent = `无法启动自动安装：${err.message}`;
      logDetails.open = true;
      logEl.textContent = `启动安装失败：${err.message}`;
      pushToast('无法启动自动安装', err.message, 'err');
    }
  }

  function renderModelPanel(providerId) {
    const panel = $('#brain-model-panel');
    const h = (state.brain.harnesses || []).find(x => x.id === providerId);
    if (!h || h.kind === 'builtin' || (!h.installed && (h.kind === 'cli' || h.kind === 'ollama' || h.kind === 'lmstudio'))) {
      panel.hidden = true;
      return;
    }
    const tr = s => (I18N && I18N.translateText ? I18N.translateText(s) : s);
    state.pendingSubProvider = providerId;
    panel.hidden = false;
    clearBmpError();
    $('#bmp-provider-name').textContent = tr(h.name);
    $('#bmp-hint').textContent = tr(h.models_source || '点选检测到的模型，或留空沿用默认配置');

    const ab = state.brain.active_brain || {};
    const curModel = ab.provider === providerId ? (ab.model || '') : '';
    const models = Array.isArray(h.models) ? h.models : [];

    // 若已安装但尚未登录账号（或 Antigravity 尚未扫出可用模型），显示一键唤起登录向导条
    const loginBar = $('#bmp-login-bar');
    const needsLogin = h.kind === 'cli' && h.installed && (h.logged_in === false || (h.id === 'antigravity' && !models.length));
    loginBar.hidden = !needsLogin;
    if (needsLogin) {
      $('#bmp-login-title').textContent = tr(`${h.name} 已安装，还差最后一步：完成终端登录以同步可用模型`);
      const lcmd = (h.install_info && h.install_info.login_cmd) || h.name;
      $('#btn-bmp-login').textContent = tr(`打开登录向导（${lcmd}）↗`);
    }

    $('#cfg-model-input').placeholder = tr(
      h.id === 'antigravity'
        ? '请从上方点选具体 Antigravity 模型'
        : '留空使用默认，或点选上方检测到的真实模型'
    );

    // 严格渲染从本机订阅/服务真实探测到的模型列表
    const chipsEl = $('#brain-model-chips');
    chipsEl.innerHTML = '';
    chipsEl.hidden = needsLogin && !models.length;
    if (!models.length && !needsLogin) {
      const empty = document.createElement('p');
      empty.className = 'model-empty-hint';
      empty.textContent = tr(
        h.kind === 'api'
          ? '填入 Base URL 与 API Key 后点击「探测可用模型」拉取真实模型列表，或直接在下方输入模型 ID。'
          : (h.models_source || '暂未检测到本机可用模型 · 安装/登录后点「重新扫描本机 CLI」或直接在下方手动填写模型名')
      );
      chipsEl.appendChild(empty);
    } else {
      models.forEach(m => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `model-chip${curModel === m ? ' active' : ''}`;
        btn.textContent = m === '' ? tr('默认（沿用订阅配置）') : m;
        btn.addEventListener('click', () => {
          $('#cfg-model-input').value = m;
          $$('.model-chip', chipsEl).forEach(c => c.classList.toggle('active', c === btn));
          saveBrainWithModel(providerId, h.name, m);
        });
        chipsEl.appendChild(btn);
      });
    }

    $('#cfg-model-input').value = curModel;
    $('#brain-cfg-ollama').hidden = h.kind !== 'ollama';
    $('#brain-cfg-api').hidden = h.kind !== 'api';
    $('#brain-cfg-custom').hidden = h.kind !== 'custom_cli';

    if (h.kind === 'ollama') {
      $('#cfg-ollama-url').value = ab.ollama_url || 'http://127.0.0.1:11434';
    } else if (h.kind === 'api') {
      $('#cfg-api-base').value = ab.api_base || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
      $('#cfg-api-key').value = ab.api_key || '';
    } else if (h.kind === 'custom_cli') {
      $('#cfg-custom-cmd').value = ab.custom_cmd || '';
    }
  }

  async function saveBrainWithModel(providerId, label, modelVal) {
    const payload = {
      provider: providerId,
      label: label || providerId,
      model: (modelVal || '').trim(),
    };
    if (providerId === 'ollama') {
      payload.ollama_url = $('#cfg-ollama-url').value.trim() || 'http://127.0.0.1:11434';
    } else if (providerId === 'openai_api') {
      payload.api_base = $('#cfg-api-base').value.trim();
      payload.api_key = $('#cfg-api-key').value.trim();
    } else if (providerId === 'cline_custom') {
      payload.custom_cmd = $('#cfg-custom-cmd').value.trim();
    }
    try {
      clearBmpError();
      const res = await api('/api/brain', payload);
      state.brain = {
        harnesses: res.harnesses || state.brain.harnesses,
        ollama_models: res.ollama_models || state.brain.ollama_models,
        lmstudio_models: res.lmstudio_models || state.brain.lmstudio_models,
        active_brain: res.active_brain || payload,
      };
      syncTopbarBrain();
      renderBrainModal();
      renderModelPanel(providerId);
      const savedModel = (state.brain.active_brain && state.brain.active_brain.model) || '';
      const mText = savedModel ? ` · 模型 ${savedModel}` : '（沿用默认模型）';
      fx.brainBot?.triggerHop();
      fx.topbarBot?.triggerHop();
      FX?.triggerDistortionWave($('#brain-model-panel'), 'ocean', 'subtle');
      pushToast(`已接入 ${payload.label}`, `当前生效：${payload.label}${mText}`, 'ok');
      if (state.session) runAutoStyleAnalysis();
    } catch (err) {
      showBmpError(err.message);
      pushToast('模型校验未通过', err.message, 'err');
    }
  }

  async function connectHarness(h) {
    // 1. 本机尚未安装该 CLI / 本地模型软件：绝不假装已连接，直接询问是否一键安装
    if (!h.installed && (h.kind === 'cli' || h.kind === 'ollama' || h.kind === 'lmstudio')) {
      openInstallPrompt(h);
      return;
    }
    hideInstallPrompt();
    // 2. 已安装但尚未登录账号，或 Antigravity 尚未扫出模型，或 Ollama / LM Studio 未启动 / 未拉取模型：只展开面板引导处理
    if (h.kind === 'cli' && (h.logged_in === false || (h.id === 'antigravity' && (!Array.isArray(h.models) || !h.models.length)))) {
      renderModelPanel(h.id);
      return;
    }
    if ((h.kind === 'ollama' || h.kind === 'lmstudio') && (!h.running || !Array.isArray(h.models) || !h.models.length)) {
      renderModelPanel(h.id);
      showBmpError(h.models_source || `${h.name} 尚未启动或未拉取模型，请就绪后再点击「应用模型」`);
      return;
    }
    // 3. API / 自定义 CLI 需要先填好参数并校验
    if (h.kind === 'api' || h.kind === 'custom_cli') {
      renderModelPanel(h.id);
      return;
    }
    // 4. 立即展开对应模型面板给 0ms 即时视觉响应，同时提交毫秒级缓存校验保存
    renderModelPanel(h.id);
    const ab = state.brain.active_brain || {};
    const hasEmptyOpt = Array.isArray(h.models) && h.models.includes('');
    const firstReal = (Array.isArray(h.models) && h.models.find(m => m)) || '';
    const defaultModel = ab.provider === h.id
      ? (ab.model || (!hasEmptyOpt ? firstReal : ''))
      : (!hasEmptyOpt ? firstReal : '');
    await saveBrainWithModel(h.id, h.name, defaultModel);
  }

  function renderBrainModal() {
    const tr = s => (I18N && I18N.translateText ? I18N.translateText(s) : s);
    const harnesses = state.brain.harnesses || [];
    const activeId = (state.brain.active_brain && state.brain.active_brain.provider) || 'builtin';
    const featuredWrap = $('#brain-featured');
    const othersWrap = $('#brain-others');
    featuredWrap.innerHTML = '';
    othersWrap.innerHTML = '';

    harnesses.forEach(h => {
      const isConn = h.id === activeId && isHarnessReady(h);
      const dispName = tr(h.name);
      const dispStatus = tr(h.status_text || '');
      const btnLabel = tr(isConn ? '已连接 ✓' : (h.installed ? '接入' : '安装'));

      if (h.tier === 'featured') {
        const row = document.createElement('div');
        row.className = `harness-row${isConn ? ' connected' : ''}`;
        row.dataset.tipTitle = `${dispName}${dispStatus ? ` · ${dispStatus}` : ''}`;
        row.dataset.tip = [h.desc, h.models_source].filter(Boolean).join('\n');
        row.innerHTML = `
          <div class="h-svg" aria-hidden="true"></div>
          <div class="h-meta">
            <div class="h-title-line">
              <strong>${escapeHtml(dispName)}</strong>
              <span class="h-status${h.installed ? (h.logged_in === false ? ' warn' : ' ok') : ''}">${escapeHtml(dispStatus)}</span>
            </div>
          </div>
          <button type="button" class="h-connect-btn">${escapeHtml(btnLabel)}</button>
        `;
        populateHarnessIcon($('.h-svg', row), h.icon);
        row.addEventListener('click', () => connectHarness(h));
        featuredWrap.appendChild(row);
      } else {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = `harness-tile${isConn ? ' connected' : ''}`;
        tile.dataset.tipTitle = dispName;
        tile.dataset.tip = [isConn ? '已连接 ✓' : (h.status_text || ''), h.desc, h.models_source].filter(Boolean).join('\n');
        const dotCls = h.installed ? (h.logged_in === false ? ' warn' : ' ok') : '';
        tile.innerHTML = `
          <div class="h-svg" aria-hidden="true"></div>
          <strong>${escapeHtml(dispName)}</strong>
          <span class="tile-dot${dotCls}" aria-hidden="true"></span>
        `;
        populateHarnessIcon($('.h-svg', tile), h.icon);
        tile.addEventListener('click', () => connectHarness(h));
        othersWrap.appendChild(tile);
      }
    });
  }

  $('#btn-fetch-api-models').addEventListener('click', async () => {
    const api_base = $('#cfg-api-base').value.trim();
    const api_key = $('#cfg-api-key').value.trim();
    if (!api_base) {
      pushToast('请先填写 Base URL', '例如 https://dashscope.aliyuncs.com/compatible-mode/v1', 'err');
      return;
    }
    const btn = $('#btn-fetch-api-models');
    btn.disabled = true;
    btn.textContent = I18N ? I18N.translateText('探测中…') : '探测中…';
    try {
      const res = await api('/api/brain/models', { api_base, api_key });
      const h = (state.brain.harnesses || []).find(x => x.id === 'openai_api');
      if (h) {
        h.models = res.models || [];
        h.models_source = res.count
          ? `已实时拉取接口可用模型（${res.count} 个）`
          : '接口未返回模型列表，请检查 Base URL / API Key 或手动填写模型名';
      }
      renderModelPanel('openai_api');
      pushToast(res.count ? `发现 ${res.count} 个可用模型` : '未拉取到模型列表', res.count ? '点选上方模型即可一键生效' : '可直接在下方输入模型 ID', res.count ? 'ok' : 'info');
    } catch (err) {
      pushToast('探测模型失败', err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = I18N ? I18N.translateText('探测') : '探测';
    }
  });

  $('#cfg-model-input').addEventListener('input', clearBmpError);
  $('#btn-apply-model').addEventListener('click', () => {
    const pid = state.pendingSubProvider || state.brain.active_brain?.provider;
    if (!pid) return;
    const h = (state.brain.harnesses || []).find(x => x.id === pid);
    saveBrainWithModel(pid, h ? h.name : pid, $('#cfg-model-input').value.trim());
  });

  $('#btn-bip-install').addEventListener('click', runOneClickInstall);
  $('#btn-bip-copy').addEventListener('click', async () => {
    const cmd = $('#bip-cmd').textContent.trim();
    if (!cmd) return;
    try { await navigator.clipboard.writeText(cmd); } catch (_) {}
    pushToast('已复制安装命令', cmd, 'ok');
  });
  $('#btn-bip-docs').addEventListener('click', () => {
    const url = pendingInstallHarness?.install_info?.docs_url;
    if (url) window.open(url, '_blank', 'noopener');
  });
  $('#btn-bip-login').addEventListener('click', async () => {
    const h = pendingInstallHarness;
    if (!h) return;
    try {
      await api('/api/brain/open-login', { provider: h.id });
      pushToast('已打开 macOS 终端', '在终端完成账号登录后，点击下方「重新扫描本机 CLI」即可同步订阅模型', 'ok');
    } catch (err) {
      pushToast('打开终端失败', err.message, 'err');
    }
  });
  $('#btn-bmp-login').addEventListener('click', async () => {
    const pid = state.pendingSubProvider || state.brain.active_brain?.provider;
    if (!pid) return;
    try {
      await api('/api/brain/open-login', { provider: pid });
      pushToast('已弹出 macOS 登录终端', '按终端提示打开浏览器完成授权后，点「我已登录，刷新模型」即可', 'ok');
    } catch (err) {
      pushToast('无法打开登录终端', err.message, 'err');
    }
  });
  $('#btn-bmp-refresh').addEventListener('click', async () => {
    const pid = state.pendingSubProvider || state.brain.active_brain?.provider;
    const btn = $('#btn-bmp-refresh');
    btn.disabled = true;
    btn.textContent = I18N ? I18N.translateText('刷新中…') : '刷新中…';
    setBrainScanBusy(true);
    try {
      const res = await api('/api/brain?refresh=1');
      state.brain = res;
      syncTopbarBrain();
      renderBrainModal();
      renderModelPanel(pid || 'builtin');
      const h = (res.harnesses || []).find(x => x.id === pid);
      if (h && h.logged_in !== false) {
        const cnt = (h.models || []).filter(Boolean).length;
        pushToast(`${h.name} 登录状态已同步`, cnt ? `检测到 ${cnt} 个可用订阅模型` : '已就绪，默认沿用当前订阅模型', 'ok');
      } else {
        pushToast('尚未检测到登录凭证', '请确认已在浏览器完成授权，稍候片刻再点一次刷新', 'info');
      }
    } catch (err) {
      pushToast('刷新失败', err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = I18N ? I18N.t('btnRefreshModels') : '刷新模型';
      setBrainScanBusy(false);
    }
  });

  $('#btn-bip-cancel').addEventListener('click', () => {
    hideInstallPrompt();
    renderModelPanel(state.brain.active_brain?.provider || 'builtin');
  });

  $('#btn-open-brain').addEventListener('click', openBrainModal);
  $('#brain-close').addEventListener('click', closeBrainModal);
  $('#btn-brain-done').addEventListener('click', closeBrainModal);
  $('#brain-modal').addEventListener('click', e => { if (e.target === $('#brain-modal')) closeBrainModal(); });
  $('#btn-refresh-harnesses').addEventListener('click', async () => {
    const btn = $('#btn-refresh-harnesses');
    btn.disabled = true;
    btn.textContent = I18N ? I18N.translateText('并行扫描中…') : '并行扫描中…';
    setBrainScanBusy(true);
    try {
      const res = await api('/api/brain?refresh=1');
      state.brain = res;
      syncTopbarBrain();
      renderBrainModal();
      renderModelPanel(state.pendingSubProvider || state.brain.active_brain?.provider || 'builtin');
      pushToast('已重新扫描本机工具', `检测到 ${(res.harnesses || []).filter(h => h.installed && h.kind === 'cli').length} 个已安装 CLI Harness`, 'ok');
    } catch (err) {
      pushToast('扫描失败', err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = I18N ? I18N.t('btnRescan') : '重新扫描';
      setBrainScanBusy(false);
    }
  });

  // ==================== 阶段 00：Codex / Antigravity 风格方向探索、Tab 幽灵提示词与自动搜集打包 ====================
  const EXPLORE_COUNTS = [12, 18, 24];
  state.explore = {
    categoryId: 'smart',
    directionId: 'brand_design',
    targetCount: 18,
    busy: false,
    dirsCollapsed: false,
    history: [],
    sessionsById: new Map(),
    saveDir: {
      save_root: '',
      display_path: '~/Documents/LoomTrain_Datasets',
      default_display: '~/Documents/LoomTrain_Datasets',
      is_default: true,
    },
  };

  const EXPLORE_UI_STRINGS = {
    'zh-CN': {
      hwBadgePrefix: '本机适配 · ',
      hwBadgeFallback: '本机开源基座适配',
      fitFullLocal: '本机满血直跑',
      fitLocalReady: '本机离线流畅',
      fitCloudLocalQ: '云训 · 本机量化',
      collapseDirs: '收起方向',
      expandDirs: '展开方向',
      customPrefix: '自定义：',
      countUnit: ' 张',
      tabAcceptHint: '采纳建议提示词',
      inlineSuffix: ' — 搜索 {count} 张高清无水印训练参考图，配齐触发词标注并整理成 .zip 存进 {save_dir} 下的新建文件夹',
      saveDirTitle: '新建文件夹固定保存路径',
      saveDirOpen: '打开目录 ↗',
      saveDirRule: '{dir}/<主题>_<时间戳>/',
      saveDirApply: '保存',
      saveDirBrowse: '选择文件夹…',
      saveDirReset: '恢复默认',
      saveDirSaved: '已固定新文件夹保存路径',
      saveDirResetDone: '已恢复默认保存路径',
      saveDirOpened: '已在系统文件管理器中打开保存目录',
      menuTitle: '选择对话与搜集模型',
      menuRefresh: '刷新',
      menuManage: '管理或接入更多模型 / CLI…',
      defaultSubModel: '默认订阅模型',
      builtinName: '内置零成本策展引擎',
      builtinSub: '无需额外配置，直接检索整理公开高清图集',
      phase1: '调用 {model} 规划视觉训练方向、推荐开源基座与检索词…',
      phase2: '并发检索公开高清无水印设计/艺术图库并过滤低质图…',
      phase3: '计算 dHash 感知去重、写入触发词 .txt 并打包 .zip 存入新建文件夹…',
      thinkDone: '已完成方向规划与素材整理',
      recBaseLabel: '推荐开源基座',
      btnUseBase: '选用此基座',
      baseLockedBtn: '已锁定此基座 ✓',
      packReadyTitle: '已整理并打包为 .zip 存入新建文件夹',
      packMetaFmt: '{count} 张高清图 + 配对 .txt 标注 · {size} MB · 触发词 {trigger}',
      btnCopyPath: '复制路径',
      btnOpenFolder: '打开新建文件夹',
      btnLoadToClean: '载入到「01 清洗」并锁定基座 →',
      loadedToastTitle: '已载入新建训练集',
      loadedToastMsg: '共 {count} 张素材已送入「01 清洗」，同时已为你锁定推荐基座 {repo}',
      folderOpenedMsg: '已在访达（Finder）中定位新建的数据集文件夹与 .zip 压缩包',
      folderCopiedMsg: '已复制 .zip 完整路径到剪贴板（重启一次应用即可直接唤起访达）',
    },
    'zh-TW': {
      hwBadgePrefix: '本機適配 · ',
      hwBadgeFallback: '本機開源基座適配',
      fitFullLocal: '本機滿血直跑',
      fitLocalReady: '本機離線流暢',
      fitCloudLocalQ: '雲訓 · 本機量化',
      collapseDirs: '收起方向',
      expandDirs: '展開方向',
      customPrefix: '自訂：',
      countUnit: ' 張',
      tabAcceptHint: '採納建議提示詞',
      inlineSuffix: ' — 搜尋 {count} 張高清無浮水印訓練參考圖，配齊觸發詞標註並整理成 .zip 存進 {save_dir} 下的新建資料夾',
      saveDirTitle: '新建資料夾固定儲存路徑',
      saveDirOpen: '開啟目錄 ↗',
      saveDirRule: '{dir}/<主題>_<時間戳>/',
      saveDirApply: '儲存',
      saveDirBrowse: '選擇資料夾…',
      saveDirReset: '恢復預設',
      saveDirSaved: '已固定新資料夾儲存路徑',
      saveDirResetDone: '已恢復預設儲存路徑',
      saveDirOpened: '已在 Finder 開啟儲存目錄',
      menuTitle: '選擇對話與蒐集模型',
      menuRefresh: '重新整理',
      menuManage: '管理或接入更多模型 / CLI…',
      defaultSubModel: '預設訂閱模型',
      builtinName: '內建零成本策展引擎',
      builtinSub: '免額外設定，直接檢索整理公開高清圖集',
      phase1: '呼叫 {model} 規劃視覺訓練方向、推薦開源基座與檢索詞…',
      phase2: '並行檢索公開高清無浮水印設計/藝術圖庫並過濾低質圖…',
      phase3: '計算 dHash 感知去重、寫入觸發詞 .txt 並打包 .zip 存入新建資料夾…',
      thinkDone: '已完成方向規劃與素材整理',
      recBaseLabel: '推薦開源基座',
      btnUseBase: '選用此基座',
      baseLockedBtn: '已鎖定此基座 ✓',
      packReadyTitle: '已整理並打包為 .zip 存入新建資料夾',
      packMetaFmt: '{count} 張高清圖 + 配對 .txt 標註 · {size} MB · 觸發詞 {trigger}',
      btnCopyPath: '複製路徑',
      btnOpenFolder: '打開新建資料夾',
      btnLoadToClean: '載入到「01 清洗」並鎖定基座 →',
      loadedToastTitle: '已載入新建訓練集',
      loadedToastMsg: '共 {count} 張素材已送入「01 清洗」，同時已鎖定推薦基座 {repo}',
      folderOpenedMsg: '已在 Finder 中定位新建的資料集資料夾與 .zip 壓縮包',
      folderCopiedMsg: '已複製 .zip 完整路徑至剪貼簿',
    },
    en: {
      hwBadgePrefix: 'Hardware Fit · ',
      hwBadgeFallback: 'Open-Source Base Fit',
      fitFullLocal: 'Full Local Ready',
      fitLocalReady: 'Smooth Offline',
      fitCloudLocalQ: 'Cloud + Local Q8',
      collapseDirs: 'Hide Directions',
      expandDirs: 'Show Directions',
      customPrefix: 'Custom: ',
      countUnit: ' imgs',
      tabAcceptHint: 'Accept prompt',
      inlineSuffix: ' — search {count} high-res watermark-free training images, write trigger captions & pack as .zip in a new folder under {save_dir}',
      saveDirTitle: 'Fixed Save Path for New Folders',
      saveDirOpen: 'Open Folder ↗',
      saveDirRule: '{dir}/<topic>_<timestamp>/',
      saveDirApply: 'Save',
      saveDirBrowse: 'Choose Folder…',
      saveDirReset: 'Reset Default',
      saveDirSaved: 'Save Path Updated',
      saveDirResetDone: 'Reset to Default Path',
      saveDirOpened: 'Revealed Save Directory',
      menuTitle: 'Select Chat & Search Model',
      menuRefresh: 'Refresh',
      menuManage: 'Connect more CLI / Ollama / API…',
      defaultSubModel: 'Default subscription model',
      builtinName: 'Built-in Curated Engine',
      builtinSub: 'Zero setup · searches & packs open high-res references',
      phase1: 'Planning visual direction, open-source base model & search queries via {model}…',
      phase2: 'Searching open high-res design/art repositories & filtering noisy frames…',
      phase3: 'Running dHash deduplication, writing .txt captions & packing .zip into a new folder…',
      thinkDone: 'Direction planned & dataset packaged',
      recBaseLabel: 'Recommended Base',
      btnUseBase: 'Select Base',
      baseLockedBtn: 'Base Locked ✓',
      packReadyTitle: 'Packaged into .zip inside Newly Created Folder',
      packMetaFmt: '{count} high-res images + .txt captions · {size} MB · trigger {trigger}',
      btnCopyPath: 'Copy Path',
      btnOpenFolder: 'Open New Folder',
      btnLoadToClean: 'Load into 01 Clean & Lock Base →',
      loadedToastTitle: 'Dataset Loaded',
      loadedToastMsg: 'Loaded {count} images into 01 Clean and locked base model {repo}',
      folderOpenedMsg: 'Revealed newly created dataset folder & .zip archive in Finder',
      folderCopiedMsg: 'Copied full .zip path to clipboard',
    },
    es: {
      hwBadgePrefix: 'Hardware · ',
      hwBadgeFallback: 'Ajuste de Base Abierta',
      fitFullLocal: 'Local Completo',
      fitLocalReady: 'Local Fluido',
      fitCloudLocalQ: 'Nube + Local Q8',
      collapseDirs: 'Ocultar direcciones',
      expandDirs: 'Mostrar direcciones',
      customPrefix: 'Propio: ',
      countUnit: ' imgs',
      tabAcceptHint: 'Aceptar sugerencia',
      inlineSuffix: ' — buscar {count} imágenes HD sin marca de agua, generar captions y guardar .zip en una carpeta nueva en {save_dir}',
      saveDirTitle: 'Ruta Fija de Carpetas Nuevas',
      saveDirOpen: 'Abrir Carpeta ↗',
      saveDirRule: '{dir}/<tema>_<fecha>/',
      saveDirApply: 'Guardar',
      saveDirBrowse: 'Elegir Carpeta…',
      saveDirReset: 'Por Defecto',
      saveDirSaved: 'Ruta Fija Actualizada',
      saveDirResetDone: 'Ruta Predeterminada Restaurada',
      saveDirOpened: 'Carpeta de Destino Abierta',
      menuTitle: 'Elegir Modelo de Diálogo',
      menuRefresh: 'Actualizar',
      menuManage: 'Conectar más CLI / Ollama / API…',
      defaultSubModel: 'Modelo de suscripción por defecto',
      builtinName: 'Motor Local Integrado',
      builtinSub: 'Sin configuración · busca y empaqueta referencias HD abiertas',
      phase1: 'Planificando dirección visual, modelo base abierto y búsquedas con {model}…',
      phase2: 'Buscando repositorios abiertos de diseño/arte en alta resolución…',
      phase3: 'Deduplicando con dHash, creando .txt y guardando .zip en una carpeta nueva…',
      thinkDone: 'Dirección y paquete .zip completados',
      recBaseLabel: 'Base Recomendada',
      btnUseBase: 'Elegir Base',
      baseLockedBtn: 'Base Fijada ✓',
      packReadyTitle: 'Guardado como .zip en Carpeta Nueva',
      packMetaFmt: '{count} imágenes HD + .txt · {size} MB · trigger {trigger}',
      btnCopyPath: 'Copiar Ruta',
      btnOpenFolder: 'Abrir Carpeta',
      btnLoadToClean: 'Cargar en 01 Limpieza y Fijar Base →',
      loadedToastTitle: 'Dataset Cargado',
      loadedToastMsg: '{count} imágenes enviadas a 01 Limpieza con base {repo}',
      folderOpenedMsg: 'Carpeta nueva y archivo .zip abiertos en Finder',
      folderCopiedMsg: 'Ruta completa del .zip copiada al portapapeles',
    },
    ja: {
      hwBadgePrefix: '本機適合 · ',
      hwBadgeFallback: 'オープン基盤モデル適合',
      fitFullLocal: 'ローカル完全対応',
      fitLocalReady: 'オフライン快適',
      fitCloudLocalQ: 'クラウド学習+量子化',
      collapseDirs: '方向カードを閉じる',
      expandDirs: '方向カードを開く',
      customPrefix: 'カスタム：',
      countUnit: ' 枚',
      tabAcceptHint: '提案プロンプトを採用',
      inlineSuffix: ' — 透かしなし高解像度参考画像を {count} 枚検索し、トリガー記述付きで {save_dir} 配下の新規フォルダに .zip 保存',
      saveDirTitle: '新規フォルダの固定保存先',
      saveDirOpen: 'フォルダを開く ↗',
      saveDirRule: '{dir}/<テーマ>_<日時>/',
      saveDirApply: '保存',
      saveDirBrowse: 'フォルダを選択…',
      saveDirReset: '既定に戻す',
      saveDirSaved: '固定保存先を更新しました',
      saveDirResetDone: '既定の保存先に戻しました',
      saveDirOpened: '保存先フォルダを開きました',
      menuTitle: '対話・収集モデルを選択',
      menuRefresh: '更新',
      menuManage: '他の CLI / Ollama / API を接続…',
      defaultSubModel: '既定のサブスクモデル',
      builtinName: '内蔵ゼロコスト収集エンジン',
      builtinSub: '設定不要で公開高解像度デザイン資料を収集・梱包',
      phase1: '{model} で学習方向・推奨オープン基盤・検索クエリを設計中…',
      phase2: '公開高解像度デザイン・アート図庫を並列検索中…',
      phase3: 'dHash 重複除去・.txt キャプション付与・新規フォルダへ .zip 作成中…',
      thinkDone: '方向設計とデータセット梱包が完了',
      recBaseLabel: '推奨オープン基盤',
      btnUseBase: 'この基盤を選択',
      baseLockedBtn: '基盤ロック済 ✓',
      packReadyTitle: '新規フォルダ内に .zip 学習セットを作成完了',
      packMetaFmt: '高解像度 {count} 枚 + .txt 記述 · {size} MB · トリガー {trigger}',
      btnCopyPath: 'パスをコピー',
      btnOpenFolder: '新規フォルダを開く',
      btnLoadToClean: '「01 洗浄」へ読込＆基盤ロック →',
      loadedToastTitle: '学習セットを読込完了',
      loadedToastMsg: '{count} 枚を「01 洗浄」に読み込み、基盤 {repo} をロックしました',
      folderOpenedMsg: 'Finder で新規フォルダと .zip を表示しました',
      folderCopiedMsg: '.zip のフルパスをコピーしました',
    },
    ko: {
      hwBadgePrefix: '로컬 맞춤 · ',
      hwBadgeFallback: '오픈소스 베이스 맞춤',
      fitFullLocal: '로컬 풀구동 가능',
      fitLocalReady: '오프라인 쾌적',
      fitCloudLocalQ: '클라우드+로컬 양자화',
      collapseDirs: '방향 접기',
      expandDirs: '방향 펼치기',
      customPrefix: '사용자 지정: ',
      countUnit: '장',
      tabAcceptHint: '추천 프롬프트 채택',
      inlineSuffix: ' — 워터마크 없는 고해상도 참고 이미지 {count}장을 검색하고 트리거 캡션과 함께 {save_dir} 아래 새 폴더에 .zip으로 저장',
      saveDirTitle: '새 폴더 고정 저장 경로',
      saveDirOpen: '폴더 열기 ↗',
      saveDirRule: '{dir}/<주제>_<날짜>/',
      saveDirApply: '저장',
      saveDirBrowse: '폴더 선택…',
      saveDirReset: '기본값 복원',
      saveDirSaved: '고정 저장 경로가 저장됨',
      saveDirResetDone: '기본 저장 경로로 복원됨',
      saveDirOpened: '저장 폴더를 열었습니다',
      menuTitle: '대화 및 수집 모델 선택',
      menuRefresh: '새로고침',
      menuManage: '추가 CLI / Ollama / API 연결…',
      defaultSubModel: '기본 구독 모델',
      builtinName: '내장 제로비용 큐레이션 엔진',
      builtinSub: '별도 설정 없이 공개 고해상도 레퍼런스 검색 및 패키징',
      phase1: '{model} 모델로 학습 방향·오픈소스 베이스·검색어 설계 중…',
      phase2: '공개 고해상도 디자인/아트 아카이브 병렬 검색 및 필터링 중…',
      phase3: 'dHash 중복 제거, .txt 캡션 작성 및 새 폴더에 .zip 생성 중…',
      thinkDone: '학습 방향 설계 및 데이터셋 패키징 완료',
      recBaseLabel: '추천 오픈소스 베이스',
      btnUseBase: '이 베이스 선택',
      baseLockedBtn: '베이스 고정됨 ✓',
      packReadyTitle: '새 폴더에 .zip 학습 데이터셋 저장 완료',
      packMetaFmt: '고해상도 {count}장 + .txt 캡션 · {size} MB · 트리거 {trigger}',
      btnCopyPath: '경로 복사',
      btnOpenFolder: '새 폴더 열기',
      btnLoadToClean: '「01 정제」로 불러오기 및 베이스 고정 →',
      loadedToastTitle: '데이터셋 불러오기 완료',
      loadedToastMsg: '{count}장을 01 정제로 불러오고 베이스 {repo}를 고정했습니다',
      folderOpenedMsg: 'Finder에서 새로 생성된 폴더와 .zip 파일을 열었습니다',
      folderCopiedMsg: '.zip 전체 경로를 클립보드에 복사했습니다',
    },
  };

  const EXPLORE_CAT = window.LoomExploreCatalog || null;
  const EXPLORE_DIRECTIONS = (EXPLORE_CAT && Array.isArray(EXPLORE_CAT.DIRECTIONS) && EXPLORE_CAT.DIRECTIONS.length)
    ? EXPLORE_CAT.DIRECTIONS
    : [
      {
        id: 'brand_design',
        category: 'text-to-image',
        hfTask: 'text-to-image',
        base: { repo_id: 'Qwen/Qwen-Image', name: 'Qwen-Image', arch: 'qwen_image', arch_label: 'DiT', vram_gb: 24, vram_hint: '24G+ VRAM', gated: false, ms_repo: 'Qwen/Qwen-Image' },
        heavyBase: true,
        queries: ['modernist graphic design poster typography'],
        trigger: 'trgr_editorial_poster',
        i18n: { 'zh-CN': { title: '品牌海报与字体版式', sub: '商业海报、瑞士网格排版与视觉识别系统', ghost: '帮我搜集 {count} 张高清「现代极简品牌海报与瑞士网格字体版式设计」无水印参考图，打包成 .zip 存进新建文件夹。', tip: '基于开源 Qwen-Image 架构。' } },
      },
    ];

  function expStr(key, vars = null) {
    const lang = (I18N && I18N.getLang && I18N.getLang()) || 'zh-CN';
    const pack = EXPLORE_UI_STRINGS[lang] || EXPLORE_UI_STRINGS['zh-CN'];
    let out = pack[key] || EXPLORE_UI_STRINGS['zh-CN'][key] || key;
    if (vars) {
      Object.entries(vars).forEach(([k, v]) => {
        out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''));
      });
    }
    return out;
  }

  function getExploreDirPack(dir) {
    const lang = (I18N && I18N.getLang && I18N.getLang()) || 'zh-CN';
    return (dir.i18n && (dir.i18n[lang] || dir.i18n['zh-CN'])) || { title: dir.id, sub: '', ghost: '', tip: '' };
  }

  function getExploreActiveDirection() {
    return EXPLORE_DIRECTIONS.find(d => d.id === state.explore.directionId) || EXPLORE_DIRECTIONS[0];
  }

  function getHardwareFitMetaForDirection(dir) {
    const lang = (I18N && I18N.getLang && I18N.getLang()) || 'zh-CN';
    if (EXPLORE_CAT && EXPLORE_CAT.getFitMeta) {
      return EXPLORE_CAT.getFitMeta(dir, state.machine, lang);
    }
    const m = state.machine || {};
    const pid = m.profile_id || '';
    const highPower = pid === 'apple_32g_plus' || pid === 'apple_32g' || pid === 'apple_64g' || pid === 'nvidia_24g';
    if (highPower) return { tier: 'full', label: expStr('fitFullLocal') };
    if (!dir.heavyBase) return { tier: 'local', label: expStr('fitLocalReady') };
    return { tier: 'hybrid', label: expStr('fitCloudLocalQ') };
  }

  function syncExploreHardwareBadge() {
    const lbl = $('#explore-hw-label');
    if (!lbl) return;
    const m = state.machine;
    if (m && m.display_title) {
      lbl.textContent = `${expStr('hwBadgePrefix')}${m.display_title}`;
    } else {
      lbl.textContent = expStr('hwBadgeFallback');
    }
  }

  function getExploreSaveDisplayPath() {
    const sd = state.explore.saveDir || {};
    return sd.display_path || sd.save_root || '~/Documents/LoomTrain_Datasets';
  }

  function applyExploreSaveDirData(info) {
    if (!info || typeof info !== 'object') return;
    state.explore.saveDir = {
      save_root: String(info.save_root || ''),
      display_path: String(info.display_path || info.save_root || '~/Documents/LoomTrain_Datasets'),
      default_display: String(info.default_display || '~/Documents/LoomTrain_Datasets'),
      is_default: info.is_default !== false,
    };
    syncExploreSaveDirUI();
  }

  function syncExploreSaveDirUI() {
    const disp = getExploreSaveDisplayPath();
    const abs = (state.explore.saveDir && state.explore.saveDir.save_root) || disp;
    const isDef = !state.explore.saveDir || state.explore.saveDir.is_default !== false;

    const pillLbl = $('#explore-save-dir-label');
    if (pillLbl) pillLbl.textContent = disp;
    const pill = $('#explore-save-dir-pill');
    if (pill) pill.dataset.tipMeta = abs;

    const titleEl = $('#esd-title');
    if (titleEl) titleEl.textContent = expStr('saveDirTitle');
    const openBtn = $('#btn-esd-open');
    if (openBtn) openBtn.textContent = expStr('saveDirOpen');
    const ruleEl = $('#esd-rule-preview');
    if (ruleEl) ruleEl.textContent = expStr('saveDirRule', { dir: disp });
    const inp = $('#explore-save-dir-input');
    if (inp) {
      inp.placeholder = (state.explore.saveDir && state.explore.saveDir.default_display) || '~/Documents/LoomTrain_Datasets';
      if (document.activeElement !== inp) inp.value = disp;
    }
    const applyBtn = $('#btn-esd-apply');
    if (applyBtn) applyBtn.textContent = expStr('saveDirApply');
    const browseBtn = $('#btn-esd-browse');
    if (browseBtn) browseBtn.textContent = expStr('saveDirBrowse');
    const resetBtn = $('#btn-esd-reset');
    if (resetBtn) {
      resetBtn.textContent = expStr('saveDirReset');
      resetBtn.disabled = isDef;
    }

    // 若输入框仍是上次按 Tab 采纳的旧路径模板，重置让用户直接看到含新固定路径的浅色建议
    const expInp = $('#explore-input');
    if (expInp && expInp.dataset.fromGhost === '1') {
      expInp.value = '';
      delete expInp.dataset.fromGhost;
      autoResizeExploreInput();
    }
    updateExploreGhostUI();
  }

  let exploreSavePopTimer = null;
  function setExploreSavePopoverOpen(open) {
    const btn = $('#explore-save-dir-pill');
    const pop = $('#explore-save-popover');
    if (!btn || !pop) return;
    clearTimeout(exploreSavePopTimer);
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      FX?.hideTip?.();
      setExploreModelMenuOpen(false);
      syncExploreSaveDirUI();
      pop.hidden = false;
      pop.offsetHeight;
      pop.classList.add('is-open');
    } else {
      pop.classList.remove('is-open');
      exploreSavePopTimer = setTimeout(() => {
        if (btn.getAttribute('aria-expanded') !== 'true') pop.hidden = true;
      }, state.reducedMotion ? 20 : 170);
    }
  }

  function renderExploreDirections(animateEnter = false) {
    syncExploreHardwareBadge();
    syncExploreSaveDirUI();
    const grid = $('#explore-dir-grid');
    if (!grid) return;
    const lang = (I18N && I18N.getLang && I18N.getLang()) || 'zh-CN';
    grid.hidden = !!state.explore.dirsCollapsed;

    const toggleBtn = $('#btn-toggle-explore-dirs');
    if (toggleBtn) {
      toggleBtn.textContent = state.explore.dirsCollapsed ? expStr('expandDirs') : expStr('collapseDirs');
      toggleBtn.setAttribute('aria-expanded', String(!state.explore.dirsCollapsed));
    }

    const cntLbl = $('#explore-count-label');
    if (cntLbl) cntLbl.textContent = `${state.explore.targetCount}${expStr('countUnit')}`;

    const tabHint = $('#explore-tab-hint');
    if (tabHint) tabHint.textContent = expStr('tabAcceptHint');

    const emmTitle = $('#emm-title');
    if (emmTitle) emmTitle.textContent = expStr('menuTitle');
    const emmRef = $('#btn-emm-refresh');
    if (emmRef) emmRef.textContent = expStr('menuRefresh');
    const emmManage = $('#btn-emm-manage');
    if (emmManage) emmManage.textContent = expStr('menuManage');

    // 渲染顶部 Hugging Face 官方开源分类 + 本机智能推荐液态玻璃轨道
    const catRail = $('#explore-cat-rail');
    const hfPill = $('#explore-hf-pill');
    const activeCatId = state.explore.categoryId || 'smart';
    const categories = (EXPLORE_CAT && EXPLORE_CAT.CATEGORIES) || [];
    const activeCatObj = (EXPLORE_CAT && EXPLORE_CAT.getCategoryById(activeCatId)) || categories[0] || null;
    const visibleDirs = (EXPLORE_CAT && EXPLORE_CAT.getDirectionsForCategory)
      ? EXPLORE_CAT.getDirectionsForCategory(activeCatId, state.machine)
      : EXPLORE_DIRECTIONS;

    if (catRail && categories.length) {
      catRail.innerHTML = categories.map(cat => {
        const isCatAct = cat.id === activeCatId;
        const label = EXPLORE_CAT.getCategoryLabel(cat, lang);
        const tip = EXPLORE_CAT.getCategoryTip(cat, lang);
        const count = cat.id === 'smart'
          ? EXPLORE_CAT.getSmartDirectionIds(state.machine).length
          : EXPLORE_DIRECTIONS.filter(d => d.category === cat.id).length;
        return `
          <button type="button" class="explore-cat-tab${isCatAct ? ' active' : ''}" role="tab"
            aria-selected="${String(isCatAct)}" data-cat-id="${escapeHtml(cat.id)}"
            style="--cat-accent:${escapeHtml(cat.accent || '#3b82f6')}"
            data-tip-title="${escapeHtml(label)} · ${escapeHtml(cat.hfTag)}"
            data-tip="${escapeHtml(tip)}"
            data-tip-meta="${count} / ${EXPLORE_DIRECTIONS.length}">
            <span class="ect-ico" aria-hidden="true">${cat.icon || ''}</span>
            <span>${escapeHtml(label)}</span>
          </button>
        `;
      }).join('');

      $$('.explore-cat-tab', catRail).forEach(tabBtn => {
        tabBtn.addEventListener('click', () => {
          const nextCat = tabBtn.dataset.catId || 'smart';
          const wasCollapsed = !!state.explore.dirsCollapsed;
          if (state.explore.categoryId === nextCat && !wasCollapsed) return;
          state.explore.categoryId = nextCat;
          state.explore.dirsCollapsed = false;
          renderExploreDirections(true);
        });
      });
    }

    if (hfPill && activeCatObj) {
      const catLabel = EXPLORE_CAT.getCategoryLabel(activeCatObj, lang);
      const catTip = EXPLORE_CAT.getCategoryTip(activeCatObj, lang);
      hfPill.textContent = `${activeCatObj.hfTag} · ${visibleDirs.length}/${EXPLORE_DIRECTIONS.length}`;
      hfPill.dataset.tipTitle = `${catLabel} · ${activeCatObj.hfTag}`;
      hfPill.dataset.tip = catTip;
    }

    grid.classList.toggle('is-entering', Boolean(animateEnter && !state.reducedMotion));

    grid.innerHTML = visibleDirs.map((dir, idx) => {
      const pack = getExploreDirPack(dir);
      const isAct = dir.id === state.explore.directionId;
      const fit = getHardwareFitMetaForDirection(dir);
      const catObj = EXPLORE_CAT && EXPLORE_CAT.getCategoryById(dir.category);
      const catAccent = (catObj && catObj.accent) || '#3b82f6';
      const metaParts = [dir.hfTask || 'text-to-image', dir.base.repo_id, dir.base.vram_hint].filter(Boolean);
      return `
        <button type="button" class="explore-dir-card${isAct ? ' active' : ''}" data-dir-id="${escapeHtml(dir.id)}"
          style="--cat-accent:${escapeHtml(catAccent)};--stagger:${idx * 20}ms"
          data-tip-title="${escapeHtml(pack.title)} · ${escapeHtml(dir.base.name)}"
          data-tip="${escapeHtml(pack.tip)}"
          data-tip-meta="${escapeHtml(metaParts.join(' · '))}">
          <div class="edc-top">
            <span class="edc-base-tag"><span class="edc-base-dot" aria-hidden="true"></span>${escapeHtml(dir.base.name)}</span>
            <span class="edc-fit-tag tier-${escapeHtml(fit.tier)}">${escapeHtml(fit.label)}</span>
          </div>
          <strong class="edc-title">${escapeHtml(pack.title)}</strong>
          <span class="edc-sub">${escapeHtml(pack.sub)}</span>
        </button>
      `;
    }).join('');

    $$('.explore-dir-card', grid).forEach(card => {
      card.addEventListener('click', () => {
        const nextId = card.dataset.dirId;
        const prevDir = getExploreActiveDirection();
        const prevGhost = getExploreDirPack(prevDir).ghost
          .replace(/\{count\}/g, String(state.explore.targetCount))
          .replace(/\{save_dir\}/g, getExploreSaveDisplayPath());
        state.explore.directionId = nextId;
        $$('.explore-dir-card', grid).forEach(c => c.classList.toggle('active', c === card));
        const inp = $('#explore-input');
        // 若输入框为空，或上一次刚按 Tab 填入的是旧方向默认词，切换方向卡片时无缝回归新方向的浅色提示词
        if (inp && (!inp.value.trim() || inp.value.trim() === prevGhost.trim() || inp.dataset.fromGhost === '1')) {
          inp.value = '';
          delete inp.dataset.fromGhost;
          autoResizeExploreInput();
        }
        updateExploreGhostUI();
        fx.exploreHorizon?.pulse(0.72);
        FX?.triggerDistortionWave(card, 'ocean', 'subtle');
        inp?.focus();
      });
    });

    updateExploreGhostUI();
    requestAnimationFrame(() => LG?.refreshSubtree(grid));
  }

  function computeExploreGhost() {
    const inp = $('#explore-input');
    if (!inp) return null;
    const rawVal = inp.value || '';
    const trimmed = rawVal.trim();
    const dir = getExploreActiveDirection();
    const pack = getExploreDirPack(dir);

    const saveDirDisp = getExploreSaveDisplayPath();

    // 1. 输入框为空：直接展示当前选中训练方向的完整浅色提示词（已写入规定保存路径，按 Tab 一键填入）
    if (!trimmed) {
      const fullText = (pack.ghost || '')
        .replace(/\{count\}/g, String(state.explore.targetCount))
        .replace(/\{save_dir\}/g, saveDirDisp);
      return fullText ? { mode: 'full', fullText, suffix: '' } : null;
    }

    // 2. 用户已经手动输入自己的训练方向短词（如“极简香水包装”、“宋代茶具”），实时在其光标后生成浅色补全提示词
    const alreadyFullInstruction = /(搜集|搜索|收集|打包|压缩包|zip|文件夹|folder|collect|search|pack|download|\?|？|\n)/i.test(trimmed);
    if (!alreadyFullInstruction && trimmed.length >= 2 && trimmed.length <= 32) {
      const suffix = expStr('inlineSuffix', { count: state.explore.targetCount, save_dir: saveDirDisp });
      return {
        mode: 'suffix',
        prefix: rawVal,
        suffix,
        fullText: rawVal + suffix,
      };
    }

    return null;
  }

  function updateExploreGhostUI() {
    const ghostEl = $('#explore-ghost-layer');
    const acceptBtn = $('#btn-accept-ghost');
    const dirLbl = $('#explore-active-dir-label');
    const inp = $('#explore-input');
    if (!ghostEl || !inp) return;

    const dir = getExploreActiveDirection();
    const pack = getExploreDirPack(dir);
    const trimmed = (inp.value || '').trim();
    if (dirLbl) {
      if (trimmed && trimmed.length <= 20 && inp.dataset.fromGhost !== '1') {
        dirLbl.textContent = `${expStr('customPrefix')}${trimmed.slice(0, 14)}`;
      } else {
        dirLbl.textContent = pack.title;
      }
    }

    const ghost = computeExploreGhost();
    if (!ghost) {
      ghostEl.innerHTML = '';
      if (acceptBtn) acceptBtn.hidden = true;
      return;
    }

    if (acceptBtn) acceptBtn.hidden = false;
    if (ghost.mode === 'full') {
      ghostEl.innerHTML = `<span>${escapeHtml(ghost.fullText)}</span><span class="ghost-kbd-inline">Tab</span>`;
    } else {
      ghostEl.innerHTML = `<span class="ghost-mirror">${escapeHtml(ghost.prefix)}</span><span>${escapeHtml(ghost.suffix)}</span><span class="ghost-kbd-inline">Tab</span>`;
    }
  }

  function autoResizeExploreInput() {
    const inp = $('#explore-input');
    if (!inp) return;
    inp.style.height = 'auto';
    inp.style.height = `${Math.min(210, Math.max(118, inp.scrollHeight))}px`;
  }

  function acceptExploreGhost() {
    const ghost = computeExploreGhost();
    const inp = $('#explore-input');
    if (!ghost || !inp) return false;
    inp.value = ghost.fullText;
    inp.dataset.fromGhost = ghost.mode === 'full' ? '1' : '0';
    autoResizeExploreInput();
    updateExploreGhostUI();
    inp.focus();
    const end = inp.value.length;
    try { inp.setSelectionRange(end, end); } catch (_) {}
    fx.exploreHorizon?.pulse(0.92);
    return true;
  }

  // 右下角模型选择器：实时同步当前接入模型并列出所有本机就绪模型一键切换
  function syncExploreModelPicker() {
    const lbl = $('#explore-model-label');
    const iconSlot = $('#explore-model-icon');
    const dotEl = $('#explore-model-dot');
    if (!lbl) return;

    const ab = state.brain.active_brain || { provider: 'builtin', label: expStr('builtinName'), model: '' };
    const harnesses = state.brain.harnesses || [];
    const matched = harnesses.find(h => h.id === ab.provider);
    const ready = !matched || isHarnessReady(matched);

    if (!ready || ab.provider === 'builtin') {
      lbl.textContent = expStr('builtinName');
      if (iconSlot) iconSlot.innerHTML = '';
      if (dotEl) dotEl.style.background = 'var(--accent)';
    } else {
      const mPart = ab.model ? ` · ${ab.model}` : '';
      const shortName = (ab.label || matched?.name || ab.provider).replace(/\s*\(.*?\)\s*/g, '').trim();
      lbl.textContent = `${shortName}${mPart}`;
      if (iconSlot) {
        if (matched && matched.icon) {
          populateHarnessIcon(iconSlot, matched.icon);
        } else {
          iconSlot.innerHTML = '';
        }
      }
      if (dotEl) dotEl.style.background = 'var(--ok)';
    }
    if ($('#explore-model-menu') && !$('#explore-model-menu').hidden) {
      renderExploreModelMenuList();
    }
  }

  function renderExploreModelMenuList() {
    const listEl = $('#explore-model-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    const ab = state.brain.active_brain || { provider: 'builtin', model: '' };
    const harnesses = state.brain.harnesses || [];

    // 1. 遍历所有已就绪的订阅 CLI / Ollama / LM Studio / API 模型，展开为一键可点的模型列表
    harnesses.forEach(h => {
      if (h.kind === 'builtin' || !isHarnessReady(h)) return;
      const models = Array.isArray(h.models) && h.models.length ? h.models : [''];
      const groupTitle = document.createElement('div');
      groupTitle.className = 'emm-group-label';
      groupTitle.textContent = h.name;
      listEl.appendChild(groupTitle);

      models.slice(0, 14).forEach(m => {
        const isCurrent = ab.provider === h.id && (ab.model || '') === (m || '');
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = `emm-option${isCurrent ? ' active' : ''}`;
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', String(isCurrent));
        const displayModel = m || `${h.name} · ${expStr('defaultSubModel')}`;
        opt.innerHTML = `
          <span class="emm-opt-icon h-svg" aria-hidden="true"></span>
          <span class="emm-opt-copy">
            <span class="emm-opt-name">${escapeHtml(displayModel)}</span>
            <span class="emm-opt-sub">${escapeHtml(h.name)}</span>
          </span>
          <span class="emm-opt-check" aria-hidden="true">✓</span>
        `;
        if (h.icon) populateHarnessIcon($('.emm-opt-icon', opt), h.icon);
        opt.addEventListener('click', async () => {
          setExploreModelMenuOpen(false);
          await saveBrainWithModel(h.id, h.name, m);
          syncExploreModelPicker();
        });
        listEl.appendChild(opt);
      });
    });

    // 2. 始终提供内置零成本策展引擎兜底项
    const builtinGroup = document.createElement('div');
    builtinGroup.className = 'emm-group-label';
    builtinGroup.textContent = 'LoomTrain Local';
    listEl.appendChild(builtinGroup);

    const isBuiltin = !ab.provider || ab.provider === 'builtin' || !isHarnessReady(harnesses.find(x => x.id === ab.provider) || { kind: 'builtin', installed: true });
    const bOpt = document.createElement('button');
    bOpt.type = 'button';
    bOpt.className = `emm-option${isBuiltin ? ' active' : ''}`;
    bOpt.setAttribute('role', 'option');
    bOpt.setAttribute('aria-selected', String(isBuiltin));
    bOpt.innerHTML = `
      <span class="emm-opt-icon" aria-hidden="true">✦</span>
      <span class="emm-opt-copy">
        <span class="emm-opt-name">${escapeHtml(expStr('builtinName'))}</span>
        <span class="emm-opt-sub">${escapeHtml(expStr('builtinSub'))}</span>
      </span>
      <span class="emm-opt-check" aria-hidden="true">✓</span>
    `;
    bOpt.addEventListener('click', async () => {
      setExploreModelMenuOpen(false);
      await saveBrainWithModel('builtin', expStr('builtinName'), '');
      syncExploreModelPicker();
    });
    listEl.appendChild(bOpt);
  }

  let exploreMenuTimer = null;
  function setExploreModelMenuOpen(open) {
    const btn = $('#explore-model-btn');
    const menu = $('#explore-model-menu');
    if (!btn || !menu) return;
    clearTimeout(exploreMenuTimer);
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      FX?.hideTip?.();
      renderExploreModelMenuList();
      menu.hidden = false;
      menu.offsetHeight;
      menu.classList.add('is-open');
    } else {
      menu.classList.remove('is-open');
      exploreMenuTimer = setTimeout(() => {
        if (btn.getAttribute('aria-expanded') !== 'true') menu.hidden = true;
      }, state.reducedMotion ? 20 : 170);
    }
  }

  // 当旧版后台尚未重启时，自动使用浏览器端公开无水印高清图源 + 现有 /api/upload-base64 & /api/export 完成真实搜集与 .zip 打包
  async function clientCollectAndPackFallback(message, dir, targetCount) {
    const t0 = performance.now();
    const pack = getExploreDirPack(dir);
    const cleaned = message.replace(/(帮我|请帮我|搜集|搜索|收集|整理|打包成|打包为|打包|存进|存入|新建文件夹|高清|无水印|训练参考图|训练资料|参考图|素材|\.zip|zip|\d+\s*(张|張|枚|장|imgs|images))/gi, ' ').replace(/\s+/g, ' ').trim();
    const datasetTitle = (cleaned && cleaned.length >= 2 && cleaned.length <= 24) ? cleaned : pack.title;
    const ascii = (cleaned.match(/[a-zA-Z]{3,}/g) || []).join(' ');
    const queries = ascii.length >= 4 ? [`${ascii} design studio`, ...dir.queries] : dir.queries.slice();
    const triggerWord = dir.trigger || 'trgr_custom_design';

    // 1. 检索公开免鉴权 CORS 图库（ArtIC IIIF + Wikimedia Commons）
    const candList = [];
    await Promise.all(queries.slice(0, 3).map(async q => {
      try {
        const articUrl = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&fields=id,title,image_id,style_title&limit=10`;
        const r = await fetch(articUrl);
        const d = await r.json();
        (d.data || []).forEach(row => {
          if (row && row.image_id) {
            candList.push({
              url: `https://www.artic.edu/iiif/2/${row.image_id}/full/843,/0/default.jpg`,
              title: [row.title, row.style_title].filter(Boolean).join(', '),
            });
          }
        });
      } catch (_) {}
      try {
        const wikiUrl = `https://commons.wikimedia.org/w/api.php?origin=*&action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&gsrlimit=10&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1024&format=json`;
        const r = await fetch(wikiUrl);
        const d = await r.json();
        Object.values((d.query && d.query.pages) || {}).forEach(p => {
          const ii = (p.imageinfo && p.imageinfo[0]) || null;
          if (ii && /^image\/(jpeg|png|webp)$/i.test(ii.mime || '') && Math.min(ii.width || 0, ii.height || 0) >= 480) {
            candList.push({
              url: ii.thumburl || ii.url,
              title: String(p.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
            });
          }
        });
      } catch (_) {}
    }));

    const uniqueUrls = new Set();
    const dedupCands = candList.filter(c => {
      if (!c.url || uniqueUrls.has(c.url)) return false;
      uniqueUrls.add(c.url);
      return true;
    });

    const filesPayload = [];
    for (const c of dedupCands.slice(0, targetCount * 2)) {
      if (filesPayload.length >= targetCount * 2) break;
      try {
        const resp = await fetch(c.url);
        if (!resp.ok) continue;
        const blob = await resp.blob();
        if (blob.size < 6000) continue;
        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        const idx = Math.floor(filesPayload.length / 2) + 1;
        const stem = String(idx).padStart(3, '0');
        const capTxt = `${triggerWord}, ${(c.title || datasetTitle).slice(0, 110)}, clean high-craft visual training reference`;
        filesPayload.push({ name: `${stem}.jpg`, data_b64: b64 });
        filesPayload.push({ name: `${stem}.txt`, data_b64: btoa(unescape(encodeURIComponent(capTxt))) });
      } catch (_) {}
    }

    let sess = null;
    let exported = null;
    if (filesPayload.length >= 2 && !state.offlineMode) {
      const safeBatch = datasetTitle.replace(/[^\w\u4e00-\u9fff\-]+/g, '_') || 'ai_collected';
      sess = await api('/api/upload-base64', { name: safeBatch, files: filesPayload });
      sess.items.forEach(it => { it.status = 'keep'; });
      exported = await api('/api/export', {
        session_id: sess.session_id,
        trigger_word: triggerWord,
        selected_ids: sess.items.map(x => x.id),
      });
    } else if (window.LoomOfflineEngine) {
      sess = await window.LoomOfflineEngine.createDemoSession();
      exported = await window.LoomOfflineEngine.exportZip(sess.session_id, triggerWord);
    }

    const countImgs = sess ? (sess.total || sess.items.length) : 0;
    const zipPath = (exported && exported.export_zip) || `exports/${datasetTitle}_dataset.zip`;
    const folderPath = zipPath.includes('/') ? zipPath.slice(0, zipPath.lastIndexOf('/')) : 'exports';
    const hwTitle = (state.machine && state.machine.display_title) || 'Local Device';
    return {
      ok: true,
      intent: 'collect',
      used_llm: false,
      analyzed_by: getActiveBrainDisplay(),
      reply: `已围绕「${datasetTitle}」为你检索并筛选出 ${countImgs} 张高清无水印参考图，每张图片均已配齐以 \`${triggerWord}\` 开头的训练标注并打包为 \`.zip\`。\n结合你的本机设备（${hwTitle}），推荐搭配开源基座 \`${dir.base.repo_id}\`，点击下方按钮即可直接送入「01 清洗」并锁定基座。`,
      dataset_title: datasetTitle,
      trigger_word: triggerWord,
      style_goal: `${datasetTitle} · ${pack.sub}`,
      recommended_base: dir.base,
      recommended_base_reason: pack.tip,
      thoughts: [
        `结合本机硬件（${hwTitle}）与方向「${datasetTitle}」，匹配开源基座 ${dir.base.repo_id}`,
        `并发检索公开高清图源并筛选出 ${countImgs} 张无水印训练参考图`,
        `已注入独立触发词 ${triggerWord} 并完成 .zip 训练集打包`,
      ],
      follow_ups: [
        `再搜集 ${targetCount} 张偏「细节材质与光影特写」的 ${datasetTitle} 参考图打包为 .zip`,
      ],
      package: sess ? {
        folder_path: folderPath,
        folder_name: folderPath.split('/').pop() || datasetTitle,
        zip_path: zipPath,
        zip_filename: (exported && exported.zip_filename) || `${datasetTitle}_ready.zip`,
        size_mb: (exported && exported.size_mb) || 2.4,
        count: countImgs,
        trigger_word: triggerWord,
        style_goal: `${datasetTitle} · ${pack.sub}`,
        dataset_title: datasetTitle,
        session: sess,
      } : null,
      elapsed_s: Number(((performance.now() - t0) / 1000).toFixed(1)),
    };
  }

  let activeExploreTask = null;

  function stopExploreMessage() {
    if (!activeExploreTask) return;
    const { taskId, controller } = activeExploreTask;
    activeExploreTask = null;
    cancelServerTask(taskId);
    controller?.abort();
  }

  async function sendExploreMessage() {
    if (state.explore.busy) {
      stopExploreMessage();
      return;
    }
    const inp = $('#explore-input');
    const thread = $('#explore-thread');
    const sendBtn = $('#btn-explore-send');
    const clearBtn = $('#btn-explore-clear');
    const bbWrap = $('#explore-composer-bb');
    if (!inp || !thread) return;

    let msg = inp.value.trim();
    if (!msg) {
      const ghost = computeExploreGhost();
      if (ghost && ghost.fullText) {
        msg = ghost.fullText.trim();
      }
    }
    if (!msg) return;

    const dir = getExploreActiveDirection();
    const targetCount = state.explore.targetCount;
    const chosenBrainDisplay = getActiveBrainDisplay();

    // 清空输入框并展示对话流
    inp.value = '';
    delete inp.dataset.fromGhost;
    autoResizeExploreInput();
    updateExploreGhostUI();

    thread.hidden = false;
    if (clearBtn) clearBtn.hidden = false;
    state.explore.busy = true;
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.classList.add('is-busy');
      sendBtn.setAttribute('aria-label', '停止当前搜集与推理');
    }
    if (bbWrap) bbWrap.dataset.bbActive = 'true';
    fx.exploreHorizon?.setProcessing(true);
    setAiWorking(true);
    setIsland('busy', expStr('phase2'), chosenBrainDisplay);

    // 1. 插入用户提问气泡
    const userRow = document.createElement('div');
    userRow.className = 'exp-msg is-user';
    userRow.innerHTML = `<div class="exp-user-bubble">${escapeHtml(msg)}</div>`;
    thread.appendChild(userRow);

    // 2. 插入助手实时思考与搜集气泡（配 Clover BotAvatar + 3D ThinkingOrb + 真实 SSE 进度）
    const botRow = document.createElement('div');
    botRow.className = 'exp-msg is-bot';
    botRow.innerHTML = `
      <div class="exp-bot-avatar-slot" aria-hidden="true">
        <canvas class="bot-canvas exp-turn-bot" width="32" height="32"></canvas>
      </div>
      <div class="surface-card exp-bot-card">
        <div class="exp-bot-head">
          <span class="exp-model-badge">${escapeHtml(chosenBrainDisplay)}</span>
          <span class="exp-elapsed-tag tabular">0.0s</span>
        </div>
        <div class="exp-think-strip">
          <div class="exp-think-head">
            <canvas class="orb-canvas exp-turn-orb" width="20" height="20" aria-hidden="true"></canvas>
            <span class="exp-think-title">${escapeHtml(expStr('phase1', { model: chosenBrainDisplay }))}</span>
          </div>
          <div class="exp-think-steps">
            <span>${escapeHtml(expStr('phase1', { model: chosenBrainDisplay }))}</span>
          </div>
        </div>
        <div class="exp-turn-body" hidden></div>
      </div>
    `;
    thread.appendChild(botRow);
    thread.scrollTop = thread.scrollHeight;

    const turnBot = FX ? FX.createBotAvatar($('.exp-turn-bot', botRow), { type: 'clover', size: 32 }) : null;
    turnBot?.setState('working');
    const turnOrb = FX ? FX.createThinkingOrb($('.exp-turn-orb', botRow), { state: 'weaving', size: 20, paused: false, tint: { r: 91, g: 140, b: 255 } }) : null;

    const elapsedEl = $('.exp-elapsed-tag', botRow);
    const thinkTitleEl = $('.exp-think-title', botRow);
    const thinkStepsEl = $('.exp-think-steps', botRow);
    const bodyEl = $('.exp-turn-body', botRow);

    const startTs = performance.now();
    const timerId = setInterval(() => {
      if (elapsedEl) elapsedEl.textContent = `${((performance.now() - startTs) / 1000).toFixed(1)}s`;
    }, 100);

    const pushLiveThinkLine = (txt, orbMode = null, replaceLastProgress = false) => {
      if (orbMode) turnOrb?.setState(orbMode);
      if (thinkTitleEl && txt) thinkTitleEl.textContent = txt;
      if (thinkStepsEl && txt) {
        const lastEl = thinkStepsEl.lastElementChild;
        if (replaceLastProgress && lastEl && lastEl.dataset.liveProg === '1') {
          lastEl.textContent = txt;
        } else {
          const s = document.createElement('span');
          if (replaceLastProgress) s.dataset.liveProg = '1';
          s.textContent = txt;
          thinkStepsEl.appendChild(s);
        }
        thread.scrollTop = thread.scrollHeight;
      }
    };

    const taskId = generateTaskId('explore');
    const controller = new AbortController();
    activeExploreTask = { taskId, controller };

    try {
      let res = null;
      const dirPack = getExploreDirPack(dir);
      const reqPayload = {
        task_id: taskId,
        message: msg,
        direction_id: dir.id,
        direction_meta: {
          id: dir.id,
          title: dirPack.title,
          style_goal: `${dirPack.title} · ${dirPack.sub}`,
          base_repo: dir.base?.repo_id || '',
          base_name: dir.base?.name || '',
          trigger: dir.trigger || '',
          queries: Array.isArray(dir.queries) ? dir.queries : [],
          hf_task: dir.hfTask || 'text-to-image',
        },
        target_count: targetCount,
        save_root: (state.explore.saveDir && state.explore.saveDir.save_root) || '',
        history: state.explore.history.slice(-6),
        brain_cfg: state.brain.active_brain,
        lang: (I18N && I18N.getLang && I18N.getLang()) || 'zh-CN',
      };
      try {
        res = await apiStream('/api/explore/chat-stream', reqPayload, {
          onPhase: ev => {
            pushLiveThinkLine(ev.text || '', ev.orb || 'searching', false);
          },
          onProgress: ev => {
            pushLiveThinkLine(ev.text || '', ev.orb || 'searching', true);
            if (ev.target) {
              setIsland('busy', `已搜集 ${ev.downloaded ?? 0}/${ev.target} 张`, chosenBrainDisplay);
            }
          },
        }, controller.signal);
      } catch (apiErr) {
        if (apiErr && (apiErr.isCancelled || apiErr.name === 'AbortError')) {
          throw apiErr;
        }
        if (/SSE_UNAVAILABLE|Unknown route|EXPLORE_FALLBACK_NEEDED|404/i.test(String(apiErr && apiErr.message))) {
          try {
            res = await api('/api/explore/chat', reqPayload);
          } catch (fbErr) {
            if (/Unknown route|EXPLORE_FALLBACK_NEEDED|404/i.test(String(fbErr && fbErr.message))) {
              res = await clientCollectAndPackFallback(msg, dir, targetCount);
            } else {
              throw fbErr;
            }
          }
        } else {
          throw apiErr;
        }
      }

      clearInterval(timerId);
      turnBot?.setState('default');
      turnOrb?.setState('breathing');
      turnOrb?.setPaused(true);

      const finalElapsed = res.elapsed_s || ((performance.now() - startTs) / 1000).toFixed(1);
      if (elapsedEl) elapsedEl.textContent = `${finalElapsed}s`;
      const badgeEl = $('.exp-model-badge', botRow);
      if (badgeEl && res.analyzed_by) badgeEl.textContent = res.analyzed_by;
      if (thinkTitleEl) thinkTitleEl.textContent = expStr('thinkDone');
      if (thinkStepsEl && Array.isArray(res.thoughts) && res.thoughts.length) {
        thinkStepsEl.innerHTML = res.thoughts.map(line => `<span>${escapeHtml(line)}</span>`).join('');
      }

      state.explore.history.push({ role: 'user', content: msg });
      state.explore.history.push({ role: 'assistant', content: res.reply || '' });

      const recBase = res.recommended_base || dir.base;
      let currentPkg = res.package || null;

      const isAlreadyBase = recBase && state.ctx.base_model_repo === recBase.repo_id;
      const baseHtml = recBase ? `
        <div class="exp-base-rec">
          <div class="exp-base-rec-info">
            <span class="tag accent">${escapeHtml(expStr('recBaseLabel'))}</span>
            <code>${escapeHtml(recBase.repo_id)}</code>
            <span class="hint-text">${escapeHtml(recBase.vram_hint || '')}</span>
          </div>
          <button type="button" class="btn ghost sm" data-exp-use-base="1">${escapeHtml(isAlreadyBase ? expStr('baseLockedBtn') : expStr('btnUseBase'))}</button>
        </div>
      ` : '';

      const followHtml = (Array.isArray(res.follow_ups) && res.follow_ups.length) ? `
        <div class="exp-followups">
          ${res.follow_ups.map(f => `<button type="button" class="exp-followup-chip">${escapeHtml(f)}</button>`).join('')}
        </div>
      ` : '';

      bodyEl.hidden = false;
      bodyEl.innerHTML = `
        <div class="exp-reply-text md-body">${renderSafeMarkdown(res.reply || '')}</div>
        ${baseHtml}
        <div class="exp-pack-host"></div>
        ${followHtml}
      `;

      // 渲染并绑定可交互删图重打包的 .zip 结果卡片（支持点击每张缩略图 × 剔除后再原地重打包）
      const packHost = $('.exp-pack-host', bodyEl);
      const renderPackCard = pkgObj => {
        if (!packHost || !pkgObj || !pkgObj.session) return;
        currentPkg = pkgObj;
        const sid = pkgObj.session.session_id;
        state.explore.sessionsById.set(sid, { pkg: pkgObj, recBase });
        const excludedFiles = new Set();
        const allItems = (pkgObj.session.items || []).slice(0, 24);

        const thumbsHtml = allItems.map(it => {
          const src = it.thumbUrl || `/api/thumb?session_id=${encodeURIComponent(sid)}&id=${encodeURIComponent(it.id)}`;
          return `
            <div class="exp-thumb-item" data-fn="${escapeHtml(it.filename)}">
              <img src="${escapeHtml(src)}" alt="${escapeHtml(it.filename)}" loading="lazy">
              <button type="button" class="exp-thumb-rm" data-fn="${escapeHtml(it.filename)}" title="点击剔除或恢复这张图" aria-label="剔除参考图">×</button>
            </div>
          `;
        }).join('');

        packHost.innerHTML = `
          <div class="exp-pack-card">
            <div class="exp-pack-top">
              <div class="exp-pack-title">
                <strong>${escapeHtml(expStr('packReadyTitle'))} · ${escapeHtml(pkgObj.dataset_title || res.dataset_title || '')}</strong>
                <span class="exp-pack-meta">${escapeHtml(expStr('packMetaFmt', { count: pkgObj.count, size: pkgObj.size_mb, trigger: pkgObj.trigger_word }))}</span>
              </div>
              <span class="tag ok">.ZIP</span>
            </div>
            <div class="exp-path-bar">
              <code title="${escapeHtml(pkgObj.zip_path)}">${escapeHtml(pkgObj.zip_path)}</code>
              <button type="button" class="btn ghost sm" data-exp-copy="${escapeHtml(pkgObj.zip_path)}">${escapeHtml(expStr('btnCopyPath'))}</button>
            </div>
            ${thumbsHtml ? `<div class="exp-thumbs-row" title="悬停缩略图可点击 × 剔除不满意的图片，再点击下方按钮重新打包 .zip">${thumbsHtml}</div>` : ''}
            <div class="exp-prune-bar" hidden>
              <span class="exp-prune-summary"></span>
              <div class="exp-prune-actions">
                <button type="button" class="btn ghost sm" data-exp-undo-prune="1">撤销</button>
                <button type="button" class="btn primary sm" data-exp-repack="1">按保留图重新打包 .zip</button>
              </div>
            </div>
            <div class="exp-pack-actions">
              <button type="button" class="btn primary sm" data-exp-load-sid="${escapeHtml(sid)}">${escapeHtml(expStr('btnLoadToClean'))}</button>
              <button type="button" class="btn secondary sm" data-exp-reveal="${escapeHtml(pkgObj.zip_path)}">${escapeHtml(expStr('btnOpenFolder'))}</button>
            </div>
          </div>
        `;

        const pruneBar = $('.exp-prune-bar', packHost);
        const pruneSummary = $('.exp-prune-summary', packHost);
        const repackBtn = $('[data-exp-repack]', packHost);
        const undoBtn = $('[data-exp-undo-prune]', packHost);

        const syncPruneBar = () => {
          const dropN = excludedFiles.size;
          const keepN = Math.max(0, allItems.length - dropN);
          if (pruneBar) pruneBar.hidden = dropN === 0;
          if (pruneSummary) pruneSummary.textContent = `已标记剔除 ${dropN} 张，保留 ${keepN} 张`;
          if (repackBtn) {
            repackBtn.disabled = keepN < 1;
            repackBtn.textContent = `按保留的 ${keepN} 张重新打包 .zip`;
          }
        };

        $$('.exp-thumb-rm', packHost).forEach(rmBtn => {
          rmBtn.addEventListener('click', () => {
            const fn = rmBtn.dataset.fn;
            const tile = rmBtn.closest('.exp-thumb-item');
            if (!fn || !tile) return;
            if (excludedFiles.has(fn)) {
              excludedFiles.delete(fn);
              tile.classList.remove('is-excluded');
              rmBtn.textContent = '×';
            } else {
              excludedFiles.add(fn);
              tile.classList.add('is-excluded');
              rmBtn.textContent = '↺';
            }
            syncPruneBar();
          });
        });

        undoBtn?.addEventListener('click', () => {
          excludedFiles.clear();
          $$('.exp-thumb-item', packHost).forEach(t => {
            t.classList.remove('is-excluded');
            const b = $('.exp-thumb-rm', t);
            if (b) b.textContent = '×';
          });
          syncPruneBar();
        });

        repackBtn?.addEventListener('click', async () => {
          const keepFns = allItems.filter(it => !excludedFiles.has(it.filename)).map(it => it.filename);
          if (!keepFns.length) return;
          repackBtn.disabled = true;
          repackBtn.textContent = '重新打包中…';
          try {
            const repacked = await api('/api/explore/repack', {
              zip_path: pkgObj.zip_path,
              keep_filenames: keepFns,
              trigger_word: pkgObj.trigger_word || '',
              style_goal: pkgObj.style_goal || '',
              dataset_title: pkgObj.dataset_title || res.dataset_title || '',
            });
            if (repacked && repacked.package) {
              renderPackCard(repacked.package);
              pushToast('已原地更新 .zip', `已剔除不需要的参考图，精简保留 ${repacked.package.count} 张（${repacked.package.size_mb} MB）`, 'ok');
              refreshPresetsAndAssets();
            }
          } catch (rErr) {
            pushToast('重新打包失败', rErr.message, 'err');
            syncPruneBar();
          }
        });

        $('[data-exp-copy]', packHost)?.addEventListener('click', () => {
          navigator.clipboard?.writeText(pkgObj.zip_path || '');
          pushToast(expStr('btnCopyPath'), pkgObj.zip_path || '', 'ok');
        });

        $('[data-exp-reveal]', packHost)?.addEventListener('click', async () => {
          const targetP = pkgObj.zip_path || '';
          try {
            const rv = await api('/api/explore/reveal', { path: targetP });
            if (rv && rv.opened) {
              pushToast(expStr('btnOpenFolder'), expStr('folderOpenedMsg'), 'ok');
            } else {
              await navigator.clipboard?.writeText(targetP);
              pushToast(expStr('btnCopyPath'), expStr('folderCopiedMsg'), 'info');
            }
          } catch (_) {
            await navigator.clipboard?.writeText(targetP);
            pushToast(expStr('btnCopyPath'), expStr('folderCopiedMsg'), 'info');
          }
        });

        $('[data-exp-load-sid]', packHost)?.addEventListener('click', () => {
          const entry = state.explore.sessionsById.get(sid);
          if (!entry || !entry.pkg || !entry.pkg.session) return;
          if (entry.recBase) {
            applyBaseModelToCtx(entry.recBase, true);
          }
          // 若用户在界面标了剔除但没点重打包，载入 01 清洗时同步把已剔除图标为 drop
          const sessToLoad = entry.pkg.session;
          if (excludedFiles.size > 0 && Array.isArray(sessToLoad.items)) {
            sessToLoad.items.forEach(it => {
              if (excludedFiles.has(it.filename)) it.status = 'drop';
            });
          }
          loadSessionIntoUI(sessToLoad);
          if (entry.pkg.style_goal) {
            state.suggestedGoal = entry.pkg.style_goal;
            const gInp = $('#goal-input');
            if (gInp) gInp.placeholder = entry.pkg.style_goal;
          }
          if (entry.pkg.trigger_word) {
            state.suggestedTrigger = entry.pkg.trigger_word;
            const tInp = $('#trigger-input');
            if (tInp) {
              tInp.value = entry.pkg.trigger_word;
              tInp.classList.add('is-ai-default');
            }
          }
          switchStage('clean');
          pushToast(
            expStr('loadedToastTitle'),
            expStr('loadedToastMsg', { count: entry.pkg.count, repo: (entry.recBase && entry.recBase.repo_id) || '' }),
            'ok'
          );
        });

        requestAnimationFrame(() => LG?.refreshSubtree(packHost));
      };

      if (currentPkg && currentPkg.session) {
        renderPackCard(currentPkg);
      }

      const useBaseBtn = $('[data-exp-use-base]', bodyEl);
      if (useBaseBtn && recBase) {
        useBaseBtn.addEventListener('click', () => {
          applyBaseModelToCtx(recBase, false);
          useBaseBtn.textContent = expStr('baseLockedBtn');
        });
      }

      $$('.exp-followup-chip', bodyEl).forEach(chip => {
        chip.addEventListener('click', () => {
          inp.value = chip.textContent || '';
          inp.dataset.fromGhost = '0';
          autoResizeExploreInput();
          updateExploreGhostUI();
          inp.focus();
          fx.exploreHorizon?.pulse(0.75);
        });
      });

      refreshPresetsAndAssets();
      setIsland('ok', expStr('thinkDone'), currentPkg ? `${currentPkg.count}${expStr('countUnit')}` : chosenBrainDisplay);
      requestAnimationFrame(() => {
        LG?.refreshSubtree(bodyEl);
        thread.scrollTop = thread.scrollHeight;
      });
    } catch (err) {
      clearInterval(timerId);
      turnBot?.setState('default');
      turnOrb?.setPaused(true);
      bodyEl.hidden = false;
      if (err && (err.isCancelled || err.name === 'AbortError')) {
        if (thinkTitleEl) thinkTitleEl.textContent = '已手动停止本次搜集';
        bodyEl.innerHTML = '<div class="exp-reply-text md-body"><p>已停止当前搜集与模型推理，你可以调整提示词或更换右下角模型后随时重新发送。</p></div>';
        setIsland('idle', '已停止搜集');
        pushToast('已停止当前任务', '已释放后台搜索与模型进程', 'info');
      } else {
        bodyEl.innerHTML = `<div class="exp-reply-text" style="color:var(--danger)">${escapeHtml(err.message || String(err))}</div>`;
        setIsland('error', '搜集失败');
        pushToast('请求失败', err.message || String(err), 'err');
      }
    } finally {
      activeExploreTask = null;
      state.explore.busy = false;
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.classList.remove('is-busy');
        sendBtn.setAttribute('aria-label', '发送并开始搜索整理');
      }
      if (bbWrap) bbWrap.dataset.bbActive = 'false';
      fx.exploreHorizon?.setProcessing(false);
      setAiWorking(false);
    }
  }

  function initExploreStage() {
    renderExploreDirections();
    syncExploreModelPicker();

    const inp = $('#explore-input');
    if (inp) {
      inp.addEventListener('input', () => {
        if (inp.dataset.fromGhost === '1') delete inp.dataset.fromGhost;
        autoResizeExploreInput();
        updateExploreGhostUI();
        fx.exploreHorizon?.pulse(0.72);
      });
      inp.addEventListener('focus', () => fx.exploreHorizon?.pulse(0.48));
      inp.addEventListener('keydown', e => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Tab' && !e.shiftKey) {
          if (acceptExploreGhost()) {
            e.preventDefault();
            return;
          }
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendExploreMessage();
        }
      });
    }

    $('#btn-accept-ghost')?.addEventListener('click', () => {
      acceptExploreGhost();
    });

    $('#explore-count-pill')?.addEventListener('click', () => {
      const idx = EXPLORE_COUNTS.indexOf(state.explore.targetCount);
      state.explore.targetCount = EXPLORE_COUNTS[(idx + 1) % EXPLORE_COUNTS.length];
      const cntLbl = $('#explore-count-label');
      if (cntLbl) cntLbl.textContent = `${state.explore.targetCount}${expStr('countUnit')}`;
      if (inp && inp.dataset.fromGhost === '1') {
        inp.value = '';
        delete inp.dataset.fromGhost;
      }
      updateExploreGhostUI();
      fx.exploreHorizon?.pulse(0.55);
    });

    $('#explore-active-dir-pill')?.addEventListener('click', () => {
      if (state.explore.dirsCollapsed) {
        state.explore.dirsCollapsed = false;
        renderExploreDirections();
      }
      $('#explore-directions-panel')?.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
    });

    $('#btn-toggle-explore-dirs')?.addEventListener('click', () => {
      state.explore.dirsCollapsed = !state.explore.dirsCollapsed;
      renderExploreDirections();
    });

    $('#btn-explore-clear')?.addEventListener('click', () => {
      state.explore.history = [];
      const thread = $('#explore-thread');
      if (thread) {
        thread.innerHTML = '';
        thread.hidden = true;
      }
      const clearBtn = $('#btn-explore-clear');
      if (clearBtn) clearBtn.hidden = true;
      state.explore.dirsCollapsed = false;
      renderExploreDirections();
    });

    $('#btn-explore-send')?.addEventListener('click', () => {
      sendExploreMessage();
    });

    $('#explore-save-dir-pill')?.addEventListener('click', e => {
      e.stopPropagation();
      const isOpen = $('#explore-save-dir-pill')?.getAttribute('aria-expanded') === 'true';
      setExploreSavePopoverOpen(!isOpen);
    });

    const saveCustomExploreDir = async () => {
      const raw = ($('#explore-save-dir-input')?.value || '').trim();
      if (!raw) return;
      try {
        const res = await api('/api/explore/save-dir', { path: raw });
        applyExploreSaveDirData(res);
        setExploreSavePopoverOpen(false);
        pushToast(expStr('saveDirSaved'), res.display_path || res.save_root || raw, 'ok');
        if (Array.isArray(res.presets)) refreshPresetsAndAssets();
      } catch (err) {
        pushToast('保存路径无效', err.message, 'err');
      }
    };

    $('#btn-esd-apply')?.addEventListener('click', saveCustomExploreDir);
    $('#explore-save-dir-input')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCustomExploreDir();
      }
    });

    $('#btn-esd-browse')?.addEventListener('click', async () => {
      const btn = $('#btn-esd-browse');
      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/explore/choose-save-dir', {});
        if (!res.cancelled) {
          applyExploreSaveDirData(res);
          setExploreSavePopoverOpen(false);
          pushToast(expStr('saveDirSaved'), res.display_path || res.save_root || '', 'ok');
          if (Array.isArray(res.presets)) refreshPresetsAndAssets();
        }
      } catch (err) {
        pushToast('无法打开目录选择器', err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    $('#btn-esd-reset')?.addEventListener('click', async () => {
      try {
        const res = await api('/api/explore/save-dir', { reset: true });
        applyExploreSaveDirData(res);
        setExploreSavePopoverOpen(false);
        pushToast(expStr('saveDirResetDone'), res.display_path || res.save_root || '', 'info');
        if (Array.isArray(res.presets)) refreshPresetsAndAssets();
      } catch (err) {
        pushToast('恢复默认失败', err.message, 'err');
      }
    });

    $('#btn-esd-open')?.addEventListener('click', async () => {
      const target = (state.explore.saveDir && state.explore.saveDir.save_root) || getExploreSaveDisplayPath();
      try {
        await api('/api/explore/reveal', { path: target });
        pushToast(expStr('saveDirOpened'), getExploreSaveDisplayPath(), 'ok');
      } catch (err) {
        try { await navigator.clipboard.writeText(target); } catch (_) {}
        pushToast(expStr('btnCopyPath'), target, 'info');
      }
    });

    $('#explore-model-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      setExploreSavePopoverOpen(false);
      const isOpen = $('#explore-model-btn')?.getAttribute('aria-expanded') === 'true';
      setExploreModelMenuOpen(!isOpen);
    });

    $('#btn-emm-refresh')?.addEventListener('click', async e => {
      e.stopPropagation();
      const btn = $('#btn-emm-refresh');
      if (btn) btn.textContent = '…';
      try {
        const res = await api('/api/brain?refresh=1');
        state.brain = res;
        syncTopbarBrain();
        renderBrainModal();
        renderExploreModelMenuList();
      } catch (_) {} finally {
        if (btn) btn.textContent = expStr('menuRefresh');
      }
    });

    $('#btn-emm-manage')?.addEventListener('click', () => {
      setExploreModelMenuOpen(false);
      openBrainModal();
    });

    document.addEventListener('pointerdown', e => {
      const menu = $('#explore-model-menu');
      const btn = $('#explore-model-btn');
      if (menu && !menu.hidden && !menu.contains(e.target) && (!btn || !btn.contains(e.target))) {
        setExploreModelMenuOpen(false);
      }
      const savePop = $('#explore-save-popover');
      const saveBtn = $('#explore-save-dir-pill');
      if (savePop && !savePop.hidden && !savePop.contains(e.target) && (!saveBtn || !saveBtn.contains(e.target))) {
        setExploreSavePopoverOpen(false);
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && $('#explore-model-btn')?.getAttribute('aria-expanded') === 'true') {
        setExploreModelMenuOpen(false);
        $('#explore-model-btn')?.focus();
      }
      if (e.key === 'Escape' && $('#explore-save-dir-pill')?.getAttribute('aria-expanded') === 'true') {
        setExploreSavePopoverOpen(false);
        $('#explore-save-dir-pill')?.focus();
      }
    });

    // Stage 01 空状态一键跳转到「00 探索」
    $('#btn-goto-explore')?.addEventListener('click', () => {
      switchStage('explore');
      requestAnimationFrame(() => $('#explore-input')?.focus());
    });
  }
  initExploreStage();

  // ==================== 永久可恢复项目草稿管理（与退出自动清理临时缓存独立分离） ====================
  function initProjectsManager() {
    const wrap = $('#projects-wrap');
    const btn = $('#btn-projects');
    const menu = $('#projects-menu');
    const listEl = $('#projects-list');
    const badgeEl = $('#projects-count-badge');
    const nameInp = $('#project-name-input');
    const saveBtn = $('#btn-save-project');
    if (!wrap || !btn || !menu || !listEl) return;

    // 兼容未重启旧后端时的无缝本地降级（重启应用后自动持久化到跨平台磁盘目录）
    const callProjectsApi = async (url, payload = null) => {
      try {
        return await api(url, payload);
      } catch (err) {
        if (/404|Unknown route/i.test(String(err?.message || ''))) {
          return await apiOffline(url, payload);
        }
        throw err;
      }
    };

    // 与 #lang-menu 一致：移出 .topbar 的 backdrop-filter 根容器，确保真正的高清雾化玻璃效果
    if (menu.parentElement !== document.body) {
      document.body.appendChild(menu);
    }

    const positionMenu = () => {
      const r = btn.getBoundingClientRect();
      const menuW = Math.min(344, window.innerWidth - 24);
      const left = Math.min(window.innerWidth - menuW - 12, Math.max(12, r.right - menuW));
      menu.style.top = `${Math.round(r.bottom + 9)}px`;
      menu.style.left = `${Math.round(left)}px`;
      menu.style.right = 'auto';
    };

    let closeTimer = null;
    const setOpen = open => {
      clearTimeout(closeTimer);
      btn.setAttribute('aria-expanded', String(open));
      if (open) {
        FX?.hideTip?.();
        menu.hidden = false;
        positionMenu();
        renderProjectsList();
        menu.offsetHeight;
        menu.classList.add('is-open');
      } else {
        menu.classList.remove('is-open');
        closeTimer = setTimeout(() => {
          if (btn.getAttribute('aria-expanded') !== 'true') menu.hidden = true;
        }, state.reducedMotion ? 20 : 180);
      }
    };

    const renderProjectsList = () => {
      const list = Array.isArray(state.projects) ? state.projects : [];
      if (badgeEl) {
        badgeEl.textContent = String(list.length);
        badgeEl.hidden = list.length === 0;
      }
      if (!list.length) {
        const emptyMsg = I18N?.t ? I18N.t('pmEmpty') : '暂无已保存的项目草稿。导入素材或选定基座后，点击右上角「保存当前」即可跨天随时恢复进度。';
        listEl.innerHTML = `<div class="pm-empty">${escapeHtml(emptyMsg)}</div>`;
        return;
      }
      const noBaseTxt = I18N?.translateText ? I18N.translateText('尚未选择基座') : '未选基座';
      const cntUnit = I18N?.t ? I18N.t('countUnit') : '张';
      listEl.innerHTML = list.map(p => {
        const bm = (p.ctx && (p.ctx.base_model_name || p.ctx.base_model_repo)) || noBaseTxt;
        const stepTag = `${Math.min(6, (p.completed_steps || []).length)}/6`;
        const dsTag = p.dataset_count ? `${p.dataset_count} ${cntUnit}` : (p.dataset_name || '');
        return `
          <div class="pm-item" data-pid="${escapeHtml(p.id)}">
            <button type="button" class="pm-item-main" data-restore-pid="${escapeHtml(p.id)}">
              <strong>${escapeHtml(p.name || 'Untitled')}</strong>
              <span class="pm-item-meta">${escapeHtml([bm, dsTag, stepTag, p.updated_at].filter(Boolean).join(' · '))}</span>
            </button>
            <button type="button" class="pm-item-del" data-del-pid="${escapeHtml(p.id)}" aria-label="Delete draft">×</button>
          </div>
        `;
      }).join('');

      $$('[data-restore-pid]', listEl).forEach(rb => {
        rb.addEventListener('click', async () => {
          const proj = state.projects.find(x => x.id === rb.dataset.restorePid);
          if (!proj) return;
          setOpen(false);
          await restoreProjectDraft(proj);
        });
      });

      $$('[data-del-pid]', listEl).forEach(db => {
        db.addEventListener('click', async ev => {
          ev.stopPropagation();
          const pid = db.dataset.delPid;
          try {
            const res = await callProjectsApi('/api/projects/delete', { id: pid });
            state.projects = res.projects || state.projects.filter(x => x.id !== pid);
            renderProjectsList();
            pushToast('草稿已删除', '', 'info');
          } catch (err) {
            pushToast('删除失败', err.message, 'err');
          }
        });
      });
    };
    renderProjectsListGlobal = renderProjectsList;

    const restoreProjectDraft = async proj => {
      try {
        if (proj.ctx && typeof proj.ctx === 'object') {
          Object.assign(state.ctx, proj.ctx);
        }
        state.currentTrainStep = Number(proj.current_train_step || 0);
        state.completedSteps = new Set(Array.isArray(proj.completed_steps) ? proj.completed_steps : []);
        if (proj.goal) {
          state.suggestedGoal = proj.goal;
          const gInp = $('#goal-input');
          if (gInp) gInp.value = proj.goal;
        }
        if (proj.trigger_word) {
          state.suggestedTrigger = proj.trigger_word;
          const tInp = $('#trigger-input');
          if (tInp) tInp.value = proj.trigger_word;
        }
        syncBaseModelUI();
        syncPlatformUI();
        syncFactsBar();
        updatePipelineNodes();
        updateConcentricRings();

        if (proj.dataset_path && !state.offlineMode) {
          try {
            const sess = await api('/api/scan', { path: proj.dataset_path });
            loadSessionIntoUI(sess);
          } catch (_) {}
        }
        const targetStage = proj.active_stage && (proj.active_stage !== 'train' || hasSelectedBaseModel())
          ? proj.active_stage
          : (hasSelectedBaseModel() ? 'platform' : 'clean');
        switchStage(targetStage);
        pushToast('已恢复项目草稿', proj.name || '', 'ok');
      } catch (err) {
        pushToast('恢复草稿失败', err.message, 'err');
      }
    };

    const loadProjects = async () => {
      try {
        const res = await callProjectsApi('/api/projects');
        state.projects = Array.isArray(res.projects) ? res.projects : [];
        renderProjectsList();
      } catch (_) {}
    };

    saveBtn?.addEventListener('click', async () => {
      const customName = (nameInp?.value || '').trim();
      const payload = {
        name: customName,
        active_stage: state.activeStage,
        dataset_path: (state.session && state.session.source_path) || '',
        dataset_name: (state.session && state.session.name) || state.ctx.dataset_name || '',
        dataset_count: (state.session && state.session.total) || state.ctx.dataset_count || 0,
        goal: ($('#goal-input')?.value || '').trim() || state.suggestedGoal || state.ctx.goal || '',
        trigger_word: ($('#trigger-input')?.value || '').trim() || state.suggestedTrigger || state.ctx.trigger_word || '',
        current_train_step: state.currentTrainStep,
        completed_steps: Array.from(state.completedSteps),
        ctx: state.ctx,
      };
      try {
        const res = await callProjectsApi('/api/projects/save', payload);
        state.projects = res.projects || state.projects;
        if (nameInp) nameInp.value = '';
        renderProjectsList();
        pushToast('项目草稿已保存', (res.project && res.project.name) || '跨天重启后可一键恢复', 'ok');
      } catch (err) {
        pushToast('保存草稿失败', err.message, 'err');
      }
    });

    btn.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = btn.getAttribute('aria-expanded') !== 'true';
      setOpen(willOpen);
      if (willOpen) loadProjects();
    });

    window.addEventListener('resize', () => { if (!menu.hidden) positionMenu(); });
    window.addEventListener('scroll', () => { if (!menu.hidden) positionMenu(); }, { passive: true });
    document.addEventListener('pointerdown', e => {
      if (!wrap.contains(e.target) && !menu.contains(e.target) && btn.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        btn.focus();
      }
    });

    loadProjects();
  }
  initProjectsManager();

  // ==================== 阶段 05：训后一键交付与出图向导（Post-Train Launchpad） ====================
  function initPostTrainLaunchpad() {
    const ptState = {
      activeTab: 'collect',
      plan: null,
      selectedCkpt: 'primary',
      selectedChannel: 'comfyui',
      strength: 0.85,
      customPrompt: null,
      diagResult: null,
      diagImageB64: '',
      diagSymptom: '',
      cloudStopped: false,
      activeVaultModel: null,
      vaultModels: [],
      vaultDisplay: '~/Documents/LoomTrain_Models',
      modalityFilter: 'auto',
      detectedModality: 'image',
      runtimesByModality: null,
      localApps: {
        comfyui: { installed: false, loras_display: '' },
        draw_things: { installed: false },
        forge: { installed: false, loras_display: '' },
        invokeai: { installed: false },
        diffusionbee: { installed: false },
        ollama: { installed: false },
        lmstudio: { installed: false },
        jan: { installed: false },
        blender: { installed: false },
        pinokio: { installed: false },
      },
    };

    const PT_T = {
      'zh-CN': {
        tab0: '回收停机', tab1: '一键出图', tab2: '专属配方', tab3: '首图体检',
        importTop: '导入权重', openVault: '打开模型库 ↗', deliveryKit: '一键生成交付包',
        c1Title: '选定甜点权重', c2Title: '归档到本地模型库', c3Title: '关停云端 GPU 省费',
        c2Sub: '选好刚下载的 .safetensors，自动建档并配齐 ComfyUI 工作流与说明书。',
        c3Sub: '权重拿回本机后请立刻停止云端实例，避免继续消耗免费时长或扣费。',
        primaryCkpt: '主力甜点', backupCkpt: '防过拟合备选',
        pullSsh: 'SSH 一键拉回本地', copyCloudCmd: '复制云端打包指令', copyPath: '复制路径',
        importCard: '选择 .safetensors 一键归档',
        openConsole: '去控制台关停 ↗', markStopped: '我已关停', stoppedDone: '✓ 已关停省费',
        pendingStop: '待关停', stoppedBadge: '已关停',
        exportComfy: '一键导出 ComfyUI .json', installComfy: '一键装入本机 ComfyUI', getComfy: '获取 ComfyUI ↗',
        openModelDir: '打开模型目录 ↗',
        copyVerifyCmd: '一键复制 30 秒验货并打包脚本', viewScript: '展开验货脚本',
        launchDrawThings: '一键唤起 Draw Things 并定位模型', installForge: '一键装入本机 Forge',
        getDrawThings: '获取 Draw Things ↗', copyTriggerParams: '复制触发词与推荐参数',
        copyHfCmd: '复制 HF 一键发布命令',
        composeBtn: 'AI 帮写', composingBtn: '构思中…',
        ideaPlaceholder: '用大白话说你想画什么新场景（如：中秋礼盒包装主视觉）…',
        copyPrompt: '复制 Prompt', exportComposedWf: '导出为 ComfyUI .json',
        recipeCopy: '一键复制', recipeWf: '导出 JSON',
        uploadDiagImg: '上传首图看图诊断', diagHint: '点一下上方你遇到的首图问题（80% 情况免重训，一键改参数重导工作流就能解决）。',
        diagAnalyzing: '正在结合当前基座架构与参数进行首图诊断…',
        vaultTitle: '我的自训模型库',
        vaultEmpty: '还没有归档本地 .safetensors。点击上方「选择 .safetensors 一键归档」或「一键生成交付包」即可自动建档。',
        vaultActivate: '设为当前', vaultWf: '导出 JSON', vaultOpen: '打开',
        vaultWeightReady: '已归档权重', vaultRecipeOnly: '已配工作流',
        handoffTrain: '训完了？一键交付与出图 →',
        strLight: '0.65 轻混', strGold: '0.85 黄金', strLock: '1.00 锁定',
        symWeak: '画风偏弱', symOverfit: '太死板抄原图', symArtifacts: '细节崩坏噪点', symDull: '发灰偏色',
        chComfy: 'ComfyUI 桌面端 & 工作流', chCloud: '云端趁热 30 秒验货',
        chDraw: 'Draw Things 离线出图', chForge: 'WebUI Forge 本地出图', chHosted: '零部署托管 & HF 发布',
        chRec: '本机推荐', chInstalled: '本机已装',
        chBadgeComfy: '画质最强', chBadgeCloud: '关机前必做', chBadgeDraw: '断网可用', chBadgeForge: '轻量交互', chBadgeHosted: '免显卡 / 分享',
        chDragHint: '拖入 ComfyUI 桌面端即出图', chCloudHint: '现场生成 2 张验货图并打包',
        modAuto: '✦ 自动', modImage: '生图', modVideo: '视频', mod3d: '3D', modLlm: '大语言', modAudio: '音频',
        rtComfyDesktop: '本地 ComfyUI 桌面端', rtDrawThings: '本地 Draw Things', rtForge: '本地 WebUI Forge',
        rtInvokeAI: '本地 InvokeAI', rtDiffusionBee: '本地 DiffusionBee', rtCloudComfy: '云端 ComfyUI',
        rtOllama: '本地 Ollama', rtLMStudio: '本地 LM Studio', rtJan: '本地 Jan AI',
        rtBlender: '本地 Blender 3D', rtPinokio: '本地 Pinokio',
        rtInstalled: '已安装 · 启动', rtLocalDesktop: '本地桌面端', rtAppleMetal: '断网离线',
        rtLocalWebui: '本地 WebUI', rtLocalStudio: '本地工作站', rtZeroSetupMac: '免配置 Mac',
        rtCloudFlagship: '主力画质', rtOneClickVideo: '一键视频', rtComfy3D: '3D 节点',
        rt3DEditor: '建模渲染', rtOneClick3D: '一键 3D', rtLocalEngine: '本地引擎',
        rtOfflineChat: '离线桌面', rtUniversalApp: '万能启动器', rtComfyAudio: '音频节点', rtOneClickAudio: '一键语音',
        tipComfyDesktop: '官方本地桌面端（macOS Metal / Win CUDA），支持生图/视频/3D/音频全节点；已装可一键导入工作流并启动，未装点击直达官方下载。',
        tipDrawThings: 'Apple Silicon 原生 Metal 离线生图客户端，支持 SDXL / FLUX Q4 静音出图；点击一键唤起或获取。',
        tipForge: '高性能本地 WebUI Forge，点击一键装入 models/Lora/ 或打开项目主页。',
        tipInvokeAI: '专业画布式本地生图工作站（含局绘与节点），支持 macOS / Win 本地离线运行。',
        tipDiffusionBee: 'macOS 零配置一键安装本地生图桌面端，适合设计师开箱即用。',
        tipCloudComfy: '显存不足或跑重负载工作流时，一键挂 24G+ 云端 GPU 全精度秒出。',
        tipComfyVideo: '通过 ComfyUI 本地桌面端加载 Wan 2.1 / LTX-Video 量化节点离线生成视频。',
        tipPinokioVideo: 'Pinokio 一键本地安装运行 Wan2GP / HunyuanVideo / LTX 等开源视频模型，免配 Python。',
        tipCloudVideo: '720p/1080p 长视频推荐直接挂载 24G+ 云端 ComfyUI 满速渲染。',
        tipComfy3D: '在本地 ComfyUI 桌面端加载 TripoSR / Trellis / Hunyuan3D 节点直出网格模型。',
        tipBlender: '原生 3D 建模与渲染软件，点击直接唤起 Blender 并打开归档模型目录导入 .glb/.obj。',
        tipPinokio3D: 'Pinokio 一键本地部署 Hunyuan3D / Trellis 图形界面，零命令行体验。',
        tipOllama: '本地大语言/多模态模型引擎；点击自动生成 Modelfile、复制 ollama create 命令并唤起 Ollama。',
        tipLMStudio: '高颜值本地 LLM / VLM 桌面端，支持 GGUF / MLX 量化离线对话与本地 OpenAI API。',
        tipJan: '100% 离线开源本地大模型桌面客户端，支持导入自训 GGUF 权重。',
        tipPinokioAll: '全能开源 AI 一键本地浏览器（覆盖图像、视频、3D、TTS 语音、音乐与 LLM）。',
        tipComfyAudio: '在本地 ComfyUI 桌面端挂载音频/语音合成节点工作流。',
        tipPinokioAudio: 'Pinokio 一键本地安装 F5-TTS / Fish Speech / CosyVoice / RVC 语音与音乐模型。',
        rtClickInstallMeta: '本机已安装 · 点击一键装入/启动',
        rtClickDownloadMeta: '未检测到本机安装 · 点击直达官网获取 ↗',
        rtClickCloudMeta: '点击前往云端控制台 ↗',
        chDescComfy: '自动生成已填好基座、触发词与推荐权重的 .json，拖入画布即出图。',
        chDescCloud: '趁云端 GPU 还没关机，1 行命令现场跑 2 张验货图并顺手打包带走。',
        chDescDraw: '苹果芯片 Metal 静音离线出图，一键唤起 Draw Things 并定位模型。',
        chDescForge: '直接装入 Forge models/Lora/ 目录，离线快速调权重出图。',
        chDescHosted: '上传到 Liblib / Shakker / Civitai 免显卡在线出图，或一键推送 HF。',
        recHero: '主力质感 · 标准出图', recProduct: '商业应用 · 产品包装', recPoster: '强风格锁定 · 主视觉',
        idea0: '品牌海报', idea1: '产品包装', idea2: '展陈空间', idea3: '角色视觉',
        diagInstantPrefix: '免重训：',
      },
      'zh-TW': {
        tab0: '回收停機', tab1: '一鍵出圖', tab2: '專屬配方', tab3: '首圖體檢',
        importTop: '匯入權重', openVault: '開啟模型庫 ↗', deliveryKit: '一鍵生成交付包',
        c1Title: '選定甜點權重', c2Title: '歸檔至本地模型庫', c3Title: '關停雲端 GPU 省費',
        c2Sub: '選好剛下載的 .safetensors，自動建檔並配齊 ComfyUI 工作流與說明書。',
        c3Sub: '權重拿回本機後請立刻停止雲端執行個體，避免繼續消耗免費時長或扣費。',
        primaryCkpt: '主力甜點', backupCkpt: '防過擬合備選',
        pullSsh: 'SSH 一鍵拉回本地', copyCloudCmd: '複製雲端打包指令', copyPath: '複製路徑',
        importCard: '選擇 .safetensors 一鍵歸檔',
        openConsole: '去控制台關停 ↗', markStopped: '我已關停', stoppedDone: '✓ 已關停省費',
        pendingStop: '待關停', stoppedBadge: '已關停',
        exportComfy: '一鍵匯出 ComfyUI .json', installComfy: '一鍵裝入本機 ComfyUI', getComfy: '取得 ComfyUI ↗',
        openModelDir: '開啟模型目錄 ↗',
        copyVerifyCmd: '一鍵複製 30 秒驗貨並打包腳本', viewScript: '展開驗貨腳本',
        launchDrawThings: '一鍵喚起 Draw Things 並定位模型', installForge: '一鍵裝入本機 Forge',
        getDrawThings: '取得 Draw Things ↗', copyTriggerParams: '複製觸發詞與推薦參數',
        copyHfCmd: '複製 HF 一鍵發布指令',
        composeBtn: 'AI 幫寫', composingBtn: '構思中…',
        ideaPlaceholder: '用白話描述想畫的新場景（如：中秋禮盒包裝主視覺）…',
        copyPrompt: '複製 Prompt', exportComposedWf: '匯出為 ComfyUI .json',
        recipeCopy: '一鍵複製', recipeWf: '匯出 JSON',
        uploadDiagImg: '上傳首圖看圖診斷', diagHint: '點一下上方遇到的首圖問題（80% 免重訓，一鍵改參數重導工作流即可解決）。',
        diagAnalyzing: '正在結合目前基座架構與參數進行首圖診斷…',
        vaultTitle: '我的自訓模型庫',
        vaultEmpty: '還沒有歸檔本地 .safetensors。點擊上方「選擇 .safetensors 一鍵歸檔」或「一鍵生成交付包」即可自動建檔。',
        vaultActivate: '設為目前', vaultWf: '匯出 JSON', vaultOpen: '開啟',
        vaultWeightReady: '已歸檔權重', vaultRecipeOnly: '已配工作流',
        handoffTrain: '訓完了？一鍵交付與出圖 →',
        strLight: '0.65 輕混', strGold: '0.85 黃金', strLock: '1.00 鎖定',
        symWeak: '畫風偏弱', symOverfit: '太死板抄原圖', symArtifacts: '細節崩壞雜訊', symDull: '發灰偏色',
        chComfy: 'ComfyUI 桌面端 & 工作流', chCloud: '雲端趁熱 30 秒驗貨',
        chDraw: 'Draw Things 離線出圖', chForge: 'WebUI Forge 本地出圖', chHosted: '零部署託管 & HF 發布',
        chRec: '本機推薦', chInstalled: '本機已裝',
        chBadgeComfy: '畫質最強', chBadgeCloud: '關機前必做', chBadgeDraw: '斷網可用', chBadgeForge: '輕量互動', chBadgeHosted: '免顯卡 / 分享',
        chDragHint: '拖入 ComfyUI 桌面端即出圖', chCloudHint: '現場生成 2 張驗貨圖並打包',
        modAuto: '✦ 自動', modImage: '生圖', modVideo: '影片', mod3d: '3D', modLlm: '大語言', modAudio: '音訊',
        rtComfyDesktop: '本地 ComfyUI 桌面端', rtDrawThings: '本地 Draw Things', rtForge: '本地 WebUI Forge',
        rtInvokeAI: '本地 InvokeAI', rtDiffusionBee: '本地 DiffusionBee', rtCloudComfy: '雲端 ComfyUI',
        rtOllama: '本地 Ollama', rtLMStudio: '本地 LM Studio', rtJan: '本地 Jan AI',
        rtBlender: '本地 Blender 3D', rtPinokio: '本地 Pinokio',
        rtInstalled: '已安裝 · 啟動', rtLocalDesktop: '本地桌面端', rtAppleMetal: '斷網離線',
        rtLocalWebui: '本地 WebUI', rtLocalStudio: '本地工作站', rtZeroSetupMac: '免配置 Mac',
        rtCloudFlagship: '主力畫質', rtOneClickVideo: '一鍵影片', rtComfy3D: '3D 節點',
        rt3DEditor: '建模渲染', rtOneClick3D: '一鍵 3D', rtLocalEngine: '本地引擎',
        rtOfflineChat: '離線桌面', rtUniversalApp: '萬能啟動器', rtComfyAudio: '音訊節點', rtOneClickAudio: '一鍵語音',
        tipComfyDesktop: '官方本地桌面端（macOS Metal / Win CUDA），支援生圖/影片/3D/音訊全節點；已裝可一鍵匯入並啟動。',
        tipDrawThings: 'Apple Silicon 原生 Metal 離線生圖用戶端，支援 SDXL / FLUX Q4 靜音出圖。',
        tipForge: '高效能本地 WebUI Forge，點擊一鍵裝入 models/Lora/ 或開啟專案首頁。',
        tipInvokeAI: '專業畫布式本地生圖工作站，支援 macOS / Win 本地離線運行。',
        tipDiffusionBee: 'macOS 零配置一鍵安裝本地生圖桌面端。',
        tipCloudComfy: '顯存不足或重負載工作流時，一鍵掛載 24G+ 雲端 GPU 全精度秒出。',
        tipComfyVideo: '透過本地 ComfyUI 桌面端載入 Wan 2.1 / LTX-Video 量化節點離線生成影片。',
        tipPinokioVideo: 'Pinokio 一鍵本地安裝執行 Wan2GP / HunyuanVideo 等開源影片模型。',
        tipCloudVideo: '720p/1080p 長影片建議掛載 24G+ 雲端 ComfyUI 滿速渲染。',
        tipComfy3D: '在本地 ComfyUI 桌面端載入 TripoSR / Trellis / Hunyuan3D 節點直出 3D 網格。',
        tipBlender: '原生 3D 建模與渲染軟體，點擊喚起 Blender 並開啟模型目錄匯入 .glb/.obj。',
        tipPinokio3D: 'Pinokio 一鍵本地部署 Hunyuan3D / Trellis 圖形介面。',
        tipOllama: '本地大語言/多模態引擎；點擊自動生成 Modelfile 並複製 ollama create 指令。',
        tipLMStudio: '本地 LLM / VLM 桌面端，支援 GGUF / MLX 離線對話與本地 API。',
        tipJan: '100% 離線開源本地大模型桌面用戶端，支援匯入自訓 GGUF。',
        tipPinokioAll: '全能開源 AI 一鍵本地啟動器（涵蓋圖像、影片、3D、語音與 LLM）。',
        tipComfyAudio: '在本地 ComfyUI 桌面端掛載音訊/語音合成節點工作流。',
        tipPinokioAudio: 'Pinokio 一鍵本地安裝 F5-TTS / Fish Speech / CosyVoice 語音與音樂模型。',
        rtClickInstallMeta: '本機已安裝 · 點擊一鍵裝入/啟動',
        rtClickDownloadMeta: '未偵測到本機安裝 · 點擊前往官網取得 ↗',
        rtClickCloudMeta: '點擊前往雲端控制台 ↗',
        chDescComfy: '自動生成已填好基座、觸發詞與推薦權重的 .json，拖入畫布即出圖。',
        chDescCloud: '趁雲端 GPU 還沒關機，1 行指令現場跑 2 張驗貨圖並順手打包帶走。',
        chDescDraw: '蘋果晶片 Metal 靜音離線出圖，一鍵喚起 Draw Things 並定位模型。',
        chDescForge: '直接裝入 Forge models/Lora/ 目錄，離線快速調權重出圖。',
        chDescHosted: '上傳到 Liblib / Shakker / Civitai 免顯卡線上出圖，或一鍵推送 HF。',
        recHero: '主力質感 · 標準出圖', recProduct: '商業應用 · 產品包裝', recPoster: '強風格鎖定 · 主視覺',
        idea0: '品牌海報', idea1: '產品包裝', idea2: '展陳空間', idea3: '角色視覺',
        diagInstantPrefix: '免重訓：',
      },
      en: {
        tab0: 'Collect & Stop', tab1: '1-Click Render', tab2: 'Prompt Studio', tab3: 'Render Check',
        importTop: 'Import LoRA', openVault: 'Open Vault ↗', deliveryKit: 'Build Delivery Kit',
        c1Title: 'Pick Sweet-Spot Step', c2Title: 'Archive to Local Vault', c3Title: 'Stop Cloud GPU',
        c2Sub: 'Pick your downloaded .safetensors to auto-archive with a ready ComfyUI workflow & README.',
        c3Sub: 'Once your weights are safely saved locally, stop the cloud GPU immediately to avoid extra billing.',
        primaryCkpt: 'Best Step', backupCkpt: 'Anti-Overfit Backup',
        pullSsh: '1-Click SSH Pull', copyCloudCmd: 'Copy Cloud Pack Cmd', copyPath: 'Copy Path',
        importCard: 'Pick .safetensors & Auto-Archive',
        openConsole: 'Open Cloud Console ↗', markStopped: 'Marked Stopped', stoppedDone: '✓ GPU Stopped',
        pendingStop: 'Action Needed', stoppedBadge: 'Stopped',
        exportComfy: 'Export ComfyUI .json', installComfy: 'Install into Local ComfyUI', getComfy: 'Get ComfyUI ↗',
        openModelDir: 'Reveal Folder ↗',
        copyVerifyCmd: 'Copy 30s Cloud Verify & Pack Script', viewScript: 'Preview Script',
        launchDrawThings: 'Launch Draw Things & Reveal LoRA', installForge: 'Install into Local Forge',
        getDrawThings: 'Get Draw Things ↗', copyTriggerParams: 'Copy Trigger & Params',
        copyHfCmd: 'Copy HF Upload Cmd',
        composeBtn: 'AI Compose', composingBtn: 'Writing…',
        ideaPlaceholder: 'Describe any new scene in plain words (e.g. minimalist perfume gift box poster)…',
        copyPrompt: 'Copy Prompt', exportComposedWf: 'Export ComfyUI .json',
        recipeCopy: 'Copy', recipeWf: 'Export JSON',
        uploadDiagImg: 'Upload First Image for AI Check', diagHint: 'Tap a symptom above — 80% of issues fix instantly by exporting updated inference settings with zero retraining.',
        diagAnalyzing: 'Analyzing first render with your base model architecture…',
        vaultTitle: 'My Trained Model Vault',
        vaultEmpty: 'No local .safetensors archived yet. Click "Import LoRA" or "Build Delivery Kit" above to initialize your vault.',
        vaultActivate: 'Use', vaultWf: 'Workflow', vaultOpen: 'Open',
        vaultWeightReady: 'Weights Archived', vaultRecipeOnly: 'Workflow Ready',
        handoffTrain: 'Done Training? 1-Click Delivery & Render →',
        strLight: '0.65 Subtle', strGold: '0.85 Sweet Spot', strLock: '1.00 Strong',
        symWeak: 'Style Too Weak', symOverfit: 'Rigid / Overfit', symArtifacts: 'Artifacts / Noise', symDull: 'Dull / Washed Out',
        chComfy: 'ComfyUI Desktop & Workflow', chCloud: '30s Cloud Pre-Stop Verify',
        chDraw: 'Draw Things Offline', chForge: 'WebUI Forge Local', chHosted: 'Zero-Setup Cloud & HF',
        chRec: 'Best Fit', chInstalled: 'Installed',
        chBadgeComfy: 'Best Quality', chBadgeCloud: 'Pre-Stop', chBadgeDraw: 'Offline', chBadgeForge: 'Local UI', chBadgeHosted: 'No GPU / Share',
        chDragHint: 'Drag .json → ComfyUI Desktop', chCloudHint: 'Render 2 test previews & pack .tar.gz',
        modAuto: '✦ Auto', modImage: 'Image', modVideo: 'Video', mod3d: '3D', modLlm: 'LLM', modAudio: 'Audio',
        rtComfyDesktop: 'Local ComfyUI Desktop', rtDrawThings: 'Local Draw Things', rtForge: 'Local WebUI Forge',
        rtInvokeAI: 'Local InvokeAI', rtDiffusionBee: 'Local DiffusionBee', rtCloudComfy: 'Cloud ComfyUI',
        rtOllama: 'Local Ollama', rtLMStudio: 'Local LM Studio', rtJan: 'Local Jan AI',
        rtBlender: 'Local Blender 3D', rtPinokio: 'Local Pinokio',
        rtInstalled: 'Installed · Open', rtLocalDesktop: 'Desktop App', rtAppleMetal: 'Offline Metal',
        rtLocalWebui: 'Local WebUI', rtLocalStudio: 'Local Studio', rtZeroSetupMac: 'Zero-Setup Mac',
        rtCloudFlagship: 'Best Quality', rtOneClickVideo: '1-Click Video', rtComfy3D: '3D Nodes',
        rt3DEditor: '3D Studio', rtOneClick3D: '1-Click 3D', rtLocalEngine: 'Local Engine',
        rtOfflineChat: 'Offline Chat', rtUniversalApp: 'All-in-One', rtComfyAudio: 'Audio Nodes', rtOneClickAudio: '1-Click TTS',
        tipComfyDesktop: 'Official local Desktop app (macOS Metal / Win CUDA) for Image, Video, 3D & Audio nodes. Click to launch/install or download.',
        tipDrawThings: 'Native Apple Silicon Metal app for silent offline SDXL & FLUX Q4 generation.',
        tipForge: 'Fast local WebUI Forge — click to copy LoRA into models/Lora/ or open homepage.',
        tipInvokeAI: 'Professional canvas-based local image studio for macOS & Windows.',
        tipDiffusionBee: 'Zero-setup macOS local desktop app for instant offline image generation.',
        tipCloudComfy: 'Offload heavy full-precision FLUX or video graphs to a 24GB+ cloud GPU.',
        tipComfyVideo: 'Run Wan 2.1 / LTX-Video quantized nodes locally in ComfyUI Desktop.',
        tipPinokioVideo: '1-click local desktop installer for Wan2GP, HunyuanVideo & open video models.',
        tipCloudVideo: 'Recommended for fast 720p/1080p video rendering on 24GB+ cloud GPUs.',
        tipComfy3D: 'Generate 3D meshes locally with TripoSR / Trellis / Hunyuan3D ComfyUI nodes.',
        tipBlender: 'Native 3D modeling & rendering — click to launch Blender & reveal your exported meshes.',
        tipPinokio3D: '1-click local GUI launcher for Hunyuan3D & Trellis with zero CLI setup.',
        tipOllama: 'Local LLM / VLM engine — auto-generates Modelfile & copies ollama create command.',
        tipLMStudio: 'Polished local desktop app for GGUF & MLX LLMs with built-in OpenAI API server.',
        tipJan: '100% offline open-source desktop chat app supporting custom GGUF weights.',
        tipPinokioAll: 'Universal 1-click local launcher covering Image, Video, 3D, Audio/TTS & LLMs.',
        tipComfyAudio: 'Run local speech synthesis & music nodes right inside ComfyUI Desktop.',
        tipPinokioAudio: '1-click local installer for F5-TTS, Fish Speech, CosyVoice & music models.',
        rtClickInstallMeta: 'Installed locally · Click to install/launch',
        rtClickDownloadMeta: 'Not installed yet · Click to download ↗',
        rtClickCloudMeta: 'Click to open cloud console ↗',
        chDescComfy: 'Exports a pre-wired .json with base model, trigger word & strength — drag into ComfyUI and run.',
        chDescCloud: 'Before stopping your cloud GPU, run 1 command to render 2 verification images & pack the weights.',
        chDescDraw: 'Native Apple Metal offline generation — launch Draw Things & reveal your .safetensors in 1 click.',
        chDescForge: 'Copies .safetensors straight into Forge models/Lora/ for rapid offline rendering.',
        chDescHosted: 'Upload to Liblib / Shakker / Civitai for zero-GPU web renders, or push directly to Hugging Face.',
        recHero: 'Primary · Balanced Render', recProduct: 'Commercial · Packaging', recPoster: 'Strong Lock · Hero Poster',
        idea0: 'Brand Poster', idea1: 'Packaging', idea2: 'Exhibition', idea3: 'Character Art',
        diagInstantPrefix: 'No Retrain: ',
      },
      es: {
        tab0: 'Recoger y Parar', tab1: 'Generar en 1 Clic', tab2: 'Recetas Prompt', tab3: 'Revisión Visual',
        importTop: 'Importar LoRA', openVault: 'Abrir Bóveda ↗', deliveryKit: 'Crear Kit Completo',
        c1Title: 'Elegir Checkpoint Ideal', c2Title: 'Archivar en Local', c3Title: 'Detener GPU Nube',
        c2Sub: 'Elige tu .safetensors descargado para archivarlo con flujo ComfyUI y guía automática.',
        c3Sub: 'Al guardar el peso en tu equipo, detén la GPU en la nube de inmediato para ahorrar saldo.',
        primaryCkpt: 'Paso Óptimo', backupCkpt: 'Respaldo Suave',
        pullSsh: 'Traer por SSH', copyCloudCmd: 'Copiar Comando Nube', copyPath: 'Copiar Ruta',
        importCard: 'Elegir .safetensors y Archivar',
        openConsole: 'Ir a Consola ↗', markStopped: 'Ya la Detuve', stoppedDone: '✓ GPU Detenida',
        pendingStop: 'Pendiente', stoppedBadge: 'Detenida',
        exportComfy: 'Exportar ComfyUI .json', installComfy: 'Instalar en ComfyUI Local', getComfy: 'Obtener ComfyUI ↗',
        openModelDir: 'Abrir Carpeta ↗',
        copyVerifyCmd: 'Copiar Script de Verificación 30s', viewScript: 'Ver Script',
        launchDrawThings: 'Abrir Draw Things y Mostrar LoRA', installForge: 'Instalar en Forge Local',
        getDrawThings: 'Obtener Draw Things ↗', copyTriggerParams: 'Copiar Trigger y Ajustes',
        copyHfCmd: 'Copiar Subida a HF',
        composeBtn: 'Redactar IA', composingBtn: 'Creando…',
        ideaPlaceholder: 'Describe la escena deseada (ej. póster minimalista de empaque de café)…',
        copyPrompt: 'Copiar Prompt', exportComposedWf: 'Exportar ComfyUI .json',
        recipeCopy: 'Copiar', recipeWf: 'JSON',
        uploadDiagImg: 'Subir Primera Imagen', diagHint: 'Elige un síntoma arriba: el 80% se resuelve ajustando parámetros sin reentrenar.',
        diagAnalyzing: 'Analizando la primera imagen según tu arquitectura base…',
        vaultTitle: 'Mi Bóveda de Modelos',
        vaultEmpty: 'Aún no hay .safetensors archivados. Pulsa «Importar LoRA» o «Crear Kit Completo» arriba.',
        vaultActivate: 'Usar', vaultWf: 'Flujo', vaultOpen: 'Abrir',
        vaultWeightReady: 'Peso Archivado', vaultRecipeOnly: 'Flujo Listo',
        handoffTrain: '¿Terminaste? Entregar y Generar →',
        strLight: '0.65 Suave', strGold: '0.85 Óptimo', strLock: '1.00 Fuerte',
        symWeak: 'Estilo Débil', symOverfit: 'Rígido / Sobreajuste', symArtifacts: 'Artefactos / Ruido', symDull: 'Apagado / Gris',
        chComfy: 'ComfyUI Escritorio y Flujo', chCloud: 'Verificar en Nube 30s',
        chDraw: 'Draw Things Local', chForge: 'WebUI Forge Local', chHosted: 'Nube Sin Setup y HF',
        chRec: 'Recomendado', chInstalled: 'Instalado',
        chBadgeComfy: 'Alta Calidad', chBadgeCloud: 'Antes de Parar', chBadgeDraw: 'Sin Conexión', chBadgeForge: 'UI Local', chBadgeHosted: 'Sin GPU / Compartir',
        chDragHint: 'Arrastra el .json a ComfyUI', chCloudHint: 'Genera 2 pruebas y empaqueta .tar.gz',
        modAuto: '✦ Auto', modImage: 'Imagen', modVideo: 'Video', mod3d: '3D', modLlm: 'LLM', modAudio: 'Audio',
        rtComfyDesktop: 'ComfyUI Escritorio Local', rtDrawThings: 'Draw Things Local', rtForge: 'WebUI Forge Local',
        rtInvokeAI: 'InvokeAI Local', rtDiffusionBee: 'DiffusionBee Local', rtCloudComfy: 'ComfyUI en Nube',
        rtOllama: 'Ollama Local', rtLMStudio: 'LM Studio Local', rtJan: 'Jan AI Local',
        rtBlender: 'Blender 3D Local', rtPinokio: 'Pinokio Local',
        rtInstalled: 'Instalado · Abrir', rtLocalDesktop: 'App Escritorio', rtAppleMetal: 'Offline Metal',
        rtLocalWebui: 'WebUI Local', rtLocalStudio: 'Estudio Local', rtZeroSetupMac: 'Mac Directo',
        rtCloudFlagship: 'Máx. Calidad', rtOneClickVideo: 'Video 1 Clic', rtComfy3D: 'Nodos 3D',
        rt3DEditor: 'Editor 3D', rtOneClick3D: '3D en 1 Clic', rtLocalEngine: 'Motor Local',
        rtOfflineChat: 'Chat Offline', rtUniversalApp: 'Todo en Uno', rtComfyAudio: 'Nodos Audio', rtOneClickAudio: 'Voz 1 Clic',
        tipComfyDesktop: 'App oficial de escritorio local (macOS Metal / Win CUDA) para imagen, video, 3D y audio.',
        tipDrawThings: 'App nativa Apple Metal para generar SDXL y FLUX Q4 sin conexión.',
        tipForge: 'WebUI Forge local rápido para copiar tus LoRA a models/Lora/.',
        tipInvokeAI: 'Estudio local de imagen con lienzo profesional para macOS y Windows.',
        tipDiffusionBee: 'App local de escritorio en macOS sin configuración para generar imágenes.',
        tipCloudComfy: 'Ejecuta FLUX completo o video pesado en GPU 24GB+ en la nube.',
        tipComfyVideo: 'Ejecuta nodos Wan 2.1 / LTX-Video cuantizados en ComfyUI Escritorio.',
        tipPinokioVideo: 'Instalador local en 1 clic para Wan2GP, HunyuanVideo y modelos de video.',
        tipCloudVideo: 'Recomendado para renderizar video 720p/1080p rápido en GPU en la nube.',
        tipComfy3D: 'Genera mallas 3D en local con nodos TripoSR / Trellis / Hunyuan3D en ComfyUI.',
        tipBlender: 'Abre Blender y la carpeta de modelos para editar y renderizar .glb/.obj.',
        tipPinokio3D: 'Lanzador local en 1 clic para Hunyuan3D y Trellis sin terminal.',
        tipOllama: 'Motor LLM local: crea Modelfile y copia el comando ollama create automáticamente.',
        tipLMStudio: 'App local de escritorio para modelos LLM/VLM en formato GGUF y MLX.',
        tipJan: 'Cliente de escritorio 100% offline para modelos LLM locales en GGUF.',
        tipPinokioAll: 'Lanzador universal local en 1 clic para imagen, video, 3D, audio y LLM.',
        tipComfyAudio: 'Ejecuta nodos locales de voz y música en ComfyUI Escritorio.',
        tipPinokioAudio: 'Instala en 1 clic F5-TTS, Fish Speech y CosyVoice en local.',
        rtClickInstallMeta: 'Instalado en local · Clic para abrir/instalar',
        rtClickDownloadMeta: 'No detectado · Clic para descargar ↗',
        rtClickCloudMeta: 'Clic para abrir consola en la nube ↗',
        chDescComfy: 'Exporta un .json listo con base, trigger y peso óptimo: arrástralo a ComfyUI y genera.',
        chDescCloud: 'Antes de apagar tu GPU en la nube, ejecuta 1 comando para generar 2 pruebas y empaquetar.',
        chDescDraw: 'Generación offline nativa en Apple Metal: abre Draw Things y muestra tu .safetensors en 1 clic.',
        chDescForge: 'Copia tu .safetensors directo en Forge models/Lora/ para renderizar sin conexión.',
        chDescHosted: 'Súbelo a Liblib / Shakker / Civitai sin GPU local o publícalo directo en Hugging Face.',
        recHero: 'Principal · Equilibrado', recProduct: 'Comercial · Empaque', recPoster: 'Estilo Fuerte · Póster',
        idea0: 'Póster Marca', idea1: 'Empaque', idea2: 'Exposición', idea3: 'Personaje',
        diagInstantPrefix: 'Sin reentrenar: ',
      },
      ja: {
        tab0: '回収・停止', tab1: 'ワンクリック生成', tab2: '専用レシピ', tab3: '初画チェック',
        importTop: '重み取込', openVault: '保管庫を開く ↗', deliveryKit: '納品キット一括作成',
        c1Title: '最適ステップを選択', c2Title: 'ローカル保管庫へ保存', c3Title: 'クラウド GPU を停止',
        c2Sub: '保存した .safetensors を選ぶだけで ComfyUI ワークフローと説明書まで自動整備。',
        c3Sub: '重みを回収したら課金・無料枠消費を防ぐためクラウド GPU をすぐ停止してください。',
        primaryCkpt: '主力ステップ', backupCkpt: '過学習対策予備',
        pullSsh: 'SSH で一括取得', copyCloudCmd: 'クラウド梱包コマンドコピー', copyPath: 'パスコピー',
        importCard: '.safetensors を選んで自動保存',
        openConsole: 'コンソールで停止 ↗', markStopped: '停止完了', stoppedDone: '✓ 停止済み',
        pendingStop: '未停止', stoppedBadge: '停止済',
        exportComfy: 'ComfyUI .json を書き出し', installComfy: '本機 ComfyUI へ自動導入', getComfy: 'ComfyUI 入手 ↗',
        openModelDir: 'フォルダを開く ↗',
        copyVerifyCmd: '30 秒クラウド検証スクリプトをコピー', viewScript: 'スクリプト表示',
        launchDrawThings: 'Draw Things を起動して重みを表示', installForge: '本機 Forge へ導入',
        getDrawThings: 'Draw Things 入手 ↗', copyTriggerParams: 'トリガー語と推奨設定をコピー',
        copyHfCmd: 'HF 公開コマンドをコピー',
        composeBtn: 'AI 作成', composingBtn: '生成中…',
        ideaPlaceholder: '描きたい新シーンを入力（例：ギフトボックスのブランドポスター）…',
        copyPrompt: 'Prompt コピー', exportComposedWf: 'ComfyUI .json 書き出し',
        recipeCopy: 'コピー', recipeWf: 'JSON',
        uploadDiagImg: '初生成画像を AI 診断', diagHint: '上の症状を押すだけで 80% は再学習不要のパラメータ修正 JSON を即書き出しできます。',
        diagAnalyzing: '現在のベースモデルと設定をもとに初画を診断中…',
        vaultTitle: '自作モデル保管庫',
        vaultEmpty: 'まだローカル保管された .safetensors はありません。上の「重み取込」や「納品キット一括作成」から開始できます。',
        vaultActivate: '適用', vaultWf: 'JSON', vaultOpen: '開く',
        vaultWeightReady: '重み保存済', vaultRecipeOnly: 'フロー準備済',
        handoffTrain: '学習完了？ワンクリック納品・生成 →',
        strLight: '0.65 軽め', strGold: '0.85 最適', strLock: '1.00 強め',
        symWeak: '画風が弱い', symOverfit: '硬い・過学習', symArtifacts: '破綻・ノイズ', symDull: 'くすみ・色ズレ',
        chComfy: 'ComfyUI デスクトップ & フロー', chCloud: '停止前 30 秒クラウド検証',
        chDraw: 'Draw Things オフライン', chForge: 'WebUI Forge ローカル', chHosted: 'クラウド運用・HF 公開',
        chRec: '本機推奨', chInstalled: '導入済',
        chBadgeComfy: '最高画質', chBadgeCloud: '停止前推奨', chBadgeDraw: 'オフライン', chBadgeForge: '軽量 UI', chBadgeHosted: 'GPU 不要・共有',
        chDragHint: '.json を ComfyUI デスクトップへドロップ', chCloudHint: '検証画像 2 枚生成＋自動梱包',
        modAuto: '✦ 自動', modImage: '画像', modVideo: '動画', mod3d: '3D', modLlm: 'LLM', modAudio: '音声',
        rtComfyDesktop: 'ローカル ComfyUI デスクトップ', rtDrawThings: 'ローカル Draw Things', rtForge: 'ローカル WebUI Forge',
        rtInvokeAI: 'ローカル InvokeAI', rtDiffusionBee: 'ローカル DiffusionBee', rtCloudComfy: 'クラウド ComfyUI',
        rtOllama: 'ローカル Ollama', rtLMStudio: 'ローカル LM Studio', rtJan: 'ローカル Jan AI',
        rtBlender: 'ローカル Blender 3D', rtPinokio: 'ローカル Pinokio',
        rtInstalled: '導入済 · 起動', rtLocalDesktop: 'デスクトップ版', rtAppleMetal: 'オフライン',
        rtLocalWebui: 'ローカル WebUI', rtLocalStudio: 'ローカルスタジオ', rtZeroSetupMac: 'Mac 簡単版',
        rtCloudFlagship: '最高画質', rtOneClickVideo: '動画一括', rtComfy3D: '3D ノード',
        rt3DEditor: '3D 制作', rtOneClick3D: '3D 一括', rtLocalEngine: 'ローカル基盤',
        rtOfflineChat: 'オフライン対話', rtUniversalApp: '万能ランチャー', rtComfyAudio: '音声ノード', rtOneClickAudio: '音声一括',
        tipComfyDesktop: '公式ローカルデスクトップ版（macOS Metal / Win CUDA）。画像・動画・3D・音声ノードに全対応。',
        tipDrawThings: 'Apple Silicon ネイティブのオフライン画像生成アプリ。',
        tipForge: '高速ローカル WebUI Forge。クリックで models/Lora/ へ配置。',
        tipInvokeAI: '高機能キャンバスを備えたローカル画像生成スタジオ。',
        tipDiffusionBee: '設定不要で macOS ですぐ使えるローカル画像生成デスクトップ版。',
        tipCloudComfy: '高負荷 FLUX や動画生成を 24GB+ クラウド GPU で高速処理。',
        tipComfyVideo: 'ローカル ComfyUI デスクトップで Wan 2.1 / LTX-Video 量子化ノードを実行。',
        tipPinokioVideo: 'Pinokio で Wan2GP / HunyuanVideo をワンクリック導入・ローカル実行。',
        tipCloudVideo: '720p/1080p 動画生成には 24GB+ クラウド GPU を推奨。',
        tipComfy3D: 'ローカル ComfyUI の 3D ノードで TripoSR / Trellis / Hunyuan3D を実行。',
        tipBlender: 'Blender を起動して .glb/.obj モデルフォルダを開きます。',
        tipPinokio3D: 'Pinokio で Hunyuan3D / Trellis のローカル GUI をワンクリック導入。',
        tipOllama: 'ローカル LLM エンジン：Modelfile を自動生成し ollama create コマンドをコピー。',
        tipLMStudio: 'GGUF / MLX 量子化 LLM・VLM を快適に動かせるローカルデスクトップアプリ。',
        tipJan: '完全オフラインのオープンソース LLM デスクトップクライアント。',
        tipPinokioAll: '画像・動画・3D・音声・LLM を網羅する万能ワンクリックローカル導入ツール。',
        tipComfyAudio: 'ローカル ComfyUI デスクトップで音声・音楽生成ノードを実行。',
        tipPinokioAudio: 'Pinokio で F5-TTS / Fish Speech / CosyVoice をワンクリックローカル導入。',
        rtClickInstallMeta: '本機導入済 · クリックで起動／配置',
        rtClickDownloadMeta: '未導入 · クリックで公式ダウンロード ↗',
        rtClickCloudMeta: 'クリックでクラウドコンソールを開く ↗',
        chDescComfy: 'ベース・トリガー語・推奨強度を組み込んだ .json を即出力。ComfyUI に落とすだけで生成。',
        chDescCloud: 'クラウド GPU を止める前に 1 行コマンドで 2 枚の検証画像生成と梱包を一括実行。',
        chDescDraw: 'Apple Metal で静音オフライン生成。ワンクリックで Draw Things を起動し重みを表示。',
        chDescForge: 'Forge の models/Lora/ に自動配置してオフラインで軽快に生成。',
        chDescHosted: 'Liblib / Shakker / Civitai で GPU 不要のオンライン生成、または HF へ一括公開。',
        recHero: '主力 · 標準バランス', recProduct: '商用 · パッケージ応用', recPoster: '強固定 · メインポスター',
        idea0: 'ブランドポスター', idea1: '商品パッケージ', idea2: '展示空間', idea3: 'キャラクター',
        diagInstantPrefix: '再学習不要：',
      },
      ko: {
        tab0: '회수·중지', tab1: '원클릭 생성', tab2: '전용 레시피', tab3: '첫 이미지 진단',
        importTop: '가중치 불러오기', openVault: '보관함 열기 ↗', deliveryKit: '납품 키트 원클릭 생성',
        c1Title: '최적 스텝 선택', c2Title: '로컬 보관함 저장', c3Title: '클라우드 GPU 중지',
        c2Sub: '다운로드한 .safetensors를 선택하면 ComfyUI 워크플로와 설명서까지 자동 정리됩니다.',
        c3Sub: '가중치를 로컬에 저장했다면 과금 방지를 위해 클라우드 GPU를 즉시 중지하세요.',
        primaryCkpt: '주력 스텝', backupCkpt: '과적합 방지 예비',
        pullSsh: 'SSH 원클릭 가져오기', copyCloudCmd: '클라우드 패키징 명령 복사', copyPath: '경로 복사',
        importCard: '.safetensors 선택 후 자동 보관',
        openConsole: '콘솔에서 중지 ↗', markStopped: '중지 완료', stoppedDone: '✓ 중지 완료',
        pendingStop: '중지 필요', stoppedBadge: '중지됨',
        exportComfy: 'ComfyUI .json 내보내기', installComfy: '로컬 ComfyUI 자동 설치', getComfy: 'ComfyUI 받기 ↗',
        openModelDir: '폴더 열기 ↗',
        copyVerifyCmd: '30초 클라우드 검증 스크립트 복사', viewScript: '스크립트 보기',
        launchDrawThings: 'Draw Things 실행 및 파일 열기', installForge: '로컬 Forge에 설치',
        getDrawThings: 'Draw Things 받기 ↗', copyTriggerParams: '트리거·추천 파라미터 복사',
        copyHfCmd: 'HF 업로드 명령 복사',
        composeBtn: 'AI 작성', composingBtn: '작성 중…',
        ideaPlaceholder: '그리고 싶은 새 장면을 편하게 적어주세요 (예: 미니멀 선물 패키지 포스터)…',
        copyPrompt: 'Prompt 복사', exportComposedWf: 'ComfyUI .json 내보내기',
        recipeCopy: '복사', recipeWf: 'JSON',
        uploadDiagImg: '첫 생성 이미지 AI 진단', diagHint: '위 증상을 클릭하면 80%는 재학습 없이 추론 파라미터 수정 JSON으로 즉시 해결됩니다.',
        diagAnalyzing: '현재 베이스 아키텍처 기준으로 첫 이미지를 진단하는 중…',
        vaultTitle: '내 학습 모델 보관함',
        vaultEmpty: '아직 보관된 .safetensors가 없습니다. 위 「가중치 불러오기」 또는 「납품 키트 원클릭 생성」을 눌러 시작하세요.',
        vaultActivate: '적용', vaultWf: 'JSON', vaultOpen: '열기',
        vaultWeightReady: '가중치 보관됨', vaultRecipeOnly: '워크플로 준비됨',
        handoffTrain: '학습 완료? 원클릭 배포·생성 →',
        strLight: '0.65 약하게', strGold: '0.85 최적', strLock: '1.00 강하게',
        symWeak: '화풍이 약함', symOverfit: '경직·과적합', symArtifacts: '깨짐·노이즈', symDull: '탁함·색감 이탈',
        chComfy: 'ComfyUI 데스크톱 & 워크플로', chCloud: '종료 전 30초 클라우드 검증',
        chDraw: 'Draw Things 오프라인', chForge: 'WebUI Forge 로컬', chHosted: '무설치 클라우드 · HF 배포',
        chRec: '기기 추천', chInstalled: '설치됨',
        chBadgeComfy: '최고 화질', chBadgeCloud: '종료 전 권장', chBadgeDraw: '오프라인', chBadgeForge: '가벼운 로컬', chBadgeHosted: 'GPU 불필요·공유',
        chDragHint: '.json을 ComfyUI 데스크톱으로 드래그', chCloudHint: '검증 이미지 2장 생성 및 자동 패키징',
        modAuto: '✦ 자동', modImage: '이미지', modVideo: '비디오', mod3d: '3D', modLlm: 'LLM', modAudio: '오디오',
        rtComfyDesktop: '로컬 ComfyUI 데스크톱', rtDrawThings: '로컬 Draw Things', rtForge: '로컬 WebUI Forge',
        rtInvokeAI: '로컬 InvokeAI', rtDiffusionBee: '로컬 DiffusionBee', rtCloudComfy: '클라우드 ComfyUI',
        rtOllama: '로컬 Ollama', rtLMStudio: '로컬 LM Studio', rtJan: '로컬 Jan AI',
        rtBlender: '로컬 Blender 3D', rtPinokio: '로컬 Pinokio',
        rtInstalled: '설치됨 · 실행', rtLocalDesktop: '로컬 데스크톱', rtAppleMetal: '오프라인',
        rtLocalWebui: '로컬 WebUI', rtLocalStudio: '로컬 스튜디오', rtZeroSetupMac: 'Mac 간편 실행',
        rtCloudFlagship: '최고 화질', rtOneClickVideo: '원클릭 비디오', rtComfy3D: '3D 노드',
        rt3DEditor: '3D 편집·렌더', rtOneClick3D: '원클릭 3D', rtLocalEngine: '로컬 엔진',
        rtOfflineChat: '오프라인 챗', rtUniversalApp: '만능 런처', rtComfyAudio: '오디오 노드', rtOneClickAudio: '원클릭 음성',
        tipComfyDesktop: '공식 로컬 데스크톱 앱(macOS Metal / Win CUDA): 이미지·비디오·3D·오디오 노드를 모두 지원합니다.',
        tipDrawThings: 'Apple Silicon 네이티브 Metal 오프라인 이미지 생성 앱.',
        tipForge: '빠른 로컬 WebUI Forge — 클릭해 models/Lora/로 바로 설치하거나 홈페이지를 엽니다.',
        tipInvokeAI: '프로 캔버스 기반 로컬 이미지 스튜디오.',
        tipDiffusionBee: '별도 설정 없이 바로 쓰는 macOS 로컬 이미지 생성 데스크톱 앱.',
        tipCloudComfy: '고부하 FLUX나 비디오 워크플로를 24GB+ 클라우드 GPU에서 고속 실행.',
        tipComfyVideo: '로컬 ComfyUI 데스크톱에서 Wan 2.1 / LTX-Video 양자화 노드를 실행.',
        tipPinokioVideo: 'Pinokio로 Wan2GP / HunyuanVideo 등 오픈소스 비디오 모델을 원클릭 로컬 실행.',
        tipCloudVideo: '720p/1080p 고화질 비디오는 24GB+ 클라우드 GPU를 권장합니다.',
        tipComfy3D: '로컬 ComfyUI 3D 노드로 TripoSR / Trellis / Hunyuan3D 메시를 바로 생성.',
        tipBlender: 'Blender를 실행하고 모델 폴더를 열어 .glb/.obj 에셋을 바로 불러옵니다.',
        tipPinokio3D: 'Pinokio로 Hunyuan3D / Trellis 로컬 GUI를 원클릭 배포.',
        tipOllama: '로컬 LLM 엔진: Modelfile을 자동 생성하고 ollama create 명령을 복사합니다.',
        tipLMStudio: 'GGUF / MLX 로컬 LLM·VLM을 쾌적하게 돌리는 데스크톱 클라이언트.',
        tipJan: '100% 오프라인 오픈소스 로컬 LLM 데스크톱 앱.',
        tipPinokioAll: '이미지·비디오·3D·음성·LLM을 모두 지원하는 원클릭 로컬 만능 런처.',
        tipComfyAudio: '로컬 ComfyUI 데스크톱에서 음성·음악 생성 노드를 실행.',
        tipPinokioAudio: 'Pinokio로 F5-TTS / Fish Speech / CosyVoice 음성·음악 모델을 원클릭 설치.',
        rtClickInstallMeta: '로컬 설치됨 · 클릭해 바로 실행/적용',
        rtClickDownloadMeta: '미설치 · 클릭해 공식 다운로드 열기 ↗',
        rtClickCloudMeta: '클릭해 클라우드 콘솔 열기 ↗',
        chDescComfy: '베이스·트리거·추천 강도가 미리 채워진 .json을 내보내 ComfyUI에 드래그만 하면 바로 생성.',
        chDescCloud: '클라우드 GPU를 끄기 전 명령 1줄로 검증 이미지 2장 생성과 패키징을 한 번에 처리.',
        chDescDraw: 'Apple Metal 네이티브 오프라인 생성: 원클릭으로 Draw Things 실행 및 가중치 위치 열기.',
        chDescForge: 'Forge models/Lora/ 폴더에 자동 복사해 오프라인에서 바로 가중치 조절 및 생성.',
        chDescHosted: 'Liblib / Shakker / Civitai에 올려 GPU 없이 웹 생성하거나 Hugging Face로 바로 배포.',
        recHero: '주력 · 표준 밸런스', recProduct: '상업 · 패키지 응용', recPoster: '강한 고정 · 메인 포스터',
        idea0: '브랜드 포스터', idea1: '제품 패키지', idea2: '전시 공간', idea3: '캐릭터 아트',
        diagInstantPrefix: '재학습 불필요: ',
      },
    };

    const ptt = key => {
      const lang = I18N ? I18N.getLang() : 'zh-CN';
      return (PT_T[lang] && PT_T[lang][key]) || PT_T['zh-CN'][key] || key;
    };

    const downloadTextFile = (filename, content, mime = 'application/json;charset=utf-8') => {
      try {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      } catch (_) {}
    };

    const copyText = async (txt, toastTitle, toastMsg = '') => {
      try {
        await navigator.clipboard?.writeText(String(txt || ''));
        pushToast(toastTitle, toastMsg || String(txt || '').slice(0, 72), 'ok');
      } catch (_) {
        pushToast(toastTitle, String(txt || '').slice(0, 90), 'info');
      }
    };

    const openExternalSafe = async url => {
      if (!url) return;
      if (state.offlineMode) {
        window.open(url, '_blank', 'noopener');
        return;
      }
      try {
        const res = await api('/api/posttrain/open-url', { url });
        if (!res.opened) window.open(url, '_blank', 'noopener');
      } catch (_) {
        window.open(url, '_blank', 'noopener');
      }
    };

    const buildOfflinePlan = () => {
      const dsName = (state.ctx.dataset_name || 'custom_design').replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]+/g, '_') || 'custom_design';
      const slug = `${dsName}_v1`;
      const arch = state.ctx.base_model_arch || (String(state.ctx.base_model || '').includes('flux') ? 'flux' : 'sdxl');
      const isFlux = arch === 'flux';
      const trigger = state.ctx.trigger_word || 'trgr_custom';
      const goal = state.ctx.goal || dsName.replace(/_/g, ' ');
      const total = Math.max(300, Number(state.ctx.total_steps) || 1800);
      const cur = Number(state.ctx.current_step) || 0;
      const sweet = cur >= 300 ? cur : Math.max(300, Math.round((total * 0.67) / 300) * 300);
      const backup = sweet >= 600 ? sweet - 300 : sweet;
      const plat = state.platforms[state.ctx.platform] || { name: 'ModelScope', login_url: 'https://www.modelscope.cn/my/mynotebook', workspace_root: '/mnt/workspace/lora_work' };
      const ws = state.ctx.workspace_root || plat.workspace_root || '/mnt/workspace/lora_work';
      const pf = `${slug}_${String(sweet).padStart(9, '0')}.safetensors`;
      const bf = `${slug}_${String(backup).padStart(9, '0')}.safetensors`;
      const profile = isFlux
        ? { arch: 'flux', arch_label: 'FLUX', sampler: 'euler', scheduler: 'simple', steps: 24, cfg: 3.5, width: 1024, height: 1024, lora_strength: 0.85, negative_prompt: '' }
        : { arch, arch_label: state.ctx.base_model_arch_label || 'SDXL', sampler: 'dpmpp_2m', scheduler: 'karras', steps: 28, cfg: 6.5, width: 1024, height: 1024, lora_strength: 0.85, negative_prompt: 'lowres, watermark, blurry' };
      const recipes = [
        { id: 'hero', title: '主力质感 · 标准出图', tag: `权重 ${ptState.strength}`, strength: ptState.strength, prompt: `${trigger}, high-craft studio visual in the style of ${goal}, clean balanced composition, crisp natural lighting`, negative: profile.negative_prompt },
        { id: 'product', title: '商业应用 · 产品与包装', tag: `权重 ${Math.max(0.55, +(ptState.strength - 0.1).toFixed(2))}`, strength: Math.max(0.55, +(ptState.strength - 0.1).toFixed(2)), prompt: `${trigger}, minimalist product packaging inspired by ${goal}, refined softbox lighting, subtle reflections`, negative: profile.negative_prompt },
        { id: 'poster', title: '强风格锁定 · 主视觉海报', tag: `权重 ${Math.min(1.05, +(ptState.strength + 0.1).toFixed(2))}`, strength: Math.min(1.05, +(ptState.strength + 0.1).toFixed(2)), prompt: `${trigger}, museum-grade exhibition poster showcasing ${goal}, crisp geometry, tactile grain`, negative: profile.negative_prompt },
      ];
      return {
        ok: true,
        model_slug: slug,
        lora_filename: pf,
        base_model_repo: state.ctx.base_model_repo || 'stabilityai/stable-diffusion-xl-base-1.0',
        base_model_name: state.ctx.base_model_name || 'SDXL 1.0 Base',
        base_model_arch: profile.arch,
        base_model_arch_label: profile.arch_label,
        trigger_word: trigger,
        goal,
        platform: state.ctx.platform,
        platform_name: plat.name || state.ctx.platform,
        platform_console_url: plat.login_url || '',
        vault_dir: '~/Documents/LoomTrain_Models',
        vault_display: '~/Documents/LoomTrain_Models',
        sweet_checkpoint: {
          step: sweet, filename: pf, remote_path: `${ws}/output/${slug}/${pf}`,
          backup_step: backup, backup_filename: bf, backup_remote_path: `${ws}/output/${slug}/${bf}`,
        },
        profile,
        recipes,
        channels: [
          { id: 'comfyui', title: ptt('chComfy'), badge: ptt('chRec'), recommended: true, installed: false, summary: '' },
          { id: 'cloud_verify', title: ptt('chCloud'), badge: '30s', recommended: false, installed: true, summary: '' },
          { id: 'local_app', title: ptt('chDraw'), badge: 'Offline', recommended: false, installed: false, app_kind: 'draw_things', summary: '' },
          { id: 'hosted', title: ptt('chHosted'), badge: 'Cloud', recommended: false, installed: true, summary: '' },
        ],
        local_apps: ptState.localApps,
        commands: {
          cloud_preview: `ls -lh ${ws}/output/${slug}/*.safetensors`,
          pull_or_list: `ls -lh ${ws}/output/${slug}/*.safetensors`,
          hf_upload: `huggingface-cli upload YOUR_NAME/${slug} ~/Documents/LoomTrain_Models/${slug} --repo-type model`,
        },
        vault_models: ptState.vaultModels,
      };
    };

    const getActiveLoraMeta = () => {
      const plan = ptState.plan || buildOfflinePlan();
      const ck = plan.sweet_checkpoint || {};
      const activeFn = ptState.activeVaultModel?.filename
        || (ptState.selectedCkpt === 'backup' ? ck.backup_filename : ck.filename)
        || plan.lora_filename;
      const activeSlug = ptState.activeVaultModel?.id || plan.model_slug;
      const activeLoraPath = ptState.activeVaultModel?.lora_path || '';
      const activeWfPath = ptState.activeVaultModel?.workflow_path || '';
      const activeRemote = ptState.selectedCkpt === 'backup' ? ck.backup_remote_path : ck.remote_path;
      return { plan, activeFn, activeSlug, activeLoraPath, activeWfPath, activeRemote };
    };

    const exportComfyWorkflow = async (overrideOpts = {}) => {
      const { plan, activeFn, activeSlug } = getActiveLoraMeta();
      const payload = {
        model_slug: activeSlug,
        lora_filename: activeFn,
        ctx: { ...state.ctx, trigger_word: plan.trigger_word, goal: plan.goal },
        strength: overrideOpts.strength ?? ptState.strength,
        prompt: overrideOpts.prompt ?? ptState.customPrompt?.prompt ?? null,
        steps: overrideOpts.steps ?? plan.profile?.steps,
        cfg: overrideOpts.cfg ?? plan.profile?.cfg,
        sampler: overrideOpts.sampler ?? plan.profile?.sampler,
        reveal: !!overrideOpts.reveal,
      };
      try {
        if (state.offlineMode) {
          const fallbackWf = JSON.stringify({ generated_by: 'LoomTrain', lora: activeFn, trigger: plan.trigger_word, strength: payload.strength, prompt: payload.prompt || plan.recipes?.[0]?.prompt || '' }, null, 2);
          downloadTextFile(`${activeSlug}_comfyui_workflow.json`, fallbackWf);
          pushToast('已导出 ComfyUI 工作流', `${activeSlug}_comfyui_workflow.json`, 'ok');
          return;
        }
        const res = await api('/api/posttrain/comfyui-workflow', payload);
        if (Array.isArray(res.vault_models)) ptState.vaultModels = res.vault_models;
        downloadTextFile(res.filename || `${activeSlug}_comfyui_workflow.json`, res.workflow_json || '{}');
        renderVaultList();
        FX?.triggerDistortionWave($('#posttrain-launchpad'), 'ocean', 'subtle');
        pushToast('ComfyUI 工作流已生成并下载', `${res.folder_display}/comfyui_workflow.json`, 'ok');
      } catch (err) {
        pushToast('导出工作流失败', err.message, 'err');
      }
    };

    const setActivePtTab = (tabId, animate = true) => {
      ptState.activeTab = tabId;
      $$('#pt-steps-nav .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.ptTab === tabId));
      const activeBtn = $(`#pt-steps-nav .seg-btn[data-pt-tab="${tabId}"]`);
      if (activeBtn) moveSegCapsule('#pt-steps-nav', '#pt-steps-capsule', activeBtn, animate);
      $$('#posttrain-launchpad .pt-panel').forEach(p => {
        const show = p.dataset.ptPanel === tabId;
        p.hidden = !show;
        p.classList.toggle('active', show);
      });
      requestAnimationFrame(() => LG?.refreshSubtree($('#posttrain-launchpad')));
    };

    const renderDeployActionBar = () => {
      const bar = $('#pt-deploy-action-bar');
      if (!bar) return;
      const { plan, activeFn, activeLoraPath, activeWfPath } = getActiveLoraMeta();
      const ch = ptState.selectedChannel || 'comfyui';
      const apps = plan.local_apps || ptState.localApps;

      if (ch === 'comfyui') {
        const hasComfy = !!(apps.comfyui && apps.comfyui.installed);
        bar.innerHTML = `
          <div class="pt-action-row">
            <span class="pt-action-summary">${escapeHtml(plan.base_model_arch_label)} · <code class="md-code">${escapeHtml(activeFn)}</code> · ${hasComfy ? escapeHtml(apps.comfyui.loras_display || 'ComfyUI Ready') : escapeHtml(ptt('chDragHint'))}</span>
            <div class="pt-action-btns">
              <button type="button" class="btn primary sm" id="btn-pt-export-comfy">${escapeHtml(ptt('exportComfy'))}</button>
              <button type="button" class="btn secondary sm" id="btn-pt-install-comfy">${escapeHtml(hasComfy ? ptt('installComfy') : ptt('getComfy'))}</button>
              <button type="button" class="btn ghost sm" id="btn-pt-open-dir-2">${escapeHtml(ptt('openModelDir'))}</button>
            </div>
          </div>
        `;
        $('#btn-pt-export-comfy', bar)?.addEventListener('click', () => exportComfyWorkflow({ reveal: false }));
        $('#btn-pt-install-comfy', bar)?.addEventListener('click', async () => {
          if (!hasComfy) { openExternalSafe('https://www.comfy.org/'); return; }
          try {
            const res = await api('/api/posttrain/install-to-app', { app_id: 'comfyui', lora_path: activeLoraPath, workflow_path: activeWfPath });
            pushToast('已装入 ComfyUI', res.message || '', 'ok');
          } catch (err) {
            pushToast('装入提示', err.message, 'info');
          }
        });
        $('#btn-pt-open-dir-2', bar)?.addEventListener('click', () => revealVaultPath(ptState.activeVaultModel?.folder_path || ''));
      } else if (ch === 'cloud_verify') {
        const cmd = plan.commands?.cloud_preview || '';
        const platLabel = I18N ? I18N.translateText(String(plan.platform_name || '').split('（')[0]) : String(plan.platform_name || '').split('（')[0];
        bar.innerHTML = `
          <div class="pt-action-row">
            <span class="pt-action-summary">${escapeHtml(platLabel)} · ${escapeHtml(ptt('chCloudHint'))}</span>
            <div class="pt-action-btns">
              <button type="button" class="btn primary sm" id="btn-pt-copy-verify">${escapeHtml(ptt('copyVerifyCmd'))}</button>
              <button type="button" class="btn secondary sm" id="btn-pt-open-cloud-2">${escapeHtml(ptt('openConsole'))}</button>
            </div>
          </div>
          <details class="quiet-note">
            <summary>${escapeHtml(ptt('viewScript'))}</summary>
            <pre class="cmd-code">${escapeHtml(cmd)}</pre>
          </details>
        `;
        $('#btn-pt-copy-verify', bar)?.addEventListener('click', () => copyText(cmd, ptt('copyVerifyCmd')));
        $('#btn-pt-open-cloud-2', bar)?.addEventListener('click', () => openExternalSafe(plan.platform_console_url || 'https://www.modelscope.cn/my/mynotebook'));
      } else if (ch === 'local_app') {
        const isApple = !!(state.machine && (state.machine.is_apple_silicon || String(state.machine.profile_id || '').startsWith('apple')));
        const appKind = isApple ? 'draw_things' : 'forge';
        const installed = !!(apps[appKind] && apps[appKind].installed);
        const primaryTxt = isApple
          ? (installed ? ptt('launchDrawThings') : ptt('getDrawThings'))
          : (installed ? ptt('installForge') : ptt('openModelDir'));
        const paramLine = `Trigger: ${plan.trigger_word} | Base: ${plan.base_model_name} | LoRA Strength: ${ptState.strength} | CFG: ${plan.profile.cfg} | Steps: ${plan.profile.steps}`;
        bar.innerHTML = `
          <div class="pt-action-row">
            <span class="pt-action-summary mono-text">${escapeHtml(paramLine)}</span>
            <div class="pt-action-btns">
              <button type="button" class="btn primary sm" id="btn-pt-launch-local">${escapeHtml(primaryTxt)}</button>
              <button type="button" class="btn secondary sm" id="btn-pt-copy-params">${escapeHtml(ptt('copyTriggerParams'))}</button>
            </div>
          </div>
        `;
        $('#btn-pt-launch-local', bar)?.addEventListener('click', async () => {
          if (isApple && !installed) { openExternalSafe('https://drawthings.ai/'); return; }
          if (!isApple && !installed) { revealVaultPath(ptState.activeVaultModel?.folder_path || ''); return; }
          try {
            const res = await api('/api/posttrain/install-to-app', { app_id: appKind, lora_path: activeLoraPath, workflow_path: activeWfPath });
            pushToast('已就绪', res.message || '', 'ok');
          } catch (err) {
            pushToast('启动提示', err.message, 'info');
          }
        });
        $('#btn-pt-copy-params', bar)?.addEventListener('click', () => copyText(paramLine, ptt('copyTriggerParams')));
      } else {
        const hfCmd = plan.commands?.hf_upload || '';
        bar.innerHTML = `
          <div class="pt-action-row">
            <span class="pt-action-summary">${escapeHtml(plan.base_model_repo || 'LoRA')} · <code class="md-code">${escapeHtml(plan.trigger_word)}</code></span>
            <div class="pt-action-btns">
              <button type="button" class="btn secondary sm" data-portal="https://www.liblib.art/">Liblib ↗</button>
              <button type="button" class="btn secondary sm" data-portal="https://www.shakker.ai/">Shakker ↗</button>
              <button type="button" class="btn secondary sm" data-portal="https://civitai.com/">Civitai ↗</button>
              <button type="button" class="btn secondary sm" data-portal="https://huggingface.co/new">Hugging Face ↗</button>
              <button type="button" class="btn primary sm" id="btn-pt-copy-hf">${escapeHtml(ptt('copyHfCmd'))}</button>
            </div>
          </div>
        `;
        $$('[data-portal]', bar).forEach(b => b.addEventListener('click', () => openExternalSafe(b.dataset.portal)));
        $('#btn-pt-copy-hf', bar)?.addEventListener('click', () => copyText(hfCmd, ptt('copyHfCmd')));
      }
      requestAnimationFrame(() => LG?.refreshSubtree(bar));
    };

    const detectClientModality = () => {
      const blob = [
        state.ctx.base_model_arch, state.ctx.base_model_repo, state.ctx.base_model_name,
        state.ctx.goal, state.ctx.dataset_name, ptState.activeVaultModel?.base_model_arch,
      ].join(' ').toLowerCase();
      if (/wan2|wan-|hunyuanvideo|cogvideo|ltx-video|mochi|video|视频/.test(blob)) return 'video';
      if (/triposr|trellis|hunyuan3d|instantmesh|shap-e|\b3d\b|mesh/.test(blob)) return '3d';
      if (/fish-speech|f5-tts|cosyvoice|whisper|musicgen|audioldm|bark|rvc|audio|tts|语音|音频/.test(blob)) return 'audio';
      if (!/qwen[-_]image/.test(blob) && /llama|qwen2|qwen3|deepseek|gemma|mistral|phi-|smollm|minicpm|gguf|\bllm\b|\bvlm\b|大语言/.test(blob)) return 'llm';
      return 'image';
    };

    const buildFallbackRuntimesMatrix = () => {
      const isApple = !!(state.machine && (state.machine.is_apple_silicon || String(state.machine.profile_id || '').startsWith('apple')));
      const mk = (id, title_key, tag_key, tip_key, download_url, is_cloud = false) => {
        const installed = !!(ptState.localApps && ptState.localApps[id] && ptState.localApps[id].installed);
        return {
          id, title_key, installed,
          tag_key: installed ? 'rtInstalled' : tag_key,
          tag_kind: installed ? 'ok' : (id === 'comfyui' || id === 'cloud_comfyui' || id === 'ollama' || id === 'lmstudio' ? 'accent' : 'ok'),
          tip_key, download_url, is_cloud,
        };
      };
      return {
        image: [
          mk('comfyui', 'rtComfyDesktop', 'rtLocalDesktop', 'tipComfyDesktop', 'https://www.comfy.org/download'),
          isApple ? mk('draw_things', 'rtDrawThings', 'rtAppleMetal', 'tipDrawThings', 'https://drawthings.ai/') : mk('forge', 'rtForge', 'rtLocalWebui', 'tipForge', 'https://github.com/lllyasviel/stable-diffusion-webui-forge'),
          isApple ? mk('diffusionbee', 'rtDiffusionBee', 'rtZeroSetupMac', 'tipDiffusionBee', 'https://diffusionbee.com/') : mk('invokeai', 'rtInvokeAI', 'rtLocalStudio', 'tipInvokeAI', 'https://www.invoke.ai/downloads'),
          mk('cloud_comfyui', 'rtCloudComfy', 'rtCloudFlagship', 'tipCloudComfy', 'https://www.modelscope.cn/my/mynotebook', true),
        ],
        video: [
          mk('comfyui', 'rtComfyDesktop', 'rtLocalDesktop', 'tipComfyVideo', 'https://www.comfy.org/download'),
          mk('pinokio', 'rtPinokio', 'rtOneClickVideo', 'tipPinokioVideo', 'https://pinokio.computer/'),
          isApple ? mk('draw_things', 'rtDrawThings', 'rtAppleMetal', 'tipDrawThings', 'https://drawthings.ai/') : mk('forge', 'rtForge', 'rtLocalWebui', 'tipForge', 'https://github.com/lllyasviel/stable-diffusion-webui-forge'),
          mk('cloud_comfyui', 'rtCloudComfy', 'rtCloudFlagship', 'tipCloudVideo', 'https://www.modelscope.cn/my/mynotebook', true),
        ],
        '3d': [
          mk('comfyui', 'rtComfyDesktop', 'rtComfy3D', 'tipComfy3D', 'https://www.comfy.org/download'),
          mk('blender', 'rtBlender', 'rt3DEditor', 'tipBlender', 'https://www.blender.org/download/'),
          mk('pinokio', 'rtPinokio', 'rtOneClick3D', 'tipPinokio3D', 'https://pinokio.computer/'),
          mk('cloud_comfyui', 'rtCloudComfy', 'rtCloudFlagship', 'tipCloudComfy', 'https://www.modelscope.cn/my/mynotebook', true),
        ],
        llm: [
          mk('ollama', 'rtOllama', 'rtLocalEngine', 'tipOllama', 'https://ollama.com/download'),
          mk('lmstudio', 'rtLMStudio', 'rtLocalDesktop', 'tipLMStudio', 'https://lmstudio.ai/'),
          mk('jan', 'rtJan', 'rtOfflineChat', 'tipJan', 'https://jan.ai/'),
          mk('pinokio', 'rtPinokio', 'rtUniversalApp', 'tipPinokioAll', 'https://pinokio.computer/'),
        ],
        audio: [
          mk('comfyui', 'rtComfyDesktop', 'rtComfyAudio', 'tipComfyAudio', 'https://www.comfy.org/download'),
          mk('pinokio', 'rtPinokio', 'rtOneClickAudio', 'tipPinokioAudio', 'https://pinokio.computer/'),
          mk('lmstudio', 'rtLMStudio', 'rtLocalDesktop', 'tipLMStudio', 'https://lmstudio.ai/'),
          mk('cloud_comfyui', 'rtCloudComfy', 'rtCloudFlagship', 'tipCloudComfy', 'https://www.modelscope.cn/my/mynotebook', true),
        ],
      };
    };

    const renderLocalRuntimeCards = () => {
      const wrap = $('#deploy-cards');
      if (!wrap) return;
      const detected = ptState.plan?.detected_modality || detectClientModality();
      ptState.detectedModality = detected;
      const effectiveMod = ptState.modalityFilter === 'auto' ? detected : ptState.modalityFilter;

      // 更新顶部模态筛选芯片文案
      const modLabels = { image: ptt('modImage'), video: ptt('modVideo'), '3d': ptt('mod3d'), llm: ptt('modLlm'), audio: ptt('modAudio') };
      $$('#pt-modality-rail .pt-mod-pill').forEach(btn => {
        const m = btn.dataset.mod;
        btn.classList.toggle('active', m === ptState.modalityFilter);
        if (m === 'auto') btn.textContent = `${ptt('modAuto')} · ${modLabels[detected] || ptt('modImage')}`;
        else if (modLabels[m]) btn.textContent = modLabels[m];
      });

      const matrix = ptState.runtimesByModality || ptState.plan?.runtimes_by_modality || buildFallbackRuntimesMatrix();
      const cards = matrix[effectiveMod] || matrix.image || [];
      wrap.innerHTML = cards.map(r => {
        const title = ptt(r.title_key);
        const tag = ptt(r.tag_key);
        const tip = ptt(r.tip_key);
        const meta = r.is_cloud ? ptt('rtClickCloudMeta') : (r.installed ? ptt('rtClickInstallMeta') : ptt('rtClickDownloadMeta'));
        const kind = r.tag_kind === 'ok' ? 'ok' : 'accent';
        return `
          <button type="button" class="deploy-mini${r.installed ? ' is-installed' : ''}" data-rt-id="${escapeHtml(r.id)}"
            data-tip-title="${escapeHtml(title)}"
            data-tip="${escapeHtml(tip)}"
            data-tip-meta="${escapeHtml(meta)}">
            <span class="deploy-mini-left">
              <span class="deploy-mini-dot" aria-hidden="true"></span>
              <strong>${escapeHtml(title)}</strong>
            </span>
            <span class="tag ${kind}">${escapeHtml(tag)}</span>
          </button>
        `;
      }).join('');

      $$('.deploy-mini[data-rt-id]', wrap).forEach(btn => {
        btn.addEventListener('click', async () => {
          const rid = btn.dataset.rtId;
          const r = cards.find(x => x.id === rid);
          if (!r) return;
          const { plan, activeSlug, activeLoraPath, activeWfPath } = getActiveLoraMeta();
          if (r.is_cloud) {
            openExternalSafe(plan.platform_console_url || r.download_url || 'https://www.modelscope.cn/my/mynotebook');
            return;
          }
          if (!r.installed || state.offlineMode) {
            if (r.download_url) openExternalSafe(r.download_url);
            pushToast(ptt(r.title_key), ptt('rtClickDownloadMeta'), 'info');
            return;
          }
          try {
            const res = await api('/api/posttrain/install-to-app', {
              app_id: r.id,
              lora_path: activeLoraPath,
              workflow_path: activeWfPath,
              model_slug: activeSlug,
            });
            if (res.action === 'open_download' && res.download_url) {
              openExternalSafe(res.download_url);
            }
            if (res.command) {
              navigator.clipboard?.writeText(res.command).catch(() => {});
            }
            FX?.triggerDistortionWave(btn, 'green', 'subtle');
            pushToast(ptt(r.title_key), res.message || '', 'ok');
          } catch (err) {
            pushToast(ptt(r.title_key), err.message, 'info');
          }
        });
      });

      requestAnimationFrame(() => LG?.refreshSubtree(wrap));
    };
    renderLocalRuntimeCardsGlobal = renderLocalRuntimeCards;

    const renderVaultList = () => {
      const wrap = $('#vault-models-list');
      if (!wrap) return;
      const items = ptState.vaultModels || [];
      if (!items.length) {
        wrap.innerHTML = `<p class="hint-text">${escapeHtml(ptt('vaultEmpty'))}</p>`;
        return;
      }
      wrap.innerHTML = items.map(m => {
        const badge = m.has_weights ? `${m.size_mb} MB · ${ptt('vaultWeightReady')}` : ptt('vaultRecipeOnly');
        const trig = m.trigger_word ? ` · ${m.trigger_word}` : '';
        return `
          <div class="export-row" data-vault-id="${escapeHtml(m.id)}">
            <div>
              <strong>${escapeHtml(m.name)}</strong>
              <span>${escapeHtml(m.base_model_arch_label || 'LoRA')}${escapeHtml(trig)} · ${escapeHtml(badge)}</span>
            </div>
            <div class="vault-row-actions">
              <button type="button" class="btn ghost sm" data-vact="use" data-vid="${escapeHtml(m.id)}">${escapeHtml(ptt('vaultActivate'))}</button>
              <button type="button" class="btn ghost sm" data-vact="wf" data-vid="${escapeHtml(m.id)}">${escapeHtml(ptt('vaultWf'))}</button>
              <button type="button" class="btn ghost sm" data-vact="open" data-vid="${escapeHtml(m.id)}">${escapeHtml(ptt('vaultOpen'))}</button>
            </div>
          </div>
        `;
      }).join('');

      $$('[data-vact]', wrap).forEach(b => {
        b.addEventListener('click', () => {
          const m = items.find(x => x.id === b.dataset.vid);
          if (!m) return;
          if (b.dataset.vact === 'use') {
            ptState.activeVaultModel = m;
            if (m.trigger_word) state.ctx.trigger_word = m.trigger_word;
            if (m.base_model_repo) state.ctx.base_model_repo = m.base_model_repo;
            if (m.base_model_name) state.ctx.base_model_name = m.base_model_name;
            if (m.base_model_arch) state.ctx.base_model_arch = m.base_model_arch;
            if (m.base_model_arch_label) state.ctx.base_model_arch_label = m.base_model_arch_label;
            if (m.goal) state.ctx.goal = m.goal;
            if (m.lora_strength) ptState.strength = Number(m.lora_strength) || 0.85;
            refreshPostTrainPlan();
            pushToast('已切换交付模型', m.name, 'ok');
          } else if (b.dataset.vact === 'wf') {
            ptState.activeVaultModel = m;
            exportComfyWorkflow();
          } else if (b.dataset.vact === 'open') {
            revealVaultPath(m.folder_path);
          }
        });
      });
      requestAnimationFrame(() => LG?.refreshSubtree(wrap));
    };

    const revealVaultPath = async (targetPath = '') => {
      if (state.offlineMode) {
        copyText(targetPath || ptState.vaultDisplay, '模型库路径已复制');
        return;
      }
      try {
        await api('/api/posttrain/reveal', { path: targetPath || '' });
      } catch (err) {
        pushToast('打开目录失败', err.message, 'err');
      }
    };

    const renderAll = () => {
      const plan = ptState.plan || buildOfflinePlan();
      const { activeFn, activeSlug } = getActiveLoraMeta();

      // 静态多语言标签刷新
      const tabKeys = ['tab0', 'tab1', 'tab2', 'tab3'];
      $$('#pt-steps-nav .pt-tab-txt').forEach((el, i) => { if (tabKeys[i]) el.textContent = ptt(tabKeys[i]); });
      const setTxt = (id, key) => { const el = $(id); if (el) el.textContent = ptt(key); };
      setTxt('#btn-pt-import-top-label', 'importTop');
      setTxt('#btn-pt-reveal-vault-label', 'openVault');
      setTxt('#btn-pt-delivery-kit-label', 'deliveryKit');
      setTxt('#pt-c1-title', 'c1Title');
      setTxt('#pt-c2-title', 'c2Title');
      setTxt('#pt-c3-title', 'c3Title');
      setTxt('#pt-c2-sub', 'c2Sub');
      setTxt('#pt-c3-sub', 'c3Sub');
      setTxt('#btn-pt-copy-remote', 'copyPath');
      setTxt('#btn-pt-import-card-label', 'importCard');
      setTxt('#btn-pt-open-console-label', 'openConsole');
      setTxt('#btn-pt-compose-label', 'composeBtn');
      setTxt('#btn-pt-copy-composed', 'copyPrompt');
      setTxt('#btn-pt-export-composed-wf', 'exportComposedWf');
      setTxt('#btn-pt-diag-upload-label', 'uploadDiagImg');
      setTxt('#vault-title', 'vaultTitle');
      setTxt('#btn-train-to-posttrain-label', 'handoffTrain');
      const ideaInp = $('#pt-idea-input');
      if (ideaInp) ideaInp.placeholder = ptt('ideaPlaceholder');
      const diagHintEl = $('#pt-diag-hint-text');
      if (diagHintEl && !ptState.diagResult) diagHintEl.textContent = ptt('diagHint');

      // 强度按钮文案
      const strBtns = $$('#pt-strength-group .dock-pill');
      ['strLight', 'strGold', 'strLock'].forEach((k, idx) => {
        if (strBtns[idx]) {
          strBtns[idx].textContent = ptt(k);
          strBtns[idx].classList.toggle('active', Math.abs(Number(strBtns[idx].dataset.strength) - ptState.strength) < 0.03);
        }
      });
      // 症状按钮文案
      const symMap = { weak: 'symWeak', overfit: 'symOverfit', artifacts: 'symArtifacts', dull: 'symDull' };
      $$('#pt-symptom-pills .dock-pill').forEach(b => {
        if (symMap[b.dataset.symptom]) b.textContent = ptt(symMap[b.dataset.symptom]);
        b.classList.toggle('active', b.dataset.symptom === ptState.diagSymptom);
      });

      // 快速灵感芯片多语言
      const ideaChips = $$('#pt-idea-chips .preset-chip');
      ['idea0', 'idea1', 'idea2', 'idea3'].forEach((k, idx) => {
        if (ideaChips[idx]) ideaChips[idx].textContent = ptt(k);
      });

      // Header context pill
      const ctxLbl = $('#pt-context-label');
      if (ctxLbl) ctxLbl.textContent = `${activeSlug} · ${plan.base_model_arch_label} · ${plan.trigger_word}`;

      // Step 01: Checkpoints & Stop GPU
      const ck = plan.sweet_checkpoint || {};
      const isBackup = ptState.selectedCkpt === 'backup';
      const stepTag = $('#pt-ckpt-step-tag');
      if (stepTag) stepTag.textContent = `Step ${isBackup ? ck.backup_step : ck.step}`;
      const pBtn = $('#pt-ckpt-primary');
      const bBtn = $('#pt-ckpt-backup');
      if (pBtn) {
        pBtn.textContent = `${ptt('primaryCkpt')} · ${ck.step}`;
        pBtn.classList.toggle('active', !isBackup);
      }
      if (bBtn) {
        bBtn.textContent = `${ptt('backupCkpt')} · ${ck.backup_step}`;
        bBtn.classList.toggle('active', isBackup);
      }
      const hasSsh = plan.platform === 'custom_ssh' && ($('#ssh-target')?.value || '').trim();
      const pullLbl = $('#btn-pt-pull-primary-label');
      if (pullLbl) pullLbl.textContent = hasSsh ? ptt('pullSsh') : ptt('copyCloudCmd');

      const vaultTag = $('#pt-vault-path-tag');
      if (vaultTag) vaultTag.textContent = plan.vault_display || ptState.vaultDisplay;

      const stopBadge = $('#pt-stop-badge');
      const stopBtn = $('#btn-pt-stop-checked');
      const stopLbl = $('#btn-pt-stop-checked-label');
      if (stopBadge) {
        stopBadge.textContent = ptState.cloudStopped ? ptt('stoppedBadge') : ptt('pendingStop');
        stopBadge.className = `tag ${ptState.cloudStopped ? 'ok' : 'warn'}`;
      }
      if (stopBtn) stopBtn.setAttribute('aria-pressed', String(ptState.cloudStopped));
      if (stopLbl) stopLbl.textContent = ptState.cloudStopped ? ptt('stoppedDone') : ptt('markStopped');

      // Step 02: Channels
      const chGrid = $('#pt-channel-grid');
      if (chGrid && Array.isArray(plan.channels)) {
        if (!plan.channels.some(c => c.id === ptState.selectedChannel)) {
          ptState.selectedChannel = plan.channels[0]?.id || 'comfyui';
        }
        const chTitleMap = c => {
          if (c.id === 'comfyui') return ptt('chComfy');
          if (c.id === 'cloud_verify') return ptt('chCloud');
          if (c.id === 'local_app') return c.app_kind === 'forge' ? ptt('chForge') : ptt('chDraw');
          return ptt('chHosted');
        };
        const chDescMap = c => {
          if (c.id === 'comfyui') return ptt('chDescComfy');
          if (c.id === 'cloud_verify') return ptt('chDescCloud');
          if (c.id === 'local_app') return c.app_kind === 'forge' ? ptt('chDescForge') : ptt('chDescDraw');
          return ptt('chDescHosted');
        };
        const chBadgeFallback = c => {
          if (c.id === 'comfyui') return ptt('chBadgeComfy');
          if (c.id === 'cloud_verify') return ptt('chBadgeCloud');
          if (c.id === 'local_app') return c.app_kind === 'forge' ? ptt('chBadgeForge') : ptt('chBadgeDraw');
          return ptt('chBadgeHosted');
        };
        chGrid.innerHTML = plan.channels.map(c => {
          const sel = c.id === ptState.selectedChannel;
          const badgeTxt = c.installed && c.id !== 'cloud_verify' && c.id !== 'hosted'
            ? ptt('chInstalled')
            : (c.recommended ? ptt('chRec') : chBadgeFallback(c));
          const badgeCls = c.recommended || (c.installed && c.id === 'comfyui') ? 'ok' : 'accent';
          const descTxt = chDescMap(c);
          return `
            <button type="button" class="pt-channel-card${sel ? ' selected' : ''}" data-ch-id="${escapeHtml(c.id)}"
              data-tip-title="${escapeHtml(chTitleMap(c))}" data-tip="${escapeHtml(descTxt)}">
              <div class="pt-ch-top">
                <span class="pt-ch-title">${escapeHtml(chTitleMap(c))}</span>
                <span class="tag ${badgeCls}">${escapeHtml(badgeTxt)}</span>
              </div>
              <p class="pt-ch-desc">${escapeHtml(descTxt)}</p>
            </button>
          `;
        }).join('');
        $$('.pt-channel-card', chGrid).forEach(card => {
          card.addEventListener('click', () => {
            ptState.selectedChannel = card.dataset.chId;
            $$('.pt-channel-card', chGrid).forEach(x => x.classList.toggle('selected', x === card));
            renderDeployActionBar();
          });
        });
        I18N?.translateDynamicSubtree(chGrid);
      }
      renderDeployActionBar();

      // Step 03: Prompt Recipes
      const trigVal = $('#pt-trigger-val');
      if (trigVal) trigVal.textContent = plan.trigger_word || 'trgr_custom';
      const specEl = $('#pt-param-specs');
      if (specEl && plan.profile) {
        specEl.textContent = `CFG ${plan.profile.cfg} · ${plan.profile.steps} Steps · ${plan.profile.sampler} · ${plan.profile.width}px`;
      }
      const rGrid = $('#pt-recipe-grid');
      if (rGrid && Array.isArray(plan.recipes)) {
        const recKeys = ['recHero', 'recProduct', 'recPoster'];
        rGrid.innerHTML = plan.recipes.map((r, idx) => {
          const st = idx === 0 ? ptState.strength : (idx === 1 ? Math.max(0.55, +(ptState.strength - 0.1).toFixed(2)) : Math.min(1.05, +(ptState.strength + 0.1).toFixed(2)));
          const rTitle = recKeys[idx] ? ptt(recKeys[idx]) : r.title;
          return `
            <div class="pt-recipe-card" data-tip-title="${escapeHtml(rTitle)}" data-tip="${escapeHtml(r.prompt)}">
              <div class="pt-recipe-head">
                <strong>${escapeHtml(rTitle)}</strong>
                <span class="tag accent mono-text">${st.toFixed(2)}</span>
              </div>
              <p class="pt-recipe-body">${escapeHtml(r.prompt)}</p>
              <div class="pt-recipe-foot">
                <button type="button" class="btn secondary sm" data-rcopy="${idx}">${escapeHtml(ptt('recipeCopy'))}</button>
                <button type="button" class="btn ghost sm" data-rwf="${idx}">${escapeHtml(ptt('recipeWf'))}</button>
              </div>
            </div>
          `;
        }).join('');
        $$('[data-rcopy]', rGrid).forEach(b => {
          b.addEventListener('click', () => {
            const rec = plan.recipes[Number(b.dataset.rcopy)];
            if (rec) copyText(rec.prompt, ptt('copyPrompt'));
          });
        });
        $$('[data-rwf]', rGrid).forEach(b => {
          b.addEventListener('click', () => {
            const idx = Number(b.dataset.rwf);
            const rec = plan.recipes[idx];
            if (rec) exportComfyWorkflow({ prompt: rec.prompt, strength: rec.strength });
          });
        });
      }

      renderLocalRuntimeCards();
      renderVaultList();
      requestAnimationFrame(() => {
        fx.liquidPtSteps?.syncSize();
        LG?.refreshSubtree($('#stage-assets'));
      });
    };

    renderPostTrainUI = renderAll;

    applyVaultBootstrapData = data => {
      if (Array.isArray(data.vault_models)) ptState.vaultModels = data.vault_models;
      if (data.vault_display) ptState.vaultDisplay = data.vault_display;
      if (data.local_apps) ptState.localApps = data.local_apps;
      if (data.runtimes_by_modality) ptState.runtimesByModality = data.runtimes_by_modality;
      renderLocalRuntimeCards();
      if (state.activeStage === 'assets') renderVaultList();
    };

    refreshPostTrainPlan = async () => {
      try {
        const sshVal = ($('#ssh-target')?.value || '').trim();
        const planCtx = { ...state.ctx, ssh_target: sshVal };
        if (state.offlineMode) {
          ptState.plan = buildOfflinePlan();
        } else {
          const res = await api('/api/posttrain/plan', {
            ctx: planCtx,
            machine: state.machine,
            lang: I18N ? I18N.getLang() : 'zh-CN',
          });
          ptState.plan = res;
          if (Array.isArray(res.vault_models)) ptState.vaultModels = res.vault_models;
          if (res.local_apps) ptState.localApps = res.local_apps;
          if (res.runtimes_by_modality) ptState.runtimesByModality = res.runtimes_by_modality;
          if (res.detected_modality) ptState.detectedModality = res.detected_modality;
          if (res.vault_display) ptState.vaultDisplay = res.vault_display;
        }
        if (ptState.plan?.profile?.lora_strength && !ptState.activeVaultModel) {
          ptState.strength = Number(ptState.plan.profile.lora_strength) || 0.85;
        }
        renderAll();
      } catch (_) {
        ptState.plan = buildOfflinePlan();
        renderAll();
      }
    };

    // 绑定 4 步切换 & 本地运行软件模态筛选
    $$('#pt-steps-nav .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => setActivePtTab(btn.dataset.ptTab, true));
    });
    $$('#pt-modality-rail .pt-mod-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        ptState.modalityFilter = btn.dataset.mod || 'auto';
        renderLocalRuntimeCards();
      });
    });

    // 阶段 04 快捷入口 -> 阶段 05
    $('#btn-train-to-posttrain')?.addEventListener('click', () => {
      FX?.triggerDistortionWave($('#btn-train-to-posttrain'), 'green', 'subtle');
      switchStage('assets');
    });

    // 顶部打开模型库 & 导入 .safetensors
    $('#btn-pt-reveal-vault')?.addEventListener('click', () => revealVaultPath(''));
    const doImportSafetensors = async () => {
      if (state.offlineMode) {
        pushToast('纯离线模式提示', '请直接将 .safetensors 放入 ~/Documents/LoomTrain_Models，或在桌面版中一键导入', 'info');
        return;
      }
      setIsland('busy', '等待选择本地 .safetensors 权重…');
      try {
        const res = await api('/api/posttrain/import-model', { native_pick: true, ctx: state.ctx });
        if (res.cancelled) {
          setIsland('idle', '就绪');
          return;
        }
        if (Array.isArray(res.vault_models)) ptState.vaultModels = res.vault_models;
        ptState.activeVaultModel = ptState.vaultModels.find(x => x.id === res.model_slug) || {
          id: res.model_slug, name: res.model_slug, filename: res.lora_filename,
          lora_path: res.lora_path, folder_path: res.folder_path, workflow_path: res.workflow_path,
        };
        renderAll();
        setActivePtTab('deploy', true);
        FX?.triggerDistortionWave($('#posttrain-launchpad'), 'green', 'subtle');
        setIsland('ok', `已归档 ${res.lora_filename}`, res.folder_display);
        pushToast('模型已归档并配齐工作流', `${res.folder_display}（含 ComfyUI .json 与说明卡）`, 'ok');
      } catch (err) {
        setIsland('error', '导入失败');
        pushToast('导入失败', err.message, 'err');
      }
    };
    $('#btn-pt-import-top')?.addEventListener('click', doImportSafetensors);
    $('#btn-pt-import-card')?.addEventListener('click', doImportSafetensors);

    // 一键生成完整交付包
    $('#btn-pt-delivery-kit')?.addEventListener('click', async () => {
      const btn = $('#btn-pt-delivery-kit');
      const { plan, activeFn, activeSlug } = getActiveLoraMeta();
      if (state.offlineMode) {
        await exportComfyWorkflow();
        return;
      }
      setIsland('busy', '正在一键打包工作流与模型说明书…');
      try {
        const res = await runMorphAction(btn, async () => {
          return await api('/api/posttrain/delivery-kit', {
            model_slug: activeSlug,
            lora_filename: activeFn,
            ctx: { ...state.ctx, trigger_word: plan.trigger_word, goal: plan.goal },
            strength: ptState.strength,
            prompt: ptState.customPrompt?.prompt || null,
            reveal: true,
          });
        }, '已打包');
        if (Array.isArray(res.vault_models)) ptState.vaultModels = res.vault_models;
        renderVaultList();
        FX?.triggerDistortionWave(btn, 'colorful', 'full');
        setIsland('ok', `交付包已生成 (${res.kit_filename})`, res.folder_display);
        pushToast('完整交付包已生成并打开目录', `${res.kit_display}（含 ComfyUI .json / README / 验货脚本）`, 'ok');
      } catch (err) {
        setIsland('error', '打包失败');
        pushToast('打包交付包失败', err.message, 'err');
      }
    });

    // Step 01: Checkpoint 切换 + 拉取 / 复制路径 + 关停云卡
    $('#pt-ckpt-primary')?.addEventListener('click', () => { ptState.selectedCkpt = 'primary'; renderAll(); });
    $('#pt-ckpt-backup')?.addEventListener('click', () => { ptState.selectedCkpt = 'backup'; renderAll(); });

    $('#btn-pt-pull-primary')?.addEventListener('click', async () => {
      const { plan, activeRemote } = getActiveLoraMeta();
      const sshVal = ($('#ssh-target')?.value || '').trim();
      if (plan.platform === 'custom_ssh' && sshVal && !state.offlineMode) {
        setIsland('busy', '正在通过 SSH 一键拉回权重…');
        try {
          const res = await api('/api/posttrain/pull-ssh', { ssh_target: sshVal, remote_path: activeRemote, ctx: state.ctx });
          if (Array.isArray(res.vault_models)) ptState.vaultModels = res.vault_models;
          renderAll();
          setIsland('ok', `已拉回 ${res.lora_filename}`, `${res.size_mb} MB`);
          pushToast('已从远端拉回并配齐工作流', res.folder_display, 'ok');
        } catch (err) {
          setIsland('error', '拉取失败');
          pushToast('SSH 拉取失败', err.message, 'err');
        }
        return;
      }
      await copyText(plan.commands?.cloud_preview || activeRemote, ptt('copyCloudCmd'));
    });

    $('#btn-pt-copy-remote')?.addEventListener('click', () => {
      const { activeRemote } = getActiveLoraMeta();
      copyText(activeRemote, ptt('copyPath'));
    });

    $('#btn-pt-open-console')?.addEventListener('click', () => {
      const { plan } = getActiveLoraMeta();
      openExternalSafe(plan.platform_console_url || 'https://www.modelscope.cn/my/mynotebook');
    });

    $('#btn-pt-stop-checked')?.addEventListener('click', () => {
      ptState.cloudStopped = !ptState.cloudStopped;
      if (ptState.cloudStopped) FX?.triggerDistortionWave($('#btn-pt-stop-checked'), 'green', 'subtle');
      renderAll();
    });

    // Step 03: Trigger copy + strength selector + AI Prompt Composer
    $('#pt-trigger-chip')?.addEventListener('click', () => {
      const { plan } = getActiveLoraMeta();
      copyText(plan.trigger_word || 'trgr_custom', '已复制触发词');
    });
    $$('#pt-strength-group .dock-pill').forEach(b => {
      b.addEventListener('click', () => {
        ptState.strength = Number(b.dataset.strength) || 0.85;
        renderAll();
      });
    });

    const runComposePrompt = async ideaText => {
      const { plan } = getActiveLoraMeta();
      const btn = $('#btn-pt-compose');
      const lbl = $('#btn-pt-compose-label');
      const bb = $('#pt-idea-bb');
      if (btn) btn.disabled = true;
      if (lbl) lbl.textContent = ptt('composingBtn');
      if (bb) bb.dataset.bbActive = 'true';
      fx.assetsHorizon?.setProcessing(true);
      try {
        let res;
        if (state.offlineMode) {
          res = {
            prompt: `${plan.trigger_word}, ${ideaText || 'studio visual poster'}, in the aesthetic of ${plan.goal || 'refined design'}, clean lighting, crisp detail`,
            negative: plan.profile?.negative_prompt || '',
            strength: ptState.strength,
            tip: `Trigger ${plan.trigger_word}`,
            analyzed_by: 'Offline Engine',
          };
        } else {
          res = await api('/api/posttrain/compose-prompt', {
            idea: ideaText,
            ctx: { ...state.ctx, trigger_word: plan.trigger_word, goal: plan.goal },
            brain_cfg: state.brain.active_brain,
            lang: I18N ? I18N.getLang() : 'zh-CN',
            strength: ptState.strength,
          });
        }
        ptState.customPrompt = res;
        const box = $('#pt-composed-result');
        if (box) box.hidden = false;
        const byEl = $('#pt-composed-by');
        if (byEl) byEl.textContent = res.analyzed_by || 'AI';
        const tipEl = $('#pt-composed-tip');
        if (tipEl) tipEl.textContent = res.tip || '';
        const txtEl = $('#pt-composed-text');
        if (txtEl) txtEl.textContent = res.prompt || '';
        FX?.triggerDistortionWave(box, 'ocean', 'subtle');
      } catch (err) {
        pushToast('AI 帮写失败', err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
        if (lbl) lbl.textContent = ptt('composeBtn');
        if (bb) bb.dataset.bbActive = 'false';
        fx.assetsHorizon?.setProcessing(false);
      }
    };

    $('#btn-pt-compose')?.addEventListener('click', () => runComposePrompt(($('#pt-idea-input')?.value || '').trim()));
    $('#pt-idea-input')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runComposePrompt(($('#pt-idea-input')?.value || '').trim());
      }
    });
    $$('#pt-idea-chips .preset-chip').forEach(ch => {
      ch.addEventListener('click', () => {
        const inp = $('#pt-idea-input');
        if (inp) inp.value = ch.dataset.idea || ch.textContent.trim();
        runComposePrompt(ch.dataset.idea || ch.textContent.trim());
      });
    });
    $('#btn-pt-copy-composed')?.addEventListener('click', () => {
      if (ptState.customPrompt?.prompt) copyText(ptState.customPrompt.prompt, ptt('copyPrompt'));
    });
    $('#btn-pt-export-composed-wf')?.addEventListener('click', () => {
      if (ptState.customPrompt?.prompt) {
        exportComfyWorkflow({ prompt: ptState.customPrompt.prompt, strength: ptState.customPrompt.strength });
      }
    });

    // Step 04: First Render Diagnosis & 1-Click Fix / v2 Retrain
    const runFirstRenderDiag = async (symptom, imageB64 = '') => {
      const { plan } = getActiveLoraMeta();
      ptState.diagSymptom = symptom;
      $$('#pt-symptom-pills .dock-pill').forEach(b => b.classList.toggle('active', b.dataset.symptom === symptom));

      const ph = $('#pt-diag-placeholder');
      const card = $('#pt-diag-card');
      const hintEl = $('#pt-diag-hint-text');
      if (ph) ph.hidden = false;
      if (card) card.hidden = true;
      if (hintEl) hintEl.textContent = ptt('diagAnalyzing');
      fx.orbPtDiag?.setState('solving');
      fx.assetsHorizon?.setProcessing(true);

      try {
        let res;
        if (state.offlineMode) {
          const strMap = { weak: 0.95, overfit: 0.65, artifacts: 0.78, dull: 0.85 };
          res = {
            title: ptt({ weak: 'symWeak', overfit: 'symOverfit', artifacts: 'symArtifacts', dull: 'symDull' }[symptom] || 'symWeak'),
            explanation: `LoRA Strength -> ${strMap[symptom] || 0.85}, CFG -> ${plan.profile.cfg}, Steps -> ${plan.profile.steps}`,
            instant_fix: { label: `${ptt('diagInstantPrefix')}Strength ${strMap[symptom] || 0.85}`, strength: strMap[symptom] || 0.85, cfg: plan.profile.cfg, steps: plan.profile.steps, sampler: plan.profile.sampler },
            v2_retrain: { label: 'v2 →', target_stage: symptom === 'artifacts' ? 'clean' : 'platform', ctx_patch: { intensity: symptom === 'weak' ? Math.min(90, state.ctx.intensity + 15) : Math.max(25, state.ctx.intensity - 15) } },
            analyzed_by: 'Offline Engine',
          };
        } else {
          res = await api('/api/posttrain/diagnose', {
            symptom,
            note: '',
            image_b64: imageB64 || ptState.diagImageB64 || '',
            ctx: { ...state.ctx, trigger_word: plan.trigger_word, goal: plan.goal },
            brain_cfg: state.brain.active_brain,
            lang: I18N ? I18N.getLang() : 'zh-CN',
          });
        }
        ptState.diagResult = res;
        if (ph) ph.hidden = true;
        if (card) card.hidden = false;
        $('#pt-diag-title').textContent = res.title || '';
        $('#pt-diag-by').textContent = res.analyzed_by || 'AI';
        $('#pt-diag-exp').textContent = res.explanation || '';
        const insBtn = $('#btn-pt-diag-instant');
        const retBtn = $('#btn-pt-diag-retrain');
        if (insBtn && res.instant_fix) insBtn.textContent = res.instant_fix.label || '免重训重导工作流';
        if (retBtn && res.v2_retrain) retBtn.textContent = res.v2_retrain.label || '一键带参去训 v2 →';
        FX?.triggerDistortionWave(card, 'green', 'subtle');
      } catch (err) {
        if (hintEl) hintEl.textContent = err.message;
        pushToast('首图诊断失败', err.message, 'err');
      } finally {
        fx.orbPtDiag?.setState('breathing');
        fx.assetsHorizon?.setProcessing(false);
      }
    };

    $$('#pt-symptom-pills .dock-pill').forEach(b => {
      b.addEventListener('click', () => runFirstRenderDiag(b.dataset.symptom));
    });

    const diagFileInp = $('#pt-diag-file-input');
    $('#btn-pt-diag-upload')?.addEventListener('click', () => diagFileInp?.click());
    diagFileInp?.addEventListener('change', () => {
      const f = diagFileInp.files && diagFileInp.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        ptState.diagImageB64 = String(reader.result || '');
        runFirstRenderDiag(ptState.diagSymptom || 'weak', ptState.diagImageB64);
      };
      reader.readAsDataURL(f);
    });

    $('#btn-pt-diag-instant')?.addEventListener('click', async () => {
      const fix = ptState.diagResult?.instant_fix;
      if (!fix) return;
      if (fix.strength) ptState.strength = Number(fix.strength);
      await exportComfyWorkflow({
        strength: fix.strength,
        cfg: fix.cfg,
        steps: fix.steps,
        sampler: fix.sampler,
      });
      renderAll();
    });

    $('#btn-pt-diag-retrain')?.addEventListener('click', () => {
      const ret = ptState.diagResult?.v2_retrain;
      if (!ret) return;
      if (ret.ctx_patch && typeof ret.ctx_patch === 'object') {
        Object.assign(state.ctx, ret.ctx_patch);
        syncFactsBar();
        renderFocusRuler();
      }
      FX?.triggerDistortionWave($('#btn-pt-diag-retrain'), 'ocean', 'full');
      switchStage(ret.target_stage || 'platform');
      pushToast('已载入 v2 精调参数', '参数已自动写入，点击即可开启新一轮优化', 'ok');
    });

    // 首次就绪渲染一次占位结构
    renderAll();
  }
  initPostTrainLaunchpad();

  // ==================== 启动初始化 ====================
  window.addEventListener('resize', () => {
    fx.liquidNav?.syncSize();
    moveSegCapsule('#main-nav', '#main-nav-capsule', $('#main-nav .seg-btn.active'), false);
    if (!$('#dataset-toolbar').hidden) {
      fx.liquidFilter?.syncSize();
      moveSegCapsule('#filter-tabs', '#filter-capsule', $('#filter-tabs .seg-btn.active'), false);
    }
    if (state.activeStage === 'platform') renderFocusRuler();
    if (state.activeStage === 'train') { drawPipelineCurves(); drawLossCurve(); }
    if (state.activeStage === 'assets') {
      fx.liquidPtSteps?.syncSize();
      const activePtBtn = $('#pt-steps-nav .seg-btn.active');
      if (activePtBtn) moveSegCapsule('#pt-steps-nav', '#pt-steps-capsule', activePtBtn, false);
    }
  });

  // ==================== 跨设备局域网联机与 Android 桥接初始化 ====================
  function initLanBridgeAndPwa() {
    const inp = $('#lan-server-input');
    const statusEl = $('#lan-bridge-status');
    const descEl = $('#lan-bridge-desc');
    const btnConn = $('#btn-lan-connect');
    const btnReset = $('#btn-lan-reset');

    const syncBridgeUI = async () => {
      if (!statusEl || !descEl) return;
      if (state.remoteServer) {
        if (inp) inp.value = state.remoteServer;
        statusEl.textContent = '已连桌面端';
        statusEl.className = 'tag ok';
        if (btnReset) btnReset.hidden = false;
        descEl.textContent = `当前正在直连局域网桌面后端：${state.remoteServer}（可完整调用电脑端 GPU 探测与订阅 CLI）。`;
        return;
      }
      if (!state.offlineMode && !state.isAndroidApp) {
        try {
          const info = await api('/api/network-info');
          if (info && info.lan_enabled && Array.isArray(info.lan_urls) && info.lan_urls.length) {
            statusEl.textContent = 'LAN 已开启';
            statusEl.className = 'tag ok';
            if (inp) inp.value = info.lan_urls[0];
            descEl.textContent = `Android 手机连入同一 Wi-Fi 后，在手机端 LoomTrain 输入 ${info.lan_urls[0]} 即可联机操控本机桌面引擎。`;
            if (btnConn) btnConn.textContent = '复制地址';
            return;
          }
          if (info && Array.isArray(info.lan_urls) && info.lan_urls.length) {
            statusEl.textContent = '仅本机监听';
            statusEl.className = 'tag';
            if (inp) inp.placeholder = `启动加 --lan 后手机可连 ${info.lan_urls[0]}`;
          }
        } catch (_) {}
      } else {
        statusEl.textContent = state.isAndroidApp ? 'Android 独立模式' : '离线独立模式';
        statusEl.className = 'tag accent';
        if (btnReset) btnReset.hidden = true;
      }
    };

    btnConn?.addEventListener('click', async () => {
      const val = (inp?.value || '').trim().replace(/\/+$/, '');
      if (!state.offlineMode && !state.isAndroidApp && !state.remoteServer && btnConn.textContent === '复制地址' && val) {
        navigator.clipboard?.writeText(val);
        pushToast('已复制局域网联机地址', val, 'ok');
        return;
      }
      if (!/^https?:\/\/[^/\s]+/i.test(val)) {
        pushToast('地址格式不正确', '请输入类似 http://192.168.1.25:8787 的局域网地址', 'err');
        return;
      }
      btnConn.disabled = true;
      try {
        const res = await fetch(`${val}/api/health`, { method: 'GET' });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error('目标桌面端未响应');
        state.remoteServer = val;
        state.offlineMode = false;
        try { localStorage.setItem(REMOTE_SERVER_KEY, val); } catch (_) {}
        pushToast('已连接桌面端引擎', `${val} (${data.os || 'Desktop'})`, 'ok');
        syncBridgeUI();
        refreshPresetsAndAssets();
      } catch (err) {
        pushToast('无法连接桌面端', '请确认电脑与手机在同一 Wi-Fi，且电脑端已加 --lan 启动', 'err');
      } finally {
        btnConn.disabled = false;
      }
    });

    btnReset?.addEventListener('click', () => {
      state.remoteServer = '';
      try { localStorage.removeItem(REMOTE_SERVER_KEY); } catch (_) {}
      if (state.isAndroidApp) state.offlineMode = true;
      if (inp) inp.value = '';
      pushToast('已切回独立模式', '所有功能继续在本地独立运行', 'info');
      syncBridgeUI();
      refreshPresetsAndAssets();
    });

    syncBridgeUI();

    // 仅在 HTTP/HTTPS 非 Android 资产壳环境下注册 PWA Service Worker
    if (
      'serviceWorker' in navigator
      && !state.isAndroidApp
      && (window.location.protocol === 'https:' || window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost')
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }

  bindTiltCards();
  bindMagneticButtons();
  startPipelinePulse();
  initLanBridgeAndPwa();
  refreshPresetsAndAssets();
  requestAnimationFrame(() => {
    moveSegCapsule('#main-nav', '#main-nav-capsule', $('#main-nav .seg-btn.active'), false);
    updateConcentricRings();
  });
})();
