import { BleProjector, isWebBluetoothSupported } from "./ble-projector.js";
import { NATIVE_HEIGHT, NATIVE_WIDTH, prepareImageFromFile } from "./image-processor.js";

const STRINGS = {
  en: {
    pillConnecting: "Connecting…",
    pillConnected: "Connected",
    pillIdle: "Not connected",
    btnConnecting: "Connecting…",
    btnSwitch: "Switch Projector",
    btnConnect: "Connect Projector",
    connectIdle: "Keep the projector nearby, then tap Connect.",
    connectPopup: "Choose your projector in the Bluetooth popup…",
    connectOk: (name) => `Connected to ${name}.`,
    connectNone: "No projector selected. Turn it on nearby and try again.",
    connectBlocked: "Bluetooth permission was blocked by the browser.",
    connectFail: "Could not connect to projector.",
    disconnected: "Disconnected.",
    disconnectUnexpected: "Projector disconnected. Tap Connect to reconnect.",
    disconnectFail: "Could not disconnect cleanly.",
    sendAfterDisconnect: "Projector disconnected. Reconnect to send.",
    picturePreparing: "Preparing picture locally in your browser…",
    pictureInvalidType: "Please choose an image file (PNG, JPG, WEBP, GIF, or BMP).",
    pictureFail: "Could not prepare this picture.",
    sendReady: "Ready to send.",
    sendNeedProjector: "Picture is ready. Connect your projector to send.",
    sendInProgress: "Sending picture to projector…",
    sendDone: "Done! Put paper on the projector board and trace.",
    sendCancelled: "Send cancelled.",
    sendCancelling: "Cancelling…",
    sendFail: "Send failed. Stay close to the projector and try again.",
    actionIdle: "Connect the projector to use these buttons.",
    actionReady: "Ready.",
    actionSending: "Sending command…",
    actionSent: (label) => `${label} sent.`,
    actionFail: "Command failed.",
    actionLabels: { previous: "Previous", replay: "Replay", next: "Next" },
  },
  pl: {
    pillConnecting: "Łączenie…",
    pillConnected: "Połączony",
    pillIdle: "Niepołączony",
    btnConnecting: "Łączenie…",
    btnSwitch: "Zmień projektor",
    btnConnect: "Połącz projektor",
    connectIdle: "Trzymaj projektor blisko, a następnie dotknij Połącz.",
    connectPopup: "Wybierz projektor w oknie Bluetooth…",
    connectOk: (name) => `Połączono z: ${name}.`,
    connectNone: "Nie wybrano projektora. Włącz go w pobliżu i spróbuj ponownie.",
    connectBlocked: "Przeglądarka zablokowała uprawnienie Bluetooth.",
    connectFail: "Nie udało się połączyć z projektorem.",
    disconnected: "Rozłączono.",
    disconnectUnexpected: "Projektor został rozłączony. Dotknij Połącz, aby połączyć ponownie.",
    disconnectFail: "Nie udało się poprawnie rozłączyć.",
    sendAfterDisconnect: "Projektor rozłączony. Połącz ponownie, aby wysłać.",
    picturePreparing: "Przygotowywanie obrazka lokalnie w przeglądarce…",
    pictureInvalidType: "Wybierz plik graficzny (PNG, JPG, WEBP, GIF lub BMP).",
    pictureFail: "Nie udało się przygotować tego obrazka.",
    sendReady: "Gotowe do wysłania.",
    sendNeedProjector: "Obrazek jest gotowy. Połącz projektor, aby wysłać.",
    sendInProgress: "Wysyłanie obrazka do projektora…",
    sendDone: "Gotowe! Połóż kartkę i odrysowuj.",
    sendCancelled: "Wysyłanie anulowane.",
    sendCancelling: "Anulowanie…",
    sendFail: "Wysyłanie nie powiodło się. Podejdź bliżej projektora i spróbuj ponownie.",
    actionIdle: "Połącz projektor, aby używać tych przycisków.",
    actionReady: "Gotowe.",
    actionSending: "Wysyłanie polecenia…",
    actionSent: (label) => `Wysłano: ${label}.`,
    actionFail: "Polecenie nie powiodło się.",
    actionLabels: { previous: "Poprzedni", replay: "Powtórz", next: "Następny" },
  },
};

const lang = (document.documentElement.lang || "en").toLowerCase().startsWith("pl") ? "pl" : "en";
const t = STRINGS[lang];

const $ = (id) => document.getElementById(id);

const connectionPill = $("connection-pill");
const unsupportedBanner = $("unsupported-banner");
const stepConnectCard = $("step-connect-card");
const stepPictureCard = $("step-picture-card");
const stepSendCard = $("step-send-card");

const connectButton = $("connect-button");
const disconnectButton = $("disconnect-button");
const showAllBtButton = $("show-all-bt-button");
const connectStatus = $("connect-status");

const dropZone = $("drop-zone");
const fileInput = $("file-input");
const previewArea = $("preview-area");
const previewCanvas = $("preview-canvas");
const fileNameLabel = $("file-name");
const rotateButton = $("rotate-button");
const pictureStatus = $("picture-status");

const sendButton = $("send-button");
const cancelButton = $("cancel-button");
const progressWrap = $("progress-wrap");
const progressBar = $("progress-bar");
const progressPercent = $("progress-percent");
const sendStatus = $("send-status");

const actionButtons = [...document.querySelectorAll("[data-action]")];
const actionStatus = $("action-status");

let selectedFile = null;
let rotationTurns = 0;
let preparedPayload = null;
let transferAbortController = null;
let prepareToken = 0;
let connecting = false;
let transferring = false;
let commandBusy = false;
let lastSendDone = false;

const projector = new BleProjector({
  onDisconnect: () => {
    if (transferAbortController) {
      transferAbortController.abort();
    }
    connecting = false;
    transferring = false;
    commandBusy = false;
    lastSendDone = false;
    setStatus(connectStatus, t.disconnectUnexpected);
    if (preparedPayload) {
      setStatus(sendStatus, t.sendAfterDisconnect);
    }
    syncUi();
  },
});

function setStatus(element, text, tone = "neutral") {
  element.textContent = text || "";
  element.className = "helper-text";
  if (tone === "good") element.classList.add("helper-text--good");
  if (tone === "bad") element.classList.add("helper-text--bad");
}

function updatePill() {
  if (connecting) {
    connectionPill.textContent = t.pillConnecting;
    connectionPill.className = "status-pill status-pill--busy";
  } else if (projector.connected) {
    connectionPill.textContent = t.pillConnected;
    connectionPill.className = "status-pill status-pill--connected";
  } else {
    connectionPill.textContent = t.pillIdle;
    connectionPill.className = "status-pill status-pill--idle";
  }
}

function syncUi() {
  const supported = isWebBluetoothSupported();
  const connected = projector.connected;
  const busy = connecting || transferring || commandBusy;

  unsupportedBanner.classList.toggle("hidden", supported);
  updatePill();

  if (stepConnectCard) stepConnectCard.classList.toggle("is-done", connected);
  if (stepPictureCard) stepPictureCard.classList.toggle("is-done", Boolean(preparedPayload));
  if (stepSendCard) stepSendCard.classList.toggle("is-done", lastSendDone);

  connectButton.disabled = !supported || busy;
  connectButton.textContent = connecting
    ? t.btnConnecting
    : connected
      ? t.btnSwitch
      : t.btnConnect;
  disconnectButton.classList.toggle("hidden", !connected);
  disconnectButton.disabled = busy;
  showAllBtButton.disabled = !supported || busy;
  showAllBtButton.classList.toggle("hidden", connected);

  rotateButton.disabled = !selectedFile || transferring;
  fileInput.disabled = transferring;

  sendButton.disabled = !connected || !preparedPayload || busy;
  cancelButton.classList.toggle("hidden", !transferring);
  cancelButton.disabled = !transferring;

  actionButtons.forEach((button) => {
    button.disabled = !connected || busy;
  });

  if (!connected && !commandBusy) {
    setStatus(actionStatus, t.actionIdle);
  } else if (connected && !transferring && !commandBusy && actionStatus.textContent === t.actionIdle) {
    setStatus(actionStatus, t.actionReady);
  }
}

function renderPreview(previewRgba) {
  const ctx = previewCanvas.getContext("2d");
  if (!ctx) return;
  const imageData = new ImageData(previewRgba, NATIVE_WIDTH, NATIVE_HEIGHT);
  ctx.putImageData(imageData, 0, 0);
}

async function prepareCurrentImage() {
  if (!selectedFile) return;
  const token = ++prepareToken;
  preparedPayload = null;
  lastSendDone = false;
  setStatus(pictureStatus, t.picturePreparing);
  syncUi();

  try {
    const result = await prepareImageFromFile(selectedFile, rotationTurns);
    if (token !== prepareToken) return;
    preparedPayload = result.payload;
    renderPreview(result.previewRgba);
    dropZone.classList.add("hidden");
    previewArea.classList.remove("hidden");
    fileNameLabel.textContent = selectedFile.name;
    setStatus(pictureStatus, "");
    if (!transferring) {
      progressWrap.classList.add("hidden");
      setStatus(sendStatus, projector.connected ? t.sendReady : t.sendNeedProjector);
    }
  } catch (error) {
    if (token !== prepareToken) return;
    preparedPayload = null;
    // Don't leave the previous picture on screen as if it were this one.
    previewArea.classList.add("hidden");
    dropZone.classList.remove("hidden");
    setStatus(sendStatus, "");
    setStatus(pictureStatus, (error && error.message) || t.pictureFail, "bad");
  } finally {
    if (token === prepareToken) {
      syncUi();
    }
  }
}

function handleFileChoice(file) {
  if (!file || transferring) return;
  if (file.type && !file.type.startsWith("image/")) {
    setStatus(pictureStatus, t.pictureInvalidType, "bad");
    return;
  }
  selectedFile = file;
  rotationTurns = 0;
  prepareCurrentImage();
}

async function handleConnect({ acceptAll = false } = {}) {
  if (!isWebBluetoothSupported() || connecting || transferring) return;
  connecting = true;
  setStatus(connectStatus, t.connectPopup);
  syncUi();

  try {
    const info = await projector.connect({ acceptAll });
    setStatus(connectStatus, t.connectOk(info.name), "good");
    if (preparedPayload) {
      setStatus(sendStatus, t.sendReady);
    }
  } catch (error) {
    if (error && error.name === "NotFoundError") {
      setStatus(connectStatus, t.connectNone);
    } else if (error && error.name === "SecurityError") {
      setStatus(connectStatus, t.connectBlocked, "bad");
    } else {
      setStatus(connectStatus, (error && error.message) || t.connectFail, "bad");
    }
  } finally {
    connecting = false;
    syncUi();
  }
}

async function handleDisconnect() {
  if (!projector.connected || transferring) return;
  try {
    await projector.disconnect();
    lastSendDone = false;
    setStatus(connectStatus, t.disconnected);
  } catch (error) {
    setStatus(connectStatus, (error && error.message) || t.disconnectFail, "bad");
  } finally {
    syncUi();
  }
}

async function handleSend() {
  if (!projector.connected || !preparedPayload || transferring) return;
  transferring = true;
  lastSendDone = false;
  transferAbortController = new AbortController();
  progressWrap.classList.remove("hidden");
  progressBar.style.width = "0%";
  progressPercent.textContent = "0%";
  setStatus(sendStatus, t.sendInProgress);
  syncUi();

  try {
    await projector.sendImage(preparedPayload, {
      signal: transferAbortController.signal,
      onProgress: (line, total) => {
        const pct = Math.round((line / total) * 100);
        progressBar.style.width = `${pct}%`;
        progressPercent.textContent = `${pct}%`;
      },
    });
    progressBar.style.width = "100%";
    progressPercent.textContent = "100%";
    lastSendDone = true;
    setStatus(sendStatus, t.sendDone, "good");
  } catch (error) {
    if (!projector.connected) {
      // A dropped link aborts the transfer too; it was not cancelled by the user.
      setStatus(sendStatus, t.sendAfterDisconnect, "bad");
    } else if (error && error.name === "AbortError") {
      setStatus(sendStatus, t.sendCancelled);
    } else {
      setStatus(sendStatus, (error && error.message) || t.sendFail, "bad");
    }
  } finally {
    transferring = false;
    transferAbortController = null;
    syncUi();
  }
}

function handleCancel() {
  if (transferAbortController) {
    cancelButton.disabled = true;
    setStatus(sendStatus, t.sendCancelling);
    transferAbortController.abort();
  }
}

async function handleDeviceAction(action) {
  if (!projector.connected || transferring || commandBusy) return;
  commandBusy = true;
  setStatus(actionStatus, t.actionSending);
  syncUi();

  try {
    await projector.sendCommand(action);
    const label = t.actionLabels[action] || action;
    setStatus(actionStatus, t.actionSent(label), "good");
  } catch (error) {
    setStatus(actionStatus, (error && error.message) || t.actionFail, "bad");
  } finally {
    commandBusy = false;
    syncUi();
  }
}

connectButton.addEventListener("click", () => handleConnect({ acceptAll: false }));
showAllBtButton.addEventListener("click", () => handleConnect({ acceptAll: true }));
disconnectButton.addEventListener("click", handleDisconnect);

dropZone.addEventListener("click", (event) => {
  if (event.target !== fileInput && !event.target.closest("label")) {
    fileInput.click();
  }
});
dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});
["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragover");
  });
});
["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragover");
  });
});
// Accept drops anywhere. The drop zone is hidden once a picture is loaded, and
// the browser would otherwise leave the page to open the dropped file.
window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => {
  event.preventDefault();
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  handleFileChoice(file);
});

fileInput.addEventListener("change", (event) => {
  const file = event.target.files && event.target.files[0];
  handleFileChoice(file);
  event.target.value = ""; // so picking the same file again still fires
});

rotateButton.addEventListener("click", () => {
  if (!selectedFile || transferring) return;
  rotationTurns = (rotationTurns + 1) % 4;
  prepareCurrentImage();
});

sendButton.addEventListener("click", handleSend);
cancelButton.addEventListener("click", handleCancel);

actionButtons.forEach((button) => {
  button.addEventListener("click", () => handleDeviceAction(button.dataset.action));
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration is non-blocking.
    });
  });
}

syncUi();
