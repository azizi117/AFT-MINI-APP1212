import { supabase } from "./config.js";

let activePostId = null;
let activeModal = null;
let commentsContainer = null;
let initialized = false;

/* دریافت نظرات */
export async function loadComments(postId) {
    if (!postId) return [];

    const { data, error } = await supabase
        .from("comments")
        .select(`
            id,
            post_id,
            user_id,
            content,
            created_at,
            profiles (
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

    if (error) throw error;

    return data || [];
}

/* ثبت نظر */
export async function createComment(postId, content) {
    const text = String(content || "").trim();

    if (!postId) {
        throw new Error("شناسه پست معتبر نیست.");
    }

    if (!text) {
        throw new Error("متن نظر را وارد کنید.");
    }

    if (text.length > 2000) {
        throw new Error("حداکثر طول نظر ۲۰۰۰ حرف است.");
    }

    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const { data, error } = await supabase
        .from("comments")
        .insert({
            post_id: postId,
            user_id: user.id,
            content: text
        })
        .select(`
            id,
            post_id,
            user_id,
            content,
            created_at,
            profiles (
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .single();

    if (error) throw error;

    return data;
}

/* حذف نظر خود کاربر */
export async function deleteComment(commentId) {
    if (!commentId) {
        throw new Error("شناسه نظر معتبر نیست.");
    }

    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const { error } = await supabase
        .from("comments")
        .delete()
        .eq("id", commentId)
        .eq("user_id", user.id);

    if (error) throw error;

    return true;
}

/* شمارش نظرات */
export async function getCommentCount(postId) {
    if (!postId) return 0;

    const { count, error } = await supabase
        .from("comments")
        .select("id", {
            count: "exact",
            head: true
        })
        .eq("post_id", postId);

    if (error) {
        console.error("Comment count:", error);
        return 0;
    }

    return count || 0;
}

/* ساخت عنصر HTML امن */
function createCommentElement(comment, currentUserId) {
    const item = document.createElement("div");
    item.className = "comment-item";

    const profile = comment.profiles || {};
    const name =
        profile.full_name ||
        profile.username ||
        "کاربر هزاره";

    const avatar = document.createElement("img");
    avatar.className = "comment-avatar";
    avatar.alt = name;
    avatar.loading = "lazy";

    if (profile.avatar_url) {
        avatar.src = profile.avatar_url;
    } else {
        avatar.hidden = true;
    }

    avatar.onerror = () => {
        avatar.hidden = true;
    };

    const body = document.createElement("div");
    body.className = "comment-body";

    const header = document.createElement("div");
    header.className = "comment-header";

    const username = document.createElement("strong");
    username.className = "comment-username";
    username.textContent = name;

    header.appendChild(username);

    if (profile.is_verified) {
        const verified = document.createElement("span");
        verified.className = "verified-badge";
        verified.textContent = "✓";
        header.appendChild(verified);
    }

    const message = document.createElement("p");
    message.className = "comment-text";
    message.textContent = comment.content || "";

    body.append(header, message);

    if (currentUserId && comment.user_id === currentUserId) {
        const removeButton = document.createElement("button");

        removeButton.type = "button";
        removeButton.className = "comment-delete";
        removeButton.textContent = "حذف";

        removeButton.addEventListener("click", async () => {
            if (!confirm("این نظر حذف شود؟")) return;

            removeButton.disabled = true;

            try {
                await deleteComment(comment.id);

                item.remove();

                document.dispatchEvent(
                    new CustomEvent("commentdeleted", {
                        detail: {
                            postId: comment.post_id,
                            commentId: comment.id
                        }
                    })
                );
            } catch (error) {
                alert(error.message);
                removeButton.disabled = false;
            }
        });

        body.appendChild(removeButton);
    }

    item.append(avatar, body);

    return item;
}

/* دریافت و نمایش نظرات */
export async function refreshComments(postId) {
    if (!commentsContainer || activePostId !== postId) return;

    commentsContainer.textContent = "در حال دریافت نظرات...";

    const { data: { user } } = await supabase.auth.getUser();
    const comments = await loadComments(postId);

    if (activePostId !== postId || !commentsContainer) return;

    commentsContainer.replaceChildren();

    if (!comments.length) {
        const empty = document.createElement("div");
        empty.className = "comments-empty";
        empty.textContent = "هنوز نظری ثبت نشده است. اولین نفر باش!";
        commentsContainer.appendChild(empty);
        return;
    }

    comments.forEach(comment => {
        commentsContainer.appendChild(
            createCommentElement(comment, user?.id)
        );
    });
}

/* بستن پنجره */
function closeComments() {
    if (activeModal) {
        activeModal.remove();
    }

    activeModal = null;
    commentsContainer = null;
    activePostId = null;
}

/* باز کردن پنجره نظرات */
export async function openComments(postId) {
    if (!postId) {
        throw new Error("شناسه پست مشخص نیست.");
    }

    closeComments();

    activePostId = postId;

    const modal = document.createElement("div");
    modal.id = "commentsModal";
    modal.className = "modal-overlay comments-modal";

    const panel = document.createElement("div");
    panel.className = "modal-panel comments-panel";

    const header = document.createElement("div");
    header.className = "comments-modal-header";

    const title = document.createElement("h3");
    title.textContent = "نظرات";

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "modal-close";
    closeButton.textContent = "✕";
    closeButton.setAttribute("aria-label", "بستن");

    closeButton.addEventListener("click", closeComments);

    header.append(title, closeButton);

    commentsContainer = document.createElement("div");
    commentsContainer.className = "comments-list";
    commentsContainer.textContent = "در حال دریافت نظرات...";

    const form = document.createElement("form");
    form.className = "comment-form";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "نظر خود را بنویسید...";
    input.maxLength = 2000;
    input.autocomplete = "off";
    input.required = true;

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "ارسال";

    form.append(input, submit);
    panel.append(header, commentsContainer, form);
    modal.appendChild(panel);

    modal.addEventListener("click", event => {
        if (event.target === modal) {
            closeComments();
        }
    });

    document.body.appendChild(modal);

    activeModal = modal;

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const content = input.value.trim();

        if (!content || activePostId !== postId) return;

        submit.disabled = true;
        submit.textContent = "در حال ارسال...";

        try {
            await createComment(postId, content);

            if (activePostId !== postId) return;

            input.value = "";

            await refreshComments(postId);

            document.dispatchEvent(
                new CustomEvent("commentcreated", {
                    detail: { postId }
                })
            );
        } catch (error) {
            alert(error.message || "ثبت نظر ناموفق بود.");
        } finally {
            submit.disabled = false;
            submit.textContent = "ارسال";
        }
    });

    try {
        await refreshComments(postId);
    } catch (error) {
        if (activePostId === postId && commentsContainer) {
            commentsContainer.textContent =
                "دریافت نظرات ناموفق بود: " + error.message;
        }
    }

    input.focus();

    return modal;
}

/* اتصال دکمه‌های نظرات */
export function initComments() {
    if (initialized) return;

    initialized = true;

    document.addEventListener("click", event => {
        const button = event.target.closest(
            ".comment-button[data-post-id]"
        );

        if (!button) return;

        openComments(button.dataset.postId).catch(error => {
            console.error("Comments error:", error);
            alert(error.message || "خطا در باز کردن نظرات.");
        });
    });
}
