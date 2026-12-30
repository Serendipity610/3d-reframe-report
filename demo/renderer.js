// The reference view has a 1080-unit long side. Texture rows and image UVs run bottom to top.
const vertexSource = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const shared = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 color;
uniform sampler2D source, target, semantic, processed;
uniform vec2 view, shift;
uniform float zoom, tilt, angle, mirrorScale, borderWidth;

vec2 project(vec2 p) {
  vec2 v = (p - 0.5 - shift) * view;
  float c = cos(angle), s = sin(angle);
  v = mat2(c,-s,s,c) * v / view;
  float w = max(0.35, 1.0 + tilt * dot(shift, v));
  return v / (zoom * w) + 0.5;
}
vec2 mirror(vec2 v) {
  vec2 e = clamp(v,0.0,1.0);
  vec2 m = mod(abs((v-e)/mirrorScale+e),2.0);
  return min(m,2.0-m);
}
float edge(vec2 p) {
  vec2 d = min(p,1.0-p);
  return min(d.x,d.y);
}
float border(vec2 p) {
  return borderWidth > 0.0 ? smoothstep(0.0,borderWidth,edge(p)) : 1.0;
}
`;

const shadeSource = shared + `
// Experimental color pass. Use a separate integer mixer for repeatable noise.
uniform float phase, strength, grain, intensity, saturation, exponent, fade;
float hash21(vec2 v) {
  uvec2 cell = uvec2(ivec2(v));
  uint h = (cell.x * 71237u) ^ (cell.y * 340573u) ^ 0x8f87adu;
  h ^= h >> 15;
  h *= 0x85ebca6bu;
  h ^= h >> 13;
  return float(h & 0xffffffu) / 16777216.0;
}
float valueNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x),
             mix(hash21(i+vec2(0,1)),hash21(i+1.0),u.x),u.y);
}
vec3 sampleRGB(sampler2D photo, vec2 p, vec2 imageUV) {
  vec3 centre=texture(photo,p).rgb;
  vec2 d=p-0.5, dp=d*view;
  float r2=dot(dp,dp);
  if (intensity==0.0 || r2<0.25) return centre;
  vec2 off=d*(intensity*4.0*sqrt(r2)/dot(view,view));
  vec2 red=p+off, green=p+0.5*off;
  if (texture(semantic,red).r>0.5) red=p;
  if (texture(semantic,green).r>0.5) green=p;
  vec3 fringe=vec3(texture(photo,red).r,texture(photo,green).g,centre.b);
  float hi=max(centre.r,max(centre.g,centre.b));
  float lo=min(centre.r,min(centre.g,centre.b));
  float sat=hi>0.0 ? clamp(4.0*(hi-lo)/hi,0.0,1.0) : 0.0;
  float luma=dot(fringe,vec3(0.2126,0.7153,0.0722));
  return mix(mix(vec3(luma),fringe,sat),centre,texture(semantic,p).r*border(imageUV));
}
void main() {
  vec2 img=project(uv);
  vec2 warped=img;
  if (strength>0.0) {
    vec2 n=grain*img+phase;
    warped+=0.1*strength*(vec2(valueNoise(n),valueNoise(n+vec2(5,3)))-0.5);
  }
  bool transformed=zoom!=1.0 || angle!=0.0 || any(notEqual(shift,vec2(0)));
  vec2 sampleUV=transformed ? mirror(warped) : clamp(warped,0.0,1.0);
  vec3 rgb=sampleRGB(source,sampleUV,img);
  if (fade>0.0) rgb=mix(rgb,sampleRGB(target,sampleUV,img),fade);
  if (saturation!=1.0 || exponent!=1.0) {
    float lum=dot(rgb,vec3(0.213,0.7148,0.072));
    rgb=pow(max(mix(vec3(lum),rgb,saturation),vec3(0)),vec3(exponent));
  }
  color=vec4(rgb,1);
}`;

// Two normalized one-dimensional Gaussian passes. Adapt tap spacing to the requested sigma.
const blurSource = shared + `
uniform vec2 axis;
uniform float sigma;
void main(){
  float taps=clamp(ceil(3.0*sigma),1.0,22.0);
  float stride=max(1.0,3.0*sigma/taps);
  float total=0.0;
  vec3 sum=vec3(0);
  for(int j=-22;j<=22;j++) {
    float i=float(j);
    if(abs(i)>taps) continue;
    vec2 p=uv+axis*(i*stride);
    if(edge(p)<0.0) continue;
    float w=exp(-0.5*pow(abs(i)*stride/sigma,2.0));
    total+=w;
    sum+=texture(source,p).rgb*w;
  }
  color=vec4(sum/total,1);
}`;

const compositeSource = shared + `
uniform int scope, mode, useFlags;
uniform sampler2D treatmentMap;
uniform float radius, feather, inset, mesh, meshTime, split;
void main() {
  if(mode==4) {color=texture(source,uv);return;}
  vec2 img=project(uv);
  vec2 p=mirror(img);
  vec3 base=texture(source,p).rgb;
  vec3 fx=texture(processed,uv).rgb;
  // An experimental proxy for the unavailable upstream alpha flags:
  // the projected image bounds define the editable border, the brush supplies semantic coverage.
  vec2 d=min(img,1.0-img)*view*zoom;
  float dist=min(d.x,d.y)-inset*radius;
  dist+=mesh*30.0*sin(18.0*img.x+meshTime)*cos(16.0*img.y-meshTime);
  float treatment=feather>0.0 ? 1.0-smoothstep(-2.0*feather,2.0*feather,dist) : step(dist,0.0);
  if(useFlags==1) treatment=edge(img)>=0.0 ? texture(treatmentMap,img).r : 1.0;
  float protect=edge(img)>=0.0 ? texture(semantic,img).r : 0.0;
  float weight=treatment*(1.0-protect);
  if (scope==1) weight=1.0-protect;
  if (scope==2) {
    float m=1.0-treatment;
    weight=1.0-border(img)*(m+protect-m*protect);
  }
  vec3 rgb=mix(base,fx,weight);
  if(mode==1 && uv.x<split) rgb=base;
  if(mode==2) {
    rgb=mix(base*0.66,vec3(0.65,0.37,1),weight*0.8);
    rgb=mix(rgb,vec3(0.18,0.95,0.66),protect*0.8);
  }
  if(mode==3) rgb=vec3(weight);
  color=vec4(rgb,1);
}`;

class Renderer {
  constructor(canvas) {
    const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,preserveDrawingBuffer:true});
    if(!gl) throw Error("需要 WebGL 2，请在启用硬件加速的 Safari 或 Chrome 中打开。");
    this.gl=gl;
    this.canvas=canvas;
    this.shade=this.program(shadeSource);
    this.gaussian=this.program(blurSource);
    this.compose=this.program(compositeSource);
    this.buffers={};
    this.textures={};
    this.memo={};
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.disable(gl.DITHER);
    for(const key of ["image","brush","dest","flags","softFlags","scratch","softMask","layer","pre","preDest","post"]) {
      const tex=gl.createTexture();
      this.textures[key]=tex;
      gl.bindTexture(gl.TEXTURE_2D,tex);
      for(const attr of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,attr,gl.CLAMP_TO_EDGE);
      for(const attr of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,attr,gl.LINEAR);
      if(!["image","brush","dest","flags"].includes(key)) {
        const buffer=gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
        this.buffers[key]=buffer;
      }
    }
  }
  program(fragment) {
    const gl=this.gl, program=gl.createProgram();
    for(const [kind,code] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,code);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const uniforms=[];
    for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
      const {name,type}=gl.getActiveUniform(program,i);
      uniforms.push({name,type,loc:gl.getUniformLocation(program,name)});
    }
    return {program,uniforms};
  }
  resize(w,h) {
    const gl=this.gl;
    this.canvas.width=w;
    this.canvas.height=h;
    gl.viewport(0,0,w,h);
    this.view=[w*1080/Math.max(w,h),h*1080/Math.max(w,h)];
    for(const name in this.buffers) {
      gl.bindTexture(gl.TEXTURE_2D,this.textures[name]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    }
    this.memo={};
  }
  upload(key,image) {
    const gl=this.gl;
    gl.bindTexture(gl.TEXTURE_2D,this.textures[key]);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    delete this.memo[key];
  }
  draw(pass,out,values) {
    const gl=this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.buffers[out]||null);
    gl.useProgram(pass.program);
    let unit=0;
    for(const {name,type,loc} of pass.uniforms) {
      const value=values[name];
      if(type===gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,this.textures[value]);
        gl.uniform1i(loc,unit++);
      } else if(type===gl.INT) gl.uniform1i(loc,value);
      else if(type===gl.FLOAT_VEC2) gl.uniform2fv(loc,value);
      else gl.uniform1f(loc,value);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  blur(input,out,sigma) {
    if(sigma<0.25) return input;
    if(input!=="layer" && this.memo[input]===sigma) return out;
    this.draw(this.gaussian,"scratch",{source:input,sigma,axis:[1/this.canvas.width,0]});
    this.draw(this.gaussian,out,{source:"scratch",sigma,axis:[0,1/this.canvas.height]});
    this.memo[input]=sigma;
    return out;
  }
  render(c,p,time,frame) {
    const density=this.canvas.width/this.view[0];
    const raw=p*c.blurRadius;
    const radius=Math.max(0,raw<1?raw:Math.max(raw,c.minBlurRadius));
    const sigma=radius*c.sigmaScale*density;
    const semantic=frame.painted ? this.blur("brush","softMask",c.semanticMaskBlurRadius*density) : "brush";
    const treatmentMap=frame.hasFlags ? this.blur("flags","softFlags",c.maskBlurRadius*density) : "brush";
    const common={view:this.view,semantic,zoom:c.zoom,shift:[c.x,c.y],angle:c.angle*Math.PI/180,
      tilt:c.tilt,mirrorScale:c.mirrorExtensionScale,borderWidth:c.chromaticFringingPortalBorderWidth};
    const before=c.order===1;
    const source=before?this.blur("image","pre",sigma):"image";
    let target=source;
    if(frame.hasTarget) target=before?this.blur("dest","preDest",sigma):"dest";
    const fade=c.crossfade*c.crossfade*(3-2*c.crossfade);
    this.draw(this.shade,"layer",{...common,source,target,fade,phase:time.phase,
      strength:p*c.distortionStrength,grain:c.distortionGrainScale,intensity:p*c.chromaticFringingIntensity,
      saturation:1+p*(c.saturation-1),exponent:-Math.log2(Math.max(.5+p*(c.bias-.5),1e-5))});
    const processed=before?"layer":this.blur("layer","post",sigma);
    this.draw(this.compose,null,{...common,source:"image",processed,radius,treatmentMap,useFlags:frame.hasFlags?1:0,scope:c.scope,
      feather:c.maskBlurRadius,inset:c.maskInsetPerBlurRadius,mesh:c.meshEnabled?c.maskMeshAmplitude:0,
      meshTime:time.mesh,split:frame.split,mode:frame.mode});
  }
}
