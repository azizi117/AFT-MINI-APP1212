/* =========================================
   HAZARA JAT
   SUPABASE CONFIGURATION
   Step 10
========================================= */

import { createClient } from
    "https://esm.sh/@supabase/supabase-js@2";

/* SUPABASE PROJECT */
export const SUPABASE_URL =
    "https://vnxieyyzkbwiznlptgio.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_pwHt4HLIEA0p0XYfLMOrMA_AefsjM-C";

/* CREATE CLIENT */
export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            flowType: "pkce"
        },
        global: {
            headers: {
                "X-Client-Info": "hazara-jat-web"
            }
        }
    }
);

/* CURRENT USER */
export async function getCurrentUser() {
    const {
        data: { user },
        error
    } = await supabase.auth.getUser();

    if (error) {
        console.error("User error:", error.message);
        return null;
    }

    return user;
}

/* CURRENT SESSION */
export async function getCurrentSession() {
    const {
        data: { session },
        error
    } = await supabase.auth.getSession();

    if (error) {
        console.error("Session error:", error.message);
        return null;
    }

    return session;
}

/* AUTH STATE LISTENER */
export function onAuthChange(callback) {
    const {
        data: { subscription }
    } = supabase.auth.onAuthStateChange(
        (event, session) => {
            callback(event, session);
        }
    );

    return subscription;
}

/* DATABASE ERROR HANDLER */
export function handleDatabaseError(error) {
    console.error("HAZARA JAT:", error);

    return error?.message ||
        "خطایی در ارتباط با سرور رخ داد.";
}
