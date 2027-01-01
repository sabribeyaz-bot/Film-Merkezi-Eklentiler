/* ES5 site plugin for FilmMakinesi (filmmakinesi2.live). */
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
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, function (_, n) {
        return String.fromCharCode(Number(n));
      });
  }

  function slugFromUrl(u) {
    return String(u || '')
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/+|\/+$/g, '')
      .replace(/[^a-z0-9/_-]+/gi, '-');
  }

  function parseJsonLdObjects(html) {
    var out = [],
      re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
      m;
    while ((m = re.exec(html)) !== null) {
      try {
        var obj = JSON.parse(m[1]);
        if (obj && Array.isArray(obj['@graph'])) {
          for (var i = 0; i < obj['@graph'].length; i++) out.push(obj['@graph'][i]);
        } else if (obj) {
          out.push(obj);
        }
      } catch (ignore) {}
    }
    return out;
  }

  function cardsFromHtml(html, forcedType) {
    var cards = [], seen = {};
    var objs = parseJsonLdObjects(html), i, j;
    for (i = 0; i < objs.length; i++) {
      var o = objs[i];
      if (o && o['@type'] === 'ItemList' && Array.isArray(o.itemListElement)) {
        for (j = 0; j < o.itemListElement.length; j++) {
          var el = o.itemListElement[j];
          var url = el && (el.url || (el.item && el.item.url));
          var name = el && (el.name || (el.item && el.item.name));
          if (!url || !name || seen[url]) continue;
          seen[url] = true;
          var isSeries = forcedType === 'series' || /\/dizi\//i.test(url);
          cards.push({
            contentId: site.prefix + slugFromUrl(url),
            siteId: site.id,
            type: isSeries ? 'series' : 'movie',
            title: decodeHtml(trim(name)),
            pageUrl: url,
            poster: el.image || '',
            year: null
          });
        }
      }
    }
    if (cards.length) return cards;

    var linkRe = /<a[^>]+href=["'](https?:\/\/filmakinesi\.biz\/(?:film|dizi)\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      lm;
    while ((lm = linkRe.exec(html)) !== null) {
      var u = lm[1], inner = lm[2];
      if (/\/(?:izle|sezon-)\b/i.test(u) || seen[u]) continue;
      var imgM = inner.match(/<img[^>]+src=["']([^"']+)["']/i),
        altM = inner.match(/<img[^>]+alt=["']([^"']+)["']/i),
        title = altM ? altM[1].replace(/\s*(?:Film|Dizi)\s+izle$/i, '') : trim(inner.replace(/<[^>]+>/g, ' '));
      title = decodeHtml(trim(title));
      if (!title) continue;
      seen[u] = true;
      var ser = forcedType === 'series' || /\/dizi\//i.test(u);
      cards.push({
        contentId: site.prefix + slugFromUrl(u),
        siteId: site.id,
        type: ser ? 'series' : 'movie',
        title: title,
        pageUrl: u,
        poster: imgM ? imgM[1] : '',
        year: null
      });
    }
    return cards;
  }

  function nextPageFromHtml(html, currentPage) {
    var nextNum = (currentPage || 1) + 1;
    var re = new RegExp('href=["\']([^"\']*?[?&]page=' + nextNum + '(?:&[^"\']*)?)["\']', 'i');
    var m = String(html || '').match(re);
    return m ? decodeHtml(m[1]) : null;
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
    var self = this, token = this.generation;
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
    return Promise.all([
      this.fetchPage(site.base + '/'),
      this.fetchPage(site.base + '/diziler')
    ]).then(function (pages) {
      var movies = cardsFromHtml(pages[0], 'movie');
      var series = cardsFromHtml(pages[1], 'series');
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
    var q = query || {},
      isSeries = q.type === 'series',
      pageNum = next && next.page ? next.page : 1,
      url = next && next.url ? next.url : site.base + (q.genre ? '/tur/' + q.genre : isSeries ? '/diziler' : '/filmler');
    return this.fetchPage(url).then(function (html) {
      var cards = cardsFromHtml(html, isSeries ? 'series' : 'movie');
      var nxtUrl = nextPageFromHtml(html, pageNum);
      return {
        cards: cards,
        next: nxtUrl ? { url: nxtUrl, page: pageNum + 1 } : null
      };
    });
  };

  Provider.prototype.search = function (query) {
    var q = trim(query);
    if (!q) return Promise.resolve({ cards: [], next: null });
    return this.fetchPage(site.base + '/ara?q=' + encodeURIComponent(q)).then(function (html) {
      return { cards: cardsFromHtml(html, ''), next: null };
    });
  };

  Provider.prototype.detail = function (card) {
    var pageUrl = (card && card.pageUrl) || '';
    if (!pageUrl) return Promise.reject(new Error('Sayfa adresi eksik.'));
    return this.fetchPage(pageUrl).then(function (html) {
      var objs = parseJsonLdObjects(html),
        info = null,
        i;
      for (i = 0; i < objs.length; i++) {
        if (objs[i] && (objs[i]['@type'] === 'Movie' || objs[i]['@type'] === 'TVSeries')) {
          info = objs[i];
          break;
        }
      }
      var isSeries = (card && card.type === 'series') || /\/dizi\//i.test(pageUrl);
      var year = info && info.datePublished ? Number(String(info.datePublished).slice(0, 4)) || null : (card && card.year) || null;
      var genres = info && info.genre ? (Array.isArray(info.genre) ? info.genre : [info.genre]) : [];
      var episodes = [], seenEp = {};
      if (isSeries) {
        var epRe = new RegExp('href=["\'](' + site.base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/dizi/[^"\']+/sezon-(\\d+)/bolum-(\\d+))["\']', 'gi'),
          em;
        while ((em = epRe.exec(html)) !== null) {
          if (seenEp[em[1]]) continue;
          seenEp[em[1]] = true;
          var sn = Number(em[2]), bn = Number(em[3]);
          episodes.push({
            contentId: site.prefix + slugFromUrl(em[1]),
            type: 'episode',
            title: sn + '. Sezon ' + bn + '. Bölüm',
            pageUrl: em[1],
            episode: { season: sn, number: bn, seriesId: card.contentId }
          });
        }
      }
      return {
        contentId: card.contentId,
        siteId: site.id,
        type: isSeries ? 'series' : 'movie',
        title: (info && decodeHtml(info.name)) || card.title,
        originalTitle: (info && decodeHtml(info.alternateName)) || '',
        pageUrl: pageUrl,
        poster: (info && info.image) || card.poster || '',
        year: year,
        genres: genres,
        cast: [],
        description: (info && decodeHtml(info.description)) || '',
        synopsis: (info && decodeHtml(info.description)) || '',
        episodes: episodes,
        seasons: []
      };
    });
  };

  Provider.prototype.identity = Provider.prototype.detail;

  Provider.prototype.options = function () {
    return Promise.resolve({
      genres: [
        { value: 'aksiyon', label: 'Aksiyon' },
        { value: 'animasyon', label: 'Animasyon' },
        { value: 'bilim-kurgu', label: 'Bilim Kurgu' },
        { value: 'dram', label: 'Dram' },
        { value: 'fantastik', label: 'Fantastik' },
        { value: 'komedi', label: 'Komedi' },
        { value: 'korku', label: 'Korku' },
        { value: 'macera', label: 'Macera' },
        { value: 'suc', label: 'Suç' }
      ],
      order: [{ value: 'date', label: 'Varsayılan' }]
    });
  };

  function Resolver(log) {
    this.resolver = context.createResolver('r301', log);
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
    mark: 'FM',
    subtitle: 'FilmMakinesi',
    Provider: Provider,
    Resolver: Resolver,
    contentTypes: ['movie', 'series'],
    ui: {
      movieRail: 'FilmMakinesi Filmler',
      seriesRail: 'FilmMakinesi Diziler',
      defaultOrder: 'date',
      filterHint: 'FilmMakinesi',
      filterSummary: 'FilmMakinesi'
    },
    filterFields: function () {
      return ['genre', 'order'];
    },
    collectionQuery: function (type) {
      return { type: type, order: 'date' };
    }
  });
})(window);
