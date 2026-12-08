/* ==========================================================================
   contact.html — call sheet form. Builds a mail draft (mailto) or copies the
   text for a DM. Nothing is sent or stored by this page.
   ========================================================================== */
(function () {
  'use strict';

  var MAIL = 'j.ajbj4@gmail.com';
  var doc = document;
  var root = doc.documentElement;
  var $ = function (s, el) { return (el || doc).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); };
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('reduced'); } catch (e) { /* ignore */ }

  /* ---------- nav: compact on scroll + mobile menu ---------- */
  var nav = $('#siteNav');
  var toggle = $('.nav__toggle');
  function onScroll() { if (nav) nav.classList.toggle('is-compact', window.scrollY > 24); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  function setMenu(open) {
    doc.body.classList.toggle('menu-open', open);
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    }
  }
  if (toggle) toggle.addEventListener('click', function () { setMenu(!doc.body.classList.contains('menu-open')); });
  $$('#siteMenu a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });

  /* ---------- form ---------- */
  var form = $('#cs-form');
  if (!form) return;
  var f = {
    name: $('#cs-name'), org: $('#cs-org'), tel: $('#cs-tel'), telWrap: $('#cs-tel-wrap'),
    budget: $('#cs-budget'), when: $('#cs-when'), body: $('#cs-body')
  };
  var pv = {
    root: $('.pv'), subject: $('[data-pv-subject]'), body: $('[data-pv-body]'), count: $('[data-pv-count]'),
    meter: $('[data-pv-meter]'), fill: $('[data-pv-fill]')
  };
  var after = $('#cs-after');
  var afterText = $('#cs-after-text');

  var now = new Date();
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var dateEl = $('[data-cs-date]');
  if (dateEl) dateEl.textContent = now.getFullYear() + '.' + pad(now.getMonth() + 1) + '.' + pad(now.getDate());
  var noEl = $('[data-cs-no]');
  if (noEl) noEl.textContent = 'No.' + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes());

  /* ?topic= from the CTA that brought the visitor here */
  var TOPICS = {
    light: { label: 'TikTok運用おまかせプラン（ライト）', kind: ['TikTok運用おまかせプラン'], where: ['TikTok'], budget: '月額プランで考えたい' },
    standard: { label: 'TikTok運用おまかせプラン（スタンダード）', kind: ['TikTok運用おまかせプラン'], where: ['TikTok'], budget: '月額プランで考えたい' },
    premium: { label: 'TikTok運用おまかせプラン（プレミアム）', kind: ['TikTok運用おまかせプラン'], where: ['TikTok'], budget: '月額プランで考えたい' },
    custom: { label: '単発のご依頼', kind: [] },
    signage: { label: '動画看板・動画POP', kind: ['動画看板・動画POP'], where: ['店頭・展示会'] },
    web3d: { label: 'Web・3D', kind: ['Web・3D'], where: ['Webサイト'] },
    ai: { label: 'AI広告メディア支援', kind: ['生成AI × 映像制作'] }
  };
  var topic = null;
  try { topic = TOPICS[new URLSearchParams(location.search).get('topic')] || null; } catch (e) { topic = null; }
  if (topic) {
    (topic.kind || []).forEach(function (v) { var el = form.querySelector('input[name="kind"][value="' + v + '"]'); if (el) el.checked = true; });
    (topic.where || []).forEach(function (v) { var el = form.querySelector('input[name="where"][value="' + v + '"]'); if (el) el.checked = true; });
    if (topic.budget) f.budget.value = topic.budget;
  }

  function checked(name) { return $$('input[name="' + name + '"]:checked', form).map(function (i) { return i.value; }); }
  function reply() { var r = form.querySelector('input[name="reply"]:checked'); return r ? r.value : 'メール'; }

  function data() {
    return {
      kind: checked('kind'), where: checked('where'), reply: reply(),
      name: f.name.value.trim(), org: f.org.value.trim(), tel: f.tel.value.trim(),
      budget: f.budget.value, when: f.when.value, body: f.body.value.trim()
    };
  }

  function subject(d) {
    var what = topic ? topic.label : (d.kind.length && d.kind[0] !== 'まだ決まっていない' ? d.kind[0] + (d.kind.length > 1 ? 'ほか' : '') : '動画制作');
    return '【ドーガづくり】' + what + 'のご相談' + (d.name ? '（' + (d.org ? d.org + ' ' : '') + d.name + '様）' : '');
  }

  function lines(d) {
    var dash = '—';
    return [
      ['お名前', d.name || dash],
      ['会社名・店舗名', d.org || dash],
      ['ご希望の連絡方法', d.reply + (d.reply === '電話' && d.tel ? '（' + d.tel + '）' : '')],
      ['ご相談の種類', d.kind.length ? d.kind.join('、') : dash],
      ['使いたい場所', d.where.length ? d.where.join('、') : dash],
      ['ご予算の目安', d.budget || dash],
      ['ご希望の時期', d.when || dash]
    ];
  }

  function text(d) {
    var out = ['ドーガづくり 和田様', '', 'ホームページのお問い合わせページから連絡しました。', ''];
    if (topic) out.push('■ きっかけ：' + topic.label + 'について', '');
    lines(d).forEach(function (l) { out.push('■ ' + l[0] + '：' + l[1]); });
    out.push('', '■ ご相談内容', d.body || '（ご相談内容は、やりとりの中でお伝えします）', '', '以上、よろしくお願いいたします。');
    return out.join('\n');
  }

  function filled(d) {
    var n = 0;
    if (d.kind.length) n++;
    if (d.name) n++;
    if (d.org) n++;
    n++; // reply always has a value
    if (d.where.length) n++;
    if (d.budget) n++;
    if (d.when) n++;
    if (d.body) n++;
    return n;
  }

  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var liveTimer;
  function render() {
    var d = data();
    pv.subject.textContent = subject(d);
    var html = lines(d).map(function (l) {
      var v = l[1] === '—' ? '<span class="pv__empty">—</span>' : esc(l[1]);
      return '<span class="pv__k">' + esc(l[0]) + '</span>' + v;
    }).join('\n');
    html += '\n\n<span class="pv__k">ご相談内容</span>\n' + (d.body ? esc(d.body) : '<span class="pv__empty">（未入力）</span>') + '<span class="pv__caret"></span>';
    pv.body.innerHTML = html;
    var t = text(d);
    pv.count.textContent = t.length + '字';
    var n = filled(d);
    pv.fill.textContent = n + '/8';
    pv.meter.style.width = (n / 8 * 100) + '%';
    pv.root.classList.add('is-live');
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { pv.root.classList.remove('is-live'); }, 1200);
  }

  function syncTel() {
    var on = reply() === '電話';
    f.telWrap.hidden = !on;
    f.tel.required = on;
  }

  function showErr(input, errId, on) {
    var err = $('#' + errId);
    if (err) err.hidden = !on;
    if (input) input.setAttribute('aria-invalid', on ? 'true' : 'false');
  }

  function validate() {
    var d = data();
    var bad = null;
    var nameBad = !d.name;
    showErr(f.name, 'cs-name-err', nameBad);
    if (nameBad) bad = bad || f.name;
    var telBad = d.reply === '電話' && !d.tel;
    showErr(f.tel, 'cs-tel-err', telBad);
    if (telBad) bad = bad || f.tel;
    var bodyBad = !d.body && !d.kind.length;
    showErr(f.body, 'cs-body-err', bodyBad);
    if (bodyBad) bad = bad || f.body;
    if (bad) bad.focus();
    return !bad;
  }

  function showAfter(msg) {
    afterText.textContent = msg;
    after.hidden = false;
    after.focus({ preventScroll: true });
    after.scrollIntoView({ block: 'nearest', behavior: root.classList.contains('reduced') ? 'auto' : 'smooth' });
  }

  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (resolve, reject) {
      var ta = doc.createElement('textarea');
      ta.value = t;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
      doc.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('copy failed'));
    });
  }

  form.addEventListener('input', function (e) {
    if (e.target === f.name && f.name.value.trim()) showErr(f.name, 'cs-name-err', false);
    if (e.target === f.tel && f.tel.value.trim()) showErr(f.tel, 'cs-tel-err', false);
    if ((e.target === f.body && f.body.value.trim()) || e.target.name === 'kind') showErr(f.body, 'cs-body-err', false);
    render();
  });
  form.addEventListener('change', function (e) {
    if (e.target.name === 'reply') syncTel();
    render();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) return;
    var d = data();
    var href = 'mailto:' + MAIL + '?subject=' + encodeURIComponent(subject(d)) + '&body=' + encodeURIComponent(text(d).replace(/\n/g, '\r\n'));
    window.location.href = href;
    showAfter('メールアプリで内容を確かめて、送信してください。開かないときは「コピーしてDMで送る」をお使いください。');
  });

  $('#cs-copy').addEventListener('click', function () {
    if (!validate()) return;
    var d = data();
    copyText(subject(d) + '\n\n' + text(d)).then(function () {
      showAfter('コピーしました。DMに貼り付けて送ってください。');
    }, function () {
      showAfter('コピーできませんでした。「送信内容」の文章を選んでコピーしてください。');
    });
  });

  syncTel();
  render();
})();
