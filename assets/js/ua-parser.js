/* ============================================================
   ua-parser.js —— User-Agent 本地解析
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('ua-input');
  var resultBox = $('ua-result');
  var bodyEl = $('ua-body');
  var jsonEl = $('ua-json');
  var errorBox = $('ua-error');
  var lastJson = '';
  var timer = null;

  var BROWSERS = [
    { name: 'Microsoft Edge', re: /(?:Edg|Edge|EdgA|EdgiOS)\/([\d.]+)/ },
    { name: 'Opera', re: /(?:OPR|Opera|OPiOS)\/([\d.]+)/ },
    { name: 'Samsung Internet', re: /SamsungBrowser\/([\d.]+)/ },
    { name: 'Yandex Browser', re: /YaBrowser\/([\d.]+)/ },
    { name: 'UC 浏览器', re: /UCBrowser\/([\d.]+)/ },
    { name: 'QQ 浏览器', re: /QQBrowser\/([\d.]+)/ },
    { name: 'Firefox', re: /(?:Firefox|FxiOS)\/([\d.]+)/ },
    { name: 'Chrome', re: /(?:Chrome|CriOS|Chromium)\/([\d.]+)/ },
    { name: 'Safari', re: /Version\/([\d.]+).*Safari/ },
    { name: 'Internet Explorer', re: /MSIE ([\d.]+)/ },
    { name: 'Internet Explorer', re: /Trident\/[\d.]+.*rv:([\d.]+)/ }
  ];

  var BOTS = [
    ['Googlebot', /Googlebot/i],
    ['Bingbot', /bingbot/i],
    ['Baiduspider', /Baiduspider/i],
    ['YandexBot', /YandexBot/i],
    ['DuckDuckBot', /DuckDuckBot/i],
    ['Applebot', /Applebot/i],
    ['PetalBot', /PetalBot/i],
    ['Bytespider', /Bytespider/i],
    ['GPTBot', /GPTBot/i],
    ['ClaudeBot', /ClaudeBot|Claude-Web/i],
    ['CCBot', /CCBot/i],
    ['ChatGPT-User', /ChatGPT-User/i],
    ['PerplexityBot', /PerplexityBot/i],
    ['AhrefsBot', /AhrefsBot/i],
    ['SemrushBot', /SemrushBot/i],
    ['MJ12bot', /MJ12bot/i],
    ['Pinterest', /Pinterest/i],
    ['Facebook', /facebookexternalhit/i],
    ['Twitterbot', /Twitterbot/i],
    ['TelegramBot', /TelegramBot/i],
    ['Discordbot', /Discordbot/i],
    ['WhatsApp', /WhatsApp/i],
    ['Headless Chrome', /HeadlessChrome/i],
    ['PhantomJS', /PhantomJS/i],
    ['curl', /^curl\//i],
    ['Wget', /^Wget\//i],
    ['Python requests', /python-requests/i],
    ['Go-http-client', /Go-http-client/i],
    ['okhttp', /okhttp/i],
    ['axios', /axios/i]
  ];

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    resultBox.classList.add('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function detectBrowser(ua) {
    for (var i = 0; i < BROWSERS.length; i += 1) {
      var match = BROWSERS[i].re.exec(ua);
      if (match) return { name: BROWSERS[i].name, version: match[1] || '未知' };
    }
    return { name: '未知', version: '—' };
  }

  function detectEngine(ua) {
    if (/Trident\//.test(ua)) return 'Trident';
    if (/Presto\//.test(ua)) return 'Presto';
    if (/Gecko\//.test(ua) && /Firefox|FxiOS/.test(ua)) return 'Gecko';
    if (/AppleWebKit\//.test(ua)) {
      if (/Chrome|Chromium|CriOS|Edg|OPR|SamsungBrowser/.test(ua)) return 'Blink';
      return 'WebKit';
    }
    return '未知';
  }

  function detectOs(ua) {
    var m = /Windows NT ([\d.]+)/.exec(ua);
    if (m) {
      var names = {
        '10.0': 'Windows 10 / 11',
        '6.3': 'Windows 8.1',
        '6.2': 'Windows 8',
        '6.1': 'Windows 7',
        '6.0': 'Windows Vista',
        '5.2': 'Windows Server 2003 / XP x64',
        '5.1': 'Windows XP'
      };
      return { name: names[m[1]] || 'Windows', version: m[1] };
    }
    m = /Android\s*([\d.]+)?/.exec(ua);
    if (m) return { name: 'Android', version: m[1] || '未知' };
    if (/iPad/.test(ua)) {
      m = /OS ([\d_]+)/.exec(ua);
      return { name: 'iPadOS', version: m ? m[1].replace(/_/g, '.') : '未知' };
    }
    if (/iPhone|iPod/.test(ua)) {
      m = /OS ([\d_]+)/.exec(ua);
      return { name: 'iOS', version: m ? m[1].replace(/_/g, '.') : '未知' };
    }
    m = /Mac OS X ([\d_.]+)/.exec(ua);
    if (m) return { name: 'macOS', version: m[1].replace(/_/g, '.') };
    m = /CrOS \S+ ([\d.]+)/.exec(ua);
    if (m) return { name: 'Chrome OS', version: m[1] };
    if (/Ubuntu/.test(ua)) return { name: 'Ubuntu', version: '未知' };
    if (/Linux/.test(ua)) return { name: 'Linux', version: '未知' };
    return { name: '未知', version: '—' };
  }

  function detectDevice(ua) {
    if (/iPad|Tablet|PlayBook|Silk|Kindle|Android(?!.*Mobile)/i.test(ua)) return '平板';
    if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua)) return '手机';
    return '桌面';
  }

  function detectCpu(ua) {
    if (/arm64|aarch64/i.test(ua)) return 'ARM64';
    if (/armv7|armv8|arm\b/i.test(ua)) return 'ARM';
    if (/x86_64|Win64|x64|amd64/i.test(ua)) return 'x86_64';
    if (/i[3-6]86/i.test(ua)) return 'x86';
    if (/ppc|powerpc/i.test(ua)) return 'PowerPC';
    if (/Intel Mac OS X/i.test(ua)) return 'Intel（x86_64，推测）';
    if (/Macintosh/i.test(ua)) return '未声明';
    return '未声明';
  }

  function detectBot(ua) {
    for (var i = 0; i < BOTS.length; i += 1) {
      if (BOTS[i][1].test(ua)) return { isBot: true, name: BOTS[i][0] };
    }
    if (/bot|crawler|spider|slurp|scrapy|archiver/i.test(ua)) {
      return { isBot: true, name: '疑似机器人' };
    }
    return { isBot: false, name: '' };
  }

  function parse(ua) {
    var browser = detectBrowser(ua);
    var os = detectOs(ua);
    var bot = detectBot(ua);
    return {
      userAgent: ua,
      browser: { name: browser.name, version: browser.version },
      engine: detectEngine(ua),
      os: { name: os.name, version: os.version },
      device: detectDevice(ua),
      cpu: detectCpu(ua),
      isBot: bot.isBot,
      botName: bot.name
    };
  }

  function row(label, value, className) {
    var tr = document.createElement('tr');
    var th = document.createElement('th');
    th.textContent = label;
    var td = document.createElement('td');
    td.textContent = value;
    if (className) td.className = className;
    tr.appendChild(th);
    tr.appendChild(td);
    return tr;
  }

  function render(data) {
    bodyEl.innerHTML = '';
    bodyEl.appendChild(row('浏览器', data.browser.name));
    bodyEl.appendChild(row('浏览器版本', data.browser.version));
    bodyEl.appendChild(row('渲染内核', data.engine));
    bodyEl.appendChild(row('操作系统', data.os.name));
    bodyEl.appendChild(row('系统版本', data.os.version));
    bodyEl.appendChild(row('设备类型', data.device));
    bodyEl.appendChild(row('CPU 架构', data.cpu));
    bodyEl.appendChild(row('机器人', data.isBot ? ('是 · ' + data.botName) : '否', data.isBot ? 'ua-bot' : 'ua-ok'));
    bodyEl.appendChild(row('原始 UA', data.userAgent, 'ua-mono'));

    lastJson = JSON.stringify(data, null, 2);
    jsonEl.textContent = lastJson;
    resultBox.classList.remove('hidden');
  }

  function analyze() {
    var ua = input.value.trim();
    if (!ua) {
      showError('请粘贴 User-Agent 字符串');
      return;
    }
    clearError();
    render(parse(ua));
  }

  function copyText(text) {
    if (!text) {
      UI.toast('请先分析 User-Agent');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制 JSON');
      }).catch(function () { legacyCopy(text); });
      return;
    }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      UI.toast('已复制 JSON');
    } catch (err) {
      UI.toast('复制失败，请手动选择复制');
    }
    document.body.removeChild(area);
  }

  function updateMeta() {
    $('ua-meta').textContent = input.value ? input.value.length + ' 字符' : '—';
  }

  $('ua-run').addEventListener('click', analyze);
  $('ua-current').addEventListener('click', function () {
    input.value = navigator.userAgent || '';
    updateMeta();
    analyze();
  });
  $('ua-copy').addEventListener('click', function () { copyText(lastJson); });
  $('ua-clear').addEventListener('click', function () {
    input.value = '';
    lastJson = '';
    updateMeta();
    clearError();
    resultBox.classList.add('hidden');
  });
  input.addEventListener('input', function () {
    updateMeta();
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (input.value.trim()) analyze();
    }, 300);
  });

  input.value = navigator.userAgent || '';
  updateMeta();
  analyze();
})();
