(function () {
    'use strict';

    const MODULE_NAME = 'auto-retry';
    const DEFAULT_SETTINGS = {
        enabled: true,
        maxRetries: 3,
        retryDelay: 2, // in seconds
        errorKeywords: ['500', '503', 'service unavailable', 'server error'],
    };

    let retryCount = 0;
    let notificationTimeout = null;

    function getSettings() {
        const context = SillyTavern.getContext();
        if (!context.extensionSettings[MODULE_NAME]) {
            context.extensionSettings[MODULE_NAME] = { ...DEFAULT_SETTINGS };
        }
        // Ensure all default keys exist after updates
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
            if (!Object.hasOwn(context.extensionSettings[MODULE_NAME], key)) {
                context.extensionSettings[MODULE_NAME][key] = DEFAULT_SETTINGS[key];
            }
        }
        return context.extensionSettings[MODULE_NAME];
    }

    function showNotification(message, type, duration = 0) {
        let notification = document.getElementById('auto-retry-notification');
        if (!notification) {
            notification = document.createElement('div');
            notification.id = 'auto-retry-notification';
            document.body.appendChild(notification);
        }
        if (notificationTimeout) clearTimeout(notificationTimeout);
        notification.textContent = message;
        notification.className = '';
        notification.classList.add(type, 'show');
        if (duration > 0) {
            notificationTimeout = setTimeout(() => notification.classList.remove('show'), duration * 1000);
        }
    }

    function hideNotification() {
        const notification = document.getElementById('auto-retry-notification');
        if (notification) notification.classList.remove('show');
        if (notificationTimeout) clearTimeout(notificationTimeout);
    }

    function createSettingsUi() {
        const context = SillyTavern.getContext();
        const settings = getSettings();
        const settingsHtml = `
            <div class="list-group-item">
                <div class="list-group-item-header retry-header">
                    <i class="fa-solid fa-arrows-rotate"></i>
                    <p>Auto Retry</p>
                </div>
                <div class="list-group-item-content retry-content">
                    <div class="inline-drawer">
                        <label>
                            <input type="checkbox" id="auto-retry-enabled" ${settings.enabled ? 'checked' : ''}>
                            Enable automatic retry on error
                        </label>
                    </div>
                    <div class="inline-drawer">
                        <label>
                            Max Retries:
                            <input type="number" id="auto-retry-max-retries" value="${settings.maxRetries}" min="1" max="10" class="text_pole">
                        </label>
                    </div>
                    <div class="inline-drawer">
                        <label>
                            Retry Delay (seconds):
                            <input type="number" id="auto-retry-delay" value="${settings.retryDelay}" min="1" max="60" class="text_pole">
                        </label>
                    </div>
                    <div class="inline-drawer">
                        <label>
                            Error Keywords (comma-separated):
                            <input type="text" id="auto-retry-keywords" value="${settings.errorKeywords.join(', ')}" class="text_pole">
                        </label>
                    </div>
                </div>
            </div>
        `;
        document.querySelector('#extensions_settings').insertAdjacentHTML('beforeend', settingsHtml);

        document.querySelector('.retry-header').addEventListener('click', () => {
            document.querySelector('.retry-content').classList.toggle('open');
        });

        document.getElementById('auto-retry-enabled').addEventListener('change', (event) => {
            settings.enabled = event.target.checked;
            context.saveSettingsDebounced();
        });
        document.getElementById('auto-retry-max-retries').addEventListener('input', (event) => {
            settings.maxRetries = parseInt(event.target.value, 10);
            context.saveSettingsDebounced();
        });
        document.getElementById('auto-retry-delay').addEventListener('input', (event) => {
            settings.retryDelay = parseInt(event.target.value, 10);
            context.saveSettingsDebounced();
        });
        document.getElementById('auto-retry-keywords').addEventListener('input', (event) => {
            settings.errorKeywords = event.target.value.split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
            context.saveSettingsDebounced();
        });
    }

    async function handleGenerationEnded(data) {
        const settings = getSettings();
        if (!settings.enabled || !data || !data.error) {
            if (retryCount > 0) {
                const successMsg = `Successfully got a response after ${retryCount} ${retryCount > 1 ? 'retries' : 'retry'}!`;
                console.log(successMsg);
                showNotification(successMsg, 'success', 3);
            }
            retryCount = 0;
            return;
        }

        const errorString = (typeof data.error === 'string' ? data.error : JSON.stringify(data.error)).toLowerCase();
        const isRetryableError = settings.errorKeywords.some(keyword => errorString.includes(keyword));

        if (isRetryableError) {
            if (retryCount < settings.maxRetries) {
                retryCount++;
                const retryMsg = `Error detected. Retrying... (${retryCount}/${settings.maxRetries})`;
                console.log(retryMsg, data.error);
                showNotification(retryMsg, 'retrying');
                
                const context = SillyTavern.getContext();
                if (typeof context.regenerateLastMessage === 'function') {
                    setTimeout(() => context.regenerateLastMessage(true), settings.retryDelay * 1000);
                } else {
                    showNotification('Automatic retry failed: regenerate function not found.', 'error', 5);
                }
            } else {
                const finalErrorMsg = `Failed to get a response after ${settings.maxRetries} retries.`;
                console.log(finalErrorMsg);
                showNotification(finalErrorMsg, 'error', 5);
                retryCount = 0;
            }
        } else {
             retryCount = 0;
        }
    }

    function handleMessageSent() {
        retryCount = 0;
        hideNotification();
    }

    function initialize() {
        const context = SillyTavern.getContext();
        createSettingsUi();
        context.eventSource.on(context.event_types.GENERATION_ENDED, handleGenerationEnded);
        context.eventSource.on(context.event_types.MESSAGE_SENT, handleMessageSent);
        console.log('Auto Retry extension loaded.');
    }

    // Wait for the app to be ready
    const context = SillyTavern.getContext();
    if (context.eventSource && context.event_types) {
        context.eventSource.on(context.event_types.APP_READY, initialize);
    }

})();
