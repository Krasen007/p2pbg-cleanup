function changeProperty(propertyy, vall, uidd) {
    $.post("/change_property.php", { "property": propertyy, "value": vall, "uid": uidd }, function() {
        alert(window.torrentIndexConfig.translations.perpageWarning);
    }, "json");
}

$(document).ready(function() {
    var uid = $("#uid").html();

    $("#xxsubmit").click(function() {
        var pass = $("#pass").val();
        $.post("/check_pass.php", { "pass": pass, "uid": uid }, function(data) {
            if (data.validpass == 1) {
                changeProperty('hidexxx', 0, uid);
                $("#hideporn").prop("checked", false);
                $("#pass").val("");
                $("#passcontainer").slideUp(200);
            }
            else {
                $("#hideporn").prop("checked", true);
                alert(window.torrentIndexConfig.translations.wrongPassword);
            }
        }, "json").fail(function() {
            $("#hideporn").prop("checked", true);
            alert("Request failed while checking password.");
        });
    });

    $("#hideporn").click(function() {
        var isChecked = $(this).prop('checked');
        if (isChecked) {
            changeProperty('hidexxx', 1, uid);
        } else {
            $("#passcontainer").slideDown(200);
        }
    });
});

let currentOpenPreview = '';
const previews = {};
const trailerModal = document.getElementById('catalogue-trailer-modal');
const trailerTitleNode = document.getElementById('catalogue-trailer-title');
const trailerFrame = document.getElementById('catalogue-trailer-frame');
const trailerExternalLink = document.getElementById('catalogue-trailer-external');
const thanksModal = document.getElementById('torrent-thanks-modal');
const thanksTitleNode = document.getElementById('torrent-thanks-title');
const thanksBalanceNode = document.getElementById('torrent-thanks-balance');
const thanksPresetsNode = document.getElementById('torrent-thanks-presets');
const thanksCustomInput = document.getElementById('torrent-thanks-custom-amount');
const thanksSubmitButton = document.getElementById('torrent-thanks-submit');
const thanksNoticeNode = document.getElementById('torrent-thanks-notice');
const thanksMessages = window.torrentIndexConfig.thanksMessages;
let thanksState = null;

function closeTrailerModal() {
    if (!trailerModal) {
        return;
    }

    trailerModal.classList.remove('is-visible');
    trailerModal.hidden = true;
    if (trailerFrame) {
        trailerFrame.src = '';
    }
    document.body.style.overflow = '';
}

function openTrailerModal(button) {
    if (!trailerModal || !trailerTitleNode || !trailerFrame || !trailerExternalLink || !button) {
        return;
    }

    const embedUrl = button.getAttribute('data-trailer-embed-url') || '';
    const externalUrl = button.getAttribute('data-trailer-external-url') || '';
    const title = button.getAttribute('data-trailer-title') || '';

    if (!embedUrl) {
        return;
    }

    trailerTitleNode.textContent = title;
    trailerFrame.src = embedUrl;
    trailerExternalLink.href = externalUrl || embedUrl;
    trailerModal.hidden = false;
    trailerModal.classList.add('is-visible');
    document.body.style.overflow = 'hidden';
}

function formatThanksAmount(value) {
    const numeric = Number(value || 0);
    if (!Number.isFinite(numeric)) {
        return '0';
    }

    if (Math.abs(numeric - Math.round(numeric)) < 0.00001) {
        return String(Math.round(numeric));
    }

    return numeric.toFixed(2);
}

function setThanksNotice(message, tone) {
    if (!thanksNoticeNode) {
        return;
    }

    thanksNoticeNode.textContent = message || '';
    thanksNoticeNode.hidden = !message;
    thanksNoticeNode.setAttribute('data-tone', tone || '');
}

function syncThanksButtons(url, balance, balanceDisplay) {
    document.querySelectorAll('[data-thank-url]').forEach(node => {
        if ((node.getAttribute('data-thank-url') || '') !== url) {
            return;
        }

        node.setAttribute('data-thank-balance', String(balance));
        node.setAttribute('data-thank-balance-display', balanceDisplay);
    });
}

function currentThanksCustomAmount() {
    return thanksCustomInput ? Number(thanksCustomInput.value) : Number.NaN;
}

function updateThanksSubmitState() {
    if (!thanksSubmitButton || !thanksState) {
        return;
    }

    if (thanksState.sending) {
        thanksSubmitButton.disabled = true;
        return;
    }

    const amount = currentThanksCustomAmount();
    thanksSubmitButton.disabled = !Number.isFinite(amount) || amount <= 0 || amount > thanksState.balance;
}

function renderThanksPresets() {
    if (!thanksPresetsNode || !thanksBalanceNode || !thanksState) {
        return;
    }

    thanksBalanceNode.textContent = thanksState.balanceDisplay;
    thanksPresetsNode.innerHTML = '';

    thanksState.presets.forEach(amount => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'catalogue-trailer-button torrent-thanks-button';
        button.textContent = thanksMessages.sendSb.replace(':amount', formatThanksAmount(amount));
        button.disabled = thanksState.sending || amount > thanksState.balance;
        button.addEventListener('click', () => {
            submitThanksAmount(amount);
        });
        thanksPresetsNode.appendChild(button);
    });

    updateThanksSubmitState();
}

function closeThanksModal() {
    if (!thanksModal) {
        return;
    }

    if (thanksState && thanksState.sending) {
        return;
    }

    thanksModal.classList.remove('is-visible');
    thanksModal.hidden = true;
    thanksState = null;
    if (thanksCustomInput) {
        thanksCustomInput.value = '';
    }
    setThanksNotice('', '');
    document.body.style.overflow = '';
}

function openThanksModal(button) {
    if (!thanksModal || !thanksTitleNode) {
        return;
    }

    thanksState = {
        url: button.getAttribute('data-thank-url') || '',
        title: button.getAttribute('data-thank-title') || thanksMessages.title,
        balance: Number(button.getAttribute('data-thank-balance') || '0'),
        balanceDisplay: button.getAttribute('data-thank-balance-display') || '0',
        presets: (button.getAttribute('data-thank-presets') || '')
            .split(',')
            .map(value => Number(value))
            .filter(value => Number.isFinite(value) && value > 0),
        sending: false
    };

    thanksTitleNode.textContent = thanksState.title;
    if (thanksCustomInput) {
        thanksCustomInput.value = '';
    }
    setThanksNotice(thanksState.balance <= 0 ? thanksMessages.noBalance : '', thanksState.balance <= 0 ? 'error' : '');
    renderThanksPresets();
    thanksModal.hidden = false;
    thanksModal.classList.add('is-visible');
    document.body.style.overflow = 'hidden';
}

function submitThanksAmount(amount) {
    if (!thanksState || thanksState.sending) {
        return;
    }

    amount = Number(amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        setThanksNotice(thanksMessages.invalidAmount, 'error');
        return;
    }

    if (amount > thanksState.balance) {
        setThanksNotice(thanksMessages.insufficient, 'error');
        return;
    }

    thanksState.sending = true;
    setThanksNotice('', '');
    renderThanksPresets();

    fetch(thanksState.url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-CSRF-TOKEN': thanksModal ? (thanksModal.getAttribute('data-csrf') || '') : '',
            'X-Requested-With': 'XMLHttpRequest'
        },
        body: new URLSearchParams({ amount: String(amount) })
    })
        .then(response => response.json().catch(() => {
            return { ok: false, message: thanksMessages.invalidResponse };
        }).then(payload => {
            return { httpOk: response.ok, payload };
        }))
        .then(result => {
            if (!result.httpOk || result.payload.ok !== true) {
                throw new Error(result.payload.message || thanksMessages.failed);
            }

            thanksState.balance = Number(result.payload.balance || 0);
            thanksState.balanceDisplay = result.payload.balanceDisplay || formatThanksAmount(thanksState.balance);
            syncThanksButtons(thanksState.url, thanksState.balance, thanksState.balanceDisplay);
            if (thanksCustomInput) {
                thanksCustomInput.value = '';
            }
            setThanksNotice(result.payload.message || thanksMessages.successFallback, 'success');
        })
        .catch(error => {
            setThanksNotice(error && error.message ? error.message : thanksMessages.failed, 'error');
        })
        .finally(() => {
            thanksState.sending = false;
            renderThanksPresets();
        });
}

function wrapPreviewContent(elem, content) {
    const colspan = elem.getAttribute('data-preview-colspan') || '1';
    return '<td colspan="' + colspan + '">' + content + '</td>';
}

function setPreviewCardState(hash, isOpen) {
    const card = document.querySelector('[data-preview-card="' + hash + '"]');
    if (card) {
        card.classList.toggle('is-open', isOpen);
    }
}

function showPreview(hash) {
    const elem = document.getElementById(hash);
    if (!elem) {
        return;
    }

    if (currentOpenPreview === hash) {
        elem.style.display = 'none';
        elem.innerHTML = '';
        setPreviewCardState(hash, false);
        currentOpenPreview = '';
        return;
    }

    if (currentOpenPreview !== '') {
        const prevElem = document.getElementById(currentOpenPreview);
        if (prevElem) {
            prevElem.style.display = 'none';
        }
        setPreviewCardState(currentOpenPreview, false);
    }

    if (previews[hash]) {
        elem.innerHTML = previews[hash];
        elem.style.display = 'table-row';
        currentOpenPreview = hash;
        setPreviewCardState(hash, true);
        return;
    }

    elem.innerHTML = wrapPreviewContent(elem, '<div class="torrent-card__preview-inner"><div class="torrent-card__preview-loading">' + window.torrentIndexConfig.translations.loading + '...</div></div>');
    elem.style.display = 'table-row';
    currentOpenPreview = hash;
    setPreviewCardState(hash, true);

    fetch('/api/torrent/preview/' + hash)
        .then(response => {
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }

            return response.json();
        })
        .then(data => {
            const html = wrapPreviewContent(elem, '<div class="torrent-card__preview-inner">' + data.content + '</div>');
            elem.innerHTML = html;
            previews[hash] = html;
        })
        .catch(error => {
            elem.innerHTML = wrapPreviewContent(elem, '<div class="torrent-card__preview-inner"><div class="torrent-card__preview-error">Error loading preview</div></div>');
            console.error('Error fetching preview:', error);
        });
}

const favoriteMessages = window.torrentIndexConfig.favoriteMessages;
const favoriteRoutes = window.torrentIndexConfig.favoriteRoutes;

function showToast(message, type) {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = 'position:fixed;top:16px;right:16px;z-index:9999;padding:12px 18px;border-radius:6px;font-size:13px;font-weight:700;box-shadow:0 4px 16px rgba(0,0,0,0.18);transition:opacity 0.3s ease;opacity:0;';
    if (type === 'success') {
        toast.style.background = '#16723c';
        toast.style.color = '#fff';
    } else if (type === 'error') {
        toast.style.background = '#c91c1c';
        toast.style.color = '#fff';
    } else {
        toast.style.background = 'var(--p2p-poll-feedback-bg, #edf3f8)';
        toast.style.color = 'var(--p2p-poll-card-text, #182538)';
    }
    document.body.appendChild(toast);
    requestAnimationFrame(function() { toast.style.opacity = '1'; });
    setTimeout(function() {
        toast.style.opacity = '0';
        setTimeout(function() { toast.remove(); }, 300);
    }, 3000);
}

function syncFavoriteButtons(torrentId, isFavorited) {
    const label = isFavorited ? favoriteMessages.inFavorites : favoriteMessages.addFavorites;
    document.querySelectorAll('[data-favorite-toggle]').forEach(node => {
        if (parseInt(node.getAttribute('data-torrent-id') || '0', 10) !== torrentId) {
            return;
        }

        if (isFavorited) {
            const link = document.createElement('a');
            link.href = favoriteRoutes.index || '/favorites';
            link.className = node.className;
            link.style.textDecoration = 'none';
            link.textContent = label;
            node.replaceWith(link);

            return;
        }

        node.textContent = label;
        node.setAttribute('data-is-favorited', isFavorited ? '1' : '0');
    });
}

function openFavoriteUpgrade(button, message, url) {
    const upgradeUrl = url || button.getAttribute('data-favorite-upgrade-url') || favoriteRoutes.upgrade || '/marketplace';
    const upgradeMessage = message || button.getAttribute('data-favorite-upgrade-message') || favoriteMessages.upgradeRequired || 'Favorites are available for Super User and above. Open the Store?';

    if (typeof window.p2pConfirm === 'function') {
        window.p2pConfirm(upgradeUrl, upgradeMessage);
        return;
    }

    if (window.confirm(upgradeMessage)) {
        window.location.href = upgradeUrl;
    }
}

async function handleFavoriteToggle(button) {
    if (button.getAttribute('data-favorite-upgrade') === '1') {
        openFavoriteUpgrade(button);
        return;
    }

    const torrentId = parseInt(button.getAttribute('data-torrent-id') || '0', 10);
    const hash = button.getAttribute('data-torrent-hash') || '';
    if (!torrentId) return;

    button.disabled = true;

    try {
        const res = await fetch(favoriteRoutes.toggle, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content || '',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: JSON.stringify({ torrent_id: torrentId })
        });
        const data = await res.json();
        if (!res.ok && data && data.code === 'favorites_upgrade_required') {
            openFavoriteUpgrade(button, data.message, data.upgrade_url);
            return;
        }

        if (!res.ok || !data.success) {
            throw new Error(data.message || favoriteMessages.failed);
        }

        const isFavorited = data.action === 'added';
        syncFavoriteButtons(torrentId, isFavorited);

        if (hash) {
            delete previews[hash];
        }

        if (!isFavorited) {
            showToast(favoriteMessages.removedSuccess || 'Removed from favorites', 'success');
        }
    } catch (error) {
        showToast(error && error.message ? error.message : favoriteMessages.failed, 'error');
    } finally {
        button.disabled = false;
    }
}

document.addEventListener('click', function(event) {
    const trailerButton = event.target.closest('[data-trailer-open]');
    if (trailerButton) {
        event.preventDefault();
        openTrailerModal(trailerButton);
        return;
    }

    const thanksButton = event.target.closest('[data-thank-open]');
    if (thanksButton) {
        event.preventDefault();
        openThanksModal(thanksButton);
        return;
    }

    const favoriteButton = event.target.closest('[data-favorite-toggle]');
    if (favoriteButton) {
        event.preventDefault();
        handleFavoriteToggle(favoriteButton);
        return;
    }

    const closeButton = event.target.closest('[data-trailer-close]');
    if (closeButton) {
        event.preventDefault();
        closeTrailerModal();
        return;
    }

    const thanksCloseButton = event.target.closest('[data-thank-close]');
    if (thanksCloseButton) {
        event.preventDefault();
        closeThanksModal();
        return;
    }



    if (trailerModal && event.target === trailerModal) {
        closeTrailerModal();
        return;
    }

    if (thanksModal && event.target === thanksModal) {
        closeThanksModal();
        return;
    }


});

document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape' && trailerModal && !trailerModal.hidden) {
        closeTrailerModal();
        return;
    }

    if (event.key === 'Escape' && thanksModal && !thanksModal.hidden) {
        closeThanksModal();
        return;
    }


});

if (thanksCustomInput) {
    thanksCustomInput.addEventListener('input', updateThanksSubmitState);
}

if (thanksSubmitButton) {
    thanksSubmitButton.addEventListener('click', function() {
        submitThanksAmount(currentThanksCustomAmount());
    });
}
