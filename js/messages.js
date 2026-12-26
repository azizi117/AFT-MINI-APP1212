import { supabase } from "./config.js";

let activeSubscription = null;
let activeConversationUser = null;
let initialized = false;

async function getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        throw new Error("ابتدا وارد حساب خود شوید.");
    }

    return data.user;
}

function getConversationFilter(userId, otherUserId) {
    return `and(sender_id.eq.${userId},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${userId})`;
}

/* دریافت پیام‌های یک کاربر */
export async function loadMessages(otherUserId, limit = 100) {
    const user = await getCurrentUser();

    if (!otherUserId || otherUserId === user.id) {
        throw new Error("کاربر مقصد معتبر نیست.");
    }

    const { data, error } = await supabase
        .from("messages")
        .select("*")
        .or(getConversationFilter(user.id, otherUserId))
        .order("created_at", { ascending: true })
        .limit(limit);

    if (error) throw error;

    return data || [];
}

/* ارسال پیام */
export async function sendMessage(otherUserId, content) {
    const user = await getCurrentUser();

    const text = String(content || "").trim();

    if (!otherUserId || otherUserId === user.id) {
        throw new Error("کاربر مقصد معتبر نیست.");
    }

    if (!text) {
        throw new Error("متن پیام را وارد کنید.");
    }

    if (text.length > 5000) {
        throw new Error("متن پیام بیش از حد طولانی است.");
    }

    const { data, error } = await supabase
        .from("messages")
        .insert({
            sender_id: user.id,
            receiver_id: otherUserId,
            content: text
        })
        .select()
        .single();

    if (error) throw error;

    return data;
}

/* حذف پیام خود کاربر */
export async function deleteMessage(messageId) {
    const user = await getCurrentUser();

    const { error } = await supabase
        .from("messages")
        .delete()
        .eq("id", messageId)
        .eq("sender_id", user.id);

    if (error) throw error;

    return true;
}

/* ساخت ظاهر پیام */
function createMessageElement(message, currentUserId) {
    const mine = message.sender_id === currentUserId;

    const item = document.createElement("div");

    item.className = mine
        ? "message-bubble message-mine"
        : "message-bubble message-other";

    if (message.content) {
        const text = document.createElement("p");

        text.className = "message-text";
        text.textContent = message.content;

        item.appendChild(text);
    }

    if (message.media_url) {
        const media = document.createElement(
            message.media_type === "video" ? "video" : "img"
        );

        media.src = message.media_url;

        if (media.tagName === "VIDEO") {
            media.controls = true;
            media.playsInline = true;
        } else {
            media.alt = "تصویر پیام";
            media.loading = "lazy";
        }

        item.appendChild(media);
    }

    const time = document.createElement("time");

    time.className = "message-time";

    time.textContent = new Intl.DateTimeFormat("fa-IR", {
        hour: "2-digit",
        minute: "2-digit"
    }).format(new Date(message.created_at));

    item.appendChild(time);

    if (mine) {
        const remove = document.createElement("button");

        remove.type = "button";
        remove.className = "message-delete";
        remove.textContent = "حذف";

        remove.addEventListener("click", async () => {
            if (!confirm("این پیام حذف شود؟")) return;

            try {
                await deleteMessage(message.id);
                item.remove();
            } catch (error) {
                alert(error.message);
            }
        });

        item.appendChild(remove);
    }

    return item;
}

/* قطع پیام زنده */
function stopSubscription() {
    if (activeSubscription) {
        supabase.removeChannel(activeSubscription);
        activeSubscription = null;
    }
}

/* پیام زنده */
function subscribeMessages(otherUserId, currentUserId, list) {
    stopSubscription();

    activeSubscription = supabase
        .channel(`private-${currentUserId}-${otherUserId}`)
        .on(
            "postgres_changes",
            {
                event: "INSERT",
                schema: "public",
                table: "messages"
            },
            payload => {
                const message = payload.new;

                const belongsToChat =
                    (
                        message.sender_id === currentUserId &&
                        message.receiver_id === otherUserId
                    ) ||
                    (
                        message.sender_id === otherUserId &&
                        message.receiver_id === currentUserId
                    );

                if (!belongsToChat) return;

                if (message.sender_id === currentUserId) return;

                list.appendChild(
                    createMessageElement(message, currentUserId)
                );

                list.scrollTop = list.scrollHeight;
            }
        )
        .subscribe();
}

/* دریافت اطلاعات کاربر مقصد */
async function getOtherProfile(userId) {
    const { data, error } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url,is_verified")
        .eq("id", userId)
        .single();

    if (error) throw error;

    return data;
}

/* بازکردن گفتگو */
export async function openConversation(otherUserId, container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش گفتگو پیدا نشد.");
    }

    const user = await getCurrentUser();

    const profile = await getOtherProfile(otherUserId);

    activeConversationUser = otherUserId;

    const wrapper = document.createElement("section");
    wrapper.className = "chat-window";

    const header = document.createElement("div");
    header.className = "chat-header";

    const avatar = document.createElement("img");

    avatar.className = "chat-avatar";
    avatar.src = profile.avatar_url || "";
    avatar.alt = "تصویر کاربر";

    const name = document.createElement("strong");

    name.textContent =
        profile.full_name ||
        profile.username ||
        "کاربر";

    const back = document.createElement("button");

    back.type = "button";
    back.className = "chat-back";
    back.textContent = "بازگشت";

    back.addEventListener("click", closeConversation);

    header.append(back, avatar, name);

    const list = document.createElement("div");

    list.className = "chat-messages";
    list.textContent = "در حال دریافت پیام‌ها...";

    const form = document.createElement("form");

    form.className = "chat-form";

    const input = document.createElement("textarea");

    input.placeholder = "پیام خود را بنویسید...";
    input.maxLength = 5000;
    input.rows = 1;

    const send = document.createElement("button");

    send.type = "submit";
    send.textContent = "ارسال";

    form.append(input, send);

    wrapper.append(header, list, form);

    target.replaceChildren(wrapper);

    try {
        const messages = await loadMessages(otherUserId);

        list.replaceChildren();

        messages.forEach(message => {
            list.appendChild(
                createMessageElement(message, user.id)
            );
        });

        list.scrollTop = list.scrollHeight;

        subscribeMessages(otherUserId, user.id, list);

    } catch (error) {
        list.textContent = "دریافت پیام‌ها ناموفق بود.";
        throw error;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const content = input.value.trim();

        if (!content) return;

        send.disabled = true;
        send.textContent = "در حال ارسال...";

        try {
            const message = await sendMessage(
                otherUserId,
                content
            );

            list.appendChild(
                createMessageElement(message, user.id)
            );

            list.scrollTop = list.scrollHeight;

            input.value = "";

        } catch (error) {
            alert(error.message);

        } finally {
            send.disabled = false;
            send.textContent = "ارسال";
            input.focus();
        }
    });

    return true;
}

/* فهرست گفتگوها */
export async function loadConversations() {
    const user = await getCurrentUser();

    const { data, error } = await supabase
        .from("messages")
        .select("*")
        .or(
            `sender_id.eq.${user.id},receiver_id.eq.${user.id}`
        )
        .order("created_at", { ascending: false });

    if (error) throw error;

    const conversations = new Map();

    (data || []).forEach(message => {
        const otherId = message.sender_id === user.id
            ? message.receiver_id
            : message.sender_id;

        if (!otherId || conversations.has(otherId)) return;

        conversations.set(otherId, {
            user_id: otherId,
            last_message: message
        });
    });

    const ids = [...conversations.keys()];

    if (!ids.length) return [];

    const { data: profiles, error: profileError } =
        await supabase
            .from("profiles")
            .select("id,username,full_name,avatar_url,is_verified")
            .in("id", ids);

    if (profileError) throw profileError;

    const profileMap = new Map(
        (profiles || []).map(profile => [profile.id, profile])
    );

    return [...conversations.values()].map(item => ({
        ...item,
        other_user: profileMap.get(item.user_id) || null
    })).filter(item => item.other_user);
}

/* نمایش فهرست گفتگوها */
export async function renderConversations(container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش گفتگوها پیدا نشد.");
    }

    target.textContent = "در حال دریافت گفتگوها...";

    const conversations = await loadConversations();

    target.replaceChildren();

    if (!conversations.length) {
        const empty = document.createElement("div");

        empty.className = "conversations-empty";
        empty.textContent = "هنوز گفتگویی ندارید.";

        target.appendChild(empty);

        return [];
    }

    conversations.forEach(conversation => {
        const profile = conversation.other_user;

        const button = document.createElement("button");

        button.type = "button";
        button.className = "conversation-item";

        const avatar = document.createElement("img");

        avatar.src = profile.avatar_url || "";
        avatar.alt = "";

        const details = document.createElement("div");

        const name = document.createElement("strong");

        name.textContent =
            profile.full_name ||
            profile.username ||
            "کاربر";

        const preview = document.createElement("p");

        preview.textContent =
            conversation.last_message.content || "رسانه";

        details.append(name, preview);
        button.append(avatar, details);

        button.addEventListener("click", () => {
            const chat = document.querySelector("#chatWindow");

            if (!chat) {
                alert("محل نمایش گفتگو پیدا نشد.");
                return;
            }

            openConversation(profile.id, chat)
                .catch(error => alert(error.message));
        });

        target.appendChild(button);
    });

    return conversations;
}

/* شروع سیستم پیام‌ها */
export function initMessages() {
    if (initialized) return;

    initialized = true;

    const list = document.querySelector("#conversationList");

    if (list) {
        renderConversations(list).catch(error => {
            console.error("Messages error:", error);
            list.textContent = "خطا در دریافت گفتگوها.";
        });
    }

    document.addEventListener("click", event => {
        const button = event.target.closest("[data-message-user]");

        if (!button) return;

        const userId = button.dataset.messageUser;

        const chat = document.querySelector("#chatWindow");

        if (!chat) return;

        openConversation(userId, chat)
            .catch(error => alert(error.message));
    });
}

/* بستن گفتگو */
export function closeConversation() {
    stopSubscription();

    activeConversationUser = null;
}
