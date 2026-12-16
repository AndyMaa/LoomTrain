// LoomTrain 6-Language Hover Tooltip & Small-Print Translation Engine
// Covers every static data-tip / data-tip-title / data-tip-meta in index.html
// plus dynamic tooltips (dataset chips, image cards, HF model cards, platform guides,
// ruler panel, step explanations, hardware advice, Brain Hub rows, and toasts).
window.LoomI18nTips = (() => {
  // Compact tuple format: [zh-TW, en, es, ja, ko]
  const LANG_IDX = { 'zh-TW': 0, en: 1, es: 2, ja: 3, ko: 4 };

  const EXACT = {
    // ==================== Topbar ====================
    '可视化自适应设计模型训练台 · 从素材清洗到云端步进训练一站闭环': [
      '視覺化自適應設計模型訓練台 · 從素材清洗到雲端步進訓練一站閉環',
      'Visual adaptive AI design model studio — end-to-end from dataset curation to guided cloud training',
      'Estudio visual adaptativo de entrenamiento IA — de limpieza de datos a entrenamiento guiado en la nube',
      'ビジュアル適応型デザインモデル学習スタジオ · 素材整理からクラウド段階学習まで完結',
      '비주얼 적응형 디자인 모델 학습 스튜디오 · 데이터 정제부터 클라우드 단계 학습까지 원스톱',
    ],
    '01 素材清洗': ['01 素材清洗', '01 Dataset Curation', '01 Limpieza de Dataset', '01 素材クレンジング', '01 데이터 정제'],
    '00 方向探索与素材搜集': ['00 方向探索與素材蒐集', '00 Explore & Auto-Collect', '00 Explorar y Recopilar', '00 方向探索と自動収集', '00 방향 탐색 및 자동 수집'],
    '没有训练资料或还没定方向？基于开源基座挑选训练方向，或直接与大模型对话自动搜索打包 .zip 训练集存入新建文件夹': [
      '還沒有訓練資料或還沒定方向？基於開源基座挑選訓練方向，或直接與大模型對話自動搜尋打包 .zip 訓練集存入新建資料夾',
      'No dataset or direction yet? Pick an open-source base direction or chat with your chosen LLM to search and pack a .zip dataset into a new folder',
      '¿Sin datos ni dirección? Elige una dirección sobre modelos abiertos o conversa con tu IA para buscar y guardar un .zip en carpeta nueva',
      '学習素材や方向が未定でも安心：オープン基盤向けの方向を選ぶか LLM と対話して高解像度画像を検索し新規フォルダへ .zip 保存',
      '학습 자료나 방향이 없으신가요? 오픈소스 베이스 기반 추천 방향을 고르거나 선택한 모델과 대화해 새 폴더에 .zip 데이터셋을 자동 구축하세요',
    ],
    '零素材起步 · 方向规划与自动搜集打包': [
      '零素材起步 · 方向規劃與自動蒐集打包',
      'Zero-Dataset Start · Direction Advisor & Auto .zip Builder',
      'Inicio Sin Datos · Asesor de Dirección y Creador Automático de .zip',
      '素材ゼロから開始 · 方向設計と自動 .zip データセット構築',
      '자료 없이 시작 · 학습 방향 설계 및 자동 .zip 패키징',
    ],
    '还没有训练资料或不确定训练方向？先从下方挑选基于开源基座的热门训练方向（如商业设计、UI 图标、产品包装、东方器物等），或直接在底部对话框按 Tab 采纳浅色提示词与所选大模型对话，自动搜集高清无水印参考图并整理打包为 .zip 存入新建文件夹。': [
      '還沒有訓練資料或不確定訓練方向？先從下方挑選基於開源基座的熱門訓練方向（如商業設計、UI 圖示、產品包裝、東方器物等），或直接在底部對話框按 Tab 採納淺色提示詞與所選大模型對話，自動蒐集高清無浮水印參考圖並整理打包為 .zip 存入新建資料夾。',
      'No training files or direction yet? Pick a curated open-source base direction below (design, UI icons, packaging, crafts), or press Tab in the dialog to accept the ghost prompt — your chosen LLM will search high-res references and pack them as a .zip inside a new folder.',
      '¿Sin archivos ni dirección? Elige una dirección abajo o pulsa Tab en el cuadro de diálogo para aceptar la sugerencia: el modelo buscará imágenes HD sin marca de agua y creará un .zip en una carpeta nueva.',
      '学習素材や方向が未定ですか？下のオープン基盤向け方向を選ぶか、対話欄で Tab を押して薄い提案プロンプトを採用すると、選択したモデルが高解像度画像を検索し新規フォルダへ .zip として整理します。',
      '학습 자료나 방향이 정해지지 않았나요? 아래 추천 방향을 고르거나 입력창에서 Tab 키로 흐린 제안 프롬프트를 채택하면 선택한 모델이 고해상도 이미지를 검색해 새 폴더에 .zip으로 저장합니다.',
    ],
    '本机硬件与开源基座适配': [
      '本機硬體與開源基座適配',
      'Local Hardware & Open-Source Base Compatibility',
      'Compatibilidad de Hardware Local y Modelos Abiertos',
      '本機ハードウェアとオープン基盤の適合',
      '로컬 하드웨어 및 오픈소스 베이스 호환성',
    ],
    '已根据本机硬件档案智能匹配最适合本地离线部署或云端高速训练的开源基座方向。': [
      '已根據本機硬體檔案智慧匹配最適合本地離線部署或雲端高速訓練的開源基座方向。',
      'Automatically matched open-source base model directions tailored to your locked local hardware profile.',
      'Direcciones de modelos abiertos adaptadas automáticamente al perfil de hardware de tu equipo.',
      '初回ロックされた本機ハードウェアプロファイルに合わせ、最適なオープン基盤方向を自動マッチングしています。',
      '감지된 로컬 하드웨어 프로필에 맞춰 최적의 오픈소스 베이스 학습 방향을 매칭했습니다.',
    ],
    '清空当前探索对话记录并重新挑选训练方向': [
      '清空目前探索對話記錄並重新挑選訓練方向',
      'Clear current exploration thread and pick a new direction',
      'Limpiar conversación actual y elegir otra dirección',
      '現在の対話履歴をクリアして方向を選び直す',
      '현재 대화 기록을 비우고 새로운 학습 방향 선택',
    ],
    '收起或展开训练方向推荐卡片': [
      '收起或展開訓練方向推薦卡片',
      'Collapse or expand recommended training direction cards',
      'Ocultar o mostrar las tarjetas de direcciones recomendadas',
      '推奨学習方向カードを折りたたむ／展開する',
      '추천 학습 방향 카드 접기 또는 펼치기',
    ],
    'Hugging Face 开源模型分类': [
      'Hugging Face 開源模型分類',
      'Hugging Face Open-Source Model Taxonomy',
      'Categorías de Modelos Abiertos Hugging Face',
      'Hugging Face オープンソースモデル分類',
      'Hugging Face 오픈소스 모델 분류',
    ],
    '结合本机硬件智能筛选，同时按 Hugging Face 官方开源任务模态提供 36 个精选训练方向；点击任意卡片即在下方生成专属浅色提示词。': [
      '結合本機硬體智慧篩選，同時按 Hugging Face 官方開源任務模態提供 36 個精選訓練方向；點擊任意卡片即在下方生成專屬淺色提示詞。',
      'Combines local hardware smart picks with 36 curated directions across official Hugging Face open-source task modalities. Click any card to preview its prompt.',
      'Combina recomendaciones según tu hardware con 36 direcciones organizadas por categorías oficiales de Hugging Face. Haz clic en una tarjeta para generar su prompt.',
      '本機ハードウェア連動の推奨に加え、Hugging Face 公式タスク分類の 36 方向を収録。カード選択で専用プロンプトを生成します。',
      '로컬 하드웨어 맞춤 추천과 Hugging Face 공식 오픈소스 태스크별 36개 학습 방향을 제공합니다. 카드를 누르면 전용 프롬프트가 생성됩니다.',
    ],
    '当前训练方向': ['目前訓練方向', 'Active Training Direction', 'Dirección Activa', '現在の学習方向', '현재 학습 방향'],
    '点击上方任意方向卡片可切换浅色提示词，也可直接在输入框自由输入你的专属方向。': [
      '點擊上方任意方向卡片可切換淺色提示詞，亦可直接在輸入框自由輸入你的專屬方向。',
      'Click any direction card above to switch the ghost prompt, or type any custom direction directly in the box.',
      'Haz clic en cualquier tarjeta arriba para cambiar la sugerencia, o escribe tu propia dirección.',
      '上の方向カードをクリックして提案プロンプトを切り替えるか、独自の方向を直接入力できます。',
      '위 방향 카드를 클릭해 추천 프롬프트를 바꾸거나 원하는 방향을 직접 입력하세요.',
    ],
    '搜集整理张数': ['蒐集整理張數', 'Target Image Count', 'Cantidad de Imágenes', '収集枚数', '수집 이미지 수'],
    '新建文件夹固定路径': [
      '新建資料夾固定路徑',
      'Fixed Save Path for New Folders',
      'Ruta Fija de Carpetas Nuevas',
      '新規フォルダの固定保存先',
      '새 폴더 고정 저장 경로',
    ],
    '每次搜集整理都会自动在此目录下按「主题_时间戳」新建独立文件夹并打包 .zip；点击可修改固定路径或直接打开目录。': [
      '每次蒐集整理都會自動在此目錄下按「主題_時間戳記」新建獨立資料夾並打包 .zip；點擊可修改固定路徑或直接打開目錄。',
      'Every collection auto-creates a clean "<Topic>_<Timestamp>" subfolder & .zip inside this fixed directory. Click to change path or reveal folder.',
      'Cada recopilación crea automáticamente una subcarpeta "<Tema>_<Fecha>" y su .zip en esta ruta fija. Haz clic para cambiarla o abrirla.',
      '収集ごとにこの固定フォルダ配下へ「テーマ_日時」フォルダと .zip を自動作成します。クリックで保存先を変更・表示できます。',
      '수집할 때마다 이 고정 경로 아래에 "<주제>_<날짜>" 새 폴더와 .zip이 자동 생성됩니다. 클릭해 경로를 변경하거나 폴더를 열 수 있습니다.',
    ],
    '点击切换每次搜索并整理进新建文件夹 .zip 的精选参考图数量（12 / 18 / 24 张）。': [
      '點擊切換每次搜尋並整理進新建資料夾 .zip 的精選參考圖數量（12 / 18 / 24 張）。',
      'Click to cycle how many curated images to search and pack into the new folder .zip (12 / 18 / 24).',
      'Haz clic para cambiar cuántas imágenes buscar y guardar en el .zip nuevo (12 / 18 / 24).',
      'クリックで新規フォルダの .zip に収集する画像枚数（12 / 18 / 24 枚）を切り替えます。',
      '클릭하여 새 폴더 .zip에 수집할 이미지 장수(12 / 18 / 24장)를 전환합니다.',
    ],
    '按下键盘 Tab 键（或点击此处）即可一键采纳框内浅色提示词': [
      '按下鍵盤 Tab 鍵（或點擊此處）即可一鍵採納框內淺色提示詞',
      'Press Tab (or click here) to accept the light ghost prompt into the editor',
      'Pulsa Tab (o haz clic aquí) para aceptar la sugerencia en el cuadro de texto',
      'Tab キー（またはここをクリック）で薄い提案プロンプトを入力欄に採用します',
      'Tab 키를 누르거나 여기를 클릭해 흐린 제안 프롬프트를 바로 채택합니다',
    ],
    '选择对话与搜集大模型': ['選擇對話與蒐集大模型', 'Select Chat & Search Model', 'Seleccionar Modelo IA', '対話・収集モデルを選択', '대화 및 수집 모델 선택'],
    '直接选择本机已接入的订阅 CLI / Ollama / API 模型来规划训练方向并搜集整理 .zip 数据集。': [
      '直接選擇本機已接入的訂閱 CLI / Ollama / API 模型來規劃訓練方向並蒐集整理 .zip 資料集。',
      'Pick any connected CLI subscription, local Ollama, or API model on your machine to plan directions and build a .zip dataset.',
      'Elige cualquier modelo CLI, Ollama local o API conectado para planificar y crear tu dataset .zip.',
      '接続済みのサブスク CLI / ローカル Ollama / API モデルを選んで方向設計と .zip 収集を実行します。',
      '연결된 구독 CLI / 로컬 Ollama / API 모델을 선택해 방향 설계 및 .zip 데이터셋 구축을 수행합니다.',
    ],
    '开始对话或搜集打包（Enter）': [
      '開始對話或蒐集打包（Enter）',
      'Send & Collect .zip Dataset (Enter)',
      'Enviar y Crear .zip (Enter)',
      '送信して検索・.zip 作成（Enter）',
      '전송 및 .zip 수집 시작 (Enter)',
    ],
    '让所选模型分析训练方向，或直接全网检索高清无水印参考图、生成触发词标注并打包为 .zip 存入新建文件夹。': [
      '讓所選模型分析訓練方向，或直接全網檢索高清無浮水印參考圖、生成觸發詞標註並打包為 .zip 存入新建資料夾。',
      'Let your chosen model advise on directions or search high-res references, write trigger captions, and pack a .zip in a new folder.',
      'Permite al modelo elegido recomendar direcciones o buscar referencias HD, generar captions y guardar un .zip en carpeta nueva.',
      '選択したモデルが学習方向を提案、または透かしなし高解像度画像を検索して記述付き .zip を新規フォルダに保存します。',
      '선택한 모델이 학습 방향을 제안하거나 고해상도 참고 이미지를 검색해 트리거 캡션과 함께 새 폴더에 .zip으로 저장합니다.',
    ],
    '重新扫描本机已登录订阅模型与本地 Ollama': [
      '重新掃描本機已登入訂閱模型與本地 Ollama',
      'Rescan signed-in subscription CLI models and local Ollama',
      'Reescanear modelos CLI conectados y Ollama local',
      'ログイン済み CLI モデルとローカル Ollama を再スキャン',
      '로그인된 구독 CLI 모델 및 로컬 Ollama 다시 스캔',
    ],
    '零素材起步 · AI 探索方向并自动搜集': [
      '零素材起步 · AI 探索方向並自動蒐集',
      'Zero-Dataset Start · AI Direction & Dataset Collector',
      'Inicio Sin Datos · Explorar y Recopilar con IA',
      '素材ゼロから開始 · AI 方向探索と自動収集',
      '자료 없이 시작 · AI 방향 탐색 및 자동 수집',
    ],
    '还没有训练资料或不确定训练方向？前往「00 探索」挑选开源基座方向，按 Tab 采纳提示词让大模型自动搜集并打包成 .zip 存入新建文件夹。': [
      '還沒有訓練資料或不確定訓練方向？前往「00 探索」挑選開源基座方向，按 Tab 採納提示詞讓大模型自動蒐集並打包成 .zip 存入新建資料夾。',
      'No dataset or direction yet? Head to 00 Explore, pick an open-source base direction, press Tab to accept the prompt, and let AI pack a .zip in a new folder.',
      '¿Sin datos ni dirección? Ve a 00 Explorar, pulsa Tab para aceptar la sugerencia y deja que la IA cree tu .zip en una carpeta nueva.',
      '素材や方向が未定ですか？「00 探索」で方向を選び Tab でプロンプトを採用すると、AI が新規フォルダに .zip 学習セットを自動構築します。',
      '자료나 방향이 없나요? 「00 탐색」에서 방향을 고르고 Tab으로 프롬프트를 채택해 새 폴더에 .zip 데이터셋을 자동 생성하세요.',
    ],
    '导入本地素材，一键让大模型筛除废图、去重并生成独立触发词': [
      '匯入本地素材，一鍵讓大模型篩除廢圖、去重並生成獨立觸發詞',
      'Import local images, let AI filter rejects & duplicates in one click, and generate a unique trigger word',
      'Importa imágenes locales, filtra descartes y duplicados con IA y genera una palabra clave única',
      'ローカル素材を読み込み、AI で不要画像除外・重複排除・トリガー語生成を一括実行',
      '로컬 이미지를 불러와 AI 품질 평가·중복 제거·트리거 단어 자동 생성',
    ],
    '02 基座选择': ['02 基座選擇', '02 Base Models', '02 Modelos Base', '02 ベースモデル選択', '02 베이스 모델'],
    '从 Hugging Face Hub 实时检索或粘贴任意开源生图/视频基座仓库（FLUX / SDXL / SD3.5 / Qwen-Image / 自定义）': [
      '從 Hugging Face Hub 即時檢索或貼上任意開源生圖/影片基座倉庫（FLUX / SDXL / SD3.5 / Qwen-Image / 自訂）',
      'Search Hugging Face Hub live or paste any open-source model repo (FLUX / SDXL / SD3.5 / Qwen-Image / custom)',
      'Busca en vivo en Hugging Face Hub o pega cualquier repo abierto (FLUX / SDXL / SD3.5 / Qwen-Image / custom)',
      'Hugging Face Hub から任意のオープンソース基座をリアルタイム検索または owner/repo を直接指定',
      'Hugging Face Hub에서 오픈소스 모델을 실시간 검색하거나 원하는 owner/repo 직접 연결',
    ],
    '03 平台算力': ['03 平台算力', '03 Compute Platform', '03 Plataforma GPU', '03 GPU プラットフォーム', '03 GPU 컴퓨트'],
    '选择魔搭 / Colab / Kaggle / AutoDL 等云端 GPU 与拟合倾向': [
      '選擇魔搭 / Colab / Kaggle / AutoDL 等雲端 GPU 與擬合傾向',
      'Choose ModelScope / Colab / Kaggle / AutoDL / RunPod cloud GPUs and fit intensity',
      'Elige ModelScope / Colab / Kaggle / AutoDL / RunPod y ajusta la intensidad de ajuste',
      'ModelScope / Colab / Kaggle / AutoDL などのクラウド GPU と適合強度を選択',
      'ModelScope / Colab / Kaggle / AutoDL 등 클라우드 GPU와 학습 강도 설정',
    ],
    '04 步进训练': ['04 步進訓練', '04 Guided Training', '04 Entrenamiento Guiado', '04 ステップ学習', '04 단계별 학습'],
    '04 步进训练 · 需先选择基座': [
      '04 步進訓練 · 需先選擇基座',
      '04 Guided Training · Base Model Required',
      '04 Entrenamiento · Requiere Modelo Base',
      '04 ステップ学習 · ベースモデル必須',
      '04 단계별 학습 · 베이스 모델 필요',
    ],
    '请先前往「02 基座」挑选或检索一个 Hugging Face 基座模型，再进入训练阶段': [
      '請先前往「02 基座」挑選或檢索一個 Hugging Face 基座模型，再進入訓練階段',
      'Please choose or search a Hugging Face base model in "02 Base" first before entering training',
      'Elige o busca primero un modelo base de Hugging Face en "02 Base" antes de entrenar',
      '先に「02 ベース」で Hugging Face のベースモデルを選択してから学習段階へ進んでください',
      '먼저 "02 베이스"에서 Hugging Face 베이스 모델을 선택한 뒤 학습 단계로 들어가세요',
    ],
    '请先前往「02 基座」选择训练基座模型，再进入训练舱': [
      '請先前往「02 基座」選擇訓練基座模型，再進入訓練艙',
      'Select a base model in "02 Base" first to unlock the Training Cockpit',
      'Selecciona primero un modelo base en "02 Base" para entrar al entrenamiento',
      '先に「02 ベース」でベースモデルを選択すると学習コックピットが開放されます',
      '먼저 "02 베이스"에서 베이스 모델을 선택해야 학습실로 입장할 수 있습니다',
    ],
    '请先选择基座': ['請先選擇基座', 'Select a Base Model First', 'Elige un Modelo Base', '先にベースモデルを選択', '먼저 베이스 모델 선택'],
    '尚未选择训练基座，请先在「02 基座」挑选或检索模型后再进入训练阶段': [
      '尚未選擇訓練基座，請先在「02 基座」挑選或檢索模型後再進入訓練階段',
      'No base model selected yet — pick or search a model in "02 Base" before entering training',
      'Aún no eliges modelo base: selecciona o busca uno en "02 Base" antes de entrenar',
      'ベースモデルが未選択です。「02 ベース」でモデルを選んでから学習へ進んでください',
      '학습 베이스 모델이 선택되지 않았습니다. "02 베이스"에서 모델을 먼저 선택해 주세요',
    ],
    '每步依据真实终端反馈动态决策，报错自动修复或请你拍板': [
      '每步依據真實終端回饋動態決策，報錯自動修復或請你拍板',
      'Adapts each step to real terminal output — auto-repairs errors or asks for your call',
      'Decide dinámicamente cada paso según tu terminal real; repara errores automáticamente o te consulta',
      '各ステップを端末の実出力に応じて動的判断し、エラー自動修復または選択を提示',
      '매 단계 실제 터미널 출력에 맞춰 동적으로 명령을 생성하고 오류를 자동 복구',
    ],
    '05 模型资产': ['05 模型資產', '05 Model Assets', '05 Activos del Modelo', '05 モデル資産', '05 모델 자산'],
    '查看已打包的清洗数据集与针对你本机硬件的部署方案': [
      '查看已打包的清洗資料集與針對你本機硬體的部署方案',
      'View exported curated datasets and tailored local hardware deployment options',
      'Revisa los datasets empaquetados y recomendaciones de despliegue para tu equipo',
      '書き出したデータパックとローカル端末向けデプロイ提案を確認',
      '내보낸 정제 데이터셋과 로컬 하드웨어 맞춤 배포 가이드 확인',
    ],
    '实时引擎状态': ['即時引擎狀態', 'Live Engine Status', 'Estado del Motor', 'エンジン状態', '실시간 엔진 상태'],
    '就绪 · 导入素材即可开始': [
      '就緒 · 匯入素材即可開始',
      'Ready · Import images to get started',
      'Listo · Importa imágenes para empezar',
      '待機中 · 素材を読み込むと開始できます',
      '준비됨 · 이미지를 불러오면 바로 시작합니다',
    ],
    '切换接入的大模型 / Harness': [
      '切換接入的大模型 / Harness',
      'Switch Connected LLM / Harness',
      'Cambiar LLM / Harness Conectado',
      '接続中の LLM / Harness を切り替え',
      '연결된 LLM / Harness 변경',
    ],
    '直接复用你本机已订阅的 Antigravity / Claude / Codex / Gemini / Ollama，无需额外购买 API': [
      '直接複用你本機已訂閱的 Antigravity / Claude / Codex / Gemini / Ollama，無需額外購買 API',
      'Reuse your existing Antigravity / Claude / Codex / Gemini / Ollama subscriptions locally with zero extra API cost',
      'Reutiliza tus suscripciones locales de Antigravity / Claude / Codex / Gemini / Ollama sin comprar API extra',
      '本機の Antigravity / Claude / Codex / Gemini / Ollama サブスクをそのまま活用（追加 API 不要）',
      '로컬에 설치된 Antigravity / Claude / Codex / Gemini / Ollama 구독을 추가 API 비용 없이 바로 연동',
    ],
    '切换界面显示语言（简 / 繁 / EN / ES / 日 / 한）': [
      '切換介面顯示語言（简 / 繁 / EN / ES / 日 / 한）',
      'Switch display language (简 / 繁 / EN / ES / 日 / 한)',
      'Cambiar idioma de la interfaz (简 / 繁 / EN / ES / 日 / 한)',
      '表示言語を切り替え（简 / 繁 / EN / ES / 日 / 한）',
      '인터페이스 표시 언어 전환 (简 / 繁 / EN / ES / 日 / 한)',
    ],
    '项目草稿 · 跨天续训管理': [
      '專案草稿 · 跨天續訓管理',
      'Project Drafts · Cross-Session Resume',
      'Borradores · Continuar Entre Sesiones',
      'プロジェクト下書き · 再開管理',
      '프로젝트 초안 · 세션 이어하기',
    ],
    '退出应用会自动清空临时缓存保证干净启动；如需跨天续训或并行管理多套 LoRA，可在此随时保存与一键恢复项目草稿。': [
      '退出應用會自動清空臨時快取確保乾淨啟動；如需跨天續訓或並行管理多套 LoRA，可在此隨時儲存與一鍵恢復專案草稿。',
      'Temporary cache clears on exit for a clean start. Save and restore permanent project drafts here to resume across days or manage multiple LoRAs.',
      'La caché temporal se limpia al salir. Guarda y restaura borradores permanentes aquí para continuar otro día o gestionar varios LoRA.',
      '終了時に一時キャッシュは自動クリアされます。日をまたぐ継続学習や複数 LoRA 管理には、ここで永続下書きを保存・復元できます。',
      '종료 시 임시 캐시는 깔끔하게 비워집니다. 여러 날 이어서 학습하거나 다중 LoRA를 관리하려면 여기서 영구 초안을 저장·복원하세요.',
    ],
    '将此文件夹或 .zip 永久收藏到上方「数据集」快捷栏（支持任意操作系统路径）': [
      '將此資料夾或 .zip 永久收藏到上方「資料集」快捷欄（支援任意作業系統路徑）',
      'Bookmark this folder or .zip permanently into the Datasets bar above (macOS / Windows / Linux paths)',
      'Guarda esta carpeta o .zip de forma permanente en la barra superior de Datasets',
      'このフォルダまたは .zip を上の「データセット」バーに恒久お気に入り登録します',
      '이 폴더 또는 .zip을 위 「데이터셋」 빠른 바에 영구 즐겨찾기합니다',
    ],
    '立即停止当前清洗与视觉打分任务': [
      '立即停止目前清洗與視覺打分任務',
      'Stop the active curation & scoring task immediately',
      'Detener de inmediato la tarea de limpieza actual',
      '現在のクレンジング・採点タスクを直ちに停止します',
      '진행 중인 데이터 정제 및 채점 작업을 즉시 중지합니다',
    ],
    '立即中止当前大模型诊断调用': [
      '立即中止目前大模型診斷呼叫',
      'Abort the active LLM diagnosis request immediately',
      'Cancelar de inmediato el diagnóstico de IA en curso',
      '現在の LLM 診断リクエストを直ちに中止します',
      '진행 중인 LLM 진단 호출을 즉시 중단합니다',
    ],
    '项目草稿已保存': ['專案草稿已儲存', 'Project Draft Saved', 'Borrador Guardado', '下書きを保存しました', '프로젝트 초안 저장됨'],
    '跨天重启后可一键恢复': ['跨天重啟後可一鍵恢復', 'Resume anytime across restarts', 'Reanuda tras reiniciar', '再起動後もワンクリック復元可能', '재시작 후에도 원클릭 복원 가능'],
    '草稿已删除': ['草稿已刪除', 'Draft Deleted', 'Borrador Eliminado', '下書きを削除しました', '초안 삭제됨'],
    '已恢复项目草稿': ['已恢復專案草稿', 'Project Draft Restored', 'Borrador Restaurado', '下書きを復元しました', '프로젝트 초안 복원됨'],
    '已收藏到快捷数据集': ['已收藏至快捷資料集', 'Bookmarked to Datasets', 'Guardado en Datasets', 'データセットにお気に入り追加', '데이터셋 즐겨찾기에 추가됨'],
    '已移除收藏目录': ['已移除收藏目錄', 'Bookmark Removed', 'Ruta Eliminada', 'お気に入りから削除しました', '즐겨찾기 폴더 제거됨'],
    '已按勾选结果重新打包': ['已按勾選結果重新打包', 'Repacked Selected Images', 'Reempaquetado con Selección', '選択した画像で再梱包完了', '선택한 이미지로 재패키징 완료'],
    '已停止清洗': ['已停止清洗', 'Curation Stopped', 'Limpieza Detenida', 'クレンジングを停止しました', '정제 작업 중지됨'],
    '已停止诊断': ['已停止診斷', 'Diagnosis Stopped', 'Diagnóstico Detenido', '診断を停止しました', '진단 중지됨'],
    '已停止当前生成': ['已停止目前生成', 'Generation Stopped', 'Generación Detenida', '生成を停止しました', '현재 생성 중지됨'],
    '切换深空暗色 / 暖白亮色主题': [
      '切換深空暗色 / 暖白亮色主題',
      'Toggle Dark / Light theme',
      'Cambiar tema oscuro / claro',
      'ダーク / ライトテーマを切り替え',
      '다크 / 라이트 테마 전환',
    ],
    '减弱动效模式': ['減弱動效模式', 'Reduced Motion', 'Movimiento Reducido', '視差効果を減らす', '동작 줄이기'],
    '开启后关闭所有流光、色散波与 3D 倾转，降级为 150ms 极简淡入淡出': [
      '開啟後關閉所有流光、色散波與 3D 傾轉，降級為 150ms 極簡淡入淡出',
      'Disables beams, dispersion waves, and 3D tilt, falling back to crisp 150ms fades',
      'Desactiva haces, ondas y efectos 3D usando transiciones suaves de 150 ms',
      '光彩・色散波・3D 傾きを停止し、150ms のシンプルなフェードに切り替えます',
      '글로우·색수차 파동·3D 틸트를 끄고 150ms 깔끔한 페이드로 전환합니다',
    ],

    // ==================== Stage 01: Clean ====================
    'AI 质检与清洗能力': ['AI 質檢與清洗能力', 'AI Curation & Quality Engine', 'Motor de Limpieza IA', 'AI 品質検査・クレンジング', 'AI 품질 검사 및 정제'],
    '选定素材后一键交给大模型质检，留下最适合训练的精品。支持直接载入本地文件夹或压缩包，一键筛除水印、空白废图、重复构图与跑偏素材，并自动改写独立触发词。不填外部 API Key 时自动启用本地多维质检引擎（像素方差检空白 + dHash 感知去重 + 语义初筛）。': [
      '選定素材後一鍵交給大模型質檢，留下最適合訓練的精品。支援直接載入本地資料夾或壓縮包，一鍵篩除浮水印、空白廢圖、重複構圖與跑偏素材，並自動改寫獨立觸發詞。未填外部 API Key 時自動啟用本地多維質檢引擎（像素變異數檢空白 + dHash 感知去重 + 語意初篩）。',
      'Send your images to AI quality review in one click to keep only training-ready gems. Loads local folders or .zip archives, filters watermarks, blanks, duplicates & off-style shots, and rewrites a unique trigger word. Automatically falls back to the local pixel-variance + dHash + semantic engine without an external API key.',
      'Evalúa tus imágenes con IA en un clic para conservar solo las mejores. Carga carpetas o .zip, descarta marcas de agua, duplicados o imágenes fuera de estilo y unifica la palabra clave. Sin API externa usa el motor local de varianza + dHash.',
      '素材を選んでワンクリックで AI 品質検査し、学習に最適な画像だけを残します。フォルダや .zip を直接読み込み、透かし・空白・重複・画風ブレを除外してトリガー語を自動付与。外部 API なしでもローカル多軸検査（分散＋dHash＋意味選別）が動作します。',
      '이미지를 선택한 뒤 원클릭 AI 검수로 학습에 가장 적합한 샘플만 추려냅니다. 로컬 폴더나 .zip을 불러와 워터마크·공백·중복·스타일 이탈 이미지를 걸러내고 고유 트리거 단어를 일괄 적용합니다. 외부 API 키 없이도 로컬 다차원 검수 엔진이 자동 동작합니다.',
    ],
    '通过大模型质检、准备进入训练集的精品素材数量': [
      '通過大模型質檢、準備進入訓練集的精品素材數量',
      'High-quality images passed by AI and ready for the training set',
      'Imágenes aprobadas por IA listas para el conjunto de entrenamiento',
      'AI 検査を通過し学習セットへ採用される高品質素材の枚数',
      'AI 검수를 통과해 학습 데이터셋에 포함될 고품질 이미지 수',
    ],
    '建议人工快速扫一眼确认是否保留的边缘素材': [
      '建議人工快速掃一眼確認是否保留的邊緣素材',
      'Borderline images worth a quick manual check before keeping or dropping',
      'Imágenes dudosas que conviene revisar rápidamente de forma manual',
      '採用・除外の境界にあるため目視確認をおすすめする素材',
      '유지 또는 제외 여부를 한 번 빠르게 확인해 보면 좋은 경계 샘플',
    ],
    '检测到水印、空白、模糊、重复构图或跑偏的素材': [
      '偵測到浮水印、空白、模糊、重複構圖或跑偏的素材',
      'Images flagged for watermarks, blanks, blur, duplicates, or style mismatch',
      'Imágenes marcadas por marcas de agua, borrosidad, duplicados o estilo distinto',
      '透かし・空白・ボケ・重複構図・スタイル逸脱として検出された素材',
      '워터마크·공백·흐림·중복 구도 또는 스타일 불일치로 감지된 이미지',
    ],
    '目标风格描述': ['目標風格描述', 'Target Style Prompt', 'Descripción del Estilo Objetivo', '目標スタイル記述', '목표 스타일 설명'],
    '载入素材后，大模型会自动识别视觉风格并在此生成浅色建议；留空即自动采用，按 Tab 键可快速填入微调。': [
      '載入素材後，大模型會自動識別視覺風格並在此生成淺色建議；留空即自動採用，按 Tab 鍵可快速填入微調。',
      'Once images load, AI auto-detects their visual style and shows a subtle suggestion here. Leave blank to use it automatically, or press Tab to fill and edit.',
      'Al cargar imágenes, la IA detecta el estilo y muestra una sugerencia aquí. Déjalo vacío para adoptarla o pulsa Tab para editarla.',
      '素材を読み込むと AI が視覚スタイルを自動推定して淡い候補を表示します。空欄のまま自動採用でき、Tab キーで素早く取り込んで微調整できます。',
      '이미지를 불러오면 AI가 시각 스타일을 자동 분석해 옅은 제안 문구를 표시합니다. 비워두면 자동 적용되며 Tab 키로 바로 채워 수정할 수 있습니다.',
    ],
    'Tab 快速采纳建议': ['Tab 快速採納建議', 'Press Tab to accept suggestion', 'Pulsa Tab para aceptar', 'Tab で候補を採用', 'Tab으로 제안 채택'],
    '独立触发词': ['獨立觸發詞', 'Unique Trigger Word', 'Palabra Clave Única', '固有トリガー語', '고유 트리거 단어'],
    '载入素材后由大模型默认填写，可随时自由改写；清洗完成后会自动写入所有训练图片的 Caption 中。': [
      '載入素材後由大模型預設填寫，可隨時自由改寫；清洗完成後會自動寫入所有訓練圖片的 Caption 中。',
      'Auto-filled by AI after loading images and editable anytime; automatically injected into every training image caption during curation.',
      'Rellenada automáticamente por la IA al cargar imágenes y editable en cualquier momento; se escribe en los captions al limpiar.',
      '素材読込後に AI が自動で入力します（いつでも編集可）。クレンジング完了後、全学習画像の Caption に一括挿入されます。',
      '이미지 로드 후 AI가 자동으로 채워주며 언제든 수정할 수 있습니다. 정제 완료 시 모든 학습 이미지 Caption에 일괄 기록됩니다.',
    ],
    '按 Tab 微调': ['按 Tab 微調', 'Press Tab to edit', 'Pulsa Tab para ajustar', 'Tab で微調整', 'Tab으로 미세 조정'],
    '一键大模型清洗': ['一鍵大模型清洗', 'One-Click AI Curate', 'Limpieza IA en 1 Clic', 'AI ワンクリック整理', '원클릭 AI 정제'],
    '用当前接入的大模型或本地多维质检引擎逐张打分，自动筛除废图、去重并统一触发词。': [
      '用當前接入的大模型或本地多維質檢引擎逐張打分，自動篩除廢圖、去重並統一觸發詞。',
      'Scores every image with your connected LLM or local engine, removes rejects & duplicates, and unifies trigger captions.',
      'Evalúa cada imagen con tu LLM o motor local, elimina descartes y duplicados y unifica los captions.',
      '接続中の LLM またはローカル検査エンジンで全画像を採点し、不要画像除外・重複排除・トリガー語統一を一括実行します。',
      '연결된 LLM 또는 로컬 검수 엔진으로 모든 이미지를 채점하고 불량·중복 제거 및 트리거 단어 통일을 자동 수행합니다.',
    ],
    '本地数据集': ['本地資料集', 'Local Datasets', 'Datasets Locales', 'ローカルデータセット', '로컬 데이터셋'],
    '点击展开或收起全部扫描到的本地素材文件夹与压缩包；也可直接点右侧快捷芯片一键载入。': [
      '點擊展開或收起全部掃描到的本地素材資料夾與壓縮包；也可直接點右側快捷晶片一鍵載入。',
      'Expand or collapse all detected local image folders and .zip archives, or click any quick chip below to load immediately.',
      'Despliega u oculta todas las carpetas y archivos .zip detectados, o haz clic en cualquier chip rápido para cargar.',
      '検出されたローカル素材フォルダや .zip をすべて展開・折りたたみできます。下のチップからワンクリック読込も可能です。',
      '감지된 모든 로컬 이미지 폴더와 .zip 압축 파일을 펼치거나 접습니다. 아래 칩을 눌러 바로 불러올 수도 있습니다.',
    ],
    '粘贴任意本机文件夹或 .zip 压缩包的完整路径直接载入': [
      '貼上任意本機資料夾或 .zip 壓縮包的完整路徑直接載入',
      'Paste the full path of any local folder or .zip archive to load directly',
      'Pega la ruta completa de cualquier carpeta local o archivo .zip para cargar directamente',
      'ローカルフォルダまたは .zip ファイルのフルパスを貼り付けて直接読み込みます',
      '로컬 폴더 또는 .zip 압축 파일의 전체 경로를 붙여넣어 바로 불러옵니다',
    ],
    '从本机选取整个图片文件夹（在线与纯离线模式均可用）': [
      '從本機選取整個圖片資料夾（線上與純離線模式均可用）',
      'Pick an entire local image folder (works in both online and pure offline modes)',
      'Selecciona una carpeta completa de imágenes locales (funciona en modo online y sin conexión)',
      'ローカルから画像フォルダ全体を選択します（オンライン・オフライン両対応）',
      '로컬에서 이미지 폴더 전체를 선택합니다 (온라인·오프라인 모두 지원)',
    ],
    '点击选择文件，或直接将图片 / .zip 压缩包拖到此处上传': [
      '點擊選擇檔案，或直接將圖片 / .zip 壓縮包拖到此處上傳',
      'Click to pick files, or drag & drop images / .zip archives here to upload',
      'Haz clic para elegir archivos o arrastra imágenes / .zip aquí para subirlos',
      'クリックしてファイルを選択するか、画像や .zip をここへドラッグ＆ドロップ',
      '클릭하여 파일을 선택하거나 이미지 / .zip 파일을 여기로 드래그해 업로드하세요',
    ],
    '重新让大模型分析当前素材的视觉风格与触发词': [
      '重新讓大模型分析當前素材的視覺風格與觸發詞',
      'Re-run AI visual style & trigger word analysis on the current dataset',
      'Vuelve a analizar el estilo visual y la palabra clave del conjunto actual',
      '現在の素材の視覚スタイルとトリガー語を AI で再解析します',
      '현재 데이터셋의 시각 스타일과 트리거 단어를 AI로 다시 분석합니다',
    ],
    '切换用于风格识别与清洗的大模型': [
      '切換用於風格識別與清洗的大模型',
      'Switch the LLM / harness used for style detection and curation',
      'Cambia el modelo de IA usado para detectar estilo y limpiar',
      'スタイル推定・クレンジングに使う AI モデルを切り替えます',
      '스타일 분석 및 데이터 정제에 사용할 AI 모델을 변경합니다',
    ],
    '点击展开或收起大模型质检推理过程': [
      '點擊展開或收起大模型質檢推理過程',
      'Click to expand or collapse AI quality review reasoning steps',
      'Haz clic para expandir u ocultar el proceso de razonamiento de la IA',
      'クリックで AI 品質検査の推論ステップを展開・折りたたみ',
      '클릭하여 AI 품질 검수 추론 과정을 펼치거나 접습니다',
    ],
    '点击展开或收起大模型诊断推理过程': [
      '點擊展開或收起大模型診斷推理過程',
      'Click to expand or collapse AI diagnosis reasoning steps',
      'Haz clic para expandir u ocultar el proceso de diagnóstico de la IA',
      'クリックで AI 診断の推論ステップを展開・折りたたみ',
      '클릭하여 AI 진단 추론 과정을 펼치거나 접습니다',
    ],
    '查看全部已载入素材': ['查看全部已載入素材', 'Show all loaded images', 'Ver todas las imágenes cargadas', '読み込んだ全素材を表示', '불러온 모든 이미지 보기'],
    '仅查看已保留进入训练集的精选图': [
      '僅查看已保留進入訓練集的精選圖',
      'Show only selected images kept for training',
      'Mostrar solo imágenes conservadas para entrenar',
      '学習セットに採用された画像のみ表示',
      '학습셋에 유지된 선별 이미지만 보기',
    ],
    '仅查看边缘分数、建议人工复核的图片': [
      '僅查看邊緣分數、建議人工複核的圖片',
      'Show only borderline images flagged for manual review',
      'Mostrar solo imágenes dudosas para revisión manual',
      '目視確認が必要な境界スコア画像のみ表示',
      '수동 검토가 필요한 경계 점수 이미지만 보기',
    ],
    '仅查看建议剔除的低质 / 重复图': [
      '僅查看建議剔除的低質 / 重複圖',
      'Show only low-quality or duplicate images marked to drop',
      'Mostrar solo imágenes descartadas por baja calidad o duplicado',
      '低品質・重複として除外推奨された画像のみ表示',
      '저품질 또는 중복으로 제외 권장된 이미지만 보기',
    ],
    '一键全部保留': ['一鍵全部保留', 'Keep All Images', 'Conservar Todas', 'すべて一括採用', '모든 이미지 유지'],
    '直接将当前数据集中的所有图片标记为保留，无需等待 AI 清洗即可立即打包进入下一步。': [
      '直接將當前資料集中的所有圖片標記為保留，無需等待 AI 清洗即可立即打包進入下一步。',
      'Mark every image in this dataset as Keep in one click — skip AI curation and pack right away.',
      'Marca todas las imágenes de este dataset como Conservar en un clic para empaquetar al instante.',
      'データセット内の全画像をワンクリックで採用にし、AI クレンジングを待たずすぐ梱包へ進めます。',
      '현재 데이터셋의 모든 이미지를 원클릭으로 유지 표시해 AI 정제 없이 바로 패키징할 수 있습니다.',
    ],
    '多选批量管理': ['多選批次管理', 'Multi-Select Batch Edit', 'Selección Múltiple', '複数選択・一括操作', '다중 선택 일괄 관리'],
    '开启多选模式后，点击任意卡片即可勾选（支持 Shift 连选与空白处框选），随后批量设为保留、复核或剔除。': [
      '開啟多選模式後，點擊任意卡片即可勾選（支援 Shift 連選與空白處框選），隨後批次設為保留、複核或剔除。',
      'Toggle multi-select mode to click cards (Shift-click for ranges or drag empty space to lasso), then batch-mark as Keep, Review, or Drop.',
      'Activa la selección múltiple para elegir tarjetas con clic (Shift para rango o arrastra en el fondo) y aplicar Conservar, Revisar o Descartar.',
      '複数選択モードをオンにするとカードをクリックで選択でき（Shift 範囲選択・ドラッグ枠選択対応）、採用・確認・除外を一括設定できます。',
      '다중 선택 모드를 켜면 카드를 클릭해 선택(Shift 범위 선택 및 빈 공간 드래그 지원)한 뒤 유지·검토·제외를 일괄 적용할 수 있습니다.',
    ],
    '全选或取消全选当前视图中的所有素材': [
      '全選或取消全選當前檢視中的所有素材',
      'Select or deselect all images currently visible in this tab',
      'Seleccionar o deseleccionar todas las imágenes visibles en esta pestaña',
      '現在表示中の画像をすべて選択または選択解除します',
      '현재 탭에 표시된 모든 이미지를 전체 선택하거나 해제합니다',
    ],
    '将所选图片全部标记为保留': ['將所選圖片全部標記為保留', 'Mark all selected images as Keep', 'Marcar las seleccionadas como Conservar', '選択中の画像をすべて採用にする', '선택한 이미지를 모두 유지로 표시'],
    '将所选图片全部标记为待复核': ['將所選圖片全部標記為待複核', 'Mark all selected images as Review', 'Marcar las seleccionadas como Revisar', '選択中の画像をすべて要確認にする', '선택한 이미지를 모두 검토로 표시'],
    '将所选图片全部标记为剔除': ['將所選圖片全部標記為剔除', 'Mark all selected images as Drop', 'Marcar las seleccionadas como Descartar', '選択中の画像をすべて除外にする', '선택한 이미지를 모두 제외로 표시'],
    '清空选择并退出多选模式': ['清空選擇並退出多選模式', 'Clear selection and exit multi-select', 'Limpiar selección y salir', '選択を解除して複数選択を終了', '선택을 지우고 다중 선택 종료'],
    '已全部保留': ['已全部保留', 'All Images Kept', 'Todas Conservadas', 'すべて採用済み', '모두 유지 완료'],
    '批量操作完成': ['批次操作完成', 'Batch Update Done', 'Acción por Lote Lista', '一括更新完了', '일괄 작업 완료'],
    '将框选图片全部标记为保留': ['將框選圖片全部標記為保留', 'Mark all selected images as Keep', 'Marcar todas las seleccionadas como Conservar', '選択中の画像をすべて採用にする', '선택한 이미지를 모두 유지로 표시'],
    '将框选图片全部标记为剔除': ['將框選圖片全部標記為剔除', 'Mark all selected images as Drop', 'Marcar todas las seleccionadas como Descartar', '選択中の画像をすべて除外にする', '선택한 이미지를 모두 제외로 표시'],
    '取消当前框选': ['取消當前框選', 'Clear current selection', 'Cancelar selección actual', '現在の選択を解除', '현재 선택 해제'],
    '打包精选并选择基座': ['打包精選並選擇基座', 'Pack Selected & Choose Base Model', 'Empaquetar y Elegir Modelo Base', '採用素材を梱包してベース選択へ', '선별 패키징 후 베이스 선택'],
    '将保留的精品素材与统一触发词打包为 .zip，并进入下一阶段从 Hugging Face 任选训练基座。小提示：可点击「全部保留」或「多选」批量筛选，点击卡片可放大编辑描述。': [
      '將保留的精品素材與統一觸發詞打包為 .zip，並進入下一階段從 Hugging Face 任選訓練基座。小提示：可點擊「全部保留」或「多選」批次篩選，點擊卡片可放大編輯描述。',
      'Packages kept images & unified captions into a .zip and proceeds to Hugging Face base model selection. Tip: use "Keep All" or "Select" for batch curation, or click any card to preview & edit captions.',
      'Empaqueta las imágenes elegidas con sus captions en un .zip y avanza a elegir cualquier modelo base en Hugging Face. Tip: usa «Conservar todo» o «Selección» para gestionar lotes, o haz clic en una tarjeta para editar.',
      '採用画像と統一トリガー語を .zip に梱包し、Hugging Face ベースモデル選択へ進みます。ヒント：「すべて採用」や「複数選択」で一括操作、カードクリックで拡大＆Caption 編集できます。',
      '유지된 고품질 이미지와 통일된 트리거 단어를 .zip으로 패키징하고 Hugging Face 베이스 모델 선택 단계로 이동합니다. 팁: 「모두 유지」 또는 「다중 선택」으로 일괄 관리하거나 카드를 눌러 확대·편집할 수 있습니다.',
    ],
    '将保留的精品素材与统一触发词打包为 .zip，并进入下一阶段从 Hugging Face 任选训练基座。小提示：在画廊空白处拖动可框选多图，点击任意卡片可放大编辑描述。': [
      '將保留的精品素材與統一觸發詞打包為 .zip，並進入下一階段從 Hugging Face 任選訓練基座。小提示：在畫廊空白處拖動可框選多圖，點擊任意卡片可放大編輯描述。',
      'Packages kept images & unified captions into a .zip and proceeds to Hugging Face base model selection. Tip: drag across empty gallery space to lasso-select multiple cards, or click any card to preview & edit captions.',
      'Empaqueta las imágenes elegidas con sus captions en un .zip y avanza a elegir cualquier modelo base en Hugging Face. Tip: arrastra en la galería para seleccionar varias o haz clic en una tarjeta para editar.',
      '採用画像と統一トリガー語を .zip に梱包し、Hugging Face ベースモデル選択へ進みます。ヒント：余白をドラッグして複数選択、カードクリックで拡大＆Caption 編集できます。',
      '유지된 고품질 이미지와 통일된 트리거 단어를 .zip으로 패키징하고 Hugging Face 베이스 모델 선택 단계로 이동합니다. 팁: 빈 공간 드래그로 다중 선택, 카드 클릭으로 확대 및 Caption 편집이 가능합니다.',
    ],
    '3D 思考球 · 交互彩蛋': ['3D 思考球 · 互動彩蛋', '3D Thinking Orb · Interactive', 'Orbe 3D · Interactivo', '3D Thinking Orb · インタラクティブ', '3D Thinking Orb · 인터랙티브'],
    '支持图片画廊预览、一键大模型质检、框选批量筛图与原位编辑描述。点击此球可循环切换全部 9 种 Libraries.dev 3D 点阵形态。': [
      '支援圖片畫廊預覽、一鍵大模型質檢、框選批次篩圖與原位編輯描述。點擊此球可循環切換全部 9 種 Libraries.dev 3D 點陣形態。',
      'Supports gallery previews, one-click AI curation, lasso multi-select & inline caption editing. Click the orb to cycle through all 9 Libraries.dev 3D dot-matrix forms.',
      'Incluye vista de galería, limpieza IA en un clic, selección por lazo y edición de captions. Haz clic en el orbe para alternar las 9 formas 3D.',
      'ギャラリー表示、AI 一括整理、ドラッグ複数選択、Caption 直接編集に対応。球体をクリックすると 9 種類の 3D ドット形態を切り替えられます。',
      '갤러리 미리보기, 원클릭 AI 정제, 드래그 다중 선택 및 인라인 Caption 편집을 지원합니다. 구체를 클릭하면 9가지 3D 도트 형태를 순환 전환합니다.',
    ],
    '点击切换形态': ['點擊切換形態', 'Click to cycle form', 'Clic para cambiar forma', 'クリックで形態切替', '클릭하여 형태 전환'],

    // ==================== Stage 02: Models ====================
    '支持 Hugging Face 任意开源基座': [
      '支援 Hugging Face 任意開源基座',
      'Any Open-Source Hugging Face Model',
      'Cualquier Modelo Abierto de Hugging Face',
      'Hugging Face の任意オープンソース基座に対応',
      'Hugging Face 모든 오픈소스 모델 지원',
    ],
    '不再局限于固定一两个模型：可按关键词实时搜索 Hugging Face Hub 任意开源基座（FLUX / SDXL / SD3.5 / Qwen-Image / Kolors / PixArt / 动漫与写实社区底模等），或直接粘贴任意 owner/repo 仓库地址。系统会自动识别架构并动态适配后续拉取命令与训练 YAML。': [
      '不再侷限於固定一兩個模型：可按關鍵字即時搜尋 Hugging Face Hub 任意開源基座（FLUX / SDXL / SD3.5 / Qwen-Image / Kolors / PixArt / 動漫與寫實社群底模等），或直接貼上任意 owner/repo 倉庫位址。系統會自動識別架構並動態適配後續拉取指令與訓練 YAML。',
      'No longer locked to just one or two models: search Hugging Face Hub live for any open base model (FLUX, SDXL, SD 3.5, Qwen-Image, Kolors, PixArt, anime or photoreal checkpoints) or paste any owner/repo. Architecture, download commands, and training YAML adapt automatically.',
      'Ya no te limitas a uno o dos modelos: busca en vivo en Hugging Face Hub cualquier base abierta (FLUX, SDXL, SD 3.5, Qwen-Image, Kolors, PixArt, anime o fotorrealista) o pega cualquier owner/repo. La arquitectura y el YAML se adaptan automáticamente.',
      '1〜2 種類の固定モデルに縛られません。Hugging Face Hub から任意のオープン基座（FLUX / SDXL / SD 3.5 / Qwen-Image / Kolors / PixArt / コミュニティモデル等）を検索、または owner/repo を直接貼付でき、取得コマンドと学習 YAML を自動最適化します。',
      '특정 1~2개 모델에 국한되지 않습니다. Hugging Face Hub에서 모든 오픈소스 베이스 모델(FLUX / SDXL / SD 3.5 / Qwen-Image / Kolors / PixArt 등)을 실시간 검색하거나 owner/repo를 직접 붙여넣으면 아키텍처와 학습 YAML이 자동 맞춰집니다.',
    ],
    '当前已锁定训练基座': ['當前已鎖定訓練基座', 'Selected Base Model', 'Modelo Base Seleccionado', '選択中のベースモデル', '선택된 베이스 모델'],
    '尚未选择训练基座': ['尚未選擇訓練基座', 'No Base Model Selected', 'Sin modelo base seleccionado', 'ベースモデル未選択', '베이스 모델 미선택'],
    '尚未选择基座': ['尚未選擇基座', 'No Base Model Selected', 'Sin modelo base', 'ベース未選択', '베이스 미선택'],
    '请先在下方点选任意 Hugging Face 开源模型，或直接粘贴 owner/repo 仓库地址。': [
      '請先在下方點選任意 Hugging Face 開源模型，或直接貼上 owner/repo 倉庫位址。',
      'Pick any open-source Hugging Face model below, or paste an owner/repo address.',
      'Elige cualquier modelo abierto de Hugging Face abajo o pega un repo owner/repo.',
      '下から Hugging Face のオープンモデルを選ぶか、owner/repo を直接貼り付けてください。',
      '아래에서 Hugging Face 오픈소스 모델을 선택하거나 owner/repo 주소를 붙여넣으세요.',
    ],
    '点击右侧「去选基座」前往基座选择页搜索或粘贴任意 Hugging Face 开源模型。': [
      '點擊右側「去選基座」前往基座選擇頁搜尋或貼上任意 Hugging Face 開源模型。',
      'Click "Choose Base" on the right to search or paste any Hugging Face model.',
      'Haz clic en "Elegir Base" a la derecha para buscar o pegar un modelo de Hugging Face.',
      '右の「ベースを選ぶ」から Hugging Face モデルを検索または指定してください。',
      '오른쪽 "베이스 선택"을 눌러 Hugging Face 모델을 검색하거나 직접 지정하세요.',
    ],
    '尚未选择训练基座：请先前往「02 基座」页面点选或检索模型': [
      '尚未選擇訓練基座：請先前往「02 基座」頁面點選或檢索模型',
      'No base model selected yet — open "02 Base" to pick or search a model',
      'Aún no has elegido modelo base — abre "02 Base" para seleccionar uno',
      'ベースモデル未選択です。「02 ベース」画面でモデルを選んでください',
      '베이스 모델이 선택되지 않았습니다. "02 베이스"에서 모델을 선택하세요',
    ],
    '请先前往「02 基座」页面选择或检索 Hugging Face 模型': [
      '請先前往「02 基座」頁面選擇或檢索 Hugging Face 模型',
      'Open "02 Base" first to select or search a Hugging Face model',
      'Abre primero "02 Base" para elegir o buscar un modelo de Hugging Face',
      '先に「02 ベース」で Hugging Face モデルを選択または検索してください',
      '먼저 "02 베이스"에서 Hugging Face 모델을 선택하거나 검색하세요',
    ],
    '请先前往「02 基座」页面点选或检索 Hugging Face 基座模型': [
      '請先前往「02 基座」頁面點選或檢索 Hugging Face 基座模型',
      'Open "02 Base" first to select or search a Hugging Face base model',
      'Abre primero "02 Base" para seleccionar o buscar un modelo base de Hugging Face',
      '先に「02 ベース」で Hugging Face ベースモデルを選択してください',
      '먼저 "02 베이스"에서 Hugging Face 베이스 모델을 선택하세요',
    ],
    '请先前往「02 基座」页面选择基座模型，再演练此步骤': [
      '請先前往「02 基座」頁面選擇基座模型，再演練此步驟',
      'Select a base model in "02 Base" first before simulating this step',
      'Elige primero un modelo en "02 Base" antes de simular este paso',
      'このステップを試す前に「02 ベース」でモデルを選択してください',
      '이 단계를 시뮬레이션하기 전에 먼저 "02 베이스"에서 모델을 선택하세요',
    ],
    '你可以先浏览算力平台，开训前记得回来点选一个基座模型': [
      '你可以先瀏覽算力平台，開訓前記得回來點選一個基座模型',
      'You can browse compute platforms first — just pick a base model before training',
      'Puedes revisar las plataformas primero; solo recuerda elegir un modelo base antes de entrenar',
      '先に計算プラットフォームを確認できますが、学習前にベースモデルを選んでください',
      '컴퓨트 플랫폼을 먼저 둘러볼 수 있지만, 학습 전 반드시 베이스 모델을 선택하세요',
    ],
    '进入算力与步进训练阶段后，将按此 Hugging Face 仓库自动生成高速拉取命令与架构参数。': [
      '進入算力與步進訓練階段後，將按此 Hugging Face 倉庫自動產生高速拉取指令與架構參數。',
      'Download commands and architecture hyperparameters in Stages 03–04 will automatically target this Hugging Face repo.',
      'Los comandos de descarga y parámetros de entrenamiento en las etapas 03–04 usarán automáticamente este repo de Hugging Face.',
      'ステージ 03・04 の高速取得コマンドとアーキテクチャ設定は、この Hugging Face リポジトリに合わせて自動生成されます。',
      '03~04단계의 고속 다운로드 명령어와 아키텍처 하이퍼파라미터가 이 Hugging Face 저장소에 맞춰 자동 생성됩니다.',
    ],
    '锁定当前基座并进入下一步挑选云端 GPU 算力': [
      '鎖定當前基座並進入下一步挑選雲端 GPU 算力',
      'Lock this base model and proceed to cloud GPU selection',
      'Confirmar este modelo base y pasar a elegir GPU en la nube',
      'このベースモデルを確定してクラウド GPU 選択へ進む',
      '현재 베이스 모델을 확정하고 클라우드 GPU 선택으로 이동',
    ],
    'Hugging Face 全站检索或仓库直连': [
      'Hugging Face 全站檢索或倉庫直連',
      'Search Hugging Face or Paste Any Repo',
      'Buscar en Hugging Face o Pegar Repo',
      'Hugging Face 検索・任意リポジトリ直結',
      'Hugging Face 전체 검색 또는 저장소 직연결',
    ],
    '输入关键词（如 flux、sd3.5、anime、realistic、qwen、hunyuan、wan）实时搜索 Hugging Face Hub，或直接粘贴任意 owner/repo / 完整 URL 校验选用。': [
      '輸入關鍵字（如 flux、sd3.5、anime、realistic、qwen、hunyuan、wan）即時搜尋 Hugging Face Hub，或直接貼上任意 owner/repo / 完整 URL 校驗選用。',
      'Enter keywords (flux, sd3.5, anime, realistic, qwen, hunyuan, wan) to search Hugging Face Hub live, or paste any owner/repo or full URL to verify and select.',
      'Escribe palabras clave (flux, sd3.5, anime, realistic, qwen) para buscar en vivo en Hugging Face Hub, o pega cualquier owner/repo o URL completa.',
      'キーワード（flux, sd3.5, anime, realistic, qwen 等）で Hugging Face Hub をリアルタイム検索、または任意の owner/repo・URL を貼付して検証できます。',
      '키워드(flux, sd3.5, anime, realistic, qwen 등)로 Hugging Face Hub를 실시간 검색하거나 owner/repo 또는 전체 URL을 붙여넣어 바로 검증·선택하세요.',
    ],
    '按 Enter 立即检索': ['按 Enter 立即檢索', 'Press Enter to search', 'Pulsa Enter para buscar', 'Enter キーで即検索', 'Enter로 즉시 검색'],
    '实时检索 Hugging Face Hub 模型仓库（自动兼容 hf-mirror.com 加速通道）': [
      '即時檢索 Hugging Face Hub 模型倉庫（自動相容 hf-mirror.com 加速通道）',
      'Search Hugging Face Hub live (auto-compatible with hf-mirror.com acceleration)',
      'Buscar en vivo en Hugging Face Hub (compatible automáticamente con hf-mirror.com)',
      'Hugging Face Hub をリアルタイム検索（hf-mirror.com 高速経路に自動対応）',
      'Hugging Face Hub 모델 저장소 실시간 검색 (hf-mirror.com 가속 자동 호환)',
    ],
    '直连任意 HF 仓库': ['直連任意 HF 倉庫', 'Use Any HF Repo Directly', 'Usar Cualquier Repo HF', '任意の HF リポジトリを直接指定', '임의 HF 저장소 직접 연결'],
    '当你输入了具体的 owner/repo 或完整 Hugging Face 链接时，点击立即在线校验架构并锁定为当前训练基座。': [
      '當你輸入了具體的 owner/repo 或完整 Hugging Face 連結時，點擊立即線上校驗架構並鎖定為當前訓練基座。',
      'When you enter a specific owner/repo or full Hugging Face URL, click to verify its architecture online and set it as your active base model.',
      'Al introducir un owner/repo o URL completa de Hugging Face, haz clic para verificar su arquitectura en línea y seleccionarlo.',
      '具体的な owner/repo や Hugging Face URL を入力したら、クリックしてオンライン検証し現在のベースモデルに設定します。',
      '구체적인 owner/repo 또는 전체 Hugging Face 링크를 입력한 뒤 클릭하면 아키텍처를 온라인 검증해 현재 베이스 모델로 확정합니다.',
    ],
    '全部精选高质量开源生图基座': ['全部精選高品質開源生圖基座', 'All curated high-craft open image base models', 'Todos los modelos base destacados', '厳選された高品質オープンソース生図基座すべて', '엄선된 고품질 오픈소스 이미지 생성 베이스 전체'],
    'FLUX.1-dev / FLUX.1-schnell / Flex.1 等 FlowMatch 高画质基座': [
      'FLUX.1-dev / FLUX.1-schnell / Flex.1 等 FlowMatch 高畫質基座',
      'FLUX.1-dev / FLUX.1-schnell / Flex.1 high-fidelity FlowMatch models',
      'FLUX.1-dev / FLUX.1-schnell / Flex.1 modelos FlowMatch de alta calidad',
      'FLUX.1-dev / FLUX.1-schnell / Flex.1 などの高画質 FlowMatch 基座',
      'FLUX.1-dev / FLUX.1-schnell / Flex.1 등 고화질 FlowMatch 베이스',
    ],
    'SDXL 1.0 / RealVisXL 写实 / Animagine 动漫等高性价比 12G 基座': [
      'SDXL 1.0 / RealVisXL 寫實 / Animagine 動漫等高性價比 12G 基座',
      'SDXL 1.0 / RealVisXL / Animagine versatile 12GB VRAM models',
      'SDXL 1.0 / RealVisXL / Animagine modelos versátiles de 12 GB VRAM',
      'SDXL 1.0 / RealVisXL / Animagine など 12GB VRAM 対応の高コスパ基座',
      'SDXL 1.0 / RealVisXL / Animagine 등 가성비 뛰어난 12GB VRAM 베이스',
    ],
    'Stable Diffusion 3.5 Large / Medium MMDiT 多主体基座': [
      'Stable Diffusion 3.5 Large / Medium MMDiT 多主體基座',
      'Stable Diffusion 3.5 Large / Medium MMDiT multi-subject models',
      'Stable Diffusion 3.5 Large / Medium arquitectura MMDiT multisujeto',
      'Stable Diffusion 3.5 Large / Medium MMDiT 複数被写体向け基座',
      'Stable Diffusion 3.5 Large / Medium MMDiT 다중 피사체 강점 베이스',
    ],
    'Qwen-Image / Kolors 可图 / PixArt-Σ 等新一代 DiT 与中文强基座': [
      'Qwen-Image / Kolors 可圖 / PixArt-Σ 等新一代 DiT 與中文強基座',
      'Qwen-Image / Kolors / PixArt-Σ next-gen DiT & bilingual typography models',
      'Qwen-Image / Kolors / PixArt-Σ nueva generación DiT y tipografía avanzada',
      'Qwen-Image / Kolors / PixArt-Σ など次世代 DiT・文字表現特化基座',
      'Qwen-Image / Kolors / PixArt-Σ 등 차세대 DiT 및 텍스트 강점 베이스',
    ],
    '8G 显存极速训练的经典轻量 SD 1.5 基座': [
      '8G 顯存極速訓練的經典輕量 SD 1.5 基座',
      'Classic lightweight SD 1.5 base for fast 8GB VRAM training',
      'Clásico modelo ligero SD 1.5 para entrenamiento rápido con 8 GB VRAM',
      '8GB VRAM で超高速学習できる定番軽量 SD 1.5 基座',
      '8GB VRAM으로 초고속 학습 가능한 클래식 경량 SD 1.5 베이스',
    ],
    '实时拉取 Hugging Face Hub 下载量最高的开源 text-to-image 模型热榜': [
      '即時拉取 Hugging Face Hub 下載量最高的開源 text-to-image 模型熱榜',
      'Fetch the most-downloaded open text-to-image models live from Hugging Face Hub',
      'Cargar en vivo los modelos text-to-image más descargados de Hugging Face Hub',
      'Hugging Face Hub でダウンロード数上位の text-to-image モデルをリアルタイム取得',
      'Hugging Face Hub에서 가장 인기 있는 오픈 text-to-image 모델 실시간 조회',
    ],
    '自动按平台网络择优（国内自动优先魔搭或 HF Mirror，海外直连 HF）': [
      '自動按平台網路擇優（國內自動優先魔搭或 HF Mirror，海外直連 HF）',
      'Auto-pick fastest source per platform (ModelScope / HF Mirror in CN, direct HF globally)',
      'Selecciona automáticamente la fuente más rápida según tu plataforma',
      'プラットフォーム回線に応じて最速ソースを自動選択（ミラー／直結を自動切替）',
      '플랫폼 네트워크에 맞춰 최적 다운로드 소스 자동 선택',
    ],
    '强制使用 hf-mirror.com 国内加速镜像拉取任意 HF 仓库': [
      '強制使用 hf-mirror.com 國內加速鏡像拉取任意 HF 倉庫',
      'Force hf-mirror.com accelerated mirror for any Hugging Face repo',
      'Usar siempre el espejo acelerado hf-mirror.com para cualquier repo HF',
      'すべての HF リポジトリ取得に hf-mirror.com ミラーを使用',
      '모든 HF 저장소 다운로드에 hf-mirror.com 고속 미러 강제 사용',
    ],
    '强制直连 huggingface.co 官方源（适合 Colab / Kaggle / RunPod）': [
      '強制直連 huggingface.co 官方源（適合 Colab / Kaggle / RunPod）',
      'Force direct download from huggingface.co (ideal for Colab / Kaggle / RunPod)',
      'Conexión directa oficial a huggingface.co (ideal para Colab / Kaggle / RunPod)',
      'huggingface.co 公式へ直接接続（Colab / Kaggle / RunPod に最適）',
      'huggingface.co 공식 서버 직연결 (Colab / Kaggle / RunPod에 적합)',
    ],
    '优先使用魔搭 ModelScope 镜像（无对应镜像时自动回退 HF 镜像）': [
      '優先使用魔搭 ModelScope 鏡像（無對應鏡像時自動回退 HF 鏡像）',
      'Prefer ModelScope mirror when available (auto-falls back to HF Mirror)',
      'Priorizar espejo de ModelScope (vuelve a HF Mirror si no existe)',
      'ModelScope ミラーを優先（未収録時は自動で HF ミラーにフォールバック）',
      'ModelScope 미러 우선 사용 (미러 미지원 시 HF 미러로 자동 전환)',
    ],
    'Hugging Face Token（可选）': ['Hugging Face Token（可選）', 'Hugging Face Token (Optional)', 'Token de Hugging Face (Opcional)', 'Hugging Face トークン（任意）', 'Hugging Face 토큰 (선택)'],
    '仅在选用带「需授权」标记的受限协议模型（如 FLUX.1-dev、SD 3.5）且走 Hugging Face 下载时需要；Token 仅保存在本地浏览器会话中。': [
      '僅在選用帶「需授權」標記的受限協議模型（如 FLUX.1-dev、SD 3.5）且走 Hugging Face 下載時需要；Token 僅儲存在本地瀏覽器工作階段中。',
      'Only needed for Gated models (like FLUX.1-dev or SD 3.5) downloaded via Hugging Face; kept strictly in your local browser session.',
      'Solo necesario para modelos restringidos (FLUX.1-dev, SD 3.5) vía Hugging Face; se guarda solo en tu sesión local.',
      '「認証必要」モデル（FLUX.1-dev や SD 3.5 等）を Hugging Face から直接取得する場合のみ必要です。トークンはローカルセッション内のみ保持されます。',
      '「승인 필요」 모델(FLUX.1-dev, SD 3.5 등)을 Hugging Face에서 직접 다운로드할 때만 필요하며 로컬 브라우저 세션에만 보관됩니다.',
    ],
    '在浏览器打开该模型的 Hugging Face 仓库主页': [
      '在瀏覽器開啟該模型的 Hugging Face 倉庫主頁',
      'Open this model repo on Hugging Face in your browser',
      'Abrir la página de este modelo en Hugging Face',
      'ブラウザでこのモデルの Hugging Face ページを開く',
      '브라우저에서 이 모델의 Hugging Face 저장소 열기',
    ],

    // 12 Curated HF model summaries
    'Hugging Face 开源生图/多模态基座': [
      'Hugging Face 開源生圖/多模態基座',
      'Open-source Hugging Face image / multimodal base model',
      'Modelo base abierto de imagen / multimodal en Hugging Face',
      'Hugging Face オープンソース画像生成・マルチモーダル基座',
      'Hugging Face 오픈소스 이미지/멀티모달 베이스 모델',
    ],
    '受限协议模型：走 HF 直连/镜像时需填写 HF Token（若存在魔搭镜像可免 Token）': [
      '受限協議模型：走 HF 直連/鏡像時需填寫 HF Token（若存在魔搭鏡像可免 Token）',
      'Gated license model: requires an HF Token for Hugging Face download (no token needed via ModelScope mirror).',
      'Modelo con licencia restringida: requiere Token HF en Hugging Face (sin token si usa espejo ModelScope).',
      'アクセス制限モデル：HF 経由の取得には HF トークンが必要（ModelScope ミラー利用時は不要）。',
      '승인 필요 모델: Hugging Face 다운로드 시 HF 토큰 필요 (ModelScope 미러 사용 시 불필요).',
    ],
    '当前画质、材质光影与文字排版综合标杆，推荐 24G 及以上云端显卡训练设计 LoRA。': [
      '當前畫質、材質光影與文字排版綜合標竿，推薦 24G 及以上雲端顯示卡訓練設計 LoRA。',
      'Flagship benchmark for craft, material lighting, and typography; ideal for design LoRA on 24GB+ GPUs.',
      'Referente en calidad, iluminación de materiales y tipografía; ideal para LoRA de diseño en GPU de 24 GB+.',
      '画質・質感・ライティング・文字表現の総合基準。24GB 以上 GPU でのデザイン LoRA 学習に最適。',
      '화질·재질 광원·타이포그래피 종합 기준 모델. 24GB 이상 GPU 디자인 LoRA 학습에 추천합니다.',
    ],
    'Apache 2.0 宽松商用许可，4 步极速出图且无需 HF 授权协议。': [
      'Apache 2.0 寬鬆商用許可，4 步極速出圖且無需 HF 授權協議。',
      'Permissive Apache 2.0 commercial license, 4-step ultra-fast generation, and no HF gate.',
      'Licencia comercial Apache 2.0, generación ultrarrápida en 4 pasos y sin restricción de acceso.',
      '商用利用しやすい Apache 2.0 ライセンス。4 ステップ超高速生成で HF 認証不要。',
      'Apache 2.0 상업적 허용 라이선스, 4스텝 초고속 생성, 별도 승인 불필요.',
    ],
    'ai-toolkit 作者打造的无引导蒸馏开源 FLUX 架构，免协议且极易微调。': [
      'ai-toolkit 作者打造的無引導蒸餾開源 FLUX 架構，免協議且極易微調。',
      'Guidance-free open FLUX architecture by the ai-toolkit author — ungated and highly trainable.',
      'Arquitectura FLUX abierta sin destilación de guía por el autor de ai-toolkit; libre y fácil de ajustar.',
      'ai-toolkit 作者によるオープン FLUX 派生モデル。認証不要でファインチューニング耐性が高い。',
      'ai-toolkit 제작자가 만든 오픈 FLUX 아키텍처로 승인 없이 손쉽게 파인튜닝할 수 있습니다.',
    ],
    '生态最成熟的 1024px 经典基座，兼容免费 15G T4 与本机 Mac 离线推理。': [
      '生態最成熟的 1024px 經典基座，相容免費 15G T4 與本機 Mac 離線推論。',
      'Most mature 1024px ecosystem; trains on free 15GB T4 GPUs and runs offline on local Macs.',
      'El ecosistema 1024px más maduro; compatible con T4 gratis de 15 GB e inferencia local sin conexión en Mac.',
      '最もエコシステムが充実した 1024px 定番基座。無料 15GB T4 やローカル Mac オフライン推論に対応。',
      '가장 성숙한 1024px 생태계 베이스. 무료 15GB T4 학습 및 로컬 Mac 오프라인 추론을 지원합니다.',
    ],
    '商业棚拍、产品样机与真实人像写实风格首选 SDXL 社区基座。': [
      '商業棚拍、產品樣機與真實人像寫實風格首選 SDXL 社群基座。',
      'Top community SDXL checkpoint for studio photography, product mockups, and photoreal portraits.',
      'Base SDXL comunitaria líder para fotografía de estudio, mockups de producto y retratos realistas.',
      'スタジオ撮影・製品モックアップ・実写ポートレートに強い定番 SDXL コミュニティ基座。',
      '스튜디오 촬영, 제품 목업, 실사 인물 스타일에 최적화된 SDXL 커뮤니티 베이스.',
    ],
    '二次元插画与角色原画美学标杆 SDXL 基座。': [
      '二次元插畫與角色原畫美學標竿 SDXL 基座。',
      'Benchmark SDXL base for anime illustration and character concept art.',
      'Modelo SDXL de referencia para ilustración anime y arte conceptual de personajes.',
      'アニメ調イラストやキャラクター原画の表現に特化した定番 SDXL 基座。',
      '애니메이션 일러스트 및 캐릭터 원화에 특화된 SDXL 베이스 모델.',
    ],
    '8B 参数 MMDiT 架构，强于复杂多主体构图与提示词精准遵循。': [
      '8B 參數 MMDiT 架構，強於複雜多主體構圖與提示詞精準遵循。',
      '8B MMDiT architecture excelling at complex multi-subject layouts and prompt adherence.',
      'Arquitectura MMDiT de 8B, sobresaliente en composiciones multisujeto y fidelidad al prompt.',
      '8B パラメータ MMDiT 構造。複雑な複数被写体構図と高いプロンプト忠実度が強み。',
      '8B 파라미터 MMDiT 아키텍처로 복잡한 다중 피사체 구도와 프롬프트 준수력이 뛰어납니다.',
    ],
    '2.5B 轻量级 MMDiT-X，兼顾细节与 16G 显存友好度。': [
      '2.5B 輕量級 MMDiT-X，兼顧細節與 16G 顯存友好度。',
      'Lightweight 2.5B MMDiT-X balancing crisp detail with 16GB VRAM efficiency.',
      'MMDiT-X ligero de 2.5B que equilibra detalle nítido y compatibilidad con 16 GB VRAM.',
      '軽量 2.5B の MMDiT-X。細部描写と 16GB VRAM の扱いやすさを両立。',
      '경량 2.5B MMDiT-X로 섬세한 디테일과 16GB VRAM 친화성을 겸비했습니다.',
    ],
    '原生中英文文字渲染与商业海报排版表现极佳的新一代多模态生图基座。': [
      '原生中英文文字渲染與商業海報排版表現極佳的新一代多模態生圖基座。',
      'Next-gen multimodal image base excelling at native Chinese/English text rendering and poster layout.',
      'Modelo multimodal de nueva generación sobresaliente en tipografía nativa y diseño de carteles.',
      '中英語テキスト描画と商業ポスターレイアウトに非常に強い次世代マルチモーダル画像基座。',
      '네이티브 텍스트 렌더링과 상업 포스터 레이아웃에 매우 강한 차세대 멀티모달 베이스.',
    ],
    '基于 ChatGLM 文本编码器的中英双语生图基座，国风与东方美学突出。': [
      '基於 ChatGLM 文字編碼器的中英雙語生圖基座，國風與東方美學突出。',
      'Bilingual ChatGLM-powered image base known for rich Eastern aesthetics and cultural visual style.',
      'Base bilingüe impulsada por ChatGLM, destacada en estética oriental y diseño cultural.',
      'ChatGLM テキストエンコーダ搭載のバイリンガル基座。東洋美学・和風／中華表現に強み。',
      'ChatGLM 텍스트 인코더 기반 이중언어 베이스로 동양적 미감 표현에 강점이 있습니다.',
    ],
    '仅 0.6B 参数却支持 1024~4K 极高分辨率的轻量 DiT 架构。': [
      '僅 0.6B 參數卻支援 1024~4K 極高解析度的輕量 DiT 架構。',
      'Ultra-compact 0.6B DiT architecture supporting 1024px up to 4K high-resolution output.',
      'Arquitectura DiT ultraligera de 0.6B con soporte de 1024px hasta 4K.',
      'わずか 0.6B パラメータながら 1024〜4K 高解像度出力に対応する超軽量 DiT。',
      '0.6B 초경량 파라미터로 1024~4K 초고해상도를 지원하는 DiT 아키텍처.',
    ],
    '最轻量化、训练极快、兼容面最广的经典 512px 开源基座。': [
      '最輕量化、訓練極快、相容面最廣的經典 512px 開源基座。',
      'Ultra-lightweight classic 512px base with fastest training speed and widest hardware compatibility.',
      'Base clásica de 512px ultraligera, rapidísima de entrenar y con máxima compatibilidad.',
      '最軽量・最速学習・幅広い互換性を備えた定番 512px オープンソース基座。',
      '가장 가볍고 학습 속도가 빠르며 호환성이 넓은 클래식 512px 오픈 베이스.',
    ],

    // ==================== Stage 03: Platform ====================
    '为什么不用手填学习率与步数？': [
      '為什麼不用手填學習率與步數？',
      'Why no manual LR or step count?',
      '¿Por qué no escribir LR ni pasos a mano?',
      'なぜ学習率やステップ数を手入力しないのか？',
      '왜 학습률과 스텝 수를 직접 입력하지 않나요?',
    ],
    '挑一个顺手的云端平台登录启动显卡，再调一下训练强度即可开训。不同平台和显卡（如魔搭 A10 24G、AMD 192G、Colab/Kaggle 免费 T4 15G）的最佳精度与量化参数完全不同；进入阶段 03 探测到真实显卡后，引擎会自动推算最稳的超参。': [
      '挑一個順手的雲端平台登入啟動顯示卡，再調一下訓練強度即可開訓。不同平台和顯示卡（如魔搭 A10 24G、AMD 192G、Colab/Kaggle 免費 T4 15G）的最佳精度與量化參數完全不同；進入訓練艙探測到真實顯示卡後，引擎會自動推算最穩的超參。',
      'Just pick a cloud GPU platform and set your fit intensity. Optimal precision and quantization vary wildly across A10 24G, AMD 192G, and T4 15G GPUs — once Stage 04 probes your real hardware, LoomTrain computes rock-solid hyperparameters automatically.',
      'Solo elige una plataforma GPU y ajusta la intensidad. La precisión y cuantización óptimas varían según la GPU (A10 24G, AMD 192G, T4 15G); al sondear tu hardware real, el motor calcula automáticamente los parámetros más estables.',
      '使うクラウド GPU を選び、適合強度を調整するだけで開始できます。A10 24G・AMD 192G・無料 T4 15G では最適な精度と量子化が異なるため、次のステップで実機 GPU を計測してから最適なハイパーパラメータを自動算出します。',
      '클라우드 GPU 플랫폼과 학습 강도만 정하면 됩니다. A10 24G, AMD 192G, 무료 T4 15G마다 최적 정밀도와 양자화가 다르므로, 다음 단계에서 실제 GPU를 탐지한 뒤 가장 안정적인 하이퍼파라미터를 자동 계산합니다.',
    ],
    '当前将用于云端训练的精选数据集压缩包': [
      '當前將用於雲端訓練的精選資料集壓縮包',
      'Curated dataset .zip archive ready for cloud training',
      'Archivo .zip del dataset limpio listo para entrenar en la nube',
      'クラウド学習に使用する厳選データセット .zip パック',
      '클라우드 학습에 사용할 정제 데이터셋 .zip 패키지',
    ],
    '魔搭 ModelScope · 国内高速': ['魔搭 ModelScope · 國內高速', 'ModelScope · Fast CN Mirror', 'ModelScope · Alta Velocidad', 'ModelScope · 高速ミラー', 'ModelScope · 고속 미러'],
    '24G A10 & 192G AMD 免费实例，内网拉模型免翻墙，最推荐国内直连开训。': [
      '24G A10 & 192G AMD 免費實例，內網拉模型免翻牆，最推薦國內直連開訓。',
      'Free 24G A10 & 192G AMD GPU instances with fast internal model downloads.',
      'Instancias gratuitas A10 24G y AMD 192G con descarga interna ultrarrápida.',
      '無料 24G A10・192G AMD インスタンス。内部回線でモデル取得が高速。',
      '무료 24G A10 및 192G AMD 인스턴스, 고속 내부 모델 다운로드 지원.',
    ],
    'Google Colab · 直连 HF': ['Google Colab · 直連 HF', 'Google Colab · Direct HF', 'Google Colab · HF Directo', 'Google Colab · HF 直結', 'Google Colab · HF 직연결'],
    '直连 GitHub 与 HuggingFace 不掉线；免费 T4 适合 SDXL，Pro 可流畅跑 FLUX。': [
      '直連 GitHub 與 HuggingFace 不掉線；免費 T4 適合 SDXL，Pro 可流暢跑 FLUX。',
      'Reliable direct access to GitHub & Hugging Face; free T4 fits SDXL, Pro runs FLUX smoothly.',
      'Conexión directa estable a GitHub y Hugging Face; T4 gratis va bien para SDXL y Pro ejecuta FLUX.',
      'GitHub・Hugging Face へ安定直結。無料 T4 は SDXL 向け、Pro なら FLUX も快適。',
      'GitHub 및 Hugging Face 안정 직연결. 무료 T4는 SDXL, Pro는 FLUX 학습에 적합합니다.',
    ],
    'Kaggle Notebooks · 双卡 T4': ['Kaggle Notebooks · 雙卡 T4', 'Kaggle Notebooks · Dual T4', 'Kaggle Notebooks · Doble T4', 'Kaggle Notebooks · デュアル T4', 'Kaggle Notebooks · 듀얼 T4'],
    '每周 30 小时免费双卡 T4，单次可跑 12 小时，适合批量稳定训练 SDXL。': [
      '每週 30 小時免費雙卡 T4，單次可跑 12 小時，適合批次穩定訓練 SDXL。',
      '30 free dual-T4 hours/week with 12h sessions — ideal for steady SDXL training.',
      '30 horas semanales gratis de doble T4 (sesiones de 12 h), ideal para SDXL estable.',
      '週 30 時間無料のデュアル T4（1 回最大 12 時間）。SDXL の安定学習に最適。',
      '매주 30시간 무료 듀얼 T4 (1회 최대 12시간), 안정적인 SDXL 학습에 적합.',
    ],
    'T4 × 2 · 30h / 周': ['T4 × 2 · 30h / 週', 'T4 × 2 · 30h / wk', 'T4 × 2 · 30h / sem', 'T4 × 2 · 30h / 週', 'T4 × 2 · 30시간/주'],
    'AutoDL 算力云 · 支持 SSH': ['AutoDL 算力雲 · 支援 SSH', 'AutoDL Cloud · SSH Ready', 'AutoDL Cloud · Compatible SSH', 'AutoDL Cloud · SSH 対応', 'AutoDL 클라우드 · SSH 지원'],
    '4090 / A100 现货充足，训练速度快 2.5 倍，支持 SSH 免密直连全自动推进。': [
      '4090 / A100 現貨充足，訓練速度快 2.5 倍，支援 SSH 免密直連全自動推進。',
      'Abundant RTX 4090 / A100 GPUs (2.5× faster) with full auto SSH execution.',
      'RTX 4090 / A100 disponibles (2.5× más rápido) con ejecución automática por SSH.',
      'RTX 4090 / A100 が潤沢で 2.5 倍高速。SSH 自動実行に対応。',
      'RTX 4090 / A100 상시 가용, 2.5배 빠른 학습 및 SSH 자동 실행 지원.',
    ],
    'RunPod · 海外高速节点': ['RunPod · 海外高速節點', 'RunPod · Global High-Speed', 'RunPod · Nodos Globales', 'RunPod · グローバル高速ノード', 'RunPod · 글로벌 고속 노드'],
    '海外原生高速网络，适合高频拉取 HuggingFace 权重与 H100 极速训练。': [
      '海外原生高速網路，適合高頻拉取 HuggingFace 權重與 H100 極速訓練。',
      'High-bandwidth global network for fast Hugging Face downloads and H100 training.',
      'Red global de alta velocidad ideal para bajar pesos de Hugging Face y entrenar en H100.',
      '高速グローバル回線で Hugging Face 取得と H100 超高速学習に最適。',
      '고속 글로벌 네트워크로 Hugging Face 가중치 다운로드 및 H100 초고속 학습에 적합.',
    ],
    '自有 Linux / SSH 主机': ['自有 Linux / SSH 主機', 'Self-Hosted Linux / SSH', 'Servidor Propio Linux / SSH', '自社 Linux / SSH サーバー', '자체 Linux / SSH 호스트'],
    '填好 SSH 地址后由训练台直接下发指令、回收日志并自动排错推进。': [
      '填好 SSH 位址後由訓練台直接下發指令、回收日誌並自動排錯推進。',
      'Enter your SSH target to run commands remotely, collect logs, and auto-repair errors.',
      'Introduce tu dirección SSH para ejecutar comandos, leer logs y reparar errores automáticamente.',
      'SSH 接続先を設定すると、コマンド実行・ログ回収・自動修復まで一括処理します。',
      'SSH 주소를 입력하면 원격 명령 실행, 로그 수집 및 오류 자동 복구까지 처리합니다.',
    ],
    'CUDA · ROCm 全自动': ['CUDA · ROCm 全自動', 'CUDA · ROCm Full Auto', 'CUDA · ROCm Automático', 'CUDA · ROCm 全自動', 'CUDA · ROCm 완전 자동'],
    '平台启动与防踩坑指引': ['平台啟動與防踩坑指引', 'Platform Setup & Tips', 'Guía Rápida de Plataforma', 'プラットフォーム起動ガイド', '플랫폼 시작 가이드'],
    '点击右侧按钮前往浏览器登录并启动现成 GPU 实例。': [
      '點擊右側按鈕前往瀏覽器登入並啟動現成 GPU 實例。',
      'Click the button on the right to sign in and launch a GPU instance in your browser.',
      'Haz clic a la derecha para abrir el navegador e iniciar una instancia GPU.',
      '右のボタンからブラウザでログインし、GPU インスタンスを起動してください。',
      '오른쪽 버튼을 눌러 브라우저에서 로그인하고 GPU 인스턴스를 시작하세요.',
    ],
    '点击登录并启动云端显卡实例': [
      '點擊登入並啟動雲端顯示卡實例',
      'Click to sign in and start your cloud GPU instance',
      'Haz clic para iniciar sesión y arrancar la GPU en la nube',
      'クリックしてログインしクラウド GPU インスタンスを起動',
      '클릭하여 로그인하고 클라우드 GPU 인스턴스를 시작하세요',
    ],
    '在默认浏览器打开当前算力平台控制台，登录并启动 GPU 实例': [
      '在預設瀏覽器開啟當前算力平台控制台，登入並啟動 GPU 實例',
      'Open the selected cloud GPU console in your default browser to sign in and launch',
      'Abre la consola GPU seleccionada en tu navegador para iniciar sesión y arrancar',
      '既定のブラウザで選択中のクラウド GPU コンソールを開きます',
      '기본 브라우저에서 선택한 클라우드 GPU 콘솔을 열어 로그인 및 인스턴스 시작',
    ],
    '极简点选复制': ['極簡點選複製', 'One-Click Copy & Run', 'Copiar y Pegar', 'ワンクリックコピー実行', '원클릭 복사 실행'],
    '零配置开箱即用，一键复制单行命令到魔搭 / Colab / Kaggle 网页终端运行即可。': [
      '零配置開箱即用，一鍵複製單行指令到魔搭 / Colab / Kaggle 網頁終端執行即可。',
      'Zero setup: copy each one-line command into ModelScope / Colab / Kaggle web terminal.',
      'Cero configuración: copia cada comando en la terminal web de ModelScope / Colab / Kaggle.',
      '設定不要。1 行コマンドをコピーして ModelScope / Colab / Kaggle の端末で実行するだけ。',
      '별도 설정 없이 한 줄 명령을 복사해 ModelScope / Colab / Kaggle 웹 터미널에 붙여 실행합니다.',
    ],
    'SSH 自动执行': ['SSH 自動執行', 'Automated SSH Execution', 'Ejecución Automática SSH', 'SSH 自動実行', 'SSH 자동 실행'],
    '配置免密 SSH 后免手动复制粘贴日志，适合 AutoDL / 自有 Linux 显卡主机。': [
      '配置免密 SSH 後免手動複製貼上日誌，適合 AutoDL / 自有 Linux 顯示卡主機。',
      'With key-based SSH, commands run and logs return automatically — ideal for AutoDL or Linux hosts.',
      'Con SSH sin contraseña los comandos y logs fluyen solos; ideal para AutoDL o servidores Linux.',
      '鍵認証 SSH でコマンド実行からログ回収まで自動化。AutoDL や自社 Linux サーバーに最適。',
      '키 기반 SSH 설정 시 명령 실행과 로그 회수를 자동화합니다. AutoDL 및 자체 Linux 서버에 적합.',
    ],
    '填写已配置免密登录的 SSH 地址（root@host:port）': [
      '填寫已配置免密登入的 SSH 位址（root@host:port）',
      'Enter your key-authenticated SSH address (root@host:port)',
      'Introduce tu dirección SSH con clave configurada (root@host:port)',
      '鍵認証設定済みの SSH 接続先を入力（root@host:port）',
      '키 인증이 설정된 SSH 주소 입력 (root@host:port)',
    ],
    '左右拖动下方刻度尺调整训练拟合深度': [
      '左右拖動下方刻度尺調整訓練擬合深度',
      'Drag the Liquid Glass slider below to tune style fit depth',
      'Arrastra el deslizador inferior para ajustar la intensidad de ajuste',
      '下のスライダーを左右に動かしてスタイル適合の深さを調整',
      '아래 슬라이더를 좌우로 드래그해 학습 적합 강도를 조절하세요',
    ],
    '当前已选 Hugging Face 基座': ['當前已選 Hugging Face 基座', 'Active Hugging Face Base', 'Base Hugging Face Activa', '選択中の Hugging Face 基座', '선택된 Hugging Face 베이스'],
    '点击右侧「更换基座」可前往基座选择页搜索或粘贴任意 Hugging Face 开源模型。': [
      '點擊右側「更換基座」可前往基座選擇頁搜尋或貼上任意 Hugging Face 開源模型。',
      'Click "Change" to search or paste any open-source model from Hugging Face Hub.',
      'Pulsa «Cambiar» para buscar o pegar cualquier modelo abierto de Hugging Face.',
      '右の「変更」からベース選択画面へ戻り、任意の Hugging Face モデルを検索・指定できます。',
      '오른쪽「변경」을 누르면 베이스 선택 화면에서 원하는 Hugging Face 모델을 검색·변경할 수 있습니다.',
    ],
    '前往「02 基座」页从 Hugging Face 任选或搜索其他基座模型': [
      '前往「02 基座」頁從 Hugging Face 任選或搜尋其他基座模型',
      'Go to "02 Models" to search or pick another Hugging Face base model',
      'Ir a «02 Modelos» para buscar o elegir otro modelo base de Hugging Face',
      '「02 ベース」画面へ移動して別の Hugging Face モデルを検索・選択',
      '「02 베이스」 화면으로 이동해 다른 Hugging Face 모델 검색·선택',
    ],
    '训练拟合倾向（左右拖动）': ['訓練擬合傾向（左右拖動）', 'Fit Intensity (Drag Left / Right)', 'Intensidad de Ajuste (Arrastrar)', '適合強度（左右ドラッグ）', '학습 적합 강도 (좌우 드래그)'],
    '均衡推荐 · 泛化与风格质感兼顾。向左偏向强泛化，向右偏向强还原画风与固定构图。': [
      '均衡推薦 · 泛化與風格質感兼顧。向左偏向強泛化，向右偏向強還原畫風與固定構圖。',
      'Balanced · Ideal blend of generalization and style fidelity. Left favors versatility; right locks style & layout tightly.',
      'Equilibrado · Combina versatilidad y estilo. A la izquierda mayor generalización; a la derecha mayor fidelidad visual.',
      'バランス推奨 · 汎用性と画風再現を両立。左で汎用性重視、右で画風・構図を強く固定。',
      '균형 추천 · 범용성과 화풍 질감의 조화. 왼쪽은 범용성 강화, 오른쪽은 화풍·구도 정밀 고정.',
    ],
    '左右拖动液态玻璃滑块微调，左偏泛化，右偏强还原。': [
      '左右拖動液態玻璃滑塊微調，左偏泛化，右偏強還原。',
      'Drag the Liquid Glass slider to fine-tune: left for stronger generalization, right for stronger style lock.',
      'Arrastra el control de vidrio líquido: izquierda para generalizar, derecha para fijar el estilo.',
      'リキッドガラススライダーで微調整：左で汎用性重視、右でスタイル強固定。',
      '리퀴드 글래스 슬라이더로 미세 조정: 왼쪽은 범용성, 오른쪽은 스타일 강고정.',
    ],
    '支持方向键 ← → 微调': ['支援方向鍵 ← → 微調', 'Arrow keys ← → supported', 'Usa flechas ← → para ajustar', '矢印キー ← → で微調整可', '방향키 ← → 미세 조정 지원'],
    '进入自适应步进训练舱，按云端真实显卡环境动态生成每一步指令': [
      '進入自適應步進訓練艙，按雲端真實顯示卡環境動態產生每一步指令',
      'Enter the adaptive step training bay — each command is tailored to your live cloud GPU',
      'Entra a la cabina de entrenamiento adaptativo; cada comando se genera según tu GPU real',
      '適応型ステップ学習コックピットへ進み、実測 GPU 環境に合わせて各コマンドを動的生成',
      '적응형 단계별 학습실로 이동해 실제 클라우드 GPU 환경에 맞춘 명령어를 동적 생성합니다',
    ],

    // ==================== Stage 04: Train ====================
    '自适应步进决策引擎': ['自適應步進決策引擎', 'Adaptive Step Decision Engine', 'Motor de Decisión Adaptativa', '適応型ステップ判断エンジン', '적응형 단계별 의사결정 엔진'],
    '每一步严格依据上一步云端终端的真实反馈动态生成；遇到显存不足、网络断流或依赖冲突时自动提供自愈修复方案或请你拍板。': [
      '每一步嚴格依據上一步雲端終端的真實回饋動態產生；遇到顯存不足、網路斷流或相依衝突時自動提供自癒修復方案或請你拍板。',
      'Every step adapts strictly to real terminal output from the previous step — automatically offering self-healing fixes or choices on OOM, network drops, or dependency conflicts.',
      'Cada paso se genera según la salida real del paso anterior; ante falta de VRAM, cortes de red o conflictos ofrece soluciones automáticas o te deja decidir.',
      '各ステップは直前の端末実出力に基づいて動的生成。VRAM 不足・通信切断・依存衝突が起きても自動修復案や選択肢を提示します。',
      '매 단계는 이전 터미널의 실제 출력을 분석해 동적으로 생성되며, VRAM 부족·네트워크 끊김·의존성 충돌 시 자동 복구안 또는 선택지를 제시합니다.',
    ],
    '当前锁定的 Hugging Face 训练基座': ['當前鎖定的 Hugging Face 訓練基座', 'Active Hugging Face base model', 'Modelo base de Hugging Face activo', '現在ロック中の Hugging Face 基座', '현재 선택된 Hugging Face 베이스'],
    '当前选定的云端算力平台': ['當前選定的雲端算力平台', 'Selected cloud compute platform', 'Plataforma GPU seleccionada', '選択中のクラウド計算プラットフォーム', '선택된 클라우드 컴퓨트 플랫폼'],
    '实测探测到的云端显卡型号': ['實測探測到的雲端顯示卡型號', 'Detected cloud GPU hardware', 'Modelo de GPU detectado en la nube', '実測検出されたクラウド GPU', '실제 탐지된 클라우드 GPU 모델'],
    '参与本次训练的精选素材张数': ['參與本次訓練的精選素材張數', 'Curated image count for this run', 'Número de imágenes en este entrenamiento', '今回の学習に使う厳選素材枚数', '이번 학습에 참여하는 선별 이미지 수'],
    '本次训练绑定的独立触发词': ['本次訓練綁定的獨立觸發詞', 'Unique trigger word bound to this run', 'Palabra clave vinculada al entrenamiento', '今回の学習に紐づくトリガー語', '이번 학습에 바인딩된 고유 트리거 단어'],
    '步骤 1 · 环境探测': ['步驟 1 · 環境探測', 'Step 1 · GPU Probe', 'Paso 1 · Sondeo GPU', 'ステップ 1 · 環境計測', '1단계 · 환경 탐지'],
    '探测真实显卡型号、显存大小、PyTorch 与磁盘空间': [
      '探測真實顯示卡型號、顯存大小、PyTorch 與磁碟空間',
      'Detect actual GPU model, VRAM, PyTorch version, and free disk space',
      'Detecta el modelo real de GPU, VRAM, versión de PyTorch y disco libre',
      '実 GPU 型番・VRAM・PyTorch バージョン・空き容量を計測',
      '실제 GPU 모델, VRAM 용량, PyTorch 버전 및 디스크 여유 공간 탐지',
    ],
    '步骤 2 · 引擎安装': ['步驟 2 · 引擎安裝', 'Step 2 · Engine Setup', 'Paso 2 · Motor', 'ステップ 2 · エンジン導入', '2단계 · 엔진 설치'],
    '保护镜像预装环境，拉取训练引擎并对齐依赖': [
      '保護鏡像預裝環境，拉取訓練引擎並對齊相依套件',
      'Protect pre-installed PyTorch, clone ai-toolkit, and align dependencies',
      'Protege el PyTorch preinstalado, clona el motor y alinea dependencias',
      'プリインストール環境を保護しつつ学習エンジンを導入・依存関係を整列',
      '사전 설치된 PyTorch를 보호하면서 학습 엔진을 설치하고 의존성을 정렬',
    ],
    '步骤 3 · 数据核验': ['步驟 3 · 資料核驗', 'Step 3 · Verify Data', 'Paso 3 · Validar Datos', 'ステップ 3 · データ検証', '3단계 · 데이터 검증'],
    '核验云端上传的数据集压缩包、图片数与触发词标注': [
      '核驗雲端上傳的資料集壓縮包、圖片數與觸發詞標註',
      'Verify uploaded dataset .zip, image count, and trigger captions',
      'Verifica el .zip subido, cantidad de imágenes y etiquetas de caption',
      'アップロード済みデータ .zip・画像枚数・トリガー注釈を検証',
      '업로드된 데이터셋 .zip, 이미지 수 및 트리거 라벨 정합성 검증',
    ],
    '步骤 4 · 拉取基座': ['步驟 4 · 拉取基座', 'Step 4 · Fetch Base', 'Paso 4 · Bajar Base', 'ステップ 4 · ベース取得', '4단계 · 베이스 받기'],
    '按平台网络自动切换内网/镜像通道高速下载基座权重': [
      '按平台網路自動切換內網/鏡像通道高速下載基座權重',
      'Auto-selects internal mirror or direct HF channel for fast weight download',
      'Elige automáticamente el espejo o canal HF más rápido para bajar los pesos',
      '回線環境に応じて最適なミラー／HF 直結を自動切替して重みを高速取得',
      '네트워크 환경에 맞춰 내부 미러 또는 HF 직연결로 가중치 고속 다운로드',
    ],
    '步骤 5 · 动态开训': ['步驟 5 · 動態開訓', 'Step 5 · Launch Run', 'Paso 5 · Iniciar Run', 'ステップ 5 · 動的学習', '5단계 · 동적 학습'],
    '根据实测显存自动推算量化、学习率与步数启动训练': [
      '根據實測顯存自動推算量化、學習率與步數啟動訓練',
      'Generates dynamic YAML with optimal quantization, LR & steps for your VRAM and starts training',
      'Calcula cuantización, tasa de aprendizaje y pasos según tu VRAM real e inicia el entrenamiento',
      '実測 VRAM から最適な量子化・学習率・ステップ数を算出して学習を開始',
      '실측 VRAM 기준으로 양자화·학습률·스텝을 자동 계산해 학습을 시작합니다',
    ],
    '步骤 6 · 验收收网': ['步驟 6 · 驗收收網', 'Step 6 · Evaluate', 'Paso 6 · Evaluar', 'ステップ 6 · 検収完了', '6단계 · 검수 완료'],
    '对比节点预览图锁定最佳甜点权重并归档下载': [
      '對比節點預覽圖鎖定最佳甜點權重並歸檔下載',
      'Compare sample checkpoints to lock the sweet-spot LoRA weight and archive it',
      'Compara muestras por checkpoint para elegir el punto ideal y descargar el peso',
      '各チェックポイントのプレビューを比較し最適な重みを確定・保存',
      '체크포인트 샘플을 비교해 최적의 스위트 스폿 가중치를 확정·보관',
    ],
    '本步说明与决策依据': ['本步說明與決策依據', 'Step Notes & Rationale', 'Notas y Criterio del Paso', 'このステップの説明・判断根拠', '단계 설명 및 판단 근거'],
    '先摸清真实显存、PyTorch 版本和可用空间，再决定后续安装与量化策略。': [
      '先摸清真實顯存、PyTorch 版本和可用空間，再決定後續安裝與量化策略。',
      'Inspect real VRAM, PyTorch version, and disk space first before choosing installation and quantization strategy.',
      'Mide primero VRAM real, PyTorch y espacio en disco antes de definir instalación y cuantización.',
      '先に実 VRAM・PyTorch・空き容量を確認してから、導入手順と量子化方針を決定します。',
      '실제 VRAM, PyTorch 버전 및 디스크 여유 공간을 먼저 확인한 뒤 설치·양자화 전략을 결정합니다.',
    ],
    '不盲目假设显卡型号：A10 24G、Colab T4 15G、AMD 192G 的精度与量化参数截然不同。': [
      '不盲目假設顯示卡型號：A10 24G、Colab T4 15G、AMD 192G 的精度與量化參數截然不同。',
      'Never guess GPU specs: A10 24G, Colab T4 15G, and AMD 192G require very different precision and quantization settings.',
      'Sin suposiciones: A10 24G, Colab T4 15G y AMD 192G requieren ajustes de precisión y cuantización distintos.',
      'GPU を決め打ちしません：A10 24G、Colab T4 15G、AMD 192G では精度・量子化設定が大きく異なります。',
      'GPU를 추측하지 않습니다: A10 24G, Colab T4 15G, AMD 192G는 정밀도와 양자화 설정이 완전히 다릅니다.',
    ],
    '展开或收起底层 Shell 指令源码': [
      '展開或收起底層 Shell 指令原始碼',
      'Show or hide the underlying Shell command source',
      'Mostrar u ocultar el código Shell subyacente',
      '実行する Shell コマンドのソースを表示・非表示',
      '하위 Shell 명령어 소스 펼치기 또는 접기',
    ],
    '一键复制本步命令，直接粘贴到云端终端回车运行': [
      '一鍵複製本步指令，直接貼到雲端終端按 Enter 執行',
      'Copy this step command and paste it straight into your cloud terminal',
      'Copia este comando y pégalo directamente en tu terminal en la nube',
      'コマンドをコピーしてクラウド端末へ貼り付け実行します',
      '명령어를 복사해 클라우드 터미널에 붙여넣고 Enter로 실행하세요',
    ],
    '通过 SSH 直接在远端主机执行并回收输出': [
      '透過 SSH 直接在遠端主機執行並回收輸出',
      'Execute remotely via SSH and capture live terminal output',
      'Ejecutar remotamente por SSH y capturar la salida automáticamente',
      'SSH 経由でリモート実行し出力を自動取得',
      'SSH로 원격 호스트에서 직접 실행하고 출력을 회수합니다',
    ],
    '智能诊断并决策': ['智慧診斷並決策', 'Smart Diagnosis & Decision', 'Diagnóstico Inteligente', '自動診断・次手判断', '지능형 진단 및 결정'],
    '自动解析终端输出：正常即生成下一步指令，报错立即给出自愈修复或决策选项。': [
      '自動解析終端輸出：正常即產生下一步指令，報錯立即給出自癒修復或決策選項。',
      'Parses terminal output automatically: advances cleanly on success, or provides instant repair patches on errors.',
      'Analiza la salida de terminal: avanza si todo está bien o ofrece parches de reparación inmediatos ante errores.',
      '端末出力を自動解析し、正常なら次ステップを生成、エラー時は即座に修復案や選択肢を提示します。',
      '터미널 출력을 자동 분석해 정상이면 다음 단계로 진행하고, 오류 시 즉시 복구 패치나 선택지를 제시합니다.',
    ],
    '填入本步的模拟正常终端输出，快速体验自动推进流程': [
      '填入本步的模擬正常終端輸出，快速體驗自動推進流程',
      'Fill a sample success log to preview automatic step progression',
      'Rellena una salida exitosa de ejemplo para probar el avance automático',
      '正常出力サンプルを入力して自動ステップ進行を体験',
      '정상 출력 예시를 채워 자동 진행 흐름을 빠르게 체험해 보세요',
    ],
    '演练显存不足、网络断流或特殊显卡等典型报错分支': [
      '演練顯存不足、網路斷流或特殊顯示卡等典型報錯分支',
      'Simulate common failures (OOM, network drop, special GPUs) to test auto-repair',
      'Simula errores típicos (OOM, cortes de red o GPUs especiales) para probar la autorreparación',
      'VRAM 不足・通信切断・特殊 GPU などの典型エラー修復分岐をシミュレーション',
      'VRAM 부족, 네트워크 끊김, 특수 GPU 등 대표 오류 복구 분기를 시뮬레이션합니다',
    ],
    '三环进度': ['三環進度', 'Tri-Ring Telemetry', 'Progreso en 3 Anillos', '3 リング進捗', '3중 링 진행률'],
    '外环：总训练进度 · 中环：6 步节点完成率 · 内环：运行健康度': [
      '外環：總訓練進度 · 中環：6 步節點完成率 · 內環：運行健康度',
      'Outer: Overall progress · Middle: 6-stage completion · Inner: Run health',
      'Exterior: Progreso total · Medio: 6 etapas · Interior: Salud de ejecución',
      '外環：全体進捗 · 中環：6 工程完了率 · 内環：稼働健全度',
      '외곽: 전체 진행률 · 중간: 6단계 완료율 · 내부: 실행 건전성',
    ],
    '左右滑动查看任意步数对应的 Loss 趋势': [
      '左右滑動查看任意步數對應的 Loss 趨勢',
      'Scrub left or right to inspect Loss trend at any step',
      'Desliza izquierda o derecha para inspeccionar el Loss en cada paso',
      '左右にドラッグして任意ステップの Loss 推移を確認',
      '좌우로 스캔해 각 스텝의 Loss 추이를 확인하세요',
    ],
    '画风偏弱 · 继续训练': ['畫風偏弱 · 繼續訓練', 'Underfit · Keep Training', 'Estilo Débil · Seguir', '画風弱め · 学習継続', '화풍 약함 · 계속 학습'],
    '自动将拟合倾向提高 15%，建议跑完下个 300 步节点再对比样图。': [
      '自動將擬合傾向提高 15%，建議跑完下個 300 步節點再對比樣圖。',
      'Boosts fit strength by +15% — continue to the next 300-step checkpoint and re-compare samples.',
      'Aumenta la intensidad +15 %; continúa hasta el siguiente checkpoint de 300 pasos y compara muestras.',
      '適合強度を +15% 引き上げます。次の 300 ステップ完了後にサンプルを再比較してください。',
      '적합 강도를 15% 높입니다. 다음 300스텝 체크포인트까지 진행 후 샘플을 다시 비교하세요.',
    ],
    '达到最佳甜点 · 收网': ['達到最佳甜點 · 收網', 'Sweet Spot · Wrap Up', 'Punto Ideal · Finalizar', '最適スイートスポット · 完了', '최적 스위트 스폿 · 마무리'],
    '锁定当前步数的最佳权重，建议立即下载 .safetensors 归档并停止实例省时长。': [
      '鎖定當前步數的最佳權重，建議立即下載 .safetensors 歸檔並停止實例省時長。',
      'Locks this checkpoint as optimal — download your .safetensors now and stop the cloud GPU to save quota.',
      'Marca este checkpoint como óptimo: descarga tu .safetensors y detén la instancia para ahorrar horas.',
      'このステップを最適重みとして確定。今すぐ .safetensors を保存し GPU インスタンスを停止しましょう。',
      '현재 스텝을 최적 가중치로 확정합니다. 지금 .safetensors를 다운로드하고 인스턴스를 중지해 비용을 절약하세요.',
    ],
    '出现过拟合 · 回退权重': ['出現過擬合 · 回退權重', 'Overfit · Roll Back Weight', 'Sobreajuste · Retroceder', '過学習 · 前の重みへ戻す', '과적합 · 이전 가중치 복원'],
    '优先取用前 1~2 个较早节点权重；如需重训已自动降低学习率至 5e-5 并提高 caption dropout。': [
      '優先取用前 1~2 個較早節點權重；如需重訓已自動降低學習率至 5e-5 並提高 caption dropout。',
      'Use 1–2 earlier checkpoints first; if retraining, LR is auto-lowered to 5e-5 with higher caption dropout.',
      'Usa 1–2 checkpoints anteriores; si reentrenas, LR baja a 5e-5 y sube el caption dropout automáticamente.',
      '1〜2 つ前のチェックポイントを優先利用してください。再学習用に LR を 5e-5、caption dropout を自動調整済み。',
      '이전 1~2개 체크포인트를 우선 사용하세요. 재학습 시 LR 5e-5 및 caption dropout 상향이 자동 적용됩니다.',
    ],

    // ==================== Stage 05: Assets, Post-Train Launchpad & Brain Modal ====================
    '训练完成 · 傻瓜式一键交付与出图': [
      '訓練完成 · 傻瓜式一鍵交付與出圖',
      'Training Complete · 1-Click Delivery & Render',
      'Entrenamiento Listo · Entrega y Generación en 1 Clic',
      '学習完了 · ワンクリック納品＆生成ガイド',
      '학습 완료 · 원클릭 배포 및 이미지 생성 가이드',
    ],
    '不知道训完怎么用？点击直接带着本次基座、触发词和步数进入训后向导：一键归档、关停云卡、导出 ComfyUI 工作流与专属提示词。': [
      '不知道訓完怎麼用？點擊直接帶著本次基座、觸發詞和步數進入訓後精靈：一鍵歸檔、關停雲卡、匯出 ComfyUI 工作流與專屬提示詞。',
      'Not sure what to do after training? Click to carry your base model, trigger word & steps into the Post-Train Launchpad: archive weights, stop cloud GPU, export ComfyUI JSON & prompt recipes in 1 click.',
      '¿No sabes qué hacer al terminar? Lleva tu modelo base, trigger y pasos al Asistente Post-Entrenamiento: archiva pesos, apaga la GPU y exporta tu flujo ComfyUI en 1 clic.',
      '学習後の操作が分からなくても安心：ベース・トリガー語・ステップ数を引き継いで保管・GPU停止・ComfyUI JSON 書き出し・専用レシピまでワンクリック完了。',
      '학습 후 어떻게 쓰는지 막막할 때 클릭하세요: 베이스·트리거·스텝 정보를 그대로 가져가 가중치 보관, GPU 중지, ComfyUI JSON 내보내기까지 한 번에 처리합니다.',
    ],
    '训后一键交付 · 动动手指即可出图': [
      '訓後一鍵交付 · 動動手指即可出圖',
      '1-Click Post-Train Launchpad',
      'Asistente Post-Entrenamiento en 1 Clic',
      '学習後ワンクリック納品・生成ランチャー',
      '학습 후 원클릭 배포·생성 런치패드',
    ],
    '训练完成后不知道下一步怎么操作？按下方 4 步点一点即可完成：选定甜点权重并关停云卡省费、一键导出 ComfyUI 工作流或装入本机客户端、复制专属提示词或让 AI 帮写、遇到首图不理想一键调参或重训 v2。': [
      '訓練完成後不知道下一步怎麼操作？按下方 4 步點一點即可完成：選定甜點權重並關停雲卡省費、一鍵匯出 ComfyUI 工作流或裝入本機用戶端、複製專屬提示詞或讓 AI 幫寫、遇到首圖不理想一鍵調參或重訓 v2。',
      'Follow the 4 one-tap steps below: pick your sweet-spot checkpoint & stop cloud billing, export a ready ComfyUI workflow or install into local apps, copy/compose prompts, and run instant first-render checks.',
      'Sigue los 4 pasos en 1 clic: recoge tu checkpoint óptimo y detén la GPU, exporta el flujo ComfyUI o instálalo en local, usa tus recetas de prompts y diagnostica tu primera imagen.',
      '下の 4 ステップをクリックするだけで完結：最適重みの回収＆GPU停止、ComfyUI ワークフロー出力やローカル導入、専用プロンプト＆AI 作成、初画診断＆v2 調整。',
      '아래 4단계만 클릭하면 완료됩니다: 최적 가중치 회수 및 GPU 중지, ComfyUI 워크플로 내보내기·로컬 설치, 전용 프롬프트 및 AI 작성, 첫 이미지 진단 및 v2 재학습.',
    ],
    '当前交付模型上下文': ['目前交付模型上下文', 'Active Model Delivery Context', 'Contexto del Modelo Activo', '現在の納品モデル情報', '현재 배포 모델 컨텍스트'],
    '已自动继承你本次训练的基座架构、独立触发词与步数；也可点击右侧直接导入任意本地 .safetensors 文件。': [
      '已自動繼承你本次訓練的基座架構、獨立觸發詞與步數；也可點擊右側直接匯入任意本地 .safetensors 檔案。',
      'Automatically inherits your trained base architecture, trigger word & step count — or click right to import any local .safetensors.',
      'Hereda automáticamente tu arquitectura base, palabra clave y pasos; o pulsa a la derecha para importar cualquier .safetensors local.',
      '今回の学習のベース構造・トリガー語・ステップ数を自動継承。右から任意のローカル .safetensors も取り込めます。',
      '이번 학습의 베이스 구조·트리거 단어·스텝을 자동 상속하며, 오른쪽에서 로컬 .safetensors도 바로 불러올 수 있습니다.',
    ],
    '一键导入本地 .safetensors': ['一鍵匯入本地 .safetensors', 'Import Local .safetensors', 'Importar .safetensors Local', 'ローカル .safetensors を取込', '로컬 .safetensors 불러오기'],
    '弹出系统文件选择器导入刚下载的模型权重，自动归档到 ~/Documents/LoomTrain_Models 并配齐 ComfyUI 工作流与使用说明书。': [
      '彈出系統檔案選擇器匯入剛下載的模型權重，自動歸檔至 ~/Documents/LoomTrain_Models 並配齊 ComfyUI 工作流與使用說明書。',
      'Opens the native file picker to archive your .safetensors into ~/Documents/LoomTrain_Models and auto-generate ComfyUI workflow + README.',
      'Abre el selector del sistema para archivar tu .safetensors en ~/Documents/LoomTrain_Models con flujo ComfyUI y guía.',
      'ファイル選択ダイアログから .safetensors を ~/Documents/LoomTrain_Models へ保管し、ComfyUI JSON と説明書を自動生成します。',
      '시스템 파일 선택기를 열어 .safetensors를 ~/Documents/LoomTrain_Models에 보관하고 ComfyUI 워크플로와 설명서를 자동 생성합니다.',
    ],
    '一键生成完整交付包': ['一鍵生成完整交付包', 'Build Complete Delivery Kit', 'Crear Kit de Entrega Completo', '納品キット一括生成', '완전 납품 키트 원클릭 생성'],
    '自动在 ~/Documents/LoomTrain_Models 下生成 ComfyUI 工作流 .json、Model Card 说明书、云端验货脚本并打包为 .zip，可直接发给同事或自用留档。': [
      '自動在 ~/Documents/LoomTrain_Models 下生成 ComfyUI 工作流 .json、Model Card 說明書、雲端驗貨腳本並打包為 .zip，可直接發給同事或自用留檔。',
      'Auto-builds ComfyUI workflow .json, HF Model Card README, cloud verify script & archived weights into a shareable .zip inside ~/Documents/LoomTrain_Models.',
      'Genera en 1 clic flujo ComfyUI .json, Model Card README, script de verificación y .zip listo para compartir en ~/Documents/LoomTrain_Models.',
      '~/Documents/LoomTrain_Models に ComfyUI .json・Model Card・検証スクリプトを一括生成して配布用 .zip を作成します。',
      '~/Documents/LoomTrain_Models에 ComfyUI .json, Model Card, 검증 스크립트를 묶어 공유 가능한 .zip으로 자동 패키징합니다.',
    ],
    '根据当前训练或选中的模型自动识别类型（生图 / 视频 / 3D / 大语言 / 音频）并匹配本机已安装的桌面端软件': [
      '根據目前訓練或選中的模型自動識別類型（生圖 / 影片 / 3D / 大語言 / 音訊）並匹配本機已安裝的桌面端軟體',
      'Auto-detects your trained model modality (Image / Video / 3D / LLM / Audio) and highlights installed local desktop runtimes',
      'Detecta automáticamente la modalidad de tu modelo (Imagen / Video / 3D / LLM / Audio) y prioriza apps locales instaladas',
      '学習・選択中のモデル種別（画像 / 動画 / 3D / LLM / 音声）を自動判定し本機導入済みデスクトップ版を優先表示',
      '학습 또는 선택한 모델 모달리티(이미지 / 비디오 / 3D / LLM / 오디오)를 자동 감지해 설치된 로컬 데스크톱 앱을 우선 표시',
    ],
    '生图与图像编辑本地桌面端：本地 ComfyUI 桌面端、Draw Things、Forge、InvokeAI / DiffusionBee': [
      '生圖與影像編輯本地桌面端：本地 ComfyUI 桌面端、Draw Things、Forge、InvokeAI / DiffusionBee',
      'Local image runtimes: ComfyUI Desktop, Draw Things, WebUI Forge, InvokeAI / DiffusionBee',
      'Apps locales de imagen: ComfyUI Escritorio, Draw Things, WebUI Forge, InvokeAI / DiffusionBee',
      '画像向けローカルソフト：ComfyUI デスクトップ、Draw Things、Forge、InvokeAI / DiffusionBee',
      '이미지 로컬 앱: ComfyUI 데스크톱, Draw Things, WebUI Forge, InvokeAI / DiffusionBee',
    ],
    '视频生成本地软件：本地 ComfyUI 桌面端、Pinokio (Wan2GP) 与云端 GPU': [
      '影片生成本地軟體：本地 ComfyUI 桌面端、Pinokio (Wan2GP) 與雲端 GPU',
      'Local video runtimes: ComfyUI Desktop, Pinokio (Wan2GP / HunyuanVideo) & Cloud GPU',
      'Apps locales de video: ComfyUI Escritorio, Pinokio (Wan2GP) y GPU en la nube',
      '動画向けローカルソフト：ComfyUI デスクトップ、Pinokio (Wan2GP) およびクラウド GPU',
      '비디오 로컬 앱: ComfyUI 데스크톱, Pinokio (Wan2GP) 및 클라우드 GPU',
    ],
    '3D 模型与资产本地软件：本地 ComfyUI 3D 节点、Blender 3D 与 Pinokio': [
      '3D 模型與資產本地軟體：本地 ComfyUI 3D 節點、Blender 3D 與 Pinokio',
      'Local 3D runtimes: ComfyUI 3D Nodes, Blender 3D & Pinokio (Hunyuan3D / Trellis)',
      'Apps locales 3D: ComfyUI Nodos 3D, Blender 3D y Pinokio (Hunyuan3D / Trellis)',
      '3D 向けローカルソフト：ComfyUI 3D ノード、Blender 3D、Pinokio (Hunyuan3D / Trellis)',
      '3D 로컬 앱: ComfyUI 3D 노드, Blender 3D 및 Pinokio (Hunyuan3D / Trellis)',
    ],
    '大语言与多模态对话模型本地软件：Ollama、LM Studio、Jan AI 与 Pinokio': [
      '大語言與多模態對話模型本地軟體：Ollama、LM Studio、Jan AI 與 Pinokio',
      'Local LLM / VLM runtimes: Ollama, LM Studio, Jan AI & Pinokio',
      'Apps locales LLM / VLM: Ollama, LM Studio, Jan AI y Pinokio',
      'LLM・マルチモーダル向けローカルソフト：Ollama、LM Studio、Jan AI、Pinokio',
      'LLM / VLM 로컬 앱: Ollama, LM Studio, Jan AI 및 Pinokio',
    ],
    '语音合成与音乐模型本地软件：ComfyUI 音频节点、Pinokio (F5-TTS / Fish Speech / CosyVoice)': [
      '語音合成與音樂模型本地軟體：ComfyUI 音訊節點、Pinokio (F5-TTS / Fish Speech / CosyVoice)',
      'Local audio & speech runtimes: ComfyUI Audio Nodes & Pinokio (F5-TTS / Fish Speech / CosyVoice)',
      'Apps locales de audio y voz: ComfyUI Audio y Pinokio (F5-TTS / Fish Speech / CosyVoice)',
      '音声・音楽向けローカルソフト：ComfyUI 音声ノード、Pinokio (F5-TTS / Fish Speech / CosyVoice)',
      '음성·음악 로컬 앱: ComfyUI 오디오 노드, Pinokio (F5-TTS / Fish Speech / CosyVoice)',
    ],
    '模型资产与部署': ['模型資產與部署', 'Model Assets & Deployment', 'Activos y Despliegue', 'モデル資産とデプロイ', '모델 자산 및 배포'],
    '管理已打包的干净训练数据、触发词以及针对你本机芯片与内存的专属部署建议。': [
      '管理已打包的乾淨訓練資料、觸發詞以及針對你本機晶片與記憶體的專屬部署建議。',
      'Manage exported curated datasets, trigger words, and deployment guidance tailored to your Mac chip & memory.',
      'Gestiona paquetes limpios, palabras clave y consejos de despliegue para tu chip y memoria.',
      '書き出し済みデータパック・トリガー語と、端末チップ＆メモリ別の最適な運用提案を管理します。',
      '내보낸 정제 데이터셋, 트리거 단어 및 로컬 칩·메모리 맞춤 배포 가이드를 관리합니다.',
    ],
    '本机硬件体检建议': ['本機硬體體檢建議', 'Local Hardware Recommendation', 'Recomendación de Hardware', 'ローカル端末ハードウェア提案', '로컬 하드웨어 진단 제안'],
    '正在检测本机芯片与统一内存…': [
      '正在偵測本機晶片與統一記憶體…',
      'Detecting local chip & unified memory…',
      'Detectando chip y memoria unificada…',
      'ローカルチップとユニファイドメモリを検出中…',
      '로컬 칩 및 통합 메모리 감지 중…',
    ],
    '主力画质 · 魔搭云端 ComfyUI': ['主力畫質 · 魔搭雲端 ComfyUI', 'Flagship Quality · Cloud ComfyUI', 'Alta Calidad · ComfyUI en Nube', '最高画質 · クラウド ComfyUI', '최고 화질 · 클라우드 ComfyUI'],
    '将训好的 .safetensors 挂载在魔搭 24G A10，本机浏览器远程出图，几秒一张 1024 高清设计稿。': [
      '將訓好的 .safetensors 掛載在魔搭 24G A10，本機瀏覽器遠端出圖，幾秒一張 1024 高清設計稿。',
      'Mount your trained .safetensors on a 24GB cloud GPU and generate crisp 1024px designs from your browser in seconds.',
      'Monta tu .safetensors en una GPU 24G en la nube y genera diseños 1024px en segundos desde el navegador.',
      '学習済み .safetensors をクラウド 24GB GPU に載せ、ブラウザから数秒で 1024px 高精細画像を生成。',
      '학습된 .safetensors를 24GB 클라우드 GPU에 올려 브라우저에서 몇 초 만에 1024px 고화질 디자인을 생성합니다.',
    ],
    '推荐 FLUX LoRA': ['推薦 FLUX LoRA', 'Recommended for FLUX LoRA', 'Recomendado para FLUX LoRA', 'FLUX LoRA におすすめ', 'FLUX LoRA 추천'],
    '断网离线 · Draw Things + SDXL': ['斷網離線 · Draw Things + SDXL', 'Offline · Draw Things + SDXL', 'Sin Conexión · Draw Things + SDXL', 'オフライン · Draw Things + SDXL', '오프라인 · Draw Things + SDXL'],
    '用同一套清洗包补训一版 SDXL LoRA，本机 MacBook Air 断网离线也能稳稳流畅出图。': [
      '用同一套清洗包補訓一版 SDXL LoRA，本機 MacBook Air 斷網離線也能穩穩流暢出圖。',
      'Train an SDXL LoRA from the same curated dataset to generate smoothly offline right on a MacBook Air.',
      'Entrena también un LoRA SDXL con el mismo paquete limpio para generar sin conexión en tu MacBook Air.',
      '同じ整理済みパックで SDXL LoRA を作れば、MacBook Air でも完全オフラインで軽快に生成できます。',
      '동일한 정제 패키지로 SDXL LoRA를 학습해 두면 MacBook Air에서 완전 오프라인으로도 쾌적하게 생성할 수 있습니다.',
    ],
    '本地 16GB 友好': ['本地 16GB 友好', '16GB RAM Local Friendly', 'Apto para 16 GB Local', '16GB RAM ローカル対応', '로컬 16GB 친화적'],
    '打包后的训练素材存放目录': ['打包後的訓練素材存放目錄', 'Output directory for exported training packs', 'Carpeta de paquetes de entrenamiento exportados', '書き出し済み学習パックの保存先ディレクトリ', '내보낸 학습 패키지 저장 디렉터리'],
    '零额外 API 费用': ['零額外 API 費用', 'Zero Extra API Cost', 'Cero Coste API Extra', '追加 API コスト不要', '추가 API 비용 없음'],
    '支持直接复用你已购买的 Claude / ChatGPT / Gemini / Antigravity / Qwen 订阅 CLI 或本地 Ollama，无需额外购买 API；接入后随时可在顶栏切换。': [
      '支援直接複用你已購買的 Claude / ChatGPT / Gemini / Antigravity / Qwen 訂閱 CLI 或本地 Ollama，無需額外購買 API；接入後隨時可在頂欄切換。',
      'Reuse your existing Claude / ChatGPT / Gemini / Antigravity / Qwen subscription CLIs or local Ollama with no extra API billing; switch anytime from the top bar.',
      'Reutiliza tus CLI de suscripción Claude / ChatGPT / Gemini / Antigravity / Qwen u Ollama local sin pagar API adicional; cámbialo cuando quieras arriba.',
      '契約済みの Claude / ChatGPT / Gemini / Antigravity / Qwen CLI やローカル Ollama をそのまま利用可能。追加 API 課金不要でいつでも切替できます。',
      '이미 구독 중인 Claude / ChatGPT / Gemini / Antigravity / Qwen CLI 또는 로컬 Ollama를 그대로 연동하며 상단 바에서 언제든 바꿀 수 있습니다.',
    ],
    '弹出 macOS 终端并自动打开浏览器授权页': [
      '彈出 macOS 終端並自動開啟瀏覽器授權頁',
      'Launch macOS Terminal and open the browser sign-in flow',
      'Abre la Terminal de macOS y el inicio de sesión en navegador',
      'macOS ターミナルを起動してブラウザ認証ページを開きます',
      'macOS 터미널을 열고 브라우저 인증 페이지를 자동으로 띄웁니다',
    ],
    '登录完成后点击同步你的真实可用模型列表': [
      '登入完成後點擊同步你的真實可用模型列表',
      'Click after signing in to sync your live available model list',
      'Haz clic tras iniciar sesión para sincronizar tus modelos disponibles',
      'ログイン完了後にクリックして利用可能なモデル一覧を同期',
      '로그인 완료 후 클릭해 실제 사용 가능한 모델 목록을 동기화합니다',
    ],
    '留空沿用当前 Harness 默认模型；输入自定义名称时将严格校验是否真实可用。': [
      '留空沿用當前 Harness 預設模型；輸入自訂名稱時將嚴格校驗是否真實可用。',
      'Leave blank for the harness default model; custom names are strictly verified against real availability.',
      'Déjalo vacío para usar el modelo predeterminado; los nombres personalizados se validan estrictamente.',
      '空欄で既定モデルを使用。カスタム名を入力すると実在・利用可否を厳密に検証します。',
      '비워두면 기본 모델을 사용하며, 직접 입력 시 실제 사용 가능 여부를 엄격히 검증합니다.',
    ],
    '重新并行扫描本机已安装的 CLI 与订阅模型': [
      '重新並行掃描本機已安裝的 CLI 與訂閱模型',
      'Re-scan locally installed CLIs and subscription models in parallel',
      'Reescanear en paralelo los CLI instalados y modelos de suscripción',
      '本機に導入済みの CLI とサブスクモデルを並列再スキャン',
      '로컬에 설치된 CLI와 구독 모델을 병렬로 다시 스캔합니다',
    ],
    // Brain Hub Harness Descriptions & Install Notes
    '复用 Google Antigravity 账号，直连 Gemini / Claude 等多模型': [
      '複用 Google Antigravity 帳號，直連 Gemini / Claude 等多模型',
      'Reuse your Google Antigravity account to access Gemini, Claude & multi-model routing',
      'Reutiliza tu cuenta Google Antigravity para acceder a Gemini, Claude y otros modelos',
      'Google Antigravity アカウントで Gemini / Claude などのマルチモデルへ直結',
      'Google Antigravity 계정을 그대로 연동해 Gemini / Claude 등 다중 모델 사용',
    ],
    '复用 Claude Pro / Max 订阅，直接分析样图与排错': [
      '複用 Claude Pro / Max 訂閱，直接分析樣圖與排錯',
      'Reuse Claude Pro / Max subscription for visual analysis & live troubleshooting',
      'Reutiliza tu suscripción Claude Pro / Max para analizar muestras y depurar',
      'Claude Pro / Max サブスクで画像分析やエラー診断を直接実行',
      'Claude Pro / Max 구독을 활용해 샘플 분석과 실시간 오류 진단 수행',
    ],
    '复用 ChatGPT Plus / Pro 订阅，免额外买 API': [
      '複用 ChatGPT Plus / Pro 訂閱，免額外買 API',
      'Reuse your ChatGPT Plus / Pro subscription with zero extra API billing',
      'Reutiliza tu suscripción ChatGPT Plus / Pro sin pagar API extra',
      'ChatGPT Plus / Pro サブスクをそのまま利用（追加 API 不要）',
      'ChatGPT Plus / Pro 구독을 추가 API 비용 없이 바로 활용',
    ],
    '复用 Google / Gemini 订阅，多模态看图能力极强': [
      '複用 Google / Gemini 訂閱，多模態看圖能力極強',
      'Reuse your Google / Gemini subscription with strong multimodal vision scoring',
      'Reutiliza tu suscripción Google / Gemini con potente visión multimodal',
      'Google / Gemini サブスクを活用、強力なマルチモーダル視覚認識に対応',
      'Google / Gemini 구독 연동, 강력한 멀티모달 시각 분석 지원',
    ],
    '读取本机离线视觉/语言模型，零费用': [
      '讀取本機離線視覺/語言模型，零費用',
      'Connect local offline vision & language models with zero API cost',
      'Conecta modelos locales de visión y texto sin conexión y a coste cero',
      '本機のオフライン視覚／言語モデルを無料・完全ローカルで利用',
      '로컬 오프라인 비전/언어 모델을 비용 없이 바로 연결',
    ],
    '直连本机 1234 端口模型服务': [
      '直連本機 1234 埠模型服務',
      'Connect directly to LM Studio Local Server on port 1234',
      'Conecta directamente al servidor local de LM Studio en el puerto 1234',
      '本機 1234 番ポートの LM Studio ローカルサーバーへ直結',
      '로컬 1234 포트의 LM Studio 로컬 서버에 직접 연결',
    ],
    '复用 Cursor 订阅 CLI': [
      '複用 Cursor 訂閱 CLI',
      'Reuse your Cursor subscription CLI locally',
      'Reutiliza tu suscripción CLI de Cursor',
      'Cursor サブスク CLI をそのまま活用',
      'Cursor 구독 CLI 연동',
    ],
    '复用通义千问代码 CLI': [
      '複用通義千問程式碼 CLI',
      'Reuse your Qwen Code CLI subscription',
      'Reutiliza tu CLI de Qwen Code',
      'Qwen Code CLI サブスクをそのまま活用',
      'Qwen Code CLI 연동',
    ],
    '开源终端 Agent Harness': [
      '開源終端 Agent Harness',
      'Open-source terminal Agent Harness (OpenCode / Aider)',
      'Agent Harness de terminal de código abierto (OpenCode / Aider)',
      'オープンソース端末 Agent Harness（OpenCode / Aider）',
      '오픈소스 터미널 에이전트 Harness (OpenCode / Aider)',
    ],
    '复用 GitHub Copilot 订阅': [
      '複用 GitHub Copilot 訂閱',
      'Reuse your GitHub Copilot subscription',
      'Reutiliza tu suscripción de GitHub Copilot',
      'GitHub Copilot サブスクをそのまま活用',
      'GitHub Copilot 구독 연동',
    ],
    '零成本纯像素 + 规则引擎': [
      '零成本純像素 + 規則引擎',
      'Zero-cost built-in pixel variance + dHash + rules engine',
      'Motor local gratuito de varianza de píxeles + dHash + reglas',
      '無料の内蔵ピクセル解析 + dHash + ルールエンジン',
      '무료 내장 픽셀 분산 + dHash + 규칙 엔진',
    ],
    '安装 Google 官方 Antigravity CLI (agy)，装完后自动唤起终端登录，直接复用你的 Antigravity 账号模型。': [
      '安裝 Google 官方 Antigravity CLI (agy)，裝完後自動喚起終端登入，直接複用你的 Antigravity 帳號模型。',
      'Installs the official Google Antigravity CLI (agy) and launches terminal sign-in so you can reuse your Antigravity models.',
      'Instala el CLI oficial de Google Antigravity (agy) y abre la terminal para iniciar sesión y reutilizar tus modelos.',
      'Google 公式 Antigravity CLI (agy) を導入し、完了後にログイン端末を起動してアカウントモデルを同期します。',
      '공식 Google Antigravity CLI (agy)를 설치하고 터미널 로그인을 열어 계정 모델을 바로 연동합니다.',
    ],
    '官方原生安装脚本（免 Node.js 依赖），装完后运行 claude 登录 Claude Pro / Max 订阅即可。': [
      '官方原生安裝腳本（免 Node.js 依賴），裝完後執行 claude 登入 Claude Pro / Max 訂閱即可。',
      'Official native installer (no Node.js required). Once installed, sign in with `claude` to use Claude Pro / Max.',
      'Instalador oficial nativo (sin Node.js). Tras instalar, inicia sesión con `claude` para usar Claude Pro / Max.',
      '公式ネイティブインストーラー（Node.js 不要）。導入後に `claude` でログインすると Claude Pro / Max が使えます。',
      '공식 네이티브 설치 스크립트(Node.js 불필요). 설치 후 `claude`로 로그인하면 Claude Pro / Max를 바로 쓸 수 있습니다.',
    ],
    '安装 OpenAI 官方 Codex CLI，装完后自动唤起终端并打开浏览器登录 ChatGPT Plus / Pro 订阅账号。': [
      '安裝 OpenAI 官方 Codex CLI，裝完後自動喚起終端並開啟瀏覽器登入 ChatGPT Plus / Pro 訂閱帳號。',
      'Installs the official OpenAI Codex CLI and opens browser sign-in for your ChatGPT Plus / Pro account.',
      'Instala el CLI oficial OpenAI Codex y abre el navegador para iniciar sesión con ChatGPT Plus / Pro.',
      'OpenAI 公式 Codex CLI を導入し、ブラウザで ChatGPT Plus / Pro アカウントへログインします。',
      'OpenAI 공식 Codex CLI를 설치하고 브라우저에서 ChatGPT Plus / Pro 계정에 로그인합니다.',
    ],
    '安装 Google 官方 Gemini CLI，装完后自动弹出终端并拉起浏览器登录你的 Google 账号。': [
      '安裝 Google 官方 Gemini CLI，裝完後自動彈出終端並拉起瀏覽器登入你的 Google 帳號。',
      'Installs the official Google Gemini CLI and opens browser sign-in for your Google account.',
      'Instala el CLI oficial Google Gemini y abre el inicio de sesión de tu cuenta Google en el navegador.',
      'Google 公式 Gemini CLI を導入し、ブラウザで Google アカウントへログインします。',
      'Google 공식 Gemini CLI를 설치하고 브라우저에서 Google 계정 로그인을 안내합니다.',
    ],
    '本机暂未检测到 Node.js (npm) 或 Homebrew，请先安装 Node.js 后执行下方命令。': [
      '本機暫未偵測到 Node.js (npm) 或 Homebrew，請先安裝 Node.js 後執行下方指令。',
      'Node.js (npm) or Homebrew was not detected. Install Node.js first, then run the command below.',
      'No se detectó Node.js (npm) ni Homebrew. Instala Node.js primero y ejecuta el comando de abajo.',
      'Node.js (npm) または Homebrew が見つかりません。先に Node.js を導入してから下のコマンドを実行してください。',
      'Node.js (npm) 또는 Homebrew가 감지되지 않았습니다. 먼저 Node.js를 설치한 뒤 아래 명령어를 실행하세요.',
    ],
    '安装通义千问官方 Qwen Code CLI，装完后自动弹出终端扫码或 OAuth 登录。': [
      '安裝通義千問官方 Qwen Code CLI，裝完後自動彈出終端掃碼或 OAuth 登入。',
      'Installs the official Qwen Code CLI and opens terminal OAuth sign-in.',
      'Instala el CLI oficial Qwen Code y abre el inicio de sesión OAuth en la terminal.',
      '公式 Qwen Code CLI を導入し、端末で OAuth ログインを開始します。',
      '공식 Qwen Code CLI를 설치하고 터미널 OAuth 로그인을 시작합니다.',
    ],
    '安装 Cursor 官方 Agent CLI，装完后自动唤起浏览器登录 Cursor 订阅。': [
      '安裝 Cursor 官方 Agent CLI，裝完後自動喚起瀏覽器登入 Cursor 訂閱。',
      'Installs the official Cursor Agent CLI and opens browser sign-in for your Cursor subscription.',
      'Instala el CLI oficial de Cursor Agent y abre el inicio de sesión de tu suscripción Cursor.',
      '公式 Cursor Agent CLI を導入し、ブラウザで Cursor サブスクにログインします。',
      '공식 Cursor Agent CLI를 설치하고 브라우저에서 Cursor 구독 로그인을 엽니다.',
    ],
    '安装开源终端 Agent OpenCode，支持接入多种订阅与本地模型。': [
      '安裝開源終端 Agent OpenCode，支援接入多種訂閱與本地模型。',
      'Installs open-source OpenCode CLI supporting multiple subscriptions and local models.',
      'Instala el agente de código abierto OpenCode compatible con múltiples suscripciones y modelos locales.',
      'オープンソース端末エージェント OpenCode を導入（複数サブスク・ローカルモデル対応）。',
      '다양한 구독과 로컬 모델을 지원하는 오픈소스 터미널 에이전트 OpenCode를 설치합니다.',
    ],
    '安装 GitHub Copilot CLI，装完后自动唤起终端登录 GitHub 订阅账号。': [
      '安裝 GitHub Copilot CLI，裝完後自動喚起終端登入 GitHub 訂閱帳號。',
      'Installs GitHub Copilot CLI and opens terminal sign-in for your GitHub subscription.',
      'Instala GitHub Copilot CLI y abre el inicio de sesión de tu suscripción GitHub.',
      'GitHub Copilot CLI を導入し、端末で GitHub アカウントへログインします。',
      'GitHub Copilot CLI를 설치하고 터미널에서 GitHub 계정 로그인을 엽니다.',
    ],
    '需先安装 Node.js (npm) 或 Homebrew 后再安装 Copilot CLI。': [
      '需先安裝 Node.js (npm) 或 Homebrew 後再安裝 Copilot CLI。',
      'Please install Node.js (npm) or Homebrew first before installing Copilot CLI.',
      'Instala primero Node.js (npm) o Homebrew antes de instalar Copilot CLI.',
      'Copilot CLI の導入には先に Node.js (npm) または Homebrew のインストールが必要です。',
      'Copilot CLI를 설치하기 전에 먼저 Node.js (npm) 또는 Homebrew를 설치해 주세요.',
    ],
    '通过 Homebrew 安装 Ollama macOS 应用；装完后可运行 ollama pull qwen2.5vl 拉取本地视觉模型。': [
      '透過 Homebrew 安裝 Ollama macOS 應用；裝完後可執行 ollama pull qwen2.5vl 拉取本地視覺模型。',
      'Installs Ollama via Homebrew; after install, run `ollama pull qwen2.5vl` to pull a local vision model.',
      'Instala Ollama con Homebrew; después ejecuta `ollama pull qwen2.5vl` para descargar un modelo de visión local.',
      'Homebrew で Ollama を導入します。完了後に `ollama pull qwen2.5vl` でローカル視覚モデルを取得できます。',
      'Homebrew로 Ollama 앱을 설치합니다. 완료 후 `ollama pull qwen2.5vl`로 로컬 비전 모델을 받을 수 있습니다.',
    ],
    '点击前往 Ollama 官网下载 macOS 安装包（拖入应用程序即可）。': [
      '點擊前往 Ollama 官網下載 macOS 安裝包（拖入應用程式即可）。',
      'Open the official Ollama website to download the installer.',
      'Abre la web oficial de Ollama para descargar el instalador.',
      'Ollama 公式サイトからインストーラーをダウンロードしてください。',
      'Ollama 공식 웹사이트에서 설치 파일을 다운로드하세요.',
    ],
    '通过 Homebrew 安装 LM Studio 桌面端，打开后启用 Local Server (1234 端口) 即可直连。': [
      '透過 Homebrew 安裝 LM Studio 桌面端，打開後啟用 Local Server (1234 埠) 即可直連。',
      'Installs LM Studio desktop via Homebrew; enable Local Server (port 1234) inside LM Studio to connect.',
      'Instala LM Studio con Homebrew; activa Local Server (puerto 1234) en la app para conectarlo.',
      'Homebrew で LM Studio を導入します。起動後に Local Server（1234 番ポート）を有効にすると直結できます。',
      'Homebrew로 LM Studio를 설치합니다. 실행 후 Local Server(1234 포트)를 켜면 바로 연결됩니다.',
    ],
    '点击前往 LM Studio 官网下载 macOS 安装包。': [
      '點擊前往 LM Studio 官網下載 macOS 安裝包。',
      'Open the official LM Studio website to download the desktop installer.',
      'Abre la web oficial de LM Studio para descargar el instalador de escritorio.',
      'LM Studio 公式サイトからデスクトップ版インストーラーをダウンロードしてください。',
      'LM Studio 공식 웹사이트에서 데스크톱 설치 파일을 다운로드하세요.',
    ],
    '请前往官网安装后点击下方「重新扫描本机 CLI」': [
      '請前往官網安裝後點擊下方「重新掃描本機 CLI」',
      'Install from the official site, then click "Rescan CLI" below',
      'Instálalo desde la web oficial y pulsa «Reescanear CLI» abajo',
      '公式サイトから導入後、下の「CLI 再スキャン」をクリックしてください',
      '공식 사이트에서 설치한 뒤 아래 「CLI 다시 스캔」을 클릭하세요',
    ],

    // ==================== Common Dynamic Phrases / Toasts ====================
    '已载入，点击可放大预览并编辑 Caption 描述': [
      '已載入，點擊可放大預覽並編輯 Caption 描述',
      'Loaded — click to preview full size and edit Caption',
      'Cargada — clic para ampliar y editar el Caption',
      '読込済 · クリックで拡大表示＆Caption 編集',
      '로드됨 · 클릭하여 확대 미리보기 및 Caption 편집',
    ],
    '已回退本地默认建议并填入触发词 · 可直接点下一步': [
      '已回退本地預設建議並填入觸發詞 · 可直接點下一步',
      'Fell back to local default style & trigger word — ready for the next step',
      'Se aplicó la sugerencia local y palabra clave — listo para continuar',
      'ローカル既定候補とトリガー語を適用しました · そのまま次へ進めます',
      '로컬 기본 스타일과 트리거 단어를 적용했습니다 · 바로 다음 단계로 진행 가능',
    ],
    '风格建议': ['風格建議', 'Style Suggestion', 'Sugerencia de Estilo', 'スタイル提案', '스타일 제안'],
    '基座已锁定': ['基座已鎖定', 'Base Model Selected', 'Modelo Base Seleccionado', 'ベースモデルを確定', '베이스 모델 선택됨'],
    '下载源已更新': ['下載源已更新', 'Download Source Updated', 'Fuente Actualizada', '取得ソースを更新', '다운로드 소스 변경됨'],
    '已清除 Token': ['已清除 Token', 'Token Cleared', 'Token Eliminado', 'トークンをクリア', '토큰이 삭제되었습니다'],
    '指令已复制': ['指令已複製', 'Command Copied', 'Comando Copiado', 'コマンドをコピーしました', '명령어가 복사되었습니다'],
    '已复制导出路径': ['已複製匯出路徑', 'Export Path Copied', 'Ruta Copiada', '書き出しパスをコピー', '내보내기 경로 복사됨'],
    '描述已保存': ['描述已儲存', 'Caption Saved', 'Caption Guardado', 'Caption を保存しました', 'Caption 저장됨'],
    '打包成功': ['打包成功', 'Package Exported', 'Paquete Exportado', 'パック書き出し完了', '패키징 완료'],
    '一键清洗完成': ['一鍵清洗完成', 'AI Curation Complete', 'Limpieza IA Completada', 'AI クレンジング完了', 'AI 정제 완료'],
    '素材载入完成': ['素材載入完成', 'Dataset Loaded', 'Dataset Cargado', '素材を読み込みました', '데이터셋 로드 완료'],
    '本地载入成功': ['本地載入成功', 'Local Files Loaded', 'Archivos Cargados', 'ローカル読込完了', '로컬 파일 로드 완료'],
    '已跳转浏览器': ['已跳轉瀏覽器', 'Opened in Browser', 'Abierto en Navegador', 'ブラウザで開きました', '브라우저에서 열림'],
    '批量操作完成': ['批次操作完成', 'Batch Update Done', 'Lote Actualizado', '一括更新完了', '일괄 작업 완료'],
    '已连接 ✓': ['已連接 ✓', 'Connected ✓', 'Conectado ✓', '接続済 ✓', '연결됨 ✓'],
    '已安装 · 已登录': ['已安裝 · 已登入', 'Installed · Signed In', 'Instalado · Sesión Activa', '導入済 · ログイン済', '설치됨 · 로그인됨'],
    '已安装 · 待登录': ['已安裝 · 待登入', 'Installed · Sign In Needed', 'Instalado · Falta Acceso', '導入済 · 要ログイン', '설치됨 · 로그인 필요'],
    '随时可用': ['隨時可用', 'Always Ready', 'Siempre Listo', '常時利用可', '항상 사용 가능'],
    '可配置': ['可配置', 'Configurable', 'Configurable', '設定可能', '설정 가능'],
    '本地数据集': ['本地資料集', 'Local Dataset', 'Dataset Local', 'ローカルデータセット', '로컬 데이터셋'],
    '已清洗精选': ['已清洗精選', 'Curated Ready', 'Limpio y Listo', '厳選クレンジング済', '정제 완료 선별'],
    '原始 ZIP · 待清洗': ['原始 ZIP · 待清洗', 'Raw ZIP · Uncurated', 'ZIP Original · Pendiente', '元 ZIP · 未整理', '원본 ZIP · 정제 대기'],
    '本地项目素材': ['本地專案素材', 'Local Project Assets', 'Recursos del Proyecto', 'ローカルプロジェクト素材', '로컬 프로젝트 소재'],
    '视觉风格子目录': ['視覺風格子目錄', 'Style Subfolder', 'Subcarpeta de Estilo', 'スタイル別フォルダ', '스타일 하위 폴더'],
    '已导出精选包': ['已匯出精選包', 'Exported Pack', 'Paquete Exportado', '書き出し済みパック', '내보낸 패키지'],
    'Google Colab（海外免费 / Pro）': ['Google Colab（海外免費 / Pro）', 'Google Colab (Free / Pro)', 'Google Colab (Gratis / Pro)', 'Google Colab（無料 / Pro）', 'Google Colab (무료 / Pro)'],
    'Kaggle Notebooks（每周免费 30 小时）': ['Kaggle Notebooks（每週免費 30 小時）', 'Kaggle Notebooks (30h/wk Free)', 'Kaggle Notebooks (30h/sem Gratis)', 'Kaggle Notebooks（週 30 時間無料）', 'Kaggle Notebooks (주 30시간 무료)'],
    'RunPod 云端 GPU': ['RunPod 雲端 GPU', 'RunPod Cloud GPU', 'RunPod GPU en la Nube', 'RunPod クラウド GPU', 'RunPod 클라우드 GPU'],

    // server.py exact curated HF model summaries
    'Apache 2.0 宽松商用许可，4 步极速出图且无需 HF 授权协议，适合商用快速迭代。': [
      'Apache 2.0 寬鬆商用許可，4 步極速出圖且無需 HF 授權協議，適合商用快速迭代。',
      'Permissive Apache 2.0 commercial license, 4-step ultra-fast generation, no HF gate — ideal for rapid commercial iteration.',
      'Licencia comercial Apache 2.0, generación ultrarrápida en 4 pasos y sin restricción HF — ideal para iteración comercial.',
      '商用しやすい Apache 2.0 ライセンス。4 ステップ超高速生成・HF 認証不要で商用プロトタイピングに最適。',
      'Apache 2.0 상업적 허용 라이선스, 4스텝 초고속 생성 및 승인 불필요 — 빠른 상업적 반복 작업에 적합합니다.',
    ],
    '由 ai-toolkit 作者打造的无引导蒸馏开源 FLUX 架构，免协议且对微调极度友好。': [
      '由 ai-toolkit 作者打造的無引導蒸餾開源 FLUX 架構，免協議且對微調極度友好。',
      'Guidance-free open FLUX architecture by the ai-toolkit author — ungated and exceptionally friendly to fine-tuning.',
      'Arquitectura FLUX abierta sin destilación de guía por el autor de ai-toolkit; libre y muy amigable para el ajuste fino.',
      'ai-toolkit 作者によるオープン FLUX 派生モデル。認証不要でファインチューニング耐性が非常に高い。',
      'ai-toolkit 제작자가 만든 오픈 FLUX 아키텍처로 승인 없이 파인튜닝에 매우 친화적입니다.',
    ],
    '生态最成熟的 1024px 经典基座，完美兼容免费 15G T4 与本机 Mac 离线推理。': [
      '生態最成熟的 1024px 經典基座，完美相容免費 15G T4 與本機 Mac 離線推論。',
      'Most mature 1024px ecosystem; seamlessly compatible with free 15GB T4 GPUs and offline local Mac inference.',
      'El ecosistema 1024px más maduro; totalmente compatible con T4 gratis de 15 GB e inferencia local sin conexión en Mac.',
      '最もエコシステムが充実した 1024px 定番基座。無料 15GB T4 やローカル Mac オフライン推論に完全対応。',
      '가장 성숙한 1024px 생태계 베이스. 무료 15GB T4 학습 및 로컬 Mac 오프라인 추론과 완벽 호환됩니다.',
    ],
    '商业棚拍、产品样机与真实人像写实风格首选 SDXL 社区基座，材质肌理细腻。': [
      '商業棚拍、產品樣機與真實人像寫實風格首選 SDXL 社群基座，材質肌理細膩。',
      'Top community SDXL base for studio photography, product mockups & photoreal portraits with rich material texture.',
      'Base SDXL comunitaria líder para fotografía de estudio, mockups de producto y retratos realistas con gran detalle de textura.',
      'スタジオ撮影・製品モックアップ・実写ポートレートに最適な SDXL コミュニティ基座。質感描写が緻密。',
      '스튜디오 촬영, 제품 목업, 실사 인물 스타일의 1순위 SDXL 커뮤니티 베이스로 재질 질감이 섬세합니다.',
    ],
    '二次元插画、角色原画与平面动漫风格标杆 SDXL 基座，线条与色块表现稳定。': [
      '二次元插畫、角色原畫與平面動漫風格標竿 SDXL 基座，線條與色塊表現穩定。',
      'Benchmark SDXL base for anime illustration, character art & flat cel styles with crisp linework and color harmony.',
      'Base SDXL de referencia para ilustración anime, arte de personajes y estilo gráfico con trazos y colores muy estables.',
      'アニメ調イラスト・キャラクター原画の基準となる SDXL 基座。線画と色面の安定感が抜群。',
      '애니메이션 일러스트, 캐릭터 원화 및 평면 그래픽의 기준 SDXL 베이스로 선과 색감 표현이 안정적입니다.',
    ],
    '8B 参数 MMDiT 架构，强于复杂多主体构图、空间关系与提示词精准遵循。': [
      '8B 參數 MMDiT 架構，強於複雜多主體構圖、空間關係與提示詞精準遵循。',
      '8B MMDiT architecture excelling at complex multi-subject layouts, spatial relations, and faithful prompt adherence.',
      'Arquitectura MMDiT de 8B, sobresaliente en composiciones multisujeto, relaciones espaciales y fidelidad al prompt.',
      '8B パラメータ MMDiT 構造。複雑な複数被写体構図・空間配置・高いプロンプト忠実度が強み。',
      '8B 파라미터 MMDiT 아키텍처로 복잡한 다중 피사체 구도, 공간 관계 및 정밀한 프롬프트 준수력이 뛰어납니다.',
    ],
    '2.5B 轻量级 MMDiT-X，兼顾高分辨率细节与 16G 显存友好度，微调收敛快。': [
      '2.5B 輕量級 MMDiT-X，兼顧高解析度細節與 16G 顯存友好度，微調收斂快。',
      'Lightweight 2.5B MMDiT-X balancing high-res detail with 16GB VRAM efficiency and fast fine-tuning convergence.',
      'MMDiT-X ligero de 2.5B que equilibra detalle en alta resolución, compatibilidad con 16 GB VRAM y convergencia rápida.',
      '軽量 2.5B の MMDiT-X。高解像度ディテールと 16GB VRAM 対応を両立し、学習収束も高速。',
      '경량 2.5B MMDiT-X로 고해상도 디테일과 16GB VRAM 효율을 겸비했으며 파인튜닝 수렴이 빠릅니다.',
    ],
    '原生中英文文字渲染与商业海报排版表现极佳的新一代开源多模态生图基座。': [
      '原生中英文文字渲染與商業海報排版表現極佳的新一代開源多模態生圖基座。',
      'Next-gen open multimodal image base excelling at native Chinese/English typography and commercial poster layout.',
      'Modelo abierto multimodal de nueva generación sobresaliente en tipografía nativa y maquetación de carteles comerciales.',
      '中英語テキスト描画と商業ポスターレイアウトに優れた次世代オープンマルチモーダル画像基座。',
      '네이티브 텍스트 렌더링과 상업 포스터 레이아웃에 탁월한 차세대 오픈 멀티모달 이미지 베이스.',
    ],
    '基于 ChatGLM 文本编码器的中英双语生图基座，国风、东方美学与中文理解突出。': [
      '基於 ChatGLM 文字編碼器的中英雙語生圖基座，國風、東方美學與中文理解突出。',
      'Bilingual ChatGLM-powered image base known for rich Eastern aesthetics and strong Chinese/English prompt comprehension.',
      'Base bilingüe con codificador ChatGLM destacada en estética oriental y comprensión avanzada de prompts.',
      'ChatGLM テキストエンコーダ搭載のバイリンガル基座。東洋美学と緻密な意味理解が強み。',
      'ChatGLM 텍스트 인코더 기반 이중언어 베이스로 동양적 미감과 정밀한 프롬프트 이해력이 뛰어납니다.',
    ],
    '仅 0.6B 参数却支持 1024~4K 极高分辨率的轻量 DiT 架构，极省显存与磁盘。': [
      '僅 0.6B 參數卻支援 1024~4K 極高解析度的輕量 DiT 架構，極省顯存與磁碟。',
      'Ultra-compact 0.6B DiT architecture supporting 1024px–4K high resolution with minimal VRAM and disk footprint.',
      'Arquitectura DiT ultraligera de 0.6B con soporte 1024px–4K y mínimo consumo de VRAM y disco.',
      'わずか 0.6B パラメータで 1024〜4K 高解像度に対応する超軽量 DiT。VRAM・容量消費も最小限。',
      '단 0.6B 파라미터로 1024~4K 초고해상도를 지원하며 VRAM과 디스크 사용량이 매우 적습니다.',
    ],
    '最轻量化、训练极快、插件与移动端兼容面最广的经典 512px 开源基座。': [
      '最輕量化、訓練極快、外掛與行動端相容面最廣的經典 512px 開源基座。',
      'Ultra-lightweight classic 512px base with fastest training speed and widest plugin & mobile compatibility.',
      'Base clásica de 512px ultraligera, rapidísima de entrenar y con máxima compatibilidad en plugins y móviles.',
      '最軽量・最速学習・プラグインやモバイル対応が最も広い定番 512px オープンソース基座。',
      '가장 가볍고 학습 속도가 빠르며 플러그인·모바일 호환성이 가장 넓은 클래식 512px 베이스.',
    ],

    // Platform guides (all 6 platforms)
    '点击上方按钮将在浏览器打开魔搭「我的 Notebook」，完成账号登录。': [
      '點擊上方按鈕將在瀏覽器開啟魔搭「我的 Notebook」，完成帳號登入。',
      'Click the button above to open ModelScope "My Notebook" in your browser and sign in.',
      'Haz clic arriba para abrir «Mi Notebook» en ModelScope e iniciar sesión.',
      '上のボタンからブラウザで ModelScope「My Notebook」を開きログインします。',
      '위 버튼을 눌러 브라우저에서 ModelScope "내 Notebook"을 열고 로그인하세요.',
    ],
    '直接点击现成「GPU环境（显存24G）」右侧的【启动】即可，不要点右上角跳去阿里云 PAI 的付费新建实例。': [
      '直接點擊現成「GPU環境（顯存24G）」右側的【啟動】即可，不要點右上角跳去阿里雲 PAI 的付費新建實例。',
      'Click [Start] next to the ready-made 24GB GPU environment — skip the top-right paid Aliyun PAI creation button.',
      'Haz clic en [Iniciar] junto al entorno GPU 24G ya listo; evita el botón de pago de Aliyun PAI arriba a la derecha.',
      '既存の「GPU 環境（24GB）」右側の【起動】を押してください（右上の有料 PAI 新規作成は不要です）。',
      '기존 「GPU 환경 (24G)」 오른쪽의 [시작]을 누르세요 (우측 상단 유료 Aliyun PAI 생성 버튼은 건너뛰세요).',
    ],
    '进入网页版 Code Editor 后，点击底部【终端】标签，按下方每一步提示粘贴并回传结果。': [
      '進入網頁版 Code Editor 後，點擊底部【終端】標籤，按下方每一步提示貼上並回傳結果。',
      'Inside the web Code Editor, open the bottom [Terminal] tab and paste each step command to return its output.',
      'En el Code Editor web, abre la pestaña inferior [Terminal] y pega cada comando paso a paso.',
      'Web 版 Code Editor に入ったら下部の【ターミナル】を開き、各ステップのコマンドを実行して結果を貼り付けます。',
      '웹 Code Editor에 들어간 뒤 하단 [터미널] 탭을 열고 단계별 명령어를 실행해 결과를 붙여넣으세요.',
    ],
    '点击上方按钮在浏览器打开 Google Colab 并登录 Google 账号，点击「新建笔记本」。': [
      '點擊上方按鈕在瀏覽器開啟 Google Colab 並登入 Google 帳號，點擊「新建筆記本」。',
      'Open Google Colab in your browser, sign in with your Google account, and click "New Notebook".',
      'Abre Google Colab en el navegador, inicia sesión con Google y crea un «Nuevo cuaderno».',
      'ブラウザで Google Colab を開いてログインし、「ノートブックを新規作成」をクリックします。',
      '브라우저에서 Google Colab을 열고 Google 계정으로 로그인한 뒤 「새 노트북」을 만드세요.',
    ],
    '在顶部菜单点【代码执行程序 → 更改运行时类型】，硬件加速器选 GPU（免费版为 T4 15G，Pro 可选 L4 24G / A100）。': [
      '在頂部選單點【程式碼執行階段 → 變更執行階段類型】，硬體加速器選 GPU（免費版為 T4 15G，Pro 可選 L4 24G / A100）。',
      'Go to [Runtime → Change runtime type] and choose GPU (Free T4 15GB, or Pro L4 24GB / A100).',
      'En el menú elige [Entorno de ejecución → Cambiar tipo] y selecciona GPU (T4 15G gratis o L4/A100 Pro).',
      '上部メニューの【ランタイム → ランタイムのタイプを変更】で GPU（無料 T4 15G / Pro は L4・A100）を選択。',
      '상단 메뉴 [런타임 → 런타임 유형 변경]에서 GPU(무료 T4 15G, Pro는 L4/A100)를 선택하세요.',
    ],
    '在代码格里用 `!` 前缀运行命令（或打开左下角终端），若需持久化权重建议挂载 Google Drive。': [
      '在程式碼格裡用 `!` 前綴執行指令（或開啟左下角終端），若需持久化權重建議掛載 Google Drive。',
      'Prefix commands with `!` in a code cell (or open the bottom-left terminal); mount Google Drive to persist weights.',
      'Ejecuta comandos con `!` en una celda (o abre la terminal); monta Google Drive para guardar tus pesos.',
      'セルで `!` を付けて実行（または左下の端末を使用）。重みを永続保存するなら Google Drive をマウント推奨。',
      '코드 셀에서 `!` 접두사로 실행하거나 좌측 하단 터미널을 여세요. 가중치 보관을 위해 Google Drive 마운트를 권장합니다.',
    ],
    '点击上方按钮在浏览器登录 Kaggle（需完成手机号验证），点击「+ New Notebook」。': [
      '點擊上方按鈕在瀏覽器登入 Kaggle（需完成手機號驗證），點擊「+ New Notebook」。',
      'Sign in to Kaggle in your browser (phone verification required) and click "+ New Notebook".',
      'Inicia sesión en Kaggle (requiere verificación telefónica) y haz clic en «+ New Notebook».',
      'ブラウザで Kaggle にログイン（電話番号認証が必要）し、「+ New Notebook」を作成します。',
      '브라우저에서 Kaggle에 로그인(휴대폰 인증 필요)한 뒤 「+ New Notebook」을 클릭하세요.',
    ],
    '在右侧 Settings 面板打开【Internet On】，Accelerator 选择【GPU T4 x2】（每周 30 小时免费额度）。': [
      '在右側 Settings 面板開啟【Internet On】，Accelerator 選擇【GPU T4 x2】（每週 30 小時免費額度）。',
      'In the right Settings panel, enable [Internet On] and choose [GPU T4 x2] Accelerator (30 free hours/week).',
      'En el panel derecho activa [Internet On] y elige [GPU T4 x2] en Accelerator (30 h gratis/semana).',
      '右側 Settings で【Internet On】を有効にし、Accelerator を【GPU T4 x2】（週 30 時間無料）に設定。',
      '오른쪽 Settings에서 [Internet On]을 켜고 Accelerator를 [GPU T4 x2](주 30시간 무료)로 선택하세요.',
    ],
    '注意 /kaggle/working 持久化目录约 20GB，训练 SDXL 非常宽裕；若跑 FLUX 建议把临时基座缓存放在 /tmp 并及时下载 .safetensors。': [
      '注意 /kaggle/working 持久化目錄約 20GB，訓練 SDXL 非常寬裕；若跑 FLUX 建議把暫存基座快取放在 /tmp 並及時下載 .safetensors。',
      '/kaggle/working holds ~20GB (plenty for SDXL); for FLUX, cache temporary base weights in /tmp and download .safetensors promptly.',
      '/kaggle/working tiene ~20 GB (ideal para SDXL); para FLUX guarda caché temporal en /tmp y descarga .safetensors a tiempo.',
      '/kaggle/working は約 20GB（SDXL には十分）。FLUX の場合は一時キャッシュを /tmp に置き早めに .safetensors を保存。',
      '/kaggle/working 용량은 약 20GB로 SDXL에 넉넉합니다. FLUX 학습 시 임시 캐시는 /tmp에 두고 .safetensors를 즉시 내려받으세요.',
    ],
    '在浏览器登录 AutoDL 控制台，租用 RTX 4090 (24G) 或 A100 实例。': [
      '在瀏覽器登入 AutoDL 控制台，租用 RTX 4090 (24G) 或 A100 實例。',
      'Sign in to AutoDL Console and launch an RTX 4090 (24GB) or A100 instance.',
      'Inicia sesión en AutoDL y alquila una instancia RTX 4090 (24G) o A100.',
      'AutoDL コンソールにログインし、RTX 4090 (24GB) または A100 インスタンスを起動します。',
      'AutoDL 콘솔에 로그인해 RTX 4090 (24G) 또는 A100 인스턴스를 대여하세요.',
    ],
    '选择 PyTorch 2.3+ / CUDA 12.x 镜像开机后，可使用 JupyterLab 终端或直接填写 SSH 连接。': [
      '選擇 PyTorch 2.3+ / CUDA 12.x 鏡像開機後，可使用 JupyterLab 終端或直接填寫 SSH 連線。',
      'Pick a PyTorch 2.3+ / CUDA 12.x image, then use JupyterLab Terminal or connect directly via SSH.',
      'Elige una imagen PyTorch 2.3+ / CUDA 12.x y usa JupyterLab Terminal o conexión directa SSH.',
      'PyTorch 2.3+ / CUDA 12.x イメージで起動後、JupyterLab 端末または SSH 接続を使用できます。',
      'PyTorch 2.3+ / CUDA 12.x 이미지로 부팅한 뒤 JupyterLab 터미널 또는 SSH 자동 연결을 사용하세요.',
    ],
    '建议把模型与数据集放在 /root/autodl-tmp 数据盘，避免系统盘爆满。': [
      '建議把模型與資料集放在 /root/autodl-tmp 資料碟，避免系統碟爆滿。',
      'Store models and datasets on /root/autodl-tmp data disk to keep the system partition clean.',
      'Guarda modelos y datasets en /root/autodl-tmp para evitar llenar el disco del sistema.',
      'システム領域の逼迫を防ぐため、モデルとデータは /root/autodl-tmp に配置するのがおすすめです。',
      '시스템 디스크 용량 부족을 막기 위해 모델과 데이터셋은 /root/autodl-tmp 데이터 디스크에 저장하세요.',
    ],
    '登录 RunPod，部署 RTX 4090 / A40 / A100 Pod（挂载 /workspace 持久化卷）。': [
      '登入 RunPod，部署 RTX 4090 / A40 / A100 Pod（掛載 /workspace 持久化卷）。',
      'Sign in to RunPod and deploy an RTX 4090 / A40 / A100 Pod with a persistent /workspace volume.',
      'Inicia sesión en RunPod y despliega un Pod RTX 4090 / A40 / A100 con volumen /workspace.',
      'RunPod にログインし、永続ボリューム /workspace 付きで RTX 4090 / A40 / A100 Pod を起動します。',
      'RunPod에 로그인해 /workspace 영구 볼륨이 마운트된 RTX 4090 / A40 / A100 Pod를 배포하세요.',
    ],
    '海外节点直连 HuggingFace 速度快，若拉取 FLUX.1-dev 需提前备好 HF_TOKEN。': [
      '海外節點直連 HuggingFace 速度快，若拉取 FLUX.1-dev 需提前備好 HF_TOKEN。',
      'Direct global bandwidth to Hugging Face — keep your HF_TOKEN ready when downloading gated models like FLUX.1-dev.',
      'Alta velocidad directa a Hugging Face; ten listo tu HF_TOKEN si descargas modelos restringidos como FLUX.1-dev.',
      'Hugging Face への直結が非常に高速です。FLUX.1-dev 等を取得する場合は事前に HF_TOKEN をご用意ください。',
      'Hugging Face 직연결 속도가 빠르며, FLUX.1-dev 같은 승인 모델 다운로드 시 HF_TOKEN을 미리 준비하세요.',
    ],
    '确保本机已配置 SSH 免密登录（或选择半自动复制模式）。': [
      '確保本機已配置 SSH 免密登入（或選擇半自動複製模式）。',
      'Ensure key-based SSH login is configured locally (or switch to Copy & Run mode).',
      'Asegúrate de tener acceso SSH sin contraseña (o usa el modo Copiar y Pegar).',
      'ローカルの鍵認証 SSH を設定しておいてください（コピー実行モードも利用可能です）。',
      '로컬에 키 기반 SSH 로그인이 설정되어 있는지 확인하세요 (또는 복사 실행 모드 선택).',
    ],
    '支持 NVIDIA CUDA 24G+ 与 AMD ROCm 显卡，第一步探测将自动识别架构并切换参数。': [
      '支援 NVIDIA CUDA 24G+ 與 AMD ROCm 顯示卡，第一步探測將自動識別架構並切換參數。',
      'Supports NVIDIA CUDA 24GB+ and AMD ROCm GPUs; Step 1 auto-detects architecture and adapts parameters.',
      'Compatible con NVIDIA CUDA 24G+ y AMD ROCm; el paso 1 detecta automáticamente tu arquitectura.',
      'NVIDIA CUDA 24GB+ および AMD ROCm GPU に対応。ステップ 1 の計測で自動最適化します。',
      'NVIDIA CUDA 24G+ 및 AMD ROCm GPU를 지원하며 1단계 탐지에서 아키텍처를 자동 판별합니다.',
    ],

    // Step plan why/subtitle & hardware advice exact lines
    '不盲目假设显卡型号：A10 24G、4090 24G、AMD 192G 的优化器和显存参数截然不同。': [
      '不盲目假設顯示卡型號：A10 24G、4090 24G、AMD 192G 的最佳化器和顯存參數截然不同。',
      'Never assume GPU specs: A10 24G, RTX 4090 24G, and AMD 192G require distinct optimizers and VRAM settings.',
      'Sin suponer tu GPU: A10 24G, 4090 24G y AMD 192G requieren optimizadores y parámetros de VRAM distintos.',
      'GPU 型番を決め打ちしません：A10 24G・4090 24G・AMD 192G では最適化手法と VRAM 設定が大きく異なります。',
      'GPU를 가정하지 않습니다: A10 24G, 4090 24G, AMD 192G는 옵티마이저와 VRAM 파라미터가 완전히 다릅니다.',
    ],
    '按上一步实测环境定制安装，防止 pip 误覆盖平台预装的 CUDA/ROCm PyTorch。': [
      '按上一步實測環境客製安裝，防止 pip 誤覆蓋平台預裝的 CUDA/ROCm PyTorch。',
      'Tailors installation to your probed environment so pip never overwrites pre-installed CUDA/ROCm PyTorch.',
      'Adapta la instalación a tu entorno real para evitar que pip sobrescriba el PyTorch CUDA/ROCm preinstalado.',
      '前ステップの計測結果に合わせ、プリインストール済み CUDA/ROCm PyTorch を上書きせず安全に導入します。',
      '이전 탐지 환경에 맞춰 사전 설치된 CUDA/ROCm PyTorch를 덮어쓰지 않도록 안전하게 설치합니다.',
    ],
    '使用 Python 内置 zipfile 解压（不依赖系统是否装了 unzip），并现场核对图片与 .txt 数量完全一致。': [
      '使用 Python 內建 zipfile 解壓（不依賴系統是否裝了 unzip），並現場核對圖片與 .txt 數量完全一致。',
      'Extracts via built-in Python zipfile (no unzip binary required) and verifies exact image-to-caption parity.',
      'Descomprime con zipfile nativo de Python (sin depender de unzip) y verifica que coincidan imágenes y .txt.',
      'Python 標準 zipfile で展開し（unzip 不要）、画像ファイルと .txt 注釈の枚数一致をその場で検証します。',
      'Python 내장 zipfile로 압축을 풀고(unzip 불필요) 이미지와 .txt 파일 수의 완전한 일치를 검증합니다.',
    ],
    '本机为 16GB 统一内存：推荐将 FLUX LoRA 备份在本地硬盘，推理挂载到魔搭云端 ComfyUI（秒级出图）；若需断网离线跑，建议用 Draw Things + SDXL 轻量版。': [
      '本機為 16GB 統一記憶體：推薦將 FLUX LoRA 備份在本地硬碟，推論掛載到魔搭雲端 ComfyUI（秒級出圖）；若需斷網離線跑，建議用 Draw Things + SDXL 輕量版。',
      '16GB Unified Memory detected: keep FLUX LoRA archived locally and run inference on cloud ComfyUI (seconds per image); for fully offline local use, run Draw Things + SDXL.',
      '16 GB de memoria unificada detectados: archiva tu FLUX LoRA en local e infiere en ComfyUI en la nube; para modo sin conexión usa Draw Things + SDXL.',
      '本機は 16GB ユニファイドメモリ：FLUX LoRA はローカル保管＋クラウド ComfyUI 推論（数秒生成）が最適。完全オフライン運用は Draw Things + SDXL を推奨します。',
      '16GB 통합 메모리 감지: FLUX LoRA는 로컬 보관 후 클라우드 ComfyUI로 초고속 추론하고, 완전 오프라인 실행은 Draw Things + SDXL 조합을 추천합니다.',
    ],
    '本机大内存充裕，可直接通过 Draw Things 或本地 ComfyUI 离线流畅运行 FP8/Q4 量化版 FLUX + LoRA！': [
      '本機大記憶體充裕，可直接透過 Draw Things 或本地 ComfyUI 離線流暢運行 FP8/Q4 量化版 FLUX + LoRA！',
      'Ample local unified memory detected — run quantized FP8/Q4 FLUX + LoRA smoothly offline via Draw Things or local ComfyUI!',
      'Amplia memoria local detectada: ejecuta FLUX + LoRA cuantizado FP8/Q4 sin conexión con Draw Things o ComfyUI local.',
      '十分なメモリを搭載しています。Draw Things やローカル ComfyUI で FP8/Q4 量子化 FLUX + LoRA をオフライン快適に実行できます！',
      '넉넉한 로컬 메모리가 감지되었습니다. Draw Things 또는 로컬 ComfyUI로 FP8/Q4 양자화 FLUX + LoRA를 오프라인에서 쾌적하게 실행할 수 있습니다!',
    ],
  };

  function lookupExact(str, lang) {
    const row = EXACT[str];
    if (!row) return null;
    const idx = LANG_IDX[lang];
    return idx != null ? row[idx] : null;
  }

  function translateLine(line, lang) {
    const s = String(line || '').trim();
    if (!s || lang === 'zh-CN') return line;

    // 1. Exact O(1) dictionary match
    const direct = lookupExact(s, lang);
    if (direct) return direct;

    // 1b. Numbered list item prefix ("1. ..." -> translate body and keep number)
    const numM = s.match(/^(\d+\.)\s+(.+)$/);
    if (numM) {
      const inner = translateLine(numM[2], lang);
      if (inner !== numM[2]) return `${numM[1]} ${inner}`;
    }

    // 2. Also reuse main LoomI18n dynamic phrases (numbers, platform names, statuses)
    const i18n = window.LoomI18n;
    if (i18n) {
      const fromMain = i18n.translateText(s);
      if (fromMain !== s) return fromMain;
    }

    const idx = LANG_IDX[lang];
    if (idx == null) return line;
    let m;

    // 3. Dynamic tooltip templates
    // "当前锁定的 Hugging Face 基座：repo（arch · vram）"
    if ((m = s.match(/^当前锁定的\s*Hugging Face\s*基座：(.+?)（(.+?)）$/))) {
      const p = ['當前鎖定的 Hugging Face 基座：', 'Active Hugging Face base: ', 'Base Hugging Face activa: ', '選択中の Hugging Face 基座：', '선택된 Hugging Face 베이스: '][idx];
      return `${p}${m[1]} (${m[2]})`;
    }
    // "国内魔搭镜像：repo（免 Token 高速拉取）"
    if ((m = s.match(/^国内魔搭镜像：(.+?)（免\s*Token\s*高速拉取）$/))) {
      const tpl = [
        `國內魔搭鏡像：${m[1]}（免 Token 高速拉取）`,
        `ModelScope mirror: ${m[1]} (fast download, no HF Token needed)`,
        `Espejo ModelScope: ${m[1]} (descarga rápida sin Token HF)`,
        `ModelScope ミラー：${m[1]}（トークン不要・高速取得）`,
        `ModelScope 미러: ${m[1]} (토큰 불필요 · 고속 다운로드)`,
      ][idx];
      return tpl;
    }
    // "开源协议：Apache-2.0"
    if ((m = s.match(/^开源协议：(.+)$/))) {
      const p = ['開源協議：', 'License: ', 'Licencia: ', 'ライセンス：', '라이선스: '][idx];
      return `${p}${m[1]}`;
    }
    // "来自 Hugging Face（author），已自动识别为 arch 架构并匹配 sched 策略。"
    if ((m = s.match(/^来自\s*Hugging Face（(.+?)），已自动识别为\s*(.+?)\s*架构并匹配\s*(.+?)\s*策略。?$/))) {
      return [
        `來自 Hugging Face（${m[1]}），已自動識別為 ${m[2]} 架構並匹配 ${m[3]} 策略。`,
        `From Hugging Face (${m[1]}) — auto-detected ${m[2]} architecture with ${m[3]} scheduler.`,
        `De Hugging Face (${m[1]}) — arquitectura ${m[2]} detectada con scheduler ${m[3]}.`,
        `Hugging Face（${m[1]}）より取得。${m[2]} アーキテクチャ／${m[3]} を自動認識。`,
        `Hugging Face (${m[1]}) 모델 — ${m[2]} 아키텍처 및 ${m[3]} 스케줄러 자동 감지.`,
      ][idx];
    }
    // "拟合强度 55%"
    if ((m = s.match(/^拟合强度\s*(\d+%)$/))) {
      const p = ['擬合強度 ', 'Fit Strength ', 'Intensidad de Ajuste ', '適合強度 ', '학습 적합 강도 '][idx];
      return `${p}${m[1]}`;
    }
    // "魔搭 ModelScope（免费实例） · 启动与防踩坑指引"
    if ((m = s.match(/^(.+?)\s*·\s*启动与防踩坑指引$/))) {
      const plat = i18n ? i18n.translateText(m[1]) : m[1];
      const suf = ['啟動與防踩坑指引', 'Setup & Quick Guide', 'Guía de Inicio', '起動・セットアップガイド', '시작 가이드'][idx];
      return `${plat} · ${suf}`;
    }
    // "第 1 步决策依据"
    if ((m = s.match(/^第\s*(\d+)\s*步决策依据$/))) {
      return [
        `第 ${m[1]} 步決策依據`,
        `Step ${m[1]} · Decision Rationale`,
        `Paso ${m[1]} · Criterio de Decisión`,
        `ステップ ${m[1]} · 判断根拠`,
        `${m[1]}단계 · 의사결정 근거`,
      ][idx];
    }
    // "Apple M3 · 16GB 硬件建议"
    if ((m = s.match(/^(.+?)\s*硬件建议$/))) {
      const suf = ['硬體建議', 'Hardware Advice', 'Guía de Hardware', 'ハードウェア提案', '하드웨어 권장'][idx];
      return `${m[1]} ${suf}`;
    }
    // "本地数据集 · 共 48 张" / "视觉风格子目录 · 共 39 张"
    if ((m = s.match(/^(.+?)\s*·\s*共\s*(\d+)\s*张$/))) {
      const badge = lookupExact(m[1].trim(), lang) || m[1].trim();
      const cnt = [
        `共 ${m[2]} 張`,
        `${m[2]} images`,
        `${m[2]} imágenes`,
        `全 ${m[2]} 枚`,
        `총 ${m[2]}장`,
      ][idx];
      return `${badge} · ${cnt}`;
    }
    // "当前诊断模型：..."
    if ((m = s.match(/^当前诊断模型：(.+)$/))) {
      const p = ['當前診斷模型：', 'Active model: ', 'Modelo activo: ', '使用モデル：', '현재 진단 모델: '][idx];
      const val = m[1] === '内置规则引擎'
        ? ['內置規則引擎', 'Built-in Rules', 'Motor Local', '内蔵ルールエンジン', '내장 규칙 엔진'][idx]
        : m[1];
      return `${p}${val}`;
    }
    // "参考风格：..."
    if ((m = s.match(/^参考风格：(.+)$/))) {
      const p = ['參考風格：', 'Suggested style: ', 'Estilo sugerido: ', '参考スタイル：', '참고 스타일: '][idx];
      return `${p}${m[1]}`;
    }
    // "建议风格：..."
    if ((m = s.match(/^建议风格：(.+)$/))) {
      const p = ['建議風格：', 'Detected style: ', 'Estilo detectado: ', '推定スタイル：', '감지된 스타일: '][idx];
      return `${p}${m[1]}`;
    }
    // "风格识别 · engine"
    if ((m = s.match(/^风格识别\s*·\s*(.+)$/))) {
      const p = ['風格識別', 'Style Detection', 'Detección de Estilo', 'スタイル解析', '스타일 분석'][idx];
      return `${p} · ${m[1]}`;
    }
    // "触发词 trgr_xxx"
    if ((m = s.match(/^触发词\s+(.+)$/))) {
      const p = ['觸發詞 ', 'Trigger: ', 'Trigger: ', 'トリガー語 ', '트리거: '][idx];
      return `${p}${m[1]}`;
    }
    // "已由 X 识别视觉特征并默认生成触发词 · 可直接修改或点下一步"
    if ((m = s.match(/^已由\s*(.+?)\s*识别视觉特征并默认生成触发词/))) {
      return [
        `已由 ${m[1]} 識別視覺特徵並預設生成觸發詞 · 可直接修改或點下一步`,
        `Visual style & trigger word detected by ${m[1]} · edit anytime or continue`,
        `Estilo y palabra clave detectados por ${m[1]} · edita o continúa`,
        `${m[1]} で視覚特徴とトリガー語を自動生成しました · 編集または次へ`,
        `${m[1]}에서 시각 특징과 트리거 단어를 자동 생성했습니다 · 수정하거나 다음으로 진행`,
      ][idx];
    }
    // Image card tooltips: "001.jpg · 92 分"
    if ((m = s.match(/^(.+?)\s*·\s*(\d+)\s*分$/))) {
      const unit = ['分', 'pts', 'pts', '点', '점'][idx];
      return `${m[1]} · ${m[2]} ${unit}`;
    }
    // "1024×1024 · 点击看大图" / "异常尺寸 · 点击看大图"
    if ((m = s.match(/^(.+?)\s*·\s*点击看大图$/))) {
      const dim = m[1] === '异常尺寸'
        ? ['異常尺寸', 'Invalid size', 'Tamaño inválido', '異常サイズ', '비정상 크기'][idx]
        : m[1];
      const click = ['點擊看大圖', 'Click to zoom', 'Clic para ampliar', 'クリックで拡大', '클릭하여 확대'][idx];
      return `${dim} · ${click}`;
    }
    // "描述：..."
    if ((m = s.match(/^描述：(.+)$/))) {
      const p = ['描述：', 'Caption: ', 'Caption: ', '説明：', 'Caption: '][idx];
      return `${p}${m[1]}`;
    }
    // "Name · DiT / 中文"
    if ((m = s.match(/^(.+?)\s*·\s*DiT \/ 中文$/))) {
      const name = lookupExact(m[1], lang) || (i18n ? i18n.translateText(m[1]) : m[1]);
      const arch = i18n ? i18n.translateText('DiT / 中文') : 'DiT / ZH';
      return `${name} · ${arch}`;
    }
    // "Agent · status"
    if ((m = s.match(/^(.+?)\s*·\s*(已安装 · 已登录|已安装 · 待登录|未安装|已连接 ✓|随时可用|可配置)$/))) {
      const st = lookupExact(m[2], lang) || (i18n ? i18n.translateText(m[2]) : m[2]);
      return `${m[1]} · ${st}`;
    }
    // Batch keep / review / drop toast lines
    if ((m = s.match(/^已将全部\s*(\d+)\s*张素材标记为保留，可直接打包进入下一步$/))) {
      return [
        `已將全部 ${m[1]} 張素材標記為保留，可直接打包進入下一步`,
        `Marked all ${m[1]} images as Keep — ready to pack and continue`,
        `Las ${m[1]} imágenes se marcaron como Conservar — listo para empaquetar`,
        `全 ${m[1]} 枚の素材を採用にしました。そのまま梱包して次へ進めます`,
        `전체 ${m[1]}장 이미지를 모두 유지로 표시했습니다. 바로 패키징해 다음 단계로 진행하세요`,
      ][idx];
    }
    if ((m = s.match(/^全部\s*(\d+)\s*张素材均已标记为保留，可直接打包进入下一步$/))) {
      return [
        `全部 ${m[1]} 張素材均已標記為保留，可直接打包進入下一步`,
        `All ${m[1]} images are already marked Keep — ready to pack`,
        `Las ${m[1]} imágenes ya están marcadas como Conservar`,
        `全 ${m[1]} 枚はすでに採用済みです。そのまま梱包へ進めます`,
        `전체 ${m[1]}장이 이미 모두 유지 상태입니다. 바로 패키징할 수 있습니다`,
      ][idx];
    }
    if ((m = s.match(/^已将所选\s*(\d+)\s*张素材标记为(保留|待复核|剔除)$/))) {
      const stMap = {
        '保留': ['保留', 'Keep', 'Conservar', '採用', '유지'][idx],
        '待复核': ['待複核', 'Review', 'Revisar', '要確認', '검토'][idx],
        '剔除': ['剔除', 'Drop', 'Descartar', '除外', '제외'][idx],
      };
      return [
        `已將所選 ${m[1]} 張素材標記為${stMap[m[2]]}`,
        `Marked ${m[1]} selected images as ${stMap[m[2]]}`,
        `${m[1]} imágenes seleccionadas marcadas como ${stMap[m[2]]}`,
        `選択した ${m[1]} 枚を「${stMap[m[2]]}」に設定しました`,
        `선택한 ${m[1]}장을 「${stMap[m[2]]}」 상태로 변경했습니다`,
      ][idx];
    }
    // Dynamic island tip "text · meta"
    if ((m = s.match(/^(.+?)\s*·\s*(.+)$/))) {
      const left = translateLine(m[1], lang);
      const right = translateLine(m[2], lang);
      if (left !== m[1] || right !== m[2]) return `${left} · ${right}`;
    }

    return line;
  }

  function translateTip(raw, lang) {
    if (!raw || !lang || lang === 'zh-CN') return raw;
    const text = String(raw);
    // Exact full-string match first (handles multi-sentence static tips cleanly)
    const direct = lookupExact(text.trim(), lang);
    if (direct) return direct;
    // Multi-line dynamic tooltip support (translate each line independently)
    if (text.includes('\n')) {
      return text.split('\n').map(l => translateLine(l, lang)).join('\n');
    }
    return translateLine(text, lang);
  }

  return { translateTip, EXACT };
})();
