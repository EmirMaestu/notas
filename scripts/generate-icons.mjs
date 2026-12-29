// Genera todos los íconos de la app a partir de assets/icon/*.svg. Correr: node scripts/generate-icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const full = readFileSync('assets/icon/icon-full.svg', 'utf8');
const simple = readFileSync('assets/icon/icon-simple.svg', 'utf8');

const tilde = full.match(/<path d="([^"]+)"/)[1];

// Fondo a sangre (sin esquinas redondeadas): para íconos que el sistema recorta con su propia máscara
// (Android "maskable", iOS). `scale` deja el dibujo dentro de la zona segura.
function fullBleed(scale) {
  const pad = (48 * (1 - scale)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#163300"/>
  <path transform="translate(${pad} ${pad}) scale(${scale})" d="${tilde}" fill="#9fe870"/></svg>`;
}

const png = (svg, size) => sharp(Buffer.from(svg), { density: 900 }).resize(size, size).png().toBuffer();

// ICO con imágenes PNG embebidas (formato admitido por todos los navegadores actuales).
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

mkdirSync('public/icons', { recursive: true });

writeFileSync('src/app/icon.svg', simple);
writeFileSync('src/app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(simple, size) })))));
writeFileSync('src/app/apple-icon.png', await png(fullBleed(1), 180));
writeFileSync('public/icons/icon-192.png', await png(full, 192));
writeFileSync('public/icons/icon-512.png', await png(full, 512));
writeFileSync('public/icons/maskable-512.png', await png(fullBleed(0.86), 512));

// Badge de las notificaciones (Android lo pinta como silueta): solo el tilde blanco sobre transparente.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 8 32 32"><path d="${tilde}" fill="#FFFFFF"/></svg>`;
writeFileSync('public/icons/badge-96.png', await png(badge, 96));

console.log('íconos generados');
