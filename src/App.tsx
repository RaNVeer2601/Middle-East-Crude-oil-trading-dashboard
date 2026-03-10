// @ts-nocheck
import { useState, useEffect, useRef, useCallback } from 'react';

// ─── Math helpers ─────────────────────────────────────────────────────────────
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const p =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const r = 1 - p * Math.exp(-x * x);
  return x >= 0 ? r : -r;
}
const normCdf = (x) => 0.5 * (1 + erf(x / Math.SQRT2));
const normPdf = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
function randNormal() {
  let u, v;
  do {
    u = Math.random();
  } while (!u);
  do {
    v = Math.random();

  } while (!v);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ─── Black-Scholes helpers ────────────────────────────────────────────────────
function bsD1(S, K, r, s, T) {
  return (Math.log(S / K) + (r + 0.5 * s * s) * T) / (s * Math.sqrt(T));
}
function bsD2(S, K, r, s, T) {
  return bsD1(S, K, r, s, T) - s * Math.sqrt(T);
}
function bsPut(S, K, r, s, T) {
  if (T <= 0) return Math.max(K - S, 0);
  const d1 = bsD1(S, K, r, s, T),
    d2 = bsD2(S, K, r, s, T);
  return K * Math.exp(-r * T) * normCdf(-d2) - S * normCdf(-d1);
}

// ─── Combined Greeks ──────────────────────────────────────────────────────────
// Strategy: Short F1 (front futures) + Long β·F2 (back futures) + Long Put(K1) + Short Put(K2)
// Futures contribute: delta = -(1-β),  gamma/vega/theta = 0
// Put spread contributes all optionality
const G = {
  delta: (S, K1, K2, r, s, T, b = 0.7) => {
    const a = bsD1(S, K1, r, s, T),
      c = bsD1(S, K2, r, s, T);
    // short F1: -1 | long β·F2: +β | long put K1: N(d1)-1 | short put K2: 1-N(d1)
    return -1 + b + (normCdf(a) - 1) + (1 - normCdf(c));
  },
  gamma: (S, K1, K2, r, s, T) =>
    (normPdf(bsD1(S, K1, r, s, T)) - normPdf(bsD1(S, K2, r, s, T))) /
    (S * s * Math.sqrt(T)),
  vega: (S, K1, K2, r, s, T) =>
    (S *
      Math.sqrt(T) *
      (normPdf(bsD1(S, K1, r, s, T)) - normPdf(bsD1(S, K2, r, s, T)))) /
    100,
  theta: (S, K1, K2, r, s, T) => {
    const pt = (K, d1, d2) =>
      ((-S * normPdf(d1) * s) / (2 * Math.sqrt(T)) +
        r * K * Math.exp(-r * T) * normCdf(-d2)) /
      365;
    return (
      pt(K1, bsD1(S, K1, r, s, T), bsD2(S, K1, r, s, T)) -
      pt(K2, bsD1(S, K2, r, s, T), bsD2(S, K2, r, s, T))
    );
  },
  rho: (S, K1, K2, r, s, T) =>
    (-K1 * T * Math.exp(-r * T) * normCdf(-bsD2(S, K1, r, s, T)) +
      K2 * T * Math.exp(-r * T) * normCdf(-bsD2(S, K2, r, s, T))) /
    100,
  vanna: (S, K1, K2, r, s, T) => {
    const d1a = bsD1(S, K1, r, s, T),
      d2a = d1a - s * Math.sqrt(T);
    const d1b = bsD1(S, K2, r, s, T),
      d2b = d1b - s * Math.sqrt(T);
    return (-normPdf(d1a) * d2a + normPdf(d1b) * d2b) / s;
  },
  volga: (S, K1, K2, r, s, T) => {
    const d1a = bsD1(S, K1, r, s, T),
      d2a = d1a - s * Math.sqrt(T);
    const d1b = bsD1(S, K2, r, s, T),
      d2b = d1b - s * Math.sqrt(T);
    return (
      (S *
        Math.sqrt(T) *
        (normPdf(d1a) * d1a * d2a - normPdf(d1b) * d1b * d2b)) /
      s /
      100
    );
  },
  charm: (S, K1, K2, r, s, T) => {
    const ch = (d1, d2) =>
      (-normPdf(d1) * (2 * r * T - d2 * s * Math.sqrt(T))) /
      (2 * T * s * Math.sqrt(T));
    const d1a = bsD1(S, K1, r, s, T),
      d2a = d1a - s * Math.sqrt(T);
    const d1b = bsD1(S, K2, r, s, T),
      d2b = d1b - s * Math.sqrt(T);
    return ch(d1a, d2a) - ch(d1b, d2b);
  },
};

// ─── Theme ────────────────────────────────────────────────────────────────────
const BG = '#f5f7fa',
  CARD = '#ffffff',
  BORDER = '#dde3ed',
  TEXT = '#1a2332',
  SUBTEXT = '#5a6a80',
  FAINT = '#e8ecf3';
const C = {
  blue: '#1a6ef5',
  orange: '#e05a00',
  green: '#1a9e4a',
  red: '#d42020',
  purple: '#6b3fcf',
  teal: '#0891b2',
  amber: '#b45309',
  pink: '#be185d',
  lime: '#4d7c0f',
};

// ─── Canvas helpers ───────────────────────────────────────────────────────────
function chartDims(canvas) {
  const dpr = window.devicePixelRatio || 1,
    W = canvas.clientWidth,
    H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const pad = { top: 32, right: 16, bottom: 38, left: 58 };
  return {
    ctx,
    W,
    H,
    pad,
    iW: W - pad.left - pad.right,
    iH: H - pad.top - pad.bottom,
  };
}
const toX = (v, mn, mx, p, iW) => p.left + ((v - mn) / (mx - mn)) * iW;
const toY = (v, mn, mx, p, iH) => p.top + iH - ((v - mn) / (mx - mn)) * iH;

function drawAxes(
  ctx,
  pad,
  iW,
  iH,
  xMn,
  xMx,
  yMn,
  yMx,
  xT = 5,
  yT = 5,
  title = '',
  spotF = null
) {
  ctx.save();
  for (let i = 0; i <= yT; i++) {
    const v = yMn + (i / yT) * (yMx - yMn),
      y = toY(v, yMn, yMx, pad, iH);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + iW, y);
    ctx.stroke();
    ctx.fillStyle = SUBTEXT;
    ctx.font = '9px system-ui';
    ctx.textAlign = 'right';
    const lbl =
      Math.abs(v) >= 10000
        ? (v / 1000).toFixed(0) + 'k'
        : Math.abs(v) >= 1000
        ? (v / 1000).toFixed(1) + 'k'
        : Math.abs(v) < 0.001
        ? v.toExponential(1)
        : v.toFixed(Math.abs(v) < 0.01 ? 4 : Math.abs(v) < 1 ? 3 : 1);
    ctx.fillText(lbl, pad.left - 5, y + 3);
  }
  for (let i = 0; i <= xT; i++) {
    const v = xMn + (i / xT) * (xMx - xMn),
      x = toX(v, xMn, xMx, pad, iW);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, pad.top + iH);
    ctx.stroke();
    ctx.fillStyle = SUBTEXT;
    ctx.font = '9px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('$' + v.toFixed(0), x, pad.top + iH + 15);
  }
  if (yMn < 0 && yMx > 0) {
    const y0 = toY(0, yMn, yMx, pad, iH);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(pad.left, y0);
    ctx.lineTo(pad.left + iW, y0);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (spotF !== null && spotF >= xMn && spotF <= xMx) {
    const xF = toX(spotF, xMn, xMx, pad, iW);
    ctx.strokeStyle = '#1a6ef540';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(xF, pad.top);
    ctx.lineTo(xF, pad.top + iH);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad.left, pad.top, iW, iH);
  ctx.fillStyle = TEXT;
  ctx.font = 'bold 11px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText(title, pad.left, pad.top - 10);
  ctx.restore();
}

function drawLine(
  ctx,
  ys,
  S,
  xMn,
  xMx,
  yMn,
  yMx,
  pad,
  iW,
  iH,
  color,
  width = 2,
  dash = []
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  S.forEach((s, i) => {
    const x = toX(s, xMn, xMx, pad, iW),
      y = toY(ys[i], yMn, yMx, pad, iH);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function Dashboard() {
  const [F1, setF1] = useState(87);
  const [F2, setF2] = useState(75);
  const [K1, setK1] = useState(80);
  const [K2, setK2] = useState(62);
  const [beta, setBeta] = useState(0.7);
  const [sigma, setSigma] = useState(0.45);
  const [T, setT] = useState(45 / 365);
  const [lot] = useState(1000);
  const [tab, setTab] = useState('payoff');
  const [tableStep, setTableStep] = useState(5);
  // Capital & Returns inputs
  const [targetSpot, setTargetSpot] = useState(70);
  const [calMargin, setCalMargin] = useState(5000); // $ calendar spread margin (editable)

  const refs = {
    payoff: useRef(null),
    pnl: useRef(null),
    delta: useRef(null),
    gamma: useRef(null),
    vega: useRef(null),
    theta: useRef(null),
    rho: useRef(null),
    vanna: useRef(null),
    volga: useRef(null),
    charm: useRef(null),
  };

  const compute = useCallback(() => {
    const r = 0.0425,
      N = 250;
    const S = Array.from({ length: N }, (_, i) => 40 + (i / (N - 1)) * 90); // $40–$130

    // Put premiums at current F1
    const P1 = bsPut(F1, K1, r, sigma, T);
    const P2 = bsPut(F1, K2, r, sigma, T);
    const netPrem = P1 - P2;

    // P&L at expiry across spot range
    // Calendar: short F1, long β·F2 — front month moves 1:1 with spot, back month moves β:1
    const calPnl = S.map((s) => (F1 - s + beta * (s - F2)) * lot);
    // Put spread: long K1 put + short K2 put, net of premium paid
    const putPnl = S.map(
      (s) => (Math.max(K1 - s, 0) - Math.max(K2 - s, 0) - netPrem) * lot
    );
    const totalPnl = S.map((_, i) => calPnl[i] + putPnl[i]);

    // Greeks curves across spot range
    const curves = {};
    Object.keys(G).forEach((k) => {
      curves[k] = S.map((s) =>
        k === 'delta'
          ? G[k](s, K1, K2, r, sigma, T, beta)
          : G[k](s, K1, K2, r, sigma, T)
      );
    });
    // Greeks at current spot F1
    const sg = {};
    Object.keys(G).forEach((k) => {
      sg[k] =
        k === 'delta'
          ? G[k](F1, K1, K2, r, sigma, T, beta)
          : G[k](F1, K1, K2, r, sigma, T);
    });

    // Monte Carlo with Poisson jump diffusion (2% daily jump probability)
    // Upside jumps biased to model geopolitical spike risk; downside for supply resolution
    const sims = 20000,
      lambda = 0.02;
    const pnlArr = Array.from({ length: sims }, () => {
      const days = Math.round(T * 365);
      let s = F1;
      for (let d = 0; d < days; d++) {
        const dt = 1 / 365;
        const j =
          Math.random() < lambda ? (Math.random() > 0.4 ? 0.12 : -0.08) * s : 0;
        s = Math.max(
          1,
          s *
            Math.exp(
              (r - 0.5 * sigma ** 2) * dt + sigma * Math.sqrt(dt) * randNormal()
            ) +
            j
        );
      }
      return (
        (F1 - s + beta * (s - F2)) * lot +
        (Math.max(K1 - s, 0) - Math.max(K2 - s, 0) - netPrem) * lot
      );
    });
    pnlArr.sort((a, b) => a - b);
    const i95 = Math.floor(0.05 * sims),
      i99 = Math.floor(0.01 * sims);
    const mean = pnlArr.reduce((a, b) => a + b, 0) / sims;
    const variance = pnlArr.reduce((a, b) => a + (b - mean) ** 2, 0) / sims;
    const std = Math.sqrt(variance);
    return {
      S,
      calPnl,
      putPnl,
      totalPnl,
      curves,
      sg,
      pnlArr,
      P1,
      P2,
      netPrem,
      VaR95: pnlArr[i95],
      VaR99: pnlArr[i99],
      CVaR95: pnlArr.slice(0, i95).reduce((a, b) => a + b, 0) / i95,
      CVaR99: pnlArr.slice(0, i99).reduce((a, b) => a + b, 0) / i99,
      mean,
      std,
      skew: pnlArr.reduce((a, b) => a + ((b - mean) / std) ** 3, 0) / sims,
      kurt: pnlArr.reduce((a, b) => a + ((b - mean) / std) ** 4, 0) / sims - 3,
      maxGain: pnlArr[sims - 1],
      maxLoss: pnlArr[0],
      probProfit: pnlArr.filter((p) => p > 0).length / sims,
      sharpe: mean / std,
    };
  }, [F1, F2, K1, K2, beta, sigma, T, lot]);

  // ─── Draw payoff chart ────────────────────────────────────────────────────────
  const drawPayoff = useCallback(
    (d) => {
      const cv = refs.payoff.current;
      if (!cv) return;
      const { ctx, pad, iW, iH } = chartDims(cv);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const all = [...d.totalPnl, ...d.calPnl, ...d.putPnl];
      const yMn = Math.min(...all) * 1.12,
        yMx = Math.max(...all) * 1.12;
      const xMn = 40,
        xMx = 130;
      drawAxes(
        ctx,
        pad,
        iW,
        iH,
        xMn,
        xMx,
        yMn,
        yMx,
        6,
        5,
        'Payoff at Expiry ($ per lot)',
        F1
      );
      // Profit fill
      ctx.save();
      ctx.beginPath();
      d.S.forEach((s, i) => {
        const x = toX(s, xMn, xMx, pad, iW),
          y = toY(Math.max(d.totalPnl[i], 0), yMn, yMx, pad, iH);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.lineTo(toX(xMx, xMn, xMx, pad, iW), toY(0, yMn, yMx, pad, iH));
      ctx.lineTo(toX(xMn, xMn, xMx, pad, iW), toY(0, yMn, yMx, pad, iH));
      ctx.closePath();
      ctx.fillStyle = 'rgba(26,110,245,0.08)';
      ctx.fill();
      ctx.restore();
      // Loss fill
      ctx.save();
      ctx.beginPath();
      d.S.forEach((s, i) => {
        const x = toX(s, xMn, xMx, pad, iW),
          y = toY(Math.min(d.totalPnl[i], 0), yMn, yMx, pad, iH);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.lineTo(toX(xMx, xMn, xMx, pad, iW), toY(0, yMn, yMx, pad, iH));
      ctx.lineTo(toX(xMn, xMn, xMx, pad, iW), toY(0, yMn, yMx, pad, iH));
      ctx.closePath();
      ctx.fillStyle = 'rgba(212,32,32,0.07)';
      ctx.fill();
      ctx.restore();
      // Leg lines
      drawLine(
        ctx,
        d.calPnl,
        d.S,
        xMn,
        xMx,
        yMn,
        yMx,
        pad,
        iW,
        iH,
        C.teal,
        1.5,
        [6, 4]
      );
      drawLine(
        ctx,
        d.putPnl,
        d.S,
        xMn,
        xMx,
        yMn,
        yMx,
        pad,
        iW,
        iH,
        C.orange,
        1.5,
        [3, 3]
      );
      drawLine(
        ctx,
        d.totalPnl,
        d.S,
        xMn,
        xMx,
        yMn,
        yMx,
        pad,
        iW,
        iH,
        C.blue,
        2.5
      );
      // Strike verticals
      [
        [K1, C.orange, 'K1'],
        [K2, C.red, 'K2'],
      ].forEach(([k, col, lbl], idx) => {
        if (k < xMn || k > xMx) return;
        const kx = toX(k, xMn, xMx, pad, iW);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(kx, pad.top);
        ctx.lineTo(kx, pad.top + iH);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 9px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(`${lbl} $${k}`, kx, pad.top + iH + (idx === 0 ? 26 : 34));
        ctx.restore();
      });
      // Legend
      [
        [C.blue, 'Total', []],
        [C.teal, 'Calendar', [6, 4]],
        [C.orange, 'Put Spread', [3, 3]],
      ].reduce((lx, [col, lbl, dash]) => {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(lx, pad.top + 12);
        ctx.lineTo(lx + 18, pad.top + 12);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = TEXT;
        ctx.font = '10px system-ui';
        ctx.textAlign = 'left';
        ctx.fillText(lbl, lx + 22, pad.top + 16);
        ctx.restore();
        return lx + lbl.length * 7 + 36;
      }, pad.left + 6);
    },
    [F1, K1, K2]
  );

  // ─── Draw greek curve ─────────────────────────────────────────────────────────
  const drawGreekCanvas = useCallback(
    (key, arr, S, color, title, spotVal) => {
      const cv = refs[key].current;
      if (!cv) return;
      const { ctx, pad, iW, iH } = chartDims(cv);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const yMn = Math.min(...arr) * 1.2,
        yMx = Math.max(...arr) * 1.2;
      const xMn = S[0],
        xMx = S[S.length - 1];
      drawAxes(ctx, pad, iW, iH, xMn, xMx, yMn, yMx, 5, 4, title, F1);
      ctx.save();
      ctx.beginPath();
      S.forEach((s, i) => {
        const x = toX(s, xMn, xMx, pad, iW),
          y = toY(arr[i], yMn, yMx, pad, iH);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.lineTo(toX(xMx, xMn, xMx, pad, iW), toY(0, yMn, yMx, pad, iH));
      ctx.lineTo(toX(xMn, xMn, xMx, pad, iW), toY(0, yMn, yMx, pad, iH));
      ctx.closePath();
      ctx.fillStyle = color + '18';
      ctx.fill();
      ctx.restore();
      drawLine(ctx, arr, S, xMn, xMx, yMn, yMx, pad, iW, iH, color, 2);
      const sx = toX(F1, xMn, xMx, pad, iW),
        sy = toY(spotVal, yMn, yMx, pad, iH);
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = TEXT;
      ctx.font = 'bold 9px system-ui';
      ctx.textAlign = 'left';
      ctx.fillText(
        spotVal.toFixed(
          Math.abs(spotVal) < 0.001 ? 5 : Math.abs(spotVal) < 0.1 ? 4 : 3
        ),
        sx + 8,
        sy + (sy > pad.top + iH / 2 ? -4 : 10)
      );
    },
    [F1]
  );

  // ─── Draw P&L histogram ───────────────────────────────────────────────────────
  const drawPnL = useCallback((d) => {
    const cv = refs.pnl.current;
    if (!cv) return;
    const { ctx, pad, iW, iH } = chartDims(cv);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const bins = 70,
      xMn = d.pnlArr[0],
      xMx = d.pnlArr[d.pnlArr.length - 1];
    const bw = (xMx - xMn) / bins;
    const counts = new Array(bins).fill(0);
    d.pnlArr.forEach((v) => {
      const b = Math.min(Math.floor((v - xMn) / bw), bins - 1);
      counts[b]++;
    });
    const yMx = Math.max(...counts) * 1.12;
    drawAxes(
      ctx,
      pad,
      iW,
      iH,
      xMn,
      xMx,
      0,
      yMx,
      6,
      4,
      'P&L Distribution  ·  20,000 Sims  ·  Jump-Diffusion (λ=2%/day)'
    );
    counts.forEach((c, i) => {
      const bx = xMn + i * bw,
        x = toX(bx, xMn, xMx, pad, iW),
        x2 = toX(bx + bw * 0.88, xMn, xMx, pad, iW);
      const y = toY(c, 0, yMx, pad, iH),
        y0 = toY(0, 0, yMx, pad, iH);
      ctx.fillStyle = bx < 0 ? 'rgba(212,32,32,0.35)' : 'rgba(26,110,245,0.3)';
      ctx.fillRect(x, y, x2 - x, y0 - y);
      ctx.strokeStyle = bx < 0 ? 'rgba(212,32,32,0.6)' : 'rgba(26,110,245,0.5)';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(x, y, x2 - x, y0 - y);
    });
    [
      [d.VaR95, C.orange, 'VaR 95%'],
      [d.VaR99, C.red, 'VaR 99%'],
    ].forEach(([v, col, lbl]) => {
      const vx = toX(v, xMn, xMx, pad, iW);
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(vx, pad.top);
      ctx.lineTo(vx, pad.top + iH);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = 'bold 9px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, vx, pad.top + 11);
      ctx.restore();
    });
    const ex = toX(d.mean, xMn, xMx, pad, iW);
    ctx.save();
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(ex, pad.top);
    ctx.lineTo(ex, pad.top + iH);
    ctx.stroke();
    ctx.fillStyle = C.blue;
    ctx.font = 'bold 9px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('Mean', ex, pad.top + 11);
    ctx.restore();
  }, []);

  useEffect(() => {
    const d = compute();
    if (tab === 'payoff') drawPayoff(d);
    if (tab === 'greeks') {
      const { S, curves, sg } = d;
      drawGreekCanvas(
        'delta',
        curves.delta,
        S,
        C.blue,
        'Δ Delta — Net directional exposure',
        sg.delta
      );
      drawGreekCanvas(
        'gamma',
        curves.gamma,
        S,
        C.green,
        'Γ Gamma — Put spread convexity',
        sg.gamma
      );
      drawGreekCanvas(
        'vega',
        curves.vega,
        S,
        C.amber,
        'ν Vega — P&L per +1% vol move',
        sg.vega
      );
      drawGreekCanvas(
        'theta',
        curves.theta,
        S,
        C.red,
        'Θ Theta — Daily time decay',
        sg.theta
      );
      drawGreekCanvas(
        'rho',
        curves.rho,
        S,
        C.purple,
        'ρ Rho — per +1% rate change',
        sg.rho
      );
      drawGreekCanvas(
        'vanna',
        curves.vanna,
        S,
        C.orange,
        'Vanna — dΔ/dσ cross sensitivity',
        sg.vanna
      );
      drawGreekCanvas(
        'volga',
        curves.volga,
        S,
        C.teal,
        'Volga — dν/dσ vol convexity',
        sg.volga
      );
      drawGreekCanvas(
        'charm',
        curves.charm,
        S,
        C.lime,
        'Charm — dΔ/dt daily delta bleed',
        sg.charm
      );
    }
    if (tab === 'risk') drawPnL(d);
  }, [compute, tab, drawPayoff, drawGreekCanvas, drawPnL]);

  const d = compute();
  const { sg } = d;
  const r = 0.0425;
  const fmt = (n) =>
    (n >= 0 ? '+' : '') +
    n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  const fmtPct = (n) => (n * 100).toFixed(1) + '%';
  const fmtD = (n) => `$${n.toFixed(2)}`;

  const tableRows = useCallback(() => {
    const rows = [];
    const rr = 0.0425;
    const P1 = bsPut(F1, K1, rr, sigma, T),
      P2 = bsPut(F1, K2, rr, sigma, T),
      netP = P1 - P2;
    for (let spot = 40; spot <= 130; spot += tableStep) {
      const cal = (F1 - spot + beta * (spot - F2)) * lot;
      const put =
        (Math.max(K1 - spot, 0) - Math.max(K2 - spot, 0) - netP) * lot;
      const delta = G.delta(spot, K1, K2, rr, sigma, T, beta);
      rows.push({ spot, cal, put, total: cal + put, delta });
    }
    return rows;
  }, [F1, F2, K1, K2, beta, sigma, T, lot, tableStep]);

  // ─── Sub-components ───────────────────────────────────────────────────────────
  const Slider = ({ label, value, min, max, step, onChange, display }) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ color: SUBTEXT, fontSize: 11, fontWeight: 500 }}>
          {label}
        </span>
        <span style={{ color: C.blue, fontSize: 13, fontWeight: 700 }}>
          {display || value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: C.blue, cursor: 'pointer' }}
      />
    </div>
  );

  const MCard = ({ label, value, color, sub }) => (
    <div
      style={{
        background: CARD,
        border: `1px solid ${BORDER}`,
        borderLeft: `3px solid ${color}`,
        borderRadius: 6,
        padding: '8px 12px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}
    >
      <div>
        <div style={{ color: SUBTEXT, fontSize: 10, fontWeight: 500 }}>
          {label}
        </div>
        {sub && (
          <div style={{ color: '#94a3b8', fontSize: 9, marginTop: 1 }}>
            {sub}
          </div>
        )}
      </div>
      <span style={{ color, fontSize: 13, fontWeight: 700 }}>{value}</span>
    </div>
  );

  const Tab = ({ id, label }) => (
    <button
      onClick={() => setTab(id)}
      style={{
        background: tab === id ? C.blue : 'transparent',
        border: `1px solid ${tab === id ? C.blue : BORDER}`,
        borderRadius: 6,
        color: tab === id ? '#fff' : SUBTEXT,
        fontSize: 11,
        fontWeight: 600,
        padding: '7px 20px',
        cursor: 'pointer',
        transition: 'all 0.15s',
      }}
    >
      {label}
    </button>
  );

  const greekMeta = [
    { sym: 'Δ', name: 'Delta', v: sg.delta, col: C.blue, dp: 4 },
    { sym: 'Γ', name: 'Gamma', v: sg.gamma, col: C.green, dp: 5 },
    { sym: 'ν', name: 'Vega', v: sg.vega, col: C.amber, dp: 3 },
    { sym: 'Θ', name: 'Theta', v: sg.theta, col: C.red, dp: 3 },
    { sym: 'ρ', name: 'Rho', v: sg.rho, col: C.purple, dp: 3 },
    { sym: 'Va', name: 'Vanna', v: sg.vanna, col: C.orange, dp: 4 },
    { sym: 'Vo', name: 'Volga', v: sg.volga, col: C.teal, dp: 4 },
    { sym: 'Ch', name: 'Charm', v: sg.charm, col: C.lime, dp: 5 },
  ];

  return (
    <div
      style={{
        background: BG,
        minHeight: '100vh',
        padding: 20,
        fontFamily: 'system-ui,-apple-system,sans-serif',
        color: TEXT,
      }}
    >
      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <div
        style={{
          borderBottom: `1px solid ${BORDER}`,
          paddingBottom: 14,
          marginBottom: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: SUBTEXT,
              letterSpacing: 2,
              fontWeight: 500,
              marginBottom: 3,
            }}
          >
            WTI CRUDE OIL · STRUCTURED MACRO TRADE · US–IRAN REVERSION
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: TEXT }}>
            Bear Calendar Spread + Put Spread &nbsp;·&nbsp; Strategy Dashboard
          </div>
        </div>
        <div
          style={{
            textAlign: 'right',
            fontSize: 11,
            color: SUBTEXT,
            lineHeight: 1.8,
          }}
        >
          <div>
            r = 4.25% · Lot = {lot} bbl · β = {beta.toFixed(2)}
          </div>
          <div>Jump-Diffusion MC (λ=2%/day) · Black-Scholes · 20k Sims</div>
        </div>
      </div>

      {/* ── Parameter Sliders ────────────────────────────────────────────────── */}
      <div
        style={{
          background: CARD,
          border: `1px solid ${BORDER}`,
          borderRadius: 10,
          padding: '16px 20px',
          marginBottom: 16,
          boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7,1fr)',
            gap: 22,
          }}
        >
          <Slider
            label="F1 Front (Short)"
            value={F1}
            min={60}
            max={130}
            step={0.5}
            onChange={setF1}
            display={`$${F1.toFixed(1)}`}
          />
          <Slider
            label="F2 Back (Long)"
            value={F2}
            min={50}
            max={110}
            step={0.5}
            onChange={setF2}
            display={`$${F2.toFixed(1)}`}
          />
          <Slider
            label="β Back Sensitivity"
            value={beta}
            min={0.4}
            max={1.0}
            step={0.01}
            onChange={setBeta}
            display={beta.toFixed(2)}
          />
          <Slider
            label="K1 Long Put Strike"
            value={K1}
            min={60}
            max={120}
            step={0.5}
            onChange={setK1}
            display={`$${K1.toFixed(1)}`}
          />
          <Slider
            label="K2 Short Put Strike"
            value={K2}
            min={40}
            max={85}
            step={0.5}
            onChange={setK2}
            display={`$${K2.toFixed(1)}`}
          />
          <Slider
            label="Implied Vol (σ)"
            value={sigma}
            min={0.15}
            max={0.8}
            step={0.01}
            onChange={setSigma}
            display={(sigma * 100).toFixed(0) + '%'}
          />
          <Slider
            label="Days to Expiry"
            value={T}
            min={7 / 365}
            max={90 / 365}
            step={1 / 365}
            onChange={setT}
            display={Math.round(T * 365) + 'd'}
          />
        </div>
      </div>

      {/* ── Capital & Returns Panel ──────────────────────────────────────────── */}
      {(() => {
        const putDebit = d.netPrem * lot;
        const totalCap = putDebit + calMargin;
        const calAtTarget = (F1 - targetSpot + beta * (targetSpot - F2)) * lot;
        const putAtTarget =
          (Math.max(K1 - targetSpot, 0) -
            Math.max(K2 - targetSpot, 0) -
            d.netPrem) *
          lot;
        const totalPnlAt = calAtTarget + putAtTarget;
        const roic = totalCap > 0 ? totalPnlAt / totalCap : 0;
        const calBE = (F1 - beta * F2) / (1 - beta); // upside break-even spot
        const maxDefinedLoss = -putDebit; // worst-case put spread (calendar is uncapped)
        const pnlColor = totalPnlAt >= 0 ? C.green : C.red;
        const roicColor = roic >= 0 ? C.green : C.red;
        return (
          <div
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              padding: '16px 20px',
              marginBottom: 16,
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: TEXT,
                  letterSpacing: 0.3,
                }}
              >
                Capital &amp; Returns{' '}
                <span style={{ color: SUBTEXT, fontWeight: 400, fontSize: 11 }}>
                  — live, interactive
                </span>
              </div>
              <div style={{ fontSize: 10, color: SUBTEXT }}>
                Calendar break-even:{' '}
                <span
                  style={{
                    color: calBE > F1 ? C.orange : C.green,
                    fontWeight: 700,
                  }}
                >
                  ${calBE.toFixed(1)}
                </span>
                &nbsp;·&nbsp; Put spread max loss (capped):{' '}
                <span style={{ color: C.red, fontWeight: 700 }}>
                  $
                  {putDebit.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}
                </span>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr 1fr',
                gap: 10,
                marginBottom: 14,
              }}
            >
              {/* Metric tiles */}
              {[
                {
                  label: 'Put Spread Debit',
                  value: `$${putDebit.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}`,
                  sub: `${fmtD(d.netPrem)}/bbl · fixed cost`,
                  col: C.orange,
                },
                {
                  label: 'Calendar Margin',
                  value: `$${calMargin.toLocaleString()}`,
                  sub: 'SPAN exchange margin (editable)',
                  col: C.teal,
                },
                {
                  label: 'Total Committed Cap.',
                  value: `$${totalCap.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}`,
                  sub: 'Put debit + calendar margin',
                  col: C.purple,
                },
                {
                  label: `P&L at $${targetSpot}`,
                  value: `${fmt(totalPnlAt)}`,
                  sub: `Cal ${fmt(calAtTarget)}  ·  Put ${fmt(putAtTarget)}`,
                  col: pnlColor,
                },
                {
                  label: 'Return on Cap.',
                  value: `${roic >= 0 ? '+' : ''}${(roic * 100).toFixed(1)}%`,
                  sub: `P&L ÷ committed capital`,
                  col: roicColor,
                },
                {
                  label: 'Max Defined Loss',
                  value: `${fmt(maxDefinedLoss)}`,
                  sub: 'Put debit only · calendar uncapped above BE',
                  col: C.red,
                },
              ].map(({ label, value, sub, col }) => (
                <div
                  key={label}
                  style={{
                    background: FAINT,
                    border: `1px solid ${BORDER}`,
                    borderLeft: `3px solid ${col}`,
                    borderRadius: 7,
                    padding: '10px 12px',
                  }}
                >
                  <div
                    style={{
                      color: SUBTEXT,
                      fontSize: 9,
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      marginBottom: 4,
                    }}
                  >
                    {label}
                  </div>
                  <div
                    style={{
                      color: col,
                      fontSize: 15,
                      fontWeight: 800,
                      marginBottom: 3,
                    }}
                  >
                    {value}
                  </div>
                  <div style={{ color: SUBTEXT, fontSize: 9, lineHeight: 1.4 }}>
                    {sub}
                  </div>
                </div>
              ))}
            </div>

            {/* Interactive sliders */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 20,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <span
                    style={{ color: SUBTEXT, fontSize: 11, fontWeight: 600 }}
                  >
                    Target Exit Price
                  </span>
                  <span
                    style={{ color: C.blue, fontSize: 13, fontWeight: 700 }}
                  >
                    ${targetSpot}
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={F1}
                  step={1}
                  value={targetSpot}
                  onChange={(e) => setTargetSpot(Number(e.target.value))}
                  style={{
                    width: '100%',
                    accentColor: C.blue,
                    cursor: 'pointer',
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 9,
                    color: SUBTEXT,
                  }}
                >
                  <span>$30 (crash)</span>
                  <span>K2 ${K2}</span>
                  <span>K1 ${K1}</span>
                  <span>F1 ${F1}</span>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <span
                    style={{ color: SUBTEXT, fontSize: 11, fontWeight: 600 }}
                  >
                    Calendar Spread Margin ($)
                  </span>
                  <span
                    style={{ color: C.teal, fontSize: 13, fontWeight: 700 }}
                  >
                    ${calMargin.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min={1000}
                  max={20000}
                  step={250}
                  value={calMargin}
                  onChange={(e) => setCalMargin(Number(e.target.value))}
                  style={{
                    width: '100%',
                    accentColor: C.teal,
                    cursor: 'pointer',
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 9,
                    color: SUBTEXT,
                  }}
                >
                  <span>$1k (min)</span>
                  <span>$5k (typical)</span>
                  <span>$10k (stressed)</span>
                  <span>$20k</span>
                </div>
              </div>
            </div>

            {/* Scenario strip — key spots at a glance */}
            <div
              style={{
                marginTop: 14,
                display: 'grid',
                gridTemplateColumns: 'repeat(8,1fr)',
                gap: 6,
              }}
            >
              {[50, 60, 70, 80, 90, 100, 120, 140].map((sp) => {
                const c = (F1 - sp + beta * (sp - F2)) * lot;
                const p =
                  (Math.max(K1 - sp, 0) - Math.max(K2 - sp, 0) - d.netPrem) *
                  lot;
                const tot = c + p;
                const rtn = totalCap > 0 ? tot / totalCap : 0;
                const isTarget = sp === targetSpot;
                return (
                  <div
                    key={sp}
                    onClick={() => setTargetSpot(sp)}
                    style={{
                      background: isTarget
                        ? tot >= 0
                          ? '#ecfdf5'
                          : '#fef2f2'
                        : FAINT,
                      border: `1px solid ${
                        isTarget ? (tot >= 0 ? C.green : C.red) : BORDER
                      }`,
                      borderRadius: 6,
                      padding: '8px 6px',
                      textAlign: 'center',
                      cursor: 'pointer',
                      boxShadow: isTarget
                        ? `0 0 0 2px ${tot >= 0 ? C.green : C.red}33`
                        : 'none',
                    }}
                  >
                    <div
                      style={{ color: SUBTEXT, fontSize: 9, fontWeight: 600 }}
                    >
                      ${sp}
                    </div>
                    <div
                      style={{
                        color: tot >= 0 ? C.green : C.red,
                        fontSize: 11,
                        fontWeight: 700,
                        margin: '2px 0',
                      }}
                    >
                      {tot >= 0 ? '+' : ''}
                      {(tot / 1000).toFixed(1)}k
                    </div>
                    <div
                      style={{
                        color: rtn >= 0 ? C.green : C.red,
                        fontSize: 9,
                        fontWeight: 600,
                      }}
                    >
                      {rtn >= 0 ? '+' : ''}
                      {(rtn * 100).toFixed(0)}%
                    </div>
                  </div>
                );
              })}
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 9,
                color: SUBTEXT,
                textAlign: 'right',
              }}
            >
              Click any scenario tile to set target · Returns shown as % of
              total committed capital
            </div>
          </div>
        );
      })()}

      {/* ── Greeks Summary Bar ───────────────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(8,1fr)',
          gap: 6,
          marginBottom: 16,
        }}
      >
        {greekMeta.map(({ sym, name, v, col, dp }) => (
          <div
            key={name}
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderTop: `3px solid ${col}`,
              borderRadius: 7,
              padding: '9px 10px',
              textAlign: 'center',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}
          >
            <div
              style={{
                color: col,
                fontSize: 16,
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              {sym}
            </div>
            <div
              style={{
                color: SUBTEXT,
                fontSize: 9,
                fontWeight: 500,
                margin: '3px 0 2px',
                letterSpacing: 0.5,
              }}
            >
              {name}
            </div>
            <div style={{ color: TEXT, fontSize: 11, fontWeight: 700 }}>
              {v.toFixed(dp)}
            </div>
          </div>
        ))}
      </div>

      {/* ── Tab Bar ──────────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <Tab id="payoff" label="Payoff" />
        <Tab id="greeks" label="Greeks" />
        <Tab id="risk" label="Risk Metrics" />
        <Tab id="table" label="P&L Table" />
      </div>

      {/* ══ PAYOFF TAB ══════════════════════════════════════════════════════════ */}
      {tab === 'payoff' && (
        <div
          style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}
        >
          <div
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              padding: 4,
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            }}
          >
            <canvas
              ref={refs.payoff}
              style={{ width: '100%', height: 340, display: 'block' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Trade structure */}
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 16,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: SUBTEXT,
                  letterSpacing: 1,
                  marginBottom: 12,
                  textTransform: 'uppercase',
                }}
              >
                Trade Structure
              </div>
              {[
                [C.teal, 'Leg 1', 'Short Front Futures', `F1 @ $${F1}`],
                [
                  C.blue,
                  'Leg 2',
                  `Long Back Futures (β=${beta.toFixed(2)})`,
                  `F2 @ $${F2}  ·  Spread $${(F1 - F2).toFixed(0)}/bbl`,
                ],
                [
                  C.orange,
                  'Leg 3',
                  'Long Put K1 — floor protection',
                  `Strike $${K1}  ·  Prem ${fmtD(d.P1)}/bbl`,
                ],
                [
                  C.red,
                  'Leg 4',
                  'Short Put K2 — premium finance',
                  `Strike $${K2}  ·  Credit ${fmtD(d.P2)}/bbl`,
                ],
              ].map(([col, leg, name, v]) => (
                <div
                  key={leg}
                  style={{
                    background: FAINT,
                    border: `1px solid ${BORDER}`,
                    borderLeft: `3px solid ${col}`,
                    borderRadius: 6,
                    padding: '9px 12px',
                    marginBottom: 8,
                  }}
                >
                  <div style={{ color: SUBTEXT, fontSize: 10 }}>{leg}</div>
                  <div style={{ color: col, fontSize: 12, fontWeight: 700 }}>
                    {name}
                  </div>
                  <div style={{ color: TEXT, fontSize: 11, marginTop: 2 }}>
                    {v}
                  </div>
                </div>
              ))}
              <div
                style={{ height: 1, background: BORDER, margin: '10px 0' }}
              />
              {[
                ['Net Debit (put spread)', fmtD(d.netPrem) + '/bbl', C.orange],
                ['Total Premium Cost', fmt(-d.netPrem * lot), C.red],
                ['Put Spread Width', `$${(K1 - K2).toFixed(0)}/bbl`, C.blue],
                ['Max Put Profit', fmt((K1 - K2 - d.netPrem) * lot), C.green],
                ['Calendar Spread', `$${(F1 - F2).toFixed(1)}/bbl`, C.teal],
                [
                  'σ√T (vol·time)',
                  `${(sigma * Math.sqrt(T) * 100).toFixed(1)}%`,
                  C.amber,
                ],
              ].map(([l, v, c]) => (
                <div
                  key={l}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '5px 0',
                    borderBottom: `1px solid ${FAINT}`,
                  }}
                >
                  <span style={{ color: SUBTEXT, fontSize: 11 }}>{l}</span>
                  <span style={{ color: c, fontSize: 11, fontWeight: 700 }}>
                    {v}
                  </span>
                </div>
              ))}
            </div>
            {/* Quick risk */}
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 16,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: SUBTEXT,
                  letterSpacing: 1,
                  marginBottom: 10,
                  textTransform: 'uppercase',
                }}
              >
                Quick Risk
              </div>
              {[
                ['Expected P&L', fmt(d.mean), C.blue],
                ['VaR 95%', fmt(d.VaR95), C.orange],
                ['Prob. Profit', fmtPct(d.probProfit), C.green],
                ['Max Loss', fmt(d.maxLoss), C.red],
              ].map(([l, v, c]) => (
                <div
                  key={l}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '5px 0',
                    borderBottom: `1px solid ${FAINT}`,
                  }}
                >
                  <span style={{ color: SUBTEXT, fontSize: 11 }}>{l}</span>
                  <span style={{ color: c, fontSize: 12, fontWeight: 700 }}>
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ══ GREEKS TAB ══════════════════════════════════════════════════════════ */}
      {tab === 'greeks' && (
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4,1fr)',
              gap: 10,
              marginBottom: 10,
            }}
          >
            {[
              {
                k: 'delta',
                col: C.blue,
                sym: 'Δ Delta',
                v: sg.delta,
                desc: `Futures contribute -(1-β)=${(-(1 - beta)).toFixed(
                  2
                )}. Put spread adds N(d1,K1)-N(d1,K2). Net bearish near F1.`,
              },
              {
                k: 'gamma',
                col: C.green,
                sym: 'Γ Gamma',
                v: sg.gamma,
                desc: 'Positive gamma from put spread. Long K1 gamma dominates short K2 gamma — favours sharp downside moves.',
              },
              {
                k: 'vega',
                col: C.amber,
                sym: 'ν Vega',
                v: sg.vega,
                desc: 'Net long vega from put spread (long K1 vega > short K2 vega). Vol crush on de-escalation hurts.',
              },
              {
                k: 'theta',
                col: C.red,
                sym: 'Θ Theta',
                v: sg.theta,
                desc: 'Net theta from put spread. K1 decays faster than K2. Daily cost of holding optionality.',
              },
            ].map(({ k, col, sym, v, desc }) => (
              <div
                key={k}
                style={{
                  background: CARD,
                  border: `1px solid ${BORDER}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}
              >
                <canvas
                  ref={refs[k]}
                  style={{
                    width: '100%',
                    height: 190,
                    display: 'block',
                    background: BG,
                  }}
                />
                <div
                  style={{
                    padding: '10px 12px',
                    borderTop: `1px solid ${BORDER}`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ color: col, fontSize: 12, fontWeight: 700 }}>
                      {sym}
                    </span>
                    <span
                      style={{ color: TEXT, fontSize: 12, fontWeight: 700 }}
                    >
                      {v.toFixed(5)}
                    </span>
                  </div>
                  <div
                    style={{ color: SUBTEXT, fontSize: 10, lineHeight: 1.5 }}
                  >
                    {desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4,1fr)',
              gap: 10,
              marginBottom: 12,
            }}
          >
            {[
              {
                k: 'rho',
                col: C.purple,
                sym: 'ρ Rho',
                v: sg.rho,
                desc: 'Long K2 put rho partially offsets short K1 put rho. Net negative — profits if rates fall.',
              },
              {
                k: 'vanna',
                col: C.orange,
                sym: 'Vanna',
                v: sg.vanna,
                desc: 'dΔ/dσ. Delta shifts as vol moves. Positive vanna means delta becomes more negative if vol rises.',
              },
              {
                k: 'volga',
                col: C.teal,
                sym: 'Volga',
                v: sg.volga,
                desc: 'Vol convexity. Long vol of vol from put spread. Profits if implied vol moves sharply in either direction.',
              },
              {
                k: 'charm',
                col: C.lime,
                sym: 'Charm',
                v: sg.charm,
                desc: 'dΔ/dt. Delta bleeds toward zero on both puts as expiry approaches. Monitor as T→0.',
              },
            ].map(({ k, col, sym, v, desc }) => (
              <div
                key={k}
                style={{
                  background: CARD,
                  border: `1px solid ${BORDER}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}
              >
                <canvas
                  ref={refs[k]}
                  style={{
                    width: '100%',
                    height: 190,
                    display: 'block',
                    background: BG,
                  }}
                />
                <div
                  style={{
                    padding: '10px 12px',
                    borderTop: `1px solid ${BORDER}`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ color: col, fontSize: 12, fontWeight: 700 }}>
                      {sym}
                    </span>
                    <span
                      style={{ color: TEXT, fontSize: 12, fontWeight: 700 }}
                    >
                      {v.toFixed(5)}
                    </span>
                  </div>
                  <div
                    style={{ color: SUBTEXT, fontSize: 10, lineHeight: 1.5 }}
                  >
                    {desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {/* Taylor attribution */}
          <div
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              padding: 16,
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: TEXT,
                marginBottom: 4,
              }}
            >
              P&L Attribution
            </div>
            <div style={{ fontSize: 11, color: SUBTEXT, marginBottom: 12 }}>
              2nd-order Taylor: ΔPnL ≈ Δ·δS + ½Γ·δS² + ν·δσ·100 + Θ·δt
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(6,1fr)',
                gap: 8,
              }}
            >
              {[
                { l: 'δS = −$5', dS: -5, dV: 0, dT: 0 },
                { l: 'δS = −$10', dS: -10, dV: 0, dT: 0 },
                { l: 'δS = −$20', dS: -20, dV: 0, dT: 0 },
                { l: 'δS = +$5', dS: 5, dV: 0, dT: 0 },
                { l: 'δS = +$10', dS: 10, dV: 0, dT: 0 },
                { l: 'δS = +$20', dS: 20, dV: 0, dT: 0 },
                { l: 'δσ = +10%', dS: 0, dV: 0.1, dT: 0 },
                { l: 'δσ = −10%', dS: 0, dV: -0.1, dT: 0 },
                { l: 'δσ = +20%', dS: 0, dV: 0.2, dT: 0 },
                { l: 'δt = 1 day', dS: 0, dV: 0, dT: 1 },
                { l: 'δt = 7 days', dS: 0, dV: 0, dT: 7 },
                { l: '−$10, +10%', dS: -10, dV: 0.1, dT: 0 },
              ].map(({ l, dS, dV, dT }) => {
                const pnl =
                  (sg.delta * dS +
                    0.5 * sg.gamma * dS ** 2 +
                    sg.vega * dV * 100 +
                    sg.theta * dT) *
                  lot;
                return (
                  <div
                    key={l}
                    style={{
                      background: pnl >= 0 ? '#f0f9f4' : '#fef2f2',
                      border: `1px solid ${pnl >= 0 ? '#bbf7d0' : '#fecaca'}`,
                      borderRadius: 6,
                      padding: '9px 11px',
                    }}
                  >
                    <div
                      style={{
                        color: SUBTEXT,
                        fontSize: 9,
                        marginBottom: 3,
                        fontWeight: 500,
                      }}
                    >
                      {l}
                    </div>
                    <div
                      style={{
                        color: pnl >= 0 ? C.green : C.red,
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      {fmt(pnl)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ══ RISK TAB ════════════════════════════════════════════════════════════ */}
      {tab === 'risk' && (
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 4,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <canvas
                ref={refs.pnl}
                style={{
                  width: '100%',
                  height: 270,
                  display: 'block',
                  background: BG,
                }}
              />
            </div>
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 16,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: TEXT,
                  marginBottom: 12,
                }}
              >
                Distribution Statistics
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 6,
                }}
              >
                {[
                  { l: 'Mean P&L', v: fmt(d.mean), c: C.blue },
                  { l: 'Std Deviation', v: fmt(d.std), c: TEXT },
                  {
                    l: 'Skewness',
                    v: d.skew.toFixed(3),
                    c: d.skew > 0 ? C.green : C.red,
                  },
                  { l: 'Ex. Kurtosis', v: d.kurt.toFixed(3), c: C.amber },
                  { l: 'Max Gain', v: fmt(d.maxGain), c: C.green },
                  { l: 'Max Loss', v: fmt(d.maxLoss), c: C.red },
                  { l: 'Prob. Profit', v: fmtPct(d.probProfit), c: C.blue },
                  {
                    l: 'Sharpe',
                    v: d.sharpe.toFixed(3),
                    c: d.sharpe > 0 ? C.teal : C.red,
                  },
                  {
                    l: 'VaR / Std',
                    v: (d.VaR95 / d.std).toFixed(3),
                    c: C.orange,
                  },
                  {
                    l: 'CVaR / VaR',
                    v: (d.CVaR95 / d.VaR95).toFixed(3),
                    c: C.pink,
                  },
                ].map(({ l, v, c }) => (
                  <div
                    key={l}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      background: FAINT,
                      borderRadius: 5,
                      border: `1px solid ${BORDER}`,
                    }}
                  >
                    <span
                      style={{ color: SUBTEXT, fontSize: 10, fontWeight: 500 }}
                    >
                      {l}
                    </span>
                    <span style={{ color: c, fontSize: 11, fontWeight: 700 }}>
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 16,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: TEXT,
                  marginBottom: 12,
                }}
              >
                Value at Risk · Expected Shortfall
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                <MCard
                  label="VaR 95%"
                  value={fmt(d.VaR95)}
                  color={C.orange}
                  sub="Jump-diffusion sim"
                />
                <MCard
                  label="VaR 99%"
                  value={fmt(d.VaR99)}
                  color={C.red}
                  sub="Jump-diffusion sim"
                />
                <MCard
                  label="CVaR 95%"
                  value={fmt(d.CVaR95)}
                  color={C.pink}
                  sub="Expected shortfall"
                />
                <MCard
                  label="CVaR 99%"
                  value={fmt(d.CVaR99)}
                  color="#b91c1c"
                  sub="Tail conditional mean"
                />
              </div>
            </div>
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 16,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: TEXT,
                  marginBottom: 12,
                }}
              >
                All Greeks at F1 = ${F1}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 6,
                }}
              >
                {greekMeta.map(({ sym, name, v, col, dp }) => (
                  <MCard
                    key={name}
                    label={`${sym} ${name}`}
                    value={v.toFixed(dp)}
                    color={col}
                  />
                ))}
              </div>
            </div>
            <div
              style={{
                background: CARD,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: 16,
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: TEXT,
                  marginBottom: 12,
                }}
              >
                Stress Scenarios
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3,1fr)',
                  gap: 6,
                }}
              >
                {[
                  { l: 'Oil −5%', dS: F1 * -0.05, dV: 0, dT: 0 },
                  { l: 'Oil −10%', dS: F1 * -0.1, dV: 0, dT: 0 },
                  { l: 'Oil −20%', dS: F1 * -0.2, dV: 0, dT: 0 },
                  { l: 'Oil +5%', dS: F1 * 0.05, dV: 0, dT: 0 },
                  { l: 'Oil +10%', dS: F1 * 0.1, dV: 0, dT: 0 },
                  { l: 'Oil +20%', dS: F1 * 0.2, dV: 0, dT: 0 },
                  { l: 'Vol +15%', dS: 0, dV: 0.15, dT: 0 },
                  { l: 'Vol −15%', dS: 0, dV: -0.15, dT: 0 },
                  { l: 'Vol +30%', dS: 0, dV: 0.3, dT: 0 },
                  { l: '−10%, Vol+15%', dS: F1 * -0.1, dV: 0.15, dT: 0 },
                  { l: '+10%, Vol−15%', dS: F1 * 0.1, dV: -0.15, dT: 0 },
                  { l: 't = 7 days', dS: 0, dV: 0, dT: 7 },
                ].map(({ l, dS, dV, dT }) => {
                  const pnl =
                    (sg.delta * dS +
                      0.5 * sg.gamma * dS ** 2 +
                      sg.vega * dV * 100 +
                      sg.theta * dT) *
                    lot;
                  return (
                    <div
                      key={l}
                      style={{
                        background: pnl >= 0 ? '#f0f9f4' : '#fef2f2',
                        border: `1px solid ${pnl >= 0 ? '#bbf7d0' : '#fecaca'}`,
                        borderRadius: 6,
                        padding: '8px 10px',
                      }}
                    >
                      <div
                        style={{
                          color: SUBTEXT,
                          fontSize: 9,
                          marginBottom: 2,
                          fontWeight: 500,
                        }}
                      >
                        {l}
                      </div>
                      <div
                        style={{
                          color: pnl >= 0 ? C.green : C.red,
                          fontSize: 13,
                          fontWeight: 700,
                        }}
                      >
                        {fmt(pnl)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ TABLE TAB ═══════════════════════════════════════════════════════════ */}
      {tab === 'table' &&
        (() => {
          const rows = tableRows();
          const maxAbs = Math.max(...rows.map((r) => Math.abs(r.total)));
          return (
            <div>
              <div
                style={{
                  background: CARD,
                  border: `1px solid ${BORDER}`,
                  borderRadius: 10,
                  padding: '14px 20px',
                  marginBottom: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 24,
                  boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: TEXT }}>
                  Spot Step:
                </div>
                {[1, 2, 5, 10].map((s) => (
                  <button
                    key={s}
                    onClick={() => setTableStep(s)}
                    style={{
                      background: tableStep === s ? C.blue : 'transparent',
                      border: `1px solid ${tableStep === s ? C.blue : BORDER}`,
                      borderRadius: 6,
                      color: tableStep === s ? '#fff' : SUBTEXT,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '5px 14px',
                      cursor: 'pointer',
                    }}
                  >
                    ${s}
                  </button>
                ))}
                <div
                  style={{ marginLeft: 'auto', fontSize: 11, color: SUBTEXT }}
                >
                  {rows.length} rows · F1=${F1} · F2=${F2} · K1=${K1} · K2=${K2}{' '}
                  · β={beta.toFixed(2)} · σ={Math.round(sigma * 100)}% · T=
                  {Math.round(T * 365)}d
                </div>
              </div>
              <div
                style={{
                  background: CARD,
                  border: `1px solid ${BORDER}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '90px 1fr 1fr 1fr 1fr 160px',
                    background: FAINT,
                    borderBottom: `2px solid ${BORDER}`,
                    padding: '10px 16px',
                  }}
                >
                  {[
                    'Spot',
                    'Calendar P&L',
                    'Put Spread P&L',
                    'Total P&L',
                    'Delta',
                    'P&L Bar',
                  ].map((h) => (
                    <div
                      key={h}
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: SUBTEXT,
                        textAlign:
                          h === 'Spot' || h === 'P&L Bar' ? 'left' : 'right',
                      }}
                    >
                      {h}
                    </div>
                  ))}
                </div>
                <div style={{ maxHeight: 560, overflowY: 'auto' }}>
                  {rows.map(({ spot, cal, put, total, delta }, i) => {
                    const isCurrent = Math.abs(spot - F1) < tableStep / 2;
                    const isK1 = Math.abs(spot - K1) < tableStep / 2;
                    const isK2 = Math.abs(spot - K2) < tableStep / 2;
                    const barWidth = (Math.abs(total) / maxAbs) * 100;
                    const rowBg = isCurrent
                      ? '#eff6ff'
                      : isK1
                      ? '#fff7ed'
                      : isK2
                      ? '#fef2f2'
                      : i % 2 === 0
                      ? CARD
                      : FAINT;
                    return (
                      <div
                        key={spot}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '90px 1fr 1fr 1fr 1fr 160px',
                          padding: '8px 16px',
                          borderBottom: `1px solid ${BORDER}`,
                          background: rowBg,
                          borderLeft: isCurrent
                            ? `3px solid ${C.blue}`
                            : isK1
                            ? `3px solid ${C.orange}`
                            : isK2
                            ? `3px solid ${C.red}`
                            : '3px solid transparent',
                          alignItems: 'center',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 13,
                              fontWeight: isCurrent ? 700 : 500,
                              color: isCurrent ? C.blue : TEXT,
                            }}
                          >
                            ${spot}
                          </span>
                          {isCurrent && (
                            <span
                              style={{
                                background: C.blue,
                                color: '#fff',
                                fontSize: 8,
                                fontWeight: 700,
                                padding: '1px 4px',
                                borderRadius: 3,
                              }}
                            >
                              F1
                            </span>
                          )}
                          {isK1 && (
                            <span
                              style={{
                                background: C.orange,
                                color: '#fff',
                                fontSize: 8,
                                fontWeight: 700,
                                padding: '1px 4px',
                                borderRadius: 3,
                              }}
                            >
                              K1
                            </span>
                          )}
                          {isK2 && (
                            <span
                              style={{
                                background: C.red,
                                color: '#fff',
                                fontSize: 8,
                                fontWeight: 700,
                                padding: '1px 4px',
                                borderRadius: 3,
                              }}
                            >
                              K2
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            textAlign: 'right',
                            fontSize: 12,
                            fontWeight: 600,
                            color: cal >= 0 ? C.green : C.red,
                          }}
                        >
                          {fmt(cal)}
                        </div>
                        <div
                          style={{
                            textAlign: 'right',
                            fontSize: 12,
                            fontWeight: 600,
                            color:
                              put > 0 ? C.green : put < -lot ? C.red : SUBTEXT,
                          }}
                        >
                          {put === 0 ? '—' : fmt(put)}
                        </div>
                        <div
                          style={{
                            textAlign: 'right',
                            fontSize: 13,
                            fontWeight: 700,
                            color: total >= 0 ? C.green : C.red,
                          }}
                        >
                          {fmt(total)}
                        </div>
                        <div
                          style={{
                            textAlign: 'right',
                            fontSize: 11,
                            fontWeight: 500,
                            color: SUBTEXT,
                          }}
                        >
                          {delta.toFixed(4)}
                        </div>
                        <div style={{ paddingLeft: 8 }}>
                          <div
                            style={{
                              height: 14,
                              borderRadius: 3,
                              width: `${barWidth}%`,
                              minWidth: 2,
                              background: total >= 0 ? C.green : C.red,
                              opacity: 0.7,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '90px 1fr 1fr 1fr 1fr 160px',
                    padding: '10px 16px',
                    background: FAINT,
                    borderTop: `2px solid ${BORDER}`,
                  }}
                >
                  <div
                    style={{ fontSize: 11, fontWeight: 700, color: SUBTEXT }}
                  >
                    SUMMARY
                  </div>
                  <div
                    style={{ textAlign: 'right', fontSize: 11, color: SUBTEXT }}
                  >
                    Calendar leg
                  </div>
                  <div
                    style={{ textAlign: 'right', fontSize: 11, color: SUBTEXT }}
                  >
                    Put spread
                  </div>
                  <div
                    style={{
                      textAlign: 'right',
                      fontSize: 11,
                      fontWeight: 700,
                      color: TEXT,
                    }}
                  >
                    Combined
                  </div>
                  <div
                    style={{ textAlign: 'right', fontSize: 11, color: SUBTEXT }}
                  >
                    Net Δ
                  </div>
                  <div style={{ paddingLeft: 8, fontSize: 11, color: SUBTEXT }}>
                    Max: {fmt(Math.max(...rows.map((r) => r.total)))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
