(() => {
 const frame=document.querySelector('.cabinet-frame'); let state=null,ready=false;
 const send=()=>{if(ready&&state)frame.contentWindow.postMessage({type:'ww-open-cabinet',position:2.4+1.15*state.opening},location.origin)};
 frame.addEventListener('load',()=>{ready=true;send()});
 document.addEventListener('cabinet-progress',event=>{state=event.detail;send()});
})();
