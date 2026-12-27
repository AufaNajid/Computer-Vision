import assert from "node:assert/strict";
import { test } from "node:test";
import { MobileTracking } from "../src/lib/mobile-tracking.ts";

function pair(time, inline) {
  const x = 0.25 + time * 0.000035;
  return [{ x, y: 0.30, width: 0.09, height: 0.25 },
    { x: inline ? x - 0.13 : x, y: inline ? 0.31 : 0.44, width: 0.09, height: 0.25 }];
}

test("track IDs survive a change in detector output order", () => {
  const tracking = new MobileTracking();
  assert.deepEqual(tracking.update(pair(0, true), 0).people.map(person => person.id), [1, 2]);
  assert.deepEqual(tracking.update(pair(200, true).reverse(), 200).people.map(person => person.id), [2, 1]);
});

test("walking in line sends one signal during a continuous episode", () => {
  const tracking = new MobileTracking();
  const alerts = [];
  for (let time = 0; time <= 14_000; time += 200) {
    if (tracking.update(pair(time, true), time).alert) alerts.push(time);
  }
  assert.equal(alerts.length, 1);
  assert.ok(alerts[0] >= 4_000 && alerts[0] <= 6_000);
});

test("walking side by side and camera movement do not send alerts", () => {
  const parallel = new MobileTracking();
  const movingCamera = new MobileTracking();
  for (let time = 0; time <= 10_000; time += 200) {
    assert.equal(parallel.update(pair(time, false), time).alert, false);
    assert.equal(movingCamera.update(pair(time, true), time, time < 3_800 || time > 6_800).alert, false);
  }
});
