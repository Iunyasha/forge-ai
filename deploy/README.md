# Forge AI 独立部署

在项目根目录执行 `npm ci` 和 `node deploy/build.mjs`，将生成的 `dist/portable` 作为部署根目录。构建脚本复用 React 工作台、沙箱和生成接口，浏览器请求全部由同一服务提供。

- 使用 Node.js 22.13 或更高版本，运行 `node server.mjs`。容器部署使用产物目录内的 Dockerfile。默认监听 7860，可通过 PORT 调整。
- 使用平台的密文环境变量配置 DEEPSEEK_API_KEY（370.ai 平台令牌，默认模型 DeepSeek-V4-Flash）和 / 或 GLM_API_KEY（智谱），切勿写入镜像、前端或代码库。未配置时仍可使用本地模板。
- 使用 HTTPS。若平台改写 Host，请将 PUBLIC_ORIGIN 设为用户实际访问的 HTTPS 源地址。仅在已确认网关会写入可信的客户端地址时启用 TRUST_PROXY=1。
- 关闭反向代理对 /api/generate 的响应缓冲，读取超时建议至少 180 秒。GET /api/generate 返回模型名与配置状态，POST 返回流式生成结果。
- 不同域名的 IndexedDB 分开存储。旧域名的项目继续留在原有浏览器的旧站点内。
