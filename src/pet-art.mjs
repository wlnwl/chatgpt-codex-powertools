import { readFileSync } from 'node:fs';

const EYE_INK = {
  rabbit: '#50374d',
  fox: '#402a35',
  duck: '#4b351f',
  robot: '#aaf7cc',
  octopus: '#34264c',
};
const EXPRESSIONS = ['blink', 'happy', 'love', 'startled', 'dizzy'];
const PIXEL_PETS = ['powertools-cat', 'powertools-clawd'];
let cachedPetArtCss;

function expressionEye({ centerX, centerY, radiusX, radiusY }, ink, expression) {
  const left = centerX - radiusX;
  const right = centerX + radiusX;
  const top = centerY - radiusY;
  const bottom = centerY + radiusY;
  const stroke = `fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"`;

  switch (expression) {
    case 'blink':
      return `<path d="M${left} ${centerY}H${right}" ${stroke}/>`;
    case 'happy':
      return `<path d="M${left} ${centerY + 2}Q${centerX} ${top - 2} ${right} ${centerY + 2}" ${stroke}/>`;
    case 'love':
      return `<path d="M${centerX} ${bottom}C${left - 5} ${centerY} ${left - 1} ${top - 6} ${centerX} ${top + 1}C${right + 1} ${top - 6} ${right + 5} ${centerY} ${centerX} ${bottom}Z" fill="#ed6398" stroke="none"/>`;
    case 'startled':
      return `<ellipse cx="${centerX}" cy="${centerY}" rx="${radiusX + 1.2}" ry="${radiusY + 2}" fill="${ink}" stroke="none"/><circle cx="${centerX - 1}" cy="${centerY - 2}" r="1.8" fill="#fff" stroke="none"/>`;
    case 'dizzy':
      return `<path d="M${left} ${top + 1}L${right} ${bottom - 1}M${right} ${top + 1}L${left} ${bottom - 1}" ${stroke}/>`;
  }
}

function applyExpression(svg, pet, expression) {
  // The original fox has separate white highlights over the neutral eyes.
  // Remove them when the eye shapes are replaced, so they do not float above a blink.
  if (pet === 'fox') svg = svg.replace(/<g fill="#fff" stroke="none">(?:<circle [^>]+\/>){2}<\/g>/, '');

  return svg.replace(/<(ellipse|rect) class="eye" ([^>]+)\/>/g, (_match, shape, attributes) => {
    const numbers = Object.fromEntries(
      [...attributes.matchAll(/\b(cx|cy|rx|ry|x|y|width|height)="([\d.]+)"/g)]
        .map(([, name, value]) => [name, Number(value)]),
    );
    const eye = shape === 'ellipse'
      ? { centerX: numbers.cx, centerY: numbers.cy, radiusX: numbers.rx, radiusY: numbers.ry }
      : {
          centerX: numbers.x + numbers.width / 2,
          centerY: numbers.y + numbers.height / 2,
          radiusX: numbers.width / 2,
          radiusY: numbers.height / 2,
        };
    return expressionEye(eye, EYE_INK[pet], expression);
  });
}

function imageUrl(svg) {
  const base64 = Buffer.from(svg, 'utf8').toString('base64');
  return `url("data:image/svg+xml;base64,${base64}")`;
}

function artRule(selector, svg) {
  return `${selector} { --ccp-pet-art: ${imageUrl(svg)}; }`;
}

function pixelArtSvg(width, height, palette, frames) {
  const paths = Object.fromEntries(Object.keys(palette).map(key => [key, []]));
  for (const [frameIndex, rows] of frames.entries()) {
    for (const [rowIndex, row] of rows.entries()) {
      const y = frameIndex * height + rowIndex;
      for (let x = 0; x < width;) {
        const key = row[x];
        let end = x + 1;
        while (end < width && row[end] === key) end++;
        if (key !== '.') {
          const length = end - x;
          paths[key].push(`M${x} ${y}h${length}v1h-${length}z`);
        }
        x = end;
      }
    }
  }
  const marks = Object.entries(palette)
    .filter(([key]) => paths[key].length > 0)
    .map(([key, color]) => `<path fill="${color}" d="${paths[key].join('')}"/>`)
    .join('');
  const stripHeight = height * frames.length;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${stripHeight}" width="${width * 3}" height="${stripHeight * 3}" shape-rendering="crispEdges">${marks}</svg>`;
}

function pixelClip(petId, clipId, clip, position) {
  const name = `ccp-${petId}-${clipId}`;
  const keyframes = [];
  for (const [i, frame] of clip.frames.entries()) {
    if (frame === clip.frames[i - 1]) continue;
    keyframes.push(`${i / clip.frames.length * 100}% { background-position: center ${position(frame)}; }`);
  }
  keyframes.push(`100% { background-position: center ${position(clip.frames.at(-1))}; }`);
  const delay = clipId === 'idle' ? 'var(--ccp-pet-idle-delay, 0ms) ' : '';
  const iteration = clip.loop ? 'infinite' : '1';
  return {
    animation: `${name} ${clip.frames.length * clip.frameMs}ms step-end ${delay}${iteration} both`,
    keyframes: `@keyframes ${name} { ${keyframes.join(' ')} }`,
  };
}

function buildPixelPetRules(petId) {
  const { width, height, palette, frames, clips } = JSON.parse(
    readFileSync(new URL(`./injected/pets/${petId}.json`, import.meta.url), 'utf8'),
  );
  const selector = `.ccp-winter-cat[data-pet="${petId}"]`;
  const frameKeys = Object.keys(frames);
  const frameIndices = Object.fromEntries(frameKeys.map((key, index) => [key, index]));
  // CSS percentages move the image over its excess height, so all frame positions
  // are fractions of N−1 instead of N.
  const position = key => `${frameIndices[key] / (frameKeys.length - 1) * 100}%`;
  const strip = imageUrl(pixelArtSvg(width, height, palette, Object.values(frames)));
  const rules = [
    `${selector} { --ccp-pet-strip: ${strip}; --ccp-pet-strip-size: ${frameKeys.length * 100}%; --ccp-pet-aspect-ratio: ${width} / ${height}; }`,
  ];
  for (const [clipId, clip] of Object.entries(clips)) {
    const active = clipId === 'idle' ? selector : `${selector}[data-expression="${clipId}"]`;
    const frame = Object.hasOwn(frames, clipId) ? clipId : clip.frames[0];
    const { animation, keyframes } = pixelClip(petId, clipId, clip, position);
    rules.push(`${active} { --ccp-pet-frame: ${position(frame)}; --ccp-pet-animation: ${animation}; }`, keyframes);
  }
  for (const direction of ['left', 'right']) {
    rules.push(`${selector}:not([data-expression])[data-pet-look="${direction}"] { --ccp-pet-frame: ${position(`look-${direction}`)}; --ccp-pet-animation: none; }`);
  }
  return rules;
}

export function buildPetArtCss() {
  if (cachedPetArtCss) return cachedPetArtCss;
  const rules = [];
  for (const pet of Object.keys(EYE_INK)) {
    const svg = readFileSync(new URL(`./injected/pets/${pet}.svg`, import.meta.url), 'utf8');
    const selector = `.ccp-winter-cat[data-pet="${pet}"]`;
    rules.push(artRule(selector, svg));
    for (const expression of EXPRESSIONS) {
      rules.push(artRule(`${selector}[data-expression="${expression}"]`, applyExpression(svg, pet, expression)));
    }
  }
  for (const petId of PIXEL_PETS) rules.push(...buildPixelPetRules(petId));
  cachedPetArtCss = rules.join('\n');
  return cachedPetArtCss;
}
