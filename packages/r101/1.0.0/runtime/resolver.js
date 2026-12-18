/* R101: Show TV data-hope-video HLS/MP4 cozumleyici. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), BASE = 'https://www.showtv.com.tr';
  function unescapeAttr(s) {
    return String(s || '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }
  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(), generation = 0;
      return {
        cancel: function () { generation++; client.cancel(); },
        resolve: function (input, deadline, notify) {
          var token = generation, url = input && (input.watchPageUrl || input.pageUrl);
          if (!url || url.indexOf(BASE) !== 0) return Promise.reject(new Error('Show TV: geçersiz izleme adresi.'));
          function check() {
            if (token !== generation) { var e = new Error('İptal edildi.'); e.cancelled = true; throw e; }
            if (deadline && Date.now() >= deadline) throw new Error('Show TV: çözümleme zaman aşımı.');
          }
          check();
          return client.get(url, BASE + '/', {}, { deadline: deadline, timeoutMs: 15000 }).then(function (r) {
            check();
            var body = r.body || '';
            var m = /data-hope-video="([^"]+)"/i.exec(body);
            var streams = [], subtitles = [];
            if (m) {
              var cfg = JSON.parse(unescapeAttr(m[1]));
              var media = cfg && cfg.media || {};
              (cfg.subtitles || []).forEach(function (sub, i) {
                if (sub && /^https:\/\//i.test(sub.src || '')) {
                  subtitles.push({ id: 'r101-sub-' + i, url: sub.src, label: sub.label || 'Türkçe', lang: sub.srclang || 'tr' });
                }
              });
              if (Array.isArray(media.m3u8) && media.m3u8.length && /^https:\/\//i.test(media.m3u8[0].src || '')) {
                streams.push({
                  id: 'r101-hls',
                  label: 'Show TV (HLS)',
                  type: 'hls',
                  url: media.m3u8[0].src,
                  referer: BASE + '/',
                  packageKey: ctx.key,
                  status: 'ready',
                  playlist: true,
                  transport: 'native',
                  subtitles: subtitles
                });
              }
              if (Array.isArray(media.mp4) && media.mp4.length) {
                var best = media.mp4[media.mp4.length - 1];
                if (best && /^https:\/\//i.test(best.src || '')) {
                  streams.push({
                    id: 'r101-mp4',
                    label: 'Show TV (' + (best.label || 'MP4') + ')',
                    type: 'mp4',
                    url: best.src,
                    referer: BASE + '/',
                    packageKey: ctx.key,
                    status: 'ready',
                    transport: 'native',
                    subtitles: subtitles
                  });
                }
              }
            } else {
              var hlsMatch = /https:\/\/[a-z0-9.-]+\.ciner\.com\.tr\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/i.exec(body);
              if (hlsMatch) {
                streams.push({
                  id: 'r101-hls',
                  label: 'Show TV (HLS)',
                  type: 'hls',
                  url: hlsMatch[0],
                  referer: BASE + '/',
                  packageKey: ctx.key,
                  status: 'ready',
                  playlist: true,
                  transport: 'native',
                  subtitles: []
                });
              }
            }
            if (!streams.length) throw new Error('Show TV: video akışı bulunamadı.');
            if (notify) notify(streams);
            return streams;
          });
        }
      };
    }
  });
})(window);
