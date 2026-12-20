# 工商书搭子

面向重庆工商大学学生的校园二手书微信小程序。买书的同学可以说「帮我找《高等数学》，预算 30 元，茶园校区，第七版，自取」，再补一句「那预算 20 元」。助手会保留书名、校区和版次，重新查询书架。找不到合适的书时，可以把这些条件带入求购表单。

**[打开网页，体验找书 Agent](https://wgaozlvis-ui.github.io/ctbu-book-agent/#demo)** · [查看小程序前端](miniprogram/) · [阅读 Agent 源码](cloudfunctions/agent/)

网页搭配示例书架，可直接在手机或电脑体验。微信小程序连接部署者自己的腾讯云开发环境，提供发布、求购、站内沟通和线下交接功能。本项目为学生个人作品，小程序处于开发预览阶段。

## 产品与实现

| 校园场景 | 实现方式 |
| --- | --- |
| 找指定版本的教材 | 支持书名、ISBN、版次、校区、预算、品相和自取条件。对在架书目做条件筛选，最多显示 6 本。 |
| 给闲置教材估价 | 有至少 3 本可比书籍时参考在架标价中位数，样本较少时按原价和品相给出参考值。 |
| 卖书或求购 | 助手提取已说明的字段生成草稿，用户核对后在对应表单中发布。 |
| 约定校内交接 | 通过书籍详情、站内聊天和交接约定确认时间、地点与品相，双方自行结算。 |

## 本地运行

需要 Node.js 18 或以上版本和 Git。在终端运行以下命令即可验证核心业务逻辑，测试使用本地样例。

```bash
git clone https://github.com/wgaozlvis-ui/ctbu-book-agent.git
cd ctbu-book-agent
npm test
npm run check
```

`npm test` 运行 Agent 与校园交易场景的行为测试。`npm run check` 校验 JavaScript、JSON 和小程序页面路由。双击根目录的 `index.html` 可以直接运行网页演示。

要在微信开发者工具中运行完整版，请使用自己的小程序 AppID 和云环境。[微信小程序部署指南](docs/AGENT接入与部署.md)

## 源码导览

| 目录 | 内容 |
| --- | --- |
| [miniprogram](miniprogram/) | 17 个原生小程序页面、组件和工具函数，页面使用 WXML、WXSS 和 JavaScript。 |
| [cloudfunctions](cloudfunctions/) | 9 个腾讯云函数，负责书架、求购、用户、聊天、交接等。 |
| [cloudfunctions/agent](cloudfunctions/agent/) | `engine.js` 提取和校验条件，`service.js` 调度业务工具，`index.js` 查询云端书架，`model.js` 提供可选的模型接口。 |
| [cloudfunctions/agent/skills](cloudfunctions/agent/skills/) | 找书、估价、卖书草稿、求购草稿和交接指导共 5 份任务说明。 |
| [tests](tests/) | 多轮条件继承、库存筛选、估价、草稿交接等测试。 |
| [.agents/skills/campus-book-agent](.agents/skills/campus-book-agent/) | 面向维护者的项目开发 Skill。 |

基础模式通过规则解析需求。配置兼容的模型服务后，可用大模型辅助意图识别，书架查询和业务操作仍由程序执行。

## 开源许可

项目代码采用 MIT 许可证，允许使用、修改和分发，分发时须保留版权与许可声明。[LICENSE](LICENSE)
