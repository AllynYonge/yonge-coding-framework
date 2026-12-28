# 实验操作与判定

在项目根目录操作。将 `runner` 设为本技能 [runner.py](../assets/poc-runner/runner.py) 的绝对路径。运行器默认读取 `.pmcoder/poc/`，可在子命令前用 `--root <实验目录>` 指定其他位置。每个主题的 `cards.md` 按[验证卡模板](report-template.md)编写，每张卡有同名子目录。command 在卡目录执行。可用 `uv run "$runner" serve` 打开本地实验台。

## 一张卡怎样跑完

以 `.pmcoder/poc/recognition/A-01/` 中已有的识别实验为例。把命题写成“在目标设备和 SDK 版本下，固定的 100 条分层样本中至少 95 条正确，含超时的全量请求 p95 不超过 800 ms”。事先定义错别字、空响应、重试、超时的计分和耗时口径，保留基线输入、设备、预热次数、并发和样本标识。实验程序从 `POC_PARAMS` 文件读取参数，逐条记录原始结果，并在 `POC_OUTPUT_DIR` 写出数值对象 `metrics.json`。

```sh
uv run "$runner" status recognition A-01
uv run "$runner" begin recognition A-01 --approach 默认模型 --basis 现网版本基线 --expected 达到卡片双阈值 --method 固定100条分层样本
uv run "$runner" run recognition A-01 --purpose 链路检查 --trial
uv run "$runner" run recognition A-01 --purpose 全量测量 --thresholds '[{"metric":"accuracy","op":">=","limit":0.95},{"metric":"p95_ms","op":"<=","limit":800}]'
uv run "$runner" record recognition A-01 ratings.csv --purpose 盲评 --note 双人独立评分及分歧复核
```

人工评分只在有评审材料时运行 record。先约定评分锚点和合格线，打乱展示顺序，隐藏模型名，保留原始打分与分歧原因。检查各人群的通过率，防止高频简单样本掩盖少数高风险失败。

## 判定与重试

- 检查退出码、run_id、attachments、checks 和 met。退出 0 表示程序执行完成，met 为 false 时列出未达标项。试跑仅验证链路。正式测量需从当次原始样本复算分母、准确率和分位数。漏掉超时、混入试跑或更换样本导致结果无法复算时判证据不足。
- 环境出错先查日志、版本、服务状态和输入。测量方法受污染时保留该轮记录，标明污染范围。模型、策略或判据改变时另开一轮，记录变更和依据。同一请求重放前核实外部写入与费用。
- 按[轮次记录](report-template.md)填写 status 和判定，执行 status 核实后续可用轮次。达到 max_rounds 时区分已有反例证伪、仅特定条件成立和证据仍不足。依赖卡前提改变时复核所有下游结论。

## 保存与复用

保存前在轮次记录中写明判定，核实关闭状态与结论匹配。在卡目录 README.md 的二级标题「结论的适用条件」下写明版本、负载、设备和已知反例。判为成立或有条件成立时还需填写二级标题「正式开发参考」，说明实现参数、依赖和监测指标。指定较早的依据轮次时使用 `--round`。

`uv run "$runner" library search recognition` 检索已有结论。复用前核实版本、样本分布、设备、频率、费用和适用范围，引用原路径与核对依据。SDK 大版本、线上分布或评价标准发生关键变化时，先重测最可能失败的样本，再决定全量复验范围。

需要跨项目复用时，选取已关闭且有正式证据的轮次。`save recognition A-01 --verdict 有条件成立 --conditions 目标设备开启加速 --summary '实测结果及其样本范围' --tags recognition` 接在同一 runner 命令后。将示例条件和摘要换为实测内容。附件保存前检查隐私范围。验证库位置按[配置说明](config/preferences-schema.md)确定。
