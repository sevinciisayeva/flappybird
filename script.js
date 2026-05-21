/* ==========================================================
   Flappy Bird — Полный игровой движок
   Использует только Canvas API и Web Audio API
   ========================================================== */

// ========================
// 1. DOM-элементы
// ========================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const startScreen = document.getElementById('startScreen');
const gameOverScreen = document.getElementById('gameOverScreen');
const finalScoreEl = document.getElementById('finalScore');
const bestScoreEl = document.getElementById('bestScore');
const startBtn = document.getElementById('startBtn');
const restartBtn = document.getElementById('restartBtn');

// ========================
// 2. Константы
// ========================
const W = 400;
const H = 600;
const GRAVITY = 0.45;
const JUMP_FORCE = -7.8;
const PIPE_W = 56;
const PIPE_GAP = 150;
const PIPE_SPEED = 2.2;
const PIPE_SPAWN_FRAMES = 95;
const GROUND_H = 90;
const BIRD_X = 80;

// ========================
// 3. Аудиосистема (Web Audio API)
// ========================
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playJumpSound() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = 'sine';
  osc.frequency.setValueAtTime(400, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(750, audioCtx.currentTime + 0.08);
  gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
  osc.start(audioCtx.currentTime);
  osc.stop(audioCtx.currentTime + 0.12);
}

function playScoreSound() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = 'sine';
  osc.frequency.setValueAtTime(523, audioCtx.currentTime);
  osc.frequency.setValueAtTime(659, audioCtx.currentTime + 0.06);
  osc.frequency.setValueAtTime(784, audioCtx.currentTime + 0.12);
  gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
  osc.start(audioCtx.currentTime);
  osc.stop(audioCtx.currentTime + 0.2);
}

function playHitSound() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(200, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.35);
  gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
  osc.start(audioCtx.currentTime);
  osc.stop(audioCtx.currentTime + 0.35);
}

// ========================
// 4. Состояние игры
// ========================
const state = {
  screen: 'START', // START | PLAYING | GAME_OVER
  score: 0,
  best: parseInt(localStorage.getItem('flappyBest')) || 0,
  frame: 0,
  bird: {
    x: BIRD_X,
    y: H / 2,
    vy: 0,
    w: 34,
    h: 24,
    rotation: 0,
    wingPhase: 0,
  },
  pipes: [],
  groundOffset: 0,
  clouds: [],
};

// Инициализация облаков
for (let i = 0; i < 6; i++) {
  state.clouds.push({
    x: Math.random() * W,
    y: 20 + Math.random() * 150,
    w: 60 + Math.random() * 80,
    speed: 0.15 + Math.random() * 0.2,
  });
}

// ========================
// 5. Управление трубами
// ========================
function spawnPipe() {
  const minTop = 70;
  const maxTop = H - GROUND_H - PIPE_GAP - 70;
  const topH = minTop + Math.random() * (maxTop - minTop);
  const gapY = topH + PIPE_GAP;
  const bottomH = H - GROUND_H - gapY;

  state.pipes.push({
    x: W,
    topH,
    gapY,
    bottomH,
    passed: false,
  });
}

function updatePipes() {
  const { pipes, bird } = state;

  for (let i = pipes.length - 1; i >= 0; i--) {
    const p = pipes[i];
    p.x -= PIPE_SPEED;

    // Проверка: пролетели ли трубу
    if (!p.passed && p.x + PIPE_W < bird.x - bird.w / 2) {
      p.passed = true;
      state.score++;
      playScoreSound();
    }

    if (p.x + PIPE_W < 0) {
      pipes.splice(i, 1);
    }
  }
}

// ========================
// 6. Птица — физика
// ========================
function updateBird() {
  const b = state.bird;
  b.vy += GRAVITY;
  b.y += b.vy;
  b.rotation = Math.min(Math.PI / 4, Math.max(-Math.PI / 4, b.vy * 0.09));
  b.wingPhase += 0.12;
}

function flapBird() {
  state.bird.vy = JUMP_FORCE;
  playJumpSound();
}

function resetBird() {
  const b = state.bird;
  b.y = H / 2;
  b.vy = 0;
  b.rotation = 0;
  b.wingPhase = 0;
}

// ========================
// 7. Коллизии (AABB)
// ========================
function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
         a.y < b.y + b.h && a.y + a.h > b.y;
}

function checkCollisions() {
  const b = state.bird;

  // Границы
  if (b.y - b.h / 2 <= 0) return false; // можно чуть-чуть вылетать вверх
  if (b.y + b.h / 2 >= H - GROUND_H) return true;

  // Птица как прямоугольник (чуть меньше для честности)
  const birdRect = {
    x: b.x - b.w / 2 + 4,
    y: b.y - b.h / 2 + 4,
    w: b.w - 8,
    h: b.h - 8,
  };

  for (const p of state.pipes) {
    // Верхняя труба
    if (rectsOverlap(birdRect, { x: p.x + 2, y: 0, w: PIPE_W - 4, h: p.topH })) {
      return true;
    }
    // Нижняя труба
    if (rectsOverlap(birdRect, { x: p.x + 2, y: p.gapY, w: PIPE_W - 4, h: p.bottomH })) {
      return true;
    }
  }

  return false;
}

// ========================
// 8. Отрисовка
// ========================

// --- Фон ---
function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, H - GROUND_H);
  grad.addColorStop(0, '#4dc9f6');
  grad.addColorStop(0.6, '#72d2f8');
  grad.addColorStop(1, '#b8e6b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H - GROUND_H);
}

// --- Облака ---
function drawClouds() {
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (const c of state.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.w / 2, c.w / 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.x - c.w * 0.25, c.y + 6, c.w * 0.3, c.w * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.x + c.w * 0.25, c.y + 5, c.w * 0.28, c.w * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- Земля ---
function drawGround() {
  // Основной слой земли
  ctx.fillStyle = '#8B6B3D';
  ctx.fillRect(0, H - GROUND_H, W, GROUND_H);

  // Трава
  ctx.fillStyle = '#6DA642';
  ctx.fillRect(0, H - GROUND_H, W, 16);

  // Полоска разделения
  ctx.fillStyle = '#5A8A30';
  ctx.fillRect(0, H - GROUND_H + 16, W, 2);

  // Детали на земле (мелкие точки/линии)
  ctx.fillStyle = '#7A5C30';
  for (let i = 0; i < 20; i++) {
    const x = ((i * 42 + state.groundOffset * 0.5) % (W + 20)) - 10;
    const y = H - GROUND_H + 30 + Math.sin(i * 1.7) * 15;
    ctx.fillRect(x, y, 6, 3);
  }
}

// --- Труба ---
function drawPipe(p) {
  // Верхняя труба
  const gradTop = ctx.createLinearGradient(p.x, 0, p.x + PIPE_W, 0);
  gradTop.addColorStop(0, '#5A8A30');
  gradTop.addColorStop(0.3, '#73BF2E');
  gradTop.addColorStop(0.7, '#73BF2E');
  gradTop.addColorStop(1, '#4D7A28');
  ctx.fillStyle = gradTop;
  ctx.fillRect(p.x, 0, PIPE_W, p.topH);

  // Кайма верхней трубы
  ctx.fillStyle = '#4D7A28';
  ctx.fillRect(p.x - 4, p.topH - 30, PIPE_W + 8, 30);
  const gradCapTop = ctx.createLinearGradient(p.x - 4, p.topH - 30, p.x - 4 + PIPE_W + 8, p.topH - 30);
  gradCapTop.addColorStop(0, '#4D7A28');
  gradCapTop.addColorStop(0.3, '#73BF2E');
  gradCapTop.addColorStop(0.7, '#73BF2E');
  gradCapTop.addColorStop(1, '#3D6620');
  ctx.fillStyle = gradCapTop;
  ctx.fillRect(p.x - 4, p.topH - 30, PIPE_W + 8, 30);

  // Тёмная обводка верхней трубы
  ctx.strokeStyle = '#3D6620';
  ctx.lineWidth = 2;
  ctx.strokeRect(p.x, 0, PIPE_W, p.topH);
  ctx.strokeRect(p.x - 4, p.topH - 30, PIPE_W + 8, 30);

  // Нижняя труба
  const gradBot = ctx.createLinearGradient(p.x, 0, p.x + PIPE_W, 0);
  gradBot.addColorStop(0, '#5A8A30');
  gradBot.addColorStop(0.3, '#73BF2E');
  gradBot.addColorStop(0.7, '#73BF2E');
  gradBot.addColorStop(1, '#4D7A28');
  ctx.fillStyle = gradBot;
  ctx.fillRect(p.x, p.gapY, PIPE_W, p.bottomH);

  // Кайма нижней трубы
  ctx.fillStyle = '#4D7A28';
  ctx.fillRect(p.x - 4, p.gapY, PIPE_W + 8, 30);
  ctx.fillStyle = '#3D6620';
  const gradCapBot = ctx.createLinearGradient(p.x - 4, p.gapY, p.x - 4 + PIPE_W + 8, p.gapY);
  gradCapBot.addColorStop(0, '#4D7A28');
  gradCapBot.addColorStop(0.3, '#73BF2E');
  gradCapBot.addColorStop(0.7, '#73BF2E');
  gradCapBot.addColorStop(1, '#3D6620');
  ctx.fillStyle = gradCapBot;
  ctx.fillRect(p.x - 4, p.gapY, PIPE_W + 8, 30);

  // Тёмная обводка нижней трубы
  ctx.strokeStyle = '#3D6620';
  ctx.lineWidth = 2;
  ctx.strokeRect(p.x, p.gapY, PIPE_W, p.bottomH);
  ctx.strokeRect(p.x - 4, p.gapY, PIPE_W + 8, 30);
}

// --- Птица ---
function drawBird() {
  const b = state.bird;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.rotation);

  const hw = b.w / 2;
  const hh = b.h / 2;

  // Тело
  ctx.beginPath();
  ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#F5D742';
  ctx.fill();
  ctx.strokeStyle = '#D4A515';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Живот (светлая часть)
  ctx.beginPath();
  ctx.ellipse(-2, 4, 10, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FCEB8D';
  ctx.fill();

  // Крыло
  const wingY = Math.sin(b.wingPhase) * 3;
  ctx.beginPath();
  ctx.ellipse(-6, wingY - 2, 10, 6, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#E8C531';
  ctx.fill();
  ctx.strokeStyle = '#D4A515';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Глаз
  ctx.beginPath();
  ctx.arc(6, -3, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(8, -3, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#222';
  ctx.fill();
  // Блик
  ctx.beginPath();
  ctx.arc(9.5, -5, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();

  // Клюв
  ctx.beginPath();
  ctx.moveTo(12, 1);
  ctx.lineTo(22, 4);
  ctx.lineTo(12, 8);
  ctx.closePath();
  ctx.fillStyle = '#E8742A';
  ctx.fill();
  ctx.strokeStyle = '#C45A1A';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Хвост
  ctx.beginPath();
  ctx.moveTo(-hw - 2, 0);
  ctx.lineTo(-hw - 10, -6);
  ctx.lineTo(-hw - 8, 2);
  ctx.closePath();
  ctx.fillStyle = '#D4A515';
  ctx.fill();

  ctx.restore();
}

// --- Счёт на экране ---
function drawScore() {
  const text = String(state.score);
  ctx.font = 'bold 52px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 4;
  ctx.strokeText(text, W / 2, 30);

  ctx.fillStyle = '#fff';
  ctx.fillText(text, W / 2, 30);
}

// --- Сообщение Game Over на канвасе ---
function drawGameOverMessage() {
  // Затемнение
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(0, 0, W, H);

  // "Game Over"
  ctx.font = 'bold 46px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 5;
  ctx.strokeText('GAME OVER', W / 2, H / 2 - 40);

  ctx.fillStyle = '#e74c3c';
  ctx.fillText('GAME OVER', W / 2, H / 2 - 40);

  // Счёт
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeText('Счёт: ' + state.score, W / 2, H / 2 + 20);
  ctx.fillStyle = '#fff';
  ctx.fillText('Счёт: ' + state.score, W / 2, H / 2 + 20);
}

// ========================
// 9. Основной игровой цикл
// ========================
function update() {
  const s = state;

  // Движение облаков
  for (const c of s.clouds) {
    c.x -= c.speed;
    if (c.x + c.w / 2 < -20) {
      c.x = W + c.w / 2;
      c.y = 20 + Math.random() * 150;
    }
  }

  // Движение земли
  s.groundOffset = (s.groundOffset + PIPE_SPEED) % 42;

  if (s.screen === 'START') {
    // Птица покачивается на месте
    s.bird.y = H / 2 + Math.sin(Date.now() / 300) * 8;
    s.bird.wingPhase += 0.08;

    // Генерируем трубы для красоты на стартовом экране
    if (s.frame % PIPE_SPAWN_FRAMES === 0) {
      spawnPipe();
    }
    updatePipes();
    s.frame++;
    return;
  }

  if (s.screen === 'PLAYING') {
    updateBird();
    updatePipes();

    if (s.frame % PIPE_SPAWN_FRAMES === 0) {
      spawnPipe();
    }

    if (checkCollisions()) {
      s.screen = 'GAME_OVER';
      playHitSound();
      // Сохраняем лучший результат
      if (s.score > s.best) {
        s.best = s.score;
        localStorage.setItem('flappyBest', String(s.best));
      }
      showGameOverUI();
    }

    s.frame++;
  }

  // GAME_OVER: птица падает вниз
  if (s.screen === 'GAME_OVER') {
    const b = s.bird;
    b.vy += GRAVITY;
    b.y += b.vy;
    b.rotation = Math.min(Math.PI / 2, b.rotation + 0.04);
    if (b.y + b.h / 2 > H - GROUND_H) {
      b.y = H - GROUND_H - b.h / 2;
      b.vy = 0;
    }
  }
}

function render() {
  ctx.clearRect(0, 0, W, H);

  drawBackground();
  drawClouds();

  // Трубы
  for (const p of state.pipes) {
    drawPipe(p);
  }

  drawGround();
  drawBird();

  if (state.screen === 'PLAYING') {
    drawScore();
  }

  if (state.screen === 'GAME_OVER') {
    drawScore();
    drawGameOverMessage();
  }
}

function gameLoop() {
  update();
  render();
  requestAnimationFrame(gameLoop);
}

// ========================
// 10. Управление UI
// ========================
function showStartUI() {
  startScreen.style.display = 'flex';
  gameOverScreen.style.display = 'none';
}

function hideAllUI() {
  startScreen.style.display = 'none';
  gameOverScreen.style.display = 'none';
}

function showGameOverUI() {
  finalScoreEl.textContent = state.score;
  bestScoreEl.textContent = state.best;
  gameOverScreen.style.display = 'flex';
}

// ========================
// 11. Сброс игры
// ========================
function resetGame() {
  state.score = 0;
  state.frame = 0;
  state.pipes = [];
  resetBird();
  state.groundOffset = 0;
}

// ========================
// 12. Запуск / перезапуск
// ========================
function startGame() {
  initAudio();
  resetGame();
  hideAllUI();
  state.screen = 'PLAYING';
}

// ========================
// 13. Обработчики событий
// ========================

// Кнопки
startBtn.addEventListener('click', function (e) {
  e.stopPropagation();
  startGame();
});

restartBtn.addEventListener('click', function (e) {
  e.stopPropagation();
  startGame();
});

// Прыжок: клик / пробел
function handleJump(e) {
  if (e.type === 'keydown' && e.code !== 'Space') return;
  if (e.type === 'keydown') e.preventDefault();

  initAudio();

  if (state.screen === 'PLAYING') {
    flapBird();
  } else if (state.screen === 'START') {
    startGame();
    flapBird();
  }
}

document.addEventListener('keydown', handleJump);
canvas.addEventListener('click', handleJump);
canvas.addEventListener('touchstart', function (e) {
  e.preventDefault();
  handleJump(e);
});

// ========================
// 14. Инициализация и запуск
// ========================
showStartUI();
gameLoop();
