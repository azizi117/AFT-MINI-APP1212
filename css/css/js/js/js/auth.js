
/* =====================================
   HAZARA JAT
   AUTHENTICATION ENGINE
===================================== */

"use strict";

window.HAZARA_AUTH = {
  mode: "login",
  busy: false
};


/* نمایش پیام ورود */

window.hazaraAuthMessage = function (message, success = false) {

  const box = document.getElementById("authMessage");

  if (!box) {
    window.hazaraToast?.(message);
    return;
  }

  box.textContent = message;
  box.classList.add("show");
  box.classList.toggle("auth-success", success);
  box.classList.toggle("auth-error", !success);

};


/* تغییر حالت ورود و ثبت‌نام */

window.switchAuthMode = function (mode) {

  if (!["login", "register"].includes(mode)) return;

  window.HAZARA_AUTH.mode = mode;

  const loginTab = document.getElementById("loginTab");
  const registerTab = document.getElementById("registerTab");
  const nameField = document.getElementById("nameField");
  const submit = document.getElementById("authSubmit");
  const forgot = document.getElementById("forgotPasswordButton");
  const password = document.getElementById("authPassword");

  loginTab?.classList.toggle("active", mode === "login");
  registerTab?.classList.toggle("active", mode === "register");

  if (nameField) {
    nameField.classList.toggle("hidden", mode !== "register");
  }

  if (submit) {
    submit.textContent =
      mode === "login" ? "ورود به حساب" : "ساخت حساب جدید";
  }

  if (forgot) {
    forgot.classList.toggle("hidden", mode !== "login");
  }

  if (password) {
    password.autocomplete =
      mode === "login" ? "current-password" : "new-password";
  }

  const box = document.getElementById("authMessage");
  box?.classList.remove("show");

};


/* باز کردن صفحه ورود */

window.openAuthScreen = function () {

  const screen = document.getElementById("authScreen");

  if (!screen) {
    window.hazaraToast?.("صفحه ورود هنوز در HTML اضافه نشده است");
    return;
  }

  screen.classList.add("show");
  window.switchAuthMode("login");

};


/* بستن صفحه ورود */

window.closeAuthScreen = function () {

  const screen = document.getElementById("authScreen");

  screen?.classList.remove("show");

};


/* بررسی اتصال دیتابیس */

window.hazaraGetDB = function () {

  if (!window.hazaraDB) {
    throw new Error(
      "اتصال Supabase آماده نیست. فایل config.js را بررسی کن."
    );
  }

  return window.hazaraDB;

};


/* ثبت‌نام و ورود */

window.handleAuth = async function (event) {

  event.preventDefault();

  if (window.HAZARA_AUTH.busy) return;

  const db = window.hazaraGetDB();

  const email = document
    .getElementById("authEmail")
    .value.trim();

  const password = document
    .getElementById("authPassword")
    .value;

  const fullName = document
    .getElementById("authFullName")
    ?.value.trim() || "";

  if (!email || !password) {
    window.hazaraAuthMessage("ایمیل و رمز عبور را وارد کن");
    return;
  }

  if (password.length < 6) {
    window.hazaraAuthMessage("رمز عبور باید حداقل ۶ کاراکتر باشد");
    return;
  }

  if (
    window.HAZARA_AUTH.mode === "register" &&
    fullName.length < 2
  ) {
    window.hazaraAuthMessage("نام کامل را وارد کن");
    return;
  }

  const submit = document.getElementById("authSubmit");

  window.HAZARA_AUTH.busy = true;

  if (submit) {
    submit.disabled = true;
    submit.textContent = "لطفاً صبر کن...";
  }

  try {

    let result;

    if (window.HAZARA_AUTH.mode === "register") {

      result = await db.auth.signUp({

        email: email,

        password: password,

        options: {
          data: {
            full_name: fullName
          },

          emailRedirectTo:
            window.location.origin +
            window.location.pathname
        }

      });

    } else {

      result = await db.auth.signInWithPassword({

        email: email,

        password: password

      });

    }

    if (result.error) {
      throw result.error;
    }

    if (window.HAZARA_AUTH.mode === "register") {

      if (result.data.session) {

        window.hazaraAuthMessage(
          "حساب ساخته شد و وارد برنامه شدی.",
          true
        );

        await window.hazaraLoadProfile?.();

        window.closeAuthScreen();

      } else {

        window.hazaraAuthMessage(
          "حساب ساخته شد. ایمیل خود را باز کن و لینک تأیید را بزن.",
          true
        );

      }

    } else {

      window.hazaraAuthMessage(
        "ورود موفقیت‌آمیز بود.",
        true
      );

      await window.hazaraLoadProfile?.();

      window.closeAuthScreen();

    }

  } catch (error) {

    console.error("HAZARA AUTH ERROR:", error);

    window.hazaraAuthMessage(
      window.hazaraTranslateAuthError(error)
    );

  } finally {

    window.HAZARA_AUTH.busy = false;

    if (submit) {
      submit.disabled = false;
      submit.textContent =
        window.HAZARA_AUTH.mode === "login"
          ? "ورود به حساب"
          : "ساخت حساب جدید";
    }

  }

};


/* ترجمه خطاهای رایج */

window.hazaraTranslateAuthError = function (error) {

  const message = String(error?.message || "").toLowerCase();

  if (message.includes("invalid login credentials")) {
    return "ایمیل یا رمز عبور اشتباه است.";
  }

  if (message.includes("user already registered")) {
    return "این ایمیل قبلاً ثبت‌نام شده است.";
  }

  if (message.includes("password should be")) {
    return "رمز عبور باید حداقل ۶ کاراکتر باشد.";
  }

  if (message.includes("email not confirmed")) {
    return "ابتدا ایمیل خود را تأیید کن.";
  }

  if (message.includes("network")) {
    return "اتصال اینترنت را بررسی کن.";
  }

  return error?.message || "خطای ناشناخته در ورود و ثبت‌نام.";

};


/* فراموشی رمز عبور */

window.resetPassword = async function () {

  const email = document
    .getElementById("authEmail")
    ?.value.trim();

  if (!email) {
    window.hazaraAuthMessage(
      "ابتدا ایمیل خود را وارد کن."
    );
    return;
  }

  try {

    const db = window.hazaraGetDB();

    const { error } = await db.auth.resetPasswordForEmail(
      email,
      {
        redirectTo:
          window.location.origin +
          window.location.pathname
      }
    );

    if (error) throw error;

    window.hazaraAuthMessage(
      "لینک بازیابی رمز عبور به ایمیلت ارسال شد.",
      true
    );

  } catch (error) {

    window.hazaraAuthMessage(
      window.hazaraTranslateAuthError(error)
    );

  }

};


/* خروج از حساب */

window.hazaraLogout = async function () {

  if (!confirm("از حساب خود خارج می‌شوی؟")) return;

  try {

    const db = window.hazaraGetDB();

    const { error } = await db.auth.signOut();

    if (error) throw error;

    window.openAuthScreen();

    window.hazaraToast("از حساب خارج شدی.");

  } catch (error) {

    console.error(error);

    window.hazaraToast(
      window.hazaraTranslateAuthError(error)
    );

  }

};


/* بررسی نشست کاربر */

window.hazaraCheckSession = async function () {

  try {

    const db = window.hazaraGetDB();

    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    if (data.session) {

      window.hazaraUser = data.session.user;

      await window.hazaraLoadProfile?.();

    } else {

      window.hazaraUser = null;

    }

  } catch (error) {

    console.error("SESSION CHECK ERROR:", error);

  }

};


/* گوش دادن به تغییر وضعیت حساب */

window.hazaraListenAuth = function () {

  const db = window.hazaraGetDB();

  db.auth.onAuthStateChange((event, session) => {

    window.hazaraUser = session?.user || null;

    if (event === "SIGNED_OUT") {
      window.openAuthScreen();
    }

  });

};


/* شروع سیستم ورود */

window.hazaraInitializeAuth = async function () {

  if (!window.hazaraDB) {
    console.error("Supabase config is not loaded.");
    return;
  }

  window.hazaraListenAuth();

  await window.hazaraCheckSession();

};

document.addEventListener("DOMContentLoaded", () => {

  window.hazaraInitializeAuth();

});
