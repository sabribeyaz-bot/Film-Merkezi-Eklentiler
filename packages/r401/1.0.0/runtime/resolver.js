(function (shared) {
  'use strict';
  var context = shared.FilmPlugins.context(),
    window = {
      URL: shared.URL,
      CatalogUtils: shared.CatalogUtils,
      PlayerCore: shared.PlayerCore,
      InertPlayerData: shared.InertPlayerData
    };
  (function (root) {
    'use strict';
    var BASE = 'https://dizibal.org',
      I = root.InertPlayerData,
      U = root.CatalogUtils;

    function fail(stage, message) {
      var e = new Error('R401: ' + message);
      e.stage = stage;
      return e;
    }

    function param(u, key) {
      var m = new RegExp('[?&]' + key + '=([^&#]*)').exec(u);
      return m ? decodeURIComponent(m[1]) : '';
    }

    function player(body) {
      var doc = I.doc(body),
        node = doc.querySelector('[data-pv]'),
        slug = node && node.getAttribute('data-pv'),
        script = /<script\b[^>]*src=["'](https:\/\/(?:play[1-9][0-9]{0,2}\.)?pilavyerplay\.top)\/(?:assets\/js\/core|e\/c)\.js[^"']*["']/i.exec(body);
      if (!slug || !/^[A-Za-z0-9_-]{8,100}$/.test(slug) || !script) {
        throw fail('embed', 'Aktif desteklenen oynatıcı bulunamadı.');
      }
      return script[1] + '/assets/js/s.php?s=' + encodeURIComponent(slug);
    }

    function decode(body, frame) {
      var v = I.object(body, /\bwindow\.__PLAYER__\s*=\s*/),
        u = I.publicUrl(v.stream, frame),
        p = u && new root.URL(u),
        f = new root.URL(frame);
      if (!p || p.origin !== f.origin || p.pathname !== '/api/stream.php' || !v.v || param(u, 'v') !== v.v) {
        throw fail('identity', 'Oynatıcı medya kimliği uyuşmuyor.');
      }
      var subs = [];
      (Array.isArray(v.subs) ? v.subs : []).slice(0, 32).forEach(function (t, i) {
        var url = I.publicUrl(t.src, frame),
          a = url && new root.URL(url);
        if (a && a.origin === f.origin && a.pathname === '/api/sub.php' && param(url, 'v') === v.v) {
          subs.push({
            id: 'r401-sub-' + i,
            url: url,
            label: U.clean(t.label || t.lang),
            language: t.lang || '',
            format: 'vtt',
            packageKey: context.key
          });
        }
      });
      return { url: u, subtitles: subs };
    }

    function Resolver() {
      this.client = context.createClient({
        platformText: !!(shared.PackageFetchTransport && shared.PackageFetchTransport.supported())
      });
      this.generation = 0;
    }

    Resolver.prototype.cancel = function () {
      this.generation++;
      this.client.cancel();
    };

    Resolver.prototype.resolve = function (content, deadline, notify) {
      this.cancel();
      var self = this,
        token = self.generation,
        frame,
        source;

      function check() {
        if (token !== self.generation) {
          var e = fail('cancel', 'İptal edildi');
          e.cancelled = true;
          throw e;
        }
        if (Date.now() >= deadline) throw fail('timeout', 'Kaynak süresi doldu.');
      }

      function get(url, ref) {
        check();
        return self.client
          .get(url, ref, {}, { deadline: deadline, timeoutMs: Math.min(30000, Math.max(1, deadline - Date.now())) })
          .then(function (r) {
            check();
            return r.body;
          });
      }

      var u;
      try {
        u = new root.URL(content.pageUrl);
      } catch (e) {
        return Promise.reject(fail('page', 'Geçersiz sayfa adresi.'));
      }
      if (u.username || u.password || u.origin !== BASE || u.search || u.hash) {
        return Promise.reject(fail('page', 'Kaynak farklı bir siteye ait.'));
      }

      return get(BASE + u.pathname, BASE + '/')
        .then(function (body) {
          frame = player(body);
          return get(frame, BASE + '/');
        })
        .then(function (body) {
          source = decode(body, frame);
          return get(source.url, frame);
        })
        .then(function (body) {
          if (!/^\s*#EXTM3U/.test(body)) throw fail('manifest', 'Geçerli HLS yanıtı alınamadı.');
          if (/METHOD=SAMPLE-AES|KEYFORMAT="[^\"]*(?:widevine|playready)/i.test(body)) {
            throw fail('unsupported', 'DRM destekli oynatıcı gerekli.');
          }
          var rows = [
            {
              id: 'r401-pilavyer',
              label: 'Pilavyer',
              type: 'hls',
              url: source.url,
              referer: frame,
              subtitles: source.subtitles,
              packageKey: context.key,
              preferredEngine: 'html5',
              fragmentByteLimit: 12582912
            }
          ];
          if (notify) notify(rows);
          return rows;
        });
    };

    root.P401Resolver = Resolver;
  })(window);

  context.registerResolver({
    create: function () {
      return new window.P401Resolver();
    }
  });
})(window);
