(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), base = context.site.base, U = root.CatalogUtils, I = root.InertPlayerData;
  function safe(value, from) { var url = I.publicUrl(value, from || base + '/'), p = url && new root.URL(url); return p && p.origin === base && !p.hash ? p.href : ''; }
  function text(n) { return U.clean(n && n.textContent); }
  function title(n) { return U.clean(n).replace(/\s+(?:son bölüm.*|izle.*)$/i, ''); }
  function poster(img) {
    if (!img) return '';
    var fields = ['data-wpfc-original-src', 'data-src', 'data-catalog-src', 'data-frame-src', 'src'], url, i;
    for (i = 0; i < fields.length; i++) { url = safe(img.getAttribute(fields[i])); if (url) return url; }
    return '';
  }
  function key(url, type) { return 'p020:' + type + ':' + new root.URL(url).pathname; }
  function unique(rows) { var seen = {}; return rows.filter(function (r) { if (seen[r.contentId]) return false; seen[r.contentId] = true; return true; }); }
  function card(a) {
    var url = safe(a.getAttribute('href')), img = a.querySelector('img'), p = url && new root.URL(url), type;
    if (!p || p.search || !img) return null;
    type = /^\/kategori\/(?:(?:digi|e)\/)?[^/]+\/?$/.test(p.pathname) ? 'series' : /^\/[^/]+-izle(?:-hd)?\.html$/.test(p.pathname) && !/-bolum-izle/.test(p.pathname) ? 'movie' : '';
    if (!type || /fragman|tanitim|\d+-bolum/i.test(p.pathname)) return null;
    var name = title(a.getAttribute('title') || img.getAttribute('title') || img.getAttribute('alt') || text(a));
    if (!name) return null;
    return { contentId: key(url, type), providerId: 'p020', type: type, title: name, pageUrl: url, poster: poster(img), sources: [], subtitles: [] };
  }
  function list(body, url) {
    var doc = I.doc(body), scope = doc.querySelector('#main-content'), rows = [];
    if (!scope) throw Error('P020: Katalog alanı bulunamadı.');
    Array.prototype.forEach.call(scope.querySelectorAll('a[href]'), function (a) { var c = card(a); if (c) rows.push(c); });
    var n = scope.querySelector('a.next.page-numbers, a[rel="next"]'), next = n && safe(n.getAttribute('href'), url);
    if (!next) Array.prototype.some.call(scope.querySelectorAll('.sayfalama a[href]'), function (a) { if (text(a) !== '»') return false; next = safe(a.getAttribute('href'), url); return !!next; });
    return { cards: unique(rows), next: next && next !== url ? { url: next } : null };
  }
  function Provider() { this.client = context.createClient(); this.generation = 0; this.pending = 0; }
  Provider.prototype.cancel = function () { this.generation++; this.client.cancel(); };
  Provider.prototype.isIdle = function () { return this.pending === 0; };
  Provider.prototype.fetch = function (url, parse) {
    var self = this, generation = this.generation, end = Math.min(this.deadline || Infinity, Date.now() + 30000);
    if (!safe(url)) return Promise.reject(Error('P020: Adres reddedildi.'));
    this.pending++;
    return this.client.get(url, base + '/', {'User-Agent': root.navigator.userAgent}, { deadline: end, timeoutMs: Math.min(10000, Math.max(1, end - Date.now())) }).then(function (r) {
      self.pending--; if (generation !== self.generation) { var e = Error('İptal edildi'); e.cancelled = true; throw e; } return parse(r.body);
    }, function (e) { self.pending--; throw e; });
  };
  Provider.prototype.home = function () { return this.fetch(base + '/', function (b) { var r = list(b, base + '/').cards; return { hero: r[0], movies: r.filter(function (c) { return c.type === 'movie'; }), series: r.filter(function (c) { return c.type === 'series'; }), links: {} }; }); };
  Provider.prototype.list = function (q, next) { q = q || {}; var type = q.type === 'movie' ? 'movie' : 'series', catalog = q.filters && q.filters.catalog, path = type === 'movie' ? '/filmler' : catalog === 'digital' ? '/dijital-diziler-izle' : catalog === 'archive' ? '/dizi-arsivi' : '/diziler', url = next && safe(next.url) || base + path; return this.fetch(url, function (b) { var r = list(b, url); r.cards = r.cards.filter(function (c) { return c.type === type; }); return r; }); };
  Provider.prototype.search = function (q, force, next) { q = U.clean(q).slice(0, 100); if (!q) return Promise.resolve({ cards: [], next: null }); var url = next && safe(next.url) || base + '/?s=' + encodeURIComponent(q); return this.fetch(url, function (b) { return list(b, url); }); };
  Provider.prototype.detail = function (card) {
    var url = safe(card.pageUrl);
    if (!url) return Promise.reject(Error('P020: İçerik adresi geçersiz.'));
    if (card.type === 'episode') return Promise.resolve(root.PlayerCore.copy(card));
    return this.fetch(url, function (b) {
      var d = I.doc(b), scope = d.querySelector('#main-content'), h = scope && scope.querySelector('h1');
      if (!h) throw Error('P020: İçerik bilgileri okunamadı.');
      var r = root.PlayerCore.copy(card), seen = {};
      r.genres = []; r.cast = []; r.originalTitle = r.originalTitle || ''; r.year = r.year || null; r.imdb = r.imdb || 0; r.seasonLinks = [];
      Array.prototype.forEach.call(scope.querySelectorAll('.dizi-tur-link'), function (a) { var genre = text(a); if (genre && r.genres.indexOf(genre) < 0) r.genres.push(genre); });
      Array.prototype.forEach.call(scope.querySelectorAll('.dizimeta'), function (n) {
        var label = text(n), value = text(n.parentNode).slice(label.length).replace(/^\s*:\s*/, '').trim(), year;
        if (/Yapım Yılı/i.test(label)) { year = /\b(?:19|20)\d{2}\b/.exec(value); if (year) r.year = Number(year[0]); }
        if (/Oyuncular/i.test(label)) r.cast = value.split(',').map(function (v) { return U.clean(v); }).filter(function (v) { return !!v; });
        if (/IMDB/i.test(label)) r.imdb = Number(value.replace(',', '.')) || 0;
      });
      r.poster = poster(scope.querySelector('.category_image img, .cat-img img')) || r.poster;
      var descriptionMeta = d.querySelector('meta[name="description"]');
      r.title = title(text(h)); r.description = text(scope.querySelector('.cat_ozet, p.whitespace')) || U.clean(descriptionMeta && descriptionMeta.getAttribute('content')); r.episodes = []; r.seasons = []; r.sources = []; r.subtitles = [];
      if (r.type === 'series') Array.prototype.forEach.call(scope.querySelectorAll('.custom-scrollbar .bolumust a[href]'), function (a) {
        var u = safe(a.getAttribute('href')), m = u && /-(?:(\d+)-sezon-)?(\d+)-bolum(?:-final)?-izle(?:-[a-z0-9-]+)?\.html$/.exec(new root.URL(u).pathname);
        if (!m || seen[u]) return; seen[u] = true;
        r.episodes.push({ contentId: key(u, 'episode'), providerId: 'p020', pageUrl: u, type: 'episode', title: text(a.querySelector('.baslik')) || text(a), poster: r.poster, seriesPageUrl: url, seriesTitle: r.title, episode: { seriesId: r.contentId, seriesTitle: r.title, season: Number(m[1] || 1), number: Number(m[2]) }, sources: [], subtitles: [] });
      });
      r.episodes.sort(function (a, b) { return a.episode.season - b.episode.season || a.episode.number - b.episode.number; });
      r.episodes.forEach(function (e) { if (r.seasons.indexOf(e.episode.season) < 0) r.seasons.push(e.episode.season); });
      return r;
    });
  };
  Provider.prototype.identity = Provider.prototype.detail;
  Provider.prototype.options = function () { return Promise.resolve({ genres: [], years: [], languages: [], order: [{ value: 'site', label: 'Site sırası' }], quickFilters: [{ id: 'p020-local', label: 'Yerli Diziler', types: ['series'], query: { filters: { catalog: 'local' } } }, { id: 'p020-digital', label: 'Dijital Diziler', types: ['series'], query: { filters: { catalog: 'digital' } } }, { id: 'p020-archive', label: 'Dizi Arşivi', types: ['series'], query: { filters: { catalog: 'archive' } } }] }); };
  Provider.prototype.seriesLanguage = function () { return Promise.resolve({language: ''}); };
  function Resolver() { this.delegate = context.createResolver('r020'); }
  Resolver.prototype.cancel = function () { this.delegate.cancel(); };
  Resolver.prototype.resolve = function (c, d, n, h) { return this.delegate.resolve(c, d, n, h); };
  root.SiteRegistry.register({ id: 'p020', name: 'P020', base: base, prefix: 'p020:', storagePrefix: 'site.p020.', mark: 'P020', contentTypes: ['movie', 'series'], supportsQuickFilters: true, Provider: Provider, Resolver: Resolver, ui: { movieRail: 'Filmler', seriesRail: 'Diziler', defaultOrder: 'site' }, filterFields: function () { return []; } });
})(window);
