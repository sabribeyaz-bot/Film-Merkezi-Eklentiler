/* Independent ES5 resolver for Pilavyer embed (FilmMakinesi). */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context();

  function unescapeJsUrl(s) {
    return String(s || '')
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .replace(/&amp;/gi, '&');
  }

  function extractEmbed(html, fallbackOrigin) {
    var slugM = String(html || '').match(/data-pv=["']([^"']+)["']/i);
    if (!slugM) return null;
    var baseM = String(html || '').match(/(https?:\/\/[^\s"'<>]+)\/(?:assets\/js\/core|e\/c)\.js/i);
    var base = baseM ? baseM[1] : fallbackOrigin;
    return {
      slug: slugM[1],
      base: base,
      embedUrl: base + '/assets/js/s.php?s=' + encodeURIComponent(slugM[1])
    };
  }

  function parseSubs(html) {
    var out = [], seen = {}, re = /"src"\s*:\s*"(https?:[^"]*?\/api\/sub\.php[^"]*)"/gi, m;
    while ((m = re.exec(html)) !== null) {
      var u = unescapeJsUrl(m[1]);
      if (seen[u]) continue;
      seen[u] = true;
      var around = html.slice(Math.max(0, m.index - 180), Math.min(html.length, m.index + 180));
      var lblM = around.match(/"(?:label|name|lang)"\s*:\s*"([^"]+)"/i);
      var lbl = lblM ? lblM[1] : 'Altyazı ' + (out.length + 1);
      var lang = /türk|tr\b/i.test(lbl) ? 'tr' : /eng|en\b/i.test(lbl) ? 'en' : 'und';
      out.push({ id: 'sub-' + out.length, label: lbl, language: lang, url: u });
    }
    return out;
  }

  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(), generation = 0;

      function fetchText(url, referer, deadline) {
        return client.get(url, referer || '', {}, { deadline: deadline });
      }

      return {
        resolve: function (input, deadline) {
          var token = generation;
          var pageUrl = (input && (input.pageUrl || input.url)) || '';
          if (!pageUrl) return Promise.reject(new Error('Sayfa adresi bulunamadı.'));
          var originM = pageUrl.match(/^(https?:\/\/[^/]+)/i);
          var siteOrigin = originM ? originM[1] : 'https://filmmakinesi2.live';

          function ensureNotCancelled() {
            if (token !== generation) {
              var e = new Error('Cancelled');
              e.cancelled = true;
              throw e;
            }
          }

          function loadEmbedPage(html) {
            ensureNotCancelled();
            var info = extractEmbed(html, 'https://play2.pilavyerplay.top');
            if (info) return Promise.resolve(info);
            var watchUrl = /\/izle\/?$/i.test(pageUrl) ? '' : pageUrl.replace(/\/+$/, '') + '/izle';
            if (!watchUrl) throw new Error('Oynatıcı verisi bulunamadı.');
            return fetchText(watchUrl, pageUrl, deadline).then(function (r2) {
              ensureNotCancelled();
              var info2 = extractEmbed(r2.body, 'https://play2.pilavyerplay.top');
              if (!info2) throw new Error('Oynatıcı slug bilgisi bulunamadı.');
              return info2;
            });
          }

          return fetchText(pageUrl, siteOrigin + '/', deadline)
            .then(function (r1) {
              return loadEmbedPage(r1.body);
            })
            .then(function (info) {
              return fetchText(info.embedUrl, siteOrigin + '/', deadline).then(function (r3) {
                ensureNotCancelled();
                var body = String(r3.body || '');
                var sm = body.match(/"src"\s*:\s*"(https?:[^"]*?stream\.php[^"]*)"/i) ||
                  body.match(/(https?:[^\s"'<>]+stream\.php[^\s"'<>]+)/i);
                if (!sm) throw new Error('Akış bağlantısı çözülemedi.');
                var streamUrl = unescapeJsUrl(sm[1]);
                var subs = parseSubs(body);
                return [
                  {
                    id: 'pilavyer-hls',
                    label: 'FilmMakinesi · HLS',
                    type: 'hls',
                    url: streamUrl,
                    referer: info.embedUrl,
                    packageKey: ctx.key,
                    subtitles: subs
                  }
                ];
              });
            });
        },
        cancel: function () {
          generation++;
          client.cancel();
        }
      };
    }
  });
})(window);
