const $=id=>document.getElementById(id);
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
document.querySelectorAll("button[title]").forEach(el=>el.setAttribute("aria-label",el.title));
let messageTimer;
function notify(text) {
  clearTimeout(messageTimer);
  $("toast").textContent=text;
  $("toast").hidden=false;
  messageTimer=setTimeout(()=>$("toast").hidden=true,2800);
}

const defaults={
  blurRadius:10,minBlurRadius:0,distortionStrength:0,speed:.2,transitionDuration:0,
  chromaticFringingIntensity:-80,saturation:1.1,bias:.6,maskBlurRadius:12,maskMeshAmplitude:.15,
  maskMeshSpeed:.75,maskInsetPerBlurRadius:2.5,distortionGrainScale:2.5,mirrorExtensionScale:1,
  semanticMaskBlurRadius:20,chromaticFringingPortalBorderWidth:.06
};
const outfill={...defaults,blurRadius:30,distortionStrength:2.5,speed:.1,transitionDuration:1,
  maskBlurRadius:17,mirrorExtensionScale:3};
const presets=[defaults,{...defaults,blurRadius:24,distortionStrength:1,transitionDuration:1,
  chromaticFringingIntensity:0,distortionGrainScale:5.333},outfill,{...outfill,speed:.4}];
const initial={x:.056,y:-.016,angle:0,zoom:.87,tilt:.95,sigmaScale:.65,scope:0,meshEnabled:0,order:0,crossfade:0};
let copies=presets.map(p=>({...p})),preset=0;
const sharedSettings={...initial};
const current=()=>({...copies[preset],...sharedSettings});
const frame={mode:0,split:.5,painted:false,hasTarget:false,hasFlags:false};
const time={phase:0,mesh:0,t:1};
const screen=$("screen"),photo=$("photo"),stage=$("stage");
const brushCanvas=document.createElement("canvas");
const brushCtx=brushCanvas.getContext("2d",{willReadFrequently:true});
let engine,ready=false,painting=false,erasing=false,original=false,monochrome=false,viewMode=0;
let paused=false,running=false,dirty=true,activePhoto=0,lastTime=0,requestToken=0;
let currentImage=null,stroke=null;
const sliders={},choices={};
const invalidate=()=>dirty=true;
function fillRange(el) {
  el.style.setProperty("--fill",100*(Number(el.value)-Number(el.min))/(Number(el.max)-Number(el.min))+"%");
}
function setParam(key,v) {
  if(key in initial) sharedSettings[key]=v;
  else copies[preset][key]=v;
  if(key==="transitionDuration" && !running) $("replay").title="重播过渡（"+v+" 秒）";
  invalidate();
}
function sync() {
  const c=current();
  for(const [key,{range,box}] of Object.entries(sliders)) {
    range.value=c[key];
    box.value=Number(c[key].toFixed(4));
    fillRange(range);
  }
  for(const [key,select] of Object.entries(choices)) select.value=c[key];
  $("zoom").textContent=Math.round(100*c.zoom)+"%";
  $("timeline").value=time.t;
  fillRange($("timeline"));
  $("play").innerHTML=icon(paused?"Play":"Pause");
  $("play").title=paused?"播放动画":"暂停动画";
  $("play").setAttribute("aria-label",$("play").title);
  Array.from($("presets").children).forEach((el,i)=>el.classList.toggle("selected",i===preset));
  invalidate();
}
function section(title,symbol,opened=false) {
  const el=document.createElement("details");
  el.open=opened;
  el.innerHTML='<summary>'+icon(symbol)+title+icon("ChevronDown")+'</summary><div class="content"></div>';
  $("settings").append(el);
  return el.lastElementChild;
}
function slider(parent,key,name,min,max,step) {
  const el=document.createElement("div");
  el.className="setting";
  el.innerHTML='<label for="'+key+'">'+name+'</label><input type="number" aria-label="'+name+' 数值"><input type="range" id="'+key+'" aria-label="'+name+'">';
  const [box,range]=el.querySelectorAll("input");
  for(const field of [box,range]) Object.assign(field,{min,max,step,title:key});
  sliders[key]={box,range};
  if(key==="maskMeshAmplitude" || key==="maskMeshSpeed") {
    const enable=()=>{sharedSettings.meshEnabled=1;choices.meshEnabled.value=1};
    range.addEventListener("input",enable);box.addEventListener("input",enable);
  }
  range.oninput=()=>{
    setParam(key,+range.value);
    box.value=range.value;
    fillRange(range);
    if(key==="zoom") $("zoom").textContent=Math.round(range.value*100)+"%";
  };
  range.ondblclick=()=>{
    setParam(key,key in initial?initial[key]:presets[preset][key]);
    sync();
  };
  box.oninput=()=>{
    if(box.value!=="" && +box.value>=min && +box.value<=max) {
      range.value=box.value;
      setParam(key,+box.value);
      fillRange(range);
      if(key==="zoom") $("zoom").textContent=Math.round(range.value*100)+"%";
    }
  };
  box.onchange=()=>{
    if(box.value!=="") {
      range.value=box.value;
      range.oninput();
    }
    sync();
  };
  box.onkeydown=e=>{if(e.key==="Enter") box.blur()};
  parent.append(el);
}
function choice(parent,key,name,options) {
  const el=document.createElement("label");
  el.className="pick";
  el.innerHTML=name+'<select>'+options.map((item,i)=>'<option value="'+i+'">'+item+'</option>').join("")+'</select>';
  const select=el.querySelector("select");
  select.onchange=()=>setParam(key,+select.value);
  choices[key]=select;
  parent.append(el);
}
function note(parent,value) {
  const el=document.createElement("small");
  el.textContent=value;
  parent.append(el);
}
function makeControls() {
  const optics=section("模糊与色散","Aperture",true);
  slider(optics,"blurRadius","模糊半径",0,50,.1);
  slider(optics,"minBlurRadius","最小半径",0,50,.1);
  slider(optics,"chromaticFringingIntensity","径向色散", -150,0,1);
  slider(optics,"saturation","饱和度",.5,2,.01);
  slider(optics,"bias","亮度偏置",.3,.8,.01);
  const wave=section("动态扰动","Waves",true);
  slider(wave,"distortionStrength","扰动强度",0,4,.01);
  slider(wave,"distortionGrainScale","噪声尺度",1,20,.001);
  slider(wave,"speed","相位速度",0,3,.01);
  slider(wave,"transitionDuration","过渡时长（秒）",0,5,.05);
  note(wave,"调整时长后，点击下方循环箭头重播。双击滑轨可恢复单项默认值。");
  const masks=section("边缘与蒙版","Scan");
  slider(masks,"maskBlurRadius","处理区羽化",0,60,.5);
  slider(masks,"semanticMaskBlurRadius","保护区羽化",0,75,.5);
  slider(masks,"chromaticFringingPortalBorderWidth","边带宽度（UV）",0,.3,.001);
  slider(masks,"mirrorExtensionScale","镜像伸展",1,4,.01);
  slider(masks,"maskInsetPerBlurRadius","边界内缩系数 · 模拟",0,6,.05);
  choice(masks,"meshEnabled","蒙版网格 · 模拟",["关闭","开启"]);
  slider(masks,"maskMeshAmplitude","蒙版起伏 · 模拟",0,2,.01);
  slider(masks,"maskMeshSpeed","起伏速度 · 模拟",0,3,.01);
  note(masks,"保护区由画笔指定。内缩和起伏只用于模拟边界蒙版。");
  const camera=section("视角与构图","Move3d");
  slider(camera,"x","水平位移",-.65,.65,.001);
  slider(camera,"y","垂直位移",-.65,.65,.001);
  slider(camera,"zoom","缩放倍率",.45,2.5,.01);
  slider(camera,"angle","旋转角度（°）",-45,45,.1);
  slider(camera,"tilt","透视强度 · 模拟",0,2,.01);
  const exp=section("合成与验证","Layers");
  choice(exp,"scope","效果范围",["边缘局部","全图效果","渲染器公式"]);
  choice(exp,"order","滤镜顺序",["先着色，后模糊","先模糊，后着色"]);
  slider(exp,"sigmaScale","半径转 σ 系数 · 模拟",.05,1.5,.01);
  note(exp,"计算采用长边 1080 个视图单位。导入编码 PNG 可用透明度字节提取 T、S，替代模拟边界与手绘蒙版。");
  exp.insertAdjacentHTML("beforeend",'<div class="row"><button id="flags">导入编码 PNG</button><button id="removeFlags" disabled>移除</button></div><input id="flagFile" type="file" accept="image/png" hidden>');
  note(exp,"目标图按原图尺寸映射。下方进度独立于动画时钟，按平滑曲线混合两张图的效果层。");
  exp.insertAdjacentHTML("beforeend",'<div class="row"><button id="targetOpen">导入目标图</button><button id="removeTarget" disabled>移除</button></div><input id="targetFile" type="file" accept="image/*" hidden>');
  slider(exp,"crossfade","目标图淡入进度",0,1,.001);
  for(const el of Object.values(sliders.crossfade)) el.disabled=true;
}
function positionImage() {
  const pad=innerWidth<=850?12:28;
  const ratio=Math.min((stage.clientWidth-pad*2)/screen.width,(stage.clientHeight-4)/screen.height);
  photo.style.width=Math.max(1,Math.round(screen.width*ratio))+"px";
  photo.style.height=Math.max(1,Math.round(screen.height*ratio))+"px";
}
new ResizeObserver(positionImage).observe(stage);
function tick(now) {
  const c=current();
  const dt=lastTime?Math.min(.1,(now-lastTime)/1000):0;
  lastTime=now;
  if(ready && !paused && !document.hidden) {
    time.phase+=dt*c.speed;
    time.mesh+=dt*c.maskMeshSpeed;
    if(running) {
      time.t=c.transitionDuration?Math.min(1,time.t+dt/c.transitionDuration):1;
      running=time.t<1;
      $("timeline").value=time.t;
      fillRange($("timeline"));
      invalidate();
    }
    if((c.distortionStrength*c.speed>0 || (c.meshEnabled && c.maskMeshSpeed*c.maskMeshAmplitude>0 && !frame.hasFlags && c.scope!==1)) && !original) invalidate();
  }
  if(ready && dirty) {
    const u=time.t**1.4-1, v=(1-time.t)**1.6;
    const p=$("curve").value==="in"?1+u*u*(2.53*u+1.53):v*v*(2.2*v-1.2);
    $("progress").textContent=(innerWidth>850?Math.round(time.t*100)+"%  ·  ":"")+"p "+p.toFixed(3);
    frame.mode=original?4:painting?2:viewMode===2 && monochrome?3:viewMode;
    engine.render(c,p,time,frame);
    dirty=false;
  }
  requestAnimationFrame(tick);
}
function replay() {
  time.t=current().transitionDuration>0?0:1;
  time.phase=time.mesh=0;
  running=time.t===0;
  paused=false;
  sync();
}
function switchPreset(index,restore=false) {
  preset=index;
  if(restore) copies[index]={...presets[index]};
  $("curve").value="in";
  replay();
}
function setMode(mode) {
  viewMode=mode;
  $("divider").hidden=mode!==1 || painting;
  $("maskKey").hidden=mode!==2 || painting;
  $("leftLabel").hidden=$("rightLabel").hidden=mode!==1 || painting;
  $("leftLabel").textContent="清晰底图";
  $("rightLabel").textContent="效果";
  $("divider").style.left=frame.split*100+"%";
  Array.from($("modes").children).forEach((b,i)=>b.classList.toggle("selected",i===mode));
  invalidate();
}
function setPaint(value) {
  if(value && frame.hasFlags) return notify("请先在“合成与验证”中移除编码 PNG");
  painting=value;
  stroke=null;
  $("painting").hidden=!value;
  $("cursor").hidden=true;
  screen.style.cursor=value?"crosshair":"";
  $("brush").classList.toggle("active",value);
  $("move").classList.toggle("active",!value);
  $("hint").textContent=value?"涂抹需要保留清晰的区域":"拖动调整视角 · 滚轮缩放";
  setMode(viewMode);
}
function paintPosition(e) {
  const b=screen.getBoundingClientRect(),v=engine.view,c=sharedSettings;
  const dx=(e.clientX-b.left)/b.width, dy=1-(e.clientY-b.top)/b.height;
  const x=(dx-.5-c.x)*v[0],y=(dy-.5-c.y)*v[1],a=c.angle*Math.PI/180;
  const u=(Math.cos(a)*x+Math.sin(a)*y)/v[0],w=(-Math.sin(a)*x+Math.cos(a)*y)/v[1];
  const scale=c.zoom*Math.max(.35,1+c.tilt*(u*c.x+w*c.y));
  const diameter=+$("size").value;
  Object.assign($("cursor").style,{left:dx*100+"%",top:(1-dy)*100+"%",width:diameter+"px",height:diameter+"px"});
  $("cursor").hidden=false;
  return {x:(u/scale+.5)*screen.width,y:(.5-w/scale)*screen.height,width:diameter*screen.width/b.width/scale};
}
function paint(e) {
  const point=paintPosition(e),prev=stroke.last||point;
  brushCtx.strokeStyle=erasing?"black":"white";
  brushCtx.lineCap="round";
  brushCtx.lineWidth=point.width;
  brushCtx.beginPath();
  brushCtx.moveTo(prev.x,prev.y);
  brushCtx.lineTo(point.x+.001,point.y);
  brushCtx.stroke();
  stroke.last=point;
  engine.upload("brush",brushCanvas);
  frame.painted=true;
  invalidate();
}
function clearBrush() {
  brushCtx.fillStyle="black";
  brushCtx.fillRect(0,0,screen.width,screen.height);
  engine.upload("brush",brushCanvas);
  frame.painted=false;
  invalidate();
}
function clearFlags() {
  frame.hasFlags=false;
  $("removeFlags").disabled=true;
  $("flags").textContent="导入编码 PNG";
  clearBrush();
}
function enableTarget(on) {
  frame.hasTarget=on;
  $("removeTarget").disabled=!on;
  $("targetOpen").textContent=on?"更换目标图":"导入目标图";
  for(const el of Object.values(sliders.crossfade)) el.disabled=!on;
  sharedSettings.crossfade=0;
  sync();
}
function setSource(img) {
  const ratio=Math.min(1,1600/Math.max(img.width,img.height));
  const w=Math.max(1,Math.round(img.width*ratio)),h=Math.max(1,Math.round(img.height*ratio));
  engine.resize(w,h);
  brushCanvas.width=w;
  brushCanvas.height=h;
  brushCtx.drawImage(img,0,0,w,h);
  engine.upload("image",brushCanvas);
  clearFlags();
  enableTarget(false);
  setPaint(false);
  currentImage=img;
  ready=true;
  $("dimensions").textContent=w+" × "+h;
  positionImage();
  invalidate();
}
async function load(url,kind="source",index=-1) {
  const id=++requestToken;
  const img=new Image();
  img.src=url;
  try {
    await img.decode();
    if(id!==requestToken) return;
    if(kind==="source") {
      setSource(img);
      if(index===-1) {
        activePhoto=samples.length;
        addThumb("导入的图片",url,activePhoto);
      } else activePhoto=index;
      Array.from($("strip").children).forEach((el,i)=>el.classList.toggle("selected",i===activePhoto));
      const strip=$("strip"),thumb=strip.children[activePhoto];
      strip.scrollLeft+=thumb.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-thumb.clientWidth)/2;
    } else if(ready) {
      const temp=document.createElement("canvas");
      temp.width=screen.width;temp.height=screen.height;
      const ctx=temp.getContext("2d");
      ctx.imageSmoothingEnabled=kind!=="flags";
      ctx.drawImage(img,0,0,temp.width,temp.height);
      if(kind==="target") {
        engine.upload("dest",temp);
        enableTarget(true);
        sharedSettings.crossfade=.5;
        sync();
        notify("目标图已载入，当前淡入进度 50%");
      } else {
        const image=ctx.getImageData(0,0,temp.width,temp.height);
        const mask=ctx.createImageData(temp.width,temp.height);
        for(let i=0;i<image.data.length;i+=4) {
          const q=image.data[i+3];
          mask.data[i]=(q&10)!==2?255:0;
          mask.data[i+3]=255;
          image.data[i]=(q&8)?255:0;
          image.data[i+3]=255;
        }
        ctx.putImageData(mask,0,0);
        engine.upload("flags",temp);
        ctx.putImageData(image,0,0);
        engine.upload("brush",temp);
        frame.painted=frame.hasFlags=true;
        $("flags").textContent="更换编码 PNG";
        $("removeFlags").disabled=false;
        setPaint(false);
        setMode(2);
        notify("已按透明度位提取 T、S，手绘保护区已替换");
      }
    }
  } catch(error) {
    console.error(error);
    notify("图像读取失败，请选择可解码的本地图片");
  }
}
function addThumb(name,src,index) {
  const btn=document.createElement("button");
  btn.title=name;
  const img=new Image();
  img.src=src;img.alt=name;
  btn.append(img);
  btn.onclick=()=>load(src,"source",index);
  if($("strip").children[index]) $("strip").children[index].replaceWith(btn);
  else $("strip").append(btn);
}
function fileLoad(file,kind) {
  if(!file) return;
  if(!file.type.startsWith("image/") || (kind==="flags" && file.type!=="image/png")) return notify("请选择有效的图像文件");
  const reader=new FileReader();
  reader.onload=()=>load(reader.result,kind);
  reader.onerror=()=>notify("读取文件失败");
  reader.readAsDataURL(file);
}
function clamp(n,a,b) {return Math.max(a,Math.min(n,b))}
function zoomBy(factor) {
  sharedSettings.zoom=clamp(Math.round(sharedSettings.zoom*factor*100)/100,.45,2.5);
  sync();
}
function center() {
  Object.assign(sharedSettings,{x:0,y:0,angle:0,zoom:1});
  sync();
}
function bind() {
  for(const [button,input,kind] of [["open","file","source"],["targetOpen","targetFile","target"],["flags","flagFile","flags"]]) {
    $(button).onclick=()=>$(input).click();
    $(input).onchange=()=>{fileLoad($(input).files[0],kind);$(input).value=""};
  }
  document.ondragover=e=>e.preventDefault();
  document.ondrop=e=>{e.preventDefault();fileLoad(e.dataTransfer.files[0],"source")};
  $("removeFlags").onclick=clearFlags;
  $("removeTarget").onclick=()=>enableTarget(false);
  $("guide").onclick=()=>$("info").showModal();
  $("close").onclick=()=>$("info").close();
  $("restore").onclick=()=>{switchPreset(preset,true);notify("已恢复当前预设的 16 个参数")};
  $("reset").onclick=()=>{
    copies=presets.map(p=>({...p}));
    Object.assign(sharedSettings,initial);
    clearFlags();enableTarget(false);
    erasing=false;$("erase").classList.remove("active");$("size").value=68;fillRange($("size"));
    frame.split=.5;monochrome=false;
    $("rawMask").textContent="黑白权重";
    $("grid").classList.remove("active");$("guides").hidden=true;
    setPaint(false);setMode(0);switchPreset(0);
    notify("已重置全部参数和蒙版，保留当前照片");
  };
  Array.from($("presets").children).forEach((b,i)=>b.onclick=()=>switchPreset(i));
  Array.from($("modes").children).forEach((b,i)=>b.onclick=()=>{setPaint(false);setMode(i)});
  $("play").onclick=()=>{paused=!paused;if(!paused && time.t<1)running=true;sync()};
  $("replay").onclick=()=>{replay();if(!current().transitionDuration)notify("当前过渡时长为 0 秒，可拖动时间轴或切换到构图处理")};
  $("curve").onchange=replay;
  $("timeline").oninput=()=>{
    time.t=+$("timeline").value;
    running=false;paused=true;sync();
  };
  $("move").onclick=$("done").onclick=()=>setPaint(false);
  $("brush").onclick=()=>setPaint(!painting);
  $("size").oninput=()=>fillRange($("size"));
  fillRange($("size"));
  $("erase").onclick=()=>{erasing=!erasing;$("erase").classList.toggle("active",erasing)};
  $("clear").onclick=clearBrush;
  $("rawMask").onclick=()=>{monochrome=!monochrome;$("rawMask").textContent=monochrome?"彩色叠加":"黑白权重";invalidate()};
  $("grid").onclick=()=>{$("guides").hidden=!$("guides").hidden;$("grid").classList.toggle("active",!$("guides").hidden)};
  $("full").onclick=()=>{
    const large=document.body.classList.toggle("large");
    $("full").innerHTML=icon(large?"Minimize":"Maximize");
  };
  $("plus").onclick=()=>zoomBy(1.1);
  $("minus").onclick=()=>zoomBy(1/1.1);
  $("center").onclick=center;
  screen.ondblclick=()=>{if(!painting) center()};
  screen.onwheel=e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0016))};
  screen.onpointerdown=e=>{
    if(!ready || !e.isPrimary) return;
    screen.setPointerCapture(e.pointerId);
    stroke={x:e.clientX,y:e.clientY,ox:sharedSettings.x,oy:sharedSettings.y};
    if(painting) paint(e);
  };
  screen.onpointermove=e=>{
    if(!e.isPrimary || !ready) return;
    if(!stroke){if(painting)paintPosition(e);return}
    if(painting) return paint(e);
    sharedSettings.x=clamp(stroke.ox+(e.clientX-stroke.x)/screen.clientWidth,-.65,.65);
    sharedSettings.y=clamp(stroke.oy-(e.clientY-stroke.y)/screen.clientHeight,-.65,.65);
    sync();
  };
  screen.onlostpointercapture=()=>{stroke=null};
  screen.onpointerleave=()=>$("cursor").hidden=true;
  const divider=$("divider");
  divider.onpointerdown=e=>divider.setPointerCapture(e.pointerId);
  divider.onpointermove=e=>{
    if(!divider.hasPointerCapture(e.pointerId)) return;
    const r=screen.getBoundingClientRect();
    frame.split=clamp((e.clientX-r.left)/r.width,.03,.97);
    divider.style.left=frame.split*100+"%";
    invalidate();
  };
  function showOriginal(enabled) {
    original=enabled;
    $("eye").classList.toggle("active",enabled);
    setMode(viewMode);
    if(enabled) {
      $("divider").hidden=$("rightLabel").hidden=$("maskKey").hidden=true;
      $("leftLabel").textContent="原图";
      $("leftLabel").hidden=false;
    }
  }
  $("eye").onpointerdown=e=>{$("eye").setPointerCapture(e.pointerId);showOriginal(true)};
  $("eye").onlostpointercapture=()=>showOriginal(false);
  window.onkeydown=e=>{
    if($("info").open || /INPUT|SELECT/.test(e.target.tagName)) return;
    if(e.code==="Space"){e.preventDefault();showOriginal(true)}
    if(e.key==="Escape") {if(painting)setPaint(false);else if(document.body.classList.contains("large"))$("full").click()}
  };
  window.onkeyup=e=>{if(e.code==="Space")showOriginal(false)};
  window.onblur=()=>showOriginal(false);
  $("export").onclick=()=>{
    if(!ready) return;
    screen.toBlob(blob=>{
      if(!blob)return notify("导出失败");
      const a=document.createElement("a");
      a.download="Reframe-"+$("presets").children[preset].textContent+"-"+Date.now()+".png";
      a.href=URL.createObjectURL(blob);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    });
  };
}
try {
  engine=new Renderer(screen);
  makeControls();bind();sync();
  samples.forEach(([name,src],index)=>addThumb(name,src,index));
  load(samples[0][1],"source",0);
  requestAnimationFrame(tick);
  screen.addEventListener("webglcontextlost",e=>{e.preventDefault();ready=false;notify("图形上下文丢失，正在等待恢复")});
  screen.addEventListener("webglcontextrestored",()=>{engine=new Renderer(screen);if(currentImage)setSource(currentImage)});
} catch(e) {
  console.error(e);
  $("stage").textContent=e.message;
}
