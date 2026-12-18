/* ES5 site plugin for Dizibal (dizibal.org). */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(),
    site = context.site;

  function trim(s) {
    return String(s || '').replace(/^\s+|\s+$/g, '');
  }

  function decodeHtml(s) {
    return String(s || '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, function (_, n) {
        return String.fromCharCode(Number(n));
      });
  }

  function absUrl(u) {
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (/^\/\//.test(u)) return 'https:' + u;
    return site.base + (u.charAt(0) === '/' ? u : '/' + u);
  }

  function slugFromUrl(u) {
    return String(u || '')
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/+|\/+$/g, '')
      .replace(/[^a-z0-9/_-]+/gi, '-');
  }

  function cardsFromHtml(html, forcedType) {
    var cards = [],
      seen = {},
      re = /<a[^>]+href=["'](https?:\/\/dizibal\.org\/(movie|series|dizi|anime)\/[^"'#?]+|\/(?:movie|series|dizi|anime)\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      m;
    while ((m = re.exec(html)) !== null) {
      var pageUrl = absUrl(m[1]).replace(/\/+$/, '');
      if (/\/season\/\d+\/episode\/\d+$/i.test(pageUrl)) continue;
      if (seen[pageUrl]) continue;
      var inner = m[3];
      var imgM = inner.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i),
        altM = inner.match(/<img[^>]+alt=["']([^"']+)["']/i),
        hM = inner.match(/<(?:h[1-6]|span|div)[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/(?:h[1-6]|span|div)>/i);
      var title = decodeHtml(trim((hM ? hM[1] : altM ? altM[1] : inner).replace(/<[^>]+>/g, ' ')));
      if (!title || title.length < 2 || /^(izle|filmler|diziler|detay)$/i.test(title)) continue;
      seen[pageUrl] = true;
      var kind = forcedType || (m[2] === 'movie' ? 'movie' : 'series');
      cards.push({
        contentId: site.prefix + slugFromUrl(pageUrl),
        siteId: site.id,
        type: kind,
        title: title,
        pageUrl: pageUrl,
        poster: imgM ? absUrl(imgM[1]) : '',
        year: null
      });
    }
    return cards;
  }

  function metaContent(html, key) {
    var re = new RegExp('<meta[^>]+(?:property|name)=["\']' + key + '["\'][^>]+content=["\']([^"\']*)["\']', 'i');
    var m = String(html || '').match(re);
    return m ? decodeHtml(trim(m[1])) : '';
  }

  function Provider() {
    this.generation = 0;
    this.client = context.createClient();
  }

  Provider.prototype.cancel = function () {
    this.generation++;
    this.client.cancel();
  };

  Provider.prototype.isIdle = function () {
    return true;
  };

  Provider.prototype.fetchPage = function (url) {
    var self = this,
      token = this.generation;
    return this.client.get(url, site.base + '/', {}).then(function (r) {
      if (token !== self.generation) {
        var e = new Error('Cancelled');
        e.cancelled = true;
        throw e;
      }
      return String(r.body || '');
    });
  };

  Provider.prototype.home = function () {
    var self = this;
    return Promise.all([self.fetchPage(site.base + '/filmler'), self.fetchPage(site.base + '/diziler')]).then(function (res) {
      var movies = cardsFromHtml(res[0], 'movie');
      var series = cardsFromHtml(res[1], 'series');
      return {
        hero: movies[0] || series[0] || null,
        movies: movies,
        series: series,
        genres: [],
        links: {}
      };
    });
  };

  Provider.prototype.list = function (query, next) {
    var q = query || {};
    var type = q.type === 'series' ? 'series' : 'movie';
    var page = next && next.page ? next.page : 1;
    var basePath = type === 'series' ? '/diziler' : '/filmler';
    var url = next && next.url ? next.url : site.base + basePath + (page > 1 ? '?page=' + page : '');
    return this.fetchPage(url).then(function (html) {
      var cards = cardsFromHtml(html, type);
      var hasNext = html.indexOf('page=' + (page + 1)) >= 0;
      return {
        cards: cards,
        next: hasNext ? { page: page + 1, url: site.base + basePath + '?page=' + (page + 1) } : null
      };
    });
  };

  Provider.prototype.search = function (query) {
    var q = trim(query);
    if (!q) return Promise.resolve({ cards: [], next: null });
    var url = site.base + '/ara/oneri?q=' + encodeURIComponent(q);
    return this.fetchPage(url).then(function (body) {
      var data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        return { cards: [], next: null };
      }
      var cards = [];
      ['movies', 'series', 'anime'].forEach(function (bucket) {
        var list = Array.isArray(data && data[bucket]) ? data[bucket] : [];
        var type = bucket === 'movies' ? 'movie' : 'series';
        list.forEach(function (item) {
          if (!item || !item.url || !item.title) return;
          var pageUrl = absUrl(item.url).replace(/\/+$/, '');
          cards.push({
            contentId: site.prefix + slugFromUrl(pageUrl),
            siteId: site.id,
            type: type,
            title: decodeHtml(trim(item.title)),
            originalTitle: item.alt ? decodeHtml(trim(item.alt)) : '',
            pageUrl: pageUrl,
            poster: item.poster ? absUrl(item.poster) : '',
            year: item.year ? Number(item.year) : null,
            rating: item.rating ? Number(item.rating) : null
          });
        });
      });
      return { cards: cards, next: null };
    });
  };

  Provider.prototype.detail = function (card) {
    var pageUrl = absUrl(card && card.pageUrl);
    if (!pageUrl) return Promise.reject(new Error('Sayfa adresi bulunamadı.'));
    var isSeries = (card && card.type === 'series') || /\/(?:series|dizi|anime)\//i.test(pageUrl);
    return this.fetchPage(pageUrl).then(function (html) {
      var title = metaContent(html, 'og:title') || (card && card.title) || '';
      title = trim(title.replace(/\s*[-|].*$/i, '').replace(/\s+izle$/i, ''));
      var poster = metaContent(html, 'og:image') || (card && card.poster) || '';
      var desc = metaContent(html, 'og:description') || metaContent(html, 'description');
      var ym = html.match(/\b(19\d{2}|20\d{2})\b/);
      var episodes = [],
        seasonsMap = {},
        seenEp = {};
      if (isSeries) {
        var epRe = /href=["'](https?:\/\/dizibal\.org\/[^"']+\/season\/(\d+)\/episode\/(\d+)[^"']*|\/[^"']+\/season\/(\d+)\/episode\/(\d+)[^"']*)["']/gi,
          em;
        while ((em = epRe.exec(html)) !== null) {
          var epUrl = absUrl(em[1]).replace(/\/+$/, '');
          if (seenEp[epUrl]) continue;
          seenEp[epUrl] = true;
          var sNum = Number(em[2] || em[4] || 1);
          var eNum = Number(em[3] || em[5] || 1);
          seasonsMap[sNum] = true;
          episodes.push({
            id: site.prefix + slugFromUrl(epUrl),
            title: sNum + '. Sezon ' + eNum + '. Bölüm',
            season: sNum,
            episode: eNum,
            pageUrl: epUrl
          });
        }
        episodes.sort(function (a, b) {
          return a.season - b.season || a.episode - b.episode;
        });
      }
      var seasons = Object.keys(seasonsMap)
        .map(function (n) {
          return { season: Number(n), title: n + '. Sezon' };
        })
        .sort(function (a, b) {
          return a.season - b.season;
        });

      return {
        contentId: (card && card.contentId) || site.prefix + slugFromUrl(pageUrl),
        siteId: site.id,
        type: isSeries ? 'series' : 'movie',
        title: title || (card && card.title) || '',
        originalTitle: (card && card.originalTitle) || '',
        pageUrl: pageUrl,
        poster: poster,
        year: ym ? Number(ym[1]) : (card && card.year) || null,
        genres: [],
        cast: [],
        description: desc,
        synopsis: desc,
        episodes: episodes,
        seasons: seasons
      };
    });
  };

  Provider.prototype.identity = Provider.prototype.detail;

  Provider.prototype.options = function () {
    return Promise.resolve({
      genres: [],
      order: [{ value: 'date', label: 'Son Eklenenler' }]
    });
  };

  function Resolver(log) {
    this.resolver = context.createResolver('r401', log);
  }
  Resolver.prototype.cancel = function () {
    this.resolver.cancel();
  };
  Resolver.prototype.resolve = function (content, deadline, notify, hints) {
    return this.resolver.resolve(content, deadline, notify, hints);
  };

  root.SiteRegistry.register({
    id: site.id,
    name: site.name,
    base: site.base,
    prefix: site.prefix,
    storagePrefix: 'site.' + site.id + '.',
    mark: 'DB',
    subtitle: 'Dizibal',
    Provider: Provider,
    Resolver: Resolver,
    contentTypes: ['movie', 'series'],
    ui: {
      movieRail: 'Dizibal Filmler',
      seriesRail: 'Dizibal Diziler',
      defaultOrder: 'date',
      filterHint: 'Dizibal',
      filterSummary: 'Dizibal'
    },
    filterFields: function () {
      return ['order'];
    },
    collectionQuery: function (type) {
      return { type: type, order: 'date' };
    }
  });
})(window);
