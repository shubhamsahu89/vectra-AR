/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "efec56f8a84dd6acff5ac02e8da0bea9"
  }, {
    "url": "pwa-512x512.png",
    "revision": "83523c384e73fd50328dd4738388e3e1"
  }, {
    "url": "pwa-192x192.png",
    "revision": "8732303a29e2c0385a9f35d31ea27413"
  }, {
    "url": "index.html",
    "revision": "2d37315202c0ff4e70c93659d484498b"
  }, {
    "url": "icon.svg",
    "revision": "bf3ef8b8d2109fb4b703c9dace84c8fb"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "653d6b6b53a076da8bdf78d868480621"
  }, {
    "url": "assets/index-DCuOxite.js",
    "revision": null
  }, {
    "url": "assets/index-8RUsrb3i.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "653d6b6b53a076da8bdf78d868480621"
  }, {
    "url": "icon.svg",
    "revision": "bf3ef8b8d2109fb4b703c9dace84c8fb"
  }, {
    "url": "pwa-192x192.png",
    "revision": "8732303a29e2c0385a9f35d31ea27413"
  }, {
    "url": "pwa-512x512.png",
    "revision": "83523c384e73fd50328dd4738388e3e1"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "efec56f8a84dd6acff5ac02e8da0bea9"
  }, {
    "url": "manifest.webmanifest",
    "revision": "342e5246dc9ec96161d82183af5bca13"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api/, /^\/ws/]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
