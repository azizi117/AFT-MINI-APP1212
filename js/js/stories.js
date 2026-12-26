import { supabase } from "./config.js";

let stories = [];
let currentStoryIndex = 0;
let storyTimer = null;
let activeViewer = null;
let initialized = false;

const STORY_DURATION = 5000;

/* دریافت استوری‌های فعال */
export async function loadStories() {
    const now = new Date().toISOString();

    const { data, error } = await supabase
        .from("stories")
        .select(`
            id,
            user_id,
            media_url,
            media_type,
            created_at,
            expires_at,
            profiles (
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .gt("expires_at", now)
        .order("created_at", { ascending: true });

    if (error) throw error;

    stories = data || [];
    return stories;
}

/* انتشار استوری */
export async function createStory(mediaUrl, mediaType = "image") {
    if (!mediaUrl) {
        throw new Error("فایل استوری انتخاب نشده است.");
    }

    if (!["image", "video"].includes(mediaType)) {
        throw new Error("نوع فایل معتبر نیست.");
    }

    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const createdAt = new Date();
    const expiresAt = new Date(
        createdAt.getTime() + 24 * 60 * 60 * 1000
    );

    const { data, error } = await supabase
        .from("stories")
        .insert({
            user_id: user.id,
            media_url: mediaUrl,
            media_type: mediaType,
            created_at: createdAt.toISOString(),
            expires_at: expiresAt.toISOString()
        })
        .select()
        .single();

    if (error) throw error;

    await loadStories();

    document.dispatchEvent(
        new CustomEvent("storycreated", {
            detail: { story: data }
        })
    );

    const container = document.querySelector("#storiesList");

    if (container) {
        await renderStories(container);
    }

    return data;
}

/* حذف استوری */
export async function deleteStory(storyId) {
    if (!storyId) {
        throw new Error("شناسه استوری معتبر نیست.");
    }

    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const { error } = await supabase
        .from("stories")
        .delete()
        .eq("id", storyId)
        .eq("user_id", user.id);

    if (error) throw error;

    stories = stories.filter(story => story.id !== storyId);

    document.dispatchEvent(
        new CustomEvent("storydeleted", {
            detail: { storyId }
        })
    );

    return true;
}

/* ساخت کارت استوری */
function createStoryCard(story, index) {
    const profile = story.profiles || {};

    const card = document.createElement("button");
    card.type = "button";
    card.className = "story-card";
    card.dataset.storyId = story.id;

    const avatar = document.createElement("img");
    avatar.className = "story-avatar";
    avatar.alt = profile.full_name || "کاربر";

    if (profile.avatar_url) {
        avatar.src = profile.avatar_url;
    } else {
        avatar.hidden = true;
    }

    avatar.onerror = () => {
        avatar.hidden = true;
    };

    const name = document.createElement("span");
    name.className = "story-name";
    name.textContent =
        profile.full_name ||
        profile.username ||
        "کاربر هزاره";

    card.append(avatar, name);

    card.addEventListener("click", () => {
        openStory(index);
    });

    return card;
}

/* نمایش فهرست استوری‌ها */
export async function renderStories(container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش استوری پیدا نشد.");
    }

    target.replaceChildren();

    const loading = document.createElement("div");
    loading.className = "stories-loading";
    loading.textContent = "در حال دریافت استوری‌ها...";

    target.appendChild(loading);

    try {
        await loadStories();

        target.replaceChildren();

        if (!stories.length) {
            const empty = document.createElement("div");
            empty.className = "stories-empty";
            empty.textContent = "هنوز استوری منتشر نشده است.";

            target.appendChild(empty);
            return [];
        }

        stories.forEach((story, index) => {
            target.appendChild(
                createStoryCard(story, index)
            );
        });

        return stories;
    } catch (error) {
        target.replaceChildren();

        const message = document.createElement("div");
        message.className = "stories-error";
        message.textContent = "دریافت استوری‌ها ناموفق بود.";

        target.appendChild(message);

        throw error;
    }
}

/* توقف زمان‌سنج */
function stopStoryTimer() {
    if (storyTimer) {
        clearTimeout(storyTimer);
        storyTimer = null;
    }
}

/* بستن نمایشگر */
export function closeStory() {
    stopStoryTimer();

    if (activeViewer) {
        activeViewer.remove();
    }

    activeViewer = null;
}

/* نمایش استوری */
export async function openStory(index = 0) {
    if (!stories.length || !stories[index]) {
        await loadStories();
    }

    if (!stories.length || !stories[index]) return;

    closeStory();

    currentStoryIndex = index;

    const viewer = document.createElement("div");
    viewer.id = "storyViewer";
    viewer.className = "story-viewer";

    const content = document.createElement("div");
    content.className = "story-viewer-content";

    const progress = document.createElement("div");
    progress.className = "story-progress";

    const progressBar = document.createElement("div");
    progressBar.className = "story-progress-bar";

    progress.appendChild(progressBar);

    const header = document.createElement("div");
    header.className = "story-viewer-header";

    const userInfo = document.createElement("div");
    userInfo.className = "story-user-info";

    const avatar = document.createElement("img");
    avatar.className = "story-viewer-avatar";

    const username = document.createElement("strong");

    userInfo.append(avatar, username);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "story-delete";
    deleteButton.textContent = "حذف";
    deleteButton.hidden = true;

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "story-close";
    closeButton.textContent = "✕";
    closeButton.setAttribute("aria-label", "بستن");

    const mediaArea = document.createElement("div");
    mediaArea.className = "story-media-area";

    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "story-nav story-previous";
    previous.textContent = "‹";
    previous.setAttribute("aria-label", "استوری قبلی");

    const next = document.createElement("button");
    next.type = "button";
    next.className = "story-nav story-next";
    next.textContent = "›";
    next.setAttribute("aria-label", "استوری بعدی");

    header.append(
        userInfo,
        deleteButton,
        closeButton
    );

    content.append(
        progress,
        header,
        mediaArea,
        previous,
        next
    );

    viewer.appendChild(content);
    document.body.appendChild(viewer);

    activeViewer = viewer;

    closeButton.addEventListener("click", closeStory);

    viewer.addEventListener("click", event => {
        if (event.target === viewer) {
            closeStory();
        }
    });

    previous.addEventListener("click", showPreviousStory);
    next.addEventListener("click", showNextStory);

    deleteButton.addEventListener("click", async () => {
        const story = stories[currentStoryIndex];

        if (!story) return;
        if (!confirm("این استوری حذف شود؟")) return;

        deleteButton.disabled = true;

        try {
            await deleteStory(story.id);

            const container = document.querySelector("#storiesList");

            if (container) {
                await renderStories(container);
            }

            if (!stories.length) {
                closeStory();
                return;
            }

            currentStoryIndex = Math.min(
                currentStoryIndex,
                stories.length - 1
            );

            await showCurrentStory();
        } catch (error) {
            alert(error.message || "حذف استوری ناموفق بود.");
            deleteButton.disabled = false;
        }
    });

    async function showCurrentStory() {
        stopStoryTimer();

        if (activeViewer !== viewer) return;

        const story = stories[currentStoryIndex];

        if (!story) {
            closeStory();
            return;
        }

        const profile = story.profiles || {};

        avatar.src = profile.avatar_url || "";
        avatar.alt = profile.full_name || "کاربر";

        username.textContent =
            profile.full_name ||
            profile.username ||
            "کاربر هزاره";

        const { data: { user } } =
            await supabase.auth.getUser();

        if (activeViewer !== viewer) return;

        deleteButton.hidden =
            !user || user.id !== story.user_id;

        mediaArea.replaceChildren();

        let media;

        if (story.media_type === "video") {
            media = document.createElement("video");
            media.autoplay = true;
            media.playsInline = true;
            media.controls = true;
        } else {
            media = document.createElement("img");
            media.alt = "استوری";
        }

        media.className = "story-media";
        media.src = story.media_url;

        media.onerror = () => {
            mediaArea.textContent =
                "نمایش این استوری ممکن نیست.";
        };

        mediaArea.appendChild(media);

        progressBar.style.transition = "none";
        progressBar.style.width = "0%";

        requestAnimationFrame(() => {
            if (activeViewer !== viewer) return;

            requestAnimationFrame(() => {
                progressBar.style.transition =
                    `width ${STORY_DURATION}ms linear`;

                progressBar.style.width = "100%";
            });
        });

        if (story.media_type === "video") {
            media.addEventListener("ended", showNextStory, {
                once: true
            });

            media.addEventListener("error", () => {
                storyTimer = setTimeout(
                    showNextStory,
                    STORY_DURATION
                );
            }, { once: true });
        } else {
            storyTimer = setTimeout(
                showNextStory,
                STORY_DURATION
            );
        }
    }

    async function showNextStory() {
        if (currentStoryIndex < stories.length - 1) {
            currentStoryIndex++;
            await showCurrentStory();
        } else {
            closeStory();
        }
    }

    async function showPreviousStory() {
        if (currentStoryIndex > 0) {
            currentStoryIndex--;
            await showCurrentStory();
        }
    }

    await showCurrentStory();

    return viewer;
}

/* راه‌اندازی سیستم استوری */
export function initStories(containerSelector = "#storiesList") {
    if (initialized) return;

    initialized = true;

    const container = document.querySelector(containerSelector);

    if (!container) {
        console.warn(
            "Stories container not found:",
            containerSelector
        );
        return;
    }

    renderStories(container).catch(error => {
        console.error("Stories initialization error:", error);
    });

    document.addEventListener("storycreated", () => {
        renderStories(container).catch(console.error);
    });

    document.addEventListener("storydeleted", () => {
        renderStories(container).catch(console.error);
    });
}
