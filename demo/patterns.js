// Deterministic image fixtures, generated locally. No photos or embedded assets.
const samples = (() => {
  const canvas = document.createElement("canvas");
  const w = canvas.width = 1600, h = canvas.height = 1000;
  const ctx = canvas.getContext("2d");
  const result = [];
  let seed = 42;
  function random() {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  function rect(color,x=0,y=0,width=w,height=h) {
    ctx.fillStyle=color;
    ctx.fillRect(x,y,width,height);
  }
  function gradient(...colors) {
    const g=ctx.createLinearGradient(0,0,0,h);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    rect(g);
  }
  function disc(x,y,r,color) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=color;
    ctx.fill();
  }
  function save(title) {
    result.push([title,canvas.toDataURL("image/png")]);
  }

  // Staggered ridges and ripples create different edge frequencies near the frame.
  gradient("#3667a0","#ffad86","#ffeaba","#408da0","#0d415e");
  disc(990,352,128,"#fff5c9");
  ["#d77c73","#924d68","#4c4563","#1e3a50"].forEach((color,i)=>{
    ctx.beginPath();
    ctx.moveTo(0,596+i*8);
    for(let x=0;x<=w;x+=4){
      const rise=Math.abs(x-960)*.21;
      const y=480+i*52-rise+55*Math.sin(x/158+i*8)+22*Math.sin(x/52+i*2)+8*random();
      ctx.lineTo(x,Math.min(596+i*8,y));
    }
    ctx.lineTo(w,596+i*8);
    ctx.fillStyle=color;
    ctx.fill();
  });
  for(let i=0;i<2100;i++){
    const x=random()*w, y=620+random()*380;
    rect(Math.abs(x-990)<random()*150?"#ffde9eaa":"#b5e4ef55",x,y,4+random()*56,1+random()*3);
  }
  for(let i=0;i<48;i++) {
    const x=random()**1.6*500;
    const height=(515-x*.85)*(.38+.62*random());
    const base=1000-x*.27;
    rect("#112739",x,base-height,5,height+170);
    for(let k=1;k<=11;k++){
      const y=base-height+k*height/13;
      const r=height*(.03+.011*k);
      ctx.fillStyle="#112739";
      ctx.beginPath();
      ctx.moveTo(x,y-height*.15);
      ctx.lineTo(x-r,y+r*.44);
      ctx.lineTo(x+r,y+r*.44);
      ctx.fill();
    }
  }
  save("暮色山湖");

  gradient("#191b4a","#c54c8b","#ffc0a1");
  for(let i=0;i<400;i++) disc(random()*w,random()*h,1+random()*2,"#ffe6ca88");
  for(let layer=0;layer<3;layer++){
    for(let x=-10;x<w;) {
      const y=100+layer*270+random()*320, width=50+random()*160;
      rect(["#493768","#212445","#0e1930"][layer],x,y,width,h-y);
      rect("#ff8374",x,y,width,3);
      for(let a=x+8;a<x+width-12;a+=17) for(let b=y+10;b<h;b+=20)
        if(random()>.5) rect(random()>.5?"#74d8eb":"#ffc489",a,b,7,10);
      x+=width+5;
    }
  }
  save("夜景窗格");

  rect("#111520");
  for(let y=0;y<=h;y+=100) for(let x=0;x<=w;x+=100)
    disc(x,y,40,"hsl("+x*.225+",90%,"+(40+y*.04)+"%)");
  save("彩色圆点");

  for(let i=0;i<10;i++){
    let size=2**(1+i%5);
    for(let x=0;x<w;x+=size) rect((x/size+i)%2?"#111":"#eee",x,i*100,size,100);
  }
  save("灰阶线对");

  gradient("#09343c","#1f906a","#dcec7b");
  for(let i=0;i<120;i++)
    disc(random()*w,random()*h,random()**2*110+3,"#f3ffdb33");
  disc(650,534,315,"#143843");
  disc(650,534,300,"#f09039");
  disc(594,481,218,"#ffcb5b");
  save("主体保护");

  rect("#223452");
  for(let i=0;i<180;i++){
    ctx.beginPath();
    ctx.moveTo(800,500);
    ctx.arc(800,500,1000,i*Math.PI/90,(i+.5)*Math.PI/90);
    ctx.fillStyle=i%2?"#ef634a":"#69efdc";
    ctx.fill();
  }
  save("径向分辨率");
  return result;
})();
