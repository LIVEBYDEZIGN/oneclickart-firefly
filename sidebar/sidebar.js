// Sidebar Controller
import { FileHandler } from '../modules/fileHandler.js';
import { StorageManager } from '../modules/storage.js';

let currentTab = 'image';
let prompts = [];
let isGenerating = false;
let startTime = null;
let timerInterval = null;
let stats = {
    completed: 0,
    total: 0,
    success: 0,
    failed: 0
};
let referenceImages = [];

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    await initializeSidebar();
    setupEventListeners();
    await loadSettings();
    await loadLogs();
});

// Initialize sidebar
async function initializeSidebar() {
    console.log('Sidebar initialized');
    // Set default tab and folder  name
    switchTab('image');
}

// Setup event listeners
function setupEventListeners() {
    // Tab navigation
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            switchTab(tab);
        });
    });

    // File upload
    document.getElementById('uploadBtn').addEventListener('click', () => {
        document.getElementById('fileInput').click();
    });

    document.getElementById('fileInput').addEventListener('change', handleFileUpload);

    // Edit prompts
    document.getElementById('clearPromptsBtn').addEventListener('click', clearPrompts);
    document.getElementById('promptsTextarea').addEventListener('input', handlePromptsEdit);

    // Control buttons
    document.getElementById('startBtn').addEventListener('click', startGeneration);
    document.getElementById('pauseBtn').addEventListener('click', pauseGeneration);
    document.getElementById('cancelBtn').addEventListener('click', cancelGeneration);

    // Log actions
    document.getElementById('exportLogBtn').addEventListener('click', exportLogs);
    document.getElementById('clearLogBtn').addEventListener('click', clearLogs);

    // Collapsible sections
    document.querySelectorAll('.collapsible .collapse-header').forEach(header => {
        header.addEventListener('click', () => {
            header.parentElement.classList.toggle('collapsed');
        });
    });

    // Settings changes - auto-save
    document.querySelectorAll('input, select').forEach(input => {
        input.addEventListener('change', saveSettings);
    });

    // Apply Folder Button
    const applyFolderBtn = document.getElementById('applyFolderBtn');
    if (applyFolderBtn) {
        applyFolderBtn.addEventListener('click', () => {
            const baseFolder = document.getElementById('baseFolder').value;
            const settings = {
                download: {
                    baseFolder: baseFolder,
                    autoDownload: document.getElementById('autoDownload').checked,
                    autoRetry: document.getElementById('autoRetry').checked
                }
            };
            // Save to storage
            chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', data: settings });

            // Update Label
            updatePathLabel(baseFolder);

            // Visual feedback
            const originalText = applyFolderBtn.textContent;
            applyFolderBtn.textContent = 'Saved!';
            applyFolderBtn.style.backgroundColor = 'var(--success-color)';

            setTimeout(() => {
                applyFolderBtn.textContent = originalText;
                applyFolderBtn.style.backgroundColor = '';
            }, 1500);
        });
    }

    // Timing settings toggle
    const useTimingInterval = document.getElementById('useTimingInterval');
    if (useTimingInterval) {
        useTimingInterval.addEventListener('change', () => {
            const timingDelayGroup = document.getElementById('timingDelayGroup');
            if (timingDelayGroup) {
                timingDelayGroup.style.display = useTimingInterval.checked ? 'block' : 'none';
            }
            const autoDownload = document.getElementById('autoDownload');
            if (autoDownload) {
                if (useTimingInterval.checked) {
                    autoDownload.checked = false;
                    autoDownload.disabled = true;
                } else {
                    autoDownload.disabled = false;
                }
            }
            saveSettings();
        });
    }

    // Google Drive credentials collapsible toggle
    const gdriveHeaderToggle = document.getElementById('gdriveHeaderToggle');
    if (gdriveHeaderToggle) {
        gdriveHeaderToggle.addEventListener('click', () => {
            const gdriveConfigGroup = document.getElementById('gdriveConfigGroup');
            const gdriveToggleIcon = document.getElementById('gdriveToggleIcon');
            if (gdriveConfigGroup) {
                const isHidden = gdriveConfigGroup.style.display === 'none';
                gdriveConfigGroup.style.display = isHidden ? 'block' : 'none';
                if (gdriveToggleIcon) gdriveToggleIcon.textContent = isHidden ? '▲' : '▼';
            }
        });
    }

    // Reference Images Handlers
    const addRefImgBtn = document.getElementById('addRefImgBtn');
    const refFileInput = document.getElementById('refFileInput');

    if (addRefImgBtn && refFileInput) {
        addRefImgBtn.addEventListener('click', () => {
            if (referenceImages.length >= 4) {
                alert('Maximum 4 reference images allowed.');
                return;
            }
            refFileInput.click();
        });

        refFileInput.addEventListener('change', async (e) => {
            const files = Array.from(e.target.files);
            if (!files.length) return;

            const remaining = 4 - referenceImages.length;
            const filesToProcess = files.slice(0, remaining);

            for (const file of filesToProcess) {
                const dataUrl = await new Promise((resolve) => {
                    const reader = new FileReader();
                    reader.onload = (evt) => resolve(evt.target.result);
                    reader.readAsDataURL(file);
                });
                referenceImages.push(dataUrl);
            }

            refFileInput.value = '';
            renderRefImages();
            await saveSettings();
        });
    }

    if (gdriveClientId) {
        gdriveClientId.addEventListener('change', saveSettings);
    }
    if (gdriveFolderId) {
        gdriveFolderId.addEventListener('change', saveSettings);
    }
    if (gdriveAccessToken) {
        gdriveAccessToken.addEventListener('change', saveSettings);
    }

    if (btnAuthorizeDrive) {
        btnAuthorizeDrive.addEventListener('click', async () => {
            const clientId = document.getElementById('gdriveClientId')?.value.trim();
            if (!clientId) {
                alert('Please enter your Google Client ID first!');
                return;
            }

            btnAuthorizeDrive.textContent = '⏳ Signing in...';

            // The service worker owns all Drive auth (it's the only context where
            // chrome.identity exists) and records the token's real expiry, so the
            // publish path can refresh it silently later instead of failing.
            try {
                const response = await chrome.runtime.sendMessage({
                    type: 'CONNECT_DRIVE',
                    data: { clientId }
                });

                btnAuthorizeDrive.textContent = '🔑 Connect Google Drive';

                if (response && response.success) {
                    document.getElementById('gdriveAccessToken').value = response.data.token;
                    updateDriveAuthStatus(true);
                    addLog('🟢 Google Drive connected successfully!', 'success');
                    return;
                }

                const err = response?.error || 'Sign-in did not complete';
                addLog(`Auth Note: ${err}`, 'warning');

                // Escape hatch kept for the settings screen only — never during a
                // publish, so it can't interrupt a run.
                const token = prompt(`Google sign-in note: (${err}). If you have an Access Token, paste it here:`);
                if (token && token.trim()) {
                    document.getElementById('gdriveAccessToken').value = token.trim();
                    updateDriveAuthStatus(true);
                    await saveSettings();
                    await chrome.storage.local.set({
                        gdriveTokenExpiresAt: Date.now() + (3600 * 1000) - (60 * 1000)
                    });
                    addLog('Google Drive token saved!', 'success');
                }
            } catch (err) {
                btnAuthorizeDrive.textContent = '🔑 Connect Google Drive';
                addLog(`Auth Error: ${err.message}`, 'error');
            }
        });
    }

    // Publish to Google Drive button listener
    const publishDriveBtn = document.getElementById('publishDriveBtn');
    if (publishDriveBtn) {
        publishDriveBtn.addEventListener('click', async () => {
            const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
            const fireflyTab = tabs.find(t => t.url && t.url.includes('firefly.adobe.com'));
            if (fireflyTab) {
                const settings = getSettings();
                publishDriveBtn.disabled = true;
                publishDriveBtn.textContent = '⏳ Publishing...';

                try {
                    let response;
                    try {
                        response = await chrome.tabs.sendMessage(fireflyTab.id, {
                            type: 'PUBLISH_TO_DRIVE',
                            data: { settings }
                        });
                    } catch (msgErr) {
                        // Injection fallback if content script isn't active
                        await chrome.scripting.executeScript({
                            target: { tabId: fireflyTab.id },
                            files: ['content.js']
                        });
                        await new Promise(r => setTimeout(r, 300));
                        response = await chrome.tabs.sendMessage(fireflyTab.id, {
                            type: 'PUBLISH_TO_DRIVE',
                            data: { settings }
                        });
                    }

                    publishDriveBtn.disabled = false;
                    publishDriveBtn.textContent = '🚀 Publish';

                    if (response && response.success) {
                        addLog(`☁️ Published ${response.filename} to Google Drive!`, 'success');
                    } else if (response && response.error) {
                        addLog(`❌ Publish Error: ${response.error}`, 'error');
                    }
                } catch (err) {
                    publishDriveBtn.disabled = false;
                    publishDriveBtn.textContent = '🚀 Publish';
                    addLog(`Publish Error: ${err.message}`, 'error');
                }
            } else {
                alert('Please open Adobe Firefly in your active tab.');
            }
        });
    }
}

function updateDriveAuthStatus(isConnected) {
    const statusEl = document.getElementById('gdriveAuthStatus');
    if (statusEl) {
        if (isConnected) {
            statusEl.textContent = '🟢 Connected to Google Drive';
            statusEl.style.color = '#4CAF50';
        } else {
            statusEl.textContent = 'Not connected';
            statusEl.style.color = '#aaa';
        }
    }
}

function updatePathLabel(folderName) {
    const label = document.getElementById('currentPathLabel');
    if (label) {
        label.textContent = `Current: ${folderName}`;
    }
}

// Switch tab
function switchTab(tab) {
    currentTab = tab;

    // Update tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tab);
    });

    // Update base folder name based on tab
    const baseFolderInput = document.getElementById('baseFolder');
    let folderName = 'Firefly_Images';

    if (tab === 'image') {
        folderName = 'Firefly_Images';
    } else if (tab === 'vector') {
        folderName = 'Firefly_Vector';
    } else if (tab === 'video') {
        folderName = 'Firefly_Videos';
    }

    baseFolderInput.value = folderName;
    updatePathLabel(folderName);

    // Save the new folder name
    saveSettings();

    console.log('Switched to tab:', tab);
}

// Handle file upload
async function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        addLog('Loading file...', 'info');

        prompts = await FileHandler.parseFile(file);

        // Update UI
        const fileNameDiv = document.getElementById('fileName');
        fileNameDiv.textContent = `📄 ${file.name}`;
        fileNameDiv.style.display = 'flex';

        document.getElementById('promptCount').textContent = `${prompts.length} prompts`;
        document.getElementById('promptsTextarea').value = prompts.join('\n');
        document.getElementById('startBtn').disabled = false;

        addLog(`Loaded ${prompts.length} prompts from ${file.name}`, 'success');
    } catch (error) {
        console.error('File upload error:', error);
        addLog(`Error loading file: ${error.message}`, 'error');
    }
}

// Clear prompts
function clearPrompts() {
    document.getElementById('promptsTextarea').value = '';
    document.getElementById('fileName').style.display = 'none';
    document.getElementById('fileInput').value = ''; // Reset file input
    handlePromptsEdit(); // Update state
}

// Handle prompts edit
function handlePromptsEdit() {
    const textarea = document.getElementById('promptsTextarea');
    prompts = textarea.value.split('\n').filter(p => p.trim());
    document.getElementById('promptCount').textContent = `${prompts.length} prompts`;
    document.getElementById('startBtn').disabled = prompts.length === 0;
}

// Start generation
async function startGeneration() {
    if (prompts.length === 0) return;

    // DEBOUNCE: Prevent duplicate calls if already generating
    if (isGenerating) {
        console.log('⚠️ Generation already in progress, ignoring duplicate call');
        return;
    }

    isGenerating = true;
    startTime = Date.now();

    // Reset stats
    stats = {
        completed: 0,
        total: prompts.length,
        success: 0,
        failed: 0
    };

    updateProgress();

    // Show control actions
    document.getElementById('startBtn').classList.add('hidden');
    document.getElementById('controlActions').classList.remove('hidden');

    // Start timer
    timerInterval = setInterval(updateTimer, 1000);

    // Get settings
    const settings = getSettings();

    addLog(`Starting generation: ${prompts.length} prompts (${currentTab})`, 'info');

    // Send to background
    chrome.runtime.sendMessage({
        type: 'START_GENERATION',
        data: {
            prompts,
            type: currentTab,
            settings
        }
    }, (response) => {
        if (chrome.runtime.lastError) {
            console.error('Error starting generation:', chrome.runtime.lastError);
            addLog(`Error: ${chrome.runtime.lastError.message}`, 'error');
            resetControls();
        } else if (response && !response.success) {
            addLog(`Error: ${response.error || 'Failed to start generation'}`, 'error');
            resetControls();
        }
    });
}

// Pause generation
function pauseGeneration() {
    chrome.runtime.sendMessage({ type: 'PAUSE_GENERATION' });
    addLog('Generation paused', 'warning');
    document.getElementById('pauseBtn').innerHTML = '▶️ Resume';
    document.getElementById('pauseBtn').onclick = resumeGeneration;
}

// Resume generation
function resumeGeneration() {
    chrome.runtime.sendMessage({ type: 'RESUME_GENERATION' });
    addLog('Generation resumed', 'info');
    document.getElementById('pauseBtn').innerHTML = '⏸️ Pause';
    document.getElementById('pauseBtn').onclick = pauseGeneration;
}

// Cancel generation
function cancelGeneration() {
    chrome.runtime.sendMessage({ type: 'CANCEL_GENERATION' });
    addLog('Generation cancelled', 'error');
    resetControls();
}

// Reset controls
function resetControls() {
    isGenerating = false;
    document.getElementById('startBtn').classList.remove('hidden');
    document.getElementById('controlActions').classList.add('hidden');

    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

// Update progress
function updateProgress() {
    const percent = stats.total > 0 ? (stats.completed / stats.total) * 100 : 0;

    document.getElementById('progressFill').style.width = `${percent}%`;
    document.getElementById('completedCount').textContent = `${stats.completed}/${stats.total}`;
    document.getElementById('successCount').textContent = stats.success;
    document.getElementById('failedCount').textContent = stats.failed;
}

// Update timer
function updateTimer() {
    if (!startTime) return;

    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;

    document.getElementById('elapsedTime').textContent =
        minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

// Get settings
function getSettings() {
    return {
        delayBetweenGenerations: 3000,  // Default 3s
        batchSize: 1, // Default 1
        useTimingInterval: document.getElementById('useTimingInterval') ? document.getElementById('useTimingInterval').checked : true,
        generationDelay: document.getElementById('generationDelay') ? (parseInt(document.getElementById('generationDelay').value, 10) || 15) : 15,
        referenceImages: referenceImages || [],
        uploadToDrive: document.getElementById('uploadToDrive') ? document.getElementById('uploadToDrive').checked : false,
        gdriveClientId: document.getElementById('gdriveClientId') ? document.getElementById('gdriveClientId').value.trim() : '',
        gdriveFolderId: document.getElementById('gdriveFolderId') ? document.getElementById('gdriveFolderId').value.trim() : '',
        gdriveAccessToken: document.getElementById('gdriveAccessToken') ? document.getElementById('gdriveAccessToken').value.trim() : '',
        download: {
            baseFolder: document.getElementById('baseFolder').value,
            autoDownload: document.getElementById('autoDownload').checked,
            autoRetry: document.getElementById('autoRetry').checked
        }
    };
}

// Save settings
async function saveSettings() {
    const settings = getSettings();
    await chrome.storage.local.set({ settings });
    await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        data: settings
    });
}

// Load settings
async function loadSettings() {
    try {
        const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
        if (response.success && response.data) {
            const settings = response.data;

            // Timing settings
            const useTimingInterval = document.getElementById('useTimingInterval');
            const generationDelay = document.getElementById('generationDelay');
            const timingDelayGroup = document.getElementById('timingDelayGroup');

            if (useTimingInterval) {
                const isTimingActive = settings.useTimingInterval !== false;
                useTimingInterval.checked = isTimingActive;
                if (timingDelayGroup) {
                    timingDelayGroup.style.display = isTimingActive ? 'block' : 'none';
                }
                const autoDownload = document.getElementById('autoDownload');
                if (autoDownload && isTimingActive) {
                    autoDownload.checked = false;
                    autoDownload.disabled = true;
                }
            }
            if (generationDelay && settings.generationDelay) {
                generationDelay.value = settings.generationDelay;
            }

            // Google Drive settings
            const gdriveConfigGroup = document.getElementById('gdriveConfigGroup');
            const gdriveToggleIcon = document.getElementById('gdriveToggleIcon');
            const gdriveClientId = document.getElementById('gdriveClientId');
            const gdriveFolderId = document.getElementById('gdriveFolderId');
            const gdriveAccessToken = document.getElementById('gdriveAccessToken');

            if (gdriveClientId && settings.gdriveClientId) {
                gdriveClientId.value = settings.gdriveClientId;
            }
            if (gdriveFolderId && settings.gdriveFolderId) {
                gdriveFolderId.value = settings.gdriveFolderId;
            }
            if (gdriveAccessToken && settings.gdriveAccessToken) {
                gdriveAccessToken.value = settings.gdriveAccessToken;
                updateDriveAuthStatus(true);
            }

            if (Array.isArray(settings.referenceImages)) {
                referenceImages = settings.referenceImages;
                renderRefImages();
            }

            const isConfigured = !!(settings.gdriveClientId || settings.gdriveFolderId || settings.gdriveAccessToken);
            if (gdriveConfigGroup) {
                gdriveConfigGroup.style.display = isConfigured ? 'none' : 'block';
                if (gdriveToggleIcon) gdriveToggleIcon.textContent = isConfigured ? '▼' : '▲';
            }

            // Download settings
            if (settings.download) {
                // Already set by switchTab during init
                const autoDownload = document.getElementById('autoDownload');
                const autoRetry = document.getElementById('autoRetry');
                const baseFolder = document.getElementById('baseFolder');

                if (autoDownload) autoDownload.checked = settings.download.autoDownload !== false;
                if (autoRetry) autoRetry.checked = settings.download.autoRetry === true;
                if (baseFolder && settings.download.baseFolder) {
                    baseFolder.value = settings.download.baseFolder;
                    updatePathLabel(settings.download.baseFolder);
                }
            }
        }
    } catch (error) {
        console.error('Error loading settings:', error);
    }
}

// Add log entry
function addLog(message, type = 'info') {
    const logConsole = document.getElementById('logConsole');
    const timestamp = new Date().toLocaleTimeString();

    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.innerHTML = `
    <span class="log-timestamp">[${timestamp}]</span>
    <span class="log-type">[${currentTab.toUpperCase()}]</span>
    <span class="log-message">${message}</span>
  `;

    logConsole.appendChild(entry);
    logConsole.scrollTop = logConsole.scrollHeight;

    // Save to storage via background
    chrome.runtime.sendMessage({
        type: 'ADD_LOG',
        data: { timestamp, type: currentTab, status: type, message }
    });
}

// Load logs
async function loadLogs() {
    try {
        const response = await chrome.runtime.sendMessage({
            type: 'GET_LOGS',
            data: { limit: 100 }
        });

        if (response.success && response.data) {
            const logConsole = document.getElementById('logConsole');
            logConsole.innerHTML = '';

            response.data.forEach(log => {
                const entry = document.createElement('div');
                entry.className = `log-entry ${log.status}`;
                entry.innerHTML = `
          <span class="log-timestamp">[${log.timestamp}]</span>
          <span class="log-type">[${log.type.toUpperCase()}]</span>
          <span class="log-message">${log.message}</span>
        `;
                logConsole.appendChild(entry);
            });

            logConsole.scrollTop = logConsole.scrollHeight;
        }
    } catch (error) {
        console.error('Error loading logs:', error);
    }
}

// Export logs
async function exportLogs() {
    addLog('Exporting logs...', 'info');
    await chrome.runtime.sendMessage({ type: 'EXPORT_LOGS' });
}

// Clear logs
function clearLogs() {
    if (confirm('Clear all logs?')) {
        document.getElementById('logConsole').innerHTML = '';
        addLog('Logs cleared', 'info');
    }
}

function renderRefImages() {
    const container = document.getElementById('refImgPreviewContainer');
    const countSpan = document.getElementById('refImageCount');
    if (!container) return;

    if (countSpan) {
        countSpan.textContent = `${referenceImages.length}/4`;
    }

    container.innerHTML = '';
    referenceImages.forEach((dataUrl, index) => {
        const item = document.createElement('div');
        item.className = 'ref-img-item';

        const img = document.createElement('img');
        img.src = dataUrl;

        const removeBtn = document.createElement('button');
        removeBtn.className = 'ref-img-remove-btn';
        removeBtn.innerHTML = '×';
        removeBtn.title = 'Remove Image';
        removeBtn.onclick = async (e) => {
            e.stopPropagation();
            referenceImages.splice(index, 1);
            renderRefImages();
            await saveSettings();
        };

        item.appendChild(img);
        item.appendChild(removeBtn);
        container.appendChild(item);
    });
}

// Listen for messages from background
//
// Only the notifications below belong to this panel. Anything else — notably
// GET_DRIVE_TOKEN, which the service worker answers asynchronously — must fall
// through untouched.
//
// chrome.runtime.sendMessage broadcasts to every extension context, so this
// panel and the service worker both receive each request, and only the FIRST
// reply reaches the sender. This listener used to reply {success:true} to
// everything, which meant an open panel always beat the worker and handed the
// sender an empty response.
const PANEL_MESSAGE_TYPES = [
    'PROGRESS_UPDATE',
    'STATUS_UPDATE',
    'GENERATION_COMPLETE',
    'DOWNLOAD_COMPLETE',
    'BATCH_COMPLETE',
    'DRIVE_TOKEN_UPDATED'
];

chrome.runtime.onMessage.addListener((message) => {
    if (!message || !PANEL_MESSAGE_TYPES.includes(message.type)) return;

    switch (message.type) {
        case 'PROGRESS_UPDATE':
            stats.completed = message.data.current;
            stats.total = message.data.total;
            if (message.data.status === 'success') stats.success++;
            if (message.data.status === 'error') stats.failed++;
            updateProgress();

            if (message.data.error) {
                addLog(`Error: ${message.data.error}`, 'error');
            }
            break;

        case 'STATUS_UPDATE':
            addLog(message.data.message, message.data.status || 'info');
            break;

        case 'GENERATION_COMPLETE':
            addLog(`Generated: "${message.data.prompt}"`, 'success');
            break;

        case 'DOWNLOAD_COMPLETE':
            addLog('Download completed', 'success');
            break;

        case 'BATCH_COMPLETE':
            addLog(`Batch complete: ${message.data.totalProcessed} processed`, 'info');
            resetControls();
            break;

        // The service worker refreshed the token in the background. Mirror it into
        // the field so a later settings save can't overwrite it with a stale one.
        case 'DRIVE_TOKEN_UPDATED': {
            const tokenField = document.getElementById('gdriveAccessToken');
            if (tokenField) tokenField.value = message.data?.token || '';
            updateDriveAuthStatus(!!message.data?.token);
            break;
        }
    }

    // Deliberately no sendResponse — these are one-way notifications, and the
    // service worker already replies to every message it receives.
});

console.log('Sidebar controller loaded');
