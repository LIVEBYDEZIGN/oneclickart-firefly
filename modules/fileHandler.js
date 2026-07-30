// File Handler Module
// Parses .txt and .csv files for prompts

export class FileHandler {
    /**
     * Parse file and extract prompts
     * @param {File} file - File object from input
     * @returns {Promise<string[]>} Array of prompts
     */
    static async parseFile(file) {
        const extension = file.name.split('.').pop().toLowerCase();

        switch (extension) {
            case 'txt':
                return await this.parseTxtFile(file);
            case 'csv':
                return await this.parseCsvFile(file);
            default:
                throw new Error(`Unsupported file format: ${extension}`);
        }
    }

    /**
     * Remove outer wrapping quotes from prompt
     * @param {string} prompt
     * @returns {string}
     */
    static removeOuterQuotes(prompt) {
        let cleaned = prompt.trim();
        // Remove outer quotes if entire prompt is wrapped
        if ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
            (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
            cleaned = cleaned.slice(1, -1).trim();
        }
        return cleaned;
    }

    /**
     * Parse .txt file (one prompt per line)
     * @param {File} file
     * @returns {Promise<string[]>}
     */
    static async parseTxtFile(file) {
        const text = await file.text();
        const prompts = text
            .split('\n')
            .map(line => this.removeOuterQuotes(line.trim()))
            .filter(line => line.length > 0);

        return prompts;
    }

    /**
     * Parse .csv file
     * @param {File} file
     * @returns {Promise<string[]>}
     */
    static async parseCsvFile(file) {
        const text = await file.text();
        const lines = text.split('\n').filter(line => line.trim());

        if (lines.length === 0) {
            throw new Error('CSV file is empty');
        }

        // Check if first line is header
        const hasHeader = this.detectCsvHeader(lines[0]);
        const startIndex = hasHeader ? 1 : 0;

        const prompts = [];

        for (let i = startIndex; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;

            // Simple CSV parsing (handles basic comma separation)
            const columns = this.parseCsvLine(line);

            // Use first column as prompt, remove outer quotes
            if (columns.length > 0 && columns[0].trim()) {
                const cleanPrompt = this.removeOuterQuotes(columns[0].trim());
                prompts.push(cleanPrompt);
            }
        }

        return prompts;
    }

    /**
     * Detect if first line is CSV header
     * @param {string} line
     * @returns {boolean}
     */
    static detectCsvHeader(line) {
        const lowerLine = line.toLowerCase();
        return lowerLine.includes('prompt') ||
            lowerLine.includes('description') ||
            lowerLine.includes('text');
    }

    /**
     * Parse CSV line (handles quoted commas)
     * @param {string} line
     * @returns {string[]}
     */
    static parseCsvLine(line) {
        const columns = [];
        let current = '';
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const char = line[i];

            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                columns.push(current);
                current = '';
            } else {
                current += char;
            }
        }

        // Add last column
        if (current || columns.length > 0) {
            columns.push(current);
        }

        return columns.map(col => col.replace(/^"|"$/g, '').trim());
    }

    /**
     * Validate prompts
     * @param {string[]} prompts
     * @param {number} maxLength - Max characters per prompt
     * @returns {Object} Validation result
     */
    static validatePrompts(prompts, maxLength = 1000) {
        const errors = [];
        const valid = [];

        prompts.forEach((prompt, index) => {
            if (prompt.length === 0) {
                errors.push({ index, error: 'Empty prompt' });
            } else if (prompt.length > maxLength) {
                errors.push({ index, error: `Exceeds ${maxLength} characters` });
            } else {
                valid.push(prompt);
            }
        });

        return {
            valid,
            errors,
            isValid: errors.length === 0
        };
    }

    /**
     * Export prompts to .txt file
     * @param {string[]} prompts
     * @param {string} filename
     */
    static exportToTxt(prompts, filename = 'prompts.txt') {
        const content = prompts.join('\n');
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();

        URL.revokeObjectURL(url);
    }

    /**
     * Export prompts to .csv file
     * @param {string[]} prompts
     * @param {string} filename
     */
    static exportToCsv(prompts, filename = 'prompts.csv') {
        const header = 'Prompt\n';
        const rows = prompts.map(p => `"${p.replace(/"/g, '""')}"`).join('\n');
        const content = header + rows;

        const blob = new Blob([content], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();

        URL.revokeObjectURL(url);
    }
}
