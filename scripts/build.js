/**
 * 打包部署脚本
 * 将前端静态资源复制到 server 的 public 目录，配合 pkg 打包为单文件可执行程序
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const clientDist = path.join(root, 'client', 'dist');
const serverDir = path.join(root, 'server');
const buildDir = path.join(root, 'build');

console.log('=== 人事考勤管理系统 - 构建部署包 ===\n');

// 1. 检查前端是否已构建
if (!fs.existsSync(clientDist)) {
  console.error('错误: 前端尚未构建，请先运行 npm run build:client');
  process.exit(1);
}

// 2. 创建构建目录
if (fs.existsSync(buildDir)) {
  fs.rmSync(buildDir, { recursive: true });
}
fs.mkdirSync(buildDir, { recursive: true });

// 3. 复制前端静态资源到 server/public
const publicDir = path.join(serverDir, 'public');
if (fs.existsSync(publicDir)) {
  fs.rmSync(publicDir, { recursive: true });
}
fs.mkdirSync(publicDir, { recursive: true });

copyDir(clientDist, publicDir);
console.log('✓ 前端静态资源已复制');

// 4. 复制服务端文件
const deployDir = path.join(buildDir, 'hr-attendance');
fs.mkdirSync(deployDir, { recursive: true });

// 复制 server 目录
const serverFiles = ['index.js', 'db.js'];
for (const f of serverFiles) {
  const src = path.join(serverDir, f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(deployDir, f));
  }
}
console.log('✓ 服务端文件已复制');

// 复制前端到部署目录
const deployPublic = path.join(deployDir, 'public');
fs.mkdirSync(deployPublic, { recursive: true });
copyDir(publicDir, deployPublic);
console.log('✓ 前端文件已复制到部署目录');

// 复制 package.json
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
pkg.scripts = { start: 'node index.js' };
pkg.devDependencies = {};
fs.writeFileSync(path.join(deployDir, 'package.json'), JSON.stringify(pkg, null, 2));
console.log('✓ package.json 已生成');

// 复制 .env 模板
const envTemplate = `# 人事考勤管理系统 - 环境配置
# 数据库连接配置
DB_SERVER=10.194.1.5
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=phoenix
# 默认数据库（kq=考勤, kq_jt=集团考勤, mis=管理系统, card2018=打卡数据）
DB_DATABASE=kq
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true

# 服务配置
PORT=3000
NODE_ENV=production
`;
fs.writeFileSync(path.join(deployDir, '.env.example'), envTemplate);
if (!fs.existsSync(path.join(deployDir, '.env'))) {
  fs.writeFileSync(path.join(deployDir, '.env'), envTemplate);
}
console.log('✓ 环境配置模板已生成');

// 创建启动脚本
const startBat = `@echo off
chcp 65001 >nul
echo ================================
echo   人事考勤管理系统 启动中...
echo ================================
echo.
echo 请确保已修改 .env 文件中的数据库配置
echo.
call node index.js
pause
`;
fs.writeFileSync(path.join(deployDir, 'start.bat'), startBat);

const startSh = `#!/bin/bash
echo "================================"
echo "  人事考勤管理系统 启动中..."
echo "================================"
echo ""
echo "请确保已修改 .env 文件中的数据库配置"
echo ""
node index.js
`;
fs.writeFileSync(path.join(deployDir, 'start.sh'), startSh);
console.log('✓ 启动脚本已生成');

// 创建安装脚本
const installBat = `@echo off
chcp 65001 >nul
echo ================================
echo   安装依赖中...
echo ================================
call npm install --production
echo.
echo 安装完成！请修改 .env 文件后运行 start.bat
pause
`;
fs.writeFileSync(path.join(deployDir, 'install.bat'), installBat);
console.log('✓ 安装脚本已生成');

// 5. 复制 README
const readmeContent = `# 人事考勤管理系统

## 快速部署

### Windows 服务器部署

1. 将整个 \`hr-attendance\` 文件夹复制到服务器
2. 确保服务器已安装 Node.js 18+ (https://nodejs.org/)
3. 双击运行 \`install.bat\` 安装依赖
4. 修改 \`.env\` 文件中的数据库连接配置
5. 双击运行 \`start.bat\` 启动服务
6. 浏览器访问 http://服务器IP:3000

### Linux 服务器部署

1. 将整个 \`hr-attendance\` 文件夹上传到服务器
2. 确保服务器已安装 Node.js 18+
3. 运行: chmod +x start.sh && npm install --production
4. 修改 \`.env\` 文件中的数据库连接配置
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

\`\`\`bash
# 使用 nohup
nohup node index.js > output.log 2>&1 &

# 或使用 pm2（推荐）
npm install -g pm2
pm2 start index.js --name hr-attendance
pm2 save
pm2 startup
\`\`\`

### 后台运行 (Windows)

推荐使用 NSSM 将应用注册为 Windows 服务：
1. 下载 NSSM: https://nssm.cc/download
2. 运行: nssm install HRAttendance
3. 设置路径为 node.exe，参数为 index.js
4. 设置启动目录为应用所在目录
`;
fs.writeFileSync(path.join(deployDir, 'README.md'), readmeContent);
console.log('✓ README 已生成');

console.log(`\n=== 构建完成 ===`);
console.log(`部署包位置: ${deployDir}`);
console.log(`\n部署步骤:`);
console.log(`1. 将 ${deployDir} 文件夹复制到服务器`);
console.log(`2. 在服务器上运行 npm install --production`);
console.log(`3. 修改 .env 文件中的数据库配置`);
console.log(`4. 运行 start.bat (Windows) 或 start.sh (Linux)`);

// 工具函数
function copyDir(src, dest) {
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}
