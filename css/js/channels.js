import { supabase } from "./config.js";

/* دریافت کاربر فعلی */
async function getCurrentUser() {
    const {
        data: { user },
        error
    } = await supabase.auth.getUser();

    if (error || !user) {
        throw new Error("برای استفاده از کانال‌ها ابتدا وارد حساب شوید.");
    }

    return user;
}

/* دریافت فهرست کانال‌ها */
export async function loadChannels(limit = 50) {
    const { data, error } = await supabase
        .from("channels")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) {
        console.error("Load channels error:", error);
        throw error;
    }

    return data || [];
}

/* دریافت اطلاعات یک کانال */
export async function getChannel(channelId) {
    if (!channelId) {
        throw new Error("شناسه کانال معتبر نیست.");
    }

    const { data, error } = await supabase
        .from("channels")
        .select("*")
        .eq("id", channelId)
        .single();

    if (error) {
        console.error("Get channel error:", error);
        throw error;
    }

    return data;
}

/* ایجاد کانال */
export async function createChannel({
    name,
    description = "",
    avatar_url = "",
    is_private = false
}) {
    const user = await getCurrentUser();

    const channelName = String(name || "").trim();
    const channelDescription = String(description || "").trim();

    if (channelName.length < 3 || channelName.length > 60) {
        throw new Error("نام کانال باید بین ۳ تا ۶۰ حرف باشد.");
    }

    if (channelDescription.length > 500) {
        throw new Error("توضیحات کانال بیش از حد طولانی است.");
    }

    const { data, error } = await supabase
        .from("channels")
        .insert({
            name: channelName,
            description: channelDescription,
            avatar_url,
            is_private: Boolean(is_private),
            owner_id: user.id
        })
        .select()
        .single();

    if (error) {
        console.error("Create channel error:", error);
        throw error;
    }

    const { error: memberError } = await supabase
        .from("channel_members")
        .insert({
            channel_id: data.id,
            user_id: user.id,
            role: "admin"
        });

    if (memberError) {
        console.error("Channel owner membership error:", memberError);
        throw memberError;
    }

    document.dispatchEvent(
        new CustomEvent("channelcreated", {
            detail: { channel: data }
        })
    );

    return data;
}

/* بررسی عضویت */
export async function isChannelMember(channelId) {
    const user = await getCurrentUser();

    const { data, error } = await supabase
        .from("channel_members")
        .select("id")
        .eq("channel_id", channelId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (error) throw error;

    return Boolean(data);
}

/* عضویت در کانال */
export async function joinChannel(channelId) {
    const user = await getCurrentUser();
    const channel = await getChannel(channelId);

    if (channel.is_private) {
        throw new Error("این کانال خصوصی است و عضویت نیاز به اجازه مدیر دارد.");
    }

    if (await isChannelMember(channelId)) {
        return { joined: true };
    }

    const { data, error } = await supabase
        .from("channel_members")
        .insert({
            channel_id: channelId,
            user_id: user.id,
            role: "member"
        })
        .select()
        .single();

    if (error) {
        console.error("Join channel error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("channelmembershipchanged", {
            detail: {
                channelId,
                joined: true
            }
        })
    );

    return {
        joined: true,
        data
    };
}

/* لغو عضویت */
export async function leaveChannel(channelId) {
    const user = await getCurrentUser();
    const channel = await getChannel(channelId);

    if (channel.owner_id === user.id) {
        throw new Error("مدیر اصلی کانال نمی‌تواند بدون واگذاری مدیریت خارج شود.");
    }

    const { error } = await supabase
        .from("channel_members")
        .delete()
        .eq("channel_id", channelId)
        .eq("user_id", user.id);

    if (error) {
        console.error("Leave channel error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("channelmembershipchanged", {
            detail: {
                channelId,
                joined: false
            }
        })
    );

    return true;
}

/* تعداد اعضای کانال */
export async function getChannelMemberCount(channelId) {
    const { count, error } = await supabase
        .from("channel_members")
        .select("id", {
            count: "exact",
            head: true
        })
        .eq("channel_id", channelId);

    if (error) throw error;

    return count || 0;
}

/* دریافت اعضای کانال */
export async function loadChannelMembers(channelId, limit = 100) {
    const { data, error } = await supabase
        .from("channel_members")
        .select(`
            id,
            user_id,
            role,
            created_at,
            profiles (
                id,
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .eq("channel_id", channelId)
        .limit(limit);

    if (error) {
        console.error("Load channel members error:", error);
        throw error;
    }

    return data || [];
}

/* انتشار پست در کانال */
export async function createChannelPost(channelId, content, media = null) {
    const user = await getCurrentUser();

    const text = String(content || "").trim();

    if (!channelId) {
        throw new Error("کانال انتخاب نشده است.");
    }

    if (!text && !media?.url) {
        throw new Error("متن یا رسانه پست را وارد کنید.");
    }

    if (text.length > 5000) {
        throw new Error("متن پست بیش از حد طولانی است.");
    }

    const channel = await getChannel(channelId);

    if (channel.owner_id !== user.id) {
        throw new Error("فقط مدیر اصلی کانال اجازه انتشار پست دارد.");
    }

    const { data, error } = await supabase
        .from("channel_posts")
        .insert({
            channel_id: channelId,
            user_id: user.id,
            content: text || null,
            media_url: media?.url || null,
            media_type: media?.type || null
        })
        .select()
        .single();

    if (error) {
        console.error("Create channel post error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("channelpostcreated", {
            detail: { post: data }
        })
    );

    return data;
}

/* دریافت پست‌های کانال */
export async function loadChannelPosts(channelId, limit = 30) {
    const { data, error } = await supabase
        .from("channel_posts")
        .select(`
            id,
            channel_id,
            user_id,
            content,
            media_url,
            media_type,
            created_at
        `)
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) {
        console.error("Load channel posts error:", error);
        throw error;
    }

    return data || [];
}

/* ساخت کارت کانال */
function createChannelCard(channel, memberCount, joined) {
    const card = document.createElement("article");
    card.className = "channel-card";

    const avatar = document.createElement("img");
    avatar.className = "channel-avatar";
    avatar.src = channel.avatar_url || "";
    avatar.alt = channel.name || "کانال";

    const name = document.createElement("h3");
    name.textContent = channel.name || "کانال بدون نام";

    const description = document.createElement("p");
    description.textContent =
        channel.description || "بدون توضیحات";

    const count = document.createElement("span");
    count.className = "channel-member-count";
    count.textContent =
        new Intl.NumberFormat("fa-IR").format(memberCount) + " عضو";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "channel-membership-button";
    button.textContent = joined ? "عضو هستید" : "عضویت";

    button.disabled = joined;

    button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "در حال عضویت...";

        try {
            await joinChannel(channel.id);
            button.textContent = "عضو شدید";
        } catch (error) {
            alert(error.message);
            button.disabled = false;
            button.textContent = "عضویت";
        }
    });

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "channel-open-button";
    openButton.textContent = "مشاهده کانال";

    openButton.addEventListener("click", () => {
        document.dispatchEvent(
            new CustomEvent("channelopen", {
                detail: { channelId: channel.id }
            })
        );
    });

    card.append(
        avatar,
        name,
        description,
        count,
        button,
        openButton
    );

    return card;
}

/* نمایش کانال‌ها */
export async function renderChannels(container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش کانال‌ها پیدا نشد.");
    }

    target.textContent = "در حال دریافت کانال‌ها...";

    const channels = await loadChannels();

    target.replaceChildren();

    if (!channels.length) {
        const empty = document.createElement("div");
        empty.className = "channels-empty";
        empty.textContent = "هنوز کانالی ایجاد نشده است.";
        target.appendChild(empty);
        return [];
    }

    const {
        data: { user }
    } = await supabase.auth.getUser();

    for (const channel of channels) {
        try {
            const count = await getChannelMemberCount(channel.id);

            let joined = false;

            if (user) {
                const { data, error } = await supabase
                    .from("channel_members")
                    .select("id")
                    .eq("channel_id", channel.id)
                    .eq("user_id", user.id)
                    .maybeSingle();

                if (error) throw error;

                joined = Boolean(data);
            }

            target.appendChild(
                createChannelCard(channel, count, joined)
            );
        } catch (error) {
            console.error(error);
        }
    }

    return channels;
}

/* فرم ایجاد کانال */
export function openCreateChannelModal() {
    const old = document.getElementById("createChannelModal");
    if (old) old.remove();

    const modal = document.createElement("div");
    modal.id = "createChannelModal";
    modal.className = "modal-overlay";

    const panel = document.createElement("div");
    panel.className = "modal-panel";

    const title = document.createElement("h3");
    title.textContent = "ایجاد کانال جدید";

    const form = document.createElement("form");
    form.className = "channel-create-form";

    const name = document.createElement("input");
    name.name = "name";
    name.placeholder = "نام کانال";
    name.required = true;
    name.maxLength = 60;

    const description = document.createElement("textarea");
    description.name = "description";
    description.placeholder = "توضیحات کانال";
    description.maxLength = 500;

    const avatar = document.createElement("input");
    avatar.name = "avatar_url";
    avatar.type = "url";
    avatar.placeholder = "لینک تصویر کانال";

    const privateLabel = document.createElement("label");

    const privateCheckbox = document.createElement("input");
    privateCheckbox.type = "checkbox";
    privateCheckbox.name = "is_private";

    privateLabel.append(
        privateCheckbox,
        document.createTextNode(" کانال خصوصی باشد")
    );

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "ایجاد کانال";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "انصراف";
    cancel.addEventListener("click", () => modal.remove());

    form.append(
        name,
        description,
        avatar,
        privateLabel,
        submit,
        cancel
    );

    form.addEventListener("submit", async event => {
        event.preventDefault();

        submit.disabled = true;
        submit.textContent = "در حال ایجاد...";

        try {
            await createChannel({
                name: name.value,
                description: description.value,
                avatar_url: avatar.value,
                is_private: privateCheckbox.checked
            });

            modal.remove();
        } catch (error) {
            alert(error.message);
        } finally {
            submit.disabled = false;
            submit.textContent = "ایجاد کانال";
        }
    });

    panel.append(title, form);
    modal.appendChild(panel);

    modal.addEventListener("click", event => {
        if (event.target === modal) modal.remove();
    });

    document.body.appendChild(modal);

    return modal;
}

/* راه‌اندازی سیستم کانال‌ها */
export function initChannels(selector = "#channelsList") {
    const container = document.querySelector(selector);

    if (container) {
        renderChannels(container).catch(error => {
            console.error("Channels initialization error:", error);
            container.textContent = "دریافت کانال‌ها ناموفق بود.";
        });
    }

    document.addEventListener("click", event => {
        const button = event.target.closest(
            "[data-create-channel]"
        );

        if (button) {
            openCreateChannelModal();
        }
    });
}
