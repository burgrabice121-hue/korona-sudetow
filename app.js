/* setLang dla PL/EN */
function toggleMore(btn){
  const extra = btn.nextElementSibling;
  const isOpen = extra.classList.toggle('open');
  btn.classList.toggle('open', isOpen);
  const pl = btn.querySelector('.lang-pl');
  const en = btn.querySelector('.lang-en');
  if(pl) pl.textContent = isOpen ? 'Zwiń ▲' : 'Czytaj więcej ▾';
  if(en) en.textContent = isOpen ? 'Show less ▲' : 'Read more ▾';
}

function shareApp(){
  const url = 'https://viasudetica.eu/';
  // P67 („drogą sudecką”, Promocja 2026-11-24): marka ViaSudetica, hasło „Idziemy razem? Via Sudetica.”
  const title = 'ViaSudetica';
  const isEn = !!(document.getElementById('btn-en') && document.getElementById('btn-en').classList.contains('active'));
  const text = isEn
    ? 'Shall we go together? Via Sudetica. The most prominent summits of the Sudetes in Poland, Czechia and Germany, three crowns to complete and a diary of shared ascents.'
    : 'Idziemy razem? Via Sudetica. Najwybitniejsze szczyty Sudetów w Polsce, Czechach i Niemczech, trzy korony do zdobycia i dziennik wspólnych wejść.';
  if(navigator.share){
    navigator.share({title, text, url}).catch(()=>{});
  } else {
    navigator.clipboard.writeText(url).then(()=>{
      const btn = document.getElementById('share-btn');
      const orig = btn.innerHTML;
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> <span>Skopiowano!</span>';
      setTimeout(()=>{ btn.innerHTML = orig; }, 2000);
    }).catch(()=>{ prompt('Skopiuj link:', url); });
  }
}

function setLang(l){
  document.getElementById('btn-pl').classList.toggle('active',l==='pl');
  document.getElementById('btn-en').classList.toggle('active',l==='en');
  document.querySelectorAll('.lang-pl').forEach(el=>el.style.display=l==='pl'?'':'none');
  document.querySelectorAll('.lang-en').forEach(el=>el.style.display=l==='en'?'':'none');
}
/* ?lang=en — wejście z angielskich wpisów w aktualnosci/ (*-en.html) otwiera stronę po angielsku */
document.addEventListener('DOMContentLoaded', ()=>{
  try { if(new URLSearchParams(location.search).get('lang')==='en') setLang('en'); } catch(e){}
});

let GRUPY_GEOJSON;
/* ═══════════════════════════════════════════
   DATA
═══════════════════════════════════════════ */

/* ═══════════════════════════════════════════
   STATE
═══════════════════════════════════════════ */
/* Migracje (migratePeakTiers … migrateV13, migrateAll): migrations.js, ładowany przed app.js (P45). */
function loadState(){
  let s;
  try{
    s = JSON.parse(localStorage.getItem('korona_state3')||'{"ks":[],"wks":[],"dks":[],"kps":[],"unlocked_wks":false,"unlocked_dks":false}');
  }catch(e){
    s = {ks:[],wks:[],dks:[],kps:[],unlocked_wks:false,unlocked_dks:false};
  }
  s = migrateAll(s);
  saveState(s);
  return s;
}
function saveState(s){
  try{localStorage.setItem('korona_state3',JSON.stringify(s));}catch(e){}
}

let STATE = loadState();
let currentTab = 'ks';
let ksMarkers = [], wksMarkers = [], dksMarkers = [], kpsMarkers = [];
let openPopupIdx = null, openPopupType = null;
/* kolejne korony (P43): stałe i stan okien — opis przy checkLevels() */
const DKS_OPEN_AT = 14;   // Diamentowa otwiera się przy 14 z 15 szczytów Wielkiej: celowo częściowy próg („rdzeń Wielkiej”)
const TIER_DATA = {ks:KS, wks:WKS, dks:DKS, kps:KPS};
const TIER_NAMES = {   // [mianownik, biernik, EN]
  ks:  ['Korona Sudetów', 'Koronę Sudetów', 'Crown of the Sudetes'],
  wks: ['Wielka Korona Sudetów', 'Wielką Koronę Sudetów', 'Great Crown of the Sudetes'],
  dks: ['Diamentowa Korona Sudetów', 'Diamentową Koronę Sudetów', 'Diamond Crown of the Sudetes'],
  kps: ['Korona Pogórzy Sudeckich', 'Koronę Pogórzy Sudeckich', 'Crown of the Sudetes Foothills']
};
/* Korona Pogórzy Sudeckich (KPS, 2026-11-13): do premiery widoczna tylko dla administratorów — mapa, lista,
   pamiętnik. To ukrycie interfejsu, nie zabezpieczenie (lista jest w peaks-data.js). Zdobycia KPS zapisują się
   jednak u wszystkich (pole kps; migrateV16 przenosi tam 6 szczytów z DKS), żeby nic nie zginęło.
   Lista = ADMIN_UIDS w functions/admin.js (test w functions/test.js pilnuje zgodności). */
const KPS_PREVIEW_UIDS = ['q4u2WG4thdRWTouJgG2Yp7li3a12', 'OeVmqGUdrTaCJ7y9zjWYGD95AQu2'];
function kpsVisible(){
  const u = window._fb && window._fb.auth && window._fb.auth.currentUser;
  return !!u && KPS_PREVIEW_UIDS.indexOf(u.uid) !== -1;
}
window.kpsVisible = kpsVisible;
const COLOR_KPS = '#D97706';
let levelTrigger = null;   // {type, idx}: szczyt właśnie zaznaczony przez użytkownika
let levelEvents = [];      // zdarzenia czekające na pokazanie okna
const ksLayer = L.layerGroup();
const wksLayer = L.layerGroup();
const dksLayer = L.layerGroup();
const kpsLayer = L.layerGroup();
const peaksVisible = {ks:true, wks:false, dks:false, kps:false};
function markersOf(t){ return t==='ks'?ksMarkers:t==='wks'?wksMarkers:t==='dks'?dksMarkers:kpsMarkers; }
function layerOf(t){ return t==='ks'?ksLayer:t==='wks'?wksLayer:t==='dks'?dksLayer:kpsLayer; }
function visibleTiers(){ return kpsVisible() ? ['ks','wks','dks','kps'] : ['ks','wks','dks']; }

/* ═══════════════════════════════════════════
   MAP
═══════════════════════════════════════════ */
const map = L.map('map',{center:[50.35,16.1],zoom:7});

const MAPY_API_KEY = 'MqLkbBzesZfdJ8ALzwnbBzqbqCy5lNZNX1FjuT2pUS0';
const CARTO_API_KEY = 'cb1_3jva_1_cfb8b0b71c38c6a042eae66f';
const baseStandardLayer = L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,{
  attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors © <a href="https://carto.com/attributions">CARTO</a>',
  subdomains:'abcd',
  maxZoom:19
});
const baseOutdoorLayer = L.tileLayer(`https://api.mapy.com/v1/maptiles/outdoor/256/{z}/{x}/{y}?apikey=${MAPY_API_KEY}`,{
  minZoom:0, maxZoom:19,
  attribution:'<a href="https://api.mapy.com/copyright" target="_blank">&copy; Seznam.cz a.s. a další</a>'
});
const MapyLogoControl = L.Control.extend({
  options:{position:'bottomleft'},
  onAdd:function(){
    const container = L.DomUtil.create('div','mapy-logo-control');
    const link = L.DomUtil.create('a','',container);
    link.setAttribute('href','https://mapy.com/');
    link.setAttribute('target','_blank');
    link.setAttribute('rel','noopener');
    link.innerHTML = '<img src="https://api.mapy.com/img/api/logo.svg" width="90" alt="Mapy.com">';
    L.DomEvent.disableClickPropagation(link);
    return container;
  }
});
const mapyLogoControl = new MapyLogoControl();

function applyBasemap(which){
  if(which==='outdoor'){
    if(map.hasLayer(baseStandardLayer)) map.removeLayer(baseStandardLayer);
    if(!map.hasLayer(baseOutdoorLayer)) baseOutdoorLayer.addTo(map);
    mapyLogoControl.addTo(map);
  } else {
    if(map.hasLayer(baseOutdoorLayer)) map.removeLayer(baseOutdoorLayer);
    if(!map.hasLayer(baseStandardLayer)) baseStandardLayer.addTo(map);
    map.removeControl(mapyLogoControl);
  }
  document.querySelectorAll('.basemap-btn').forEach(b=>b.classList.toggle('active', b.dataset.basemap===which));
}
window.setBasemap = function(which){
  try{ localStorage.setItem('korona_basemap', which); }catch(e){}
  applyBasemap(which);
};
let savedBasemap = 'standard';
try{ savedBasemap = localStorage.getItem('korona_basemap') || 'standard'; }catch(e){}
applyBasemap(savedBasemap);

const COLOR_KS  = '#D4A017';
const COLORS_WKS = {Zachodnie:'#3D7ABF',Środkowe:'#3D8C5A',Wschodnie:'#C97A2A'};
const COLOR_DKS = '#7C3AED';

function markerSize(alt,type){
  if(type==='ks'){
    if(alt>=1400) return 20;
    if(alt>=900)  return 17;
    return 14;
  }
  if(type==='wks'){
    if(alt>=1400) return 17;
    if(alt>=900)  return 14;
    if(alt>=700)  return 12;
    return 10;
  }
  if(alt>=700) return 12;
  if(alt>=500) return 10;
  return 9;
}

function makeIcon(p, type, conquered){
  // korona jeszcze nieotwarta (P43): mniejszy, przygaszony, ale klikalny
  const pending = !conquered && !tierOpen(type);
  const sz = pending ? Math.max(7, Math.round(markerSize(p.alt, type)*0.75)) : markerSize(p.alt, type);
  let col, border;
  if(conquered){
    col = type==='ks' ? COLOR_KS : type==='wks' ? '#22C55E' : type==='kps' ? '#F59E0B' : '#A78BFA';
    border = type==='ks' ? '#fff' : 'rgba(255,255,255,0.7)';
  } else if(type==='ks'){
    /* Korona: niezdobyty = jasny środek ze złotym obrysem, zdobyty = pełne złoto.
       Wcześniej oba stany różniły się tylko jasnością złota (zgłoszenie 2026-10-26). */
    col = 'rgba(255,255,255,0.85)';
    border = '#B8860B';
  } else {
    col = type==='wks' ? (COLORS_WKS[p.strefa]||'#3D7ABF') : type==='kps' ? COLOR_KPS : COLOR_DKS;
    border = 'rgba(255,255,255,0.25)';
  }
  const inner = conquered ? `<span style="font-size:${sz*0.55}px;line-height:1;color:#fff">✓</span>` : '';
  const shape = type==='ks' ? '4px' : '50%';
  return L.divIcon({
    className:'',
    html:`<div style="width:${sz}px;height:${sz}px;background:${col};border-radius:${shape};border:2px solid ${border};box-shadow:0 2px 8px rgba(0,0,0,0.5);${pending?'opacity:.5;':''}display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .15s" onmouseover="this.style.transform='scale(1.3)'" onmouseout="this.style.transform='scale(1)'">${inner}</div>`,
    iconSize:[sz,sz],iconAnchor:[sz/2,sz/2],popupAnchor:[0,-sz/2-4]
  });
}

function buildPopup(p, type, idx){
  const arr = STATE[type] || [];
  const conq = arr.includes(idx);
  const iz = p.izol!==undefined?(p.izol%1===0?p.izol:p.izol.toFixed(1)):null;
  let btnHtml;
  if(conq){
    btnHtml=`<button class="pop-btn unconquer" onclick="togglePeak('${type}',${idx})">✗ Usuń zdobycie</button>`;
  } else {
    btnHtml=`<button class="pop-btn conquer" onclick="togglePeak('${type}',${idx})">⛰ Zdobyty!</button>`;
  }
  const lvl = type==='ks'?'🏆 Korona':type==='wks'?'⛰ Wielka Korona':type==='kps'?'Pogórza':'💎 Diamentowa';
  return `<div class="pop-inner">
    <div class="pop-name">${p.name}</div>
    <div class="pop-sub">${p.cz&&p.cz!=='—'?p.cz+' · ':''}${p.pasmo}</div>
    <div class="pop-stats">
      <div class="pop-stat"><div class="pop-sl">Poziom</div><div class="pop-sv">${lvl}</div></div>
      <div class="pop-stat"><div class="pop-sl">Wysokość</div><div class="pop-sv">${p.alt} m</div></div>
      ${p.prom?`<div class="pop-stat"><div class="pop-sl">Wybitność</div><div class="pop-sv">${p.prom} m</div></div>`:''}
      ${iz?`<div class="pop-stat"><div class="pop-sl">Izolacja</div><div class="pop-sv">${iz} km</div></div>`:''}
      <div class="pop-stat"><div class="pop-sl">Kraj</div><div class="pop-sv">${p.kraj}</div></div>
    </div>
    ${p.note?`<div class="pop-note">${p.note}</div>`:''}
    ${p.post?`<a class="pop-post" href="${p.post}" target="_blank" rel="noopener">${langSpans('Z badań: dlaczego ten szczyt →','From our research: why this summit (in Polish) →')}</a>`:''}
    ${window.Diary?Diary.popupBtn(p,type,idx,conq):''}
    ${btnHtml}
  </div>`;
}


/* Leaflet's built-in autoPan czasem nie zdąży przesunąć mapy zanim popup
   zostanie zmierzony (wyścig z layoutem) — domiar i korekta na pewno. */
function ensurePopupVisible(marker){
  setTimeout(()=>{
    if(!marker.isPopupOpen()) return;
    const popup = marker.getPopup();
    const popupEl = popup && popup.getElement();
    const mapEl = document.getElementById('map');
    if(!popupEl || !mapEl) return;
    const pr = popupEl.getBoundingClientRect();
    const mr = mapEl.getBoundingClientRect();
    const margin = 10;
    const above = (mr.top + margin) - pr.top;
    const below = pr.bottom - (mr.bottom - margin);
    let dy = 0;
    if(above > 0) dy = -above;
    else if(below > 0) dy = below;
    if(dy) map.panBy([0, dy], {animate:false});
  }, 30);
}

function placeMarkers(){
  ksLayer.clearLayers(); wksLayer.clearLayers(); dksLayer.clearLayers(); kpsLayer.clearLayers();
  ksMarkers=[]; wksMarkers=[]; dksMarkers=[]; kpsMarkers=[];

  KS.forEach((p,i)=>{
    const conq = STATE.ks.includes(i);
    const m = L.marker([p.lat,p.lng],{icon:makeIcon(p,'ks',conq),zIndexOffset:200})
      .bindPopup(buildPopup(p,'ks',i),{maxWidth:250,minWidth:220})
      .addTo(ksLayer);
    m.on('popupopen',()=>{openPopupIdx=i;openPopupType='ks';ensurePopupVisible(m);});
    ksMarkers.push(m);
  });

  WKS.forEach((p,i)=>{
    const conq = STATE.wks.includes(i);
    const m = L.marker([p.lat,p.lng],{icon:makeIcon(p,'wks',conq),zIndexOffset:100})
      .bindPopup(buildPopup(p,'wks',i),{maxWidth:250,minWidth:220})
      .addTo(wksLayer);
    m.on('popupopen',()=>{openPopupIdx=i;openPopupType='wks';ensurePopupVisible(m);});
    wksMarkers.push(m);
  });

  DKS.forEach((p,i)=>{
    const conq = STATE.dks.includes(i);
    const m = L.marker([p.lat,p.lng],{icon:makeIcon(p,'dks',conq)})
      .bindPopup(buildPopup(p,'dks',i),{maxWidth:250,minWidth:220})
      .addTo(dksLayer);
    m.on('popupopen',()=>{openPopupIdx=i;openPopupType='dks';ensurePopupVisible(m);});
    dksMarkers.push(m);
  });

  // Korona Pogórzy: znaczniki tylko dla administratorów (do premiery)
  if(kpsVisible()) KPS.forEach((p,i)=>{
    const m = L.marker([p.lat,p.lng],{icon:makeIcon(p,'kps',(STATE.kps||[]).includes(i)),zIndexOffset:-100})
      .bindPopup(buildPopup(p,'kps',i),{maxWidth:250,minWidth:220})
      .addTo(kpsLayer);
    m.on('popupopen',()=>{openPopupIdx=i;openPopupType='kps';ensurePopupVisible(m);});
    kpsMarkers.push(m);
  });

  if(peaksVisible.ks)  ksLayer.addTo(map);
  if(peaksVisible.wks) wksLayer.addTo(map);
  if(peaksVisible.dks) dksLayer.addTo(map);
  if(peaksVisible.kps && kpsVisible()) kpsLayer.addTo(map); else map.removeLayer(kpsLayer);
}

/* Elementy Korony Pogórzy (zakładka listy, przyciski warstwy) dokładane skryptem tylko u administratora,
   żeby nie zmieniać obu index.html i niczego nie pokazywać pozostałym; po wylogowaniu znikają. */
function applyKpsUi(){
  const on = kpsVisible();
  const tabD = document.getElementById('tab-dks'), listD = document.getElementById('list-dks');
  let tab = document.getElementById('tab-kps'), list = document.getElementById('list-kps');
  if(on && tabD && !tab){
    tab = document.createElement('div'); tab.className = 'sb-tab'; tab.id = 'tab-kps';
    tab.style.color = COLOR_KPS; tab.title = 'Korona Pogórzy Sudeckich — widoczna tylko dla administratorów';
    tab.textContent = 'Pogórza'; tab.onclick = ()=>window.switchTab('kps');
    tabD.insertAdjacentElement('afterend', tab);
  }
  if(on && listD && !list){
    list = document.createElement('div'); list.className = 'sb-list'; list.id = 'list-kps'; list.style.display = 'none';
    listD.insertAdjacentElement('afterend', list);
  }
  [['peaks-dks-btn','peaks-kps-btn','Pogórza'],['peaks-dks-btn-en','peaks-kps-btn-en','Foothills']].forEach(([src,id,txt])=>{
    const b0 = document.getElementById(src); let b = document.getElementById(id);
    if(on && b0 && !b){
      b = document.createElement('button'); b.id = id; b.className = b0.className.replace(/\bactive\b/,'').trim();
      b.style.cssText = b0.style.cssText; b.title = 'Korona Pogórzy Sudeckich — widoczna tylko dla administratorów';
      b.innerHTML = `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COLOR_KPS};margin-right:4px"></span>${txt}`;
      b.onclick = ()=>window.togglePeaksLayer('kps');
      b0.insertAdjacentElement('afterend', b);
    }
    if(!on && b) b.remove();
  });
  if(!on){
    if(tab) tab.remove(); if(list) list.remove();
    if(currentTab==='kps') window.switchTab('ks');
    peaksVisible.kps = false; map.removeLayer(kpsLayer);
  } else renderList('kps');
}

window.togglePeaksLayer = function(type){
  if(type==='kps' && !kpsVisible()) return;
  const layer = layerOf(type);
  peaksVisible[type] = !peaksVisible[type];
  if(peaksVisible[type]) layer.addTo(map); else map.removeLayer(layer);
  const btn = document.getElementById('peaks-'+type+'-btn');
  const btnEn = document.getElementById('peaks-'+type+'-btn-en');
  if(btn) btn.classList.toggle('active', peaksVisible[type]);
  if(btnEn) btnEn.classList.toggle('active', peaksVisible[type]);
};

/* ═══════════════════════════════════════════
   TOGGLE PEAK
═══════════════════════════════════════════ */
window.togglePeak = function(type, idx){
  const fb = window._fb;
  if(fb && !fb.auth.currentUser){
    showAuthOverlay(function(){ window.togglePeak(type, idx); });
    return;
  }
  const arr = STATE[type];
  const pos = arr.indexOf(idx);
  const justConquered = pos===-1;
  if(justConquered) arr.push(idx);
  else arr.splice(pos,1);
  saveState(STATE);

  const data = TIER_DATA[type];
  const markers = markersOf(type);
  const p = data[idx];
  const conq = arr.includes(idx);
  markers[idx].setIcon(makeIcon(p,type,conq));
  markers[idx].setPopupContent(buildPopup(p,type,idx));

  levelTrigger = justConquered ? {type, idx} : null;
  updateUI();
  saveUserState();
  const ev = takeLevelEvents();
  // Tuż po „Zdobyty!” od razu otwórz formularz nowego wejścia (można go zamknąć bez zapisu);
  // okno otwarcia / ukończenia korony po zamknięciu formularza, żeby podsumowanie miało to wejście
  if(justConquered && window.Diary) Diary.open(type, idx, true, ev.length ? ()=>showLevels(ev) : null);
  else showLevels(ev);
};

/* Zaznacz szczyt jako zdobyty bez otwierania formularza (np. po przyjęciu udostępnionego wejścia).
   peakId = id z peaks-data.js; zwraca true, gdy szczyt został właśnie dopisany. */
window.markConquered = function(peakId){
  for(const type of ['ks','wks','dks','kps']){
    const data = TIER_DATA[type];
    const idx = data.findIndex(p=>p.id===peakId);
    if(idx===-1) continue;
    if(!STATE[type]) STATE[type] = [];
    if(STATE[type].includes(idx)) return false;
    STATE[type].push(idx);
    saveState(STATE);
    // Korona Pogórzy przed premierą: u zwykłego użytkownika zdobycie zapisuje się po cichu (bez mapy i okien)
    if(type==='kps' && !kpsVisible()){ saveUserState(); return true; }
    const markers = markersOf(type);
    if(markers[idx]){ markers[idx].setIcon(makeIcon(data[idx],type,true)); markers[idx].setPopupContent(buildPopup(data[idx],type,idx)); }
    levelTrigger = {type, idx};
    updateUI();
    renderList(type);
    saveUserState();
    // przyjęte zaproszenie: okno korony po przewinięciu do szczytu i wczytaniu kopii wejścia
    const ev = takeLevelEvents();
    if(ev.length) setTimeout(()=>showLevels(ev), 1500);
    return true;
  }
  return false;
};

/* ═══════════════════════════════════════════
   UI UPDATE
═══════════════════════════════════════════ */
function updateUI(){
  const ksDone  = STATE.ks.length;
  const wksDone = STATE.wks.length;
  const dksDone = STATE.dks.length;

  document.getElementById('ks-done').textContent  = ksDone;
  document.getElementById('wks-done').textContent = wksDone;
  document.getElementById('dks-done').textContent = dksDone;
  document.getElementById('ks-bar').style.width   = (ksDone/8*100)+'%';
  document.getElementById('wks-bar').style.width  = (wksDone/15*100)+'%';
  document.getElementById('dks-bar').style.width  = (dksDone/DKS.length*100)+'%';

  // otwarcie kolejnych koron i ukończenia (P43); okna tylko po zaznaczeniu szczytu (levelTrigger)
  const ev = checkLevels(levelTrigger);
  levelTrigger = null;
  if(ev.length) levelEvents = levelEvents.concat(ev);

  document.getElementById('wks-prog-block').style.opacity = STATE.unlocked_wks ? '1' : '0.35';
  document.getElementById('dks-prog-block').style.opacity = STATE.unlocked_dks ? '1' : '0.35';

  renderList('ks');
  renderList('wks');
  renderList('dks');
  renderList('kps');
  refreshProgLinks();
}

/* ═══════════════════════════════════════════
   KOLEJNE KORONY (P43, plan: session-logs/2026-11-11-poziomy-koron-plan.md)
   Nic nie jest zamknięte. Wielka i Diamentowa przed otwarciem są zapowiedzią (zapowiedź nad listą,
   mniejsze, przygaszone znaczniki — klikalne). Otwiera je ukończenie poprzedniej korony albo pierwszy
   zaznaczony szczyt z nich; wtedy okno z nowymi pasmami i „Pokaż na mapie”. Ukończenie korony: okno
   z podsumowaniem z pamiętnika i zapowiedzią pamiętnika z wypraw. Każde okno raz (unlocked_*, done_*).
   Przy wczytaniu stanu (bez levelTrigger) pola ustawiają się po cichu — bez okien dla starych kont.
═══════════════════════════════════════════ */
function tierOpen(type){ return type==='ks' || type==='kps' || !!STATE['unlocked_'+type]; }
function plPlural(n, one, few, many){ const d=n%10, t=n%100; return n===1 ? one : (d>=2 && d<=4 && (t<12 || t>14)) ? few : many; }
/* pasma, których nie ma w poprzednich koronach (kolejność jak na liście szczytów) */
function newPasma(type){
  const before = new Set((type==='wks' ? KS : KS.concat(WKS)).map(p=>p.pasmo));
  const out = [];
  TIER_DATA[type].forEach(p=>{ if(!before.has(p.pasmo) && out.indexOf(p.pasmo)===-1) out.push(p.pasmo); });
  return out;
}
function checkLevels(trigger){
  const n = t=>STATE[t].length, all = t=>TIER_DATA[t].length, ev = [];
  const first = t=>trigger && trigger.type===t ? TIER_DATA[t][trigger.idx] : null;
  if(!STATE.done_ks && n('ks')>=all('ks')){ STATE.done_ks = true; ev.push({kind:'done', type:'ks'}); }
  if(!STATE.unlocked_wks && (n('ks')>=all('ks') || n('wks')>0)){
    STATE.unlocked_wks = true; ev.push({kind:'open', type:'wks', peak: n('ks')>=all('ks') ? null : first('wks')});
  }
  if(!STATE.unlocked_dks && (n('wks')>=DKS_OPEN_AT || n('dks')>0)){
    STATE.unlocked_dks = true; ev.push({kind:'open', type:'dks', peak: n('wks')>=DKS_OPEN_AT ? null : first('dks')});
  }
  // P55: Wielka ukończona dopiero z całą Koroną, Diamentowa dopiero z całą Wielką (i Koroną)
  if(!STATE.done_wks && tierComplete('wks')){ STATE.done_wks = true; ev.push({kind:'done', type:'wks'}); }
  if(!STATE.done_dks && tierComplete('dks')){ STATE.done_dks = true; ev.push({kind:'done', type:'dks'}); }
  if(!ev.length) return [];
  saveState(STATE);
  if(ev.some(e=>e.kind==='open')) refreshTierLook();
  return trigger ? ev : [];
}
/* znaczniki zapowiadanych koron: mniejsze i przygaszone; po otwarciu pełne */
function refreshTierLook(){
  [['wks',wksMarkers],['dks',dksMarkers]].forEach(([t,ms])=>ms.forEach((m,i)=>m.setIcon(makeIcon(TIER_DATA[t][i], t, STATE[t].includes(i)))));
}
function takeLevelEvents(){ const ev = levelEvents; levelEvents = []; return ev; }

/* zapowiedź nad listą szczytów jeszcze nieotwartej korony (bez przycisku, bez słowa „poziom”) */
function tierTeaser(type){
  const all = TIER_DATA[type].length, pas = newPasma(type), shown = pas.slice(0, 4);
  const more = pas.length > shown.length;
  const cond = type==='wks'
    ? langSpans(`Otworzy się, gdy zdobędziesz całą Koronę Sudetów (masz ${STATE.ks.length}/${KS.length}) albo pierwszy szczyt z tej listy.`,
                `Opens when you complete the Crown (you have ${STATE.ks.length}/${KS.length}) or climb the first summit from this list.`)
    : langSpans(`Otworzy się, gdy zdobędziesz ${DKS_OPEN_AT} z ${WKS.length} szczytów Wielkiej Korony (masz ${STATE.wks.length}) albo pierwszy szczyt z tej listy.`,
                `Opens when you climb ${DKS_OPEN_AT} of the ${WKS.length} Great Crown summits (you have ${STATE.wks.length}) or the first summit from this list.`);
  return `<div class="tier-teaser ${type}">
    <b>${langSpans(TIER_NAMES[type][0], TIER_NAMES[type][2])}</b> ·
    ${langSpans(`${all} ${plPlural(all,'szczyt','szczyty','szczytów')}, ${pas.length} ${plPlural(pas.length,'nowe pasmo','nowe pasma','nowych pasm')}: ${shown.join(', ')}${more?' i inne':''}.`,
                `${all} summits, ${pas.length} new ranges: ${shown.join(', ')}${more?' and more':''}.`)}
    <div class="tt-cond">${cond}</div>
  </div>`;
}

/* okno: ukończenie korony (podsumowanie z pamiętnika + zapowiedź pamiętnika) i/lub otwarcie kolejnej */
function fmtPl(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ').replace('.', ','); }
function fmtDayIso(s){ const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s||''); return m ? m[3]+'.'+m[2]+'.'+m[1] : ''; }
function doneSection(type){
  const all = TIER_DATA[type].length;
  const s = window.Diary && Diary.summary ? Diary.summary(TIER_DATA[type].map(p=>p.id)) : null;
  // P55: data ukończenia Wielkiej/Diamentowej = później z dat ukończenia tej i poprzednich koron
  if(s && TIER_PREV[type]){
    const all2 = Diary.summary([].concat(...tierChain(type).map(t=>TIER_DATA[t].map(p=>p.id))));
    if(all2 && all2.last && (!s.last || all2.last > s.last)) s.last = all2.last;
  }
  let sum;
  if(s && s.visits){
    const parts = [];
    if(s.first) parts.push(langSpans(s.first===s.last ? `${fmtDayIso(s.first)}` : `od ${fmtDayIso(s.first)} do ${fmtDayIso(s.last)}`,
                                     s.first===s.last ? `${fmtDayIso(s.first)}` : `from ${fmtDayIso(s.first)} to ${fmtDayIso(s.last)}`));
    parts.push(langSpans(`${s.visits} ${plPlural(s.visits,'wejście','wejścia','wejść')}`, `${s.visits} climb${s.visits===1?'':'s'}`));
    if(s.people) parts.push(langSpans(`${s.people} ${plPlural(s.people,'towarzysz','towarzyszy','towarzyszy')}`, `${s.people} compan${s.people===1?'ion':'ions'}`)+
      (s.top.length ? ` (${langSpans('najczęściej','most often')}: ${s.top.map(escHtml).join(', ')})` : ''));
    else parts.push(langSpans('samodzielnie', 'solo'));
    if(s.km) parts.push(`${fmtPl(Math.round(s.km*10)/10)} km`);
    if(s.ascent) parts.push(langSpans(`${fmtPl(s.ascent)} m podejść`, `${fmtPl(s.ascent)} m of ascent`));
    if(s.photos) parts.push(langSpans(`${s.photos} ${plPlural(s.photos,'zdjęcie','zdjęcia','zdjęć')}`, `${s.photos} photo${s.photos===1?'':'s'}`));
    sum = `<div class="lv-sum">${parts.join(' · ')}</div>`;
  } else {
    sum = `<div class="lv-sum muted">${langSpans('Wpisz swoje wejścia w „Moje wejścia” — z nich powstanie pamiętnik tej korony.',
                                                  'Add your climbs in “My climbs” — they will make up the journal of this crown.')}</div>`;
  }
  const wanted = STATE.diaryWanted && STATE.diaryWanted[type];
  return `<div class="lv-sec">
    <div class="lv-h">${langSpans(`${TIER_NAMES[type][0]} ukończona!`, `${TIER_NAMES[type][2]} complete!`)}</div>
    <div>${langSpans(`Wszystkie ${all} ${plPlural(all,'szczyt','szczyty','szczytów')} zdobyte.`, `All ${all} summits climbed.`)}</div>
    ${sum}
    <div class="lv-diary">${langSpans('Z Twoich wejść, zdjęć i opisów przygotujemy pamiętnik tej wyprawy.',
                                      'We will make a journal of this journey from your climbs, photos and notes.')}
      <button type="button" class="lv-want" data-tier="${type}"${wanted?' disabled':''}>${wanted
        ? langSpans('Zapisane — damy znać ✓', 'Noted — we will let you know ✓')
        : langSpans('Chcę taki pamiętnik', 'I want this journal')}</button></div>
    ${window.Awards ? Awards.doneBlock(type) : ''}
  </div>`;
}
function openSection(e){
  const t = e.type, all = TIER_DATA[t].length, pas = newPasma(t);
  const why = e.peak
    ? langSpans(`Pierwszy szczyt tej korony: <strong>${escHtml(e.peak.name)}</strong>.`, `First summit of this crown: <strong>${escHtml(e.peak.name)}</strong>.`)
    : t==='wks'
      ? langSpans(`Cała Korona Sudetów zdobyta — ${KS.length}/${KS.length}.`, `The whole Crown climbed — ${KS.length}/${KS.length}.`)
      : langSpans(`${STATE.wks.length} z ${WKS.length} szczytów Wielkiej Korony zdobyte.`, `${STATE.wks.length} of ${WKS.length} Great Crown summits climbed.`);
  return `<div class="lv-sec">
    <div class="lv-h">${langSpans(`Otwierasz ${TIER_NAMES[t][1]}`, `You are opening the ${TIER_NAMES[t][2]}`)}</div>
    <div>${why}</div>
    <div>${langSpans(`${all} ${plPlural(all,'szczyt','szczyty','szczytów')} — ${pas.length} ${plPlural(pas.length,'nowe pasmo','nowe pasma','nowych pasm')}:`,
                     `${all} summits — ${pas.length} new ranges:`)}</div>
    <div class="lv-pasma">${pas.map(x=>`<span>${escHtml(x)}</span>`).join('')}</div>
  </div>`;
}
function showLevels(ev){
  if(!ev || !ev.length) return;
  const o = document.getElementById('unlock-overlay'); if(!o) return;
  ev = ev.filter(e=>e.kind==='done').concat(ev.filter(e=>e.kind==='open'));
  const open = ev.filter(e=>e.kind==='open').pop();
  const lead = ev[0];
  const icon = (lead.kind==='open' ? lead.type : lead.type);
  o.querySelector('.unlock-icon').innerHTML = `<svg class="ci" viewBox="0 0 72 ${icon==='dks'?64:60}"><use href="#ci-${icon}"/></svg>`;
  o.querySelector('.unlock-box').className = 'unlock-box lv-'+(open ? open.type : lead.type);
  document.getElementById('unlock-title').innerHTML = lead.kind==='done'
    ? langSpans('Gratulacje!', 'Congratulations!')
    : langSpans('Nowa korona', 'A new crown');
  document.getElementById('unlock-sub').innerHTML = ev.map(e=>e.kind==='done' ? doneSection(e.type) : openSection(e)).join('');
  const btn = document.getElementById('unlock-close-btn');
  btn.innerHTML = open ? langSpans('Pokaż na mapie →', 'Show on the map →') : langSpans('Zamknij', 'Close');
  btn.onclick = function(){ closeUnlock(open ? open.type : null); };
  let later = document.getElementById('unlock-later');
  if(!later){
    later = document.createElement('button'); later.id = 'unlock-later'; later.type = 'button'; later.className = 'unlock-later';
    btn.insertAdjacentElement('afterend', later);
  }
  later.innerHTML = langSpans('Zamknij', 'Close');
  later.hidden = !open;
  later.onclick = function(){ closeUnlock(null); };
  o.classList.add('show');
}
/* P53: podsumowanie ukończonej korony dostępne w każdej chwili — wiersz nad listą szczytów
   i kliknięcie pełnego paska postępu otwierają to samo okno co przy zdobyciu ostatniego szczytu */
/* P55: korony są kolejne — Wielka ukończona dopiero z całą Koroną, Diamentowa z całą Wielką (i Koroną) */
const TIER_PREV = {wks:'ks', dks:'wks'};
function tierFull(st, type){ const d = TIER_DATA[type]; return !!(d && d.length && (st[type]||[]).length >= d.length); }
function tierCompleteOf(st, type){ return tierFull(st, type) && (!TIER_PREV[type] || tierCompleteOf(st, TIER_PREV[type])); }
function tierComplete(type){ return tierCompleteOf(STATE, type); }
function tierChain(type){ const out = [type]; while(TIER_PREV[out[0]]) out.unshift(TIER_PREV[out[0]]); return out; }
function tierDoneBar(type){
  return `<button type="button" class="tier-done ${type}" onclick="showTierSummary('${type}')" title="${TIER_NAMES[type][0]}">
    <span>✓ ${langSpans('Ukończona', 'Complete')}</span>
    <span class="td-link">${langSpans('Podsumowanie ›', 'Summary ›')}</span></button>`;
}
window.showTierSummary = function(type){ if(tierComplete(type)) showLevels([{kind:'done', type}]); };
function refreshProgLinks(){
  [['ks', document.querySelector('#topbar .prog-block:not([id])')], ['wks', document.getElementById('wks-prog-block')], ['dks', document.getElementById('dks-prog-block')]]
    .forEach(([t, b])=>{
      if(!b) return;
      const on = tierComplete(t);
      b.classList.toggle('prog-done', on);
      if(on){ b.setAttribute('role','button'); b.tabIndex = 0; b.title = 'Pokaż podsumowanie / Show the summary'; b.onclick = ()=>window.showTierSummary(t);
              b.onkeydown = e=>{ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); window.showTierSummary(t); } }; }
      else { b.removeAttribute('role'); b.removeAttribute('tabindex'); b.removeAttribute('title'); b.onclick = null; b.onkeydown = null; }
    });
}
window.closeUnlock = function(type){
  document.getElementById('unlock-overlay').classList.remove('show');
  if(type) showNewAreas(type);
};
/* „Chcę taki pamiętnik”: users/{uid}.diaryWanted.<korona> = true (panel administracyjny pokazuje chętnych) */
document.addEventListener('click', function(ev){
  const b = ev.target.closest && ev.target.closest('.lv-want');
  if(!b || b.disabled) return;
  const t = b.getAttribute('data-tier'), fb = window._fb, user = fb && fb.auth.currentUser;
  if(!user) return;
  b.disabled = true;
  fb.setDoc(fb.doc(fb.db, 'users', user.uid), {diaryWanted: {[t]: true}}, {merge: true}).then(function(){
    STATE.diaryWanted = Object.assign({}, STATE.diaryWanted, {[t]: true}); saveState(STATE);
    b.innerHTML = langSpans('Zapisane — damy znać ✓', 'Noted — we will let you know ✓');
  }).catch(function(e){ console.warn('Zapis chęci pamiętnika nieudany', e); b.disabled = false; });
});
/* „Pokaż na mapie”: lista i znaczniki nowej korony, nowe pasma podświetlone na kilka sekund */
function showNewAreas(type){
  visibleTiers().forEach(t=>{ if((t===type) !== peaksVisible[t]) window.togglePeaksLayer(t); });
  window.switchTab(type);
  const names = new Set(newPasma(type));
  const feats = (typeof PASMA_GEOJSON!=='undefined' ? PASMA_GEOJSON.features : []).filter(f=>names.has(f.properties.name));
  const sec = document.getElementById('map-section');
  if(sec) sec.scrollIntoView({behavior:'smooth', block:'start'});
  if(!feats.length) return;
  const lyr = L.geoJSON({type:'FeatureCollection', features:feats},
    {style:{color:'#F0C040', weight:2, opacity:.9, fillColor:'#F0C040', fillOpacity:.22, dashArray:'6,4'}, interactive:false}).addTo(map);
  setTimeout(()=>{ map.invalidateSize(); map.fitBounds(lyr.getBounds(), {padding:[20,20]}); }, 500);
  setTimeout(()=>{ lyr.setStyle({fillOpacity:.08, opacity:.4}); }, 7000);
  setTimeout(()=>{ map.removeLayer(lyr); }, 10000);
}

/* ═══════════════════════════════════════════
   TABS
═══════════════════════════════════════════ */
/* Karta poziomu („Korona Sudetów” itd. w sekcji „3 Korony”): przewiń do mapy, pokaż tylko szczyty
   tego poziomu (pozostałe ukryj, jak przełącznikami pod mapą), dopasuj widok i przełącz listę obok mapy. */
window.showTier = function(type){
  visibleTiers().forEach(t=>{ if((t===type) !== peaksVisible[t]) window.togglePeaksLayer(t); });
  window.switchTab(type);
  const sec = document.getElementById('map-section');
  if(sec) sec.scrollIntoView({behavior:'smooth', block:'start'});
  const data = TIER_DATA[type];
  setTimeout(()=>{
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(data.map(p=>[p.lat,p.lng])), {padding:[30,30]});
  }, 500);
  return false;
};

window.switchTab = function(tab){
  currentTab = tab;
  ['ks','wks','dks','kps'].forEach(t=>{
    const tb = document.getElementById('tab-'+t), ls = document.getElementById('list-'+t);
    if(tb) tb.classList.toggle('active', tab===t);
    if(ls) ls.style.display = tab===t?'block':'none';
  });
};

/* ═══════════════════════════════════════════
   SIDEBAR LIST
═══════════════════════════════════════════ */
function renderList(type){
  const el = document.getElementById('list-'+type);
  if(!el || (type==='kps' && !kpsVisible())) return;
  const data = TIER_DATA[type];
  const stateArr = STATE[type] || [];
  const col = type==='ks'?COLOR_KS:type==='dks'?COLOR_DKS:type==='kps'?COLOR_KPS:null;
  el.innerHTML = (tierOpen(type) ? '' : tierTeaser(type)) + (tierComplete(type) ? tierDoneBar(type) : '') + data.map((p,i)=>{
    const conq = stateArr.includes(i);
    const c = col||(COLORS_WKS[p.strefa]||'#3D7ABF');
    return `<div class="peak-row ${conq?'conquered':''} ${type==='dks'?'dk-peak':''}"
      onclick="focusPeak('${type}',${i})">
      <div class="pr-check" style="border-color:${conq?'':c}">${conq?'✓':''}</div>
      <div class="pr-info">
        <div class="pr-name">${p.name}</div>
        <div class="pr-sub">${p.pasmo}</div>
        <div class="pr-elev">${p.alt} m n.p.m.</div>
      </div>
    </div>`;
  }).join('');
}

window.focusPeak = function(type, idx){
  if(type==='kps' && !kpsVisible()) return;
  if(!peaksVisible[type]) window.togglePeaksLayer(type);
  const data = TIER_DATA[type];
  const markers = markersOf(type);
  const p = data[idx];
  map.flyTo([p.lat,p.lng],13,{duration:0.8});
  setTimeout(()=>markers[idx].openPopup(),900);
};

/* ═══════════════════════════════════════════
   PEAKS TABLE (filter · sort · jump to map)
═══════════════════════════════════════════ */
/* Link do szczytu z zewnątrz (wpisy w aktualnosci/, maile): ?szczyt=<id z peaks-data.js>. Mapa pokazuje tylko
   poziom tego szczytu (jak showTier), lista obok mapy przełącza się na ten poziom, widok przybliża się
   na szczyt — bez otwierania dymka (prośba autora 2026-11-02). */
function focusFromUrl(){
  let id = null;
  try { id = new URLSearchParams(location.search).get('szczyt'); } catch(e){}
  if(!id) return;
  let type = null, idx = -1;
  visibleTiers().some(t=>{ const i = TIER_DATA[t].findIndex(p=>p.id===id); if(i>=0){ type=t; idx=i; } return i>=0; });
  if(!type) return;
  visibleTiers().forEach(t=>{ if((t===type) !== peaksVisible[t]) window.togglePeaksLayer(t); });
  window.switchTab(type);
  const sec = document.getElementById('map-section');
  if(sec) sec.scrollIntoView({block:'start'});
  const p = TIER_DATA[type][idx];
  setTimeout(()=>{ map.invalidateSize(); map.flyTo([p.lat,p.lng],12,{duration:0.8}); }, 400);
}
if(document.readyState === 'complete') setTimeout(focusFromUrl, 300); else window.addEventListener('load', ()=>setTimeout(focusFromUrl, 300));

window.jumpToPeak = function(type, idx){
  const mapSection = document.getElementById('map-section');
  if(mapSection) mapSection.scrollIntoView({behavior:'smooth', block:'start'});
  setTimeout(()=>window.focusPeak(type, idx), 500);
};

let peaksFilter = 'all';
let peaksSortKey = null, peaksSortDir = 1;

function renderPeaksRows(){
  const tbody = document.getElementById('peaks-tbody');
  if(!tbody) return;
  const rows = Array.from(tbody.querySelectorAll('tr'));
  rows.forEach(r=>{
    const show = peaksFilter==='all' || r.dataset.level===peaksFilter;
    r.classList.toggle('hidden', !show);
  });
  const visible = rows.filter(r=>!r.classList.contains('hidden'));
  if(peaksSortKey){
    visible.sort((a,b)=>{
      const va = a.dataset[peaksSortKey], vb = b.dataset[peaksSortKey];
      const na = parseFloat(va), nb = parseFloat(vb);
      const cmp = (!isNaN(na) && !isNaN(nb)) ? (na-nb) : String(va).localeCompare(String(vb),'pl');
      return cmp * peaksSortDir;
    });
    visible.forEach(r=>tbody.appendChild(r));
  }
  visible.forEach((r,i)=>{
    const rankCell = r.querySelector('.peak-rank');
    if(rankCell) rankCell.textContent = i+1;
  });
  const countEl = document.getElementById('peaks-count');
  const countElEn = document.getElementById('peaks-count-en');
  if(countEl) countEl.textContent = visible.length;
  if(countElEn) countElEn.textContent = visible.length;
}

window.filterPeaksTable = function(level){
  peaksFilter = level;
  document.querySelectorAll('.filter-pill').forEach(p=>p.classList.toggle('active', p.dataset.filter===level));
  renderPeaksRows();
};

function initPeaksTable(){
  document.querySelectorAll('#peaks-table thead th[data-sort]').forEach(th=>{
    th.addEventListener('click', ()=>{
      const key = th.dataset.sort;
      if(peaksSortKey===key) peaksSortDir *= -1; else { peaksSortKey = key; peaksSortDir = 1; }
      renderPeaksRows();
    });
  });
}

/* ═══════════════════════════════════════════
   RESET
═══════════════════════════════════════════ */
window.resetAll = function(){
  if(window._fb && !window._fb.auth.currentUser) return; // reset tylko dla zalogowanych (menu konta)
  if(!confirm('Zresetować cały postęp na koncie (zdobyte szczyty i ranking, na obu stronach)? Wpisy w „Moje wejścia” zostaną. Tej operacji nie można cofnąć.')) return;
  clearProgress();
  saveUserState(); // także w chmurze; inaczej po odświeżeniu loadUserState przywraca postęp
};
/* Pusty postęp na mapie, w liście i pasku (reset albo wylogowanie) */
function clearProgress(){
  // migrateAll na pustym stanie tylko ustawia znaczniki schemaV*; bez nich po kolejnym
  // wczytaniu migracje przestawiłyby indeksy szczytów zaznaczonych już po resecie
  // korony znów jako zapowiedź (P43); zakładki zostają klikalne i nie szarzeją
  STATE = migrateAll({ks:[],wks:[],dks:[],kps:[],unlocked_wks:false,unlocked_dks:false,done_ks:false,done_wks:false,done_dks:false});
  saveState(STATE);
  placeMarkers();
  updateUI();
  renderList('wks');
  renderList('dks');
  switchTab('ks');
}

/* ═══════════════════════════════════════════
   INIT
═══════════════════════════════════════════ */
placeMarkers();
updateUI();
renderList('ks');
renderList('wks');
renderList('dks');
initPeaksTable();

/* Telefon (≤600px): lista szczytów pod mapą domyślnie zwinięta, rozwijana przyciskiem.
   Przycisk wstawiany tu, żeby nie zmieniać obu index.html; na komputerze ukrywa go CSS. */
(function(){
  const sb = document.getElementById('sidebar');
  if(!sb || sb.querySelector('.sb-toggle')) return;
  const btnEn = document.getElementById('btn-en');
  const en = btnEn && btnEn.classList.contains('active');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sb-toggle';
  b.setAttribute('aria-expanded','false');
  b.innerHTML = `<span class="lang-pl"${en?' style="display:none"':''}>Lista szczytów</span><span class="lang-en"${en?'':' style="display:none"'}>Peak list</span><span class="sb-toggle-arrow">▾</span>`;
  b.onclick = ()=>{ b.setAttribute('aria-expanded', sb.classList.toggle('open')); };
  sb.prepend(b);
})();

// Naprawia renderowanie kafelków gdy mapa była ukryta podczas inicjalizacji
setTimeout(()=>{ map.invalidateSize(); }, 300);
setTimeout(()=>{ map.invalidateSize(); }, 800);

// Odśwież mapę gdy użytkownik doscrolluje do sekcji mapy
const mapSection = document.getElementById('map-section');
if(mapSection){
  const mapObs = new IntersectionObserver((entries)=>{
    entries.forEach(e=>{ if(e.isIntersecting) map.invalidateSize(); });
  }, {threshold:0.1});
  mapObs.observe(mapSection);
}



const GRUPY_HUE={1:275,2:205,3:175,4:42,5:16,6:355,7:130,8:33};
const PASMO_GROUP={'Pogórze Zachodniołużyckie':1,'Płaskowyż Budziszyński':1,'Pogórze Wschodniołużyckie':1,'Kotlina Żytawska':1,'Kotlina Liberecka':2,'Góry Łużyckie':1,'Pogórze Łużyckie':1,'Karkonosze':2,'Kotlina Jeleniogórska':2,'Góry Izerskie':2,'Podgórze Karkonoskie':2,'Grzbiet Jesztedzko-Kozakowski':2,'Rudawy Janowickie':2,'Góry Kaczawskie':2,'Pogórze Izerskie':3,'Pogórze Kaczawskie':3,'Kotlina Kamiennogórska':4,'Góry Kamienne':4,'Góry Wałbrzyskie':4,'Pogórze Wałbrzyskie':4,'Góry Sowie':4,'Góry Stołowe':4,'Obniżenie Ścinawki (Kotlina Broumovska)':4,'Obniżenie Nowej Rudy':4,'Kotlina Kłodzka':4,'Góry Bardzkie':4,'Pogórze Kłodzko-Złotostockie':4,'Góry Orlickie':5,'Góry Bystrzyckie':5,'Pogórze Orlickie':5,'Zábřežská vrchovina':5,'Rów Górnej Nysy':5,'Mohelnicka brázda':5,'Masyw Śnieżnika':6,'Góry Złote':6,'Wysoki Jesionik':6,'Sokoli Grzbiet':6,'Pogórze Żulowskie':6,'Pogórze Burgrabickie':6,'Góry Złotogórskie':6,'Hanušovická vrchovina':6,'Niski Jesionik':7,'Góry Opawskie':7,'Pogórze Opawskie':7,'Pogórze Witkowskie':7,'Pogórze Trszickie':7,'Wzgórza Niemczańsko-Strzelińskie':8,'Masyw Ślęży':8,'Równina Świdnicka':8,'Obniżenie Podsudeckie':8,'Wzgórza Strzegomskie':8};
const PASMO_LEVEL={'Karkonosze':'h','Góry Izerskie':'h','Grzbiet Jesztedzko-Kozakowski':'h','Góry Łużyckie':'h','Góry Kaczawskie':'h','Góry Kamienne':'h','Góry Wałbrzyskie':'h','Góry Sowie':'h','Góry Stołowe':'h','Góry Orlickie':'h','Góry Bystrzyckie':'h','Masyw Śnieżnika':'h','Góry Złote':'h','Wysoki Jesionik':'h','Góry Opawskie':'h','Masyw Ślęży':'h','Góry Bardzkie':'h','Pogórze Kłodzko-Złotostockie':'m','Niski Jesionik':'m','Podgórze Karkonoskie':'m','Rudawy Janowickie':'h','Pogórze Izerskie':'m','Pogórze Kaczawskie':'m','Pogórze Wałbrzyskie':'m','Pogórze Zachodniołużyckie':'m','Pogórze Wschodniołużyckie':'m','Pogórze Łużyckie':'m','Płaskowyż Budziszyński':'m','Zábřežská vrchovina':'m','Pogórze Orlickie':'m','Sokoli Grzbiet':'h','Góry Złotogórskie':'h','Hanušovická vrchovina':'m','Pogórze Burgrabickie':'m','Pogórze Żulowskie':'m','Pogórze Witkowskie':'m','Pogórze Trszickie':'m','Pogórze Opawskie':'m','Wzgórza Strzegomskie':'m','Wzgórza Niemczańsko-Strzelińskie':'m','Kotlina Żytawska':'l','Kotlina Liberecka':'l','Kotlina Jeleniogórska':'l','Kotlina Kamiennogórska':'l','Obniżenie Ścinawki (Kotlina Broumovska)':'l','Obniżenie Nowej Rudy':'l','Rów Górnej Nysy':'l','Kotlina Kłodzka':'l','Mohelnicka brázda':'l','Równina Świdnicka':'l','Obniżenie Podsudeckie':'l'};
const GRUPY_COLORS={1:{name:'Sudety Łużyckie',fill:'#8338EC',stroke:'#5F20B0'},2:{name:'Sudety Zachodnie',fill:'#0077B6',stroke:'#005A8E'},3:{name:'Pogórze Zachodniosudeckie',fill:'#06B49A',stroke:'#048870'},4:{name:'Sudety Środkowe',fill:'#E9C46A',stroke:'#C4983A'},5:{name:'Sudety Orlickie',fill:'#E76F51',stroke:'#BF4E30'},6:{name:'Sudety Wschodnie',fill:'#C1121F',stroke:'#8B0D16'},7:{name:'Sudety Kulmowe',fill:'#4CAF50',stroke:'#2E7D32'},8:{name:'Przedgórze Sudeckie',fill:'#FF9F1C',stroke:'#C97800'}};
function stripHoles(f){if(!f||!f.geometry)return f;if(f.geometry.type==='Polygon')f.geometry.coordinates=[f.geometry.coordinates[0]];else if(f.geometry.type==='MultiPolygon')f.geometry.coordinates=f.geometry.coordinates.map(p=>[p[0]]);return f;}
function computeGrupy(){const gu={};for(let g=1;g<=8;g++){const mb=PASMA_GEOJSON.features.filter(f=>PASMO_GROUP[f.properties.name]===g);if(!mb.length)continue;let u=JSON.parse(JSON.stringify(mb[0]));for(let i=1;i<mb.length;i++){let member=JSON.parse(JSON.stringify(mb[i]));try{const buf=turf.buffer(member,0.01,{units:'kilometers'});if(buf){buf.properties=member.properties;member=buf;}}catch(e){}try{u=turf.union(u,member);}catch(e){}}u.properties={name:GRUPY_COLORS[g].name,id:g};gu[g]=stripHoles(u);}const res=[];for(let g=1;g<=8;g++){if(gu[g])res.push(gu[g]);}return{type:'FeatureCollection',features:res};}
GRUPY_GEOJSON=computeGrupy();
PASMA_GEOJSON.features.forEach(f=>{if(f.geometry.type==='Polygon'){f.geometry.coordinates=[f.geometry.coordinates[0]];}else if(f.geometry.type==='MultiPolygon'){f.geometry.coordinates=f.geometry.coordinates.map(p=>[p[0]]);}});const pasmaLayer=L.geoJSON(PASMA_GEOJSON,{style:f=>{const n=f.properties.name;const g=PASMO_GROUP[n]||0;const lv=PASMO_LEVEL[n]||'m';const hue=GRUPY_HUE[g]||0;const [sf,lf]=lv==='h'?[62,36]:lv==='m'?[38,56]:[28,68];return{fillColor:`hsl(${hue},${sf}%,${lf}%)`,fillOpacity:lv==='h'?0.28:lv==='m'?0.18:0.16,color:`hsl(${hue},${sf+12}%,${lf-14}%)`,weight:lv==='h'?1.5:1.2,opacity:0.7};},onEachFeature:(f,l)=>{l.bindTooltip(f.properties.name,{sticky:true,className:'pasmo-tooltip',direction:'top',offset:[0,-4]});l.on('mouseover',function(){this.setStyle({fillOpacity:0.28,weight:2,opacity:0.85});});l.on('mouseout',function(){pasmaLayer.resetStyle(this);});}});
let grupyVisible=false;
const grupyLayer=L.geoJSON(GRUPY_GEOJSON,{style:f=>{const c=GRUPY_COLORS[f.properties.id]||{fill:'#888',stroke:'#555'};return{fillColor:c.fill,fillOpacity:0.07,color:c.stroke,weight:2.5,opacity:0.85,dashArray:'8,5'};},onEachFeature:(f,l)=>{l.bindTooltip('<b>'+f.properties.name+'</b>',{sticky:true,className:'pasmo-tooltip',direction:'top',offset:[0,-4]});l.on('mouseover',function(){this.setStyle({fillOpacity:0.18,weight:3.5});});l.on('mouseout',function(){grupyLayer.resetStyle(this);});}});
window.toggleGrupy=function(){grupyVisible=!grupyVisible;if(grupyVisible){grupyLayer.addTo(map);document.getElementById('grupy-btn').classList.add('active');document.getElementById('grupy-btn-en').classList.add('active');}else{map.removeLayer(grupyLayer);document.getElementById('grupy-btn').classList.remove('active');document.getElementById('grupy-btn-en').classList.remove('active');}document.getElementById('grupy-legend').style.display=grupyVisible?'flex':'none';};
let sudetyOutline=null; /* computed lazily on first toggle */
const sudetyLayer=L.geoJSON(sudetyOutline,{style:{fillColor:'transparent',fillOpacity:0,color:'#C0392B',weight:2.5,opacity:0.9,dashArray:'10,6'}});
let sudetyVisible=false;
window.toggleSudety=function(){if(!sudetyOutline){let u=GRUPY_GEOJSON.features[0];for(let i=1;i<GRUPY_GEOJSON.features.length;i++){try{u=turf.union(u,GRUPY_GEOJSON.features[i]);}catch(e){}}sudetyOutline=stripHoles(u);sudetyLayer.addData(sudetyOutline);}sudetyVisible=!sudetyVisible;if(sudetyVisible){sudetyLayer.addTo(map);document.getElementById('sudety-btn').classList.add('active');document.getElementById('sudety-btn-en').classList.add('active');}else{map.removeLayer(sudetyLayer);document.getElementById('sudety-btn').classList.remove('active');document.getElementById('sudety-btn-en').classList.remove('active');}};
let pasmaVisible=false;
toggleSudety();
window.togglePasma=function(){pasmaVisible=!pasmaVisible;if(pasmaVisible){pasmaLayer.addTo(map);document.getElementById('pasma-btn').classList.add('active');document.getElementById('pasma-btn-en').classList.add('active');}else{map.removeLayer(pasmaLayer);document.getElementById('pasma-btn').classList.remove('active');document.getElementById('pasma-btn-en').classList.remove('active');};};
const obs=new IntersectionObserver(e=>{e.forEach(x=>{if(x.isIntersecting)x.target.classList.add('visible');});},{threshold:0.1});
document.querySelectorAll('.fade-in').forEach(el=>obs.observe(el));

/* ═══════════════════════════════════════════
   AUTH
═══════════════════════════════════════════ */
let _pendingAction = null;

function showAuthOverlay(pendingFn){
  _pendingAction = pendingFn || null;
  document.getElementById('auth-err').textContent = '';
  document.getElementById('auth-overlay').classList.remove('hidden');
}

function hideAuthOverlay(){
  document.getElementById('auth-overlay').classList.add('hidden');
  _pendingAction = null;
}
window.hideAuthOverlay = hideAuthOverlay;

window.authTab = function(tab){
  document.getElementById('auth-login').style.display = tab==='login'?'':'none';
  document.getElementById('auth-reg').style.display   = tab==='reg'?'':'none';
  document.getElementById('at-login').classList.toggle('on', tab==='login');
  document.getElementById('at-reg').classList.toggle('on', tab==='reg');
  authMsg('');
};

/* komunikat w oknie logowania; ok = zielony (informacja), inaczej czerwony (błąd) */
function authMsg(text, ok){
  const el = document.getElementById('auth-err');
  if(!el) return;
  el.textContent = text || '';
  el.classList.toggle('ok', !!ok);
}

/* „Nie pamiętasz hasła?” — odnośnik pod przyciskiem logowania (wstawiany tu, oba index.html bez zmian).
   Link do ustawienia nowego hasła wysyła funkcja serwera sendPasswordReset (Resend, nasza treść);
   gdy serwer zawiedzie — zapasowo mail z szablonu Firebase. Odpowiedź zawsze ta sama (bez zdradzania, czy konto istnieje). */
function addForgotLink(){
  const btn = document.querySelector('#auth-login .auth-btn');
  if(!btn || document.getElementById('auth-forgot')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.id = 'auth-forgot'; b.className = 'auth-forgot';
  b.innerHTML = langSpans('Nie pamiętasz hasła?', 'Forgot your password?');
  b.onclick = () => window.forgotPassword();
  btn.insertAdjacentElement('afterend', b);
}
// okno logowania stoi w index.html za skryptem app.js — wstaw po wczytaniu całej strony
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addForgotLink); else addForgotLink();

/* Widoczność w rankingu (prośba autora 2026-11-01): pole ranking w users/{uid}. Ukryty użytkownik znika z rankingu,
   a reguły nie pozwalają innym czytać jego dokumentu (firestore.rules). Wybór przy rejestracji (pole wstawiane tu,
   oba index.html bez zmian), później w menu konta. Domyślnie widoczny — jak dotąd. */
let RANK_VISIBLE = true;
function addRankingChoice(){
  const btn = document.querySelector('#auth-reg .auth-btn');
  if(!btn || document.getElementById('re-rank')) return;
  const l = document.createElement('label');
  l.className = 'auth-rank';
  l.innerHTML = '<input type="checkbox" id="re-rank" checked> ' +
    langSpans('Pokazuj moje wejścia w publicznym rankingu (można to zmienić w menu konta)',
              'Show my progress in the public ranking (you can change it in the account menu)');
  btn.insertAdjacentElement('beforebegin', l);
  // zgoda na wiadomości informacyjne (P30): zaznaczona domyślnie (decyzja autora 2026-11-02)
  const n = document.createElement('label');
  n.className = 'auth-rank';
  n.innerHTML = '<input type="checkbox" id="re-news" checked> ' +
    langSpans('Chcę dostawać e-mailem wiadomości o zmianach w koronie i ciekawostki z badań (kilka razy w roku; można to zmienić w menu konta)',
              'Send me e-mails about changes in the crown and research news (a few times a year; you can change it in the account menu)');
  btn.insertAdjacentElement('beforebegin', n);
}
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addRankingChoice); else addRankingChoice();

/* Menu ☰ na wąskich ekranach (prośba autora 2026-11-03): poniżej 961 px .nav-links jest ukryte (nie mieści się
   w pasku), więc przycisk przed logo rozwija te same linki pod paskiem. Wstawiany tu — oba index.html bez zmian. */
function addNavBurger(){
  const nav = document.querySelector('nav'), links = nav && nav.querySelector('.nav-links');
  if(!links || document.getElementById('nav-burger')) return;
  const b = document.createElement('button');
  b.id = 'nav-burger'; b.type = 'button';
  b.setAttribute('aria-label', 'Menu'); b.setAttribute('aria-expanded', 'false');
  b.textContent = '☰';
  nav.insertBefore(b, nav.firstChild);
  const set = open => { nav.classList.toggle('menu-open', open); b.setAttribute('aria-expanded', String(open)); b.textContent = open ? '✕' : '☰'; };
  b.addEventListener('click', e => { e.stopPropagation(); set(!nav.classList.contains('menu-open')); });
  links.addEventListener('click', e => { if(e.target.closest('a')) set(false); });
  document.addEventListener('click', e => { if(nav.classList.contains('menu-open') && !nav.contains(e.target)) set(false); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape') set(false); });
}
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addNavBurger); else addNavBurger();

window.toggleRanking = async function(){
  const fb = window._fb, user = fb && fb.auth.currentUser;
  if(!user) return;
  const next = !RANK_VISIBLE;
  if(!confirm(next
    ? 'Pokazać Twoje wejścia (imię i liczbę szczytów) w publicznym rankingu?'
    : 'Ukryć Twoje wejścia w rankingu? Inni nie zobaczą Twojego imienia ani liczby szczytów. Możesz to zmienić w każdej chwili.')) return;
  try {
    await fb.setDoc(fb.doc(fb.db, 'users', user.uid), {ranking: next}, {merge: true});
    RANK_VISIBLE = next;
    renderUserBar(user);
    alert(next ? 'Jesteś widoczny w rankingu.' : 'Jesteś ukryty w rankingu.');
  } catch(e){ console.warn('Zmiana widoczności w rankingu nieudana', e); alert('Nie udało się zapisać ustawienia. Spróbuj ponownie.'); }
};
/* Wiadomości informacyjne (zmiany w koronie, ciekawostki): mailprefs/{uid}.news, domyślnie włączone.
   Rezygnacja także z linku w stopce maila (functions/news.js). Maili o koncie i zaproszeń to nie dotyczy. */
let NEWS_ON = true;
let NEWS_REG = null;   // wybór z formularza rejestracji, zanim zapis mailprefs dotrze do bazy
async function loadNewsPref(user){
  const fb = window._fb;
  try {
    const snap = await fb.getDoc(fb.doc(fb.db, 'mailprefs', user.uid));
    NEWS_ON = snap.exists() ? snap.data().news !== false : (NEWS_REG !== null ? NEWS_REG : true);
  } catch(e){ NEWS_ON = true; }
  renderUserBar(user);
}
window.toggleNews = async function(){
  const fb = window._fb, user = fb && fb.auth.currentUser;
  if(!user) return;
  const next = !NEWS_ON;
  if(!confirm(next
    ? 'Dostawać od nas e-mailem wiadomości o zmianach w koronie i ciekawostki z badań (kilka razy w roku)?'
    : 'Zrezygnować z wiadomości o zmianach w koronie i ciekawostek? Zaproszenia od innych uczestników i maile o koncie nadal będą przychodzić.')) return;
  try {
    await fb.setDoc(fb.doc(fb.db, 'mailprefs', user.uid), {news: next, updatedAt: fb.serverTimestamp(), via: 'menu'});
    NEWS_ON = next;
    renderUserBar(user);
    alert(next ? 'Będziesz dostawać wiadomości.' : 'Nie będziesz dostawać wiadomości.');
  } catch(e){ console.warn('Zmiana ustawienia wiadomości nieudana', e); alert('Nie udało się zapisać ustawienia. Spróbuj ponownie.'); }
};
window.forgotPassword = async function(){
  const email = (document.getElementById('li-email').value || '').trim();
  const en = document.getElementById('btn-en') && document.getElementById('btn-en').classList.contains('active');
  if(!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)){
    authMsg(en ? 'Enter your account e-mail above, then click “Forgot your password?”.' : 'Wpisz powyżej adres e-mail konta, a potem kliknij „Nie pamiętasz hasła?”.');
    document.getElementById('li-email').focus();
    return;
  }
  const b = document.getElementById('auth-forgot');
  if(b) b.disabled = true;
  const done = () => authMsg(en
    ? 'If an account with ' + email + ' exists, we have sent a link to set a new password. Check your inbox (and spam).'
    : 'Jeśli konto z adresem ' + email + ' istnieje, wysłaliśmy na nie link do ustawienia nowego hasła. Sprawdź pocztę (także spam).', true);
  const back = location.origin + location.pathname;
  try {
    const fn = await window._fb.callable('sendPasswordReset');
    await fn({email, url: back});
    done();
  } catch(e){
    const code = e && e.code || '';
    if(code==='functions/resource-exhausted' || code==='functions/invalid-argument'){ authMsg(e.message); }
    else {
      // zapasowo: mail z szablonu Firebase; błąd „brak konta” przemilczamy (ta sama odpowiedź)
      try { await window._fb.sendPasswordResetEmail(window._fb.auth, email, {url: back}); done(); }
      catch(e2){ if(e2 && e2.code==='auth/user-not-found') done(); else authMsg(en ? 'Could not send the link. Try again later.' : 'Nie udało się wysłać linku. Spróbuj ponownie później.'); }
    }
  } finally { if(b) b.disabled = false; }
};

window.doLogin = async function(){
  const email = document.getElementById('li-email').value.trim();
  const pass  = document.getElementById('li-pass').value;
  const err   = document.getElementById('auth-err');
  const btn   = document.querySelector('#auth-login .auth-btn');
  authMsg('');
  btn.disabled = true;
  try {
    const {auth, signInWithEmailAndPassword} = window._fb;
    await signInWithEmailAndPassword(auth, email, pass);
  } catch(e) {
    err.textContent = friendlyError(e.code);
    btn.disabled = false;
  }
};

window.doRegister = async function(){
  const name  = document.getElementById('re-name').value.trim();
  const email = document.getElementById('re-email').value.trim();
  const pass  = document.getElementById('re-pass').value;
  const err   = document.getElementById('auth-err');
  const btn   = document.querySelector('#auth-reg .auth-btn');
  authMsg('');
  btn.disabled = true;
  try {
    const {auth, createUserWithEmailAndPassword, updateProfile} = window._fb;
    const rk = document.getElementById('re-rank');
    RANK_VISIBLE = !rk || rk.checked;
    const nw = document.getElementById('re-news');
    NEWS_REG = !!(nw && nw.checked);
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    if(name) await updateProfile(cred.user, {displayName: name});
    // wybór z formularza od razu w dokumencie (ranking czyta tylko dokumenty z ranking == true)
    window._fb.setDoc(window._fb.doc(window._fb.db, 'users', cred.user.uid), {ranking: RANK_VISIBLE, displayName: publicName(cred.user)}, {merge: true})
      .catch(e=>console.warn('Zapis ustawienia rankingu nieudany', e));
    window._fb.setDoc(window._fb.doc(window._fb.db, 'mailprefs', cred.user.uid), {news: NEWS_REG, updatedAt: window._fb.serverTimestamp(), via: 'rejestracja'})
      .catch(e=>console.warn('Zapis zgody na wiadomości nieudany', e));
    sendVerification(cred.user).catch(e=>console.warn('Mail potwierdzający nie wysłany', e));
    if(name) renderUserBar(cred.user); // onAuthStateChanged zadziałał przed updateProfile
  } catch(e) {
    err.textContent = friendlyError(e.code);
    btn.disabled = false;
  }
};

function friendlyError(code){
  const map = {
    'auth/invalid-email':          'Niepoprawny adres email.',
    'auth/user-not-found':         'Nie znaleziono konta z tym adresem.',
    'auth/wrong-password':         'Błędne hasło.',
    'auth/email-already-in-use':   'Ten adres jest już zajęty.',
    'auth/weak-password':          'Hasło musi mieć minimum 6 znaków.',
    'auth/invalid-credential':     'Niepoprawny email lub hasło.',
    'auth/too-many-requests':      'Zbyt wiele prób. Spróbuj za chwilę.',
  };
  return map[code] || 'Wystąpił błąd. Spróbuj ponownie.';
}

/* Potwierdzenie adresu e-mail (warunek przyjmowania udostępnionych zdobyć).
   Link z maila wraca na tę samą stronę; gdy domena nie jest na liście Firebase, mail idzie bez linku powrotu. */
function sendVerification(user){
  const {callable} = window._fb;
  // po wdrożeniu funkcji serwera: własny mail przez Resend (functions/index.js sendVerificationEmail);
  // gdy serwer lub Resend zawiedzie (poza limitem częstotliwości) — zapasowo mail z szablonu Firebase
  if(window.Diary && Diary.serverOn && Diary.serverOn() && callable){
    return callable('sendVerificationEmail').then(fn => fn({url: location.origin + location.pathname}))
      .then(r => r && r.data && r.data.already ? 'already' : 'server')
      .catch(e=>{
        if(e && e.code==='functions/resource-exhausted') throw e;
        console.warn('Mail potwierdzający przez serwer nieudany, zapasowo Firebase', e);
        return firebaseVerification(user);
      });
  }
  return firebaseVerification(user);
}
function firebaseVerification(user){
  const {sendEmailVerification} = window._fb;
  return sendEmailVerification(user, {url: location.origin + location.pathname})
    .catch(e=>{
      if(e && (e.code==='auth/unauthorized-continue-uri' || e.code==='auth/invalid-continue-uri')) return sendEmailVerification(user);
      throw e;
    });
}
window.verifyEmail = async function(){
  const user = window._fb && window._fb.auth.currentUser;
  if(!user || user.emailVerified) return;
  try {
    const via = await sendVerification(user);
    const en = document.getElementById('btn-en') && document.getElementById('btn-en').classList.contains('active');
    if(via==='already'){
      // potwierdzony wcześniej (np. linkiem z maila w innej karcie): odśwież stan zamiast obiecywać nowy link
      await refreshVerified();
      alert(en ? 'Your e-mail address is already confirmed.' : 'Twój adres e-mail jest już potwierdzony.');
      return;
    }
    if(via==='server'){
      alert(en ? 'We have sent a confirmation link to ' + user.email + '. Click it, then come back to this page.'
               : 'Wysłaliśmy link potwierdzający na adres ' + user.email + '. Kliknij go, a potem wróć na tę stronę.');
      return;
    }
    // szablon Firebase (nieedytowalny) mówi o „nowym koncie”; uprzedzamy, że chodzi o obecne konto
    alert(en
      ? 'We have sent a confirmation link to ' + user.email + '. The email from ViaSudetica may mention a new account — it refers to your existing account; nothing in it changes. Click the link, then come back to this page.'
      : 'Wysłaliśmy link potwierdzający na adres ' + user.email + '. Mail od ViaSudetica może wspominać o nowym koncie — dotyczy Twojego obecnego konta, nic się w nim nie zmienia. Kliknij link, a potem wróć na tę stronę.');
  } catch(e) {
    alert(e && (e.code==='auth/too-many-requests' || e.code==='functions/resource-exhausted') ? 'Link był już wysłany przed chwilą. Sprawdź pocztę (także spam) lub spróbuj za kilka minut.' : 'Nie udało się wysłać linku. Spróbuj ponownie.');
  }
};
/* Po powrocie z poczty: odśwież stan konta, żeby zniknęła prośba o potwierdzenie */
/* Reguły Firestore i funkcje serwera czytają email_verified z tokenu, który przeglądarka trzyma
   do godziny — po potwierdzeniu adresu token trzeba wymusić od nowa, inaczej zaproszenia
   są niewidoczne, a „Przyjmij” kończy się „najpierw potwierdź adres”. reloadDiary: wczytaj
   zaproszenia ponownie, gdy adres właśnie został potwierdzony. */
async function refreshVerified(reloadDiary){
  const fb = window._fb, user = fb && fb.auth.currentUser;
  if(!user) return false;
  const was = user.emailVerified;
  if(!was){ try { await fb.reload(user); } catch(e){ return false; } }
  const u = fb.auth.currentUser;
  if(!u || !u.emailVerified) return false;
  try {
    const t = await u.getIdTokenResult();
    if(t.claims.email_verified !== true) await u.getIdToken(true);
  } catch(e){ return false; }
  if(!was){
    renderUserBar(u);
    if(reloadDiary !== false && window.Diary) Diary.load(u);
  }
  return true;
}
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='visible') refreshVerified(); });

window.doSignOut = async function(){
  const {auth, signOut} = window._fb;
  await signOut(auth);
};

function showFeedbackOverlay(){
  document.getElementById('fb-form-view').style.display = '';
  document.getElementById('fb-ok-view').style.display = 'none';
  document.getElementById('fb-message').value = '';
  document.getElementById('fb-email').value = '';
  document.getElementById('fb-err').textContent = '';
  document.getElementById('fb-submit-btn').disabled = false;
  document.getElementById('feedback-overlay').classList.remove('hidden');
}
window.showFeedbackOverlay = showFeedbackOverlay;

function hideFeedbackOverlay(){
  document.getElementById('feedback-overlay').classList.add('hidden');
}
window.hideFeedbackOverlay = hideFeedbackOverlay;

window.submitFeedback = async function(){
  const message = document.getElementById('fb-message').value.trim();
  const email   = document.getElementById('fb-email').value.trim();
  const err     = document.getElementById('fb-err');
  const btn     = document.getElementById('fb-submit-btn');
  err.textContent = '';
  if(!message){
    err.textContent = 'Wpisz treść wiadomości.';
    return;
  }
  btn.disabled = true;
  try {
    const fb = window._fb;
    const user = fb.auth.currentUser;
    const ref = fb.doc(fb.collection(fb.db, 'feedback'));
    await fb.setDoc(ref, {
      message,
      email: email || null,
      userId: user ? user.uid : null,
      displayName: user ? (user.displayName || user.email) : null,
      createdAt: fb.serverTimestamp()
    });
    document.getElementById('fb-form-view').style.display = 'none';
    document.getElementById('fb-ok-view').style.display = '';
  } catch(e){
    console.warn('Zapis zgłoszenia nieudany', e);
    err.textContent = 'Nie udało się wysłać. Spróbuj ponownie.';
    btn.disabled = false;
  }
};

const navBtnStyle = 'background:none;border:1px solid rgba(255,255,255,0.25);color:#E6EDF3;border-radius:6px;padding:0.3rem 0.75rem;cursor:pointer;font-size:0.82rem;display:flex;align-items:center;gap:0.4rem;transition:background 0.2s;font-family:inherit;white-space:nowrap';

/* Napis PL/EN z widocznością zgodną z bieżącym językiem (dla HTML wstawianego po setLang) */
function langSpans(pl, en){
  const b = document.getElementById('btn-en');
  const isEn = !!(b && b.classList.contains('active'));
  return `<span class="lang-pl"${isEn?' style="display:none"':''}>${pl}</span><span class="lang-en"${isEn?'':' style="display:none"'}>${en}</span>`;
}
/* Nazwa publiczna (ranking, dokument users/{uid} czytelny dla wszystkich): nigdy adres e-mail.
   Bez imienia albo z imieniem wyglądającym na adres — „Zdobywca” + 4 znaki uid. */
function publicName(user){
  const n = String(user && user.displayName || '').trim();
  if(n && n.indexOf('@')===-1) return n.slice(0, 80);
  return 'Zdobywca ' + String(user && user.uid || '').slice(0, 4);
}
function escHtml(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* Konto: jedno miejsce w górnym pasku. Niezalogowany: „Zaloguj się”.
   Zalogowany: menu z imieniem (Moje wejścia, Ranking, Resetuj postęp, Wyloguj).
   Ranking tylko tam, gdzie strona ma #ranking-overlay (viasudetica.eu; wielkakoronasudetow.pl go nie ma). */
function renderUserBar(user){
  const navBar = document.getElementById('user-bar-nav');
  if(!navBar) return;
  if(user){
    const name = escHtml(user.displayName || user.email);
    const inv = window.Diary && Diary.inviteCount ? Diary.inviteCount() : 0; // zaproszenia do potwierdzenia
    navBar.innerHTML = `<div class="acct">
      <button style="${navBtnStyle}" class="acct-btn" onclick="toggleAcctMenu(event)" aria-haspopup="true" aria-expanded="false"><span class="acct-name">${name}</span>${inv ? '<span class="acct-dot" aria-label="nowe zaproszenia"></span>' : ''} ▾</button>
      <div class="acct-menu" hidden>
        ${user.emailVerified ? '' : `<button class="acct-verify" onclick="closeAcctMenu();verifyEmail()">✉ ${langSpans('Potwierdź adres e-mail','Confirm e-mail address')}</button>`}
        <button onclick="closeAcctMenu();window.Diary&&Diary.openList()">📖 ${langSpans('Moje wejścia','My climbs')}${inv ? ' <b class="acct-badge">'+inv+'</b>' : ''}</button>
        ${document.getElementById('ranking-overlay') ? `<button onclick="closeAcctMenu();openRanking()">🏆 Ranking</button>` : ''}
        ${document.getElementById('ranking-overlay') ? `<button onclick="closeAcctMenu();window.Awards&&Awards.openList()">🎖 ${langSpans('Krąg Sudetczyków','Sudetes Circle')}</button>` : ''}
        <button onclick="closeAcctMenu();toggleRanking()" title="${RANK_VISIBLE ? 'Kliknij, aby ukryć się w rankingu' : 'Kliknij, aby pokazać się w rankingu'}">${RANK_VISIBLE ? '👁 '+langSpans('Ranking: widoczny','Ranking: visible') : '🙈 '+langSpans('Ranking: ukryty','Ranking: hidden')}</button>
        <button onclick="closeAcctMenu();toggleNews()" title="Wiadomości e-mail o zmianach w koronie i ciekawostki">${NEWS_ON ? '✉ '+langSpans('Wiadomości: włączone','News e-mails: on') : '🔕 '+langSpans('Wiadomości: wyłączone','News e-mails: off')}</button>
        <button class="acct-reset" onclick="closeAcctMenu();resetAll()">↺ ${langSpans('Resetuj postęp','Reset progress')}</button>
        <button onclick="closeAcctMenu();doSignOut()">${langSpans('Wyloguj','Log out')}</button>
      </div></div>`;
  } else {
    navBar.innerHTML = `<button style="${navBtnStyle}" onclick="showAuthOverlay()">${langSpans('Zaloguj się','Log in')}</button>`;
  }
}
window.toggleAcctMenu = function(e){
  e.stopPropagation();
  const m = document.querySelector('#user-bar-nav .acct-menu');
  if(!m) return;
  m.hidden = !m.hidden;
  document.querySelector('#user-bar-nav .acct-btn').setAttribute('aria-expanded', !m.hidden);
};
window.closeAcctMenu = function(){
  const m = document.querySelector('#user-bar-nav .acct-menu');
  if(m && !m.hidden){ m.hidden = true; document.querySelector('#user-bar-nav .acct-btn').setAttribute('aria-expanded','false'); }
};
document.addEventListener('click', e=>{ if(!e.target.closest('#user-bar-nav .acct')) window.closeAcctMenu(); });
document.addEventListener('keydown', e=>{ if(e.key==='Escape') window.closeAcctMenu(); });

async function saveUserState(){
  const fb = window._fb;
  if(!fb) return;
  const user = fb.auth.currentUser;
  if(!user) return;
  try {
    await fb.setDoc(fb.doc(fb.db, 'users', user.uid), {
      ks: STATE.ks,
      wks: STATE.wks,
      dks: STATE.dks,
      kps: STATE.kps || [],           // Korona Pogórzy: zapisywana u wszystkich (także przed premierą)
      unlocked_wks: STATE.unlocked_wks,
      unlocked_dks: STATE.unlocked_dks,
      done_ks: !!STATE.done_ks, done_wks: !!STATE.done_wks, done_dks: !!STATE.done_dks,   // okna ukończenia już pokazane (P43)
      schemaV2: STATE.schemaV2 || false,
      schemaV3: STATE.schemaV3 || false,
      schemaV4: STATE.schemaV4 || false,
      schemaV5: STATE.schemaV5 || false,
      schemaV6: STATE.schemaV6 || false,
      schemaV7: STATE.schemaV7 || false,
      schemaV8: STATE.schemaV8 || false,
      schemaV9: STATE.schemaV9 || false,
      schemaV10: STATE.schemaV10 || false,
      schemaV11: STATE.schemaV11 || false,
      schemaV12: STATE.schemaV12 || false,
      schemaV13: STATE.schemaV13 || false,
      schemaV14: STATE.schemaV14 || false,
      schemaV15: STATE.schemaV15 || false,
      schemaV16: STATE.schemaV16 || false,
      updatedAt: fb.serverTimestamp(),
      ranking: RANK_VISIBLE,          // widoczność w rankingu (reguły: inni czytają tylko ranking == true)
      displayName: publicName(user)   // dokument publiczny (ranking): bez adresu e-mail
    }, {merge: true});
  } catch(e){ console.warn('Zapis do Firebase nieudany', e); }
}

async function loadUserState(user){
  const fb = window._fb;
  if(!fb) return;
  try {
    const snap = await fb.getDoc(fb.doc(fb.db, 'users', user.uid));
    if(snap.exists()){
      const d = snap.data();
      RANK_VISIBLE = d.ranking !== false;
      renderUserBar(user);
      STATE.ks  = d.ks  || [];
      STATE.wks = d.wks || [];
      STATE.dks = d.dks || [];
      STATE.kps = d.kps || [];
      STATE.unlocked_wks = d.unlocked_wks || false;
      STATE.unlocked_dks = d.unlocked_dks || false;
      STATE.done_ks = !!d.done_ks; STATE.done_wks = !!d.done_wks; STATE.done_dks = !!d.done_dks;
      STATE.diaryWanted = d.diaryWanted || {};
      STATE.schemaV2 = d.schemaV2 || false;
      STATE.schemaV3 = d.schemaV3 || false;
      STATE.schemaV4 = d.schemaV4 || false;
      STATE.schemaV5 = d.schemaV5 || false;
      STATE.schemaV6 = d.schemaV6 || false;
      STATE.schemaV7 = d.schemaV7 || false;
      STATE.schemaV8 = d.schemaV8 || false;
      STATE.schemaV9 = d.schemaV9 || false;
      STATE.schemaV10 = d.schemaV10 || false;
      STATE.schemaV11 = d.schemaV11 || false;
      STATE.schemaV12 = d.schemaV12 || false;
      STATE.schemaV13 = d.schemaV13 || false;
      STATE.schemaV14 = d.schemaV14 || false;
      STATE.schemaV15 = d.schemaV15 || false;
      STATE.schemaV16 = d.schemaV16 || false;
      const wasAlreadyMigrated = STATE.schemaV2 && STATE.schemaV3 && STATE.schemaV4 && STATE.schemaV5 && STATE.schemaV6 && STATE.schemaV7 && STATE.schemaV8 && STATE.schemaV9 && STATE.schemaV10 && STATE.schemaV11 && STATE.schemaV12 && STATE.schemaV13 && STATE.schemaV14 && STATE.schemaV15 && STATE.schemaV16;
      STATE = migrateAll(STATE);
      saveState(STATE);
      if(!wasAlreadyMigrated) saveUserState(); // odeślij skorygowane dane z powrotem do chmury
      placeMarkers();
      updateUI();
    }
  } catch(e){ console.warn('Odczyt z Firebase nieudany', e); }
}

/* ═══════════════════════════════════════════
   RANKING
═══════════════════════════════════════════ */
let _rankTab = 'all';

window.openRanking = async function(){
  document.getElementById('ranking-overlay').classList.remove('hidden');
  await loadRanking();
};

window.closeRanking = function(){
  document.getElementById('ranking-overlay').classList.add('hidden');
};

window.rankTab = function(tab){
  _rankTab = tab;
  document.getElementById('rt-all').classList.toggle('on', tab==='all');
  document.getElementById('rt-wk').classList.toggle('on',  tab==='wk');
  document.getElementById('rt-dk').classList.toggle('on',  tab==='dk');
  document.getElementById('rt-dk').classList.toggle('dk',  tab==='dk');
  loadRanking();
};

/* P46: konto, które nie otwierało strony od zmiany list, ma w bazie numery w starym schemacie.
   Ranking liczy na kopii po tej samej migracji co strona (migrations.js); dokument w bazie bez zmian. */
function rankView(u){
  const c = {ks:(u.ks||[]).slice(), wks:(u.wks||[]).slice(), dks:(u.dks||[]).slice(), kps:(u.kps||[]).slice()};
  Object.keys(u).forEach(k=>{ if(/^schemaV\d+$/.test(k) && u[k]===true) c[k] = true; });
  try { migrateAll(c); } catch(e){ return u; }
  return Object.assign({}, u, {ks:c.ks, wks:c.wks, dks:c.dks, kps:c.kps});
}

async function loadRanking(){
  const fb = window._fb;
  const el = document.getElementById('rank-content');
  el.innerHTML = '<div class="rank-loading">Ładowanie...</div>';
  try {
    // tylko widoczni w rankingu (reguły nie pozwalają czytać pozostałych dokumentów)
    const snap = await fb.getDocs(fb.query(fb.collection(fb.db,'users'), fb.where('ranking','==',true)));
    let rows = [];
    snap.forEach(d=>{
      const u = rankView(d.data());
      if(_rankTab==='wk'  && (u.wks||[]).length<15) return;
      if(_rankTab==='dk'  && (u.dks||[]).length<DKS.length) return;
      rows.push(u);
    });
    rows.sort((a,b)=>{
      const aks=(a.ks||[]).length,   bks=(b.ks||[]).length;
      const awks=(a.wks||[]).length, bwks=(b.wks||[]).length;
      const adks=(a.dks||[]).length, bdks=(b.dks||[]).length;
      return (bdks-adks)||(bwks-awks)||(bks-aks);
    });
    if(!rows.length){ el.innerHTML='<div class="rank-empty">Brak wyników w tej kategorii.</div>'; return; }
    const medals=['🥇','🥈','🥉'];
    el.innerHTML=`<table class="rank-table"><thead><tr>
      <th>#</th><th>Zdobywca</th><th>Korona</th><th>Wielka</th><th>Diamentowa</th>
    </tr></thead><tbody>${rows.map((u,i)=>`<tr>
      <td class="rank-medal">${medals[i]||i+1}</td>
      <td><div class="rank-name">${escHtml(u.displayName && String(u.displayName).indexOf('@')===-1 ? u.displayName : 'Anonimowy')}</div></td>
      <td>${(u.ks||[]).length}/8 ${(u.ks||[]).length===8?'<span class="rank-crown wk">🏆</span>':''}</td>
      <td>${(u.wks||[]).length}/15 ${tierCompleteOf(u,'wks')?'<span class="rank-crown wk">👑</span>':''}</td>
      <td>${(u.dks||[]).length}/${DKS.length} ${tierCompleteOf(u,'dks')?'<span class="rank-crown dk">💎</span>':''}</td>
    </tr>`).join('')}</tbody></table>`;
  } catch(e){ el.innerHTML='<div class="rank-empty">Błąd ładowania rankingu.</div>'; }
}

/* ═══════════════════════════════════════════
   FIREBASE AUTH LISTENER
═══════════════════════════════════════════ */
renderUserBar(null); // pokaż przycisk od razu, nie czekając na (wolne lub zablokowane) połączenie z Firebase
(function waitForFb(){
  if(!window._fb){ setTimeout(waitForFb, 100); return; }
  let _wasSignedIn = false;
  window._fb.onAuthStateChanged(window._fb.auth, async function(user){
    if(user){
      hideAuthOverlay();
      renderUserBar(user);
      // potwierdzenie mogło nastąpić na innym urządzeniu; świeży token przed odczytem zaproszeń
      await refreshVerified(false);
      await loadUserState(user);
      applyKpsUi(); placeMarkers();
      loadNewsPref(user);
      if(window.Diary) Diary.load(user);
      if(_pendingAction){ _pendingAction(); _pendingAction = null; }
    } else {
      RANK_VISIBLE = true;
      NEWS_ON = true;
      NEWS_REG = null;
      renderUserBar(null);
      if(window.Diary) Diary.clear();
      // po wylogowaniu nie pokazywać postępu poprzedniego użytkownika (i nie przenosić go na kolejne konto);
      // tylko przy przejściu zalogowany → wylogowany, żeby nie kasować starego postępu lokalnego przy wejściu na stronę
      if(_wasSignedIn) clearProgress();
      applyKpsUi(); placeMarkers();
    }
    _wasSignedIn = !!user;
  });
})();

