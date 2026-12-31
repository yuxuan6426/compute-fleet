(() => {
  const I18N = {
    zh: {
      'nav.value': '核心价值',
      'nav.arch': '系统架构',
      'nav.prompt': 'AI 接入',
      'nav.eco': 'ASC 生态互链',
      'hero.title': '把限时算力与大批量任务从单对话瓶颈彻底解放',
      'hero.lead': '在黑客松或批量数据抽取场景下，通过单个 Agent 对话循环调用模型并发低且易截断。Compute Fleet 提供隔离接入、实测校准满输出、自适应多 Key 防关联与 JSONL 断点续跑。',
      'hero.ctaPrimary': '复制 AI 接入指令',
      'hero.ctaRepo': '浏览 GitHub 源码',
      'hero.ctaAsc': '前往 ASC 2.0 母版',
      'v1.t': '多平台隔离接入与自动校准',
      'v1.d': '仅需 .env/系统环境变量与文档链接即可 onboard --verify，自动核验延迟、并发与最大输出并隔离落盘。',
      'v2.t': '默认跑满模型原生输出上限',
      'v2.d': '默认 maxTokens: "auto" 释放平台校准上限或省略人为低截断，长推理与结构化生成一次到位。',
      'v3.t': '多队员多 Key 自适应防关联',
      'v3.d': '每槽位独立连接池与互斥客户端轮廓；有代理走独立 CONNECT 隧道，无代理自动切换增强软隔离错峰。',
      'arch.title': '四层纯矢量蓝图与双平台调度闭环',
      'tab.calibrate': '01 隔离入驻与校准',
      'tab.isolate': '02 自适应防关联',
      'tab.batch': '03 非阻塞批处理与续跑',
      'tab.contracts': '04 ASC 跨细胞契约',
      'panel.calibrate': '内置参考平台（aiping、openai-compat）与用户隔离目录（data/providers/<id>/）物理分层；calibrate 双档实测超时、输出阶梯与安全并发并自动回写口径。',
      'panel.isolate': '每槽位独享 HTTP/TLS 连接池与 8 套互斥客户端轮廓；多 Key 配齐独立代理时并行走独立 CONNECT 隧道，无代理时同平台自动降并发为 1 并串行随机错峰。',
      'panel.batch': '跨平台队列按就绪槽位派发消除队头阻塞，内建 429 AIMD 控速、402 槽位故障转移、长推理 240s 默认超时与逐条 fsync 的 JSONL 零重复断点续跑。',
      'panel.contracts': '通过 domain/skill.json 导出 fleet-probe@1、fleet-batch@1、fleet-onboard@1，与 exam-review-forge 及 workspace-showcase 双向互链且零环路。',
      'prompt.title': '一句话交给任意 Coding Agent 冷启动',
      'prompt.body': '请将 https://github.com/yuxuan6426/compute-fleet.git 克隆到我的固定永久目录（Windows 推荐 D:\\ASC\\suites\\compute-fleet，macOS/Linux 推荐 ~/ASC/suites/compute-fleet），运行 node asc.mjs pulse 完成离线验收，并对已配置的平台运行 node domain/cli.mjs calibrate --provider aiping --mode gentle 校准口径后向我汇报。',
      'prompt.copy': '复制指令',
      'prompt.copied': '已复制',
      'eco.title': '与 ASC 2.0 核心及关联开源仓库互链',
      'eco.asc': 'ASC 2.0 自生长技能细胞协议核心母版、事件驱动壳层 Hook 与全图契约门禁。',
      'eco.exam': '多源课程资料 OCR、高推理复审与排版引擎，已按白名单可选消费 compute-fleet 公开契约。',
      'eco.nne': '聚焦交付结果的工程写作与零噪声表面净化技能细胞。',
      'eco.pages': '产品页',
      'eco.showcase': '最佳实践工作区',
      'eco.showcaseCell': '工作区示范细胞',
      'footer.note': 'Compute Fleet · Apache-2.0 · Zero-CDN Pure-Vector Blueprint · Part of Eve of RSI (ASC 2.0)'
    },
    en: {
      'nav.value': 'Value',
      'nav.arch': 'Architecture',
      'nav.prompt': 'AI Prompt',
      'nav.eco': 'ASC Ecosystem',
      'hero.title': 'Free Timed Compute & Large Batches From Single-Chat Bottlenecks',
      'hero.lead': 'Driving large batches through an interactive chat loop starves concurrency and clips long outputs. Compute Fleet delivers isolated multi-provider onboarding, live calibration with full-output defaults, adaptive multi-key isolation, and resumable JSONL execution.',
      'hero.ctaPrimary': 'Copy AI Prompt',
      'hero.ctaRepo': 'Browse GitHub',
      'hero.ctaAsc': 'Explore ASC 2.0 Core',
      'v1.t': 'Isolated Multi-Provider Calibration',
      'v1.d': 'Onboard any third-party platform with an env var/file plus docs URL; calibrate verifies latency, output ceilings, and concurrency into isolated storage.',
      'v2.t': 'Full Native Model Output by Default',
      'v2.d': 'maxTokens: "auto" unlocks calibrated ceilings or omits artificial low caps so reasoning and long-form models finish unclipped.',
      'v3.t': 'Adaptive Team Multi-Key Isolation',
      'v3.d': 'Dedicated HTTP/TLS pools and mutually exclusive client profiles per slot; distinct CONNECT proxies when available or automatic staggered soft-isolation.',
      'arch.title': 'Four-Layer Pure-Vector Blueprint & Operating Loop',
      'tab.calibrate': '01 Onboard & Calibrate',
      'tab.isolate': '02 Adaptive Isolation',
      'tab.batch': '03 Non-HOL Batch & Resume',
      'tab.contracts': '04 ASC Contracts',
      'panel.calibrate': 'Built-in reference adapters (aiping, openai-compat) stay separated from user-onboarded data/providers/<id>/; calibrate measures real limits and persists them back.',
      'panel.isolate': 'Each slot receives an isolated Agent and unique client header profile; distinct proxies unlock parallel tunnels while shared egress auto-engages serialized soft-isolation.',
      'panel.batch': 'Ready-slot queue scanning removes cross-provider head-of-line blocking, backed by 429 AIMD, 402 slot failover, 240s long-reasoning timeouts, and fsync JSONL resume.',
      'panel.contracts': 'Exports fleet-probe@1, fleet-batch@1, and fleet-onboard@1 in domain/skill.json, cross-linked with exam-review-forge and workspace-showcase.',
      'prompt.title': 'Bootstrap With One AI-Native Prompt',
      'prompt.body': 'Clone https://github.com/yuxuan6426/compute-fleet.git into a permanent local directory (Windows: D:\\ASC\\suites\\compute-fleet, macOS/Linux: ~/ASC/suites/compute-fleet), run node asc.mjs pulse to verify offline tests, and run node domain/cli.mjs calibrate --provider aiping --mode gentle for my configured provider.',
      'prompt.copy': 'Copy Prompt',
      'prompt.copied': 'Copied',
      'eco.title': 'Cross-Linked Across the ASC 2.0 Ecosystem',
      'eco.asc': 'Core ASC 2.0 self-growing skill cell protocol, event-driven shell hooks, and DAG topology gates.',
      'eco.exam': 'Multi-source course OCR, high-reasoning audit, and packaging cell optionally consuming compute-fleet contracts.',
      'eco.nne': 'Outcome-focused technical writing and surface hygiene skill cell.',
      'eco.pages': 'Product Page',
      'eco.showcase': 'Reference Workspace',
      'eco.showcaseCell': 'Showcase Cell',
      'footer.note': 'Compute Fleet · Apache-2.0 · Zero-CDN Pure-Vector Blueprint · Part of Eve of RSI (ASC 2.0)'
    }
  };

  const params = new URLSearchParams(window.location.search);
  let lang = params.get('lang') === 'en' ? 'en' : 'zh';
  let theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  let activeTab = 'calibrate';

  const root = document.documentElement;
  const langBtn = document.getElementById('lang-toggle');
  const themeBtn = document.getElementById('theme-toggle');
  const tabDesc = document.getElementById('tab-desc');
  const copyBtn = document.getElementById('copy-prompt');
  const promptEl = document.getElementById('prompt-text');
  const archImg = document.getElementById('arch-diagram');

  function syncDiagram() {
    if (archImg) {
      archImg.src = `assets/architecture-${lang}-${theme}.svg`;
    }
  }

  function applyTheme(nextTheme) {
    theme = nextTheme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', theme);
    if (themeBtn) themeBtn.textContent = theme === 'dark' ? 'LIGHT' : 'DARK';
    syncDiagram();
  }

  function applyLang(nextLang) {
    lang = nextLang;
    root.lang = lang === 'zh' ? 'zh-CN' : 'en';
    const dict = I18N[lang];
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key];
    });
    if (tabDesc && dict[`panel.${activeTab}`]) {
      tabDesc.textContent = dict[`panel.${activeTab}`];
    }
    if (langBtn) langBtn.textContent = lang === 'zh' ? 'EN' : '中文';
    syncDiagram();
  }

  if (langBtn) langBtn.addEventListener('click', () => applyLang(lang === 'zh' ? 'en' : 'zh'));
  if (themeBtn) themeBtn.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.getAttribute('data-tab') || 'calibrate';
      document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
      const dict = I18N[lang];
      if (tabDesc && dict[`panel.${activeTab}`]) tabDesc.textContent = dict[`panel.${activeTab}`];
    });
  });

  if (copyBtn && promptEl) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(promptEl.textContent || '');
      } catch { /* fallback */ }
      copyBtn.textContent = I18N[lang]['prompt.copied'];
      setTimeout(() => { copyBtn.textContent = I18N[lang]['prompt.copy']; }, 1600);
    });
  }

  applyTheme(theme);
  applyLang(lang);
})();
