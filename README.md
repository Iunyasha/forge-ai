# Forge AI

[在线试玩](https://www.modelscope.cn/studios/Inuyasha08/forge-ai?mode=full) · [生成接口](app/api/generate/route.ts) · [预览与启动检查](forge/preview.tsx) · [本地存储](forge/store.ts)

用中文创建和修改小型 React 应用。单页工作台支持实时交互、代码编辑、手机预览、版本恢复和下载独立 HTML，无需注册。

## 快速体验

**真实生成**　选择 GLM-4.7-Flash，在首页输入「做一个极简饮水记录器，目标 2000 ml，每次点“喝一杯”加 250 ml，刷新保留进度。用原生按钮和 CSS，不用图标」，点击生成应用。运行后增加一杯，再刷新页面，检查能否恢复到 250 ml。在线版遇到智谱提示模型繁忙时，最多自动重试两次。免费模型高峰时可能持续限流。此时可以先体验本地模板，稍后再试。

**本地体验**　点击精选模板中的记账本，新增一笔 26 元支出。输入「换成紫色主题」，再从历史恢复到 V1，确认收支记录仍在。点开代码页可手动编辑并生成新版本。首页空输入框按 Tab 或点击示例可以填入需求，Enter 生成，Shift + Enter 换行。

## 数据在哪里

浏览器的 IndexedDB 按站点和浏览器配置隔离数据。每个项目有独立的随机 ID，代码版本和业务记录分别保存。不同访客即使打开相同模板，初始演示内容可能相同，后续操作不会同步给其他浏览器。首页链接可分享，项目地址中的片段只定位当前浏览器中的项目。

- 共用同一设备上的同一个浏览器配置时，可见相同的历史和记录。使用不同浏览器配置可以分开保存。
- 应用通过 `useStoredState` 保存数据。恢复历史版本只替换代码，保留当前记录。手动修改存储键或数据结构可能影响兼容性。
- 下载 HTML 包含当前代码与数据。分享或执行导出文件之前，请确认内容和来源。
- 不要在需求中填写任何密钥。请通过服务端环境变量配置模型。公开部署前应按实际访问量设置调用额度。

## 线上部署

在线版部署在[魔搭创空间](https://modelscope.cn/studios/Inuyasha08/forge-ai)。[FastAPI 与 Gradio 入口](app.py) 提供 React 工作台、静态资源和流式生成接口。它与 Next.js 版共用前端和模型提示词。打开分享链接后请允许浏览器保存站点数据。首次唤醒可能需要等待，模型繁忙时可以直接试用精选模板。

在仓库根目录执行以下命令，生成 `dist/modelscope` 部署目录。

```sh
npm ci
node deploy/build.mjs
python3 app.py --bundle
```

将生成目录内的文件上传到创空间根目录，选择 Gradio 6.29.1、免费 CPU 和默认端口 7860，将 `GLM_API_KEY` 设置为密文变量。在魔搭上还需将明文变量 `PUBLIC_ORIGIN` 设为该空间的独立 HTTPS 源地址（形如 `https://账号名-空间名.ms.show`），以支持反向代理后的来源校验。发布后访问 `/api/generate` 查看配置状态。也支持 [Node.js 或 Docker 部署](deploy/README.md)。

## 本地启动

使用 Node.js 22.13+ 和 npm。执行以下命令，首次安装后按终端显示的地址打开首页。

```sh
npm ci
npm run dev:next
```

- 将 `.env.example` 复制为 `.env.local`，填写 `GLM_API_KEY` 并重启，即可为访客启用 GLM-4.7-Flash。仅在服务端配置，不能使用 NEXT_PUBLIC 前缀。
- 未配置时，首页默认显示「本地模板」。点击「连接 GLM-4.7-Flash」可以临时输入本人密钥，值在当前页内存中，随生成请求发往本站服务端并转发至智谱。项目、导出和历史记录均不保存密钥。
- 可在 [智谱开放平台](https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys) 管理密钥。模型可用性与限流以服务商实际响应为准。
- Vercel 使用 Next.js，构建命令 `npm run vercel-build`。Sites 采用兼容 App Router 的 vinext 与 Worker，执行 `npm run build` 后可用 `npm start` 预览。在线环境需单独配置服务端密钥。仓库不携带线上站点的项目标识或生产密钥。
- 执行 `npm test` 和 `npm run check` 运行编译测试、接口边界测试、模拟分片测试及类型检查。模拟响应只在测试进程中使用。

## 设计与取舍

- `app/api/generate` 固定智谱官方接口及 glm-4.7-flash，限制输入、输出与请求频率。通过 SSE 返回生成进度。生成时发送本轮需求和当前代码，修复时还会发送错误摘要。不会把项目数据表作为上下文上传。
- `forge/glm.ts` 处理流式响应。工作台把候选 JSX 交给 Sucrase 编译并在独立试运行框架中检查是否挂载。失败时带上错误自动再试一次，成功后才保存新版本，后续交互错误可手动触发修复。启动检查无法证明业务逻辑正确。
- `forge/runtime.jsx` 与 React 一起打包，限定为单文件组件、内置图标和 CSS。浏览器沙箱不授予同源权限，CSP 限制网络和原生表单跳转。预览通信检查窗口及随机会话标识。沙箱不能代替进程级资源隔离，避免运行来源不明的代码，下载的 HTML 应按可执行文件处理。
- `forge/store.ts` 通过 IndexedDB 分开保存项目版本与应用记录，按项目 ID 隔离。生成代码使用 useStoredState 持久化。换设备、换域名、清除站点数据或结束无痕会话后无法从云端恢复。改变字段结构的版本可能需要数据迁移。
- `forge/templates.ts` 的本地模式通过规则选择五种模板，支持改名、配色和调整专注时长。它不调用模型，未支持的需求会明确提示。业务记录中的初始样例可以直接删除。
- 下一步优先加入真实模型回归样本、跨实例频率配额、数据迁移与更强的沙箱资源隔离，再考虑自选云端同步和多文件项目。

摄影示例使用 Unsplash 的 [山谷](https://images.unsplash.com/photo-1469474968028-56623f02e42e)、[湖边](https://images.unsplash.com/photo-1470770841072-f978cf4d019e)、[雪峰](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b) 图片。
