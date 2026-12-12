(function() {
            const isLight = localStorage.getItem('theme') === 'light';
            const initialBgColor = isLight ? '#f7f4ed' : '#09090b';
            document.getElementById('meta-theme-color').setAttribute('content', initialBgColor);

            const canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = 512;
            const ctx = canvas.getContext('2d');

            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.roundRect(0, 0, 512, 512, 110);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.roundRect(216, 85, 80, 230, 40);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(256, 355, 76, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.roundRect(242, 145, 28, 175, 14);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(256, 355, 34, 0, Math.PI * 2);
            ctx.fill();

            const iconDataUrl = canvas.toDataURL('image/png');
            document.getElementById('apple-icon').href = iconDataUrl;

            const manifest = {
                name: "MULTIPLEX — Температурний режим",
                short_name: "MULTIPLEX",
                start_url: window.location.href,
                display: "standalone",
                background_color: initialBgColor,
                theme_color: initialBgColor,
                icons: [
                    { src: iconDataUrl, sizes: "512x512", type: "image/png", purpose: "any maskable" }
                ]
            };
            const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
            document.getElementById('pwa-manifest').href = URL.createObjectURL(blob);
        })();

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzKt2Bubxb5sO7bG8Zz3ngQUUU_p9Df6BXpokOjIRjcegIj8Z59VhJUd9xS-p_kjl7c9w/exec";
    const OFFLINE_QUEUE_KEY = "multiplex_offline_queue_v1";
    const DRAFT_STORAGE_KEY = "multiplex_draft_v1";
    const OLD_RECORDS_DAYS = 15;

    const hallsCount = 14;
    const container = document.getElementById('halls-container');
    let currentEditId = null;
    let cachedHistory = [];
    let isSyncingQueue = false;
    let isSavingReport = false;
    let lastHistoryFetchTime = 0;
    let isAdmin = localStorage.getItem('isAdmin') === 'true';

    function getAdminAuth() {
        return {
            login: localStorage.getItem('adminLogin') || '',
            password: localStorage.getItem('adminPassword') || ''
        };
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function safeIdArg(value) {
        const n = Number(value);
        if (Number.isFinite(n)) return String(n);
        return JSON.stringify(String(value)).replace(/</g, '\\u003c');
    }

    async function parseServerResponse(response) {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        let data;
        try { data = await response.json(); }
        catch { throw new Error('Сервер повернув некоректну відповідь'); }
        if (!data || typeof data !== 'object') throw new Error('Некоректна відповідь сервера');
        return data;
    }

    for (let i = 1; i <= hallsCount; i++) {
        let actualButtons = '';
        for (let t = 19; t <= 25; t++) actualButtons += `<button type="button" class="temp-btn" onclick="selectTemp(this, 'act')">${t}</button>`;
        let acButtons = '';
        for (let t = 18; t <= 24; t++) acButtons += `<button type="button" class="temp-btn" onclick="selectTemp(this, 'ac')">${t}</button>`;

        container.innerHTML += `
            <div class="hall-card" id="hall-${i}">
                <div class="hall-header">
                    <span>Зал ${i}</span>
                    <button type="button" class="ac-btn off" onclick="toggleAC(this)">ВИКЛ</button>
                </div>
                <div class="control-row">
                    <div class="control-group">
                        <span class="control-label">Факт (°C):</span>
                        <div class="btn-group data-act" data-hall="${i}" data-selected="">${actualButtons}</div>
                    </div>
                    <div class="control-group ac-controls hidden-ac">
                        <span class="control-label">Кондиц. (°C):</span>
                        <div class="btn-group data-ac" data-hall="${i}" data-selected="">${acButtons}</div>
                    </div>
                </div>
            </div>
        `;
    }

    function saveDraftToStorage() {
        try {
            const draft = {};
            document.querySelectorAll('.hall-card').forEach((card, idx) => {
                const hallNum = idx + 1;
                const fact = card.querySelector('.data-act').dataset.selected || '';
                const acOn = card.querySelector('.ac-btn').textContent === 'ВКЛ';
                const acTemp = card.querySelector('.data-ac').dataset.selected || '';
                if (fact || acOn || acTemp) {
                    draft[hallNum] = { fact, acOn, acTemp };
                }
            });
            if (Object.keys(draft).length > 0) {
                localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
            } else {
                localStorage.removeItem(DRAFT_STORAGE_KEY);
            }
        } catch (e) {
            console.warn('Не вдалося зберегти чернетку:', e);
        }
    }

    function restoreDraftFromStorage() {
        try {
            const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
            if (!raw) return;
            const draft = JSON.parse(raw);
            if (!draft || typeof draft !== 'object') return;

            document.querySelectorAll('.hall-card').forEach((card, idx) => {
                const state = draft[idx + 1];
                if (!state) return;

                if (state.fact) {
                    setButtonActive(card.querySelector('.data-act'), String(state.fact));
                }
                const acBtn = card.querySelector('.ac-btn');
                const acControls = card.querySelector('.ac-controls');
                const acGroup = card.querySelector('.data-ac');

                if (state.acOn) {
                    acBtn.textContent = 'ВКЛ';
                    acBtn.classList.remove('off');
                    acControls.classList.remove('hidden-ac');
                    if (state.acTemp) {
                        setButtonActive(acGroup, String(state.acTemp));
                    }
                } else {
                    acBtn.textContent = 'ВИКЛ';
                    acBtn.classList.add('off');
                    acControls.classList.add('hidden-ac');
                    setButtonActive(acGroup, '');
                }
            });
        } catch (e) {
            console.warn('Не вдалося відновити чернетку:', e);
        }
    }

    function clearDraftStorage() {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
    }

    function applyThemeColor(isLight) {
        const bgColor = isLight ? '#f7f4ed' : '#09090b';
        const metaTheme = document.getElementById('meta-theme-color');
        if (metaTheme) metaTheme.setAttribute('content', bgColor);
    }

    const savedIsLight = localStorage.getItem('theme') === 'light';
    if (savedIsLight) document.body.classList.add('light-mode');
    applyThemeColor(savedIsLight);
    updateUIState();

    restoreDraftFromStorage();
    checkIosInstallPrompt();
    updateOfflineBanner();
    checkAllHallsFilled();
    syncOfflineQueue(false).then(() => displayHistory());

    window.addEventListener('online', () => {
        syncOfflineQueue(true);
    });

    // Автосинхронізація та оновлення журналу при поверненні додатка з фону
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            syncOfflineQueue(true);
            const isHistoryOpen = document.getElementById('page-history').classList.contains('active');
            if (isHistoryOpen && Date.now() - lastHistoryFetchTime > 10000) {
                displayHistory();
            }
        }
    });

    function checkIosInstallPrompt() {
        const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
        const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
        const isDismissed = localStorage.getItem('ios_install_dismissed') === 'true';

        if (isIos && !isStandalone && !isDismissed) {
            const banner = document.getElementById('ios-install-banner');
            if (banner) banner.style.display = 'flex';
        }
    }

    function dismissIosBanner() {
        localStorage.setItem('ios_install_dismissed', 'true');
        const banner = document.getElementById('ios-install-banner');
        if (banner) banner.style.display = 'none';
    }

    function getOfflineQueue() {
        try {
            return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
        } catch {
            return [];
        }
    }

    function saveOfflineQueue(queue) {
        localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
        updateOfflineBanner();
    }

    function updateOfflineBanner() {
        const banner = document.getElementById('offline-queue-banner');
        if (!banner) return;
        const queue = getOfflineQueue();
        if (queue.length > 0) {
            banner.style.display = 'block';
            banner.textContent = `⏳ У черзі без інтернету: ${queue.length} звіт(ів). Натисніть, щоб відправити`;
        } else {
            banner.style.display = 'none';
        }
    }

    async function syncOfflineQueue(showNotification = false) {
        if (isSyncingQueue) return;
        const queue = getOfflineQueue();
        if (queue.length === 0) return;
        if (navigator.onLine === false) return;

        isSyncingQueue = true;
        const remaining = [];
        let sentCount = 0;

        try {
            for (const item of queue) {
                try {
                    const res = await fetch(GOOGLE_SCRIPT_URL, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({ ...item, isOfflineSync: true })
                    });
                    const result = await parseServerResponse(res);
                    if (result.status !== 'ok' && result.success !== true) {
                        throw new Error(result.message || 'Сервер не підтвердив збереження');
                    }
                    sentCount++;
                } catch (err) {
                    remaining.push(item);
                }
            }
            saveOfflineQueue(remaining);
        } finally {
            isSyncingQueue = false;
        }

        if (sentCount > 0) {
            if (showNotification) {
                showToast(`відправлено офлайн-звітів: ${sentCount}`);
            }
            if (document.getElementById('page-history').classList.contains('active')) {
                displayHistory();
            }
        }
    }

    let touchStartX = 0;
    let touchStartY = 0;

    document.addEventListener('touchstart', function(e) {
        if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
        }
    }, { passive: true });

    document.addEventListener('touchend', function(e) {
        if (e.changedTouches.length !== 1) return;
        const deltaX = e.changedTouches[0].clientX - touchStartX;
        const deltaY = Math.abs(e.changedTouches[0].clientY - touchStartY);
        const sidebar = document.getElementById('sidebar');
        const isMenuOpen = sidebar.style.width === '260px';

        if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > deltaY * 1.4) {
            if (!isMenuOpen && touchStartX <= window.innerWidth * 0.65 && deltaX > 0) {
                openMenu();
            } else if (isMenuOpen && deltaX < 0) {
                closeMenu();
            }
        }
    }, { passive: true });

    function updateHistoryTopButton() {
        const btn = document.getElementById('history-top-btn');
        const isHistoryActive = document.getElementById('page-history').classList.contains('active');
        if (isHistoryActive && window.scrollY > 220) {
            btn.classList.add('visible');
        } else {
            btn.classList.remove('visible');
        }
    }

    window.addEventListener('scroll', updateHistoryTopButton, { passive: true });

    function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }
    
    function showToast(msg = 'повідомлення скопійовано') {
        const toast = document.getElementById('toast');
        toast.textContent = msg;
        toast.className = 'show';
        setTimeout(() => { toast.className = ''; }, 2800);
    }

    function getValidationState() {
        let filledCount = 0;
        let firstIncompleteCard = null;

        document.querySelectorAll('.hall-card').forEach(card => {
            const actSelected = card.querySelector('.data-act').dataset.selected;
            const acOn = card.querySelector('.ac-btn').textContent === 'ВКЛ';
            const acSelected = card.querySelector('.data-ac').dataset.selected;
            const isCardComplete = Boolean(actSelected) && (!acOn || Boolean(acSelected));

            if (isCardComplete) {
                filledCount++;
                card.classList.remove('missing-highlight');
            } else if (!firstIncompleteCard) {
                firstIncompleteCard = card;
            }
        });

        return {
            filledCount,
            isAllValid: filledCount === hallsCount,
            firstIncompleteCard
        };
    }

    function checkAllHallsFilled() {
        const btn = document.getElementById('save-btn');
        if (!btn || isSavingReport) return;

        const { filledCount, isAllValid } = getValidationState();
        btn.disabled = false;

        if (isAllValid) {
            btn.classList.remove('incomplete');
            btn.textContent = 'Скопіювати';
        } else {
            btn.classList.add('incomplete');
            btn.textContent = `Заповнено ${filledCount} / ${hallsCount}`;
        }
    }

    function handleMainAction() {
        if (isSavingReport) return;

        const { isAllValid, firstIncompleteCard } = getValidationState();
        if (!isAllValid) {
            if (firstIncompleteCard) {
                firstIncompleteCard.classList.add('missing-highlight');
                firstIncompleteCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                const hallTitle = firstIncompleteCard.querySelector('.hall-header span')?.textContent || 'Зал';
                showToast(`заповніть ${hallTitle}`);
                setTimeout(() => firstIncompleteCard.classList.remove('missing-highlight'), 2200);
            }
            return;
        }

        generateAndSaveReport();
    }

    function clearAllSelections() {
        document.querySelectorAll('.hall-card').forEach(card => {
            card.classList.remove('missing-highlight');
            setButtonActive(card.querySelector('.data-act'), "");
            const acBtn = card.querySelector('.ac-btn');
            const acControls = card.querySelector('.ac-controls');
            acBtn.textContent = 'ВИКЛ';
            acBtn.classList.add('off');
            acControls.classList.add('hidden-ac');
            setButtonActive(card.querySelector('.data-ac'), "");
        });
        clearDraftStorage();
        checkAllHallsFilled();
    }

    function switchPage(pageId) {
        document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
        document.getElementById('page-' + pageId).classList.add('active');
        document.getElementById('page-title').textContent = pageId === 'main' ? "MULTIPLEX" : "Журнал історії";
        document.getElementById('top-right-slot').innerHTML = pageId === 'history' ? `<button onclick="switchPage('main')" style="background:none; border:none; color:var(--text-color); font-size:18px; cursor:pointer;">✕</button>` : '';
        if (pageId === 'history') {
            syncOfflineQueue(false).then(() => displayHistory());
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        updateHistoryTopButton();
    }
    function openMenu() { document.getElementById('sidebar').style.width = '260px'; document.getElementById('overlay').style.display = 'block'; }
    function closeMenu() { document.getElementById('sidebar').style.width = '0'; document.getElementById('overlay').style.display = 'none'; }
    
    function updateUIState() {
        document.getElementById('sidebar-user-label').textContent = isAdmin ? "Адміністратор" : "Працівник";
        document.getElementById('sidebar-login-item').style.display = isAdmin ? 'none' : 'block';
        document.getElementById('sidebar-change-pass-item').style.display = isAdmin ? 'block' : 'none';
        document.getElementById('sidebar-logout-item').style.display = isAdmin ? 'block' : 'none';
        updateDeleteOldButton();
    }

    function getOldHistoryItems() {
        const cutoffTime = Date.now() - OLD_RECORDS_DAYS * 24 * 60 * 60 * 1000;
        return cachedHistory.filter(item => {
            const ts = getItemTimestampMs(item);
            return ts !== null && ts < cutoffTime;
        });
    }

    function updateDeleteOldButton() {
        const deleteOldBtn = document.getElementById('delete-old-btn');
        if (!deleteOldBtn) return;

        if (!isAdmin) {
            deleteOldBtn.style.display = 'none';
            return;
        }

        const oldCount = getOldHistoryItems().length;
        deleteOldBtn.style.display = 'inline-flex';
        deleteOldBtn.textContent = oldCount > 0 ? `🗑 ${oldCount}` : '🗑';
        deleteOldBtn.classList.toggle('empty', oldCount === 0);
        deleteOldBtn.title = oldCount > 0
            ? `Видалити записи старше ${OLD_RECORDS_DAYS} днів (${oldCount} шт.)`
            : `Записів старше ${OLD_RECORDS_DAYS} днів немає`;
    }

    function openLoginModal() {
        document.getElementById('login-error').style.display = 'none';
        document.getElementById('login-modal').style.display = 'block';
    }
    function closeLoginModal() { document.getElementById('login-modal').style.display = 'none'; }

    function openChangePasswordModal() {
        if (!isAdmin) return;
        document.getElementById('old-password-input').value = '';
        document.getElementById('new-password-input').value = '';
        document.getElementById('confirm-password-input').value = '';
        const errEl = document.getElementById('change-pass-error');
        errEl.style.display = 'none';
        document.getElementById('change-password-modal').style.display = 'block';
    }
    function closeChangePasswordModal() {
        document.getElementById('change-password-modal').style.display = 'none';
    }

    async function submitPasswordChange() {
        if (!isAdmin) return;
        const oldPassword = document.getElementById('old-password-input').value.trim();
        const newPassword = document.getElementById('new-password-input').value.trim();
        const confirmPassword = document.getElementById('confirm-password-input').value.trim();
        const errEl = document.getElementById('change-pass-error');
        const submitBtn = document.getElementById('change-pass-submit-btn');
        const auth = getAdminAuth();

        errEl.style.display = 'none';

        if (!oldPassword || !newPassword) {
            errEl.textContent = 'Заповніть усі поля!';
            errEl.style.display = 'block';
            return;
        }
        if (oldPassword !== auth.password) {
            errEl.textContent = 'Невірний поточний пароль!';
            errEl.style.display = 'block';
            return;
        }
        if (newPassword.length < 4) {
            errEl.textContent = 'Новий пароль має містити мінімум 4 символи!';
            errEl.style.display = 'block';
            return;
        }
        if (newPassword !== confirmPassword) {
            errEl.textContent = 'Нові паролі не збігаються!';
            errEl.style.display = 'block';
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Збереження...';

        try {
            const res = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'change_password',
                    login: auth.login,
                    password: oldPassword,
                    newPassword
                })
            });
            const data = await parseServerResponse(res);
            if (data.status === 'ok') {
                localStorage.setItem('adminPassword', newPassword);
                closeChangePasswordModal();
                showToast('пароль адміна змінено');
            } else {
                errEl.textContent = data.message || 'Не вдалося змінити пароль!';
                errEl.style.display = 'block';
            }
        } catch (err) {
            errEl.textContent = 'Немає зв’язку з сервером!';
            errEl.style.display = 'block';
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Зберегти';
        }
    }

    async function verifyAdminCredentials() {
        const login = document.getElementById('admin-login-input').value.trim();
        const password = document.getElementById('admin-password-input').value.trim();
        const errEl = document.getElementById('login-error');
        const submitBtn = document.getElementById('login-submit-btn');

        errEl.style.display = 'none';
        submitBtn.disabled = true;
        submitBtn.textContent = 'Перевірка...';

        try {
            const res = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'login', login, password })
            });
            const data = await parseServerResponse(res);

            if (data.status === 'ok') {
                isAdmin = true;
                localStorage.setItem('isAdmin', 'true');
                localStorage.setItem('adminLogin', login);
                localStorage.setItem('adminPassword', password);
                updateUIState();
                closeLoginModal();
                displayHistory();
                showToast('вхід адміна успішний');
            } else {
                errEl.textContent = data.message || 'Невірні дані!';
                errEl.style.display = 'block';
            }
        } catch (err) {
            errEl.textContent = 'Немає зв’язку з сервером для перевірки!';
            errEl.style.display = 'block';
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Увійти';
        }
    }

    function logoutAdmin() {
        isAdmin = false;
        localStorage.removeItem('isAdmin');
        localStorage.removeItem('adminLogin');
        localStorage.removeItem('adminPassword');
        updateUIState();
        displayHistory();
    }

    function toggleTheme() {
        const isLight = document.body.classList.toggle('light-mode');
        localStorage.setItem('theme', isLight ? 'light' : 'dark');
        applyThemeColor(isLight);
    }
    function setButtonActive(group, val) {
        group.querySelectorAll('.temp-btn').forEach(b => {
            b.classList.remove('active', 'temp-cool', 'temp-cool-mid', 'temp-norm', 'temp-warm-mid', 'temp-warm');
            if (b.textContent === val) {
                b.classList.add('active');
                const num = Number(val);
                if (group.classList.contains('data-act')) {
                    if (num <= 20) b.classList.add('temp-cool');
                    else if (num === 21) b.classList.add('temp-cool-mid');
                    else if (num <= 23) b.classList.add('temp-norm');
                    else if (num === 24) b.classList.add('temp-warm-mid');
                    else b.classList.add('temp-warm');
                }
            }
        });
        group.dataset.selected = val || "";
    }
    function selectTemp(btn, type) {
        const group = btn.parentElement;
        setButtonActive(group, btn.textContent);
        saveDraftToStorage();
        checkAllHallsFilled();
    }
    function toggleAC(btn) {
        const card = btn.closest('.hall-card');
        const acControls = card.querySelector('.ac-controls');
        const acGroup = card.querySelector('.data-ac');
        const willBeON = btn.textContent === 'ВИКЛ';

        btn.textContent = willBeON ? 'ВКЛ' : 'ВИКЛ';
        btn.classList.toggle('off', !willBeON);
        acControls.classList.toggle('hidden-ac', !willBeON);

        if (!willBeON) {
            setButtonActive(acGroup, "");
        }

        saveDraftToStorage();
        checkAllHallsFilled();
    }
    function compileReportBody() {
        let lines = [];
        document.querySelectorAll('.hall-card').forEach((card, idx) => {
            const h = idx + 1;
            const fact = card.querySelector('.data-act').dataset.selected;
            const acOn = card.querySelector('.ac-btn').textContent === 'ВКЛ';
            const acTemp = card.querySelector('.data-ac').dataset.selected;
            lines.push(`${h}: ${fact}°C` + (acOn ? ` (увімк., ${acTemp}°C)` : ''));
        });
        return lines.join('\n') + '\n';
    }

    function formatCleanDate(raw) {
        if (!raw) return '';
        const str = String(raw).trim();
        if (/^\d{2}\.\d{2}\.\d{4}(?:\s+\d{2}:\d{2})?$/.test(str)) {
            return str;
        }
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
            const pad = n => String(n).padStart(2, '0');
            return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        }
        return str;
    }

    function stripReportHeader(text) {
        if (!text) return '';
        return String(text).replace(/^(Температура(?:\s+залів)?:\s*\r?\n|\d{2}\.\d{2}\.\d{4}(?:\s+\d{2}:\d{2})?\s*\r?\n|[A-Za-z]{3}\s+[A-Za-z]{3}\s+\d{2}\s+\d{4}[^\r\n]*\r?\n)/, '');
    }

    async function displayHistory() {
        const sec = document.getElementById('history-section');
        sec.innerHTML = '<div style="text-align:center; opacity:0.6; padding:20px;">Завантаження...</div>';

        const pendingItems = getOfflineQueue().slice().reverse();
        let pendingHtml = '';
        pendingItems.forEach(item => {
            const displayBody = escapeHtml(stripReportHeader(item.data));
            const timestamp = escapeHtml(item.timestamp);
            const idArg = safeIdArg(item.id);
            pendingHtml += `<div class="history-item pending-sync"><div class="history-info"><strong>${timestamp} (очікує мережі ⏳)</strong>\n${displayBody}</div><div class="history-actions" style="width:75px;"><button onclick="copyOfflineItem(${idArg})">Копіювати</button></div></div>`;
        });

        try {
            const res = await fetch(GOOGLE_SCRIPT_URL);
            const data = await parseServerResponse(res);
            if (!Array.isArray(data)) throw new Error('Сервер повернув некоректний список історії');
            cachedHistory = data;
            lastHistoryFetchTime = Date.now();
            updateDeleteOldButton();

            if (cachedHistory.length === 0 && pendingItems.length === 0) {
                sec.innerHTML = '<div style="text-align:center; opacity:0.6; padding:20px;">Журнал історії порожній</div>';
                return;
            }

            let html = pendingHtml;
            cachedHistory.forEach(item => {
                const idArg = safeIdArg(item.id);
                let acts = `<button onclick="copyHist(${idArg})">Копіювати</button>`;
                if (isAdmin) {
                    acts += `<button onclick="openEditModal(${idArg})">Ред.</button>`;
                    acts += `<button onclick="deleteHist(${idArg})" style="color:var(--accent-color);">Видалити</button>`;
                }
                const cleanDate = escapeHtml(formatCleanDate(item.timestamp));
                const displayBody = escapeHtml(stripReportHeader(item.data));
                html += `<div class="history-item"><div class="history-info"><strong>${cleanDate}</strong>\n${displayBody}</div><div class="history-actions" style="width:75px;">${acts}</div></div>`;
            });
            sec.innerHTML = html;
        } catch (err) {
            console.error(err);
            sec.innerHTML = pendingHtml + '<div style="text-align:center; color:var(--accent-color); padding:20px;">Немає з’єднання з Google Таблицею або сервер повернув помилку.</div>';
        }
    }

    function copyOfflineItem(id) {
        const item = getOfflineQueue().find(x => x.id === id);
        if (item) {
            const textToCopy = "Температура:\n" + stripReportHeader(item.data);
            copyTextSafe(textToCopy).then(() => showToast('скопійовано')).catch(() => showToast('Не вдалося скопіювати'));
        }
    }

    function getItemTimestampMs(item) {
        const clean = formatCleanDate(item.timestamp);
        const match = clean.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
        if (match) {
            const [, day, month, year, hour = '0', minute = '0'] = match;
            const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)).getTime();
            if (!isNaN(parsed)) return parsed;
        }
        const numericId = Number(item.id);
        if (!isNaN(numericId) && numericId > 1000000000000) {
            return numericId;
        }
        return null;
    }

    async function deleteOldHistory() {
        if (!isAdmin) return;
        const btn = document.getElementById('delete-old-btn');
        const oldItems = getOldHistoryItems();

        if (oldItems.length === 0) {
            showToast(`записів старше ${OLD_RECORDS_DAYS} днів немає`);
            return;
        }

        if (!confirm(`Видалити записи старше ${OLD_RECORDS_DAYS} днів (${oldItems.length} шт.) для всіх?`)) return;

        btn.disabled = true;
        btn.textContent = '⏳';
        const auth = getAdminAuth();

        try {
            const res = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'delete_batch',
                    ids: oldItems.map(item => item.id),
                    ...auth
                })
            });
            const data = await parseServerResponse(res);
            if (data.status !== 'ok' && data.success !== true) {
                throw new Error(data.message || 'Сервер не підтвердив видалення');
            }
            const deletedCount = Number.isFinite(Number(data.deleted)) ? Number(data.deleted) : oldItems.length;
            showToast(`видалено старих записів: ${deletedCount}`);
            await displayHistory();
        } catch (err) {
            alert('Помилка при очищенні: ' + err.message);
        } finally {
            btn.disabled = false;
            updateDeleteOldButton();
        }
    }

    function copyTextSafe(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text));
        }
        return fallbackCopyText(text);
    }

    function fallbackCopyText(text) {
        return new Promise((resolve, reject) => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
            document.body.removeChild(ta);
            if (copied) resolve();
            else reject(new Error('Не вдалося скопіювати текст'));
        });
    }

    async function generateAndSaveReport() {
        const btn = document.getElementById('save-btn');
        if (isSavingReport) return;

        const bodyText = compileReportBody();
        const clipboardReport = "Температура:\n" + bodyText;

        let copied = false;
        try { await copyTextSafe(clipboardReport); copied = true; }
        catch (copyErr) { showToast('Не вдалося скопіювати звіт'); }

        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const timestamp = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
        const historyReport = timestamp + '\n' + bodyText;
        const payload = { action: 'add', id: Date.now(), timestamp, data: historyReport };

        isSavingReport = true;
        btn.disabled = true;
        btn.classList.remove('incomplete');
        btn.textContent = "Збереження...";

        try {
            if (navigator.onLine === false) throw new Error('Offline');
            const res = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify(payload)
            });
            const result = await parseServerResponse(res);
            if (result.status === 'rate_limit') {
                showToast('скопійовано! (' + (result.message || 'Зачекайте 5 хв між звітами') + ')');
                return;
            }
            if (result.status !== 'ok' && result.success !== true) {
                showToast(result.message || 'Сервер не зберіг звіт');
                return;
            }

            showToast(copied ? 'повідомлення скопійовано та збережено' : 'звіт збережено, але копіювання не вдалося');
            clearAllSelections();
            scrollToTop();
            await syncOfflineQueue(false);
            displayHistory();
        } catch (err) {
            if (navigator.onLine === false || err instanceof TypeError || /Failed to fetch|NetworkError|fetch/i.test(err.message || '')) {
                const queue = getOfflineQueue();
                if (!queue.some(x => String(x.id) === String(payload.id))) queue.push(payload);
                saveOfflineQueue(queue);
                showToast(copied ? 'скопійовано! Звіт у черзі до появи мережі' : 'Звіт у черзі до появи мережі');
                clearAllSelections();
                scrollToTop();
                displayHistory();
            } else {
                showToast('Помилка збереження: ' + (err.message || 'невідома помилка'));
            }
        } finally {
            isSavingReport = false;
            checkAllHallsFilled();
        }
    }

    function copyHist(id) { 
        const item = cachedHistory.find(x => x.id === id);
        if (item) {
            const textToCopy = "Температура:\n" + stripReportHeader(item.data);
            copyTextSafe(textToCopy).then(() => { showToast('скопійовано'); }).catch(() => showToast('Не вдалося скопіювати'));
        }
    }

    async function deleteHist(id) {
        if (!isAdmin || !confirm("Видалити цей запис для всіх?")) return;
        const auth = getAdminAuth();
        try {
            const res = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'delete', id, ...auth })
            });
            const data = await parseServerResponse(res);
            if (data.status !== 'ok' && data.success !== true) {
                alert(data.message || "Немає прав на видалення!");
                return;
            }
            displayHistory();
        } catch (err) {
            alert("Помилка при видаленні!");
        }
    }

    function openEditModal(id) {
        if (!isAdmin) return;
        currentEditId = id;
        const item = cachedHistory.find(x => x.id === id);
        if (item) {
            document.getElementById('edit-textarea').value = formatCleanDate(item.timestamp) + '\n' + stripReportHeader(item.data);
            document.getElementById('edit-modal').style.display = 'block';
        }
    }

    function closeEditModal() { document.getElementById('edit-modal').style.display = 'none'; currentEditId = null; }

    async function saveEditedItem() {
        if (!currentEditId || !isAdmin) return;
        const newText = document.getElementById('edit-textarea').value;
        const auth = getAdminAuth();
        try {
            const res = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'edit', id: currentEditId, data: newText, ...auth })
            });
            const data = await parseServerResponse(res);
            if (data.status !== 'ok' && data.success !== true) {
                alert(data.message || "Немає прав на редагування!");
                return;
            }
            displayHistory();
            closeEditModal();
            showToast('зміни збережено для всіх');
        } catch (err) {
            alert("Помилка при збереженні змін!");
        }
    }