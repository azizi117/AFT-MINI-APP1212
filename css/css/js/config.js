
/* =====================================
   HAZARA JAT
   SUPABASE CONFIGURATION
===================================== */

"use strict";

window.HAZARA_CONFIG = Object.freeze({

  APP_NAME: "HAZARA JAT",

  APP_VERSION: "1.0.0",

  SUPABASE_URL:
    "https://vnxieyyzkbwiznlptgio.supabase.co",

  SUPABASE_KEY:
    "sb_publishable_pwHt4HLIEA0p0XYfLMOrMA_AefsjM-C",

  STORAGE_BUCKET:
    "hazara-media",

  DEFAULT_AVATAR:
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80",

  MAX_IMAGE_SIZE:
    5 * 1024 * 1024,

  MAX_VIDEO_SIZE:
    50 * 1024 * 1024

});

/* اتصال مرکزی به Supabase */

(function () {

  if (!window.supabase) {
    console.error(
      "HAZARA JAT: Supabase library not loaded."
    );
    return;
  }

  if (!window.HAZARA_CONFIG.SUPABASE_URL ||
      !window.HAZARA_CONFIG.SUPABASE_KEY) {
    console.error(
      "HAZARA JAT: Supabase configuration missing."
    );
    return;
  }

  window.hazaraDB =
    window.supabase.createClient(
      window.HAZARA_CONFIG.SUPABASE_URL,
      window.HAZARA_CONFIG.SUPABASE_KEY,
      {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true
        }
      }
    );

  console.log(
    "HAZARA JAT: Supabase client initialized."
  );

})();
