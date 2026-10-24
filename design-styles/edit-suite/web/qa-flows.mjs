// 剪辑台 edit-suite 的关键流程检查：由 web-qa.mjs 自动运行
export default async function (page, { check, shot, reload }) {
  const flow = page.locator('[data-mount="export"]');
  const exportBtn = flow.locator('[data-key="export"]');

  // 流程一：导出前检查拦截 → 修复 → 导出 → 完成
  check('导出前检查：有问题时导出按钮不可用', await exportBtn.isDisabled());
  check('导出前检查：说明还剩几个问题', (await flow.locator('#exportWhy').textContent()).includes('2 个问题'));
  await flow.locator('[data-key="go-s3"]').click();
  await flow.locator('[data-act="relink"]').first().click();
  check('重新定位后状态栏给出结果', (await flow.locator('.statusbar .msg').textContent()).includes('已重新定位'));
  await flow.locator('[data-key="row-s5"]').hover();
  await flow.locator('[data-key="del-s5"]').click();
  check('空卡槽直接删除，不弹确认', !(await page.locator('#confirmDelete').evaluate((d) => d.open)));
  check('问题处理完后导出按钮可用', await exportBtn.isEnabled());
  await exportBtn.click();
  check('渲染中显示进度并锁定编辑', (await flow.getAttribute('data-locked')) === 'true' && (await flow.locator('[role="progressbar"]').count()) === 1);
  await shot('export-rendering');
  await flow.locator('.result[data-kind="done"]').waitFor({ timeout: 10000 });
  check('导出完成后工程状态为已导出', (await flow.locator('.status-tag').textContent()).includes('已导出'));
  await shot('export-done');
  await reload();

  // 流程一的出错分支：渲染失败后就地说明原因，修复后可以重新导出
  const flow2 = page.locator('[data-mount="export"]');
  await page.locator('#flow-export [data-act="toggle-fail"]').click();
  await flow2.locator('[data-act="relink"]').first().click();
  await flow2.locator('[data-key="row-s5"]').hover();
  await flow2.locator('[data-key="del-s5"]').click();
  await flow2.locator('[data-key="export"]').click();
  await flow2.locator('.result[data-kind="failed"]').waitFor({ timeout: 10000 });
  check('渲染失败时说明原因', (await flow2.locator('.result[data-kind="failed"] p').textContent()).includes('被移动'));
  check('渲染失败后失效片段重新标出，导出被拦截', await flow2.locator('[data-key="export"]').isDisabled());
  await flow2.locator('[data-act="relink"]').first().click();
  check('修复后可以重新导出', await flow2.locator('[data-key="export"]').isEnabled());
  await shot('export-failed-recovered');
  await reload();

  // 流程二：调整卡槽顺序与删除卡槽
  const flow3 = page.locator('[data-mount="reorder"]');
  await flow3.locator('[data-key="row-s2"]').focus();
  await page.keyboard.press('Alt+ArrowUp');
  check('Alt+↑ 把卡槽上移一位', (await flow3.locator('.slot-row .name').first().textContent()) === '出发');
  check('移动后焦点仍在该卡槽', await flow3.locator('[data-key="row-s2"]').evaluate((n) => n === document.activeElement));
  await flow3.locator('[data-key="row-s4"]').hover();
  const trigger = flow3.locator('[data-key="del-s4"]');
  await trigger.click();
  const dialog = page.locator('#confirmDelete');
  check('删除含片段的卡槽弹出确认', await dialog.evaluate((d) => d.open));
  check('确认弹窗打开后焦点移入', await page.locator('#confirmCancel').evaluate((n) => n === document.activeElement));
  await shot('delete-dialog');
  await page.keyboard.press('Escape');
  check('Esc 关闭确认弹窗', !(await dialog.evaluate((d) => d.open)));
  check('关闭后焦点回到删除按钮', await trigger.evaluate((n) => n === document.activeElement));
  check('取消后卡槽仍在', (await flow3.locator('[data-key="row-s4"]').count()) === 1);
  await trigger.click();
  await page.locator('#confirmOk').click();
  check('确认后卡槽被删除', (await flow3.locator('[data-key="row-s4"]').count()) === 0);
  await reload();
}
