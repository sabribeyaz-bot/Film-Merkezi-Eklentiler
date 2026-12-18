/* P104: AnimeXin Donghua/Anime katalog adaptoru. ES5. */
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
  function absUrl(v) {
    var u;
    try { u = new root.URL(v, BASE + '/'); } catch (ignore) { return ''; }
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  }
  function toSeriesUrl(href) {
    var u;
    try { u = new root.URL(href, BASE + '/'); } catch (ignore) { return ''; }
    if (u.origin !== BASE) return '';
    var path = u.pathname;
    if (/^\/anime\/[a-z0-9-]+\/?$/i.test(path)) return BASE + path.replace(/\/?$/, '/');
    var ep = /^\/([a-z0-9-]+?)-episode-\d+[^/]*\/?$/i.exec(path);
    if (ep) return BASE + '/anime/' + ep[1] + '/';
    return '';
  }
  function cleanTitle(raw) {
    return text(raw)
      .replace(/\s+Episode\s+\d+.*$/i, '')
      .replace(/\s+Indonesia,?\s*English\s*Sub.*$/i, '')
      .replace(/\s+Subtitle.*$/i, '');
  }
  function parseCards(body) {
    var seen = {}, list = [], re = /<article\b[^>]*>([\s\S]{0,2000}?)<\/article>/gi, m;
    while ((m = re.exec(body || ''))) {
      var block = m[1];
      var a = /<a[^>]+href="(https:\/\/animexin\.dev\/[^"]+)"[^>]*>/i.exec(block);
      if (!a) continue;
      var sUrl = toSeriesUrl(a[1]);
      if (!sUrl || seen[sUrl]) continue;
      var slug = sUrl.replace(BASE + '/anime/', '').replace(/\/$/, '');
      var img = /<img[^>]+(?:data-src|src)="(https:\/\/[^"]+)"/i.exec(block);
      var t = /title="([^"]+)"/i.exec(block) || /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(block) || /alt="([^"]+)"/i.exec(block);
      var title = cleanTitle(t ? t[1] : slug.replace(/-/g, ' '));
      if (!title) continue;
      seen[sUrl] = true;
      var poster = img ? absUrl(img[1]) : '';
      list.push({
        contentId: site.prefix + 'series:' + slug,
        providerId: site.id,
        siteId: site.id,
        type: 'series',
        title: title,
        pageUrl: sUrl,
        poster: poster,
        posterLarge: poster,
        year: null,
        imdb: null,
        description: '',
        genres: ['Donghua / Anime'],
        catalogSection: 'animation',
        language: 'en'
      });
    }
    return list;
  }
  function parseEpisodes(body, parent) {
    var seen = {}, eps = [], start = body.indexOf('eplister');
    var chunk = start >= 0 ? body.slice(start, start + 180000) : body;
    var re = /<a[^>]+href="(https:\/\/animexin\.dev\/([^"]+))">([\s\S]{0,500}?)<\/a>/gi, m;
    while ((m = re.exec(chunk))) {
      var url = m[1], slug = m[2], inner = m[3];
      if (!/episode/i.test(slug) || seen[url]) continue;
      seen[url] = true;
      var numMatch = /<div[^>]+class="epl-num"[^>]*>\s*(\d+)/i.exec(inner) || /-episode-(\d+)/i.exec(slug);
      var num = numMatch ? Number(numMatch[1]) : 0;
      if (num < 1) continue;
      eps.push({
        contentId: site.prefix + 'episode:' + slug.replace(/\/$/, ''),
        providerId: site.id,
        type: 'episode',
        pageUrl: url,
        title: parent.title + ' · Ep ' + num,
        episodeTitle: 'Episode ' + num,
        poster: parent.poster,
        posterLarge: parent.posterLarge || parent.poster,
        year: parent.year,
        description: parent.description || '',
        episode: { seriesId: parent.contentId, seriesTitle: parent.title, season: 1, number: num }
      });
    }
    eps.sort(function (a, b) { return a.episode.number - b.episode.number; });
    return eps;
  }
  function cancelled() { var e = new Error('AnimeXin: işlem iptal edildi.'); e.cancelled = true; return e; }
  function Provider() { this.client = context.createClient(); this.generation = 0; this.pending = 0; this.homeCache = null; }
  Provider.prototype.cancel = function () { this.generation++; this.client.cancel(); };
  Provider.prototype.isIdle = function () { return this.pending === 0; };
  Provider.prototype.check = function (token) { if (token !== this.generation) throw cancelled(); };
  Provider.prototype.fetch = function (address, token) {
    var self = this; self.check(token); self.pending++;
    return self.client.get(address, BASE + '/', {}, { deadline: self.deadline || Date.now() + 30000, timeoutMs: 15000 }).then(function (r) {
      self.pending--; self.check(token); return r.body || '';
    }, function (e) { self.pending--; self.check(token); throw e; });
  };
  Provider.prototype.home = function () {
    var self = this, token = self.generation;
    if (self.homeCache) return Promise.resolve(self.homeCache);
    return self.fetch(BASE + '/', token).then(function (body) {
      var rows = parseCards(body);
      var out = { hero: rows[0] || null, movies: [], series: rows.slice(0, 48), genres: [], links: {} };
      self.homeCache = out;
      return out;
    });
  };
  Provider.prototype.list = function (query, next) {
    query = query || {};
    if (query.type === 'movie') return Promise.resolve({ cards: [], next: null });
    var self = this, token = self.generation, page = next && typeof next.page === 'number' ? next.page : 1;
    var url = page > 1 ? BASE + '/page/' + page + '/' : BASE + '/';
    return self.fetch(url, token).then(function (body) {
      var rows = parseCards(body);
      var hasNext = body.indexOf('/page/' + (page + 1) + '/') >= 0 && rows.length > 0;
      return { cards: rows, next: hasNext ? { page: page + 1 } : null };
    });
  };
  Provider.prototype.search = function (query) {
    var q = text(query);
    if (!q) return Promise.resolve({ cards: [], next: null });
    return this.fetch(BASE + '/?s=' + encodeURIComponent(q), this.generation).then(function (body) {
      return { cards: parseCards(body), next: null };
    });
  };
  Provider.prototype.detail = function (card) {
    var self = this, token = self.generation;
    return self.fetch(card.pageUrl, token).then(function (body) {
      var desc = /<div[^>]+class="[^"]*entry-content[^"]*"[^>]*>([\s\S]{0,1200}?)<\/div>/i.exec(body) || /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i.exec(body);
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
        genres: ['Donghua / Anime'],
        catalogSection: 'animation',
        cast: [],
        seasons: [1],
        episodes: []
      };
      out.episodes = parseEpisodes(body, out);
      return out;
    });
  };
  Provider.prototype.identity = Provider.prototype.detail;
  Provider.prototype.options = function () { return Promise.resolve({ genres: [], order: [{ value: 'default', label: 'Son Güncellenen' }] }); };
  function Resolver(log) { this.resolver = context.createResolver('r104', log); }
  Resolver.prototype.cancel = function () { this.resolver.cancel(); };
  Resolver.prototype.resolve = function (content, deadline, notify, hints) { return this.resolver.resolve(content, deadline, notify, hints); };
  root.SiteRegistry.register({
    id: site.id,
    name: site.name,
    base: site.base,
    prefix: site.prefix,
    storagePrefix: 'site.' + site.id + '.',
    mark: 'AX',
    subtitle: 'Donghua & Anime (EN/ID Sub)',
    Provider: Provider,
    Resolver: Resolver,
    contentTypes: ['series'],
    catalogSections: ['animation'],
    ui: { movieRail: 'Filmler', seriesRail: 'AnimeXin', defaultOrder: 'default', filterHint: 'AnimeXin', filterSummary: 'AnimeXin' },
    filterFields: function () { return ['order']; },
    collectionQuery: function (type) { return { type: type, order: 'default' }; }
  });
})(window);
