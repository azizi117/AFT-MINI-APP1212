import { supabase, showToast } from "./config.js";

let notificationChannel = null;
let notificationCache = [];
let notificationInitialized = false;

const NOTIFICATION_ICONS = {
    like: "❤️",
    comment: "💬",
    follow: "👤",
    message: "✉️",
    mention: "📢",
    group: "👥",
    channel: "📡",
    default: "🔔"
};

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function timeAgo(date) {
    const seconds = Math.floor(
        (Date.now() - new Date(date).getTime()) / 1000
    );

    if (!Number.isFinite(seconds) || seconds < 0) {
        return "همین حالا";
    }

    if (seconds < 60) return "همین حالا";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} دقیقه پیش`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} ساعت پیش`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)} روز پیش`;

    return new Date(date).toLocaleDateString("fa-IR");
}

function getNotificationIcon(type) {
    return NOTIFICATION_ICONS[type] || NOTIFICATION_ICONS.default;
}

function getNotificationText(notification) {
    if (notification.message) {
        return notification.message;
    }

    const username = notification.actor?.username
        ? `@${notification.actor.username}`
        : "یک کاربر";

    const messages = {
        like: `${username} پست شما را پسندید.`,
        comment: `${username} روی پست شما نظر داد.`,
        follow: `${username} شما را دنبال کرد.`,
        message: `${username} برای شما پیام فرستاد.`,
        mention: `${username} شما را در یک پست نام برد.`,
        group: `${username} در گروه شما فعالیت کرد.`,
        channel: `${username} در کانال شما فعالیت کرد.`
    };

    return messages[notification.type] || `${username} یک اعلان جدید فرستاد.`;
}

function renderNotification(notification) {
    const actor = notification.actor || {};
    const avatar = actor.avatar_url ||
        "https://placehold.co/100x100/171717/d4af37?text=H";

    const username = actor.username || "کاربر";
    const icon = getNotificationIcon(notification.type);
    const message = getNotificationText(notification);
    const unread = !notification.is_read;

    return `
        <article class="notification-item ${unread ? "unread" : ""}"
                 data-notification-id="${escapeHTML(notification.id)}">

            <div class="notification-avatar">
                <img src="${escapeHTML(avatar)}"
                     alt="${escapeHTML(username)}"
                     onerror="this.src='https://placehold.co/100x100/171717/d4af37?text=H'">

                <span class="notification-type-icon">
                    ${icon}
                </span>
            </div>

            <div class="notification-content">
                <p>${escapeHTML(message)}</p>
                <time>${escapeHTML(timeAgo(notification.created_at))}</time>
            </div>

            ${unread ? `
                <span class="notification-unread-dot"></span>
            ` : ""}

        </article>
    `;
}

export async function loadNotifications() {
    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

    if (authError || !user) {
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
        console.error("Notifications error:", error);
        showToast("بارگذاری اعلان‌ها ناموفق بود.", "error");
        return [];
    }

    notificationCache = data || [];

    await loadNotificationActors();

    renderNotifications();

    return notificationCache;
}

async function loadNotificationActors() {
    const actorIds = [
        ...new Set(
            notificationCache
                .map(item => item.actor_id)
                .filter(Boolean)
        )
    ];

    if (!actorIds.length) return;

    const { data, error } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", actorIds);

    if (error) {
        console.warn("Could not load notification profiles:", error);
        return;
    }

    const profiles = new Map(
        (data || []).map(profile => [profile.id, profile])
    );

    notificationCache = notificationCache.map(notification => ({
        ...notification,
        actor: profiles.get(notification.actor_id) || null
    }));
}

export function renderNotifications() {
    const container = document.getElementById("notificationsList");

    if (!container) return;

    if (!notificationCache.length) {
        container.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">🔔</div>
                <h3>هنوز اعلانی نداری</h3>
                <p>وقتی کسی با حساب تو تعامل کند، اینجا نمایش داده می‌شود.</p>
            </div>
        `;
        updateNotificationBadge();
        return;
    }

    container.innerHTML = notificationCache
        .map(renderNotification)
        .join("");

    updateNotificationBadge();
}

export async function markNotificationRead(notificationId) {
    const { data: { user } } = await supabase.auth.getUser();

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

export async function markAllNotificationsRead() {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return false;

    const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", user.id)
        .eq("is_read", false);

    if (error) {
        console.error(error);
        showToast("علامت‌گذاری اعلان‌ها انجام نشد.", "error");
        return false;
    }

    notificationCache = notificationCache.map(item => ({
        ...item,
        is_read: true
    }));

    renderNotifications();
    showToast("همه اعلان‌ها خوانده شدند.", "success");

    return true;
}

export async function deleteNotification(notificationId) {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return false;

    const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("id", notificationId)
        .eq("user_id", user.id);

    if (error) {
        console.error(error);
        showToast("حذف اعلان ناموفق بود.", "error");
        return false;
    }

    notificationCache = notificationCache.filter(
        item => item.id !== notificationId
    );

    renderNotifications();
    showToast("اعلان حذف شد.", "success");

    return true;
}

export function getUnreadNotificationCount() {
    return notificationCache.filter(item => !item.is_read).length;
}

export function updateNotificationBadge() {
    const count = getUnreadNotificationCount();

    const badge = document.getElementById("notificationBadge");

    if (!badge) return;

    badge.textContent = count > 99 ? "99+" : String(count);
    badge.hidden = count === 0;
}

export function subscribeToNotifications() {
    if (notificationChannel) {
        supabase.removeChannel(notificationChannel);
        notificationChannel = null;
    }

    supabase.auth.getUser().then(({ data: { user } }) => {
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
                    const newNotification = payload.new;

                    notificationCache.unshift(newNotification);

                    await loadNotificationActors();

                    renderNotifications();

                    showToast("اعلان جدید دریافت شد 🔔", "info");
                }
            )
            .subscribe();
    });
}

export function unsubscribeFromNotifications() {
    if (!notificationChannel) return;

    supabase.removeChannel(notificationChannel);
    notificationChannel = null;
}

export function initNotifications() {
    if (notificationInitialized) return;

    notificationInitialized = true;

    const markAllButton = document.getElementById(
        "markAllNotificationsRead"
    );

    if (markAllButton) {
        markAllButton.addEventListener("click", markAllNotificationsRead);
    }

    const container = document.getElementById("notificationsList");

    if (container) {
        container.addEventListener("click", async event => {
            const item = event.target.closest(".notification-item");

            if (!item) return;

            const notificationId = item.dataset.notificationId;

            if (notificationId) {
                await markNotificationRead(notificationId);
            }
        });
    }

    loadNotifications();
    subscribeToNotifications();
}
