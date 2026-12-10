import { CONFIG } from "./config.js";
import { parseM3U } from "./m3uParser.js";
import { initPlayer, playChannel, stopPlayer, detectStreamLabel } from "./player.js";

const state = {
  categories: [],
  channels: [],
  selectedCategory: null,
  selectedChannel: null,
  isFirstLoad: true,
};

const els = {
  backBtn: document.getElementById("backBtn"),
  pageTitle: document.getElementById("pageTitle"),
  syncText: document.getElementById("syncText"),
  refreshBtn: document.getElementById("refreshBtn"),
  statusBanner: document.getElementById("statusBanner"),
  loadingState: document.getElementById("loadingState"),
  playerSection: document.getElementById("playerSection"),
  playerFormatBadge: document.getElementById("playerFormatBadge"),
  playerChannelName: document.getElementById("playerChannelName"),
  closePlayerBtn: document.getElementById("closePlayerBtn"),
  videoContainer: document.getElementById("videoContainer"),
  videoElement: document.getElementById("videoElement"),
  playerError: document.getElementById("playerError"),
  categoryView: document.getElementById("categoryView"),
  categoryGrid: document.getElementById("categoryGrid"),
  channelView: document.getElementById("channelView"),
  channelGrid: document.getElementById("channelGrid"),
};

function showBanner(message) {
  els.statusBanner.textContent = message;
  els.statusBanner.classList.remove("hidden");
}

function hideBanner() {
  els.statusBanner.classList.add("hidden");
}

function showPlayerError(message) {
  els.playerError.textContent = message;
  els.playerError.classList.remove("hidden");
}

function clearPlayerError() {
  els.playerError.textContent = "";
  els.playerError.classList.add("hidden");
}

/**
 * Fetches the M3U playlist directly, with optional proxy fallback for CORS.
 */
async function fetchPlaylistText() {
  const fetchDirect = async () => {
    const res = await fetch(CONFIG.PLAYLIST_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };

  const fetchProxy = async () => {
    const res = await fetch(CONFIG.PROXY_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`Proxy HTTP ${res.status}`);
    return res.text();
  };

  if (CONFIG.FETCH_MODE === "direct") return fetchDirect();
  if (CONFIG.FETCH_MODE === "proxy") return fetchProxy();

  try {
    return await fetchDirect();
  } catch {
    return await fetchProxy();
  }
}

/**
 * Renders the Category screen.
 */
function renderCategories() {
  els.categoryGrid.innerHTML = "";
  for (const cat of state.categories) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "category-card";

    const nameSpan = document.createElement("span");
    nameSpan.className = "category-name";
    nameSpan.textContent = cat.name;

    const countSpan = document.createElement("span");
    countSpan.className = "category-count";
    countSpan.textContent = `${cat.count} ${cat.count === 1 ? "channel" : "channels"}`;

    btn.append(nameSpan, countSpan);
    btn.addEventListener("click", () => openCategory(cat.name));
    els.categoryGrid.appendChild(btn);
  }
}

/**
 * Creates a neutral SVG placeholder when no logo is available.
 */
function createPlaceholderIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("class", "channel-placeholder");
  svg.innerHTML =
    '<rect x="2" y="5" width="20" height="14" rx="2"></rect><polygon points="10 9 16 12 10 15 10 9"></polygon>';
  return svg;
}

/**
 * Renders the Channel grid for the currently selected category.
 */
function renderChannels() {
  els.channelGrid.innerHTML = "";
  const category = state.categories.find((c) => c.name === state.selectedCategory);
  if (!category) {
    openHome();
    return;
  }

  for (const ch of category.channels) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "channel-card";
    if (state.selectedChannel && state.selectedChannel.id === ch.id) {
      card.classList.add("active");
    }

    const thumb = document.createElement("div");
    thumb.className = "channel-thumb";

    if (ch.logo) {
      const img = document.createElement("img");
      img.src = ch.logo;
      img.alt = ch.name;
      img.loading = "lazy";
      img.onerror = () => {
        thumb.innerHTML = "";
        thumb.appendChild(createPlaceholderIcon());
      };
      thumb.appendChild(img);
    } else {
      thumb.appendChild(createPlaceholderIcon());
    }

    const info = document.createElement("div");
    info.className = "channel-info";

    const title = document.createElement("div");
    title.className = "channel-name";
    title.textContent = ch.name;

    info.appendChild(title);
    card.append(thumb, info);
    card.addEventListener("click", () => selectChannel(ch));
    els.channelGrid.appendChild(card);
  }
}

function openHome() {
  state.selectedCategory = null;
  els.pageTitle.textContent = "Categories";
  els.backBtn.classList.add("hidden");
  els.channelView.classList.add("hidden");
  els.categoryView.classList.remove("hidden");
  renderCategories();
}

function openCategory(categoryName) {
  state.selectedCategory = categoryName;
  els.pageTitle.textContent = categoryName;
  els.backBtn.classList.remove("hidden");
  els.categoryView.classList.add("hidden");
  els.channelView.classList.remove("hidden");
  renderChannels();
}

async function selectChannel(channel) {
  state.selectedChannel = channel;
  clearPlayerError();
  els.playerSection.classList.remove("hidden");
  els.playerChannelName.textContent = channel.name;
  els.playerFormatBadge.textContent = detectStreamLabel(channel);

  if (state.selectedCategory) {
    renderChannels();
  }

  els.playerSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  await playChannel(channel, showPlayerError);
}

async function closePlayer() {
  state.selectedChannel = null;
  clearPlayerError();
  els.playerSection.classList.add("hidden");
  await stopPlayer();
  if (state.selectedCategory) {
    renderChannels();
  }
}

/**
 * Loads and synchronizes playlist data without full-page reloads.
 */
async function syncPlaylist() {
  els.syncText.textContent = "Syncing...";

  try {
    const text = await fetchPlaylistText();
    const parsed = parseM3U(text, CONFIG.DEFAULT_CATEGORY);

    state.channels = parsed.channels;
    state.categories = parsed.categories;

    // Preserve active channel if it still exists after refresh
    if (state.selectedChannel) {
      const updated = state.channels.find(
        (c) => c.id === state.selectedChannel.id || c.name === state.selectedChannel.name
      );
      if (updated) {
        const urlChanged = updated.url !== state.selectedChannel.url;
        const drmChanged =
          JSON.stringify(updated.drm) !== JSON.stringify(state.selectedChannel.drm);
        state.selectedChannel = updated;
        els.playerChannelName.textContent = updated.name;
        els.playerFormatBadge.textContent = detectStreamLabel(updated);
        if (urlChanged || drmChanged) {
          await playChannel(updated, showPlayerError);
        }
      }
    }

    if (state.isFirstLoad) {
      els.loadingState.classList.add("hidden");
      state.isFirstLoad = false;
      openHome();
    } else if (state.selectedCategory) {
      const stillExists = state.categories.some((c) => c.name === state.selectedCategory);
      if (stillExists) {
        renderChannels();
      } else {
        openHome();
      }
    } else {
      renderCategories();
    }

    hideBanner();
    const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    els.syncText.textContent = `Updated ${now}`;
  } catch (err) {
    els.loadingState.classList.add("hidden");
    els.syncText.textContent = "Sync failed";
    showBanner(`Unable to load playlist: ${err.message}`);
  }
}

function bootstrap() {
  initPlayer(els.videoElement, els.videoContainer, showPlayerError);

  els.backBtn.addEventListener("click", openHome);
  els.refreshBtn.addEventListener("click", syncPlaylist);
  els.closePlayerBtn.addEventListener("click", closePlayer);

  syncPlaylist();
  setInterval(syncPlaylist, CONFIG.REFRESH_INTERVAL_MS);
}

bootstrap();
