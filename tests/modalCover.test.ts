import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coveredBy } from '../src/components/modalCover.ts';

// A minimal tree: only what coveredBy reads.
class Node {
  parentElement: Node | null = null; children: Node[]; name: string; notice: boolean;
  constructor(name: string, children: Node[] = [], notice = false) { this.name = name; this.children = children; this.notice = notice; for (const child of children) child.parentElement = this; }
  get previousElementSibling(): Node | null { const all = this.parentElement?.children ?? []; return all[all.indexOf(this) - 1] ?? null; }
  contains(other: Node | null): boolean { for (let node = other; node; node = node.parentElement) if (node === this) return true; return false; }
  querySelector(): Node | null { return this.notice ? this : null; }
}
const names = (node: Node, scope: 'app' | 'panel', panel: Node) =>
  coveredBy({ node: node as unknown as HTMLElement, scope }, [panel as unknown as HTMLElement]).map((e) => (e as unknown as Node).name).sort();

test('contenuti coperti: l’app e gli strati sotto, mai quelli sopra né gli avvisi', () => {
  const panel = new Node('panel'), app = new Node('app', [new Node('bar'), panel, new Node('nav')]);
  const detail = new Node('detail'), editor = new Node('editor'), question = new Node('question'), camera = new Node('camera');
  const layer = (child: Node) => new Node(`layer-${child.name}`, [new Node('scrim'), child]);
  const paper = new Node('paper', [app, layer(detail), layer(editor), layer(question)]);
  const root = new Node('root', [paper, new Node('notices', [], true), camera]);
  assert.ok(root);
  assert.deepEqual(names(detail, 'app', panel), ['app']);
  assert.deepEqual(names(question, 'app', panel), ['app', 'layer-detail', 'layer-editor']);
  // From medium up a screen leaves the navigation and the top bar in use.
  assert.deepEqual(names(editor, 'panel', panel), ['layer-detail', 'panel']);
  // The camera is a sibling of the whole app; a message stays readable.
  assert.deepEqual(names(camera, 'app', panel), ['paper']);
  // Inside the app itself there is nothing to cover.
  assert.deepEqual(names(panel, 'app', panel), []);
});

test('una schermata del pannello laterale e una sopra la pagina restano entrambe in uso', () => {
  const page = new Node('page'), side = new Node('side'), app = new Node('app', [page, side]);
  const detail = new Node('detail'), date = new Node('date'), question = new Node('question');
  const layers = [detail, date, question].map((child) => new Node(`layer-${child.name}`, [child]));
  assert.ok(new Node('root', [app, ...layers]));
  const entry = (node: Node, scope: 'app' | 'panel' | 'side') => ({ node: node as unknown as HTMLElement, scope });
  const open = [entry(detail, 'panel'), entry(date, 'side')];
  const covered = (of: ReturnType<typeof entry>) => coveredBy(of, [page as unknown as HTMLElement], [side as unknown as HTMLElement], [...open, of]).map((e) => (e as unknown as Node).name).sort();
  assert.deepEqual(covered(open[0]!), ['page']);
  assert.deepEqual(covered(open[1]!), ['side']);
  // A dialog covers everything, both panels included.
  assert.deepEqual(covered(entry(question, 'app')), ['app', 'layer-date', 'layer-detail']);
});
