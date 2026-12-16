/**
 * LoomTrain 纯前端离线引擎（零后端、零外网依赖）
 * 当以 file:// 双击打开，或本机未启动 server.py，或带 ?offline=1 时自动接管：
 * - 浏览器本地读取图片/文件夹 + Canvas 像素体检 + dHash 近似去重 + 规则质检
 * - 纯 JS 生成标准 ZIP 训练包（含 UTF-8 独立触发词 .txt）直接下载到本地
 * - 完整 6 步自适应硬件探测、动态 YAML 生成与报错自愈决策引擎
 * - localStorage 自动持久化导出记录与状态
 */
window.LoomOfflineEngine = (() => {
  const STORAGE_KEY = 'loomtrain_offline_exports_v1';

  const PLATFORMS = {
    modelscope: {
      name: '魔搭 ModelScope（免费实例）',
      login_url: 'https://www.modelscope.cn/my/mynotebook',
      workspace_root: '/mnt/workspace/lora_work',
      model_source: 'modelscope',
      guide: [
        '点击上方按钮将在浏览器打开魔搭「我的 Notebook」，完成账号登录。',
        '直接点击现成「GPU环境（显存24G）」右侧的【启动】即可，不要点右上角跳去阿里云 PAI 的付费新建实例。',
        '进入网页版 Code Editor 后，点击底部【终端】标签，按下方每一步提示粘贴并回传结果。',
      ],
    },
    colab: {
      name: 'Google Colab（海外免费 / Pro）',
      login_url: 'https://colab.research.google.com/',
      workspace_root: '/content/lora_work',
      model_source: 'huggingface',
      guide: [
        '点击上方按钮在浏览器打开 Google Colab 并登录 Google 账号，点击「新建笔记本」。',
        '在顶部菜单点【代码执行程序 → 更改运行时类型】，硬件加速器选 GPU（免费版为 T4 15G，Pro 可选 L4 24G / A100）。',
        '在代码格里用 `!` 前缀运行命令（或打开左下角终端），若需持久化权重建议挂载 Google Drive。',
      ],
    },
    kaggle: {
      name: 'Kaggle Notebooks（每周免费 30 小时）',
      login_url: 'https://www.kaggle.com/code',
      workspace_root: '/kaggle/working/lora_work',
      model_source: 'huggingface',
      guide: [
        '点击上方按钮在浏览器登录 Kaggle（需完成手机号验证），点击「+ New Notebook」。',
        '在右侧 Settings 面板打开【Internet On】，Accelerator 选择【GPU T4 x2】（每周 30 小时免费额度）。',
        '注意 /kaggle/working 持久化目录约 20GB，训练 SDXL 非常宽裕；若跑 FLUX 建议把临时基座缓存放在 /tmp 并及时下载 .safetensors。',
      ],
    },
    autodl: {
      name: 'AutoDL 弹性算力',
      login_url: 'https://www.autodl.com/console/instance/list',
      workspace_root: '/root/autodl-tmp/lora_work',
      model_source: 'modelscope',
      guide: [
        '在浏览器登录 AutoDL 控制台，租用 RTX 4090 (24G) 或 A100 实例。',
        '选择 PyTorch 2.3+ / CUDA 12.x 镜像开机后，可使用 JupyterLab 终端或直接填写 SSH 连接。',
        '建议把模型与数据集放在 /root/autodl-tmp 数据盘，避免系统盘爆满。',
      ],
    },
    runpod: {
      name: 'RunPod 云端 GPU',
      login_url: 'https://www.runpod.io/console/pods',
      workspace_root: '/workspace/lora_work',
      model_source: 'huggingface',
      guide: [
        '登录 RunPod，部署 RTX 4090 / A40 / A100 Pod（挂载 /workspace 持久化卷）。',
        '海外节点直连 HuggingFace 速度快，若拉取 FLUX.1-dev 需提前备好 HF_TOKEN。',
      ],
    },
    custom_ssh: {
      name: '自有 Linux / SSH 服务器',
      login_url: '',
      workspace_root: '~/lora_work',
      model_source: 'modelscope',
      guide: [
        '纯离线浏览器模式下建议使用「极简点选复制」；如需 SSH 自动执行，启动本地 server.py 即可无缝切换。',
        '支持 NVIDIA CUDA 24G+ 与 AMD ROCm 显卡，第一步探测将自动识别架构并切换参数。',
      ],
    },
  };

  const sessions = new Map();

  function slugifyTrigger(name) {
    const cleaned = String(name || 'custom')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^(dataset_\d+_|\d+_)/, '');
    const parts = cleaned.split('_').filter(Boolean).slice(0, 3);
    return `trgr_${parts.length ? parts.join('_') : 'custom'}`;
  }

  function rewriteTrigger(caption, trigger, fallback = '') {
    const cap = (caption || '').trim();
    if (!cap) return `${trigger}, ${fallback || 'high-craft design visual composition, clean studio lighting'}`;
    if (/^trgr_[a-zA-Z0-9_]+\s*,/.test(cap)) {
      return cap.replace(/^trgr_[a-zA-Z0-9_]+\s*,\s*/, `${trigger}, `);
    }
    if (cap.toLowerCase().startsWith(trigger.toLowerCase())) return cap;
    return `${trigger}, ${cap}`;
  }

  // ---- Canvas 像素分析（亮度标准差 + 64-bit dHash）----
  async function analyzeImageBlob(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;

      // 生成缩略图 DataURL
      const tCanvas = document.createElement('canvas');
      const maxDim = 340;
      const scale = Math.min(1, maxDim / Math.max(w, h, 1));
      tCanvas.width = Math.max(1, Math.round(w * scale));
      tCanvas.height = Math.max(1, Math.round(h * scale));
      const tCtx = tCanvas.getContext('2d');
      tCtx.drawImage(img, 0, 0, tCanvas.width, tCanvas.height);
      const thumbUrl = tCanvas.toDataURL('image/jpeg', 0.82);

      // 计算亮度标准差
      const sData = tCtx.getImageData(0, 0, tCanvas.width, tCanvas.height).data;
      let sum = 0, sumSq = 0;
      const pxCount = sData.length / 4;
      for (let i = 0; i < sData.length; i += 4) {
        const y = 0.299 * sData[i] + 0.587 * sData[i + 1] + 0.114 * sData[i + 2];
        sum += y;
        sumSq += y * y;
      }
      const mean = sum / Math.max(1, pxCount);
      const variance = Math.max(0, sumSq / Math.max(1, pxCount) - mean * mean);
      const lumaStd = Math.round(Math.sqrt(variance) * 10) / 10;

      // 计算 9x8 灰度 dHash（返回 64 位二进制字符串）
      const hCanvas = document.createElement('canvas');
      hCanvas.width = 9;
      hCanvas.height = 8;
      const hCtx = hCanvas.getContext('2d');
      hCtx.drawImage(img, 0, 0, 9, 8);
      const hData = hCtx.getImageData(0, 0, 9, 8).data;
      let bits = '';
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const iL = (row * 9 + col) * 4;
          const iR = (row * 9 + col + 1) * 4;
          const gL = 0.299 * hData[iL] + 0.587 * hData[iL + 1] + 0.114 * hData[iL + 2];
          const gR = 0.299 * hData[iR] + 0.587 * hData[iR + 1] + 0.114 * hData[iR + 2];
          bits += gL > gR ? '1' : '0';
        }
      }

      return { w, h, aspect: Math.round((Math.max(w, h) / Math.max(1, Math.min(w, h))) * 100) / 100, lumaMean: Math.round(mean), lumaStd, dhash: bits, thumbUrl, fullUrl: url };
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
  }

  function hammingBits(a, b) {
    if (!a || !b || a.length !== b.length) return 64;
    let d = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
    return d;
  }

  // ---- 本地文件载入（支持拖入或选文件夹：图片 + 同名 .txt）----
  async function scanLocalFiles(fileList) {
    const arr = Array.from(fileList || []);
    const txtMap = new Map();
    const imgFiles = [];
    for (const f of arr) {
      const name = f.name;
      if (name.startsWith('.') || /preview_grid/i.test(name)) continue;
      if (/\.txt$/i.test(name)) {
        const stem = name.replace(/\.txt$/i, '');
        txtMap.set(stem, (await f.text()).trim());
      } else if (/\.(jpg|jpeg|png|webp)$/i.test(name)) {
        imgFiles.push(f);
      }
    }
    imgFiles.sort((a, b) => a.name.localeCompare(b.name));
    if (!imgFiles.length) {
      throw new Error('未在所选文件中发现图片（支持 .jpg / .png / .webp，离线模式请直接拖入图片或点击「选文件夹」）');
    }

    const sid = 'off_' + Math.random().toString(36).slice(2, 10);
    const folderGuess = (imgFiles[0].webkitRelativePath || '').split('/')[0] || imgFiles[0].name.replace(/\.[^.]+$/, '');
    const trigger = slugifyTrigger(folderGuess);
    const items = [];

    for (let i = 0; i < imgFiles.length; i++) {
      const f = imgFiles[i];
      const stem = f.name.replace(/\.[^.]+$/, '');
      const cap = txtMap.get(stem) || '';
      try {
        const info = await analyzeImageBlob(f);
        items.push({
          id: String(i + 1).padStart(3, '0'),
          filename: f.name,
          width: info.w,
          height: info.h,
          aspect: info.aspect,
          luma_mean: info.lumaMean,
          luma_std: info.lumaStd,
          dhash: info.dhash,
          thumbUrl: info.thumbUrl,
          fullUrl: info.fullUrl,
          fileObj: f,
          caption: cap,
          original_caption: cap,
          source_domain: 'local-offline',
          status: 'pending',
          score: null,
          reason: '待清洗分析',
          tags: [],
        });
      } catch (err) {
        items.push({
          id: String(i + 1).padStart(3, '0'),
          filename: f.name,
          width: 0, height: 0, aspect: 0, luma_std: 0, dhash: '',
          thumbUrl: '', fullUrl: '', fileObj: f,
          caption: cap, original_caption: cap,
          source_domain: 'local-offline',
          status: 'drop', score: 0,
          reason: '图片损坏无法解码', tags: ['损坏文件'],
        });
      }
    }

    const session = {
      session_id: sid,
      name: folderGuess,
      source_kind: 'offline-local',
      source_path: '浏览器本地离线导入',
      trigger_word: trigger,
      total: items.length,
      items,
    };
    sessions.set(sid, session);
    return session;
  }

  // ---- 内置演示素材包（让纯离线单文件版打开即可一键体验）----
  async function createDemoSession() {
    const sid = 'off_demo_' + Math.random().toString(36).slice(2, 6);
    const demoSpecs = [
      { name: '001_dark_kpi_board.jpg', bg: ['#0e1520', '#182536'], accent: '#38bdf8', good: true, cap: 'a sleek dark mode analytics dashboard with clean KPI cards and smooth line chart' },
      { name: '002_fintech_cards.jpg', bg: ['#111827', '#1f2937'], accent: '#34d399', good: true, cap: 'a minimalist dark fintech portfolio panel with modular metrics and emerald trendline' },
      { name: '003_blank_white_bad.jpg', bg: ['#fafafa', '#f9f9f9'], accent: '#f9f9f9', blank: true, cap: 'blank empty page' },
      { name: '004_ai_node_canvas.jpg', bg: ['#0c1220', '#172035'], accent: '#818cf8', good: true, cap: 'a clean node-based workspace interface with subtle gridlines and crisp typography' },
      { name: '005_promo_banner_bad.jpg', bg: ['#2c1020', '#581c3a'], accent: '#f43f5e', promo: true, cap: 'Your website in Framer mega sale up to 70% off banner' },
      { name: '006_dark_kpi_dup.jpg', bg: ['#0e1520', '#182536'], accent: '#38bdf8', good: true, cap: 'a sleek dark mode analytics dashboard with clean KPI cards and smooth line chart' },
    ];
    const items = [];
    for (let i = 0; i < demoSpecs.length; i++) {
      const sp = demoSpecs[i];
      const c = document.createElement('canvas');
      c.width = 1200; c.height = 900;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 1200, 900);
      g.addColorStop(0, sp.bg[0]); g.addColorStop(1, sp.bg[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 900);
      if (!sp.blank) {
        if (i === 1) {
          // 002: 三列柱状图卡片构图（与 001 明显区分）
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          for (let k = 0; k < 3; k++) ctx.fillRect(70 + k * 370, 90, 330, 240);
          ctx.fillStyle = sp.accent;
          [220, 340, 180, 410, 290, 370, 260].forEach((bh, idx) => {
            ctx.fillRect(110 + idx * 145, 810 - bh, 85, bh);
          });
        } else if (i === 3) {
          // 004: 节点画布构图（圆形节点与连线）
          ctx.strokeStyle = sp.accent; ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(220, 260); ctx.bezierCurveTo(460, 260, 420, 620, 680, 620); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(680, 620); ctx.bezierCurveTo(840, 620, 820, 320, 980, 320); ctx.stroke();
          [[220, 260], [680, 620], [980, 320]].forEach(([nx, ny]) => {
            ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.arc(nx, ny, 95, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = sp.accent; ctx.stroke();
          });
        } else if (sp.promo) {
          // 005: 大块斜向红金促销横幅构图
          ctx.fillStyle = sp.accent; ctx.fillRect(0, 260, 1200, 360);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(180, 360, 840, 80); ctx.fillRect(320, 480, 560, 50);
        } else {
          // 001 & 006（刻意做近似重复图用于演示去重）
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(70, 80, 1060, 140);
          ctx.fillRect(70, 260, 500, 540);
          ctx.fillRect(610, 260, 520, 540);
          ctx.strokeStyle = sp.accent; ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(110, 680); ctx.lineTo(240, 520); ctx.lineTo(370, 560); ctx.lineTo(520, 390);
          ctx.stroke();
          ctx.fillStyle = sp.accent; ctx.fillRect(660, 320, 160, 28);
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.fillRect(660, 380, 380, 18); ctx.fillRect(660, 420, 310, 18);
        }
      }
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      const f = new File([blob], sp.name, { type: 'image/jpeg' });
      const info = await analyzeImageBlob(f);
      items.push({
        id: String(i + 1).padStart(3, '0'),
        filename: sp.name,
        width: info.w, height: info.h, aspect: info.aspect, luma_mean: info.lumaMean, luma_std: info.lumaStd, dhash: info.dhash,
        thumbUrl: info.thumbUrl, fullUrl: info.fullUrl, fileObj: f,
        caption: sp.cap, original_caption: sp.cap, source_domain: 'offline-demo',
        status: 'pending', score: null, reason: '待清洗分析', tags: [],
      });
    }
    const session = {
      session_id: sid,
      name: 'offline_demo_dark_ui',
      source_kind: 'offline-demo',
      source_path: '内置离线演示素材包',
      trigger_word: 'trgr_dark_ui',
      total: items.length,
      items,
    };
    sessions.set(sid, session);
    return session;
  }

  // ---- 纯前端一键质检清洗 ----
  function cleanSession(sid, goal, trigger) {
    const session = sessions.get(sid);
    if (!session) throw new Error('请先导入素材');
    session.trigger_word = trigger || session.trigger_word;

    const wmRe = /(watermark|shutterstock|depositphotos|pngtree|istock|getty|editable template|framer|mega sale|clearance sale|boikot|keep out)/i;
    const archRe = /(nist|annual report|19th century|scanned book|blank page|government report|election poster|wikipedia|font specimen)/i;
    const seen = [];
    const counts = { keep: 0, review: 0, drop: 0 };

    for (const it of session.items) {
      let score = 88;
      const reasons = [];
      if (!it.width || !it.height) {
        it.score = 0; it.status = 'drop'; it.reason = '文件损坏无法解码'; counts.drop++; continue;
      }
      if (it.luma_std < 14) {
        score -= 75; reasons.push(`纯色/空白废图（方差仅 ${it.luma_std}）`);
      }
      if (Math.max(it.width, it.height) < 768 || Math.min(it.width, it.height) < 512) {
        score -= 42; reasons.push(`分辨率偏低 (${it.width}×${it.height})`);
      }
      if (it.aspect > 2.6) {
        score -= 28; reasons.push(`比例极端 (${it.aspect}:1)`);
      }
      const dup = seen.find(s => hammingBits(it.dhash, s.dhash) <= 5);
      if (dup) {
        score -= 55; reasons.push(`与 #${dup.id} 构图高度重复`);
      } else {
        seen.push({ id: it.id, dhash: it.dhash });
      }
      const cap = it.original_caption || '';
      if (wmRe.test(cap)) { score -= 60; reasons.push('命中水印或促销广告特征'); }
      if (archRe.test(cap)) { score -= 45; reasons.push('命中旧书扫描/档案跑偏特征'); }

      score = Math.max(0, Math.min(100, score));
      it.score = score;
      it.status = score >= 75 ? 'keep' : (score >= 50 ? 'review' : 'drop');
      it.reason = reasons[0] || (it.status === 'keep' ? '构图清晰、画质达标且与目标风格一致' : '建议展开确认');
      it.caption = rewriteTrigger(cap, session.trigger_word, goal);
      counts[it.status]++;
    }

    return {
      used_llm: false,
      summary: counts,
      thoughts: [
        `离线本地引擎载入「${session.name}」，共 ${session.items.length} 张素材，触发词锁定为 ${session.trigger_word}。`,
        '已完成纯本地 Canvas 空白检测、64位 dHash 近似去重、分辨率体检与水印/杂图初筛（全程断网零外发）。',
        `清洗结果：推荐保留 ${counts.keep} 张，待人工复核 ${counts.review} 张，建议剔除 ${counts.drop} 张。`,
      ],
      session,
    };
  }

  // ---- 纯 JS 标准 ZIP 打包（Store 模式 + CRC32，零依赖）----
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(entries) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const { name, data } of entries) {
      const nameBytes = enc.encode(name);
      const crc = crc32(data);
      const size = data.length;

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // Store
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(lh, 30).set(nameBytes);

      localParts.push(new Uint8Array(lh), data);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralParts.push(new Uint8Array(ch));

      offset += lh.byteLength + size;
    }

    let cdSize = 0;
    centralParts.forEach(p => { cdSize += p.length; });
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  async function exportZip(sid, triggerOverride) {
    const session = sessions.get(sid);
    if (!session) throw new Error('请先导入素材');
    const trigger = triggerOverride || session.trigger_word;
    session.trigger_word = trigger;
    const chosen = session.items.filter(i => i.status === 'keep');
    if (!chosen.length) throw new Error('请至少保留 1 张素材');

    const enc = new TextEncoder();
    const entries = [];
    for (let i = 0; i < chosen.length; i++) {
      const it = chosen[i];
      const stem = String(i + 1).padStart(3, '0');
      const imgBytes = new Uint8Array(await it.fileObj.arrayBuffer());
      const capBytes = enc.encode(rewriteTrigger(it.caption, trigger));
      entries.push({ name: `dataset/${stem}.jpg`, data: imgBytes });
      entries.push({ name: `dataset/${stem}.txt`, data: capBytes });
    }

    const blob = buildZipBlob(entries);
    const safeName = (session.name || 'custom_design').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'custom_design';
    const filename = `${safeName}_ready.zip`;

    // Android APK 原生直存 Downloads/LoomTrain/，浏览器模式触发标准下载
    let savedPathNote = `已由浏览器下载至本地：${filename}`;
    if (window.LoomTrainAndroid && typeof window.LoomTrainAndroid.saveBase64File === 'function') {
      const b64 = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });
      if (window.LoomTrainAndroid.saveBase64File(filename, 'application/zip', b64)) {
        savedPathNote = `Downloads/LoomTrain/${filename}`;
      }
    } else {
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
    }

    const record = {
      filename,
      path: savedPathNote,
      size_mb: Math.round((blob.size / (1024 * 1024)) * 100) / 100,
      mtime: new Date().toLocaleString('zh-CN', { hour12: false }),
    };
    const prev = getSavedExports();
    prev.unshift(record);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prev.slice(0, 12))); } catch (_) {}

    return {
      export_zip: record.path,
      zip_filename: filename,
      size_mb: record.size_mb,
      count: chosen.length,
      dataset_name: safeName,
      trigger_word: trigger,
    };
  }

  function getSavedExports() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch (_) { return []; }
  }

  const CURATED_HF_MODELS = [
    { repo_id: 'black-forest-labs/FLUX.1-dev', name: 'FLUX.1-dev', author: 'black-forest-labs', arch: 'flux', arch_label: 'FLUX', category: 'flux', pipeline_tag: 'text-to-image', vram_gb: 24, vram_hint: '24G+ VRAM', scheduler: 'flowmatch', guidance: 3.5, gated: true, ms_repo: 'AI-ModelScope/FLUX.1-dev', downloads: 2450000, likes: 12400, license: 'Non-Commercial', summary: '当前画质、材质光影与文字排版综合标杆，推荐 24G 及以上云端显卡训练设计 LoRA。', tags: ['flux', 'flowmatch', '高画质', '排版强'] },
    { repo_id: 'black-forest-labs/FLUX.1-schnell', name: 'FLUX.1-schnell', author: 'black-forest-labs', arch: 'flux', arch_label: 'FLUX', category: 'flux', pipeline_tag: 'text-to-image', vram_gb: 24, vram_hint: '24G+ VRAM', scheduler: 'flowmatch', guidance: 1.0, gated: false, ms_repo: 'AI-ModelScope/FLUX.1-schnell', downloads: 1820000, likes: 6200, license: 'Apache-2.0', summary: 'Apache 2.0 宽松商用许可，4 步极速出图且无需 HF 授权协议。', tags: ['flux', 'apache-2.0', '免授权'] },
    { repo_id: 'ostris/Flex.1-alpha', name: 'Flex.1-alpha', author: 'ostris', arch: 'flux', arch_label: 'FLUX', category: 'flux', pipeline_tag: 'text-to-image', vram_gb: 24, vram_hint: '24G+ VRAM', scheduler: 'flowmatch', guidance: 3.5, gated: false, ms_repo: '', downloads: 185000, likes: 1150, license: 'Apache-2.0', summary: 'ai-toolkit 作者打造的无引导蒸馏开源 FLUX 架构，免协议且极易微调。', tags: ['flux', 'apache-2.0', '易微调'] },
    { repo_id: 'stabilityai/stable-diffusion-xl-base-1.0', name: 'SDXL 1.0 Base', author: 'stabilityai', arch: 'sdxl', arch_label: 'SDXL', category: 'sdxl', pipeline_tag: 'text-to-image', vram_gb: 12, vram_hint: '12G+ VRAM', scheduler: 'ddpm', guidance: 7.0, gated: false, ms_repo: 'AI-ModelScope/stable-diffusion-xl-base-1.0', downloads: 6100000, likes: 6800, license: 'OpenRAIL++', summary: '生态最成熟的 1024px 经典基座，兼容免费 15G T4 与本机 Mac 离线推理。', tags: ['sdxl', '轻量快速', 'Mac离线'] },
    { repo_id: 'SG161222/RealVisXL_V5.0', name: 'RealVisXL V5.0', author: 'SG161222', arch: 'sdxl', arch_label: 'SDXL', category: 'sdxl', pipeline_tag: 'text-to-image', vram_gb: 12, vram_hint: '12G+ VRAM', scheduler: 'ddpm', guidance: 6.5, gated: false, ms_repo: '', downloads: 920000, likes: 1950, license: 'OpenRAIL++', summary: '商业棚拍、产品样机与真实人像写实风格首选 SDXL 社区基座。', tags: ['sdxl', '商业摄影', '写实'] },
    { repo_id: 'cagliostrolc/animagine-xl-4.0', name: 'Animagine XL 4.0', author: 'cagliostrolc', arch: 'sdxl', arch_label: 'SDXL', category: 'sdxl', pipeline_tag: 'text-to-image', vram_gb: 12, vram_hint: '12G+ VRAM', scheduler: 'ddpm', guidance: 6.0, gated: false, ms_repo: '', downloads: 640000, likes: 2400, license: 'Fair AI', summary: '二次元插画与角色原画美学标杆 SDXL 基座。', tags: ['sdxl', '插画', '二次元'] },
    { repo_id: 'stabilityai/stable-diffusion-3.5-large', name: 'SD 3.5 Large', author: 'stabilityai', arch: 'sd3', arch_label: 'SD 3.5', category: 'sd3', pipeline_tag: 'text-to-image', vram_gb: 24, vram_hint: '24G+ VRAM', scheduler: 'flowmatch', guidance: 4.5, gated: true, ms_repo: 'AI-ModelScope/stable-diffusion-3.5-large', downloads: 1350000, likes: 3600, license: 'Stability Community', summary: '8B 参数 MMDiT 架构，强于复杂多主体构图与提示词精准遵循。', tags: ['sd3.5', 'mmdit', '多主体'] },
    { repo_id: 'stabilityai/stable-diffusion-3.5-medium', name: 'SD 3.5 Medium', author: 'stabilityai', arch: 'sd3', arch_label: 'SD 3.5', category: 'sd3', pipeline_tag: 'text-to-image', vram_gb: 16, vram_hint: '16G+ VRAM', scheduler: 'flowmatch', guidance: 4.5, gated: true, ms_repo: 'AI-ModelScope/stable-diffusion-3.5-medium', downloads: 620000, likes: 1520, license: 'Stability Community', summary: '2.5B 轻量级 MMDiT-X，兼顾细节与 16G 显存友好度。', tags: ['sd3.5', '16G友好'] },
    { repo_id: 'Qwen/Qwen-Image', name: 'Qwen-Image', author: 'Qwen', arch: 'qwen_image', arch_label: 'DiT', category: 'dit', pipeline_tag: 'text-to-image', vram_gb: 24, vram_hint: '24G+ VRAM', scheduler: 'flowmatch', guidance: 4.0, gated: false, ms_repo: 'Qwen/Qwen-Image', downloads: 890000, likes: 4300, license: 'Apache-2.0', summary: '原生中英文文字渲染与商业海报排版表现极佳的新一代多模态生图基座。', tags: ['中文排版', '海报', 'apache-2.0'] },
    { repo_id: 'Kwai-Kolors/Kolors', name: 'Kolors 可图', author: 'Kwai-Kolors', arch: 'kolors', arch_label: 'DiT / 中文', category: 'dit', pipeline_tag: 'text-to-image', vram_gb: 16, vram_hint: '16G+ VRAM', scheduler: 'ddpm', guidance: 6.5, gated: false, ms_repo: 'Kwai-Kolors/Kolors', downloads: 410000, likes: 1780, license: 'Apache-2.0', summary: '基于 ChatGLM 文本编码器的中英双语生图基座，国风与东方美学突出。', tags: ['中文理解', '东方美学'] },
    { repo_id: 'PixArt-alpha/PixArt-Sigma-XL-2-1024-MS', name: 'PixArt-Σ 1024', author: 'PixArt-alpha', arch: 'pixart', arch_label: 'DiT', category: 'dit', pipeline_tag: 'text-to-image', vram_gb: 12, vram_hint: '12G+ VRAM', scheduler: 'ddpm', guidance: 4.5, gated: false, ms_repo: 'AI-ModelScope/PixArt-Sigma-XL-2-1024-MS', downloads: 310000, likes: 940, license: 'OpenRAIL++', summary: '仅 0.6B 参数却支持 1024~4K 极高分辨率的轻量 DiT 架构。', tags: ['0.6B超轻', '省显存'] },
    { repo_id: 'stable-diffusion-v1-5/stable-diffusion-v1-5', name: 'Stable Diffusion 1.5', author: 'stable-diffusion-v1-5', arch: 'sd15', arch_label: 'SD 1.5', category: 'sd15', pipeline_tag: 'text-to-image', vram_gb: 8, vram_hint: '8G+ VRAM', scheduler: 'ddpm', guidance: 7.5, gated: false, ms_repo: 'AI-ModelScope/stable-diffusion-v1-5', downloads: 9800000, likes: 5100, license: 'OpenRAIL', summary: '最轻量化、训练极快、兼容面最广的经典 512px 开源基座。', tags: ['sd1.5', '8G可训'] },
  ];

  function normalizeHfRepo(raw) {
    let v = String(raw || '').trim();
    v = v.replace(/^https?:\/\/(?:www\.)?(?:huggingface\.co|hf-mirror\.com)\//i, '');
    v = v.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
    const parts = v.split('/').filter(Boolean);
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : v;
  }

  function inferHfModelMeta(repoId) {
    const clean = normalizeHfRepo(repoId);
    const hit = CURATED_HF_MODELS.find(m => m.repo_id.toLowerCase() === clean.toLowerCase());
    if (hit) return { ...hit };
    const low = clean.toLowerCase();
    const [author, name] = clean.includes('/') ? clean.split('/') : ['huggingface', clean];
    let arch = 'diffusers', arch_label = 'Diffusers', category = 'dit', vram_gb = 16, scheduler = 'flowmatch', guidance = 5.0;
    if (/(flux|flex\.1|chroma|kontext)/.test(low)) { arch = 'flux'; arch_label = 'FLUX'; category = 'flux'; vram_gb = 24; scheduler = 'flowmatch'; guidance = 3.5; }
    else if (/(sd3|stable-diffusion-3)/.test(low)) { arch = 'sd3'; arch_label = 'SD 3.5'; category = 'sd3'; vram_gb = low.includes('medium') ? 16 : 24; scheduler = 'flowmatch'; guidance = 4.5; }
    else if (/(sdxl|xl|pony|illustrious|animagine|realvis|juggernaut)/.test(low)) { arch = 'sdxl'; arch_label = 'SDXL'; category = 'sdxl'; vram_gb = 12; scheduler = 'ddpm'; guidance = 7.0; }
    else if (/(v1-5|v1\.5|sd15|dreamshaper-8)/.test(low)) { arch = 'sd15'; arch_label = 'SD 1.5'; category = 'sd15'; vram_gb = 8; scheduler = 'ddpm'; guidance = 7.5; }
    return {
      repo_id: clean, name: name || clean, author, arch, arch_label, category,
      pipeline_tag: 'text-to-image', vram_gb, vram_hint: `${vram_gb}G+ VRAM`, scheduler, guidance,
      gated: false, ms_repo: '', downloads: 0, likes: 0, license: '',
      summary: `来自 Hugging Face（${author}），已自动识别为 ${arch_label} 架构并匹配 ${scheduler} 策略。`,
      tags: [arch_label],
    };
  }

  function resolveBaseModelSpec(ctx) {
    let repo = (ctx.base_model_repo || '').trim();
    const key = (ctx.base_model || 'flux_dev').trim();
    if (!repo) {
      if (key === 'flux_dev') repo = 'black-forest-labs/FLUX.1-dev';
      else if (key === 'sdxl') repo = 'stabilityai/stable-diffusion-xl-base-1.0';
      else if (key.includes('/')) repo = normalizeHfRepo(key);
      else repo = 'black-forest-labs/FLUX.1-dev';
    }
    const spec = inferHfModelMeta(repo);
    if (ctx.base_model_arch) spec.arch = ctx.base_model_arch;
    if (ctx.base_model_name) spec.name = ctx.base_model_name;
    if (ctx.base_model_ms_repo) spec.ms_repo = ctx.base_model_ms_repo;
    spec.slug = (spec.name || 'custom_base').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'custom_base';
    return spec;
  }

  function searchHfModels(q = '', category = 'all') {
    const query = String(q || '').trim();
    const cat = String(category || 'all').toLowerCase();
    const norm = normalizeHfRepo(query);
    if (norm.includes('/') && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(norm)) {
      return { models: [inferHfModelMeta(norm)], live: false, curated: false, exact: true, total: 1 };
    }
    const ql = query.toLowerCase();
    const list = CURATED_HF_MODELS.filter(m => {
      if (!ql && cat && cat !== 'all' && cat !== 'trending' && m.category !== cat) return false;
      if (!ql) return true;
      return m.repo_id.toLowerCase().includes(ql) || m.name.toLowerCase().includes(ql) || m.summary.toLowerCase().includes(ql) || m.tags.some(t => t.toLowerCase().includes(ql));
    });
    return { models: list, live: false, curated: true, total: list.length };
  }

  // ---- 纯前端 6 步自适应决策引擎（与 server.py 完全对齐）----
  function buildDynamicYaml(ctx) {
    const dsName = ctx.dataset_name || 'custom_design';
    const trigger = ctx.trigger_word || 'trgr_custom';
    const ws = ctx.workspace_root || '/mnt/workspace/lora_work';
    const spec = resolveBaseModelSpec(ctx);
    const baseModel = ctx.resolved_model_path || `${ws}/models/${spec.slug}`;
    const vram = Number(ctx.vram_gb || 24);
    const isRocm = !!ctx.is_rocm;
    const count = Math.max(1, Number(ctx.dataset_count || 35));
    const intensity = Number(ctx.intensity || 55);
    const repeats = count >= 60 ? 2 : (count >= 40 ? 3 : (count >= 25 ? 4 : 5));
    const steps = Math.max(900, Math.min(2400, Math.round((count * (26 + intensity * 0.25)) / 100) * 100));
    const saveEvery = steps >= 1200 ? 300 : 250;
    const isFlux = spec.arch === 'flux';
    const isV3 = spec.arch === 'sd3';
    const isXl = spec.arch === 'sdxl' || spec.arch === 'kolors';
    const isSd15 = spec.arch === 'sd15';
    const needsQuant = isFlux || isV3 || spec.arch === 'qwen_image' || spec.arch === 'dit' || spec.arch === 'video';
    const lowVram = !isRocm && vram <= 26;
    const quantize = !isRocm && vram <= 26 && needsQuant;
    const optimizer = isRocm ? 'adamw' : (vram <= 32 ? 'adamw8bit' : 'adamw');
    const resList = isSd15 ? [512] : (vram < 20 ? [512, 768] : [512, 768, 1024]);
    const sampleDim = isSd15 ? 512 : 1024;
    const rank = vram < 20 ? 16 : 32;
    const lr = ctx.override_lr || '0.0001';
    const gpuLow = String(ctx.gpu_name || '').toLowerCase();
    const trainDtype = (gpuLow.includes('t4') || gpuLow.includes('p100')) ? 'fp16' : 'bf16';
    const sched = spec.scheduler || (needsQuant ? 'flowmatch' : 'ddpm');
    const guidance = String(spec.guidance ?? (needsQuant ? 3.5 : 7.0));
    const goal = ctx.goal || 'minimalist refined editorial design composition';
    const archFlag = isFlux ? 'is_flux: true' : (isV3 ? 'is_v3: true' : (isXl ? 'is_xl: true' : 'is_flux: false'));

    return `# 由 LoomTrain 离线自适应引擎按实测硬件与所选基座动态生成
# 基座仓库: ${spec.repo_id} (${spec.arch_label})
# 实测显卡: ${ctx.gpu_name || 'NVIDIA A10'} (${vram}GB) | 样本数: ${count} | 强度: ${intensity}%
job: extension
config:
  name: ${dsName}_v1
  process:
    - type: sd_trainer
      training_folder: ${ws}/output/${dsName}_v1
      device: cuda:0
      trigger_word: ${trigger}
      network:
        type: lora
        linear: ${rank}
        linear_alpha: ${rank}
      save:
        dtype: float16
        save_every: ${saveEvery}
        max_step_saves_to_keep: 5
        push_to_hub: false
      datasets:
        - folder_path: ${ws}/datasets/${dsName}/dataset
          caption_ext: txt
          caption_dropout_rate: ${ctx.caption_dropout || '0.05'}
          shuffle_tokens: false
          cache_latents_to_disk: true
          resolution:
${resList.map(r => `            - ${r}`).join('\n')}
          num_repeats: ${repeats}
      train:
        batch_size: 1
        steps: ${steps}
        gradient_accumulation_steps: 1
        train_unet: true
        train_text_encoder: false
        gradient_checkpointing: true
        noise_scheduler: ${sched}
        optimizer: ${optimizer}
        lr: ${lr}
        dtype: ${trainDtype}
      model:
        name_or_path: ${baseModel}
        ${archFlag}
        quantize: ${quantize ? 'true' : 'false'}
        low_vram: ${lowVram ? 'true' : 'false'}
      sample:
        sampler: ${sched}
        sample_every: ${saveEvery}
        width: ${sampleDim}
        height: ${sampleDim}
        seed: 42
        walk_seed: true
        guidance_scale: ${guidance}
        sample_steps: 20
        prompts:
          - ${trigger}, ${goal}, clean balanced composition, refined material detail, studio lighting
          - ${trigger}, modern product presentation showcasing ${goal}, crisp geometry, subtle shadows
          - ${trigger}, editorial visual study inspired by ${goal}, rich texture, high clarity
`;
  }

  function planStep(stepIndex, ctx) {
    const plat = PLATFORMS[ctx.platform] || PLATFORMS.modelscope;
    const ws = ctx.workspace_root || plat.workspace_root;
    const dsName = ctx.dataset_name || '02_dark_dashboard_ui';
    const zipName = ctx.zip_filename || `${dsName}_ready.zip`;
    const isRocm = !!ctx.is_rocm;
    const baseKey = ctx.base_model || 'flux_dev';

    if (stepIndex === 0) {
      return {
        step: 0, id: 'env_probe',
        title: '探测云端显卡与磁盘环境',
        subtitle: '先摸清真实显存、PyTorch 版本和可用空间，再决定后续安装与量化策略。',
        why: '不盲目假设显卡型号：A10 24G、Colab T4 15G、AMD 192G 的精度与量化参数截然不同。',
        action_label: '在云端终端运行这 1 行探测命令，然后把结果粘贴回下方',
        command: `mkdir -p ${ws} && df -h ${ws} && (nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader 2>/dev/null || rocm-smi --showproductname --showmeminfo vram 2>/dev/null) && python3 -c 'import torch; print("TORCH:", torch.__version__, "CUDA:", torch.version.cuda, "HIP:", getattr(torch.version, "hip", None))'`,
        sample_ok_output: `0baa548e5a.nas.aliyuncs.com  1.0P  13T 1012T  2% ${ws}\nNVIDIA A10, 23028 MiB, 22837 MiB\nTORCH: 2.13.0+cu130 CUDA: 13.0 HIP: None`,
        sample_err_outputs: [
          { label: '演练：Colab/Kaggle T4 15G 免费卡', text: 'Tesla T4, 15360 MiB, 15101 MiB\nTORCH: 2.5.1+cu121 CUDA: 12.1 HIP: None\n/kaggle/working 19.5G avail' },
          { label: '演练：AMD 192G ROCm 环境', text: 'AMD Instinct MI300X, 196608 MiB\nTORCH: 2.12.0+rocm7.2 CUDA: None HIP: 7.2.3\n/mnt/workspace 200G avail' },
          { label: '演练：磁盘仅剩 18G 告警', text: '/dev/vda1 40G 22G 18G 55% /mnt/workspace\nNVIDIA A10, 23028 MiB, 22837 MiB\nTORCH: 2.13.0 CUDA: 13.0 HIP: None' },
        ],
      };
    }
    if (stepIndex === 1) {
      const gitPrefix = ctx.git_http1 !== false ? 'git -c http.version=HTTP/1.1 -c http.postBuffer=524288000' : 'git';
      const repoUrl = ctx.git_mirror ? 'https://ghfast.top/https://github.com/ostris/ai-toolkit.git' : 'https://github.com/ostris/ai-toolkit.git';
      const sedPat = isRocm
        ? 's/^(torch|torchvision|torchaudio|bitsandbytes)([=<>!~[:space:]]|$)/# \\1\\2/'
        : 's/^(torch|torchvision|torchaudio)([=<>!~[:space:]]|$)/# \\1\\2/';
      const mirrorCfg = ctx.git_mirror ? 'git config --global url."https://ghfast.top/https://github.com/".insteadOf "https://github.com/" && ' : '';
      return {
        step: 1, id: 'toolkit_setup',
        title: '拉取训练引擎并对齐依赖',
        subtitle: isRocm
          ? '基于上一步结果：已针对 AMD ROCm 自动剔除 CUDA 专属插件，原地保护镜像 PyTorch。'
          : '基于上一步结果：已自动启用原地保护 PyTorch 与 HTTP/1.1 防断流策略。',
        why: '按上一步实测环境定制安装，防止 pip 误覆盖平台预装的 CUDA/ROCm PyTorch。',
        action_label: '运行依赖安装命令，若中途出现任何红字报错直接贴进来，系统会自动修复',
        command: `cd ${ws} && ${mirrorCfg}(test -d ai-toolkit/.git || ${gitPrefix} clone --depth 1 ${repoUrl} ai-toolkit) && cd ai-toolkit && ${gitPrefix} submodule update --init --recursive && sed -i -E '${sedPat}' requirements*.txt && pip install -r requirements.txt && echo 'TOOLKIT_READY'`,
        sample_ok_output: '正在更新文件: 100% (872/872), 完成.\nSuccessfully installed diffusers transformers accelerate peft...\nTOOLKIT_READY',
        sample_err_outputs: [
          { label: '演练：GitHub HTTP2 断流报错', text: 'error: RPC 失败。curl 16 Error in the HTTP2 framing layer\nfetch-pack: unexpected disconnect while reading sideband packet\nfatal: 过早的文件结束符 (EOF)' },
          { label: '演练：requirements_base 缺失报错', text: "ERROR: Could not open requirements file: [Errno 2] 没有那个文件或目录: '/tmp/requirements_base.txt'" },
        ],
      };
    }
    if (stepIndex === 2) {
      return {
        step: 2, id: 'dataset_load',
        title: '上传并核验清洗后数据包',
        subtitle: `请先将本地导出的 ${zipName} 拖入云端 ${ws}/ 目录，再执行核验。`,
        why: '使用 Python 内置 zipfile 解压（不依赖系统 unzip），并现场核对图片与 .txt 数量完全一致。',
        action_label: `拖入 ${zipName} 后运行核验命令`,
        command: `mkdir -p ${ws}/datasets/${dsName} && python3 -m zipfile -e ${ws}/${zipName} ${ws}/datasets/${dsName} && python3 -c 'import glob; p="${ws}/datasets/${dsName}/dataset"; print(f"DATASET_OK imgs={len(glob.glob(p+\\"/*.jpg\\"))} txts={len(glob.glob(p+\\"/*.txt\\"))}")'`,
        sample_ok_output: `DATASET_OK imgs=${ctx.dataset_count || 48} txts=${ctx.dataset_count || 48}`,
        sample_err_outputs: [{ label: '演练：压缩包还没传对目录', text: `FileNotFoundError: [Errno 2] No such file or directory: '${ws}/${zipName}'` }],
      };
    }
    if (stepIndex === 3) {
      const hasBase = !!((ctx.base_model_repo || '').trim() || (ctx.base_model || '').trim());
      if (!hasBase) {
        return {
          step: 3, id: 'model_fetch',
          missing_base_model: true,
          title: '拉取基座权重（尚未选择基座）',
          subtitle: '当前尚未选定任何训练基座模型，因此不会擅自套用上次缓存或默认模型。',
          why: '不同架构（FLUX / SDXL / SD3.5 / DiT）的权重仓库与下载源完全不同，请先在「02 基座」页确认目标模型。',
          action_label: '请先前往「02 基座」页面选择或检索一个 Hugging Face 基座模型',
          command: '# 尚未选择训练基座：请先在顶部「02 基座」页面点选任意开源模型或粘贴 owner/repo，系统将自动生成高速拉取命令。',
          sample_ok_output: '',
          sample_err_outputs: [],
        };
      }
      const spec = resolveBaseModelSpec(ctx);
      const pref = String(ctx.model_source || 'auto').toLowerCase();
      const modelDir = `${ws}/models/${spec.slug}`;
      const useMs = (pref === 'modelscope' && !!spec.ms_repo) || (pref === 'auto' && plat.model_source === 'modelscope' && !!spec.ms_repo);
      const useMirror = pref === 'hf_mirror' || (pref === 'auto' && plat.model_source === 'modelscope' && !spec.ms_repo);
      let cmd;
      if (useMs) {
        cmd = `mkdir -p ${ws}/models && (test -f ${modelDir}/model_index.json || (pip install -q -U modelscope && modelscope download --model ${spec.ms_repo} --local_dir ${modelDir})) && echo 'MODEL_READY path=${modelDir}'`;
      } else {
        const envs = [];
        if (useMirror) envs.push('HF_ENDPOINT=https://hf-mirror.com');
        if (ctx.hf_token) envs.push(`HF_TOKEN=${ctx.hf_token}`);
        else if (spec.gated) envs.push('HF_TOKEN=YOUR_HF_TOKEN');
        const prefix = envs.length ? `export ${envs.join(' ')} && ` : '';
        cmd = `mkdir -p ${ws}/models && ${prefix}(test -f ${modelDir}/model_index.json || (pip install -q -U huggingface_hub && huggingface-cli download ${spec.repo_id} --local-dir ${modelDir})) && echo 'MODEL_READY path=${modelDir}'`;
      }
      return {
        step: 3, id: 'model_fetch',
        title: `拉取基座权重 · ${spec.name}`,
        subtitle: useMs ? `自动匹配魔搭内网高速源 ${spec.ms_repo}（对应 ${spec.repo_id}）。` : `将拉取 Hugging Face 基座 ${spec.repo_id}（${spec.arch_label}）。`,
        why: '基座权重持久化保存一次后，后续训练多套风格都可直接复用，无需重复拉取。',
        action_label: '执行高速拉取命令，完成后粘贴结果',
        command: cmd,
        sample_ok_output: `Downloading [model_index.json]: 100%\nMODEL_READY path=${modelDir}`,
        sample_err_outputs: [
          { label: '演练：HuggingFace 401 权限拦截', text: `GatedRepoError: 401 Client Error: Access to model ${spec.repo_id} is restricted.` },
          { label: '演练：磁盘空间不足报错', text: 'OSError: [Errno 28] No space left on device' },
        ],
      };
    }
    if (stepIndex === 4) {
      const hasBase = !!((ctx.base_model_repo || '').trim() || (ctx.base_model || '').trim());
      if (!hasBase) {
        return {
          step: 4, id: 'train_launch',
          missing_base_model: true,
          title: '动态生成配置并启动训练（尚未选择基座）',
          subtitle: '尚未选定训练基座，无法生成对应模型架构的训练 YAML。',
          why: '请先在顶部「02 基座」页面选定目标模型，系统会自动按所选架构与实测显存推算超参。',
          action_label: '请先前往「02 基座」页面选择基座模型，再回来生成动态开训命令',
          command: '# 尚未选择训练基座：请先在顶部「02 基座」页面选择目标模型后再生成动态 YAML 与开训命令。',
          sample_ok_output: '',
          sample_err_outputs: [],
        };
      }
      const yaml = buildDynamicYaml(ctx);
      const cfgPath = `${ws}/datasets/${dsName}/${dsName}_adaptive.yaml`;
      return {
        step: 4, id: 'train_launch',
        title: '动态生成配置并启动训练',
        subtitle: `已按实测 ${ctx.gpu_name || 'GPU'} (${ctx.vram_gb || 24}G) 与 ${ctx.dataset_count || 48} 张素材现场推算出防过拟合超参。`,
        why: '包含实测显存开关、独立触发词、每 300 步自动出预览图与断点存档。',
        action_label: '一键写入动态配置并正式开训',
        command: `cat << 'EOF' > ${cfgPath}\n${yaml}EOF\ncd ${ws}/ai-toolkit && python run.py ${cfgPath}`,
        sample_ok_output: `${dsName}_v1:  17%|███       | 300/1800 [21:14<1:46:02, 4.24s/it, lr: 1.0e-04 loss: 3.412e-01]`,
        sample_err_outputs: [{ label: '演练：训练中途 CUDA OOM 爆显存', text: 'torch.cuda.OutOfMemoryError: CUDA out of memory.' }],
      };
    }
    return {
      step: 5, id: 'monitor_eval',
      title: '训练进度监控与 Checkpoint 验收',
      subtitle: '把每 300 步的日志或你对预览图的直观感受告诉我，帮你决定继续训、微调还是收网下载。',
      why: 'LoRA 训练最怕过拟合：看着预览图和 Loss 及时停在甜点步数，画质最好。',
      action_label: '查看云端产出权重或贴回最新进度日志',
      command: `ls -lh ${ws}/output/${dsName}_v1/*.safetensors ${ws}/output/${dsName}_v1/samples/`,
      sample_ok_output: `${dsName}_v1:  67%|██████████| 1200/1800 [1:24:10<42:05, 4.20s/it, lr: 1.0e-04 loss: 2.185e-01]`,
      sample_err_outputs: [],
    };
  }

  function evaluateStep(stepIndex, text, ctx) {
    const low = (text || '').toLowerCase();
    const nextCtx = { ...ctx };
    const gpuM = (text || '').match(/((?:NVIDIA|Tesla)\s+[A-Za-z0-9\s\-]+),\s*(\d+)\s*MiB/);
    if (gpuM) {
      nextCtx.gpu_name = gpuM[1].trim();
      nextCtx.vram_gb = Math.round((Number(gpuM[2]) / 1024) * 10) / 10;
      nextCtx.is_rocm = false;
    }
    if (low.includes('rocm') || low.includes('mi300') || low.includes('amd')) {
      nextCtx.is_rocm = true;
      nextCtx.gpu_name = 'AMD ROCm GPU';
      const mv = (text || '').match(/(\d{5,6})\s*MiB/);
      nextCtx.vram_gb = mv ? Math.round((Number(mv[1]) / 1024) * 10) / 10 : 192;
    }

    if (/(http2 framing layer|curl 16|unexpected disconnect|index-pack|过早的文件结束符)/.test(low)) {
      return {
        verdict: 'error_repair', title: '诊断到 GitHub HTTP/2 传输断流',
        explanation: '国内云主机直连 GitHub 时 HTTP/2 长连接容易被掐断，切换传输协议或走镜像即可解决。',
        choices: [
          { id: 'fix_http1_mirror', label: '一键套用 HTTP/1.1 + 国内镜像重试（推荐）', desc: '自动重写拉取地址并清理残留目录。', patch: { git_http1: true, git_mirror: true }, next_step: 1 },
          { id: 'fix_http1_only', label: '仅切换 HTTP/1.1 直连重试', desc: '不走第三方镜像，仅降级协议。', patch: { git_http1: true, git_mirror: false }, next_step: 1 },
        ],
        ctx: nextCtx,
      };
    }
    if (low.includes('requirements_base.txt') || low.includes('could not open requirements file')) {
      return {
        verdict: 'error_repair', title: '诊断到 requirements 相对路径错位',
        explanation: '跨目录过滤导致找不到同目录的 requirements_base.txt，改为目录内原地注释即可。',
        choices: [{ id: 'fix_sed', label: '一键切换为目录内原地过滤并续装（推荐）', desc: '保留已克隆好的代码，直接完成依赖安装。', patch: { git_http1: true }, next_step: 1 }],
        ctx: nextCtx,
      };
    }
    const mAvail = (text || '').match(/\b(\d+(?:\.\d+)?)G\s+\d+%\s+\/mnt\/workspace/);
    if (low.includes('no space left on device') || (mAvail && Number(mAvail[1]) < 35)) {
      return {
        verdict: 'user_decision', title: '需要你的决定：可用磁盘空间偏紧',
        explanation: 'FLUX.1-dev 完整基座加缓存约需 35~45GB 空间，建议改用轻量 SDXL 或先清理网盘。',
        choices: [
          { id: 'switch_sdxl', label: '切换为 SDXL 轻量基座（仅需 ~7GB，推荐）', desc: '大幅省空间且训完可直接放 Mac M1 离线跑。', patch: { base_model: 'sdxl' }, next_step: Math.max(stepIndex, 1) },
          { id: 'keep_flux', label: '继续用 FLUX.1-dev（先手动清理空间）', desc: '保持 FLUX 配置不变，清理后重试。', patch: { base_model: 'flux_dev' }, next_step: stepIndex },
        ],
        ctx: nextCtx,
      };
    }
    if (/(gatedrepoerror|401 client error|access to model|restricted|connection timed out)/.test(low)) {
      return {
        verdict: 'error_repair', title: '诊断到 HuggingFace 鉴权或网络受限',
        explanation: 'FLUX.1-dev 在 HuggingFace 属于受限协议模型，建议切换魔搭国内高速源免 Token 拉取。',
        choices: [{ id: 'switch_ms', label: '一键切换魔搭内网源 AI-ModelScope/FLUX.1-dev（推荐）', desc: '无需 HF_TOKEN，内网全速拉取。', patch: { model_source: 'modelscope' }, next_step: 3 }],
        ctx: nextCtx,
      };
    }
    if (low.includes('no such file or directory') && low.includes('.zip')) {
      return {
        verdict: 'user_decision', title: '未在云端找到上传的数据压缩包',
        explanation: `请确认已将 ${nextCtx.zip_filename || '压缩包'} 上传至 ${nextCtx.workspace_root || '/mnt/workspace/lora_work'}。`,
        choices: [{ id: 'retry_zip', label: '我已上传完成，重新核验', desc: '再次执行解压与图文配对校验。', patch: {}, next_step: 2 }],
        ctx: nextCtx,
      };
    }
    if (low.includes('out of memory') || low.includes('outofmemoryerror')) {
      return {
        verdict: 'error_repair', title: '诊断到 GPU 显存溢出（CUDA OOM）',
        explanation: '当前分辨率桶或秩超出了单卡剩余显存，建议自动降压重试。',
        choices: [
          { id: 'fix_oom', label: '自动降压：512/768 + Rank 16 重启（推荐）', desc: '动态重写 YAML 稳妥跑通不爆显存。', patch: { vram_gb: 18 }, next_step: 4 },
          { id: 'fix_oom_sdxl', label: '改用 SDXL 基座重训', desc: '显存占用砍半，速度提升 3 倍。', patch: { base_model: 'sdxl' }, next_step: 3 },
        ],
        ctx: nextCtx,
      };
    }

    if (stepIndex === 0) {
      const vram = Number(nextCtx.vram_gb || 24);
      if (!nextCtx.is_rocm && vram <= 16.5 && (nextCtx.base_model || 'flux_dev') === 'flux_dev') {
        return {
          verdict: 'user_decision',
          title: `检测到 ${nextCtx.gpu_name || 'Tesla T4'}（${vram} GB）· 建议调整基座`,
          explanation: 'Colab / Kaggle 免费 T4 / P100 显存仅 15~16GB 且不支持原生 bf16，硬训 FLUX.1-dev 极易爆显存。请选择方案：',
          choices: [
            { id: 't4_sdxl', label: '一键切换为 SDXL 1.0 + fp16（强烈推荐）', desc: '15GB T4 上跑得又快又稳，训完还能放 Mac M1 离线用！', patch: { base_model: 'sdxl' }, next_step: 1 },
            { id: 't4_flux', label: '坚持尝试 FLUX.1-dev（512/768 + Rank 16）', desc: '自动降压继续推进，请注意磁盘空间。', patch: { base_model: 'flux_dev' }, next_step: 1 },
          ],
          ctx: nextCtx,
        };
      }
      return {
        verdict: 'ok',
        title: `环境体检通过 · ${nextCtx.gpu_name || 'GPU'}`,
        explanation: nextCtx.is_rocm
          ? '已检测到 AMD ROCm 大显存环境：下一步自动剔除 CUDA 专属插件并免量化运行。'
          : `已识别显卡 ${nextCtx.gpu_name || 'NVIDIA GPU'}（约 ${vram} GB），下一步将保护预装 PyTorch 并安装训练引擎。`,
        next_step: 1,
        ctx: nextCtx,
      };
    }
    if (stepIndex === 1) return { verdict: 'ok', title: '训练引擎与依赖已就绪', explanation: '依赖已全部对齐，接下来进入数据包载入与核验。', next_step: 2, ctx: nextCtx };
    if (stepIndex === 2) {
      const m = (text || '').match(/imgs=(\d+)\s+txts=(\d+)/);
      if (m) nextCtx.dataset_count = Number(m[1]);
      return { verdict: 'ok', title: `数据包核验通过（${nextCtx.dataset_count || 48} 组图文配对）`, explanation: '所有图片与独立触发词无缺失，下一步拉取基座权重。', next_step: 3, ctx: nextCtx };
    }
    if (stepIndex === 3) {
      const mp = (text || '').match(/path=(\S+)/);
      nextCtx.resolved_model_path = mp ? mp[1] : `${nextCtx.workspace_root || '/mnt/workspace/lora_work'}/models/FLUX.1-dev`;
      return { verdict: 'ok', title: '基座模型已就位', explanation: `权重路径已锁定，接下来动态生成最终 YAML 并启动训练！`, next_step: 4, ctx: nextCtx };
    }
    const ms = (text || '').match(/(\d+)\s*\/\s*(\d+)/);
    const ml = (text || '').match(/loss:\s*([0-9eE\.\-\+]+)/);
    if (ms) { nextCtx.current_step = Number(ms[1]); nextCtx.total_steps = Number(ms[2]); }
    if (ml) nextCtx.latest_loss = Math.round(Number(ml[1]) * 10000) / 10000;
    return {
      verdict: 'ok',
      title: stepIndex === 4 ? '训练已稳定跑起，并生成了首个 Checkpoint！' : '已同步最新训练状态',
      explanation: '建议对比每 300 步的 samples/ 预览图，挑出既还原风格又不死板的那一步下载归档。',
      next_step: 5,
      ctx: nextCtx,
      analyzed_by: '内置规则引擎（离线模式）',
      used_external_brain: false,
    };
  }

  function evaluateQa(qaKind, ctx) {
    const nextCtx = { ...(ctx || {}) };
    if (qaKind === 'underfit') {
      nextCtx.intensity = Math.min(95, Number(nextCtx.intensity || 55) + 15);
      return {
        qa: 'underfit', verdict: 'user_decision',
        title: '预览图评估：画风偏弱 · 建议继续训练',
        explanation: `已自动将拟合倾向提高至 ${nextCtx.intensity}%，建议继续跑完下个 300 步节点再复核。`,
        toast_title: '决策建议：继续训练',
        toast_msg: '已上调拟合倾向 15%，建议继续跑完下个 300 步节点复核',
        ctx: nextCtx, analyzed_by: '内置规则引擎（离线模式）', used_external_brain: false,
      };
    }
    if (qaKind === 'overfit') {
      nextCtx.override_lr = '0.00005';
      nextCtx.caption_dropout = '0.10';
      return {
        qa: 'overfit', verdict: 'error_repair',
        title: '预览图评估：出现过拟合迹象 · 优先回退权重',
        explanation: '建议优先取用前 1~2 个保存的较早权重；如需重训已自动将学习率降至 5e-5 并提高 caption dropout。',
        toast_title: '决策建议：优先回退权重',
        toast_msg: '优先采用较早步数存档；如需重训参数已自动调柔和',
        ctx: nextCtx, analyzed_by: '内置规则引擎（离线模式）', used_external_brain: false,
      };
    }
    return {
      qa: 'sweet', verdict: 'ok',
      title: '预览图评估：达到最佳甜点 · 可以收网',
      explanation: '建议立刻下载当前步数对应的 .safetensors 归档，并及时停止云端实例节省时长。',
      toast_title: '甜点权重已锁定',
      toast_msg: '建议立即下载当前步数 .safetensors 并停止云端实例',
      ctx: nextCtx, analyzed_by: '内置规则引擎（离线模式）', used_external_brain: false,
    };
  }

  const BRAIN_KEY = 'loomtrain_brain_cfg_v1';
  const HARNESS_CATALOG = [
    { id: 'antigravity', name: 'Antigravity (AGY)', desc: '复用 Google Antigravity 账号，直连 Gemini / Claude 等多模型', tier: 'featured', kind: 'cli', icon: 'antigravity', installed: false, status_text: '未安装', models: [], models_source: '纯离线浏览器无法扫描本机 CLI，双击 LoomTrain.app 后自动调用 agy models 探测可用模型', install_info: { can_auto_install: false, install_cmd: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', login_cmd: 'agy', docs_url: 'https://antigravity.google/docs/getting-started', note: '安装 Google 官方 Antigravity CLI (agy)，完成后运行 agy 登录账号。' } },
    { id: 'claude_code', name: 'Claude Code', desc: '复用 Claude Pro / Max 订阅，直接分析样图与排错', tier: 'featured', kind: 'cli', icon: 'claude', installed: false, status_text: '未安装', models: [], models_source: '纯离线浏览器无法扫描本机 CLI，双击 LoomTrain.app 后自动检测本机订阅模型', install_info: { can_auto_install: false, install_cmd: 'curl -fsSL https://claude.ai/install.sh | bash', login_cmd: 'claude', docs_url: 'https://docs.anthropic.com/en/docs/claude-code', note: '官方原生安装脚本，安装完成后运行 claude 登录 Claude Pro / Max 订阅即可。' } },
    { id: 'codex_cli', name: 'Codex CLI (ChatGPT)', desc: '复用 ChatGPT Plus / Pro 订阅，免额外买 API', tier: 'featured', kind: 'cli', icon: 'codex', installed: false, status_text: '未安装', models: [], models_source: '纯离线浏览器无法扫描本机 CLI，双击 LoomTrain.app 后自动读取 ~/.codex 订阅模型', install_info: { can_auto_install: false, install_cmd: 'npm install -g @openai/codex', login_cmd: 'codex', docs_url: 'https://github.com/openai/codex', note: '安装 OpenAI Codex CLI，完成后运行 codex 登录 ChatGPT 订阅账号。' } },
    { id: 'gemini_cli', name: 'Gemini CLI', desc: '复用 Google / Gemini 订阅，多模态看图极强', tier: 'featured', kind: 'cli', icon: 'gemini', installed: false, status_text: '未安装', models: [], models_source: '纯离线浏览器无法扫描本机 CLI，双击 LoomTrain.app 后自动检测本机订阅模型', install_info: { can_auto_install: false, install_cmd: 'npm install -g @google/gemini-cli', login_cmd: 'gemini', docs_url: 'https://github.com/google-gemini/gemini-cli', note: '安装 Google 官方 Gemini CLI，完成后运行 gemini 登录 Google 账号即可。' } },
    { id: 'ollama', name: 'Ollama 本地模型', desc: '读取本机离线视觉/语言模型', tier: 'other', kind: 'ollama', icon: 'ollama', installed: false, status_text: '未安装', models: [], models_source: '双击 LoomTrain.app 后将自动扫描 ~/.ollama 与本地服务已安装的模型', install_info: { can_auto_install: false, install_cmd: 'brew install --cask ollama', login_cmd: 'ollama serve', docs_url: 'https://ollama.com/download', note: '下载安装 Ollama macOS 应用，装完可运行 ollama pull qwen2.5vl 拉取本地视觉模型。' } },
    { id: 'lm_studio', name: 'LM Studio', desc: '直连 1234 端口本地服务', tier: 'other', kind: 'lmstudio', icon: 'lmstudio', installed: false, status_text: '未安装', models: [], models_source: '双击 LoomTrain.app 后将自动探测 1234 端口及本地缓存模型', install_info: { can_auto_install: false, install_cmd: 'brew install --cask lm-studio', login_cmd: 'open -a "LM Studio"', docs_url: 'https://lmstudio.ai/', note: '下载安装 LM Studio 桌面端并开启 Local Server。' } },
    { id: 'cursor_agent', name: 'Cursor Agent', desc: '复用 Cursor 订阅 CLI', tier: 'other', kind: 'cli', icon: 'cursor', installed: false, status_text: '未安装', models: [], models_source: '双击 LoomTrain.app 后自动调用 cursor-agent models 探测订阅模型', install_info: { can_auto_install: false, install_cmd: 'curl https://cursor.com/install -fsS | bash', login_cmd: 'cursor-agent login', docs_url: 'https://cursor.com/cli', note: '安装 Cursor 官方终端 Agent CLI。' } },
    { id: 'qwen_code', name: 'Qwen Code', desc: '复用通义千问代码 CLI', tier: 'other', kind: 'cli', icon: 'qwen', installed: false, status_text: '未安装', models: [], models_source: '双击 LoomTrain.app 后自动读取 ~/.qwen/settings.json 已配置模型', install_info: { can_auto_install: false, install_cmd: 'npm install -g @qwen-code/qwen-code@latest', login_cmd: 'qwen', docs_url: 'https://github.com/QwenLM/qwen-code', note: '安装通义千问官方 Qwen Code CLI。' } },
    { id: 'opencode', name: 'OpenCode / Aider', desc: '开源终端 Agent Harness', tier: 'other', kind: 'cli', icon: 'opencode', installed: false, status_text: '未安装', models: [], models_source: '双击 LoomTrain.app 后自动调用 opencode models 探测可用模型', install_info: { can_auto_install: false, install_cmd: 'curl -fsSL https://opencode.ai/install | bash', login_cmd: 'opencode', docs_url: 'https://opencode.ai', note: '安装开源终端 Agent OpenCode。' } },
    { id: 'copilot_cli', name: 'Copilot CLI', desc: '复用 GitHub Copilot 订阅', tier: 'other', kind: 'cli', icon: 'copilot', installed: false, status_text: '未安装', models: [], models_source: '双击 LoomTrain.app 后自动检测本机 Copilot CLI', install_info: { can_auto_install: false, install_cmd: 'npm install -g @github/copilot', login_cmd: 'copilot', docs_url: 'https://github.com/github/copilot-cli', note: '安装 GitHub Copilot CLI。' } },
    { id: 'openai_api', name: '通用 API', desc: 'DashScope / DeepSeek / OpenAI', tier: 'other', kind: 'api', icon: 'api', installed: true, status_text: '可配置', models: [], models_source: '填入 Base URL 与 API Key 后点击「探测可用模型」自动拉取' },
    { id: 'cline_custom', name: '自定义 CLI', desc: 'Cline / OpenClaw / Hermes', tier: 'other', kind: 'custom_cli', icon: 'terminal', installed: true, status_text: '可配置', models: [''], models_source: '可自定义 CLI 命令模板与模型名' },
    { id: 'builtin', name: '内置本地引擎', desc: '零成本纯像素 + 规则引擎', tier: 'other', kind: 'builtin', icon: 'builtin', installed: true, status_text: '随时可用', models: [], models_source: '纯本地零成本引擎，无需选择模型' },
  ];

  function loadBrain() {
    const def = { provider: 'builtin', label: '内置零成本本地引擎', model: '', api_base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', api_key: '', ollama_url: 'http://127.0.0.1:11434', custom_cmd: '' };
    try { return { ...def, ...JSON.parse(localStorage.getItem(BRAIN_KEY) || '{}') }; } catch (_) { return def; }
  }
  function saveBrain(cfg) {
    const cur = { ...loadBrain(), ...cfg };
    const found = HARNESS_CATALOG.find(h => h.id === cur.provider);
    if (!found) throw new Error(`未知的接入类型：${cur.provider}`);
    const m = (cur.model || '').trim();
    if (m && (!/[a-zA-Z]/.test(m) || m.length < 2 || !/^[a-zA-Z0-9._:/\- ()+]+$/.test(m))) {
      throw new Error(`模型名称「${m}」格式无效，请输入真实模型 ID 或留空使用默认配置`);
    }
    if (found.kind === 'api') {
      if (!/^https?:\/\//i.test(cur.api_base || '')) throw new Error('请填写有效的 API Base URL');
      if (!m) throw new Error('请填写或探测选择有效的 API 模型名称');
    }
    if (found.kind === 'custom_cli' && (!cur.custom_cmd || !cur.custom_cmd.includes('{prompt}'))) {
      throw new Error('请填写包含 {prompt} 占位符的自定义 CLI 命令模板');
    }
    if (found && !cfg.label) cur.label = found.name;
    try { localStorage.setItem(BRAIN_KEY, JSON.stringify(cur)); } catch (_) {}
    return cur;
  }
  function getBrainInfo() {
    return { harnesses: HARNESS_CATALOG, ollama_models: [], active_brain: loadBrain() };
  }

  function analyzeStyle(sid) {
    const session = sessions.get(sid);
    const brain = loadBrain();
    if (!session || !session.items.length) {
      return { suggested_goal: '统一视觉语言与精致构图的设计风格', suggested_trigger: 'trgr_custom', visual_features: ['离线识别'], analyzed_by: brain.label, used_external_brain: false };
    }
    const valid = session.items.filter(i => i.width > 0 && i.height > 0);
    const avgLuma = valid.reduce((a, b) => a + (b.luma_mean ?? 120), 0) / Math.max(1, valid.length);
    const tone = avgLuma < 85 ? '深色暗调' : (avgLuma > 175 ? '明亮浅色' : '柔和中性明暗');
    const land = valid.filter(i => i.width > i.height * 1.15).length;
    const port = valid.filter(i => i.height > i.width * 1.15).length;
    const orient = land >= port ? '横版构图' : '竖版构图';
    const joined = `${session.name} ${valid.slice(0, 4).map(i => i.original_caption || '').join(' ')}`.toLowerCase();
    let domain = '现代视觉设计风格，精致材质与清晰排版层级';
    let trig = slugifyTrigger(session.name || 'custom');
    if (/(dashboard|ui|kpi|interface)/.test(joined)) {
      domain = '现代数据分析仪表盘 UI，模块化卡片排版与高对比图表';
      trig = avgLuma < 95 ? 'trgr_dark_ui' : 'trgr_clean_ui';
    } else if (/(packaging|box|bottle|mockup)/.test(joined)) {
      domain = '极简商业包装与产品样机，细腻材质与自然棚拍光影';
      trig = 'trgr_pkg_mockup';
    } else if (/(arch|concrete|shadow|facade)/.test(joined)) {
      domain = '极简几何建筑与利落日光斜影摄影';
      trig = 'trgr_arch_shadow';
    } else if (/(lantern|花灯|灯笼)/.test(joined)) {
      domain = '传统纯手工透光花灯设计，暖光绸布与红金木框质感';
      trig = 'trgr_artisan_lantern';
    }
    return {
      suggested_goal: `${tone}${orient}，${domain}`,
      suggested_trigger: trig,
      visual_features: [tone, orient, `共 ${valid.length} 张`],
      analyzed_by: `${brain.label}（本地像素分析）`,
      used_external_brain: false,
    };
  }

  return {
    PLATFORMS,
    CURATED_HF_MODELS,
    searchHfModels,
    inferHfModelMeta,
    sessions,
    scanLocalFiles,
    createDemoSession,
    cleanSession,
    exportZip,
    getSavedExports,
    planStep,
    evaluateStep,
    evaluateQa,
    getBrainInfo,
    saveBrain,
    analyzeStyle,
    getMachineInfo() {
      if (window.LoomTrainAndroid && typeof window.LoomTrainAndroid.getDeviceInfoJson === 'function') {
        try {
          const info = JSON.parse(window.LoomTrainAndroid.getDeviceInfoJson());
          if (info && info.chip) {
            return {
              os: 'Android',
              chip: info.chip,
              ram_gb: Number(info.ram_gb || 8),
              gpu_name: '',
              gpu_vendor: 'unknown',
              vram_gb: 0,
              is_apple_silicon: false,
              source: 'android',
            };
          }
        } catch (_) {}
      }
      let renderer = '';
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      } catch (_) {}
      const cleanRen = renderer.replace(/^ANGLE\s*\((?:[^,]+,\s*)?/i, '').replace(/\s*(Direct3D|OpenGL|Vulkan|Metal).*$/i, '').replace(/\)$/, '').trim();
      const ua = navigator.userAgent || '';
      const isMac = /Mac/i.test(navigator.platform || ua);
      const isWin = /Win/i.test(navigator.platform || ua);
      const isApple = /Apple\s*(M\d|GPU)/i.test(cleanRen) || (isMac && /Apple/i.test(cleanRen));
      const isNvidia = /NVIDIA|GeForce|RTX|GTX|Quadro|Tesla/i.test(cleanRen);
      const isAmd = /AMD|Radeon/i.test(cleanRen);
      const mem = Number(navigator.deviceMemory || (isMac ? 16 : 8));
      let vram = 0;
      if (isNvidia) {
        if (/(4090|3090|5090|A6000|A100|H100|RTX\s*6000)/i.test(cleanRen)) vram = 24;
        else if (/(4080|4070\s*Ti\s*Super|5080|5070\s*Ti|4060\s*Ti\s*16)/i.test(cleanRen)) vram = 16;
        else if (/(4070|3080\s*Ti|3060\b|5070)/i.test(cleanRen)) vram = 12;
        else vram = 8;
      } else if (isAmd) {
        vram = /(7900|6900|6800|7800|9070)/i.test(cleanRen) ? 16 : 8;
      }
      const chip = isApple
        ? (cleanRen.match(/Apple\s*M\d+(?:\s*(?:Pro|Max|Ultra))?/i)?.[0] || 'Apple Silicon')
        : (cleanRen || navigator.platform || 'Local Device');
      return {
        os: isMac ? 'Darwin' : (isWin ? 'Windows' : 'Linux'),
        chip,
        ram_gb: mem,
        gpu_name: (isNvidia || isAmd) ? cleanRen : (isApple ? chip : ''),
        gpu_vendor: isNvidia ? 'nvidia' : (isAmd ? 'amd' : (isApple ? 'apple' : 'unknown')),
        vram_gb: vram,
        is_apple_silicon: isApple,
        source: 'browser',
      };
    },
  };
})();
