/* =========================================
   HAZARA JAT
   POST LIKES MODULE
========================================= */

import { supabase } from "./config.js";

const $ = id => document.getElementById(id);

let likesInitialized = false;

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
    setTimeout(() => toast.remove(), 3500);
}

async function getUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        throw new Error("برای پسندیدن پست ابتدا وارد حساب شوید.");
    }

    return data.user;
}

/* CHECK LIKE */
export async function hasLiked(postId) {
    const user = await getUser();

    const { data, error } = await supabase
        .from("post_likes")
        .select("id")
        .eq("post_id", postId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (error) throw error;

    return Boolean(data);
}

/* GET LIKE COUNT */
export async function getLikeCount(postId) {
    const { count, error } = await supabase
        .from("post_likes")
        .select("*", {
            count: "exact",
            head: true
        })
        .eq("post_id", postId);

    if (error) throw error;

    return count || 0;
}

/* LIKE POST */
export async function likePost(postId) {
    const user = await getUser();

    if (!postId) {
        throw new Error("شناسه پست نامعتبر است.");
    }

    const { error } = await supabase
        .from("post_likes")
        .insert({
            post_id: postId,
            user_id: user.id
        });

    if (error) {
        if (error.code === "23505") return false;
        throw error;
    }

    window.dispatchEvent(
        new CustomEvent("hazara:like-changed", {
            detail: { postId, liked: true }
        })
    );

    return true;
}

/* UNLIKE POST */
export async function unlikePost(postId) {
    const user = await getUser();

    const { error } = await supabase
        .from("post_likes")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", user.id);

    if (error) throw error;

    window.dispatchEvent(
        new CustomEvent("hazara:like-changed", {
            detail: { postId, liked: false }
        })
    );

    return true;
}

/* TOGGLE LIKE */
export async function toggleLike(postId) {
    const liked = await hasLiked(postId);

    if (liked) {
        await unlikePost(postId);
        return false;
    }

    await likePost(postId);
    return true;
}

/* UPDATE LIKE BUTTON */
async function updateLikeButton(button, postId) {
    const [liked, count] = await Promise.all([
        hasLiked(postId),
        getLikeCount(postId)
    ]);

    button.dataset.liked = String(liked);
    button.classList.toggle("liked", liked);

    button.textContent = liked
        ? `♥ پسندیده شد (${count})`
        : `♡ پسندیدن (${count})`;

    button.setAttribute("aria-pressed", String(liked));
}

/* CONNECT BUTTON */
async function connectLikeButton(button) {
    const postId = button.dataset.postId;

    if (!postId || button.dataset.likeReady === "true") {
        return;
    }

    button.dataset.likeReady = "true";

    try {
        await updateLikeButton(button, postId);
    } catch (error) {
        console.error("Like status error:", error);
    }

    button.addEventListener("click", async () => {
        if (button.disabled) return;

        button.disabled = true;

        try {
            await toggleLike(postId);
            await updateLikeButton(button, postId);
        } catch (error) {
            notify(
                error.message || "ثبت پسندیدن ناموفق بود.",
                "error"
            );
        } finally {
            button.disabled = false;
        }
    });
}

/* INITIALIZE LIKE BUTTONS */
export async function initLikes() {
    const buttons = document.querySelectorAll(
        ".like-button[data-post-id]"
    );

    for (const button of buttons) {
        await connectLikeButton(button);
    }
}

/* INITIALIZE MODULE */
export function initLikeModule() {
    if (likesInitialized) return;
    likesInitialized = true;

    const observer = new MutationObserver(() => {
        initLikes();
    });

    const feed = $("postsFeed");

    if (feed) {
        observer.observe(feed, {
            childList: true,
            subtree: true
        });
    }

    initLikes();

    console.log("HAZARA JAT: Likes initialized");
}
