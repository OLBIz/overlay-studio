function track(t){
 document.querySelector("h1").textContent=t?.title||"Waiting for music";
 document.querySelector("p").textContent=t?.artist||"—";
 document.body.classList.toggle("play",!!t?.isPlaying);
}
function style(s){
 document.body.style.setProperty("--paper",s.color);
 document.body.style.setProperty("--speed",s.speed+"s");
 document.body.classList.toggle("spin",s.spin);
}
Overlay.onReady(async()=>{
 style(await Overlay.settings.getCurrent());
 Overlay.settings.onChange(style);
 if(Overlay.runtime.permissions.includes("music.read")){
  track(await Overlay.music.getCurrent());
  Overlay.music.onChange(track);
 }
});
