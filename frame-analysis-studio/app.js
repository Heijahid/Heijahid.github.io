import { analyzeFrame } from './frame-analysis.mjs';

const SUPPORT_OPTIONS = [
  ['fixed', 'Fixed (UX, UY, RZ)'],
  ['pinned', 'Pinned (UX, UY)'],
  ['roller-x', 'Roller X (UX)'],
  ['roller-y', 'Roller Y (UY)'],
  ['free', 'Free']
];

const exampleModel = {
  nodes: [
    { id: 1, x: 0, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' },
    { id: 2, x: 0, y: 3.5, fx: 0, fy: 0, moment: 0, support: 'free' },
    { id: 3, x: 5, y: 3.5, fx: 0, fy: 0, moment: 0, support: 'free' },
    { id: 4, x: 5, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' }
  ],
  members: [
    { id: 1, start: 1, end: 2, eGPa: 200, aCm2: 120, iCm4: 8000, wx: 0, wy: 0 },
    { id: 2, start: 2, end: 3, eGPa: 200, aCm2: 120, iCm4: 8000, wx: 0, wy: -12 },
    { id: 3, start: 3, end: 4, eGPa: 200, aCm2: 120, iCm4: 8000, wx: 0, wy: 0 }
  ]
};

let model = structuredClone(exampleModel);
let analysis = null;
let deformationFactor = 1;

const nodesBody = document.getElementById('nodes-body');
const membersBody = document.getElementById('members-body');
const diagram = document.getElementById('frame-diagram');
const errorMessage = document.getElementById('error-message');
const resultStatus = document.getElementById('result-status');
const resultsPlaceholder = document.getElementById('results-placeholder');
const resultsContent = document.getElementById('results-content');
const importFile = document.getElementById('import-file');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function inputCell(value, index, field, label, step = 'any') {
  return `<td><input aria-label="${label}" type="number" step="${step}" value="${escapeHtml(value)}" data-index="${index}" data-field="${field}"></td>`;
}

function renderTables() {
  nodesBody.innerHTML = model.nodes.map((node, index) => `
    <tr>
      <th scope="row">${escapeHtml(node.id)}</th>
      ${inputCell(node.x, index, 'x', `Node ${node.id} X`)}
      ${inputCell(node.y, index, 'y', `Node ${node.id} Y`)}
      ${inputCell(node.fx, index, 'fx', `Node ${node.id} Fx`)}
      ${inputCell(node.fy, index, 'fy', `Node ${node.id} Fy`)}
      ${inputCell(node.moment, index, 'moment', `Node ${node.id} moment`)}
      <td><select aria-label="Node ${escapeHtml(node.id)} restraint" data-index="${index}" data-field="support">
        ${SUPPORT_OPTIONS.map(([value, label]) => `<option value="${value}"${node.support === value ? ' selected' : ''}>${label}</option>`).join('')}
      </select></td>
      <td><button class="danger small" type="button" data-remove-node="${escapeHtml(node.id)}" aria-label="Remove node ${escapeHtml(node.id)}">×</button></td>
    </tr>`).join('');

  membersBody.innerHTML = model.members.map((member, index) => `
    <tr>
      <th scope="row">${escapeHtml(member.id)}</th>
      <td><select aria-label="Member ${escapeHtml(member.id)} start node" data-index="${index}" data-field="start">${nodeOptions(member.start)}</select></td>
      <td><select aria-label="Member ${escapeHtml(member.id)} end node" data-index="${index}" data-field="end">${nodeOptions(member.end)}</select></td>
      ${inputCell(member.eGPa, index, 'eGPa', `Member ${member.id} E`)}
      ${inputCell(member.aCm2, index, 'aCm2', `Member ${member.id} area`)}
      ${inputCell(member.iCm4, index, 'iCm4', `Member ${member.id} inertia`)}
      ${inputCell(member.wx, index, 'wx', `Member ${member.id} wx`)}
      ${inputCell(member.wy, index, 'wy', `Member ${member.id} wy`)}
      <td><button class="danger small" type="button" data-remove-member="${index}" aria-label="Remove member ${escapeHtml(member.id)}">×</button></td>
    </tr>`).join('');
}

function nodeOptions(selected) {
  return model.nodes.map((node) => `<option value="${escapeHtml(node.id)}"${Number(selected) === Number(node.id) ? ' selected' : ''}>${escapeHtml(node.id)}</option>`).join('');
}

function screenPoints() {
  const width = 760;
  const height = 430;
  const padding = 74;
  const xs = model.nodes.map((node) => Number(node.x));
  const ys = model.nodes.map((node) => Number(node.y));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return model.nodes.map((node) => ({
    x: width / 2 + (Number(node.x) - centerX) * scale,
    y: height / 2 - (Number(node.y) - centerY) * scale
  }));
}

function loadArrows(member, start, end) {
  const wx = Number(member.wx);
  const wy = Number(member.wy);
  const magnitude = Math.hypot(wx, wy);
  if (!magnitude) return '';
  const directionX = wx / magnitude;
  const directionY = -wy / magnitude;
  return [0.25, 0.5, 0.75].map((fraction) => {
    const x = start.x + (end.x - start.x) * fraction;
    const y = start.y + (end.y - start.y) * fraction;
    const fromX = x - directionX * 24;
    const fromY = y - directionY * 24;
    const toX = x - directionX * 4;
    const toY = y - directionY * 4;
    return `<line class="load-arrow" x1="${fromX}" y1="${fromY}" x2="${toX}" y2="${toY}"/>`;
  }).join('');
}

function supportGlyph(node, point) {
  if (node.support === 'free') return '';
  if (node.support === 'fixed') {
    return `<path class="support-symbol" d="M${point.x - 11} ${point.y + 8}h22v7h-22z M${point.x - 13} ${point.y + 18}l6 -5 M${point.x - 5} ${point.y + 18}l6 -5 M${point.x + 3} ${point.y + 18}l6 -5"/>`;
  }
  if (node.support === 'pinned') {
    return `<path class="support-symbol" d="M${point.x} ${point.y + 6}l-11 15h22z M${point.x - 13} ${point.y + 23}h26"/>`;
  }
  const direction = node.support === 'roller-y' ? 'y' : 'x';
  return `<path class="support-symbol" d="M${point.x} ${point.y + 6}l-10 14h20z"/><circle class="support-symbol" cx="${point.x - 6}" cy="${point.y + 23}" r="2.5"/><circle class="support-symbol" cx="${point.x + 6}" cy="${point.y + 23}" r="2.5"/><text class="diagram-label" x="${point.x + 13}" y="${point.y + 17}">R${direction}</text>`;
}

function renderDiagram() {
  if (!model.nodes.length) {
    diagram.innerHTML = '<text x="30" y="40" class="node-label">Add nodes to build a frame.</text>';
    return;
  }
  const points = screenPoints();
  const indexById = new Map(model.nodes.map((node, index) => [Number(node.id), index]));
  const maxDisplacement = analysis
    ? Math.max(...analysis.nodes.map((node) => Math.hypot(node.ux, node.uy)), 0)
    : 0;
  const structureSize = Math.max(
    Math.max(...model.nodes.map((node) => Number(node.x))) - Math.min(...model.nodes.map((node) => Number(node.x))),
    Math.max(...model.nodes.map((node) => Number(node.y))) - Math.min(...model.nodes.map((node) => Number(node.y))),
    1
  );
  const displacementScale = maxDisplacement > 0
    ? structureSize * 0.12 / maxDisplacement * deformationFactor
    : 0;
  const deformedPoints = analysis
    ? analysis.nodes.map((node, index) => ({
      x: points[index].x + node.ux * displacementScale,
      y: points[index].y - node.uy * displacementScale
    }))
    : [];
  const elements = model.members.map((member) => {
    const startIndex = indexById.get(Number(member.start));
    const endIndex = indexById.get(Number(member.end));
    if (startIndex === undefined || endIndex === undefined) return '';
    const start = points[startIndex];
    const end = points[endIndex];
    const deformedStart = deformedPoints[startIndex];
    const deformedEnd = deformedPoints[endIndex];
    return `<line class="frame-member" x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"/>
      ${analysis ? `<line class="deformed-member" x1="${deformedStart.x}" y1="${deformedStart.y}" x2="${deformedEnd.x}" y2="${deformedEnd.y}"/>` : ''}
      ${loadArrows(member, start, end)}
      <text class="node-label" x="${(start.x + end.x) / 2 + 5}" y="${(start.y + end.y) / 2 - 7}">M${escapeHtml(member.id)}</text>`;
  }).join('');
  const nodes = model.nodes.map((node, index) => {
    const point = points[index];
    const loads = [
      Number(node.fx) ? `<text class="diagram-label" x="${point.x + 11}" y="${point.y - 12}">Fx ${escapeHtml(node.fx)}</text>` : '',
      Number(node.fy) ? `<text class="diagram-label" x="${point.x + 11}" y="${point.y + 18}">Fy ${escapeHtml(node.fy)}</text>` : '',
      Number(node.moment) ? `<text class="diagram-label" x="${point.x + 11}" y="${point.y + 32}">M ${escapeHtml(node.moment)}</text>` : ''
    ].join('');
    return `${supportGlyph(node, point)}<circle class="node-dot" cx="${point.x}" cy="${point.y}" r="5"/>
      <text class="node-label" x="${point.x + 8}" y="${point.y - 9}">N${escapeHtml(node.id)}</text>${loads}`;
  }).join('');
  diagram.innerHTML = `<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#b3261e"/></marker></defs>${elements}${nodes}`;
}

function format(value, digits = 3) {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) < 0.5 * 10 ** -digits) return '0';
  return value.toFixed(digits);
}

function renderResults() {
  if (!analysis) {
    resultsPlaceholder.hidden = false;
    resultsContent.hidden = true;
    return;
  }
  resultsPlaceholder.hidden = true;
  resultsContent.hidden = false;
  document.getElementById('node-results').innerHTML = analysis.nodes.map((node) => `
    <tr><th scope="row">${node.id}</th>
      <td>${format(node.ux * 1000, 4)}</td><td>${format(node.uy * 1000, 4)}</td>
      <td>${format(node.rotation * 1000, 4)}</td><td>${format(node.reactionX)}</td>
      <td>${format(node.reactionY)}</td><td>${format(node.reactionMoment)}</td></tr>`).join('');
  document.getElementById('member-results').innerHTML = analysis.members.map((member) => `
    <tr><th scope="row">M${member.id}</th><td>Start · N${member.start}</td><td>${format(member.axialStart)}</td><td>${format(member.shearStart)}</td><td>${format(member.momentStart)}</td></tr>
    <tr><th scope="row">M${member.id}</th><td>End · N${member.end}</td><td>${format(member.axialEnd)}</td><td>${format(member.shearEnd)}</td><td>${format(member.momentEnd)}</td></tr>`).join('');
}

function invalidateAnalysis() {
  analysis = null;
  resultStatus.textContent = 'Not analyzed';
  resultStatus.classList.remove('ready');
  renderResults();
  renderDiagram();
}

function render() {
  renderTables();
  renderDiagram();
  renderResults();
}

function nextId(items) {
  return items.reduce((largest, item) => Math.max(largest, Number(item.id) || 0), 0) + 1;
}

function normalizedModel(data) {
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.members)) {
    throw new Error('JSON must contain nodes and members arrays.');
  }
  if (data.nodes.length > 150 || data.members.length > 500) {
    throw new Error('Imported model exceeds the supported size (150 nodes, 500 members).');
  }
  return {
    nodes: data.nodes.map((node) => ({
      id: Number(node.id), x: Number(node.x), y: Number(node.y),
      fx: Number(node.fx ?? 0), fy: Number(node.fy ?? 0), moment: Number(node.moment ?? 0),
      support: String(node.support)
    })),
    members: data.members.map((member) => ({
      id: Number(member.id), start: Number(member.start), end: Number(member.end),
      eGPa: Number(member.eGPa), aCm2: Number(member.aCm2), iCm4: Number(member.iCm4),
      wx: Number(member.wx ?? 0), wy: Number(member.wy ?? 0)
    }))
  };
}

document.getElementById('nodes-body').addEventListener('change', (event) => {
  const { index, field } = event.target.dataset;
  if (index === undefined || !field || !model.nodes[Number(index)]) return;
  model.nodes[Number(index)][field] = field === 'support' ? event.target.value : Number(event.target.value);
  errorMessage.textContent = '';
  invalidateAnalysis();
});

document.getElementById('members-body').addEventListener('change', (event) => {
  const { index, field } = event.target.dataset;
  if (index === undefined || !field || !model.members[Number(index)]) return;
  const value = ['start', 'end'].includes(field) ? Number(event.target.value) : Number(event.target.value);
  model.members[Number(index)][field] = value;
  errorMessage.textContent = '';
  invalidateAnalysis();
});

nodesBody.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-node]');
  if (!button) return;
  const id = Number(button.dataset.removeNode);
  model.nodes = model.nodes.filter((node) => Number(node.id) !== id);
  model.members = model.members.filter((member) => Number(member.start) !== id && Number(member.end) !== id);
  errorMessage.textContent = '';
  invalidateAnalysis();
  render();
});

membersBody.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-member]');
  if (!button) return;
  model.members.splice(Number(button.dataset.removeMember), 1);
  errorMessage.textContent = '';
  invalidateAnalysis();
  render();
});

document.getElementById('add-node-button').addEventListener('click', () => {
  const id = nextId(model.nodes);
  model.nodes.push({ id, x: model.nodes.length, y: 0, fx: 0, fy: 0, moment: 0, support: 'free' });
  invalidateAnalysis();
  render();
});

document.getElementById('add-member-button').addEventListener('click', () => {
  if (model.nodes.length < 2) {
    errorMessage.textContent = 'Add at least two nodes before adding a member.';
    return;
  }
  const [start, end] = model.nodes.slice(-2);
  model.members.push({
    id: nextId(model.members), start: Number(start.id), end: Number(end.id),
    eGPa: 200, aCm2: 100, iCm4: 5000, wx: 0, wy: 0
  });
  errorMessage.textContent = '';
  invalidateAnalysis();
  render();
});

document.getElementById('sample-button').addEventListener('click', () => {
  model = structuredClone(exampleModel);
  errorMessage.textContent = '';
  invalidateAnalysis();
  render();
});

document.getElementById('analyze-button').addEventListener('click', () => {
  errorMessage.textContent = '';
  try {
    analysis = analyzeFrame(model);
    resultStatus.textContent = 'Analysis complete';
    resultStatus.classList.add('ready');
    renderResults();
    renderDiagram();
  } catch (error) {
    analysis = null;
    resultStatus.textContent = 'Analysis failed';
    resultStatus.classList.remove('ready');
    errorMessage.textContent = error.message;
    renderResults();
    renderDiagram();
  }
});

document.getElementById('export-button').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ units: 'FrameLab-1', ...model }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'framelab-model.json';
  anchor.click();
  URL.revokeObjectURL(url);
});

document.getElementById('import-button').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const [file] = importFile.files;
  if (!file) return;
  try {
    model = normalizedModel(JSON.parse(await file.text()));
    errorMessage.textContent = '';
    invalidateAnalysis();
    render();
  } catch (error) {
    errorMessage.textContent = `Could not import model: ${error.message}`;
  } finally {
    importFile.value = '';
  }
});

document.getElementById('deformation-scale').addEventListener('input', (event) => {
  deformationFactor = Number(event.target.value);
  document.getElementById('scale-value').value = `${deformationFactor}×`;
  renderDiagram();
});

render();
