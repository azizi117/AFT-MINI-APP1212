import { supabase } from "./config.js";

let activeChannel = null;
let activeConversationId = null;
let messageSubscription = null;

/* دریافت کاربر فعلی */
async function getCurrentUser() {
    const {
        data: { user },
        error
    } = await supabase.auth.getUser();

    if (error || !user) {
        throw new Error("برای پیام‌دادن ابتدا وارد حساب شوید.");
    }

    return user;
}

/* پیدا کردن یا ایجاد گفتگوی خصوصی */
export async function getOrCreateConversation(otherUserId) {
    const user = await getCurrentUser();

    if (!otherUserId || otherUserId === user.id) {
        throw new Error("کاربر مقصد معتبر نیست.");
    }

    const { data: existing, error: findError } = await supabase
        .from("conversations")
        .select("id")
        .or(
            `and(user_one.eq.${user.id},user_two.eq.${otherUserId}),and(user_one.eq.${otherUserId},user_two.eq.${user.id})`
        )
        .maybeSingle();

    if (findError) {
        console.error("Find conversation error:", findError);
        throw findError;
    }

    if (existing) return existing.id;

    const userOne = user.id < otherUserId ? user.id : otherUserId;
    const userTwo = user.id < otherUserId ? otherUserId : user.id;

    const { data, error } = await supabase
        .from("conversations")
        .insert({
            user_one: userOne,
            user_two: userTwo
        })
        .select("id")
        .single();

    if (error) {
        console.error("Create conversation error:", error);
        throw error;
    }

    return data.id;
}

/* دریافت پیام‌های یک گفتگو */
export async function loadMessages(conversationId, limit = 50) {
    if (!conversationId) {
        throw new Error("شناسه گفتگو معتبر نیست.");
    }

    const { data, error } = await supabase
        .from("messages")
        .select(`
            id,
            conversation_id,
            sender_id,
            content,
            media_url,
            media_type,
            created_at
        `)
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) {
        console.error("Load messages error:", error);
        throw error;
    }

    return (data || []).reverse();
}

/* ارسال پیام */
export async function sendMessage(conversationId, content, media = null) {
    const user = await getCurrentUser();

    const text = String(content || "").trim();

    if (!conversationId) {
        throw new Error("گفتگو انتخاب نشده است.");
    }

    if (!text && !media?.url) {
        throw new Error("متن یا فایل پیام را وارد کنید.");
    }

    if (text.length > 5000) {
        throw new Error("متن پیام بیش از حد طولانی است.");
    }

    const payload = {
        conversation_id: conversationId,
        sender_id: user.id,
        content: text || null,
        media_url: media?.url || null,
        media_type: media?.type || null
    };

    const { data, error } = await supabase
        .from("messages")
        .insert(payload)
        .select()
        .single();

    if (error) {
        console.error("Send message error:", error);
        throw error;
    }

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

    if (error) {
        console.error("Delete message error:", error);
        throw error;
    }

    return true;
}

/* دریافت گفتگوهای کاربر */
export async function loadConversations() {
    const user = await getCurrentUser();

    const { data, error } = await supabase
        .from("conversations")
        .select(`
            id,
            user_one,
            user_two,
            created_at
        `)
        .or(
            `user_one.eq.${user.id},user_two.eq.${user.id}`
        )
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Load conversations error:", error);
        throw error;
    }

    const conversations = data || [];

    const otherIds = conversations.map(item =>
        item.user_one === user.id
            ? item.user_two
            : item.user_one
    );

    if (!otherIds.length) return [];

    const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url,is_verified")
        .in("id", otherIds);

    if (profileError) throw profileError;

    const profileMap = new Map(
        (profiles || []).map(profile => [profile.id, profile])
    );

    return conversations.map(conversation => {
        const otherId = conversation.user_one === user.id
            ? conversation.user_two
            : conversation.user_one;

        return {
            ...conversation,
            other_user: profileMap.get(otherId) || null
        };
    });
}

/* نمایش یک پیام */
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
        if (message.media_type === "video") {
            const video = document.createElement("video");
            video.src = message.media_url;
            video.controls = true;
            video.playsInline = true;
            item.appendChild(video);
        } else {
            const image = document.createElement("img");
            image.src = message.media_url;
            image.alt = "تصویر پیام";
            image.loading = "lazy";
            item.appendChild(image);
        }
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

/* قطع اشتراک قبلی */
function stopMessageSubscription() {
    if (messageSubscription) {
        supabase.removeChannel(messageSubscription);
        messageSubscription = null;
    }
}

/* فعال‌کردن پیام زنده */
function subscribeToMessages(conversationId, currentUserId, list) {
    stopMessageSubscription();

    messageSubscription = supabase
        .channel(`messages-${conversationId}`)
        .on(
            "postgres_changes",
            {
                event: "INSERT",
                schema: "public",
                table: "messages",
                filter: `conversation_id=eq.${conversationId}`
            },
            payload => {
                const message = payload.new;

                if (message.sender_id === currentUserId) {
                    return;
                }

                list.appendChild(
                    createMessageElement(message, currentUserId)
                );

                list.scrollTop = list.scrollHeight;
            }
        )
        .subscribe();
}

/* بازکردن صفحه گفتگوی خصوصی */
export async function openConversation(otherUserId, container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش گفتگو پیدا نشد.");
    }

    const user = await getCurrentUser();

    const conversationId =
        await getOrCreateConversation(otherUserId);

    activeConversationId = conversationId;

    const { data: otherProfile, error: profileError } =
        await supabase
            .from("profiles")
            .select("id,username,full_name,avatar_url")
            .eq("id", otherUserId)
            .single();

    if (profileError) throw profileError;

    const wrapper = document.createElement("section");
    wrapper.className = "chat-window";

    const header = document.createElement("div");
    header.className = "chat-header";

    const avatar = document.createElement("img");
    avatar.className = "chat-avatar";
    avatar.src = otherProfile.avatar_url || "";
    avatar.alt = "تصویر کاربر";

    const name = document.createElement("strong");
    name.textContent =
        otherProfile.full_name ||
        otherProfile.username ||
        "کاربر";

    header.append(avatar, name);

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
        const messages = await loadMessages(conversationId);

        list.replaceChildren();

        messages.forEach(message => {
            list.appendChild(
                createMessageElement(message, user.id)
            );
        });

        list.scrollTop = list.scrollHeight;

        subscribeToMessages(conversationId, user.id, list);
    } catch (error) {
        list.textContent = "دریافت پیام‌ها ناموفق بود.";
        throw error;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const content = input.value.trim();

        if (!content) return;

        send.disabled = true;
        send.textContent = "ارسال...";

        try {
            const message = await sendMessage(
                conversationId,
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

    return conversationId;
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

        if (!profile) return;

        const button = document.createElement("button");
        button.type = "button";
        button.className = "conversation-item";

        const avatar = document.createElement("img");
        avatar.src = profile.avatar_url || "";
        avatar.alt = "";

        const name = document.createElement("strong");
        name.textContent =
            profile.full_name ||
            profile.username ||
            "کاربر";

        button.append(avatar, name);

        button.addEventListener("click", () => {
            const chatContainer =
                document.querySelector("#chatWindow");

            if (!chatContainer) {
                alert("محل نمایش گفتگوی انتخاب‌شده پیدا نشد.");
                return;
            }

            openConversation(
                profile.id,
                chatContainer
            ).catch(error => alert(error.message));
        });

        target.appendChild(button);
    });

    return conversations;
}

/* شروع سیستم پیام‌ها */
export function initMessages() {
    const list = document.querySelector("#conversationList");

    if (list) {
        renderConversations(list).catch(error => {
            console.error("Messages initialization error:", error);
        });
    }

    document.addEventListener("click", event => {
        const button = event.target.closest(
            "[data-message-user]"
        );

        if (!button) return;

        const targetUserId = button.dataset.messageUser;
        const chatContainer = document.querySelector("#chatWindow");

        if (!chatContainer) return;

        openConversation(targetUserId, chatContainer)
            .catch(error => alert(error.message));
    });
}

/* خروج از گفتگوی فعال */
export function closeConversation() {
    stopMessageSubscription();
    activeConversationId = null;
    activeChannel = null;
}
