import { supabase } from "./config.js";

/* دریافت کاربر واردشده */
async function getCurrentUser() {
    const {
        data: { user },
        error
    } = await supabase.auth.getUser();

    if (error || !user) {
        throw new Error("برای استفاده از گروه‌ها ابتدا وارد حساب شوید.");
    }

    return user;
}

/* دریافت فهرست گروه‌ها */
export async function loadGroups(limit = 50) {
    const { data, error } = await supabase
        .from("groups")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) {
        console.error("Load groups error:", error);
        throw error;
    }

    return data || [];
}

/* دریافت اطلاعات یک گروه */
export async function getGroup(groupId) {
    if (!groupId) {
        throw new Error("شناسه گروه معتبر نیست.");
    }

    const { data, error } = await supabase
        .from("groups")
        .select("*")
        .eq("id", groupId)
        .single();

    if (error) {
        console.error("Get group error:", error);
        throw error;
    }

    return data;
}

/* ایجاد گروه جدید */
export async function createGroup({
    name,
    description = "",
    avatar_url = "",
    is_private = false
}) {
    const user = await getCurrentUser();

    const groupName = String(name || "").trim();

    if (groupName.length < 3) {
        throw new Error("نام گروه باید حداقل ۳ حرف باشد.");
    }

    if (groupName.length > 60) {
        throw new Error("نام گروه بیش از حد طولانی است.");
    }

    if (description.length > 500) {
        throw new Error("توضیحات گروه نباید بیشتر از ۵۰۰ حرف باشد.");
    }

    const { data, error } = await supabase
        .from("groups")
        .insert({
            name: groupName,
            description: String(description).trim(),
            avatar_url,
            is_private,
            owner_id: user.id
        })
        .select()
        .single();

    if (error) {
        console.error("Create group error:", error);
        throw error;
    }

    const { error: memberError } = await supabase
        .from("group_members")
        .insert({
            group_id: data.id,
            user_id: user.id,
            role: "admin"
        });

    if (memberError) {
        console.error("Add group owner error:", memberError);
        throw memberError;
    }

    document.dispatchEvent(
        new CustomEvent("groupcreated", {
            detail: { group: data }
        })
    );

    return data;
}

/* عضویت در گروه */
export async function joinGroup(groupId) {
    const user = await getCurrentUser();

    if (!groupId) {
        throw new Error("شناسه گروه معتبر نیست.");
    }

    const group = await getGroup(groupId);

    if (group.is_private) {
        throw new Error("این گروه خصوصی است و عضویت نیاز به اجازه مدیر دارد.");
    }

    const { data: existing, error: checkError } = await supabase
        .from("group_members")
        .select("id")
        .eq("group_id", groupId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (checkError) throw checkError;

    if (existing) {
        return {
            joined: true,
            message: "شما عضو این گروه هستید."
        };
    }

    const { data, error } = await supabase
        .from("group_members")
        .insert({
            group_id: groupId,
            user_id: user.id,
            role: "member"
        })
        .select()
        .single();

    if (error) {
        console.error("Join group error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("groupmembershipchanged", {
            detail: {
                groupId,
                joined: true
            }
        })
    );

    return {
        joined: true,
        data
    };
}

/* خروج از گروه */
export async function leaveGroup(groupId) {
    const user = await getCurrentUser();

    const group = await getGroup(groupId);

    if (group.owner_id === user.id) {
        throw new Error("مدیر اصلی گروه ابتدا باید مدیریت را واگذار کند.");
    }

    const { error } = await supabase
        .from("group_members")
        .delete()
        .eq("group_id", groupId)
        .eq("user_id", user.id);

    if (error) {
        console.error("Leave group error:", error);
        throw error;
    }

    document.dispatchEvent(
        new CustomEvent("groupmembershipchanged", {
            detail: {
                groupId,
                joined: false
            }
        })
    );

    return true;
}

/* بررسی عضویت */
export async function isGroupMember(groupId) {
    const user = await getCurrentUser();

    const { data, error } = await supabase
        .from("group_members")
        .select("id")
        .eq("group_id", groupId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (error) throw error;

    return Boolean(data);
}

/* دریافت اعضای گروه */
export async function loadGroupMembers(groupId, limit = 100) {
    const { data, error } = await supabase
        .from("group_members")
        .select(`
            id,
            user_id,
            role,
            created_at,
            profiles (
                id,
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .eq("group_id", groupId)
        .limit(limit);

    if (error) {
        console.error("Load group members error:", error);
        throw error;
    }

    return data || [];
}

/* تعداد اعضای گروه */
export async function getGroupMemberCount(groupId) {
    const { count, error } = await supabase
        .from("group_members")
        .select("id", {
            count: "exact",
            head: true
        })
        .eq("group_id", groupId);

    if (error) throw error;

    return count || 0;
}

/* انتشار پست در گروه */
export async function createGroupPost(groupId, content) {
    const user = await getCurrentUser();

    const text = String(content || "").trim();

    if (!text) {
        throw new Error("متن پست را وارد کنید.");
    }

    if (text.length > 5000) {
        throw new Error("متن پست بیش از حد طولانی است.");
    }

    const member = await isGroupMember(groupId);

    if (!member) {
        throw new Error("برای انتشار پست باید عضو گروه باشید.");
    }

    const { data, error } = await supabase
        .from("group_posts")
        .insert({
            group_id: groupId,
            user_id: user.id,
            content: text
        })
        .select()
        .single();

    if (error) {
        console.error("Group post error:", error);
        throw error;
    }

    return data;
}

/* دریافت پست‌های گروه */
export async function loadGroupPosts(groupId, limit = 30) {
    const { data, error } = await supabase
        .from("group_posts")
        .select(`
            id,
            group_id,
            user_id,
            content,
            created_at,
            profiles (
                username,
                full_name,
                avatar_url,
                is_verified
            )
        `)
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) {
        console.error("Load group posts error:", error);
        throw error;
    }

    return data || [];
}

/* ساخت کارت گروه */
function createGroupCard(group, memberCount) {
    const card = document.createElement("article");
    card.className = "group-card";

    const avatar = document.createElement("img");
    avatar.className = "group-avatar";
    avatar.src = group.avatar_url || "";
    avatar.alt = group.name || "گروه";

    const name = document.createElement("h3");
    name.textContent = group.name || "گروه بدون نام";

    const description = document.createElement("p");
    description.textContent =
        group.description || "بدون توضیحات";

    const count = document.createElement("span");
    count.className = "group-member-count";
    count.textContent =
        new Intl.NumberFormat("fa-IR").format(memberCount) +
        " عضو";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "group-open-button";
    button.textContent = "مشاهده گروه";

    button.addEventListener("click", () => {
        document.dispatchEvent(
            new CustomEvent("groupopen", {
                detail: { groupId: group.id }
            })
        );
    });

    card.append(avatar, name, description, count, button);

    return card;
}

/* نمایش فهرست گروه‌ها */
export async function renderGroups(container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش گروه‌ها پیدا نشد.");
    }

    target.textContent = "در حال دریافت گروه‌ها...";

    const groups = await loadGroups();

    target.replaceChildren();

    if (!groups.length) {
        const empty = document.createElement("div");
        empty.className = "groups-empty";
        empty.textContent = "هنوز گروهی ایجاد نشده است.";
        target.appendChild(empty);
        return [];
    }

    for (const group of groups) {
        try {
            const count = await getGroupMemberCount(group.id);

            target.appendChild(
                createGroupCard(group, count)
            );
        } catch (error) {
            console.error(error);
        }
    }

    return groups;
}

/* ساخت فرم ایجاد گروه */
export function openCreateGroupModal() {
    const old = document.getElementById("createGroupModal");
    if (old) old.remove();

    const modal = document.createElement("div");
    modal.id = "createGroupModal";
    modal.className = "modal-overlay";

    const panel = document.createElement("div");
    panel.className = "modal-panel";

    const title = document.createElement("h3");
    title.textContent = "ایجاد گروه جدید";

    const form = document.createElement("form");
    form.className = "group-create-form";

    const name = document.createElement("input");
    name.name = "name";
    name.placeholder = "نام گروه";
    name.required = true;
    name.maxLength = 60;

    const description = document.createElement("textarea");
    description.name = "description";
    description.placeholder = "توضیحات گروه";
    description.maxLength = 500;

    const avatar = document.createElement("input");
    avatar.name = "avatar_url";
    avatar.type = "url";
    avatar.placeholder = "لینک تصویر گروه";

    const privateLabel = document.createElement("label");

    const privateCheckbox = document.createElement("input");
    privateCheckbox.type = "checkbox";
    privateCheckbox.name = "is_private";

    privateLabel.append(
        privateCheckbox,
        document.createTextNode(" گروه خصوصی باشد")
    );

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "ایجاد گروه";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "انصراف";
    cancel.addEventListener("click", () => modal.remove());

    form.append(
        name,
        description,
        avatar,
        privateLabel,
        submit,
        cancel
    );

    form.addEventListener("submit", async event => {
        event.preventDefault();

        submit.disabled = true;
        submit.textContent = "در حال ایجاد...";

        try {
            const group = await createGroup({
                name: name.value,
                description: description.value,
                avatar_url: avatar.value,
                is_private: privateCheckbox.checked
            });

            modal.remove();

            document.dispatchEvent(
                new CustomEvent("groupcreated", {
                    detail: { group }
                })
            );
        } catch (error) {
            alert(error.message);
        } finally {
            submit.disabled = false;
            submit.textContent = "ایجاد گروه";
        }
    });

    panel.append(title, form);
    modal.appendChild(panel);

    modal.addEventListener("click", event => {
        if (event.target === modal) modal.remove();
    });

    document.body.appendChild(modal);

    return modal;
}

/* راه‌اندازی سیستم گروه‌ها */
export function initGroups(selector = "#groupsList") {
    const container = document.querySelector(selector);

    if (container) {
        renderGroups(container).catch(error => {
            console.error("Groups initialization error:", error);
            container.textContent = "دریافت گروه‌ها ناموفق بود.";
        });
    }

    document.addEventListener("click", event => {
        const button = event.target.closest(
            "[data-create-group]"
        );

        if (button) {
            openCreateGroupModal();
        }
    });
}
