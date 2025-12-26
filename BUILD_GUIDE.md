# Electerm 项目编译指南

本文档记录了 Electerm 项目在 Windows 环境下的完整编译和运行流程。

## 环境要求

- **Node.js**: v16.0.0 或更高版本（推荐 v24.12.0）
- **npm**: 11.6.2 或更高版本
- **Python**: 3.x（用于 node-gyp 编译原生模块）
- **Visual Studio**: 2022（需要 C++ 开发工具）
- **操作系统**: Windows 10/11

## 编译流程

### 1. 安装依赖

首先安装项目所需的所有依赖包：

```bash
npm install
```

### 2. 编译项目

执行完整的编译流程（清理 + 编译 + 准备文件）：

```bash
npm run b
```

这个命令会执行以下操作：
- 清理旧的构建文件
- 编译源代码
- 准备运行所需的文件

**注意**: 编译过程中可能会遇到 `node-pty` 模块的链接错误（缺少 DelayImp.lib 等库文件），这是 Visual Studio 配置问题，但不影响应用的基本功能。

### 3. 安装 Electron（开发环境）

如果需要在开发环境中运行应用，需要安装 Electron：

```bash
npm install electron --save-dev
```

### 4. 运行应用

#### 方式一：启动 Electron 桌面应用（推荐）

同时启动开发服务器和 Electron 应用：

**终端 1 - 启动开发服务器：**
```bash
npm start
```

**终端 2 - 启动 Electron 应用：**
```bash
npm run app
```

#### 方式二：仅启动开发服务器

如果只需要在浏览器中访问：

```bash
npm start
```

然后在浏览器中访问 `http://127.0.0.1:5570`

## 常见问题

### 1. 端口被占用

如果遇到 `EADDRINUSE` 错误，说明端口已被占用。

**查找占用端口的进程：**
```bash
netstat -ano | findstr "5570"
```

**终止进程：**
```bash
taskkill /F /PID <进程ID>
```

### 2. node-pty 编译失败

编译过程中可能会看到 `node-pty` 模块的链接错误：
```
lld-link : error : could not open 'DelayImp.lib': no such file or directory
lld-link : error : could not open 'libcmt.lib': no such file or directory
```

**解决方案：**
- 确保安装了完整的 Visual Studio 2022 C++ 开发工具
- 或者使用预编译的二进制文件（应用会自动尝试）
- 这些错误不影响应用的基本功能

### 3. Electron 窗口未打开

如果运行 `npm run app` 后窗口未打开：
- 检查是否同时运行了开发服务器（`npm start`）
- 检查任务栏是否有 Electerm 图标
- 使用 Alt+Tab 切换窗口查看
- 按 Ctrl+R 刷新 Electron 窗口

### 4. 页面加载卡住

如果页面加载卡住：
- 确保开发服务器（`npm start`）正在运行
- 在 Electron 窗口中按 `Ctrl+Shift+I` 打开开发者工具查看错误
- 按 `Ctrl+R` 刷新页面

## 完整命令流程总结

```bash
# 1. 安装依赖
npm install

# 2. 编译项目
npm run b

# 3. 安装 Electron（开发环境）
npm install electron --save-dev

# 4. 启动开发服务器（终端 1）
npm start

# 5. 启动 Electron 应用（终端 2）
npm run app
```

## 其他有用的命令

```bash
# 仅编译（不清理）
npm run compile

# 仅构建前端资源
npm run build

# 清理构建文件
npm run clean

# 代码检查
npm run lint

# 代码自动修复
npm run fix
```

## 验证应用是否正常运行

应用成功启动后，你应该看到：

1. **开发服务器输出**：
   - Vite 服务器运行在 `http://127.0.0.1:5570`
   - 看到资源加载日志（GET 请求）

2. **Electron 应用输出**：
   - "electerm start" 启动消息
   - 服务器运行在端口 30975-30976
   - WebSocket 连接成功

3. **进程状态**：
   ```bash
   # 查看 Electron 进程
   tasklist | findstr "electron"
   ```

## 项目结构

```
electerm/
├── src/                    # 源代码
│   ├── app/               # Electron 主进程
│   └── client/            # 前端代码
├── build/                 # 构建脚本
├── work/                  # 编译输出
│   └── app/              # 应用运行文件
├── dist/                  # 打包输出
└── package.json          # 项目配置
```

## 技术栈

- **Electron**: 桌面应用框架
- **React**: 前端框架
- **Vite**: 构建工具
- **Ant Design**: UI 组件库
- **Xterm.js**: 终端模拟器
- **node-pty**: 伪终端支持

---

**最后更新**: 2025-12-27
