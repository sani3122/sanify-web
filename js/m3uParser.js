/**
 * Extracts key="value" attributes from an #EXTINF line.
 */
function parseAttributes(attrString) {
  const attrs = {};
  const regex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1].toLowerCase()] = match[2].trim();
  }
  return attrs;
}

/**
 * Splits an #EXTINF line at the last comma outside double quotes.
 */
function splitExtInf(line) {
  let inQuotes = false;
  let lastComma = -1;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      lastComma = i;
    }
  }

  if (lastComma === -1) {
    return { meta: line, name: "Unnamed Channel" };
  }

  return {
    meta: line.slice(0, lastComma),
    name: line.slice(lastComma + 1).trim() || "Unnamed Channel",
  };
}

/**
 * Converts Base64URL string to lowercase hex.
 */
function base64UrlToHex(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  let hex = "";
  for (let i = 0; i < binary.length; i++) {
    hex += binary.charCodeAt(i).toString(16).padStart(2, "0");
  }
  return hex.toLowerCase();
}

/**
 * Normalizes a ClearKey keyId or key to 32-char lowercase hex.
 */
function normalizeClearKeyHex(value) {
  if (!value) return null;
  const cleaned = value.trim().replace(/-/g, "");
  if (/^[0-9a-fA-F]{32}$/.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  try {
    const hex = base64UrlToHex(value.trim());
    if (/^[0-9a-f]{32}$/.test(hex)) {
      return hex;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Parses Kodi #KODIPROP DRM directives into a normalized DRM object.
 */
function buildDrmConfig(kodiProps) {
  const licenseTypeRaw = kodiProps["inputstream.adaptive.license_type"] || "";
  const licenseKeyRaw = kodiProps["inputstream.adaptive.license_key"] || "";

  if (!licenseTypeRaw && !licenseKeyRaw) {
    return null;
  }

  const licenseType = licenseTypeRaw.trim().toLowerCase();

  // Handle ClearKey (clearkey or org.w3.clearkey)
  if (licenseType === "clearkey" || licenseType === "org.w3.clearkey") {
    if (!licenseKeyRaw) {
      return { type: "clearkey", error: "Missing ClearKey license_key." };
    }

    // Case 1: Remote ClearKey license server URL
    if (/^https?:\/\//i.test(licenseKeyRaw.trim())) {
      return {
        type: "clearkey",
        licenseServer: licenseKeyRaw.trim(),
      };
    }

    // Case 2: JWK JSON format
    if (licenseKeyRaw.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(licenseKeyRaw.trim());
        const clearKeys = {};
        for (const entry of parsed.keys || []) {
          const kid = normalizeClearKeyHex(entry.kid);
          const k = normalizeClearKeyHex(entry.k);
          if (kid && k) {
            clearKeys[kid] = k;
          }
        }
        if (Object.keys(clearKeys).length > 0) {
          return { type: "clearkey", clearKeys };
        }
        return { type: "clearkey", error: "Invalid ClearKey JSON keys." };
      } catch {
        return { type: "clearkey", error: "Malformed ClearKey JSON." };
      }
    }

    // Case 3: Standard Kodi KEY_ID:KEY (supports comma-separated pairs)
    const clearKeys = {};
    const pairs = licenseKeyRaw.split(",");
    for (const pair of pairs) {
      const parts = pair.trim().split(":");
      if (parts.length !== 2) continue;
      const kid = normalizeClearKeyHex(parts[0]);
      const key = normalizeClearKeyHex(parts[1]);
      if (kid && key) {
        clearKeys[kid] = key;
      }
    }

    if (Object.keys(clearKeys).length === 0) {
      return {
        type: "clearkey",
        error: "Malformed ClearKey KEY_ID:KEY format.",
      };
    }

    return { type: "clearkey", clearKeys };
  }

  // Handle other DRM systems (Widevine / PlayReady) if a license URL is provided
  if (/^https?:\/\//i.test(licenseKeyRaw.trim())) {
    return {
      type: licenseType,
      licenseServer: licenseKeyRaw.trim(),
    };
  }

  return {
    type: licenseType || "unknown",
    error: `Unsupported DRM configuration (${licenseType || "unknown"}).`,
  };
}

/**
 * Parses an M3U playlist string into structured channels and categories.
 */
export function parseM3U(content, defaultCategory = "Uncategorized") {
  if (!content || typeof content !== "string") {
    throw new Error("Playlist content is empty.");
  }

  const lines = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const hasHeader = lines.some((l) => l.trim().startsWith("#EXTM3U"));
  if (!hasHeader) {
    throw new Error("Invalid M3U file: missing #EXTM3U header.");
  }

  const channels = [];
  let pendingInfo = null;
  let pendingKodiProps = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === "#EXTM3U") continue;

    if (line.startsWith("#EXTINF:")) {
      const { meta, name } = splitExtInf(line);
      const attrs = parseAttributes(meta);
      pendingInfo = {
        name: name || attrs["tvg-name"] || "Unnamed Channel",
        group: attrs["group-title"] || defaultCategory,
        logo: attrs["tvg-logo"] || "",
        tvgId: attrs["tvg-id"] || "",
        tvgName: attrs["tvg-name"] || "",
      };
      pendingKodiProps = {};
      continue;
    }

    if (line.startsWith("#KODIPROP:")) {
      const propPart = line.slice("#KODIPROP:".length);
      const eqIndex = propPart.indexOf("=");
      if (eqIndex !== -1) {
        const key = propPart.slice(0, eqIndex).trim();
        const val = propPart.slice(eqIndex + 1).trim();
        pendingKodiProps[key] = val;
      }
      continue;
    }

    // Ignore other directives/comments (#EXTVLCOPT, #EXTGRP, etc.)
    if (line.startsWith("#")) {
      continue;
    }

    // Non-comment line is treated as the streaming URL
    if (/^https?:\/\//i.test(line)) {
      const info = pendingInfo || {
        name: "Unnamed Channel",
        group: defaultCategory,
        logo: "",
        tvgId: "",
        tvgName: "",
      };

      const drm = buildDrmConfig(pendingKodiProps);
      const id = `${info.group}::${info.name}::${line}`;

      channels.push({
        id,
        name: info.name,
        group: info.group,
        logo: info.logo,
        tvgId: info.tvgId,
        tvgName: info.tvgName,
        url: line,
        drm,
      });

      pendingInfo = null;
      pendingKodiProps = {};
    }
  }

  if (channels.length === 0) {
    throw new Error("No playable channels found in playlist.");
  }

  // Group channels by category while preserving playlist order
  const categoryMap = new Map();
  for (const ch of channels) {
    if (!categoryMap.has(ch.group)) {
      categoryMap.set(ch.group, []);
    }
    categoryMap.get(ch.group).push(ch);
  }

  const categories = Array.from(categoryMap.entries()).map(([name, items]) => ({
    name,
    count: items.length,
    channels: items,
  }));

  return { channels, categories };
}
