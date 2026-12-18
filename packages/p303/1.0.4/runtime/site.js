/* ES5 site plugin for DonghuaStream (donghuastream.org) — Swallowed Star & weekly donghua. */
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
      .replace(/&#8217;/g, "'")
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

  function pickImage(block) {
    var ds = /data-(?:lazy-)?src=["'](https?:\/\/[^"']+)["']/i.exec(block);
    if (ds) return absUrl(ds[1]);
    var sr = /src=["'](https?:\/\/[^"']+)["']/i.exec(block);
    return sr ? absUrl(sr[1]) : '';
  }

  function cardsFromHtml(html) {
    var cards = [],
      seen = {},
      re = /<article[^>]*class=["'][^"']*\bbs\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi,
      m;
    while ((m = re.exec(html)) !== null) {
      var block = m[1];
      var hrefM = block.match(/<a[^>]+href=["'](https?:\/\/donghuastream\.org\/anime\/[^"'#?]+)["']/i) ||
        block.match(/<a[^>]+href=["']([^"']*\/anime\/[^"'#?]+)["']/i);
      if (!hrefM) continue;
      var pageUrl = absUrl(hrefM[1]);
      if (seen[pageUrl]) continue;
      var titleM = block.match(/title=["']([^"']+)["']/i) ||
        block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) ||
        block.match(/<div[^>]*class=["'][^"']*\btt\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      var title = decodeHtml(trim((titleM ? titleM[1] : '').replace(/<[^>]+>/g, ' ')));
      if (!title) continue;
      seen[pageUrl] = true;
      cards.push({
        contentId: site.prefix + slugFromUrl(pageUrl),
        siteId: site.id,
        type: 'series',
        title: title,
        pageUrl: pageUrl,
        poster: pickImage(block),
        catalogSection: 'animation',
        genres: ['Animasyon', 'Anime']
      });
    }
    return cards;
  }

  function Provider(log) {
    this.log = log;
    this.client = context.createClient();
  }

  Provider.prototype.fetchPage = function (url) {
    return this.client.get(url, site.base + '/').then(function (r) {
      return String(r.body || '');
    });
  };

  Provider.prototype.home = function () {
    return this.fetchPage(site.base + '/anime/?order=update').then(function (html) {
      var cards = cardsFromHtml(html);
      return { movies: [], series: cards };
    });
  };

  Provider.prototype.list = function (query, next) {
    var page = (next && next.page) || 1;
    var url = site.base + '/anime/?page=' + page + '&order=update';
    if (query && query.filters && query.filters.genre) {
      url = site.base + '/anime/?genre%5B%5D=' + encodeURIComponent(query.filters.genre) + '&page=' + page + '&order=update';
    }
    return this.fetchPage(url).then(function (html) {
      var cards = cardsFromHtml(html);
      var hasNext = cards.length >= 15 && /class=["']next page-numbers["']/i.test(html);
      return { cards: cards, next: hasNext ? { page: page + 1 } : null };
    });
  };

  Provider.prototype.search = function (query) {
    var q = trim(query);
    if (!q) return Promise.resolve({ cards: [], next: null });
    return this.fetchPage(site.base + '/?s=' + encodeURIComponent(q)).then(function (html) {
      return { cards: cardsFromHtml(html), next: null };
    });
  };

  Provider.prototype.detail = function (card) {
    var pageUrl = absUrl(card && card.pageUrl);
    if (!pageUrl) return Promise.reject(new Error('Sayfa adresi eksik.'));
    return this.fetchPage(pageUrl).then(function (html) {
      var h1M = /<h1[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i.exec(html);
      var cleanTitle = decodeHtml(trim((h1M ? h1M[1] : (card && card.title) || '').replace(/<[^>]+>/g, ' ')));
      var thumbBlock = /<div[^>]*class=["'][^"']*thumb[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
      var poster = (thumbBlock && pickImage(thumbBlock[1])) || (card && card.poster) || '';
      var descM = /<div[^>]*class=["'][^"']*entry-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
      var desc = descM ? decodeHtml(trim(descM[1].replace(/<[^>]+>/g, ' '))) : '';

      var episodes = [],
        seenEp = {},
        epIdx = html.indexOf('class="eplister"'),
        epEnd = epIdx >= 0 ? html.indexOf('</ul>', epIdx) : -1,
        epHtml = epIdx >= 0 && epEnd > epIdx ? html.slice(epIdx, epEnd) : html,
        epRe = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
        em;
      while ((em = epRe.exec(epHtml)) !== null) {
        var epUrl = absUrl(em[1]);
        if (seenEp[epUrl] || !/episode/i.test(epUrl)) continue;
        var inner = em[2];
        var numM = /<div[^>]*class=["'][^"']*epl-num[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(inner);
        var titM = /<div[^>]*class=["'][^"']*epl-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(inner);
        var dateM = /<div[^>]*class=["'][^"']*epl-date[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(inner);
        var numTxt = numM ? trim(numM[1].replace(/<[^>]+>/g, ' ')) : '';
        var titTxt = titM ? decodeHtml(trim(titM[1].replace(/<[^>]+>/g, ' '))) : '';
        var dateTxt = dateM ? trim(dateM[1].replace(/<[^>]+>/g, ' ')) : '';
        var seasonM = /season-(\d+)/i.exec(pageUrl) || /season\s+(\d+)/i.exec(cleanTitle);
        var seasonNum = seasonM ? Number(seasonM[1]) : 1;
        var localM = /^\s*(\d+)/.exec(numTxt) || /episode-(\d+)/i.exec(epUrl);
        var globalM = /\[(\d+)/.exec(numTxt) || /episode-\d+-(\d+)/i.exec(epUrl);
        var localNum = localM ? Number(localM[1]) : 0;
        var globalNum = globalM ? Number(globalM[1]) : 0;
        if (seasonNum === 4 && localNum === 86 && /episode-1-86/i.test(epUrl)) localNum = 1;
        var epNum = globalNum || localNum || (episodes.length + 1);
        var seasonTag = globalNum && localNum && globalNum !== localNum ? ' [S' + seasonNum + 'B' + localNum + ']' : '';
        var previewTag = /\bpreview\b/i.test(numTxt) ? ' · Ön İzleme' : '';
        seenEp[epUrl] = true;
        episodes.push({
          contentId: site.prefix + slugFromUrl(epUrl),
          siteId: site.id,
          providerId: site.id,
          type: 'episode',
          title: 'Bölüm ' + epNum + seasonTag + previewTag + (dateTxt ? ' (' + dateTxt + ')' : ''),
          pageUrl: epUrl,
          episode: {
            seriesId: card.contentId,
            seriesTitle: cleanTitle,
            season: seasonNum,
            number: epNum
          }
        });
      }
      episodes.sort(function (a, b) {
        return b.episode.number - a.episode.number;
      });
      var seasonList = [];
      episodes.forEach(function (e) {
        if (seasonList.indexOf(e.episode.season) < 0) seasonList.push(e.episode.season);
      });

      return {
        contentId: card.contentId,
        siteId: site.id,
        type: 'series',
        title: cleanTitle,
        originalTitle: '',
        pageUrl: pageUrl,
        poster: poster,
        year: null,
        genres: ['Animasyon', 'Anime'],
        cast: [],
        description: desc,
        synopsis: desc,
        catalogSection: 'animation',
        episodes: episodes,
        seasons: seasonList
      };
    });
  };

  Provider.prototype.identity = Provider.prototype.detail;

  Provider.prototype.options = function () {
    return Promise.resolve({
      genres: [
        { value: 'action', label: 'Aksiyon' },
        { value: 'sci-fi', label: 'Bilim Kurgu' },
        { value: 'fantasy', label: 'Fantastik' },
        { value: 'adventure', label: 'Macera' }
      ],
      order: [{ value: 'update', label: 'Son Güncellenenler' }]
    });
  };

  function Resolver(log) {
    this.resolver = context.createResolver('r303', log);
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
    mark: 'DS',
    subtitle: 'DonghuaStream',
    Provider: Provider,
    Resolver: Resolver,
    contentTypes: ['series'],
    catalogSections: ['animation'],
    ui: {
      movieRail: 'Filmler',
      seriesRail: 'DonghuaStream Güncel',
      defaultOrder: 'update',
      filterHint: 'DonghuaStream',
      filterSummary: 'DonghuaStream'
    },
    filterFields: function () {
      return ['genre', 'order'];
    },
    collectionQuery: function (type) {
      return { type: type, order: 'update' };
    }
  });
})(window);
