/* P026 live schedule/catalog. Remote scripts are never executed. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context(), BASE = context.site.base, U = root.CatalogUtils;
  function fail(message) { return new Error('P026: ' + message); }
  function clean(value) { return U.clean(value); }
  function page(value) {
    try {
      var u = new root.URL(value, BASE + '/');
      return u.origin === BASE && !u.username && !u.password && !u.port && !u.search && !u.hash &&
        /^\/canli-mac\/[a-z0-9-]{1,200}\/?$/.test(u.pathname) ? BASE + u.pathname.replace(/\/$/, '') : '';
    } catch (ignore) { return ''; }
  }
  function documentOf(body) {
    if (typeof body !== 'string' || body.length > 2097152) throw fail('Katalog yanıtı geçersiz.');
    return U.envelope(body).doc;
  }
  function cards(body) {
    var d = documentOf(body), rows = [], seen = {};
    Array.prototype.forEach.call(d.querySelectorAll('#matchList a.match-item'), function (a) {
      var url = page(a.getAttribute('href')), title = clean(a.getAttribute('data-title')),
        category = clean(a.getAttribute('data-sport')), time = a.querySelector('.match-time .time');
      if (!url || !title || seen[url]) return;
      seen[url] = true;
      rows.push({contentId:'p026:live:' + new root.URL(url).pathname.split('/').pop(), providerId:'p026',
        pageUrl:url, type:'movie', isLive:true, catalogSection:'live', title:title, rawTitle:title,
        poster:'', description:['CANLI', category, clean(time && time.textContent)].filter(Boolean).join(' · '),
        liveCategory:category, liveKind:category==='TV'?'channel':'event', sources:[], subtitles:[]});
    });
    if (!rows.length) throw fail('Canlı yayın listesi okunamadı.');
    // Keep permanent channels ahead of dated sporting events; preserve order within each group.
    return rows.filter(function (c) { return c.liveCategory === 'TV'; }).concat(rows.filter(function (c) { return c.liveCategory !== 'TV'; }));
  }
  function Provider() { this.client = context.createClient(); this.generation = 0; this.pending = 0; }
  Provider.prototype.cancel = function () { this.generation++; this.client.cancel(); };
  Provider.prototype.isIdle = function () { return this.pending === 0; };
  Provider.prototype.read = function (url, parse) {
    var self = this, token = self.generation, end = Math.min(self.deadline || Infinity, Date.now() + 30000);
    self.pending++;
    function check() {
      if (token !== self.generation) { var e = fail('İptal edildi.'); e.cancelled = true; throw e; }
      if (Date.now() >= end) throw fail('Katalog yanıt süresi doldu.');
    }
    return self.client.get(url, BASE + '/', {}, {deadline:end, timeoutMs:Math.max(1, end - Date.now()), byteLimit:2097152}).then(function (r) {
      self.pending--; check(); return U.withEnvelope(r.body, function () { return parse(r.body); });
    }, function (e) { self.pending--; check(); throw e; });
  };
  Provider.prototype.home = function () { return Promise.resolve({hero:null, movies:[], series:[], links:{}}); };
  Provider.prototype.list = function (query, next) {
    if (!query || query.section !== 'live' || next) return Promise.resolve({cards:[], next:null});
    return this.read(BASE + '/', function (body) { return {cards:cards(body), next:null}; });
  };
  function fold(value) { return clean(value).replace(/İ/g,'i').replace(/I/g,'ı').toLowerCase().replace(/ı/g,'i'); }
  Provider.prototype.search = function (query) {
    query = fold(query);
    if (!query) return Promise.resolve({cards:[], next:null});
    if (query.length > 100) return Promise.reject(fail('Arama metni çok uzun.'));
    var terms = query.split(' ');
    return this.read(BASE + '/', function (body) { return {cards:cards(body).filter(function (c) {
      var value = fold(c.title); return terms.every(function (part) { return value.indexOf(part) >= 0; });
    }), next:null}; });
  };
  Provider.prototype.detail = function (input) {
    var url = page(input && input.pageUrl), id = url && 'p026:live:' + new root.URL(url).pathname.split('/').pop();
    if (!url || input.contentId !== id) return Promise.reject(fail('Yayın kimliği geçersiz.'));
    return this.read(url, function (body) {
      var d = root.InertPlayerData.doc(body), heading = d.querySelector('meta[property="og:title"]'), frame = d.querySelector('#playerFrame'),
        title = clean(heading && heading.getAttribute('content')).replace(/\s*\|\s*Canlı Maç İzle\s*$/i, ''),
        slug = new root.URL(url).pathname.split('/').pop(), embed;
      try { embed = new root.URL(frame && frame.getAttribute('data-frame-src'), url); } catch (ignore) { throw fail('Yayın oynatıcısı bulunamadı.'); }
      if (!title || embed.origin !== BASE || embed.pathname !== '/channel/watch/' + slug || embed.search || embed.hash || embed.username || embed.password)
        throw fail('Seçilen yayın oynatıcısı doğrulanamadı.');
      return {contentId:id, providerId:'p026', pageUrl:url, title:title, rawTitle:title, type:'movie', isLive:true,
        catalogSection:'live', poster:'', description:clean((d.querySelector('meta[name="description"]') || {}).content) || 'Canlı yayın', sources:[], subtitles:[]};
    });
  };
  Provider.prototype.options = function () { return Promise.resolve({genres:[], years:[], languages:[], order:[]}); };
  function Resolver(log, now) { this.delegate = context.createResolver('r026', log, now); }
  Resolver.prototype.cancel = function () { this.delegate.cancel(); };
  Resolver.prototype.resolve = function (content, deadline, notify, hints) { return this.delegate.resolve(content, deadline, notify, hints); };
  root.SiteRegistry.register({id:'p026', name:'P026', base:BASE, prefix:'p026:', storagePrefix:'site.p026.', mark:'P026', subtitle:'P026',
    Provider:Provider, Resolver:Resolver, Parser:{cards:cards, page:page}, contentTypes:[], catalogSections:['live'],
    ui:{movieRail:'Canlı yayınlar', seriesRail:'', defaultOrder:'site'}, filterFields:function () { return []; }});
})(window);
