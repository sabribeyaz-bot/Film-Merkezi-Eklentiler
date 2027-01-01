/* R026 Vole live player data reader; no eval, remote scripts or ad requests. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), BASE = 'https://ardaspor49.top', I = root.InertPlayerData;
  function fail(message) { return new Error('R026: ' + message); }
  function sameSite(value, from) {
    try { var u = new root.URL(value, from || BASE + '/'); return u.origin === BASE && !u.username && !u.password && !u.port && !u.hash ? u : null; }
    catch (ignore) { return null; }
  }
  function stream(body) {
    var unpacked = I.unpack(body), found = '';
    unpacked.forEach(function (text) {
      var m = /^eval\(decodeURIComponent\(escape\(atob\(/.exec(text);
      if (!m) return;
      var encoded = I.literal(text, m[0].length), decoded;
      if (encoded.value.length > 131072 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded.value) || !/^\)\)\)\)\s*;?\s*$/.test(text.slice(encoded.end))) return;
      try { decoded = root.atob(encoded.value); } catch (ignore) { throw fail('Oynatıcı verisi çözümlenemedi.'); }
      var start = /^window\.config\s*=\s*\{\s*match\s*:\s*\{\s*source\s*:\s*/.exec(decoded);
      if (start) {
        var value = I.literal(decoded, start[0].length).value;
        if (found && value !== found) throw fail('Birden fazla yayın adresi bulundu.');
        found = value;
      }
    });
    if (!found) throw fail('Seçilen yayının medya adresi bulunamadı.');
    return found;
  }
  function Resolver() { this.client = context.createClient(); this.generation = 0; }
  Resolver.prototype.cancel = function () { this.generation++; this.client.cancel(); };
  Resolver.prototype.resolve = function (input, deadline, notify) {
    this.cancel();
    var self = this, token = self.generation, page = sameSite(input && input.pageUrl), end = Math.min(deadline || Infinity, Date.now() + 30000), slug;
    if (!page || page.search || !/^\/canli-mac\/[a-z0-9-]{1,200}\/?$/.test(page.pathname)) return Promise.reject(fail('Yayın sayfası geçersiz.'));
    slug = page.pathname.replace(/\/$/, '').split('/').pop();
    function check() {
      if (self.generation !== token) { var e = fail('İptal edildi.'); e.cancelled = true; throw e; }
      if (Date.now() >= end) throw fail('Yayın hazırlama süresi doldu.');
    }
    function get(url, referer) {
      check();
      return self.client.get(url, referer, {}, {deadline:end, timeoutMs:Math.min(12000, Math.max(1, end - Date.now())), byteLimit:2097152}).then(function (r) { check(); return r.body; });
    }
    var frame = BASE + '/channel/watch/' + slug, media;
    return get(frame, page.href).then(function (body) {
      var d = I.doc(body), frames = d.querySelectorAll('iframe'), candidates = [];
      Array.prototype.forEach.call(frames, function (f) {
        var u = sameSite(f.getAttribute('data-frame-src'), frame);
        if (u && u.pathname === '/loadstream.php' && /(?:^|&)id=\d{1,16}(?:&|$)/.test(u.search.slice(1)) &&
            new RegExp('(?:^|&)seo=' + slug + '(?:&|$)').test(u.search.slice(1))) candidates.push(u.href);
      });
      if (candidates.length !== 1) throw fail('Yayın yükleme adresi doğrulanamadı.');
      return get(candidates[0], frame);
    }).then(function (body) {
      try { media = new root.URL(stream(body)); } catch (e) { throw fail(e.message); }
      if (media.protocol !== 'https:' || media.username || media.password || media.port || !/\.m3u8$/.test(media.pathname)) throw fail('Geçerli HTTPS HLS adresi verilmedi.');
      return get(media.href, BASE + '/');
    }).then(function (body) {
      if (!/^\s*#EXTM3U/.test(body)) throw fail('HLS yayın yanıtı alınamadı.');
      if (/METHOD=SAMPLE-AES|KEYFORMAT\s*=\s*"(?:com\.|urn:)/i.test(body)) throw fail('Bu yayın desteklenmeyen DRM gerektiriyor.');
      var result = [{id:'r026-live', label:'Canlı yayın', type:'hls', url:media.href, referer:BASE + '/', packageKey:context.key,
        isLive:true, live:true, status:'ready', playlist:true, transport:'native', preferredEngine:'html5', subtitles:[]}];
      if (notify) notify(result);
      return result;
    });
  };
  context.registerResolver({id:'r026', create:function () { return new Resolver(); }});
})(window);
