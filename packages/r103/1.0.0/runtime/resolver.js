/* R103: ATV MP4/HLS video cozumleyici. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), BASE = 'https://www.atv.com.tr';
  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(), generation = 0;
      return {
        cancel: function () { generation++; client.cancel(); },
        resolve: function (input, deadline, notify) {
          var token = generation, url = input && (input.watchPageUrl || input.pageUrl);
          if (!url || url.indexOf(BASE) !== 0) return Promise.reject(new Error('ATV: geçersiz izleme adresi.'));
          function check() {
            if (token !== generation) { var e = new Error('İptal edildi.'); e.cancelled = true; throw e; }
            if (deadline && Date.now() >= deadline) throw new Error('ATV: çözümleme zaman aşımı.');
          }
          check();
          return client.get(url, BASE + '/', {}, { deadline: deadline, timeoutMs: 15000 }).then(function (r) {
            check();
            var body = r.body || '', streams = [];
            var hls = /https:\/\/[a-z0-9.-]+\.erbvr\.com\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/i.exec(body);
            if (hls) {
              streams.push({
                id: 'r103-hls',
                label: 'ATV (HLS)',
                type: 'hls',
                url: hls[0],
                referer: BASE + '/',
                packageKey: ctx.key,
                status: 'ready',
                playlist: true,
                transport: 'native',
                subtitles: []
              });
            }
            var mp4 = /https:\/\/[a-z0-9.-]+\.erbvr\.com\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/i.exec(body);
            if (mp4) {
              streams.push({
                id: 'r103-mp4',
                label: 'ATV (MP4)',
                type: 'mp4',
                url: mp4[0],
                referer: BASE + '/',
                packageKey: ctx.key,
                status: 'ready',
                transport: 'native',
                subtitles: []
              });
            }
            if (!streams.length) throw new Error('ATV: video akışı bulunamadı.');
            if (notify) notify(streams);
            return streams;
          });
        }
      };
    }
  });
})(window);
