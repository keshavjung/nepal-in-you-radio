const APP_DB = "nepal-in-you-radio";
const STORE_NAME = "offline-shows";
const bc = "BroadcastChannel" in window ? new BroadcastChannel("nepal-in-you-guest-room") : null;

const state = {
  inviteLink: "",
  roomId: "",
  roomName: "",
  guests: [],
  hostToken: "",
  hostServerUrl: "",
  hostRoom: null,
  monitoredGuests: {},
  offlineShows: [],
  mediaRecorder: null,
  mediaStream: null,
  deferredPrompt: null,
};

const els = {
  installAppButton: document.getElementById("installAppButton"),
  demoGuestButton: document.getElementById("demoGuestButton"),
  connectivityStatus: document.getElementById("connectivityStatus"),
  modeLabel: document.getElementById("modeLabel"),
  guestCount: document.getElementById("guestCount"),
  offlineCount: document.getElementById("offlineCount"),
  stationTitleInput: document.getElementById("stationTitleInput"),
  streamUrlInput: document.getElementById("streamUrlInput"),
  startStreamButton: document.getElementById("startStreamButton"),
  stopStreamButton: document.getElementById("stopStreamButton"),
  livePlayer: document.getElementById("livePlayer"),
  streamMessage: document.getElementById("streamMessage"),
  roomNameInput: document.getElementById("roomNameInput"),
  hostNameInput: document.getElementById("hostNameInput"),
  generateInviteButton: document.getElementById("generateInviteButton"),
  requestHostTokenButton: document.getElementById("requestHostTokenButton"),
  joinHostRoomButton: document.getElementById("joinHostRoomButton"),
  leaveHostRoomButton: document.getElementById("leaveHostRoomButton"),
  copyInviteButton: document.getElementById("copyInviteButton"),
  inviteLinkOutput: document.getElementById("inviteLinkOutput"),
  hostTokenOutput: document.getElementById("hostTokenOutput"),
  guestQueue: document.getElementById("guestQueue"),
  guestQueueHint: document.getElementById("guestQueueHint"),
  hostRemoteAudioMount: document.getElementById("hostRemoteAudioMount"),
  recordButton: document.getElementById("recordButton"),
  stopRecordButton: document.getElementById("stopRecordButton"),
  recordingStatus: document.getElementById("recordingStatus"),
  offlineFileInput: document.getElementById("offlineFileInput"),
  offlineLibrary: document.getElementById("offlineLibrary"),
  guestCard: document.getElementById("guestCard"),
  guestRoomTitle: document.getElementById("guestRoomTitle"),
  guestNameInput: document.getElementById("guestNameInput"),
  joinGuestButton: document.getElementById("joinGuestButton"),
  pingHostButton: document.getElementById("pingHostButton"),
  guestStatus: document.getElementById("guestStatus"),
  offlineItemTemplate: document.getElementById("offlineItemTemplate"),
  guestItemTemplate: document.getElementById("guestItemTemplate"),
};

init().catch((error) => {
  console.error(error);
  updateHelper(els.streamMessage, "Something went wrong while starting the app.");
});

async function init() {
  wireEvents();
  syncConnectivity();
  setupMode();
  await loadOfflineShows();
  renderOfflineLibrary();
  renderGuestQueue();
  generateInviteLink();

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

  els.demoGuestButton.addEventListener("click", () => {
    window.open(state.inviteLink || buildInviteUrl(), "_blank", "noopener");
  });

  els.startStreamButton.addEventListener("click", startStream);
  els.stopStreamButton.addEventListener("click", stopStream);
  els.generateInviteButton.addEventListener("click", generateInviteLink);
  els.requestHostTokenButton.addEventListener("click", requestHostToken);
  els.joinHostRoomButton.addEventListener("click", joinHostRoom);
  els.leaveHostRoomButton.addEventListener("click", leaveHostRoom);
  els.copyInviteButton.addEventListener("click", copyInviteLink);
  els.recordButton.addEventListener("click", startRecording);
  els.stopRecordButton.addEventListener("click", stopRecording);
  els.offlineFileInput.addEventListener("change", importOfflineFile);
  els.joinGuestButton.addEventListener("click", joinAsGuest);
  els.pingHostButton.addEventListener("click", () => postGuestEvent("raised a hand"));

  if (bc) {
    bc.addEventListener("message", ({ data }) => {
      if (!data || data.roomId !== state.roomId) return;

      const existing = state.guests.find((guest) => guest.id === data.id);
      if (existing) {
        existing.status = data.status;
        existing.timestamp = data.timestamp;
      } else {
        state.guests.unshift(data);
      }

      persistGuestQueue();
      renderGuestQueue();
    });
  }
}

function setupMode() {
  const params = new URLSearchParams(window.location.search);
  const roomId = params.get("room");
  const roomName = params.get("roomName");
  const isGuest = params.get("guest") === "1";

  state.roomId = roomId || crypto.randomUUID();
  state.roomName = roomName || els.roomNameInput.value.trim();

  if (isGuest) {
    els.modeLabel.textContent = "Guest Lobby";
    els.guestRoomTitle.textContent = roomName
      ? `Join ${roomName}`
      : "Join the guest room";
    document.body.classList.add("guest-mode");
    els.stationTitleInput.closest(".card").classList.add("hidden");
  }

  const savedQueue = localStorage.getItem(`niy-guests:${state.roomId}`);
  state.guests = savedQueue ? JSON.parse(savedQueue) : [];
}

function syncConnectivity() {
  if (navigator.onLine) {
    els.connectivityStatus.textContent = "Online and ready";
  } else {
    els.connectivityStatus.textContent = "Offline mode active";
  }
}

function buildInviteUrl() {
  const roomName = encodeURIComponent(els.roomNameInput.value.trim() || "Nepal In You Room");
  const url = new URL("./guest.html", window.location.href);
  url.search = `room=${state.roomId}&roomName=${roomName}&guest=1`;
  return url.toString();
}

function generateInviteLink() {
  state.roomName = els.roomNameInput.value.trim() || "Nepal In You Room";
  state.inviteLink = buildInviteUrl();
  els.inviteLinkOutput.value = state.inviteLink;
}

async function copyInviteLink() {
  if (!state.inviteLink) generateInviteLink();
  await navigator.clipboard.writeText(state.inviteLink);
  updateHelper(els.guestQueueHint, "Invitation link copied. Share it with your guest.");
}

async function requestHostToken() {
  const room = state.roomId;
  const name = els.hostNameInput.value.trim() || "Nepal In You Host";

  try {
    updateHelper(els.guestQueueHint, "Requesting host room token...");
    const url = new URL("/api/livekit-token", window.location.origin);
    url.searchParams.set("room", room);
    url.searchParams.set("name", name);
    url.searchParams.set("role", "host");

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Token request failed.");
    }

    state.hostToken = data.token;
    state.hostServerUrl = data.url;
    els.hostTokenOutput.value = data.token;
    updateHelper(els.guestQueueHint, "Host token ready. Join the room to monitor guests live.");
    return data;
  } catch (error) {
    console.error(error);
    updateHelper(els.guestQueueHint, error.message);
    return null;
  }
}

async function joinHostRoom() {
  if (!window.LivekitClient) {
    updateHelper(els.guestQueueHint, "LiveKit browser SDK did not load.");
    return;
  }

  let token = state.hostToken;
  let serverUrl = state.hostServerUrl;

  if (!token) {
    const tokenResponse = await requestHostToken();
    if (!tokenResponse) return;
    token = tokenResponse.token;
    serverUrl = tokenResponse.url;
  }

  try {
    if (state.hostRoom) {
      await leaveHostRoom();
    }

    const { Room, RoomEvent, Track } = window.LivekitClient;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });

    const wireRefresh = () => renderGuestQueue();

    room
      .on(RoomEvent.Connected, () => {
        updateHelper(els.guestQueueHint, "Host room connected. Guests will appear here live.");
        renderGuestQueue();
      })
      .on(RoomEvent.Disconnected, () => {
        updateHelper(els.guestQueueHint, "Host room disconnected.");
        renderGuestQueue();
      })
      .on(RoomEvent.ParticipantConnected, wireRefresh)
      .on(RoomEvent.ParticipantDisconnected, wireRefresh)
      .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        handleHostTrackSubscribed(track, participant, Track);
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        handleHostTrackUnsubscribed(track);
      })
      .on(RoomEvent.ActiveSpeakersChanged, wireRefresh)
      .on(RoomEvent.AudioPlaybackStatusChanged, async () => {
        if (!room.canPlaybackAudio) {
          try {
            await room.startAudio();
          } catch (error) {
            console.error(error);
          }
        }
      });

    if (!serverUrl) {
      const tokenResponse = await fetchHostConnectionInfo();
      if (!tokenResponse) return;
      serverUrl = tokenResponse.url;
      token = tokenResponse.token;
    }

    room.prepareConnection(serverUrl, token);
    await room.connect(serverUrl, token);
    await room.localParticipant.setMicrophoneEnabled(true);
    state.hostRoom = room;
    renderGuestQueue();
  } catch (error) {
    console.error(error);
    updateHelper(els.guestQueueHint, `Could not join host room: ${error.message}`);
  }
}

async function fetchHostConnectionInfo() {
  const room = state.roomId;
  const name = els.hostNameInput.value.trim() || "Nepal In You Host";
  const url = new URL("/api/livekit-token", window.location.origin);
  url.searchParams.set("room", room);
  url.searchParams.set("name", name);
  url.searchParams.set("role", "host");

  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) {
    updateHelper(els.guestQueueHint, data.error || "Token request failed.");
    return null;
  }

  state.hostToken = data.token;
  state.hostServerUrl = data.url;
  els.hostTokenOutput.value = data.token;
  return data;
}

async function leaveHostRoom() {
  if (!state.hostRoom) {
    updateHelper(els.guestQueueHint, "Host room is not connected.");
    return;
  }

  state.hostRoom.disconnect();
  state.hostRoom = null;
  els.hostRemoteAudioMount.innerHTML = "";
  renderGuestQueue();
  updateHelper(els.guestQueueHint, "Left the host room.");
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
    .then(() => updateHelper(els.streamMessage, `Now playing: ${title}`))
    .catch(() => updateHelper(els.streamMessage, "The stream could not start. Check the URL and audio format."));
}

function stopStream() {
  els.livePlayer.pause();
  els.livePlayer.removeAttribute("src");
  els.livePlayer.load();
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
      const title = `${state.roomName || "Nepal In You"} Segment ${new Date().toLocaleString()}`;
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

async function joinAsGuest() {
  const name = els.guestNameInput.value.trim();
  if (!name) {
    updateHelper(els.guestStatus, "Enter your name before checking in.");
    return;
  }

  postGuestEvent("joined the lobby", name);
  updateHelper(els.guestStatus, "You are in the queue. The host can now see you.");
}

function postGuestEvent(status, nameOverride = "") {
  const payload = {
    id: `${state.roomId}:${(nameOverride || els.guestNameInput.value || "Guest").trim().toLowerCase()}`,
    roomId: state.roomId,
    name: nameOverride || els.guestNameInput.value.trim() || "Guest",
    status,
    timestamp: Date.now(),
  };

  if (bc) bc.postMessage(payload);

  const existing = state.guests.find((guest) => guest.id === payload.id);
  if (existing) {
    existing.status = payload.status;
    existing.timestamp = payload.timestamp;
  } else {
    state.guests.unshift(payload);
  }

  persistGuestQueue();
  renderGuestQueue();
}

function renderGuestQueue() {
  els.guestQueue.innerHTML = "";
  if (state.hostRoom) {
    const hostNode = els.guestItemTemplate.content.firstElementChild.cloneNode(true);
    hostNode.querySelector(".guest-name").textContent = els.hostNameInput.value.trim() || "Nepal In You Host";
    hostNode.querySelector(".guest-meta").textContent = "Host microphone";
    hostNode.querySelector(".guest-state").textContent = "Host";
    els.guestQueue.appendChild(hostNode);

    const guests = Array.from(state.hostRoom.remoteParticipants.values());
    guests.forEach((participant) => {
      const publication = getRemoteMicPublication(participant);
      const isMuted = publication ? publication.isMuted : !participant.isMicrophoneEnabled;
      const isSpeaking = Boolean(participant.isSpeaking);
      const isMonitored = state.monitoredGuests[participant.identity] !== false;

      const item = document.createElement("li");
      item.className = "guest-item participant-card";
      item.innerHTML = `
        <div class="participant-main">
          <strong class="guest-name">${escapeHtml(participant.name || participant.identity)}</strong>
          <p class="guest-meta">${isSpeaking ? "Speaking now" : "Connected"} - ${
            isMuted ? "Mic muted" : "Mic live"
          }</p>
        </div>
        <div class="participant-actions">
          <span class="guest-state ${isSpeaking ? "participant-state-speaking" : isMuted ? "participant-state-muted" : ""}">
            ${isSpeaking ? "Speaking" : isMuted ? "Muted" : "Guest"}
          </span>
          <button class="button button-small ${isMonitored ? "button-secondary" : "button-primary"}" data-monitor="${escapeHtml(participant.identity)}">
            ${isMonitored ? "Mute Monitor" : "Monitor"}
          </button>
        </div>
      `;

      item.querySelector("[data-monitor]").addEventListener("click", () => {
        toggleGuestMonitoring(participant.identity);
      });

      els.guestQueue.appendChild(item);
    });

    if (!guests.length) {
      const empty = document.createElement("li");
      empty.className = "helper";
      empty.textContent = "Host room is live. Waiting for guests to join.";
      els.guestQueue.appendChild(empty);
    }

    els.guestCount.textContent = `${guests.length + 1} in room`;
    return;
  }

  const guests = [...state.guests].sort((a, b) => b.timestamp - a.timestamp);

  if (!guests.length) {
    const empty = document.createElement("li");
    empty.className = "helper";
    empty.textContent = "No guests yet. Share the invite link to start the queue.";
    els.guestQueue.appendChild(empty);
  } else {
    guests.forEach((guest) => {
      const node = els.guestItemTemplate.content.firstElementChild.cloneNode(true);
      node.querySelector(".guest-name").textContent = guest.name;
      node.querySelector(".guest-meta").textContent = new Date(guest.timestamp).toLocaleString();
      node.querySelector(".guest-state").textContent = guest.status;
      els.guestQueue.appendChild(node);
    });
  }

  els.guestCount.textContent = `${guests.length} waiting`;
}

function updateHelper(element, message) {
  element.textContent = message;
}

function persistGuestQueue() {
  localStorage.setItem(`niy-guests:${state.roomId}`, JSON.stringify(state.guests));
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

function handleHostTrackSubscribed(track, participant, Track) {
  if (track.kind !== Track.Kind.Audio) {
    return;
  }

  const element = track.attach();
  element.autoplay = true;
  element.dataset.participantIdentity = participant.identity;
  element.muted = state.monitoredGuests[participant.identity] === false;
  els.hostRemoteAudioMount.appendChild(element);
  renderGuestQueue();
}

function handleHostTrackUnsubscribed(track) {
  track.detach().forEach((element) => element.remove());
  renderGuestQueue();
}

function toggleGuestMonitoring(identity) {
  const isCurrentlyMonitored = state.monitoredGuests[identity] !== false;
  state.monitoredGuests[identity] = !isCurrentlyMonitored;

  const audioElements = els.hostRemoteAudioMount.querySelectorAll(`[data-participant-identity="${identity}"]`);
  audioElements.forEach((element) => {
    element.muted = isCurrentlyMonitored;
  });

  renderGuestQueue();
}

function getRemoteMicPublication(participant) {
  if (!window.LivekitClient?.Track?.Source) {
    return null;
  }

  return participant.getTrackPublication(window.LivekitClient.Track.Source.Microphone);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
