// Runs in YouTube's own page (not the extension's isolated world), so it can see the caption data the
// player downloads. It only passes each caption response to Gloss's content script with postMessage;
// it makes no requests of its own and changes nothing.
(() => {
  if (window.__glossHook) return;
  window.__glossHook = true;
  const isCaption = (url) => typeof url === "string" && url.includes("/api/timedtext");
  const pass = (url, text) => {
    if (text) window.postMessage({ source: "gloss-captions", url: String(url), text }, location.origin);
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__glossUrl = String(url);
    return open.apply(this, arguments);
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    if (isCaption(this.__glossUrl)) {
      this.addEventListener("load", () => {
        try {
          pass(this.__glossUrl, typeof this.response === "string" ? this.response : this.responseText);
        } catch {
          /* responseType isn't text */
        }
      });
    }
    return send.apply(this, arguments);
  };

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input && input.url;
    const p = origFetch.apply(this, arguments);
    if (isCaption(url)) p.then((r) => r.clone().text().then((t) => pass(url, t))).catch(() => {});
    return p;
  };
})();
