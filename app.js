/* 全球天气 · 数据来自 Open-Meteo（免费，无需 Key） */
(() => {
  'use strict';

  /* ---------------- 常量 ---------------- */
  const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
  const PHOTON_URL = 'https://photon.komoot.io/api/';
  const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
  const REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

  const LS_UNIT = 'gwx.unit';
  const LS_RECENT = 'gwx.recent';
  const LS_LAST = 'gwx.last';
  const LS_VERSION = 'gwx.storageVersion';
  const MAX_RECENT = 6;

  const POPULAR = [
  { name: "北京", country: "中国", admin1: "北京市", latitude: 39.9042, longitude: 116.4074, timezone: "Asia/Shanghai" },
  { name: "上海", country: "中国", admin1: "上海市", latitude: 31.2304, longitude: 121.4737, timezone: "Asia/Shanghai" },
  { name: "东京", country: "日本", admin1: "东京都", latitude: 35.6762, longitude: 139.6503, timezone: "Asia/Tokyo" },
  { name: "伦敦", country: "英国", latitude: 51.5074, longitude: -0.1278, timezone: "Europe/London" },
  { name: "纽约", country: "美国", admin1: "纽约州", latitude: 40.7128, longitude: -74.006, timezone: "America/New_York" },
  { name: "悉尼", country: "澳大利亚", admin1: "新南威尔士州", latitude: -33.8688, longitude: 151.2093, timezone: "Australia/Sydney" }
];

const DEFAULT_PLACE = {
    name: '北京', country: '中国', admin1: '北京市',
    latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai'
  };

  const $ = (sel) => document.querySelector(sel);

  // WMO 天气代码 → 中文描述 + 图标（昼夜两套）
  const WMO = {
    0: { label: '晴', icon: '☀️', night: '🌙' },
    1: { label: '大部晴朗', icon: '🌤️', night: '🌙' },
    2: { label: '局部多云', icon: '⛅', night: '☁️' },
    3: { label: '阴', icon: '☁️' },
    45: { label: '雾', icon: '🌫️' },
    48: { label: '雾凇', icon: '🌫️' },
    51: { label: '小毛毛雨', icon: '🌦️' },
    53: { label: '毛毛雨', icon: '🌦️' },
    55: { label: '大毛毛雨', icon: '🌦️' },
    56: { label: '冻毛毛雨', icon: '🌧️' },
    57: { label: '强冻毛毛雨', icon: '🌧️' },
    61: { label: '小雨', icon: '🌦️' },
    63: { label: '中雨', icon: '🌧️' },
    65: { label: '大雨', icon: '🌧️' },
    66: { label: '冻雨', icon: '🌧️' },
    67: { label: '强冻雨', icon: '🌧️' },
    71: { label: '小雪', icon: '🌨️' },
    73: { label: '中雪', icon: '🌨️' },
    75: { label: '大雪', icon: '❄️' },
    77: { label: '雪粒', icon: '❄️' },
    80: { label: '阵雨', icon: '🌦️' },
    81: { label: '强阵雨', icon: '🌧️' },
    82: { label: '暴雨', icon: '⛈️' },
    85: { label: '阵雪', icon: '🌨️' },
    86: { label: '强阵雪', icon: '❄️' },
    95: { label: '雷阵雨', icon: '⛈️' },
    96: { label: '雷阵雨伴冰雹', icon: '⛈️' },
    99: { label: '强雷暴伴冰雹', icon: '⛈️' }
  };

  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  // 内置的中国地级市中文索引（data/cn-cities.js 预生成，纯静态部署也保证中文地名）
  const CN_CITIES = Array.isArray(window.CN_CITIES) ? window.CN_CITIES : [];

  /* ---------------- 状态 ---------------- */
  const state = {
    place: null,
    data: null,        // 最近一次成功返回的预报数据
    unit: 'c',         // 'c' | 'f'
    suggestions: [],   // 当前搜索候选
    activeIndex: -1,
    seq: 0,            // 预报请求序号，丢弃过期响应
    searchSeq: 0,      // 搜索请求序号
    loading: false
  };

  let searchTimer = null;
  let searchAbort = null;

  /* ---------------- 小工具 ---------------- */
  const fmtCoord = (v) => v.toFixed(2);

  function weatherInfo(code, isDay = 1) {
    const w = WMO[code] || { label: '未知天气', icon: '🌡️' };
    return { label: w.label, icon: isDay ? w.icon : (w.night || w.icon) };
  }

  function fmtTemp(c) {
    if (!Number.isFinite(c)) return '--';
    const v = state.unit === 'f' ? c * 9 / 5 + 32 : c;
    return Math.round(v) + '°';
  }

  function fmtLocalTime(iso) {
    if (!iso || iso.length < 16) return '--';
    const [date, time] = iso.split('T');
    const [, m, d] = date.split('-');
    return `${Number(m)}/${Number(d)} ${time.slice(0, 5)}`;
  }

  function fmtClock(iso) {
    return iso && iso.length >= 16 ? iso.slice(11, 16) : '--:--';
  }

  function fmtDateShort(dateStr) {
    const [, m, d] = dateStr.split('-');
    return `${Number(m)}/${Number(d)}`;
  }

  function dayLabel(dateStr, index) {
    if (index === 0) return '今天';
    if (index === 1) return '明天';
    const [y, m, d] = dateStr.split('-').map(Number);
    return WEEKDAYS[new Date(y, m - 1, d).getDay()];
  }

  function parseCoords(raw) {
    const m = String(raw).match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,，]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
    if (!m) return null;
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null;
    return {
      name: `${fmtCoord(lat)}, ${fmtCoord(lon)}`,
      country: '', admin1: '',
      latitude: lat, longitude: lon,
      timezone: '', isCoord: true
    };
  }

  function isPlace(p) {
    return p && typeof p.name === 'string' && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);
  }

  function timeoutSignal(ms) {
    try {
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        return AbortSignal.timeout(ms);
      }
    } catch (_) { /* ignore */ }
    return undefined;
  }

  /* ---------------- 本地存储 ---------------- */
  function loadRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(LS_RECENT) || '[]');
      return Array.isArray(list) ? list.filter(isPlace) : [];
    } catch (_) { return []; }
  }

  function readLast() {
    try {
      const p = JSON.parse(localStorage.getItem(LS_LAST) || 'null');
      return isPlace(p) ? p : null;
    } catch (_) { return null; }
  }

  function saveLast() {
    try { localStorage.setItem(LS_LAST, JSON.stringify(state.place)); } catch (_) { /* ignore */ }
  }

  function addRecent(place) {
    let list = loadRecent();
    const same = (p) => p.name === place.name &&
      Math.abs(p.latitude - place.latitude) < 0.001 &&
      Math.abs(p.longitude - place.longitude) < 0.001;
    list = list.filter((p) => !same(p));
    list.unshift(place);
    list = list.slice(0, MAX_RECENT);
    try { localStorage.setItem(LS_RECENT, JSON.stringify(list)); } catch (_) { /* ignore */ }
    renderRecent();
  }

  /* ---------------- 搜索 ---------------- */
  function renderSuggestions() {
    const ul = $('#suggestions');
    ul.innerHTML = '';
    if (!state.suggestions.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = '没找到，试试输入「纬度,经度」直接查';
      ul.appendChild(li);
      ul.hidden = false;
      return;
    }
    state.suggestions.forEach((place, i) => {
      const li = document.createElement('li');
      if (i === state.activeIndex) li.classList.add('active');
      const left = document.createElement('span');
      left.textContent = place.name;
      const right = document.createElement('span');
      right.className = 'sub';
      const sub = place.isCoord
        ? '直接查看该坐标'
        : [place.admin1, place.country].filter(Boolean).join(' · ');
      right.textContent = sub;
      li.append(left, right);
      li.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        choosePlace(place);
      });
      ul.appendChild(li);
    });
    ul.hidden = false;
  }

  function hideSuggestions() {
    $('#suggestions').hidden = true;
    state.suggestions = [];
    state.activeIndex = -1;
  }

  function paintActive() {
    if (!state.suggestions.length) return;
    const items = document.querySelectorAll('#suggestions li');
    items.forEach((li, i) => li.classList.toggle('active', i === state.activeIndex));
  }

  function toOpenMeteoPlace(r) {
    if (!r || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return null;
    return {
      name: r.name,
      country: r.country || '',
      admin1: r.admin1 || '',
      latitude: r.latitude,
      longitude: r.longitude,
      timezone: r.timezone || '',
      population: Number(r.population) || 0
    };
  }

  const PHOTON_PLACE_TYPES = ['city', 'town', 'village', 'hamlet', 'locality', 'district',
    'county', 'state', 'region', 'province', 'municipality', 'island', 'islet', 'archipelago', 'country'];

  function fromPhoton(f) {
    const p = (f && f.properties) || {};
    const coords = (f && f.geometry && f.geometry.coordinates) || [];
    const lon = coords[0];
    const lat = coords[1];
    if (p.osm_key !== 'place' || !PHOTON_PLACE_TYPES.includes(p.type)) return null;
    const name = p.name || p.city || p.county || p.state;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      name,
      country: p.country || '',
      admin1: p.state || p.city || '',
      latitude: lat,
      longitude: lon,
      timezone: ''
    };
  }

  function distKm(a, b, c, d) {
    const R = 6371;
    const r = Math.PI / 180;
    const dLat = (c - a) * r;
    const dLon = (d - b) * r;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  function concatPlaces(primary, secondary) {
    const out = [];
    const seen = new Set();
    const add = (p) => {
      const key = p.name + '|' + p.latitude.toFixed(1) + '|' + p.longitude.toFixed(1);
      if (seen.has(key)) return;
      const dup = out.find((o) =>
        (o.name === p.name &&
          Math.abs(o.latitude - p.latitude) < 0.02 &&
          Math.abs(o.longitude - p.longitude) < 0.02) ||
        (distKm(o.latitude, o.longitude, p.latitude, p.longitude) < 2 &&
          (o.name.includes(p.name) || p.name.includes(o.name))));
      if (dup) return;
      seen.add(key);
      out.push(p);
    };
    primary.forEach(add);
    secondary.forEach(add);
    return out.slice(0, 10);
  }

  function mergePlaces(openMeteo, photon, query) {
    const preferPhoton = /[\u4e00-\u9fff]/.test(query);
    const primary = preferPhoton ? photon : openMeteo;
    const secondary = preferPhoton ? openMeteo : photon;
    return concatPlaces(primary, secondary);
  }

  async function fetchOpenMeteo(q, signal) {
    const res = await fetch(
      GEO_URL + '?name=' + encodeURIComponent(q) + '&count=8&language=zh&format=json',
      { signal }
    );
    if (!res.ok) throw new Error('geocoding ' + res.status);
    const data = await res.json();
    return (data.results || []).map(toOpenMeteoPlace).filter(Boolean);
  }

  async function fetchPhoton(q, signal) {
    const query = '?q=' + encodeURIComponent(q);
    let data = null;
    // 优先走本地代理：服务端固定带中文 Accept-Language，避免浏览器把「山东省」翻成英文；
    // 纯静态打开（file://）时没有代理，回退直连 OSM。
    try {
      const res = await fetch('/api/photon' + query, { signal });
      if (res.ok) data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!data) {
      const res = await fetch(PHOTON_URL + '?q=' + encodeURIComponent(q) + '&limit=10', { signal });
      if (!res.ok) throw new Error('photon ' + res.status);
      data = await res.json();
    }
    const seen = new Set();
    return (data.features || [])
      .map(fromPhoton)
      .filter(Boolean)
      .filter((p) => {
        const key = p.latitude.toFixed(1) + ',' + p.longitude.toFixed(1);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function localChinesePlaces(q) {
    if (!CN_CITIES.length || !/[\u4e00-\u9fff]/.test(q)) return [];
    const clean = q.replace(/[市州盟区县旗镇乡]$/, '');
    if (clean.length < 2) return [];
    const out = [];
    for (const city of CN_CITIES) {
      const name = city.n || '';
      const short = city.q || '';
      if (!name) continue;
      const matched = name.includes(q) || name.includes(clean) ||
        (short && (short.includes(clean) || clean.includes(short)));
      if (!matched) continue;
      out.push({
        name,
        country: '中国',
        admin1: city.s || '',
        latitude: city.lat,
        longitude: city.lon,
        timezone: '',
        population: 0,
        local: true
      });
    }
    out.sort((a, b) => {
      const aExact = a.name.startsWith(clean) ? 0 : 1;
      const bExact = b.name.startsWith(clean) ? 0 : 1;
      return aExact - bExact || a.name.length - b.name.length;
    });
    return out.slice(0, 4);
  }

  async function searchBoth(q, signal) {
    const settled = await Promise.allSettled([
      fetchOpenMeteo(q, signal),
      fetchPhoton(q, signal)
    ]);
    return {
      om: settled[0].status === 'fulfilled' ? settled[0].value : null,
      ph: settled[1].status === 'fulfilled' ? settled[1].value : null
    };
  }

  async function searchCities(q) {
    if (searchAbort) searchAbort.abort();
    searchAbort = new AbortController();
    const seq = ++state.searchSeq;
    const signal = searchAbort.signal;

    const isCjk = /[\u4e00-\u9fff]/.test(q);
    const localPlaces = localChinesePlaces(q);
    // 中文裸短名（如“大同”“桂林”）：很多地名库只存了“大同市”全称，
    // 同名小地方会抢在前面，所以并行补查一次「+市」，并把城市全称结果排前面。
    const bareName = !localPlaces.length && isCjk && q.length >= 2 && q.length <= 6 && !/[市州盟区县旗镇乡]$/.test(q);

    const [base, extra] = await Promise.all([
      searchBoth(q, signal),
      bareName ? searchBoth(q + '市', signal) : Promise.resolve(null)
    ]);
    if (seq !== state.searchSeq) return;

    if (base.om === null && base.ph === null) {
      if (!localPlaces.length) {
        showError('城市搜索失败，请检查网络后重试');
        return;
      }
      state.suggestions = localPlaces;
      state.activeIndex = 0;
      renderSuggestions();
      return;
    }

    let places = mergePlaces(base.om || [], base.ph || [], q);
    if (extra) {
      const cityPlaces = mergePlaces(extra.om || [], extra.ph || [], q + '市');
      if (cityPlaces.length) places = concatPlaces(cityPlaces, places);
    }
    if (localPlaces.length) places = concatPlaces(localPlaces, places);

    // 仍为空时再补「地区 / 盟 / 自治州」后缀（“+市”上一步已试过）
    if (!places.length && isCjk && q.length >= 2) {
      for (const suffix of ['地区', '盟', '自治州']) {
        if (q.endsWith(suffix)) continue;
        const res = await searchBoth(q + suffix, signal);
        if (seq !== state.searchSeq) return;
        if (res.om === null && res.ph === null) continue;
        places = mergePlaces(res.om || [], res.ph || [], q + suffix);
        if (places.length) break;
      }
    }

    state.suggestions = places;
    state.activeIndex = places.length ? 0 : -1;
    renderSuggestions();
  }

  /* ---------------- 加载天气 ---------------- */
  async function loadWeather(place) {
    const seq = ++state.seq;
    state.loading = true;
    $('#weather').classList.add('loading');

    const params = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m',
      hourly: 'temperature_2m,precipitation_probability,weather_code',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max',
      timezone: 'auto',
      forecast_days: '7',
      wind_speed_unit: 'kmh'
    });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(`${FORECAST_URL}?${params.toString()}`, { signal: ctrl.signal });
      if (!res.ok) throw new Error('forecast ' + res.status);
      const data = await res.json();
      if (seq !== state.seq) return;

      state.data = data;
      state.place = {
        ...place,
        timezone: data.timezone || place.timezone || ''
      };
      state.loading = false;
      $('#weather').classList.remove('loading');
      renderAll();
      hideError();
      addRecent(state.place);
      saveLast();
    } catch (err) {
      if (seq !== state.seq) return;
      state.loading = false;
      $('#weather').classList.remove('loading');
      showError(err && err.name === 'AbortError'
        ? '天气数据请求超时，请检查网络后重试'
        : '天气加载失败，请检查网络后重试');
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------- 渲染 ---------------- */
  function renderAll() {
    const data = state.data;
    if (!data) return;
    $('#weather').hidden = false;
    renderCurrent(data);
    drawChart();
    renderDaily(data);
    document.title = `${state.place.name} · 全球天气`;
  }

  function renderCurrent(data) {
    const cur = data.current || {};
    const place = state.place || {};
    const info = weatherInfo(cur.weather_code, cur.is_day);

    $('#placeName').textContent = place.name || '未知地点';

    const parts = [];
    if (place.country) parts.push(place.country);
    if (place.admin1 && place.admin1 !== place.name) parts.push(place.admin1);
    const local = fmtLocalTime(cur.time);
    if (local !== '--') parts.push(`本地 ${local}`);
    if (data.timezone_abbreviation) parts.push(data.timezone_abbreviation);
    if (Number.isFinite(place.latitude) && Number.isFinite(place.longitude)) {
      parts.push(`${fmtCoord(place.latitude)}°, ${fmtCoord(place.longitude)}°`);
    }
    if (Number.isFinite(data.elevation)) parts.push(`海拔 ${Math.round(data.elevation)} m`);
    $('#placeMeta').textContent = parts.join(' · ');

    $('#currentIcon').textContent = info.icon;
    $('#currentTemp').textContent = fmtTemp(cur.temperature_2m);
    $('#currentDesc').textContent = info.label;
    $('#currentFeels').textContent = `体感 ${fmtTemp(cur.apparent_temperature)}`;
    $('#metaHumidity').textContent = Number.isFinite(cur.relative_humidity_2m)
      ? Math.round(cur.relative_humidity_2m) + '%' : '--';
    $('#metaWind').textContent = Number.isFinite(cur.wind_speed_10m)
      ? Math.round(cur.wind_speed_10m) + ' km/h' : '--';
    const precip = Number.isFinite(cur.precipitation) ? cur.precipitation : 0;
    $('#metaPrecip').textContent = (precip > 0 ? precip.toFixed(1) : '0') + ' mm';

    const daily = data.daily || {};
    const sun = (daily.sunrise && daily.sunrise[0] ? fmtClock(daily.sunrise[0]) : '--:--') +
      ' / ' + (daily.sunset && daily.sunset[0] ? fmtClock(daily.sunset[0]) : '--:--');
    $('#metaSun').textContent = sun;
  }

  function getHourlySlice() {
    const data = state.data;
    if (!data || !data.hourly || !Array.isArray(data.hourly.time)) return null;
    const hourly = data.hourly;
    const currentTime = (data.current && data.current.time) || '';
    const hourKey = currentTime.slice(0, 13);
    let start = hourly.time.findIndex((t) => t.slice(0, 13) === hourKey);
    if (start < 0) start = 0;
    const n = Math.min(24, hourly.time.length - start);
    return {
      times: hourly.time.slice(start, start + n),
      temps: (hourly.temperature_2m || []).slice(start, start + n),
      probs: (hourly.precipitation_probability || []).slice(start, start + n)
    };
  }

  function drawChart() {
    const data = state.data;
    const canvas = $('#hourlyChart');
    const wrap = canvas.parentElement;
    if (!data || !wrap) return;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (W < 10 || H < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const slice = getHourlySlice();
    if (!slice || slice.temps.length < 2) return;

    const temps = slice.temps.map((t) => (state.unit === 'f' ? t * 9 / 5 + 32 : t));
    const n = temps.length;
    let tMin = Math.min(...temps);
    let tMax = Math.max(...temps);
    if (tMax - tMin < 4) {
      const mid = (tMax + tMin) / 2;
      tMin = mid - 2;
      tMax = mid + 2;
    }
    const span = tMax - tMin || 1;

    const pad = { l: 30, r: 14, t: 20, b: 26 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;
    const x = (i) => pad.l + (plotW * i) / (n - 1);
    const yT = (v) => pad.t + ((tMax - v) / span) * plotH;

    // 网格线
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 2; g++) {
      const y = pad.t + (plotH * g) / 2;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + plotW, y);
      ctx.stroke();
    }

    // 降水概率柱
    const barW = Math.max(3, Math.min(10, (plotW / n) * 0.5));
    ctx.fillStyle = 'rgba(126,240,208,0.16)';
    slice.probs.forEach((p, i) => {
      if (!Number.isFinite(p) || p <= 0) return;
      const h = (p / 100) * plotH * 0.42;
      const y = pad.t + plotH - h;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x(i) - barW / 2, y, barW, h, 2);
      } else {
        ctx.rect(x(i) - barW / 2, y, barW, h);
      }
      ctx.fill();
    });

    // 曲线下方渐变填充
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + plotH);
    grad.addColorStop(0, 'rgba(90,167,255,0.28)');
    grad.addColorStop(1, 'rgba(90,167,255,0)');
    ctx.beginPath();
    ctx.moveTo(x(0), yT(temps[0]));
    for (let i = 1; i < n; i++) ctx.lineTo(x(i), yT(temps[i]));
    ctx.lineTo(x(n - 1), pad.t + plotH);
    ctx.lineTo(x(0), pad.t + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 温度曲线
    ctx.beginPath();
    ctx.moveTo(x(0), yT(temps[0]));
    for (let i = 1; i < n; i++) ctx.lineTo(x(i), yT(temps[i]));
    ctx.strokeStyle = '#5aa7ff';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // 当前点
    ctx.beginPath();
    ctx.arc(x(0), yT(temps[0]), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#eaf1ff';
    ctx.fill();
    ctx.strokeStyle = '#5aa7ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 极值标注
    const maxI = temps.indexOf(Math.max(...temps));
    const minI = temps.indexOf(Math.min(...temps));
    ctx.fillStyle = 'rgba(234,241,255,0.85)';
    ctx.font = '600 10px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(temps[maxI])}°`, x(maxI), Math.max(pad.t - 6, yT(temps[maxI]) - 6));
    ctx.fillText(`${Math.round(temps[minI])}°`, x(minI), Math.min(H - 4, yT(temps[minI]) + 14));

    // 时间轴
    ctx.fillStyle = 'rgba(147,164,196,0.85)';
    ctx.font = '10px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    const step = W < 380 ? 5 : 4;
    for (let i = 0; i < n; i += step) {
      ctx.fillText(slice.times[i].slice(11, 16), x(i), H - 8);
    }
  }

  function renderDaily(data) {
    const daily = data.daily;
    if (!daily || !Array.isArray(daily.time)) return;
    const list = $('#dailyList');
    list.innerHTML = '';

    const mins = daily.temperature_2m_min || [];
    const maxs = daily.temperature_2m_max || [];
    const valid = mins.concat(maxs).filter(Number.isFinite);
    const wkMin = valid.length ? Math.min(...valid) : 0;
    const wkMax = valid.length ? Math.max(...valid) : 1;
    const weekSpan = Math.max(1, wkMax - wkMin);

    daily.time.forEach((date, i) => {
      const info = weatherInfo(daily.weather_code ? daily.weather_code[i] : 0, 1);
      const min = mins[i];
      const max = maxs[i];
      const prob = daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : null;
      const rainText = (prob == null || prob <= 0) ? '—' : '💧' + Math.round(prob) + '%';
      const leftPct = Number.isFinite(min) ? ((min - wkMin) / weekSpan) * 100 : 0;
      const widthPct = Number.isFinite(min) && Number.isFinite(max)
        ? Math.max(6, ((max - min) / weekSpan) * 100) : 8;

      const li = document.createElement('li');
      li.className = 'daily-row';
      li.innerHTML =
        '<div class="daily-day">' + dayLabel(date, i) +
          '<span class="daily-date">' + fmtDateShort(date) + '</span></div>' +
        '<div class="daily-icon">' + info.icon + '</div>' +
        '<div class="daily-rain' + (prob == null || prob < 20 ? ' low' : '') + '">' +
          rainText + '</div>' +
        '<div class="daily-range">' +
          '<span class="daily-min">' + fmtTemp(min) + '</span>' +
          '<span class="range-track"><span class="range-bar" style="left:' + leftPct.toFixed(1) +
            '%;width:' + widthPct.toFixed(1) + '%"></span></span>' +
          '<span class="daily-max">' + fmtTemp(max) + '</span>' +
        '</div>';
      list.appendChild(li);
    });
  }

  /* ---------------- 最近记录 ---------------- */
  function renderRecent() {
    const saved = loadRecent();
    const list = saved.length ? saved : POPULAR;
    const wrap = $('#recent');
    wrap.innerHTML = '';
    if (!list.length) {
      wrap.hidden = true;
      return;
    }
    list.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recent-chip';
      btn.textContent = p.name;
      btn.title = [p.country, p.admin1].filter(Boolean).join(' · ');
      btn.addEventListener('click', () => choosePlace(p));
      wrap.appendChild(btn);
    });
    wrap.hidden = false;
  }

  /* ---------------- 选择地点 ---------------- */
  function choosePlace(place) {
    if (!isPlace(place)) return;
    state.place = place;
    state.suggestions = [];
    state.activeIndex = -1;
    $('#suggestions').hidden = true;
    const input = $('#searchInput');
    input.value = '';
    input.blur();
    loadWeather(place);
  }

  /* ---------------- 定位 ---------------- */
  function useMyLocation() {
    const btn = $('#geoBtn');
    if (!navigator.geolocation) {
      showError('当前浏览器不支持定位，可以直接搜索城市或输入经纬度');
      return;
    }
    btn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(async (pos) => {
      btn.classList.remove('busy');
      const latitude = pos.coords.latitude;
      const longitude = pos.coords.longitude;
      const place = {
        name: '当前位置', country: '', admin1: '',
        latitude, longitude, timezone: ''
      };
      try {
        const res = await fetch(
          `${REVERSE_URL}?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`,
          { signal: timeoutSignal(8000) }
        );
        if (res.ok) {
          const geo = await res.json();
          const name = geo.city || geo.locality || geo.principalSubdivision;
          if (name) place.name = name;
          if (geo.countryName) place.country = geo.countryName;
          if (geo.principalSubdivision) place.admin1 = geo.principalSubdivision;
        }
      } catch (_) { /* 反向地理编码失败就用「当前位置」 */ }
      choosePlace(place);
    }, (err) => {
      btn.classList.remove('busy');
      const map = { 1: '定位权限被拒绝', 2: '无法获取位置信息', 3: '定位超时' };
      showError(map[err && err.code] || '定位失败');
    }, { timeout: 12000, maximumAge: 600000, enableHighAccuracy: false });
  }

  /* ---------------- 错误提示 ---------------- */
  function showError(msg) {
    const el = $('#errorBar');
    el.textContent = msg;
    el.hidden = false;
  }

  function hideError() {
    $('#errorBar').hidden = true;
  }

  /* ---------------- 单位切换 ---------------- */
  function toggleUnit() {
    state.unit = state.unit === 'c' ? 'f' : 'c';
    try { localStorage.setItem(LS_UNIT, state.unit); } catch (_) { /* ignore */ }
    $('#unitToggle').textContent = state.unit === 'c' ? '°C' : '°F';
    if (state.data) {
      renderCurrent(state.data);
      drawChart();
      renderDaily(state.data);
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    const input = $('#searchInput');

    input.addEventListener('input', () => {
      const q = input.value.trim();
      clearTimeout(searchTimer);
      if (!q) {
        hideSuggestions();
        return;
      }
      const coord = parseCoords(q);
      if (coord) {
        state.suggestions = [coord];
        state.activeIndex = 0;
        renderSuggestions();
        return;
      }
      searchTimer = setTimeout(() => searchCities(q), 280);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!state.suggestions.length) return;
        e.preventDefault();
        const len = state.suggestions.length;
        if (e.key === 'ArrowDown') {
          state.activeIndex = (state.activeIndex + 1) % len;
        } else {
          state.activeIndex = state.activeIndex <= 0 ? len - 1 : state.activeIndex - 1;
        }
        paintActive();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const coord = parseCoords(input.value.trim());
        if (coord) {
          choosePlace(coord);
          return;
        }
        if (state.suggestions.length) {
          const p = state.suggestions[state.activeIndex >= 0 ? state.activeIndex : 0];
          if (p) choosePlace(p);
        } else if (input.value.trim()) {
          clearTimeout(searchTimer);
          searchCities(input.value.trim());
        }
      } else if (e.key === 'Escape') {
        hideSuggestions();
      }
    });

    document.addEventListener('pointerdown', (e) => {
      const target = e.target;
      if (target && typeof target.closest === 'function' && target.closest('.search-wrap')) return;
      hideSuggestions();
    });

    $('#geoBtn').addEventListener('click', useMyLocation);
    $('#unitToggle').addEventListener('click', toggleUnit);

    window.addEventListener('resize', () => {
      if (state.data) drawChart();
    });
  }

  /* ---------------- 启动 ---------------- */
  function migrateStorage() {
    try {
      if (localStorage.getItem(LS_VERSION) !== '2') {
        localStorage.removeItem(LS_RECENT);
        localStorage.removeItem(LS_LAST);
        localStorage.setItem(LS_VERSION, '2');
      }
    } catch (_) { /* ignore */ }
  }

  function init() {
    try {
      const savedUnit = localStorage.getItem(LS_UNIT);
      state.unit = savedUnit === 'f' ? 'f' : 'c';
    } catch (_) { /* ignore */ }
    $('#unitToggle').textContent = state.unit === 'c' ? '°C' : '°F';

    migrateStorage();
    renderRecent();
    bindEvents();

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        if (state.data) drawChart();
      });
      ro.observe($('#hourlyChart').parentElement);
    }

    const last = readLast();
    const initial = last || DEFAULT_PLACE;
    state.place = initial;
    loadWeather(initial);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
