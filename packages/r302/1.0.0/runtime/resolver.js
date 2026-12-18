/* Independent ES5 resolver for FilmDozu + Vidmoly embed. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context();

  function cleanUrl(u) {
    return String(u || '')
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .replace(/&amp;/gi, '&')
      .replace(/^\s+|\s+$/g, '');
  }

  function extractIframes(html) {
    var out = [],
      re = /<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/gi,
      m;
    while ((m = re.exec(html)) !== null) {
      var u = cleanUrl(m[1]);
      if (/^\/\//.test(u)) u = 'https:' + u;
      if (/^https?:\/\//i.test(u) && !/youtube\.com|facebook\.com|google/i.test(u)) out.push(u);
    }
    return out;
  }

  function extractHls(html) {
    var out = [],
      seen = {},
      re = /(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/gi,
      m;
    while ((m = re.exec(html)) !== null) {
      var u = cleanUrl(m[1]);
      if (!seen[u]) {
        seen[u] = true;
        out.push(u);
      }
    }
    return out;
  }

  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(),
        generation = 0;

      return {
        resolve: function (input, deadline) {
          var token = generation;
          var pageUrl = (input && (input.pageUrl || input.url)) || '';
          if (!pageUrl) return Promise.reject(new Error('Sayfa adresi bulunamadı.'));
          var originM = pageUrl.match(/^(https?:\/\/[^/]+)/i);
          var siteOrigin = originM ? originM[1] : 'https://filmdozu.com';

          function checkCancelled() {
            if (token !== generation) {
              var e = new Error('Cancelled');
              e.cancelled = true;
              throw e;
            }
          }

          return client.get(pageUrl, siteOrigin + '/', {}, { deadline: deadline }).then(function (r1) {
            checkCancelled();
            var html = String(r1.body || '');
            var direct = extractHls(html);
            if (direct.length) {
              return [
                {
                  id: 'filmdozu-direct',
                  label: 'FilmDozu · HLS',
                  type: 'hls',
                  url: direct[0],
                  referer: pageUrl,
                  packageKey: ctx.key,
                  subtitles: []
                }
              ];
            }
            var frames = extractIframes(html);
            var vidUrl = frames.filter(function (u) {
              return /vidmoly/i.test(u);
            })[0] || frames[0];
            if (!vidUrl) throw new Error('Oynatıcı çerçevesi bulunamadı.');
            return client.get(vidUrl, pageUrl, {}, { deadline: deadline }).then(function (r2) {
              checkCancelled();
              var hlsList = extractHls(String(r2.body || ''));
              if (!hlsList.length) throw new Error('HLS akışı bulunamadı.');
              var refOriginM = vidUrl.match(/^(https?:\/\/[^/]+)/i);
              var refOrigin = refOriginM ? refOriginM[1] + '/' : vidUrl;
              return [
                {
                  id: 'vidmoly-hls',
                  label: 'FilmDozu · Vidmoly HLS',
                  type: 'hls',
                  url: hlsList[0],
                  referer: refOrigin,
                  packageKey: ctx.key,
                  subtitles: []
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
