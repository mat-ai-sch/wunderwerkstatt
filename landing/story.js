(() => {
  const steps = [...document.querySelectorAll('.journey-step')];
  const panels = [...document.querySelectorAll('.stage-panel')];
  const stage = document.querySelector('#stage');
  const scrollCue = document.querySelector('.story-scroll-cue');
  const labels = ['','Herzlich willkommen','Öffnungszeiten & Standort','Anfahrt nach Süchteln','Vom Parkplatz zu Fuß','Am Schranklädchen','Bezahlen vor Ort','Auch online entdecken'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const car = document.querySelector('#route-car');
  const walker = document.querySelector('#walker');
  const closed = document.querySelector('.cabinet-closed');
  let current = -1, pending = false, cabinetProgress = null, cabinetTime = 0;
  let cabinetOpening = 0, lastCabinetY = null, closing = null;
  const clamp = value => Math.max(0,Math.min(1,value));
  const smooth = value => { const t=clamp(value); return t*t*(3-2*t); };
  function place(el,path,progress) {
    if (!el || !path) return;
    const pos=path.getPointAtLength(path.getTotalLength()*clamp(progress));
    el.setAttribute('transform', `translate(${pos.x} ${pos.y})`);
  }
  function update() {
    pending = false;
    const center = innerHeight * .56;
    let best = 0, distance = Infinity;
    steps.forEach((s,i) => {const r=s.getBoundingClientRect();const d=r.top<=center&&r.bottom>center?0:Math.min(Math.abs(r.top-center),Math.abs(r.bottom-center));if(d<distance){distance=d;best=i;}});
    // If a fast forward scroll leaves an open cabinet, briefly keep the
    // scene on screen while the doors close. Preserve the requested destination.
    if (!closing && current===5 && best>5 && cabinetOpening>0.001 && !reduced.matches && lastCabinetY!==null) {
      closing={anchor:lastCabinetY, target:window.scrollY, start:performance.now(), opening:cabinetOpening};
    }
    if (closing) {
      if (window.scrollY < closing.anchor - 8) {
        // A deliberate reverse scroll takes control back immediately.
        closing=null;
      } else {
        if (window.scrollY > closing.anchor + 1) closing.target=Math.max(closing.target,window.scrollY);
        if (Math.abs(window.scrollY-closing.anchor)>1) window.scrollTo({top:closing.anchor,behavior:'instant'});
        const elapsed=performance.now()-closing.start;
        if (elapsed < 850) {
          best=5;
          queue();
        } else {
          const destination=closing.target;
          closing=null;
          cabinetOpening=0;
          document.dispatchEvent(new CustomEvent('cabinet-progress',{detail:{opening:0,local:1,reduced:false}}));
          window.scrollTo({top:destination,behavior:'instant'});
          queue();
          return;
        }
      }
    }
    const r=steps[best].getBoundingClientRect();
    const progress=Math.max(0,Math.min(1,(center-r.top)/r.height));
    if(best!==current){current=best;panels.forEach((panel,i)=>panel.hidden=i!==best);stage.classList.toggle('is-illustrated',best===3||best===4||best===5);stage.classList.toggle('is-intro',best===0);stage.classList.toggle('is-welcome',best===1);stage.classList.toggle('is-visit',best===2);stage.classList.toggle('is-mobile-text',best===6||best===7);document.body.classList.toggle('story-at-start',best===0 && window.scrollY < innerHeight*.65);}
    document.body.classList.toggle('story-at-start',best===0 && window.scrollY < innerHeight*.65);
    if(best===3 && car){
      const path=document.querySelector('#car-path'), t=reduced.matches?1:clamp(progress);
      if(path){const len=path.getTotalLength(), pos=path.getPointAtLength(len*t), next=path.getPointAtLength(Math.min(len,len*t+0.1)), prev=path.getPointAtLength(Math.max(0,len*t-0.1));
        car.style.left=(pos.x/1163*100)+'%'; car.style.top=(pos.y/548*100)+'%';
        const angle=Math.atan2(next.y-prev.y,next.x-prev.x)*180/Math.PI+90;
        car.style.transform=`translate(-50%,-55%) rotate(${angle}deg)`;
      }
    }
    if(best===4){
      const walking=reduced.matches?1:progress;
      place(walker,document.querySelector('#walk-path'),walking);
      const art=document.querySelector('.walker-puppet');
      const gait=reduced.matches?0:Math.sin(walking*Math.PI*18)*Math.sin(walking*Math.PI);
      if(art){
        art.style.setProperty('--gait',gait);
        art.style.setProperty('--bounce',`${-1.6*Math.abs(gait)}px`);
        art.style.setProperty('--lean',gait*.8);
      }
    }
    if(best!==5){ cabinetProgress=null; cabinetTime=0; cabinetOpening=0; lastCabinetY=null; }
    if(best===5){
      // The visitor arrives before either door starts to open. Reversing the
      // scroll reverses the complete sequence without queuing animations.
      const now=performance.now();
      if(cabinetProgress===null || reduced.matches){cabinetProgress=progress; cabinetTime=now;}
      else {
        const dt=Math.min(64,Math.max(0,now-cabinetTime)); cabinetTime=now;
        cabinetProgress+=(progress-cabinetProgress)*(1-Math.exp(-dt/95));
        if(Math.abs(progress-cabinetProgress)<0.0001) cabinetProgress=progress;
        else queue();
      }
      const local=cabinetProgress;
      const arrival=reduced.matches?1:smooth(local/.24);
      const opening=closing ? closing.opening*(1-smooth((now-closing.start)/650)) :
        reduced.matches ? (local < .82 ? 1 : 0) : smooth((local-.24)/.20)*(1-smooth((local-.76)/.20));
      cabinetOpening=opening;
      if (!closing) lastCabinetY=window.scrollY;
      const visitor=document.querySelector('.arriving-visitor');
      visitor.style.setProperty('--arrival',arrival);
      const gait=reduced.matches?0:Math.sin(arrival*Math.PI*10)*Math.sin(arrival*Math.PI);
      const reach=reduced.matches?0:smooth((local-.19)/.10)*(1-smooth((local-.43)/.10));
      const nod=reduced.matches?0:smooth((local-.40)/.11)*(1-smooth((local-.65)/.10));
      visitor.style.setProperty('--gait',gait);
      visitor.style.setProperty('--lift-left',Math.max(0,gait));
      visitor.style.setProperty('--lift-right',Math.max(0,-gait));
      visitor.style.setProperty('--bounce',`${-2.5*Math.abs(gait)}px`);
      visitor.style.setProperty('--lean',gait*.8+reach*1.2);
      visitor.style.setProperty('--reach',reach);
      visitor.style.setProperty('--nod',nod);
      visitor.style.setProperty('--visitor-opacity',1);
      visitor.classList.toggle('walking',arrival<.98&&!reduced.matches);
      closed.style.opacity=String(1-opening);
      document.dispatchEvent(new CustomEvent('cabinet-progress',{detail:{opening,local,reduced:reduced.matches}}));
    }
  }
  function queue(){if(!pending){pending=true;requestAnimationFrame(update);}}
  scrollCue.addEventListener('click', () => { const next = steps[current + 1]; (next || document.querySelector('#kontakt')).scrollIntoView({behavior: reduced.matches ? 'auto' : 'smooth', block:'start'}); });
  const mapDialog=document.querySelector('.map-zoom-dialog');
  const mapOpen=document.querySelector('.map-zoom-open');
  const mapClose=document.querySelector('.map-zoom-close');
  mapOpen.addEventListener('click',()=>{
    const source=document.querySelector('.route-panel[data-panel="3"] .route-map');
    const canvas=mapDialog.querySelector('.map-zoom-canvas');
    canvas.replaceChildren(...[...source.children].filter(el=>el.matches('svg,img')).map(el=>el.cloneNode(true)));
    canvas.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    if(typeof mapDialog.showModal==='function') mapDialog.showModal();
  });
  mapClose.addEventListener('click',()=>mapDialog.close());
  mapDialog.addEventListener('click',event=>{if(event.target===mapDialog) mapDialog.close()});
  const routeLink = document.querySelector('#route-planen');
  const routeDialog = document.querySelector('.route-dialog');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  routeDialog.querySelector('.route-apple').hidden = !ios;
  routeDialog.querySelector('.route-device').hidden = !android;
  routeLink.addEventListener('click', event => {
    if ((ios || android || matchMedia('(max-width:700px)').matches) && typeof routeDialog.showModal === 'function') {
      event.preventDefault();
      routeDialog.showModal();
    }
  });
  routeDialog.querySelector('.route-dialog-close').addEventListener('click', () => routeDialog.close());
  routeDialog.addEventListener('click', event => { if (event.target === routeDialog) routeDialog.close(); });
  routeDialog.querySelectorAll('.route-choice').forEach(link => link.addEventListener('click', () => routeDialog.close()));
  document.body.classList.add('story-at-start');
  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue);reduced.addEventListener?.('change',queue);update();
})();

