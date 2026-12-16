/**
 * LoomTrain — 6-Language Internationalization Engine (i18n.js)
 * 支持：简体中文 (zh-CN) / 繁體中文 (zh-TW) / English (en) / Español (es) / 日本語 (ja) / 한국어 (ko)
 * - 完整覆盖 5 大阶段、顶栏导航、按钮、输入框、悬浮提示、弹层、以及动态状态文本
 * - 变更语言时保留所有 WebGL2 .lg-canvas / .orb-canvas / .step-num 子节点，不破坏液态玻璃与动效
 */
window.LoomI18n = (() => {
  const STORAGE_KEY = 'loomtrain_lang';

  const LANGUAGES = [
    { code: 'zh-CN', short: '简', native: '简体中文', sub: 'Simplified Chinese' },
    { code: 'zh-TW', short: '繁', native: '繁體中文', sub: 'Traditional Chinese' },
    { code: 'en',    short: 'EN', native: 'English',  sub: 'English' },
    { code: 'es',    short: 'ES', native: 'Español',  sub: 'Spanish' },
    { code: 'ja',    short: '日', native: '日本語',    sub: 'Japanese' },
    { code: 'ko',    short: '한', native: '한국어',    sub: 'Korean' },
  ];

  const LANG_MAP = Object.fromEntries(LANGUAGES.map(l => [l.code, l]));

  // ==================== 6 语种完整 UI 词典 ====================
  const DICT = {
    'zh-CN': {
      docTitle: 'LoomTrain · 可视化模型训练台',
      navExplore: '探索', navClean: '清洗', navModels: '基座', navPlatform: '算力', navTrain: '训练', navAssets: '资产',
      navExploreTipTitle: '00 方向探索与素材搜集', navExploreTip: '没有训练资料或还没定方向？基于开源基座挑选训练方向，或直接与大模型对话自动搜索打包 .zip 训练集存入新建文件夹',
      h1Explore: '方向探索',
      exploreDirHeading: '基于开源基座的精选训练方向',
      btnExploreClear: '新对话',
      btnGotoExplore: '没有素材或方向？去「00 探索」让 AI 搜集打包 →',
      navCleanTipTitle: '01 素材清洗', navCleanTip: '导入本地素材，一键让大模型筛除废图、去重并生成独立触发词',
      navModelsTipTitle: '02 基座选择', navModelsTip: '从 Hugging Face Hub 实时检索或粘贴任意开源生图/视频基座仓库',
      navPlatformTipTitle: '03 平台算力', navPlatformTip: '选择魔搭 / Colab / Kaggle / AutoDL 等云端 GPU 与拟合倾向',
      navTrainTipTitle: '04 步进训练', navTrainTip: '每步依据真实终端反馈动态决策，报错自动修复或请你拍板',
      navAssetsTipTitle: '05 模型资产', navAssetsTip: '查看已打包的清洗数据集与针对你本机硬件的部署方案',
      langSwitchTip: '切换界面显示语言（简 / 繁 / EN / ES / 日 / 한）',
      themeSwitchTip: '切换深空暗色 / 暖白亮色主题',
      reduceTipTitle: '减弱动效模式', reduceTip: '开启后关闭流光、色散波与 3D 倾转，降级为极简淡入淡出',
      brainPillFallback: '接入模型',
      projectsPill: '草稿',
      pmTitle: '项目草稿',
      pmSub: '永久保留 · 不受退出清理影响',
      btnSaveProject: '保存当前',
      projectNamePlaceholder: '项目名称（留空自动按数据集与基座命名）…',
      pmEmpty: '暂无已保存的项目草稿。导入素材或选定基座后，点击右上角「保存当前」即可跨天随时恢复进度。',
      btnBookmarkDir: '收藏目录',
      btnStopTask: '停止',
      islandReady: '就绪',

      // Stage 01: 素材清洗
      h1Clean: '素材清洗',
      kpiKeep: '保留', kpiReview: '复核', kpiDrop: '剔除',
      goalPlaceholder: '描述目标风格，或留空自动采用 AI 识别建议…',
      triggerPlaceholder: '触发词',
      btnAiClean: '一键清洗',
      dockDatasets: '数据集', dockPath: '路径', dockFolder: '文件夹', dockUpload: '上传 / 拖入',
      styleAnalyzing: '正在识别素材视觉风格特征…',
      btnReanalyze: '重识别', btnSwitchBrain: '换模型',
      sourcePathPlaceholder: '粘贴本地文件夹或 .zip 完整路径…',
      btnScanPath: '载入',
      filterAll: '全部', filterKeep: '保留', filterReview: '复核', filterDrop: '剔除',
      btnKeepAll: '全部保留', btnMultiSelect: '多选', btnMultiSelectDone: '退出多选',
      btnBatchSelectAll: '全选', btnBatchUnselectAll: '全不选',
      btnBatchKeep: '保留', btnBatchReview: '复核', btnBatchDrop: '剔除', btnBatchClear: '取消',
      btnExportNext: '打包并选基座 →',
      emptyCleanTitle: '选择上方数据集，或拖入素材开始',

      // Stage 02: 基座选择
      h1Models: '基座选择',
      btnModelNext: '去选算力 →',
      hfSearchPlaceholder: '搜索 Hugging Face 任意基座（如 flux、sd3.5、anime、qwen），或直接粘贴 owner/repo…',
      btnHfSearch: '检索 HF', btnHfDirect: '直连选用',
      catAll: '全部精选', catFlux: 'FLUX 系列', catSdxl: 'SDXL 生态', catSd3: 'SD 3.5', catDit: '新一代 DiT', catSd15: 'SD 1.5', catTrending: 'HF 实时热榜',
      srcAuto: '自动源', srcMirror: 'HF 镜像', srcDirect: 'HF 直连', srcModelscope: '魔搭源',
      btnHfToken: 'HF Token',
      hfTokenPlaceholder: '粘贴 hf_xxxx 访问令牌（仅用于受限协议模型拉取命令，留空不影响免授权模型）…',
      btnClearToken: '清除',
      hfEmptyText: '未检索到匹配模型。你可以直接粘贴任意 Hugging Face 仓库名（如 owner/model）并点击「直连选用」。',

      // Stage 03: 平台算力
      h1Platform: '平台与算力',
      pkgUnpacked: '尚未打包（可用已清洗包）',
      platMsTag: '免费算力', platMsPing: '国内', platMsTitle: '魔搭 ModelScope',
      platColabTag: '免费 / Pro', platColabPing: 'HF 直连',
      platKaggleTag: '30h / 周', platKagglePing: '双卡 T4',
      platAutodlTag: '弹性租卡', platAutodlTitle: 'AutoDL 算力云',
      platRunpodTag: '海外节点', platRunpodPing: 'HF 直连',
      platSshTag: '自有主机', platSshPing: '全自动', platSshTitle: '自有 Linux / SSH',
      btnOpenBrowser: '登录选卡 ↗',
      summarySteps: '展开图文步骤',
      modeAssisted: '点选复制', modeSsh: 'SSH 自动',
      sshPlaceholder: 'SSH 地址，如 root@host:port',
      cardBaseIntensity: '已选基座与拟合强度',
      btnChangeModel: '更换基座',
      btnEnterTrain: '进入训练舱 →',
      rulerLow: '轻度拟合 · 保留最强基座泛化力',
      rulerMid: '均衡推荐 · 泛化与风格质感兼顾',
      rulerHigh: '深度锁定 · 强还原画风与固定构图',

      // Stage 04: 步进训练舱
      h1Train: '步进训练舱',
      pStep0: '环境探测', pStep1: '引擎安装', pStep2: '数据核验', pStep3: '拉取基座', pStep4: '动态开训', pStep5: '验收收网',
      diagnosing: '诊断中',
      btnCode: '代码', btnHideCode: '收起', btnCopyCmd: '复制指令', btnRunSsh: 'SSH 执行',
      stepOutputPlaceholder: '粘贴云端终端输出（正常或报错直接整段粘入）…',
      btnEvaluate: '分析并推进', btnSimOk: '正常样例', btnSimErr: '报错演练',
      telemetryTitle: '实时状态', telemetryPrep: '准备中',
      odoStep: '步数', odoLoss: 'Loss', odoNodes: '节点',
      qaUnderfit: '偏弱', qaSweet: '刚刚好', qaOverfit: '过拟合',
      decisionLogTitle: '决策轨迹', waitStart: '等待开始',

      // Stage 05: 模型资产
      h1Assets: '模型资产',
      deployCloudTitle: '云端 ComfyUI', deployCloudTag: '主力画质',
      deployLocalTitle: '本地 Draw Things', deployLocalTag: '断网离线',
      exportsTitle: '已导出训练包',

      // Modals
      modalToggleStatus: '切换状态', modalSave: '保存',
      brainEyebrow: 'CONNECT BRAIN',
      brainTitle: '接入大模型或订阅 Harness',
      brainLater: '稍后',
      brainAvailableModels: '可用模型',
      brainNotLoggedIn: '尚未登录订阅账号',
      btnLoginGuide: '登录向导 ↗', btnRefreshModels: '刷新模型',
      cfgModelPlaceholder: '选择上方检测到的真实模型，或留空沿用默认',
      btnApply: '应用',
      brainMoreSection: '更多 AGENT 与本地引擎',
      btnRescan: '重新扫描', btnStartUsing: '开始使用',
      btnCopy: '复制', btnInstall: '一键安装', btnLoginAccount: '登录账号', btnDocs: '官网 ↗', btnCancel: '取消',
      bipLogSummary: '安装日志',

      // Dynamic labels
      statusPending: '待检', statusPendingSub: '待分析', statusKeep: '精选保留', statusKeepShort: '保留',
      statusReview: '待复核', statusDrop: '剔除', badgeGated: '需授权',
      gpuPending: '待探测', countUnit: '张', scoreUnit: '分',
      selectedPrefix: '已选', langSwitchedToast: '界面语言已切换',
    },

    'zh-TW': {
      docTitle: 'LoomTrain · 視覺化模型訓練台',
      navExplore: '探索', navClean: '清洗', navModels: '基座', navPlatform: '算力', navTrain: '訓練', navAssets: '資產',
      navExploreTipTitle: '00 方向探索與素材蒐集', navExploreTip: '還沒有訓練資料或還沒定方向？基於開源基座挑選訓練方向，或直接與大模型對話自動搜尋打包 .zip 訓練集存入新建資料夾',
      h1Explore: '方向探索',
      exploreDirHeading: '基於開源基座的精選訓練方向',
      btnExploreClear: '新對話',
      btnGotoExplore: '沒有素材或方向？去「00 探索」讓 AI 蒐集打包 →',
      navCleanTipTitle: '01 素材清洗', navCleanTip: '匯入本地素材，一鍵讓大模型篩除廢圖、去重並生成獨立觸發詞',
      navModelsTipTitle: '02 基座選擇', navModelsTip: '從 Hugging Face Hub 即時檢索或貼上任意開源生圖/影片基座倉庫',
      navPlatformTipTitle: '03 平台算力', navPlatformTip: '選擇魔搭 / Colab / Kaggle / AutoDL 等雲端 GPU 與擬合傾向',
      navTrainTipTitle: '04 步進訓練', navTrainTip: '每步依據真實終端回饋動態決策，報錯自動修復或請你拍板',
      navAssetsTipTitle: '05 模型資產', navAssetsTip: '查看已打包的清洗資料集與針對本機硬體的部署方案',
      langSwitchTip: '切換介面顯示語言（簡 / 繁 / EN / ES / 日 / 한）',
      themeSwitchTip: '切換深空暗色 / 暖白亮色主題',
      reduceTipTitle: '減弱動效模式', reduceTip: '開啟後關閉流光、色散波與 3D 傾轉，降級為極簡淡入淡出',
      brainPillFallback: '接入模型',
      projectsPill: '草稿',
      pmTitle: '專案草稿',
      pmSub: '永久保留 · 不受退出清理影響',
      btnSaveProject: '儲存目前',
      projectNamePlaceholder: '專案名稱（留空自動按資料集與基座命名）…',
      pmEmpty: '暫無已儲存的專案草稿。匯入素材或選定基座後，點擊右上角「儲存目前」即可跨天隨時恢復進度。',
      btnBookmarkDir: '收藏目錄',
      btnStopTask: '停止',
      islandReady: '就緒',

      h1Clean: '素材清洗',
      kpiKeep: '保留', kpiReview: '複核', kpiDrop: '剔除',
      goalPlaceholder: '描述目標風格，或留空自動採用 AI 識別建議…',
      triggerPlaceholder: '觸發詞',
      btnAiClean: '一鍵清洗',
      dockDatasets: '資料集', dockPath: '路徑', dockFolder: '資料夾', dockUpload: '上傳 / 拖入',
      styleAnalyzing: '正在識別素材視覺風格特徵…',
      btnReanalyze: '重識別', btnSwitchBrain: '換模型',
      sourcePathPlaceholder: '貼上本地資料夾或 .zip 完整路徑…',
      btnScanPath: '載入',
      filterAll: '全部', filterKeep: '保留', filterReview: '複核', filterDrop: '剔除',
      btnKeepAll: '全部保留', btnMultiSelect: '多選', btnMultiSelectDone: '結束多選',
      btnBatchSelectAll: '全選', btnBatchUnselectAll: '全不選',
      btnBatchKeep: '保留', btnBatchReview: '複核', btnBatchDrop: '剔除', btnBatchClear: '取消',
      btnExportNext: '打包並選基座 →',
      emptyCleanTitle: '選擇上方資料集，或拖入素材開始',

      h1Models: '基座選擇',
      btnModelNext: '去選算力 →',
      hfSearchPlaceholder: '搜尋 Hugging Face 任意基座（如 flux、sd3.5、anime、qwen），或直接貼上 owner/repo…',
      btnHfSearch: '檢索 HF', btnHfDirect: '直連選用',
      catAll: '全部精選', catFlux: 'FLUX 系列', catSdxl: 'SDXL 生態', catSd3: 'SD 3.5', catDit: '新一代 DiT', catSd15: 'SD 1.5', catTrending: 'HF 即時熱榜',
      srcAuto: '自動源', srcMirror: 'HF 鏡像', srcDirect: 'HF 直連', srcModelscope: '魔搭源',
      btnHfToken: 'HF Token',
      hfTokenPlaceholder: '貼上 hf_xxxx 存取權杖（僅用於受限協議模型拉取指令，留空不影響免授權模型）…',
      btnClearToken: '清除',
      hfEmptyText: '未檢索到相符模型。你可以直接貼上任意 Hugging Face 倉庫名稱（如 owner/model）並點擊「直連選用」。',

      h1Platform: '平台與算力',
      pkgUnpacked: '尚未打包（可用已清洗包）',
      platMsTag: '免費算力', platMsPing: '國內', platMsTitle: '魔搭 ModelScope',
      platColabTag: '免費 / Pro', platColabPing: 'HF 直連',
      platKaggleTag: '30h / 週', platKagglePing: '雙卡 T4',
      platAutodlTag: '彈性租卡', platAutodlTitle: 'AutoDL 算力雲',
      platRunpodTag: '海外節點', platRunpodPing: 'HF 直連',
      platSshTag: '自有主機', platSshPing: '全自動', platSshTitle: '自有 Linux / SSH',
      btnOpenBrowser: '登入選卡 ↗',
      summarySteps: '展開圖文步驟',
      modeAssisted: '點選複製', modeSsh: 'SSH 自動',
      sshPlaceholder: 'SSH 位址，如 root@host:port',
      cardBaseIntensity: '已選基座與擬合強度',
      btnChangeModel: '更換基座',
      btnEnterTrain: '進入訓練艙 →',
      rulerLow: '輕度擬合 · 保留最強基座泛化力',
      rulerMid: '均衡推薦 · 泛化與風格質感兼顧',
      rulerHigh: '深度鎖定 · 強還原畫風與固定構圖',

      h1Train: '步進訓練艙',
      pStep0: '環境探測', pStep1: '引擎安裝', pStep2: '資料核驗', pStep3: '拉取基座', pStep4: '動態開訓', pStep5: '驗收收網',
      diagnosing: '診斷中',
      btnCode: '程式碼', btnHideCode: '收起', btnCopyCmd: '複製指令', btnRunSsh: 'SSH 執行',
      stepOutputPlaceholder: '貼上雲端終端輸出（正常或報錯直接整段貼入）…',
      btnEvaluate: '分析並推進', btnSimOk: '正常範例', btnSimErr: '報錯演練',
      telemetryTitle: '即時狀態', telemetryPrep: '準備中',
      odoStep: '步數', odoLoss: 'Loss', odoNodes: '節點',
      qaUnderfit: '偏弱', qaSweet: '剛剛好', qaOverfit: '過擬合',
      decisionLogTitle: '決策軌跡', waitStart: '等待開始',

      h1Assets: '模型資產',
      deployCloudTitle: '雲端 ComfyUI', deployCloudTag: '主力畫質',
      deployLocalTitle: '本地 Draw Things', deployLocalTag: '斷網離線',
      exportsTitle: '已匯出訓練包',

      modalToggleStatus: '切換狀態', modalSave: '儲存',
      brainEyebrow: 'CONNECT BRAIN',
      brainTitle: '接入大模型或訂閱 Harness',
      brainLater: '稍後',
      brainAvailableModels: '可用模型',
      brainNotLoggedIn: '尚未登入訂閱帳號',
      btnLoginGuide: '登入精靈 ↗', btnRefreshModels: '重新整理模型',
      cfgModelPlaceholder: '選擇上方偵測到的真實模型，或留空沿用預設',
      btnApply: '套用',
      brainMoreSection: '更多 AGENT 與本地引擎',
      btnRescan: '重新掃描', btnStartUsing: '開始使用',
      btnCopy: '複製', btnInstall: '一鍵安裝', btnLoginAccount: '登入帳號', btnDocs: '官網 ↗', btnCancel: '取消',
      bipLogSummary: '安裝日誌',

      statusPending: '待檢', statusPendingSub: '待分析', statusKeep: '精選保留', statusKeepShort: '保留',
      statusReview: '待複核', statusDrop: '剔除', badgeGated: '需授權',
      gpuPending: '待探測', countUnit: '張', scoreUnit: '分',
      selectedPrefix: '已選', langSwitchedToast: '介面語言已切換',
    },

    en: {
      docTitle: 'LoomTrain · Visual Model Training Studio',
      navExplore: 'Explore', navClean: 'Curate', navModels: 'Models', navPlatform: 'Compute', navTrain: 'Train', navAssets: 'Assets',
      navExploreTipTitle: '00 Explore & Auto-Collect', navExploreTip: 'No dataset or direction yet? Pick an open-source base direction or chat with your chosen LLM to search and pack a .zip dataset into a new folder',
      h1Explore: 'Explore & Collect',
      exploreDirHeading: 'Curated Directions on Open-Source Base Models',
      btnExploreClear: 'New Chat',
      btnGotoExplore: 'No dataset or direction yet? Go to 00 Explore to auto-collect .zip →',
      navCleanTipTitle: '01 Dataset Curation', navCleanTip: 'Import local images, let AI score, deduplicate, filter bad frames, and generate a unique trigger word',
      navModelsTipTitle: '02 Base Models', navModelsTip: 'Search any open-source base model on Hugging Face Hub or paste any owner/repo ID',
      navPlatformTipTitle: '03 Cloud Compute', navPlatformTip: 'Pick ModelScope, Colab, Kaggle, AutoDL, RunPod or SSH GPU and adjust fitting intensity',
      navTrainTipTitle: '04 Step Training', navTrainTip: 'Adaptive step-by-step execution driven by real terminal output with auto-repair',
      navAssetsTipTitle: '05 Model Assets', navAssetsTip: 'Manage exported clean datasets and local hardware deployment recommendations',
      langSwitchTip: 'Switch interface language (简 / 繁 / EN / ES / 日 / 한)',
      themeSwitchTip: 'Toggle Dark / Light theme',
      reduceTipTitle: 'Reduced Motion', reduceTip: 'Disable beams, distortion waves and 3D tilt, falling back to subtle fades',
      brainPillFallback: 'Connect Model',
      projectsPill: 'Drafts',
      pmTitle: 'Project Drafts',
      pmSub: 'Saved permanently · survives exit cleanup',
      btnSaveProject: 'Save Current',
      projectNamePlaceholder: 'Project name (leave blank to auto-name from dataset & model)…',
      pmEmpty: 'No saved drafts yet. Load a dataset or pick a base model, then click "Save Current" to resume across sessions.',
      btnBookmarkDir: 'Bookmark',
      btnStopTask: 'Stop',
      islandReady: 'Ready',

      h1Clean: 'Dataset Curation',
      kpiKeep: 'Keep', kpiReview: 'Review', kpiDrop: 'Drop',
      goalPlaceholder: 'Describe target visual style, or leave blank to use AI auto-detection…',
      triggerPlaceholder: 'Trigger word',
      btnAiClean: 'AI Curate',
      dockDatasets: 'Datasets', dockPath: 'Path', dockFolder: 'Folder', dockUpload: 'Upload / Drop',
      styleAnalyzing: 'Detecting visual style features…',
      btnReanalyze: 'Re-scan', btnSwitchBrain: 'Switch AI',
      sourcePathPlaceholder: 'Paste local folder or .zip full path…',
      btnScanPath: 'Load',
      filterAll: 'All', filterKeep: 'Keep', filterReview: 'Review', filterDrop: 'Drop',
      btnKeepAll: 'Keep All', btnMultiSelect: 'Select', btnMultiSelectDone: 'Done',
      btnBatchSelectAll: 'All', btnBatchUnselectAll: 'None',
      btnBatchKeep: 'Keep', btnBatchReview: 'Review', btnBatchDrop: 'Drop', btnBatchClear: 'Clear',
      btnExportNext: 'Pack & Pick Model →',
      emptyCleanTitle: 'Choose a dataset above, or drop images to begin',

      h1Models: 'Base Model Selection',
      btnModelNext: 'Choose Compute →',
      hfSearchPlaceholder: 'Search any Hugging Face model (flux, sd3.5, anime, qwen), or paste owner/repo…',
      btnHfSearch: 'Search HF', btnHfDirect: 'Use Repo',
      catAll: 'Featured', catFlux: 'FLUX', catSdxl: 'SDXL', catSd3: 'SD 3.5', catDit: 'Next-Gen DiT', catSd15: 'SD 1.5', catTrending: 'HF Trending',
      srcAuto: 'Auto', srcMirror: 'HF Mirror', srcDirect: 'HF Direct', srcModelscope: 'ModelScope',
      btnHfToken: 'HF Token',
      hfTokenPlaceholder: 'Paste hf_xxxx token (only required for gated models via Hugging Face)…',
      btnClearToken: 'Clear',
      hfEmptyText: 'No matching models found. Paste any Hugging Face owner/repo ID and click "Use Repo".',

      h1Platform: 'Platform & Compute',
      pkgUnpacked: 'Not packed yet (ready bundle available)',
      platMsTag: 'Free GPU', platMsPing: 'CN Fast', platMsTitle: 'ModelScope',
      platColabTag: 'Free / Pro', platColabPing: 'HF Direct',
      platKaggleTag: '30h / wk', platKagglePing: '2× T4',
      platAutodlTag: 'On-Demand', platAutodlTitle: 'AutoDL Cloud',
      platRunpodTag: 'Global GPU', platRunpodPing: 'HF Direct',
      platSshTag: 'Self-Host', platSshPing: 'Full Auto', platSshTitle: 'Linux / SSH Host',
      btnOpenBrowser: 'Open Console ↗',
      summarySteps: 'Show step-by-step guide',
      modeAssisted: 'Copy & Run', modeSsh: 'Auto SSH',
      sshPlaceholder: 'SSH target, e.g. root@host:port',
      cardBaseIntensity: 'Base Model & Fit Strength',
      btnChangeModel: 'Change',
      btnEnterTrain: 'Enter Training Bay →',
      rulerLow: 'Light Fit · Maximum base generalization',
      rulerMid: 'Balanced · Ideal blend of style & versatility',
      rulerHigh: 'Deep Lock · Strong style & layout fidelity',

      h1Train: 'Step Training Bay',
      pStep0: 'GPU Probe', pStep1: 'Engine Setup', pStep2: 'Verify Data', pStep3: 'Fetch Base', pStep4: 'Launch Run', pStep5: 'Evaluate',
      diagnosing: 'Analyzing',
      btnCode: 'Code', btnHideCode: 'Hide', btnCopyCmd: 'Copy Cmd', btnRunSsh: 'Run SSH',
      stepOutputPlaceholder: 'Paste cloud terminal output (success logs or full error traceback)…',
      btnEvaluate: 'Analyze & Next', btnSimOk: 'Sample OK', btnSimErr: 'Simulate Error',
      telemetryTitle: 'Live Telemetry', telemetryPrep: 'Standby',
      odoStep: 'Steps', odoLoss: 'Loss', odoNodes: 'Stage',
      qaUnderfit: 'Underfit', qaSweet: 'Sweet Spot', qaOverfit: 'Overfit',
      decisionLogTitle: 'Decision Trail', waitStart: 'Waiting to start',

      h1Assets: 'Model Assets',
      deployCloudTitle: 'Cloud ComfyUI', deployCloudTag: 'Flagship Quality',
      deployLocalTitle: 'Local Draw Things', deployLocalTag: 'Offline Ready',
      exportsTitle: 'Exported Packages',

      modalToggleStatus: 'Toggle Status', modalSave: 'Save',
      brainEyebrow: 'CONNECT BRAIN',
      brainTitle: 'Connect LLM or Subscription Harness',
      brainLater: 'Later',
      brainAvailableModels: 'Available Models',
      brainNotLoggedIn: 'Not signed in yet',
      btnLoginGuide: 'Sign In ↗', btnRefreshModels: 'Refresh',
      cfgModelPlaceholder: 'Pick a detected model above, or leave blank for default',
      btnApply: 'Apply',
      brainMoreSection: 'MORE AGENTS & LOCAL ENGINES',
      btnRescan: 'Rescan CLI', btnStartUsing: 'Get Started',
      btnCopy: 'Copy', btnInstall: 'Install Now', btnLoginAccount: 'Sign In', btnDocs: 'Docs ↗', btnCancel: 'Cancel',
      bipLogSummary: 'Install Log',

      statusPending: 'Pending', statusPendingSub: 'Unscored', statusKeep: 'Selected', statusKeepShort: 'Keep',
      statusReview: 'Review', statusDrop: 'Drop', badgeGated: 'Gated',
      gpuPending: 'Detecting', countUnit: 'imgs', scoreUnit: 'pts',
      selectedPrefix: 'Selected', langSwitchedToast: 'Language updated',
    },

    es: {
      docTitle: 'LoomTrain · Estudio Visual de Entrenamiento IA',
      navExplore: 'Explorar', navClean: 'Limpiar', navModels: 'Modelos', navPlatform: 'Cómputo', navTrain: 'Entrenar', navAssets: 'Activos',
      navExploreTipTitle: '00 Explorar y Recopilar', navExploreTip: '¿Sin datos ni dirección? Elige una dirección sobre modelos abiertos o conversa con tu IA para buscar y guardar un .zip en carpeta nueva',
      h1Explore: 'Explorar Dirección',
      exploreDirHeading: 'Direcciones Recomendadas sobre Modelos Base Abiertos',
      btnExploreClear: 'Nuevo Chat',
      btnGotoExplore: '¿Sin datos o dirección? Ir a 00 Explorar para crear tu .zip con IA →',
      navCleanTipTitle: '01 Limpieza de Dataset', navCleanTip: 'Importa imágenes locales, filtra y deduplica con IA y genera un trigger único',
      navModelsTipTitle: '02 Modelos Base', navModelsTip: 'Busca cualquier modelo de Hugging Face Hub o pega cualquier owner/repo',
      navPlatformTipTitle: '03 Plataforma GPU', navPlatformTip: 'Elige ModelScope, Colab, Kaggle, AutoDL, RunPod o SSH y ajusta la intensidad',
      navTrainTipTitle: '04 Entrenamiento Guiado', navTrainTip: 'Ejecución adaptativa paso a paso según la salida real de terminal',
      navAssetsTipTitle: '05 Activos del Modelo', navAssetsTip: 'Gestiona paquetes exportados y recomendaciones de despliegue local',
      langSwitchTip: 'Cambiar idioma de la interfaz (简 / 繁 / EN / ES / 日 / 한)',
      themeSwitchTip: 'Cambiar tema oscuro / claro',
      reduceTipTitle: 'Movimiento Reducido', reduceTip: 'Desactiva haces, ondas y efectos 3D usando transiciones suaves',
      brainPillFallback: 'Conectar IA',
      projectsPill: 'Borradores',
      pmTitle: 'Borradores',
      pmSub: 'Guardado permanente · sobrevive al cierre',
      btnSaveProject: 'Guardar Actual',
      projectNamePlaceholder: 'Nombre del proyecto (vacío para nombrar automáticamente)…',
      pmEmpty: 'Sin borradores guardados. Carga un dataset o elige un modelo base y pulsa «Guardar Actual» para retomar después.',
      btnBookmarkDir: 'Guardar Ruta',
      btnStopTask: 'Detener',
      islandReady: 'Listo',

      h1Clean: 'Limpieza de Datos',
      kpiKeep: 'Conservar', kpiReview: 'Revisar', kpiDrop: 'Descartar',
      goalPlaceholder: 'Describe el estilo visual objetivo o déjalo vacío para detección automática…',
      triggerPlaceholder: 'Palabra clave',
      btnAiClean: 'Limpiar IA',
      dockDatasets: 'Datasets', dockPath: 'Ruta', dockFolder: 'Carpeta', dockUpload: 'Subir / Soltar',
      styleAnalyzing: 'Detectando rasgos visuales del conjunto…',
      btnReanalyze: 'Reanalizar', btnSwitchBrain: 'Cambiar IA',
      sourcePathPlaceholder: 'Pega la ruta completa de una carpeta o .zip…',
      btnScanPath: 'Cargar',
      filterAll: 'Todos', filterKeep: 'Conservar', filterReview: 'Revisar', filterDrop: 'Descartar',
      btnKeepAll: 'Conservar todo', btnMultiSelect: 'Selección', btnMultiSelectDone: 'Listo',
      btnBatchSelectAll: 'Todo', btnBatchUnselectAll: 'Nada',
      btnBatchKeep: 'Conservar', btnBatchReview: 'Revisar', btnBatchDrop: 'Descartar', btnBatchClear: 'Cancelar',
      btnExportNext: 'Empaquetar y Elegir Base →',
      emptyCleanTitle: 'Elige un dataset arriba o arrastra imágenes para empezar',

      h1Models: 'Selección de Modelo Base',
      btnModelNext: 'Elegir GPU →',
      hfSearchPlaceholder: 'Busca en Hugging Face (flux, sd3.5, anime, qwen) o pega owner/repo…',
      btnHfSearch: 'Buscar HF', btnHfDirect: 'Usar Repo',
      catAll: 'Destacados', catFlux: 'FLUX', catSdxl: 'SDXL', catSd3: 'SD 3.5', catDit: 'DiT Nuevo', catSd15: 'SD 1.5', catTrending: 'Tendencias HF',
      srcAuto: 'Auto', srcMirror: 'Espejo HF', srcDirect: 'HF Directo', srcModelscope: 'ModelScope',
      btnHfToken: 'Token HF',
      hfTokenPlaceholder: 'Pega tu token hf_xxxx (solo necesario para modelos restringidos)…',
      btnClearToken: 'Limpiar',
      hfEmptyText: 'No se encontraron modelos. Pega cualquier owner/repo de Hugging Face y pulsa «Usar Repo».',

      h1Platform: 'Plataforma y GPU',
      pkgUnpacked: 'Sin empaquetar (paquete previo listo)',
      platMsTag: 'GPU Gratis', platMsPing: 'CN Rápido', platMsTitle: 'ModelScope',
      platColabTag: 'Gratis / Pro', platColabPing: 'HF Directo',
      platKaggleTag: '30h / sem', platKagglePing: '2× T4',
      platAutodlTag: 'Bajo Demanda', platAutodlTitle: 'AutoDL Cloud',
      platRunpodTag: 'Nodo Global', platRunpodPing: 'HF Directo',
      platSshTag: 'Servidor Propio', platSshPing: 'Automático', platSshTitle: 'Linux / SSH Propio',
      btnOpenBrowser: 'Abrir Consola ↗',
      summarySteps: 'Ver pasos detallados',
      modeAssisted: 'Copiar y Pegar', modeSsh: 'SSH Auto',
      sshPlaceholder: 'Dirección SSH, ej. root@host:port',
      cardBaseIntensity: 'Modelo Base e Intensidad',
      btnChangeModel: 'Cambiar',
      btnEnterTrain: 'Ir al Entrenamiento →',
      rulerLow: 'Ajuste Suave · Máxima generalización del modelo base',
      rulerMid: 'Equilibrado · Balance ideal entre estilo y versatilidad',
      rulerHigh: 'Fidelidad Alta · Reproducción fiel de estilo y composición',

      h1Train: 'Cabina de Entrenamiento',
      pStep0: 'Sondeo GPU', pStep1: 'Motor', pStep2: 'Validar Datos', pStep3: 'Bajar Base', pStep4: 'Iniciar Run', pStep5: 'Evaluar',
      diagnosing: 'Analizando',
      btnCode: 'Código', btnHideCode: 'Ocultar', btnCopyCmd: 'Copiar', btnRunSsh: 'Ejecutar SSH',
      stepOutputPlaceholder: 'Pega la salida real de tu terminal en la nube (logs o errores)…',
      btnEvaluate: 'Analizar y Seguir', btnSimOk: 'Ejemplo OK', btnSimErr: 'Simular Error',
      telemetryTitle: 'Estado en Vivo', telemetryPrep: 'En Espera',
      odoStep: 'Pasos', odoLoss: 'Loss', odoNodes: 'Etapa',
      qaUnderfit: 'Débil', qaSweet: 'Punto Ideal', qaOverfit: 'Sobreajuste',
      decisionLogTitle: 'Historial de Decisiones', waitStart: 'Esperando inicio',

      h1Assets: 'Activos del Modelo',
      deployCloudTitle: 'ComfyUI en Nube', deployCloudTag: 'Alta Calidad',
      deployLocalTitle: 'Draw Things Local', deployLocalTag: 'Sin Conexión',
      exportsTitle: 'Paquetes Exportados',

      modalToggleStatus: 'Cambiar Estado', modalSave: 'Guardar',
      brainEyebrow: 'CONECTAR MOTOR IA',
      brainTitle: 'Conectar LLM o Harness Local',
      brainLater: 'Después',
      brainAvailableModels: 'Modelos Disponibles',
      brainNotLoggedIn: 'Sesión no iniciada',
      btnLoginGuide: 'Iniciar Sesión ↗', btnRefreshModels: 'Actualizar',
      cfgModelPlaceholder: 'Elige un modelo detectado arriba o déjalo vacío',
      btnApply: 'Aplicar',
      brainMoreSection: 'MÁS AGENTES Y MOTORES LOCALES',
      btnRescan: 'Reescanear', btnStartUsing: 'Comenzar',
      btnCopy: 'Copiar', btnInstall: 'Instalar', btnLoginAccount: 'Acceder', btnDocs: 'Web ↗', btnCancel: 'Cancelar',
      bipLogSummary: 'Registro de Instalación',

      statusPending: 'Pendiente', statusPendingSub: 'Sin evaluar', statusKeep: 'Seleccionado', statusKeepShort: 'Conservar',
      statusReview: 'Revisar', statusDrop: 'Descartar', badgeGated: 'Restringido',
      gpuPending: 'Sin sondear', countUnit: 'imgs', scoreUnit: 'pts',
      selectedPrefix: 'Selec.', langSwitchedToast: 'Idioma actualizado',
    },

    ja: {
      docTitle: 'LoomTrain · ビジュアルモデル学習スタジオ',
      navExplore: '探索', navClean: '素材整理', navModels: 'ベース', navPlatform: '計算資源', navTrain: '学習', navAssets: '資産',
      navExploreTipTitle: '00 方向探索と自動収集', navExploreTip: '学習素材や方向が未定でも安心：オープン基盤向けの方向を選ぶか LLM と対話して高解像度画像を検索し新規フォルダへ .zip 保存',
      h1Explore: '方向探索・収集',
      exploreDirHeading: 'オープンソース基盤モデル向け厳選学習方向',
      btnExploreClear: '新規対話',
      btnGotoExplore: '素材や方向が未定ですか？「00 探索」で AI 自動収集 .zip 作成 →',
      navCleanTipTitle: '01 素材クレンジング', navCleanTip: 'ローカル素材を読み込み、AI で不要画像除外・重複排除・トリガー語生成を一括実行',
      navModelsTipTitle: '02 ベースモデル選択', navModelsTip: 'Hugging Face Hub から任意のオープンソースモデルを検索または owner/repo を直接指定',
      navPlatformTipTitle: '03 GPU プラットフォーム', navPlatformTip: 'ModelScope / Colab / Kaggle / AutoDL / RunPod などの GPU と適合強度を設定',
      navTrainTipTitle: '04 ステップ学習', navTrainTip: 'ターミナルの実出力に応じて次の一手を自動判断・エラー修復',
      navAssetsTipTitle: '05 モデル資産', navAssetsTip: '書き出した学習データとローカル端末向けデプロイ提案を管理',
      langSwitchTip: '表示言語を切り替え（简 / 繁 / EN / ES / 日 / 한）',
      themeSwitchTip: 'ダーク / ライトテーマを切り替え',
      reduceTipTitle: '視差効果を減らす', reduceTip: '光彩・波動・3D 傾きを抑えて軽快なフェードに切り替えます',
      brainPillFallback: 'AI 接続',
      projectsPill: '下書き',
      pmTitle: 'プロジェクト下書き',
      pmSub: '永続保存 · 終了時クリア対象外',
      btnSaveProject: '現在を保存',
      projectNamePlaceholder: 'プロジェクト名（空欄でデータセットと基座から自動命名）…',
      pmEmpty: '保存済みの下書きはまだありません。素材読込や基座選択後に「現在を保存」を押すといつでも再開できます。',
      btnBookmarkDir: 'お気に入り',
      btnStopTask: '停止',
      islandReady: '待機中',

      h1Clean: '素材クレンジング',
      kpiKeep: '採用', kpiReview: '確認', kpiDrop: '除外',
      goalPlaceholder: '目標スタイルを入力、または空欄で AI 自動推定を採用…',
      triggerPlaceholder: 'トリガー語',
      btnAiClean: 'AI 一括整理',
      dockDatasets: 'データセット', dockPath: 'パス', dockFolder: 'フォルダ', dockUpload: 'アップロード',
      styleAnalyzing: '素材の視覚スタイル特徴を解析中…',
      btnReanalyze: '再解析', btnSwitchBrain: 'AI 変更',
      sourcePathPlaceholder: 'ローカルフォルダまたは .zip のフルパスを貼り付け…',
      btnScanPath: '読込',
      filterAll: 'すべて', filterKeep: '採用', filterReview: '確認', filterDrop: '除外',
      btnKeepAll: 'すべて採用', btnMultiSelect: '複数選択', btnMultiSelectDone: '選択終了',
      btnBatchSelectAll: '全選択', btnBatchUnselectAll: '解除',
      btnBatchKeep: '採用', btnBatchReview: '確認', btnBatchDrop: '除外', btnBatchClear: '解除',
      btnExportNext: '梱包してベース選択へ →',
      emptyCleanTitle: '上のデータセットを選ぶか、画像をドラッグ＆ドロップ',

      h1Models: 'ベースモデル選択',
      btnModelNext: 'GPU 選択へ →',
      hfSearchPlaceholder: 'Hugging Face を検索（flux, sd3.5, anime, qwen）または owner/repo を貼り付け…',
      btnHfSearch: 'HF 検索', btnHfDirect: '直接指定',
      catAll: 'おすすめ', catFlux: 'FLUX', catSdxl: 'SDXL', catSd3: 'SD 3.5', catDit: '次世代 DiT', catSd15: 'SD 1.5', catTrending: 'HF トレンド',
      srcAuto: '自動', srcMirror: 'HF ミラー', srcDirect: 'HF 直結', srcModelscope: 'ModelScope',
      btnHfToken: 'HF トークン',
      hfTokenPlaceholder: 'hf_xxxx トークンを貼り付け（アクセス制限モデルのみ必要）…',
      btnClearToken: 'クリア',
      hfEmptyText: '一致するモデルが見つかりません。任意の owner/repo を貼り付けて「直接指定」を押してください。',

      h1Platform: '計算プラットフォーム',
      pkgUnpacked: '未梱包（整理済みパック利用可）',
      platMsTag: '無料 GPU', platMsPing: '高速', platMsTitle: 'ModelScope',
      platColabTag: '無料 / Pro', platColabPing: 'HF 直結',
      platKaggleTag: '30h / 週', platKagglePing: 'T4 × 2',
      platAutodlTag: '従量課金', platAutodlTitle: 'AutoDL Cloud',
      platRunpodTag: '海外ノード', platRunpodPing: 'HF 直結',
      platSshTag: '自社サーバー', platSshPing: '全自動', platSshTitle: 'Linux / SSH サーバー',
      btnOpenBrowser: 'コンソールを開く ↗',
      summarySteps: '手順ガイドを表示',
      modeAssisted: 'コピー実行', modeSsh: 'SSH 自動',
      sshPlaceholder: 'SSH 接続先（例: root@host:port）',
      cardBaseIntensity: 'ベースモデルと適合強度',
      btnChangeModel: '変更',
      btnEnterTrain: '学習コックピットへ →',
      rulerLow: 'ライト適合 · 汎用性を最大限維持',
      rulerMid: 'バランス推奨 · 画風と汎用性を両立',
      rulerHigh: 'ディープ固定 · 画風・構図を強く再現',

      h1Train: 'ステップ学習コックピット',
      pStep0: '環境計測', pStep1: 'エンジン導入', pStep2: 'データ検証', pStep3: 'ベース取得', pStep4: '動的学習', pStep5: '検収完了',
      diagnosing: '診断中',
      btnCode: 'コード', btnHideCode: '隠す', btnCopyCmd: 'コピー', btnRunSsh: 'SSH 実行',
      stepOutputPlaceholder: 'クラウド端末の出力（正常ログ・エラー全文）をそのまま貼り付け…',
      btnEvaluate: '解析して次へ', btnSimOk: '正常例', btnSimErr: 'エラー演習',
      telemetryTitle: 'リアルタイム状態', telemetryPrep: '準備中',
      odoStep: 'ステップ', odoLoss: 'Loss', odoNodes: '工程',
      qaUnderfit: '弱め', qaSweet: '最適', qaOverfit: '過学習',
      decisionLogTitle: '判断ログ', waitStart: '開始待ち',

      h1Assets: 'モデル資産',
      deployCloudTitle: 'クラウド ComfyUI', deployCloudTag: '最高画質',
      deployLocalTitle: 'ローカル Draw Things', deployLocalTag: 'オフライン対応',
      exportsTitle: '書き出し済みパック',

      modalToggleStatus: '状態切替', modalSave: '保存',
      brainEyebrow: 'CONNECT BRAIN',
      brainTitle: 'LLM / サブスク Harness を接続',
      brainLater: '後で',
      brainAvailableModels: '利用可能なモデル',
      brainNotLoggedIn: '未ログイン',
      btnLoginGuide: 'ログイン ↗', btnRefreshModels: '更新',
      cfgModelPlaceholder: '上の検出モデルを選択、または空欄で既定を使用',
      btnApply: '適用',
      brainMoreSection: 'その他の AGENT・ローカルエンジン',
      btnRescan: '再スキャン', btnStartUsing: '利用開始',
      btnCopy: 'コピー', btnInstall: '一括導入', btnLoginAccount: 'ログイン', btnDocs: '公式 ↗', btnCancel: 'キャンセル',
      bipLogSummary: 'インストールログ',

      statusPending: '未検', statusPendingSub: '未解析', statusKeep: '採用済み', statusKeepShort: '採用',
      statusReview: '要確認', statusDrop: '除外', badgeGated: '認証必要',
      gpuPending: '未計測', countUnit: '枚', scoreUnit: '点',
      selectedPrefix: '選択中', langSwitchedToast: '表示言語を切り替えました',
    },

    ko: {
      docTitle: 'LoomTrain · 비주얼 AI 모델 학습 스튜디오',
      navExplore: '탐색', navClean: '정제', navModels: '베이스', navPlatform: '컴퓨트', navTrain: '학습', navAssets: '자산',
      navExploreTipTitle: '00 방향 탐색 및 자동 수집', navExploreTip: '학습 자료나 방향이 없으신가요? 오픈소스 베이스 기반 추천 방향을 고르거나 선택한 모델과 대화해 새 폴더에 .zip 데이터셋을 자동 구축하세요',
      h1Explore: '방향 탐색',
      exploreDirHeading: '오픈소스 베이스 모델 기반 추천 학습 방향',
      btnExploreClear: '새 대화',
      btnGotoExplore: '자료나 방향이 없나요? 「00 탐색」에서 AI로 .zip 자동 수집 →',
      navCleanTipTitle: '01 데이터 정제', navCleanTip: '로컬 이미지를 불러와 AI 품질 평가·중복 제거·트리거 단어 자동 생성',
      navModelsTipTitle: '02 베이스 모델', navModelsTip: 'Hugging Face Hub의 모든 오픈소스 모델을 검색하거나 owner/repo 직접 입력',
      navPlatformTipTitle: '03 GPU 컴퓨트', navPlatformTip: 'ModelScope / Colab / Kaggle / AutoDL / RunPod 선택 및 학습 강도 조절',
      navTrainTipTitle: '04 단계별 학습', navTrainTip: '실제 터미널 출력에 따라 동적으로 명령을 생성하고 오류를 자동 복구',
      navAssetsTipTitle: '05 모델 자산', navAssetsTip: '내보낸 데이터셋과 로컬 하드웨어 배포 가이드를 관리',
      langSwitchTip: '인터페이스 언어 전환 (简 / 繁 / EN / ES / 日 / 한)',
      themeSwitchTip: '다크 / 라이트 테마 전환',
      reduceTipTitle: '동작 줄이기', reduceTip: '글로우, 파동 및 3D 틸트 효과를 끄고 깔끔한 페이드로 전환',
      brainPillFallback: 'AI 연결',
      projectsPill: '초안',
      pmTitle: '프로젝트 초안',
      pmSub: '영구 보관 · 종료 시 캐시 정리 제외',
      btnSaveProject: '현재 저장',
      projectNamePlaceholder: '프로젝트 이름 (비워두면 데이터셋·베이스 기준으로 자동 명명)…',
      pmEmpty: '저장된 프로젝트 초안이 없습니다. 데이터셋 로드나 베이스 선택 후 「현재 저장」을 눌러 언제든 이어서 작업하세요.',
      btnBookmarkDir: '즐겨찾기',
      btnStopTask: '중지',
      islandReady: '준비됨',

      h1Clean: '데이터 정제',
      kpiKeep: '유지', kpiReview: '검토', kpiDrop: '제외',
      goalPlaceholder: '목표 시각 스타일을 입력하거나 비워두면 AI 자동 분석 적용…',
      triggerPlaceholder: '트리거 단어',
      btnAiClean: 'AI 정제',
      dockDatasets: '데이터셋', dockPath: '경로', dockFolder: '폴더', dockUpload: '업로드 / 드롭',
      styleAnalyzing: '데이터셋 시각 스타일 특징 분석 중…',
      btnReanalyze: '재분석', btnSwitchBrain: '모델 변경',
      sourcePathPlaceholder: '로컬 폴더 또는 .zip 전체 경로 붙여넣기…',
      btnScanPath: '불러오기',
      filterAll: '전체', filterKeep: '유지', filterReview: '검토', filterDrop: '제외',
      btnKeepAll: '모두 유지', btnMultiSelect: '다중 선택', btnMultiSelectDone: '선택 완료',
      btnBatchSelectAll: '전체 선택', btnBatchUnselectAll: '선택 해제',
      btnBatchKeep: '유지', btnBatchReview: '검토', btnBatchDrop: '제외', btnBatchClear: '해제',
      btnExportNext: '패키징 후 베이스 선택 →',
      emptyCleanTitle: '위 데이터셋을 선택하거나 이미지를 드래그하세요',

      h1Models: '베이스 모델 선택',
      btnModelNext: 'GPU 선택 →',
      hfSearchPlaceholder: 'Hugging Face 모델 검색 (flux, sd3.5, anime, qwen) 또는 owner/repo 입력…',
      btnHfSearch: 'HF 검색', btnHfDirect: '직접 연결',
      catAll: '추천 전체', catFlux: 'FLUX', catSdxl: 'SDXL', catSd3: 'SD 3.5', catDit: '차세대 DiT', catSd15: 'SD 1.5', catTrending: 'HF 인기',
      srcAuto: '자동', srcMirror: 'HF 미러', srcDirect: 'HF 직연결', srcModelscope: 'ModelScope',
      btnHfToken: 'HF 토큰',
      hfTokenPlaceholder: 'hf_xxxx 토큰 입력 (승인 필요 모델 다운로드 시에만 사용)…',
      btnClearToken: '지우기',
      hfEmptyText: '일치하는 모델이 없습니다. Hugging Face owner/repo를 입력하고 "직접 연결"을 누르세요.',

      h1Platform: '플랫폼 및 GPU',
      pkgUnpacked: '미패키징 (기존 정제 패키지 사용 가능)',
      platMsTag: '무료 GPU', platMsPing: '고속', platMsTitle: 'ModelScope',
      platColabTag: '무료 / Pro', platColabPing: 'HF 직연결',
      platKaggleTag: '30시간/주', platKagglePing: 'T4 × 2',
      platAutodlTag: '종량제', platAutodlTitle: 'AutoDL 클라우드',
      platRunpodTag: '글로벌 노드', platRunpodPing: 'HF 직연결',
      platSshTag: '자체 서버', platSshPing: '완전 자동', platSshTitle: '자체 Linux / SSH',
      btnOpenBrowser: '콘솔 열기 ↗',
      summarySteps: '단계별 가이드 펼치기',
      modeAssisted: '복사 실행', modeSsh: 'SSH 자동',
      sshPlaceholder: 'SSH 주소 (예: root@host:port)',
      cardBaseIntensity: '선택 베이스 및 학습 강도',
      btnChangeModel: '변경',
      btnEnterTrain: '학습실 입장 →',
      rulerLow: '약한 적합 · 베이스 범용성 최대 유지',
      rulerMid: '균형 추천 · 화풍과 범용성의 이상적 조화',
      rulerHigh: '강한 고정 · 화풍과 구도를 정밀 재현',

      h1Train: '단계별 학습실',
      pStep0: '환경 탐지', pStep1: '엔진 설치', pStep2: '데이터 검증', pStep3: '베이스 받기', pStep4: '동적 학습', pStep5: '검수 완료',
      diagnosing: '진단 중',
      btnCode: '코드', btnHideCode: '접기', btnCopyCmd: '명령 복사', btnRunSsh: 'SSH 실행',
      stepOutputPlaceholder: '클라우드 터미널 출력을 그대로 붙여넣으세요 (정상/오류 모두 가능)…',
      btnEvaluate: '분석 후 진행', btnSimOk: '정상 예시', btnSimErr: '오류 시뮬레이션',
      telemetryTitle: '실시간 상태', telemetryPrep: '대기 중',
      odoStep: '스텝', odoLoss: 'Loss', odoNodes: '단계',
      qaUnderfit: '약함', qaSweet: '딱 좋음', qaOverfit: '과적합',
      decisionLogTitle: '의사결정 기록', waitStart: '시작 대기 중',

      h1Assets: '모델 자산',
      deployCloudTitle: '클라우드 ComfyUI', deployCloudTag: '최고 화질',
      deployLocalTitle: '로컬 Draw Things', deployLocalTag: '오프라인 지원',
      exportsTitle: '내보낸 학습 패키지',

      modalToggleStatus: '상태 전환', modalSave: '저장',
      brainEyebrow: 'CONNECT BRAIN',
      brainTitle: 'LLM 또는 구독 Harness 연결',
      brainLater: '나중에',
      brainAvailableModels: '사용 가능한 모델',
      brainNotLoggedIn: '로그인되지 않음',
      btnLoginGuide: '로그인 ↗', btnRefreshModels: '새로고침',
      cfgModelPlaceholder: '위 감지된 모델을 선택하거나 비워두어 기본값 사용',
      btnApply: '적용',
      brainMoreSection: '더 많은 AGENT 및 로컬 엔진',
      btnRescan: '다시 스캔', btnStartUsing: '시작하기',
      btnCopy: '복사', btnInstall: '원클릭 설치', btnLoginAccount: '로그인', btnDocs: '공식 ↗', btnCancel: '취소',
      bipLogSummary: '설치 로그',

      statusPending: '대기', statusPendingSub: '미분석', statusKeep: '선별 유지', statusKeepShort: '유지',
      statusReview: '검토', statusDrop: '제외', badgeGated: '승인 필요',
      gpuPending: '미탐지', countUnit: '장', scoreUnit: '점',
      selectedPrefix: '선택', langSwitchedToast: '언어가 변경되었습니다',
    },
  };

  // ==================== 动态短语映射（精准翻译动态生成的步骤/徽章/卡片文本） ====================
  const DYNAMIC_PHRASES = {
    '待检': { 'zh-TW': '待檢', en: 'Pending', es: 'Pend.', ja: '未検', ko: '대기' },
    '待分析': { 'zh-TW': '待分析', en: 'Unscored', es: 'Sin eval.', ja: '未解析', ko: '미분석' },
    '精选保留': { 'zh-TW': '精選保留', en: 'Selected', es: 'Selec.', ja: '採用済', ko: '선별 유지' },
    '保留': { 'zh-TW': '保留', en: 'Keep', es: 'Conservar', ja: '採用', ko: '유지' },
    '待复核': { 'zh-TW': '待複核', en: 'Review', es: 'Revisar', ja: '要確認', ko: '검토' },
    '剔除': { 'zh-TW': '剔除', en: 'Drop', es: 'Descartar', ja: '除外', ko: '제외' },
    '需授权': { 'zh-TW': '需授權', en: 'Gated', es: 'Restringido', ja: '認証必要', ko: '승인 필요' },
    '待探测': { 'zh-TW': '待探測', en: 'Detecting', es: 'Sin sondear', ja: '未計測', ko: '미탐지' },
    '步进准备中': { 'zh-TW': '步進準備中', en: 'Standby', es: 'En espera', ja: '準備中', ko: '대기 중' },
    '准备中': { 'zh-TW': '準備中', en: 'Standby', es: 'En espera', ja: '準備中', ko: '대기 중' },
    '就绪': { 'zh-TW': '就緒', en: 'Ready', es: 'Listo', ja: '待機中', ko: '준비됨' },
    '探测云端显卡与磁盘环境': { 'zh-TW': '探測雲端顯示卡與磁碟環境', en: 'Probe Cloud GPU & Disk Environment', es: 'Sondear GPU y disco en la nube', ja: 'クラウド GPU とディスク環境を計測', ko: '클라우드 GPU 및 디스크 환경 탐지' },
    '拉取训练引擎并对齐依赖': { 'zh-TW': '拉取訓練引擎並對齊相依套件', en: 'Install Training Engine & Dependencies', es: 'Instalar motor de entrenamiento y dependencias', ja: '学習エンジンと依存関係を導入', ko: '학습 엔진 설치 및 의존성 정렬' },
    '上传并核验清洗后数据包': { 'zh-TW': '上傳並核驗清洗後資料包', en: 'Upload & Verify Curated Dataset', es: 'Subir y verificar el dataset limpio', ja: '整理済みデータパックを検証', ko: '정제 데이터셋 업로드 및 검증' },
    '动态生成配置并启动训练': { 'zh-TW': '動態生成設定並啟動訓練', en: 'Generate Dynamic Config & Launch Run', es: 'Generar configuración y lanzar entrenamiento', ja: '設定を動的生成して学習開始', ko: '동적 설정 생성 및 학습 시작' },
    '训练进度监控与 Checkpoint 验收': { 'zh-TW': '訓練進度監控與 Checkpoint 驗收', en: 'Monitor Progress & Evaluate Checkpoints', es: 'Monitorear progreso y evaluar checkpoints', ja: '進捗監視とチェックポイント検収', ko: '학습 모니터링 및 체크포인트 검수' },
    '在云端终端运行这 1 行探测命令，然后把结果粘贴回下方': { 'zh-TW': '在雲端終端執行這 1 行探測指令，再把結果貼回下方', en: 'Run this 1-line probe command in your cloud terminal and paste the output below', es: 'Ejecuta este comando en la terminal de la nube y pega la salida abajo', ja: 'クラウド端末でこの 1 行コマンドを実行し、結果を下へ貼り付けてください', ko: '클라우드 터미널에서 이 명령어를 실행한 뒤 결과를 아래에 붙여넣으세요' },
    '运行依赖安装命令，若中途出现任何红字报错直接贴进来，系统会自动修复': { 'zh-TW': '執行相依套件安裝指令，若有報錯直接貼入，系統將自動修復', en: 'Run the setup command; paste any error output below for automatic diagnosis and repair', es: 'Ejecuta la instalación; si ocurre algún error pégalo abajo para reparación automática', ja: 'セットアップを実行し、エラーが出た場合はそのまま貼り付けて自動修復してください', ko: '설치 명령을 실행하고 오류가 나면 아래에 붙여넣어 자동 복구하세요' },
    '执行高速拉取命令，完成后粘贴结果': { 'zh-TW': '執行高速拉取指令，完成後貼上結果', en: 'Run the high-speed download command and paste the output when finished', es: 'Ejecuta la descarga rápida y pega el resultado al terminar', ja: '高速ダウンロードを実行し、完了後に結果を貼り付けてください', ko: '고속 다운로드 명령을 실행하고 완료 결과를 붙여넣으세요' },
    '一键写入动态配置并正式开训': { 'zh-TW': '一鍵寫入動態設定並正式開訓', en: 'Write adaptive YAML config and launch training', es: 'Escribir configuración YAML adaptativa e iniciar entrenamiento', ja: '動的 YAML を書き出して学習を開始', ko: '동적 YAML을 저장하고 학습 시작' },
    '已安装': { 'zh-TW': '已安裝', en: 'Installed', es: 'Instalado', ja: '導入済', ko: '설치됨' },
    '未安装': { 'zh-TW': '未安裝', en: 'Not installed', es: 'No instalado', ja: '未導入', ko: '미설치' },
    '未检测到': { 'zh-TW': '未偵測到', en: 'Not detected', es: 'No detectado', ja: '未検出', ko: '미감지' },
    '已接入': { 'zh-TW': '已接入', en: 'Connected', es: 'Conectado', ja: '接続中', ko: '연결됨' },
    '已连接 ✓': { 'zh-TW': '已連接 ✓', en: 'Connected ✓', es: 'Conectado ✓', ja: '接続済 ✓', ko: '연결됨 ✓' },
    '接入': { 'zh-TW': '接入', en: 'Connect', es: 'Conectar', ja: '接続', ko: '연결' },
    '连接': { 'zh-TW': '連接', en: 'Connect', es: 'Conectar', ja: '接続', ko: '연결' },
    '安装': { 'zh-TW': '安裝', en: 'Install', es: 'Instalar', ja: '導入', ko: '설치' },
    '切换': { 'zh-TW': '切換', en: 'Switch', es: 'Cambiar', ja: '切替', ko: '전환' },
    '探测': { 'zh-TW': '探測', en: 'Fetch', es: 'Detectar', ja: '取得', ko: '감지' },
    '探测可用模型': { 'zh-TW': '探測可用模型', en: 'Fetch Models', es: 'Detectar Modelos', ja: 'モデル取得', ko: '모델 감지' },
    '探测中…': { 'zh-TW': '探測中…', en: 'Fetching…', es: 'Detectando…', ja: '取得中…', ko: '감지 중…' },
    '刷新中…': { 'zh-TW': '重新整理中…', en: 'Refreshing…', es: 'Actualizando…', ja: '更新中…', ko: '새로고침 중…' },
    '并行扫描中…': { 'zh-TW': '平行掃描中…', en: 'Scanning…', es: 'Escaneando…', ja: 'スキャン中…', ko: '스캔 중…' },
    '我已登录，刷新模型': { 'zh-TW': '我已登入，重新整理模型', en: 'Signed In · Refresh', es: 'Ya accedí · Actualizar', ja: 'ログイン済・更新', ko: '로그인 완료 · 새로고침' },
    '重新扫描本机 CLI': { 'zh-TW': '重新掃描本機 CLI', en: 'Rescan CLI', es: 'Reescanear CLI', ja: '再スキャン', ko: 'CLI 다시 스캔' },
    '已安装 · 待登录账号': { 'zh-TW': '已安裝 · 待登入帳號', en: 'Installed · Sign In', es: 'Instalado · Acceder', ja: '導入済 · 要ログイン', ko: '설치됨 · 로그인 필요' },
    '已就绪 · 默认订阅模型': { 'zh-TW': '已就緒 · 預設訂閱模型', en: 'Ready · Default Model', es: 'Listo · Modelo Predet.', ja: '準備完了 · 既定モデル', ko: '준비됨 · 기본 모델' },
    '已安装 · 未拉模型': { 'zh-TW': '已安裝 · 未拉模型', en: 'Installed · No Models', es: 'Instalado · Sin Modelos', ja: '導入済 · モデル未取得', ko: '설치됨 · 모델 없음' },
    '已安装 · 未启动': { 'zh-TW': '已安裝 · 未啟動', en: 'Installed · Stopped', es: 'Instalado · Detenido', ja: '導入済 · 未起動', ko: '설치됨 · 미실행' },
    '可配置': { 'zh-TW': '可設定', en: 'Configurable', es: 'Configurable', ja: '設定可能', ko: '설정 가능' },
    '随时可用': { 'zh-TW': '隨時可用', en: 'Always Ready', es: 'Siempre Listo', ja: '常時利用可', ko: '항상 사용 가능' },
    '默认（沿用订阅配置）': { 'zh-TW': '預設（沿用訂閱設定）', en: 'Default (Subscription)', es: 'Predeterminado (Suscripción)', ja: '既定（サブスク設定）', ko: '기본값 (구독 설정)' },
    'Ollama 本地模型': { 'zh-TW': 'Ollama 本地模型', en: 'Ollama Local', es: 'Ollama Local', ja: 'Ollama ローカル', ko: 'Ollama 로컬' },
    '通用 API': { 'zh-TW': '通用 API', en: 'Generic API', es: 'API Genérica', ja: '汎用 API', ko: '범용 API' },
    '自定义 CLI': { 'zh-TW': '自訂 CLI', en: 'Custom CLI', es: 'CLI Personalizado', ja: 'カスタム CLI', ko: '사용자 지정 CLI' },
    '内置本地引擎': { 'zh-TW': '內置本地引擎', en: 'Built-in Local', es: 'Motor Local', ja: '内蔵ローカル', ko: '내장 로컬 엔진' },
    '内置零成本本地引擎': { 'zh-TW': '內置零成本本地引擎', en: 'Built-in Local Engine', es: 'Motor Local Integrado', ja: '内蔵ローカルエンジン', ko: '내장 로컬 엔진' },
    '纯本地零成本引擎，无需选择模型': {
      'zh-TW': '純本地零成本引擎，無需選擇模型',
      en: 'Zero-cost local engine — no model selection required',
      es: 'Motor local gratuito — sin selección de modelo',
      ja: 'ローカル無料エンジン（モデル選択不要）',
      ko: '무료 로컬 엔진 (모델 선택 불필요)',
    },
    '可填写自定义 CLI 模板与模型名': {
      'zh-TW': '可填寫自訂 CLI 範本與模型名稱',
      en: 'Enter a custom CLI command template and model name',
      es: 'Configura una plantilla CLI personalizada y nombre de modelo',
      ja: 'カスタム CLI テンプレートとモデル名を指定できます',
      ko: '사용자 지정 CLI 템플릿과 모델 이름을 입력하세요',
    },
    '填入 Base URL 和 API Key 后，点击「探测可用模型」自动拉取': {
      'zh-TW': '填入 Base URL 和 API Key 後，點擊「探測可用模型」自動拉取',
      en: 'Enter Base URL & API Key, then click Fetch to load available models',
      es: 'Ingresa Base URL y API Key y pulsa Detectar para listar modelos',
      ja: 'Base URL と API Key を入力し「取得」でモデル一覧を読み込みます',
      ko: 'Base URL과 API Key 입력 후 「감지」를 눌러 모델 목록을 불러오세요',
    },
    '填入 Base URL 与 API Key 后点击「探测可用模型」拉取真实模型列表，或直接在下方输入模型 ID。': {
      'zh-TW': '填入 Base URL 與 API Key 後點擊「探測可用模型」拉取真實模型列表，或直接在下方輸入模型 ID。',
      en: 'Enter Base URL & API Key and click Fetch to load models, or type a model ID below.',
      es: 'Ingresa Base URL y API Key para cargar modelos, o escribe el ID abajo.',
      ja: 'Base URL と API Key を入力して取得するか、下にモデル ID を直接入力してください。',
      ko: 'Base URL과 API Key를 입력해 모델을 불러오거나 아래에 모델 ID를 직접 입력하세요.',
    },
    '本机尚未拉取 Ollama 模型（可运行 ollama pull qwen2.5vl）': {
      'zh-TW': '本機尚未拉取 Ollama 模型（可執行 ollama pull qwen2.5vl）',
      en: 'No local Ollama models found (run `ollama pull qwen2.5vl`)',
      es: 'Sin modelos Ollama locales (ejecuta `ollama pull qwen2.5vl`)',
      ja: 'Ollama モデル未取得（`ollama pull qwen2.5vl` で追加可能）',
      ko: '로컬 Ollama 모델 없음 (`ollama pull qwen2.5vl` 실행)',
    },
    '已安装 · 请在 LM Studio 开启 Local Server': {
      'zh-TW': '已安裝 · 請在 LM Studio 開啟 Local Server',
      en: 'Installed · Enable Local Server in LM Studio',
      es: 'Instalado · Activa Local Server en LM Studio',
      ja: '導入済 · LM Studio で Local Server を起動してください',
      ko: '설치됨 · LM Studio에서 Local Server를 켜세요',
    },
    '已登录 Claude Code（支持订阅别名与自定义模型）': {
      'zh-TW': '已登入 Claude Code（支援訂閱別名與自訂模型）',
      en: 'Signed in to Claude Code (subscription aliases & custom models)',
      es: 'Sesión activa en Claude Code (alias y modelos personalizados)',
      ja: 'Claude Code ログイン済（サブスク別名・カスタム対応）',
      ko: 'Claude Code 로그인됨 (구독 별칭 및 사용자 지정 모델 지원)',
    },
    '已登录 Gemini CLI（留空自动使用当前 Google 账号默认模型）': {
      'zh-TW': '已登入 Gemini CLI（留空自動使用目前 Google 帳號預設模型）',
      en: 'Signed in to Gemini CLI (leave blank for default account model)',
      es: 'Sesión activa en Gemini CLI (vacío usa el modelo predeterminado)',
      ja: 'Gemini CLI ログイン済（空欄で既定モデルを使用）',
      ko: 'Gemini CLI 로그인됨 (비워두면 계정 기본 모델 사용)',
    },
    '已检测到 Codex CLI（首次运行 codex 登录后会自动同步订阅模型列表）': {
      'zh-TW': '已偵測到 Codex CLI（首次執行 codex 登入後會自動同步訂閱模型列表）',
      en: 'Codex CLI detected (run `codex` once to sync subscription models)',
      es: 'Codex CLI detectado (inicia sesión con `codex` para sincronizar modelos)',
      ja: 'Codex CLI 検出済（`codex` でログインするとモデルが同期されます）',
      ko: 'Codex CLI 감지됨 (`codex` 로그인 후 구독 모델 자동 동기화)',
    },
    '已检测到 Cursor Agent（留空使用当前账号默认模型）': {
      'zh-TW': '已偵測到 Cursor Agent（留空使用目前帳號預設模型）',
      en: 'Cursor Agent detected (leave blank for default model)',
      es: 'Cursor Agent detectado (vacío usa modelo predeterminado)',
      ja: 'Cursor Agent 検出済（空欄で既定モデルを使用）',
      ko: 'Cursor Agent 감지됨 (비워두면 기본 모델 사용)',
    },
    '已检测到 OpenCode（留空使用默认配置模型）': {
      'zh-TW': '已偵測到 OpenCode（留空使用預設設定模型）',
      en: 'OpenCode detected (leave blank for default configured model)',
      es: 'OpenCode detectado (vacío usa el modelo configurado)',
      ja: 'OpenCode 検出済（空欄で既定設定モデルを使用）',
      ko: 'OpenCode 감지됨 (비워두면 기본 설정 모델 사용)',
    },
    '已检测到 Qwen Code（留空使用当前账号默认模型）': {
      'zh-TW': '已偵測到 Qwen Code（留空使用目前帳號預設模型）',
      en: 'Qwen Code detected (leave blank for default model)',
      es: 'Qwen Code detectado (vacío usa el modelo predeterminado)',
      ja: 'Qwen Code 検出済（空欄で既定モデルを使用）',
      ko: 'Qwen Code 감지됨 (비워두면 기본 모델 사용)',
    },
    '已检测到 Copilot CLI（沿用当前 GitHub 订阅默认模型）': {
      'zh-TW': '已偵測到 Copilot CLI（沿用目前 GitHub 訂閱預設模型）',
      en: 'Copilot CLI detected (uses default GitHub subscription model)',
      es: 'Copilot CLI detectado (usa modelo predeterminado de GitHub)',
      ja: 'Copilot CLI 検出済（GitHub サブスク既定モデルを使用）',
      ko: 'Copilot CLI 감지됨 (GitHub 구독 기본 모델 사용)',
    },
    '尚未完成 Antigravity CLI 登录 — 请点击「打开登录向导（agy）」完成后点刷新读取模型': {
      'zh-TW': '尚未完成 Antigravity CLI 登入 — 請點擊「開啟登入精靈（agy）」完成後點重新整理讀取模型',
      en: 'Antigravity CLI not signed in — click Sign In (agy), then Refresh',
      es: 'Antigravity CLI sin sesión — pulsa Iniciar Sesión (agy) y luego Actualizar',
      ja: 'Antigravity CLI 未ログイン — ログイン（agy）完了後に更新してください',
      ko: 'Antigravity CLI 미로그인 — 로그인(agy) 완료 후 새로고침하세요',
    },
    '暂未从 agy models 读取到模型列表，请点击「重新扫描本机 CLI」重试': {
      'zh-TW': '暫未從 agy models 讀取到模型列表，請點擊「重新掃描本機 CLI」重試',
      en: 'No models returned by `agy models` — click Rescan CLI to retry',
      es: '`agy models` no devolvió modelos — pulsa Reescanear CLI',
      ja: '`agy models` から一覧を取得できませんでした — 再スキャンしてください',
      ko: '`agy models`에서 목록을 읽지 못했습니다 — CLI 다시 스캔을 눌러주세요',
    },
    '已安装 Claude Code，尚未登录 Claude 账号 — 请先点击「打开登录向导」完成浏览器授权': {
      'zh-TW': '已安裝 Claude Code，尚未登入 Claude 帳號 — 請先點擊「開啟登入精靈」完成瀏覽器授權',
      en: 'Claude Code installed, not signed in — click Sign In to authorize in browser',
      es: 'Claude Code instalado sin sesión — pulsa Iniciar Sesión para autorizar',
      ja: 'Claude Code 導入済（未ログイン）— ログインからブラウザ認証を完了してください',
      ko: 'Claude Code 설치됨(미로그인) — 로그인을 눌러 브라우저 인증을 완료하세요',
    },
    '已安装 Gemini CLI，尚未登录 Google 账号 — 请先点击「打开登录向导」完成浏览器授权': {
      'zh-TW': '已安裝 Gemini CLI，尚未登入 Google 帳號 — 請先點擊「開啟登入精靈」完成瀏覽器授權',
      en: 'Gemini CLI installed, not signed in — click Sign In to authorize Google account',
      es: 'Gemini CLI instalado sin sesión — pulsa Iniciar Sesión para autorizar Google',
      ja: 'Gemini CLI 導入済（未ログイン）— ログインから Google 認証を完了してください',
      ko: 'Gemini CLI 설치됨(미로그인) — 로그인을 눌러 Google 계정을 인증하세요',
    },
    '点选检测到的模型，或留空沿用默认配置': {
      'zh-TW': '點選偵測到的模型，或留空沿用預設設定',
      en: 'Pick a detected model, or leave blank to use default',
      es: 'Elige un modelo detectado o déjalo vacío para el predeterminado',
      ja: '検出モデルを選択するか、空欄で既定を使用します',
      ko: '감지된 모델을 선택하거나 비워두어 기본값을 사용하세요',
    },
    '请从上方点选具体 Antigravity 模型': {
      'zh-TW': '請從上方點選具體 Antigravity 模型',
      en: 'Select a specific Antigravity model above',
      es: 'Elige un modelo específico de Antigravity arriba',
      ja: '上のリストから Antigravity モデルを選択してください',
      ko: '위 목록에서 구체적인 Antigravity 모델을 선택하세요',
    },
    '留空使用默认，或点选上方检测到的真实模型': {
      'zh-TW': '留空使用預設，或點選上方偵測到的真實模型',
      en: 'Pick a detected model above, or leave blank for default',
      es: 'Elige un modelo arriba o déjalo vacío para el predeterminado',
      ja: '上の検出モデルを選択、または空欄で既定を使用',
      ko: '위 감지된 모델을 선택하거나 비워두어 기본값 사용',
    },
    'Ollama 服务地址': { 'zh-TW': 'Ollama 服務位址', en: 'Ollama Server URL', es: 'URL del Servidor Ollama', ja: 'Ollama サーバー URL', ko: 'Ollama 서버 주소' },
    '自定义 CLI 模板，如 openclaw ask -m "{model}" "{prompt}"': {
      'zh-TW': '自訂 CLI 範本，如 openclaw ask -m "{model}" "{prompt}"',
      en: 'Custom CLI template, e.g. openclaw ask -m "{model}" "{prompt}"',
      es: 'Plantilla CLI, ej. openclaw ask -m "{model}" "{prompt}"',
      ja: 'カスタム CLI テンプレート（例: openclaw ask -m "{model}" "{prompt}"）',
      ko: '사용자 지정 CLI 템플릿 (예: openclaw ask -m "{model}" "{prompt}")',
    },
    '复制命令去终端安装': { 'zh-TW': '複製指令去終端安裝', en: 'Copy Install Command', es: 'Copiar Comando', ja: 'コマンドをコピー', ko: '설치 명령 복사' },
    '前往官网下载安装 ↗': { 'zh-TW': '前往官網下載安裝 ↗', en: 'Download from Website ↗', es: 'Descargar en Web ↗', ja: '公式サイトから入手 ↗', ko: '공식 웹사이트에서 다운로드 ↗' },
    '安装完成 ✓': { 'zh-TW': '安裝完成 ✓', en: 'Installed ✓', es: 'Instalado ✓', ja: '導入完了 ✓', ko: '설치 완료 ✓' },
    '重试一键安装': { 'zh-TW': '重試一鍵安裝', en: 'Retry Install', es: 'Reintentar', ja: '再試行', ko: '설치 재시도' },
    '读取中…': { 'zh-TW': '讀取中…', en: 'Loading…', es: 'Cargando…', ja: '読込中…', ko: '불러오는 중…' },
    '建议剔除': { 'zh-TW': '建議剔除', en: 'Drop', es: 'Descartar', ja: '除外推奨', ko: '제외 권장' },
    '接入模型': { 'zh-TW': '接入模型', en: 'Connect AI', es: 'Conectar IA', ja: 'AI 接続', ko: 'AI 연결' },
    '内置引擎': { 'zh-TW': '內置引擎', en: 'Built-in Engine', es: 'Motor Local', ja: '内蔵エンジン', ko: '내장 엔진' },
    '等待修复': { 'zh-TW': '等待修復', en: 'Needs Fix', es: 'Requiere Fix', ja: '修復待ち', ko: '복구 필요' },
    '已完成': { 'zh-TW': '已完成', en: 'Completed', es: 'Completado', ja: '完了', ko: '완료됨' },
    '训练中': { 'zh-TW': '訓練中', en: 'Training', es: 'Entrenando', ja: '学習中', ko: '학습 중' },
    '当前': { 'zh-TW': '目前', en: 'Active', es: 'Activo', ja: '現在', ko: '진행 중' },
    '待决策': { 'zh-TW': '待決策', en: 'Queued', es: 'En cola', ja: '待機', ko: '대기' },
    '已通过': { 'zh-TW': '已通過', en: 'Passed', es: 'Listo', ja: '完了', ko: '완료' },
    '待修复': { 'zh-TW': '待修復', en: 'Fix Needed', es: 'Corregir', ja: '要修復', ko: '복구 필요' },
    '12h / 次': { 'zh-TW': '12h / 次', en: '12h / run', es: '12h / sesión', ja: '12h / 回', ko: '12시간 / 회' },
    'DiT / 中文': { 'zh-TW': 'DiT / 中文', en: 'DiT / ZH', es: 'DiT / ZH', ja: 'DiT / 中国語', ko: 'DiT / 중문' },
    'Kolors 可图': { 'zh-TW': 'Kolors 可圖', en: 'Kolors', es: 'Kolors', ja: 'Kolors', ko: 'Kolors' },
    '复制路径': { 'zh-TW': '複製路徑', en: 'Copy Path', es: 'Copiar Ruta', ja: 'パスをコピー', ko: '경로 복사' },
    '暂无新导出的训练包。完成阶段 01 清洗并点击“打包精选”后会自动出现在这里。': {
      'zh-TW': '暫無新匯出的訓練包。完成階段 01 清洗並點擊「打包精選」後會自動出現在這裡。',
      en: 'No exported packages yet. Finish Stage 01 curation and pack selected images to see them here.',
      es: 'Aún no hay paquetes exportados. Completa la etapa 01 y empaqueta tus imágenes para verlos aquí.',
      ja: '書き出し済みパックはまだありません。01 で素材整理を完了して梱包するとここに表示されます。',
      ko: '내보낸 학습 패키지가 없습니다. 01단계 정제를 마치고 패키징하면 여기에 표시됩니다.',
    },
    '魔搭 ModelScope（免费实例）': { 'zh-TW': '魔搭 ModelScope（免費實例）', en: 'ModelScope (Free GPU)', es: 'ModelScope (GPU Gratis)', ja: 'ModelScope（無料 GPU）', ko: 'ModelScope (무료 GPU)' },
    '魔搭 ModelScope': { 'zh-TW': '魔搭 ModelScope', en: 'ModelScope', es: 'ModelScope', ja: 'ModelScope', ko: 'ModelScope' },
    'Google Colab（免费 T4 / Pro）': { 'zh-TW': 'Google Colab（免費 T4 / Pro）', en: 'Google Colab (Free T4 / Pro)', es: 'Google Colab (T4 Gratis / Pro)', ja: 'Google Colab（無料 T4 / Pro）', ko: 'Google Colab (무료 T4 / Pro)' },
    'Google Colab（海外免费 / Pro）': { 'zh-TW': 'Google Colab（海外免費 / Pro）', en: 'Google Colab (Free / Pro)', es: 'Google Colab (Gratis / Pro)', ja: 'Google Colab（無料 / Pro）', ko: 'Google Colab (무료 / Pro)' },
    'Kaggle Notebooks（免费双 T4）': { 'zh-TW': 'Kaggle Notebooks（免費雙 T4）', en: 'Kaggle Notebooks (Free 2× T4)', es: 'Kaggle Notebooks (2× T4 Gratis)', ja: 'Kaggle Notebooks（無料 T4×2）', ko: 'Kaggle Notebooks (무료 T4×2)' },
    'Kaggle Notebooks（每周免费 30 小时）': { 'zh-TW': 'Kaggle Notebooks（每週免費 30 小時）', en: 'Kaggle Notebooks (30h/wk Free)', es: 'Kaggle Notebooks (30h/sem Gratis)', ja: 'Kaggle Notebooks（週 30 時間無料）', ko: 'Kaggle Notebooks (주 30시간 무료)' },
    'AutoDL 弹性算力': { 'zh-TW': 'AutoDL 彈性算力', en: 'AutoDL Cloud', es: 'AutoDL Cloud', ja: 'AutoDL Cloud', ko: 'AutoDL 클라우드' },
    'AutoDL 算力云': { 'zh-TW': 'AutoDL 算力雲', en: 'AutoDL Cloud', es: 'AutoDL Cloud', ja: 'AutoDL Cloud', ko: 'AutoDL 클라우드' },
    'RunPod 云算力': { 'zh-TW': 'RunPod 雲算力', en: 'RunPod Cloud', es: 'RunPod Cloud', ja: 'RunPod クラウド', ko: 'RunPod 클라우드' },
    'RunPod 云端 GPU': { 'zh-TW': 'RunPod 雲端 GPU', en: 'RunPod Cloud GPU', es: 'RunPod GPU en la Nube', ja: 'RunPod クラウド GPU', ko: 'RunPod 클라우드 GPU' },
    '自有 Linux / SSH 服务器': { 'zh-TW': '自有 Linux / SSH 伺服器', en: 'Self-Hosted Linux / SSH', es: 'Servidor Propio Linux / SSH', ja: '自社 Linux / SSH サーバー', ko: '자체 Linux / SSH 서버' },
    '未选择基座': { 'zh-TW': '未選擇基座', en: 'No base selected', es: 'Sin base elegida', ja: 'ベース未選択', ko: '베이스 미선택' },
    '尚未选择基座': { 'zh-TW': '尚未選擇基座', en: 'No Base Model Selected', es: 'Ningún modelo base elegido', ja: 'ベースモデル未選択', ko: '베이스 모델 미선택' },
    '未选基座': { 'zh-TW': '未選基座', en: 'No Base', es: 'Sin Base', ja: '未選択', ko: '베이스 미선택' },
    '去选基座': { 'zh-TW': '去選基座', en: 'Choose Base', es: 'Elegir Base', ja: 'ベースを選ぶ', ko: '베이스 선택' },
    '待导入': { 'zh-TW': '待匯入', en: 'Not loaded', es: 'Sin datos', ja: '未読込', ko: '미불러옴' },
    '未设触发词': { 'zh-TW': '未設觸發詞', en: 'No trigger', es: 'Sin trigger', ja: 'トリガー未設定', ko: '트리거 미설정' },
    '请先前往「02 基座」挑选或检索 Hugging Face 模型': {
      'zh-TW': '請先前往「02 基座」挑選或檢索 Hugging Face 模型',
      en: 'Go to "02 Base" to choose or search a Hugging Face model',
      es: 'Ve a "02 Base" para elegir o buscar un modelo de Hugging Face',
      ja: '「02 ベース」で Hugging Face モデルを選択または検索してください',
      ko: '"02 베이스"에서 Hugging Face 모델을 선택하거나 검색하세요',
    },
    '拉取基座权重（尚未选择基座）': {
      'zh-TW': '拉取基座權重（尚未選擇基座）',
      en: 'Fetch Base Weights (No Base Selected)',
      es: 'Descargar Base (Sin modelo seleccionado)',
      ja: 'ベース重みの取得（未選択）',
      ko: '베이스 가중치 받기 (베이스 미선택)',
    },
    '动态生成配置并启动训练（尚未选择基座）': {
      'zh-TW': '動態生成設定並啟動訓練（尚未選擇基座）',
      en: 'Generate Config & Launch (No Base Selected)',
      es: 'Generar config y lanzar (Sin base)',
      ja: '設定生成と学習開始（ベース未選択）',
      ko: '설정 생성 및 학습 시작 (베이스 미선택)',
    },
    '请先前往「02 基座」页面选择或检索一个 Hugging Face 基座模型': {
      'zh-TW': '請先前往「02 基座」頁面選擇或檢索一個 Hugging Face 基座模型',
      en: 'Please open "02 Base" first to select or search a Hugging Face base model',
      es: 'Abre primero "02 Base" para seleccionar o buscar un modelo base de Hugging Face',
      ja: '先に「02 ベース」画面で Hugging Face のベースモデルを選択してください',
      ko: '먼저 "02 베이스" 화면에서 Hugging Face 베이스 모델을 선택하세요',
    },
    '请先前往「02 基座」页面选择基座模型，再回来生成动态开训命令': {
      'zh-TW': '請先前往「02 基座」頁面選擇基座模型，再回來生成動態開訓指令',
      en: 'Select a base model in "02 Base" first, then return to generate the training command',
      es: 'Elige primero un modelo en "02 Base" y regresa para generar el comando de entrenamiento',
      ja: '先に「02 ベース」でモデルを選択してから、動的学習コマンドを生成してください',
      ko: '먼저 "02 베이스"에서 베이스 모델을 선택한 뒤 동적 학습 명령을 생성하세요',
    },
  };

  let currentLang = (() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && LANG_MAP[saved]) return saved;
    } catch (_) {}
    return 'zh-CN';
  })();

  const listeners = new Set();

  function t(key) {
    const pack = DICT[currentLang] || DICT['zh-CN'];
    return pack[key] ?? DICT['zh-CN'][key] ?? key;
  }

  function translateText(raw) {
    if (!raw || currentLang === 'zh-CN') return raw;
    const trimmed = String(raw).trim();
    if (!trimmed) return raw;
    if (DYNAMIC_PHRASES[trimmed] && DYNAMIC_PHRASES[trimmed][currentLang]) {
      return DYNAMIC_PHRASES[trimmed][currentLang];
    }
    // 规则模板：如 "48 张" / "88 分" / "已选 3" / "拉取基座权重 · Qwen-Image" / "已载入 48 张素材"
    let m;
    if ((m = trimmed.match(/^(\d+)\s*张$/))) {
      return currentLang === 'zh-TW' ? `${m[1]} 張`
        : currentLang === 'ja' ? `${m[1]} 枚`
        : currentLang === 'ko' ? `${m[1]} 장`
        : `${m[1]} ${t('countUnit')}`;
    }
    if ((m = trimmed.match(/^(\d+)\s*分$/))) {
      return currentLang === 'zh-TW' ? `${m[1]} 分`
        : currentLang === 'ja' ? `${m[1]} 点`
        : currentLang === 'ko' ? `${m[1]} 점`
        : `${m[1]} ${t('scoreUnit')}`;
    }
    if ((m = trimmed.match(/^已(?:框)?选\s*(\d+)(?:\s*\/\s*(\d+))?(?:\s*张)?$/))) {
      return m[2] ? `${t('selectedPrefix')} ${m[1]} / ${m[2]}` : `${t('selectedPrefix')} ${m[1]}`;
    }
    if ((m = trimmed.match(/^已全部保留\s*\((\d+)\s*张\)$/))) {
      return ({
        'zh-TW': `已全部保留 (${m[1]} 張)`,
        en: `Kept All (${m[1]})`,
        es: `Todo conservado (${m[1]})`,
        ja: `すべて採用済 (${m[1]} 枚)`,
        ko: `모두 유지됨 (${m[1]}장)`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^拉取基座权重\s*·\s*(.+)$/))) {
      const prefix = { 'zh-TW': '拉取基座權重', en: 'Fetch Base Weights', es: 'Descargar Base', ja: 'ベース取得', ko: '베이스 받기' }[currentLang] || 'Fetch Base';
      return `${prefix} · ${m[1]}`;
    }
    if ((m = trimmed.match(/^已载入\s*(\d+)\s*张素材$/))) {
      const map = {
        'zh-TW': `已載入 ${m[1]} 張素材`,
        en: `Loaded ${m[1]} images`,
        es: `${m[1]} imágenes cargadas`,
        ja: `${m[1]} 枚の素材を読込済`,
        ko: `이미지 ${m[1]}장 로드됨`,
      };
      return map[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^已选基座：(.+)$/))) {
      const map = {
        'zh-TW': `已選基座：${m[1]}`,
        en: `Base: ${m[1]}`,
        es: `Base: ${m[1]}`,
        ja: `ベース：${m[1]}`,
        ko: `베이스: ${m[1]}`,
      };
      return map[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^第\s*(\d+)\s*步：(.+)$/))) {
      const inner = translateText(m[2]);
      const map = {
        'zh-TW': `第 ${m[1]} 步：${inner}`,
        en: `Step ${m[1]}: ${inner}`,
        es: `Paso ${m[1]}: ${inner}`,
        ja: `ステップ ${m[1]}：${inner}`,
        ko: `${m[1]}단계: ${inner}`,
      };
      return map[currentLang] || trimmed;
    }
    // Brain Hub 动态状态 / 模型数量 / 底部摘要
    if ((m = trimmed.match(/^已就绪\s*·\s*(\d+)\s*个订阅模型$/))) {
      return ({
        'zh-TW': `已就緒 · ${m[1]} 個訂閱模型`,
        en: `Ready · ${m[1]} models`,
        es: `Listo · ${m[1]} modelos`,
        ja: `準備完了 · ${m[1]} モデル`,
        ko: `준비됨 · ${m[1]}개 모델`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^运行中\s*·\s*(\d+)\s*个模型$/))) {
      return ({
        'zh-TW': `運行中 · ${m[1]} 個模型`,
        en: `Running · ${m[1]} models`,
        es: `Activo · ${m[1]} modelos`,
        ja: `稼働中 · ${m[1]} モデル`,
        ko: `실행 중 · ${m[1]}개 모델`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^已安装\s*·\s*(\d+)\s*个本地模型$/))) {
      return ({
        'zh-TW': `已安裝 · ${m[1]} 個本地模型`,
        en: `Installed · ${m[1]} local`,
        es: `Instalado · ${m[1]} locales`,
        ja: `導入済 · ${m[1]} ローカル`,
        ko: `설치됨 · 로컬 ${m[1]}개`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^发现\s*(\d+)\s*个本地模型$/))) {
      return ({
        'zh-TW': `發現 ${m[1]} 個本地模型`,
        en: `Found ${m[1]} local models`,
        es: `${m[1]} modelos locales`,
        ja: `ローカル ${m[1]} モデル検出`,
        ko: `로컬 모델 ${m[1]}개 감지`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^已自动(?:读取|检测到)(?:本机\s*)?(.+?)\s*(?:可用|订阅|配置)?模型（(\d+)\s*个）$/))) {
      return ({
        'zh-TW': `已自動讀取本機 ${m[1]} 可用模型（${m[2]} 個）`,
        en: `Detected ${m[2]} local ${m[1]} models`,
        es: `${m[2]} modelos locales de ${m[1]} detectados`,
        ja: `本機 ${m[1]} モデルを ${m[2]} 件自動検出`,
        ko: `로컬 ${m[1]} 모델 ${m[2]}개 자동 감지`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^已登录\s*Gemini CLI\s*·\s*自动识别当前版本可用模型（(\d+)\s*个）$/))) {
      return ({
        'zh-TW': `已登入 Gemini CLI · 自動識別目前版本可用模型（${m[1]} 個）`,
        en: `Signed in to Gemini CLI · ${m[1]} models detected`,
        es: `Sesión en Gemini CLI · ${m[1]} modelos detectados`,
        ja: `Gemini CLI ログイン済 · ${m[1]} モデルを自動検出`,
        ko: `Gemini CLI 로그인됨 · ${m[1]}개 모델 자동 감지`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^已实时拉取接口可用模型（(\d+)\s*个）$/))) {
      return ({
        'zh-TW': `已即時拉取介面可用模型（${m[1]} 個）`,
        en: `Fetched ${m[1]} models from API`,
        es: `${m[1]} modelos obtenidos de la API`,
        ja: `API から ${m[1]} モデルをリアルタイム取得`,
        ko: `API에서 ${m[1]}개 모델 실시간 불러옴`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^未安装\s*(.+)$/))) {
      return ({
        'zh-TW': `未安裝 ${m[1]}`,
        en: `${m[1]} not installed`,
        es: `${m[1]} no instalado`,
        ja: `${m[1]} 未導入`,
        ko: `${m[1]} 미설치`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^(?:当前已接入|已接入)：(.+)$/))) {
      let body = m[1]
        .replace(/内置零成本本地引擎|内置本地引擎|内置引擎/g, s => translateText(s))
        .replace(/（默认模型）/g, ({ 'zh-TW': '（預設模型）', en: ' (Default)', es: ' (Predet.)', ja: '（既定モデル）', ko: ' (기본 모델)' })[currentLang] || '');
      return ({
        'zh-TW': `目前已接入：${body}`,
        en: `Connected: ${body}`,
        es: `Conectado: ${body}`,
        ja: `接続中：${body}`,
        ko: `현재 연결됨: ${body}`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^当前回退：(.+)$/))) {
      let body = m[1]
        .replace(/内置零成本本地引擎|内置本地引擎|内置引擎/g, s => translateText(s))
        .replace(/尚未安装/g, translateText('未安装'))
        .replace(/待登录/g, ({ 'zh-TW': '待登入', en: 'Sign in needed', es: 'Sin sesión', ja: '要ログイン', ko: '로그인 필요' })[currentLang] || 'Sign in')
        .replace(/未就绪/g, ({ 'zh-TW': '未就緒', en: 'Not ready', es: 'No listo', ja: '未準備', ko: '준비 안 됨' })[currentLang] || 'Not ready');
      return ({
        'zh-TW': `目前回退：${body}`,
        en: `Fallback: ${body}`,
        es: `Respaldo: ${body}`,
        ja: `フォールバック：${body}`,
        ko: `대체 사용: ${body}`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^(.+?)\s*已安装，还差最后一步：完成终端登录以同步可用模型$/))) {
      return ({
        'zh-TW': `${m[1]} 已安裝，還差最後一步：完成終端登入以同步可用模型`,
        en: `${m[1]} installed — complete terminal sign-in to sync models`,
        es: `${m[1]} instalado — inicia sesión en terminal para sincronizar modelos`,
        ja: `${m[1]} 導入済 — 端末でログインするとモデルが同期されます`,
        ko: `${m[1]} 설치됨 — 터미널 로그인을 완료해 모델을 동기화하세요`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^打开登录向导（(.+?)）↗$/))) {
      return ({
        'zh-TW': `開啟登入精靈（${m[1]}）↗`,
        en: `Open Sign-In (${m[1]}) ↗`,
        es: `Abrir Acceso (${m[1]}) ↗`,
        ja: `ログインを起動（${m[1]}）↗`,
        ko: `로그인 열기 (${m[1]}) ↗`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^本机尚未安装\s*(.+?)，是否一键安装？$/))) {
      return ({
        'zh-TW': `本機尚未安裝 ${m[1]}，是否一鍵安裝？`,
        en: `${m[1]} is not installed. Install it in one click?`,
        es: `${m[1]} no está instalado. ¿Instalar en un clic?`,
        ja: `${m[1]} は未導入です。ワンクリックで導入しますか？`,
        ko: `${m[1]}이(가) 설치되어 있지 않습니다. 원클릭으로 설치할까요?`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^一键安装\s*(.+?)\s*并接入$/))) {
      return ({
        'zh-TW': `一鍵安裝 ${m[1]} 並接入`,
        en: `Install & Connect ${m[1]}`,
        es: `Instalar y Conectar ${m[1]}`,
        ja: `${m[1]} を導入して接続`,
        ko: `${m[1]} 설치 및 연결`,
      })[currentLang] || trimmed;
    }
    if ((m = trimmed.match(/^正在安装\s*(.+?)…$/))) {
      return ({
        'zh-TW': `正在安裝 ${m[1]}…`,
        en: `Installing ${m[1]}…`,
        es: `Instalando ${m[1]}…`,
        ja: `${m[1]} をインストール中…`,
        ko: `${m[1]} 설치 중…`,
      })[currentLang] || trimmed;
    }
    return raw;
  }

  // 安全更新元素文字（保留 .lg-canvas / .orb-canvas / 子图标元素，绝不破坏 WebGL2 画布）
  function setSafeText(el, text) {
    if (!el || text == null) return;
    // 查找直接文本节点；若只有一个非 canvas 子元素（如 span / strong）则优先更新
    const directTextNodes = Array.from(el.childNodes).filter(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
    if (directTextNodes.length > 0) {
      directTextNodes[directTextNodes.length - 1].nodeValue = text;
      return;
    }
    // 没有任何非空文本节点时，如果存在非 canvas 文本容器子元素，则写入该元素
    const childLabel = Array.from(el.children).find(c => !c.classList.contains('lg-canvas') && !c.classList.contains('orb-canvas') && !c.classList.contains('step-num') && !c.classList.contains('btn-spinner') && !c.classList.contains('btn-check') && !c.classList.contains('dock-dot') && !c.classList.contains('badge-dot') && c.tagName !== 'INPUT' && c.tagName !== 'EM');
    if (childLabel && childLabel.children.length === 0) {
      childLabel.textContent = text;
      return;
    }
    // 保留所有画布子节点并追加文本节点
    const keepNodes = Array.from(el.childNodes).filter(n => n.nodeType === 1);
    el.textContent = '';
    keepNodes.forEach(n => el.appendChild(n));
    el.appendChild(document.createTextNode(text));
  }

  function setNavBtnLabel(selector, key) {
    const btn = document.querySelector(selector);
    if (!btn) return;
    const textNode = Array.from(btn.childNodes).find(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
    if (textNode) textNode.nodeValue = t(key);
  }

  function setFilterBtnLabel(filterVal, key) {
    const btn = document.querySelector(`#filter-tabs .seg-btn[data-filter="${filterVal}"]`);
    if (!btn) return;
    const textNode = Array.from(btn.childNodes).find(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
    if (textNode) textNode.nodeValue = `${t(key)} `;
  }

  function setHeroTitle(stageId, key) {
    const h1 = document.querySelector(`#stage-${stageId} .hero-metal-text`);
    if (!h1) return;
    const txt = t(key);
    h1.dataset.metalText = txt;
    // 保留 .metal-text-canvas 子画布并重置旧宽度，防止从长语种切回短语种时出现单帧拉伸重影
    const canvas = h1.querySelector('.metal-text-canvas');
    if (canvas) {
      canvas.style.width = '';
      canvas.style.height = '';
    }
    h1.textContent = txt;
    if (canvas) h1.appendChild(canvas);
  }

  function applyStaticDOM() {
    document.documentElement.lang = currentLang;
    document.title = t('docTitle');

    // 语言按钮自身短码 & 提示
    const langInfo = LANG_MAP[currentLang] || LANGUAGES[0];
    const shortEl = document.getElementById('lang-short-label');
    if (shortEl) shortEl.textContent = langInfo.short;
    const langBtn = document.getElementById('lang-switcher-btn');
    if (langBtn) {
      langBtn.setAttribute('aria-label', t('langSwitchTip'));
    }
    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', t('themeSwitchTip'));
    }
    const reduceBtn = document.getElementById('reduce-toggle');
    if (reduceBtn) {
      reduceBtn.setAttribute('aria-label', t('reduceTipTitle'));
    }
    const projLbl = document.getElementById('projects-pill-label');
    if (projLbl) projLbl.textContent = t('projectsPill');
    const pmTitle = document.getElementById('pm-title');
    if (pmTitle) pmTitle.textContent = t('pmTitle');
    const pmSub = document.getElementById('pm-sub');
    if (pmSub) pmSub.textContent = t('pmSub');
    setSafeText(document.getElementById('btn-save-project'), t('btnSaveProject'));
    const pmInp = document.getElementById('project-name-input');
    if (pmInp) pmInp.placeholder = t('projectNamePlaceholder');
    document.querySelectorAll('#lang-menu .lang-option').forEach(opt => {
      const active = opt.dataset.lang === currentLang;
      opt.classList.toggle('active', active);
      opt.setAttribute('aria-checked', String(active));
    });

    // 顶栏 6 大主导航
    setNavBtnLabel('#main-nav .seg-btn[data-stage="explore"]', 'navExplore', 'navExploreTipTitle', 'navExploreTip');
    setNavBtnLabel('#main-nav .seg-btn[data-stage="clean"]', 'navClean', 'navCleanTipTitle', 'navCleanTip');
    setNavBtnLabel('#main-nav .seg-btn[data-stage="models"]', 'navModels', 'navModelsTipTitle', 'navModelsTip');
    setNavBtnLabel('#main-nav .seg-btn[data-stage="platform"]', 'navPlatform', 'navPlatformTipTitle', 'navPlatformTip');
    setNavBtnLabel('#main-nav .seg-btn[data-stage="train"]', 'navTrain', 'navTrainTipTitle', 'navTrainTip');
    setNavBtnLabel('#main-nav .seg-btn[data-stage="assets"]', 'navAssets', 'navAssetsTipTitle', 'navAssetsTip');

    // 6 大阶段 Hero 液态金属标题
    setHeroTitle('explore', 'h1Explore');
    setHeroTitle('clean', 'h1Clean');
    setHeroTitle('models', 'h1Models');
    setHeroTitle('platform', 'h1Platform');
    setHeroTitle('train', 'h1Train');
    setHeroTitle('assets', 'h1Assets');

    // Stage 00: 方向探索与素材搜集
    const expDirHead = document.getElementById('explore-dir-heading');
    if (expDirHead) expDirHead.textContent = t('exploreDirHeading');
    setSafeText(document.getElementById('btn-explore-clear'), t('btnExploreClear'));
    const gotoExpLbl = document.getElementById('btn-goto-explore-label');
    if (gotoExpLbl) gotoExpLbl.textContent = t('btnGotoExplore');

    // Stage 01: 素材清洗
    const kpiLabels = document.querySelectorAll('#stage-clean .kpi-label');
    if (kpiLabels[0]) kpiLabels[0].textContent = t('kpiKeep');
    if (kpiLabels[1]) kpiLabels[1].textContent = t('kpiReview');
    if (kpiLabels[2]) kpiLabels[2].textContent = t('kpiDrop');

    const goalInp = document.getElementById('goal-input');
    if (goalInp) goalInp.placeholder = t('goalPlaceholder');
    const trigInp = document.getElementById('trigger-input');
    if (trigInp) trigInp.placeholder = t('triggerPlaceholder');
    const btnCleanLbl = document.querySelector('#btn-ai-clean .btn-label');
    if (btnCleanLbl) btnCleanLbl.textContent = t('btnAiClean');

    const dockPresetSpan = document.querySelector('#btn-toggle-presets > span:not(.dock-dot)');
    if (dockPresetSpan) dockPresetSpan.textContent = t('dockDatasets');
    const dockPathSpan = document.querySelector('#btn-toggle-path > span');
    if (dockPathSpan) dockPathSpan.textContent = t('dockPath');
    const dockFolderSpan = document.querySelector('#btn-pick-folder > span');
    if (dockFolderSpan) dockFolderSpan.textContent = t('dockFolder');
    const dzText = document.querySelector('#dropzone .dz-text');
    if (dzText) dzText.textContent = t('dockUpload');

    const btnReanalyze = document.getElementById('btn-reanalyze-style');
    if (btnReanalyze) btnReanalyze.textContent = t('btnReanalyze');
    const btnSwitchBrain = document.getElementById('btn-switch-brain-inline');
    if (btnSwitchBrain) btnSwitchBrain.textContent = t('btnSwitchBrain');
    const srcPath = document.getElementById('source-path');
    if (srcPath) srcPath.placeholder = t('sourcePathPlaceholder');
    setSafeText(document.getElementById('btn-scan-path'), t('btnScanPath'));
    setSafeText(document.getElementById('btn-bookmark-dir'), t('btnBookmarkDir'));
    setSafeText(document.getElementById('btn-cancel-clean'), t('btnStopTask'));
    setSafeText(document.getElementById('btn-cancel-train'), t('btnStopTask'));

    setFilterBtnLabel('all', 'filterAll');
    setFilterBtnLabel('keep', 'filterKeep');
    setFilterBtnLabel('review', 'filterReview');
    setFilterBtnLabel('drop', 'filterDrop');

    const keepAllLbl = document.getElementById('btn-keep-all-label');
    if (keepAllLbl) keepAllLbl.textContent = t('btnKeepAll');
    const msBtn = document.getElementById('btn-toggle-multiselect');
    const msLbl = document.getElementById('btn-multiselect-label');
    if (msLbl) {
      const isMs = msBtn && msBtn.getAttribute('aria-pressed') === 'true';
      msLbl.textContent = t(isMs ? 'btnMultiSelectDone' : 'btnMultiSelect');
    }
    setSafeText(document.getElementById('btn-batch-select-all'), t('btnBatchSelectAll'));
    setSafeText(document.getElementById('btn-batch-keep'), t('btnBatchKeep'));
    setSafeText(document.getElementById('btn-batch-review'), t('btnBatchReview'));
    setSafeText(document.getElementById('btn-batch-drop'), t('btnBatchDrop'));
    setSafeText(document.getElementById('btn-batch-clear'), t('btnBatchClear'));
    const exportLbl = document.querySelector('#btn-export-next .btn-label');
    if (exportLbl) exportLbl.textContent = t('btnExportNext');
    const emptyH3 = document.querySelector('#empty-state h3');
    if (emptyH3) emptyH3.textContent = t('emptyCleanTitle');

    // Stage 02: 基座选择
    const modelNextLbl = document.querySelector('#btn-model-next .mag-inner');
    if (modelNextLbl) modelNextLbl.textContent = t('btnModelNext');
    const hfInp = document.getElementById('hf-search-input');
    if (hfInp) hfInp.placeholder = t('hfSearchPlaceholder');
    setSafeText(document.getElementById('btn-hf-search'), t('btnHfSearch'));
    setSafeText(document.getElementById('btn-hf-use-direct'), t('btnHfDirect'));

    const catKeys = { all: 'catAll', flux: 'catFlux', sdxl: 'catSdxl', sd3: 'catSd3', dit: 'catDit', sd15: 'catSd15', trending: 'catTrending' };
    document.querySelectorAll('#hf-cat-chips .preset-chip').forEach(b => {
      const k = catKeys[b.dataset.cat];
      if (k) setSafeText(b, t(k));
    });
    const srcKeys = { auto: 'srcAuto', hf_mirror: 'srcMirror', huggingface: 'srcDirect', modelscope: 'srcModelscope' };
    document.querySelectorAll('#hf-source-pills .dock-pill').forEach(b => {
      const k = srcKeys[b.dataset.src];
      if (k) setSafeText(b, t(k));
    });
    setSafeText(document.getElementById('btn-toggle-hf-token'), t('btnHfToken'));
    const tokInp = document.getElementById('hf-token-input');
    if (tokInp) tokInp.placeholder = t('hfTokenPlaceholder');
    setSafeText(document.getElementById('btn-clear-hf-token'), t('btnClearToken'));

    // Stage 03: 平台算力
    const pkgName = document.getElementById('pkg-summary-name');
    if (pkgName && (!pkgName.dataset.hasPkg || pkgName.dataset.hasPkg === 'false')) {
      if (/尚未打包|Not packed|Sin empaquetar|未梱包|미패키징/.test(pkgName.textContent)) {
        pkgName.textContent = t('pkgUnpacked');
      }
    }
    const platMap = {
      modelscope: { tag: 'platMsTag', ping: 'platMsPing', title: 'platMsTitle' },
      colab: { tag: 'platColabTag', ping: 'platColabPing' },
      kaggle: { tag: 'platKaggleTag', ping: 'platKagglePing' },
      autodl: { tag: 'platAutodlTag', title: 'platAutodlTitle' },
      runpod: { tag: 'platRunpodTag', ping: 'platRunpodPing' },
      custom_ssh: { tag: 'platSshTag', ping: 'platSshPing', title: 'platSshTitle' },
    };
    Object.entries(platMap).forEach(([pid, cfg]) => {
      const card = document.querySelector(`.platform-card[data-platform="${pid}"]`);
      if (!card) return;
      if (cfg.tag) setSafeText(card.querySelector('.card-top .tag'), t(cfg.tag));
      if (cfg.ping) {
        const p = card.querySelector('.plat-ping');
        if (p) p.textContent = t(cfg.ping);
      }
      if (cfg.title) {
        const h3 = card.querySelector('h3');
        if (h3) h3.textContent = t(cfg.title);
      }
    });
    const openBrowserLbl = document.querySelector('#btn-open-browser .mag-inner');
    if (openBrowserLbl) openBrowserLbl.textContent = t('btnOpenBrowser');
    const summarySteps = document.querySelector('#stage-platform .quiet-note summary');
    if (summarySteps) summarySteps.textContent = t('summarySteps');
    const modeAss = document.querySelector('#exec-mode-pills .pill-opt[data-mode="assisted"] strong');
    if (modeAss) modeAss.textContent = t('modeAssisted');
    const modeSsh = document.querySelector('#exec-mode-pills .pill-opt[data-mode="ssh"] strong');
    if (modeSsh) modeSsh.textContent = t('modeSsh');
    const sshInp = document.getElementById('ssh-target');
    if (sshInp) sshInp.placeholder = t('sshPlaceholder');

    const cardHeadIntensity = document.querySelector('#stage-platform .split-2 > .surface-card:nth-child(2) .card-head h3');
    if (cardHeadIntensity) cardHeadIntensity.textContent = t('cardBaseIntensity');
    setSafeText(document.getElementById('btn-change-model'), t('btnChangeModel'));
    const enterTrainLbl = document.querySelector('#btn-enter-train .mag-inner');
    if (enterTrainLbl) enterTrainLbl.textContent = t('btnEnterTrain');

    // Stage 04: 步进训练舱
    const pNames = document.querySelectorAll('#pipeline-nodes .p-node .p-name');
    ['pStep0', 'pStep1', 'pStep2', 'pStep3', 'pStep4', 'pStep5'].forEach((k, idx) => {
      if (pNames[idx]) pNames[idx].textContent = t(k);
    });
    const orbDiagSpan = document.querySelector('#step-orb-badge > span');
    if (orbDiagSpan) orbDiagSpan.textContent = t('diagnosing');
    const codeHidden = document.getElementById('step-cmd-code')?.hidden !== false;
    setSafeText(document.getElementById('btn-toggle-code'), codeHidden ? t('btnCode') : t('btnHideCode'));
    setSafeText(document.getElementById('btn-copy-cmd'), t('btnCopyCmd'));
    setSafeText(document.getElementById('btn-run-ssh'), t('btnRunSsh'));
    const stepOut = document.getElementById('step-output-input');
    if (stepOut) stepOut.placeholder = t('stepOutputPlaceholder');
    const evalLbl = document.querySelector('#btn-evaluate-step .btn-label');
    if (evalLbl) evalLbl.textContent = t('btnEvaluate');
    setSafeText(document.getElementById('btn-sim-ok'), t('btnSimOk'));
    setSafeText(document.querySelector('#sim-drawer > summary'), t('btnSimErr'));

    const telMicro = document.querySelector('.telemetry-panel .card-head .micro-label');
    if (telMicro) {
      const tn = Array.from(telMicro.childNodes).find(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
      if (tn) tn.nodeValue = ` ${t('telemetryTitle')}`;
    }
    const odoKs = document.querySelectorAll('.odo-metrics .odo-k');
    if (odoKs[0]) odoKs[0].textContent = t('odoStep');
    if (odoKs[1]) odoKs[1].textContent = t('odoLoss');
    if (odoKs[2]) odoKs[2].textContent = t('odoNodes');

    setSafeText(document.querySelector('#qa-quick [data-qa="underfit"]'), t('qaUnderfit'));
    setSafeText(document.querySelector('#qa-quick [data-qa="sweet"]'), t('qaSweet'));
    setSafeText(document.querySelector('#qa-quick [data-qa="overfit"]'), t('qaOverfit'));

    const logTitle = document.querySelector('.log-panel .micro-label');
    if (logTitle) logTitle.textContent = t('decisionLogTitle');
    const firstLogStrong = document.querySelector('#decision-log .log-item:only-child strong');
    if (firstLogStrong && /等待开始|等待開始|Waiting|Esperando|開始待ち|시작 대기/.test(firstLogStrong.textContent)) {
      firstLogStrong.textContent = t('waitStart');
    }

    // Stage 05: 模型资产（硬件部署卡片由 app.js 按首次锁定的本机档案全动态渲染并随语言实时切换）
    const expHead = document.querySelector('#stage-assets .split-2 > .surface-card:nth-child(2) h3');
    if (expHead) expHead.textContent = t('exportsTitle');

    // 弹层：图片详情 + Brain Hub
    setSafeText(document.getElementById('modal-toggle-status'), t('modalToggleStatus'));
    setSafeText(document.getElementById('modal-save-caption'), t('modalSave'));
    const brainH2 = document.querySelector('#brain-modal .brain-head h2');
    if (brainH2) brainH2.textContent = t('brainTitle');
    setSafeText(document.getElementById('brain-close'), t('brainLater'));
    const bmpK = document.querySelector('#brain-model-panel .bmp-k');
    if (bmpK) bmpK.textContent = t('brainAvailableModels');
    const bmpLoginT = document.getElementById('bmp-login-title');
    if (bmpLoginT && /尚未登录|尚未登入|Not signed|Sesión|未ログイン|로그인/.test(bmpLoginT.textContent)) {
      bmpLoginT.textContent = t('brainNotLoggedIn');
    }
    setSafeText(document.getElementById('btn-bmp-login'), t('btnLoginGuide'));
    setSafeText(document.getElementById('btn-bmp-refresh'), t('btnRefreshModels'));
    const cfgModelInp = document.getElementById('cfg-model-input');
    if (cfgModelInp) cfgModelInp.placeholder = t('cfgModelPlaceholder');
    setSafeText(document.getElementById('btn-apply-model'), t('btnApply'));
    setSafeText(document.getElementById('btn-fetch-api-models'), translateText('探测'));
    const cfgOllamaInp = document.getElementById('cfg-ollama-url');
    if (cfgOllamaInp) cfgOllamaInp.placeholder = translateText('Ollama 服务地址');
    const cfgCustomInp = document.getElementById('cfg-custom-cmd');
    if (cfgCustomInp) cfgCustomInp.placeholder = translateText('自定义 CLI 模板，如 openclaw ask -m "{model}" "{prompt}"');
    const moreSec = document.querySelector('#brain-modal .brain-section-title');
    if (moreSec) moreSec.textContent = t('brainMoreSection');
    setSafeText(document.getElementById('btn-refresh-harnesses'), t('btnRescan'));
    setSafeText(document.getElementById('btn-brain-done'), t('btnStartUsing'));
    setSafeText(document.getElementById('btn-bip-copy'), t('btnCopy'));
    setSafeText(document.getElementById('btn-bip-install'), t('btnInstall'));
    setSafeText(document.getElementById('btn-bip-login'), t('btnLoginAccount'));
    setSafeText(document.getElementById('btn-bip-docs'), t('btnDocs'));
    setSafeText(document.getElementById('btn-bip-cancel'), t('btnCancel'));
    const bipSum = document.querySelector('#bip-log-details summary');
    if (bipSum) bipSum.textContent = t('bipLogSummary');

    // 扫描并同步动态卡片徽章 / 状态胶囊（保留原始中文以便随时无损切回）
    translateDynamicSubtree(document.body);
  }

  function translateDynamicSubtree(root) {
    if (!root || !root.querySelectorAll) return;
    const selectors = [
      '.img-score-badge',
      '.st-tag',
      '.img-card .quick-toggle',
      '.hf-card-tags .tag',
      '.hf-card-title',
      '.plat-specs span',
      '#selected-model-repo',
      '#plat-model-name',
      '#plat-model-repo',
      '#selected-platform-tag',
      '#fact-model',
      '#fact-platform',
      '#fact-gpu',
      '#fact-count',
      '#fact-trigger',
      '#telemetry-status',
      '#island-text',
      '#topbar-brain-label',
      '#step-title',
      '#step-action-label',
      '#batch-count',
      '.p-node .p-state',
      '[data-copy-path]',
      '#exports-list .hint-text',
    ].join(', ');

    root.querySelectorAll(selectors).forEach(el => {
      // 读取原始文本（首次保存为 data-i18n-orig，避免二次翻译串味）
      const textNodes = Array.from(el.childNodes).filter(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
      const curText = textNodes.length
        ? textNodes[textNodes.length - 1].nodeValue.trim()
        : el.textContent.trim();
      if (!curText) return;

      if (!el.dataset.i18nOrig || currentLang === 'zh-CN') {
        if (currentLang === 'zh-CN' && el.dataset.i18nOrig) {
          setSafeText(el, el.dataset.i18nOrig);
          return;
        }
        // 仅当当前文本像是原始中文或未记录过时记录原始值
        if (!el.dataset.i18nOrig || /[\u4e00-\u9fff]/.test(curText)) {
          el.dataset.i18nOrig = curText;
        }
      }
      const orig = el.dataset.i18nOrig || curText;
      const translated = currentLang === 'zh-CN' ? orig : translateText(orig);
      if (translated !== curText) {
        setSafeText(el, translated);
      }
    });
  }

  function setLang(code, silent = false) {
    const next = LANG_MAP[code] ? code : 'zh-CN';
    currentLang = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
    applyStaticDOM();
    listeners.forEach(fn => {
      try { fn(next, silent); } catch (_) {}
    });
  }

  // ==================== Stage 05 全动态本机硬件档位 6 国语言部署方案 ====================
  const MACHINE_PROFILES_I18N = {
    nvidia_24g: {
      'zh-CN': {
        advice: '检测到旗舰独显 {gpu}（{vram}GB 显存 / {ram}GB 内存）：本机即可满速运行 FLUX BF16/FP8 与 SDXL LoRA，零云端成本出图。',
        cards: [
          { title: '本地 ComfyUI', tag: '原画主力', tag_kind: 'accent', tip_title: '本地满血出图 · ComfyUI CUDA', tip: '本机 {vram}GB 显存可直接加载全精度 FLUX / SDXL 基座与自训 .safetensors，秒级出图且支持多节点工作流。', tip_meta: '推荐 {vram}GB CUDA 独显' },
          { title: '本地 Forge / WebUI', tag: '离线秒出', tag_kind: 'ok', tip_title: '轻量交互出图 · WebUI Forge', tip: '适合日常快速对比不同步数权重、调节 LoRA 强度与批量出图验收，零网络依赖。', tip_meta: 'FLUX / SDXL 通用' },
        ],
      },
      'zh-TW': {
        advice: '偵測到旗艦獨顯 {gpu}（{vram}GB 顯存 / {ram}GB 記憶體）：本機即可全速運行 FLUX BF16/FP8 與 SDXL LoRA，零雲端成本出圖。',
        cards: [
          { title: '本地 ComfyUI', tag: '原畫主力', tag_kind: 'accent', tip_title: '本地滿血出圖 · ComfyUI CUDA', tip: '本機 {vram}GB 顯存可直接載入全精度 FLUX / SDXL 基座與自訓 .safetensors，秒級出圖並支援多節點工作流。', tip_meta: '推薦 {vram}GB CUDA 獨顯' },
          { title: '本地 Forge / WebUI', tag: '離線秒出', tag_kind: 'ok', tip_title: '輕量互動出圖 · WebUI Forge', tip: '適合日常快速對比不同步數權重、微調 LoRA 強度與批次出圖驗收，零網路依賴。', tip_meta: 'FLUX / SDXL 通用' },
        ],
      },
      en: {
        advice: 'Flagship GPU detected: {gpu} ({vram}GB VRAM / {ram}GB RAM). Run full-speed FLUX BF16/FP8 & SDXL LoRAs completely locally with zero cloud cost.',
        cards: [
          { title: 'Local ComfyUI (Full)', tag: 'Primary', tag_kind: 'accent', tip_title: 'Full-Precision Local · ComfyUI CUDA', tip: 'Your {vram}GB VRAM loads full FLUX / SDXL checkpoints and custom .safetensors LoRAs locally at top speed.', tip_meta: '{vram}GB CUDA Ready' },
          { title: 'Local Forge / WebUI', tag: 'Instant Offline', tag_kind: 'ok', tip_title: 'Fast Interactive UI · WebUI Forge', tip: 'Ideal for quick checkpoint comparisons, LoRA weight sweeps, and offline batch rendering.', tip_meta: 'FLUX & SDXL' },
        ],
      },
      es: {
        advice: 'GPU insignia detectada: {gpu} ({vram}GB VRAM / {ram}GB RAM). Ejecuta FLUX BF16/FP8 y SDXL LoRA al máximo localmente sin costo en la nube.',
        cards: [
          { title: 'ComfyUI Local (Full)', tag: 'Principal', tag_kind: 'accent', tip_title: 'Precisión Completa · ComfyUI CUDA', tip: 'Tus {vram}GB de VRAM cargan FLUX / SDXL completos y tus .safetensors localmente a máxima velocidad.', tip_meta: '{vram}GB CUDA' },
          { title: 'Forge / WebUI Local', tag: 'Offline Rápido', tag_kind: 'ok', tip_title: 'Interfaz Ágil · WebUI Forge', tip: 'Ideal para comparar checkpoints, ajustar pesos LoRA y renderizar lotes sin conexión.', tip_meta: 'FLUX y SDXL' },
        ],
      },
      ja: {
        advice: 'ハイエンド GPU {gpu}（VRAM {vram}GB / RAM {ram}GB）を検出：FLUX BF16/FP8 や SDXL LoRA をローカルでクラウド費用ゼロ・最高速生成できます。',
        cards: [
          { title: 'ローカル ComfyUI（高精度）', tag: '主力環境', tag_kind: 'accent', tip_title: 'フル精度ローカル · ComfyUI CUDA', tip: '{vram}GB VRAM でフル精度の FLUX / SDXL と自作 .safetensors を高速に処理できます。', tip_meta: '{vram}GB CUDA 最適' },
          { title: 'ローカル Forge / WebUI', tag: 'オフライン爆速', tag_kind: 'ok', tip_title: '軽量操作 · WebUI Forge', tip: 'ステップ比較や LoRA 強度の微調整、バッチ検収をオフラインで素早く行えます。', tip_meta: 'FLUX / SDXL 対応' },
        ],
      },
      ko: {
        advice: '플래그십 GPU {gpu} ({vram}GB VRAM / {ram}GB RAM) 감지: 클라우드 비용 없이 로컬에서 FLUX BF16/FP8 및 SDXL LoRA를 최고 속도로 실행할 수 있습니다.',
        cards: [
          { title: '로컬 ComfyUI (풀 정밀도)', tag: '주력 환경', tag_kind: 'accent', tip_title: '로컬 최고 화질 · ComfyUI CUDA', tip: '{vram}GB VRAM으로 풀 정밀도 FLUX / SDXL 및 자체 .safetensors LoRA를 초고속 렌더링합니다.', tip_meta: '{vram}GB CUDA 최적' },
          { title: '로컬 Forge / WebUI', tag: '오프라인 고속', tag_kind: 'ok', tip_title: '간편 로컬 UI · WebUI Forge', tip: '체크포인트 비교, LoRA 강도 조절 및 오프라인 배치 검수에 최적화되어 있습니다.', tip_meta: 'FLUX / SDXL 호환' },
        ],
      },
    },
    nvidia_12g: {
      'zh-CN': {
        advice: '检测到独显 {gpu}（{vram}GB 显存 / {ram}GB 内存）：本地 ComfyUI 可流畅运行 FLUX FP8/GGUF 与全精度 SDXL LoRA；超大图或复杂多控可按需接云端。',
        cards: [
          { title: '本地 ComfyUI', tag: 'FP8 主力', tag_kind: 'accent', tip_title: '本地高性价比主力 · ComfyUI FP8/GGUF', tip: '{vram}GB 显存配合 FP8 / GGUF Q8 量化即可在本机高速出 FLUX 1024 高清图，SDXL 更是全速运行。', tip_meta: '{vram}GB VRAM 友好' },
          { title: '云端 ComfyUI', tag: '满血高清', tag_kind: 'ok', tip_title: '重负载扩展 · 云端 24G+ GPU', tip: '需要多 ControlNet 叠加、4K 精修或高并发批量渲染时，一键挂云端显卡即可免爆显存。', tip_meta: '按需弹性扩展' },
        ],
      },
      'zh-TW': {
        advice: '偵測到獨顯 {gpu}（{vram}GB 顯存 / {ram}GB 記憶體）：本地 ComfyUI 可流暢運行 FLUX FP8/GGUF 與全精度 SDXL LoRA；超大圖或複雜多控可按需接雲端。',
        cards: [
          { title: '本地 ComfyUI', tag: 'FP8 主力', tag_kind: 'accent', tip_title: '本地高性價比主力 · ComfyUI FP8/GGUF', tip: '{vram}GB 顯存搭配 FP8 / GGUF Q8 量化即可在本機高速產出 FLUX 1024 高清圖，SDXL 更是全速運行。', tip_meta: '{vram}GB VRAM 友善' },
          { title: '雲端 ComfyUI', tag: '滿血高清', tag_kind: 'ok', tip_title: '重負載擴展 · 雲端 24G+ GPU', tip: '需要多 ControlNet 疊加、4K 精修或高並發批次渲染時，可一鍵掛載雲端顯卡。', tip_meta: '按需彈性擴展' },
        ],
      },
      en: {
        advice: 'Dedicated GPU detected: {gpu} ({vram}GB VRAM / {ram}GB RAM). Run FLUX FP8/GGUF & full SDXL LoRAs locally in ComfyUI, and burst to cloud GPUs for heavy 4K workflows.',
        cards: [
          { title: 'Local ComfyUI (FP8)', tag: 'Local Primary', tag_kind: 'accent', tip_title: 'Sweet-Spot Local · ComfyUI FP8/GGUF', tip: '{vram}GB VRAM handles FLUX FP8/Q8 and full-speed SDXL LoRA generation right on your PC.', tip_meta: '{vram}GB VRAM Tuned' },
          { title: 'Cloud ComfyUI', tag: 'Heavy Burst', tag_kind: 'ok', tip_title: 'Heavy Workflows · Cloud 24G+ GPU', tip: 'Offload stacked ControlNets, 4K upscaling, or large batches to cloud GPUs whenever needed.', tip_meta: 'On-Demand Scale' },
        ],
      },
      es: {
        advice: 'GPU dedicada detectada: {gpu} ({vram}GB VRAM / {ram}GB RAM). Ejecuta FLUX FP8/GGUF y SDXL LoRA en ComfyUI local, o usa la nube para 4K y multi-ControlNet.',
        cards: [
          { title: 'ComfyUI Local (FP8)', tag: 'Principal Local', tag_kind: 'accent', tip_title: 'Local Óptimo · ComfyUI FP8/GGUF', tip: '{vram}GB VRAM mueven FLUX FP8/Q8 y SDXL a toda velocidad directo en tu equipo.', tip_meta: '{vram}GB VRAM' },
          { title: 'ComfyUI en la Nube', tag: 'Alta Carga', tag_kind: 'ok', tip_title: 'Cargas Pesadas · GPU 24G+ Nube', tip: 'Ideal para escalado 4K, varios ControlNet o lotes grandes sin límites de VRAM.', tip_meta: 'Escala bajo demanda' },
        ],
      },
      ja: {
        advice: '独立 GPU {gpu}（VRAM {vram}GB / RAM {ram}GB）を検出：ローカル ComfyUI で FLUX FP8/GGUF と SDXL LoRA が快適動作。4K 等の高負荷時はクラウド併用が最適です。',
        cards: [
          { title: 'ローカル ComfyUI（FP8）', tag: 'ローカル主力', tag_kind: 'accent', tip_title: 'ローカル主力 · ComfyUI FP8/GGUF', tip: '{vram}GB VRAM で FLUX FP8/Q8 や SDXL LoRA を高速にローカル生成できます。', tip_meta: '{vram}GB VRAM 最適' },
          { title: 'クラウド ComfyUI', tag: '高負荷拡張', tag_kind: 'ok', tip_title: '重負荷向け · クラウド 24G+ GPU', tip: '複数 ControlNet や 4K 高解像度化など VRAM 消費が大きい作業をクラウドで快適に処理。', tip_meta: '必要時のみ拡張' },
        ],
      },
      ko: {
        advice: '외장 GPU {gpu} ({vram}GB VRAM / {ram}GB RAM) 감지: 로컬 ComfyUI에서 FLUX FP8/GGUF 및 SDXL LoRA를 쾌적하게 돌리고, 4K 등 고부하 작업만 클라우드를 활용하세요.',
        cards: [
          { title: '로컬 ComfyUI (FP8)', tag: '로컬 주력', tag_kind: 'accent', tip_title: '로컬 최적 · ComfyUI FP8/GGUF', tip: '{vram}GB VRAM으로 FLUX FP8/Q8과 SDXL LoRA를 PC에서 빠르게 생성합니다.', tip_meta: '{vram}GB VRAM 적합' },
          { title: '클라우드 ComfyUI', tag: '고부하 확장', tag_kind: 'ok', tip_title: '대용량 작업 · 클라우드 24G+ GPU', tip: '다중 ControlNet, 4K 업스케일링 등 고부하 렌더링 시 클라우드 GPU로 여유 있게 처리하세요.', tip_meta: '필요 시 탄력 확장' },
        ],
      },
    },
    nvidia_8g: {
      'zh-CN': {
        advice: '检测到独显 {gpu}（{vram}GB 显存 / {ram}GB 内存）：SDXL LoRA 本地可流畅出图，FLUX 建议用 GGUF Q4 量化或直接挂云端 ComfyUI 保证最高画质与速度。',
        cards: [
          { title: '本地 Forge', tag: 'SDXL / Q4', tag_kind: 'accent', tip_title: '本地离线出图 · SDXL / FLUX Q4', tip: '{vram}GB 显存跑 SDXL LoRA 非常轻快；若跑 FLUX 可启用 GGUF Q4 + 内存卸载模式。', tip_meta: '适配 {vram}GB 独显' },
          { title: '云端 ComfyUI', tag: '主力画质', tag_kind: 'ok', tip_title: '主力全精度 · 云端 24G GPU', tip: '将自训 FLUX LoRA 挂在云端 24G 显卡上远程出图，避免 {vram}GB 显存频繁换页拖慢节奏。', tip_meta: '推荐 FLUX LoRA' },
        ],
      },
      'zh-TW': {
        advice: '偵測到獨顯 {gpu}（{vram}GB 顯存 / {ram}GB 記憶體）：SDXL LoRA 本地可流暢出圖，FLUX 建議用 GGUF Q4 量化或直接掛雲端 ComfyUI 確保最高畫質與速度。',
        cards: [
          { title: '本地 Forge', tag: 'SDXL / Q4', tag_kind: 'accent', tip_title: '本地離線出圖 · SDXL / FLUX Q4', tip: '{vram}GB 顯存跑 SDXL LoRA 十分輕快；跑 FLUX 可啟用 GGUF Q4 + 記憶體卸載模式。', tip_meta: '適配 {vram}GB 獨顯' },
          { title: '雲端 ComfyUI', tag: '主力畫質', tag_kind: 'ok', tip_title: '主力全精度 · 雲端 24G GPU', tip: '將自訓 FLUX LoRA 掛載在雲端 24G 顯卡上遠端出圖，避免 {vram}GB 顯存換頁拖慢節奏。', tip_meta: '推薦 FLUX LoRA' },
        ],
      },
      en: {
        advice: 'Mid-tier GPU detected: {gpu} ({vram}GB VRAM / {ram}GB RAM). SDXL LoRAs run smoothly locally; for full-precision FLUX use Cloud ComfyUI or local GGUF Q4 offload.',
        cards: [
          { title: 'Local Forge (SDXL / Q4)', tag: 'Local Ready', tag_kind: 'accent', tip_title: 'Offline Local · SDXL & FLUX Q4', tip: '{vram}GB VRAM runs SDXL LoRAs smoothly; FLUX works via GGUF Q4 with RAM offload.', tip_meta: '{vram}GB GPU Friendly' },
          { title: 'Cloud ComfyUI', tag: 'Best Quality', tag_kind: 'ok', tip_title: 'Full Quality · Cloud 24G GPU', tip: 'Mount your FLUX LoRA on a 24GB cloud GPU for crisp, fast 1024px renders without VRAM swap.', tip_meta: 'Best for FLUX LoRA' },
        ],
      },
      es: {
        advice: 'GPU media detectada: {gpu} ({vram}GB VRAM / {ram}GB RAM). SDXL LoRA va fluido en local; para FLUX a máxima calidad usa ComfyUI en la nube o GGUF Q4.',
        cards: [
          { title: 'Forge Local (SDXL / Q4)', tag: 'Local Listo', tag_kind: 'accent', tip_title: 'Offline · SDXL y FLUX Q4', tip: '{vram}GB VRAM mueven SDXL LoRA con soltura; FLUX funciona en GGUF Q4 con descarga a RAM.', tip_meta: '{vram}GB GPU' },
          { title: 'ComfyUI en la Nube', tag: 'Máxima Calidad', tag_kind: 'ok', tip_title: 'Calidad Total · GPU 24G Nube', tip: 'Ejecuta tu FLUX LoRA en una GPU 24G remota sin cuellos de botella de VRAM.', tip_meta: 'Ideal para FLUX' },
        ],
      },
      ja: {
        advice: '独立 GPU {gpu}（VRAM {vram}GB / RAM {ram}GB）を検出：SDXL LoRA はローカルで快適動作。FLUX は GGUF Q4 またはクラウド ComfyUI 併用がおすすめです。',
        cards: [
          { title: 'ローカル Forge（SDXL / Q4）', tag: 'ローカル対応', tag_kind: 'accent', tip_title: 'ローカル生成 · SDXL / FLUX Q4', tip: '{vram}GB VRAM で SDXL LoRA を軽快に生成。FLUX は GGUF Q4 + メモリオフロードで動作。', tip_meta: '{vram}GB GPU 向け' },
          { title: 'クラウド ComfyUI', tag: '最高画質', tag_kind: 'ok', tip_title: 'フル画質 · クラウド 24G GPU', tip: 'FLUX LoRA はクラウド 24G GPU でメモリ不足を気にせず高速生成できます。', tip_meta: 'FLUX LoRA 推奨' },
        ],
      },
      ko: {
        advice: '외장 GPU {gpu} ({vram}GB VRAM / {ram}GB RAM) 감지: SDXL LoRA는 로컬에서 부드럽게 실행되며, FLUX는 GGUF Q4 또는 클라우드 ComfyUI가 가장 쾌적합니다.',
        cards: [
          { title: '로컬 Forge (SDXL / Q4)', tag: '로컬 가능', tag_kind: 'accent', tip_title: '오프라인 로컬 · SDXL / FLUX Q4', tip: '{vram}GB VRAM으로 SDXL LoRA를 가볍게 실행하고, FLUX는 GGUF Q4 오프로드로 활용하세요.', tip_meta: '{vram}GB GPU 맞춤' },
          { title: '클라우드 ComfyUI', tag: '최고 화질', tag_kind: 'ok', tip_title: '풀 화질 · 클라우드 24G GPU', tip: 'FLUX LoRA를 클라우드 24G GPU에 올려 VRAM 스왑 없이 빠르게 고화질 생성하세요.', tip_meta: 'FLUX LoRA 추천' },
        ],
      },
    },
    apple_32g_plus: {
      'zh-CN': {
        advice: '检测到 {chip}（{ram}GB 大统一内存）：显存池充裕，本机即可通过 ComfyUI MPS 或 Draw Things 原生离线流畅运行 FLUX Q8/FP8 与 SDXL LoRA。',
        cards: [
          { title: '本地 ComfyUI', tag: 'MPS 主力', tag_kind: 'accent', tip_title: '大内存原生工作流 · ComfyUI Metal', tip: '{ram}GB 统一内存可直接本地跑 FLUX GGUF Q8 / FP8 与 SDXL LoRA，断网也能完整复现节点流。', tip_meta: '{ram}GB 统一内存充裕' },
          { title: '本地 Draw Things', tag: '原生离线', tag_kind: 'ok', tip_title: 'macOS Metal 原生加速 · Draw Things', tip: '苹果芯片深度优化客户端，直接导入 .safetensors LoRA 即可低功耗静音出图。', tip_meta: 'Apple Silicon 优化' },
        ],
      },
      'zh-TW': {
        advice: '偵測到 {chip}（{ram}GB 大統一記憶體）：顯存池充裕，本機即可透過 ComfyUI MPS 或 Draw Things 原生離線流暢運行 FLUX Q8/FP8 與 SDXL LoRA。',
        cards: [
          { title: '本地 ComfyUI', tag: 'MPS 主力', tag_kind: 'accent', tip_title: '大記憶體原生工作流 · ComfyUI Metal', tip: '{ram}GB 統一記憶體可直接本地跑 FLUX GGUF Q8 / FP8 與 SDXL LoRA，斷網也能完整執行節點流。', tip_meta: '{ram}GB 統一記憶體充裕' },
          { title: '本地 Draw Things', tag: '原生離線', tag_kind: 'ok', tip_title: 'macOS Metal 原生加速 · Draw Things', tip: '針對蘋果晶片深度最佳化，直接匯入 .safetensors LoRA 即可低功耗靜音出圖。', tip_meta: 'Apple Silicon 最佳化' },
        ],
      },
      en: {
        advice: 'Detected {chip} ({ram}GB Unified Memory): abundant GPU memory pool to run FLUX Q8/FP8 and SDXL LoRAs natively offline via ComfyUI MPS or Draw Things.',
        cards: [
          { title: 'Local ComfyUI (MPS)', tag: 'Local Primary', tag_kind: 'accent', tip_title: 'Native High-RAM · ComfyUI Metal', tip: '{ram}GB unified memory runs FLUX GGUF Q8/FP8 and SDXL node workflows completely offline.', tip_meta: '{ram}GB Unified RAM' },
          { title: 'Local Draw Things', tag: 'Native Offline', tag_kind: 'ok', tip_title: 'Apple Metal Accelerated · Draw Things', tip: 'Silent, low-power native macOS Metal app — drop in your .safetensors LoRA and render offline.', tip_meta: 'Apple Silicon Tuned' },
        ],
      },
      es: {
        advice: 'Detectado {chip} ({ram}GB Memoria Unificada): memoria amplia para ejecutar FLUX Q8/FP8 y SDXL LoRA localmente sin conexión con ComfyUI MPS o Draw Things.',
        cards: [
          { title: 'ComfyUI Local (MPS)', tag: 'Principal Local', tag_kind: 'accent', tip_title: 'Flujo Nativo · ComfyUI Metal', tip: '{ram}GB de memoria unificada permiten correr FLUX Q8/FP8 y SDXL sin conexión.', tip_meta: '{ram}GB Unificada' },
          { title: 'Draw Things Local', tag: 'Offline Nativo', tag_kind: 'ok', tip_title: 'Aceleración Metal · Draw Things', tip: 'App nativa optimizada para Apple Silicon: importa tu .safetensors y genera en silencio.', tip_meta: 'Apple Silicon' },
        ],
      },
      ja: {
        advice: '{chip}（ユニファイドメモリ {ram}GB）を検出：大容量メモリを活かし、ComfyUI MPS や Draw Things で FLUX Q8/FP8・SDXL LoRA をネイティブにオフライン実行できます。',
        cards: [
          { title: 'ローカル ComfyUI（MPS）', tag: 'ローカル主力', tag_kind: 'accent', tip_title: '大容量ネイティブ · ComfyUI Metal', tip: '{ram}GB メモリで FLUX GGUF Q8/FP8 や SDXL ノードフローを完全オフラインで実行可能。', tip_meta: '{ram}GB 余裕あり' },
          { title: 'ローカル Draw Things', tag: 'ネイティブ高速', tag_kind: 'ok', tip_title: 'macOS Metal 最適化 · Draw Things', tip: 'Apple Silicon 最適化アプリに .safetensors を読み込んで静音・省電力で生成できます。', tip_meta: 'Apple Silicon 最適' },
        ],
      },
      ko: {
        advice: '{chip} ({ram}GB 통합 메모리) 감지: 넉넉한 통합 메모리로 ComfyUI MPS 또는 Draw Things에서 FLUX Q8/FP8 및 SDXL LoRA를 완전히 오프라인 실행할 수 있습니다.',
        cards: [
          { title: '로컬 ComfyUI (MPS)', tag: '로컬 주력', tag_kind: 'accent', tip_title: '대용량 네이티브 · ComfyUI Metal', tip: '{ram}GB 통합 메모리로 FLUX GGUF Q8/FP8 및 SDXL 워크플로를 오프라인으로 쾌적하게 실행합니다.', tip_meta: '{ram}GB 통합 메모리' },
          { title: '로컬 Draw Things', tag: '네이티브 오프라인', tag_kind: 'ok', tip_title: 'macOS Metal 가속 · Draw Things', tip: 'Apple Silicon 최적화 앱에 .safetensors LoRA를 불러와 저전력·저소음으로 생성하세요.', tip_meta: 'Apple Silicon 최적화' },
        ],
      },
    },
    apple_16g: {
      'zh-CN': {
        advice: '检测到 {chip}（{ram}GB 统一内存）：建议将自训 LoRA 归档在本地，日常高画质 FLUX 挂云端 ComfyUI 秒出；断网离线时可用 Draw Things 流畅跑 SDXL 或 FLUX Q4。',
        cards: [
          { title: '云端 ComfyUI', tag: '主力画质', tag_kind: 'accent', tip_title: '主力画质 · 云端 24G ComfyUI', tip: '将训好的 .safetensors 挂载到魔搭 / 云端 24G GPU，本机浏览器远程出图，几秒一张 1024 高清稿。', tip_meta: '推荐 FLUX LoRA' },
          { title: '本地 Draw Things', tag: '断网离线', tag_kind: 'ok', tip_title: '断网离线 · Draw Things Metal', tip: '本机 {ram}GB 统一内存通过 Draw Things 可离线稳跑 SDXL LoRA 及轻量化 FLUX Q4。', tip_meta: '本地 {ram}GB 友好' },
        ],
      },
      'zh-TW': {
        advice: '偵測到 {chip}（{ram}GB 統一記憶體）：建議將自訓 LoRA 歸檔於本地，日常高畫質 FLUX 掛載雲端 ComfyUI 秒出；斷網離線可用 Draw Things 流暢跑 SDXL 或 FLUX Q4。',
        cards: [
          { title: '雲端 ComfyUI', tag: '主力畫質', tag_kind: 'accent', tip_title: '主力畫質 · 雲端 24G ComfyUI', tip: '將訓好的 .safetensors 掛載至魔搭 / 雲端 24G GPU，本機瀏覽器遠端出圖，幾秒一張 1024 高清稿。', tip_meta: '推薦 FLUX LoRA' },
          { title: '本地 Draw Things', tag: '斷網離線', tag_kind: 'ok', tip_title: '斷網離線 · Draw Things Metal', tip: '本機 {ram}GB 統一記憶體透過 Draw Things 可離線穩跑 SDXL LoRA 與輕量 FLUX Q4。', tip_meta: '本地 {ram}GB 友善' },
        ],
      },
      en: {
        advice: 'Detected {chip} ({ram}GB Unified Memory): archive LoRAs locally and mount FLUX on Cloud ComfyUI for rapid full-res renders; use Draw Things offline for SDXL or FLUX Q4.',
        cards: [
          { title: 'Cloud ComfyUI', tag: 'Best Quality', tag_kind: 'accent', tip_title: 'Primary Quality · Cloud 24G ComfyUI', tip: 'Mount your trained .safetensors on a 24GB cloud GPU for crisp 1024px renders in seconds.', tip_meta: 'Best for FLUX LoRA' },
          { title: 'Local Draw Things', tag: 'Offline Ready', tag_kind: 'ok', tip_title: 'Offline Metal · Draw Things', tip: 'Your {ram}GB unified memory runs SDXL LoRA and quantized FLUX Q4 reliably offline on macOS.', tip_meta: '{ram}GB Mac Friendly' },
        ],
      },
      es: {
        advice: 'Detectado {chip} ({ram}GB Memoria Unificada): usa ComfyUI en la nube para FLUX a máxima velocidad y Draw Things sin conexión para SDXL o FLUX Q4.',
        cards: [
          { title: 'ComfyUI en la Nube', tag: 'Máxima Calidad', tag_kind: 'accent', tip_title: 'Calidad Principal · ComfyUI 24G Nube', tip: 'Monta tu .safetensors en una GPU 24G en la nube y genera 1024px en segundos.', tip_meta: 'Ideal para FLUX' },
          { title: 'Draw Things Local', tag: 'Sin Conexión', tag_kind: 'ok', tip_title: 'Offline Metal · Draw Things', tip: 'Con {ram}GB unificados puedes ejecutar SDXL LoRA y FLUX Q4 cómodamente sin internet.', tip_meta: 'Apto {ram}GB Mac' },
        ],
      },
      ja: {
        advice: '{chip}（ユニファイドメモリ {ram}GB）を検出：高画質 FLUX はクラウド ComfyUI で高速生成し、オフライン時は Draw Things で SDXL / FLUX Q4 を安定運用するのが最適です。',
        cards: [
          { title: 'クラウド ComfyUI', tag: '最高画質', tag_kind: 'accent', tip_title: '主力画質 · クラウド 24G ComfyUI', tip: '学習済み .safetensors をクラウド 24G GPU に載せ、数秒で 1024px 高精細画像を生成。', tip_meta: 'FLUX LoRA 推奨' },
          { title: 'ローカル Draw Things', tag: 'オフライン対応', tag_kind: 'ok', tip_title: 'オフライン生成 · Draw Things Metal', tip: '{ram}GB メモリで SDXL LoRA や軽量 FLUX Q4 をオフラインでも安定して生成できます。', tip_meta: 'ローカル {ram}GB 最適' },
        ],
      },
      ko: {
        advice: '{chip} ({ram}GB 통합 메모리) 감지: 일상 FLUX 고화질 렌더링은 클라우드 ComfyUI가 가장 빠르며, 오프라인에서는 Draw Things로 SDXL / FLUX Q4를 안정적으로 돌릴 수 있습니다.',
        cards: [
          { title: '클라우드 ComfyUI', tag: '최고 화질', tag_kind: 'accent', tip_title: '주력 화질 · 클라우드 24G ComfyUI', tip: '학습된 .safetensors를 24G 클라우드 GPU에 연결해 몇 초 만에 1024px 고화질을 생성합니다.', tip_meta: 'FLUX LoRA 추천' },
          { title: '로컬 Draw Things', tag: '오프라인 지원', tag_kind: 'ok', tip_title: '오프라인 실행 · Draw Things Metal', tip: '{ram}GB 통합 메모리로 Draw Things에서 SDXL LoRA 및 경량 FLUX Q4를 오프라인 실행할 수 있습니다.', tip_meta: '로컬 {ram}GB 적합' },
        ],
      },
    },
    apple_8g: {
      'zh-CN': {
        advice: '检测到 {chip}（{ram}GB 统一内存）：内存较紧凑，强烈建议以云端 ComfyUI 作为主力出图；本地断网仅推荐 Draw Things 搭配轻量 SDXL / SD1.5 LoRA。',
        cards: [
          { title: '云端 ComfyUI', tag: '首选主力', tag_kind: 'accent', tip_title: '首选方案 · 云端 GPU 零压力出图', tip: '避免 {ram}GB 内存频繁交换卡顿，将自训 FLUX / SDXL LoRA 放在云端 24G 显卡上秒级出图。', tip_meta: '免内存交换卡顿' },
          { title: 'Draw Things', tag: '轻量离线', tag_kind: 'ok', tip_title: '轻量断网预览 · Draw Things SDXL/SD1.5', tip: '适合离线预览 SDXL 量化或 SD1.5 风格 LoRA；不建议在 {ram}GB 内存上直接跑完整 FLUX。', tip_meta: '建议 SDXL / SD1.5' },
        ],
      },
      'zh-TW': {
        advice: '偵測到 {chip}（{ram}GB 統一記憶體）：記憶體較緊湊，強烈建議以雲端 ComfyUI 作為主力出圖；本地斷網僅推薦 Draw Things 搭配輕量 SDXL / SD1.5 LoRA。',
        cards: [
          { title: '雲端 ComfyUI', tag: '首選主力', tag_kind: 'accent', tip_title: '首選方案 · 雲端 GPU 零壓力出圖', tip: '避免 {ram}GB 記憶體頻繁交換卡頓，將自訓 FLUX / SDXL LoRA 放在雲端 24G 顯卡上秒級出圖。', tip_meta: '免記憶體交換卡頓' },
          { title: 'Draw Things', tag: '輕量離線', tag_kind: 'ok', tip_title: '輕量斷網預覽 · Draw Things SDXL/SD1.5', tip: '適合離線預覽 SDXL 量化或 SD1.5 風格 LoRA；不建議在 {ram}GB 記憶體上直接跑完整 FLUX。', tip_meta: '建議 SDXL / SD1.5' },
        ],
      },
      en: {
        advice: 'Detected {chip} ({ram}GB Unified Memory): memory is tight — Cloud ComfyUI is strongly recommended as primary; use Draw Things locally only for light SDXL / SD 1.5 LoRAs.',
        cards: [
          { title: 'Cloud ComfyUI', tag: 'Recommended', tag_kind: 'accent', tip_title: 'Primary Choice · Zero-Swap Cloud GPU', tip: 'Avoid heavy swap on {ram}GB RAM by rendering FLUX / SDXL LoRAs on a 24GB cloud GPU in seconds.', tip_meta: 'No Memory Swap' },
          { title: 'Draw Things (Lite)', tag: 'Light Offline', tag_kind: 'ok', tip_title: 'Lightweight Offline · SDXL / SD 1.5', tip: 'Best for offline quantized SDXL or SD 1.5 previews; full FLUX is too tight for {ram}GB RAM.', tip_meta: 'SDXL / SD 1.5 Only' },
        ],
      },
      es: {
        advice: 'Detectado {chip} ({ram}GB Memoria Unificada): memoria ajustada — usa ComfyUI en la nube como principal y Draw Things en local solo para SDXL ligero o SD 1.5.',
        cards: [
          { title: 'ComfyUI en la Nube', tag: 'Recomendado', tag_kind: 'accent', tip_title: 'Opción Principal · GPU en la Nube', tip: 'Evita swap en {ram}GB RAM generando tus FLUX / SDXL LoRA en GPU remota 24G.', tip_meta: 'Sin saturar RAM' },
          { title: 'Draw Things (Ligero)', tag: 'Offline Ligero', tag_kind: 'ok', tip_title: 'Vista Offline · SDXL / SD 1.5', tip: 'Adecuado para SDXL cuantizado o SD 1.5; FLUX completo excede {ram}GB de memoria.', tip_meta: 'SDXL / SD 1.5' },
        ],
      },
      ja: {
        advice: '{chip}（メモリ {ram}GB）を検出：メモリ容量が限られるため、主力はクラウド ComfyUI を強く推奨。オフラインは Draw Things で軽量 SDXL / SD1.5 のみ推奨です。',
        cards: [
          { title: 'クラウド ComfyUI', tag: '最優先推奨', tag_kind: 'accent', tip_title: '推奨構成 · クラウド GPU 高速生成', tip: '{ram}GB メモリでのスワップ遅延を避け、クラウド 24G GPU で FLUX / SDXL を快適生成。', tip_meta: 'スワップ回避' },
          { title: 'Draw Things（軽量）', tag: '軽量オフライン', tag_kind: 'ok', tip_title: '軽量プレビュー · SDXL / SD1.5', tip: 'オフラインでの SDXL 量子化・SD1.5 LoRA 確認向け（{ram}GB ではフル FLUX 非推奨）。', tip_meta: 'SDXL / SD1.5 向け' },
        ],
      },
      ko: {
        advice: '{chip} ({ram}GB 통합 메모리) 감지: 메모리 여유가 적어 클라우드 ComfyUI를 주력으로 강력 권장합니다. 로컬 오프라인은 Draw Things에서 경량 SDXL / SD1.5만 적합합니다.',
        cards: [
          { title: '클라우드 ComfyUI', tag: '최우선 추천', tag_kind: 'accent', tip_title: '주력 권장 · 클라우드 GPU', tip: '{ram}GB 메모리 스왑 지연 없이 클라우드 24G GPU에서 FLUX / SDXL LoRA를 빠르게 렌더링하세요.', tip_meta: '메모리 스왑 방지' },
          { title: 'Draw Things (경량)', tag: '경량 오프라인', tag_kind: 'ok', tip_title: '경량 오프라인 · SDXL / SD1.5', tip: '오프라인 SDXL 양자화 또는 SD1.5 미리보기용({ram}GB에서는 풀 FLUX 비권장).', tip_meta: 'SDXL / SD1.5 권장' },
        ],
      },
    },
    amd_rocm: {
      'zh-CN': {
        advice: '检测到 AMD 独显 {gpu}（{vram}GB 显存 / {ram}GB 内存）：Linux 下可用 ComfyUI ROCm 本地推理，日常追求零插件兼容问题也可一键挂载云端 CUDA ComfyUI。',
        cards: [
          { title: '本地 ComfyUI', tag: 'ROCm 可用', tag_kind: 'accent', tip_title: 'AMD 显存加速 · ComfyUI ROCm', tip: '利用 {vram}GB 显存本地运行 SDXL 与量化 FLUX LoRA，免额外云算力开销。', tip_meta: '{vram}GB AMD 独显' },
          { title: '云端 ComfyUI', tag: '主力画质', tag_kind: 'ok', tip_title: '全兼容主力 · 云端 CUDA ComfyUI', tip: '完整兼容全部 CUDA 加速节点与最新 FLUX / DiT 扩展插件，开箱即用。', tip_meta: '全插件零兼容坑' },
        ],
      },
      'zh-TW': {
        advice: '偵測到 AMD 獨顯 {gpu}（{vram}GB 顯存 / {ram}GB 記憶體）：Linux 下可用 ComfyUI ROCm 本地推理，日常追求零外掛相容問題亦可一鍵掛載雲端 CUDA ComfyUI。',
        cards: [
          { title: '本地 ComfyUI', tag: 'ROCm 可用', tag_kind: 'accent', tip_title: 'AMD 顯存加速 · ComfyUI ROCm', tip: '運用 {vram}GB 顯存本地執行 SDXL 與量化 FLUX LoRA，免額外雲端開銷。', tip_meta: '{vram}GB AMD 獨顯' },
          { title: '雲端 ComfyUI', tag: '主力畫質', tag_kind: 'ok', tip_title: '全相容主力 · 雲端 CUDA ComfyUI', tip: '完整相容所有 CUDA 加速節點與最新 FLUX / DiT 擴充套件。', tip_meta: '全套件零相容問題' },
        ],
      },
      en: {
        advice: 'AMD GPU detected: {gpu} ({vram}GB VRAM / {ram}GB RAM). Run SDXL & quantized FLUX locally via ComfyUI ROCm, or mount Cloud CUDA ComfyUI for 100% node compatibility.',
        cards: [
          { title: 'Local ComfyUI (ROCm)', tag: 'Local Ready', tag_kind: 'accent', tip_title: 'AMD Accelerated · ComfyUI ROCm', tip: 'Use your {vram}GB VRAM locally for SDXL and quantized FLUX LoRA inference.', tip_meta: '{vram}GB AMD GPU' },
          { title: 'Cloud ComfyUI', tag: 'Full Compat', tag_kind: 'ok', tip_title: 'Zero-Friction · Cloud CUDA ComfyUI', tip: 'Full compatibility with all CUDA custom nodes and latest FLUX / DiT extensions.', tip_meta: 'CUDA Ecosystem' },
        ],
      },
      es: {
        advice: 'GPU AMD detectada: {gpu} ({vram}GB VRAM / {ram}GB RAM). Usa ComfyUI ROCm en local o ComfyUI CUDA en la nube para compatibilidad total de nodos.',
        cards: [
          { title: 'ComfyUI Local (ROCm)', tag: 'Local Listo', tag_kind: 'accent', tip_title: 'Aceleración AMD · ComfyUI ROCm', tip: 'Aprovecha tus {vram}GB de VRAM en local para SDXL y FLUX cuantizado.', tip_meta: '{vram}GB AMD' },
          { title: 'ComfyUI en la Nube', tag: 'Compat. Total', tag_kind: 'ok', tip_title: 'Cero Problemas · CUDA Nube', tip: 'Compatibilidad total con nodos CUDA y las últimas extensiones FLUX / DiT.', tip_meta: 'Ecosistema CUDA' },
        ],
      },
      ja: {
        advice: 'AMD GPU {gpu}（VRAM {vram}GB / RAM {ram}GB）を検出：Linux では ComfyUI ROCm でローカル推論でき、拡張ノード互換重視ならクラウド CUDA ComfyUI も快適です。',
        cards: [
          { title: 'ローカル ComfyUI（ROCm）', tag: 'ローカル対応', tag_kind: 'accent', tip_title: 'AMD 加速 · ComfyUI ROCm', tip: '{vram}GB VRAM を活かし、SDXL や量子化 FLUX LoRA をローカルで実行可能。', tip_meta: '{vram}GB AMD GPU' },
          { title: 'クラウド ComfyUI', tag: '完全互換', tag_kind: 'ok', tip_title: 'フル互換 · クラウド CUDA ComfyUI', tip: 'すべての CUDA カスタムノードや最新 FLUX / DiT 拡張をトラブルなく利用可能。', tip_meta: 'CUDA 完全互換' },
        ],
      },
      ko: {
        advice: 'AMD GPU {gpu} ({vram}GB VRAM / {ram}GB RAM) 감지: Linux에서는 ComfyUI ROCm 로컬 추론이 가능하며, 플러그인 호환성이 필요할 땐 클라우드 CUDA ComfyUI가 편리합니다.',
        cards: [
          { title: '로컬 ComfyUI (ROCm)', tag: '로컬 가능', tag_kind: 'accent', tip_title: 'AMD 가속 · ComfyUI ROCm', tip: '{vram}GB VRAM으로 SDXL 및 양자화 FLUX LoRA를 로컬에서 실행할 수 있습니다.', tip_meta: '{vram}GB AMD GPU' },
          { title: '클라우드 ComfyUI', tag: '완전 호환', tag_kind: 'ok', tip_title: '호환성 최우선 · 클라우드 CUDA', tip: '모든 CUDA 커스텀 노드 및 최신 FLUX / DiT 확장을 문제없이 실행합니다.', tip_meta: 'CUDA 생태계' },
        ],
      },
    },
    cpu_only: {
      'zh-CN': {
        advice: '检测到 {chip}（{ram}GB 内存，无大显存独显）：本地纯 CPU 生图耗时较长，强烈建议将训好的 .safetensors 挂载到云端 ComfyUI 或在线生图工作台，随时高速出图。',
        cards: [
          { title: '云端 ComfyUI', tag: '首选主力', tag_kind: 'accent', tip_title: '云端高速推理 · ComfyUI 24G GPU', tip: '将训好的 .safetensors 上传至魔搭 / AutoDL / RunPod 云端 ComfyUI，出图速度比纯 CPU 快数十倍。', tip_meta: 'FLUX / SDXL 全支持' },
          { title: '在线生图工作台', tag: '零配置', tag_kind: 'ok', tip_title: '免部署即开即用 · 在线 LoRA 托管', tip: '直接将 .safetensors 上传至 Liblib / Shakker / Civitai / Replicate 等托管平台，浏览器随时调用。', tip_meta: '零环境配置' },
        ],
      },
      'zh-TW': {
        advice: '偵測到 {chip}（{ram}GB 記憶體，無大顯存獨顯）：本地純 CPU 生圖耗時較長，強烈建議將訓好的 .safetensors 掛載至雲端 ComfyUI 或線上生圖工作台，隨時高速出圖。',
        cards: [
          { title: '雲端 ComfyUI', tag: '首選主力', tag_kind: 'accent', tip_title: '雲端高速推理 · ComfyUI 24G GPU', tip: '將訓好的 .safetensors 上傳至魔搭 / AutoDL / RunPod 雲端 ComfyUI，速度比純 CPU 快數十倍。', tip_meta: 'FLUX / SDXL 全支援' },
          { title: '線上生圖工作台', tag: '零配置', tag_kind: 'ok', tip_title: '免部署即開即用 · 線上 LoRA 託管', tip: '直接將 .safetensors 上傳至 Liblib / Shakker / Civitai / Replicate 等平台，瀏覽器隨時呼叫。', tip_meta: '零環境配置' },
        ],
      },
      en: {
        advice: 'Detected {chip} ({ram}GB RAM, no large discrete GPU): CPU rendering is very slow — mount your trained .safetensors on Cloud ComfyUI or a hosted LoRA studio for instant renders.',
        cards: [
          { title: 'Cloud ComfyUI', tag: 'Recommended', tag_kind: 'accent', tip_title: 'High-Speed Cloud · ComfyUI 24G GPU', tip: 'Upload your .safetensors to ModelScope / AutoDL / RunPod ComfyUI — 50× faster than CPU.', tip_meta: 'FLUX & SDXL Ready' },
          { title: 'Hosted LoRA Studio', tag: 'Zero Setup', tag_kind: 'ok', tip_title: 'Zero-Setup Web Hosting', tip: 'Upload .safetensors to Shakker / Civitai / Replicate / Fal and generate right from your browser.', tip_meta: 'No Local GPU Needed' },
        ],
      },
      es: {
        advice: 'Detectado {chip} ({ram}GB RAM, sin GPU dedicada grande): generar en CPU es lento — usa ComfyUI en la nube o una plataforma online de LoRA para renderizar al instante.',
        cards: [
          { title: 'ComfyUI en la Nube', tag: 'Recomendado', tag_kind: 'accent', tip_title: 'Inferencia Rápida · GPU 24G Nube', tip: 'Sube tu .safetensors a ModelScope / RunPod / AutoDL: 50× más rápido que en CPU.', tip_meta: 'FLUX y SDXL' },
          { title: 'Plataforma Online', tag: 'Cero Config', tag_kind: 'ok', tip_title: 'Hosting Web Sin Instalación', tip: 'Sube tu .safetensors a Civitai / Shakker / Replicate y genera desde cualquier navegador.', tip_meta: 'Sin GPU local' },
        ],
      },
      ja: {
        advice: '{chip}（RAM {ram}GB・大容量 GPU なし）を検出：CPU 推論は時間がかかるため、学習済み .safetensors はクラウド ComfyUI またはオンライン LoRA 実行環境での利用を強く推奨します。',
        cards: [
          { title: 'クラウド ComfyUI', tag: '最優先推奨', tag_kind: 'accent', tip_title: '高速クラウド推論 · 24G GPU', tip: 'ModelScope / RunPod / AutoDL 等の ComfyUI に .safetensors を載せて数十倍速で生成。', tip_meta: 'FLUX / SDXL 対応' },
          { title: 'オンライン生成スタジオ', tag: '設定不要', tag_kind: 'ok', tip_title: '環境構築不要 · オンライン LoRA 実行', tip: 'Civitai / Shakker / Replicate などに .safetensors をアップロードしてブラウザから即利用。', tip_meta: 'GPU 不要' },
        ],
      },
      ko: {
        advice: '{chip} (RAM {ram}GB, 대용량 외장 GPU 없음) 감지: CPU 생성은 매우 느리므로 학습된 .safetensors를 클라우드 ComfyUI 또는 온라인 LoRA 스튜디오에서 실행하는 것을 강력 권장합니다.',
        cards: [
          { title: '클라우드 ComfyUI', tag: '최우선 추천', tag_kind: 'accent', tip_title: '고속 클라우드 추론 · 24G GPU', tip: 'ModelScope / AutoDL / RunPod ComfyUI에 .safetensors를 올려 CPU 대비 수십 배 빠르게 생성하세요.', tip_meta: 'FLUX / SDXL 지원' },
          { title: '온라인 생성 스튜디오', tag: '설정 불필요', tag_kind: 'ok', tip_title: '설치 없는 웹 호스팅', tip: 'Civitai / Shakker / Replicate 등에 .safetensors를 업로드하고 브라우저에서 바로 생성하세요.', tip_meta: '로컬 GPU 불필요' },
        ],
      },
    },
  };

  const MACHINE_META_I18N = {
    'zh-CN': { adviceTitle: '{title} 硬件建议', lockedMeta: '首次启动已探测并永久锁定', lockedMetaAt: '首次启动已锁定 · {date}' },
    'zh-TW': { adviceTitle: '{title} 硬體建議', lockedMeta: '首次啟動已探測並永久鎖定', lockedMetaAt: '首次啟動已鎖定 · {date}' },
    en: { adviceTitle: '{title} Hardware Advice', lockedMeta: 'Detected & locked on first launch', lockedMetaAt: 'Locked on first launch · {date}' },
    es: { adviceTitle: 'Guía de Hardware · {title}', lockedMeta: 'Detectado y bloqueado al primer inicio', lockedMetaAt: 'Bloqueado al inicio · {date}' },
    ja: { adviceTitle: '{title} ハードウェア推奨', lockedMeta: '初回起動時に検出・固定済み', lockedMetaAt: '初回検出で固定 · {date}' },
    ko: { adviceTitle: '{title} 하드웨어 가이드', lockedMeta: '최초 실행 시 감지 및 영구 고정됨', lockedMetaAt: '최초 감지 고정 · {date}' },
  };

  function getMachineLocalized(profile) {
    if (!profile) return null;
    const pid = MACHINE_PROFILES_I18N[profile.profile_id] ? profile.profile_id : 'apple_16g';
    const langPack = MACHINE_PROFILES_I18N[pid][currentLang] || MACHINE_PROFILES_I18N[pid]['zh-CN'];
    const metaPack = MACHINE_META_I18N[currentLang] || MACHINE_META_I18N['zh-CN'];
    const vars = {
      chip: profile.chip || 'Local Device',
      gpu: profile.gpu_name || profile.chip || 'GPU',
      ram: String(profile.ram_gb || 16),
      vram: String(profile.vram_gb || profile.ram_gb || 8),
      title: profile.display_title || `${profile.chip || 'Local'} · ${profile.ram_gb || 16}GB`,
      date: (profile.detected_at || '').slice(0, 10),
    };
    const fmt = str => String(str || '').replace(/\{(chip|gpu|ram|vram|title|date)\}/g, (_, k) => vars[k] ?? '');
    return {
      displayTitle: vars.title,
      tipTitle: fmt(metaPack.adviceTitle),
      advice: fmt(langPack.advice),
      tipMeta: vars.date ? fmt(metaPack.lockedMetaAt) : metaPack.lockedMeta,
      cards: (langPack.cards || []).map(c => ({
        title: fmt(c.title),
        tag: fmt(c.tag),
        tag_kind: c.tag_kind || 'accent',
        tip_title: fmt(c.tip_title),
        tip: fmt(c.tip),
        tip_meta: fmt(c.tip_meta),
      })),
    };
  }

  function translateTip(raw) {
    if (!raw || currentLang === 'zh-CN') return raw;
    if (window.LoomI18nTips && window.LoomI18nTips.translateTip) {
      return window.LoomI18nTips.translateTip(raw, currentLang);
    }
    return translateText(raw);
  }

  function getLang() { return currentLang; }
  function getInfo() { return LANG_MAP[currentLang] || LANGUAGES[0]; }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  return {
    LANGUAGES,
    getLang,
    getInfo,
    setLang,
    t,
    translateText,
    translateTip,
    getMachineLocalized,
    applyStaticDOM,
    translateDynamicSubtree,
    setSafeText,
    onChange,
  };
})();
