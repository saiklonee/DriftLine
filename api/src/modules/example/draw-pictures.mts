// Draws the avatars of the example people and the logos of the example workspace, and saves
// them as pictures.ts. They are simple drawings, so no photo of a real person is used. Run it
// again after changing a drawing: npx tsx api/src/modules/example/draw-pictures.mts
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

type Person = { background: string; skin: string; hair: string; clothes: string; style: string };

/** A face and shoulders. `style` picks the hair and what else the person wears. */
function avatar({ background, skin, hair, clothes, style }: Person) {
  const longHair = `<path d="M34 62 Q32 26 64 24 Q96 26 94 62 L98 110 L30 110 Z" fill="${hair}"/>`;
  const bun = `<circle cx="64" cy="22" r="13" fill="${hair}"/>`;
  const top = {
    long: `<path d="M38 56 Q40 30 64 30 Q88 30 90 56 Q78 40 64 42 Q50 40 38 56 Z" fill="${hair}"/>`,
    short: `<path d="M38 54 Q38 26 64 26 Q90 26 90 54 Q86 40 70 38 Q56 44 38 54 Z" fill="${hair}"/>`,
    bun: `<path d="M38 56 Q40 30 64 30 Q88 30 90 56 Q76 40 64 41 Q52 40 38 56 Z" fill="${hair}"/>`,
  }[style === 'bun' ? 'bun' : style === 'short' ? 'short' : 'long'];
  const glasses =
    style === 'short'
      ? `<g fill="none" stroke="#2b2b33" stroke-width="2.5"><circle cx="54" cy="60" r="7"/><circle cx="74" cy="60" r="7"/><path d="M61 60 H67"/></g>`
      : '';
  const beard =
    style === 'short' ? `<path d="M46 66 Q48 86 64 88 Q80 86 82 66 Q80 80 64 82 Q48 80 46 66 Z" fill="${hair}" opacity="0.55"/>` : '';
  const earrings = style === 'long' ? `<circle cx="41" cy="70" r="3" fill="#e8b84a"/><circle cx="87" cy="70" r="3" fill="#e8b84a"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
    <rect width="128" height="128" fill="${background}"/>
    ${style === 'long' ? longHair : ''}${style === 'bun' ? bun : ''}
    <path d="M20 128 Q24 96 64 94 Q104 96 108 128 Z" fill="${clothes}"/>
    <rect x="56" y="80" width="16" height="18" rx="6" fill="${skin}"/>
    <ellipse cx="64" cy="60" rx="25" ry="29" fill="${skin}"/>
    ${beard}${top}${earrings}
    <circle cx="54" cy="60" r="2.6" fill="#2b2b33"/><circle cx="74" cy="60" r="2.6" fill="#2b2b33"/>
    ${glasses}
    <path d="M56 74 Q64 80 72 74" fill="none" stroke="#7a3f33" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`;
}

/** A white sign on a background of two colours. */
function logo(from: string, to: string, sign: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
    <rect width="128" height="128" fill="url(#g)"/>
    <g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${sign}</g>
  </svg>`;
}

const drawings = {
  ananya: avatar({ background: '#f6d9c4', skin: '#b97a56', hair: '#1f1a1c', clothes: '#c2410c', style: 'long' }),
  rohan: avatar({ background: '#cfe3f5', skin: '#a86b4c', hair: '#2a2220', clothes: '#1e40af', style: 'short' }),
  kavya: avatar({ background: '#e4dcf7', skin: '#c48a64', hair: '#3a2a24', clothes: '#0f766e', style: 'bun' }),
  // A saffron flower: "kesar" is saffron.
  kesar: logo('#f59e0b', '#c2410c', `<g fill="#fff" stroke="none">
    ${[0, 60, 120, 180, 240, 300].map((turn) => `<ellipse cx="64" cy="40" rx="11" ry="22" transform="rotate(${turn} 64 64)"/>`).join('')}
    </g><circle cx="64" cy="64" r="9" fill="#c2410c" stroke="none"/>`),
  // A shopping bag.
  shop: logo('#14b8a6', '#0f766e', `<path d="M34 48 H94 L88 100 H40 Z"/><path d="M50 48 V40 Q50 28 64 28 Q78 28 78 40 V48"/>`),
  // A stall with a roof.
  fair: logo('#8b5cf6', '#5b21b6', `<path d="M26 54 L40 32 H88 L102 54 Z"/><path d="M34 54 V98 M94 54 V98 M26 98 H102"/><path d="M52 98 V74 H76 V98"/>`),
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 128, height: 128 } });
const pictures: Record<string, string> = {};
for (const [name, svg] of Object.entries(drawings)) {
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  const png = await page.locator('svg').screenshot({ type: 'png' });
  pictures[name] = `data:image/png;base64,${png.toString('base64')}`;
}
await browser.close();

const lines = Object.entries(pictures).map(([name, data]) => `  ${name}: '${data}',`);
writeFileSync(
  new URL('./pictures.ts', import.meta.url),
  `// Made by draw-pictures.mts. Do not change this file by hand.\n\nexport const pictures = {\n${lines.join('\n')}\n};\n`,
);
console.log(Object.entries(pictures).map(([name, data]) => `${name}: ${data.length} characters`).join('\n'));
