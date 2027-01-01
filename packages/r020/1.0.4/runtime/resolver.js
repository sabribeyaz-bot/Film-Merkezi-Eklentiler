(function (root) {
  'use strict';
  var shared = root, context = root.FilmPlugins.context(), I = root.InertPlayerData, base = 'https://www.canlidizi14.org';
  var mediaHelpers = (function () { var window = {URL:root.URL, InertPlayerData:I, PlayerCore:root.PlayerCore};
(function (root) {
  'use strict';
  var I = root.InertPlayerData;
  function fail(stage, message) { var e = new Error('YouTube: ' + message); e.stage = stage; return e; }
  function mediaUrl(value) {
    var url = I.publicUrl(value);
    return url && /(^|\.)googlevideo\.com$/.test(new root.URL(url).hostname) ? url : '';
  }
  function visitor(body) {
    var found = /"VISITOR_DATA"\s*:\s*("(?:\\.|[^"\\])*")/.exec(body) || /"visitorData"\s*:\s*("(?:\\.|[^"\\])*")/.exec(body), value;
    if (!found) throw fail('session', 'Anonim oynatıcı bilgisi bulunamadı.');
    try { value = JSON.parse(found[1]); } catch (ignore) { throw fail('session', 'Anonim oynatıcı bilgisi okunamadı.'); }
    if (typeof value !== 'string' || !/^[A-Za-z0-9_+/=%-]{1,2048}$/.test(value)) throw fail('session', 'Geçersiz anonim oynatıcı bilgisi.');
    return value;
  }
  function closeConnection(url) {
    var path = new root.URL(url).pathname, fields = /\/(?:sparams|lsparams)\/([^/]+)/g, found;
    while ((found = fields.exec(path))) {
      var names; try { names = decodeURIComponent(found[1]).split(','); } catch (ignore) { throw fail('decode', 'HLS aktarım bilgisi okunamadı.'); }
      if (names.indexOf('keepalive') >= 0) return url;
    }
    return url.replace(/\/keepalive\/yes(?=\/|$)/g, '/keepalive/no');
  }
  function choose(data, id) {
    if (!data) throw fail('decode', 'YouTube yanıtı yok.');
    var status = data.playabilityStatus || {};
    if (status.status !== 'OK') throw fail(status.status === 'LOGIN_REQUIRED' ? 'auth' : 'access', status.reason || 'Video bu istemcide kullanılamıyor.');
    if (!data.videoDetails || data.videoDetails.videoId !== id) throw fail('decode', 'YouTube video kimliği uyuşmuyor.');
    var streaming = data.streamingData || {};
    var direct = (streaming.formats || []).filter(function (f) {
      return mediaUrl(f.url) && !f.signatureCipher && !f.cipher && (!f.drmFamilies || !f.drmFamilies.length) &&
        /^video\/mp4; codecs="avc1\.[a-f0-9]+,\s*mp4a\.40\.2"$/i.test(f.mimeType) && f.height > 0 && f.height <= 1080;
    }).sort(function (a, b) { return Math.abs(a.height - 720) - Math.abs(b.height - 720); });
    if (direct.length) return { url: mediaUrl(direct[0].url), type: 'mp4', referer: '', youtubeId: id, packageKey: context.key, preferredEngine: 'avplay', mp4Verified: false, engineSupport: { html5: 'unverified', avplay: 'candidate' }, subtitles: [] };
    var hls = mediaUrl(streaming.hlsManifestUrl);
    if (hls) return { url: closeConnection(hls), type: 'hls', referer: '', youtubeId: id, packageKey: context.key, preferredEngine: 'avplay', subtitles: [] };
    throw fail('unsupported', 'Bu video doğrudan MP4/HLS sunmuyor. Ayrı ses/video akışının mevcut TV ağ bileşeninde oynatılması doğrulanamadı; varsa başka kaynak seçin.');
  }
  root.YoutubeSource = { createTask: function (id, deadline) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return { promise: Promise.reject(fail('decode', 'Geçersiz video kimliği.')), cancel: function () {} };
    var client = context.createClient(), cancelled = false;
    function check() { if (cancelled) throw fail('cancel', 'İptal edildi.'); if (Date.now() >= deadline) throw fail('timeout', 'Ortak kaynak süresi doldu.'); }
    function policy() { check(); return { deadline: deadline, timeoutMs: Math.min(30000, Math.max(1, deadline - Date.now())) }; }
    return { promise: client.get('https://www.youtube.com/embed/' + id + '?hl=tr', '', {}, policy()).then(function (page) {
      check();
      var data = { context: { client: { clientName: 'VISIONOS', clientVersion: '1.02', deviceMake: 'Apple', deviceModel: 'RealityDevice17,1', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', osName: 'visionOS', osVersion: '26.5.23O471', hl: 'tr', gl: 'TR', timeZone: 'UTC', utcOffsetMinutes: 0, visitorData: visitor(page.body) } }, videoId: id, contentCheckOk: true, racyCheckOk: true };
      return client.post('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', JSON.stringify(data), { 'Content-Type': 'application/json' }, policy());
    }).then(function (r) { check(); var value; try { value = JSON.parse(r.body); } catch (ignore) { throw fail('decode', 'YouTube JSON yanıtı okunamadı.'); } return choose(value, id); }).then(function (source) {
      if (source.type !== 'hls' || !root.P020YoutubeHls) return source;
      return client.get(source.url, '', {}, policy()).then(function (master) { check(); return root.P020YoutubeHls.prepare(source, master.body); });
    }), cancel: function () { cancelled = true; client.cancel(); } };
  } };
  root.P020YoutubeData = { choose: choose, visitor: visitor, closeConnection: closeConnection };
})(window);

/* Session-owned HLS adapter. Long remote URIs are compacted without persisting tokens. */
(function (root) {
  'use strict';
  var prefix = 'https://www.youtube.com/film-merkezi-r020/hls/', start = prefix + 'master.m3u8';
  function fail(message) { var e = new Error('YouTube HLS: ' + message); e.stage = 'manifest'; return e; }
  function url(value, base) {
    var result = root.InertPlayerData.publicUrl(value, base);
    if (!result || !/(^|\.)googlevideo\.com$/.test(new root.URL(result).hostname)) throw fail('İzinli medya adresi bulunamadı.');
    return root.P020YoutubeData.closeConnection(result);
  }
  function attributes(line) { var out = {}, re = /(?:^|,)([A-Z0-9-]+)=("[^"]*"|[^,]*)/g, m; while ((m = re.exec(line))) out[m[1]] = m[2].charAt(0) === '"' ? m[2].slice(1, -1) : m[2]; return out; }
  function filter(text, base, alias) {
    if (!/^\s*#EXTM3U/.test(text) || /#EXT-X-SESSION-KEY|SAMPLE-AES|KEYFORMAT=/i.test(text)) throw fail('Desteklenen açık HLS listesi bulunamadı.');
    var lines = text.split(/\r?\n/), audio = [], variants = [], groups = {}, out = ['#EXTM3U', '#EXT-X-VERSION:6'];
    lines.forEach(function (line, i) {
      if (line.indexOf('#EXT-X-MEDIA:') === 0) { var a = attributes(line.slice(13)); if (a.TYPE === 'AUDIO' && a.URI && a['GROUP-ID']) audio.push({ group: a['GROUP-ID'], line: line, uri: a.URI }); }
      if (line.indexOf('#EXT-X-STREAM-INF:') !== 0) return;
      var attrs = attributes(line.slice(18)), size = /^(\d+)x(\d+)$/.exec(attrs.RESOLUTION || ''), codec = attrs.CODECS || '';
      if (!/^avc1\.[a-f0-9]+,mp4a\.40\.2$/i.test(codec.replace(/\s/g, '')) || !size || Number(size[2]) > 720 || Number(attrs['FRAME-RATE'] || 0) > 30 || !lines[i + 1] || lines[i + 1].charAt(0) === '#') return;
      if (attrs.AUDIO) groups[attrs.AUDIO] = true;
      variants.push(line.replace(/,SUBTITLES="[^"]*"|,CLOSED-CAPTIONS="[^"]*"/g, ''), alias(url(lines[i + 1].trim(), base)));
    });
    if (!variants.length) throw fail('H.264/AAC yayın bulunamadı.');
    Object.keys(groups).forEach(function (group) { if (!audio.some(function (a) { return a.group === group; })) throw fail('Ses grubu bulunamadı.'); });
    audio.forEach(function (a) { if (groups[a.group]) out.push(a.line.replace(/URI="[^"]*"/, 'URI="' + alias(url(a.uri, base)) + '"')); });
    return out.concat(variants).join('\n') + '\n';
  }
  function textBytes(data) {
    if (!(data instanceof ArrayBuffer) || data.byteLength > 8388608) throw fail('Yayın listesi boyut sınırı.');
    var bytes = new Uint8Array(data), chunks = [], i;
    for (i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + 8192, bytes.length))));
    return chunks.join('');
  }
  context.registerLoader('youtube-hls', function (session) {
    var closed = false, heads = [], entries = [], lookup = {}, memory = 0, pending = [];
    function alias(real) {
      real = url(real); var at = real.length;
      ['/sq/', '/govp/', '/goap/', '/begin/'].forEach(function (marker) { var n = real.indexOf(marker); if (n >= 0 && n < at) at = n; });
      if (at === real.length) at = -1;
      var head = at >= 0 ? real.slice(0, at) : '', tail = at >= 0 ? real.slice(at) : real, h = head ? heads.indexOf(head) : -1;
      if (head && h < 0) { if (heads.length >= 64) throw fail('Yayın köken dizini sınırı.'); h = heads.length; heads.push(head); memory += head.length * 2; }
      var key = h + ':' + tail;
      if (Object.prototype.hasOwnProperty.call(lookup, key)) return prefix + 'u/' + lookup[key];
      memory += key.length * 4;
      if (entries.length >= 16000 || memory > 4194304) throw fail('Oturum yayın dizini sınırı.');
      var id = entries.length; entries.push({ head: h, tail: tail }); lookup[key] = id; return prefix + 'u/' + id;
    }
    function rewrite(text, base) {
      if (!/^\s*#EXTM3U/.test(text) || /SAMPLE-AES|KEYFORMAT=/i.test(text)) throw fail('Geçersiz medya listesi.');
      return text.split(/\r?\n/).map(function (line) {
        if (!line || line.charAt(0) === '#') return line.replace(/URI="([^"]+)"/g, function (match, value) { return 'URI="' + alias(url(value, base)) + '"'; });
        return alias(url(line.trim(), base));
      }).join('\n');
    }
    function track(task, transform) {
      pending.push(task);
      function remove() { var i = pending.indexOf(task); if (i >= 0) pending.splice(i, 1); }
      return { promise: task.promise.then(function (response) { remove(); if (closed) throw fail('Oturum kapalı.'); return transform ? transform(response) : response; }, function (e) { remove(); throw e; }), cancel: task.cancel };
    }
    return {
      load: function (requestUrl, options) {
        if (closed) throw fail('Oturum kapalı.');
        var master = requestUrl === start, real = master ? url(session.config.master) : requestUrl, m = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'u/(\\d+)$').exec(requestUrl);
        if (m) { var entry = entries[Number(m[1])]; if (!entry) throw fail('Medya bağlantısı artık geçerli değil.'); real = (entry.head < 0 ? '' : heads[entry.head]) + entry.tail; }
        else if (!master && requestUrl.indexOf(prefix) === 0) throw fail('Bilinmeyen oturum bağlantısı.');
        real = url(real);
        if (options.binary) return track(session.request(real, options));
        var copy = {}; Object.keys(options).forEach(function (key) { copy[key] = options[key]; }); copy.binary = true; copy.byteLimit = 8388608; copy.kind = 'playlist'; copy.referer = '';
        return track(session.request(real, copy), function (r) { var text = textBytes(r.data); return { data: master ? filter(text, real, alias) : rewrite(text, real), status: r.status, code: r.code, url: requestUrl }; });
      },
      destroy: function () { if (closed) return; closed = true; pending.slice().forEach(function (t) { try { t.cancel(); } catch (ignore) {} }); pending = []; entries = []; heads = []; lookup = {}; memory = 0; }
    };
  });
  root.P020YoutubeHls = {
    prepare: function (source, master) {
      var filtered = filter(master, source.url, function (v) { return v; });
      // The tested legacy AVPlay path stalls on these separate-audio masters.
      if (!/#EXT-X-MEDIA:[^\r\n]*TYPE=AUDIO/.test(master)) return source;
      source.loaderId = 'youtube-hls'; source.loaderConfig = { master: source.url }; source.url = start; source.preferredEngine = 'html5'; source.playbackRequirements = { customLoader: true, requiredHeaders: [] };
      var platform = shared.navigator && shared.navigator.userAgent || '';
      if (/\bTizen 7\.0(?:[; )]|$)/i.test(platform) && /^#EXT-X-STREAM-INF:.*\bRESOLUTION=\d+x360(?:,|$)/m.test(filtered)) {
        source.browserSplitAudio = true;
        source.browserSplitAudioHeight = 360;
      }
      return source;
    }, filter: filter
  };
})(window);
 return window; })();
  function fail(stage, message) { var e = Error('R020: ' + message); e.stage = stage; return e; }
  function Resolver() { this.client = context.createClient({ userAgent: root.navigator.userAgent }); this.generation = 0; this.media = null; }
  Resolver.prototype.cancel = function () { this.generation++; this.client.cancel(); if (this.media) { this.media.cancel(); this.media = null; } };
  Resolver.prototype.resolve = function (content, deadline, notify) {
    this.cancel();
    var self = this, generation = this.generation, url = I.publicUrl(content.pageUrl), page = url && new root.URL(url), rows = [], out = [], last;
    deadline = Math.min(deadline || Infinity, Date.now() + 30000);
    if (!page || page.origin !== base || page.search || page.hash || !/^\/[a-z0-9-]+-izle(?:-[a-z0-9-]+)?\.html$/.test(page.pathname)) return Promise.reject(fail('page', 'Film veya bölüm adresi geçersiz.'));
    function get(u, ref) {
      if (generation !== self.generation) { var cancelled = fail('cancel', 'İptal edildi.'); cancelled.cancelled = true; return Promise.reject(cancelled); }
      if (Date.now() >= deadline) return Promise.reject(fail('timeout', 'Kaynak süresi doldu.'));
      return self.client.get(u, ref, {}, { deadline: deadline, timeoutMs: Math.min(7000, deadline - Date.now()), byteLimit: 2097152 }).then(function (r) {
        if (generation !== self.generation) { var e = fail('cancel', 'İptal edildi.'); e.cancelled = true; throw e; } return r.body;
      });
    }
    function publish() { out.options = rows; if (notify) notify(out); }
    function save(source, row) {
      source.id = row.sourceId + '-' + out.length; source.label = row.label; source.packageKey = context.key;
      source.subtitles = source.subtitles || []; source.preferredEngine = source.preferredEngine || 'html5';
      out.push(source); row.status = 'ready'; row.stage = '';
    }
    function youtube(id, row) {
      row.label = 'YouTube'; self.media = mediaHelpers.YoutubeSource.createTask(id, deadline);
      return self.media.promise.then(function (source) { if (generation !== self.generation) throw fail('cancel', 'Oturum kapandı.'); self.media = null; save(source, row); });
    }
    function external(address, row) {
      var p = new root.URL(address), id = /^\/embed\/([A-Za-z0-9_-]{11})$/.exec(p.pathname);
      if (p.origin === 'https://www.youtube.com' && id) return youtube(id[1], row);
      if (!(p.origin === 'https://dzen.ru' && /^\/embed\/[A-Za-z0-9_-]{8,80}$/.test(p.pathname) || /^(?:https:\/\/ok.ru|https:\/\/odnoklassniki.ru)$/.test(p.origin) && /^\/videoembed\/\d+$/.test(p.pathname))) return Promise.reject(fail('embed', 'Kaynak adresi tanınmadı.'));
      return get(address, base + '/').then(function (body) {
        var data = null, stream, i, nodes, v, videoId = p.pathname.split('/').pop();
        if (p.origin === 'https://dzen.ru') {
          var meta = I.doc(body).querySelector('meta[property="og:vh-uuid"]'), re = /\bvar\s+_params\s*=\s*\(\s*/g, match;
          if (!meta || meta.content !== videoId) throw fail('identity', 'Dzen video kimliği eşleşmedi.');
          while ((match = re.exec(body))) { v = I.object(body.slice(match.index), /^var\s+_params\s*=\s*\(\s*/); v = v.ssrData && v.ssrData.exportResponse && v.ssrData.exportResponse.content; if (v && v.content_id === videoId) { data = v; break; } }
          stream = data && Array.isArray(data.streams) && data.streams.filter(function (x) { return x.type === 'hls'; })[0];
          stream = stream && I.publicUrl(stream.url); row.label = 'Dzen';
        } else {
          nodes = I.doc(body).querySelectorAll('[data-options]');
          for (i = 0; i < nodes.length; i++) { try { v = JSON.parse(nodes[i].getAttribute('data-options')); v = v.flashvars && v.flashvars.metadata; v = typeof v === 'string' ? JSON.parse(v) : v; if (v && v.movie && String(v.movie.movieId || v.movie.id) === videoId) { data = v; break; } } catch (ignore) {} }
          stream = data && I.publicUrl(data.hlsManifestUrl || data.ondemandHls || data.liveHlsManifestUrl); row.label = 'OK.ru';
        }
        if (!stream) throw fail('unavailable', row.label + ' yayın adresi vermedi.');
        return get(stream, address).then(function (manifest) { if (!/^\s*#EXTM3U/.test(manifest)) throw fail('manifest', 'Yayın listesi geçersiz.'); save({ url: stream, type: 'hls', referer: address }, row); });
      });
    }
    function inspect(body, sourcePage, row) {
      var d = I.doc(body), frame = d.querySelector('.video-container iframe'), address = frame && I.publicUrl(frame.getAttribute('data-wpfc-original-src') || frame.getAttribute('data-frame-src') || frame.getAttribute('src'), sourcePage), p = address && new root.URL(address);
      var rawFrame = frame && (frame.getAttribute('data-wpfc-original-src') || frame.getAttribute('data-frame-src') || frame.getAttribute('src')) || '', youtubeId = /\/templates\/youtube\.html#([A-Za-z0-9_-]{11})(?:\?|$)/.exec(rawFrame);
      if (youtubeId && p && p.origin === base && p.pathname === '/wp-content/plugins/wp-fastest-cache-premium/pro/templates/youtube.html') return youtube(youtubeId[1], row);
      if (p && (p.origin === 'https://dzen.ru' || p.origin === 'https://www.youtube.com' || p.origin === 'https://ok.ru' || p.origin === 'https://odnoklassniki.ru')) return external(address, row);
      if (!p || !((p.origin === 'https://canliplayer.com' && /^\/fireplayer\/video\/[a-f0-9]{32}$/.test(p.pathname)) || (p.origin === 'https://hlszone.com' && /^\/video\/[a-f0-9]{32}$/.test(p.pathname)))) return Promise.reject(fail('embed', 'Desteklenen etkin oynatıcı bulunamadı.'));
      row.label = p.hostname;
      return get(address, base + '/').then(function (playerBody) {
        if (!playerBody || !playerBody.trim()) throw fail('unavailable', 'Kaynak sunucusu boş yanıt verdi.');
        var identity = /\bFirePlayer\(\s*["']([a-f0-9]{32})["']/.exec(I.unpack(playerBody).join('\n'));
        if (!identity || p.pathname.slice(-32) !== identity[1]) throw fail('identity', 'Oynatıcı kimliği eşleşmedi.');
        var api = p.origin === 'https://canliplayer.com' ? address + '?do=getVideo' : p.origin + '/player/index.php?data=' + identity[1] + '&do=getVideo';
        return self.client.post(api, 'hash=' + identity[1] + '&r=' + encodeURIComponent(sourcePage) + '&s=', { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', Referer: address }, { deadline: deadline, timeoutMs: Math.min(7000, Math.max(1, deadline - Date.now())), byteLimit: 2097152 }).then(function (response) {
          if (generation !== self.generation) { var e = fail('cancel', 'İptal edildi.'); e.cancelled = true; throw e; }
          var data; try { data = JSON.parse(response.body); } catch (ignore) { throw fail('decode', 'Oynatma yanıtı okunamadı.'); }
          if (data && data.videoSrc) {
            var embed = I.publicUrl(data.videoSrc, address), wrapper = embed && new root.URL(embed);
            if (wrapper && wrapper.origin === base && wrapper.pathname === '/img/telif.php') {
              var wrapped = /(?:^|&)id=([^&]*)/.exec(wrapper.search.slice(1)), target = '';
              if (wrapped) { try { target = decodeURIComponent(wrapped[1]); } catch (ignore) {} }
              var match = /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})(?:&|$)/.exec(target);
              if (match) return youtube(match[1], row);
            }
            if (embed) return external(embed, row);
          }
          var candidates = data && data.hls === true ? [{ file: data.securedLink || data.videoSource }] : data && Array.isArray(data.videoSources) ? data.videoSources : [];
          return candidates.slice(0, 8).reduce(function (chain, candidate) { return chain.then(function () {
            var media = I.publicUrl(candidate.file, address), m = media && new root.URL(media);
            if (m && /(^|\.)googlevideo\.com$/.test(m.hostname)) {
              var poster = I.publicUrl(data.videoImage), posterUrl = poster && new root.URL(poster), videoId = posterUrl && posterUrl.origin === 'https://i.ytimg.com' && /^\/vi\/([A-Za-z0-9_-]{11})\//.exec(posterUrl.pathname);
              if (videoId) return youtube(videoId[1], row);
              row.label = 'YouTube'; save({ url: media, type: 'mp4', referer: '', preferredEngine: 'avplay', mp4Verified: false }, row); return;
            }
            if (m && m.origin === 'https://vmcdn.ciner.com.tr') {
              row.label = 'Show TV';
              if (/\.mp4$/i.test(m.pathname)) { save({ url: media, type: 'mp4', referer: address, preferredEngine: 'avplay' }, row); return; }
              return get(media, address).then(function (hls) { if (!/^\s*#EXTM3U/.test(hls)) throw fail('manifest', 'Show TV listesi geçersiz.'); save({ url: media, type: 'hls', referer: address }, row); });
            }
            if (m && m.origin === 'https://canliplayer.com' && /\/telif\.mp4$/.test(m.pathname)) throw fail('unavailable', 'İçeriğin yerine telif uyarısı döndü.');
            if (!m || !(/\.m3u8$/.test(m.pathname)) || !(m.origin === 'https://video.twimg.com' && /^\/amplify_video\//.test(m.pathname) || m.origin === 'https://hlszone.com' && /^\/cdn\/hls\//.test(m.pathname))) return;
            var mediaReferer = m.origin === 'https://video.twimg.com' ? '' : address;
            if (m.origin === 'https://video.twimg.com') row.label = 'Twitter HLS';
            return get(media, mediaReferer).then(function (body) {
              if (!/^\s*#EXTM3U/.test(body)) throw fail('manifest', 'Yayın listesi açılamadı.');
              if (/SAMPLE-AES|KEYFORMAT=/i.test(body)) throw fail('unsupported', 'Korumalı yayın desteklenmiyor.');
              out.push({ id: row.sourceId + '-' + out.length, label: row.label, url: media, type: 'hls', referer: mediaReferer, packageKey: context.key, preferredEngine: 'html5', subtitles: [] });
            });
          }); }, Promise.resolve()).then(function () { if (!out.some(function (s) { return s.id.indexOf(row.sourceId + '-') === 0; })) throw fail('unavailable', 'Desteklenen yayın adresi bulunamadı.'); row.status = 'ready'; row.stage = ''; });
        });
      });
    }
    return get(url, base + '/').then(function (body) {
      var doc = I.doc(body), pages = [url];
      Array.prototype.forEach.call(doc.querySelectorAll('.diziplus_part a[href]'), function (a) {
        var u = I.publicUrl(a.getAttribute('href'), url), p = u && new root.URL(u);
        if (p && p.origin === base && !p.search && !p.hash && p.pathname.indexOf(page.pathname + '/') === 0 && /^\d+$/.test(p.pathname.slice(page.pathname.length + 1)) && pages.indexOf(u) < 0 && pages.length < 8) pages.push(u);
      });
      rows = pages.map(function (u, n) { return { sourceId: 'r020-' + n, label: 'Tek Parça ' + (n + 1), status: 'pending', stage: 'embed' }; }); publish();
      return pages.reduce(function (promise, u, n) { return promise.then(function () {
        return (n ? get(u, url) : Promise.resolve(body)).then(function (b) { return inspect(b, u, rows[n]); }).catch(function (e) {
          if (e.cancelled) throw e; last = e; rows[n].status = 'error'; rows[n].stage = e.stage || 'network'; rows[n].detail = root.PlayerCore.safeMessage(e.message);
        }).then(publish);
      }); }, Promise.resolve());
    }).then(function () {
      if (generation !== self.generation) { var cancelled = fail('cancel', 'İptal edildi.'); cancelled.cancelled = true; throw cancelled; }
      if (out.length) return out; var e = last || fail('unavailable', 'Oynatılabilir kaynak bulunamadı.'); e.sourceOptions = rows; throw e;
    });
  };
  context.registerResolver({ create: function () { return new Resolver(); } });
})(window);
