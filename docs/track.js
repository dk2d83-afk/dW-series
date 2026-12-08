/*! dW 홈페이지 방문·다운로드 집계 v1.0.0  (만든 사람: 도희아빠)
    - 페이지를 열면 visit, 다운로드/플레이스토어/외부 링크를 누르면 download 를 비동기로 보냅니다.
    - 페이지 표시·다운로드를 0.1초도 막지 않습니다(navigator.sendBeacon → fetch keepalive).
    - IP·계정·연락처 같은 개인정보는 보내지 않습니다. localStorage 의 익명 방문자ID 만 씁니다. */
(function () {
  'use strict';
  var EP = 'https://script.google.com/macros/s/AKfycbyqAVBlvT8X30fHV_uVr1jnCcvUunD0g0JjcXUOkrzQPzlCLrnL6U-DkQm6E0zSz1be4A/exec';
  var LOC = window.location;
  var UA = navigator.userAgent || '';

  // 개발용(내 PC 파일·로컬 서버)에서는 아무것도 보내지 않습니다.
  if (LOC.protocol === 'file:' || /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(LOC.hostname)) return;

  var SITE = (function () {
    var h = (LOC.hostname || '').toLowerCase();
    var p = LOC.pathname || '/';
    if (/(^|\.)dwcalendarplus\.com$/.test(h)) return 'dwcalendarplus.com';
    if (/^\/dW-series\/vip(\/|$)/i.test(p) || /^\/vip(\/|$)/i.test(p)) return 'dW-series VIP';
    return 'dW-series';
  })();

  // dW-series 는 저장소 주소(/dW-series/)를 빼고 / , /vip/ 처럼 보기 좋게 남깁니다.
  function pagePath() {
    var p = LOC.pathname || '/';
    if (SITE !== 'dwcalendarplus.com') p = p.replace(/^\/dW-series/i, '') || '/';
    return p + (LOC.hash || '');
  }

  function device() {
    if (/iPad|Tablet|PlayBook|Silk|Kindle|(Android(?!.*Mobile))/i.test(UA)) return '태블릿';
    if (/Mobi|iPhone|iPod|Android|Windows Phone|IEMobile|Opera Mini/i.test(UA)) return '모바일';
    return 'PC';
  }

  function osName() {
    if (/Android/i.test(UA)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(UA)) return 'iOS';
    if (/Windows/i.test(UA)) return 'Windows';
    if (/Mac OS X|Macintosh/i.test(UA)) return 'macOS';
    if (/CrOS/i.test(UA)) return 'ChromeOS';
    if (/Linux/i.test(UA)) return 'Linux';
    return '기타';
  }

  function browserName() {
    if (/KAKAOTALK/i.test(UA)) return '카카오톡 인앱';
    if (/NAVER\(inapp/i.test(UA)) return '네이버 인앱';
    if (/Instagram/i.test(UA)) return '인스타그램 인앱';
    if (/FBAN|FBAV/i.test(UA)) return '페이스북 인앱';
    if (/DaumApps/i.test(UA)) return '다음 인앱';
    if (/SamsungBrowser/i.test(UA)) return 'Samsung Internet';
    if (/Whale/i.test(UA)) return 'Whale';
    if (/Edg\//i.test(UA)) return 'Edge';
    if (/OPR\/|Opera/i.test(UA)) return 'Opera';
    if (/Firefox|FxiOS/i.test(UA)) return 'Firefox';
    if (/Chrome|CriOS/i.test(UA)) return 'Chrome';
    if (/Safari/i.test(UA)) return 'Safari';
    return '기타';
  }

  function mapSource(x) {
    x = String(x || '').toLowerCase();
    if (!x) return '직접접속';
    if (/google|googleusercontent|g\.co\//.test(x)) return '구글';
    if (/naver/.test(x)) return '네이버';
    if (/daum|search\.daum/.test(x)) return '다음';
    if (/kakao|kakaotalk|kakao\.com/.test(x)) return '카카오톡';
    if (/instagram/.test(x)) return '인스타그램';
    if (/youtube|youtu\.be/.test(x)) return '유튜브';
    if (/github/.test(x)) return 'GitHub';
    if (/bing/.test(x)) return '빙';
    if (/facebook|fb\.com|fb\.me/.test(x)) return '페이스북';
    if (/twitter|t\.co|(^|\.)x\.com/.test(x)) return 'X';
    if (/threads/.test(x)) return '스레드';
    if (/band\.us/.test(x)) return '밴드';
    if (/nate/.test(x)) return '네이트';
    if (/dcinside/.test(x)) return '디시인사이드';
    if (/tistory|brunch/.test(x)) return '블로그';
    if (/cafe24|smartstore/.test(x)) return '쇼핑몰';
    return '기타';
  }

  function params() {
    var out = {};
    try {
      (LOC.search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
        if (!kv) return;
        var i = kv.indexOf('=');
        var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)).toLowerCase();
        out[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
      });
    } catch (e) { }
    return out;
  }

  function source() {
    var q = params();
    var ref = document.referrer || '';
    var host = '';
    try { host = ref ? new URL(ref).hostname.toLowerCase().replace(/^www\./, '') : ''; } catch (e) { }
    var utm = [];
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) {
      if (q[k]) utm.push(k + '=' + q[k]);
    });
    var key = (q['utm_source'] || '') || host || '';
    var detail = utm.length ? utm.join('&').slice(0, 300) : (ref ? ref.slice(0, 300) : '');
    return { src: mapSource(key), detail: detail };
  }

  var vid = '', isNew = '신규';
  try { vid = localStorage.getItem('dw_vid') || ''; } catch (e) { }
  if (vid) { isNew = '재방문'; }
  else {
    vid = 'v' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem('dw_vid', vid); } catch (e) { }
  }

  function send(obj) {
    var body;
    try { body = JSON.stringify(obj); } catch (e) { return; }
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(EP, blob)) return;
      }
    } catch (e) { }
    try {
      fetch(EP, {
        method: 'POST', mode: 'no-cors', keepalive: true, cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: body
      });
    } catch (e) { }
  }

  // ── 1) 페이지 방문 ──────────────────────────────────────────────
  (function () {
    var s = source();
    send({
      kind: 'visit',
      site: SITE,
      path: pagePath(),
      src: s.src,
      detail: s.detail,
      dev: device(),
      os: osName(),
      br: browserName(),
      scr: (window.screen ? screen.width + 'x' + screen.height : ''),
      lang: navigator.language || '',
      vid: vid,
      isNew: isNew,
      title: (document.title || '').slice(0, 200)
    });
  })();

  // ── 2) 다운로드·플레이스토어·외부 링크 클릭 ─────────────────────
  var KNOWN = ['dW_Calendar+', 'dW_Calendar', 'dW_Bluetalk', 'dW_Eartube', 'dW_Slim', 'dW_Rotation',
    'dW_Mirror', 'dW_down', 'dW_PTalk', 'dW_Trans', 'dW_hwPDF', 'dW_capture', 'dW_zip',
    'dW_viewer', 'dW_image_edit', 'dW_users', 'dW_update', 'dW_voice'];
  var PKG = {
    'com.dw.calendar': 'dW_Calendar+', 'com.dw.calendar.release': 'dW_Calendar',
    'com.dw.bluetalk': 'dW_Bluetalk', 'com.dw.music': 'dW_Eartube', 'com.dw.slim': 'dW_Slim',
    'com.dw.rotation': 'dW_Rotation', 'com.dw.mirror': 'dW_Mirror', 'com.dw.down': 'dW_down',
    'com.dw.users': 'dW_users', 'com.dw.ptalk': 'dW_PTalk'
  };

  function appOf(a, url) {
    var d = (a.getAttribute('data-app') || '').trim();
    if (d) return d.slice(0, 40);
    var m = url.match(/[?&]id=([\w.]+)/);
    if (m && PKG[m[1]]) return PKG[m[1]];
    var f = a.getAttribute('download') || url.split('#')[0].split('?')[0].split('/').pop() || '';
    var low = f.toLowerCase(), hit = '';
    for (var i = 0; i < KNOWN.length; i++) {
      if (low.indexOf(KNOWN[i].toLowerCase()) === 0) { hit = KNOWN[i]; break; }
    }
    if (hit) return hit;
    if (/\.zip$/i.test(f)) return 'PC 도구';
    return '기타';
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target;
    while (el && el !== document && !(el.tagName === 'A')) el = el.parentElement;
    if (!el || el.tagName !== 'A') return;
    var url = el.getAttribute('href') || '';
    if (!url || url.charAt(0) === '#' || /^(javascript|mailto|tel):/i.test(url)) return;

    var abs = el.href || url;
    var act = '';
    if (/play\.google\.com/i.test(abs)) act = 'Play스토어';
    else if (/\.(apk|aab|zip|exe|msi|7z|tar|gz)(\?|#|$)/i.test(abs)) act = '다운로드';
    else if (/^https?:\/\//i.test(abs) && abs.indexOf(LOC.origin + '/') !== 0 && abs.indexOf(LOC.origin) !== 0) act = '외부링크';
    if (!act) return;

    var btn = '';
    if (act === '다운로드') btn = el.getAttribute('download') || abs.split('#')[0].split('?')[0].split('/').pop();
    else if (act === 'Play스토어') { var pm = abs.match(/[?&]id=([\w.]+)/); btn = 'Play: ' + (pm ? pm[1] : 'store'); }
    else btn = abs.replace(/^https?:\/\//, '').slice(0, 200);

    var s = source();
    send({
      kind: 'download',
      site: SITE,
      app: appOf(el, abs),
      btn: String(btn || '').slice(0, 240),
      act: act,
      dev: device(),
      os: osName(),
      src: s.src,
      vid: vid,
      br: browserName()
    });
  }, true);
})();
