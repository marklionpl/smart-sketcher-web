import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  BleProjector,
  PROJECTOR_CHARACTERISTIC_UUID,
  WRITE_TIMEOUT_MS,
} from "../public/ble-projector.js";

const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function setMockBluetooth(bluetooth) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { bluetooth },
  });
}

afterEach(() => {
  if (originalDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalDescriptor);
  } else {
    delete globalThis.navigator;
  }
});

class FakeEventTarget {
  constructor() {
    this._listeners = new Map();
  }

  addEventListener(type, listener) {
    if (!this._listeners.has(type)) {
      this._listeners.set(type, new Set());
    }
    this._listeners.get(type).add(listener);
  }

  removeEventListener(type, listener) {
    const set = this._listeners.get(type);
    if (set) set.delete(listener);
  }

  dispatchEvent(event) {
    const set = this._listeners.get(event.type);
    if (!set) return;
    for (const listener of [...set]) {
      listener(event);
    }
  }
}

function makeFakeDevice({
  name = "smART sketcher 2.0",
  hasProjectorChar = true,
  properties = { writeWithoutResponse: true, write: true, notify: true },
  writeWithoutResponse = async () => {},
  writeWithResponse = async () => {},
  startNotifications = async () => {},
  stopNotifications = async () => {},
} = {}) {
  const device = new FakeEventTarget();
  let disconnectCalls = 0;
  let serverDisconnectCalls = 0;

  const characteristic = new FakeEventTarget();
  characteristic.uuid = PROJECTOR_CHARACTERISTIC_UUID;
  characteristic.properties = properties;
  characteristic.writeValueWithoutResponse = writeWithoutResponse;
  characteristic.writeValueWithResponse = writeWithResponse;
  characteristic.startNotifications = startNotifications;
  characteristic.stopNotifications = stopNotifications;

  const service = {
    async getCharacteristic(uuid) {
      if (hasProjectorChar && uuid === PROJECTOR_CHARACTERISTIC_UUID) {
        return characteristic;
      }
      throw new Error("Characteristic not found.");
    },
  };

  const server = {
    async getPrimaryServices() {
      return [service];
    },
    disconnect() {
      serverDisconnectCalls += 1;
      device.gatt.connected = false;
    },
  };

  const gatt = {
    connected: false,
    async connect() {
      gatt.connected = true;
      return server;
    },
    disconnect() {
      disconnectCalls += 1;
      gatt.connected = false;
      device.dispatchEvent({ type: "gattserverdisconnected" });
    },
  };

  device.name = name;
  device.gatt = gatt;

  return {
    device,
    characteristic,
    server,
    get disconnectCalls() {
      return disconnectCalls;
    },
    get serverDisconnectCalls() {
      return serverDisconnectCalls;
    },
    simulateDrop() {
      gatt.connected = false;
      device.dispatchEvent({ type: "gattserverdisconnected" });
    },
  };
}

describe("BleProjector write timeouts (PR #1 fix 1)", () => {
  it("times out a hung writeValueWithoutResponse with TimeoutError, drops link, and skips fallback write", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let withResponseCalls = 0;
    let disconnectEvents = 0;

    const fake = makeFakeDevice({
      writeWithoutResponse: () => new Promise(() => {}),
      writeWithResponse: async () => {
        withResponseCalls += 1;
      },
    });
    setMockBluetooth({ requestDevice: async () => fake.device });

    const projector = new BleProjector({
      onDisconnect: () => {
        disconnectEvents += 1;
      },
    });
    await projector.connect();
    assert.equal(projector.connected, true);

    const writePromise = projector.writeRaw(new Uint8Array([0x01, 0x02]));
    const assertion = assert.rejects(
      writePromise,
      (error) => error && error.name === "TimeoutError" && /did not respond/i.test(error.message),
    );
    t.mock.timers.tick(WRITE_TIMEOUT_MS);
    await assertion;

    assert.equal(withResponseCalls, 0, "must not retry a timed-out write with writeValueWithResponse");
    assert.equal(fake.disconnectCalls, 1, "must drop the GATT link on timeout");
    assert.equal(disconnectEvents, 1, "dropping the link must notify onDisconnect");
    assert.equal(projector.connected, false);
  });

  it("still falls back to writeValueWithResponse on non-timeout errors (e.g. small ATT MTU)", async () => {
    let withoutResponseCalls = 0;
    let withResponseCalls = 0;
    let disconnectEvents = 0;

    const fake = makeFakeDevice({
      writeWithoutResponse: async () => {
        withoutResponseCalls += 1;
        throw new DOMException("GATT operation failed (MTU)", "NotSupportedError");
      },
      writeWithResponse: async () => {
        withResponseCalls += 1;
      },
    });
    setMockBluetooth({ requestDevice: async () => fake.device });

    const projector = new BleProjector({
      onDisconnect: () => {
        disconnectEvents += 1;
      },
    });
    await projector.connect();
    await projector.writeRaw(new Uint8Array([0x01, 0x02]));

    assert.equal(withoutResponseCalls, 1);
    assert.equal(withResponseCalls, 1);
    assert.equal(projector.useWriteWithoutResponse, false);
    assert.equal(fake.disconnectCalls, 0);
    assert.equal(disconnectEvents, 0);
    assert.equal(projector.connected, true);
  });

  it("times out a hung writeValueWithResponse with TimeoutError and drops the link", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let disconnectEvents = 0;

    const fake = makeFakeDevice({
      properties: { writeWithoutResponse: false, write: true, notify: true },
      writeWithResponse: () => new Promise(() => {}),
    });
    setMockBluetooth({ requestDevice: async () => fake.device });

    const projector = new BleProjector({
      onDisconnect: () => {
        disconnectEvents += 1;
      },
    });
    await projector.connect();

    const writePromise = projector.writeRaw(new Uint8Array([0x01, 0x02]));
    const assertion = assert.rejects(
      writePromise,
      (error) => error && error.name === "TimeoutError",
    );
    t.mock.timers.tick(WRITE_TIMEOUT_MS);
    await assertion;

    assert.equal(fake.disconnectCalls, 1);
    assert.equal(disconnectEvents, 1);
    assert.equal(projector.connected, false);
  });
});

describe("BleProjector disconnect listener scoping (PR #1 fix 2)", () => {
  it("ignores later disconnects from devices rejected for missing characteristic or write support", async () => {
    let disconnectEvents = 0;

    const noChar = makeFakeDevice({ name: "Headphones", hasProjectorChar: false });
    const readOnly = makeFakeDevice({
      name: "ReadOnly",
      hasProjectorChar: true,
      properties: { writeWithoutResponse: false, write: false, notify: true },
    });
    const good = makeFakeDevice({ name: "smART sketcher 2.0" });

    const queue = [noChar.device, readOnly.device, good.device];
    setMockBluetooth({ requestDevice: async () => queue.shift() });

    const projector = new BleProjector({
      onDisconnect: () => {
        disconnectEvents += 1;
      },
    });

    await assert.rejects(() => projector.connect(), /not a compatible/i);
    assert.equal(noChar.serverDisconnectCalls, 1);

    await assert.rejects(() => projector.connect(), /does not support image writes/i);
    assert.equal(readOnly.serverDisconnectCalls, 1);

    const info = await projector.connect();
    assert.equal(info.name, "smART sketcher 2.0");
    assert.equal(projector.connected, true);

    // Both rejected devices drop later; the active connection must be untouched.
    noChar.simulateDrop();
    readOnly.simulateDrop();
    assert.equal(projector.connected, true);
    assert.equal(disconnectEvents, 0);

    // Dropping the accepted projector resets state and fires onDisconnect once.
    good.simulateDrop();
    assert.equal(projector.connected, false);
    assert.equal(disconnectEvents, 1);
  });
});
