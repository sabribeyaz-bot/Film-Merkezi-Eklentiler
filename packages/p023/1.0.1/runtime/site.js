/* P023 catalog adapter. ES5. Only inert document data is read. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), U = root.CatalogUtils, I = root.InertPlayerData;
  var base = context.site.base, id = 'p023';
  var pathPattern = /^\/(film|dizi)\/([a-z0-9-]+)(?:\/sezon\/([1-9]\d*)\/bolum\/([1-9]\d*))?\/?$/;
  var userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  function fail(message) { var e = new Error('P023: ' + message); e.stage = 'catalog'; return e; }
  function safe(value, from) {
    var u = I.publicUrl(value, from || base + '/'), p = u && new root.URL(u);
    return p && p.origin === base && !p.port && !p.hash ? u : '';
  }
  function text(node, selector) { var n = selector && node ? node.querySelector(selector) : node; return U.clean(n && n.textContent); }
  function image(node, page) { return node ? safe(node.getAttribute('data-frame-src') || node.getAttribute('src'), page) : ''; }
  function card(page, title, poster, year) {
    var url = safe(page), p = url && new root.URL(url), m = p && pathPattern.exec(p.pathname);
    if (!m || p.search || !title || (m[1] === 'film' && m[3])) return null;
    var type = m[3] ? 'episode' : m[1] === 'film' ? 'movie' : 'series';
    var c = {providerId: id, contentId: id + ':' + type + ':' + p.pathname.replace(/\/$/, ''),
      type: type, rawType: type, title: title, rawTitle: title, year: year || null, rawYear: year || null,
      pageUrl: base + p.pathname.replace(/\/$/, ''), poster: poster || '', sources: [], subtitles: []};
    if (type === 'episode') {
      c.seriesPageUrl = base + '/dizi/' + m[2];
      c.episode = {seriesId: id + ':series:/dizi/' + m[2], season: Number(m[3]), number: Number(m[4])};
    }
    return c;
  }
  function catalog(body, page) {
    var doc = I.doc(body), main = doc.querySelector('main'), seen = {}, rows = [];
    if (!main || !main.querySelector('h1')) throw fail('Katalog alanı okunamadı.');
    Array.prototype.forEach.call(main.querySelectorAll('article.media-card'), function (article) {
      var a = article.parentNode, url = a && safe(a.getAttribute('href'), page), poster = article.querySelector('img');
      var yearMatch = text(article).match(/\b(?:19|20)\d{2}\s*$/), c = card(url, U.clean(poster && poster.getAttribute('alt')), image(poster, page), yearMatch ? Number(yearMatch[0]) : null);
      if (!c || c.type === 'episode' || seen[c.contentId]) return;
      var score = text(article.querySelector('.text-gold')).match(/\b(\d(?:\.\d)?)\s*$/);
      if (score) c.imdb = Number(score[1]);
      seen[c.contentId] = true; rows.push(c);
    });
    var current = new root.URL(page), pageNumber = Number((/[?&]page=(\d+)(?:&|$)/.exec(current.search) || [])[1] || 1), next = null;
    Array.prototype.some.call(main.querySelectorAll('nav a[href]'), function (a) {
      var u = safe(a.getAttribute('href'), page), p = u && new root.URL(u);
      if (!p || p.pathname !== current.pathname || Number((/[?&]page=(\d+)(?:&|$)/.exec(p.search) || [])[1]) !== pageNumber + 1) return false;
      var search = current.search.replace(/([?&])page=\d+(?=&|$)/, '$1page=' + (pageNumber + 1));
      if (search === current.search) search += (search ? '&' : '?') + 'page=' + (pageNumber + 1);
      next = {url: current.origin + current.pathname + search}; return true;
    });
    return {cards: rows, next: next};
  }
  function schema(body, page) {
    var result = null;
    var pattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi, match;
    while ((match = pattern.exec(body))) {
      try {
        var value = JSON.parse(match[1]);
        if (value && ['Movie', 'TVSeries', 'TVEpisode'].indexOf(value['@type']) >= 0 &&
            safe(value.url) === page) { result = value; break; }
      } catch (ignore) {}
    }
    if (!result) throw fail('İçeriğe ait bilgi kaydı bulunamadı.');
    return result;
  }
  function detail(body, page, input, identityOnly) {
    var doc = I.doc(body), main = doc.querySelector('main'), m = pathPattern.exec(new root.URL(page).pathname), data = schema(body, page);
    var primary = main && main.querySelector('section') || main, title = text(primary, 'h1') || U.clean(data.name);
    var isEpisode = data['@type'] === 'TVEpisode';
    if (!m || !main || !title || (isEpisode !== !!m[3]) ||
        (!isEpisode && (data['@type'] === 'Movie') !== (m[1] === 'film'))) throw fail('İçerik türü veya adresi eşleşmedi.');
    var date = !isEpisode && /^((?:19|20)\d{2})-/.exec(data.datePublished || '');
    var c = card(page, isEpisode ? U.clean(data.partOfSeries && data.partOfSeries.name) + ' · ' + m[3] + '. Sezon ' + m[4] + '. Bölüm' : title,
      image(primary.querySelector('img[data-fallback-aspect="poster"]'), page) || input.poster, date ? Number(date[1]) : input.year);
    c.description = U.clean(data.description); c.genres = Array.isArray(data.genre) ? data.genre.map(U.clean) : [];
    c.identityCategories = c.genres.slice(); c.cast = (data.actor || []).map(function (a) { return U.clean(a.name); }).filter(Boolean);
    c.directors = (data.director || []).map(function (a) { return U.clean(a.name); }).filter(Boolean);
    c.imdb = data.aggregateRating && Number(data.aggregateRating.ratingValue) || null;
    var duration = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(data.duration || '');
    c.duration = duration ? Number(duration[1] || 0) * 3600 + Number(duration[2] || 0) * 60 : null;
    c.identityEvidence = {version: 2, pageUrl: c.pageUrl, title: c.title, type: c.type, typeVerified: true,
      year: c.year, yearVerified: !!date, detailChecked: true, checkedAt: Date.now(), categories: c.genres.slice()};
    c.seasons = []; c.episodes = []; c.seasonLinks = [];
    if (c.genres.some(function (g) { return /^(?:Animasyon|Anime)$/i.test(g); })) c.catalogSection = 'animation';
    if (isEpisode) {
      if (Number(data.episodeNumber) !== c.episode.number || !data.partOfSeason || Number(data.partOfSeason.seasonNumber) !== c.episode.season ||
          safe(data.partOfSeries && data.partOfSeries.url) !== c.seriesPageUrl) throw fail('Bölüm kimliği eşleşmedi.');
      c.episodeTitle = U.clean(data.name); c.seriesTitle = U.clean(data.partOfSeries.name); c.episode.seriesTitle = c.seriesTitle;
    }
    if (c.type !== 'series' || identityOnly) return c;
    var seen = {};
    Array.prototype.forEach.call(main.querySelectorAll('a[href]'), function (a) {
      var u = safe(a.getAttribute('href'), page), p = u && new root.URL(u), n = p && pathPattern.exec(p.pathname);
      if (!n || !n[3] || n[2] !== m[2] || p.search || !a.querySelector('img')) return;
      var key = n[3] + ':' + n[4]; if (seen[key]) return; seen[key] = true;
      var e = card(u, c.title + ' · ' + n[3] + '. Sezon ' + n[4] + '. Bölüm', image(a.querySelector('img'), page) || c.poster, c.year);
      e.episodeTitle = U.clean(a.querySelector('img').getAttribute('alt'));
      e.description = text(a, 'p'); e.seriesTitle = c.title; e.episode.seriesTitle = c.title; e.genres = c.genres.slice(); e.catalogSection = c.catalogSection || '';
      c.episodes.push(e); if (c.seasons.indexOf(e.episode.season) < 0) c.seasons.push(e.episode.season);
    });
    c.episodes.sort(function (a, b) { return a.episode.season - b.episode.season || a.episode.number - b.episode.number; });
    c.seasons.sort(function (a, b) { return a - b; });
    if (!c.episodes.length) throw fail('Bölüm listesi bulunamadı.');
    return c;
  }
  function Provider() { this.client = context.createClient(); this.generation = 0; this.pending = 0; }
  Provider.prototype.cancel = function () { this.generation++; this.client.cancel(); };
  Provider.prototype.isIdle = function () { return this.pending === 0; };
  Provider.prototype.get = function (page, parse) {
    var self = this, token = self.generation, end = Math.min(self.deadline || Infinity, Date.now() + 30000);
    if (!safe(page)) return Promise.reject(fail('Adres izinli değil.'));
    self.pending++;
    return self.client.get(page, base + '/', {'User-Agent': userAgent, Accept: 'text/html'},
      {deadline: end, timeoutMs: Math.min(10000, Math.max(1, end - Date.now())), byteLimit: 2097152}).then(function (r) {
      self.pending--;
      if (token !== self.generation) { var e = fail('İptal edildi.'); e.cancelled = true; throw e; }
      return parse(r.body);
    }, function (error) { self.pending--; if (token !== self.generation) error.cancelled = true; throw error; });
  };
  Provider.prototype.list = function (q, next) {
    q = q || {}; var self = this, kinds = q.section === 'animation' ? ['movie', 'series'] : [q.type === 'series' ? 'series' : 'movie'];
    if (q.section && q.section !== 'animation') return Promise.resolve({cards: [], next: null});
    var order = q.order || 'popular', orders = {popular: 'popularity',newest: 'newest',imdb: 'rating',oldest: 'oldest'};
    var genres = {'aksiyon':'15','bilim-kurgu':'11','komedi':'4','romantik':'3'}, genre = q.filters && q.filters.genre || '';
    if (!orders[order] || genre && !genres[genre]) return Promise.reject(fail('Filtre veya sıralama desteklenmiyor.'));
    var signature = JSON.stringify(q), lane = next ? next.lane : 0, number = next ? next.page : 1;
    if (next && next.signature !== signature || number < 1 || number % 1 || number > 2000 || lane < 0 || lane >= kinds.length) return Promise.reject(fail('Devam sayfası geçersiz.'));
    var url = base + (kinds[lane] === 'series' ? '/diziler' : '/filmler') + '?sort=' + orders[order] +
      (q.section === 'animation' ? '&genre_id=' + (next && next.anime ? '1' : '18') : genre ? '&genre_id=' + genres[genre] : '') + '&page=' + number;
    return self.get(url, function (body) {
      var result = catalog(body, url);
      result.cards = result.cards.filter(function (c) { return c.type === kinds[lane]; });
      if (q.section === 'animation') result.cards.forEach(function (c) { c.catalogSection = 'animation'; });
      var cursor = result.next ? {lane: lane, page: number + 1} : null;
      if (!cursor && q.section === 'animation') {
        if (!(next && next.anime)) cursor = {lane: lane, page: 1, anime: true};
        else if (lane + 1 < kinds.length) cursor = {lane: lane + 1, page: 1};
      } else if (cursor && next && next.anime) cursor.anime = true;
      if (cursor) cursor.signature = signature;
      result.next = cursor; return result;
    });
  };
  Provider.prototype.home = function () {
    var self = this;
    return self.list({type: 'movie'}).then(function (movies) { return self.list({type: 'series'}).then(function (series) {
      return {hero: movies.cards[0] || series.cards[0] || null, movies: movies.cards, series: series.cards, links: {}};
    }); });
  };
  Provider.prototype.search = function (query) {
    query = U.clean(query).slice(0, 100); var self = this;
    if (!query) return Promise.resolve({cards: [], next: null});
    var url = base + '/ara?q=' + encodeURIComponent(query);
    return self.get(url, function (body) { return catalog(body, url); });
  };
  Provider.prototype.readDetail = function (input, identityOnly) {
    var url = safe(input.pageUrl), p = url && new root.URL(url), self = this;
    if (!p || p.search || !pathPattern.test(p.pathname)) return Promise.reject(fail('İçerik adresi geçersiz.'));
    url = base + p.pathname.replace(/\/$/, '');
    return self.get(url, function (body) { return detail(body, url, input, identityOnly); });
  };
  Provider.prototype.detail = function (c) { return this.readDetail(c, false); };
  Provider.prototype.identity = function (c) { return this.readDetail(c, true); };
  Provider.prototype.options = function () {
    return Promise.resolve({genres: [], years: [], languages: [], quickFilters: [
      {id:'new',label:'Yeni eklenenler',query:{order:'newest'}},
      {id:'most-viewed',label:'En popüler',query:{order:'popular'}},
      {id:'genre:action',label:'Aksiyon',query:{filters:{genre:'aksiyon'}}},
      {id:'genre:science-fiction',label:'Bilim Kurgu',query:{filters:{genre:'bilim-kurgu'}}},
      {id:'genre:comedy',label:'Komedi',query:{filters:{genre:'komedi'}}},
      {id:'genre:romance',label:'Romantik',query:{filters:{genre:'romantik'}}}
    ]});
  };
  function Resolver() { this.delegate = context.createResolver('r023'); }
  Resolver.prototype.cancel = function () { this.delegate.cancel(); };
  Resolver.prototype.resolve = function (c, d, n, h) { return this.delegate.resolve(c, d, n, h); };
  root.SiteRegistry.register({id: id,name:'P023',base:base,prefix:id+':',storagePrefix:'site.'+id+'.',mark:'P023',
    contentTypes:['movie','series'],catalogSections:['animation'],supportsQuickFilters:true,Provider:Provider,Resolver:Resolver,
    ui:{movieRail:'Filmler',seriesRail:'Diziler',defaultOrder:'site'},filterFields:function(){return [];}});
})(window);

