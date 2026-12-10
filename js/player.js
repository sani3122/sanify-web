let shakaPlayer = null;
let shakaUi = null;

/**
 * Initializes Shaka Player and its responsive UI overlay once.
 */
export function initPlayer(videoElement, videoContainer, onError) {
  if (!window.shaka) {
    onError("Shaka Player failed to load from CDN.");
    return;
  }

  window.shaka.polyfill.installAll();

  if (!window.shaka.Player.isBrowserSupported()) {
    onError("Your browser does not support adaptive video playback (MSE/EME).");
    return;
  }

  shakaPlayer = new window.shaka.Player();
  shakaPlayer.attach(videoElement);

  shakaUi = new window.shaka.ui.Overlay(shakaPlayer, videoContainer, videoElement);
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
    const err = event.detail;
    onError(formatShakaError(err));
  });
}

/**
 * Translates Shaka error codes into readable messages.
 */
function formatShakaError(err) {
  if (!err) return "Playback error occurred.";

  switch (err.code) {
    case 1001:
    case 1002:
      return "Network error loading stream. The stream may be offline or blocked by CORS.";
    case 4000:
      return "Unable to identify stream format (Code 4000). It may not be a valid HLS/DASH manifest.";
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

/**
 * Detects stream type badge label from URL.
 */
export function detectStreamLabel(channel) {
  const url = (channel.url || "").toLowerCase();
  const format = url.includes(".mpd")
    ? "DASH"
    : url.includes(".m3u8")
      ? "HLS"
      : "LIVE";
  return channel.drm ? `${format} · DRM` : format;
}

/**
 * Loads a channel into Shaka Player, resetting and applying DRM dynamically.
 */
export async function playChannel(channel, onError) {
  if (!shakaPlayer) {
    onError("Video player is not initialized.");
    return;
  }

  if (!channel || !channel.url) {
    onError("Channel has no valid streaming URL.");
    return;
  }

  // Always clear previous channel's DRM configuration first
  shakaPlayer.configure({
    drm: {
      clearKeys: {},
      servers: {},
    },
  });

  // Apply new channel's DRM config if present
  if (channel.drm) {
    if (channel.drm.error) {
      onError(channel.drm.error);
      return;
    }

    if (channel.drm.type === "clearkey") {
      if (channel.drm.clearKeys) {
        shakaPlayer.configure({
          drm: {
            clearKeys: channel.drm.clearKeys,
          },
        });
      } else if (channel.drm.licenseServer) {
        shakaPlayer.configure({
          drm: {
            servers: {
              "org.w3.clearkey": channel.drm.licenseServer,
            },
          },
        });
      }
    } else if (channel.drm.licenseServer) {
      shakaPlayer.configure({
        drm: {
          servers: {
            [channel.drm.type]: channel.drm.licenseServer,
          },
        },
      });
    }
  }

  // Explicitly pass MIME type when URL contains .mpd or .m3u8 to prevent Code 4000
  const lowerUrl = channel.url.toLowerCase();
  const mimeType = lowerUrl.includes(".mpd")
    ? "application/dash+xml"
    : lowerUrl.includes(".m3u8")
      ? "application/vnd.apple.mpegurl"
      : undefined;

  try {
    await shakaPlayer.load(channel.url, null, mimeType);
  } catch (err) {
    onError(formatShakaError(err));
  }
}

/**
 * Unloads the active stream when closing the player.
 */
export async function stopPlayer() {
  if (shakaPlayer) {
    await shakaPlayer.unload();
  }
}
