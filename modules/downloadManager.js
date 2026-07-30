// Download Manager Module
// Handles asset downloads with retry logic and folder organization

export class DownloadManager {
    constructor() {
        this.queue = [];
        this.activeDownloads = 0;
        this.maxConcurrent = 3;
        this.retryAttempts = 3;
        this.downloadHistory = [];
    }

    /**
     * Download asset
     * @param {Object} options - Download options
     */
    async download(options) {
        const { url, prompt, type, settings } = options;

        // Generate filename
        const filename = this.generateFilename(prompt, type, settings);

        // Generate folder path
        const folderPath = this.generateFolderPath(type, settings);

        // Full path
        const fullPath = folderPath ? `${folderPath}/${filename}` : filename;

        // Add to queue
        this.queue.push({
            url,
            filename: fullPath,
            prompt,
            type,
            attempts: 0
        });

        // Process queue
        await this.processQueue();
    }

    /**
     * Process download queue
     */
    async processQueue() {
        while (this.queue.length > 0 && this.activeDownloads < this.maxConcurrent) {
            const item = this.queue.shift();
            this.activeDownloads++;

            try {
                await this.downloadFile(item);
            } catch (error) {
                console.error('Download error:', error);

                // Retry if attempts remain
                if (item.attempts < this.retryAttempts) {
                    item.attempts++;
                    this.queue.push(item);
                    console.log(`Retrying download (${item.attempts}/${this.retryAttempts})`);
                } else {
                    console.error('Download failed after max retries:', item.filename);
                }
            } finally {
                this.activeDownloads--;

                // Continue processing
                if (this.queue.length > 0) {
                    this.processQueue();
                }
            }
        }
    }

    /**
     * Download single file
     * @param {Object} item - Download item
     */
    async downloadFile(item) {
        console.log('Downloading:', item.filename);

        return new Promise((resolve, reject) => {
            chrome.downloads.download({
                url: item.url,
                filename: item.filename,
                conflictAction: 'uniquify', // Auto-rename if exists
                saveAs: false // Auto-save without prompt
            }, (downloadId) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else {
                    console.log('Download started:', downloadId);

                    // Track download
                    this.downloadHistory.push({
                        id: downloadId,
                        filename: item.filename,
                        prompt: item.prompt,
                        type: item.type,
                        timestamp: Date.now()
                    });

                    resolve(downloadId);
                }
            });
        });
    }

    /**
     * Generate filename from prompt
     * @param {string} prompt
     * @param {string} type
     * @param {Object} settings
     * @returns {string}
     */
    generateFilename(prompt, type, settings) {
        // Sanitize prompt for filename
        const promptSlug = this.sanitizeFilename(prompt);

        // Timestamp
        const timestamp = Date.now();

        // Seed (if available in settings)
        const seed = settings?.seed || '';

        // Extension based on type
        const ext = this.getExtension(type, settings);

        // Format: type_prompt_timestamp_seed.ext
        let filename = `${type}_${promptSlug}_${timestamp}`;
        if (seed) {
            filename += `_${seed}`;
        }
        filename += `.${ext}`;

        return filename;
    }

    /**
     * Sanitize filename
     * @param {string} str
     * @returns {string}
     */
    sanitizeFilename(str) {
        return str
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '-') // Replace non-alphanumeric with dash
            .replace(/-+/g, '-') // Remove consecutive dashes
            .substring(0, 50) // Limit length
            .replace(/^-|-$/g, ''); // Remove leading/trailing dashes
    }

    /**
     * Get file extension based on type
     * @param {string} type
     * @param {Object} settings
     * @returns {string}
     */
    getExtension(type, settings) {
        switch (type.toLowerCase()) {
            case 'image':
                return 'png';
            case 'vector':
                return settings?.format?.toLowerCase() || 'svg';
            case 'video':
                return 'mp4';
            case 'audio':
                return settings?.format?.toLowerCase() || 'mp3';
            default:
                return 'bin';
        }
    }

    /**
     * Generate folder path
     * @param {string} type
     * @param {Object} settings
     * @returns {string}
     */
    generateFolderPath(type, settings) {
        const baseFolder = settings?.download?.baseFolder || 'FireflyAuto';
        const createDateFolders = settings?.download?.createDateFolders !== false;

        // Capitalize type
        const typeFolder = type.charAt(0).toUpperCase() + type.slice(1) + 's';

        let path = `${baseFolder}/${typeFolder}`;

        // Add date folder if enabled
        if (createDateFolders) {
            const date = new Date();
            const dateStr = date.toISOString().split('T')[0]; // YYYY-MM-DD
            path += `/${dateStr}`;
        }

        return path;
    }

    /**
     * Get download history
     * @param {number} limit
     * @returns {Array}
     */
    getHistory(limit = 100) {
        return this.downloadHistory.slice(-limit);
    }

    /**
     * Clear download history
     */
    clearHistory() {
        this.downloadHistory = [];
    }
}
