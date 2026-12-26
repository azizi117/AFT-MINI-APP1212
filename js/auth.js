/* =========================================
   HAZARA JAT
   AUTHENTICATION MODULE
========================================= */

import { supabase } from "./config.js";

let authInitialized = false;

function showAuthMessage(form, message, type = "error") {
    let box = form.querySelector(".auth-message");

    if (!box) {
        box = document.createElement("p");
        box.className = "auth-message";
        box.style.cssText = `
            padding:12px;
            margin-top:12px;
            border-radius:10px;
            text-align:center;
            font-size:14px;
            background:#151922;
            color:#d6ad55;
        `;
        form.appendChild(box);
    }

    box.textContent = message;
    box.style.color = type === "success" ? "#65d69a" : "#ff7777";
}

function setFormLoading(form, loading) {
    const button = form.querySelector('button[type="submit"]');

    if (!button) return;

    if (!button.dataset.originalText) {
        button.dataset.originalText = button.textContent;
    }

    button.disabled = loading;
    button.textContent = loading
        ? "لطفاً صبر کنید..."
        : button.dataset.originalText;
}

function switchAuthTab(tabName) {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");

    document.querySelectorAll("[data-auth-tab]").forEach(tab => {
        tab.classList.toggle(
            "active",
            tab.dataset.authTab === tabName
        );
    });

    loginForm?.classList.toggle("hidden", tabName !== "login");
    registerForm?.classList.toggle("hidden", tabName !== "register");
}

async function handleLogin(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const email = document.getElementById("loginEmail")?.value.trim();
    const password = document.getElementById("loginPassword")?.value;

    if (!email || !password) {
        showAuthMessage(form, "ایمیل و رمز عبور را وارد کنید.");
        return;
    }

    setFormLoading(form, true);

    try {
        const { error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        showAuthMessage(form, "ورود موفقیت‌آمیز بود.", "success");

    } catch (error) {
        showAuthMessage(
            form,
            error.message || "ورود انجام نشد."
        );
    } finally {
        setFormLoading(form, false);
    }
}

async function handleRegister(event) {
    event.preventDefault();

    const form = event.currentTarget;

    const fullName =
        document.getElementById("registerName")?.value.trim();

    const username =
        document.getElementById("registerUsername")?.value
            .trim()
            .toLowerCase();

    const email =
        document.getElementById("registerEmail")?.value.trim();

    const password =
        document.getElementById("registerPassword")?.value;

    const phone =
        document.getElementById("registerPhone")?.value.trim();

    if (!fullName || !username || !email || !password || !phone) {
        showAuthMessage(form, "تمام فیلدها را تکمیل کنید.");
        return;
    }

    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        showAuthMessage(
            form,
            "نام کاربری باید ۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط باشد."
        );
        return;
    }

    if (!/^\+?[0-9\s().-]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7) {
        showAuthMessage(form, "شماره موبایل را با کد کشور وارد کنید؛ مانند +447...");
        return;
    }

    if (password.length < 6) {
        showAuthMessage(
            form,
            "رمز عبور باید حداقل ۶ کاراکتر باشد."
        );
        return;
    }

    setFormLoading(form, true);

    try {
        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name: fullName,
                    username,
                    phone_number: phone
                }
            }
        });

        if (error) throw error;

        if (data.session) {
            showAuthMessage(
                form,
                "حساب شما با موفقیت ساخته شد.",
                "success"
            );
        } else {
            showAuthMessage(
                form,
                "ثبت‌نام انجام شد. ایمیل خود را برای تأیید بررسی کنید.",
                "success"
            );
        }

    } catch (error) {
        showAuthMessage(
            form,
            error.message || "ثبت‌نام انجام نشد."
        );
    } finally {
        setFormLoading(form, false);
    }
}

export function initAuth() {
    if (authInitialized) return;

    authInitialized = true;

    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");

    loginForm?.addEventListener("submit", handleLogin);
    registerForm?.addEventListener("submit", handleRegister);

    document.getElementById("forgotPasswordButton")?.addEventListener("click", async () => {
        const email = document.getElementById("loginEmail")?.value.trim();
        if (!email) { showAuthMessage(loginForm, "ابتدا ایمیل خود را وارد کنید."); return; }
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: "https://azizi117.github.io/AFT-MINI-APP1212/" });
            if (error) throw error;
            showAuthMessage(loginForm, "اگر این ایمیل ثبت شده باشد، لینک بازیابی برای آن ارسال می‌شود.", "success");
        } catch (error) { showAuthMessage(loginForm, error.message || "ارسال لینک بازیابی ناموفق بود."); }
    });

    document.querySelectorAll("[data-auth-tab]").forEach(tab => {
        tab.addEventListener("click", () => {
            switchAuthTab(tab.dataset.authTab);
        });
    });

    console.log("HAZARA JAT: Authentication initialized");
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();

    if (error) {
        throw error;
    }
}
