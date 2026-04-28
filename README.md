# 人事考勤管理系统

基于 Web 的人事考勤数据查询与统计系统，连接 SQL Server 考勤数据库，只读操作，不修改任何数据。

## 技术栈

- **前端**：Vue 3 + Element Plus + ECharts + Vite
- **后端**：Express.js + mssql
- **部署**：Node.js 单进程，轻量部署

## 功能模块

| 模块 | 说明 |
|------|------|
| 系统概览 | 数据库连接状态、数据概览 |
| 数据库探查 | 自动发现数据库/表/列结构，数据预览与导出 |
| 人员信息 | 配置映射后查看人员数据，模糊搜索 |
| 考勤记录 | 日期筛选、员工搜索、统计快览 |
| 考勤统计 | 打卡趋势图、员工排行、明细导出 |
| 系统设置 | 可视化表配置、SQL 查询工具（只读） |

## 快速开始

### 开发环境

```bash
# 安装后端依赖
npm install

# 安装前端依赖
cd client && npm install

# 启动开发服务（前后端同时启动）
npm run dev
```

### 生产部署

```bash
# 构建前端 + 生成部署包
npm run build
```

部署包输出到 `build/hr-attendance/` 目录，复制到服务器即可部署。

详见 [部署说明](build/hr-attendance/README.md)

### 环境配置

复制 `.env.example` 为 `.env`，修改数据库连接信息：

```bash
cp .env.example .env
```

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| DB_SERVER | 数据库服务器地址 | 10.194.1.5 |
| DB_PORT | 数据库端口 | 1433 |
| DB_USER | 数据库用户名 | sa |
| DB_PASSWORD | 数据库密码 | - |
| DB_DATABASE | 默认数据库 | kq |
| PORT | Web 服务端口 | 3000 |

## 服务器要求

| 资源 | 最低配置 | 推荐配置 |
|------|---------|---------|
| CPU | 1 核 | 2 核 |
| 内存 | 512 MB | 1 GB |
| 硬盘 | 200 MB | 1 GB |
| Node.js | 18+ | 18 LTS |

运行时内存占用约 50-100MB，CPU 空闲时 < 1%。

## 安全说明

- 所有数据库操作**只读**，不修改任何数据
- SQL 查询工具禁止 INSERT/UPDATE/DELETE 等写操作
- 数据库凭据存储在 `.env` 文件中（已加入 .gitignore）

## 项目结构

```
├── client/              # 前端 Vue3 项目
│   ├── src/
│   │   ├── views/       # 页面组件
│   │   ├── router/      # 路由配置
│   │   └── utils/       # 工具函数
│   └── vite.config.js
├── server/              # 后端 Express 服务
│   ├── index.js         # 服务入口
│   └── db.js            # 数据库连接模块
├── scripts/
│   └── build.js         # 构建部署包脚本
├── .env.example         # 环境配置模板
└── package.json
```

## License

MIT
