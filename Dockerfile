# syntax=docker/dockerfile:1
# 向山逐影云端后端镜像（免费 PaaS 部署用，如 Render）
# 多阶段构建：
#   1) client-build：用 Node 22 构建 uni-app H5 产物
#   2) runtime    ：Express 服务 + H5 静态资源；数据库走 Turso（TURSO_DATABASE_URL）

# ---------- 阶段一：构建 H5 ----------
FROM node:22-bookworm-slim AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build:h5

# ---------- 阶段二：运行后端 ----------
FROM node:22-bookworm-slim AS runtime
# 云端只有一个对外端口：跳过 darkmap 8788 反代；瓦片缓存放 /tmp（临时盘，写失败也不影响接口）
# 注意：不写死 PORT —— Koyeb / Render 等平台会注入 PORT 环境变量，后端读取 process.env.PORT；
#      本地直接 docker run 未设置 PORT 时由 server/src/config.js 回退到 8787
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    DISABLE_DARKMAP_PROXY=1 \
    TILE_CACHE_DIR=/tmp/tiles
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/ ./
# 与 server/src/config.js 的默认路径 ../client/dist/build/h5 对应
COPY --from=client-build /app/client/dist/build/h5 /app/client/dist/build/h5
# 仅说明本地默认端口；平台会把自己的暴露端口写入 PORT（Koyeb 默认 8000，Render 自动注入）
EXPOSE 8787
# 种子脚本幂等：每次启动执行，首次自动写入管理员/演示账号与示例资讯，之后不会重复
CMD ["sh", "-c", "node src/seed.js && node src/index.js"]
