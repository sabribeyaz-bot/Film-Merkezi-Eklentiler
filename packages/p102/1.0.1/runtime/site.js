/* P102: Kanal D resmi dizi katalog adaptoru. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), site = context.site, BASE = site.base;
  function decode(v) {
    return String(v || '')
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
  }
  function text(v) { return decode(v).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''); }
  function fold(v) { return text(v).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/\u0307/g, ''); }
  function absUrl(v) {
    var u;
    try { u = new root.URL(v, BASE + '/'); } catch (ignore) { return ''; }
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  }
  function parseSeries(body) {
    var seen = {}, list = [], skip = /^\/(?:yayin-akisi|basvurular|foto-galeri|sinemalar|diziler|canli-yayin|programlar|haber|hakkimizda|iletisim)$/;
    var re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi, m;
    while ((m = re.exec(body || ''))) {
      var inner = m[2], link = /\bhref="(\/[a-z0-9-]+)"/i.exec(m[1]), path = link && link[1];
      if (!path || !/\bclass="[^"]*\bposter-card\b/i.test(m[1])) continue;
      if (skip.test(path) || seen[path]) continue;
      var imgMatch = /(?:data-src|src)=["'](https:\/\/[^"']+)["']/i.exec(inner);
      var altMatch = /alt=["']([^"']+)["']/i.exec(inner);
      if (!imgMatch || !altMatch) continue;
      var title = text(altMatch[1]);
      if (!title) continue;
      seen[path] = true;
      var poster = absUrl(imgMatch[1]);
      list.push({
        contentId: site.prefix + 'series:' + path.slice(1),
        providerId: site.id,
        siteId: site.id,
        type: 'series',
        title: title,
        pageUrl: BASE + path,
        poster: poster,
        posterLarge: poster,
        year: null,
        imdb: null,
        description: '',
        genres: ['Yerli Dizi'],
        language: ''
      });
    }
    return list;
  }
  function parseEpisodes(body, parent, slug) {
    var seen = {}, eps = [], re = new RegExp('href="(\\/' + slug + '\\/bolumler\\/([^"]+))"', 'gi'), m;
    while ((m = re.exec(body || ''))) {
      var path = m[1], epSlug = m[2];
      if (seen[path] || /fragman/i.test(epSlug)) continue;
      seen[path] = true;
      var numMatch = /(\d+)-bolum/i.exec(epSlug);
      var num = numMatch ? Number(numMatch[1]) : 0;
      eps.push({
        contentId: site.prefix + 'episode:' + slug + ':' + epSlug,
        providerId: site.id,
        type: 'episode',
        pageUrl: BASE + path,
        title: parent.title + ' · ' + (num ? num + '. Bölüm' : 'Son Bölüm'),
        episodeTitle: num ? num + '. Bölüm' : 'Son Bölüm',
        poster: parent.poster,
        posterLarge: parent.posterLarge || parent.poster,
        year: parent.year,
        description: parent.description || '',
        episode: { seriesId: parent.contentId, seriesTitle: parent.title, season: 1, number: num || 9999 }
      });
    }
    eps.sort(function (a, b) { return a.episode.number - b.episode.number; });
    var seq = 1;
    eps.forEach(function (ep) {
      if (ep.episode.number === 9999) ep.episode.number = seq;
      seq = Math.max(seq + 1, ep.episode.number + 1);
    });
    return eps;
  }
  function cancelled() { var e = new Error('Kanal D: işlem iptal edildi.'); e.cancelled = true; return e; }
  function Provider() { this.client = context.createClient(); this.generation = 0; this.pending = 0; this.cache = null; }
  Provider.prototype.cancel = function () { this.generation++; this.client.cancel(); };
  Provider.prototype.isIdle = function () { return this.pending === 0; };
  Provider.prototype.check = function (token) { if (token !== this.generation) throw cancelled(); };
  Provider.prototype.fetch = function (address, token) {
    var self = this; self.check(token); self.pending++;
    return self.client.get(address, BASE + '/', {}, { deadline: self.deadline || Date.now() + 30000, timeoutMs: 15000 }).then(function (r) {
      self.pending--; self.check(token); return r.body || '';
    }, function (e) { self.pending--; self.check(token); throw e; });
  };
  Provider.prototype.allSeries = function (token) {
    var self = this;
    if (self.cache) return Promise.resolve(self.cache);
    return self.fetch(BASE + '/diziler', token).then(function (body) {
      var rows = parseSeries(body);
      self.cache = rows;
      return rows;
    });
  };
  Provider.prototype.home = function () {
    return this.allSeries(this.generation).then(function (rows) {
      return { hero: rows[0] || null, movies: [], series: rows.slice(0, 48), genres: [], links: {} };
    });
  };
  Provider.prototype.list = function (query, next) {
    query = query || {};
    if (query.type === 'movie') return Promise.resolve({ cards: [], next: null });
    var offset = next && typeof next.offset === 'number' ? next.offset : 0;
    return this.allSeries(this.generation).then(function (rows) {
      return { cards: rows.slice(offset, offset + 48), next: offset + 48 < rows.length ? { offset: offset + 48 } : null };
    });
  };
  Provider.prototype.search = function (query) {
    var q = fold(query);
    if (!q) return Promise.resolve({ cards: [], next: null });
    return this.allSeries(this.generation).then(function (rows) {
      return { cards: rows.filter(function (c) { return fold(c.title).indexOf(q) >= 0; }), next: null };
    });
  };
  Provider.prototype.detail = function (card) {
    var self = this, token = self.generation, slug = card.pageUrl.replace(BASE + '/', '').replace(/\/.*$/, '');
    return self.fetch(BASE + '/' + slug + '/bolumler', token).then(function (body) {
      var desc = /<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i.exec(body);
      var out = {
        contentId: card.contentId,
        providerId: site.id,
        type: 'series',
        title: card.title,
        pageUrl: card.pageUrl,
        poster: card.poster,
        posterLarge: card.posterLarge || card.poster,
        year: card.year || null,
        description: desc ? text(desc[1]) : (card.description || ''),
        genres: ['Yerli Dizi'],
        cast: [],
        seasons: [1],
        episodes: []
      };
      out.episodes = parseEpisodes(body, out, slug);
      return out;
    });
  };
  Provider.prototype.identity = Provider.prototype.detail;
  Provider.prototype.options = function () { return Promise.resolve({ genres: [], order: [{ value: 'default', label: 'Varsayılan' }] }); };
  function Resolver(log) { this.resolver = context.createResolver('r102', log); }
  Resolver.prototype.cancel = function () { this.resolver.cancel(); };
  Resolver.prototype.resolve = function (content, deadline, notify, hints) { return this.resolver.resolve(content, deadline, notify, hints); };
  root.SiteRegistry.register({
    id: site.id,
    name: site.name,
    base: site.base,
    prefix: site.prefix,
    storagePrefix: 'site.' + site.id + '.',
    mark: 'KND',
    subtitle: 'Resmî dizi arşivi',
    Provider: Provider,
    Resolver: Resolver,
    contentTypes: ['series'],
    ui: { movieRail: 'Filmler', seriesRail: 'Kanal D Dizileri', defaultOrder: 'default', filterHint: 'Kanal D', filterSummary: 'Kanal D' },
    filterFields: function () { return ['order']; },
    collectionQuery: function (type) { return { type: type, order: 'default' }; }
  });
})(window);
