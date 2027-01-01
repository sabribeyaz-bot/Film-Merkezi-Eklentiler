/* P022 public catalog API. ES5; no site scripts are executed. */
(function(root){
 'use strict';
 var context=root.FilmPlugins.context(),base=context.site.base,U=root.CatalogUtils,pathPattern=/^\/(filmler|diziler|bolumler)\/([a-z0-9-]{1,180})\/?$/;
 var quick=[['new','Yeni eklenenler','newest'],['most-viewed','En Çok İzlenenler','popular'],['genre:action','Aksiyon','aksiyon'],['genre:science-fiction','Bilim Kurgu','bilim-kurgu'],['genre:comedy','Komedi','komedi'],['genre:romance','Romantik','romantik']];
 function fail(s){return Error('P022: '+s);}
 function safe(value){try{var u=new root.URL(value,base+'/');if((u.origin==='https://dizipalorjinal26.com'||u.origin==='https://dizipalorjinal27.com'||u.origin==='https://dizipalorjinal30.com'))u=new root.URL(base+u.pathname+u.search+u.hash);return u.origin===base&&!u.username&&!u.password&&!u.hash&&!u.port?u.href:'';}catch(ignore){return '';}}
 function slug(s){return typeof s==='string'&&/^[a-z0-9-]{1,180}$/.test(s);}
 function positive(n){return typeof n==='number'&&n>0&&n%1===0;}
 function address(type,s){return base+'/'+(type==='movie'?'filmler':type==='episode'?'bolumler':'diziler')+'/'+s;}
 function image(d,small){return safe(small?d.poster_card_url||d.poster_url||d.poster_thumb_url||d.still_url:d.poster_url||d.still_url||d.thumbnail_url);}
 function card(d,type){
  if(!d||!positive(d.id)||!slug(d.slug)||['movie','series'].indexOf(type)<0||!U.clean(d.title))return null;
  var y=Number(d.release_year||d.first_air_year||d.year),c={contentId:'p022:'+type+':'+d.id,providerId:'p022',type:type,title:U.clean(d.title),rawTitle:U.clean(d.title),pageUrl:address(type,d.slug),poster:image(d,true),posterLarge:image(d,false),year:y>=1880&&y<=2200?y:null,description:U.clean(d.description||d.overview),language:U.clean(d.language_label),sources:[],subtitles:[]};
  if(d.original_title)c.originalTitle=U.clean(d.original_title);if(/^tt\d{5,12}$/.test(d.imdb_id||''))c.imdbId=d.imdb_id;if(Number(d.imdb_rating)>0&&Number(d.imdb_rating)<=10)c.imdb=Number(d.imdb_rating);
  c.genres=(Array.isArray(d.genres)?d.genres:[]).map(function(g){return U.clean(typeof g==='string'?g:g.name);}).filter(Boolean);
  c.productionCountries=(Array.isArray(d.countries)?d.countries:[]).map(function(g){return U.clean(typeof g==='string'?g:g.code||g.name);}).filter(Boolean);
  c.cast=(Array.isArray(d.actors)?d.actors:[]).map(function(a){return U.clean(a.name);}).filter(Boolean);
  if(d.adult===true||d.is_adult===true)c.adult=true;
  if(c.genres.some(function(g){return /^(?:animasyon|anime|animation)$/i.test(g);}))c.catalogSection='animation';return c;
 }
 function episode(d,parent,season){
  var n=Number(d.episode_number),s=Number(d.season_number);
  if(!positive(d.id)||!slug(d.slug)||!positive(n)||!positive(s)||season&&s!==season||d.series&&d.series.id!==Number(parent.contentId.split(':').pop()))throw fail('Bölüm kimliği veya sezon eşleşmedi.');
  return {contentId:'p022:episode:'+d.id,providerId:'p022',type:'episode',pageUrl:address('episode',d.slug),title:parent.title+' · '+s+'. Sezon '+n+'. Bölüm',episodeTitle:U.clean(d.title),description:U.clean(d.description||d.overview),poster:image(d,true)||parent.poster,year:parent.year,seriesTitle:parent.title,seriesPageUrl:parent.pageUrl,episode:{seriesId:parent.contentId,seriesTitle:parent.title,season:s,number:n},genres:parent.genres||[],cast:parent.cast||[],catalogSection:parent.catalogSection||'',episodes:[],seasons:[],seasonLinks:[],sources:[],subtitles:[]};
 }
 function Provider(){this.client=context.createClient();this.generation=0;this.pending=0;this.animation=null;}
 Provider.prototype.cancel=function(){this.generation++;this.client.cancel();};
 Provider.prototype.isIdle=function(){return this.pending===0;};
 Provider.prototype.check=function(token,end){if(token!==this.generation){var e=fail('İptal edildi.');e.cancelled=true;throw e;}if(Date.now()>=end)throw fail('İstek zaman aşımı.');};
 Provider.prototype.end=function(){return Math.min(this.deadline||Infinity,Date.now()+30000);};
 Provider.prototype.request=function(path,token,end){
  var self=this,u=safe(path);if(!u||new root.URL(u).pathname.indexOf('/api/v1/')!==0)return Promise.reject(fail('API adresi reddedildi.'));
  self.check(token,end);self.pending++;
  return self.client.get(u,base+'/',{Accept:'application/json'},{deadline:end,timeoutMs:Math.min(10000,Math.max(1,end-Date.now())),byteLimit:2097152}).then(function(r){
   self.pending--;self.check(token,end);var j;try{j=JSON.parse(r.body);}catch(e){throw fail('JSON yanıtı okunamadı.');}if(!j||j.success!==true||!j.data||typeof j.data!=='object')throw fail(U.clean(j&&j.message)||'İçerik verisi alınamadı.');return j;
  },function(e){self.pending--;self.check(token,end);throw e;});
 };
 Provider.prototype.animationCards=function(token,end,force){
  var self=this;if(self.animation&&!force)return Promise.resolve(self.animation);var result=[],kind=0,page=1,requests=0;
  function next(){self.check(token,end);if(kind===2){self.animation=result;return result;}if(++requests>20)throw fail('Animasyon listesi tamamlanamadı.');var type=kind?'series':'movie';
   return self.request('/api/v1/'+(kind?'series':'movies')+'?genre=animasyon&per_page=50&page='+page,token,end).then(function(j){if(!Array.isArray(j.data))throw fail('Animasyon listesi geçersiz.');j.data.forEach(function(d){var c=card(d,type);if(c){c.catalogSection='animation';result.push(c);}});if(j.meta&&page<j.meta.last_page)page++;else{kind++;page=1;}return next();});}
  return next();
 };
 Provider.prototype.mark=function(rows){var ids={};(this.animation||[]).forEach(function(c){ids[c.contentId]=true;});rows.forEach(function(c){if(ids[c.contentId])c.catalogSection='animation';});return rows;};
 Provider.prototype.list=function(query,next,force){
  var self=this,q=query||{},token=self.generation,end=self.end(),type=q.type==='series'?'series':'movie',page=next?next.page:1,signature=JSON.stringify(q);
  if(q.section&&q.section!=='animation')return Promise.resolve({cards:[],next:null});if(!positive(page)||page>1000||next&&next.signature!==signature)return Promise.reject(fail('Devam sayfası sorguyla eşleşmiyor.'));
  return self.animationCards(token,end,!!force).then(function(all){if(q.section==='animation')return {cards:all,next:null};var genre=q.filters&&q.filters.genre||'',order=q.order||'newest';
   if(type==='series'&&genre==='aksiyon')genre='aksiyon-macera';if(type==='series'&&genre==='bilim-kurgu')genre='bilim-kurgu-fantazi';
   if(genre&&!/^[a-z0-9-]{1,60}$/.test(genre)||['newest','popular','imdb'].indexOf(order)<0)throw fail('Filtre veya sıralama geçersiz.');
   return self.request('/api/v1/'+(type==='series'?'series':'movies')+'?per_page=24&page='+page+'&sort='+order+(genre?'&genre='+encodeURIComponent(genre):''),token,end).then(function(j){
    if(!Array.isArray(j.data)||!j.meta||j.meta.current_page!==page)throw fail('Katalog sayfası eşleşmedi.');var seen={},rows=self.mark(j.data.map(function(d){return card(d,type);}).filter(Boolean)).filter(function(c){if(seen[c.contentId]||c.catalogSection==='animation')return false;seen[c.contentId]=true;return true;});
    return {cards:rows,next:page<j.meta.last_page?{page:page+1,signature:signature}:null};});
  });
 };
 Provider.prototype.home=function(force){var self=this;return self.list({type:'movie'},null,force).then(function(m){return self.list({type:'series'}).then(function(s){return {hero:m.cards[0]||s.cards[0]||null,movies:m.cards,series:s.cards,links:{}};});});};
 Provider.prototype.search=function(text){text=U.clean(text);if(!text)return Promise.resolve({cards:[],next:null});if(text.length>100)return Promise.reject(fail('Arama en fazla 100 karakter olabilir.'));var self=this,token=self.generation,end=self.end();return self.animationCards(token,end).then(function(){return self.request('/api/v1/search?q='+encodeURIComponent(text)+'&per_page=50',token,end);}).then(function(j){if(!Array.isArray(j.data))throw fail('Arama listesi geçersiz.');return {cards:self.mark(j.data.map(function(d){return card(d,d.type);}).filter(Boolean)),next:null};});};
 Provider.prototype.readDetail=function(input,identityOnly){
  var self=this,page=safe(input.pageUrl),m=page&&pathPattern.exec(new root.URL(page).pathname),token=self.generation,end=self.end();if(!m||new root.URL(page).search)return Promise.reject(fail('İçerik adresi geçersiz.'));
  var type=m[1]==='filmler'?'movie':m[1]==='bolumler'?'episode':'series',api=type==='movie'?'movies':type==='episode'?'episodes':'series';
  return self.request('/api/v1/'+api+'/'+m[2],token,end).then(function(j){var d=j.data;if(d.slug!==m[2])throw fail('İçerik kimliği eşleşmedi.');
   if(type==='episode'){if(!d.series||!slug(d.series.slug))throw fail('Ana dizi bilgisi eksik.');var parent=card(d.series,'series');if(!parent)throw fail('Ana dizi bilgisi geçersiz.');return episode(d,parent);}
   var out=card(d,type);if(!out)throw fail('İçerik bilgileri okunamadı.');self.mark([out]);out.episodes=[];out.seasons=[];out.seasonLinks=[];if(type!=='series'||identityOnly)return out;
   if(!Array.isArray(d.seasons))throw fail('Sezon bilgisi eksik.');var seasons=d.seasons.slice().sort(function(a,b){return a.season_number-b.season_number;}),seen={},index=0;
   function load(){if(index>=seasons.length)return Promise.resolve(out);if(index>=24||Date.now()+500>=end){out.episodePagesIncomplete=true;return Promise.resolve(out);}var season=seasons[index++];if(!positive(season.season_number))throw fail('Sezon numarası geçersiz.');
    return self.request('/api/v1/series/'+d.slug+'/seasons/'+season.season_number+'/episodes',token,end).then(function(es){if(!Array.isArray(es.data))throw fail('Bölüm listesi okunamadı.');es.data.forEach(function(e){var c=episode(e,out,season.season_number),key=c.episode.season+':'+c.episode.number;if(!seen[key]){seen[key]=true;out.episodes.push(c);}});if(out.seasons.indexOf(season.season_number)<0)out.seasons.push(season.season_number);return load();});}
   return load();
  }).then(function(out){if(out.episodes)out.episodes.sort(function(a,b){return a.episode.season-b.episode.season||a.episode.number-b.episode.number;});return out;});
 };
 Provider.prototype.detail=function(c){return this.readDetail(c,false);};Provider.prototype.identity=function(c){return this.readDetail(c,true);};Provider.prototype.seriesLanguage=function(){return Promise.resolve({language:''});};
 Provider.prototype.options=function(){return Promise.resolve({genres:[],years:[],languages:[],quickFilters:quick.map(function(f,i){return {id:f[0],label:f[1],types:f[0]==='genre:romance'?['movie']:['movie','series'],query:i<2?{order:f[2]}:{filters:{genre:f[2]}}};})});};
 function Resolver(){this.delegate=context.createResolver('r022');}Resolver.prototype.cancel=function(){this.delegate.cancel();};Resolver.prototype.resolve=function(c,d,n,h){return this.delegate.resolve(c,d,n,h);};
 root.SiteRegistry.register({id:'p022',name:'P022',base:base,prefix:'p022:',storagePrefix:'site.p022.',mark:'P022',contentTypes:['movie','series'],catalogSections:['animation'],supportsQuickFilters:true,Provider:Provider,Resolver:Resolver,ui:{movieRail:'Filmler',seriesRail:'Diziler',defaultOrder:'source'},filterFields:function(){return [];}});
})(window);
