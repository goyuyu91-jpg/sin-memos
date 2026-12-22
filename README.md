# Sin · 个人记录与生活管理

基于 [Memos](https://github.com/usememos/memos) 的二次开发。把当天的笔记、待办、训练和收支放在同一个入口，按周、月和年回看变化。数据可以在本机保存，也可以通过备份包迁移。

**Go · React · TypeScript · Protobuf / Connect · SQLite**

## 从一次训练看整个流程

在「今日」记录一次训练，给下一次训练设置提醒。在「健身」按日期查看动作、组数和重量，周末进入「复盘」对照训练记录和习惯打卡。换设备时，先预览备份，再恢复记录与附件。

| 二次开发内容 | 代码入口 |
| --- | --- |
| 今日视图、快捷记录和日程提醒 | [今日页面](web/src/pages/SinOverview.tsx) · [提醒逻辑](web/src/sinReminders.ts) · [日程服务](server/api/schedule_service.go) |
| 动作库与按日训练记录 | [训练页面](web/src/pages/SinWorkoutDay.tsx) · [健身服务](server/api/fitness_service.go) |
| 习惯、收支、资产与复盘 | [习惯](web/src/pages/SinHabits.tsx) · [记账](web/src/pages/SinAccounting.tsx) · [资产](web/src/pages/SinAssets.tsx) · [复盘](web/src/pages/SinReview.tsx) |
| 自动快照、备份预览和恢复 | [快照服务](server/api/sin_backup_service.go) · [导入预览](web/src/sinBackupPreview.ts) · [恢复逻辑](web/src/sinFullBackupRestore.ts) |

## 一个恢复细节

单独恢复附件时，新文件会获得新的标识。如果正文还引用旧标识，图片仍然打不开。Sin 会在恢复过程中建立新旧标识的对应关系，并区分两种写入范围。

- 导入完整备份包时，只重写本次新建笔记中的引用。
- 单独恢复附件时，只检查与这批附件相关的既有笔记。如果正文没有引用旧标识，就跳过写入。

[恢复测试](web/tests/sin-full-backup-restore.test.ts) 覆盖这两种场景，也检查重复导入和损坏的备份包。

## 本地运行

使用 Go 1.27.2、Node.js 24 和 pnpm 11.0.1。在仓库根目录依次执行以下命令。首次运行需要联网下载依赖。

```sh
cd web
pnpm install --frozen-lockfile
pnpm release
cd ..
mkdir sin-data
go run ./cmd/memos --addr 127.0.0.1 --port 8081 --data ./sin-data --instance-url http://127.0.0.1:8081
```

打开 [本地首页](http://127.0.0.1:8081)，完成首次账户设置后进入 [今日](http://127.0.0.1:8081/sin/today)。复用已有数据目录时跳过建目录这一步。

在仓库根目录运行 Sin 前端测试。

```sh
cd web
pnpm exec vitest run tests/sin-
```

## 来源与许可

此仓库展示个人二次开发的源码快照。笔记、账户和基础服务来自 [Memos 上游基线](https://github.com/usememos/memos/tree/b40d8a7b573774c52b022c8d6537d6baf2129dc0)。保留上游 [MIT 许可证](LICENSE) 和版权声明。仓库中的两次提交分别对应上游基线与 Sin 扩展，可直接查看差异。
