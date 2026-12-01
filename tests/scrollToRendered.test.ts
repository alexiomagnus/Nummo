import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerScrollWindow, scrollToRendered } from '../src/components/scrollToRendered.ts';

test('scorrimento rapido: calcola la finestra prima di spostarsi e mantiene il fondo dopo la misura', () => {
  const scroller = { scrollTop: 0, scrollHeight: 10_000, clientHeight: 500 };
  const node = scroller as unknown as HTMLElement;
  const prepare = registerScrollWindow(node, (top) => {
    assert.equal(scroller.scrollTop, 0, 'la finestra di destinazione si calcola nella geometria corrente');
    assert.equal(top, 9500);
    return () => { scroller.scrollHeight += 120; };
  });
  scrollToRendered(node, 'end');
  assert.equal(scroller.scrollTop, 9620);
  prepare();
  scrollToRendered(node, 'start');
  assert.equal(scroller.scrollTop, 0);
});
