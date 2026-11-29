'use strict';

const data = JSON.parse(document.getElementById('dashboard-data').textContent);
const byId = (name) => document.getElementById(name);
const byDate = new Map(data.days.map((day) => [day.date, day]));
const monthNames = Array.from({ length: 12 }, (_, i) => new Date(2025, i)
  .toLocaleDateString('en-US', { month: 'long' }));
const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const plusCount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, signDisplay: 'exceptZero' });
const scaleCount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const format = (value) => count.format(value);
const signed = (value) => plusCount.format(value).replace('-', '−');
const percent = (value) => (value > 0 ? '+' : '') + value.toFixed(1).replace('-', '−') + '%';
const dateLabel = (key) => dateFormatter.format(new Date(key + 'T00:00:00Z'));
const monthOf = (key) => Number(key.slice(5, 7));
const refs = { time: 'Time only', weather: 'Time + weather' };
const state = { view: 'review', month: 3, reference: 'weather', date: '', pair: '' };
const colors = { observed: '#17577c', time: '#704c90', weather: '#985c12', prior: '#826b91',
  positive: '#288b7b', negative: '#b96650', grid: '#e4e9f0', text: '#4c5c64' };
const hits = new Map();
const calendarCells = new Map();
const calendarMonths = [];
const views = ['overview', 'weather', 'review'];

function el(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function action(content, label, handler) {
  const button = el('button', content, 'link-button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', handler);
  return button;
}

function link(content, href) {
  const result = el('a', content);
  result.href = href;
  return result;
}

function cell(content, kind = 'td', classes = '') {
  return el(kind, content, classes);
}

function text(id, value) {
  byId(id).textContent = value;
}

function selectedRow(row, selected) {
  row.toggleAttribute('data-selected', selected);
}

function populateMonthControls() {
  for (const [i, label] of monthNames.entries()) {
    for (const id of ['month', 'pairMonth']) byId(id).add(new Option(label, i + 1));
  }
}

function rowsForMonth(month = state.month) {
  return data.days.filter((day) => monthOf(day.date) === month);
}

function gap(day) {
  return day[state.reference + '_gap'];
}

function byGap(a, b) {
  return Math.abs(gap(b)) - Math.abs(gap(a)) || a.date.localeCompare(b.date);
}

function sendSelection(key) {
  text('selection-announcement', 'Selected ' + dateLabel(key));
}

function selectDate(key) {
  if (!byDate.has(key)) return;
  state.date = key;
  state.month = monthOf(key);
  setView('review');
  sendSelection(key);
}

function selectMonth(month) {
  state.month = month;
  state.date = [...rowsForMonth(month)].sort(byGap)[0].date;
  renderActive();
  storeLocation();
}

function setView(view) {
  document.querySelectorAll('.chart-tooltip').forEach((tip) => { tip.hidden = true; });
  state.view = view;
  for (const key of views) byId(key).hidden = key !== view;
  for (const anchor of byId('tabs').querySelectorAll('[data-view]')) {
    if (anchor.dataset.view === view) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  renderActive();
  storeLocation();
}

function storeLocation() {
  const params = new URLSearchParams({ month: state.month, reference: state.reference, date: state.date });
  history.replaceState(null, '', '#' + state.view + '?' + params);
}

function readLocation() {
  const [view, query] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const month = Number(params.get('month'));
  const reference = params.get('reference');
  if (month >= 1 && month <= 12 && Number.isInteger(month)) state.month = month;
  if (Object.hasOwn(refs, reference)) state.reference = reference;
  const selected = params.get('date');
  if (byDate.has(selected) && (!params.has('month') || monthOf(selected) === state.month)) {
    state.date = selected;
    state.month = monthOf(selected);
  }
  if (!byDate.has(state.date) || monthOf(state.date) !== state.month) {
    state.date = [...rowsForMonth()].sort(byGap)[0].date;
  }
  if (views.includes(view)) state.view = view;
}

function renderActive() {
  if (state.view === 'review') renderReview();
  if (state.view === 'overview') renderOverview();
  if (state.view === 'weather') renderPairs();
}

function buildCalendar() {
  const group = byId('yearCalendar');
  for (const [i, name] of monthNames.entries()) {
    const section = el('section', undefined, 'month-calendar');
    const heading = el('h4', name);
    const days = el('div', undefined, 'calendar-days');
    for (const label of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) {
      const labelEl = el('span', label, 'weekday-label');
      labelEl.setAttribute('aria-hidden', 'true');
      days.append(labelEl);
    }
    const weekday = new Date(Date.UTC(2025, i, 1)).getUTCDay();
    for (let slot = 0; slot < (weekday + 6) % 7; slot++) days.append(el('span'));
    for (const day of rowsForMonth(i + 1)) {
      const button = el('button', Number(day.date.slice(8)), 'day');
      button.type = 'button';
      button.dataset.date = day.date;
      button.addEventListener('click', () => selectDate(day.date));
      button.addEventListener('keydown', (event) => {
        const movement = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        if (!Object.hasOwn(movement, event.key)) return;
        event.preventDefault();
        const next = new Date(day.date + 'T00:00:00Z');
        next.setUTCDate(next.getUTCDate() + movement[event.key]);
        const key = next.toISOString().slice(0, 10);
        if (calendarCells.has(key)) {
          selectDate(key);
          calendarCells.get(key).focus();
        }
      });
      calendarCells.set(day.date, button);
      days.append(button);
    }
    section.append(heading, days);
    calendarMonths.push(section);
    group.append(section);
  }
  const scale = byId('calendar-scale');
  for (const value of [-data.scale, -data.scale / 2, 0, data.scale / 2, data.scale]) {
    const sample = el('span', undefined, 'scale-sample');
    const swatch = el('i');
    swatch.style.background = intensity(value);
    sample.append(swatch, el('span', value ? scaleCount.format(value / 1000).replace('-', '−') + 'k' : '0'));
    sample.title = signed(value) + ' rides';
    scale.append(sample);
  }
}

function intensity(value) {
  const center = [243, 245, 248];
  const end = value >= 0 ? [60, 159, 143] : [205, 123, 102];
  const fraction = Math.min(1, Math.abs(value) / data.scale);
  const ease = Math.sqrt(fraction);
  return 'rgb(' + center.map((channel, i) => Math.round(channel + ease * (end[i] - channel))).join(',') + ')';
}

function signedGapCell(value) {
  const content = cell(undefined, 'td', 'num ' + (value >= 0 ? 'positive' : 'negative'));
  const inner = el('span', undefined, 'gap-cell');
  const meter = el('span', undefined, 'gap-meter');
  meter.setAttribute('aria-hidden', 'true');
  const marker = el('i');
  const length = Math.min(1, Math.abs(value) / data.scale) * 50;
  marker.style.setProperty('--start', (value < 0 ? 50 - length : 50) + '%');
  marker.style.setProperty('--length', length + '%');
  marker.style.setProperty('--bar', value < 0 ? colors.negative : colors.positive);
  meter.append(marker);
  inner.append(meter, el('span', signed(value)));
  content.append(inner);
  return content;
}

function updateCalendar() {
  calendarMonths.forEach((section, i) => section.toggleAttribute('data-current', i + 1 === state.month));
  for (const day of data.days) {
    const button = calendarCells.get(day.date);
    const value = gap(day);
    const label = dateLabel(day.date) + ', ' + signed(value) + ' rides versus ' + refs[state.reference];
    button.style.backgroundColor = intensity(value);
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(day.date === state.date));
    button.tabIndex = day.date === state.date ? 0 : -1;
    button.title = label;
  }
}

function renderReview() {
  const days = rowsForMonth();
  const summary = data.months[state.month - 1];
  const month = monthNames[state.month - 1];
  byId('month').value = state.month;
  byId('reference').value = state.reference;
  const dateSelect = byId('date');
  if (dateSelect.dataset.month !== String(state.month)) {
    dateSelect.replaceChildren(...days.map((day) => new Option(dateLabel(day.date), day.date)));
    dateSelect.dataset.month = String(state.month);
  }
  dateSelect.value = state.date;
  text('monthMeanLabel', 'Mean daily rides · ' + month + ' 2025');
  text('monthMean', format(summary.y2025));
  text('monthChange', percent(summary.change));
  text('monthBelow', days.filter((day) => gap(day) < 0).length + ' of ' + days.length);
  text('chartMonth', month + ' 2025');
  text('rankReference', refs[state.reference]);
  text('calendar-reference', refs[state.reference] + ' · observed minus reference');

  const table = byId('rankedDates');
  const focused = table.contains(document.activeElement) ? document.activeElement.dataset.date : '';
  const ranked = [...days].sort(byGap).slice(0, 5);
  table.replaceChildren(...ranked.map((day) => {
    const row = el('tr');
    const button = action(dateLabel(day.date), 'Review ' + dateLabel(day.date), () => selectDate(day.date));
    button.dataset.date = day.date;
    const first = cell(undefined, 'th');
    first.scope = 'row';
    first.append(button);
    row.append(first, cell(format(day.observed), 'td', 'num'), signedGapCell(gap(day)));
    selectedRow(row, day.date === state.date);
    return row;
  }));
  if (focused) table.querySelector('[data-date="' + focused + '"]')?.focus({ preventScroll: true });
  updateCalendar();
  renderDetail(byDate.get(state.date));
  drawDaily();
}

function renderDetail(day) {
  text('detail-heading', dateLabel(day.date));
  text('holiday', day.holiday);
  byId('holiday').hidden = !day.holiday;
  const metrics = [
    ['Recorded rides', day.observed, null],
    ['Time only', day.time_reference, day.time_gap],
    ['Time + weather', day.weather_reference, day.weather_gap],
  ];
  byId('dayMetrics').replaceChildren(...metrics.map(([label, value, diff]) => {
    const row = el('div');
    const gapNode = el('dd', diff === null ? '' : signed(diff), 'gap ' + (diff >= 0 ? 'positive' : 'negative'));
    if (diff !== null) gapNode.setAttribute('aria-label', 'Signed gap ' + signed(diff) + ' rides');
    row.append(el('dt', label), el('dd', format(value), 'num'), gapNode);
    return row;
  }));
  const change = day.absolute_gap_reduction;
  text('changeNote', Math.abs(change) < .5
    ? 'Both references are about the same distance from the observed count.'
    : 'Adding weather ' + (change > 0 ? 'narrows' : 'widens') + ' the absolute gap by ' + format(Math.abs(change)) + ' rides.');
  const status = byId('status');
  status.closest('.finding').dataset.status = day.status;
  status.textContent = day.label;
  text('finding', day.finding || 'This date was outside the investigation shortlist. Both reference comparisons are available.');
  const list = el('ul', undefined, 'source-links');
  for (const source of day.sources) {
    const item = el('li');
    item.append(link(source.publisher + ' · ' + source.title, source.source_url));
    list.append(item);
  }
  const sources = el('details', undefined, 'finding-sources');
  sources.append(el('summary', 'Source links (' + list.childElementCount + ')'), list);
  byId('sourceList').replaceChildren(...(list.childElementCount ? [sources] : []));
  const card = byId('fullCard');
  card.hidden = !day.reviewed;
  if (day.reviewed) card.href = 'investigations/cards/' + day.date + '.html';
  else card.removeAttribute('href');
}

function exportDay(type) {
  const day = byDate.get(state.date);
  const record = {
    ...day,
    model_family: data.model.selected_family,
    training_year: data.model.train_and_refit_year,
    ranking_reference: state.reference,
    card_path: day.reviewed ? 'investigations/cards/' + day.date + '.html' : null,
  };
  const csvCell = (value) => {
    const raw = value === null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return '"' + raw.replaceAll('"', '""') + '"';
  };
  const contents = type === 'json'
    ? JSON.stringify(record, null, 2) + '\n'
    : Object.keys(record).map(csvCell).join(',') + '\r\n' + Object.values(record).map(csvCell).join(',') + '\r\n';
  const file = new Blob([contents], { type: type === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const anchor = el('a');
  anchor.href = url;
  anchor.download = 'capital-bikeshare-' + day.date + '.' + type;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  text('export-status', 'Downloaded ' + anchor.download);
}

function renderOverview() {
  text('totalRides', format(data.manifest.recorded_ride_starts));
  text('totalDays', format(data.manifest.rows));
  const largest = data.months.reduce((best, row) => row.difference > best.difference ? row : best);
  text('largestMonth', monthNames[largest.month - 1] + ' · ' + signed(largest.difference));
  const selected = data.months[state.month - 1];
  text('overviewFocus', monthNames[state.month - 1] + ' · ' + format(selected.y2024) + ' in 2024 and '
    + format(selected.y2025) + ' in 2025 (' + percent(selected.change) + ').');
  const table = byId('monthlyTable');
  const focused = table.contains(document.activeElement) ? document.activeElement.dataset.month : '';
  table.replaceChildren(...data.months.map((row) => {
    const tr = el('tr');
    const button = action(monthNames[row.month - 1], 'Select ' + monthNames[row.month - 1], () => selectMonth(row.month));
    button.dataset.month = row.month;
    const header = cell(undefined, 'th');
    header.scope = 'row';
    header.append(button);
    tr.append(header, ...[format(row.y2024), format(row.y2025), signed(row.difference), percent(row.change)]
      .map((value) => cell(value, 'td', 'num')));
    selectedRow(tr, row.month === state.month);
    return tr;
  }));
  if (focused) table.querySelector('[data-month="' + focused + '"]')?.focus({ preventScroll: true });
  const weekdays = data.weekday.filter((row) => row.year === Number(byId('weekdayYear').value));
  byId('weekdayTable').replaceChildren(...weekdays.map((row) => {
    const tr = el('tr');
    const header = cell(row.day_name, 'th');
    header.scope = 'row';
    tr.append(header, ...[row.member, row.casual, row.days].map((value) => cell(format(value), 'td', 'num')));
    return tr;
  }));
  drawMonthly();
  drawWeekday(weekdays);
}

function matchedRows() {
  const month = byId('pairMonth').value;
  const type = byId('pairType').value;
  const allowed = (row) => type === 'all'
    || (type === 'holiday' ? row.is_us_federal_holiday === 'True'
      : row.is_us_federal_holiday === 'False' && row.is_weekend === (type === 'weekend' ? 'True' : 'False'));
  return data.pairs.filter((row) => (month === 'all' || row.month === Number(month)) && allowed(row));
}

function renderPairs() {
  const pairs = matchedRows();
  if (!pairs.some((row) => row.date_2025 === state.pair)) state.pair = pairs[0]?.date_2025 || '';
  const mean = (year) => pairs.reduce((sum, row) => sum + row['rides_' + year], 0) / pairs.length;
  const first = mean(2024);
  const second = mean(2025);
  text('pairCount', format(pairs.length));
  text('pairMeans', pairs.length ? format(first) + ' / ' + format(second) : '—');
  text('pairChange', pairs.length ? percent((second / first - 1) * 100) : '—');
  byId('pairEmpty').hidden = pairs.length > 0;
  byId('pairsScroll').hidden = pairs.length === 0;
  const order = [...pairs].sort((a, b) => {
    const dateSort = a.date_2025.localeCompare(b.date_2025);
    return byId('pairSort').value === 'date' ? dateSort
      : Math.abs(b.ride_difference) - Math.abs(a.ride_difference) || dateSort;
  });
  const table = byId('pairTable');
  const focused = table.contains(document.activeElement) ? document.activeElement.dataset.pair : '';
  table.replaceChildren(...order.map((pair) => {
    const row = el('tr');
    const button = action(dateLabel(pair.date_2025), 'Inspect pair ending ' + dateLabel(pair.date_2025), () => selectPair(pair.date_2025));
    button.dataset.pair = pair.date_2025;
    const current = cell();
    current.append(button);
    row.append(cell(dateLabel(pair.date_2024)), current, cell(format(pair.rides_2024), 'td', 'num'),
      cell(format(pair.rides_2025), 'td', 'num'), cell(signed(pair.ride_difference), 'td', 'num'));
    selectedRow(row, pair.date_2025 === state.pair);
    return row;
  }));
  if (focused) table.querySelector('[data-pair="' + focused + '"]')?.focus({ preventScroll: true });
  const pair = pairs.find((row) => row.date_2025 === state.pair);
  renderPairDetail(pair);
  drawPairs(pairs);
}

function selectPair(key) {
  state.pair = key;
  renderPairs();
}

function renderPairDetail(pair) {
  const detail = byId('pairDetail');
  if (!pair) {
    detail.replaceChildren(el('p', 'No matched pairs for these filters.'));
    return;
  }
  const dl = el('dl', undefined, 'pair-stats');
  for (const [label, value] of [
    [dateLabel(pair.date_2024), format(pair.rides_2024) + ' rides'],
    [dateLabel(pair.date_2025), format(pair.rides_2025) + ' rides'],
    ['Ride difference', signed(pair.ride_difference) + ' rides'],
    ['Absolute weather differences', pair.temperature_gap_c.toFixed(2) + ' °C · '
      + pair.humidity_gap_pp.toFixed(2) + ' pp · ' + pair.wind_gap_ms.toFixed(2) + ' m/s'],
  ]) {
    dl.append(el('dt', label), el('dd', value));
  }
  const open = el('button', 'Review ' + dateLabel(pair.date_2025));
  open.type = 'button';
  open.addEventListener('click', () => {
    selectDate(pair.date_2025);
    byId('date').focus();
  });
  detail.replaceChildren(dl, open);
}

function canvas(id, padding = {}) {
  const node = byId(id);
  const { width, height } = node.getBoundingClientRect();
  if (!width || !height) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  node.width = Math.round(width * ratio);
  node.height = Math.round(height * ratio);
  const ctx = node.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = colors.text;
  const bounds = { left: 51, right: width - 16, top: 20, bottom: height - 31, ...padding };
  return { node, ctx, ...bounds };
}

function stroke(ctx, x1, y1, x2, y2, color, width = 1, dash = []) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function axes(chart, max) {
  const { ctx, left, right, top, bottom } = chart;
  const y = (value) => bottom - (bottom - top) * value / max;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let fraction = 0; fraction <= 4; fraction++) {
    const value = max * fraction / 4;
    stroke(ctx, left, y(value), right, y(value), colors.grid);
    ctx.fillText(value ? format(value / 1000) + 'k' : '0', left - 9, y(value));
  }
  return y;
}

function labelX(chart, label, x) {
  chart.ctx.textAlign = 'center';
  chart.ctx.textBaseline = 'top';
  chart.ctx.fillText(label, x, chart.bottom + 8);
}

function line(chart, rows, key, x, y, color, dash, width) {
  const ctx = chart.ctx;
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  rows.forEach((row, i) => {
    if (i) ctx.lineTo(x(i), y(row[key]));
    else ctx.moveTo(x(i), y(row[key]));
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

function dot(ctx, x, y, radius, fill, outline) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = colors.text;
}

function drawDaily() {
  const chart = canvas('dailyChart');
  if (!chart) return;
  const rows = rowsForMonth();
  const x = (i) => chart.left + (chart.right - chart.left) * i / (rows.length - 1);
  const max = Math.ceil(Math.max(...rows.map((day) => Math.max(day.observed, day.time_reference, day.weather_reference))) / 8000) * 8000;
  const selected = rows.findIndex((day) => day.date === state.date);
  const half = (chart.right - chart.left) / (rows.length - 1) / 2;
  const left = Math.max(chart.left, x(selected) - half);
  const right = Math.min(chart.right, x(selected) + half);
  chart.ctx.fillStyle = '#f0eaf7';
  chart.ctx.fillRect(left, chart.top, right - left, chart.bottom - chart.top);
  chart.ctx.fillStyle = colors.text;
  const y = axes(chart, max);
  rows.forEach((row, i) => {
    if (i === 0 || (i + 1) % 5 === 0 || i === rows.length - 1 && (i % 5) >= 2) labelX(chart, i + 1, x(i));
  });
  stroke(chart.ctx, x(selected), chart.top, x(selected), chart.bottom, '#9382aa', 1, [3, 3]);
  line(chart, rows, 'time_reference', x, y, colors.time, [7, 4], 2);
  line(chart, rows, 'weather_reference', x, y, colors.weather, [2, 4], 2.3);
  line(chart, rows, 'observed', x, y, colors.observed, [], 2.8);
  const day = rows[selected];
  dot(chart.ctx, x(selected), y(day.time_reference), 4.4, colors.time, '#fff');
  dot(chart.ctx, x(selected), y(day.weather_reference), 4.4, colors.weather, '#fff');
  dot(chart.ctx, x(selected), y(day.observed), 5.5, colors.observed, '#fff');
  hits.set('dailyChart', { chart, points: rows.map((row, i) => ({ x: x(i), key: row.date, row })),
    select: selectDate, tooltip: 'dailyTooltip', describe: (row) => ({
      title: dateLabel(row.date),
      metrics: [['Recorded rides', row.observed], ['Time only', row.time_reference], ['Time + weather', row.weather_reference]],
    }) });
}

function drawMonthly() {
  const chart = canvas('monthlyChart');
  if (!chart) return;
  const rows = data.months;
  const spacing = (chart.right - chart.left) / rows.length;
  const x = (i) => chart.left + (i + .5) * spacing;
  chart.ctx.fillStyle = '#eaf3fb';
  chart.ctx.fillRect(x(state.month - 1) - spacing / 2, chart.top, spacing, chart.bottom - chart.top);
  chart.ctx.fillStyle = colors.text;
  const y = axes(chart, 24000);
  rows.forEach((row, i) => {
    if (spacing >= 31 || i % 2 === 0) labelX(chart, monthNames[i].slice(0, 3), x(i));
  });
  line(chart, rows, 'y2024', x, y, colors.prior, [5, 4], 2);
  line(chart, rows, 'y2025', x, y, colors.observed, [], 2.8);
  rows.forEach((row, i) => dot(chart.ctx, x(i), y(row.y2025), row.month === state.month ? 5 : 3, colors.observed,
    row.month === state.month ? '#fff' : ''));
  hits.set('monthlyChart', { chart, points: rows.map((row, i) => ({ x: x(i), key: row.month, row })),
    select: selectMonth, tooltip: 'monthlyTooltip', describe: (row) => ({
      title: monthNames[row.month - 1] + ' · mean daily rides',
      metrics: [['2024', row.y2024], ['2025', row.y2025], ['Year-over-year change', percent(row.change)]],
    }) });
}

function drawWeekday(rows) {
  const chart = canvas('weekdayChart');
  if (!chart) return;
  const max = Math.ceil(Math.max(...rows.map((row) => Math.max(row.member, row.casual))) / 4000) * 4000;
  const y = axes(chart, max);
  const spacing = (chart.right - chart.left) / rows.length;
  const width = Math.min(27, spacing / 3);
  for (const [i, row] of rows.entries()) {
    const x = chart.left + spacing * (i + .5);
    labelX(chart, row.day_name.slice(0, 3), x);
    chart.ctx.fillStyle = colors.observed;
    chart.ctx.fillRect(x - width - 2, y(row.member), width, chart.bottom - y(row.member));
    chart.ctx.fillStyle = '#b86f43';
    chart.ctx.fillRect(x + 2, y(row.casual), width, chart.bottom - y(row.casual));
    chart.ctx.fillStyle = colors.text;
  }
}

function drawPairs(pairs) {
  const chart = canvas('pairChart', { top: 17, bottom: byId('pairChart').clientHeight - 51 });
  if (!chart) return;
  const max = Math.ceil(Math.max(...data.pairs.map((pair) => Math.max(pair.rides_2024, pair.rides_2025))) / 8000) * 8000;
  const y = axes(chart, max);
  const x = (value) => chart.left + (chart.right - chart.left) * value / max;
  for (let i = 0; i <= 4; i++) {
    const value = max * i / 4;
    labelX(chart, value ? format(value / 1000) + 'k' : '0', x(value));
  }
  stroke(chart.ctx, x(0), y(0), x(max), y(max), '#7b8d97', 1.25, [5, 4]);
  const points = pairs.map((pair) => ({ x: x(pair.rides_2024), y: y(pair.rides_2025), key: pair.date_2025, row: pair }));
  points.forEach((point) => dot(chart.ctx, point.x, point.y, 3.4, 'rgba(15, 111, 98, 0.49)'));
  const selected = points.find((point) => point.key === state.pair);
  if (selected) dot(chart.ctx, selected.x, selected.y, 6.3, colors.time, '#fff');
  chart.ctx.textAlign = 'center';
  chart.ctx.fillText('Recorded rides in 2024', (chart.left + chart.right) / 2, chart.bottom + 29);
  chart.ctx.textAlign = 'left';
  chart.ctx.fillText('2025 rides', chart.left + 3, chart.top + 2);
  hits.set('pairChart', { chart, points, select: selectPair, tooltip: 'pairTooltip', describe: (row) => ({
    title: 'Matched dates',
    metrics: [[dateLabel(row.date_2024), row.rides_2024], [dateLabel(row.date_2025), row.rides_2025],
      ['Ride difference', signed(row.ride_difference)]],
  }) });
}

function plotPosition(event) {
  const config = hits.get(event.currentTarget.id);
  if (!config) return null;
  const rect = event.currentTarget.getBoundingClientRect();
  return { config, rect, x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function pointAt(config, x, y) {
  const bounds = config.chart;
  if (!config.points.length || x < bounds.left - 7 || x > bounds.right + 7 || y < bounds.top - 7 || y > bounds.bottom + 23) return null;
  const distance = (point) => point.y === undefined ? Math.abs(point.x - x) : Math.hypot(point.x - x, point.y - y);
  const nearest = config.points.reduce((a, b) => distance(a) <= distance(b) ? a : b);
  return nearest.y === undefined || distance(nearest) < 16 ? nearest : null;
}

function clickChart(event) {
  const plot = plotPosition(event);
  if (!plot) return;
  const nearest = pointAt(plot.config, plot.x, plot.y);
  if (nearest) plot.config.select(nearest.key);
}

function inspectChart(event) {
  const plot = plotPosition(event);
  if (!plot) return;
  const { config, rect, x, y } = plot;
  const tooltip = byId(config.tooltip);
  const nearest = pointAt(config, x, y);
  tooltip.hidden = !nearest;
  if (!nearest) return;
  if (tooltip.dataset.key !== String(nearest.key)) {
    const { title, metrics } = config.describe(nearest.row);
    const lines = metrics.map(([label, value]) => {
      const row = el('p');
      row.append(el('span', label), el('span', typeof value === 'number' ? format(value) : value));
      return row;
    });
    tooltip.replaceChildren(el('strong', title), ...lines);
    tooltip.dataset.key = nearest.key;
  }
  const offset = x + tooltip.offsetWidth + 20 <= rect.width ? x + 14 : x - tooltip.offsetWidth - 14;
  tooltip.style.left = Math.max(4, offset) + 'px';
  tooltip.style.top = Math.max(4, Math.min(rect.height - tooltip.offsetHeight - 4, y - tooltip.offsetHeight / 2)) + 'px';
}

populateMonthControls();
buildCalendar();
readLocation();
setView(state.view);
for (const anchor of byId('tabs').querySelectorAll('[data-view]')) {
  anchor.addEventListener('click', (event) => {
    event.preventDefault();
    setView(anchor.dataset.view);
  });
}
window.addEventListener('hashchange', () => {
  if (views.includes(location.hash.slice(1).split('?')[0])) {
    readLocation();
    setView(state.view);
  }
});
byId('month').addEventListener('change', (event) => selectMonth(Number(event.target.value)));
byId('reference').addEventListener('change', (event) => {
  state.reference = event.target.value;
  renderReview();
  storeLocation();
});
byId('date').addEventListener('change', (event) => selectDate(event.target.value));
byId('weekdayYear').addEventListener('change', renderOverview);
byId('reviewMonth').addEventListener('click', () => {
  setView('review');
  byId('month').focus();
});
for (const id of ['pairMonth', 'pairType', 'pairSort']) byId(id).addEventListener('change', renderPairs);
byId('export-json').addEventListener('click', () => exportDay('json'));
byId('export-csv').addEventListener('click', () => exportDay('csv'));
for (const id of ['dailyChart', 'monthlyChart', 'pairChart']) {
  const chart = byId(id);
  chart.addEventListener('click', clickChart);
  chart.addEventListener('pointermove', inspectChart);
  chart.addEventListener('pointerleave', () => {
    const config = hits.get(id);
    if (config) byId(config.tooltip).hidden = true;
  });
}
const resize = new ResizeObserver(() => {
  if (state.view === 'review') drawDaily();
  if (state.view === 'overview') {
    drawMonthly();
    drawWeekday(data.weekday.filter((row) => row.year === Number(byId('weekdayYear').value)));
  }
  if (state.view === 'weather') drawPairs(matchedRows());
});
for (const parent of document.querySelectorAll('.chart')) resize.observe(parent);
