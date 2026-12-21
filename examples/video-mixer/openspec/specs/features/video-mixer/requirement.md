# video-mixer — 需求与实现规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-10-25 | [local-video-mixer-mvp](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md) | 首次创建：本地混剪客户端 MVP，覆盖卡槽工程管理（工程列表页、工程编辑页、工程数据服务）与 MP4 导出（导出服务） |
| 2026-10-25 | [project-rename-copy](../../../changes/archive/2026-10-25-project-rename-copy/proposal.md) | 工程列表页新增重命名工程、复制工程；工程数据服务新增重命名工程（SVC-008）、复制工程（SVC-009） |

## 模块概要

面向个人视频创作者的本地混剪工具，以跨平台本地客户端形式交付（Windows + macOS，单一代码库），无需联网，素材不离开本机。核心价值是通过「卡槽」把出片结构与素材内容解耦：创作者先设计卡槽排列，逐槽填入素材，所有卡槽填满后直接导出成品。

本模块覆盖「设计卡槽结构 → 填入素材 → 导出成品」的完整闭环，包含工程列表页、工程编辑页两个页面单元，以及工程数据服务、导出服务两个服务单元。工程列表页另提供重命名工程与复制工程。

---

## mixer-view-project-list

**概述**：工程列表页，应用入口：以网格展示全部本地混剪工程，支持新建、打开、重命名、复制和删除工程。

**主规范**：[units/mixer-view-project-list/spec.md](units/mixer-view-project-list/spec.md)

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 展示工程列表 | 以网格展示全部本地工程，每个工程块显示名称、状态、更新时间、卡槽数与总时长 | <ul><li>FEAT-1/BR-08：工程列表固定按最近更新时间倒序，不提供搜索</li><li>FEAT-1/BR-06：片段使用素材完整时长，工程总时长据此汇总</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |
| 新增 | 新建工程 | 在列表第一格内输入名称并创建，成功后进入工程编辑页 | <ul><li>FEAT-1/BR-02：工程名称在本地唯一，重名时提示用户修改，不自动重命名</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |
| 新增 | 删除工程 | 经确认弹窗删除工程，渲染中的工程不可删除 | <ul><li>FEAT-1/BR-03：工程处于「渲染中」时被锁定，不允许删除</li><li>FEAT-1/BR-04：只删除工程数据，不删除本地素材文件</li><li>FEAT-1/BR-09：删除工程不可撤销，需要用户二次确认</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |
| 新增 | 重命名工程 | 工程块上的重命名按钮打开重命名弹窗，确认后更新名称并把工程排到列表最前；渲染中的工程不可重命名 | <ul><li>project-rename-copy:FEAT-1/BR-01：名称去除首尾空白后不可为空</li><li>project-rename-copy:FEAT-1/BR-02：与其他工程重名时提示用户修改，不自动改名</li><li>project-rename-copy:FEAT-1/BR-03：新名称与当前名称相同视为未修改，不提示重名，不更新时间</li><li>project-rename-copy:FEAT-1/BR-04：工程处于「渲染中」时不允许重命名</li><li>project-rename-copy:FEAT-1/BR-06：成功后更新时间刷新，工程排到列表最前</li></ul> | P0 | [../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-view-project-list/spec.md) |
| 新增 | 复制工程 | 工程块上的复制按钮一键生成草稿状态的副本，副本出现在列表最前，页面停留在列表 | <ul><li>project-rename-copy:FEAT-2/BR-03：副本名称由系统生成，格式为「源工程名称 副本」，被占用时序号从 2 起递增</li><li>project-rename-copy:FEAT-2/BR-04：副本状态固定为「草稿」</li><li>project-rename-copy:FEAT-2/BR-06：源工程处于任意状态（含「渲染中」）都可以复制</li><li>project-rename-copy:FEAT-2/BR-07：复制整体成功或整体失败，失败时不保留任何副本数据</li><li>project-rename-copy:FEAT-2/BR-08：副本排在列表最前，复制后不自动打开副本</li></ul> | P0 | [../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-view-project-list/spec.md) |

---

## mixer-view-editor

**概述**：工程编辑页：在一个页面内搭建卡槽结构、向卡槽填入素材片段、修复失效片段，并导出 MP4。

**主规范**：[units/mixer-view-editor/spec.md](units/mixer-view-editor/spec.md)

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 卡槽列表管理 | 增删卡槽、上移下移与拖动排序 | <ul><li>FEAT-1/BR-03：工程处于「渲染中」时不允许编辑卡槽结构</li><li>FEAT-1/BR-09：删除空卡槽提供单步撤销；删除含片段的卡槽不可撤销，需要用户二次确认</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |
| 新增 | 卡槽内片段管理 | 通过系统文件对话框添加本地视频片段，调整片段顺序、移除片段、重新定位失效片段 | <ul><li>FEAT-1/BR-03：工程处于「渲染中」时不允许编辑素材填充</li><li>FEAT-1/BR-05：每个卡槽可包含多个片段，按添加顺序排列，可自由调整顺序或删除</li><li>FEAT-1/BR-06：每个片段使用素材文件的完整时长</li><li>FEAT-1/BR-04：移除片段只删除工程数据，不删除本地素材文件</li><li>FEAT-1/BR-09：移除片段提供单步撤销</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |
| 新增 | 导出触发与进度展示 | 设置文件名与分辨率、选择保存位置并触发导出，展示导出前检查、渲染进度与导出结果 | <ul><li>FEAT-1/BR-01：工程至少包含 1 个卡槽才能触发导出</li><li>FEAT-2/BR-01：存在空卡槽时不允许导出</li><li>FEAT-2/BR-02：存在失效片段时不允许导出</li><li>FEAT-2/BR-03：导出过程中工程进入「渲染中」，不可编辑</li><li>FEAT-2/BR-04：导出完成后工程切换为「已导出」</li><li>FEAT-2/BR-05：每次导出生成独立文件，不覆盖历史导出结果</li><li>FEAT-2/BR-06：导出文件的默认名称为「工程名称 + 时间戳」，用户可修改</li><li>FEAT-2/BR-07：仅支持 MP4，可选分辨率，码率由系统按分辨率确定</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |

---

## mixer-service-project

**概述**：工程数据服务：管理工程、卡槽、片段的持久化读写，重命名工程，复制工程，并在打开工程时检测片段文件可访问性。

**主规范**：[units/mixer-service-project/spec.md](units/mixer-service-project/spec.md)

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 工程、卡槽、片段的增删改查 | 新建与删除工程，添加、删除、移动卡槽，添加、移除、移动、重新定位片段，获取工程列表并汇总卡槽时长 | <ul><li>FEAT-1/BR-03：工程 `status = RENDERING` 时拒绝全部写操作</li><li>FEAT-1/BR-04：删除只删除数据库记录，不删除本地素材文件</li><li>FEAT-1/BR-05：卡槽内片段 `order` 从 0 连续编号</li><li>FEAT-1/BR-06：片段使用素材文件的完整时长</li><li>FEAT-1/BR-07：数据持久化到本地数据库，应用关闭后重新打开可恢复</li><li>FEAT-1/BR-08：工程列表固定按更新时间倒序</li><li>FEAT-1/BR-09：可恢复的移除由调用方按原位置重新添加实现单步撤销</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| 新增 | 工程打开时批量校验片段路径有效性 | 打开工程时并发检测每个片段文件是否可访问，存在失效片段时不阻止打开 | — | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| 新增 | 工程名称唯一性校验 | 新建工程时去除名称首尾空白，结果须非空，并校验区分大小写的本地唯一性 | <ul><li>FEAT-1/BR-02：重名时返回错误，不自动重命名</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| 新增 | 重命名工程 | 写事务内规整名称、校验工程状态与重名，更新名称与更新时间；新名称与当前名称相同时不写入 | <ul><li>project-rename-copy:FEAT-1/BR-01：名称去除首尾空白后不可为空</li><li>project-rename-copy:FEAT-1/BR-02：与其他工程重名时返回错误，不自动改名</li><li>project-rename-copy:FEAT-1/BR-03：新名称与当前名称相同视为未修改，不写入</li><li>project-rename-copy:FEAT-1/BR-04：`status = RENDERING` 时拒绝重命名</li><li>project-rename-copy:FEAT-1/BR-05：成功后立即持久化</li><li>project-rename-copy:FEAT-1/BR-06：成功后刷新更新时间</li><li>project-rename-copy:FEAT-1/BR-07：只改名称，不改状态、卡槽、片段与已导出的成品文件</li></ul> | P0 | [../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md) |
| 新增 | 复制工程 | 单个写事务内复制工程、卡槽、片段的路径引用，生成不重名的副本名称，汇总副本的卡槽时长 | <ul><li>project-rename-copy:FEAT-2/BR-01：复制全部卡槽（顺序、名称）与片段（顺序、素材路径引用）</li><li>project-rename-copy:FEAT-2/BR-02：只复制路径引用，不复制本地素材文件</li><li>project-rename-copy:FEAT-2/BR-03：副本名称取第一个未被占用的「源工程名称 副本」「副本 2」……</li><li>project-rename-copy:FEAT-2/BR-04：副本状态固定为 `DRAFT`</li><li>project-rename-copy:FEAT-2/BR-05：源工程保持不变</li><li>project-rename-copy:FEAT-2/BR-06：任意状态的源工程都可复制</li><li>project-rename-copy:FEAT-2/BR-07：整体成功或整体失败</li><li>project-rename-copy:FEAT-2/BR-08：副本更新时间取复制完成时刻</li><li>project-rename-copy:FEAT-2/BR-09：路径已失效的片段同样复制</li></ul> | P0 | [../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md) |

---

## mixer-service-export

**概述**：导出服务：完成导出前置校验，调用 FFmpeg 把工程渲染为 MP4，推送渲染进度并回写工程状态。

**主规范**：[units/mixer-service-export/spec.md](units/mixer-service-export/spec.md)

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 构建 FFmpeg 拼接命令 | 按卡槽与片段顺序规整素材规格并拼接，按分辨率确定码率 | <ul><li>FEAT-2/BR-07：格式固定为 MP4，码率由系统按分辨率确定，素材画面比例与目标不一致时裁切填满画面</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md) |
| 新增 | 管理 FFmpeg 子进程生命周期 | 启动渲染子进程，结束时回写工程状态，应用启动与退出时修正中断的导出 | <ul><li>FEAT-2/BR-03：导出期间工程为「渲染中」，不可编辑、不可删除</li><li>FEAT-2/BR-04：渲染成功后工程切换为「已导出」</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md) |
| 新增 | 解析进度并推送到界面 | 解析 FFmpeg 输出的进度，按固定频率推送给编辑页 | — | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md) |
| 新增 | 导出前置校验 | 校验导出锁、卡槽结构、片段文件可访问性、导出参数、目标文件与目标目录 | <ul><li>FEAT-1/BR-01：没有卡槽时拒绝导出</li><li>FEAT-2/BR-01：存在没有片段的卡槽时拒绝导出</li><li>FEAT-2/BR-02：存在不可访问的片段时拒绝导出</li><li>FEAT-2/BR-05：目标文件已存在时拒绝导出，不覆盖历史导出结果</li></ul> | P0 | [../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md) |
