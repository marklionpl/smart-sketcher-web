import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { NATIVE_HEIGHT, NATIVE_WIDTH } from "../public/image-processor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const MANIFEST_JSON = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public", "library", "manifest.json"), "utf8"),
);
const SAMPLE_STEP_SVG = fs.readFileSync(
  path.join(ROOT, "public", "library", "steps", "dino-trex.svg"),
  "utf8",
);

class FakeClassList {
  constructor(initial = []) {
    this._set = new Set(initial);
  }

  add(...names) {
    for (const n of names) this._set.add(n);
  }

  remove(...names) {
    for (const n of names) this._set.delete(n);
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this._set.has(name)) {
        this._set.delete(name);
        return false;
      }
      this._set.add(name);
      return true;
    }
    if (force) this._set.add(name);
    else this._set.delete(name);
    return Boolean(force);
  }

  contains(name) {
    return this._set.has(name);
  }
}

class FakeElement {
  constructor(tagName = "div", { id = "", classes = [], attrs = {}, dataset = {} } = {}) {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.classList = new FakeClassList(classes);
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.disabled = false;
    this.open = false;
    this.style = {};
    this.dataset = { ...dataset };
    this._attrs = { ...attrs };
    this._listeners = new Map();
    this.children = [];
    this.width = NATIVE_WIDTH;
    this.height = NATIVE_HEIGHT;
  }

  setAttribute(name, value) {
    this._attrs[name] = String(value);
    if (name === "open") this.open = true;
  }

  getAttribute(name) {
    return this._attrs[name] ?? null;
  }

  removeAttribute(name) {
    delete this._attrs[name];
    if (name === "open") this.open = false;
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  appendChild(node) {
    this.children.push(node);
    return node;
  }

  focus() {}

  click() {
    this.dispatchEvent({ type: "click", target: this });
  }

  closest() {
    return null;
  }

  showModal() {
    this.open = true;
  }

  close() {
    this.open = false;
  }

  getContext() {
    return {
      fillStyle: "#ffffff",
      imageSmoothingEnabled: true,
      imageSmoothingQuality: "high",
      fillRect() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      drawImage() {},
      putImageData() {},
      getImageData() {
        return { data: new Uint8ClampedArray(NATIVE_WIDTH * NATIVE_HEIGHT * 4).fill(255) };
      },
    };
  }

  addEventListener(type, fn) {
    if (!this._listeners.has(type)) {
      this._listeners.set(type, new Set());
    }
    this._listeners.get(type).add(fn);
  }

  removeEventListener(type, fn) {
    const set = this._listeners.get(type);
    if (set) set.delete(fn);
  }

  dispatchEvent(event) {
    const evt = {
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      target: this,
      ...event,
    };
    const set = this._listeners.get(evt.type);
    if (set) {
      for (const fn of [...set]) {
        fn(evt);
      }
    }
    return evt;
  }
}

async function flushMicrotasks(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function waitFor(predicate, label = "condition", maxTicks = 50) {
  for (let i = 0; i < maxTicks; i += 1) {
    if (predicate()) return;
    await flushMicrotasks(2);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function mountApp({ lang = "en", versionJson = null } = {}) {
  const elementsById = new Map();
  const make = (id, tag = "div", opts = {}) => {
    const el = new FakeElement(tag, { id, ...opts });
    elementsById.set(id, el);
    return el;
  };

  make("connection-pill", "span");
  make("unsupported-banner", "div", { classes: ["hidden"] });
  make("step-connect-card", "section");
  make("step-picture-card", "section");
  make("step-send-card", "section");

  const connectButton = make("connect-button", "button");
  make("disconnect-button", "button", { classes: ["hidden"] });
  make("show-all-bt-button", "button");
  make("connect-status", "p");

  const tabUpload = make("tab-upload", "button", { dataset: { pickerTab: "upload" } });
  const tabLibrary = make("tab-library", "button", { dataset: { pickerTab: "library" } });
  const libraryPanel = make("library-panel", "div", { classes: ["hidden"] });
  const uploadPanel = make("upload-panel", "div");
  make("library-search", "input");
  make("category-strip", "div");
  const libraryGrid = make("library-grid", "div");
  make("library-empty", "p", { classes: ["hidden"] });
  make("save-offline-button", "button");
  make("offline-pack-status", "span");

  const dropZone = make("drop-zone", "div");
  const fileInput = make("file-input", "input");
  const previewArea = make("preview-area", "div", { classes: ["hidden"] });
  make("preview-canvas", "canvas");
  const fileName = make("file-name", "p");
  make("draw-mode-group", "div", { classes: ["hidden"] });
  const drawModeFull = new FakeElement("button", { dataset: { drawMode: "full" } });
  const drawModeSteps = new FakeElement("button", { dataset: { drawMode: "steps" } });
  make("step-preview-bar", "div", { classes: ["hidden"] });
  make("step-preview-prev", "button");
  make("step-preview-label", "span");
  make("step-preview-next", "button");
  make("style-controls", "div");
  const modeOrig = new FakeElement("button", { dataset: { mode: "original" } });
  const modeOut = new FakeElement("button", { dataset: { mode: "outline" } });
  const modeSketch = new FakeElement("button", { dataset: { mode: "sketch" } });
  make("strength-row", "div", { classes: ["hidden"] });
  make("strength-slider", "input");
  make("strength-value", "output");
  make("step-controls", "div", { classes: ["hidden"] });
  make("step-counter", "span");
  make("step-dots", "div");
  make("step-prev-button", "button");
  make("step-next-button", "button");
  make("kid-mode-button", "button");
  make("rotate-button", "button");
  make("back-to-library-button", "button", { classes: ["hidden"] });
  make("change-picture-label", "label");
  const pictureStatus = make("picture-status", "p");

  make("kid-mode-modal", "dialog");
  make("kid-mode-title", "h2");
  make("kid-mode-counter", "span");
  make("kid-sound-button", "button");
  make("kid-mode-close", "button");
  make("kid-mode-canvas", "canvas");
  make("kid-mode-dots", "div");
  const kidModeStatus = make("kid-mode-status", "p");
  make("kid-prev-button", "button");
  make("kid-next-button", "button");
  make("model-modal", "dialog");

  const sendButton = make("send-button", "button");
  const cancelButton = make("cancel-button", "button", { classes: ["hidden"] });
  const progressWrap = make("progress-wrap", "div", { classes: ["hidden"] });
  make("progress-bar", "div");
  make("progress-percent", "span");
  const sendStatus = make("send-status", "p");
  make("action-status", "p");
  const appVersion = make("app-version", "a", { classes: ["hidden"] });

  const selectorLists = {
    "[data-picker-tab]": [tabUpload, tabLibrary],
    "[data-draw-mode]": [drawModeFull, drawModeSteps],
    "[data-mode]": [modeOrig, modeOut, modeSketch],
    "[data-open-model-modal]": [],
    "[data-close-model-modal]": [],
    "[data-action]": [],
  };

  const docListeners = new Map();
  const winListeners = new Map();

  const documentMock = {
    documentElement: { lang, dataset: {} },
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    querySelectorAll(sel) {
      return selectorLists[sel] || [];
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
  };

  const windowMock = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    dispatchEvent(event) {
      const evt = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        ...event,
      };
      const set = winListeners.get(evt.type);
      if (set) {
        for (const fn of [...set]) {
          fn(evt);
        }
      }
      return evt;
    },
  };

  // Fake BLE device controlled by the test.
  const deviceListeners = new Map();
  const charListeners = new Map();
  let writeBehavior = async () => {};
  let gattConnected = false;

  const characteristic = {
    uuid: "0000ffe3-0000-1000-8000-00805f9b34fb",
    properties: { writeWithoutResponse: false, write: true, notify: true },
    async writeValueWithResponse(bytes) {
      return writeBehavior(bytes);
    },
    async startNotifications() {},
    async stopNotifications() {},
    addEventListener(type, fn) {
      if (!charListeners.has(type)) charListeners.set(type, new Set());
      charListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      const set = charListeners.get(type);
      if (set) set.delete(fn);
    },
  };

  const fakeDevice = {
    name: "smART sketcher 2.0",
    gatt: {
      get connected() {
        return gattConnected;
      },
      async connect() {
        gattConnected = true;
        return {
          async getPrimaryServices() {
            return [{
              async getCharacteristic() {
                return characteristic;
              },
            }];
          },
          disconnect() {
            gattConnected = false;
          },
        };
      },
      disconnect() {
        gattConnected = false;
        const set = deviceListeners.get("gattserverdisconnected");
        if (set) {
          for (const fn of [...set]) fn({ type: "gattserverdisconnected" });
        }
      },
    },
    addEventListener(type, fn) {
      if (!deviceListeners.has(type)) deviceListeners.set(type, new Set());
      deviceListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      const set = deviceListeners.get(type);
      if (set) set.delete(fn);
    },
  };

  let failLibraryImage = false;
  const fetchMock = async (url) => {
    if (url === "/version.json") {
      return versionJson
        ? { ok: true, status: 200, async json() { return versionJson; } }
        : { ok: false, status: 404 };
    }
    if (url === "/library/manifest.json") {
      return { ok: true, status: 200, async json() { return MANIFEST_JSON; } };
    }
    if (String(url).endsWith(".svg")) {
      return { ok: true, status: 200, async text() { return SAMPLE_STEP_SVG; } };
    }
    if (failLibraryImage) {
      return { ok: false, status: 500 };
    }
    return { ok: true, status: 200, async blob() { return { type: "image/webp", name: String(url) }; } };
  };

  globalThis.document = documentMock;
  globalThis.window = windowMock;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { bluetooth: { requestDevice: async () => fakeDevice } },
  });
  globalThis.ImageData = class ImageData {
    constructor(data, width, height) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  };
  globalThis.createImageBitmap = async (file) => {
    if (file && file.unreadable) {
      throw new Error("Cannot decode image");
    }
    return { width: 160, height: 128, close() {} };
  };
  globalThis.Image = class Image {
    set src(_v) {
      queueMicrotask(() => {
        if (this.onload) this.onload();
      });
    }
  };
  globalThis.URL.createObjectURL = () => "blob:test-image";
  globalThis.URL.revokeObjectURL = () => {};
  globalThis.fetch = fetchMock;

  // Fresh module instance per test via cache-busting query string.
  const nonce = `${Date.now()}-${Math.random()}`;
  await import(`../public/app.js?t=${nonce}`);
  await flushMicrotasks();

  return {
    elements: {
      connectButton,
      tabUpload,
      tabLibrary,
      libraryPanel,
      uploadPanel,
      libraryGrid,
      dropZone,
      fileInput,
      previewArea,
      fileName,
      drawModeSteps,
      pictureStatus,
      kidModeStatus,
      sendButton,
      cancelButton,
      progressWrap,
      sendStatus,
      appVersion,
    },
    window: windowMock,
    setWriteBehavior(fn) {
      writeBehavior = fn;
    },
    setFailLibraryImage(val) {
      failLibraryImage = val;
    },
    simulateDisconnect() {
      gattConnected = false;
      const set = deviceListeners.get("gattserverdisconnected");
      if (set) {
        for (const fn of [...set]) fn({ type: "gattserverdisconnected" });
      }
    },
  };
}

describe("app.js reliability fixes (PR #1 fixes 3-7)", () => {
  it("reports disconnect (not 'Send cancelled') in full & step modes, keeps user cancel working (fix 3)", async () => {
    const app = await mountApp({ lang: "en" });
    app.elements.connectButton.click();
    await waitFor(() => !app.elements.sendButton.disabled || app.elements.connectButton.textContent === "Switch Projector");

    // Pick a file and verify disconnect during full send.
    const goodFile = { name: "cat.png", type: "image/png" };
    app.elements.fileInput.dispatchEvent({ type: "change", target: { files: [goodFile], value: "C:\\cat.png" } });
    await waitFor(() => !app.elements.sendButton.disabled, "send button enabled");

    let releaseWrite;
    app.setWriteBehavior(() => new Promise((resolve) => {
      releaseWrite = resolve;
    }));
    app.elements.sendButton.click();
    await waitFor(() => Boolean(releaseWrite), "in-flight write");

    app.simulateDisconnect();
    releaseWrite();
    await flushMicrotasks();
    await waitFor(() => app.elements.sendStatus.textContent === "Projector disconnected. Reconnect to send.", "disconnect status");
    assert.notEqual(app.elements.sendStatus.textContent, "Send cancelled.");

    // Reconnect and test user-initiated cancel while still connected.
    app.elements.connectButton.click();
    await waitFor(() => !app.elements.sendButton.disabled, "reconnected send button");
    releaseWrite = null;
    app.elements.sendButton.click();
    await waitFor(() => Boolean(releaseWrite), "second in-flight write");
    app.elements.cancelButton.click();
    releaseWrite();
    await flushMicrotasks();
    await waitFor(() => app.elements.sendStatus.textContent === "Send cancelled.", "user cancel status");

    // Switch to a stepped library drawing & Step-by-Step mode and drop link mid-send.
    const trexCard = app.elements.libraryGrid.children.find((el) => el.dataset.drawingId === "dino-trex");
    assert.ok(trexCard, "expected dino-trex card in library grid");
    trexCard.click();
    await waitFor(() => !app.elements.previewArea.classList.contains("hidden"), "trex loaded");
    app.elements.drawModeSteps.click();
    await waitFor(() => !app.elements.sendButton.disabled, "step mode ready");

    releaseWrite = null;
    app.elements.sendButton.click();
    await waitFor(() => Boolean(releaseWrite), "step in-flight write");
    app.simulateDisconnect();
    releaseWrite();
    await flushMicrotasks();
    await waitFor(() => app.elements.sendStatus.textContent === "Projector disconnected. Reconnect to send.", "step disconnect status");
    assert.equal(app.elements.kidModeStatus.textContent, "Projector disconnected. Reconnect to send.");
  });

  it("blocks picture/tab changes during a send and re-enables them after (fix 4)", async () => {
    const app = await mountApp({ lang: "en" });
    app.elements.connectButton.click();
    await waitFor(() => app.elements.connectButton.textContent === "Switch Projector");

    const firstFile = { name: "first.png", type: "image/png" };
    app.elements.fileInput.dispatchEvent({ type: "change", target: { files: [firstFile], value: "first.png" } });
    await waitFor(() => app.elements.fileName.textContent === "first.png", "first loaded");

    let releaseWrite;
    let firstWrite = true;
    app.setWriteBehavior(() => {
      if (firstWrite) {
        firstWrite = false;
        return new Promise((resolve) => {
          releaseWrite = resolve;
        });
      }
      return Promise.resolve();
    });

    app.elements.sendButton.click();
    await waitFor(() => Boolean(releaseWrite), "transfer started");

    assert.equal(app.elements.fileInput.disabled, true);
    assert.equal(app.elements.tabUpload.disabled, true);
    assert.equal(app.elements.tabLibrary.disabled, true);

    const secondFile = { name: "second.png", type: "image/png" };
    app.window.dispatchEvent({ type: "drop", dataTransfer: { files: [secondFile] } });
    app.elements.tabLibrary.click();
    await flushMicrotasks();

    assert.equal(app.elements.fileName.textContent, "first.png", "must not swap picture mid-send");
    assert.equal(app.elements.libraryPanel.classList.contains("hidden"), true, "must not switch tabs mid-send");

    releaseWrite();
    await waitFor(() => app.elements.fileInput.disabled === false, "re-enabled after send");
    assert.equal(app.elements.tabUpload.disabled, false);
    assert.equal(app.elements.tabLibrary.disabled, false);
  });

  it("clears fileInput.value on change so the same file can be picked twice (fix 5)", async () => {
    const app = await mountApp({ lang: "en" });
    const fakeInput = { files: [{ name: "same.png", type: "image/png" }], value: "C:\\fakepath\\same.png" };
    app.elements.fileInput.dispatchEvent({ type: "change", target: fakeInput });
    assert.equal(fakeInput.value, "");
  });

  it("hides old preview and restores active panel when upload or library load fails (fix 6)", async () => {
    const app = await mountApp({ lang: "en" });

    // Load a valid upload first.
    app.elements.fileInput.dispatchEvent({ type: "change", target: { files: [{ name: "good.png", type: "image/png" }], value: "" } });
    await waitFor(() => !app.elements.previewArea.classList.contains("hidden"), "good upload preview shown");

    // Now fail with an unreadable image (both createImageBitmap and Image fallback throw).
    const origImage = globalThis.Image;
    globalThis.Image = class FailingImage {
      set src(_v) {
        queueMicrotask(() => {
          if (this.onerror) this.onerror(new Error("decode fail"));
        });
      }
    };
    try {
      app.elements.fileInput.dispatchEvent({
        type: "change",
        target: { files: [{ name: "bad.png", type: "image/png", unreadable: true }], value: "" },
      });
      await waitFor(() => app.elements.previewArea.classList.contains("hidden"), "preview hidden on bad upload");
    } finally {
      globalThis.Image = origImage;
    }

    assert.equal(app.elements.uploadPanel.classList.contains("hidden"), false);
    assert.equal(app.elements.dropZone.classList.contains("hidden"), false);
    assert.equal(app.elements.libraryPanel.classList.contains("hidden"), true);
    assert.equal(app.elements.sendStatus.textContent, "");
    assert.equal(app.elements.sendButton.disabled, true);
    assert.ok(app.elements.pictureStatus.textContent.length > 0);

    // Switch to library, load valid item, then fail another library item.
    app.elements.tabLibrary.click();
    const trexCard = app.elements.libraryGrid.children.find((el) => el.dataset.drawingId === "dino-trex");
    trexCard.click();
    await waitFor(() => !app.elements.previewArea.classList.contains("hidden"), "library preview shown");

    app.setFailLibraryImage(true);
    const lionCard = app.elements.libraryGrid.children.find((el) => el.dataset.drawingId === "wild-lion");
    lionCard.click();
    await waitFor(() => app.elements.previewArea.classList.contains("hidden"), "preview hidden on bad library item");

    assert.equal(app.elements.libraryPanel.classList.contains("hidden"), false);
    assert.equal(app.elements.uploadPanel.classList.contains("hidden"), true);
    assert.equal(app.elements.sendStatus.textContent, "");
  });

  it("accepts dropped pictures anywhere on window even after dropZone is hidden (fix 7)", async () => {
    const app = await mountApp({ lang: "en" });
    app.elements.fileInput.dispatchEvent({ type: "change", target: { files: [{ name: "first.png", type: "image/png" }], value: "" } });
    await waitFor(() => app.elements.dropZone.classList.contains("hidden"), "drop zone hidden");

    const dragoverEvent = app.window.dispatchEvent({ type: "dragover" });
    assert.equal(dragoverEvent.defaultPrevented, true);

    const dropEvent = app.window.dispatchEvent({
      type: "drop",
      dataTransfer: { files: [{ name: "dropped-second.png", type: "image/png" }] },
    });
    assert.equal(dropEvent.defaultPrevented, true);
    await waitFor(() => app.elements.fileName.textContent === "dropped-second.png", "second dropped file loaded");
  });

  it("reports Polish disconnect string on mid-send disconnect", async () => {
    const app = await mountApp({ lang: "pl" });
    app.elements.connectButton.click();
    await waitFor(() => app.elements.connectButton.textContent === "Zmień projektor");

    app.elements.fileInput.dispatchEvent({ type: "change", target: { files: [{ name: "kot.png", type: "image/png" }], value: "" } });
    await waitFor(() => !app.elements.sendButton.disabled, "PL send button enabled");

    let releaseWrite;
    app.setWriteBehavior(() => new Promise((resolve) => {
      releaseWrite = resolve;
    }));
    app.elements.sendButton.click();
    await waitFor(() => Boolean(releaseWrite), "PL write in flight");

    app.simulateDisconnect();
    releaseWrite();
    await flushMicrotasks();
    assert.equal(app.elements.sendStatus.textContent, "Projektor rozłączony. Połącz ponownie, aby wysłać.");
  });

  it("renders stamped production build version badge in EN and PL", async () => {
    const prodVersion = {
      version: "1.3.0",
      commit: "abc1234",
      commitFull: "abc1234".padEnd(40, "0"),
      branch: "main",
      builtAt: "2026-12-28T13:15:00Z",
    };

    const appEn = await mountApp({ lang: "en", versionJson: prodVersion });
    await waitFor(() => !appEn.elements.appVersion.classList.contains("hidden"), "EN version badge revealed");
    assert.equal(appEn.elements.appVersion.textContent, "v1.3.0 · abc1234");
    assert.equal(
      appEn.elements.appVersion.href,
      `https://github.com/marklionpl/smart-sketcher-web/commit/${prodVersion.commitFull}`,
    );
    assert.equal(appEn.elements.appVersion.title, "Built 2026-12-28T13:15:00Z (main)");
    assert.equal(globalThis.document.documentElement.dataset.appVersion, "v1.3.0 · abc1234");

    const appPl = await mountApp({ lang: "pl", versionJson: prodVersion });
    await waitFor(() => !appPl.elements.appVersion.classList.contains("hidden"), "PL version badge revealed");
    assert.equal(appPl.elements.appVersion.textContent, "v1.3.0 · abc1234");
    assert.equal(
      appPl.elements.appVersion.href,
      `https://github.com/marklionpl/smart-sketcher-web/commit/${prodVersion.commitFull}`,
    );
    assert.equal(appPl.elements.appVersion.title, "Zbudowano 2026-12-28T13:15:00Z (main)");
    assert.equal(globalThis.document.documentElement.dataset.appVersion, "v1.3.0 · abc1234");
  });

  it("renders dev baseline version badge with repo root URL and dev tooltip", async () => {
    const devVersion = {
      version: "1.3.0",
      commit: "dev",
      commitFull: "",
      branch: "local",
      builtAt: "",
    };

    const app = await mountApp({ lang: "en", versionJson: devVersion });
    await waitFor(() => !app.elements.appVersion.classList.contains("hidden"), "dev version badge revealed");
    assert.equal(app.elements.appVersion.textContent, "v1.3.0 · dev");
    assert.equal(app.elements.appVersion.href, "https://github.com/marklionpl/smart-sketcher-web");
    assert.equal(app.elements.appVersion.title, "Local development build");
    assert.equal(globalThis.document.documentElement.dataset.appVersion, "v1.3.0 · dev");
  });
});
