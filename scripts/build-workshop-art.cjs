// Regenerate the distribution artwork from the owner's sign and its hand-traced vector.
// Run from the project root: node scripts/build-workshop-art.cjs
const fs = require('node:fs/promises');
const sharp = require('sharp');
const images = 'public/images/';
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);

async function main() {
  const vector = await fs.readFile(images + 'workshop-mark.svg', 'utf8');
  const paths = vector.slice(vector.indexOf('<g'), vector.lastIndexOf('</svg>'));
  const negative = paths.replaceAll('#184737', '#f9eed1').replaceAll('#81652e', '#e7b775').replaceAll('#497348', '#bfd096');
  // Perspective-correct the inner face of the physical sign, then print its
  // actual raised letters in two inks. Locally sampled paper removes the blue cast.
  const { data, info } = await sharp(images + 'new banner .jpg').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = 1060, h = 162, paper = [246, 238, 217], ink = [19, 58, 46];
  const plate = Buffer.alloc(w * h * 3);
  function sample(x, y) {
    const u = x / w, v = y / h;
    const sx = 164 + 1060*u + v*(-2 + 8*u), sy = 349 - 10*u + v*(168 - 2*u);
    const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx-ix, fy = sy-iy;
    const at = (dx,dy) => data[((iy+dy)*info.width+ix+dx)*info.channels+1];
    return (at(0,0)*(1-fx)+at(1,0)*fx)*(1-fy)+(at(0,1)*(1-fx)+at(1,1)*fx)*fy;
  }
  for (let x=0; x<w; x++) {
    const whites = [-18,-9,0,9,18].flatMap(dx => [3, h-5].map(y => sample(Math.max(0, Math.min(w-1,x+dx)), y))).sort((a,b)=>a-b);
    for (let y=0; y<h; y++) {
      const depth = Math.max(0, Math.min(1, (whites[6] - sample(x,y) - 7) / (whites[6] * .72)));
      for (let c=0; c<3; c++) plate[(y*w+x)*3+c] = Math.round(paper[c] + depth*(ink[c]-paper[c]));
    }
  }
  const photograph = await sharp(plate, {raw:{width:w,height:h,channels:3}}).png().toBuffer();
  const contours = Array.from({length:20}, (_,i) => `<path d="M${822+i*16} -28 C${952+i*12} 78 ${803+i*13} 193 ${929+i*14} 257 S${1035+i*15} 322 ${1019+i*18} 403"/>`).join('');
  const front = svg(1200,630, `
    <defs><linearGradient id="forest" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#143d31"/><stop offset="1" stop-color="#225640"/></linearGradient><clipPath id="top"><rect width="1200" height="389"/></clipPath></defs>
    <rect width="1200" height="630" fill="#f6eed9"/><rect width="1200" height="389" fill="url(#forest)"/>
    <g clip-path="url(#top)" fill="none" stroke="#99b28b" stroke-opacity=".22" stroke-width="1.4">${contours}</g>
    <g font-family="sans-serif" font-size="19" letter-spacing="4" font-weight="600" fill="#edd5a6">
      <text x="65" y="58">THE WORKSHOP IMPRINT</text><text x="1136" y="58" text-anchor="end">AA / ET</text>
    </g>
    <path d="M65 80H1135" stroke="#a4af8d" stroke-opacity=".65"/>
    <g transform="translate(73 111) scale(1.53)">${negative}</g>
    <path d="M292 121V337" stroke="#aec0a2" stroke-opacity=".45"/>
    <g fill="#fff6df" font-family="Georgia, 'DejaVu Serif', serif" font-size="96"><text x="334" y="213">Green</text><text x="331" y="306" font-style="italic">Packaging</text></g>
    <g font-family="sans-serif" font-weight="600" font-size="18" letter-spacing="3.7" fill="#e7c693"><text x="337" y="346">ADDIS ABABA · ETHIOPIA</text></g>
    <g fill="#68562f" font-family="sans-serif" font-size="16" font-weight="600" letter-spacing="3"><text x="66" y="427">FROM THE FACTORY SIGN</text></g>
    <path d="M410 422H1135" stroke="#9f9171"/><path d="M50 451v-11h12 M1138 440h12v11 M50 592v12h12 M1138 604h12v-12" stroke="#918467" stroke-width="2" fill="none"/>
  `);
  const banner = await sharp(front).composite([{input:photograph,left:70,top:441}]).png().toBuffer();
  await Promise.all([
    sharp(banner).webp({quality:91}).toFile(images+'workshop-banner.webp'),
    sharp(banner).jpeg({quality:91,mozjpeg:true}).toFile(images+'workshop-share.jpg'),
  ]);
  const tile = svg(512,512,`<rect width="512" height="512" rx="84" fill="#f6eed9"/><g transform="translate(98 40) scale(2.78)">${paths}</g>`);
  const icon = await sharp(tile).png().toBuffer();
  const apple = await sharp(tile).flatten({background:'#f6eed9'}).resize(180,180).png().toBuffer();
  const sizes = [16,32,48,64], frames = await Promise.all(sizes.map(n=>sharp(tile).resize(n,n).png().toBuffer()));
  const table = Buffer.alloc(6 + frames.length*16); table.writeUInt16LE(1,2); table.writeUInt16LE(frames.length,4);
  let offset=table.length;
  frames.forEach((frame,i)=>{const pos=6+i*16;table[pos]=table[pos+1]=sizes[i];table.writeUInt16LE(1,pos+4);table.writeUInt16LE(32,pos+6);table.writeUInt32LE(frame.length,pos+8);table.writeUInt32LE(offset,pos+12);offset+=frame.length;});
  await Promise.all([
    fs.writeFile('src/app/icon.png',icon),
    fs.writeFile('src/app/apple-icon.png',apple), fs.writeFile('public/apple-touch-icon.png',apple),
    fs.writeFile('public/favicon.ico',Buffer.concat([table,...frames])),
  ]);
}
main().catch(err => { console.error(err); process.exitCode=1; });
