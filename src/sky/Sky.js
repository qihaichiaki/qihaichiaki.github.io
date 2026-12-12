import {gridWidth, gridHeight} from "./Flow.js";

// 在网格顶点计算两层云的视差、内流和扰动。每个像素只查两次预绘纹理。
const vertex = `
  attribute vec2 uv;
  attribute vec3 wind;
  uniform vec2 pixel, gaze;
  uniform float time;
  varying vec2 farUV, nearUV;
  varying float heat;
  void main() {
    gl_Position = vec4(uv.x*2.-1., 1.-uv.y*2., 0., 1.);
    vec2 p = uv-.5;
    float a = sin(uv.y*9.+uv.x*6.+time*.32);
    float b = sin(uv.x*11.-uv.y*7.-time*.28+a*.83);
    float c = cos(uv.x*18.+uv.y*17.+time*.41+b);
    vec2 flow = vec2(a+b*.5, b+c*.52);
    vec2 rim = smoothstep(vec2(0.),vec2(.11),min(uv,1.-uv));
    vec2 d = pixel*wind.xy*rim;
    farUV = .5 + p*.965 - (.0048*flow + .006*gaze + .72*d);
    nearUV = .5 + p*.918 - (.014*flow.yx + .018*gaze + 1.25*d);
    heat = wind.z;
  }`;

const fragment = `
  precision mediump float;
  uniform sampler2D ribbon, veil;
  uniform float breath;
  varying vec2 farUV, nearUV;
  varying float heat;
  void main() {
    vec3 base = texture2D(ribbon, farUV).rgb;
    vec3 haze = texture2D(veil, nearUV).rgb;
    vec3 sky = base + (1.-base)*haze*breath;
    vec3 light = vec3(.20,.28,.54) + haze.bgr*.64 + base.rbg*.81;
    gl_FragColor = vec4(sky + (1.-sky)*light*heat, 1.);
  }`;

function renderer(canvas, images) {
  const gl = canvas.getContext("webgl", {alpha:false, antialias:false, depth:false, powerPreference:"low-power"});
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const uniform = key => gl.getUniformLocation(program,key);
  const pixel = uniform("pixel"), gaze = uniform("gaze"), time = uniform("time"), breath = uniform("breath");

  // 输出跟随云纹本身的分辨率，不在高分屏上重复放大同一份纹理。
  canvas.width = images[0].width;
  canvas.height = images[0].height;
  gl.viewport(0,0,canvas.width,canvas.height);
  for (const [i, image] of images.entries()) {
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.uniform1i(uniform(i ? "veil" : "ribbon"),i);
  }

  const coords = [], indices = [];
  for (let j=0; j<gridHeight; ++j) for (let i=0; i<gridWidth; ++i) {
    coords.push(i/(gridWidth-1),j/(gridHeight-1));
    if (!(i && j)) continue;
    const k = j*gridWidth+i, top = k-gridWidth;
    indices.push(top-1,top,k, top-1,k,k-1);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  function attribute(key, size, data, usage) {
    const location = gl.getAttribLocation(program,key);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,data,usage);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,size,gl.FLOAT,false,0,0);
  }
  attribute("uv",2,new Float32Array(coords),gl.STATIC_DRAW);
  attribute("wind",3,gridWidth*gridHeight*3*4,gl.DYNAMIC_DRAW);
  return (flow,t) => {
    gl.bufferSubData(gl.ARRAY_BUFFER,0,flow.field);
    gl.uniform2f(pixel,1/flow.width,1/flow.height);
    gl.uniform2f(gaze,flow.gazeX,flow.gazeY);
    gl.uniform1f(time,t);
    gl.uniform1f(breath,.65+.16*Math.sin(t*.39));
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  };
}

export function createSky(hero, invalidate, quiet = false) {
  const sky = document.createElement("div");
  sky.className = "clouds";
  sky.setAttribute("aria-hidden","true");
  hero.prepend(sky);
  const narrow = matchMedia("(max-width: 900px) and (orientation: portrait)");
  const horizon = !quiet && document.querySelector(".journal-sky");
  let job, draw, textures, last = -Infinity;

  // 无 WebGL 或上下文丢失时，保留同一对纹理。视差、余光和粒子仍响应指针。
  function layers(suspended) {
    const planes = textures.map((image,i) => {
      const c = document.createElement("canvas");
      c.className = i ? "veil" : "ribbon";
      c.width = image.width; c.height = image.height;
      c.getContext("2d")?.drawImage(image,0,0);
      return c;
    });
    sky.replaceChildren(...planes);
    // 保留对丢失上下文的画布的引用，等待浏览器派发恢复事件。
    if (suspended) {
      suspended.hidden = true;
      sky.append(suspended);
    }
    sky.dataset.render = "layers";
    draw = flow => {
      sky.style.translate = (flow.gazeX*.8)+"% "+(flow.gazeY*.6)+"%";
    };
  }

  function mount(canvas = document.createElement("canvas")) {
    draw = !quiet && renderer(canvas, textures);
    if (draw) {
      sky.dataset.render = "webgl";
      sky.style.translate = "";
      canvas.hidden = false;
      sky.replaceChildren(canvas);
      canvas.addEventListener("webglcontextlost", e => {
        e.preventDefault();
        if (canvas.parentNode === sky) layers(canvas);
      }, {once:true});
      canvas.addEventListener("webglcontextrestored", () => {
        if (textures && canvas.parentNode === sky) mount(canvas);
      }, {once:true});
    } else layers();
    last = -Infinity;
    invalidate();
  }

  function build() {
    if (!window.Worker || !window.OffscreenCanvas) return;
    job?.terminate();
    job = new Worker(new URL("./Clouds.js", import.meta.url), {type:"module"});
    job.onmessage = ({data}) => {
      textures?.forEach(t=>t.close());
      textures = data;
      // 下拉区只借用远景一次，无需再创建一套动画循环。
      if (horizon) {
        horizon.width = textures[0].width;
        horizon.height = textures[0].height;
        horizon.getContext("2d")?.drawImage(textures[0],0,0);
      }
      mount();
      job.terminate();
      job = null;
    };
    job.postMessage({small:narrow.matches, quiet});
  }
  build();
  narrow.addEventListener("change", build);
  return {
    paint(flow,t,enabled,force,constrained = false) {
      // 插画渲染吃紧时只降低云纹刷新频率，指针和星点仍然逐帧推进。
      const interval = constrained ? .040 : flow.active ? 0 : .032;
      if (!draw || (!force && (!enabled || t-last < interval))) return;
      draw(flow,t);
      last = t;
      if (!sky.classList.contains("ready")) sky.classList.add("ready");
    },
    pause(paused) { sky.toggleAttribute("data-paused", paused); },
    dispose() {
      job?.terminate();
      narrow.removeEventListener("change",build);
      textures?.forEach(t=>t.close());
      textures = null;
      sky.remove();
    }
  };
}
