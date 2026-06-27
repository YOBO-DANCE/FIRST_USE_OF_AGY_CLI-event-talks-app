// Global state
let allFeedEntries = []; // raw entries from backend
let allUpdates = [];     // parsed individual updates with dates
let selectedItems = new Set();
let currentFilterType = 'all';
let searchQuery = '';

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const lastUpdatedTime = document.getElementById('last-updated-time');
const searchInput = document.getElementById('search-input');
const filterTags = document.querySelectorAll('.filter-tag');
const feedContainer = document.getElementById('feed-container');
const skeletonLoader = document.getElementById('skeleton-loader');
const emptyState = document.getElementById('empty-state');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCount = document.getElementById('char-count');
const charWarning = document.getElementById('char-warning');
const tweetBtn = document.getElementById('tweet-btn');
const clearComposerBtn = document.getElementById('clear-composer');
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toast-message');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();

    // Event Listeners
    refreshBtn.addEventListener('click', fetchReleaseNotes);
    
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase();
        renderFeed();
    });

    filterTags.forEach(tag => {
        tag.addEventListener('click', (e) => {
            filterTags.forEach(t => t.classList.remove('active'));
            tag.classList.add('active');
            currentFilterType = tag.getAttribute('data-type');
            renderFeed();
        });
    });

    tweetTextarea.addEventListener('input', validateTweetLength);
    
    tweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(shareUrl, '_blank');
        showToast('Redirecting to Twitter/X...');
    });

    clearComposerBtn.addEventListener('click', () => {
        selectedItems.clear();
        document.querySelectorAll('.update-checkbox').forEach(cb => cb.checked = false);
        document.querySelectorAll('.update-item').forEach(item => item.classList.remove('selected'));
        updateComposerText();
        showToast('Selection cleared');
    });
});

// Fetch data from API
async function fetchReleaseNotes() {
    // Show spinner and skeleton loader
    refreshIcon.classList.add('spinning');
    refreshBtn.disabled = true;
    feedContainer.classList.add('hidden');
    emptyState.classList.add('hidden');
    skeletonLoader.classList.remove('hidden');

    try {
        const response = await fetch('/api/release-notes');
        const data = await response.json();

        if (data.success) {
            allFeedEntries = data.entries;
            parseFeedEntries();
            renderFeed();
            
            // Set updated timestamp
            const now = new Date();
            lastUpdatedTime.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            showToast('Release notes loaded successfully');
        } else {
            console.error('Failed to load notes:', data.error);
            showToast('Failed to load: ' + data.error, true);
            showEmptyState();
        }
    } catch (err) {
        console.error('Fetch error:', err);
        showToast('Error fetching release notes', true);
        showEmptyState();
    } finally {
        refreshIcon.classList.remove('spinning');
        refreshBtn.disabled = false;
        skeletonLoader.classList.add('hidden');
    }
}

// Parse ATOM Feed entries into structured individual updates
function parseFeedEntries() {
    allUpdates = [];
    selectedItems.clear();
    updateComposerText();

    let counter = 0;
    allFeedEntries.forEach(entry => {
        const date = entry.title; // e.g. "June 25, 2026"
        const contentHtml = entry.content;
        const link = entry.link;

        const parser = new DOMParser();
        const doc = parser.parseFromString(contentHtml, 'text/html');
        
        let currentType = 'General';
        let currentHtmlContent = '';

        // Iterate over children of the HTML content to group updates under H3 tag categories
        Array.from(doc.body.children).forEach(child => {
            if (child.tagName === 'H3') {
                // If there's a pending update, save it
                if (currentHtmlContent.trim() !== '') {
                    allUpdates.push({
                        id: `update-${counter++}`,
                        date: date,
                        link: link,
                        type: currentType,
                        htmlContent: currentHtmlContent
                    });
                }
                
                // Set the type of the next group
                currentType = child.textContent.trim();
                currentHtmlContent = '';
            } else {
                currentHtmlContent += child.outerHTML;
            }
        });

        // Add the final update of the entry
        if (currentHtmlContent.trim() !== '') {
            allUpdates.push({
                id: `update-${counter++}`,
                date: date,
                link: link,
                type: currentType,
                htmlContent: currentHtmlContent
            });
        }
    });
}

// Render filtered/searched list
function renderFeed() {
    feedContainer.innerHTML = '';
    
    // Group updates back by Date for rendering, but filtered individually
    const filteredUpdates = allUpdates.filter(update => {
        // Type filter
        if (currentFilterType !== 'all' && update.type !== currentFilterType) {
            return false;
        }

        // Search text query
        if (searchQuery !== '') {
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = update.htmlContent;
            const textContent = tempDiv.textContent.toLowerCase();
            const dateMatch = update.date.toLowerCase().includes(searchQuery);
            const typeMatch = update.type.toLowerCase().includes(searchQuery);
            
            if (!textContent.includes(searchQuery) && !dateMatch && !typeMatch) {
                return false;
            }
        }

        return true;
    });

    if (filteredUpdates.length === 0) {
        showEmptyState();
        return;
    }

    emptyState.classList.add('hidden');
    feedContainer.classList.remove('hidden');

    // Group filtered updates by Date
    const grouped = {};
    filteredUpdates.forEach(update => {
        if (!grouped[update.date]) {
            grouped[update.date] = {
                date: update.date,
                link: update.link,
                items: []
            };
        }
        grouped[update.date].items.push(update);
    });

    // Generate HTML for each date group
    Object.values(grouped).forEach(group => {
        const groupCard = document.createElement('div');
        groupCard.className = 'release-group-card';

        const headerHtml = `
            <div class="release-group-header">
                <div class="release-date-wrapper">
                    <i class="fa-regular fa-calendar-check calendar-icon"></i>
                    <span class="release-date">${group.date}</span>
                </div>
                <a href="${group.link}" target="_blank" class="release-source-link">
                    <span>Source Doc</span>
                    <i class="fa-solid fa-up-right-from-square"></i>
                </a>
            </div>
        `;

        let itemsHtml = '';
        group.items.forEach(item => {
            const isChecked = selectedItems.has(item.id) ? 'checked' : '';
            const isSelectedClass = selectedItems.has(item.id) ? 'selected' : '';
            
            itemsHtml += `
                <div class="update-item ${isSelectedClass}" id="card-${item.id}">
                    <div class="update-meta-row">
                        <div class="badge-and-label">
                            <span class="category-badge ${item.type.toLowerCase()}">${item.type}</span>
                            <label class="update-select-label">
                                <input type="checkbox" class="update-checkbox" data-id="${item.id}" ${isChecked}>
                                <span>Select to Tweet</span>
                            </label>
                        </div>
                        <button class="tweet-shortcut-btn" onclick="tweetSingle('${item.id}')">
                            <i class="fa-brands fa-x-twitter"></i> Tweet
                        </button>
                    </div>
                    <div class="update-desc">
                        ${item.htmlContent}
                    </div>
                </div>
            `;
        });

        groupCard.innerHTML = headerHtml + itemsHtml;
        feedContainer.appendChild(groupCard);
    });

    // Add checkbox toggle listener
    document.querySelectorAll('.update-checkbox').forEach(cb => {
        cb.addEventListener('change', (e) => {
            const id = e.target.getAttribute('data-id');
            const card = document.getElementById(`card-${id}`);
            if (e.target.checked) {
                selectedItems.add(id);
                card.classList.add('selected');
            } else {
                selectedItems.delete(id);
                card.classList.remove('selected');
            }
            updateComposerText();
        });
    });
}

// Function to handle single quick tweet from update card
window.tweetSingle = function(id) {
    const item = allUpdates.find(u => u.id === id);
    if (!item) return;

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = item.htmlContent;
    let text = tempDiv.textContent.trim().replace(/\s+/g, ' ');
    
    // Draft single tweet
    const header = `BigQuery Update (${item.date}):\n\n`;
    const hashtags = `\n\n#BigQuery #GoogleCloud`;
    
    // Calculate limit for detail body
    const maxBodyLen = 280 - header.length - hashtags.length;
    if (text.length > maxBodyLen) {
        text = text.substring(0, maxBodyLen - 3) + '...';
    }
    
    const tweetText = `${header}[${item.type}] ${text}${hashtags}`;
    const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(shareUrl, '_blank');
    showToast('Redirecting to Twitter/X...');
};

// Update Composer Textarea based on selection
function updateComposerText() {
    if (selectedItems.size === 0) {
        tweetTextarea.value = '';
        tweetBtn.disabled = true;
        charCount.textContent = '0';
        charCount.classList.remove('limit-reached');
        charWarning.classList.add('hidden');
        return;
    }

    let draft = '🚀 Latest #BigQuery updates from Google Cloud:\n\n';
    
    selectedItems.forEach(id => {
        const item = allUpdates.find(u => u.id === id);
        if (item) {
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = item.htmlContent;
            let text = tempDiv.textContent.trim().replace(/\s+/g, ' ');
            
            // Shorten to keep total draft tweet short
            if (text.length > 100) {
                text = text.substring(0, 97) + '...';
            }
            draft += `• [${item.type}] ${text}\n`;
        }
    });

    draft += '\n#GoogleCloud #DataPlatform';
    tweetTextarea.value = draft;
    validateTweetLength();
}

// Validate Tweet Character Limits (280)
function validateTweetLength() {
    const text = tweetTextarea.value;
    const len = text.length;
    charCount.textContent = len;

    if (len > 280) {
        charCount.classList.add('limit-reached');
        charWarning.classList.remove('hidden');
        tweetBtn.disabled = true;
    } else if (len === 0) {
        charCount.classList.remove('limit-reached');
        charWarning.classList.add('hidden');
        tweetBtn.disabled = true;
    } else {
        charCount.classList.remove('limit-reached');
        charWarning.classList.add('hidden');
        tweetBtn.disabled = false;
    }
}

// Show Empty State
function showEmptyState() {
    feedContainer.classList.add('hidden');
    emptyState.classList.remove('hidden');
}

// Show Custom Toast Notification
function showToast(message, isError = false) {
    toastMessage.textContent = message;
    toast.className = 'toast'; // reset class
    
    if (isError) {
        toast.classList.add('toast-error');
    }
    
    toast.classList.remove('hidden');
    
    // Fade out after 3 seconds
    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}
