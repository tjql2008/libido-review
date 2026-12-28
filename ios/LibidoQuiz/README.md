# 利比多题目斩 iOS 版

这是一个很薄的 iPhone 外壳：SwiftUI 起一个全屏 `WKWebView`，把 4.0 的单文件版
（`Resources/www/index.html`）原样装进去。题目、复习规则、界面都跟网页版同一份，
不联网也能刷，进度存在手机本机的 `libidoapp://app` 里。

和安卓版对齐的地方：

- 自定义 `libidoapp://` 协议从包内读页面，跟原来的 `file://` 比，本地存储的
  来源是固定的，换版本、升级之后进度还在。
- 页面导出 JSON / 错题本 / 打卡图时，`HTMLAnchorElement.click` 被一层桥接脚本接住，
  转成 base64 发给原生，存到 `文件 App → 我的 iPhone → 利比多题目斩 → Exports`，
  同时弹出系统分享面板，可以直接“存储到文件”、隔空投送或发出去。
- 导入还是用页面里的 `<input type="file">`，会唤起系统文件选择器，选之前导出的 JSON 就行。
- 状态栏和底部安全区交给页面里的 `env(safe-area-inset-*)`，刘海、灵动岛、底部横条都不会压住内容。
- 浅色/深色跟随系统，启动底色与页面一致（浅色 `#EDF1F7`，深色 `#03060C`）。

## 怎么打出 IPA

本机（Windows）装不了 Xcode，所以用 GitHub Actions 的 macOS 机器打：

1. 推送仓库后，Actions 里会出现 **iOS build** 工作流；也可以手动点 **Run workflow**。
2. 工作流会装 XcodeGen → 生成 `LibidoQuiz.xcodeproj` → `xcodebuild` 出未签名的 `.app` →
   压成 `利比多题目斩-4.0.0-未签名.ipa` → 上传到 Release `ios-4.0.0`（预发布）。

## 怎么装到 iPhone

未签名的 IPA 不能直接点安装，二选一：

- **用 AltStore / Sideloadly 自签**（需要一台电脑 + 自己的 Apple ID）：
  下载 Release 里的 `.ipa`，用 Sideloadly 填 Apple ID 签名安装；AltStore 则是把它放进
  AltStore 的 My Apps。免费 Apple ID 签出来的有效期 7 天，到期重新签一次即可。
- **用 Mac 上的 Xcode 直接跑**：把 `ios/LibidoQuiz` 拷到 Mac，装好 XcodeGen 后运行
  `xcodegen generate`，打开生成的 `LibidoQuiz.xcodeproj`，在 Signing & Capabilities 里
  选自己的 Team（把 Bundle Identifier 改成唯一的，比如 `cn.libido.review.你的名字`），
  连上 iPhone 选设备运行。第一次要在 iPhone 设置 → 通用 → VPN与设备管理 里信任开发者。

## 本地重新同步

网页那部分改了之后，在项目根目录跑：

```powershell
python tools/build_single.py
python tools/build_ios.py
```

`build_ios.py` 会把新的单文件版复制到 `Resources/www/index.html`，并重新画 1024 的
应用图标（和 `icons/icon.svg` 同一套蓝黑渐变 + 白勾）。
