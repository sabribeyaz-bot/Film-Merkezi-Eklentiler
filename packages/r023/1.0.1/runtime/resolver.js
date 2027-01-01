/* R023 UXPlayer literal data decoder. Remote scripts are never executed. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), I = root.InertPlayerData, C = root.CryptoJS;
  var base = 'https://dizi93.life', embedOrigin = 'https://dcdlc9f2bddfff97.xyz';
  var userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  var pagePattern = /^\/(?:film\/[a-z0-9-]+|dizi\/[a-z0-9-]+\/sezon\/[1-9]\d*\/bolum\/[1-9]\d*)\/?$/;
  function fail(stage, message) { var e = new Error('R023: ' + message); e.stage = stage; return e; }
  function allowed(value, from, origin, pattern) {
    var u = I.publicUrl(value, from), p = u && new root.URL(u);
    return p && p.origin === origin && !p.port && !p.hash && !p.search && pattern.test(p.pathname) ? u : '';
  }
  function decode(body) {
    if (body.length > 1048576) throw fail('decode', 'Oynatıcı verisi çok büyük.');
    var decoder = /var\s+(_[a-f0-9]+)\s*=\s*function\s*\(s\)\s*\{\s*return\s+atob\(s\.split\(''\)\.reverse\(\)\.join\(''\)\)\s*\}/.exec(body);
    if (!decoder) throw fail('decode', 'Oynatıcı kodlama biçimi tanınmadı.');
    var pattern = new RegExp('\\b' + decoder[1] + '\\("([A-Za-z0-9+/=]*)"\\)', 'g'), match, values = [];
    while ((match = pattern.exec(body))) {
      if (values.length >= 4) throw fail('decode', 'Fazla oynatıcı verisi.');
      values.push(C.enc.Base64.parse(match[1].split('').reverse().join('')).toString(C.enc.Utf8));
    }
    if (values.length !== 3 || !/^U2FsdGVkX1[A-Za-z0-9+/=]+$/.test(values[0]) || values[1].length < 8 || values[1].length > 128 || values[2] !== '')
      throw fail('decode', 'Şifreli oynatıcı alanları geçersiz.');
    var plain;
    try { plain = C.AES.decrypt(values[0], values[1]).toString(C.enc.Utf8); }
    catch (ignore) { throw fail('decode', 'Oynatıcı yanıtı çözümlenemedi.'); }
    var joined = /\[("[^"\r\n]{1,16}"(?:,"[^"\r\n]{1,16}"){1,12})\]\.join\(''\)/.exec(body);
    if (!joined) throw fail('decode', 'Oynatıcı veri eki bulunamadı.');
    var marker;
    try { marker = JSON.parse('[' + joined[1] + ']').join(''); }
    catch (ignore2) { throw fail('decode', 'Oynatıcı veri eki geçersiz.'); }
    if (!/^\?[a-z]{4,64}$/.test(marker)) throw fail('decode', 'Oynatıcı veri eki desteklenmiyor.');
    return plain.replace(marker, '');
  }
  function mediaConfig(html) {
    var config = /\b(?:const|var|let)\s+playerConfig\s*=\s*\{/.exec(html), file;
    if (config) {
      var head = html.slice(config.index + config[0].length, config.index + config[0].length + 8192);
      file = /^\s*file\s*:\s*/.exec(head);
      if (file) return I.literal(head, file[0].length).value;
    }
    throw fail('decode', 'Etkin oynatıcı adresi bulunamadı.');
  }
  function Resolver() { this.client = context.createClient(); this.media = context.createClient({media:true}); this.generation = 0; }
  Resolver.prototype.cancel = function () { this.generation++; this.client.cancel(); this.media.cancel(); };
  Resolver.prototype.resolve = function (content, deadline, notify) {
    this.cancel();
    var self = this, token = self.generation, end = Math.min(deadline || Infinity, Date.now() + 30000);
    var page = allowed(content.pageUrl, base, base, pagePattern), out = [], options = [];
    if (!page) return Promise.reject(fail('page', 'Film veya bölüm adresi geçersiz.'));
    function check() {
      if (token !== self.generation) { var e = fail('cancel', 'İptal edildi.'); e.cancelled = true; throw e; }
      if (Date.now() >= end) throw fail('timeout', 'Kaynak zaman aşımı.');
    }
    function get(client, url, referer) {
      check();
      return client.get(url, referer, {'User-Agent':userAgent}, {deadline:end,timeoutMs:Math.min(10000,Math.max(1,end-Date.now())),byteLimit:2097152}).then(function (r) { check(); return r.body; });
    }
    function publish() { out.options = options; if (notify) notify(out); }
    return get(self.client, page, base + '/').then(function (body) {
      var d = I.doc(body), frames = [], seen = {};
      Array.prototype.forEach.call(d.querySelectorAll('main iframe'), function (f) {
        var u = allowed(f.getAttribute('data-frame-src'), page, embedOrigin, /^\/player\/[A-Za-z0-9_-]{12,100}$/);
        if (u && !seen[u]) { seen[u] = true; frames.push(u); }
      });
      if (!frames.length) throw fail('unavailable', 'Bu içerikte kullanılabilir video kaynağı bulunamadı.');
      frames = frames.slice(0, 8);
      frames.forEach(function (url, index) { options.push({sourceId:'r023-ux-'+index,label:frames.length===1?'UXPlayer':'UXPlayer '+(index+1),status:'pending',stage:'embed'}); });
      publish(); var chain = Promise.resolve();
      frames.forEach(function (frame, index) {
        chain = chain.then(function () {
          check(); var option = options[index];
          return get(self.client, frame, page).then(function (encrypted) {
            var u = I.publicUrl(mediaConfig(decode(encrypted)), frame), p = u && new root.URL(u);
            if (!p || p.port || p.hash || p.search || !/^https:\/\/one\.makesomthingup\.click$/.test(p.origin) ||
                !/^\/[A-Za-z0-9_-]{12,100}\/master\.m3u8$/.test(p.pathname)) throw fail('policy', 'Medya adresi izinli biçimde değil.');
            return get(self.media, u, frame).then(function (body) {
              if (!/^\s*#EXTM3U/.test(body)) throw fail('manifest', 'Video listesi okunamadı.');
              if (/METHOD=SAMPLE-AES|KEYFORMAT=/i.test(body)) throw fail('unsupported', 'Korumalı yayın desteklenmiyor.');
              out.push({id:option.sourceId,sourceId:option.sourceId,label:option.label,url:u,type:'hls',referer:frame,
                packageKey:context.key,preferredEngine:'html5',fragmentByteLimit:24*1024*1024,loaderId:'typed-segments',playbackRequirements:{customLoader:true,requiredHeaders:[]},subtitles:[]});
              option.status='ready';option.stage='';publish();
            });
          }).catch(function (e) { check();option.status='error';option.stage=e.stage||'network';option.detail=root.PlayerCore.safeMessage(e.message);publish(); });
        });
      });
      return chain.then(function () {
        check();
        if (!out.length) { var e=fail('unavailable',options[0].detail||'Video kaynakları açılamadı.');e.sourceOptions=options;throw e; }
        return out;
      });
    }).catch(function (e) { if(token!==self.generation)e.cancelled=true;e.sourceOptions=options;throw e; });
  };
  context.registerResolver({create:function () { return new Resolver(); }});
})(window);

