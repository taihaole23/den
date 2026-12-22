// Works out where the visitor is and writes it on <html data-place="...">, so site.css can make
// the right button black. Loaded in <head> before anything draws, so buttons never swap colour.
//
// Same rules as src/lib/place.ts (which explains them). Change both; scripts/test-place.mts
// runs one list of visitors through the two.
(function () {
  var OTHER_APPS = /CriOS|FxiOS|EdgiOS|GSA|OPiOS|OPT\/|DuckDuckGo|YaBrowser|Instagram|FBAN|FBAV|FB_IAB|Snapchat|musical_ly|Line\//;

  function placeFrom(userAgent, standalone) {
    if (/Android/.test(userAgent)) return 'android';
    if (!/iPhone/.test(userAgent)) return 'computer';
    if (standalone) return 'iphone-app';
    var safari = /Version\//.test(userAgent) && /Safari\//.test(userAgent) && !OTHER_APPS.test(userAgent);
    return safari ? 'iphone-safari' : 'iphone-other';
  }

  var standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  document.documentElement.dataset.place = placeFrom(navigator.userAgent, standalone);
})();
