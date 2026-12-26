import { supabase } from "./config.js";

let currentPostId = null;
let commentsContainer = null;

/* دریافت نظرات یک پست */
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

    if (error) {
        console.error("Load comments error:", error);
        throw error;
    }

    return data || [];
}

/* ثبت نظر جدید */
export async function createComment(postId, content) {
    const text = String(content || "").trim();

    if (!postId) {
        throw new Error("شناسه پست معتبر نیست.");
    }

    if (!text) {
        throw new Error("متن نظر را وارد کنید.");
    }

    if (text.length > 2000) {
        throw new Error("متن نظر نباید بیشتر از ۲۰۰۰ حرف باشد.");
    }

    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
        throw new Error("برای ثبت نظر ابتدا وارد حساب شوید.");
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

    if (error) {
        console.error("Create comment error:", error);
        throw error;
    }

    return data;
}

/* حذف نظر */
export async function deleteComment(commentId) {
    if (!commentId) {
        throw new Error("شناسه نظر معتبر نیست.");
    }

    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const { error } = await supabase
        .from("comments")
        .delete()
        .eq("id", commentId)
        .eq("user_id", user.id);

    if (error) {
        console.error("Delete comment error:", error);
        throw error;
    }

    return true;
}

/* شمارش نظرات */
export async function getCommentCount(postId) {
    const { count, error } = await supabase
        .from("comments")
        .select("*", {
            count: "exact",
            head: true
        })
        .eq("post_id", postId);

    if (error) {
        console.error("Comment count error:", error);
        return 0;
    }

    return count || 0;
}

/* ساخت ظاهر یک نظر */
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
    avatar.src = profile.avatar_url || "";
    avatar.alt = name;

    avatar.onerror = () => {
        avatar.style.display = "none";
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

    body.appendChild(header);
    body.appendChild(message);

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

/* باز کردن پنجره نظرات */
export async function openComments(postId) {
    currentPostId = postId;

    const oldModal = document.getElementById("commentsModal");

    if (oldModal) oldModal.remove();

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

    closeButton.addEventListener("click", () => modal.remove());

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

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "ارسال";

    form.append(input, submit);
    panel.append(header, commentsContainer, form);
    modal.appendChild(panel);

    modal.addEventListener("click", event => {
        if (event.target === modal) modal.remove();
    });

    document.body.appendChild(modal);

    try {
        await refreshComments(postId);
    } catch (error) {
        commentsContainer.textContent =
            "دریافت نظرات ناموفق بود: " + error.message;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const content = input.value.trim();

        if (!content) return;

        submit.disabled = true;
        submit.textContent = "در حال ارسال...";

        try {
            await createComment(postId, content);

            input.value = "";

            await refreshComments(postId);

            document.dispatchEvent(
                new CustomEvent("commentcreated", {
                    detail: { postId }
                })
            );
        } catch (error) {
            alert(error.message);
        } finally {
            submit.disabled = false;
            submit.textContent = "ارسال";
        }
    });

    input.focus();

    return modal;
}

/* تازه‌سازی فهرست نظرات */
export async function refreshComments(postId) {
    if (!commentsContainer) return;

    const {
        data: { user }
    } = await supabase.auth.getUser();

    const comments = await loadComments(postId);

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

/* اتصال دکمه‌های نظرات */
export function initComments() {
    document.addEventListener("click", event => {
        const button = event.target.closest(
            ".comment-button[data-post-id]"
        );

        if (!button) return;

        openComments(button.dataset.postId).catch(error => {
            console.error(error);
            alert(error.message);
        });
    });
}
