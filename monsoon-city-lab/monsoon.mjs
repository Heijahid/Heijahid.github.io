export const GRID = { columns: 12, rows: 10, cellSize: 40 };
export const FLOOD_DEPTH_MM = 50;

export const LAND_USES = {
  roof: { label: 'Rooftops', symbol: '⌂', runoff: 0.95, infiltration: 0, className: 'roof' },
  road: { label: 'Roads', symbol: '━', runoff: 0.88, infiltration: 0.4, className: 'road' },
  park: { label: 'Parks', symbol: '♣', runoff: 0.25, infiltration: 12, className: 'park' },
  wetland: { label: 'Wetland', symbol: '≈', runoff: 0.08, infiltration: 24, className: 'wetland' },
  greenRoof: { label: 'Green roof', symbol: '▧', runoff: 0.45, infiltration: 8, className: 'green-roof' },
  drain: { label: 'Drain', symbol: '⊕', runoff: 0.9, infiltration: 0, className: 'drain' },
  canal: { label: 'Canal outlet', symbol: '⇢', runoff: 1, infiltration: 0, className: 'canal' }
};

const indexOf = (row, column) => row * GRID.columns + column;

export function createStarterCity() {
  const cells = [];
  for (let row = 0; row < GRID.rows; row += 1) {
    for (let column = 0; column < GRID.columns; column += 1) {
      let landUse = row % 3 === 0 || column % 4 === 0 ? 'road' : 'roof';
      if (row >= 3 && row <= 5 && column >= 5 && column <= 6) landUse = 'park';
      if (row === 7 && (column === 2 || column === 9)) landUse = 'drain';
      if (row === 9 && column >= 2 && column <= 9) landUse = 'canal';

      const basinDistance = Math.abs(row - 7) + Math.abs(column - 5.5);
      const elevation = row === 9 && column >= 2 && column <= 9
        ? 0.02
        : Math.round((0.08 + basinDistance * 0.055) * 100) / 100;
      cells.push({ landUse, elevation });
    }
  }
  cells[indexOf(4, 5)].landUse = 'wetland';
  return { version: 1, cells };
}

export function normalizeCity(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.cells) || value.cells.length !== GRID.rows * GRID.columns) {
    throw new Error('This file is not a supported Monsoon City Lab layout.');
  }
  const cells = value.cells.map((cell, index) => {
    if (!cell || !Object.hasOwn(LAND_USES, cell.landUse)) {
      throw new Error(`Cell ${index + 1} has an unknown land cover.`);
    }
    const elevation = Number(cell.elevation);
    if (!Number.isFinite(elevation) || elevation < -5 || elevation > 20) {
      throw new Error(`Cell ${index + 1} elevation must be between -5 m and 20 m.`);
    }
    return { landUse: cell.landUse, elevation };
  });
  return { version: 1, cells };
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export function simulateCity(city, { rainfallMmPerHour, durationMinutes, drainCapacityMmPerHour }) {
  city = normalizeCity(city);
  for (const [label, value, minimum, maximum] of [
    ['Rainfall', rainfallMmPerHour, 1, 200],
    ['Storm duration', durationMinutes, 5, 180],
    ['Drain capacity', drainCapacityMmPerHour, 0, 500]
  ]) {
    if (!Number.isFinite(Number(value)) || Number(value) < minimum || Number(value) > maximum) {
      throw new Error(`${label} must be between ${minimum} and ${maximum}.`);
    }
  }

  const rainfall = Number(rainfallMmPerHour);
  const duration = Number(durationMinutes);
  const drainCapacity = Number(drainCapacityMmPerHour);
  const timeStepMinutes = 5;
  const timeStepHours = timeStepMinutes / 60;
  const cellArea = GRID.cellSize ** 2;
  const water = Array(city.cells.length).fill(0);
  const elevation = city.cells.map((cell) => Number(cell.elevation));
  const rainInputMm = Array(city.cells.length).fill(0);
  const infiltrationMm = Array(city.cells.length).fill(0);
  let drainedMm = 0;
  let peakDepthMm = 0;
  let peakPondingM3 = 0;
  const hydrograph = [];
  const steps = Math.ceil(duration / timeStepMinutes);

  for (let step = 1; step <= steps; step += 1) {
    const actualStepMinutes = Math.min(timeStepMinutes, duration - (step - 1) * timeStepMinutes);
    const stepHours = actualStepMinutes / 60;
    const rainDepth = rainfall * stepHours;

    city.cells.forEach((cell, index) => {
      const cover = LAND_USES[cell.landUse];
      if (!cover) throw new Error(`Cell ${index + 1} has an unknown land cover.`);
      rainInputMm[index] += rainDepth;
      const directInfiltration = rainDepth * (1 - cover.runoff);
      infiltrationMm[index] += directInfiltration;
      water[index] += rainDepth - directInfiltration;

      const soilLoss = Math.min(water[index], cover.infiltration * stepHours);
      water[index] -= soilLoss;
      infiltrationMm[index] += soilLoss;
    });

    const changes = Array(water.length).fill(0);
    const transfer = (from, to) => {
      const headDifferenceMm = (elevation[from] + water[from] / 1000 - elevation[to] - water[to] / 1000) * 1000;
      if (headDifferenceMm <= 0 || water[from] <= 0) return;
      const depth = Math.min(water[from] * 0.18, headDifferenceMm * 0.1);
      changes[from] -= depth;
      changes[to] += depth;
    };

    for (let row = 0; row < GRID.rows; row += 1) {
      for (let column = 0; column < GRID.columns; column += 1) {
        const index = indexOf(row, column);
        if (column + 1 < GRID.columns) {
          const right = indexOf(row, column + 1);
          if (elevation[index] + water[index] / 1000 >= elevation[right] + water[right] / 1000) {
            transfer(index, right);
          } else {
            transfer(right, index);
          }
        }
        if (row + 1 < GRID.rows) {
          const below = indexOf(row + 1, column);
          if (elevation[index] + water[index] / 1000 >= elevation[below] + water[below] / 1000) {
            transfer(index, below);
          } else {
            transfer(below, index);
          }
        }
      }
    }

    water.forEach((depth, index) => {
      water[index] = Math.max(0, depth + changes[index]);
      const landUse = city.cells[index].landUse;
      if (landUse === 'drain') {
        const captured = Math.min(water[index], drainCapacity * stepHours);
        water[index] -= captured;
        drainedMm += captured;
      } else if (landUse === 'canal') {
        const captured = Math.min(water[index], 2500 * stepHours);
        water[index] -= captured;
        drainedMm += captured;
      }
      peakDepthMm = Math.max(peakDepthMm, water[index]);
    });

    const pondingM3 = sum(water) * cellArea / 1000;
    peakPondingM3 = Math.max(peakPondingM3, pondingM3);
    hydrograph.push({
      minutes: Math.min(step * timeStepMinutes, duration),
      pondingM3
    });
  }

  const totalRainM3 = sum(rainInputMm) * cellArea / 1000;
  const infiltrationM3 = sum(infiltrationMm) * cellArea / 1000;
  const drainedM3 = drainedMm * cellArea / 1000;
  const retainedM3 = sum(water) * cellArea / 1000;
  const floodedCells = water.filter((depth) => depth >= FLOOD_DEPTH_MM).length;
  const balanceErrorM3 = totalRainM3 - infiltrationM3 - drainedM3 - retainedM3;

  return {
    totalRainM3,
    infiltrationM3,
    drainedM3,
    retainedM3,
    peakPondingM3,
    peakDepthMm,
    floodedCells,
    cellDepthsMm: water,
    hydrograph,
    balanceErrorM3
  };
}

export function greenRoofRetrofit(city) {
  const cells = city.cells.map((cell) => ({ ...cell }));
  const roofs = cells.flatMap((cell, index) => cell.landUse === 'roof' ? [index] : []);
  const upgradedCount = Math.floor(roofs.length * 0.25);
  roofs.filter((_, position) => position % 4 === 0)
    .slice(0, upgradedCount)
    .forEach((index) => {
      cells[index].landUse = 'greenRoof';
    });
  return { city: { ...city, cells }, upgradedCount };
}
