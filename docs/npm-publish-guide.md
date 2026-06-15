# npm 发布手顺

## 前提条件

- npm 官网账号：[https://www.npmjs.com](https://www.npmjs.com)
- 本地已登录 npm：`npm whoami --registry https://registry.npmjs.org/`

## 发布步骤

### 1. 构建项目

```bash
npm run build
```

### 2. 创建 Access Token（只需做一次）

1. 打开 [npmjs.com](https://www.npmjs.com) → 头像 → **Access Tokens**
2. 如果有旧 token，先删除
3. 点击 **Generate New Token** → 选择 **Granular Access Token**
4. 按以下设置填写：

#### Packages and scopes

- 搜索框输入 `@banbrider` → 选中
- 点击 **Add package or scope**
- 权限选择 **Read and write**

#### Security

- ✅ 勾选 **Bypass two-factor authentication (2FA)**

5. 点击底部 **Generate Token**
6. **立即复制保存** token（关闭页面后将无法再次查看）

### 3. 配置 Token 到本地

```bash
npm config set //registry.npmjs.org/:_authToken=你的token
```

### 4. 发布到 npm

```bash
npm publish --registry https://registry.npmjs.org/
```

> **说明**：`--registry` 参数仅对这一次命令生效，不会修改你本地的默认镜像源配置，日常使用 pnpm install 仍然走镜像源。

### 5. 验证

```bash
# 在另一个项目中通过 pnpm 安装验证
pnpm add @banbrider/vditor
```

> npmmirror 镜像源会在发布后 **10~15 分钟**自动同步。

## 后续更新版本

```bash
# 修改 package.json 中的 version 字段后
npm run build
npm publish --registry https://registry.npmjs.org/
```

无需重新创建 token，token 永久有效。
