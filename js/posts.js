/* =========================================
   HAZARA JAT
   POSTS MODULE
========================================= */

import { supabase } from "./config.js";
import { uploadMedia } from "./upload.js";
import { initLikes } from "./likes.js";

const $ = id => document.getElementById(id);

let postsLoading = false;
let postsInitialized = false;
let videoObserver = null;
let currentFeedMode = "for-you";

function notify(message, type = "info") {
    const container = $("toastContainer");

    if (!container) {
        alert(message);
        return;
    }

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => toast.remove(), 4000);
}

async function getUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        throw new Error("ابتدا وارد حساب خود شوید.");
    }

    return data.user;
}

function formatDate(date) {
    return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(new Date(date));
}

function element(tag, className = "", text = "") {
    const node = document.createElement(tag);

    if (className) node.className = className;
    if (text) node.textContent = text;

    return node;
}

/* CREATE POST */
export async function createPost({
    content = "",
    file = null,
    visibility = "public"
} = {}) {
    const user = await getUser();
    const caption = content.trim();

    if (!caption && !file) {
        throw new Error("متن یا عکس یا ویدیو انتخاب کنید.");
    }

    if (!["public", "followers"].includes(visibility)) {
        throw new Error("نوع انتشار نامعتبر است.");
    }

    let media = null;

    try {
        if (file) {
            media = await uploadMedia(file, "posts");
        }

        const mediaType = media?.type || "text";

        const { data, error } = await supabase
            .from("posts")
            .insert({
                user_id: user.id,
                content: caption,
                media_url: media?.url || null,
                media_type: mediaType,
                visibility
            })
            .select()
            .single();

        if (error) throw error;

        window.dispatchEvent(
            new CustomEvent("hazara:post-created", {
                detail: { post: data }
            })
        );

        return data;

    } catch (error) {
        if (media?.path) {
            try {
                await supabase.storage
                    .from("hazara-media")
                    .remove([media.path]);
            } catch (cleanupError) {
                console.error("Media cleanup failed:", cleanupError);
            }
        }

        throw error;
    }
}

/* CREATE POST CARD */
function createPostCard(post, profile = null) {
    const card = element("article", `post-card${post.media_type === "video" ? " video-feed-card" : ""}`);
    card.dataset.postId = post.id;

    const header = element("div", "post-header");
    const avatar = element("div", "user-avatar");

    if (profile?.avatar_url) {
        const image = document.createElement("img");
        image.src = profile.avatar_url;
        image.alt = "تصویر کاربر";
        image.className = "avatar";
        avatar.appendChild(image);
    } else {
        avatar.textContent =
            (profile?.full_name || "H").charAt(0);
    }

    const authorInfo = element("div", "post-author-info");

    const authorName = element(
        "strong",
        "post-author-name",
        profile?.full_name ||
        profile?.username ||
        "کاربر هزاره‌جات"
    );

    if (profile?.is_verified) {
        authorName.appendChild(
            element("span", "verified", "✓")
        );
    }

    const date = element(
        "small",
        "post-date",
        formatDate(post.created_at)
    );

    authorInfo.append(authorName, date);
    header.append(avatar, authorInfo);

    const content = element("div", "post-content");

    if (post.content) {
        content.appendChild(
            element("p", "post-text", post.content)
        );
    }

    if (post.media_url) {
        const mediaContainer = element("div", "post-media");

        if (post.media_type === "image") {
            const image = document.createElement("img");
            image.src = post.media_url;
            image.alt = "تصویر پست";
            image.loading = "lazy";
            image.className = "post-image";
            mediaContainer.appendChild(image);

        } else if (post.media_type === "video") {
            const video = document.createElement("video");
            video.src = post.media_url;
            video.controls = false;
            video.playsInline = true;
            video.preload = "metadata";
            video.autoplay = true;
            video.muted = true;
            video.loop = true;
            video.className = "post-video";
            video.setAttribute("aria-label", "ویدیوی پست");
            video.addEventListener("click", () => {
                if (video.paused) video.play().catch(() => {});
                else video.pause();
            });
            mediaContainer.appendChild(video);
        }

        content.appendChild(mediaContainer);
    }

    const footer = element("div", "post-actions");

    const likeButton = element(
        "button",
        "post-action like-button",
        "♡ پسندیدن"
    );

    likeButton.type = "button";
    likeButton.dataset.postId = post.id;

    const commentButton = element(
        "button",
        "post-action comment-button",
        "▢ دیدگاه"
    );

    commentButton.type = "button";
    commentButton.dataset.postId = post.id;

    commentButton.addEventListener("click", () => {
        window.dispatchEvent(
            new CustomEvent("hazara:open-comments", {
                detail: { postId: post.id }
            })
        );
    });

    const shareButton = element(
        "button",
        "post-action share-button",
        "↗ اشتراک"
    );

    shareButton.type = "button";

    shareButton.addEventListener("click", async () => {
        const shareUrl =
            `${location.origin}${location.pathname}#post-${post.id}`;

        try {
            if (navigator.share) {
                await navigator.share({
                    title: "HAZARA JAT",
                    text: post.content || "یک پست از هزاره‌جات",
                    url: shareUrl
                });
            } else {
                await navigator.clipboard.writeText(shareUrl);
                notify("لینک پست کپی شد.", "success");
            }
        } catch (error) {
            if (error.name !== "AbortError") {
                notify("اشتراک‌گذاری انجام نشد.", "error");
            }
        }
    });

    const soundButton = element("button", "post-action sound-button", "♪ صدا");
    soundButton.type = "button";
    soundButton.addEventListener("click", () => {
        const video = card.querySelector("video");
        if (!video) return;
        video.muted = !video.muted;
        soundButton.textContent = video.muted ? "♪ بی‌صدا" : "♫ صدا";
    });

    footer.append(likeButton, commentButton, shareButton, soundButton);
    card.append(header, content, footer);

    return card;
}

/* LOAD PROFILES */
async function loadPostProfiles(posts) {
    const userIds = [
        ...new Set(posts.map(post => post.user_id))
    ];

    if (!userIds.length) return {};

    const { data, error } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url,is_verified")
        .in("id", userIds);

    if (error) {
        console.error("Profile loading error:", error);
        return {};
    }

    const profiles = {};

    for (const profile of data || []) {
        profiles[profile.id] = profile;
    }

    return profiles;
}

/* LOAD POSTS */
export async function loadPosts() {
    const feed = $("postsFeed");

    if (!feed || postsLoading) return;

    postsLoading = true;
    feed.replaceChildren();

    feed.appendChild(
        element("div", "empty-state", "در حال دریافت پست‌ها...")
    );

    try {
        let postsQuery = supabase
            .from("posts")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(50);

        if (currentFeedMode === "following") {
            const user = await getUser();
            const { data: follows, error: followsError } = await supabase
                .from("follows")
                .select("following_id")
                .eq("follower_id", user.id);

            if (followsError) throw followsError;

            const followedIds = (follows || []).map(item => item.following_id);
            if (!followedIds.length) {
                feed.replaceChildren();
                feed.appendChild(element("div", "empty-state", "هنوز کسی را دنبال نمی‌کنید. از اکسپلور کاربران را پیدا و دنبال کنید."));
                return;
            }

            postsQuery = postsQuery.in("user_id", followedIds);
        }

        const { data: posts, error } = await postsQuery;
        if (error) throw error;

        feed.replaceChildren();

        if (!posts?.length) {
            const empty = element("div", "empty-state");

            empty.append(
                element("div", "empty-state-icon", "✦"),
                element("h3", "", "هنوز پستی منتشر نشده"),
                element(
                    "p",
                    "",
                    "اولین نفری باش که در هزاره‌جات پست می‌گذارد."
                )
            );

            feed.appendChild(empty);
            return;
        }

        const profiles = await loadPostProfiles(posts);

        for (const post of posts) {
            feed.appendChild(
                createPostCard(
                    post,
                    profiles[post.user_id] || null
                )
            );
        }

        setupVideoAutoplay(feed);
        await initLikes();

    } catch (error) {
        console.error("Posts loading error:", error);

        feed.replaceChildren();

        feed.appendChild(
            element(
                "div",
                "empty-state",
                error.message || "دریافت پست‌ها ناموفق بود."
            )
        );

    } finally {
        postsLoading = false;
    }
}

/* TikTok-style playback: only the visible feed video plays */
function setupVideoAutoplay(feed) {
    const videos = [...feed.querySelectorAll(".video-feed-card video")];
    if (videoObserver) videoObserver.disconnect();

    if (!("IntersectionObserver" in window)) {
        videos.forEach(video => video.play().catch(() => {}));
        return;
    }

    videoObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            const video = entry.target;
            if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
                video.play().catch(() => {});
            } else {
                video.pause();
            }
        });
    }, { root: feed, threshold: [0, 0.65, 1] });

    videos.forEach(video => videoObserver.observe(video));
}

/* INITIALIZE POSTS */
export function initPosts() {
    if (postsInitialized) return;
    postsInitialized = true;

    const form = $("createPostForm");
    const fileInput = $("postMedia");
    const captionInput = $("postCaption");
    const preview = $("postMediaPreview");

    form?.addEventListener("submit", async event => {
        event.preventDefault();

        const submitButton = form.querySelector('[type="submit"]');

        const content = captionInput?.value || "";
        const file = fileInput?.files?.[0] || null;

        if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = "در حال انتشار...";
        }

        try {
            await createPost({
                content,
                file,
                visibility: "public"
            });

            form.reset();
            preview?.replaceChildren();

            notify("پست با موفقیت منتشر شد.", "success");

            await loadPosts();

            window.dispatchEvent(
                new CustomEvent("hazara:post-published")
            );

        } catch (error) {
            console.error(error);

            notify(
                error.message || "انتشار پست انجام نشد.",
                "error"
            );

        } finally {
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = "انتشار پست";
            }
        }
    });

    $("refreshFeed")?.addEventListener("click", loadPosts);

    document.querySelectorAll("[data-feed-mode]").forEach(button => {
        button.addEventListener("click", () => {
            const mode = button.dataset.feedMode;
            if (!["for-you", "following"].includes(mode) || mode === currentFeedMode) return;
            currentFeedMode = mode;
            document.querySelectorAll("[data-feed-mode]").forEach(tab => {
                const active = tab === button;
                tab.classList.toggle("active", active);
                tab.setAttribute("aria-selected", String(active));
            });
            loadPosts();
        });
    });

    window.addEventListener(
        "hazara:post-created",
        loadPosts
    );

    loadPosts();

    console.log("HAZARA JAT: Posts initialized");
}
