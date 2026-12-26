import { supabase } from "./config.js";

let stories = [];
let currentStoryIndex = 0;
let storyTimer = null;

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

    if (error) {
        console.error("Load stories error:", error);
        throw error;
    }

    stories = data || [];
    return stories;
}

/* انتشار استوری */
export async function createStory(mediaUrl, mediaType = "image") {
    if (!mediaUrl) {
        throw new Error("لینک فایل استوری معتبر نیست.");
    }

    if (!["image", "video"].includes(mediaType)) {
        throw new Error("نوع فایل استوری معتبر نیست.");
    }

    const {
        data: { user },
        error: authError
    } = await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("برای انتشار استوری ابتدا وارد حساب شوید.");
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

    if (error) {
        console.error("Create story error:", error);
        throw error;
    }

    await loadStories();

    document.dispatchEvent(
        new CustomEvent("storycreated", {
            detail: { story: data }
        })
    );

    return data;
}

/* حذف استوری خود کاربر */
export async function deleteStory(storyId) {
    const {
        data: { user },
        error: authError
    } = await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const { error } = await supabase
        .from("stories")
        .delete()
        .eq("id", storyId)
        .eq("user_id", user.id);

    if (error) {
        console.error("Delete story error:", error);
        throw error;
    }

    stories = stories.filter(story => story.id !== storyId);

    document.dispatchEvent(
        new CustomEvent("storydeleted", {
            detail: { storyId }
        })
    );

    return true;
}

/* ساخت کارت استوری */
function createStoryCard(story, onClick) {
    const profile = story.profiles || {};

    const card = document.createElement("button");
    card.type = "button";
    card.className = "story-card";
    card.dataset.storyId = story.id;

    const avatar = document.createElement("img");
    avatar.className = "story-avatar";
    avatar.src = profile.avatar_url || "";
    avatar.alt = profile.full_name || "کاربر";

    const name = document.createElement("span");
    name.className = "story-name";
    name.textContent =
        profile.full_name ||
        profile.username ||
        "کاربر هزاره";

    card.append(avatar, name);

    card.addEventListener("click", onClick);

    return card;
}

/* نمایش فهرست استوری‌ها در صفحه */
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
            return stories;
        }

        stories.forEach((story, index) => {
            target.appendChild(
                createStoryCard(story, () => {
                    openStory(index);
                })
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

/* بستن نمایشگر استوری */
function closeStory() {
    if (storyTimer) {
        clearTimeout(storyTimer);
        storyTimer = null;
    }

    const viewer = document.getElementById("storyViewer");
    if (viewer) viewer.remove();
}

/* نمایش یک استوری */
export function openStory(index = 0) {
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

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "story-close";
    closeButton.textContent = "✕";
    closeButton.addEventListener("click", closeStory);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "story-delete";
    deleteButton.textContent = "حذف";

    deleteButton.addEventListener("click", async () => {
        const story = stories[currentStoryIndex];
        if (!story) return;

        if (!confirm("این استوری حذف شود؟")) return;

        deleteButton.disabled = true;

        try {
            await deleteStory(story.id);

            if (!stories.length) {
                closeStory();
                return;
            }

            currentStoryIndex = Math.min(
                currentStoryIndex,
                stories.length - 1
            );

            showCurrentStory();
        } catch (error) {
            alert(error.message);
            deleteButton.disabled = false;
        }
    });

    userInfo.append(avatar, username);
    header.append(userInfo, deleteButton, closeButton);

    const mediaArea = document.createElement("div");
    mediaArea.className = "story-media-area";

    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "story-nav story-previous";
    previous.textContent = "‹";

    const next = document.createElement("button");
    next.type = "button";
    next.className = "story-nav story-next";
    next.textContent = "›";

    previous.addEventListener("click", showPreviousStory);
    next.addEventListener("click", showNextStory);

    content.append(
        progress,
        header,
        mediaArea,
        previous,
        next
    );

    viewer.appendChild(content);
    document.body.appendChild(viewer);

    async function showCurrentStory() {
        if (storyTimer) {
            clearTimeout(storyTimer);
            storyTimer = null;
        }

        const story = stories[currentStoryIndex];

        if (!story) {
            closeStory();
            return;
        }

        const profile = story.profiles || {};

        avatar.src = profile.avatar_url || "";
        username.textContent =
            profile.full_name ||
            profile.username ||
            "کاربر هزاره";

        const {
            data: { user }
        } = await supabase.auth.getUser();

        deleteButton.hidden = !user || user.id !== story.user_id;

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
            mediaArea.textContent = "نمایش این استوری ممکن نیست.";
        };

        mediaArea.appendChild(media);

        progressBar.style.transition = "none";
        progressBar.style.width = "0%";

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                progressBar.style.transition = "width 5s linear";
                progressBar.style.width = "100%";
            });
        });

        storyTimer = setTimeout(() => {
            showNextStory();
        }, 5000);
    }

    function showNextStory() {
        if (currentStoryIndex < stories.length - 1) {
            currentStoryIndex++;
            showCurrentStory();
        } else {
            closeStory();
        }
    }

    function showPreviousStory() {
        if (currentStoryIndex > 0) {
            currentStoryIndex--;
            showCurrentStory();
        }
    }

    showCurrentStory();

    return viewer;
}

/* راه‌اندازی اولیه سیستم استوری */
export function initStories(containerSelector = "#storiesList") {
    const container = document.querySelector(containerSelector);

    if (!container) {
        console.warn("Stories container not found:", containerSelector);
        return;
    }

    renderStories(container).catch(error => {
        console.error("Stories initialization error:", error);
    });
}
