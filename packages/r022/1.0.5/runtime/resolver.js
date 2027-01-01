/* R022 public embed/API requests. No downloaded scripts are executed. ES5. */
(function(root){
 'use strict';var context=root.FilmPlugins.context(),base='https://dizipalorjinal38.com',I=root.InertPlayerData;
 function fail(stage,message){var e=Error('R022: '+message);e.stage=stage;return e;}
 function url(value,from){var result=I.publicUrl(value,from),p=result&&new root.URL(result);return p&&(p.origin==='https://dizipalorjinal26.com'||p.origin==='https://dizipalorjinal27.com'||p.origin==='https://dizipalorjinal30.com')&&!p.username&&!p.password?base+p.pathname+p.search+p.hash:result;}
 function media(value,from){var u=url(value,from),p=u&&new root.URL(u);return p&&/^(?:storage[1-9][0-9]{0,2}\.)?storagedomain[1-4]?\.cfd$/.test(p.hostname)&&!p.port?u:'';}
 function json(body){try{return JSON.parse(body);}catch(e){throw fail('decode','JSON yanıtı okunamadı.');}}
 function Resolver(){this.text=context.createClient();this.media=context.createClient({media:true});this.generation=0;}
 Resolver.prototype.cancel=function(){this.generation++;this.text.cancel();this.media.cancel();};
 Resolver.prototype.resolve=function(content,deadline,notify){
  this.cancel();var self=this,token=this.generation,page=url(content.pageUrl,base),p=page&&new root.URL(page),m=p&&/^\/(filmler|bolumler)\/([a-z0-9-]{1,180})\/?$/.exec(p.pathname),options=[],out=[];
  if(!m||p.origin!==base||p.search||p.hash||p.port)return Promise.reject(fail('page','Film veya bölüm adresi geçersiz.'));var end=Math.min(deadline||Infinity,Date.now()+30000);
  function check(){if(token!==self.generation){var e=fail('cancel','İptal edildi.');e.cancelled=true;throw e;}if(Date.now()>=end)throw fail('timeout','Kaynak zaman aşımı.');}
  function get(client,address,referer){check();return client.get(address,referer,{'User-Agent':root.navigator.userAgent}, {deadline:end,timeoutMs:Math.min(8000,Math.max(1,end-Date.now())),byteLimit:2097152}).then(function(r){check();return r.body;});}
  function publish(){out.options=options;if(notify)notify(out);}
  function video(frame){var f=new root.URL(frame),id=(/[?&]video=(\d+)(?:&|$)/.exec(f.search)||[])[1];if(!id||f.pathname!=='/player.html')throw fail('embed','Video kimliği geçersiz.');
   return get(self.text,f.origin+'/api/videos/'+id,frame).then(function(body){var info=json(body);if(String(info.id)!==id||info.status!=='completed')throw fail('unavailable','Video henüz hazır değil.');
    return get(self.text,f.origin+'/api/videos/'+id+'/token?embed_referrer='+encodeURIComponent(base+'/'),frame).then(function(body){var t=json(body),stream=media(t.playlist_url,frame);if(String(t.video_id)!==id||!stream||new root.URL(stream).pathname.indexOf('/'+id+'/')<0)throw fail('identity','Oynatma adresi video kimliğiyle eşleşmedi.');
     return get(self.media,stream,frame).then(function(master){if(!/^\s*#EXTM3U/.test(master))throw fail('manifest','Geçerli HLS listesi alınamadı.');if(/SAMPLE-AES|KEYFORMAT="[^"]*(?:widevine|playready)/i.test(master))throw fail('unsupported','Korumalı yayın desteklenmiyor.');
      var subs=(Array.isArray(info.subtitles)?info.subtitles:[]).slice(0,32).map(function(s,i){var u=media(s.url,frame),lang=String(s.lang||'');return u&&new root.URL(u).pathname.indexOf('/'+id+'/subtitles/')===0?{id:'r022-sub-'+i,url:u,label:lang||'Altyazı',language:/turkish|türk|^tur$|^tr$/i.test(lang)?'tr':/english|^eng$|^en$/i.test(lang)?'en':'',format:'vtt',referer:frame,packageKey:context.key}:null;}).filter(Boolean);
      return {url:stream,type:'hls',referer:frame,preferredEngine:'html5',packageKey:context.key,subtitles:subs};});
    });
   });
  }
  function streamcore(frame){return get(self.text,frame,page).then(function(body){
   var boot=/\bwindow\.PLAYER_BOOT\s*=\s*\{/.exec(body),data=boot?body.slice(boot.index,body.indexOf('</script>',boot.index)):body;
   var found=boot?/\n\s*src\s*:\s*/.exec(data):/\b(?:var|let|const)\s+src\s*=\s*/.exec(data);
   if(!found||!/<video\b/i.test(body)||!boot&&!/\.loadSource\(\s*src\s*\)/.test(body))throw fail('embed','Streamcore oynatıcı verisi okunamadı.');
   var s=I.literal(data,found.index+found[0].length).value,u=url(s,frame),a=u&&new root.URL(u),f=new root.URL(frame),id=(/\n\s*videoId:\s*(\d+)/.exec(data)||[])[1];
   if(!a||a.origin!==f.origin||a.pathname!=='/play.m3u8'||id&&!(new RegExp('[?&]id='+id+'(?:&|$)')).test(a.search))throw fail('identity','Streamcore manifest adresi reddedildi.');
   var tracks=boot&&/\btracksData:\s*\{/.test(data)?I.object(data,/\btracksData:\s*/):{},subs=[];
   (Array.isArray(tracks.subtitles)?tracks.subtitles:[]).slice(0,32).forEach(function(t,i){if(!id||!/^tracks\/sub_\d+\/subtitles\.vtt$/.test(t.url||''))return;var sub=u.replace(/([?&])m=master(?=&|$)/,'$1').replace('?&','?').replace('&&','&')+'&p='+encodeURIComponent(t.url);subs.push({id:'r022-stream-sub-'+i,url:sub,label:String(t.name||'Altyazı').slice(0,80),language:t.lang==='tur'?'tr':t.lang==='eng'?'en':'',format:'vtt',referer:frame,packageKey:context.key});});
   return get(self.media,u,frame).then(function(b){if(!/^\s*#EXTM3U/.test(b))throw fail('manifest','Streamcore HLS listesi alınamadı.');var source={url:u,type:'hls',referer:frame,preferredEngine:'html5',packageKey:context.key,subtitles:subs};if(root.FilmDeviceProfile&&root.FilmDeviceProfile.version==='7.0')source.hlsWebAudio=true;return source;});
  });}
  return get(self.text,base+'/api/v1/'+(m[1]==='filmler'?'movies':'episodes')+'/'+m[2],page).then(function(body){var j=json(body),d=j&&j.data;if(!j||!j.success||!d||d.slug!==m[2]||!Array.isArray(d.video_sources))throw fail('identity','Kaynak sayfası içerikle eşleşmedi.');
   var inputs=[],seen={};d.video_sources.forEach(function(s){if(!s||s.is_active!==true)return;var u=url(s.embed_url,page),f=u&&new root.URL(u);if(!f||f.port||f.hash||seen[u])return;seen[u]=true;var family=f.hostname==='videoplays.cfd'?'VideoPlays':f.hostname==='streamcorecdn.com'?'Streamcore':'Desteklenmeyen kaynak',o={sourceId:'r022-'+s.id,label:family+(s.language_type==='altyazi'?' · Altyazılı':s.language_type==='dublaj'?' · Dublaj':''),status:'pending',stage:'embed'};options.push(o);inputs.push({url:u,family:family,option:o});});
   if(!inputs.length)throw fail('unavailable','Aktif video kaynağı bulunamadı.');publish();var job=Promise.resolve();inputs.slice(0,16).forEach(function(input){job=job.then(function(){check();var action;if(input.family==='VideoPlays')action=video(input.url);else if(input.family==='Streamcore')action=streamcore(input.url);else action=Promise.reject(fail('unsupported','Bu kaynak henüz desteklenmiyor.'));return action.then(function(s){s.id=input.option.sourceId;s.sourceId=s.id;s.label=input.option.label;out.push(s);input.option.status='ready';input.option.stage='';publish();},function(e){check();input.option.status='error';input.option.stage=e.stage||'network';input.option.detail=root.PlayerCore.safeMessage(e.message);publish();});});});
   return job.then(function(){check();if(!out.length){var e=fail('unavailable',options[0].detail||'Kaynaklar açılamadı.');e.sourceOptions=options;throw e;}return out;});
  });
 };
 context.registerResolver({create:function(){return new Resolver();}});
})(window);
