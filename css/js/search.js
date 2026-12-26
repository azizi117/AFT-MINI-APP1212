import { supabase, showToast } from "./config.js";

let searchTimer = null;
let currentSearch = "";
let activeSearchType = "all";

const searchCache = new Map();

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function getAvatar(profile) {
    return profile?.avatar_url ||
        "https://placehold.co/100x100/171717/d4af37?text=H";
}

function renderUserResult(user) {
    return `
        <article class="search-user-item"
                 data-user-id="${escapeHTML(user.id)}">

            <img class="search-user-avatar"
                 src="${escapeHTML(getAvatar(user))}"
                 alt=""
                 onerror="this.src='https://placehold.co/100x100/171717/d4af37?text=H'">

            <div class="search-user-info">
                <strong>${escapeHTML(user.full_name || user.username || "کاربر")}</strong>
                <span>@${escapeHTML(user.username || "user")}</span>
                ${user.bio ? `<small>${escapeHTML(user.bio)}</small>` : ""}
            </div>

            ${user.is_verified ? `<span class="verified-badge">✓</span>` : ""}
        </article>
    `;
}

function renderPostResult(post) {
    const profile = post.profiles || {};
    const content = post.content || "بدون متن";

    return `
        <article class="search-post-item"
                 data-post-id="${escapeHTML(post.id)}">

            <div class="search-post-header">
                <img src="${escapeHTML(getAvatar(profile))}"
                     alt=""
                     onerror="this.src='https://placehold.co/100x100/171717/d4af37?text=H'">

                <div>
                    <strong>${escapeHTML(profile.username || "کاربر")}</strong>
                    <small>${escapeHTML(profile.full_name || "")}</small>
                </div>
            </div>

            <p>${escapeHTML(content)}</p>

            ${post.media_url ? `
                <div class="search-post-media">
                    ${post.media_type === "video" ? `
                        <video src="${escapeHTML(post.media_url)}"
                               controls
                               preload="metadata"></video>
                    ` : `
                        <img src="${escapeHTML(post.media_url)}"
                             alt="تصویر پست"
                             loading="lazy">
                    `}
                </div>
            ` : ""}
        </article>
    `;
}

function showSearchMessage(message) {
    const results = document.getElementById("searchResults");

    if (!results) return;

    results.innerHTML = `
        <div class="empty-state">
            <div class="empty-state-icon">🔎</div>
            <p>${escapeHTML(message)}</p>
        </div>
    `;
}

function getSearchInput() {
    return document.getElementById("searchInput");
}

export async function searchUsers(query) {
    const term = query.trim();

    if (term.length < 2) return [];

    const { data, error } = await supabase
        .from("profiles")
        .select("id,username,full_name,bio,avatar_url,is_verified")
        .or(`username.ilike.%${term}%,full_name.ilike.%${term}%`)
        .limit(30);

    if (error) {
        console.error("User search error:", error);
        return [];
    }

    return data || [];
}

export async function searchPosts(query) {
    const term = query.trim();

    if (term.length < 2) return [];

    const { data, error } = await supabase
        .from("posts")
        .select(`
            id,
            user_id,
            content,
            media_url,
            media_type,
            created_at,
            profiles:user_id (
                id,
                username,
                full_name,
                avatar_url
            )
        `)
        .ilike("content", `%${term}%`)
        .order("created_at", { ascending: false })
        .limit(30);

    if (error) {
        console.error("Post search error:", error);
        return [];
    }

    return data || [];
}

export async function performSearch(query = currentSearch) {
    const term = query.trim();

    currentSearch = term;

    if (term.length < 2) {
        showSearchMessage("برای جست‌وجو حداقل دو حرف وارد کن.");
        return;
    }

    const results = document.getElementById("searchResults");

    if (!results) return;

    results.innerHTML = `
        <div class="search-loading">
            <div class="loading-spinner"></div>
            <p>در حال جست‌وجو...</p>
        </div>
    `;

    const cacheKey = `${activeSearchType}:${term.toLowerCase()}`;

    let users = [];
    let posts = [];

    if (searchCache.has(cacheKey)) {
        const cached = searchCache.get(cacheKey);
        users = cached.users;
        posts = cached.posts;
    } else {
        if (activeSearchType === "all" || activeSearchType === "users") {
            users = await searchUsers(term);
        }

        if (activeSearchType === "all" || activeSearchType === "posts") {
            posts = await searchPosts(term);
        }

        searchCache.set(cacheKey, { users, posts });

        if (searchCache.size > 50) {
            const firstKey = searchCache.keys().next().value;
            searchCache.delete(firstKey);
        }
    }

    if (currentSearch !== term) return;

    const userHTML = users.length
        ? users.map(renderUserResult).join("")
        : "";

    const postHTML = posts.length
        ? posts.map(renderPostResult).join("")
        : "";

    if (!userHTML && !postHTML) {
        showSearchMessage("نتیجه‌ای پیدا نشد.");
        return;
    }

    results.innerHTML = `
        ${userHTML ? `
            <section class="search-section">
                <h3>👥 کاربران</h3>
                <div class="search-users-list">
                    ${userHTML}
                </div>
            </section>
        ` : ""}

        ${postHTML ? `
            <section class="search-section">
                <h3>📝 پست‌ها</h3>
                <div class="search-posts-list">
                    ${postHTML}
                </div>
            </section>
        ` : ""}
    `;

    attachSearchResultEvents();
}

function attachSearchResultEvents() {
    const results = document.getElementById("searchResults");

    if (!results) return;

    results.querySelectorAll(".search-user-item").forEach(item => {
        item.addEventListener("click", () => {
            const userId = item.dataset.userId;

            document.dispatchEvent(
                new CustomEvent("openprofile", {
                    detail: { userId }
                })
            );
        });
    });

    results.querySelectorAll(".search-post-item").forEach(item => {
        item.addEventListener("click", () => {
            const postId = item.dataset.postId;

            document.dispatchEvent(
                new CustomEvent("openpost", {
                    detail: { postId }
                })
            );
        });
    });
}

export function setSearchType(type) {
    if (!["all", "users", "posts"].includes(type)) return;

    activeSearchType = type;
    searchCache.clear();

    if (currentSearch) {
        performSearch(currentSearch);
    }
}

export function clearSearch() {
    clearTimeout(searchTimer);

    currentSearch = "";

    const input = getSearchInput();

    if (input) input.value = "";

    showSearchMessage("نام کاربر یا موضوع موردنظر را جست‌وجو کن.");
}

export function initSearch() {
    const input = getSearchInput();

    if (!input) return;

    input.addEventListener("input", event => {
        const value = event.target.value;

        clearTimeout(searchTimer);

        searchTimer = setTimeout(() => {
            performSearch(value);
        }, 450);
    });

    const clearButton = document.getElementById("clearSearch");

    if (clearButton) {
        clearButton.addEventListener("click", clearSearch);
    }

    document.querySelectorAll("[data-search-type]").forEach(button => {
        button.addEventListener("click", () => {
            document.querySelectorAll("[data-search-type]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");

            setSearchType(button.dataset.searchType);
        });
    });

    showSearchMessage("نام کاربر یا موضوع موردنظر را جست‌وجو کن.");
}
