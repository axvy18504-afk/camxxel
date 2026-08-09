import { FilesetResolver, HandLandmarker } from
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/vision_bundle.mjs";

const video = document.querySelector("#video");
const canvas = document.querySelector("#canvas");
const drawCanvas = document.querySelector("#drawCanvas");
const ctx = canvas.getContext("2d", {willReadFrequently:true});
const dctx = drawCanvas.getContext("2d");
const loading = document.querySelector("#loading");
const loadText = document.querySelector("#loadText");
const permission = document.querySelector("#permission");

const statusEl = document.querySelector("#status");
const modeEl = document.querySelector("#mode");
const lensEl = document.querySelector("#lens");
const photosEl = document.querySelector("#photos");
const fpsEl = document.querySelector("#fps");
const orientationEl = document.querySelector("#orientation");

const LENSES = ["MONO","KONTRAS","FILM","GARIS","AMBANG","DITHER","NEGATIF"];
let lensIndex = 0;
let mode = "LENSA";
let penIndex = 1;
const pens = ["#f0f5fa","#00ebff","#ff00c8","#ffb400"];
let photoCount = 0;
let debug = false;
let stream = null;
let landmarker = null;
let lastVideoTime = -1;
let lastFrame = performance.now();
let fps = 0;
let drawing = false;
let lastPoint = null;
let lastLandmarks = [];
let frameQuad = null;
let frameStableSince = null;
let modeGestureSince = null;
let facingMode = "user";

const handConnections = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17]
];

function setStatus(s){ statusEl.textContent=s; }
function updateClock(){
  const d=new Date();
  const p=n=>String(n).padStart(2,"0");
  document.querySelector("#clock").textContent =
    `${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
setInterval(updateClock,250); updateClock();

function resizeCanvases(){
  const w=video.videoWidth||960, h=video.videoHeight||540;
  if(canvas.width!==w||canvas.height!==h){
    canvas.width=w; canvas.height=h;
    drawCanvas.width=w; drawCanvas.height=h;
  }
}
window.addEventListener("resize",resizeCanvases);

async function startCamera(){
  permission.classList.add("hidden");
  loading.classList.remove("hidden");
  loadText.textContent="Meminta izin kamera...";
  try{
    if(stream) stream.getTracks().forEach(t=>t.stop());
    stream=await navigator.mediaDevices.getUserMedia({
      video:{facingMode, width:{ideal:1280},height:{ideal:720}},
      audio:false
    });
    video.srcObject=stream;
    await video.play();
    resizeCanvases();
    await initHandTracking();
  }catch(e){
    console.error(e);
    loading.classList.add("hidden");
    permission.classList.remove("hidden");
    setStatus("KAMERA GAGAL");
  }
}

async function initHandTracking(){
  loadText.textContent="Memuat MediaPipe Hand Landmarker...";
  const vision=await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm"
  );
  landmarker=await HandLandmarker.createFromOptions(vision,{
    baseOptions:{
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
    },
    runningMode:"VIDEO",
    numHands:2,
    minHandDetectionConfidence:.5,
    minHandPresenceConfidence:.5,
    minTrackingConfidence:.5
  });
  loading.classList.add("hidden");
  requestAnimationFrame(loop);
}

function dist(a,b){
  return Math.hypot(a.x-b.x,a.y-b.y);
}
function fingers(lm){
  const wrist=lm[0], palm=lm[17];
  return [
    dist(lm[4],palm)>dist(lm[2],palm)*1.15,
    dist(lm[8],wrist)>dist(lm[6],wrist)*1.12,
    dist(lm[12],wrist)>dist(lm[10],wrist)*1.12,
    dist(lm[16],wrist)>dist(lm[14],wrist)*1.12,
    dist(lm[20],wrist)>dist(lm[18],wrist)*1.12
  ];
}
const isL=f=>f[0]&&f[1]&&!f[2]&&!f[3]&&!f[4];
const isPoint=f=>f[1]&&!f[2]&&!f[3]&&!f[4];
const isStrictPoint=f=>isPoint(f)&&!f[0];
const isPeace=f=>f[1]&&f[2]&&!f[3]&&!f[4];
const isFist=f=>!f.some(Boolean);
const isPalm=f=>f.every(Boolean);

function gradeRetro(){
  const img=ctx.getImageData(0,0,canvas.width,canvas.height);
  const d=img.data;
  for(let i=0;i<d.length;i+=4){
    let r=d[i],g=d[i+1],b=d[i+2];
    // Retro LUT-like grade.
    r=Math.min(255,Math.max(0,r*1.06-4));
    g=Math.min(255,Math.max(0,g*.97+6));
    b=Math.min(255,Math.max(0,b*.92+18));
    d[i]=r;d[i+1]=g;d[i+2]=b;
    if(((i/4)%canvas.width)%3===0){d[i]*=.78;d[i+1]*=.78;d[i+2]*=.78;}
  }
  ctx.putImageData(img,0,0);
}

function applyLens(){
  const w=canvas.width,h=canvas.height;
  if(lensIndex===0){ // MONO
    const im=ctx.getImageData(0,0,w,h),d=im.data;
    for(let i=0;i<d.length;i+=4){
      const g=.299*d[i]+.587*d[i+1]+.114*d[i+2];
      d[i]=d[i+1]=d[i+2]=g;
    }
    ctx.putImageData(im,0,0);
  }else if(lensIndex===1){ // KONTRAS
    const im=ctx.getImageData(0,0,w,h),d=im.data;
    for(let i=0;i<d.length;i+=4){
      for(let c=0;c<3;c++) d[i+c]=Math.min(255,Math.max(0,((d[i+c]-128)*1.35)+128));
    }
    ctx.putImageData(im,0,0);
  }else if(lensIndex===2){ // FILM
    const im=ctx.getImageData(0,0,w,h),d=im.data;
    for(let i=0;i<d.length;i+=4){
      const g=.299*d[i]+.587*d[i+1]+.114*d[i+2];
      const grain=(Math.random()-.5)*20;
      const v=Math.min(255,Math.max(0,g+grain));
      d[i]=v;d[i+1]=v;d[i+2]=v;
    }
    ctx.putImageData(im,0,0);
  }else if(lensIndex===3){ // GARIS
    const src=ctx.getImageData(0,0,w,h),out=new ImageData(w,h);
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
      const i=(y*w+x)*4, r=src.data[i],g=src.data[i+1],b=src.data[i+2];
      const j=((y+1)*w+x)*4, val=Math.abs((r+g+b)-(src.data[j]+src.data[j+1]+src.data[j+2]));
      const q=Math.min(255,val*2.2);
      out.data[i]=out.data[i+1]=out.data[i+2]=q;out.data[i+3]=255;
    }
    ctx.putImageData(out,0,0);
  }else if(lensIndex===4){ // AMBANG
    const im=ctx.getImageData(0,0,w,h),d=im.data;
    for(let i=0;i<d.length;i+=4){
      const g=.299*d[i]+.587*d[i+1]+.114*d[i+2],v=g>128?255:0;
      d[i]=d[i+1]=d[i+2]=v;
    }
    ctx.putImageData(im,0,0);
  }else if(lensIndex===5){ // DITHER
    const bayer=[[0,32,8,40,2,34,10,42],[48,16,56,24,50,18,58,26],[12,44,4,36,14,46,6,38],[60,28,52,20,62,30,54,22],[3,35,11,43,1,33,9,41],[51,19,59,27,49,17,57,25],[15,47,7,39,13,45,5,37],[63,31,55,23,61,29,53,21]];
    const im=ctx.getImageData(0,0,w,h),d=im.data;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4,g=.299*d[i]+.587*d[i+1]+.114*d[i+2];
      const v=g>((bayer[y%8][x%8]+.5)*4)?255:0; d[i]=d[i+1]=d[i+2]=v;
    }
    ctx.putImageData(im,0,0);
  }else{ // NEGATIF
    const im=ctx.getImageData(0,0,w,h),d=im.data;
    for(let i=0;i<d.length;i+=4){d[i]=255-d[i];d[i+1]=255-d[i+1];d[i+2]=255-d[i+2];}
    ctx.putImageData(im,0,0);
  }
}

function drawHands(results){
  ctx.save();
  ctx.translate(canvas.width,0);ctx.scale(-1,1);
  for(const lm of results.landmarks){
    ctx.strokeStyle="rgba(180,140,220,.65)";ctx.lineWidth=2;
    for(const [a,b] of handConnections){
      ctx.beginPath();ctx.moveTo(lm[a].x*canvas.width,lm[a].y*canvas.height);
      ctx.lineTo(lm[b].x*canvas.width,lm[b].y*canvas.height);ctx.stroke();
    }
    for(const i of [4,8,12,16,20]){
      ctx.fillStyle="#00ebff";ctx.beginPath();
      ctx.arc(lm[i].x*canvas.width,lm[i].y*canvas.height,5,0,Math.PI*2);ctx.fill();
    }
  }
  ctx.restore();
}

function drawStroke(x,y){
  if(!drawing)return;
  if(lastPoint){
    const d=Math.hypot(x-lastPoint.x,y-lastPoint.y);
    if(d<160){
      dctx.strokeStyle=pens[penIndex];dctx.lineWidth=6;dctx.lineCap="round";dctx.lineJoin="round";
      dctx.beginPath();dctx.moveTo(lastPoint.x,lastPoint.y);dctx.lineTo(x,y);dctx.stroke();
    }
  }
  lastPoint={x,y};
}

function savePhoto(tag="RETRO"){
  const out=document.createElement("canvas");out.width=canvas.width;out.height=canvas.height;
  const o=out.getContext("2d");
  o.save();o.translate(out.width,0);o.scale(-1,1);o.drawImage(canvas,0,0);o.restore();
  o.drawImage(drawCanvas,0,0);
  const a=document.createElement("a");
  const d=new Date(),p=n=>String(n).padStart(2,"0");
  a.download=`${tag}_${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
  a.href=out.toDataURL("image/png");a.click();
  photoCount++;photosEl.textContent=`FOTO ${photoCount}`;setStatus("TERSIMPAN");
}

function processGestures(results){
  lastLandmarks=results.landmarks||[];
  if(mode==="LENSA") processLensMode();
  else processDrawMode();
}

function processLensMode(){
  const quads=[];
  for(const lm of lastLandmarks){
    const f=fingers(lm);
    if(isL(f)){
      quads.push([lm[4].x,lm[4].y],[lm[8].x,lm[8].y]);
    }
  }
  if(quads.length>=4){
    const pts=quads.slice(0,4).map(p=>({x:p[0]*canvas.width,y:p[1]*canvas.height}));
    frameQuad=pts;
    setStatus("ATUR FRAME");
    if(!frameStableSince)frameStableSince=performance.now();
  }else{
    frameStableSince=null;
  }

  let trigger=null;
  for(const lm of lastLandmarks){
    if(isStrictPoint(fingers(lm))){trigger=lm[8];break;}
  }
  if(trigger&&!frameQuad){
    if(!modeGestureSince)modeGestureSince=performance.now();
    const elapsed=(performance.now()-modeGestureSince)/1000;
    setStatus(`MODE GAMBAR ${Math.max(0,2-elapsed).toFixed(1)}s`);
    if(elapsed>=2){mode="GAMBAR";modeGestureSince=null;clearFrame();}
  }else if(!trigger){modeGestureSince=null}
}

function processDrawMode(){
  let palm=false;
  for(const lm of lastLandmarks) if(isPalm(fingers(lm))) palm=true;
  if(palm){
    if(!modeGestureSince)modeGestureSince=performance.now();
    if((performance.now()-modeGestureSince)/1000>=2){mode="LENSA";modeGestureSince=null;drawing=false;lastPoint=null;setStatus("LENSA");}
    else setStatus("KEMBALI...");
    return;
  }
  modeGestureSince=null;

  if(!lastLandmarks.length){drawing=false;lastPoint=null;setStatus("SIAP");return}
  const lm=lastLandmarks[0],f=fingers(lm),p=lm[8];
  if(isFist(f)){dctx.clearRect(0,0,drawCanvas.width,drawCanvas.height);drawing=false;lastPoint=null;setStatus("HAPUS");return}
  if(isPeace(f)){drawing=false;lastPoint=null;setStatus("PINDAH");return}
  if(isPoint(f)){
    drawing=true;
    const x=(1-p.x)*canvas.width,y=p.y*canvas.height;
    drawStroke(x,y);setStatus("GAMBAR");
  }else{drawing=false;lastPoint=null;setStatus("SIAP")}
}

function clearFrame(){
  frameQuad=null;frameStableSince=null;
}

function render(){
  resizeCanvases();
  ctx.save();ctx.translate(canvas.width,0);ctx.scale(-1,1);
  ctx.drawImage(video,0,0,canvas.width,canvas.height);ctx.restore();

  gradeRetro();

  if(mode==="LENSA"){
    applyLens();
    if(frameQuad&&frameQuad.length===4){
      ctx.save();ctx.translate(canvas.width,0);ctx.scale(-1,1);
      ctx.strokeStyle="#00ebff";ctx.lineWidth=2;ctx.setLineDash([8,8]);
      ctx.beginPath();ctx.moveTo(frameQuad[0].x,frameQuad[0].y);
      for(let i=1;i<4;i++)ctx.lineTo(frameQuad[i].x,frameQuad[i].y);
      ctx.closePath();ctx.stroke();ctx.restore();
    }
  }
  if(lastLandmarks.length)drawHands({landmarks:lastLandmarks});
  modeEl.textContent=mode;lensEl.textContent=LENSES[lensIndex];
}

function loop(now){
  if(video.readyState>=2 && landmarker && video.currentTime!==lastVideoTime){
    lastVideoTime=video.currentTime;
    try{
      const results=landmarker.detectForVideo(video,performance.now());
      processGestures(results);
    }catch(e){console.warn(e)}
    render();
  }
  fps=1000/(now-lastFrame);lastFrame=now;
  fpsEl.textContent=`FPS ${Math.round(Math.min(60,fps))}`;
  requestAnimationFrame(loop);
}

document.querySelector("#startBtn").onclick=startCamera;
document.querySelector("#lensBtn").onclick=()=>{lensIndex=(lensIndex+1)%LENSES.length;lensEl.textContent=LENSES[lensIndex];setStatus(LENSES[lensIndex])};
document.querySelector("#modeBtn").onclick=()=>{mode=mode==="LENSA"?"GAMBAR":"LENSA";drawing=false;lastPoint=null;clearFrame();setStatus(mode)};
document.querySelector("#penBtn").onclick=()=>{penIndex=(penIndex+1)%pens.length;setStatus("PENA "+(penIndex+1))};
document.querySelector("#clearBtn").onclick=()=>{dctx.clearRect(0,0,drawCanvas.width,drawCanvas.height);setStatus("KANVAS DIHAPUS")};
document.querySelector("#shotBtn").onclick=()=>savePhoto(LENSES[lensIndex]);
document.querySelector("#saveBtn").onclick=()=>savePhoto("MANUAL");
document.querySelector("#debugBtn").onclick=()=>{debug=!debug;setStatus(debug?"DEBUG ON":"DEBUG OFF")};

if(!navigator.mediaDevices?.getUserMedia){
  loading.classList.add("hidden");permission.classList.remove("hidden");
  document.querySelector("#startBtn").textContent="BROWSER TIDAK MENDUKUNG KAMERA";
}else{
  startCamera();
}
