# Module for Surge

脚本基于 Surge 测试，其他客户端的兼容性不做保证。

## 模块目录

### 🎥 YouTube Enhance

- **功能**：去广告、画中画、后台播放、翻译
- **适用**：YouTube & YouTube Music
- **安装**：[链接](YouTube.Enhance.sgmodule?raw=true)
- **备选**：[YouTube Lite](YouTube.Lite.sgmodule?raw=true) （内存友好）

---

### 🎵 Spotify Enhance

- **功能**：去广告、部分 Premium 功能；隐藏发现流、会员信息、AI DJ
- **适用**：Spotify（启用后请重新登录；音质不支持 Very High）
- **安装**：[Surge / Shadowrocket](Spotify.Enhance.sgmodule?raw=true) / [Stash 覆写](Spotify.Enhance.stoverride?raw=true)

---

### 📺 Bilibili Helper

- **功能**：去弹幕、去广告、阻止 P2P
- **适用**：Bilibili
- **安装**：[链接](Bilibili.Helper.sgmodule?raw=true)

---

### 🌎 Reddit 自动翻译

- **功能**：开启 Reddit App 官方简体中文翻译，移除信息流和评论页推广内容
- **适用**：Shadowrocket / Stash
- **安装**：[Surge / Shadowrocket](Reddit.Translation.sgmodule?raw=true) / [Stash 覆写](Reddit.Translation.stoverride?raw=true)

---

### 🧹 贴吧去广告

- **功能**：移除贴吧信息流和帖子详情中的外部广告卡片，拦截广告 SDK 和推广跟踪
- **适用**：Stash（启用后重新打开贴吧）
- **安装**：[Stash 覆写](Tieba.NoAds.stoverride?raw=true)

---

### 📶 抖音网络稳定

- **功能**：让抖音图片和视频 CDN 的 UDP 443 回落到 TCP，减少图片偶发加载失败
- **适用**：Stash
- **安装**：[Stash 覆写](Douyin.Network.stoverride?raw=true)

---

### 🌐 Aliyun DoH JSON API

- **功能**：适配阿里 DoH JSON API 鉴权
- **安装**：[链接](Alidns.sgmodule?raw=true)
- **备选**：使用[快捷指令](https://www.icloud.com/shortcuts/d94224c9df9f4e7ebe7ef2124f5e0180)动态更新鉴权 DNS（查看注释了解更多）

---

### 🏃‍♂️ Keep

- **功能**：去广告、简化导航栏
- **注意**：可能需重装 Keep 应用
- **安装**：[链接](KeepAds.sgmodule?raw=true)

---

### 🍅 番茄小说

- **功能**：广告屏蔽、日志与归因拦截、禁用番茄/字节 QUIC、MITM 排除（不影响抖音直播与电商）
- **适用**：番茄小说（启用或更新后需强杀 App 重进）
- **安装**：[Surge / Shadowrocket](FanQieNovel.sgmodule?raw=true) / [Stash 覆写](FanQieNovel.stoverride?raw=true)
