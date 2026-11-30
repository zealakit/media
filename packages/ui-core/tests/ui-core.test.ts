import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  PreviewManager,
  applyHandleDrag,
  createAudioController,
  createHistoryStack,
  createImageController,
  createSubscribableStore,
  createVideoController,
  pointerXToNormalized,
  rotateRect90Ccw,
  rotateRect90Cw,
} from "../dist/index.js";

describe("@zealakit/media-ui-core", () => {
  test("EC-MED-19/21 rotateRect90Cw four times returns original rect and aspect-locked drag stays in [0,1]", () => {
    const start = { x: 0.1, y: 0.2, width: 0.4, height: 0.3 };
    let r = start;
    for (let i = 0; i < 4; i++) {
      r = rotateRect90Cw(r);
    }
    assert.ok(Math.abs(r.x - start.x) < 1e-9);
    assert.ok(Math.abs(r.y - start.y) < 1e-9);
    assert.ok(Math.abs(r.width - start.width) < 1e-9);
    assert.ok(Math.abs(r.height - start.height) < 1e-9);

    const ccw = rotateRect90Ccw(rotateRect90Cw(start));
    assert.ok(Math.abs(ccw.x - start.x) < 1e-9);
    assert.ok(Math.abs(ccw.y - start.y) < 1e-9);

    const locked = applyHandleDrag(
      { x: 0.5, y: 0.5, width: 0.4, height: 0.2 },
      "se",
      1.0,
      1.0,
      2.0,
    );
    assert.ok(locked.x + locked.width <= 1.0 + 1e-9);
    assert.ok(locked.y + locked.height <= 1.0 + 1e-9);
    assert.ok(Math.abs(locked.width / locked.height - 2.0) < 1e-6);
  });

  test("50-entry history stack truncates oldest entry and supports undo/redo", () => {
    const stack = createHistoryStack(0, 50);
    for (let i = 1; i <= 55; i++) {
      stack.commit(i);
    }
    assert.equal(stack.getState().past.length, 50);
    assert.equal(stack.getState().past[0], 5);
    assert.equal(stack.undo(), 54);
    assert.equal(stack.redo(), 55);
  });

  test("EC-MED-22 PreviewManager aborts superseded generation and revokes all URLs", () => {
    const revoked: string[] = [];
    let counter = 0;
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => `blob:test-${++counter}`;
    URL.revokeObjectURL = (u: string) => {
      revoked.push(u);
    };

    try {
      const mgr = new PreviewManager();
      const g1 = mgr.beginGeneration();
      const g2 = mgr.beginGeneration();
      assert.equal(g1.signal.aborted, true);
      assert.equal(g2.signal.aborted, false);
      assert.equal(mgr.commitUrl(g1.generationId, new Blob(["old"])), null);

      for (let i = 0; i < 50; i++) {
        const g = mgr.beginGeneration();
        mgr.commitUrl(g.generationId, new Blob([String(i)]));
      }
      mgr.destroy();
      assert.equal(revoked.length, 50);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  test("EC-MED-25 pointerXToNormalized inverts cleanly in RTL", () => {
    const bounds = { left: 100, width: 200 };
    assert.equal(pointerXToNormalized(150, bounds, false), 0.25);
    assert.equal(pointerXToNormalized(150, bounds, true), 0.75);
  });

  test("subscribable store & controllers initialize and destroy cleanly", () => {
    const store = createSubscribableStore({ count: 0 });
    const snap1 = store.getSnapshot();
    assert.equal(store.getSnapshot(), snap1);

    const img = createImageController();
    img.rotate90("cw");
    assert.equal(img.store.getSnapshot().rotateDegrees, 90);
    assert.equal(img.store.getSnapshot().canUndo, true);
    img.undo();
    assert.equal(img.store.getSnapshot().rotateDegrees, 0);
    img.destroy();

    const vid = createVideoController({ durationMs: 5000 });
    vid.setTrimRange(500, 3000);
    assert.equal(vid.store.getSnapshot().trimStartMs, 500);
    vid.destroy();

    const aud = createAudioController({ durationMs: 4000 });
    aud.setTrimRange(200, 2000);
    assert.equal(aud.store.getSnapshot().trimEndMs, 2000);
    aud.destroy();
  });
});
