// Storage Manager Module
// Handles settings and state persistence

export class StorageManager {
    constructor() {
        this.defaults = {
            general: {
                autoStart: false,
                delayBetweenGenerations: 3000,
                maxConcurrent: 1,
                notifications: true
            },
            download: {
                basePath: 'FireflyAuto',
                createDateFolders: true,
                namingPattern: '{type}_{prompt}_{timestamp}_{seed}',
                autoOrganize: true,
                autoDownload: true
            },
            perType: {
                image: {
                    aspectRatio: '1:1',
                    style: 'auto',
                    contentType: 'auto'
                },
                vector: {
                    format: 'SVG',
                    complexity: 'medium'
                },
                video: {
                    duration: 5,
                    frameRate: 30,
                    motion: 'medium'
                },
                audio: {
                    format: 'MP3',
                    duration: 30,
                    audioType: 'soundtrack'
                }
            }
        };
    }

    /**
     * Initialize defaults
     */
    async initializeDefaults() {
        const existing = await this.getSettings();
        if (!existing || Object.keys(existing).length === 0) {
            await this.saveSettings(this.defaults);
            console.log('Default settings initialized');
        }
    }

    /**
     * Get settings
     * @returns {Promise<Object>}
     */
    async getSettings() {
        return new Promise((resolve) => {
            chrome.storage.local.get(['settings'], (result) => {
                resolve(result.settings || this.defaults);
            });
        });
    }

    /**
     * Save settings
     * @param {Object} settings
     */
    async saveSettings(settings) {
        return new Promise((resolve) => {
            chrome.storage.local.set({ settings }, () => {
                console.log('Settings saved');
                resolve();
            });
        });
    }

    /**
     * Get batch state
     * @returns {Promise<Object>}
     */
    async getBatchState() {
        return new Promise((resolve) => {
            chrome.storage.session.get(['batchState'], (result) => {
                resolve(result.batchState || null);
            });
        });
    }

    /**
     * Save batch state
     * @param {Object} state
     */
    async saveBatchState(state) {
        return new Promise((resolve) => {
            chrome.storage.session.set({ batchState: state }, () => {
                resolve();
            });
        });
    }

    /**
     * Clear batch state
     */
    async clearBatchState() {
        return new Promise((resolve) => {
            chrome.storage.session.remove(['batchState'], () => {
                resolve();
            });
        });
    }

    /**
     * Get statistics
     * @returns {Promise<Object>}
     */
    async getStatistics() {
        return new Promise((resolve) => {
            chrome.storage.local.get(['statistics'], (result) => {
                resolve(result.statistics || {
                    totalGenerated: 0,
                    totalSuccess: 0,
                    totalFailed: 0,
                    byType: {
                        image: { generated: 0, success: 0, failed: 0 },
                        vector: { generated: 0, success: 0, failed: 0 },
                        video: { generated: 0, success: 0, failed: 0 },
                        audio: { generated: 0, success: 0, failed: 0 }
                    }
                });
            });
        });
    }

    /**
     * Increment statistic
     * @param {string} type - image, vector, video, audio
     * @param {string} stat - generated, success, failed
     */
    async incrementStat(type, stat) {
        const statistics = await this.getStatistics();

        // Increment total
        if (stat === 'generated') {
            statistics.totalGenerated++;
        } else if (stat === 'success') {
            statistics.totalSuccess++;
        } else if (stat === 'failed') {
            statistics.totalFailed++;
        }

        // Increment by type
        if (statistics.byType[type]) {
            statistics.byType[type][stat]++;
        }

        // Save
        return new Promise((resolve) => {
            chrome.storage.local.set({ statistics }, () => {
                resolve();
            });
        });
    }

    /**
     * Reset statistics
     */
    async resetStatistics() {
        return new Promise((resolve) => {
            chrome.storage.local.remove(['statistics'], () => {
                console.log('Statistics reset');
                resolve();
            });
        });
    }

    /**
     * Export settings to JSON file
     */
    async exportSettings() {
        const settings = await this.getSettings();
        const json = JSON.stringify(settings, null, 2);

        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const timestamp = new Date().toISOString().split('T')[0];
        const filename = `firefly-auto-settings-${timestamp}.json`;

        chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: true
        }, () => {
            URL.revokeObjectURL(url);
        });
    }

    /**
     * Import settings from JSON
     * @param {File} file
     */
    async importSettings(file) {
        const text = await file.text();
        const settings = JSON.parse(text);

        // Merge with defaults to ensure all keys exist
        const merged = {
            ...this.defaults,
            ...settings
        };

        await this.saveSettings(merged);
        return merged;
    }
}
