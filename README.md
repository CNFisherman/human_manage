# 人事考勤管理系统

![Version](https://img.shields.io/badge/version-v1.1.0-blue)
![Node](https://img.shields.io/badge/node-18%2B-green)
![License](https://img.shields.io/badge/license-MIT-orange)

一款基于 Node.js 的企业人事考勤管理系统，支持多数据库、班次分类、排班日历等功能。

## 功能特性

- 📊 **考勤概览** - 实时查看各部门考勤统计
- 🔍 **考勤明细** - 按日期、人员查看详细考勤记录
- ⚙️ **分类管理**
  - 显示控制 - 灵活控制部门/人员显示
  - 部门人员 - 自定义部门人员分配
  - 班次分类 - 管理班次类型和颜色
  - 排班日历 - 可视化排班管理
- 📥 **数据导出** - 支持 Excel 导出

## 技术栈

- **后端**: Node.js + Express
- **前端**: 原生 HTML/CSS/JavaScript
- **数据库**: SQL Server / SQLite
- **图表**: Chart.js
- **表格**: Tabulator

## 快速部署

### Windows 服务器部署

1. 将整个 `hr-attendance` 文件夹复制到服务器
2. 确保服务器已安装 Node.js 18+ (https://nodejs.org/)
3. 双击运行 `install.bat` 安装依赖
4. 修改 `.env` 文件中的数据库连接配置
5. 双击运行 `start.bat` 启动服务
6. 浏览器访问 http://服务器IP:3000

### Linux 服务器部署

1. 将整个 `hr-attendance` 文件夹上传到服务器
2. 确保服务器已安装 Node.js 18+
3. 运行: chmod +x start.sh && npm install --production
4. 修改 `.env` 文件中的数据库连接配置
5. 运行: ./start.sh
6. 浏览器访问 http://服务器IP:3000

### 配置说明 (.env)

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| DB_SERVER | 数据库服务器地址 | localhost |
| DB_PORT | 数据库端口 | 1433 |
| DB_USER | 数据库用户名 | sa |
| DB_PASSWORD | 数据库密码 | phoenix |
| DB_DATABASE | 默认数据库 | master |
| DB_ENCRYPT | 是否加密连接 | false |
| DB_TRUST_SERVER_CERTIFICATE | 信任服务器证书 | true |
| PORT | Web服务端口 | 3000 |

### 后台运行 (Linux)

```bash
# 使用 nohup
nohup node index.js > output.log 2>&1 &

# 或使用 pm2（推荐）
npm install -g pm2
pm2 start index.js --name hr-attendance
pm2 save
pm2 startup
```

### 后台运行 (Windows)

推荐使用 NSSM 将应用注册为 Windows 服务：
1. 下载 NSSM: https://nssm.cc/download
2. 运行: nssm install HRAttendance
3. 设置路径为 node.exe，参数为 index.js
4. 设置启动目录为应用所在目录
