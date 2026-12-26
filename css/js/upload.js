/* =========================================
   HAZARA JAT
   MEDIA UPLOAD MODULE
   Step 13
========================================= */

import { supabase } from "./config.js";

const BUCKET = "hazara-media";

const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
const MAX_VIDEO_SIZE = 100 * 1024 * 1024;

/* ALLOWED FILE TYPES */
const IMAGE_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif"
];

const VIDEO_TYPES = [
    "video/mp4",
    "video/webm",
    "video/quicktime"
];

/* VALIDATE FILE */
export function validateMediaFile(file) {
    if (!file) {
        throw new Error("فایلی انتخاب نشده است.");
    }

    const isImage = IMAGE_TYPES.includes(file.type);
    const isVideo = VIDEO_TYPES.includes(file.type);

    if (!isImage && !isVideo) {
        throw new Error("فرمت فایل پشتیبانی نمی‌شود.");
    }

    if (isImage && file.size > MAX_IMAGE_SIZE) {
        throw new Error("حجم عکس نباید بیشتر از ۱۵ مگابایت باشد.");
    }

    if (isVideo && file.size > MAX_VIDEO_SIZE) {
        throw new Error("حجم ویدیو نباید بیشتر از ۱۰۰ مگابایت باشد.");
    }

    return {
        type: isImage ? "image" : "video",
        size: file.size,
        mimeType: file.type
    };
}

/* SAFE FILE NAME */
function createFileName(file) {
    const extension = file.name.split(".").pop()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    return `${crypto.randomUUID()}.${extension}`;
}

/* UPLOAD MEDIA */
export async function uploadMedia(
    file,
    folder = "posts",
    onProgress = null
) {
    const validation = validateMediaFile(file);

    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
        throw new Error("برای بارگذاری فایل ابتدا وارد حساب شوید.");
    }

    const allowedFolders = [
        "posts",
        "stories",
        "avatars",
        "covers",
        "messages",
        "channels",
        "groups"
    ];

    if (!allowedFolders.includes(folder)) {
        throw new Error("مسیر بارگذاری نامعتبر است.");
    }

    const fileName = createFileName(file);

    const filePath = `${user.id}/${folder}/${fileName}`;

    if (typeof onProgress === "function") {
        onProgress({
            status: "uploading",
            progress: 0
        });
    }

    const { data, error } = await supabase.storage
        .from(BUCKET)
        .upload(filePath, file, {
            cacheControl: "3600",
            contentType: file.type,
            upsert: false
        });

    if (error) {
        throw new Error(error.message || "آپلود فایل ناموفق بود.");
    }

    const {
        data: { publicUrl }
    } = supabase.storage
        .from(BUCKET)
        .getPublicUrl(data.path);

    if (typeof onProgress === "function") {
        onProgress({
            status: "completed",
            progress: 100
        });
    }

    return {
        path: data.path,
        url: publicUrl,
        type: validation.type,
        mimeType: validation.mimeType,
        size: file.size,
        name: fileName
    };
}

/* DELETE MEDIA */
export async function deleteMedia(filePath) {
    if (!filePath || typeof filePath !== "string") {
        throw new Error("مسیر فایل نامعتبر است.");
    }

    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
        throw new Error("ابتدا وارد حساب شوید.");
    }

    if (!filePath.startsWith(`${user.id}/`)) {
        throw new Error("اجازه حذف این فایل را ندارید.");
    }

    const { error } = await supabase.storage
        .from(BUCKET)
        .remove([filePath]);

    if (error) {
        throw new Error(error.message || "حذف فایل انجام نشد.");
    }

    return true;
}

/* GET PUBLIC URL */
export function getMediaUrl(filePath) {
    if (!filePath) return null;

    const {
        data: { publicUrl }
    } = supabase.storage
        .from(BUCKET)
        .getPublicUrl(filePath);

    return publicUrl;
}

/* PREVIEW SELECTED FILE */
export function createMediaPreview(file, container) {
    if (!file || !container) return null;

    validateMediaFile(file);

    const previewUrl = URL.createObjectURL(file);

    container.replaceChildren();

    const media = document.createElement(
        file.type.startsWith("video/") ? "video" : "img"
    );

    media.src = previewUrl;
    media.className = "media-preview-element";

    if (file.type.startsWith("video/")) {
        media.controls = true;
        media.playsInline = true;
    } else {
        media.alt = "پیش‌نمایش تصویر";
    }

    container.appendChild(media);

    return {
        url: previewUrl,
        element: media,
        cleanup() {
            URL.revokeObjectURL(previewUrl);
            container.replaceChildren();
        }
    };
}
