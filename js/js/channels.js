import { supabase } from "./config.js";

let initialized = false;

async function getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        throw new Error("ابتدا وارد حساب خود شوید.");
    }

    return data.user;
}

function emit(name, detail = {}) {
    document.dispatchEvent(new CustomEvent(name, { detail }));
}

/* دریافت کانال‌ها */
export async function loadChannels(limit = 50) {
    const { data, error } = await supabase
        .from("channels")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) throw error;

    return data || [];
}

/* دریافت کانال */
export async function getChannel(channelId) {
    if (!channelId) throw new Error("شناسه کانال معتبر نیست.");

    const { data, error } = await supabase
        .from("channels")
        .select("*")
        .eq("id", channelId)
        .single();

    if (error) throw error;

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

/* ساخت کانال */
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
        throw new Error("توضیحات بیش از حد طولانی است.");
    }

    const { data: channel, error } = await supabase
        .from("channels")
        .insert({
            name: channelName,
            description: channelDescription,
            avatar_url: String(avatar_url || "").trim(),
            is_private: Boolean(is_private),
            owner_id: user.id
        })
        .select()
        .single();

    if (error) throw error;

    const { error: memberError } = await supabase
        .from("channel_members")
        .insert({
            channel_id: channel.id,
            user_id: user.id,
            role: "admin"
        });

    if (memberError) {
        console.error(memberError);
        throw new Error("کانال ساخته شد اما عضویت مدیر ثبت نشد.");
    }

    emit("channelcreated", { channel });

    return channel;
}

/* عضویت */
export async function joinChannel(channelId) {
    const channel = await getChannel(channelId);

    if (channel.is_private) {
        throw new Error("این کانال خصوصی است.");
    }

    if (await isChannelMember(channelId)) {
        return { joined: true, alreadyMember: true };
    }

    const user = await getCurrentUser();

    const { data, error } = await supabase
        .from("channel_members")
        .insert({
            channel_id: channelId,
            user_id: user.id,
            role: "member"
        })
        .select()
        .single();

    if (error) throw error;

    emit("channelmembershipchanged", {
        channelId,
        joined: true
    });

    return { joined: true, data };
}

/* لغو عضویت */
export async function leaveChannel(channelId) {
    const user = await getCurrentUser();
    const channel = await getChannel(channelId);

    if (channel.owner_id === user.id) {
        throw new Error("مدیر اصلی کانال نمی‌تواند خارج شود.");
    }

    const { error } = await supabase
        .from("channel_members")
        .delete()
        .eq("channel_id", channelId)
        .eq("user_id", user.id);

    if (error) throw error;

    emit("channelmembershipchanged", {
        channelId,
        joined: false
    });

    return true;
}

/* تعداد اعضا */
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

/* دریافت اعضا */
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
        .order("created_at", { ascending: true })
        .limit(limit);

    if (error) throw error;

    return data || [];
}

/* انتشار پست */
export async function createChannelPost(channelId, content, media = null) {
    const user = await getCurrentUser();
    const channel = await getChannel(channelId);

    if (channel.owner_id !== user.id) {
        throw new Error("فقط مدیر اصلی کانال می‌تواند پست منتشر کند.");
    }

    const text = String(content || "").trim();

    if (!text && !media?.url) {
        throw new Error("متن یا رسانه پست را وارد کنید.");
    }

    if (text.length > 5000) {
        throw new Error("متن پست بیش از حد طولانی است.");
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

    if (error) throw error;

    emit("channelpostcreated", { post: data });

    return data;
}

/* دریافت پست‌ها */
export async function loadChannelPosts(channelId, limit = 30) {
    const { data, error } = await supabase
        .from("channel_posts")
        .select("*")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) throw error;

    return data || [];
}

/* نمایش اعضا */
export async function renderChannelMembers(channelId, container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) throw new Error("محل نمایش اعضا پیدا نشد.");

    target.textContent = "در حال دریافت اعضا...";

    const members = await loadChannelMembers(channelId);

    target.replaceChildren();

    if (!members.length) {
        target.textContent = "هنوز عضوی وجود ندارد.";
        return [];
    }

    members.forEach(member => {
        const profile = member.profiles;

        const item = document.createElement("div");
        item.className = "channel-member-item";

        const avatar = document.createElement("img");
        avatar.src = profile?.avatar_url || "";
        avatar.alt = "";

        const name = document.createElement("span");
        name.textContent =
            profile?.full_name ||
            profile?.username ||
            "کاربر";

        const role = document.createElement("small");
        role.textContent =
            member.role === "admin" ? "مدیر" : "عضو";

        item.append(avatar, name, role);
        target.appendChild(item);
    });

    return members;
}

/* کارت کانال */
function createChannelCard(channel, count, joined) {
    const card = document.createElement("article");
    card.className = "channel-card";

    const avatar = document.createElement("img");
    avatar.className = "channel-avatar";
    avatar.src = channel.avatar_url || "";
    avatar.alt = channel.name || "کانال";

    const title = document.createElement("h3");
    title.textContent = channel.name || "کانال بدون نام";

    const description = document.createElement("p");
    description.textContent =
        channel.description || "بدون توضیحات";

    const members = document.createElement("span");
    members.className = "channel-member-count";
    members.textContent =
        new Intl.NumberFormat("fa-IR").format(count) + " عضو";

    const join = document.createElement("button");
    join.type = "button";
    join.className = "channel-membership-button";
    join.textContent = joined ? "عضو هستید" : "عضویت";
    join.disabled = joined;

    join.addEventListener("click", async () => {
        join.disabled = true;

        try {
            await joinChannel(channel.id);
            join.textContent = "عضو شدید";
        } catch (error) {
            alert(error.message);
            join.disabled = false;
        }
    });

    const open = document.createElement("button");
    open.type = "button";
    open.className = "channel-open-button";
    open.textContent = "مشاهده کانال";

    open.addEventListener("click", () => {
        emit("channelopen", { channelId: channel.id });
    });

    card.append(avatar, title, description, members, join, open);

    return card;
}

/* نمایش کانال‌ها */
export async function renderChannels(container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) throw new Error("محل نمایش کانال‌ها پیدا نشد.");

    target.textContent = "در حال دریافت کانال‌ها...";

    const channels = await loadChannels();
    const user = await getCurrentUser();

    target.replaceChildren();

    if (!channels.length) {
        target.textContent = "هنوز کانالی ایجاد نشده است.";
        return [];
    }

    const cards = await Promise.all(
        channels.map(async channel => {
            try {
                const [count, joined] = await Promise.all([
                    getChannelMemberCount(channel.id),
                    isChannelMember(channel.id)
                ]);

                return createChannelCard(channel, count, joined);
            } catch (error) {
                console.error(error);
                return null;
            }
        })
    );

    cards.filter(Boolean).forEach(card => {
        target.appendChild(card);
    });

    return channels;
}

/* فرم ایجاد کانال */
export function openCreateChannelModal() {
    document.getElementById("createChannelModal")?.remove();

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
    name.placeholder = "نام کانال";
    name.required = true;
    name.maxLength = 60;

    const description = document.createElement("textarea");
    description.placeholder = "توضیحات کانال";
    description.maxLength = 500;

    const avatar = document.createElement("input");
    avatar.type = "url";
    avatar.placeholder = "لینک تصویر کانال";

    const label = document.createElement("label");
    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    label.append(
        checkbox,
        document.createTextNode(" کانال خصوصی باشد")
    );

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "ایجاد کانال";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "انصراف";
    cancel.addEventListener("click", () => modal.remove());

    form.append(name, description, avatar, label, submit, cancel);

    form.addEventListener("submit", async event => {
        event.preventDefault();

        submit.disabled = true;

        try {
            await createChannel({
                name: name.value,
                description: description.value,
                avatar_url: avatar.value,
                is_private: checkbox.checked
            });

            modal.remove();

            const list = document.querySelector("#channelsList");

            if (list) await renderChannels(list);

            alert("کانال با موفقیت ساخته شد.");
        } catch (error) {
            alert(error.message);
        } finally {
            submit.disabled = false;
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

/* راه‌اندازی */
export function initChannels(selector = "#channelsList") {
    if (initialized) return;

    initialized = true;

    const container = document.querySelector(selector);

    if (container) {
        renderChannels(container).catch(error => {
            console.error(error);
            container.textContent = "دریافت کانال‌ها ناموفق بود.";
        });
    }

    document.addEventListener("click", event => {
        if (event.target.closest("[data-create-channel]")) {
            openCreateChannelModal();
        }
    });
}
