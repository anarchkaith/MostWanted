import { createTimeline } from 'animejs';
import { Matrix4, Vector3 } from 'three';

const turn = Math.PI * 2;
const radius = 46;
const points = [];
for (let row = 1; row < 32; row++) {
  const latitude = row * Math.PI / 32;
  const count = Math.round(62 * Math.sin(latitude));
  for (let column = 0; column < count; column++) {
    points.push(new Vector3().setFromSphericalCoords(radius, latitude, turn * column / count));
  }
}

// Project only the scanner dots onto a small canvas, without a WebGL context or a permanent render loop.
export function mountScanner(canvas, sweep) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  const rotation = new Matrix4();
  const tilt = new Matrix4().makeRotationZ(-0.32).multiply(new Matrix4().makeRotationX(0.28));
  const point = new Vector3();
  const state = { angle: 0 };
  ctx.setTransform(2, 0, 0, 2, 160, 160);

  function draw() {
    ctx.clearRect(-80, -80, 160, 160);
    rotation.makeRotationY(state.angle).premultiply(tilt);
    ctx.fillStyle = '#ff534d';
    for (const position of points) {
      point.copy(position).applyMatrix4(rotation);
      const depth = (point.z + radius) / (2 * radius);
      ctx.globalAlpha = 0.09 + depth * depth * 0.78;
      const size = 0.65 + depth;
      ctx.fillRect(point.x, point.y, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.rotate(state.angle * 0.35 - 0.9);
    ctx.strokeStyle = '#ff7770bb';
    ctx.beginPath();
    ctx.ellipse(0, 0, 65, 21, 0, 0, turn);
    ctx.stroke();
    ctx.fillStyle = '#ffddd4';
    ctx.fillRect(62, -3, 6, 6);
    ctx.restore();
  }

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const timeline = createTimeline({ autoplay: false });
  timeline.add(state, { angle: [0, 2.3], duration: 2600, ease: 'outCubic', onUpdate: draw }, 0);
  timeline.add(sweep, {
    translateX: ['-100%', '100%'], opacity: [0, 1, 1, 0], duration: 1150, ease: 'inOutQuad',
  }, 80);

  function play() {
    if (!motion.matches && timeline.paused) timeline.restart();
  }

  function syncMotion() {
    if (motion.matches) {
      timeline.pause();
      timeline.seek(timeline.duration);
      draw();
    } else play();
  }

  draw();
  syncMotion();
  motion.addEventListener('change', syncMotion);
  canvas.addEventListener('pointerenter', play);
  return () => {
    motion.removeEventListener('change', syncMotion);
    canvas.removeEventListener('pointerenter', play);
    timeline.revert();
  };
}
