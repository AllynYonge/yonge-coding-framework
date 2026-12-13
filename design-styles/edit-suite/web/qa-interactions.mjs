// 剪辑台 edit-suite 的示例屏幕交互检查：由 web-qa.mjs 自动运行，覆盖 DESIGN.md「流程保持方式」登记的任务
const EDITOR = 'frameworks/multi-pane-workbench/screens/project-editor.html';
const LIST = 'frameworks/grid-shelf/screens/project-list.html';

export default async function (page, { open, check, shot }) {
  const ed = () => page.locator('[data-mount="full"]');
  const msg = () => ed().locator('.statusbar .msg').textContent();

  // 新建工程
  await open(LIST);
  const cards = page.locator('[data-role="grid"] .card');
  const before = await cards.count();
  await page.locator('[data-role="new"]').click();
  check('新建工程：列表多一个工程', (await cards.count()) === before + 1);
  check('新建工程：状态栏说明结果', (await page.locator('[data-role="msg"]').textContent()).includes('已新建工程'));

  // 删除工程：先确认
  await page.locator('[data-role="grid"] .shelf-item').nth(1).hover();
  await page.locator('[data-del="1"]').click();
  check('删除工程：弹出确认', await page.locator('#confirmDelete').evaluate((d) => d.open));
  await page.locator('#confirmOk').click();
  check('删除工程：确认后少一个工程', (await cards.count()) === before);

  // 添加卡槽、添加片段
  await open(EDITOR);
  const slots = ed().locator('.slot-item');
  const slotCount = await slots.count();
  await ed().locator('[data-key="add-slot"]').click();
  check('添加卡槽：末尾多一个卡槽并被选中', (await slots.count()) === slotCount + 1 && (await slots.last().locator('.slot-row').getAttribute('aria-current')) === 'true');
  await ed().locator('[data-key="add-clip-2"]').click();
  check('添加片段：状态栏说明结果', (await msg()).includes('添加 1 个片段'));

  // 导出前检查拦截 → 修复 → 导出 → 完成
  await open(EDITOR);
  const exportBtn = ed().locator('[data-key="export"]');
  check('导出前检查：有问题时导出按钮不可用', await exportBtn.isDisabled());
  check('导出前检查：说明还剩几个问题', (await ed().locator('#exportWhy').textContent()).includes('2 个问题'));
  await ed().locator('[data-key="go-s3"]').click();
  await ed().locator('[data-act="relink"]').first().click();
  check('重新定位后状态栏给出结果', (await msg()).includes('已重新定位'));
  await ed().locator('[data-key="row-s5"]').hover();
  await ed().locator('[data-key="del-s5"]').click();
  check('空卡槽直接删除，不弹确认', !(await page.locator('#confirmDelete').evaluate((d) => d.open)));
  check('问题处理完后导出按钮可用', await exportBtn.isEnabled());
  await exportBtn.click();
  check('渲染中显示进度并锁定编辑', (await ed().getAttribute('data-locked')) === 'true' && (await ed().locator('[role="progressbar"]').count()) === 1);
  await ed().locator('.result[data-kind="done"]').waitFor({ timeout: 10000 });
  check('导出完成后工程状态为已导出', (await ed().locator('.status-tag').textContent()).includes('已导出'));
  await shot('export-done');

  // 出错分支：渲染失败后就地说明原因，修复后可以重新导出
  await open(`${EDITOR}?render=fail`);
  await ed().locator('[data-act="relink"]').first().click();
  await ed().locator('[data-key="row-s5"]').hover();
  await ed().locator('[data-key="del-s5"]').click();
  await ed().locator('[data-key="export"]').click();
  await ed().locator('.result[data-kind="failed"]').waitFor({ timeout: 10000 });
  check('渲染失败时说明原因', (await ed().locator('.result[data-kind="failed"] p').textContent()).includes('被移动'));
  check('渲染失败后失效片段重新标出，导出被拦截', await ed().locator('[data-key="export"]').isDisabled());
  await ed().locator('[data-act="relink"]').first().click();
  check('修复后可以重新导出', await ed().locator('[data-key="export"]').isEnabled());
  await shot('export-failed-recovered');

  // 调整顺序：键盘
  await open(EDITOR);
  await ed().locator('[data-key="row-s2"]').focus();
  await page.keyboard.press('Alt+ArrowUp');
  check('Alt+↑ 把卡槽上移一位', (await ed().locator('.slot-row .name').first().textContent()) === '出发');
  check('移动后焦点仍在该卡槽', await ed().locator('[data-key="row-s2"]').evaluate((n) => n === document.activeElement));

  // 删除卡槽：含片段先确认，空卡槽直接删除并可撤销
  await open(EDITOR);
  await ed().locator('[data-key="row-s4"]').hover();
  const trigger = ed().locator('[data-key="del-s4"]');
  await trigger.click();
  const dialog = page.locator('#confirmDelete');
  check('删除含片段的卡槽弹出确认', await dialog.evaluate((d) => d.open));
  check('确认弹窗打开后焦点移入', await page.locator('#confirmCancel').evaluate((n) => n === document.activeElement));
  await shot('delete-dialog');
  await page.keyboard.press('Escape');
  check('Esc 关闭确认弹窗', !(await dialog.evaluate((d) => d.open)));
  check('关闭后焦点回到删除按钮', await trigger.evaluate((n) => n === document.activeElement));
  check('取消后卡槽仍在', (await ed().locator('[data-key="row-s4"]').count()) === 1);
  await trigger.click();
  await page.locator('#confirmOk').click();
  check('确认后卡槽被删除', (await ed().locator('[data-key="row-s4"]').count()) === 0);
  await ed().locator('[data-key="row-s5"]').hover();
  await ed().locator('[data-key="del-s5"]').click();
  check('空卡槽直接删除并提供撤销', (await ed().locator('[data-key="row-s5"]').count()) === 0 && (await ed().locator('[data-key="undo"]').count()) === 1);
  await ed().locator('[data-key="undo"]').click();
  check('撤销后空卡槽恢复', (await ed().locator('[data-key="row-s5"]').count()) === 1);

  // 移除片段与撤销
  await open(EDITOR);
  const rows = ed().locator('table.clips tbody tr');
  const clipCount = await rows.count();
  await rows.first().hover();
  await ed().locator('[data-act="rm-clip"]').first().click();
  check('移除片段后表格少一行', (await rows.count()) === clipCount - 1);
  check('状态栏说明素材文件未改动并提供撤销', (await msg()).includes('素材文件未改动') && (await ed().locator('[data-key="undo"]').count()) === 1);
  await ed().locator('[data-key="undo"]').click();
  check('撤销后片段恢复到原位置', (await rows.count()) === clipCount);
}
