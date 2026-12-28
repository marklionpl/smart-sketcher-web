/**
 * Direct Web Bluetooth client for smART sketcher Projector 2.0.
 *
 * Implements the exact GATT characteristic and 160x128 RGB565 line-transfer
 * protocol from app/main.py directly in the browser.
 */

import {
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  RGB565_LINE_BYTES,
  RGB565_OUTPUT_BYTES,
} from "./image-processor.js";

export const PROJECTOR_CHARACTERISTIC_UUID = "0000ffe3-0000-1000-8000-00805f9b34fb";
export const CANDIDATE_SERVICES = [0xffe0, 0xffe1, 0xffe2, 0xffe3, 0xffe4, 0xffe5, 0xfff0, 0xff00];
export const SEND_IMAGE_COMMAND = new Uint8Array([0x01, 0x00, 0x00, 0x00, 0x50, 0x00, 0x01, 0x00]);
export const PARTIAL_CHUNK_BYTES = 320;
export const DEVICE_COMMANDS = {
  next: new Uint8Array([0x05, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
  previous: new Uint8Array([0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
  replay: new Uint8Array([0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
};
export const LINE_DELAY_MS = 50;
export const MAX_IN_FLIGHT = 6;
export const ACK_FALLBACK_MS = 250;
export const ACK_STALL_TIMEOUT_MS = 600;
export const FALLBACK_LINE_DELAY_MS = 20;
export const DONE_TIMEOUT_MS = 2500;
export const WRITE_TIMEOUT_MS = 10000;

function decodeAscii(dataView) {
  if (!dataView) return "";
  const bytes = dataView instanceof Uint8Array
    ? dataView
    : new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

const BUTTON_EVENT_MAP = {
  "04": "next",
  "02": "previous",
  "08": "replay",
  "01": "next",
};

const BUTTON_EVENT_RE = /UserInterrupted_00_(01|02|04|08)(?![0-9A-Za-z])/;

/**
 * Decode physical projector button notifications (`UserInterrupted_00_XX`).
 *
 * Returns `{ action: "next"|"previous"|"replay", code: "00_XX" }`, or `null`
 * for non-button notifications (`OK`, `Done`, `UserInterrupted_BR_99`, etc.).
 *
 * @param {DataView|Uint8Array|string|null|undefined} dataViewOrString
 * @returns {{ action: "next"|"previous"|"replay", code: string } | null}
 */
export function parseProjectorButtonEvent(dataViewOrString) {
  if (dataViewOrString == null) return null;
  const text = typeof dataViewOrString === "string"
    ? dataViewOrString
    : decodeAscii(dataViewOrString);
  if (!text) return null;
  const match = BUTTON_EVENT_RE.exec(text);
  if (!match) return null;
  const suffix = match[1];
  const action = BUTTON_EVENT_MAP[suffix];
  if (!action) return null;
  return { action, code: `00_${suffix}` };
}

export function isWebBluetoothSupported() {
  return Boolean(typeof navigator !== "undefined" && navigator.bluetooth);
}

function createAbortError() {
  return new DOMException("Transfer cancelled.", "AbortError");
}

function sleepAbortable(ms, signal) {
  if (signal && signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(createAbortError());
    }
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

function withTimeout(promise, timeoutMs, message) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new DOMException(message, "TimeoutError")), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  });
}

export class BleProjector {
  constructor({ onDisconnect, onNotification } = {}) {
    this.device = null;
    this.server = null;
    this.characteristic = null;
    this.useWriteWithoutResponse = false;
    this.busy = false;
    this.onDisconnect = typeof onDisconnect === "function" ? onDisconnect : () => {};
    this.onNotification = typeof onNotification === "function" ? onNotification : null;
    this._transferNotificationHook = null;
    this._transferDisconnectHook = null;
    this._handleGattDisconnect = this._handleGattDisconnect.bind(this);
    this._handleNotification = (event) => {
      const value = event && event.target && event.target.value;
      if (!value) return;
      if (this._transferNotificationHook) {
        this._transferNotificationHook(value, event);
      }
      if (this.onNotification) {
        this.onNotification(value, event);
      }
    };
  }

  get connected() {
    return Boolean(this.device && this.device.gatt && this.device.gatt.connected && this.characteristic);
  }

  get deviceName() {
    return (this.device && this.device.name) || "smART sketcher";
  }

  _clearConnectionState() {
    if (this.device) {
      this.device.removeEventListener("gattserverdisconnected", this._handleGattDisconnect);
    }
    if (this.characteristic) {
      this.characteristic.removeEventListener("characteristicvaluechanged", this._handleNotification);
    }
    this.device = null;
    this.server = null;
    this.characteristic = null;
    this.useWriteWithoutResponse = false;
  }

  _handleGattDisconnect() {
    const wasConnected = Boolean(this.device);
    this._clearConnectionState();
    if (this._transferDisconnectHook) {
      this._transferDisconnectHook();
    }
    if (wasConnected) {
      this.onDisconnect();
    }
  }

  async connect({ acceptAll = false } = {}) {
    if (!isWebBluetoothSupported()) {
      throw new Error("Web Bluetooth is not supported in this browser.");
    }
    if (this.busy) {
      throw new Error("A projector operation is already in progress.");
    }

    const requestOptions = acceptAll
      ? { acceptAllDevices: true, optionalServices: CANDIDATE_SERVICES }
      : { filters: [{ namePrefix: "smART" }], optionalServices: CANDIDATE_SERVICES };

    const device = await navigator.bluetooth.requestDevice(requestOptions);

    this.busy = true;
    try {
      if (this.device && this.device !== device) {
        await this._disconnectSilently();
      }

      const server = await device.gatt.connect();
      const characteristic = await this._findProjectorCharacteristic(server);
      if (!characteristic) {
        try {
          server.disconnect();
        } catch {
          // Ignore cleanup errors.
        }
        throw new Error("This Bluetooth device is not a compatible smART sketcher projector.");
      }

      const props = characteristic.properties;
      if (!props.writeWithoutResponse && !props.write) {
        try {
          server.disconnect();
        } catch {
          // Ignore cleanup errors.
        }
        throw new Error("The projector characteristic does not support image writes.");
      }

      this.device = device;
      this.server = server;
      this.characteristic = characteristic;
      this.useWriteWithoutResponse = Boolean(props.writeWithoutResponse);
      // Adding the same listener twice is a no-op, so reconnecting is safe.
      device.addEventListener("gattserverdisconnected", this._handleGattDisconnect);

      if (props.notify || props.indicate) {
        try {
          characteristic.addEventListener("characteristicvaluechanged", this._handleNotification);
          await characteristic.startNotifications();
        } catch {
          // Soft fallback: some devices still accept writes even if notify subscription fails.
        }
      }

      return { name: this.deviceName };
    } catch (error) {
      this._clearConnectionState();
      throw error;
    } finally {
      this.busy = false;
    }
  }

  async _findProjectorCharacteristic(server) {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      try {
        const characteristic = await service.getCharacteristic(PROJECTOR_CHARACTERISTIC_UUID);
        if (characteristic) return characteristic;
      } catch {
        // Characteristic not on this service; continue searching.
      }
    }
    return null;
  }

  async _disconnectSilently() {
    const device = this.device;
    const characteristic = this.characteristic;
    this._clearConnectionState();
    if (characteristic) {
      try {
        await characteristic.stopNotifications();
      } catch {
        // Ignore stopNotifications errors on disconnect.
      }
    }
    if (device && device.gatt && device.gatt.connected) {
      try {
        device.gatt.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
  }

  async disconnect() {
    if (this.busy) {
      throw new Error("Cancel the current transfer before disconnecting.");
    }
    await this._disconnectSilently();
  }

  async _writeBytes(bytes) {
    const characteristic = this.characteristic;
    if (!this.connected || !characteristic) {
      throw new Error("Projector is not connected.");
    }

    const writeOnce = async (withoutResponse) => {
      if (withoutResponse && typeof characteristic.writeValueWithoutResponse === "function") {
        return withTimeout(
          characteristic.writeValueWithoutResponse(bytes),
          WRITE_TIMEOUT_MS,
          "Projector did not respond in time.",
        );
      }
      if (typeof characteristic.writeValueWithResponse === "function") {
        return withTimeout(
          characteristic.writeValueWithResponse(bytes),
          WRITE_TIMEOUT_MS,
          "Projector did not respond in time.",
        );
      }
      return withTimeout(
        characteristic.writeValue(bytes),
        WRITE_TIMEOUT_MS,
        "Projector did not respond in time.",
      );
    };

    if (this.useWriteWithoutResponse && typeof characteristic.writeValueWithoutResponse === "function") {
      try {
        await writeOnce(true);
        return;
      } catch (error) {
        // A hung write is still pending, so a retry would be rejected too.
        if (error && error.name === "TimeoutError") {
          this._dropLink();
          throw error;
        }
        // Some Android devices with small ATT MTU reject 320-byte write-without-response;
        // fall back to write-with-response (BLE Long Write) if supported.
        if (!characteristic.properties || !characteristic.properties.write) {
          throw error;
        }
        this.useWriteWithoutResponse = false;
      }
    }

    try {
      await writeOnce(false);
    } catch (error) {
      if (error && error.name === "TimeoutError") this._dropLink();
      throw error;
    }
  }

  // Fires gattserverdisconnected, so the app can offer a clean reconnect.
  _dropLink() {
    if (this.device && this.device.gatt) {
      try {
        this.device.gatt.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
  }

  async _streamRgb565(commandBytes, dataBytes, chunkSize, { signal, onProgress } = {}) {
    if (!this.connected) {
      throw new Error("Connect the projector first.");
    }
    if (this.busy) {
      throw new Error("Another projector operation is already running.");
    }

    const totalChunks = Math.ceil(dataBytes.length / chunkSize);

    this.busy = true;
    let ackCount = 0;
    let stallSkips = 0;
    let sawAnyAck = false;
    let doneReceived = false;
    let fallbackMode = false;
    let carry = "";
    let wakeWaiter = null;
    let lastReported = 0;

    const notifyWaiter = () => {
      if (wakeWaiter) {
        const resolve = wakeWaiter;
        wakeWaiter = null;
        resolve();
      }
    };

    const waitForSignalOrTimeout = (timeoutMs) => {
      if (signal && signal.aborted) {
        return Promise.reject(createAbortError());
      }
      return new Promise((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          if (signal) signal.removeEventListener("abort", onAbort);
          if (wakeWaiter === onWake) wakeWaiter = null;
        };
        const onWake = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(true);
        };
        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(createAbortError());
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(false);
        }, timeoutMs);
        wakeWaiter = onWake;
        if (signal) {
          signal.addEventListener("abort", onAbort, { once: true });
        }
      });
    };

    const reportProgress = (completed) => {
      if (typeof onProgress === "function" && completed > lastReported) {
        lastReported = completed;
        onProgress(completed, totalChunks);
      }
    };

    this._transferDisconnectHook = notifyWaiter;
    this._transferNotificationHook = (dataView) => {
      const text = decodeAscii(dataView);
      if (!text) return;

      const combined = carry + text;
      let okHits = 0;
      let idx = 0;
      while ((idx = combined.indexOf("OK", idx)) !== -1) {
        okHits += 1;
        idx += 2;
      }
      if (combined.includes("Done")) {
        doneReceived = true;
      }

      // Preserve any trailing partial prefix of "OK" or "Done" across split packets.
      const tail = combined.slice(-3);
      if (tail.endsWith("Don")) carry = "Don";
      else if (tail.endsWith("Do")) carry = "Do";
      else if (tail.endsWith("D")) carry = "D";
      else if (tail.endsWith("O")) carry = "O";
      else carry = "";

      if (okHits > 0) {
        ackCount += okHits;
        sawAnyAck = true;
      }
      if (okHits > 0 || doneReceived) {
        notifyWaiter();
      }
    };

    try {
      if (signal && signal.aborted) {
        throw createAbortError();
      }
      await this._writeBytes(commandBytes);

      for (let chunk = 0; chunk < totalChunks; chunk += 1) {
        if (signal && signal.aborted) {
          throw createAbortError();
        }

        // Windowed OK-ACK flow control for writeWithoutResponse mode.
        while (
          this.useWriteWithoutResponse
          && !fallbackMode
          && (chunk - (ackCount + stallSkips)) >= MAX_IN_FLIGHT
        ) {
          if (!this.connected) {
            throw new Error("Projector disconnected during transfer.");
          }
          const waitMs = sawAnyAck ? ACK_STALL_TIMEOUT_MS : ACK_FALLBACK_MS;
          const woke = await waitForSignalOrTimeout(waitMs);
          if (!woke) {
            if (!sawAnyAck) {
              // No notifications arrived (e.g. startNotifications failed); pace manually.
              fallbackMode = true;
            } else {
              // Mid-stream missed/delayed OK: advance window without stalling every chunk.
              stallSkips += 1;
              if (stallSkips >= 3) {
                fallbackMode = true;
              }
            }
            break;
          }
        }

        const start = chunk * chunkSize;
        const end = Math.min(start + chunkSize, dataBytes.length);
        await this._writeBytes(dataBytes.subarray(start, end));

        const sentChunks = chunk + 1;
        if (sentChunks < totalChunks || !this.useWriteWithoutResponse || fallbackMode || doneReceived) {
          reportProgress(sentChunks);
        } else if (totalChunks > 1) {
          reportProgress(totalChunks - 1);
        }

        if (this.useWriteWithoutResponse && fallbackMode) {
          await sleepAbortable(FALLBACK_LINE_DELAY_MS, signal);
        }
      }

      // Wait briefly for the projector's final "Done" notification before resolving 100%.
      if (this.useWriteWithoutResponse && !fallbackMode && !doneReceived) {
        const doneDeadline = Date.now() + DONE_TIMEOUT_MS;
        while (this.useWriteWithoutResponse && !fallbackMode && !doneReceived && this.connected) {
          const remaining = doneDeadline - Date.now();
          if (remaining <= 0) break;
          const woke = await waitForSignalOrTimeout(remaining);
          if (!woke) break;
        }
      }

      if (this.connected || doneReceived || fallbackMode || !this.useWriteWithoutResponse) {
        reportProgress(totalChunks);
      }
    } finally {
      this._transferNotificationHook = null;
      this._transferDisconnectHook = null;
      this.busy = false;
    }
  }

  async sendImage(payload, { signal, onProgress } = {}) {
    if (!(payload instanceof Uint8Array) || payload.length !== RGB565_OUTPUT_BYTES) {
      throw new Error("Prepared picture payload is invalid.");
    }
    await this._streamRgb565(SEND_IMAGE_COMMAND, payload, RGB565_LINE_BYTES, {
      signal,
      onProgress,
    });
  }

  async sendPartialImage(rect, rectPayload, { signal, onProgress } = {}) {
    if (!rect || typeof rect !== "object") {
      throw new Error("Partial image rectangle is required.");
    }
    const { x, y, w, h } = rect;
    if (
      !Number.isInteger(x) || !Number.isInteger(y)
      || !Number.isInteger(w) || !Number.isInteger(h)
      || x < 0 || x >= NATIVE_WIDTH
      || y < 0 || y >= NATIVE_HEIGHT
      || w < 1 || w > NATIVE_WIDTH - x
      || h < 1 || h > NATIVE_HEIGHT - y
    ) {
      throw new Error(`Invalid partial image rectangle: (${x}, ${y}, ${w}, ${h}).`);
    }
    const expectedBytes = w * h * 2;
    if (!(rectPayload instanceof Uint8Array) || rectPayload.length !== expectedBytes) {
      throw new Error(`Invalid partial image payload length (expected ${expectedBytes} bytes).`);
    }

    const command = new Uint8Array([0x17, 0x00, 0x02, 0x00, x, y, w, h]);
    await this._streamRgb565(command, rectPayload, PARTIAL_CHUNK_BYTES, {
      signal,
      onProgress,
    });
  }

  async sendCommand(action) {
    const commandBytes = DEVICE_COMMANDS[action];
    if (!commandBytes) {
      throw new Error(`Unsupported projector action: ${action}`);
    }
    if (!this.connected) {
      throw new Error("Connect the projector first.");
    }
    if (this.busy) {
      throw new Error("Wait for the current transfer to finish.");
    }

    this.busy = true;
    try {
      await this._writeBytes(commandBytes);
    } finally {
      this.busy = false;
    }
  }

  async writeRaw(bytes) {
    if (!this.connected) {
      throw new Error("Connect the projector first.");
    }
    if (this.busy) {
      throw new Error("Wait for the current transfer to finish.");
    }
    this.busy = true;
    try {
      await this._writeBytes(bytes);
    } finally {
      this.busy = false;
    }
  }

  async getServicesSummary() {
    if (!this.connected || !this.server) {
      throw new Error("Connect the projector first.");
    }
    const services = await this.server.getPrimaryServices();
    const summary = [];
    for (const service of services) {
      const entry = { serviceUuid: service.uuid, characteristics: [] };
      try {
        const chars = await service.getCharacteristics();
        for (const ch of chars) {
          const p = ch.properties || {};
          const props = [];
          if (p.read) props.push("read");
          if (p.write) props.push("write");
          if (p.writeWithoutResponse) props.push("writeNoResp");
          if (p.notify) props.push("notify");
          if (p.indicate) props.push("indicate");
          entry.characteristics.push({ uuid: ch.uuid, properties: props });
        }
      } catch (err) {
        entry.error = (err && err.message) || String(err);
      }
      summary.push(entry);
    }
    return summary;
  }
}
