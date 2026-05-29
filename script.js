/**
 * ════════════════════════════════════════════════════════
 *  CalcPro — script.js
 *  Advanced Calculator | Computer Engineering Project
 * ════════════════════════════════════════════════════════
 *
 *  Architecture:
 *  ┌─────────────────────────────────────────────────┐
 *  │  STATE            — single source of truth       │
 *  │  ENGINE           — math & expression parsing    │
 *  │  DISPLAY          — render / update UI           │
 *  │  MEMORY           — M+, M-, MR, MC               │
 *  │  HISTORY          — log & recall calculations    │
 *  │  KEYBOARD         — key-to-action mapping        │
 *  │  GRAPH            — canvas function plotter      │
 *  │  INIT             — event binding & boot         │
 *  └─────────────────────────────────────────────────┘
 */

'use strict';

/* ══════════════════════════════════════════════════
   1. STATE
══════════════════════════════════════════════════ */

/**
 * Global calculator state object.
 * Everything the calculator "remembers" lives here.
 */
const state = {
  // The string currently shown in the expression line
  expression: '0',

  // The evaluated result (or '' if not yet computed)
  result: '',

  // Whether we just pressed = and are ready for a fresh input
  justEvaluated: false,

  // Whether we're in the middle of entering a number
  isTyping: false,

  // Memory register
  memory: 0,
  memoryHasValue: false,

  // Angle unit: 'DEG' | 'RAD'
  angleUnit: 'DEG',

  // Scientific mode on/off
  sciMode: false,

  // Calculation history (array of { expr, result } objects)
  history: [],

  // Track parenthesis depth for auto-balance hints
  openParens: 0,
};

/* ══════════════════════════════════════════════════
   2. ENGINE — Maths & Expression Parsing
══════════════════════════════════════════════════ */

/**
 * Convert degrees to radians.
 * Used before passing to Math.sin / cos / tan.
 */
function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Factorial — only for non-negative integers.
 * @param {number} n
 * @returns {number}
 */
function factorial(n) {
  if (n < 0 || !Number.isInteger(n)) throw new Error('Invalid input for factorial');
  if (n === 0 || n === 1) return 1;
  if (n > 170) return Infinity; // exceeds JS number range
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

/**
 * Preprocess and evaluate an expression string.
 * Converts our display symbols (×, ÷, −, ^) to JS equivalents,
 * then uses the Function constructor for safe evaluation.
 *
 * @param {string} expr  — e.g. "3 × sin(45) + √(16)"
 * @returns {number}
 */
function evaluate(expr) {
  // ── A. Replace display symbols with JS operators ──
  let e = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')        // minus sign (not hyphen)
    .replace(/\^/g, '**')      // power
    .replace(/%/g, '/100');    // percent

  // ── B. Replace Math.* shortcuts ──
  // √(x)  → Math.sqrt(x)
  e = e.replace(/√\(/g, 'Math.sqrt(');
  // ∛(x)  → Math.cbrt(x)
  e = e.replace(/∛\(/g, 'Math.cbrt(');
  // π     → Math.PI
  e = e.replace(/π/g, 'Math.PI');
  // e (Euler)
  e = e.replace(/\bE\b/g, 'Math.E');

  // ── C. Trig functions — respect angle unit ──
  if (state.angleUnit === 'DEG') {
    // sin(x) → Math.sin(toRad(x))
    e = e.replace(/\bsin\(/g, 'Math.sin(Math.PI/180*');
    e = e.replace(/\bcos\(/g, 'Math.cos(Math.PI/180*');
    e = e.replace(/\btan\(/g, 'Math.tan(Math.PI/180*');
    // Inverse trig — return degrees
    e = e.replace(/\basin\(/g, '(180/Math.PI)*Math.asin(');
    e = e.replace(/\bacos\(/g, '(180/Math.PI)*Math.acos(');
    e = e.replace(/\batan\(/g, '(180/Math.PI)*Math.atan(');
  } else {
    e = e.replace(/\bsin\(/g, 'Math.sin(');
    e = e.replace(/\bcos\(/g, 'Math.cos(');
    e = e.replace(/\btan\(/g, 'Math.tan(');
    e = e.replace(/\basin\(/g, 'Math.asin(');
    e = e.replace(/\bacos\(/g, 'Math.acos(');
    e = e.replace(/\batan\(/g, 'Math.atan(');
  }

  // log(x) → Math.log10(x), ln(x) → Math.log(x)
  e = e.replace(/\bln\(/g, 'Math.log(');
  e = e.replace(/\blog\(/g, 'Math.log10(');

  // fact(x) → custom factorial — replace last occurrence
  // We handle this as a special pre-pass
  e = e.replace(/fact\(([^)]+)\)/g, (_, inner) => factorial(Number(inner)));

  // abs(x) → Math.abs(x)
  e = e.replace(/\babs\(/g, 'Math.abs(');

  // ── D. Auto-close unbalanced parentheses ──
  let opens = (e.match(/\(/g) || []).length;
  let closes = (e.match(/\)/g) || []).length;
  e += ')'.repeat(Math.max(0, opens - closes));

  // ── E. Evaluate ──
  // We avoid eval(); instead use Function for a slightly safer sandbox.
  // Only mathematical expressions should reach here.
  // eslint-disable-next-line no-new-func
  const fn = new Function(`"use strict"; return (${e});`);
  const result = fn();

  if (!isFinite(result)) {
    if (result === Infinity) throw new Error('Result is Infinity');
    if (result === -Infinity) throw new Error('Result is −Infinity');
    throw new Error('Invalid calculation');
  }
  if (isNaN(result)) throw new Error('Not a number');

  return result;
}

/**
 * Format a number for display:
 * — Up to 10 significant digits
 * — Removes trailing zeros after decimal
 * — Falls back to exponential notation for very large/small numbers
 *
 * @param {number} num
 * @returns {string}
 */
function formatResult(num) {
  if (!isFinite(num)) return num > 0 ? 'Infinity' : '−Infinity';

  // Limit precision to avoid floating-point noise (e.g. 0.1 + 0.2)
  const MAX_DIGITS = 12;

  // Exponential for very large or very tiny numbers
  if (Math.abs(num) >= 1e13 || (Math.abs(num) < 1e-7 && num !== 0)) {
    return num.toExponential(6).replace('e+', 'e').replace('e-', 'e−');
  }

  // Parse with toPrecision to clip float noise
  let str = parseFloat(num.toPrecision(MAX_DIGITS)).toString();

  // If still has scientific notation from JS fallback, reformat
  if (str.includes('e')) {
    str = num.toExponential(6);
  }

  return str;
}

/* ══════════════════════════════════════════════════
   3. DISPLAY — Render & Update UI
══════════════════════════════════════════════════ */

/** DOM refs (grabbed once at startup) */
const el = {
  expression: document.getElementById('expression'),
  result:     document.getElementById('result'),
  memIndicator: document.getElementById('memIndicator'),
  angleMode:  document.getElementById('angleMode'),
};

/**
 * Render the current state to the display.
 * Called after every state change.
 *
 * @param {boolean} animate  — animate result pop-in
 */
function render(animate = false) {
  // Expression line
  el.expression.textContent = state.expression;

  // Result line
  if (state.result !== '') {
    el.result.textContent = state.result;

    // Shrink large numbers
    const len = state.result.toString().length;
    el.result.className = 'display-result';
    if (len > 20) el.result.classList.add('shrink3');
    else if (len > 14) el.result.classList.add('shrink2');
    else if (len > 10) el.result.classList.add('shrink');

    if (animate) {
      el.result.classList.remove('animate');
      // Force reflow to restart animation
      void el.result.offsetWidth;
      el.result.classList.add('animate');
    }
  } else {
    el.result.textContent = '';
    el.result.className = 'display-result';
  }

  // Memory indicator
  el.memIndicator.classList.toggle('active', state.memoryHasValue);

  // Angle mode label
  el.angleMode.textContent = state.angleUnit;
}

/**
 * Show an error message in the result line.
 * @param {string} msg
 */
function showError(msg) {
  state.result = msg;
  el.result.className = 'display-result error';
  el.result.textContent = msg;
  // Shake the display panel
  const panel = document.querySelector('.display-panel');
  panel.classList.remove('shake');
  void panel.offsetWidth;
  panel.classList.add('shake');
}

/* Add a shake keyframe dynamically */
(function addShakeStyle() {
  const s = document.createElement('style');
  s.textContent = `
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-5px); }
      40% { transform: translateX(5px); }
      60% { transform: translateX(-3px); }
      80% { transform: translateX(3px); }
    }
    .display-panel.shake { animation: shake 0.3s ease; }
  `;
  document.head.appendChild(s);
})();

/* ══════════════════════════════════════════════════
   4. MEMORY FUNCTIONS
══════════════════════════════════════════════════ */

/** Get the current numeric value from the display */
function currentDisplayValue() {
  const val = parseFloat(state.result !== '' ? state.result : state.expression);
  return isNaN(val) ? 0 : val;
}

const memory = {
  /** Memory Clear */
  mc() {
    state.memory = 0;
    state.memoryHasValue = false;
    render();
  },

  /** Memory Recall — place memory value into expression */
  mr() {
    if (!state.memoryHasValue) return;
    const memStr = formatResult(state.memory);
    if (state.justEvaluated || state.expression === '0') {
      state.expression = memStr;
    } else {
      state.expression += memStr;
    }
    state.justEvaluated = false;
    render();
  },

  /** Memory Store — save current display value */
  ms() {
    state.memory = currentDisplayValue();
    state.memoryHasValue = true;
    render();
    // Flash memory indicator
    el.memIndicator.style.color = '#fbbf24';
    setTimeout(() => { el.memIndicator.style.color = ''; }, 600);
  },

  /** Memory Add */
  mplus() {
    state.memory += currentDisplayValue();
    state.memoryHasValue = true;
    render();
  },

  /** Memory Subtract */
  mminus() {
    state.memory -= currentDisplayValue();
    state.memoryHasValue = true;
    render();
  },
};

/* ══════════════════════════════════════════════════
   5. HISTORY
══════════════════════════════════════════════════ */

const historyEl = document.getElementById('historyList');

/**
 * Add an entry to the history log.
 * Persists to localStorage.
 *
 * @param {string} expr
 * @param {string} result
 */
function addHistory(expr, result) {
  state.history.unshift({ expr, result });
  if (state.history.length > 50) state.history.pop(); // cap at 50 entries
  saveHistory();
  renderHistory();
}

/** Re-render the history list in the sidebar */
function renderHistory() {
  if (state.history.length === 0) {
    historyEl.innerHTML = '<li class="history-empty">No calculations yet</li>';
    return;
  }
  historyEl.innerHTML = state.history.map((item, idx) => `
    <li class="history-item" data-index="${idx}" title="Click to reuse">
      <span class="history-expr">${escapeHtml(item.expr)}</span>
      <span class="history-res">${escapeHtml(item.result)}</span>
    </li>
  `).join('');

  // Click to restore
  historyEl.querySelectorAll('.history-item').forEach(li => {
    li.addEventListener('click', () => {
      const entry = state.history[li.dataset.index];
      state.expression = entry.result; // load result as new input
      state.result = '';
      state.justEvaluated = true;
      render();
    });
  });
}

/** Escape HTML to prevent XSS in history items */
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Save history to localStorage */
function saveHistory() {
  try {
    localStorage.setItem('calcpro_history', JSON.stringify(state.history));
  } catch { /* ignore quota errors */ }
}

/** Load history from localStorage */
function loadHistory() {
  try {
    const stored = localStorage.getItem('calcpro_history');
    if (stored) {
      state.history = JSON.parse(stored);
      renderHistory();
    }
  } catch { state.history = []; }
}

/* ══════════════════════════════════════════════════
   6. CORE ACTION HANDLER
══════════════════════════════════════════════════ */

/**
 * Central dispatcher — called by every button and keyboard event.
 * @param {string} action  — the data-action value
 */
function handleAction(action) {
  const isDigit   = /^[0-9]$/.test(action);
  const isOpBasic = ['+', '−', '×', '÷'].includes(action);

  /* ── Digits ── */
  if (isDigit) {
    if (state.justEvaluated) {
      // Start fresh after an evaluation
      state.expression = action;
      state.result = '';
      state.justEvaluated = false;
    } else if (state.expression === '0') {
      state.expression = action;
    } else {
      state.expression += action;
    }
    render();
    return;
  }

  /* ── Decimal point ── */
  if (action === '.') {
    if (state.justEvaluated) {
      state.expression = '0.';
      state.result = '';
      state.justEvaluated = false;
    } else {
      // Only add decimal if the current number segment doesn't already have one
      const parts = state.expression.split(/[\+\−\×\÷\(]/);
      const lastPart = parts[parts.length - 1];
      if (!lastPart.includes('.')) {
        if (state.expression === '0' || state.expression === '') {
          state.expression = '0.';
        } else {
          state.expression += '.';
        }
      }
    }
    render();
    return;
  }

  /* ── Basic operators ── */
  if (isOpBasic) {
    if (state.justEvaluated && state.result !== '') {
      // Continue chaining from result
      state.expression = state.result + ' ' + action + ' ';
      state.result = '';
      state.justEvaluated = false;
    } else {
      // Replace trailing operator if user changes their mind
      const trimmed = state.expression.trimEnd();
      const lastChar = trimmed[trimmed.length - 1];
      if (['+', '−', '×', '÷'].includes(lastChar)) {
        state.expression = trimmed.slice(0, -1).trimEnd() + ' ' + action + ' ';
      } else {
        state.expression += ' ' + action + ' ';
      }
    }
    render();
    return;
  }

  /* ── Equals ── */
  if (action === '=') {
    if (state.expression === '' || state.expression === '0') return;
    const expr = state.expression;
    try {
      const rawResult = evaluate(expr);
      const formatted = formatResult(rawResult);
      state.result = formatted;
      addHistory(expr, formatted);
      state.justEvaluated = true;
      render(true);
    } catch (err) {
      // Friendly error messages
      let msg = 'Error';
      if (err.message.includes('zero') || err.message.includes('Infinity')) msg = 'Div by 0';
      else if (err.message.includes('factorial')) msg = 'Invalid';
      else if (err.message.includes('Not a number')) msg = 'Undefined';
      showError(msg);
      state.justEvaluated = true;
    }
    return;
  }

  /* ── All Clear ── */
  if (action === 'allclear') {
    state.expression = '0';
    state.result = '';
    state.justEvaluated = false;
    state.openParens = 0;
    render();
    return;
  }

  /* ── Clear Entry ── */
  if (action === 'ce') {
    state.result = '';
    state.justEvaluated = false;
    render();
    return;
  }

  /* ── Backspace ── */
  if (action === 'backspace') {
    if (state.justEvaluated) {
      state.expression = '0';
      state.result = '';
      state.justEvaluated = false;
    } else {
      // Remove last character (or multi-char token like " + ")
      if (state.expression.endsWith(' ')) {
        state.expression = state.expression.slice(0, -3); // remove " op "
      } else {
        state.expression = state.expression.slice(0, -1) || '0';
      }
    }
    render();
    return;
  }

  /* ── Toggle positive / negative ── */
  if (action === 'toggle') {
    if (state.result !== '' && state.justEvaluated) {
      // Negate the result
      const num = parseFloat(state.result);
      if (!isNaN(num)) {
        state.expression = formatResult(-num);
        state.result = '';
        state.justEvaluated = false;
      }
    } else {
      // Wrap current expression in negation
      if (state.expression !== '0' && state.expression !== '') {
        state.expression = `-(${state.expression})`;
      }
    }
    render();
    return;
  }

  /* ── Percent ── */
  if (action === '%') {
    if (state.justEvaluated && state.result !== '') {
      const val = parseFloat(state.result) / 100;
      state.expression = formatResult(val);
      state.result = '';
      state.justEvaluated = false;
    } else {
      state.expression += '%';
    }
    render();
    return;
  }

  /* ── Modulus ── */
  if (action === 'mod') {
    state.expression += ' mod ';
    render();
    return;
  }

  /* ── Power (xʸ) ── */
  if (action === 'pow') {
    state.expression += '^';
    render();
    return;
  }

  /* ── Parentheses ── */
  if (action === '(') {
    if (state.justEvaluated) {
      state.expression = '(';
      state.result = '';
      state.justEvaluated = false;
    } else {
      state.expression += '(';
    }
    state.openParens++;
    render();
    return;
  }
  if (action === ')') {
    state.expression += ')';
    if (state.openParens > 0) state.openParens--;
    render();
    return;
  }

  /* ── Memory ── */
  if (['mc', 'mr', 'ms', 'mplus', 'mminus'].includes(action)) {
    memory[action]();
    return;
  }

  /* ── Scientific functions (unary, applied to current display value) ── */
  const sciUnary = {
    sin:   v => `sin(${v})`,
    cos:   v => `cos(${v})`,
    tan:   v => `tan(${v})`,
    asin:  v => `asin(${v})`,
    acos:  v => `acos(${v})`,
    atan:  v => `atan(${v})`,
    log:   v => `log(${v})`,
    ln:    v => `ln(${v})`,
    sqrt:  v => `√(${v})`,
    cbrt:  v => `∛(${v})`,
    square: v => `(${v})^2`,
    cube:  v => `(${v})^3`,
    inv:   v => `1/(${v})`,
    exp:   v => `e^(${v})`,
    pow10: v => `10^(${v})`,
    fact:  v => `fact(${v})`,
    abs:   v => `abs(${v})`,
  };

  if (sciUnary[action]) {
    const baseVal = state.justEvaluated && state.result !== ''
      ? state.result
      : (state.expression !== '0' ? state.expression : '0');
    state.expression = sciUnary[action](baseVal);
    state.result = '';
    state.justEvaluated = false;
    render();
    // Auto-evaluate
    handleAction('=');
    return;
  }

  /* ── Constants ── */
  if (action === 'pi') {
    insertConstant('π');
    return;
  }
  if (action === 'e') {
    insertConstant('E');
    return;
  }

  /* ── Angle toggle ── */
  if (action === 'angle') {
    state.angleUnit = state.angleUnit === 'DEG' ? 'RAD' : 'DEG';
    document.getElementById('angleToggle').textContent = state.angleUnit === 'DEG' ? 'RAD' : 'DEG';
    render();
    return;
  }

  /* ── Graph ── */
  if (action === 'graph') {
    openGraph();
    return;
  }
}

/** Insert a mathematical constant into the expression */
function insertConstant(symbol) {
  if (state.justEvaluated) {
    state.expression = symbol;
    state.result = '';
    state.justEvaluated = false;
  } else if (state.expression === '0') {
    state.expression = symbol;
  } else {
    state.expression += symbol;
  }
  render();
}

/* ══════════════════════════════════════════════════
   7. KEYBOARD SUPPORT
══════════════════════════════════════════════════ */

/** Map keyboard keys to calc actions */
const KEY_MAP = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
  '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  '.': '.',
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  'Enter': '=',
  '=': '=',
  'Backspace': 'backspace',
  'Delete': 'allclear',
  'Escape': 'allclear',
  '(': '(',
  ')': ')',
  '%': '%',
  '^': 'pow',
};

document.addEventListener('keydown', (e) => {
  // Don't steal focus from graph input
  if (document.activeElement === document.getElementById('graphInput')) return;

  const action = KEY_MAP[e.key];
  if (action) {
    e.preventDefault();
    handleAction(action);
    // Visually highlight the corresponding button
    highlightButton(action);
  }
});

/**
 * Briefly highlight the button matching a keyboard press.
 * @param {string} action
 */
function highlightButton(action) {
  const btn = document.querySelector(`[data-action="${CSS.escape(action)}"]`);
  if (!btn) return;
  btn.classList.add('kb-active');
  setTimeout(() => btn.classList.remove('kb-active'), 150);
}

/* ══════════════════════════════════════════════════
   8. GRAPH — Canvas Function Plotter
══════════════════════════════════════════════════ */

const graphModal   = document.getElementById('graphModal');
const graphCanvas  = document.getElementById('graphCanvas');
const graphInput   = document.getElementById('graphInput');
const plotBtn      = document.getElementById('plotBtn');
const closeGraph   = document.getElementById('closeGraph');
const graphBtn     = document.getElementById('graphBtn');

/** Open the graph modal, pre-fill with current expression */
function openGraph() {
  graphModal.classList.add('open');
  // Pre-fill with a simple JS-friendly expression if possible
  const expr = state.result || state.expression;
  graphInput.value = 'Math.sin(x)'; // default
  graphInput.focus();
}

function closeGraphModal() {
  graphModal.classList.remove('open');
}

closeGraph.addEventListener('click', closeGraphModal);
graphModal.addEventListener('click', (e) => {
  if (e.target === graphModal) closeGraphModal();
});

plotBtn.addEventListener('click', plotGraph);
graphInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') plotGraph();
});

/**
 * Plot f(x) on the canvas.
 * Draws axes, grid, and the function curve.
 */
function plotGraph() {
  const exprStr = graphInput.value.trim();
  if (!exprStr) return;

  const canvas = graphCanvas;
  const ctx    = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // ── Colours from CSS vars (read from root) ──
  const styles = getComputedStyle(document.documentElement);
  const isDark  = document.documentElement.dataset.theme !== 'light';
  const bgColor  = isDark ? '#0a0c10' : '#f0f4fa';
  const gridColor = isDark ? '#1e2435' : '#d8e0ee';
  const axisColor = isDark ? '#3a4460' : '#9aabcc';
  const lineColor = isDark ? '#00d4ff' : '#0077cc';
  const textColor = isDark ? '#4a5568' : '#8899bb';

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, W, H);

  // X range: -10 to +10
  const xMin = -10, xMax = 10;
  // Y range: auto
  let yMin = Infinity, yMax = -Infinity;
  const points = [];

  // Evaluate function
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function('x', 'Math', `"use strict"; try { return (${exprStr}); } catch(e) { return NaN; }`);
    const steps = W * 2;
    for (let i = 0; i <= steps; i++) {
      const x = xMin + (i / steps) * (xMax - xMin);
      const y = fn(x, Math);
      points.push({ x, y });
      if (isFinite(y)) {
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
    }
  } catch (err) {
    ctx.fillStyle = '#ff4d6d';
    ctx.font = '14px monospace';
    ctx.fillText('Invalid function', 16, H / 2);
    return;
  }

  if (!isFinite(yMin) || !isFinite(yMax)) {
    ctx.fillStyle = '#ff4d6d';
    ctx.font = '14px monospace';
    ctx.fillText('No finite values to plot', 16, H / 2);
    return;
  }

  // Add padding to Y range
  const yPad = (yMax - yMin) * 0.1 || 1;
  yMin -= yPad; yMax += yPad;

  // Map (x, y) in math coords → canvas coords
  function toCanvas(x, y) {
    return {
      cx: ((x - xMin) / (xMax - xMin)) * W,
      cy: H - ((y - yMin) / (yMax - yMin)) * H,
    };
  }

  // ── Draw grid ──
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx++) {
    const { cx } = toCanvas(gx, 0);
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, H);
    ctx.stroke();
  }
  const yStep = Math.pow(10, Math.floor(Math.log10(yMax - yMin)) - 1);
  for (let gy = Math.ceil(yMin / yStep) * yStep; gy <= yMax; gy += yStep) {
    const { cy } = toCanvas(0, gy);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(W, cy);
    ctx.stroke();
  }

  // ── Draw axes ──
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1.5;
  // X axis
  const { cy: yCenterLine } = toCanvas(0, 0);
  if (yCenterLine >= 0 && yCenterLine <= H) {
    ctx.beginPath(); ctx.moveTo(0, yCenterLine); ctx.lineTo(W, yCenterLine); ctx.stroke();
  }
  // Y axis
  const { cx: xCenterLine } = toCanvas(0, 0);
  if (xCenterLine >= 0 && xCenterLine <= W) {
    ctx.beginPath(); ctx.moveTo(xCenterLine, 0); ctx.lineTo(xCenterLine, H); ctx.stroke();
  }

  // ── Draw axis labels ──
  ctx.fillStyle = textColor;
  ctx.font = '10px DM Mono, monospace';
  ctx.textAlign = 'center';
  for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx += 2) {
    if (gx === 0) continue;
    const { cx, cy } = toCanvas(gx, 0);
    const labelY = Math.min(Math.max(cy + 12, 10), H - 4);
    ctx.fillText(gx, cx, labelY);
  }

  // ── Draw function curve ──
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let started = false;
  for (const pt of points) {
    if (!isFinite(pt.y)) { started = false; continue; }
    const { cx, cy } = toCanvas(pt.x, pt.y);
    // Detect large jumps (discontinuities)
    if (!started) {
      ctx.moveTo(cx, cy);
      started = true;
    } else {
      ctx.lineTo(cx, cy);
    }
  }
  ctx.stroke();

  // ── Glow on the curve (optional) ──
  ctx.save();
  ctx.shadowColor = lineColor;
  ctx.shadowBlur = 6;
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // ── Label ──
  ctx.fillStyle = lineColor;
  ctx.font = '11px DM Mono, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`f(x) = ${exprStr}`, 10, 16);
}

/* ══════════════════════════════════════════════════
   9. INIT — Event Binding & Boot
══════════════════════════════════════════════════ */

/** Bind all button clicks */
function bindButtons() {
  document.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action) handleAction(action);
    });
  });
}

/** Theme toggle */
function initTheme() {
  const toggleBtn = document.getElementById('themeToggle');
  const html = document.documentElement;

  // Load saved preference
  const saved = localStorage.getItem('calcpro_theme') || 'dark';
  html.dataset.theme = saved;

  toggleBtn.addEventListener('click', () => {
    html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('calcpro_theme', html.dataset.theme);
  });
}

/** Scientific mode toggle */
function initSciMode() {
  const modeBtn   = document.getElementById('modeToggle');
  const sciPanel  = document.getElementById('sciPanel');

  modeBtn.addEventListener('click', () => {
    state.sciMode = !state.sciMode;
    sciPanel.classList.toggle('open', state.sciMode);
    modeBtn.classList.toggle('active', state.sciMode);
  });

  // Angle toggle inside sci panel
  document.getElementById('angleToggle').addEventListener('click', () => {
    handleAction('angle');
  });
}

/** History panel toggle */
function initHistory() {
  const toggleBtn = document.getElementById('historyToggle');
  const panel     = document.getElementById('historyPanel');

  toggleBtn.addEventListener('click', () => {
    panel.classList.toggle('open');
  });

  document.getElementById('clearHistory').addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
  });

  loadHistory();
}

/** Boot sequence */
function init() {
  bindButtons();
  initTheme();
  initSciMode();
  initHistory();
  render();

  // Show keyboard hint briefly
  const hint = document.getElementById('kbHint');
  hint.style.opacity = '1';
  setTimeout(() => {
    hint.style.transition = 'opacity 1s';
    hint.style.opacity = '0';
  }, 3000);

  // Log welcome
  console.log(
    '%cCalcPro v1.0 — Calculator ready!\n%cKeyboard shortcuts active. Press keys to calculate.',
    'color:#00d4ff;font-size:1.2rem;font-weight:bold;font-family:monospace',
    'color:#7c8db5;font-family:monospace'
  );
}

// Fire when DOM is ready
document.addEventListener('DOMContentLoaded', init);