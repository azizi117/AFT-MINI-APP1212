/* =========================================
   HAZARA JAT
   NAVIGATION MODULE
========================================= */

const PAGE_IDS = {
    home: "homePage",
    explore: "explorePage",
    create: "createPage",
    messages: "messagesPage",
    notifications: "notificationsPage",
    profile: "profilePage",
    groups: "groupsPage",
    channels: "channelsPage",\n    settings: "settingsPage"
};

let currentPage = "home";
let navigationInitialized = false;

/* SHOW PAGE */
export function navigateTo(pageName) {
    const pageId = PAGE_IDS[pageName];

    if (!pageId) {
        console.warn("Unknown page:", pageName);
        return false;
    }

    const targetPage = document.getElementById(pageId);

    if (!targetPage) {
        console.error("Page not found:", pageId);
        return false;
    }

    const previousPage = currentPage;

    document.querySelectorAll("#pageContainer .page")
        .forEach(page => {
            page.classList.remove("active");
            page.classList.add("hidden");
        });

    targetPage.classList.remove("hidden");
    targetPage.classList.add("active");

    document.querySelectorAll(".nav-item[data-page]")
        .forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === pageName
            );
        });

    currentPage = pageName;

    try {
        history.replaceState(
            { page: pageName },
            "",
            `#${pageName}`
        );
    } catch (error) {
        console.warn("History update failed:", error);
    }

    window.dispatchEvent(
        new CustomEvent("hazara:pagechange", {
            detail: {
                page: pageName,
                previousPage
            }
        })
    );

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });

    return true;
}

/* GET CURRENT PAGE */
export function getCurrentPage() {
    return currentPage;
}

/* GO HOME */
export function goHome() {
    return navigateTo("home");
}

/* INITIALIZE NAVIGATION */
export function initNavigation() {
    if (navigationInitialized) return;

    navigationInitialized = true;

    document.addEventListener("click", event => {
        const button = event.target.closest("[data-page]");

        if (!button) return;

        const pageName = button.dataset.page;

        if (!pageName) return;

        event.preventDefault();
        navigateTo(pageName);
    });

    const menuButton = document.getElementById("menuButton");

    menuButton?.addEventListener("click", () => {
        window.dispatchEvent(
            new CustomEvent("hazara:menu")
        );
    });

    window.addEventListener("popstate", () => {
        const pageName = location.hash.replace("#", "");

        navigateTo(
            PAGE_IDS[pageName] ? pageName : "home"
        );
    });

    const initialPage = location.hash.replace("#", "");

    navigateTo(
        PAGE_IDS[initialPage] ? initialPage : "home"
    );

    console.log("HAZARA JAT: Navigation initialized");
}
