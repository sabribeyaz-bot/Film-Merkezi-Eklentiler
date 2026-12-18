/* R104: AnimeXin OK.ru ayna cozumleyici. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), BASE = 'https://animexin.dev';
  function unescapeAttr(s) {
    return String(s || '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }
  function extractOkRuMirrors(body) {
    var list = [], seen = {}, re = /<option[^>]+value="([A-Za-z0-9+/=]{20,})"[^>]*>([\s\S]{0,120}?)<\/option>/gi, m;
    while ((m = re.exec(body || ''))) {
      var label = String(m[2] || '').replace(/<[^>]*>/g, '').replace(/^\s+|\s+$/g, '');
      var html = '';
      try { html = root.atob(m[1]); } catch (ignore) { continue; }
      var okMatch = /(?:https?:)?\/\/ok\.ru\/videoembed\/(\d+)/i.exec(html);
      if (!okMatch) continue;
      var embedUrl = 'https://ok.ru/videoembed/' + okMatch[1] + '?nochat=1';
      if (seen[embedUrl]) continue;
      seen[embedUrl] = true;
      list.push({ url: embedUrl, label: label || 'OK.ru', id: okMatch[1], eng: /\beng\b/i.test(label) ? 0 : 1 });
    }
    list.sort(function (a, b) { return a.eng - b.eng; });
    return list;
  }
  function parseOkRuHls(body, id) {
    var re = /data-options="([^"]+)"/gi, m;
    while ((m = re.exec(body || ''))) {
      try {
        var o = JSON.parse(unescapeAttr(m[1]));
        var md = o && o.flashvars && o.flashvars.metadata;
        if (typeof md === 'string') md = JSON.parse(md);
        if (md && md.movie && String(md.movie.movieId || md.movie.id) === id) {
          var hls = md.hlsManifestUrl || md.ondemandHls || md.liveHlsManifestUrl;
          if (hls && /^https:\/\//i.test(hls)) return hls;
        }
      } catch (ignore) {}
    }
    return '';
  }
  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(), generation = 0;
      return {
        cancel: function () { generation++; client.cancel(); },
        resolve: function (input, deadline, notify) {
          var token = generation, url = input && (input.watchPageUrl || input.pageUrl);
          if (!url || url.indexOf(BASE) !== 0) return Promise.reject(new Error('AnimeXin: geçersiz izleme adresi.'));
          function check() {
            if (token !== generation) { var e = new Error('İptal edildi.'); e.cancelled = true; throw e; }
            if (deadline && Date.now() >= deadline) throw new Error('AnimeXin: çözümleme zaman aşımı.');
          }
          check();
          return client.get(url, BASE + '/', {}, { deadline: deadline, timeoutMs: 15000 }).then(function (r) {
            check();
            var mirrors = extractOkRuMirrors(r.body || '');
            if (!mirrors.length) throw new Error('AnimeXin: bu bölümde desteklenen OK.ru oynatıcısı bulunamadı.');
            var streams = [], idx = 0;
            function nextMirror() {
              check();
              if (idx >= mirrors.length || idx >= 4) {
                if (!streams.length) throw new Error('AnimeXin: oynatılabilir HLS akışı alınamadı.');
                if (notify) notify(streams);
                return streams;
              }
              var mir = mirrors[idx++];
              return client.get(mir.url, BASE + '/', {}, { deadline: deadline, timeoutMs: 12000 }).then(function (resp) {
                check();
                var hls = parseOkRuHls(resp.body || '', mir.id);
                if (hls) {
                  streams.push({
                    id: 'r104-ok-' + mir.id,
                    label: 'AnimeXin (' + mir.label + ')',
                    type: 'hls',
                    url: hls,
                    referer: mir.url,
                    packageKey: ctx.key,
                    status: 'ready',
                    playlist: true,
                    transport: 'native',
                    subtitles: []
                  });
                }
                if (streams.length) {
                  if (notify) notify(streams);
                  return streams;
                }
                return nextMirror();
              }, function () {
                return nextMirror();
              });
            }
            return nextMirror();
          });
        }
      };
    }
  });
})(window);
