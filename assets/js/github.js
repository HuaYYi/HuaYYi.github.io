/* GitHub REST / Git Data API 封装。浏览器全局 IIFE。 */
(function (global) {
  'use strict';

  var API_BASE = 'https://api.github.com';
  var API_VERSION = '2022-11-28';
  var ONE_MB = 1024 * 1024;
  var configPromise = null;

  function savedToken(token) {
    return token === undefined && global.SSBAuth ? global.SSBAuth.getToken() : token;
  }

  function apiUrl(path) {
    return API_BASE + '/' + String(path || '').replace(/^\/+/, '');
  }

  function repoPath(repo) {
    var parts = String(repo || '').split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error('仓库格式应为 owner/repo：' + (repo || '未配置'));
    }
    return parts.map(encodeURIComponent).join('/');
  }

  function filePath(path) {
    return String(path || '').split('/').map(encodeURIComponent).join('/');
  }

  function makeHeaders(token, extra, hasBody) {
    var headers = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': API_VERSION
    };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (hasBody) headers['Content-Type'] = 'application/json';
    Object.keys(extra || {}).forEach(function (key) {
      headers[key] = extra[key];
    });
    return headers;
  }

  function githubError(res, data) {
    var detail = data && data.message ? data.message : (res.statusText || '请求失败');
    var err = new Error('请求失败（' + res.status + '）：' + detail);
    err.status = res.status;
    err.data = data;
    return err;
  }

  function parseText(text) {
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (_) {
      return { message: text };
    }
  }

  async function request(path, options, token) {
    options = options || {};
    token = savedToken(token);
    var hasBody = options.body !== undefined && options.body !== null;
    var body = options.body;
    if (hasBody && typeof body !== 'string') body = JSON.stringify(body);

    var fetchOptions = Object.assign({}, options, {
      headers: makeHeaders(token, options.headers, hasBody)
    });
    if (hasBody) fetchOptions.body = body;
    else delete fetchOptions.body;

    var res = await fetch(apiUrl(path), fetchOptions);
    if (res.status === 204) return null;
    var data = parseText(await res.text());
    if (!res.ok) throw githubError(res, data);
    return data;
  }

  /* 配置文件固定从站点 /admin/config.json 读取，登录页与后台页共用。 */
  function loadConfig() {
    if (configPromise) return configPromise;
    configPromise = fetch('/admin/config.json', {
      cache: 'no-cache',
      credentials: 'same-origin'
    }).then(async function (res) {
      if (!res.ok) {
        var err = new Error('读取后台配置失败（HTTP ' + res.status + '）');
        err.status = res.status;
        throw err;
      }
      return res.json();
    }).catch(function (err) {
      configPromise = null;
      throw err;
    });
    return configPromise;
  }

  async function checkBranch(repo, branch, token) {
    try {
      await getHead(repo, branch, token);
    } catch (err) {
      if (err.status === 404) {
        var missing = new Error('配置的分支不可用，或当前账号无权访问');
        missing.status = 404;
        throw missing;
      }
      throw err;
    }
  }

  /* 登录必须同时证明：凭据有效、仓库可写、仓库私有、配置分支存在。 */
  async function validateAccess(config, token) {
    token = savedToken(token);
    if (!token) throw new Error('请输入账号');

    if (!config || typeof config.repo !== 'string' || !config.repo.trim() ||
        typeof config.branch !== 'string' || !config.branch.trim()) {
      throw new Error('系统配置不完整，请联系管理员');
    }

    var results = await Promise.all([
      request('/user', {}, token),
      request('/repos/' + repoPath(config.repo), {}, token)
    ]);
    var user = results[0];
    var repo = results[1];

    if (!repo.permissions || repo.permissions.push !== true) {
      throw new Error('当前账号没有写入权限');
    }
    if (repo.private !== true) {
      throw new Error('仓库配置无效，请联系管理员');
    }

    await checkBranch(config.repo, config.branch, token);
    return { user: user, repo: repo };
  }

  function decodeBase64Utf8(content) {
    var binary = atob(String(content || '').replace(/\s/g, ''));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    if (typeof TextDecoder === 'function') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    return decodeURIComponent(escape(binary));
  }

  function contentsPath(repo, branch, path) {
    return '/repos/' + repoPath(repo) + '/contents/' + filePath(path) +
      '?ref=' + encodeURIComponent(branch);
  }

  async function readRaw(path, token, sha) {
    token = savedToken(token);
    var res = await fetch(apiUrl(path), {
      headers: makeHeaders(token, { 'Accept': 'application/vnd.github.raw' }, false)
    });
    if (res.status === 404) return null;
    var text = await res.text();
    if (!res.ok) throw githubError(res, parseText(text));
    return { text: text, sha: sha || null };
  }

  async function readFile(repo, branch, path, token) {
    token = savedToken(token);
    var url = contentsPath(repo, branch, path);
    var data;
    try {
      data = await request(url, {}, token);
    } catch (err) {
      if (err.status === 404) return null;
      if (err.status === 403) return readRaw(url, token, null);
      throw err;
    }

    if (!data || Array.isArray(data) || (data.type && data.type !== 'file')) {
      throw new Error('请求路径不是文件：' + path);
    }
    if (data.size > ONE_MB || data.encoding === 'none') {
      return readRaw(url, token, data.sha || null);
    }
    if (data.encoding === 'base64') {
      return { text: decodeBase64Utf8(data.content), sha: data.sha || null };
    }
    return {
      text: typeof data.content === 'string' ? data.content : '',
      sha: data.sha || null
    };
  }

  async function fileExists(repo, branch, path, token) {
    try {
      await request(contentsPath(repo, branch, path), {}, savedToken(token));
      return true;
    } catch (err) {
      if (err.status === 404) return false;
      throw err;
    }
  }

  async function getHead(repo, branch, token) {
    var ref = await request(
      '/repos/' + repoPath(repo) + '/git/ref/heads/' + encodeURIComponent(branch),
      {},
      savedToken(token)
    );
    return ref.object && ref.object.sha;
  }

  function conflictError(remoteHead) {
    var err = new Error('远端分支已更新，请刷新后重试');
    err.code = 'CONFLICT';
    if (remoteHead) err.remoteHead = remoteHead;
    return err;
  }

  /* 多个文件共用 blobs → tree → commit → ref 流程，只产生一个提交。
     expectedHead 防止基于旧快照覆盖他人提交；ref 更新绝不使用 force。 */
  async function commitFiles(repo, branch, files, deletes, message, token, expectedHead) {
    token = savedToken(token);
    files = files || [];
    deletes = deletes || [];
    var base = '/repos/' + repoPath(repo);
    var currentHead = await getHead(repo, branch, token);

    if (expectedHead !== undefined && expectedHead !== null && expectedHead !== currentHead) {
      throw conflictError(currentHead);
    }

    var parent = await request(base + '/git/commits/' + currentHead, {}, token);
    var entries = await Promise.all(files.map(async function (file) {
      var sha = file.sha;
      if (!sha) {
        var blob = await request(base + '/git/blobs', {
          method: 'POST',
          body: {
            content: file.content,
            encoding: file.encoding || 'utf-8'
          }
        }, token);
        sha = blob.sha;
      }
      return {
        path: file.path,
        mode: file.mode || '100644',
        type: 'blob',
        sha: sha
      };
    }));

    deletes.forEach(function (item) {
      entries.push({
        path: typeof item === 'string' ? item : item.path,
        mode: '100644',
        type: 'blob',
        sha: null
      });
    });

    var tree = await request(base + '/git/trees', {
      method: 'POST',
      body: { base_tree: parent.tree.sha, tree: entries }
    }, token);
    var commit = await request(base + '/git/commits', {
      method: 'POST',
      body: { message: message, tree: tree.sha, parents: [currentHead] }
    }, token);

    try {
      await request(base + '/git/refs/heads/' + encodeURIComponent(branch), {
        method: 'PATCH',
        body: { sha: commit.sha, force: false }
      }, token);
    } catch (err) {
      if (err.status === 422) throw conflictError();
      throw err;
    }
    return { commitSha: commit.sha, treeSha: tree.sha, commit: commit };
  }

  global.SSBGitHub = {
    loadConfig: loadConfig,
    request: request,
    validateAccess: validateAccess,
    readFile: readFile,
    fileExists: fileExists,
    getHead: getHead,
    commitFiles: commitFiles
  };
})(window);
