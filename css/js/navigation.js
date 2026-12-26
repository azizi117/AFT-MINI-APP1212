/* =========================================
   HAZARA JAT
   NAVIGATION MODULE
   Step 12
========================================= */

const PAGE_IDS = {
    home: "homePage",
    explore: "explorePage",
    create: "createPage",
    messages: "messagesPage",
    notifications: "notificationsPage",
    profile: "profilePage",
    groups: "groupsPage",
    channels: "channelsPage"
};

let currentPage = "home";

/* SHOW PAGE */
export function navigateTo(pageName) {
    const pageId = PAGE_IDS[pageName];

    if (!pageId) {
        console.warn("Unknown page:", pageName);
        return false;
    }

    const targetPage = document.getElementById(pageId);

    if (!targetPage) {
        console.error("Page element not found:", pageId);
        return false;
    }

    /* Hide all pages */
    document.querySelectorAll("#pageContainer .page")
        .forEach((page) => {
            page.classList.remove("active");
            page.classList.add("hidden");
        });

    /* Show selected page */
    targetPage.classList.remove("hidden");
    targetPage.classList.add("active");

    /* Update navigation buttons */
    document.querySelectorAll(".nav-item[data-page]")
        .forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.page === pageName
            );
        });

    currentPage = pageName;

    /* Update browser history state */
    try {
        history.replaceState(
            { page: pageName },
            "",
            `#${pageName}`
        );
    } catch (error) {
        console.warn("History update failed:", error);
    }

    /* Notify other modules */
    window.dispatchEvent(
        new CustomEvent("hazara:pagechange", {
            detail: {
                page: pageName,
                previousPage: currentPage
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

/* NAVIGATION INITIALIZATION */
export function initNavigation() {

    /* All buttons with data-page */
    document.addEventListener("click", (event) => {
        const button = event.target.closest("[data-page]");

        if (!button) return;

        const pageName = button.dataset.page;

        if (!pageName) return;

        event.preventDefault();

        navigateTo(pageName);
    });

    /* Menu button */
    const menuButton = document.getElementById("menuButton");

    if (menuButton) {
        menuButton.addEventListener("click", () => {
            window.dispatchEvent(
                new CustomEvent("hazara:menu")
            );
        });
    }

    /* Browser back and forward */
    window.addEventListener("popstate", () => {
        const pageName = location.hash.replace("#", "");

        if (PAGE_IDS[pageName]) {
            navigateTo(pageName);
        } else {
            navigateTo("home");
        }
    });

    /* Initial page */
    const initialPage = location.hash.replace("#", "");

    navigateTo(
        PAGE_IDS[initialPage] ? initialPage : "home"
    );
}
