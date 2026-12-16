import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFrame } from '../frame-analysis.mjs';

const member = {
  id: 1, start: 1, end: 2, eGPa: 200, aCm2: 20, iCm4: 8000, wx: 0, wy: 0
};

test('cantilever tip load matches closed-form displacement and reactions', () => {
  const result = analyzeFrame({
    nodes: [
      { id: 1, x: 0, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' },
      { id: 2, x: 4, y: 0, fx: 0, fy: -10, moment: 0, support: 'free' }
    ],
    members: [member]
  });
  const tip = result.nodes[1];
  const base = result.nodes[0];
  assert.ok(Math.abs(tip.uy - (-0.0133333333333)) < 1e-10);
  assert.ok(Math.abs(tip.rotation - (-0.005)) < 1e-10);
  assert.ok(Math.abs(base.reactionY - 10) < 1e-9);
  assert.ok(Math.abs(base.reactionMoment - 40) < 1e-9);
});

test('fixed-fixed beam with uniform load balances total vertical load', () => {
  const result = analyzeFrame({
    nodes: [
      { id: 1, x: 0, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' },
      { id: 2, x: 4, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' }
    ],
    members: [{ ...member, wy: -10 }]
  });
  assert.ok(Math.abs(result.nodes[0].reactionY - 20) < 1e-9);
  assert.ok(Math.abs(result.nodes[1].reactionY - 20) < 1e-9);
  assert.ok(Math.abs(result.nodes[0].reactionMoment - 40 / 3) < 1e-9);
  assert.ok(Math.abs(result.nodes[1].reactionMoment + 40 / 3) < 1e-9);
});

test('inclined member with global uniform load satisfies force equilibrium', () => {
  const result = analyzeFrame({
    nodes: [
      { id: 1, x: 0, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' },
      { id: 2, x: 3, y: 4, fx: 0, fy: 0, moment: 0, support: 'fixed' }
    ],
    members: [{ ...member, wy: -5 }]
  });
  const reactionY = result.nodes.reduce((sum, node) => sum + node.reactionY, 0);
  assert.ok(Math.abs(reactionY - 25) < 1e-9);
});

test('rejects zero-length members and unstable models', () => {
  const nodes = [
    { id: 1, x: 0, y: 0, fx: 0, fy: 0, moment: 0, support: 'fixed' },
    { id: 2, x: 0, y: 0, fx: 0, fy: 0, moment: 0, support: 'free' }
  ];
  assert.throws(() => analyzeFrame({ nodes, members: [member] }), /zero length/);
  assert.throws(() => analyzeFrame({
    nodes: [
      { ...nodes[0], x: 0, y: 0, support: 'free' },
      { ...nodes[1], x: 4, y: 0, support: 'free' }
    ],
    members: [member]
  }), /unstable/);
});
