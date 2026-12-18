/* ES5 site plugin for FilmDozu (filmdozu.com). */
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

  function cardsFromHtml(html) {
    var cards = [],
      seen = {},
      re = /<article[^>]*class=["'][^"']*\bcard\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi,
      m;
    while ((m = re.exec(html)) !== null) {
      var block = m[1];
      var hrefM = block.match(/<a[^>]+href=["']([^"']*\/film\/[^"'#?]+)["']/i);
      if (!hrefM) continue;
      var pageUrl = absUrl(hrefM[1]);
      if (seen[pageUrl]) continue;
      var imgM = block.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i),
        titleM = block.match(/<h3[^>]*class=["'][^"']*card-title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i),
        altM = block.match(/<img[^>]+alt=["']([^"']+)["']/i);
      var title = decodeHtml(trim((titleM ? titleM[1] : altM ? altM[1] : '').replace(/<[^>]+>/g, ' ')));
      if (!title) continue;
      seen[pageUrl] = true;
      var yearM = block.match(/\b(19\d{2}|20\d{2})\b/);
      cards.push({
        contentId: site.prefix + slugFromUrl(pageUrl),
        siteId: site.id,
        type: 'movie',
        title: title,
        pageUrl: pageUrl,
        poster: imgM ? absUrl(imgM[1]) : '',
        year: yearM ? Number(yearM[1]) : null
      });
    }
    if (cards.length) return cards;

    var linkRe = /<a[^>]+href=["']((?:https?:\/\/filmdozu\.com)?\/film\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      lm;
    while ((lm = linkRe.exec(html)) !== null) {
      var u = absUrl(lm[1]);
      if (seen[u]) continue;
      var inner = lm[2];
      var iM = inner.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i),
        aM = inner.match(/<img[^>]+alt=["']([^"']+)["']/i);
      var t = decodeHtml(trim((aM ? aM[1] : inner.replace(/<[^>]+>/g, ' '))));
      if (!t) continue;
      seen[u] = true;
      cards.push({
        contentId: site.prefix + slugFromUrl(u),
        siteId: site.id,
        type: 'movie',
        title: t,
        pageUrl: u,
        poster: iM ? absUrl(iM[1]) : '',
        year: null
      });
    }
    return cards;
  }

  function nextPageFromHtml(html, currentPage) {
    var nextNum = (currentPage || 1) + 1;
    var re = new RegExp('href=["\']([^"\']*?[?&]page=' + nextNum + '(?:&[^"\']*)?)["\']', 'i');
    var m = String(html || '').match(re);
    return m ? absUrl(decodeHtml(m[1])) : null;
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
    return this.fetchPage(site.base + '/trend').then(function (html) {
      var cards = cardsFromHtml(html);
      return {
        hero: cards[0] || null,
        movies: cards,
        series: [],
        genres: [],
        links: {}
      };
    });
  };

  Provider.prototype.list = function (query, next) {
    var q = query || {};
    if (q.type === 'series') return Promise.resolve({ cards: [], next: null });
    var pageNum = next && next.page ? next.page : 1;
    var url = next && next.url ? next.url : site.base + (q.genre ? '/kategori/' + q.genre + '/' : q.order === 'trend' ? '/trend' : '/kesfet');
    return this.fetchPage(url).then(function (html) {
      var cards = cardsFromHtml(html);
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
      return { cards: cardsFromHtml(html), next: null };
    });
  };

  Provider.prototype.detail = function (card) {
    var pageUrl = absUrl(card && card.pageUrl);
    if (!pageUrl) return Promise.reject(new Error('Sayfa adresi eksik.'));
    return this.fetchPage(pageUrl).then(function (html) {
      var rawTitle = metaContent(html, 'og:title') || (card && card.title) || '';
      var cleanTitle = rawTitle.replace(/\s+Full\s+HD.*$/i, '').replace(/\s+izle$/i, '');
      var desc = metaContent(html, 'og:description') || metaContent(html, 'description');
      var poster = absUrl(metaContent(html, 'og:image')) || (card && card.poster) || '';
      var ym = html.match(/\/yil\/(\d{4})/i);
      return {
        contentId: card.contentId,
        siteId: site.id,
        type: 'movie',
        title: trim(cleanTitle) || (card && card.title) || '',
        originalTitle: '',
        pageUrl: pageUrl,
        poster: poster,
        year: ym ? Number(ym[1]) : (card && card.year) || null,
        genres: [],
        cast: [],
        description: desc,
        synopsis: desc,
        episodes: [],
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
        { value: 'gerilim', label: 'Gerilim' },
        { value: 'komedi', label: 'Komedi' },
        { value: 'korku', label: 'Korku' },
        { value: 'macera', label: 'Macera' }
      ],
      order: [
        { value: 'date', label: 'Son Eklenenler' },
        { value: 'trend', label: 'Trendler' }
      ]
    });
  };

  function Resolver(log) {
    this.resolver = context.createResolver('r302', log);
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
    mark: 'FD',
    subtitle: 'FilmDozu',
    Provider: Provider,
    Resolver: Resolver,
    contentTypes: ['movie'],
    ui: {
      movieRail: 'FilmDozu Filmler',
      seriesRail: 'Diziler',
      defaultOrder: 'date',
      filterHint: 'FilmDozu',
      filterSummary: 'FilmDozu'
    },
    filterFields: function () {
      return ['genre', 'order'];
    },
    collectionQuery: function (type) {
      return { type: type, order: 'date' };
    }
  });
})(window);
