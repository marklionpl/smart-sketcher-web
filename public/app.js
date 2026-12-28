import {
  BleProjector,
  isWebBluetoothSupported,
  parseProjectorButtonEvent,
} from "./ble-projector.js";
import {
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  prepareImageFromFile,
  prepareImageFromUrl,
  processPreparedRgba,
} from "./image-processor.js";
import {
  fetchSteppedSvg,
  renderStepFrame,
} from "./step-renderer.js";

const LIBRARY_CACHE_NAME = "smart-sketcher-library-v1";
const BUTTON_DEBOUNCE_MS = 350;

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
    pictureUpdateFail: "Could not update image style.",
    modeLabels: { original: "Original", outline: "Outline", sketch: "Sketch" },
    strengthLabel: "Line strength",
    modalClose: "Close",
    libraryTab: (count) => `Ready Drawings (${count})`,
    categoryAll: "All",
    libraryEmpty: "No drawings match your search.",
    libraryLoadFail: "Could not load the drawing library right now.",
    difficultyLabels: { easy: "Easy", medium: "Medium", detailed: "Detailed" },
    stepsBadge: (count) => `${count} steps`,
    stepPreviewLabel: (step, total) => `Preview: Step ${step} of ${total}`,
    stepCounter: (step, total) => `Step ${step} of ${total}`,
    stepShortCounter: (step, total) => `${step} / ${total}`,
    sendFullBtn: "Send to Projector",
    sendStepBtn: (step) => `Send Step ${step} to Projector`,
    resendStepBtn: (step) => `Resend Step ${step}`,
    stepReady: "Ready!",
    stepNeedSend: "Tap Send in Step 4 to show on projector.",
    stepSending: "Sending step…",
    stepUpdated: (step, total) => `Step ${step} of ${total} sent!`,
    stepLoadFail: "Could not load step-by-step guide.",
    kidSoundOn: "Sound On",
    kidSoundOff: "Muted",
    saveOfflineBtn: (count, kb) => (kb ? `Save all ${count} for offline (~${kb} KB)` : `Save all ${count} for offline`),
    saveOfflineProgress: (done, total) => `Saving ${done}/${total}…`,
    saveOfflineDone: "Saved for offline ✓",
    saveOfflineDoneNote: "Available even in Airplane Mode.",
    saveOfflineFail: (failed) => `Could not save ${failed} drawing(s). Try again online.`,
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
    versionBuiltTooltip: (builtAt, branch) => `Built ${builtAt} (${branch})`,
    versionDevTooltip: "Local development build",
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
    pictureUpdateFail: "Nie udało się zmienić stylu obrazka.",
    modeLabels: { original: "Oryginał", outline: "Kontur", sketch: "Szkic" },
    strengthLabel: "Wyrazistość linii",
    modalClose: "Zamknij",
    libraryTab: (count) => `Gotowe rysunki (${count})`,
    categoryAll: "Wszystkie",
    libraryEmpty: "Brak rysunków pasujących do wyszukiwania.",
    libraryLoadFail: "Nie udało się teraz wczytać biblioteki rysunków.",
    difficultyLabels: { easy: "Łatwy", medium: "Średni", detailed: "Dokładny" },
    stepsBadge: (count) => `${count} kroków`,
    stepPreviewLabel: (step, total) => `Podgląd: Krok ${step} z ${total}`,
    stepCounter: (step, total) => `Krok ${step} z ${total}`,
    stepShortCounter: (step, total) => `${step} / ${total}`,
    sendFullBtn: "Wyślij do projektora",
    sendStepBtn: (step) => `Wyślij krok ${step} do projektora`,
    resendStepBtn: (step) => `Wyślij ponownie krok ${step}`,
    stepReady: "Gotowe!",
    stepNeedSend: "Naciśnij Wyślij w kroku 4, aby pokazać na projektorze.",
    stepSending: "Wysyłanie kroku…",
    stepUpdated: (step, total) => `Wysłano krok ${step} z ${total}!`,
    stepLoadFail: "Nie udało się wczytać kroków rysowania.",
    kidSoundOn: "Dźwięk wł.",
    kidSoundOff: "Wyciszony",
    saveOfflineBtn: (count, kb) => (kb ? `Zapisz ${count} offline (~${kb} KB)` : `Zapisz ${count} offline`),
    saveOfflineProgress: (done, total) => `Zapisywanie ${done}/${total}…`,
    saveOfflineDone: "Zapisano offline ✓",
    saveOfflineDoneNote: "Dostępne także w trybie samolotowym.",
    saveOfflineFail: (failed) => `Nie udało się zapisać ${failed} rysunku(ów). Spróbuj ponownie online.`,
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
    versionBuiltTooltip: (builtAt, branch) => `Zbudowano ${builtAt} (${branch})`,
    versionDevTooltip: "Lokalna wersja deweloperska",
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

const pickerTabButtons = [...document.querySelectorAll("[data-picker-tab]")];
const libraryTabButton = $("tab-library");
const libraryPanel = $("library-panel");
const uploadPanel = $("upload-panel");
const librarySearch = $("library-search");
const categoryStrip = $("category-strip");
const libraryGrid = $("library-grid");
const libraryEmpty = $("library-empty");
const saveOfflineButton = $("save-offline-button");
const offlinePackStatus = $("offline-pack-status");

const dropZone = $("drop-zone");
const fileInput = $("file-input");
const previewArea = $("preview-area");
const previewCanvas = $("preview-canvas");
const fileNameLabel = $("file-name");
const drawModeGroup = $("draw-mode-group");
const drawModeButtons = [...document.querySelectorAll("[data-draw-mode]")];
const stepPreviewBar = $("step-preview-bar");
const stepPreviewPrev = $("step-preview-prev");
const stepPreviewLabel = $("step-preview-label");
const stepPreviewNext = $("step-preview-next");
const styleControls = $("style-controls");
const modeButtons = [...document.querySelectorAll("[data-mode]")];
const strengthRow = $("strength-row");
const strengthSlider = $("strength-slider");
const strengthValue = $("strength-value");
const stepControls = $("step-controls");
const stepCounter = $("step-counter");
const stepDots = $("step-dots");
const stepPrevButton = $("step-prev-button");
const stepNextButton = $("step-next-button");
const kidModeButton = $("kid-mode-button");
const rotateButton = $("rotate-button");
const backToLibraryButton = $("back-to-library-button");
const changePictureLabel = $("change-picture-label");
const pictureStatus = $("picture-status");

const kidModeModal = $("kid-mode-modal");
const kidModeTitle = $("kid-mode-title");
const kidModeCounter = $("kid-mode-counter");
const kidSoundButton = $("kid-sound-button");
const kidModeClose = $("kid-mode-close");
const kidModeCanvas = $("kid-mode-canvas");
const kidModeDots = $("kid-mode-dots");
const kidModeStatus = $("kid-mode-status");
const kidPrevButton = $("kid-prev-button");
const kidNextButton = $("kid-next-button");

const modelModal = $("model-modal");
const openModelModalButtons = [...document.querySelectorAll("[data-open-model-modal]")];
const closeModelModalButtons = [...document.querySelectorAll("[data-close-model-modal]")];

const sendButton = $("send-button");
const cancelButton = $("cancel-button");
const progressWrap = $("progress-wrap");
const progressBar = $("progress-bar");
const progressPercent = $("progress-percent");
const sendStatus = $("send-status");

const actionButtons = [...document.querySelectorAll("[data-action]")];
const actionStatus = $("action-status");
const appVersionLink = $("app-version");

let selectedSource = null;
let libraryManifest = null;
let activeTab = "upload";
let activeCategory = "all";
let searchQuery = "";
let offlineSaving = false;
let offlineSaved = false;
let rotationTurns = 0;
let sourceRgba = null;
let imageMode = "original";
let lineStrength = 50;
let drawMode = "full";
let currentStepSvg = null;
let currentStep = 1;
let stepCount = 0;
let stepSessionActive = false;
let lastProjectedPayload = null;
let lastPreviewRgba = null;
let pendingStepAction = null;
let kidModeStatusMessage = "";
let lastHardwareButtonAt = 0;
let soundEnabled = true;
let audioCtx = null;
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
    stepSessionActive = false;
    lastProjectedPayload = null;
    pendingStepAction = null;
    setStatus(connectStatus, t.disconnectUnexpected);
    if (preparedPayload) {
      setStatus(sendStatus, t.sendAfterDisconnect);
    }
    syncUi();
  },
  onNotification: (value) => {
    const evt = parseProjectorButtonEvent(value);
    if (!evt || !isStepModeActive()) return;
    const now = Date.now();
    if (now - lastHardwareButtonAt < BUTTON_DEBOUNCE_MS) return;
    lastHardwareButtonAt = now;
    triggerStepAction(evt.action);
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

  const steppedAvailable = isSteppedItemSelected();
  const inStepMode = isStepModeActive();

  if (drawModeGroup) {
    drawModeGroup.classList.toggle("hidden", !steppedAvailable);
  }
  drawModeButtons.forEach((button) => {
    const active = button.dataset.drawMode === drawMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    button.disabled = !steppedAvailable || transferring;
  });

  if (stepPreviewBar) {
    stepPreviewBar.classList.toggle("hidden", !inStepMode);
  }
  if (styleControls) {
    styleControls.classList.toggle("hidden", inStepMode);
  }
  if (stepControls) {
    stepControls.classList.toggle("hidden", !inStepMode);
  }

  const hasSource = Boolean(sourceRgba);
  modeButtons.forEach((button) => {
    const active = button.dataset.mode === imageMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    button.disabled = !hasSource || transferring;
  });

  const showStrength = imageMode === "outline" || imageMode === "sketch";
  if (strengthRow) strengthRow.classList.toggle("hidden", !showStrength);
  if (strengthSlider) {
    strengthSlider.value = String(lineStrength);
    strengthSlider.disabled = !hasSource || transferring;
  }
  if (strengthValue) {
    strengthValue.textContent = String(lineStrength);
  }

  if (inStepMode && stepCount > 0) {
    if (stepPreviewLabel) stepPreviewLabel.textContent = t.stepPreviewLabel(currentStep, stepCount);
    if (stepCounter) stepCounter.textContent = t.stepCounter(currentStep, stepCount);
    if (kidModeCounter) kidModeCounter.textContent = t.stepShortCounter(currentStep, stepCount);
    if (kidModeTitle && selectedSource && selectedSource.type === "library") {
      kidModeTitle.textContent = localizedText(selectedSource.item.title, selectedSource.item.id);
    }
    renderStepDots(stepDots, currentStep, stepCount);
    renderStepDots(kidModeDots, currentStep, stepCount);

    const disablePrev = currentStep <= 1;
    const disableNext = currentStep >= stepCount;
    if (stepPreviewPrev) stepPreviewPrev.disabled = disablePrev || transferring;
    if (stepPreviewNext) stepPreviewNext.disabled = disableNext || transferring;
    if (stepPrevButton) stepPrevButton.disabled = disablePrev;
    if (stepNextButton) stepNextButton.disabled = disableNext;
    if (kidPrevButton) kidPrevButton.disabled = disablePrev;
    if (kidNextButton) kidNextButton.disabled = disableNext;
    if (kidModeButton) kidModeButton.disabled = !preparedPayload;
    if (kidModeStatus && !transferring) {
      kidModeStatus.textContent = kidModeStatusMessage
        || (connected
          ? (stepSessionActive ? t.stepReady : t.stepNeedSend)
          : t.stepNeedSend);
    }
    sendButton.textContent = (lastSendDone && stepSessionActive)
      ? t.resendStepBtn(currentStep)
      : t.sendStepBtn(currentStep);
  } else {
    sendButton.textContent = t.sendFullBtn;
  }
  if (kidSoundButton) {
    kidSoundButton.textContent = soundEnabled ? t.kidSoundOn : t.kidSoundOff;
    kidSoundButton.setAttribute("aria-pressed", String(soundEnabled));
  }

  rotateButton.disabled = !selectedSource || transferring;
  fileInput.disabled = transferring;
  pickerTabButtons.forEach((button) => {
    button.disabled = transferring;
  });
  if (backToLibraryButton) {
    backToLibraryButton.classList.toggle("hidden", !selectedSource || selectedSource.type !== "library");
    backToLibraryButton.disabled = transferring;
  }
  if (changePictureLabel) {
    changePictureLabel.classList.toggle("hidden", Boolean(selectedSource && selectedSource.type === "library"));
  }
  if (saveOfflineButton && libraryManifest) {
    const count = libraryManifest.items.length;
    const kb = libraryManifest.packSizeBytes > 0
      ? Math.max(1, Math.round(libraryManifest.packSizeBytes / 1024))
      : 0;
    if (offlineSaved) {
      saveOfflineButton.textContent = t.saveOfflineDone;
      saveOfflineButton.disabled = true;
    } else if (!offlineSaving) {
      saveOfflineButton.textContent = t.saveOfflineBtn(count, kb);
      saveOfflineButton.disabled = false;
    }
  }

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

function isSteppedItemSelected() {
  return Boolean(
    selectedSource
    && selectedSource.type === "library"
    && selectedSource.item
    && selectedSource.item.stepsSrc
    && selectedSource.item.stepCount > 0,
  );
}

function isStepModeActive() {
  return drawMode === "steps" && isSteppedItemSelected();
}

function renderStepDots(container, step, total) {
  if (!container) return;
  container.textContent = "";
  for (let i = 1; i <= total; i += 1) {
    const dot = document.createElement("span");
    dot.className = "step-dot";
    if (i < step) dot.classList.add("is-done");
    if (i === step) dot.classList.add("is-active");
    container.appendChild(dot);
  }
}

function playStepChime(direction = "next") {
  if (!soundEnabled) return;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  try {
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = direction === "previous" ? 440 : 620;
    const now = audioCtx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch {
    // Web Audio is optional.
  }
}

function renderCanvasRgba(canvas, previewRgba) {
  if (!canvas || !previewRgba) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const imageData = new ImageData(previewRgba, NATIVE_WIDTH, NATIVE_HEIGHT);
  ctx.putImageData(imageData, 0, 0);
}

function renderPreview(previewRgba) {
  lastPreviewRgba = previewRgba;
  renderCanvasRgba(previewCanvas, previewRgba);
  renderCanvasRgba(kidModeCanvas, previewRgba);
}

function localizedText(value, fallback = "") {
  if (!value) return fallback;
  if (typeof value === "string") return value;
  return value[lang] || value.en || value.pl || fallback;
}

function setActiveTab(tab, { revealPanel = true } = {}) {
  activeTab = tab === "upload" ? "upload" : "library";
  pickerTabButtons.forEach((button) => {
    const selected = button.dataset.pickerTab === activeTab;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
  });
  if (revealPanel) {
    previewArea.classList.add("hidden");
    if (libraryPanel) libraryPanel.classList.toggle("hidden", activeTab !== "library");
    if (uploadPanel) uploadPanel.classList.toggle("hidden", activeTab !== "upload");
    if (activeTab === "upload") dropZone.classList.remove("hidden");
    setStatus(pictureStatus, "");
  }
}

function getItemTagsText(item) {
  if (!item || !item.tags) return "";
  if (Array.isArray(item.tags)) return item.tags.join(" ");
  const enTags = Array.isArray(item.tags.en) ? item.tags.en : [];
  const plTags = Array.isArray(item.tags.pl) ? item.tags.pl : [];
  return [...enTags, ...plTags].join(" ");
}

function renderCategories() {
  if (!categoryStrip || !libraryManifest) return;
  categoryStrip.textContent = "";

  const entries = [
    { id: "all", label: t.categoryAll },
    ...libraryManifest.categories.map((cat) => ({
      id: cat.id,
      label: localizedText(cat.title || cat.name || cat.label, cat.id),
    })),
  ];

  entries.forEach((entry) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "category-chip";
    if (activeCategory === entry.id) chip.classList.add("is-active");
    chip.textContent = entry.label;
    chip.setAttribute("aria-pressed", String(activeCategory === entry.id));
    chip.addEventListener("click", () => {
      activeCategory = entry.id;
      renderCategories();
      renderLibraryGrid();
    });
    categoryStrip.appendChild(chip);
  });
}

function renderLibraryGrid() {
  if (!libraryGrid || !libraryManifest) return;
  const query = searchQuery.trim().toLowerCase();
  const filtered = libraryManifest.items.filter((item) => {
    if (activeCategory !== "all" && item.category !== activeCategory) return false;
    if (!query) return true;
    const titleEn = (item.title && item.title.en) || "";
    const titlePl = (item.title && item.title.pl) || "";
    const haystack = `${titleEn} ${titlePl} ${getItemTagsText(item)}`.toLowerCase();
    return haystack.includes(query);
  });

  libraryGrid.textContent = "";
  const selectedId = selectedSource && selectedSource.type === "library"
    ? selectedSource.item.id
    : null;

  filtered.forEach((item) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "drawing-card";
    if (item.id === selectedId) card.classList.add("is-selected");
    card.dataset.drawingId = item.id;

    const img = document.createElement("img");
    img.className = "drawing-card__thumb";
    img.src = item.thumb || item.src;
    img.alt = localizedText(item.title, item.id);
    img.width = 160;
    img.height = 128;
    img.loading = "lazy";
    img.decoding = "async";

    const title = document.createElement("span");
    title.className = "drawing-card__title";
    title.textContent = localizedText(item.title, item.id);

    const meta = document.createElement("span");
    meta.className = "drawing-card__meta";
    const difficulty = item.difficulty || "easy";
    const dot = document.createElement("span");
    dot.className = `difficulty-dot difficulty-dot--${difficulty}`;
    dot.setAttribute("aria-hidden", "true");
    const diffLabel = document.createElement("span");
    diffLabel.textContent = t.difficultyLabels[difficulty] || difficulty;
    meta.append(dot, diffLabel);

    card.append(img, title);
    if (item.stepsSrc && item.stepCount > 0) {
      const stepBadge = document.createElement("span");
      stepBadge.className = "step-chip";
      stepBadge.textContent = t.stepsBadge(item.stepCount);
      card.append(stepBadge);
    }
    card.append(meta);
    card.addEventListener("click", () => handleLibraryChoice(item));
    libraryGrid.appendChild(card);
  });

  if (libraryEmpty) {
    libraryEmpty.textContent = t.libraryEmpty;
    libraryEmpty.classList.toggle("hidden", filtered.length > 0);
  }
}

function getOfflinePackUrls() {
  if (!libraryManifest) return [];
  const urls = ["/library/manifest.json"];
  libraryManifest.items.forEach((item) => {
    if (item.src) urls.push(item.src);
    if (item.stepsSrc) urls.push(item.stepsSrc);
  });
  return [...new Set(urls)];
}

async function checkOfflinePackStatus() {
  if (!libraryManifest || !("caches" in window)) return;
  try {
    const cache = await caches.open(LIBRARY_CACHE_NAME);
    const urls = getOfflinePackUrls();
    const checks = await Promise.all(urls.map((url) => cache.match(url)));
    offlineSaved = urls.length > 0 && checks.every(Boolean);
    if (offlinePackStatus) {
      offlinePackStatus.textContent = offlineSaved ? t.saveOfflineDoneNote : "";
    }
    syncUi();
  } catch {
    // Ignore cache inspection errors.
  }
}

async function loadLibraryManifest() {
  if (!libraryGrid) return;
  try {
    const response = await fetch("/library/manifest.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.categories)) {
      throw new Error("Invalid manifest format");
    }
    libraryManifest = data;
    if (libraryTabButton) {
      libraryTabButton.textContent = t.libraryTab(data.items.length);
    }
    renderCategories();
    renderLibraryGrid();
    syncUi();
    checkOfflinePackStatus();
  } catch {
    if (libraryEmpty) {
      libraryEmpty.textContent = t.libraryLoadFail;
      libraryEmpty.classList.remove("hidden");
    }
  }
}

async function cacheUrlsDirectly(urls, onProgress) {
  const cache = await caches.open(LIBRARY_CACHE_NAME);
  let done = 0;
  let failed = 0;
  for (const url of urls) {
    try {
      const existing = await cache.match(url);
      if (!existing) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await cache.put(url, res);
      }
    } catch {
      failed += 1;
    }
    done += 1;
    if (onProgress) onProgress(done, urls.length);
  }
  return { cached: urls.length - failed, total: urls.length, failed };
}

function sendCacheUrlsToSw(worker, urls, onProgress) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      reject(new Error("SW cache timeout"));
    }, 30000);
    channel.port1.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === "CACHE_PROGRESS" && onProgress) {
        onProgress(msg.done, msg.total);
      } else if (msg.type === "CACHE_DONE") {
        clearTimeout(timer);
        resolve(msg);
      }
    };
    worker.postMessage({ type: "CACHE_URLS", urls }, [channel.port2]);
  });
}

async function handleSaveOfflinePack() {
  if (!libraryManifest || offlineSaving || offlineSaved) return;
  offlineSaving = true;
  const uniqueUrls = getOfflinePackUrls();
  if (saveOfflineButton) {
    saveOfflineButton.disabled = true;
    saveOfflineButton.textContent = t.saveOfflineProgress(0, uniqueUrls.length);
  }
  if (offlinePackStatus) offlinePackStatus.textContent = "";

  const onProgress = (done, total) => {
    if (saveOfflineButton) {
      saveOfflineButton.textContent = t.saveOfflineProgress(done, total);
    }
  };

  try {
    let result = null;
    if ("serviceWorker" in navigator) {
      let worker = navigator.serviceWorker.controller;
      if (!worker) {
        const reg = await navigator.serviceWorker.getRegistration();
        worker = reg && reg.active;
      }
      if (worker) {
        try {
          result = await sendCacheUrlsToSw(worker, uniqueUrls, onProgress);
        } catch {
          result = null;
        }
      }
    }
    if (!result) {
      result = await cacheUrlsDirectly(uniqueUrls, onProgress);
    }

    if (result.failed === 0) {
      offlineSaved = true;
      if (offlinePackStatus) offlinePackStatus.textContent = t.saveOfflineDoneNote;
    } else if (offlinePackStatus) {
      offlinePackStatus.textContent = t.saveOfflineFail(result.failed);
    }
  } catch {
    if (offlinePackStatus) offlinePackStatus.textContent = t.saveOfflineFail(uniqueUrls.length);
  } finally {
    offlineSaving = false;
    syncUi();
  }
}

async function prepareCurrentImage({ autoSendStep = false, forceFullSend = false } = {}) {
  if (!selectedSource) return;
  const token = ++prepareToken;
  preparedPayload = null;
  lastSendDone = false;
  kidModeStatusMessage = "";
  if (!isStepModeActive()) {
    sourceRgba = null;
  }
  setStatus(pictureStatus, t.picturePreparing);
  syncUi();

  try {
    let result;
    if (isStepModeActive()) {
      if (!currentStepSvg) {
        currentStepSvg = await fetchSteppedSvg(selectedSource.item.stepsSrc);
      }
      if (token !== prepareToken) return;
      result = await renderStepFrame(currentStepSvg, currentStep, rotationTurns);
      if (token !== prepareToken) return;
      stepCount = result.stepCount;
      currentStep = Math.min(Math.max(1, currentStep), stepCount);
      preparedPayload = result.payload;
    } else {
      const options = { mode: imageMode, strength: lineStrength };
      result = selectedSource.type === "library"
        ? await prepareImageFromUrl(selectedSource.item.src, rotationTurns, options)
        : await prepareImageFromFile(selectedSource.file, rotationTurns, options);
      if (token !== prepareToken) return;
      sourceRgba = result.sourceRgba;
      preparedPayload = result.payload;
    }
    renderPreview(result.previewRgba);
    if (libraryPanel) libraryPanel.classList.add("hidden");
    if (uploadPanel) uploadPanel.classList.add("hidden");
    dropZone.classList.add("hidden");
    previewArea.classList.remove("hidden");
    fileNameLabel.textContent = selectedSource.type === "library"
      ? localizedText(selectedSource.item.title, selectedSource.item.id)
      : selectedSource.file.name;
    setStatus(pictureStatus, "");
    if (!transferring) {
      progressWrap.classList.add("hidden");
      setStatus(sendStatus, projector.connected ? t.sendReady : t.sendNeedProjector);
    }
    if (autoSendStep && isStepModeActive() && projector.connected) {
      syncUi();
      await sendCurrentStep({ forceFull: forceFullSend });
      return;
    }
  } catch (error) {
    if (token !== prepareToken) return;
    if (!isStepModeActive()) sourceRgba = null;
    preparedPayload = null;
    lastPreviewRgba = null;
    // Don't leave the previous picture on screen as if it were this one.
    previewArea.classList.add("hidden");
    if (libraryPanel) libraryPanel.classList.toggle("hidden", activeTab !== "library");
    if (uploadPanel) uploadPanel.classList.toggle("hidden", activeTab !== "upload");
    if (activeTab === "upload") dropZone.classList.remove("hidden");
    progressWrap.classList.add("hidden");
    setStatus(sendStatus, "");
    const fallbackMsg = isStepModeActive() ? t.stepLoadFail : t.pictureFail;
    setStatus(pictureStatus, (error && error.message) || fallbackMsg, "bad");
  } finally {
    if (token === prepareToken) {
      syncUi();
    }
  }
}

async function sendCurrentStep({ forceFull = false } = {}) {
  if (!projector.connected || !preparedPayload || transferring) return;
  const payloadToSend = preparedPayload;
  transferring = true;
  lastSendDone = false;
  transferAbortController = new AbortController();
  progressWrap.classList.remove("hidden");
  progressBar.style.width = "0%";
  progressPercent.textContent = "0%";
  setStatus(sendStatus, t.stepSending);
  kidModeStatusMessage = "";
  if (kidModeStatus) kidModeStatus.textContent = t.stepSending;
  syncUi();

  try {
    const opts = {
      signal: transferAbortController.signal,
      onProgress: (line, total) => {
        const pct = total > 0 ? Math.round((line / total) * 100) : 0;
        progressBar.style.width = `${pct}%`;
        progressPercent.textContent = `${pct}%`;
      },
    };
    await projector.sendImage(payloadToSend, opts);
    progressBar.style.width = "100%";
    progressPercent.textContent = "100%";
    lastSendDone = true;
    lastProjectedPayload = payloadToSend;
    stepSessionActive = true;
    const sentMsg = isStepModeActive()
      ? t.stepUpdated(currentStep, stepCount)
      : t.sendDone;
    setStatus(sendStatus, sentMsg, "good");
    if (kidModeStatus) kidModeStatus.textContent = t.stepReady;
  } catch (error) {
    if (!projector.connected) {
      // A dropped link aborts the transfer too; it was not cancelled by the user.
      kidModeStatusMessage = t.sendAfterDisconnect;
      setStatus(sendStatus, t.sendAfterDisconnect, "bad");
      if (kidModeStatus) kidModeStatus.textContent = t.sendAfterDisconnect;
    } else if (error && error.name === "AbortError") {
      kidModeStatusMessage = t.sendCancelled;
      setStatus(sendStatus, t.sendCancelled);
      if (kidModeStatus) kidModeStatus.textContent = t.sendCancelled;
    } else {
      const msg = (error && error.message) || t.sendFail;
      kidModeStatusMessage = msg;
      setStatus(sendStatus, msg, "bad");
      if (kidModeStatus) kidModeStatus.textContent = msg;
    }
  } finally {
    transferring = false;
    transferAbortController = null;
    syncUi();
    if (pendingStepAction) {
      const queued = pendingStepAction;
      pendingStepAction = null;
      triggerStepAction(queued);
    }
  }
}

async function triggerStepAction(action) {
  if (!isStepModeActive()) return;
  if (transferring) {
    pendingStepAction = action;
    return;
  }
  const total = stepCount || (selectedSource.item && selectedSource.item.stepCount) || 5;
  if (action === "next") {
    if (currentStep >= total) return;
    currentStep += 1;
    playStepChime("next");
    await prepareCurrentImage({ autoSendStep: true, forceFullSend: false });
  } else if (action === "previous") {
    if (currentStep <= 1) return;
    currentStep -= 1;
    playStepChime("previous");
    await prepareCurrentImage({ autoSendStep: true, forceFullSend: false });
  } else if (action === "replay") {
    playStepChime("next");
    if (stepSessionActive && projector.connected) {
      await sendCurrentStep({ forceFull: true });
    }
  }
}

function handleDrawModeChange(nextMode) {
  if (!isSteppedItemSelected() || transferring) return;
  if (nextMode !== "full" && nextMode !== "steps") return;
  if (nextMode === drawMode) return;
  drawMode = nextMode;
  stepSessionActive = false;
  lastProjectedPayload = null;
  pendingStepAction = null;
  kidModeStatusMessage = "";
  if (drawMode === "steps") {
    currentStep = 1;
    stepCount = selectedSource.item.stepCount;
    currentStepSvg = null;
  }
  prepareCurrentImage();
}

async function previewStepOffset(delta) {
  if (!isStepModeActive() || transferring) return;
  const total = stepCount || (selectedSource.item && selectedSource.item.stepCount) || 5;
  const targetStep = Math.min(Math.max(1, currentStep + delta), total);
  if (targetStep === currentStep) return;
  currentStep = targetStep;
  stepSessionActive = false;
  lastSendDone = false;
  await prepareCurrentImage({ autoSendStep: false });
}

function openKidMode() {
  if (!isStepModeActive() || !kidModeModal) return;
  renderCanvasRgba(kidModeCanvas, lastPreviewRgba);
  syncUi();
  if (typeof kidModeModal.showModal === "function") {
    if (!kidModeModal.open) kidModeModal.showModal();
  } else {
    kidModeModal.setAttribute("open", "");
  }
  if (kidNextButton && !kidNextButton.disabled) {
    kidNextButton.focus();
  } else if (kidPrevButton && !kidPrevButton.disabled) {
    kidPrevButton.focus();
  } else if (typeof kidModeModal.focus === "function") {
    kidModeModal.focus();
  }
  if (projector.connected && !stepSessionActive && !transferring) {
    sendCurrentStep();
  }
}

function closeKidMode() {
  if (!kidModeModal) return;
  if (typeof kidModeModal.close === "function") {
    if (kidModeModal.open) kidModeModal.close();
  } else {
    kidModeModal.removeAttribute("open");
  }
}

function reprocessCachedImage() {
  if (!sourceRgba || transferring) return;
  try {
    const result = processPreparedRgba(sourceRgba, {
      mode: imageMode,
      strength: lineStrength,
    });
    preparedPayload = result.payload;
    lastSendDone = false;
    stepSessionActive = false;
    lastProjectedPayload = null;
    renderPreview(result.previewRgba);
    setStatus(pictureStatus, "");
    progressWrap.classList.add("hidden");
    setStatus(sendStatus, projector.connected ? t.sendReady : t.sendNeedProjector);
  } catch (error) {
    setStatus(pictureStatus, (error && error.message) || t.pictureUpdateFail, "bad");
  }
  syncUi();
}

function handleLibraryChoice(item) {
  if (!item || transferring) return;
  setActiveTab("library", { revealPanel: false });
  selectedSource = { type: "library", item };
  rotationTurns = 0;
  imageMode = "outline";
  lineStrength = 50;
  drawMode = "full";
  currentStepSvg = null;
  currentStep = 1;
  stepCount = item.stepCount || 0;
  stepSessionActive = false;
  lastProjectedPayload = null;
  pendingStepAction = null;
  kidModeStatusMessage = "";
  renderLibraryGrid();
  prepareCurrentImage();
}

function handleFileChoice(file) {
  if (!file || transferring) return;
  if (file.type && !file.type.startsWith("image/")) {
    setStatus(pictureStatus, t.pictureInvalidType, "bad");
    return;
  }
  setActiveTab("upload", { revealPanel: false });
  selectedSource = { type: "upload", file };
  rotationTurns = 0;
  imageMode = "original";
  lineStrength = 50;
  drawMode = "full";
  currentStepSvg = null;
  currentStep = 1;
  stepCount = 0;
  stepSessionActive = false;
  lastProjectedPayload = null;
  pendingStepAction = null;
  kidModeStatusMessage = "";
  renderLibraryGrid();
  prepareCurrentImage();
}

async function handleConnect({ acceptAll = false } = {}) {
  if (!isWebBluetoothSupported() || connecting || transferring) return;
  connecting = true;
  setStatus(connectStatus, t.connectPopup);
  syncUi();

  try {
    const info = await projector.connect({ acceptAll });
    kidModeStatusMessage = "";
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
    kidModeStatusMessage = "";
    setStatus(connectStatus, t.disconnected);
  } catch (error) {
    setStatus(connectStatus, (error && error.message) || t.disconnectFail, "bad");
  } finally {
    syncUi();
  }
}

async function handleSend() {
  if (!projector.connected || !preparedPayload || transferring) return;
  if (isStepModeActive()) {
    await sendCurrentStep({ forceFull: true });
    return;
  }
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
    lastProjectedPayload = preparedPayload;
    stepSessionActive = false;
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

modeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const nextMode = button.dataset.mode;
    if (!nextMode || nextMode === imageMode || !sourceRgba || transferring) return;
    imageMode = nextMode;
    reprocessCachedImage();
  });
});

if (strengthSlider) {
  strengthSlider.addEventListener("input", () => {
    if (!sourceRgba || transferring) return;
    const nextStrength = Number(strengthSlider.value);
    if (!Number.isFinite(nextStrength)) return;
    lineStrength = Math.max(0, Math.min(100, Math.round(nextStrength)));
    if (strengthValue) strengthValue.textContent = String(lineStrength);
    reprocessCachedImage();
  });
}

pickerTabButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const tab = button.dataset.pickerTab;
    if (!tab || transferring) return;
    setActiveTab(tab, { revealPanel: true });
  });
});

if (librarySearch) {
  librarySearch.addEventListener("input", () => {
    searchQuery = librarySearch.value || "";
    renderLibraryGrid();
  });
}

if (saveOfflineButton) {
  saveOfflineButton.addEventListener("click", handleSaveOfflinePack);
}

if (backToLibraryButton) {
  backToLibraryButton.addEventListener("click", () => {
    setActiveTab("library", { revealPanel: true });
  });
}

drawModeButtons.forEach((button) => {
  button.addEventListener("click", () => handleDrawModeChange(button.dataset.drawMode));
});

if (stepPreviewPrev) {
  stepPreviewPrev.addEventListener("click", () => previewStepOffset(-1));
}
if (stepPreviewNext) {
  stepPreviewNext.addEventListener("click", () => previewStepOffset(1));
}

if (stepPrevButton) {
  stepPrevButton.addEventListener("click", () => triggerStepAction("previous"));
}
if (stepNextButton) {
  stepNextButton.addEventListener("click", () => triggerStepAction("next"));
}
if (kidModeButton) {
  kidModeButton.addEventListener("click", openKidMode);
}
if (kidPrevButton) {
  kidPrevButton.addEventListener("click", () => triggerStepAction("previous"));
}
if (kidNextButton) {
  kidNextButton.addEventListener("click", () => triggerStepAction("next"));
}
if (kidSoundButton) {
  kidSoundButton.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    syncUi();
  });
}
if (kidModeClose) {
  kidModeClose.addEventListener("click", closeKidMode);
}
if (kidModeModal) {
  kidModeModal.addEventListener("click", (event) => {
    if (event.target === kidModeModal) closeKidMode();
  });
}

document.addEventListener("keydown", (event) => {
  const kidOpen = Boolean(kidModeModal && kidModeModal.open);
  if (!isStepModeActive() && !kidOpen) return;
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
    return;
  }
  if (modelModal && modelModal.open) return;

  if (event.key === "ArrowRight" || event.key === " " || event.key === "Enter") {
    if (event.key === "Enter" || event.key === " ") {
      if (target && target.closest && target.closest("a, button") && target !== kidNextButton && target !== stepNextButton) {
        return;
      }
    }
    event.preventDefault();
    triggerStepAction("next");
  } else if (event.key === "ArrowLeft" || event.key === "Backspace") {
    event.preventDefault();
    triggerStepAction("previous");
  } else if (event.key === "r" || event.key === "R") {
    event.preventDefault();
    triggerStepAction("replay");
  }
});

rotateButton.addEventListener("click", () => {
  if (!selectedSource || transferring) return;
  rotationTurns = (rotationTurns + 1) % 4;
  prepareCurrentImage({ autoSendStep: true, forceFullSend: true });
});

if (modelModal) {
  openModelModalButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (typeof modelModal.showModal === "function") {
        if (!modelModal.open) modelModal.showModal();
      } else {
        modelModal.setAttribute("open", "");
      }
    });
  });

  closeModelModalButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (typeof modelModal.close === "function") {
        modelModal.close();
      } else {
        modelModal.removeAttribute("open");
      }
    });
  });

  modelModal.addEventListener("click", (event) => {
    if (event.target === modelModal) {
      if (typeof modelModal.close === "function") {
        modelModal.close();
      } else {
        modelModal.removeAttribute("open");
      }
    }
  });
}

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

async function loadBuildVersion() {
  if (!appVersionLink) return;
  try {
    const response = await fetch("/version.json");
    if (!response.ok) return;
    const data = await response.json();
    if (!data || typeof data.version !== "string" || !data.version.trim()) return;
    const label = data.commit ? `v${data.version} · ${data.commit}` : `v${data.version}`;
    appVersionLink.textContent = label;
    if (typeof data.commitFull === "string" && /^[0-9a-f]{40}$/i.test(data.commitFull)) {
      appVersionLink.href = `https://github.com/marklionpl/smart-sketcher-web/commit/${data.commitFull.toLowerCase()}`;
      const builtText = data.builtAt || "";
      appVersionLink.title = builtText
        ? t.versionBuiltTooltip(builtText, data.branch || "main")
        : (data.branch || "main");
    } else {
      appVersionLink.href = "https://github.com/marklionpl/smart-sketcher-web";
      appVersionLink.title = t.versionDevTooltip;
    }
    appVersionLink.classList.remove("hidden");
    document.documentElement.dataset.appVersion = label;
  } catch {
    // Non-blocking.
  }
}

syncUi();
loadLibraryManifest();
loadBuildVersion();
