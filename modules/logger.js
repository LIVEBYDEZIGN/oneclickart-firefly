// Logger Module
// Handles logging with storage and export

export class Logger {
    constructor() {
        this.logs = [];
        this.dbName = 'FireflyAutoLogs';
        this.dbVersion = 1;
        this.db = null;
        this.initDB();
    }

    /**
     * Initialize IndexedDB
     */
    async initDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve(this.db);
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                // Create logs object store
                if (!db.objectStoreNames.contains('logs')) {
                    const objectStore = db.createObjectStore('logs', {
                        keyPath: 'id',
                        autoIncrement: true
                    });
                    objectStore.createIndex('timestamp', 'timestamp', { unique: false });
                    objectStore.createIndex('type', 'type', { unique: false });
                }
            };
        });
    }

    /**
     * Log message
     * @param {string} message
     * @param {string} status - success, error, warning, info
     * @param {string} type - image, vector, video, audio
     */
    async log(message, status = 'info', type = 'system') {
        const entry = {
            timestamp: new Date().toISOString(),
            type,
            status,
            message
        };

        // Add to memory
        this.logs.push(entry);

        // Save to IndexedDB
        try {
            await this.saveToDB(entry);
        } catch (error) {
            console.error('Failed to save log to DB:', error);
        }

        console.log(`[${type}] [${status}] ${message}`);
    }

    /**
     * Save log entry to IndexedDB
     * @param {Object} entry
     */
    async saveToDB(entry) {
        if (!this.db) {
            await this.initDB();
        }

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['logs'], 'readwrite');
            const objectStore = transaction.objectStore('logs');
            const request = objectStore.add(entry);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Get logs from IndexedDB
     * @param {number} limit
     * @returns {Promise<Array>}
     */
    async getLogs(limit = 100) {
        if (!this.db) {
            await this.initDB();
        }

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['logs'], 'readonly');
            const objectStore = transaction.objectStore('logs');
            const request = objectStore.getAll();

            request.onsuccess = () => {
                const logs = request.result.slice(-limit); // Get last N logs
                resolve(logs);
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Export logs to file
     */
    async exportLogs() {
        const logs = await this.getLogs(10000); // Export all

        // Format as text
        const content = logs.map(log => {
            const time = new Date(log.timestamp).toLocaleString();
            return `[${time}] [${log.type.toUpperCase()}] [${log.status.toUpperCase()}] ${log.message}`;
        }).join('\n');

        // Create blob and download
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);

        const timestamp = new Date().toISOString().split('T')[0];
        const filename = `firefly-auto-logs-${timestamp}.txt`;

        // Trigger download via chrome.downloads API
        chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: true
        }, (downloadId) => {
            if (chrome.runtime.lastError) {
                console.error('Export failed:', chrome.runtime.lastError);
            } else {
                console.log('Logs exported:', downloadId);
            }
            URL.revokeObjectURL(url);
        });
    }

    /**
     * Clear all logs
     */
    async clearLogs() {
        if (!this.db) {
            await this.initDB();
        }

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['logs'], 'readwrite');
            const objectStore = transaction.objectStore('logs');
            const request = objectStore.clear();

            request.onsuccess = () => {
                this.logs = [];
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Auto-cleanup old logs (older than 30 days)
     */
    async autoCleanup(daysToKeep = 30) {
        if (!this.db) {
            await this.initDB();
        }

        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
        const cutoffTimestamp = cutoffDate.toISOString();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['logs'], 'readwrite');
            const objectStore = transaction.objectStore('logs');
            const index = objectStore.index('timestamp');
            const range = IDBKeyRange.upperBound(cutoffTimestamp);
            const request = index.openCursor(range);

            let deleteCount = 0;

            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor) {
                    cursor.delete();
                    deleteCount++;
                    cursor.continue();
                } else {
                    console.log(`Cleaned up ${deleteCount} old log entries`);
                    resolve(deleteCount);
                }
            };

            request.onerror = () => reject(request.error);
        });
    }
}
