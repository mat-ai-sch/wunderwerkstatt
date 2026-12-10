import { catalog as products, sheets, routeItems } from './catalog.js?v=20261126-pdf';
import { createJourneyScroll } from './journey-scroll.js';
import { timeline, route, replayAt, stopAt, overviewAt, endAt, clamp, normalizeCart } from './journey.js?v=smartphone-scroll-20261122';
import { contactConfig } from './config.js?v=etsy-profil-20261127';
import { mountPdfViewer } from './pdf-viewer.js?v=pdf-safari-20261123';
import { mountSiteSearch } from './site-search.js?v=20261126-v2';
import { responsiveProductImages } from './product-image-map-progressive.js?v=20261127-1';
const $=s=>document.querySelector(s);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Normalize a diameter sign only before a measurement; ordinary letters remain unchanged.
const productText=value=>esc(value).replace(/[⌀Øø](?=\s*\d)/g,'<span class="diameter-mark">Ø</span>');
const cartSVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.2 11h11l2-8H6"/><circle cx="8" cy="19" r="1"/><circle cx="18" cy="19" r="1"/></svg>';
const money=value=>Number.isFinite(value)?new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(value):'Preis folgt';
const responsiveImage=(source,full=false)=>{
  if(!source)return source;
  const key=source.replace(/^\.\//,'').split(/[?#]/,1)[0],mapped=responsiveProductImages[key];
  return mapped ? (full || innerWidth>900 ? mapped.full : mapped.mobile) : source;
};
const modal=$('#modal'),content=$('#dialog-content');
const stationTotal=route.length+4;
const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
let reduced=motionQuery.matches||new URLSearchParams(location.search).has('reduced');
let ready=false,unit=innerHeight*.8,position=0,currentState=timeline(0),lastAnnouncement='',returnFocus=null;
let scrollDriver;
let frameNeeded = true;
let appliedMotion;
let pendingDestination=null;
let modalViews=[],replayingModal=false;
let disposePdfViewer;
let cart={},feedbackDraft={kind:'Kontaktanfrage',name:'',email:'',message:''},toastTimer;
function saveCart(){try{localStorage.setItem('wunderwerkstatt.cart.v2',JSON.stringify(cart));}catch{}updateCartCount();}
function updateCartCount(){const count=Object.values(cart).reduce((a,b)=>a+b,0);const badge=$('#cart-count'),button=$('#cart');if(badge){badge.textContent=count;badge.hidden=count===0;}button?.setAttribute('aria-label',`Warenkorb, ${count} Artikel`);}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2500);}
function layout(){
  const old=unit;unit=Math.max(360,($('#scene').clientHeight+$('#header').clientHeight)*.8);
  $('#journey').style.height=(endAt*unit+$('#scene').getBoundingClientRect().height)+'px';
  // Match the poster's object-fit:contain rectangle exactly, so the temporary
  // independently positioned scenery never changes the cabinet image itself.
  const stage=$('#stage'), winterArt=$('#startup-winter-art');
  if(stage && winterArt){
    const portrait=innerWidth<=900&&innerHeight>innerWidth;
    const aspect=portrait?390/380:1280/484;
    const width=Math.min(stage.clientWidth,stage.clientHeight*aspect);
    winterArt.style.width=`${width}px`;winterArt.style.height=`${width/aspect}px`;
  }
  scrollDriver?.resize(old === unit ? undefined : position);
}
function goTo(p,immediate=false){
  if(modal.open){pendingDestination={p,immediate};closeModal();return;}
  scrollDriver.scrollTo(clamp(p,0,endAt), immediate);
}
function home(){goTo(0,true);}
function next(){
  if(currentState.phase==='end'){goTo(replayAt);return;}
  const stops=[1.25,3.5,...route.map((_,i)=>stopAt(i)+.15),overviewAt+.2,endAt];
  goTo(stops.find(p=>p>position+.3)??endAt);
}
function clearPdfViewer(){
  disposePdfViewer?.();
  disposePdfViewer=undefined;
}
function openModal(html,kind='text',initialFocus,view){
  const first=!modal.open;
  if(first){modalViews=[];returnFocus=document.activeElement;}
  if(view){
    if(replayingModal||modalViews.at(-1)?.key===view.key)modalViews[modalViews.length-1]=view;
    else modalViews.push(view);
  }
  clearPdfViewer();
  content.innerHTML=html;content.scrollTop=0;modal.dataset.kind=kind;
  const canGoBack=modalViews.length>1;
  $('#dialog-back').hidden=!canGoBack;modal.dataset.back=String(canGoBack);
  if(first)modal.showModal();
  (initialFocus?content.querySelector(initialFocus):$('#close-dialog'))?.focus({preventScroll:true});
}
function rememberFeedback(){
  const form=$('#feedback-form');if(!form)return;
  for(const key of Object.keys(feedbackDraft))feedbackDraft[key]=form.elements[key]?.value||'';
}
function closeModal(){if(!modal.open)return;rememberFeedback();modal.close();}
$('#dialog-back').onclick=()=>{
  if(modalViews.length<2)return;
  rememberFeedback();modalViews.pop();
  replayingModal=true;
  try{modalViews.at(-1).render();}finally{replayingModal=false;}
};
modal.addEventListener('close',()=>{
  clearPdfViewer();
  modalViews=[];$('#dialog-back').hidden=true;modal.dataset.back='false';
  scheduleFrame();
  if(returnFocus?.isConnected&&!returnFocus.hidden)returnFocus.focus({preventScroll:true});
  else $('#scroll-next').focus({preventScroll:true});
  if(pendingDestination!==null){const target=pendingDestination;pendingDestination=null;requestAnimationFrame(()=>goTo(target.p,target.immediate));}
});
modal.addEventListener('cancel',event=>{event.preventDefault();closeModal();});
// Search inputs otherwise consume the first Escape to clear their value.
modal.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeModal();}
},true);
let backdropDown=false;
modal.addEventListener('pointerdown',e=>{const r=modal.getBoundingClientRect();backdropDown=e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;});
modal.addEventListener('click',e=>{if(backdropDown&&e.target===modal)closeModal();backdropDown=false;});
$('#close-dialog').onclick=closeModal;
function quantityMarkup(id,value=1){return `<div class="quantity"><button type="button" data-minus aria-label="Stückzahl verringern">−</button><input id="${id}" type="number" min="1" max="99" step="1" inputmode="numeric" value="${value}" aria-label="Stückzahl"><button type="button" data-plus aria-label="Stückzahl erhöhen">+</button></div>`;}
function connectQuantity(root,onChange){const input=root.querySelector('input');function set(value){input.value=clamp(Math.floor(Number(value)||1),1,99);root.querySelector('[data-minus]').disabled=+input.value<=1;root.querySelector('[data-plus]').disabled=+input.value>=99;onChange?.(+input.value);}
  root.querySelector('[data-minus]').onclick=()=>set(+input.value-1);root.querySelector('[data-plus]').onclick=()=>set(+input.value+1);input.onchange=()=>set(input.value);set(input.value);
}
function choose(id, placement){
  const target = routeItems[id] || id;
  if(target==='feedback'){showFeedback();return;}
  const sheet = sheets.find(item=>item.id===target);
  if(sheet){showSheet(sheet);return;}
  showProduct(products.find(p=>p.id===target), placement);
}
function showSheet(sheet){
  rememberFeedback();
  const links = sheet.links.map(link=>`<li><a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)} <span aria-hidden="true">↗</span></a></li>`).join('');
  openModal(`<div class="product-layout sheet-layout"><div class="sheet-media" id="sheet-viewer"></div><article class="product-copy"><p class="eyebrow">INFOBLATT</p><h2 id="dialog-title">${esc(sheet.name)}</h2><p>Scanne den QR-Code auf dem Infoblatt oder öffne den passenden Link direkt.</p><ul class="sheet-links">${links}</ul></article></div>`,'sheet',null,{key:'sheet:'+sheet.id,render:()=>showSheet(sheet)});
  disposePdfViewer = mountPdfViewer($('#sheet-viewer'), sheet.pdf);
}
function showProduct(p,placement){if(!p)return;rememberFeedback();
  const visual = placement || p;
  const images = p.detailImages?.length ? p.detailImages : [visual.detailImage || visual.image || p.detailImage || p.image];
  const imageNotice = visual.imageNotice || p.imageNotice;
  const imageLabel = imageNotice || ([visual.imageLabel, p.imageLabel].find(label => label && label !== 'Produktfoto') || '');
  const detail = p.detail ? `<p>${productText(p.detail)}</p>` : '';
  const photoLabel = index => images.length === 1 ? p.name : `${p.name}, Bild ${index+1} von ${images.length}`;
  const photo = `<span class="media-note${imageNotice ? ' media-note--notice' : ''}">${esc(imageLabel)}</span><img id="detail-image" alt="${esc(photoLabel(0))}"><button class="zoom-image" id="zoom-image" type="button" aria-pressed="false">Bild vergrößern +</button>`;
  const gallery = images.length > 1 ? `<div class="product-gallery" role="group" aria-label="Produktbilder">${images.map((src,index)=>
    `<button type="button" data-gallery-index="${index}" aria-label="Bild ${index+1} von ${images.length} anzeigen" aria-pressed="${index===0}"><img src="${esc(p.galleryThumbnails?.[index] || responsiveImage(src))}" alt="" width="48" height="48" loading="lazy" decoding="async"></button>`).join('')}</div>` : '';
  const shopUrl = p.etsyUrl;
  const shopIcon = '<img src="./assets/etsy-shop-interface.webp" alt="Etsy-Shop" width="1906" height="825">';
  const shopAction = shopUrl
    ? `<a class="etsy-product-action" href="${esc(shopUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.name)} auf Etsy ansehen (neuer Tab)">${shopIcon}</a>`
    : `<span class="etsy-product-action" aria-hidden="true">${shopIcon}</span>`;
  const shopText = shopUrl
    ? `<a class="etsy-product-text-link" href="${esc(shopUrl)}" target="_blank" rel="noopener noreferrer">Etsy-Shop</a>`
    : `<span class="etsy-product-text-link">Etsy-Shop</span>`;
  const dimensions = p.dimensions ? `<span class="product-dimensions">${productText(p.dimensions)}</span>` : '';
  const description = p.dimensions ? p.description : (visual.description || p.description);
  openModal(`<div class="product-layout"><div class="product-media${gallery ? ' product-media--gallery' : ''}">${gallery ? `<div class="product-photo">${photo}</div>${gallery}` : photo}</div><article class="product-copy"><h2 id="dialog-title">${productText(p.name)}${dimensions}</h2><p class="lead">${productText(description)}</p>${detail}<strong class="price">${money(p.price)}</strong><p class="price-note">Endpreis, umsatzsteuerfrei nach § 19 UStG; bei Erwerb im Etsy-Shop zzgl. Versandkosten</p><div class="etsy-product"><p><strong>Interessiert?</strong><br>Besuche unseren ${shopText}</p>${shopAction}</div></article></div>`,'product',null,{key:'product:'+p.id,render:()=>showProduct(p,placement)});
  const image=$('#detail-image'),zoom=$('#zoom-image'),note=content.querySelector('.media-note');
  const thumbnails=[...content.querySelectorAll('[data-gallery-index]')];
  let activePhoto=0;
  function loadPhoto(index,full){
    const original=images[index],optimized=responsiveImage(original,full);
    image.dataset.original=original;
    image.dataset.originalTried=optimized===original?'true':'false';
    zoom.disabled=true;
    image.src=optimized;
  }
  function setZoom(active){
    image.classList.toggle('zoomed',active);
    zoom.setAttribute('aria-pressed',active);
    zoom.textContent=active?'Bild verkleinern −':'Bild vergrößern +';
    loadPhoto(activePhoto,active);
  }
  function showPhoto(index){
    activePhoto=index;
    image.hidden=false;zoom.hidden=false;note.textContent=imageLabel;
    image.alt=photoLabel(index);
    setZoom(false);
    thumbnails.forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
  }
  const toggleZoom=()=>setZoom(!image.classList.contains('zoomed'));
  image.onclick=toggleZoom;zoom.onclick=toggleZoom;
  image.onload=()=>{zoom.disabled=false;};
  image.onerror=()=>{
    if(image.dataset.originalTried!=='true' && image.dataset.original){
      image.dataset.originalTried='true';image.src=image.dataset.original;return;
    }
    image.hidden=true;zoom.hidden=true;note.textContent='Produktbild nicht verfügbar';
  };
  thumbnails.forEach((button,index)=>{
    const thumb=button.querySelector('img');
    thumb?.addEventListener('error',()=>{
      if(thumb.dataset.originalTried==='true')return;
      thumb.dataset.originalTried='true';thumb.src=images[index];
    });
    button.onclick=()=>{if(button.getAttribute('aria-pressed')!=='true')showPhoto(index);};
    button.onkeydown=event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      const nextIndex=(index+(event.key==='ArrowLeft'?-1:1)+thumbnails.length)%thumbnails.length;
      showPhoto(nextIndex);
      thumbnails[nextIndex].focus();
    };
  });
  showPhoto(0);
}
function showCart(){rememberFeedback();
  const items=products.filter(p=>cart[p.id]);
  let rows=items.map(p=>`<div class="cart-row" data-cart-id="${p.id}"><img src="${p.image}" alt=""><div><h3>${productText(p.name)}</h3><p>${money(p.price)}</p>${quantityMarkup('qty-'+p.id,cart[p.id])}</div><button class="remove-item" data-remove="${p.id}" aria-label="${esc(p.name)} entfernen">Entfernen</button></div>`).join('');
  openModal(`<section class="text-dialog"><p class="eyebrow">DEINE AUSWAHL</p><h2 id="dialog-title">Im Warenkorb.</h2>${items.length?rows:'<div class="empty-cart"><p>Hier ist noch Platz für deine Lieblingsstücke.</p><button class="primary" id="continue-browse">Weiter entdecken</button></div>'}<div class="cart-summary" ${items.length?'':'hidden'}><span id="cart-total-quantity"></span><span>Preise noch offen</span></div><p class="notice">Das ist ein Vorschau-Warenkorb mit Demoartikeln. Eine Bestellung oder Bezahlung ist hier noch nicht möglich.</p></section>`,'cart',null,{key:'cart',render:showCart});
  const updateSummary=()=>{const el=$('#cart-total-quantity');if(el)el.textContent=Object.values(cart).reduce((a,b)=>a+b,0)+' Stück insgesamt';};
  content.querySelectorAll('[data-cart-id]').forEach(row=>connectQuantity(row.querySelector('.quantity'),q=>{cart[row.dataset.cartId]=q;saveCart();updateSummary();}));
  content.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{delete cart[button.dataset.remove];saveCart();showCart();});
  $('#continue-browse')?.addEventListener('click',closeModal);updateSummary();
}
function showCatalog(state={scrollTop:0, focusId:null}) {
  rememberFeedback();
  const rows = products.map(product => `
    <li>
      <button class="catalog-item" type="button" data-catalog-id="${esc(product.id)}">
        <img src="${esc(product.image)}" alt="" width="64" height="64" loading="lazy" decoding="async">
        <span>${productText(product.name)}${product.dimensions ? `<small class="catalog-dimensions">${productText(product.dimensions)}</small>` : ''}${product.imageNotice ? `<small class="catalog-image-notice">${esc(product.imageNotice)}</small>` : ''}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg>
      </button>
    </li>`).join('');
  openModal(`<section class="text-dialog catalog-dialog">
    <h2 id="dialog-title" tabindex="-1">Alle Produkte</h2>
    <ul class="catalog-list" role="list">${rows}</ul>
  </section>`, 'catalog', '#dialog-title', {key:'catalog', render:()=>showCatalog(state)});
  content.scrollTop = state.scrollTop;
  const list = content.querySelector('.catalog-list');
  if (state.focusId) list.querySelector(`[data-catalog-id="${CSS.escape(state.focusId)}"]`)?.focus({preventScroll:true});
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-catalog-id]');
    if (!button) return;
    state.scrollTop = content.scrollTop;
    state.focusId = button.dataset.catalogId;
    choose(state.focusId);
  });
}
function showSearch(query=''){rememberFeedback();
  let searchState;
  openModal(`<section class="text-dialog"><p class="eyebrow">WUNDERWERKSTATT</p><h2 id="dialog-title">Was suchst du?</h2><label class="search-label" for="search-input">Suchbegriff</label><input class="search-input" id="search-input" type="search" placeholder="Produkte, Kontakt oder Datenschutz" autocomplete="off"><p id="search-count" role="status" aria-live="polite"></p><div class="search-results" id="search-results"></div></section>`,'search','#search-input',{key:'search',render:()=>showSearch(searchState?.query ?? query)});
  searchState=mountSiteSearch({container:content,products,sheets,choose,goToIntro:()=>goTo(1.1),showContact:showFeedback,initialQuery:query});
}
function showFeedback(){
  if(modal.open){closeModal();setTimeout(()=>window.openWunderwerkstattContact(),0);return;}
  window.openWunderwerkstattContact();
}
function showMenu(){rememberFeedback();openModal('<section class="text-dialog"><img class="menu-brand" src="/branding/re-logo-interface.webp" alt="WUNDERWERKstatt" width="803" height="536"><h2 id="dialog-title">Wohin geht’s?</h2><nav class="menu-links"><button id="menu-home">Zum Anfang</button><button id="menu-overview">Offenen Schrank ansehen</button><button id="menu-products">Alle Produkte</button><button id="menu-feedback">Kontakt & Feedback</button><button id="menu-help">So funktioniert’s</button><a href="./impressum.html">Impressum</a><a href="./datenschutz.html">Datenschutz</a></nav></section>','text',null,{key:'menu',render:showMenu});$('#menu-home').onclick=home;$('#menu-overview').onclick=()=>goTo(overviewAt+.2);$('#menu-products').onclick=()=>showCatalog();$('#menu-feedback').onclick=showFeedback;$('#menu-help').onclick=showHelp;}
function showHelp(){openModal('<section class="text-dialog"><p class="eyebrow">IN DEINEM TEMPO</p><h2 id="dialog-title">Einfach weiter scrollen.</h2><p>Scrolle mit dem Mausrad, dem Trackpad oder wische auf dem Smartphone nach oben. Der Schrank öffnet sich und führt dich zu jedem Produkt.</p><p>Klicke auf ein Produkt oder seinen markierten Punkt, um es anzusehen. Schließt du das Fenster, geht es genau an derselben Stelle weiter. Beim Zurückscrollen führt dich die Kamera zurück.</p><p>Über „Alle Produkte“ kannst du jederzeit direkt auswählen. Mit Tab erreichst du die Bedienelemente, mit Enter öffnest du sie. Escape schließt ein Fenster. Die Pfeiltasten und Bild auf / Bild ab scrollen durch den Rundgang.</p><p>Die gezeigten Artikel sind eine Auswahl. Aktuelle Produkte und Verfügbarkeiten findest du im Etsy-Shop.</p></section>','text',null,{key:'help',render:showHelp});}
$('#home').onclick=home;$('.brand').onclick=e=>{e.preventDefault();home();};$('#search').onclick=()=>showSearch();$('#menu').onclick=showMenu;$('#contact').onclick=showFeedback;$('#scroll-next').onclick=next;$('#active-product').onclick=()=>choose(currentState.focused);
$('#etsy-shop').href=contactConfig.etsyShopUrl;
const captionShop=$('#caption-shop');
const captionShopIcon='<img src="./assets/etsy-shop-interface.webp" width="1906" height="825" alt="">';
captionShop.innerHTML=`<div class="caption-shop-content"><p><span class="caption-shop-full">Aktuelle Produkte und Verfügbarkeiten in unserem <a class="caption-shop-text" target="_blank" rel="noopener noreferrer">Etsy-Shop</a>.</span><span class="caption-shop-short">Aktuelles &amp; Verfügbarkeit im <a class="caption-shop-text" target="_blank" rel="noopener noreferrer">Etsy-Shop</a>.</span></p><a class="caption-shop-icon" target="_blank" rel="noopener noreferrer" aria-label="Etsy-Shop öffnen (öffnet einen neuen Tab)">${captionShopIcon}</a></div>`;
captionShop.querySelectorAll('a').forEach(link=>{link.href=contactConfig.etsyShopUrl;});
$('#start-caption-shop').append(...[...captionShop.childNodes].map(node=>node.cloneNode(true)));
$('#browse').onclick=event=>{event.currentTarget.focus({preventScroll:true});showCatalog();};
let scene;
const sectionLabels={start:'ANKOMMEN',intro:'WUNDERWERKSTATT',opening:'SCHRANK ÖFFNEN',overview:'UMSCHAUEN',products:'ENTDECKEN',closing:'BIS BALD',end:'BIS BALD'};
const sceneElement=$('#scene'),stageElement=$('#stage'),welcomeCopy=$('#intro');
let welcomeAmount=-1;
const winterWelcome=document.documentElement.dataset.winterStudy==='true';
if(winterWelcome){
  const alignWelcomeEdge=()=>{
    const stageBox=stageElement.getBoundingClientRect(),copyBox=welcomeCopy.getBoundingClientRect();
    if(!copyBox.height)return;
    const stacked=matchMedia('(max-width: 900px) and (orientation: portrait)').matches;
    const edge=stacked ? copyBox.top-stageBox.top : copyBox.left-stageBox.left;
    sceneElement.style.setProperty('--welcome-edge',`${Math.max(0,edge-6)}px`);
  };
  // Wrapping and local font metrics can change this edge after first paint.
  const observer=new ResizeObserver(alignWelcomeEdge);
  observer.observe(welcomeCopy);
  observer.observe(stageElement);
  addEventListener('resize',alignWelcomeEdge);
}
let lastPhase, lastFocus, lastStation;
function updateUI(state){
  if(lastPhase!==state.phase){
    $('#scene').dataset.phase=state.phase;
    $('#section-name').textContent=sectionLabels[state.phase];
    $('#scroll-label').textContent=state.phase==='end'?'Noch einmal umschauen':state.phase==='start'?'Nach unten scrollen':'Weiter scrollen';
    $('#scroll-next').setAttribute('aria-label',state.phase==='end'?'Noch einmal umschauen – zum geschlossenen Schrank':'Zum nächsten Abschnitt');
    $('#start-product-context').hidden=state.phase!=='start';
    lastPhase=state.phase;
  }
  if(state.intro!==welcomeAmount){
    welcomeAmount=state.intro;
    welcomeCopy.hidden=welcomeAmount<.01;
    welcomeCopy.style.opacity=welcomeAmount;
    if(winterWelcome){
      sceneElement.toggleAttribute('data-reading',!welcomeCopy.hidden);
      sceneElement.style.setProperty('--welcome-art-alpha',String(Math.max(0,1-welcomeAmount*3)));
    }
  }
  const heading=$('#scene-heading'),headingOpacity=1-clamp((state.p-3.25)/.45);
  heading.style.opacity=String(headingOpacity);heading.hidden=headingOpacity===0;
  $('.halo').style.opacity=state.phase==='products'?'0':String(1-state.slide*.75);
  const focused=state.phase==='products'?state.focused:null;
  if(lastFocus!==focused){
    const active=focused&&[...products,...sheets].find(p=>p.id===(routeItems[focused]||focused));
    const product=Boolean(focused&&products.some(p=>p.id===(routeItems[focused]||focused)));
    const caption=$('#product-caption');
    caption.hidden=!focused;
    caption.classList.toggle('has-product',product);
    $('#caption-notice').hidden=!product;
    captionShop.hidden=!product;
    if(focused){$('#product-name').innerHTML=productText(active?.name||'Feedback geben');$('#product-action').textContent=active?'Anklicken und entdecken':'Anklicken und Nachricht schreiben';}
    lastFocus=focused;
  }
  $('#progress-fill').style.transform=`scaleY(${state.p/endAt})`;
  const station=state.phase==='start'?1:state.phase==='intro'?2:state.phase==='opening'?3:state.phase==='products'?4+Math.max(0,state.index):state.p<4?3:stationTotal;
  if(lastStation!==station){$('#station-count').textContent=String(station).padStart(2,'0')+' / '+stationTotal;lastStation=station;}
  const announcement=focused?$('#product-name').textContent:sectionLabels[state.phase];
  if(announcement!==lastAnnouncement){$('#scene-announcement').textContent=announcement;lastAnnouncement=announcement;}
}
function scheduleFrame() {
  frameNeeded = true;
}
function drawFrame() {
  if (!frameNeeded || modal.open) return;
  frameNeeded = false;
  // Hold on the closed cabinet until the interior or its fallback is ready.
  const scenePosition = ready && scene.fullReady ? position : Math.min(position, replayAt);
  if (currentState.p !== scenePosition || appliedMotion !== reduced) {
    currentState = timeline(scenePosition, reduced);
    appliedMotion = reduced;
    updateUI(currentState);
  }
  const poster=$('#startup-image'),startupWinter=$('#startup-winter');
  if(ready){
    scene.frame(currentState);
    const fallbackImage=$('#fallback-image');
    // An early scroll to the greeting still shows the exterior. Keep the
    // cabinet, snow and light together until that frame has been rendered.
    const waitingForWinter = winterWelcome && !scene.fallback && currentState.openness===0 &&
      (!scene.winterAssetsSettled || !scene.environmentSettled);
    if(!poster.hidden && !waitingForWinter && (!scene.fallback || (fallbackImage.complete && fallbackImage.naturalWidth))) poster.hidden=true;
    if(startupWinter) startupWinter.hidden=poster.hidden;
  }
  if(!poster.hidden){
    const portrait=innerWidth<=900&&innerHeight>innerWidth;
    const compactPortrait=portrait&&innerHeight<=500;
    const nearSquarePortrait=portrait&&innerHeight/innerWidth<1.15;
    const portraitScale=compactPortrait?.50:nearSquarePortrait?.40:innerWidth<=360?.38:.34;
    const stage=$('#stage');
    if (winterWelcome && stage && window.winterPosterTransform) {
      poster.style.transform = window.winterPosterTransform(stage,currentState.slide);
    } else {
      poster.style.transform = portrait
        ? 'translate('+(-currentState.slide*6)+'%, '+(-currentState.slide*14)+'%) scale('+(1-currentState.slide*portraitScale)+')'
        : 'translateX('+(-currentState.slide*23.5)+'%)';
    }
    if(startupWinter)startupWinter.style.transform=poster.style.transform;
  }
  $('#loading').hidden=(ready && scene.fullReady) || position<=replayAt;
}

document.documentElement.dataset.reduced=reduced;
updateCartCount();
updateUI(currentState);
layout();
scrollDriver = createJourneyScroll({
  endAt,
  getUnit: () => unit,
  reduced,
  onPosition(value) {
    position = value;
    scheduleFrame();
  },
  draw: drawFrame,
});
addEventListener('resize', () => { layout(); scheduleFrame(); });
motionQuery.addEventListener('change', event => {
  reduced = event.matches || new URLSearchParams(location.search).has('reduced');
  document.documentElement.dataset.reduced = reduced;
  scrollDriver.setReduced(reduced);
  scene?.invalidate();
});
function openLinkedView() {
  const view = location.hash;
  if (view !== '#suche') return;
  history.replaceState(history.state, '', location.pathname + location.search);
  $('#search').focus({preventScroll:true});
  showSearch();
}
window.addEventListener('hashchange', openLinkedView);
openLinkedView();
scheduleFrame();
// Let the browser paint the self-contained first view before creating a WebGL context.
requestAnimationFrame(() => requestAnimationFrame(async () => {
  try {
    const { CabinetScene } = await import('./scene-progressive.js?v=feste-kamera-20261209');
    scene = new CabinetScene(products, choose, scheduleFrame);
    await scene.load();
    ready = true;
  } catch (error) {
    console.warn('3D-Szene konnte nicht gestartet werden.', error);
    const notice = $('#loading');
    notice.textContent = '3D-Ansicht nicht verfügbar. Alle Produkte findest du im Katalog.';
  }
  scheduleFrame();
}));

// The parent scroll story opens the same native 3D scene, while the visitor
// may continue to use all original product controls inside this frame.
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== parent || event.data?.type !== 'ww-open-cabinet') return;
  if (Number.isFinite(event.data.position)) {
    // The parent owns scrolling. Drive the embedded scene directly instead of
    // scrolling a second document on every animation frame (notably on iOS).
    position = Math.max(2.4, Math.min(3.55, event.data.position));
    scheduleFrame();
  }
});
