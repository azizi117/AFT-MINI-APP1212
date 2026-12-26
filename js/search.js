import { supabase, showToast } from "./config.js";

let searchTimer = null;
let currentSearch = "";
let activeSearchType = "all";
let searchRequestId = 0;

const searchCache = new Map();

const AVATAR_FALLBACK =
    "https://placehold.co/100x100/171717/d4af37?text=H";

function getElement(...ids) {
    for (const id of ids) {
        const element = document.getElementById(id);
        if (element) return element;
    }
    return null;
}

function getSearchInput() {
    return getElement("exploreSearch", "searchInput");
}

function getSearchResults() {
    return getElement("exploreResults", "searchResults");
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function safeURL(value) {
    if (!value) return "";

    try {
        const url = new URL(value, window.location.origin);

        if (
            url.protocol !== "https:" &&
            url.protocol !== "http:"
        ) {
            return "";
        }

        return url.href;
    } catch {
        return "";
    }
}

function getAvatar(profile) {
    return safeURL(profile?.avatar_url) || AVATAR_FALLBACK;
}

function showSearchMessage(message) {
    const results = getSearchResults();
    if (!results) return;

    results.replaceChildren();

    const box = document.createElement("div");
    box.className = "empty-state";

    const icon = document.createElement("div");
    icon.className = "empty-state-icon";
    icon.textContent = "🔎";

    const text = document.createElement("p");
    text.textContent = message;

    box.append(icon, text);
    results.appendChild(box);
}

function showLoading() {
    const results = getSearchResults();
    if (!results) return;

    results.innerHTML = `
        <div class="search-loading">
            <div class="loading-spinner"></div>
            <p>در حال جست‌وجو...</p>
        </div>
    `;
}

export async function searchUsers(query) {
    const term = String(query || "").trim();

    if (term.length < 2) return [];

    const safeTerm = term
        .replace(/[,%()]/g, " ")
        .trim();

    if (!safeTerm) return [];

    const { data, error } = await supabase
        .from("profiles")
        .select(`
            id,
            username,
            full_name,
            bio,
            avatar_url,
            is_verified
        `)
        .or(
            `username.ilike.%${safeTerm}%,full_name.ilike.%${safeTerm}%`
        )
        .limit(30);

    if (error) {
        console.error("Search users error:", error);
        return [];
    }

    return data || [];
}

export async function searchPosts(query) {
    const term = String(query || "").trim();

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
        console.error("Search posts error:", error);
        return [];
    }

    return data || [];
}

function renderUserResult(user) {
    const article = document.createElement("article");

    article.className = "search-user-item";
    article.dataset.userId = user.id;

    const avatar = document.createElement("img");
    avatar.className = "search-user-avatar";
    avatar.src = getAvatar(user);
    avatar.alt = "";
    avatar.loading = "lazy";

    avatar.onerror = () => {
        avatar.src = AVATAR_FALLBACK;
    };

    const info = document.createElement("div");
    info.className = "search-user-info";

    const name = document.createElement("strong");
    name.textContent =
        user.full_name || user.username || "کاربر";

    const username = document.createElement("span");
    username.textContent = "@" + (user.username || "user");

    info.append(name, username);

    if (user.bio) {
        const bio = document.createElement("small");
        bio.textContent = user.bio;
        info.appendChild(bio);
    }

    article.append(avatar, info);

    if (user.is_verified) {
        const verified = document.createElement("span");
        verified.className = "verified-badge";
        verified.textContent = "✓";
        article.appendChild(verified);
    }

    return article;
}

function renderPostResult(post) {
    const article = document.createElement("article");

    article.className = "search-post-item";
    article.dataset.postId = post.id;

    const profile = post.profiles || {};

    const header = document.createElement("div");
    header.className = "search-post-header";

    const avatar = document.createElement("img");
    avatar.src = getAvatar(profile);
    avatar.alt = "";
    avatar.loading = "lazy";

    avatar.onerror = () => {
        avatar.src = AVATAR_FALLBACK;
    };

    const userInfo = document.createElement("div");

    const username = document.createElement("strong");
    username.textContent =
        profile.username || "کاربر";

    const fullname = document.createElement("small");
    fullname.textContent =
        profile.full_name || "";

    userInfo.append(username, fullname);
    header.append(avatar, userInfo);

    const content = document.createElement("p");
    content.textContent = post.content || "بدون متن";

    article.append(header, content);

    const mediaURL = safeURL(post.media_url);

    if (mediaURL) {
        const mediaBox = document.createElement("div");
        mediaBox.className = "search-post-media";

        if (post.media_type === "video") {
            const video = document.createElement("video");

            video.src = mediaURL;
            video.controls = true;
            video.preload = "metadata";

            mediaBox.appendChild(video);
        } else {
            const image = document.createElement("img");

            image.src = mediaURL;
            image.alt = "تصویر پست";
            image.loading = "lazy";

            mediaBox.appendChild(image);
        }

        article.appendChild(mediaBox);
    }

    return article;
}

function attachSearchResultEvents() {
    const results = getSearchResults();

    if (!results) return;

    results.querySelectorAll(".search-user-item")
        .forEach(item => {
            item.addEventListener("click", () => {
                document.dispatchEvent(
                    new CustomEvent("openprofile", {
                        detail: {
                            userId: item.dataset.userId
                        }
                    })
                );
            });
        });

    results.querySelectorAll(".search-post-item")
        .forEach(item => {
            item.addEventListener("click", event => {
                if (
                    event.target.closest("video") ||
                    event.target.closest("button")
                ) {
                    return;
                }

                document.dispatchEvent(
                    new CustomEvent("openpost", {
                        detail: {
                            postId: item.dataset.postId
                        }
                    })
                );
            });
        });
}

function renderResults(users, posts) {
    const results = getSearchResults();

    if (!results) return;

    results.replaceChildren();

    if (!users.length && !posts.length) {
        showSearchMessage("نتیجه‌ای پیدا نشد.");
        return;
    }

    if (users.length) {
        const section = document.createElement("section");
        section.className = "search-section";

        const heading = document.createElement("h3");
        heading.textContent = "👥 کاربران";

        const list = document.createElement("div");
        list.className = "search-users-list";

        users.forEach(user => {
            list.appendChild(renderUserResult(user));
        });

        section.append(heading, list);
        results.appendChild(section);
    }

    if (posts.length) {
        const section = document.createElement("section");
        section.className = "search-section";

        const heading = document.createElement("h3");
        heading.textContent = "📝 پست‌ها";

        const list = document.createElement("div");
        list.className = "search-posts-list";

        posts.forEach(post => {
            list.appendChild(renderPostResult(post));
        });

        section.append(heading, list);
        results.appendChild(section);
    }

    attachSearchResultEvents();
}

export async function performSearch(query = currentSearch) {
    const term = String(query || "").trim();

    currentSearch = term;

    const requestId = ++searchRequestId;

    if (term.length < 2) {
        showSearchMessage(
            "برای جست‌وجو حداقل دو حرف وارد کن."
        );
        return;
    }

    showLoading();

    const cacheKey =
        `${activeSearchType}:${term.toLowerCase()}`;

    let users = [];
    let posts = [];

    try {
        if (searchCache.has(cacheKey)) {
            const cached = searchCache.get(cacheKey);

            users = cached.users;
            posts = cached.posts;
        } else {
            const tasks = [];

            if (
                activeSearchType === "all" ||
                activeSearchType === "users"
            ) {
                tasks.push(
                    searchUsers(term).then(result => {
                        users = result;
                    })
                );
            }

            if (
                activeSearchType === "all" ||
                activeSearchType === "posts"
            ) {
                tasks.push(
                    searchPosts(term).then(result => {
                        posts = result;
                    })
                );
            }

            await Promise.all(tasks);

            searchCache.set(cacheKey, {
                users,
                posts
            });

            if (searchCache.size > 50) {
                const firstKey =
                    searchCache.keys().next().value;

                searchCache.delete(firstKey);
            }
        }

        if (
            requestId !== searchRequestId ||
            currentSearch !== term
        ) {
            return;
        }

        renderResults(users, posts);

    } catch (error) {
        console.error("Search error:", error);

        if (requestId === searchRequestId) {
            showSearchMessage(
                "خطا در جست‌وجو. دوباره تلاش کن."
            );
        }
    }
}

export function setSearchType(type) {
    if (!["all", "users", "posts"].includes(type)) {
        return;
    }

    activeSearchType = type;
    searchCache.clear();

    if (currentSearch) {
        performSearch(currentSearch);
    }
}

export function clearSearch() {
    clearTimeout(searchTimer);

    currentSearch = "";
    searchRequestId++;

    const input = getSearchInput();

    if (input) {
        input.value = "";
    }

    showSearchMessage(
        "نام کاربر یا موضوع موردنظر را جست‌وجو کن."
    );
}

export function initSearch() {
    const input = getSearchInput();

    if (!input) {
        console.warn("Search input not found.");
        return;
    }

    if (input.dataset.searchInitialized === "true") {
        return;
    }

    input.dataset.searchInitialized = "true";

    input.addEventListener("input", event => {
        const value = event.target.value;

        clearTimeout(searchTimer);

        searchTimer = setTimeout(() => {
            performSearch(value);
        }, 450);
    });

    const clearButton = getElement(
        "clearSearch",
        "clearExploreSearch"
    );

    if (clearButton) {
        clearButton.addEventListener(
            "click",
            clearSearch
        );
    }

    document.querySelectorAll("[data-search-type]")
        .forEach(button => {
            button.addEventListener("click", () => {
                document.querySelectorAll(
                    "[data-search-type]"
                ).forEach(item => {
                    item.classList.remove("active");
                });

                button.classList.add("active");

                setSearchType(
                    button.dataset.searchType
                );
            });
        });

    showSearchMessage(
        "نام کاربر یا موضوع موردنظر را جست‌وجو کن."
    );
}
