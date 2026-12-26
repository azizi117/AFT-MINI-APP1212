import { supabase } from "./config.js";

/* دریافت پروفایل کاربر */
export async function loadProfile(userId) {
    if (!userId) {
        throw new Error("شناسه کاربر مشخص نیست.");
    }

    const { data, error } = await supabase
        .from("profiles")
        .select(`
            id,
            username,
            full_name,
            bio,
            avatar_url,
            cover_url,
            website,
            is_verified,
            created_at
        `)
        .eq("id", userId)
        .single();

    if (error) {
        console.error("Profile load error:", error);
        throw error;
    }

    return data;
}

/* دریافت پروفایل کاربر واردشده */
export async function getMyProfile() {
    const {
        data: { user },
        error
    } = await supabase.auth.getUser();

    if (error || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    return loadProfile(user.id);
}

/* دریافت آمار پروفایل */
export async function getProfileStats(userId) {
    if (!userId) {
        throw new Error("شناسه کاربر معتبر نیست.");
    }

    const [posts, followers, following] = await Promise.all([
        supabase
            .from("posts")
            .select("id", { count: "exact", head: true })
            .eq("user_id", userId),

        supabase
            .from("follows")
            .select("id", { count: "exact", head: true })
            .eq("following_id", userId),

        supabase
            .from("follows")
            .select("id", { count: "exact", head: true })
            .eq("follower_id", userId)
    ]);

    if (posts.error) throw posts.error;
    if (followers.error) throw followers.error;
    if (following.error) throw following.error;

    return {
        posts: posts.count || 0,
        followers: followers.count || 0,
        following: following.count || 0
    };
}

/* ویرایش اطلاعات پروفایل */
export async function updateProfile(updates) {
    const {
        data: { user },
        error: authError
    } = await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    const allowedFields = [
        "username",
        "full_name",
        "bio",
        "avatar_url",
        "cover_url",
        "website"
    ];

    const cleanUpdates = {};

    allowedFields.forEach(field => {
        if (Object.prototype.hasOwnProperty.call(updates, field)) {
            cleanUpdates[field] =
                String(updates[field] ?? "").trim();
        }
    });

    if (Object.keys(cleanUpdates).length === 0) {
        throw new Error("اطلاعاتی برای ذخیره وارد نشده است.");
    }

    if (
        cleanUpdates.username &&
        !/^[a-zA-Z0-9_.]{3,30}$/.test(cleanUpdates.username)
    ) {
        throw new Error(
            "نام کاربری باید ۳ تا ۳۰ حرف و فقط شامل حروف انگلیسی، عدد، نقطه یا زیرخط باشد."
        );
    }

    if (
        cleanUpdates.full_name &&
        cleanUpdates.full_name.length > 80
    ) {
        throw new Error("نام کامل بیش از حد طولانی است.");
    }

    if (
        cleanUpdates.bio &&
        cleanUpdates.bio.length > 300
    ) {
        throw new Error("بیوگرافی نباید بیشتر از ۳۰۰ حرف باشد.");
    }

    if (
        cleanUpdates.website &&
        !/^https?:\/\/.+/i.test(cleanUpdates.website)
    ) {
        throw new Error("آدرس وب‌سایت باید با http:// یا https:// شروع شود.");
    }

    const { data, error } = await supabase
        .from("profiles")
        .update(cleanUpdates)
        .eq("id", user.id)
        .select()
        .single();

    if (error) {
        console.error("Profile update error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("profileupdated", {
            detail: { profile: data }
        })
    );

    return data;
}

/* نمایش عدد با قالب مناسب */
function formatNumber(number) {
    return new Intl.NumberFormat("fa-IR").format(number || 0);
}

/* ساخت عنصر تصویر */
function createProfileImage(url, className, alt) {
    const image = document.createElement("img");

    image.className = className;
    image.alt = alt;
    image.src = url || "";

    image.onerror = () => {
        image.style.visibility = "hidden";
    };

    return image;
}

/* نمایش پروفایل در صفحه */
export async function renderProfile(userId, container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش پروفایل پیدا نشد.");
    }

    target.textContent = "در حال دریافت پروفایل...";

    const profile = await loadProfile(userId);
    const stats = await getProfileStats(userId);

    const {
        data: { user }
    } = await supabase.auth.getUser();

    const isOwner = user?.id === userId;

    const wrapper = document.createElement("section");
    wrapper.className = "profile-view";

    const cover = document.createElement("div");
    cover.className = "profile-cover";

    if (profile.cover_url) {
        cover.style.backgroundImage =
            `url("${profile.cover_url.replace(/["\\]/g, "")}")`;
    }

    const information = document.createElement("div");
    information.className = "profile-information";

    const avatar = createProfileImage(
        profile.avatar_url,
        "profile-avatar",
        "تصویر پروفایل"
    );

    const name = document.createElement("h2");
    name.className = "profile-full-name";
    name.textContent = profile.full_name || profile.username || "کاربر";

    const username = document.createElement("p");
    username.className = "profile-username";
    username.textContent = profile.username
        ? "@" + profile.username
        : "";

    if (profile.is_verified) {
        const verified = document.createElement("span");
        verified.className = "verified-badge";
        verified.textContent = "✓";
        name.appendChild(verified);
    }

    const bio = document.createElement("p");
    bio.className = "profile-bio";
    bio.textContent = profile.bio || "هنوز بیوگرافی ثبت نشده است.";

    const website = document.createElement("a");
    website.className = "profile-website";
    website.textContent = profile.website || "";
    website.href = profile.website || "#";
    website.target = "_blank";
    website.rel = "noopener noreferrer";
    website.hidden = !profile.website;

    const statsBox = document.createElement("div");
    statsBox.className = "profile-stats";

    [
        ["پست‌ها", stats.posts],
        ["دنبال‌کنندگان", stats.followers],
        ["دنبال‌شوندگان", stats.following]
    ].forEach(([label, value]) => {
        const item = document.createElement("div");
        item.className = "profile-stat";

        const number = document.createElement("strong");
        number.textContent = formatNumber(value);

        const caption = document.createElement("span");
        caption.textContent = label;

        item.append(number, caption);
        statsBox.appendChild(item);
    });

    information.append(
        avatar,
        name,
        username,
        bio,
        website,
        statsBox
    );

    const actions = document.createElement("div");
    actions.className = "profile-actions";

    if (isOwner) {
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "profile-edit-button";
        editButton.textContent = "ویرایش پروفایل";

        editButton.addEventListener("click", () => {
            openProfileEditor(profile);
        });

        actions.appendChild(editButton);
    }

    wrapper.append(cover, information, actions);
    target.replaceChildren(wrapper);

    return {
        profile,
        stats
    };
}

/* پنجره ویرایش پروفایل */
export function openProfileEditor(profile) {
    const oldModal = document.getElementById("profileEditModal");

    if (oldModal) oldModal.remove();

    const modal = document.createElement("div");
    modal.id = "profileEditModal";
    modal.className = "modal-overlay";

    const panel = document.createElement("div");
    panel.className = "modal-panel profile-edit-panel";

    const heading = document.createElement("h3");
    heading.textContent = "ویرایش پروفایل";

    const form = document.createElement("form");
    form.className = "profile-edit-form";

    const fields = [
        {
            name: "full_name",
            label: "نام کامل",
            value: profile.full_name,
            type: "text"
        },
        {
            name: "username",
            label: "نام کاربری",
            value: profile.username,
            type: "text"
        },
        {
            name: "bio",
            label: "بیوگرافی",
            value: profile.bio,
            type: "textarea"
        },
        {
            name: "avatar_url",
            label: "لینک عکس پروفایل",
            value: profile.avatar_url,
            type: "url"
        },
        {
            name: "cover_url",
            label: "لینک عکس کاور",
            value: profile.cover_url,
            type: "url"
        },
        {
            name: "website",
            label: "وب‌سایت",
            value: profile.website,
            type: "url"
        }
    ];

    fields.forEach(field => {
        const group = document.createElement("label");
        group.className = "profile-edit-field";

        const caption = document.createElement("span");
        caption.textContent = field.label;

        let input;

        if (field.type === "textarea") {
            input = document.createElement("textarea");
            input.maxLength = 300;
            input.rows = 3;
        } else {
            input = document.createElement("input");
            input.type = field.type;
        }

        input.name = field.name;
        input.value = field.value || "";

        group.append(caption, input);
        form.appendChild(group);
    });

    const buttons = document.createElement("div");
    buttons.className = "profile-edit-actions";

    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = "ذخیره تغییرات";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "انصراف";

    cancel.addEventListener("click", () => modal.remove());

    buttons.append(save, cancel);
    form.appendChild(buttons);

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const values = Object.fromEntries(
            new FormData(form).entries()
        );

        save.disabled = true;
        save.textContent = "در حال ذخیره...";

        try {
            await updateProfile(values);

            modal.remove();

            document.dispatchEvent(
                new CustomEvent("profileeditcompleted")
            );
        } catch (error) {
            alert(error.message);
        } finally {
            save.disabled = false;
            save.textContent = "ذخیره تغییرات";
        }
    });

    const close = document.createElement("button");
    close.type = "button";
    close.className = "modal-close";
    close.textContent = "✕";
    close.addEventListener("click", () => modal.remove());

    panel.append(close, heading, form);
    modal.appendChild(panel);

    modal.addEventListener("click", event => {
        if (event.target === modal) modal.remove();
    });

    document.body.appendChild(modal);

    return modal;
}

/* راه‌اندازی پروفایل کاربر واردشده */
export async function initProfile(selector = "#profilePage") {
    const container = document.querySelector(selector);

    if (!container) {
        console.warn("Profile container not found:", selector);
        return;
    }

    try {
        const {
            data: { user }
        } = await supabase.auth.getUser();

        if (!user) {
            container.textContent = "برای مشاهده پروفایل وارد حساب شوید.";
            return;
        }

        await renderProfile(user.id, container);
    } catch (error) {
        console.error("Profile initialization error:", error);
        container.textContent = "دریافت پروفایل ناموفق بود.";
    }

    document.addEventListener("profileeditcompleted", async () => {
        try {
            const {
                data: { user }
            } = await supabase.auth.getUser();

            if (user) {
                await renderProfile(user.id, container);
            }
        } catch (error) {
            console.error(error);
        }
    });
}
