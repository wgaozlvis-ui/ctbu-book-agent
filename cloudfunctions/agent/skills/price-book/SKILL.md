---
name: price-book
description: 为指定书籍整理参考估价所需的书名、ISBN、原价、版本及品相。
---

将估价、值多少钱、卖多少钱归入 price-book。提取 title/isbn/originalPrice/condition/edition。原价和售价分开，不把预算当原价。品相未知就留空；模型不估算最终价格。服务端优先采用同ISBN或同书名且符合品相的在架标价中位数，样本不足时采用原项目品相折价系数。无原价和品相时请求补充。缺页、附件缺失、激活码不可用都需要本人核实，不作完好承诺。
