import { supabase } from "./config.js";

let profileInitialized = false;

/* دریافت پروفایل */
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

    if (error) throw error;

    return data;
}

/* دریافت پروفایل خودم */
export async function getMyProfile() {
    const { data: { user }, error } =
        await supabase.auth.getUser();

    if (error || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    return loadProfile(user.id);
}

/* دریافت آمار */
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

/* اعتبارسنجی و ذخیره پروفایل */
export async function updateProfile(updates) {
    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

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

    const clean = {};

    allowedFields.forEach(field => {
        if (Object.prototype.hasOwnProperty.call(updates, field)) {
            clean[field] = String(updates[field] ?? "").trim();
        }
    });

    if (!Object.keys(clean).length) {
        throw new Error("اطلاعاتی برای ذخیره وجود ندارد.");
    }

    if (
        clean.username !== undefined &&
        !/^[a-zA-Z0-9_.]{3,30}$/.test(clean.username)
    ) {
        throw new Error(
            "نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد، نقطه یا زیرخط باشد."
        );
    }

    if (
        clean.full_name !== undefined &&
        clean.full_name.length > 80
    ) {
        throw new Error("نام کامل بیش از حد طولانی است.");
    }

    if (
        clean.bio !== undefined &&
        clean.bio.length > 300
    ) {
        throw new Error("بیوگرافی حداکثر ۳۰۰ حرف است.");
    }

    for (const field of ["avatar_url", "cover_url", "website"]) {
        if (clean[field]) {
            try {
                const url = new URL(clean[field]);

                if (!["http:", "https:"].includes(url.protocol)) {
                    throw new Error();
                }
            } catch {
                throw new Error("آدرس واردشده معتبر نیست.");
            }
        }
    }

    const { data, error } = await supabase
        .from("profiles")
        .update(clean)
        .eq("id", user.id)
        .select()
        .single();

    if (error) throw error;

    document.dispatchEvent(
        new CustomEvent("profileupdated", {
            detail: { profile: data }
        })
    );

    return data;
}

/* قالب عدد فارسی */
function formatNumber(number) {
    return new Intl.NumberFormat("fa-IR").format(number || 0);
}

/* ساخت تصویر */
function createProfileImage(url, className, alt) {
    const image = document.createElement("img");

    image.className = className;
    image.alt = alt;
    image.loading = "lazy";

    if (url) {
        image.src = url;
    } else {
        image.hidden = true;
    }

    image.onerror = () => {
        image.hidden = true;
    };

    return image;
}

/* ساخت آمار */
function createStat(label, value) {
    const item = document.createElement("div");
    item.className = "profile-stat";

    const number = document.createElement("strong");
    number.textContent = formatNumber(value);

    const caption = document.createElement("span");
    caption.textContent = label;

    item.append(number, caption);

    return item;
}

/* نمایش پروفایل */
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

    const { data: { user } } = await supabase.auth.getUser();

    const isOwner = user?.id === userId;

    const wrapper = document.createElement("section");
    wrapper.className = "profile-view";

    /* کاور */
    const cover = document.createElement("div");
    cover.className = "profile-cover";

    if (profile.cover_url) {
        cover.style.backgroundImage =
            `url("${profile.cover_url.replace(/["\\]/g, "")}")`;
    }

    /* اطلاعات */
    const information = document.createElement("div");
    information.className = "profile-information";

    const avatar = createProfileImage(
        profile.avatar_url,
        "profile-avatar",
        "تصویر پروفایل"
    );

    const name = document.createElement("h2");
    name.className = "profile-full-name";
    name.textContent =
        profile.full_name || profile.username || "کاربر";

    if (profile.is_verified) {
        const verified = document.createElement("span");
        verified.className = "verified-badge";
        verified.textContent = "✓";
        name.appendChild(verified);
    }

    const username = document.createElement("p");
    username.className = "profile-username";
    username.textContent = profile.username
        ? "@" + profile.username
        : "";

    const bio = document.createElement("p");
    bio.className = "profile-bio";
    bio.textContent =
        profile.bio || "هنوز بیوگرافی ثبت نشده است.";

    const website = document.createElement("a");
    website.className = "profile-website";
    website.textContent = profile.website || "";
    website.href = profile.website || "#";
    website.target = "_blank";
    website.rel = "noopener noreferrer";
    website.hidden = !profile.website;

    /* آمار */
    const statsBox = document.createElement("div");
    statsBox.className = "profile-stats";

    statsBox.append(
        createStat("پست‌ها", stats.posts),
        createStat("دنبال‌کنندگان", stats.followers),
        createStat("دنبال‌شوندگان", stats.following)
    );

    information.append(
        avatar,
        name,
        username,
        bio,
        website,
        statsBox
    );

    /* دکمه‌ها */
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

    return { profile, stats };
}

/* ساخت فیلد فرم */
function createEditField(field) {
    const label = document.createElement("label");
    label.className = "profile-edit-field";

    const caption = document.createElement("span");
    caption.textContent = field.label;

    let input;

    if (field.type === "textarea") {
        input = document.createElement("textarea");
        input.rows = 3;
        input.maxLength = 300;
    } else {
        input = document.createElement("input");
        input.type = field.type;
    }

    input.name = field.name;
    input.value = field.value || "";

    label.append(caption, input);

    return label;
}

/* پنجره ویرایش */
export function openProfileEditor(profile) {
    const oldModal = document.getElementById("profileEditModal");

    if (oldModal) oldModal.remove();

    const modal = document.createElement("div");
    modal.id = "profileEditModal";
    modal.className = "modal-overlay";

    const panel = document.createElement("div");
    panel.className = "modal-panel profile-edit-panel";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "modal-close";
    close.textContent = "✕";
    close.addEventListener("click", () => modal.remove());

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
        form.appendChild(createEditField(field));
    });

    const actions = document.createElement("div");
    actions.className = "profile-edit-actions";

    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = "ذخیره تغییرات";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "انصراف";
    cancel.addEventListener("click", () => modal.remove());

    actions.append(save, cancel);
    form.appendChild(actions);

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
            alert(error.message || "ذخیره پروفایل ناموفق بود.");
        } finally {
            save.disabled = false;
            save.textContent = "ذخیره تغییرات";
        }
    });

    panel.append(close, heading, form);
    modal.appendChild(panel);

    modal.addEventListener("click", event => {
        if (event.target === modal) modal.remove();
    });

    document.body.appendChild(modal);

    return modal;
}

/* راه‌اندازی پروفایل */
export async function initProfile(selector = "#profilePage") {
    const container = document.querySelector(selector);

    if (!container) {
        console.warn("Profile container not found:", selector);
        return;
    }

    if (!profileInitialized) {
        profileInitialized = true;

        document.addEventListener(
            "profileeditcompleted",
            async () => {
                const { data: { user } } =
                    await supabase.auth.getUser();

                if (!user) return;

                try {
                    await renderProfile(user.id, container);
                } catch (error) {
                    console.error(error);
                }
            }
        );
    }

    try {
        const { data: { user }, error } =
            await supabase.auth.getUser();

        if (error || !user) {
            container.textContent =
                "برای مشاهده پروفایل وارد حساب شوید.";
            return;
        }

        await renderProfile(user.id, container);
    } catch (error) {
        console.error("Profile initialization:", error);
        container.textContent = "دریافت پروفایل ناموفق بود.";
    }
}
