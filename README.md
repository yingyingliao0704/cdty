# 诚达通运官网（静态站发布包）

深圳市诚达通运货运代理有限公司官网，共 11 个页面，纯静态 HTML + CSS + JS，无需服务器和构建工具。

## 一、本地上线前预览（无水印）

双击 `index.html` 就能用浏览器打开，页面之间互相跳转正常，**不会出现任何平台水印**。

## 二、上传到 GitHub Pages（免费、无广告、无水印）

1. 打开你的仓库 `github.com/yingyingliao0704/cdty`（或先新建一个仓库）。
2. 点 **Add file → Upload files**。
3. 把本文件夹里**除 README.md 外的所有内容**（11 个 .html 文件 + `assets` 文件夹 + `.nojekyll`）一起拖进上传框。
   - 注意：拖的是文件夹里**里面**的文件，不要把整个文件夹拖进去，否则会多一层目录。
   - `.nojekyll` 是隐藏文件，如果系统看不到，可以跳过，不影响。
4. 下方填写提交说明，点 **Commit changes**。
5. 进 **Settings → Pages**：
   - Source 选 **Deploy from a branch**
   - Branch 选 **main**，目录选 **/ (root)**
   - 点 **Save**
6. 等 1–2 分钟，页面顶部会出现访问地址，形如
   `https://yingyingliao0704.github.io/cdty/`
7. 手机浏览器打开同一地址即可查看，无任何水印。

## 三、页面清单

| 文件 | 说明 |
| --- | --- |
| index.html | 首页 |
| about.html | 关于我们 |
| services.html | 核心服务 |
| process.html | 货运流程 |
| quote.html | 报价下单（JS 真实计价 + 提交询价单） |
| track.html | 运单查询 |
| contact.html | 联系我们 |
| register.html | 注册（JS 表单校验） |
| login.html | 登录 |
| order.html | 我的订单（客户自助查报价） |
| admin.html | 后台管理（管理员填报价、改状态） |

## 四、后台账号

- 管理端：手机号 `13826569293`，密码以实际设置为准
- 数据层：Supabase 云端数据库（免费档），断网时自动回退浏览器本地演示数据

## 五、说明

- 图片素材全部在 `assets/` 内，无外链，不会失效。
- 微信二维码为 `assets/img/wechat-qr.jpg`，换新码时替换该文件即可。
