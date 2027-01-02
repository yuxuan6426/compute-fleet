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
      'v1.t': '零代码接入任意多平台与自动校准',
      'v1.d': '仅需 .env/系统环境变量与文档链接即可 onboard --verify，自动发现多 Key 后缀并实测延迟、128K–1M 上下文与并发上限。',
      'v2.t': '原生流式聚合与满额输出释放',
      'v2.d': '默认 maxTokens: "auto" 搭配 SSE 流式聚合与空正文重试护栏，长推理与大篇幅生成稳定不截断。',
      'v3.t': '多 Key 真并发隔离与能建能拆出口',
      'v3.d': '支持 1 直连 + 独立代理并行及发包前真实出口 IP 防撞自降级；ensure-egress / teardown-egress 一键建拆，用完主动提醒清理。',
      'arch.title': '四层纯矢量蓝图与双平台调度闭环',
      'tab.calibrate': '01 隔离入驻与校准',
      'tab.isolate': '02 自适应防关联与拆建',
      'tab.batch': '03 非阻塞批处理与续跑',
      'tab.contracts': '04 ASC 跨细胞契约',
      'panel.calibrate': '内置参考平台（aiping、openai-compat）与用户隔离目录（data/providers/<id>/）物理分层；自动发现带来源特征后缀的多 Key，calibrate 双档实测 128K–1M 上下文、输出阶梯与安全并发并自动回写口径。',
      'panel.isolate': '每槽位独享连接池与 8 套互斥客户端轮廓；支持全代理与 1 直连 + 独立代理并行，发包前自动校验真实出口 IP 防撞降级；提供 ensure-egress / teardown-egress 一键建拆本地固定节点端口并在耗尽时主动提醒清理。',
      'panel.batch': '跨平台队列按就绪槽位派发消除队头阻塞，内建 SSE 流式聚合、429 AIMD 控速、402 槽位故障转移、长推理 240s 默认超时与逐条 fsync 的 JSONL 零重复断点续跑。',
      'panel.contracts': '通过 domain/skill.json 导出 fleet-probe@1、fleet-batch@1、fleet-onboard@1，与 exam-review-forge 及 workspace-showcase 双向互链且零环路。',
      'prompt.title': '一句话交给任意 Coding Agent，零新建接入或原地无损更新',
      'prompt.tabInstall': '01 首次部署与接入',
      'prompt.tabUpgrade': '02 原地一键更新（免卸载重装）',
      'prompt.body': '请将 https://github.com/yuxuan6426/compute-fleet.git 克隆到固定永久目录（Windows 推荐 D:\\ASC\\suites\\compute-fleet，macOS/Linux 推荐 ~/ASC/suites/compute-fleet）并运行 node asc.mjs pulse，直接复用内置 onboard / calibrate / ensure-egress / run / teardown-egress 接入我的第三方平台环境变量与文档链接（无需新建重复脚本），并在该批次算力耗尽时主动询问我是否拆除临时代理端口与 *_PROXY 变量。',
      'prompt.upgrade': '请帮我原地更新本机已安装的 Compute Fleet 套件（严禁卸载重装，保留 data/、.env 与 .local/ 本地配置）：先定位已有套件目录（Windows 推荐 D:\\ASC\\suites\\compute-fleet，macOS/Linux 推荐 ~/ASC/suites/compute-fleet），执行 git pull --ff-only 拉取 https://github.com/yuxuan6426/compute-fleet.git 最新提交，再依次运行 node asc.mjs pulse 与 node asc.mjs audit 复核宿主绑定与全部验收测试。',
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
      'v1.t': 'Zero-Code Multi-Provider Onboarding',
      'v1.d': 'Onboard any third-party platform with an env var/file plus docs URL; auto-discovers tagged key suffixes and calibrates latency, 128K–1M context, and concurrency.',
      'v2.t': 'Native SSE Streaming & Full Output',
      'v2.d': 'maxTokens: "auto" pairs with SSE stream assembly and empty-content retry guards so long reasoning responses complete unclipped.',
      'v3.t': 'Multi-Key Egress Isolation & Teardown',
      'v3.d': 'Supports 1 direct + distinct proxy parallelism with preflight real egress IP collision guards; ensure-egress and teardown-egress build and dismantle cleanly with exhaustion reminders.',
      'arch.title': 'Four-Layer Pure-Vector Blueprint & Operating Loop',
      'tab.calibrate': '01 Onboard & Calibrate',
      'tab.isolate': '02 Isolation & Teardown',
      'tab.batch': '03 Non-HOL Batch & Resume',
      'tab.contracts': '04 ASC Contracts',
      'panel.calibrate': 'Built-in reference adapters (aiping, openai-compat) stay separated from user-onboarded data/providers/<id>/; auto-discovers tagged keys and calibrates 128K–1M context and concurrency limits.',
      'panel.isolate': 'Each slot receives an isolated pool and unique client profile; supports distinct proxies or 1 direct + proxies with preflight real egress IP checks, plus symmetric ensure-egress / teardown-egress cleanup.',
      'panel.batch': 'Ready-slot queue scanning removes cross-provider head-of-line blocking, backed by native SSE assembly, 429 AIMD, 402 failover, 240s timeouts, and fsync JSONL resume.',
      'panel.contracts': 'Exports fleet-probe@1, fleet-batch@1, and fleet-onboard@1 in domain/skill.json, cross-linked with exam-review-forge and workspace-showcase.',
      'prompt.title': 'One-Sentence Install or In-Place Upgrade for Any Coding Agent',
      'prompt.tabInstall': '01 First-Time Install',
      'prompt.tabUpgrade': '02 In-Place Upgrade (No Reinstall)',
      'prompt.body': 'Clone https://github.com/yuxuan6426/compute-fleet.git into a permanent local directory (Windows: D:\\ASC\\suites\\compute-fleet, macOS/Linux: ~/ASC/suites/compute-fleet), run node asc.mjs pulse, directly reuse built-in onboard / calibrate / ensure-egress / run / teardown-egress for my provider env and docs URL without creating new scripts, and proactively ask me whether to run teardown-egress once credits are depleted.',
      'prompt.upgrade': 'Update my locally installed Compute Fleet suite in-place without uninstalling or touching data/, .env, or .local/ files: locate the existing suite directory (Windows: D:\\ASC\\suites\\compute-fleet, macOS/Linux: ~/ASC/suites/compute-fleet), run git pull --ff-only from https://github.com/yuxuan6426/compute-fleet.git, then run node asc.mjs pulse and node asc.mjs audit to verify host bindings and all acceptance tests.',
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
  let activePromptMode = 'install';

  const root = document.documentElement;
  const langBtn = document.getElementById('lang-toggle');
  const themeBtn = document.getElementById('theme-toggle');
  const tabDesc = document.getElementById('tab-desc');
  const copyBtn = document.getElementById('copy-prompt');
  const promptEl = document.getElementById('prompt-text');
  const archImg = document.getElementById('arch-diagram');

  function syncPromptText() {
    const dict = I18N[lang];
    if (promptEl) {
      promptEl.textContent = activePromptMode === 'upgrade' ? dict['prompt.upgrade'] : dict['prompt.body'];
    }
  }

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
    syncPromptText();
    syncDiagram();
  }

  if (langBtn) langBtn.addEventListener('click', () => applyLang(lang === 'zh' ? 'en' : 'zh'));
  if (themeBtn) themeBtn.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('.tab[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.getAttribute('data-tab') || 'calibrate';
      document.querySelectorAll('.tab[data-tab]').forEach(b => b.classList.toggle('active', b === btn));
      const dict = I18N[lang];
      if (tabDesc && dict[`panel.${activeTab}`]) tabDesc.textContent = dict[`panel.${activeTab}`];
    });
  });

  document.querySelectorAll('.prompt-tab[data-prompt-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      activePromptMode = btn.getAttribute('data-prompt-mode') || 'install';
      document.querySelectorAll('.prompt-tab[data-prompt-mode]').forEach(b => b.classList.toggle('active', b === btn));
      syncPromptText();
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
