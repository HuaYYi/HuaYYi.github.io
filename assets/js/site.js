/* ============================================================
   site.js —— 读取 data/site.json，渲染头部导航、外站搜索、
   常用网址导航与首页工具列表。
   数据由独立后台维护；页面本身不硬编码条目。
   ============================================================ */
(function (global) {
  'use strict';

  var DATA_URL = '/data/site.json';
  var FALLBACK_NAV = [
    { name: '导航', url: '/', newTab: false },
    { name: '工具箱', url: '/tools/', newTab: false },
    { name: '博客', url: '/blog', newTab: true }
  ];
  var FALLBACK_ENGINES = [
    { name: '百度', url: 'https://www.baidu.com/s?wd=' },
    { name: '搜狗', url: 'https://www.sogou.com/web?query=' },
    { name: '360', url: 'https://www.so.com/s?q=' },
    { name: '谷歌', url: 'https://www.google.com/search?q=' },
    { name: 'Bing', url: 'https://www.bing.com/search?q=' }
  ];

  var ICONS = {
    PDF: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
    '视频': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="m22 7-6 5 6 5V7z"/></svg>',
    '图片': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
    '文本': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h8"/></svg>',
    '开发': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18-6-6 6-6"/><path d="m15 6 6 6-6 6"/></svg>',
    '趣味': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.9L12 3z"/></svg>',
    '小游戏': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 6h9A4.5 4.5 0 0 1 21 10.5v3A4.5 4.5 0 0 1 16.5 18c-1.4 0-2.3-.7-3.1-1.5h-2.8C9.8 17.3 8.9 18 7.5 18A4.5 4.5 0 0 1 3 13.5v-3A4.5 4.5 0 0 1 7.5 6z"/><path d="M6 12h4M8 10v4"/><circle cx="15.5" cy="10.5" r="1"/><circle cx="18" cy="13" r="1"/></svg>',
    '实用': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M8 11h2"/><path d="M14 11h2"/><path d="M8 15h2"/><path d="M14 15h2"/><path d="M8 19h2"/><path d="M14 19h2"/></svg>',
    '其他': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M3 12h18"/></svg>'
  };

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function attr(value) {
    return esc(value).replace(/`/g, '&#96;');
  }

  /* 只放行 http(s) 与站内绝对路径，防止 javascript: 等协议 */
  function safeUrl(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    if (s.charAt(0) === '/' && s.charAt(1) !== '/') return s;
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }

  function badge(name) {
    return esc(String(name || '?').slice(0, 1));
  }

  /* 本地预抓取的站点图标：assets/icons/sites/<hostname>.webp
     找不到或加载失败时回退首字徽章，不在前台直连外站 favicon */
  function iconUrl(url) {
    var s = String(url || '').trim();
    if (!/^https?:\/\//i.test(s)) return '';
    try {
      var u = new URL(s);
      return '/assets/icons/sites/' + u.hostname + '.webp';
    } catch (e) {
      return '';
    }
  }

  function paintIcon(el, name, url) {
    el.textContent = '';
    var src = iconUrl(url);
    if (!src) {
      el.textContent = (name || '?').slice(0, 1);
      return;
    }
    var img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.addEventListener('error', function () {
      el.textContent = (name || '?').slice(0, 1);
    });
    el.appendChild(img);
  }

  function iconFor(category) {
    return ICONS[category] || ICONS['其他'];
  }

  function normalizePath(value) {
    return String(value || '/')
      .split('?')[0]
      .split('#')[0]
      .replace(/\/index\.html$/i, '/')
      .replace(/\.html$/i, '');
  }

  function isActive(url) {
    var target = normalizePath(url);
    var path = normalizePath(location.pathname);
    if (target === '/' || target === '') {
      return path === '/';
    }
    return path === target || path.indexOf(target + '/') === 0;
  }

  function navHtml(items) {
    return items.map(function (item) {
      return '<a href="' + attr(item.url) + '"' +
        (item.newTab ? ' target="_blank" rel="noopener"' : '') +
        (isActive(item.url) ? ' class="active"' : '') + '>' +
        esc(item.name) + '</a>';
    }).join('');
  }

  function renderNav(data) {
    var items = (data && data.nav && data.nav.length) ? data.nav : FALLBACK_NAV;
    var boxes = document.querySelectorAll('[data-site-nav]');
    for (var i = 0; i < boxes.length; i += 1) {
      boxes[i].innerHTML = navHtml(items);
    }
    var mobile = document.querySelector('[data-site-nav-mobile]');
    if (mobile) mobile.innerHTML = navHtml(items);
  }

  function setupDrawer() {
    var btn = $('.hamburger');
    var drawer = $('.mobile-drawer');
    var mask = $('.drawer-mask');
    if (!btn || !drawer || !mask) return;

    function close() {
      btn.classList.remove('active');
      drawer.classList.remove('open');
      mask.classList.remove('show');
    }

    btn.addEventListener('click', function () {
      var open = drawer.classList.toggle('open');
      btn.classList.toggle('active', open);
      mask.classList.toggle('show', open);
    });
    mask.addEventListener('click', close);
    drawer.addEventListener('click', function (e) {
      if (e.target && e.target.tagName === 'A') close();
    });
  }

  function loadSite() {
    return fetch(DATA_URL, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
  }

  /* ---------- 外站搜索框 ---------- */
  function initSearch(data) {
    var box = $('#bigSearch');
    if (!box) return;

    var raw = data && Array.isArray(data.searchEngines) && data.searchEngines.length
      ? data.searchEngines
      : FALLBACK_ENGINES;
    var list = raw.filter(function (item) {
      return item && item.name && safeUrl(item.url);
    });
    if (!list.length) { box.style.display = 'none'; return; }

    var current = 0;
    try {
      var saved = localStorage.getItem('portal-search-engine');
      var savedIdx = list.findIndex(function (item) { return item.name === saved; });
      if (savedIdx > -1) current = savedIdx;
    } catch (e) {}

    var engineBtn = $('#bsEngine');
    var engineIcon = $('#bsEngineIcon');
    var engineName = $('#bsEngineName');
    var input = $('#bsInput');
    var menu = $('#bsMenu');

    function renderEngine() {
      var engine = list[current];
      paintIcon(engineIcon, engine.name, engine.url);
      engineName.textContent = engine.name;
      menu.innerHTML = list.map(function (item, i) {
        return '<button class="bs-menu-item' + (i === current ? ' active' : '') +
          '" type="button" data-idx="' + i + '">' +
            '<span class="bs-badge" data-badge="' + i + '"></span>' +
            '<span>' + esc(item.name) + '</span>' +
          '</button>';
      }).join('');
      var badges = menu.querySelectorAll('.bs-badge');
      for (var i = 0; i < badges.length; i += 1) {
        paintIcon(badges[i], list[i].name, list[i].url);
      }
    }

    function closeMenu() {
      box.classList.remove('engine-open');
      engineBtn.setAttribute('aria-expanded', 'false');
    }

    function go() {
      var engine = list[current];
      if (!engine) return;
      var kw = input.value.trim();
      window.open(engine.url + (kw ? encodeURIComponent(kw) : ''), '_blank', 'noopener');
    }

    renderEngine();

    engineBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = box.classList.toggle('engine-open');
      engineBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    menu.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.bs-menu-item') : null;
      if (!btn) return;
      current = Number(btn.getAttribute('data-idx'));
      try { localStorage.setItem('portal-search-engine', list[current].name); } catch (err) {}
      renderEngine();
      closeMenu();
      input.focus();
    });

    document.addEventListener('click', function (e) {
      if (e.target && typeof e.target.closest === 'function' && e.target.closest('.big-search')) return;
      closeMenu();
    });

    $('#bsGo').addEventListener('click', go);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') go();
    });
  }

  /* ---------- 常用网址导航 ---------- */
  function groupLinks(rows) {
    var groups = [];
    var map = {};
    (rows || []).forEach(function (row) {
      if (!row || !row.name) return;
      var cat = row.category || '其他';
      if (!map[cat]) {
        map[cat] = { category: cat, links: [] };
        groups.push(map[cat]);
      }
      map[cat].links.push({ name: row.name, url: row.url });
    });
    return groups;
  }

  function initLinks(data) {
    var tabsEl = $('#navTabs');
    var gridEl = $('#navGrid');
    var countEl = $('#linkCount');
    if (!tabsEl || !gridEl) return;

    var groups = groupLinks(data && data.navLinks);
    if (!groups.length) {
      tabsEl.innerHTML = '';
      gridEl.innerHTML = '<div class="empty">还没有常用网址</div>';
      if (countEl) countEl.textContent = '';
      return;
    }

    var current = 0;

    function renderGrid() {
      var group = groups[current];
      gridEl.innerHTML = group.links.map(function (link) {
        var href = safeUrl(link.url);
        var tag = href ? 'a' : 'span';
        var attrs = href
          ? ' class="nav-card" href="' + attr(href) + '" target="_blank" rel="noopener"'
          : ' class="nav-card" title="链接不可用"';
        var icon = iconUrl(link.url);
        return '<' + tag + attrs + '>' +
          '<span class="nav-ico' + (icon ? ' has-icon' : '') + '">' +
            (icon ? '<img class="nav-icon-img" src="' + attr(icon) + '" alt="">' : '') +
            '<span class="nav-badge">' + badge(link.name) + '</span>' +
          '</span>' +
          '<span class="nav-name">' + esc(link.name) + '</span>' +
        '</' + tag + '>';
      }).join('');

      var imgs = gridEl.querySelectorAll('img.nav-icon-img');
      for (var i = 0; i < imgs.length; i += 1) {
        imgs[i].addEventListener('error', function () {
          var wrap = this.parentNode;
          if (wrap) wrap.classList.remove('has-icon');
          this.remove();
        });
      }

      if (countEl) {
        countEl.textContent = '共 ' + groups.length + ' 个分类 · ' +
          groups.reduce(function (n, g) { return n + g.links.length; }, 0) + ' 个网址';
      }
    }

    function renderTabs() {
      tabsEl.innerHTML = groups.map(function (group, i) {
        return '<button class="nav-tab' + (i === current ? ' active' : '') +
          '" type="button" role="tab" aria-selected="' + (i === current ? 'true' : 'false') +
          '" data-idx="' + i + '">' + esc(group.category) + '</button>';
      }).join('');
    }

    tabsEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.nav-tab') : null;
      if (!btn) return;
      current = Number(btn.getAttribute('data-idx'));
      renderTabs();
      renderGrid();
    });

    renderTabs();
    renderGrid();
  }

  /* ---------- 工具列表 ---------- */
  function cardHtml(tool) {
    var category = tool.category || '其他';
    return '<a class="tool-card" href="' + attr(normalizePath(tool.url)) + '">' +
      '<span class="tool-ico">' + iconFor(category) + '</span>' +
      '<h3>' + esc(tool.name) + '</h3>' +
      '<p>' + esc(tool.description || '') + '</p>' +
      '<span class="tool-meta">' +
        '<span class="tool-cat">' + esc(category) + '</span>' +
        '<span class="tool-arrow">→</span>' +
      '</span>' +
    '</a>';
  }

  function initTools(data) {
    var grid = $('#toolGrid');
    var filters = $('#filters');
    var search = $('#toolSearch');
    var count = $('#toolCount');
    if (!grid) return;

    var allTools = (data && Array.isArray(data.tools)) ? data.tools.slice() : [];
    var currentCategory = '全部';
    var keyword = '';

    function render() {
      var list = allTools.filter(function (tool) {
        var catOk = currentCategory === '全部' || (tool.category || '其他') === currentCategory;
        if (!catOk) return false;
        if (!keyword) return true;
        var hay = (tool.name || '') + ' ' + (tool.description || '') + ' ' + (tool.category || '');
        return hay.toLowerCase().indexOf(keyword) !== -1;
      });

      grid.innerHTML = list.length
        ? list.map(cardHtml).join('')
        : '<div class="empty">没有找到匹配的工具</div>';

      if (count) count.textContent = '共 ' + list.length + ' 个工具';
    }

    if (filters) {
      var categories = ['全部'];
      allTools.forEach(function (tool) {
        var cat = tool.category || '其他';
        if (categories.indexOf(cat) === -1) categories.push(cat);
      });
      filters.innerHTML = categories.map(function (cat) {
        return '<button type="button" class="chip' +
          (cat === '全部' ? ' active' : '') + '" data-cat="' + attr(cat) + '">' +
          esc(cat) + '</button>';
      }).join('');

      filters.addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) return;
        currentCategory = chip.getAttribute('data-cat');
        var chips = filters.querySelectorAll('.chip');
        for (var i = 0; i < chips.length; i += 1) {
          chips[i].classList.toggle('active', chips[i] === chip);
        }
        render();
      });
    }

    if (search) {
      search.addEventListener('input', function () {
        keyword = search.value.trim().toLowerCase();
        render();
      });
    }

    render();
  }

  function initHeader() {
    setupDrawer();
    loadSite().then(function (data) {
      renderNav(data);
    }).catch(function () {
      renderNav(null);
    });
  }

  var siteData = null;
  var pageCache = {};

  function mountPage(data) {
    renderNav(data);
    initSearch(data);
    initLinks(data);
    initTools(data);
  }

  function initHome() {
    setupDrawer();
    loadSite().then(function (data) {
      siteData = data;
      mountPage(data);
    }).catch(function () {
      renderNav(null);
      initSearch(null);
      initLinks(null);
      var grid = $('#toolGrid');
      if (grid) grid.innerHTML = '<div class="empty">内容加载失败，请稍后刷新重试</div>';
      var count = $('#toolCount');
      if (count) count.textContent = '';
    });
  }

  /* ---------- 站内软导航：导航与工具箱之间切换不整页刷新 ---------- */
  function isSoftPage(path) {
    var normalized = normalizePath(path);
    return normalized === '/' || normalized === '/tools/';
  }

  function prefetchPage(path) {
    if (pageCache[path]) return;
    pageCache[path] = fetch(path, { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.text() : null; })
      .catch(function () { return null; });
  }

  function renderFetched(html, path, push) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var nextMain = doc.querySelector('main');
    var currentMain = document.querySelector('main');
    if (!nextMain || !currentMain) {
      window.location.href = path;
      return;
    }
    currentMain.parentNode.replaceChild(document.importNode(nextMain, true), currentMain);
    if (doc.title) document.title = doc.title;
    /* 先更新地址栏，再渲染导航，否则高亮仍按旧路径计算 */
    if (push) history.pushState({ portalSoft: true }, '', path);
    mountPage(siteData);
    window.scrollTo(0, 0);
  }

  function softNavigate(path, push) {
    prefetchPage(path);
    pageCache[path].then(function (html) {
      if (html) renderFetched(html, path, push);
      else window.location.href = path;
    });
  }

  function softPath(a) {
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) !== '/') return '';
    var path = href.split('#')[0].split('?')[0];
    if (!path) path = '/';
    return isSoftPage(path) ? path : '';
  }

  function closeDrawer() {
    var btn = $('.hamburger');
    var drawer = $('.mobile-drawer');
    var mask = $('.drawer-mask');
    if (btn) btn.classList.remove('active');
    if (drawer) drawer.classList.remove('open');
    if (mask) mask.classList.remove('show');
  }

  function normalizePath(path) {
    var p = String(path || '/').replace(/\/index\.html$/, '/');
    if (p.charAt(0) !== '/') p = '/' + p;
    return p;
  }

  function samePath(path) {
    return normalizePath(path) === normalizePath(window.location.pathname);
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    if (!a.closest('.site-nav') && !a.closest('.mobile-nav') && !a.closest('.site-logo')) return;
    var path = softPath(a);
    if (!path) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
    /* 已经在当前页面：拦下默认跳转，避免重复整页刷新 */
    if (samePath(path)) {
      e.preventDefault();
      closeDrawer();
      return;
    }
    e.preventDefault();
    closeDrawer();
    softNavigate(path, true);
  });

  document.addEventListener('mouseover', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    if (!a.closest('.site-nav') && !a.closest('.mobile-nav')) return;
    if (a.target === '_blank') return;
    var path = softPath(a);
    if (path && !samePath(path)) prefetchPage(path);
  });

  window.addEventListener('popstate', function () {
    var path = window.location.pathname;
    if (isSoftPage(path)) softNavigate(path, false);
  });

  global.PortalSite = {
    loadSite: loadSite,
    renderNav: renderNav,
    esc: esc,
    initHeader: initHeader,
    initHome: initHome
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHome);
  } else {
    initHome();
  }
})(window);
