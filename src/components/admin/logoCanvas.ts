export type Crop = {
  shape: "square" | "round" | "circle";
  zoom: number;
  x: number;
  y: number;
  remove: boolean;
  tolerance: number;
  trim: boolean;
};

export const defaults: Crop = {
  shape: "square", zoom: 100, x: 0, y: 0, remove: false, tolerance: 32, trim: false,
};

function surface(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas;
}

export async function decodeLogo(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = surface(1);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}

// Flood from all four edges. A white detail enclosed in the emblem stays white.
export function prepareLogo(source: HTMLCanvasElement, remove: boolean, tolerance: number, trim: boolean) {
  const {width:w, height:h} = source;
  const canvas = surface(w);
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source,0,0);
  const image = ctx.getImageData(0,0,w,h);
  const px = image.data;
  if (remove) {
    const seen = new Uint8Array(w*h);
    const queue = new Uint32Array(w*h);
    let next = 0, end = 0;
    function add(i:number) {
      if (seen[i]) return;
      seen[i] = 1;
      const k = i*4;
      const distance = 255 - Math.min(px[k]!,px[k+1]!,px[k+2]!);
      if (px[k+3]! > 0 && distance > tolerance) {
        if (distance < tolerance + 18) px[k+3] = Math.round(px[k+3]! * (distance-tolerance)/18);
        return;
      }
      px[k+3] = 0;
      queue[end++] = i;
    }
    for (let x=0;x<w;x++) { add(x); add((h-1)*w+x); }
    for (let y=0;y<h;y++) { add(y*w); add(y*w+w-1); }
    while (next < end) {
      const i = queue[next++]!;
      if (i%w) add(i-1);
      if (i%w < w-1) add(i+1);
      if (i>=w) add(i-w);
      if (i+w<w*h) add(i+w);
    }
    ctx.putImageData(image,0,0);
  }
  let left=w, top=h, right=-1, bottom=-1;
  for (let i=0;i<w*h;i++) {
    if (px[i*4+3]! < 12) continue;
    const x=i%w,y=Math.floor(i/w);
    if (x<left) left=x;
    if (y<top) top=y;
    if (x>right) right=x;
    if (y>bottom) bottom=y;
  }
  if (right < 0) return null;
  return trim ? {canvas,left,top,width:right-left+1,height:bottom-top+1}
    : {canvas,left:0,top:0,width:w,height:h};
}

export function paint(target: HTMLCanvasElement, prepared: NonNullable<ReturnType<typeof prepareLogo>>, crop: Crop) {
  const n=target.width, ctx=target.getContext("2d")!;
  const {canvas,left,top,width,height}=prepared;
  const factor=n/Math.max(width,height)*crop.zoom/100;
  ctx.clearRect(0,0,n,n);
  ctx.save();
  ctx.beginPath();
  if (crop.shape==="circle") ctx.arc(n/2,n/2,n/2,0,Math.PI*2);
  else if (crop.shape==="round") ctx.roundRect(0,0,n,n,n*0.18);
  else ctx.rect(0,0,n,n);
  ctx.clip();
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(canvas,left,top,width,height,(n-factor*width)/2+n*crop.x/100,
    (n-factor*height)/2+n*crop.y/100,width*factor,height*factor);
  ctx.restore();
}

export async function exportLogo(source: NonNullable<ReturnType<typeof prepareLogo>>, crop: Crop) {
  for (const n of [960,768,640,512]) {
    const target=surface(n);
    paint(target,source,crop);
    const px=target.getContext("2d")!.getImageData(0,0,n,n).data;
    if (!px.some((alpha,i)=>i%4===3 && alpha>10)) throw new Error("Kadr jest pusty. Wyśrodkuj znak lub zmniejsz usuwanie tła.");
    const blob = await new Promise<Blob|null>(resolve=>target.toBlob(resolve,"image/png"));
    if (blob && blob.size<=2*1024*1024) return new File([blob],"znak-tnb.png",{type:"image/png"});
  }
  throw new Error("Nie udało się przygotować obrazu PNG.");
}
