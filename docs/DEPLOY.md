# 部署与基础设施说明

## 1. 线上环境分配

| 配置项 | 值 | 说明 |
|---|---|---|
| 服务器 | `root@36.151.145.113` | Ubuntu 22.04，已安装 Node `v24.13.1`、pnpm `10.30.1`、Docker、Nginx、PM2 |
| 域名 | `eat.jeefy.top` | 与现有 `*.jeefy.top` 子域名保持一致 |
| 应用监听端口 | `127.0.0.1:3200` | 已确认空闲，仅监听本机回环地址，由 Nginx 反代暴露 |
| Nginx 配置文件 | `/etc/nginx/sites-available/eat` | 已软链至 `/etc/nginx/sites-enabled/eat` 并通过 `nginx -t` 重载生效 |
| 计划部署目录 | `/srv/what-can-i-eat` | 待代码成型后创建（与 `/srv/zseek` 约定一致） |

## 2. 已完成的 Nginx 配置

- 同时监听 `80` 和 `443 ssl`，`server_name` 为 `eat.jeefy.top`。
- 已保留 `/.well-known/acme-challenge/` 供 Certbot HTTP-01 验证使用。
- 普通路径 `/` 支持 HTTP/1.1 与 WebSocket 升级头；`/api/` 路径已关闭代理缓冲（`proxy_buffering off`）并放宽读超时，便于后续支持多人房间 SSE 实时推送。
- 当前 443 端口**临时复用** `/etc/letsencrypt/live/blog.jeefy.top/` 证书（与服务器上 `chess.jeefy.top`、`kilo.jeefy.top` 做法一致，兼容 Cloudflare 回源）。

## 3. 域名与 HTTPS 待办（上线前执行）

1. **添加 DNS 解析**：在域名 DNS（如 Cloudflare）添加 `eat.jeefy.top` 的 `A` 记录指向 `36.151.145.113`（若走国内校园网直连，建议评估是否关闭小黄云直连或使用适合国内访问的线路）。
2. **签发独立 SSL 证书**（DNS 生效后在服务器执行）：
   ```bash
   certbot --nginx -d eat.jeefy.top
   ```

## 4. 应用运行与发布流程（占位，待工程初始化后补全）

- [ ] 进程守护方案确定（systemd service 或 PM2）
- [ ] 环境变量清单（`.env.production`）
- [ ] 数据库文件存储与备份路径（如 SQLite 数据卷）
- [ ] 一键构建与部署脚本
