# AI Gallery 图片分享站

## 功能
- 管理员邮箱/密码登录（仅指定 UID 可进入管理功能）
- 多图片批量上传到 Supabase Storage 的 `gallery` bucket
- 每次上传创建独立图集和分享链接
- 访客无需登录即可查看图集、点击图片放大
- 管理员可复制链接、查看和删除图集

## 部署前提
Supabase 项目需要已创建：
- Storage bucket: `gallery`，Public bucket 已开启
- `galleries` 和 `gallery_images` 两张表及对应 RLS 策略
- Storage 上传/删除策略
- 管理员 Auth 用户

## 发布到 GitHub Pages
1. 解压本项目。
2. 在 GitHub 创建一个 **Public** repository，例如 `ai-gallery`。
3. 上传 `index.html`、`style.css`、`app.js` 三个文件到仓库根目录。
4. 打开仓库 Settings -> Pages。
5. 在 Build and deployment 选择 Deploy from a branch。
6. Branch 选 `main`，目录选 `/(root)`，保存。
7. 等待 GitHub Pages 发布，访问 `https://你的GitHub用户名.github.io/ai-gallery/`。
8. 管理入口在网址后加 `#admin`，例如 `https://你的GitHub用户名.github.io/ai-gallery/#admin`。

## 重要安全说明
- `app.js` 中的 Supabase URL 和 Publishable key 是浏览器端公开配置，不是管理员密钥。
- 绝对不要把 Supabase Secret key 或 service_role key 放入网页。
- 当前 SQL 策略通过管理员 UID 限制写入。若更换管理员账号，需要同步修改 SQL 策略和 `ADMIN_UID`。
- 建议在 Supabase Authentication -> URL Configuration 中，把 GitHub Pages 网站地址加入 Site URL / Redirect URLs（如控制台要求）。
- 如果公开网页无法读取图集，请检查 Data API 是否启用、RLS policy 和 anon 的 SELECT grant。
- 此版本不支持视频，仅接受图片；单张图片限制 20 MB。
