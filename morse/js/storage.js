// Storage Controller for Progress Tracking
class MorseStorage {
    constructor() {
        this.key = 'morseCodeApp';
        this.defaultData = {
            stats: {
                totalAttempts: 0,
                correctAttempts: 0,
                streak: 0,
                bestStreak: 0,
                sessionsCompleted: 0
            },
            progress: {
                lettersLearned: [],
                letterAccuracy: {},
                completedLessons: [],
                introCollapsed: false,
                averageWPM: 15
            },
            settings: {
                wpm: 15,
                farnsworthWpm: 0,
                frequency: 800,
                volume: 0.5,
                theme: 'system',
                style: 'slate'
            }
        };
        this.validStyles = ['slate', 'zinc', 'stone', 'sage'];
        this.validThemes = ['system', 'dark', 'light'];
    }

    // Get all data
    getData() {
        const defaults = this.getDefaultData();
        try {
            const data = localStorage.getItem(this.key);
            if (!data) return defaults;
            
            const parsed = JSON.parse(data) || {};
            const rawStats = parsed.stats || {};
            const rawProgress = parsed.progress || {};
            const rawSettings = parsed.settings || {};

            return {
                stats: {
                    totalAttempts: Number.isFinite(rawStats.totalAttempts) ? rawStats.totalAttempts : defaults.stats.totalAttempts,
                    correctAttempts: Number.isFinite(rawStats.correctAttempts) ? rawStats.correctAttempts : defaults.stats.correctAttempts,
                    streak: Number.isFinite(rawStats.streak) ? rawStats.streak : defaults.stats.streak,
                    bestStreak: Number.isFinite(rawStats.bestStreak) ? rawStats.bestStreak : defaults.stats.bestStreak,
                    sessionsCompleted: Number.isFinite(rawStats.sessionsCompleted) ? rawStats.sessionsCompleted : defaults.stats.sessionsCompleted
                },
                progress: {
                    lettersLearned: Array.isArray(rawProgress.lettersLearned) ? rawProgress.lettersLearned : [],
                    letterAccuracy: rawProgress.letterAccuracy && typeof rawProgress.letterAccuracy === 'object' ? rawProgress.letterAccuracy : {},
                    completedLessons: Array.isArray(rawProgress.completedLessons) ? rawProgress.completedLessons : [],
                    introCollapsed: typeof rawProgress.introCollapsed === 'boolean' ? rawProgress.introCollapsed : false,
                    averageWPM: Number.isFinite(rawProgress.averageWPM) ? rawProgress.averageWPM : defaults.progress.averageWPM
                },
                settings: {
                    ...defaults.settings,
                    ...rawSettings,
                    wpm: Number.isFinite(rawSettings.wpm) ? rawSettings.wpm : defaults.settings.wpm,
                    farnsworthWpm: Number.isFinite(rawSettings.farnsworthWpm) ? rawSettings.farnsworthWpm : defaults.settings.farnsworthWpm,
                    frequency: Number.isFinite(rawSettings.frequency) ? rawSettings.frequency : defaults.settings.frequency,
                    volume: Number.isFinite(rawSettings.volume) ? rawSettings.volume : defaults.settings.volume,
                    theme: this.validThemes.includes(rawSettings.theme) ? rawSettings.theme : defaults.settings.theme,
                    style: this.validStyles.includes(rawSettings.style) ? rawSettings.style : defaults.settings.style
                }
            };
        } catch (e) {
            console.warn('Storage access denied or unavailable');
            return defaults;
        }
    }

    // Save all data
    saveData(data) {
        try {
            localStorage.setItem(this.key, JSON.stringify(data));
        } catch (e) {
            console.warn('Storage save failed');
        }
    }

    // Get default data structure
    getDefaultData() {
        return JSON.parse(JSON.stringify(this.defaultData));
    }

    // Get stats
    getStats() {
        return this.getData().stats;
    }

    // Update stats
    updateStats(callback) {
        const data = this.getData();
        data.stats = callback(data.stats) || data.stats;
        this.saveData(data);
        return data.stats;
    }

    // Record attempt
    recordAttempt(correct) {
        return this.updateStats(stats => {
            stats.totalAttempts++;
            if (correct) {
                stats.correctAttempts++;
                stats.streak++;
                if (stats.streak > stats.bestStreak) {
                    stats.bestStreak = stats.streak;
                }
            } else {
                stats.streak = 0;
            }
            return stats;
        });
    }

    // Get accuracy percentage
    getAccuracy() {
        const stats = this.getStats();
        if (stats.totalAttempts === 0) return 0;
        return Math.round((stats.correctAttempts / stats.totalAttempts) * 100);
    }

    // Record letter practice
    recordLetterPractice(letter, correct) {
        const data = this.getData();
        
        if (!data.progress.letterAccuracy[letter]) {
            data.progress.letterAccuracy[letter] = { attempts: 0, correct: 0 };
        }
        
        data.progress.letterAccuracy[letter].attempts++;
        if (correct) {
            data.progress.letterAccuracy[letter].correct++;
        }
        
        // Mark as learned if >80% accuracy and at least 5 attempts
        const accuracy = data.progress.letterAccuracy[letter].correct / data.progress.letterAccuracy[letter].attempts;
        if (accuracy >= 0.8 && data.progress.letterAccuracy[letter].attempts >= 5) {
            if (!data.progress.lettersLearned.includes(letter)) {
                data.progress.lettersLearned.push(letter);
            }
        }
        
        this.saveData(data);
    }

    // Get letter accuracy
    getLetterAccuracy(letter) {
        const data = this.getData();
        const acc = data.progress.letterAccuracy[letter];
        if (!acc || acc.attempts === 0) return 0;
        return Math.round((acc.correct / acc.attempts) * 100);
    }

    // Get all learned letters
    getLearnedLetters() {
        return this.getData().progress.lettersLearned;
    }

    // Get full per-letter accuracy map
    getAllLetterAccuracy() {
        return this.getData().progress.letterAccuracy || {};
    }

    // Mark a lesson complete (and optionally mark its newly introduced chars as learned)
    markLessonCompleted(lessonId, newlyLearnedChars = []) {
        const data = this.getData();
        if (!data.progress.completedLessons.includes(lessonId)) {
            data.progress.completedLessons.push(lessonId);
        }
        for (const ch of newlyLearnedChars) {
            if (typeof ch === 'string' && ch.length === 1 && !data.progress.lettersLearned.includes(ch)) {
                data.progress.lettersLearned.push(ch);
            }
        }
        data.stats.sessionsCompleted++;
        this.saveData(data);
        return data.progress.completedLessons;
    }

    // Get completed lessons (with backward-compatible derivation from lettersLearned)
    getCompletedLessons() {
        const data = this.getData();
        if (typeof computeDerivedCompletedLessons === 'function') {
            return computeDerivedCompletedLessons(data.progress.completedLessons, data.progress.lettersLearned);
        }
        return data.progress.completedLessons;
    }

    getIntroCollapsed() {
        return Boolean(this.getData().progress.introCollapsed);
    }

    setIntroCollapsed(collapsed) {
        const data = this.getData();
        data.progress.introCollapsed = Boolean(collapsed);
        this.saveData(data);
    }

    // Check if a letter is learned
    isLetterLearned(letter) {
        return this.getLearnedLetters().includes(letter);
    }

    // Get weighted random character - learned chars have reduced frequency
    getWeightedRandomChar(chars) {
        const learnedLetters = this.getLearnedLetters();
        
        // Calculate weights: learned = 0.2, unlearned = 1.0
        const weights = chars.map(char => {
            return learnedLetters.includes(char) ? 0.2 : 1.0;
        });
        
        // Calculate total weight
        const totalWeight = weights.reduce((sum, w) => sum + w, 0);
        
        // Generate random value
        let random = Math.random() * totalWeight;
        
        // Select character based on weight
        for (let i = 0; i < chars.length; i++) {
            random -= weights[i];
            if (random <= 0) {
                return chars[i];
            }
        }
        
        // Fallback to last character
        return chars[chars.length - 1];
    }

    // Get multiple weighted random characters (for quiz)
    getWeightedRandomChars(chars, count) {
        const result = [];
        const available = [...chars];
        
        for (let i = 0; i < count && available.length > 0; i++) {
            const char = this.getWeightedRandomChar(available);
            result.push(char);
            // Remove selected char to avoid duplicates
            const index = available.indexOf(char);
            if (index > -1) {
                available.splice(index, 1);
            }
        }
        
        return result;
    }

    // Get settings
    getSettings() {
        return this.getData().settings;
    }

    // Update settings
    updateSettings(newSettings) {
        const data = this.getData();
        data.settings = { ...data.settings, ...newSettings };
        this.saveData(data);
        return data.settings;
    }

    // Set theme
    setTheme(theme) {
        const normalized = this.validThemes.includes(theme) ? theme : 'system';
        this.updateSettings({ theme: normalized });
    }

    // Get theme
    getTheme() {
        return this.getSettings().theme;
    }

    // Set visual style
    setStyle(style) {
        const normalized = this.validStyles.includes(style) ? style : 'instrument';
        this.updateSettings({ style: normalized });
    }

    // Get visual style
    getStyle() {
        return this.getSettings().style;
    }

    // Reset all data
    resetAll() {
        this.saveData(this.getDefaultData());
    }

    // Export data
    exportData() {
        return JSON.stringify(this.getData(), null, 2);
    }

    // Import data
    importData(jsonString) {
        try {
            const data = JSON.parse(jsonString);
            this.saveData(data);
            return true;
        } catch (e) {
            return false;
        }
    }
}

// Create global instance
const morseStorage = new MorseStorage();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MorseStorage, morseStorage };
}

