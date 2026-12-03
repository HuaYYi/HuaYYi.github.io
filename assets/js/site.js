/* ============================================================
   site.js —— 读取 data/site.json，渲染头部导航、首页工具列表
   数据由独立后台维护；页面本身不硬编码导航与工具条目。
   ============================================================ */
(function (global) {
  'use strict';

  var DATA_URL = '/data/site.json';
  var FALLBACK_NAV = [
    { name: '工具箱', url: '/' },
    { name: '博客', url: '/blog' }
  ];

  var ICONS = {
    PDF: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
    '视频': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="m22 7-6 5 6 5V7z"/></svg>',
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

  function iconFor(category) {
    return ICONS[category] || ICONS['其他'];
  }

  function isActive(url) {
    var target = String(url || '').split('?')[0].split('#')[0];
    var path = location.pathname;
    if (target === '/' || target === '') {
      return path === '/' || path === '/index.html';
    }
    return path === target || path.indexOf(target + '/') === 0;
  }

  function navHtml(items) {
    return items.map(function (item) {
      return '<a href="' + attr(item.url) + '"' +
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

  function initHeader() {
    setupDrawer();
    loadSite().then(function (data) {
      renderNav(data);
    }).catch(function () {
      renderNav(null);
    });
  }

  function cardHtml(tool) {
    var category = tool.category || '其他';
    return '<a class="tool-card" href="' + attr(tool.url) + '">' +
      '<span class="tool-ico">' + iconFor(category) + '</span>' +
      '<h3>' + esc(tool.name) + '</h3>' +
      '<p>' + esc(tool.description || '') + '</p>' +
      '<span class="tool-meta">' +
        '<span class="tool-cat">' + esc(category) + '</span>' +
        '<span class="tool-arrow">→</span>' +
      '</span>' +
    '</a>';
  }

  function initHome() {
    setupDrawer();

    var grid = $('#toolGrid');
    var filters = $('#filters');
    var search = $('#toolSearch');
    var count = $('#toolCount');
    if (!grid) return;

    var allTools = [];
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

    function buildFilters(tools) {
      var categories = ['全部'];
      tools.forEach(function (tool) {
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

    loadSite().then(function (data) {
      renderNav(data);
      allTools = (data.tools || []).slice();
      buildFilters(allTools);
      render();
    }).catch(function () {
      renderNav(null);
      grid.innerHTML = '<div class="empty">工具列表加载失败，请稍后刷新重试</div>';
      if (count) count.textContent = '';
    });
  }

  global.PortalSite = {
    loadSite: loadSite,
    renderNav: renderNav,
    esc: esc,
    initHeader: initHeader,
    initHome: initHome
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if ($('#toolGrid')) initHome();
      else initHeader();
    });
  } else if ($('#toolGrid')) {
    initHome();
  } else {
    initHeader();
  }
})(window);
