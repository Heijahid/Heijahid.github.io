const DOFS_PER_NODE = 3;
const SUPPORTS = {
  fixed: [true, true, true],
  pinned: [true, true, false],
  'roller-x': [true, false, false],
  'roller-y': [false, true, false],
  free: [false, false, false]
};

function assertFinite(value, label) {
  if (!Number.isFinite(Number(value))) {
    throw new Error(`${label} must be a finite number.`);
  }
}

function multiplyMatrixVector(matrix, vector) {
  return matrix.map((row) => row.reduce((sum, value, i) => sum + value * vector[i], 0));
}

function transpose(matrix) {
  return matrix[0].map((_, column) => matrix.map((row) => row[column]));
}

function multiplyMatrices(left, right) {
  return left.map((row) => right[0].map((_, column) =>
    row.reduce((sum, value, i) => sum + value * right[i][column], 0)
  ));
}

function solveLinearSystem(matrix, vector) {
  const size = vector.length;
  const a = matrix.map((row) => [...row]);
  const b = [...vector];
  const scales = a.map((row) => Math.max(...row.map(Math.abs)));

  for (let pivot = 0; pivot < size; pivot += 1) {
    let best = pivot;
    let ratio = 0;
    for (let row = pivot; row < size; row += 1) {
      const candidate = scales[row] === 0 ? 0 : Math.abs(a[row][pivot]) / scales[row];
      if (candidate > ratio) {
        ratio = candidate;
        best = row;
      }
    }
    if (ratio < 1e-12) {
      throw new Error('The frame is unstable or insufficiently supported. Check its restraints and member connectivity.');
    }
    if (best !== pivot) {
      [a[pivot], a[best]] = [a[best], a[pivot]];
      [b[pivot], b[best]] = [b[best], b[pivot]];
      [scales[pivot], scales[best]] = [scales[best], scales[pivot]];
    }

    for (let row = pivot + 1; row < size; row += 1) {
      const factor = a[row][pivot] / a[pivot][pivot];
      a[row][pivot] = 0;
      for (let column = pivot + 1; column < size; column += 1) {
        a[row][column] -= factor * a[pivot][column];
      }
      b[row] -= factor * b[pivot];
    }
  }

  const solution = Array(size).fill(0);
  for (let row = size - 1; row >= 0; row -= 1) {
    let value = b[row];
    for (let column = row + 1; column < size; column += 1) {
      value -= a[row][column] * solution[column];
    }
    solution[row] = value / a[row][row];
  }
  return solution;
}

function localStiffness(e, area, inertia, length) {
  const axial = e * area / length;
  const b = 12 * e * inertia / length ** 3;
  const c = 6 * e * inertia / length ** 2;
  const d = 4 * e * inertia / length;
  const f = 2 * e * inertia / length;
  return [
    [axial, 0, 0, -axial, 0, 0],
    [0, b, c, 0, -b, c],
    [0, c, d, 0, -c, f],
    [-axial, 0, 0, axial, 0, 0],
    [0, -b, -c, 0, b, -c],
    [0, c, f, 0, -c, d]
  ];
}

function transformation(cosine, sine) {
  return [
    [cosine, sine, 0, 0, 0, 0],
    [-sine, cosine, 0, 0, 0, 0],
    [0, 0, 1, 0, 0, 0],
    [0, 0, 0, cosine, sine, 0],
    [0, 0, 0, -sine, cosine, 0],
    [0, 0, 0, 0, 0, 1]
  ];
}

function memberLoad(member, cosine, sine, length) {
  const axial = (cosine * member.wx + sine * member.wy) * length / 2;
  const transverse = -sine * member.wx + cosine * member.wy;
  return [
    axial,
    transverse * length / 2,
    transverse * length ** 2 / 12,
    axial,
    transverse * length / 2,
    -transverse * length ** 2 / 12
  ];
}

function memberDofs(member, nodeIndex) {
  const start = nodeIndex.get(Number(member.start));
  const end = nodeIndex.get(Number(member.end));
  return [
    start * DOFS_PER_NODE, start * DOFS_PER_NODE + 1, start * DOFS_PER_NODE + 2,
    end * DOFS_PER_NODE, end * DOFS_PER_NODE + 1, end * DOFS_PER_NODE + 2
  ];
}

export function analyzeFrame(model) {
  if (!model || !Array.isArray(model.nodes) || !Array.isArray(model.members)) {
    throw new Error('The model must contain node and member lists.');
  }
  if (model.nodes.length < 2 || model.members.length === 0) {
    throw new Error('Add at least two nodes and one member before analyzing.');
  }
  if (model.nodes.length > 150) {
    throw new Error('The model is limited to 150 nodes for in-browser analysis.');
  }

  const nodeIndex = new Map();
  for (const [index, node] of model.nodes.entries()) {
    const id = Number(node.id);
    if (!Number.isInteger(id) || nodeIndex.has(id)) {
      throw new Error('Node IDs must be unique integers.');
    }
    for (const field of ['x', 'y', 'fx', 'fy', 'moment']) {
      assertFinite(node[field], `Node ${id} ${field}`);
    }
    if (!Object.hasOwn(SUPPORTS, node.support)) {
      throw new Error(`Node ${id} has an unknown support type.`);
    }
    nodeIndex.set(id, index);
  }

  const size = model.nodes.length * DOFS_PER_NODE;
  const stiffness = Array.from({ length: size }, () => Array(size).fill(0));
  const applied = Array(size).fill(0);
  const restrained = Array(size).fill(false);
  const elementData = [];

  for (const [index, node] of model.nodes.entries()) {
    const offset = index * DOFS_PER_NODE;
    applied[offset] += Number(node.fx);
    applied[offset + 1] += Number(node.fy);
    applied[offset + 2] += Number(node.moment);
    SUPPORTS[node.support].forEach((isRestrained, dof) => {
      restrained[offset + dof] = isRestrained;
    });
  }

  for (const member of model.members) {
    const startIndex = nodeIndex.get(Number(member.start));
    const endIndex = nodeIndex.get(Number(member.end));
    if (startIndex === undefined || endIndex === undefined) {
      throw new Error(`Member ${member.id} references a node that does not exist.`);
    }
    if (startIndex === endIndex) {
      throw new Error(`Member ${member.id} cannot connect a node to itself.`);
    }
    for (const field of ['eGPa', 'aCm2', 'iCm4', 'wx', 'wy']) {
      assertFinite(member[field], `Member ${member.id} ${field}`);
    }
    if (member.eGPa <= 0 || member.aCm2 <= 0 || member.iCm4 <= 0) {
      throw new Error(`Member ${member.id} needs positive E, A, and I.`);
    }

    const start = model.nodes[startIndex];
    const end = model.nodes[endIndex];
    const dx = Number(end.x) - Number(start.x);
    const dy = Number(end.y) - Number(start.y);
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) {
      throw new Error(`Member ${member.id} has zero length.`);
    }

    const cosine = dx / length;
    const sine = dy / length;
    const transform = transformation(cosine, sine);
    const transformTranspose = transpose(transform);
    const e = Number(member.eGPa) * 1e6;
    const area = Number(member.aCm2) * 1e-4;
    const inertia = Number(member.iCm4) * 1e-8;
    const localK = localStiffness(e, area, inertia, length);
    const globalK = multiplyMatrices(
      multiplyMatrices(transformTranspose, localK),
      transform
    );
    const localLoad = memberLoad(member, cosine, sine, length);
    const globalLoad = multiplyMatrixVector(transformTranspose, localLoad);
    const dofs = memberDofs(member, nodeIndex);

    for (let row = 0; row < 6; row += 1) {
      applied[dofs[row]] += globalLoad[row];
      for (let column = 0; column < 6; column += 1) {
        stiffness[dofs[row]][dofs[column]] += globalK[row][column];
      }
    }
    elementData.push({
      member,
      length,
      cosine,
      sine,
      transform,
      localK,
      localLoad,
      dofs
    });
  }

  const freeDofs = Array.from({ length: size }, (_, index) => index)
    .filter((index) => !restrained[index]);
  const freeStiffness = freeDofs.map((row) => freeDofs.map((column) => stiffness[row][column]));
  const displacements = Array(size).fill(0);
  const freeDisplacements = solveLinearSystem(
    freeStiffness,
    freeDofs.map((dof) => applied[dof])
  );
  freeDofs.forEach((dof, index) => {
    displacements[dof] = freeDisplacements[index];
  });

  const residual = multiplyMatrixVector(stiffness, displacements)
    .map((force, index) => force - applied[index]);
  const nodeResults = model.nodes.map((node, index) => {
    const offset = index * DOFS_PER_NODE;
    return {
      id: Number(node.id),
      ux: displacements[offset],
      uy: displacements[offset + 1],
      rotation: displacements[offset + 2],
      reactionX: restrained[offset] ? residual[offset] : 0,
      reactionY: restrained[offset + 1] ? residual[offset + 1] : 0,
      reactionMoment: restrained[offset + 2] ? residual[offset + 2] : 0
    };
  });
  const memberResults = elementData.map((element) => {
    const globalDisplacements = element.dofs.map((dof) => displacements[dof]);
    const localDisplacements = multiplyMatrixVector(element.transform, globalDisplacements);
    const endForces = multiplyMatrixVector(element.localK, localDisplacements)
      .map((force, index) => force - element.localLoad[index]);
    return {
      id: Number(element.member.id),
      length: element.length,
      start: Number(element.member.start),
      end: Number(element.member.end),
      axialStart: endForces[0],
      shearStart: endForces[1],
      momentStart: endForces[2],
      axialEnd: endForces[3],
      shearEnd: endForces[4],
      momentEnd: endForces[5]
    };
  });

  return { nodes: nodeResults, members: memberResults, displacements };
}
