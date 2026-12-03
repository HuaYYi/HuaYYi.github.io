/* ============================================================
   htpasswd.js —— 本地生成 htpasswd 条目（SHA-1 / apr1-MD5 / 明文）
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var APR1_CHARS = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

  var lastLine = '';

  function rotl32(value, shift) {
    return ((value << shift) | (value >>> (32 - shift))) | 0;
  }

  /* ---------- MD5 ---------- */
  function md5Bytes(bytes) {
    var shifts = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ];
    var K = new Array(64);
    var i;
    for (i = 0; i < 64; i += 1) {
      K[i] = (Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    }

    var length = bytes.length;
    var blocks = ((length + 8) >>> 6) + 1;
    var words = new Array(blocks * 16);
    for (i = 0; i < words.length; i += 1) words[i] = 0;
    for (i = 0; i < length; i += 1) {
      words[i >> 2] |= bytes[i] << ((i % 4) * 8);
    }
    words[length >> 2] |= 0x80 << ((length % 4) * 8);
    words[blocks * 16 - 2] = (length * 8) | 0;
    words[blocks * 16 - 1] = Math.floor(length / 536870912) | 0;

    var a0 = 0x67452301;
    var b0 = 0xefcdab89 | 0;
    var c0 = 0x98badcfe | 0;
    var d0 = 0x10325476;

    for (var offset = 0; offset < words.length; offset += 16) {
      var a = a0;
      var b = b0;
      var c = c0;
      var d = d0;

      for (i = 0; i < 64; i += 1) {
        var f;
        var g;
        if (i < 16) {
          f = (b & c) | (~b & d);
          g = i;
        } else if (i < 32) {
          f = (d & b) | (~d & c);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          f = b ^ c ^ d;
          g = (3 * i + 5) % 16;
        } else {
          f = c ^ (b | ~d);
          g = (7 * i) % 16;
        }

        var temp = d;
        d = c;
        c = b;
        var sum = (a + f + K[i] + words[offset + g]) | 0;
        b = (b + ((sum << shifts[i]) | (sum >>> (32 - shifts[i])))) | 0;
        a = temp;
      }

      a0 = (a0 + a) | 0;
      b0 = (b0 + b) | 0;
      c0 = (c0 + c) | 0;
      d0 = (d0 + d) | 0;
    }

    var out = [];
    [a0, b0, c0, d0].forEach(function (value) {
      out.push(value & 0xff);
      out.push((value >>> 8) & 0xff);
      out.push((value >>> 16) & 0xff);
      out.push((value >>> 24) & 0xff);
    });
    return out;
  }

  /* ---------- SHA-1 ---------- */
  function sha1Bytes(bytes) {
    var length = bytes.length;
    var blocks = ((length + 8) >>> 6) + 1;
    var words = new Array(blocks * 16);
    var i;
    for (i = 0; i < words.length; i += 1) words[i] = 0;
    for (i = 0; i < length; i += 1) {
      words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    }
    words[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
    words[blocks * 16 - 2] = Math.floor(length / 536870912) | 0;
    words[blocks * 16 - 1] = (length * 8) | 0;

    var h0 = 0x67452301;
    var h1 = 0xefcdab89 | 0;
    var h2 = 0x98badcfe | 0;
    var h3 = 0x10325476;
    var h4 = 0xc3d2e1f0 | 0;
    var w = new Array(80);

    for (var offset = 0; offset < words.length; offset += 16) {
      for (i = 0; i < 16; i += 1) w[i] = words[offset + i];
      for (i = 16; i < 80; i += 1) {
        w[i] = rotl32(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      }

      var a = h0;
      var b = h1;
      var c = h2;
      var d = h3;
      var e = h4;

      for (i = 0; i < 80; i += 1) {
        var f;
        var k;
        if (i < 20) {
          f = (b & c) | (~b & d);
          k = 0x5a827999;
        } else if (i < 40) {
          f = b ^ c ^ d;
          k = 0x6ed9eba1;
        } else if (i < 60) {
          f = (b & c) | (b & d) | (c & d);
          k = 0x8f1bbcdc;
        } else {
          f = b ^ c ^ d;
          k = 0xca62c1d6;
        }
        var temp = (rotl32(a, 5) + f + e + k + w[i]) | 0;
        e = d;
        d = c;
        c = rotl32(b, 30);
        b = a;
        a = temp;
      }

      h0 = (h0 + a) | 0;
      h1 = (h1 + b) | 0;
      h2 = (h2 + c) | 0;
      h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0;
    }

    var out = [];
    [h0, h1, h2, h3, h4].forEach(function (value) {
      out.push((value >>> 24) & 0xff);
      out.push((value >>> 16) & 0xff);
      out.push((value >>> 8) & 0xff);
      out.push(value & 0xff);
    });
    return out;
  }

  function utf8Bytes(text) {
    var out = [];
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
        var next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          var cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          out.push(
            0xf0 | (cp >> 18),
            0x80 | ((cp >> 12) & 0x3f),
            0x80 | ((cp >> 6) & 0x3f),
            0x80 | (cp & 0x3f)
          );
          i += 1;
        } else {
          out.push(0xef, 0xbf, 0xbd);
        }
      } else {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    return out;
  }

  function bytesToStr(bytes) {
    var text = '';
    for (var i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
    return text;
  }

  function strToBytes(text) {
    var out = [];
    for (var i = 0; i < text.length; i += 1) out.push(text.charCodeAt(i) & 0xff);
    return out;
  }

  function base64(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var byte1 = bytes[i];
      var has2 = i + 1 < bytes.length;
      var has3 = i + 2 < bytes.length;
      var byte2 = has2 ? bytes[i + 1] : 0;
      var byte3 = has3 ? bytes[i + 2] : 0;
      out += BASE64_CHARS.charAt(byte1 >> 2);
      out += BASE64_CHARS.charAt(((byte1 & 3) << 4) | (byte2 >> 4));
      out += has2 ? BASE64_CHARS.charAt(((byte2 & 15) << 2) | (byte3 >> 6)) : '=';
      out += has3 ? BASE64_CHARS.charAt(byte3 & 63) : '=';
    }
    return out;
  }

  function to64(value, count) {
    var out = '';
    while (count > 0) {
      count -= 1;
      out += APR1_CHARS.charAt(value & 0x3f);
      value = Math.floor(value / 64);
    }
    return out;
  }

  function md5OfBinary(binary) {
    return bytesToStr(md5Bytes(strToBytes(binary)));
  }

  function apr1(password, salt) {
    var magic = '$apr1$';
    var p = bytesToStr(utf8Bytes(password));
    var apsalt = String(salt || '').slice(0, 8);

    var ctx = p + magic + apsalt;
    var final = md5OfBinary(p + apsalt + p);

    for (var pl = p.length; pl > 0; pl -= 16) {
      ctx += final.slice(0, pl > 16 ? 16 : pl);
    }

    for (var i = p.length; i; i >>= 1) {
      ctx += (i & 1) ? '\0' : p.charAt(0);
    }

    final = md5OfBinary(ctx);

    for (i = 0; i < 1000; i += 1) {
      var round = '';
      if (i & 1) round += p;
      else round += final;
      if (i % 3) round += apsalt;
      if (i % 7) round += p;
      if (i & 1) round += final;
      else round += p;
      final = md5OfBinary(round);
    }

    var bytes = strToBytes(final);
    var result = magic + apsalt + '$';
    result += to64((bytes[0] << 16) | (bytes[6] << 8) | bytes[12], 4);
    result += to64((bytes[1] << 16) | (bytes[7] << 8) | bytes[13], 4);
    result += to64((bytes[2] << 16) | (bytes[8] << 8) | bytes[14], 4);
    result += to64((bytes[3] << 16) | (bytes[9] << 8) | bytes[15], 4);
    result += to64((bytes[4] << 16) | (bytes[10] << 8) | bytes[5], 4);
    result += to64(bytes[11], 2);
    return result;
  }

  function randomSalt() {
    var chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789./';
    var out = '';
    var i;
    if (window.crypto && window.crypto.getRandomValues) {
      var buffer = new Uint8Array(8);
      window.crypto.getRandomValues(buffer);
      for (i = 0; i < 8; i += 1) out += chars.charAt(buffer[i] % chars.length);
    } else {
      for (i = 0; i < 8; i += 1) out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function showError(message) {
    $('hp-error').textContent = message;
    $('hp-error').classList.remove('hidden');
    $('hp-result').classList.add('hidden');
  }

  function clearError() {
    $('hp-error').classList.add('hidden');
    $('hp-error').textContent = '';
  }

  function generate() {
    var user = $('hp-user').value.trim();
    var password = $('hp-pass').value;
    var algo = $('hp-algo').value;

    if (!user) {
      showError('请输入用户名');
      return;
    }
    if (user.indexOf(':') !== -1) {
      showError('用户名不能包含冒号（:）');
      return;
    }
    if (user.indexOf('\n') !== -1) {
      showError('用户名不能包含换行');
      return;
    }
    if (!password) {
      showError('请输入密码');
      return;
    }
    if (/[\r\n]/.test(password)) {
      showError('密码不能包含换行');
      return;
    }

    clearError();
    var hash;
    var desc;

    if (algo === 'sha1') {
      hash = '{SHA}' + base64(sha1Bytes(utf8Bytes(password)));
      desc = 'SHA-1 摘要，适配 Apache mod_authn_file（{SHA} 格式）。';
    } else if (algo === 'apr1') {
      var salt = $('hp-salt').value.trim();
      if (salt && !/^[a-zA-Z0-9.\/]+$/.test(salt)) {
        showError('盐只能包含字母、数字、点（.）和斜杠（/）');
        return;
      }
      if (!salt) salt = randomSalt();
      salt = salt.slice(0, 8);
      $('hp-salt').value = salt;
      hash = apr1(password, salt);
      desc = 'apr1-MD5 摘要（$apr1$ 格式），Salt：' + salt + '。';
    } else {
      hash = password;
      desc = '明文密码，仅建议在本地测试中使用，请勿用于生产环境。';
    }

    lastLine = user + ':' + hash;
    $('hp-output').innerHTML = '<span class="hp-user">' + UI.esc(user) + '</span>:' + UI.esc(hash);
    $('hp-desc').textContent = desc;
    $('hp-result').classList.remove('hidden');
    UI.toast('已生成');
  }

  function copyText(text) {
    if (!text) {
      UI.toast('请先生成条目');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制');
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
      UI.toast('已复制');
    } catch (err) {
      UI.toast('复制失败，请手动选择复制');
    }
    document.body.removeChild(area);
  }

  $('hp-algo').addEventListener('change', function () {
    var isApr1 = $('hp-algo').value === 'apr1';
    $('hp-salt-field').classList.toggle('hidden', !isApr1);
    clearError();
  });

  $('hp-gen').addEventListener('click', generate);
  $('hp-copy').addEventListener('click', function () { copyText(lastLine); });
  $('hp-clear').addEventListener('click', function () {
    $('hp-user').value = '';
    $('hp-pass').value = '';
    $('hp-salt').value = '';
    lastLine = '';
    clearError();
    $('hp-result').classList.add('hidden');
  });
  $('hp-pass').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') generate();
  });
  $('hp-user').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') $('hp-pass').focus();
  });
})();
