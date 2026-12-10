let shakaPlayer = null;
let shakaUi = null;
let hlsInstance = null;

let els = {
  hlsVideo: null,
  shakaVideo: null,
  shakaContainer: null,
};

export function initPlayer(hlsVideo, shakaVideo, shakaContainer, onError) {
  els = { hlsVideo, shakaVideo, shakaContainer };

  hlsVideo.addEventListener("error", () => {
    if (!hlsVideo.classList.contains("hidden")) {
      onError(
        "HTML5 playback failed. Ensure the stream uses HTTPS and is not blocking web browsers."
      );
    }
  });

  if (!window.shaka) {
    onError("Shaka Player failed to load from CDN.");
    return;
  }

  window.shaka.polyfill.installAll();

  if (!window.shaka.Player.isBrowserSupported()) {
    onError("Your browser does not support adaptive MPD/DRM playback (MSE/EME).");
    return;
  }

  shakaPlayer = new window.shaka.Player();
  shakaPlayer.attach(shakaVideo);

  shakaUi = new window.shaka.ui.Overlay(shakaPlayer, shakaContainer, shakaVideo);
  shakaUi.configure({
    controlPanelElements: [
      "play_pause",
      "time_and_duration",
      "spacer",
      "mute",
      "volume",
      "quality",
      "fullscreen",
    ],
  });

  shakaPlayer.addEventListener("error", (event) => {
    onError(formatShakaError(event.detail));
  });
}

function formatShakaError(err) {
  if (!err) return "Playback error occurred.";

  switch (err.code) {
    case 1001:
    case 1002:
      return "Network error loading stream. The stream may be offline or blocked by CORS.";
    case 4000:
      return "Unable to identify stream format (Code 4000).";
    case 4012:
    case 4032:
      return "Unsupported stream format or missing manifest.";
    case 6001:
    case 6002:
    case 6007:
      return "DRM playback failed: browser or device does not support this key system.";
    case 6008:
    case 6012:
      return "DRM authorization failed: invalid or rejected ClearKey.";
    default:
      return `Playback failed (Code ${err.code}). The stream may be unavailable.`;
  }
}

function shouldUseShaka(channel) {
  const url = (channel.url || "").toLowerCase();
  if (channel.drm) return true;
  if (url.includes(".mpd")) return true;
  return false;
}

export function detectStreamLabel(channel) {
  const url = (channel.url || "").toLowerCase();
  const format = url.includes(".mpd")
    ? "DASH · Shaka"
    : url.includes(".m3u8")
      ? "HLS · HTML5"
      : "LIVE · HTML5";
  return channel.drm ? `${format} · DRM` : format;
}

function resetHlsPlayer() {
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }
  if (els.hlsVideo) {
    els.hlsVideo.pause();
    els.hlsVideo.removeAttribute("src");
    els.hlsVideo.load();
    els.hlsVideo.classList.add("hidden");
  }
}

async function resetShakaPlayer() {
  if (shakaPlayer) {
    shakaPlayer.configure({
      drm: {
        clearKeys: {},
        servers: {},
      },
    });
    await shakaPlayer.unload();
  }
  if (els.shakaContainer) {
    els.shakaContainer.classList.add("hidden");
  }
}

function playWithHtml5Hls(url, onError) {
  const video = els.hlsVideo;
  video.classList.remove("hidden");

  // Native HTML5 <video> HLS (Android Chrome & Safari — avoids XHR CORS)
  if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url;
    video.play().catch(() => {});
    return;
  }

  // hls.js fallback for Desktop Chrome, Firefox, Edge
  if (window.Hls && window.Hls.isSupported()) {
    hlsInstance = new window.Hls();
    hlsInstance.loadSource(url);
    hlsInstance.attachMedia(video);
    hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
      video.play().catch(() => {});
    });
    hlsInstance.on(window.Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        onError("HLS playback failed. The stream may be offline or blocked by CORS.");
      }
    });
    return;
  }

  onError("This browser does not support HLS playback.");
}

async function playWithShaka(channel, onError) {
  if (!shakaPlayer) {
    onError("Shaka Player is not initialized.");
    return;
  }

  els.shakaContainer.classList.remove("hidden");

  if (channel.drm) {
    if (channel.drm.error) {
      onError(channel.drm.error);
      return;
    }

    if (channel.drm.type === "clearkey") {
      if (channel.drm.clearKeys) {
        shakaPlayer.configure({
          drm: { clearKeys: channel.drm.clearKeys },
        });
      } else if (channel.drm.licenseServer) {
        shakaPlayer.configure({
          drm: { servers: { "org.w3.clearkey": channel.drm.licenseServer } },
        });
      }
    } else if (channel.drm.licenseServer) {
      shakaPlayer.configure({
        drm: { servers: { [channel.drm.type]: channel.drm.licenseServer } },
      });
    }
  }

  const lowerUrl = channel.url.toLowerCase();
  const mimeType = lowerUrl.includes(".mpd") ? "application/dash+xml" : undefined;

  try {
    await shakaPlayer.load(channel.url, null, mimeType);
  } catch (err) {
    onError(formatShakaError(err));
  }
}

export async function playChannel(channel, onError) {
  if (!channel || !channel.url) {
    onError("Channel has no valid streaming URL.");
    return;
  }

  resetHlsPlayer();
  await resetShakaPlayer();

  if (shouldUseShaka(channel)) {
    await playWithShaka(channel, onError);
  } else {
    playWithHtml5Hls(channel.url, onError);
  }
}

export async function stopPlayer() {
  resetHlsPlayer();
  await resetShakaPlayer();
}
