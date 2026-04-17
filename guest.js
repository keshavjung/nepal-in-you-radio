const params = new URLSearchParams(window.location.search);

const els = {
  guestConnectivityStatus: document.getElementById("guestConnectivityStatus"),
  guestRoomMetric: document.getElementById("guestRoomMetric"),
  guestTokenMetric: document.getElementById("guestTokenMetric"),
  roomInput: document.getElementById("roomInput"),
  nameInput: document.getElementById("nameInput"),
  requestTokenButton: document.getElementById("requestTokenButton"),
  joinRoomButton: document.getElementById("joinRoomButton"),
  leaveRoomButton: document.getElementById("leaveRoomButton"),
  copyTokenButton: document.getElementById("copyTokenButton"),
  guestStatus: document.getElementById("guestStatus"),
  livekitUrlOutput: document.getElementById("livekitUrlOutput"),
  identityOutput: document.getElementById("identityOutput"),
  tokenOutput: document.getElementById("tokenOutput"),
  participantCount: document.getElementById("participantCount"),
  participantList: document.getElementById("participantList"),
  remoteAudioMount: document.getElementById("remoteAudioMount"),
};

const state = {
  room: null,
};

initGuestPage();

function initGuestPage() {
  const room = params.get("room") || "";
  const roomName = params.get("roomName") || room || "Nepal In You Room";

  els.roomInput.value = room;
  els.guestRoomMetric.textContent = roomName;
  els.guestConnectivityStatus.textContent = navigator.onLine ? "Online and ready" : "Offline";

  els.requestTokenButton.addEventListener("click", requestToken);
  els.joinRoomButton.addEventListener("click", joinRoom);
  els.leaveRoomButton.addEventListener("click", leaveRoom);
  els.copyTokenButton.addEventListener("click", copyToken);

  window.addEventListener("online", syncConnectivity);
  window.addEventListener("offline", syncConnectivity);
  renderParticipants();
}

function syncConnectivity() {
  els.guestConnectivityStatus.textContent = navigator.onLine ? "Online and ready" : "Offline";
}

async function requestToken() {
  const room = els.roomInput.value.trim();
  const name = els.nameInput.value.trim();

  if (!room || !name) {
    updateStatus("Add both a room name and your guest name.");
    return;
  }

  try {
    updateStatus("Requesting secure room token...");
    const url = new URL("/api/livekit-token", window.location.origin);
    url.searchParams.set("room", room);
    url.searchParams.set("name", name);
    url.searchParams.set("role", "guest");

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Token request failed.");
    }

    els.livekitUrlOutput.value = data.url;
    els.identityOutput.value = data.identity;
    els.tokenOutput.value = data.token;
    els.guestTokenMetric.textContent = "Issued";
    updateStatus("Token ready. Press Join Room to connect your microphone.");
  } catch (error) {
    console.error(error);
    els.guestTokenMetric.textContent = "Failed";
    updateStatus(error.message);
  }
}

async function joinRoom() {
  if (!window.LivekitClient) {
    updateStatus("LiveKit browser SDK did not load. Check your internet connection.");
    return;
  }

  if (!els.tokenOutput.value || !els.livekitUrlOutput.value) {
    await requestToken();
    if (!els.tokenOutput.value || !els.livekitUrlOutput.value) {
      return;
    }
  }

  try {
    if (state.room) {
      await leaveRoom();
    }

    const { Room, RoomEvent, Track } = window.LivekitClient;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });

    room
      .on(RoomEvent.Connected, () => {
        els.guestTokenMetric.textContent = "Connected";
        updateStatus("Connected. Your microphone is live in the Nepal In You guest room.");
        renderParticipants();
      })
      .on(RoomEvent.Disconnected, () => {
        updateStatus("Disconnected from the guest room.");
        renderParticipants();
      })
      .on(RoomEvent.ParticipantConnected, () => renderParticipants())
      .on(RoomEvent.ParticipantDisconnected, () => renderParticipants())
      .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        handleTrackSubscribed(track, participant, Track);
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        handleTrackUnsubscribed(track);
      })
      .on(RoomEvent.LocalTrackPublished, () => {
        updateStatus("Microphone published to the room.");
      });

    room.prepareConnection(els.livekitUrlOutput.value, els.tokenOutput.value);
    await room.connect(els.livekitUrlOutput.value, els.tokenOutput.value);
    await room.localParticipant.setMicrophoneEnabled(true);
    state.room = room;
    renderParticipants();
  } catch (error) {
    console.error(error);
    updateStatus(`Could not join room: ${error.message}`);
  }
}

async function leaveRoom() {
  if (!state.room) {
    updateStatus("You are not currently connected.");
    return;
  }

  state.room.disconnect();
  state.room = null;
  els.guestTokenMetric.textContent = "Issued";
  els.remoteAudioMount.innerHTML = "";
  renderParticipants();
  updateStatus("Left the room.");
}

async function copyToken() {
  if (!els.tokenOutput.value) {
    updateStatus("Request a token first.");
    return;
  }

  await navigator.clipboard.writeText(els.tokenOutput.value);
  updateStatus("Token copied.");
}

function updateStatus(message) {
  els.guestStatus.textContent = message;
}

function renderParticipants() {
  els.participantList.innerHTML = "";

  const participants = [];
  if (state.room) {
    participants.push({
      name: els.nameInput.value.trim() || "You",
      status: "Local microphone",
    });

    for (const participant of state.room.remoteParticipants.values()) {
      participants.push({
        name: participant.name || participant.identity,
        status: "Remote participant",
      });
    }
  }

  if (!participants.length) {
    const empty = document.createElement("li");
    empty.className = "helper";
    empty.textContent = "Nobody is connected yet.";
    els.participantList.appendChild(empty);
  } else {
    participants.forEach((participant) => {
      const item = document.createElement("li");
      item.className = "guest-item";
      item.innerHTML = `
        <div>
          <strong class="guest-name">${escapeHtml(participant.name)}</strong>
          <p class="guest-meta">${participant.status}</p>
        </div>
        <span class="guest-state">Live</span>
      `;
      els.participantList.appendChild(item);
    });
  }

  els.participantCount.textContent = `${participants.length} participants connected`;
}

function handleTrackSubscribed(track, participant, Track) {
  if (track.kind !== Track.Kind.Audio) {
    return;
  }

  const element = track.attach();
  element.autoplay = true;
  element.dataset.participantIdentity = participant.identity;
  els.remoteAudioMount.appendChild(element);
  renderParticipants();
}

function handleTrackUnsubscribed(track) {
  track.detach().forEach((element) => element.remove());
  renderParticipants();
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
