
/* =====================================
   HAZARA JAT
   USER PROFILE ENGINE
===================================== */

"use strict";

window.hazaraProfile = null;


/* امن‌سازی متن برای نمایش در HTML */

window.hazaraEscapeHTML = function (value) {

  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

};


/* دریافت پروفایل کاربر */

window.hazaraLoadProfile = async function () {

  try {

    const db = window.hazaraGetDB();

    const { data: authData, error: authError } =
      await db.auth.getUser();

    if (authError) throw authError;

    const user = authData.user;

    if (!user) {
      window.hazaraProfile = null;
      return null;
    }

    window.hazaraUser = user;

    const { data, error } = await db
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {

      console.warn("Profile row not found for user.");

      window.hazaraProfile = {
        id: user.id,
        full_name:
          user.user_metadata?.full_name || "",
        username: "",
        bio: "",
        avatar_url: ""
      };

      return window.hazaraProfile;

    }

    window.hazaraProfile = data;

    window.hazaraRenderProfile();

    return data;

  } catch (error) {

    console.error("PROFILE LOAD ERROR:", error);

    window.hazaraToast?.(
      "دریافت پروفایل با مشکل روبه‌رو شد."
    );

    return null;

  }

};


/* نمایش پروفایل */

window.hazaraRenderProfile = function () {

  const profile = window.hazaraProfile;

  const container = document.getElementById("profile");

  if (!container || !profile) return;

  const safe = window.hazaraEscapeHTML;

  const name = safe(
    profile.full_name || "کاربر هزاره‌جات"
  );

  const username = safe(
    profile.username || "username"
  );

  const bio = safe(
    profile.bio || "به خانواده هزاره‌جات خوش آمدی."
  );

  const avatar = safe(
    profile.avatar_url ||
    window.HAZARA_CONFIG.DEFAULT_AVATAR
  );

  container.innerHTML = `

    <div class="profile-page">

      <div class="profile-cover">

        <div class="profile-cover-title">
          خانواده بزرگ هزاره‌جات
        </div>

      </div>

      <div class="profile-main">

        <img
          class="profile-avatar"
          src="${avatar}"
          alt="تصویر پروفایل"
        >

        <h2 class="profile-name">${name}</h2>

        <span class="profile-username">
          @${username}
        </span>

        <div class="profile-bio">${bio}</div>

        <div class="profile-actions">

          <button
            class="profile-edit-button"
            onclick="hazaraOpenProfileEditor()"
          >
            ویرایش پروفایل
          </button>

          <button
            class="profile-logout-button"
            onclick="hazaraLogout()"
          >
            خروج از حساب
          </button>

        </div>

        <div class="profile-stat-grid">

          <div class="profile-stat-box">
            <strong>۰</strong>
            <span>پست‌ها</span>
          </div>

          <div class="profile-stat-box">
            <strong>۰</strong>
            <span>دنبال‌کنندگان</span>
          </div>

          <div class="profile-stat-box">
            <strong>۰</strong>
            <span>دنبال‌شوندگان</span>
          </div>

        </div>

        <div class="profile-content-tabs">

          <button class="profile-content-tab active">
            پست‌ها
          </button>

          <button class="profile-content-tab">
            تصاویر
          </button>

          <button class="profile-content-tab">
            ذخیره‌ها
          </button>

        </div>

        <div class="profile-empty">

          <strong>هنوز پستی منتشر نکرده‌ای</strong>

          اولین پست خود را با دوستانت به اشتراک بگذار.

        </div>

      </div>

    </div>

  `;

};


/* باز کردن پنجره ویرایش */

window.hazaraOpenProfileEditor = function () {

  const profile = window.hazaraProfile;

  if (!profile) {
    window.hazaraToast?.("ابتدا وارد حساب شو.");
    return;
  }

  let modal = document.getElementById(
    "hazaraProfileEditor"
  );

  if (!modal) {

    modal = document.createElement("div");

    modal.id = "hazaraProfileEditor";

    modal.className = "modal-backdrop";

    modal.innerHTML = `

      <div class="modal">

        <h3>ویرایش پروفایل</h3>

        <div class="profile-edit-form">

          <label>نام کامل</label>

          <input
            id="hazaraEditName"
            type="text"
            maxlength="80"
            placeholder="نام کامل"
          >

          <label>نام کاربری</label>

          <input
            id="hazaraEditUsername"
            type="text"
            maxlength="30"
            placeholder="username"
            dir="ltr"
          >

          <label>درباره من</label>

          <textarea
            id="hazaraEditBio"
            maxlength="300"
            placeholder="درباره خودت بنویس"
          ></textarea>

          <label>عکس پروفایل</label>

          <input
            id="hazaraEditAvatar"
            type="file"
            accept="image/*"
          >

          <div class="modal-actions">

            <button
              class="primary"
              onclick="hazaraSaveProfile()"
            >
              ذخیره تغییرات
            </button>

            <button
              class="cancel"
              onclick="hazaraCloseProfileEditor()"
            >
              بستن
            </button>

          </div>

        </div>

      </div>

    `;

    document.body.appendChild(modal);

  }

  document.getElementById("hazaraEditName").value =
    profile.full_name || "";

  document.getElementById("hazaraEditUsername").value =
    profile.username || "";

  document.getElementById("hazaraEditBio").value =
    profile.bio || "";

  modal.classList.add("show");

};


/* بستن پنجره ویرایش */

window.hazaraCloseProfileEditor = function () {

  document
    .getElementById("hazaraProfileEditor")
    ?.classList.remove("show");

};


/* ذخیره پروفایل در دیتابیس */

window.hazaraSaveProfile = async function () {

  const user = window.hazaraUser;

  if (!user) {
    window.hazaraToast?.("ابتدا وارد حساب شو.");
    return;
  }

  const fullName = document
    .getElementById("hazaraEditName")
    .value.trim();

  const username = document
    .getElementById("hazaraEditUsername")
    .value.trim()
    .replace(/^@/, "")
    .toLowerCase();

  const bio = document
    .getElementById("hazaraEditBio")
    .value.trim();

  const avatarInput = document.getElementById(
    "hazaraEditAvatar"
  );

  if (fullName.length < 2) {
    window.hazaraToast?.("نام کامل را درست وارد کن.");
    return;
  }

  if (
    username &&
    !/^[a-z0-9_]{3,30}$/.test(username)
  ) {
    window.hazaraToast?.(
      "نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد یا _ باشد."
    );
    return;
  }

  const saveButton = document.querySelector(
    "#hazaraProfileEditor .primary"
  );

  if (saveButton) {
    saveButton.disabled = true;
    saveButton.textContent = "در حال ذخیره...";
  }

  try {

    const db = window.hazaraGetDB();

    let avatarURL = window.hazaraProfile?.avatar_url || null;

    const file = avatarInput?.files?.[0];

    if (file) {

      if (!file.type.startsWith("image/")) {
        throw new Error("فقط فایل تصویر مجاز است.");
      }

      if (
        file.size >
        window.HAZARA_CONFIG.MAX_IMAGE_SIZE
      ) {
        throw new Error("حجم تصویر بیشتر از ۵ مگابایت است.");
      }

      const extension =
        file.name.split(".").pop().toLowerCase();

      const path =
        `${user.id}/avatars/${Date.now()}.${extension}`;

      const { error: uploadError } = await db.storage
        .from(window.HAZARA_CONFIG.STORAGE_BUCKET)
        .upload(path, file, {
          upsert: false,
          contentType: file.type
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = db.storage
        .from(window.HAZARA_CONFIG.STORAGE_BUCKET)
        .getPublicUrl(path);

      avatarURL = publicData.publicUrl;

    }

    const updates = {
      id: user.id,
      full_name: fullName,
      username: username || null,
      bio: bio,
      avatar_url: avatarURL
    };

    const { data, error } = await db
      .from("profiles")
      .update({
        full_name: updates.full_name,
        username: updates.username,
        bio: updates.bio,
        avatar_url: updates.avatar_url
      })
      .eq("id", user.id)
      .select()
      .single();

    if (error) throw error;

    window.hazaraProfile = data;

    window.hazaraRenderProfile();

    window.hazaraCloseProfileEditor();

    window.hazaraToast?.(
      "پروفایل با موفقیت ذخیره شد."
    );

  } catch (error) {

    console.error("PROFILE SAVE ERROR:", error);

    window.hazaraToast?.(
      error.message || "ذخیره پروفایل ناموفق بود."
    );

  } finally {

    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = "ذخیره تغییرات";
    }

  }

};
