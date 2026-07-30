// ============================================
// FIREFLY AUTO - CONTENT SCRIPT
// Powerful & Robust Version
// ============================================

console.log('🚀 Firefly Auto Content Script Loaded');

// ============================================
// INITIALIZATION GUARD - Prevent Duplicate Execution
// ============================================
if (window.fireflyAutoInitialized) {
    console.log('⚠️ Firefly Auto already initialized, skipping duplicate initialization');
} else {
    window.fireflyAutoInitialized = true;
    console.log('✅ Initializing Firefly Auto...');

    // ============================================
    // STATE MANAGEMENT
    // ============================================
    let currentBatch = null;
    let currentIndex = 0;
    let isPaused = false;
    let isCancelled = false;

    const CONFIG = {
        TIMEOUT: 10000,
        MAX_RETRIES: 3,
        DELAY_BETWEEN: 3000,
        VIDEO_GEN_TIMEOUT: 180000,  // 3 minutes
        IMAGE_GEN_TIMEOUT: 90000     // 90 seconds
    };

    // ============================================
    // MESSAGE HANDLER
    // ============================================
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        handleMessage(message, sendResponse);
        return true;
    });

    async function handleMessage(message, sendResponse) {
        try {
            switch (message.type) {
                case 'START_BATCH':
                    console.log('🔔 START_BATCH received at', Date.now());
                    console.log('   Current lock state:', sessionStorage.getItem('fireflyAuto_batchLock'));
                    await startBatch(message.data);
                    break;
                case 'PAUSE_BATCH':
                    isPaused = true;
                    break;
                case 'RESUME_BATCH':
                    isPaused = false;
                    break;
                case 'CANCEL_BATCH':
                    isCancelled = true;
                    break;
                case 'PUBLISH_TO_DRIVE':
                    handlePublishToDrive(message.data.settings)
                        .then((result) => sendResponse({ success: true, filename: result.filename }))
                        .catch((err) => sendResponse({ success: false, error: err.message }));
                    return true;
            }
            sendResponse({ success: true });
        } catch (error) {
            console.error('❌ Message handler error:', error);
            sendResponse({ success: false, error: error.message });
        }
    }

    // ============================================
    // BATCH PROCESSING - ULTRA-AGGRESSIVE LOCK
    // ============================================
    const BATCH_LOCK_KEY = 'fireflyAuto_batchLock';
    const LOCK_TIMEOUT_MS = 5000; // 5 seconds

    async function startBatch(data) {
        // ULTRA-AGGRESSIVE GUARD: sessionStorage lock with timestamp
        const now = Date.now();
        const lockData = sessionStorage.getItem(BATCH_LOCK_KEY);

        if (lockData) {
            const lockTime = parseInt(lockData);
            const lockAge = now - lockTime;

            if (lockAge < LOCK_TIMEOUT_MS) {
                console.log(`⚠️⚠️ BATCH LOCKED - Rejecting duplicate (lock age: ${lockAge}ms)`);
                return; // REJECT!
            } else {
                console.log(`⚠️ Stale lock detected (age: ${lockAge}ms), clearing...`);
            }
        }

        // Acquire lock
        sessionStorage.setItem(BATCH_LOCK_KEY, now.toString());
        console.log(`🔒 Batch lock ACQUIRED at ${now}`);

        currentBatch = data;
        currentIndex = 0;
        isPaused = false;
        isCancelled = false;

        console.log(`📦 Starting batch: ${data.prompts.length} prompts (${data.type})`);

        try {
            await processBatch();
        } finally {
            // Always release lock, even if error
            sessionStorage.removeItem(BATCH_LOCK_KEY);
            console.log('🔓 Batch lock RELEASED');
        }
    }

    async function processBatch() {
        const failedPrompts = [];
        let isRetrying = false;

        // Check if this is a retry run (passed via data)
        if (currentBatch.isRetryRun) {
            isRetrying = true;
            console.log('🔄 Starting RETRY run for failed prompts');
        }

        while (currentIndex < currentBatch.prompts.length && !isCancelled) {
            // Handle pause
            if (isPaused) {
                await waitForResume();
            }

            if (isCancelled) break;

            const prompt = currentBatch.prompts[currentIndex];
            const progressIndex = isRetrying ? `Retry ${currentIndex + 1}` : currentIndex + 1;
            console.log(`\n🎨 [${progressIndex}/${currentBatch.prompts.length}] Processing: "${prompt}"`);

            try {
                await generateContent(prompt, currentBatch.type, currentBatch.settings);
                notifyProgress(currentIndex + 1, currentBatch.prompts.length, 'success');
                currentIndex++;

                // Delay between generations
                if (currentIndex < currentBatch.prompts.length) {
                    await sleep(currentBatch.settings?.delayBetweenGenerations || CONFIG.DELAY_BETWEEN);
                }
            } catch (error) {
                console.error(`❌ Error processing prompt ${currentIndex + 1}:`, error.message);
                notifyProgress(currentIndex + 1, currentBatch.prompts.length, 'error', error.message);

                // Track failed prompt
                failedPrompts.push(prompt);
                currentIndex++;
            }
        }

        // Auto-Retry Logic
        if (!isCancelled && !isRetrying && failedPrompts.length > 0) {
            if (currentBatch.settings?.download?.autoRetry) {
                console.log(`⚠️ ${failedPrompts.length} prompts failed. Auto-retrying...`);

                // Wait a bit before retrying
                await sleep(5000);

                // Recursive call for retry
                currentBatch.prompts = failedPrompts;
                currentBatch.isRetryRun = true;
                currentIndex = 0;

                await processBatch();
                return; // Exit current stack
            }
        }

        console.log('✅ Batch processing complete');
        chrome.runtime.sendMessage({
            type: 'BATCH_COMPLETE',
            data: { totalProcessed: currentIndex }
        });
    }

    async function waitForResume() {
        return new Promise(resolve => {
            const checkInterval = setInterval(() => {
                if (!isPaused || isCancelled) {
                    clearInterval(checkInterval);
                    resolve();
                }
            }, 500);
        });
    }

    // ============================================
    // CONTENT GENERATION
    // ============================================
    async function generateContent(prompt, type, settings) {
        const useTimingInterval = settings?.useTimingInterval || false;
        const delaySecs = parseInt(settings?.generationDelay, 10) || 15;

        console.log(`🚀 Generating ${type} (Timing Mode: ${useTimingInterval})...`);

        // Log essential generation start for this prompt
        logToSidebar(`Generating: "${prompt.substring(0, 45)}${prompt.length > 45 ? '...' : ''}"`, 'info');

        // --- RATE LIMIT EMERGENCY INTERCEPT ---
        const slowDownModal = deepQuerySelector('firefly-commerce-slow-down-modal');
        if (slowDownModal && slowDownModal.getBoundingClientRect().width > 0) {
            const okBtn = deepQuerySelector('sp-button[data-testid="intro-modal-cta"]', slowDownModal);
            if (okBtn) {
                logToSidebar('⚠️ Rate Limit Hit! 65s Penalty...', 'warning');
                await simulateClickAsync(okBtn);
                const targetTime = Date.now() + 65000;
                while (Date.now() < targetTime && !isCancelled) {
                    if (isPaused) {
                        await waitForResume();
                    }
                    await sleep(1000);
                }
            }
        }

        if (useTimingInterval) {
            // Click Edit New
            const editNewBtn = deepQuerySelector('sp-button[data-testid="edit-new-button"], .edit-new-button');
            if (editNewBtn) {
                await simulateClickAsync(editNewBtn);
                await sleep(1500); // Wait for transition
            }
        }

        // 1. Find and fill prompt input box
        const inputBox = await findInputBox(useTimingInterval);
        await fillPrompt(inputBox, prompt);

        // 1.5. Upload Reference Images if configured
        if (settings?.referenceImages && settings.referenceImages.length > 0) {
            await uploadReferenceImagesToFirefly(settings.referenceImages);
        }

        // 2. Trigger generation
        await triggerGeneration(inputBox, useTimingInterval);

        // 3. Wait/Download
        if (useTimingInterval) {
            const targetTime = Date.now() + (delaySecs * 1000);
            while (Date.now() < targetTime && !isCancelled) {
                if (isPaused) {
                    await waitForResume();
                }
                await sleep(1000);
            }
        } else {
            // Original workflow: wait for completion
            const newMedia = await waitForGeneration(type);

            // Download
            if (settings?.download?.autoDownload !== false) {
                logToSidebar('Downloading generated media...', 'info');
                await handleDownload(type, newMedia);
            }
        }

        // --- GOOGLE DRIVE UPLOADER ---
        if (settings?.uploadToDrive) {
            try {
                // Query image element based on Firefly DOM tree (including shadow roots)
                const imgElement = deepQuerySelector('img[data-testid="firefly-thumbnail-image"], img.thumbnail-image, firefly-thumbnail img, firefly-image-editor-base-image img');
                if (imgElement && imgElement.src) {
                    await uploadBlobToGoogleDrive(imgElement.src, settings);
                } else {
                    logToSidebar('⚠️ Could not find generated Firefly thumbnail image to upload to Drive', 'warning');
                }
            } catch (driveErr) {
                console.error('❌ Google Drive upload error:', driveErr);
                logToSidebar(`❌ Drive Upload Error: ${driveErr.message}`, 'error');
            }
        }

        logToSidebar(`Completed: "${prompt.substring(0, 45)}${prompt.length > 45 ? '...' : ''}"`, 'success');
    }

    // ============================================
    // REFERENCE IMAGES AUTOMATION UPLOADER
    // ============================================
    function dataUrlToFile(dataUrl, filename) {
        const arr = dataUrl.split(',');
        const mime = arr[0].match(/:(.*?);/)[1];
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
            u8arr[n] = bstr.charCodeAt(n);
        }
        return new File([u8arr], filename, { type: mime });
    }

    async function uploadReferenceImagesToFirefly(referenceImages) {
        if (!referenceImages || !referenceImages.length) return;

        console.log(`🖼️ Uploading ${referenceImages.length} reference image(s) to Firefly...`);
        logToSidebar(`Uploading ${referenceImages.length} reference image(s)...`, 'info');

        for (let i = 0; i < referenceImages.length; i++) {
            try {
                const fileObj = dataUrlToFile(referenceImages[i], `ref_image_${i + 1}.png`);

                // Find ALL file inputs across Shadow DOMs
                let allFileInputs = findAllElementsDeep('input#file-input, input[type="file"][accept*="image"]');

                // Filter for reference image upload inputs specifically
                let refInputs = allFileInputs.filter(input => {
                    const parentTag = (input.parentElement?.tagName || '').toLowerCase();
                    const hostTag = (input.getRootNode()?.host?.tagName || '').toLowerCase();
                    return hostTag.includes('upload') || hostTag.includes('reference') || parentTag.includes('upload');
                });

                if (refInputs.length === 0) {
                    refInputs = allFileInputs; // Fallback
                }

                // Target the specific box slot for image i (or the last available slot)
                const targetInput = refInputs[i] || refInputs[refInputs.length - 1];

                if (targetInput) {
                    const dt = new DataTransfer();
                    dt.items.add(fileObj);
                    targetInput.files = dt.files;
                    targetInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
                    targetInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                    console.log(`✅ Uploaded reference image #${i + 1} to slot #${Math.min(i + 1, refInputs.length)}`);

                    // Wait for Firefly to process the image and render the next slot
                    await sleep(1000);
                } else {
                    console.warn(`⚠️ Reference image file input element not found for image #${i + 1}`);
                }
            } catch (err) {
                console.error(`❌ Error uploading reference image #${i + 1}:`, err);
            }
        }
    }

    // ============================================
    // GOOGLE DRIVE API UPLOADER
    // ============================================
    function generateRandom10Digit() {
        return Math.floor(1000000000 + Math.random() * 9000000000).toString();
    }

    async function blobUrlToBase64(blobUrl) {
        const response = await fetch(blobUrl);
        const blob = await response.blob();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    async function uploadBlobToGoogleDrive(blobUrl, settings) {
        const accessToken = settings.gdriveAccessToken;
        const folderId = settings.gdriveFolderId;

        if (!accessToken) {
            throw new Error('Google Drive access token is missing in settings');
        }
        if (!folderId) {
            throw new Error('Google Drive folder ID is missing in settings');
        }

        // Generate random 10-digit number filename (e.g. 8247109251.png)
        const random10Digit = generateRandom10Digit();
        const filename = `${random10Digit}.png`;

        logToSidebar(`Uploading ${filename} to Google Drive...`, 'info');

        const dataUrl = await blobUrlToBase64(blobUrl);
        const mimeMatch = dataUrl.match(/^data:(image\/\w+);base64,/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
        const rawBase64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');

        const boundary = '-------firefly_drive_upload_boundary';
        const metadata = JSON.stringify({
            name: filename,
            mimeType: mimeType,
            parents: [folderId]
        });

        const body =
            `--${boundary}\r\n` +
            `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
            `${metadata}\r\n` +
            `--${boundary}\r\n` +
            `Content-Type: ${mimeType}\r\n` +
            `Content-Transfer-Encoding: base64\r\n\r\n` +
            `${rawBase64}\r\n` +
            `--${boundary}--`;

        const response = await fetch(
            'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': `multipart/related; boundary=${boundary}`
                },
                body: body
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Drive API returned status ${response.status}: ${errorText}`);
        }

        const data = await response.json();
        logToSidebar(`☁️ Sent ${filename} to Google Drive!`, 'success');
        return { id: data.id, filename: filename };
    }

    async function refreshGoogleTokenSilentlyIfNeeded(settings) {
        const clientId = settings?.gdriveClientId;
        let accessToken = settings?.gdriveAccessToken;

        if (!clientId || !accessToken) return accessToken;

        try {
            const data = await chrome.storage.local.get(['gdriveTokenExpiresAt']);
            const expiresAt = data.gdriveTokenExpiresAt || 0;

            // If token is within 10 minutes of expiry or expired, attempt silent background refresh
            if (Date.now() > expiresAt - (10 * 60 * 1000)) {
                console.log('🔄 Google Drive token near expiry, refreshing silently in background...');
                const redirectUri = chrome.identity ? chrome.identity.getRedirectURL() : window.location.href;
                const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
                    `client_id=${encodeURIComponent(clientId)}&` +
                    `response_type=token&` +
                    `redirect_uri=${encodeURIComponent(redirectUri)}&` +
                    `scope=${encodeURIComponent('https://www.googleapis.com/auth/drive.file')}&` +
                    `prompt=none`;

                const newToken = await new Promise((resolve) => {
                    if (chrome.identity && chrome.identity.launchWebAuthFlow) {
                        chrome.identity.launchWebAuthFlow(
                            { url: authUrl, interactive: false },
                            (redirectUrl) => {
                                if (!chrome.runtime.lastError && redirectUrl) {
                                    const matches = redirectUrl.match(/access_token=([^&]+)/);
                                    if (matches && matches[1]) {
                                        resolve(matches[1]);
                                        return;
                                    }
                                }
                                resolve(null);
                            }
                        );
                    } else {
                        resolve(null);
                    }
                });

                if (newToken) {
                    console.log('✅ Silent background Google Drive token refresh successful!');
                    const newExpiresAt = Date.now() + (3600 * 1000) - (10 * 60 * 1000);
                    await chrome.storage.local.set({
                        gdriveTokenExpiresAt: newExpiresAt,
                        settings: { ...settings, gdriveAccessToken: newToken }
                    });
                    return newToken;
                }
            }
        } catch (err) {
            console.warn('Silent token refresh error:', err);
        }

        return accessToken;
    }

    function getCurrentlySelectedImageSrc() {
        // Strategy 1: Target the main central image editor component specifically
        const mainEditor = deepQuerySelector('firefly-image-editor-editor, firefly-image-editor-base-image');
        if (mainEditor) {
            const mainImg = deepQuerySelector('img[data-testid="firefly-thumbnail-image"], img.thumbnail-image, img', mainEditor);
            if (mainImg && mainImg.src) {
                console.log('🎯 Captured active central editor image:', mainImg.src);
                return mainImg.src;
            }
            const mainCanvas = deepQuerySelector('canvas', mainEditor);
            if (mainCanvas) {
                console.log('🎯 Captured active central editor canvas');
                return mainCanvas.toDataURL('image/png');
            }
        }

        // Strategy 2: Active / selected thumbnail in filmstrip
        const activeThumb = deepQuerySelector('[aria-selected="true"] img, .selected img, [data-selected="true"] img, [aria-checked="true"] img');
        if (activeThumb && activeThumb.src) {
            console.log('🎯 Captured active selected thumbnail:', activeThumb.src);
            return activeThumb.src;
        }

        // Strategy 3: Fallback query
        const imgElement = deepQuerySelector('img[data-testid="firefly-thumbnail-image"], img.thumbnail-image, firefly-thumbnail img');
        if (imgElement && imgElement.src) {
            return imgElement.src;
        }

        return null;
    }

    async function handlePublishToDrive(settings) {
        let activeToken = settings?.gdriveAccessToken;
        const clientId = settings?.gdriveClientId;
        const folderId = settings?.gdriveFolderId;

        if (!folderId) {
            throw new Error('Please enter your Google Drive Folder ID in settings first.');
        }

        // If access token is missing or expired, attempt silent refresh or prompt
        if (!activeToken) {
            if (clientId) {
                activeToken = await refreshGoogleTokenSilentlyIfNeeded(settings);
            }
            if (!activeToken) {
                const manualToken = prompt('Google Drive Access Token is required. Please paste your Google OAuth Access Token:');
                if (manualToken && manualToken.trim()) {
                    activeToken = manualToken.trim();
                    settings.gdriveAccessToken = activeToken;
                    await chrome.storage.local.set({ settings: { ...settings, gdriveAccessToken: activeToken } });
                } else {
                    throw new Error('Google Drive access token is required to publish.');
                }
            }
        }

        const imgSrc = getCurrentlySelectedImageSrc();
        if (!imgSrc) {
            throw new Error('No active generated Firefly image found on screen.');
        }

        const activeSettings = { ...settings, gdriveAccessToken: activeToken };
        const result = await uploadBlobToGoogleDrive(imgSrc, activeSettings);
        return result;
    }

    function injectPublishOverlayButton() {
        if (document.getElementById('firefly-page-publish-btn')) return;

        const btn = document.createElement('button');
        btn.id = 'firefly-page-publish-btn';
        btn.innerHTML = '🚀 Publish';
        btn.style.cssText = `
            position: fixed;
            top: 14px;
            left: 200px;
            z-index: 999999;
            background: #0a0a0c;
            border: 1.5px solid #f6cd46;
            color: #f6cd46;
            padding: 8px 16px;
            border-radius: 8px;
            font-weight: 900;
            font-size: 12px;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            cursor: pointer;
            box-shadow: 0 4px 16px rgba(246, 205, 70, 0.35);
            transition: transform 0.15s ease, background 0.2s ease, box-shadow 0.2s ease;
            display: flex;
            align-items: center;
            gap: 6px;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        `;

        btn.onmouseover = () => {
            btn.style.transform = 'scale(1.04)';
            btn.style.background = 'rgba(246, 205, 70, 0.15)';
        };
        btn.onmouseout = () => {
            btn.style.transform = 'scale(1.0)';
            btn.style.background = '#0a0a0c';
        };

        btn.onclick = async () => {
            btn.disabled = true;
            btn.innerHTML = '⏳ Publishing...';
            try {
                // Fetch settings directly from storage or active batch
                const storageData = await chrome.storage.local.get(['settings']);
                let settings = storageData?.settings || currentBatch?.settings || {};

                if (!settings.gdriveAccessToken) {
                    const bgRes = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
                    if (bgRes?.data) {
                        settings = { ...bgRes.data, ...settings };
                    }
                }

                const res = await handlePublishToDrive(settings);
                btn.style.background = '#10B981';
                btn.style.borderColor = '#10B981';
                btn.style.color = '#ffffff';
                btn.innerHTML = `✅ Published (${res.filename})`;
                setTimeout(() => {
                    btn.disabled = false;
                    btn.style.background = '#0a0a0c';
                    btn.style.borderColor = '#f6cd46';
                    btn.style.color = '#f6cd46';
                    btn.innerHTML = '🚀 Publish';
                }, 3500);
            } catch (err) {
                console.error('Publish error:', err);
                alert(`Publish Error: ${err.message}`);
                btn.disabled = false;
                btn.style.background = '#EF4444';
                btn.style.borderColor = '#EF4444';
                btn.style.color = '#ffffff';
                btn.innerHTML = '❌ Failed to Publish';
                setTimeout(() => {
                    btn.style.background = '#0a0a0c';
                    btn.style.borderColor = '#f6cd46';
                    btn.style.color = '#f6cd46';
                    btn.innerHTML = '🚀 Publish';
                }, 3500);
            }
        };

        if (document.body) {
            document.body.appendChild(btn);
        }
    }

    setInterval(injectPublishOverlayButton, 2000);

    // ============================================
    // INPUT BOX / TEXTAREA DETECTION
    // ============================================
    async function findInputBox(useTimingInterval = false) {
        console.log('🔍 Searching for prompt input box...');

        return await waitForElement(() => {
            if (useTimingInterval) {
                // Look for the specific prompt input from the Userscript first
                const target = deepQuerySelector('input[data-testid="prompt-collapsed-input"], .prompt-collapsed-input, textarea[placeholder*="Describe"]');
                if (target) {
                    console.log('   ✅ Found via Userscript selector');
                    return target;
                }
            }

            const allTextareas = findAllElementsDeep('textarea');
            console.log(`   Found ${allTextareas.length} textarea(s)`);

            // Strategy 1: Look for placeholder containing "describe"
            let target = allTextareas.find(el => {
                const placeholder = el.getAttribute('placeholder') || '';
                return placeholder.toLowerCase().includes('describe');
            });

            if (target) {
                console.log('   ✅ Found via placeholder "describe"');
                return target;
            }

            // Strategy 2: Look for aria-label containing "prompt"
            target = allTextareas.find(el => {
                const label = el.getAttribute('aria-label') || '';
                return label.toLowerCase().includes('prompt');
            });

            if (target) {
                console.log('   ✅ Found via aria-label "prompt"');
                return target;
            }

            // Strategy 3: Look for name attribute
            target = allTextareas.find(el => {
                const name = el.getAttribute('name') || '';
                return name.toLowerCase().includes('prompt') || name.toLowerCase().includes('input');
            });

            if (target) {
                console.log('   ✅ Found via name attribute');
                return target;
            }

            // Strategy 4: Look for the first visible, large textarea
            target = allTextareas.find(el => {
                const rect = el.getBoundingClientRect();
                const isVisible = rect.width > 100 && rect.height > 50;
                const isNotHidden = window.getComputedStyle(el).display !== 'none';
                return isVisible && isNotHidden;
            });

            if (target) {
                console.log('   ✅ Found via size/visibility heuristic');
                return target;
            }

            // Strategy 5: Just take the first one if exists
            if (allTextareas.length > 0) {
                console.warn('   ⚠️ Using first available textarea as fallback');
                return allTextareas[0];
            }

            console.log('   ❌ No suitable prompt input found');
            return null;
        }, 15000); // Increased timeout to 15s
    }

    async function fillPrompt(inputElement, prompt) {
        console.log('📝 Filling prompt...');

        // REMOVE OUTER WRAPPING QUOTES (from CSV or AI-generated prompts)
        let cleanedPrompt = prompt.trim();
        if ((cleanedPrompt.startsWith('"') && cleanedPrompt.endsWith('"')) ||
            (cleanedPrompt.startsWith("'") && cleanedPrompt.endsWith("'"))) {
            cleanedPrompt = cleanedPrompt.slice(1, -1).trim();
            console.log('   🔹 Removed outer quotes from prompt');
        }

        inputElement.focus();
        await sleep(200);

        // Adobe uses React; setting value directly sometimes gets ignored.
        // We use the Native Property Setters to force the state update.
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        const nativeTextareaValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;

        if (inputElement.tagName === 'INPUT' && nativeInputValueSetter) {
            nativeInputValueSetter.call(inputElement, cleanedPrompt);
        } else if (inputElement.tagName === 'TEXTAREA' && nativeTextareaValueSetter) {
            nativeTextareaValueSetter.call(inputElement, cleanedPrompt);
        } else {
            inputElement.value = cleanedPrompt;
        }

        // Trigger events
        inputElement.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        inputElement.dispatchEvent(new Event('change', { bubbles: true, composed: true }));

        await sleep(500);
        console.log('   ✅ Prompt filled');
    }

    // ============================================
    // GENERATION TRIGGER
    // ============================================
    async function triggerGeneration(inputBox, useTimingInterval = false) {
        console.log('⚡ Triggering generation...');

        if (useTimingInterval) {
            // Look for the specific generate button inside the new HTML, or fallback to the old sp-button
            const genBtn = deepQuerySelector('firefly-image-editor-instruct-generate-button, sp-button[data-testid*="generate"], sp-button[data-testid="annotate-generate-button"]');

            if (genBtn) {
                // If it is inside the instruct tag, we might have to pierce one level down
                let activeBtn = genBtn;
                if (genBtn.tagName.toLowerCase() === 'firefly-image-editor-instruct-generate-button' && genBtn.shadowRoot) {
                    let internalBtn = genBtn.shadowRoot.querySelector('sp-button, button');
                    if (internalBtn) activeBtn = internalBtn;
                }

                const isDisabled = activeBtn.hasAttribute('disabled') || activeBtn.getAttribute('aria-disabled') === 'true';
                if (!isDisabled) {
                    console.log('   → Clicking generate button...');
                    await simulateClickAsync(activeBtn);
                    console.log('   ✅ Generate button clicked');
                    await sleep(1000);
                    return;
                } else {
                    console.warn('   ⚠️ Generate button is locked/disabled');
                }
            } else {
                console.warn('   ⚠️ Generate button not found, falling back to Enter key');
            }
        }

        // Method 1: Enter key (most reliable fallback)
        inputBox.focus();
        await sleep(300);

        const enterEvent = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
            composed: true
        });
        inputBox.dispatchEvent(enterEvent);

        await sleep(500);
        console.log('   ✅ Enter key sent');
        await sleep(1000);
    }

    function findGenerateButton() {
        const allButtons = findAllElementsDeep('sp-button, button');
        return allButtons.find(btn =>
            btn.id === 'generate-button' ||
            btn.getAttribute('data-testid')?.includes('generate') ||
            btn.textContent?.toLowerCase().includes('generate')
        );
    }

    async function clickButton(button) {
        button.click();

        // Click shadow DOM button if exists
        if (button.shadowRoot) {
            const shadowBtn = button.shadowRoot.querySelector('button');
            if (shadowBtn) {
                shadowBtn.click();
            }
        }
    }

    // ============================================
    // WAIT FOR GENERATION COMPLETION
    // ============================================
    async function waitForGeneration(type) {
        console.log('⏳ Waiting for generation to complete...');

        // Capture existing media
        const existingMedia = captureExistingMedia(type);
        console.log(`   Ignoring ${existingMedia.size} existing items`);

        await sleep(1000);

        // Poll for new media
        const timeout = type === 'video' ? CONFIG.VIDEO_GEN_TIMEOUT : CONFIG.IMAGE_GEN_TIMEOUT;
        const newMedia = await pollForNewMedia(type, existingMedia, timeout);

        if (newMedia.length === 0) {
            throw new Error(`Generation timeout - no new ${type} found`);
        }

        console.log(`   ✅ Found ${newMedia.length} new item(s)`);
        return newMedia;
    }

    function captureExistingMedia(type) {
        const elements = type === 'video' ?
            findAllElementsDeep('video') :
            findAllElementsDeep('img');

        return new Set(elements.map(el => el.src).filter(src => src));
    }

    async function pollForNewMedia(type, excludedSrcs, maxWaitTime) {
        const startTime = Date.now();
        const elementTag = type === 'video' ? 'video' : 'img';

        while (Date.now() - startTime < maxWaitTime) {
            const allElements = findAllElementsDeep(elementTag);

            const newElements = allElements.filter(el => {
                if (!el.src) return false;
                if (excludedSrcs.has(el.src)) return false;

                // Firefly-specific check
                const isFirefly = el.src.includes('firefly') ||
                    el.src.includes('adobe') ||
                    el.src.startsWith('blob:');

                if (type === 'video') {
                    return isFirefly;
                } else {
                    return isFirefly && el.naturalWidth > 300 && el.naturalHeight > 300;
                }
            });

            if (newElements.length > 0) {
                // Wait a bit more for batch completion
                if (newElements.length < 4 && (Date.now() - startTime < 30000)) {
                    console.log(`   Found ${newElements.length}, waiting for more...`);
                    await sleep(2000);
                    continue;
                }
                return newElements;
            }

            await sleep(2000);
        }

        return [];
    }

    // ============================================
    // DOWNLOAD HANDLING
    // ============================================
    async function handleDownload(type, newMedia) {
        console.log(`📥 Initiating download for ${type}...`);

        await sleep(1000);

        if (type === 'video') {
            await downloadVideos(newMedia.length);
        } else {
            await downloadImagesVectors();
        }
    }

    async function downloadVideos(count) {
        console.log(`   Looking for ${count} video download button(s)...`);

        // Wait a bit for UI to stabilize
        await sleep(2000);

        const allButtons = findAllElementsDeep('sp-action-button[data-testid="firefly-media-timeline-download-button"]');
        const unclickedButtons = allButtons.filter(btn => !btn.hasAttribute('data-fa-clicked'));

        console.log(`   Found ${unclickedButtons.length} unclicked button(s)`);

        for (let i = 0; i < unclickedButtons.length; i++) {
            const btn = unclickedButtons[i];
            btn.setAttribute('data-fa-clicked', 'true');

            console.log(`   Clicking button ${i + 1}/${unclickedButtons.length}`);

            // Simplified click: hover + shadow DOM or simple click
            simulateHover(btn);
            await sleep(300);

            // Try shadow DOM first (most reliable for Firefly)
            if (btn.shadowRoot) {
                const shadowBtn = btn.shadowRoot.querySelector('button');
                if (shadowBtn) {
                    console.log('   → Shadow DOM click');
                    shadowBtn.click();
                } else {
                    console.log('   → Simple click (no shadow button)');
                    btn.click();
                }
            } else {
                console.log('   → Simple click (no shadowRoot)');
                btn.click();
            }

            // Dismiss any active credentials or confirmation overlays
            for (let j = 0; j < 3; j++) {
                await sleep(1000);
                const dismissed = await handleModalsAndPopups();
                if (dismissed) break;
            }

            await sleep(1000);
        }

        console.log('   ✅ Video downloads initiated');
    }

    function simulateHover(element) {
        const event = new MouseEvent('mouseover', {
            bubbles: true,
            cancelable: true,
            view: window
        });
        element.dispatchEvent(event);
    }

    async function handleModalsAndPopups() {
        console.log('🔍 Checking for Adobe download confirmation modals...');

        // Common text identifiers for Adobe Firefly download confirmation buttons
        const targetTexts = ['continue', 'download', 'agree', 'accept', 'confirm', 'apply'];

        // Search for buttons inside the document (including shadow DOMs)
        const allButtons = findAllElementsDeep('sp-button, button, a, [role="button"]');

        for (const btn of allButtons) {
            const btnText = (btn.textContent || btn.innerText || '').trim().toLowerCase();

            // Avoid clicking the main generation or reset buttons
            if (btnText === 'generate' || btnText === 'cancel' || btnText === 'clear') {
                continue;
            }

            // Check if this button text matches our confirmation targets
            const matchesText = targetTexts.some(t => btnText === t || btnText.includes(t));

            if (matchesText) {
                console.log(`🎯 Found modal confirmation button: "${btn.textContent.trim()}"`, btn);

                // Simulate hover & click
                simulateHover(btn);
                await sleep(200);

                if (btn.shadowRoot) {
                    const shadowBtn = btn.shadowRoot.querySelector('button');
                    if (shadowBtn) {
                        shadowBtn.click();
                    } else {
                        btn.click();
                    }
                } else {
                    btn.click();
                }

                console.log('✅ Clicked modal confirmation button');
                return true; // Clicked and handled
            }
        }

        return false;
    }

    async function downloadImagesVectors() {
        console.log('   Looking for Download All button...');

        const allButtons = findAllElementsDeep('sp-action-button[data-testid="batch-action-downloadAll"]');
        const unclickedButtons = allButtons.filter(btn => !btn.hasAttribute('data-fa-clicked'));

        console.log(`   Found ${unclickedButtons.length} unclicked button(s)`);

        if (unclickedButtons.length > 0) {
            // Click the LAST (newest) button
            const downloadBtn = unclickedButtons[unclickedButtons.length - 1];
            downloadBtn.setAttribute('data-fa-clicked', 'true');

            console.log('   Clicking Download All button');
            downloadBtn.click();

            // Run modal dismisser in a loop to catch any credentials/confirmation modals
            for (let i = 0; i < 5; i++) {
                await sleep(1000);
                const dismissed = await handleModalsAndPopups();
                if (dismissed) {
                    // Give it another second and check again in case a secondary popup appears
                    await sleep(1000);
                    await handleModalsAndPopups();
                    break;
                }
            }

            console.log('   ✅ Download All clicked and modals handled');
        } else {
            console.warn('   ⚠️ No Download All button found');
        }
    }

    // ============================================
    // HELPER FUNCTIONS
    // ============================================

    /**
     * Find all elements matching selector, piercing through Shadow DOM
     */
    function findAllElementsDeep(selector) {
        const results = [];

        function traverse(root) {
            // Search in current root
            try {
                results.push(...root.querySelectorAll(selector));
            } catch (e) {
                // Invalid selector, skip
            }

            // Traverse shadow roots
            const allElements = root.querySelectorAll('*');
            for (const el of allElements) {
                if (el.shadowRoot) {
                    traverse(el.shadowRoot);
                }
            }
        }

        traverse(document);
        return results;
    }

    /**
     * Deep query selector (Shadow DOM Piercer)
     */
    function deepQuerySelector(selector, root = document) {
        try {
            let found = root.querySelector(selector);
            if (found) return found;
        } catch (e) { }

        let elements = root.querySelectorAll('*');
        for (let el of elements) {
            if (el.shadowRoot) {
                let found = deepQuerySelector(selector, el.shadowRoot);
                if (found) return found;
            }
        }
        return null;
    }

    /**
     * Drill through Adobe's nested Web Components
     */
    function resolveAdobeTarget(element) {
        if (!element) return null;
        let target = element;

        if (target.tagName && target.tagName.toLowerCase() === 'firefly-image-editor-header-download-button') {
            if (target.shadowRoot) {
                let spBtn = target.shadowRoot.querySelector('sp-action-button');
                if (spBtn) target = spBtn;
            }
        }

        if (target.shadowRoot) {
            let innerBtn = target.shadowRoot.querySelector('button, [role="button"], .button');
            if (innerBtn) return innerBtn;
        }

        return target;
    }

    /**
     * Ultimate Hardware-Level Click Emulation
     */
    async function simulateClickAsync(element) {
        if (!element) return;

        try {
            element.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'center' });
        } catch (e) { }

        await sleep(300);

        const rect = element.getBoundingClientRect();
        const cx = Math.floor(rect.left + (rect.width / 2));
        const cy = Math.floor(rect.top + (rect.height / 2));

        let target = resolveAdobeTarget(element);

        if (typeof target.focus === 'function') {
            target.focus();
        }

        const eventOptions = {
            bubbles: true, cancelable: true, composed: true,
            view: window, buttons: 1, pointerId: 1, isPrimary: true,
            clientX: cx, clientY: cy, screenX: cx, screenY: cy
        };

        target.dispatchEvent(new PointerEvent('pointerover', eventOptions));
        target.dispatchEvent(new PointerEvent('pointerenter', eventOptions));
        target.dispatchEvent(new PointerEvent('pointerdown', eventOptions));
        target.dispatchEvent(new MouseEvent('mousedown', eventOptions));
        target.dispatchEvent(new PointerEvent('pointerup', eventOptions));
        target.dispatchEvent(new MouseEvent('mouseup', eventOptions));
        target.click();
    }

    /**
     * Log messages directly to the sidebar log console
     */
    function logToSidebar(message, status = 'info') {
        console.log(`[Sidebar Log] ${message}`);
        chrome.runtime.sendMessage({
            type: 'STATUS_UPDATE',
            data: { message, status }
        });
    }

    /**
     * Wait for element with timeout
     */
    async function waitForElement(finder, timeout = CONFIG.TIMEOUT) {
        const startTime = Date.now();

        while (Date.now() - startTime < timeout) {
            const element = finder();
            if (element) return element;
            await sleep(500);
        }

        throw new Error('Element not found within timeout');
    }

    /**
     * Sleep utility
     */
    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Notify progress to background/sidebar
     */
    function notifyProgress(current, total, status, error = null) {
        chrome.runtime.sendMessage({
            type: 'PROGRESS_UPDATE',
            data: { current, total, status, error }
        });
    }

    console.log('✅ Firefly Auto Content Script Ready');

} // End of initialization guard
