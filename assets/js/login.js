/* 登录页：验证账号（凭据）与数据访问权限后才保存登录态。 */
(function (global) {
  'use strict';

  var Auth = global.SSBAuth;
  var GitHub = global.SSBGitHub;
  var busy = false;

  function $(id) {
    return document.getElementById(id);
  }

  function errorMessage(err) {
    if (err && err.message && /[\u3400-\u9fff]/.test(err.message)) {
      return err.message;
    }
    if (err && err.status === 401) return '账号无效或已过期，请重新输入。';
    if (err && err.status === 403) return '访问被拒绝，请检查账号权限或稍后再试。';
    if (err && err.status === 404) return '找不到配置的数据位置，或当前账号没有访问权限。';
    if (err && err.name === 'TypeError') return '无法连接网络，请检查网络后重试。';
    return '登录失败，请检查账号与网络后重试。';
  }

  async function connect(event) {
    if (event) event.preventDefault();
    if (busy) return;

    var input = $('tokenInput');
    var button = $('connectBtn');
    var error = $('loginError');
    var token = input.value.trim();
    error.textContent = '';
    if (!token) {
      error.textContent = '请输入账号。';
      input.focus();
      return;
    }

    busy = true;
    button.disabled = true;
    button.textContent = '正在验证…';
    try {
      var config = await GitHub.loadConfig();
      var result = await GitHub.validateAccess(config, token);
      Auth.saveToken(token, $('rememberChk').checked);
      Auth.saveUser(result.user);
      input.value = '';
      location.replace('/admin/');
    } catch (err) {
      error.textContent = errorMessage(err);
      input.focus();
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = '进入系统';
    }
  }

  function init() {
    $('loginForm').addEventListener('submit', connect);
    if (Auth.getToken()) {
      location.replace('/admin/');
      return;
    }
    $('tokenInput').focus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
