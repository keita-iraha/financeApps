/* ==========================================================================
   My Finance Apps - Frontend Application (Vanilla JS)
   ========================================================================== */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------------------
   * 1. Constants & Palette (SPEC.md 4.1)
   * ------------------------------------------------------------------------ */
  const COLORS = {
    bgApp: '#101218',
    bgPanel: '#171a21',
    textPrimary: '#e8eaed',
    textSecondary: '#9aa0a6',
    up: '#f28b82',
    down: '#81c995',
    border: '#2a2e39'
  };

  const RANGE_META = {
    '1D': { label: '1日', periodText: '今日' },
    '5D': { label: '5日', periodText: '過去5日' },
    '1M': { label: '1か月', periodText: '過去1か月' },
    '6M': { label: '6か月', periodText: '過去6か月' },
    'YTD': { label: '年初来', periodText: '年初来' },
    '1Y': { label: '1年', periodText: '過去1年' },
    '5Y': { label: '5年', periodText: '過去5年' },
    'MAX': { label: '最大', periodText: '最大' }
  };

  const STORAGE_KEYS = {
    GAS_URL: 'mfa_gas_url',
    FORCE_DEMO: 'mfa_force_demo',
    DEMO_WATCHLIST: 'mfa_demo_watchlist_v1',
    SELECTED_TICKER: 'mfa_selected_ticker'
  };

  const NEWS_PAGE_SIZE = 8;

  /* ------------------------------------------------------------------------
   * 2. Pure Core Helpers (Exported on window.FinanceCore for unit tests)
   * ------------------------------------------------------------------------ */
  function isPositiveChange(value) {
    return Number(value || 0) >= 0;
  }

  function formatPrice(value, currency) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '--';
    const absFormatted = Math.abs(num).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    const sign = num < 0 ? '-' : '';
    const symbol = currency === 'USD' ? '$' : '¥';
    return `${sign}${symbol}${absFormatted}`;
  }

  function formatCompactCurrency(value, currency) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '--';
    const isUsd = currency === 'USD';
    const absFormatted = Math.abs(num).toLocaleString('en-US', {
      minimumFractionDigits: isUsd ? 2 : 0,
      maximumFractionDigits: isUsd ? 2 : 0
    });
    const sign = num < 0 ? '-' : '';
    return `${sign}${isUsd ? '$' : '¥'}${absFormatted}`;
  }

  function formatSignedChange(value, decimals = 2) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '--';
    const sign = num >= 0 ? '+' : '-';
    const absFormatted = Math.abs(num).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    return `${sign}${absFormatted}`;
  }

  function formatChangePct(pct) {
    const num = Number(pct);
    if (!Number.isFinite(num)) return '--';
    const sign = num >= 0 ? '+' : '-';
    return `${sign}${Math.abs(num).toFixed(2)}%`;
  }

  function formatApproxJpy(usdAmount, usdjpy) {
    const jpy = Math.round(Number(usdAmount) * Number(usdjpy));
    if (!Number.isFinite(jpy)) return '';
    return `約 ¥${Math.abs(jpy).toLocaleString('ja-JP')}`;
  }

  function formatApproxSignedJpy(usdDelta, usdjpy) {
    const jpy = Math.round(Number(usdDelta) * Number(usdjpy));
    if (!Number.isFinite(jpy)) return '';
    const sign = jpy >= 0 ? '+' : '-';
    return `約 ${sign}¥${Math.abs(jpy).toLocaleString('ja-JP')}`;
  }

  function computeHoldings(quantity, avgCost, price, currency, usdjpy, holdingMode = 'stock', navRatio = 1) {
    const qty = Number(quantity);
    if (!(qty > 0)) return null;
    const cost = Math.max(0, Number(avgCost) || 0);
    const curPrice = Number(price) || 0;
    const isFund = holdingMode === 'fund';
    const ratio = isFund ? Math.max(0.000001, Number(navRatio) || 1) : 1;
    const estNav = isFund ? curPrice * ratio : curPrice;
    const units = isFund ? qty / 10000 : qty;

    const marketValue = units * estNav;
    const costBasis = units * cost;
    const gainLoss = marketValue - costBasis;
    const gainLossPct = costBasis > 0 ? (gainLoss / costBasis) * 100 : 0;

    const result = {
      holding_mode: isFund ? 'fund' : 'stock',
      quantity: qty,
      avg_cost: cost,
      market_value: marketValue,
      cost_basis: costBasis,
      gain_loss: gainLoss,
      gain_loss_pct: gainLossPct
    };

    if (isFund) {
      result.nav_ratio = ratio;
      result.est_nav = estNav;
    }

    if (currency === 'USD' && Number(usdjpy) > 0) {
      result.market_value_jpy = marketValue * Number(usdjpy);
      result.gain_loss_jpy = gainLoss * Number(usdjpy);
    }
    return result;
  }

  function aggregateFundAccounts(accounts) {
    let totalQty = 0;
    let totalCost = 0;
    for (const acc of accounts || []) {
      const q = Math.max(0, Number(acc && acc.quantity) || 0);
      const c = Math.max(0, Number(acc && acc.avg_cost) || 0);
      if (q > 0) {
        totalQty += q;
        totalCost += (q / 10000) * c;
      }
    }
    const avgCost = totalQty > 0 ? Number(((totalCost / totalQty) * 10000).toFixed(4)) : 0;
    return { quantity: totalQty, avg_cost: avgCost, cost_total: totalCost };
  }

  function buildAccountsTooltipText(accounts, currency) {
    if (!Array.isArray(accounts) || accounts.length === 0) return '';
    return accounts
      .map((a) => {
        const qStr = Number(a.quantity || 0).toLocaleString('en-US', { maximumFractionDigits: 4 });
        return `${a.account || '口座'}: ${qStr}口 (平均 ${formatPrice(a.avg_cost, currency)})`;
      })
      .join('\n');
  }

  function getTimeZoneParts(dateObj, timeZone) {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = {};
    dtf.formatToParts(dateObj).forEach((p) => {
      if (p.type !== 'literal') parts[p.type] = p.value;
    });
    const hour = parts.hour === '24' ? '00' : parts.hour;
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour: Number(hour),
      minute: Number(parts.minute),
      second: Number(parts.second),
      hh: hour,
      mm: parts.minute,
      ss: parts.second
    };
  }

  function formatTradeTimestamp(isoStr, market, currency) {
    const dt = isoStr ? new Date(isoStr) : new Date();
    const valid = !Number.isNaN(dt.getTime()) ? dt : new Date();
    const isUs = market === 'US';
    const tz = isUs ? 'America/New_York' : 'Asia/Tokyo';
    const tzLabel = isUs ? 'UTC-5' : 'UTC+9';
    const p = getTimeZoneParts(valid, tz);
    return `${p.month}月${p.day}日, ${p.hh}:${p.mm}:${p.ss} ${tzLabel} · ${currency}`;
  }

  function formatRelativeTimeJa(isoStr, nowMs = Date.now()) {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return '';
    const diffSec = Math.max(0, Math.floor((nowMs - dt.getTime()) / 1000));
    if (diffSec < 60) return 'たった今';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}分前`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}時間前`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return `${diffDay}日前`;
    const diffMonth = Math.floor(diffDay / 30);
    return `${diffMonth}か月前`;
  }

  /**
   * Maps JP intraday timestamps into minutes since 09:00 JST (0..390).
   * Lunch break: 11:30 (x=150) to 12:30 (x=210).
   * Inserts a null break at x=180 when both morning and afternoon data exist,
   * and returns bridge endpoints so the custom plugin draws a dotted line + "昼休み" label.
   */
  function buildJpIntradaySeries(points) {
    const raw = [];
    for (const pt of points || []) {
      const dt = new Date(pt.t);
      const price = Number(pt.price);
      if (Number.isNaN(dt.getTime()) || !Number.isFinite(price)) continue;
      const p = getTimeZoneParts(dt, 'Asia/Tokyo');
      const totalMin = p.hour * 60 + p.minute;
      const x = totalMin - 9 * 60; // 09:00 => 0, 11:30 => 150, 12:30 => 210, 15:30 => 390
      raw.push({
        x,
        y: price,
        iso: pt.t,
        timeLabel: `${p.hh}:${p.mm}`
      });
    }

    raw.sort((a, b) => a.x - b.x);

    // Keep points within TSE trading window (allowing tiny tolerance at boundaries)
    const inSession = raw.filter((pt) => pt.x >= -15 && pt.x <= 405);
    const source = inSession.length > 0 ? inSession : raw.map((pt, idx, arr) => ({
      ...pt,
      x: arr.length <= 1 ? 390 : Math.round((idx / (arr.length - 1)) * 390)
    }));

    // Exclude stray timestamps strictly inside lunch break (11:31..12:29)
    const morning = [];
    const afternoon = [];
    for (const pt of source) {
      const clampedX = Math.max(0, Math.min(390, pt.x));
      const item = { ...pt, x: clampedX };
      if (clampedX <= 150) {
        morning.push(item);
      } else if (clampedX >= 210) {
        afternoon.push(item);
      }
    }

    const data = [];
    let lunchBridge = null;

    if (morning.length > 0) {
      data.push(...morning);
    }
    if (morning.length > 0 && afternoon.length > 0) {
      data.push({ x: 180, y: null, iso: null, timeLabel: '昼休み' });
      lunchBridge = {
        from: morning[morning.length - 1],
        to: afternoon[0]
      };
    }
    if (afternoon.length > 0) {
      data.push(...afternoon);
    }

    return {
      data,
      lunchBridge,
      lunchStartX: 150,
      lunchEndX: 210,
      minX: 0,
      maxX: 390
    };
  }

  /**
   * Maps US intraday timestamps into minutes since 09:30 ET (0..390).
   */
  function buildUsIntradaySeries(points) {
    const raw = [];
    for (const pt of points || []) {
      const dt = new Date(pt.t);
      const price = Number(pt.price);
      if (Number.isNaN(dt.getTime()) || !Number.isFinite(price)) continue;
      const p = getTimeZoneParts(dt, 'America/New_York');
      const x = (p.hour * 60 + p.minute) - (9 * 60 + 30);
      raw.push({
        x,
        y: price,
        iso: pt.t,
        timeLabel: `${p.hh}:${p.mm} ET`
      });
    }
    raw.sort((a, b) => a.x - b.x);
    const inSession = raw.filter((pt) => pt.x >= -15 && pt.x <= 405);
    const data = (inSession.length > 0 ? inSession : raw.map((pt, idx, arr) => ({
      ...pt,
      x: arr.length <= 1 ? 390 : Math.round((idx / (arr.length - 1)) * 390)
    }))).map((pt) => ({ ...pt, x: Math.max(0, Math.min(390, pt.x)) }));

    return { data, minX: 0, maxX: 390 };
  }

  function formatMinutesToClock(baseHour, baseMin, offsetMin) {
    const total = baseHour * 60 + baseMin + Math.round(offsetMin);
    const hh = String(Math.floor(total / 60)).padStart(2, '0');
    const mm = String(total % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function formatRangeAxisDate(isoStr, range) {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return '';
    const y = dt.getFullYear();
    const m = dt.getMonth() + 1;
    const d = dt.getDate();
    if (range === '5D' || range === '1M') return `${m}/${d}`;
    if (range === '6M' || range === 'YTD' || range === '1Y') return `${y}/${m}`;
    return `${y}`;
  }

  function formatTooltipDate(isoStr, range, market) {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return '';
    const tz = market === 'US' ? 'America/New_York' : 'Asia/Tokyo';
    const p = getTimeZoneParts(dt, tz);
    if (range === '1D') {
      return `${p.month}月${p.day}日 ${p.hh}:${p.mm}${market === 'US' ? ' ET' : ''}`;
    }
    if (range === '5D') {
      return `${p.month}月${p.day}日 ${p.hh}:${p.mm}`;
    }
    return `${p.year}年${p.month}月${p.day}日`;
  }

  /**
   * Generates crisp inline SVG sparkline with area fill + dashed previous close line.
   */
  function buildSparklineSvg(values, prevClose, isUp, uniqueId) {
    const W = 78;
    const H = 30;
    const padY = 3;
    const pts = (values || []).map(Number).filter(Number.isFinite);
    if (pts.length === 0) return '';
    if (pts.length === 1) pts.push(pts[0]);

    const refClose = Number.isFinite(Number(prevClose)) && Number(prevClose) > 0 ? Number(prevClose) : pts[0];
    const allVals = pts.concat([refClose]);
    const minVal = Math.min(...allVals);
    const maxVal = Math.max(...allVals);
    const span = maxVal - minVal || Math.max(Math.abs(maxVal) * 0.01, 1);

    const mapX = (i) => ((i / (pts.length - 1)) * W).toFixed(2);
    const mapY = (v) => (padY + ((maxVal - v) / span) * (H - padY * 2)).toFixed(2);

    const coords = pts.map((v, i) => `${mapX(i)},${mapY(v)}`);
    const linePoints = coords.join(' ');
    const areaPath = `M 0,${H} L ${coords.join(' L ')} L ${W},${H} Z`;
    const prevY = mapY(refClose);
    const stroke = isUp ? COLORS.up : COLORS.down;
    const gradId = `spg_${String(uniqueId || 'x').replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${stroke}" stop-opacity="0.30" />
            <stop offset="100%" stop-color="${stroke}" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        <line x1="0" y1="${prevY}" x2="${W}" y2="${prevY}" stroke="${COLORS.textSecondary}" stroke-width="1" stroke-dasharray="2.5 2.5" opacity="0.55" />
        <path d="${areaPath}" fill="url(#${gradId})" />
        <polyline points="${linePoints}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    `;
  }

  /* ------------------------------------------------------------------------
   * 3. Built-in Demo / Mock Backend (SPEC.md Default 7 Tickers)
   * ------------------------------------------------------------------------ */
  const DEFAULT_DEMO_USDJPY = 155.40;

  const DEFAULT_DEMO_WATCHLIST = [
    {
      id: 'w_2559',
      order: 1,
      ticker: '2559',
      gf_symbol: 'TYO:2559',
      display_name: 'MUAM MAXIS World Equity (MSCI ACWI) ETF',
      currency: 'JPY',
      market: 'JP',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 2883.00,
      prev_close: 2870.00,
      trade_time: '2026-12-25T06:30:00.000Z' // 15:30:00 UTC+9
    },
    {
      id: 'w_4373',
      order: 2,
      ticker: '4373',
      gf_symbol: 'TYO:4373',
      display_name: 'シンプレクス・ホールディングス',
      currency: 'JPY',
      market: 'JP',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 2642.00,
      prev_close: 2678.00,
      trade_time: '2026-12-25T06:30:00.000Z'
    },
    {
      id: 'w_4771',
      order: 3,
      ticker: '4771',
      gf_symbol: 'TYO:4771',
      display_name: 'エフアンドエム',
      currency: 'JPY',
      market: 'JP',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 1985.00,
      prev_close: 1952.00,
      trade_time: '2026-12-25T06:30:00.000Z'
    },
    {
      id: 'w_ACN',
      order: 4,
      ticker: 'ACN',
      gf_symbol: 'NYSE:ACN',
      display_name: 'アクセンチュア',
      currency: 'USD',
      market: 'US',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 358.40,
      prev_close: 354.15,
      trade_time: '2026-12-24T21:00:00.000Z' // 16:00:00 UTC-5
    },
    {
      id: 'w_ACWI',
      order: 5,
      ticker: 'ACWI',
      gf_symbol: 'NASDAQ:ACWI',
      display_name: 'iShares MSCI ACWI ETF',
      currency: 'USD',
      market: 'US',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 121.65,
      prev_close: 122.40,
      trade_time: '2026-12-24T21:00:00.000Z'
    },
    {
      id: 'w_NDAQ',
      order: 6,
      ticker: 'NDAQ',
      gf_symbol: 'NASDAQ:NDAQ',
      display_name: 'NASDAQ',
      currency: 'USD',
      market: 'US',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 79.82,
      prev_close: 78.90,
      trade_time: '2026-12-24T21:00:00.000Z'
    },
    {
      id: 'w_NI225',
      order: 7,
      ticker: 'NI225',
      gf_symbol: 'INDEXNIKKEI:NI225',
      display_name: '日経平均株価',
      currency: 'JPY',
      market: 'JP',
      quantity: 0,
      avg_cost: 0,
      active: true,
      price: 39568.06,
      prev_close: 39130.43,
      trade_time: '2026-12-25T06:30:00.000Z'
    }
  ];

  function seededRandom(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return function () {
      h += 0x6D2B79F5;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateDeterministicSeries(ticker, startPrice, endPrice, count, volatility) {
    const rand = seededRandom(`${ticker}_${count}`);
    const out = [];
    for (let i = 0; i < count; i++) {
      const progress = count <= 1 ? 1 : i / (count - 1);
      const linear = startPrice + (endPrice - startPrice) * progress;
      const envelope = Math.sin(progress * Math.PI);
      const wave = (rand() - 0.5) * 2 * volatility * startPrice * envelope;
      const val = i === count - 1 ? endPrice : Math.max(0.01, linear + wave);
      out.push(Number(val.toFixed(2)));
    }
    return out;
  }

  const DemoStore = {
    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.DEMO_WATCHLIST);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (e) {
        // ignore storage parse failure
      }
      return DEFAULT_DEMO_WATCHLIST.map((x) => ({ ...x }));
    },

    save(items) {
      try {
        localStorage.setItem(STORAGE_KEYS.DEMO_WATCHLIST, JSON.stringify(items));
      } catch (e) {
        // ignore storage quota errors
      }
    },

    reset() {
      const fresh = DEFAULT_DEMO_WATCHLIST.map((x) => ({ ...x }));
      this.save(fresh);
      return fresh;
    },

    buildWatchlistResponse() {
      const list = this.load()
        .filter((x) => x.active !== false)
        .sort((a, b) => a.order - b.order);

      const items = list.map((item) => {
        const change = Number((item.price - item.prev_close).toFixed(2));
        const changePct = item.prev_close > 0 ? Number(((change / item.prev_close) * 100).toFixed(2)) : 0;
        const spark = generateDeterministicSeries(
          `${item.ticker}_1D`,
          item.prev_close,
          item.price,
          24,
          0.008
        );
        const isFund = item.holding_mode === 'fund';
        const rawAccounts = isFund && Array.isArray(item.accounts) ? item.accounts.filter((a) => Number(a.quantity) > 0) : [];
        let effQty = item.quantity;
        let effAvg = item.avg_cost;
        if (isFund && rawAccounts.length > 0) {
          const agg = aggregateFundAccounts(rawAccounts);
          effQty = agg.quantity;
          effAvg = agg.avg_cost;
        }
        const holdings = computeHoldings(
          effQty,
          effAvg,
          item.price,
          item.currency,
          DEFAULT_DEMO_USDJPY,
          item.holding_mode,
          item.nav_ratio
        );
        if (holdings && isFund && rawAccounts.length > 0) {
          holdings.accounts = rawAccounts.map((a) => {
            const q = Number(a.quantity) || 0;
            const avg = Number(a.avg_cost) || 0;
            const units = q / 10000;
            const costTotal = units * avg;
            const mv = units * (holdings.est_nav || item.price);
            const gl = mv - costTotal;
            return {
              account: a.account || '口座',
              fund_name: a.fund_name || '',
              quantity: q,
              avg_cost: avg,
              cost_total: costTotal,
              market_value: mv,
              gain_loss: gl,
              gain_loss_pct: costTotal > 0 ? (gl / costTotal) * 100 : 0
            };
          });
        }
        return {
          ...item,
          quantity: effQty,
          avg_cost: effAvg,
          holding_mode: isFund ? 'fund' : 'stock',
          nav_ratio: isFund ? Math.max(0.000001, Number(item.nav_ratio) || 1) : 1,
          change,
          change_pct: changePct,
          sparkline: spark,
          holdings
        };
      });

      return {
        usdjpy: DEFAULT_DEMO_USDJPY,
        updatedAt: new Date().toISOString(),
        items
      };
    },

    buildChartResponse(ticker, range) {
      const list = this.load();
      const item = list.find((x) => x.ticker.toUpperCase() === String(ticker).toUpperCase());
      if (!item) throw new Error(`Ticker not found: ${ticker}`);

      if (range === '1D') {
        const points = [];
        if (item.market === 'JP') {
          // 09:00..11:30 (16 points, 10-min step) + 12:30..15:30 (19 points, 10-min step)
          const vals = generateDeterministicSeries(`${item.ticker}_1D_JP`, item.prev_close, item.price, 35, 0.009);
          let idx = 0;
          // Morning: 09:00 to 11:30 JST = 00:00 to 02:30 UTC
          for (let m = 0; m <= 150; m += 10) {
            const dt = new Date(Date.UTC(2026, 11, 25, 0, m, 0));
            points.push({ t: dt.toISOString(), price: vals[idx++] });
          }
          // Afternoon: 12:30 to 15:30 JST = 03:30 to 06:30 UTC
          for (let m = 210; m <= 390; m += 10) {
            const dt = new Date(Date.UTC(2026, 11, 25, 0, m, 0));
            points.push({ t: dt.toISOString(), price: vals[idx++] });
          }
        } else {
          // US: 09:30 to 16:00 EST (UTC-5) => 14:30 to 21:00 UTC (40 points, 10-min step)
          const vals = generateDeterministicSeries(`${item.ticker}_1D_US`, item.prev_close, item.price, 40, 0.01);
          for (let i = 0; i < 40; i++) {
            const dt = new Date(Date.UTC(2026, 11, 24, 14, 30 + i * 10, 0));
            points.push({ t: dt.toISOString(), price: vals[i] });
          }
        }
        return {
          ticker: item.ticker,
          range: '1D',
          market: item.market,
          currency: item.currency,
          prevClose: item.prev_close,
          points,
          source: 'demo_intraday'
        };
      }

      const rangeConfig = {
        '5D': { days: 5, count: 25, drift: 0.018, vol: 0.015 },
        '1M': { days: 30, count: 22, drift: 0.045, vol: 0.025 },
        '6M': { days: 180, count: 48, drift: 0.11, vol: 0.055 },
        'YTD': { days: 355, count: 60, drift: 0.16, vol: 0.065 },
        '1Y': { days: 365, count: 65, drift: 0.18, vol: 0.075 },
        '5Y': { days: 1825, count: 90, drift: 0.52, vol: 0.12 },
        'MAX': { days: 3200, count: 100, drift: 0.85, vol: 0.15 }
      }[range] || { days: 30, count: 22, drift: 0.04, vol: 0.025 };

      const rand = seededRandom(`${item.ticker}_${range}_sign`);
      const dir = (item.price >= item.prev_close ? 1 : -1) * (rand() > 0.25 ? 1 : -1);
      const startPrice = Math.max(1, Number((item.price / (1 + dir * rangeConfig.drift)).toFixed(2)));
      const vals = generateDeterministicSeries(
        `${item.ticker}_${range}`,
        startPrice,
        item.price,
        rangeConfig.count,
        rangeConfig.vol
      );

      const endMs = Date.UTC(2026, 11, 25, 6, 30, 0);
      const startMs = endMs - rangeConfig.days * 24 * 60 * 60 * 1000;
      const stepMs = (endMs - startMs) / Math.max(1, rangeConfig.count - 1);

      const points = vals.map((price, idx) => ({
        t: new Date(startMs + stepMs * idx).toISOString(),
        price
      }));

      return {
        ticker: item.ticker,
        range,
        market: item.market,
        currency: item.currency,
        prevClose: points[0].price,
        points,
        source: 'demo_historical'
      };
    },

    buildNewsResponse(ticker) {
      const list = this.load();
      const item = list.find((x) => x.ticker.toUpperCase() === String(ticker).toUpperCase());
      const name = item ? item.display_name : ticker;
      const now = Date.now();
      const sources = [
        '日本経済新聞', 'Bloomberg', 'ロイター', '株探ニュース',
        '東洋経済オンライン', 'みんかぶ', 'モーニングスター', 'ダイヤモンド・ザイ',
        'Yahoo!ファイナンス', 'MarketWatch', 'NHKビジネス', 'フィスコ'
      ];
      const templates = [
        `${name}（${ticker}）の最新動向：機関投資家の資金流入と今後の見通し`,
        `【市況】${name}が堅調推移、国内外の株式市場の追い風を受ける`,
        `${ticker} 注目ポイント解説：長期分散投資における位置づけとリスク要因`,
        `アナリストレポート要約：${name}の業績見通しとバリュエーション評価`,
        `週間マーケット総括：${name}関連セクターの騰落ランキングと注目材料`,
        `${name}をめぐる需給動向、個人投資家のNISA買付トレンドに変化`,
        `【速報】${ticker}の値動きとテクニカル分析、25日移動平均線との乖離に注目`,
        `世界経済の見通しと${name}への影響：金利動向・為替トレンドを点検`,
        `${name}の配当・分配金スケジュールと長期トータルリターン比較`,
        `決算・指数リバランス後の${ticker}の推移と市場関係者の声`,
        `海外投資家の日本株・米国株フロー分析：${name}の注目度が高まる`,
        `今後のイベントカレンダーと${name}のボラティリティ見通し`
      ];

      const items = templates.map((title, idx) => ({
        title,
        source: sources[idx % sources.length],
        publishedAt: new Date(now - (idx * 3 + 1) * 60 * 60 * 1000).toISOString(),
        url: `https://news.google.com/search?q=${encodeURIComponent(name)}&hl=ja&gl=JP&ceid=JP:ja`
      }));

      return { query: name, total: items.length, items };
    },

    addTicker(payload) {
      const list = this.load();
      const ticker = String(payload.ticker || '').trim().toUpperCase();
      if (!ticker) throw new Error('ティッカーを入力してください');
      if (list.some((x) => x.active !== false && x.ticker.toUpperCase() === ticker)) {
        throw new Error(`ティッカー ${ticker} は既に登録されています`);
      }
      const maxOrder = list.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0);
      const isUsd = payload.currency === 'USD';
      const basePrice = isUsd ? 142.50 : 2450.00;
      const prevClose = isUsd ? 140.80 : 2418.00;

      const newItem = {
        id: `w_${ticker.replace(/[^A-Z0-9_-]/g, '_')}_${Date.now() % 10000}`,
        order: maxOrder + 1,
        ticker,
        gf_symbol: String(payload.gf_symbol || '').trim().toUpperCase(),
        display_name: String(payload.display_name || ticker).trim(),
        currency: isUsd ? 'USD' : 'JPY',
        market: payload.market === 'US' ? 'US' : 'JP',
        quantity: Math.max(0, Number(payload.quantity) || 0),
        avg_cost: Math.max(0, Number(payload.avg_cost) || 0),
        holding_mode: payload.holding_mode === 'fund' ? 'fund' : 'stock',
        nav_ratio: payload.holding_mode === 'fund' ? Math.max(0.000001, Number(payload.nav_ratio) || 1) : 1,
        active: true,
        price: basePrice,
        prev_close: prevClose,
        trade_time: new Date().toISOString()
      };
      list.push(newItem);
      this.save(list);
      return { item: newItem, watchlist: this.buildWatchlistResponse() };
    },

    updateTicker(payload) {
      const list = this.load();
      const idx = list.findIndex((x) => x.id === payload.id || x.ticker.toUpperCase() === String(payload.ticker || '').toUpperCase());
      if (idx === -1) throw new Error('対象の銘柄が見つかりません');

      const nextMode = payload.holding_mode !== undefined
        ? (payload.holding_mode === 'fund' ? 'fund' : 'stock')
        : (list[idx].holding_mode || 'stock');
      const nextRatio = nextMode === 'fund'
        ? (payload.nav_ratio !== undefined ? Math.max(0.000001, Number(payload.nav_ratio) || 1) : (list[idx].nav_ratio || 1))
        : 1;

      const nextAccounts = nextMode === 'fund'
        ? (Array.isArray(payload.accounts)
          ? payload.accounts
            .filter((a) => a && Number(a.quantity) > 0)
            .map((a) => ({
              account: String(a.account || '').trim() || '口座',
              fund_name: String(a.fund_name || '').trim(),
              quantity: Math.max(0, Number(a.quantity) || 0),
              avg_cost: Math.max(0, Number(a.avg_cost) || 0)
            }))
          : (Array.isArray(list[idx].accounts) ? list[idx].accounts : []))
        : [];

      let nextQty = payload.quantity !== undefined ? Math.max(0, Number(payload.quantity) || 0) : list[idx].quantity;
      let nextAvg = payload.avg_cost !== undefined ? Math.max(0, Number(payload.avg_cost) || 0) : list[idx].avg_cost;
      if (nextMode === 'fund' && nextAccounts.length > 0) {
        const agg = aggregateFundAccounts(nextAccounts);
        nextQty = agg.quantity;
        nextAvg = agg.avg_cost;
      }

      list[idx] = {
        ...list[idx],
        gf_symbol: payload.gf_symbol !== undefined ? String(payload.gf_symbol).trim().toUpperCase() : list[idx].gf_symbol,
        display_name: payload.display_name !== undefined ? String(payload.display_name).trim() : list[idx].display_name,
        currency: payload.currency || list[idx].currency,
        market: payload.market || list[idx].market,
        quantity: nextQty,
        avg_cost: nextAvg,
        holding_mode: nextMode,
        nav_ratio: nextRatio,
        accounts: nextAccounts
      };
      this.save(list);
      return { item: list[idx], watchlist: this.buildWatchlistResponse() };
    },

    removeTicker(payload) {
      const list = this.load();
      const filtered = list.filter((x) => x.id !== payload.id && x.ticker.toUpperCase() !== String(payload.ticker || '').toUpperCase());
      this.save(filtered);
      return { removedId: payload.id, watchlist: this.buildWatchlistResponse() };
    },

    reorderTickers(payload) {
      const list = this.load();
      const orderedIds = Array.isArray(payload.orderedIds) ? payload.orderedIds : [];
      const orderMap = new Map(orderedIds.map((id, i) => [id, i + 1]));
      let nextOrder = orderedIds.length + 1;
      list.forEach((item) => {
        item.order = orderMap.get(item.id) || nextOrder++;
      });
      this.save(list);
      return { watchlist: this.buildWatchlistResponse() };
    }
  };

  /* ------------------------------------------------------------------------
   * 4. API Client (GAS POST with text/plain CORS avoidance + Demo fallback)
   * ------------------------------------------------------------------------ */
  const ApiClient = {
    getGasUrl() {
      return (localStorage.getItem(STORAGE_KEYS.GAS_URL) || '').trim();
    },

    isForceDemo() {
      return localStorage.getItem(STORAGE_KEYS.FORCE_DEMO) === 'true';
    },

    isDemoMode() {
      return this.isForceDemo() || !this.getGasUrl();
    },

    async call(action, params = {}) {
      if (this.isDemoMode()) {
        return this.callDemo(action, params);
      }

      const url = this.getGasUrl();
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify({ action, ...params }),
        redirect: 'follow'
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} エラーが発生しました`);
      }

      const json = await response.json();
      if (!json || json.ok === false) {
        throw new Error((json && json.error) || 'APIレスポンスが不正です');
      }
      return json.data;
    },

    async callDemo(action, params) {
      switch (action) {
        case 'health':
          return { status: 'ok', mode: 'demo', serverTime: new Date().toISOString() };
        case 'getWatchlist':
          return DemoStore.buildWatchlistResponse();
        case 'getChartData':
          return DemoStore.buildChartResponse(params.ticker, params.range || '1D');
        case 'getNews':
          return DemoStore.buildNewsResponse(params.ticker);
        case 'addTicker':
          return DemoStore.addTicker(params);
        case 'updateTicker':
          return DemoStore.updateTicker(params);
        case 'removeTicker':
          return DemoStore.removeTicker(params);
        case 'reorderTickers':
          return DemoStore.reorderTickers(params);
        default:
          throw new Error(`Unknown action: ${action}`);
      }
    }
  };

  /* ------------------------------------------------------------------------
   * 5. Custom Chart.js Plugins (Prev-Close Dashed Line + JP Lunch Break)
   * ------------------------------------------------------------------------ */
  const prevCloseLinePlugin = {
    id: 'prevCloseLine',
    afterDatasetsDraw(chart, _args, opts) {
      if (!opts || !opts.enabled || !Number.isFinite(opts.value)) return;
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.y) return;

      const y = scales.y.getPixelForValue(opts.value);
      if (y < chartArea.top - 2 || y > chartArea.bottom + 2) return;

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(154, 160, 166, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      ctx.setLineDash([]);

      if (opts.label) {
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Noto Sans JP", sans-serif';
        const textWidth = ctx.measureText(opts.label).width;
        const padX = 7;
        const boxW = textWidth + padX * 2;
        const boxH = 20;
        const boxX = chartArea.right - boxW - 4;
        const boxY = Math.max(chartArea.top + 2, Math.min(chartArea.bottom - boxH - 2, y - boxH - 4));

        ctx.fillStyle = 'rgba(23, 26, 33, 0.92)';
        ctx.strokeStyle = 'rgba(154, 160, 166, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(boxX, boxY, boxW, boxH, 4);
        } else {
          ctx.rect(boxX, boxY, boxW, boxH);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = COLORS.textSecondary;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(opts.label, boxX + padX, boxY + boxH / 2);
      }
      ctx.restore();
    }
  };

  const jpLunchBreakPlugin = {
    id: 'jpLunchBreak',
    beforeDatasetsDraw(chart, _args, opts) {
      if (!opts || !opts.enabled) return;
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x) return;

      const x1 = scales.x.getPixelForValue(opts.startX);
      const x2 = scales.x.getPixelForValue(opts.endX);
      if (!Number.isFinite(x1) || !Number.isFinite(x2) || x2 <= x1) return;

      ctx.save();
      // Subtle translucent vertical band for TSE lunch recess (11:30-12:30)
      ctx.fillStyle = 'rgba(154, 160, 166, 0.06)';
      ctx.fillRect(x1, chartArea.top, x2 - x1, chartArea.bottom - chartArea.top);

      // Vertical boundary guide lines
      ctx.strokeStyle = 'rgba(154, 160, 166, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, chartArea.top);
      ctx.lineTo(x1, chartArea.bottom);
      ctx.moveTo(x2, chartArea.top);
      ctx.lineTo(x2, chartArea.bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      // "昼休み" label centered inside the recess band
      ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Noto Sans JP", sans-serif';
      ctx.fillStyle = COLORS.textSecondary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('昼休み', (x1 + x2) / 2, chartArea.top + 8);
      ctx.restore();
    },
    afterDatasetsDraw(chart, _args, opts) {
      if (!opts || !opts.enabled || !opts.bridge) return;
      const { ctx, scales } = chart;
      const { from, to } = opts.bridge;
      if (!from || !to) return;

      const x1 = scales.x.getPixelForValue(from.x);
      const y1 = scales.y.getPixelForValue(from.y);
      const x2 = scales.x.getPixelForValue(to.x);
      const y2 = scales.y.getPixelForValue(to.y);

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = opts.lineColor || COLORS.textSecondary;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    }
  };

  /* ------------------------------------------------------------------------
   * 6. Application State & Controller
   * ------------------------------------------------------------------------ */
  const state = {
    watchlist: [],
    usdjpy: DEFAULT_DEMO_USDJPY,
    selectedTicker: localStorage.getItem(STORAGE_KEYS.SELECTED_TICKER) || '2559',
    selectedRange: '1D',
    isManaging: false,
    chartInstance: null,
    chartData: null,
    newsItems: [],
    newsVisibleCount: NEWS_PAGE_SIZE,
    mobileView: 'list',
    accountsExpanded: false
  };

  const els = {};

  function cacheElements() {
    const ids = [
      'mode-badge', 'btn-add-ticker', 'btn-toggle-manage', 'btn-refresh', 'btn-open-settings',
      'watchlist-status', 'watchlist-items',
      'btn-mobile-back', 'mobile-topbar-ticker', 'btn-mobile-edit',
      'detail-ticker-chip', 'detail-symbol-chip', 'detail-market-chip',
      'detail-display-name', 'btn-edit-current', 'detail-price', 'detail-change', 'detail-updated',
      'range-tabs', 'chart-hint', 'main-chart', 'chart-loading', 'chart-empty',
      'holdings-bar', 'holdings-title', 'btn-toggle-accounts', 'btn-edit-holdings', 'holding-qty-label', 'holding-qty',
      'holding-avg-cost-label', 'holding-avg-cost', 'holding-value', 'holding-pnl', 'holdings-accounts',
      'news-count-label', 'news-loading', 'news-grid', 'news-more-wrap', 'btn-news-more',
      'nav-tab-list', 'nav-tab-detail', 'nav-tab-settings',
      'ticker-modal', 'ticker-modal-title', 'ticker-form', 'field-id', 'field-ticker',
      'field-gf-symbol', 'field-display-name', 'field-currency', 'field-market',
      'field-holding-mode', 'label-quantity', 'label-avg-cost', 'fund-nav-field', 'field-ref-nav', 'fund-nav-help',
      'fund-accounts-section', 'btn-add-account-row', 'fund-accounts-list', 'fund-accounts-help',
      'field-quantity', 'field-avg-cost', 'ticker-form-error', 'btn-delete-in-modal', 'btn-save-ticker',
      'settings-modal', 'settings-form', 'field-gas-url', 'field-force-demo',
      'settings-test-result', 'btn-reset-demo', 'btn-test-gas',
      'toast'
    ];
    ids.forEach((id) => {
      els[id] = document.getElementById(id);
    });
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 2800);
  }

  function updateModeBadge() {
    const isDemo = ApiClient.isDemoMode();
    els['mode-badge'].textContent = isDemo ? 'デモ' : 'GAS接続';
    els['mode-badge'].classList.toggle('is-live', !isDemo);
  }

  function setMobileView(view) {
    state.mobileView = view;
    document.body.classList.toggle('view-list', view === 'list');
    document.body.classList.toggle('view-detail', view === 'detail');
    els['nav-tab-list'].classList.toggle('active', view === 'list');
    els['nav-tab-detail'].classList.toggle('active', view === 'detail');
  }

  function getSelectedItem() {
    return state.watchlist.find((x) => x.ticker === state.selectedTicker) || state.watchlist[0] || null;
  }

  /* ------------------------------------------------------------------------
   * 7. Rendering Functions
   * ------------------------------------------------------------------------ */
  function renderWatchlist() {
    const ul = els['watchlist-items'];
    ul.innerHTML = '';

    if (state.watchlist.length === 0) {
      const li = document.createElement('li');
      li.className = 'news-placeholder';
      li.style.margin = '12px';
      li.textContent = '登録銘柄がありません。「＋ 銘柄追加」から追加してください。';
      ul.appendChild(li);
      return;
    }

    state.watchlist.forEach((item, index) => {
      const li = document.createElement('li');
      const isSelected = item.ticker === state.selectedTicker;
      const isUp = isPositiveChange(item.change_pct);
      const dirClass = isUp ? 'is-up' : 'is-down';
      const arrow = isUp ? '↑' : '↓';
      const hasHoldings = Number(item.quantity) > 0;

      li.className = `watchlist-row${isSelected ? ' selected' : ''}${state.isManaging ? ' is-managing' : ''}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(isSelected));
      li.dataset.ticker = item.ticker;

      if (state.isManaging) {
        li.innerHTML = `
          <div class="wl-identity">
            <div class="wl-ticker-line">
              <span class="wl-ticker">${escapeHtml(item.ticker)}</span>
              ${hasHoldings ? '<span class="wl-holding-dot" title="保有銘柄"></span>' : ''}
            </div>
            <div class="wl-name">${escapeHtml(item.display_name)}</div>
          </div>
          <div class="wl-manage-actions">
            <button type="button" class="wl-manage-btn" data-move="up" ${index === 0 ? 'disabled' : ''} title="上へ移動" aria-label="上へ移動">↑</button>
            <button type="button" class="wl-manage-btn" data-move="down" ${index === state.watchlist.length - 1 ? 'disabled' : ''} title="下へ移動" aria-label="下へ移動">↓</button>
            <button type="button" class="wl-manage-btn" data-edit="1" title="編集" aria-label="編集">✎</button>
            <button type="button" class="wl-manage-btn danger" data-remove="1" title="削除" aria-label="削除">✕</button>
          </div>
        `;
      } else {
        // NOTE: Per SPEC 4.3 & Test #7, USD stocks show ONLY native USD price here (no JPY conversion)
        const sparkHtml = buildSparklineSvg(item.sparkline, item.prev_close, isUp, item.id);
        li.innerHTML = `
          <div class="wl-identity">
            <div class="wl-ticker-line">
              <span class="wl-ticker">${escapeHtml(item.ticker)}</span>
              ${hasHoldings ? '<span class="wl-holding-dot" title="保有銘柄"></span>' : ''}
            </div>
            <div class="wl-name">${escapeHtml(item.display_name)}</div>
          </div>
          <div class="wl-sparkline">${sparkHtml}</div>
          <div class="wl-quote">
            <div class="wl-price">${escapeHtml(formatPrice(item.price, item.currency))}</div>
            <div class="wl-change-wrap ${dirClass}">
              <span>${escapeHtml(formatChangePct(item.change_pct))}</span>
              <span class="arrow-circle ${dirClass}" aria-hidden="true">${arrow}</span>
            </div>
          </div>
        `;
      }

      li.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button');
        if (btn && state.isManaging) {
          ev.stopPropagation();
          if (btn.dataset.move) {
            handleMoveTicker(index, btn.dataset.move === 'up' ? -1 : 1);
          } else if (btn.dataset.edit) {
            openTickerModal(item);
          } else if (btn.dataset.remove) {
            handleRemoveTicker(item);
          }
          return;
        }
        selectTicker(item.ticker, { switchMobile: true });
      });

      ul.appendChild(li);
    });
  }

  function renderDetailHeader(item, chartOverride) {
    if (!item) return;

    els['mobile-topbar-ticker'].textContent = item.ticker;
    els['detail-ticker-chip'].textContent = item.ticker;
    els['detail-symbol-chip'].textContent = item.gf_symbol;
    els['detail-market-chip'].textContent = item.market === 'US' ? 'US 米国市場' : 'JP 日本市場';
    els['detail-display-name'].textContent = item.display_name;
    // NOTE: Per SPEC 4.4 & Test #7, native currency only in header (no JPY conversion for USD)
    els['detail-price'].textContent = formatPrice(item.price, item.currency);

    let delta = item.change;
    let deltaPct = item.change_pct;
    const periodText = (RANGE_META[state.selectedRange] && RANGE_META[state.selectedRange].periodText) || '今日';

    if (state.selectedRange !== '1D' && chartOverride && Array.isArray(chartOverride.points) && chartOverride.points.length >= 2) {
      const base = Number(chartOverride.points[0].price);
      const latest = Number(chartOverride.points[chartOverride.points.length - 1].price);
      if (base > 0) {
        delta = latest - base;
        deltaPct = (delta / base) * 100;
      }
    }

    const isUp = isPositiveChange(deltaPct);
    const dirClass = isUp ? 'is-up' : 'is-down';
    const arrow = isUp ? '↑' : '↓';

    els['detail-change'].innerHTML = `
      <span class="detail-change-pill ${dirClass}">
        <span>${arrow}</span>
        <span>${escapeHtml(formatChangePct(deltaPct))}</span>
      </span>
      <span class="detail-change-delta ${dirClass}">(${escapeHtml(formatSignedChange(delta, 2))})</span>
      <span class="detail-change-period">${escapeHtml(periodText)}</span>
    `;

    els['detail-updated'].textContent = formatTradeTimestamp(item.trade_time, item.market, item.currency);
  }

  function renderHoldingsBar(item) {
    const bar = els['holdings-bar'];
    if (!item || !(Number(item.quantity) > 0)) {
      bar.classList.add('hidden');
      return;
    }

    const mode = item.holding_mode === 'fund' ? 'fund' : 'stock';
    const ratio = mode === 'fund' ? Math.max(0.000001, Number(item.nav_ratio) || 1) : 1;
    const h = item.holdings || computeHoldings(item.quantity, item.avg_cost, item.price, item.currency, state.usdjpy, mode, ratio);
    if (!h) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');

    const isFund = (h.holding_mode || mode) === 'fund';
    const isUsd = item.currency === 'USD';
    const isUp = isPositiveChange(h.gain_loss);
    const dirClass = isUp ? 'is-up' : 'is-down';

    els['holdings-title'].textContent = isFund ? '保有資産・評価損益（投資信託・1万口連動）' : '保有資産・評価損益';
    els['holding-qty-label'].textContent = isFund ? '保有口数' : '保有株数';
    els['holding-avg-cost-label'].textContent = isFund ? '平均取得価額' : '平均取得単価';

    const qtyFormatted = Number(h.quantity).toLocaleString('en-US', { maximumFractionDigits: 4 });
    els['holding-qty'].textContent = `${qtyFormatted} ${isFund ? '口' : '株'}`;

    const avgCostMain = formatPrice(h.avg_cost, item.currency);
    els['holding-avg-cost'].innerHTML = isFund
      ? `<span>${escapeHtml(avgCostMain)}</span><span class="metric-sub-jpy">/ 1万口</span>`
      : escapeHtml(avgCostMain);

    const valMain = formatCompactCurrency(h.market_value, item.currency);
    let valSub = '';
    if (isUsd) {
      valSub = `<span class="metric-sub-jpy">(${escapeHtml(formatApproxJpy(h.market_value, state.usdjpy))})</span>`;
    } else if (isFund && Number.isFinite(h.est_nav)) {
      const estNavStr = formatCompactCurrency(h.est_nav, item.currency);
      valSub = `<span class="metric-sub-jpy">(推定基準 ${escapeHtml(estNavStr)})</span>`;
    }
    els['holding-value'].innerHTML = `<span>${escapeHtml(valMain)}</span>${valSub}`;

    const pnlSign = h.gain_loss >= 0 ? '+' : '-';
    const pnlAbs = formatCompactCurrency(Math.abs(h.gain_loss), item.currency);
    const pnlMain = `${pnlSign}${pnlAbs} (${formatChangePct(h.gain_loss_pct)})`;
    const pnlJpySub = isUsd
      ? `<span class="metric-sub-jpy">(${escapeHtml(formatApproxSignedJpy(h.gain_loss, state.usdjpy))})</span>`
      : '';
    els['holding-pnl'].innerHTML = `<span class="${dirClass}">${escapeHtml(pnlMain)}</span>${pnlJpySub}`;

    // Optional multi-account breakdown (NISA / iDeCo etc.) — compact toggle pill + hover tooltip
    const accounts = (isFund && Array.isArray(h.accounts)) ? h.accounts.filter((a) => Number(a.quantity) > 0) : [];
    const toggleBtn = els['btn-toggle-accounts'];
    const accountsWrap = els['holdings-accounts'];

    if (accounts.length > 0) {
      const tipText = buildAccountsTooltipText(accounts, item.currency);
      els['holding-qty'].title = tipText;
      toggleBtn.title = tipText;
      toggleBtn.classList.remove('hidden');
      toggleBtn.setAttribute('aria-expanded', String(state.accountsExpanded));
      toggleBtn.textContent = `口座内訳 (${accounts.length}) ${state.accountsExpanded ? '▴' : '▾'}`;

      accountsWrap.innerHTML = accounts.map((acc) => {
        const qStr = Number(acc.quantity).toLocaleString('en-US', { maximumFractionDigits: 4 });
        const avgStr = formatPrice(acc.avg_cost, item.currency);
        const mvVal = Number.isFinite(Number(acc.market_value))
          ? Number(acc.market_value)
          : (Number(acc.quantity) / 10000) * (h.est_nav || item.price);
        const costVal = Number.isFinite(Number(acc.cost_total))
          ? Number(acc.cost_total)
          : (Number(acc.quantity) / 10000) * Number(acc.avg_cost || 0);
        const glVal = Number.isFinite(Number(acc.gain_loss)) ? Number(acc.gain_loss) : (mvVal - costVal);
        const glPct = Number.isFinite(Number(acc.gain_loss_pct))
          ? Number(acc.gain_loss_pct)
          : (costVal > 0 ? (glVal / costVal) * 100 : 0);
        const accUp = isPositiveChange(glVal);
        const accDir = accUp ? 'is-up' : 'is-down';
        const accSign = glVal >= 0 ? '+' : '-';
        const mvStr = formatCompactCurrency(mvVal, item.currency);
        const glStr = `${accSign}${formatCompactCurrency(Math.abs(glVal), item.currency)} (${formatChangePct(glPct)})`;
        const fundTitleAttr = acc.fund_name ? ` title="${escapeHtml(acc.fund_name)}"` : '';

        return `
          <div class="account-breakdown-row"${fundTitleAttr}>
            <div class="account-breakdown-left">
              <span class="account-tag">${escapeHtml(acc.account || '口座')}</span>
              <span class="account-qty-cost">${escapeHtml(qStr)} 口 · 平均 ${escapeHtml(avgStr)}</span>
            </div>
            <div class="account-breakdown-right">
              <span class="account-val">${escapeHtml(mvStr)}</span>
              <span class="account-pnl ${accDir}">${escapeHtml(glStr)}</span>
            </div>
          </div>
        `;
      }).join('');
      accountsWrap.classList.toggle('hidden', !state.accountsExpanded);
    } else {
      els['holding-qty'].title = '';
      toggleBtn.title = '';
      toggleBtn.classList.add('hidden');
      accountsWrap.classList.add('hidden');
      accountsWrap.innerHTML = '';
    }
  }

  function renderMainChart(item, chartData) {
    const canvas = els['main-chart'];
    const emptyEl = els['chart-empty'];
    const hintEl = els['chart-hint'];

    if (state.chartInstance) {
      state.chartInstance.destroy();
      state.chartInstance = null;
    }

    const points = (chartData && Array.isArray(chartData.points)) ? chartData.points : [];
    if (points.length === 0 || typeof global.Chart === 'undefined') {
      emptyEl.textContent = typeof global.Chart === 'undefined'
        ? 'チャートライブラリの読み込みに失敗しました'
        : 'チャートデータがありません';
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    const range = state.selectedRange;
    const is1D = range === '1D';
    const isJp1D = is1D && item.market === 'JP';
    const isUs1D = is1D && item.market === 'US';
    const prevClose = Number(chartData.prevClose || item.prev_close || points[0].price);

    let lineIsUp;
    if (is1D) {
      lineIsUp = isPositiveChange(item.change_pct);
    } else {
      lineIsUp = Number(points[points.length - 1].price) >= Number(points[0].price);
    }
    const lineColor = lineIsUp ? COLORS.up : COLORS.down;

    hintEl.textContent = isJp1D
      ? '前場 09:00-11:30 / 昼休み / 後場 12:30-15:30'
      : (chartData.isFallback ? '日中ログ蓄積待ち（基準値表示）' : '');

    const ctx = canvas.getContext('2d');
    const makeGradient = (chart) => {
      const { chartArea } = chart;
      if (!chartArea) return 'transparent';
      const grad = chart.ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
      grad.addColorStop(0, lineIsUp ? 'rgba(242, 139, 130, 0.30)' : 'rgba(129, 201, 149, 0.30)');
      grad.addColorStop(1, lineIsUp ? 'rgba(242, 139, 130, 0.00)' : 'rgba(129, 201, 149, 0.00)');
      return grad;
    };

    let chartConfig;

    if (isJp1D || isUs1D) {
      const series = isJp1D ? buildJpIntradaySeries(points) : buildUsIntradaySeries(points);
      const validPrices = series.data.map((d) => d.y).filter(Number.isFinite);
      const minY = Math.min(...validPrices, prevClose);
      const maxY = Math.max(...validPrices, prevClose);
      const padY = Math.max((maxY - minY) * 0.14, Math.abs(prevClose) * 0.003, 0.5);

      chartConfig = {
        type: 'line',
        data: {
          datasets: [{
            data: series.data,
            parsing: false,
            borderColor: lineColor,
            borderWidth: 2,
            fill: 'start',
            backgroundColor: (context) => makeGradient(context.chart),
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: lineColor,
            pointHoverBorderColor: COLORS.bgPanel,
            pointHoverBorderWidth: 2,
            tension: 0.12,
            spanGaps: false
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 240 },
          interaction: { mode: 'nearest', axis: 'x', intersect: false },
          scales: {
            x: {
              type: 'linear',
              min: series.minX,
              max: series.maxX,
              grid: { color: 'rgba(42, 46, 57, 0.55)', drawTicks: false },
              border: { color: COLORS.border },
              afterBuildTicks: (axis) => {
                const isNarrow = axis.chart && axis.chart.width < 480;
                const tickMinutes = isJp1D
                  ? (isNarrow ? [0, 60, 150, 210, 300, 390] : [0, 60, 120, 150, 210, 270, 330, 390])
                  : (isNarrow ? [0, 90, 180, 270, 390] : [0, 60, 120, 180, 240, 300, 360, 390]);
                axis.ticks = tickMinutes.map((v) => ({ value: v }));
              },
              ticks: {
                color: COLORS.textSecondary,
                font: { size: 11 },
                padding: 6,
                callback: (val) => isJp1D
                  ? formatMinutesToClock(9, 0, val)
                  : formatMinutesToClock(9, 30, val)
              }
            },
            y: {
              position: 'right',
              min: minY - padY,
              max: maxY + padY,
              grid: { color: 'rgba(42, 46, 57, 0.55)', drawTicks: false },
              border: { display: false },
              ticks: {
                color: COLORS.textSecondary,
                font: { size: 11 },
                maxTicksLimit: 6,
                callback: (val) => formatPrice(val, item.currency)
              }
            }
          },
          plugins: {
            legend: { display: false },
            prevCloseLine: {
              enabled: true,
              value: prevClose,
              label: `前日終値 ${formatPrice(prevClose, item.currency)}`
            },
            jpLunchBreak: isJp1D ? {
              enabled: true,
              startX: series.lunchStartX,
              endX: series.lunchEndX,
              bridge: series.lunchBridge,
              lineColor
            } : { enabled: false },
            tooltip: buildTooltipOptions(item, range)
          }
        },
        plugins: [prevCloseLinePlugin, jpLunchBreakPlugin]
      };
    } else {
      const labels = points.map((p) => formatRangeAxisDate(p.t, range));
      const numericPrices = points.map((p) => Number(p.price));
      const minY = Math.min(...numericPrices);
      const maxY = Math.max(...numericPrices);
      const padY = Math.max((maxY - minY) * 0.12, Math.abs(maxY) * 0.005, 0.5);

      chartConfig = {
        type: 'line',
        data: {
          labels,
          datasets: [{
            data: numericPrices,
            borderColor: lineColor,
            borderWidth: 2,
            fill: 'start',
            backgroundColor: (context) => makeGradient(context.chart),
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: lineColor,
            pointHoverBorderColor: COLORS.bgPanel,
            pointHoverBorderWidth: 2,
            tension: 0.15
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 240 },
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: {
              grid: { color: 'rgba(42, 46, 57, 0.45)', drawTicks: false },
              border: { color: COLORS.border },
              ticks: {
                color: COLORS.textSecondary,
                font: { size: 11 },
                maxTicksLimit: 7,
                maxRotation: 0,
                padding: 6
              }
            },
            y: {
              position: 'right',
              min: minY - padY,
              max: maxY + padY,
              grid: { color: 'rgba(42, 46, 57, 0.55)', drawTicks: false },
              border: { display: false },
              ticks: {
                color: COLORS.textSecondary,
                font: { size: 11 },
                maxTicksLimit: 6,
                callback: (val) => formatPrice(val, item.currency)
              }
            }
          },
          plugins: {
            legend: { display: false },
            prevCloseLine: {
              enabled: true,
              value: numericPrices[0],
              label: `基準値 ${formatPrice(numericPrices[0], item.currency)}`
            },
            jpLunchBreak: { enabled: false },
            tooltip: buildTooltipOptions(item, range, points)
          }
        },
        plugins: [prevCloseLinePlugin]
      };
    }

    state.chartInstance = new global.Chart(ctx, chartConfig);
  }

  function buildTooltipOptions(item, range, historicalPoints) {
    return {
      backgroundColor: 'rgba(16, 18, 24, 0.95)',
      borderColor: COLORS.border,
      borderWidth: 1,
      titleColor: COLORS.textSecondary,
      bodyColor: COLORS.textPrimary,
      padding: 10,
      displayColors: false,
      callbacks: {
        title(items) {
          if (!items || !items.length) return '';
          const first = items[0];
          if (range === '1D' && first.raw && first.raw.iso) {
            return formatTooltipDate(first.raw.iso, range, item.market);
          }
          if (historicalPoints && historicalPoints[first.dataIndex]) {
            return formatTooltipDate(historicalPoints[first.dataIndex].t, range, item.market);
          }
          return first.label || '';
        },
        label(context) {
          const val = context.parsed ? context.parsed.y : null;
          if (!Number.isFinite(val)) return '';
          return formatPrice(val, item.currency);
        },
        afterLabel(context) {
          // NOTE: Per SPEC 4.5 & Test #7, show subtle approx JPY conversion ONLY for US/USD stocks inside tooltip
          if (item.currency !== 'USD') return '';
          const val = context.parsed ? context.parsed.y : null;
          if (!Number.isFinite(val)) return '';
          return `参考円換算: ${formatApproxJpy(val, state.usdjpy)}`;
        }
      }
    };
  }

  function renderNews() {
    const grid = els['news-grid'];
    const moreWrap = els['news-more-wrap'];
    const countLabel = els['news-count-label'];

    grid.innerHTML = '';

    if (!state.newsItems || state.newsItems.length === 0) {
      countLabel.textContent = '';
      moreWrap.classList.add('hidden');
      grid.innerHTML = '<div class="news-placeholder" style="grid-column: 1 / -1;">関連ニュースが見つかりませんでした。</div>';
      return;
    }

    const visible = state.newsItems.slice(0, state.newsVisibleCount);
    countLabel.textContent = `${visible.length} / ${state.newsItems.length}件`;

    visible.forEach((article) => {
      const a = document.createElement('a');
      a.className = 'news-card';
      a.href = article.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.innerHTML = `
        <div class="news-meta">
          <span class="news-source">${escapeHtml(article.source || 'ニュース')}</span>
          <span>·</span>
          <span>${escapeHtml(formatRelativeTimeJa(article.publishedAt))}</span>
        </div>
        <div class="news-title">${escapeHtml(article.title)}</div>
      `;
      grid.appendChild(a);
    });

    if (state.newsItems.length > state.newsVisibleCount) {
      moreWrap.classList.remove('hidden');
    } else {
      moreWrap.classList.add('hidden');
    }
  }

  /* ------------------------------------------------------------------------
   * 8. Data Loading & User Actions
   * ------------------------------------------------------------------------ */
  async function loadWatchlist({ silent = false } = {}) {
    updateModeBadge();
    if (!silent) {
      els['watchlist-status'].textContent = '銘柄データを読み込み中...';
      els['watchlist-status'].classList.remove('hidden');
    }

    try {
      const data = await ApiClient.call('getWatchlist');
      state.watchlist = Array.isArray(data.items) ? data.items : [];
      state.usdjpy = Number(data.usdjpy) > 0 ? Number(data.usdjpy) : DEFAULT_DEMO_USDJPY;
      els['watchlist-status'].classList.add('hidden');

      if (!state.watchlist.some((x) => x.ticker === state.selectedTicker)) {
        state.selectedTicker = state.watchlist[0] ? state.watchlist[0].ticker : '';
      }

      renderWatchlist();
      if (state.selectedTicker) {
        await loadSelectedDetail();
      }
    } catch (err) {
      els['watchlist-status'].textContent = `読み込みエラー: ${err.message}`;
      els['watchlist-status'].classList.remove('hidden');
      showToast(`データ取得エラー: ${err.message}`);
    }
  }

  async function selectTicker(ticker, { switchMobile = false } = {}) {
    state.selectedTicker = ticker;
    state.accountsExpanded = false;
    localStorage.setItem(STORAGE_KEYS.SELECTED_TICKER, ticker);
    renderWatchlist();
    if (switchMobile) {
      setMobileView('detail');
    }
    await loadSelectedDetail();
  }

  async function loadSelectedDetail() {
    const item = getSelectedItem();
    if (!item) return;

    renderDetailHeader(item);
    renderHoldingsBar(item);

    await Promise.all([
      loadChart(item, state.selectedRange),
      loadNews(item)
    ]);
  }

  async function loadChart(item, range) {
    els['chart-loading'].classList.remove('hidden');
    els['chart-empty'].classList.add('hidden');

    try {
      const chartData = await ApiClient.call('getChartData', {
        ticker: item.ticker,
        range
      });
      // Guard against stale response if user switched ticker/range rapidly
      if (state.selectedTicker !== item.ticker || state.selectedRange !== range) return;
      state.chartData = chartData;
      renderDetailHeader(item, chartData);
      renderMainChart(item, chartData);
    } catch (err) {
      els['chart-empty'].textContent = `チャート取得エラー: ${err.message}`;
      els['chart-empty'].classList.remove('hidden');
    } finally {
      els['chart-loading'].classList.add('hidden');
    }
  }

  async function loadNews(item) {
    els['news-loading'].classList.remove('hidden');
    els['news-grid'].innerHTML = '';
    els['news-more-wrap'].classList.add('hidden');
    state.newsVisibleCount = NEWS_PAGE_SIZE;

    try {
      const data = await ApiClient.call('getNews', {
        ticker: item.ticker,
        limit: 24
      });
      if (state.selectedTicker !== item.ticker) return;
      state.newsItems = Array.isArray(data.items) ? data.items : [];
      renderNews();
    } catch (err) {
      els['news-grid'].innerHTML = `<div class="news-placeholder" style="grid-column:1/-1;">ニュースの取得に失敗しました (${escapeHtml(err.message)})</div>`;
    } finally {
      els['news-loading'].classList.add('hidden');
    }
  }

  /* ------------------------------------------------------------------------
   * 9. Ticker CRUD & Reordering
   * ------------------------------------------------------------------------ */
  let editingModalItem = null;
  let editingFundAccounts = [];

  function renderFundAccountRows() {
    const listEl = els['fund-accounts-list'];
    listEl.innerHTML = '';
    const isFund = els['field-holding-mode'].value === 'fund';
    const hasRows = isFund && editingFundAccounts.length > 0;

    editingFundAccounts.forEach((acc, idx) => {
      const row = document.createElement('div');
      row.className = 'fund-account-editor-row';
      row.innerHTML = `
        <input type="text" data-acc-field="account" data-idx="${idx}" placeholder="NISA/iDeCo" value="${escapeHtml(acc.account || '')}" aria-label="口座名" />
        <input type="number" min="0" step="any" data-acc-field="quantity" data-idx="${idx}" placeholder="口数" value="${acc.quantity > 0 ? escapeHtml(acc.quantity) : ''}" aria-label="口数" />
        <input type="number" min="0" step="any" data-acc-field="avg_cost" data-idx="${idx}" placeholder="平均取得価額" value="${acc.avg_cost > 0 ? escapeHtml(acc.avg_cost) : ''}" aria-label="平均取得価額" />
        <button type="button" class="btn-remove-acc" data-remove-acc="${idx}" title="口座を削除" aria-label="口座を削除">✕</button>
      `;
      listEl.appendChild(row);
    });

    // When multi-account rows are active, top quantity/avg_cost act as live weighted-average preview
    els['field-quantity'].disabled = hasRows;
    els['field-avg-cost'].disabled = hasRows;
    if (hasRows) {
      recalcFromFundAccountRows();
    }
  }

  function recalcFromFundAccountRows() {
    if (els['field-holding-mode'].value !== 'fund' || editingFundAccounts.length === 0) return;
    const agg = aggregateFundAccounts(editingFundAccounts);
    els['field-quantity'].value = agg.quantity > 0 ? agg.quantity : '';
    els['field-avg-cost'].value = agg.avg_cost > 0 ? Number(agg.avg_cost.toFixed(2)) : '';
  }

  function syncHoldingModeUi() {
    const isFund = els['field-holding-mode'].value === 'fund';
    els['label-quantity'].textContent = isFund ? '保有口数' : '保有株数';
    els['label-avg-cost'].textContent = isFund ? '平均取得価額（1万口あたり）' : '平均取得単価';
    els['fund-nav-field'].classList.toggle('hidden', !isFund);
    els['fund-accounts-section'].classList.toggle('hidden', !isFund);

    if (isFund) {
      const hasExistingRatio = editingModalItem && editingModalItem.holding_mode === 'fund' && Number(editingModalItem.nav_ratio) > 0;
      if (hasExistingRatio && Number(editingModalItem.price) > 0) {
        const estNav = Math.round(editingModalItem.price * editingModalItem.nav_ratio);
        els['field-ref-nav'].placeholder = `現在連動中: 約 ${estNav.toLocaleString('ja-JP')}（再調整時のみ入力）`;
        els['fund-nav-help'].textContent = `連動中（推定基準価額: 約 ¥${estNav.toLocaleString('ja-JP')}）。毎月の積立時は「保有口数」と「平均取得価額」だけ更新し、ここは空欄のままでOKです。`;
      } else {
        els['field-ref-nav'].placeholder = '例: 19054';
        els['fund-nav-help'].textContent = '初回のみ証券口座の基準価額（1万口あたり）を入力してください。次回以降の積立更新時は空欄のままで連動比率を維持します。';
      }
    }
    renderFundAccountRows();
  }

  function openTickerModal(editItem = null) {
    editingModalItem = editItem;
    const existingAccounts = (editItem && editItem.holding_mode === 'fund' && editItem.holdings && Array.isArray(editItem.holdings.accounts))
      ? editItem.holdings.accounts.map((a) => ({
        account: a.account || '',
        fund_name: a.fund_name || '',
        quantity: Number(a.quantity) || 0,
        avg_cost: Number(a.avg_cost) || 0
      }))
      : [];
    editingFundAccounts = existingAccounts;
    els['ticker-form-error'].classList.add('hidden');
    if (editItem) {
      els['ticker-modal-title'].textContent = `${editItem.ticker} を編集`;
      els['field-id'].value = editItem.id;
      els['field-ticker'].value = editItem.ticker;
      els['field-ticker'].disabled = true;
      els['field-gf-symbol'].value = editItem.gf_symbol;
      els['field-display-name'].value = editItem.display_name;
      els['field-currency'].value = editItem.currency;
      els['field-market'].value = editItem.market;
      els['field-holding-mode'].value = editItem.holding_mode === 'fund' ? 'fund' : 'stock';
      els['field-quantity'].value = editItem.quantity > 0 ? editItem.quantity : '';
      els['field-avg-cost'].value = editItem.avg_cost > 0 ? editItem.avg_cost : '';
      els['field-ref-nav'].value = '';
      els['btn-delete-in-modal'].classList.remove('hidden');
    } else {
      els['ticker-modal-title'].textContent = '銘柄を追加';
      els['field-id'].value = '';
      els['field-ticker'].value = '';
      els['field-ticker'].disabled = false;
      els['field-gf-symbol'].value = '';
      els['field-display-name'].value = '';
      els['field-currency'].value = 'JPY';
      els['field-market'].value = 'JP';
      els['field-holding-mode'].value = 'stock';
      els['field-quantity'].value = '';
      els['field-avg-cost'].value = '';
      els['field-ref-nav'].value = '';
      els['btn-delete-in-modal'].classList.add('hidden');
    }
    syncHoldingModeUi();
    els['ticker-modal'].classList.remove('hidden');
    (editItem && !els['field-quantity'].disabled ? els['field-quantity'] : els['field-ticker']).focus();
  }

  function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add('hidden');
  }

  async function handleSaveTicker(ev) {
    ev.preventDefault();
    const id = els['field-id'].value.trim();
    const ticker = els['field-ticker'].value.trim().toUpperCase();
    const gfSymbol = els['field-gf-symbol'].value.trim().toUpperCase();
    const displayName = els['field-display-name'].value.trim();
    const currency = els['field-currency'].value;
    const market = els['field-market'].value;
    const holdingMode = els['field-holding-mode'].value === 'fund' ? 'fund' : 'stock';
    const quantity = els['field-quantity'].value === '' ? 0 : Number(els['field-quantity'].value);
    const avgCost = els['field-avg-cost'].value === '' ? 0 : Number(els['field-avg-cost'].value);
    const refNavRaw = els['field-ref-nav'].value.trim();
    const refNav = refNavRaw === '' ? null : Number(refNavRaw);

    const showErr = (msg) => {
      els['ticker-form-error'].textContent = msg;
      els['ticker-form-error'].classList.remove('hidden');
    };

    if (!ticker) return showErr('ティッカーを入力してください。');
    if (!gfSymbol) return showErr('Google Finance コードを入力してください。');
    if (!displayName) return showErr('表示名を入力してください。');
    if (!Number.isFinite(quantity) || quantity < 0) return showErr('保有数量は 0 以上の数値を入力してください。');
    if (!Number.isFinite(avgCost) || avgCost < 0) return showErr('平均取得単価は 0 以上の数値を入力してください。');

    let navRatio = 1;
    if (holdingMode === 'fund') {
      const existing = id ? state.watchlist.find((x) => x.id === id) : null;
      const currentPrice = existing && Number(existing.price) > 0 ? Number(existing.price) : 0;

      if (refNav !== null) {
        if (!Number.isFinite(refNav) || refNav <= 0) {
          return showErr('現在の基準価額は正の数値を入力してください。');
        }
        if (currentPrice > 0) {
          navRatio = Number((refNav / currentPrice).toFixed(6));
        } else {
          return showErr(id
            ? '現在値を取得できていないため連動比率を計算できません。更新後に再度お試しください。'
            : '新規追加時は一度保有数0で登録し、現在値取得後に「保有・銘柄編集」から投資信託モードを設定してください。');
        }
      } else if (existing && existing.holding_mode === 'fund' && Number(existing.nav_ratio) > 0) {
        // Keep previously calibrated ratio when updating monthly quantity/avg_cost
        navRatio = Number(existing.nav_ratio);
      } else if (quantity > 0) {
        return showErr('投資信託モードの初回設定時は「現在の基準価額（1万口あたり）」を入力してください（例: 19054）。');
      }
    }

    els['btn-save-ticker'].disabled = true;
    try {
      let res;
      const hadExistingAccounts = Boolean(
        editingModalItem && editingModalItem.holdings && Array.isArray(editingModalItem.holdings.accounts) && editingModalItem.holdings.accounts.length > 0
      );
      const validFundAccounts = holdingMode === 'fund'
        ? editingFundAccounts
          .filter((a) => Number(a.quantity) > 0)
          .map((a) => ({
            account: String(a.account || '').trim() || '口座',
            fund_name: String(a.fund_name || '').trim() || displayName,
            quantity: Number(a.quantity),
            avg_cost: Math.max(0, Number(a.avg_cost) || 0)
          }))
        : [];
      const shouldSendAccounts = holdingMode === 'fund' && (validFundAccounts.length > 0 || hadExistingAccounts);

      if (id) {
        const updatePayload = {
          id,
          ticker,
          gf_symbol: gfSymbol,
          display_name: displayName,
          currency,
          market,
          quantity,
          avg_cost: avgCost,
          holding_mode: holdingMode,
          nav_ratio: navRatio
        };
        if (shouldSendAccounts) {
          updatePayload.accounts = validFundAccounts;
        }
        res = await ApiClient.call('updateTicker', updatePayload);
        showToast(`${ticker} を更新しました`);
      } else {
        res = await ApiClient.call('addTicker', {
          ticker,
          gf_symbol: gfSymbol,
          display_name: displayName,
          currency,
          market,
          quantity,
          avg_cost: avgCost,
          holding_mode: holdingMode,
          nav_ratio: navRatio
        });
        state.selectedTicker = ticker;
        localStorage.setItem(STORAGE_KEYS.SELECTED_TICKER, ticker);
        showToast(`${ticker} を追加しました`);
      }

      if (res && res.watchlist) {
        state.watchlist = res.watchlist.items || [];
        state.usdjpy = Number(res.watchlist.usdjpy) || state.usdjpy;
      }
      closeModal('ticker-modal');
      renderWatchlist();
      await loadSelectedDetail();
    } catch (err) {
      showErr(err.message);
    } finally {
      els['btn-save-ticker'].disabled = false;
    }
  }

  async function handleRemoveTicker(item) {
    if (!global.confirm(`「${item.ticker} (${item.display_name})」をリストから削除しますか？`)) {
      return;
    }
    try {
      const res = await ApiClient.call('removeTicker', { id: item.id, ticker: item.ticker });
      if (res && res.watchlist) {
        state.watchlist = res.watchlist.items || [];
      }
      if (state.selectedTicker === item.ticker) {
        state.selectedTicker = state.watchlist[0] ? state.watchlist[0].ticker : '';
      }
      closeModal('ticker-modal');
      renderWatchlist();
      if (state.selectedTicker) {
        await loadSelectedDetail();
      }
      showToast(`${item.ticker} を削除しました`);
    } catch (err) {
      showToast(`削除エラー: ${err.message}`);
    }
  }

  async function handleMoveTicker(index, delta) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= state.watchlist.length) return;

    const copy = state.watchlist.slice();
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    state.watchlist = copy;
    renderWatchlist();

    try {
      const orderedIds = copy.map((x) => x.id);
      const res = await ApiClient.call('reorderTickers', { orderedIds });
      if (res && res.watchlist) {
        state.watchlist = res.watchlist.items || state.watchlist;
        renderWatchlist();
      }
    } catch (err) {
      showToast(`並び替えの保存に失敗: ${err.message}`);
      await loadWatchlist({ silent: true });
    }
  }

  /* ------------------------------------------------------------------------
   * 10. Settings Modal & Event Wiring
   * ------------------------------------------------------------------------ */
  function openSettingsModal() {
    els['field-gas-url'].value = ApiClient.getGasUrl();
    els['field-force-demo'].checked = ApiClient.isForceDemo();
    els['settings-test-result'].classList.add('hidden');
    els['settings-modal'].classList.remove('hidden');
  }

  async function handleTestGas() {
    const url = els['field-gas-url'].value.trim();
    const resEl = els['settings-test-result'];
    if (!url) {
      resEl.textContent = 'URLが空のため、デモモードで動作します。';
      resEl.classList.remove('hidden');
      return;
    }

    resEl.textContent = 'GASエンドポイントに接続テスト中...';
    resEl.classList.remove('hidden');

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'health' }),
        redirect: 'follow'
      });
      const json = await resp.json();
      if (json && json.ok) {
        resEl.textContent = `接続成功: ${json.data.appName || 'OK'} (${json.data.chartProvider || 'google_sheets'})`;
      } else {
        resEl.textContent = `接続失敗: ${(json && json.error) || '不明なエラー'}`;
      }
    } catch (err) {
      resEl.textContent = `通信エラー: ${err.message}`;
    }
  }

  function bindEvents() {
    els['btn-add-ticker'].addEventListener('click', () => openTickerModal(null));

    els['btn-toggle-manage'].addEventListener('click', () => {
      state.isManaging = !state.isManaging;
      els['btn-toggle-manage'].setAttribute('aria-pressed', String(state.isManaging));
      els['btn-toggle-manage'].textContent = state.isManaging ? '完了' : '編集';
      renderWatchlist();
    });

    els['btn-refresh'].addEventListener('click', () => {
      loadWatchlist();
      showToast('最新データに更新しました');
    });

    els['btn-open-settings'].addEventListener('click', openSettingsModal);

    els['btn-mobile-back'].addEventListener('click', () => setMobileView('list'));
    els['btn-mobile-edit'].addEventListener('click', () => {
      const item = getSelectedItem();
      if (item) openTickerModal(item);
    });
    els['btn-edit-current'].addEventListener('click', () => {
      const item = getSelectedItem();
      if (item) openTickerModal(item);
    });
    els['btn-edit-holdings'].addEventListener('click', () => {
      const item = getSelectedItem();
      if (item) openTickerModal(item);
    });
    els['btn-toggle-accounts'].addEventListener('click', () => {
      state.accountsExpanded = !state.accountsExpanded;
      const item = getSelectedItem();
      if (item) renderHoldingsBar(item);
    });

    // Range tabs
    els['range-tabs'].addEventListener('click', (ev) => {
      const btn = ev.target.closest('.range-tab');
      if (!btn) return;
      const range = btn.dataset.range;
      if (!range || range === state.selectedRange) return;

      state.selectedRange = range;
      els['range-tabs'].querySelectorAll('.range-tab').forEach((tab) => {
        const active = tab.dataset.range === range;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
      });

      const item = getSelectedItem();
      if (item) loadChart(item, range);
    });

    // News "もっと見る"
    els['btn-news-more'].addEventListener('click', () => {
      state.newsVisibleCount += NEWS_PAGE_SIZE;
      renderNews();
    });

    // Mobile Bottom Nav
    els['nav-tab-list'].addEventListener('click', () => setMobileView('list'));
    els['nav-tab-detail'].addEventListener('click', () => setMobileView('detail'));
    els['nav-tab-settings'].addEventListener('click', openSettingsModal);

    // Auto-suggest Google Finance symbol when typing ticker in Add modal
    els['field-ticker'].addEventListener('input', () => {
      if (els['field-id'].value) return;
      const val = els['field-ticker'].value.trim().toUpperCase();
      if (/^\d{4}$/.test(val)) {
        els['field-gf-symbol'].value = `TYO:${val}`;
        els['field-currency'].value = 'JPY';
        els['field-market'].value = 'JP';
      } else if (/^[A-Z]{1,5}$/.test(val)) {
        if (!els['field-gf-symbol'].value || els['field-gf-symbol'].value.startsWith('TYO:')) {
          els['field-gf-symbol'].value = `NASDAQ:${val}`;
        }
        els['field-currency'].value = 'USD';
        els['field-market'].value = 'US';
      }
    });

    els['field-currency'].addEventListener('change', () => {
      els['field-market'].value = els['field-currency'].value === 'USD' ? 'US' : 'JP';
    });

    els['field-holding-mode'].addEventListener('change', syncHoldingModeUi);

    els['btn-add-account-row'].addEventListener('click', () => {
      // Seed first row with current single-account input if user already typed quantity/avg_cost
      if (editingFundAccounts.length === 0) {
        const curQty = Number(els['field-quantity'].value) || 0;
        const curAvg = Number(els['field-avg-cost'].value) || 0;
        if (curQty > 0) {
          editingFundAccounts.push({
            account: 'NISA',
            fund_name: els['field-display-name'].value.trim(),
            quantity: curQty,
            avg_cost: curAvg
          });
        }
      }
      const nextDefaultName = editingFundAccounts.some((a) => a.account === 'NISA')
        ? (editingFundAccounts.some((a) => a.account === 'iDeCo') ? '特定' : 'iDeCo')
        : 'NISA';
      editingFundAccounts.push({
        account: nextDefaultName,
        fund_name: els['field-display-name'].value.trim(),
        quantity: 0,
        avg_cost: 0
      });
      renderFundAccountRows();
    });

    els['fund-accounts-list'].addEventListener('input', (ev) => {
      const input = ev.target.closest('[data-acc-field]');
      if (!input) return;
      const idx = Number(input.dataset.idx);
      const field = input.dataset.accField;
      if (!editingFundAccounts[idx]) return;
      editingFundAccounts[idx][field] = (field === 'account' || field === 'fund_name')
        ? input.value
        : (input.value === '' ? 0 : Number(input.value));
      recalcFromFundAccountRows();
    });

    els['fund-accounts-list'].addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-remove-acc]');
      if (!btn) return;
      const idx = Number(btn.dataset.removeAcc);
      editingFundAccounts.splice(idx, 1);
      renderFundAccountRows();
    });

    els['ticker-form'].addEventListener('submit', handleSaveTicker);
    els['btn-delete-in-modal'].addEventListener('click', () => {
      const id = els['field-id'].value;
      const item = state.watchlist.find((x) => x.id === id);
      if (item) handleRemoveTicker(item);
    });

    // Settings Form
    els['btn-test-gas'].addEventListener('click', handleTestGas);
    els['btn-reset-demo'].addEventListener('click', () => {
      DemoStore.reset();
      state.selectedTicker = '2559';
      localStorage.setItem(STORAGE_KEYS.SELECTED_TICKER, '2559');
      closeModal('settings-modal');
      loadWatchlist();
      showToast('デモデータを初期7銘柄にリセットしました');
    });
    els['settings-form'].addEventListener('submit', (ev) => {
      ev.preventDefault();
      localStorage.setItem(STORAGE_KEYS.GAS_URL, els['field-gas-url'].value.trim());
      localStorage.setItem(STORAGE_KEYS.FORCE_DEMO, String(els['field-force-demo'].checked));
      closeModal('settings-modal');
      loadWatchlist();
      showToast('設定を保存しました');
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    [els['ticker-modal'], els['settings-modal']].forEach((backdrop) => {
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) backdrop.classList.add('hidden');
      });
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        closeModal('ticker-modal');
        closeModal('settings-modal');
      }
    });
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore SW registration failure on unsupported local contexts
      });
    }
  }

  // Export core pure helpers for automated testing
  global.FinanceCore = {
    COLORS,
    RANGE_META,
    isPositiveChange,
    formatPrice,
    formatCompactCurrency,
    formatSignedChange,
    formatChangePct,
    formatApproxJpy,
    formatApproxSignedJpy,
    computeHoldings,
    aggregateFundAccounts,
    buildAccountsTooltipText,
    formatTradeTimestamp,
    formatRelativeTimeJa,
    buildJpIntradaySeries,
    buildUsIntradaySeries,
    formatMinutesToClock,
    formatRangeAxisDate,
    formatTooltipDate,
    buildSparklineSvg,
    DemoStore
  };

  function init() {
    if (!document.getElementById('watchlist-items')) return;
    cacheElements();
    bindEvents();
    registerServiceWorker();
    loadWatchlist();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
