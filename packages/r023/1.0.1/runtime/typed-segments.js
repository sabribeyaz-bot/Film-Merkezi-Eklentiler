/* Validate package-owned TS bytes when the source reports a false HTML MIME type. ES5. */
(function (root) {
  'use strict';
  var context = root.FilmPlugins.context();
  function cancelled() { var e = new Error('Medya isteği iptal edildi.'); e.cancelled = true; return e; }
  context.registerLoader('typed-segments', function (session) {
    var closed = false, tasks = [];
    return {
      load: function (url, options) {
        if (closed) throw cancelled();
        if (!options.binary || /key/.test(options.kind || '')) return session.request(url, options);
        root.PackageNetwork.assert(context.key, url);
        root.PackageNetwork.assert(context.key, options.referer);
        var owner = root.FilmPlugins.loaded[context.key], settings = {}, aborted = false;
        Object.keys(options).forEach(function (k) { settings[k] = options[k]; });
        settings.packageKey = context.key; settings.repositoryId = owner.repo.id; settings.pluginId = owner.manifest.id;
        settings.deadline = typeof options.deadline === 'function' ? options.deadline() : options.deadline;
        var task = root.PackageFetchTransport && root.PackageFetchTransport.supported()
          ? root.PackageFetchTransport.request(url, settings)
          : root.FilmNativeTLS.request(url, options.referer || '', settings);
        tasks.push(task);
        function release() { var i=tasks.indexOf(task); if(i>=0)tasks.splice(i,1); }
        var promise = task.promise.then(function (reply) {
          release();
          if (closed || aborted) throw cancelled();
          var data = reply.data;
          if (!(data instanceof ArrayBuffer) || data.byteLength < 377) throw new Error('Video parçası eksik.');
          var bytes = new Uint8Array(data, 0, 377);
          if (bytes[0] !== 0x47 || bytes[188] !== 0x47 || bytes[376] !== 0x47) throw new Error('Video adresi MPEG-TS yerine farklı içerik döndürdü.');
          reply.mimeType = 'video/mp2t';
          return reply;
        }, function (e) { release(); throw e; });
        return {promise:promise,cancel:function(){aborted=true;task.cancel();}};
      },
      destroy: function () {
        closed=true;tasks.slice().forEach(function(t){t.cancel();});tasks=[];
      }
    };
  });
})(window);

