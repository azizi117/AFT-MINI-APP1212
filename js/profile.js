import { supabase } from "./config.js";
import { uploadMedia } from "./upload.js";
import { startCall } from "./calls.js";

let profileInitialized = false;
let activeProfileUserId = null;
let activeProfile = null;
let activeProfilePosts = [];
let activeProfileTab = "all";

const $ = (selector, root = document) => root.querySelector(selector);

function formatNumber(value) {
    return new Intl.NumberFormat("fa-IR").format(value || 0);
}

function safeUrl(value) {
    if (!value) return "";
    try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch {
        return "";
    }
}

function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

function makeImage(url, className, alt) {
    const img = make("img", className);
    img.alt = alt || "";
    img.loading = "lazy";
    if (url) img.src = url;
    img.addEventListener("error", () => img.classList.add("image-unavailable"), { once: true });
    return img;
}

function initials(profile) {
    return (profile?.full_name || profile?.username || "H").trim().charAt(0).toUpperCase();
}

export async function loadProfile(userId) {
    if (!userId) throw new Error("شناسه کاربر مشخص نیست.");
    const { data, error } = await supabase.from("profiles")
        .select("id,username,full_name,bio,avatar_url,cover_url,website,is_verified,created_at")
        .eq("id", userId).single();
    if (error) throw error;
    return data;
}

export async function getMyProfile() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error("ابتدا وارد حساب شوید.");
    return loadProfile(user.id);
}

export async function getProfileStats(userId) {
    const [posts, followers, following] = await Promise.all([
        supabase.from("posts").select("id", { count: "exact", head: true }).eq("user_id", userId),
        supabase.from("follows").select("id", { count: "exact", head: true }).eq("following_id", userId),
        supabase.from("follows").select("id", { count: "exact", head: true }).eq("follower_id", userId)
    ]);
    if (posts.error) throw posts.error;
    if (followers.error) throw followers.error;
    if (following.error) throw following.error;
    return { posts: posts.count || 0, followers: followers.count || 0, following: following.count || 0 };
}

export async function updateProfile(updates) {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error("ابتدا وارد حساب شوید.");
    const allowed = ["username", "full_name", "bio", "avatar_url", "cover_url", "website"];
    const clean = {};
    allowed.forEach(key => {
        if (Object.prototype.hasOwnProperty.call(updates, key)) clean[key] = String(updates[key] ?? "").trim();
    });
    if (!Object.keys(clean).length) throw new Error("اطلاعاتی برای ذخیره وجود ندارد.");
    if (clean.username !== undefined && !/^[a-zA-Z0-9_.]{3,30}$/.test(clean.username)) {
        throw new Error("نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد، نقطه یا زیرخط باشد.");
    }
    if (clean.full_name !== undefined && clean.full_name.length > 80) throw new Error("نام کامل بیش از حد طولانی است.");
    if (clean.bio !== undefined && clean.bio.length > 300) throw new Error("بیوگرافی حداکثر ۳۰۰ حرف است.");
    for (const field of ["avatar_url", "cover_url", "website"]) {
        if (clean[field] && !safeUrl(clean[field])) throw new Error("آدرس واردشده معتبر نیست.");
    }
    const { data, error } = await supabase.from("profiles").update(clean).eq("id", user.id).select().single();
    if (error) throw error;
    document.dispatchEvent(new CustomEvent("profileupdated", { detail: { profile: data } }));
    return data;
}

async function loadUserPosts(userId) {
    const { data, error } = await supabase.from("posts").select("*")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(120);
    if (error) throw error;
    return data || [];
}

function statButton(label, value, kind) {
    const button = make("button", "profile-stat");
    button.type = "button";
    button.dataset.stat = kind;
    button.append(make("strong", "", formatNumber(value)), make("span", "", label));
    return button;
}

function showToast(message) {
    const container = $("#toastContainer");
    if (!container) { alert(message); return; }
    const toast = make("div", "toast", message);
    container.append(toast);
    setTimeout(() => toast.remove(), 3200);
}

function renderPostGrid(posts, container, profile) {
    container.replaceChildren();
    const filtered = activeProfileTab === "videos"
        ? posts.filter(post => post.media_type === "video")
        : activeProfileTab === "photos"
            ? posts.filter(post => post.media_type === "image")
            : posts;
    if (!filtered.length) {
        const empty = make("div", "profile-empty");
        empty.append(make("span", "profile-empty-icon", activeProfileTab === "videos" ? "▶" : "▧"),
            make("h3", "", activeProfileTab === "all" ? "هنوز پستی منتشر نشده" : "محتوایی در این بخش نیست"),
            make("p", "", activeProfileTab === "all" ? "وقتی پستی منتشر شود، اینجا نمایش داده می‌شود." : "با انتشار محتوای تازه این بخش کامل می‌شود."));
        container.append(empty);
        return;
    }
    filtered.forEach(post => {
        const item = make("button", "profile-post-item");
        item.type = "button";
        item.setAttribute("aria-label", "مشاهده پست");
        if (post.media_url && post.media_type === "video") {
            const video = make("video", "profile-grid-media");
            video.src = post.media_url;
            video.muted = true;
            video.playsInline = true;
            video.preload = "metadata";
            item.append(video, make("span", "profile-media-kind", "▶"));
        } else if (post.media_url) {
            item.append(makeImage(post.media_url, "profile-grid-media", "تصویر پست"));
        } else {
            const text = make("span", "profile-text-preview", post.content || "پست HAZARA JAT");
            item.append(text);
            item.classList.add("text-only-post");
        }
        const overlay = make("span", "profile-post-overlay");
        overlay.append(make("span", "", "♡ " + formatNumber(post.like_count || 0)),
            make("span", "", post.media_type === "video" ? "▶ ویدیو" : "مشاهده"));
        item.append(overlay);
        item.addEventListener("click", () => {
            document.dispatchEvent(new CustomEvent("hazara:open-post", { detail: { postId: post.id } }));
        });
        container.append(item);
    });
}

async function showPeopleList(userId, kind) {
    const isFollowers = kind === "followers";
    const { data, error } = await supabase.from("follows")
        .select(isFollowers
            ? "follower_id, profiles!follows_follower_id_fkey(id,username,full_name,avatar_url,is_verified)"
            : "following_id, profiles!follows_following_id_fkey(id,username,full_name,avatar_url,is_verified)")
        .eq(isFollowers ? "following_id" : "follower_id", userId).limit(100);
    if (error) { showToast("دریافت فهرست کاربران ناموفق بود."); return; }
    const modal = make("div", "profile-people-modal");
    const panel = make("div", "profile-people-panel");
    const head = make("div", "profile-people-head");
    head.append(make("h3", "", isFollowers ? "دنبال‌کنندگان" : "دنبال‌شوندگان"));
    const close = make("button", "profile-icon-button", "✕");
    close.type = "button";
    close.addEventListener("click", () => modal.remove());
    head.append(close);
    const list = make("div", "profile-people-list");
    (data || []).map(row => row.profiles).filter(Boolean).forEach(person => {
        const entry = make("button", "profile-person");
        entry.type = "button";
        if (person.avatar_url) entry.append(makeImage(person.avatar_url, "profile-person-avatar", ""));
        else entry.append(make("span", "profile-person-avatar profile-avatar-fallback", initials(person)));
        const details = make("span", "profile-person-details");
        details.append(make("strong", "", person.full_name || person.username || "کاربر"),
            make("small", "", person.username ? "@" + person.username : ""));
        entry.append(details);
        if (person.is_verified) entry.append(make("span", "profile-verified", "✓"));
        entry.addEventListener("click", () => {
            modal.remove();
            document.dispatchEvent(new CustomEvent("hazara:open-profile", { detail: { userId: person.id } }));
        });
        list.append(entry);
    });
    if (!list.children.length) list.append(make("p", "profile-people-empty", "هنوز کاربری در این فهرست نیست."));
    panel.append(head, list);
    modal.append(panel);
    modal.addEventListener("click", event => { if (event.target === modal) modal.remove(); });
    document.body.append(modal);
}

function makeAction(label, icon, className, handler) {
    const button = make("button", className || "profile-action-button");
    button.type = "button";
    button.append(make("span", "profile-action-icon", icon), make("span", "", label));
    button.addEventListener("click", handler);
    return button;
}

function renderProfileShell(profile, stats, posts, isOwner, userId) {
    const wrapper = make("section", "profile-view");
    const cover = make("div", "profile-cover");
    if (profile.cover_url) cover.style.backgroundImage = 'url("' + profile.cover_url.replace(/["\\]/g, "") + '")';
    const coverShade = make("div", "profile-cover-shade");
    const coverBrand = make("div", "profile-cover-brand");
    coverBrand.append(make("span", "", "H"), make("strong", "", "HAZARA JAT"), make("small", "", "هزاره‌جات"));
    cover.append(coverShade, coverBrand);
    if (isOwner) {
        const coverEdit = make("button", "profile-cover-edit", "✎ تغییر کاور");
        coverEdit.type = "button";
        coverEdit.addEventListener("click", () => openProfileEditor(profile, "cover_url"));
        cover.append(coverEdit);
    }

    const panel = make("div", "profile-main-card");
    const identity = make("div", "profile-identity");
    const avatarWrap = make("div", "profile-avatar-wrap");
    const avatar = profile.avatar_url
        ? makeImage(profile.avatar_url, "profile-avatar", "تصویر پروفایل")
        : make("span", "profile-avatar profile-avatar-fallback", initials(profile));
    avatarWrap.append(avatar);
    if (isOwner) {
        const avatarEdit = make("button", "profile-avatar-edit", "✎");
        avatarEdit.type = "button";
        avatarEdit.title = "تغییر تصویر پروفایل";
        avatarEdit.addEventListener("click", () => openProfileEditor(profile, "avatar_url"));
        avatarWrap.append(avatarEdit);
    }
    const identityText = make("div", "profile-identity-text");
    const nameLine = make("div", "profile-name-row");
    nameLine.append(make("h2", "", profile.full_name || profile.username || "کاربر"));
    if (profile.is_verified) nameLine.append(make("span", "profile-verified", "✓"));
    identityText.append(nameLine);
    if (profile.username) identityText.append(make("p", "profile-username", "@" + profile.username));
    identity.append(avatarWrap, identityText);

    const bio = make("p", "profile-bio", profile.bio || (isOwner ? "خودت را در چند کلمه معرفی کن..." : "این کاربر هنوز بیوگرافی ننوشته است."));
    const details = make("div", "profile-extra-details");
    if (profile.website && safeUrl(profile.website)) {
        const link = make("a", "profile-website", "↗ " + new URL(profile.website).hostname);
        link.href = safeUrl(profile.website);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        details.append(link);
    }
    if (profile.created_at) {
        const joined = new Date(profile.created_at);
        if (!Number.isNaN(joined.getTime())) details.append(make("span", "profile-joined", "✦ عضویت از " + joined.toLocaleDateString("fa-IR")));
    }

    const statsBox = make("div", "profile-stats");
    statsBox.append(statButton("پست", stats.posts, "posts"),
        statButton("دنبال‌کننده", stats.followers, "followers"),
        statButton("دنبال‌شونده", stats.following, "following"));
    statsBox.querySelectorAll("[data-stat]").forEach(button => {
        if (button.dataset.stat !== "posts") button.addEventListener("click", () => showPeopleList(userId, button.dataset.stat));
    });

    const actions = make("div", "profile-actions");
    if (isOwner) {
        actions.append(makeAction("ویرایش پروفایل", "✎", "profile-action-button profile-action-primary", () => openProfileEditor(profile)));
        actions.append(makeAction("اشتراک‌گذاری", "↗", "profile-action-button", async () => {
            const url = location.origin + location.pathname + "?profile=" + encodeURIComponent(userId);
            try {
                if (navigator.share) await navigator.share({ title: "HAZARA JAT", text: "پروفایل من در هزاره‌جات", url });
                else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); showToast("لینک پروفایل کپی شد."); }
                else showToast(url);
            } catch (error) { if (error.name !== "AbortError") showToast("اشتراک‌گذاری انجام نشد."); }
        }));
    } else {
        const follow = make("button", "profile-action-button profile-action-primary", "دنبال‌کردن");
        follow.type = "button";
        const message = make("button", "profile-action-button", "✉ پیام");
        message.type = "button";
        message.addEventListener("click", () => document.dispatchEvent(new CustomEvent("hazara:message-user", { detail: { userId } })));
        const audioCall = make("button", "profile-action-button profile-call-button", "☎ تماس صوتی");
        audioCall.type = "button";
        audioCall.addEventListener("click", () => startCall(userId, "audio").catch(error => showToast(error.message || "شروع تماس ممکن نشد.")));
        const videoCall = make("button", "profile-action-button profile-call-button", "▣ تماس تصویری");
        videoCall.type = "button";
        videoCall.addEventListener("click", () => startCall(userId, "video").catch(error => showToast(error.message || "شروع تماس ممکن نشد.")));
        actions.append(follow, message, audioCall, videoCall);
        (async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user || user.id === userId) { follow.hidden = true; message.hidden = true; audioCall.hidden = true; videoCall.hidden = true; return; }
            let following = false;
            const { data } = await supabase.from("follows").select("id").eq("follower_id", user.id).eq("following_id", userId).maybeSingle();
            following = Boolean(data);
            const paint = () => { follow.textContent = following ? "✓ دنبال‌شده" : "＋ دنبال‌کردن"; follow.classList.toggle("is-following", following); };
            paint();
            follow.addEventListener("click", async () => {
                follow.disabled = true;
                try {
                    if (following) {
                        const result = await supabase.from("follows").delete().eq("follower_id", user.id).eq("following_id", userId);
                        if (result.error) throw result.error;
                    } else {
                        const result = await supabase.from("follows").insert({ follower_id: user.id, following_id: userId });
                        if (result.error) throw result.error;
                    }
                    following = !following;
                    paint();
                    const updated = await getProfileStats(userId);
                    statsBox.replaceChildren(statButton("پست", updated.posts, "posts"), statButton("دنبال‌کننده", updated.followers, "followers"), statButton("دنبال‌شونده", updated.following, "following"));
                    statsBox.querySelectorAll('[data-stat]:not([data-stat="posts"])').forEach(btn => btn.addEventListener("click", () => showPeopleList(userId, btn.dataset.stat)));
                } catch (error) { showToast(error.message || "عملیات دنبال‌کردن ناموفق بود."); }
                finally { follow.disabled = false; }
            });
        })();
    }

    panel.append(identity, bio, details, statsBox, actions);

    const content = make("section", "profile-content-section");
    const tabs = make("div", "profile-tabs");
    const grid = make("div", "profile-posts-grid");
    const tabItems = [
        ["all", "▦", "همه"],
        ["videos", "▶", "ویدیوها"],
        ["photos", "▧", "عکس‌ها"]
    ];
    tabItems.forEach(([key, icon, label]) => {
        const tab = make("button", "profile-tab" + (activeProfileTab === key ? " active" : ""));
        tab.type = "button";
        tab.dataset.profileTab = key;
        tab.append(make("span", "", icon), make("small", "", label));
        tab.addEventListener("click", () => {
            activeProfileTab = key;
            tabs.querySelectorAll(".profile-tab").forEach(item => item.classList.toggle("active", item.dataset.profileTab === key));
            renderPostGrid(posts, grid, profile);
        });
        tabs.append(tab);
    });
    content.append(tabs, grid);
    renderPostGrid(posts, grid, profile);
    wrapper.append(cover, panel, content);
    return wrapper;
}

export async function renderProfile(userId, container) {
    const target = typeof container === "string" ? document.querySelector(container) : container;
    if (!target) throw new Error("محل نمایش پروفایل پیدا نشد.");
    target.replaceChildren(make("div", "profile-loading", "در حال آماده‌سازی پروفایل..."));
    const [profile, stats, posts, auth] = await Promise.all([
        loadProfile(userId), getProfileStats(userId), loadUserPosts(userId), supabase.auth.getUser()
    ]);
    const isOwner = auth.data?.user?.id === userId;
    activeProfileUserId = userId;
    activeProfile = profile;
    activeProfilePosts = posts;
    activeProfileTab = "all";
    target.replaceChildren(renderProfileShell(profile, stats, posts, isOwner, userId));
    return { profile, stats, posts };
}

function field(labelText, name, value, type = "text", maxLength = null) {
    const label = make("label", "profile-edit-field");
    label.append(make("span", "", labelText));
    const input = type === "textarea" ? make("textarea") : make("input");
    if (type !== "textarea") input.type = type;
    if (maxLength) input.maxLength = maxLength;
    if (type === "textarea") input.rows = 4;
    input.name = name;
    input.value = value || "";
    label.append(input);
    return label;
}

export function openProfileEditor(profile, focusField = null) {
    $("#profileEditModal")?.remove();
    const modal = make("div", "profile-edit-modal");
    modal.id = "profileEditModal";
    const panel = make("div", "profile-edit-panel");
    const head = make("div", "profile-edit-head");
    head.append(make("div", "", "ویرایش نمایه"));
    const close = make("button", "profile-icon-button", "✕");
    close.type = "button";
    close.addEventListener("click", () => modal.remove());
    head.append(close);
    const form = make("form", "profile-edit-form");
    form.append(field("نام نمایشی", "full_name", profile.full_name, "text", 80),
        field("نام کاربری", "username", profile.username, "text", 30),
        field("درباره من", "bio", profile.bio, "textarea", 300),
        field("لینک وب‌سایت", "website", profile.website, "url"));
    const uploadGroup = make("div", "profile-upload-group");
    const avatarLabel = make("label", "profile-upload-field");
    avatarLabel.append(make("span", "", "تصویر پروفایل"));
    const avatarInput = make("input");
    avatarInput.type = "file"; avatarInput.name = "avatar_file"; avatarInput.accept = "image/jpeg,image/png,image/webp,image/gif";
    avatarLabel.append(avatarInput);
    const coverLabel = make("label", "profile-upload-field");
    coverLabel.append(make("span", "", "تصویر کاور"));
    const coverInput = make("input");
    coverInput.type = "file"; coverInput.name = "cover_file"; coverInput.accept = "image/jpeg,image/png,image/webp,image/gif";
    coverLabel.append(coverInput);
    uploadGroup.append(avatarLabel, coverLabel);
    form.append(uploadGroup);
    const note = make("p", "profile-edit-note", "عکس‌ها مستقیم در فضای ذخیره‌سازی HAZARA JAT بارگذاری می‌شوند.");
    form.append(note);
    const buttons = make("div", "profile-edit-actions");
    const save = make("button", "profile-save-button", "ذخیره تغییرات");
    save.type = "submit";
    const cancel = make("button", "profile-cancel-button", "انصراف");
    cancel.type = "button"; cancel.addEventListener("click", () => modal.remove());
    buttons.append(save, cancel); form.append(buttons);
    form.addEventListener("submit", async event => {
        event.preventDefault();
        save.disabled = true; save.textContent = "در حال ذخیره...";
        try {
            const values = Object.fromEntries(new FormData(form).entries());
            const updates = { full_name: values.full_name, username: values.username, bio: values.bio, website: values.website };
            if (avatarInput.files[0]) {
                const uploaded = await uploadMedia(avatarInput.files[0], "avatars");
                updates.avatar_url = uploaded.url;
            }
            if (coverInput.files[0]) {
                const uploaded = await uploadMedia(coverInput.files[0], "covers");
                updates.cover_url = uploaded.url;
            }
            await updateProfile(updates);
            modal.remove();
            if (activeProfileUserId) await renderProfile(activeProfileUserId, "#profileContent");
            showToast("پروفایل با موفقیت به‌روزرسانی شد.");
        } catch (error) {
            showToast(error.message || "ذخیره پروفایل ناموفق بود.");
        } finally {
            save.disabled = false; save.textContent = "ذخیره تغییرات";
        }
    });
    panel.append(head, form); modal.append(panel);
    modal.addEventListener("click", event => { if (event.target === modal) modal.remove(); });
    document.body.append(modal);
    if (focusField === "avatar_url") avatarInput.focus();
    if (focusField === "cover_url") coverInput.focus();
    return modal;
}

export async function initProfile(selector = "#profilePage") {
    const container = document.querySelector(selector);
    if (!container) { console.warn("Profile container not found:", selector); return; }
    const profileContent = $("#profileContent", container) || container;
    if (!profileInitialized) {
        profileInitialized = true;
        document.addEventListener("profileeditcompleted", async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) await renderProfile(user.id, profileContent).catch(console.error);
        });
        document.addEventListener("hazara:open-profile", event => {
            const userId = event.detail?.userId;
            if (userId) renderProfile(userId, profileContent).catch(error => showToast(error.message));
        });
        document.addEventListener("followchanged", async event => {
            if (event.detail?.userId === activeProfileUserId && profileContent.isConnected) {
                renderProfile(activeProfileUserId, profileContent).catch(console.error);
            }
        });
    }
    try {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (error || !user) { profileContent.textContent = "برای مشاهده پروفایل وارد حساب شوید."; return; }
        const queryUser = new URLSearchParams(location.search).get("profile");
        await renderProfile(queryUser || user.id, profileContent);
    } catch (error) {
        console.error("Profile initialization:", error);
        profileContent.replaceChildren(make("div", "profile-error", "دریافت پروفایل ناموفق بود. لطفاً دوباره تلاش کن."));
    }
}
