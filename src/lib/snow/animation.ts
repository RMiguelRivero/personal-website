type Flake = {
  x: number;
  y: number;
  radius: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
  angle: number;
  spin: number;
  layer: number;
};

export type SnowShape = 'dot' | 'icon';

const ICON_URL = '/icons/snowflake.svg';
const ICON_SCALE = 5;
const SPRITE_SIZE = 64;
const FLAKE_AREA = 20000;
const MAX_FLAKES = 80;

/** Icon flakes only: most stay sharp, a few are nearer, so bigger, blurrier, fainter and faster. */
const LAYERS = [
  { share: 0.7, blur: 0, scale: 0.8, alpha: 1, speed: 1 },
  { share: 0.2, blur: 4, scale: 1.4, alpha: 0.6, speed: 1.3 },
  { share: 0.1, blur: 8, scale: 2.0, alpha: 0.4, speed: 1.6 },
];

const pickLayer = () => {
  let roll = Math.random();
  for (const [index, { share }] of LAYERS.entries()) {
    roll -= share;
    if (roll < 0) return index;
  }
  return 0;
};

const spriteSpan = (layer: number) => SPRITE_SIZE + 4 * LAYERS[layer].blur;

export function letItSnow(
  canvas: HTMLCanvasElement,
  toggle: HTMLButtonElement | null,
  shape: SnowShape = 'dot',
) {
  const context = canvas.getContext('2d');
  if (!context) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let flakes: Flake[] = [];
  let width = 0;
  let height = 0;
  let colour = '';
  let frame = 0;
  let lastTime = 0;
  let enabled = true;
  let ratio = 1;
  let icon: HTMLImageElement | null = null;
  let sprites: HTMLCanvasElement[] = [];

  const makeFlake = (y: number, layer: number): Flake => {
    const depth = shape === 'icon' ? LAYERS[layer] : LAYERS[0];
    return {
      x: Math.random() * width,
      y,
      radius: (1 + Math.random() * 2.5) * depth.scale,
      speed: (20 + Math.random() * 40) * depth.speed,
      drift: 10 + Math.random() * 20,
      phase: Math.random() * Math.PI * 2,
      alpha: (0.3 + Math.random() * 0.5) * depth.alpha,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.2,
      layer,
    };
  };

  const resize = () => {
    ratio = devicePixelRatio || 1;
    width = innerWidth;
    height = innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.min(MAX_FLAKES, Math.round((width * height) / FLAKE_AREA));
    flakes = Array.from({ length: count }, () =>
      makeFlake(Math.random() * height, shape === 'icon' ? pickLayer() : 0),
    ).sort((a, b) => a.layer - b.layer);
  };

  const tintSprites = () => {
    if (!icon) return;
    const size = Math.ceil(SPRITE_SIZE * ratio);
    const tinted = document.createElement('canvas');
    tinted.width = size;
    tinted.height = size;
    const tintedContext = tinted.getContext('2d');
    if (!tintedContext) return;
    tintedContext.drawImage(icon, 0, 0, size, size);
    tintedContext.globalCompositeOperation = 'source-in';
    tintedContext.fillStyle = colour;
    tintedContext.fillRect(0, 0, size, size);

    sprites = LAYERS.map(({ blur }, layer) => {
      const sprite = document.createElement('canvas');
      sprite.width = Math.ceil(spriteSpan(layer) * ratio);
      sprite.height = sprite.width;
      const spriteContext = sprite.getContext('2d');
      if (spriteContext) {
        spriteContext.filter = blur ? `blur(${blur * ratio}px)` : 'none';
        spriteContext.drawImage(tinted, 2 * blur * ratio, 2 * blur * ratio);
      }
      return sprite;
    });
  };

  const readColour = () => {
    colour = getComputedStyle(canvas).color;
    tintSprites();
  };

  const drawDot = (flake: Flake, x: number) => {
    context.beginPath();
    context.arc(x, flake.y, flake.radius, 0, Math.PI * 2);
    context.fill();
  };

  const drawIcon = (flake: Flake, x: number) => {
    const image = sprites[flake.layer];
    const size = (flake.radius * ICON_SCALE * spriteSpan(flake.layer)) / SPRITE_SIZE;
    const cos = Math.cos(flake.angle) * ratio;
    const sin = Math.sin(flake.angle) * ratio;
    context.setTransform(cos, sin, -sin, cos, x * ratio, flake.y * ratio);
    context.drawImage(image, -size / 2, -size / 2, size, size);
  };

  const draw = (time: number) => {
    const seconds = Math.min((time - lastTime) / 1000, 0.1);
    lastTime = time;
    context.clearRect(0, 0, width, height);
    context.fillStyle = colour;
    const icons = shape === 'icon' && sprites.length > 0;
    const reach = icons
      ? (flake: Flake) => flake.radius * ICON_SCALE
      : (flake: Flake) => flake.radius;
    for (const flake of flakes) {
      flake.y += flake.speed * seconds;
      flake.phase += seconds;
      flake.angle += flake.spin * seconds;
      const x = flake.x + Math.sin(flake.phase) * flake.drift;
      if (flake.y - reach(flake) > height) {
        Object.assign(flake, makeFlake(-reach(flake), flake.layer));
      }
      context.globalAlpha = flake.alpha;
      if (icons) drawIcon(flake, x);
      else if (shape === 'dot') drawDot(flake, x);
    }
    if (icons) context.setTransform(ratio, 0, 0, ratio, 0, 0);
    frame = requestAnimationFrame(draw);
  };

  const start = () => {
    if (!canvas.hidden) return;
    canvas.hidden = false;
    resize();
    readColour();
    frame = requestAnimationFrame((time) => {
      lastTime = time;
      draw(time);
    });
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    canvas.hidden = true;
  };

  const sync = () => {
    if (toggle) {
      toggle.hidden = reducedMotion.matches;
      toggle.setAttribute('aria-pressed', String(enabled));
    }
    if (enabled && !reducedMotion.matches) start();
    else stop();
  };

  if (shape === 'icon') {
    const image = new Image();
    image.src = ICON_URL;
    image
      .decode()
      .then(() => {
        icon = image;
        tintSprites();
      })
      .catch(() => {});
  }

  toggle?.addEventListener('click', () => {
    enabled = !enabled;
    sync();
  });
  addEventListener('resize', () => !canvas.hidden && resize());
  new MutationObserver(readColour).observe(document.documentElement, {
    attributeFilter: ['data-theme'],
  });
  reducedMotion.addEventListener('change', sync);
  sync();
}
