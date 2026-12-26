import { supabase } from "./config.js";
import { signOut } from "./auth.js";

let initialized = false;
const PREF_KEY = "hazara-jat-preferences";

function message(text, success = false) {
    const box = document.getElementById("settingsMessage");
    if (!box) return;
    box.textContent = text;
    box.dataset.state = success ? "success" : "error";
}

function readPreferences() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); }
    catch { return {}; }
}

function savePreferences() {
    const preferences = {};
    document.querySelectorAll("[data-preference]").forEach(input => {
        preferences[input.dataset.preference] = input.checked;
    });
    localStorage.setItem(PREF_KEY, JSON.stringify(preferences));
}

async function loadSettings() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error("برای دیدن تنظیمات ابتدا وارد حساب شوید.");

    const metadata = user.user_metadata || {};
    document.getElementById("settingsAccountInfo").textContent =
        "ایمیل فعلی: " + (user.email || "ثبت نشده");
    document.getElementById("settingsEmail").value = user.email || "";
    document.getElementById("settingsFullName").value = metadata.full_name || "";
    document.getElementById("settingsUsername").value = metadata.username || "";
    document.getElementById("settingsPhone").value = metadata.phone_number || "";

    const prefs = readPreferences();
    document.querySelectorAll("[data-preference]").forEach(input => {
        const key = input.dataset.preference;
        if (Object.prototype.hasOwnProperty.call(prefs, key)) input.checked = !!prefs[key];
    });
}

export function initSettings() {
    if (initialized) return;
    initialized = true;

    document.getElementById("settingsProfileForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const button = event.currentTarget.querySelector("button[type=submit]");
        button.disabled = true;
        try {
            const full_name = document.getElementById("settingsFullName").value.trim();
            const username = document.getElementById("settingsUsername").value.trim().toLowerCase();
            const phone_number = document.getElementById("settingsPhone").value.trim();
            if (!full_name) throw new Error("نام کامل را وارد کنید.");
            if (username && !/^[a-z0-9_.]{3,30}$/.test(username)) throw new Error("نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد، نقطه یا زیرخط باشد.");
            if (phone_number && (!/^\+?[0-9\s().-]{7,20}$/.test(phone_number) || phone_number.replace(/\D/g, "").length < 7)) throw new Error("شماره موبایل معتبر نیست.");
            const { error } = await supabase.auth.updateUser({ data: { full_name, username, phone_number } });
            if (error) throw error;
            message("اطلاعات حساب ذخیره شد. شماره موبایل هنوز تأیید پیامکی نشده است.", true);
        } catch (error) { message(error.message || "ذخیره اطلاعات ناموفق بود."); }
        finally { button.disabled = false; }
    });

    document.getElementById("settingsEmailForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const email = document.getElementById("settingsEmail").value.trim();
        try {
            const { error } = await supabase.auth.updateUser({ email });
            if (error) throw error;
            message("درخواست تغییر ایمیل ثبت شد؛ صندوق ایمیل جدید را برای تأیید بررسی کنید.", true);
        } catch (error) { message(error.message || "تغییر ایمیل انجام نشد."); }
    });

    document.getElementById("settingsPasswordForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const password = document.getElementById("settingsNewPassword").value;
        if (password.length < 6) { message("رمز عبور باید حداقل ۶ کاراکتر باشد."); return; }
        try {
            const { error } = await supabase.auth.updateUser({ password });
            if (error) throw error;
            event.currentTarget.reset();
            message("رمز عبور با موفقیت تغییر کرد.", true);
        } catch (error) { message(error.message || "تغییر رمز عبور ناموفق بود."); }
    });

    document.querySelectorAll("[data-preference]").forEach(input => {
        input.addEventListener("change", savePreferences);
    });

    document.getElementById("settingsSignOut")?.addEventListener("click", async () => {
        if (!confirm("از حساب خود خارج می‌شوید؟")) return;
        try { await signOut(); }
        catch (error) { message(error.message || "خروج انجام نشد."); }
    });

    window.addEventListener("hazara:pagechange", event => {
        if (event.detail?.page === "settings") loadSettings().catch(error => message(error.message));
    });

    loadSettings().catch(error => message(error.message));
}
