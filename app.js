(() => {
  // 这是 Supabase 的公开客户端配置；不要在这里放 secret/service_role key。
  const SUPABASE_URL = "https://anewjpgoahbsgogyfohk.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_VNbnGBv8mO4eVLewb3aUkg_qHCDPsDI";
  const BUCKET = "gallery";
  const ADMIN_UID = "c46cadd2-f15a-4e66-b6bd-4101f15d4594";
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const galleryId = params.get("g");
  const shareView = $("shareView"), homeView = $("homeView"), adminView = $("adminView");

  function show(el) { el.classList.remove("hidden"); }
  function hide(el) { el.classList.add("hidden"); }
  function message(el, text, type="") { el.textContent = text; el.className = "notice" + (type ? " " + type : ""); }
  function shareLink(id) { return location.origin + location.pathname + "?g=" + encodeURIComponent(id); }
  function safeName(name) { return name.replace(/[^\w.\-]+/g, "_").slice(-100) || "image"; }

  if (galleryId) {
    hide(homeView); hide(adminView); show(shareView);
    loadGallery(galleryId);
  } else if (location.hash === "#admin") {
    hide(homeView); hide(shareView); show(adminView);
    initAdmin();
  }

  $("adminNav").addEventListener("click", () => {
    hide(homeView); hide(shareView); show(adminView); initAdmin();
  });

  async function loadGallery(id) {
    const err = $("shareError");
    try {
      const {data: gallery, error: ge} = await sb.from("galleries").select("id,share_id,title,created_at").eq("share_id", id).single();
      if (ge) throw ge;
      $("galleryTitle").textContent = gallery.title || "图片分享";
      $("galleryMeta").textContent = new Date(gallery.created_at).toLocaleString();
      const {data: rows, error: ie} = await sb.from("gallery_images").select("file_name,created_at").eq("gallery_id", gallery.id).order("created_at");
      if (ie) throw ie;
      const grid = $("shareImages"); grid.innerHTML = "";
      if (!rows.length) { message(err, "这个图集暂时没有图片。"); return; }
      rows.forEach(row => {
        const {data} = sb.storage.from(BUCKET).getPublicUrl(row.file_name);
        const card = document.createElement("article"); card.className = "image-card";
        const img = document.createElement("img"); img.src = data.publicUrl; img.alt = "分享图片"; img.loading = "lazy";
        img.addEventListener("click", () => { $("largeImage").src = img.src; $("imageDialog").showModal(); });
        const cap = document.createElement("div"); cap.className = "caption"; cap.textContent = row.file_name.split("/").pop();
        card.append(img, cap); grid.append(card);
      });
      $("copyShare").onclick = () => copyText(location.href, $("copyShare"));
    } catch(e) { message(err, "无法读取图集：" + (e.message || "请检查分享链接或数据库权限"), "error"); }
  }

  $("closeDialog").addEventListener("click", () => $("imageDialog").close());
  $("imageDialog").addEventListener("click", e => { if (e.target === $("imageDialog")) $("imageDialog").close(); });
  async function copyText(text, button) {
    try { await navigator.clipboard.writeText(text); const old=button.textContent; button.textContent="已复制"; setTimeout(()=>button.textContent=old,1500); }
    catch { prompt("请复制下面的链接：", text); }
  }

  async function initAdmin() {
    const {data:{session}} = await sb.auth.getSession();
    if (session && session.user.id === ADMIN_UID) loggedIn();
    else { show($("loginPanel")); hide($("uploadPanel")); hide($("logoutBtn")); }
  }
  function loggedIn() {
    hide($("loginPanel")); show($("uploadPanel")); show($("logoutBtn")); loadGalleries();
  }
  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault(); message($("loginMessage"), "正在登录…");
    const {data, error} = await sb.auth.signInWithPassword({email:$("email").value,password:$("password").value});
    if (error) { message($("loginMessage"), error.message, "error"); return; }
    if (data.user.id !== ADMIN_UID) {
      await sb.auth.signOut(); message($("loginMessage"), "此账号没有管理员权限。", "error"); return;
    }
    message($("loginMessage"), "登录成功", "success"); loggedIn();
  });
  $("logoutBtn").addEventListener("click", async () => { await sb.auth.signOut(); hide($("uploadPanel")); hide($("logoutBtn")); show($("loginPanel")); });

  $("uploadForm").addEventListener("submit", async e => {
    e.preventDefault();
    const {data:{user}} = await sb.auth.getUser();
    if (!user || user.id !== ADMIN_UID) { message($("uploadMessage"), "管理员登录状态已失效，请重新登录。", "error"); return; }
    const files = Array.from($("imageFiles").files || []);
    if (!files.length) { message($("uploadMessage"), "请先选择图片。", "error"); return; }
    if (files.some(f => !f.type.startsWith("image/"))) { message($("uploadMessage"), "只能上传图片文件。", "error"); return; }
    if (files.some(f => f.size > 20*1024*1024)) { message($("uploadMessage"), "单张图片不能超过 20 MB。", "error"); return; }
    $("uploadBtn").disabled = true; message($("uploadMessage"), "正在创建图集并上传图片，请不要关闭页面…");
    let gallery = null; const uploaded = [];
    try {
      const title = $("galleryName").value.trim() || "我的图片分享";
      const {data:g, error:ge} = await sb.from("galleries").insert({title}).select("id,share_id,title,created_at").single();
      if (ge) throw ge; gallery = g;
      for (let i=0;i<files.length;i++) {
        const file=files[i], path=`${gallery.id}/${Date.now()}_${i}_${safeName(file.name)}`;
        const {error:ue}=await sb.storage.from(BUCKET).upload(path,file,{cacheControl:"3600",upsert:false,contentType:file.type});
        if (ue) throw ue; uploaded.push(path);
        const {error:re}=await sb.from("gallery_images").insert({gallery_id:gallery.id,file_name:path});
        if (re) throw re;
        message($("uploadMessage"), `上传中：${i+1}/${files.length}`);
      }
      const url=shareLink(gallery.share_id);
      $("shareUrl").value=url; $("openNewShare").href=url; show($("newShare"));
      message($("uploadMessage"), `成功上传 ${files.length} 张图片！`, "success");
      $("uploadForm").reset(); $("galleryName").value="我的图片分享"; await loadGalleries();
    } catch(e) {
      // 若中途失败，尽量清理本次已上传的对象和图集。
      if (uploaded.length) await sb.storage.from(BUCKET).remove(uploaded);
      if (gallery) await sb.from("galleries").delete().eq("id",gallery.id);
      message($("uploadMessage"), "上传失败：" + (e.message || "未知错误"), "error");
    } finally { $("uploadBtn").disabled=false; }
  });
  $("copyNewShare").addEventListener("click", () => copyText($("shareUrl").value,$("copyNewShare")));

  async function loadGalleries() {
    const box=$("galleryList"); box.textContent="正在读取…";
    const {data,error}=await sb.from("galleries").select("id,share_id,title,created_at").order("created_at",{ascending:false});
    if (error) { box.textContent="读取失败："+error.message; return; }
    box.innerHTML="";
    if (!data.length) { box.textContent="还没有图集。上传第一组图片试试吧。"; return; }
    for (const g of data) {
      const row=document.createElement("div"); row.className="gallery-row";
      const info=document.createElement("div"); const name=document.createElement("strong"); name.textContent=g.title;
      const meta=document.createElement("small"); meta.textContent=new Date(g.created_at).toLocaleString(); info.append(name,meta);
      const actions=document.createElement("div"); actions.className="gallery-actions";
      const link=shareLink(g.share_id);
      const copy=document.createElement("button"); copy.className="secondary"; copy.textContent="复制链接"; copy.onclick=()=>copyText(link,copy);
      const open=document.createElement("button"); open.className="secondary"; open.textContent="查看"; open.onclick=()=>window.open(link,"_blank","noopener");
      const del=document.createElement("button"); del.className="danger"; del.textContent="删除"; del.onclick=()=>deleteGallery(g);
      actions.append(copy,open,del); row.append(info,actions); box.append(row);
    }
  }
  async function deleteGallery(g) {
    if (!confirm(`确定删除图集“${g.title}”及其中所有图片吗？此操作不可恢复。`)) return;
    const {data:rows,error:re}=await sb.from("gallery_images").select("file_name").eq("gallery_id",g.id);
    if (re) { alert("读取图片列表失败："+re.message); return; }
    if (rows.length) {
      const {error:se}=await sb.storage.from(BUCKET).remove(rows.map(x=>x.file_name));
      if (se) { alert("删除图片文件失败："+se.message); return; }
    }
    const {error}=await sb.from("galleries").delete().eq("id",g.id);
    if (error) alert("删除图集失败："+error.message); else loadGalleries();
  }
})();
