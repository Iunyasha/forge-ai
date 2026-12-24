# Forge AI

[在线试玩](https://www.modelscope.cn/studios/Inuyasha08/forge-ai?mode=full) · [生成接口](app/api/generate/route.ts) · [预览与交互检查](forge/preview.tsx) · [本地存储](forge/store.ts)

用中文创建和修改小型 React 应用。单页工作台支持实时交互、代码编辑、手机预览、版本恢复、下载独立 HTML 和 React 工程 ZIP，无需注册。

## 快速体验

**真实生成**　在首页输入框左下角确认当前模型。在线版默认选择 DeepSeek-V4-Flash，也可以手动切换到 GLM-4.7-Flash。输入「做一个极简饮水记录器，目标 2000 ml，每次点“喝一杯”加 250 ml，刷新保留进度。用原生按钮和 CSS，不用图标」，点击生成应用。运行后增加一杯，再刷新页面，检查能否恢复到 250 ml。版本记录显示实际使用的模型。DeepSeek 暂时不可用时可点「切换到 GLM」，检查保留的需求后再次提交。只有在 GLM 模式下，智谱限流或繁忙才会触发同平台的备用模型。

**本地体验**　点击精选模板中的记账本，新增一笔 26 元支出。输入「换成紫色主题」，再从历史恢复到 V1，确认收支记录仍在。点开代码页可手动编辑并生成新版本。首页空输入框按 Tab 或点击示例可以填入需求，Enter 生成，Shift + Enter 换行。

## 数据在哪里

浏览器的 IndexedDB 按站点和浏览器配置隔离数据。每个项目有独立的随机 ID，代码版本和业务记录分别保存。不同访客即使打开相同模板，初始演示内容可能相同，后续操作不会同步给其他浏览器。首页链接可分享，项目地址中的片段只定位当前浏览器中的项目。

- 共用同一设备上的同一个浏览器配置时，可见相同的历史和记录。使用不同浏览器配置可以分开保存。
- 应用通过 `useStoredState` 保存数据。恢复历史版本只替换代码，保留当前记录。手动修改存储键或数据结构可能影响兼容性。
- 下载 HTML 与工程 ZIP 都包含当前代码与数据。ZIP 包含可编辑的 src/App.tsx、本机运行依赖配置、应用记录和说明，解压后执行 npm install、npm run dev 或 npm run build。分享或执行导出文件之前，请确认内容和来源。
- 不要在需求中填写任何密钥。请通过服务端环境变量配置模型。公开部署前应按实际访问量设置调用额度。

## 线上部署

在线版部署在[魔搭创空间](https://modelscope.cn/studios/Inuyasha08/forge-ai)。[FastAPI 与 Gradio 入口](app.py) 提供 React 工作台、静态资源和流式生成接口。它与 Next.js 版共用前端和模型提示词。打开分享链接后请允许浏览器保存站点数据。首次唤醒可能需要等待，模型繁忙时可以直接试用精选模板。

在仓库根目录执行以下命令，生成 `dist/modelscope` 部署目录。

```sh
npm ci
node deploy/build.mjs
python3 app.py --bundle
```

将生成目录内的文件（含 requirements.txt、isolated.py、isolated.js）上传到创空间根目录，选择 Gradio 6.29.1、免费 CPU 和默认端口 7860，按需添加 `DEEPSEEK_API_KEY` 和 `GLM_API_KEY` 两个独立的密文变量。在魔搭上还需将明文变量 `PUBLIC_ORIGIN` 设为该空间的独立 HTTPS 源地址（形如 `https://账号名-空间名.ms.show`），以支持反向代理后的来源校验。发布后访问 `/api/generate` 查看配置状态。也支持 [Node.js 或 Docker 部署](deploy/README.md)。

## 本地启动

使用 Node.js 22.13+ 和 npm。执行以下命令，首次安装后按终端显示的地址打开首页。

```sh
npm ci
npm run dev:next
```

- 将 `.env.example` 复制为 `.env.local`，填写 [370.ai](https://370.ai/console/tokens) 的 `DEEPSEEK_API_KEY` 或智谱的 `GLM_API_KEY` 并重启。只配置其中一个即可使用对应模型。同时配置两项时默认使用 DeepSeek。密钥只能放在服务端，不使用 NEXT_PUBLIC 前缀。浏览器只记住手动选择的在线模型名。
- 未配置时，首页默认显示「本地模板」。点击「连接 GLM-4.7-Flash」可以临时输入本人密钥，值在当前页内存中，随生成请求发往本站服务端并转发至智谱。项目、导出和历史记录均不保存密钥。
- 可在 [智谱开放平台](https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys) 管理密钥。模型可用性与限流以服务商实际响应为准。
- Vercel 使用 Next.js，构建命令 `npm run vercel-build`。Sites 采用兼容 App Router 的 vinext 与 Worker，执行 `npm run build` 后可用 `npm start` 预览。在线环境需单独配置服务端密钥。仓库不携带线上站点的项目标识或生产密钥。
- 执行 `npm test` 和 `npm run check` 运行编译测试、接口边界测试、模拟分片测试及类型检查。模拟响应只在测试进程中使用。

## 如何判断生成成功

1. 先用 Sucrase 转译，在编译后的 JS 上执行 Acorn 解析和 eslint-scope 引用检查。即使事件尚未发生，未定义的自由变量和重复的词法声明也会被拦截。
2. 魔搭版在服务端独立子进程内用 QuickJS 运行模块、模拟常用 Hook、执行首屏及按键回调。引擎不绑定系统接口，子进程清空环境，限制并发、内存和执行时间。该步骤只接收转译结果和按键列表，不读取浏览器业务记录。涉及真实 DOM、异步 API 或环境不支持时会标记跳过。Node 便携版与 Next.js 版直接进行浏览器检查。
3. 独立的浏览器 iframe 挂载真实 React，用当前记录的副本试操作。根据需求和代码选择键盘、表单、勾选、删除、优先级、关键词过滤、指定数值增量与撤销等检查。试操作不向项目写数据。展开版本下方的「验证记录」可见实际覆盖项，未列出的行为仍需人工验收。
4. 交互或编译检查失败时带上诊断和触发步骤，DeepSeek 最多修复一次，GLM 最多三次。反复生成同一个错误方案时从原始要求或上个已保存版本重试。所有检查通过才保存。真实预览中遇到其他异常时点击「修复运行错误」，会按控件位置和允许的按键回放最近操作。输入框使用合成值，不记录用户键入的内容。控件布局发生变化、特殊输入和复杂异步流程仍可能需要人工复核。
5. 按需给模型提供 [ForgeKit](forge/kit.js) 中的键盘、定时器、数值撤销历史、矩阵移动与聚合工具。应用的界面、控件、数据绑定和扩展行为由模型生成。复用的函数随独立 HTML 和工程 ZIP 一起交付。

## 验收与持续集成

[GitHub Actions](.github/workflows/ci.yml) 在推送和拉取请求上执行构建、类型检查、Node 测试、Python 接口与隔离测试、Chromium 端到端测试。CI 以可重复的模型响应覆盖异常和重试，不需要线上密钥。

~~~sh
npm ci
npm run runtime
npm test
npm run check
npx playwright install chromium
npm run test:e2e
python3 app.py --bundle
python3 -m pip install gradio==6.29.1 -r requirements.txt
python3 tests/test_modelscope.py
python3 tests/test_isolated.py
~~~

真实模型验收可在配置好密钥的工作台中逐项尝试，检查版本里显示的实际模型和实际验证项。

- 创建一个能用方向键移动、合并数字、计分和重开的四列网格。连续操作四个方向，检查计分和重开，再下载 HTML 断网复测。
- 创建支持新增、完成、删除和刷新保存的待办清单。添加两条任务，完成一条，删除另一条并刷新。再要求新增时可选优先级并按优先级筛选，下一轮要求关键词搜索，最后回滚至 V1 核对记录。
- 创建可持久化的数值记录器，每次点击指定按钮增加固定数值。连续点击两次并刷新，再验证撤销和清零。

## 设计与取舍

- [DeepSeek-V4-Flash](https://370.ai/models/deepseek-v4-flash) 通过 370.ai 的兼容接口调用，固定地址为 `https://api.router.ai/v1/chat/completions`。公开访客共享服务端额度。每个进程滚动 10 分钟最多 8 次，每个 UTC 日最多 20 次，含失败和修复。重启会重置计数，多个实例各自计数。建议同时在平台为项目令牌单独设限。输入的需求和源码合计不超过 32,000 字符，每次最多输出 6,000 token。调用失败不自动跨平台重发。
- GLM-4.7-Flash 使用智谱官方接口。仅当上游在输出前返回 HTTP 429 且错误码为 1302（限流）或 1305（繁忙）时，用同一密钥和原需求自动切换至 GLM-4-Flash-250414 一次。两款模型共用智谱服务，仍可能同时受限。欠费、额度耗尽、鉴权错误、停止生成和流中断均不会触发重发。通过 SSE 返回生成进度。生成时发送需求和当前代码，修复时还会发送错误摘要和必要的操作类型。不会把项目数据表作为上下文上传。
- `forge/runtime.jsx` 与 React 一起打包，限定为单文件组件、内置图标和 CSS。浏览器沙箱不授予同源权限，CSP 限制网络和原生表单跳转。预览通信检查窗口及随机会话标识。服务端只做进程级检查，浏览器预览仍可能受到高 CPU 脚本影响，避免运行来源不明的代码，下载的 HTML 应按可执行文件处理。
- `forge/store.ts` 通过 IndexedDB 分开保存项目版本与应用记录，按项目 ID 隔离。生成代码使用 useStoredState 持久化。换设备、换域名、清除站点数据或结束无痕会话后无法从云端恢复。改变字段结构的版本可能需要数据迁移。
- `forge/templates.ts` 的本地模式通过规则选择五种模板，支持改名、配色和调整专注时长。它不调用模型，未支持的需求会明确提示。业务记录中的初始样例可以直接删除。
- 下一步优先完善跨实例配额、数据迁移和容器级隔离，再考虑自选云端同步和多文件项目。

摄影示例使用 Unsplash 的 [山谷](https://images.unsplash.com/photo-1469474968028-56623f02e42e)、[湖边](https://images.unsplash.com/photo-1470770841072-f978cf4d019e)、[雪峰](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b) 图片。
