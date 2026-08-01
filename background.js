// ============================================
// FIREFLY AUTO - BACKGROUND SERVICE WORKER
// ============================================
console.log('🔥 Firefly Auto background service worker loaded');

// ============================================
// TAB-SPECIFIC SIDEBAR - Only on Firefly tabs
// ============================================

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id) return;

  if (tab.url && tab.url.includes('firefly.adobe.com')) {
    try {
      await chrome.sidePanel.setOptions({
        tabId: tab.id,
        path: 'sidebar/sidebar.html',
        enabled: true
      });
      await chrome.sidePanel.open({ tabId: tab.id });
    } catch (err) {
      console.warn('Tab-specific sidePanel.open failed:', err.message);
      try {
        if (tab.windowId) {
          await chrome.sidePanel.open({ windowId: tab.windowId });
        }
      } catch (winErr) {
        console.error('Window sidePanel.open failed:', winErr.message);
      }
    }
  } else {
    console.log('⚠️ Sidebar only available on firefly.adobe.com');
  }
});

// ============================================
// MESSAGE HANDLING
// ============================================
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, sendResponse);
  return true;
});

async function handleMessage(message, sender, sendResponse) {
  try {
    console.log('Background received:', message.type);

    switch (message.type) {
      case 'START_GENERATION':
        await handleStartGeneration(message.data);
        sendResponse({ success: true });
        break;

      case 'PAUSE_GENERATION':
        await handlePauseGeneration();
        sendResponse({ success: true });
        break;

      case 'CANCEL_GENERATION':
        await handleCancelGeneration();
        sendResponse({ success: true });
        break;

      case 'PROGRESS_UPDATE':
        sendResponse({ success: true });
        break;

      case 'BATCH_COMPLETE':
        await updateStats(message.data.totalProcessed);
        await chrome.storage.local.remove('currentJob');
        console.log('🧹 Cleaned up current job');
        sendResponse({ success: true });
        break;

      case 'GET_SETTINGS':
        const settings = await getSettings();
        sendResponse({ success: true, data: settings });
        break;

      case 'SAVE_SETTINGS':
        await saveSettings(message.data);
        sendResponse({ success: true });
        break;

      case 'GET_STATS':
        const stats = await getStats();
        sendResponse({ success: true, data: stats });
        break;

      // --- Google Drive auth (see GOOGLE DRIVE TOKEN MANAGER below) ---
      case 'GET_DRIVE_TOKEN': {
        const token = await getValidDriveToken({
          allowInteractive: message.data?.allowInteractive !== false
        });
        sendResponse({ success: true, data: { token } });
        break;
      }

      case 'CLEAR_DRIVE_TOKEN': {
        await clearDriveToken();
        sendResponse({ success: true });
        break;
      }

      case 'CONNECT_DRIVE': {
        const clientId = (message.data?.clientId || '').trim();
        if (!clientId) throw new Error('Please enter your Google Client ID first.');

        // Persist the client ID first so getValidDriveToken() can find it.
        const stored = await chrome.storage.local.get(['settings']);
        await chrome.storage.local.set({
          settings: { ...(stored.settings || {}), gdriveClientId: clientId }
        });

        const result = await launchDriveAuth(clientId, true);
        if (!result) throw new Error('Google sign-in was cancelled or closed.');

        await persistDriveToken(result.token, result.expiresIn);
        sendResponse({ success: true, data: { token: result.token } });
        break;
      }

      default:
        sendResponse({ success: false, error: 'Unknown message type' });
    }
  } catch (error) {
    console.error('Message handling error:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// ============================================
// SAFE TAB MESSAGING & AUTO INJECTION
// ============================================
async function sendMessageToTab(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
    return true;
  } catch (error) {
    console.warn(`Initial sendMessage to tab ${tabId} failed: ${error.message}. Attempting content script injection...`);
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js']
      });
      await new Promise(resolve => setTimeout(resolve, 300));
      await chrome.tabs.sendMessage(tabId, message);
      console.log(`✅ Message sent to tab ${tabId} after content script injection`);
      return true;
    } catch (injectError) {
      console.error(`Failed to send message to tab ${tabId}:`, injectError.message);
      return false;
    }
  }
}

// ============================================
// GENERATION CONTROL
// ============================================
async function handleStartGeneration(data) {
  const { prompts, type, settings } = data;

  console.log(`Starting batch: ${prompts.length} prompts for ${type}`);

  const baseFolder = settings?.download?.baseFolder || 'FireflyAuto';

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const fireflyTab = tabs.find(t => t.url && t.url.includes('firefly.adobe.com'));

  if (fireflyTab) {
    const tabId = fireflyTab.id;

    const jobData = {
      baseFolder,
      type,
      currentPromptIndex: 0,
      prompts,
      tabId: tabId
    };

    await chrome.storage.local.remove('currentJob');
    await chrome.storage.local.set({ 'currentJob': jobData });

    const success = await sendMessageToTab(tabId, {
      type: 'START_BATCH',
      data: { prompts, type, settings }
    });

    if (!success) {
      throw new Error('Could not connect to Adobe Firefly tab. Please refresh the Firefly page and try again.');
    }
  } else {
    throw new Error('No active Adobe Firefly tab found. Please make sure Firefly is open in your active window.');
  }
}

async function handlePauseGeneration() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const fireflyTab = tabs.find(t => t.url && t.url.includes('firefly.adobe.com'));
  if (fireflyTab) {
    await sendMessageToTab(fireflyTab.id, { type: 'PAUSE_BATCH' });
  }
}

async function handleCancelGeneration() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const fireflyTab = tabs.find(t => t.url && t.url.includes('firefly.adobe.com'));
  if (fireflyTab) {
    await chrome.storage.local.remove('currentJob');
    await sendMessageToTab(fireflyTab.id, { type: 'CANCEL_BATCH' });
  }
}

// ============================================
// SMART FILENAME EXTRACTION
// ============================================
function extractSmartFilename(prompt) {
  if (!prompt) return 'generated';

  console.log('🔹 Processing:', prompt.substring(0, 80));

  let cleaned = prompt.trim();

  // STEP 1: Find display text (ALL CAPS or Title Case)
  let displayText = [];

  // Try ALL CAPS (e.g., "SCHOOL SCHEDULE")
  const allCapsMatch = cleaned.match(/\b[A-Z][A-Z\s]{8,}\b/);
  if (allCapsMatch) {
    const capsText = allCapsMatch[0].trim();
    console.log('🔹 Display (ALL CAPS):', capsText);
    displayText = capsText
      .toLowerCase()
      .split(/\s+/)
      .filter(w => w.length > 1);

    cleaned = cleaned.replace(allCapsMatch[0], ' ').trim();
  }
  // Try Title Case (e.g., "Thank You For Watching")
  else {
    const titleCaseMatch = cleaned.match(/\b([A-Z][a-z]+\s+){2,}[A-Z][a-z]+\b/);
    if (titleCaseMatch) {
      const titleText = titleCaseMatch[0].trim();
      console.log('🔹 Display (Title Case):', titleText);
      displayText = titleText
        .toLowerCase()
        .split(/\s+/)
        .filter(w => w.length > 1 && w !== 'for' && w !== 'the' && w !== 'and');

      cleaned = cleaned.replace(titleCaseMatch[0], ' ').trim();
    }
  }

  // STEP 2: AGGRESSIVE CLEANING
  cleaned = cleaned.replace(/\b\d+\s*[:\-x]\s*\d+\b/gi, '');
  cleaned = cleaned.replace(/\b\d+\b/g, '');
  cleaned = cleaned.replace(/\b(square|circle|oval|rectangle|rounded)\b/gi, '');
  cleaned = cleaned.replace(/\b\w+\s+(clean\s+)?background\b/gi, '');
  cleaned = cleaned.replace(/\b(background|isolated|centered|center)\b/gi, '');
  cleaned = cleaned.replace(/\bunused\s+\w+\s+area\b/gi, '');
  cleaned = cleaned.replace(/\b(space\s+outside|outline\s*only)\b/gi, '');
  cleaned = cleaned.replace(/\b(soft|subtle|hard)\s+(gradient|shadow|glow|blur)\b/gi, '');
  cleaned = cleaned.replace(/\b(gradient|shadow|blur|glow|texture)\b/gi, '');
  cleaned = cleaned.replace(/\b(minimalist|cartoon|realistic|modern|vintage)\b/gi, '');
  cleaned = cleaned.replace(/\b(design|create|make)\s+an?\b/gi, '');
  cleaned = cleaned.replace(/\bwith\s+(white|black|color)\s+outlined\b/gi, '');
  cleaned = cleaned.replace(/\s+(outlined|icon|text|element|shape)\b/gi, '');
  cleaned = cleaned.replace(/\bin\s+the\s+(center|middle|corner)\b/gi, '');
  cleaned = cleaned.replace(/\b(with|and|for|the|a|an|in|on|of|to)\b/gi, ' ');
  cleaned = cleaned.replace(/\s*,\s*,/g, ',');
  cleaned = cleaned.replace(/^,|,$/g, '');
  cleaned = cleaned.replace(/\s+/g, ' ');
  cleaned = cleaned.trim();

  console.log('🔹 After clean:', cleaned);

  // STEP 3: Extract subject (LESS aggressive filtering)
  const firstPart = cleaned.split(',')[0].trim();

  const skipWords = new Set([
    'please', 'subscribe', 'watching'
  ]);

  const subjectWords = firstPart
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w.length > 2 && !skipWords.has(w) && /^[a-z]+$/.test(w))
    .slice(0, 3);

  console.log('🔹 Subject:', subjectWords.join('_'));
  console.log('🔹 Display:', displayText.join('_'));

  // STEP 4: COMBINE
  const parts = [];

  if (subjectWords.length > 0) {
    parts.push(...subjectWords);
  }

  if (displayText.length > 0) {
    parts.push(...displayText.slice(0, 4));
  }

  // Fallback
  if (parts.length === 0) {
    const fallback = prompt
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2)
      .slice(0, 4);

    if (fallback.length > 0) {
      parts.push(...fallback);
    } else {
      return 'generated_image';
    }
  }

  const result = parts
    .join('_')
    .replace(/[^a-z0-9_]/gi, '')
    .replace(/_{2,}/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .substring(0, 65);

  console.log('🔹 ✅ RESULT:', result);

  return result;
}

function getFileExtension(type) {
  switch (type) {
    case 'image': return 'png';
    case 'vector': return 'svg';
    case 'video': return 'mp4';
    default: return 'png';
  }
}

// ============================================
// DOWNLOAD INTERCEPTOR
// ============================================
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  console.log('🔍 Download intercepted:', item.filename);

  const isFirefly = (item.referrer && item.referrer.includes('firefly')) ||
    (item.url && (item.url.includes('adobe') || item.url.includes('firefly'))) ||
    (item.filename && item.filename.includes('Firefly'));

  if (!isFirefly) return false;

  (async () => {
    try {
      const data = await chrome.storage.local.get('currentJob');
      let settings = data.currentJob;

      if (!settings) {
        console.log('   ❌ No active job.');
        settings = {
          baseFolder: 'Firefly_Images',
          type: 'image',
          prompts: ['generated_image'],
          currentPromptIndex: 0
        };
      }

      let currentPrompt = 'generated';
      if (settings.prompts && settings.prompts.length > 0) {
        if (settings.currentPromptIndex < settings.prompts.length) {
          currentPrompt = settings.prompts[settings.currentPromptIndex];
        } else {
          currentPrompt = settings.prompts[settings.prompts.length - 1];
        }
      }

      const folder = settings.baseFolder || 'Firefly_Images';
      const extension = getFileExtension(settings.type);
      const smartName = extractSmartFilename(currentPrompt);
      const finalFilename = `${smartName}.${extension}`;
      const fullPath = `${folder}/${finalFilename}`;

      console.log('   ✅ Target:', fullPath);

      suggest({ filename: fullPath, conflictAction: 'uniquify' });

      if (data.currentJob) {
        settings.currentPromptIndex++;
        await chrome.storage.local.set({ 'currentJob': settings });
      }
    } catch (error) {
      console.error('Error in download listener:', error);
      suggest({ filename: 'Firefly_Images/error_saved.png', conflictAction: 'uniquify' });
    }
  })();

  return true;
});

// ============================================
// GOOGLE DRIVE TOKEN MANAGER
// ============================================
// Mirrors the Mama Banana web app: the access token is refreshed LAZILY — at the
// moment an upload actually needs it — never on a background timer. Google's
// browser flow issues ~1h tokens and no refresh token, so a timer would just
// produce an unexplained popup every hour.
//
// This lives in the service worker because chrome.identity is NOT available to
// content scripts. The previous in-page refresh could never succeed there.

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

// Treat a token as expired one minute early, so it can't die mid-upload.
const TOKEN_EXPIRY_SAFETY_MS = 60 * 1000;

async function getDriveAuthState() {
  const data = await chrome.storage.local.get(['settings', 'gdriveTokenExpiresAt']);
  const settings = data.settings || {};
  return {
    clientId: settings.gdriveClientId || '',
    token: settings.gdriveAccessToken || '',
    expiresAt: data.gdriveTokenExpiresAt || 0
  };
}

// Equivalent of Mama Banana's hasValidToken(): present AND not expired.
function isDriveTokenValid(state) {
  return !!state.token && Date.now() < state.expiresAt;
}

async function persistDriveToken(token, expiresInSeconds) {
  const data = await chrome.storage.local.get(['settings']);
  const settings = data.settings || {};
  const expiresAt = Date.now() + (expiresInSeconds * 1000) - TOKEN_EXPIRY_SAFETY_MS;

  await chrome.storage.local.set({
    settings: { ...settings, gdriveAccessToken: token },
    gdriveTokenExpiresAt: expiresAt
  });

  // Keep an open sidebar's token field in sync, so a later settings save can't
  // write the stale token back over the fresh one.
  chrome.runtime.sendMessage({ type: 'DRIVE_TOKEN_UPDATED', data: { token } }).catch(() => { });

  return token;
}

async function clearDriveToken() {
  const data = await chrome.storage.local.get(['settings']);
  const settings = data.settings || {};
  await chrome.storage.local.set({
    settings: { ...settings, gdriveAccessToken: '' },
    gdriveTokenExpiresAt: 0
  });
  chrome.runtime.sendMessage({ type: 'DRIVE_TOKEN_UPDATED', data: { token: '' } }).catch(() => { });
}

/**
 * Run Google's OAuth flow. interactive=false attempts a silent refresh that
 * succeeds when the user still has a live Google session and has already
 * consented — the common case. Resolves null on any failure so the caller can
 * decide whether to escalate.
 */
function launchDriveAuth(clientId, interactive) {
  return new Promise((resolve) => {
    if (!chrome.identity || !chrome.identity.launchWebAuthFlow) {
      console.warn('chrome.identity unavailable in this context');
      resolve(null);
      return;
    }

    const redirectUri = chrome.identity.getRedirectURL();
    let authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
      `client_id=${encodeURIComponent(clientId)}&` +
      `response_type=token&` +
      `redirect_uri=${encodeURIComponent(redirectUri)}&` +
      `scope=${encodeURIComponent(DRIVE_SCOPE)}`;

    // prompt=none asks Google to return immediately rather than render any UI.
    if (!interactive) authUrl += '&prompt=none';

    chrome.identity.launchWebAuthFlow({ url: authUrl, interactive }, (redirectUrl) => {
      if (chrome.runtime.lastError || !redirectUrl) {
        console.log(`Drive auth (interactive=${interactive}) did not return a token:`,
          chrome.runtime.lastError?.message || 'no redirect URL');
        resolve(null);
        return;
      }

      const tokenMatch = redirectUrl.match(/[#&?]access_token=([^&]+)/);
      if (!tokenMatch) {
        resolve(null);
        return;
      }

      // Google reports the real lifetime; fall back to 1h if it's ever absent.
      const expiresMatch = redirectUrl.match(/[#&?]expires_in=([^&]+)/);
      const expiresIn = Number(expiresMatch && expiresMatch[1]) || 3600;

      resolve({ token: decodeURIComponent(tokenMatch[1]), expiresIn });
    });
  });
}

/**
 * The single entry point for "give me a token I can upload with".
 * Cached if still valid → silent refresh → interactive sign-in as last resort.
 */
async function getValidDriveToken({ allowInteractive = true } = {}) {
  const state = await getDriveAuthState();

  if (isDriveTokenValid(state)) return state.token;

  if (!state.clientId) {
    throw new Error('Google Client ID is not set. Open the extension panel and connect Google Drive first.');
  }

  console.log('🔄 Drive token missing or expired — refreshing silently...');
  let result = await launchDriveAuth(state.clientId, false);

  if (!result && allowInteractive) {
    console.log('🔑 Silent refresh unavailable — asking Google interactively...');
    result = await launchDriveAuth(state.clientId, true);
  }

  if (!result) {
    throw new Error('Google Drive sign-in failed or was cancelled. Please reconnect Google Drive in the extension panel.');
  }

  await persistDriveToken(result.token, result.expiresIn);
  console.log('✅ Drive token refreshed');
  return result.token;
}

// ============================================
// SETTINGS STORAGE
// ============================================
async function getSettings() {
  const result = await chrome.storage.local.get(['settings']);
  return result.settings || {
    delayBetweenGenerations: 3000,
    batchSize: 1,
    useTimingInterval: true,
    generationDelay: 15,
    uploadToDrive: false,
    gdriveFolderId: '',
    gdriveAccessToken: '',
    download: {
      baseFolder: 'FireflyAuto',
      autoDownload: false
    }
  };
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
  console.log('Settings saved');
}

// ============================================
// STATISTICS
// ============================================
async function getStats() {
  const result = await chrome.storage.local.get(['stats']);
  return result.stats || {
    totalGenerated: 0,
    successRate: 0
  };
}

async function updateStats(count) {
  const current = await getStats();
  const newTotal = (current.totalGenerated || 0) + count;
  await chrome.storage.local.set({
    stats: {
      ...current,
      totalGenerated: newTotal
    }
  });
}

// ============================================
// DOWNLOAD COMPLETION TRACKING
// ============================================
chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state && delta.state.current === 'complete') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const fireflyTab = tabs.find(t => t.url && t.url.includes('firefly.adobe.com'));
      if (fireflyTab) {
        sendMessageToTab(fireflyTab.id, { type: 'DOWNLOAD_COMPLETE_NATIVE' }).catch(() => { });
      }
    });
  }
});

console.log('✅ Background service worker ready');
