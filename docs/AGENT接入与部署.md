# 在微信开发者工具运行工商书搭子

## 导入和配置

1. 克隆仓库或从 GitHub 下载并解压源码。打开微信开发者工具，选择「导入」，目录选包含 `project.config.json` 的仓库根目录。
2. 使用自己有开发权限的小程序 AppID，替换 `project.config.json` 中用于导入的 `touristappid`。在开发者工具的「云开发」中创建或选择自己的环境。
3. 将环境 ID 填入 `miniprogram/app.js` 的 `globalData.cloudEnv`，并在开发者工具选中同一个云环境。
4. 在 `cloudfunctions` 下逐个右键云函数目录，选择「上传并部署：云端安装依赖」。目录为 `login`、`user`、`book`、`order`、`chat`、`wanted`、`isbn`、`init-db`、`agent`。上传整个 `agent` 目录以包含 5 份 Skill 文件。
5. 在云开发控制台运行一次 `init-db`，检查 `users`、`books`、`orders`、`chats`、`messages`、`wanteds`、`reviews`、`notifications`、`ledger` 集合。数据库读写由云函数完成，集合可设置为仅管理端读写。根据初始化脚本的索引定义，到控制台核对并补建需要的索引。
6. 点击「编译」，进入书市首页，打开「工商书搭子」。新云环境的书架为空，可以先用自己的测试账号在发布页录入一本示例书，再在 Agent 中按书名和预算查询。

## 验证一轮找书

- 发布测试书时，在书名、版次、校区、价格和配送方式中分别填写《高等数学》、第七版、茶园校区、25 元和自取。
- 在助手里输入「帮我找《高等数学》，预算30元，茶园校区，第七版，自取」，检查返回的书籍及价格。
- 接着输入「那预算20元」，检查新结果是否沿用校区和版次。在空结果下打开求购草稿，核对预算，最后由用户决定是否发布。在线网页版已经提供了这组示例。

## 可选服务

| 配置 | 设置位置和用途 |
| --- | --- |
| 模型意图解析 | 在 `agent` 云函数环境变量设置 `AGENT_API_KEY` 和 `AGENT_MODEL`。如使用其他兼容服务，通过 `AGENT_API_URL` 填写完整的 HTTPS Chat Completions 地址。默认地址和输出格式见 [model.js](../cloudfunctions/agent/model.js)。 |
| 模型运行环境 | 建议为 `agent` 选择 Node.js 18 或以上运行时、30 秒云函数超时。启用模型会把本次用户输入及已提取的书目条件发送给配置的服务商。模型不可用时会回退到规则解析。 |
| 订阅消息 | 如需微信聊天提醒，请在自己的微信后台申请订阅消息模板，将模板 ID 填入 `miniprogram/utils/constants.js` 的 `SUBSCRIBE_TEMPLATE_ID`。 |
| ISBN 录入 | 支持手工填写 ISBN。调用拍照 OCR 时，需为自己的小程序开通对应的微信服务。 |

本地测试命令和源码目录见 [项目首页](../README.md)。双账号真机交接、身份审核和订单并发处理属于正式运营前需要独立验证的环节。
