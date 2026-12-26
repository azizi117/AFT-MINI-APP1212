import { supabase } from "./config.js";

import { initAuth } from "./auth.js";
import { initNavigation } from "./navigation.js";
import { initPosts } from "./posts.js";
import { initStories } from "./stories.js";
import { initComments } from "./comments.js";
import { initLikes } from "./likes.js";
import { initProfile } from "./profile.js?v=12f0680";
import { initFollowButtons } from "./follow.js";
import { initMessages } from "./messages.js";
import { initCallSystem } from "./calls.js";
import { initGroups } from "./groups.js";
import { initChannels } from "./channels.js";
import { initNotifications } from "./notifications.js";
import { initSearch } from "./search.js";
import { initSettings } from "./settings.js";

let currentUserId = null;
let initializedUserId = null;
let authSubscription = null;
let globalEventsInitialized = false;

const appModules = [
    ["navigation", initNavigation],
    ["posts", initPosts],
    ["stories", initStories],
    ["comments", initComments],
    ["likes", initLikes],
    ["profile", initProfile],
    ["follow", initFollowButtons],
    ["messages", initMessages],
    ["calls", initCallSystem],
    ["groups", initGroups],
    ["channels", initChannels],
    ["notifications", initNotifications],
    ["search", initSearch],
    ["settings", initSettings]
];

function getElement(id) {
    return document.getElementById(id);
}

function showLoading() {
    getElement("appLoading")?.classList.remove("hidden");
    getElement("authScreen")?.classList.add("hidden");
    getElement("mainApp")?.classList.add("hidden");
}

function showLoginScreen() {
    getElement("appLoading")?.classList.add("hidden");
    getElement("mainApp")?.classList.add("hidden");
    getElement("authScreen")?.classList.remove("hidden");
}

function showMainApplication() {
    getElement("appLoading")?.classList.add("hidden");
    getElement("authScreen")?.classList.add("hidden");
    getElement("mainApp")?.classList.remove("hidden");
}

function initializeModule(name, callback) {
    try {
        callback();

        console.log(
            `HAZARA JAT: ${name} initialized`
        );

    } catch (error) {
        console.error(
            `HAZARA JAT: ${name} initialization failed`,
            error
        );
    }
}

function initializeApplicationModules() {
    appModules.forEach(([name, callback]) => {
        initializeModule(name, callback);
    });
}

function initializeGlobalEvents() {
    if (globalEventsInitialized) return;

    globalEventsInitialized = true;

    document.addEventListener("click", event => {
        const refreshButton = event.target.closest("#refreshFeed");

        if (refreshButton) {
            document.dispatchEvent(
                new CustomEvent("hazara:refresh-feed")
            );
        }
    });

    document.addEventListener("visibilitychange", () => {
        if (
            document.visibilityState === "visible" &&
            currentUserId
        ) {
            document.dispatchEvent(
                new CustomEvent("hazara:app-visible")
            );
        }
    });

    window.addEventListener("online", () => {
        document.dispatchEvent(
            new CustomEvent("hazara:online")
        );
    });

    window.addEventListener("offline", () => {
        document.dispatchEvent(
            new CustomEvent("hazara:offline")
        );
    });

    document.addEventListener("openprofile", event => {
        const userId = event.detail?.userId;

        if (!userId) return;

        document.dispatchEvent(
            new CustomEvent("hazara:open-profile", {
                detail: { userId }
            })
        );
    });

    document.addEventListener("openpost", event => {
        const postId = event.detail?.postId;

        if (!postId) return;

        document.dispatchEvent(
            new CustomEvent("hazara:open-post", {
                detail: { postId }
            })
        );
    });
}

async function handleSignedIn(user) {
    if (!user) return;

    currentUserId = user.id;

    showMainApplication();

    if (initializedUserId === user.id) {
        return;
    }

    initializedUserId = user.id;

    initializeApplicationModules();

    document.dispatchEvent(
        new CustomEvent("hazara:ready", {
            detail: { user }
        })
    );

    console.log("HAZARA JAT is ready.");
}

function handleSignedOut() {
    currentUserId = null;
    initializedUserId = null;

    showLoginScreen();

    document.dispatchEvent(
        new CustomEvent("hazara:signedout")
    );
}

async function checkCurrentSession() {
    const { data, error } =
        await supabase.auth.getSession();

    if (error) {
        console.error("Session error:", error);
        showLoginScreen();
        return;
    }

    if (data.session?.user) {
        await handleSignedIn(data.session.user);
    } else {
        handleSignedOut();
    }
}

function listenToAuthentication() {
    const { data } = supabase.auth.onAuthStateChange(
        (event, session) => {
            console.log(
                "Authentication event:",
                event
            );

            if (session?.user) {
                handleSignedIn(session.user);
            } else {
                handleSignedOut();
            }
        }
    );

    authSubscription = data.subscription;
}

async function startApplication() {
    showLoading();

    initializeGlobalEvents();

    try {
        initializeModule(
            "authentication",
            initAuth
        );

        listenToAuthentication();

        // Never leave the user stuck on the loading screen if session
        // restoration is delayed by the browser or network.
        let startupTimer;
        try {
            await Promise.race([
                checkCurrentSession(),
                new Promise((_, reject) => {
                    startupTimer = setTimeout(
                        () => reject(new Error("Session check timed out")),
                        8000
                    );
                })
            ]);
        } finally {
            clearTimeout(startupTimer);
        }

    } catch (error) {
        console.error(
            "Application startup error:",
            error
        );

        showLoginScreen();
    }
}

window.addEventListener("beforeunload", () => {
    if (authSubscription) {
        authSubscription.unsubscribe();
    }
});

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        startApplication,
        { once: true }
    );
} else {
    startApplication();
}
