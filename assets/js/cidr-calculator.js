/* ============================================================
   cidr-calculator.js —— IPv4 CIDR 计算
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var ipInput = $('cd-ip');
  var prefixInput = $('cd-prefix');
  var errorBox = $('cd-error');
  var specialBox = $('cd-special');
  var binaryBody = $('cd-binary');

  var fields = {
    network: $('cd-network'),
    broadcast: $('cd-broadcast'),
    mask: $('cd-mask'),
    wildcard: $('cd-wildcard'),
    range: $('cd-range'),
    total: $('cd-total'),
    hosts: $('cd-hosts')
  };

  function parseIpv4(text) {
    var parts = String(text).trim().split('.');
    if (parts.length !== 4) return null;
    var nums = [];
    for (var i = 0; i < 4; i += 1) {
      if (!/^\d{1,3}$/.test(parts[i])) return null;
      var n = Number(parts[i]);
      if (n > 255) return null;
      nums.push(n);
    }
    return ((nums[0] * 16777216) + (nums[1] * 65536) + (nums[2] * 256) + nums[3]);
  }

  function intToIp(value) {
    var n = value >>> 0;
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  }

  function maskFor(prefix) {
    return prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
  }

  function prefixFromMask(text) {
    var mask = parseIpv4(text);
    if (mask === null) return null;
    var prefix = 0;
    for (var i = 31; i >= 0; i -= 1) {
      if ((mask >>> i) & 1) prefix += 1;
      else break;
    }
    if (prefix === 0) return mask === 0 ? 0 : null;
    return mask === maskFor(prefix) ? prefix : null;
  }

  function binary(n) {
    var s = '';
    var v = n >>> 0;
    for (var i = 31; i >= 0; i -= 1) {
      s += String((v >>> i) & 1);
      if (i % 8 === 0 && i !== 0) s += '.';
    }
    return s;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function clearFacts() {
    for (var key in fields) {
      if (fields.hasOwnProperty(key)) fields[key].textContent = '—';
    }
    binaryBody.innerHTML = '';
    specialBox.classList.add('hidden');
  }

  function readPrefix() {
    var raw = String(prefixInput.value).trim();
    if (!/^\d{1,2}$/.test(raw)) return null;
    var prefix = Number(raw);
    return prefix >= 0 && prefix <= 32 ? prefix : null;
  }

  function update() {
    var ipRaw = String(ipInput.value).trim();
    var ipText = ipRaw;
    var prefix = null;
    var prefixInvalid = false;
    var slash = ipRaw.indexOf('/');

    if (slash !== -1) {
      ipText = ipRaw.slice(0, slash).trim();
      var tail = ipRaw.slice(slash + 1).trim();
      if (/^\d{1,2}$/.test(tail)) {
        prefix = Number(tail);
        if (prefix > 32) prefixInvalid = true;
      } else if (tail.indexOf('.') !== -1) {
        prefix = prefixFromMask(tail);
        if (prefix === null) prefixInvalid = true;
      } else {
        prefixInvalid = true;
      }
    }

    if (prefixInvalid) {
      showError('斜杠后的前缀必须是 0–32，或 255.255.255.0 形式的掩码');
      clearFacts();
      return;
    }

    if (prefix === null) prefix = readPrefix();

    if (!ipRaw) {
      clearError();
      clearFacts();
      return;
    }

    var ip = parseIpv4(ipText);
    if (ip === null) {
      showError('IPv4 地址格式无效，应为 4 段 0–255 的数字，例如 192.168.1.10');
      clearFacts();
      return;
    }

    if (prefix === null) {
      showError('前缀长度无效，请输入 0–32 的整数');
      clearFacts();
      return;
    }

    clearError();

    var mask = maskFor(prefix);
    var network = (ip & mask) >>> 0;
    var broadcast = (network | (~mask >>> 0)) >>> 0;
    var wildcard = (~mask) >>> 0;
    var total = Math.pow(2, 32 - prefix);
    var hostMin;
    var hostMax;
    var hostCount;

    if (prefix <= 30) {
      hostMin = network + 1;
      hostMax = broadcast - 1;
      hostCount = total - 2;
    } else if (prefix === 31) {
      hostMin = network;
      hostMax = broadcast;
      hostCount = 2;
    } else {
      hostMin = ip;
      hostMax = ip;
      hostCount = 1;
    }

    fields.network.textContent = intToIp(network) + '/' + prefix;
    fields.broadcast.textContent = intToIp(broadcast);
    fields.mask.textContent = intToIp(mask);
    fields.wildcard.textContent = intToIp(wildcard);
    fields.range.textContent = intToIp(hostMin) + ' – ' + intToIp(hostMax);
    fields.total.textContent = String(total);
    fields.hosts.textContent = String(hostCount);

    var rows = [
      ['IP 地址', ip],
      ['网络地址', network],
      ['广播地址', broadcast],
      ['子网掩码', mask],
      ['反掩码', wildcard]
    ];
    var html = '';
    for (var i = 0; i < rows.length; i += 1) {
      html += '<tr><td>' + rows[i][0] + '</td><td>' + binary(rows[i][1]) + '</td></tr>';
    }
    binaryBody.innerHTML = html;

    if (prefix === 31) {
      specialBox.textContent = '当前为 /31：两个地址都用作主机地址（点对点链路）。';
      specialBox.classList.remove('hidden');
    } else if (prefix === 32) {
      specialBox.textContent = '当前为 /32：仅表示一个主机地址。';
      specialBox.classList.remove('hidden');
    } else {
      specialBox.classList.add('hidden');
      specialBox.textContent = '';
    }
  }

  ipInput.addEventListener('input', update);
  prefixInput.addEventListener('input', update);

  /* 失焦时把「IP/前缀」拆到两个输入框，便于继续修改 */
  ipInput.addEventListener('blur', function () {
    var raw = String(ipInput.value).trim();
    var slash = raw.indexOf('/');
    if (slash === -1) return;
    var ipText = raw.slice(0, slash).trim();
    var tail = raw.slice(slash + 1).trim();
    var prefix = null;
    if (/^\d{1,2}$/.test(tail)) {
      var n = Number(tail);
      if (n <= 32) prefix = n;
    } else if (tail.indexOf('.') !== -1) {
      prefix = prefixFromMask(tail);
    }
    if (prefix !== null && parseIpv4(ipText) !== null) {
      ipInput.value = ipText;
      prefixInput.value = String(prefix);
      update();
    }
  });

  update();
})();
