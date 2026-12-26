import { supabase } from "./config.js";

/* دریافت کاربر واردشده */
async function getCurrentUser() {
    const {
        data: { user },
        error
    } = await supabase.auth.getUser();

    if (error || !user) {
        throw new Error("برای استفاده از این قابلیت ابتدا وارد حساب شوید.");
    }

    return user;
}

/* بررسی دنبال‌کردن یک کاربر */
export async function isFollowing(targetUserId) {
    const user = await getCurrentUser();

    if (!targetUserId || targetUserId === user.id) {
        return false;
    }

    const { data, error } = await supabase
        .from("follows")
        .select("id")
        .eq("follower_id", user.id)
        .eq("following_id", targetUserId)
        .maybeSingle();

    if (error) {
        console.error("Check follow error:", error);
        throw error;
    }

    return Boolean(data);
}

/* دنبال‌کردن کاربر */
export async function followUser(targetUserId) {
    const user = await getCurrentUser();

    if (!targetUserId) {
        throw new Error("شناسه کاربر معتبر نیست.");
    }

    if (targetUserId === user.id) {
        throw new Error("نمی‌توانید خودتان را دنبال کنید.");
    }

    const alreadyFollowing = await isFollowing(targetUserId);

    if (alreadyFollowing) {
        return {
            following: true,
            message: "شما قبلاً این کاربر را دنبال کرده‌اید."
        };
    }

    const { data, error } = await supabase
        .from("follows")
        .insert({
            follower_id: user.id,
            following_id: targetUserId
        })
        .select()
        .single();

    if (error) {
        console.error("Follow error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("followchanged", {
            detail: {
                userId: targetUserId,
                following: true
            }
        })
    );

    return {
        following: true,
        data
    };
}

/* لغو دنبال‌کردن */
export async function unfollowUser(targetUserId) {
    const user = await getCurrentUser();

    if (!targetUserId || targetUserId === user.id) {
        throw new Error("شناسه کاربر معتبر نیست.");
    }

    const { error } = await supabase
        .from("follows")
        .delete()
        .eq("follower_id", user.id)
        .eq("following_id", targetUserId);

    if (error) {
        console.error("Unfollow error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("followchanged", {
            detail: {
                userId: targetUserId,
                following: false
            }
        })
    );

    return {
        following: false
    };
}

/* تغییر وضعیت دنبال‌کردن */
export async function toggleFollow(targetUserId) {
    const following = await isFollowing(targetUserId);

    if (following) {
        return unfollowUser(targetUserId);
    }

    return followUser(targetUserId);
}

/* دریافت تعداد دنبال‌کنندگان */
export async function getFollowersCount(userId) {
    const { count, error } = await supabase
        .from("follows")
        .select("id", {
            count: "exact",
            head: true
        })
        .eq("following_id", userId);

    if (error) {
        console.error("Followers count error:", error);
        throw error;
    }

    return count || 0;
}

/* دریافت تعداد دنبال‌شوندگان */
export async function getFollowingCount(userId) {
    const { count, error } = await supabase
        .from("follows")
        .select("id", {
            count: "exact",
            head: true
        })
        .eq("follower_id", userId);

    if (error) {
        console.error("Following count error:", error);
        throw error;
    }

    return count || 0;
}

/* دریافت فهرست دنبال‌کنندگان */
export async function loadFollowers(userId, limit = 50) {
    const { data, error } = await supabase
        .from("follows")
        .select(`
            follower_id,
            profiles!follows_follower_id_fkey (
                id,
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .eq("following_id", userId)
        .limit(limit);

    if (error) {
        console.error("Load followers error:", error);
        throw error;
    }

    return (data || []).map(item => item.profiles).filter(Boolean);
}

/* دریافت فهرست دنبال‌شوندگان */
export async function loadFollowing(userId, limit = 50) {
    const { data, error } = await supabase
        .from("follows")
        .select(`
            following_id,
            profiles!follows_following_id_fkey (
                id,
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .eq("follower_id", userId)
        .limit(limit);

    if (error) {
        console.error("Load following error:", error);
        throw error;
    }

    return (data || []).map(item => item.profiles).filter(Boolean);
}

/* ساخت دکمه دنبال‌کردن */
export async function createFollowButton(targetUserId, options = {}) {
    const {
        className = "follow-button",
        followingText = "دنبال‌شده",
        followText = "دنبال‌کردن"
    } = options;

    const button = document.createElement("button");

    button.type = "button";
    button.className = className;
    button.dataset.userId = targetUserId;
    button.textContent = "در حال بررسی...";

    const {
        data: { user }
    } = await supabase.auth.getUser();

    if (!user) {
        button.textContent = followText;
        button.disabled = true;
        button.title = "برای دنبال‌کردن وارد حساب شوید.";
        return button;
    }

    if (user.id === targetUserId) {
        button.hidden = true;
        return button;
    }

    let following;

    try {
        following = await isFollowing(targetUserId);
    } catch (error) {
        button.textContent = "خطا";
        button.disabled = true;
        console.error(error);
        return button;
    }

    function updateButton() {
        button.textContent = following ? followingText : followText;
        button.classList.toggle("is-following", following);
        button.setAttribute(
            "aria-pressed",
            String(following)
        );
    }

    updateButton();

    button.addEventListener("click", async () => {
        if (button.disabled) return;

        button.disabled = true;

        try {
            const result = following
                ? await unfollowUser(targetUserId)
                : await followUser(targetUserId);

            following = result.following;
            updateButton();
        } catch (error) {
            console.error(error);
            alert(error.message || "عملیات ناموفق بود.");
        } finally {
            button.disabled = false;
        }
    });

    return button;
}

/* اتصال دکمه‌های موجود در صفحه */
export function initFollowButtons() {
    document.querySelectorAll(
        ".follow-button[data-user-id]"
    ).forEach(async button => {
        const targetUserId = button.dataset.userId;

        if (!targetUserId || button.dataset.followInitialized) {
            return;
        }

        button.dataset.followInitialized = "true";

        try {
            const {
                data: { user }
            } = await supabase.auth.getUser();

            if (!user || user.id === targetUserId) {
                button.hidden = true;
                return;
            }

            let following = await isFollowing(targetUserId);

            function update() {
                button.textContent = following
                    ? "دنبال‌شده"
                    : "دنبال‌کردن";

                button.classList.toggle(
                    "is-following",
                    following
                );
            }

            update();

            button.addEventListener("click", async () => {
                button.disabled = true;

                try {
                    const result = following
                        ? await unfollowUser(targetUserId)
                        : await followUser(targetUserId);

                    following = result.following;
                    update();
                } catch (error) {
                    alert(error.message);
                } finally {
                    button.disabled = false;
                }
            });
        } catch (error) {
            console.error("Follow button error:", error);
        }
    });
}
