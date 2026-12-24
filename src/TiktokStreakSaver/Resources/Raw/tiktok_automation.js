// TikTok Message Automation Script
// This script is injected into the TikTok WebView to automate messaging

(function () {
    var userName = '[UserName]';
    var message = '[Message]';
    var isGroup = '[IsGroup]' === 'true';
    var found = false;
    var chatIndex = 0;
    var chatItems = [];
    var maxScrollAttempts = 50;
    var scrollAttempts = 0;
    var checkedUsernames = {};
    var newItemsFound = 0;
    var resultReported = false;
    var chatsRead = 0;
    var handlesRead = 0;
    var chatsUnreadable = 0;
    var panelDumped = false;
    var NOT_FOUND = 'User not found in chat list';
    var UNREADABLE = 'Could not read who the open chats belong to; TikTok layout may have changed';

    var log = function (msg) {
        if (typeof StreakApp == 'undefined') {
            console.log(msg);
            return;
        }
        StreakApp.log(msg);
    };

    // ── Environment & Diagnostics ────────────────────────────────────────────

    var dumpEnvironment = function () {
        log('=== FULL ENVIRONMENT DUMP ===');
        log('[ENV] User Agent: ' + navigator.userAgent);
        log('[ENV] Platform: ' + navigator.platform);
        log('[ENV] Page URL: ' + window.location.href);
        log('[ENV] Page Title: ' + document.title);
        log('[ENV] Document Ready: ' + document.readyState);
        log('[ENV] Total DOM elements: ' + document.querySelectorAll('*').length);
        log('[ENV] Viewport: ' + window.innerWidth + 'x' + window.innerHeight);
        log('[ENV] Screen: ' + screen.width + 'x' + screen.height);

        log('[DOM] <html>: ' + (document.documentElement ? 'YES' : 'NO'));
        log('[DOM] <body>: ' + (document.body ? 'YES' : 'NO'));
        log('[DOM] Elements with id: ' + document.querySelectorAll('[id]').length);
        log('[DOM] Elements with class: ' + document.querySelectorAll('[class]').length);
        log('[DOM] Elements with data-e2e: ' + document.querySelectorAll('[data-e2e]').length);

        // TikTok-specific structure checks
        log('[TIKTOK] #app: ' + (document.getElementById('app') ? 'YES' : 'NO'));
        log('[TIKTOK] [id*="app"]: ' + document.querySelectorAll('[id*="app"]').length);
        log('[TIKTOK] [class*="messages"]: ' + document.querySelectorAll('[class*="messages"]').length);
        log('[TIKTOK] [class*="Messages"]: ' + document.querySelectorAll('[class*="Messages"]').length);
        log('[TIKTOK] [class*="chat"]: ' + document.querySelectorAll('[class*="chat"]').length);
        log('[TIKTOK] [class*="Chat"]: ' + document.querySelectorAll('[class*="Chat"]').length);
        log('[TIKTOK] [class*="conversation"]: ' + document.querySelectorAll('[class*="conversation"]').length);
        log('[TIKTOK] [class*="Conversation"]: ' + document.querySelectorAll('[class*="Conversation"]').length);
        log('[TIKTOK] [contenteditable]: ' + document.querySelectorAll('[contenteditable]').length);

        // Framework detection
        log('[FRAMEWORK] window.React: ' + (typeof window.React !== 'undefined' ? 'YES' : 'NO'));
        log('[FRAMEWORK] __REACT_DEVTOOLS_GLOBAL_HOOK__: ' + (typeof window.__REACT_DEVTOOLS_GLOBAL_HOOK__ !== 'undefined' ? 'YES' : 'NO'));
        log('[FRAMEWORK] __NEXT_DATA__: ' + (typeof window.__NEXT_DATA__ !== 'undefined' ? 'YES' : 'NO'));

        log('=== END ENVIRONMENT DUMP ===');
    };

    var dumpDataE2eValues = function () {
        var allE2e = document.querySelectorAll('[data-e2e]');
        var uniqueVals = {};
        for (var i = 0; i < allE2e.length; i++) {
            var val = allE2e[i].getAttribute('data-e2e');
            if (val) uniqueVals[val] = true;
        }
        var keys = Object.keys(uniqueVals);
        log('[DATA-E2E] Total elements: ' + allE2e.length + ', Unique values: ' + keys.length);

        var chunk = [];
        for (var j = 0; j < keys.length; j++) {
            chunk.push(keys[j]);
            if (chunk.length >= 15 || j === keys.length - 1) {
                log('[DATA-E2E] ' + chunk.join(', '));
                chunk = [];
            }
        }
    };

    var searchUsernameInDom = function () {
        log('[USERNAME-SEARCH] Hunting for: ' + userName);
        var xpath = "//*[contains(text(), '" + userName + "')]";
        var result = document.evaluate(xpath, document, null, XPathResult.ANY_TYPE, null);
        var node = result.iterateNext();
        var foundNodes = 0;

        while (node && foundNodes < 5) {
            foundNodes++;
            var current = node;
            var path = [];
            var foundE2e = null;

            for (var k = 0; k < 8 && current && current !== document.body; k++) {
                path.unshift(current.tagName);
                if (current.hasAttribute && current.hasAttribute('data-e2e')) {
                    foundE2e = current.getAttribute('data-e2e');
                    break;
                }
                current = current.parentNode;
            }

            if (foundE2e) {
                log('[USERNAME-SEARCH] Found inside data-e2e="' + foundE2e + '" (tags: ' + path.join('>') + ')');
            } else {
                log('[USERNAME-SEARCH] Found text, no data-e2e parent. Tags: ' + path.join('>'));
            }

            node = result.iterateNext();
        }

        if (foundNodes === 0) {
            log('[USERNAME-SEARCH] CRITICAL: "' + userName + '" not found anywhere in DOM!');
        }
    };

    var logChatListState = function (phase) {
        var list = document.querySelector('[data-e2e="dm-new-conversation-list"]');
        var selectors = ["[data-e2e*='dm-new-conversation-item']", "[data-e2e*='chat-list-item']", "[data-e2e*='chat-item']"];
        var counts = [];
        for (var i = 0; i < selectors.length; i++) counts.push(selectors[i] + '=' + document.querySelectorAll(selectors[i]).length);
        var listChildren = list ? list.children.length : -1;
        var listTextLength = list ? (list.innerText || '').length : -1;
        log('[CHAT-DIAG] ' + phase + ' ready=' + document.readyState +
            ' domNodes=' + document.querySelectorAll('*').length +
            ' listPresent=' + !!list + ' listChildren=' + listChildren +
            ' listTextLength=' + listTextLength + ' bodyTextLength=' +
            ((document.body && document.body.innerText) || '').length +
            ' selectors: ' + counts.join('; '));
    };

    var dumpFullDiagnostics = function () {
        dumpEnvironment();
        log('=== PAGE DIAGNOSTICS START ===');
        dumpDataE2eValues();
        logChatListState('full-diagnostics');
        searchUsernameInDom();

        // Log visible body text length to detect empty/blocked pages
        var bodyText = (document.body && document.body.innerText) || '';
        log('[PAGE] Body text length: ' + bodyText.length + ' chars');
        if (bodyText.length < 200) {
            log('[PAGE] Body text (short page): ' + bodyText.substring(0, 200));
        }

        // Check for common TikTok error/block indicators
        var errorIndicators = ['captcha', 'verify', 'blocked', 'suspended', 'error', 'login'];
        for (var i = 0; i < errorIndicators.length; i++) {
            if (bodyText.toLowerCase().indexOf(errorIndicators[i]) !== -1) {
                log('[PAGE] WARNING: Body contains "' + errorIndicators[i] + '"');
            }
        }

        log('=== PAGE DIAGNOSTICS END ===');
    };

    // ── Chat Item Discovery ──────────────────────────────────────────────────

    var findChatItems = function () {
        // Primary: current TikTok DM selector
        var items = document.querySelectorAll("[data-e2e*='dm-new-conversation-item']");
        if (items.length > 0) {
            log('[FIND] Found ' + items.length + ' items via: dm-new-conversation-item');
            return items;
        }

        // Fallback selectors — TikTok periodically renames data-e2e values
        var fallbacks = [
            "[data-e2e*='chat-list-item']",
            "[data-e2e*='chat-item']"
        ];
        for (var i = 0; i < fallbacks.length; i++) {
            try {
                items = document.querySelectorAll(fallbacks[i]);
                if (items.length > 0) {
                    log('[FIND] Found ' + items.length + ' items via fallback: ' + fallbacks[i]);
                    return items;
                }
            } catch (e) { }
        }

        log('[FIND] WARNING: No chat items found with any selector');
        return [];
    };

    var findChatListContainer = function () {
        if (chatItems.length > 0) {
            var parent = chatItems[0].parentElement;
            while (parent && parent !== document.body) {
                if (parent.scrollHeight > parent.clientHeight + 10) {
                    return parent;
                }
                parent = parent.parentElement;
            }
        }
        var candidates = document.querySelectorAll('[class*="ChatList"], [class*="chatList"], [class*="conversation-list"]');
        for (var i = 0; i < candidates.length; i++) {
            if (candidates[i].scrollHeight > candidates[i].clientHeight + 10) {
                return candidates[i];
            }
        }
        return null;
    };

    // ── Scroll & Retry ───────────────────────────────────────────────────────

    var scrollAndRetry = function () {
        scrollAttempts++;
        if (scrollAttempts > maxScrollAttempts) {
            log('[SCROLL] Max scroll attempts reached (' + maxScrollAttempts + ')');
            reportNotFound();
            return;
        }
        var container = findChatListContainer();
        if (!container) {
            log('[SCROLL] No scrollable chat container found');
            reportNotFound();
            return;
        }
        var prevScrollTop = container.scrollTop;
        var prevCount = chatItems.length;
        // Scroll by one viewport height, not to the bottom — TikTok's virtualized
        // list recycles DOM nodes and jumping to scrollHeight skips conversations.
        container.scrollTop += container.clientHeight * 3;
        log('[SCROLL] Scrolling chat list (attempt ' + scrollAttempts + '/' + maxScrollAttempts + ', scrolling by ' + (container.clientHeight * 3) + 'px)...');
        setTimeout(function () {
            logChatListState('after-scroll');
            chatItems = findChatItems();
            log('[SCROLL] After scroll: ' + chatItems.length + ' items, scrollTop: ' + container.scrollTop + ' (was ' + prevScrollTop + ')');

            if (container.scrollTop <= prevScrollTop) {
                log('[SCROLL] Scroll did not move — end of list');
                reportNotFound();
                return;
            }

            // After scrolling, clicking items near the top scrolls the sidebar
            // back up, undoing our scroll. Only check items from the lower portion
            // of the list where new content from the scroll appears.
            // Use max(0, prevCount - 5) to catch a few overlapping items for safety.
            var startFrom = Math.max(0, prevCount - 15);
            newItemsFound = 0;
            log('[SCROLL] Scanning from item ' + (startFrom + 1) + '/' + chatItems.length + ' (known: ' + Object.keys(checkedUsernames).length + ' users)');
            chatIndex = startFrom;
            checkNextChat();
        }, 2000);
    };

    // ── Recipient Detection ──────────────────────────────────────────────────
    //
    // Two inbox layouts are supported:
    //  - older: a chat header ([data-e2e="chat-header"] or a "ChatHeader" class)
    //    that links to the profile of the other person;
    //  - newer (Dec 2026): a panel [data-e2e="dm-new-chatbox"] that shows the
    //    @username in [data-e2e="chat-uniqueid"] and the name in
    //    [data-e2e="dm-new-chat-nickname"], with no chat header and no link.
    // The recipient is only ever read from those places. Profile links in the
    // messages, the chat list or the menus belong to other people.

    var HANDLE_SELECTOR = '[data-e2e="chat-uniqueid"], [data-e2e="dm-new-chat-uniqueid"]';
    var TITLE_SELECTOR = '[data-e2e="dm-new-chat-nickname"], [data-e2e="chat-nickname"]';
    var NOT_HEADER = '[data-e2e*="conversation-item"], [data-e2e*="conversation-list"], [data-e2e*="chat-list"], ' +
        '[data-e2e*="message-list"], [data-e2e*="chat-item"], [data-e2e^="inbox-"], nav, [role="navigation"], [contenteditable]';

    var findChatBox = function () {
        return document.querySelector('[data-e2e="dm-new-chatbox"]');
    };

    var findChatHeader = function () {
        var root = findChatBox() || document;
        return root.querySelector('[data-e2e="chat-header"]') ||
            root.querySelector('[data-e2e="dm-new-conversation-header"]') ||
            root.querySelector('[class*="ChatHeader"]') ||
            root.querySelector('[class*="chatHeader"]');
    };

    var cleanName = function (value) {
        return String(value || '').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
    };

    var handleFromText = function (value) {
        var first = cleanName(value).replace(/^@/, '').split(' ')[0];
        return /^[\w.]+$/.test(first) ? first : '';
    };

    // Returns { handle, title }. The handle is empty for a group, for a chat that
    // is still loading, and whenever the page shows two different ones.
    var readOpenChat = function () {
        var box = findChatBox();
        var header = findChatHeader();
        var handles = {};
        var i;

        var marked = (box || document).querySelectorAll(HANDLE_SELECTOR);
        for (i = 0; i < marked.length; i++) {
            if (marked[i].closest(NOT_HEADER)) continue;
            var shown = handleFromText(marked[i].textContent);
            if (shown) handles[shown.toLowerCase()] = shown;
        }

        var links = header ? header.querySelectorAll('a[href*="/@"]') : [];
        for (i = 0; i < links.length; i++) {
            var match = (links[i].getAttribute('href') || '').match(/\/@([^\/?#]+)/);
            if (match) handles[match[1].toLowerCase()] = match[1];
        }

        var titleEl = null;
        var titles = (box || document).querySelectorAll(TITLE_SELECTOR);
        for (i = 0; i < titles.length && !titleEl; i++) {
            if (!titles[i].closest(NOT_HEADER)) titleEl = titles[i];
        }

        var keys = Object.keys(handles);
        if (keys.length > 1) {
            log('[HEADER] ' + keys.length + ' different usernames in the open chat, refusing to choose');
        }
        return {
            handle: keys.length === 1 ? handles[keys[0]] : '',
            ambiguous: keys.length > 1,
            title: titleEl ? cleanName(titleEl.textContent) : ''
        };
    };

    var findCurrentChatUsername = function () {
        var handle = readOpenChat().handle;
        if (!handle) log('[HEADER] Could not verify recipient from the open chat');
        return handle;
    };

    var isTargetUser = function (currentName) {
        if (!currentName || !userName) return false;
        if (isGroup) {
            // Substring match for group names (may contain emoji/extra text)
            return currentName.toLowerCase().trim().indexOf(userName.toLowerCase().trim()) !== -1;
        }
        return currentName.toLowerCase().trim() === userName.toLowerCase().trim();
    };

    // Name of the open group, or '' when the open chat is a DM (it shows a @username).
    var findCurrentChatName = function () {
        var chat = readOpenChat();
        if (chat.handle || chat.ambiguous) {
            log('[HEADER] Detected as DM (has a username)');
            return '';
        }
        if (chat.title) {
            log('[HEADER] Detected as GROUP (name without a username)');
            return chat.title;
        }

        var header = findChatHeader();
        if (!header) {
            log('[HEADER] No chat header found');
            return '';
        }
        log('[HEADER] Treating as potential group (no profile link)');
        return cleanName(header.textContent);
    };

    var isTargetChatOpen = function () {
        return isTargetUser(isGroup ? findCurrentChatName() : findCurrentChatUsername());
    };

    // Structure only: tag names, data-e2e values and class names, never any text.
    var dumpChatPanelOnce = function () {
        if (panelDumped) return;
        panelDumped = true;
        var path = function (el) {
            var parts = [];
            for (var k = 0; el && el !== document.body && k < 8; k++, el = el.parentElement) {
                var e2e = el.getAttribute('data-e2e');
                var cls = (el.getAttribute('class') || '').split(' ')[0].substring(0, 40);
                parts.push(el.tagName.toLowerCase() + (e2e ? '[' + e2e + ']' : '') + (cls ? '.' + cls : ''));
            }
            return parts.join(' < ');
        };
        log('=== OPEN CHAT STRUCTURE START ===');
        dumpDataE2eValues();
        var probes = ['[data-e2e="dm-new-chatbox"]', HANDLE_SELECTOR, TITLE_SELECTOR, '[class*="Header"]',
            '[data-e2e*="chat-item"]', '[contenteditable="true"]'];
        for (var i = 0; i < probes.length; i++) {
            var hits = document.querySelectorAll(probes[i]);
            log('[PANEL] ' + probes[i] + ' = ' + hits.length + (hits.length ? ' :: ' + path(hits[0]) : ''));
        }
        log('=== OPEN CHAT STRUCTURE END ===');
    };

    // Clicks a conversation and waits until the panel shows it, instead of a fixed
    // delay: a slow page would otherwise be read while it still shows the last chat.
    var openChat = function (item, done) {
        var pollMs = 200;
        var minMs = 600;
        var maxMs = 3000;
        var signature = function (chat) { return chat.handle.toLowerCase() + '|' + chat.title; };
        var rowTitleEl = item.querySelector('[data-e2e="dm-new-conversation-nickname"]');
        var rowTitle = rowTitleEl ? cleanName(rowTitleEl.textContent) : '';
        var before = signature(readOpenChat());
        var clicks = 0;

        var clickAndWait = function () {
            clicks++;
            item.click();
            var startedAt = Date.now();
            var last = null;
            var poll = function () {
                if (resultReported) return;
                var chat = readOpenChat();
                var now = signature(chat);
                var elapsed = Date.now() - startedAt;
                var sameName = !rowTitle || !chat.title || rowTitle === chat.title;
                // A missing username means a group or a chat still loading: wait the full time.
                if (elapsed >= minMs && chat.handle && sameName && now !== before && now === last) {
                    done(chat);
                    return;
                }
                if (elapsed >= maxMs) {
                    if (now === before && !sameName && clicks < 2 && item.isConnected) {
                        log('[CHAT] The chat did not change after the click, clicking once more');
                        clickAndWait();
                        return;
                    }
                    done(chat);
                    return;
                }
                last = now;
                setTimeout(poll, pollMs);
            };
            setTimeout(poll, pollMs);
        };
        clickAndWait();
    };

    // ── Message Input & Sending ──────────────────────────────────────────────

    var findMessageInput = function () {
        var selectors = [
            '[class*="DraftEditor-editorContainer"] [contenteditable="true"]',
            '[class*="DraftEditor-root"] [contenteditable="true"]',
            '[data-e2e*="message-input"] [contenteditable="true"]',
            '[role="textbox"][contenteditable="true"]',
            'div[contenteditable="true"]'
        ];
        var root = findChatBox() || document;
        for (var i = 0; i < selectors.length; i++) {
            var candidates = root.querySelectorAll(selectors[i]);
            for (var j = 0; j < candidates.length; j++) {
                var el = candidates[j];
                if (el.getClientRects().length === 0 || el.getAttribute('aria-disabled') === 'true') continue;
                if (el.closest('nav, [role="navigation"], [data-e2e*="conversation-item"], [data-e2e*="chat-list"]')) continue;
                log('[EDITOR] Using selector ' + selectors[i]);
                return el;
            }
        }
        log('[EDITOR] No visible chat input matched known selectors');
        return null;
    };

        var findDraftEditor = function (messageInput) {
        var key = Object.keys(messageInput).find(function (k) {
            return k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$');
        });

        if (!key) {
            log('[DRAFT] React fiber not found on input element');
            return null;
        }

        log('[DRAFT] Found React fiber key: ' + key.substring(0, 20) + '...');
        var fiber = messageInput[key];
        var current = fiber;
        var depth = 0;

        while (current) {
            depth++;
            if (current.stateNode && current.stateNode.editor) {
                log('[DRAFT] Found Draft.js editor at fiber depth ' + depth);
                return current.stateNode;
            }
            current = current.return;
        }

        log('[DRAFT] Draft editor instance not found (walked ' + depth + ' fiber nodes)');
        return null;
    };

    var typeMessage = function (messageInput, callback) {
        log('[TYPE] Starting typeMessage...');

        var draftEditor = findDraftEditor(messageInput);

        if (draftEditor) {
            log('[TYPE] Using Draft.js _onPaste method');

            draftEditor.focus();

            setTimeout(function () {
                var dataTransfer = new DataTransfer();
                dataTransfer.setData('text/plain', message);

                var pasteEvent = new ClipboardEvent('paste', {
                    bubbles: true,
                    cancelable: true,
                    clipboardData: dataTransfer
                });

                try {
                    draftEditor._onPaste(pasteEvent);
                    log('[TYPE] _onPaste called successfully');
                } catch (e) {
                    log('[TYPE] _onPaste error: ' + e.message);
                }

                setTimeout(function () {
                    var content = messageInput.textContent || '';
                    log('[TYPE] Content after _onPaste: "' + content.substring(0, 50) + '" (len=' + content.length + ')');
                    callback();
                }, 300);
            }, 200);
        } else {
            log('[TYPE] Draft.js not found, falling back to execCommand');

            messageInput.click();
            messageInput.focus();

            setTimeout(function () {
                var selection = window.getSelection();
                var range = document.createRange();
                range.selectNodeContents(messageInput);
                range.collapse(false);
                selection.removeAllRanges();
                selection.addRange(range);

                document.execCommand('insertText', false, message);
                var content = messageInput.textContent || '';
                log('[TYPE] Content after execCommand: "' + content.substring(0, 50) + '" (len=' + content.length + ')');

                setTimeout(callback, 300);
            }, 200);
        }
    };

    var normalizeMessageText = function (value) {
        return String(value || '').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
    };

    var countRenderedMessageMatches = function () {
        var wanted = normalizeMessageText(message);
        if (!wanted) return 0;
        var nodes = document.querySelectorAll('p, span, [data-e2e*="message-text"], [data-e2e*="msg-text"], [class*="MessageText"], [class*="message-text"], [class*="Bubble"], [class*="bubble"]');
        var count = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (el.closest('[contenteditable], [data-e2e*="conversation-item"], [data-e2e*="chat-list"], nav, [role="navigation"]')) continue;
            if (normalizeMessageText(el.textContent) !== wanted) continue;
            var descendants = el.querySelectorAll('span, p, [data-e2e*="message-text"], [class*="Bubble"], [class*="bubble"]');
            var innerSame = false;
            for (var j = 0; j < descendants.length; j++) {
                if (normalizeMessageText(descendants[j].textContent) === wanted) {
                    innerSame = true;
                    break;
                }
            }
            if (!innerSame) count++;
        }
        return count;
    };

    // Only inspect active notifications, never old chat history containing similar text.
    var detectRateLimitNotice = function () {
        var nodes = document.querySelectorAll('[role="alert"], [aria-live="assertive"], [data-e2e*="toast"], [class*="Toast"], [class*="toast"], [role="dialog"]');
        var pattern = /too many (messages|requests)|send(ing)? (messages )?too (fast|frequently)|try again later|rate limit|message limit|temporarily (blocked|restricted)|muitas (mensagens|tentativas)|tente novamente mais tarde|limite de mensagens/i;
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i].getClientRects().length && pattern.test((nodes[i].innerText || nodes[i].textContent || '').slice(0, 500))) {
                log('[LIMIT] Sending restriction notice detected');
                return true;
            }
        }
        return false;
    };

    var findSendButton = function (messageInput) {
        // Explicit text-send controls only: TikTok's dm-new-media-btn is NOT
        // the send button. Never fall back to any [data-e2e*="send"] or a
        // generic submit control, which may point to unrelated actions.
        var selectors = [
            '[data-e2e="dm-new-send-btn"]',
            '[data-e2e="message-send"]',
            '[data-e2e="send-button"]',
            '[data-e2e="chat-send-button"]'
        ];
        var forbidden = /media|attachment|sticker|emoji|gif|gift|upload/i;
        for (var scope = messageInput.parentElement, depth = 0; scope && depth < 7; scope = scope.parentElement, depth++) {
            for (var i = 0; i < selectors.length; i++) {
                var candidates = scope.querySelectorAll(selectors[i]);
                for (var j = 0; j < candidates.length; j++) {
                    var btn = candidates[j];
                    var actionId = btn.getAttribute('data-e2e') || '';
                    var label = btn.getAttribute('aria-label') || '';
                    if (forbidden.test(actionId) || forbidden.test(label) ||
                        btn.getClientRects().length === 0 || btn.disabled ||
                        btn.getAttribute('aria-disabled') === 'true' ||
                        btn.closest('[contenteditable]')) continue;
                    log('[SEND] Verified text-send control: ' + actionId);
                    return btn;
                }
            }
        }

        // Diagnostics only. Avoid logging message contents or account cookies.
        var nearby = messageInput.parentElement;
        if (nearby && nearby.parentElement) nearby = nearby.parentElement;
        var controls = nearby ? nearby.querySelectorAll('[data-e2e*="btn"], [data-e2e*="send"]') : [];
        var names = [];
        for (var k = 0; k < controls.length && names.length < 12; k++) {
            var name = controls[k].getAttribute('data-e2e') || '';
            if (name && names.indexOf(name) < 0) names.push(name);
        }
        log('[SEND] Text-send control not found; nearby data-e2e: ' + names.join(', '));
        return null;
    };

    // The send control only appears once TikTok has noticed the typed text.
    var waitForSendButton = function (messageInput, done) {
        var tries = 0;
        var look = function () {
            if (resultReported) return;
            tries++;
            var btn = findSendButton(messageInput);
            if (btn || tries >= 6) {
                done(btn);
                return;
            }
            setTimeout(look, 500);
        };
        look();
    };

    var pressSend = function (btn) {
        // Some TikTok controls are SVG nodes: they have dispatchEvent but no
        // HTMLElement.click() method. Dispatch a bubbling click on the verified
        // text-send control; never fall back to media/attachment controls.
        log('[SEND] Control tag=' + btn.tagName + ', nativeClick=' + (typeof btn.click));
        if (typeof btn.click === 'function') {
            btn.click();
        } else {
            var event = new MouseEvent('click', {
                bubbles: true,
                cancelable: true,
                view: window
            });
            var accepted = btn.dispatchEvent(event);
            log('[SEND] Dispatched bubbling click on text-send control; defaultNotCanceled=' + accepted);
        }
    };

        var reportSuccess = function () {
        if (resultReported) return;
        resultReported = true;
        log('[RESULT] UI confirmed; server delivery not guaranteed');
        if (typeof StreakApp !== 'undefined') StreakApp.onMessageSent(userName, true, '', '[AttemptId]');
    };

    var reportError = function (errorMessage) {
        if (resultReported) return;
        resultReported = true;
        log('[RESULT] FAIL — ' + errorMessage);
        if (typeof StreakApp !== 'undefined') StreakApp.onMessageSent(userName, false, errorMessage, '[AttemptId]');
    };

    // "Not found" is only claimed when the chats could be read. Otherwise the page
    // changed, and going on to the next friend would fail in the same way.
    var reportNotFound = function () {
        var readable = isGroup ? chatsRead : handlesRead;
        log('[SCAN] Chats read: ' + chatsRead + ', with a username: ' + handlesRead + ', unreadable: ' + chatsUnreadable);
        if (readable === 0) {
            dumpChatPanelOnce();
            reportError(UNREADABLE);
            return;
        }
        reportError(NOT_FOUND);
    };

    var verifySend = function (messageInput, baseline) {
        var checks = 0;
        var maxChecks = 20;
        var check = function () {
            if (resultReported) return;
            if (detectRateLimitNotice()) {
                reportError('TikTok rate limit detected; automation paused');
                return;
            }
            checks++;
            var emptied = normalizeMessageText(messageInput.textContent) === '';
            var shownInChat = countRenderedMessageMatches() > baseline;
            if (emptied && shownInChat) {
                reportSuccess();
                return;
            }
            if (checks >= maxChecks) {
                log('[VERIFY] No confirmed new message: editorEmpty=' + emptied + ', rendered=' + shownInChat);
                reportError('Send not confirmed; check TikTok before retrying');
                return;
            }
            setTimeout(check, 500);
        };
        setTimeout(check, 500);
    };

    // ── Chat Processing ──────────────────────────────────────────────────────

    // The name of a chat can show before its message box does: give the box up to 5s.
    var sendMessageViaButton = function () {
        var tries = 0;
        var look = function () {
            if (resultReported) return;
            tries++;
            var messageInput = findMessageInput();
            if (messageInput) {
                typeAndSend(messageInput);
                return;
            }
            if (tries >= 10) {
                log('[CHAT] Message input NOT found on page');
                dumpChatPanelOnce();
                reportError('Message input not found');
                return;
            }
            setTimeout(look, 500);
        };
        setTimeout(look, 500);
    };

    var typeAndSend = function (messageInput) {

        if (detectRateLimitNotice()) {
            reportError('TikTok rate limit detected; automation paused');
            return;
        }
        log('[CHAT] Found message input, typing...');
        typeMessage(messageInput, function () {
            if (resultReported) return;
            if (detectRateLimitNotice()) {
                reportError('TikTok rate limit detected; automation paused');
                return;
            }
            var expected = normalizeMessageText(message);
            var actual = normalizeMessageText(messageInput.textContent);
            if (!expected || actual !== expected) {
                log('[TYPE] Message content did not match expected text (expected length ' + expected.length + ', actual length ' + actual.length + ')');
                reportError('Message was not correctly entered in the editor');
                return;
            }

            waitForSendButton(messageInput, function (btn) {
                if (!btn) {
                    reportError('Send button not found; TikTok layout may have changed');
                    return;
                }
                // Last look at who the open chat belongs to, right before the only click that sends.
                if (!isTargetChatOpen()) {
                    reportError('Open chat changed before sending; nothing was sent');
                    return;
                }
                var baseline = countRenderedMessageMatches();
                try {
                    pressSend(btn);
                    verifySend(messageInput, baseline);
                } catch (e) {
                    reportError('Send control failed: ' + e.message);
                }
            });
        });
    };

    var checkNextChat = function () {
        if (found || chatIndex >= chatItems.length) {
            if (!found) {
                log('[CHAT] Exhausted ' + chatItems.length + ' visible items (' + newItemsFound + ' new), trying scroll...');
                scrollAndRetry();
            }
            return;
        }

        var chatItem = chatItems[chatIndex];

        // Optimization: Detect type from list item before clicking to avoid unnecessary loads
        var itemAvatars = chatItem.querySelectorAll('img');
        var itemLinks = chatItem.querySelectorAll('a[href*="/@"]');

        if (isGroup) {
            // If searching for a group, but the list item has a clear profile link, it's a DM
            if (itemLinks.length > 0) {
                log('[CHAT] Item ' + (chatIndex + 1) + ' has profile link, skipping DM...');
                chatIndex++;
                setTimeout(checkNextChat, 10);
                return;
            }
        } else {
            // DM mode only pre-click optimization
            for (var i = 0; i < itemLinks.length; i++) {
                var href = itemLinks[i].getAttribute('href') || '';
                var match = href.match(/\/@([^\/]+)/);
                if (match && match[1]) {
                    var inlineUsername = match[1].toLowerCase().trim();
                    if (checkedUsernames[inlineUsername]) {
                        chatIndex++;
                        setTimeout(checkNextChat, 10);
                        return;
                    }
                    if (isTargetUser(match[1])) {
                        log('[CHAT] MATCH — Found @' + match[1] + ' in item ' + (chatIndex + 1) + ' (pre-click)');
                        found = true;
                        openChat(chatItem, function (chat) {
                            if (!isTargetUser(chat.handle)) {
                                reportError('Chat did not open for the selected user');
                                return;
                            }
                            sendMessageViaButton();
                        });
                        return;
                    }
                    break;
                }
            }
        }

        log('[CHAT] Clicking item ' + (chatIndex + 1) + '/' + chatItems.length);
        openChat(chatItem, function (chat) {
            if (chat.handle || chat.title) {
                chatsRead++;
                if (chat.handle) handlesRead++;
            } else {
                chatsUnreadable++;
                dumpChatPanelOnce();
                // Five chats in a row with nothing to read: the layout changed, stop clicking.
                if (chatsRead === 0 && chatsUnreadable >= 5 && !findChatHeader()) {
                    reportNotFound();
                    return;
                }
            }

            var currentName;
            if (isGroup) {
                // Group mode: get header text, skip DMs (which have profile links)
                currentName = findCurrentChatName();
                if (currentName) {
                    log('[CHAT] Current chat: "' + currentName.substring(0, 50) + '" (group target: "' + userName + '")');
                } else {
                    // Has a profile link — this is a DM, skip it
                    var dmUser = findCurrentChatUsername();
                    log('[CHAT] Skipping DM: @' + dmUser);
                    if (dmUser) checkedUsernames[dmUser.toLowerCase()] = true;
                    chatIndex++;
                    checkNextChat();
                    return;
                }
            } else {
                // DM mode: get username from header
                currentName = findCurrentChatUsername();
                log('[CHAT] Current chat username: "' + currentName + '" (target: "' + userName + '")');
            }

            var nameKey = currentName ? currentName.toLowerCase().trim() : '';

            if (nameKey && checkedUsernames[nameKey]) {
                chatIndex++;
                checkNextChat();
                return;
            }

            if (nameKey) {
                checkedUsernames[nameKey] = true;
                newItemsFound++;
            }

            if (isTargetUser(currentName)) {
                found = true;
                log('[CHAT] MATCH — Found ' + (isGroup ? 'group' : 'target user') + ': "' + currentName + '"');
                sendMessageViaButton();
                return;
            }

            chatIndex++;
            checkNextChat();
        });
    };

    // ── Initialization with Checkpoint Retries ───────────────────────────────

    var init = function () {
        try {
            if (userName.startsWith('@')) {
                userName = userName.substring(1);
            }

            log('[INIT] Starting automation initialization...');
            dumpEnvironment();
            log('[INIT] Target user: ' + userName);

            // Pre-check: if the target chat is already open (e.g. when re-injecting between friends)
            var preCheckName = isGroup ? '' : readOpenChat().handle;
            if (preCheckName && isTargetUser(preCheckName)) {
                log('[INIT] Target chat already open: ' + preCheckName);
                found = true;
                sendMessageViaButton();
                return;
            }

            // The previous friend's search may have left the list scrolled down.
            var startFromTop = function () {
                var container = findChatListContainer();
                if (!container || container.scrollTop === 0) {
                    checkNextChat();
                    return;
                }
                container.scrollTop = 0;
                setTimeout(function () {
                    chatItems = findChatItems();
                    checkNextChat();
                }, 1000);
            };

            // Wait for actual conversation items, not just document.readyState=complete.
            // A TikTok SPA can render the shell and conversation container much earlier
            // than its asynchronous conversation data.
            var startedAt = Date.now();
            var maxWaitMs = 60000;
            var pollMs = 3000;
            var pollCount = 0;
            var waitForChats = function () {
                if (resultReported || found) return;
                pollCount++;
                var elapsed = Date.now() - startedAt;
                log('[LOAD-WAIT] Poll ' + pollCount + ', elapsed=' + elapsed + 'ms');
                logChatListState('load-wait-' + pollCount);
                chatItems = findChatItems();
                if (chatItems.length > 0) {
                    log('[LOAD-WAIT] Ready: ' + chatItems.length + ' chat items after ' + elapsed + 'ms');
                    startFromTop();
                    return;
                }
                if (pollCount === 1 || pollCount % 5 === 0) {
                    dumpFullDiagnostics();
                }
                if (elapsed >= maxWaitMs) {
                    log('[LOAD-WAIT] Timed out: no rendered conversation items after ' + elapsed + 'ms');
                    reportError('Conversation list did not load within 60 seconds');
                    return;
                }
                setTimeout(waitForChats, pollMs);
            };
            log('[INIT] Waiting up to 60s for rendered chat items (3s polling)...');
            setTimeout(waitForChats, pollMs);

        } catch (e) {
            log('[INIT] EXCEPTION: ' + e.message);
            reportError('Error: ' + e.message);
        }
    };

    // Start the automation
    init();
})();