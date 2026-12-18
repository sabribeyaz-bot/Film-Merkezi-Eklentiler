/* ES5 resolver for DonghuaStream: Dailymotion HLS + TR/EN subtitles & OK.ru 4K/1080p MP4. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context();

  function cleanUrl(u) {
    return String(u || '')
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&')
      .replace(/^\s+|\s+$/g, '');
  }

  function decodeBase64(b64) {
    try {
      if (typeof atob === 'function') return atob(b64);
    } catch (ignore) {}
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    var str = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
    var out = '';
    for (var i = 0; i < str.length; i += 4) {
      var e1 = chars.indexOf(str.charAt(i));
      var e2 = chars.indexOf(str.charAt(i + 1));
      var e3 = chars.indexOf(str.charAt(i + 2));
      var e4 = chars.indexOf(str.charAt(i + 3));
      var c1 = (e1 << 2) | (e2 >> 4);
      var c2 = ((e2 & 15) << 4) | (e3 >> 2);
      var c3 = ((e3 & 3) << 6) | e4;
      out += String.fromCharCode(c1);
      if (e3 !== 64 && e3 >= 0) out += String.fromCharCode(c2);
      if (e4 !== 64 && e4 >= 0) out += String.fromCharCode(c3);
    }
    return out;
  }

  function extractEmbeds(html) {
    var out = [],
      seen = {};
    function push(u) {
      u = cleanUrl(u);
      if (/^\/\//.test(u)) u = 'https:' + u;
      if (!/^https?:\/\//i.test(u) || seen[u]) return;
      seen[u] = true;
      out.push(u);
    }
    var reOpt = /<option[^>]+value=["']([A-Za-z0-9+/=]{16,})["']/gi,
      m;
    while ((m = reOpt.exec(html)) !== null) {
      var dec = decodeBase64(m[1]);
      var im = /src=["']([^"']+)["']/i.exec(dec);
      if (im) push(im[1]);
    }
    var reIf = /<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/gi;
    while ((m = reIf.exec(html)) !== null) push(m[1]);
    return out;
  }

  function fetchDmSubtitles(client, embedUrl, deadline) {
    var m = /[?&]video=([a-zA-Z0-9]+)/i.exec(embedUrl) || /\/video\/([a-zA-Z0-9]+)/i.exec(embedUrl);
    if (!m) return Promise.resolve([]);
    var metaUrl = 'https://www.dailymotion.com/player/metadata/video/' + m[1];
    return client.get(metaUrl, 'https://geo.dailymotion.com/', {}, { deadline: deadline }).then(
      function (r) {
        var j;
        try {
          j = JSON.parse(String(r.body || '{}'));
        } catch (e) {
          return [];
        }
        var subs = [],
          subData = (j.subtitles && j.subtitles.data) || {};
        ['tr', 'en'].forEach(function (code) {
          var s = subData[code];
          if (s && s.urls && s.urls[0]) {
            subs.push({
              url: s.urls[0],
              lang: code,
              label: code === 'tr' ? 'Türkçe (Dailymotion)' : 'İngilizce (Dailymotion)'
            });
          }
        });
        Object.keys(subData).forEach(function (code) {
          if (code === 'tr' || code === 'en') return;
          var s = subData[code];
          if (s && s.urls && s.urls[0]) {
            subs.push({ url: s.urls[0], lang: code, label: s.label || code.toUpperCase() });
          }
        });
        return subs;
      },
      function () {
        return [];
      }
    );
  }

  function resolveOkRu(client, embedUrl, deadline, pkgKey, subs) {
    var m = /ok\.ru\/videoembed\/(\d+)/i.exec(embedUrl);
    if (!m) return Promise.resolve([]);
    var url = 'https://ok.ru/videoembed/' + m[1] + '?nochat=1';
    return client.get(url, 'https://donghuastream.org/', {}, { deadline: deadline }).then(
      function (r) {
        var html = String(r.body || ''),
          dm = /data-options=["']([^"']+)["']/i.exec(html);
        if (!dm) return [];
        var meta;
        try {
          var opts = JSON.parse(dm[1].replace(/&quot;/g, '"'));
          meta =
            typeof opts.flashvars.metadata === 'string'
              ? JSON.parse(opts.flashvars.metadata)
              : opts.flashvars.metadata;
        } catch (e) {
          return [];
        }
        var out = [],
          rank = { ultra: '4K 2160p', quad: '1440p', full: '1080p', hd: '720p', sd: '480p' };
        var vids = (meta && meta.videos) || [];
        /* 1080p varsayılan tarayıcı motorunda da, 4K AVPlay'de de sorunsuz başlasın */
        ['full', 'ultra', 'quad', 'hd', 'sd'].forEach(function (qName) {
          for (var i = 0; i < vids.length; i++) {
            if (vids[i] && vids[i].name === qName && vids[i].url) {
              out.push({
                id: 'okru-' + m[1] + '-' + qName,
                label: 'OK.ru · ' + rank[qName] + (subs && subs.length ? ' (TR Altyazılı)' : ''),
                type: 'mp4',
                mp4Verified: true,
                url: vids[i].url,
                referer: 'https://ok.ru/',
                packageKey: pkgKey,
                subtitles: subs || []
              });
              break;
            }
          }
        });
        return out;
      },
      function () {
        return [];
      }
    );
  }

  function findAnimexinOkRu(client, pageUrl, deadline) {
    var epM = /episode-\d+-(\d+)/i.exec(pageUrl) || /episode-(\d+)/i.exec(pageUrl);
    if (!epM || !/swallowed-star/i.test(pageUrl)) return Promise.resolve([]);
    var num = epM[1];
    var searchUrl = 'https://animexin.dev/?s=' + encodeURIComponent('swallowed star ' + num);
    return client.get(searchUrl, 'https://animexin.dev/', {}, { deadline: deadline }).then(
      function (r) {
        var html = String(r.body || ''),
          re = new RegExp('https://animexin\\.dev/[^"\'\\s<>]*swallowed-star[^"\'\\s<>]*' + num + '[^"\'\\s<>]*', 'i'),
          m = re.exec(html);
        if (!m) return [];
        return client.get(m[0], 'https://animexin.dev/', {}, { deadline: deadline }).then(
          function (r2) {
            return extractEmbeds(String(r2.body || '')).filter(function (u) {
              return /ok\.ru\/videoembed/i.test(u);
            });
          },
          function () {
            return [];
          }
        );
      },
      function () {
        return [];
      }
    );
  }

  context.registerResolver({
    create: function (ctx) {
      var client = ctx.createClient(),
        generation = 0;

      return {
        resolve: function (input, deadline) {
          var token = generation;
          var pageUrl = (input && (input.pageUrl || input.url)) || '';
          if (!pageUrl) return Promise.reject(new Error('Bölüm adresi bulunamadı.'));

          function checkCancelled() {
            if (token !== generation) {
              var e = new Error('Cancelled');
              e.cancelled = true;
              throw e;
            }
          }

          return client.get(pageUrl, 'https://donghuastream.org/', {}, { deadline: deadline }).then(function (r1) {
            checkCancelled();
            var embeds = extractEmbeds(String(r1.body || ''));
            var dmUrls = embeds.filter(function (u) {
              return /dailymotion\.com/i.test(u);
            });
            var okUrls = embeds.filter(function (u) {
              return /ok\.ru\/videoembed/i.test(u);
            });

            var okPromise = okUrls.length ? Promise.resolve(okUrls) : findAnimexinOkRu(client, pageUrl, deadline);
            var subPromise = dmUrls[0] ? fetchDmSubtitles(client, dmUrls[0], deadline) : Promise.resolve([]);

            return Promise.all([okPromise, subPromise]).then(function (pair) {
              checkCancelled();
              var foundOk = pair[0] || [],
                subs = pair[1] || [];
              if (!foundOk.length) throw new Error('Bu eski bölümde oynatılabilir OK.ru akışı bulunamadı; güncel bölümleri seçin.');
              return resolveOkRu(client, foundOk[0], deadline, ctx.key, subs).then(function (sources) {
                checkCancelled();
                if (!sources.length) throw new Error('Video akışı çözülemedi.');
                return sources;
              });
            });
          });
        },
        cancel: function () {
          generation++;
          if (client.cancelAll) client.cancelAll();
        }
      };
    }
  });
})(window);
