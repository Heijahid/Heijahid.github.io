import {
  FLOOD_DEPTH_MM,
  GRID,
  LAND_USES,
  createStarterCity,
  greenRoofRetrofit,
  normalizeCity,
  simulateCity
} from './monsoon.mjs';

const cityMap = document.getElementById('city-map');
const brushesElement = document.getElementById('brushes');
const message = document.getElementById('message');
const rainInput = document.getElementById('rainfall');
const durationInput = document.getElementById('duration');
const drainInput = document.getElementById('drain-capacity');
const chart = document.getElementById('hydrograph');

let city = createStarterCity();
let activeBrush = { type: 'cover', value: 'roof' };
const terrainBrushes = [
  { value: 0.25, label: 'Raise ground +0.25 m', symbol: '↗' },
  { value: -0.25, label: 'Lower ground −0.25 m', symbol: '↘' }
];

function formatNumber(value, digits = 0) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
}

function formatVolume(value) {
  return `${formatNumber(value, value < 10 ? 1 : 0)} m³`;
}

function readConditions() {
  return {
    rainfallMmPerHour: Number(rainInput.value),
    durationMinutes: Number(durationInput.value),
    drainCapacityMmPerHour: Number(drainInput.value)
  };
}

function renderBrushes() {
  const landUseButtons = Object.entries(LAND_USES).map(([key, cover]) =>
    `<button class="brush" type="button" data-brush-type="cover" data-brush-value="${key}" aria-pressed="${activeBrush.type === 'cover' && activeBrush.value === key}">
      <span class="brush-symbol">${cover.symbol}</span>${cover.label}
    </button>`
  ).join('');
  const terrainButtons = terrainBrushes.map((brush) =>
    `<button class="brush terrain-brush" type="button" data-brush-type="terrain" data-brush-value="${brush.value}" aria-pressed="${activeBrush.type === 'terrain' && Number(activeBrush.value) === brush.value}">
      <span class="brush-symbol">${brush.symbol}</span>${brush.label}
    </button>`
  ).join('');
  brushesElement.innerHTML = `${landUseButtons}${terrainButtons}`;
  const activeLandUse = activeBrush.type === 'cover' ? LAND_USES[activeBrush.value].label : `Terrain ${Number(activeBrush.value) > 0 ? 'raise' : 'lower'}`;
  document.getElementById('brush-status').textContent = `Brush: ${activeLandUse}`;
}

function renderMap(depths = null) {
  cityMap.innerHTML = city.cells.map((cell, index) => {
    const cover = LAND_USES[cell.landUse];
    const depth = depths ? depths[index] : 0;
    const waterHeight = Math.min(100, depth / 120 * 100);
    const waterOpacity = depth > 0 ? Math.min(0.82, 0.25 + depth / 160) : 0;
    const row = Math.floor(index / GRID.columns) + 1;
    const column = index % GRID.columns + 1;
    const lowGround = cell.elevation <= 0.2 ? ' low-ground' : '';
    const depthLabel = depth >= 10 ? `${formatNumber(depth)} mm` : depth > 0 ? `${formatNumber(depth, 1)} mm` : '';
    const description = `Row ${row}, column ${column}: ${cover.label}, elevation ${cell.elevation.toFixed(2)} m, ${depthLabel || 'no standing water'}`;
    return `<button type="button" class="city-cell ${cover.className}${lowGround}" data-cell-index="${index}" aria-label="${description}" title="${description}">
      <span class="cell-symbol" aria-hidden="true">${cover.symbol}</span>
      <span class="water-overlay" aria-hidden="true" style="height:${waterHeight}%;opacity:${waterOpacity}"></span>
      ${depthLabel ? `<span class="cell-depth" aria-hidden="true">${formatNumber(depth)} </span>` : ''}
    </button>`;
  }).join('');
}

function renderChart(primary, comparison = null) {
  const width = 720;
  const height = 260;
  const margin = { top: 18, right: 24, bottom: 38, left: 62 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const points = primary?.hydrograph ?? [];
  if (!points.length) {
    chart.innerHTML = `<text class="chart-axis" x="${width / 2}" y="${height / 2}" text-anchor="middle">Run a storm to see water collect across the city.</text>`;
    return;
  }

  const maxMinutes = points[points.length - 1].minutes;
  const maxPonding = Math.max(
    1,
    ...points.map((point) => point.pondingM3),
    ...(comparison?.hydrograph.map((point) => point.pondingM3) ?? [])
  );
  const yMax = Math.ceil(maxPonding / 100) * 100 || 100;
  const x = (minute) => margin.left + minute / maxMinutes * plotWidth;
  const y = (volume) => margin.top + (1 - volume / yMax) * plotHeight;
  const pathFor = (series) => series.map((point, index) =>
    `${index === 0 ? 'M' : 'L'}${x(point.minutes).toFixed(1)} ${y(point.pondingM3).toFixed(1)}`
  ).join(' ');
  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const value = yMax * index / 4;
    const yPosition = y(value);
    return `<line class="chart-grid" x1="${margin.left}" y1="${yPosition}" x2="${width - margin.right}" y2="${yPosition}"/>
      <text class="chart-axis" x="${margin.left - 9}" y="${yPosition + 4}" text-anchor="end">${formatNumber(value)}</text>`;
  }).join('');
  const xLabels = [0, Math.round(maxMinutes / 2), maxMinutes].map((minute) =>
    `<text class="chart-axis" x="${x(minute)}" y="${height - 12}" text-anchor="middle">${minute} min</text>`
  ).join('');
  const primaryPath = pathFor(points);
  const areaPath = `${primaryPath} L${x(maxMinutes)} ${y(0)} L${x(0)} ${y(0)} Z`;
  const comparisonPath = comparison ? `<path class="chart-path-green" d="${pathFor(comparison.hydrograph)}"/>` : '';
  chart.innerHTML = `<path class="chart-area" d="${areaPath}"/>
    ${gridLines}${xLabels}
    <text class="chart-axis" x="14" y="${margin.top}" transform="rotate(-90 14 ${margin.top})">Standing water (m³)</text>
    <path class="chart-path" d="${primaryPath}"/>
    ${comparisonPath}`;
}

function renderMetrics(result) {
  document.getElementById('max-depth').textContent = `${formatNumber(result.peakDepthMm)} mm`;
  document.getElementById('wet-cells').textContent = `${result.floodedCells} / ${GRID.rows * GRID.columns}`;
  document.getElementById('retained-water').textContent = formatVolume(result.retainedM3);
  document.getElementById('drained-water').textContent = formatVolume(result.drainedM3);
}

function clearResults() {
  renderMap();
  ['max-depth', 'wet-cells', 'retained-water', 'drained-water'].forEach((id) => {
    document.getElementById(id).textContent = '—';
  });
  document.getElementById('comparison').hidden = true;
  document.getElementById('comparison').replaceChildren();
  renderChart(null);
}

function invalidate(messageText = '') {
  clearResults();
  message.textContent = messageText;
}

function runCurrentScenario() {
  const result = simulateCity(city, readConditions());
  renderMap(result.cellDepthsMm);
  renderMetrics(result);
  document.getElementById('comparison').hidden = true;
  document.getElementById('comparison').replaceChildren();
  renderChart(result);
  const balance = Math.abs(result.balanceErrorM3);
  message.textContent = `Storm complete · ${formatVolume(result.totalRainM3)} rain · ${formatVolume(result.infiltrationM3)} soaked into/caught by ground · mass-balance difference ${balance < 0.01 ? 'under 0.01 m³' : `${formatVolume(balance)}`}.`;
}

function renderComparison(before, after, upgradedCount) {
  const comparison = document.getElementById('comparison');
  const reduction = before.retainedM3 > 0
    ? (before.retainedM3 - after.retainedM3) / before.retainedM3 * 100
    : 0;
  const improvement = reduction >= 0
    ? `${formatNumber(reduction, 1)}% less water left on the map`
    : `${formatNumber(Math.abs(reduction), 1)}% more water left on the map`;
  comparison.innerHTML = `
    <div class="comparison-badge"><strong>Your city:</strong> ${formatVolume(before.retainedM3)} left on map</div>
    <div class="comparison-badge"><strong>Green-roof idea:</strong> ${formatVolume(after.retainedM3)} left on map</div>
    <div class="comparison-badge ${reduction < 0 ? 'warning' : ''}"><strong>${improvement}</strong> · ${upgradedCount} rooftops changed</div>`;
  comparison.hidden = false;
}

brushesElement.addEventListener('click', (event) => {
  const button = event.target.closest('[data-brush-type]');
  if (!button) return;
  activeBrush = {
    type: button.dataset.brushType,
    value: button.dataset.brushType === 'terrain' ? Number(button.dataset.brushValue) : button.dataset.brushValue
  };
  renderBrushes();
});

cityMap.addEventListener('click', (event) => {
  const cellButton = event.target.closest('[data-cell-index]');
  if (!cellButton) return;
  const index = Number(cellButton.dataset.cellIndex);
  if (!city.cells[index]) return;

  if (activeBrush.type === 'cover') {
    city.cells[index].landUse = activeBrush.value;
  } else {
    city.cells[index].elevation = Math.max(-5, Math.min(20, city.cells[index].elevation + Number(activeBrush.value)));
    city.cells[index].elevation = Math.round(city.cells[index].elevation * 100) / 100;
  }
  invalidate();
  renderMap();
});

document.getElementById('run-button').addEventListener('click', () => {
  try {
    runCurrentScenario();
  } catch (error) {
    message.textContent = error.message;
  }
});

document.getElementById('compare-button').addEventListener('click', () => {
  try {
    const conditions = readConditions();
    const before = simulateCity(city, conditions);
    const retrofit = greenRoofRetrofit(city);
    const after = simulateCity(retrofit.city, conditions);
    renderMap(before.cellDepthsMm);
    renderMetrics(before);
    renderComparison(before, after, retrofit.upgradedCount);
    renderChart(before, after);
    message.textContent = `Compared the same storm across both layouts. The second line is a hypothetical green-roof retrofit, not a construction recommendation.`;
  } catch (error) {
    message.textContent = error.message;
  }
});

document.getElementById('reset-button').addEventListener('click', () => {
  city = createStarterCity();
  invalidate('Starter city restored.');
  renderMap();
});

document.getElementById('export-button').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(city, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'monsoon-city-layout.json';
  anchor.click();
  URL.revokeObjectURL(url);
});

const importFile = document.getElementById('import-file');
document.getElementById('import-button').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const [file] = importFile.files;
  if (!file) return;
  try {
    if (file.size > 100_000) throw new Error('Layout files must be smaller than 100 KB.');
    city = normalizeCity(JSON.parse(await file.text()));
    invalidate('Layout imported.');
    renderMap();
  } catch (error) {
    message.textContent = `Could not import layout: ${error.message}`;
  } finally {
    importFile.value = '';
  }
});

for (const [input, output, suffix] of [
  [rainInput, 'rain-output', ' mm/h'],
  [durationInput, 'duration-output', ' min'],
  [drainInput, 'drain-output', ' mm/h']
]) {
  input.addEventListener('input', () => {
    document.getElementById(output).textContent = `${input.value}${suffix}`;
    invalidate();
  });
}

renderBrushes();
renderMap();
renderChart(null);
