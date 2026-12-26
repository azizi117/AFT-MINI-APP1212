/* =========================================
   HAZARA JAT
   POSTS MODULE
   Step 14
========================================= */

import { supabase } from "./config.js";
import { uploadMedia } from "./upload.js";

const $ = (id) => document.getElementById(id);

let postsLoading = false;

/* NOTIFICATION */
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

/* CURRENT USER */
async function getUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        throw new Error("ابتدا وارد حساب خود شوید.");
    }

    return data.user;
}

/* FORMAT DATE */
function formatDate(date) {
    return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(new Date(date));
}

/* CREATE ELEMENT */
function element(tag, className, text = "") {
    const node = document.createElement(tag);

    if (className) {
        node.className = className;
    }

    if (text) {
        node.textContent = text;
    }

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
        /* UPLOAD MEDIA */
        if (file) {
            const folder = "posts";

            media = await uploadMedia(file, folder);
        }

        /* DETERMINE MEDIA TYPE */
        let mediaType = "text";

        if (media?.type === "image") {
            mediaType = "image";
        }

        if (media?.type === "video") {
            mediaType = "video";
        }

        /* INSERT DATABASE */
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

        if (error) {
            throw error;
        }

        window.dispatchEvent(
            new CustomEvent("hazara:post-created", {
                detail: { post: data }
            })
        );

        return data;

    } catch (error) {

        /* REMOVE UPLOADED FILE IF DATABASE INSERT FAILED */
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
    const card = element("article", "post-card");
    card.dataset.postId = post.id;

    /* HEADER */
    const header = element("div", "post-header");

    const avatar = element("div", "user-avatar");

    if (profile?.avatar_url) {
        const avatarImage = document.createElement("img");
        avatarImage.src = profile.avatar_url;
        avatarImage.alt = "تصویر کاربر";
        avatarImage.className = "avatar";

        avatar.replaceChildren(avatarImage);
    } else {
        avatar.textContent =
            (profile?.full_name || "H").charAt(0);
    }

    const authorInfo = element("div", "post-author-info");

    const authorName = element(
        "strong",
        "post-author-name",
        profile?.full_name || profile?.username || "کاربر هزاره‌جات"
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

    /* CONTENT */
    const content = element("div", "post-content");

    if (post.content) {
        const paragraph = element("p", "post-text", post.content);
        content.appendChild(paragraph);
    }

    /* MEDIA */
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
            video.controls = true;
            video.playsInline = true;
            video.preload = "metadata";
            video.className = "post-video";

            mediaContainer.appendChild(video);
        }

        content.appendChild(mediaContainer);
    }

    /* FOOTER */
    const footer = element("div", "post-actions");

    const likeButton = element(
        "button",
        "post-action like-button",
        "♡ پسندیدن"
    );

    likeButton.type = "button";
    likeButton.disabled = true;
    likeButton.title = "قابلیت پسندیدن در مرحله بعد فعال می‌شود.";

    const commentButton = element(
        "button",
        "post-action comment-button",
        "▢ دیدگاه"
    );

    commentButton.type = "button";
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
        const shareUrl = `${location.origin}${location.pathname}#post-${post.id}`;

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

    footer.append(likeButton, commentButton, shareButton);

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
        const { data: posts, error } = await supabase
            .from("posts")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(50);

        if (error) throw error;

        feed.replaceChildren();

        if (!posts || posts.length === 0) {
            const empty = element("div", "empty-state");

            empty.append(
                element("div", "empty-state-icon", "✦"),
                element("h3", "", "هنوز پستی منتشر نشده"),
                element("p", "", "اولین نفری باش که در هزاره‌جات پست می‌گذارد.")
            );

            feed.appendChild(empty);
            return;
        }

        const profiles = await loadPostProfiles(posts);

        for (const post of posts) {
            const profile = profiles[post.user_id] || null;

            feed.appendChild(
                createPostCard(post, profile)
            );
        }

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

/* CREATE FORM INITIALIZATION */
export function initPosts() {
    const form = $("createPostForm");
    const fileInput = $("postMedia");
    const captionInput = $("postCaption");
    const preview = $("postMediaPreview");
    const refreshButton = $("refreshFeed");

    if (form) {
        form.addEventListener("submit", async (event) => {
            event.preventDefault();

            const submitButton = form.querySelector(
                '[type="submit"]'
            );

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

                if (preview) {
                    preview.replaceChildren();
                }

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
    }

    /* REFRESH FEED */
    if (refreshButton) {
        refreshButton.addEventListener("click", loadPosts);
    }

    /* INITIAL FEED */
    loadPosts();

    /* REFRESH AFTER NEW POST */
    window.addEventListener(
        "hazara:post-created",
        loadPosts
    );
}
