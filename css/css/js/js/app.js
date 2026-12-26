
/* =====================================
   HAZARA JAT
   MAIN APPLICATION ENGINE
===================================== */

"use strict";

window.HAZARA_APP = {

  currentPage: "home",

  pages: [
    "home",
    "explore",
    "create",
    "messages",
    "profile"
  ],

  initialized: false

};


/* نمایش پیام */

window.hazaraToast = function (message) {

  let toast = document.getElementById("hazaraToast");

  if (!toast) {

    toast = document.createElement("div");

    toast.id = "hazaraToast";

    toast.className = "toast";

    document.body.appendChild(toast);

  }

  toast.textContent = message;

  toast.classList.add("show");

  clearTimeout(window.hazaraToastTimer);

  window.hazaraToastTimer = setTimeout(() => {

    toast.classList.remove("show");

  }, 2600);

};


/* تغییر صفحه */

window.hazaraNavigate = function (pageName) {

  if (!window.HAZARA_APP.pages.includes(pageName)) {

    console.error("Unknown page:", pageName);

    return;

  }

  const target = document.getElementById(pageName);

  if (!target) {

    window.hazaraToast("صفحه موردنظر هنوز ساخته نشده است");

    return;

  }

  document.querySelectorAll(".page").forEach(page => {

    page.classList.remove("active");

  });

  target.classList.add("active");

  window.HAZARA_APP.currentPage = pageName;

  document.querySelectorAll(".nav-item").forEach(button => {

    button.classList.remove("active");

    if (button.dataset.page === pageName) {

      button.classList.add("active");

    }

  });

  window.scrollTo({

    top: 0,

    behavior: "smooth"

  });

};


/* لایک محلی پست */

window.hazaraToggleLike = function (button) {

  if (!button) return;

  const liked = button.classList.toggle("liked");

  const icon = button.querySelector(".ico");

  if (icon) {

    icon.textContent = liked ? "❤️" : "♡";

  }

  const counter = button.querySelector(".count");

  if (counter) {

    let count = Number(counter.textContent) || 0;

    counter.textContent = Math.max(
      0,
      count + (liked ? 1 : -1)
    );

  }

};


/* ذخیره محلی پست */

window.hazaraToggleSave = function (button) {

  if (!button) return;

  const saved = button.classList.toggle("saved");

  const icon = button.querySelector(".ico");

  if (icon) {

    icon.textContent = saved ? "🔖" : "♧";

  }

  window.hazaraToast(
    saved ? "پست ذخیره شد" : "از ذخیره‌ها برداشته شد"
  );

};


/* باز کردن پنجره ساخت پست */

window.hazaraOpenCreate = function () {

  const modal = document.getElementById("createModal");

  if (!modal) {

    window.hazaraToast("پنجره ساخت پست هنوز آماده نیست");

    return;

  }

  modal.classList.add("show");

};


/* بستن پنجره ساخت پست */

window.hazaraCloseCreate = function () {

  const modal = document.getElementById("createModal");

  if (modal) {

    modal.classList.remove("show");

  }

};


/* ثبت پیش‌نویس پست */

window.hazaraSaveDraft = function () {

  const input = document.getElementById("postText");

  if (!input) return;

  const content = input.value.trim();

  if (!content) {

    window.hazaraToast("اول متن پست را بنویس");

    return;

  }

  const drafts = JSON.parse(
    localStorage.getItem("hazaraDrafts") || "[]"
  );

  drafts.unshift({

    id: Date.now(),

    content: content,

    created_at: new Date().toISOString()

  });

  localStorage.setItem(
    "hazaraDrafts",
    JSON.stringify(drafts)
  );

  input.value = "";

  window.hazaraCloseCreate();

  window.hazaraToast("پیش‌نویس ذخیره شد");

};


/* اتصال دکمه‌های منو */

window.hazaraBindNavigation = function () {

  document.querySelectorAll(".nav-item").forEach(button => {

    if (button.dataset.hazaraBound === "1") return;

    button.dataset.hazaraBound = "1";

    button.addEventListener("click", () => {

      const page = button.dataset.page;

      if (page) {

        window.hazaraNavigate(page);

      }

    });

  });

};


/* راه‌اندازی برنامه */

window.hazaraInitializeApp = function () {

  if (window.HAZARA_APP.initialized) return;

  window.hazaraBindNavigation();

  window.HAZARA_APP.initialized = true;

  console.log("HAZARA JAT application initialized.");

};


if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    window.hazaraInitializeApp
  );

} else {

  window.hazaraInitializeApp();

}
