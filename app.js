
(() => {
  // Supabase 公开客户端配置，不要在这里放 service_role key。
  const SUPABASE_URL = "https://anewjpgoahbsgogyfohk.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_VNbnGBv8mO4eVLewb3aUkg_qHCDPsDI";
  let currentAdmin = null;

  // 图片分享认证 Edge Function
  const AUTH_API = SUPABASE_URL + "/functions/v1/gallery-auth";

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const galleryId = params.get("g");
  const shareView = $("shareView"), homeView = $("homeView"), adminView = $("adminView");

  let imageObjectUrls = [];

  function show(el) { el.classList.remove("hidden"); }
  function hide(el) { el.classList.add("hidden"); }

  function message(el, text, type = "") {
    el.textContent = text;
    el.className = "notice" + (type ? " " + type : "");
  }

  function shareLink(id) {
    return location.origin + location.pathname + "?g=" + encodeURIComponent(id);
  }

  function safeName(name) {
    return name.replace(/[^\w.\-]+/g, "_").slice(-100) || "image";
  }

  // 调用图片分享认证接口
  async function authRequest(body, token = "") {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;

    const response = await fetch(AUTH_API, {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      let errorMessage = "请求失败：" + response.status;
      try {
        const result = await response.json();
        errorMessage = result.error || result.message || errorMessage;
      } catch {}
      throw new Error(errorMessage);
    }

    return response;
  }

  // 获取或申请访客登录凭证
  async function getVisitorToken() {
    const savedToken = sessionStorage.getItem("gallery_visitor_token");
    const savedExpiry = Number(sessionStorage.getItem("gallery_visitor_expiry") || 0);

    if (savedToken && Date.now() < savedExpiry) {
      return savedToken;
    }

    sessionStorage.removeItem("gallery_visitor_token");
    sessionStorage.removeItem("gallery_visitor_expiry");

    const password = prompt("请输入图片分享访问密码：");
    if (password === null) {
      throw new Error("你取消了密码输入。");
    }

    if (!password) {
      throw new Error("密码不能为空。");
    }

    const response = await authRequest({
      action: "login",
      password
    });

    const result = await response.json();

    if (!result.token) {
      throw new Error(result.error || "登录失败，请检查密码。");
    }

    const expiresIn = Number(result.expiresIn || 28800);

    sessionStorage.setItem("gallery_visitor_token", result.token);
    sessionStorage.setItem(
      "gallery_visitor_expiry",
      String(Date.now() + expiresIn * 1000)
    );

    return result.token;
  }

  if (galleryId) {
    hide(homeView);
    hide(adminView);
    show(shareView);
    loadGallery(galleryId);
  } else if (location.hash === "#admin") {
    hide(homeView);
    hide(shareView);
    show(adminView);
    initAdmin();
  }

  $("adminNav").addEventListener("click", () => {
    hide(homeView);
    hide(shareView);
    show(adminView);
    initAdmin();
  });

  // 释放浏览器本地图片对象地址
  function clearImageObjectUrls() {
    for (const url of imageObjectUrls) {
      URL.revokeObjectURL(url);
    }
    imageObjectUrls = [];
  }

  // 通过 Edge Function 下载图片数据，不生成 Signed URL
  async function downloadImage(shareId, fileName, token) {
    const response = await authRequest({
      action: "image",
      shareId,
      fileName
    }, token);

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    imageObjectUrls.push(objectUrl);

    return objectUrl;
  }

  async function loadGallery(id) {
    const err = $("shareError");

    try {
      message(err, "请先验证访问密码…");

      const token = await getVisitorToken();

      message(err, "正在读取图集…");

      const response = await authRequest({
        action: "gallery",
        shareId: id
      }, token);

      const result = await response.json();

      if (!result.gallery || !Array.isArray(result.images)) {
        throw new Error(result.error || "服务器返回的图集数据格式不正确。");
      }

      const gallery = result.gallery;
      const rows = result.images;

      $("galleryTitle").textContent = gallery.title || "图片分享";
      $("galleryMeta").textContent = new Date(gallery.created_at).toLocaleString();

      const grid = $("shareImages");
      grid.innerHTML = "";

      clearImageObjectUrls();

      if (!rows.length) {
        message(err, "这个图集暂时没有图片。");
        return;
      }

      message(err, "正在加载图片…");

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];

        const card = document.createElement("article");
        card.className = "image-card";

        const img = document.createElement("img");
        img.alt = "分享图片";
        img.loading = "lazy";

        const cap = document.createElement("div");
        cap.className = "caption";
        cap.textContent = row.file_name.split("/").pop();

        card.append(img, cap);
        grid.append(card);

        try {
          img.src = await downloadImage(id, row.file_name, token);

          img.addEventListener("click", () => {
            $("largeImage").src = img.src;
            $("imageDialog").showModal();
          });
        } catch (e) {
          img.alt = "图片加载失败";
          cap.textContent += "（加载失败）";
          console.error("图片加载失败：", e);
        }
      }

      message(err, "");

      $("copyShare").onclick = () => copyText(location.href, $("copyShare"));

    } catch (e) {
      message(err, "无法读取图集：" + (e.message || "请检查分享链接或访问密码"), "error");
    }
  }

  $("closeDialog").addEventListener("click", () => {
    $("imageDialog").close();
  });

  $("imageDialog").addEventListener("click", e => {
    if (e.target === $("imageDialog")) $("imageDialog").close();
  });

  async function copyText(text, button) {
    try {
      await navigator.clipboard.writeText(text);
      const old = button.textContent;
      button.textContent = "已复制";
      setTimeout(() => button.textContent = old, 1500);
    } catch {
      prompt("请复制下面的链接：", text);
    }
  }

  // 以下为原有管理员功能，保持不变
  // 根据当前 Supabase Auth 用户读取管理员角色和专属 Bucket。
async function loadAdminProfile(user) {
  if (!user) return { data: null, error: new Error("未登录") };

  const { data, error } = await sb
    .from("gallery_admins")
    .select("role,bucket_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return { data: null, error };

  if (!data || !["owner", "admin"].includes(data.role) || !data.bucket_id) {
    return { data: null, error: new Error("此账号没有管理员权限。") };
  }

  currentAdmin = {
    userId: user.id,
    role: data.role,
    bucketId: data.bucket_id
  };

  return { data: currentAdmin, error: null };
}

async function initAdmin() {
  const { data: { session } } = await sb.auth.getSession();

  if (session) {
    const { error } = await loadAdminProfile(session.user);

    if (!error) {
      loggedIn();
      return;
    }
  }

  currentAdmin = null;
  show($("loginPanel"));
  hide($("uploadPanel"));
  hide($("logoutBtn"));
}

  // 读取管理员列表

async function loadAdminList() {
  const box = $("adminManagementList");
  box.textContent = "正在读取管理员列表…";

  const { data, error } = await sb.functions.invoke(
    "admin-management",
    {
      body: { action: "list_admins" }
    }
  );

  if (error || data?.error) {
    box.textContent = "读取失败：" + (data?.error || error.message);
    return;
  }

  box.replaceChildren();

  if (!data.admins || data.admins.length === 0) {
    box.textContent = "暂无管理员";
    return;
  }

  data.admins.forEach(admin => {
    const item = document.createElement("div");
    item.className = "admin-item";

    const info = document.createElement("p");
    info.textContent =
      `${admin.email || "未知账号"} | ${admin.role === "owner" ? "主管理员" : "普通管理员"} | Bucket: ${admin.bucket_id}`;

    item.appendChild(info);

    
    // 只有普通管理员显示重置密码按钮
    if (admin.role === "admin") {
      const resetButton = document.createElement("button");

      resetButton.type = "button";
      resetButton.className = "button";
      resetButton.textContent = "重置密码";

      resetButton.addEventListener("click", async () => {
        const account = admin.email || admin.user_id;

        if (!confirm(`确定要重置 ${account} 的登录密码吗？`)) {
          return;
        }

        const newPassword = prompt(
          `请输入 ${account} 的新密码（至少 10 位）：`
        );

        if (newPassword === null) return;

        if (newPassword.length < 10) {
          alert("新密码至少需要 10 位！");
          return;
        }

        const confirmPassword = prompt("请再次输入新密码确认：");

        if (confirmPassword === null) return;

        if (newPassword !== confirmPassword) {
          alert("两次输入的密码不一致！");
          return;
        }

        resetButton.disabled = true;
        resetButton.textContent = "正在重置…";

        const { data: resetData, error: resetError } =
          await sb.functions.invoke("admin-management", {
            body: {
              action: "reset_admin_password",
              user_id: admin.user_id,
              new_password: newPassword
            }
          });

        if (resetError || resetData?.error) {
          alert("重置失败：" + (resetData?.error || resetError.message));
          resetButton.disabled = false;
          resetButton.textContent = "重置密码";
          return;
        }

        alert("管理员密码重置成功！");
        resetButton.disabled = false;
        resetButton.textContent = "重置密码";
      });

      item.appendChild(resetButton);
    }


    // 只有普通管理员显示删除按钮
    if (admin.role === "admin") {
      const deleteButton = document.createElement("button");

      deleteButton.type = "button";
      deleteButton.className = "button";
      deleteButton.textContent = "删除管理员";

      deleteButton.addEventListener("click", async () => {
        const account = admin.email || admin.user_id;

        // 第一次确认
        const firstConfirm = confirm(
          `确定要删除普通管理员吗？\n\n` +
          `账号：${account}\n` +
          `Bucket：${admin.bucket_id}\n\n` +
          `该管理员的全部图集、图片和分享链接都将被永久删除。`
        );

        if (!firstConfirm) return;

        // 第二次确认
        const secondConfirm = confirm(
          `最后确认！\n\n` +
          `即将永久删除：${account}\n\n` +
          `包括登录账号、全部图片、图集及专属 Bucket。\n` +
          `此操作无法恢复，确定继续吗？`
        );

        if (!secondConfirm) return;

        deleteButton.disabled = true;
        deleteButton.textContent = "正在删除…";

        const { data: deleteData, error: deleteError } =
          await sb.functions.invoke(
            "admin-management",
            {
              body: {
                action: "delete_admin",
                user_id: admin.user_id
              }
            }
          );

        if (deleteError || deleteData?.error) {
          alert(
            "删除失败：" +
            (deleteData?.error || deleteError.message)
          );

          deleteButton.disabled = false;
          deleteButton.textContent = "删除管理员";
          return;
        }

        alert("管理员及其全部数据已成功删除！");

        await loadAdminList();
      });

      item.appendChild(deleteButton);
    }

    box.appendChild(item);
  });
}

  // 创建普通管理员
$("createAdminForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentAdmin || currentAdmin.role !== "owner") {
    return;
  }

  const email = $("newAdminEmail").value.trim();
  const password = $("newAdminPassword").value;
  const bucket_id = $("newAdminBucket").value.trim();

  const messageBox = $("adminManagementMessage");
  const submitButton = $("createAdminForm").querySelector("button[type='submit']");

  submitButton.disabled = true;
  messageBox.textContent = "正在创建管理员…";

  const { data, error } = await sb.functions.invoke(
    "admin-management",
    {
      body: {
        action: "create_admin",
        email,
        password,
        bucket_id
      }
    }
  );

  submitButton.disabled = false;

  if (error || data?.error) {
    messageBox.textContent =
      "创建失败：" + (data?.error || error.message);
    return;
  }

  messageBox.textContent = "管理员创建成功！";
  $("createAdminForm").reset();

  await loadAdminList();
});

  function loggedIn() {
  hide($("loginPanel"));
  show($("uploadPanel"));
  show($("logoutBtn"));

  // 只有主管理员可以看到管理员管理面板
  if (currentAdmin && currentAdmin.role === "owner") {
    show($("adminManagementPanel"));
    loadAdminList();
  } else {
    hide($("adminManagementPanel"));
  }

  loadGalleries();
}

  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    message($("loginMessage"), "正在登录…");

    const { data, error } = await sb.auth.signInWithPassword({
      email: $("email").value,
      password: $("password").value
    });

    if (error) {
      message($("loginMessage"), error.message, "error");
      return;
    }

    const { error: profileError } = await loadAdminProfile(data.user);

    if (profileError) {
      currentAdmin = null;
      await sb.auth.signOut();
      message($("loginMessage"), profileError.message || "此账号没有管理员权限。", "error");
      return;
    }

    message($("loginMessage"), "登录成功", "success");
    loggedIn();
  });

  $("logoutBtn").addEventListener("click", async () => {
    await sb.auth.signOut();
    currentAdmin = null;
    hide($("uploadPanel"));
    hide($("adminManagementPanel"));
    hide($("logoutBtn"));
    show($("loginPanel"));
  });

  $("uploadForm").addEventListener("submit", async e => {
    e.preventDefault();

    const { data: { user } } = await sb.auth.getUser();

    if (!user || !currentAdmin || user.id !== currentAdmin.userId) {
      message($("uploadMessage"), "管理员登录状态已失效，请重新登录。", "error");
      return;
    }

    const files = Array.from($("imageFiles").files || []);

    if (!files.length) {
      message($("uploadMessage"), "请先选择图片。", "error");
      return;
    }

    if (files.some(f => !f.type.startsWith("image/"))) {
      message($("uploadMessage"), "只能上传图片文件。", "error");
      return;
    }

    if (files.some(f => f.size > 20 * 1024 * 1024)) {
      message($("uploadMessage"), "单张图片不能超过 20 MB。", "error");
      return;
    }

    $("uploadBtn").disabled = true;
    message($("uploadMessage"), "正在创建图集并上传图片，请不要关闭页面…");

    let gallery = null;
    const uploaded = [];

    try {
      const title = $("galleryName").value.trim() || "我的图片分享";

      const { data: g, error: ge } = await sb
        .from("galleries")
        .insert({
          title,
          owner_id: currentAdmin.userId,
          bucket_id: currentAdmin.bucketId
        })
        .select("id,share_id,title,created_at,owner_id,bucket_id")
        .single();

      if (ge) throw ge;
      gallery = g;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const path = `${gallery.id}/${Date.now()}_${i}_${safeName(file.name)}`;

        const { error: ue } = await sb.storage
          .from(currentAdmin.bucketId)
          .upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type
          });

        if (ue) throw ue;
        uploaded.push(path);

        const { error: re } = await sb
          .from("gallery_images")
          .insert({ gallery_id: gallery.id, file_name: path });

        if (re) throw re;

        message($("uploadMessage"), `上传中：${i + 1}/${files.length}`);
      }

      const url = shareLink(gallery.share_id);

      $("shareUrl").value = url;
      $("openNewShare").href = url;
      show($("newShare"));

      message($("uploadMessage"), `成功上传 ${files.length} 张图片！`, "success");

      $("uploadForm").reset();
      $("galleryName").value = "我的图片分享";
      await loadGalleries();

    } catch (e) {
      if (uploaded.length) {
        await sb.storage.from(currentAdmin.bucketId).remove(uploaded);
      }

      if (gallery) {
        await sb.from("galleries").delete().eq("id", gallery.id);
      }

      message($("uploadMessage"), "上传失败：" + (e.message || "未知错误"), "error");

    } finally {
      $("uploadBtn").disabled = false;
    }
  });

  $("copyNewShare").addEventListener("click", () => {
    copyText($("shareUrl").value, $("copyNewShare"));
  });

  async function loadGalleries() {
    const box = $("galleryList");
    box.textContent = "正在读取…";

    const { data, error } = await sb
      .from("galleries")
      .select("id,share_id,title,created_at,owner_id,bucket_id")
      .order("created_at", { ascending: false });

    if (error) {
      box.textContent = "读取失败：" + error.message;
      return;
    }

    box.innerHTML = "";

    if (!data.length) {
      box.textContent = "还没有图集。上传第一组图片试试吧。";
      return;
    }

    for (const g of data) {
      const row = document.createElement("div");
      row.className = "gallery-row";

      const info = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = g.title;

      const meta = document.createElement("small");
      meta.textContent = new Date(g.created_at).toLocaleString();

      info.append(name, meta);

      const actions = document.createElement("div");
      actions.className = "gallery-actions";

      const link = shareLink(g.share_id);

      const copy = document.createElement("button");
      copy.className = "secondary";
      copy.textContent = "复制链接";
      copy.onclick = () => copyText(link, copy);

      const open = document.createElement("button");
      open.className = "secondary";
      open.textContent = "查看";
      open.onclick = () => window.open(link, "_blank", "noopener");

      const del = document.createElement("button");
      del.className = "danger";
      del.textContent = "删除";
      del.onclick = () => deleteGallery(g);

      actions.append(copy, open, del);
      row.append(info, actions);
      box.append(row);
    }
  }

  async function deleteGallery(g) {
    if (!confirm(`确定删除图集“${g.title}”及其中所有图片吗？此操作不可恢复。`)) return;

    const { data: rows, error: re } = await sb
      .from("gallery_images")
      .select("file_name")
      .eq("gallery_id", g.id);

    if (re) {
      alert("读取图片列表失败：" + re.message);
      return;
    }

    if (rows.length) {
      const { error: se } = await sb.storage
        .from(g.bucket_id)
        .remove(rows.map(x => x.file_name));

      if (se) {
        alert("删除图片文件失败：" + se.message);
        return;
      }
    }

    const { error } = await sb.from("galleries").delete().eq("id", g.id);

    if (error) alert("删除图集失败：" + error.message);
    else loadGalleries();
  }

})();
