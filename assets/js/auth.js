/* 后台登录态：PAT 与当前 GitHub 账号。浏览器全局 IIFE。 */
(function (global) {
  'use strict';

  var PAT_KEY = 'portal.auth.pat';
  var USER_KEY = 'portal.auth.user';
  var LOGIN_PATH = '/admin/login/';

  function getToken() {
    return sessionStorage.getItem(PAT_KEY) || localStorage.getItem(PAT_KEY) || '';
  }

  /* 默认仅保留会话副本；只有主动勾选“记住登录”时才写入 localStorage。 */
  function saveToken(token, remember) {
    token = String(token || '').trim();
    clearToken();
    if (!token) return;
    sessionStorage.setItem(PAT_KEY, token);
    if (remember) localStorage.setItem(PAT_KEY, token);
  }

  function clearToken() {
    sessionStorage.removeItem(PAT_KEY);
    localStorage.removeItem(PAT_KEY);
  }

  function getUser() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch (_) {
      return null;
    }
  }

  function saveUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify({
      login: user && user.login || '',
      name: user && user.name || '',
      avatarUrl: user && (user.avatar_url || user.avatarUrl) || ''
    }));
  }

  function requireLogin() {
    if (getToken()) return true;
    location.replace(LOGIN_PATH);
    return false;
  }

  function logout() {
    clearToken();
    localStorage.removeItem(USER_KEY);
    location.replace(LOGIN_PATH);
  }

  global.SSBAuth = {
    getToken: getToken,
    saveToken: saveToken,
    clearToken: clearToken,
    getUser: getUser,
    saveUser: saveUser,
    requireLogin: requireLogin,
    logout: logout
  };
})(window);
