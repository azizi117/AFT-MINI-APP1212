import { supabase } from "./config.js";

let initialized = false;

async function getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        throw new Error("ابتدا وارد حساب خود شوید.");
    }

    return data.user;
}

function emit(name, detail = {}) {
    document.dispatchEvent(new CustomEvent(name, { detail }));
}

/* دریافت گروه‌ها */
export async function loadGroups(limit = 50) {
    const { data, error } = await supabase
        .from("groups")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) throw error;

    return data || [];
}

/* دریافت اطلاعات یک گروه */
export async function getGroup(groupId) {
    if (!groupId) throw new Error("شناسه گروه معتبر نیست.");

    const { data, error } = await supabase
        .from("groups")
        .select("*")
        .eq("id", groupId)
        .single();

    if (error) throw error;

    return data;
}

/* ایجاد گروه */
export async function createGroup({
    name,
    description = "",
    avatar_url = "",
    is_private = false
}) {
    const user = await getCurrentUser();

    const groupName = String(name || "").trim();
    const groupDescription = String(description || "").trim();

    if (groupName.length < 3 || groupName.length > 60) {
        throw new Error("نام گروه باید بین ۳ تا ۶۰ حرف باشد.");
    }

    if (groupDescription.length > 500) {
        throw new Error("توضیحات گروه بیش از حد طولانی است.");
    }

    const { data: group, error } = await supabase
        .from("groups")
        .insert({
            name: groupName,
            description: groupDescription,
            avatar_url: String(avatar_url || "").trim(),
            is_private: Boolean(is_private),
            owner_id: user.id
        })
        .select()
        .single();

    if (error) throw error;

    const { error: memberError } = await supabase
        .from("group_members")
        .insert({
            group_id: group.id,
            user_id: user.id,
            role: "admin"
        });

    if (memberError) {
        console.error("Group owner membership error:", memberError);
        throw new Error(
            "گروه ساخته شد اما عضویت مدیر ثبت نشد. وضعیت گروه را بررسی کنید."
        );
    }

    emit("groupcreated", { group });

    return group;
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

/* عضویت در گروه */
export async function joinGroup(groupId) {
    const user = await getCurrentUser();
    const group = await getGroup(groupId);

    if (group.is_private) {
        throw new Error("این گروه خصوصی است.");
    }

    if (await isGroupMember(groupId)) {
        return { joined: true, alreadyMember: true };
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

    if (error) throw error;

    emit("groupmembershipchanged", {
        groupId,
        joined: true
    });

    return { joined: true, data };
}

/* خروج از گروه */
export async function leaveGroup(groupId) {
    const user = await getCurrentUser();
    const group = await getGroup(groupId);

    if (group.owner_id === user.id) {
        throw new Error("مدیر اصلی گروه نمی‌تواند از گروه خارج شود.");
    }

    const { error } = await supabase
        .from("group_members")
        .delete()
        .eq("group_id", groupId)
        .eq("user_id", user.id);

    if (error) throw error;

    emit("groupmembershipchanged", {
        groupId,
        joined: false
    });

    return true;
}

/* دریافت اعضای گروه */
export async function loadGroupMembers(groupId, limit = 100) {
    const { data, error } = await supabase
        .from("group_members")
        .select(`
            id,
            group_id,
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
        .order("created_at", { ascending: true })
        .limit(limit);

    if (error) throw error;

    return data || [];
}

/* تعداد اعضا */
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

/* ساخت کارت گروه */
function createGroupCard(group, memberCount, joined) {
    const card = document.createElement("article");
    card.className = "group-card";

    const avatar = document.createElement("img");
    avatar.className = "group-avatar";
    avatar.src = group.avatar_url || "";
    avatar.alt = group.name || "گروه";

    const title = document.createElement("h3");
    title.textContent = group.name || "گروه بدون نام";

    const description = document.createElement("p");
    description.textContent =
        group.description || "بدون توضیحات";

    const count = document.createElement("span");
    count.className = "group-member-count";
    count.textContent =
        new Intl.NumberFormat("fa-IR").format(memberCount) + " عضو";

    const privacy = document.createElement("span");
    privacy.className = "group-privacy";
    privacy.textContent = group.is_private ? "خصوصی" : "عمومی";

    const action = document.createElement("button");
    action.type = "button";
    action.className = "group-open-button";
    action.textContent = joined ? "مشاهده گروه" : "عضویت در گروه";

    action.addEventListener("click", async () => {
        action.disabled = true;

        try {
            if (!joined) {
                await joinGroup(group.id);
                alert("عضویت شما با موفقیت انجام شد.");
                emit("groupopen", { groupId: group.id });
            } else {
                emit("groupopen", { groupId: group.id });
            }
        } catch (error) {
            alert(error.message);
        } finally {
            action.disabled = false;
        }
    });

    card.append(
        avatar,
        title,
        description,
        count,
        privacy,
        action
    );

    return card;
}

/* نمایش گروه‌ها */
export async function renderGroups(container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش گروه‌ها پیدا نشد.");
    }

    target.textContent = "در حال دریافت گروه‌ها...";

    const user = await getCurrentUser();
    const groups = await loadGroups();

    target.replaceChildren();

    if (!groups.length) {
        const empty = document.createElement("div");
        empty.className = "groups-empty";
        empty.textContent = "هنوز گروهی ایجاد نشده است.";
        target.appendChild(empty);
        return [];
    }

    const results = await Promise.all(
        groups.map(async group => {
            try {
                const [count, joined] = await Promise.all([
                    getGroupMemberCount(group.id),
                    isGroupMember(group.id)
                ]);

                return createGroupCard(group, count, joined);
            } catch (error) {
                console.error("Group card error:", error);
                return null;
            }
        })
    );

    results.filter(Boolean).forEach(card => {
        target.appendChild(card);
    });

    return groups;
}

/* نمایش اعضای یک گروه */
export async function renderGroupMembers(groupId, container) {
    const target = typeof container === "string"
        ? document.querySelector(container)
        : container;

    if (!target) {
        throw new Error("محل نمایش اعضا پیدا نشد.");
    }

    target.textContent = "در حال دریافت اعضا...";

    const members = await loadGroupMembers(groupId);

    target.replaceChildren();

    if (!members.length) {
        target.textContent = "هنوز عضوی ثبت نشده است.";
        return [];
    }

    members.forEach(member => {
        const profile = member.profiles;

        const item = document.createElement("div");
        item.className = "group-member-item";

        const avatar = document.createElement("img");
        avatar.src = profile?.avatar_url || "";
        avatar.alt = "";

        const name = document.createElement("span");
        name.textContent =
            profile?.full_name ||
            profile?.username ||
            "کاربر";

        const role = document.createElement("small");
        role.textContent =
            member.role === "admin" ? "مدیر" : "عضو";

        item.append(avatar, name, role);
        target.appendChild(item);
    });

    return members;
}

/* فرم ساخت گروه */
export function openCreateGroupModal() {
    document.getElementById("createGroupModal")?.remove();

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

    const label = document.createElement("label");
    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.name = "is_private";

    label.append(
        checkbox,
        document.createTextNode(" گروه خصوصی باشد")
    );

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "ایجاد گروه";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "انصراف";
    cancel.addEventListener("click", () => modal.remove());

    form.append(name, description, avatar, label, submit, cancel);

    form.addEventListener("submit", async event => {
        event.preventDefault();

        submit.disabled = true;
        submit.textContent = "در حال ایجاد...";

        try {
            await createGroup({
                name: name.value,
                description: description.value,
                avatar_url: avatar.value,
                is_private: checkbox.checked
            });

            modal.remove();

            const list = document.querySelector("#groupsList");

            if (list) {
                await renderGroups(list);
            }

            alert("گروه با موفقیت ساخته شد.");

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

/* راه‌اندازی */
export function initGroups(selector = "#groupsList") {
    if (initialized) return;

    initialized = true;

    const container = document.querySelector(selector);

    if (container) {
        renderGroups(container).catch(error => {
            console.error("Groups initialization error:", error);
            container.textContent = "دریافت گروه‌ها ناموفق بود.";
        });
    }

    document.addEventListener("click", event => {
        const button = event.target.closest("[data-create-group]");

        if (button) {
            openCreateGroupModal();
        }
    });
}
