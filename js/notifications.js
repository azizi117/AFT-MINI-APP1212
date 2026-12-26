import { supabase } from "./config.js";

let notificationChannel = null;
let notificationCache = [];
let initialized = false;

const ICONS = {
    like: "❤️",
    comment: "💬",
    follow: "👤",
    message: "✉️",
    mention: "📢",
    group: "👥",
    channel: "📡",
    default: "🔔"
};

async function getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) return null;

    return data.user;
}

function notify(message, type = "info") {
    if (typeof window.showToast === "function") {
        window.showToast(message, type);
        return;
    }

    const container = document.getElementById("toastContainer");

    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => toast.remove(), 3500);
}

function timeAgo(date) {
    const seconds = Math.floor(
        (Date.now() - new Date(date).getTime()) / 1000
    );

    if (!Number.isFinite(seconds) || seconds < 0) {
        return "همین حالا";
    }

    if (seconds < 60) return "همین حالا";

    if (seconds < 3600) {
        return `${Math.floor(seconds / 60)} دقیقه پیش`;
    }

    if (seconds < 86400) {
        return `${Math.floor(seconds / 3600)} ساعت پیش`;
    }

    if (seconds < 604800) {
        return `${Math.floor(seconds / 86400)} روز پیش`;
    }

    return new Date(date).toLocaleDateString("fa-IR");
}

function getText(notification) {
    if (notification.message) {
        return notification.message;
    }

    const username = notification.actor?.username
        ? "@" + notification.actor.username
        : "یک کاربر";

    const messages = {
        like: `${username} پست شما را پسندید.`,
        comment: `${username} روی پست شما نظر داد.`,
        follow: `${username} شما را دنبال کرد.`,
        message: `${username} برای شما پیام فرستاد.`,
        mention: `${username} شما را نام برد.`,
        group: `${username} در گروه فعالیت کرد.`,
        channel: `${username} در کانال فعالیت کرد.`
    };

    return messages[notification.type] ||
        `${username} یک اعلان جدید فرستاد.`;
}

/* دریافت اطلاعات کاربران اعلان‌ها */
async function loadActors() {
    const ids = [
        ...new Set(
            notificationCache
                .map(item => item.actor_id)
                .filter(Boolean)
        )
    ];

    if (!ids.length) return;

    const { data, error } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", ids);

    if (error) {
        console.error("Notification profiles error:", error);
        return;
    }

    const profiles = new Map(
        (data || []).map(profile => [profile.id, profile])
    );

    notificationCache = notificationCache.map(item => ({
        ...item,
        actor: profiles.get(item.actor_id) || null
    }));
}

/* دریافت اعلان‌ها */
export async function loadNotifications() {
    const user = await getCurrentUser();

    if (!user) {
        notificationCache = [];
        renderNotifications();
        return [];
    }

    const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100);

    if (error) {
        console.error("Load notifications:", error);
        notify("بارگذاری اعلان‌ها ناموفق بود.", "error");
        return [];
    }

    notificationCache = data || [];

    await loadActors();

    renderNotifications();

    return notificationCache;
}

/* ساخت کارت اعلان */
function createNotificationElement(notification) {
    const item = document.createElement("article");

    item.className = "notification-item";

    if (!notification.is_read) {
        item.classList.add("unread");
    }

    item.dataset.notificationId = notification.id;

    const avatarBox = document.createElement("div");
    avatarBox.className = "notification-avatar";

    const avatar = document.createElement("img");

    avatar.src =
        notification.actor?.avatar_url || "";

    avatar.alt =
        notification.actor?.username || "کاربر";

    const icon = document.createElement("span");

    icon.className = "notification-type-icon";
    icon.textContent = ICONS[notification.type] || ICONS.default;

    avatarBox.append(avatar, icon);

    const content = document.createElement("div");
    content.className = "notification-content";

    const message = document.createElement("p");
    message.textContent = getText(notification);

    const time = document.createElement("time");
    time.textContent = timeAgo(notification.created_at);

    content.append(message, time);

    item.append(avatarBox, content);

    if (!notification.is_read) {
        const dot = document.createElement("span");
        dot.className = "notification-unread-dot";
        item.appendChild(dot);
    }

    const remove = document.createElement("button");

    remove.type = "button";
    remove.className = "notification-delete";
    remove.textContent = "×";
    remove.title = "حذف اعلان";

    remove.addEventListener("click", async event => {
        event.stopPropagation();

        const success = await deleteNotification(notification.id);

        if (success) {
            item.remove();
        }
    });

    item.appendChild(remove);

    return item;
}

/* نمایش اعلان‌ها */
export function renderNotifications() {
    const container = document.getElementById("notificationsList");

    if (!container) {
        updateNotificationBadge();
        return;
    }

    container.replaceChildren();

    if (!notificationCache.length) {
        const empty = document.createElement("div");

        empty.className = "empty-state";

        const icon = document.createElement("div");
        icon.className = "empty-state-icon";
        icon.textContent = "🔔";

        const title = document.createElement("h3");
        title.textContent = "هنوز اعلانی نداری";

        const description = document.createElement("p");
        description.textContent =
            "اعلان‌های جدید اینجا نمایش داده می‌شوند.";

        empty.append(icon, title, description);

        container.appendChild(empty);

        updateNotificationBadge();
        return;
    }

    notificationCache.forEach(notification => {
        container.appendChild(
            createNotificationElement(notification)
        );
    });

    updateNotificationBadge();
}

/* خواندن یک اعلان */
export async function markNotificationRead(notificationId) {
    const user = await getCurrentUser();

    if (!user) return false;

    const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", notificationId)
        .eq("user_id", user.id);

    if (error) {
        console.error(error);
        return false;
    }

    notificationCache = notificationCache.map(item =>
        item.id === notificationId
            ? { ...item, is_read: true }
            : item
    );

    renderNotifications();

    return true;
}

/* خواندن همه اعلان‌ها */
export async function markAllNotificationsRead() {
    const user = await getCurrentUser();

    if (!user) return false;

    const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", user.id)
        .eq("is_read", false);

    if (error) {
        console.error(error);
        notify("عملیات ناموفق بود.", "error");
        return false;
    }

    notificationCache = notificationCache.map(item => ({
        ...item,
        is_read: true
    }));

    renderNotifications();

    notify("همه اعلان‌ها خوانده شدند.", "success");

    return true;
}

/* حذف اعلان */
export async function deleteNotification(notificationId) {
    const user = await getCurrentUser();

    if (!user) return false;

    const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("id", notificationId)
        .eq("user_id", user.id);

    if (error) {
        console.error(error);
        notify("حذف اعلان ناموفق بود.", "error");
        return false;
    }

    notificationCache = notificationCache.filter(
        item => item.id !== notificationId
    );

    renderNotifications();

    return true;
}

/* تعداد اعلان‌های خوانده‌نشده */
export function getUnreadNotificationCount() {
    return notificationCache.filter(
        item => !item.is_read
    ).length;
}

/* به‌روزرسانی نشان اعلان */
export function updateNotificationBadge() {
    const count = getUnreadNotificationCount();

    const badge = document.getElementById("notificationBadge");

    if (!badge) return;

    badge.textContent = count > 99
        ? "99+"
        : String(count);

    badge.hidden = count === 0;
}

/* دریافت اعلان زنده */
export function subscribeToNotifications() {
    unsubscribeFromNotifications();

    getCurrentUser().then(user => {
        if (!user) return;

        notificationChannel = supabase
            .channel(`notifications-${user.id}`)
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "notifications",
                    filter: `user_id=eq.${user.id}`
                },
                async payload => {
                    const exists = notificationCache.some(
                        item => item.id === payload.new.id
                    );

                    if (exists) return;

                    notificationCache.unshift(payload.new);

                    await loadActors();

                    renderNotifications();

                    notify("اعلان جدید دریافت شد 🔔", "info");
                }
            )
            .subscribe();
    });
}

/* قطع اعلان زنده */
export function unsubscribeFromNotifications() {
    if (!notificationChannel) return;

    supabase.removeChannel(notificationChannel);

    notificationChannel = null;
}

/* راه‌اندازی */
export function initNotifications() {
    if (initialized) return;

    initialized = true;

    const markAllButton = document.getElementById(
        "markAllNotificationsRead"
    );

    if (markAllButton) {
        markAllButton.addEventListener(
            "click",
            markAllNotificationsRead
        );
    }

    const container = document.getElementById("notificationsList");

    if (container) {
        container.addEventListener("click", async event => {
            const item = event.target.closest(
                ".notification-item"
            );

            if (!item) return;

            const id = item.dataset.notificationId;

            if (id) {
                await markNotificationRead(id);
            }
        });
    }

    loadNotifications();

    subscribeToNotifications();
}
