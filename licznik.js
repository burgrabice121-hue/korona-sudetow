/* licznik.js — licznik odwiedzin (P73). Wysyła do functions `licznik` tylko: jaka strona, czy to początek odwiedzin,
   ile sekund strona była oglądana. Bez ciasteczek i identyfikatorów; niczego nie zapisuje w przeglądarce.
   Czas liczy się, gdy karta jest widoczna i ktoś z niej korzysta (przerwa ponad 3 min bez ruchu się nie liczy).
   Wyłączenie na swoim urządzeniu: panel administracyjny → Odwiedziny (localStorage korona_licznik = '0'). */
(function(){
'use strict';
var URL_ = 'https://europe-west1-korona-sudetow-fd77c.cloudfunctions.net/licznik';
var OUR = /^https:\/\/(www\.)?(viasudetica\.eu|wielkakoronasudetow\.pl)(\/|$)/;
if(!OUR.test(location.origin) || !navigator.sendBeacon || navigator.webdriver) return;
try { if(localStorage.getItem('korona_licznik') === '0') return; } catch(e){}

function send(o){ o.p = location.pathname; try { navigator.sendBeacon(URL_, JSON.stringify(o)); } catch(e){} }

/* początek odwiedzin: wejście spoza naszych stron, nie odświeżenie ani „wstecz” */
function isNew(){
  var n = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  return !(n && n.type !== 'navigate') && !OUR.test(document.referrer);
}

var started = false, sec = 0, last = 0, act = 0;
function flush(){
  var s = Math.round(sec);
  if(s > 0){ sec = 0; send({e:'t', s:s}); }
}
function tick(){
  var now = Date.now();
  // krok najwyżej 5 s: uśpiony komputer albo wstrzymana karta nie doliczą przerwy
  if(document.visibilityState === 'visible' && now - act < 180e3) sec += Math.min(now - last, 5e3) / 1000;
  last = now;
  if(sec >= 600) flush();
}
function start(){
  if(started || document.visibilityState !== 'visible') return;
  started = true;
  last = act = Date.now();
  send({e:'v', n: isNew() ? 1 : 0});
  setInterval(tick, 1000);
  ['pointerdown','pointermove','keydown','scroll','touchstart','wheel'].forEach(function(t){
    addEventListener(t, function(){ act = Date.now(); }, {passive:true, capture:true});
  });
}
document.addEventListener('visibilitychange', function(){
  if(!started) return start();                      // karta otwarta w tle liczy się dopiero po pokazaniu
  if(document.visibilityState === 'visible'){ last = act = Date.now(); return; }
  var now = Date.now();
  if(now - act < 180e3) sec += Math.min(now - last, 5e3) / 1000;
  last = now;
  flush();
});
addEventListener('pagehide', flush);
start();
})();
