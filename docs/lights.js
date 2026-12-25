// The logo: ROMPER on a grid of LEDs, like the app's About box
// (app/renderer/components/led-matrix/ledPond.ts). A ring of light crosses it
// when the page opens and when the pointer passes over, then it rests.
(function () {
  const COLS = 39;
  const ROWS = 11;
  // R O M P E R, seven LEDs high: a column a number, bit 0 at the top
  const NAME = [
    0x7f, 0x09, 0x19, 0x29, 0x46, 0, 0x3e, 0x41, 0x41, 0x41, 0x3e, 0, 0x7f,
    0x02, 0x0c, 0x02, 0x7f, 0, 0x7f, 0x09, 0x09, 0x09, 0x06, 0, 0x7f, 0x49,
    0x49, 0x49, 0x41, 0, 0x7f, 0x09, 0x19, 0x29, 0x46,
  ];
  const NAME_COLOR = [240, 236, 228];
  const UNLIT = [38, 33, 31];
  const VOICES = [
    [224, 90, 96],
    [232, 200, 70],
    [61, 170, 120],
    [58, 159, 212],
  ];
  const REST_AFTER = 4000;

  const canvas = document.getElementById("logo-lights");
  const ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let water = new Float32Array(COLS * ROWS * 3);
  let before = new Float32Array(COLS * ROWS * 3);
  let request = 0;
  let last = 0;
  let stopAt = 0;
  let nextVoice = 0;

  function drop(x, y, color, size) {
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const far = Math.hypot(col - x, row - y) / 1.6;
        for (let c = 0; c < 3; c++) {
          const height = (Math.exp(-far * far) * size * color[c]) / 255;
          water[(row * COLS + col) * 3 + c] += height;
          before[(row * COLS + col) * 3 + c] += height;
        }
      }
    }
  }

  /** The wave equation. The edges have no neighbor to pull, so rings bounce. */
  function step() {
    for (let i = 0; i < water.length; i++) {
      const col = Math.floor(i / 3) % COLS;
      const row = Math.floor(i / 3 / COLS);
      const height = water[i];
      const pull =
        water[row > 0 ? i - COLS * 3 : i] +
        water[row < ROWS - 1 ? i + COLS * 3 : i] +
        water[col > 0 ? i - 3 : i] +
        water[col < COLS - 1 ? i + 3 : i];
      before[i] =
        height +
        (height - before[i]) * 0.975 +
        (pull - 4 * height) * 0.055 -
        height * 0.012;
    }
    [water, before] = [before, water];
  }

  function draw() {
    const scale = Math.max(2, devicePixelRatio);
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const pitch = Math.min(width / (COLS + 1.5), height / (ROWS + 1));
    const left = (width - pitch * COLS) / 2;
    const top = (height - pitch * ROWS) / 2;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < COLS * ROWS; i++) {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const isName = (NAME[col - 2] >> (row - 2)) & 1 && row >= 2 && row < 9;
      const wave = [0, 1, 2].map((c) => Math.max(0, water[i * 3 + c]) * 4.5);
      const tint = Math.min(1, Math.max(...wave) * 1.5) * 0.75;
      const color = [0, 1, 2].map((c) => {
        if (!isName) return Math.min(255, UNLIT[c] + wave[c] * 255);
        return NAME_COLOR[c] * (1 - tint) + Math.min(1, wave[c]) * 255 * tint;
      });
      ctx.fillStyle = `rgb(${color.map(Math.round).join(",")})`;
      ctx.beginPath();
      ctx.arc(
        left + (col + 0.5) * pitch,
        top + (row + 0.5) * pitch,
        pitch * 0.4,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  function frame(now) {
    // At most a few steps, so a page that was hidden doesn't jump
    const steps = Math.min(4, Math.max(1, Math.round((now - last) / 16.7)));
    last = now;
    for (let i = 0; i < steps; i++) step();
    draw();
    request = 0;
    if (now < stopAt) {
      request = requestAnimationFrame(frame);
    } else {
      water.fill(0);
      before.fill(0);
      draw();
    }
  }

  function ring(x, y, size) {
    if (calm.matches) return;
    drop(x, y, VOICES[nextVoice], size);
    nextVoice = (nextVoice + 1) % VOICES.length;
    stopAt = performance.now() + REST_AFTER;
    if (!request) {
      last = performance.now();
      request = requestAnimationFrame(frame);
    }
  }

  draw();
  ring((COLS - 1) / 2, (ROWS - 1) / 2, 2.4);
  canvas.parentElement.addEventListener("pointerenter", (event) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    ring(
      ((event.clientX - left) / width) * COLS,
      ((event.clientY - top) / height) * ROWS,
      2.4,
    );
  });
  addEventListener("resize", () => {
    if (!request) draw();
  });
})();
