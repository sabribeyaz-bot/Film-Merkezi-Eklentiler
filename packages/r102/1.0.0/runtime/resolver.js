/* R102: Kanal D HLS cozumleyici. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), BASE = 'https://www.kanald.com.tr';
  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(), generation = 0;
      return {
        cancel: function () { generation++; client.cancel(); },
        resolve: function (input, deadline, notify) {
          var token = generation, url = input && (input.watchPageUrl || input.pageUrl);
          if (!url || url.indexOf(BASE) !== 0) return Promise.reject(new Error('Kanal D: geçersiz izleme adresi.'));
          function check() {
            if (token !== generation) { var e = new Error('İptal edildi.'); e.cancelled = true; throw e; }
            if (deadline && Date.now() >= deadline) throw new Error('Kanal D: çözümleme zaman aşımı.');
          }
          check();
          return client.get(url, BASE + '/', {}, { deadline: deadline, timeoutMs: 15000 }).then(function (r) {
            check();
            var body = r.body || '';
            var m = /https:\/\/[a-z0-9.-]+\.duhnet\.tv\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/i.exec(body);
            if (!m) throw new Error('Kanal D: HLS akışı bulunamadı.');
            var streams = [{
              id: 'r102-hls',
              label: 'Kanal D (HLS)',
              type: 'hls',
              url: m[0],
              referer: BASE + '/',
              packageKey: ctx.key,
              status: 'ready',
              playlist: true,
              transport: 'native',
              subtitles: []
            }];
            if (notify) notify(streams);
            return streams;
          });
        }
      };
    }
  });
})(window);
