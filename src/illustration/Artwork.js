// 部分 JPEG 的 HTTP 响应正常结束，浏览器也能 decode()，但未收到的扫描行仍是透明黑。
// 先用编解码格式的结束标记检查收到的文件，再把完整的本地 Blob 交给浏览器原生解码。
const invalid = () => new Error("插画文件不完整或格式不受支持");
const word = (b, i) => String.fromCharCode(...b.subarray(i, i + 4));
const u32 = (b, i) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(i);
const pngEnd = [0,0,0,0,73,69,78,68,174,66,96,130];

function jpegEnd(b) {
  // 兼容主图后附有数据的 JPEG。按段长度跳过 EXIF 中缩略图自己的结束标记。
  let i = 2, scan = false;
  while (i < b.length) {
    if (b[i++] !== 255) { if (scan) continue; return false; }
    while (b[i] === 255) ++i;
    const tag = b[i++];
    if (tag === 217) return scan;
    if (tag === 0 || tag === 1 || (tag >= 208 && tag <= 215)) continue;
    if (i + 2 > b.length) return false;
    const n = (b[i] << 8) | b[i+1];
    if (n < 2 || i + n > b.length) return false;
    if (tag === 218) scan = true;
    i += n;
  }
  return false;
}

export async function artworkType(blob) {
  if (blob.size < 12) throw invalid();
  const [h, t] = await Promise.all([blob.slice(0,32),blob.slice(-12)].map(async part =>
    new Uint8Array(await part.arrayBuffer())));
  if (h[0] === 255 && h[1] === 216) {
    if (t[10] === 255 && t[11] === 217 || jpegEnd(new Uint8Array(await blob.arrayBuffer()))) return "image/jpeg";
  } else if (h[0] === 137 && word(h,1) === "PNG\r" && h[5] === 10 && h[6] === 26 && h[7] === 10) {
    if (pngEnd.every((v,i) => t[i] === v)) return "image/png";
    const b = new Uint8Array(await blob.arrayBuffer());
    for (let i = 8; i + 12 <= b.length; i += 12 + u32(b,i)) {
      if (pngEnd.every((v,j) => b[i+j] === v)) return "image/png";
    }
  } else if (word(h,0) === "RIFF" && word(h,8) === "WEBP") {
    const n = new DataView(h.buffer).getUint32(4,true);
    if (n >= 12 && n + 8 <= blob.size) return "image/webp";
  } else if (word(h,0) === "GIF8") {
    if (t[11] === 59) return "image/gif";
    // 少数导出器在 trailer 后写入填充。沿扩展和帧子块读取，不能把像素中的 0x3b 当结束。
    const b=new Uint8Array(await blob.arrayBuffer());
    let i=13+(b[10]&128?3*(2<<(b[10]&7)):0);
    while(i<b.length) {
      const tag=b[i++];
      if(tag===59) return "image/gif";
      if(tag===33) i++;
      else if(tag===44 && i+9<=b.length) {
        const packed=b[i+8]; i+=10+(packed&128?3*(2<<(packed&7)):0);
      } else break;
      while(i<b.length && b[i]) i+=1+b[i];
      i++;
    }
  } else if (word(h,4) === "ftyp") {
    // AVIF 使用 ISO BMFF，完整的顶层 box 必须都在响应范围内。品牌和图像项交给原生解码器。
    const b = new Uint8Array(await blob.arrayBuffer());
    let i = 0;
    while (i + 8 <= b.length) {
      let n = u32(b,i), header = 8;
      if (n === 1) {
        if (i + 16 > b.length || u32(b,i+8) !== 0) throw invalid();
        header = 16; n = u32(b,i+12);
      } else if (n === 0) n = b.length - i;
      if (n < header || n > b.length - i) throw invalid();
      i += n;
    }
    if (i === b.length) return "image/avif";
  }
  throw invalid();
}

function checkOpaqueJpeg(image) {
  const c = document.createElement("canvas");
  c.width = 16; c.height = 32;
  const ctx = c.getContext("2d", {willReadFrequently:true});
  if (!ctx) return; // 无 Canvas 的原生 img 后备仍执行文件完整性检查及 decode。
  ctx.drawImage(image,0,0,c.width,c.height);
  const rgba = ctx.getImageData(0,0,c.width,c.height).data;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) throw invalid();
}

const rejectedFiles = new Set();

export async function loadArtwork(src, image, signal, onProgress) {
  try {
    const metadata=await readArtwork(src,image,signal,onProgress);
    rejectedFiles.delete(src);
    return metadata;
  } catch (error) {
    if (!signal?.aborted) {
      // 内容损坏也可能带着 HTTP 200 和长缓存。下一次重新验证此 URL 必须取得新字节。
      rejectedFiles.add(src);
      if (rejectedFiles.size>32) rejectedFiles.delete(rejectedFiles.values().next().value);
    }
    throw error;
  }
}

async function readArtwork(src, image, signal, onProgress) {
  const response = await fetch(src, {signal, cache: rejectedFiles.has(src) ? "reload" : "default"});
  if (!response.ok || response.status === 206) throw invalid();
  onProgress?.();
  let blob;
  if (response.body && onProgress) {
    const reader = response.body.getReader(), chunks = [];
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        if (value.byteLength) { chunks.push(value); onProgress(); }
      }
      blob = new Blob(chunks);
    } finally { reader.releaseLock(); }
  } else blob = await response.blob();
  const type = await artworkType(blob);
  signal?.throwIfAborted();
  const url = URL.createObjectURL(blob.slice(0,blob.size,type));
  try {
    onProgress?.();
    image.src = url;
    await image.decode();
    signal?.throwIfAborted();
    if (!image.naturalWidth || !image.naturalHeight) throw invalid();
    if (type === "image/jpeg") checkOpaqueJpeg(image);
    return {src, width:image.naturalWidth, height:image.naturalHeight, ratio:image.naturalWidth/image.naturalHeight};
  } finally { URL.revokeObjectURL(url); }
}
