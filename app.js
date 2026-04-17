const APP_DB = "nepal-in-you-radio";
const STORE_NAME = "offline-shows";

const state = {
  offlineShows: [],
  mediaRecorder: null,
  mediaStream: null,
  deferredPrompt: null,
};

const els = {
  installAppButton: document.getElementById("installAppButton"),
  connectivityStatus: document.getElementById("connectivityStatus"),
  nowPlayingLabel: document.getElementById("nowPlayingLabel"),
  offlineCount: document.getElementById("offlineCount"),
  stationTitleInput: document.getElementById("stationTitleInput"),
  streamUrlInput: document.getElementById("streamUrlInput"),
  startStreamButton: document.getElementById("startStreamButton"),
  stopStreamButton: document.getElementById("stopStreamButton"),
  livePlayer: document.getElementById("livePlayer"),
  streamMessage: document.getElementById("streamMessage"),
  recordButton: document.getElementById("recordButton"),
  stopRecordButton: document.getElementById("stopRecordButton"),
  recordingStatus: document.getElementById("recordingStatus"),
  offlineFileInput: document.getElementById("offlineFileInput"),
  offlineLibrary: document.getElementById("offlineLibrary"),
  offlineItemTemplate: document.getElementById("offlineItemTemplate"),
};

init().catch((error) => {
  console.error(error);
  updateHelper(els.streamMessage, "Something went wrong while starting the app.");
});

async function init() {
  wireEvents();
  syncConnectivity();
  await loadOfflineShows();
  renderOfflineLibrary();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(console.error);
  }
}

function wireEvents() {
  window.addEventListener("online", syncConnectivity);
  window.addEventListener("offline", syncConnectivity);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredPrompt = event;
    els.installAppButton.classList.remove("hidden");
  });

  els.installAppButton.addEventListener("click", async () => {
    if (!state.deferredPrompt) return;
    state.deferredPrompt.prompt();
    await state.deferredPrompt.userChoice;
    state.deferredPrompt = null;
    els.installAppButton.classList.add("hidden");
  });

  els.startStreamButton.addEventListener("click", startStream);
  els.stopStreamButton.addEventListener("click", stopStream);
  els.recordButton.addEventListener("click", startRecording);
  els.stopRecordButton.addEventListener("click", stopRecording);
  els.offlineFileInput.addEventListener("change", importOfflineFile);

  els.livePlayer.addEventListener("play", () => {
    const title = els.stationTitleInput.value.trim() || "Nepal In You Live";
    els.nowPlayingLabel.textContent = title;
  });

  els.livePlayer.addEventListener("pause", () => {
    if (!els.livePlayer.src) {
      els.nowPlayingLabel.textContent = "Not playing";
    }
  });
}

function syncConnectivity() {
  els.connectivityStatus.textContent = navigator.onLine ? "Online and ready" : "Offline mode active";
}

function startStream() {
  const url = els.streamUrlInput.value.trim();
  const title = els.stationTitleInput.value.trim() || "Nepal In You Live";

  if (!url) {
    updateHelper(els.streamMessage, "Add a live audio URL first.");
    return;
  }

  els.livePlayer.src = url;
  els.livePlayer
    .play()
    .then(() => {
      els.nowPlayingLabel.textContent = title;
      updateHelper(els.streamMessage, `Now playing: ${title}`);
    })
    .catch(() => updateHelper(els.streamMessage, "The stream could not start. Check the URL and audio format."));
}

function stopStream() {
  els.livePlayer.pause();
  els.livePlayer.removeAttribute("src");
  els.livePlayer.load();
  els.nowPlayingLabel.textContent = "Not playing";
  updateHelper(els.streamMessage, "Stream stopped.");
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia) {
    updateHelper(els.recordingStatus, "Microphone recording is not supported in this browser.");
    return;
  }

  try {
    state.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    state.mediaRecorder = new MediaRecorder(state.mediaStream);

    state.mediaRecorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });

    state.mediaRecorder.addEventListener("stop", async () => {
      const blob = new Blob(chunks, { type: "audio/webm" });
      const title = `${els.stationTitleInput.value.trim() || "Nepal In You"} Segment ${new Date().toLocaleString()}`;
      await saveOfflineShow({
        id: crypto.randomUUID(),
        title,
        type: blob.type,
        createdAt: Date.now(),
        blob,
      });

      state.mediaStream.getTracks().forEach((track) => track.stop());
      state.mediaStream = null;
      updateHelper(els.recordingStatus, "Segment saved to offline library.");
    });

    state.mediaRecorder.start();
    updateHelper(els.recordingStatus, "Recording in progress...");
  } catch (error) {
    console.error(error);
    updateHelper(els.recordingStatus, "Microphone permission was blocked or unavailable.");
  }
}

function stopRecording() {
  if (state.mediaRecorder?.state === "recording") {
    state.mediaRecorder.stop();
  }
}

async function importOfflineFile(event) {
  const [file] = event.target.files || [];
  if (!file) return;

  await saveOfflineShow({
    id: crypto.randomUUID(),
    title: file.name.replace(/\.[^.]+$/, ""),
    type: file.type || "audio/mpeg",
    createdAt: Date.now(),
    blob: file,
  });

  event.target.value = "";
  updateHelper(els.recordingStatus, `${file.name} added to the offline library.`);
}

function updateHelper(element, message) {
  element.textContent = message;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(APP_DB, 1);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    });
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

async function loadOfflineShows() {
  const db = await openDb();
  const tx = db.transaction(STORE_NAME, "readonly");
  const store = tx.objectStore(STORE_NAME);

  state.offlineShows = await new Promise((resolve, reject) => {
    const request = store.getAll();
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

async function saveOfflineShow(show) {
  const db = await openDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).put(show);

  await transactionDone(tx);
  await loadOfflineShows();
  renderOfflineLibrary();
}

async function deleteOfflineShow(id) {
  const db = await openDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).delete(id);

  await transactionDone(tx);
  await loadOfflineShows();
  renderOfflineLibrary();
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.addEventListener("complete", resolve);
    tx.addEventListener("error", () => reject(tx.error));
    tx.addEventListener("abort", () => reject(tx.error));
  });
}

function renderOfflineLibrary() {
  els.offlineLibrary.innerHTML = "";

  if (!state.offlineShows.length) {
    const empty = document.createElement("li");
    empty.className = "helper";
    empty.textContent = "No offline shows saved yet.";
    els.offlineLibrary.appendChild(empty);
  } else {
    const shows = [...state.offlineShows].sort((a, b) => b.createdAt - a.createdAt);
    shows.forEach((show) => {
      const node = els.offlineItemTemplate.content.firstElementChild.cloneNode(true);
      const objectUrl = URL.createObjectURL(show.blob);

      node.querySelector(".library-title").textContent = show.title;
      node.querySelector(".library-meta").textContent = `${new Date(show.createdAt).toLocaleString()} - ${
        Math.max(1, Math.round(show.blob.size / 1024))
      } KB`;

      node.querySelector(".play-offline").addEventListener("click", () => {
        els.livePlayer.src = objectUrl;
        els.livePlayer.play();
        els.nowPlayingLabel.textContent = show.title;
        updateHelper(els.streamMessage, `Playing offline show: ${show.title}`);
      });

      node.querySelector(".download-offline").addEventListener("click", () => {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = `${show.title}.${extensionForType(show.type)}`;
        link.click();
      });

      node.querySelector(".delete-offline").addEventListener("click", () => {
        URL.revokeObjectURL(objectUrl);
        deleteOfflineShow(show.id);
      });

      els.offlineLibrary.appendChild(node);
    });
  }

  els.offlineCount.textContent = `${state.offlineShows.length} saved`;
}

function extensionForType(type) {
  if (type.includes("webm")) return "webm";
  if (type.includes("wav")) return "wav";
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3";
  return "audio";
}
